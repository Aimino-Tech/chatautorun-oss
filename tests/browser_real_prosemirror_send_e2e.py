"""Provider-shaped DOM regression: a ChatGPT ProseMirror composer without #prompt-textarea.
Test native send with a disabled-until-trusted-input button, stale background
claims, native bypass of uncertain queue delivery, manual non-head click and scheduled head delivery. Never uses real ChatGPT.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_v19_controller,assert_equal,assert_packaged_version,get_queue,CHROMIUM

SOURCE=FIXTURE.read_text()
assert 'id="prompt-textarea" contenteditable="true" role="textbox" aria-label="Ask anything"' in SOURCE
BODY=SOURCE.replace('id="prompt-textarea" contenteditable="true" role="textbox" aria-label="Ask anything"',
  'contenteditable="true" aria-multiline="true" dir="auto" role="textbox" spellcheck="true" tabindex="0" translate="no" class="ProseMirror" data-composer-markdown="" aria-label="ChatGPT fragen" data-virtualkeyboard="true"')
BODY=BODY.replace('document.getElementById(\'prompt-textarea\')','document.querySelector(\'[data-composer-markdown]\')')
# Real editors often expose a disabled native button until ProseMirror's trusted
# input event updates their internal state. Synthetic input alone must not pass.
BODY=BODY.replace('window.__fixtureSerializeRenderedText?editor.innerText:editor.textContent','editor.innerText')
BODY=BODY.replace('</script>', '''
(function(){
 const editor=document.querySelector('[data-composer-markdown]');
 const send=document.querySelector('[data-testid="send-button"]');
 editor.style.whiteSpace='pre-wrap';
 send.disabled=true;
 editor.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.isComposing&&!e.defaultPrevented&&!send.disabled){
     e.preventDefault();editor.closest('form').requestSubmit();
   }
 });
 editor.addEventListener('input',e=>{
   if(e.isTrusted)send.disabled=!editor.textContent.trim();
 });
})();
</script>''',1)

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=BODY.encode();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-prosemirror-production-') as td:
  root=pathlib.Path(td);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     worker.evaluate("async()=>chrome.storage.local.set({queueDeliveryPolicy:'verified'})")
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page);assert_packaged_version(browser)
     capture=page.locator('#tr-native-capture');capture.wait_for()
     editor=page.locator('.ProseMirror[data-composer-markdown]')
     native=page.locator('[data-testid="send-button"]')
     page.evaluate('finishGeneration()')
     assert_equal(page.locator('#prompt-textarea').count(),0,'production-shaped editor has no legacy id')
     assert_equal(editor.count(),1,'production-shaped composer identified')
     assert_equal(native.is_enabled(),False,'native Send initially disabled')
     def items():
      return (get_queue(page) or {}).get('queues',{}).get(HOST,{}).get('items',[])
     def wait_items(count):
      page.wait_for_function("""n=>(JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items||[]).length===n""",arg=count,timeout=14000)
     def schedule(text):
      count=len(items())
      editor.fill(text);capture.click();wait_items(count+1)
      page.wait_for_function("!document.querySelector('[data-composer-markdown]').innerText.trim()")
     def settings(mode,seconds):
      page.locator('#tr-v19-settings-launcher').click()
      frame=page.frame_locator('#tr-v19-settings-panel iframe')
      frame.locator('#v19Mode').select_option(mode)
      frame.locator('#v19Unit').select_option('1')
      frame.locator('#v19Duration').fill(str(seconds))
      if frame.locator('#v19Apply').is_enabled():
       frame.locator('#v19Apply').click()
       if mode=='interval':frame.locator('.tr-local-confirm-accept').click()
       try:frame.locator('#v19TimingHint').get_by_text('Applied',exact=False).wait_for(timeout=5000)
       except Exception:
        print('TIMING_DIAG',frame.locator('#v19TimingHint').inner_text(),get_queue(page),flush=True);raise
      frame.locator('#prMinimize').click()
     settings('reply',180)
     schedule('Uncertain scheduled message')
     page.evaluate('window.__ignoreNativeSend=true')
     page.locator('.tr-v19-send').first.click()
     page.wait_for_function('window.__nativeSubmitAttempts===1',timeout=15000)
     page.wait_for_function("""()=>{const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname];return q?.items?.[0]?.sendPendingAt||q?.items?.[0]?.planBPendingAt}""",timeout=10000)
     assert_equal(page.evaluate('window.sentMessages'),[],'uncertain dispatch was not accepted')
     page.evaluate('window.__ignoreNativeSend=false')
     editor.fill('Native keyboard during queue review');editor.press('Enter')
     page.wait_for_function('window.sentMessages.length===1',timeout=5000)
     editor.fill('Native pointer during queue review');native.click()
     page.wait_for_function('window.sentMessages.length===2',timeout=5000)
     expected=['Native keyboard during queue review','Native pointer during queue review']
     assert_equal(page.evaluate('window.sentMessages'),expected,'native keyboard and pointer are independent of uncertain queue')
     assert_equal(page.evaluate('window.__nativeSubmitAttempts'),3,'exactly two native sends after one uncertain automated attempt')
     assert_equal(len(items()),1,'native messages never consume uncertain queue item')
     assert bool(items()[0]['sendPendingAt'] or items()[0]['planBPendingAt']),'uncertain item stays fenced'
     review=page.locator('.tr-v19-remove').first
     page.wait_for_function("()=>{const b=document.querySelector('.tr-v19-remove');return b&&!b.disabled}",timeout=25000)
     review.click();page.locator('.tr-local-confirm-accept').click();wait_items(0)
     assert_equal(page.evaluate('window.sentMessages'),expected,'explicit discard never replays uncertain item')
     print('PROSEMIRROR_NATIVE_SEND_DURING_REVIEW_PASS',flush=True)
     # The historical bypass of a possibly delivered queued prompt is unsafe.
     # Keep its manual non-head and timed-repeat coverage after explicit review.
     first='ProseMirror full-job #1';second='ProseMirror full-job #2'
     schedule(first);schedule(second)
     if not page.locator('.tr-v19-send').nth(1).count():page.locator('.tr-v19-expand').click()
     count=page.locator('.tr-v19-count').first;count.fill('2');count.press('Enter')
     page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===2""")
     q=get_queue(page)['queues'][HOST]
     if q['userPaused']:page.locator('.tr-v19-pause').click()
     page.locator('.tr-v19-send').nth(1).click()
     page.wait_for_function('window.sentMessages.length===3',timeout=15000)
     wait_items(1)
     assert_equal(page.evaluate('window.sentMessages')[-1],second,'explicit non-head queue send uses native composer')
     assert_equal(items()[0]['repeatRemaining'],2,'first repeat count unaffected by non-head send')
     page.locator('.tr-v19-send').first.click()
     page.wait_for_function('window.sentMessages.length===4',timeout=15000)
     page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].repeatRemaining===1""",timeout=15000)
     assert_equal(page.evaluate('window.sentMessages')[-1],first,'first explicit send decrements once')
     deadline=time.monotonic()+12
     while time.monotonic()<deadline:
      rec=worker.evaluate("""async r=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'].routes[r]""",HOST)
      if len(rec['state']['items'])==1 and rec['state']['items'][0]['repeatRemaining']==1 and not rec.get('claims') and not rec['state']['items'][0].get('sendPendingAt') and not rec['state']['items'][0].get('planBPendingAt'):break
      page.wait_for_timeout(150)
     else:raise AssertionError('first send durable receipt unresolved: '+str(rec))
     page.wait_for_function("()=>{const b=document.querySelector('.tr-v19-send');return b&&!b.disabled}",timeout=12000)
     settings('interval',2)
     page.wait_for_function('window.sentMessages.length===5',timeout=20000);wait_items(0)
     assert_equal(page.evaluate('window.sentMessages'),expected+[second,first,first],'exact native send sequence including timed repeat')
     assert_equal(page.evaluate('window.__nativeSubmitAttempts'),6,'no duplicate native submission')
     print('REAL_PROSEMIRROR_CLICK_FIRST_P0_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
