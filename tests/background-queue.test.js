const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
const ROOT = 'https://chatgpt.com';
const A = `${ROOT}/c/background-a`;
const B = `${ROOT}/c/background-b`;
function state(route, {minutes=30, nextAt=60000, planBEnabled=true} = {}) {
  return {routeKey:route,modeConfigured:true,planBEnabled,planBDefaultMinutes:minutes,planBTestMode:false,
    items:[{id:'q1',prompt:'Ready to send',routeKey:route,repeatRemaining:2,repeatTotal:2,
      planBEnabled:true,planBMinutes:minutes,planBNextAt:nextAt,sendPendingAt:0,planBPendingAt:0}]};
}
function harness({now=50_000,tabs=[{id:1,url:`${ROOT}/c/other`}],nativeReady=true,nativeIconic=true,wakeAck=true,initialStore=null}={}) {
  const listeners={messages:[],alarms:[],start:[],installed:[],removed:[]};
  const created=[];const navigated=[];const nativeCalls=[];const alarmCreates=[];const woken=[];const reloaded=[];const injected=[];const store=initialStore?JSON.parse(JSON.stringify(initialStore)):{};
  let when=now;
  const clone=x => JSON.parse(JSON.stringify(x));
  const chrome={
    runtime:{lastError:null,getManifest:()=>({host_permissions:[`${ROOT}/*`,'https://chat.openai.com/*']}),
      getURL:path=>`chrome-extension://test-id/${path}`,
      sendNativeMessage(_host,message,cb){nativeCalls.push(message);
        cb(message.action==='ping'
          ? {ok:nativeReady,ready:nativeReady,error:nativeReady?undefined:'native-host-missing'}
          : {ok:nativeIconic,state:nativeIconic?'iconic':'normal',error:nativeIconic?undefined:'iconify-rejected'});},
      onMessage:{addListener(fn){listeners.messages.push(fn);}},
      onStartup:{addListener(fn){listeners.start.push(fn);}},
      onInstalled:{addListener(fn){listeners.installed.push(fn);}}},
    storage:{local:{get(key,cb){cb(typeof key==='string' ? {[key]:store[key]} : clone(store));},
      set(patch,cb){Object.assign(store,clone(patch));cb?.();}}},
    alarms:{create(name,options){alarmCreates.push([name,options]);},
      onAlarm:{addListener(fn){listeners.alarms.push(fn);}}},
    windows:{create(options,cb){
      const tab={id:50+created.length,url:options.url,active:true,discarded:false};
      created.push(options);tabs.push(tab);
      cb({id:80+created.length,tabs:[tab]});
    },update(id,options,cb){cb({id,state:options.state,focused:options.focused});},
      remove(id,cb){cb?.();}},
    scripting:{executeScript({target,files,func}){
      injected.push({tabId:target.tabId,files:files||null});
      return Promise.resolve([{result:func?false:undefined}]);
    },insertCSS({target,files}){injected.push({tabId:target.tabId,files});return Promise.resolve();}},
    tabs:{query(_opts,cb){cb(tabs);},
      update(id,options,cb){const tab=tabs.find(t=>t.id===id);if(tab)tab.url=options.url;
        navigated.push({id,url:options.url});cb(tab);},
      sendMessage(tabId,message,cb){woken.push({tabId,message});cb?.(wakeAck?{ok:true,route:message.route}:undefined);},
      reload(tabId,options,cb){reloaded.push(tabId);cb?.();},
      create(options,cb){created.push(options);const tab={id:50+created.length,url:options.url};tabs.push(tab);cb(tab);},
      get(id,cb){cb(tabs.find(tab=>tab.id===id));},
      onActivated:{addListener() {}},onRemoved:{addListener(fn){listeners.removed.push(fn);}}}
  };
  class ClockDate extends Date {static now(){return when;}}
  const crypto={subtle:require('node:crypto').webcrypto.subtle,getRandomValues(bytes){for(let i=0;i<bytes.length;i++)bytes[i]=(i+3)%256;return bytes;}};
  vm.runInNewContext(source,{chrome,URL,Date:ClockDate,Promise,Math,console,setTimeout,clearTimeout,crypto,Uint8Array,TextEncoder}, {filename:'background.js'});
  const sender=(route,id=1)=>({url:route,tab:{id,url:route}});
  async function message(type,route,extra={},senderOverride) {
    return await new Promise((resolve,reject)=>{
      const msg={type,route,...extra};
      // Test fixtures with no preexisting matching user turn use [] baseline.
      if (type==='cgpt-bg-claim' && !Object.prototype.hasOwnProperty.call(msg,'baselineSignatures'))
        msg.baselineSignatures=[];
      const handler=listeners.messages.find(listener=>listener(msg,senderOverride||sender(route),resolve)===true);
      if (!handler) reject(new Error('message not handled'));
    });
  }
  async function alarm() {
    for (const fn of listeners.alarms) fn({name:'cgptLongChatLoader.conversationQueueWake.v1'});
    // Allow callback-based tab operations and async persisted mutex to drain.
    for(let i=0;i<25;i++) await new Promise(resolve=>setImmediate(resolve));
  }
  return {message,alarm,store,created,navigated,nativeCalls,woken,reloaded,injected,tabs,alarmCreates,sender,
    closeTab(id){for(const fn of listeners.removed)fn(id);},setNow(n){when=n;}};
}
test('existing conversation queue survives closure and new tab hydrates same state',async()=>{
  const h=harness();const original=state(A);
  const first=await h.message('cgpt-bg-hydrate',A,{state:original});
  assert.equal(first.ok,true);
  assert.equal(first.state.items[0].prompt,'Ready to send');
  const another=await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}},h.sender(A,99));
  assert.equal(another.ok,true);
  assert.equal(another.state.items.length,1);
  assert.equal(another.revision,first.revision);
  assert.equal(h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A].state.items.length,1);
});
test('a tab cannot modify a different host queue or overwrite a newer revision',async()=>{
  const h=harness();const initial=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const changed=state(A);changed.items[0].prompt='New content';
  const allowed=await h.message('cgpt-bg-update',A,{state:changed,revision:initial.revision});
  assert.equal(allowed.ok,true);
  const stale=await h.message('cgpt-bg-update',A,{state:state(A),revision:initial.revision});
  assert.equal(stale.error,'revision-conflict');
  const wrongOrigin=await h.message('cgpt-bg-update',A,
    {state:changed,revision:allowed.revision},{url:'https://evil.example/c/background-a',tab:{id:13}});
  assert.equal(wrongOrigin.error,'invalid-route');
  assert.equal((await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}})).state.items[0].prompt,'New content');
});
test('same-host different conversation cannot hydrate, edit, claim, or release another route',async()=>{
  const h=harness();
  const init=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const wrong=h.sender(B,44);
  for (const [type,extra] of [
    ['cgpt-bg-hydrate',{state:state(A)}],
    ['cgpt-bg-update',{state:state(A),revision:init.revision}],
    ['cgpt-bg-claim',{itemId:'q1',revision:init.revision}],
    ['cgpt-bg-review-release',{itemId:'q1'}]
  ]) {
    const reply=await h.message(type,A,extra,wrong);
    assert.equal(reply.error,'invalid-route',type+' must reject a different conversation on same host');
  }
  const actual=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  assert.equal(actual.revision,init.revision,'cross-chat attempts cannot mutate the store');
  assert.equal(actual.state.items[0].prompt,'Ready to send');
});

test('current tab URL authorizes same-route messages despite stale SPA frame URL and query',async()=>{
  const h=harness();
  const sender={url:A,tab:{id:87,url:B+'?model=auto#bottom'}};
  const valid=await h.message('cgpt-bg-hydrate',B,{state:state(B)},sender);
  assert.equal(valid.ok,true,'SPA History API switches are validated against current tab URL');
  const wrong=await h.message('cgpt-bg-hydrate',A,{state:state(A)},sender);
  assert.equal(wrong.error,'invalid-route','old document URL cannot authorize the previous chat');
  const missingUrl=await h.message('cgpt-bg-hydrate',B,{state:state(B)},
    {url:B,tab:{id:87}});
  assert.equal(missingUrl.error,'invalid-route','missing current-tab evidence fails closed');
});

test('only one tab can claim a native send and the pending checkpoint survives a crash',async()=>{
  const h=harness();const first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision});
  assert.equal(claim.ok,true);
  const second=await h.message('cgpt-bg-claim',A,
    {itemId:'q1',revision:claim.revision},h.sender(A,5));
  assert.equal(second.ok,false);
  const persisted=await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}},h.sender(A,7));
  assert.ok(persisted.state.items[0].sendPendingAt,'crash restores uncertain send as pending');
  const fake=await h.message('cgpt-bg-complete',A,
    {itemId:'q1',token:'not-the-token',state:{routeKey:A,items:[]}});
  assert.equal(fake.error,'claim-mismatch');
  const finished=state(A);finished.items[0].repeatRemaining=1;finished.items[0].sendPendingAt=0;
  const confirm=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:claim.token,state:finished});
  assert.equal(confirm.ok,true);
  assert.equal((await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}})).state.items[0].repeatRemaining,1);
  const consumed=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:confirm.revision});
  assert.equal(consumed.ok,true);
  const completed=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:consumed.token,
    state:{routeKey:A,items:[],modeConfigured:true}});
  assert.equal(completed.ok,true);
  assert.equal((await h.message('cgpt-bg-hydrate',A,{state:state(A)})).state.items.length,0,
    'stale tab must never reintroduce consumed work');
});
test('ambiguous native click cannot be unlocked for another send',async()=>{
  const h=harness();const first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision});
  assert.equal(claim.ok,true);
  const denied=await h.message('cgpt-bg-update',A,{state:state(A),revision:claim.revision},h.sender(A,88));
  assert.equal(denied.error,'locked');
  const reviewed=await h.message('cgpt-bg-review-release',A,{itemId:'q1'},h.sender(A,88));
  assert.equal(reviewed.error,'discard-required');
  const again=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:claim.revision},h.sender(A,88));
  assert.equal(again.error,'already-claimed-or-missing');
});
test('due Plan B in a closed conversation stays queued and never opens a Chrome session',async()=>{
  const h=harness({now:100_000,tabs:[{id:1,url:B,active:true}]});
  await h.message('cgpt-bg-hydrate',A,{state:state(A,{nextAt:85_000})});
  await h.message('cgpt-bg-hydrate',B,{state:state(B,{nextAt:140_000})});
  for(let attempt=0;attempt<4;attempt++) await h.alarm();
  assert.equal(h.created.length,0,'never create a tab or window for a closed ChatGPT chat');
  assert.equal(h.navigated.length,0,'never navigate the user’s unrelated open tab');
  assert.deepEqual(h.nativeCalls,[],'never invoke the removed native helper');
  assert.deepEqual(h.woken,[],'do not dispatch into another conversation');
  assert.equal(h.tabs[0].url,B);
  const saved=await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}});
  assert.equal(saved.state.items[0].prompt,'Ready to send','closed-chat work survives until manual reopening');
});

test('Plan A also never reopens a closed conversation',async()=>{
  const h=harness({now:100_000,tabs:[{id:1,url:B,active:true}]});
  await h.message('cgpt-bg-hydrate',A,{state:state(A,{planBEnabled:false})});
  await h.alarm();
  assert.equal(h.created.length,0);
  assert.equal(h.navigated.length,0);
  assert.deepEqual(h.nativeCalls,[]);
});









test('reopened tab may settle original tab claim only with new native user-turn evidence',async()=>{
 const h=harness();
 const initial=state(A);
 initial.items[0].repeatRemaining=2;
 initial.items[0].repeatTotal=2;
 initial.items[0].sendBaselineSignatures=['old-native-turn'];
 const first=await h.message('cgpt-bg-hydrate',A,{state:initial},h.sender(A,17));
 const claimed=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision,baselineSignatures:['old-native-turn']},h.sender(A,17));
 assert.equal(claimed.ok,true);
 const denied=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'old-native-turn'},h.sender(A,92));
 assert.equal(denied.ok,false,'historical matching user turn is not a receipt');
 const verified=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'new-native-turn-verified'},h.sender(A,92));
 assert.equal(verified.ok,true);
 assert.equal(verified.state.items[0].repeatRemaining,1);
 assert.equal(verified.state.items[0].sendPendingAt,0);
 assert.equal(verified.state.items[0].lastReceiptAt, 50_000);
 assert.equal('planBNextAt' in verified.state.items[0],false,'removed timed deadline never returns');
 const second=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'new-native-turn-verified'},h.sender(A,92));
 assert.equal(second.ok,false,'receipt cannot decrement repeat twice');
 const next=await h.message('cgpt-bg-claim',A,
   {itemId:'q1',revision:verified.revision},h.sender(A,92));
 assert.equal(next.ok,true,'real next repeat can proceed after verified recovery');
});

test('reopened tab can consume final repeat after verifying new native user turn',async()=>{
 const h=harness();const initial=state(A);initial.items[0].sendBaselineSignatures=[];initial.items[0].repeatRemaining=1;
 const first=await h.message('cgpt-bg-hydrate',A,{state:initial},h.sender(A,11));
 await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision},h.sender(A,11));
 const ack=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'verified-new-turn-2'},h.sender(A,44));
 assert.equal(ack.ok,true);
 assert.equal(ack.state.items.length,0);
 const reloaded=await h.message('cgpt-bg-hydrate',A,{state:state(A)},h.sender(A,55));
 assert.equal(reloaded.state.items.length,0,'old tabs cannot recreate verified completed work');
});



test('FIFO claims advance only after each prior item is confirmed',async()=>{
 const h=harness();
 const queued=state(A);queued.items.push({...queued.items[0],id:'q2',prompt:'Next FIFO message'});
 const init=await h.message('cgpt-bg-hydrate',A,{state:queued});
 const one=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:init.revision,baselineSignatures:[]},h.sender(A,1));
 assert.equal(one.ok,true);
 const blocked=await h.message('cgpt-bg-claim',A,{itemId:'q2',revision:one.revision,baselineSignatures:[]},h.sender(A,2));
 assert.equal(blocked.error,'not-head','even another tab cannot overtake the head');
 const afterFirst=JSON.parse(JSON.stringify(queued));
 afterFirst.items[0].repeatRemaining=1;
 const receiptOne=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:one.token,state:afterFirst},h.sender(A,1));
 assert.equal(receiptOne.ok,true);
 const stillBlocked=await h.message('cgpt-bg-claim',A,{itemId:'q2',revision:receiptOne.revision,baselineSignatures:[]},h.sender(A,2));
 assert.equal(stillBlocked.error,'not-head','a repeated first message retains first position');
 const again=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:receiptOne.revision,baselineSignatures:[]},h.sender(A,1));
 assert.equal(again.ok,true);
 const afterLast=JSON.parse(JSON.stringify(receiptOne.state));
 afterLast.items=afterLast.items.filter(item=>item.id!=='q1');
 const receiptLast=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:again.token,state:afterLast},h.sender(A,1));
 assert.equal(receiptLast.ok,true);
 const next=await h.message('cgpt-bg-claim',A,{itemId:'q2',revision:receiptLast.revision,baselineSignatures:[]},h.sender(A,2));
 assert.equal(next.ok,true,'second is eligible for a claim only after first is entirely consumed');
});

test('baseline checkpoint is atomic and old matching turn cannot settle an ambiguous send',async()=>{
 const h=harness();const original=state(A);original.items[0].sendBaselineSignatures=[];
 const init=await h.message('cgpt-bg-hydrate',A,{state:original});
 const rejected=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:init.revision,baselineSignatures:['']});
 assert.equal(rejected.error,'invalid-pre-send-evidence');
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:init.revision,
   baselineSignatures:['existing-matching-user-turn']});
 assert.equal(claim.ok,true);
 const hydrated=await h.message('cgpt-bg-hydrate',A,{state:state(A)},h.sender(A,12));
 assert.deepEqual(Array.from(hydrated.state.items[0].sendBaselineSignatures),['existing-matching-user-turn']);
 const old=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'existing-matching-user-turn'},h.sender(A,12));
 assert.equal(old.ok,false);
 const actual=await h.message('cgpt-bg-recover-ack',A,
   {itemId:'q1',signature:'fresh-matching-user-turn'},h.sender(A,12));
 assert.equal(actual.ok,true);
 assert.equal(actual.state.items[0].repeatRemaining,1);
});











test('coordinator without optional alarm APIs never opens browser tabs',async()=>{
  const h=harness();
  assert.equal(h.alarmCreates.length,0);
  await h.message('cgpt-bg-hydrate',A,{state:state(A,{nextAt:100})});
  await h.alarm();
  assert.equal(h.created.length,0);
  assert.equal(h.reloaded.length,0);
  assert.equal(h.woken.length,0);
  assert.equal(h.navigated.length,0);
  assert.deepEqual(h.nativeCalls,[]);
});


test('confirmed FIFO first send advances durable worker head without a timed-dispatch deadline',async()=>{
 const now=100000;
 const h=harness({now,tabs:[{id:1,url:A,active:true}]});
 const queued=state(A,{nextAt:now-1000});
 queued.planBTestMode=true;queued.items[0].repeatRemaining=1;queued.items[0].repeatTotal=1;
 queued.items.push({...queued.items[0],id:'q2',prompt:'Second message',repeatRemaining:1,
  planBNextAt:now-3000,sendPendingAt:0,planBPendingAt:0});
 const first=await h.message('cgpt-bg-hydrate',A,{state:queued});
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision});
 assert.equal(claim.ok,true);
 const after=state(A,{nextAt:0});after.planBTestMode=true;after.items=queued.items.slice(1);
 const complete=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:claim.token,state:after});
 assert.equal(complete.ok,true);
 const restored=await h.message('cgpt-bg-hydrate',A,{state:queued});
 assert.equal(restored.state.items[0].id,'q2');
 assert.equal(restored.state.items[0].planBNextAt,undefined,'removed timed mode must not reappear');
 assert.equal(restored.state.items[0].repeatRemaining,1);
 assert.equal(restored.state.items.length,1);
});

test('worker rejects a claim for queue item two before queue item one is confirmed',async()=>{
 const h=harness({now:100000,tabs:[{id:1,url:A,active:true}]});
 const queued=state(A);queued.items.push({...queued.items[0],id:'q2',prompt:'Later'});
 const hydrated=await h.message('cgpt-bg-hydrate',A,{state:queued});
 const second=await h.message('cgpt-bg-claim',A,{itemId:'q2',revision:hydrated.revision});
 assert.equal(second.error,'not-head','durable coordinator enforces FIFO even for stale tabs');
 const first=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:hydrated.revision});
 assert.equal(first.ok,true);
});

test('benign revision drift does not block an atomic FIFO send claim',async()=>{
 const h=harness(),first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const updated=state(A);updated.planBTestMode=true;
 const edited=await h.message('cgpt-bg-update',A,{state:updated,revision:first.revision},h.sender(A,99));
 assert.equal(edited.ok,true,'another tab may update benign scheduling metadata');
 const stale=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision,
  expectedPrompt:'Ready to send',expectedRemaining:2},h.sender(A,1));
 assert.equal(stale.ok,true,'atomic claim must not reject harmless revision drift');
 const duplicate=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:edited.revision,
  expectedPrompt:'Ready to send',expectedRemaining:2},h.sender(A,99));
 assert.equal(duplicate.ok,false,'real second claim is still excluded');
});

test('stale prompt must never be submitted after another tab edited the queued message',async()=>{
 const h=harness(),first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const edited=state(A);edited.items[0].prompt='Changed by owner';
 const update=await h.message('cgpt-bg-update',A,{state:edited,revision:first.revision});
 assert.equal(update.ok,true);
 const stale=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision,
  expectedPrompt:'Ready to send',expectedRemaining:2});
 assert.equal(stale.error,'queue-changed','stale queue text cannot be sent');
 const fresh=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision,
  expectedPrompt:'Changed by owner',expectedRemaining:2});
 assert.equal(fresh.ok,true,'current text may send even with a stale revision');
});

test('same queued message setting edits automatically rebase after benign revision drift',async()=>{
 const h=harness();const initial=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const first={...state(A),planAWaitSeconds:7};
 const a=await h.message('cgpt-bg-update',A,{state:first,revision:initial.revision},h.sender(A,11));
 assert.equal(a.ok,true);
 const second=state(A);second.items[0].repeatRemaining=1;
 const b=await h.message('cgpt-bg-update',A,{state:second,baseState:state(A),revision:initial.revision},h.sender(A,12));
 assert.equal(b.ok,true,'same-item setting revisions cannot permanently lock queue: '+JSON.stringify(b));
 const current=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 assert.equal(current.state.items[0].repeatRemaining,1);
 assert.equal(current.state.planAWaitSeconds,7,'rebase preserves concurrently updated delay');
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:initial.revision,
  expectedPrompt:'Ready to send',expectedRemaining:1});
 assert.equal(claim.ok,true,'updated queue still sends');
});

test('two tabs append distinct queued messages using stale revisions without losing any',async()=>{
 const h=harness(),base=state(A),first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const a=JSON.parse(JSON.stringify(base));a.items.push({...a.items[0],id:'add-a',prompt:'Added by tab A',sendPendingAt:0});a.queued=true;
 const b=JSON.parse(JSON.stringify(base));b.items.push({...b.items[0],id:'add-b',prompt:'Added by tab B',sendPendingAt:0});b.queued=true;
 const addedA=await h.message('cgpt-bg-update',A,{state:a,baseState:base,revision:first.revision},h.sender(A,1));
 assert.equal(addedA.ok,true);
 const addedB=await h.message('cgpt-bg-update',A,{state:b,baseState:base,revision:first.revision},h.sender(A,2));
 assert.equal(addedB.ok,true,'second append merges rather than resetting the queue');
 assert.deepEqual(Array.from(addedB.state.items,item=>String(item.id)),['q1','add-a','add-b']);
 const again=await h.message('cgpt-bg-update',A,{state:b,baseState:base,revision:first.revision},h.sender(A,2));
 assert.equal(again.ok,true);
 assert.deepEqual(Array.from(again.state.items,item=>String(item.id)),['q1','add-a','add-b'],'replay cannot duplicate an appended ID');
});

test('stale removal cannot resurrect a confirmed removed queue item',async()=>{
 const h=harness(),base=state(A);base.items[0].repeatRemaining=1;base.items[0].repeatTotal=1;
 const first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision});
 assert.equal(claim.ok,true);
 const done=await h.message('cgpt-bg-complete',A,{itemId:'q1',token:claim.token,
  state:{...base,items:[]}},h.sender(A,1));
 assert.equal(done.ok,true);
 const stale={...base,items:[...base.items,{...base.items[0],id:'later',prompt:'New work'}]};
 const conflict=await h.message('cgpt-bg-update',A,{state:stale,baseState:base,revision:first.revision},h.sender(A,99));
 assert.equal(conflict.ok,false);
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:base})).state.items.length,0);
});

test('atomic enqueue persists a new conversation even before its first hydrate',async()=>{
 const h=harness(),base=state(A);
 const entry={...base.items[0],id:'fresh-queue',prompt:'Queued before hydrate'};
 const result=await h.message('cgpt-bg-enqueue',A,{item:entry,
  fallbackState:{...base,items:[entry]}},h.sender(A,1));
 assert.equal(result.ok,true);
 const hydrated=await h.message('cgpt-bg-hydrate',A,{state:{routeKey:A,items:[]}},h.sender(A,2));
 assert.deepEqual(Array.from(hydrated.state.items,item=>item.prompt),['Queued before hydrate']);
 const repeated=await h.message('cgpt-bg-enqueue',A,{item:entry,fallbackState:base},h.sender(A,3));
 assert.equal(repeated.ok,true);
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:base})).state.items.length,1,
  'retries are idempotent');
});

test('atomic enqueue appends while another tab has a pending send claim',async()=>{
 const h=harness(),base=state(A),first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision},h.sender(A,1));
 assert.equal(claim.ok,true);
 const item={...base.items[0],id:'queued-during-send',prompt:'Do after current send'};
 const queued=await h.message('cgpt-bg-enqueue',A,{item,fallbackState:base},h.sender(A,2));
 assert.equal(queued.ok,true);
 assert.deepEqual(Array.from(queued.state.items,item=>item.prompt),['Ready to send','Do after current send']);
 assert.ok(queued.state.items[0].sendPendingAt,'inflight send checkpoint preserved');
 const second=await h.message('cgpt-bg-claim',A,{itemId:'queued-during-send',revision:queued.revision},h.sender(A,2));
 assert.equal(second.error,'not-head','new queued item cannot overtake claimed first');
});

test('retry of an already confirmed and removed atomic add never resends it',async()=>{
 const h=harness(),base=state(A);base.items=[];
 const entry={...state(A).items[0],id:'new-once',prompt:'Only once',repeatRemaining:1,repeatTotal:1};
 const staged=await h.message('cgpt-bg-enqueue',A,{item:entry,fallbackState:{...base,items:[entry]}});
 assert.equal(staged.ok,true);
 const claimed=await h.message('cgpt-bg-claim',A,{itemId:'new-once',revision:staged.revision});
 assert.equal(claimed.ok,true);
 const completed=await h.message('cgpt-bg-complete',A,{itemId:'new-once',token:claimed.token,
  state:{...base,items:[]}});
 assert.equal(completed.ok,true);
 const replay=await h.message('cgpt-bg-enqueue',A,{item:entry,fallbackState:{...base,items:[entry]}});
 assert.equal(replay.ok,true);assert.equal(replay.alreadyConsumed,true);
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:base})).state.items.length,0,
  'fully sent entry cannot be resurrected by pending enqueue recovery');
});

test('atomic Send now reorders an arbitrary item despite a newer settings revision',async()=>{
 const h=harness();const base=state(A);base.items.push({...base.items[0],id:'q2',prompt:'Send second now',planBNextAt:0});
 const first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const newer={...base,planAWaitSeconds:7};
 const update=await h.message('cgpt-bg-update',A,{state:newer,revision:first.revision},h.sender(A,2));
 assert.equal(update.ok,true);
 const id='send-now-test-one';
 const atomic=await h.message('cgpt-bg-request-send-now',A,{itemId:'q2',requestId:id},h.sender(A,1));
 assert.equal(atomic.ok,true,'atomically request manual send without stale revision');
 assert.deepEqual(Array.from(atomic.state.items,x=>x.id),['q2','q1']);
 assert.equal(atomic.state.planAWaitSeconds,7,'other tab setting retained');
 assert.ok(atomic.state.items[0].manualSendRequestedAt,'manual intent stored durably');
 const repeat=await h.message('cgpt-bg-request-send-now',A,{itemId:'q2',requestId:id},h.sender(A,1));
 assert.equal(repeat.ok,true);
 assert.equal(repeat.alreadyApplied,true,'same physical click cannot be applied twice');
 assert.equal(repeat.revision,atomic.revision,'no duplicate mutation on retry');
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q2',revision:first.revision,
  expectedPrompt:'Send second now',expectedRemaining:2},h.sender(A,1));
 assert.equal(claim.ok,true,'atomic Send now produces a claimable FIFO head');
 const blocked=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'q1',requestId:'send-now-next-two'},h.sender(A,2));
 assert.equal(blocked.ok,true,'second explicit Send now is accepted despite an older pending claim');
 assert.ok(blocked.state.items[0].manualSendRequestedAt,'second command is durably remembered');
 const replay=await h.message('cgpt-bg-request-send-now',A,{itemId:'q2',requestId:id},h.sender(A,2));
 assert.equal(replay.alreadyApplied,true,'same request remains idempotent even if native claim started');
});

test('atomic Send now rejects invalid routes and stale item IDs',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const forged=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'q1',requestId:'send-now-route-check'},h.sender(B,99));
 assert.equal(forged.error,'invalid-route');
 const stale=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'does-not-exist',requestId:'send-now-missing-check'});
 assert.equal(stale.error,'missing-item');
});

test('ambiguous receipt stays durable across reload and explicit unlock is rejected',async()=>{
 const h=harness();const original=state(A);
 original.items.push({...original.items[0],id:'other',prompt:'Next queued message',
  repeatRemaining:1,repeatTotal:1,sendPendingAt:0,planBPendingAt:0,planBNextAt:0});
 const base=await h.message('cgpt-bg-hydrate',A,{state:original});
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:base.revision});
 assert.equal(claim.ok,true);
 const reviewed=await h.message('cgpt-bg-review-release',A,{itemId:'q1'},h.sender(A,77));
 assert.equal(reviewed.error,'discard-required');
 const snapshot=await h.message('cgpt-bg-hydrate',A,{state:original});
 assert.deepEqual(Array.from(snapshot.state.items,i=>i.id),['q1','other']);
 assert.ok(snapshot.state.items[0].sendPendingAt);
 assert.equal(snapshot.state.items[1].prompt,'Next queued message');
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:snapshot.revision})).error,'already-claimed-or-missing');
});

test('P0: manual send may select a different item but never supersede an ambiguous same-item claim',async()=>{
 const h=harness(),base=state(A);
 base.items.push({...base.items[0],id:'q2',prompt:'Another follow-up',
  repeatRemaining:1,repeatTotal:1,planBNextAt:0});
 const first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const claimed=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:first.revision});
 assert.equal(claimed.ok,true);
 const immediate=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'q2',requestId:'send-now-new-immediate'},h.sender(A,2));
 assert.equal(immediate.ok,true,'other queued item dispatches even with recent old pending');
 assert.deepEqual(Array.from(immediate.state.items,x=>x.id),['q2','q1']);
 assert.ok(immediate.state.items[1].sendPendingAt,'older claim remains for separate item');
 const newClaim=await h.message('cgpt-bg-claim',A,
  {itemId:'q2',expectedPrompt:'Another follow-up',expectedRemaining:1},h.sender(A,2));
 assert.equal(newClaim.ok,true);
 const selected=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'q1',requestId:'send-now-older-again'},h.sender(A,3));
 assert.equal(selected.error,'already-claimed-or-missing');
 assert.ok(h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims.q1);
 assert.ok(h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims.q2);
});

test('P0: Plan-B due tick cannot replace an unconfirmed same-item claim',async()=>{
 const h=harness(),base=state(A,{nextAt:65000});
 const loaded=await h.message('cgpt-bg-hydrate',A,{state:base});
 const first=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:loaded.revision});
 assert.equal(first.ok,true);
 const notDue=await h.message('cgpt-bg-claim',A,{itemId:'q1',expectedPrompt:'Ready to send'});
 assert.equal(notDue.error,'already-claimed-or-missing');
 const saved=h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A];
 saved.state.items[0].planBNextAt=55_000;
 h.setNow(56_000);
 const again=await h.message('cgpt-bg-claim',A,{itemId:'q1',expectedPrompt:'Ready to send'});
 assert.equal(again.error,'already-claimed-or-missing');
 assert.equal(saved.claims.q1.token,first.token,'elapsed timer must not create another attempt');
 assert.equal(saved.state.items[0].repeatRemaining,2,'only the actual click decrements count');
});

test('P0: orphaned old claim does not block a different queued message',async()=>{
 const h=harness();const first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const saved=h.store['cgptLongChatLoader.backgroundQueues.v1'];
 saved.routes[A].claims.orphan={itemId:'orphan',tabId:77,claimedAt:1,token:'historical'};
 const requested=await h.message('cgpt-bg-request-send-now',A,
  {itemId:'q1',requestId:'send-now-orphan-claim'},h.sender(A,2));
 assert.equal(requested.ok,true,'orphaned claim cannot permanently disable the queue');
 assert.ok(h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A].claims.orphan,
  'do not erase uncertain receipt records as a side effect');
});

test('orphan handoff recovery cannot resurrect an active or completed migrated queue',async()=>{
  const h=harness();
  const paused={...state(A),pausedForHandoff:true};
  await h.message('cgpt-bg-hydrate',A,{state:paused});
  assert.equal((await h.message('cgpt-bg-check-orphan-handoff',A,{itemIds:['q1']})).ok,true);
  assert.equal((await h.message('cgpt-bg-check-orphan-handoff',A,{itemIds:['other']})).error,'queue-mismatch');
  assert.equal((await h.message('cgpt-bg-check-orphan-handoff',A,{itemIds:['q1']},h.sender(B))).error,'invalid-route');
  await h.message('cgpt-bg-hydrate',B,{state:state(B)});
  assert.equal((await h.message('cgpt-bg-check-orphan-handoff',A,{itemIds:['q1']})).error,'already-migrated');
  const registry=h.store['cgptLongChatLoader.backgroundQueues.v1'];
  registry.routes[B].state.items=[];
  registry.routes[B].completedItemIds=['q1'];
  assert.equal((await h.message('cgpt-bg-check-orphan-handoff',A,{itemIds:['q1']})).error,'already-migrated');
});

test('atomic handoff replaces an empty prehydrated target and never restores spent repeats',async()=>{
  const h=harness(), source=state(A,{planBEnabled:false});
  await h.message('cgpt-bg-hydrate',A,{state:source});
  await h.message('cgpt-bg-hydrate',B,{state:{routeKey:B,items:[]}});
  const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:source});
  assert.equal(prep.ok,true);assert.equal(prep.state.pausedForHandoff,true);
  const target={...source,routeKey:B,items:source.items.map(i=>({...i,routeKey:B}))};
  const commit={sourceRoute:A,ticket:prep.ticket,state:target};
  assert.equal((await h.message('cgpt-bg-handoff-commit',B,commit,h.sender(B,99))).error,'invalid-handoff-ticket');
  const result=await h.message('cgpt-bg-handoff-commit',B,commit);
  assert.equal(result.ok,true);assert.equal(result.state.pausedForHandoff,false);
  assert.equal(result.state.items[0].repeatRemaining,2);
  assert.equal((await h.message('cgpt-bg-hydrate',B,{state:{routeKey:B,items:[]}})).state.items.length,1);
  const sent=await h.message('cgpt-bg-click-first-commit',B,{attemptId:'click-handoff-proof',itemId:'q1',expectedPrompt:'Ready to send'});
  assert.equal(sent.state.items[0].repeatRemaining,1);
  const again=await h.message('cgpt-bg-handoff-commit',B,commit);
  assert.equal(again.state.items[0].repeatRemaining,1);
  const C=ROOT+'/c/third';
  assert.equal((await h.message('cgpt-bg-handoff-commit',C,{...commit,state:{...target,routeKey:C}})).error,'already-migrated');
  assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1'})).error,'handoff-source-frozen');
  assert.equal((await h.message('cgpt-bg-update',A,{state:source,revision:prep.revision})).error,'handoff-source-frozen');
});

// Production whole-second intervals use the existing minutes field; all worker
// accounting paths must retain fractional minutes and the full 24-hour range.
for(const [minutes,delay] of [[0.5,30000],[1440,86400000]]){
  test(`v1.9 interval ${minutes} minutes survives native click accounting`,async()=>{
    const now=50000;const h=harness({now});const original=state(A,{minutes,nextAt:now});
    const one=await h.message('cgpt-bg-hydrate',A,{state:original});assert.equal(one.ok,true);
    const committed=await h.message('cgpt-bg-click-first-commit',A,{attemptId:'click-duration-'+String(delay),itemId:'q1',expectedPrompt:'Ready to send'});
    assert.equal(committed.ok,true);assert.equal(committed.state.items[0].repeatRemaining,1);
    assert.equal(committed.state.items[0].planBNextAt,now+delay);
    const reviewed=await h.message('cgpt-bg-review-release',A,{itemId:'q1'});
    assert.equal(reviewed.error,'discard-required');
    assert.equal((await h.message('cgpt-bg-hydrate',A,{state:original})).state.items[0].planBNextAt,now+delay);
  });
}

test('authoritative edit pause rejects stale send claim and manual intent without mutation',async()=>{
  const h=harness();const initial=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const owner=await h.message('cgpt-bg-update',A,{state:{...initial.state,userPaused:true,reason:'user-edit:q1:owner'},revision:initial.revision},h.sender(A,1));
  assert.equal(owner.ok,true);
  const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:initial.revision,expectedPrompt:'Ready to send',expectedRemaining:2},h.sender(A,2));
  const manual=await h.message('cgpt-bg-request-send-now',A,{itemId:'q1',requestId:'send-now-stale-peer'},h.sender(A,2));
  const after=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  assert.equal(claim.ok,false,'delayed claim must not acquire during edit');
  assert.equal(manual.ok,false,'delayed manual intent must not override edit token');
  assert.equal(after.revision,owner.revision,'rejected actions must not mutate revision');
  assert.equal(after.state.reason,'user-edit:q1:owner');
  assert.equal(after.pending,false);
  assert.equal(after.state.items[0].repeatRemaining,2);
  const released=await h.message('cgpt-bg-update',A,{state:{...after.state,userPaused:false,reason:'user-edit-restored'},baseState:after.state,revision:after.revision},h.sender(A,1));
  assert.equal(released.ok,true);
  assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:released.revision},h.sender(A,2))).ok,true,'claim allowed after release');
});

test('late native click receipt preserves edit ownership and is idempotent after lost acknowledgment',async()=>{
  const h=harness();const initial=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
  const owner=await h.message('cgpt-bg-update',A,{state:{...initial.state,userPaused:true,reason:'user-edit:q1:owner'},revision:initial.revision},h.sender(A,1));
  assert.equal(owner.ok,true);
  const receipt={attemptId:'click-lost-ack-123',itemId:'q1',expectedPrompt:'Ready to send'};
  const first=await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,2));
  assert.equal(first.ok,true);
  assert.equal(first.state.items[0].repeatRemaining,1,'already initiated click accounted once');
  assert.equal(first.state.userPaused,true);
  assert.equal(first.state.reason,'user-edit:q1:owner','late receipt cannot erase edit ownership');
  const replay=await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,2));
  assert.equal(replay.alreadyApplied,true);
  assert.equal(replay.revision,first.revision);
  assert.equal(replay.state.items[0].repeatRemaining,1);
  assert.equal(replay.state.reason,'user-edit:q1:owner');
  const blocked=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:replay.revision},h.sender(A,2));
  assert.equal(blocked.ok,false);
});

test('direct native click claim is exclusive, rejects stale repeats and preserves attempt accounting',async()=>{
 const h=harness();const initial=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const args={itemId:'q1',directClick:true,manual:true,expectedPrompt:'Ready to send',expectedRemaining:2};
 const one=await h.message('cgpt-bg-claim',A,args,h.sender(A,1));
 assert.equal(one.ok,true);
 assert.equal((await h.message('cgpt-bg-claim',A,args,h.sender(A,2))).ok,false);
 assert.equal((await h.message('cgpt-bg-request-send-now',A,{itemId:'q1',requestId:'send-now-stale-peer'},h.sender(A,2))).ok,false);
 const receipt={itemId:'q1',attemptId:'click-direct-guard-001',expectedPrompt:'Ready to send',claimToken:one.token};
 assert.equal((await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,2))).ok,false);
 const done=await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,1));
 assert.equal(done.ok,true);assert.equal(done.state.items[0].repeatRemaining,1);
 assert.equal((await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,1))).alreadyApplied,true);
 assert.equal((await h.message('cgpt-bg-claim',A,args,h.sender(A,2))).ok,false);
 assert.equal((await h.message('cgpt-bg-claim',A,{...args,expectedRemaining:1},h.sender(A,2))).ok,true);
});

test('lost direct claim acknowledgment permits only originating attempt to cancel without decrement',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const args={itemId:'q1',directClick:true,manual:true,expectedPrompt:'Ready to send',expectedRemaining:2,attemptId:'click-lost-grant-123'};
 const grant=await h.message('cgpt-bg-claim',A,args,h.sender(A,1));
 assert.equal(grant.ok,true);
 // Deliberately discard the token, exactly as a lost grant response would.
 const cancel={itemId:'q1',attemptId:args.attemptId};
 assert.equal((await h.message('cgpt-bg-release',A,cancel,h.sender(A,2))).ok,false);
 assert.equal((await h.message('cgpt-bg-release',A,{...cancel,attemptId:'click-other-attempt-123'},h.sender(A,1))).ok,false);
 assert.equal((await h.message('cgpt-bg-release',A,cancel,h.sender(A,1))).ok,true);
 const after=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 assert.equal(after.pending,false);
 assert.equal(after.state.items[0].repeatRemaining,2);
 const next=await h.message('cgpt-bg-claim',A,{...args,attemptId:'click-next-grant-123'},h.sender(A,1));
 assert.equal(next.ok,true);
 assert.equal((await h.message('cgpt-bg-release',A,cancel,h.sender(A,1))).ok,false,'stale cancellation cannot release subsequent claim');
});
test('Goal V2: explicit preview, atomic queue, receipt + stable reply, bounded continuation, pause and replacement',async()=>{
  const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  const get=()=>h.message('cgpt-bg-workflow-get',A);
  let n=0;const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'goal-action-'+String(++n).padStart(4,'0'),version:(await get()).version,...extra});
  const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
  assert.equal((await act('arm')).workflow.status,'armed');
  let p=await act('submit',{...opts,text:'First objective',preview:true});assert.equal(p.ok,true);assert.match(p.prompt,/Deliver the requested outcome\./);assert.equal((await get()).state.items.length,0);
  let g=await act('submit',{...opts,text:'First objective'});assert.equal(g.ok,true);assert.equal(g.state.items.length,1);
  let id=g.workflow.pendingItemId;assert.equal(g.workflow.ready,false);
  assert.equal((await act('continue',opts)).ok,false);
  assert.equal((await h.message('cgpt-bg-click-first-commit',A,{itemId:id,attemptId:'click-abc123456'})).ok,false);
  assert.equal((await h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:id,turnKey:'assistant-first'})).ok,false);
  const deliver=async()=>{const q=await get();const item=q.state.items[0];const claim=await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1});assert.equal(claim.ok,true);
    const receipt=await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'user-receipt-'+n});assert.equal(receipt.ok,true);
    assert.equal((await get()).workflow.ready,false);
    const stable=await h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:item.id,turnKey:'assistant-'+n});assert.equal(stable.ok,true);return stable;};
  g=await deliver();assert.equal(g.workflow.ready,true);assert.equal(g.workflow.round,0);
  g=await act('continue',opts);assert.equal(g.workflow.round,0);assert.equal(g.workflow.pendingRound,1);assert.match(g.state.items[0].prompt,/Continue from the last verified result\./);assert.equal(g.workflow.promptVersion,"2");
  g=await deliver();assert.equal(g.workflow.round,1);
  assert.equal((await act('pause')).workflow.status,'paused');assert.equal((await act('continue',opts)).ok,false);
  assert.equal((await act('resume')).workflow.ready,true);
  g=await act('submit',{...opts,text:'New objective',replaceGoal:true});assert.equal(g.workflow.originalObjective,'First objective');assert.equal(g.workflow.pendingRevision.text,'New objective');
  g=await deliver();assert.equal(g.workflow.round,0);assert.equal(g.workflow.originalObjective,'New objective');assert.equal(g.workflow.priorDirectives.length,0);
  assert.equal((await act('complete')).workflow.status,'complete');
});
test('Goal V2 pending item and profile survive atomic handoff without a second queue',async()=>{
  const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  const get=route=>h.message('cgpt-bg-workflow-get',route);
  const action=async(action,actionId,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId,version:(await get(A)).version,...extra});
  await action('boost','goal-handoff-boost',{enabled:true,profile:'engineering'});
  await action('arm','goal-handoff-arm');
  const req={text:'Migrate objective',hostIdle:true,attachmentPresent:false};
  const queued=await action('submit','goal-handoff-submit',req);
  assert.equal(queued.ok,true);
  const dup=await action('submit','goal-handoff-submit',req);assert.equal(dup.ok,true);assert.equal(dup.state.items.length,1);
  const item=queued.state.items[0];
  assert.equal((await h.message('cgpt-bg-enqueue',A,{item:{...item,id:'b2-forged'}})).ok,false);
  const prepared=await h.message('cgpt-bg-handoff-prepare',A,{state:queued.state});assert.equal(prepared.ok,true);
  const result=await h.message('cgpt-bg-handoff-commit',B,{sourceRoute:A,ticket:prepared.ticket,state:{...prepared.state,routeKey:B,items:prepared.state.items.map(i=>({...i,routeKey:B}))}});
  assert.equal(result.ok,true);
  const dest=await get(B);assert.equal(dest.workflow.routeKey,B);assert.equal(dest.workflow.originalObjective,"Migrate objective");assert.equal(dest.workflow.pendingItemId,item.id);assert.equal(dest.boost.profile,'engineering');assert.equal(dest.state.items.length,1);
  assert.equal((await action('continue','goal-handoff-source',{hostIdle:true,attachmentPresent:false,draftPresent:false})).ok,false);
  const replay=await h.message('cgpt-bg-handoff-commit',B,{sourceRoute:A,ticket:prepared.ticket,state:{...prepared.state,routeKey:B}});
  assert.equal(replay.ok,true);assert.equal(replay.state.items.length,1);
});

test('unconfigured legacy worker queue migrates to after-reply without dropping claims or ambiguous receipt',async()=>{
  const h=harness(),legacy=state(A);
  delete legacy.modeConfigured;
  const old=structuredClone(legacy);old.items[0].sendPendingAt=45000;old.items[0].planBPendingAt=44000;
  h.store['cgptLongChatLoader.backgroundQueues.v1']={routes:{[A]:{state:old,revision:7,claims:{q1:{itemId:'q1',token:'claim',tabId:1}}}}};
  const hydrated=await h.message('cgpt-bg-hydrate',A,{state:legacy});
  assert.equal(hydrated.ok,true);
  assert.equal(hydrated.state.planBEnabled,undefined);
  assert.equal(hydrated.state.planAWaitSeconds,3);
  assert.equal(hydrated.state.items[0].sendPendingAt,45000);
  assert.equal(hydrated.state.items[0].planBPendingAt,undefined);
  assert.equal(hydrated.state.items[0].manualReviewRequired,true);
  assert.equal(hydrated.state.userPaused,true);
  assert.deepEqual([...hydrated.pendingItemIds],['q1']);
  assert.ok(hydrated.revision>7);
  const again=await h.message('cgpt-bg-hydrate',A,{state:legacy});
  assert.equal(again.revision,hydrated.revision);
  assert.equal(again.state.items[0].manualReviewRequired,true);
  const configured=await h.message('cgpt-bg-hydrate',B,{state:state(B)});
  assert.equal(configured.state.planBEnabled,undefined);
  assert.equal(configured.state.items[0].planBNextAt,undefined);
  assert.equal(configured.state.items[0].repeatRemaining,2);
});
test('authoritative enqueue rejects oversized combined snapshot without altering existing queue',async()=>{
  const h=harness();const q=state(A);q.items[0].prompt='x'.repeat(150000);
  assert.equal((await h.message('cgpt-bg-hydrate',A,{state:q})).ok,true);
  const item={...q.items[0],id:'q2',prompt:'y'.repeat(150000)};
  const r=await h.message('cgpt-bg-enqueue',A,{item,fallbackState:q});
  assert.equal(r.error,'queue-full');
  const after=await h.message('cgpt-bg-hydrate',A,{state:q});
  assert.equal(after.state.items.length,1);assert.equal(after.state.items[0].prompt.length,150000);
});

test('explicit timed first enqueue retains the supplied deadline',async()=>{
  const h=harness(),q=state(A),item=q.items[0];
  const initial={...q,items:[]};
  await h.message('cgpt-bg-hydrate',A,{state:initial});
  const r=await h.message('cgpt-bg-enqueue',A,{item,fallbackState:initial});
  assert.equal(r.ok,true);assert.equal(r.state.items[0].planBNextAt,60000);
  assert.equal(r.state.planBEnabled,true);
});

test('Pinned Goal preserves verbatim original through steering, 50 receipt-confirmed rounds, explicit edit and stale peer conflict',async()=>{
  const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  const get=()=>h.message('cgpt-bg-workflow-get',A);
  let n=0;const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'pinned-goal-'+String(++n).padStart(4,'0'),version:(await get()).version,...extra});
  const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
  const original="  Ziel: Qualität 🇩🇪\n  dòng thứ hai\nFINAL-SENTINEL  ";
  await act('arm');let g=await act('submit',{...opts,text:original});assert.equal(g.workflow.originalObjective,original);
  const deliver=async()=>{const item=(await get()).state.items[0];
    assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
    assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'pinned-user-'+n})).ok,true);
    const stable=await h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:item.id,turnKey:'pinned-assistant-'+n});
    assert.equal(stable.ok,true);return stable;};
  assert.equal((await act('edit',{text:'forbidden pending change'})).ok,false);
  g=await deliver();assert.equal(g.workflow.originalObjective,original);
  for(let i=1;i<=50;i++){
    g=await act('continue',opts);assert.equal(g.ok,true);assert.equal(g.workflow.originalObjective,original);assert.equal(g.workflow.round,i-1);
    g=await deliver();assert.equal(g.workflow.round,i);assert.equal(g.workflow.originalObjective,original);
    if(i===25){g=await act('submit',{...opts,text:'Refine the implementation'});assert.equal(g.workflow.originalObjective,original);
      g=await deliver();assert.equal(g.workflow.round,25);assert.equal(g.workflow.originalObjective,original);}
  }
  assert.equal((await act('continue',opts)).ok,false);
  const old=(await get()).version;
  const edited="  Edited objective\n新目标\n";
  assert.equal((await act('edit',{text:edited})).error,'native-revision-required');
  g=await act('edit-begin');assert.equal(g.ok,true);
  const token=g.workflow.editToken;
  assert.equal((await act('revise',{...opts,text:'stale peer',editToken:token,version:old})).error,'workflow-conflict');
  g=await act('revise',{...opts,text:edited,editToken:token});assert.equal(g.ok,true);
  assert.equal(g.workflow.originalObjective,original);assert.equal(g.state.items.length,1);
  g=await deliver();assert.equal(g.workflow.originalObjective,edited);assert.equal(g.workflow.round,50);
  assert.equal((await get()).workflow.originalObjective,edited);
  assert.equal((await act('continue',opts)).ok,false);
});

test('Goal V3 bounded machine control: exact token, unknown stops, confirmed receipt, ten-message ceiling',async()=>{
 for(const outcome of ['CONTINUE','COMPLETE','BLOCKED','WRONG-TOKEN','MISSING']){
  const h=harness({now:50000});await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  let v=await h.message('cgpt-bg-workflow-get',A),seq=0;
  const act=async(action,extra={})=>{v=await h.message('cgpt-bg-workflow-action',A,{action,version:v.version,actionId:'wire-test-'+String(++seq).padStart(8,'0'),...extra});return v;};
  const opts={hostIdle:true,draftPresent:false,attachmentPresent:false};
  await act('arm',{automatic:true});const objective='  Prüfe ÄÖÜ \nNo machine-readable status markers or private reasoning.  ';
  await act('submit',{...opts,text:objective});
  assert.equal(v.workflow.originalObjective,objective);
  assert.ok(v.state.items[0].prompt.includes(JSON.stringify(objective)));
  for(let round=1;round<=(outcome==='CONTINUE'?10:1);round++){
   assert.equal(v.workflow.sentCount,round);const id=v.workflow.pendingItemId;
   assert.equal(v.workflow.goalStopOnly,true);assert.match(v.state.items[0].prompt,/\[GOAL_ACHIEVED\]/);assert.match(v.state.items[0].prompt,/\[GOAL_BLOCKED\]/);assert.doesNotMatch(v.state.items[0].prompt,/Outcome: Continue/);
   const claim=await h.message('cgpt-bg-claim',A,{itemId:id,source:'manual',expectedPrompt:v.state.items[0].prompt,expectedRemaining:1,expectedReceiptAt:0,baselineSignatures:[]});
   assert.equal(claim.ok,true);assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:id,signature:'auto-receipt-'+round})).ok,true);
   v=await h.message('cgpt-bg-workflow-get',A);
   await act('stable',{itemId:id,turnKey:'assistant-'+round,...(outcome==='MISSING'?{}:{goalToken:outcome==='WRONG-TOKEN'?'b2-stale-token':id,goalStatus:outcome==='WRONG-TOKEN'?'CONTINUE':outcome})});
   if(round<10&&outcome==='CONTINUE'){assert.equal(v.workflow.ready,true);await act('continue',opts);assert.equal(v.ok,true);}
  }
  assert.equal(v.workflow.status,outcome==='CONTINUE'?'limit':outcome==='COMPLETE'?'complete':'blocked');
  assert.equal(v.workflow.ready,false);assert.equal(v.state.items.length,0);
  const rejected=await h.message('cgpt-bg-workflow-action',A,{action:'continue',version:v.version,actionId:'rejected-continue-123',...opts});assert.equal(rejected.ok,false);
 }
});

test('Boost profiles choose distinct full outgoing templates, preserve exact user text and do not mutate queued prompts',async()=>{
 const h=harness();const profiles=['adaptive','engineering','research','product','writing','business','custom'];
 const original='  Prüfe "A" \n tiếng Việt ✓  ';const templates=new Set();
 for(const profile of profiles){
  const route=ROOT+'/c/boost-profile-'+profile;
  await h.message('cgpt-bg-hydrate',route,{state:{...state(route),items:[],planBEnabled:false}});
  let v=await h.message('cgpt-bg-workflow-action',route,{action:'boost',version:0,actionId:'boost-enable-'+profile,enabled:true,profile});
  assert.equal(v.ok,true);assert.equal(v.boost.profile,profile);
  v=await h.message('cgpt-bg-workflow-action',route,{action:'submit',version:v.version,actionId:'boost-submit-'+profile,text:original,hostIdle:true,attachmentPresent:false});
  assert.equal(v.ok,true);const prompt=v.state.items[0].prompt;
  const marker='Please address the following request:\n';const pos=prompt.indexOf(marker);assert.ok(pos>0);const protocol=prompt.slice(0,pos),encoded=prompt.slice(pos+marker.length);
  assert.equal(encoded,original);assert.doesNotMatch(protocol,/SB11|ChatAutoRun|TurnRelay|OPERATING PROTOCOL|SELECTED PROFILE|ROLE LIBRARY|DOMAIN SKILLS|ADAPTIVE ROUTING/i);
  assert.match(protocol,/Focus on the result the user asked for/);
  templates.add(protocol);
  const changed=await h.message('cgpt-bg-workflow-action',route,{action:'boost',version:v.version,actionId:'boost-change-'+profile,enabled:true,profile:profile==='engineering'?'research':'engineering'});
  assert.equal(changed.error,'boost-locked-for-chat');assert.equal((await h.message('cgpt-bg-workflow-get',route)).state.items[0].prompt,prompt);
 }
 assert.equal(templates.size,profiles.length);
});

test('new-chat mode bootstrap is atomic, idempotent, route-scoped and cannot overwrite a peer',async()=>{
 const h=harness();const init=route=>h.message('cgpt-bg-hydrate',route,{state:{...state(route),items:[],planBEnabled:false}});
 await init(A);await init(B);
 const opts={action:'bootstrap',version:0,actionId:'new-chat-mode-123456',enabled:true,profile:'engineering',arm:true,automatic:true};
 assert.equal((await h.message('cgpt-bg-workflow-action',A,opts,h.sender(B))).ok,false);
 const v=await h.message('cgpt-bg-workflow-action',A,opts);
 assert.equal(v.ok,true);assert.equal(v.boost.profile,'engineering');assert.equal(v.workflow.status,'armed');assert.equal(v.workflow.promptVersion,'3');assert.equal(v.state.items.length,0);
 assert.equal((await h.message('cgpt-bg-workflow-action',A,opts)).ok,true);
 assert.equal((await h.message('cgpt-bg-workflow-action',A,{...opts,version:v.version,actionId:'new-chat-mode-456789'})).error,'destination-mode-conflict');
 assert.equal((await h.message('cgpt-bg-workflow-get',B)).workflow,null);
 assert.equal((await h.message('cgpt-bg-workflow-get',B)).boost,null);
});
test('paused Goal V3 settles terminal outcome on resume without extra sends',async()=>{
 for(const outcome of ['COMPLETE','BLOCKED','CONTINUE']){
  const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  let version=0,seq=0;
  const act=async(action,extra={})=>{const r=await h.message('cgpt-bg-workflow-action',A,{action,version,actionId:'pause-goal-'+String(++seq).padStart(8,'0'),...extra});assert.equal(r.ok,true,JSON.stringify(r));version=r.version;return r;};
  await act('arm',{automatic:true});
  const s=await act('submit',{text:'objective',hostIdle:true,attachmentPresent:false}),item=s.state.items[0];
  assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
  assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'paused-goal-receipt'})).ok,true);
  version=(await h.message('cgpt-bg-workflow-get',A)).version;
  await act('pause');await act('stable',{itemId:item.id,turnKey:'paused-assistant',goalToken:item.id,goalStatus:outcome});
  const resumed=await act('resume');
  assert.equal(resumed.workflow.status,outcome==='COMPLETE'?'complete':outcome==='BLOCKED'?'blocked':'active');
  assert.equal(resumed.workflow.ready,outcome==='CONTINUE');assert.equal(resumed.state.items.length,0);
 }
});

test('first native root submission composes once and adopts only exact receipt on permanent route',async()=>{
 const h=harness(),root=ROOT+'/';
 const config={route:root,actionId:'root-submit-mode-00001',text:'  Prüfe ÄÖÜ\n✓  ',enabled:true,profile:'engineering',arm:true,automatic:true};
 const prepared=await h.message('cgpt-bg-root-mode-prepare',root,config);
 assert.equal(prepared.ok,true);assert.equal(prepared.prompt.split('When working with existing software').length,2);
 assert.ok(prepared.prompt.includes('Outcome: Continue ('+config.actionId+')'));assert.ok(prepared.prompt.includes(JSON.stringify(config.text)));
 assert.equal((await h.message('cgpt-bg-root-mode-prepare',root,config,h.sender(A))).ok,false);
 assert.equal((await h.message('cgpt-bg-root-mode-prepare',root,config,h.sender(root+'?temporary-chat=true'))).ok,false);
 await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 const receipt={...config,route:A,action:'bootstrap',version:0,rootReceipt:{prompt:prepared.prompt,userSignature:'root-user-id'}};
 assert.equal((await h.message('cgpt-bg-workflow-action',A,{...receipt,rootReceipt:{...receipt.rootReceipt,prompt:'wrong'}})).error,'invalid-root-receipt');
 const adopted=await h.message('cgpt-bg-workflow-action',A,receipt);
 assert.equal(adopted.ok,true);assert.equal(adopted.workflow.originalObjective,config.text);assert.equal(adopted.workflow.lastReceipt,'confirmed');assert.equal(adopted.workflow.sentCount,1);assert.equal(adopted.workflow.lastItemId,'b2-'+config.actionId);assert.equal(adopted.state.items.length,0);
 assert.equal((await h.message('cgpt-bg-workflow-action',A,receipt)).ok,true);
 const done=await h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:adopted.workflow.lastItemId,turnKey:'root-assistant',goalToken:adopted.workflow.lastItemId,goalStatus:'COMPLETE'});
 assert.equal(done.workflow.status,'complete');assert.equal(done.state.items.length,0);
});

test('terminal-only root Goal summary is receipt-bound, durable, and absent summary falls back to original objective',async()=>{
 for(const present of [true,false]){
  const h=harness(),root=ROOT+'/',objective='Finish the tests, preserve every user constraint, deploy only when verified.';
  const config={route:root,actionId:'root-summary-mode-00001',text:objective,enabled:false,profile:'adaptive',arm:true,automatic:true,goalStopOnly:true};
  const prepared=await h.message('cgpt-bg-root-mode-prepare',root,config);
  assert.equal(prepared.ok,true);assert.match(prepared.prompt,/GOAL_SUMMARY/);
  await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  const receipt={...config,route:A,action:'bootstrap',version:0,rootReceipt:{prompt:prepared.prompt,userSignature:'root-user-id'}};
  const adopted=await h.message('cgpt-bg-workflow-action',A,receipt);
  assert.equal(adopted.ok,true);assert.equal(adopted.workflow.goalStopOnly,true);
  assert.equal(adopted.workflow.goalSummaryRequestItemId,adopted.workflow.lastItemId);
  const proof={user:'root-user',assistant:'root-answer',assistantId:'root-assistant'};
  const summary='Finish tests and verified deployment while preserving user constraints.';
  const done=await h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:adopted.workflow.lastItemId,turnKey:proof.assistantId,proof,goalToken:adopted.workflow.lastItemId,goalStatus:'CONTINUE',...(present?{goalSummary:summary}:{})});
  assert.equal(done.workflow.ready,true);assert.equal(done.workflow.goalSummary,present?summary:undefined);
  assert.equal(done.workflow.goalSummaryRequestItemId,undefined);assert.equal(done.workflow.originalObjective,objective);
  const reopened=harness({initialStore:h.store});
  const follow=await reopened.message('cgpt-bg-workflow-action',A,{action:'continue',actionId:'root-summary-continue-00001',version:done.version,hostIdle:true,draftPresent:false,attachmentPresent:false,autoProof:proof});
  assert.equal(follow.ok,true);assert.ok(follow.state.items[0].prompt.startsWith('[GOAL_SUMMARY]'+(present?summary:objective)+'[/GOAL_SUMMARY]\n\n'));
  assert.equal(follow.state.items[0].prompt.split('[GOAL_SUMMARY]').length,2);
 }
});

test('frozen rollover source rejects delayed peer mutation and preserves exact transfer',async()=>{
 const h=harness(),source=state(A,{planBEnabled:false});
 await h.message('cgpt-bg-hydrate',A,{state:source});
 const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:source});
 assert.equal(prep.ok,true);
 const late={...source.items[0],id:'late-peer-add',prompt:'late peer draft'};
 assert.equal((await h.message('cgpt-bg-enqueue',A,{item:late},h.sender(A,44))).error,'handoff-source-frozen');
 assert.equal((await h.message('cgpt-bg-update',A,{state:{...prep.state,items:[...prep.state.items,late]},revision:prep.revision},h.sender(A,44))).error,'handoff-source-frozen');
 assert.equal((await h.message('cgpt-bg-click-first-commit',A,{attemptId:'click-stale-handoff-1',itemId:'q1',expectedPrompt:'Ready to send'})).error,'handoff-source-frozen');
 const result=await h.message('cgpt-bg-handoff-commit',B,{sourceRoute:A,ticket:prep.ticket,state:{...prep.state,routeKey:B,items:prep.state.items.map(i=>({...i,routeKey:B}))}});
 assert.equal(result.ok,true);assert.equal(result.state.items.length,1);
 assert.equal(result.state.items[0].repeatRemaining,2);
 assert.equal((await h.message('cgpt-bg-enqueue',A,{item:late})).error,'handoff-source-frozen');
});
test('auto continuation is tied to settled user and assistant proof at enqueue and claim',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 let v=0,n=0;
 const act=async(action,extra={})=>{const r=await h.message('cgpt-bg-workflow-action',A,{action,version:v,actionId:'goal-proof-'+String(++n).padStart(8,'0'),...extra});if(r.ok)v=r.version;return r;};
 await act('arm',{automatic:true});let s=await act('submit',{text:'Verified objective',hostIdle:true,attachmentPresent:false});
 const item=s.state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'first-user-id'})).ok,true);
 v=(await h.message('cgpt-bg-workflow-get',A)).version;
 const proof={user:'user-1:20:hash1',assistant:'assistant-1:40:hash2',assistantId:'assistant-1'};
 const stable=await act('stable',{itemId:item.id,turnKey:proof.assistantId,goalToken:item.id,goalStatus:'CONTINUE',proof});
 assert.equal(stable.workflow.ready,true);
 const next={hostIdle:true,attachmentPresent:false,draftPresent:false};
 assert.equal((await act('continue',{...next,autoProof:{...proof,assistant:'edited'}})).error,'stale-goal-proof');
 s=await act('continue',{...next,autoProof:proof});assert.equal(s.ok,true);
 const continuation=s.state.items[0];assert.deepEqual(JSON.parse(JSON.stringify(continuation.goalBasis)),proof);
 const bad={...s.state,items:[{...continuation,goalBasis:undefined}]};
 assert.equal((await h.message('cgpt-bg-update',A,{state:bad,revision:s.revision})).error,'locked');
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:continuation.id,goalProof:{...proof,user:'edited'}})).error,'stale-goal-proof');
 const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:s.state});assert.equal(prep.ok,true);
 const moved=await h.message('cgpt-bg-handoff-commit',B,{sourceRoute:A,ticket:prep.ticket,state:{...prep.state,routeKey:B,items:prep.state.items.map(i=>({...i,routeKey:B}))}});
 assert.equal(moved.ok,true);assert.equal((await h.message('cgpt-bg-workflow-get',B)).workflow.status,'paused');
 assert.equal((await h.message('cgpt-bg-claim',B,{itemId:continuation.id,goalProof:proof})).error,'mode-blocked');
});

test('paused ordinary queue cannot be claimed by a delayed peer or iframe',async()=>{
 const h=harness(),initial=state(A,{planBEnabled:false});initial.userPaused=true;
 const first=await h.message('cgpt-bg-hydrate',A,{state:initial});
 assert.equal(first.ok,true);
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1'},h.sender(A,22))).error,'queue-paused');
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:initial},{...h.sender(A,22),frameId:3})).error,'invalid-route');
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:initial},h.sender(A+'?temporary-chat=true',22))).error,'invalid-route');
 assert.equal((await h.message('cgpt-bg-hydrate',A,{state:initial})).state.items[0].repeatRemaining,2);
});
test('legacy single claim survives hydration; ordinary second item cannot bypass FIFO without explicit override',async()=>{
 const h=harness(),original=state(A,{nextAt:100000});original.items[0].sendPendingAt=40000;
 original.items[0].sendPendingRoute=A;original.items.push({...original.items[0],id:'second-due',sendPendingAt:0,sendPendingRoute:'',repeatRemaining:1});
 await h.message('cgpt-bg-hydrate',A,{state:original});
 const reg=h.store['cgptLongChatLoader.backgroundQueues.v1'];reg.routes[A].claim={itemId:'q1',tabId:11,token:'old',claimedAt:40000};
 const loaded=await h.message('cgpt-bg-hydrate',A,{state:original},h.sender(A,22));
 assert.equal(loaded.pending,true);assert.ok(loaded.pendingItemIds.includes('q1'));
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'second-due'},h.sender(A,22))).error,'not-head');
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1'},h.sender(A,22))).error,'already-claimed-or-missing');
 assert.equal(loaded.state.items.length,2);
});

test('explicit plain capture is mode-version fenced, yet accepted retries survive later Boost activation',async()=>{
 const h=harness(),initial={...state(A,{planBEnabled:false}),items:[]};
 await h.message('cgpt-bg-hydrate',A,{state:initial});
 const item={...state(A).items[0],id:'plain-capture-ack-1',prompt:'  exact\ntext  ',repeatRemaining:1,repeatTotal:1};
 const request={item,expectedModeVersion:0,fallbackState:initial};
 const accepted=await h.message('cgpt-bg-enqueue',A,request);assert.equal(accepted.ok,true);
 const boost=await h.message('cgpt-bg-workflow-action',A,{action:'boost',actionId:'boost-peer-00001',version:0,enabled:true,profile:'engineering'},h.sender(A,44));assert.equal(boost.ok,true);
 const replay=await h.message('cgpt-bg-enqueue',A,request);assert.equal(replay.ok,true);assert.equal(replay.state.items.length,1);assert.equal(replay.state.items[0].prompt,item.prompt);
 const next={...request,item:{...item,id:'plain-capture-ack-2'}};
 assert.equal((await h.message('cgpt-bg-enqueue',A,next)).error,'workflow-conflict');
 assert.equal((await h.message('cgpt-bg-enqueue',A,{...next,expectedModeVersion:boost.version})).error,'workflow-conflict');
 assert.equal((await h.message('cgpt-bg-workflow-get',A)).state.items.length,1);
});

test('immediate ordinary pause after enqueue rebases without deleting peer additions',async()=>{
 const h=harness(),base={...state(A,{planBEnabled:false}),items:[],queued:false,userPaused:false};
 const first=await h.message('cgpt-bg-hydrate',A,{state:base});
 const item={...state(A).items[0],planBNextAt:0};
 const own=await h.message('cgpt-bg-enqueue',A,{item,fallbackState:base});
 assert.equal(own.ok,true);
 const peer=await h.message('cgpt-bg-enqueue',A,{item:{...item,id:'peer-add'}},h.sender(A,22));
 assert.equal(peer.ok,true);
 const paused=await h.message('cgpt-bg-update',A,{state:{...base,items:[item],queued:true,userPaused:true,reason:'user-paused'},baseState:base,revision:first.revision});
 assert.equal(paused.ok,true,JSON.stringify(paused));
 assert.equal(paused.state.userPaused,true);assert.equal(paused.state.items.length,2);
 const stale=await h.message('cgpt-bg-update',A,{state:{...base,items:[item],queued:true,userPaused:false,reason:'user-resumed'},baseState:base,revision:first.revision},h.sender(A,22));
 assert.equal(stale.ok,false);assert.equal((await h.message('cgpt-bg-hydrate',A,{state:base})).state.userPaused,true);
});

test('DL03 revision remains pending until verified receipt; paused activation is preserved',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A,{planBEnabled:false}),items:[]}});
 const get=()=>h.message('cgpt-bg-workflow-get',A);
 let n=0;const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'goal-revision-'+String(++n).padStart(4,'0'),version:(await get()).version,...extra});
 const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
 const receipt=async()=>{const item=(await get()).state.items[0];assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'receipt-'+n})).ok,true);return item.id;};
 await act('arm',{automatic:true});await act('submit',{...opts,text:'old objective'});const id=await receipt();
 await act('stable',{itemId:id,turnKey:'assistant-one',goalToken:id,goalStatus:'CONTINUE'});
 await act('pause');let edit=await act('edit-begin');assert.equal(edit.ok,true);const token=edit.workflow.editToken;
 assert.equal((await act('resume')).error,'goal-edit-in-progress');
 assert.equal((await act('edit-cancel',{editToken:'wrong'})).ok,false);
 assert.equal((await act('edit-cancel',{editToken:token})).ok,true);
 edit=await act('edit-begin');const revised='001  Unicode ✓\n\n100 final  ';
 const req={...opts,text:revised,editToken:edit.workflow.editToken,actionId:'goal-revision-explicit',version:edit.version};
 const pending=await act('revise',req);assert.equal(pending.ok,true,JSON.stringify(pending));
 assert.equal(pending.workflow.originalObjective,'old objective');
 assert.equal(pending.workflow.pendingRevision.text,revised);assert.equal(pending.workflow.status,'paused');
 assert.equal((await act('revise',req)).state.items.length,1);
 assert.equal((await act('resume')).error,'goal-revision-pending');
 await receipt();const confirmed=await get();
 assert.equal(confirmed.workflow.originalObjective,revised);assert.equal(confirmed.workflow.status,'paused');
 assert.equal(confirmed.workflow.objectiveRevision,1);assert.equal(confirmed.workflow.pendingRevision,undefined);
 assert.equal(confirmed.state.items.length,0);
});

test('explicit replacement cannot commit before receipt or silently activate paused Goal',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A,{planBEnabled:false}),items:[]}});
 const get=()=>h.message('cgpt-bg-workflow-get',A);
 let n=0;const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'goal-replace-'+String(++n).padStart(4,'0'),version:(await get()).version,...extra});
 const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
 await act('arm');await act('submit',{...opts,text:'original'});
 const first=(await get()).state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:first.id,expectedPrompt:first.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:first.id,signature:'receipt-first'})).ok,true);
 await act('stable',{itemId:first.id,turnKey:'assistant-first'});await act('pause');
 const req={...opts,text:'replacement ✓\nfinal  ',replaceGoal:true,actionId:'goal-replace-explicit'};
 const next=await act('submit',req);
 assert.equal(next.ok,true);assert.equal(next.workflow.originalObjective,'original');assert.equal(next.workflow.status,'paused');
 assert.equal((await act('submit',req)).state.items.length,1);
 assert.equal((await act('resume')).error,'goal-revision-pending');
 const item=next.state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await get()).workflow.originalObjective,'original');
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'receipt-revision'})).ok,true);
 assert.equal((await get()).workflow.originalObjective,req.text);assert.equal((await get()).workflow.status,'paused');
});

test('Goal edit owner closure unlocks only unsent edit; ambiguous revision keeps its claim and exact text',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A,{planBEnabled:false}),items:[]}});
 const get=()=>h.message('cgpt-bg-workflow-get',A);
 let n=0;const act=async(action,extra={},tab=1)=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'goal-owner-'+String(++n).padStart(6,'0'),version:(await get()).version,...extra},h.sender(A,tab));
 const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
 await act('arm');await act('submit',{...opts,text:'original'});
 const first=(await get()).state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:first.id})).ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:first.id,signature:'receipt-first'})).ok,true);
 await act('stable',{itemId:first.id,turnKey:'assistant-first'});
 const edit=await act('edit-begin');assert.equal(edit.workflow.editOwnerTabId,1);
 assert.equal((await act('edit-cancel',{editToken:edit.workflow.editToken},2)).error,'edit-token-conflict');
 h.closeTab(2);assert.equal((await get()).workflow.editToken,edit.workflow.editToken);
 h.closeTab(1);const unlocked=await get();assert.equal(unlocked.workflow.editToken,undefined);assert.equal(unlocked.workflow.originalObjective,'original');assert.equal(unlocked.workflow.status,'active');
 assert.equal((await act('revise',{...opts,text:'stale',editToken:edit.workflow.editToken})).ok,false);
 const peer=await act('edit-begin',{},2);assert.equal(peer.ok,true);
 const revised='Exact revised ✓\nfinal  ';
 const pending=await act('revise',{...opts,text:revised,editToken:peer.workflow.editToken},2);
 assert.equal(pending.ok,true);const item=pending.state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id},h.sender(A,2))).ok,true);
 h.closeTab(2);let v=await get();assert.equal(v.workflow.pendingRevision.text,revised);
 assert.equal(v.workflow.originalObjective,'original');assert.equal(v.state.items.length,1);
 assert.equal((await h.message('cgpt-bg-review-release',A,{itemId:item.id})).error,'discard-required');
 assert.equal((await h.message('cgpt-bg-update',A,{revision:v.revision,state:{...v.state,items:[]}})).error,'revision-receipt-required');
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id})).ok,false);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'late-revision-receipt'})).ok,true);
 v=await get();assert.equal(v.workflow.originalObjective,revised);assert.equal(v.workflow.pendingRevision,undefined);assert.equal(v.state.items.length,0);
});

test('DL05 worker rejects invalid repeat mutations without changing state',async()=>{
 const h=harness();const first=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 for(const n of [0,-1,51,100,1.5,null,'50']){
  const changed=JSON.parse(JSON.stringify(first.state));changed.items[0].repeatRemaining=n;changed.items[0].repeatTotal=n;
  const result=await h.message('cgpt-bg-update',A,{state:changed,revision:first.revision});assert.equal(result.ok,false,`invalid ${n}`);
  const item={...first.state.items[0],id:'bad-'+String(n),repeatRemaining:n,repeatTotal:n};
  assert.equal((await h.message('cgpt-bg-enqueue',A,{item,fallbackState:first.state})).ok,false);
 }
 const unchanged=await h.message('cgpt-bg-hydrate',A,{state:state(A)});assert.equal(unchanged.state.items[0].repeatRemaining,2);assert.equal(unchanged.revision,first.revision);
 const changed=JSON.parse(JSON.stringify(first.state));changed.items[0].repeatRemaining=50;changed.items[0].repeatTotal=50;
 assert.equal((await h.message('cgpt-bg-update',A,{state:changed,revision:first.revision})).ok,true);
});
test('DL05 legacy oversize hydrate is bounded and idempotent',async()=>{
 const h=harness();const legacy=state(A);legacy.items[0].repeatRemaining=100;legacy.items[0].repeatTotal=100;
 const first=await h.message('cgpt-bg-hydrate',A,{state:legacy});assert.equal(first.ok,true);assert.equal(first.state.items[0].repeatRemaining,50);assert.equal(first.state.items[0].repeatTotal,50);
 const next=await h.message('cgpt-bg-hydrate',A,{state:legacy});assert.equal(next.revision,first.revision);assert.equal(next.state.items[0].repeatRemaining,50);
});

test('FR-T01 atomic clear is revision fenced and preserves route settings',async()=>{
 const h=harness();const a=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const changed={...a.state,planAWaitSeconds:15};
 const update=await h.message('cgpt-bg-update',A,{state:changed,revision:a.revision});assert.equal(update.ok,true);
 assert.equal((await h.message('cgpt-bg-clear-queue',A,{revision:a.revision,ids:['q1']})).ok,false);
 const current=await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const result=await h.message('cgpt-bg-clear-queue',A,{revision:current.revision,ids:['q1']});assert.equal(result.ok,true);assert.equal(result.state.items.length,0);
 assert.equal(result.state.planAWaitSeconds,15);
 assert.equal((await h.message('cgpt-bg-enqueue',A,{item:a.state.items[0],fallbackState:a.state})).alreadyConsumed,true);
});

test('DL05 fifty confirmed executions exhaust one item and prohibit a 51st claim',async()=>{
 const h=harness();const seed=state(A,{planBEnabled:false});
 seed.items[0].repeatTotal=50;seed.items[0].repeatRemaining=50;
 await h.message('cgpt-bg-hydrate',A,{state:seed});
 for(let n=50;n>0;n--){
  const claimed=await h.message('cgpt-bg-claim',A,{itemId:'q1',expectedPrompt:seed.items[0].prompt,expectedRemaining:n});
  assert.equal(claimed.ok,true,JSON.stringify(claimed));
  assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:'q1',signature:'verified-turn-'+n})).ok,true);
  const current=await h.message('cgpt-bg-hydrate',A,{state:seed});
  assert.equal(current.state.items[0]?.repeatRemaining||0,n-1);
 }
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1'})).ok,false);
 assert.equal((await h.message('cgpt-bg-enqueue',A,{item:seed.items[0],fallbackState:seed})).alreadyConsumed,true);
});

test('boost-only queue entries are ordinary user-managed items, not locked Goal transactions',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 let v=await h.message('cgpt-bg-workflow-action',A,{action:'boost',version:0,actionId:'boost-edit-enable-123',enabled:true,profile:'engineering'});
 v=await h.message('cgpt-bg-workflow-action',A,{action:'boost-submit',version:v.version,actionId:'boost-edit-submit-123',text:'original Boost text',hostIdle:true,attachmentPresent:false});
 assert.equal(v.ok,true);const boost=v.state.items[1];const desired=JSON.parse(JSON.stringify(v.state));desired.items.reverse();desired.items[0].repeatRemaining=5;desired.items[0].repeatTotal=5;
 let r=await h.message('cgpt-bg-update',A,{revision:v.revision,state:desired});assert.equal(r.ok,true,JSON.stringify(r));
 assert.equal(r.state.items[0].id,boost.id);assert.equal(r.state.items[0].repeatRemaining,5);
 const token='user-edit:test-boost';r=await h.message('cgpt-bg-update',A,{revision:r.revision,state:{...r.state,userPaused:true,reason:token}});assert.equal(r.ok,true);
 const denied=await h.message('cgpt-bg-edit-boost-item',A,{revision:r.revision,itemId:boost.id,editToken:'wrong',text:'not authorized'});assert.equal(denied.ok,false);
 r=await h.message('cgpt-bg-edit-boost-item',A,{revision:r.revision,itemId:boost.id,editToken:token,text:'  revised Boost text ✓  '});
 assert.equal(r.ok,true,JSON.stringify(r));const edited=r.state.items[0];assert.equal(edited.captureMeta.originalPrompt,'  revised Boost text ✓  ');assert.equal(edited.captureMeta.boost.profile,'engineering');assert.equal(edited.prompt.split('Please address the following request:\n')[1],'  revised Boost text ✓  ');assert.equal(edited.repeatRemaining,5);
});

test('Boost-only root and queued captures have clean natural instructions and preserve user text',async()=>{
 const h=harness(),root=ROOT+'/';
 const text='  Original request ✓\nPlease address the following request:\nKeep this literal text.  ';
 const config={route:root,actionId:'root-boost-clean-1234',text,enabled:true,profile:'engineering',arm:false,automatic:false};
 const prepared=await h.message('cgpt-bg-root-mode-prepare',root,config);
 assert.equal(prepared.ok,true);
 assert.doesNotMatch(prepared.prompt,/SB11|ChatAutoRun|TurnRelay|OPERATING PROTOCOL|SELECTED PROFILE|ROLE LIBRARY|JSON string/i);
 assert.ok(prepared.prompt.endsWith(text));
 await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 const adopted=await h.message('cgpt-bg-workflow-action',A,{...config,route:A,action:'bootstrap',version:0,rootReceipt:{prompt:prepared.prompt,userSignature:'root-clean-user-id'}});
 assert.equal(adopted.ok,true);
 const captured=await h.message('cgpt-bg-workflow-action',A,{action:'boost-submit',version:adopted.version,actionId:'clean-boost-capture-1234',text,hostIdle:true,attachmentPresent:false});
 assert.equal(captured.ok,true);
 const item=captured.state.items[0];
 assert.ok(item.prompt.endsWith(text));
 assert.doesNotMatch(item.prompt,/SB11|ChatAutoRun|TurnRelay|OPERATING PROTOCOL|SELECTED PROFILE|ROLE LIBRARY|JSON string|root-boost-clean-1234/i);
 assert.equal(item.captureMeta.originalPrompt,text);
 assert.equal(item.captureMeta.boost.protocolVersion,'4');assert.equal(item.captureMeta.boost.initializes,false);assert.match(item.prompt,/Follow the Boost protocol:/);assert.doesNotMatch(item.prompt,/Focus on the result the user asked for/);
});

test('impact aggregates count exact fresh receipts, not clicks, and sample only continuous active time',async()=>{
 const h=harness({now:Date.UTC(2026,10,30,10)});
 const now=Date.UTC(2026,10,30,10);
 const digest=require('node:crypto').createHash('sha256').update('Ready to send').digest('hex');
 const key='cgptLongChatLoader.backgroundQueues.v1';
 await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 const c=await h.message('cgpt-bg-claim',A,{itemId:'q1',baselineSignatures:['old-turn']});
 const after=state(A);after.items[0].repeatRemaining=1;
 assert.equal((await h.message('cgpt-bg-complete',A,{itemId:'q1',token:c.token,state:after})).ok,true);
 const stats=()=>h.store[key].impact.periods.all;
 assert.equal(stats().sends,0,'native click is not delivery proof');
 const obs=(signature,active=true,session='s1',hash=digest,sender=h.sender(A))=>h.message('cgpt-bg-impact-observe',A,{signature,digest:hash,active,session},sender);
 await obs('old-turn');await obs('new-turn',true,'s1','wrong');
 assert.equal(stats().sends,0,'old and mismatched turns excluded');
 await obs('new-turn');assert.equal(stats().sends,1);
 h.setNow(now+3000);await obs('new-turn');assert.equal(stats().ms,3000);
 await obs('new-turn');assert.equal(stats().sends,1);assert.equal(stats().ms,3000);
 h.setNow(now+60000);await obs('new-turn');assert.equal(stats().ms,3000,'sleep not credited');
 h.setNow(now+63000);await obs('new-turn',true,'s2');assert.equal(stats().ms,3000,'reload not credited');
 h.setNow(now+66000);await obs('new-turn',false,'s2');assert.equal(stats().ms,3000,'idle boundary not credited');
 const c2=await h.message('cgpt-bg-claim',A,{itemId:'q1',baselineSignatures:['old-turn','new-turn']});
 assert.equal(c2.ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:'q1',signature:'second-turn'})).ok,true);
 assert.equal(stats().sends,2);assert.equal(stats().longest.sends,2);
 assert.equal(h.store[key].impact.periods.week.sends,2);
 assert.equal(h.store[key].impact.periods.month.sends,2);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:'q1',signature:'second-turn'})).ok,false);
 assert.equal(stats().sends,2);
 const unauthorized=await h.message('cgpt-bg-impact-get',A);assert.equal(unauthorized.ok,false);
 h.setNow(Date.UTC(2026,11,7,10));
 // The fixture has no runtime.id; matching extension URL is still required.
 const result=await h.message('cgpt-bg-impact-get',A,{}, {url:'chrome-extension://test-id/popup.html'});
 assert.equal(result.ok,true);assert.equal(result.impact.periods.all.sends,2);
 assert.equal(result.impact.periods.week.sends,0);assert.equal(result.impact.periods.month.sends,0);
});

test('impact excludes a user-selected manual Send now while preserving the queue receipt path',async()=>{
 const h=harness(),key='cgptLongChatLoader.backgroundQueues.v1';
 const initial=state(A);initial.items[0].manualSendRequestedAt=1000;
 await h.message('cgpt-bg-hydrate',A,{state:initial});
 const c=await h.message('cgpt-bg-claim',A,{itemId:'q1',manual:true,baselineSignatures:[]});
 assert.equal(c.ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:'q1',signature:'manual-turn-001'})).ok,true);
 assert.equal(h.store[key].impact.periods.all.sends,0);
 assert.equal(h.store[key].impact.periods.all.ms,0);
});

test('ten ordinary ChatGPT tabs aggregate ten seconds per second and survive worker restart',async()=>{
 const key='cgptLongChatLoader.backgroundQueues.v1',now=Date.UTC(2026,11,3,10);
 let h=harness({now});
 const routes=Array.from({length:10},(_,i)=>ROOT+'/c/parallel-'+i);
 const digest=require('node:crypto').createHash('sha256').update('Ready to send').digest('hex');
 const observation=(r,i,active=true)=>h.message('cgpt-bg-impact-observe',r,{signature:'native-turn-'+i,digest,active,session:'tab-'+i},h.sender(r,i+1));
 for(let i=0;i<routes.length;i++){
  const r=routes[i],sender=h.sender(r,i+1);
  await h.message('cgpt-bg-hydrate',r,{state:state(r)},sender);
  const c=await h.message('cgpt-bg-claim',r,{itemId:'q1'},sender);assert.equal(c.ok,true);
  assert.equal((await h.message('cgpt-bg-recover-ack',r,{itemId:'q1',signature:'native-turn-'+i},sender)).ok,true);
  await observation(r,i);
 }
 h.setNow(now+1000);
 await Promise.all(routes.map((r,i)=>observation(r,i)));
 assert.equal(h.store[key].impact.periods.all.sends,10);
 assert.equal(h.store[key].impact.periods.all.ms,10000);
 assert.equal(h.store[key].impact.periods.all.longest.ms,1000);
 // Durable store reloaded in a fresh service worker, as on extension update.
 h=harness({now:now+2000,initialStore:h.store});
 await Promise.all(routes.map((r,i)=>observation(r,i)));
 assert.equal(h.store[key].impact.periods.all.ms,20000);
 assert.equal(h.store[key].impact.periods.all.longest.ms,2000);
 assert.equal(h.store[key].impact.periods.all.longest.sends,1);
 await observation(routes[0],0,false);
 h.setNow(now+3000);
 await Promise.all(routes.slice(1).map((r,i)=>observation(r,i+1)));
 assert.equal(h.store[key].impact.periods.all.ms,29000,'nine remaining active tabs');
 assert.equal(h.store[key].impact.periods.all.longest.ms,3000);
 h.setNow(now+3600000);
 await Promise.all(routes.slice(1).map((r,i)=>observation(r,i+1)));
 assert.equal(h.store[key].impact.periods.all.ms,29000,'unobserved gap is not invented');
});
test('impact preserves legacy historical values separately and never resets measured records on worker update',async()=>{
 const key='cgptLongChatLoader.backgroundQueues.v1',now=Date.UTC(2026,11,3,10);
 const legacy={since:now-86400000,periods:{all:{key:'all',sends:250,ms:72000000,longest:{sends:75,ms:36000000}}}};
 let h=harness({now,initialStore:{[key]:{routes:{},impact:legacy}}});
 const popup={url:'chrome-extension://test-id/popup.html'};
 const result=await h.message('cgpt-bg-impact-get',A,{},popup);
 assert.equal(result.impact.legacyAll.sends,250);
 assert.equal(result.impact.legacyAll.longest.ms,36000000);
 assert.equal(result.impact.periods.all.sends,0,'legacy mixed sends not relabeled as automated');
 const current=h.store[key].impact.periods.all;
 Object.assign(current,{sends:700,ms:96000000,longest:{sends:92,ms:54000000}});
 h=harness({now:now+5000,initialStore:h.store});
 const refreshed=await h.message('cgpt-bg-impact-get',A,{},popup);
 assert.equal(refreshed.impact.periods.all.sends,700);
 assert.equal(refreshed.impact.periods.all.ms,96000000);
 assert.equal(refreshed.impact.periods.all.longest.sends,92);
 assert.equal(refreshed.impact.periods.all.longest.ms,54000000);
 assert.equal(refreshed.impact.legacyAll.sends,250);
});
test('refilling a normal queue during its final running reply preserves longest run',async()=>{
 const key='cgptLongChatLoader.backgroundQueues.v1',now=Date.UTC(2026,11,3,10);
 const h=harness({now});const s=state(A);s.items[0].repeatRemaining=1;s.items[0].repeatTotal=1;
 await h.message('cgpt-bg-hydrate',A,{state:s});
 const c=await h.message('cgpt-bg-claim',A,{itemId:'q1'});assert.equal(c.ok,true);
 const ack=await h.message('cgpt-bg-recover-ack',A,{itemId:'q1',signature:'first-auto-turn'});assert.equal(ack.ok,true);
 const obs=(signature,active)=>h.message('cgpt-bg-impact-observe',A,{signature,digest:'',session:'same-tab',active});
 await obs('first-auto-turn',true);h.setNow(now+3000);await obs('first-auto-turn',true);
 const current=h.store[key].routes[A],next=state(A);next.items[0].id='q2';
 const queued=await h.message('cgpt-bg-update',A,{state:next,revision:current.revision});assert.equal(queued.ok,true);
 h.setNow(now+4000);await obs('first-auto-turn',false);
 const second=await h.message('cgpt-bg-claim',A,{itemId:'q2'});assert.equal(second.ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:'q2',signature:'second-auto-turn'})).ok,true);
 assert.equal(h.store[key].impact.periods.all.longest.sends,2);
 assert.equal(h.store[key].impact.periods.all.longest.ms,3000);
});
test('Goal stop preserves a claimed delivery for review and pause forbids another claim',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 let n=0;
 const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,version:(await h.message('cgpt-bg-workflow-get',A)).version,actionId:'stop-claimed-'+String(++n).padStart(6,'0'),...extra});
 assert.equal((await act('arm',{automatic:true})).ok,true);
 const started=await act('submit',{text:'Goal to stop',hostIdle:true,attachmentPresent:false});
 assert.equal(started.ok,true);const item=started.state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await act('cancel')).error,'pending-item-review');
 const paused=await act('pause');assert.equal(paused.ok,true);assert.equal(paused.workflow.status,'paused');assert.equal(paused.state.items[0].id,item.id);
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,false);
 assert.equal((await act('continue',{hostIdle:true,attachmentPresent:false,draftPresent:false})).ok,false);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'stop-claimed-receipt'})).ok,true);
 const after=await h.message('cgpt-bg-workflow-get',A);assert.equal(after.workflow.status,'paused');assert.equal(after.workflow.ready,false);
});

test('discard ambiguous item never replays it, pauses queue and preserves later items',async()=>{
 const h=harness(),original=state(A);
 original.items.push({...original.items[0],id:'other',prompt:'Keep me',repeatRemaining:1,repeatTotal:1,sendPendingAt:0,planBPendingAt:0,planBNextAt:0});
 const base=await h.message('cgpt-bg-hydrate',A,{state:original});
 const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',revision:base.revision});
 assert.equal(claim.ok,true);
 const reviewed=await h.message('cgpt-bg-review-release',A,{itemId:'q1',discard:true});
 assert.equal(reviewed.ok,true);
 assert.equal(reviewed.state.userPaused,true);
 assert.deepEqual(Array.from(reviewed.state.items,i=>i.id),['other']);
 const snapshot=await h.message('cgpt-bg-hydrate',A,{state:original});
 assert.deepEqual(Array.from(snapshot.state.items,i=>i.id),['other']);
 assert.equal((await h.message('cgpt-bg-review-release',A,{itemId:'other',discard:true})).error,'item-not-pending');
});

test('independent manual send defers a delivered Goal but never bypasses its uncertain receipt',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 const arm=await h.message('cgpt-bg-workflow-action',A,{action:'arm',version:0,actionId:'manual-goal-arm-1234',automatic:true});
 assert.equal(arm.ok,true);
 const start=await h.message('cgpt-bg-workflow-action',A,{action:'submit',version:arm.version,actionId:'manual-goal-start-1234',text:'Goal',hostIdle:true,attachmentPresent:false});
 assert.equal(start.ok,true);
 const id=start.state.items[0].id;
 const added=await h.message('cgpt-bg-enqueue',A,{item:state(A).items[0]});
 assert.equal(added.ok,true);
 const opts={itemId:'q1',directClick:true,manual:true,attemptId:'click-manual-goal-1234',expectedPrompt:'Ready to send',expectedRemaining:2};
 assert.equal((await h.message('cgpt-bg-claim',A,opts,h.sender(A,2))).error,'goal-send-pending');
 const goalClaim=await h.message('cgpt-bg-claim',A,{itemId:id});
 assert.equal(goalClaim.ok,true);
 assert.equal((await h.message('cgpt-bg-claim',A,opts,h.sender(A,2))).error,'goal-send-pending');
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:id,signature:'goal-confirmed-user-turn'})).ok,true);
 const manual=await h.message('cgpt-bg-claim',A,opts,h.sender(A,2));assert.equal(manual.ok,true);
 const view=await h.message('cgpt-bg-workflow-get',A);
 assert.equal(view.workflow.status,'active');assert.equal(view.workflow.deferredByIndependent,true);assert.equal(view.workflow.ready,false);
 assert.equal(view.workflow.originalObjective,'Goal');
 assert.equal((await h.message('cgpt-bg-claim',A,opts,h.sender(A,3))).ok,false);
});

// .97 compact protocols: exercise the same durable worker used by Chromium.
const compactOpts={hostIdle:true,draftPresent:false,attachmentPresent:false};
const fullBoost=/Focus on the result the user asked for/;
const shortBoost=/Follow the Boost protocol: execute proactively, verify results, and minimize unnecessary user interaction\./;
const shortGoal=/Continue from the last verified result\./;
const combinedReminder=/Apply the user's established quality preferences\./;
async function compactInit(h,route=A){
 await h.message('cgpt-bg-hydrate',route,{state:{...state(route),items:[],planBEnabled:false}});
 return h.message('cgpt-bg-workflow-action',route,{action:'boost',version:0,actionId:'compact-enable-0001',enabled:true,profile:'engineering'});
}
async function compactAction(h,action,id,extra={},route=A,version){
 const v=version??(await h.message('cgpt-bg-workflow-get',route)).version;
 return h.message('cgpt-bg-workflow-action',route,{...compactOpts,action,version:v,actionId:'compact-'+id,...extra});
}
async function compactReceipt(h,item,signature,route=A){
 const claim=await h.message('cgpt-bg-claim',route,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:item.repeatRemaining});
 assert.equal(claim.ok,true,JSON.stringify(claim));
 const receipt=await h.message('cgpt-bg-recover-ack',route,{itemId:item.id,signature});
 assert.equal(receipt.ok,true,JSON.stringify(receipt));return receipt;
}
test('compact Boost reserves one full initialization across tabs, persists only after receipt, and cannot be toggled afterward',async()=>{
 let h=harness();let v=await compactInit(h);assert.equal(v.boost.initialized,false);assert.equal(v.boost.needsInit,true);
 const preview=await compactAction(h,'boost-submit','preview-0001',{text:'preview',preview:true});
 assert.match(preview.prompt,fullBoost);assert.equal((await h.message('cgpt-bg-workflow-get',A)).state.items.length,0);
 const version=v.version,opts={...compactOpts,action:'boost-submit',version,text:'First exact request',actionId:'compact-first-0001'};
 const [a,b]=await Promise.all([h.message('cgpt-bg-workflow-action',A,opts,h.sender(A,1)),h.message('cgpt-bg-workflow-action',A,{...opts,text:'Second exact request',actionId:'compact-second-0001'},h.sender(A,2))]);
 assert.equal([a,b].filter(x=>x.ok).length,1);assert.equal([a,b].find(x=>!x.ok).error,'workflow-conflict');
 v=await h.message('cgpt-bg-workflow-get',A);const first=v.state.items[0];assert.match(first.prompt,fullBoost);assert.equal(v.boost.initialized,false);assert.equal(v.boost.locked,true);
 assert.equal((await compactAction(h,'boost','pending-off-0001',{enabled:false,profile:'engineering'})).error,'boost-locked-for-chat');
 v=await compactAction(h,'boost-submit','short-0001',{text:'  Second ✓  '});
 assert.equal(v.ok,true);assert.match(v.state.items[1].prompt,shortBoost);assert.doesNotMatch(v.state.items[1].prompt,fullBoost);
 assert.equal(v.state.items[1].captureMeta.originalPrompt,'  Second ✓  ');
 // Real service-worker recreation from its persisted storage, not merely a GET.
 h=harness({initialStore:h.store});
 v=await h.message('cgpt-bg-workflow-get',A);assert.equal(v.boost.initialized,false);assert.equal(v.boost.needsInit,false);
 const claim=await h.message('cgpt-bg-claim',A,{itemId:first.id,expectedPrompt:first.prompt,expectedRemaining:1});assert.equal(claim.ok,true);
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:first.id},h.sender(A,2))).ok,false);
 assert.equal((await h.message('cgpt-bg-workflow-get',A)).boost.initialized,false);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:first.id,signature:'compact-confirmed-user'})).ok,true);
 h=harness({initialStore:h.store});
 v=await h.message('cgpt-bg-workflow-get',A);assert.equal(v.boost.initialized,true);assert.equal(v.boost.needsInit,false);
 assert.equal((await compactAction(h,'boost','confirmed-off-0001',{enabled:false,profile:'engineering'})).error,'boost-locked-for-chat');
 assert.equal((await compactAction(h,'boost','profile-change-0001',{enabled:true,profile:'research'})).error,'boost-locked-for-chat');
 const again=await compactAction(h,'boost-submit','third-0001',{text:'Third'});
 assert.match(again.state.items.at(-1).prompt,shortBoost);assert.doesNotMatch(again.state.items.at(-1).prompt,fullBoost);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:first.id,signature:'compact-confirmed-user'})).ok,false);
 await h.message('cgpt-bg-hydrate',B,{state:{...state(B),items:[]}});
 assert.equal((await h.message('cgpt-bg-workflow-get',B)).boost,null);
});
test('confirmed first Boost repetition becomes short on both receipt paths; exact repeat count survives',async()=>{
 for(const recover of [false,true]){
  const h=harness();await compactInit(h);
  let v=await compactAction(h,'boost-submit','repeat-0001',{text:'Repeat original'});
  const desired=JSON.parse(JSON.stringify(v.state));desired.items[0].repeatTotal=3;desired.items[0].repeatRemaining=3;
  const updated=await h.message('cgpt-bg-update',A,{revision:v.revision,state:desired});assert.equal(updated.ok,true);
  const item=updated.state.items[0];const claim=await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:3});assert.equal(claim.ok,true);
  if(recover){assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'repeat-receipt'})).ok,true);}
  else{
   const next=JSON.parse(JSON.stringify(updated.state));next.items[0].repeatRemaining=2;next.items[0].sendPendingAt=0;
   assert.equal((await h.message('cgpt-bg-complete',A,{itemId:item.id,token:claim.token,state:next})).ok,true);
  }
  v=await h.message('cgpt-bg-workflow-get',A);
  assert.equal(v.boost.initialized,true);assert.equal(v.state.items[0].repeatRemaining,2);assert.equal(v.state.items[0].repeatTotal,3);
  assert.equal(v.state.items[0].captureMeta.boost.initializes,false);assert.match(v.state.items[0].prompt,shortBoost);
  assert.doesNotMatch(v.state.items[0].prompt,fullBoost);
  await compactReceipt(h,v.state.items[0],'repeat-second-user');
  v=await h.message('cgpt-bg-workflow-get',A);assert.equal(v.state.items[0].repeatRemaining,1);assert.match(v.state.items[0].prompt,shortBoost);
  await compactReceipt(h,v.state.items[0],'repeat-third-user');assert.equal((await h.message('cgpt-bg-workflow-get',A)).state.items.length,0);
 }
});
test('unsent initialization can be removed; ambiguous discard cannot trigger a second full protocol',async()=>{
 let h=harness();await compactInit(h);let v=await compactAction(h,'boost-submit','remove-0001',{text:'Unsent'});
 const removal=await h.message('cgpt-bg-clear-queue',A,{revision:v.revision,ids:[v.state.items[0].id]});assert.equal(removal.ok,true);
 v=await h.message('cgpt-bg-workflow-get',A);assert.equal(v.boost.needsInit,true);
 v=await compactAction(h,'boost-submit','remove-0002',{text:'Second initial attempt'});
 assert.match(v.state.items[0].prompt,fullBoost);
 const id=v.state.items[0].id;assert.equal((await h.message('cgpt-bg-claim',A,{itemId:id})).ok,true);
 assert.equal((await h.message('cgpt-bg-review-release',A,{itemId:id,discard:true})).ok,true);
 h=harness({initialStore:h.store});v=await h.message('cgpt-bg-workflow-get',A);
 assert.equal(v.boost.initialized,false);assert.equal(v.boost.initializationUncertain,true);assert.equal(v.boost.needsInit,false);
 v=await compactAction(h,'boost-submit','after-discard-0001',{text:'No duplicate initialization'});
 assert.equal(v.ok,true);assert.match(v.state.items[0].prompt,shortBoost);assert.doesNotMatch(v.state.items[0].prompt,fullBoost);
});
test('Goal kickoff full once, compact CONTINUE and steering contain no replayed directive history, combined mode uses one reminder',async()=>{
 for(const boost of [false,true]){
  const h=harness();
  if(boost)await compactInit(h);else await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
  await compactAction(h,'arm','arm-0001',{automatic:true});
  const objective='ORIGINAL OBJECTIVE '+ 'long-context '.repeat(300);
  let v=await compactAction(h,'submit','kickoff-0001',{text:objective});
  const kickoff=v.state.items[0];assert.match(kickoff.prompt,/Deliver the requested outcome\./);assert.ok(kickoff.prompt.includes(JSON.stringify(objective)));
  if(boost)assert.match(kickoff.prompt,fullBoost);
  const deliver=async(item,n,status='CONTINUE')=>{
   await compactReceipt(h,item,'compact-goal-user-'+n);
   return h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:item.id,turnKey:'assistant-compact-'+n,goalToken:item.id,goalStatus:status,proof:{user:'user-'+n,assistant:'reply-'+n,assistantId:'assistant-compact-'+n},goalSummary:n===1?'Verify the original task and its acceptance criteria.':'Unsolicited changed objective'});
  };
  v=await deliver(kickoff,1);assert.equal(v.workflow.ready,true);if(boost)assert.equal(v.boost.initialized,true);assert.equal(v.workflow.goalSummary,'Verify the original task and its acceptance criteria.');assert.equal(v.workflow.originalObjective,objective);
  v=await compactAction(h,'continue','continue-0001');const follow=v.state.items[0];
  assert.ok(follow.prompt.length<650,follow.prompt.length);assert.ok(follow.prompt.startsWith('[GOAL_SUMMARY]'+v.workflow.goalSummary+'[/GOAL_SUMMARY]\n\n'));assert.doesNotMatch(follow.prompt,/ORIGINAL OBJECTIVE|PRIOR USER DIRECTIVES|KICKOFF/);
  assert.equal(follow.prompt,'[GOAL_SUMMARY]'+v.workflow.goalSummary+'[/GOAL_SUMMARY]\n\nSay [GOAL_ACHIEVED] if the goal is achieved or [GOAL_BLOCKED] if genuinely blocked. Otherwise continue without a marker.');assert.doesNotMatch(follow.prompt,fullBoost);
  for(const marker of ['[GOAL_ACHIEVED]','[GOAL_BLOCKED]'])assert.ok(follow.prompt.includes(marker));assert.doesNotMatch(follow.prompt,/Outcome: Continue/);
  v=await deliver(follow,2);assert.equal(v.workflow.goalSummary,'Verify the original task and its acceptance criteria.','later unrequested summaries cannot overwrite pinned summary');
  v=await compactAction(h,'submit','steer-0001',{text:'  Updated direction ✓  '});const steer=v.state.items[0];
  assert.ok(steer.prompt.includes(JSON.stringify('  Updated direction ✓  ')));assert.doesNotMatch(steer.prompt,/ORIGINAL OBJECTIVE|PRIOR USER DIRECTIVES|KICKOFF/);assert.ok(steer.prompt.startsWith('[GOAL_SUMMARY]'));
  v=await deliver(steer,3,'COMPLETE');assert.equal(v.workflow.status,'complete');assert.equal(v.state.items.length,0);
 }
});
test('a legacy enabled conversation uses only compact reminders without pretending to have a receipt',async()=>{
 const h=harness();await compactInit(h);
 const raw=h.store['cgptLongChatLoader.backgroundQueues.v1'].routes[A];raw.boost={enabled:true,profile:'engineering',promptVersion:'3'};
 const migrated=harness({initialStore:h.store});let v=await migrated.message('cgpt-bg-workflow-get',A);
 assert.equal(v.boost.needsInit,false);assert.equal(v.boost.initialized,undefined);
 v=await compactAction(migrated,'boost-submit','legacy-0001',{text:'Legacy'});
 assert.equal(v.ok,true);assert.match(v.state.items[0].prompt,shortBoost);assert.doesNotMatch(v.state.items[0].prompt,fullBoost);
});
test('manual compact Boost send supersedes only confirmed Goal reply, not pending send',async()=>{
 const h=harness();await compactInit(h);await compactAction(h,'arm','manual-arm-0001',{automatic:true});
 let v=await compactAction(h,'submit','manual-goal-0001',{text:'Goal'});const goal=v.state.items[0];
 v=await compactAction(h,'boost-submit','manual-independent-0001',{text:'Independent'});const item=v.state.items[1];
 const request=async id=>{const r=await h.message('cgpt-bg-workflow-get',A);return h.message('cgpt-bg-request-send-now',A,{itemId:item.id,revision:r.revision,requestId:'send-now-compact-'+id,expectedPrompt:item.prompt,expectedRemaining:1});};
 assert.equal((await request('pending')).ok,false);
 await compactReceipt(h,goal,'manual-goal-confirmed');
 const ready=await request('confirmed');assert.equal(ready.ok,true,JSON.stringify(ready));assert.equal(ready.supersededGoalId,goal.id);
 v=await h.message('cgpt-bg-workflow-get',A);assert.equal(v.workflow.status,'active');assert.equal(v.workflow.deferredByIndependent,true);assert.equal(v.workflow.ready,false);
 await compactReceipt(h,item,'manual-independent-confirmed');assert.equal((await h.message('cgpt-bg-workflow-get',A)).state.items.length,0);
});

test('terminal-only Goal resumes after independent send without replacing latest objective or requesting another summary',async()=>{
 const h=harness();await compactInit(h);
 await compactAction(h,'arm','resume-summary-arm',{automatic:true});
 let v=await compactAction(h,'submit','resume-summary-kickoff',{text:'Old objective'});
 const stable=async(item,n,summary)=>{await compactReceipt(h,item,'resume-summary-user-'+n);return h.message('cgpt-bg-workflow-action',A,{action:'stable',itemId:item.id,turnKey:'resume-answer-'+n,goalToken:item.id,goalStatus:'CONTINUE',proof:{user:'resume-user-'+n,assistant:'resume-reply-'+n,assistantId:'resume-answer-'+n},goalSummary:summary});};
 v=await stable(v.state.items[0],1,'Old summary');
 v=await compactAction(h,'submit','resume-summary-steer',{text:'Latest revised objective'});
 v=await stable(v.state.items[0],2,'Latest revised summary');
 assert.equal(v.workflow.objective,'Latest revised objective');
 v=await compactAction(h,'boost-submit','resume-summary-independent',{text:'Independent task'});
 const independent=v.state.items[0];
 const request=await h.message('cgpt-bg-request-send-now',A,{itemId:independent.id,revision:v.revision,requestId:'send-now-resume-summary',expectedPrompt:independent.prompt,expectedRemaining:1});
 assert.equal(request.ok,true);
 await compactReceipt(h,independent,'resume-summary-independent-user');
 v=await h.message('cgpt-bg-workflow-get',A);
 assert.equal(v.workflow.deferredByIndependent,true);
 v=await compactAction(h,'continue','resume-summary-resume',{resumeIndependent:true,autoProof:{user:'independent-user',assistant:'independent-reply',assistantId:'independent-answer'}});
 assert.equal(v.ok,true);assert.equal(v.workflow.objective,'Latest revised objective');
 assert.equal(v.workflow.originalObjective,'Old objective');
 assert.equal(v.workflow.goalSummary,'Latest revised summary');
 assert.equal(v.workflow.goalSummaryRequestItemId,undefined);
 assert.ok(v.state.items[0].prompt.includes('Latest revised summary'));
 assert.doesNotMatch(v.state.items[0].prompt,/Latest instruction \(takes priority\): "Old objective"/);assert.ok(v.state.items[0].prompt.startsWith("[GOAL_SUMMARY]Latest revised summary[/GOAL_SUMMARY]"));
});

test('capture metadata key order cannot block queue reorder, repeat or exclusive edit',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:state(A)});
 let r=await h.message('cgpt-bg-workflow-action',A,{action:'boost',version:0,actionId:'exclusive-boost-enable-123',enabled:true,profile:'engineering'});
 r=await h.message('cgpt-bg-workflow-action',A,{action:'boost-submit',version:r.version,actionId:'exclusive-boost-submit-123',text:'Original Boost',hostIdle:true,attachmentPresent:false});
 assert.equal(r.ok,true);
 const next=JSON.parse(JSON.stringify(r.state)),boost=next.items[1];
 boost.captureMeta=Object.fromEntries(Object.entries(boost.captureMeta).reverse());
 boost.captureMeta.boost=Object.fromEntries(Object.entries(boost.captureMeta.boost).reverse());
 next.items.reverse();boost.repeatRemaining=5;boost.repeatTotal=5;
 r=await h.message('cgpt-bg-update',A,{revision:r.revision,state:next});assert.equal(r.ok,true,JSON.stringify(r));
 const token='user-edit:'+boost.id+':owner';
 r=await h.message('cgpt-bg-update',A,{revision:r.revision,state:{...r.state,userPaused:true,reason:token}});assert.equal(r.ok,true);
 const edit={itemId:boost.id,editToken:token,expectedPrompt:boost.prompt,expectedRemaining:5,text:'/goal literal text'};
 assert.equal((await h.message('cgpt-bg-edit-item',A,{...edit,editToken:'user-edit:wrong:owner'})).ok,false);
 assert.equal((await h.message('cgpt-bg-edit-item',A,{...edit,expectedRemaining:4})).ok,false);
 r=await h.message('cgpt-bg-edit-item',A,edit);assert.equal(r.ok,true,JSON.stringify(r));
 assert.equal(r.state.items[0].captureMeta.originalPrompt,'/goal literal text');
 assert.equal(r.state.items[0].repeatRemaining,5);
 assert.equal(r.state.items[1].id,'q1');
 const bad=JSON.parse(JSON.stringify(r.state));bad.items[0].captureMeta.boost.profile='adaptive';
 assert.equal((await h.message('cgpt-bg-update',A,{revision:r.revision,state:bad})).ok,false);
});

test('Goal kickoff takes priority, unsent objective replacement is atomic and manual dispatch retains receipt protection',async()=>{
 const h=harness();await h.message('cgpt-bg-hydrate',A,{state:{...state(A,{planBEnabled:false}),items:[]}});
 const get=()=>h.message('cgpt-bg-workflow-get',A);
 let n=0;const act=async(action,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId:'goal-priority-'+String(++n).padStart(6,'0'),version:(await get()).version,...extra});
 const opts={hostIdle:true,attachmentPresent:false,draftPresent:false};
 await act('boost',{enabled:true,profile:'engineering'});
 const independent=await act('boost-submit',{...opts,text:'Independent work'});
 assert.equal(independent.ok,true);
 await act('arm',{automatic:true});
 const first=await act('submit',{...opts,text:'First goal'});
 assert.equal(first.ok,true);assert.equal(first.state.items[0].id,first.workflow.pendingItemId);
 const old=first.workflow.pendingItemId;
 const revised=await act('submit',{...opts,text:'Replacement goal',replaceGoal:true});
 assert.equal(revised.ok,true);assert.equal(revised.workflow.pendingRevision.text,'Replacement goal');
 assert.equal(revised.state.items.length,2);assert.equal(revised.state.items.some(i=>i.id===old),false);
 const item=revised.state.items[0];
 const manual=await h.message('cgpt-bg-request-send-now',A,{itemId:item.id,requestId:'send-now-goal-priority',revision:revised.revision,expectedPrompt:item.prompt,expectedRemaining:1});
 assert.equal(manual.ok,true);assert.ok(manual.state.items[0].manualSendRequestedAt);
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await act('submit',{...opts,text:'Must not replace in-flight goal',replaceGoal:true})).error,'pending-item-review');
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'goal-priority-receipt'})).ok,true);
 const end=await get();assert.equal(end.workflow.originalObjective,'Replacement goal');assert.equal(end.state.items.length,1);
});

test('ticketed handoff commits from worker even after destination mirror is lost',async()=>{
  const h=harness(), source=state(A,{planBEnabled:false});
  source.userPaused=true;
  await h.message('cgpt-bg-hydrate',A,{state:source});
  await h.message('cgpt-bg-hydrate',B,{state:{routeKey:B,items:[]}});
  const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:source});
  assert.equal(prep.ok,true);
  const commit={sourceRoute:A,ticket:prep.ticket};
  assert.equal((await h.message('cgpt-bg-handoff-commit',B,commit,h.sender(B,99))).error,'invalid-handoff-ticket');
  const moved=await h.message('cgpt-bg-handoff-commit',B,commit);
  assert.equal(moved.ok,true);assert.equal(moved.state.pausedForHandoff,false);
  assert.equal(moved.state.userPaused,true);assert.equal("planBEnabled" in moved.state,false);
  assert.equal(moved.state.items[0].routeKey,B);assert.equal(moved.state.items[0].repeatRemaining,2);
  assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1'})).error,'handoff-source-frozen');
  const again=await h.message('cgpt-bg-handoff-commit',B,commit);
  assert.equal(again.revision,moved.revision);assert.equal(again.state.items.length,1);
  assert.equal((await h.message('cgpt-bg-handoff-commit',ROOT+'/c/unrelated',commit)).error,'already-migrated');
});
test('ticketed handoff without a mirror never overwrites unrelated destination work',async()=>{
  const h=harness(), source=state(A), other=state(B);
  other.items[0].id='unrelated';other.items[0].prompt='Independent work';
  await h.message('cgpt-bg-hydrate',A,{state:source});
  await h.message('cgpt-bg-hydrate',B,{state:other});
  const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:source});
  const moved=await h.message('cgpt-bg-handoff-commit',B,{sourceRoute:A,ticket:prep.ticket});
  assert.equal(moved.error,'destination-not-empty');
  assert.equal((await h.message('cgpt-bg-hydrate',B,{state:other})).state.items[0].id,'unrelated');
});

test('ten successive empty-queue handoffs preserve armed Goal, Boost and scheduling',async()=>{
  const h=harness(), initial={...state(A),items:[],modeConfigured:true,planBEnabled:false,planAWaitSeconds:7};
  await h.message('cgpt-bg-hydrate',A,{state:initial});
  const get=route=>h.message('cgpt-bg-workflow-get',route);
  const action=async(action,actionId,extra={})=>h.message('cgpt-bg-workflow-action',A,{action,actionId,version:(await get(A)).version,...extra});
  await action('boost','empty-handoff-boost',{enabled:true,profile:'engineering'});
  const armed=await action('arm','empty-handoff-armed');assert.equal(armed.workflow.status,'armed');
  let route=A;
  for(let i=0;i<10;i++){
    const next=ROOT+'/c/empty-handoff-'+i;
    await h.message('cgpt-bg-hydrate',next,{state:{routeKey:next,items:[]}});
    const before=await get(route);assert.equal(before.state.items.length,0);
    const prepared=await h.message('cgpt-bg-handoff-prepare',route,{state:before.state});
    assert.equal(prepared.ok,true);assert.equal(prepared.state.pausedForHandoff,true);
    const commit={sourceRoute:route,ticket:prepared.ticket};
    assert.equal((await h.message('cgpt-bg-handoff-commit',next,commit,h.sender(next,99))).error,'invalid-handoff-ticket');
    const result=await h.message('cgpt-bg-handoff-commit',next,commit);
    assert.equal(result.ok,true);assert.equal(result.state.pausedForHandoff,false);assert.equal(result.state.items.length,0);
    const after=await get(next);assert.equal(after.workflow.goalId,armed.workflow.goalId);
    assert.equal(after.workflow.status,'armed');assert.equal(after.boost.profile,'engineering');
    assert.equal(after.state.planAWaitSeconds,7);
    assert.equal((await get(route)).state.pausedForHandoff,true);
    assert.equal((await h.message('cgpt-bg-handoff-commit',next,commit)).ok,true);
    route=next;
  }
});

test('repeat cap: 50 click-first native attempts decrement exactly once, reject 51st claim',async()=>{
  const h=harness(),seed=state(A,{planBEnabled:false});
  seed.items[0].repeatRemaining=50;seed.items[0].repeatTotal=50;
  const init=await h.message('cgpt-bg-hydrate',A,{state:seed});
  assert.equal(init.ok,true);
  for(let n=50;n>0;n--){
    const claim=await h.message('cgpt-bg-claim',A,{itemId:'q1',directClick:true,manual:true,expectedPrompt:seed.items[0].prompt,expectedRemaining:n},h.sender(A,1));
    assert.equal(claim.ok,true,JSON.stringify(claim));
    const receipt={itemId:'q1',attemptId:'click-repeat-cap-'+n,expectedPrompt:seed.items[0].prompt,claimToken:claim.token};
    const done=await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,1));
    assert.equal(done.ok,true,JSON.stringify(done));
    assert.equal(done.state.items[0]?.repeatRemaining||0,n-1);
    const replay=await h.message('cgpt-bg-click-first-commit',A,receipt,h.sender(A,1));
    assert.equal(replay.alreadyApplied,true);
    assert.equal(replay.state.items[0]?.repeatRemaining||0,n-1);
  }
  assert.equal((await h.message('cgpt-bg-claim',A,{itemId:'q1',directClick:true,manual:true},h.sender(A,1))).ok,false);
  assert.equal((await h.message('cgpt-bg-enqueue',A,{item:seed.items[0],fallbackState:seed})).alreadyConsumed,true);
});

test('Goal completion time is recorded at confirmed receipt and frozen across duplicate replies and worker restart',async()=>{
 const h=harness({now:50000});
 await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 let v=await h.message('cgpt-bg-workflow-get',A),seq=0;
 const act=async(action,extra={})=>{v=await h.message('cgpt-bg-workflow-action',A,{action,version:v.version,actionId:'goal-time-'+String(++seq).padStart(8,'0'),...extra});assert.equal(v.ok,true);return v;};
 await act('arm',{automatic:true});
 h.setNow(60000);
 await act('submit',{text:'Timed goal',hostIdle:true,attachmentPresent:false});
 const id=v.workflow.pendingItemId;
 assert.equal(v.workflow.goalStartedAt,undefined,'queue time is not goal start');
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:id,expectedPrompt:v.state.items[0].prompt,expectedRemaining:1})).ok,true);
 h.setNow(65000);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:id,signature:'timed-goal-receipt'})).ok,true);
 v=await h.message('cgpt-bg-workflow-get',A);
 assert.equal(v.workflow.goalStartedAt,65000);
 h.setNow(139000);
 const proof={user:'timed-user',assistant:'timed-assistant',assistantId:'timed-assistant-id'};
 const signal={itemId:id,turnKey:proof.assistantId,proof,goalToken:id,goalStatus:'COMPLETE'};
 await act('stable',signal);
 assert.equal(v.workflow.status,'complete');
 assert.equal(v.workflow.goalCompletedAt,139000);
 h.setNow(210000);
 await act('stable',signal);
 assert.equal(v.workflow.goalCompletedAt,139000);
 const restarted=harness({now:400000,initialStore:h.store});
 const restored=await restarted.message('cgpt-bg-workflow-get',A);
 assert.equal(restored.workflow.goalStartedAt,65000);
 assert.equal(restored.workflow.goalCompletedAt,139000);
 assert.equal(restored.workflow.status,'complete');
});

test('terminal repair corrects only a proven UNKNOWN result, without sending or fabricating time',async()=>{
 const h=harness({now:50000});
 await h.message('cgpt-bg-hydrate',A,{state:{...state(A),items:[],planBEnabled:false}});
 let v=await h.message('cgpt-bg-workflow-get',A),seq=0;
 const act=async(action,extra={})=>{v=await h.message('cgpt-bg-workflow-action',A,{action,version:v.version,actionId:'goal-repair-'+String(++seq).padStart(8,'0'),...extra});assert.equal(v.ok,true);return v;};
 await act('arm',{automatic:true});
 await act('submit',{text:'Recover goal',hostIdle:true,attachmentPresent:false});
 const item=v.state.items[0];
 assert.equal((await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'repair-receipt'})).ok,true);
 v=await h.message('cgpt-bg-workflow-get',A);
 const proof={user:'repair-user',assistant:'repair-answer',assistantId:'repair-answer-id'};
 const base={itemId:item.id,turnKey:proof.assistantId,proof};
 h.setNow(75000);await act('stable',base);
 assert.equal(v.workflow.status,'blocked');assert.equal(v.workflow.stableStatus,'UNKNOWN');
 const signal={action:'stable',repairTerminal:true,...base,goalToken:item.id,goalStatus:'COMPLETE'};
 assert.equal((await h.message('cgpt-bg-workflow-action',A,{...signal,proof:{...proof,user:'wrong'}})).ok,false);
 await act('stable',{...signal,goalToken:'wrong-token'});
 assert.equal(v.workflow.status,'blocked');
 await act('stable',{...signal,goalStatus:'CONTINUE'});
 assert.equal(v.workflow.status,'blocked');assert.equal(v.state.items.length,0);
 h.setNow(150000);await act('stable',signal);
 assert.equal(v.workflow.status,'complete');assert.equal(v.workflow.goalCompletedAt,75000);
 assert.equal(v.workflow.ready,false);assert.equal(v.state.items.length,0);
 await act('stable',{...signal,goalStatus:'BLOCKED'});
 assert.equal(v.workflow.status,'complete');
});

test('active stop-only Goal handoff requires new receipt; rejects stale proof; replay is idempotent',async()=>{
  for(const scenario of ['valid','missing','paused','complete','limit','cancelled','wrong-tab']){
    const h=harness(),initial={...state(A),items:[],planBEnabled:false};
    await h.message('cgpt-bg-hydrate',A,{state:initial});
    const get=route=>h.message('cgpt-bg-workflow-get',route);
    let seq=0;
    const act=async(route,action,extra={})=>h.message('cgpt-bg-workflow-action',route,
      {action,actionId:'handoff-goal-case-'+String(++seq).padStart(8,'0'),version:(await get(route)).version,...extra});
    await act(A,'arm',{automatic:true});
    const kickoff=await act(A,'submit',{text:'Exact original objective',hostIdle:true,attachmentPresent:false});
    const item=kickoff.state.items[0];
    const claim=await h.message('cgpt-bg-claim',A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1,expectedReceiptAt:0,baselineSignatures:[]});
    assert.equal(claim.ok,true);
    assert.equal((await h.message('cgpt-bg-recover-ack',A,{itemId:item.id,signature:'old-user-id'})).ok,true);
    const oldProof={user:'old-user-id:12:aaa',assistant:'old-answer:30:bbb',assistantId:'old-answer'};
    const old=await act(A,'stable',{itemId:item.id,turnKey:oldProof.assistantId,proof:oldProof,goalToken:item.id,goalStatus:scenario==='complete'?'COMPLETE':'CONTINUE'});
    assert.equal(old.ok,true);
    if(scenario==='paused')assert.equal((await act(A,'pause')).ok,true);
    if(scenario==='cancelled')assert.equal((await act(A,'cancel')).ok,true);
    if(scenario==='limit'){
      const registry=h.store['cgptLongChatLoader.backgroundQueues.v1'];
      registry.routes[A].workflow.sentCount=10;
      registry.routes[A].workflow.status='limit';
    }
    const before=await get(A);
    const prep=await h.message('cgpt-bg-handoff-prepare',A,{state:before.state});
    assert.equal(prep.ok,true);
    const commit={sourceRoute:A,ticket:prep.ticket,...(scenario==='missing'?{}:{introReceipt:{userId:'new-user-id',prompt:'Confirmed intro'}})};
    if(scenario==='wrong-tab'){
      assert.equal((await h.message('cgpt-bg-handoff-commit',B,commit,h.sender(B,99))).error,'invalid-handoff-ticket');
      continue;
    }
    const moved=await h.message('cgpt-bg-handoff-commit',B,commit);
    assert.equal(moved.ok,true);
    const after=await get(B);
    assert.equal(after.workflow.originalObjective,'Exact original objective');
    assert.equal(after.workflow.goalId,before.workflow.goalId);
    assert.equal((await get(A)).state.pausedForHandoff,true);
    assert.equal(after.state.items.length,0);
    if(!['valid','paused'].includes(scenario)){
      assert.equal(after.workflow.status,scenario==='missing'?'blocked':scenario);
      assert.equal(moved.handoffGoal,null);
      continue;
    }
    assert.equal(after.workflow.status,scenario==='paused'?'paused':'active');
    assert.equal(after.workflow.ready,false);
    assert.equal(after.workflow.sentCount,before.workflow.sentCount+(scenario==='paused'?0:1));
    assert.equal(after.workflow.stableProof,null);
    assert.equal(moved.handoffGoal.userId,'new-user-id');
    const id=after.workflow.lastItemId;
    assert.notEqual(id,item.id);
    assert.equal((await act(B,'stable',{itemId:id,turnKey:oldProof.assistantId,proof:oldProof,goalToken:id,goalStatus:'CONTINUE'})).error,'unmatched-handoff-reply');
    const retry=await h.message('cgpt-bg-handoff-commit',B,commit);
    assert.equal(retry.handoffGoal.itemId,id);
    assert.equal((await get(B)).workflow.sentCount,after.workflow.sentCount);
    const proof={user:'new-user-id:42:abc',assistant:'new-answer:20:def',assistantId:'new-answer'};
    const done=await act(B,'stable',{itemId:id,turnKey:proof.assistantId,proof,goalToken:id,goalStatus:'CONTINUE'});
    assert.equal(done.ok,true);assert.equal(done.workflow.ready,scenario!=='paused');
    assert.equal(done.workflow.handoffReply,undefined);
    assert.equal((await h.message('cgpt-bg-handoff-commit',B,commit)).handoffGoal,null);
    const opts={hostIdle:true,draftPresent:false,attachmentPresent:false,autoProof:proof};
    if(scenario==='paused'){
      assert.equal((await act(B,'continue',opts)).ok,false);
      assert.equal((await act(B,'resume')).workflow.ready,true);
    }
    const next=await act(B,'continue',opts);assert.equal(next.ok,true);
    assert.equal(next.state.items.length,1);
    assert.equal((await act(B,'continue',opts)).ok,false);
  }
});

test('edit release preserves unrelated pending receipts and never clears another edit token',async()=>{
 const token='user-edit:q1:owner',initial=state(A);
 initial.userPaused=true;initial.reason=token;
 initial.items.push({...initial.items[0],id:'q2',prompt:'Other receipt',sendPendingAt:49000,sendPendingRoute:A});
 const record={state:initial,revision:7,claims:{q2:{itemId:'q2',token:'pending-receipt',tabId:2}}};
 const h=harness({initialStore:{'cgptLongChatLoader.backgroundQueues.v1':{routes:{[A]:record}}}});
 const before=await h.message('cgpt-bg-hydrate',A,{state:initial});
 assert.equal(before.pending,true);
 assert.equal((await h.message('cgpt-bg-edit-release',A,{editToken:'user-edit:q1:other',paused:false})).ok,false);
 assert.equal((await h.message('cgpt-bg-edit-release',A,{editToken:token,paused:false},h.sender(B))).ok,false);
 const r=await h.message('cgpt-bg-edit-release',A,{editToken:token,paused:false});
 assert.equal(r.ok,true);assert.equal(r.state.userPaused,false);
 assert.deepEqual(JSON.parse(JSON.stringify(r.state.items)),JSON.parse(JSON.stringify(before.state.items)));
 const after=await h.message('cgpt-bg-hydrate',A,{state:initial});
 assert.equal(after.pending,true);assert.equal(after.pendingItemIds[0],'q2');
 const retry=await h.message('cgpt-bg-edit-release',A,{editToken:token,paused:false});
 assert.equal(retry.revision,r.revision,'lost ack retry does not mutate');
});

test("legacy edit lease expires within five seconds and leaves queue manually resumable",async()=>{
 const h=harness({now:50000}),token="user-edit:q1:old-build";
 const initial=await h.message("cgpt-bg-hydrate",A,{state:{...state(A),userPaused:true,reason:token}});
 const check=()=>h.message("cgpt-bg-edit-lease",A,{editToken:token,renew:false});
 assert.equal((await check()).state.reason,token);
 h.setNow(54999);assert.equal((await check()).state.reason,token);
 h.setNow(55000);const expired=await check();
 assert.equal(expired.state.reason,"user-edit-timeout");
 assert.equal(expired.state.userPaused,true);
 assert.equal(JSON.stringify(expired.state.items),JSON.stringify(initial.state.items));
 const r=await h.message("cgpt-bg-update",A,{state:{...expired.state,userPaused:false,reason:"user-resumed"},revision:expired.revision});
 assert.equal(r.ok,true);assert.equal(r.state.userPaused,false);
});
test("active exact edit renews lease; stale peer cannot extend it",async()=>{
 const h=harness({now:50000}),token="user-edit:q1:live";
 await h.message("cgpt-bg-hydrate",A,{state:{...state(A),userPaused:true,reason:token}});
 const renew=(editToken=token)=>h.message("cgpt-bg-edit-lease",A,{editToken,renew:true});
 await renew();h.setNow(54000);await renew();
 h.setNow(58000);assert.equal((await renew("user-edit:q1:peer")).state.reason,token);
 h.setNow(59000);assert.equal((await renew()).state.reason,"user-edit-timeout");
});

test("explicit reset of stale unconfirmed send preserves repeats and FIFO",async()=>{
 const h=harness({now:50000}),original=state(A);
 original.items.push({...original.items[0],id:"other",prompt:"Next"});
 const base=await h.message("cgpt-bg-hydrate",A,{state:original});
 const claim=await h.message("cgpt-bg-claim",A,{itemId:"q1",revision:base.revision});
 assert.equal(claim.ok,true);
 const claimed=await h.message("cgpt-bg-hydrate",A,{state:original});
 const pendingAt=Math.max(claimed.state.items[0].sendPendingAt||0,claimed.state.items[0].planBPendingAt||0);
 assert.ok(pendingAt);
 const reset=(at=pendingAt)=>h.message("cgpt-bg-review-release",A,{itemId:"q1",retryConfirmed:true,pendingAt:at});
 assert.equal((await reset()).ok,false);
 h.setNow(66000);assert.equal((await reset(pendingAt-1)).ok,false);
 const r=await reset();assert.equal(r.ok,true);
 assert.equal(r.state.userPaused,true);assert.equal(r.state.items[0].repeatRemaining,2);
 assert.equal(r.state.items[0].sendPendingAt,0);
 assert.equal(r.state.items[1].id,"other");
 assert.equal((await reset()).ok,false);
});

test("abandoned Goal edit lease releases without activating a paused goal",async()=>{
 const h=harness({now:50000});await h.message("cgpt-bg-hydrate",A,{state:{...state(A,{planBEnabled:false}),items:[]}});
 const get=()=>h.message("cgpt-bg-workflow-get",A);
 let n=0;const act=async(action,extra={})=>h.message("cgpt-bg-workflow-action",A,{action,actionId:"goal-lease-"+String(++n).padStart(4,"0"),version:(await get()).version,...extra});
 await act("arm",{automatic:true});await act("submit",{hostIdle:true,attachmentPresent:false,draftPresent:false,text:"old objective"});
 const item=(await get()).state.items[0];
 assert.equal((await h.message("cgpt-bg-claim",A,{itemId:item.id,expectedPrompt:item.prompt,expectedRemaining:1})).ok,true);
 assert.equal((await h.message("cgpt-bg-recover-ack",A,{itemId:item.id,signature:"goal-lease-receipt"})).ok,true);
 await act("stable",{itemId:item.id,turnKey:"assistant-one",goalToken:item.id,goalStatus:"CONTINUE"});
 await act("pause");
 const edit=await act("edit-begin");assert.equal(edit.ok,true);
 h.setNow(54000);assert.equal((await h.message("cgpt-bg-goal-edit-lease",A,{editToken:edit.workflow.editToken,renew:true},h.sender(A,88))).workflow.editToken,edit.workflow.editToken);
 h.setNow(55000);const expired=await h.message("cgpt-bg-goal-edit-lease",A,{renew:false});
 assert.equal(expired.workflow.editToken,undefined);assert.equal(expired.workflow.status,"paused");assert.equal(expired.workflow.originalObjective,"old objective");
});


test("OSS migration: legacy uncertain send stays locked across restart and peer edits",async()=>{
 const initial=state(A);
 initial.items[0].planBPendingAt=20000;
 initial.items[0].planBLastSentAt=10000;
 const claims={q1:{itemId:"q1",tabId:1,token:"old-claim",claimedAt:20000}};
 const h=harness({initialStore:{"cgptLongChatLoader.backgroundQueues.v1":{routes:{[A]:{state:initial,revision:1,claims}}}}});
 const first=await h.message("cgpt-bg-hydrate",A,{state:initial});
 const item=first.state.items[0];
 assert.equal(item.prompt,"Ready to send");
 assert.equal(item.repeatRemaining,2);
 assert.equal(item.sendPendingAt,20000);
 assert.equal(item.lastReceiptAt,10000);
 assert.equal(item.manualReviewRequired,true);
 assert.equal(first.state.userPaused,true);
 assert.ok(Object.keys(item).every(k=>!/^planB|^planAAntiFreeze/.test(k)));
 assert.equal((await h.message("cgpt-bg-recover-ack",A,{itemId:"q1",signature:"old-native"})).ok,false);
 assert.equal((await h.message("cgpt-bg-release",A,{itemId:"q1",token:"old-claim"})).ok,false);
 const bad=JSON.parse(JSON.stringify(first.state));delete bad.items[0].manualReviewRequired;
 assert.equal((await h.message("cgpt-bg-update",A,{state:bad,revision:first.revision})).ok,false);
 const restarted=harness({initialStore:h.store});
 const second=await restarted.message("cgpt-bg-hydrate",A,{state:initial});
 assert.equal(second.revision,first.revision);
 assert.equal(second.state.items[0].manualReviewRequired,true);
 const review=await restarted.message("cgpt-bg-review-release",A,{itemId:"q1",pendingAt:20000,retryConfirmed:true});
 assert.equal(review.ok,true);
 assert.equal(review.state.items[0].manualReviewRequired,undefined);
 assert.equal(review.state.items[0].repeatRemaining,2);
 assert.equal(review.state.items[0].sendPendingAt,0);
 assert.equal(review.state.userPaused,true);
});

test("OSS edit expiry: exact owner can cancel, stale or changed owner cannot resume",async()=>{
 const h=harness({now:50000}),token="user-edit:q1:reload";
 await h.message("cgpt-bg-hydrate",A,{state:{...state(A),userPaused:true,reason:token}});
 await h.message("cgpt-bg-edit-lease",A,{editToken:token,renew:false});
 h.setNow(56000);
 const expired=await h.message("cgpt-bg-edit-lease",A,{editToken:token,renew:false});
 assert.equal(expired.state.reason,"user-edit-timeout");
 const wrong=await h.message("cgpt-bg-edit-release",A,{editToken:"user-edit:q1:other",paused:false});
 assert.equal(wrong.state.userPaused,true);
 const released=await h.message("cgpt-bg-edit-release",A,{editToken:token,paused:false});
 assert.equal(released.state.userPaused,false);
 assert.equal(released.state.reason,"user-edit-restored");
 assert.equal(released.state.items[0].repeatRemaining,2);
});
