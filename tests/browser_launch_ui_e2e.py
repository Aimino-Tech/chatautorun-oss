"""ChatAutoRun product-launch UI gates in isolated Chromium.

No real ChatGPT conversations or account access. The test intentionally does
not submit any queued messages and checks delivery controls remain present.
"""
from __future__ import annotations
import json,pathlib,ssl,subprocess,tempfile,threading,http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,wait_panel


def run():
 with tempfile.TemporaryDirectory(prefix='turnrelay-launch-ui-') as tmp:
  p=pathlib.Path(tmp)
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(p/'key.pem'),'-out',str(p/'cert.pem'),'-days','1','-subj','/CN=chatgpt.com'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(p/'cert.pem'),str(p/'key.pem'))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as pw:
    ctx=launch(pw,str(p/'profile'))
    try:
     pg=ctx.pages[0] if ctx.pages else ctx.new_page()
     pg.set_viewport_size({'width':1280,'height':900})
     pg.goto(HOST,wait_until='domcontentloaded')
     panel=wait_panel(pg)
     assert panel.locator('.cgpt-lb-next-panel-title').inner_text().startswith('ChatAutoRun')
     assert panel.locator('.cgpt-lb-next-panel-actions button').count()==1,'Only minimize in title; launcher always remains available'
     assert panel.locator('.cgpt-lb-next-panel-minimize').count()==1
     assert panel.locator('.cgpt-lb-next-panel-close').count()==0
     assert panel.locator('.tr-timing-details').count()==1
     assert not panel.locator('.tr-timing-details').evaluate('(e)=>e.open')
     assert not panel.locator('.cgpt-lb-diagnostic-disclosure').evaluate('(e)=>e.open')
     assert panel.locator('.cgpt-lb-queue-version').count()==1
     assert not panel.locator('.cgpt-lb-queue-version').is_visible(),'Version is diagnostic'
     assert panel.locator('.cgpt-lb-next-send-countdown').is_visible()
     assert not panel.locator('.cgpt-lb-queue-live-check').is_visible(),'Engineering heartbeat is diagnostic'
     assert 'Plan B:' not in panel.inner_text(),'Internal implementation jargon hidden'
     print('PASS CLEAN_EMPTY_LAUNCH_VIEW',flush=True)
     # Add two queued instructions while the native Stop is still visible.
     for text,count in [('Review the test evidence and improve the draft.',3),('Check all acceptance conditions and explain gaps.',1)]:
      panel.locator('.cgpt-lb-new-message').click()
      panel.locator('.cgpt-lb-loop-prompt').fill(text)
      panel.locator('.cgpt-lb-loop-count').fill(str(count))
      panel.locator('.cgpt-lb-loop-add').click()
     pg.wait_for_timeout(300)
     assert panel.locator('.cgpt-lb-next-prompt-row').count()==2
     assert panel.locator('.tr-list-header .cgpt-lb-next-details-toggle').count()==0
     assert panel.locator('.cgpt-lb-next-prompt-row textarea').count()==2
     assert panel.locator('.tr-list-header').inner_text().startswith(('Queued messages','Geplante Nachrichten'))
     assert 'Plan B:' not in panel.inner_text(),'Do not show jargon in normal queue'
     assert not panel.locator('.cgpt-lb-queue-live-check').is_visible()
     assert panel.locator('.cgpt-lb-next-prompt-row').first.locator('.cgpt-lb-next-prompt-send').is_visible()
     for i in (0,1):
      row=panel.locator('.cgpt-lb-next-prompt-row').nth(i)
      for klass in ('cgpt-lb-next-prompt-move-up','cgpt-lb-next-prompt-move-down','cgpt-lb-next-prompt-remove'):
       assert row.locator('.'+klass).get_attribute('aria-label'),'Accessible per-message control: '+klass
     assert pg.evaluate('window.sentMessages.length')==0
     assert panel.evaluate('(el)=>el.scrollHeight<=el.clientHeight+260'),'Queue retains bounded scrolling space'
     print('PASS QUEUE_ACTIONS_AND_NO_UNEXPECTED_SEND',flush=True)
     # Edit the actual existing item without a separate preview mode.
     editor=panel.locator('.cgpt-lb-next-prompt-row textarea').first
     assert 'Review the test' in editor.input_value()
     editor.click()
     editor.press('End')
     editor.press('!')
     assert editor.input_value().endswith('!')
     assert panel.locator('.cgpt-lb-next-prompt-preview').count()==0
     assert editor.get_attribute('title') is None,'no giant hover tooltip'
     print('PASS_DIRECT_INLINE_EDIT_WITHOUT_MODE_TOGGLE',flush=True)
     # Plan A settings are present but not invasive; they must keep explicit 15s/30m defaults.
     panel.locator('.cgpt-lb-plana-toggle').check()
     pg.wait_for_timeout(250)
     assert panel.locator('.cgpt-lb-plana-toggle').is_checked()
     panel.locator('.tr-timing-summary').click()
     assert panel.locator('.cgpt-lb-plana-wait-seconds').input_value()=='15'
     assert panel.locator('.cgpt-lb-plana-antifreeze-minutes').input_value()=='30'
     assert pg.evaluate('window.sentMessages.length')==0
     print('PASS AFTER_REPLY_15S_FALLBACK_30M_AND_NO_SEND',flush=True)
     # Dedicated error/warning remains prominent; routine chatter should not.
     assert panel.locator('.cgpt-lb-next-send-countdown').is_visible()
     panel.locator('.cgpt-lb-diagnostic-disclosure summary').click()
     assert panel.locator('.cgpt-lb-queue-live-check').is_visible()
     assert panel.locator('.cgpt-lb-queue-version').is_visible()
     print('PASS DIAGNOSTIC_DISCLOSURE_ACCESSIBLE',flush=True)
     # Mobile viewport must constrain queue to screen, not cause horizontal overflow.
     pg.set_viewport_size({'width':390,'height':750})
     dims=panel.evaluate('''el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,
       width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,
       maxWidth:window.innerWidth,maxHeight:window.innerHeight})''')
     assert dims['left']>=-1 and dims['right']<=dims['maxWidth']+1,dims
     assert dims['height']<=dims['maxHeight']*.72,dims
     print('PASS MOBILE_VIEWPORT',json.dumps(dims),flush=True)
     # Language selector remains accessible without exposing unrelated advanced tools.
     workers=ctx.service_workers
     if not workers:workers=[ctx.wait_for_event('serviceworker',timeout=5000)]
     ext=workers[0].url.split('/')[2]
     pp=ctx.new_page();pp.goto('chrome-extension://'+ext+'/popup.html',wait_until='domcontentloaded')
     assert not pp.locator('.advanced').evaluate('(el)=>el.open')
     pp.locator('#languageMode').select_option('en')
     pp.wait_for_timeout(250)
     assert 'Keep the conversation moving' in pp.locator('.intro').inner_text()
     pg.wait_for_function('''()=>document.querySelector('.cgpt-lb-queue-mode-selector')?.innerText.includes('After reply')''',timeout=5000)
     assert panel.locator('.tr-list-header').inner_text().startswith('Queued messages')
     pp.locator('#languageMode').select_option('de')
     pp.wait_for_timeout(250)
     assert 'Weiterarbeiten' in pp.locator('.intro').inner_text()
     pg.wait_for_function('''()=>document.querySelector('.cgpt-lb-queue-mode-selector')?.innerText.includes('Nach Antwort')''',timeout=5000)
     assert pp.locator('#maintenanceEnabled').count()==1
     print('PASS LANGUAGE_AND_PERFORMANCE_CONTROLS',flush=True)
     print('LAUNCH_UI_E2E_PASS',flush=True)
    finally:ctx.close()
  finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
