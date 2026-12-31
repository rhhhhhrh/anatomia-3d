import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {WebGLTextures} from "three/src/renderers/webgl/WebGLTextures.js";
import {WebGLProperties} from "three/src/renderers/webgl/WebGLProperties.js";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {assemblies} from "../app/atlas/porcine/assemblyCatalog";
import {surfaceSlopes,surfaceVolume} from "../app/atlas/volume";
import type {Catalog} from "../app/atlas/catalog";

// Run Three's real upload, cache and deallocation paths against counters.
// No context, browser or physical graphics device is opened.
function registry(){
 const noop=()=>{},info={memory:{textures:0}},uploads:unknown[]=[];
 const live=new Set<object>();
 const gl={
  RGBA:6408,RGBA8:32856,UNSIGNED_BYTE:5121,TEXTURE_3D:32879,TEXTURE0:33984,
  pixelStorei:noop,texParameteri:noop,generateMipmap:noop,
  createTexture(){const token={};live.add(token);return token},
  deleteTexture(token:object){assert.ok(live.delete(token))}
 };
 const state={activeTexture:noop,bindTexture:noop,texStorage3D:noop,
  texSubImage3D(...args:unknown[]){uploads.push(args.at(-1))}
 };
 const manager=Reflect.construct(WebGLTextures,[gl,{has:()=>false},state,new WebGLProperties(),
  {maxTextureSize:1024},{convert:(format:number)=>format===T.RGBAFormat?gl.RGBA:gl.UNSIGNED_BYTE},info]) as WebGLTextures;
 function bind(deck:SpecimenDeck){
  const {grain,slope}=(deck as unknown as {finish:{grain:T.Data3DTexture;slope:T.Data3DTexture}}).finish;
  assert.ok(grain.image.data===surfaceVolume());
  assert.ok(slope.image.data===surfaceSlopes());
  manager.setTexture3D(grain,0);manager.setTexture3D(slope,1);
  assert.equal(live.size,info.memory.textures);
  return {grain,slope};
 }
 return {bind,live,uploads};
}

test("the current deck and 32 undo entries share one upload per immutable field per renderer",()=>{
 const main=registry(),other=registry(),history:SpecimenDeck[]=[];
 const handles=new Set<T.Data3DTexture>();
 try{
  for(let i=0;i<33;i++){
   const deck=new SpecimenDeck(assemblies[i%assemblies.length].id,{} as Catalog);
   history.push(deck);
   const {grain,slope}=main.bind(deck);
   handles.add(grain);handles.add(slope);
  }
  assert.equal(handles.size,66,"decks still own independent handles");
  assert.equal(main.live.size,2);
  assert.equal(main.uploads.length,2);
  assert.ok(main.uploads[0]===surfaceVolume()&&main.uploads[1]===surfaceSlopes());
  const keep=history.at(-1)!;
  other.bind(keep);
  assert.equal(other.live.size,2);
  while(history.length>1)history.shift()!.dispose();
  assert.equal(main.live.size,2);
  main.bind(keep);
  assert.equal(main.uploads.length,2);
 }finally{for(const deck of history)deck.dispose()}
 assert.equal(main.live.size,0);assert.equal(other.live.size,0);
 // A new session must upload the same bytes again once the last owner left.
 const next=new SpecimenDeck(assemblies[0].id,{} as Catalog);
 try{main.bind(next);assert.equal(main.uploads.length,4)}
 finally{next.dispose()}
 assert.equal(main.live.size,0);
});
