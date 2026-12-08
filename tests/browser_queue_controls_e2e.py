"""Real headless Chromium controls and FIFO queue test on local TLS ChatGPT fixture."""
from __future__ import annotations
import http.server,json,pathlib,ssl,subprocess,tempfile,threading,time
from playwright.sync_api import sync_playwright
from browser_queue_e2e import PORT,HOST,FIXTURE,MAIN,launch,wait_panel,assert_equal,get_queue
class Handler(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  raw=FIXTURE.read_bytes();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
 def log_message(self,*args):pass

def run():
 with tempfile.TemporaryDirectory(prefix='aimino-queue-controls-') as work:
  w=pathlib.Path(work);cert=w/'cert.pem';key=w/'key.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  srv=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));srv.socket=tls.wrap_socket(srv.socket,server_side=True)
  threading.Thread(target=srv.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    browser=launch(pw,str(w/'profile'))
    try:
     page=browser.pages[0] if browser.pages else browser.new_page()
     page.goto(HOST,wait_until='domcontentloaded');panel=wait_panel(page)
     page.evaluate('finishGeneration()')
     panel.locator('.cgpt-lb-unit-seconds').click()
     panel.locator('.cgpt-lb-planb-default-minutes').fill('180') # keep idle while editing
     panel.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
     for i in range(1,4):
      panel.locator('.cgpt-lb-new-message').click()
      panel.locator('.cgpt-lb-loop-prompt').fill(f'FIFO message {i}')
      panel.locator('.cgpt-lb-loop-add').click()
     rows=panel.locator('.cgpt-lb-next-prompt-row');assert_equal(rows.count(),3,'three messages in real Chromium')
     middle=rows.nth(1).locator('.cgpt-lb-planb-item-minutes')
     middle.click();middle.press('ControlOrMeta+A');middle.press_sequentially('47',delay=300)
     assert_equal(middle.input_value(),'47','typing into second message interval before blur')
     assert_equal(get_queue(page)['queues'][HOST]['items'][1]['planBMinutes'],47,'oninput persists second interval before blur')
     assert '47' in rows.nth(1).locator('.cgpt-lb-item-countdown').inner_text(),'waiting next-message row displays selected interval'
     page.wait_for_timeout(2100)
     assert_equal(middle.input_value(),'47','second message interval survives 2-second worker poll while focused')
     assert_equal(page.evaluate('document.activeElement.classList.contains("cgpt-lb-planb-item-minutes")'),True,'second interval retains keyboard focus')
     middle.press('Tab')
     assert_equal(rows.nth(1).locator('.cgpt-lb-planb-item-minutes').input_value(),'47','second interval commits after blur')
     assert_equal(get_queue(page)['queues'][HOST]['items'][1]['planBMinutes'],47,'second interval stored in session')
     repeat=rows.nth(2).locator('.cgpt-lb-loop-remaining')
     repeat.click();repeat.press('ControlOrMeta+A');repeat.press_sequentially('13',delay=300)
     assert_equal(get_queue(page)['queues'][HOST]['items'][2]['repeatRemaining'],13,'oninput persists third repeat before blur')
     page.wait_for_timeout(2200)
     assert_equal(repeat.input_value(),'13','third repeat count survives poll while focused')
     repeat.press('Tab')
     assert_equal(get_queue(page)['queues'][HOST]['items'][2]['repeatRemaining'],13,'third repeat count stored')
     page.reload(wait_until='domcontentloaded');panel=wait_panel(page);rows=panel.locator('.cgpt-lb-next-prompt-row')
     assert_equal(rows.nth(1).locator('.cgpt-lb-planb-item-minutes').input_value(),'47','second interval survives browser reload')
     assert_equal(rows.nth(2).locator('.cgpt-lb-loop-remaining').input_value(),'13','third repeat count survives browser reload')
     # First message is actually sent, then edit second and third while first receipt completes.
     first=rows.nth(0).locator('.cgpt-lb-planb-item-minutes')
     first.fill('2');first.press('Tab')
     page.wait_for_function('window.sentMessages.length >= 1',timeout=15000)
     assert_equal(page.evaluate('window.sentMessages[0]'),'FIFO message 1','first timed message accepted through native DOM')
     page.wait_for_function("""() => {
       const s=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
       return s.queues?.[location.origin+location.pathname]?.items?.length===2;
     }""",timeout=12000)
     rows=panel.locator('.cgpt-lb-next-prompt-row')
     assert_equal(rows.count(),2,'first confirmed message removed, second is now active')
     first_interval=rows.nth(0).locator('.cgpt-lb-planb-item-minutes')
     first_interval.fill('18');first_interval.press('Tab')
     second_count=rows.nth(1).locator('.cgpt-lb-loop-remaining')
     second_count.fill('6');second_count.press('Tab')
     page.wait_for_timeout(2400)
     stored=get_queue(page)['queues'][HOST]['items']
     assert_equal(stored[0]['planBMinutes'],18,'newly active second item interval changed')
     assert_equal(stored[1]['repeatRemaining'],6,'waiting third item repeat count changed after first ACK')
     worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
     durable=worker.evaluate("""() => chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1')""")
     central=durable['cgptLongChatLoader.backgroundQueues.v1']['routes'][HOST]['state']['items']
     assert_equal(central[0]['planBMinutes'],18,'background coordinator accepted second interval edit')
     assert_equal(central[1]['repeatRemaining'],6,'background coordinator accepted third count edit')
     page.reload(wait_until='domcontentloaded');panel=wait_panel(page);rows=panel.locator('.cgpt-lb-next-prompt-row')
     assert_equal(rows.nth(0).locator('.cgpt-lb-planb-item-minutes').input_value(),'18','after first send/reload second interval stays edited')
     assert_equal(rows.nth(1).locator('.cgpt-lb-loop-remaining').input_value(),'6','after first send/reload third repeat count stays edited')
     print('BROWSER_QUEUE_CONTROLS_E2E_READY',flush=True)
    finally:browser.close()
  finally:srv.shutdown();srv.server_close()
if __name__=='__main__':run()
