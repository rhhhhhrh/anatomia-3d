import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const outputDirectory = process.env.ANATOMIA_ATLAS_BUILD === "2" ? ".next-atlas-release" : process.env.ANATOMIA_ATLAS_BUILD === "1" ? ".next-atlas" : process.env.ANATOMIA_COLOR_PEN_BUILD === "1" ? ".next-color-pen" : ".next";
const SOURCE_ROOTS = ["app", "package.json", "package-lock.json", "next.config.ts", "tsconfig.json"];
const ASSET_ROOTS = ["public/assets"];
const RUNTIME_ASSET_EXTENSIONS = new Set([".glb", ".gltf", ".png", ".jpg", ".jpeg", ".webp", ".ktx2", ".json", ".task", ".wasm", ".js", ".mjs"]);

async function filesUnder(root, relative) {
  const absolute = path.join(root, relative);
  const stat = await fs.stat(absolute);
  if (stat.isFile()) return [relative.replaceAll("\\", "/")];
  const entries = await fs.readdir(absolute, { withFileTypes: true });
  const nested = await Promise.all(entries.filter((entry) => !entry.name.startsWith(".")).map((entry) => filesUnder(root, path.join(relative, entry.name))));
  return nested.flat();
}

/** Stable digest of runtime source inputs; generated output and reports are excluded. */
export async function computeSourceHash(root = process.cwd()) {
  const files = (await Promise.all(SOURCE_ROOTS.map(async (entry) => {
    try { return await filesUnder(root, entry); } catch { return []; }
  }))).flat().sort();
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(file); hash.update("\0"); hash.update(await fs.readFile(path.join(root, file))); hash.update("\0");
  }
  return hash.digest("hex");
}

/** Stable digest of every runtime model, texture and manifest input. */
export async function computeAssetsHash(root = process.cwd()) {
  const files = (await Promise.all(ASSET_ROOTS.map(async (entry) => {
    try { return await filesUnder(root, entry); } catch { return []; }
  }))).flat().filter((file) => RUNTIME_ASSET_EXTENSIONS.has(path.extname(file).toLowerCase())).sort();
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(file); hash.update("\0"); hash.update(await fs.readFile(path.join(root, file))); hash.update("\0");
  }
  return hash.digest("hex");
}

export async function readBuildId(root = process.cwd()) {
  return (await fs.readFile(path.join(root, outputDirectory, "BUILD_ID"), "utf8")).trim();
}

export async function buildIdentity(root = process.cwd()) {
  const buildId=await readBuildId(root),sourceHash=(await fs.readFile(path.join(root,outputDirectory,"ANATOMIA_SOURCE_HASH"),"utf8")).trim(),assetsHash=(await fs.readFile(path.join(root,outputDirectory,"ANATOMIA_ASSETS_HASH"),"utf8")).trim(),currentSourceHash=await computeSourceHash(root),currentAssetsHash=await computeAssetsHash(root);
  if(sourceHash!==currentSourceHash)throw new Error(`Production build is stale: built ${sourceHash}, current ${currentSourceHash}`);
  if(assetsHash!==currentAssetsHash)throw new Error(`Production assets are stale: built ${assetsHash}, current ${currentAssetsHash}`);
  return {buildId,sourceHash,assetsHash};
}

export async function writeBuildSourceHash(root=process.cwd()){
  const sourceHash=await computeSourceHash(root);
  const assetsHash=await computeAssetsHash(root);
  await fs.writeFile(path.join(root,outputDirectory,"ANATOMIA_SOURCE_HASH"),`${sourceHash}\n`);
  await fs.writeFile(path.join(root,outputDirectory,"ANATOMIA_ASSETS_HASH"),`${assetsHash}\n`);
  console.log(`ANATOMIA_ASSETS_HASH=${assetsHash}`);
  return sourceHash;
}
