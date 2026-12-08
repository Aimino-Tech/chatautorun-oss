"""Synthetic host regression: explicit manager minimize/reopen and reload."""
import pathlib,ssl,subprocess,tempfile,threading,http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_panel,assert_packaged_version
def run():
 with tempfile.TemporaryDirectory() as tmp:
  root=pathlib.Path(tmp)
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(root/"key"),"-out",str(root/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(str(root/"cert"),str(root/"key"));server.socket=ctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    browser=launch(p,str(root/"profile"))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.goto(HOST,wait_until="domcontentloaded")
     assert_packaged_version(browser)
     page.wait_for_timeout(1800)
     panel=page.locator("#cgpt-lb-next-prompt-panel-v152")
     launcher=page.locator("#cgpt-lb-next-prompt-toggle-v152")
     assert not panel.is_visible() and not launcher.is_visible()
     print("PASS default native surface has no floating manager or launcher",flush=True)
     page.evaluate("sessionStorage.setItem('cgptLongChatLoader.nextPromptPanelCollapsed.v3','false')")
     page.reload(wait_until="domcontentloaded")
     wait_panel(page)
     panel.get_by_role("button",name="Minimize queue").click()
     launcher.wait_for(state="visible")
     panel.wait_for(state="hidden")
     assert launcher.locator("img.tr-launcher-logo").count()==1
     box=launcher.bounding_box();assert box and box["width"]==40 and box["height"]==40,box
     assert launcher.locator(".tr-launcher-badge").is_hidden()
     print("PASS minimize to 40x40 logo",flush=True)
     page.reload(wait_until="domcontentloaded")
     launcher.wait_for(state="visible")
     print("PASS launcher survives reload",flush=True)
     launcher.click()
     panel.wait_for(state="visible")
     assert launcher.is_hidden()
     print("PASS click launcher reopens manager",flush=True)
     panel.get_by_role("button",name="Minimize queue").click()
     launcher.wait_for(state="visible")
     print("PASS repeated minimize",flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
