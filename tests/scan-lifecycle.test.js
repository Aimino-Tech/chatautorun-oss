const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"../content.js"),"utf8");
function fixture(){
 let id=0,scans=0,stops=0;const timers=new Map(),idle=new Map();
 const c={scanGeneration:0,scanTimer:0,scanIdle:0,scanScheduled:false,lastScanAt:0,surface:true,isLikelyChatSurface:()=>c.surface,showAllKnownTurns(){},stopObserver(){stops++},stopComposerObserver(){stops++},scanAndApply(){scans++},ensureObserverTarget(){},clearTimeout:i=>timers.delete(i),window:{setTimeout(fn){timers.set(++id,fn);return id}},requestIdleCallback(fn){idle.set(++id,fn);return id},cancelIdleCallback:i=>idle.delete(i)};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf("  function cancelScheduledScan()"),source.indexOf("  function shouldWakeQueueFromScan(")),c);
 function fire(map){const [key,fn]=map.entries().next().value;map.delete(key);fn();}
 return {c,timers,idle,fire,scans:()=>scans,stops:()=>stops};
}
test("1000 streaming requests coalesce into one scan",()=>{const f=fixture();for(let i=0;i<1000;i++)f.c.scheduleScan(false);assert.equal(f.timers.size,1);f.fire(f.timers);assert.equal(f.idle.size,1);f.fire(f.idle);assert.equal(f.scans(),1);});
test("immediate scan invalidates previously dispatched idle callback",()=>{const f=fixture();f.c.scheduleScan(false);f.fire(f.timers);const stale=f.idle.values().next().value;f.c.scheduleScan(true);assert.equal(f.idle.size,0);stale();f.fire(f.timers);assert.equal(f.scans(),1);});
test("navigation and cleanup cancel both scheduling phases",()=>{const f=fixture();f.c.scheduleScan(false);f.fire(f.timers);const stale=f.idle.values().next().value;f.c.surface=false;f.c.scheduleScan(false);stale();assert.equal(f.scans(),0);assert.equal(f.idle.size,0);assert.equal(f.stops(),2);f.c.surface=true;f.c.scheduleScan(true);f.c.cancelScheduledScan();assert.equal(f.timers.size,0);});
test("detached composer observer is disconnected",()=>{let stopped=0;const c={findComposer:()=>null,stopComposerObserver(){stopped++}};vm.createContext(c);vm.runInContext(source.slice(source.indexOf("  function ensureComposerObserverTarget()"),source.indexOf("  function isComposerMutation(")),c);c.ensureComposerObserverTarget();assert.equal(stopped,1);});
