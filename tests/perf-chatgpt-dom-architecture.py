# Synthetic, isolated-browser memory/layout benchmark; no real user content.
# The detach variants are NOT implementation recommendations for React-managed DOM.
from playwright.sync_api import sync_playwright
from statistics import median
import json,time
DOC='''<!doctype html><html><head><style>body{font:14px system-ui}.turn{border:1px solid #ddd;padding:12px;margin:7px}.turn pre{white-space:pre-wrap}.turn .cell{padding:2px;display:inline-flex}.theme .turn{padding-left:22px;border-color:#bbb}</style></head><body><input id="probe" aria-label="bench" /><main id="conversation"></main></body></html>'''
CREATE='''(n)=>{const root=document.getElementById('conversation');const frag=document.createDocumentFragment();for(let i=0;i<n;i++){const el=document.createElement('article');el.className='turn';el.dataset.turn=i;for(let j=0;j<60;j++){const x=document.createElement('span');x.className='cell';x.textContent='ChatGPT response '+i+' segment '+j+' token text '+('abcde '.repeat(12));el.append(x);}frag.append(el);}root.append(frag);return {articles:root.childElementCount,elements:root.querySelectorAll('*').length};}'''

def measure(context,page,mode,n):
    cdp=context.new_cdp_session(page)
    cdp.send('Performance.enable')
    page.evaluate('''()=>{document.querySelector('#probe').value='';document.documentElement.offsetHeight}''')
    try:cdp.send('HeapProfiler.collectGarbage')
    except:pass
    page.wait_for_timeout(180)
    perf=cdp.send('Performance.getMetrics')['metrics'];kv={m['name']:m['value'] for m in perf}
    dom=cdp.send('Memory.getDOMCounters')
    timing=page.evaluate('''()=>{
      let layout=[];
      for(let j=0;j<12;j++){
        const start=performance.now();
        document.body.classList.toggle('theme');
        const last=document.querySelector('.turn:last-child');if(last)last.getBoundingClientRect();
        layout.push(performance.now()-start);
      }
      layout.sort((a,b)=>a-b);
      const input=document.getElementById('probe'),vals=[];
      for(let j=0;j<100;j++){const start=performance.now(); input.value+='a';input.dispatchEvent(new Event('input',{bubbles:true}));vals.push(performance.now()-start);}
      vals.sort((a,b)=>a-b);
      return {layoutMsP50:+layout[6].toFixed(2),layoutMsMax:+layout[11].toFixed(2),inputMsP50:+vals[50].toFixed(3)};
    }''')
    return {"mode":mode,"attachedTurns":page.locator('#conversation > .turn').count(),"attachedElements":page.evaluate("document.getElementById('conversation').querySelectorAll('*').length"),"domCountersNodes":dom.get('nodes'),"jsHeapMiB":round(kv.get('JSHeapUsedSize',0)/1024**2,1),**timing}

with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,args=['--disable-dev-shm-usage','--js-flags=--expose-gc','--enable-precise-memory-info'])
 for mode in ['all-visible','display-none','detach-retain','detach-release']:
  ctx=browser.new_context(viewport={'width':1220,'height':900})
  page=ctx.new_page();page.set_content(DOC)
  print('BUILT',mode,page.evaluate(CREATE,500),flush=True)
  if mode=='display-none':page.evaluate('''()=>{for(const el of document.querySelectorAll('.turn')){if(+el.dataset.turn<470)el.style.display='none'}}''')
  elif mode=='detach-retain':page.evaluate('''()=>{window.__reactLikeReferences=[];for(const el of [...document.querySelectorAll('.turn')]){if(+el.dataset.turn<470){window.__reactLikeReferences.push(el);el.remove()}}}''')
  elif mode=='detach-release':page.evaluate('''()=>{for(const el of [...document.querySelectorAll('.turn')]){if(+el.dataset.turn<470)el.remove()}}''')
  print('RESULT',json.dumps(measure(ctx,page,mode,500)),flush=True)
  ctx.close()
 browser.close()
