"""Fresh provider-created chat with old transcript still mounted: capture text or dictation without reload."""
import pathlib,tempfile,ssl,http.server,subprocess,threading,time,sys
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,launch,assert_equal,assert_packaged_version
from browser_root_provider_schedule_e2e import Provider

def run(kind):
 with tempfile.TemporaryDirectory(prefix="root-stale-history-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Provider)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx)
     editor=page.locator("#prompt-textarea");capture=page.locator("#tr-native-capture");capture.wait_for()
     worker=ctx.service_workers[0];errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
     def items(route):
      return worker.evaluate("async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route]?.state?.items||[]",route)
     def wait_items(route,n,seconds=12):
      end=time.monotonic()+seconds
      while time.monotonic()<end:
       rows=items(route)
       if len(rows)==n:return rows
       page.wait_for_timeout(100)
      raise AssertionError("queue count mismatch: "+str(items(route))+" draft="+editor.inner_text()+" notices="+str(page.locator(".tr-inline-notice").all_text_contents()))
     epoch=page.evaluate("performance.timeOrigin")
     # Source is an ordinary existing conversation with a durable queue and
     # concrete message IDs, and remains in the DOM during SPA navigation.
     page.evaluate("""()=>{document.querySelector('[data-message-author-role=user]').dataset.messageId='old-source-user';document.querySelector('[data-message-author-role=assistant]').dataset.messageId='old-source-assistant'}""")
     editor.fill("Source queue stays in source");capture.click();wait_items(HOST,1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     page.evaluate("window.__newChatStuckHydration=true")
     page.locator("#native-new-chat").click()
     page.wait_for_function("location.pathname==='/' && !!document.querySelector('[data-message-id=old-source-user]')")
     # Send the real first native form action. The local provider endpoint
     # assigns a NEW route and confirms this exact newly rendered user ID.
     page.evaluate("""({unproven,requestObject})=>{window.__newChatGenerated=true;
       const form=document.querySelector('#native-form');
       form.addEventListener('submit',async()=>{
         const u=document.createElement('article');
         u.dataset.testid='conversation-turn-new-root-user';
         u.dataset.messageAuthorRole='user';
         if(!unproven)u.dataset.messageId='provider-user-123';
         u.textContent='First native message in new chat';
         document.querySelector('#conversation').append(u);
         const init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'next',messages:[{id:'provider-user-123',author:{role:'user'},content:{parts:['First native message in new chat']}}]})};
         const r=requestObject?await fetch(new Request('/backend-api/conversation',init)):await fetch('/backend-api/conversation',init);
         await r.text();history.pushState({},'','/c/provider-root');
       },{once:true});
     }""",{"unproven":kind=="dictation-unproven","requestObject":kind.startswith("request")})
     editor.fill("First native message in new chat");page.locator("#send-button").click()
     page.wait_for_url("**/c/provider-root",timeout=12000);route=page.url
     if kind=="dictation-unproven":
      page.wait_for_timeout(2600)
      assert_equal(page.evaluate("Boolean(document.documentElement.getAttribute('data-cgpt-lb-root-route-receipt'))"),False,"missing durable native user ID cannot prove the new chat")
     else:
      page.wait_for_function("!!document.documentElement.getAttribute('data-cgpt-lb-root-route-receipt')",timeout=8000)
      receipt=page.evaluate("JSON.parse(document.documentElement.getAttribute('data-cgpt-lb-root-route-receipt'))")
      assert_equal(receipt["source"],"visible-dom","root route proof is based on visible native message")
     assert_equal(page.locator("[data-message-id=old-source-user]").count(),1,"old transcript intentionally retained")
     assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat"],"first native send exactly once")
     if kind.startswith("dictation"):
      page.evaluate("""()=>{const form=document.querySelector('#native-form'),editor=document.querySelector('#prompt-textarea');editor.style.display='none';
       const row=document.createElement('div');row.id='test-recording';
       for(const [label,id] of [['Cancel dictation','rec-cancel'],['Finish dictation','rec-finish']]){
        const b=document.createElement('button');b.type='button';b.id=id;b.setAttribute('aria-label',label);b.textContent=label;row.append(b);
       }form.append(row);window.finishCount=0;
       row.querySelector('#rec-finish').onclick=()=>{window.finishCount++;row.remove();editor.style.display='';
        const progress=document.createElement('span');progress.dataset.testid='dictation-transcribing';progress.textContent='Transcribing';form.append(progress);
        setTimeout(()=>{const live=document.querySelector('#prompt-textarea');live.textContent='Final voice transcript';live.dispatchEvent(new Event('input',{bubbles:true}));progress.remove()},1400);
       };
      }""")
      page.locator("#tr-dictation-later").click()
      page.wait_for_function("document.querySelector('#prompt-textarea').innerText==='Final voice transcript'")
      expected="Final voice transcript"
     else:
      editor.fill("Follow-up without reload");capture.click();expected="Follow-up without reload"
     if kind=="dictation-unproven":
      # Missing durable visible user identity must fail closed; final voice
      # draft stays intact until the provider-rendered message ID appears.
      page.wait_for_function("document.querySelector('#tr-native-capture')?.getAttribute('aria-label')==='Send later'",timeout=22000)
      assert_equal(items(route),[],"missing durable visible user ID never authorizes capture")
      assert_equal(editor.inner_text(),expected,"final voice draft preserved on readiness timeout")
      assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat"],"no unintended native send")
      assert_equal(items(HOST)[0]["prompt"],"Source queue stays in source","source queue untouched")
      assert_equal(page.evaluate("performance.timeOrigin"),epoch,"no reload")
      assert_equal(page.evaluate("window.finishCount"),1,"native Finish clicked exactly once")
      # Explicit retry when the provider subsequently mounts the real ID.
      page.evaluate("document.querySelector('[data-testid=conversation-turn-new-root-user]').dataset.messageId='provider-user-123'")
      capture.click()
      assert_equal(wait_items(route,1)[0]["prompt"],expected,"manual retry captures preserved transcript")
      assert_equal(errors,[],"no page errors")
      print("ROOT_STALE_HISTORY_DICTATION_UNPROVEN_PASS",flush=True)
      return
     assert_equal(wait_items(route,1)[0]["prompt"],expected,"exact follow-up committed despite retained old transcript")
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     assert_equal(items(HOST)[0]["prompt"],"Source queue stays in source","source queue untouched")
     assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat"],"no unintended native send")
     assert_equal(page.evaluate("performance.timeOrigin"),epoch,"no reload")
     if kind.startswith("dictation"):
      assert_equal(page.evaluate("window.finishCount"),1,"native Finish clicked exactly once")
      page.wait_for_function("document.querySelector('#tr-native-capture')?.getAttribute('aria-label')==='Send later'")
     if kind=="request":
      # The actual first message was submitted through the native form.
      # Preserve the source queue, then verify two follow-ups and fresh-reply ordering.
      page.evaluate("""()=>{document.querySelector('[data-message-id=old-source-user]').remove();document.querySelector('[data-message-id=old-source-assistant]').remove();const a=document.createElement('article');a.id='assistant-output';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='new-assistant-1';a.dataset.testid='conversation-turn-new-a1';a.textContent='First answer complete';document.querySelector('#conversation').append(a)}""")
      editor.fill("Second follow-up");capture.click()
      assert_equal([i["prompt"] for i in wait_items(route,2)],[expected,"Second follow-up"],"second click queues once in order")
      page.evaluate("finishGeneration()")
      page.wait_for_function("window.sentMessages.length===2",timeout=35000)
      assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat",expected],"first automatic follow-up")
      page.wait_for_timeout(5500)
      assert_equal(page.evaluate("window.sentMessages.length"),2,"waits for fresh reply")
      page.evaluate("""()=>{const a=document.createElement('article');a.dataset.testid='conversation-turn-new-a2';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='new-assistant-2';a.textContent='Follow-up complete';document.querySelector('#conversation').append(a)}""")
      page.wait_for_function("window.sentMessages.length===3",timeout=35000)
      wait_items(route,0);page.wait_for_timeout(5500)
      assert_equal(page.evaluate("window.sentMessages"),["First native message in new chat",expected,"Second follow-up"],"no loss or duplicates")
      assert_equal(page.evaluate("window.__nativeSubmitAttempts"),3,"exactly three native submit attempts")
     assert_equal(errors,[],"no page errors")
     print("ROOT_STALE_HISTORY_"+kind.upper()+"_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":
 if len(sys.argv)>1:
  run(sys.argv[1])
 else:
  for kind in ("plain","dictation","dictation-unproven","request"):run(kind)
  print("ROOT_STALE_HISTORY_DICTATION_ALL_PASS",flush=True)
