"""Plan-B deadline regression in isolated Chromium, including native form fallback.

No ChatGPT login/API calls; the host is mapped to a local TLS fixture.
"""
from __future__ import annotations
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, PORT, HOST, launch, wait_panel, assert_equal,open_timing,open_diagnostics,assert_packaged_version

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self,*args):pass

def configure_due(page,prompt):
    page.evaluate('finishGeneration()')
    open_diagnostics(page.locator('#cgpt-lb-next-prompt-panel-v152'))
    open_timing(page.locator('#cgpt-lb-next-prompt-panel-v152'))
    page.locator('.cgpt-lb-unit-seconds').click()
    page.locator('.cgpt-lb-planb-default-minutes').fill('2')
    page.locator('.cgpt-lb-planb-default-minutes').dispatch_event('change')
    page.locator('.cgpt-lb-new-message').click()
    page.locator('.cgpt-lb-loop-prompt').fill(prompt)
    page.locator('.cgpt-lb-loop-count').fill('2')
    page.locator('.cgpt-lb-loop-add').click()
    assert_equal(page.locator('.cgpt-lb-next-prompt-row').count(),1,'one Plan B queue row')
    assert_equal(page.evaluate('window.sentMessages.length'),0,'no early send')

def assert_one_send(page,prompt):
    page.wait_for_function('window.sentMessages.length === 1',timeout=15000)
    assert_equal(page.evaluate('window.sentMessages'),[prompt],'native app accepted exact queued prompt')
    page.wait_for_timeout(1900)
    assert_equal(page.evaluate('window.sentMessages.length'),1,'no duplicate send')
    assert_equal(page.locator('.cgpt-lb-next-prompt-row').count(),1,'repeat remains after first delivery')
    value=page.locator('.cgpt-lb-loop-remaining').first.input_value()
    assert_equal(value,'1','repeat decrements only after acceptance')

def run():
  with tempfile.TemporaryDirectory(prefix='aimino-planb-lag-e2e-') as work:
    folder=pathlib.Path(work);cert=folder/'cert.pem';key=folder/'key.pem'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
      '-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],
      check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    ctxssl=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctxssl.load_cert_chain(str(cert),str(key))
    server.socket=ctxssl.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
      with sync_playwright() as playwright:
        ctx=launch(playwright,str(folder/'profile'))
        try:
          # Case 1: keydown reports recent human typing with an empty editor.
          page=ctx.pages[0] if ctx.pages else ctx.new_page()
          page.goto(HOST,wait_until='domcontentloaded');wait_panel(page)
          assert_packaged_version(ctx)
          configure_due(page,'Send despite false typing status')
          page.evaluate('''() => document.getElementById('prompt-textarea').dispatchEvent(
            new KeyboardEvent('keydown',{key:'a',bubbles:true}))''')
          assert_one_send(page,'Send despite false typing status')
          print('PASS false typing marker cannot deadlock due Plan B',flush=True)

          # Case 2: ChatGPT sends through its native form while Send icon is
          # absent during toolbar remount; verify delivery and single ACK.
          page.close()  # separate conversation routes avoid a shared durable queue collision
          missing_url=HOST.replace('/c/test-queue','/c/lag-missing-send-button')
          missing=ctx.new_page();missing.goto(missing_url,wait_until='domcontentloaded');wait_panel(missing)
          missing.locator('#send-button').evaluate('(el) => {el.style.display="none";}')
          configure_due(missing,'Submit despite missing Send icon')
          assert_one_send(missing,'Submit despite missing Send icon')
          assert_equal(missing.evaluate('document.getElementById("send-button").style.display'),
            'none','Send icon absent throughout native form dispatch')
          print('PASS missing Send toolbar uses guarded native form submit',flush=True)

          # Case 3: ChatGPT portal renders its native Send outside the form.
          missing.close()
          portal_url=HOST.replace('/c/test-queue','/c/lag-portaled-send-control')
          portal=ctx.new_page();portal.goto(portal_url,wait_until='domcontentloaded');wait_panel(portal)
          portal.evaluate('''() => {
            const btn=document.getElementById('send-button');
            document.body.appendChild(btn);
            btn.addEventListener('click',()=>document.getElementById('native-form').requestSubmit());
          }''')
          configure_due(portal,'Send through portaled native control')
          assert_one_send(portal,'Send through portaled native control')
          print('PASS portaled native Send control is found uniquely',flush=True)

          # Case 4: EXACT real ChatGPT voice button with data-composer-voice-start.
          # A stale Stop/Thinking marker must not block timed Plan B, and the
          # Voice button is never itself clicked. No native Send present here:
          # preserve aggressive native form fallback even when "active" is stale.
          portal.close()
          voice_url=HOST.replace('/c/test-queue','/c/lag-voice-with-stale-stop')
          voice=ctx.new_page();voice.goto(voice_url,wait_until='domcontentloaded')
          wait_panel(voice)
          voice.evaluate('''() => {
            window.voiceClicked=0;window.staleStopClicked=0;
            const send=document.getElementById('send-button');
            send.style.display='none';
            const ready=document.createElement('button');
            ready.type='button';
            ready.setAttribute('aria-label','Sprachchat starten');
            ready.setAttribute('data-composer-voice-start','true');
            ready.setAttribute('data-state','closed');
            ready.textContent='Sprachchat starten';
            ready.addEventListener('click',()=>window.voiceClicked++);
            document.getElementById('native-form').appendChild(ready);
            const stale=document.createElement('button');
            stale.type='button';stale.dataset.testid='stop-button';
            stale.id='stale-stop-from-old-generation';
            stale.setAttribute('aria-label','Stop generating');
            stale.textContent='Stop generating';
            stale.addEventListener('click',()=>window.staleStopClicked++);
            document.getElementById('conversation').appendChild(stale);
          }''')
          configure_due(voice,'Plan B must send despite voice-ready and stale Stop')
          assert_one_send(voice,'Plan B must send despite voice-ready and stale Stop')
          assert_equal(voice.evaluate('window.voiceClicked'),0,
            'voice-ready control is NEVER clicked')
          assert_equal(voice.evaluate('window.staleStopClicked'),0,
            'stale Stop does NOT block Plan B or force Stop click')
          print('PASS exact data-composer-voice-start overrides stale activity in Plan B',flush=True)
          print('PLANB_LAG_BROWSER_E2E_PASS',flush=True)
        finally:ctx.close()
    finally:server.shutdown();server.server_close()

if __name__=='__main__':run()
