import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {heartCavities} from "../app/atlas/dissection";
import {sectionPlane} from "../app/atlas/sectionPose";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import type {Surface} from "../app/atlas/porcine/serialSection";
import {TissueFlex} from "../app/atlas/porcine/TissueFlex";
import type {Fragment} from "../app/atlas/porcine/Tray";

const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
const V=T.Vector3;
function program(m:T.Material){
 const shader={...T.ShaderLib.physical,uniforms:{}};
 m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
 return shader;
}

// Use actual shell/lining intersections as the independent reference.
// The non-zero winding sweep removes interior overlaps within a chamber,
// so compare only lining points shared with the exposed cap.
function checkRims(surfaces:Surface[],plane:T.Plane){
 const g=surfaces.find(s=>s.face)!.geometry;
 const {position:p,heartRest:r,color:c,uv}=g.attributes,index=g.index!;
 const key=(q:T.Vector3)=>[q.x,q.y,q.z].map(x=>Math.round(x*20)).join("/");
 const at=new V(),rim=new Map<string,number>();
 for(let i=0;i<p.count;i++){
  at.fromBufferAttribute(p,i);
  assert.ok(r.getW(i)>=0&&r.getW(i)<=1);
  assert.ok(at.x===r.getX(i)&&at.y===r.getY(i)&&at.z===r.getZ(i));
  if(Math.abs(plane.distanceToPoint(at))<.0003)rim.set(key(at),r.getW(i));
 }
 const walls=surfaces.filter(s=>s.primary||heartCavities.includes(s.id!));
 assert.ok(walls.length>=3);
 for(const wall of walls){
  const pos=wall.geometry.attributes.position;
  let count=0,shared=0,hits=0;
  for(let i=0;i<pos.count;i++){
   at.fromBufferAttribute(pos,i);
   if(Math.abs(plane.distanceToPoint(at))>.00015)continue;
   count++;
   const weight=rim.get(key(at));
   if(weight===undefined)continue;
   shared++;
   if(weight>.78)hits++;
  }
  assert.ok(shared>60&&shared>.67*count&&hits>.98*shared,wall.id+" rim "+hits+"/"+shared);
 }
 // Count projected area, not vertices. The thin margin contains many
 // more triangles per unit area than the central muscle.
 let area=0,core=0,edge=0,transition=0,coreRed=0,edgeRed=0;
 for(let j=0;j<index.count;j+=3){
  const a=index.getX(j),b=index.getX(j+1),d=index.getX(j+2);
  const size=Math.abs((uv.getX(b)-uv.getX(a))*(uv.getY(d)-uv.getY(a))-
                      (uv.getX(d)-uv.getX(a))*(uv.getY(b)-uv.getY(a)));
  const weight=(r.getW(a)+r.getW(b)+r.getW(d))/3,red=(c.getX(a)+c.getX(b)+c.getX(d))/3;
  area+=size;
  if(weight>.8){edge+=size;edgeRed+=red*size}
  else if(weight<.12){core+=size;coreRed+=red*size}
  else transition+=size;
 }
 assert.ok(core>.22*area&&edge>.05*area&&edge<.4*area&&transition>.12*area);
 assert.ok(edgeRed/edge<.86*coreRed/core);
}

test("bench heart uses the real shared height map and keeps two chamber rims local through a recut",async()=>{
 const deck=new SpecimenDeck("heart",db),saved=modelBuffers.read,trash:Surface[]=[];
 const cancel=globalThis.cancelAnimationFrame;
 globalThis.cancelAnimationFrame??=()=>{};
 modelBuffers.read=async url=>{
  const file=url.split("?")[0];
  assert.match(file,/^\/assets\/atlas\/study\/models\/(heart|thorax)\.glb$/);
  return new Uint8Array(readFileSync("public"+file)).buffer;
 };
 try{
  const {surfaces,center}=await deck.load(true);
  const plane=sectionPlane(deck.shape,{axis:"line",normal:[.41,.88,-.33],fraction:.62});
  const pair=await deck.divide(surfaces,[],plane,true);
  assert.ok(pair);
  trash.push(...pair.positive,...pair.negative);
  const one=pair.positive.find(s=>s.face)!,two=pair.negative.find(s=>s.face)!;
  const m=one.material,back=two.material;
  assert.ok(m instanceof T.MeshPhysicalMaterial&&back instanceof T.MeshPhysicalMaterial);
  assert.ok(m.map&&back.map&&m.map.generateMipmaps&&!m.map.flipY&&!m.transparent);
  assert.equal(m.map.image.data,m.userData.cutSurface.data);
  assert.equal(m.map.image.data,back.map.image.data);
  const pixels=m.map.image.data as Uint8Array;
  const savedPixels=pixels.slice();
  assert.ok(pixels.some((x,i)=>i%4===3&&x<95)&&pixels.some((x,i)=>i%4===3&&x>160));
  const {heartRest:r,uv,color}=one.geometry.attributes,other=two.geometry.attributes;
  assert.deepEqual(other.uv.array,uv.array);
  assert.deepEqual(other.color.array,color.array);
  for(let i=0;i<r.count;i++)assert.equal(r.getW(i),other.heartRest.getW(i));
  checkRims(pair.positive,plane);
  checkRims(pair.negative,plane);
  const {fragmentShader:f,vertexShader:v}=program(m);
  assert.match(v,/labCoord=heartRest\.xyz/);
  assert.match(f,/sampledDiffuseColor\.a/);
  assert.match(f,/diffuseColor\.a=1\./);
  assert.match(f,/clearcoatNormal=normalize/);
  assert.doesNotMatch(f,/nonPerturbedNormal\s*=/);
  assert.ok(f.indexOf("sampledDiffuseColor.a")>f.indexOf("#include <map_fragment>"));
  assert.ok(f.indexOf("material.clearcoat*=")>f.indexOf("#include <lights_physical_fragment>"));
  assert.equal(f.match(/\btexture(?:2D)?\(/g)?.length,4,"reuse the existing four volume samples");
  assert.equal(back.customProgramCacheKey(),m.customProgramCacheKey());
  for(const s of pair.positive.filter(s=>!s.face)){
   assert.doesNotMatch(program(s.material).fragmentShader,/sampledDiffuseColor\.a/);
  }
  const oldRest=r.array.slice(),oldColors=color.array.slice();
  const second=new T.Plane().setFromNormalAndCoplanarPoint(new V(1,.15,.2).normalize(),center);
  const recut=await deck.divide(pair.positive,[plane],second,true);
  assert.ok(recut);
  trash.push(...recut.positive,...recut.negative);
  const seam=new Map<string,number>();
  let common=0;
  for(const list of [recut.positive,recut.negative]){
   const retained=list.find(s=>s.material===m)!;
   assert.ok(retained?.face&&list.some(s=>s.face&&s.material!==m));
   const g=retained.geometry,{heartRest:rest,uv:chart,position:p}=g.attributes;
   const q=new V();
   for(let i=0;i<p.count;i++){
    if(Math.abs(second.distanceToPoint(q.fromBufferAttribute(p,i)))>.0001)continue;
    const id=chart.getX(i)+"/"+chart.getY(i);
    if(list===recut.positive)seam.set(id,rest.getW(i));
    else if(seam.has(id)){
     assert.ok(Math.abs(seam.get(id)!-rest.getW(i))<1e-6);
     common++;
    }
   }
  }
  assert.ok(common>20&&[...seam.values()].some(x=>x<.15)&&[...seam.values()].some(x=>x>.78));
  const group=new T.Group(),mesh=new T.Mesh(one.geometry,m);
  group.add(mesh);group.scale.setScalar(.032);mesh.userData.surface=one;
  const flex=new TissueFlex(),anchor=new V().fromBufferAttribute(one.geometry.attributes.position,one.geometry.index!.getX(0));
  assert.ok(flex.begin({group,deck} as unknown as Fragment,undefined,anchor));
  flex.move(new V(.46,-.24,.7));
  assert.notDeepEqual(mesh.geometry.attributes.position.array,one.geometry.attributes.position.array);
  assert.deepEqual(mesh.geometry.attributes.heartRest.array,oldRest);
  assert.deepEqual(mesh.geometry.attributes.uv.array,uv.array);
  assert.deepEqual(mesh.geometry.attributes.color.array,oldColors);
  flex.clear();assert.equal(mesh.geometry,one.geometry);
  assert.deepEqual(pixels,savedPixels);
 }finally{
  modelBuffers.read=saved;
  for(const s of trash)s.geometry.dispose();
  deck.dispose();
  if(!cancel)Reflect.deleteProperty(globalThis,"cancelAnimationFrame");
 }
});
