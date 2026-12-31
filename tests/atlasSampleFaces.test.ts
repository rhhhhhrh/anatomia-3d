import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {isDeepStrictEqual} from "node:util";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData,Vec3} from "../app/atlas/catalog";
import {components,initialCut,specimenFor} from "../app/atlas/dissection";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {reflectedSurface} from "../app/atlas/opposingFace";
import {prepareFaces,sectionBuffers,type CutRequest,type SectionResult} from "../app/atlas/sectionJob";
import {sectionPlane} from "../app/atlas/sectionPose";
import {heartFinish} from "../app/atlas/porcine/heartFinish";
import {seatRelief} from "../app/atlas/porcine/seamRelief";
import {splitWindow} from "../app/atlas/porcine/volumeWindow";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const V=T.Vector3;
async function fixture(id:string){
 const part=parts.find(p=>p.id===id)!;
 const files=new Map<string,T.Group>(),surfaces:CutRequest["surfaces"]={};
 for(const key of components(id)){
  const {file}=parts.find(p=>p.id===key)!;
  if(!files.has(file)){
   const bytes=readFileSync(new URL("models/"+file+".glb",root));
   files.set(file,(await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"")).scene);
  }
  const model=files.get(file)!.getObjectByName(key) as T.Mesh;
  surfaces[key]=packMesh(localSpecimen(key,model.geometry)!);
 }
 const plane=sectionPlane(unpackMesh(surfaces[id]),initialCut(specimenFor(id)!));
 const query={index:0,normal:plane.normal.toArray() as Vec3,constant:plane.constant};
 const execute=prepareFaces({part,surfaces,...query,resolution:180});
 return {surfaces,plane,query,execute};
}

for(const id of ["heart","scaphoid-r"])test(id+" window preserves both clipped faces and the original pigment and rim",async()=>{
 const {surfaces,plane,query,execute}=await fixture(id);
 const full=execute(query).result;
 assert.ok(full?.relief?.index);
 const relief=unpackMesh(full.relief),p=relief.attributes.position;
 const centre=plane.projectPoint(new V().fromBufferAttribute(p,Math.floor(p.count*.36)),new V());
 const u=new V(.71,.41,.97).projectOnPlane(plane.normal).normalize(),v=new V().crossVectors(plane.normal,u);
 const radius=new T.Box3().setFromBufferAttribute(p as T.BufferAttribute).getSize(new V()).length()*.085;
 const guards=[u,u.clone().negate(),v,v.clone().negate()].map(n=>new T.Plane(n,radius-centre.dot(n)));
 const packed=execute({...query,guards:guards.map(g=>({normal:g.normal.toArray() as Vec3,constant:g.constant}))}).result;
 assert.ok(packed?.relief?.index);
 assert.ok(packed.relief.index.length<full.relief.index.length*.6);
 const small=structuredClone(packed,{transfer:sectionBuffers(packed)});
 assert.ok(isDeepStrictEqual(small.cap,full.cap),"cap changed");
 assert.ok(isDeepStrictEqual(small.finish,full.finish),"texture changed");
 assert.ok(isDeepStrictEqual(small.vesselEdges,full.vesselEdges),"vessel edge changed");
 assert.ok(isDeepStrictEqual(small.mouths,full.mouths),"mouth list changed");
 const material=new T.MeshPhysicalMaterial(),whole=new T.Group();
 const original=Object.values(surfaces).map(s=>({geometry:unpackMesh(s),label:id,material}));
 function clip(result:SectionResult){
  const a=unpackMesh(result.relief!),b=reflectedSurface(a,plane);
  const {pixels,width,height}=result.finish;
  material.map=new T.DataTexture(pixels,width,height);
  material.userData.cutSurface=material.map.image;
  const side=(geometry:T.BufferGeometry,reliefPlane:T.Plane)=>{
   if(id==="heart")heartFinish(whole,id,geometry,material,true);
   assert.equal(geometry.hasAttribute("windowRim"),false);
   return seatRelief({geometry,material,face:true,label:id,reliefPlane},guards,[]);
  };
  const first={positive:[side(a,plane.clone().negate())],negative:[side(b,plane)]};
  const pieces=splitWindow(original,[],[],[plane,...guards],[first,...guards.map(()=>({positive:[],negative:[]}))]);
  assert.ok(pieces);
  const faces=[pieces.sample,pieces.remainder].map(group=>group.filter(s=>s.face).map(s=>packMesh(s.geometry)));
  assert.ok(faces.every(row=>row.length===1));
  material.map.dispose();
  return faces;
 }
 assert.ok(isDeepStrictEqual(clip(small),clip(full)),"clipped geometry changed");
 material.dispose();
});
