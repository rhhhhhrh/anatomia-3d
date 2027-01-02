import {maxCutDepth,maxCutCells,maxPieces} from "./benchBudget";
import type {Frame,Fragment,Vessel} from "./Tray";
import {assemblyFor,canSection} from "./assemblyCatalog";
import {specimenFor} from "../dissection";
import {restoreCurvedPath,type CurveRecipe} from "./curvedPath";

export type Recipe=number|{planes:number[][];curve?:CurveRecipe;positive:Recipe|null;negative:Recipe|null};
export type BenchFile={
 version:1; title:string; date:number; selected:number;
 sources:{id:string;root:Recipe;set?:number;parts?:string[];carp?:1|2|3|4;folded?:true;arched?:true}[];
 items:{uid:number;xy:number[];attitude:number[];dish:Vessel;mounted?:string[]}[];
 marks:{uid:number;body:number;caption:string;local:number[];part?:string}[];
};

// Prune discarded siblings, retain the parent cut once. The remaining
// tree reconstructs closed sections, windows and exactly matched plugs.
type SourceLeaf=Pick<Fragment,"uid"|"parts"|"route">;
function recipe(bodies:SourceLeaf[],index=0):Recipe|null{
 if(!bodies.length)return null;
 if(index>maxCutDepth)throw Error("cut depth");
 const edge=bodies[0].route[index];
 if(!edge){
  if(bodies.length!==1)throw Error("missing ancestry");
  return bodies[0].uid;
 }
 const planes=edge.planes.map(p=>[...p.normal.toArray(),p.constant]);
 // One negative-only branch per curved stroke. Old readers reject the
 // empty plane list instead of treating a bend as a straight incision.
 return {planes,...(edge.curve?{curve:edge.curve.recipe}:{}),positive:recipe(bodies.filter(p=>p.route[index].inside),index+1),
  negative:recipe(bodies.filter(p=>!p.route[index].inside),index+1)};
}

export function describe(frame:Frame,title:string):BenchFile{
 const sources:BenchFile["sources"]=[];
 const origins=[...new Set(frame.items.map(i=>i.body.deck))];
 for(const [ordinal,deck] of origins.entries()){
  const batches=new Map<string,SourceLeaf[]>();
  const add=(body:SourceLeaf)=>{
   const key=body.parts.join(",");
   const batch=batches.get(key)??[];
   batch.push(body);batches.set(key,batch);
  };
  // The same holder can contain an intact subset and the negative
  // leaves of several *different* source parts. Save each partition
  // with its loose siblings, so shared cuts are never replayed twice.
  for(const {body} of frame.items)if(body.deck===deck){
   if(!body.records.size){add(body);continue}
   const intact=body.parts.filter(k=>!body.records.has(k));
   if(intact.length)add({uid:body.uid,parts:intact,route:[]});
   for(const [key,h] of body.records)add({uid:body.uid,parts:[key],route:h.route});
  }
  for(const batch of batches.values())sources.push({
   id:deck.id,root:recipe(batch)!,
   // Plane equations and pins refer to the exact mounting coordinates.
   ...(deck.id==="fish"&&deck.carpRevision?{carp:deck.carpRevision}:{}),
   ...(deck.folded?{folded:true as const}:{}),
   ...(deck.arched?{arched:true as const}:{}),
   ...(deck.assembly?{set:ordinal+1,parts:batch[0].parts.slice()}:{})
  });
 }
 const file:BenchFile={
  version:1,title:title.trim().slice(0,40),date:Date.now(),selected:frame.selected,sources,
  items:frame.items.map(t=>({uid:t.body.uid,xy:t.xy.toArray(),attitude:t.attitude.toArray(),dish:t.dish,
    ...(t.body.records.size?{mounted:[...t.body.records.keys()].sort()}:{})})),
  marks:frame.marks.map(m=>({...m,local:m.local.toArray()}))
 };
 if(!validFile(file))throw Error("cannot store this bench");
 return file;
}

const finite=(n:number)=>Number.isFinite(n)&&Math.abs(n)<=1e6;
const id=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<1e7;
const vector=(a:number[],size:number)=>Array.isArray(a)&&a.length===size&&a.every(finite);
const name=(n:string,max:number)=>typeof n==="string"&&!!n.trim()&&n.length<=max;
const counted=(a:unknown[],max:number)=>Array.isArray(a)&&a.length<=max;

// Validate data from browser storage before allocating a single GPU buffer.
// A file can only name the existing built-in specimens, never paths or URLs.
export function validFile(value:unknown):value is BenchFile{
 if(!value||typeof value!=="object")return false;
 const f=value as BenchFile;
 if(f.version!==1||!name(f.title,40)||!Number.isSafeInteger(f.date)||f.date<=0||f.date>8640000000000000||
  !counted(f.sources,384)||!counted(f.items,maxPieces)||!counted(f.marks,600)||!id(f.selected))return false;
 const items=new Set<number>(),dishes=new Set<number>();
 const bindings=new Map<number,{expected:Set<string>;set?:number;intact:boolean}>();
 for(const t of f.items){
  if(!t||!id(t.uid)||items.has(t.uid)||!vector(t.xy,2)||!vector(t.attitude,4)||
   Math.abs(Math.hypot(...t.attitude)-1)>1e-5||![0,1,2].includes(t.dish))return false;
  if(t.dish){
   if(dishes.has(t.dish)||t.xy[0]!==4.65||t.xy[1]!== (t.dish===1?1.64:-1.64))return false;
   dishes.add(t.dish);
  }else if(Math.max(...t.xy.map(Math.abs))>3.3)return false;
  if("mounted" in t){
   if(!t.mounted||!counted(t.mounted,60)||!t.mounted.length||!t.mounted.every(k=>typeof k==="string"&&canSection(k,4)))return false;
   const expected=new Set(t.mounted);
   if(expected.size!==t.mounted.length)return false;
   bindings.set(t.uid,{expected,intact:false});
  }
  items.add(t.uid);
 }
 if(!items.has(f.selected))return false;
 const marks=new Set<number>();
 for(const m of f.marks){
  if(!m||!id(m.uid)||marks.has(m.uid)||!items.has(m.body)||!vector(m.local,3)||!name(m.caption,120))return false;
  marks.add(m.uid);
 }
 const active=new Map<number,string[]>(),sets=new Map<number,{id:string;used:Set<string>;carp?:1|2|3|4;folded?:true;arched?:true}>();
 let members:string[]=[],groupId:number|undefined;
 let budget=maxCutCells;
 function valid(node:Recipe,depth:number,retained=true):boolean{
  if(typeof node==="number"){
   const binding=bindings.get(node);
   if(binding){
    // Repeated holder IDs require an explicit binding, no duplicate
    // members and exactly one assembly instance. A loose plug cannot
    // masquerade as the remaining wall, even if its source is correct.
    if(!groupId||!retained||!members.length||binding.set&&binding.set!==groupId)return false;
    binding.set=groupId;
    if(depth){if(members.length!==1||!binding.expected.delete(members[0]))return false}
    else {if(binding.intact)return false;binding.intact=true}
    active.set(node,[...active.get(node)??[],...members]);
    items.delete(node);return true;
   }
   active.set(node,members);
   return items.delete(node);
  }
  if(!node||typeof node!=="object"||--budget<0||depth>=maxCutDepth||!counted(node.planes,9))return false;
  if("curve" in node){
   if(node.planes.length||node.positive!==null||!node.negative)return false;
   const path=restoreCurvedPath(node.curve);
   if(!path)return false;
   budget-=path.segments.length-1;
   return budget>=0&&valid(node.negative,depth+1,retained);
  }
  if(!(node.planes.length===1||node.planes.length>=4)||(!node.positive&&!node.negative))return false;
  for(const p of node.planes)if(!vector(p,4)||Math.abs(Math.hypot(p[0],p[1],p[2])-1)>1e-5)return false;
  return (node.positive===null||valid(node.positive,depth+1,false))&&(node.negative===null||valid(node.negative,depth+1,retained));
 }
 for(const source of f.sources){
  if(!source||typeof source.id!=="string")return false;
  if("carp" in source&&(source.id!=="fish"||(source.carp!==1&&source.carp!==2&&source.carp!==3&&source.carp!==4)))return false;
  if("folded" in source&&((source.carp!==3&&source.carp!==4)||source.folded!==true))return false;
  if("arched" in source&&(source.carp!==4||source.folded!==true||source.arched!==true))return false;
  const group=assemblyFor(source.id,source.carp);
  members=[];groupId=source.set;
  if(group){
   if(!source.set||!id(source.set)||!source.parts||!counted(source.parts,group.parts.length)||!source.parts.length)return false;
   const ref=sets.get(source.set)??{id:source.id,used:new Set<string>(),carp:source.carp,folded:source.folded,arched:source.arched};
   if(ref.id!==source.id||ref.carp!==source.carp||ref.folded!==source.folded||ref.arched!==source.arched)return false;
   for(const key of source.parts){
    if(!group.parts.includes(key)||ref.used.has(key))return false;
    ref.used.add(key);
   }
   sets.set(source.set,ref);members=source.parts;
   if(typeof source.root!=="number"&&(members.length!==1||!canSection(members[0],source.carp)))return false;
  }else if(!(source.id==="pig-eye"||specimenFor(source.id))||"set" in source||"parts" in source)return false;
  if(!valid(source.root,0))return false;
 }
 for(const [uid,binding] of bindings)if(binding.expected.size||(active.get(uid)?.length??0)<2)return false;
 for(const m of f.marks){
  const parts=active.get(m.body);
  if(!parts||(parts.length?(!m.part||!parts.includes(m.part)):m.part!==undefined))return false;
 }
 return items.size===0;
}

export const binCount=5;
export type Bin={index:number;raw:string|null;file?:BenchFile};
function key(index:number){
 if(!Number.isInteger(index)||index<0||index>=binCount)throw Error("Unknown slot");
 return "anatomia.bench.v1."+index;
}
export function readFiles(storage:Pick<Storage,"getItem">):Bin[]{
 return Array.from({length:binCount},(_,index)=>{
  const raw=storage.getItem(key(index));
  if(raw&&raw.length<512000)try{
   const f:unknown=JSON.parse(raw);
   if(validFile(f))return {index,raw,file:f};
  }catch{/* Keep an invalid slot available for explicit deletion only. */}
  return {index,raw};
 });
}
export function writeFile(storage:Pick<Storage,"getItem"|"setItem"|"removeItem">,bin:Bin,file:BenchFile|null){
 const k=key(bin.index);
 if(storage.getItem(k)!==bin.raw)throw Error("changed");
 if(!file){storage.removeItem(k);return}
 if(!validFile(file))throw Error("invalid");
 const data=JSON.stringify(file);
 if(data.length>=512000)throw Error("oversized");
 storage.setItem(k,data);
}
