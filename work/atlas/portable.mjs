// Build a companion to the local server that opens with an ordinary double
// click. No server, extensions, network, or file-access flags required.
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import {gzipSync} from "node:zlib";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {portableNotes} from "./portable-notes.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const source=path.join(root,"public/assets/atlas/study");
const folder=path.resolve(process.argv[2]??(process.platform==="win32"?"D:/Codex/Projects/ANATOMIA-Offline":"./anatomia-offline"));
const page=path.join(folder,"打开3D解剖.html");
const sha=data=>createHash("sha256").update(data).digest("hex");
const digest=data=>sha(data).slice(0,16);
const read=async file=>fs.readFile(file).catch(e=>{if(e.code!=="ENOENT")throw e});
const existing=await read(page);
if(existing){
 const [header,...lines]=existing.toString().split("\n");
 assert.equal(header,"<!doctype html><!--ANATOMIA "+sha(lines.join("\n"))+"-->","Refusing to replace an edited or unrelated HTML file");
}
async function save(file,bytes){
 if(!Buffer.isBuffer(bytes))bytes=Buffer.from(bytes);
 const target=path.join(folder,"ANATOMIA",file);
 await fs.mkdir(path.dirname(target),{recursive:true});
 const current=await read(target);
 if(current){
  assert.ok(current.equals(bytes),"Different existing resource: "+file);
  return;
 }
 // A short write must not strand a truncated immutable asset under its
 // final name. Stage beside the destination and never replace user files.
 const temp=target+"."+process.pid+"."+Date.now()+".tmp";
 const handle=await fs.open(temp,"wx");
 try{
  try{await handle.writeFile(bytes)}finally{await handle.close()}
  try{await fs.link(temp,target)}
  catch(e){
   // FAT and some removable volumes cannot create hard links.
   if(!["EPERM","ENOTSUP","EOPNOTSUPP","ENOSYS","EXDEV","EINVAL"].includes(e.code))throw e;
   await fs.copyFile(temp,target,fs.constants.COPYFILE_EXCL);
  }
 }finally{await fs.unlink(temp)}
}
const catalog=JSON.parse(await fs.readFile(path.join(source,"index.json"),"utf8"));
const pictures=path.join(source,"images");
const files=(await fs.readdir(pictures,{recursive:true})).filter(n=>n.endsWith(".webp")).map(n=>n.split(path.sep).join("/")).sort();
assert.ok(files.length&&catalog.parts.length&&Object.keys(catalog.packages).length);
const available=new Set(files);
for(const part of catalog.parts){
 assert.ok(available.has("parts/"+part.id+".webp"),"Missing part thumbnail: "+part.id);
 assert.ok(Object.hasOwn(catalog.packages,part.file),"Missing model package: "+part.file);
}
const sources=await fs.readFile(path.join(source,"sources.json"));
const picturesHash=createHash("sha256").update(sources);
const images=[];
for(const name of files){
 const bytes=await fs.readFile(path.join(pictures,name));
 images.push([name,bytes]);picturesHash.update(name).update(bytes);
}
const gallery="gallery-"+picturesHash.digest("hex").slice(0,16);
const notes=await portableNotes(root,gallery);
const guide="guide-"+digest(notes)+".txt";
// The optical material and reference views load independently. The
// archive includes their lossless bytes but never fetches a remote JPEG.
const optics={};
const records=await fs.readFile(path.join(root,"app/atlas/porcine/carpRecords.ts"),"utf8");
for(const name of ["flank","flank-mounted","detail","broadside","reverse","held-out"]){
 const file="carp-"+name+".webp";
 const data=await fs.readFile(path.join(source,"optics",file));
 assert.ok(records.includes(sha(data)),"Mismatched survey file "+file);
 const hash=digest(data);
 const encoded=gzipSync(data,{level:1}).toString("base64");
 await save("optics/"+hash+".js",'document.currentScript.atlasPayload="'+encoded+'";\n');
 optics[file]=hash;
}
const adapter=path.join(root,"work/atlas/offline-resources.mjs");
const settings={absWorkingDir:root,bundle:true,format:"iife",platform:"browser",target:"es2022",jsx:"automatic",charset:"utf8",
 define:{"process.env.NODE_ENV":'"production"'},minify:true,legalComments:"inline",write:false,logLevel:"warning"};

// Resolve the exact same three background jobs as the server edition.
// Blob addresses are created lazily and reused until the document closes.
const workers={};
for(const key of ["sectionWorker","surfaceWorker","softwareWorker"]){
 const job=await build({...settings,entryPoints:["app/atlas/"+key+".ts"]});
 workers[key]=job.outputFiles[0].text;
}
const used=new Set();
const plugin={name:"file-edition",setup(b){
 b.onResolve({filter:/^anatomia:/},a=>({path:a.path,namespace:"anatomia"}));
 b.onLoad({filter:/^anatomia:catalog$/,namespace:"anatomia"},()=>({contents:
  "export const optics="+JSON.stringify(optics)+";export const root="+JSON.stringify("./ANATOMIA/"+gallery)+";export const index="+JSON.stringify(catalog)+";export const pictures="+JSON.stringify(files)+";export const guide="+JSON.stringify(guide)}));
 b.onLoad({filter:/^anatomia:jobs$/,namespace:"anatomia"},()=>({contents:
  "const sources="+JSON.stringify(workers)+";const urls=new Map();"+
  "export function job(key){if(!urls.has(key))urls.set(key,URL.createObjectURL(new Blob([sources[key]],{type:'text/javascript'})));return urls.get(key)}"}));
 b.onResolve({filter:/^next\/dynamic$/},()=>({path:"dynamic",namespace:"anatomia"}));
 b.onLoad({filter:/^dynamic$/,namespace:"anatomia"},()=>({resolveDir:root,contents:
  "import {lazy,Suspense,createElement as h} from 'react';export default function dynamic(load,{loading:Waiting}){const Child=lazy(load);return props=>h(Suspense,{fallback:h(Waiting)},h(Child,props))}"}));
 b.onResolve({filter:/^\.{1,2}\/resources$/},a=>path.resolve(a.resolveDir,a.path)===path.join(root,"app/atlas/resources")?{path:adapter}:undefined);
 b.onLoad({filter:/[\\/]atlas[\\/].+\.ts$/},async a=>{
  const body=await fs.readFile(a.path,"utf8");
  if(!body.includes("import.meta.url"))return;
  const js=body.replace(/new URL\(\s*"\.\/(\w+Worker)\.ts"\s*,\s*import\.meta\.url\s*\)/g,(_,key)=>{
   assert.ok(Object.hasOwn(workers,key),"Unbundled worker: "+key);
   used.add(key);return "jobUrl("+JSON.stringify(key)+")";
  });
  assert.ok(!js.includes("import.meta.url"),"Unknown dependency: "+a.path);
  return {loader:"ts",contents:"import {job as jobUrl} from 'anatomia:jobs';\n"+js};
 });
}};
const site=await build({...settings,plugins:[plugin],outfile:"atlas.js",stdin:{loader:"tsx",resolveDir:root,contents:
 "import 'tailwindcss/preflight.css';import {createRoot} from 'react-dom/client';"+
 "import Page from './app/page';createRoot(document.getElementById('atlas')).render(<Page/>);"}});
assert.equal(used.size,Object.keys(workers).length);
const app=site.outputFiles.find(o=>o.path.endsWith(".js")).contents;
const css=site.outputFiles.find(o=>o.path.endsWith(".css")).contents;
const jsName=digest(app)+".js",cssName=digest(css)+".css";
await save(jsName,app);await save(cssName,css);await save(guide,notes);
await save(gallery+"/sources.json",sources);
for(const [name,bytes] of images)await save(gallery+"/images/"+name,bytes);
let total=0;
for(const [name,info] of Object.entries(catalog.packages)){
 assert.match(name,/^[\w-]+$/);
 const model=await fs.readFile(path.join(source,"models",name+".glb"));
 assert.equal(model.length,info.size);assert.equal(digest(model),info.hash);
 const encoded=gzipSync(model,{level:4}).toString("base64");
 await save("models/"+info.hash+".js",'document.currentScript.atlasPayload="'+encoded+'";\n');
 total+=model.length;
}
const html=[
 '<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
 '<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="connect-src data: blob:; worker-src blob:; img-src file: data: blob:; object-src \'none\'; base-uri \'none\'">',
 '<title>ANATOMIA · 3D 解剖图谱 · 离线版</title>',
 '<link rel="stylesheet" href="./ANATOMIA/'+cssName+'">',
 '<style>body{margin:0;background:#0c121b;color:#e8f0f7;font-family:system-ui,"Microsoft YaHei",sans-serif}.start{padding:6vh 6vw;line-height:1.8}</style>',
 '<script defer src="./ANATOMIA/'+jsName+'"></script></head>',
 '<body><div id="atlas"><div class="start">正在打开离线图谱…<br>若未载入，请确认本网页与 ANATOMIA 文件夹仍在一起，使用新版 Chrome 或 Edge 打开。</div></div></body></html>\n'
].join("\n");
const main="<!doctype html><!--ANATOMIA "+sha(html)+"-->\n"+html;
const pending=page+"."+process.pid+".tmp";
await fs.writeFile(pending,main,{flag:"wx"});
assert.ok(existing?(await read(page))?.equals(existing):!(await read(page)),"Entry changed during packaging");
await fs.rename(pending,page);
console.log(JSON.stringify({page,jsName,cssName,guide,gallery,workers:used.size,pictures:files.length,models:Object.keys(catalog.packages).length,modelBytes:total}));
