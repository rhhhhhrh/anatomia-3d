import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {buildBench} from "../app/atlas/porcine/benchAssets";
import {BenchContact} from "../app/atlas/porcine/BenchContact";

function harness(){
 const root=new T.Group();
 const lamp=new T.Vector3(-4.7,-3.1,9.8);
 const pad=new T.MeshStandardMaterial();
 const contact=new BenchContact([root],pad,lamp);
 const original=new T.WebGLRenderTarget(1,1);
 let target=original;
 const calls:{texture:string;meshes:number;shear?:number[]}[]=[];
 const device={
   getRenderTarget(){return target},
   setRenderTarget(next:T.WebGLRenderTarget){target=next},
   render(scene:T.Object3D){
     const first=scene.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>|undefined;
     calls.push({texture:target.texture.name,meshes:scene.children.length,
       shear:first?.material.uniforms.shear.value.toArray()});
   }
 };
 return {root,lamp,contact,original,calls,device,update:()=>contact.update(device as unknown as T.WebGLRenderer)};
}

test("the three tools and the two glass floors keep their independent physical ray targets",()=>{
 const {root,pad}=buildBench();root.updateMatrixWorld(true);
 assert.equal(pad.name,"nonwoven");
 const ray=new T.Raycaster();
 const hits=(x:number,y:number)=>{
   ray.set(new T.Vector3(x,y,10),new T.Vector3(0,0,-1));
   return ray.intersectObject(root,true);
 };
 for(const [x,y,id] of [[-5.92,0,"scalpel"],[-5.13,.3,"forceps"],[-4.048,.96,"scissors"]] as const){
   const hit=hits(x,y)[0];assert.ok(hit.point.z>0);
   let group:T.Object3D|null=hit.object;
   while(group&&group.userData.tool===undefined)group=group.parent;
   assert.equal(group?.userData.tool,id);
 }
 for(const [i,y] of [1.64,-1.64].entries()){
   const hit=hits(4.65,y)[0];
   assert.equal(hit.object.parent?.userData.dish,i);
   assert.ok(Math.abs(hit.point.z-.09)<1e-5);
   const material=(hit.object as T.Mesh).material as T.MeshPhysicalMaterial;
   assert.ok(material.transparent&&!material.depthWrite&&material.opacity<.2);
 }
 assert.ok(Math.abs(hits(0,0)[0].point.z)<1e-7);
});

test("bench coverage reuses view-independent geometry and follows placement, cuts, visibility, edits and lamp angle",()=>{
 const {root,calls,update,device,original,contact,lamp}=harness();
 const specimen=new T.Group();root.add(specimen);
 const mesh=new T.Mesh(new T.SphereGeometry(.5),new T.MeshStandardMaterial());specimen.add(mesh);
 let geometryDisposed=false;mesh.geometry.addEventListener("dispose",()=>geometryDisposed=true);
 assert.equal(update(),true);
 assert.deepEqual(calls.map(c=>c.texture),["bench.underside","bench.penumbra","bench.irradiance"]);
 assert.deepEqual(calls[0].shear,[0,0]);
 assert.deepEqual(calls[1].shear,[4.7/9.8,3.1/9.8]);
 assert.equal(device.getRenderTarget(),original);
 assert.equal(update(),false);
 assert.equal(calls.length,3);
 specimen.position.z=.8;assert.equal(update(),true);
 mesh.geometry.attributes.position.needsUpdate=true;assert.equal(update(),true);
 lamp.x=-3;assert.equal(update(),true);
 specimen.visible=false;assert.equal(update(),true);assert.equal(calls.at(-2)?.meshes,0);
 specimen.visible=true;assert.equal(update(),true);assert.equal(calls.at(-2)?.meshes,1);
 const cut=new T.Mesh(new T.BoxGeometry(),mesh.material);specimen.add(cut);
 assert.equal(update(),true);assert.equal(calls.at(-2)?.meshes,2);
 specimen.remove(cut);assert.equal(update(),true);
 assert.equal(calls.at(-2)?.meshes,1);assert.equal(update(),false);
 contact.dispose();assert.equal(geometryDisposed,false);assert.equal(mesh.parent,specimen);
});

test("a failed coverage render restores its caller's render target",()=>{
 const {device,original,contact,update}=harness();
 device.render=()=>{throw new Error("draw stopped")};
 assert.throws(update,/draw stopped/);
 assert.equal(device.getRenderTarget(),original);
 contact.dispose();
});
