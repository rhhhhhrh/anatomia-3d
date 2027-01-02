import {wormBodyFinish} from "./wormBodyFinish";
import {frogFilm} from "./frogFilm";
import {birdOverlap} from "./birdLegFinish";
import {mountFlank,surveyMount} from "./nativeClusters";
import {fishFinish} from "./fishFinish";
import {ratFinish} from "./ratFinish";
import {wormFinish} from "./wormFinish";
import {locustMount} from "./locustMount";
import {locustFinish} from "./locustFinish";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {assetRoot,labelFor,type Catalog,type Part} from "../catalog";
import {modelBuffers} from "../bundles";
import {profile} from "../appearance";
import {visceralSurface} from "./visceralFinish";
import {animalFinish,animalLining} from "./animalFinish";
import type {Assembly,CarpRevision} from "./assemblyCatalog";
import type {Surface} from "./serialSection";
import {bounds} from "./Tray";

// Group only parts sharing one native coordinate frame. The model buffers
// remain immutable. A clinical distance cannot be inferred from tray scale.
export async function loadAssembly(group:Assembly,db:Catalog,signal:AbortSignal,
  appearance:(m:T.MeshStandardMaterial,id:string)=>T.Material,carpRevision:CarpRevision=3,folded=false,curved=false,chart=false){
 const files=new Set(group.parts.map(id=>db.byId.get(id)!.file));
 const selected=new Map<string,Surface>();
 const loader=new GLTFLoader();
 function surface(p:Part,g:T.BufferGeometry){
  locustMount(p,g);
  const look=profile(p);
  const m=new T.MeshStandardMaterial({side:T.DoubleSide,color:look.pigment,
   roughness:look.roughness,vertexColors:!!g.attributes.color});
  m.userData.tissue=look.tissue;
  animalFinish(p.id,g,m);
  animalLining(p.id,g);
  visceralSurface(p.id,g,m);
  const material=appearance(m,p.id);
  locustFinish(p,g,material);
  wormFinish(p,g,material);
  wormBodyFinish(p,g,material);
  fishFinish(p,g,material);
  m.dispose();
  return {id:p.id,primary:true,label:labelFor(p),geometry:g,material};
 }
 try{
  for(const file of files){
   const packageInfo=db.packages[file];
   const url=assetRoot+"/models/"+file+".glb?v="+packageInfo.hash;
   const raw=await modelBuffers.read(url,packageInfo,signal);
   signal.throwIfAborted();
   const gltf=await loader.parseAsync(raw,"").catch(e=>{modelBuffers.drop(url);throw e});
   gltf.scene.traverse(obj=>{
    if(!(obj instanceof T.Mesh))return;
    const id=obj.userData.partId;
    if(group.parts.includes(id)&&!selected.has(id)&&!signal.aborted){
     selected.set(id,surface(db.byId.get(id)!,obj.geometry));
    }else obj.geometry.dispose();
    if(Array.isArray(obj.material))for(const m of obj.material)m.dispose();
    else obj.material.dispose();
   });
   signal.throwIfAborted();
  }
  if(selected.size!==group.parts.length)throw Error("Incomplete group");
  const surfaces=group.parts.map(id=>selected.get(id)!);
  if(group.id==="frog")frogFilm(surfaces);
  if(group.id==="fish"){if(carpRevision)surveyMount(surfaces,carpRevision,folded,curved,chart);else mountFlank(surfaces)}
  if(group.id==="bird")birdOverlap(surfaces);
  ratFinish(group,surfaces);
  const {center,size}=bounds(surfaces);
  if(!(size>0)||!Number.isFinite(size))throw Error("Invalid group bounds");
  return {surfaces,center,size,rotation:new T.Quaternion()};
 }catch(e){
  for(const surface of selected.values())surface.geometry.dispose();
  throw e;
 }
}
