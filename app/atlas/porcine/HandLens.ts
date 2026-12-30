import type {PerspectiveCamera} from "three";

type Point={x:number;y:number};
export type ViewBox=Point&{scale:number};
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const centre={x:.5,y:.5};
export const fullFrame:ViewBox={...centre,scale:1};

// The crop belongs to the perspective frustum, never to a rendered
// bitmap. Coordinate units are relative to the visible canvas, Y down.
// Preserve the same ray under the cursor (or between the two fingers)
// until the user reaches a bound of the full specimen view.
export function zoomFrame(old:ViewBox,scale:number,from=centre,to=from):ViewBox{
 if(![old.x,old.y,old.scale,scale,from.x,from.y,to.x,to.y].every(Number.isFinite)||old.scale<=0)return fullFrame;
 scale=clamp(scale,.76,6);
 const edge=Math.min(.5,.5/scale);
 const axis=(k:"x"|"y")=>clamp(old[k]+(from[k]-.5)/old.scale-(to[k]-.5)/scale,edge,1-edge);
 return {scale,x:axis("x"),y:axis("y")};
}

export function projectFrame(camera:PerspectiveCamera,state:ViewBox){
 if(state.scale===1){if(camera.view?.enabled)camera.clearViewOffset();return}
 const w=camera.aspect,z=state.scale;
 // Three recomputes aspect from fullWidth/fullHeight. Keep that ratio
 // unchanged even after many zoom/reset cycles on a portrait viewport.
 camera.setViewOffset(w,1,(state.x-.5/z)*w,state.y-.5/z,w/z,1/z);
}


type Hooks={
 held:()=>boolean;
 busy:()=>boolean;
 heldStroke:()=>boolean;
 stopStroke:()=>void;
 draw:(frame:ViewBox)=>void;
};
type Spread={frame:ViewBox;span:number;anchor:Point};
type Drag={id:number;frame:ViewBox;anchor:Point};

export class HandLens{
 private frame=fullFrame;
 private fingers=new Map<number,Point>();
 private pinch?:Spread;
 private pan?:Drag;
 private waiting=false;
 private node?:HTMLCanvasElement;
 constructor(private hooks:Hooks){}
 get current(){return this.frame}
 set(value:ViewBox){
  this.frame=value;this.hooks.draw(value);
 }
 clearPointers(){
  const el=this.node;
  if(this.pan&&el){
   if(el.hasPointerCapture(this.pan.id))el.releasePointerCapture(this.pan.id);
   el.style.cursor=this.cursor;
  }
  this.pinch=this.pan=undefined;this.waiting=false;
  for(const id of this.fingers.keys())if(el?.hasPointerCapture(id))el.releasePointerCapture(id);
  this.fingers.clear();
 }
 private apply=(scale:number,p:Point,at=p)=>this.set(zoomFrame(this.frame,scale,p,at));
 zoom(factor:number){
  if(this.pan||this.waiting||this.hooks.heldStroke()||this.hooks.busy()||!(factor>0))return;
  this.apply(this.frame.scale/factor,centre);
 }
 closeup(anchor:Point){
  if(this.frame.scale>1.15)this.set(fullFrame);
  else this.apply(2.6,anchor,centre);
 }
 bind(el:HTMLCanvasElement,signal:AbortSignal){
  if(this.node===el)return;
  this.clearPointers();this.node=el;
  const options={capture:true,signal,passive:false};
  signal.addEventListener("abort",()=>this.clearPointers(),{once:true});
  const point=(e:MouseEvent)=>{
   const r=el.getBoundingClientRect();
   return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
  };
  function cancel(e:Event){e.preventDefault();e.stopImmediatePropagation()}
  const pair=()=>{
   const [a,b]=this.fingers.values();
   const x=(a.x+b.x)*.5,y=(a.y+b.y)*.5;
   const span=Math.hypot((a.x-b.x)*el.clientWidth,(a.y-b.y)*el.clientHeight);
   return {anchor:{x,y},span:Math.max(4,span)};
  };
  el.addEventListener("wheel",e=>{
   if(!this.hooks.held())return;
   cancel(e);
   if(this.hooks.busy()||this.hooks.heldStroke()||this.pan||this.waiting)return;
   const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1);
   const factor=Math.exp(clamp(-dy*(e.ctrlKey?.008:.00148),-.74,.74));
   this.apply(this.frame.scale*factor,point(e));
  },options);
  el.addEventListener("pointerdown",e=>{
   if(!this.hooks.held()||this.hooks.busy())return;
   if(e.pointerType!=="touch"){
    if(e.button!==2||this.hooks.heldStroke()||this.waiting)return;
    cancel(e);el.setPointerCapture(e.pointerId);
    this.cursor=el.style.cursor;this.pan={id:e.pointerId,frame:this.frame,anchor:point(e)};el.style.cursor="move";return;
   }
   this.fingers.set(e.pointerId,point(e));
   if(this.fingers.size===1&&!this.waiting)return;
   cancel(e);this.waiting=true;
   if(this.fingers.size===2){
    this.hooks.stopStroke();
    for(const id of this.fingers.keys())el.setPointerCapture(id);
    this.pinch={...pair(),frame:this.frame};
   }else el.setPointerCapture(e.pointerId);
  },options);
  el.addEventListener("pointermove",e=>{
   if(this.pan?.id===e.pointerId){
    cancel(e);
    const {frame,anchor}=this.pan;
    this.set(zoomFrame(frame,frame.scale,anchor,point(e)));return;
   }
   if(!this.fingers.has(e.pointerId))return;
   this.fingers.set(e.pointerId,point(e));
   if(!this.waiting)return;
   cancel(e);
   if(this.pinch&&this.fingers.size===2){
    const {frame,anchor,span}=this.pinch,now=pair();
    this.set(zoomFrame(frame,frame.scale*now.span/span,anchor,now.anchor));
   }
  },options);
  const finish=(e:PointerEvent)=>{
   if(this.pan?.id===e.pointerId){
    this.pan=undefined;el.style.cursor=this.cursor;cancel(e);return;
   }
   if(!this.fingers.delete(e.pointerId)||!this.waiting)return;
   cancel(e);
   this.pinch=this.fingers.size===2?{...pair(),frame:this.frame}:undefined;
   if(!this.fingers.size)this.waiting=false;
  };
  el.addEventListener("pointerup",finish,options);
  el.addEventListener("pointercancel",finish,options);
 }
 private cursor="";
}
