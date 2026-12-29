import * as T from "three";
import type {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {perspective,type Look} from "./appearance";

export type AtlasCamera=T.OrthographicCamera|T.PerspectiveCamera;
const front=new T.Vector3(0,0,1);

export function focalRange(camera:AtlasCamera){
 if(camera instanceof T.PerspectiveCamera)return camera.focus;
 return 1;
}

export function cameraSpan(camera:AtlasCamera){
 const p=camera.projectionMatrix.elements,d=focalRange(camera);
 return {width:2*d/p[0],height:2*d/p[5]};
}

// The parallel camera drives OrbitControls. The display camera shares its
// focus plane, orientation and off-centre framing, so labels and hit tests
// stay in register. Zoom changes the lens without pushing it through a wall.
export class SpatialView{
 readonly perspective=new T.PerspectiveCamera();
 private centre=new T.Vector3();
 private radius=0;
 transition?:{focus:number;t:number};
 private wheelPoint?:{x:number;y:number;time:number;anchor:T.Vector3};
 private magnified?:T.Vector3;
 // Focus follows the actual surface under a zoom gesture. Keeping it
 // separate from selection lets the student inspect another cavity
 // without losing the correspondence marks on the two cut faces.
 get zoomFocus(){return this.orbit.zoom>1.005?this.magnified:undefined}
 current:AtlasCamera;
 constructor(readonly orbit:T.OrthographicCamera){this.current=orbit}

 update(scene:T.Scene,target:T.Vector3,look:Look){
   const base=this.orbit;
   base.updateMatrixWorld();
   // The space reserved for labels and toolbars is measured in pixels.
   // Three's off-centre orthographic offsets ordinarily scale with zoom.
   // Keep the image centre fixed for both the lens and its parallel view.
   if(base.right!==-base.left||base.top!==-base.bottom){
     base.updateProjectionMatrix();
     base.projectionMatrix.elements[12]/=base.zoom;
     base.projectionMatrix.elements[13]/=base.zoom;
     base.projectionMatrixInverse.copy(base.projectionMatrix).invert();
   }
   if(!perspective(look))return this.current=base;
   scene.updateMatrixWorld();
   let radius=0;
   scene.traverseVisible(mesh=>{
     if(!(mesh instanceof T.Mesh))return;
     const g=mesh.geometry as T.BufferGeometry;
     if(!g.boundingSphere)g.computeBoundingSphere();
     const sphere=g.boundingSphere!;
     const d=this.centre.copy(sphere.center).applyMatrix4(mesh.matrixWorld).length();
     radius=Math.max(radius,d+sphere.radius*mesh.matrixWorld.getMaxScaleOnAxis());
   });
   this.radius=radius;
   // Keep the complete bounding spheres in front of the near plane during
   // a full orbit, even with the tip of a long bone centred in close-up.
   const r=base.top-base.bottom;
   const normalDistance=Math.max(.05,r*2.18,radius*2.36,(radius+target.length())*1.19);
   // A new pivot and two rotated bounding spheres appear when a cut opens.
   // Blend the optical distance too, otherwise the first frame jumps even
   // when the centre and apparent height on the focus plane are unchanged.
   const d=this.transition?T.MathUtils.lerp(this.transition.focus,normalDistance,this.transition.t):normalDistance;
   const lens=this.perspective;
   lens.position.copy(front).applyQuaternion(base.quaternion).multiplyScalar(d).add(target);
   lens.quaternion.copy(base.quaternion);
   lens.near=.12*d;lens.far=d*2.15;
   lens.focus=d;
   lens.aspect=(base.right-base.left)/r;
   lens.fov=T.MathUtils.radToDeg(2*Math.atan(r/(2*d)));
   lens.zoom=base.zoom;
   lens.updateProjectionMatrix();
   const p=lens.projectionMatrix.elements,q=base.projectionMatrix.elements;
   p[8]=-q[12];p[9]=-q[13];
   lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
   lens.updateMatrixWorld();
   return this.current=lens;
 }

 // Move the orbit pivot toward the inspected point. Compensate for the
 // change in perspective scale so the point remains under the pointer.
 zoom(target:T.Vector3,factor:number,min:number,max:number,anchor?:T.Vector3){
   const driver=this.orbit;
   const old=driver.zoom,next=T.MathUtils.clamp(old*factor,min,max);
   if(old===next||!Number.isFinite(next))return false;
   if(anchor){
     const z=front.clone().applyQuaternion(driver.quaternion);
     const offset=anchor.clone().sub(target),forward=offset.dot(z);
     const depth=forward*(1-Math.max(1,old)/Math.max(1,next));
     const d=this.current instanceof T.PerspectiveCamera?this.current.focus:0;
     const delta=offset.addScaledVector(z,-forward).multiplyScalar(1-old/next*(d?1+depth/(d-forward):1)).addScaledVector(z,depth);
     if(Number.isFinite(delta.lengthSq())&&(!d||target.clone().add(delta).length()+this.radius<=d/1.19+.00001)){
       driver.position.add(delta);
       target.add(delta);
     }
   }
   driver.zoom=next;driver.updateProjectionMatrix();driver.updateMatrixWorld();
   return true;
 }

 // Change the point we orbit, rather than zooming an image crop. Restore
 // its apparent size at the new focus distance before magnifying it.
 inspect(target:T.Vector3,anchor:T.Vector3,magnification:number,max:number){
   const base=this.orbit;
   const delta=anchor.clone().sub(target);
   const zoom=base.zoom*Math.max(1,magnification/this.panScale(anchor));
   if(!Number.isFinite(zoom+delta.lengthSq())||zoom<=0)return false;
   this.clearWheel();
   base.position.add(delta);
   target.copy(anchor);
   base.zoom=Math.min(zoom,max);
   base.updateProjectionMatrix();base.updateMatrixWorld();
   return true;
 }

 // OrbitControls operates in the parallel camera's units. Translate in
 // the plane of the subject under inspection, not the centre of its box.
 panScale(anchor?:T.Vector3){
   if(!anchor||!(this.current instanceof T.PerspectiveCamera))return 1;
   const d=-anchor.clone().applyMatrix4(this.current.matrixWorldInverse).z;
   return d>0&&Number.isFinite(d)?d/this.current.focus:1;
 }
 // Two-finger gestures use the surface between the fingers as the pivot.
 // OrbitControls still owns one finger and its pointer bookkeeping. Setting
 // TWO to null prevents its screen-centred dolly from applying a second time.
 bindPinch(canvas:HTMLCanvasElement,controls:OrbitControls,enabled:()=>boolean,
     hit:(ray:T.Raycaster)=>T.Vector3|undefined,changed:()=>void){
   const points=new Map<number,T.Vector2>(),stop=new AbortController();
   const two=controls.touches.TWO;
   controls.touches.TWO=null;
   let last:{middle:T.Vector2;span:number;anchor:T.Vector3;rect:DOMRect}|undefined;
   const gesture=()=>{
     const [a,b]=points.values();
     return {middle:a.clone().lerp(b,.5),span:Math.max(8,a.distanceTo(b))};
   };
   const down=(e:PointerEvent)=>{
     if(e.pointerType!=="touch"||!controls.enabled||!enabled())return;
     points.set(e.pointerId,new T.Vector2(e.clientX,e.clientY));
     last=undefined;
     if(points.size!==2)return;
     const rect=canvas.getBoundingClientRect();
     if(!rect.width||!rect.height)return;
     const {middle,span}=gesture();
     const anchor=this.pointUnder(middle.x,middle.y,rect,controls.target,hit);
     last={middle,span,anchor,rect};
   };
   const move=(e:PointerEvent)=>{
     const point=points.get(e.pointerId);
     if(!point)return;
     point.set(e.clientX,e.clientY);
     if(!last||points.size!==2)return;
     if(!controls.enabled||!enabled()){last=undefined;return}
     const {middle,span}=gesture(),{rect,anchor}=last;
     const moved=this.pinch(controls.target,span/last.span,controls.minZoom,controls.maxZoom,anchor,
       (middle.x-last.middle.x)/rect.width,(middle.y-last.middle.y)/rect.height);
     last={middle,span,anchor,rect};
     if(moved)changed();
   };
   const up=(e:PointerEvent)=>{if(points.delete(e.pointerId))last=undefined};
   const opts={signal:stop.signal};
   canvas.addEventListener("pointerdown",down,opts);
   canvas.addEventListener("pointermove",move,opts);
   canvas.addEventListener("pointerup",up,opts);
   canvas.addEventListener("pointercancel",up,opts);
   canvas.addEventListener("lostpointercapture",up,opts);
   return ()=>{stop.abort();points.clear();controls.touches.TWO=two};
 }
 pinch(target:T.Vector3,factor:number,min:number,max:number,anchor:T.Vector3,dx:number,dy:number){
   if(!(factor>0)||!Number.isFinite(factor+dx+dy))return false;
   const zoomed=this.zoom(target,factor,min,max,anchor);
   if(!dx&&!dy)return zoomed;
   const base=this.orbit;
   const depth=anchor.clone().sub(target).dot(front.clone().applyQuaternion(base.quaternion));
   const k=(this.current instanceof T.PerspectiveCamera?1-depth/this.current.focus:1)/base.zoom;
   const offset=new T.Vector3(-dx*(base.right-base.left),dy*(base.top-base.bottom),0)
     .applyQuaternion(base.quaternion).multiplyScalar(k);
   if(!Number.isFinite(offset.lengthSq())||k<=0)return zoomed;
   base.position.add(offset);target.add(offset);base.updateMatrixWorld();
   return true;
 }
 private pointUnder(x:number,y:number,r:DOMRect,target:T.Vector3,hit:(ray:T.Raycaster)=>T.Vector3|undefined){
   const pt=new T.Vector2((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height);
   const ray=new T.Raycaster();ray.setFromCamera(pt,this.current);
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(front.clone().applyQuaternion(this.orbit.quaternion),target);
   this.magnified=hit(ray);
   return this.magnified??ray.ray.intersectPlane(plane,new T.Vector3())??target.clone();
 }
 clearWheel(keepFocus=false){
   this.wheelPoint=undefined;
   if(!keepFocus)this.magnified=undefined;
 }
 wheel(e:WheelEvent,target:T.Vector3,min:number,max:number,hit:(ray:T.Raycaster)=>T.Vector3|undefined){
   if(!e.deltaY||!(e.currentTarget instanceof HTMLCanvasElement))return false;
   e.preventDefault();e.stopImmediatePropagation();
   const {clientX:x,clientY:y,timeStamp:time}=e;
   const prev=this.wheelPoint;
   let anchor:T.Vector3;
   if(prev&&time-prev.time>=0&&time-prev.time<220&&Math.hypot(x-prev.x,y-prev.y)<1){
     anchor=prev.anchor;
   }else{
     const r=e.currentTarget.getBoundingClientRect();
     if(!r.width||!r.height)return false;
     anchor=this.pointUnder(x,y,r,target,hit);
   }
   this.wheelPoint={x,y,time,anchor};
   const mode=e.deltaMode===1?16:e.deltaMode===2?180:1;
   const amount=T.MathUtils.clamp(e.deltaY*mode*(e.ctrlKey?.006:.0014),-.58,.58);
   return this.zoom(target,Math.exp(-amount),min,max,anchor);
 }
}
