const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../mainWorld.js"),"utf8");
const a=source.indexOf("function insertNewestBounded("),b=source.indexOf("  function publishNativeUserReceipts",a);
const context=vm.createContext({});
vm.runInContext(source.slice(a,b),context);
test("bounded insertion retains newest N without sorting full input",()=>{
 const list=[];
 for(let i=0;i<10000;i++)context.insertNewestBounded(list,{created:i,node:{id:i}},250);
 assert.equal(list.length,250);
 assert.equal(list[0].created,9999);
 assert.equal(list.at(-1).created,9750);
});
test("equal timestamps are stable and capacity is respected",()=>{
 const list=[];
 for(let i=0;i<8;i++)context.insertNewestBounded(list,{created:10,node:{id:i}},3);
 assert.equal(list.length,3);
 assert.deepEqual(Array.from(list,x=>x.node.id),[0,1,2]);
});
test("receipt selection traverses mapping without full value arrays or sorting",()=>{
 const a=source.indexOf("function rememberNativeConversationUserReceipts("),b=source.indexOf("function insertNewestBounded(",a);
 const fn=source.slice(a,b);
 assert.ok(fn.includes("for (const nodeId in mapping)"));
 assert.ok(!fn.includes("Object.values(mapping)"));
 assert.ok(!fn.includes(".sort("));
 assert.ok(fn.includes("insertNewestBounded(newest,candidate,250)"));
 assert.ok(fn.includes("insertNewestBounded(historical,candidate,600)"));
});
test("receipt hashing is performed in bounded batches",()=>{
 const a=source.indexOf("function publishNativeUserReceipts("),b=source.indexOf("function nativeReceiptText(",a);
 const fn=source.slice(a,b);
 assert.match(fn,/offset\+=24/);
 assert.match(fn,/nodes\.slice\(offset,offset\+24\)/);
});
