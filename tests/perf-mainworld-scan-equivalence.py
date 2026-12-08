#!/usr/bin/env python3
"""Compare exact old/new history-scanning semantics on Tam-CL-PC's isolated Chromium.

No network ChatGPT requests, no production tabs, no prompt content. Tests array
order, time ties, missing timestamps, active reasoning, and recency cutoff.
"""
from __future__ import annotations
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
source=(ROOT/'mainWorld.js').read_text()
needle='  markMainWorldVersion();'
assert source.count(needle)==1
source=source.replace(needle,'''  // Instrumentation is injected ONLY into isolated test browser, never shipped.
  window.__trPerfProbe={collectRecentRenderableNodeIds,
    collectActiveGenerationNodeIds,collectThinkingOrReasoningNodeIds,
    sortNodeIdsByTime,isRenderableChatNode,isActiveGenerationNode,
    isThinkingOrReasoningNode,isRecentlyUpdatedNode};
'''+needle)

BENCH_JS=r'''() => {
  const helpers=window.__trPerfProbe;
  if(!helpers)throw new Error('Missing isolated test instrumentation');
  const N=4000;
  const nodes={};
  const t=Date.now()/1000;
  for(let i=0;i<N;i++){
    const id='node-'+i;
    const old=i<N-180;
    let metadata={correlation_id:'synthetic-'+i,finish_details:{type:'stop'},
      record:{worker:'alpha',attempt:i,items:['tool','message','step'],tag:'not-thinking'},
      steps:[{kind:'task',name:'synthetic',value:i},{kind:'task',name:'synthetic',value:i+1}]};
    // Simulate the older metadata pattern that requires nontrivial inspection.
    if(i%9===0)metadata={...metadata,analysis_marker:'none'};
    nodes[id]={id,parent:i>0?'node-'+(i-1):null,children:[],
      message:{author:{role:i%2?'assistant':'user'},
      status:i===N-1?'in_progress':'finished_successfully',
      end_turn:i!==N-1,create_time:old?t-86400-i:t-120+(i%180),
      content:{content_type:i===N-1?'analysis':'text',parts:['Synthetic only']},
      metadata}};
  }
  const keys=Object.keys(nodes);
  const oldActive=()=>helpers.sortNodeIdsByTime(nodes,keys.filter(id=>
    helpers.isActiveGenerationNode(nodes[id]) && helpers.isRecentlyUpdatedNode(nodes[id],30*60*1000)));
  const oldThinking=()=>helpers.sortNodeIdsByTime(nodes,keys.filter(id=>
    helpers.isThinkingOrReasoningNode(nodes[id]) && helpers.isRecentlyUpdatedNode(nodes[id],30*60*1000)));
  const oldRecent=(cap)=>helpers.sortNodeIdsByTime(nodes,keys.filter(id=>
    helpers.isRenderableChatNode(nodes[id]))).slice(-Math.max(0,cap||0));
  function same(a,b,label){if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Output differs: '+label+' '+JSON.stringify({old:a.slice(0,8),new:b.slice(0,8)}));}
  // Reference outputs BEFORE timing; missing/tied timestamps and status variants.
  for(const cap of [0,1,4,8,12,20,32,33])same(oldRecent(cap),helpers.collectRecentRenderableNodeIds(nodes,cap),'recent-'+cap);
  same(oldActive(),helpers.collectActiveGenerationNodeIds(nodes),'active-1');
  same(oldThinking(),helpers.collectThinkingOrReasoningNodeIds(nodes),'thinking-1');
  // Inject timestamp ties / unknown time / branch nodes: deterministic order.
  for(let i=30;i<90;i++)nodes['node-'+i].message.create_time=0;
  for(let i=90;i<125;i++)nodes['node-'+i].message.create_time=42;
  for(let i=0;i<300;i+=11)nodes['node-'+i].message.status='in_progress';
  for(const cap of [1,4,8,12,22,33])same(oldRecent(cap),helpers.collectRecentRenderableNodeIds(nodes,cap),'tied-recent-'+cap);
  same(oldActive(),helpers.collectActiveGenerationNodeIds(nodes),'active-2');
  same(oldThinking(),helpers.collectThinkingOrReasoningNodeIds(nodes),'thinking-2');
  function median(fn,cycles){const times=[];for(let i=0;i<cycles;i++){const t=performance.now();fn();times.push(performance.now()-t);}times.sort((a,b)=>a-b);return +times[Math.floor(times.length/2)].toFixed(3);}
  // Interleave to reduce JIT and thermal bias, warm both first.
  const cases=[['active',oldActive,()=>helpers.collectActiveGenerationNodeIds(nodes)],
    ['thinking',oldThinking,()=>helpers.collectThinkingOrReasoningNodeIds(nodes)],
    ['recent12',()=>oldRecent(12),()=>helpers.collectRecentRenderableNodeIds(nodes,12)]];
  const result={nodes:N,equivalent:true};
  for(const [name,original,optimized] of cases){original();optimized();
    const before=median(original,15),after=median(optimized,15);
    result[name]={beforeMs:before,afterMs:after,speedup:after>0?+(before/after).toFixed(1):null};
  }
  return result;
}'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    try:
        context=browser.new_context()
        context.add_init_script(script=source)
        page=context.new_page()
        page.goto('about:blank',wait_until='domcontentloaded')
        outcome=page.evaluate(BENCH_JS)
        assert outcome['equivalent']
        print('MAIN_WORLD_SCAN_EQUIVALENCE',json.dumps(outcome),flush=True)
        context.close()
    finally:browser.close()
