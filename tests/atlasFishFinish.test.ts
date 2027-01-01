import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {animalFinish} from "../app/atlas/porcine/animalFinish";
import {mountFlank} from "../app/atlas/porcine/nativeClusters";
import {carpForm} from "../app/atlas/porcine/carpForm";
import {fishFinish} from "../app/atlas/porcine/fishFinish";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";
import {subtractWindows} from "../app/atlas/porcine/volumeWindow";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/fish.glb")).buffer,"");
const pieces=assemblies.find(a=>a.id==="fish")!.parts;
const affected=new Set("body wall lateral eye tail dorsal anal pectoral pelvic".split(" ").map(n=>"fish-"+n));

async function read(id:string){
 const p=db.byId.get(id)!,look=profile(p);
 const original=(await raw).scene.children.find(o=>o.userData.partId===id) as T.Mesh;
 const g=original.geometry.clone() as T.BufferGeometry;
 const m=new T.MeshPhysicalMaterial({color:look.pigment,vertexColors:true,side:T.DoubleSide,
  roughness:look.roughness,clearcoat:.235});
 m.userData.tissue=look.tissue;
 animalFinish(id,g,m);
 m.onBeforeCompile=s=>{
  s.uniforms.benchData={value:null};
  if(g.attributes.atlasWild)s.fragmentShader="varying vec4 vAnimal;\n"+s.fragmentShader;
 };
 m.customProgramCacheKey=()=>"bench";
 return {p,g,m};
}

test("the carp film touches only the intended nine exteriors and preserves geometry, frames and occlusion",async()=>{
 let plates=0,webs=0,rays=0,changed=0;
 for(const id of pieces){
  const {p,g,m}=await read(id);
  const {position,normal,color:a,atlasWild:f}=g.attributes,index=g.index;
  const saved=a.array.slice(),tint=m.color.clone(),cache=m.customProgramCacheKey();
  fishFinish(p,g,m);
  const c=g.attributes.color;
  assert.ok(position===g.attributes.position&&normal===g.attributes.normal&&index===g.index,id);
  assert.equal(g.attributes.atlasWild,f);
  assert.deepEqual(a.array,saved,id);
  assert.ok(m.color.equals(tint)&&m.depthWrite&&!m.transparent&&m.opacity===1,id);
  if(!affected.has(id)){
   assert.equal(c,a);
   assert.equal(m.customProgramCacheKey(),cache);
  }else{
   assert.notEqual(c,a);
   assert.ok(c.count===position.count&&c.itemSize===4&&c.array.every(v=>Number.isFinite(v)&&v>=0),id);
   changed++;
   for(let i=0;i<c.count;i++){
    assert.ok(Math.abs(c.getW(i)-a.getW(i))<1e-6,id);
    if(!f)continue;
    if(id==="fish-body"||id==="fish-wall"){
     if(f.getW(i)>=1){plates++;continue}
     assert.equal(c.getX(i),a.getX(i),"no paint on the concave lining or shell");
     assert.equal(c.getY(i),a.getY(i));assert.equal(c.getZ(i),a.getZ(i));
    }else if(f.getW(i)>0)webs++;
    else if(f.getW(i)<0)rays++;
   }
   const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
   fishFinish(p,g,m);
   assert.ok(g.attributes.color===c&&previous===m.onBeforeCompile&&m.customProgramCacheKey()===key,id);
   const shader={uniforms:{},fragmentShader:T.ShaderLib.physical.fragmentShader,vertexShader:T.ShaderLib.physical.vertexShader};
   m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
   assert.equal(shader.fragmentShader.split("#include <clearcoat_normal_fragment_begin>").length,2);
   assert.equal(shader.vertexShader.includes("attribute float fishZone;"),id==="fish-eye");
   if(f)assert.ok(shader.fragmentShader.includes("dFdx(path)"),id);
   assert.ok(!shader.fragmentShader.includes("discard;"));
  }
  g.dispose();m.dispose();
 }
 assert.equal(changed,9);assert.ok(plates>27000&&webs>9000&&rays>9000);
});

test("both eyes keep the original orbit, iris and pupil lofts, tinted independently of camera pose",async()=>{
 const {p,g,m}=await read("fish-eye"),fresh=await read("fish-eye");
 fishFinish(p,g,m);fishFinish(fresh.p,fresh.g,fresh.m);
 const {position,color,fishZone}=g.attributes;
 for(const side of [-1,1]){
  const counts=[0,0,0],light=[0,0,0];
  for(let i=0;i<position.count;i++)if(Math.sign(position.getZ(i))===side){
   const j=fishZone.getX(i)+1;
   counts[j]++;light[j]+=color.getX(i)*m.color.r+color.getY(i)*m.color.g;
  }
  assert.deepEqual(counts,[653,1397,653]);
  assert.ok(light[2]/counts[2]<.014&&light[1]/counts[1]>2*light[0]/counts[0]);
 }
 assert.deepEqual(fresh.g.attributes.color.array,color.array);
 assert.deepEqual(fresh.g.attributes.fishZone.array,fishZone.array);
 g.dispose();m.dispose();fresh.g.dispose();fresh.m.dispose();
});

test("analytical shell splits keep scale coordinates, the sampling boundary and cap colours separate",async()=>{
 const base=await read("fish-wall"),coated=await read("fish-wall");
 const {p,g,m}=coated;
 m.userData.cutSurface=true;
 const c=g.attributes.color;
 fishFinish(p,g,m);
 assert.equal(g.attributes.color,c);
 delete m.userData.cutSurface;
 fishFinish(p,g,m);
 const x=new T.Plane(new T.Vector3(1,.13,.09),15.21).normalize();
 const y=new T.Plane(new T.Vector3(0,1,0),2.32);
 const region=[new T.Plane(new T.Vector3(1,0,0),-8.3),new T.Plane(new T.Vector3(-1,0,0),28.7),
  new T.Plane(new T.Vector3(0,1,0),-9.2),new T.Plane(new T.Vector3(0,-1,0),22.6)];
 const clips=({g,m}:typeof base)=>{
  const left=splitShellGeometry(g,x)!,upper=splitShellGeometry(left.positive,y)!;
  const after=subtractWindows([{geometry:upper.positive,material:m,label:"fish-wall"}],[region]);
  assert.equal(after.length,1);
  assert.notEqual(after[0].geometry.index!.count,upper.positive.index!.count);
  return [left.positive,left.negative,upper.positive,upper.negative,after[0].geometry];
 };
 const a=clips(base),b=clips(coated);
 for(let i=0;i<a.length;i++){
  assert.deepEqual(a[i].index?.array,b[i].index?.array);
  for(const key of ["position","normal","atlasWild"])assert.deepEqual(a[i].attributes[key].array,b[i].attributes[key].array);
  assert.ok(b[i].attributes.color.count===a[i].attributes.position.count);
  a[i].dispose();b[i].dispose();
 }
 base.g.dispose();base.m.dispose();g.dispose();m.dispose();
});

test("carp relief follows the original plates and web without inverting faces or replacing the atlas source",async t=>{
 const mounted=await Promise.all([...affected].map(async id=>{
  const {p,g,m}=await read(id);fishFinish(p,g,m);
  t.after(()=>{g.dispose();m.dispose()});
  return {id,geometry:g,material:m,primary:true,label:id};
 }));
 const raw=mounted.map(s=>s.geometry.attributes.position);
 const copies=raw.map(a=>a.array.slice());
 carpForm(mounted);
 for(const [slot,{id,geometry:g}] of mounted.entries()){
  const old=raw[slot],p=g.attributes.position,index=g.index!;
  assert.notEqual(p,old,id);
  assert.deepEqual(old.array,copies[slot],id);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let moved=0;
  for(let j=0;j<p.count;j++){
   const distance=a.fromBufferAttribute(p,j).distanceTo(b.fromBufferAttribute(old,j));
   if(distance>1e-5)moved++;
   if(id==="fish-wall"||id==="fish-body"){
    const frame=g.attributes.atlasWild;
    if(frame.getW(j)<=0)assert.equal(distance,0);
   }
   if(id==="fish-lateral")assert.ok(p.getZ(j)<old.getZ(j));
  }
  assert.ok(moved>24,id);
  if(id==="fish-body"||id==="fish-wall")assert.equal(moved,408*34);
  const face=(src:typeof p,start:number,out:T.Vector3)=>{
   a.fromBufferAttribute(src,index.getX(start));
   b.fromBufferAttribute(src,index.getX(start+1));
   c.fromBufferAttribute(src,index.getX(start+2));
   return out.crossVectors(b.sub(a),c.sub(a));
  };
  const now=new T.Vector3(),was=new T.Vector3();
  for(let j=0;j<index.count;j+=3){
   face(p,j,now);face(old,j,was);
   assert.ok(now.dot(was)>0&&now.lengthSq()>.0144*was.lengthSq(),id);
  }
 }
});

test("both lateral canals lie beneath real plates with 32 individually exposed openings per side",async t=>{
 const mounted=await Promise.all(["fish-body","fish-wall","fish-lateral"].map(async id=>{
  const {p,g,m}=await read(id);fishFinish(p,g,m);
  t.after(()=>{g.dispose();m.dispose()});
  return {id,geometry:g,material:m,primary:true,label:id};
 }));
 const [body,wall,near]=mounted;
 const old=near.geometry.attributes.position;
 mountFlank(mounted);
 assert.notEqual(old,near.geometry.attributes.position);
 const ray=new T.Raycaster(),origin=new T.Vector3(),direction=new T.Vector3();
 for(const side of [1,-1]){
  const g=side===1?near.geometry:body.geometry;
  const outer=side===1?wall:body;
  const shell=new T.Mesh(outer.geometry,outer.material);
  const p=g.attributes.position,n=g.attributes.normal,base=p.count-1843;
  // Restrict the independent surface query to the scale cap belonging
  // to this station. Neither the new canal nor a deep organ can satisfy it.
  const bank=outer.geometry,range={...bank.drawRange};
  const first=(side===1?13566:20630)+188*34;
  const index=bank.index!;
  const start=index.array.findIndex(i=>i>=first);
  assert.ok(start>=0&&start%3===0);
  for(let j=0;j<32;j++){
   bank.setDrawRange(start+j*192,192);
   const rim=base+499+42*j;
   const height=(k:number)=>{
    origin.fromBufferAttribute(p,k);
    const z=side*origin.z;
    origin.z=side*80;
    ray.set(origin,direction.set(0,0,-side));
    const hits=ray.intersectObject(shell,false);
    assert.ok(hits.length);
    return z-side*hits[0].point.z;
   };
   const seated=height(rim+41);
   assert.ok(seated>.001&&seated<.04);
   assert.ok(height(rim+17)>seated+.019);
   assert.ok(height(rim+1)<-.38);
   assert.ok(n.getZ(rim+41)*side>.75);
  }
  bank.setDrawRange(range.start,range.count);
  // Probe the entire underlying sweep in the directly mounted view.
  // Halfway between adjacent pores every sampled vertex is buried.
  const probe=new T.Mesh(g,side===1?near.material:body.material);
  for(let k=0;k<71;k++){
   const nearest=Math.abs(k*31/70-Math.round(k*31/70));
   if(nearest<.32)continue;
   origin.fromBufferAttribute(p,base+k*7+1);
   const z=origin.z;
   origin.z=side*80;
   ray.set(origin,direction.set(0,0,-side));
   const hits=ray.intersectObject(shell,false);
   assert.ok(hits.length&&side*(hits[0].point.z-z)>.25);
   if(side===1){
    const canal=ray.intersectObject(probe,false);
    assert.ok(canal.length&&canal[0].distance>hits[0].distance);
   }
  }
  for(let i=base;i<p.count;i++){
   assert.ok(Math.abs(origin.fromBufferAttribute(n,i).length()-1)<.0001);
   assert.ok(Number.isFinite(origin.fromBufferAttribute(p,i).lengthSq()));
  }
 }
});

test("the leading rim covers the gill window and the pupil remains exposed on both sides",async t=>{
 const group=await Promise.all(["fish-wall","fish-body","fish-operculum","fish-eye","fish-pectoral","fish-lateral","fish-barbels"].map(async id=>{
  const {p,g,m}=await read(id);fishFinish(p,g,m);
  t.after(()=>{g.dispose();m.dispose()});
  return {id,geometry:g,material:m,primary:true,label:id};
 }));
 const [wall,body,,eyes,fin]=group.map(s=>new T.Mesh(s.geometry,s.material));
 const old=fin.geometry.attributes.position;
 mountFlank(group);
 const ray=new T.Raycaster(),point=new T.Vector3();
 const front=(x:number,y:number,side:number,targets:T.Mesh[])=>{
  ray.set(point.set(x,y,side*80),new T.Vector3(0,0,-side));
  const hit=ray.intersectObjects(targets,false)[0];
  assert.ok(hit);return hit;
 };
 for(const [x,y] of [[-148,8.75],[-147.75,-3.75],[-147.5,-4.25],[-146.25,13.5],[-146,-10.5]]){
  const far=front(x,y,-1,[body]);
  const close=front(x,y,1,[body,wall]);
  assert.ok(close.distance-far.distance<.2);
  assert.ok(close.distance-far.distance>-.42);
 }
 for(const s of [-1,1]){
  const x=-156.3,y=2.28;
  const skin=front(x,y,s,[body,wall]);
  const pupil=front(x,y,s,[eyes]);
  assert.ok(skin.distance-pupil.distance>1.1&&skin.distance-pupil.distance<3.35);
 }
 const head=body.geometry;
 const intact={...head.drawRange};
 // Compare the wet nasal margin with the underlying unbroken snout.
 const end=head.index!.array.findIndex(i=>i>=20630);
 head.setDrawRange(0,end);
 for(const start of [35584,35712]){
  const p=head.attributes.position;
  const side=Math.sign(p.getZ(start));
  const clearance=(k:number)=>{
   const i=start+k;
   return side*(p.getZ(i)-front(p.getX(i),p.getY(i),side,[body]).point.z);
  };
  assert.ok(clearance(0)<-.3);
  assert.ok(clearance(127)>0&&clearance(127)<.18);
  for(let i=71;i<85;i++)assert.ok(clearance(i)>.13&&clearance(i)<.57);
 }
 head.setDrawRange(intact.start,intact.count);
 const p=fin.geometry.attributes.position;
 for(const base of [0,3580]){
  for(let u=0;u<=75;u++){
   const k=base+11*u;
   assert.ok(Math.abs(p.getZ(k)-p.getZ(k+836))>2.24);
   for(const v of [5,7,10]){
    assert.equal(p.getX(k+v),old.getX(k+v));
    assert.equal(p.getY(k+v),old.getY(k+v));
   }
  }
 }
});
