// Check the shipping viewer, including the original-resolution readback.
// This is a local visual regression aid. It does not grade arbitrary
// angles or infer an anatomical ground truth from the training images.
import assert from "node:assert/strict";
import {access,mkdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
const mode=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(mode));
const port=Number(process.env.ATLAS_PORT??3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<=65535);
const portable=process.argv[3];
if(portable)await access(resolve(portable));
const base=portable?pathToFileURL(resolve(portable)).href:"http://127.0.0.1:"+port+"/";
const allow=new URL(".",base).href;
const screens=process.env.ANATOMIA_SCREEN_DIR;
if(screens)await mkdir(screens,{recursive:true});
const {browser}=await launchE2EBrowser("carp-"+mode,mode);
try{
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
 await context.addInitScript(()=>{
  window.blockedHardware=0;
  const forbidden=()=>{window.blockedHardware++;throw Error("Local comparison should not access hardware")};
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=forbidden;
  Object.defineProperty(navigator,"serial",{value:{requestPort:forbidden},configurable:true});
 });
 const errors=[];
 await context.route("**/*",route=>{
  const url=route.request().url();
  if(url.startsWith(allow)||url.startsWith("blob:")||url.startsWith("data:"))return route.continue();
  errors.push("Unexpected request");return route.abort();
 });
 if(portable)await context.setOffline(true);
 const page=await context.newPage();
 page.setDefaultTimeout(90000);
 page.on("pageerror",err=>errors.push(err.message));
 page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,200))});
 page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url().slice(-60))});
 const lab=page.locator("dialog.pe-root[open]"),dialog=lab.locator("dialog.cp-window[open]");
 const stage=dialog.locator(".cp-frame");
 const button=(name,scope=dialog)=>scope.getByRole("button",{name,exact:true});
 const press=async name=>button(name).click();
 const idle=async()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null)))));
 const settled=async()=>{
  await dialog.waitFor();
  await dialog.locator(".cp-notice").waitFor({state:"hidden",timeout:125000});
  await idle();
  assert.ok(await button("逐像素测量").isEnabled());
  assert.deepEqual(errors,[]);
 };
 const snap=async id=>{
  await idle();
  if(screens)await page.screenshot({path:join(screens,"carp-"+mode+"-"+id+".png"),animations:"disabled"});
 };
 async function measure(id,n,area,method){
  await press("逐像素测量");
  const stats=dialog.locator(".cp-metrics");
  await stats.waitFor({timeout:180000});await idle();
  const values=await stats.locator("dd").allTextContents();
  const [iou,mae]=values.map(Number.parseFloat);
  const [[exact,total],[frameChanged,frame]]=values.slice(2).map(v=>v.replaceAll(",","").split("/").map(Number));
  assert.equal(frame,area);
  assert.ok(frameChanged>0&&exact<=total&&total<=frame);
  assert.equal(await stage.getAttribute("data-mode"),"diff");
  console.log(JSON.stringify({id,method,iou,mae,exact,total,frameChanged,frame}));
  if(method==="projection"){
   assert.deepEqual([iou,mae,exact,total],[100,0,n,n]);
  }else{
   assert.ok(total>=n&&exact<total&&mae>0);
   // Broad regression bounds only. Report the measured values even
   // when the geometry and its radiometry remain visibly different.
   assert.ok(iou>80&&mae<55);
   // Only compare the matching preparation with its own photographic
   // registration. The fourth plate has its own pose, while the
   // held-out study can never supply pigment.
   if(method==="native"&&id==="detail"||method==="folded"&&id==="broadside"||method==="arched"&&id==="reverse"){
    assert.ok(iou>98&&mae<7&&exact/total>.8);
   }
  }
  await snap(id+"-"+method+"-difference");
 }
 await page.goto(base+"?bench=fish&hold=1&benchUI=focus&carpPhoto=broadside",{waitUntil:"domcontentloaded"});
 await dialog.waitFor({timeout:125000});
 await lab.locator(".pe-layout:not([hidden]) .pe-host canvas").waitFor();
 if(mode==="no-webgl"){
  const notice=dialog.locator(".cp-notice");
  await button("重试").waitFor();
  assert.ok(await button("逐像素测量").isDisabled());
  assert.equal(await stage.getAttribute("data-mode"),"photo");
  const a=await stage.boundingBox(),b=await notice.boundingBox();
  assert.ok(a&&b&&a.y+a.height<=b.y+1);
  await press("放大对照");
  assert.equal(await stage.getAttribute("data-zoom"),"true");
  await snap("fallback");
 }else{
  let tucked=false;
  for(const [id,name,n,area] of [
   ["broadside","全身侧照",197676,1024*512],
   ["detail","高清近照",8983716,6000*3000],
   ["heldOut","异角度验证照",356096,1024*683]
  ]){
   if(id!=="broadside")await press(name);
   await settled();
   assert.equal(new URL(page.url()).searchParams.get("carpPhoto"),id);
   if(id==="detail"){await press("实验台模型");await settled()}
   assert.equal(await button("实验台模型").getAttribute("aria-pressed"),"true");
   assert.equal(await button("按原片重建").isDisabled(),id==="heldOut");
   const label=() => tucked?"收鳍标本":"展鳍标本";
   assert.equal(await button(label()).getAttribute("aria-pressed"),"true");
   for(let i=0;i<2;i++){
    if(i){
     tucked=!tucked;
     await press(label());await settled();
     assert.equal(await dialog.locator(".cp-metrics").count(),0);
     assert.equal(await stage.getAttribute("data-mode"),"split");
     assert.equal(await button(label()).getAttribute("aria-pressed"),"true");
    }
    const method=tucked?"folded":"native";
    await snap(id+"-"+method+"-split");
    await measure(id,n,area,method);
   }
   if(id==="heldOut"){
    await press("弯尾标本");await settled();
    assert.equal(await button("弯尾标本").getAttribute("aria-pressed"),"true");
    await measure(id,n,area,"arched");
    await press(label());await settled();
    await press("放大对照");
    await press("初版模型");await settled();
    assert.equal(await button("实验台模型").getAttribute("aria-pressed"),"false");
    assert.equal(await button(label()).count(),0);
    assert.equal(await button("初版模型").getAttribute("aria-pressed"),"true");
    assert.ok(await button("按原片重建").isDisabled());
    assert.equal(await stage.getAttribute("data-zoom"),"true");
    await measure(id,n,area,"legacy");
    await press("实验台模型");await settled();
    assert.equal(await dialog.locator(".cp-metrics").count(),0);
    assert.equal(await button("实验台模型").getAttribute("aria-pressed"),"true");
    assert.equal(await button(label()).getAttribute("aria-pressed"),"true");
    continue;
   }
   await press("按原片重建");await settled();
   assert.equal(await button(label()).count(),0);
   await measure(id,n,area,"projection");
   await press("拉帘对照");
   const slider=dialog.getByRole("slider",{name:"对照分界"});
   await slider.press("ArrowLeft");
   assert.equal(await slider.getAttribute("aria-valuenow"),"48");
   const b=await stage.boundingBox();
   await page.mouse.move(b.x+b.width*.57,b.y+b.height*.5);
   await page.mouse.down();
   await page.mouse.move(b.x+b.width*.74,b.y+b.height*.35,{steps:4});
   await page.mouse.up();
   await dialog.getByText("按原片重建 · 已调整",{exact:true}).waitFor();
   await snap(id+"-rotate");
   await press("回到原机位");
   await press("放大对照");
   assert.equal(await stage.getAttribute("data-zoom"),"true");
  }
  await press("反侧全身照");await settled();
  assert.equal(new URL(page.url()).searchParams.get("carpPhoto"),"reverse");
  assert.ok(await button("按原片重建").isDisabled());
  assert.equal(await button("收鳍标本").getAttribute("aria-pressed"),"true");
  await press("弯尾标本");await settled();
  assert.equal(await button("弯尾标本").getAttribute("aria-pressed"),"true");
  assert.equal(await dialog.locator(".cp-metrics").count(),0);
  await snap("reverse-arched-split");
  await measure("reverse",190160,1024*512,"arched");
  await press("拉帘对照");
  for(const [width,height] of [[390,844],[760,380],[1440,900]]){
   await page.setViewportSize({width,height});await idle();
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await snap("screen-"+width);
  }
 }
 await page.keyboard.press("Escape");
 await dialog.waitFor({state:"hidden"});
 assert.ok(await lab.isVisible());
 assert.ok(!new URL(page.url()).searchParams.has("carpPhoto"));
 assert.equal(await page.evaluate(()=>window.blockedHardware),0);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({mode,offline:!!portable,returnedToDesk:true}));
}finally{await browser.close()}
