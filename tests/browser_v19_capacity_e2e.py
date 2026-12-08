"""SCN06: 100 real native captures, scrollable queue and durable tail actions."""
import http.server
import os
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, get_queue, assert_equal, assert_packaged_version

def run():
    with tempfile.TemporaryDirectory(prefix="v19-capacity-") as tmp:
        w = pathlib.Path(tmp)
        cert, key = w/"cert.pem", w/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server = http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(cert,key)
        server.socket = tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx = launch(p,str(w/"profile"))
                try:
                    page = ctx.pages[0]
                    page.goto(HOST)
                    page.locator("#tr-native-capture").wait_for()
                    assert_packaged_version(ctx)
                    page.add_style_tag(path=str(pathlib.Path(__file__).parent/"fixtures/v19-host-visual.css"))
                    root = page.locator("#tr-inline-composer-queue")
                    native = page.locator("#prompt-textarea")
                    rows = root.locator(".tr-v19-row")
                    def items():
                        return get_queue(page)["queues"][HOST]["items"]
                    assert_equal(root.count(),0,"empty queue has no surface")
                    for i in range(1,101):
                        native.fill(f"/queue capacity item {i:03d}")
                        native.press("Enter")
                        page.wait_for_function("""n=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===n && !document.querySelector('#prompt-textarea').innerText.trim()""",arg=i,timeout=12000)
                        if i==1:
                            root.locator(".tr-v19-pause").click()
                            page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].userPaused")
                        if i%10==0:
                            print(f"CAPTURED {i}",flush=True)
                    native.fill("/queue capacity overflow 101")
                    native.press("Enter")
                    page.wait_for_timeout(300)
                    assert_equal(native.inner_text(),"/queue capacity overflow 101","full queue preserves overflow draft")
                    assert_equal(len(items()),100,"full queue refuses 101st capture")
                    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"overflow never submits")
                    native.fill("")
                    expected=[f"capacity item {i:03d}" for i in range(1,101)]
                    assert_equal([i["prompt"] for i in items()],expected,"all 100 captured items remain FIFO")
                    assert_equal(len({i["id"] for i in items()}),100,"all 100 durable IDs unique")
                    # Current native UX reveals a newly queued row. Collapse through the real control.
                    if rows.count():
                        root.locator(".tr-v19-expand").click()
                    assert_equal(rows.count(),0,"collapsed header hides all 100 rows")
                    assert_equal(24<=root.bounding_box()["height"]<=54,True,"100 items retain compact single-header height")
                    root.locator(".tr-v19-expand").click()
                    assert_equal(rows.count(),100,"expanded queue renders all 100 items")
                    listing=root.locator(".tr-v19-list")
                    assert_equal(listing.evaluate("e=>e.scrollHeight>e.clientHeight && e.clientHeight<=260 && e.scrollWidth<=e.clientWidth+1"),True,"expanded list is bounded and vertically scrollable")
                    assert_equal(root.get_by_role("button",name="100 queued · 100 remaining sends · Collapse queue",exact=True).count(),1,"100-item accessible count correct")
                    out=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if out: page.screenshot(path=str(pathlib.Path(out)/"capacity-top.png"))
                    rows.last.locator(".tr-v19-up").scroll_into_view_if_needed()
                    assert_equal(listing.evaluate("e=>e.scrollTop>0"),True,"tail reachable by scrolling")
                    rows.last.locator(".tr-v19-up").click()
                    assert_equal(items()[-1]["repeatRemaining"],2,"tail repeat action affects last item")
                    rows.last.locator(".tr-v19-grip").press("Alt+ArrowUp")
                    assert_equal([i["prompt"] for i in items()[-2:]],expected[-2:][::-1],"tail keyboard reorder correct")
                    if out: page.screenshot(path=str(pathlib.Path(out)/"capacity-tail.png"))
                    rows.last.locator(".tr-v19-remove").click()
                    assert_equal(len(items()),99,"tail deletion removes exactly one")
                    assert_equal(items()[-1]["prompt"],expected[-1],"correct retained tail")
                    assert_equal(items()[-1]["repeatRemaining"],2,"tail repeat survives reorder and deletion")
                    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"no native dispatch during paused stress")
                    other=ctx.new_page();other.goto(HOST)
                    other.locator(".tr-v19-head-count").wait_for(timeout=15000)
                    assert_equal(other.locator(".tr-v19-row").count(),0,"peer queue initially collapsed")
                    other.locator(".tr-v19-expand").click()
                    other.locator(".tr-v19-row").first.wait_for(timeout=15000)
                    hydrated=get_queue(other)["queues"][HOST]
                    assert_equal([i["prompt"] for i in hydrated["items"]],expected[:-2]+[expected[-1]],"new tab hydrates the exact 99 retained items")
                    assert_equal(hydrated["items"][-1]["repeatRemaining"],2,"new tab hydrates updated tail repeat")
                    assert_equal(hydrated["userPaused"],True,"queue pause durable")
                    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"no native dispatch after peer hydration")
                    print("V19_CAPACITY_PASS",flush=True)
                finally:
                    ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=="__main__":
    run()
