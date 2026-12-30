import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {surfaceSlopes,surfaceVolume,grainSize} from "../app/atlas/volume";
import {closedSurface} from "../app/atlas/sectionGeometry";
import {voxelMask} from "../app/atlas/solidField";
import {liverCapsule} from "../app/atlas/liverCapsule";
import {packMesh,buffers,unpackMesh} from "../app/atlas/meshPacket";

test("film slopes wrap on all three axes and filtered variance is recoverable",()=>{
 const data=surfaceVolume(),s=surfaceSlopes(),n=grainSize;
 assert.equal(s.length,4*n*n*n);
 assert.equal(s,surfaceSlopes());
 const height=(x:number,y:number,z:number)=>{
   const k=4*((x+n)%n+n*((y+n)%n+n*((z+n)%n)));
   return (.68*data[k]+.095*data[k+1]+.29*data[k+2])*1.2/255;
 };
 let variance=0,count=0;
 for(const x of [0,19,27,n-1])for(const y of [0,n-1,22])for(let z=0;z<n;z++){
   const expected=[height(x+1,y,z)-height(x-1,y,z),height(x,y+1,z)-height(x,y-1,z),height(x,y,z+1)-height(x,y,z-1)];
   const j=4*(x+n*(y+n*z));
   for(let k=0;k<3;k++)assert.ok(Math.abs(s[j+k]/255-.5-expected[k])<.002);
   const second=expected.reduce((a,b)=>a+b*b,0);
   assert.ok(Math.abs(s[j+3]/1020-Math.min(.25,second))<.0005);
   variance+=second;count++;
 }
 assert.ok(variance/count>.004&&variance/count<.1);
});

test("the worker contact integral uses just positions and indices on a detached copy",()=>{
 const cylinder=new T.CylinderGeometry(1,1,8,16);
 const packet=packMesh(cylinder,["position"]);
 assert.equal(buffers(packet).length,2);
 const clone=structuredClone(packet,{transfer:buffers(packet)});
 const surface=unpackMesh(clone);
 assert.deepEqual(Object.keys(surface.attributes),["position"]);
 assert.deepEqual(surface.attributes.position.array,cylinder.attributes.position.array);
 assert.deepEqual(surface.index!.array,cylinder.index!.array);
 assert.ok(cylinder.attributes.normal.count>0&&cylinder.attributes.position.array.byteLength>0);
});

test("the liver presentation shell follows all three silhouettes and keeps the source intact",async()=>{
 const url=new URL("../public/assets/atlas/study/models/liver.glb",import.meta.url);
 const gltf=await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(url)).buffer,"");
 const source=(gltf.scene.children.find(o=>o.userData.partId==="liver") as T.Mesh).geometry;
 const xyz=source.attributes.position.array.slice();
 const budget=source.index!.count/3;
 assert.equal(liverCapsule(source,18000),undefined);
 assert.equal(liverCapsule(new T.BoxGeometry(),budget),undefined);
 for(const limit of [86000,budget]){
   const display=liverCapsule(source,limit);
   assert.ok(display&&display.index&&display.index.count<=3*limit);
   assert.deepEqual(source.attributes.position.array,xyz);
   const solid=closedSurface(display);
   assert.ok(solid);
   source.computeBoundingBox();
   const box=source.boundingBox!;
   for(const key of ["max","min"] as const)assert.ok(display.boundingBox![key].distanceTo(box[key])<3.2);
   const step=1.5,origin=box.min.clone().addScalar(-4.673*step);
   const [nx,ny,nz]=box.getSize(new T.Vector3()).toArray().map(k=>Math.ceil(k/step)+11);
   const grid={nx,ny,nz,step,origin};
   // Use a separate sampling pitch and offset. Evaluate the multipart source
   // per column rather than counting overlapping source pieces twice.
   const a=voxelMask({triangles:new Uint32Array(source.index!.array),xyz:new Float32Array(xyz)},grid);
   const b=voxelMask(solid,grid);
   const planes=[ny*nz,nx*nz,nx*ny].map(size=>new Uint8Array(size));
   let total=0,intersection=0;
   for(let j=0;j<a.length;j++){
     const v=a[j]+2*b[j];
     if(!v)continue;
     const x=j%nx,y=Math.floor(j/nx)%ny,z=Math.floor(j/(nx*ny));
     planes[0][y+ny*z]|=v;planes[1][x+nx*z]|=v;planes[2][x+nx*y]|=v;
     total++;if(v===3)intersection++;
   }
   assert.ok(intersection/total>.978);
   for(const plane of planes)assert.ok(plane.filter(k=>k===3).length/plane.filter(Boolean).length>.98);
   const x=new T.Vector3(),y=x.clone(),z=x.clone();
   let volume=0;
   for(let i=0;i<solid.triangles.length;i+=3){
     x.fromArray(solid.xyz,solid.triangles[i]*3);
     y.fromArray(solid.xyz,solid.triangles[i+1]*3);
     z.fromArray(solid.xyz,solid.triangles[i+2]*3);
     volume+=x.dot(y.cross(z))/6;
   }
   assert.ok(volume>0,"outside faces must point away from the volume");
 }
});
