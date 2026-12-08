"""Queue panel never vanishes; minimize preserves the visible launcher and queued work.
Two Chromium tabs share the same MV3 queue, but each controls its own panel.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,launch,wait_panel,assert_equal

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def count(page):
 return page.evaluate('''() => JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname]?.items?.length||0''')

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-close-minimize-') as td:
  root=pathlib.Path(td);crt=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  sslctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);sslctx.load_cert_chain(str(crt),str(key));server.socket=sslctx.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'isolated'))
    try:
     a=browser.pages[0] if browser.pages else browser.new_page()
     a.goto(HOST,wait_until='domcontentloaded');panel=wait_panel(a)
     # Runtime settings are intentionally collapsed in launch UI. Expand only
     # for this engineering regression without changing any app behavior.
     if not panel.locator('.tr-timing-details').evaluate('(el)=>el.open'):
      panel.locator('.tr-timing-summary').click()
     panel.locator('.cgpt-lb-planb-default-minutes').fill('180')
     panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     for i in range(2):
      panel.locator('.cgpt-lb-new-message').click()
      panel.locator('.cgpt-lb-loop-prompt').fill(f'Keep queued item #{i+1}')
      panel.locator('.cgpt-lb-loop-add').click()
     assert_equal(count(a),2,'two items queued before window controls')
     # The queue reads from top to bottom; the + button belongs AFTER every
     # planned message, never between the global settings and the next item.
     assert_equal(a.evaluate('''() => {
       const panel=document.querySelector('#cgpt-lb-next-prompt-panel-v152');
       const nodes=[...panel.children];
       const rows=panel.querySelectorAll('.cgpt-lb-next-prompt-row');
       const add=panel.querySelector('.cgpt-lb-new-message');
       const form=panel.querySelector('.cgpt-lb-loop-form');
       return nodes.indexOf(rows[rows.length-1])<nodes.indexOf(add)
         && nodes.indexOf(form)===nodes.indexOf(add)+1;
     }'''),True,'+ Nachricht appears after the entire queued list')
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),False,
       'expanded window is sole visible queue surface')
     panel.locator('.cgpt-lb-next-panel-minimize').click()
     assert_equal(a.locator('#cgpt-lb-next-prompt-panel-v152').count(),0,'minimize removes expanded panel')
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').count(),1,'minimize retains launcher')
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),True,
       'minimized launcher is sole visible queue surface')
     assert_equal(count(a),2,'minimize must preserve scheduled work')
     a.locator('#cgpt-lb-next-prompt-toggle-v152').click()
     assert_equal(a.locator('#cgpt-lb-next-prompt-panel-v152').count(),1,'launcher restores panel')
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),False,
       'reopened window hides extra launcher again')
     assert_equal(a.locator('.cgpt-lb-next-panel-close').count(),0,'no destructive close control')
     a.locator('.cgpt-lb-next-panel-minimize').click()
     a.keyboard.press('Alt+q')
     assert_equal(a.locator('#cgpt-lb-next-prompt-panel-v152').count(),0,'Alt+Q no longer toggles')
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),True,'launcher remains visible')
     a.evaluate("sessionStorage.setItem('cgptLongChatLoader.nextPromptPanelDismissed.v1','true')")
     a.reload(wait_until='domcontentloaded')
     a.locator('#cgpt-lb-next-prompt-toggle-v152').wait_for(state='visible',timeout=7000)
     assert_equal(a.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),True,'legacy hidden state migrates to visible launcher')
     a.locator('#cgpt-lb-next-prompt-toggle-v152').click()
     wait_panel(a)
     assert_equal(count(a),2,'all messages intact when reopened')
     b=browser.new_page();b.goto(HOST,wait_until='domcontentloaded')
     wait_panel(b)
     b.wait_for_function('document.querySelectorAll(".cgpt-lb-next-prompt-row").length===2',timeout=7000)
     b.locator('.cgpt-lb-next-panel-minimize').click()
     assert_equal(b.locator('#cgpt-lb-next-prompt-panel-v152').count(),0,'tab B independently minimizes')
     assert_equal(b.locator('#cgpt-lb-next-prompt-toggle-v152').is_visible(),True,'tab B launcher remains visible')
     assert_equal(a.locator('#cgpt-lb-next-prompt-panel-v152').count(),1,'tab A remains visible')
     assert_equal(a.locator('#cgpt-lb-next-prompt-panel-v152').count(),1,'no duplicate panels in tab A')
     print('BROWSER_QUEUE_WINDOW_CONTROLS_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
