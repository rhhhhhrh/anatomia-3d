import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {serialize,deserialize} from "node:v8";
import {readOBJ,merge,bake,describe} from "./mesh.mjs";
import {humanPlan} from "./human.mjs";
const root=process.env.BODY_PARTS_3D||"D:/Codex/Downloads/bodyparts3d";
const dir=path.join(root,"extracted/partof_BP3D_4.0_obj_99");
export const cache=process.env.ATLAS_CACHE||"D:/Codex/Temp/atlas-geometry";
fs.mkdirSync(cache,{recursive:true});
const digest=b=>createHash("sha256").update(b).digest("hex");
function index(){
 const data={};
 for(const row of fs.readFileSync(path.join(root,"original/partof_element_parts.txt"),"utf8").trim().split(/\r?\n/).slice(1)){
  const [fma,name,fid]=row.split("\t");
  (data[name]??={fma,ids:[]}).ids.push(fid);
 }
 return data;
}
function sourceParts(){
 const table=index(),plan=humanPlan();
 const assigned=new Set(),groups={},unknown=[];
 for(const a of plan){
  const {keys}=a;
  a.entries=[...new Set(keys.flatMap(k=>table[k]?.ids??[]))];
  a.fma=a.keys.length>1||a.id==="colon"||a.id.startsWith("eye-")?undefined:(table[a.en]?.fma??table[keys[0]]?.fma);
  // FJ3211 between T12 and L1 carries just the generic FMA10446 name.
  if(a.id==="discs")a.entries=Object.entries(table).filter(([k])=>k==="intervertebral disk"||k.startsWith("intervertebral disk of ")).flatMap(([,d])=>d.ids);
 }
 // The eye is a member of the skull in part_of and vessel trees include
 // downstream branches. Give smaller named structures independent geometry.
 const key=x=>x.tags.includes("cerebral")?(x.id==="basilar"?-1:-2):
   x.id==="skull"||x.id.startsWith("lung-branches-")?10000:
   x.id.startsWith("eye-")?500:x.system==="artery"||x.system==="vein"?300+x.entries.length:
   x.system==="heart"||x.system==="lung"?0:100;
 plan.forEach((x,i)=>x.order=i);
 plan.sort((x,y)=>key(x)-key(y));
 for(const a of plan){
  const files=a.entries.filter(f=>!assigned.has(f));
  if(!files.length){unknown.push(a.id);continue}
  files.forEach(f=>assigned.add(f));
  const file=a.system==="bone"?(a.tags.includes("hand")?"hands":a.tags.includes("foot")?"feet":a.tags.includes("head")?"skull":"skeleton"):
    a.system==="digest"?(a.tags.includes("head")?"mouth":a.id==="liver"?"liver":"digest"):a.system==="heart"&&a.tags.includes("pulmonary")?"pulmonary":a.system;
  const {id,name,en,system,color,tags,fma,order}=a;
  (groups[file]??=[]).push({id,name,en,system,color,tags,fma,order,file,source:"bp3d",species:"human",files});
 }
 console.log("Grouped",assigned.size,"unique source meshes. Unavailable or merged:",unknown.join(", "));
 return groups;
}
// A handful of mirrored BP3D v4 OBJ files contain tiny, detached triangles
// at the opposite organ. Limit cleanup to inspected structures. Never apply
// this to a midline-crossing vessel, muscle, or an arbitrary new mesh.
const oppositeIslands={"sclera-r":4,"choroid-r":10,"cornea-r":18,"eyeball-r":4,"costal-r7":2};
function removeDetachedIslands(g){
  const expected=oppositeIslands[g.id];
  if(!expected)return;
  const map=new Int32Array(g.p.length/3).fill(-1),indices=[];
  let count=0,removed=0;
  for(let i=0;i<g.t.length;i+=3){
    const f=g.t.subarray(i,i+3);
    const opposite=f.filter(v=>g.p[v*3]>0).length;
    if(opposite===3){removed++;continue}
    if(opposite)throw Error("Unexpected crossing in "+g.id);
    for(const v of f){
      if(map[v]<0)map[v]=count++;
      indices.push(map[v]);
    }
  }
  if(removed!==expected||count<map.length*.95)throw Error("Unrecognized BP3D islands in "+g.id);
  const p=new Float32Array(count*3),n=new Float32Array(count*3);
  map.forEach((to,from)=>{
    if(to<0)return;
    p.set(g.p.subarray(from*3,from*3+3),to*3);
    n.set(g.n.subarray(from*3,from*3+3),to*3);
  });
  g.p=p;g.n=n;g.t=new Uint16Array(indices);
}
export async function prepare(){
 const groups=sourceParts(),result=[];
 for(const [file,defs] of Object.entries(groups)){
  const cachePath=path.join(cache,file+".dat");
  const sig=digest(JSON.stringify(defs)+fs.readFileSync(new URL("./mesh.mjs",import.meta.url),"utf8")+fs.readFileSync(new URL("./prepare.mjs",import.meta.url),"utf8"));
  if(fs.existsSync(cachePath)){
    const o=deserialize(fs.readFileSync(cachePath));
    if(o.sig===sig){result.push(...o.parts);continue}
  }
  console.time(file);
  const parts=defs.map(def=>{
    const g={...def,...merge(def.files.map(id=>readOBJ(path.join(dir,id+".obj"))))};
    removeDetachedIslands(g);
    describe(g);
    return g;
  });
  bake(parts);
  fs.writeFileSync(cachePath,serialize({sig,parts}));
  result.push(...parts);
  console.timeEnd(file);
 }
 result.sort((a,b)=>a.order-b.order);
 return result;
}
if(process.argv[1]?.endsWith("prepare.mjs")){
 const human=await prepare();
 fs.writeFileSync(path.join(cache,"regions.json"),JSON.stringify(human.map(({id,name,center,size,files,p})=>({id,name,center,size,files,n:p.length/3}))));
 console.log(human.length,"regions",human.reduce((s,g)=>s+g.t.length/3,0),"triangles");
}
