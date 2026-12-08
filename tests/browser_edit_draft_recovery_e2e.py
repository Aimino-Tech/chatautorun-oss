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
     # A native editor can refuse the insert transaction. A refused open
     # must restore the pause state and must not strand the edit journal.
     native.fill("Personal draft before refused edit")
     page.evaluate("""()=>{const e=document.querySelector('#prompt-textarea');
       e.classList.add('ProseMirror');window.refusals=0;
       window.refuseEdit=()=>{if(e.innerText==='Queue original'){window.refusals++;e.textContent='Personal draft before refused edit'}};
       e.addEventListener('input',window.refuseEdit)}""")
     page.locator(".tr-v19-edit").first.click()
     page.wait_for_function("window.refusals>0")
     page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=6000)
     wait(lambda r:not r["state"]["userPaused"])
     assert_equal(native.inner_text(),"Personal draft before refused edit","failed open keeps exact personal draft")
     assert_equal(page.locator(".tr-v19-edit-recovery").count(),0,"failed open does not strand recovery controls")
     assert_equal(page.locator("#send-button").is_visible(),True,"native Send available after refused edit")
     assert_equal(state()["state"]["items"][0]["prompt"],"Queue original","failed open never changes queued prompt")
     page.evaluate("""()=>{const e=document.querySelector('#prompt-textarea');e.removeEventListener('input',window.refuseEdit);e.classList.remove('ProseMirror')}""")
     for prior in (False,True):
      if prior:page.locator(".tr-v19-pause").click();wait(lambda r:r["state"]["userPaused"])
      original=state()["state"]["items"][0]["prompt"]
      draft="Personal draft "+str(prior); revised="Updated queue "+str(prior)
      native.fill(draft);page.locator(".tr-v19-edit").first.click()
      try:page.locator(".tr-v19-save").wait_for(timeout=6000)
      except Exception:diag();raise
      assert_equal(native.inner_text(),original,"edit loads queued prompt")
      native.fill(revised)
      page.evaluate("""()=>{const old=document.querySelector('#prompt-textarea');old.replaceWith(old.cloneNode(true))}""")
      page.wait_for_timeout(1000)
      assert_equal(page.locator(".tr-v19-save").count(),1,"Save survives editor remount")
      assert_equal(native.inner_text(),revised,"edit text survives remount")
      # Provider re-render can remove extension-owned actions while keeping
      # the same editor and queue signature. The controls must self-heal.
      page.evaluate("""()=>{document.querySelector('.tr-v19-edit-actions').remove();
        document.querySelector('.tr-v19-edit-header').remove();
        const n=document.createElement('span');n.textContent='fixture rerender';
        document.querySelector('form').append(n)}""")
      page.locator(".tr-v19-save").wait_for(timeout=6000)
      assert_equal(page.locator(".tr-v19-edit-cancel").count(),1,"Cancel restored exactly once")
      assert_equal(page.locator(".tr-v19-edit-recovery").count(),0,"normal remount never enters recovery")
      assert_equal(native.inner_text(),revised,"control remount preserves edit text")
      page.locator(".tr-v19-save").click()
      try:page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
      except Exception:diag();raise
      wait(lambda r:r["state"]["items"][0]["prompt"]==revised and r["state"]["userPaused"]==prior and not r["state"]["reason"].startswith("user-edit:"))
      assert_equal(native.inner_text(),draft,"original draft restored on Save")
      assert_equal(state()["state"]["items"][0]["repeatRemaining"],4,"repeat unchanged")
      native.fill("Cancel original "+str(prior));page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for(timeout=6000)
      native.fill("Discard this edit");page.locator(".tr-v19-edit-cancel").click()
      page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
      wait(lambda r:r["state"]["userPaused"]==prior and not r["state"]["reason"].startswith("user-edit:"))
      assert_equal(native.inner_text(),"Cancel original "+str(prior),"original draft restored on Cancel")
      assert_equal(state()["state"]["items"][0]["prompt"],revised,"Cancel does not modify queued text")
      assert_equal(page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),None,"journal released")
     # The fixture has an active response. Reserved commands are literal
     # text inside Edit, not commands or requests to capture/send.
     native.fill("Draft for next queue entry")
     page.locator(".tr-v19-edit").first.click()
     page.locator(".tr-v19-save").wait_for(timeout=6000)
     native.fill("/goal literal edited text")
     native.press("Shift+Enter")
     page.keyboard.type("Second line")
     revised=native.inner_text()
     assert_equal("/goal literal edited text" in revised and "Second line" in revised,True,"Shift+Enter inserts a newline in Edit")
     assert_equal(page.locator(".tr-v19-save").count(),1,"Shift+Enter stays in Edit")
     native.press("Enter")
     page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
     wait(lambda r:r["state"]["items"][0]["prompt"]==revised.strip())
     assert_equal(native.inner_text(),"Draft for next queue entry","Enter saves edit, restores personal draft")
     assert_equal(len(state()["state"]["items"]),1,"literal slash command does not enqueue or activate mode")
     page.locator(".tr-v19-edit").first.click()
     page.locator(".tr-v19-save").wait_for(timeout=6000)
     native.fill("/queue discarded text")
     native.press("Escape")
     page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
     assert_equal(native.inner_text(),"Draft for next queue entry","Escape cancels edit, restores personal draft")
     page.locator("#tr-native-capture").click()
     wait(lambda r:len(r["state"]["items"])==2)
     assert_equal(state()["state"]["items"][1]["prompt"],"Draft for next queue entry","next message schedules normally after keyboard edit")
     assert_equal(page.evaluate("window.sentMessages"),[],"no sends during editing")
     # Reproduce an abandoned edit across a reload: the journal and queue
     # survive, the provider has remounted an empty composer.
     for save in (True,False):
      original=state()["state"]["items"][0]["prompt"]
      if not page.locator(".tr-v19-row").count():page.locator(".tr-v19-head-count").click()
      native.fill("Personal draft before reload")
      page.locator(".tr-v19-edit").first.click()
      page.locator(".tr-v19-save").wait_for(timeout=6000)
      native.fill("Interrupted edit text "+str(save))
      page.reload();page.locator("#tr-native-capture").wait_for(state="attached")
      page.locator(".tr-v19-save").wait_for(timeout=10000)
      assert_equal(page.locator(".tr-v19-edit-cancel").count(),1,"interrupted edit exposes Cancel")
      assert_equal(page.get_by_text("Edit paused",exact=True).count(),0,"no separate paused edit mode")
      page.locator(".tr-v19-save" if save else ".tr-v19-edit-cancel").click()
      page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=12000)
      wait(lambda r:not r["state"]["reason"].startswith("user-edit:"))
      assert_equal(state()["state"]["items"][0]["prompt"],"Interrupted edit text True" if save else original,"interrupted edit resolved without queue loss")
      assert_equal(native.inner_text(),"Personal draft before reload","personal draft restored")
      assert_equal(page.evaluate("window.sentMessages"),[],"recovery never sends")
     # Legacy state: old worker token with no owning editor/journal.
     # Inject the exact durable pre-upgrade state only in this test fixture.
     for has_journal in (False,True):
      token="user-edit:"+state()["state"]["items"][0]["id"]+":1.9.0.136:old"
      original=state()["state"]["items"][0]["prompt"]
      item=state()["state"]["items"][0]
      page.evaluate("""({token,item,hasJournal})=>{
        const route=location.origin+location.pathname;
        const key='cgptLongChatLoader.nextPromptQueues.v2';
        const q=JSON.parse(sessionStorage.getItem(key));q.queues[route].userPaused=true;q.queues[route].reason=token;sessionStorage.setItem(key,JSON.stringify(q));
        const journal='cgptLongChatLoader.v19NativeEdit.v1';
        if(hasJournal)sessionStorage.setItem(journal,JSON.stringify({route,token,index:0,item,draft:"Independent old draft",edited:"Old unsaved revision",priorPaused:false}));
        else sessionStorage.removeItem(journal);
      }""",{"token":token,"item":item,"hasJournal":has_journal})
      worker.evaluate("""async ({route,token})=>{
        const key='cgptLongChatLoader.backgroundQueues.v1';
        const db=(await chrome.storage.local.get(key))[key];const r=db.routes[route];
        r.state.userPaused=true;r.state.reason=token;delete r.nativeEditLease;r.revision++;
        await chrome.storage.local.set({[key]:db})
      }""",{"route":HOST,"token":token})
      page.reload();page.locator("#tr-native-capture").wait_for(state="attached")
      wait(lambda r:r["state"]["reason"]=="user-edit-timeout",timeout=12)
      page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=10000)
      page.wait_for_function("!document.querySelector('.tr-v19-pause').disabled",timeout=10000)
      assert_equal(state()["state"]["items"][0]["prompt"],original,"old edit expiry preserves queued prompt")
      assert_equal(page.locator(".tr-v19-edit-recovery").count(),0,"old edit expiry removes stuck edit UI")
      native.fill("Native Send after legacy lock")
      assert_equal(page.locator("#send-button").is_visible(),True,"native Send visible after legacy lock")
      assert_equal(page.evaluate("window.sentMessages"),[],"legacy expiry never sends")
      # The full product, not just native Send, must be usable again.
      captured="Queued after legacy expiry "+str(has_journal)
      native.fill(captured)
      page.locator("#tr-native-capture").click()
      wait(lambda r:any(i["prompt"]==captured for i in r["state"]["items"]))
      page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
      assert_equal(page.evaluate("window.sentMessages"),[],"capture after legacy expiry never sends")
      page.locator(".tr-v19-pause").click()
      wait(lambda r:not r["state"]["userPaused"])
      assert_equal(page.locator(".tr-v19-pause").is_enabled(),True,"queue Resume after old lock")
      page.locator(".tr-v19-pause").click()
      wait(lambda r:r["state"]["userPaused"])
     # Resume and observe actual fixture receipt, not merely an unpaused flag.
     expected=state()["state"]["items"][0]["prompt"]
     native.fill("")
     page.locator(".tr-v19-pause").click()
     wait(lambda r:not r["state"]["userPaused"])
     page.evaluate("finishGeneration()")
     page.wait_for_function("window.sentMessages.length===1",timeout=35000)
     assert_equal(page.evaluate("window.sentMessages[0]"),expected,"first FIFO native send after old edit timeout")
     page.locator(".tr-v19-pause").click()

     print("EDIT_DRAFT_RECOVERY_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
