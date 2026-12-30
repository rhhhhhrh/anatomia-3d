import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {components,initialCut,specimenFor} from "../app/atlas/dissection";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {reflectedSurface} from "../app/atlas/opposingFace";
import {cutSpecimen,type CutRequest} from "../app/atlas/sectionJob";
import {sectionPlane} from "../app/atlas/sectionPose";
import {region} from "../app/atlas/sectionRegions";
import {defaultLook,type Look} from "../app/atlas/appearance";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting} from "../app/atlas/softwareLight";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
async function fixture(id:string){
 const part=parts.find(p=>p.id===id)!;
 const files=new Map<string,T.Group>();
 const surfaces:CutRequest["surfaces"]={};
 for(const key of components(id)){
   const {file}=parts.find(p=>p.id===key)!;
   if(!files.has(file)){
     const b=readFileSync(new URL("models/"+file+".glb",root));
     const data=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
     files.set(file,(await new GLTFLoader().parseAsync(data,"")).scene);
   }
   const model=files.get(file)!.getObjectByName(key) as T.Mesh;
   surfaces[key]=packMesh(localSpecimen(key,model.geometry)!);
 }
 const plane=sectionPlane(unpackMesh(surfaces[id]),initialCut(specimenFor(id)!));
 const {result}=cutSpecimen({part,surfaces,normal:plane.normal.toArray(),constant:plane.constant,resolution:288});
 assert.ok(result?.relief);
 return {g:unpackMesh(result.relief),plane,regions:result.finish.regions};
}

for(const id of ["scaphoid-r","lung-r-upper"])test(id+" uses solid pigment on steep walls and preserves the seam and region labels",async()=>{
 const {g,plane,regions}=await fixture(id);
 const {position:p,normal:n,color,uv}=g.attributes;
 const b=reflectedSurface(g,plane);
 assert.equal(color.itemSize,4);
 assert.deepEqual(b.attributes.color.array,color.array);
 assert.deepEqual(b.attributes.uv.array,uv.array);
 const point=new T.Vector3(),normal=new T.Vector3();
 let rim=0,steep=0,sum=0,flat=0,total=0,collar=0;
 for(let i=0;i<p.count;i++){
   point.fromBufferAttribute(p,i);
   const weight=1-color.getW(i),z=plane.distanceToPoint(point);
   assert.ok(weight>=0&&weight<=.941);
   if(z<.00025){assert.equal(weight,0);rim++;continue}
   if(regions){
     const q=point.clone().sub(new T.Vector3(...regions.origin));
     const u=Math.round(q.dot(new T.Vector3(...regions.u))),v=Math.round(q.dot(new T.Vector3(...regions.v)));
     if(regions.codes[u+regions.nx*v]===region.bronchial){assert.equal(weight,0);collar++;continue}
   }
   const slope=Math.abs(normal.fromBufferAttribute(n,i).dot(plane.normal));
   if(slope<.18){steep++;sum+=weight}
   if(slope>.98){flat++;total+=weight}
 }
 assert.ok(rim>20&&steep>100&&flat>100);
 assert.ok(sum/steep>.56&&total/flat<.13);
 if(id==="lung-r-upper")assert.ok(collar>10);
});

test("a collapsed chart gains colour through depth without changing coverage, clay or diagram rendering",()=>{
 const g=new T.PlaneGeometry(2,2);
 const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,opacity:.62});
 mat.userData.tissue="bone";
 mat.userData.cutSurface={width:4,height:4,data:new Uint8Array(64).fill(137)};
 const scene=new T.Scene(),mesh=new T.Mesh(g,mat);
 scene.add(mesh);
 g.rotateY(Math.PI/2);
 g.attributes.uv.array.fill(.5);
 scene.updateMatrixWorld();
 const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
 camera.position.x=5;camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const raster=new Rasterizer();
 function render(trust:number,look:Look=defaultLook){
   const tint=new Float32Array(16).fill(1);
   for(let i=3;i<16;i+=4)tint[i]=trust;
   g.setAttribute("color",new T.BufferAttribute(tint,4));
   const f=raster.prepare(scene,camera,95,95);
   f.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(f,i,s.first,s.end)});
   const out=new Uint8ClampedArray(f.width*f.height*4);
   createLighting(f,look,false)(out,0,f.height);
   return out;
 }
 const plain=render(1),wall=render(.06);
 assert.deepEqual(wall,render(.06));
 const reds=(pixels:Uint8ClampedArray)=>new Set(Array.from({length:85},(_,x)=>pixels[4*(95*47+x+5)]));
 assert.equal(reds(plain).size,1);
 assert.ok(reds(wall).size>10);
 for(let i=3;i<plain.length;i+=4)assert.equal(wall[i],plain[i]);
 for(const look of [{...defaultLook,clay:true as const},{...defaultLook,realistic:false}]){
   assert.deepEqual(render(.06,look),render(1,look));
 }
});
