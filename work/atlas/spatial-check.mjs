import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import sharp from "sharp";

const graphics=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const port=Number(process.env.ATLAS_PORT||3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<65536);
const base="http://127.0.0.1:"+port+"/";
const dir=process.env.ANATOMIA_SCREEN_DIR||"D:/Codex/Temp/atlas-spatial";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("spatial-"+graphics,graphics);
const context=await browser.newContext({hasTouch:true});
const page=await context.newPage(),issues=[];
const scope=page.locator(".ds-root[open]");
const canvas=scope.locator(".ds-field canvas");
const click=name=>scope.getByRole("button",{name,exact:true}).click();
const save=name=>page.screenshot({path:dir+"/"+graphics+"-depth-"+name+".png",timeout:60000});
const markers=scope.locator(".ds-match:visible");
const engine=graphics==="no-webgl"?"cpu":"gpu";
const settled=async phase=>{
  await scope.locator(".ds-page[data-phase="+phase+"]").waitFor({timeout:68000});
  await page.waitForTimeout(280);
  await scope.locator("canvas[data-quality="+(engine==="cpu"?"preview":"still")+"]").waitFor({timeout:68000});
  if(engine==="cpu")await page.waitForTimeout(420);
  assert.equal(await canvas.getAttribute("data-renderer"),engine);
  assert.equal(await page.evaluate(()=>window.devices),0);
};
const nearest=async(x,y,tolerance=2)=>{
  const positions=await markers.evaluateAll(list=>list.map(el=>{
    const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];
  }));
  assert.ok(positions.some(([a,b])=>Math.hypot(x-a,y-b)<tolerance),JSON.stringify({x,y,positions}));
};
async function snapshot(target){
  const raw=await target.screenshot({timeout:55000});
  const {data,info}=await sharp(raw).removeAlpha().resize(288,164,{fit:"fill"}).raw().toBuffer({resolveWithObject:true});
  let red=0;
  for(let k=0;k<data.length;k+=info.channels){
    if(data[k]>68&&data[k]>data[k+1]*1.35)red++;
  }
  return {data,red};
}
async function orbit(dx,dy){
  const r=await canvas.boundingBox(),x=r.x+.52*r.width,y=r.y+.5*r.height;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up();
  await settled("open");
}
try{
  page.setDefaultTimeout(37000);
  page.on("pageerror",e=>issues.push(e.message));
  page.on("console",msg=>{
    if(msg.type()==="error"||/shader error|THREE.WebGLProgram|GL_INVALID|INVALID_OPERATION/i.test(msg.text()))issues.push(msg.text().slice(0,240));
  });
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
  await page.setViewportSize({width:1512,height:856});
  await page.goto(base+"?dissect=kidney-l&look=cinema&projection=perspective&surface=tissue");
  await settled("ready");
  assert.equal(await canvas.getAttribute("data-projection"),"perspective");
  assert.equal(await canvas.getAttribute("data-shell"),"refined");
  const animated=engine==="gpu"&&await page.evaluate(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches);
  if(animated)await canvas.evaluate(c=>{
    let n=0;
    const observer=new MutationObserver(()=>{
      if(c.dataset.phase==="open"&&c.dataset.quality==="moving")n++;
    });
    observer.observe(c,{attributes:true,attributeFilter:["data-quality"]});
    window.unfoldFrames=()=>{observer.disconnect();return n};
  });
  await click("切开标本");await settled("open");
  if(animated){
    const frames=await page.evaluate(()=>window.unfoldFrames());
    assert.ok(frames>=10,"missing intermediate section views: "+frames);
  }
  await click("对照切面");await settled("open");
  assert.ok(Number(await canvas.getAttribute("data-relief-faces"))>1000);
  const b=await canvas.boundingBox();
  const scene=await scope.locator(".ds-scene").boundingBox();
  assert.ok(Math.abs(b.height-scene.height)<=3&&Math.abs(b.y-scene.y)<=2,"cropped top or bottom of close-up");
  // Looking through an actual opening selects its back wall. There is
  // deliberately no counterpart in the missing part of the plane.
  await page.mouse.click(Math.round(b.x+b.width*.315),Math.round(b.y+b.height*.425));
  await settled("open");
  assert.equal(await scope.locator(".ds-readout").innerText(),"肾内分支壁");
  assert.equal(await markers.count(),0);
  const x=Math.round(b.x+b.width*.315),y=Math.round(b.y+b.height*.35);
  await page.mouse.click(x,y);await settled("open");await nearest(x,y);
  assert.equal(await markers.count(),2);
  await page.mouse.wheel(0,-310);await settled("open");await nearest(x,y);
  await page.mouse.wheel(0,310);await settled("open");await nearest(x,y);
  // Deliver two genuine touch pointers to the isolated test page. The
  // selected point has to move by the midpoint delta while zooming.
  const session=await context.newCDPSession(page);
  const touch=(type,px,py,radius)=>session.send("Input.dispatchTouchEvent",{type,
    touchPoints:type==="touchEnd"?[]:[{x:px-radius,y:py,id:1},{x:px+radius,y:py,id:2}]});
  await touch("touchStart",x,y,35);
  await touch("touchMove",x+22,y+17,53);
  await touch("touchEnd");await settled("open");
  await nearest(x+22,y+17,3);
  await touch("touchStart",x+22,y+17,53);
  await touch("touchMove",x,y,35);
  await touch("touchEnd");await settled("open");
  await nearest(x,y,3);
  await session.detach();
  await page.mouse.dblclick(x,y);await settled("open");
  const cx=b.x+.5*b.width,cy=b.y+.5*b.height;
  await nearest(cx,cy);
  await orbit(45,21);await nearest(cx,cy);
  const tissue=await snapshot(canvas);
  await click("单色查看立体结构");await settled("open");
  const plain=await snapshot(canvas);
  assert.ok(tissue.red>1000&&plain.red<tissue.red*.08,JSON.stringify({rgb:tissue.red,plain:plain.red}));
  await click("近看选中位置");await settled("open");await nearest(cx,cy);
  await click("光影设置");await click("平行");await click("关闭光影设置");await settled("open");
  assert.equal(await canvas.getAttribute("data-projection"),"parallel");
  await nearest(cx,cy);
  await click("光影设置");await click("透视");await click("关闭光影设置");await settled("open");
  assert.equal(await canvas.getAttribute("data-projection"),"perspective");
  await click("单色查看立体结构");await click("复原标本");await settled("ready");
  const choose=scope.getByRole("combobox",{name:"选择标本"});
  await choose.selectOption("scaphoid-r");await settled("ready");
  await click("切开标本");await settled("open");
  await click("切面特写");await settled("open");
  await page.mouse.move(cx,cy);await page.mouse.wheel(0,-402);await settled("open");
  await orbit(71,-43);
  const material=await snapshot(canvas);
  await save("pores");
  await click("单色查看立体结构");await settled("open");
  const shape=await snapshot(canvas);
  await save("shape");
  await orbit(39,-15);
  const after=await snapshot(canvas);
  let changed=0;
  for(let i=0;i<shape.data.length;i+=3)changed+=Math.abs(after.data[i]-shape.data[i])>10?1:0;
  assert.ok(changed>4300,"insufficient parallax in untextured specimen");
  assert.ok(material.red>400&&shape.red<material.red*.1);
  await page.setViewportSize({width:360,height:734});
  await click("视角复位");await settled("open");
  const toolbar=scope.locator(".ds-tools");
  const buttons=await toolbar.locator("button").evaluateAll(list=>list.map(el=>{
    const b=el.getBoundingClientRect();
    return b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight&&b.width>=28;
  }));
  assert.ok(buttons.length>=7&&buttons.every(Boolean));
  await save("mobile");
  await page.setViewportSize({width:1440,height:856});
  await page.goto(base+"?view=heart&part=heart&solo=1&focus=1&look=cinema&projection=perspective&surface=tissue");
  const stage=page.locator(".at-body .at-stage"),atlas=stage.locator(".at-canvas canvas");
  await atlas.waitFor({timeout:57000});await stage.locator(".at-loading").waitFor({state:"detached"});
  await page.waitForTimeout(1700);
  const ready=await snapshot(atlas),r=await atlas.boundingBox();
  assert.equal(await atlas.getAttribute("data-projection"),"perspective");
  await page.mouse.dblclick(r.x+r.width*.5,r.y+r.height*.46);
  await page.waitForTimeout(1400);
  const close=await snapshot(atlas);
  assert.ok(ready.red>500&&close.red>ready.red*1.28,JSON.stringify([ready.red,close.red]));
  await save("atlas");
  assert.deepEqual(issues,[]);
  assert.equal(await page.evaluate(()=>window.devices),0);
  console.log("PASS",graphics,engine,"perspective, point retention, two-stage zoom, two-finger touch, turn, plain, mobile, atlas",changed);
}finally{
  await context.close();await browser.close();
}
