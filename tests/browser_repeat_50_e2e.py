"""Repeat-limit and delivery regression against an isolated real Chromium fixture.
Set SB11_FULL_REPEAT_RUN=1 to exercise all 50 native sends with production timing.
"""
import os, pathlib, tempfile, subprocess, http.server, ssl, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, assert_packaged_version, wait_v19_controller, queue_v19_native, set_v19_plan_a_delay, get_queue, assert_equal

def run():
    with tempfile.TemporaryDirectory(prefix="sb11-repeat50-") as td:
        d=pathlib.Path(td)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(d/"key"),"-out",str(d/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(d/"cert"),str(d/"key"))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(d/"profile"))
                try:
                    page=ctx.pages[0]
                    errors=[]
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    page.goto(HOST,wait_until="domcontentloaded")
                    assert_packaged_version(ctx)
                    wait_v19_controller(page)
                    set_v19_plan_a_delay(page,5)
                    queue_v19_native(page,"SB11 repeat-limit test")
                    root=page.locator("#tr-inline-composer-queue")
                    root.locator(".tr-v19-pause").click()
                    if not root.locator(".tr-v19-count").count():root.locator(".tr-v19-expand").click()
                    field=root.locator(".tr-v19-count")
                    def remaining():
                        return (get_queue(page) or {}).get("queues",{}).get(HOST,{}).get("items",[])
                    def wait_count(n):
                        page.wait_for_function("""n=>{const x=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[];return n===0?!x.length:x.length===1&&x[0].repeatRemaining===n}""",arg=n,timeout=20000)
                    field.fill("50");field.press("Enter");wait_count(50)
                    assert_equal(field.get_attribute("aria-valuemax"),"50","accessible maximum")
                    assert_equal(root.locator(".tr-v19-up").is_disabled(),True,"increment disabled at 50")
                    for invalid in ("51","100","0","-1","1.5"):
                        field.fill(invalid);field.press("Enter")
                        assert_equal(field.get_attribute("aria-invalid"),"true","reject "+invalid)
                        assert_equal(remaining()[0]["repeatRemaining"],50,"durable count unchanged")
                        field.press("Escape")
                    field.press("ArrowUp");wait_count(50)
                    worker=ctx.service_workers[0]
                    def durable():
                        return worker.evaluate("""async route=>{const k='cgptLongChatLoader.backgroundQueues.v1';return (await chrome.storage.local.get(k))[k]?.routes?.[route]?.state?.items||[]}""",HOST)
                    for _ in range(40):
                        if durable() and durable()[0]["repeatRemaining"]==50:break
                        page.wait_for_timeout(100)
                    assert_equal(durable()[0]["repeatRemaining"],50,"background count 50")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out:
                        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(pathlib.Path(out)/"repeat50.png"))
                    page.reload(wait_until="domcontentloaded")
                    root.locator(".tr-v19-expand").wait_for()
                    wait_count(50)
                    assert_equal(page.evaluate("window.sentMessages.length"),0,"no sends during pause or reload")
                    assert_equal(remaining()[0]["repeatRemaining"],50,"repeat count persists after reload")
                    page.evaluate("finishGeneration()")
                    root.locator(".tr-v19-pause").click()
                    total=50 if os.environ.get("SB11_FULL_REPEAT_RUN")=="1" else 3
                    for n in range(1,total+1):
                        page.wait_for_function("n=>window.sentMessages.length===n",arg=n,timeout=30000)
                        wait_count(50-n)
                        assert_equal(page.evaluate("window.sentMessages.at(-1)"),"SB11 repeat-limit test",f"execution {n} exact prompt")
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),n,f"execution {n} exactly one native attempt")
                        if n==1: page.wait_for_timeout(1200)
                        assert_equal(page.evaluate("window.sentMessages.length"),n,"no duplicate before fresh reply")
                        page.evaluate("""n=>{const a=document.createElement('article');a.dataset.testid='conversation-turn-repeat-a'+n;a.dataset.messageAuthorRole='assistant';a.textContent='Fixture reply '+n;document.querySelector('#conversation').appendChild(a)}""",n)
                    if total==50:
                        page.wait_for_timeout(12000)
                        assert_equal(page.evaluate("window.sentMessages.length"),50,"no 51st execution")
                        assert_equal(root.count(),0,"queue hidden when exhausted")
                    else:
                        root.locator(".tr-v19-pause").click()
                        assert_equal(remaining()[0]["repeatRemaining"],47,"47 remaining after three executions")
                    assert_equal(errors,[],"zero page errors")
                    print("REPEAT_50_BROWSER_EXECUTIONS",total,flush=True)
                    print("REPEAT_50_BROWSER_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
