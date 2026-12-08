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
     native.fill("Original queued task");page.locator("#tr-native-capture").click()
     wait(lambda r:len(r.get("state",{}).get("items",[]))==1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     page.locator(".tr-v19-count").first.fill("2");page.locator(".tr-v19-count").first.press("Enter")
     wait(lambda r:r["state"]["items"][0]["repeatRemaining"]==2)
     native.fill("Independent draft");page.locator(".tr-v19-edit").first.click()
     page.locator(".tr-v19-save").wait_for(timeout=7000)
     # Native link formatting may emit input from a descendant before a remount.
     native.evaluate("""e=>{e.innerHTML='<p>Überarbeite den Workshop.</p><p><a href="https://example.com/repo">https://example.com/repo</a></p>';e.querySelector('a').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));e.replaceWith(e.cloneNode(true))}""")
     revised=native.inner_text()
     page.wait_for_timeout(1000)
     assert_equal(page.locator(".tr-v19-save").count(),1,"nested input + remount retains editing")
     page.locator(".tr-v19-save").click()
     wait(lambda r:r["state"]["items"][0]["prompt"]==revised.strip() and not r["state"]["userPaused"])
     assert_equal(native.inner_text(),"Independent draft","restored independent draft")
     assert_equal(state()["state"]["items"][0]["repeatRemaining"],2,"repeat unchanged")
     assert_equal(page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),None,"journal released")
     # Simulate an editor replacement with an unsignalled revision. This
     # is ambiguous, so the extension must not silently overwrite it.
     native.fill("Second independent draft");page.locator(".tr-v19-edit").first.click()
     page.locator(".tr-v19-save").wait_for(timeout=7000)
     native.evaluate("""e=>{const n=e.cloneNode(false);n.textContent='Unsaved revision after native remount';e.replaceWith(n)}""")
     page.locator(".tr-v19-edit-recovery").wait_for(timeout=7000)
     assert_equal(native.inner_text(),"Unsaved revision after native remount","conflicting text preserved")
     assert_equal(page.locator(".tr-v19-edit-cancel").count(),1,"conflict exposes Cancel")
     assert_equal(page.get_by_text("Edit paused",exact=True).count(),0,"no separate paused edit mode")
     page.locator(".tr-v19-save").click()
     wait(lambda r:r["state"]["items"][0]["prompt"]=="Unsaved revision after native remount" and not r["state"]["userPaused"])
     assert_equal(native.inner_text(),"Second independent draft","original restored after explicit resume")
     assert_equal(page.evaluate("window.sentMessages"),[],"no native sends during edit")
     assert_equal(page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),None,"recovery journal released")
     print("EDIT_RESUME_CONFLICT_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
