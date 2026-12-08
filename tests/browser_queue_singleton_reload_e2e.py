"""Exactly one visible queue UI after duplicate injection / simulated extension reload.
Runs Chromium on local TLS mock; never touches the real signed-in Chrome profile.
"""
import http.server,pathlib,ssl,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,FIXTURE,launch,wait_v19_controller,queue_v19_native,assert_equal,assert_packaged_version

class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  data=FIXTURE.read_bytes();self.send_response(200)
  self.send_header('Content-Type','text/html; charset=utf-8')
  self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def surfaces(page):
 return page.evaluate("""() => ({
  queues:document.querySelectorAll('[id="tr-inline-composer-queue"]').length,
  captures:document.querySelectorAll('[id="tr-native-capture"]').length,
  legacy:document.querySelectorAll('[id="cgpt-lb-next-prompt-panel-v152"],[id="cgpt-lb-next-prompt-toggle-v152"]').length,
  visible:[...document.querySelectorAll('[id="tr-inline-composer-queue"]')]
    .filter(e=>e.getClientRects().length && getComputedStyle(e).display!=='none').length
 })""")

def wait_queue(page):
 wait_v19_controller(page)
 page.locator('#tr-native-capture').wait_for()
 page.wait_for_function("""()=>document.querySelectorAll('[id="tr-inline-composer-queue"]').length===1
   &&document.querySelector('.tr-v19-head-text')?.textContent==='Work survives a controller reload'""",timeout=14000)

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-singleton-') as td:
  root=pathlib.Path(td);cert=root/'cert.pem';key=root/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(str(cert),str(key))
  server.socket=context.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(root/'profile'))
    try:
     a=browser.pages[0] if browser.pages else browser.new_page()
     a.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(a)
     assert_packaged_version(browser)
     # Keep the mock provider busy: no auto-send may obscure persistence.
     queue_v19_native(a,'Work survives a controller reload')
     wait_queue(a)
     assert_equal(surfaces(a),{'queues':1,'captures':1,'legacy':0,'visible':1},'only current inline surface and native capture')
     # Duplicate content.js in the SAME isolated world must do nothing.
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     tab=worker.evaluate('''async url=>(await chrome.tabs.query({})).find(t=>t.url?.includes('/c/test-queue'))?.id''',HOST)
     assert tab,'isolated ChatGPT fixture tab ID available'
     worker.evaluate('''async tabId=>{await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['content.js']});}''',tab)
     a.wait_for_timeout(300)
     assert_equal(surfaces(a)['queues'],1,'repeat current-build injection does not duplicate inline queue')
     # Introduce stale DOM as left by a disconnected previous extension world.
     a.evaluate('''() => {for (const id of ['cgpt-lb-next-prompt-panel-v152','cgpt-lb-next-prompt-toggle-v152','tr-inline-composer-queue','tr-native-capture']) {
       const old=document.createElement('aside');old.id=id;old.dataset.cgptLbUi='true';old.textContent='ORPHAN OLD EXTENSION';
       old.style.cssText='position:fixed;z-index:2147483647;top:0;left:0';document.body.appendChild(old);
     }}''')
     assert_equal(surfaces(a),{'queues':2,'captures':2,'legacy':2,'visible':2},'test actually seeded both obsolete and duplicate current surfaces')
     # Force the prior build identifier, which should trigger old-generation
     # retirement and new-generation ownership while keeping the document.
     worker.evaluate('''async tabId=>{await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',
       func:()=>{window.__CGPT_LONG_CHAT_LOADER_CONTENT_ACTIVE_V171__='1.8.19';}});
       await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['content.js']});}''',tab)
     wait_queue(a)
     a.wait_for_function("""()=>document.querySelectorAll('[id="tr-native-capture"]').length===1
       &&!document.getElementById('cgpt-lb-next-prompt-panel-v152')
       &&!document.getElementById('cgpt-lb-next-prompt-toggle-v152')""",timeout=14000)
     assert_equal(surfaces(a),{'queues':1,'captures':1,'legacy':0,'visible':1},'takeover removes duplicate and obsolete UI')
     assert_equal(a.evaluate("""()=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items.length"""),1,
       'singleton cleanup never deletes queued work')
     a.reload(wait_until='domcontentloaded');wait_queue(a)
     assert_equal(surfaces(a),{'queues':1,'captures':1,'legacy':0,'visible':1},'reload restores exactly one inline surface')
     assert_equal(a.evaluate('window.sentMessages.length'),0,'reload does not send queued work while busy')
     print('BROWSER_QUEUE_SINGLETON_RELOAD_PASS',flush=True)
    finally:browser.close()
  finally:server.shutdown();server.server_close()
if __name__=='__main__':run()
