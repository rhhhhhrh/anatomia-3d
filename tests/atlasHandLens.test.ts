import assert from "node:assert/strict";
import test from "node:test";
import {PerspectiveCamera,Raycaster,Vector2,Vector3} from "three";
import {boundGaze,centerRay,forward,fullFrame,HandLens,leanEye,projectFrame,zoomFrame} from "../app/atlas/porcine/HandLens";

test("the cursor and touch midpoint keep their actual 3D pick rays at every aspect ratio",()=>{
 for(const ratio of [16/9,390/844,1]){
  const c=new PerspectiveCamera(31,ratio,.05,100);
  c.position.set(1,-2,8);c.lookAt(-.8,1,0);c.updateMatrixWorld();
  const matrix=c.projectionMatrix.clone(),r=new Raycaster();
  const ray=(p:{x:number;y:number})=>{
   r.setFromCamera(new Vector2(p.x*2-1,1-p.y*2),c);
   return r.ray.direction.clone();
  };
  const anchor={x:.33,y:.68},centre={x:.5,y:.5};
  const before=ray(anchor),first=zoomFrame(fullFrame,2.6,anchor);
  projectFrame(c,first);
  assert.ok(before.distanceTo(ray(anchor))<1e-10);
  const next=zoomFrame(first,4.5,anchor,centre);
  projectFrame(c,next);
  assert.ok(before.distanceTo(ray(centre))<1e-10);
  projectFrame(c,fullFrame);
  assert.ok(matrix.equals(c.projectionMatrix));
  assert.ok(before.distanceTo(ray(anchor))<1e-10);
 }
});

test("overscroll clamps and leaves neither an invalid frustum nor padding when close",()=>{
 const left={x:0,y:1},right={x:1,y:0};
 assert.deepEqual(zoomFrame(fullFrame,.01,left),{scale:.76,x:.5,y:.5});
 const tiny=zoomFrame(fullFrame,30,left,right);
 assert.equal(tiny.scale,6);assert.equal(tiny.x,1/12);assert.equal(tiny.y,1-1/12);
 assert.deepEqual(zoomFrame(tiny,1,right,left),fullFrame);
 assert.deepEqual(zoomFrame(tiny,NaN),fullFrame);
 assert.deepEqual(zoomFrame(fullFrame,3,{x:Infinity,y:0}),fullFrame);
});

class TouchSurface extends EventTarget{
 clientWidth=800;clientHeight=400;style={cursor:"default"};ids=new Set<number>();
 getBoundingClientRect(){return {left:120,top:20,width:this.clientWidth,height:this.clientHeight}}
 setPointerCapture(id:number){this.ids.add(id)}
 hasPointerCapture(id:number){return this.ids.has(id)}
 releasePointerCapture(id:number){this.ids.delete(id)}
 send(type:string,id:number,x:number,mouse=false,extra={}){
  const event=Object.assign(new Event(type,{cancelable:true}),{
   pointerType:mouse?"mouse":"touch",pointerId:id,clientX:120+x*800,clientY:220,button:mouse?2:0,...extra
  });
  this.dispatchEvent(event);
  if(type==="pointerup"||type==="pointercancel")this.ids.delete(id);
  return event.defaultPrevented;
 }
}

test("pinching cancels an interrupted action and quarantines both touches until release",()=>{
 let held=true,stroke=false,busy=false,stops=0,draws=0;
 const el=new TouchSurface(),controller=new AbortController();
 const lens=new HandLens({held:()=>held,busy:()=>busy,heldStroke:()=>stroke,
  stopStroke:()=>{stroke=false;stops++},draw:()=>{draws++}});
 lens.bind(el as unknown as HTMLCanvasElement,controller.signal);
 assert.equal(el.send("pointerdown",5,.4),false);stroke=true;
 assert.equal(el.send("pointerdown",6,.6),true);
 assert.equal(stops,1);assert.equal(stroke,false);
 assert.equal(el.send("pointermove",5,.2),true);
 assert.equal(el.send("pointermove",6,.8),true);
 assert.ok(Math.abs(lens.current.scale-3)<1e-10);
 assert.equal(draws,2);
 assert.equal(el.send("pointercancel",6,.8),true);
 assert.equal(el.send("pointermove",5,.1),true);
 lens.zoom(.5);assert.equal(draws,2);
 assert.equal(el.send("pointerup",5,.1),true);
 assert.equal(el.send("pointerdown",7,.2),false);
 assert.equal(el.send("pointerup",7,.2),false);
 assert.equal(stops,1);
 assert.equal(el.send("pointerdown",8,.45,true),true);
 const x=lens.current.x;
 assert.equal(el.send("pointermove",8,.65,true),true);
 assert.ok(lens.current.x<x);
 assert.equal(el.send("pointerup",8,.65,true),true);
 assert.equal(el.style.cursor,"default");
 const old=lens.current;
 busy=true;el.send("wheel",1,.43,true,{deltaY:55});assert.equal(lens.current,old);
 busy=false;held=false;
 assert.equal(el.send("wheel",1,.43,true,{deltaY:55}),false);
 held=true;assert.equal(el.send("wheel",1,.43,true,{deltaY:55}),true);
 assert.ok(lens.current.scale<old.scale);
 el.send("pointerdown",9,.6,true);controller.abort();
 assert.equal(el.ids.size,0);
 assert.equal(el.style.cursor,"default");
 assert.equal(el.send("pointerdown",10,.6,true),false);
});

test("camera lean holds the same 3D point while zoomed without rolling the tray",()=>{
 const target=new Vector3(-.1,-2,3.8),eye=new Vector3(.105,-.572,.818).normalize().multiplyScalar(8).add(target);
 const cam=new PerspectiveCamera(31,1.6,.1,100);
 cam.up.set(0,0,1);cam.position.copy(eye);cam.lookAt(target);cam.updateMatrixWorld();
 const ray=new Raycaster(),center=new Vector2();
 const frame=zoomFrame(fullFrame,3,{x:.46,y:.58},{x:.5,y:.5});
 projectFrame(cam,frame);ray.setFromCamera(center,cam);
 const mark=ray.ray.at(7.5,new Vector3());
 assert.deepEqual(boundGaze({side:Infinity,lift:12}),forward);
 for(const side of [-99,0,11,89])for(const lift of [-49,6,35]){
  const pose=boundGaze({side,lift});
  assert.ok(Math.abs(pose.side)<=42&&Math.abs(pose.lift)<=24);
  leanEye(target,cam.position.copy(eye),pose);
  assert.ok(cam.position.z>target.z);
  assert.ok(Math.abs(cam.position.distanceTo(target)-8)<1e-8);
  cam.lookAt(target);cam.updateMatrixWorld();
  projectFrame(cam,frame);
  const shifted=centerRay(frame,mark.clone().project(cam));
  assert.equal(shifted.scale,3);projectFrame(cam,shifted);ray.setFromCamera(center,cam);
  assert.ok(ray.ray.distanceToPoint(mark)<1e-7);
 }
 assert.ok(leanEye(target,cam.position.copy(eye),forward).equals(eye));
 assert.equal(centerRay(frame,{x:1,y:NaN}),frame);
 assert.equal(centerRay(fullFrame,{x:1,y:1}),fullFrame);
});

test("shift and middle-button look gestures are distinct from cutting, zooming and panning",()=>{
 const el=new TouchSurface(),controller=new AbortController();
 let value=forward,stroke=false;
 const lens=new HandLens({
  held:()=>true,busy:()=>false,heldStroke:()=>stroke,
  stopStroke:()=>assert.fail("an existing stroke must not be discarded"),
  draw:()=>assert.fail("the zoom level must not change"),
  pose:()=>value,look:view=>{value=view}
 });
 lens.bind(el as unknown as HTMLCanvasElement,controller.signal);
 const shift={button:0,shiftKey:true};
 stroke=true;assert.equal(el.send("pointerdown",1,.4,true,shift),false);
 stroke=false;
 assert.equal(el.send("pointerdown",2,.4,true,shift),true);
 assert.equal(el.send("pointermove",2,.6,true,{clientY:120}),true);
 assert.deepEqual(value,{side:21,lift:17});
 assert.equal(el.send("pointerup",2,.6,true),true);
 assert.equal(el.send("pointerdown",3,.6,true,{button:1}),true);
 assert.equal(el.send("pointermove",3,.8,true,{clientY:60}),true);
 assert.deepEqual(value,{side:42,lift:24});
 assert.equal(el.send("pointercancel",3,.8,true),true);
 assert.equal(el.style.cursor,"default");
 assert.equal(el.send("pointermove",3,.4,true),false);
 assert.equal(el.send("pointerdown",4,.6,true,shift),true);
 controller.abort();assert.equal(el.ids.size,0);assert.equal(el.style.cursor,"default");
});
