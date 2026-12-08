"""Isolated MV3 browser regression for delayed SPA chat hydration."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, launch, wait_panel, assert_equal
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)))
  self.end_headers();self.wfile.write(data)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix='chat-switch-test-') as tmp:
  d=pathlib.Path(tmp);cert=d/'cert.pem';key=d/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    context=launch(pw,str(d/'profile'))
    try:
     page=context.pages[0] if context.pages else context.new_page()
     errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
     page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
     page.evaluate('''() => {
       finishGeneration();
       const src=location.origin+location.pathname,dst=location.origin+'/c/destination';
       window.src=src;window.dst=dst;
       const item=(id,prompt,r)=>({id,prompt,routeKey:r,queuedAt:Date.now(),repeatRemaining:1,repeatTotal:1,source:'repeat-ui'});
       sessionStorage.setItem('cgptLongChatLoader.nextPromptQueues.v2',JSON.stringify({schemaVersion:2,queues:{
         [src]:{routeKey:src,items:[item('src','Source chat pending',src)]},
         [dst]:{routeKey:dst,items:[item('dst','Destination only',dst)]}
       }}));
       window.nativeEnterCount=0;
       document.getElementById('prompt-textarea').addEventListener('keydown',e=>{
         if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.defaultPrevented){
           window.nativeEnterCount++;document.getElementById('native-form').requestSubmit();
         }
       });
       history.pushState({},'','/c/destination');dispatchEvent(new PopStateEvent('popstate'));
     }''')
     page.wait_for_timeout(2200)
     assert_equal(page.evaluate('window.sentMessages.length'),0,'stale transcript blocks destination queue')
     editor=page.locator('#prompt-textarea');editor.fill('Unsent draft')
     editor.press('Tab')
     assert_equal(editor.inner_text(),'Unsent draft','Tab preserves draft while switching')
     editor.press('Enter');page.wait_for_function('window.nativeEnterCount===1',timeout=7000)
     assert_equal(page.evaluate('window.sentMessages')[-1],'Unsent draft','Enter still reaches native submit')
     assert_equal(page.evaluate('''() => {
       const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues;
       return [q[window.src].items[0].prompt,q[window.dst].items[0].prompt];
     }'''),['Source chat pending','Destination only'],'both queues remain route-scoped')
     page.locator('#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-send').first.click()
     page.wait_for_timeout(500)
     assert_equal(page.evaluate("window.sentMessages.filter(x=>x==='Destination only').length"),0,
                  'manual send cannot use stale chat even after old DOM received a native user turn')
     page.evaluate('''() => {
       const main=document.querySelector('#conversation');main.replaceChildren();
       for(const [id,role,txt] of [['u','user','Destination question'],['a','assistant','Completed answer']]){
         const turn=document.createElement('article');turn.setAttribute('data-testid','conversation-turn-'+id);
         turn.setAttribute('data-message-author-role',role);turn.textContent=txt;main.appendChild(turn);
       }
     }''')
     page.wait_for_timeout(2200)
     # A manually requested send may already have been issued by the queue
     # interval while the new conversation finished hydrating.
     if not page.evaluate("window.sentMessages.includes('Destination only')"):
      send=page.locator('#cgpt-lb-next-prompt-panel-v152 .cgpt-lb-next-prompt-send').first
      if send.count():send.click()
     page.wait_for_function("window.sentMessages.includes('Destination only')",timeout=12000)
     assert_equal(page.evaluate("window.sentMessages.filter(x=>x==='Destination only').length"),1,'destination sends once after hydration')
     assert_equal(page.evaluate('''() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[window.src].items[0].prompt'''),'Source chat pending','source queue unchanged')
     assert_equal(errors,[],'no page errors');print('BROWSER_CHAT_SWITCH_READY',flush=True)
    finally:context.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
