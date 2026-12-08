"""Real Chromium E2E for interrupted streams and maximum chat length recovery.

No actual ChatGPT requests; local HTTPS fixture mapped to chatgpt.com.
Run: python3 tests/browser_recovery_e2e.py connection|direct|laggy|handoff|lateid|noqueue|draft|stuck|reloadclicked|unconfirmed|secondlimit|rolloverstress|quoted
"""
import json
import re
import sys
import ssl
import pathlib
import tempfile
import subprocess
import threading
import time
import http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import ROOT, FIXTURE, PORT, HOST, MAIN, EVIDENCE_DIR, launch, set_session, get_queue, wait_panel, wait_v19_controller, assert_equal, assert_packaged_version, configure_fixture_mode

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self,*_args):pass

def new_queue(prompt="Offene Aufgaben bearbeiten", repeats=2):
    now=int(time.time()*1000)
    return {"schemaVersion":2,"queues":{HOST:{
        "routeKey":HOST, "items":[{
            "id":"recovery-queue-001","prompt":prompt,"routeKey":HOST,
            "source":"repeat-ui","queuedAt":now-20000,
            "repeatRemaining":repeats,"repeatTotal":repeats
        }]
    }}}

def capture(page):
    return page.evaluate("""() => ({
      route:location.pathname, stopCount:window.nativeStopCount,
      newChat:window.__newChatClicks, actionClicks:window.__newChatActionClicks,
      sidebarClicks:window.__newChatSidebarClicks,
      nativeSubmitAttempts:window.__nativeSubmitAttempts,
      eventTimes:window.__navigationTimes,
      effort:window.__effortChanges, sent:window.sentMessages, events:window.testEvents,
      recovery:sessionStorage.getItem('cgptLongChatLoader.recovery.v1'),
      queues:sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2'),
      status:document.querySelector('#cgpt-lb-next-prompt-toast-v152')?.textContent
    })""")

def run(case):
    with tempfile.TemporaryDirectory(prefix="chatgpt-recovery-browser-") as work:
        base=pathlib.Path(work)
        cert=base/"cert.pem";key=base/"key.pem"
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
                        "-keyout",str(key),"-out",str(cert),"-days","1",
                        "-subj","/CN=chatgpt.com"],
                       check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(str(cert),str(key))
        server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(base/"profile"))
                try:
                    page=ctx.pages[0] if ctx.pages else ctx.new_page()
                    page.goto(HOST,wait_until="domcontentloaded")
                    wait_v19_controller(page)
                    errors=[]
                    page.on("pageerror",lambda err:errors.append(str(err)))
                    initial_session={MAIN:new_queue()}
                    if case in ("activechat","activechatunrelated","activechatmodechoice","independentqueue","independentlimit","independentroot"):
                        # Start the extension with a single *persisted* paused
                        # Plan-A queue, just like the real background service
                        # worker already knows before the stale handoff hangs.
                        now=int(time.time()*1000)
                        previous=HOST.rsplit("/c/",1)[0]+"/c/old-full-chat"
                        target=HOST.rsplit("/c/",1)[0]+"/" if case=="independentroot" else HOST if case in ("activechat","activechatmodechoice") else HOST.rsplit("/c/",1)[0]+"/c/another-chat"
                        active_queued=new_queue("Jetzt das nächste Review durchführen",repeats=1)
                        active_item=active_queued["queues"][HOST]["items"][0]
                        active_item["planAAntiFreezeDeadlineAt"]=now-60_000
                        active_item["planAAntiFreezeAttemptedAt"]=0
                        active_queued["queues"][HOST].update({
                          "modeConfigured":True,"planBEnabled":False,
                          "planAAntiFreezeEnabled":True,"planAAntiFreezeMinutes":30,
                          "pausedForHandoff":True
                        })
                        active_queued["queues"][previous]={
                          **active_queued["queues"][HOST],
                          "routeKey":previous,
                          "items":[{**active_item,"routeKey":previous}]
                        }
                        checkpoint={
                          "type":"max-length",
                          "phase":"handoff-clicked" if case=="activechatmodechoice" else "handoff-settling",
                          "oldRoute":previous,
                          "targetRoute":"" if case=="activechatmodechoice" else target,
                          "clickedAt":now-(25_000 if case=="activechatmodechoice" else 3*60*60_000),
                          "routeObservedAt":now-3*60*60_000,
                          "savedItems":[active_item],"context":"Assistant: Old full conversation",
                          "sourceTurnAnchors":[
                            {"role":"user","text":"Prior unique old-chat work item very long"},
                            {"role":"assistant","text":"Old assistant output from another exhausted chat very long"}
                          ],
                          "handoffIntro":"Bitte hier weitermachen. Old chat max length."
                        }
                        if case=="independentroot":
                            checkpoint.update(phase="handoff-confirm",introClickedAt=now-120000)
                        if case in ("independentqueue","independentlimit","independentroot"):
                            independent={**active_item,"id":"independent-live-item",
                              "prompt":"Independent current chat follow-up","routeKey":HOST,
                              "planAAntiFreezeDeadlineAt":now+(5000 if case in ("independentqueue","independentroot") else 180000)}
                            active_queued["queues"][HOST]={**active_queued["queues"][HOST],
                              "items":[independent],"pausedForHandoff":False}
                            active_queued["queues"][target]={**active_queued["queues"][previous],
                              "routeKey":target,"items":[{**active_item,"routeKey":target}]}
                        initial_session={MAIN:active_queued,
                          "cgptLongChatLoader.recovery.v1":checkpoint}
                    if case in ("independentqueue","independentlimit","independentroot"):
                        # The initial page already hydrated an empty registry. Seed
                        # the authoritative worker as well as the tab, as on a real
                        # pre-existing queued chat. Use a deadline after reload.
                        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker",timeout=7000)
                        worker.evaluate("""async ({route,state})=>{
                          const key='cgptLongChatLoader.backgroundQueues.v1';
                          const registry=(await chrome.storage.local.get(key))[key]||{routes:{}};
                          registry.routes[route]={state,revision:1,claims:{}};
                          await chrome.storage.local.set({[key]:registry});
                        }""",{"route":HOST,"state":active_queued["queues"][HOST]})
                    if case=="atomicshort":
                        initial_session[MAIN]["queues"][HOST].update(
                            modeConfigured=True,planBEnabled=False,planAAntiFreezeEnabled=True)
                    if case=="orphan":
                        initial_session[MAIN]["queues"][HOST].update(
                          modeConfigured=True,planBEnabled=False,pausedForHandoff=True)
                    if case=="dualsurface":
                        root=HOST.rsplit("/c/",1)[0]+"/"
                        state=initial_session[MAIN]["queues"][HOST]
                        state.update(modeConfigured=True,planBEnabled=False,planAAntiFreezeEnabled=True)
                        initial_session[MAIN]["queues"][root]={
                            **state,"routeKey":root,"pausedForHandoff":True,
                            "items":[{**state["items"][0],"id":"foreign-root-task",
                                      "prompt":"Unrelated task must not migrate","routeKey":root,
                                      "repeatRemaining":53,"repeatTotal":53}]}
                    if case in ("legacypendingrepeat","legacypendingonce"):
                        state=initial_session[MAIN]["queues"][HOST]
                        state.update(modeConfigured=True,planBEnabled=False,planAAntiFreezeEnabled=True,
                          planAAntiFreezeMinutes=1,planAWaitSeconds=5)
                        item=state["items"][0]
                        item.update(sendPendingAt=int(time.time()*1000)-120000,sendPendingRoute=HOST,
                          sendBaselineSignatures=["old-user"],repeatRemaining=2 if case=="legacypendingrepeat" else 1)
                    if case in ("streamretry","legacypendingrepeat","legacypendingonce","dualsurface","orphan","atomicshort","lateid"):
                        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker",timeout=7000)
                        worker.evaluate("""async ({route,state})=>{
                          const key='cgptLongChatLoader.backgroundQueues.v1';
                          const registry=(await chrome.storage.local.get(key))[key]||{routes:{}};
                          registry.routes[route]={state,revision:1,claims:{}};
                          await chrome.storage.local.set({[key]:registry});
                        }""",{"route":HOST,"state":initial_session[MAIN]["queues"][HOST]})
                    worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker",timeout=7000)
                    worker.evaluate("""async () => {
                      const key='cgptLongChatLoader.settings';
                      const settings=(await chrome.storage.local.get(key))[key]||{};
                      await chrome.storage.local.set({[key]:{...settings,languageMode:'de'}});
                    }""")
                    set_session(page,initial_session)
                    page.reload(wait_until="domcontentloaded")
                    wait_v19_controller(page)
                    # The fixture always has one setup reload; require a NEW
                    # document/timeOrigin to prove the handoff itself reloaded.
                    setup_time_origin=page.evaluate('performance.timeOrigin')
                    if case=="activechatmodechoice":
                        page.wait_for_function("""() => {
                          const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return r?.phase==='handoff-settling'
                            && r.targetRoute===location.origin+location.pathname
                            && q[location.origin+location.pathname]?.items?.length===1;
                        }""",timeout=8000)
                        page.bring_to_front()
                        try:worker.evaluate("async()=>{await chrome.action.openPopup()}")
                        except Exception:pass
                        popup=next((p for p in ctx.pages if p.url.startswith("chrome-extension://") and p.url.endswith("/popup.html")),None)
                        if popup is None:
                            try:popup=ctx.wait_for_event("page",timeout=3000)
                            except Exception:
                                popup=ctx.new_page();popup.goto("chrome-extension://"+worker.url.split("/")[2]+"/popup.html")
                                page.bring_to_front();popup.reload()
                        popup.wait_for_function("()=>!document.getElementById('v19Mode').disabled")
                        assert_equal(popup.locator("#v19Mode").input_value(),"reply","initial migration preserves source Plan A")
                        popup.locator("#v19Mode").select_option("interval")
                        popup.locator("#v19Unit").select_option("60")
                        popup.locator("#v19Duration").fill("30")
                        popup.locator("#v19Apply").click();popup.locator(".tr-local-confirm-accept").click()
                        popup.wait_for_function("()=>document.getElementById('v19Apply').hidden",timeout=7000)
                        popup.close();page.bring_to_front()
                        before_complete=get_queue(page)["queues"][HOST]
                        assert_equal(before_complete["pausedForHandoff"],True,"timing change does not release protected destination")
                        assert_equal(before_complete["planBEnabled"],True,"explicit timed mode saved while destination paused")
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"timing choice cannot submit during handoff")
                        assert_equal(get_queue(page)["queues"][previous]["planBEnabled"],False,"source timing stays unchanged")
                        page.wait_for_function("""() => {
                          const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return q[location.origin+location.pathname]?.planBEnabled===true;
                        }""",timeout=7000)
                        page.wait_for_timeout(1200)
                        page.evaluate("""() => {
                          const k='cgptLongChatLoader.recovery.v1';
                          const state=JSON.parse(sessionStorage.getItem(k));
                          state.clickedAt=Date.now()-3*60*60*1000;
                          sessionStorage.setItem(k,JSON.stringify(state));
                        }""")
                        page.reload(wait_until="domcontentloaded")
                        wait_v19_controller(page)
                    if case=="connection":
                        page.evaluate("showRecoveryNotice()")
                        page.wait_for_timeout(3000)
                        assert_equal(page.evaluate("window.nativeStopCount"),0,
                                     "transient connection notice never stops immediately")
                        assert_equal(page.evaluate("window.sentMessages.length"),0,
                                     "transient connection notice never sends")
                        # Real wall-clock wait: a recovery notice must persist for
                        # twenty seconds without assistant progress before Stop.
                        page.wait_for_function("window.nativeStopCount===1",timeout=32000)
                        page.wait_for_function("window.sentMessages.length===1",timeout=15000)
                        state=capture(page)
                        assert_equal(state["newChat"],0,"recovery doesn't open another chat")
                        assert_equal(state["sent"],["Offene Aufgaben bearbeiten"],
                                     "persistent connection interruption recovers via existing queue")
                        assert_equal(state["events"][:3],["stop","finished","sent"],
                                     "connection recovery follows Stop -> finish -> Send")
                        page.wait_for_timeout(2400)
                        assert_equal(page.evaluate("window.nativeStopCount"),1,"no repetitive Stop clicks")
                        assert_equal(page.evaluate("window.sentMessages.length"),1,"no repetitive sends")
                    elif case=="atomicshort":
                        dest=HOST.rsplit("/c/",1)[0]+"/c/generated-handoff-42"
                        worker.evaluate("""async route=>{
                          const k='cgptLongChatLoader.backgroundQueues.v1';
                          const registry=(await chrome.storage.local.get(k))[k]||{routes:{}};
                          registry.routes[route]={state:{routeKey:route,items:[]},revision:1,claims:{}};
                          await chrome.storage.local.set({[k]:registry});
                        }""",dest)
                        page.evaluate("""() => {
                          window.__nativeProviderDraft='Ursprünglicher Auftrag';
                          showMaxLengthNotice()
                        }""")
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=22000)
                        page.wait_for_function("""() => {
                          const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return r?.phase==='completed';
                        }""",timeout=20000)
                        outcome=capture(page)
                        assert_equal(outcome["nativeSubmitAttempts"],1,"short provider replay replaced with one proper intro")
                        assert "Offene Aufgaben bearbeiten" in outcome["sent"][0]
                        page.wait_for_timeout(2000)
                        authoritative=worker.evaluate("""async route=>{
                          const k='cgptLongChatLoader.backgroundQueues.v1';
                          return (await chrome.storage.local.get(k))[k].routes[route].state;
                        }""",dest)
                        assert_equal(authoritative["items"][0]["repeatRemaining"],2,
                          "prehydrated empty background target cannot erase remaining repeats")
                        assert_equal(authoritative["pausedForHandoff"],False,"background destination active")
                        q=json.loads(capture(page)["queues"])["queues"]
                        assert_equal(q[dest]["items"][0]["repeatRemaining"],2,"local queue agrees with worker")
                        print("ATOMIC_HANDOFF_SHORT_REPLAY_PASS",flush=True)
                    elif case=="orphan":
                        page.bring_to_front()
                        blocked=worker.evaluate("""async route=>{
                          const tab=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
                          return chrome.tabs.sendMessage(tab.id,{type:'tr-v19-timing-set',route,mode:'interval',seconds:1800});
                        }""",HOST)
                        assert_equal(blocked["ok"],False,"orphan source timing remains protected")
                        assert_equal(get_queue(page)["queues"][HOST]["planBEnabled"],False,"protected source mode unchanged")
                        page.evaluate("showMaxLengthNotice()")
                        resume=page.get_by_role("button",name=re.compile("^(Chatwechsel fortsetzen|Resume protected handoff)$"))
                        resume.wait_for(state="visible",timeout=8000)
                        assert_equal(page.evaluate("window.__newChatClicks"),0,"orphaned paused backup is not auto-replayed")
                        resume.click()
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=22000)
                        page.wait_for_function("""() => {
                          const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return r?.phase==='completed';
                        }""",timeout=18000)
                        outcome=capture(page)
                        assert_equal(outcome["nativeSubmitAttempts"],1,"one explicitly resumed native handoff send")
                        q=json.loads(outcome["queues"])["queues"]
                        assert_equal(q[page.url]["items"][0]["repeatRemaining"],2,"orphan queue count preserved")
                        assert_equal(q[page.url]["pausedForHandoff"],False,"orphan destination resumed")
                        print("ORPHAN_HANDOFF_RECOVERY_PASS",flush=True)
                    elif case=="dualsurface":
                        summary="ChatGPT-generated continuation summary: Continue the outstanding source tasks in the next chat. Keep all existing work and only process the source queue."
                        page.evaluate("""(text)=>{window.__newChatDualSurface=true;
                          window.__nativeProviderDraft=text;showMaxLengthNotice()}""",summary)
                        page.wait_for_function("window.testEvents.includes('dual-surface-hydrated')",timeout=7000)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=20000)
                        page.wait_for_function("""() => {
                          const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return r?.phase==='completed';
                        }""",timeout=18000)
                        outcome=capture(page)
                        assert_equal(outcome["sent"],[summary],"only the foreground provider summary is sent")
                        assert_equal(outcome["nativeSubmitAttempts"],1,"exactly one native Send in dual-surface rollover")
                        assert_equal(outcome["newChat"],1,"exactly one New Chat action")
                        q=json.loads(outcome["queues"])["queues"]
                        assert_equal([i["id"] for i in q[page.url]["items"]],["recovery-queue-001"],
                          "only source queue migrated to permanent destination")
                        assert_equal(q[page.url]["items"][0]["repeatRemaining"],2,"source repetitions preserved")
                        assert_equal(q[page.url]["pausedForHandoff"],False,"destination resumed")
                        backup=page.evaluate("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.handoffRootBackups.v1'))")
                        foreign=backup[0]["queue"]["items"][0]
                        assert_equal(foreign["id"],"foreign-root-task","unrelated root item identity preserved")
                        assert_equal(foreign["prompt"],"Unrelated task must not migrate","unrelated root prompt preserved")
                        # Legacy 53-repeat input is migrated to the founder-approved cap of 50.
                        # The source repeat budget is independently checked above; no foreign send.
                        assert_equal(foreign["repeatRemaining"],50,"legacy root repetitions capped, not sent")
                        assert_equal(foreign["repeatTotal"],50,"legacy root total capped")
                        assert_equal(backup[0]["queue"]["pausedForHandoff"],True,"unrelated root backup remains paused")
                        assert_equal(q[HOST]["pausedForHandoff"],True,"source remains protected")
                        print("DUAL_SURFACE_ROOT_ISOLATION_PASS",flush=True)
                    elif case in ("direct","effortrolloverresume","effortrollovermissing","effortrolloverdisabled"):
                        if case.startswith("effortrollover"):
                            assert_packaged_version(ctx)
                            if case=="effortrolloverdisabled":
                                configure_fixture_mode(ctx,page,"boost")
                            page.evaluate("""scenario=>{
                              document.addEventListener('click',e=>{
                                if(!e.target.closest('#terminal-new-chat-action'))return;
                                const picker=document.getElementById('reasoning-model');
                                if(scenario==='effortrollovermissing'){
                                  picker.remove();document.querySelector('#effort-menu').remove();
                                }else if(scenario==='effortrolloverdisabled'){
                                  picker.disabled=true;document.querySelector('#effort-menu').remove();
                                }else{
                                  picker.setAttribute('data-selected-reasoning-effort','instant');
                                  picker.textContent='Instant';
                                  document.querySelector('[data-effort=high]').remove();
                                }
                              },true);
                            }""",case)
                        page.evaluate("showMaxLengthNotice()")
                        # The extension may click the terminal action within
                        # the next tick; screenshots are collected separately
                        # so they cannot race a functional recovery test.
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        assert_equal(page.evaluate("window.__effortChanges"),[],
                                     "no thinking-effort switch before New Chat")
                        assert_equal(page.evaluate("window.__newChatSidebarClicks"),0,
                                     "the terminal banner action wins over sidebar New Chat")
                        page.wait_for_function("window.sentMessages.length===1",timeout=18000)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=7000)
                        page.wait_for_function("""() => {
                          const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return queues[location.origin+'/c/generated-handoff-42']?.pausedForHandoff===false;
                        }""",timeout=9000)
                        outcome=capture(page)
                        assert_equal(outcome["newChat"],1,"single direct New Chat click")
                        assert_equal(page.evaluate('performance.timeOrigin'),setup_time_origin,
                          'confirmed live destination keeps the same document (no reload)')
                        assert_equal(outcome["nativeSubmitAttempts"],1,"intro attempted exactly once")
                        assert_equal(len(outcome["sent"]),1,"intro appears exactly once")
                        assert any(x in outcome["sent"][0] for x in ("Bitte hier weitermachen","Please continue the work from the previous ChatGPT conversation"))
                        assert_equal(page.evaluate("window.__effortChanges"),[],"no effort menu activity at all")
                        queues=json.loads(outcome["queues"])["queues"]
                        assert_equal(queues[HOST]["pausedForHandoff"],True,"old queue backed up")
                        assert_equal(queues[page.url.rsplit('/c/',1)[0]+'/c/generated-handoff-42']["items"][0]["repeatRemaining"],2,
                                     "remaining repeated messages carried over")
                        if case.startswith("effortrollover"):
                            modes=worker.evaluate("""async route=>{
                              const r=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route];
                              return {goal:r?.workflow?.status||null,boost:r?.boost?.enabled||false}
                            }""",page.url)
                            assert_equal(modes["goal"],None,"no Goal created by rollover")
                            assert_equal(modes["boost"],case=="effortrolloverdisabled","Boost state preserved independently")
                            if case=="effortrolloverresume":
                                assert_equal(page.locator('#reasoning-model').get_attribute('data-selected-reasoning-effort'),'instant','provider effort unchanged')
                            elif case=="effortrollovermissing":
                                assert_equal(page.locator('#reasoning-model').count(),0,'no reasoning picker')
                            else:
                                assert page.locator('#reasoning-model').is_disabled()
                            assert_equal(page.evaluate("window.testEvents.filter(x=>x==='effort-menu-open')"),[],"no effort menu probe")
                            page.evaluate("""()=>{
                              const v=document.createElement('button');v.type='button';
                              v.dataset.testid='voice-mode-button';v.setAttribute('aria-label','Start voice mode');
                              v.textContent='Voice';document.querySelector('#native-form').append(v);
                            }""")
                            if case=="effortrolloverresume":
                                page.wait_for_timeout(10500)
                                assert_equal(page.evaluate("window.sentMessages.length"),1,"no repeat before fresh handoff answer")
                            def append_reply(n):
                                page.evaluate("""n=>{
                                  const a=document.createElement('article');
                                  a.dataset.testid='conversation-turn-handoff-reply-'+n;
                                  a.dataset.messageAuthorRole='assistant';
                                  a.textContent='Handoff response '+n+' finished. Remaining work is ready.';
                                  document.querySelector('#conversation').append(a);
                                }""",n)
                            append_reply(1)
                            try:
                                page.wait_for_function("window.sentMessages.length===2",timeout=30000)
                            except Exception:
                                print("POST_HANDOFF_STALL",capture(page),flush=True);raise
                            assert_equal(page.evaluate("window.sentMessages[1]"),"Offene Aufgaben bearbeiten","queue actually resumes after intro reply")
                            assert_equal(page.evaluate("window.__nativeSubmitAttempts"),2,"one intro and one repeat")
                            if case=="effortrolloverresume":
                                def remaining():
                                    return worker.evaluate("""async route=>{
                                      const data=(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1'];
                                      return data?.routes?.[route]?.state?.items?.[0]?.repeatRemaining||0;
                                    }""",page.url)
                                for _ in range(50):
                                    if remaining()==1:break
                                    page.wait_for_timeout(100)
                                assert_equal(remaining(),1,"first repeat decremented exactly once")
                                append_reply(2)
                                page.wait_for_function("window.sentMessages.length===3",timeout=30000)
                                assert_equal(page.evaluate("window.sentMessages.slice(1)"),["Offene Aufgaben bearbeiten"]*2,"both original repeats sent in order")
                                for _ in range(50):
                                    if remaining()==0:break
                                    page.wait_for_timeout(100)
                                assert_equal(remaining(),0,"repeat budget exhausted")
                                page.wait_for_timeout(2000)
                                assert_equal(page.evaluate("window.__nativeSubmitAttempts"),3,"no duplicate after exhaustion")
                    elif case in ("nativeprefill","nativeprefillloops"):
                        # Real ChatGPT pre-populates the new-chat composer with
                        # its own continuation summary after Start new chat.
                        # Previous release refused all non-extension drafts and
                        # never clicked Send. Exercise it twice/three times.
                        summary=("ChatGPT-generated continuation summary: The previous "
                          "conversation reached maximum length. The ongoing work is "
                          "to finish the outstanding planned tasks and retain the "
                          "earlier evaluation conclusions. Do not repeat finished "
                          "tasks. The full context and uncompleted requirements "
                          "are already summarized here by the provider. Please "
                          "continue the work in this new chat from this summary.")
                        page.evaluate("""(text)=>{
                            sessionStorage.setItem('__fixtureNativeProviderDraft',text);
                            window.__nativeProviderDraft=text;
                        }""",summary)
                        loops=3 if case=="nativeprefillloops" else 1
                        for i in range(loops):
                            page.evaluate("showMaxLengthNotice()")
                            page.wait_for_function('(n)=>window.__newChatActionClicks===n',arg=i+1,timeout=7000)
                            page.wait_for_function('(n)=>window.__nativeSubmitAttempts===n',arg=i+1,timeout=24000)
                            page.wait_for_function('(n)=>location.pathname==="/c/generated-handoff-"+(42+n)',
                              arg=i,timeout=12500)
                            page.wait_for_function("""() => {
                               const x=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                               return x?.phase==='completed';
                            }""",timeout=18000)
                            result=capture(page)
                            # Current rollover preserves the document. The fixture
                            # keeps its send ledger cumulative; check both the ledger
                            # and the current conversation's actual user turn.
                            assert_equal(result["sent"],[summary]*(i+1),
                              "cumulative ledger contains exactly one summary per rollover")
                            assert_equal(page.evaluate("""()=>[...document.querySelectorAll('#conversation > [data-message-author-role=user]')].map(e=>e.innerText)"""),[summary],
                              "current conversation contains one exact provider summary")
                            assert_equal(result["nativeSubmitAttempts"],i+1,"exactly one click per rollover")
                            assert_equal(result["newChat"],i+1,"one provider new-chat action per rollover")
                            queues=json.loads(result["queues"])["queues"]
                            assert_equal(queues[page.url]["pausedForHandoff"],False,
                              "new chat queue resumed after confirmed provider summary")
                            assert_equal(queues[page.url]["items"][0]["repeatRemaining"],2,
                              "repeated messages survive each new chat")
                            assert_equal(queues[HOST]["pausedForHandoff"],True,
                              "original chat queue remains protected")
                            page.wait_for_timeout(400)
                        print("PROVIDER_PREFILL_ROLLOVER_PASS",loops,flush=True)
                    elif case=="nativehuman":
                        # A human can type/paste in the destination composer
                        # before the handoff sends. That draft must remain
                        # protected even if it looks like a long summary.
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=5000)
                        page.wait_for_function("location.pathname==='/'",timeout=6000)
                        page.wait_for_function("!document.getElementById('max-length-status')",timeout=6000)
                        human=("I am typing a new personal request in the destination "
                          "chat. It may look like a long continuation summary but "
                          "it belongs to the human and must never be sent or "
                          "overwritten by a recovery script.")
                        page.locator("#prompt-textarea").fill(human)
                        page.wait_for_timeout(10500)
                        state=capture(page)
                        assert_equal(page.locator("#prompt-textarea").inner_text(),human,
                          "human draft must remain unmodified")
                        assert_equal(state["nativeSubmitAttempts"],0,
                          "human-edited destination draft blocks automatic send")
                        assert_equal(state["sent"],[],"no provider send")
                        assert_equal(json.loads(state["recovery"])["phase"],"handoff-settling",
                          "queue held at safe pre-send stage")
                        print("NATIVE_HUMAN_DRAFT_PROTECTED_PASS",flush=True)
                    elif case=="nativeprefillnosend":
                        # Provider-generated summary is staged while Chrome
                        # still exposes only a Voice-start button. Guarded
                        # native form submit must send the prefilled text,
                        # never press Voice or overwrite it.
                        summary=("ChatGPT-generated continuation summary: Please "
                          "continue the outstanding work from the previous "
                          "very long conversation. These are the pending "
                          "tasks and their requirements, already prepared "
                          "by the original ChatGPT New Chat action. Keep "
                          "the existing queue and proceed from this context.")
                        page.evaluate("""(text)=>{
                          sessionStorage.setItem('__fixtureNativeProviderDraft',text);
                          window.__nativeProviderDraft=text;
                          const send=document.querySelector('#send-button');
                          send.style.display='none';
                          const voice=document.createElement('button');
                          voice.type='button';voice.dataset.composerVoiceStart='true';
                          voice.setAttribute('aria-label','Sprachchat starten');
                          voice.textContent='Sprachchat starten';
                          voice.addEventListener('click',()=>{window.__voiceClicks=(window.__voiceClicks||0)+1});
                          document.getElementById('native-form').appendChild(voice);
                          showMaxLengthNotice();
                        }""",summary)
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=6000)
                        page.wait_for_function("window.__nativeSubmitAttempts===1",timeout=24000)
                        page.wait_for_function("""() => {
                          const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return state?.phase==='completed' &&
                            location.pathname==='/c/generated-handoff-42';
                        }""",timeout=17000)
                        result=capture(page)
                        assert_equal(result["sent"],[summary],
                          "native prefill can be sent without a visible Send button")
                        assert_equal(result["nativeSubmitAttempts"],1,
                          "fallback form submitted exactly once")
                        assert_equal(page.evaluate("window.__voiceClicks||0"),0,
                          "Voice is never clicked")
                        print("NATIVE_PREFILL_NO_SEND_BUTTON_PASS",flush=True)
                    elif case=="nativeprefillignored":
                        # Provider prefill accepted by the extension but the
                        # native Send handler ignores the click. Never duplicate.
                        summary=("ChatGPT-generated continuation summary: all the "
                          "important context, old chat history and unfinished "
                          "work is already carried into this new composer by "
                          "the provider. The next task should continue in "
                          "this brand new chat without losing the saved queue.")
                        page.evaluate("""(text)=>{
                          sessionStorage.setItem('__fixtureNativeProviderDraft',text);
                          window.__nativeProviderDraft=text;
                          window.__ignoreNativeSend=true;
                          showMaxLengthNotice();
                        }""",summary)
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=5000)
                        page.wait_for_function("window.__nativeSubmitAttempts===1",timeout=24000)
                        page.wait_for_timeout(5300)
                        result=capture(page)
                        assert_equal(result["nativeSubmitAttempts"],1,
                          "ignored click cannot be blindly repeated")
                        assert_equal(result["sent"],[],"native handler did not accept message")
                        assert_equal(page.evaluate('performance.timeOrigin'),setup_time_origin,
                          "unconfirmed provider prefill causes no forced reload")
                        assert_equal(json.loads(result["recovery"])["phase"],"handoff-confirm",
                          "state remains awaiting actual receipt, never re-prepares draft")
                        print("NATIVE_PREFILL_IGNORED_SEND_SAFE_PASS",flush=True)
                    elif case=="voicehandoff":
                        # Native Chrome can show Voice even after text is staged;
                        # a genuine submit form must be used, never Voice.
                        page.evaluate("""() => {
                          window.__voiceClicks=0;
                          const form=document.querySelector('#native-form');
                          const send=document.querySelector('#send-button');
                          send.style.display='none';
                          const voice=document.createElement('button');
                          voice.type='button';voice.dataset.composerVoiceStart='true';
                          voice.setAttribute('aria-label','Sprachchat starten');
                          voice.textContent='Sprachchat starten';
                          voice.addEventListener('click',()=>{
                            window.__voiceClicks++;
                            sessionStorage.setItem('__fixtureVoiceClicks',String(window.__voiceClicks));
                          });
                          form.appendChild(voice);
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function('window.__newChatActionClicks===1',timeout=5000)
                        page.wait_for_function('window.__nativeSubmitAttempts===1',timeout=25000)
                        page.wait_for_function("""() => {
                          const x=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return x?.phase==='completed' && location.pathname.startsWith('/c/generated-handoff-');
                        }""",timeout=13000)
                        assert_equal(page.evaluate('sessionStorage.getItem("__fixtureVoiceClicks")'),None,
                          'never click the visible Voice-start control')
                        assert_equal(page.evaluate('window.__nativeSubmitAttempts'),1,
                          'native form submits intro exactly once while Send button absent')
                        assert_equal(page.evaluate('window.sentMessages.length'),1,
                          'confirmed live intro appears without a duplicate')
                        queues=json.loads(capture(page)['queues'])['queues']
                        assert_equal(queues[HOST]['pausedForHandoff'],True,'original queue remains protected')
                        assert_equal(queues[page.url]['pausedForHandoff'],False,'new queue resumes without reload')
                        if EVIDENCE_DIR:
                            EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
                            page.screenshot(path=str(EVIDENCE_DIR/'handoff-voice-submit-after-reload.png'),full_page=True)
                    elif case=="localizedsend":
                        page.evaluate("""() => {
                          const send=document.querySelector('#send-button');
                          send.removeAttribute('data-testid');send.removeAttribute('id');
                          send.setAttribute('aria-label','Senden');
                          send.setAttribute('type','submit');
                          send.setAttribute('class','cursor-interaction bg-composer-primary');
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function('window.__nativeSubmitAttempts===1',timeout=25000)
                        page.wait_for_function("""() => {
                          const x=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return x?.phase==='completed';
                        }""",timeout=13000)
                        assert_equal(page.evaluate('window.sentMessages.length'),1,
                          'German aria-label Senden submits one intro')
                    elif case=="laggy":
                        page.evaluate("""() => {
                          window.__newChatDelayMs=14000;
                          window.__newChatHydrationDelayMs=5500;
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_timeout(11800)
                        state=capture(page)
                        assert_equal(state["route"],"/c/test-queue",
                                     "slow native click stays on old route until navigation")
                        assert_equal(state["nativeSubmitAttempts"],0,
                                     "no handoff is attempted before navigation")
                        assert_equal(state["actionClicks"],1,"lag does not trigger a second click")
                        page.wait_for_function("location.pathname==='/'",timeout=6000)
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,
                                     "URL changed but old chat UI is not yet hydrated")
                        assert_equal(page.locator("#max-length-status").count(),1,
                                     "old error banner still present during lag")
                        page.wait_for_function("window.testEvents.includes('new-chat-hydrated')",timeout=10000)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=12000)
                        page.wait_for_function("window.sentMessages.length===1",timeout=7000)
                        page.wait_for_function("""() => {
                          const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return queues[location.origin+'/c/generated-handoff-42']?.pausedForHandoff===false;
                        }""",timeout=8000)
                        endstate=capture(page)
                        assert_equal(endstate["newChat"],1,"long navigation clicked only once")
                        assert_equal(endstate["nativeSubmitAttempts"],1,"intro submitted only after hydration")
                        assert endstate["eventTimes"]["introAttempt"]-endstate["eventTimes"]["hydrated"] >= 2800,                           "intro must wait for >=3s of stable destination UI: " + str(endstate["eventTimes"])
                        assert endstate["eventTimes"]["hydrated"]>endstate["eventTimes"]["urlChanged"]>=endstate["eventTimes"]["clicked"],                           "slow route change and slow hydration must precede intro"
                        assert_equal(endstate["effort"],[],"no effort workaround in laggy case")
                        assert_equal(json.loads(endstate["queues"])["queues"][HOST]["pausedForHandoff"],True,
                                     "slow navigation preserves original backup")
                    elif case in ("legacypendingrepeat","legacypendingonce"):
                        from browser_plan_a_voice_idle_e2e import setup_voice_and_stale_stop
                        setup_voice_and_stale_stop(page)
                        if case=="legacypendingrepeat":
                            page.wait_for_function("window.__nativeSubmitAttempts===1",timeout=18000)
                            page.wait_for_function("""() => {
                              const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                              return q[location.origin+location.pathname]?.items[0]?.repeatRemaining===1
                                && !q[location.origin+location.pathname]?.items[0]?.sendPendingAt;
                            }""",timeout=8000)
                            assert_equal(page.evaluate("window.sentMessages"),["Offene Aufgaben bearbeiten"],"one new repeat, no false old ACK")
                            assert_equal(page.evaluate("window.staleStopClicks"),0,"no interruption of stale Stop")
                        else:
                            page.wait_for_timeout(9000)
                            assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"one-shot ambiguous prompt stays protected")
                        print("LEGACY_PENDING_RECOVERY_PASS",case,flush=True)
                    elif case=="streamretry":
                        page.evaluate("""() => {
                          document.getElementById('generation')?.remove();
                          document.getElementById('stop')?.remove();
                          document.getElementById('assistant-output')?.closest('article')?.remove();
                          window.__streamRetries=0;
                          const alert=document.createElement('div');
                          alert.setAttribute('role','alert');
                          alert.textContent='Fehler im Nachrichtenstream';
                          const retry=document.createElement('button');
                          retry.textContent='Erneut versuchen';
                          retry.onclick=()=>{window.__streamRetries++};
                          alert.append(retry);
                          document.getElementById('conversation').append(alert);
                        }""")
                        page.wait_for_function("window.__streamRetries===1",timeout=10000)
                        page.wait_for_timeout(4200)
                        assert_equal(page.evaluate("window.__streamRetries"),1,"one native Retry even when error persists")
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,"never skip failed response with a queued Send")
                        q=json.loads(capture(page)['queues'])['queues'][HOST]
                        assert_equal(q['items'][0]['repeatRemaining'],2,"Retry never decrements queue")
                        print("STREAM_RETRY_ONCE_PASS",flush=True)
                    elif case=="independentlimit":
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=7000)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=24000)
                        page.wait_for_function("""() => {
                          const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          const q=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return r?.phase==='completed' && q[location.origin+location.pathname]?.pausedForHandoff===false;
                        }""",timeout=15000)
                        outcome=capture(page)
                        queues=json.loads(outcome['queues'])['queues']
                        assert_equal(outcome['newChat'],1,'one rollover for independently exhausted chat')
                        assert_equal(outcome['nativeSubmitAttempts'],1,'one handoff intro')
                        assert_equal(queues[HOST]['pausedForHandoff'],True,'new exhausted source backup remains paused')
                        assert_equal(queues[previous]['pausedForHandoff'],True,'earlier source backup remains paused')
                        assert_equal(queues[target]['pausedForHandoff'],True,'earlier destination backup remains paused')
                        assert_equal([x['id'] for x in queues[page.url]['items']],['independent-live-item'],'only current queue transferred')
                        archived=page.evaluate("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recoveryArchive.v1')||'[]')")
                        assert_equal(archived[-1]['oldRoute'],previous,'previous checkpoint retained')
                        print('INDEPENDENT_FULL_CHAT_ROLLOVER_PASS',flush=True)
                    elif case in ("activechat", "activechatunrelated", "activechatmodechoice", "independentqueue", "independentroot"):
                        # Production regression: user has worked in the NEW
                        # /c/<id> for hours, but recovery still claims old DOM
                        # and Anti-Freeze shows "due" without ever submitting.
                        # A truly active target with user+assistant turns must
                        # complete the stale handoff and execute the one due
                        # authorized queue entry. Never re-send the intro.
                        if case in ("independentqueue","independentroot"):
                            page.wait_for_function("window.__nativeSubmitAttempts===1",timeout=18000)
                            page.wait_for_timeout(1800)
                            outcome=capture(page)
                            assert_equal(outcome["sent"],["Independent current chat follow-up"],
                              "independent chat sends exactly its own queued instruction")
                            queues=json.loads(outcome["queues"])["queues"]
                            assert_equal(queues[previous]["pausedForHandoff"],True,"source backup stays paused")
                            assert_equal(queues[target]["pausedForHandoff"],True,"destination backup stays paused")
                            assert_equal(json.loads(outcome["recovery"])["targetRoute"],target,
                              "stale handoff checkpoint remains intact")
                            assert_equal(outcome["newChat"],0,"no spurious rollover")
                            if case=="independentroot":
                                assert_equal(queues[previous]["items"][0]["id"],active_item["id"],"old source item retained")
                                assert_equal(queues[target]["items"][0]["id"],active_item["id"],"provisional root item retained")
                                assert_equal(page.evaluate("performance.timeOrigin"),setup_time_origin,"independent queue resumes without reload")
                                assert_equal(json.loads(outcome["recovery"])["phase"],"handoff-confirm","unconfirmed original handoff stays protected")
                                print("INDEPENDENT_ROOT_HANDOFF_NOT_BLOCKED_PASS",flush=True)
                            print("INDEPENDENT_QUEUE_NOT_BLOCKED_PASS",flush=True)
                        elif case=="activechatunrelated":
                            page.wait_for_timeout(6000)
                            outcome=capture(page)
                            assert_equal(json.loads(outcome["recovery"])["phase"],
                              "handoff-settling","unrelated chat never adopted")
                            assert_equal(outcome["nativeSubmitAttempts"],0,
                              "unrelated chat never receives queued message")
                            unrelated=json.loads(outcome["queues"])["queues"].get(HOST)
                            assert unrelated is None or unrelated.get("pausedForHandoff"),(
                              "unrelated destination must have no active migrated queue",unrelated)
                            print("PASS unrelated chat receives no active migrated queue",flush=True)
                            print("UNRELATED_CHAT_HANDOFF_PROTECTED_PASS",flush=True)
                        elif case=="activechatmodechoice":
                            page.wait_for_function("""() => {
                              const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                              return r?.phase==='completed' && r.completedBy==='active-destination';
                            }""",timeout=10000)
                            page.wait_for_timeout(4200)
                            outcome=capture(page)
                            queues=json.loads(outcome["queues"])["queues"]
                            assert_equal(queues[HOST]["planBEnabled"],True,
                              "user-selected timed mode beats original Plan A")
                            assert_equal(queues[HOST]["pausedForHandoff"],False,
                              "handoff completed without overriding user setting")
                            assert_equal(outcome["nativeSubmitAttempts"],0,
                              "no forced Plan-A send after choosing timed mode")
                            assert_equal(queues[previous]["pausedForHandoff"],True,
                              "old route remains paused")
                            print("ACTIVE_CHAT_DESTINATION_MODE_PRESERVED_PASS",flush=True)
                        else:
                            page.wait_for_function("""() => {
                              const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                              return r?.phase==='completed' && r.completedBy==='active-destination';
                            }""",timeout=10000)
                            page.wait_for_function("window.__nativeSubmitAttempts===1",
                              timeout=16000)
                            outcome=capture(page)
                            state=json.loads(outcome["recovery"])
                            queues=json.loads(outcome["queues"])["queues"]
                            assert_equal(outcome["newChat"],0,
                              "already-active new chat: no duplicate native New Chat")
                            assert_equal(outcome["nativeSubmitAttempts"],1,
                              "due Anti-Freeze executes exactly one real native send")
                            assert_equal(len(outcome["sent"]),1,
                              "one due message delivered to existing chat")
                            assert_equal(outcome["sent"][0],"Jetzt das nächste Review durchführen",
                              "due queue message sent instead of unnecessary handoff intro")
                            assert_equal(queues[previous]["pausedForHandoff"],True,
                              "old chat remains protected")
                            assert_equal(queues[HOST]["pausedForHandoff"],False,
                              "active destination queue no longer stuck paused")
                            assert_equal(outcome["stopCount"],1,
                              "due Anti-Freeze stops previous active reply first")
                            print("ACTIVE_CHAT_HANDOFF_ANTI_FREEZE_SEND_PASS",flush=True)
                    elif case in ("staleold", "stalehuman"):
                        # Regression from live v1.8.42: navigation to the
                        # blank new-chat URL can leave the OLD React transcript
                        # mounted forever. Wait, verify source identity, perform
                        # exactly one reload and resume the preserved queue.
                        page.evaluate("""() => {
                          window.__newChatStuckHydration=true;
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function("window.testEvents.includes('new-chat-hydration-stuck') && location.pathname==='/'",
                          timeout=8000)
                        page.wait_for_timeout(4600)
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,
                          "old source transcript never receives intro")
                        if case=="stalehuman":
                            # A human edits the destination composer before
                            # auto reload. Preserve that user draft instead.
                            human="Human-owned destination draft: do not erase this."
                            page.locator("#prompt-textarea").fill(human)
                            page.wait_for_timeout(8000)
                            assert_equal(page.evaluate("performance.timeOrigin"),
                              setup_time_origin,"new destination human draft blocks reload")
                            assert_equal(page.evaluate("window.__nativeSubmitAttempts"),0,
                              "human draft never auto-submitted")
                            assert_equal(page.locator("#prompt-textarea").inner_text(),human,
                              "destination human text preserved")
                            print("STALE_NEW_CHAT_HUMAN_DRAFT_PROTECTED_PASS",flush=True)
                        else:
                            page.wait_for_function('(before)=>performance.timeOrigin>before',
                              arg=setup_time_origin, timeout=15000)
                            page.wait_for_function("location.pathname==='/c/generated-handoff-42'",
                              timeout=16000)
                            page.wait_for_function("""() => {
                              const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                              return state?.phase==='completed';
                            }""", timeout=12000)
                            outcome=capture(page)
                            state=json.loads(outcome["recovery"])
                            assert state.get("staleUiReloadIssuedAt"), "reload checkpoint missing"
                            assert_equal(outcome["nativeSubmitAttempts"],1,
                              "one intro submitted after repairing stale source DOM")
                            assert_equal(outcome["newChat"],1,"native new chat clicked once")
                            assert_equal(len(outcome["sent"]),1,"one intro persisted after reload")
                            assert any(x in outcome["sent"][0] for x in ("Bitte hier weitermachen","Please continue the work from the previous ChatGPT conversation"))
                            assert_equal(json.loads(outcome["queues"])["queues"][page.url]["pausedForHandoff"],
                              False, "destination queue resumed only after intro confirmation")
                            print("STALE_NEW_CHAT_RELOAD_RECOVERY_PASS",flush=True)
                    elif case=="lateid":
                        dest=HOST.rsplit("/c/",1)[0]+"/c/generated-handoff-42"
                        worker.evaluate("""async route=>{
                          const k='cgptLongChatLoader.backgroundQueues.v1';
                          const registry=(await chrome.storage.local.get(k))[k]||{routes:{}};
                          registry.routes[route]={state:{routeKey:route,items:[]},revision:1,claims:{}};
                          await chrome.storage.local.set({[k]:registry});
                        }""",dest)
                        page.evaluate("""() => {
                          window.__newChatGeneratedDelayMs=9000;
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_function("window.sentMessages.length===1",timeout=16000)
                        page.wait_for_function("""() => {
                          const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          return location.pathname==='/' && state?.phase==='handoff-confirm'
                            && queues[location.origin+'/']?.pausedForHandoff===true;
                        }""",timeout=9000)
                        mid=capture(page)
                        assert_equal(mid["route"],"/","intro may be accepted on temporary root route")
                        assert_equal(mid["nativeSubmitAttempts"],1,"single intro attempted on root")
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=13000)
                        page.wait_for_function("""() => {
                          const queues=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}').queues||{};
                          const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return state?.phase==='completed'
                            && queues[location.origin+'/c/generated-handoff-42']?.pausedForHandoff===false;
                        }""",timeout=22000)
                        ending=capture(page)
                        queues=json.loads(ending["queues"])["queues"]
                        assert_equal(queues[HOST]["pausedForHandoff"],True,
                                     "original source chat still paused")
                        assert_equal(queues[page.url]["items"][0]["repeatRemaining"],2,
                                     "pending repetitions follow delayed conversation ID")
                        assert_equal(ending["nativeSubmitAttempts"],1,
                                     "no duplicate intro when root URL later changes to permanent chat ID")
                        assert_equal(ending["newChat"],1,"no second New Chat click")
                        assert_equal(page.evaluate('performance.timeOrigin'),setup_time_origin,
                          "delayed conversation ID resumes without a document reload")
                        page.reload(wait_until="domcontentloaded")
                        wait_v19_controller(page)
                        page.wait_for_timeout(2000)
                        authoritative=worker.evaluate("""async route=>{
                          const k='cgptLongChatLoader.backgroundQueues.v1';
                          return (await chrome.storage.local.get(k))[k].routes[route].state;
                        }""",dest)
                        assert_equal(authoritative["items"][0]["repeatRemaining"],2,
                          "delayed-ID authoritative queue survives reload and hydration")
                        assert_equal(authoritative["pausedForHandoff"],False,"delayed-ID target active")
                        print("LATE_ID_ATOMIC_MIGRATION_PASS",flush=True)
                    elif case=="draft":
                        draft="Wichtige ungesendete Notiz: Als Nächstes bitte die PDF prüfen."
                        page.locator("#prompt-textarea").fill(draft)
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_function("window.sentMessages.length===1",timeout=18000)
                        msg=page.evaluate("window.sentMessages[0]")
                        assert any(x in msg for x in ("Nicht abgesendeter Entwurf","Unsent draft from the previous composer")), msg[:400]
                        assert draft in msg, "unsent native draft lost from handoff"
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),1,
                                     "unsent draft is context only, not a second Send")
                        queue=json.loads(capture(page)["queues"])["queues"]
                        assert_equal(queue[HOST]["items"][0]["prompt"],"Offene Aufgaben bearbeiten",
                                     "pending queue unchanged by native unsent draft")
                    elif case=="secondlimit":
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=19000)
                        page.wait_for_function("""() => {
                          const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return state?.phase==='completed';
                        }""",timeout=9000)
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===2",timeout=4500)
                        # The second intro must respect the 10-second minimum
                        # interval since the first completed handoff send.
                        page.wait_for_function("location.pathname==='/c/generated-handoff-43'",timeout=26000)
                        page.wait_for_function("""() => {
                          const state=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');
                          return state?.phase==='completed' && state.targetRoute===location.origin+'/c/generated-handoff-43';
                        }""",timeout=8000)
                        snap=capture(page)
                        assert_equal(snap["newChat"],2,"repeated maximum length starts exactly two new chats")
                        assert_equal(snap["nativeSubmitAttempts"],2,
                                     "one intro per successive new chat")
                        queues=json.loads(snap["queues"])["queues"]
                        assert_equal(queues[HOST]["pausedForHandoff"],True,
                                     "first original source still backed up")
                        assert_equal(queues[HOST.rsplit('/c/',1)[0]+'/c/generated-handoff-42']["pausedForHandoff"],True,
                                     "intermediate exhausted chat backed up")
                        assert_equal(queues[page.url]["pausedForHandoff"],False,
                                     "final new chat queue active")
                        assert_equal(queues[page.url]["items"][0]["repeatRemaining"],2,
                                     "repetitions survive multiple sequential max-length errors")
                    elif case=="rolloverstress":
                        # Real Chromium/MV3, one persistent document and worker registry.
                        # Vary when the provider allocates the permanent conversation ID.
                        previous=HOST
                        for i in range(5):
                            page.evaluate("delay=>{window.__newChatGeneratedDelayMs=delay;showMaxLengthNotice()}",[0,900,4000][i%3])
                            page.wait_for_function("n=>window.__newChatActionClicks===n",arg=i+1,timeout=10000)
                            page.wait_for_function("serial=>location.pathname==='/c/generated-handoff-'+serial",arg=42+i,timeout=30000)
                            page.wait_for_function("""()=>{const r=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.recovery.v1')||'null');return r?.phase==='completed' && r.targetRoute===location.origin+location.pathname}""",timeout=18000)
                            snap=capture(page)
                            queues=json.loads(snap["queues"])["queues"]
                            assert_equal(snap["nativeSubmitAttempts"],i+1,"one intro per rollover")
                            assert_equal(snap["newChat"],i+1,"one new chat per rollover")
                            assert_equal(queues[previous]["pausedForHandoff"],True,"previous source frozen")
                            assert_equal(queues[page.url]["pausedForHandoff"],False,"destination unlocked")
                            assert_equal(queues[page.url]["items"][0]["repeatRemaining"],2,"repeat budget intact")
                            assert_equal(page.evaluate("performance.timeOrigin"),setup_time_origin,"no document reload")
                            authoritative=worker.evaluate("""async route=>(await chrome.storage.local.get('cgptLongChatLoader.backgroundQueues.v1'))['cgptLongChatLoader.backgroundQueues.v1']?.routes?.[route]?.state""",page.url)
                            assert_equal(authoritative["pausedForHandoff"],False,"worker target active")
                            assert_equal(authoritative["items"][0]["repeatRemaining"],2,"worker repeat budget intact")
                            print("ROLLOVER_PASS",i+1,"/5",flush=True)
                            previous=page.url
                    elif case=="noqueue":
                        page.evaluate("""() => {
                          sessionStorage.removeItem('cgptLongChatLoader.nextPromptQueues.v2');
                        }""")
                        page.reload(wait_until="domcontentloaded")
                        wait_v19_controller(page)
                        page.evaluate("showMaxLengthNotice()")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_function("window.sentMessages.length===1",timeout=17000)
                        assert_equal(page.evaluate("window.__nativeSubmitAttempts"),1,
                                     "handoff without pending queue sends exactly one intro")
                        assert_equal(page.evaluate("window.__effortChanges"),[],
                                     "no thinking workaround without queue either")
                        assert any(x in page.evaluate("window.sentMessages[0]") for x in ("Bitte hier weitermachen","Please continue the work from the previous ChatGPT conversation"))
                    elif case=="unconfirmed":
                        page.evaluate("""() => {window.__ignoreNativeSend=true;showMaxLengthNotice()}""")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_function("window.__nativeSubmitAttempts===1",timeout=17000)
                        page.wait_for_timeout(5000)
                        outcome=capture(page)
                        assert_equal(outcome["nativeSubmitAttempts"],1,
                                     "unconfirmed handoff never sends intro again")
                        assert_equal(page.evaluate('performance.timeOrigin'),setup_time_origin,
                          'no extra document reload on unconfirmed native send')
                        assert_equal(outcome["sent"],[],"native provider ignored send")
                        assert_equal(outcome["newChat"],1,"no repeated New Chat click")
                        q=json.loads(outcome["queues"])["queues"]
                        assert_equal(q[HOST]["pausedForHandoff"],True,
                                     "original queue remains backed up when Send ignored")
                    elif case=="quoted":
                        page.evaluate("""() => {
                          const turn=document.createElement('article');
                          turn.setAttribute('data-testid','conversation-turn-quoted-notice');
                          turn.setAttribute('data-message-author-role','user');
                          const text=document.createElement('div');
                          text.setAttribute('data-message-author-role','user');
                          text.textContent='Du hast die maximale Länge für dieses Gespräch erreicht. Du kannst aber einen neuen Chat starten, um das Gespräch fortzusetzen.';
                          turn.appendChild(text);
                          document.getElementById('conversation').appendChild(turn);
                        }""")
                        page.wait_for_timeout(3900)
                        state=capture(page)
                        assert_equal(state["actionClicks"],0,
                                     "user discussing a max-length banner does not trigger New Chat")
                        assert_equal(state["newChat"],0,
                                     "quoted text without active provider banner is not a terminal error")
                        assert_equal(state["nativeSubmitAttempts"],0,
                                     "quoted max-length text cannot cause auto-send")
                    elif case=="reloadclicked":
                        page.evaluate("""() => {
                          window.__newChatIgnoreNavigation=true;
                          showMaxLengthNotice();
                        }""")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        old=capture(page)
                        assert_equal(old["nativeSubmitAttempts"],0,
                                     "source chat unchanged before reload")
                        page.reload(wait_until="domcontentloaded")
                        wait_v19_controller(page)
                        page.wait_for_timeout(4500)
                        state=capture(page)
                        assert_equal(state["newChat"],0,
                                     "checkpoint prevents another click after full tab reload")
                        assert_equal(state["nativeSubmitAttempts"],0,
                                     "checkpoint prevents sending intro into original chat")
                        saved=json.loads(state["queues"])["queues"]
                        assert_equal(saved[HOST]["pausedForHandoff"],True,
                                     "reload retains paused original queue")
                        checkpoint=json.loads(state["recovery"])
                        assert_equal(checkpoint["phase"],"handoff-clicked",
                                     "reload resumes waiting on the original one-click attempt")
                    elif case=="stuck":
                        page.evaluate("""() => {window.__newChatIgnoreNavigation=true;showMaxLengthNotice()}""")
                        page.wait_for_function("window.__newChatActionClicks===1",timeout=4500)
                        page.wait_for_timeout(5100)
                        outcome=capture(page)
                        assert_equal(outcome["route"],"/c/test-queue",
                                     "ignored native click leaves source chat unchanged")
                        assert_equal(outcome["nativeSubmitAttempts"],0,
                                     "never write handoff into source chat")
                        assert_equal(outcome["actionClicks"],1,"no retry click storm on stuck navigation")
                        q=json.loads(outcome["queues"])["queues"]
                        assert_equal(q[HOST]["pausedForHandoff"],True,
                                     "stuck navigation preserves entire original queue")
                    elif case=="handoff":
                        # Existing max-length case after Instant failed. Seed the
                        # persisted wait at its timeout to test fallback promptly.
                        old=int(time.time()*1000)-25000
                        queued=new_queue("Zweiten Task erledigen",3)
                        set_session(page,{MAIN:queued,
                          "cgptLongChatLoader.recovery.v1":{
                            "type":"max-length","noticeSignature":"du hast die maximale länge des chats erreicht.",
                            "oldRoute":HOST,"phase":"probe-wait",
                            "firstSeenAt":old,"phaseAt":old,
                            "baselineAssistant":"old-assistant-signature",
                            "savedItems":queued["queues"][HOST]["items"],
                            "context":"Nutzer: Bitte Task A abschließen.\nAssistant: Task A ist begonnen.\nNutzer: Danach Task B erledigen."
                          }})
                        page.reload(wait_until="domcontentloaded")
                        page.evaluate("showLegacyMaxLengthNotice()")
                        page.wait_for_function("window.__newChatClicks===1",timeout=4500)
                        page.wait_for_function("window.sentMessages.length>=1",timeout=18000)
                        page.wait_for_function("location.pathname==='/c/generated-handoff-42'",timeout=10000)
                        page.wait_for_function("""() => {
                          const parsed=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
                          const state=parsed.queues?.[location.origin+'/c/generated-handoff-42'];
                          return state && state.items.length===1 && state.pausedForHandoff===false;
                        }""",timeout=12000)
                        snapshot=capture(page)
                        assert_equal(snapshot["newChat"],1,"new Chat button clicked exactly once")
                        assert_equal(snapshot["sidebarClicks"],1,"legacy status uses sidebar fallback")
                        assert_equal(snapshot["route"],"/c/generated-handoff-42","route created by new chat")
                        assert_equal(len(snapshot["sent"]),1,"intro sent once")
                        assert any(x in snapshot["sent"][0] for x in ("Bitte hier weitermachen.","Please continue the work from the previous ChatGPT conversation")), snapshot["sent"][0][:300]
                        assert "Bitte Task A abschließen" in snapshot["sent"][0], snapshot["sent"][0][:300]
                        assert "Zweiten Task erledigen" in snapshot["sent"][0],snapshot["sent"][0][:300]
                        queues=json.loads(snapshot["queues"])["queues"]
                        assert_equal(queues[HOST]["pausedForHandoff"],True,"old chat kept as paused backup")
                        generated=queues[HOST.rsplit("/c/",1)[0]+"/c/generated-handoff-42"]
                        assert_equal(generated["items"][0]["repeatRemaining"],3,
                                     "new chat retains all repetitions")
                        assert_equal(generated["items"][0]["prompt"],"Zweiten Task erledigen",
                                     "new chat retains open queue")
                        page.wait_for_timeout(2800)
                        assert_equal(page.evaluate("window.__newChatClicks"),1,"no repeated New chat clicks")
                        if EVIDENCE_DIR:
                            EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
                            page.screenshot(path=str(EVIDENCE_DIR/"max-length-new-chat-handoff.png"),full_page=True)
                    else: raise ValueError(case)
                    assert_equal(errors,[],"no browser page errors")
                    print("RECOVERY_E2E_READY",case,flush=True)
                    print("RECOVERY_E2E_"+case.upper()+"_PASS",flush=True)
                except:
                    print("DIAGNOSTICS",json.dumps(capture(page),ensure_ascii=False)[:3500],flush=True)
                    raise
                finally:ctx.close()
        finally:server.shutdown();server.server_close()

if __name__=="__main__":
    run(sys.argv[1] if len(sys.argv)>1 else "connection")
