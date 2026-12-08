#!/usr/bin/env python3
"""Local, isolated Chrome benchmark; never touches signed-in browser tabs.

Run: python3 tests/perf-long-chat-benchmark.py
Measures the old/new equivalent DOM algorithms and exercises the full extension
on a synthetic long conversation with native Stop left visible.
"""
import json, pathlib, ssl, subprocess, tempfile, threading, http.server, statistics, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from browser_queue_e2e import launch,HOST,PORT,Handler,wait_v19_controller

SCRIPT=r'''() => {
  const root=document.getElementById('conversation');
  const fragment=document.createDocumentFragment();
  const turns=[];
  for(let i=0;i<500;i++){
    const el=document.createElement('article');
    el.setAttribute('data-testid','conversation-turn-perf-'+i);
    el.setAttribute('data-message-author-role',i%2?'assistant':'user');
    const content=document.createElement('div');
    content.textContent=('A representative ChatGPT response with substantial text and code. ').repeat(20);
    el.appendChild(content); fragment.appendChild(el);turns.push(el);
  }
  root.insertBefore(fragment,document.getElementById('generation'));
  const nested=document.createElement('section');
  const descendant=document.createElement('span');nested.appendChild(descendant);
  turns.push(nested,descendant);
  root.appendChild(nested);
  const ordered=turns;
  const set=new Set(ordered);
  const legacy=()=>ordered.filter(el=>!ordered.some(other=>other!==el&&other.contains(el)));
  const optimized=()=>ordered.filter(el=>{
    for(let p=el.parentElement;p;p=p.parentElement)if(set.has(p))return false;
    return true;
  });
  const equal=(a,b)=>a.length===b.length&&a.every((el,i)=>el===b[i]);
  if(!equal(legacy(),optimized()))throw new Error('Nested turn equivalence regression');
  const bench=(fn,cycles)=>{
    const ms=[];
    for(let i=0;i<cycles;i++){
      const t=performance.now();fn();ms.push(performance.now()-t);
    }
    ms.sort((a,b)=>a-b);return +ms[Math.floor(ms.length/2)].toFixed(3);
  };
  legacy();optimized();
  const oldAncestorsMs=bench(legacy,20);
  const newAncestorsMs=bench(optimized,20);
  const hidden=turns.slice(0,400);
  for(const el of hidden){el.classList.add('hide');el.setAttribute('data-cgpt-lb-hidden','true');el.style.setProperty('display','none','important');el.style.setProperty('content-visibility','hidden','important');}
  const oldHide=()=>{for(const el of hidden){el.classList.add('hide');el.setAttribute('data-cgpt-lb-hidden','true');el.setAttribute('aria-hidden','true');el.style.setProperty('display','none','important');el.style.setProperty('content-visibility','hidden','important');}};
  const newHide=()=>{for(const el of hidden){if(el.classList.contains('hide')&&el.getAttribute('data-cgpt-lb-hidden')==='true'&&el.style.display==='none'&&el.style.contentVisibility==='hidden')continue;oldHide();}};
  oldHide();
  const oldStylesMs=bench(oldHide,20);
  const newStylesMs=bench(newHide,20);
  const output={turns:turns.length,equivalent:true,medianMs:{candidateFilterBefore:oldAncestorsMs,candidateFilterAfter:newAncestorsMs,repeatedStyleBefore:oldStylesMs,repeatedStyleAfter:newStylesMs}};
  return output;
}'''
with tempfile.TemporaryDirectory(prefix='turnrelay-perf-') as tmp:
  p=pathlib.Path(tmp)
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(p/'key.pem'),'-out',str(p/'cert.pem'),'-days','1','-subj','/CN=chatgpt.com'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
  tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
  tls.load_cert_chain(str(p/'cert.pem'),str(p/'key.pem'))
  server.socket=tls.wrap_socket(server.socket,server_side=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
    with sync_playwright() as pw:
      ctx=launch(pw,str(p/'profile'))
      try:
        pg=ctx.pages[0] if ctx.pages else ctx.new_page()
        pg.goto(HOST,wait_until='domcontentloaded')
        wait_v19_controller(pg)
        result=pg.evaluate(SCRIPT)
        print('DOM_BENCHMARK',json.dumps(result),flush=True)
        pg.wait_for_timeout(2200)
        status=pg.evaluate('''()=>({queueItems:document.querySelectorAll('.tr-v19-row').length,windowed:document.documentElement.getAttribute('data-cgpt-lb-window-hidden'),total:document.documentElement.getAttribute('data-cgpt-lb-window-total'),stop:!!document.querySelector('[data-testid="stop-button"]'),sent:window.sentMessages?.length||0})''')
        print('LIVE_EXTENSION_STRESS',json.dumps(status),flush=True)
        assert status['stop'] and status['sent']==0
        assert int(status['total']) >= 400
        assert int(status['windowed']) >= 350
      finally:ctx.close()
  finally:server.shutdown();server.server_close()
