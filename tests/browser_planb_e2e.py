"""Plan B per-message minutes/counts and confirmed delivery, real Chromium fixture."""
from __future__ import annotations
import json,ssl,tempfile,pathlib,threading,time,subprocess,http.server
from playwright.sync_api import sync_playwright
from browser_queue_e2e import ROOT,FIXTURE,PORT,HOST,MAIN,EVIDENCE_DIR,launch,set_session,wait_panel,assert_equal,assert_packaged_version,get_queue,open_timing,open_diagnostics

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FIXTURE.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def log_message(self,*args):pass

def create_seed(now,one_at,second_at):
    items=[]
    for name,count,due in (("Timed A",3,one_at),("Timed B",2,second_at)):
        items.append({"id":"planb-"+name[-1].lower(),"prompt":name,
            "routeKey":HOST,"source":"repeat-ui","queuedAt":now-50000,
            "repeatRemaining":count,"repeatTotal":count,
            "planBEnabled":True,"planBMinutes":1,"planBNextAt":due})
    return {"schemaVersion":2,"queues":{HOST:{
        "routeKey":HOST,"planBEnabled":True,"planBDefaultMinutes":1,
        "planBActivatedAt":now,"items":items}}}

def set_authoritative_queue(browser,seed):
 """In v1.8, session-only fixture injection is not authoritative.
 Seed the service worker's durable queue before a tab mounts the conversation.
 """
 worker=browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker',timeout=10000)
 worker.evaluate('''async ({route,state}) => {
   const key='cgptLongChatLoader.backgroundQueues.v1';
   const stored=(await chrome.storage.local.get(key))[key] || {routes:{}};
   stored.routes[route]={state,revision:(stored.routes[route]?.revision||0)+1,
     claim:null,lastOpenAt:0};
   await chrome.storage.local.set({[key]:stored});
 }''',{'route':HOST,'state':seed['queues'][HOST]})

def run():
 with tempfile.TemporaryDirectory(prefix="aimino-planb-e2e-") as work:
    root=pathlib.Path(work);cert=root/"cert.pem";key=root/"key.pem"
    subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes",
        "-keyout",str(key),"-out",str(cert),"-days","1","-subj","/CN=chatgpt.com"],
        check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    server=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
    ctxssl=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctxssl.load_cert_chain(str(cert),str(key))
    server.socket=ctxssl.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
      with sync_playwright() as p:
       browser=launch(p,str(root/"profile"))
       try:
        page=browser.pages[0] if browser.pages else browser.new_page()
        page.goto(HOST,wait_until="domcontentloaded")
        wait_panel(page)
        assert_packaged_version(browser)
        open_timing(page.locator("#cgpt-lb-next-prompt-panel-v152"))
        assert_equal(page.locator(".cgpt-lb-planb-toggle").count(),1,"central Plan B selector visible")
        assert_equal(page.locator(".cgpt-lb-plana-toggle").count(),1,"explicit Plan A selector visible")
        assert_equal(page.locator(".cgpt-lb-plana-toggle").is_checked(),False,
                     "Plan A unselected by default in real Chromium")
        assert_equal(page.locator(".cgpt-lb-planb-toggle").is_checked(),True,
                     "Plan B selected by default in real Chromium")
        assert_equal(page.locator(".cgpt-lb-planb-default-minutes").is_enabled(),True,
                     "timed settings enabled by default in Plan B")
        page.wait_for_timeout(1700)
        assert_equal(page.evaluate("window.sentMessages.length"),0,"empty queue never auto-sends")
        # Explicitly selected Plan A can still be chosen; then return to B.
        page.locator(".cgpt-lb-plana-toggle").check()
        assert_equal(page.locator(".cgpt-lb-planb-default-minutes").is_disabled(),True,
                     "timed settings disabled after selecting Plan A")
        if EVIDENCE_DIR:
            EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(EVIDENCE_DIR/"queue-mode-plan-a.png"),full_page=True)
        on=page.locator(".cgpt-lb-planb-toggle")
        on.check()
        assert_equal(on.is_checked(),True,"Plan B reenabled after explicit Plan A")
        assert_equal(page.locator(".cgpt-lb-plana-toggle").is_checked(),False,
                     "Plan B selection deselects Plan A")
        assert_equal(page.locator(".cgpt-lb-planb-default-minutes").is_enabled(),True,
                     "timed settings unlocked only in Plan B")
        page.locator(".cgpt-lb-plana-toggle").check()
        assert_equal(page.locator(".cgpt-lb-plana-toggle").is_checked(),True,
                     "can return from Plan B to Plan A by clicking Plan A")
        assert_equal(page.locator(".cgpt-lb-planb-toggle").is_checked(),False,
                     "back to Plan A deactivates timed mode")
        page.wait_for_timeout(1500)
        assert_equal(page.evaluate("window.nativeStopCount"),0,
                     "mode switch never triggers Stop during active generation")
        assert_equal(page.evaluate("window.sentMessages.length"),0,
                     "mode switch never triggers an immediate Send")
        page.locator(".cgpt-lb-planb-toggle").check()
        assert_equal(page.locator(".cgpt-lb-plana-toggle").is_checked(),False,
                     "switching back to Plan B is explicit and exclusive")
        if EVIDENCE_DIR:
            page.screenshot(path=str(EVIDENCE_DIR/"queue-mode-plan-b.png"),full_page=True)
        page.locator(".cgpt-lb-planb-default-minutes").fill("1")
        page.locator(".cgpt-lb-planb-default-minutes").dispatch_event("change")
        # Real Chromium fast diagnostic: 1 configured minute = 1 real second,
        # but the ordinary Stop -> native Send -> user-turn ACK gates remain.
        probe=browser.new_page()
        probe.goto(HOST,wait_until="domcontentloaded")
        test_panel=wait_panel(probe)
        assert_equal(test_panel.locator(".cgpt-lb-planb-test-mode").is_checked(),False,
                     "fresh Plan B queues default to 30-minute scheduling")
        test_panel.locator(".cgpt-lb-diagnostic-disclosure summary").click()
        open_diagnostics(test_panel)
        open_timing(test_panel)
        test_panel.locator(".cgpt-lb-planb-test-mode").check()
        test_panel.locator(".cgpt-lb-planb-default-minutes").fill("2")
        test_panel.locator(".cgpt-lb-planb-default-minutes").dispatch_event("change")
        test_panel.locator(".cgpt-lb-new-message").click()
        test_panel.locator(".cgpt-lb-loop-prompt").fill("Fixture diagnostic dispatch")
        test_panel.locator(".cgpt-lb-loop-count").fill("1")
        test_panel.locator(".cgpt-lb-loop-add").click()
        assert "00:0" in test_panel.locator(".cgpt-lb-next-send-countdown").inner_text(), \
            "test-mode deadline must be measured in seconds"
        probe.wait_for_function("window.sentMessages.length === 1", timeout=20000)
        assert_equal(probe.evaluate("window.sentMessages"),["Fixture diagnostic dispatch"],
                     "fast mode really sends through native Chromium UI")
        probe.wait_for_function("""() => {
          const saved=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
          return !(saved.queues?.[location.origin+location.pathname]?.items?.length);
        }""",timeout=10000)
        assert_equal(probe.evaluate("window.nativeStopCount"),1,
                     "fast test still stops an active reply before sending")
        print("PASS 1 minute = 1 second test mode: native Send and ACK confirmed",flush=True)
        if EVIDENCE_DIR:
            probe.screenshot(path=str(EVIDENCE_DIR/"planb-fast-send-test.png"),full_page=True)
        probe.close()
        now=int(time.time()*1000)
        due_seed=create_seed(now,now+7000,now+7000)
        due_seed['queues'][HOST]['planBTestMode']=True
        due_seed['queues'][HOST]['planBDefaultMinutes']=2
        for queued in due_seed['queues'][HOST]['items']:queued['planBMinutes']=2
        set_authoritative_queue(browser,due_seed)
        set_session(page,{MAIN:due_seed})
        page.reload(wait_until="domcontentloaded")
        panel=wait_panel(page)
        rows=panel.locator(".cgpt-lb-next-prompt-row")
        assert_equal(rows.count(),2,"both Plan B queue boxes visible")
        assert_equal(rows.nth(0).locator(".cgpt-lb-loop-remaining").input_value(),"3","first box has own count 3")
        assert_equal(rows.nth(1).locator(".cgpt-lb-loop-remaining").input_value(),"2","second box has own count 2")
        assert_equal(rows.nth(0).locator(".cgpt-lb-planb-item-minutes").input_value(),"2","first box second setting")
        assert_equal(rows.nth(1).locator(".cgpt-lb-planb-item-minutes").input_value(),"2","second box second setting")
        overview=panel.locator(".cgpt-lb-next-send-countdown")
        assert_equal(overview.count(),1,"next send countdown visible in real Chromium")
        assert_equal(rows.nth(0).locator(".cgpt-lb-item-countdown").count(),1,
                     "first queue item has its own countdown")
        assert_equal(rows.nth(1).locator(".cgpt-lb-item-countdown").count(),1,
                     "second queue item has its own countdown")
        before=overview.inner_text()
        assert "00:" in before,"next send countdown displays seconds"
        page.wait_for_timeout(1200)
        after=overview.inner_text()
        assert before!=after,f"live countdown must tick independently: {before!r} -> {after!r}"
        print("PASS real Chromium displays per-box countdown and updates next send time",flush=True)
        if EVIDENCE_DIR:
            page.screenshot(path=str(EVIDENCE_DIR/"planb-countdown.png"),full_page=True)
        # A collapsed panel still exposes a live countdown on the queue button.
        panel.locator(".cgpt-lb-next-panel-minimize").click()
        toggle=page.locator("#cgpt-lb-next-prompt-toggle-v152")
        assert_equal(page.locator("#cgpt-lb-next-prompt-panel-v152").count(),0,
                     "queue panel collapses without losing the timer")
        first_collapsed=toggle.inner_text()
        assert "00:" in first_collapsed,"collapsed queue button shows remaining seconds"
        page.wait_for_timeout(1200)
        next_collapsed=toggle.inner_text()
        assert first_collapsed != next_collapsed,"collapsed countdown updates live"
        toggle.click()
        panel=wait_panel(page)
        rows=panel.locator(".cgpt-lb-next-prompt-row")
        assert_equal(rows.count(),2,"queue rows preserved after expanding panel")
        assert_equal(page.evaluate("window.sentMessages.length"),0,"collapsing never sends a message")
        print("PASS countdown is visible and ticking even with queue panel closed",flush=True)
        if EVIDENCE_DIR:
            page.screenshot(path=str(EVIDENCE_DIR/"planb-default-countdown.png"),full_page=True)
        # Both items become due while the AI still displays native Stop.
        page.wait_for_function("window.nativeStopCount===1",timeout=15000)
        page.wait_for_function("window.sentMessages.length===1",timeout=20000)
        assert_equal(page.evaluate("window.testEvents.slice(0,3)"),["stop","finished","sent"],
                     "due Plan B stops active generation then sends the first message")
        assert_equal(page.evaluate("window.sentMessages"),["Timed A"],
                     "only first timed item submitted so far")
        # The second was also due; it must NOT be fired in the same tick.
        page.wait_for_timeout(1200)
        assert_equal(page.evaluate("window.sentMessages.length"),1,
                     "10-second anti-spam gap prevents simultaneous timed sends")
        saved=get_queue(page)["queues"][HOST]["items"]
        a=next(x for x in saved if x["id"]=="planb-a")
        b=next(x for x in saved if x["id"]=="planb-b")
        assert_equal(a["repeatRemaining"],2,"first box count decreases 3 to 2 on ACK")
        assert_equal(b["repeatRemaining"],2,"second box count unchanged before its own ACK")
        if EVIDENCE_DIR:
            EVIDENCE_DIR.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(EVIDENCE_DIR/"planb-two-queue-boxes.png"),full_page=True)
        # FIFO: each configured repeat of first item must finish before #2.
        page.wait_for_function("window.sentMessages.length===2",timeout=20000)
        assert_equal(page.evaluate("window.sentMessages"),["Timed A","Timed A"],
                     "second timed delivery is still first item repeat")
        page.wait_for_function("window.sentMessages.length===3",timeout=20000)
        assert_equal(page.evaluate("window.sentMessages"),["Timed A","Timed A","Timed A"],
                     "third delivery consumes last first-item repeat")
        page.wait_for_function("window.sentMessages.length===4",timeout=20000)
        assert_equal(page.evaluate("window.sentMessages"),["Timed A","Timed A","Timed A","Timed B"],
                     "second queue item starts after first item completely finished")
        page.wait_for_function("""() => {
          const saved=JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')||'{}');
          return saved.queues?.[location.origin+location.pathname]?.items?.find(i=>i.id==='planb-b')?.repeatRemaining===1;
        }""",timeout=10000)
        saved=get_queue(page)["queues"][HOST]["items"]
        assert_equal(len(saved),1,"first repeated item fully removed")
        assert_equal(saved[0]["repeatRemaining"],1,
                     "second box repeat counter decreases only after its own first ACK")
        assert_equal(page.evaluate("window.nativeStopCount"),1,
                     "only one Stop attempt; no unsolicited Stop storms")
        page.wait_for_timeout(2300)
        assert_equal(page.evaluate("window.sentMessages.length"),4,"no instant fifth Send")
        # A one-shot box disappears permanently after a real user-turn ACK.
        # Close the old conversation tab to avoid a second sender racing the
        # same route after replacing the authoritative fixture queue.
        page.close()
        stamp=int(time.time()*1000)
        seed={"schemaVersion":2,"queues":{HOST:{
            "routeKey":HOST,"planBEnabled":True,"planBDefaultMinutes":1,
            "planBActivatedAt":stamp,
            "items":[{"id":"one-shot-planb","prompt":"Remove after delivery",
              "routeKey":HOST,"source":"repeat-ui","queuedAt":stamp-2000,
              "repeatRemaining":1,"repeatTotal":1,"planBEnabled":True,
              "planBMinutes":1,"planBNextAt":stamp+5500}]}}}
        set_authoritative_queue(browser,seed)
        one=browser.new_page()
        one.goto(HOST,wait_until="domcontentloaded");wait_panel(one)
        set_session(one,{MAIN:seed})
        one.reload(wait_until="domcontentloaded");wait_panel(one)
        one.wait_for_function("window.sentMessages.length===1",timeout=18000)
        one.wait_for_function("""() => {
          const raw=sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2');
          const state=raw?JSON.parse(raw):{};
          return !(state.queues?.[location.origin+location.pathname]?.items||[])
            .some(x=>x.id==='one-shot-planb');
        }""",timeout=9500)
        storage=json.loads(one.evaluate("sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')"))
        assert any("one-shot-planb" in k for k in storage.get("removedItems",[])),           "last confirmed send must persist its deletion marker"
        assert_equal(one.evaluate("window.sentMessages"),["Remove after delivery"],
                     "last repetition sent and queue entry permanently removed")
        one.wait_for_timeout(2600)
        assert_equal(one.evaluate("window.sentMessages.length"),1,
                     "deleted one-shot cannot send again")
        print("PASS Plan B final count 1 -> 0 removes box and tombstone persists",flush=True)

        # Click-first contract: an ambiguous native click counts as one attempt,
        # never as server acknowledgment. The next attempt waits for its interval.
        one.close()
        stamp=int(time.time()*1000)
        unconfirmed={"schemaVersion":2,"queues":{HOST:{
            "routeKey":HOST,"planBEnabled":True,"planBDefaultMinutes":1,
            "planBActivatedAt":stamp,
            "items":[{"id":"unconfirmed-planb","prompt":"Must not repeat uncertain Send",
              "routeKey":HOST,"source":"repeat-ui","queuedAt":stamp-1000,
              "repeatRemaining":4,"repeatTotal":4,"planBEnabled":True,
              "planBMinutes":1,"planBNextAt":stamp+6500}]}}}
        set_authoritative_queue(browser,unconfirmed)
        ignored=browser.new_page()
        ignored.goto(HOST,wait_until="domcontentloaded");wait_panel(ignored)
        set_session(ignored,{MAIN:unconfirmed})
        ignored.reload(wait_until="domcontentloaded");wait_panel(ignored)
        ignored.evaluate("window.__ignoreNativeSend=true")
        ignored.wait_for_function("window.__nativeSubmitAttempts===1",timeout=20000)
        ignored.wait_for_timeout(3400)
        assert_equal(ignored.evaluate("window.__nativeSubmitAttempts"),1,
                     "ignored Send is not automatically retried")
        assert_equal(ignored.evaluate("window.sentMessages"),[],
                     "ignored Send has no actual user turn")
        pending=get_queue(ignored)["queues"][HOST]["items"][0]
        assert_equal(pending["repeatRemaining"],3,
                     "one native click consumes one attempt even without provider receipt")
        assert_equal(pending["planBPendingAt"],0,
                     "click-first clears obsolete receipt lock")
        assert pending["planBNextAt"]>int(time.time()*1000),"next timed attempt is scheduled"
        print("PASS Click-first ambiguous send advances one attempt without claiming delivery",flush=True)
        print("PLANB_BROWSER_E2E_PASS",flush=True)
       finally:browser.close()
    finally:server.shutdown();server.server_close()

if __name__=="__main__":run()
