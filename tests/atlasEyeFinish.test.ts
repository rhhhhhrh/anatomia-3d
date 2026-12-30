import assert from "node:assert/strict";
import {after,test} from "node:test";
import * as T from "three";
import {defaultLook} from "../app/atlas/appearance";
import {createLighting} from "../app/atlas/softwareLight";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";

const eye=new EyeVolume();
after(()=>eye.dispose());
const find=(name:string)=>eye.base.find(s=>s.material.name===name)!;
const mat=(name:string)=>find(name).material as T.MeshPhysicalMaterial;

test("enclosed fundus and suspended lens shade the real aperture and never darken the outer vessels",()=>{
 const inner=mat("retinal-capillary"),outer=mat("scleral-capillary");
 assert.notEqual(inner,outer);
 assert.equal(find("retinal-capillary").id,"retina");
 assert.equal(find("scleral-capillary").id,"sclera");
 const external=outer.color.clone(),retina=mat("retina"),lens=mat("lens");
 const coords=find("iris").geometry.attributes.position.array.slice();
 for(const kind of ["gpu","cpu"] as const){
   eye.prepare(kind);eye.setOpen(false);
   const dark=lens.color.clone(),bed=retina.color.r,branch=inner.color.r;
   assert.ok(find("vitreous").order!<find("lens").order!);
   assert.ok(find("lens").order!<find("cornea").order!);
   assert.equal(lens.transmission>0,kind==="gpu");
   eye.setOpen(true);
   assert.ok(retina.color.r>bed*10&&inner.color.r>branch*10);
   assert.ok(lens.color.r>dark.r*10);
   assert.ok(outer.color.equals(external));
   eye.setOpen(false);
   assert.ok(lens.color.equals(dark));
   assert.equal(retina.color.r,bed);
   assert.deepEqual(find("iris").geometry.attributes.position.array,coords);
 }
});

test("the CPU view separates the pupil from the iris without inserting a dark surface",()=>{
 eye.prepare("cpu");eye.setOpen(false);
 const scene=new T.Scene(),size=240,cam=new T.PerspectiveCamera(19,1,.05,20);
 for(const s of eye.base)scene.add(new T.Mesh(s.geometry,s.material));
 scene.updateMatrixWorld(true);
 cam.position.set(0,0,2.30/(2*Math.tan(T.MathUtils.degToRad(9.5))));
 cam.focus=cam.position.z;cam.updateMatrixWorld(true);
 const ray=new T.Raycaster(new T.Vector3(0,0,2),new T.Vector3(0,0,-1));
 const iris=eye.base.filter(s=>s.id==="iris").map(s=>new T.Mesh(s.geometry,s.material));
 assert.equal(ray.intersectObjects(iris).length,0);
 const raster=new Rasterizer(),frame=raster.prepare(scene,cam,size,size);
 frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
 const data=new Uint8ClampedArray(size*size*4);
 createLighting(frame,{...defaultLook,cinema:true},true)(data,0,size);
 function light(lo:number,hi:number){
   let sum=0,count=0;
   for(let y=0;y<size;y++)for(let x=0;x<size;x++){
     const r=Math.hypot(y-size/2,x-size/2);
     if(r<lo||r>hi)continue;
     const i=4*(x+y*size);
     sum+=.21*data[i]+.72*data[i+1]+.07*data[i+2];count++;
   }
   return sum/count;
 }
 const pupil=light(0,13),rim=light(28,45);
 assert.ok(pupil>0&&pupil<rim*.68);
});

test("rest-space fields are shared between the outer shell and both sides of an arbitrary cut, then released once",()=>{
 const instance=new EyeVolume();
 const plane=new T.Plane(new T.Vector3(.62,.34,-.59).normalize(),.03);
 const cuts=instance.faces(plane);
 const base=instance.base.find(s=>s.material.name==="sclera")!;
 const surfaces=[base,...cuts.positive.filter(s=>s.id==="sclera"),...cuts.negative.filter(s=>s.id==="sclera")];
 assert.equal(surfaces.length,3);
 const textures=new Set<T.Data3DTexture>();
 let released=0;
 try{
   for(const surface of surfaces){
     const code=T.ShaderLib.physical;
     const shader={uniforms:{},vertexShader:code.vertexShader,fragmentShader:code.fragmentShader} as Parameters<T.Material["onBeforeCompile"]>[0];
     surface.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
     assert.match(shader.vertexShader,/eyePoint=position/);
     assert.ok(!shader.fragmentShader.includes("gl_FragCoord"));
     for(const key of ["eyeGrain","eyeSlope"]){
       const texture=shader.uniforms[key].value;
       assert.ok(texture instanceof T.Data3DTexture&&texture.generateMipmaps);
       assert.ok(texture.image.depth>1);
       textures.add(texture);
     }
   }
   assert.equal(textures.size,2);
   for(const t of textures)t.addEventListener("dispose",()=>released++);
 }finally{
   for(const s of [...cuts.positive,...cuts.negative])s.geometry.dispose();
   instance.dispose();
 }
 assert.equal(released,2);
});
