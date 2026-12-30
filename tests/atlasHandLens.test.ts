import assert from "node:assert/strict";
import test from "node:test";
import {PerspectiveCamera,Raycaster,Vector2} from "three";
import {fullFrame,HandLens,projectFrame,zoomFrame} from "../app/atlas/porcine/HandLens";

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
