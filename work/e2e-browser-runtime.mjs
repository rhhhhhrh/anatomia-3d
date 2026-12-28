import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

export const chromeExecutablePath = process.env.ANATOMIA_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const e2eTempRoot = process.env.ANATOMIA_E2E_TEMP_ROOT ?? "D:/Codex/Temp/Anatomia-E2E";

/** Launch Chrome with every writable browser temp/cache/download location on D:. */
export async function launchE2EBrowser(label,graphics=process.env.ANATOMIA_E2E_GRAPHICS??"swiftshader") {
  const options=graphics==="no-webgl"?["--disable-webgl","--disable-webgl2"]:
    graphics==="ordinary"?[]:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--enable-webgl","--ignore-gpu-blocklist"];
  const runRoot = path.join(e2eTempRoot, `${label}-${process.pid}`), userDataDir = path.join(runRoot, "user-data"), cacheDir = path.join(runRoot, "cache"), downloadsPath = path.join(runRoot, "downloads"), tempDir = path.join(runRoot, "temp");
  await Promise.all([userDataDir, cacheDir, downloadsPath, tempDir].map((dir) => fs.mkdir(dir, { recursive: true })));
  const persistentContext=await chromium.launchPersistentContext(userDataDir,{headless:true,executablePath:chromeExecutablePath,downloadsPath,viewport:{width:1920,height:1080},deviceScaleFactor:1,env:{...process.env,TEMP:tempDir,TMP:tempDir},args:[`--disk-cache-dir=${cacheDir}`,...options,"--disable-dev-shm-usage"]});
  process.once("beforeExit",async(code)=>{if(code!==0)return;const resolvedRoot=path.resolve(e2eTempRoot),resolvedRun=path.resolve(runRoot);if(resolvedRun.startsWith(`${resolvedRoot}${path.sep}`))await fs.rm(resolvedRun,{recursive:true,force:true});});
  let contextClaimed=false;
  const browser={
    async newContext(){if(contextClaimed)throw new Error("Persistent E2E context already claimed");contextClaimed=true;return persistentContext;},
    async close(){await persistentContext.close();},
  };
  return { browser, runtimePaths: { runRoot, userDataDir, cacheDir, downloadsPath, tempDir, chromeExecutablePath } };
}

export async function waitForBuildIdentity(page) {
  await page.waitForFunction(() => { const data=document.querySelector("canvas[data-anatomia-canvas]")?.dataset;return Boolean(data?.buildId&&data?.sourceHash?.length===64&&data?.assetsHash?.length===64); });
  return page.locator("canvas[data-anatomia-canvas]").evaluate((canvas) => ({buildId:canvas.dataset.buildId,sourceHash:canvas.dataset.sourceHash,assetsHash:canvas.dataset.assetsHash}));
}
