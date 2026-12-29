import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData,Part} from "../app/atlas/catalog";
import {longBone} from "../app/atlas/longBone";
import {buildSectionGeometry} from "../app/atlas/sectionGeometry";
import {sectionMaterial,sectionTissue} from "../app/atlas/sectionTissue";
import {sectionRelief} from "../app/atlas/sectionRelief";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
const skeleton=async()=>{
 const bytes=readFileSync(new URL("models/skeleton.glb",root));
 return (await new GLTFLoader().parseAsync(
   bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer,""
 )).scene;
};
const model=skeleton();
async function bone(p:Part){
 return ((await model).getObjectByName(p.id) as T.Mesh).geometry as T.BufferGeometry;
}

function sampler(p:Part){
 const frame=sectionMaterial(p),field=longBone(p,frame.span)!;
 const point=new T.Vector3(),origin=new T.Vector3(...p.center);
 return (v:T.Vector3)=>{
   const a=frame.orient(point.copy(v).sub(origin));
   return field.sample(a.x,a.y,a.z);
 };
}

// Integrate the real triangles in the cap, independently of the stations
// used by the sampler. A box centre would miss both diaphyses.
function cross(g:T.BufferGeometry,p:Part,fraction:number){
 const y=p.center[1]+p.size[1]*(fraction-.5);
 const plane=new T.Plane(new T.Vector3(0,1,0),-y);
 const cap=buildSectionGeometry(g,plane)!;
 assert.ok(cap,p.id+" "+fraction);
 const pos=cap.attributes.position,idx=cap.index?.array;
 const center=new T.Vector3(),face=new T.Triangle(),v=new T.Vector3();
 let area=0;
 for(let i=0;i<(idx?.length??pos.count);i+=3){
   face.setFromAttributeAndIndices(pos,idx?.[i]??i,idx?.[i+1]??i+1,idx?.[i+2]??i+2);
   const w=face.getArea();
   center.addScaledVector(face.getMidpoint(v),w);area+=w;
 }
 return {cap,plane,center:center.divideScalar(area)};
}

test("register only the measured long bones in their native frame",()=>{
 const p=part("femur-l");
 for(const other of [part("femur-r"),part("humerus-r"),part("scaphoid-r"),
   {...p,center:[0,0,0] as Part["center"]},{...p,file:"other"}]){
   assert.equal(longBone(other,42),undefined);
 }
 assert.equal(longBone(p,0),undefined);
 assert.equal(longBone(p,NaN),undefined);
});

for(const id of ["humerus-l","femur-l"]){
 const p=part(id);
 test(id+" marrow follows the curved shaft, stays inside the cortex and fades at both ends",async()=>{
   const g=await bone(p),sample=sampler(p),v=new T.Vector3(),w=new T.Vector3();
   const centers:T.Vector3[]=[];
   for(const t of [.082,.186,.236,.303,.377,.433,.50,.573,.611,.661,.737,.785,.844,.907]){
     const {cap,center}=cross(g,p,t);
     const {shaft,marrow,cortex}=sample(center);
     assert.ok(Math.abs(shaft-marrow)<1e-7&&cortex===0);
     if(t<.12||t>.82){
       const m=sample(center);
       assert.equal(shaft,0);
       m.paint(151,78,36,114);
       assert.deepEqual([m.r,m.g,m.b,m.h],[151,78,36,114]);
       assert.equal(m.density(-.654,.23),-.654);
       continue;
     }
     const central=t>.30&&t<.67;
     if(central){
       assert.equal(marrow,1);
       centers.push(center);
     }else assert.ok(marrow>0&&marrow<1);
     const pos=cap.attributes.position;
     for(let i=0;i<pos.count;i++){
       v.fromBufferAttribute(pos,i);
       assert.equal(sample(v).marrow,0,"marrow reaches the exterior");
       if(!central)continue;
       assert.equal(sample(w.lerpVectors(center,v,.29)).marrow,1);
       assert.ok(sample(w.lerpVectors(center,v,.82)).cortex>.98);
     }
   }
   const middle=centers[Math.floor(centers.length/2)];
   assert.ok(sample(new T.Vector3(...p.center)).marrow===0);
   assert.ok(middle.distanceTo(new T.Vector3(...p.center))>8);
   const line=new T.Line3(centers[0],centers[centers.length-1]);
   assert.ok(middle.distanceTo(line.closestPointToPoint(middle,true,v))>1);
 });
 test(id+" consistent cross-cut pigmentation and volumetric material transitions",async()=>{
   const g=await bone(p),{cap,center}=cross(g,p,.5),sample=sampler(p);
   const position=cap.attributes.position,v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
   let warm=0,cool=0,channels=0,deepest=0,shallowest=1;
   for(let i=0;i<position.count;i++){
     const surface=v.fromBufferAttribute(position,i);
     const soft=sample(a.lerpVectors(center,surface,.26));
     soft.paint(140,90,62,83);
     const atFront=soft.density(1,.12),atBack=soft.density(-1,.60);
     assert.ok(atFront<0&&atBack>0,"filled marrow below the visible recess");
     assert.ok(soft.lobule>=-1&&soft.lobule<=1);
     warm+=soft.r-soft.b;
     const transition=.12-.48*atFront/(atBack-atFront);
     deepest=Math.max(deepest,transition);shallowest=Math.min(shallowest,transition);
     const thick=sample(b.lerpVectors(center,surface,.79));
     assert.equal(thick,soft,"reuse scratch state");
     thick.paint(140,90,62,83);cool+=thick.r-thick.b;
     assert.ok(thick.density(-1,.17)>0);
     // Evaluate the first point again after the second one. No state from
     // another angle, cap, or depth may affect the result.
     assert.equal(sample(a).density(1,.12),atFront);
     channels++;
   }
   assert.ok(warm/channels>cool/channels+55);
   assert.ok(deepest-shallowest>.085);
 });
}

// End-to-end: the geometry itself, independently of its colour map, must
// recede farther into the filling than into the surrounding compact bone.
for(const id of ["humerus-l","femur-l"]){
 test(id+" open sections carry the same shaft through transverse, oblique and long cuts",async()=>{
   const p=part(id),g=await bone(p),sample=sampler(p),{center}=cross(g,p,.5);
   const directions=[
     new T.Vector3(0,1,0),new T.Vector3(.49,.70,.62),
     new T.Vector3(0,id==="humerus-l"?-.095:.015,1)
   ];
   const point=new T.Vector3();
   for(const direction of directions){
     const plane=new T.Plane().setFromNormalAndCoplanarPoint(direction.normalize(),center);
     const cap=buildSectionGeometry(g,plane)!;
     const tissue=sectionTissue(cap,p,320)!;
     cap.setAttribute("uv",new T.BufferAttribute(tissue.uv,2));
     const mesh=sectionRelief(cap,p,tissue,plane,[g],true);
     assert.ok(mesh);
     const {position,uv}=mesh.attributes;
     const count=[0,0],recess=[0,0],hue=[0,0];
     for(let j=0;j<position.count;j++){
       point.fromBufferAttribute(position,j);
       const d=plane.distanceToPoint(point);
       assert.ok(d>=-.0002);
       const {marrow,cortex}=sample(plane.projectPoint(point,point));
       const k=marrow>.96?1:cortex>.96?0:-1;
       if(k<0)continue;
       const x=Math.floor(uv.getX(j)*tissue.width),y=Math.floor(uv.getY(j)*tissue.height);
       const a=4*(x+y*tissue.width);
       count[k]++;recess[k]+=d;hue[k]+=tissue.pixels[a]-tissue.pixels[a+2];
     }
     assert.ok(count[0]>80&&count[1]>80);
     assert.ok(recess[1]/count[1]>recess[0]/count[0]+.15,"the marrow has geometric depth");
     assert.ok(hue[1]/count[1]>hue[0]/count[0]+50,"the yellow material follows the shaft");
   }
 });
}
