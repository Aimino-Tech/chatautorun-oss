const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../mainWorld.js"),"utf8");
test("diagnostic helper writes bounded scalar attributes and tolerates DOM failures",()=>{
 const attrs=new Map(),root={setAttribute(k,v){attrs.set(k,String(v))}};
 const context=vm.createContext({document:{documentElement:root},Date:{now:()=>1234}});
 const a=source.indexOf("function signalConversationRequestDiagnostic("),b=source.indexOf("  window.fetch = async function patchedFetch",a);
 vm.runInContext(source.slice(a,b),context);
 context.signalConversationRequestDiagnostic("trimmed-response",{returnedChars:42,reason:"x".repeat(200),bad_key:1});
 assert.equal(attrs.get("data-cgpt-lb-api-last-outcome"),"trimmed-response");
 assert.equal(attrs.get("data-cgpt-lb-api-last-at"),"1234");
 assert.equal(attrs.get("data-cgpt-lb-api-returnedChars"),"42");
 assert.equal(attrs.get("data-cgpt-lb-api-reason").length,96);
 assert.equal(attrs.has("data-cgpt-lb-api-bad_key"),false);
 context.document.documentElement=null;
 assert.doesNotThrow(()=>context.signalConversationRequestDiagnostic("ignored",{x:1}));
});
test("fetch path reports matched GET, bypass reasons, cache hits and actual output size",()=>{
 for(const marker of [
 'signalConversationRequestDiagnostic("matched-get"',
 'signalConversationRequestDiagnostic("bypass-safety-lock"',
 'signalConversationRequestDiagnostic("bypass-once"',
 'signalConversationRequestDiagnostic("bypass-live"',
 'signalConversationRequestDiagnostic("cache-hit"',
 'signalConversationRequestDiagnostic("trim-error"',
 'signalConversationRequestDiagnostic("trimmed-response"'
 ]) assert.ok(source.includes(marker),marker);
});
