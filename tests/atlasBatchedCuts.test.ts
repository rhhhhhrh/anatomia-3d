import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import type {IndexData,Vec3} from "../app/atlas/catalog";
import {heartCavities,heartVessels} from "../app/atlas/dissection";
import {packMesh,type MeshPacket} from "../app/atlas/meshPacket";
import {cutSpecimen,prepareFaces,sectionBuffers,type CutRequest} from "../app/atlas/sectionJob";
import {distanceTo} from "../app/atlas/solidField";

const {parts}=JSON.parse(readFileSync(new URL("../public/assets/atlas/study/index.json",import.meta.url),"utf8")) as IndexData;
function make(heart:boolean):CutRequest{
 const id=heart?"heart":"frog-spleen";
 const part={...parts.find(p=>p.id===id)!,center:[0,0,0] as Vec3};
 const sphere=(r:number,x=0)=>packMesh(new T.SphereGeometry(r,20,14).translate(x,0,0));
 const surfaces:Record<string,MeshPacket>={[id]:sphere(8)};
 if(heart){
   heartCavities.forEach((name,i)=>{surfaces[name]=sphere(1.6,i?3:-3)});
   heartVessels.forEach((name,i)=>{surfaces[name]=sphere(.7,9+i*2)});
 }
 return {part,surfaces,display:{[id]:sphere(8.1)},normal:[.09,.16,1],constant:.072,resolution:64};
}

test("local face batches retain exact cap, volume and pigment bytes after a previous transfer",()=>{
 for(const cardiac of [false,true]){
   const source=make(cardiac),backup=structuredClone(source),execute=prepareFaces(source);
   for(const [index,constant] of [.072,-.24].entries()){
     const query={normal:source.normal,constant,index};
     const result=execute({...query,linings:index?undefined:true}).result;
     assert.ok(result?.refined);
     assert.equal(result.linings?.length,cardiac&&!index?2:undefined);
     const sent=structuredClone(result,{transfer:sectionBuffers(result)});
     const whole=cutSpecimen({...source,constant}).result;
     assert.ok(whole?.relief);
     const {linings,...other}=sent;
     assert.deepEqual(other,{...whole,layers:[]});
   }
   assert.deepEqual(source,backup);
 }
});

test("the whole cut transfers the final rolled vessel rim with its matching exterior",()=>{
 const source=make(true);
 source.normal=[.013,1,.031];
 const id=heartVessels[0];
 source.surfaces[id]=packMesh(new T.CylinderGeometry(.7,.7,8,12,18).translate(9,0,0));
 const whole=cutSpecimen(source).result;
 const lip=whole?.vesselEdges?.find(q=>q.id===id),shell=whole?.layers.find(q=>q.id===id);
 assert.ok(lip&&shell);
 for(const side of ["positive","negative"] as const){
   const exterior=shell[side].attributes.find(a=>a.name==="position")!.data;
   const vertices=new Set<string>();
   const key=(p:T.TypedArray,i:number)=>p[i]+","+p[i+1]+","+p[i+2];
   for(let i=0;i<exterior.length;i+=3)vertices.add(key(exterior,i));
   const rim=lip[side].attributes.find(a=>a.name==="position")!.data;
   const N=new T.Vector3(...source.normal);
   let matches=0;
   for(let i=0;i<rim.length;i+=3){
     if(Math.abs(new T.Vector3().fromArray(rim,i).dot(N)+source.constant)>.00001)continue;
     assert.ok(vertices.has(key(rim,i)));
     matches++;
   }
   assert.ok(matches>=7);
 }
});

test("a detailed display never repairs an open raw shell in a batch",()=>{
 const source=make(false);
 const shell=source.surfaces[source.part.id];
 shell.index=shell.index!.slice(6);
 const query={normal:source.normal,constant:source.constant,index:0};
 assert.deepEqual(prepareFaces(source)(query),{issue:"boundary"});
});

test("binary distance grids equal the finite-grid exhaustive transform",()=>{
 for(const [nx,ny,nz] of [[1,1,1],[7,1,3],[1,5,6],[8,7,5]]){
   const step=.82,grid={origin:new T.Vector3(),nx,ny,nz,step};
   const mask=new Uint8Array(nx*ny*nz);
   const x=(i:number)=>i%nx,y=(i:number)=>Math.floor(i/nx)%ny,z=(i:number)=>Math.floor(i/(nx*ny));
   for(const data of [mask,mask.map(()=>1),mask.map((_,i)=>Number(i%11===2||i%19===5))]){
     for(const hit of [0,1] as const){
       const result=distanceTo(data,grid,hit);
       for(let i=0;i<data.length;i++){
         let best=nx*nx+ny*ny+nz*nz+1;
         for(let j=0;j<data.length;j++)if(data[j]===hit){
           best=Math.min(best,(x(i)-x(j))**2+(y(i)-y(j))**2+(z(i)-z(j))**2);
         }
         assert.equal(result[i],Math.fround(Math.max(0,Math.sqrt(best)-.5)*step));
       }
     }
   }
 }
});
