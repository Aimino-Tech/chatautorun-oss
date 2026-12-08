"""Plan A regression: voice -> Send replaces the native editor while the
extension's exact queued draft is staged. Never mistake that React replacement
for a human draft; no new prompts sent before the completed reply is stable.
Only an isolated TLS fixture is used, never a real account.
"""
import pathlib
import ssl
import subprocess
import tempfile
import threading
import http.server
from playwright.sync_api import sync_playwright
from browser_plan_a_voice_idle_e2e import add_queue, setup_voice_and_stale_stop, Handler
from browser_queue_e2e import PORT, HOST, launch, wait_v19_controller, assert_equal


def run():
    with tempfile.TemporaryDirectory(prefix='turnrelay-plan-a-remount-') as td:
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
                    page.on('pageerror',lambda err: errors.append(str(err)))
                    page.goto(HOST,wait_until='domcontentloaded')
                    wait_v19_controller(page)
                    setup_voice_and_stale_stop(page,show_voice=True)
                    page.evaluate('''() => {
                        window.editorRemounts=0;
                        const initial=document.getElementById('prompt-textarea');
                        initial.addEventListener('input',()=>{
                            if(!initial.isConnected || initial.textContent.trim()!=='Plan A sends across a Voice-to-Send editor remount')return;
                            const replacement=initial.cloneNode(true);
                            initial.replaceWith(replacement);
                            window.editorRemounts++;
                        });
                    }''')
                    add_queue(page,'Plan A sends across a Voice-to-Send editor remount')
                    page.wait_for_timeout(3800)
                    assert_equal(page.evaluate('window.sentMessages.length'),0,
                        'no premature send while idle proof/cooldown is running')
                    page.wait_for_function('window.sentMessages.length===1',timeout=27000)
                    assert_equal(page.evaluate('window.editorRemounts'),1,
                        'actual native editor remounted during Voice-to-Send switch')
                    assert_equal(page.evaluate('window.sentMessages'),
                        ['Plan A sends across a Voice-to-Send editor remount'],
                        'one provider-native send across remount')
                    assert_equal(page.evaluate('window.voiceClicks'),0,
                        'voice control never clicked')
                    assert_equal(page.evaluate('window.staleStopClicks'),0,
                        'historical Stop never clicked')
                    assert_equal(errors,[], 'no browser script error')
                    print('PLAN_A_VOICE_TO_SEND_REMOUNT_PASS',flush=True)
                finally: ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=='__main__': run()
