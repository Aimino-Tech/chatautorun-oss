"""Large-turn observer regression in isolated Chromium on the user's PC.

Large assistant responses must be observed without scanning their entire text in
MutationObserver; ChatGPT's unusual-activity safety notice must still lock sends.
No actual ChatGPT account, conversation, or network calls.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,FIXTURE,launch,wait_v19_controller

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='turnrelay-long-mutation-') as work:
  p=pathlib.Path(work);cert=p/'cert.pem';key=p/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  srv=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  srv.socket=tls.wrap_socket(srv.socket,server_side=True)
  threading.Thread(target=srv.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(p/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     page.evaluate('finishGeneration()')
     start=int(page.evaluate("document.documentElement.getAttribute('data-cgpt-lb-window-total')||'0'"))
     stats=page.evaluate('''()=>{
      const root=document.querySelector('#conversation');
      const article=document.createElement('article');
      article.setAttribute('data-testid','conversation-turn-long-assistant');
      article.setAttribute('data-message-author-role','assistant');
      const frag=document.createDocumentFragment();
      for(let i=0;i<800;i++){
        const line=document.createElement('p');
        line.textContent=('Synthetic long reply text, deliberately content-neutral. ').repeat(12);
        frag.appendChild(line);
      }
      article.appendChild(frag);root.append(article);
      return{length:article.textContent.length,paragraphs:article.children.length};
     }''')
     page.wait_for_function('(n)=>Number(document.documentElement.getAttribute("data-cgpt-lb-window-total"))>n',arg=start,timeout=12500)
     assert stats['length']>400_000,stats
     assert page.evaluate('window.sentMessages.length')==0
     print('LONG_TURN_OBSERVED',stats,flush=True)
     # Directly inserted unusual-activity assistant turn must still trigger
     # existing safety notice detection from the normal scan.
     immediate_lock=page.evaluate('''async()=>{
       const a=document.createElement('article');
       a.setAttribute('data-testid','conversation-turn-unusual-activity');
       a.setAttribute('data-message-author-role','assistant');
       const alert=document.createElement('div');alert.setAttribute('role','alert');
       alert.textContent='Unusual activity detected. Please try again later.';
       a.appendChild(alert);
       document.querySelector('#conversation').append(a);
       await Promise.resolve(); // MutationObserver microtask, before normal scan timer
       return Number(document.documentElement.getAttribute('data-cgpt-lb-safety-lock-until')||0)>Date.now();
     }''')
     assert immediate_lock,'safety lock should be active during the same mutation microtask'
     page.wait_for_function('''()=>Number(document.documentElement.getAttribute('data-cgpt-lb-safety-lock-until')||0)>Date.now()''',timeout=13000)
     assert page.evaluate('window.sentMessages.length')==0
     assert not errors,errors
     print('SAFETY_LOCK_RETAINED_AND_NO_SEND',flush=True)
     print('LONG_TURN_OBSERVER_E2E_PASS',flush=True)
    finally:ctx.close()
  finally:srv.shutdown();srv.server_close()
if __name__=='__main__':run()
