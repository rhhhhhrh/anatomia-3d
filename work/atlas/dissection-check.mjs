import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

const graphics=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const port=Number(process.env.ATLAS_PORT??3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<65536);
const base="http://127.0.0.1:"+port+"/";
const dir=process.env.ANATOMIA_SCREEN_DIR??"D:/Codex/Temp/atlas-section-review";
const full=process.env.ATLAS_SMOKE!=="1";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("sections-"+graphics,graphics);
const failures=[],workers=[];
const context=await browser.newContext();
const page=await context.newPage();
await page.setViewportSize({width:1512,height:856});
const root=page.locator(".ds-root[open]"),model=root.locator(".ds-field canvas");
const click=(name,scope=root)=>scope.getByRole("button",{name,exact:true}).click();
const slider=(name,scope=root)=>scope.getByRole("slider",{name,exact:true});
const choose=root.getByRole("combobox",{name:"选择标本"});
const name=tag=>dir+"/"+graphics+"-section-"+tag+".png";
const snap=async tag=>page.screenshot({path:name(tag),timeout:45000});
const settle=async phase=>{
 await root.locator(".ds-page[data-phase="+phase+"]").waitFor({timeout:54000});
 await model.waitFor();
 if(phase==="open")await root.locator("canvas[data-phase=open]").waitFor();
 await page.waitForTimeout(250);
 const engine=await model.getAttribute("data-renderer");
 if(engine==="gpu")await root.locator("canvas[data-quality=still]").waitFor();
 else {
   assert.equal(engine,"cpu");
   await root.locator("canvas[data-quality=preview]").waitFor();
   await page.waitForTimeout(780);
 }
 if(graphics==="no-webgl")assert.equal(engine,"cpu");
 if(graphics==="swiftshader")assert.equal(engine,"gpu");
 assert.equal(await page.evaluate(()=>window.inputRequests),0);
 return engine;
};
async function inspect(tag,guide=false){
 // The script runs only on our generated educational specimen. Exclude all
 // buttons/text from pixel counts, so a blank renderer cannot pass.
 const style=await page.addStyleTag({content:".ds-scene > :not(.ds-field),.ds-field .ds-pin{visibility:hidden!important}"});
 let bytes;
 try{bytes=await model.screenshot({timeout:49000})}finally{await style.evaluate(s=>s.remove())}
 const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let seen=0,gold=0,sum=0,x=0,y=0;
 for(let i=0;i<data.length;i+=3){
   const r=data[i],g=data[i+1],b=data[i+2];
   if(Math.max(r,g,b)>93){seen++;sum+=r+g+b;x+=i/3%info.width;y+=Math.floor(i/(3*info.width))}
   if(r>199&&g>143&&r>b*1.55&&b<148)gold++;
 }
 const fraction=seen/(info.width*info.height);
 assert.ok(fraction>.004,tag+" did not draw a model");
 if(guide)assert.ok(gold>22,tag+" has no line");
 console.log(tag,(100*fraction).toFixed(1)+"% visible",gold,"amber pixels");
 await snap(tag);
 return {seen,sum,x:x/seen,y:y/seen};
}
async function stroke(x0,y0,x1,y1){
 const b=await root.locator("svg.ds-draw").boundingBox();
 assert.ok(b&&b.width>0&&b.height>0);
 await page.mouse.move(b.x+b.width*x0,b.y+b.height*y0);
 await page.mouse.down();
 await page.mouse.move(b.x+b.width*x1,b.y+b.height*y1,{steps:7});
 await page.mouse.up();
}
async function pan(){
 const b=await model.boundingBox(),x=b.x+b.width*.5,y=b.y+b.height*.48;
 await click("平移标本");
 await page.mouse.move(x,y);await page.mouse.down();
 await page.mouse.move(x+48,y+23,{steps:6});await page.mouse.up();
 await click("旋转标本");
}
async function pins(){
 const a=root.getByRole("button",{name:"单独观察 A 面"});
 const b=root.getByRole("button",{name:"单独观察 B 面"});
 await a.waitFor();await b.waitFor();
 const at=await a.boundingBox(),bt=await b.boundingBox();
 assert.ok(at&&bt&&Math.hypot(at.x-bt.x,at.y-bt.y)>80);
 await a.click({trial:true});await b.click({trial:true});
}
async function pairedPoint(){
 const b=await model.boundingBox(),marks=root.locator(".ds-match:visible");
 // Pick a point on kidney tissue, away from the silhouette and indentation.
 await click("对照切面");await settle("open");
 const target={x:b.x+b.width*.315,y:b.y+b.height*.35};
 await page.mouse.click(target.x,target.y);
 await settle("open");
 assert.equal(await marks.count(),2,"must identify the same point on both sides");
 const positions=async()=>marks.evaluateAll(list=>list.map(node=>{
   const bounds=node.getBoundingClientRect();
   return {x:bounds.x+bounds.width*.5,y:bounds.y+bounds.height*.5};
 }));
 const [p,q]=(await positions()).sort((a,b)=>a.x-b.x);
 assert.ok(Math.hypot(target.x-p.x,target.y-p.y)<2,"marker offset");
 assert.ok(Math.abs(p.y-q.y)<1.5&&q.x-p.x>b.width*.2,"mismatched cap projection");
 await snap("kidney-paired-point");
 // The left hand mark is on B in this front-facing kidney section.
 await click("切面特写");await settle("open");
 const centered=async(side)=>{
   assert.equal(await marks.count(),1);
   const [m]=await positions();
   assert.ok(Math.hypot(m.x-b.x-b.width*.5,m.y-b.y-b.height*.5)<2,"macro aim "+side);
   assert.equal(await root.getByRole("button",{name:side+" 面",exact:true}).getAttribute("aria-pressed"),"true");
   await snap("kidney-macro-"+side);
 };
 await centered("B");
 await click("A 面");await settle("open");await centered("A");
 await click("退出特写");await settle("open");
 assert.equal(await marks.count(),1);
 await click("B 面");await settle("open");assert.equal(await marks.count(),1);
 await click("两半");await settle("open");assert.equal(await marks.count(),2);
 // Pan one mark exactly into the left hand shortcut. The mark belongs
 // to the surface, so the button moves away from that spot instead.
 await page.mouse.click(b.x+b.width*.34,b.y+b.height*.5);
 await settle("open");
 const left=async()=> (await positions()).sort((a,b)=>a.x-b.x)[0];
 const edgeX=b.x+24;
 const from=await left();
 assert.ok(from&&from.x>edgeX);
 await click("平移标本");
 await page.mouse.move(b.x+b.width*.55,b.y+b.height*.54);
 await page.mouse.down();
 await page.mouse.move(b.x+b.width*.55+edgeX-from.x,b.y+b.height*.54,{steps:7});
 await page.mouse.up();
 await settle("open");await pins();
 const dot=await left();
 assert.ok(Math.abs(dot.x-edgeX)<3,"the point must travel with the tissue");
 const buttons=await root.locator(".ds-pin:visible").evaluateAll(nodes=>nodes.map(node=>{
   const b=node.getBoundingClientRect();return [b.x+b.width*.5,b.y+b.height*.5];
 }));
 assert.ok(buttons.every(([x,y])=>Math.hypot(x-dot.x,y-dot.y)>30),"shortcut obscures the section mark");
 await snap("kidney-edge");
 await click("旋转标本");await click("对照切面");await settle("open");
 if(graphics==="ordinary"&&await model.getAttribute("data-renderer")==="gpu"){
   await model.evaluate(c=>c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
   await root.locator("canvas[data-renderer=cpu]").waitFor();
   await settle("open");assert.equal(await marks.count(),2);
   await click("光影设置");await click("重试显卡加速");
   await root.locator("canvas[data-renderer=gpu]").waitFor();
   await click("关闭光影设置");await settle("open");assert.equal(await marks.count(),2);
 }
 await page.mouse.click(b.x+8,b.y+b.height*.72);
 await settle("open");assert.equal(await marks.count(),0);
 if(graphics==="ordinary"&&await model.getAttribute("data-renderer")==="gpu"){
   await page.mouse.click(target.x,target.y);await settle("open");assert.equal(await marks.count(),2);
   // Exercise loss of both renderers. Only the next attempt to allocate
   // the fallback's context is denied, on this isolated test page.
   await model.evaluate(c=>{
     const ext=c.getContext("webgl2").getExtension("WEBGL_lose_context");
     const proto=HTMLCanvasElement.prototype,original=proto.getContext;
     proto.getContext=function(kind,...options){
       if(kind!=="2d")return original.call(this,kind,...options);
       proto.getContext=original;return null;
     };
     ext.loseContext();
   });
   await root.locator(".ds-page[data-phase=failed]").waitFor();
   assert.equal(await root.locator(".ds-match:visible,.ds-pin:visible,.ds-readout:visible").count(),0);
   await click("重新载入");await settle("ready");
   assert.equal(await choose.inputValue(),"kidney-l");
   await click("切开标本");await settle("open");await pins();assert.equal(await marks.count(),0);
 }
}
async function layout(){
 const result=await root.evaluate(dialog=>{
   const scene=dialog.querySelector(".ds-field").getBoundingClientRect();
   const action=dialog.querySelector(".ds-main").getBoundingClientRect();
   const visible=action.top>=0&&action.bottom<=innerHeight+1&&action.width>100;
   return {visible,w:scene.width,h:scene.height,extra:dialog.scrollWidth-dialog.clientWidth};
 });
 assert.ok(result.w>165&&result.h>110&&result.extra<=1,JSON.stringify(result));
 if((page.viewportSize().height>=680))assert.ok(result.visible,"Primary action out of view "+JSON.stringify(result));
}
try{
 page.setDefaultTimeout(49000);
 page.on("worker",worker=>workers.push(worker.url().slice(-52)));
 page.on("pageerror",e=>failures.push(e.message));
 page.on("response",r=>{if(r.status()>=400)failures.push(r.status()+" "+r.url().slice(-85))});
 page.on("console",e=>{
   if(e.type()==="error"||/Atlas shader|Section shader|GL_INVALID|INVALID_OPERATION|shader error/i.test(e.text())){
     failures.push(e.text().slice(0,790));console.log("Issue",failures.at(-1));
   }
 });
 await page.addInitScript(()=>{
   window.inputRequests=0;window.sectionReplies=0;
   const WorkerClass=window.Worker;
   window.Worker=class extends WorkerClass{
     constructor(...args){
       super(...args);
       this.addEventListener("message",({data})=>{
         if(data?.result?.finish?.pixels?.length&&data.result.cap?.index?.length)window.sectionReplies++;
       });
     }
   };
   const deny=()=>{window.inputRequests++;throw Error("Hardware is out of scope")};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=deny;
   Object.defineProperty(navigator,"serial",{configurable:true,value:{requestPort:deny}});
 });
 await page.goto(base+"?dissect=heart",{waitUntil:"domcontentloaded",timeout:75000});
 const initial=await settle("ready");
 assert.equal(await page.locator(".at-body canvas").count(),0);
 console.log("Engine",initial,await model.getAttribute("data-lens"),"passes",await model.getAttribute("data-samples"));
 if(initial==="gpu"&&await model.getAttribute("data-lens")==="cinema"){
   assert.ok([3,5].includes(Number(await model.getAttribute("data-samples"))),"incomplete film exposure");
 }
 await layout();await inspect("guide",true);
 await root.evaluate(dialog=>{
   const body=dialog.querySelector(".ds-page");
   window.sawSectionBusy=false;
   const observer=new MutationObserver(()=>{
     if(body.dataset.phase==="busy"){
       window.sawSectionBusy=!body.querySelector(".ds-message")&&!!body.querySelector(".ds-key[data-busy=true]");
       observer.disconnect();
     }
   });
   observer.observe(body,{attributeFilter:["data-phase"]});
 });
 await click("切开标本");assert.equal(await settle("open"),initial);
 assert.equal(await page.evaluate(()=>window.sawSectionBusy),true,"busy message blocked the opening");
 assert.ok(workers.length>0,"No worker was launched");
 assert.equal(await page.evaluate(()=>window.sectionReplies),1,"No actual cap returned by worker");
 await pins();
 assert.match(await root.locator(".ds-key").innerText(),/心肌/);
 const opened=await inspect("heart");
 if(full){
   await click("对照切面");await settle("open");
   assert.equal(await slider("展开角度").inputValue(),"90");
   const pair=await inspect("pair");
   assert.notEqual(pair.sum,opened.sum);await pins();
   await click("血管断口");await settle("open");
   assert.equal(await model.getAttribute("data-subject"),"vessel");
   await inspect("vessel");
   await click("单看血管");await click("B 面");await settle("open");
   await click("下一个断口");await settle("open");
   assert.equal(await model.getAttribute("data-subject"),"vessel");
   await inspect("vessel-only");
   await click("返回切面");await settle("open");
   assert.equal(await model.getAttribute("data-subject"),"tissue");
   await pins();
   await click("单独观察 B 面");await settle("open");
   assert.equal(await root.getByRole("button",{name:"B 面",exact:true}).getAttribute("aria-pressed"),"true");
   assert.equal(await root.locator(".ds-pin:visible").count(),0);
   await click("A 面");await settle("open");
   await click("切面特写");await settle("open");await inspect("macro");
   await click("B 面");await settle("open");
   await click("放大标本");await pan();await settle("open");
   const zoomed=await inspect("manual");
   await slider("展开角度").fill("89");await settle("open");
   const adjusted=await inspect("manual-adjustment");
   assert.ok(Math.abs(adjusted.seen/zoomed.seen-1)<.11&&Math.hypot(adjusted.x-zoomed.x,adjusted.y-zoomed.y)<16,"angle slider discarded manual framing");
   await slider("展开角度").fill("37");await settle("open");
   await click("复原标本");await settle("ready");
   await click("缩小标本");await pan();await settle("ready");
   await click("画切线");await stroke(.02,.05,.09,.10);
   await root.getByRole("alert").waitFor();
   await stroke(.18,.3,.84,.64);
   await root.locator(".ds-draw").waitFor({state:"detached"});
   await settle("ready");const tilted=await inspect("oblique",true);
   await click("切开标本");await settle("open");await inspect("oblique-cut");
   if(initial==="gpu"&&graphics!=="swiftshader"){
     const ctxLost=await model.evaluate(c=>{
       const ext=c.getContext("webgl2")?.getExtension("WEBGL_lose_context");
       if(ext)ext.loseContext();return !!ext;
     });
     assert.ok(ctxLost);await root.locator("canvas[data-renderer=cpu]").waitFor();
     await settle("open");await inspect("recovered");
     await click("光影设置");await click("重试显卡加速");
     await root.locator("canvas[data-renderer=gpu]").waitFor();
     await click("关闭光影设置");await settle("open");await inspect("restored");
   }
   await click("复原标本");await settle("ready");
   const back=await inspect("reset-position",true);
   assert.ok(Math.abs(back.seen/tilted.seen-1)<.02&&Math.hypot(tilted.x-back.x,tilted.y-back.y)<3,"reset discarded pan or zoom");
   const ids=await choose.locator("option").evaluateAll(options=>options.map(o=>o.value));
   assert.equal(ids.length,14);
   for(const id of graphics==="ordinary"?ids.slice(1):["scaphoid-r"]){
     await choose.selectOption(id);
     await settle("ready");
     assert.equal(new URL(page.url()).searchParams.get("dissect"),id);
     if(id==="minor-l"){
       await click("矢状");await slider("切面位置").fill("5");
       await click("切开标本");await root.getByRole("alert").waitFor();await settle("ready");
       assert.equal(await slider("切面位置").inputValue(),"5");
       await click("下一格 · 5.5%");await settle("ready");
       assert.equal(await slider("切面位置").inputValue(),"5.5");
       await click("切开标本");await settle("open");
       await click("复原标本");await settle("ready");await click("恢复默认");await settle("ready");
     }
     await click("切开标本");await settle("open");await inspect(id);
     if(id==="kidney-l")await pairedPoint();
     if(["femur-l","scaphoid-r","minor-l"].includes(id)){
       await click("切面特写");await settle("open");await inspect(id+"-zoom");
     }
   }
 }
 await click("返回图谱");
 await root.waitFor({state:"detached"});
 await page.locator(".at-body .at-canvas canvas").first().waitFor();
 assert.ok(!new URL(page.url()).searchParams.has("dissect"));
 const nav=page.getByRole("navigation",{name:"主导航",exact:true});
 await click("切面精察",nav);await settle("ready");
 if(full&&graphics!=="swiftshader"){
   // Switching specimen during a cut must discard the old worker reply.
   await click("切开标本");await choose.selectOption("kidney-l");await settle("ready");
   assert.equal(await choose.inputValue(),"kidney-l");
   await page.setViewportSize({width:390,height:844});
   await settle("ready");await layout();await inspect("mobile");
   await click("切开标本");await settle("open");await layout();await inspect("mobile-pair");await pins();
   await click("光影设置");await click("图解");
   await page.keyboard.press("Escape");await root.locator(".at-lighting").waitFor({state:"detached"});
   assert.ok(await root.isVisible());await settle("open");
   await page.setViewportSize({width:844,height:390});await settle("open");await layout();await inspect("wide");
 }
 await page.keyboard.press("Escape");await root.waitFor({state:"detached"});
 assert.equal(await page.evaluate(()=>window.inputRequests),0);
 console.log("Worker count",workers.length,"cap replies",await page.evaluate(()=>window.sectionReplies),"issues",failures.length);
 assert.deepEqual(failures,[]);
 console.log("PASS",graphics,"atlas section workflow");
}catch(e){
 await snap("failure").catch(()=>{});
 console.error("page state",await page.locator(".ds-page").innerText({timeout:1200}).catch(()=>"unmounted"));
 throw e;
}finally{await browser.close()}
