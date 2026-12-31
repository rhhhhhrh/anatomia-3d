// Verify a cold start from the real HTML file with networking disabled.
// The 25-hour change is a browser clock simulation, not a longevity result.
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";

const folder=path.resolve(process.argv[2]??(process.platform==="win32"?"D:/Codex/Projects/ANATOMIA-Offline":"./anatomia-offline"));
const filename=path.join(folder,"打开3D解剖.html");
await fs.access(filename);
const base=pathToFileURL(filename).href;
const graphics=process.argv[3]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const {browser,runtimePaths}=await launchE2EBrowser("file-"+graphics,graphics);
try{
 const context=await browser.newContext();
 const failures=[],models=new Set(),timing=[];
 let workers=0,requests=0;
 await context.setOffline(true);
 await context.addInitScript(()=>{
  const stop=()=>{throw Error("unexpected device access")};
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=stop;
  Object.defineProperty(navigator,"serial",{value:{requestPort:stop},configurable:true});
 });
 // A fresh profile, even for the first visit. A warm HTTP cache cannot
 // make this test pass. Never allow a fallback to a localhost server.
 await context.route("**/*",route=>{
  const url=route.request().url();
  if(url.startsWith(new URL(".",base).href)||url.startsWith("blob:null/")||url.startsWith("data:")){
   requests++;
   if(url.includes("/ANATOMIA/models/"))models.add(url);
   return route.continue();
  }
  failures.push("Non-portable request: "+url.slice(0,100));
  return route.abort();
 });
 const page=await context.newPage();
 page.setDefaultTimeout(45000);
 page.on("pageerror",e=>failures.push(String(e).slice(0,240)));
 page.on("console",m=>{if(m.type()==="error")failures.push(m.text().slice(0,220))});
 page.on("worker",()=>workers++);
 await page.setViewportSize({width:1440,height:900});
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.clock.install({time:new Date("2026-12-31T03:00:00Z")});
 const idle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
 const verify=async()=>{
  await idle();
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await page.locator(".at-failure").count(),0);
  assert.deepEqual(failures,[]);
 };
 const go=async(search="")=>{
  await page.goto(base+search,{waitUntil:"domcontentloaded",timeout:60000});
  assert.ok(page.url().startsWith(base));
 };
 const ready=async(selector=".at-stage",count=1)=>{
  const stage=page.locator(selector);
  await stage.locator(".at-canvas canvas").nth(count-1).waitFor({timeout:85000});
  await stage.locator(".at-loading").first().waitFor({state:"detached",timeout:110000});
  await verify();
 };
 await go();
 await ready();
 assert.match(await page.title(),/离线版/);
 await page.reload({waitUntil:"domcontentloaded"});
 await ready();
 await go("?study=courses");
 const courses=page.locator(".lc-center button.at-course");
 await courses.first().waitFor();
 assert.equal(await courses.count(),31);
 await verify();
 await go("?compare=flight");
 await ready(".at-compare-stage",2);
 await go("?bench=pig-eye");
 const panel=page.locator("dialog.pe-root[open] .pe-layout:not([hidden])");
 const canvas=panel.locator(".pe-host canvas");
 const btn=name=>panel.getByRole("button",{name,exact:typeof name==="string"});
 const act=async name=>{await btn(name).first().click();await idle()};
 const settle=async(pieces)=>{
  await canvas.waitFor({timeout:90000});
  await panel.locator(".pe-load").waitFor({state:"detached",timeout:100000});
  if(graphics==="no-webgl")assert.equal(await canvas.getAttribute("data-renderer"),"cpu");
  if(graphics==="swiftshader")assert.equal(await canvas.getAttribute("data-renderer"),"gpu");
  if(await canvas.getAttribute("data-renderer")==="cpu"){
   await page.waitForFunction(()=>document.querySelector(".pe-layout:not([hidden]) .pe-host canvas")?.dataset.rasterPass==="resolve",null,{timeout:50000});
  }
  if(pieces!==undefined)assert.equal(await panel.locator(".pe-piece-list button").count(),pieces);
  await verify();
 };
 await settle(1);
 await act("选中特写");
 await act("标记");
 const rect=await canvas.boundingBox();
 await page.mouse.click(rect.x+rect.width*.5,rect.y+rect.height*.46);
 await panel.getByLabel("标记名称").fill("跨日对照");
 await act("保存名称");
 await act(/按轴切开/);
 await settle(2);
 await act("实验存档");
 await panel.getByLabel("存档名称").fill("离线测试");
 await act("保存当前");
 await btn("读取 离线测试").waitFor();
 const download=page.waitForEvent("download");
 await act("导出当前实验");
 const exported=await (await download).path();
 assert.equal(path.dirname(exported),path.resolve(runtimePaths.downloadsPath));
 const data=JSON.parse(await fs.readFile(exported,"utf8"));
 assert.equal(data.format,"anatomia.bench/1");
 assert.equal(data.bench.marks[0].caption,"跨日对照");
 timing.push(await page.evaluate(()=>Date.now()));
 await page.clock.fastForward(25*3600000);
 timing.push(await page.evaluate(()=>Date.now()));
 assert.ok(timing[1]-timing[0]>=25*3600000);
 await btn("读取 离线测试").waitFor();
 await settle(2);
 await page.reload({waitUntil:"domcontentloaded"});
 await settle(1);
 await page.keyboard.press("Control+s");
 await act("读取 离线测试");
 await settle(2);
 await panel.locator(".pe-list").getByText("跨日对照").waitFor();
 await go("?bench=frog&hold=1");
 await settle(1);
 await act("放大");
 await act("实验存档");
 const incoming=panel.getByLabel("选择实验文件");
 await incoming.setInputFiles({name:"broken.json",mimeType:"application/json",buffer:Buffer.from("{")});
 await panel.getByText(/无法读取。请选择/).waitFor();
 await settle(1);
 await incoming.setInputFiles(exported);
 await panel.getByRole("group",{name:"确认打开实验文件"}).waitFor();
 await act("取消");
 await settle(1);
 await incoming.setInputFiles(exported);
 await act("打开实验");
 await settle(2);
 await panel.locator(".pe-list").getByText("跨日对照").waitFor();
 await act("撤销");await settle(1);
 await act("重做");await settle(2);
 await go("?bench=heart&hold=1");
 await settle(1);
 await act(/按轴切开/);await settle(2);
 assert.ok(workers>0&&models.size>0);
 console.log(JSON.stringify({graphics,renderer:await canvas.getAttribute("data-renderer"),offline:true,requests,uniqueModels:models.size,workers,clockAdvanceHours:25,courses:31,marks:true,reload:true,import:true,undo:true}));
}finally{
 await browser.close();
}
