"""Chromium MV3 regression: sent queue text retained by ChatGPT must not stall next queued item."""
from __future__ import annotations
import http.server, pathlib, ssl, subprocess, tempfile, threading, time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, MAIN, launch, wait_panel, wait_v19_controller, set_session, assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  original=FIXTURE.read_text()
  old="\n editor.textContent='';\n});\n</script>"
  assert original.count(old)==1,'native fixture submit handler changed'
  data=original.replace(old,"\n // Reproduction: React accepted Send but has not cleared its composer.\n});\n</script>").encode()
  self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*_):pass

def run():
 with tempfile.TemporaryDirectory(prefix='queue-stale-draft-') as root:
  d=pathlib.Path(root);cert=d/'cert.pem';key=d/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(d/'profile'))
    try:
     page=ctx.pages[0] if ctx.pages else ctx.new_page()
     page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
     now=int(time.time()*1000)
     queue={'schemaVersion':2,'queues':{HOST:{'routeKey':HOST,'items':[
      {'id':f'stale-{i}','routeKey':HOST,'prompt':f'Stale queued {i}',
       'source':'repeat-ui','queuedAt':now-1000,'repeatRemaining':1,'repeatTotal':1}
      for i in (1,2)]}}}
     set_session(page,{MAIN:queue});page.reload(wait_until='domcontentloaded');wait_v19_controller(page);page.locator("#tr-inline-composer-queue").wait_for(timeout=12000)
     page.evaluate('finishGeneration()')
     page.wait_for_function("window.sentMessages.includes('Stale queued 1')",timeout=16000)
     assert_equal(page.evaluate('window.sentMessages'),['Stale queued 1'],'first prompt sent once')
     page.wait_for_function("document.getElementById('prompt-textarea').textContent.trim()===''",timeout=5500)
     print('PASS confirmed first send clears only extension-owned stale composer',flush=True)
     # Model the completed assistant reply to the first queued user turn.
     # After-reply mode must not dispatch item two before this new turn exists.
     page.evaluate('()=>{document.getElementById("generation")?.remove();document.getElementById("stop")?.remove();const a=document.createElement("article");a.dataset.testid="conversation-turn-a1";a.dataset.messageAuthorRole="assistant";a.textContent="The first queued reply is complete.";document.querySelector("#conversation").append(a)}')
     page.wait_for_function("window.sentMessages.includes('Stale queued 2')",timeout=19000)
     assert_equal(page.evaluate('window.sentMessages'),['Stale queued 1','Stale queued 2'],
                  'second queued message fires automatically despite native composer not clearing')
     page.wait_for_timeout(2800)
     assert_equal(page.evaluate('window.sentMessages.length'),2,'no duplicates')
     print('BROWSER_STALE_DRAFT_READY',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
