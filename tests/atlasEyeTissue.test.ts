import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {EyeModel} from "../app/atlas/porcine/EyeModel";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";
import {rimAngle} from "../app/atlas/porcine/eyeAnatomy";
import {seam,smooth} from "../app/atlas/porcine/eyeGeometry";

test("the same native displacement carries both outer vessel trees and returns the original tube normals",()=>{
 const model=new EyeModel(),m=model.optics;
 const pose={open:0,incised:0,gel:0,lens:0,lift:0};
 const all:T.Mesh[]=[];
 model.root.traverse(x=>{if(x instanceof T.Mesh)all.push(x)});
 try{
  model.update(pose);
  const layers=all.filter(x=>x.material===m.sclera||x.material===m.vein||x.material===m.capillary);
  assert.equal(layers.length,6);
  const rest=layers.map(x=>x.geometry.clone());
  try{
   model.update({...pose,incised:1});
   for(const [j,x] of layers.entries()){
    const {position:p,normal:n}=x.geometry.attributes,old=rest[j].attributes.position;
    const sign=x.parent===model.front?1:-1;
    let moving=0;
    for(let i=0;i<p.count;i++){
     const a=Math.atan2(old.getY(i)/.965,old.getX(i)),z=old.getZ(i);
     const sector=smooth((Math.cos(a-rimAngle)-.81)/.184);
     const dz=sign*sector*smooth(1-Math.abs(z-seam(a))*4.1)*(.074+.007*Math.sin(9*a));
     assert.ok(Math.abs(p.getZ(i)-z-dz)<2e-7);
     if(Math.abs(dz)>.014){
      moving++;
      assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5);
     }
    }
    assert.ok(moving>24);
   }
   model.update({...pose,incised:1,open:.41});model.update(pose);
   for(const [j,x] of layers.entries())for(const name of ["position","normal","color"]){
    assert.deepEqual(x.geometry.attributes[name]?.array,rest[j].attributes[name]?.array);
   }
  }finally{for(const g of rest)g.dispose()}
 }finally{
  for(const mesh of all)mesh.geometry.dispose();
  for(const material of Object.values(m))material.dispose();
 }
});

test("the free end uses the nerve's physical rim and has no collapsed triangles",()=>{
 const eye=new EyeVolume();
 try{
  const [tube,tip]=eye.base.filter(x=>x.id==="nerve").map(x=>x.geometry);
  const p=tube.attributes.position,q=tip.attributes.position;
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),direction=a.clone();
  for(let j=0;j<34;j++){
   assert.ok(a.fromBufferAttribute(p,p.count-1-j).distanceTo(b.fromBufferAttribute(q,j))<1e-6);
  }
  const ix=tip.index!;
  for(let k=0;k<ix.count;k+=3){
   a.fromBufferAttribute(q,ix.getX(k));
   b.fromBufferAttribute(q,ix.getX(k+1));c.fromBufferAttribute(q,ix.getX(k+2));
   b.sub(a).cross(c.sub(a));
   assert.ok(b.lengthSq()>1e-14);
   if(k===0)direction.copy(b).normalize();
   assert.ok(b.normalize().dot(direction)>.999);
  }
 }finally{eye.dispose()}
});

test("a transparent corneal section stays registered to the shared optical film after a renderer switch",()=>{
 const eye=new EyeVolume(),plane=new T.Plane(new T.Vector3(.33,.91,.085).normalize(),-.015);
 const {positive,negative}=eye.faces(plane);
 try{
  const outer=eye.base.find(s=>s.id==="cornea"&&s.primary)!;
  const edge=positive.find(s=>s.id==="cornea")!;
  assert.equal(edge.material,negative.find(s=>s.id==="cornea")!.material);
  assert.ok(edge.material.transparent&&!edge.material.depthWrite&&edge.material.opacity<.36);
  const fields=new Set<T.Texture>();
  for(const s of [outer,edge,...eye.base.filter(x=>x.id==="lens"||x.id==="gel")]){
   const {vertexShader,fragmentShader}=T.ShaderLib.physical;
   const shader={vertexShader,fragmentShader,uniforms:{}} as Parameters<T.Material["onBeforeCompile"]>[0];
   s.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
   assert.match(shader.vertexShader,/eyePoint=position/);
   assert.doesNotMatch(shader.fragmentShader,/gl_FragCoord/);
   assert.ok(shader.uniforms.eyeGrain.value instanceof T.Data3DTexture);
   fields.add(shader.uniforms.eyeGrain.value);
   if(s.id==="lens"){
    assert.equal(shader.uniforms.equatorZ.value,.435);
    assert.match(shader.fragmentShader,/material.thickness=clamp\(chord/);
    assert.match(shader.fragmentShader,/max\(material.roughness,scatterWidth\)/);
   }
  }
  assert.equal(fields.size,1);
  const positions=edge.geometry.attributes.position.array.slice();
  for(const mode of ["cpu","gpu","cpu"] as const){
   eye.prepare(mode);eye.setOpen(true);
   assert.deepEqual(edge.geometry.attributes.position.array,positions);
  }
 }finally{
  for(const s of [...positive,...negative])s.geometry.dispose();
  eye.dispose();
 }
});

test("suspensory fibres meet the lens at varied positions and keep their three-dimensional attachment",()=>{
 const eye=new EyeVolume();
 try{
  const fibre=eye.base.find(s=>s.material.name==="zonule")!;
  const lens=eye.base.find(s=>s.id==="lens")!;
  assert.ok(fibre&&lens);
  const p=fibre.geometry.getAttribute("position");
  const radius=new T.Vector3(),sample=new T.Vector3();
  let low=1,high=0;
  const stride=7*5;
  assert.equal(p.count,92*stride);
  for(let i=0;i<p.count;i+=stride){
   radius.setScalar(0);
   for(let j=0;j<4;j++)radius.add(sample.fromBufferAttribute(p,i+j));
   radius.multiplyScalar(.25);
   const h=radius.z-.435;
   const boundary=(radius.x/.433)**2+(radius.y/(.433*.977))**2+(h/(h>0?.261:.292))**2;
   assert.ok(Math.abs(boundary-1)<.006,String(boundary));
   low=Math.min(low,h);high=Math.max(high,h);
  }
  assert.ok(high-low>.06);
 }finally{eye.dispose()}
});
