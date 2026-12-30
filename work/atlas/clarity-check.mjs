import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import sharp from "sharp";

const graphics=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const port=Number(process.env.ATLAS_PORT||3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<65536);
const base="http://127.0.0.1:"+port+"/";
const dir=process.env.ANATOMIA_SCREEN_DIR||"D:/Codex/Temp/atlas-clarity";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("clarity-"+graphics,graphics);
const context=await browser.newContext({hasTouch:true});
const page=await context.newPage(),issues=[];
const cpu=graphics==="no-webgl";
const cdp=await context.newCDPSession(page);
const output=dir+"/"+graphics+"-";
const wait=async(scope,phase)=>{
  if(phase)await scope.locator(".ds-page[data-phase="+phase+"]").waitFor();
  else await scope.locator(".at-loading").waitFor({state:"detached"});
  await scope.locator("canvas[data-raster-pass=resolve][data-quality="+(cpu?"preview":"still")+"]").waitFor();
};

// Read a real presented frame (including the object, excluding HTML labels)
// in the same task as the draw. A screenshot taken after mouse.up can
// accidentally test only the stationary lighting pass.
function instrument(c){
 const frames=[],images={};
 const copy=()=>{
   const snap=document.createElement("canvas");
   snap.width=c.width;snap.height=c.height;
   snap.getContext("2d").drawImage(c,0,0);
   return snap;
 };
 const observer=new MutationObserver(()=>{
   const d=c.dataset;
   if(!d.rasterPass)return;
   const rest=d.rasterPass==="resolve"&&(d.quality==="preview"||d.quality==="still");
   frames.push({w:c.width,h:c.height,rw:+d.rasterWidth,rh:+d.rasterHeight,
     pass:d.rasterPass,rest,aperture:+(d.aperture||0),workers:+(d.rasterWorkers||0)});
   if(!window.takeCopies)return;
   if(d.rasterPass==="motion")images.motion=copy();
   else if(rest&&images.motion)images.still=copy();
 });
 observer.observe(c,{attributes:true,attributeFilter:["data-raster-pass"]});
 window.trace={frames,reset(capture){
   frames.length=0;window.takeCopies=capture;
   delete images.motion;delete images.still;
 },image:key=>images[key]?.toDataURL("image/png").split(",")[1]};
}

// This portion of the ascending aorta is nearly tangent to the key
// light after the fixed drag and wheel gesture at 1440 x 900. The old
// single blocker estimate left a comb of red bands there. Check the
// second difference across the bands, not absolute colour or brightness.
function checkGrazingLight(data,width,phase){
 let count=0,squares=0,red=0;
 for(let y=134;y<166;y++)for(let x=674;x<694;x++){
   const i=(x+y*width)*4;
   if(data[i+3]>244&&data[i]>data[i+1]*1.5)red++;
   const d=2*data[i]-data[i-4*width]-data[i+4*width];
   squares+=d*d;count++;
 }
 assert.ok(red>count*.9,"grazing light crop no longer on the aorta");
 const rms=Math.sqrt(squares/count);
 console.log("grazing light",phase,"RMS",rms.toFixed(2));
 assert.ok(rms<9,phase+" has bands on the aorta");
}

async function details(tag){
 const images=[];
 for(const key of ["motion","still"]){
   const data=await page.evaluate(k=>window.trace.image(k),key);
   assert.ok(data,tag+" "+key+" was not captured");
   const png=Buffer.from(data,"base64");
   await fs.writeFile(output+tag+"-"+key+".png",png);
   images.push(await sharp(png).ensureAlpha().raw().toBuffer());
 }
 // Four-pixel detail on the same visible interior, with no silhouette,
 // CSS background, text, axes or controller contributing to this metric.
 const [w,h]=await page.evaluate(()=>{const f=window.trace.frames.at(-1);return [f.w,f.h]});
 const [a,b]=images;
 assert.equal(a.length,w*h*4);assert.equal(b.length,a.length);
 if(tag==="atlas-wheel"&&!cpu&&w===1440&&h===900){
   checkGrazingLight(a,w,"moving");
   checkGrazingLight(b,w,"settled");
 }
 let n=0,xx=0,yy=0,xy=0,union=0,overlap=0,ghosts=0;
 const lum=(data,i)=>.21*data[i]+.72*data[i+1]+.07*data[i+2];
 // Resting coverage can be fractionally different with jittered samples.
 // A silhouette more than two pixels behind the final pose is unexpected.
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
   const k=(x+y*w)*4+3,inA=a[k]>127,inB=b[k]>127;
   if(inA||inB)union++;
   if(inA&&inB)overlap++;
   if(a[k]<26||b[k])continue;
   let found=false;
   for(let dy=-2;dy<=2&&!found;dy++)for(let dx=-2;dx<=2;dx++){
     if(b[k+4*(dy*w+dx)]){found=true;break}
   }
   if(!found)ghosts++;
 }
 assert.ok(overlap/union>.993,tag+" pose changed during resolve");
 assert.ok(ghosts<Math.max(5,.00001*union),tag+" trailing silhouette");
 for(let y=4;y<h-4;y+=2)for(let x=4;x<w-4;x+=2){
   const k=(x+y*w)*4;
   if(a[k+3]<250||b[k+3]<250)continue;
   for(const delta of [16,16*w]){
     if(a[k+delta+3]<250||b[k+delta+3]<250)continue;
     const dx=lum(a,k+delta)-lum(a,k),dy=lum(b,k+delta)-lum(b,k);
     xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;n++;
   }
 }
 const response=xy/yy,correlation=xy/Math.sqrt(xx*yy);
 assert.ok(n>3000&&yy>n,tag+" blank or flat specimen");
 console.log(tag,"detail",response.toFixed(3),"correlation",correlation.toFixed(3),"on",n,"pairs",w+"x"+h);
 assert.ok(correlation>.88,tag+" moving details do not match settled pose");
 assert.ok(response>.86&&response<1.30,tag+" moving detail outside the resting range");
}

async function check(section){
 const tag=section?"cut":"atlas";
 const scope=page.locator(section?".ds-root[open]":".at-body .at-stage");
 const canvas=scope.locator(section?".ds-field canvas":".at-canvas canvas");
 const button=name=>(section?scope:page).getByRole("button",{name,exact:true}).first().click();
 await page.goto(base+(section?"?dissect=heart":"?view=heart&part=heart&solo=1&focus=1")+
   "&look=cinema&projection=perspective&surface=tissue");
 await canvas.waitFor();
 await wait(scope,section?"ready":null);
 if(section){
   await button("切开标本");await wait(scope,"open");
   await button("对照切面");
 }
 await page.waitForTimeout(520);
 // Compare the same tessellation before and after the gesture. Surface
 // jobs can finish after the parent atlas stops showing its loading bar.
 if(!section)await scope.locator("canvas[data-refining='0']").waitFor({timeout:40000});
 await wait(scope);
 assert.equal(await canvas.getAttribute("data-renderer"),cpu?"cpu":"gpu");
 const lens=await canvas.getAttribute("data-lens")==="cinema";
 if(lens)assert.equal(await canvas.getAttribute("data-aperture"),"0");
 await canvas.evaluate(instrument);
 const b=await canvas.boundingBox(),x=Math.round(b.x+.48*b.width),y=Math.round(b.y+.5*b.height);
 const reset=copy=>page.evaluate(capture=>window.trace.reset(capture),copy);
 const verify=async(label,iris=0)=>{
   await page.waitForFunction(()=>window.trace.frames.some(f=>f.pass==="motion")&&window.trace.frames.at(-1)?.rest);
   const frames=await page.evaluate(()=>window.trace.frames);
   const last=frames.at(-1);
   for(const f of frames){
     assert.equal(f.w,f.rw,label+" raster width");
     assert.equal(f.h,f.rh,label+" raster height");
     assert.ok(Math.abs(f.w-b.width)<2&&Math.abs(f.h-b.height)<2,label+" native CSS resolution");
     if(f.pass==="motion")assert.equal(f.aperture,0,label+" focus");
   }
   assert.equal(last.aperture,iris,label+" settled");
   console.log(tag,label,frames.length,"frames",last.workers,"workers");
 };
 await page.mouse.move(x,y);
 await reset(true);
 await page.mouse.down();await page.mouse.move(x+73,y+19);
 await verify("drag");
 await details(tag+"-drag");
 await page.mouse.up();
 await page.mouse.move(x,y);
 await reset(true);
 await page.mouse.wheel(0,-208);
 await verify("zoom in");
 await details(tag+"-wheel");
 if(lens){
   await button("光影设置");
   await (section?scope:page).getByRole("slider",{name:"背景虚化"}).fill("83");
   await button("关闭光影设置");
   await scope.locator("canvas[data-quality=still][data-aperture='0.83']").waitFor();
   await reset(false);
   await page.mouse.move(x,y);await page.mouse.down();
   await page.mouse.move(x-58,y+13);
   await verify("slow drag");
   await page.mouse.up();
   await scope.locator("canvas[data-quality=still][data-aperture='0.83']").waitFor();
 }
 await reset(false);
 await page.mouse.move(x,y);await page.mouse.wheel(0,208);
 await verify("zoom out",lens?.83:0);
 const touch=(type,r)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:r?[{x:x-r,y,id:1},{x:x+r,y,id:2}]:[]});
 await reset(false);
 await touch("touchStart",32);await touch("touchMove",51);
 await verify("pinch");
 await touch("touchEnd");
 if(lens)await scope.locator("canvas[data-quality=still][data-aperture='0.83']").waitFor();
 // A desktop window can move to a denser monitor without CSS resize.
 // Chrome may deliver neither a resize nor a resolution event.
 await reset(false);
 const scale=cpu?1.125:1.25;
 await cdp.send("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:scale,mobile:false});
 await page.mouse.move(x,y);await page.mouse.wheel(0,-58);
 await page.waitForFunction(w=>window.trace.frames.at(-1)?.rest&&window.trace.frames.at(-1).w>w-2,b.width*scale,{timeout:18000});
 const dense=await page.evaluate(()=>window.trace.frames.at(-1));
 assert.ok(Math.abs(dense.w-scale*b.width)<=2&&Math.abs(dense.h-scale*b.height)<=2);
 assert.ok(dense.rw===dense.w&&dense.rh===dense.h);
 await cdp.send("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await page.mouse.down();await page.mouse.move(x+16,y);await page.mouse.up();
 await page.waitForFunction(w=>Math.abs(window.trace.frames.at(-1)?.w-w)<2,b.width,{timeout:18000});
 if(cpu&&section){
   // A small viewport skips the pool. The full-size case forces the same
   // path after Web Workers become unavailable. Run against production
   // bundles because optimizing the first-frame flag can hide this bug.
   for(const [width,height,label] of [[390,844,"narrow"],[1440,900,"main-thread"]]){
     if(label==="main-thread")await page.evaluate(()=>{window.Worker=undefined});
     await reset(true);
     await cdp.send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
     await page.waitForFunction(small=>{
       const last=window.trace.frames.at(-1);
       return last?.rest&&(small?last.w<440:last.w>800);
     },label==="narrow");
     const live=await canvas.boundingBox();
     await reset(true);
     const px=live.x+live.width*.47,py=live.y+live.height*.47;
     await page.mouse.move(px,py);await page.mouse.down();
     await page.mouse.move(px+12,py-6);
     await page.waitForFunction(()=>window.trace.frames.at(-1)?.rest&&window.trace.frames.some(f=>f.pass==="motion"));
     const actual=await page.evaluate(()=>window.trace.frames.at(-1));
     assert.equal(actual.workers,0);
     assert.equal(actual.rw,Math.round(live.width));
     assert.equal(actual.rh,Math.round(live.height));
     await details("cut-"+label);
     await page.mouse.up();
   }
 }
 assert.equal(await page.evaluate(()=>window.devices),0);
}
// Feed the actual surface worker after the user has released a drag.
// A background mesh replacement must not register as a fresh gesture and
// repeatedly close and reopen a user-selected aperture.
async function delayedSurfaces(){
 await page.addInitScript(()=>{
   const jobs=[];
   let defer=true;
   window.pendingGeometry=()=>jobs.length;
   window.resumeGeometry=()=>{
     defer=false;
     for(const send of jobs.splice(0))send();
   };
   window.Worker=class extends Worker{
     postMessage(data,...args){
       if(defer&&data?.mesh?.attributes&&data?.part?.id){
         jobs.push(()=>super.postMessage(data,...args));
       }else super.postMessage(data,...args);
     }
   };
 });
 const scope=page.locator(".at-body .at-stage"),canvas=scope.locator(".at-canvas canvas");
 await page.goto(base+"?part=heart&solo=1&look=cinema&projection=perspective&surface=tissue");
 await wait(scope);
 if(await canvas.getAttribute("data-lens")!=="cinema"){
   await page.evaluate(()=>window.resumeGeometry());
   return;
 }
 await page.waitForFunction(()=>window.pendingGeometry()>0);
 await page.getByRole("button",{name:"光影设置",exact:true}).first().click();
 await page.getByRole("slider",{name:"背景虚化"}).fill("100");
 await page.getByRole("button",{name:"关闭光影设置",exact:true}).first().click();
 await scope.locator("canvas[data-quality=still][data-aperture='1']").waitFor();
 await canvas.evaluate(instrument);
 const b=await canvas.boundingBox(),x=b.x+b.width*.48,y=b.y+b.height*.49;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+36,y-12);
 await page.waitForFunction(()=>window.trace.frames.some(f=>f.pass==="motion"&&f.aperture===0));
 await page.mouse.up();
 await page.waitForFunction(()=>window.trace.frames.at(-1)?.rest&&window.trace.frames.at(-1).aperture===1);
 await page.evaluate(()=>{window.trace.reset(false);window.resumeGeometry()});
 await scope.locator("canvas[data-refining='0'][data-quality=still]").waitFor();
 await page.waitForFunction(()=>window.trace.frames.at(-1)?.rest);
 const frames=await page.evaluate(()=>window.trace.frames);
 assert.ok(Number(await canvas.getAttribute("data-refined"))>0);
 assert.ok(frames.every(f=>f.aperture===1&&f.pass==="resolve"),"late geometry caused a lens pulse");
 console.log("aperture preserved during",frames.length,"background draws");
}
try{
 page.setDefaultTimeout(65000);
 page.on("pageerror",e=>issues.push(e.message));
 page.on("console",m=>{if(m.type()==="error"||/shader error|THREE.WebGLProgram|GL_INVALID|INVALID_OPERATION/i.test(m.text()))issues.push(m.text().slice(0,240))});
 await page.route("**/*",r=>{
   const dest=r.request().url();
   if(dest.startsWith(base)||dest.startsWith("blob:"+base)||dest.startsWith("data:"))return r.continue();
   issues.push("offsite request");return r.abort();
 });
 await page.addInitScript(()=>{
   window.devices=0;
   const deny=()=>{window.devices++;throw Error("Device access not permitted")};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=deny;
   Object.defineProperty(navigator,"serial",{value:{requestPort:deny},configurable:true});
 });
 await page.setViewportSize({width:1440,height:900});
 await check(false);await check(true);
 if(graphics==="ordinary")await delayedSurfaces();
 assert.deepEqual(issues,[]);
 console.log("PASS",graphics,"atlas, section, drag, in/out, pinch, held focus and monitor density");
}catch(error){
 console.log(issues,await page.evaluate(()=>window.trace?.frames.slice(-3)).catch(()=>null));
 await page.screenshot({path:output+"clarity-issue.png",timeout:15000}).catch(()=>{});
 throw error;
}finally{await browser.close()}
