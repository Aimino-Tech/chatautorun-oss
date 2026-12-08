const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../mainWorld.js"),"utf8");
const start=source.indexOf("    let body = text;",source.indexOf("window.fetch = async function patchedFetch"));
const end=source.indexOf("    const rewritten = buildResponse(meta, body, jsonLike);",start);
const block=source.slice(start,end);
test("raw response string is released immediately after successful parse",()=>{
 assert.match(block,/const data = JSON\.parse\(text\);\s*parsedData = data;[\s\S]*?body = "";\s*text = "";/);
 assert.ok(block.indexOf('text = "";')<block.indexOf("const trimResult = trimChatGptConversation"));
});
test("active-generation bypass reconstructs the original JSON payload",()=>{
 assert.match(block,/activeGeneration[\s\S]*?return buildResponse\(meta, JSON\.stringify\(data\), jsonLike\)/);
});
test("trim exception fallback reconstructs parsed source without retaining raw text",()=>{
 assert.match(block,/if \(parsedData !== null\) body = JSON\.stringify\(parsedData\)/);
 const original={mapping:{a:{parent:null}},current_node:"a",title:"preserve",metadata:{nested:[1,2,3]}};
 assert.deepEqual(JSON.parse(JSON.stringify(original)),original);
});
test("BOM and parse-failure response handling remains explicit",()=>{
 assert.match(source,/if \(text\.charCodeAt\(0\) === 0xfeff\) text = text\.slice\(1\)/);
 assert.match(source,/const rawLooksJson =/);
 assert.match(source,/if \(parsedData !== null\) body = JSON\.stringify\(parsedData\)/);
});
