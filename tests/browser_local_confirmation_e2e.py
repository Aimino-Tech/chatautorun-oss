"""Actual MV3 local confirmation controls, no native dialogs or accidental sends."""
import pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,get_queue
def run():
 with tempfile.TemporaryDirectory(prefix="local-confirm-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];dialogs=[];errors=[]
     page.on("dialog",lambda d:(dialogs.append(d.message),d.dismiss()))
     page.on("pageerror",lambda e:errors.append(str(e)))
     page.goto(HOST);assert_packaged_version(ctx)
     native=page.locator("#prompt-textarea");native.wait_for()
     page.locator("#tr-native-capture").wait_for()
     def count():return len((get_queue(page) or {}).get("queues",{}).get(HOST,{}).get("items",[]))
     for i in range(2):
      native.fill("/queue fixture "+str(i));native.press("Enter")
      page.wait_for_function("(n)=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===n",arg=i+1)
     native.fill("private draft stays")
     page.locator(".tr-v19-clear").click()
     page.locator(".tr-local-confirm-cancel").click(timeout=5000)
     assert_equal(count(),2,"cancel retains both messages")
     page.locator(".tr-v19-clear").click()
     page.locator(".tr-local-confirm-accept").click(timeout=5000)
     page.wait_for_function("()=>!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length")
     assert_equal(native.inner_text(),"private draft stays","queue clear preserves draft")
     assert_equal(page.evaluate("window.sentMessages"),[],"queue clear never sends")
     native.fill("/goal confirm locally");native.press("Enter")
     page.locator("#tr-goal-objective").wait_for()
     page.locator("#tr-mode-cancel").click()
     page.locator("#tr-b2-modes").wait_for(state="detached")
     assert_equal(page.evaluate("window.sentMessages"),[],"Goal clear never sends")
     page.locator("#tr-v19-settings-launcher").click()
     frame=page.frame_locator("#tr-v19-settings-panel iframe")
     frame.locator("#v19Mode").select_option("interval")
     frame.locator("#v19Duration").fill("30")
     frame.locator("#v19Unit").select_option("1")
     frame.locator("#v19Apply").click()
     frame.locator(".tr-local-confirm-cancel").click(timeout=5000)
     assert_equal(get_queue(page)["queues"][HOST]["planBEnabled"],False,"cancel retains reply mode")
     frame.locator("#v19Apply").click()
     frame.locator(".tr-local-confirm-accept").click(timeout=5000)
     frame.locator("#v19TimingHint").get_by_text("Applied",exact=False).wait_for(timeout=10000)
     assert_equal(get_queue(page)["queues"][HOST]["planBEnabled"],True,"confirmed interval saved")
     assert_equal(dialogs,[],"zero native browser dialogs")
     assert_equal(errors,[],"zero page errors")
     assert_equal(page.evaluate("window.sentMessages"),[],"all UI-only actions send nothing")
     print("LOCAL_CONFIRMATION_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
