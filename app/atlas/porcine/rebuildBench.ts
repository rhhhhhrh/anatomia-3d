import * as T from "three";
import {restoreCurvedPath} from "./curvedPath";
import {locustMountPin} from "./locustMount";
import {validFile,type BenchFile,type Recipe} from "./benchFiles";
import {Tray,Fragment,arrange,type Branch} from "./Tray";
import type {Catalog} from "../catalog";
import {SpecimenDeck,type NativeSample} from "./SpecimenDeck";
import type {Surface} from "./serialSection";

type Slice={
 surfaces:Surface[]; limits:T.Plane[]; holes:T.Plane[][]; route:Branch[];
};
function count(node:Recipe|null):number{
 return !node||typeof node==="number"?0:1+count(node.positive)+count(node.negative);
}

/** Assemble outside the active scene. Only the last synchronous commit
 * transfers ownership. A missing model or cancelled worker leaves the
 * old tray and its undo history untouched. */
export async function rebuild(tray:Tray,db:Catalog,file:BenchFile,renderer:"cpu"|"gpu",
 signal:AbortSignal,progress:(i:number,n:number)=>void){
 if(!validFile(file))throw Error("invalid bench file");
 signal.throwIfAborted();
 const decks:SpecimenDeck[]=[],bodies=new Map<number,Fragment>();
 const groups=new Map<number,{deck:SpecimenDeck;base:NativeSample}>();
 const release=new Set<T.BufferGeometry>();
 function discard(surfaces:Surface[]){
  for(const s of surfaces)if(release.delete(s.geometry))s.geometry.dispose();
 }
 // Eye sections are usually synchronous. Yield between them and before
 // transferring ownership so queued cancel/close events can actually run.
 async function checkpoint(){
  await new Promise<void>(ok=>setTimeout(ok,0));
  signal.throwIfAborted();
 }
 const total=file.sources.reduce((n,s)=>n+1+count(s.root),0);
 const compact=renderer==="cpu";
 let done=0,committed=false;
 const abort=()=>{for(const deck of decks)deck.cancel()};
 signal.addEventListener("abort",abort,{once:true});
 try{
  for(const {root,id,parts,set,carp,folded,arched} of file.sources){
   signal.throwIfAborted();
   progress(++done,total);await checkpoint();
   let original=set?groups.get(set):undefined;
   if(!original){
    // Earlier recipes keep the old specimen under their saved planes.
    const model=new SpecimenDeck(id,db,false,carp??0,arched?"arched":folded);
    decks.push(model);model.eye?.prepare(renderer);
    original={deck:model,base:await model.load(compact)};
    if(set)groups.set(set,original);
   }
   const {deck,base}=original;
   const scale=2.17/base.size;
   async function visit(node:Recipe|null,part:Slice):Promise<void>{
    signal.throwIfAborted();
    const {surfaces,limits,holes,route}=part;
    if(node===null){discard(surfaces);return}
    if(typeof node==="number"){
     const previous=bodies.get(node);
     let body:Fragment;
     if(!previous)body=new Fragment(deck,node,surfaces,limits,scale,holes,route);
     else{
      if(previous.deck!==deck)throw Error("wrong source");
      const records=new Map(previous.records);
      if(previous.route.length)records.set(previous.parts[0],{
       constraints:previous.constraints,holes:previous.holes,route:previous.route
      });
      if(route.length)records.set(surfaces[0].id!,{constraints:limits,holes,route});
      body=Fragment.assemble(deck,node,scale,[...previous.surfaces,...surfaces],records);
     }
     if(!Number.isFinite(body.radius)||body.radius<=0)throw Error("empty body");
     bodies.set(node,body);return;
    }
    progress(++done,total);await checkpoint();
    if(node.curve){
     const curve=restoreCurvedPath(node.curve);
     if(!curve||node.positive!==null||!node.negative)throw Error("invalid curved stroke");
     const fresh=await deck.carve(surfaces,limits,holes,curve,compact,()=>{},signal);
     if(!fresh)throw Error("curved stroke no longer reconstructs");
     for(const s of fresh)release.add(s.geometry);
     discard(surfaces);
     await visit(node.negative,{surfaces:fresh,limits,holes:[...holes,...curve.cells],
      route:[...route,{planes:[],inside:false,curve}]});
     return;
    }
    const planes=node.planes.map(([x,y,z,c])=>new T.Plane(new T.Vector3(x,y,z),c));
    const simple=planes.length===1;
    const pair=simple?await deck.divide(surfaces,limits,planes[0],compact,holes)
      :await deck.sample(surfaces,limits,holes,planes,compact,()=>{},signal);
    if(!pair)throw Error("cut no longer reconstructs");
    const positive="positive" in pair?pair.positive:pair.sample;
    const negative="negative" in pair?pair.negative:pair.remainder;
    for(const side of [positive,negative])for(const s of side)release.add(s.geometry);
    discard(surfaces);
    await visit(node.positive,{surfaces:positive,limits:[...limits,...planes],holes,route:[...route,{planes,inside:true}]});
    await visit(node.negative,{surfaces:negative,
     limits:simple?[...limits,planes[0].clone().negate()]:limits,
     holes:simple?holes:[...holes,planes],route:[...route,{planes,inside:false}]});
   }
   const surfaces=parts?base.surfaces.filter(s=>s.id&&parts.includes(s.id)):base.surfaces;
   if(parts&&surfaces.length!==parts.length)throw Error("missing component");
   await visit(root,{surfaces,limits:[],holes:[],route:[]});
  }
  await checkpoint();
  const items=file.items.map(t=>({body:bodies.get(t.uid)!,dish:t.dish,xy:new T.Vector2().fromArray(t.xy),
   attitude:new T.Quaternion().fromArray(t.attitude)}));
  const packed=arrange(items);
  if(!packed)throw Error("layout changed");
  const marks=file.marks.map(m=>({...m,local:locustMountPin(m,bodies.get(m.body)?.surfaces)}));
  tray.restore({items:packed,selected:file.selected,marks,message:"已恢复「"+file.title+"」 · 可撤销"});
  committed=true;
 }finally{
  signal.removeEventListener("abort",abort);
  if(!committed){
   for(const g of release)g.dispose();
   for(const d of decks)d.dispose();
  }
 }
}
