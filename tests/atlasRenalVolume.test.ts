import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {alignedCut,initialCut,renalTract,specimenFor,type CutLine} from "../app/atlas/dissection";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {branchVolume} from "../app/atlas/branchVolume";
import {closedSurface,splitSectionGeometry} from "../app/atlas/sectionGeometry";
import {cutSpecimen,type CutRequest} from "../app/atlas/sectionJob";
import {capsuleGrid} from "../app/atlas/porcine/renalCapsule";
import {renalMaterial} from "../app/atlas/renalTissue";
import {sectionMaterial,tissueNoise} from "../app/atlas/sectionTissue";
import {sectionPlane} from "../app/atlas/sectionPose";
import {distanceTo,trilinear,voxelMask} from "../app/atlas/solidField";

const study=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",study),"utf8")) as IndexData;
const part=parts.find(p=>p.id==="kidney-l")!;
const specimen=specimenFor(part.id)!;
const bytes=readFileSync(new URL("models/"+part.file+".glb",study));
const models=new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer,"")
 .then(({scene})=>({
   organ:(scene.getObjectByName(part.id) as T.Mesh).geometry,
   tract:(scene.getObjectByName(renalTract) as T.Mesh).geometry
 }));
const unlit=new T.MeshBasicMaterial({side:T.DoubleSide});
const ray=new T.Raycaster();
function inside(m:T.Mesh,p:T.Vector3){
  ray.set(p,new T.Vector3(.3167,-.1702,.9748).normalize());
  return ray.intersectObject(m).length%2===1;
}
async function request(cut:CutLine){
  const {organ,tract}=await models;
  const plane=sectionPlane(organ,cut);
  const input:CutRequest={part,normal:cut.normal,constant:plane.constant*new T.Vector3(...cut.normal).length(),
   surfaces:{[part.id]:packMesh(organ),[renalTract]:packMesh(tract)},resolution:224};
  return {plane,input,organ};
}

test("sample-centred winding counts shared edges once and respects a cropped volume",()=>{
  const cube=closedSurface(new T.BoxGeometry(4,4,4))!;
  const grid={origin:new T.Vector3(-3.5,-3.5,-3.5),step:1,nx:8,ny:8,nz:8};
  const inside=voxelMask(cube,grid);
  for(let j=0;j<inside.length;j++){
    const x=j%8,y=(j>>3)%8,z=j>>6;
    assert.equal(inside[j],+([x,y,z].every(q=>q>=2&&q<=5)));
  }
  const cut=voxelMask(cube,{...grid,nz:4,origin:new T.Vector3(-3.5,-3.5,-.5)});
  assert.deepEqual(cut,inside.slice(3*64,7*64));
  const d=trilinear(distanceTo(inside,grid,0),grid,-1);
  assert.equal(d(0,0,0),1.5);
  assert.equal(d(0,1,0),1);
  assert.equal(d(0,0,-1.5),.5);
  assert.equal(d(-10,0,0),-1);
  assert.ok(Math.abs(distanceTo(inside,grid,1)[0]-(Math.sqrt(12)-.5))<1e-5);
});

test("the inset is a closed shell strictly within both registered surfaces",async()=>{
  const {organ,tract}=await models;
  const volume=branchVolume(part.id,organ,tract);
  assert.ok(volume);
  const shell=closedSurface(volume.mesh);
  assert.ok(shell&&shell.triangles.length>30000);
  const tissue=new T.Mesh(organ,unlit),branch=new T.Mesh(tract,unlit),q=new T.Vector3();
  let checked=0;
  for(let i=0;i<shell.xyz.length;i+=3){
    q.fromArray(shell.xyz,i);
    assert.ok(volume.wall(q.x,q.y,q.z)>.86);
    assert.ok(volume.duct(q.x,q.y,q.z)>.10);
    if(i%51===0){
      assert.ok(inside(tissue,q)&&inside(branch,q),"native surfaces contain the wall");
      checked++;
    }
  }
  assert.ok(checked>420);
});

test("the default oblique section meets open branches on both halves, with real back walls",async()=>{
  const {plane,input,organ}=await request(initialCut(specimen));
  const {result}=cutSpecimen(input);
  assert.ok(result?.relief);
  const cap=new T.Mesh(unpackMesh(result.cap),unlit);
  const relief=new T.Mesh(unpackMesh(result.relief),unlit);
  const raw=splitSectionGeometry(organ,plane)!;
  const sealed=new T.Mesh(raw.cap,unlit);
  const walls=result.layers.find(m=>m.id===renalTract)!;
  const halves=[walls.positive,walls.negative].map(m=>new T.Mesh(unpackMesh(m),unlit));
  const n=plane.normal;
  for(const [x,y] of [[60,1067],[60,1054],[70,1053],[72,1034],[65,1035],[64,1013],[74,1013]]){
    const sample=new T.Vector3(x,y,-(n.x*x+n.y*y+plane.constant)/n.z);
    ray.set(sample.clone().addScaledVector(n,-2),n);
    assert.ok(ray.intersectObject(sealed).length);
    assert.equal(ray.intersectObject(cap).length,0);
    assert.equal(ray.intersectObject(relief).length,0);
    for(const [idx,wall] of halves.entries()){
      ray.set(sample,n.clone().multiplyScalar(idx?-1:1));
      const hit=ray.intersectObject(wall)[0];
      assert.ok(hit&&hit.distance>.55&&hit.distance<9,"interior continues behind the cut");
    }
  }
  // Tissue between adjacent branches remains solid.
  const x=77,y=1024;
  ray.set(new T.Vector3(x,y,-(n.x*x+n.y*y+plane.constant)/n.z).addScaledVector(n,-2),n);
  assert.ok(ray.intersectObject(cap).length&&ray.intersectObject(relief).length);
});

test("an intervening plane can separate two segments without cutting either one",async()=>{
  const {input,plane,organ}=await request(alignedCut("y",37));
  const {result}=cutSpecimen(input);
  assert.ok(result?.relief);
  const intact=splitSectionGeometry(organ,plane)!;
  assert.deepEqual(unpackMesh(result.cap).index!.array,intact.cap.index!.array);
  const walls=result.layers.find(m=>m.id===renalTract)!;
  for(const mesh of [walls.positive,walls.negative])assert.ok(mesh.index!.length>3000);
});

test("missing, open or shifted urinary sources cannot be drawn as a registered lumen",async()=>{
  const {input,organ}=await request(initialCut(specimen));
  const {tract}=await models;
  for(const invalid of [undefined,new T.PlaneGeometry(10,12),tract.clone().translate(1,2,-2)]){
    const surfaces:CutRequest["surfaces"]={[part.id]:packMesh(organ)};
    if(invalid)surfaces[renalTract]=packMesh(invalid);
    assert.deepEqual(cutSpecimen({...input,surfaces}),{issue:"resource"});
  }
});

test("the renal capsule is registered to the intact surface, including every branch's whole support",async()=>{
 const {organ}=await models,grid=capsuleGrid(organ);
 assert.ok(grid&&grid.count>=30&&grid.data.byteLength<2_000_000);
 const {nx,ny,nz,origin,step,data}=grid;
 const seeds=new Set<number>();
 const points=new Set<string>(),p=organ.attributes.position;
 for(let j=0;j<p.count;j++)points.add(new T.Vector3().fromBufferAttribute(p,j).toArray().join("/"));
 const t=new T.Vector3();
 for(let k=0;k<data.length;k+=8){
  if(!data[k+3]||seeds.has(data[k+3]))continue;
  seeds.add(data[k+3]);
  const q=new T.Vector3().fromArray(data,k),n=new T.Vector3().fromArray(data,k+4);
  assert.ok(points.has(q.toArray().join("/")));
  assert.ok(Math.abs(n.length()-1)<1e-5);
  const support=data[k+7],v=q.clone().sub(origin).divideScalar(step).floor();
  for(let z=v.z-3;z<=v.z+3;z++)for(let y=v.y-3;y<=v.y+3;y++)for(let x=v.x-3;x<=v.x+3;x++){
   if(t.set(x+.5,y+.5,z+.5).multiplyScalar(step).add(origin).distanceTo(q)>support+.5*Math.sqrt(3)*step-1.e-5)continue;
   assert.ok(x>=0&&x<nx&&y>=0&&y<ny&&z>=0&&z<nz);
   assert.equal(data[8*(x+nx*(y+ny*z))+3],data[k+3]);
  }
 }
 assert.equal(seeds.size,grid.count);
 assert.deepEqual(capsuleGrid(organ.clone())?.data,data);
 assert.equal(capsuleGrid(new T.BufferGeometry()),undefined);
});

test("renal rays track three different native fans and stop before the outer capsule",async()=>{
 const {organ,tract}=await models,volume=branchVolume(part.id,organ,tract);
 assert.ok(volume);
 const {span,orient}=sectionMaterial(part),center=new T.Vector3(...part.center);
 const field=renalMaterial(part,span,volume,tissueNoise)!;
 assert.ok(field);
 const at=(q:T.Vector3)=>{
  const v=orient(q.sub(center));
  return {...field(v.x,v.y,v.z,0,0,1)};
 };
 for(const [x,y,z,a,b,c] of [[60,1070,72,4,13,0],[77,1032,77,10,1,-1],[72,1032,77,8,-8,1]]){
  const axis=new T.Vector3(a,b,c).normalize(),side=new T.Vector3(b,-a,0).normalize();
  const along=(u:number,v:number)=>at(new T.Vector3(x,y,z).addScaledVector(axis,u).addScaledVector(side,v));
  let longitudinal=0,transverse=0,count=0;
  for(let i=4;i<=14;i++)for(let j=-10;j<10;j++){
   const p=along(i,j*.1),q=along(i+.5,j*.1),r=along(i,j*.1+.5);
   if(Math.min(p.core,q.core,r.core)<.81)continue;
   longitudinal+=Math.abs(p.fibre-q.fibre);
   transverse+=Math.abs(p.fibre-r.fibre);count++;
  }
  assert.ok(count>=65&&transverse>4*longitudinal&&transverse>count*.12);
 }
 const p=organ.attributes.position;
 for(let i=0;i<p.count;i+=13){
  const q=at(new T.Vector3().fromBufferAttribute(p,i));
  assert.equal(q.core,0);assert.equal(q.papilla,0);
 }
});
