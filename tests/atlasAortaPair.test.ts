import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {AortaPair,joinAorta} from "../app/atlas/aortaPair";
import {packMesh} from "../app/atlas/meshPacket";
import {detailSurface} from "../app/atlas/surfaceDetail";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const data=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
async function load(id:string){
 const part=data.parts.find(p=>p.id===id)!;
 const bytes=readFileSync(new URL("models/"+part.file+".glb",root));
 const input=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
 const gltf=await new GLTFLoader().parseAsync(input,"");
 const raw=(gltf.scene.getObjectByName(id) as T.Mesh).geometry;
 const fine=detailSurface(raw,part,{budget:12000})!;
 assert.ok(fine);
 return {raw,fine,part};
}

function inspect(pair:readonly T.BufferGeometry[]){
 const shared=new Map<string,number[]>();
 const ids=new Map<string,number>(),edges=new Map<string,[number,number]>();
 let matches=0;
 for(const [side,g] of pair.entries()){
   const {position:p,normal:n,color:c}=g.attributes;
   const vertices:number[]=[];
   for(let i=0;i<p.count;i++){
     const v=new T.Vector3().fromBufferAttribute(p,i);
     const key=v.toArray().join(",");
     if(!ids.has(key))ids.set(key,ids.size);
     vertices.push(ids.get(key)!);
     if(v.z<98||Math.abs(v.y-1281.9)>.0001)continue;
     const values=[n.getX(i),n.getY(i),n.getZ(i),c.getX(i),c.getY(i),c.getZ(i),c.getW(i)];
     if(!side)shared.set(key,values);
     else {assert.deepEqual(values,shared.get(key));matches++}
   }
   const ix=g.index!.array;
   const vertex=(i:number)=>new T.Vector3().fromBufferAttribute(p,i);
   for(let j=0;j<ix.length;j+=3){
     const a=vertex(ix[j]),b=vertex(ix[j+1]),d=vertex(ix[j+2]);
     const normal=b.sub(a).cross(d.sub(a));
     assert.ok(normal.length()>1e-8);
     if(a.z>98&&Math.abs(a.y-1281.9)<2.73){
       const out=new T.Vector3(a.x-5.15,0,a.z-125).normalize();
       assert.ok(normal.normalize().dot(out)>.65);
     }
     for(let k=0;k<3;k++){
       const u=vertices[ix[j+k]],v=vertices[ix[j+(k+1)%3]];
       const key=Math.min(u,v)+"/"+Math.max(u,v);
       const edge=edges.get(key)??[0,0];
       edge[0]++;edge[1]+=u<v?1:-1;edges.set(key,edge);
     }
   }
 }
 assert.ok(matches>=96);
 assert.equal(matches,shared.size);
 assert.ok([...edges.values()].every(([count,winding])=>count===2&&winding===0));
}

test("the aortic wall stays watertight and tangent while the two mesh upgrades arrive independently",async()=>{
 const lower=await load("ascending-aorta"),upper=await load("aortic-arch");
 for(const a of [lower.raw,lower.fine])for(const b of [upper.raw,upper.fine]){
   const raw=[packMesh(a),packMesh(b)],pair=joinAorta(a,b);
   assert.ok(pair);
   inspect(pair);
   assert.deepEqual([packMesh(a),packMesh(b)],raw);
 }
 assert.equal(joinAorta(lower.raw,upper.raw.clone().translate(0,1,0)),undefined);
 assert.equal(joinAorta(upper.fine,lower.fine),undefined);
});

test("selecting the arch after the ascending segment keeps the joint at each display budget",async()=>{
 const lower=await load("ascending-aorta"),upper=await load("aortic-arch");
 const pair=new AortaPair();
 const a=new T.Mesh(lower.fine,new T.MeshStandardMaterial());
 const b=new T.Mesh(upper.fine,new T.MeshStandardMaterial());
 for(const budget of [9500,16500,36000,40000,56000]){
   const nextA=detailSurface(lower.raw,lower.part,{budget})!;
   const nextB=detailSurface(upper.raw,upper.part,{budget})!;
   assert.ok(nextA&&nextB);
   a.geometry=nextA;
   pair.apply(a,b);
   assert.notEqual(a.geometry,nextA,"ascending selection at "+budget);
   pair.restore();
   b.geometry=nextB;
   pair.apply(a,b);
   assert.notEqual(b.geometry,nextB,"arch selection at "+budget);
   if(budget===56000)inspect([a.geometry,b.geometry]);
   b.visible=false;pair.apply(a,b);
   assert.equal(a.geometry,nextA);
   b.visible=true;pair.apply(a,b);
   assert.notEqual(b.geometry,nextB,"undo at "+budget);
   pair.restore();
   assert.equal(a.geometry,nextA);assert.equal(b.geometry,nextB);
 }
 pair.dispose();
});

test("picking still identifies each vessel and isolation, clipping or transparency restores both originals",async()=>{
 const lower=await load("ascending-aorta"),upper=await load("aortic-arch");
 const a=new T.Mesh(lower.raw,new T.MeshStandardMaterial());
 const b=new T.Mesh(upper.raw,new T.MeshStandardMaterial());
 const view=new AortaPair();
 const display=()=>view.apply(a,b);
 display();
 const first=a.geometry;
 assert.notEqual(a.geometry,lower.raw);assert.notEqual(b.geometry,upper.raw);
 for(const sign of [-1,1]){
   const ray=new T.Raycaster(new T.Vector3(5,1281.9+sign*.2,157),new T.Vector3(0,0,-1));
   assert.equal(ray.intersectObjects([a,b])[0]?.object,sign===-1?a:b);
 }
 const original=()=>{assert.equal(a.geometry,lower.raw);assert.equal(b.geometry,upper.raw)};
 b.visible=false;display();original();
 b.visible=true;display();assert.equal(a.geometry,first);
 a.material.opacity=.5;display();original();
 a.material.opacity=1;display();
 b.material.clippingPlanes=[new T.Plane()];display();original();
 b.material.clippingPlanes=null;display();
 let released=0;first.addEventListener("dispose",()=>released++);
 view.restore();original();
 b.geometry=upper.fine;display();
 assert.equal(released,1);
 assert.notEqual(a.geometry,first);
 view.dispose();assert.equal(a.geometry,lower.raw);assert.equal(b.geometry,upper.fine);
});
