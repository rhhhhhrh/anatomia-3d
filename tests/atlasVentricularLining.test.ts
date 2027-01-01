import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {closedSurface} from "../app/atlas/sectionGeometry";
import {buildCavitySection} from "../app/atlas/cavitySection";
import {markVessels} from "../app/atlas/sectionVessels";
import {prepareShells} from "../app/atlas/specimenShell";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {ventricularDomains,ventricularLining} from "../app/atlas/ventricularLining";

const V=T.Vector3;
const root=new URL("../public/assets/atlas/study/models/",import.meta.url);
async function native(file:string){
 const buf=readFileSync(new URL(file+".glb",root));
 const gltf=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength) as ArrayBuffer,"");
 return (id:string)=>(gltf.scene.getObjectByName(id) as T.Mesh).geometry;
}
const chambers=["ventricle-l","ventricle-r"];
const sides=new T.MeshBasicMaterial({side:T.DoubleSide});
// Independent probes strictly inside the source cast and one registered
// muscle. Each overlaps two positive shells. The old union gave a hole.
const muscle=[
 [new V(44.8,1214.1,143),new V(63,1206,121.2)],
 [new V(32.2,1198.7,164.6),new V(24,1184.1,142.8),new V(19.4,1231,136.2)]
];
const space=[new V(32.2,1219.4,111.6),new V(3,1214.4,144.7)];
const direction=new V(.341,.525,.881).normalize();
function winding(g:T.BufferGeometry,p:T.Vector3){
 const hits=new T.Raycaster(p,direction).intersectObject(new T.Mesh(g,sides));
 return hits.reduce((sum,h)=>sum+Math.sign(h.face!.normal.dot(direction)),0);
}
function verifyConnected(g:T.BufferGeometry,expectPockets=false){
 const closed=closedSurface(g);assert.ok(closed);
 const tri=closed.triangles,roots=Int32Array.from({length:g.attributes.position.count},(_,i)=>i);
 function find(i:number){
  while(roots[i]!==i){roots[i]=roots[roots[i]];i=roots[i]}
  return i;
 }
 for(let i=0;i<tri.length;i+=3){
  const k=find(tri[i]);roots[find(tri[i+1])]=k;roots[find(tri[i+2])]=k;
 }
 const groups=new Map<number,number>();
 const a=new V(),b=new V(),c=new V();
 for(let i=0;i<tri.length;i+=3){
  const k=find(tri[i]);
  a.fromArray(closed.xyz,3*tri[i]).sub(closed.center);
  b.fromArray(closed.xyz,3*tri[i+1]).sub(closed.center);
  c.fromArray(closed.xyz,3*tri[i+2]).sub(closed.center);
  groups.set(k,(groups.get(k)??0)+a.dot(b.cross(c))/6);
 }
 // The three chambers beyond the cusps are present only with valves.
 assert.equal(groups.size,expectPockets?4:1);
 for(const vol of groups.values())assert.ok(vol>350,"isolated fragment or detached solid");
 for(const name of ["position","normal","color"])assert.ok(g.attributes[name].array.every(Number.isFinite));
}

test("ventricular voids retain the five papillary solids at both drawing budgets",async()=>{
 const [heart,body]=await Promise.all([native("heart"),native("thorax")]);
 const raw=chambers.map(id=>heart(id)),snapshots=raw.map(g=>packMesh(g));
 const wall=body("heart");
 for(const compact of [true,false]){
  const models=chambers.map((id,i)=>ventricularLining(id,raw[i],compact)!);
  for(const [i,g] of models.entries()){
   assert.ok(g);verifyConnected(g);
   assert.ok(g.index!.count/3<(compact?26000:62000));
   assert.equal(winding(raw[i],space[i]),1);
   assert.equal(winding(g,space[i]),1);
   for(const p of muscle[i]){
    assert.equal(winding(raw[i],p),2);
    assert.equal(winding(g,p),0);
   }
   for(const point of [...muscle[i],space[i]]){
    const normal=new V(.192,.959,-.211).normalize();
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,point);
    const cap=buildCavitySection(wall,plane,models);
    assert.ok(cap);
    const hits=new T.Raycaster(point.clone().addScaledVector(normal,-6),normal).intersectObject(new T.Mesh(cap,sides));
    assert.equal(hits.length>0,point!==space[i],"papillary cut or true empty chamber at "+point.toArray().join());
    cap.dispose();
   }
   assert.deepEqual(packMesh(raw[i]),snapshots[i]);
  }
 }
});

test("unregistered, modified or open shells do not acquire an inferred endocardium",async()=>{
 const heart=await native("heart"),left=heart(chambers[0]);
 assert.ok(ventricularDomains(chambers[0],left));
 assert.equal(ventricularDomains(chambers[1],left),undefined);
 assert.equal(ventricularDomains("heart",left),undefined);
 const shifted=unpackMesh(packMesh(left)).translate(0,0,4);
 assert.equal(ventricularLining(chambers[0],shifted,false),undefined);
 const open=left.clone();open.setDrawRange(3,open.index!.count-3);
 assert.equal(ventricularLining(chambers[0],open,true),undefined);
});

test("registered valve leaflets enter the cut, not the layer list, and receive local end-on pigment",async()=>{
 const [heart,body]=await Promise.all([native("heart"),native("thorax")]);
 const valves=[
  ["mitral",0,new V(17.71,1223.85,103.56)],
  ["tricuspid",1,new V(-14.33,1225.63,135.6)],
  ["aortic-valve",0,new V(14.15,1238.98,109.79)],
  ["pulmonary-valve",1,new V(31.06,1249.66,156.96)],
 ] as const;
 const wall=body("heart"),surfaces=Object.fromEntries([...chambers,...valves.map(row=>row[0])].map(id=>[id,packMesh(heart(id),["position"])]));
 surfaces.heart=packMesh(wall);
 const index=JSON.parse(readFileSync(new URL("../public/assets/atlas/study/index.json",import.meta.url),"utf8"));
 const parts=Object.fromEntries(index.parts.map((p:{id:string})=>[p.id,p]));
 for(const compact of [true,false]){
  const {display}=prepareShells({prepare:true,parts,surfaces,compact});
  assert.deepEqual(Object.keys(display).sort(),["heart",...chambers]);
  const pair=chambers.map(k=>unpackMesh(display[k]));
  for(const g of pair){
   verifyConnected(g,true);
   assert.ok(g.index!.count/3<(compact?44500:112000));
   assert.ok(g.attributes.valveSeat.array.some(v=>v>180));
  }
  const meshes=new Map(Object.entries(display).map(([id,s])=>[id,unpackMesh(s)]));
  for(const [key,side,point] of valves){
   assert.equal(winding(heart(key),point),1);
   assert.equal(winding(heart(chambers[side]),point),1);
   assert.equal(winding(pair[side],point),0);
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(direction,point);
   const cap=buildCavitySection(wall,plane,pair)!;
   assert.ok(cap);
   const ray=new T.Raycaster(point.clone().addScaledVector(direction,-8),direction);
   assert.ok(ray.intersectObject(new T.Mesh(cap,sides)).length,"cap includes "+key);
   const u=new V().crossVectors(direction,new V(0,1,0)).normalize().multiplyScalar(.18);
   const v=new V().crossVectors(direction,u),origin=point.clone().addScaledVector(u,-40).addScaledVector(v,-40);
   const pixels=new Uint8ClampedArray(81*81*4).fill(64);
   markVessels(meshes,plane)({width:81,height:81,origin,u,v,step:.18},pixels);
   const greens=pixels.filter((_,k)=>k%4===1);
   assert.ok(greens.some(g=>g>105)&&greens.some(g=>g===64),"spatially limited pigment "+key);
   cap.dispose();
  }
 }
});
