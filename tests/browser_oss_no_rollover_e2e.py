"""Exact OSS package: maximum-length warning cannot start a new chat or send."""
import pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,wait_v19_controller,queue_v19_native,get_queue,set_session

def run():
    with tempfile.TemporaryDirectory(prefix="oss-no-rollover-") as work:
        w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(w/"profile"))
                try:
                    page=ctx.pages[0];errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                    page.add_init_script("window.__ossInitialFetch=window.fetch")
                    page.goto(HOST);wait_v19_controller(page);assert_packaged_version(ctx)
                    assert_equal(page.evaluate("window.fetch!==window.__ossInitialFetch"),True,"local GET optimizer installed")
                    assert_equal(page.evaluate("document.documentElement.getAttribute('data-cgpt-lb-main-version')"),"1.5.3","long-chat optimizer version active")
                    assert_equal(page.evaluate("Array.from(document.scripts).some(s=>s.src.includes('mainWorld.js'))"),False,"no page network script injected")
                    worker=ctx.service_workers[0]
                    # An old enabled preference must never reactivate the removed feature.
                    worker.evaluate("async()=>chrome.storage.local.set({automaticRollover:true,apiCacheMaxKb:384})")
                    queue_v19_native(page,"Keep this prompt in its original chat.")
                    page.locator(".tr-v19-count").first.fill("3")
                    page.locator(".tr-v19-count").first.press("Enter")
                    page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===3")
                    page.evaluate("showMaxLengthNotice();finishGeneration()")
                    page.wait_for_function("document.querySelector('.tr-v19-send')?.disabled")
                    page.wait_for_timeout(12000)
                    assert_equal(page.url,HOST,"conversation-limit route unchanged")
                    assert_equal(page.evaluate("window.__newChatClicks"),0,"no New Chat action")
                    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"no automatic send at limit")
                    assert_equal(get_queue(page)["queues"][HOST]["items"][0]["repeatRemaining"],3,"repeat budget unchanged")
                    # The OSS popup exposes only the queue toggle and timing controls.
                    page.locator("#tr-v19-settings-launcher").click()
                    frame=page.frame_locator("#tr-v19-settings-panel iframe")
                    assert_equal(frame.locator("details.advanced").count(),0,"advanced settings removed")
                    assert_equal(frame.locator("#queueBusyEnter,#metrics,#automaticRollover,#debug,#refreshMetrics,#applyFastPreset").count(),0,"additional settings and diagnostics absent")
                    frame.locator("#nextPromptQueueEnabled").uncheck()
                    assert_equal(worker.evaluate("async()=>{let x=await chrome.storage.local.get(['nextPromptQueueEnabled','apiCacheMaxKb']);return x.nextPromptQueueEnabled===false&&x.apiCacheMaxKb===384}"),True,"queue toggle saves without overwriting internal performance preference")
                    frame.locator("#languageMode").select_option("de")
                    assert_equal(frame.locator("#languageMode").input_value(),"de","German interface remains available")
                    frame.locator("#prMinimize").click()
                    # A checkpoint left by an older build is preserved but not executed.
                    old={"type":"max-length","phase":"handoff-clicked","oldRoute":HOST,"targetRoute":"","savedItems":get_queue(page)["queues"][HOST]["items"],"handoffIntro":"Do not send this."}
                    set_session(page,{"cgptLongChatLoader.recovery.v1":old})
                    page.reload();wait_v19_controller(page)
                    page.wait_for_timeout(5000)
                    assert_equal(page.url,HOST,"legacy transfer checkpoint cannot navigate")
                    assert_equal(page.evaluate("window.__newChatClicks"),0,"legacy transfer cannot click New Chat")
                    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"legacy transfer cannot send introduction")
                    assert_equal(page.evaluate("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1'))"),old,"legacy checkpoint remains intact")
                    assert_equal(get_queue(page)["queues"][HOST]["items"][0]["repeatRemaining"],3,"queue retained across reload")
                    assert_equal(errors,[],"no uncaught browser errors")
                    print("OSS_NO_ROLLOVER_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
