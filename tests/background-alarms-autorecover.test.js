'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
const A = 'https://chatgpt.com/c/deadline-recovery';
const B = 'https://chatgpt.com/c/unrelated';

function harness({now = 1_000_000, dueAt = 1_001_000, pending = false,manual = true} = {}) {
  const events = {alarms: [], message: [], installed: [], startup: []};
  const alarms = [], clears = [], wakes = [], reloads = [];
  const currentAlarms = new Map();
  const tabs = [
    {id: 11, url: A, status:'complete', active:false},
    {id: 12, url: B, status:'complete', active:true}
  ];
  const registry = {routes:{[A]:{state:{
    routeKey:A,modeConfigured:true,planBEnabled:true,items:[{
      id:'only-one',prompt:'Test user prompt',planBEnabled:true,
      planBNextAt:dueAt,repeatRemaining:1,sendPendingAt:pending?now-5:0,
      planBPendingAt:0,manualSendRequestedAt:manual?now-10:0
    }]
  },claims:pending?{'only-one':{itemId:'only-one',tabId:11,token:'original'}}:{}}}};
  const db = {'cgptLongChatLoader.backgroundQueues.v1':registry};
  let at=now, live=true, safeReceiptRefresh=false, responseRoute=A, beforeGet=null;
  const deep=x=>JSON.parse(JSON.stringify(x));
  const chrome={
    runtime:{lastError:null,
      getManifest:()=>({host_permissions:['https://chatgpt.com/*','https://chat.openai.com/*']}),
      onMessage:{addListener:fn=>events.message.push(fn)},
      onInstalled:{addListener:fn=>events.installed.push(fn)},
      onStartup:{addListener:fn=>events.startup.push(fn)}},
    storage:{local:{
      get:(key,cb)=>cb({[key]:deep(db[key] || {})}),
      set:(patch,cb)=>{Object.assign(db,deep(patch));cb?.();}
    }},
    alarms:{
      create:(name,details)=>{
        alarms.push({name,details});
        currentAlarms.set(name,{name,...details});
        return Promise.resolve();
      },
      get:name=>Promise.resolve(currentAlarms.get(name)||null),
      clear:name=>{clears.push(name);currentAlarms.delete(name);return Promise.resolve(true);},
      onAlarm:{addListener:fn=>events.alarms.push(fn)}
    },
    tabs:{
      query:(_filter,cb)=>cb(tabs),
      get:(id,cb)=>{beforeGet?.();cb(tabs.find(t=>t.id===id));},
      sendMessage:(tabId,message,cb)=>{
        wakes.push({tabId,message});cb(live?{ok:true,ready:true,route:responseRoute,
          pendingUnconfirmed:pending,safeReceiptRefresh}:undefined);
      },
      reload:(tabId,options,cb)=>{reloads.push({tabId,options});cb?.();},
      onActivated:{addListener:()=>{}}
    }
  };
  class Clock extends Date {static now(){return at;}}
  vm.runInNewContext(source,{chrome,URL,Date:Clock,Promise,console,setTimeout,clearTimeout,Math});
  async function drain() {
    for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));
  }
  async function alarm(type='cgptLongChatLoader.queueRecoverySweep.v2') {
    for(const cb of events.alarms)cb({name:type});
    await drain();
  }
  return {alarms,clears,wakes,reloads,tabs,db,alarm,drain,
    at:v=>{at=v;},live:v=>{live=v;},safeReceiptRefresh:v=>{safeReceiptRefresh=v;},
    discarded:v=>{tabs[0].discarded=v;},responseRoute:v=>{responseRoute=v;},beforeGet:fn=>{beforeGet=fn;}};
}
test('OSS recovery arms only periodic sweep; obsolete timed alarm cannot wake a queue',async()=>{
  const h=harness({now:1_000_000,dueAt:1_180_000,manual:false});
  await h.drain();
  assert.ok(h.alarms.some(x=>x.name.endsWith('queueRecoverySweep.v2')&&x.details.periodInMinutes===0.5));
  assert.ok(!h.alarms.some(x=>x.name.endsWith('conversationQueueWake.v2')));
  h.at(1_190_000);await h.alarm('cgptLongChatLoader.conversationQueueWake.v2');
  assert.equal(h.wakes.length,0);
  await h.alarm();assert.equal(h.wakes.length,0);
  assert.equal(h.reloads.length,0);
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
});
test('failed page wakes, reloads after grace, retries without touching unrelated tab',async()=>{
  const h=harness({now:1_000_000,dueAt:999_000});
  h.live(false);await h.drain();
  await h.alarm();
  assert.equal(h.reloads.length,0,'first broken wake does not immediately refresh');
  h.at(1_019_000);await h.alarm();
  assert.equal(h.reloads.length,0,'grace still applies');
  h.at(1_021_000);await h.alarm();
  assert.deepEqual(h.reloads.map(x=>x.tabId),[11],'refresh correct failed route');
  assert.equal(h.reloads[0].options.bypassCache,true);
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1,
    'reload must not consume queued item or reset its deadline');
  h.at(1_050_000);await h.alarm();
  assert.equal(h.reloads.length,1,'backoff prevents reload storm');
  h.at(1_082_000);await h.alarm();
  assert.equal(h.reloads.length,2,'will autonomously retry after another failure');
  h.live(true);await h.alarm();
  assert.equal(h.reloads.length,2,'healthy response clears repair state');
  assert.equal(h.db['cgptLongChatLoader.queuePageRepair.v1'][A].since,undefined);
  assert.ok(h.wakes.every(x=>x.tabId===11),'never hijack unrelated tabs');
});
test('unconfirmed native delivery preserves exact claim while reloading a failed page',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000,pending:true});
  h.live(false);await h.drain();
  await h.alarm();
  h.at(1_021_000);await h.alarm();
  assert.equal(h.reloads.length,1);
  const claim=h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims['only-one'];
  assert.equal(claim.token,'original','never discard claim to force a duplicate retry');
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items[0].repeatRemaining,1);
});

test('ambiguous native click causes one safe passive-receipt reload, not a resend',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000,pending:true});
  await h.drain();
  h.at(1_046_000);await h.alarm();
  assert.equal(h.reloads.length,0,'active or dirty UI cannot be refreshed for proof');
  h.safeReceiptRefresh(true);await h.alarm();
  assert.equal(h.reloads.length,1,'one read-only conversation reload for provider receipt');
  h.at(1_180_000);await h.alarm();
  assert.equal(h.reloads.length,1,'reloaded old claim is never repeatedly replayed');
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims['only-one'].token,'original');
});

// Adversarial reliability matrix: every case asserts observable effects on
// Chrome tabs and durable claims, not mere function/source-text presence.
test('alarm storm is single-flight: at most one reload per recovery checkpoint',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000});
  h.live(false);
  await h.drain();
  await h.alarm();
  h.at(1_021_000);
  // A timer and a queued deadline can wake the same MV3 worker together.
  await Promise.all(Array.from({length:12},()=>h.alarm()));
  assert.equal(h.reloads.length,1,'overlapping alarm callbacks must not trigger duplicate page reloads');
  assert.equal(h.db['cgptLongChatLoader.queuePageRepair.v1'][A].lastReloadAt,1_021_000);
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
});
test('closed conversation never opens a tab, hijacks another chat or drops its due work',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000});
  h.tabs.splice(0,1); // only unrelated conversation remains open
  await h.drain();
  await h.alarm();
  h.at(1_200_000);await h.alarm();
  assert.equal(h.wakes.length,0);
  assert.equal(h.reloads.length,0);
  assert.deepEqual(h.tabs.map(t=>t.url),[B]);
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items[0].prompt,
    'Test user prompt','overdue message remains durable until correct tab reopens');
});
test('paused handoff and queue with no recovery intent are not forcibly woken',async()=>{
  for(const mutate of [entry=>{entry.state.items[0].manualSendRequestedAt=0;},entry=>{entry.state.pausedForHandoff=true;},entry=>{entry.state.userPaused=true;}]){
    const h=harness();mutate(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A]);
    await h.drain();await h.alarm();assert.equal(h.wakes.length,0);assert.equal(h.reloads.length,0);
  }
});
test('lookalike origin, HTTP downgrade and wrong chat route never receive wake or reload',async()=>{
  for(const forged of [
    'https://chatgpt.com.evil.example/c/deadline-recovery',
    'http://chatgpt.com/c/deadline-recovery',
    'https://chatgpt.com/c/other-conversation',
    'https://chat.openai.com/c/deadline-recovery',
    'https://chatgpt.com/c/deadline-recovery/more',
    'https://chatgpt.com/c/deadline-recovery%2Fother'
  ]) {
    const h=harness({now:1_000_000,dueAt:900_000});
    h.tabs[0].url=forged;h.live(false);
    await h.drain();await h.alarm();
    h.at(1_025_000);await h.alarm();
    assert.equal(h.wakes.length,0,forged+' must not be woken');
    assert.equal(h.reloads.length,0,forged+' must never be reloaded');
    assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
  }
});
test('browser-discarded or still-loading correct tab retries with backoff, never submits directly',async()=>{
  for(const key of ['discarded','status']) {
    const h=harness({now:1_000_000,dueAt:900_000});
    if(key==='discarded')h.tabs[0].discarded=true;
    else h.tabs[0].status='loading';
    await h.drain();await h.alarm();
    h.at(1_020_000);await h.alarm();
    assert.deepEqual(h.reloads.map(r=>r.tabId),[11]);
    h.at(1_022_000);await h.alarm();
    assert.equal(h.reloads.length,1,'backoff even if a tab never becomes ready');
    assert.equal(h.wakes.length,0,'must not send through a discarded/loading script');
  }
});
test('two-hour ambiguous native click never becomes automatic resend or claim release',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000,pending:true});
  h.safeReceiptRefresh(false);
  await h.drain();
  for(const at of [1_046_000,1_180_000,3_600_000,8_200_000]) {
    h.at(at);await h.alarm();
  }
  const entry=h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A];
  assert.equal(entry.claims['only-one'].token,'original');
  assert.equal(entry.state.items[0].repeatRemaining,1);
  assert.equal(entry.state.items[0].sendPendingAt,999_995);
  assert.equal(h.reloads.length,0,'unsafe receipt refresh may not erase the user draft');
});
test('duplicate receipt-confirmation sweeps cannot repeatedly reload the same claimed send',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000,pending:true});
  await h.drain();
  h.safeReceiptRefresh(true);
  h.at(1_050_000);
  await Promise.all(Array.from({length:8},()=>h.alarm()));
  assert.equal(h.reloads.length,1,'same native click permits one safe proof refresh');
  h.at(1_190_000);await h.alarm();
  assert.equal(h.reloads.length,1);
  const entry=h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A];
  assert.equal(entry.claims['only-one'].token,'original');
});


test('repeated 1.5s queue updates cannot postpone a pending 30-second Chrome repair sweep',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000});
  await h.drain();
  const count=()=>h.alarms.filter(x=>x.name.endsWith('queueRecoverySweep.v2')).length;
  assert.equal(count(),1,'first active queue arms the periodic sweep once');
  // Simulated worker wake notifications are continuous for a long-running
  // chat; recreating the same named periodic alarm resets Chrome's 30s timer.
  for(let i=0;i<15;i++)await h.alarm();
  assert.equal(count(),1,'existing 30-second alarm must remain armed across repeated queue scans');
});
test('v1.8.18 passive-proof upgrade rechecks old v1.8.17 pending claim exactly once',async()=>{
  const h=harness({now:1_000_000,dueAt:900_000,pending:true});
  const REPAIR='cgptLongChatLoader.queuePageRepair.v1';
  const item=h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items[0];
  h.db[REPAIR]={[A]:{receiptClaimAt:item.sendPendingAt,lastReloadAt:900_000}};
  h.safeReceiptRefresh(true);
  await h.drain();
  h.at(1_050_000);await h.alarm();
  assert.equal(h.reloads.length,1,'previously probed claim gets one new read-only check');
  assert.equal(h.db[REPAIR][A].receiptProofRevision,'passive-bypass-v1818');
  await Promise.all(Array.from({length:9},()=>h.alarm()));
  assert.equal(h.reloads.length,1,'upgraded proof checkpoint cannot cause duplicate refresh');
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims['only-one'].token,
    'original','never clear original delivery claim without provider proof');
});

// Replacements for v1 alarm-harness skips: current v2 alarm/receipt contract.
test('same-tab navigation leaves old queue dormant until matching chat manually reopens',async()=>{
 const h=harness({now:1_000_000,dueAt:900_000});
 h.tabs[0].url=B;await h.drain();await h.alarm();
 assert.equal(h.wakes.length,0);assert.equal(h.reloads.length,0);
 h.tabs[0].url=A+'?model=auto';await h.alarm();
 assert.deepEqual(h.wakes.map(x=>x.tabId),[11]);assert.equal(h.reloads.length,0);
 assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
});
test('background wake does not refresh a healthy unfocused tab across repeated alarms',async()=>{
 const h=harness({now:1_000_000,dueAt:900_000});await h.drain();
 for(let i=0;i<8;i++){h.at(1_000_000+i*60000);await h.alarm();}
 assert.equal(h.wakes.length,8);assert.ok(h.wakes.every(x=>x.tabId===11));assert.equal(h.reloads.length,0);
 assert.equal(h.tabs[1].url,B);
});
test('unresponsive foreground tab is not automatically reloaded',async()=>{
 const h=harness({now:1_000_000,dueAt:900_000});h.live(false);h.tabs[0].active=true;
 await h.drain();await h.alarm();h.at(1_021_000);await h.alarm();h.at(1_082_000);await h.alarm();
 assert.equal(h.reloads.length,0);assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
});
test('navigation during recovery vetoes reload even if original tab list matched',async()=>{
 for(const pending of [false,true]){
  const h=harness({now:1_000_000,dueAt:900_000,pending});await h.drain();
  if(pending){h.safeReceiptRefresh(true);h.at(1_050_000);}else{h.live(false);await h.alarm();h.at(1_021_000);}
  h.beforeGet(()=>{h.tabs[0].url=B;});await h.alarm();
  assert.equal(h.reloads.length,0,'re-read actual route before reloading');
  assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
 }
});
test('wrong-route wake acknowledgement does not authorize receipt refresh',async()=>{
 const h=harness({now:1_000_000,dueAt:900_000,pending:true});await h.drain();
 h.responseRoute(B);h.safeReceiptRefresh(true);h.at(1_050_000);await h.alarm();
 assert.equal(h.reloads.length,0);
 assert.equal(h.db['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims['only-one'].token,'original');
});
