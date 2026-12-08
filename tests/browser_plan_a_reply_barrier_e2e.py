"""Real Chromium regression: Plan A must wait for NEW answer after native Send.
Uses an isolated temporary profile and local TLS ChatGPT-shaped fixture only.
Never visits a real signed-in ChatGPT account.
"""
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, FIXTURE, launch, wait_v19_controller, assert_equal, set_v19_plan_a_delay, queue_v19_native

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data = FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self, *_args): pass

def run():
    with tempfile.TemporaryDirectory(prefix="aimino-plan-a-gated-") as td:
        root = pathlib.Path(td)
        cert, key = root/"cert.pem", root/"key.pem"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048",
            "-nodes", "-keyout", str(key), "-out", str(cert), "-days", "1",
            "-subj", "/CN=chatgpt.com"],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert), str(key))
        srv.socket = tls.wrap_socket(srv.socket, server_side=True)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx = launch(pw, str(root/"profile"))
                try:
                    page = ctx.pages[0] if ctx.pages else ctx.new_page()
                    errors=[]
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.goto(HOST, wait_until="domcontentloaded")
                    wait_v19_controller(page)
                    page.evaluate("finishGeneration()")
                    set_v19_plan_a_delay(page,5)
                    for text in ("Plan A staged first", "Plan A staged second"):
                        queue_v19_native(page,text)
                    page.wait_for_function("window.sentMessages.length===1",timeout=18000)
                    assert_equal(page.evaluate("window.sentMessages"),
                        ["Plan A staged first"],"first queued message sent natively")
                    # The old code treated click-first as a completed reply,
                    # and sent message two after ten seconds without ANY reply.
                    page.wait_for_timeout(17000)
                    assert_equal(page.evaluate("window.sentMessages.length"),1,
                        "NO second auto-send after native click without a NEW assistant reply")
                    key_prefix="cgptLongChatLoader.planAReplyBarrier.v1."
                    assert_equal(page.evaluate("(p)=>!!localStorage.getItem(p+encodeURIComponent(location.origin+location.pathname))",key_prefix),
                        True, "response barrier survives and is visible across same-origin tabs")
                    assert_equal(page.evaluate("""(p)=>JSON.parse(localStorage.getItem(p+encodeURIComponent(location.origin+location.pathname)))?.itemId===undefined""",key_prefix),
                        True, "ordinary click-first barrier has no Goal item ID (v110 regression)")
                    other=ctx.new_page()
                    other.goto(HOST,wait_until="domcontentloaded")
                    other.evaluate("finishGeneration()")
                    other.wait_for_timeout(2600)
                    assert_equal(other.evaluate("(p)=>!!localStorage.getItem(p+encodeURIComponent(location.origin+location.pathname))",key_prefix),
                        True,"new tab sees the same blocked response barrier")
                    # The second tab is only a barrier-observation fixture.
                    # Keep the actual conversation sender on page1; otherwise
                    # a second independent content script can submit there.
                    other.close()
                    # New assistant content is NOT enough while Stop is visible.
                    page.evaluate("""() => {
                      const a=document.createElement("article");
                      a.setAttribute("data-testid","conversation-turn-a1");
                      a.setAttribute("data-message-author-role","assistant");
                      a.textContent="Neue Antwort nach genau dieser Nachricht.";
                      document.querySelector("#conversation").appendChild(a);
                      const stop=document.createElement("button");
                      stop.dataset.testid="stop-button";
                      stop.id="test-new-stop";
                      stop.setAttribute("aria-label","Stop generating");
                      stop.textContent="Stop generating";
                      document.querySelector("#conversation").appendChild(stop);
                    }""")
                    page.wait_for_timeout(7000)
                    assert_equal(page.evaluate("window.sentMessages.length"),1,
                        "NO dispatch while Stop is visible even with newly rendered assistant")
                    page.evaluate("document.getElementById('test-new-stop').remove()")
                    page.wait_for_function("""(prefix) => !localStorage.getItem(
                        prefix + encodeURIComponent(location.origin+location.pathname))""",
                        arg=key_prefix, timeout=16500)
                    # The reply is now provably idle. There is NO second
                    # five-second delay after inserting the queued prompt;
                    # native Send appears only when input is populated.
                    try:
                        page.wait_for_function("window.sentMessages.length===2",timeout=19000)
                    except Exception:
                        print("PLAN_A_TIMEOUT_STATUS", page.locator(".tr-inline-summary").first.inner_text()
                            if page.locator(".tr-inline-summary").count() else "(none)", flush=True)
                        print("PLAN_A_TIMEOUT_BUTTON", page.locator("#send-button").evaluate(
                            "(b) => ({visible:!!b.getClientRects().length,disabled:b.disabled})"), flush=True)
                        print("PLAN_A_INPUT",page.evaluate("""() => ({
                            composer:document.getElementById('prompt-textarea')?.textContent,
                            lastUser:document.querySelectorAll('[data-message-author-role="user"]').length,
                            reply:document.querySelectorAll('[data-message-author-role="assistant"]').length,
                            queue:sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')?.slice(0,400),
                            stop:!!document.querySelector('[data-testid="stop-button"]'),
                        })"""),flush=True)
                        for sw in ctx.service_workers:
                            try:
                                log = sw.evaluate("""async () => {
                                    const r=await chrome.storage.local.get('cgptLongChatLoader.debugLog.v1');
                                    return (r['cgptLongChatLoader.debugLog.v1']||[])
                                      .filter(e => e.source==='queue').slice(-25);
                                }""")
                                print("PLAN_A_TIMEOUT_EVENTS",log,flush=True)
                            except Exception as e: print("LOG_READ_FAILED",str(e)[:300],flush=True)
                        raise
                    assert_equal(page.evaluate("window.sentMessages"),
                        ["Plan A staged first","Plan A staged second"],
                        "next Plan A send only after reply visibly completes")
                    queue_v19_native(page,"Plan A staged third")
                    page.wait_for_timeout(12000)
                    assert_equal(page.evaluate("window.sentMessages.length"),2,
                        "third prompt waits for second reply, not merely idle Send")
                    page.evaluate("""() => {
                      const a=document.createElement("article");
                      a.setAttribute("data-testid","conversation-turn-a2");
                      a.setAttribute("data-message-author-role","assistant");
                      a.textContent="Second queued reply completed.";
                      document.querySelector("#conversation").appendChild(a);
                    }""")
                    page.wait_for_function("window.sentMessages.length===3",timeout=25000)
                    assert_equal(page.evaluate("window.sentMessages"),["Plan A staged first","Plan A staged second","Plan A staged third"],
                        "three consecutive scheduled prompts delivered once in order")
                    assert_equal(errors,[],"zero uncaught browser errors")
                    queue_logs = []
                    for sw in ctx.service_workers:
                        queue_logs.extend(sw.evaluate("""async () => {
                            const r=await chrome.storage.local.get('cgptLongChatLoader.debugLog.v1');
                            return (r['cgptLongChatLoader.debugLog.v1']||[])
                              .filter(e => e.source==='queue');
                        }"""))
                    assert queue_logs, "queue diagnostics should be stored automatically"
                    assert any("queue-controls" in e.get("partialHtml","") for e in queue_logs)
                    assert all("Plan A staged" not in str(e)
                        and "Neue Antwort nach" not in str(e) for e in queue_logs), (
                        "diagnostics must not store prompt or answer text")
                    assert_equal(len([e for e in queue_logs if e.get("reason")=="plan_a_idle_before_fill"])>0,
                        True, "prefill idle proof is diagnosable without staging the prompt")
                    print("PASS STRUCTURAL_QUEUE_LOG_REDACTION",flush=True)
                    print("PLAN_A_REPLY_BARRIER_E2E_PASS",flush=True)
                finally:
                    ctx.close()
        finally:
            srv.shutdown()
            srv.server_close()

if __name__=="__main__": run()

