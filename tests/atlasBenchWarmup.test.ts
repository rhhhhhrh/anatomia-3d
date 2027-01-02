import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {BenchLens} from "../app/atlas/porcine/BenchLens";

test("warmup keeps the drawing target, live parents, and pending frames separate",()=>{
 const root=new T.Scene(),visible=new T.Group(),hidden=new T.Group();
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshPhysicalMaterial());
 const other=new T.Mesh(mesh.geometry,new T.MeshPhysicalMaterial());
 visible.add(mesh);hidden.add(other);hidden.visible=false;root.add(visible,hidden);
 const camera=new T.PerspectiveCamera(),lens=new BenchLens();
 const old=new T.WebGLRenderTarget(1,1);
 let current=old,done=false;
 const collected:T.Object3D[][]=[],passes:T.Scene[]=[];
 const gl={getInternalformatParameter:()=>[4,2],getExtension:()=>({COMPLETION_STATUS_KHR:123}),
  getProgramParameter:(_p:unknown,k:number)=>{assert.equal(k,123);return done}};
 const renderer={
  domElement:{width:800,height:500},extensions:{has:()=>true},
  info:{programs:[{program:{}}]},getContext:()=>gl,
  getRenderTarget:()=>current,setRenderTarget:(target:T.WebGLRenderTarget)=>{current=target},
  compile:(batch:T.Group,eye:T.Camera,scene:T.Scene)=>{
   assert.notEqual(current,old);assert.equal(scene,root);assert.equal(camera,eye);
   collected.push([...batch.children]);
  },
  render:(layer:T.Scene)=>passes.push(layer)
 } as unknown as T.WebGLRenderer;
 try{
  assert.equal(lens.draw(renderer,root,camera,0,1,true),"linking");
  assert.equal(current,old);assert.equal(mesh.parent,visible);assert.equal(other.parent,hidden);
  assert.equal(lens.draw(renderer,root,camera,0,1,true),"linking");
  assert.equal(collected.length,1);assert.deepEqual(collected[0],[mesh]);assert.equal(passes.length,0);
  done=true;
  assert.equal(lens.draw(renderer,root,camera,0,1,true),true);
  assert.equal(lens.draw(renderer,root,camera,12,1),true);
  assert.equal(collected.length,1);assert.equal(passes.length,4);
  mesh.material.needsUpdate=true;hidden.visible=true;done=false;
  // Already interactive. Camera changes and edits never queue a new loader.
  assert.equal(lens.draw(renderer,root,camera,12,1),true);
  assert.deepEqual(collected[1],[mesh,other]);assert.equal(current,old);
  assert.equal(mesh.parent,visible);assert.equal(other.parent,hidden);
  renderer.domElement.width=0;
  assert.equal(lens.draw(renderer,root,camera,12,1),false);
 }finally{lens.dispose();old.dispose();mesh.geometry.dispose();mesh.material.dispose();other.material.dispose()}
});
