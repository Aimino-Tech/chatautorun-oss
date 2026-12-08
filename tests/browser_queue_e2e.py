"""Browser-level regression tests with unpacked extension and local TLS mock.

Require pip install playwright, installed chromium binary, and openssl.
No real ChatGPT requests: chatgpt.com is mapped to localhost with Chromium
--host-resolver-rules. Tests must run on an isolated temporary profile.
"""
from __future__ import annotations
import contextlib
import http.server
import json
import os
import pathlib
import ssl
import subprocess
import tempfile
import threading
import time
from playwright.sync_api import sync_playwright

SOURCE_ROOT = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(os.environ.get("CHATGPT_EXTENSION_ROOT", str(SOURCE_ROOT))).resolve()
FIXTURE = SOURCE_ROOT / "tests" / "fixtures" / "chatgpt-queue.html"
EVIDENCE_DIR = pathlib.Path(os.environ.get("AIMINO_EVIDENCE_DIR", "")).resolve() if os.environ.get("AIMINO_EVIDENCE_DIR") else None
PORT = int(os.environ.get("CHATGPT_QUEUE_TEST_PORT", "44984"))
HOST = f"https://chatgpt.com:{PORT}/c/test-queue"
MAIN = "cgptLongChatLoader.nextPromptQueues.v2"
LEGACY = "cgptLongChatLoader.nextPromptQueue.v1"
CHROMIUM = os.environ.get("CHROMIUM_BIN", str(pathlib.Path.home() / ".cache/ms-playwright/chromium-1248/chrome-linux64/chrome"))

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data = FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self, *_args):pass

def launch(browser, user_data_dir):
    return browser.chromium.launch_persistent_context(
        user_data_dir, executable_path=CHROMIUM,
        headless=(__import__("os").environ.get("AIMINO_TEST_HEADFUL")!="1"),
        ignore_https_errors=True,
        ignore_default_args=["--disable-extensions"],
        args=[
            "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
            # Local mock uses a self-signed TLS certificate. Background-created
            # tabs do not inherit Playwright's per-page ignore_https_errors.
            "--ignore-certificate-errors",
            "--no-first-run", "--disable-background-networking",
            "--host-resolver-rules=MAP chatgpt.com 127.0.0.1",
            "--disable-extensions-except=" + str(ROOT),
            "--load-extension=" + str(ROOT),
        ],
    )

def set_session(page, data):
    page.evaluate(
        "(data) => { for(const [key,value] of Object.entries(data)) "
        "sessionStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); }",
        data,
    )

def get_queue(page):
    raw = page.evaluate(f"sessionStorage.getItem({json.dumps(MAIN)})")
    return json.loads(raw) if raw else None

def wait_panel(page):
    panel = page.locator("#cgpt-lb-next-prompt-panel-v152")
    panel.wait_for(timeout=12000)
    return panel

def assert_equal(got, expected, name):
    assert got == expected, f"{name}: expected {expected!r}, got {got!r}"
    print("PASS", name, flush=True)

def assert_packaged_version(ctx):
    """Verify active MV3 extension against actual extracted Store ZIP manifest."""
    expected = json.loads((ROOT / 'manifest.json').read_text())['version']
    workers = ctx.service_workers or [ctx.wait_for_event('serviceworker', timeout=10000)]
    actual = workers[0].evaluate('() => chrome.runtime.getManifest().version')
    assert_equal(actual, expected, 'exact packaged extension version loaded')

def configure_fixture_mode(ctx, page, mode):
    """Fixture setup through existing mode message API, not discoverability proof."""
    assert page.url.startswith(f"https://chatgpt.com:{PORT}/")
    worker=ctx.service_workers[0];route=page.url
    msg=dict(type="tr-v19-goal-arm",automatic=True) if mode=="goal" else dict(type="tr-v19-boost-save",enabled=True,profile="adaptive")
    msg["route"]=route
    result=worker.evaluate("""async m=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===m.route);return chrome.tabs.sendMessage(tab.id,m)}""",msg)
    assert result["ok"],result
    deadline=time.monotonic()+10
    while time.monotonic()<deadline:
        state=worker.evaluate("""async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route]||{}""",route)
        if (state.get("workflow",{}).get("status")=="armed" if mode=="goal" else state.get("boost",{}).get("enabled")):return
        page.wait_for_timeout(100)
    raise AssertionError("mode state was not acknowledged: "+mode)

def wait_v19_controller(page):
    """Readiness without a legacy panel, including empty/idle queues."""
    page.wait_for_function("""() => {
      const root=document.documentElement;
      return !!root.getAttribute('data-cgpt-lb-settings') &&
        root.hasAttribute('data-cgpt-lb-window-total');
    }""",timeout=15000)

def queue_v19_native(page,prompt):
    """Use the packaged native capture and wait for durable staging."""
    before=len((get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]))
    native=page.locator("#prompt-textarea")
    native.fill("/queue "+prompt);native.press("Enter")
    page.wait_for_function("""n=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===n""",arg=before+1)
    assert_equal(native.inner_text().strip(),"","native queue staged and composer cleared")

def set_v19_plan_a_delay(page,seconds):
    return set_v19_timing(page,"reply",seconds)

def set_v19_timing(page,mode,seconds):
    """Use the actual active-chat popup bridge, not an alternate scheduler."""
    ctx=page.context;worker=ctx.service_workers[0]
    page.bring_to_front()
    try:worker.evaluate("async()=>{await chrome.action.openPopup()}")
    except Exception:pass
    popup=next((p for p in ctx.pages if p.url.startswith("chrome-extension://") and p.url.endswith("/popup.html")),None)
    if popup is None:
        try:popup=ctx.wait_for_event("page",timeout=3000)
        except Exception:
            popup=ctx.new_page();popup.goto("chrome-extension://"+worker.url.split("/")[2]+"/popup.html")
            page.bring_to_front();popup.reload()
    popup.wait_for_function("()=>!document.getElementById('v19Duration').disabled")
    if not popup.locator("#v19Mode").is_visible():
        popup.locator("details.advanced > summary").click()
    assert_equal(popup.locator("#v19Mode").input_value(), "reply", "after-reply is the only mode")
    assert mode=="reply", "timed dispatch excluded from OSS"
    popup.locator("#v19Unit").select_option("1")
    popup.locator("#v19Duration").fill(str(seconds))
    if popup.locator("#v19Apply").is_enabled():
        popup.locator("#v19Apply").click()
        if mode=="interval":popup.locator(".tr-local-confirm-accept").click()
        popup.wait_for_function("()=>document.getElementById('v19TimingHint').textContent.includes('Applied')")
    saved=get_queue(page)["queues"][page.url]
    if mode=="interval":
        assert_equal(saved["planBEnabled"],True,"interval mode saved through popup")
        assert_equal(saved["planBDefaultMinutes"]*60,seconds,"interval duration saved through popup")
    else:assert_equal(saved["planAWaitSeconds"],seconds,"Plan A delay saved through popup")
    popup.close();page.bring_to_front()

def open_timing(panel):
    details = panel.locator('.tr-timing-details')
    if not details.evaluate('(el) => el.open'):
        details.locator('summary').click()
    assert details.evaluate('(el) => el.open'), 'timing settings must be accessible'


def open_diagnostics(panel):
    details = panel.locator('.cgpt-lb-diagnostic-disclosure')
    if not details.evaluate('(el) => el.open'):
        details.locator('summary').click()
    assert details.evaluate('(el) => el.open'), 'diagnostics must be accessible'

def run():
    with tempfile.TemporaryDirectory(prefix="chatgpt-queue-browser-") as work:
        w = pathlib.Path(work)
        cert, key = w / "cert.pem", w / "key.pem"
        subprocess.run([
            "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
            "-keyout", str(key), "-out", str(cert), "-days", "1",
            "-subj", "/CN=chatgpt.com"
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        httpd = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert), str(key))
        httpd.socket = tls.wrap_socket(httpd.socket, server_side=True)
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as p:
                ctx = launch(p, str(w / "profile"))
                try:
                    page = ctx.pages[0] if ctx.pages else ctx.new_page()
                    errors = []
                    page.on("pageerror", lambda err: errors.append(str(err)))
                    page.goto(HOST, wait_until="domcontentloaded")
                    panel = wait_panel(page)
                    # This regression exercises reply-gated Plan A; new chats
                    # now default to the time-driven Plan B seconds mode.
                    panel.locator(".cgpt-lb-plana-toggle").check()
                    panel.locator(".cgpt-lb-new-message").click()
                    queue_input = panel.locator(".cgpt-lb-loop-prompt")
                    assert queue_input.is_visible()
                    queue_input.click()
                    queue_input.press_sequentially("Bitte alle restlichen Tasks erledigen", delay=40)
                    assert_equal(queue_input.input_value(), "Bitte alle restlichen Tasks erledigen",
                                 "own queue editor accepts a long message")
                    page.wait_for_timeout(3700)
                    assert_equal(queue_input.input_value(), "Bitte alle restlichen Tasks erledigen",
                                 "queue editor survives multiple periodic polls")
                    focused = page.evaluate("document.activeElement.classList.contains('cgpt-lb-loop-prompt')")
                    assert_equal(focused, True, "queue editor retains focus")
                    panel.locator(".cgpt-lb-loop-count").fill("3")
                    panel.locator(".cgpt-lb-loop-add").click()
                    queue = get_queue(page)["queues"][HOST]["items"]
                    assert_equal(len(queue), 1, "standalone queue input creates one item")
                    assert_equal(queue[0]["repeatRemaining"], 3, "repeat count persisted")
                    assert_equal(page.evaluate("window.sentMessages.length"), 0,
                                 "adding a queue item does not send while ChatGPT is working")

                    native = page.locator("#prompt-textarea")
                    native.click()
                    native.press_sequentially("Entwurf während der Antwort", delay=40)
                    page.wait_for_timeout(7800)
                    assert_equal(page.evaluate("window.sentMessages.length"), 0,
                                 "typing in native composer cannot trigger queue send")
                    assert_equal(native.inner_text(), "Entwurf während der Antwort",
                                 "extension preserves native draft")
                    native.press("Tab")
                    assert_equal(page.evaluate("window.sentMessages.length"), 0,
                                 "Tab never sends immediately while busy")
                    assert_equal(native.inner_text(), "Entwurf während der Antwort",
                                 "Tab preserves the normal ChatGPT draft")
                    queue = get_queue(page)["queues"][HOST]["items"]
                    assert_equal(len(queue), 1, "Tab never adds an item")
                    panel.locator(".cgpt-lb-new-message").click()
                    panel.locator(".cgpt-lb-loop-prompt").fill("Weiter nach der Antwort")
                    panel.locator(".cgpt-lb-loop-count").fill("1")
                    panel.locator(".cgpt-lb-loop-add").click()
                    assert_equal(len(get_queue(page)["queues"][HOST]["items"]),2,
                                 "+ button adds exactly one additional message")
                    native.fill("")
                    page.wait_for_timeout(2100)
                    assert_equal(page.evaluate("window.sentMessages.length"), 0,
                                 "queue remains stopped while generation indicator exists")

                    # After an actual assistant reply completes, wait for stable state.
                    page.evaluate("finishGeneration()")
                    page.wait_for_function("window.sentMessages.length===1", timeout=23000)
                    assert_equal(page.evaluate("window.sentMessages"), [
                        "Bitte alle restlichen Tasks erledigen"],
                        "only first queue item sent after real reply completion")
                    page.wait_for_timeout(2000)
                    assert_equal(page.evaluate("window.sentMessages.length"), 1,
                                 "remaining iterations respect minimum cooldown")

                    # Import v1 alongside existing v2 after a full reload.
                    legacy_route=HOST
                    other = ctx.new_page()
                    other.goto(legacy_route, wait_until="domcontentloaded")
                    legacy = dict(queued=True, prompt="Älterer Auftrag", routeKey=legacy_route,
                                  queuedAt=int(time.time()*1000)-10_000, source="legacy")
                    newer = {"schemaVersion": 2, "queues": {
                        legacy_route: {"routeKey":legacy_route,"items":[
                            {"id":"existing-v2","routeKey":legacy_route,"prompt":"Neuer Auftrag",
                             "queuedAt":int(time.time()*1000)-10_000,"repeatRemaining":1}
                        ]}
                    }}
                    set_session(other, {LEGACY:legacy,MAIN:newer})
                    other.reload(wait_until="domcontentloaded")
                    recovered = wait_panel(other)
                    other.wait_for_function(
                        """() => {
                          const raw=sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2');
                          if(!raw)return false;
                          const obj=JSON.parse(raw);
                          return (obj?.queues?.[location.origin+location.pathname]?.items || []).length===2;
                        }""",timeout=15000)
                    assert_equal(recovered.locator(".cgpt-lb-next-prompt-row").count(),2,
                                 "pre-existing v1 and v2 items both visible")
                    raw_legacy = other.evaluate(f"sessionStorage.getItem({json.dumps(LEGACY)})")
                    assert_equal(json.loads(raw_legacy)["prompt"], "Älterer Auftrag",
                                 "legacy storage unchanged by migration")
                    other.reload(wait_until="domcontentloaded")
                    recovered=wait_panel(other)
                    assert_equal(recovered.locator(".cgpt-lb-next-prompt-row").count(), 2,
                                 "migration is idempotent across reload")
                    assert_equal(other.evaluate("window.sentMessages.length"), 0,
                                 "recovering older queue does not auto-send while busy")

                    # A stale queue from hours ago must NOT stop a newly started response.
                    stale=ctx.new_page()
                    stale.goto(HOST,wait_until="domcontentloaded")
                    old=int(time.time()*1000)-7_200_000
                    set_session(stale,{MAIN:{"schemaVersion":2,"queues":{
                        HOST:{"routeKey":HOST,"items":[{"id":"old-queue-new-response",
                        "routeKey":HOST,"prompt":"Do not stop a fresh reply",
                        "queuedAt":old,"repeatRemaining":1}]}}}})
                    stale.reload(wait_until="domcontentloaded")
                    wait_panel(stale)
                    stale.wait_for_timeout(3600)
                    assert_equal(stale.evaluate("window.nativeStopCount"),0,
                                 "ancient queued item cannot prematurely Stop a fresh response")
                    assert_equal(stale.evaluate("window.sentMessages.length"),0,
                                 "ancient queued item is not sent while response still active")

                    # After an independently observed hour-long reply, Stop once,
                    # then send and count the successful follow-up.
                    due=ctx.new_page()
                    due.goto(HOST,wait_until="domcontentloaded")
                    old=int(time.time()*1000)-3601000
                    set_session(due,{
                        "cgptLongChatLoader.activeReplySince.v1":{
                            "route":HOST,"signature":"conversation-turn-u0","startedAt":old
                        },
                        MAIN:{"schemaVersion":2,"queues":{
                          HOST:{"routeKey":HOST,"modeConfigured":True,"planBEnabled":False,
                                "items":[{"id":"hourly-stop","routeKey":HOST,
                          "prompt":"Bitte fortfahren","queuedAt":old,"repeatRemaining":2,"repeatTotal":2}]}
                        }}
                    })
                    due.reload(wait_until="domcontentloaded")
                    due.wait_for_function("window.nativeStopCount===1",timeout=10000)
                    due.wait_for_function("window.sentMessages.length===1",timeout=14000)
                    assert_equal(due.evaluate("window.testEvents.slice(0,3)"),
                                 ["stop","finished","sent"],"hourly Stop -> finish -> send ordering")
                    due.wait_for_timeout(2400)
                    assert_equal(due.evaluate("window.nativeStopCount"),1,"Stop is clicked once")
                    assert_equal(due.evaluate("window.sentMessages.length"),1,
                                 "no duplicate sends after Stop")
                    assert_equal(errors,[], "no uncaught page errors")
                    # Live extension popup in the same isolated browser profile.
                    workers=ctx.service_workers
                    if not workers:
                        try:
                            workers=[ctx.wait_for_event("serviceworker",timeout=5000)]
                        except Exception:
                            pass
                    assert workers, "MV3 extension service worker missing"
                    ext_id=workers[0].url.split("/")[2]
                    popup=ctx.new_page()
                    popup.goto("chrome-extension://"+ext_id+"/popup.html",
                               wait_until="domcontentloaded")
                    popup.locator("#languageMode").wait_for(timeout=7000)
                    popup.select_option("#languageMode","en")
                    popup.wait_for_timeout(1200)
                    assert_equal(popup.locator("#metricsTitle").inner_text(),"Current tab estimate",
                                 "English popup translation")
                    assert_equal(popup.locator("#languageMode").input_value(),"en",
                                 "English language option persisted")
                    other.reload(wait_until="domcontentloaded")
                    translated=wait_panel(other)
                    other.wait_for_timeout(1200)
                    translated_count=translated.locator(".cgpt-lb-next-prompt-row").count()
                    assert translated_count>0,"translated queue must remain visible"
                    assert_equal(translated.locator(".cgpt-lb-next-panel-title").inner_text().splitlines()[0],
                                 f"Queued prompts ({translated_count})","English queue panel translation")
                    if EVIDENCE_DIR:
                        EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
                        other.screenshot(path=str(EVIDENCE_DIR/"queue-english.png"),full_page=True)
                    popup.select_option("#languageMode","de")
                    popup.wait_for_timeout(1200)
                    assert_equal(popup.locator("#metricsTitle").inner_text(),"Aktueller Tab",
                                 "German popup translation")
                    other.reload(wait_until="domcontentloaded")
                    german=wait_panel(other)
                    german_count=german.locator(".cgpt-lb-next-prompt-row").count()
                    assert_equal(german.locator(".cgpt-lb-next-panel-title").inner_text().splitlines()[0],
                                 f"Warteschlange ({german_count})","German queue panel translation")
                    if EVIDENCE_DIR:
                        other.screenshot(path=str(EVIDENCE_DIR/"queue-deutsch.png"),full_page=True)
                    assert_equal(
                        popup.locator("#languageMode option").all_inner_texts(),
                        ["Deutsch","English"],"Korean language option completely removed"
                    )
                    print("BROWSER_E2E_READY",flush=True)
                finally:ctx.close()
        finally:httpd.shutdown();httpd.server_close()

if __name__=="__main__":
    run()
