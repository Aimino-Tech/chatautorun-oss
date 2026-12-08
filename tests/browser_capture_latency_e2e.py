"""Click-to-confirmed-row latency on a busy, isolated Chromium conversation."""
import json,pathlib,tempfile,ssl,http.server,subprocess,threading,statistics
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_v19_controller,get_queue,assert_equal

def run():
 with tempfile.TemporaryDirectory(prefix="sb11-capture-latency-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);wait_v19_controller(page)
     capture=page.locator("#tr-native-capture");capture.wait_for();page.locator("#stop").wait_for()
     page.wait_for_function("!document.querySelector('#tr-mode-boost').disabled")
     times=[]
     for i in range(13):
      prompt="Capture latency sample "+str(i)
      page.locator("#prompt-textarea").fill(prompt)
      page.evaluate("""prompt=>{window.captureSample=null;let started=null;
       document.addEventListener('click',e=>{if(e.target.closest('#tr-native-capture'))started=performance.now()},{once:true,capture:true});
       const observer=new MutationObserver(()=>{if(started!==null&&Array.from(document.querySelectorAll('.tr-v19-row')).some(r=>r.textContent.includes(prompt))){window.captureSample=performance.now()-started;observer.disconnect();}});
       observer.observe(document.body,{childList:true,subtree:true,characterData:true});
      }""",prompt)
      capture.click()
      page.wait_for_function("window.captureSample!==null",timeout=10000)
      page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()")
      times.append(page.evaluate("window.captureSample"))
      assert_equal(len(get_queue(page)["queues"][HOST]["items"]),i+1,"one durable item "+str(i))
      page.wait_for_timeout(80)
     assert_equal(page.evaluate("window.sentMessages"),[],"no unintended sends")
     page.reload();wait_v19_controller(page)
     page.wait_for_function("()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length===13")
     print("LATENCY",json.dumps({"samples":times[1:],"median_ms":statistics.median(times[1:]),"max_ms":max(times[1:])}),flush=True)
     print("CAPTURE_LATENCY_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
