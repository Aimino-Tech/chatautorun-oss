"""Compare previous and current content-script hot paths in isolated Chromium.

Instrument temporary copies only. No signed-in profile or external ChatGPT
requests. Counts and timings are fixture measurements, not live INP.
Usage: python3 tests/perf-draft-mutations.py [baseline git ref] [--active] [--stream] [--modes]
"""
import http.server, io, json, pathlib, re, shutil, ssl, subprocess, sys, tarfile, tempfile, threading
from playwright.sync_api import sync_playwright
import browser_queue_e2e as fixture

ROOT=fixture.SOURCE_ROOT
REF=sys.argv[1] if len(sys.argv)>1 else "HEAD"
STREAM="--stream" in sys.argv[2:]
ACTIVE=STREAM or "--active" in sys.argv[2:]
MODES="--modes" in sys.argv[2:]
GOAL_BOOST="--goal-boost" in sys.argv[2:]
if GOAL_BOOST:ACTIVE=True;STREAM=True
FILES=['manifest.json','content.js','content.css','background.js','mainWorld.js',
       'popup.html','popup.js','security-guard.js','composerQueueGuard.js','icons','account']
NAMES=['scanAndApply','queryMessageTurns','mountInlineQueue','processNextPromptQueueOnce','readNextPromptQueues','findComposer','findHourlyStopButton','syncSplitReadiness','isVisibleDomElement','planATurnFingerprint','getActiveNextPromptQueueState','recoveryNotice']
if GOAL_BOOST:NAMES+=['observeQueuedReplyStability','reconcileQueuedSubmissionPending','observePlanAReplyBarrier','b2GoalSignal']
if MODES:NAMES+=['mountComposerModes','mountNativeCaptureButton','renderNextPromptPanel','nativeScheduleAnchor','nativeSplitAnchor','readNextPromptQueueState','backgroundRequest','v19LocalRead','v19LocalWrite']
def prepare(path, source, guard, ref=None):
    path.mkdir()
    if ref:
        archive=subprocess.check_output(['git','archive',ref],cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:tar.extractall(path,filter='data')
    else:
        for name in FILES+(['feature-help.js'] if (ROOT/'feature-help.js').exists() else []):
            src=ROOT/name
            if src.is_dir():shutil.copytree(src,path/name)
            else:shutil.copy2(src,path/name)
    manifest=json.loads((path/'manifest.json').read_text())
    manifest['version']=re.search(r'const CONTENT_VERSION = "([^"]+)"',source).group(1)
    (path/'manifest.json').write_text(json.dumps(manifest))
    # Instrument after the duplicate-controller boot guard. A rejected
    # reinjection must not install a second reset/read listener.
    marker='  const SETTINGS_KEY = "cgptLongChatLoader.settings";'
    assert marker in source
    source=source.replace(marker,marker+"""
  const __perf = {};
  function __perfRun(name, action) {
    const t=performance.now();
    try {return action();}
    finally {const row=__perf[name]||(__perf[name]={calls:0,ms:0});row.calls++;row.ms+=performance.now()-t;}
  }
  const __originalGetItem=Storage.prototype.getItem;
  Storage.prototype.getItem=function(key){
    return __perfRun(this===sessionStorage?"sessionStorage.getItem":"localStorage.getItem",()=>__originalGetItem.call(this,key));
  };
  window.addEventListener("sb11-perf-reset",()=>{for(const key of Object.keys(__perf))delete __perf[key];});
  window.addEventListener("sb11-perf-read",()=>document.documentElement.setAttribute("data-sb11-perf",JSON.stringify(__perf)));
""",1)
    if MODES:
        for name in ["v19LocalReadMany","v19LocalWriteMany"]:
            if "  function "+name+"(" in source:
                needle="  function "+name+"(" ; source=source.replace(needle,"  function "+name+"(...args) {return __perfRun(\""+name+"\",()=>"+name+"PerfImpl(...args));}\n"+needle.replace(name,name+"PerfImpl"),1)
    for name in NAMES:
        needle='  function '+name+'('
        assert source.count(needle)==1,name
        source=source.replace(needle,'  function '+name+'(...args) {return __perfRun("'+name+'",()=>'+name+'PerfImpl(...args));}\n'+needle.replace(name,name+'PerfImpl'),1)
    (path/'content.js').write_text(source)
    (path/'composerQueueGuard.js').write_text(guard)
def measure(pw, path, profile):
    fixture.ROOT=path
    ctx=fixture.launch(pw,str(profile))
    try:
        page=ctx.pages[0] if ctx.pages else ctx.new_page()
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(fixture.HOST,wait_until='domcontentloaded')
        fixture.wait_v19_controller(page)
        if not ACTIVE:page.evaluate("finishGeneration()")
        page.evaluate("""()=>{const root=document.querySelector('#conversation');
        for(let i=0;i<100;i++){const a=document.createElement('article');a.dataset.testid='conversation-turn-perf-'+i;
        a.dataset.messageAuthorRole=i%2?'assistant':'user';a.textContent='Synthetic message with neutral test content. '.repeat(40);for(const label of ['Copy','Like','Dislike','Share']){const b=document.createElement('button');b.setAttribute('aria-label',label);b.textContent=label;a.append(b);}root.append(a);}}""")
        if GOAL_BOOST:
            page.locator('#tr-mode-boost').click()
            page.wait_for_function("document.querySelector('#tr-mode-boost').getAttribute('aria-pressed')==='true'")
            page.locator('#tr-mode-goal-trigger').click()
            page.wait_for_function("document.querySelector('#tr-mode-goal-trigger').getAttribute('aria-pressed')==='true'")
            fixture.queue_v19_native(page,"Synthetic goal with Boost")
            page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].id.startsWith('b2-')")
            assert page.evaluate("!!document.querySelector('#stop')")
            page.evaluate("""()=>{const t=document.querySelector('[data-testid="conversation-turn-perf-99"]');for(let i=0;i<800;i++){const p=document.createElement('p');p.textContent='Synthetic long reply block. '.repeat(30);t.append(p)}}""")
        elif ACTIVE:
            fixture.queue_v19_native(page,"Synthetic queued follow-up")
            assert page.evaluate("!!document.querySelector('#stop')")
        page.wait_for_timeout(2500)
        editor=page.locator('#prompt-textarea')
        editor.click()
        page.evaluate("window.dispatchEvent(new Event('sb11-perf-reset'))")
        if MODES:
            page.evaluate("""()=>{window.__modeTimings=[];document.addEventListener('click',event=>{const b=event.target.closest('#tr-mode-boost,#tr-mode-goal-trigger');if(!b)return;const start=performance.now(),expected=b.getAttribute('aria-pressed')==='true'?'false':'true';const observer=new MutationObserver(()=>{if(b.getAttribute('aria-pressed')===expected&&!b.disabled){observer.disconnect();window.__modeTimings.push({id:b.id,ms:performance.now()-start});}});observer.observe(b,{attributes:true});},true)}""")
            for button in ['#tr-mode-boost','#tr-mode-goal-trigger','#tr-mode-goal-trigger','#tr-mode-boost']:
                locator=page.locator(button);initial=locator.get_attribute('aria-pressed')
                locator.click()
                page.wait_for_function("(x)=>{const b=document.querySelector(x.id);return b&&!b.disabled&&b.getAttribute('aria-pressed')!==x.initial}",arg={'id':button,'initial':initial},timeout=10000)
            page.wait_for_function("window.__modeTimings.length===4")
        elif STREAM:
            page.evaluate('''async()=>{const turn=document.querySelector('[data-testid="conversation-turn-perf-99"]');const p=document.createElement('p');turn.appendChild(p);const text=document.createTextNode('');p.appendChild(text);
            for(let i=0;i<200;i++){text.appendData('stream chunk '+i+' ');await new Promise(r=>setTimeout(r,30));}}''')
        else:
            editor.press_sequentially('abcdefghijklmnopqrst'*5,delay=30)
        page.wait_for_timeout(900)
        data=page.evaluate("""()=>{window.dispatchEvent(new Event('sb11-perf-read'));return JSON.parse(document.documentElement.getAttribute('data-sb11-perf'))}""")
        assert page.evaluate('window.sentMessages.length')==0
        assert editor.inner_text().strip()==('' if STREAM or MODES else 'abcdefghijklmnopqrst'*5), repr(editor.inner_text())
        assert not errors,errors
        assert data.get("findComposer",{}).get("calls",0)>0, data
        if not STREAM:assert data.get("syncSplitReadiness",{}).get("calls",0)>0, data
        if MODES:data["click_to_confirmed_ms"]=page.evaluate("window.__modeTimings")
        if ACTIVE:assert len((fixture.get_queue(page) or {}).get("queues",{}).get(page.url,{}).get("items",[]))==1
        return data
    finally:ctx.close()
def run():
    old=subprocess.check_output(['git','show',REF+':content.js'],cwd=ROOT,text=True)
    new=(ROOT/'content.js').read_text()
    assert old!=new,'Use the pre-fix ref as baseline'
    with tempfile.TemporaryDirectory(prefix='sb11-perf-draft-') as tmp:
        p=pathlib.Path(tmp)
        old_guard=subprocess.check_output(['git','show',REF+':composerQueueGuard.js'],cwd=ROOT,text=True)
        prepare(p/'old',old,old_guard,REF);prepare(p/'new',new,(ROOT/'composerQueueGuard.js').read_text())
        cert,key=p/'cert.pem',p/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        srv=http.server.ThreadingHTTPServer(('127.0.0.1',fixture.PORT),fixture.Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));srv.socket=tls.wrap_socket(srv.socket,server_side=True)
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                before=measure(pw,p/'old',p/'old-profile')
                after=measure(pw,p/'new',p/'new-profile')
            print('DRAFT_PERF',json.dumps({'baseline':REF,'active_queue':ACTIVE,'stream':STREAM,'modes':MODES,'goal_boost':GOAL_BOOST,'before':before,'after':after}),flush=True)
        finally:srv.shutdown();srv.server_close()
if __name__=='__main__':run()
