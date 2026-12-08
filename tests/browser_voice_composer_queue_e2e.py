"""Native /queue + idle Voice SVG without type or in nearby toolbar.

Exact extracted Chrome extension, isolated TLS ChatGPT fixture; never live Send.
"""
import pathlib
import ssl
import subprocess
import tempfile
import threading
import http.server
from playwright.sync_api import sync_playwright
from browser_plan_a_voice_idle_e2e import Handler, setup_voice_and_stale_stop
from browser_voice_symbol_e2e import WAVEFORM
from browser_queue_e2e import HOST, PORT, launch, wait_panel, assert_equal, open_timing

PROMPT = "Complete the next queued review after the assistant reply"

def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-queue-voice-") as work:
        root=pathlib.Path(work)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
          "-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem"),
          "-days","1","-subj","/CN=chatgpt.com"],
          stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(root/"cert.pem"),str(root/"key.pem"))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as playwright:
                ctx=launch(playwright,str(root/"profile"))
                try:
                    for kind in ("untyped-icon","nearby-portal"):
                        page=ctx.new_page()
                        errors=[]
                        page.on("pageerror",lambda e:errors.append(str(e)))
                        route=HOST.rsplit("/",1)[0]+"/voice-queue-"+kind
                        page.goto(route,wait_until="domcontentloaded")
                        panel=wait_panel(page)
                        panel.locator(".cgpt-lb-plana-toggle").check()
                        open_timing(panel)
                        panel.locator(".cgpt-lb-plana-wait-seconds").fill("5")
                        panel.locator(".cgpt-lb-plana-wait-seconds").dispatch_event("change")
                        setup_voice_and_stale_stop(page,show_voice=True)
                        page.evaluate("""({kind,svg})=>{
                          const voice=document.getElementById('voice-start-control');
                          const form=document.getElementById('native-form');
                          voice.removeAttribute('type');
                          voice.removeAttribute('data-composer-voice-start');
                          voice.setAttribute('aria-label','啟動語音');
                          voice.innerHTML=svg;
                          const stale=document.getElementById('historical-stop');
                          document.querySelector('article[data-message-author-role="assistant"]')
                            .appendChild(stale);
                          if(kind==='nearby-portal'){
                            const wrap=document.createElement('section');
                            wrap.id='native-composer-wrapper';
                            form.before(wrap);
                            wrap.append(form,voice);
                          }
                        }""",{"kind":kind,"svg":WAVEFORM})
                        native=page.locator("#prompt-textarea")
                        native.click()
                        native.press_sequentially("/queue",delay=12)
                        field=page.locator("#tr-inline-composer-queue .tr-inline-compose-input")
                        field.wait_for(state="visible",timeout=6000)
                        field.fill(PROMPT)
                        field.press("Enter")
                        page.wait_for_function("""() => {
                          const d=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                          return d.queues?.[location.origin+location.pathname]?.items?.length===1;
                        }""",timeout=6000)
                        assert_equal(page.evaluate("window.sentMessages.length"),0,
                          kind+": /queue never submits prematurely")
                        try:
                            page.wait_for_function("window.sentMessages.length===1",timeout=18000)
                        except Exception:
                            print("VOICE_QUEUE_DIAGNOSTICS",kind,page.evaluate("""() => ({
                              voiceVisible:!!document.querySelector('#voice-start-control')?.getClientRects().length,
                              voiceType:document.querySelector('#voice-start-control')?.getAttribute('type'),
                              status:document.querySelector('.cgpt-lb-next-queue-status')?.textContent,
                              queued:JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues?.[location.origin+location.pathname],
                              composer:document.querySelector('#prompt-textarea')?.textContent,
                              oldStop:!!document.getElementById('historical-stop')
                            })"""),flush=True)
                            raise
                        assert_equal(page.evaluate("window.sentMessages"),[PROMPT],
                          kind+": one Plan A native send after Voice idle")
                        assert_equal(page.evaluate("window.voiceClicks"),0,kind+": never click Voice")
                        assert_equal(page.evaluate("window.staleStopClicks"),0,kind+": never click stale Stop")
                        assert not errors,errors
                        print("VOICE_QUEUE_"+kind.upper().replace("-","_")+"_PASS",flush=True)
                        page.close()
                finally:ctx.close()
        finally:
            server.shutdown();server.server_close()

if __name__=="__main__": run()
