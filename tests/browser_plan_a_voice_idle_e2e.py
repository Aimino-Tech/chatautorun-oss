"""Regress screenshot: completed ChatGPT reply, stale Stop, voice-ready composer.
Plan A must keep composer empty through the voice-idle proof, then send promptly.
Isolated localhost HTTPS + temp Chromium profile. Never sends real ChatGPT messages.
"""
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import FIXTURE, HOST, PORT, launch, wait_v19_controller, assert_equal, set_v19_plan_a_delay, queue_v19_native

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self,*_args): pass

def add_queue(page,prompt):
    set_v19_plan_a_delay(page,5)
    queue_v19_native(page,prompt)

def setup_voice_and_stale_stop(page,show_voice=True):
    page.evaluate("finishGeneration()")
    page.evaluate("""({showVoice}) => {
      const form=document.getElementById('native-form');
      const composer=document.getElementById('prompt-textarea');
      const send=document.getElementById('send-button');
      window.voiceClicks=0;window.staleStopClicks=0;
      const voice=document.createElement('button');
      voice.type='button';
      voice.setAttribute('aria-label','Sprachchat starten');
      voice.setAttribute('data-composer-voice-start','true');
      voice.setAttribute('data-state','closed');
      voice.id='voice-start-control';
      voice.textContent='Sprachchat starten';
      voice.addEventListener('click',()=>window.voiceClicks++);
      form.appendChild(voice);
      send.style.display='none';
      voice.style.display=showVoice?'':'none';
      composer.addEventListener('input',()=>{
        const hasText=Boolean(composer.textContent.trim());
        send.style.display=hasText?'':'none';
        voice.style.display=hasText?'none':(showVoice?'':'none');
      });
      window.activateVoice=()=>{
        voice.style.display='';
        send.style.display=composer.textContent.trim()?'':'none';
      };
      const stale=document.createElement('button');
      stale.type='button';stale.dataset.testid='stop-button';
      stale.id='historical-stop';
      stale.setAttribute('aria-label','Stop generating');
      stale.textContent='Stop generating';
      stale.addEventListener('click',()=>window.staleStopClicks++);
      document.getElementById('conversation').appendChild(stale);
      // Leave existing final assistant output unchanged!
    }""",{"showVoice":show_voice})

def run():
    with tempfile.TemporaryDirectory(prefix='aimino-plan-a-voice-idle-') as td:
      root=pathlib.Path(td)
      cert,key=root/'cert.pem',root/'key.pem'
      subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes',
        '-keyout',str(key),'-out',str(cert),'-days','1',
        '-subj','/CN=chatgpt.com'],check=True,
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
      server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
      tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
      tls.load_cert_chain(str(cert),str(key))
      server.socket=tls.wrap_socket(server.socket,server_side=True)
      threading.Thread(target=server.serve_forever,daemon=True).start()
      try:
        with sync_playwright() as pw:
          ctx=launch(pw,str(root/'profile'))
          try:
            page=ctx.pages[0] if ctx.pages else ctx.new_page()
            errors=[]
            page.on('pageerror',lambda x:errors.append(str(x)))
            page.goto(HOST,wait_until='domcontentloaded')
            wait_v19_controller(page)
            setup_voice_and_stale_stop(page,show_voice=False)
            add_queue(page,'Queued Plan A must wait for stable voice and real Send')
            page.wait_for_timeout(3200)
            assert_equal(page.evaluate('window.sentMessages.length'),0,
                'stale Stop with NO voice proof never auto-sends')
            page.evaluate('window.activateVoice()')
            page.wait_for_timeout(4200)
            assert_equal(page.evaluate('window.sentMessages.length'),0,
                'voice ready under five seconds never unlocks automatic send')
            assert_equal(page.evaluate("document.querySelector('#prompt-textarea').textContent"),'',
                'composer stays empty during the entire prefill idle proof')
            try:
                page.wait_for_function('window.sentMessages.length===1',timeout=16500)
            except Exception:
                print('PLAN_A_STALE_STOP_STATUS',page.locator('.tr-inline-summary').first.inner_text()
                    if page.locator('.tr-inline-summary').count() else '(none)',flush=True)
                print('PLAN_A_STALE_STOP_DOM',page.evaluate("""() => ({
                    voice:!!document.querySelector('[data-composer-voice-start="true"]'),
                    voiceVisible:!!document.querySelector('[data-composer-voice-start="true"]')?.getClientRects().length,
                    sendVisible:!!document.querySelector('#send-button')?.getClientRects().length,
                    composer:document.querySelector('#prompt-textarea')?.textContent,
                    historicalStop:!!document.querySelector('#historical-stop')
                })"""),flush=True)
                raise
            assert_equal(page.evaluate('window.sentMessages'),
                ['Queued Plan A must wait for stable voice and real Send'],
                'Plan A eventually sends once after prefill idle proof without staged-text wait')
            assert_equal(page.evaluate('window.voiceClicks'),0,
                'never click voice button for Plan A')
            assert_equal(page.evaluate('window.staleStopClicks'),0,
                'never click historical Stop for Plan A')
            assert_equal(errors,[],'no uncaught browser errors')
            print('PLAN_A_STALE_STOP_VOICE_IDLE_E2E_PASS',flush=True)
          finally:ctx.close()
      finally:
        server.shutdown();server.server_close()

if __name__=='__main__':run()
