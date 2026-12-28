import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";
import fs from "node:fs/promises";
const port=Number(process.env.ATLAS_PORT||3078);
if(!Number.isSafeInteger(port)||port<1025)throw Error("Invalid local port");
const origin="http://127.0.0.1:"+port;
const dir="D:/Codex/Temp/atlas-e2e";
await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("atlas-visual");
try{
 const context=await browser.newContext();
 const page=await context.newPage();
 page.setDefaultTimeout(25000);
 page.on("pageerror",e=>console.error("PAGE",e.message));
 page.on("console",e=>{if(e.type()==="error")console.error("CONSOLE",e.text().slice(0,200))});
 page.on("response",r=>{if(r.status()>=400)console.error("HTTP",r.status(),r.url().slice(-90))});
 await page.addInitScript(()=>{if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{throw Error("Validation never uses a camera")};});
 const modes=process.argv.slice(2);
 const views=modes.length?modes:["overview","hand","mobile"];
 for(const key of views){
  const mobile=key==="mobile"||key==="phone-hand"||key==="phone-pen";
  const width=mobile?390:key==="small"?1130:key==="wide"?1920:1440,height=mobile?844:key==="small"?690:key==="wide"?1020:900;
  await page.setViewportSize({width,height});
  const path=key==="lab"?"/lab":key.endsWith("pen")?"/camera-color-pen":key==="overview"||key==="mobile"||key==="small"||key==="wide"?"/":"/?view="+(key==="phone-hand"?"hand":key);
  const t=Date.now();
  await page.goto(origin+path,{waitUntil:"domcontentloaded",timeout:45000});
  if(path.startsWith("/?")||path==="/"){
    await page.waitForSelector(".at-canvas canvas",{timeout:45000});
    await page.waitForFunction(()=>!document.querySelector(".at-loading"),undefined,{timeout:60000});
    await page.waitForTimeout(560);
    console.log(key,Date.now()-t,await page.locator(".at-failure").allTextContents(),
      await page.locator(".at-annotations button:visible").allTextContents());
  }else{await page.waitForTimeout(1600)}
  await page.screenshot({path:dir+"/"+key+".png",timeout:40000});
 }
}finally{await browser.close()}
