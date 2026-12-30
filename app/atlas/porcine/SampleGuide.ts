import * as T from "three";
import {extent} from "../sectionPose";
import {atDepth,outline,planWindow,type WindowPlan} from "./windowPlan";
import type {Fragment} from "./Tray";

type Preview={body:Fragment;volume:WindowPlan;member?:string};
type Target={body:Fragment;local:T.Vector3;part?:string};
const mean=(points:T.Vector2[])=>points.reduce((s,p)=>s.add(p),new T.Vector2()).divideScalar(points.length);
const coordinate=(p:T.Vector2)=>p.x.toFixed(2)+","+p.y.toFixed(2);
const closed=(p:T.Vector2[])=>p.length?"M"+p.map(coordinate).join("L")+"Z":"";

/** Only the cursor trace is in pixels. Once committed for preview, all
 * planes follow the tissue, even if the user orbits the camera. */
export class SampleGuide{
 private opening:SVGPathElement;
 private walls:SVGPathElement;
 private trace:T.Vector2[]=[];
 private radius=15;
 private preview?:Preview;
 private depth=25;
 private span=100;
 constructor(host:HTMLElement,private onDraft:(active:boolean)=>void){
  this.opening=host.querySelector<SVGPathElement>("[data-pe-rim]")!;
  this.walls=host.querySelector<SVGPathElement>("[data-pe-walls]")!;
 }
 get pending(){return this.preview}
 get drawing(){return this.trace.length>0}
 get cell(){if(this.preview)return atDepth(this.preview.volume,this.depth,this.span).cell}
 setSpan(n:number){this.span=n}
 setDepth(n:number){this.depth=n}
 reset(){
  this.trace=[];
  if(this.preview)this.onDraft(false);
  this.preview=undefined;
  this.opening.removeAttribute("d");this.walls.removeAttribute("d");
 }
 begin(xy:T.Vector2,pixelSpan:number){
  this.reset();
  this.radius=T.MathUtils.clamp(pixelSpan*.155,8,86);
  this.trace=[xy];this.draw();
 }
 record(xy:T.Vector2){
  const top=this.trace.at(-1);
  if(!top||top.distanceToSquared(xy)<4)return;
  // Bounded working set for long pen traces, only until pointer-up.
  if(this.trace.length>=256)this.trace=this.trace.filter((_,i)=>!(i%2));
  this.trace.push(xy);
 }
 draw(){if(this.drawing)this.opening.setAttribute("d",closed(outline(this.trace,this.radius)))}
 plan(camera:T.Camera,rayThrough:(p:T.Vector2)=>T.Ray,cast:(p:T.Vector2)=>Target|undefined,initial?:Target){
  const ring=outline(this.trace,this.radius);
  this.trace=[];
  if(!ring.length)return;
  const middle=cast(mean(ring));
  let t=initial&&middle?.body!==initial.body?initial:middle;
  if(!t){
   for(const p of ring){
    t=cast(p);if(t)break;
   }
  }
  if(!t)return;
  const {body,local}=t;
  const member=body.parts.length>1?t.part:undefined;
  const eye=body.native(camera.position);
  const rays=ring.map(p=>body.native(rayThrough(p).at(1,new T.Vector3())).sub(eye).normalize());
  const result=planWindow(eye,local,rays,n=>{
   let low=Infinity;
   for(const s of body.surfaces)if(!member||s.id===member)low=Math.min(low,extent(s.geometry,n).min);
   return low;
  });
  if(!result)return;
  this.preview={body,volume:result,member};
  this.onDraft(true);
  return body;
 }
 locate(camera:T.Camera,w:number,h:number){
  if(!this.preview)return;
  const {volume,body}=this.preview;
  const project=(v:T.Vector3)=>{
   const n=body.point(v).project(camera);
   return new T.Vector2((n.x+1)*w*.5,(1-n.y)*h*.5);
  };
  const {rim,base}=atDepth(volume,this.depth,this.span);
  const front=rim.map(project),floor=base.map(project);
  this.opening.setAttribute("d",closed(front));
  this.walls.setAttribute("d",closed(floor)+floor.map((p,i)=>"M"+coordinate(p)+"L"+coordinate(front[i])).join(""));
 }
}
