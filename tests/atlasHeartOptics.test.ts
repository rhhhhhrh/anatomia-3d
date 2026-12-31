import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {heartCavities,heartVessels} from "../app/atlas/dissection";
import {sectionPlane} from "../app/atlas/sectionPose";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import type {Surface} from "../app/atlas/porcine/serialSection";

const base=new URL("../public/assets/atlas/study/",import.meta.url);
function compile(m:T.Material){
 const shader={...T.ShaderLib.physical,uniforms:{}};
 m.onBeforeCompile(shader as Parameters<typeof m.onBeforeCompile>[0],{} as T.WebGLRenderer);
 return shader;
}

// Offscreen material assembly using the same two source files as the bench.
// The heart's lining presents the back of a shell, so the stock offset
// along its unflipped vertex normal would sink the receiver into the wall.
test("only the heart material adjusts directional PCF, and only the chart uses cubic magnification",async()=>{
 const db=new Catalog(JSON.parse(readFileSync(new URL("index.json",base),"utf8")) as IndexData);
 const deck=new SpecimenDeck("heart",db),read=modelBuffers.read,cancel=globalThis.cancelAnimationFrame;
 const trash:Surface[]=[];
 globalThis.cancelAnimationFrame??=()=>{};
 modelBuffers.read=async url=>{
  const file=url.split("?")[0].split("/").at(-1)!;
  assert.match(file,/^(heart|thorax)\.glb$/);
  return new Uint8Array(readFileSync(new URL("models/"+file,base))).buffer;
 };
 try{
  const {surfaces}=await deck.load(true);
  const plane=sectionPlane(deck.shape,{axis:"line",normal:[0,1,0],fraction:.5});
  const halves=await deck.divide(surfaces,[],plane,true);
  assert.ok(halves);
  trash.push(...halves.positive,...halves.negative);
  const seen=new Set<string>(),keys=new Map<string,string>();
  const stock=T.ShaderChunk.lights_fragment_begin;
  assert.match(stock,/getShadow\( directionalShadowMap/);
  for(const s of [...surfaces,...trash]){
   const m=s.material,role=m.userData.heartCoat;
   const {vertexShader:v,fragmentShader:f}=compile(m);
   assert.ok(m instanceof T.MeshPhysicalMaterial&&m.side===T.DoubleSide);
   assert.ok(!m.transparent&&m.depthWrite);
   seen.add(role);
   if(keys.has(role))assert.equal(keys.get(role),m.customProgramCacheKey());
   keys.set(role,m.customProgramCacheKey());
   assert.match(v,/vDirectionalShadowCoord\[0\]=directionalShadowMatrix\[0\]\*worldPosition/);
   assert.match(v,/defined\(SHADOWMAP_TYPE_PCF\).*NUM_DIR_LIGHT_SHADOWS == 1.*NUM_SPOT_LIGHT_SHADOWS == 0/);
   assert.ok(f.indexOf("#define getShadow heartReceiver")<f.indexOf("#include <lights_fragment_begin>"));
   assert.ok(f.indexOf("#undef getShadow")>f.indexOf("#include <lights_fragment_begin>"));
   assert.match(f,/unpackRGBAToDepth\(texelFetch\(depths/);
   assert.match(f,/col\*slope\.x.*slope\.y/);
   assert.doesNotMatch(f,/nonPerturbedNormal\s*=/);
   assert.equal(f.match(/textureLod\(map,/g)?.length??0,s.face?4:0);
   if(s.face){
    assert.equal(m.map!.image.data,m.userData.cutSurface.data);
    assert.ok(f.indexOf("textureSize(map,0)")>f.indexOf("#include <map_fragment>"));
    assert.ok(f.indexOf("textureSize(map,0)")<f.indexOf("#include <color_fragment>"));
    assert.match(f,/if\(zoom>0\.\)/);
   }
   if(heartCavities.includes(s.id!)){
    assert.equal(role,"lining");
    assert.ok(!m.map&&!s.geometry.hasAttribute("heartBed"));
   }
   if(heartVessels.includes(s.id!)){
    const attached=s.geometry.hasAttribute("heartBed");
    assert.equal(attached,role==="vessel");
    assert.equal(f.includes("float shoulder="),attached);
   }
  }
  assert.deepEqual(seen,new Set(["outer","vessel","lining","mouth","face"]));
  assert.equal(new Set(keys.values()).size,seen.size);
  assert.equal(T.ShaderChunk.lights_fragment_begin,stock);
  const plain=new T.MeshPhysicalMaterial();
  assert.doesNotMatch(compile(plain).fragmentShader,/heartReceiver|heartWeights/);
  plain.dispose();
 }finally{
  modelBuffers.read=read;
  for(const s of trash)s.geometry.dispose();
  deck.dispose();
  if(!cancel)Reflect.deleteProperty(globalThis,"cancelAnimationFrame");
 }
});
