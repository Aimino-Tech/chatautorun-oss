"""BEH-01 native capture, isolated real Chromium against existing TLS fixture."""
import os
import pathlib
import tempfile
import ssl
import http.server
import subprocess
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, get_queue, assert_equal, wait_panel

def run():
    with tempfile.TemporaryDirectory(prefix="v19-native-capture-") as work:
        cert=pathlib.Path(work)/"cert.pem"; key=pathlib.Path(work)/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(pathlib.Path(work)/"profile"))
                try:
                    page=ctx.pages[0];page.goto(HOST,wait_until="domcontentloaded");page.locator("#tr-native-capture").wait_for(timeout=15000)
                    native=page.locator("#prompt-textarea")
                    def items():
                        q=get_queue(page) or {}
                        return q.get("queues",{}).get(HOST,{}).get("items",[])
                    # Ensure busy fixture and pause through inherited UI to isolate capture.
                    page.locator("#stop").wait_for(state="visible")
                    capture=page.locator("#tr-native-capture")
                    assert_equal(capture.get_attribute("data-ready"),"false","empty Send later not ready")
                    native.fill("first eligible follow-up")
                    assert_equal(capture.is_enabled(),True,"busy draft makes Send later ready")
                    assert_equal(page.locator("#tr-v19-capture-hint").count(),0,"no layout-shifting onboarding hint")
                    assert_equal(native.inner_text(),"first eligible follow-up","readiness preserves draft")
                    assert_equal(page.evaluate("window.sentMessages"),[],"readiness never submits")
                    page.reload();capture.wait_for()
                    native.fill("follow-up after reload")
                    assert_equal(capture.is_enabled(),True,"ready after reload")
                    native.fill("/queue");native.press("Enter");page.wait_for_timeout(350)
                    assert_equal(len(items()),0,"bare /queue never enqueues")
                    assert_equal(native.inner_text(),"/queue","bare command draft retained")
                    assert_equal(page.evaluate("window.sentMessages"),[],"bare command never submits")
                    native.fill("/queue first native follow-up");native.press("Enter")
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===1")
                    assert_equal(items()[0]["prompt"],"first native follow-up","slash payload queued")
                    assert_equal(native.inner_text().strip(),"","durably staged draft cleared")
                    native.fill("second native follow-up")
                    page.locator("#tr-native-capture").click()
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===2")
                    assert_equal([i["prompt"] for i in items()],["first native follow-up","second native follow-up"],"explicit queue preserves FIFO")
                    assert_equal(native.inner_text().strip(),"","explicit draft cleared")
                    assert_equal(page.evaluate("window.sentMessages"),[],"capture did not submit")
                    assert_equal("planBEnabled" in get_queue(page)["queues"][HOST],False,"removed scheduling mode absent from persisted queue")
                    # Opt-in is explicit and persisted through the real popup.
                    worker=ctx.service_workers[0]
                    extid=worker.url.split("/")[2]
                    popup=ctx.new_page();popup.goto("chrome-extension://"+extid+"/popup.html")
                    popup.locator("details.advanced > summary").click()
                    toggle=popup.locator("#queueBusyEnter");toggle.wait_for()
                    assert_equal(toggle.is_checked(),False,"busy Enter default off")
                    toggle.check()
                    popup.wait_for_function("() => new Promise(resolve=>chrome.storage.local.get('queueBusyEnter',v=>resolve(v.queueBusyEnter===true)))")
                    popup.close();page.bring_to_front();page.wait_for_timeout(350)
                    native.fill("third native follow-up");native.press("Enter")
                    page.wait_for_function("() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===3")
                    assert_equal(items()[2]["prompt"],"third native follow-up","explicit busy Enter opt-in captures")
                    assert_equal(page.evaluate("window.sentMessages"),[],"busy Enter did not submit")

                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:
                        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(pathlib.Path(out)/"v19-native-capture.png"))
                    print("V19_NATIVE_CAPTURE_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
