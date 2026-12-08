"""Customer-job tests in packaged Chromium, with synthetic provider replies."""
import os,sys,pathlib,tempfile,subprocess,http.server,ssl,threading,contextlib
from playwright.sync_api import sync_playwright
from browser_queue_e2e import HOST,PORT,Handler,launch,assert_packaged_version,wait_v19_controller,queue_v19_native,set_v19_plan_a_delay,get_queue,assert_equal
ROOT="#tr-inline-composer-queue"
EDITOR="#prompt-textarea"
@contextlib.contextmanager
def browser():
    with tempfile.TemporaryDirectory(prefix="sb11-icp-") as td:
        w=pathlib.Path(td)
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-keyout",str(w/"key"),"-out",str(w/"cert"),"-days","1","-subj","/CN=chatgpt.com"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        srv=http.server.ThreadingHTTPServer(("127.0.0.1",PORT),Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(w/"cert"),str(w/"key"));srv.socket=tls.wrap_socket(srv.socket,server_side=True)
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                ctx=launch(p,str(w/"profile"))
                try:yield ctx
                finally:ctx.close()
        finally:srv.shutdown();srv.server_close()
def start(page,url=HOST,delay=5):
    page.goto(url,wait_until="domcontentloaded")
    wait_v19_controller(page)
    page.locator("#tr-native-capture").wait_for()
    set_v19_plan_a_delay(page,delay)
    return page
def state(page):
    return (get_queue(page) or {}).get("queues",{}).get(page.url,{})
def items(page):return state(page).get("items",[])
def signature(page):return [(i["prompt"],i["repeatRemaining"]) for i in items(page)]
def worker_state(page):
    return page.context.service_workers[0].evaluate("""async route=>{const k='cgptLongChatLoader.backgroundQueues.v1';return (await chrome.storage.local.get(k))[k]?.routes?.[route]?.state||{}}""",page.url)
def wait_durable(page,expected):
    for _ in range(80):
        if [(i["prompt"],i["repeatRemaining"]) for i in worker_state(page).get("items",[])]==expected:break
        page.wait_for_timeout(100)
    assert_equal([(i["prompt"],i["repeatRemaining"]) for i in worker_state(page).get("items",[])],expected,"worker durable queue matches intended order/count")
def pause(page,on=True):
    button=page.locator(ROOT+" .tr-v19-pause")
    if button.get_attribute("aria-pressed")!=str(on).lower():button.click()
    page.wait_for_function("""v=>document.querySelector('#tr-inline-composer-queue .tr-v19-pause')?.getAttribute('aria-pressed')===String(v)""",arg=on)
    assert_equal(state(page).get("userPaused",False),on,"user pause state")
def expand(page):
    q=page.locator(ROOT)
    if q.locator(".tr-v19-row").count()==0:q.locator(".tr-v19-expand").click()
    q.locator(".tr-v19-row").first.wait_for()
    return q
def count(page,row,n):
    field=expand(page).locator(".tr-v19-row").nth(row).locator(".tr-v19-count")
    field.fill(str(n));field.press("Enter")
    page.wait_for_function("""x=>JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[x[0]].repeatRemaining===x[1]""",arg=[row,n])
def sent(page):return page.evaluate("window.sentMessages")
def wait_sends(page,expected):
    page.wait_for_function("n=>window.sentMessages.length>=n",arg=len(expected),timeout=30000)
    assert_equal(sent(page),expected,"native receipts match exact authorized sequence")
    assert_equal(page.evaluate("window.__nativeSubmitAttempts"),len(expected),"one native attempt per receipt")
def reply(page,n):
    page.evaluate("""n=>{const a=document.createElement('article');a.dataset.testid='conversation-turn-icp-a'+n;a.dataset.messageAuthorRole='assistant';a.textContent='Fixture completed response '+n;document.querySelector('#conversation').append(a)}""",n)
def check_hold(page,n,ms=6200):
    page.wait_for_timeout(ms)
    assert_equal(len(sent(page)),n,"no unapproved or premature native send")
def evidence(page,name):
    out=os.environ.get("AIMINO_EVIDENCE_DIR")
    if out:
        pathlib.Path(out).mkdir(parents=True,exist_ok=True)
        page.screenshot(path=str(pathlib.Path(out)/(name+".png")))

def pipeline(ctx):
    page=start(ctx.pages[0]);assert_packaged_version(ctx)
    prompts=["Review the TypeScript API contract.","Run a security review: auth, SQL, concurrency.","Entferne keine Tests – prüfe die Änderungen.","Write a concise implementation brief for Codex."]
    queue_v19_native(page,prompts[0]);pause(page)
    for p in prompts[1:]:queue_v19_native(page,p)
    q=expand(page)
    q.locator(".tr-v19-grip").nth(2).press("Alt+ArrowUp")
    expected=[prompts[0],prompts[2],prompts[1],prompts[3]]
    assert_equal(signature(page),[(p,1) for p in expected],"keyboard reorder changes only intended position")
    queue_v19_native(page,"Obsolete draft: do not execute")
    expand(page).locator(".tr-v19-remove").last.click()
    wait_durable(page,[(p,1) for p in expected])
    editor=page.locator(EDITOR);editor.fill("Unsent human note")
    expand(page).locator(".tr-v19-edit").last.click()
    page.locator(".tr-v19-save").wait_for()
    updated="Prepare a concise Codex implementation brief with tests."
    editor.fill(updated);page.locator(".tr-v19-save").click()
    page.wait_for_function("!document.querySelector('.tr-v19-save')")
    assert_equal(editor.inner_text(),"Unsent human note","queue edit restores separate composer draft")
    expected[-1]=updated
    wait_durable(page,[(p,1) for p in expected])
    evidence(page,"icp-pipeline-paused")
    editor.fill("")
    page.reload(wait_until="domcontentloaded")
    page.locator(ROOT+" .tr-v19-pause").wait_for()
    page.wait_for_function("document.querySelector('#tr-inline-composer-queue .tr-v19-pause')?.getAttribute('aria-pressed')==='true'")
    assert_equal(signature(page),[(p,1) for p in expected],"ordered batch persists across reload")
    page.evaluate("finishGeneration()");pause(page,False)
    for n in range(1,len(expected)+1):
        wait_sends(page,expected[:n])
        if n==1:check_hold(page,n)
        reply(page,n)
    page.locator(ROOT).wait_for(state="detached",timeout=12000)
    check_hold(page,4,5500)
    wait_durable(page,[])
    assert_equal(page.evaluate("window.nativeStopCount"),0,"no unconsented interruption")
    evidence(page,"icp-pipeline-complete")

def reviewer(ctx):
    page=start(ctx.pages[0]);assert_packaged_version(ctx)
    review="Review the prior findings, challenge assumptions, and identify one unresolved defect."
    summary="Summarize verified defects and remaining risks for human review."
    queue_v19_native(page,review);pause(page);count(page,0,3);queue_v19_native(page,summary)
    wait_durable(page,[(review,3),(summary,1)])
    page.evaluate("finishGeneration()");pause(page,False)
    wait_sends(page,[review]);pause(page);reply(page,1)
    check_hold(page,1,11000)
    wait_durable(page,[(review,2),(summary,1)])
    evidence(page,"icp-review-paused-after-first")
    pause(page,False)
    expected=[review,review,review,summary]
    for n in range(2,5):
        wait_sends(page,expected[:n])
        reply(page,n)
    page.locator(ROOT).wait_for(state="detached",timeout=12000)
    check_hold(page,4,5500)
    wait_durable(page,[])
    evidence(page,"icp-review-complete")

def operator(ctx):
    a=start(ctx.pages[0]);assert_packaged_version(ctx)
    pa="Analyze research evidence for project A."
    pb="Review the experiment plan for project B."
    queue_v19_native(a,pa);pause(a);count(a,0,2)
    b=start(ctx.new_page(),HOST.rsplit("/",1)[0]+"/icp-project-b")
    queue_v19_native(b,pb);pause(b)
    wait_durable(a,[(pa,2)]);wait_durable(b,[(pb,1)])
    assert_equal(signature(a),[(pa,2)],"A and B have independent budgets")
    assert_equal(signature(b),[(pb,1)],"B never imports A queue")
    a.evaluate("finishGeneration()");b.evaluate("finishGeneration()")
    b.locator(EDITOR).fill("Human draft in project B")
    pause(b,False);check_hold(b,0)
    assert_equal(b.locator(EDITOR).inner_text(),"Human draft in project B","automatic execution never overwrites human draft")
    pause(b);b.locator(EDITOR).fill("")
    a.bring_to_front();pause(a,False)
    wait_sends(a,[pa]);reply(a,1)
    wait_sends(a,[pa,pa]);reply(a,2)
    assert_equal(sent(b),[],"paused second conversation unaffected")
    wait_durable(a,[]);wait_durable(b,[(pb,1)])
    b.bring_to_front();pause(b,False);wait_sends(b,[pb]);reply(b,1)
    wait_durable(b,[])
    assert_equal(sent(a),[pa,pa],"B never submits into A")
    evidence(b,"icp-operator-complete")

def usage(ctx):
    page=start(ctx.pages[0]);assert_packaged_version(ctx)
    p="Verify sources before writing the final report."
    queue_v19_native(page,p);pause(page);count(page,0,2)
    page.evaluate("finishGeneration()")
    page.evaluate("""()=>{const n=document.createElement('div');n.id='icp-limit';n.setAttribute('role','alert');n.textContent='Too many requests. Try again later.';document.querySelector('#conversation').append(n)}""")
    pause(page,False);check_hold(page,0,11000)
    wait_durable(page,[(p,2)])
    evidence(page,"icp-usage-block")
    pause(page);page.locator("#icp-limit").evaluate("n=>n.remove()")
    check_hold(page,0,5500)
    pause(page,False);wait_sends(page,[p]);reply(page,1)
    wait_sends(page,[p,p]);reply(page,2)
    wait_durable(page,[])
    check_hold(page,2,5500)

def sequence(ctx, prompts, repeats,delay=5):
    page=start(ctx.pages[0],delay=delay);assert_packaged_version(ctx)
    queue_v19_native(page,prompts[0]);pause(page)
    for prompt in prompts[1:]:queue_v19_native(page,prompt)
    for i,n in enumerate(repeats):
        if n!=1:count(page,i,n)
    expected=[p for p,n in zip(prompts,repeats) for _ in range(n)]
    wait_durable(page,list(zip(prompts,repeats)))
    evidence(page,"icp-sequence-"+sys.argv[-1]+"-staged")
    page.evaluate("finishGeneration()");pause(page,False)
    for n in range(1,len(expected)+1):
        wait_sends(page,expected[:n])
        reply(page,n)
    wait_durable(page,[])
    page.locator(ROOT).wait_for(state="detached",timeout=12000)
    check_hold(page,len(expected),5500)
    assert_equal(page.evaluate("window.nativeStopCount"),0,"after-reply never stops generation")

def code_review(ctx):
    sequence(ctx,["Review this change against the requirements. Identify defects, propose minimal fixes and tests. Reassess the prior review."],[5])
def research(ctx):
    sequence(ctx,["Analyze the supplied source evidence.","Identify unsupported claims and seek counterevidence.","Revise confidence and list evidence gaps."],[1,1,2])
def creator(ctx):
    sequence(ctx,["Draft an educational product introduction.","Critique and refine the prior draft; check factual claims.","Prepare the revised draft for human approval."],[1,3,1])

def evening(ctx):
    sequence(ctx,["Continue remaining requirements; verify progress; identify the next unfinished task; stop and report if blocked."],[10],delay=4)

def interval_popup(page,seconds,accept=True):
    ctx=page.context;worker=ctx.service_workers[0]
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
    if not popup.locator("#v19Mode").is_visible():popup.locator("details.advanced > summary").click()
    was_interval=popup.locator("#v19Mode").input_value()=="interval"
    popup.locator("#v19Mode").select_option("interval")
    popup.locator("#v19Unit").select_option("3600" if seconds==7200 else "1")
    popup.locator("#v19Duration").fill(str(2 if seconds==7200 else seconds))
    popup.locator("#v19Apply").click()
    if popup.locator(".tr-local-confirm-accept").is_visible() or not was_interval:
        popup.locator(".tr-local-confirm-accept" if accept else ".tr-local-confirm-cancel").click(timeout=5000)
    if accept:
        popup.wait_for_function("()=>document.getElementById('v19TimingHint').textContent.includes('Applied')")
        assert_equal(state(page)["planBEnabled"],True,"interval enabled only with consent")
        assert_equal(round(state(page)["planBDefaultMinutes"]*60),seconds,"exact configured interval seconds")
    else:assert_equal(state(page)["planBEnabled"],False,"declined confirmation leaves After Reply active")
    popup.close();page.bring_to_front()

def checkpoint(ctx):
    page=start(ctx.pages[0]);assert_packaged_version(ctx)
    a="Summarize verified progress, open blockers and next steps; correct drift before continuing."
    b="Prepare a checkout handoff with completed work, evidence, blockers, remaining tasks and context."
    queue_v19_native(page,a);pause(page);queue_v19_native(page,b)
    interval_popup(page,7200,False)
    interval_popup(page,7200)
    wait_durable(page,[(a,1),(b,1)])
    check_hold(page,0,2000)
    assert_equal(page.evaluate("window.nativeStopCount"),0,"no interruption while paused")
    # Use a short real-time interval in an isolated fixture rather than waiting two hours.
    interval_popup(page,12)
    page.evaluate("""()=>{window.icpSendTimes=[];document.querySelector('#native-form').addEventListener('submit',()=>window.icpSendTimes.push(Date.now()),true)}""")
    pause(page,False)
    due=items(page)[0].get("planBNextAt",0)
    assert due>0,"head interval scheduled"
    check_hold(page,0,1500)
    wait_sends(page,[a])
    assert page.evaluate("window.icpSendTimes[0]")>=due-100, "checkpoint sent before its deadline"
    assert_equal(page.evaluate("window.nativeStopCount"),1,"authorized timed head stops generation once")
    wait_sends(page,[a,b])
    assert page.evaluate("window.icpSendTimes[1]-window.icpSendTimes[0]")>=11900,"FIFO successor sent before its own interval"
    wait_durable(page,[])
    check_hold(page,2,5500)
    evidence(page,"icp-timed-handoff-complete")

CASES={"pipeline":pipeline,"reviewer":reviewer,"operator":operator,"usage":usage,
       "U01":code_review,"U03":evening,"U05-U07":checkpoint,"U06":research,"U09":creator}
if __name__=="__main__":
    if len(sys.argv)==1:
        # The release gate invokes this file without arguments. Each case gets
        # a separate isolated profile and port; bound concurrency and require all markers.
        from concurrent.futures import ThreadPoolExecutor
        def check(pair):
            i,name=pair
            env=os.environ.copy();env["CHATGPT_QUEUE_TEST_PORT"]=str(PORT+100+i)
            r=subprocess.run([sys.executable,__file__,name],env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=115)
            print(r.stdout,flush=True)
            assert r.returncode==0 and "ICP_"+name.upper()+"_PASS" in r.stdout.splitlines(),name
        with ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(check,enumerate(CASES)))
        print("ICP_ALL_WORKFLOWS_PASS",flush=True)
        sys.exit(0)
    selected=sys.argv[1:]
    for name in selected:
        print("ICP_CASE",name,flush=True)
        with browser() as ctx:
            errors=[]
            def watch(page):page.on("pageerror",lambda e:errors.append(str(e)))
            for page in ctx.pages:watch(page)
            ctx.on("page",watch)
            CASES[name](ctx)
            assert_equal(errors,[],"no uncaught browser errors")
        print("ICP_"+name.upper()+"_PASS",flush=True)
    print("ICP_WORKFLOWS_PASS",flush=True)
