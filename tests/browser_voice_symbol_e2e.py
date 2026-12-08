"""Language-independent Voice-glyph regression in isolated Chromium.

A primary composer button with ONLY an SVG equalizer must unlock Plan A after
stable reply-end proof. Arrow/Stop icons must NOT. No real ChatGPT messages.
"""
import http.server
import os
import pathlib
import ssl
import subprocess
import tempfile
import threading

from playwright.sync_api import sync_playwright

from browser_plan_a_voice_idle_e2e import (
    Handler, setup_voice_and_stale_stop, add_queue,
)
from browser_queue_e2e import HOST, PORT, launch, wait_panel, assert_equal

WAVEFORM = """<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
<path d="M3 8h2v4H3z M7 4h2v12H7z M11 6h2v8h-2z M15 9h2v2h-2z"
 fill="currentColor"/>
</svg>"""
ARROW = """<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
<path d="M10 3L4 9M10 3L16 9M10 3V17"
 stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>
</svg>"""
STOP = """<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
<rect x="6" y="6" width="8" height="8" fill="currentColor"/></svg>"""
MICROPHONE = """<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
<rect x="7" y="3" width="6" height="10" rx="3" fill="currentColor"/>
<path d="M4 10c0 8 12 8 12 0M10 16v3"
 stroke="currentColor" fill="none" stroke-width="2" /></svg>"""


def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-voice-icon-") as td:
        root=pathlib.Path(td)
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
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    page.goto(HOST,wait_until="domcontentloaded")
                    wait_panel(page)
                    setup_voice_and_stale_stop(page,show_voice=False)
                    # A stale Stop can remain INSIDE the last completed
                    # assistant turn, not merely elsewhere in the transcript.
                    # This reproduced a second permanent Plan A deadlock.
                    page.evaluate("""() => {
                        document.querySelector('article[data-message-author-role="assistant"]')
                            .appendChild(document.getElementById('historical-stop'));
                    }""")
                    # Remove both the supported data attribute AND the known
                    # German aria-label; Chinese is only a stand-in for an
                    # arbitrary current or future ChatGPT UI language.
                    page.evaluate("""(arrow)=>{
                        const voice=document.getElementById('voice-start-control');
                        voice.removeAttribute('data-composer-voice-start');
                        voice.setAttribute('aria-label','啟動語音');
                        voice.textContent='';
                        voice.innerHTML=arrow;
                    }""",ARROW)
                    add_queue(page,"Icon-only Voice must unlock Plan A once")
                    page.wait_for_timeout(2500)
                    page.evaluate("window.activateVoice()")
                    page.wait_for_timeout(7200)
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                        "send-arrow glyph alone must not establish Voice-ready idle")
                    assert_equal(page.evaluate("window.staleStopClicks"),0,
                        "no historic Stop click while waiting")
                    # This is the third screenshot state: a filled Stop-square,
                    # not the Voice waveform. No false idle even after 5s.
                    page.evaluate("""(icon)=>{
                        const voice=document.getElementById('voice-start-control');
                        voice.innerHTML=icon;
                    }""",STOP)
                    page.wait_for_timeout(5900)
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                        "solid Stop square is not an idle Voice icon")
                    # Mic/dictation may be present in the same toolbar while a
                    # reply is still active. Never treat it as Voice-ready.
                    page.evaluate("""(icon)=>{
                        const voice=document.getElementById('voice-start-control');
                        voice.setAttribute('aria-label','Microphone');
                        voice.innerHTML=icon;
                    }""",MICROPHONE)
                    page.wait_for_timeout(5900)
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                        "microphone icon and aria-label do not prove answer completion")
                    # Four separate white vertical bars on a round blue button:
                    # neither data-composer-voice-start nor an English/German
                    # label is present. Recognition must follow SVG geometry.
                    page.evaluate("""(wave)=>{
                        const voice=document.getElementById('voice-start-control');
                        voice.setAttribute('aria-label','啟動語音');
                        voice.innerHTML=wave;
                    }""",WAVEFORM)
                    page.wait_for_timeout(3900)
                    assert_equal(page.evaluate("window.sentMessages.length"),0,
                        "Voice icon must be stable five seconds before it can unlock")
                    page.wait_for_function("window.sentMessages.length===1",timeout=17000)
                    assert_equal(page.evaluate("window.sentMessages"),
                        ["Icon-only Voice must unlock Plan A once"],
                        "Plan A fires once with icon-only Voice after post-reply hold")
                    assert_equal(page.evaluate("window.voiceClicks"),0,
                        "voice control is a ready witness, never clicked")
                    assert_equal(page.evaluate("window.staleStopClicks"),0,
                        "historical Stop remains untouched")
                    assert_equal(errors,[],"no uncaught browser errors")
                    evidence=os.environ.get("AIMINO_EVIDENCE_DIR")
                    if evidence:
                        rootOut=pathlib.Path(evidence)
                        rootOut.mkdir(parents=True,exist_ok=True)
                        page.screenshot(path=str(rootOut/"voice-glyph-locale-independent.png"))
                    print("VOICE_GLYPH_LANGUAGE_INDEPENDENT_PLAN_A_PASS",flush=True)
                finally:ctx.close()
        finally:server.shutdown()
        server.server_close()


if __name__=="__main__":
    run()
