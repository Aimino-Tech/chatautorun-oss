"""P0: two user-opened tabs of the same ChatGPT conversation must not double-send.

Isolated localhost TLS ChatGPT fixture and temporary Chromium profile.
No owner account is accessed. The initial queued message is synchronized
through the real MV3 background registry; only a genuine native mock Send
handler counts as sent.
"""
import http.server
import pathlib
import ssl
import subprocess
import tempfile
import threading
import time

from playwright.sync_api import sync_playwright
from browser_plan_a_voice_idle_e2e import Handler, setup_voice_and_stale_stop, add_queue as capture_queue
from browser_queue_e2e import HOST, PORT, launch, wait_v19_controller, assert_equal, assert_packaged_version

# Match the language-independent four-bar Voice glyph regression. The button
# deliberately has no data-composer-voice-start attribute or useful label.
WAVEFORM = """<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
<path d="M3 8h2v4H3z M7 4h2v12H7z M11 6h2v8h-2z M15 9h2v2h-2z"
 fill="currentColor"/>
</svg>"""


def expand_queue(page):
    page.locator('.tr-v19-head-count').wait_for(timeout=15000)
    if page.locator('.tr-v19-expand').get_attribute('aria-expanded')!='true':
        page.locator('.tr-v19-expand').click()

def add_queue(page,prompt):
    capture_queue(page,prompt)
    expand_queue(page)

def setup_icon_only_voice(page):
    setup_voice_and_stale_stop(page)
    page.evaluate("""(wave) => {
      const voice=document.getElementById('voice-start-control');
      voice.removeAttribute('data-composer-voice-start');
      voice.removeAttribute('aria-label');
      voice.textContent='';
      voice.innerHTML=wave;
      voice.style.background='#2563eb';
      voice.style.color='#fff';
      voice.style.borderRadius='999px';
      voice.style.width='40px';
      voice.style.height='40px';
      if (voice.hasAttribute('data-composer-voice-start')) {
        throw new Error('icon-only fixture unexpectedly retained readiness attribute');
      }
    }""", WAVEFORM)
    voice=page.locator('#voice-start-control')
    assert_equal(voice.get_attribute('data-composer-voice-start'), None,
        'icon-only Voice fixture has no readiness data attribute')
    assert_equal(voice.get_attribute('aria-label'), None,
        'icon-only Voice fixture has no language-dependent Voice label')
    assert_equal(voice.inner_text(), '',
        'icon-only Voice fixture has no text label')


def move_stale_stop_to_latest_assistant(page):
    page.evaluate("""() => {
      const stop=document.getElementById('historical-stop');
      const last=[...document.querySelectorAll('article[data-message-author-role="assistant"]')].at(-1);
      if(stop && last)last.appendChild(stop);
    }""")


def run():
    with tempfile.TemporaryDirectory(prefix="turnrelay-plan-a-twotabs-") as td:
        root=pathlib.Path(td)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
          "-keyout",str(root/"key.pem"),"-out",str(root/"cert.pem"),
          "-days","1","-subj","/CN=chatgpt.com"],
          check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(root/"cert.pem"),str(root/"key.pem"))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                ctx=launch(pw,str(root/"profile"))
                try:
                    a=ctx.pages[0] if ctx.pages else ctx.new_page()
                    a.goto(HOST,wait_until="domcontentloaded")
                    wait_v19_controller(a)
                    assert_packaged_version(ctx)
                    setup_icon_only_voice(a)
                    move_stale_stop_to_latest_assistant(a)
                    message="Only one tab may send this scheduled task"
                    next_message="Second follow-up waits for the first assistant reply"
                    add_queue(a,message)
                    add_queue(a,next_message)
                    # The queue in B is *not* added again: it comes from
                    # the background worker's durable shared chat registry.
                    b=ctx.new_page()
                    b.goto(HOST,wait_until="domcontentloaded")
                    wait_v19_controller(b)
                    setup_icon_only_voice(b)
                    move_stale_stop_to_latest_assistant(b)
                    expand_queue(b)
                    b.wait_for_function("""() => [...document.querySelectorAll('.tr-v19-row .tr-v19-preview')]
                       .some(x=>x.textContent==='Only one tab may send this scheduled task')""",timeout=18000)
                    print("PASS TWO_TABS_SHARE_ONE_DURABLE_QUEUE",flush=True)
                    a.bring_to_front()
                    end=time.monotonic()+40
                    counts=(0,0)
                    while time.monotonic()<end:
                        counts=(a.evaluate("window.sentMessages.length"),
                                b.evaluate("window.sentMessages.length"))
                        if sum(counts)>0:break
                        a.wait_for_timeout(400)
                    assert sum(counts)==1, ("expected one native send",counts)
                    a.wait_for_timeout(4500)
                    counts=(a.evaluate("window.sentMessages.length"),
                            b.evaluate("window.sentMessages.length"))
                    assert_equal(sum(counts),1,"no duplicate native send across open tabs")
                    assert_equal(next_message in queue_row_texts(a),True,
                                 "second follow-up remains queued behind the first reply barrier")
                    assert_equal(a.locator('#voice-start-control').get_attribute(
                        'data-composer-voice-start'),None,
                        'tab A uses icon-only Voice without readiness data attribute')
                    assert_equal(b.locator('#voice-start-control').get_attribute(
                        'data-composer-voice-start'),None,
                        'tab B uses icon-only Voice without readiness data attribute')
                    assert_equal(a.evaluate("window.voiceClicks"),0,"tab A did not click Voice")
                    assert_equal(b.evaluate("window.voiceClicks"),0,"tab B did not click Voice")
                    assert_equal(a.evaluate("window.staleStopClicks"),0,"tab A never clicked old Stop")
                    assert_equal(b.evaluate("window.staleStopClicks"),0,"tab B never clicked old Stop")
                    print("PASS PLAN_A_SAME_CHAT_TWO_TABS_EXACTLY_ONE_SEND",flush=True)
                    # A new assistant answer in the same route must release the
                    # durable barrier for the next queued item in either tab.
                    for page in (a,b):
                        page.evaluate("""({prompt}) => {
                          const users=[...document.querySelectorAll('article[data-message-author-role="user"]')];
                          if(!users.some(turn=>turn.textContent.includes(prompt))){
                            const user=document.createElement('article');
                            user.dataset.testid='conversation-turn-cross-tab-user';
                            user.dataset.messageAuthorRole='user';
                            const body=document.createElement('div');
                            body.dataset.messageAuthorRole='user';body.textContent=prompt;
                            user.appendChild(body);document.querySelector('#conversation').appendChild(user);
                          }
                          const assistant=document.createElement('article');
                          assistant.dataset.testid='conversation-turn-cross-tab-assistant';
                          assistant.dataset.messageAuthorRole='assistant';
                          const body=document.createElement('div');
                          body.dataset.messageAuthorRole='assistant';body.textContent='Fresh assistant reply for the queued follow-up';
                          assistant.appendChild(body);document.querySelector('#conversation').appendChild(assistant);
                          window.activateVoice?.();
                        }""",{"prompt":message})
                    a.wait_for_function("""() => {
                      const route=location.origin+location.pathname;
                      const key='cgptLongChatLoader.planAReplyBarrier.v1.'+encodeURIComponent(route);
                      return !localStorage.getItem(key);
                    }""",timeout=18000)
                    b.wait_for_function("""() => {
                      const route=location.origin+location.pathname;
                      const key='cgptLongChatLoader.planAReplyBarrier.v1.'+encodeURIComponent(route);
                      return !localStorage.getItem(key);
                    }""",timeout=18000)
                    print("PASS fresh assistant reply releases shared cross-tab barrier",flush=True)
                    try:
                        a.wait_for_function("""(next) => window.sentMessages.includes(next) ||
                          [...document.querySelectorAll('.tr-v19-row .tr-v19-preview')].every(el=>el.textContent!==next)""",
                          arg=next_message,timeout=25000)
                    except Exception:
                        raise AssertionError({"tabA":a.evaluate('window.sentMessages'),
                          "tabB":b.evaluate('window.sentMessages'),"queueA":queue_row_texts(a),
                          "queueB":queue_row_texts(b),"barrier":read_barrier(a)})
                    combined=a.evaluate('window.sentMessages')+b.evaluate('window.sentMessages')
                    assert_equal(combined.count(message),1,"first follow-up was sent exactly once")
                    assert_equal(combined.count(next_message),1,"second follow-up resumes exactly once after fresh reply")
                    # The second send arms a new barrier. Supply its reply, wait
                    # for reconciliation, then reload the inactive tab.
                    for page in (a,b):
                        page.evaluate("""({prompt}) => {
                          const users=[...document.querySelectorAll('article[data-message-author-role="user"]')];
                          if(!users.some(turn=>turn.textContent.includes(prompt))){
                            const user=document.createElement('article');
                            user.dataset.testid='conversation-turn-cross-tab-user-2';
                            user.dataset.messageAuthorRole='user';
                            const body=document.createElement('div');
                            body.dataset.messageAuthorRole='user';body.textContent=prompt;
                            user.appendChild(body);document.querySelector('#conversation').appendChild(user);
                          }
                          const assistant=document.createElement('article');
                          assistant.dataset.testid='conversation-turn-cross-tab-assistant-2';
                          assistant.dataset.messageAuthorRole='assistant';
                          const body=document.createElement('div');
                          body.dataset.messageAuthorRole='assistant';body.textContent='Second fresh assistant reply';
                          assistant.appendChild(body);document.querySelector('#conversation').appendChild(assistant);
                          window.activateVoice?.();
                        }""",{"prompt":next_message})
                    a.wait_for_function("""() => {
                      const route=location.origin+location.pathname;
                      return !localStorage.getItem('cgptLongChatLoader.planAReplyBarrier.v1.'+encodeURIComponent(route));
                    }""",timeout=18000)
                    b.wait_for_function("""() => {
                      const route=location.origin+location.pathname;
                      return !localStorage.getItem('cgptLongChatLoader.planAReplyBarrier.v1.'+encodeURIComponent(route));
                    }""",timeout=18000)
                    other=b if counts[0] else a
                    other.reload(wait_until="domcontentloaded")
                    wait_v19_controller(other)
                    other.wait_for_timeout(2200)
                    assert_equal(read_barrier(other)['value'],None,
                                 "inactive-tab reload does not restore a cleared reply barrier")
                    assert_equal(len(queue_row_texts(other)),0,
                                 "consumed queue remains empty after inactive-tab reload")
                    print("PLAN_A_TWO_TABS_BROWSER_E2E_PASS",flush=True)
                finally:ctx.close()
                run_unaccepted_send_and_tab_switch(pw,root)
                run_native_draft_preservation(pw,root)
        finally:server.shutdown();server.server_close()


def read_barrier(page):
    return page.evaluate("""() => {
      const route=location.origin+location.pathname;
      const key='cgptLongChatLoader.planAReplyBarrier.v1.'+encodeURIComponent(route);
      let value=null;
      try { value=JSON.parse(localStorage.getItem(key)||'null'); } catch {}
      return {route,key,value};
    }""")


def queue_row_texts(page):
    return page.locator('.tr-v19-row .tr-v19-preview').evaluate_all(
        '(els) => els.map(el => el.textContent)')


def run_unaccepted_send_and_tab_switch(pw, root):
    """An unaccepted click holds the next item across tab focus and reload."""
    ctx=launch(pw,str(root/'no-ack-profile'))
    try:
        a=ctx.pages[0] if ctx.pages else ctx.new_page()
        a.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(a)
        setup_icon_only_voice(a);move_stale_stop_to_latest_assistant(a)
        a.evaluate('window.__ignoreNativeSend=true')
        first='Attempted but unaccepted native send'
        second='Second follow-up must remain safely queued'
        add_queue(a,first);add_queue(a,second)

        b=ctx.new_page();b.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(b)
        setup_icon_only_voice(b);move_stale_stop_to_latest_assistant(b)
        b.evaluate('window.__ignoreNativeSend=true')
        expand_queue(b)
        b.wait_for_function("""() => [...document.querySelectorAll('.tr-v19-row .tr-v19-preview')]
          .some(el=>el.textContent==='Second follow-up must remain safely queued')""",timeout=18000)

        a.wait_for_function('window.__nativeSubmitAttempts===1',timeout=20000)
        assert_equal(a.evaluate('window.sentMessages.length'),0,
                     'ignored native Send creates no accepted user turn')
        barrier_a=read_barrier(a)
        assert_equal(bool(barrier_a['value']),True,
                     'unaccepted native click arms durable same-route reply barrier')
        assert_equal(barrier_a['value']['route'],barrier_a['route'],
                     'reply barrier is scoped to exact conversation route')

        b.bring_to_front()
        b.wait_for_timeout(11500)
        counts=(a.evaluate('window.__nativeSubmitAttempts'),
                b.evaluate('window.__nativeSubmitAttempts'))
        assert_equal(sum(counts),1,
                     'switching to second tab cannot bypass unaccepted-send barrier')
        assert_equal(a.evaluate('window.sentMessages.length')+
                     b.evaluate('window.sentMessages.length'),0,
                     'no fake delivery is recorded without provider user turn')
        barrier_b=read_barrier(b)
        assert_equal(barrier_b['value']['sentAt'],barrier_a['value']['sentAt'],
                     'both tabs observe the same durable route-scoped barrier')
        assert_equal(second in queue_row_texts(b),True,
                     'next follow-up remains queued while prior reply is unconfirmed')

        b.reload(wait_until='domcontentloaded');wait_v19_controller(b)
        expand_queue(b)
        b.wait_for_function("""() => [...document.querySelectorAll('.tr-v19-row .tr-v19-preview')]
          .some(el=>el.textContent==='Second follow-up must remain safely queued')""",timeout=18000)
        assert_equal(read_barrier(b)['value']['sentAt'],barrier_a['value']['sentAt'],
                     'inactive-tab reload preserves the same pending reply barrier')
        b.wait_for_timeout(2200)
        counts_after=(a.evaluate('window.__nativeSubmitAttempts'),
                      b.evaluate('window.__nativeSubmitAttempts'))
        assert_equal(sum(counts_after),1,
                     'reload does not automatically retry an unaccepted native click')
        assert_equal(second in queue_row_texts(b),True,
                     'remaining queue item survives inactive-tab reload')
        print('PLAN_A_UNACCEPTED_SEND_TAB_SWITCH_RELOAD_E2E_PASS',flush=True)
    finally:
        ctx.close()


def run_native_draft_preservation(pw, root):
    """Plan A must leave a human-authored composer draft untouched."""
    ctx=launch(pw,str(root/'draft-profile'))
    try:
        page=ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(HOST,wait_until='domcontentloaded');wait_v19_controller(page)
        setup_icon_only_voice(page);move_stale_stop_to_latest_assistant(page)
        prompt='Queued follow-up waits behind a human draft'
        draft='Human draft — do not replace or send this text'
        add_queue(page,prompt)
        editor=page.locator('#prompt-textarea')
        editor.fill(draft)
        page.wait_for_timeout(11500)
        assert_equal(editor.text_content(),draft,
                     'native composer draft remains byte-for-byte unchanged')
        assert_equal(page.evaluate('window.sentMessages.length'),0,
                     'queued Plan A does not send while a human draft exists')
        assert_equal(page.evaluate('window.__nativeSubmitAttempts'),0,
                     'native Send is never clicked over an unrelated human draft')
        assert_equal(prompt in queue_row_texts(page),True,
                     'queued follow-up remains visible while human draft is protected')
        print('PLAN_A_NATIVE_DRAFT_PRESERVATION_E2E_PASS',flush=True)
    finally:
        ctx.close()


if __name__=="__main__":
    run()
