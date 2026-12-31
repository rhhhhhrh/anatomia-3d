import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {WebGLGeometries} from "three/src/renderers/webgl/WebGLGeometries.js";
import {SectionModel} from "../app/atlas/SectionModel";
import {SectionStage} from "../app/atlas/SectionStage";
import {BenchViewport} from "../app/atlas/porcine/BenchViewport";
import {SoftwareRenderer} from "../app/atlas/SoftwareRenderer";

const noop=()=>{};
// Use the actual Three geometry registry. Only its buffer bookkeeping is
// needed, so there is no canvas or graphics device in this test.
test("replacing a section renderer releases bindings without clearing either cut face",()=>{
 const model=Object.create(SectionModel.prototype) as SectionModel;
 const map=new T.DataTexture(new Uint8Array([9,17,25,255]),1,1);
 const groups=[new T.Group(),new T.Group(),new T.Group()];
 Object.assign(model,{map,whole:groups[0],positive:groups[1],negative:groups[2]});
 const pieces=groups.map(group=>{
  const mesh=new T.Mesh(new T.PlaneGeometry(2,3),new T.MeshStandardMaterial());
  group.add(mesh);
  return mesh;
 });
 const buffers=pieces.map(p=>p.geometry.attributes.position.array);
 const stage=Object.create(SectionStage.prototype) as {detach():void};
 const renderer=Object.assign(Object.create(T.WebGLRenderer.prototype),{
  domElement:{removeEventListener:noop,remove:noop},dispose:noop,getContext:()=>({isContextLost:()=>true})
 });
 Object.assign(stage,{model,renderer,drawId:0,controls:{dispose:noop,removeEventListener:noop},studio:{dispose:noop},
  hooks:{projectNotes:noop,marks:noop,pins:noop}});
 const info={memory:{geometries:0}};
 let materials=0,maps=0;
 for(let i=0;i<8;i++){
  const registry=Reflect.construct(WebGLGeometries,[{},{remove:noop},info,{releaseStatesOfGeometry:noop}]) as WebGLGeometries;
  for(const m of pieces){
   registry.get(m,m.geometry);
   const release=()=>{materials++;m.material.removeEventListener("dispose",release)};
   m.material.addEventListener("dispose",release);
  }
  const release=()=>{maps++;map.removeEventListener("dispose",release)};
  map.addEventListener("dispose",release);
  assert.equal(info.memory.geometries,3);
  stage.detach();
  assert.equal(info.memory.geometries,0);
  assert.equal(materials,3*(i+1));assert.equal(maps,i+1);
  pieces.forEach((piece,j)=>{
   assert.ok(groups[j].children[0]===piece);
   assert.ok(piece.geometry.attributes.position.array===buffers[j]);
  });
  assert.deepEqual([...map.image.data],[9,17,25,255]);
 }
});

test("bench fallback releases a still-live context once and preserves the control target",()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 const fakeDocument={createElement:()=>({getContext:()=>({})})};
 Object.defineProperty(globalThis,"document",{configurable:true,value:fakeDocument});
 try{
  for(const lost of [true,false]){
   let forced=0,closed=0,failed=0;
   const target=new T.Vector3(2,3,5),controls={target:target.clone(),enabled:true,removeEventListener:noop,dispose:noop};
   const device=Object.assign(Object.create(T.WebGLRenderer.prototype),{
    dispose:()=>closed++,getContext:()=>({isContextLost:()=>lost}),forceContextLoss:()=>forced++
   });
   const stage=Object.create(BenchViewport.prototype) as {
    device:SoftwareRenderer;controls:{target:T.Vector3};fallback():void;
   };
   Object.assign(stage,{controls,device,release:noop,schedule:noop,measure:noop,scene:{},cancel:new AbortController(),
    events:{fail:()=>failed++},install:(next:SoftwareRenderer)=>{
      stage.device=next;
      stage.controls=Object.assign({target:new T.Vector3()},{update:noop});
    }});
   stage.fallback();
   assert.equal(failed,0);assert.equal(closed,1);assert.equal(forced,lost?0:1);
   assert.ok(stage.device instanceof SoftwareRenderer);
   assert.ok(stage.controls.target.equals(target));
   stage.device.dispose();
  }
 }finally{
  if(old)Object.defineProperty(globalThis,"document",old);
  else Reflect.deleteProperty(globalThis,"document");
 }
});
