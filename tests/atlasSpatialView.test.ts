import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import type {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {defaultLook,normaliseLook,startingLook,setMode,writeLook} from "../app/atlas/appearance";
import {frameOrbit,frameSilhouette} from "../app/atlas/frameSilhouette";
import {SpatialView,cameraSpan} from "../app/atlas/spatialView";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {strokePlane,sectionPlane} from "../app/atlas/sectionPose";

const near=(a:number,b:number,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+" differs from "+b);

function setup(){
 const scene=new T.Scene(),target=new T.Vector3();
 const driver=new T.OrthographicCamera(-2.5,3.5,1.75,-2.25,.01,100);
 driver.position.set(3,-1,20);driver.lookAt(target);driver.updateProjectionMatrix();
 scene.add(new T.Mesh(new T.SphereGeometry(1.25,20,14)));
 const view=new SpatialView(driver);
 return {scene,target,driver,view};
}
test("perspective remains registered with off-axis labels, parallel reference and anchored zoom",()=>{
 const {scene,target,driver,view}=setup();
 const lens=view.update(scene,target,defaultLook);
 assert.ok(lens instanceof T.PerspectiveCamera);
 near(cameraSpan(lens).height,4);near(cameraSpan(lens).width,6);
 const project=(p:T.Vector3,c:T.Camera)=>p.clone().project(c);
 const local=new T.Vector3(.23,.46,0).applyQuaternion(driver.quaternion);
 const projected=project(local,driver),inLens=project(local,lens);
 near(inLens.x,projected.x);near(inLens.y,projected.y);
 const anchor=new T.Vector3(-.83,.42,.67).applyQuaternion(driver.quaternion);
 const at=project(anchor,lens);
 assert.ok(at.x<project(anchor,driver).x);
 const before=driver.position.clone();
 for(const factor of [1.64,1.64,3.1,2.85,1/2.85,1/3.1,1/1.64,1/1.64]){
   assert.equal(view.zoom(target,factor,.2,48,anchor),true);
   view.update(scene,target,defaultLook);
   const p=project(anchor,view.current);
   near(p.x,at.x);near(p.y,at.y);
   assert.ok(p.z<1&&p.z>-1);
   const ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2(p.x,p.y),view.current);
   near(ray.ray.distanceToPoint(anchor),0);
 }
 near(target.length(),0);near(before.distanceTo(driver.position),0);
 assert.equal(view.update(scene,target,{...defaultLook,parallel:true}),driver);
 assert.equal(view.update(scene,target,setMode(defaultLook,"diagram")),driver);
 assert.equal(view.zoom(target,NaN,.2,48),false);
});

test("framing contains a near cross-section and a distant long shaft on tall and wide screens",()=>{
 const scene=new T.Scene();
 const shaft=new T.Mesh(new T.CylinderGeometry(7,13,315,28));
 shaft.rotation.z=1.36;shaft.position.set(33,21,-37);
 const cap=new T.Mesh(new T.SphereGeometry(42,32,24));cap.position.set(-151,-29,102);
 scene.add(cap,shaft);
 for(const aspect of [.53,1.41,2.35])for(const theta of [0,.51,1.3,1.84,2.9]){
   const spin=new T.Quaternion().setFromEuler(new T.Euler(.12,theta,.2));
   const fit=frameSilhouette(scene,spin,aspect,.805,.86,true)!;
   const r=fit.range/2,driver=new T.OrthographicCamera(-r*aspect,r*aspect,r,-r,.1,12000);
   driver.position.set(0,0,3000).applyQuaternion(spin).add(fit.target);driver.quaternion.copy(spin);
   const camera=new SpatialView(driver).update(scene,fit.target,defaultLook);
   let max=0;
   for(const m of [cap,shaft]){
     const p=m.geometry.attributes.position,v=new T.Vector3();
     for(let i=0;i<p.count;i++){
       v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(camera);
       assert.ok(Math.abs(v.x)<.86001&&Math.abs(v.y)<.80501&&Math.abs(v.z)<1);
       max=Math.max(max,Math.abs(v.x)/.86,Math.abs(v.y)/.805);
     }
   }
   assert.ok(max>.75,"object should fill the viewport");
 }
});

test("a branching cavity stays inside the usable viewport for any default orbit",()=>{
 const scene=new T.Scene(),group=new T.Group();
 scene.add(group);group.position.set(31,-16,23);group.rotation.set(.2,-.5,.3);
 const phantom=new T.Mesh(new T.BoxGeometry(900,900,900));
 phantom.visible=false;group.add(phantom);
 assert.equal(frameOrbit(scene,1,.7,.86,true),undefined);
 const points:T.Vector3[]=[];
 for(const tip of [[44,30,6],[-9,-16,30],[-45,3,-22],[8,3,-53],[6,5,57]]){
   const mesh=new T.Mesh(new T.BoxGeometry(2,6,2));
   mesh.position.set(tip[0],tip[1],tip[2]);group.add(mesh);
   mesh.updateWorldMatrix(true,false);
   const pos=mesh.geometry.getAttribute("position");
   for(let i=0;i<pos.count;i++)points.push(new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld));
 }
 for(const parallel of [true,false])for(const aspect of [.68,390/422,1.45,2.1]){
   const fit=frameOrbit(scene,aspect,.69,.88,!parallel)!;
   const h=fit.range/2,w=aspect*h;
   assert.ok(h<120,"the hidden organ must not affect the cast");
   const driver=new T.OrthographicCamera(-w,w,h,-h,.01,12000);
   const view=new SpatialView(driver);
   let largest=0;
   for(let i=0;i<100;i++){
     driver.rotation.set(i*.09,i*.341,i*.13);
     driver.position.set(0,0,3000).applyQuaternion(driver.quaternion).add(fit.target);
     const cam=view.update(scene,fit.target,{...defaultLook,parallel:parallel||undefined});
     for(const p of points){
       const q=p.clone().project(cam);
       largest=Math.max(largest,Math.abs(q.x)/.88,Math.abs(q.y)/.69);
       assert.ok(Math.abs(q.z)<1);
     }
   }
   assert.ok(largest>.9&&largest<=1,JSON.stringify({aspect,parallel,largest}));
 }
});

test("a double-click makes the inspected surface point the pivot through a full turn",()=>{
 const {scene,target,driver,view}=setup();
 const hit=new T.Vector3(.3,-.14,1.12);
 view.update(scene,target,defaultLook);
 assert.ok(view.inspect(target,hit,2.15,48));
 assert.ok(driver.zoom>2);
 const eye=driver.position.distanceTo(target);
 for(let i=0;i<=32;i++){
   driver.position.set(Math.sin(i*Math.PI/16)*eye,0,Math.cos(i*Math.PI/16)*eye).add(target);
   driver.lookAt(target);
   const lens=view.update(scene,target,defaultLook);
   const point=hit.clone().project(lens),origin=target.clone().project(lens);
   near(point.x,origin.x);near(point.y,origin.y);
   near(point.x,-1/6);near(point.y,.125);assert.ok(Math.abs(point.z)<1);
 }
});

test("moving an inspection point with a pan follows the pointer even in front of the focus plane",()=>{
 const {scene,target,driver,view}=setup();
 const p=new T.Vector3(.1,.13,1.1).applyQuaternion(driver.quaternion);
 const lens=view.update(scene,target,defaultLook);
 const from=p.clone().project(lens);
 const delta=new T.Vector3(.375,-.12,0).multiplyScalar(view.panScale(p)).applyQuaternion(driver.quaternion);
 driver.position.add(delta);target.add(delta);
 const end=p.clone().project(view.update(scene,target,defaultLook));
 near(end.x-from.x,-2*.375/6);near(end.y-from.y,2*.12/4);
 view.update(scene,target,{...defaultLook,parallel:true});
 near(view.panScale(p),1);
});

test("a finite oblique perspective stroke goes through the optical centre and the visible hit, not an infinite line",()=>{
 const g=new T.SphereGeometry(1,30,20);
 const lens=new T.Vector3(0,0,5),eye=new T.Vector3(0,0,1);
 const a=new T.Vector3(-1.2,.3,0),b=new T.Vector3(.65,.62,0);
 const cut=strokePlane(g,a,b,eye,lens);
 const reverse=strokePlane(g,b,a,eye,lens);
 assert.ok(cut&&reverse);
 const plane=sectionPlane(g,cut);
 for(const p of [lens,a,b])near(plane.distanceToPoint(p),0);
 near(plane.normal.dot(sectionPlane(g,reverse).normal),1);
 near(cut.fraction,reverse.fraction);
 assert.equal(strokePlane(g,a,a,eye,lens),undefined);
 assert.equal(strokePlane(g,new T.Vector3(1.3,.3,0),new T.Vector3(2,.3,0),eye,lens),undefined);
 // Rays reaching the near side of a box are wider on the focus plane.
 const box=new T.BoxGeometry(2,2,2);
 assert.ok(strokePlane(box,new T.Vector3(1.07,.2,0),new T.Vector3(1.16,.2,0),eye,lens));
 assert.equal(strokePlane(box,new T.Vector3(1.07,.2,0),new T.Vector3(1.16,.2,0),eye),undefined);
});

test("software depth, barycentric weights and clipping agree with independent perspective rays",()=>{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,4/3,.1,40);
 camera.position.z=5;camera.focus=5;camera.updateMatrixWorld();
 const pos=new T.Float32BufferAttribute([-1.9,-1.3,1.5, 1.9,-1.3,-1.5, .1,1.4,.2],3);
 const geom=new T.BufferGeometry();
 geom.setAttribute("position",pos);
 const mat=new T.MeshStandardMaterial({side:T.DoubleSide}),mesh=new T.Mesh(geom,mat);
 scene.add(mesh);scene.updateMatrixWorld(true);
 const points=[0,1,2].map(i=>new T.Vector3().fromBufferAttribute(pos,i));
 const raster=new Rasterizer(),w=240,h=180,ray=new T.Raycaster();
 for(const clip of [false,true]){
   mat.clippingPlanes=clip?[new T.Plane(new T.Vector3(1,0,0),-.18)]:null;
   const f=raster.prepare(scene,camera,w,h);
   assert.equal(f.surfaces.length,1);
   raster.project(f.surfaces[0]);raster.triangles(f,0,0,3);
   const layer=f.layers[0];
   let hits=0,discarded=0;
   for(let y=35;y<162;y+=7)for(let x=50;x<211;x+=6){
     ray.setFromCamera(new T.Vector2(2*(x+.5)/w-1,1-2*(y+.5)/h),camera);
     const hit=ray.intersectObject(mesh)[0];
     if(!hit)continue;
     const k=y*w+x;
     if(clip&&hit.point.x<.18){
       assert.equal(layer.owner[k],0);discarded++;continue;
     }
     assert.ok(layer.owner[k]>0);
     near(layer.z[k],hit.point.z-5,.00001);
     const b=(layer.uv[k]&65535)/65535,c=(layer.uv[k]>>>16)/65535;
     const sample=points[0].clone().multiplyScalar(1-b-c).addScaledVector(points[1],b).addScaledVector(points[2],c);
     near(sample.distanceTo(hit.point),0,.00009);hits++;
   }
   assert.ok(hits>30);if(clip)assert.ok(discarded>30);
 }
 raster.dispose();
});
test("plain geometry preview and projection are reproducible in share links",()=>{
 const saved=JSON.stringify({...defaultLook,parallel:true,clay:true});
 const url=(args:string)=>new URL("http://localhost/?"+args);
 const full=startingLook(url("look=cinema&surface=tissue&projection=perspective"),saved);
 assert.equal(full.parallel,undefined);assert.equal(full.clay,undefined);assert.equal(full.cinema,true);
 assert.equal(startingLook(url("surface=clay"),null).clay,true);
 assert.equal(setMode({...defaultLook,clay:true},"diagram").clay,undefined);
 assert.deepEqual(normaliseLook({parallel:1,clay:"yes"}),defaultLook);
 const share=url("dissect=scaphoid-r&projection=parallel&surface=clay");
 writeLook(share,full,true);
 assert.equal(share.searchParams.get("dissect"),"scaphoid-r");
 assert.equal(share.searchParams.get("projection"),"perspective");
 assert.equal(share.searchParams.get("surface"),"tissue");
 assert.deepEqual(startingLook(share,saved),full);
});

test("a pinch follows the actual depth of the touched point, including at the zoom limit",()=>{
 for(const parallel of [true,false]){
   const {scene,target,driver,view}=setup();
   const look=normaliseLook({...defaultLook,realistic:true,parallel});
   const anchor=new T.Vector3(-.5,.25,1);
   let ndc=anchor.clone().project(view.update(scene,target,look));
   for(const [factor,dx,dy] of [[1.52,.08,-.03],[1.31,-.02,.015],[3.5,.04,.03],[1.5,-.01,.05],[.63,-.04,-.04]]){
     assert.equal(view.pinch(target,factor,.2,3,anchor,dx,dy),true);
     const next=anchor.clone().project(view.update(scene,target,look));
     near(next.x,ndc.x+2*dx);near(next.y,ndc.y-2*dy);ndc=next;
   }
   near(driver.zoom,3*.63);
   assert.equal(view.pinch(target,NaN,.2,3,anchor,0,0),false);
 }
});

test("optical focus follows the touched surface and clears across specimens without another selection",()=>{
 const {scene,target,view}=setup();
 view.update(scene,target,{...defaultLook,realistic:true,cinema:true});
 const canvas=Object.assign(new EventTarget(),{getBoundingClientRect:()=>({left:0,top:0,width:480,height:360})}) as HTMLCanvasElement;
 const controls={touches:{TWO:T.TOUCH.DOLLY_PAN},enabled:true,minZoom:.25,maxZoom:8,target} as OrbitControls;
 let hits=0,changed=0;
 const touched=new T.Vector3(.2,-.2,.6);
 const off=view.bindPinch(canvas,controls,()=>true,()=>{hits++;return touched},()=>{changed++});
 const finger=(type:string,id:number,x:number)=>canvas.dispatchEvent(Object.assign(new Event("pointer"+type),
   {pointerType:"touch",pointerId:id,clientX:x,clientY:165}));
 assert.equal(controls.touches.TWO,null);
 finger("down",1,200);finger("down",2,280);finger("move",1,168);finger("move",2,312);
 assert.equal(hits,1);assert.equal(changed,2);
 assert.deepEqual(view.zoomFocus,touched);
 finger("cancel",1,168);finger("move",2,335);
 assert.equal(changed,2);
 view.clearWheel(true);assert.deepEqual(view.zoomFocus,touched);
 view.clearWheel();assert.equal(view.zoomFocus,undefined);
 off();assert.equal(controls.touches.TWO,T.TOUCH.DOLLY_PAN);
 finger("down",3,200);finger("down",4,280);assert.equal(hits,1);
});
