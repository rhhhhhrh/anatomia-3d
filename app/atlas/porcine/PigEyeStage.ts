import * as T from "three";
import {SoftwareRenderer} from "../SoftwareRenderer";
import {EyeModel,blendPose,poseOf} from "./EyeModel";
import {BenchViewport,reduced,type ViewEvents} from "./BenchViewport";
import {smooth} from "./eyeGeometry";
import {actions,destination,original,pickAction,visibleParts,type Action,type State,type Structure,type Focus,type PhysicalTool} from "./labState";

type Handlers=ViewEvents&{
 action:(id:Action)=>void;select:(id:Structure)=>void;
};
type Target={id:Structure;point:T.Vector3}|{tool:PhysicalTool}|{dish:number};
const V=T.Vector3;
export class PigEyeStage extends BenchViewport<Handlers>{
 private sample=new EyeModel();
 private state:State=original;
 private action?:{from:State;to:State;id:Action;start:number;end:()=>void};
 private pressed?:{x:number;y:number;id:number;target?:Target};
 protected get moving(){return !!this.action}
 constructor(host:HTMLDivElement,events:Handlers){
  super(host,events);
  this.sample.update(poseOf(original));
  this.mount(this.sample.root,"猪眼与器械三维实验台");
 }
 protected prepare(kind:"gpu"|"cpu"){
  if(kind==="gpu"){
   const m=this.sample.optics;
   m.lens.ior=1.412;m.lens.thickness=.47;m.lens.transmission=.86;m.lens.opacity=.95;
   m.gel.transmission=.91;m.gel.thickness=.29;m.gel.ior=1.337;m.gel.opacity=.72;
   m.cornea.transmission=.94;m.cornea.ior=1.376;m.cornea.thickness=.045;m.cornea.opacity=.66;
  }else{
   const m=this.sample.optics;
   m.lens.opacity=.56;m.cornea.opacity=.21;m.gel.opacity=.23;
  }
 }
 protected placement(mode:Focus){
  // Field of view is measured at the object, so the entire tray fits even
  // in a portrait window. Close inspection can use all of the same pixels.
  const a=this.camera.aspect;
  let width=15.38,height=9.48,tilt=.388;
  const at=new V(0,-.37,.1);
  if(mode==="specimen"){
   if(this.state.open){width=6.59;height=3.55;at.set(0,-.11,.98);tilt=.335}
   else {width=3.88;height=3.44;at.set(.08,-.055,1.09);tilt=.25}
  }
  if(mode==="anterior"||mode==="posterior"){
   at.copy(mode==="anterior"?this.sample.front.position:this.sample.rear.position);at.z-=.2;
   width=3.2;height=3.19;tilt=.15;
  }
  if(mode==="lens"||mode==="gel"){
   const subject=mode==="lens"?this.sample.lens:this.sample.gel;
   at.copy(subject.position);width=height=mode==="lens"?1.88:3.42;tilt=mode==="lens"?.69:.51;
  }
  const distance=Math.max(height,width/a)/(.55465);
  return {at,position:new V(0,-Math.sin(tilt),Math.cos(tilt)).multiplyScalar(distance).add(at)};
 }
 private cast(event:MouseEvent,onlyEye=false):Target|undefined{
   this.setRay(event);
   const visible=(hit:T.Intersection)=>{
    let p:T.Object3D|null=hit.object;
    while(p){if(!p.visible)return false;p=p.parent}
    return true;
   };
   const hits=this.ray.intersectObject(this.sample.root,true).filter(visible);
   const sample=hits.find(h=>h.object.userData.structure);
   if(sample){
    const id=sample.object.userData.structure as Structure;
    const iris=id==="cornea"&&hits.find(h=>h.object.userData.structure==="iris");
    // A transparent cornea may cover the iris, but it never permits
    // manipulating structures inside a closed globe.
    if(iris&&this.tool==="pin")return {id:"iris",point:iris.point};
    return {id,point:sample.point};
   }
   if(onlyEye)return;
   return this.castBench();
 }
 protected down=(e:PointerEvent)=>{
  if(this.action||e.button!==0)return;
  this.interrupt();this.device.domElement.focus({preventScroll:true});
  if(!e.isPrimary){this.release();return}
  const target=this.cast(e);
  this.pressed={x:e.clientX,y:e.clientY,id:e.pointerId,target};
  if(target&&"id" in target&&this.tool!=="observe"){
   this.controls.enabled=false;
   this.device.domElement.setPointerCapture(e.pointerId);
  }
 };
 protected move=(e:PointerEvent)=>{
   if(this.action||this.tool==="observe"||this.tool==="pin"||!e.isPrimary)return;
   if(e.buttons&&!this.pressed?.target)return;
   const hit=this.cast(e,true);
   if(hit&&"id" in hit){
    this.lastPointer=hit.point;this.placeTool(this.tool,hit.point,1,.12);
    this.schedule();
   }else if(this.lastPointer)this.park();
 };
 protected up=(e:PointerEvent)=>{
  const press=this.pressed;
  if(!press||press.id!==e.pointerId||e.button!==0)return;
  const t=press.target;
  const drag=Math.hypot(e.clientX-press.x,e.clientY-press.y)>8;
  this.release();this.park();
  if(this.action||!t)return;
  if("tool" in t){if(!drag)this.events.tool(t.tool);return}
  if("dish" in t){
   if(!drag){
    const id=t.dish===0?"lens":"gel";
    if(this.state[id])this.view(id);
    else this.events.notice("分样皿目前为空");
   }
   return;
  }
  if(this.tool==="pin"||this.tool==="observe"){
   if(!drag)this.events.select(t.id);
   return;
  }
  const action=pickAction(this.state,this.tool,t.id);
  if(action)this.events.action(action);
  else this.events.notice("此处没有适合该器械的模拟操作，标本保持原状");
 };
 protected release=()=>{
  const held=this.pressed;this.pressed=undefined;
  this.controls.enabled=!this.action;
  if(held&&this.device.domElement.hasPointerCapture(held.id))this.device.domElement.releasePointerCapture(held.id);
 };
 protected leave=()=>{if(!this.action&&!this.pressed&&this.lastPointer)this.park()};
 protected closeup=(e:MouseEvent)=>{
  if(this.action||this.tool!=="observe")return;
  const hit=this.cast(e);
  if(hit&&"id" in hit){
   this.view(destination(this.state,hit.id));
   if(this.state.open&&this.focus==="posterior"&&hit.point.x<-.32)this.view("anterior");
  }else if(!hit)this.view("desk");
 };
 run(from:State,to:State,id:Action,onEnd:()=>void){
  if(this.done||this.action)return;
  this.release();this.park();this.controls.enabled=false;
  this.state=to;
  this.action={from,to,id,start:performance.now(),end:onEnd};
  if(this.focus==="desk"||id==="open"||this.focus==="lens"||this.focus==="gel")this.view("specimen");
  if((id==="gel"||id==="lens")&&this.focus!=="desk")this.view("desk");
  this.schedule();
 }
 protected step(now:number){
  const {from,to,id,start,end}=this.action!;
  const duration=id==="open"?1960:id==="incise"?1400:1720;
  const t=this.device instanceof SoftwareRenderer||reduced()?1:Math.min(1,(now-start)/duration);
  const grip=smooth(t/.31)*(1-smooth((t-.78)/.22));
  const f=id==="open"?smooth((t-.54)/.46):smooth((t-.29)/.5);
  this.sample.update(blendPose(poseOf(from),poseOf(to),f));
  const at=this.sample.workPoint(id,smooth((t-.28)/.42));
  const jaws=id==="open"?Math.sin(27*t)**2:smooth((t-.25)/.13)*(1-smooth((t-.71)/.11));
  this.placeTool(actions[id].tool,at,grip,jaws);
  if(t===1){
   this.action=undefined;this.park();this.controls.enabled=true;end();
  }
 }
 restore(state:State){
  this.action=undefined;this.release();this.park();
  this.state=state;this.sample.update(poseOf(state));
  this.view("specimen");
 }

 protected locate(){
  const nodes=this.host.parentElement?.querySelectorAll<HTMLElement>("[data-pe-mark]");
  if(!nodes?.length)return;
  const used:{x:number;y:number;w:number}[]=[];
  const w=this.width,h=this.height,visible=visibleParts(this.state);
  const center=this.sample.root.position.clone().project(this.camera);
  // Project before layout. Preserve vertical anchor order even when the
  // selected structure moves to the front of the accessible list.
  const projected=Array.from(nodes,node=>{
   const id=node.dataset.peMark as Structure;
   const v=this.sample.anchor(id).project(this.camera);
   return {node,id,v};
  }).sort((a,b)=>b.v.y-a.v.y);
  for(const {node,id,v} of projected){
   const x=(v.x+1)*.5*w,y=(1-v.y)*.5*h;
   node.hidden=!!this.action||!visible.includes(id)||v.z>1||v.z< -1||x<1||x>w-1||y<2||y>h-2;
   if(node.hidden)continue;
   const side=x<w*.32?-1:x>w*.68?1:v.x>center.x?1:-1;
   const width=node.offsetWidth;
   const margin=Math.min(118,Math.max(46,w*.144));
   const left=T.MathUtils.clamp(x+(side<0?-width-margin:margin),8,w-width-8);
   const mid=left+width/2;
   const initial=T.MathUtils.clamp(y+(y<h*.5?-23:16),36,h-59);
   let top=initial;
   for(let k=0;k<14;k++){
    top=initial+(k%2?1:-1)*Math.ceil(k/2)*35;
    if(top>=30&&top<=h-52&&!used.some(r=>Math.abs(top-r.y)<31&&Math.abs(mid-r.x)<(width+r.w)/2+7))break;
   }
   if(top<28||top>h-42||used.some(r=>Math.abs(top-r.y)<30&&Math.abs(mid-r.x)<(width+r.w)/2+6)){node.hidden=true;continue}
   used.push({x:mid,y:top,w:width});
   const dx=x-mid,dy=y-top;
   node.style.transform="translate("+Math.round(left)+"px,"+Math.round(top-node.offsetHeight/2)+"px)";
   node.style.setProperty("--length",Math.hypot(dx,dy)+"px");
   node.style.setProperty("--angle",Math.atan2(dy,dx)+"rad");
  }
 }
}
