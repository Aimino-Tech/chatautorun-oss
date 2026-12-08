"""Composer-adjacent queue MVP: deterministic isolated Chromium proof.

Runs against the *extracted Store ZIP* and localhost TLS ChatGPT fixture.
Not a substitute for signed-in ChatGPT CAP-05.
"""
import http.server
import os
import pathlib
import ssl
import subprocess
import tempfile
import threading
import time

from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_v19_controller, assert_equal, assert_packaged_version, get_queue, queue_v19_native


def ready(page):
    wait_v19_controller(page)
    page.locator("#tr-native-capture").wait_for(timeout=10000)
    return page.locator("#prompt-textarea")

def items(page):
    return (get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[])

def wait_items(page,n):
    page.wait_for_function("""n=>(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).length===n""",arg=n,timeout=10000)

def expand(page):
    if not page.locator(".tr-v19-row").count():page.locator(".tr-v19-expand").click()

def run_negative_cases(ctx):
    """The removed secondary editor is replaced by native capture and explicit edit."""
    page=ctx.new_page();page.goto(HOST.rsplit("/",1)[0]+"/inline-negative")
    native=ready(page);page.evaluate("finishGeneration()")
    for message in ("Ordinary human message","not /queue"):
        native.fill(message);page.locator("#send-button").click()
    assert_equal(page.evaluate("window.sentMessages"),["Ordinary human message","not /queue"],"ordinary native Send unaffected")
    # Keep the host busy so queue UI operations cannot trigger dispatch.
    page.evaluate("""()=>{const b=document.createElement('button');b.type='button';b.id='stop';b.dataset.testid='stop-button';b.setAttribute('aria-label','Stop generating');b.textContent='Stop generating';document.querySelector('#native-form').append(b)}""")
    native.fill("/queue");native.press("Enter")
    assert_equal(native.inner_text(),"/queue","bare command stays in native composer")
    assert_equal(len(items(page)),0,"bare command never enqueues")
    assert_equal(page.evaluate("window.sentMessages.length"),2,"bare command never submits")
    native.fill("/queue Instruction one");native.press("Enter");wait_items(page,1)
    expand(page)
    assert_equal(page.locator("#tr-inline-composer-queue textarea").count(),0,"no parallel draft editor")
    native.fill("Independent human draft");page.locator(".tr-v19-edit").first.click()
    page.locator(".tr-v19-save").wait_for()
    native.fill("Edited first instruction");native.press("Shift+Enter")
    assert_equal(page.locator(".tr-v19-save").is_visible(),True,"Shift+Enter remains in edit")
    native.fill("Edited first instruction");page.locator(".tr-v19-save").click()
    page.locator(".tr-v19-save").wait_for(state="detached")
    assert_equal(items(page)[0]["prompt"],"Edited first instruction","edit persists exact queued text")
    assert_equal(native.inner_text(),"Independent human draft","edit restores native draft")
    page.locator(".tr-v19-pause").click()
    assert_equal(get_queue(page)["queues"][page.url]["userPaused"],True,"pause durable")
    native.fill("");count=page.locator(".tr-v19-count").first;count.fill("3");count.press("Enter")
    page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===3""")
    queue_v19_native(page,"Instruction two");expand(page)
    page.locator(".tr-v19-grip").nth(1).press("Alt+ArrowUp")
    page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].prompt==='Instruction two'""")
    assert_equal([i["prompt"] for i in items(page)],["Instruction two","Edited first instruction"],"queue reorder persists")
    page.locator(".tr-v19-remove").first.click();wait_items(page,1)
    assert_equal(items(page)[0]["repeatRemaining"],3,"remove preserves remaining repeat count")
    assert_equal(page.evaluate("window.sentMessages.length"),2,"edit/repeat/reorder/remove never send")
    page.set_viewport_size({"width":768,"height":600});page.wait_for_timeout(350)
    assert_equal(page.locator("#tr-inline-composer-queue").count(),1,"one inline queue")
    assert_equal(native.is_visible(),True,"native composer visible at small viewport")
    assert_equal(page.locator("#send-button").is_visible(),True,"native Send visible at small viewport")
    page.locator(".tr-v19-pause").click()
    assert_equal(get_queue(page)["queues"][page.url]["userPaused"],False,"resume durable")
    print("COMPOSER_QUEUE_NEGATIVE_BROWSER_PASS",flush=True);page.close()

def run_host_safety_cases(ctx):
    page=ctx.new_page();page.goto(HOST.rsplit("/",1)[0]+"/inline-host-safety");native=ready(page)
    # IME composition is provider-owned. On composition end, explicit reserved
    # commands retain their documented meaning; ordinary multilingual text is native.
    native.focus()
    cdp=ctx.new_cdp_session(page)
    cdp.send("Input.imeSetComposition",{"text":"日本語の文章","selectionStart":6,"selectionEnd":6})
    assert_equal(len(items(page)),0,"IME preedit not captured")
    assert_equal(page.evaluate("window.sentMessages"),[],"IME preedit never sends")
    cdp.send("Input.insertText",{"text":"日本語の文章"})
    cdp.detach()
    page.evaluate("finishGeneration()")
    page.locator("#send-button").click()
    assert_equal(page.evaluate("window.sentMessages"),["日本語の文章"],"IME text sent natively")
    # Ordinary text with an opaque native attachment must not be interpreted
    # as a Queue action merely because upload readiness cannot be verified.
    page.evaluate("""()=>{const n=document.createElement('div');n.dataset.testid='file-preview';n.textContent='attachment.txt';document.querySelector('#native-form').append(n)}""")
    native.fill("Read my attachment");page.locator("#send-button").click()
    assert_equal(page.evaluate("window.sentMessages")[-1],"Read my attachment","opaque attachment native Send unaffected")
    assert_equal(page.locator("[data-testid=file-preview]").count(),1,"opaque attachment not removed by extension")
    print("COMPOSER_QUEUE_IME_ATTACHMENT_BROWSER_PASS",flush=True);page.close()

    page=ctx.new_page();page.goto(HOST.rsplit("/",1)[0]+"/inline-host-remount");native=ready(page)
    queue_v19_native(page,"Persist across composer remount")
    page.evaluate("""()=>{const f=document.querySelector('#native-form');f.replaceWith(f.cloneNode(true))}""")
    page.wait_for_function("""()=>{const root=document.querySelector('#tr-inline-composer-queue');return root?.nextElementSibling===document.querySelector('#native-form')&&document.querySelectorAll('#tr-native-capture').length===1}""")
    assert_equal(items(page)[0]["prompt"],"Persist across composer remount","queue survives host remount")
    assert_equal(page.locator("#tr-inline-composer-queue").count(),1,"remount singleton")
    assert_equal(page.evaluate("window.sentMessages"),[],"remount never sends")
    # Cross-route durable queue and interrupted-edit recovery are separately
    # mandatory: browser_background_same_tab_e2e, browser_edit_next_capture_e2e.
    print("COMPOSER_QUEUE_REMOUNT_ROUTE_BROWSER_PASS",flush=True);page.close()

def run_immediate_native_submit_guards(ctx):
    for mode in ("requestSubmit","sendClick"):
        page=ctx.new_page();page.goto(HOST.rsplit("/",1)[0]+"/inline-race-"+mode.lower());native=ready(page)
        page.evaluate("""mode=>{const e=document.querySelector('#prompt-textarea');e.addEventListener('input',()=>{if(e.textContent!=='/queue')return;if(mode==='requestSubmit')e.closest('form').requestSubmit();else document.querySelector('#send-button').click()})}""",mode)
        native.click();native.press_sequentially("/queue",delay=4)
        page.wait_for_timeout(300)
        assert_equal(page.evaluate("window.sentMessages"),[],"synchronous host "+mode+" never submits reserved command")
        assert_equal(native.inner_text(),"/queue","bare reserved command retained")
        assert_equal(len(items(page)),0,"bare reserved command never queues")
        print("COMPOSER_QUEUE_EARLY_"+mode.upper()+"_GUARD_PASS",flush=True);page.close()


def run_real_consent_control_safety(ctx):
    """Adversarial fixture for the native consent overlay reproduced on live chatgpt.com."""
    page=ctx.new_page()
    route=HOST.split('/c/')[0]+'/'
    page.goto(route,wait_until="domcontentloaded")
    ready(page)
    page.evaluate("""() => {
      const banner=document.createElement('section');
      banner.id='native-consent-regression';
      banner.style.cssText='position:fixed;right:22px;bottom:20px;width:390px;'+
        'height:140px;z-index:800;background:#eee;border:1px solid black;';
      const reject=document.createElement('button');
      reject.textContent='Reject non-essential';reject.type='button';
      reject.style.cssText='position:absolute;right:145px;bottom:35px;'+
        'width:178px;height:48px';
      reject.addEventListener('click',()=>window.__hostConsentRejects++);
      const accept=document.createElement('button');
      accept.textContent='Accept all';accept.type='button';
      accept.style.cssText='position:absolute;right:12px;bottom:35px;'+
        'width:115px;height:48px';
      accept.addEventListener('click',()=>window.__hostConsentAccepts++);
      window.__hostConsentRejects=0;window.__hostConsentAccepts=0;
      banner.append(reject,accept);document.body.append(banner);
    }""")
    page.wait_for_function("""()=>document.querySelector('#tr-v19-settings-launcher')?.hidden===true&&!document.querySelector('#tr-v19-settings-panel')""",timeout=5500)
    assert_equal(page.evaluate("""() => {
      const b=document.querySelector('#native-consent-regression button');
      const r=b.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b;
    }"""),True,"native cookie Reject hit target is no longer blocked by ChatAutoRun")
    page.locator("#native-consent-regression button").first.click(timeout=4500)
    page.locator("#native-consent-regression button").nth(1).click(timeout=4500)
    assert_equal(page.evaluate("window.__hostConsentRejects"),1,
      "real pointer click on native cookie Reject reaches host")
    assert_equal(page.evaluate("window.__hostConsentAccepts"),1,
      "real pointer click on native cookie Accept reaches host")
    page.evaluate("document.getElementById('native-consent-regression').remove()")
    page.locator("#tr-v19-settings-launcher").wait_for(state="visible",timeout=5500)
    assert_equal(page.locator("#tr-v19-settings-launcher").count(),1,"one accessible launcher after consent")
    print("NATIVE_CONSENT_NOT_OBSTRUCTED_BROWSER_PASS",flush=True)
    page.close()

def run():
    with tempfile.TemporaryDirectory(prefix="sb011-inline-queue-") as td:
        root = pathlib.Path(td)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                        "-keyout", str(root / "key.pem"), "-out", str(root / "cert.pem"),
                        "-days", "1", "-subj", "/CN=chatgpt.com"],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(root / "cert.pem"), str(root / "key.pem"))
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx = launch(p, str(root / "profile"))
                try:
                    page = ctx.pages[0] if ctx.pages else ctx.new_page()
                    errors = []
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.goto(HOST, wait_until="domcontentloaded")
                    native=ready(page);assert_packaged_version(ctx)
                    native.click();native.press_sequentially("/queue First queued instruction",delay=5)
                    native.press("Enter");wait_items(page,1)
                    assert_equal(items(page)[0]["prompt"],"First queued instruction","first use exact native capture")
                    assert_equal(items(page)[0]["repeatRemaining"],1,"default repeat count")
                    assert_equal(native.inner_text().strip(),"","captured draft cleared only after enqueue")
                    assert_equal(page.evaluate("window.sentMessages"),[],"enqueue never sends")
                    assert_equal(page.locator("#tr-inline-composer-queue").evaluate("e=>e.nextElementSibling.id"),"native-form","inline queue adjacent to native form")
                    native.fill("human authored draft")
                    page.locator(".tr-v19-expand").click()
                    assert_equal(native.inner_text(),"human authored draft","queue visibility toggle preserves native draft")
                    assert_equal(errors,[],"no browser errors")
                    print("COMPOSER_QUEUE_FIRST_USE_BROWSER_PASS",flush=True)
                    run_negative_cases(ctx)
                    run_host_safety_cases(ctx)
                    run_immediate_native_submit_guards(ctx)
                    run_real_consent_control_safety(ctx)
                    print("COMPOSER_QUEUE_CURRENT_ALL_PASS",flush=True)
                finally:
                    ctx.close()
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    run()
