'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {TextEncoder}=require('node:util');
const mainWorld=fs.readFileSync(path.join(__dirname,'..','mainWorld.js'),'utf8');
const content=fs.readFileSync(path.join(__dirname,'..','content.js'),'utf8');

function fixture(route='/c/target',pendingAt=[]) {
 const start=mainWorld.indexOf('  function rememberNativeConversationUserReceipts(');
 const end=mainWorld.indexOf('\n\n  const DEFAULT_SETTINGS',start);
 assert.ok(start>=0&&end>start,'GET receipt helpers are present');
 const attributes=new Map(),events=[];
 const location={origin:'https://chatgpt.com',pathname:route,href:'https://chatgpt.com'+route};
 const ctx={crypto:crypto.webcrypto,TextEncoder,TextDecoder,URL,Date,Promise,Uint8Array,setTimeout,clearTimeout,
  location,document:{documentElement:{setAttribute(k,v){attributes.set(k,v)}}},
  window:{dispatchEvent(event){events.push(event.type)}},
  Event:class{constructor(type){this.type=type}},
  NATIVE_RECEIPTS_ATTR:'data-cgpt-lb-native-user-receipts',
  NATIVE_RECEIPTS_EVENT:'cgpt-lb-native-user-receipts-updated',
  readPendingReceiptIntent:()=>({pendingAt})};
 vm.createContext(ctx);vm.runInContext(mainWorld.slice(start,end),ctx,{filename:'mainWorld-get-receipts.js'});
 return {ctx,attributes,events};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('existing conversation GET derives hash-only user receipts without raw prompt or assistant content',async()=>{
 const f=fixture('/c/target',[1700000000000]);
 f.ctx.rememberNativeConversationUserReceipts({mapping:{
  a:{message:{id:'user-receipt-a1',author:{role:'user'},create_time:1700000000,content:{parts:['  Message   with  spaces  ']}}},
  b:{message:{id:'assistant-1',author:{role:'assistant'},create_time:1700000001,content:{parts:['Secret assistant content']}}}
 }},'https://chatgpt.com/backend-api/f/conversation/target');
 await settle();
 const raw=f.attributes.get('data-cgpt-lb-native-user-receipts');
 assert.ok(raw);
 const value=JSON.parse(raw);
 assert.equal(value.route,'https://chatgpt.com/c/target');
 assert.equal(value.messages.length,1);
 assert.equal(value.messages[0].id,'user-receipt-a1');
 assert.equal(value.messages[0].at,1700000000*1000);
 assert.equal(value.messages[0].digest,crypto.createHash('sha256').update('Message with spaces').digest('hex'));
 assert.equal(value.messages[0].length,'Message with spaces'.length);
 assert.ok(!raw.includes('Message with spaces'));
 assert.ok(!raw.includes('Secret assistant content'));
 assert.deepEqual(f.events,['cgpt-lb-native-user-receipts-updated']);
});

test('a different conversation cannot provide a pending claim receipt',async()=>{
 const f=fixture();
 f.ctx.rememberNativeConversationUserReceipts({mapping:{a:{message:{
  id:'user-from-other-chat',author:{role:'user'},create_time:1700000000,content:{parts:['Same text']}}}}},
  'https://chatgpt.com/backend-api/f/conversation/other');
 await settle();
 assert.equal(f.attributes.size,0);
 assert.equal(f.events.length,0);
});

test('old pending receipt survives more than 250 newer user turns',async()=>{
 const pendingAt=1700000000*1000;
 const f=fixture('/c/target',[pendingAt]);
 const mapping={old:{message:{id:'old-pending-user-receipt',author:{role:'user'},create_time:1700000002,
  content:{parts:['Claimed but missing from current DOM']}}}};
 for(let i=0;i<260;i++)mapping['newer-'+i]={message:{
  id:'newer-user-'+i,author:{role:'user'},create_time:1700000020+i,
  content:{parts:['Other conversation message '+i]}}};
 await f.ctx.rememberNativeConversationUserReceipts({mapping},'https://chatgpt.com/backend-api/conversation/target');
 const parsed=JSON.parse(f.attributes.get('data-cgpt-lb-native-user-receipts'));
 assert.ok(parsed.messages.some(x=>x.id==='old-pending-user-receipt'));
 assert.ok(!JSON.stringify(parsed).includes('Claimed but missing from current DOM'));
});

test('document receipt contains only a digest and count of attachment metadata',async()=>{
 const f=fixture('/c/target',[1700000000000]);
 const message={id:'user-doc-123',author:{role:'user'},create_time:1700000000,
  content:{parts:['Read this']},metadata:{attachments:[{name:'private.pdf',size:321},{name:'private.docx',size:456}]}};
 await f.ctx.rememberNativeConversationUserReceipts({mapping:{a:{message}}},
  'https://chatgpt.com/backend-api/conversation/target');
 const raw=f.attributes.get('data-cgpt-lb-native-user-receipts');
 const r=JSON.parse(raw).messages[0];
 assert.equal(r.attachmentCount,2);
 assert.equal(r.attachmentDigest,crypto.createHash('sha256').update(JSON.stringify([['private.docx',456],['private.pdf',321]])).digest('hex'));
 assert.ok(!raw.includes('private.pdf'));
 assert.ok(!raw.includes('private.docx'));
});

test('queue accepts exactly one new hash receipt with matching prompt, timestamp and attachment multiset',async()=>{
 const start=content.indexOf('    async function verifyProviderConversationReceipt(');
 const end=content.indexOf('    function recoverVerifiedPendingItem(',start);
 assert.ok(start>=0&&end>start,'queue receipt verifier exists');
 const now=Date.now(),route='https://chatgpt.com/c/target';
 const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
 const row={id:'new-user-12345',at:now,length:4,digest:hash('Read'),attachmentCount:1,
  attachmentDigest:hash(JSON.stringify([['report.pdf',321]]))};
 let rows=[row];
 const ctx={crypto:crypto.webcrypto,TextEncoder,Uint8Array,Date,boundedLocalRead:p=>p,
  compactQueueText:s=>String(s||'').trim(),imageItem:i=>Boolean(i.attachments?.length),
  document:{documentElement:{getAttribute:()=>JSON.stringify({route,messages:rows})}}};
 vm.createContext(ctx);vm.runInContext(content.slice(start,end),ctx);
 const item={prompt:'Read',sendPendingAt:now,attachments:[{name:'report.pdf',size:321}],sendBaselineSignatures:[]};
 assert.equal(await ctx.verifyProviderConversationReceipt(item,route),'api-user:new-user-12345');
 for(const bad of [{...row,attachmentDigest:undefined},{...row,attachmentCount:2},
  {...row,attachmentDigest:hash(JSON.stringify([['other.pdf',321]]))},{...row,at:now-10000}]){
  rows=[bad];assert.equal(await ctx.verifyProviderConversationReceipt(item,route),'');
 }
 rows=[row];assert.equal(await ctx.verifyProviderConversationReceipt({...item,sendBaselineSignatures:[row.id]},route),'');
 rows=[row,{...row,id:'other-user-12345'}];assert.equal(await ctx.verifyProviderConversationReceipt(item,route),'');
});

test('main-world script keeps GET optimization but never observes POST bodies or responses',()=>{
 assert.match(mainWorld,/window\.fetch = async function patchedFetch/);
 assert.match(mainWorld,/function isConversationGet\(/);
 assert.match(mainWorld,/function rememberNativeConversationUserReceipts\(/);
 assert.doesNotMatch(mainWorld,/nativeSubmitBody|observeNativeConversationSubmit|userReceiptFromNativeFrame/);
 const start=mainWorld.indexOf('if (isConversationMutation(requestUrl, requestMethod))');
 const end=mainWorld.indexOf('if (!isConversationGet(requestUrl, requestMethod))',start);
 const mutation=mainWorld.slice(start,end);
 assert.match(mutation,/return originalFetch\.call\(this, input, init\)/);
 assert.doesNotMatch(mutation,/\.clone\(|response\.body|request\.body/);
 assert.doesNotMatch(mainWorld,/data-cgpt-lb-root-route-receipt/);
});

test('new-chat route proof is based on a unique visible native user turn',()=>{
 const start=content.indexOf('    function isDestinationConversationReady()');
 const end=content.indexOf('    function isLikelyChatSurface()',start);
 const fn=content.slice(start,end);
 assert.match(fn,/rootSubmitMatches\(turn, switchState\.rootSubmit\)/);
 assert.match(fn,/navigationMessageId\(latest\)/);
 assert.match(fn,/source: "visible-dom"/);
 assert.doesNotMatch(fn,/rootProviderRouteReady|native-user-receipts/);
});
