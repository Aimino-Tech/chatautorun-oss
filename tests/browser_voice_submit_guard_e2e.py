"""No misclick of icon-only Voice with unexpected native submit type.

Regression uses a real Chromium, genuine queue Send now, and the extracted
Store ZIP. All calls hit local mocked ChatGPT, never the user's live account.
"""
from __future__ import annotations
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST, PORT, launch, wait_v19_controller, queue_v19_native, assert_equal
from browser_plan_a_voice_idle_e2e import Handler, setup_voice_and_stale_stop
from browser_voice_symbol_e2e import WAVEFORM

PROMPT = "Protect native Voice from being clicked as Send"

def run():
    with tempfile.TemporaryDirectory(prefix="tr-voice-submit-") as d:
        root=pathlib.Path(d)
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
            with sync_playwright() as pw:
                ctx=launch(pw,str(root/"profile"))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    errors=[]
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.goto(HOST,wait_until="domcontentloaded")
                    setup_voice_and_stale_stop(page,show_voice=True)
                    page.evaluate("""(wave)=>{
                      const voice=document.getElementById('voice-start-control');
                      voice.setAttribute('type','submit');
                      voice.removeAttribute('data-composer-voice-start');
                      voice.setAttribute('aria-label','啟動語音');
                      voice.innerHTML=wave;
                      voice.addEventListener('click',e=>{e.preventDefault();});
                      document.getElementById('historical-stop').remove();
                      const send=document.getElementById('send-button');
                      send.remove();
                    }""",WAVEFORM)
                    wait_v19_controller(page)
                    queue_v19_native(page,PROMPT)
                    assert_equal(page.evaluate("window.voiceClicks"),0,
                        "no Voice click when enqueuing")
                    send=page.locator("#tr-inline-composer-queue .tr-v19-send").first
                    if not send.is_visible():page.locator("#tr-inline-composer-queue .tr-v19-expand").click()
                    send.click()
                    page.wait_for_timeout(4500)
                    assert_equal(page.evaluate("window.voiceClicks"),0,
                        "icon-only Voice with explicit submit must never be clicked as Send")
                    page.wait_for_function("window.sentMessages.length===1",
                        timeout=14000)
                    assert_equal(page.evaluate("window.sentMessages"),[PROMPT],
                        "native form fallback can still deliver once")
                    assert not errors, errors
                    print("EXPLICIT_SUBMIT_VOICE_NEVER_CLICKED_PASS",flush=True)
                finally:ctx.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__=="__main__":run()
