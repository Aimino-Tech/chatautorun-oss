"""Packaged extension, isolated native transcript delays; no provider requests."""
import pathlib,tempfile,ssl,http.server,subprocess,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_v19_controller,assert_packaged_version,assert_equal,get_queue
from browser_image_queue_e2e import wait_items,wait_clean
from browser_queue_e2e import configure_fixture_mode
def exercise(ctx,mode):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/dictation-delayed-"+mode);wait_v19_controller(page)
 page.locator("#tr-native-capture").wait_for();assert_packaged_version(ctx)
 capture=page.locator("#tr-native-capture");tooltip=page.locator("[data-tr-feature-tooltip]")
 assert_equal(capture.get_attribute("aria-description"),"Send later (Alt+Q)","normal tooltip label")
 capture.hover();tooltip.wait_for()
 assert_equal(tooltip.inner_text(),"Send later (Alt+Q)","normal rendered tooltip")

 if mode in ("boost","goal-slow"):
  configure_fixture_mode(ctx,page,"boost")
 if mode=="goal-slow":
  configure_fixture_mode(ctx,page,"goal")
 page.evaluate("""slow=>{const form=document.querySelector('#native-form'),editor=document.querySelector('#prompt-textarea');editor.style.display='none';
 const r=document.createElement('div');r.id='test-recording';
 for(const [label,id] of [['Cancel dictation','rec-cancel'],['Finish dictation','rec-finish']]){
  const b=document.createElement('button');b.type='button';b.id=id;b.setAttribute('aria-label',label);b.textContent=label;r.append(b)
 }form.append(r);window.finishCount=0;
 r.querySelector('#rec-finish').onclick=()=>{window.finishCount++;r.remove();editor.style.display='';
 const progress=document.createElement('span');progress.dataset.testid='dictation-transcribing';progress.textContent='Transcribing';if(!slow)form.append(progress);
 const write=(text)=>{const live=document.querySelector('#prompt-textarea');live.textContent=text;live.dispatchEvent(new Event('input',{bubbles:true}))};
 if(!slow){setTimeout(()=>write('Partial voice transcript'),300);
 setTimeout(()=>{const live=document.querySelector('#prompt-textarea'),next=live.cloneNode(true);live.replaceWith(next);write('Partial voice transcript with more words')},2200);
 }setTimeout(()=>{write('Complete voice transcript with every final word');progress.remove()},slow?17500:4500);
 }}""",mode=="goal-slow")
 voice=page.locator("#tr-dictation-later");voice.wait_for()
 capture.wait_for(state="hidden");tooltip.wait_for(state="detached")
 assert_equal(capture.get_attribute("aria-keyshortcuts"),None,"no shortcut advertised on hidden normal button")
 assert_equal(voice.get_attribute("aria-description"),"Finish dictation and queue the transcript.","recording tooltip label")
 voice.hover();tooltip.wait_for()
 assert_equal(tooltip.inner_text(),"Finish dictation and queue the transcript.","recording rendered tooltip")
 voice.click()
 voice.wait_for(state="detached")
 capture.wait_for(state="visible")
 assert_equal(capture.is_disabled(),True,"transcription pending disables scheduling")
 assert_equal(capture.get_attribute("aria-keyshortcuts"),None,"no shortcut during transcription")
 assert_equal(capture.get_attribute("aria-label"),"Transcribing dictation","transcription state label")
 capture.hover();tooltip.wait_for()
 assert_equal(tooltip.inner_text(),"Dictation will be scheduled automatically when the transcript is ready.","transcribing rendered tooltip")

 page.wait_for_timeout(16000 if mode=="goal-slow" else 3300)
 assert_equal((get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]),[],mode+" no partial transcript capture")
 wait_items(page,1);wait_clean(page)
 page.wait_for_function("document.querySelector('#tr-native-capture')?.getAttribute('aria-description')==='Send later (Alt+Q)'")
 assert_equal(capture.get_attribute("aria-keyshortcuts"),"Alt+Q","normal shortcut restored after dictation")
 page.mouse.move(10,10);capture.hover();tooltip.wait_for()
 assert_equal(tooltip.inner_text(),"Send later (Alt+Q)","normal tooltip restored after dictation")
 item=get_queue(page)["queues"][page.url]["items"][0]
 assert_equal(item.get("captureMeta",{}).get("originalPrompt",item["prompt"]),"Complete voice transcript with every final word",mode+" exact final transcript")
 assert_equal(page.evaluate("window.finishCount"),1,mode+" finish clicked once")
 assert_equal(page.evaluate("window.sentMessages"),[],mode+" no native send")
 page.close()
def native_finish(ctx):
 page=ctx.new_page();page.goto(HOST.rsplit('/',1)[0]+"/dictation-native-finish");wait_v19_controller(page);assert_packaged_version(ctx)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 page.evaluate("""()=>{const form=document.querySelector('#native-form'),ed=document.querySelector('#prompt-textarea');
 const r=document.createElement('div');r.id='test-recording';
 for(const [id,label] of [['rec-cancel','Cancel dictation'],['rec-finish','Finish dictation']]){
 const b=document.createElement('button');b.type='button';b.id=id;b.setAttribute('aria-label',label);b.textContent=label;r.append(b);}
 form.append(r);ed.style.display='none';
 window.finalText='Native dictation without keyboard input.';
 r.querySelector('#rec-finish').onclick=()=>{r.remove();ed.style.display='';};
 window.finishTranscript=()=>{ed.textContent=window.finalText;window.finalAt=performance.now();};
 }""")
 page.locator("#tr-dictation-later").wait_for()
 page.locator("#rec-finish").click();cap.wait_for(state="visible")
 page.wait_for_timeout(1200)
 assert_equal(cap.get_attribute("data-ready"),"false","Empty composer after native finish is not ready")
 page.evaluate("finishTranscript()")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=900)
 assert_equal(cap.is_disabled(),False,"Final native transcript enables schedule without input event")
 cap.click();wait_items(page,1);wait_clean(page)
 assert_equal(get_queue(page)["queues"][page.url]["items"][0]["prompt"],"Native dictation without keyboard input.","Exact final transcript queued without retyping")
 assert_equal(page.evaluate("window.sentMessages"),[],"Native finish and schedule do not submit")
 page.close()
 print("NATIVE_FINISH_DICTATION_PASS",flush=True)

def run():
 with tempfile.TemporaryDirectory(prefix="sb11-dictation-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     native_finish(ctx)
     if "--native-only" in __import__("sys").argv:return
     for mode in ("plain","boost","goal-slow"):exercise(ctx,mode)
     print("DICTATION_DELAYED_ALL_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
