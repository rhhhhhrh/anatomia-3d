import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData,Vec3} from "../app/atlas/catalog";
import {airway,initialCut,specimenFor} from "../app/atlas/dissection";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {splitSectionGeometry} from "../app/atlas/sectionGeometry";
import {cutSpecimen,sectionBuffers,type CutRequest} from "../app/atlas/sectionJob";
import {sectionPlane} from "../app/atlas/sectionPose";
import {identifyRegion,region} from "../app/atlas/sectionRegions";

const study=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",study),"utf8")) as IndexData;
const part=parts.find(p=>p.id==="lung-r-upper")!;
async function load(id:string){
  const file=parts.find(p=>p.id===id)!.file;
  const bytes=readFileSync(new URL("models/"+file+".glb",study));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer,"");
  return (scene.getObjectByName(id) as T.Mesh).geometry;
}
const prepared=Promise.all([load(part.id),load(airway)]).then(([organ,bronchus])=>{
  const plane=sectionPlane(organ,initialCut(specimenFor(part.id)!));
  const input:CutRequest={part,normal:plane.normal.toArray() as Vec3,constant:plane.constant,
    surfaces:{[part.id]:packMesh(organ),[airway]:packMesh(bronchus)},resolution:300};
  const {result}=cutSpecimen(input);
  assert.ok(result?.relief);
  const transfer=sectionBuffers(result);
  const copy=structuredClone(result,{transfer});
  assert.equal(result.finish.regions!.codes.byteLength,0);
  return {input,plane,organ,result:copy};
});

test("the oblique lung section opens real bronchi with rear walls on both sides",async()=>{
  const {plane,organ,result}=await prepared;
  const unlit=new T.MeshBasicMaterial({side:T.DoubleSide});
  const ray=new T.Raycaster(),n=plane.normal;
  const sealed=new T.Mesh(splitSectionGeometry(organ,plane)!.cap,unlit);
  const cap=new T.Mesh(unpackMesh(result.cap),unlit);
  const relief=new T.Mesh(unpackMesh(result.relief!),unlit);
  const duct=result.layers.find(p=>p.id===airway)!;
  const walls=[duct.positive,duct.negative].map(m=>new T.Mesh(unpackMesh(m),unlit));
  // Fixed samples inside three different branches, in the original atlas frame.
  for(const [x,z] of [[-34,86],[-42,93],[-50,69],[-49,97],[-44,74],[-38,78],
    [-55,64],[-56,98],[-47,108],[-69,97],[-45,116],[-42,124]]){
    const sample=new T.Vector3(x,-(n.x*x+n.z*z+plane.constant)/n.y,z);
    ray.set(sample.clone().addScaledVector(n,-2),n);
    assert.ok(ray.intersectObject(sealed).length,"a solid section would cover the opening");
    assert.equal(ray.intersectObject(cap).length,0);
    assert.equal(ray.intersectObject(relief).length,0);
    for(const [i,wall] of walls.entries()){
      ray.set(sample,n.clone().multiplyScalar(i?-1:1));
      const hit=ray.intersectObject(wall)[0];
      assert.ok(hit&&hit.distance>.55&&hit.distance<6,"the opening leads into a 3D tube");
    }
  }
});

test("the transferred tissue map gives paired annotations the same anatomical label",async()=>{
  const {plane,result}=await prepared;
  const grid=result.finish.regions!;
  assert.equal(grid.codes.length,grid.nx*grid.ny);
  const offset=(axis:Vec3)=>{const u=new T.Vector3(...axis);return u.multiplyScalar(1/u.lengthSq())};
  for(const [code,label] of [[region.lung,"肺组织"],[region.bronchial,"支气管壁"]] as const){
    const i=grid.codes.indexOf(code);
    assert.ok(i>=0);
    const p=new T.Vector3(...grid.origin).addScaledVector(offset(grid.u),i%grid.nx).addScaledVector(offset(grid.v),Math.floor(i/grid.nx));
    for(const side of [-.3,.3])assert.equal(identifyRegion(grid,p.clone().addScaledVector(plane.normal,side)),label);
  }
  assert.equal(identifyRegion(grid,new T.Vector3(1e6,2e6,3e6)),"切面对应点");
  assert.equal(identifyRegion(undefined,new T.Vector3()),"切面对应点");
});

test("a lung section never invents a branch when the linked mesh is missing",async()=>{
  const {input}=await prepared;
  assert.deepEqual(cutSpecimen({...input,surfaces:{[part.id]:input.surfaces[part.id]}}),{issue:"resource"});
});
