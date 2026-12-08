"""Structured native app/skill tags: same observed composer attributes, no raw HTML persisted.
Fixture paste models provider semantic parser. Not live provider synthetic-paste proof."""
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, Handler, launch, assert_equal, assert_packaged_version, get_queue
Both=Handler

PATH="app://plugins_0123456789abcdef0123456789abcdef"
PRIVATE_PATH="plugin://fixture-skill@openai-curated-remote?remotePluginId=plugins_0123456789abcdef0123456789abcdef"
NATIVE=r"""({path,dots})=>{
 const e=document.querySelector(dots?'[data-composer-markdown]':'#prompt-textarea');
 e.classList.add('ProseMirror');e.setAttribute('data-composer-markdown','');
 window.nativeSkillPaths=[];window.rejectSkillPaste=false;
 const kind=path.startsWith('plugin://')?'plugin':'app',prefix=kind+'-mention-',attr=prefix+'path';
 const sel='span['+attr+'][data-prompt-link-href]';
 function chip(){
  const n=document.createElement('span');
  for(const [k,v] of Object.entries({[prefix+'name']:'fixture-skill',[prefix+'display-name']:'Fixture Skill',[attr]:path,[prefix+'icon']:'',[prefix+'brand-color']:'','data-prompt-link-href':path,'data-prompt-link-label':(kind==='plugin'?'@':'$')+'fixture-skill','contenteditable':'false','data-appearance':'inline-mention'}))n.setAttribute(k,v);
  const icon=document.createElement('img');icon.alt='Fixture Skill';n.append(icon,document.createTextNode('Fixture Skill'));return n;
 }
 window.skillDraft=()=>{const p=document.createElement('p');p.append('Bitte ',chip(),' anwenden.');e.replaceChildren(p);e.dispatchEvent(new Event('input',{bubbles:true}));};
 e.addEventListener('paste',event=>{
  const html=event.clipboardData?.getData('text/html');if(!html||!html.includes(attr))return;
  event.preventDefault();if(window.rejectSkillPaste)return;
  // Simulate native parseDOM and node rendering (not extension DOM writes).
  const doc=new DOMParser().parseFromString(html,'text/html');
  for(const n of doc.querySelectorAll(sel)){
    if(n.getAttribute(attr)!==path||n.getAttribute('data-prompt-link-href')!==path)throw Error('wrong semantic identity');
    n.replaceWith(chip());
  }
  e.replaceChildren(...doc.body.childNodes);e.dispatchEvent(new Event('input',{bubbles:true}));
 });
 const snapshot=()=>{const tags=[...e.querySelectorAll(sel)].map(n=>n.getAttribute(attr));window.nativeSkillPaths.push(tags);return e.cloneNode(true);};
 if(dots){
  document.querySelector('button:has(svg.icon-primary-action)').addEventListener('click',()=>{const saved=snapshot();queueMicrotask(()=>{const row=[...document.querySelectorAll('.message-row.self')].at(-1),body=row?.querySelector('.message-body');if(body&&saved.querySelector(sel))body.replaceChildren(...saved.childNodes);});},true);
 }else document.querySelector('#native-form').addEventListener('submit',()=>{const saved=snapshot();queueMicrotask(()=>{const row=[...document.querySelectorAll('article[data-message-author-role=user]')].at(-1),body=row?.querySelector('[data-message-author-role=user]');if(body&&saved.querySelector(sel)){body.replaceChildren(...saved.childNodes);body.dataset.messageId='skill-native-'+window.nativeSkillPaths.length;}});},true);
}"""
def items(page):return (get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[])
def wait_count(page,n):page.wait_for_function("""n=>(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).length===n""",arg=n,timeout=14000)
def install(page,dots):page.evaluate(NATIVE,{"path":PATH,"dots":dots})
def run_case(ctx,dots):
 page=ctx.new_page();page.goto(route("skill-tag") if dots else HOST.rsplit("/",1)[0]+"/skill-tag")
 assert_packaged_version(ctx);cap=page.locator("#tr-native-capture");cap.wait_for(timeout=15000)
 install(page,dots)
 editor=page.locator("[data-composer-markdown]" if dots else "#prompt-textarea")
 page.evaluate("skillDraft()")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click();wait_count(page,1)
 page.wait_for_function("!document.querySelector('[data-composer-markdown]').innerText.trim()")
 prompt=items(page)[0]["prompt"]
 assert_equal(PATH.replace(":","%3A").replace("/","%2F").replace("@","%40").replace("?","%3F").replace("=","%3D") in prompt,True,"native app reference durably captured")
 assert_equal("Fixture Skill" in page.locator(".tr-v19-preview").inner_text(),True,"readable queue preview")
 assert_equal(page.evaluate("nativeSkillPaths"),[],"capture never sends")
 page.locator(".tr-v19-up").first.click()
 page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===2""")
 page.reload();cap.wait_for(timeout=15000);wait_count(page,1);install(page,dots)
 assert_equal(items(page)[0]["prompt"],prompt,"exact reference survives reload")
 assert_equal(items(page)[0]["repeatRemaining"],2,"repeat survives reload")
 if not page.locator(".tr-v19-edit").count():page.locator(".tr-v19-expand").click()
 page.locator(".tr-v19-edit").first.click();page.locator(".tr-v19-save").wait_for(timeout=10000)
 assert_equal(editor.locator('[data-prompt-link-href]').get_attribute("data-prompt-link-href"),PATH,"edit restores actual native chip")
 # Modify text around chip, never replace semantic node with a plain label.
 editor.evaluate("""e=>{e.querySelector('p').append(document.createTextNode(' Prüfen.'));e.dispatchEvent(new Event('input',{bubbles:true}));}""")
 page.locator(".tr-v19-save").click()
 page.wait_for_function("!sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')",timeout=12000)
 assert_equal("Prüfen." in items(page)[0]["prompt"],True,"edit saves adjacent text and tag")
 assert_equal(PATH.replace(":","%3A").replace("/","%2F").replace("@","%40").replace("?","%3F").replace("=","%3D") in items(page)[0]["prompt"],True,"edit retains semantic reference")
 if not page.locator(".tr-v19-send").count():page.locator(".tr-v19-expand").click()
 if not dots:page.evaluate("finishGeneration()")
 page.evaluate("rejectSkillPaste=true")
 page.locator(".tr-v19-send").first.click()
 page.wait_for_timeout(1600)
 assert_equal(page.evaluate("nativeSkillPaths"),[],"failed native reconstruction never sends")
 assert_equal(len(items(page)),1,"failed reconstruction retains queue")
 page.evaluate("rejectSkillPaste=false")
 assert_equal(page.evaluate("nativeSkillPaths"),[],"explicit retry required after native rejection")
 page.wait_for_function("!document.querySelector('.tr-v19-send').disabled",timeout=15000)
 page.locator(".tr-v19-send").first.click()
 try:page.wait_for_function("nativeSkillPaths.length===1",timeout=18000)
 except Exception:
  print("SEND_DIAG",items(page),editor.inner_html(),page.locator(".tr-inline-notice").all_text_contents(),page.evaluate("nativeSkillPaths"),flush=True);raise
 page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===1""",timeout=18000)
 assert_equal(page.evaluate("nativeSkillPaths"),[[PATH]],"first native send preserves exact app identity")
 if not dots:page.evaluate("finishGeneration()")
 page.wait_for_function("!document.querySelector('.tr-v19-send').disabled",timeout=20000)
 page.locator(".tr-v19-send").first.click();page.wait_for_function("nativeSkillPaths.length===2",timeout=18000);wait_count(page,0)
 assert_equal(page.evaluate("nativeSkillPaths"),[[PATH],[PATH]],"repeat sends same semantic tag exactly twice")
 page.close()
 print("SKILL_DOTS_PASS" if dots else "SKILL_CHAT_PASS",flush=True)
def mixed_case(ctx,w,dots):
 from browser_image_queue_e2e import FIXTURE, PNG, wait_clean
 import hashlib
 page=ctx.new_page();page.goto(route("skill-file") if dots else HOST.rsplit("/",1)[0]+"/skill-file")
 assert_packaged_version(ctx);cap=page.locator("#tr-native-capture");cap.wait_for()
 install(page,dots)
 if not dots:
  # File fixture retains the skill's semantic body, not the rendered label.
  fixture=FIXTURE.replace("body.textContent=text;","body.className='whitespace-pre-wrap';body.replaceChildren(...editor.cloneNode(true).childNodes);").replace("else body.append(chip);","else turn.append(chip);")
  page.evaluate(fixture)
 f=w/"skill-document.txt";data=b"semantic skill and exact file bytes";f.write_bytes(data)
 picker=page.locator('[data-role="file-input"]' if dots else "#upload-image-input")
 page.evaluate("skillDraft()")
 picker.set_input_files(str(f))
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'")
 cap.click();wait_count(page,1)
 page.wait_for_function("""()=>!document.querySelector('[data-composer-markdown]').innerText.trim()&&!JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].attachmentTransferPending""")
 assert_equal(items(page)[0]["attachments"][0]["name"],f.name,"mixed native draft stores file")
 assert_equal(PATH.replace(":","%3A").replace("/","%2F").replace("@","%40").replace("?","%3F").replace("=","%3D") in items(page)[0]["prompt"],True,"mixed native draft stores skill")
 assert_equal(page.evaluate("nativeSkillPaths"),[],"mixed capture never sends")
 if not dots:page.evaluate("finishGeneration()")
 page.locator(".tr-v19-send").first.click()
 if dots:
  page.wait_for_function("sentFileBytes.length===1",timeout=20000)
  assert_equal(page.evaluate("sentFileBytes[0][0].bytes"),list(data),"mixed Dots file bytes exact")
  assert_equal(page.evaluate("nativeSkillPaths"),[[PATH]],"mixed Dots native skill identity")
 else:
  page.wait_for_function("fixtureImages.length===1&&fixtureImages[0].hashes?.length===1",timeout=20000)
  assert_equal(page.evaluate("fixtureImages[0].hashes"),[hashlib.sha256(data).hexdigest()],"mixed normal file bytes exact")
  assert_equal(page.locator("article[data-message-author-role=user] [data-prompt-link-href]").last.get_attribute("data-prompt-link-href"),PATH,"mixed normal native skill identity")
 wait_count(page,0)
 page.close()
 print("SKILL_MIXED_DOTS_PASS" if dots else "SKILL_MIXED_CHAT_PASS",flush=True)
def root_case(ctx):
 page=ctx.new_page();page.goto(HOST);assert_packaged_version(ctx)
 cap=page.locator("#tr-native-capture");cap.wait_for()
 page.locator("#native-new-chat").click()
 page.wait_for_function("location.pathname==='/'&&!document.querySelector('#conversation article')")
 page.wait_for_timeout(1600);install(page,False)
 page.evaluate("skillDraft()")
 page.wait_for_function("document.querySelector('#tr-native-capture').dataset.ready==='true'",timeout=7000)
 cap.click()
 page.locator("#tr-root-scheduled").wait_for(timeout=7000)
 assert_equal("Fixture Skill" in page.locator("#tr-root-scheduled").inner_text(),True,"readable first-message skill preview")
 page.wait_for_function("nativeSkillPaths.length===1",timeout=30000)
 page.wait_for_url("**/c/generated-handoff-*",timeout=12000)
 assert_equal(page.evaluate("nativeSkillPaths"),[[PATH]],"first native send has semantic skill")
 page.wait_for_function("!sessionStorage.getItem('trV19.rootSchedule.v1')",timeout=12000)
 assert_equal(page.evaluate("window.__nativeSubmitAttempts"),1,"first native skill sent once")
 page.close()
 print("SKILL_ROOT_PASS",flush=True)
def run():
 global PATH
 import sys
 if "--private" in sys.argv:PATH=PRIVATE_PATH
 with tempfile.TemporaryDirectory() as tmp:
  w=pathlib.Path(tmp)
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(w/"key"),"-out",str(w/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Both);tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(w/"cert"),str(w/"key"));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     import sys
     if "--mixed-chat-only" in sys.argv:mixed_case(ctx,w,False)
     elif "--root-only" in sys.argv:root_case(ctx)
     else:
      if "--dots-only" not in sys.argv:run_case(ctx,False)
      if "--chat-only" not in sys.argv and "--dots-only" not in sys.argv:
       root_case(ctx);mixed_case(ctx,w,False)
     print("SKILL_MENTIONS_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
