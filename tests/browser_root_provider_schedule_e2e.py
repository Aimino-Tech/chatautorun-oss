"""Real MV3/TLS: provider-issued route identity recovers a missing DOM witness.
No real ChatGPT account, network or credentials.
"""
import pathlib,tempfile,ssl,http.server,subprocess,threading,time,json,sys
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version

class Provider(Handler):
 def do_POST(self):
  if self.path!="/backend-api/conversation":self.send_error(404);return
  payload=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
  user=payload["messages"][-1]
  message={**user,"create_time":time.time()}
  # Server-issued conversation ID; unrelated/incorrect user evidence is
  # deliberately offered first to ensure it cannot unlock the destination.
  bad={**message,"id":"unrelated-user"}
  frames=[{"conversation_id":"unrelated-route","message":bad},
          {"conversation_id":"provider-root","message":message}]
  body="".join("data: "+json.dumps(x)+"\n\n" for x in frames)+"data: [DONE]\n\n"
  data=body.encode()
  self.send_response(200);self.send_header("Content-Type","text/event-stream")
  self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)

def run(mode):
 with tempfile.TemporaryDirectory(prefix="root-provider-proof-") as work:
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
     def record(route):
      return worker.evaluate("async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route]||{}",route)
     def items(route):return record(route).get("state",{}).get("items",[])
     def wait(pred,seconds=12):
      end=time.monotonic()+seconds
      while time.monotonic()<end:
       value=pred()
       if value:return value
       page.wait_for_timeout(100)
      raise AssertionError("wait timed out; "+str(page.locator(".tr-inline-notice").all_text_contents())+" draft="+editor.inner_text())
     editor.fill("Source queue stays here");capture.click();wait(lambda:len(items(HOST))==1)
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     page.locator("#native-new-chat").click()
     page.wait_for_function("location.pathname==='/' && !document.querySelector('#conversation article')")
     page.wait_for_timeout(2000)
     # A provider-rendered first turn, without a usable click/submit witness.
     # Native fetch is real, uses a genuine HTTP SSE response, and is not
     # a fabricated bridge attribute or direct extension invocation.
     page.evaluate("""async()=>{const root=document.querySelector('#conversation');
       const u=document.createElement('article');u.dataset.testid='conversation-turn-u1';u.dataset.messageAuthorRole='user';u.dataset.messageId='provider-user-123';u.textContent='Write about AI';root.append(u);
       const a=document.createElement('article');a.dataset.testid='conversation-turn-a1';a.dataset.messageAuthorRole='assistant';a.dataset.messageId='provider-assistant-123';a.id='assistant-output';a.textContent='AI is useful.';root.append(a);
       const b=document.createElement('button');b.id='stop';b.dataset.testid='stop-button';b.setAttribute('aria-label','Stop generating');b.textContent='Stop generating';root.append(b);
       const r=await fetch('/backend-api/conversation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'next',messages:[{id:'provider-user-123',author:{role:'user'},content:{parts:['Write about AI']}}]})});await r.text();
       history.pushState({},'','/c/provider-root');
     }""")
     route=page.url
     page.wait_for_timeout(2000)
     if mode=="goal":
      # Arm through the real composer control in the QA-visible package.
      if page.locator("#tr-mode-goal-trigger").is_visible():page.locator("#tr-mode-goal-trigger").click()
      else:editor.fill("/goal");editor.press("Enter")
      wait(lambda:record(route).get("workflow",{}).get("status")=="armed")
     editor.fill("give me your opinion");capture.click()
     wait(lambda:len(items(route))==1)
     row=items(route)[0]
     if mode=="goal":
      assert "give me your opinion" in row["prompt"]
      assert row["id"].startswith("b2-"),row["id"]
      assert_equal(record(route)["workflow"]["pendingItemId"],row["id"],"Goal capture committed")
     else:assert_equal(row["prompt"],"give me your opinion","ordinary capture committed")
     page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
     assert_equal(items(HOST)[0]["prompt"],"Source queue stays here","source queue isolated")
     assert_equal(page.evaluate("window.sentMessages"),[],"no dispatch during active generation")
     page.evaluate("finishGeneration()")
     page.wait_for_function("window.sentMessages.length===1",timeout=35000)
     assert_equal(page.evaluate("window.sentMessages[0]"),row["prompt"],"one native send after reply")
     assert_equal(page.evaluate("window.__nativeSubmitAttempts"),1,"one native attempt")
     page.wait_for_timeout(5000)
     assert_equal(page.evaluate("window.sentMessages.length"),1,"no duplicate")
     assert_equal(errors,[],"no page errors")
     print("ROOT_PROVIDER_"+mode.upper()+"_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":
 if len(sys.argv)>1:run(sys.argv[1])
 else:
  for mode in ("plain","goal"):run(mode)
  print("ROOT_PROVIDER_SCHEDULE_PASS",flush=True)
