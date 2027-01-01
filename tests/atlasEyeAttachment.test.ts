import assert from "node:assert/strict";
import {after,test} from "node:test";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {buildSectionGeometry,closedSurface} from "../app/atlas/sectionGeometry";
import {EyeModel} from "../app/atlas/porcine/EyeModel";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";
import {opticSolid,sampleOpticCut} from "../app/atlas/porcine/opticNerve";
import {ry,rz} from "../app/atlas/porcine/eyeGeometry";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray} from "../app/atlas/porcine/Tray";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const V=T.Vector3,eye=new EyeVolume();
const [shaft,tip]=eye.base.filter(s=>s.id==="nerve").map(s=>s.geometry);
const walls=eye.base.filter(s=>s.primary&&s.id==="sclera").map(s=>new T.Mesh(s.geometry,s.material));
after(()=>eye.dispose());

function contact(p:T.Vector3){
 const hit=new T.Raycaster(new V(),p.clone().normalize()).intersectObjects(walls,false)[0];
 assert.ok(hit);
 return hit.distance-p.length();
}
test("all 95 fat lobules and the four closed bands have a real contact on the retained sclera",()=>{
 const fat=eye.base.find(s=>s.id==="fat")!.geometry;
 const p=fat.attributes.position,{count}=fat.userData.island;
 const q=new V(),low=new V(),high=new V();
 for(let k=0;k<95;k++){
  let bottom=Infinity,top=-Infinity;
  for(let i=k*count;i<(k+1)*count;i++){
   q.fromBufferAttribute(p,i);
   // Use the nominal shell to choose probes, then test actual triangles.
   const r=Math.hypot(q.x,q.y/ry,q.z/rz);
   const a=Math.atan2(q.y/ry,q.x),b=Math.asin(q.z/rz/r);
   const gap=r-1-(.006*Math.sin(3*a+b)+.0025*Math.cos(7*a+3*b))*Math.cos(b)**4;
   if(gap<bottom){bottom=gap;low.copy(q)}
   if(gap>top){top=gap;high.copy(q)}
  }
  const depth=contact(low);
  assert.ok(depth>0&&depth<.007,"contact of lobule "+k);
  assert.ok(contact(high)<-.004,"finite lobule "+k);
 }
 const bands=eye.base.filter(s=>s.id==="muscle");
 assert.equal(bands.length,4);
 for(const {geometry:g} of bands){
  assert.ok(closedSurface(g));
  const p=g.attributes.position;
  for(const row of [0,13,29,44]){
   assert.ok(contact(q.fromBufferAttribute(p,row*37+27))>0);
   assert.ok(contact(q.fromBufferAttribute(p,row*37+9))<0);
  }
 }
});

test("guided motion and free cutting share the same rear attachment triangles",()=>{
 const model=new EyeModel(),ids=["fat","muscle","nerve"];
 try{
  const source=eye.base.filter(s=>ids.includes(s.id!));
  const guided=model.rear.children.filter((child):child is T.Mesh<T.BufferGeometry,T.Material>=>
    child instanceof T.Mesh&&ids.includes(child.userData.structure));
  assert.equal(guided.length,source.length);
  for(const open of [0,1,0]){
   model.update({open,incised:open,gel:0,lens:0,lift:0});
   for(const [i,mesh] of guided.entries()){
    const {geometry:g,id}=source[i];
    assert.equal(mesh.userData.structure,id);
    assert.deepEqual(mesh.geometry.index!.array,g.index!.array);
    assert.deepEqual(mesh.geometry.attributes.color.array,g.attributes.color.array);
    const p=mesh.geometry.attributes.position,q=g.attributes.position;
    assert.equal(p.count,q.count);
    assert.ok(p.array.every((x,j)=>Math.abs(x-q.array[j])<1e-6));
   }
  }
 }finally{
  model.root.traverse(m=>{if(m instanceof T.Mesh)m.geometry.dispose()});
  for(const m of Object.values(model.optics))m.dispose();
 }
});

function rings(){
 const p=shaft.attributes.position,q=new V();
 return Array.from({length:51},(_,j)=>{
  const center=new V();
  for(let i=0;i<34;i++)center.add(q.fromBufferAttribute(p,j*35+i));
  return center.multiplyScalar(1/34);
 });
}

test("the nerve root meets the coat and its transported rings remain ordered through the tight bend",()=>{
 const p=shaft.attributes.position,q=new V(),v=new V(),centers=rings();
 for(let i=0;i<34;i++){
  const depth=contact(q.fromBufferAttribute(p,i));
  assert.ok(depth>0&&depth<.007);
  for(let j=1;j<centers.length;j++){
   const axis=new V().subVectors(centers[j],centers[j-1]).normalize();
   const du=q.fromBufferAttribute(p,35*j+i).sub(v.fromBufferAttribute(p,35*(j-1)+i));
   assert.ok(axis.dot(du)>.001);
  }
 }
 const solid=opticSolid(shaft,tip);
 try{
  assert.ok(closedSurface(solid));
  for(let i=0;i<84;i++){
   const normal=new V().setFromSphericalCoords(1,Math.acos(1-2*((i%23)+.5)/23),i*2.39996323);
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,centers[Math.min(i%55,49)]);
   const cap=buildSectionGeometry(solid,plane);
   assert.ok(cap,"ring section "+i);cap.dispose();
  }
 }finally{solid.dispose()}
});

function rim(g:T.BufferGeometry){
 const edges=new Set<string>(),ix=g.index!;
 for(let i=0;i<ix.count;i+=3)for(let j=0;j<3;j++){
  const a=ix.getX(i+j),b=ix.getX(i+(j+1)%3);
  if(!edges.delete(b+"/"+a))edges.add(a+"/"+b);
 }
 return [...edges].sort();
}
test("interior samples preserve the true section contour and register the lighter core on both faces",()=>{
 const plane=new T.Plane(new V(1,0,0),-.8);
 const solid=opticSolid(shaft,tip),bare=buildSectionGeometry(solid,plane)!;
 const {positive,negative}=eye.faces(plane);
 try{
  const before=rim(bare),p=bare.attributes.position.array.slice();
  sampleOpticCut(bare);
  assert.deepEqual(rim(bare),before);
  assert.deepEqual(bare.attributes.position.array.slice(0,p.length),p);
  const a=positive.find(s=>s.id==="nerve")!.geometry,b=negative.find(s=>s.id==="nerve")!.geometry;
  assert.deepEqual(a.attributes.position.array,bare.attributes.position.array);
  for(const key of ["color","position","uv"])assert.deepEqual(a.attributes[key].array,b.attributes[key].array);
  const axis=rings().reduce((a,b)=>Math.abs(a.x-.8)<Math.abs(b.x-.8)?a:b);
  const {position,color}=a.attributes;
  let light=0,core=0,edge=0,dark=0;
  for(let i=0;i<position.count;i++){
   assert.ok(Math.abs(position.getX(i)-.8)<1e-6);
   const d=Math.hypot(position.getY(i)-axis.y,position.getZ(i)-axis.z);
   if(d<.065){core++;light+=color.getY(i)}
   if(d>.107){edge++;dark+=color.getY(i)}
  }
  assert.ok(core>30&&edge>30&&light/core>1.24*dark/edge);
 }finally{
  for(const s of [...positive,...negative])s.geometry.dispose();
  solid.dispose();bare.dispose();
 }
});

test("a native eye file replays rear cuts, local marks and the original paired sections",async()=>{
 const db={} as Catalog,source=new Tray(),copy=new Tray();
 try{
  assert.ok(await source.add(new SpecimenDeck("pig-eye",db),true));
  source.mark(new V(1.294,-.06,-1),"末端");
  assert.ok(await source.cut(new T.Plane(new V(1,0,0),-.8),true));
  const file=JSON.parse(JSON.stringify(describe(source.state,"猪眼后部")));
  assert.ok(validFile(file));
  await rebuild(copy,db,file,"cpu",new AbortController().signal,()=>{});
  const readback=describe(copy.state,file.title);
  assert.deepEqual({...readback,date:0},{...file,date:0});
  const caps=(tray:Tray)=>tray.state.items.flatMap(item=>item.body.surfaces.filter(s=>s.face&&s.id==="nerve"));
  const a=caps(source),b=caps(copy);
  assert.equal(a.length,2);assert.equal(b.length,2);
  for(let i=0;i<2;i++)for(const key of ["position","color","uv"]){
   assert.deepEqual(a[i].geometry.attributes[key].array,b[i].geometry.attributes[key].array);
  }
 }finally{source.dispose();copy.dispose()}
});
