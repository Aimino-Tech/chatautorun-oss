"""Canonical UXT-14: unfinished inline edits survive concurrent second-view queue mutations.

Runs on a disposable local TLS fixture against the extracted Store ZIP.
"""
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_panel

def run():
    with tempfile.TemporaryDirectory(prefix="tr-inline-unsaved-") as tmp:
        root=pathlib.Path(tmp)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
            "-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem"),"-days","1",
            "-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(root/"cert.pem"),str(root/"key.pem"))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(root/"profile"))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until="domcontentloaded")
                    manager=wait_panel(page)
                    inline=page.locator("#tr-inline-composer-queue")
                    inline.locator(".tr-inline-toggle").click()
                    field=inline.locator(".tr-inline-compose-input")
                    field.fill("Original item one")
                    inline.locator(".tr-inline-add").click()
                    page.wait_for_function("""() => document.querySelectorAll(
                      '#tr-inline-composer-queue .tr-inline-item').length===1""")
                    inline.locator(".tr-inline-item-edit").first.click()
                    edit=inline.locator(".tr-inline-item-editor")
                    edit.fill("Unsaved draft MUST survive external changes")
                    manager.locator(".cgpt-lb-new-message").click()
                    manager.locator(".cgpt-lb-loop-prompt").fill("Second item from right manager")
                    manager.locator(".cgpt-lb-loop-add").click()
                    page.wait_for_function("""() => {
                      const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                      return q.queues?.[location.origin+location.pathname]?.items?.length===2;
                    }""", timeout=8000)
                    page.wait_for_timeout(1250)
                    assert edit.count()==1, "focused inline edit was lost after other view added queue item"
                    assert edit.input_value()=="Unsaved draft MUST survive external changes",(
                        "unsaved draft changed silently",edit.input_value())
                    assert "Queue changed elsewhere" in inline.locator(".tr-inline-notice").inner_text() or (
                        "Queue anderswo geändert" in inline.locator(".tr-inline-notice").inner_text())
                    inline.locator(".tr-inline-save").click()
                    page.wait_for_function("""() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                        const items=q.queues?.[location.origin+location.pathname]?.items;
                        return items?.length===2 && items[0]?.prompt==='Unsaved draft MUST survive external changes';
                    }""")
                    assert inline.locator(".tr-inline-item").count()==2, "saved edit must refresh to latest two-view queue"
                    # The inverse conflict is more dangerous: a removed item
                    # must NOT be restored by pressing Save on an old edit.
                    inline.locator(".tr-inline-item-edit").first.click()
                    stale=inline.locator(".tr-inline-item-editor")
                    stale.fill("Must not resurrect deleted item")
                    manager.locator(".cgpt-lb-next-prompt-remove").first.click()
                    page.wait_for_function("""() => {
                        const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                        return q.queues?.[location.origin+location.pathname]?.items?.length===1;
                    }""")
                    assert stale.count()==1 and stale.input_value()=="Must not resurrect deleted item"
                    inline.locator(".tr-inline-save").click()
                    assert stale.count()==1, "stale Save must reject and preserve human text for review"
                    inline.locator(".tr-inline-cancel").click()
                    page.wait_for_function("""() => document.querySelectorAll(
                      '#tr-inline-composer-queue .tr-inline-item').length===1""")
                    assert page.evaluate("window.sentMessages.length")==0
                    print("SPEC_UXT_14_CROSS_VIEW_DRAFT_AND_STALE_DELETE_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown();server.server_close()

if __name__=="__main__":run()
