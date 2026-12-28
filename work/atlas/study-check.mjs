import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {launchE2EBrowser} from "../e2e-browser-runtime.mjs";

const port=Number(process.env.ATLAS_PORT||3078);
if(!Number.isInteger(port)||port<1025||port>65535)throw Error("Invalid local port");
const origin="http://127.0.0.1:"+port;
const dir="D:/Codex/Temp/atlas-e2e";
const poses={"原姿":[0,0,0,0,0],"捏合":[78,65,12,10,8],"握拳":[100,100,100,100,100]};
const errors=[],requests=[];

async function protect(context){
  await context.clearPermissions();
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.exposeBinding("studyBlocked",(_,name)=>requests.push(name));
  // Apply before either page and again in the tool preview iframe. No device or stream is provided.
  await context.addInitScript(()=>{
    const deny=name=>async()=>{await window.studyBlocked(name);throw new DOMException("Disabled in study test","NotAllowedError")};
    const empty=async()=>[];
    const devices={
      mediaDevices:{getUserMedia:deny("camera"),getDisplayMedia:deny("display"),enumerateDevices:empty},
      serial:{requestPort:deny("serial"),getPorts:empty},
      bluetooth:{requestDevice:deny("bluetooth"),getDevices:empty},
      hid:{requestDevice:deny("hid"),getDevices:empty},
      usb:{requestDevice:deny("usb"),getDevices:empty},
      getUserMedia:deny("camera"),webkitGetUserMedia:deny("camera")
    };
    for(const [key,value] of Object.entries(devices))Object.defineProperty(navigator,key,{value});
  });
}

async function layout(page,selector){
  const layout=await page.evaluate(selector=>{
    const outside=[...document.querySelectorAll(selector)].filter(el=>{
      const r=el.getBoundingClientRect();
      return !r.width||!r.height||r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1||
        !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    return {overflow:document.documentElement.scrollWidth>innerWidth+1,obstructed:outside.map(el=>el.ariaLabel||el.textContent||el.className)};
  },selector);
  assert.deepEqual(layout,{overflow:false,obstructed:[]});
}

// Scene draws each label with a matching SVG anchor from the mesh's world transform.
// Hidden anchors retain old coordinates, so only compare pairs visible in both poses.
async function points(page){
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  });
  return page.locator(".at-annotations").evaluate(root=>{
    const dots=root.querySelectorAll("circle");
    return Object.fromEntries([...root.querySelectorAll("button")].flatMap((b,i)=>{
      const dot=dots[i];
      if(b.hidden||dot.style.display==="none"||!dot.hasAttribute("cx"))return [];
      return [[b.title,[Number(dot.getAttribute("cx")),Number(dot.getAttribute("cy"))]]];
    }));
  });
}
function displacement(a,b,pattern){
  const names=Object.keys(a).filter(name=>pattern.test(name)&&b[name]);
  assert.ok(names.length,"Missing common anchors for "+pattern+" in "+JSON.stringify([a,b]));
  return Math.max(...names.map(n=>Math.hypot(a[n][0]-b[n][0],a[n][1]-b[n][1])));
}
async function hand(page,mobile){
  const start=mobile?"左":"右",other=mobile?"右":"左";
  const panel=page.locator(".at-fingers");
  const button=name=>panel.getByRole("button",{name,exact:true});
  const values=async expected=>{
    assert.deepEqual(await panel.locator("input").evaluateAll(list=>list.map(el=>el.valueAsNumber)),expected);
    assert.deepEqual(await panel.locator("output").allTextContents(),expected.map(n=>n+"%"));
  };
  const side=async name=>{
    await page.waitForFunction(()=>!document.querySelector(".at-loading"),undefined,{timeout:65000});
    assert.equal(await page.locator(".at-failure").count(),0);
    await page.waitForSelector(".at-annotations button[title^='"+name+"']:visible",{timeout:65000});
    assert.equal(await button(name+"手").getAttribute("aria-pressed"),"true");
    assert.match(await page.locator(".at-stage-status").innerText(),/27\s*个结构/);
    await page.waitForTimeout(480);
    const anchors=await points(page);
    assert.ok(Object.keys(anchors).length>=2&&Object.keys(anchors).every(n=>n.startsWith(name)));
    return anchors;
  };
  const pose=async name=>{
    await button(name).click();
    await values(poses[name]);
    assert.equal(await button(name).getAttribute("aria-pressed"),"true");
    await page.waitForTimeout(400); // Allow the 330 ms joint animation to finish.
    return points(page);
  };
  await page.goto(origin+"/?view="+(mobile?"hand-left":"hand"),{waitUntil:"domcontentloaded"});
  await page.waitForSelector(".at-canvas canvas",{timeout:55000});
  await page.waitForSelector(".at-annotations button:visible",{timeout:65000});
  await page.locator(".at-gesture-open").click();
  await side(start);
  await page.locator(".at-annotations button[title*='示指']:visible").first().click();
  await page.locator(".at-annotations button.picked[title*='示指']").waitFor();
  const rest=await points(page);
  await values(poses["原姿"]);
  await layout(page,".at-gesture-open,.at-fingers input,.at-bend-tabs button");
  const canvas=await page.locator(".at-canvas canvas").boundingBox();
  const controls=await panel.boundingBox();
  assert.ok(canvas.height>230&&canvas.width>270);
  assert.ok(mobile?canvas.y+canvas.height<=controls.y+1:canvas.x+canvas.width<=controls.x+1);
  await panel.getByRole("slider",{name:"食指弯曲"}).press("End");
  await values([0,100,0,0,0]);
  const single=await points(page);
  const selected=await page.locator(".at-annotations button.picked:visible").getAttribute("title");
  assert.match(selected,/示指/);
  const index=displacement(rest,single,/示指/);
  assert.ok(index>12,"Index anchor needs to follow its slider");
  assert.ok(displacement(rest,single,/中指|手舟骨|掌骨/)<2,"Unchanged bones must stay still");
  const reset=await pose("原姿");
  assert.ok(displacement(rest,reset,/指骨/)<2);
  const fist=await pose("握拳");
  const curl=displacement(rest,fist,/中指|示指|小指/);
  assert.ok(curl>20);
  const pinch=await pose("捏合");
  const bend=displacement(rest,pinch,/示指|拇指/);
  assert.ok(bend>10);
  await page.screenshot({path:dir+"/"+(mobile?"phone-":"")+"pinch.png"});
  await button(other+"手").click();
  const swapped=await side(other);
  await values(poses["捏合"]);
  const straight=await pose("原姿");
  const mirror=displacement(straight,swapped,/示指|拇指/);
  assert.ok(mirror>10);
  await button(start+"手").click();
  assert.ok(displacement(rest,await side(start),/指骨/)<2);
  await values(poses["原姿"]);
  assert.deepEqual(requests,[]);
  console.log("Hand",page.viewportSize(),start+"→"+other+"→"+start,"anchor movement in px",{index,curl,bend,mirror});
}

async function pen(page){
  await page.locator(".at-pen[href='/camera-color-pen']").click();
  await page.waitForURL(origin+"/camera-color-pen",{waitUntil:"domcontentloaded"});
  const frame="iframe[title='红笔跟随预览']";
  const bridge=page.frameLocator(frame).locator("canvas[data-bridge-receiver-id]");
  await bridge.waitFor({timeout:60000});
  const color=page.getByLabel("笔的颜色",{exact:true});
  assert.equal(await color.inputValue(),"0");
  for(const hue of ["240","0"]){
    await color.selectOption(hue);
    await page.locator(".pen-tip p").filter({hasText:hue==="0"?"一小段红色":"刀具跟随笔身"}).waitFor();
  }
  await layout(page,".pen-back,.pen-start,.pen-confirm,.pen-stop");
  assert.equal(await page.locator(".pen-back").getAttribute("href"),"/");
  assert.ok(await page.locator("[data-color-pen][data-phase=idle][data-authorized=false]").isVisible());
  assert.equal(await page.locator("#pen-status h3").innerText(),"摄像头未开启");
  assert.equal(await page.locator("[data-actual-pen-hue]").getAttribute("data-actual-pen-hue"),"unconfirmed");
  assert.ok(await page.locator(".pen-start").isEnabled());
  assert.ok(await page.locator(".pen-confirm").isDisabled());
  assert.ok(await page.locator(".pen-stop").isDisabled());
  assert.equal(await page.locator("[data-pen-box]").count(),0);
  assert.ok(await page.locator("video").evaluate(v=>v.srcObject===null&&!v.videoWidth&&!v.getClientRects().length));
  assert.equal(await page.locator(frame).getAttribute("allow"),"camera 'none'; microphone 'none'");
  assert.equal(await bridge.getAttribute("data-bridge-no-cut"),"true");
  assert.equal(await bridge.getAttribute("data-bridge-authorized"),"false");
  assert.deepEqual(requests,[]);
  console.log("Pen",page.viewportSize(),"idle, no camera, no hardware, no cut");
}

await fs.mkdir(dir,{recursive:true});
const {browser}=await launchE2EBrowser("atlas-study");
try{
  const context=await browser.newContext();
  await protect(context);
  for(const mobile of [false,true]){
    const page=await context.newPage();
    page.setDefaultTimeout(35000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url().slice(-90))});
    await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:900});
    await hand(page,mobile);
    await pen(page);
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  console.log("Study checks passed");
}catch(error){
  if(errors.length||requests.length)console.error({errors,requests});
  throw error;
}finally{
  await browser.close();
}
