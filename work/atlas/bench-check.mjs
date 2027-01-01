import fs from "node:fs/promises";
import assert from "node:assert/strict";
import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";

const graphics=process.argv[2]??"ordinary";
assert.ok(["ordinary","no-webgl","swiftshader"].includes(graphics));
const port=Number(process.env.ATLAS_PORT??3078);
assert.ok(Number.isSafeInteger(port)&&port>1024&&port<65536);
const base="http://127.0.0.1:"+port+"/";
const dir=process.env.ANATOMIA_SCREEN_DIR??"D:/Codex/Temp/atlas-bench-review";
const full=process.env.ATLAS_SMOKE!=="1";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("bench-"+graphics,graphics);
try{
 const context=await browser.newContext();
 const failures=[],results=[];
 await context.addInitScript(()=>{
  window.hardware=0;
  const forbid=()=>{window.hardware++;throw Error("unexpected hardware request")};
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=forbid;
  Object.defineProperty(navigator,"serial",{value:{requestPort:forbid},configurable:true});
 });
 await context.route("**/*",r=>{
  const url=r.request().url();
  if(url.startsWith(base)||url.startsWith("blob:"+base)||url.startsWith("data:"))return r.continue();
  failures.push("external request");return r.abort();
 });
 const page=await context.newPage();
 page.on("pageerror",e=>failures.push(String(e)));
 page.on("console",m=>{if(m.type()==="error")failures.push(m.text().slice(0,200))});
 page.on("response",r=>{if(r.status()>=400)failures.push(r.url())});
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.setViewportSize({width:1440,height:900});
 const lab=page.locator("dialog.pe-root[open]");
 const panel=lab.locator(".pe-layout:not([hidden])");
 const canvas=panel.locator(".pe-host canvas");
 const btn=(name,scope=panel)=>scope.getByRole("button",{name,exact:typeof name==="string"});
 const act=async(name,scope)=>{
  await btn(name,scope).first().click();await idle();
 };
 async function idle(){
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
 }
 const settle=async()=>{
  await canvas.waitFor({timeout:80000});
  await panel.locator(".pe-load").waitFor({state:"detached",timeout:85000});
  await idle();
  const renderer=await canvas.getAttribute("data-renderer");
  if(graphics==="no-webgl")assert.equal(renderer,"cpu");
  if(graphics==="swiftshader")assert.equal(renderer,"gpu");
  if(renderer==="cpu")await page.waitForFunction(()=>document.querySelector(".pe-layout:not([hidden]) canvas")?.dataset.rasterPass==="resolve",null,{timeout:25000});
  assert.equal(await page.evaluate(()=>window.hardware),0);
  assert.deepEqual(failures,[]);
 };
 async function enter(query){
  const started=performance.now();
  try{
   await page.goto(base+query,{waitUntil:"domcontentloaded",timeout:60000});
   await settle();
   if(full)console.log("bench ready",query,Math.round(performance.now()-started),"ms");
  }catch(error){
   console.error("bench load failed",query,Math.round(performance.now()-started),"ms",failures.slice(-4));
   if(!page.isClosed()){
    const state=await page.locator("body").innerText({timeout:3000}).catch(()=>"");
    console.error(state.slice(-400));
    await page.screenshot({path:dir+"/"+graphics+"-bench-load-error.png",timeout:6000}).catch(()=>{});
   }
   throw error;
  }
 }
 const shot=async tag=>page.screenshot({path:dir+"/"+graphics+"-bench-"+tag+".png",timeout:60000});
 const count=async n=>assert.equal(await panel.locator(".pe-piece-list button").count(),n,await panel.locator(".pe-bar").innerText());
 const tap=async(x,y)=>{
  const rect=await canvas.boundingBox();
  await page.mouse.click(rect.x+x*rect.width,rect.y+y*rect.height);await idle();
 };
 const line=async(a,b,pressure)=>{
  const rect=await canvas.boundingBox();
  const move=([x,y])=>page.mouse.move(rect.x+x*rect.width,rect.y+y*rect.height,{steps:5});
  await move(a);await page.mouse.down();
  if(pressure)assert.equal(await canvas.getAttribute("data-pressure"),pressure);
  await move(b);await page.mouse.up();await settle();
  if(pressure)assert.equal(await canvas.getAttribute("data-pressure"),null);
 };

 await enter("?bench=pig-eye");await shot("tray");
 await act("选中特写");await act("镊子");await act("自由翻转");await line([.5,.48],[.75,.40]);
 assert.match(await panel.locator(".pe-bar").innerText(),/已翻转/);await shot("turn");
 await act("撤销");await act("选中特写");
 // An undo while the pointer is captured must cancel the old gesture.
 for(const tool of ["手术刀","标记"]){
  await act(/按轴切开/);await settle();await count(2);
  await act("选中特写");await act(tool);
  const b=await canvas.boundingBox();
  await page.mouse.move(b.x+b.width*.5,b.y+b.height*.48);await page.mouse.down();
  await page.keyboard.press("Control+z");await idle();
  if(tool==="手术刀")await page.mouse.move(b.x+b.width*.62,b.y+b.height*.73,{steps:4});
  await page.mouse.up();await settle();await count(1);
  assert.equal(await panel.locator(".pe-note").count(),0);
  await act("观察");
 }
 await enter("?bench=pig-eye");await act("选中特写");await act("标记");await tap(.5,.46);
 await panel.getByLabel("标记名称").fill("观察区甲");await act("保存名称");
 await btn("查看标记 观察区甲").waitFor({state:"attached"});
 await act("手术刀");assert.equal(await btn("局部划开").getAttribute("aria-pressed"),"true");
 await act("整块切分");await line([.29,.24],[.66,.76]);await count(2);
 await act(/按轴切开/);await settle();await count(3);
 await act("撤销");await count(2);await act("重做");await count(3);
 await act("添加标本");const cards=panel.locator(".pe-cards button");
 assert.equal(await cards.count(),24);await act("动物");assert.equal(await cards.count(),15);
 await act("人体");assert.equal(await cards.count(),9);await act("添加心脏");await settle();
 await count(4);await act(/按轴切开/);await settle();await count(5);await shot("mix");
 await act("实验存档");await panel.getByLabel("存档名称").fill("本地对照");await act("保存当前");
 await btn("读取 本地对照").waitFor();await shot("files");
 await page.reload({waitUntil:"domcontentloaded",timeout:60000});await settle();await count(1);
 await page.keyboard.press("Control+s");await act("读取 本地对照");await settle();await count(5);
 await panel.locator('.pe-note[title="观察区甲"]').waitFor({state:"attached"});
 await panel.locator(".pe-list").getByText("观察区甲").waitFor();await act("撤销");await count(1);await act("重做");await count(5);
 await act("打开单标本精察");await act("返回实验台",lab);await settle();await count(5);
 assert.equal(await lab.locator(".pe-modes button").count(),2);
 assert.equal(await panel.getByText("进入分层操作").count(),0);
 await act("实验台说明",lab);
 await lab.locator(".pe-manual").waitFor();
 assert.doesNotMatch(await lab.locator(".pe-manual").innerText(),/猪眼/);
 await page.keyboard.press("Escape");await lab.locator(".pe-manual").waitFor({state:"detached"});
 await act("引导学习",lab);await settle();
 await panel.locator(".pe-exercise").getByText("心脏",{exact:true}).waitFor();
 await count(1);assert.equal(await panel.locator(".pe-store").count(),0);
 await act(/按轴切开/);await settle();await count(2);
 assert.equal(await panel.locator(".pe-exercise li[data-done=true]").count(),1);
 await act("自主实验",lab);await settle();await count(5);
 await panel.locator(".pe-piece-list button").filter({hasText:"猪眼"}).first().click();await settle();
 await act("进入分层操作");await settle();await act("引导学习",lab);await settle();await act("近看");
 for(const [tool,op] of [["手术刀","打开模拟切口"],["解剖剪","分开展示两半"],["镊子","移出晶状体"],["镊子","移出玻璃体"],["镊子","掀起部分视网膜"]]){
  await act(tool);
  await panel.locator(".pe-action").filter({hasText:op}).first().click();
  await page.waitForFunction(()=>!document.querySelector(".pe-layout:not([hidden]) .pe-shelf button").disabled);
  await settle();
 }
 await act("后半球");
 await page.setViewportSize({width:390,height:844});await settle();await shot("mobile");
 const quiz=panel.locator(".pe-review");
 await act("晶状体",quiz);await act("下一题",quiz);await act("脉络膜",quiz);
 await quiz.getByText("已完成实验复习").waitFor();
 await act("自主实验",lab);await settle();await count(5);
 await page.setViewportSize({width:1440,height:900});
 // A short surface stroke must remain one mounted specimen. Repeated
 // blade activation (including the shortcut) cancels an earlier split mode.
 await enter("?bench=fish&hold=1&benchUI=focus");
 await act("手术刀");await act("整块切分");await page.keyboard.press("2");await idle();
 assert.equal(await btn("局部划开").getAttribute("aria-pressed"),"true");
 assert.equal(await panel.getByLabel("切缝开度").inputValue(),"5");
 const rect=await canvas.boundingBox();
 await page.mouse.move(rect.x+.427*rect.width,rect.y+.49*rect.height);
 await page.mouse.down();
 await page.mouse.move(rect.x+.571*rect.width,rect.y+.511*rect.height,{steps:6});await idle();
 assert.equal(await canvas.getAttribute("data-aperture"),"live");
 await shot("drag");await page.keyboard.press("Escape");await page.mouse.up();await settle();
 assert.equal(await canvas.getAttribute("data-aperture"),null);
 assert.equal(await lab.getAttribute("data-wide"),"true");
 assert.equal(await btn("撑开切口").count(),0);
 await count(1);
 await line([.427,.49],[.571,.511],"scalpel");await count(1);
 assert.match(await panel.locator(".pe-bar").innerText(),/已局部划开/);
 await act("撑开切口");
 const dilation=panel.getByLabel("撑开幅度");
 assert.equal(await dilation.inputValue(),"75");
 await dilation.press("End");await settle();
 assert.equal(await canvas.getAttribute("data-tension"),"100");
 await count(1);await shot("slit");
 await act("松开切口");await dilation.waitFor({state:"detached"});await settle();
 assert.equal(await canvas.getAttribute("data-tension"),null);
 await act("撤销");await settle();await count(1);assert.equal(await btn("撑开切口").count(),0);
 await act("重做");await settle();await count(1);
 await act("撑开切口");await act("手术刀");
 assert.equal(await dilation.count(),0);assert.equal(await canvas.getAttribute("data-tension"),null);
 // A curved press belongs to one mounted member. With a self-crossing
 // line the tray must stay unchanged; a genuine U must stay bent after
 // release and be saved as one negative branch, not a chain of plugs.
 await act("撤销");await settle();await act("手术刀");
 const follow=async points=>{
  const {x,y,width,height}=await canvas.boundingBox();
  const move=([u,v])=>page.mouse.move(x+width*u,y+height*v);
  await move(points[0]);await page.mouse.down();
  for(const p of points.slice(1))await move(p);
  await idle();
 };
 await follow([[.435,.49],[.498,.548],[.498,.478],[.435,.548]]);
 assert.equal(await canvas.getAttribute("data-groove"),null);
 await page.mouse.up();await settle();await count(1);
 assert.match(await panel.locator(".pe-bar").innerText(),/路径交叉/);
 assert.equal(await btn("撑开切口").count(),0);
 const hook=Array.from({length:10},(_,i)=>[.478-.069*Math.cos(i*Math.PI/9),.477+.066*Math.sin(i*Math.PI/9)]);
 await follow(hook);
 assert.equal(await canvas.getAttribute("data-aperture"),"live");
 await page.mouse.up();await settle();await count(1);
 assert.equal(await canvas.getAttribute("data-aperture"),null);
 await act("撑开切口");await settle();await shot("curve");
 await act("松开切口");await settle();await act("撤销");await settle();await count(1);
 assert.equal(await btn("撑开切口").count(),0);
 await act("重做");await settle();await count(1);assert.equal(await btn("撑开切口").count(),1);
 await page.keyboard.press("Control+s");
 await panel.getByLabel("存档名称").fill("弧线对照");await act("保存当前");
 await btn("读取 弧线对照").waitFor();
 const stored=await page.evaluate(()=>Array.from({length:5},(_,i)=>JSON.parse(localStorage.getItem(
  "anatomia.bench.v1."+i))).find(f=>f?.title==="弧线对照"));
 const branch=stored.sources.find(s=>s.parts?.includes("fish-wall")).root;
 assert.ok(branch.curve[4].length>=5&&branch.curve[4].length<=17);
 assert.ok(typeof branch.negative==="number"&&branch.positive===null);
 assert.deepEqual(branch.planes,[]);
 await page.reload({waitUntil:"domcontentloaded",timeout:60000});await settle();await count(1);
 await page.waitForFunction(()=>document.querySelector(".pe-layout:not([hidden]) .pe-store")?.disabled===false);
 await page.keyboard.press("Control+s");await act("读取 弧线对照");await settle();await count(1);
 await act("撑开切口");await settle();
 await act("松开切口");await settle();
 // A pinned point must not intercept a new tissue interaction.
 await enter("?bench=frog&hold=1");
 const view=()=>panel.locator(".pe-scene").getAttribute("data-view");
 assert.equal(await view(),"hand");
 await act("移开腹壁");await count(2);
 await line([.5,.41],[.54,.39]);assert.match(await panel.locator(".pe-bar").innerText(),/手中翻转/);
 await act("撤销");await panel.getByLabel("选择组合部位").selectOption("frog-stomach");
 await idle();await act("分离部位");await count(3);await act("标记");await tap(.5,.5);
 await panel.getByLabel("标记名称").fill("原位");await act("保存名称");
 await act("手术刀");await act("整块切分");await line([.46,.22],[.55,.69]);await count(4);
 await act("撤销");await act("局部取块");await tap(.5,.5);
 await btn("取出").waitFor();await line([.46,.48],[.51,.43]);
 assert.match(await panel.locator(".pe-bar").innerText(),/手中翻转/);
 await act("取出");await settle();await count(4);
 assert.equal(await view(),"hand");
 // The extracted piece has turned its cut surface towards the viewer.
 // The tag belongs to the other side, never to the remaining pocket.
 const tag=panel.locator('.pe-note[title="原位"]');
 assert.equal(await tag.count(),1);
 assert.equal(await tag.isVisible(),false);
 const selectedTitle=await panel.locator(".pe-piece-list [aria-pressed=true]").getAttribute("aria-label");
 assert.ok((await panel.locator(".pe-list").innerText()).includes("样品 "+selectedTitle.split(" ")[0]));
 await act("翻面 180°");await settle();
 assert.equal(await tag.isVisible(),true);
 await act("全台");await settle();assert.equal(await view(),"desk");
 // An opening is a geometric edit of just the named layer. The same
 // pixel now picks a different organ, and undo restores the old hit.
 await enter("?bench=frog&hold=1&benchUI=focus");
 assert.equal(await lab.getAttribute("data-wide"),"true");
 const heldBounds=await canvas.boundingBox();
 await page.mouse.dblclick(heldBounds.x+heldBounds.width*.5,heldBounds.y+heldBounds.height*.40);
 await btn("复位镜头").waitFor();await settle();
 await tap(.50,.50);assert.match(await panel.locator(".pe-bar").innerText(),/腹壁/);
 await act("复位镜头");assert.equal(await btn("复位镜头").count(),0);
 await act("台灯亮度");await act("右前");await settle();
 const side=panel.getByLabel("观察位置左右"),rise=panel.getByLabel("观察位置高低");
 await side.press("Home");await rise.press("End");await settle();
 assert.equal(await side.inputValue(),"-42");assert.equal(await rise.inputValue(),"24");
 await act("回到正视");assert.equal(await side.inputValue(),"0");assert.equal(await rise.inputValue(),"0");
 await act("恢复默认灯光");await act("收起亮度");await settle();
 await act("手术刀");assert.equal(await btn("局部划开").getAttribute("aria-pressed"),"true");
 await panel.getByLabel("切缝开度").press("End");
 await panel.getByLabel("切缝深度").press("End");
 // A display-only pressure field must be discarded before restoring
 // the toolbar. Esc must not leave the first-person workspace or cut.
 await act("隐藏操作栏");assert.equal(await panel.getAttribute("data-clean"),"true");
 const clearRect=await canvas.boundingBox();
 const slide=y=>page.mouse.move(clearRect.x+clearRect.width*.5,clearRect.y+clearRect.height*y,{steps:4});
 // Looking around the hand with a tool active never starts a cut.
 await slide(.36);await page.keyboard.down("Shift");await page.mouse.down();
 await slide(.57);await page.mouse.up();await page.keyboard.up("Shift");await settle();
 assert.equal(await canvas.getAttribute("data-groove"),null);await count(1);
 await page.keyboard.press("h");await idle();await act("复位镜头");await settle();
 await act("隐藏操作栏");
 await slide(.36);await page.mouse.down();await slide(.50);await idle();
 assert.equal(await canvas.getAttribute("data-groove"),"pressure");
 await page.keyboard.press("Escape");await page.mouse.up();await settle();
 assert.equal(await panel.getAttribute("data-clean"),"false");assert.equal(await lab.getAttribute("data-wide"),"true");
 assert.equal(await canvas.getAttribute("data-groove"),null);assert.equal(await canvas.getAttribute("data-pressure"),null);
 await count(1);
 await line([.50,.36],[.50,.592],"scalpel");await count(1);
 assert.match(await panel.locator(".pe-bar").innerText(),/已局部划开/);
 await act("观察");await tap(.5,.476);
 assert.match(await panel.locator(".pe-bar").innerText(),/小肠/);
 await act("撤销");await settle();
 await act("手术刀");await act("局部取块");await tap(.50,.40);
 assert.match(await panel.locator(".pe-bar").innerText(),/腹壁/);
 await panel.getByLabel("取块大小").press("ArrowRight");
 await panel.getByLabel("取块深度").press("End");
 await act("取出");await settle();await count(2);await act("观察");
 await tap(.5,.40);assert.match(await panel.locator(".pe-bar").innerText(),/肝脏/);
 await shot("opening");
 // Review owns no tray data. It must leave the same opening, support
 // keyboard control and spin both pieces without drifting their labels.
 await act("切口开合");
 const opening=panel.getByLabel("切口开合度");
 assert.equal(await opening.inputValue(),"90");
 await opening.press("Home");await settle();
 assert.equal(await opening.inputValue(),"0");
 await opening.press("End");await settle();await shot("review");
 await line([.685,.46],[.74,.57]);await line([.44,.35],[.49,.49]);
 await act("退出回看");await settle();await count(2);
 await tap(.5,.4);assert.match(await panel.locator(".pe-bar").innerText(),/肝脏/);
 // A surface tug is a transient deformation of the contacted member.
 // Source vertices, labels, the selected part and the undo stack survive.
 await act("镊子");await act("提拉组织");
 const frame=await canvas.boundingBox();
 await page.mouse.move(frame.x+.5*frame.width,frame.y+.40*frame.height);
 await page.mouse.down();await page.mouse.move(frame.x+.58*frame.width,frame.y+.36*frame.height,{steps:3});
 await settle();assert.equal(await canvas.getAttribute("data-flex"),"pull");
 assert.match(await panel.locator(".pe-bar").innerText(),/提拉 肝脏/);
 await shot("lift");
 await page.mouse.up();await settle();
 assert.equal(await canvas.getAttribute("data-flex"),null);
 await act("观察");await tap(.5,.4);
 assert.match(await panel.locator(".pe-bar").innerText(),/肝脏/);
 assert.equal(await btn("同源等比").getAttribute("aria-pressed"),"true");
 await act("同源等比");assert.equal(await btn("同源等比").getAttribute("aria-pressed"),"false");
 await act("同源等比");await settle();
 await page.keyboard.press("Escape");await idle();
 assert.equal(await lab.getAttribute("data-wide"),"false");
 assert.equal(await view(),"hand");
 const key=panel.getByLabel("选择组合部位");
 assert.equal(await key.inputValue(),"frog-liver");
 await act("撤销");await count(1);await tap(.5,.40);
 assert.equal(await key.inputValue(),"frog-wall");
 await act("重做");await count(2);
 await key.selectOption("frog-kidneys");await idle();
 await act(/按轴切开/);await settle();await count(3);
 await btn("显示组合").waitFor();
 await act("实验存档");await panel.getByLabel("存档名称").fill("原位记录");await act("保存当前");
 await page.reload({waitUntil:"domcontentloaded",timeout:60000});await settle();await act("实验存档");await act("读取 原位记录");await settle();await count(3);
 await act("观察");await tap(.5,.40);assert.equal(await key.inputValue(),"frog-liver");
 const sets=full?{"fish":31,"frog":31,"bird":36,"bird-wing":8,"rat":25,"locust":40,"locust-wing":6,"worm":16,"worm-body":9,"worm-section":10,"right-hand":27,"left-hand":27}:{frog:31};
 for(const [id,total] of Object.entries(sets)){
  await enter("?bench="+id);
  const options=panel.getByLabel("选择组合部位");
  assert.equal(await options.locator("option").count(),total);
  await act("选中特写");await panel.locator(".pe-access").click();await settle();await count(2);
  if(["frog","fish","bird"].includes(id))await shot("inside-"+id);
  await act("重新组合同源部位");await count(1);
  assert.equal(await options.locator("option").count(),total);
  await options.selectOption({index:total-1});await idle();await act("分离部位");await count(2);
  await act("撤销");await count(1);
  if(id==="frog"){
   await options.selectOption("frog-spleen");await idle();
   await act("分离部位");await act(/按轴切开/);await settle();await count(3);
   const pair=btn(/对照切面/);
   assert.equal(await pair.getAttribute("aria-pressed"),"true");
   await act("全台");await act(/对照切面/);await settle();await shot("siblings");
   await act("撤销");await count(2);
   await act("重新组合同源部位");await count(1);
  }
 }
 const specimens=full?["pig-eye","heart","lung-r-upper","kidney-l","minor-l","psoas-l","scaphoid-r","talus-l","femur-l","humerus-l","fish-muscle","bird-breast","locust-muscle","frog-liver","worm-longitudinal","frog-spleen","frog-kidneys","fish-operculum","fish-liver","bird-radius","bird-pancreas","bird-liver","worm-gizzard","worm-gut-wall"]:["pig-eye","heart"];
 for(const id of specimens){
  await enter("?bench="+id);
  await act("选中特写");await act("手术刀");await act("局部取块");
  for(const [x,y] of [[.5,.5],[.47,.43],[.54,.54],[.44,.58],[.61,.4],[.49,.24],[.48,.65],[.32,.5],[.65,.52],[.52,.16],[.58,.73],[.41,.32],[.38,.61]]){
   await tap(x,y);
   if(await btn("取出").count())break;
  }
  await btn("取出").waitFor();
  if(id==="pig-eye"){
   await line([.38,.55],[.55,.52]);
   await shot("depth");
  }
  const start=Date.now();
  await act("取出");await settle();await count(2);
  const elapsed=Date.now()-start;
  if(["pig-eye","heart","kidney-l"].includes(id))await shot("sample-"+id);
  await act("1 号皿");await settle();
  assert.match(await panel.locator(".pe-bar").innerText(),/已放入/);
  await act("撤销");await act("观察");await act(/^C /);
  await act(/按轴切开/);await settle();await count(3);
  await act("撤销");await act("撤销");await count(1);await act("重做");await count(2);
  results.push({id,sampleMs:elapsed,recut:true});
 }
 assert.deepEqual(failures,[]);
 const report={graphics,screen:"1440x900, 390x844",full,assemblies:sets,sampling:results};
 await fs.writeFile(dir+"/"+graphics+"-bench.json",JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{await browser.close()}
