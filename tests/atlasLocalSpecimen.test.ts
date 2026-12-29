import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import type {IndexData,Vec3} from "../app/atlas/catalog";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {sectionPlane} from "../app/atlas/sectionPose";
import {cutSpecimen} from "../app/atlas/sectionJob";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
const examples:[string,Vec3][]=[
 ["fish-muscle",[22.26,32.10,-8.40]],["bird-breast",[-28.03,-29.39,6.90]],
 ["locust-muscle",[-47.80,9.91,0]],["frog-liver",[-12.06,4.74,9.53]]
];
const directions:Vec3[]=[[1,0,0],[0,1,0],[0,0,1],[.8,.55,.33],[-.43,.77,.49],[.28,-.5,1]];
async function sourceMesh(id:string):Promise<T.BufferGeometry>{
 const data=readFileSync(new URL("models/"+part(id).file+".glb",root));
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(data).buffer,"");
 const mesh=scene.children.find(child=>child.userData.partId===id);
 assert.ok(mesh instanceof T.Mesh,id);
 return mesh.geometry;
}

// Permute both the vertex table and the triangle order without changing
// any surface positions, triangle orientation or associated vertex colours.
function permute(g:T.BufferGeometry){
 const changed=g.clone(),n=g.attributes.position.count;
 for(const [name,a] of Object.entries(g.attributes)){
  const out=changed.attributes[name].array,w=a.itemSize;
  for(let i=0;i<n;i++)for(let j=0;j<w;j++)out[i*w+j]=a.array[(n-1-i)*w+j];
 }
 const indices=g.index!.array,flipped:number[]=[];
 for(let i=indices.length-3;i>=0;i-=3){
  for(let k=0;k<3;k++)flipped.push(n-1-indices[i+k]);
 }
 return changed.setIndex(flipped);
}

for(const [id,center] of examples){
 test(id+" retains one native component independently of export order",async()=>{
  const g=await sourceMesh(id),reordered=permute(g);
  const original=g.clone(),n=g.attributes.position.count;
  let disposed=false;
  g.addEventListener("dispose",()=>{disposed=true});
  // Trace every output vertex back to the source, including interleaved
  // byte channels that would lose precision if converted through floats.
  g.setAttribute("sourceId",new T.Uint32BufferAttribute(Uint32Array.from({length:n},(_,i)=>i),1));
  const extra=Uint8Array.from({length:n*3},(_,i)=>(i*17)%256);
  g.setAttribute("extra",new T.InterleavedBufferAttribute(new T.InterleavedBuffer(extra,3),2,1,true));
  const local=localSpecimen(id,g),again=localSpecimen(id,reordered);
  assert.ok(local&&again);
  assert.notEqual(g,local);
  assert.ok(local.boundingBox!.getCenter(new T.Vector3()).distanceTo(new T.Vector3(...center))<.03);
  assert.ok(local.boundingBox!.equals(again.boundingBox!));
  assert.equal(local.index!.count,again.index!.count);
  assert.ok(local.index!.count<g.index!.count);
  const trace=local.attributes.sourceId.array;
  for(const [name,a] of Object.entries(original.attributes)){
   const b:T.BufferAttribute|T.InterleavedBufferAttribute=local.getAttribute(name);
   assert.deepEqual(g.attributes[name].array,a.array);
   assert.notEqual(b.array.buffer,g.attributes[name].array.buffer);
   assert.equal(b.normalized,a.normalized);
   assert.equal(b.array.constructor,a.array.constructor);
   for(let i=0;i<trace.length;i++)for(let j=0;j<a.itemSize;j++){
    assert.equal(b.array[i*b.itemSize+j],a.array[trace[i]*a.itemSize+j]);
   }
  }
  assert.ok(local.attributes.extra.normalized);
  for(let i=0;i<trace.length;i++)for(let j=0;j<2;j++){
   assert.equal(local.attributes.extra.array[i*2+j],extra[trace[i]*3+1+j]);
  }
  const keep=new Set(trace);
  assert.deepEqual(Array.from(local.index!.array,k=>trace[k]),Array.from(g.index!.array).filter(k=>keep.has(k)));
  assert.deepEqual(g.index!.array,original.index!.array);
  local.dispose();again.dispose();
  assert.equal(disposed,false);
 });

 test(id+" gives two nonempty halves and a registered texture along three axes and three obliques",async()=>{
  const g=localSpecimen(id,await sourceMesh(id))!;
  const surfaces={[id]:packMesh(g)};
  for(const normal of directions){
   const plane=sectionPlane(g,{normal,axis:"line",fraction:.5});
   const reply=cutSpecimen({part:part(id),surfaces,normal:plane.normal.toArray(),constant:plane.constant,resolution:96});
   assert.ok(reply.result,id+" "+normal.join(","));
   const {layers,cap,finish}=reply.result;
   assert.ok(layers[0].positive.index?.length&&layers[0].negative.index?.length);
   const {position,uv}=unpackMesh(cap).attributes;
   assert.ok(cap.index?.length&&position.count===uv.count);
   const point=new T.Vector3();
   for(let i=0;i<position.count;i++){
    assert.ok(Math.abs(plane.distanceToPoint(point.fromBufferAttribute(position,i)))<.0001);
    assert.ok(uv.getX(i)>0&&uv.getX(i)<1&&uv.getY(i)>0&&uv.getY(i)<1);
   }
   assert.equal(finish.pixels.length,finish.width*finish.height*4);
   assert.match(finish.label,id==="frog-liver"?/肝切面/:/肌肉切面/);
  }
 });
}

test("ordinary IDs pass through, while missing, ambiguous, open and malformed local shells fail closed",async()=>{
 const id="locust-muscle",source=await sourceMesh(id);
 assert.equal(localSpecimen("heart",source),source);
 assert.equal(localSpecimen(id,new T.BufferGeometry()),undefined);
 const native=localSpecimen(id,source)!;
 assert.equal(localSpecimen(id,native.clone().translate(90,0,0)),undefined);
 assert.equal(localSpecimen(id,mergeGeometries([native,native.clone()])),undefined);
 const open=native.clone().setIndex(Array.from(native.index!.array).slice(3));
 assert.equal(localSpecimen(id,open),undefined);
 // Keep every extremum and the closed topology, but collapse the middle.
 const collapsed=native.clone(),pos=collapsed.attributes.position;
 const {min,max}=native.boundingBox!,mid=.5*(min.y+max.y);
 for(let i=0;i<pos.count;i++){
  const y=pos.getY(i);
  if(y>min.y&&y<max.y)pos.setY(i,mid+.16*(y-mid));
 }
 collapsed.computeBoundingBox();
 assert.ok(collapsed.boundingBox!.equals(native.boundingBox!));
 assert.equal(localSpecimen(id,collapsed),undefined);
 const invalid=native.clone();
 invalid.index!.setX(0,invalid.attributes.position.count);
 assert.equal(localSpecimen(id,invalid),undefined);
 const missing=native.clone();
 missing.attributes.position.setY(1,NaN);
 assert.equal(localSpecimen(id,missing),undefined);
 assert.equal(localSpecimen(id,native.toNonIndexed()),undefined);
});
