"""Wiki UXT-10 and UXT-16: inline queue size at compact windows and high zoom."""
import pathlib, ssl, subprocess, tempfile, threading, http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, wait_v19_controller, queue_v19_native, assert_packaged_version

def geometry(page, label):
    d=page.evaluate("""() => {
      const node=document.querySelector('#tr-inline-composer-queue');
      const tray=node.querySelector('.tr-v19-list');
      const native=document.getElementById('native-form');
      const editor=document.getElementById('prompt-textarea');
      const box=x=>x.getBoundingClientRect();
      const t=box(tray),n=box(native),z=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
      return {
        count:document.querySelectorAll('#tr-inline-composer-queue').length,
        trayHeight:t.height, maxHeight:Math.min(innerHeight*.36,310)*z,
        nativeWidth:n.width, nativeHeight:n.height, editorWidth:box(editor).width,
        nativeBelow:n.top>=box(node).bottom-2, horizontalOverflow:tray.scrollWidth>tray.clientWidth+2,
        visible:!!editor.getClientRects().length,
        zoom:z, viewport:[innerWidth,innerHeight]
      };
    }""")
    assert d["count"]==1 and d["visible"],(label,d)
    assert d["nativeWidth"]>100 and d["nativeHeight"]>10 and d["editorWidth"]>40,(label,d)
    assert d["nativeBelow"] and d["trayHeight"]<=d["maxHeight"]+4,(label,d)
    assert not d["horizontalOverflow"],(label,d)
    print("PASS",label,d,flush=True)

def run():
    with tempfile.TemporaryDirectory(prefix="tr-ux-bounds-") as tmp:
        root=pathlib.Path(tmp)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
          "-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem"),"-days","1",
          "-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(str(root/"cert.pem"),str(root/"key.pem"))
        server.socket=context.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                browser=launch(p,str(root/"profile"))
                try:
                    page=browser.pages[0] if browser.pages else browser.new_page()
                    page.set_viewport_size({"width":1024,"height":768})
                    page.goto(HOST,wait_until="domcontentloaded")
                    wait_v19_controller(page);assert_packaged_version(browser)
                    page.locator("#tr-native-capture").wait_for()
                    inline=page.locator("#tr-inline-composer-queue")
                    for idx in range(6):
                        queue_v19_native(page,"Safe queued item %d not to be submitted" % idx)
                    if not inline.locator(".tr-v19-row").count():inline.locator(".tr-v19-expand").click()
                    page.wait_for_function("document.querySelectorAll('#tr-inline-composer-queue .tr-v19-row').length===6")
                    assert page.evaluate("window.sentMessages.length")==0
                    geometry(page,"1024x768")
                    page.set_viewport_size({"width":768,"height":600})
                    page.wait_for_timeout(300)
                    geometry(page,"768x600")
                    page.evaluate("document.documentElement.style.zoom='200%'")
                    page.wait_for_timeout(350)
                    geometry(page,"768x600 zoom 200pct")
                    page.set_viewport_size({"width":390,"height":780})
                    page.wait_for_timeout(350)
                    geometry(page,"390x780 zoom 200pct")
                    # A passing no-overflow test must also prove that the user
                    # can actually reach and operate the trailing action.
                    last=inline.locator(".tr-v19-row").last
                    remove=last.locator(".tr-v19-remove")
                    assert remove.is_enabled()
                    remove.click(timeout=5000)
                    page.wait_for_function("document.querySelectorAll('#tr-inline-composer-queue .tr-v19-row').length===5")
                    assert page.locator("#prompt-textarea").is_visible()
                    assert page.locator("#send-button").is_visible()
                    assert page.evaluate("window.sentMessages.length")==0
                    # A genuine pointer action on the provider's native Send.
                    page.locator(".tr-v19-pause").click()
                    page.evaluate("finishGeneration()")
                    page.locator("#prompt-textarea").fill("Native send at 200 percent zoom")
                    page.locator("#send-button").click()
                    assert page.evaluate("window.sentMessages")==["Native send at 200 percent zoom"]
                    assert page.locator(".tr-v19-row").count()==5
                    print("PASS native Send works at narrow 200 percent zoom",flush=True)
                    print("SPEC_UXT_10_16_BROWSER_PASS",flush=True)
                finally:browser.close()
        finally:server.shutdown();server.server_close()

if __name__=="__main__":run()
