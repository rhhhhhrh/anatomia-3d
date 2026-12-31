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
 const disk=page.getByRole("dialog",{name:"离线版"});
 await page.getByRole("button",{name:"离线版"}).click();
 const notice=await disk.getByRole("link",{name:/离线使用说明/}).getAttribute("href");
 assert.match(notice,/^\.\/ANATOMIA\/guide-[a-f0-9]{16}\.txt$/);
 const contents=await fs.readFile(path.join(folder,notice),"utf8");
 assert.ok(["BodyParts3D","3DPX-000268","3DPX-000361","react-dom ","three ","Ctrl+S"].every(k=>contents.includes(k)));
 await disk.getByRole("button",{name:"检查本地文件"}).click();
 await disk.getByText("模型和缩略图均可读取").waitFor({timeout:120000});
 assert.equal(await page.locator('script[src*="/models/"]').count(),0);
 assert.ok(models.size>0);
 await page.keyboard.press("Escape");await disk.waitFor({state:"detached"});
 await verify();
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
 await act("实验存档");
 const tab=panel.getByRole("group",{name:"标签页暂存"});
 await act("暂存到本标签页");
 await btn("恢复暂存").waitFor();
 await page.keyboard.press("Escape");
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
 // Keep the simulator's own real-time timer from racing the jump when
 // software rendering is busy. Exercise timer callbacks as well as Date.
 const before=await page.evaluate(()=>Date.now());
 await page.clock.pauseAt(new Date(before+30000));
 const stamp=()=>page.evaluate(()=>({wall:Date.now(),ticks:performance.now()}));
 const day=25*3600000;
 timing.push(await stamp());
 await page.clock.fastForward(day);
 timing.push(await stamp());
 assert.equal(timing[1].wall-timing[0].wall,day);
 assert.equal(timing[1].ticks-timing[0].ticks,day);
 await page.clock.resume();
 await btn("读取 离线测试").waitFor();
 await settle(2);
 await page.reload({waitUntil:"domcontentloaded"});
 await settle(1);
 assert.ok(await page.evaluate(()=>Date.now())>=before+day,"Clock did not survive reload");
 await page.keyboard.press("Control+s");
 await btn("用当前实验替换").waitFor();
 assert.match(await tab.innerText(),/已暂停[^]*2 件样品 · 1 处标记/);
 await act("用当前实验替换");
 await tab.getByRole("button",{name:"取消"}).click();
 await act("恢复暂存");await settle(2);
 await panel.locator(".pe-list").getByText("跨日对照").waitFor();
 await act("撤销");await settle(1);
 await act("实验存档");
 await act("关闭并清除");await act("确认清除");
 await btn("暂存到本标签页").waitFor();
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
 await act("切口开合");await settle(2);
 const opening=panel.getByLabel("切口开合度");
 await opening.press("End");await settle(2);
 assert.equal(await opening.inputValue(),"100");
 await opening.press("Home");await settle(2);
 assert.equal(await opening.inputValue(),"0");
 await act("退出回看");await settle(2);
 assert.ok(workers>0&&models.size>0);
 console.log(JSON.stringify({graphics,renderer:await canvas.getAttribute("data-renderer"),offline:true,requests,uniqueModels:models.size,workers,clockAdvanceHours:(timing[1].wall-timing[0].wall)/3600000,courses:31,marks:true,reload:true,import:true,undo:true,localAudit:true,tabRestore:true,pairedReview:true}));
}finally{
 await browser.close();
}
