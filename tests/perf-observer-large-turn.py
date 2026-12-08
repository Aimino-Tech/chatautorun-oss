"""Reproduce observer message-container fast path in isolated Chromium on Tam-CL-PC.
This is a local microbenchmark of the exact isRelevantNode source before/after;
no authenticated ChatGPT page or prompt is touched.
"""
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright
import json
root=Path(__file__).resolve().parents[1]
oldZip=root/'dist/turnrelay-chrome-v1.8.35.zip'
with ZipFile(oldZip) as z:old=z.read('content.js').decode()
new=(root/'content.js').read_text()

def function(source,name,next_name):
 st=source.index('  function '+name+'(')
 en=source.index('  function '+next_name+'(',st)
 return source[st:en].strip()
oldFn=function(old,'isRelevantNode','isInsideMessageOrComposer')
newFn=function(new,'isRelevantNode','isInsideMessageOrComposer')
assert oldFn!=newFn
JS=r'''({oldFn,newFn})=>{
  const TURN_SELECTOR='[data-testid^="conversation-turn-"]';
  const ROLE_SELECTOR='[data-message-author-role]';
  const build=(fn)=>Function('return (function(){' +
    'const TURN_SELECTOR='+JSON.stringify(TURN_SELECTOR)+';const ROLE_SELECTOR='+JSON.stringify(ROLE_SELECTOR)+';' +
    'const isExtensionUi=()=>false;const isInsideUserTurnOrComposer=()=>false;' +
    'const matchesUnusualActivityText=(v)=>{const s=String(v||"").replace(/\\s+/g," ").trim().toLowerCase();return s.includes("unusual activity")};' +
    'const matchesThinkingText=(v)=>{const s=String(v||"").replace(/\\s+/g," ").trim().toLowerCase();return s.includes("thinking")};' +
    'const hasThinkingMarker=()=>false;const setSafetyLock=()=>{};const markActiveReply=()=>{};' +
    'const SAFETY_LOCK_MS=30000,THINKING_PROTECTION_MS=30000;' +
    fn+';return isRelevantNode;})()')();
  const before=build(oldFn),after=build(newFn);
  const root=document.createElement('main');document.body.append(root);
  const wrapper=document.createElement('article');wrapper.dataset.testid='conversation-turn-large';
  const frag=document.createDocumentFragment();
  for(let i=0;i<800;i++){
    const p=document.createElement('p');p.textContent='Many ChatGPT response text tokens with formatting '.repeat(15);
    frag.append(p);
  }
  wrapper.append(frag);root.append(wrapper);
  const small=document.createElement('span');small.textContent='An ordinary update';root.append(small);
  const status=document.createElement('div');status.textContent='Unusual activity detected';root.append(status);
  const node=document.createElement('section');const nested=document.createElement('article');nested.dataset.testid='conversation-turn-small';node.append(nested);root.append(node);
  const examples=[wrapper,small,status,node];
  for(let i=0;i<examples.length;i++){
    if(before(examples[i])!==after(examples[i]))throw Error('Observer relevance differs: '+i);
  }
  // Warm both loops and time round-robin to avoid JIT/thermal ordering.
  const median=(fn)=>{
    let runs=[];
    for(let j=0;j<12;j++){
      const t=performance.now();for(let i=0;i<60;i++)fn(wrapper);
      runs.push((performance.now()-t)/60);
    }
    runs.sort((a,b)=>a-b);return +runs[Math.floor(runs.length/2)].toFixed(5);
  };
  const a=median(before),b=median(after);
  return {attachedElements:wrapper.querySelectorAll('*').length,chars:wrapper.textContent.length,
    equivalentOnFourCases:true,oldMsPerTurn:a,newMsPerTurn:b,
    speedup:b>0?+(a/b).toFixed(1):null};
}'''
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,args=['--disable-dev-shm-usage'])
 try:
  page=browser.new_page();page.goto('about:blank')
  result=page.evaluate(JS,{'oldFn':oldFn,'newFn':newFn})
  print('OBSERVER_BENCH',json.dumps(result),flush=True)
 finally:browser.close()
