import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import sharp from "sharp";

const graphics=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const port=Number(process.env.ATLAS_PORT||3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<=65535);
const base="http://127.0.0.1:"+port;
const dir=process.env.ANATOMIA_SCREEN_DIR||"D:/Codex/Temp/atlas-studio";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("lighting-"+graphics,graphics);
const issues=[];
let page;
try{
 const ctx=await browser.newContext();
 page=await ctx.newPage();
 page.setDefaultTimeout(60000);
 await page.setViewportSize({width:1536,height:824});
 page.on("pageerror",error=>issues.push(error.message));
 page.on("console",message=>{
   if(/Atlas shader|THREE.WebGLProgram|GL_INVALID|INVALID_OPERATION|shader error/i.test(message.text())||message.type()==="error"){
      issues.push(message.text().slice(0,750));
      console.log("Graphics message",issues.at(-1));
   }
 });
 page.on("response",r=>{if(r.status()>=400)issues.push(r.status()+" "+r.url().slice(-70))});
 await page.addInitScript(()=>{
   window.hardwareRequests=0;
   const block=()=>{window.hardwareRequests++;throw Error("Unexpected device request")};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=block;
   Object.defineProperty(navigator,"serial",{value:{requestPort:block},configurable:true});
 });
 const btn=name=>page.getByRole("button",{name,exact:true}).first();
 const click=name=>btn(name).click();
 const stage=page.locator(".at-body .at-stage");
 const canvas=stage.locator(".at-canvas canvas");
 const save=async name=>{
    await page.evaluate(async()=>{await Promise.all([...document.images].filter(i=>i.clientWidth>0).map(i=>i.decode()))});
    await page.screenshot({path:dir+"/"+graphics+"-"+name+".png",timeout:75000});
 };
 async function settled(scope=stage){
   const c=scope.locator(".at-canvas canvas");
   await c.waitFor({state:"visible",timeout:80000});
   await scope.locator(".at-loading").waitFor({state:"detached",timeout:80000});
   assert.equal(await scope.locator(".at-failure").count(),0);
   // Wait for the actual model to be presented, not only for the React UI.
   await page.waitForTimeout(240);
   const kind=await c.getAttribute("data-renderer");
   if(kind==="gpu")await scope.locator("canvas[data-quality=still]").waitFor({timeout:80000});
   else await c.evaluate(async node=>{
     const ctx=node.getContext("2d");
     const start=performance.now();
     let last=0,unchanged=0;
     while(performance.now()-start<24000){
       const {width:w,height:h}=node;
       const data=ctx.getImageData(0,0,w,h).data;
       let visible=0,key=1;
       for(let p=3;p<data.length;p+=156)if(data[p]){
          visible++;key=(Math.imul(key,31)+data[p-3]+7*data[p-2])>>>0;
       }
       if(visible>10&&key===last)unchanged++;else unchanged=0;
       if(unchanged>=7)return;
       last=key;
       await new Promise(r=>setTimeout(r,165));
     }
     throw Error("No stable raster");
   });
   assert.equal(await page.evaluate(()=>window.hardwareRequests),0);
   if(graphics==="no-webgl")assert.equal(kind,"cpu");
   return kind;
 }
 // Remove interface chrome from occupancy checks. Dialogue boxes, labels and
 // the dark CSS background must never count as a successfully drawn specimen.
 async function visible(c,name){
   const hide=await page.addStyleTag({content:".at-stage > :not(.at-canvas,.at-vignette){visibility:hidden!important}"});
   try{
     const bytes=await c.screenshot({timeout:65000});
     const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
     let n=0,s=0;
     for(let i=0;i<data.length;i+=3){
       if(Math.max(data[i],data[i+1],data[i+2])>88){
         n++;s+=data[i]+data[i+1]+data[i+2];
       }
     }
     const coverage=n/(info.width*info.height);
     console.log(name,"visible",Math.round(coverage*1000)/10+"%",Math.round(s/(n*3)));
     assert.ok(coverage>.008,name+" empty canvas");
     return {n,s};
   }finally{await hide.evaluate(e=>e.remove())}
 }
 const go=async path=>{
   await page.goto(base+"/"+path,{waitUntil:"domcontentloaded",timeout:80000});
   return settled();
 };
 const kind=await go("");
 console.log("Started",graphics,kind);
 if(graphics==="swiftshader")assert.equal(kind,"gpu");
 await save("overview");
 const overview=await visible(canvas,"overview");
 await click("光影设置");
 await click("图解");
 await page.locator("[data-look=diagram]").waitFor();
 await click("关闭光影设置");
 await settled();
 const diagram=await visible(canvas,"diagram");
 assert.notEqual(overview.s,diagram.s);
 await click("光影设置");
 await click("写实");
 await page.getByRole("slider",{name:"光源方向"}).fill("72");
 await page.getByRole("slider",{name:"画面亮度"}).fill("122");
 await page.keyboard.press("Escape");
 await settled();
 const moved=await visible(canvas,"changed lighting");
 assert.notEqual(moved.s,overview.s);
 await page.reload({waitUntil:"domcontentloaded"});
 await settled();
 await click("光影设置");
 assert.equal(await page.getByRole("slider",{name:"光源方向"}).inputValue(),"72");
 assert.equal(await page.getByRole("slider",{name:"画面亮度"}).inputValue(),"122");
 await click("恢复默认");
 await click("关闭光影设置");
 await go("?view=heart");
 await save("heart");
 await visible(canvas,"heart");
 await click("沉浸观察");
 await page.locator(".at-immersive").waitFor();
 await click("显示标注");
 await settled();
 await save("immersive");
 assert.ok(await page.locator(".at-header").isHidden());
 await page.keyboard.press("Escape");
 await page.locator(".at-header").waitFor();
 await click("显示标注");
 await click("剖面观察");
 await page.getByRole("slider",{name:"剖面位置"}).fill("55");
 await click("反向");
 await settled();
 await save("slice");
 await visible(canvas,"slice");
 await page.keyboard.press("Escape");
 await click("关闭剖面");
 await click("放大");
 const box=await canvas.boundingBox();
 await page.mouse.move(box.x+box.width*.49,box.y+box.height*.43);
 await page.mouse.down();
 await page.mouse.move(box.x+box.width*.64,box.y+box.height*.39,{steps:8});
 await page.mouse.up();
 await settled();
 const afterDrag=await visible(canvas,"rotation");
 const tags=()=>stage.locator(".at-label:visible").evaluateAll(buttons=>buttons.map(b=>[b.textContent,b.style.transform]));
 const before=await tags();
 assert.ok(before.length>0);
 if(kind==="gpu"){
   const lost=await canvas.evaluate(node=>{
      const gl=node.getContext("webgl2");
      const ext=gl?.getExtension("WEBGL_lose_context");
      if(!ext)return false;
      ext.loseContext();return true;
   });
   assert.ok(lost,"context loss extension unavailable");
   await stage.locator("canvas[data-renderer=cpu]").waitFor();
   await settled();
   assert.deepEqual(await tags(),before,"observed pose or labels changed during recovery");
   const afterLoss=await visible(canvas,"recovered");
   assert.ok(Math.abs(afterLoss.n/afterDrag.n-1)<.35,"model framing drifted after context loss");
   await click("光影设置");await click("重试显卡加速");
   await stage.locator("canvas[data-renderer=gpu]").waitFor();
   await click("关闭光影设置");await settled();
   assert.deepEqual(await tags(),before);
   await visible(canvas,"restored GPU");
 }else{
   await click("光影设置");
   await click("重试显卡加速");
   await page.keyboard.press("Escape");
   if(graphics==="no-webgl")assert.equal(await canvas.getAttribute("data-renderer"),"cpu");
 }
 await stage.locator(".at-label:visible:not(.picked)").first().click();
 await stage.locator(".at-label.picked").first().waitFor({state:"attached"});
 if(graphics!=="swiftshader"){
   await go("?part=ventricle-l&solo=1");
   await click("眼及附属结构");
   await settled();
   await visible(canvas,"solo to eye");
   await save("eye");
   await click("剖面观察");
   await settled();
   await visible(canvas,"left orbit slice");
   await page.keyboard.press("Escape");await click("关闭剖面");
   await click("叠加泌尿系统");
   await click("隐藏眼及附属结构");
   await settled();
   await visible(canvas,"eye hidden");
   if(graphics==="no-webgl"){
     await page.evaluate(()=>{
       const ctx=CanvasRenderingContext2D.prototype,previous=ctx.putImageData;
       ctx.putImageData=function(){
          ctx.putImageData=previous;
          throw new Error("single presentation failure");
       };
     });
     await click("放大");
     await stage.locator(".at-failure").waitFor({timeout:20000});
     await click("重新载入");
     await settled();await visible(canvas,"retry presentation");
   }
   await go("?view=heart&part=heart&solo=1&focus=1&look=cinema");
   await page.locator(".at-root[data-look=cinema]").waitFor();
   await click("显示标注");
   await settled();
   const liveLens=await canvas.getAttribute("data-lens");
   if(liveLens==="cinema"){
     await stage.locator("canvas[data-refined]:not([data-refined='0'])").waitFor();
     await page.waitForFunction(()=>{
       const c=document.querySelector(".at-body .at-stage canvas");
       return c?.dataset.quality==="still"&&Number(c.dataset.samples)>=3;
     });
   }
   const portrait=await visible(canvas,"focused heart");
   await save("portrait");
   const lens=await canvas.getAttribute("data-lens");
   const iris=page.getByRole("slider",{name:"背景虚化"});
   console.log("Film pipeline",lens??"compatibility");
   await click("光影设置");
   assert.equal(await btn("电影").getAttribute("aria-pressed"),"true");
   if(lens==="cinema"){
      assert.equal(await iris.inputValue(),"0","full depth by default");
      await iris.fill("64");await click("关闭光影设置");
      await settled();const lensImage=await visible(canvas,"shallow depth");
      assert.notEqual(lensImage.s,portrait.s,"aperture slider did not affect image");
      await click("光影设置");await iris.fill("72");await click("关闭光影设置");
      await settled();const soft=await visible(canvas,"defocused background");
      const b=await canvas.boundingBox();
      await page.mouse.click(b.x+b.width*.52,b.y+b.height*.53);
      await settled();const focused=await visible(canvas,"surface focal point");
      assert.notEqual(focused.s,soft.s,"no change on surface focus");
      await save("surface-focus");await click("光影设置");
   }else assert.equal(await iris.count(),0);
   await click("图解");await click("关闭光影设置");await settled();
   const flat=await visible(canvas,"heart diagram");
   assert.notEqual(flat.s,portrait.s);
   await page.keyboard.press("Escape");
   assert.ok(await page.locator(".at-header").isVisible());
   await go("?view=heart&look=cinema");
   if(kind==="gpu"){
     await stage.locator("canvas[data-refined]:not([data-refined='0'])").waitFor({timeout:40000});
     await settled();console.log("Refined structures",await canvas.getAttribute("data-refined"));
     await click("剖面观察");await settled();
     assert.equal(await canvas.getAttribute("data-refined"),"0","clip must use source meshes");
     await page.keyboard.press("Escape");await click("关闭剖面");
     await settled();assert.ok(Number(await canvas.getAttribute("data-refined"))>0);
   }
   await click("光影设置");await click("写实");await click("关闭光影设置");await settled();
   assert.equal(await canvas.getAttribute("data-projection"),"perspective");
   if(kind==="gpu")await stage.locator("canvas[data-refined]:not([data-refined='0'])").waitFor({timeout:40000});
   await click("光影设置");await click("图解");await click("关闭光影设置");await settled();
   assert.equal(await canvas.getAttribute("data-projection"),"parallel");
   assert.equal(await canvas.getAttribute("data-refined"),"0");
 }
 await page.setViewportSize({width:375,height:760});
 await go("?view=hand");
 await click("光影设置");await settled();
 await save("mobile");
 await click("关闭光影设置");await click("沉浸观察");
 await click("退出沉浸观察");
 await click("手指演示");
 await settled();
 await save("hand");
 await page.setViewportSize({width:1400,height:900});
 await page.goto(base+"/?compare=chambers",{waitUntil:"domcontentloaded",timeout:60000});
 const pairs=page.locator(".at-compare-stage");
 for(let i=0;i<2;i++){
   const pane=pairs.nth(i);
   await settled(pane);
   await visible(pane.locator("canvas"),"comparison "+(i+1));
 }
 await save("compare");
 assert.deepEqual(issues,[]);
 console.log("PASS",graphics,"interactive atlas and dual comparison");
} catch(e){
 if(page)await page.screenshot({path:dir+"/"+graphics+"-failure.png",timeout:18000}).catch(()=>{});
 throw e;
} finally{await browser.close()}
