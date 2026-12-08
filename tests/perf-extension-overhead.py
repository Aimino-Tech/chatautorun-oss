"""Measure exact Store ZIP on localhost with extension ON versus OFF.

No signed-in profile, no real provider requests. Input-to-next-rAF is a
synthetic scheduling proxy, not INP. TaskDuration/long tasks are renderer-wide,
not extension-attributed. The active queue exists only in ON (the workload is
otherwise identical). No acceptance claim for real ChatGPT follows from this.
Usage: python3 tests/perf-extension-overhead.py dist/turnrelay-chrome-vX.zip [--idle | --goal-boost]
"""
import hashlib, http.server, json, math, pathlib, ssl, subprocess, sys, tempfile, threading, zipfile
from playwright.sync_api import sync_playwright
import browser_queue_e2e as fixture

def p95(samples):
    if not samples:return None
    return round(sorted(samples)[math.ceil(len(samples)*.95)-1],3)

def metrics(cdp):
    return {row['name']:row['value'] for row in cdp.send('Performance.getMetrics')['metrics']}

def measure(pw,path,profile,enabled,idle=False,goal_boost=False):
    if enabled:
        fixture.ROOT=path
        ctx=fixture.launch(pw,str(profile))
    else:
        ctx=pw.chromium.launch_persistent_context(str(profile),executable_path=fixture.CHROMIUM,
            headless=True,ignore_https_errors=True,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
                '--ignore-certificate-errors','--no-first-run','--disable-background-networking',
                '--host-resolver-rules=MAP chatgpt.com 127.0.0.1','--disable-extensions'])
    try:
        page=ctx.pages[0] if ctx.pages else ctx.new_page()
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(fixture.HOST,wait_until='domcontentloaded')
        if enabled:
            fixture.assert_packaged_version(ctx);fixture.wait_v19_controller(page)
        page.evaluate("""()=>{const root=document.querySelector('#conversation');
          const f=document.createDocumentFragment();
          for(let i=0;i<100;i++){const a=document.createElement('article');
            a.dataset.testid='conversation-turn-overhead-'+i;
            a.dataset.messageAuthorRole=i%2?'assistant':'user';
            a.textContent='Synthetic test message. '.repeat(100);
            for(const label of ['Copy','Like','Dislike','Share']){const b=document.createElement('button');b.setAttribute('aria-label',label);b.textContent=label;a.append(b);}
            f.append(a);}
          root.append(f);
        }""")
        if goal_boost:
            page.evaluate("""()=>{const t=document.querySelector('[data-testid="conversation-turn-overhead-99"]');for(let i=0;i<800;i++){const p=document.createElement('p');p.textContent='Synthetic long reply block. '.repeat(30);t.append(p)}}""")
            if enabled:
                page.locator('#tr-mode-boost').click()
                page.wait_for_function("document.querySelector('#tr-mode-boost').getAttribute('aria-pressed')==='true'")
                page.locator('#tr-mode-goal-trigger').click()
                page.wait_for_function("document.querySelector('#tr-mode-goal-trigger').getAttribute('aria-pressed')==='true'")
                fixture.queue_v19_native(page,'Synthetic waiting goal with Boost')
                page.wait_for_function("JSON.parse(sessionStorage.getItem('cgptLongChatLoader.nextPromptQueues.v2')).queues[location.origin+location.pathname].items[0].id.startsWith('b2-')")
        elif idle:page.evaluate('finishGeneration()')
        elif enabled:fixture.queue_v19_native(page,'Synthetic waiting follow-up')
        editor=page.locator('#prompt-textarea');editor.click();page.wait_for_timeout(2500)
        cdp=ctx.new_cdp_session(page);cdp.send('Performance.enable')
        if idle:
            page.evaluate("""()=>{window.__idleLongTasks=[];new PerformanceObserver(list=>{for(const e of list.getEntries())window.__idleLongTasks.push(e.duration)}).observe({type:'longtask'})}""")
            start=metrics(cdp)
            page.wait_for_timeout(8000)
            end=metrics(cdp)
            tasks=page.evaluate('window.__idleLongTasks')
            assert page.evaluate('window.sentMessages.length')==0
            assert not errors,errors
            wall=end['Timestamp']-start['Timestamp']
            task=end['TaskDuration']-start['TaskDuration']
            return {'renderer_task_ms':round(task*1000,3),'renderer_script_ms':round((end['ScriptDuration']-start['ScriptDuration'])*1000,3),
                    'wall_ms':round(wall*1000,3),'renderer_main_thread_busy_pct':round(100*task/wall,4),
                    'long_tasks':len(tasks),'long_task_max_ms':max(tasks,default=0)}
        page.evaluate("""()=>{
          const m=window.__overhead={inputDelay:[],frameDelay:[],longTasks:[]};
          new PerformanceObserver(list=>{for(const e of list.getEntries())m.longTasks.push(e.duration)}).observe({type:'longtask'});
          document.addEventListener('keydown',e=>{if(e.target.closest('#prompt-textarea')){
            m.inputDelay.push(Math.max(0,performance.now()-e.timeStamp));
            const now=performance.now();requestAnimationFrame(()=>m.frameDelay.push(performance.now()-now));
          }},true);
          const turn=document.querySelector('[data-testid="conversation-turn-overhead-99"]');
          const text=document.createTextNode('');turn.append(text);
          m.stream=setInterval(()=>text.appendData(' stream chunk'),30);
        }""")
        start=metrics(cdp)
        editor.press_sequentially('abcdefghijklmnopqrst'*5,delay=30)
        page.wait_for_timeout(900)
        end=metrics(cdp)
        data=page.evaluate("""()=>{const m=window.__overhead;clearInterval(m.stream);return m}""")
        assert len(data['inputDelay'])==100,data
        assert editor.inner_text().strip()=='abcdefghijklmnopqrst'*5
        assert page.evaluate('window.sentMessages.length')==0
        assert not errors,errors
        if enabled:assert len(fixture.get_queue(page)['queues'][page.url]['items'])==1
        return {'input_dispatch_p95_ms':p95(data['inputDelay']),'input_to_raf_p95_ms':p95(data['frameDelay']),
                'long_tasks':len(data['longTasks']),'long_task_max_ms':max(data['longTasks'],default=0),
                'renderer_task_ms':round(1000*(end['TaskDuration']-start['TaskDuration']),3),
                'renderer_script_ms':round(1000*(end['ScriptDuration']-start['ScriptDuration']),3),
                'wall_ms':round(1000*(end['Timestamp']-start['Timestamp']),3)}
    finally:ctx.close()

def main():
    archive=pathlib.Path(sys.argv[1]).resolve()
    idle='--idle' in sys.argv[2:]
    goal_boost='--goal-boost' in sys.argv[2:]
    assert not (idle and goal_boost)
    with tempfile.TemporaryDirectory(prefix='sb11-overhead-') as tmp:
        p=pathlib.Path(tmp);path=p/'extension';path.mkdir()
        with zipfile.ZipFile(archive) as z:z.extractall(path)
        cert,key=p/'cert.pem',p/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        server=http.server.ThreadingHTTPServer(('127.0.0.1',fixture.PORT),fixture.Handler)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(str(cert),str(key));server.socket=tls.wrap_socket(server.socket,server_side=True)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                runs=[]
                for i,enabled in enumerate([False,True,True,False]):
                    run={'enabled':enabled,**measure(pw,path,p/f'profile-{i}',enabled,idle,goal_boost)}
                    runs.append(run);print('RUN',json.dumps(run),flush=True)
            print('OVERHEAD',json.dumps({'version':json.loads((path/'manifest.json').read_text())['version'],
                'sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'idle':idle,'goal_boost':goal_boost,'runs':runs}),flush=True)
        finally:server.shutdown();server.server_close()
if __name__=='__main__':main()
