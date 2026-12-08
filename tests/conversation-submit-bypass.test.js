const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../mainWorld.js"),"utf8");
const a=source.indexOf("function isConversationSubmit("),b=source.indexOf("\n\n  const DEFAULT_SETTINGS",a);
const context=vm.createContext({URL,location:{href:"https://chatgpt.com/c/abc",origin:"https://chatgpt.com"}});
vm.runInContext(source.slice(a,b),context);
test("new conversation submit activates the submit-only bypass",()=>{
 assert.equal(context.isConversationSubmit("/backend-api/conversation","POST"),true);
 assert.equal(context.isConversationSubmit("https://chatgpt.com/backend-api/f/conversation","POST"),true);
});
test("feedback, edits, deletes and GET never activate submit bypass",()=>{
 for(const [url,method] of [
 ["/backend-api/conversation/abc","PATCH"],
 ["/backend-api/conversation/abc","DELETE"],
 ["/backend-api/conversation/abc/feedback","POST"],
 ["/backend-api/conversation","PUT"],
 ["/backend-api/conversation","GET"]
 ]) assert.equal(context.isConversationSubmit(url,method),false,url+" "+method);
});
test("foreign origins cannot activate submit bypass",()=>{
 assert.equal(context.isConversationSubmit("https://evil.example/backend-api/conversation","POST"),false);
});
test("mutation handler gates live bypass on submit classification",()=>{
 const i=source.indexOf("if (isConversationMutation(requestUrl, requestMethod))");
 const j=source.indexOf("if (!isConversationGet(requestUrl, requestMethod))",i);
 const handler=source.slice(i,j);
 assert.match(handler,/const isSubmit = isConversationSubmit\(requestUrl, requestMethod\)/);
 assert.match(handler,/if \(isSubmit\) \{[\s\S]*?beginLiveTrimBypass/);
 assert.doesNotMatch(handler,/beginLiveTrimBypass\("conversation mutation"/);
});
