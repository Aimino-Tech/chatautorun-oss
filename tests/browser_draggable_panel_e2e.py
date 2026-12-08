"""Isolated real-Chromium pointer regression for the expanded ChatAutoRun window."""
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, FIXTURE, launch, wait_panel, assert_equal

PANEL="#cgpt-lb-next-prompt-panel-v152"
KEY="cgptLongChatLoader.panelPosition.v1"
HANDLE=".cgpt-lb-next-panel-title"

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        payload=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def log_message(self,*_): pass

def box(page):return page.locator(PANEL).bounding_box()

def assert_at(page,where,msg):
    current=box(page)
    assert abs(current["x"]-where["left"])<=2 and abs(current["y"]-where["top"])<=2,(msg,current,where)
    print("PASS",msg,flush=True)

def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-panel-drag-") as rootdir:
        root=pathlib.Path(rootdir)
        cert=root/"cert.pem";key=root/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
          "-keyout",str(key),"-out",str(cert),"-days","1",
          "-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as playwright:
                ctx=launch(playwright,str(root/"profile"))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.set_viewport_size({"width":1280,"height":900})
                    errors=[]
                    page.on("pageerror",lambda err:errors.append(str(err)))
                    page.goto(HOST,wait_until="domcontentloaded")
                    panel=wait_panel(page)
                    old=box(page)
                    start=page.locator(PANEL+" "+HANDLE).bounding_box()
                    x=start["x"]+min(start["width"]*.4,100)
                    y=start["y"]+start["height"]/2
                    page.mouse.move(x,y)
                    page.mouse.down()
                    page.mouse.move(x-440,y-300,steps=12)
                    page.mouse.up()
                    page.wait_for_timeout(300)
                    new=box(page)
                    assert abs((new["x"]-old["x"])+440)<9,(old,new)
                    assert abs((new["y"]-old["y"])+300)<9,(old,new)
                    assert panel.is_visible(),"drag keeps expanded panel open"
                    location=page.evaluate("(key)=>JSON.parse(localStorage.getItem(key))",KEY)
                    assert_at(page,location,"drag persists actual panel position")
                    print("EXPANDED_PANEL_DRAG_PASS",flush=True)

                    # Queue redraw (adding an item) must not snap the header back.
                    panel.locator(".cgpt-lb-new-message").click()
                    panel.locator(".cgpt-lb-loop-prompt").fill("Keep this queued, not sent")
                    panel.locator(".cgpt-lb-loop-add").click()
                    page.wait_for_timeout(250)
                    assert_at(page,location,"queue rerender retains window position")
                    page.wait_for_timeout(500)
                    assert_at(page,location,"ongoing status refresh retains position")
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                      "drag and queue UI never send ChatGPT messages")

                    # Minimize and reopen: launcher & panel each have a
                    # separate persistent position and distinct drag affordance.
                    panel.locator(".cgpt-lb-next-panel-minimize").click()
                    assert_equal(page.locator(PANEL).count(),0,"minimize remains clickable")
                    page.locator("#cgpt-lb-next-prompt-toggle-v152").click()
                    assert_equal(page.locator(PANEL).count(),1,"launcher reopens window")
                    assert_at(page,location,"reopened panel retains dragged position")

                    page.reload(wait_until="domcontentloaded")
                    wait_panel(page)
                    assert_at(page,location,"full document reload retains panel position")

                    # Resize clamps the whole panel into viewport, including
                    # its scrollable content, and restores saved preference.
                    page.set_viewport_size({"width":390,"height":700})
                    page.wait_for_timeout(300)
                    small=box(page)
                    assert small["x"]>=0 and small["x"]+small["width"]<=391,small
                    assert small["y"]>=0 and small["y"]+small["height"]<=701,small
                    page.set_viewport_size({"width":1280,"height":900})
                    page.wait_for_timeout(300)
                    assert_at(page,location,"responsive resize restores original position")

                    panel=page.locator(PANEL)
                    panel.locator(".cgpt-lb-next-panel-minimize").click()
                    assert_equal(page.locator(PANEL).count(),0,"close remains clickable")
                    page.locator("#cgpt-lb-next-prompt-toggle-v152").click()
                    assert_equal(page.locator(PANEL).count(),1,
                      "launcher reopens minimized window")
                    assert_at(page,location,"launcher preserves window placement")
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                      "no accidental native sends")
                    assert not errors,errors
                    print("DRAGGABLE_EXPANDED_PANEL_BROWSER_PASS",flush=True)
                finally:ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=="__main__":run()
