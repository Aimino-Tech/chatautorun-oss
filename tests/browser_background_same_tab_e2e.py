"""Authenticated API-free browser fixture: queues survive SPA navigation in one tab.

Uses a local TLS ChatGPT mock on a custom port. Validates real Chrome MV3
service-worker persistence, not just mocked background messages.
"""
from __future__ import annotations
import http.server,json,pathlib,ssl,subprocess,tempfile,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import ROOT,FIXTURE,PORT,HOST,launch,wait_v19_controller,assert_equal,assert_packaged_version,queue_v19_native,set_v19_timing

STATE_KEY='cgptLongChatLoader.backgroundQueues.v1'
B=HOST.replace('/c/test-queue','/c/other-conversation')
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)))
  self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def change_same_tab(page,path,letter):
 page.evaluate('''({path,letter}) => {
   history.pushState({},'',path);
   window.dispatchEvent(new PopStateEvent('popstate'));
   const root=document.getElementById('conversation');
   root.replaceChildren();
   for (const role of ['user','assistant']) {
     const turn=document.createElement('article');
     turn.setAttribute('data-testid',`conversation-turn-${letter}-${role}`);
     turn.setAttribute('data-message-author-role',role);
     const body=document.createElement('div');
     body.setAttribute('data-message-author-role',role);
     body.textContent=`Conversation ${letter} ${role} message`;
     turn.appendChild(body);root.appendChild(turn);
   }
   document.getElementById('stop')?.remove();
   document.getElementById('generation')?.remove();
   document.getElementById('prompt-textarea').textContent='';
 }''',{'path':path,'letter':letter})

def add_message(page,message):
 page.locator('#tr-native-capture').wait_for()
 queue_v19_native(page,message)
 page.wait_for_function("(text)=>document.querySelector('.tr-v19-head-text')?.textContent===text",arg=message)
 if not page.locator('.tr-v19-count').count():page.locator('.tr-v19-expand').click()
 count=page.locator('.tr-v19-count').first
 count.fill('2');count.press('Enter')
 page.wait_for_function("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0]?.repeatRemaining===2""")
 assert_equal(page.locator('.tr-v19-preview').first.inner_text(),message,'queue item displayed')

def wait_visible(page,message):
 page.wait_for_function("(text)=>document.querySelector('.tr-v19-head-text')?.textContent===text",arg=message,timeout=10000)

def wait_for_registry(worker,route,expected):
 stop=time.monotonic()+15
 last=None
 while time.monotonic()<stop:
  last=worker.evaluate('''async (key) => {
    const result=await chrome.storage.local.get(key);
    return result?.[key]?.routes || {};
  }''',STATE_KEY)
  if route in last and any(item.get('prompt')==expected for item in last[route]['state'].get('items',[])):
   return last
  time.sleep(.3)
 raise AssertionError(f'Background queue {route} not committed: {last}')

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-same-tab-bg-') as work:
  folder=pathlib.Path(work);cert=folder/'cert.pem';key=folder/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
   '-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],
   check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as playwright:
    ctx=launch(playwright,str(folder/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     page.evaluate('finishGeneration()')
     assert_packaged_version(ctx)
     set_v19_timing(page,"interval",300)
     worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=15000)
     # A first queue is definitely stored in the *extension* worker, not just
     # the tab's sessionStorage cache.
     add_message(page,'Queue A from original tab')
     wait_for_registry(worker,HOST,'Queue A from original tab')
     print('PASS Chat A queue durably stored in Chrome extension storage',flush=True)
     change_same_tab(page,'/c/other-conversation','B')
     page.wait_for_function("!document.querySelector('.tr-v19-head-text')?.textContent",timeout=10000)
     assert_equal(len(ctx.pages),1,'same original tab retained after SPA switch')
     # The route URL can precede React's new conversation hydration. New
     # queue edits are only accepted after that mandatory stability gate.
     page.wait_for_timeout(2300)
     set_v19_timing(page,'interval',300)
     add_message(page,'Queue B from same tab')
     registry=wait_for_registry(worker,B,'Queue B from same tab')
     assert_equal(registry[HOST]['state']['items'][0]['prompt'],'Queue A from original tab',
                  'B cannot overwrite A in shared background store')
     print('PASS SPA switch to B displays separate queue without opening another tab',flush=True)
     change_same_tab(page,'/c/test-queue','A')
     wait_visible(page,'Queue A from original tab')
     assert_equal(page.locator('.tr-v19-head-text').inner_text(),
                  'Queue A from original tab','A restored after B')
     assert_equal(page.evaluate('window.sentMessages.length'),0,'no accidental Send into wrong conversation')
     assert_equal(len(ctx.pages),1,'still same browser tab')
     print('PASS returning to A restores only queue A without duplicate or wrong-chat send',flush=True)

     # Chat A is closed after SPA navigation to B. A due queue must NOT
     # cause Chrome to open any new session or send into B.
     change_same_tab(page,'/c/other-conversation','B')
     wait_visible(page,'Queue B from same tab')
     worker.evaluate('''async ({key,route}) => {
       const value=(await chrome.storage.local.get(key))[key];
       value.routes[route].state.items[0].planBNextAt=Date.now()-2000;
       await chrome.storage.local.set({[key]:value});
     }''',{'key':STATE_KEY,'route':HOST})
     stop=time.monotonic()+5
     while time.monotonic()<stop:
      page.wait_for_timeout(500)
      assert_equal(len(ctx.pages),1,'closed chat must never create a Chrome session')
     assert_equal(page.url,B,'existing Chat B must not be navigated away')
     assert_equal(page.evaluate('window.sentMessages.length'),0,'Chat B must not receive Chat A message')
     saved=wait_for_registry(worker,HOST,'Queue A from original tab')
     assert_equal(saved[HOST]['state']['items'][0]['prompt'],'Queue A from original tab',
                  'closed Chat A queue remains persisted')
     print('PASS closed Chat A stays queued; no automatic Chrome session or wrong-chat send',flush=True)

     # User intentionally opens Chat A in a second tab (one per problem).
     manually_opened=ctx.new_page()
     manually_opened.goto(HOST,wait_until='domcontentloaded')
     wait_v19_controller(manually_opened)
     manually_opened.wait_for_function("""() => window.sentMessages &&
       window.sentMessages.includes('Queue A from original tab')""",polling=500,timeout=45000)
     assert_equal(manually_opened.evaluate('window.sentMessages'),['Queue A from original tab'],
                  'native UI accepted queued message once in user-opened tab')
     assert_equal(manually_opened.evaluate('window.__nativeSubmitAttempts'),1,'exactly one native attempt in manually opened A')
     assert_equal(page.url,B,'manual Chat A did not hijack Chat B')
     assert_equal(page.evaluate('window.sentMessages.length'),0,'Chat B never sent Chat A prompt')
     print('PASS manually reopened Chat A resumes its queue exactly once',flush=True)
     print('BACKGROUND_SAME_TAB_BROWSER_E2E_PASS',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
