import {strict as assert} from "node:assert";
import test from "node:test";
import * as T from "three";
import {SurfaceDepth} from "../app/atlas/surfaceDepth";

function setup(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera();
 const group=new T.Group();
 group.rotation.set(.4,.8,-.2);
 group.scale.set(-1,1.1,.97);
 scene.add(group);
 const add=()=>{
   const m=new T.MeshStandardMaterial({side:T.DoubleSide});
   m.userData.surface=new T.Vector4(3,52,.48,0);
   const part=new T.Mesh(new T.SphereGeometry(.42,12,8),m);
   group.add(part);
   return part;
 };
 function render(z:SurfaceDepth,draw:(copies:T.Mesh[])=>void){
   scene.updateMatrixWorld(true);
   const fake={render(){
     const layer=scene.children.find(a=>a!==group);
     if(layer)assert.ok(layer.renderOrder<group.renderOrder);
     draw((layer?.children??[]).slice() as T.Mesh[]);
   }} as unknown as T.WebGLRenderer;
   z.render(fake,scene,camera);
 }
 return {scene,group,add,render};
}

test("early depth draws only matching opaque geometry; clipping, thin transparent layers and hidden structures are untouched",()=>{
 const {scene,group,add,render}=setup(),z=new SurfaceDepth();
 const organ=add();
 add().material.opacity=.3;
 add().material.transparent=true;
 add().material.side=T.FrontSide;
 add().material.clippingPlanes=[new T.Plane()];
 add().material.depthWrite=false;
 add().visible=false;
 add().material.visible=false;
 add().material.userData={};
 add().layers.set(1);
 add().geometry.addGroup(0,3,0);
 const n=group.children.length;
 render(z,items=>{
   assert.equal(items.length,1);
   const mesh=items[0];
   assert.notEqual(mesh,organ);
   assert.equal(mesh.geometry,organ.geometry);
   assert.deepEqual(mesh.matrixWorld,organ.matrixWorld);
   const m=mesh.material as T.Material;
   assert.equal(m.colorWrite,false);
   assert.ok(m.depthWrite);
   assert.equal(m.side,T.DoubleSide);
   assert.equal(organ.material.colorWrite,true);
 });
 assert.deepEqual(scene.children,[group]);
 assert.equal(group.children.length,n);
 group.visible=false;
 render(z,items=>assert.equal(items.length,0));
 group.visible=true;
 scene.overrideMaterial=new T.MeshNormalMaterial();
 render(z,items=>assert.equal(items.length,0));
 z.dispose();
});

test("visibility and refinement swaps update depth proxies; exceptions cannot leave occluders in picking or shadows",()=>{
 const {scene,group,add,render}=setup(),z=new SurfaceDepth(),part=add();
 let previous:T.Mesh|undefined;
 let disposals=0;
 render(z,items=>{
   previous=items[0];
   (previous.material as T.Material).addEventListener("dispose",()=>disposals++);
 });
 assert.ok(previous);
 const refined=new T.SphereGeometry(1,16,12);
 let freed=false;
 refined.addEventListener("dispose",()=>freed=true);
 part.geometry=refined;
 group.rotation.z+=.23;
 assert.throws(()=>render(z,items=>{
   assert.equal(items.length,1);
   assert.equal(items[0],previous);
   assert.equal(items[0].geometry,refined);
   assert.deepEqual(items[0].matrixWorld,part.matrixWorld);
   throw Error("context lost");
 }),/context lost/);
 assert.deepEqual(scene.children,[group]);
 assert.equal(previous.parent,null);
 assert.equal(part.parent,group);
 part.visible=false;
 render(z,items=>assert.equal(items.length,0));
 z.dispose();
 assert.equal(disposals,1);assert.equal(freed,false);
});
