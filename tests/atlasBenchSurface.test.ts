import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {buildBench} from "../app/atlas/porcine/benchAssets";
import {brushing} from "../app/atlas/porcine/benchSurface";

test("metal scuffs are repeatable sparse marks confined to the existing machining texture",()=>{
 const n=256,first=new Uint8Array(n*n*4).fill(97),next=first.slice();
 brushing(first,n);brushing(next,n);
 assert.deepEqual(first,next);
 let marked=0;
 for(let i=0;i<first.length;i+=4){
  if(first[i+3]>0)marked++;
  if(first[i]!==97||first[i+1]!==97||first[i+2]!==97)assert.fail("base brushing changed");
 }
 assert.ok(marked>600&&marked<n*n*.45);
});

test("tray and glass water beads have volume but cannot intercept a pick",()=>{
 const {root,pad}=buildBench();root.updateMatrixWorld(true);
 const drops=root.getObjectByName("bench.condensate.meniscus") as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
 assert.ok(drops&&drops.parent?.children.length===1);
 assert.ok(drops.material.transparent&&!drops.material.depthWrite);
 assert.ok((drops.geometry.index?.count??0)>3000);
 const ray=new T.Raycaster(new T.Vector3(2.71,4.126,2),new T.Vector3(0,0,-1));
 const proxy=new T.Mesh(drops.geometry,drops.material);proxy.matrixWorld.copy(drops.matrixWorld);
 assert.ok(ray.intersectObject(proxy).length>0);
 assert.equal(ray.intersectObject(drops).length,0);
 const {vertexShader,fragmentShader}=T.ShaderLib.physical;
 const shader={vertexShader,fragmentShader,uniforms:{}} as Parameters<T.Material["onBeforeCompile"]>[0];
 pad.onBeforeCompile(shader,{} as T.WebGLRenderer);
 assert.match(shader.fragmentShader,/pressedCrease/);
 assert.match(shader.fragmentShader,/roughnessFactor-.39\*moisture/);
});
