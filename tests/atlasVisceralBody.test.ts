import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {modelBuffers} from "../app/atlas/bundles";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {sectionPlane} from "../app/atlas/sectionPose";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import type {Surface} from "../app/atlas/porcine/serialSection";
import {localFill} from "../app/atlas/porcine/visceralBody";
import {visceralShader,visceralSurface} from "../app/atlas/porcine/visceralFinish";

const root="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(root+"index.json","utf8")) as IndexData);
const oblique=(g:T.BufferGeometry)=>sectionPlane(g,{axis:"line",normal:[.28,-.46,1],fraction:.51});
function program(m:T.Material){
 const shader={...T.ShaderLib.physical,uniforms:{}};
 m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
 return shader;
}

test("local optical fill follows a closed shell, its scale, translation and revision",()=>{
 const box=new T.BoxGeometry(4,2,1.5),fill=localFill(box);
 assert.equal(localFill(box),fill);
 assert.ok(fill(0,0,0)>.94);
 assert.ok(fill(0,0,.75)>.4&&fill(0,0,.75)<.56);
 assert.ok(fill(2,1,.75)<.2);
 const old=fill(1.72,.87,.52);
 box.scale(2,2,2).translate(-11,3,5);
 const next=localFill(box);
 assert.notEqual(next,fill);
 assert.ok(Math.abs(next(-11+3.44,3+1.74,5+1.04)-old)<1e-5);
 const open=localFill(new T.PlaneGeometry(2,3));
 assert.equal(open(0,0,0),open(1,1.5,0));
});

test("native kidney and liver cuts shade both sides from the intact mesh, never from the outline",async()=>{
 for(const id of ["frog-kidneys","bird-liver"]){
  const part=db.byId.get(id)!;
  const bytes=readFileSync(root+"models/"+part.file+".glb");
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"");
  const obj=scene.children.find(s=>s.userData.partId===id);
  assert.ok(obj instanceof T.Mesh);
  const g:T.BufferGeometry=obj.geometry,m=new T.MeshPhysicalMaterial({color:0x8e493e});
  const intact=g.clone(),plane=oblique(g);
  visceralSurface(id,g,m);
  const coat=new T.MeshPhysicalMaterial();
  visceralShader(id,true,coat);
  const source={id,label:id,geometry:g,material:m,primary:true};
  const pair=nativeFaces(source,plane,coat);
  assert.ok(pair&&pair.positive.length&&pair.negative.length);
  const a=pair.positive[0].geometry.attributes,b=pair.negative[0].geometry.attributes;
  for(const key of ["position","color","visceralDepth"])assert.deepEqual(a[key].array,b[key].array);
  const p=new T.Vector3();
  let rim=0,core=0,nRim=0,nCore=0;
  for(let i=0;i<a.position.count;i++){
   const depth=a.visceralDepth.getX(i);
   assert.ok(Math.abs(plane.distanceToPoint(p.fromBufferAttribute(a.position,i)))<.0002);
   if(depth<.05){rim+=a.color.getY(i);nRim++}
   if(depth>.8){core+=a.color.getY(i);nCore++}
  }
  assert.ok(nRim>20&&nCore>20&&rim/nRim>1.2*core/nCore);
  const shader=program(coat);
  assert.match(shader.vertexShader,/visceralDepthValue=visceralDepth/);
  assert.doesNotMatch(shader.fragmentShader,/textureGrad\(map/);
  assert.deepEqual(g.index!.array,intact.index!.array);
  for(const name of ["normal","position"])assert.deepEqual(g.attributes[name].array,intact.attributes[name].array);
 }
});

// An actual compact bench cut should retain every exterior point, and
// both the matching chart and its interpolated UVs after a second cut.
for(const id of ["kidney-l","frog-liver"])test(id+" keeps the original exterior and authored sectional relief through oblique recutting",async()=>{
 const deck=new SpecimenDeck(id,db),read=modelBuffers.read,cancel=globalThis.cancelAnimationFrame;
 const trash:Surface[]=[];
 globalThis.cancelAnimationFrame??=()=>{};
 modelBuffers.read=async url=>{
  const file=url.split("?")[0];
  assert.match(file,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
  return new Uint8Array(readFileSync("public"+file)).buffer;
 };
 try{
  const {surfaces}=await deck.load(true),outer=surfaces.find(s=>s.primary)!;
  const shader=program(outer.material);
  assert.equal(shader.fragmentShader.includes("capsuleVein("),id==="kidney-l");
  if(id==="kidney-l"){
   const uniforms=shader.uniforms as Record<string,T.IUniform>;
   const grid=uniforms.capsuleCells.value as T.Data3DTexture;
   assert.ok(grid instanceof T.Data3DTexture&&!grid.generateMipmaps);
   assert.equal(grid.minFilter,T.NearestFilter);
   const reference=outer.material.customProgramCacheKey();
   assert.match(reference,/renal-capsule/);
   assert.ok((program(outer.material).uniforms as Record<string,T.IUniform>).capsuleCells.value===grid);
  }
  assert.match(shader.vertexShader,/labCoord=benchRest.xyz/);
  assert.match(shader.fragmentShader,/texture\(benchSlope,broad\)/);
  assert.match(shader.fragmentShader,/texture\(benchData,broad\)/);
  assert.doesNotMatch(shader.fragmentShader,/textureGrad\(map/);
  const original=outer.geometry.clone();
  const plane=oblique(deck.shape),pair=await deck.divide(surfaces,[],plane,true);
  assert.ok(pair);
  trash.push(...pair.positive,...pair.negative);
  const a=pair.positive.find(s=>s.face)!,b=pair.negative.find(s=>s.face)!;
  const m=a.material,other=b.material;
  assert.ok(m instanceof T.MeshPhysicalMaterial&&other instanceof T.MeshPhysicalMaterial);
  assert.ok(m.map instanceof T.DataTexture&&other.map instanceof T.DataTexture&&m.map.generateMipmaps&&!m.map.flipY);
  const pixels=m.map.image.data as Uint8Array,saved=pixels.slice();
  assert.equal(pixels,m.userData.cutSurface.data);
  assert.equal(pixels,other.map.image.data);
  assert.ok(pixels.some((x,i)=>i%4===3&&x>148)&&pixels.some((x,i)=>i%4===3&&x<95));
  assert.deepEqual(a.geometry.attributes.uv.array,b.geometry.attributes.uv.array);
  const key=m.customProgramCacheKey();
  visceralShader(id,true,m);
  assert.equal(m.customProgramCacheKey(),key);
  assert.equal(key,other.customProgramCacheKey());
  const {fragmentShader:f,vertexShader:v}=program(m);
  assert.doesNotMatch(v,/attribute float visceralDepth/);
  assert.doesNotMatch(f,/capsuleVein|capsuleCells/);
  assert.equal(f.match(/textureGrad\(map,/g)?.length,4);
  assert.ok(f.indexOf("sampledDiffuseColor.a")>f.indexOf("#include <map_fragment>"));
  assert.match(f,/diffuseColor.a=1\./);
  assert.match(f,/clearcoatNormal=normalize/);
  assert.ok(f.indexOf("material.clearcoat*=")>f.indexOf("#include <lights_physical_fragment>"));
  const {position:p,color:c}=original.attributes;
  const point=new T.Vector3(),lookup=new Map<string,number>();
  for(let i=0;i<p.count;i++)lookup.set(point.fromBufferAttribute(p,i).toArray().join("/"),i);
  const preserved=new Set<number>();
  for(const s of trash.filter(x=>x.primary)){
   const {position:r,color:t}=s.geometry.attributes;
   for(let i=0;i<r.count;i++){
    const j=lookup.get(point.fromBufferAttribute(r,i).toArray().join("/"));
    if(j===undefined)continue;
    for(let k=0;k<c.itemSize;k++)assert.equal(t.getComponent(i,k),c.getComponent(j,k));
    preserved.add(j);
   }
  }
  assert.equal(preserved.size,lookup.size);
  const second=sectionPlane(deck.shape,{axis:"line",normal:[1,.12,.17],fraction:.44});
  const recut=await deck.divide(pair.positive,[plane],second,true);
  assert.ok(recut);
  trash.push(...recut.positive,...recut.negative);
  const edges=new Set<string>();
  let shared=0;
  for(const side of [recut.positive,recut.negative]){
   const retained=side.find(s=>s.material===m);
   assert.ok(retained?.face&&side.some(s=>s.face&&s.material!==m));
   const {position,uv}=retained.geometry.attributes;
   for(let i=0;i<position.count;i++){
    if(Math.abs(second.distanceToPoint(point.fromBufferAttribute(position,i)))>.00015)continue;
    const uvKey=uv.getX(i)+"/"+uv.getY(i);
    if(side===recut.positive)edges.add(uvKey);
    else if(edges.has(uvKey))shared++;
   }
  }
  assert.ok(shared>15);
  assert.deepEqual(pixels,saved);
 }finally{
  for(const s of trash)s.geometry.dispose();
  deck.dispose();modelBuffers.read=read;globalThis.cancelAnimationFrame=cancel;
 }
});

test("optical relief never claims unrelated charts, mismatched buffers or lining materials",()=>{
 for(const kind of ["other","buffer","size","lining","external"]){
  const m=new T.MeshPhysicalMaterial(),bytes=new Uint8Array(64);
  m.map=new T.DataTexture(bytes,4,4);
  m.userData={nativeGrain:kind!=="external",lining:kind==="lining",
   cutSurface:{width:kind==="size"?3:4,height:4,data:kind==="buffer"?bytes.slice():bytes}};
  const key=m.customProgramCacheKey();
  visceralShader(kind==="other"?"frog-spleen":"kidney-l",true,m);
  assert.equal(m.customProgramCacheKey(),key);
  assert.equal(m.userData.visceralShader,undefined);
 }
});
