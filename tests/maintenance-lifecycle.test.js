const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const s=require("node:fs").readFileSync(require("node:path").join(__dirname,"../content.js"),"utf8");
function fixture(fallback=false){
 let id=0,runs=0;const pending=new Map();
 const add=fn=>{pending.set(++id,fn);return id};
 const cancel=i=>pending.delete(i);
 const c={maintenanceTimer:0,maintenanceGeneration:0,maintenanceIdle:0,maintenanceTimeout:0,maintenanceScheduled:false,settings:{enabled:true,maintenanceEnabled:true},document:{hidden:false},isLikelyChatSurface:()=>true,runMaintenance(){runs++},clearInterval:cancel,clearTimeout:cancel,window:{setTimeout:add}};
 if(!fallback){c.requestIdleCallback=add;c.cancelIdleCallback=cancel;}
 vm.createContext(c);vm.runInContext(s.slice(s.indexOf("  function stopMaintenanceLoop()"),s.indexOf("  function runMaintenance(")),c);
 return {c,pending,runs:()=>runs,fire(){const [i,fn]=pending.entries().next().value;pending.delete(i);fn();}};
}
for(const fallback of [false,true]){
 test("coalescing and restart: fallback="+fallback,()=>{const f=fixture(fallback);for(let i=0;i<1000;i++)f.c.scheduleMaintenance("stream");assert.equal(f.pending.size,1);const stale=f.pending.values().next().value;f.c.stopMaintenanceLoop();assert.equal(f.pending.size,0);f.c.scheduleMaintenance("restart");stale();assert.equal(f.runs(),0);assert.equal(f.pending.size,1);f.fire();assert.equal(f.runs(),1);});
 test("hidden or disabled before callback: fallback="+fallback,()=>{const f=fixture(fallback);f.c.scheduleMaintenance("interval");f.c.document.hidden=true;f.fire();assert.equal(f.runs(),0);f.c.document.hidden=false;f.c.scheduleMaintenance("interval");f.c.settings.enabled=false;f.fire();assert.equal(f.runs(),0);assert.equal(f.c.maintenanceScheduled,false);});
}
