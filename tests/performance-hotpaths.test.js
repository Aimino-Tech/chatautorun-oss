const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../content.js'),'utf8');
function extract(start,end) {
  return source.slice(source.indexOf('    function '+start+'('),source.indexOf('    function '+end+'('));
}
test('plain native draft mutations do not trigger either observer or fake active reply',()=>{
  class Element {
    constructor(editor=false,extension=false){this.editor=editor;this.extension=extension}
    closest(){return this.editor?this:null}
    matches(selector){return selector.startsWith('p, br') }
    querySelector(){return null}
  }
  let active=0;
  const c={Element,isExtensionUi:e=>e.extension,isInsideMessageOrComposer:()=>true,markActiveReply:()=>active++,ACTIVE_REPLY_IDLE_GRACE_MS:5000};
  vm.createContext(c);
  vm.runInContext(extract('isPlainDraftMutation','isRelevantNode'),c);
  const editor=new Element(true),message=new Element(),extension=new Element(false,true);
  const text=parentElement=>({type:'characterData',target:{parentElement}});
  for(let i=0;i<1000;i++){
    assert.equal(c.isRelevantMutation(text(editor)),false);
    assert.equal(c.isComposerMutation(text(editor)),false);
    assert.equal(c.isRelevantMutation({type:'childList',target:editor,addedNodes:[{nodeType:3}],removedNodes:[]}),false);
  }
  assert.equal(active,0);
  assert.equal(c.isRelevantMutation(text(extension)),false);
  assert.equal(c.isRelevantMutation(text(message)),true);
  assert.equal(active,1);
  assert.equal(c.isComposerMutation({type:'attributes',target:editor}),true);
  assert.equal(c.isComposerMutation({type:'childList',target:editor,addedNodes:[{nodeType:1}],removedNodes:[]}),true);
});
test('no alert: stream-error check never resolves the transcript',()=>{
  let walks=0;
  const c={getMessageScope:()=>({}),safeQueryAll:()=>[],queryMessageTurns:()=>{walks++;return []},isLikelyUserTurn:()=>true};
  vm.createContext(c);vm.runInContext(extract('findNativeStreamError','recoverNativeStreamError'),c);
  for(let i=0;i<1000;i++)assert.equal(c.findNativeStreamError(),null);
  assert.equal(walks,0);
});
test('real provider stream error remains eligible, user alert is excluded',()=>{
  const retry={disabled:false,getAttribute:()=>null,textContent:'Try again'};
  const alert={textContent:'Error in message stream. Try again'};
  const user={contains:()=>false,compareDocumentPosition:()=>4};
  let inside=false;
  const c={getMessageScope:()=>({}),safeQueryAll:s=>s==='button'?[retry]:[alert],queryMessageTurns:()=>[user],isLikelyUserTurn:()=>true,Node:{DOCUMENT_POSITION_FOLLOWING:4},isExtensionUi:()=>false,isVisibleDomElement:()=>true,isInsideUserTurnOrComposer:()=>inside};
  vm.createContext(c);vm.runInContext(extract('findNativeStreamError','recoverNativeStreamError'),c);
  assert.equal(c.findNativeStreamError().retry,retry);
  inside=true;assert.equal(c.findNativeStreamError(),null);
});
test('dirty UI refresh and adaptive worker keep one fallback, independent deadline and cleanup',()=>{
  let id=0;const timers=new Map();const route='https://chatgpt.com/c/test';
  const c={document:{body:{},querySelectorAll(){},getElementById(){}},window:{
    setInterval(fn,ms){timers.set(++id,{fn,ms,repeat:true});return id},
    setTimeout(fn,ms){timers.set(++id,{fn,ms,repeat:false});return id},
    clearInterval:i=>timers.delete(i),clearTimeout:i=>timers.delete(i)},
    clearInterval:i=>timers.delete(i),nextPromptQueueTimer:0,nextPromptCountdownTimer:0,nextPromptDeadlineTimer:0,nextPromptDeadlineAt:0,
    NEXT_PROMPT_CHECK_INTERVAL_MS:1500,lastQueuePollAt:0,queueUiDirty:true,lastQueueUiMountAt:0,inlineDrag:null,inlineRoot:{isConnected:true},nextPromptPanel:null,nextPromptToggleButton:null,
    nextPromptSendFlight:null,nextPromptInputReady:null,pendingNativeClicks:[],pendingQueueAdds:[],pendingSendNow:[],
    backgroundClaim:null,backgroundHydrateFlight:null,backgroundQueueSyncFailed:false,peerQueueRefresh:null,editSyncRevisions:new Map(),
    impactWatchRoute:'',imageReplay:null,imageCaptureFlight:false,dictationIntent:null,plainCaptureFlight:null,watchTransientLocks:()=>{},watchNativeEditLease:()=>{},automationWatchdogStopped:false,
    readPlanAReplyBarrier:()=>null,getRecoveryState:()=>null,backgroundQueueEnabledFor:()=>true,backgroundHydratedRoute:route,
    controllerIsOwner:()=>true,currentRouteKey:()=>route,state:{items:[]},getActiveNextPromptQueueState(){return c.state},
    renderNextPromptPanel(){c.mountInlineQueue(c.state)},mountInlineQueue(state){c.mounts++;c.queueUiDirty=false;c.lastQueueUiMountAt=Date.now();},
    updateQueueCountdowns(){c.countdowns++},processNextPromptQueue(){c.workers++},checkNavigation(){},scheduleScan(){},mounts:0,countdowns:0,workers:0};
  vm.createContext(c);vm.runInContext(extract('refreshQueueUi','startNavigationWatcher'),c);
  const fire=ms=>{const [key,t]=[...timers].find(([,v])=>v.ms===ms);if(!t.repeat)timers.delete(key);t.fn();};
  c.startNextPromptQueueLoop();c.startNextPromptQueueLoop();assert.equal(timers.size,2);
  assert.ok([...timers.values()].some(t=>t.ms===1500&&t.repeat));
  assert.equal(c.queuePollInterval(),4000);
  fire(1000);assert.equal(c.mounts,1);assert.equal(c.countdowns,1);
  c.queueUiDirty=true;fire(1000);assert.equal(c.mounts,2);assert.equal(c.countdowns,2);
  c.state={items:[{id:'q'}]};assert.equal(c.queuePollInterval(),1500);fire(1500);assert.equal(c.workers,1);assert.equal(timers.size,2);
  fire(1500);assert.equal(c.workers,2);
  c.resumeNextPromptQueueLoop();assert.equal(timers.size,2);
  c.stopNextPromptQueueLoop();assert.equal(timers.size,0);
});
test('tombstones reuse fresh decoded snapshot without reading storage again',()=>{
  let reads=0;
  const c={NEXT_PROMPT_QUEUES_KEY:'queue',sessionStorage:{getItem(){reads++;return '{"removedItems":["fresh"]}'}}};
  vm.createContext(c);vm.runInContext(extract('readRemovedQueueItemKeys','readNextPromptQueues'),c);
  assert.deepEqual([...c.readRemovedQueueItemKeys({removedItems:['old',42]})],['old']);
  assert.equal(reads,0);
  assert.deepEqual([...c.readRemovedQueueItemKeys()],['fresh']);assert.equal(reads,1);
});

test('Stop search uses one composer lookup, skips ordinary button layout and preserves scope priority',()=>{
 const scope={},body={},composer={};let composerReads=0,visibleReads=0,semanticReads=0;
 const button=(stop,visible=true,owner=null)=>({stop,visible,owner,disabled:false,closest:()=>owner,getAttribute:()=>null});
 const ordinary=Array.from({length:200},()=>button(false));
 const hidden=button(true,false),local=button(true),portal=button(true);
 let localButtons=[...ordinary,hidden,local],globalButtons=[...localButtons,portal];
 const c={document:{body,documentElement:{}},foregroundChatSurface:()=>null,getMessageScope:()=>scope,getComposerScope:()=>{composerReads++;return composer},safeQueryAll:(s,r)=>r===scope?localButtons:globalButtons,isExtensionUi:()=>false,isNativeGenerationStop:(b,cs)=>{assert.equal(cs,composer);semanticReads++;return b.stop},isVisibleDomElement:b=>{visibleReads++;return b.visible}};
 vm.createContext(c);const start=source.indexOf('    function findHourlyStopButton('),end=source.indexOf('    const STOP_BUTTON_HYDRATION_MS',start);vm.runInContext(source.slice(start,end),c);
 assert.equal(c.findHourlyStopButton(),local);assert.equal(composerReads,1);assert.equal(visibleReads,2);
 localButtons=[...ordinary,hidden];globalButtons=[...localButtons,portal];composerReads=visibleReads=semanticReads=0;
 assert.equal(c.findHourlyStopButton(),portal);assert.equal(composerReads,1);assert.equal(visibleReads,2);assert.equal(semanticReads,202);
});

test('local native Send avoids the global button query',()=>{
 class HTMLElement {constructor(){this.parentElement={};}closest(){return this.parentElement}}
 const composer=new HTMLElement(),send={};const root={};let global=0;
 const c={dotsRoute:()=>false,HTMLElement,document:{body:root},safeQueryAll:(_s,n)=>{if(n===root)global++;return [send]},isExplicitSendButton:b=>b===send};
 vm.createContext(c);vm.runInContext(extract('findSendButton','isUnambiguousGlobalSendButton'),c);
 assert.equal(c.findSendButton(composer),send);assert.equal(global,0);
});
test('fresh normalized queue read avoids a second normalization pass',()=>{
 const state={routeKey:'r',items:[{id:'one'}],queued:false};
 let normalizations=0;
 const c={currentRouteKey:()=> 'r',readNextPromptQueues:()=>({r:state}),normalizeNextPromptQueueState:()=>{normalizations++;return {items:[]}}};
 vm.createContext(c);vm.runInContext(extract('readNextPromptQueueState','writeNextPromptQueueState'),c);
 const result=c.readNextPromptQueueState();assert.equal(result.queued,true);assert.equal(result.items.length,1);assert.equal(normalizations,0);
});
test('UI-only mutation batch never triggers a full transcript scan',()=>{
 class Element{constructor(extension=false){this.extension=extension}closest(){return null}}
 const c={Element,isExtensionUi:e=>e.extension,isInsideMessageOrComposer:()=>true};
 vm.createContext(c);vm.runInContext(extract('isPlainDraftMutation','isRelevantNode'),c);
 const mutation={type:'childList',target:new Element(),addedNodes:[new Element(true)],removedNodes:[]};
 assert.equal(c.isComposerMutation(mutation),false);assert.equal(c.isRelevantMutation(mutation),false);
});

test('draft readiness coalesces 100 keystrokes, immediate empty and special input',()=>{
  let id=0,checks=0;const tasks=new Map(),form={};
  const editor={textContent:'a',isConnected:true,closest:()=>form};
  const c={window:{setTimeout(fn){tasks.set(++id,fn);return id},clearTimeout(i){tasks.delete(i)}},
    dotsRoute:()=>false,controllerIsOwner:()=>true,findComposer:()=>editor,nativeCaptureButton:{isConnected:true,closest:()=>form},syncSplitReadiness(){checks++}};
  vm.createContext(c);
  const a=source.indexOf('    let draftReadinessTimer ='),b=source.indexOf('    function observePlainDraftReadiness(',a);
  vm.runInContext(source.slice(a,b),c);
  for(let i=0;i<100;i++){editor.textContent+='a';c.scheduleDraftReadiness(editor,'insertText');}
  assert.equal(checks,1);assert.equal(tasks.size,1);
  const [key,fn]=[...tasks][0];tasks.delete(key);fn();assert.equal(checks,2);
  editor.textContent='';c.scheduleDraftReadiness(editor,'deleteContentBackward');assert.equal(checks,3);
  editor.textContent='paste';c.scheduleDraftReadiness(editor,'insertFromPaste');assert.equal(checks,4);
  c.cancelDraftReadiness();assert.equal(tasks.size,0);
});

test('reply probe resolves each native Stop scope once per synchronous check',()=>{
 const editor={},composer={},messages={};let composerReads=0,hourlyReads=0,stopReads=0;
 const c={findComposer:()=>{composerReads++;return editor},getComposerScope:e=>{assert.equal(e,editor);return composer},getMessageScope:()=>messages,
   findStopControl:(scope,cs)=>{assert.equal(cs,composer);stopReads++;return scope===composer?{}:null},
   findHourlyStopButton:cs=>{assert.equal(cs,composer);hourlyReads++;return null}};
 vm.createContext(c);vm.runInContext(extract('createReplyProbe','isPlanAReplyActive'),c);
 const p=c.createReplyProbe();assert.equal(p.stop(messages),null);assert.equal(p.stop(messages),null);
 assert.ok(p.stop(composer));assert.ok(p.stop(composer));assert.equal(p.hourly(),null);assert.equal(p.hourly(),null);
 assert.equal(composerReads,1);assert.equal(stopReads,2);assert.equal(hourlyReads,1);
 c.createReplyProbe().hourly();assert.equal(hourlyReads,2);
});

test('shared observer retains composer and transcript classifications',()=>{
 const messages={},editor={},outside={};let checks=0;
 const c={isRelevantMutation:m=>m.target===messages,isComposerScopeMutation:()=>true,isComposerMutation:m=>{checks++;return m.target===editor}};
 vm.createContext(c);vm.runInContext(extract('classifyObserverBatch','stopObserver'),c);
 const result=c.classifyObserverBatch([{target:messages},{target:outside},{target:editor}],{contains:n=>n===editor});
 assert.equal(result.relevant,true);assert.equal(result.composer,true);assert.equal(checks,1);
});

test('observer wakeups coalesce with recent worker without delaying critical control events',()=>{
 const c={currentRouteKey:()=>'route',lastQueueWorkerRoute:'route',lastQueueWorkerScanAt:1000,NEXT_PROMPT_CHECK_INTERVAL_MS:1500,queueUiDirty:false,
  peerQueueRefresh:null,pendingChatSwitch:null,nextPromptInputReady:null,pendingNativeClicks:[],pendingSendNow:[],nextPromptSendFlight:null};
 vm.createContext(c);vm.runInContext(extract('shouldWakeQueueFromScan','scanAndApply'),c);
 for(let i=0;i<1000;i++)assert.equal(c.shouldWakeQueueFromScan(true,1500),false);
 assert.equal(c.shouldWakeQueueFromScan(false,1500),true);
 assert.equal(c.shouldWakeQueueFromScan(true,2500),true);
 c.peerQueueRefresh={};assert.equal(c.shouldWakeQueueFromScan(true,1500),true);c.peerQueueRefresh=null;
 c.queueUiDirty=true;assert.equal(c.shouldWakeQueueFromScan(true,1500),true);c.queueUiDirty=false;
 c.lastQueueWorkerRoute='old';assert.equal(c.shouldWakeQueueFromScan(true,1500),true);
});

test('composer observer excludes transcript streaming but observes composer and remounts',()=>{
 class Element {
   constructor(parent=null,kind=''){this.parent=parent;this.kind=kind;}
   contains(n){for(let p=n;p;p=p.parent)if(p===this)return true;return false;}
   closest(){for(let p=this;p;p=p.parent)if(p.kind==='turn')return p;return null;}
   matches(){return this.kind==='editor';}
   querySelector(){return this.editor||null;}
 }
 const body=new Element(),form=new Element(body),editor=new Element(form,'editor'),turn=new Element(body,'turn'),para=new Element(turn);
 const replacement=new Element(body);replacement.editor=new Element(replacement,'editor');
 const c={Element,TURN_CLOSEST_SELECTOR:'article',isExtensionUi:()=>false};
 vm.createContext(c);vm.runInContext(extract('isComposerScopeMutation','isComposerMutation'),c);
 const check=(type,target,addedNodes=[],removedNodes=[])=>c.isComposerScopeMutation({type,target,addedNodes,removedNodes},form);
 assert.equal(check('characterData',{parentElement:para}),false);
 assert.equal(check('childList',turn,[para]),false);
 assert.equal(check('childList',body,[turn]),false);
 assert.equal(check('characterData',{parentElement:editor}),true);
 assert.equal(check('attributes',body),true);
 assert.equal(check('childList',body,[replacement],[form]),true);
});

test('historical marker batch preserves direct and descendant visibility; normal turns need no layout reads',()=>{
 class Element {
   constructor(parent=null,marker=false,visible=true){this.parentElement=parent;this.marker=marker;this.visible=visible;}
   contains(n){for(let p=n;p;p=p.parentElement)if(p===this)return true;return false;}
   matches(){return this.marker==='descendant';}
 }
 const root=new Element(),ordinary=Array.from({length:500},()=>new Element(root));
 const direct=new Element(root,'direct'),desc=new Element(root),child=new Element(desc,'descendant');
 const hidden=new Element(root,false,false),hiddenChild=new Element(hidden,'descendant');
 const tail=new Element(root),tailChild=new Element(tail,'descendant');
 let queries=0,layout=0;
 const c={HTMLElement:Element,getMessageScope:()=>root,safeQueryAll:()=>{queries++;return [direct,child,hiddenChild,tailChild]},
 isStreamingIndicatorElement:n=>n.marker==='direct'&&n.visible,isVisibleDomElement:n=>{layout++;return n.visible},hasStreamingMarker:()=>{throw Error('unexpected fallback')}};
 vm.createContext(c);vm.runInContext(extract('addHistoricalStreamingIndexes','addViewportProtectedIndexes'),c);
 const turns=[...ordinary,direct,desc,hidden,tail],indexes=new Set([503]);
 c.addHistoricalStreamingIndexes(turns,503,indexes);
 assert.deepEqual([...indexes].sort((a,b)=>a-b),[500,501,503]);assert.equal(queries,1);assert.equal(layout,3);
});

test('reply stability shares one fingerprint per turn within a fresh observation',()=>{
 const user={role:'user'},assistant={role:'assistant'};let hashes=0,queueReads=0;
 const c={queryMessageTurns:()=>[user,assistant],isLikelyUserTurn:t=>t.role==='user',
  isLikelyAssistantTurn:t=>t.role==='assistant',userTurnSignature:()=>'u',currentRouteKey:()=>'route',
  replyGate:{route:'route',lastUserSignature:'u',idleSince:0,assistantSnapshot:''},
  getActiveNextPromptQueueState:()=>{queueReads++;return {items:[{id:'q'}],planBEnabled:false}},
  planATurnFingerprint:t=>{hashes++;return t.role+'-hash'},goalModeItem:()=>false,CLICK_FIRST_QUEUE_MODE:true,
  isPlanAReplyActive:(turns,e,p,fingerprint)=>{assert.equal(fingerprint(user),'user-hash');assert.equal(fingerprint(assistant),'assistant-hash');return false;}};
 vm.createContext(c);vm.runInContext(extract('observeQueuedReplyStability','processNextPromptQueueOnce'),c);
 c.observeQueuedReplyStability({items:[{id:'q'}],planBEnabled:false});
 assert.equal(hashes,2);assert.equal(queueReads,0);assert.equal(c.replyGate.assistantSnapshot,'assistant-hash');
 c.observeQueuedReplyStability();assert.equal(hashes,4);assert.equal(queueReads,1);
});

test('rate-limit traversal excludes history and composer before visibility work',()=>{
 class Element {
   constructor(tag='div',excluded=false,visible=true,text=''){this.tagName=tag;this.excluded=excluded;this.visible=visible;this.children=[];this.childNodes=text?[{textContent:text}]:[];}
   matches(){return this.excluded;}
 }
 const root=new Element(),history=Array.from({length:500},()=>new Element('article',true,true,'rate limit'));
 const visible=new Element('div',false,true,'Too many requests'),hidden=new Element('div',false,false,'hidden rate limit');
 root.children=[...history,new Element('script',false,true,'script'),visible,hidden];
 let layout=0;
 const c={Element,TURN_CLOSEST_SELECTOR:'article',isExtensionUi:()=>false,isVisibleDomElement:n=>{layout++;return n.visible}};
 vm.createContext(c);vm.runInContext(extract('collectRateLimitNoticeText','showNextPromptToast'),c);
 assert.equal(c.collectRateLimitNoticeText(root),'Too many requests');assert.equal(layout,2);
});

test('reply probe resolves transcript lazily once and never reuses it across cycles',()=>{
 let reads=0;
 const c={findComposer:()=>null,getComposerScope:()=>null,getMessageScope:()=>null,
   queryMessageTurns:()=>[++reads],findStopControl:()=>null,findHourlyStopButton:()=>null};
 vm.createContext(c);vm.runInContext(extract('createReplyProbe','isPlanAReplyActive'),c);
 const first=c.createReplyProbe();assert.equal(reads,0);
 assert.equal(first.turns()[0],1);assert.equal(first.turns()[0],1);
 assert.equal(c.createReplyProbe().turns()[0],2);assert.equal(reads,2);
});

test('active native Stop bypasses full transcript and fingerprint work for queued mode replies',()=>{
 const c={getActiveNextPromptQueueState:()=>({items:[{id:'b2-goal'}]}),
  queryMessageTurns:()=>{throw Error('streaming transcript must not be scanned')},
  planATurnFingerprint:()=>{throw Error('streaming text must not be hashed')},
  planAVisualIdleEvidence:{},planAAutoSendReady:{},replyGate:{idleSince:100,assistantSnapshot:'old'}};
 vm.createContext(c);vm.runInContext(extract('observeQueuedReplyStability','processNextPromptQueueOnce'),c);
 const scope={};const result=c.observeQueuedReplyStability(undefined,{composerScope:scope,stop:s=>s===scope,turns:()=>{throw Error('unexpected turns')}});
 assert.equal(result.activeReply,true);assert.equal(c.replyGate.idleSince,0);assert.equal(c.replyGate.assistantSnapshot,'');
 assert.equal(c.planAVisualIdleEvidence,null);assert.equal(c.planAAutoSendReady,null);
});

test('queue without pending send receipts avoids transcript reconciliation entirely',()=>{
 const c={currentRouteKey:()=>'route',imageItem:()=>false,nextPromptSendFlight:null,
  queryMessageTurns:()=>{throw Error('no pending receipt, no transcript scan')}};
 vm.createContext(c);vm.runInContext(extract('reconcileQueuedSubmissionPending','hasQueuedPromptSubmissionStarted'),c);
 assert.equal(c.reconcileQueuedSubmissionPending({items:[]}),false);
 assert.equal(c.reconcileQueuedSubmissionPending({items:[{id:'b2-goal',sendPendingAt:0},{id:'other',sendPendingAt:10,sendPendingRoute:'elsewhere'}]}),false);
});

test('reply fingerprint memo is exact-input bound, detects edited text and IDs, and retains only two turns',()=>{
 const begin=source.indexOf('    const replyFingerprintCache = new Map;'),end=source.indexOf('    function readPlanAReplyEvidence(',begin);
 assert.ok(begin>=0&&end>begin);
 let normalizations=0;
 const c={compactQueueText:s=>{normalizations++;return s.replace(/\s+/g,' ').trim()},durableUserTurnSignature:t=>t.id};
 vm.createContext(c);const f=vm.runInContext(source.slice(begin,end)+'\n({planATurnFingerprint,replyFingerprintCache})',c);
 const t={id:'a',textContent:'original'};
 const first=f.planATurnFingerprint(t);
 assert.equal(f.planATurnFingerprint(t),first);assert.equal(normalizations,1);
 t.textContent='changed';assert.notEqual(f.planATurnFingerprint(t),first);assert.equal(normalizations,2);
 t.id='b';assert.match(f.planATurnFingerprint(t),/^b:/);assert.equal(normalizations,3);
 f.planATurnFingerprint({id:'c',textContent:'c'});f.planATurnFingerprint({id:'d',textContent:'d'});
 assert.equal(f.replyFingerprintCache.size,2);
 assert.equal(f.replyFingerprintCache.has(t),false);
});

test('plain capture can skip mode GET only with a confirmed off-mode route and version',()=>{
 const c={};vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('  function fastPlainCaptureMode('),source.indexOf('  async function commitComposerMode(')),c);
 const route='https://chatgpt.com/c/test',state={ok:true,route,modeVersion:7,boost:false,workflow:null};
 assert.equal(c.fastPlainCaptureMode(route,state,null,null).version,7);
 for(const bad of [{...state,boost:true},{...state,workflow:{status:'active'}},{...state,workflow:{status:'armed'}},{...state,route:'other'},{...state,ok:false},{...state,modeVersion:undefined}])assert.equal(c.fastPlainCaptureMode(route,bad,null,null),null);
 assert.equal(c.fastPlainCaptureMode(route,state,{route,version:8},null),null);
 assert.equal(c.fastPlainCaptureMode(route,state,null,{route}),null);
});
