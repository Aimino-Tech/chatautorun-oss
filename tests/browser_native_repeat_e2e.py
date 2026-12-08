"""Isolated Chromium test: native Repeat control, persistence and secondary menu."""
import pathlib,ssl,subprocess,tempfile,threading,http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_packaged_version,set_session,MAIN
def run():
 with tempfile.TemporaryDirectory() as tmp:
  d=pathlib.Path(tmp)
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(d/"key"),"-out",str(d/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(d/"cert"),str(d/"key"));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(d/"profile"))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.on("pageerror",lambda e:print("PAGEERROR",e,flush=True))
     page.goto(HOST,wait_until="domcontentloaded")
     assert_packaged_version(ctx)
     page.wait_for_timeout(1200)
     root=page.locator("#tr-inline-composer-queue")
     assert root.count()==0
     # Create a real queue item via the native composer and wait for durable MV3 enqueue.
     # Seeding sessionStorage after worker hydration is not a real user workflow:
     # an authoritative empty route must not resurrect stale local snapshots.
     native=page.locator('#prompt-textarea')
     native.fill('/queue Run tests')
     native.press('Enter')
     worker=ctx.service_workers[0]
     for _ in range(60):
      record=worker.evaluate("""async route=>{const k='cgptLongChatLoader.backgroundQueues.v1';return (await chrome.storage.local.get(k))[k]?.routes?.[route]}""",HOST)
      if record and record['state']['items']:break
      page.wait_for_timeout(100)
     assert record and len(record['state']['items'])==1
     assert record['state']['items'][0]['prompt']=='Run tests'
     row=root.locator(".tr-native-row")
     row.wait_for(timeout=12000)
     repeat=row.get_by_role("button",name="Remaining repeats: 1")
     h=row.bounding_box()["height"]
     repeat.click()
     popup=page.locator(".tr-native-repeat-popover")
     popup.wait_for()
     assert abs(row.bounding_box()["height"]-h)<1
     popup.get_by_role("button",name="Increase repeats").click()
     popup.get_by_role("spinbutton").fill("5")
     popup.get_by_role("button",name="Apply repeats").click()
     row.get_by_role("button",name="Remaining repeats: 5").wait_for()
     record=worker.evaluate("""async route=>{const k='cgptLongChatLoader.backgroundQueues.v1';return (await chrome.storage.local.get(k))[k]?.routes?.[route]}""",HOST)
     assert record['state']['items'][0]['repeatRemaining']==5
     row.get_by_role("button",name="More actions").click()
     menu=page.locator(".tr-native-menu.tr-native-popover")
     menu.wait_for()
     assert menu.get_by_role("spinbutton").count()==0
     page.keyboard.press("Escape")
     assert not menu.is_visible()
     page.reload(wait_until="domcontentloaded")
     row.get_by_role("button",name="Remaining repeats: 5").wait_for(timeout=12000)
     print("NATIVE_REPEAT_BROWSER_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
