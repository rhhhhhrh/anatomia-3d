import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const port=Number(process.env.ATLAS_PORT||3078);
if(!Number.isSafeInteger(port)||port<1025||port>65535)throw Error("Invalid port");
const base="http://127.0.0.1:"+port;
const dir=process.env.ANATOMIA_SCREEN_DIR||"D:/Codex/Temp/atlas-e2e";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("animal-study");
let page;
const errors=[];
try{
 const ctx=await browser.newContext();
 page=await ctx.newPage();
 page.setDefaultTimeout(45000);
 page.on("pageerror",error=>errors.push(error.message));
 page.on("requestfailed",r=>console.log("Request incomplete",r.url().split("/").at(-1),r.failure()?.errorText));
 page.on("requestfinished",async r=>{if(r.url().includes(".glb"))console.log("GLB ready",r.url().split("/").at(-1),Math.round(r.timing().responseEnd),"ms")});
 page.on("response",response=>{if(response.status()>=400)errors.push(response.status()+" "+response.url().slice(-90))});
 await page.addInitScript(()=>{
   window.hardwareRequests=0;
   const blocked=()=>{window.hardwareRequests++;throw Error("No physical device during atlas tests")};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=blocked;
   Object.defineProperty(navigator,"serial",{value:{requestPort:blocked},configurable:true});
 });
 const btn=(name,scope=page)=>scope.getByRole("button",{name,exact:true}).first();
 const click=(name,scope)=>btn(name,scope).click();
 const top=page.locator(".at-body .at-stage");
 const modal=page.getByRole("dialog",{name:"动物图鉴"});
 const ss=async name=>{
   await page.evaluate(async()=>{await Promise.all([...document.images].filter(i=>i.clientWidth>0).map(i=>i.decode()))});
   await page.screenshot({path:dir+"/"+name+".png",timeout:50000});
 };
 const mainReady=async()=>{
   await top.locator("canvas").waitFor({timeout:70000});
   await top.locator(".at-loading").waitFor({state:"detached",timeout:70000});
   await top.locator("circle.picked").first().waitFor({state:"attached"});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
   assert.equal(await top.locator(".at-failure").count(),0);
 };
 const pairReady=async()=>{
   await modal.locator(".at-compare-stage canvas").nth(1).waitFor({timeout:55000});
   await modal.locator(".at-loading").first().waitFor({state:"detached",timeout:65000});
   assert.equal(await modal.locator(".at-failure").count(),0);
   assert.equal(await modal.locator("canvas").count(),2);
 };
 const bounds=async()=>{
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   assert.deepEqual(await page.locator(".at-header,.at-animal-tabs,.at-specimens,.at-compare-pair,.at-mobile-nav,.at-course-filter,.at-specimen-shortcuts").evaluateAll(nodes=>nodes.filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>n.className)),[]);
 };
 await page.setViewportSize({width:1440,height:900});
 let fishRequests=0;
 page.on("request",r=>{if(r.url().includes("/models/fish.glb?"))fishRequests++});
 await ctx.route("**/models/fish.glb?*",route=>route.fulfill({status:200,contentType:"model/gltf-binary",body:"broken model"}),{times:1});
 await page.goto(base+"/?view=fish-overview",{waitUntil:"domcontentloaded",timeout:60000});
 await top.locator(".at-failure").waitFor({timeout:60000});
 await click("重新载入",top);
 await mainReady();
 assert.equal(fishRequests,2);
 console.log("PASS corrupt model rejected, fresh retry succeeded");
 await click("侧面",top);await click("腹侧",top);await btn("腹侧",top).waitFor();
 await click("剖面观察");await click("纵切面");await click("关闭剖面",page.locator(".at-slice"));
 await click("动物图鉴");await modal.locator(".at-specimen").last().waitFor();
 await ss("animals");await bounds();
 const cards=await modal.locator(".at-specimen-main").evaluateAll(els=>els.map(el=>el.getAttribute("aria-label")));
 assert.deepEqual(cards,["鲤鱼","青蛙","家鸽","大鼠","蝗虫","蚯蚓"].map(s=>"查看"+s+"模型"));
 const topics=await modal.locator(".at-animal-tabs button").allInnerTexts();
 assert.equal(topics.length,10);
 for(const topic of topics.slice(1)){
   await click(topic,modal);await pairReady();
   assert.ok(await modal.locator(".at-compare-stage canvas").evaluateAll(nodes=>{
     const seen=window.comparisonCanvases??=nodes;
     return nodes.length===2&&nodes.every((el,i)=>el===seen[i]);
   }),"A topic change should reuse the two model canvases");
   const first=modal.locator(".at-compare-panel").first(),second=modal.locator(".at-compare-panel").nth(1);
   const soloPick=await second.locator(".at-compare-pick span").textContent();
   await click("单独查看",first);await click("恢复组合",first);
   assert.equal(await second.locator(".at-compare-pick span").textContent(),soloPick);
   await click("隐藏标注",modal);
   assert.equal(await modal.locator(".at-label:visible").count(),0);
   await click("显示标注",modal);await pairReady();
   await bounds();
   console.log("PASS pair",topic,await modal.locator(".at-compare-pick span").allInnerTexts());
   if(topic==="呼吸"){
     assert.equal(fishRequests,2,"comparison reuses the verified geometry buffer");
     await ss("compare");
   }
   if(topic==="前肢")await ss("compare-forelimb");
   if(topic==="心腔"){
     await ss("compare-chambers");
     const select=second.getByRole("combobox",{name:"人体结构"});
     await select.selectOption("atrium-l");
     assert.equal(await second.locator(".at-compare-pick span").textContent(),"左心房");
     await click("单独查看",second);await pairReady();
     await select.selectOption("ventricle-r");await pairReady();
     assert.equal(await second.locator(".at-compare-pick span").textContent(),"右心室");
     await click("人体复位",second);await pairReady();
     assert.equal(await second.locator(".at-compare-pick span").textContent(),"左心室");
   }
   if(topic==="胸廓")await ss("compare-thorax");
   if(topic==="飞行")await ss("compare-flight");
   if(topic==="研磨")await ss("compare-grinding");
 }
 await click("进入图谱",modal.locator(".at-compare-panel").first());
 await modal.waitFor({state:"detached"});await mainReady();
 for(const item of cards){
   await click("动物图鉴");await click(item,modal);await mainReady();
   const species=await page.locator(".at-crumb span").textContent();
   const list=page.locator(".at-layer-list .at-layer");
   const count=await list.count();
   const stages=[];
   for(let j=0;j<count;j++){
     await list.nth(j).locator("button").first().click();
     await mainReady();
     const label=(await page.locator(".at-part-title h2").innerText()).trim();
     assert.ok(label.length);
     const title=await top.locator(".at-crumb b").textContent();
     assert.ok(title.length);
     stages.push(title);
   }
   assert.equal(new Set(stages).size,count);
   console.log("PASS animal views",species,stages.join(" / "));
   if(count>1){
     await click("学习课程");
     const lessons=page.locator(".at-course");
     assert.ok(await lessons.count()>0);
     await lessons.first().click();
     const panel=page.locator(".at-lesson");
     await panel.locator(".at-steps button").last().click();await mainReady();
     assert.ok((await panel.locator(".at-ref").getAttribute("href")).startsWith("https://"));
     await panel.locator(".at-study-solo").click();await mainReady();
     await click("恢复课程视图",panel);await mainReady();
     await click("退出课程");
   }
 }
 await page.setViewportSize({width:390,height:844});
 const beforeLearning=await top.locator(".at-stage-status span").first().textContent();
 const beforeTitle=await top.locator(".at-crumb b").textContent();
 await click("动物图鉴");
 await ss("phone-animals");await bounds();
 for(const width of [320,360,375,650,768,905,1061]){await page.setViewportSize({width,height:800});await bounds()}
 await page.setViewportSize({width:390,height:844});
 await click("蚯蚓课程",modal);
 await btn("蚯蚓",page.locator(".at-course-filter")).waitFor();
 assert.equal(await btn("蚯蚓",page.locator(".at-course-filter")).getAttribute("aria-pressed"),"true");
 assert.equal(await page.locator(".at-course").count(),3);
 await bounds();await ss("phone-courses");
 await page.locator(".at-course").last().click();await mainReady();
 const task=page.locator(".at-lesson");
 const shownParts=()=>top.locator(".at-stage-status span").first().textContent();
 const initialCount=await shownParts();
 assert.ok(parseInt(initialCount)>1);
 await task.locator(".at-study-solo").click();await mainReady();
 assert.equal(parseInt(await shownParts()),1);
 await click("学习任务",top);
 await task.getByRole("button",{name:/变细并伸长/}).click();
 await click("返回课程",task);
 assert.equal(await btn("蚯蚓",page.locator(".at-course-filter")).getAttribute("aria-pressed"),"true");
 assert.equal(await page.locator(".at-course").count(),3);
 await click("关闭",page.getByRole("dialog",{name:"学习课程"}));
 await mainReady();
 assert.equal(await shownParts(),beforeLearning);
 assert.equal(await top.locator(".at-crumb b").textContent(),beforeTitle);
 console.log("PASS filtered lesson completion preserves the filter and restores the original atlas");
 await click("动物图鉴");
 await modal.getByRole("combobox",{name:"蚯蚓视图"}).selectOption("worm-cross");
 await mainReady();
 assert.equal(await top.locator(".at-crumb b").innerText(),"体壁与肠的横切面");
 await btn("头端",top).waitFor();
 await ss("phone-worm");
 await click("动物图鉴");
 await click("呼吸",modal);await pairReady();await ss("phone-compare");await bounds();
 assert.equal(new URL(page.url()).searchParams.get("compare"),"respiration");
 await click("进入图谱",modal.locator(".at-compare-panel").nth(1));
 await mainReady();assert.equal(await top.locator(".at-crumb b").innerText(),"心脏与肺");
 for(const width of [320,375,760,768,905,1061,1240]){
  await page.setViewportSize({width,height:800});await bounds();
 }
 assert.equal(await page.evaluate(()=>window.hardwareRequests),0);assert.deepEqual(errors,[]);
 const requests=[];
 page.on("request",r=>{if(r.url().includes(".glb?"))requests.push(r.url())});
 await page.goto(base+"/?animals=1",{waitUntil:"domcontentloaded",timeout:60000});
 await modal.locator(".at-specimen").last().waitFor();
 await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
 assert.equal(requests.length,0,"gallery landing does not load a hidden human model");
 await click("飞行",modal);await pairReady();
 assert.ok(requests.every(r=>r.includes("locust")||r.includes("bird")));
 await click("进入图谱",modal.locator(".at-compare-panel").last());await mainReady();
 assert.equal(await top.locator(".at-crumb b").innerText(),"胸部与两对翅");
 assert.equal(new URL(page.url()).searchParams.get("view"),"locust-flight");
 assert.ok(!new URL(page.url()).searchParams.has("compare"));
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+"/?compare=chambers",{waitUntil:"domcontentloaded"});
 await pairReady();
 await click("进入图谱",modal.locator(".at-compare-panel").last());
 for(const reload of [false,true]){
   if(reload)await page.reload({waitUntil:"domcontentloaded"});
   await mainReady();
   const params=new URL(page.url()).searchParams;
   assert.deepEqual(["view","topic","part"].map(k=>params.get(k)),["heart","chambers","ventricle-l"]);
   assert.equal((await page.locator(".at-part-title h2").innerText()).trim(),"左心室");
   assert.equal(parseInt(await shownParts()),4);
 }
 console.log("PASS both heart comparison and direct entry preserve chamber visibility");
 await page.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   window.blockRenderer=true;
   HTMLCanvasElement.prototype.getContext=function(type,...args){
     if(window.blockRenderer&&(type.startsWith("webgl")||type==="2d"))return null;
     return original.call(this,type,...args);
   };
 });
 await page.goto(base+"/?compare=respiration",{waitUntil:"domcontentloaded"});
 await modal.locator(".at-failure").nth(1).waitFor();
 await click("游泳",modal);
 await modal.locator(".at-failure").nth(1).waitFor();
 await page.evaluate(()=>window.blockRenderer=false);
 for(const panel of await modal.locator(".at-compare-panel").all())await click("重试",panel);
 await pairReady();
 console.log("PASS all drawing contexts unavailable, init error survived topic change and recovered on both sides");
 assert.equal(await page.evaluate(()=>window.hardwareRequests),0);assert.deepEqual(errors,[]);
 console.log("PASS desktop + mobile, course/isolating, no camera or board requests");
}catch(err){
 console.error(err.stack?.slice(0,840),errors.slice(0,5));
 if(page)try{await page.screenshot({path:dir+"/animal-failure.png",timeout:12000})}catch{}
 process.exitCode=1;
}finally{await browser.close()}
