import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const port=Number(process.env.ATLAS_PORT||3078);
if(!Number.isInteger(port)||port<1025||port>65535)throw Error("Invalid local port");
const origin="http://127.0.0.1:"+port;
const dir="D:/Codex/Temp/atlas-e2e";await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("atlas-interaction");
const errors=[];
let active;
try{
 const context=await browser.newContext();
 const page=await context.newPage();
 active=page;
 page.on("pageerror",e=>{console.error(e.message);errors.push(e.message)});
 page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url().slice(-72))});
 page.setDefaultTimeout(35000);
 const button=(name,scope=page)=>scope.getByRole("button",{name,exact:true}).first();
 const click=async(name,scope)=>button(name,scope).click();
 const ready=async()=>{
    await page.waitForSelector(".at-canvas canvas",{timeout:55000});
    await page.waitForFunction(()=>!document.querySelector(".at-loading"),undefined,{timeout:65000});
    assert.equal(await page.locator(".at-failure").count(),0);
 };
 const shot=async(name)=>page.screenshot({path:dir+"/"+name+".png",timeout:45000});
 await page.addInitScript(()=>{
  const state=window.mock={camera:0,requests:0,opened:0,closed:0,dtr:false,seq:0,filters:[],running:false};
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{state.camera++;throw Error("No camera in tests")};
  const encoder=new TextEncoder();
  function send(samples,omega=0){
    let data="";
    for(let i=0;i<samples;i++){
     const n=++state.seq;
     data+=JSON.stringify({version:1,deviceId:"anatomia-xiao-wrist-candidate",timestampMs:n*10,sequence:n,accelG:[0,0,1],gyroDps:[0,0,omega],buttons:{grip:false,primary:false}})+"\r\n";
    }
    state.channel.enqueue(encoder.encode(data))
  }
  window.simulateMotion=()=>send(37,115);
  window.unplug=()=>{clearInterval(state.timer);state.running=false;state.channel.close()};
  Object.defineProperty(navigator,"serial",{configurable:true,value:{async requestPort(options){
    state.requests++;state.filters=options.filters;
    return {getInfo(){return {usbVendorId:0x2886,usbProductId:state.boot?0x0065:0x8065}},async open({baudRate}){
       if(baudRate!==115200)throw Error("baud");state.opened++;
    },async setSignals(flags){
       state.dtr=flags.dataTerminalReady;
       state.running=true;state.timer=setInterval(()=>{if(!state.stopped)send(3)},30);
    },readable:new ReadableStream({start(c){state.channel=c},cancel(){clearInterval(state.timer);state.running=false}}),
    writable:null,async close(){clearInterval(state.timer);state.closed++}};
  }}});
 });
 await page.setViewportSize({width:1440,height:900});
 await page.goto(origin+"/?view=hand",{waitUntil:"domcontentloaded"});
 await ready();
 assert.equal(await page.evaluate(()=>window.mock.requests+window.mock.camera),0);
 assert.equal(await page.locator(".at-stage-status span").innerText(),"27 个结构");
 const labelX=()=>page.locator(".at-annotations circle.picked").getAttribute("cx");
 await page.waitForFunction(()=>document.querySelector(".at-annotations circle.picked")?.hasAttribute("cx"));
 const before=await labelX();
 assert.ok(before&&Number(before)>0);
 console.log("hand ready, anchor",before);
 await click("手腕控制");
 await page.evaluate(()=>window.mock.boot=true);
 await click("连接 XIAO");
 await page.getByRole("alert").filter({hasText:/轻按一次 RESET/}).waitFor();
 assert.equal(await page.evaluate(()=>window.mock.opened),0);
 await page.evaluate(()=>window.mock.boot=false);
 await click("连接 XIAO");
 await click("开始静止校准");
 await click("确认起始姿势并跟随");
 await page.getByText("正在跟随",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.mock.dtr),true);
 assert.deepEqual(await page.evaluate(()=>window.mock.filters),[{usbVendorId:0x2886,usbProductId:0x8065},{usbVendorId:0x2886,usbProductId:0x0065}]);
 await page.evaluate(()=>window.simulateMotion());
 await page.waitForTimeout(550);
 console.log("motion",await labelX(),await page.locator(".at-hardware p").textContent());
 await page.waitForFunction(v=>Math.abs(Number(document.querySelector(".at-annotations circle.picked").getAttribute("cx"))-Number(v))>20,before);
 await click("暂停跟随");await shot("wrist");
 const stopped=await labelX();await page.evaluate(()=>window.simulateMotion());await page.waitForTimeout(170);
 assert.equal(await labelX(),stopped);
 await click("归零并恢复");
 await page.waitForFunction(v=>Math.abs(Number(document.querySelector(".at-annotations circle.picked").getAttribute("cx"))-Number(v))<5,before);
 await page.evaluate(()=>window.unplug());
 await page.getByText("跟随已停止",{exact:true}).waitFor();
 await click("断开连接");
 await page.waitForFunction(()=>window.mock.closed===1&&!window.mock.running);
 await click("收起控制面板");
 console.log("PASS simulated Web Serial, calibrate / rotation / pause / re-centre / unplug; no camera or automatic connection");
 await click("收藏结构");await click("笔记");
 await page.getByLabel("观察笔记").fill("临时学习记录：右侧腕骨");
 await page.reload({waitUntil:"domcontentloaded"});await ready();await click("我的学习");
 await page.getByRole("button",{name:/观察笔记 · 1/}).click();await page.getByText(/临时学习记录/).click();
 assert.equal(await page.getByLabel("观察笔记").inputValue(),"临时学习记录：右侧腕骨");
 await click("概览");await click("复位视图");
 await click("剖面观察");await click("横断面");await click("反向");await click("关闭剖面",page.locator(".at-slice"));
 await click("单独查看");await page.getByText("1 个结构",{exact:true}).waitFor();
 await click("撤销更改");await page.getByText("27 个结构",{exact:true}).waitFor();
 await click("显示标注");assert.equal(await page.locator(".at-annotations button:visible").count(),0);
 await click("显示标注");await page.keyboard.press("Control+k");
 await page.getByLabel("搜索结构",{exact:true}).fill("食指");await page.keyboard.press("Enter");
 await page.locator(".at-part-title h2").filter({hasText:/示指/}).waitFor();await ready();
 await click("学习课程");await shot("courses");
 await page.getByRole("button",{name:/从腕骨到指尖/}).click();
 await page.getByRole("button",{name:/5 块/}).click();
 await page.getByText(/答对了/).waitFor();await click("退出课程");
 console.log("PASS study, bookmark, persistence, section, hide+undo, labels, search, question");
 await click("切换物种");await page.getByRole("button",{name:/青蛙解剖/}).click();
 await ready();await page.locator(".at-part-title h2").filter({hasText:/肝/}).waitFor();
 await click("身体外壳");await ready();
 await page.locator(".at-part-title h2").filter({hasText:/蛙体外壳/}).waitFor();
 await click("内脏组合");await ready();
 await click("切换物种");await page.getByRole("button",{name:/大鼠骨骼/}).click();
 await ready();await shot("rat");
 await page.setViewportSize({width:390,height:844});
 await click("目录");await click("切换物种");await page.getByRole("button",{name:/人体解剖/}).click();
 await click("目录");await click("手部骨骼");await ready();await click("手腕控制");await shot("phone-wrist");await click("收起控制面板");
 await page.locator(".at-mobile-selection button").click();
 await page.getByRole("button",{name:"收起详情"}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2),false);
 assert.equal(await page.evaluate(()=>window.mock.camera),0);
 assert.deepEqual(errors,[]);console.log("PASS species and mobile navigation");
}catch(err){
 console.error(err.stack?.slice(0,820));console.error("errors",errors.slice(-5));
 if(active)try{console.log((await active.locator("body").innerText({timeout:1800})).slice(0,375));await active.screenshot({path:dir+"/failed.png",timeout:9500})}catch{}
 process.exitCode=1
}finally{await browser.close()}
