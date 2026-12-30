import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {buildCavitySection} from "../app/atlas/cavitySection";
import {heartCavities,initialCut,specimenFor} from "../app/atlas/dissection";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {reflectedSurface} from "../app/atlas/opposingFace";
import {cutCells} from "../app/atlas/sectionCells";
import {buildSectionGeometry} from "../app/atlas/sectionGeometry";
import {sectionRelief} from "../app/atlas/sectionRelief";
import {sectionMaterial,sectionTissue} from "../app/atlas/sectionTissue";
import {specimenVolume} from "../app/atlas/specimenVolume";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
const files=new Map<string,T.Group>();
async function source(id:string){
  const file=part(id).file;
  if(!files.has(file)){
    const data=readFileSync(new URL("models/"+file+".glb",root));
    const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
    files.set(file,gltf.scene);
  }
  const input=files.get(file)!.getObjectByProperty("name",id) as T.Mesh;
  const g=localSpecimen(id,input.geometry);
  assert.ok(g);
  return g;
}

function densityChange(id:string,radius:number){
 const p=part(id),{axis,across,span}=sectionMaterial(p);
 const patch=new T.PlaneGeometry(span*.22,span*.22).translate(...p.center).translate(radius*span,0,0);
 const skin=sectionTissue(patch,p,151)!;
 // Remove colour, normal-map height and all depth cues carried in the
 // texture. Compare two actual layers of the solid, before polygonization.
 skin.pixels.fill(126);
 patch.setAttribute("uv",new T.BufferAttribute(skin.uv,2));
 function fieldAt(direction:T.Vector3){
   const offset=direction.clone().multiplyScalar(.009*span);
   const cap=patch.clone().translate(offset.x,offset.y,offset.z);
   const plane=new T.Plane(new T.Vector3(0,0,1),-p.center[2]-offset.z);
   const cells=cutCells(cap,skin,plane,[],16000)!;
   const {field}=specimenVolume(cells,p,skin);
   return field.subarray(cells.span,cells.span*3);
 }
 const original=fieldAt(new T.Vector3()),along=fieldAt(axis),acrossBundle=fieldAt(across);
 let parallel=0,transverse=0;
 for(let i=0;i<original.length;i++){
   parallel+=Math.abs(original[i]-along[i]);
   transverse+=Math.abs(original[i]-acrossBundle[i]);
 }
 return {along:parallel/original.length,across:transverse/original.length};
}

test("a neutral texture leaves directional fascicles in the solid, turning within the myocardium",()=>{
 for(const id of ["heart","psoas-l","fish-muscle"]){
   const centre=densityChange(id,0);
   assert.ok(centre.across>.075&&centre.across>2*centre.along,id);
   if(id==="heart"){
     const wall=densityChange(id,.37);
     assert.ok(wall.along>1.75*centre.along,"the primary direction stayed parallel through the entire wall");
     assert.ok(wall.across/wall.along<.7*centre.across/centre.along);
   }
 }
});

test("animal muscle sections retain the atlas pigment without moving the relief",()=>{
 for(const id of ["fish-muscle","bird-breast","locust-muscle","worm-longitudinal"]){
   const p=part(id),side=.57*sectionMaterial(p).span;
   const cap=new T.PlaneGeometry(side,side).translate(...p.center);
   const skin=sectionTissue(cap,p,144)!;
   const reference=sectionTissue(cap,{...p,color:part("psoas-l").color},144)!;
   assert.match(skin.label,/示意/);
   assert.deepEqual(skin.uv,reference.uv);
   let delta=0;
   for(let i=0;i<skin.pixels.length;i+=4){
     delta+=skin.pixels[i+1]-reference.pixels[i+1];
     assert.equal(skin.pixels[i+3],reference.pixels[i+3]);
   }
   assert.ok(delta>8*skin.width*skin.height,id+" lost its muscle pigment");
 }
});

function areas(mesh:T.BufferGeometry,n:T.Vector3){
 const p=mesh.attributes.position,idx=mesh.index?.array;
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 let total=0,projected=0,steep=0;
 for(let i=0;i<(idx?.length??p.count);i+=3){
   a.fromBufferAttribute(p,idx?.[i]??i);
   b.fromBufferAttribute(p,idx?.[i+1]??i+1);
   c.fromBufferAttribute(p,idx?.[i+2]??i+2);
   b.sub(a).cross(c.sub(a));
   const area=b.length(),face=b.dot(n);
   assert.ok(area>0);
   total+=area;projected+=face;
   if(Math.abs(face)<.94*area)steep+=area;
 }
 return {total,projected,steep};
}

async function checkCut(id:string,compact:boolean,oblique?:T.Vector3){
 const {normal,fraction}=initialCut(specimenFor(id)!);
 const n=oblique?.normalize()??new T.Vector3(...normal);
 const shells=await Promise.all([id,...(id==="heart"?heartCavities:[])].map(source));
 const pos=shells[0].attributes.position,point=new T.Vector3();
 let min=Infinity,max=-Infinity;
 for(let i=0;i<pos.count;i++){
   const d=point.fromBufferAttribute(pos,i).dot(n);
   min=Math.min(min,d);max=Math.max(max,d);
 }
 const plane=new T.Plane(n,-T.MathUtils.lerp(min,max,fraction));
 const cap=id==="heart"?buildCavitySection(shells[0],plane,shells.slice(1)):buildSectionGeometry(shells[0],plane);
 assert.ok(cap);
 const p=part(id),texture=sectionTissue(cap,p,compact?576:896)!;
 cap.setAttribute("uv",new T.BufferAttribute(texture.uv,2));
 const side=sectionRelief(cap,p,texture,plane,shells,compact);
 assert.ok(side?.index);
 const faces=side.index.count/3;
 assert.ok(faces<(compact?56000:145000),"mesh budget exceeded");
 const {projected,steep,total}=areas(side,n),original=areas(cap,n).total;
 assert.ok(Math.abs(projected/original+1)<.00005,"the projected area no longer matches the true cap");
 assert.ok(total>1.009*original&&total<1.11*original);
 assert.ok(steep/total>(id==="heart"&&!oblique ? .065 : .032),"missing oblique sidewalls");
 const other=reflectedSurface(side,plane);
 const a=side.attributes.position,b=other.attributes.position;
 assert.deepEqual(side.attributes.uv.array,other.attributes.uv.array);
 let recesses=0;
 const mirrored=new T.Vector3();
 for(let i=0;i<a.count;i++){
   const d=plane.distanceToPoint(point.fromBufferAttribute(a,i));
   assert.ok(d>=-.00015&&d<2.16,"relief left the protected material band");
   if(d>.04)recesses++;
   point.addScaledVector(n,-2*d);
   assert.ok(mirrored.fromBufferAttribute(b,i).distanceTo(point)<.00015,"opposite face drift");
 }
 assert.ok(recesses>.08*a.count);
}

test("the real ventricular contour survives both mesh budgets and an oblique myocardial relief cut",async()=>{
 await checkCut("heart",true);
 await checkCut("heart",false);
 await checkCut("heart",false,new T.Vector3(.72,.23,.36));
});
test("human and animal muscle relief preserves the uncut silhouette",async()=>{
 await checkCut("psoas-l",true);
 await checkCut("fish-muscle",true);
});
