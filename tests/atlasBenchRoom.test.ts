import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {buildBench} from "../app/atlas/porcine/benchAssets";

test("the background stays independent of first-person picks, illumination and movable tray equipment",()=>{
 const bench=buildBench(),light=new T.Vector3(-3,-1,9);
 const room=bench.room(light);
 assert.ok(!bench.root.getObjectById(room.id));
 let faces=0;
 const counter=bench.root.getObjectByName("bench.table.mineral") as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
 const m=counter.material;
 const s={uniforms:{} as Record<string,{value:unknown}>,fragmentShader:"#include <color_fragment>\n#include <aomap_fragment>",vertexShader:"#include <begin_vertex>"};
 m.onBeforeCompile(s as never,{} as T.WebGLRenderer);
 assert.equal(s.uniforms.roomLamp.value,light);
 assert.match(s.fragmentShader,/occludeFoot/);assert.match(s.fragmentShader,/patina/);
 for(const visible of [true,false,true]){
  room.visible=visible;
  (m.onBeforeRender as ()=>void)();
  assert.equal(s.uniforms.roomActive.value,Number(visible));
 }
 for(const o of room.children){
  assert.ok(o instanceof T.Mesh);assert.equal(o.castShadow,false);
  assert.equal(o.userData.tool,undefined);assert.equal(o.userData.dish,undefined);
  const g=o.geometry as T.BufferGeometry,position=g.getAttribute("position");
  assert.ok(position.array.every(Number.isFinite)&&g.index?.count);
  faces+=g.index!.count/3;
  for(let i=0;i<position.count;i++){
   if(position.getZ(i)>-.275)assert.ok(position.getY(i)>4.65||Math.abs(position.getX(i))>8.3,o.name);
  }
 }
 assert.ok(faces<32000&&room.children.length<=12);
});
