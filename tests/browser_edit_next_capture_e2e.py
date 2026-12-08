"""Existing draft + edit acquisition, composer remount, Save and Cancel."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version
def run():
 with tempfile.TemporaryDirectory(prefix="edit-draft-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx);page.locator("#tr-native-capture").wait_for()
     page.add_style_tag(content="#prompt-textarea{white-space:pre-wrap;overflow-wrap:anywhere}")
     worker=ctx.service_workers[0];page.on("pageerror",lambda e:print("PAGEERROR",e,flush=True))
     def state():
      return worker.evaluate("""async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route]||{}""",HOST)
     def wait(pred,timeout=10):
      end=time.monotonic()+timeout
      while time.monotonic()<end:
       r=state()
       if pred(r):return r
       page.wait_for_timeout(100)
      raise AssertionError("state timeout "+str(state())[:1600])
     def diag():
      print("DIAG",page.locator(".tr-inline-notice").all_text_contents(),page.locator(".tr-inline-summary").all_text_contents(),state().get("state"),page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),flush=True)
     native=page.locator("#prompt-textarea")
     native.fill("Queue original");page.locator("#tr-native-capture").click()
     wait(lambda r:len(r.get("state",{}).get("items",[]))==1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     count=page.locator(".tr-v19-count").first;count.fill("4");count.press("Enter")
     wait(lambda r:r["state"]["items"][0]["repeatRemaining"]==4)
     original="My unscheduled draft"
     native.fill(original);page.locator(".tr-v19-edit").first.click()
     try:page.locator(".tr-v19-save").wait_for(timeout=6000)
     except Exception:
      diag();raise
     native.fill("Unsaved queued edit")
     page.reload();page.locator("#tr-native-capture").wait_for()
     page.add_style_tag(content="#prompt-textarea{white-space:pre-wrap;overflow-wrap:anywhere}")
     # The provider may restore its earlier native draft on remount/reload.
     native.fill(original)
     page.locator("#tr-native-capture").click()
     page.wait_for_timeout(500)
     assert_equal(len(state()["state"]["items"]),1,"interrupted edit cannot silently enqueue")
     assert_equal(native.inner_text(),original,"new draft preserved")
     page.locator(".tr-v19-edit-recovery .tr-v19-save").wait_for(timeout=6000)
     page.locator(".tr-v19-edit-recovery .tr-v19-save").click()
     page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
     wait(lambda r:r["state"]["items"][0]["prompt"]=="Unsaved queued edit" and not r["state"]["userPaused"])
     assert_equal(native.inner_text(),original,"original draft restored")
     page.locator("#tr-native-capture").click()
     wait(lambda r:len(r.get("state",{}).get("items",[]))==2)
     assert_equal([i["prompt"] for i in state()["state"]["items"]],["Unsaved queued edit",original],"schedule next draft after interrupted edit")
     assert_equal(state()["state"]["userPaused"],False,"edit releases temporary pause")
     assert_equal(page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),None,"no orphan edit journal")
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     # Abandon a different interrupted edit explicitly, keeping the new draft.
     native.fill("Draft before cancel")
     page.locator(".tr-v19-edit").first.click()
     page.locator(".tr-v19-save").wait_for(timeout=6000)
     native.fill("Unsaved cancelled edit")
     page.reload();page.locator("#tr-native-capture").wait_for()
     native.fill("A new unrelated draft")
     page.locator(".tr-v19-edit-recovery .tr-v19-edit-cancel").click()
     wait(lambda r:not r["state"]["userPaused"])
     page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')")
     assert_equal(native.inner_text(),"A new unrelated draft","cancel preserves newer native draft")
     assert_equal(state()["state"]["items"][0]["prompt"],"Unsaved queued edit","cancel does not commit interrupted edit")
     page.locator("#tr-native-capture").click()
     wait(lambda r:len(r.get("state",{}).get("items",[]))==3)
     assert_equal(state()["state"]["items"][2]["prompt"],"A new unrelated draft","capture after explicit cancellation")
     assert_equal(page.evaluate("window.sentMessages"),[],"no sends during editing")
     print("EDIT_NEXT_CAPTURE_RECOVERY_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
