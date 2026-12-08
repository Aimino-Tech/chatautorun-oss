const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require("node:path").join(__dirname,"../content.js"),"utf8");
const code = source.slice(source.indexOf("  function setTextIfChanged("),source.indexOf("  function listenForMathCopyEvents("));
function fixture(){
 let writes=0;
 function node(){
  const data={hidden:true,textContent:"",parentElement:null};
  data.dataset=new Proxy({}, {set(o,k,v){writes++;o[k]=v;return true;}});
  return new Proxy(data,{set(o,k,v){if(k==="hidden"||k==="textContent")writes++;o[k]=v;return true;}});
 }
 const button=node(),badge=node();
 const body={appendChild(n){n.parentElement=this;writes++;}};
 const container={insertBefore(n,b){n.parentElement=this;n.nextSibling=b;writes++;}};
 const c={loadMoreButton:button,statusBadge:badge,document:{body,documentElement:{getAttribute:()=>null}},settings:{enabled:true,showStatus:true,loadMoreBatch:2,apiTrimEnabled:true},HIDDEN_CLASS:"hidden",apiTrimmedCurrentConversation:false,hydrateTrimStateFromStorage:()=>false,readApiStats:()=>null,KEPT_ATTR:"kept",lastLoadMoreState:null};
 vm.createContext(c);vm.runInContext(code,c);
 return {c,button,badge,container,writes:()=>writes};
}
test("300 turns and 1000 streaming scans do not rewrite stable controls",()=>{
 const {c,writes,button,badge,container}=fixture();
 const turns=Array.from({length:300},(_,i)=>({parentElement:container,classList:{contains:()=>i<276}}));
 c.updateLoadMore(276,turns);c.updateStatus(276,300);
 const initial=writes();
 for(let i=0;i<1000;i++){c.updateLoadMore(276,turns);c.updateStatus(276,300);}
 assert.equal(writes(),initial);
 assert.equal(button.hidden,false);assert.equal(badge.hidden,false);
});
test("chat switch, trim mode and cleanup update controls only when necessary",()=>{
 const {c,writes,button,badge,container}=fixture();
 const turns=[{parentElement:container,classList:{contains:()=>false}}];
 c.updateLoadMore(20,turns);c.updateStatus(20,24);
 c.apiTrimmedCurrentConversation=true;c.updateLoadMore(0,turns);c.updateStatus(0,4);
 assert.equal(button.dataset.mode,"full");assert.match(badge.textContent,/4\/4/);
 c.apiTrimmedCurrentConversation=false;c.updateLoadMore(0,[]);c.updateStatus(0,0);
 assert.equal(button.hidden,true);assert.equal(badge.hidden,true);
 const initial=writes();c.updateLoadMore(0,[]);c.updateStatus(0,0);assert.equal(writes(),initial);
});
test("provider overwrites are repaired on next scan",()=>{
 const {c,button,badge,container}=fixture();
 const turns=[{parentElement:container,classList:{contains:()=>false}}];
 c.updateLoadMore(20,turns);c.updateStatus(20,24);
 button.textContent="wrong";badge.hidden=true;button.dataset.mode="wrong";
 c.updateLoadMore(20,turns);c.updateStatus(20,24);
 assert.equal(button.dataset.mode,"more");assert.match(button.textContent,/20/);assert.equal(badge.hidden,false);
});

test("history control never mounts as a floating popup, including missing or body-level boundaries",()=>{
 const {c,button,container}=fixture();
 c.updateLoadMore(2,[]);assert.equal(button.hidden,true);
 c.updateLoadMore(2,[{parentElement:c.document.body,classList:{contains:()=>false}}]);assert.equal(button.hidden,true);
 const turn={parentElement:container,classList:{contains:()=>false}};
 c.updateLoadMore(2,[turn]);assert.equal(button.parentElement,container);
 assert.equal(button.nextSibling,turn);assert.equal(button.dataset.floating,"false");
 assert.equal(c.lastLoadMoreState.placement,"inline");assert.equal(button.hidden,false);
 c.updateLoadMore(2,[]);assert.equal(button.hidden,true);
});
