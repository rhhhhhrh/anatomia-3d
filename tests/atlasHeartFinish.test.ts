import {heartLobes} from "../app/atlas/heartLobes";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {components,heartVessels,heartCavities} from "../app/atlas/dissection";
import {profile,defaultLook} from "../app/atlas/appearance";
import {sculptEpicardium} from "../app/atlas/epicardium";
import {packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {detailSurface} from "../app/atlas/surfaceDetail";
import {prepareShells,surfaceBudget} from "../app/atlas/specimenShell";
import {sectionPlane} from "../app/atlas/sectionPose";
import {cutSpecimen} from "../app/atlas/sectionJob";
import {readFileSync} from "node:fs";
import type {IndexData} from "../app/atlas/catalog";

import assert from "node:assert/strict";
import test from "node:test";
import {heartFinish} from "../app/atlas/porcine/heartFinish";
import type {Fragment} from "../app/atlas/porcine/Tray";
import {TissueFlex} from "../app/atlas/porcine/TissueFlex";
import {splitShellGeometry,closedSurface} from "../app/atlas/sectionGeometry";
import {subtractWindows} from "../app/atlas/porcine/volumeWindow";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting} from "../app/atlas/softwareLight";

const base=new URL("../public/assets/atlas/study/",import.meta.url);
const db=JSON.parse(readFileSync(new URL("index.json",base),"utf8")) as IndexData;
const catalog=new Map(db.parts.map(p=>[p.id,p]));
const parts=Object.fromEntries(components("heart").map(id=>[id,catalog.get(id)!]));
async function prepare(compact=true){
 const raw:Record<string,T.BufferGeometry>={};
 const loader=new GLTFLoader();
 for(const name of ["thorax","heart"]){
  const bytes=readFileSync(new URL("models/"+name+".glb",base));
  const {scene}=await loader.parseAsync(new Uint8Array(bytes).buffer,"");
  for(const m of scene.children){
   const id=m.userData.partId;
   if(m instanceof T.Mesh&&parts[id])raw[id]=m.geometry;
  }
 }
 sculptEpicardium(raw.heart,heartVessels.map(id=>raw[id]));
 const surfaces=Object.fromEntries(Object.entries(raw).map(([id,g])=>[id,packMesh(g)]));
 const {display}=prepareShells({prepare:true,parts,surfaces,compact});
 const whole=new T.Group();
 for(const [id,packet] of Object.entries({...surfaces,...display})){
  const m=new T.Mesh(unpackMesh(packet));
  m.userData.id=id;
  m.visible=!heartCavities.includes(id);
  whole.add(m);
 }
 return {whole,surfaces,display};
}
const V=T.Vector3;
const setup=prepare();
function original(group:T.Group,id="heart"){
 return (group.children.find(m=>m.userData.id===id) as T.Mesh).geometry;
}
function surface(id:string,geometry:T.BufferGeometry){
 const look=profile(parts[id]);
 const m=new T.MeshPhysicalMaterial({color:look.pigment,roughness:look.roughness,vertexColors:true,side:T.DoubleSide});
 m.userData.tissue=look.tissue;
 return {id,geometry,material:m,label:id};
}
async function slice(){
 const {whole,surfaces,display}=await setup;
 const plane=sectionPlane(original(whole),{axis:"line",normal:[0,1,0],fraction:.5});
 const {result}=cutSpecimen({part:parts.heart,surfaces,display,normal:[0,1,0],constant:plane.constant,resolution:288});
 assert.ok(result);
 return {plane,result,whole};
}
let split:ReturnType<typeof slice>|undefined;
const section=()=>split??=slice();

test("the raised epicardial beds keep the shell closed and every source face facing outwards",async()=>{
 const {whole,surfaces}=await setup;
 const raw=unpackMesh(surfaces.heart),referenceFaces=raw.index!.count/3;
 const reference=detailSurface(raw,parts.heart,{referenceFaces,budget:surfaceBudget("heart",referenceFaces,true),
  vessels:heartVessels.map(id=>unpackMesh(surfaces[id]))})!;
 const g=original(whole),{position:p,normal:n}=reference.attributes,{position:q,padRelief}=g.attributes;
 assert.ok(closedSurface(g));
 assert.equal(padRelief.count,q.count);
 assert.deepEqual(g.index!.array,reference.index!.array);
 const a=new V(),b=new V(),c=new V(),originalArea=new V(),newArea=new V();
 let anchored=0,raised=0;
 for(let i=0;i<p.count;i++){
  const delta=a.fromBufferAttribute(q,i).sub(b.fromBufferAttribute(p,i));
  assert.ok(delta.dot(c.fromBufferAttribute(n,i))>=-.0002);
  const shift=delta.length();
  assert.ok(shift<.84);
  if(shift<.001)anchored++;
  if(shift>.1)raised++;
 }
 assert.ok(anchored>.20*p.count&&raised>.15*p.count);
 const faces=g.index!.array;
 function area(positions:typeof p,i:number,result:T.Vector3){
  a.fromBufferAttribute(positions,faces[i]);
  b.fromBufferAttribute(positions,faces[i+1]);
  c.fromBufferAttribute(positions,faces[i+2]);
  return result.crossVectors(b.sub(a),c.sub(a));
 }
 for(let i=0;i<faces.length;i+=3){
  area(p,i,originalArea);area(q,i,newArea);
  assert.ok(originalArea.dot(newArea)>=.5*originalArea.lengthSq());
 }
});

test("original ventricle and coronary geometry is unchanged, only nearby vessel beds acquire a pale wash",async()=>{
 const {whole}=await setup;
 const source=original(whole),a=surface("heart",source.clone());
 const old=a.geometry.attributes.color,reference=source.attributes.color;
 heartFinish(whole,a.id,a.geometry,a.material);
 const {color:c,heartRest:r}=a.geometry.attributes;
 assert.equal(r.itemSize,4);
 assert.deepEqual(a.geometry.attributes.position.array,source.attributes.position.array);
 assert.deepEqual(a.geometry.attributes.normal.array,source.attributes.normal.array);
 assert.deepEqual(a.geometry.index!.array,source.index!.array);
 assert.deepEqual(reference.array,old.array);
 let pale=0,plain=0,paleG=0,plainG=0;
 for(let i=0;i<r.count;i++){
  assert.equal(c.getW(i),reference.getW(i));
  assert.ok(r.getW(i)>=0&&r.getW(i)<=1);
  if(r.getW(i)>.39){pale++;paleG+=c.getY(i)}
  if(r.getW(i)<.01){plain++;plainG+=c.getY(i)}
 }
 assert.ok(pale>.05*r.count&&plain>.095*r.count);
 assert.ok(paleG/pale>2*plainG/plain);
 const empty=surface("heart",source.clone());
 const plainSource=new T.Group();
 heartFinish(plainSource,"heart",empty.geometry,empty.material);
 const broad=empty.geometry.attributes.heartRest;
 assert.ok(Array.from({length:broad.count},(_,i)=>broad.getW(i)).every(v=>v<.36));
 const second=surface("heart",source.clone());
 heartFinish(whole,"heart",second.geometry,second.material);
 assert.deepEqual(second.geometry.attributes.color.array,c.array);
 assert.deepEqual(second.geometry.attributes.heartRest.array,r.array);
 heartFinish(whole,"heart",a.geometry,a.material);
 assert.equal(a.geometry.attributes.color,c);
});

test("four vessel layers retain attachment shades, identities and different warm / cool pigments",async()=>{
 const {whole}=await setup;
 for(const id of heartVessels){
  const source=original(whole,id),{geometry:g,material:m}=surface(id,source.clone());
  heartFinish(whole,id,g,m);
  assert.deepEqual(g.attributes.color.array,source.attributes.color.array);
  assert.deepEqual(g.index!.array,source.index!.array);
  assert.equal(m.userData.tissue,"vessel");
  const {r,g:green,b}=m.color;
  if(id==="coronary-l"||id==="coronary-r")assert.ok(r>green&&green>b);
  else assert.ok(b>green&&b<r);
  assert.ok(m.metalness===0&&m.roughness>.4&&m.clearcoat<.16);
 }
 const {geometry:g,material:m}=surface("heart",original(whole).clone());
 const before=m.toJSON();
 heartFinish(whole,"frog-ventricle",g,m);
 assert.deepEqual(m.toJSON(),before);
 assert.ok(!g.hasAttribute("heartRest"));
});

test("a real transverse cut keeps the cap map, tube mouths, and a shared colour at the two rims",async()=>{
 const {plane,result,whole}=await section();
 const layer=result.layers.find(l=>l.id==="heart")!;
 function rim(g:T.BufferGeometry){
  assert.equal(g.attributes.padRelief.count,g.attributes.position.count);
  const {material}=surface("heart",g);
  heartFinish(whole,"heart",g,material);
  const {position:p,heartRest:w,color:c}=g.attributes;
  const picks=new Map<string,number[]>(),q=new V();
  for(let i=0;i<p.count;i++){
   q.fromBufferAttribute(p,i);
   if(Math.abs(plane.distanceToPoint(q))>.0002)continue;
   const k=q.toArray().map(v=>Math.round(v*1000)).join("/");
   picks.set(k,[w.getX(i),w.getY(i),w.getZ(i),w.getW(i),c.getX(i),c.getY(i),c.getZ(i)]);
  }
  return picks;
 }
 const a=rim(unpackMesh(layer.positive)),b=rim(unpackMesh(layer.negative));
 assert.ok(a.size>80);assert.equal(a.size,b.size);
 for(const [k,attrs]of a)assert.deepEqual(b.get(k),attrs);
 const cap=unpackMesh(result.relief??result.cap);
 const {material:m}=surface("heart",cap);
 const map=new T.DataTexture(result.finish.pixels,result.finish.width,result.finish.height);
 m.userData.cutSurface=map.image;
 m.map=map;
 const uv=cap.attributes.uv,colors=cap.attributes.color;
 heartFinish(whole,"heart",cap,m,true);
 assert.equal(m.map,map);assert.equal(m.userData.cutSurface,map.image);
 assert.equal(cap.attributes.uv,uv);assert.equal(cap.attributes.color,colors);
 assert.ok(result.vesselEdges?.length);
 for(const lip of result.vesselEdges!){
  const g=unpackMesh(lip.positive),{material:paint}=surface(lip.id,g);
  const c=g.attributes.color;
  heartFinish(whole,lip.id,g,paint,false,true);
  assert.equal(paint.userData.heartCoat,"mouth");
  assert.equal(g.attributes.color,c);
 }
 map.dispose();
});

test("recuts, a local sampling window and forceps retain the material's native coordinates",async()=>{
 const {whole,result}=await section();
 const g=unpackMesh(result.layers.find(l=>l.id==="heart")!.positive);
 const {material:m}=surface("heart",g);
 heartFinish(whole,"heart",g,m);
 const [x,y]=parts.heart.center;
 const slice=splitShellGeometry(g,new T.Plane(new V(1,0,0),-x))!;
 assert.ok(slice?.positive.index?.count);
 const pocket=[new T.Plane(new V(1,0,0),-x-2),new T.Plane(new V(-1,0,0),x+16),
  new T.Plane(new V(0,1,0),-y-5),new T.Plane(new V(0,-1,0),y+24)];
 const sample=subtractWindows([{geometry:slice.positive,material:m,id:"heart",label:"wall"}],[pocket]);
 assert.equal(sample.length,1);
 const s=sample[0],rest=s.geometry.attributes.heartRest,p=s.geometry.attributes.position;
 assert.ok((s.geometry.index?.count??0)>100&&s.geometry.index!.count!==slice.positive.index!.count);
 assert.ok(rest.count===p.count);
 for(let i=0;i<rest.count;i++){
  assert.ok(Math.abs(rest.getX(i)-p.getX(i))<.00002&&Math.abs(rest.getY(i)-p.getY(i))<.0002&&Math.abs(rest.getZ(i)-p.getZ(i))<.00002);
  assert.ok(rest.getW(i)>=0&&rest.getW(i)<=1);
 }
 const group=new T.Group(),mesh=new T.Mesh(s.geometry,m);
 mesh.userData.surface=s;group.add(mesh);group.scale.setScalar(.03);
 const body={group,deck:{id:"heart"}} as unknown as Fragment;
 const anchor=new V().fromBufferAttribute(p,s.geometry.index!.getX(0));
 const flex=new TissueFlex();
 assert.ok(flex.begin(body,undefined,anchor));
 flex.move(new V(1.3,.6,-.5));
 assert.notEqual(mesh.geometry,s.geometry);
 assert.deepEqual(mesh.geometry.attributes.heartRest.array,rest.array);
 assert.deepEqual(mesh.geometry.attributes.color.array,s.geometry.attributes.color.array);
 assert.notDeepEqual(mesh.geometry.attributes.position.array,p.array);
 flex.clear();
 assert.equal(mesh.geometry,s.geometry);
});

test("software shading resolves the wall without altering coverage, depth, or the source mesh",async()=>{
 const {whole}=await setup;
 const {geometry:g,material:m}=surface("heart",original(whole).clone());
 const scene=new T.Scene(),size=160,camera=new T.PerspectiveCamera(30,1,.1,700);
 scene.add(new T.Mesh(g,m));scene.updateMatrixWorld(true);
 const center=new V(...parts.heart.center);
 camera.position.copy(center).add(new V(20,-102,201));camera.lookAt(center);camera.updateMatrixWorld(true);
 function render(){
  const raster=new Rasterizer(),frame=raster.prepare(scene,camera,size,size);
  frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
  const image=new Uint8ClampedArray(size*size*4);
  createLighting(frame,{...defaultLook,cinema:true},true)(image,0,size);
  return {image,depth:frame.layers[0].z};
 }
 const before=render();
 heartFinish(whole,"heart",g,m);
 const after=render();
 assert.deepEqual(before.depth,after.depth);
 let different=0,lighter=0;
 for(let i=0;i<after.depth.length;i++){
  if(!Number.isFinite(after.depth[i]))continue;
  const k=i*4;
  if(Math.abs(before.image[k]-after.image[k])>5)different++;
  if(after.image[k+1]>before.image[k+1]+14)lighter++;
 }
 assert.ok(different>1200&&lighter>100);
});

test("intact vessel film follows the real wall, skips gaps and remains local after a split",async()=>{
 const {whole}=await setup;
 const plane=sectionPlane(original(whole),{axis:"line",normal:[0,1,0],fraction:.5});
 let splitCount=0;
 for(const id of heartVessels){
  const raw=original(whole,id);
  const {geometry:g,material:m}=surface(id,raw.clone());
  heartFinish(whole,id,g,m);
  const {heartBed:bed,heartRest:rest,position:p,normal:n}=g.attributes;
  assert.ok(bed?.itemSize===4&&bed.count===p.count);
  assert.deepEqual(p.array,raw.attributes.position.array);
  assert.deepEqual(n.array,raw.attributes.normal.array);
  assert.deepEqual(g.attributes.color.array,raw.attributes.color.array);
  let close=0,weak=0,blended=0;
  for(let i=0;i<p.count;i++){
   const contact=Math.hypot(bed.getX(i),bed.getY(i),bed.getZ(i));
   assert.ok(contact<=1.00001&&bed.getW(i)>=0&&bed.getW(i)<=contact+.00001);
   if(contact>.25)close++;
   if(rest.getW(i)<.008){weak++;if(contact>.5)blended++}
  }
  assert.ok(close>p.count*.32&&weak>0&&blended>.55*weak,id);
  const cut=splitShellGeometry(g,plane);
  if(cut?.positive.index?.count&&cut.negative.index?.count){
   splitCount++;
   for(const h of [cut.positive,cut.negative]){
    assert.equal(h.attributes.heartBed.count,h.attributes.position.count);
    assert.ok(h.attributes.heartBed.array.every(Number.isFinite));
   }
  }
  const away=surface(id,raw.clone().translate(0,0,300));
  heartFinish(whole,id,away.geometry,away.material);
  assert.ok(away.geometry.attributes.heartBed.array.every(x=>x===0));
  for(const lip of [true,false]){
   const other=surface(id,raw.clone());
   heartFinish(whole,id,other.geometry,other.material,!lip,lip);
   assert.ok(!other.geometry.hasAttribute("heartBed"));
  }
 }
 assert.ok(splitCount>0);
});

test("epicardial relief is bounded and continuous through negative and positive cell boundaries",()=>{
 let min=1,max=0;
 for(let i=-2500;i<=2500;i++){
  const x=i*.13,y=-.62*x+3.41,z=Math.sin(x*.38)*12;
  const k=heartLobes(x,y,z);
  assert.ok(Number.isFinite(k)&&k>=0&&k<=1);
  assert.equal(k,heartLobes(x,y,z));
  assert.ok(Math.abs(heartLobes(x-1e-5,y+1e-5,z)-k)<.0001);
  min=Math.min(min,k);max=Math.max(max,k);
 }
 assert.ok(min<.08&&max>.94);
});
