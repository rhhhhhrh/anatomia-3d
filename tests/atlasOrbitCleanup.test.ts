import assert from "node:assert/strict";
import {getEventListeners} from "node:events";
import test from "node:test";
import * as T from "three";
import {AtlasOrbitControls} from "../app/atlas/AtlasOrbitControls";

const key=(type:string)=>Object.assign(new Event(type),{key:"Control"});
function panel(doc:EventTarget){
 let root=doc;
 const canvas=Object.assign(new EventTarget(),{style:{},getRootNode:()=>root});
 const controls=new AtlasOrbitControls(new T.PerspectiveCamera(),canvas as unknown as HTMLCanvasElement);
 return {controls,detach:()=>{root=canvas}};
}
const keys=(doc:EventTarget)=>["keydown","keyup"].map(type=>getEventListeners(doc,type).length);

test("panel teardown releases the original keyboard root even after DOM detachment",()=>{
 const doc=new EventTarget();
 const other=panel(doc);
 try{
  assert.deepEqual(keys(doc),[1,0]);
  for(let i=0;i<64;i++){
   const p=panel(doc);
   assert.deepEqual(keys(doc),[2,0]);
   p.detach();
   p.controls.dispose();
   assert.deepEqual(keys(doc),[1,0]);
  }
  doc.dispatchEvent(key("keydown"));
  assert.deepEqual(keys(doc),[1,1]);
  doc.dispatchEvent(key("keyup"));
  assert.deepEqual(keys(doc),[1,0]);
 }finally{other.controls.dispose()}
 assert.deepEqual(keys(doc),[0,0]);
});

test("Ctrl held during a renderer swap leaves no temporary keyup handler",()=>{
 const doc=new EventTarget();
 for(const detached of [false,true]){
  const p=panel(doc);
  doc.dispatchEvent(key("keydown"));
  assert.deepEqual(keys(doc),[1,1]);
  if(detached)p.detach();
  p.controls.dispose();
  if(!detached)p.detach();
  assert.deepEqual(keys(doc),[0,0]);
  doc.dispatchEvent(key("keyup"));
  assert.deepEqual(keys(doc),[0,0]);
 }
});
