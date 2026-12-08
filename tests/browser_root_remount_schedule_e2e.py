"""Native send -> full transcript remount and ID replacement at URL assignment -> one-click queue.

Real Chromium and packaged MV3, synthetic ChatGPT only. No account or provider calls.
"""
import pathlib,tempfile,ssl,http.server,subprocess,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,set_v19_plan_a_delay

def run():
 with tempfile.TemporaryDirectory(prefix="sb11-root-remount-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
     page.goto(HOST);assert_packaged_version(ctx)
     capture=page.locator("#tr-native-capture");capture.wait_for()
     editor=page.locator("#prompt-textarea")
     worker=ctx.service_workers[0];key="cgptLongChatLoader.backgroundQueues.v1"
     def items(route):
      return worker.evaluate("async ({key,route})=>(await chrome.storage.local.get(key))[key]?.routes?.[route]?.state?.items||[]",{"key":key,"route":route})
     def wait_items(route,n):
      end=time.monotonic()+8
      while time.monotonic()<end:
       rows=items(route)
       if len(rows)==n:return rows
       page.wait_for_timeout(100)
      raise AssertionError("Queue count "+str(len(items(route)))+"; notices="+str(page.locator(".tr-inline-notice").all_text_contents())+"; draft="+editor.inner_text())
     # Source is independent. Observe a trusted native first submission at root.
     editor.fill("Keep source queue");capture.click();wait_items(HOST,1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     page.locator("#native-new-chat").click()
     page.wait_for_function("location.pathname==='/' && !document.querySelector('#conversation article')")
     page.wait_for_timeout(2000)
     page.evaluate("""()=>{window.__newChatGeneratedDelayMs=5000;
       const original=history.pushState;
       history.pushState=function(...args){
        if(String(args[2]).startsWith('/c/generated-handoff-')){
          const first=document.querySelector('#conversation article');
          const next=first.cloneNode(true);
          next.querySelector('[data-message-author-role=user]').dataset.messageId='permanent-user';
          first.replaceWith(next);
          const assistant=document.querySelector('#assistant-output');
          assistant.replaceWith(assistant.cloneNode(true));
        }
        return original.apply(this,args);
       };
     }""")
     initial="Write about artificial intelligence."
     editor.fill(initial);page.locator("#send-button").click()
     page.wait_for_function("location.pathname==='/' && window.sentMessages.length===1")
     page.evaluate("""()=>{const root=document.querySelector('#conversation'),u=root.querySelector('article');
       u.querySelector('[data-message-author-role=user]').dataset.messageId='optimistic-user';
       const a=document.createElement('article');a.dataset.testid='conversation-turn-first-assistant';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='assistant-stream';a.id='assistant-output';a.textContent='Streaming first response';root.append(a);
       const s=document.createElement('button');s.id='stop';s.type='button';s.dataset.testid='stop-button';s.setAttribute('aria-label','Stop generating');s.textContent='Stop generating';root.append(s);
     }""")
     page.wait_for_timeout(2200)
     page.wait_for_url("**/c/generated-handoff-*",timeout=12000)
     route=page.url
     page.wait_for_timeout(2300)
     editor.fill("is it good");capture.click()
     assert_equal([i["prompt"] for i in wait_items(route,1)],["is it good"],"first click schedules after full turn remount")
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     editor.fill("What are the limitations?");capture.click()
     assert_equal([i["prompt"] for i in wait_items(route,2)],["is it good","What are the limitations?"],"second click schedules in order")
     assert_equal([i["prompt"] for i in items(HOST)],["Keep source queue"],"source queue isolated")
     assert_equal(page.evaluate("window.sentMessages"),[initial],"no dispatch during first reply")
     page.evaluate("finishGeneration()")
     page.wait_for_function("window.sentMessages.length>=2",timeout=35000)
     assert_equal(page.evaluate("window.sentMessages"),[initial,"is it good"],"first follow-up native receipt")
     page.wait_for_timeout(6000)
     assert_equal(page.evaluate("window.sentMessages.length"),2,"second waits for a fresh assistant reply")
     page.evaluate("""()=>{const a=document.createElement('article');a.dataset.testid='conversation-turn-second-assistant';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='assistant-reply-2';a.textContent='A completed answer';document.querySelector('#conversation').append(a)}""")
     page.wait_for_function("window.sentMessages.length>=3",timeout=35000)
     assert_equal(page.evaluate("window.sentMessages"),[initial,"is it good","What are the limitations?"],"second follow-up native receipt")
     assert_equal(page.evaluate("window.__nativeSubmitAttempts"),3,"exactly one native attempt per message")
     wait_items(route,0)
     page.wait_for_timeout(6000)
     assert_equal(page.evaluate("window.sentMessages.length"),3,"no duplicate dispatch")
     assert_equal(errors,[],"no uncaught browser errors")
     print("ROOT_REMOUNT_SCHEDULE_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
