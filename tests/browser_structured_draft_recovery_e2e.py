"""Rich text capture, edit Save, and native escape from an orphaned edit journal."""
import http.server,pathlib,ssl,subprocess,tempfile,threading,sys
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_equal,assert_packaged_version,get_queue

def run():
 with tempfile.TemporaryDirectory(prefix="structured-draft-") as work:
  w=pathlib.Path(work);cert=w/"cert.pem";key=w/"key.pem"
  subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key);server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    ctx=launch(p,str(w/"profile"))
    try:
     page=ctx.pages[0];page.goto(HOST);assert_packaged_version(ctx)
     page.locator("#tr-native-capture").wait_for()
     page.add_style_tag(content="#prompt-textarea{white-space:pre-wrap;overflow-wrap:anywhere}")
     editor=page.locator("#prompt-textarea")
     def rich(html):
      editor.evaluate("""(e,html)=>{e.focus();e.innerHTML=html;e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}))}""",html)
      return editor.inner_text()
     def wait_prompt(text):
      page.wait_for_function("""text=>(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).some(i=>i.prompt===text)""",arg=text,timeout=10000)
     def wait_empty():
      page.wait_for_function("!document.querySelector('#prompt-textarea').innerText.trim()",timeout=6000)
     raw=rich("<p>Fix <strong>this issue</strong> with <code>foo()</code></p><p>Then verify the result.</p>")
     page.locator("#tr-native-capture").click()
     try:wait_prompt(raw)
     except Exception:
      print("CAPTURE_FAILURE",page.locator(".tr-inline-notice").all_text_contents(),flush=True);raise
     wait_empty()
     assert_equal(page.evaluate("window.sentMessages"),[],"rich text scheduled, not sent")
     # Provider-generated cursor widgets and writing assistant decoration are
     # not prompt content. Real semantic inline objects must still be fenced.
     editor.evaluate("e=>e.classList.add('ProseMirror')")
     raw=rich('<p>Queue plain text<span class="ProseMirror-widget" contenteditable="false" aria-hidden="true"></span><img class="ProseMirror-separator" alt=""><br class="ProseMirror-trailingBreak"></p><grammarly-extension contenteditable="false"><svg aria-hidden="true"></svg></grammarly-extension>')
     page.locator("#tr-native-capture").click()
     try:wait_prompt(raw)
     except Exception:
      print("DECORATION_FAILURE",page.locator(".tr-inline-notice").all_text_contents(),flush=True);raise
     wait_empty()
     before=len(get_queue(page)["queues"][HOST]["items"])
     for html in ('<p>Keep this <span contenteditable="false" data-mention="agent">@agent</span></p>','<p>Keep this <span contenteditable="false">Embedded object</span></p>','<p>Keep this <svg aria-hidden="true"><path d="M0 0L10 10"></path></svg></p>'):
      raw=rich(html);original=editor.evaluate("e=>e.innerHTML")
      page.locator("#tr-native-capture").click()
      wait_prompt(raw)
      wait_empty()
      before+=1
      assert_equal(len(get_queue(page)["queues"][HOST]["items"]),before,"available text queued despite unknown embedded content")
      assert_equal(page.evaluate("window.sentMessages"),[],"fallback queues without sending")
     editor.evaluate("e=>{e.classList.remove('ProseMirror');e.innerHTML=''}")
     print("EDITOR_DECORATION_CAPTURE_PASS",flush=True)
     if "--embeds-only" in sys.argv:return
     if not page.locator(".tr-v19-edit").count():page.locator(".tr-v19-expand").click()
     editor.fill("Independent native draft")
     page.locator(".tr-v19-edit").first.click()
     try:page.locator(".tr-v19-save").wait_for(timeout=6000)
     except Exception:
      print("EDIT_DIAG",editor.evaluate("e=>e.outerHTML"),page.locator(".tr-inline-notice").all_text_contents(),get_queue(page),page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),flush=True);raise
     edited=rich("<p><b>Revised</b> queue text with <code>bar()</code>.</p>")
     page.locator(".tr-v19-save").click()
     wait_prompt(edited)
     page.locator(".tr-v19-save").wait_for(state="detached",timeout=6000)
     assert_equal(editor.inner_text(),"Independent native draft","Save restores independent draft")
     assert_equal(page.evaluate("sessionStorage.getItem('cgptLongChatLoader.v19NativeEdit.v1')"),None,"edit journal released")
     # Simulate provider-native keyboard submission (the legacy fixture has only a submit handler).
     page.evaluate("""()=>{document.querySelector('#prompt-textarea').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.defaultPrevented){e.preventDefault();document.querySelector('#native-form').requestSubmit()}})}""")
     # An interrupted edit is not an active edit and must never intercept native Send.
     item=get_queue(page)["queues"][HOST]["items"][0]
     page.evaluate("""item=>sessionStorage.setItem('cgptLongChatLoader.v19NativeEdit.v1',JSON.stringify({route:location.origin+location.pathname,index:0,item,draft:'old personal draft',edited:'old edit',priorPaused:true,token:'user-edit:orphaned-fixture'}))""",item)
     rich("<p>Send <strong>my own</strong> draft now.</p>")
     editor.press("Enter")
     page.wait_for_function("window.sentMessages.length===1",timeout=5000)
     assert_equal(page.evaluate("window.sentMessages"),["Send my own draft now."],"native Enter survives orphan journal")
     editor.fill("Second native message")
     page.locator("#send-button").click()
     assert_equal(page.evaluate("window.sentMessages.length"),2,"native pointer Send survives orphan journal")
     # Separate chat, orphan Goal recovery journal with no worker edit token.
     goal=ctx.new_page()
     goal.add_init_script("""sessionStorage.setItem('trV19.goalEdit.v1',JSON.stringify({route:location.origin+location.pathname,token:'goal-orphaned-fixture',draft:'old goal draft',edited:'old goal revision',phase:'editing',version:1}))""")
     goal.goto(HOST.rsplit('/',1)[0]+'/orphan-goal')
     goal.locator("#tr-native-capture").wait_for()
     g=goal.locator("#prompt-textarea")
     goal.locator("#tr-goal-keep-draft").wait_for(timeout=7000)
     g.fill("Native draft after orphan Goal")
     assert_equal(goal.locator("#send-button").is_visible(),True,"orphan Goal never hides native Send")
     goal.locator("#send-button").click()
     assert_equal(goal.evaluate("window.sentMessages"),["Native draft after orphan Goal"],"native Send survives orphan Goal")
     g.fill("Keep current draft")
     goal.locator("#tr-goal-keep-draft").click()
     goal.wait_for_function("!sessionStorage.getItem('trV19.goalEdit.v1')",timeout=6000)
     assert_equal(g.inner_text(),"Keep current draft","cancel orphan Goal preserves current native draft")
     # Disable during a genuinely active queue edit, not just a synthetic journal.
     fresh=ctx.new_page();fresh.goto(HOST.rsplit('/',1)[0]+'/disable-during-edit')
     capture=fresh.locator("#tr-native-capture");capture.wait_for()
     draft=fresh.locator("#prompt-textarea");draft.fill("Protected queue item");capture.click()
     fresh.locator(".tr-v19-edit").first.click()
     fresh.locator(".tr-v19-save").wait_for(timeout=7000)
     assert_equal(fresh.locator("#send-button").is_visible(),False,"explicit active edit owns editor")
     draft.fill("Keep unsaved revision")
     worker=ctx.service_workers[0]
     worker.evaluate("async()=>chrome.storage.local.set({nextPromptQueueEnabled:false})")
     fresh.locator("#send-button").wait_for(state="visible",timeout=6000)
     assert_equal(draft.inner_text(),"Keep unsaved revision","disabling never changes live draft")
     draft.fill("Native Send after disabling");fresh.locator("#send-button").click()
     assert_equal(fresh.evaluate("window.sentMessages"),["Native Send after disabling"],"disabled automation is transparent to native Send")
     assert_equal(get_queue(fresh)["queues"][fresh.url]["items"][0]["prompt"],"Protected queue item","disabled edit never commits silently")
     print("STRUCTURED_DRAFT_RECOVERY_PASS",flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=="__main__":run()
