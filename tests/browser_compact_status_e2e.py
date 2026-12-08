"""Packaged queue status: no routine text, real deadline ring, visible blockers."""
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import (HOST, PORT, Handler, launch, wait_v19_controller,
    assert_equal, assert_packaged_version, set_v19_plan_a_delay, queue_v19_native)

def run():
    with tempfile.TemporaryDirectory(prefix="compact-queue-status-") as tmp:
        root=pathlib.Path(tmp)
        cert,key=root/"cert.pem",root/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),
            "-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,
            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(root/"profile"))
                try:
                    page=ctx.pages[0];errors=[]
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    page.goto(HOST,wait_until="domcontentloaded");wait_v19_controller(page)
                    assert_packaged_version(ctx)
                    set_v19_plan_a_delay(page,8)
                    queue_v19_native(page,"Compact status first prompt")
                    root=page.locator("#tr-inline-composer-queue")
                    status=root.locator(".tr-inline-summary")
                    def wait_state(kind):
                        page.wait_for_function("k=>document.querySelector('.tr-inline-summary')?.dataset.state===k",arg=kind,timeout=16000)
                    wait_state("waiting")
                    assert_equal(status.inner_text(),"","waiting icon has no routine visible text")
                    assert any(x in status.get_attribute("aria-label").lower() for x in ("waiting for reply","reply running")),status.get_attribute("aria-label")
                    assert_equal(status.locator(".tr-status-glyph").is_visible(),True,"waiting glyph visible")
                    assert_equal(status.locator(".tr-status-progress").is_visible(),False,"no countdown while replying")
                    svg=status.locator("svg")
                    assert_equal(svg.evaluate("el=>getComputedStyle(el).animationName"),"tr-queue-wait-spin","waiting spinner uses CSS rotation")
                    assert_equal(svg.evaluate("el=>getComputedStyle(el).animationIterationCount"),"infinite","spinner runs continuously")
                    before=svg.evaluate("el=>getComputedStyle(el).transform")
                    page.wait_for_timeout(230)
                    assert svg.evaluate("el=>getComputedStyle(el).transform")!=before,"spinner actually rotates"
                    page.emulate_media(reduced_motion="reduce")
                    assert_equal(svg.evaluate("el=>getComputedStyle(el).animationName"),"none","reduced-motion preference respected")
                    page.emulate_media(reduced_motion="no-preference")
                    assert_equal(page.evaluate("window.sentMessages"),[],"no send while Stop visible")
                    pause=root.locator(".tr-v19-pause");pause.click();wait_state("paused")
                    assert_equal(status.inner_text(),"","pause icon has no routine visible text")
                    assert_equal(status.get_attribute("aria-label"),"Paused","pause is accessible")
                    assert_equal(svg.evaluate("el=>getComputedStyle(el).animationName"),"none","paused state does not spin")
                    pause.click();wait_state("waiting")
                    native=page.locator("#prompt-textarea")
                    native.fill("Human draft");wait_state("warning")
                    assert_equal(status.inner_text(),"Draft in composer","actionable draft blocker remains visible")
                    native.fill("");wait_state("waiting")
                    page.evaluate("finishGeneration()")
                    wait_state("countdown")
                    ring=status.locator(".tr-status-progress")
                    assert_equal(ring.is_visible(),True,"actual deadline ring visible")
                    assert_equal(svg.evaluate("el=>getComputedStyle(el).animationName"),"none","deadline ring does not spin")
                    assert_equal(status.inner_text(),"","countdown has no visible number/text")
                    assert status.get_attribute("aria-label").startswith("post-reply hold "),status.get_attribute("aria-label")
                    start=float(ring.get_attribute("stroke-dasharray").split()[0])
                    page.wait_for_timeout(1300)
                    end=float(ring.get_attribute("stroke-dasharray").split()[0])
                    assert 0<end<start<=100,(start,end)
                    assert_equal(page.evaluate("window.sentMessages"),[],"ring does not trigger an early send")
                    page.wait_for_function("window.sentMessages.length===1",timeout=18000)
                    assert_equal(page.evaluate("window.sentMessages"),["Compact status first prompt"],"real native send after deadline")
                    assert_equal(errors,[],"no uncaught page errors")
                    print("COMPACT_STATUS_RING_AND_DISPATCH",start,end,flush=True)
                    print("COMPACT_STATUS_RING_AND_DISPATCH_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
