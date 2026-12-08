"""Isolated ChatAutoRun accessibility and narrow-viewport QA; never sends messages."""
import pathlib
import ssl
import subprocess
import tempfile
import threading
import http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_panel

def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-readable-") as td:
        root = pathlib.Path(td)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
            "-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem"),"-days","1",
            "-subj","/CN=chatgpt.com"],stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,check=True)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(root/"cert.pem"),str(root/"key.pem"))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(root/"profile"))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.set_viewport_size({"width":320,"height":700})
                    page.goto(HOST,wait_until="domcontentloaded")
                    panel=wait_panel(page)
                    panel.locator(".cgpt-lb-new-message").click()
                    panel.locator(".cgpt-lb-loop-prompt").fill("Keep the next step ready.")
                    panel.locator(".cgpt-lb-loop-add").click()
                    assert panel.locator(".cgpt-lb-next-prompt-row").count()==1
                    assert page.evaluate("window.sentMessages.length")==0
                    bounds=panel.evaluate("""el=>({left:el.getBoundingClientRect().left,
                      right:el.getBoundingClientRect().right,
                      overflow:el.scrollWidth>el.clientWidth+1})""")
                    assert bounds["left"]>=-1 and bounds["right"]<=321 and not bounds["overflow"],bounds
                    for selector, minimum in [
                        (".cgpt-lb-next-prompt-meta",12),
                        (".cgpt-lb-item-countdown",11),
                        (".tr-list-header",12)]:
                        elt=panel.locator(selector).first
                        assert elt.count() and float(elt.evaluate("e=>parseFloat(getComputedStyle(e).fontSize)"))>=minimum,(selector,minimum)
                    for selector in [".cgpt-lb-next-panel-minimize",
                                     ".cgpt-lb-next-prompt-send",
                                     ".cgpt-lb-next-prompt-remove"]:
                        elt=panel.locator(selector).first
                        r=elt.bounding_box()
                        assert r and r["height"]>=32,(selector,r)
                        assert elt.get_attribute("aria-label"),selector
                    panel.locator(".cgpt-lb-next-prompt-send").first.focus()
                    page.keyboard.press("Shift+Tab")
                    assert panel.locator(":focus").count()==1,"Keyboard focus must not disappear"
                    assert page.evaluate("window.sentMessages.length")==0
                    workers=ctx.service_workers
                    if not workers: workers=[ctx.wait_for_event("serviceworker",timeout=5000)]
                    host=workers[0].url.split("/")[2]
                    popup=ctx.new_page()
                    popup.goto("chrome-extension://"+host+"/popup.html",wait_until="domcontentloaded")
                    assert popup.locator(".advanced").evaluate("(e)=>!e.open")
                    assert popup.locator("body").evaluate("e=>parseFloat(getComputedStyle(e).fontSize)")>=13
                    popup.locator("#languageMode").select_option("en")
                    assert "Keep the conversation moving" in popup.locator(".intro").inner_text()
                    popup.locator("#languageMode").select_option("de")
                    popup.wait_for_timeout(200)
                    assert "Weiterarbeiten" in popup.locator(".intro").inner_text()
                    print("ACCESSIBLE_LAUNCH_E2E_PASS",flush=True)
                finally:
                    ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=="__main__":
    run()
