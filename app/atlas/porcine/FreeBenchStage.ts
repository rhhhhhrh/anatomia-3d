import {lineFor,flankFor} from "./bilateralCatalog";
import {firstHit} from "./firstHit";
import {jawSpan} from "./benchAssets";
import * as T from "three";
import type {Catalog} from "../catalog";
import {SoftwareRenderer} from "../SoftwareRenderer";
import {extent} from "../sectionPose";
import {CutReview,matchingCut} from "./CutReview";
import {compliantBed,SurfacePress} from "./SurfacePress";
import {StrokeRelief} from "./StrokeRelief";
import {latestIncision,MarginGrip,SlitStretch} from "./SlitStretch";
import {TissueFlex} from "./TissueFlex";
import {incision} from "./incision";
import {curvedPath,type CurvedPath} from "./curvedPath";
import {StrokeTrail,followSurface,type Trace} from "./strokeTrail";
import {boundGaze,centerRay,forward,fullFrame,HandLens,leanEye,projectFrame,type Gaze,type ViewBox} from "./HandLens";
import {HeldView} from "./HeldView";
import {bladeDefault,initialSlit,type BladeMode,type Focus,type Instrument,type PhysicalTool} from "./labState";
import type {Surface} from "./serialSection";
import {BenchViewport,type ViewEvents} from "./BenchViewport";
import {LayoutMotion,Trackball,remember,type SourcePose,type Separation} from "./manipulation";
import {SampleGuide} from "./SampleGuide";
import {benchName} from "./bilateralCatalog";
import {alternativePlane,canSection,type CarpRevision,type CarpPose} from "./assemblyCatalog";
import {describe,type BenchFile} from "./benchFiles";
import {rebuild} from "./rebuildBench";
import {SpecimenDeck} from "./SpecimenDeck";
import {Tray,moveItem,dishAt,titleFor,type Vessel,type Location,type Fragment} from "./Tray";

type Snapshot={
 pieces:{uid:number;title:string;id:string;dish:Vessel;cut:boolean;slit?:boolean;parts:string[];cuttable:boolean;carp?:CarpRevision;folded?:boolean;arched?:boolean}[];
 paired?:boolean;canStretch?:boolean;
 alternate?:ReturnType<typeof alternativePlane>;
 part?:string;solo?:boolean;canJoin?:boolean;siblingCount?:number;
 marks:{uid:number;body:number;caption:string}[];
 selected:number;undo:boolean;redo:boolean;cutCount:number;
};
export type {Snapshot};
type Handlers=ViewEvents&{
 draft:(active:boolean)=>void;
 reviewing:(active:boolean)=>void;
 stretch:(value?:number)=>void;
 update:(info:Snapshot)=>void;working:(task:string)=>void;
 magnify:(scale:number)=>void;
 gaze?:(view:Gaze)=>void;
 identify:(title:string,mark?:number)=>void;
};
type Hit={row:Location;node:T.Mesh<T.BufferGeometry>;local:T.Vector3;point:T.Vector3;name:string;part?:string};
// Limit a continuous stroke by named part even inside a single
// specimen (e.g. sclera next to orbital fat). Different draw meshes of
// one part may still meet under the blade.
const sameBed=(first:Hit,hit?:Hit):hit is Hit=>!!hit&&hit.node.visible&&hit.row===first.row&&hit.part===first.part;
type Press={
 trail?:StrokeTrail;
 soft?:true;track?:{curve?:CurvedPath;tip:T.Vector2;end:T.Vector3;middle:T.Vector3;edge:boolean;nodes:Hit["node"][]};
 id:number;from:T.Vector2;target?:Hit;bearing?:Hit;station?:ReturnType<FreeBenchStage["castBench"]>;
 pull?:T.Plane;hand?:Location;offset?:T.Vector2;preview?:Location[];roll?:Trackball;rejectedDish?:Vessel;
};
const V=T.Vector3;
const UP=new V(0,0,1);
const FULL="这一步会超出存档容量，已保留原样品。可先保存，再撤销几步或移走不用的样品。";
const DROPPED="没有足够的平面空间，保留原位置";
const pickable=(obj:T.Object3D)=>{
 for(let p:T.Object3D|null=obj;p;p=p.parent)if(!p.visible)return false;
 return true;
};

export class FreeBenchStage extends BenchViewport<Handlers>{
 readonly tray=new Tray();
 private busy=false;
 private loader?:SpecimenDeck;
 private activePart?:string;
 private solo?:{body:Fragment;id:string};
 private pressed?:Press;
 private band?:SVGLineElement;
 private curveInk?:SVGPathElement;
 private lastMove?:PointerEvent;
 private thickness=.17;
 private blade:BladeMode=bladeDefault;
 private get localized(){return this.tool==="scalpel"&&this.blade==="sample"}
 private get incisionMode(){return this.tool==="scalpel"&&this.blade==="slit"}
 private slitDepth=initialSlit.depth;
 private slitSpread=initialSlit.spread;
 private guide:SampleGuide;
 private sampling?:AbortController;
 private recovery?:AbortController;
 private rayLine=new T.Raycaster();
 private effectiveAngle=0;
 private context:"cpu"|"gpu"="gpu";
 private flight?:LayoutMotion;
 private turnMode=false;
 private pulling=false;
 private flex=new TissueFlex();
 private pressure=new SurfacePress();
 private groove=new StrokeRelief();
 private gaze:Gaze=forward;
 private readonly openingView=new T.Quaternion();
 // Move the observer, not the display frame or the stored specimen. Once
 // a review starts, its supporting arm has its own fixed reference frame.
 look(next:Gaze){
  if(!this.held||!this.tray.current||this.focus!=="hand"||this.done||this.busy||
     this.pressed||this.reviewDrag)return;
  const gaze=boundGaze(next);
  if(gaze.side===this.gaze.side&&gaze.lift===this.gaze.lift)return;
  this.interrupt();
  const frame=this.handLens.current;
  let anchor:T.Vector3|undefined;
  if(frame.scale>1){
   this.camera.updateMatrixWorld();
   const ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2(),this.camera);
   const hit=firstHit(ray,this.review?.group??this.tray.current.body.group,true,pickable);
   if(hit&&!this.held.covers(ray,hit.distance))anchor=hit.point;
  }
  this.gaze=gaze;
  this.held.clearSight(gaze.side,gaze.lift);
  this.events.gaze?.(gaze);
  const aim=this.controls.target,eye=this.camera.position;
  const base=this.held.camera(this.camera.aspect);
  base.position.sub(base.at).setLength(eye.distanceTo(aim)).add(aim);
  leanEye(aim,eye.copy(base.position),gaze);
  this.controls.update();
  if(anchor){
   this.camera.updateMatrixWorld();
   this.handLens.set(centerRay(frame,anchor.project(this.camera)));
  }
  this.showContact();
  this.schedule();
 }
 rotate(dx:number,dy:number){
  if(this.focus!=="hand"){super.rotate(dx,dy);return}
  this.look({side:this.gaze.side+dx*180/Math.PI,lift:this.gaze.lift-dy*180/Math.PI});
 }
 private handLens=new HandLens({
  pose:()=>this.gaze,
  look:g=>this.look(g),
  held:()=>this.focus==="hand",
  busy:()=>this.busy||this.done,
  heldStroke:()=>!!this.pressed||!!this.reviewDrag,
  stopStroke:()=>{if(this.reviewDrag)this.stopTurning();else if(this.pressed)this.release()},
  draw:frame=>{
   this.interrupt();
   projectFrame(this.camera,frame);
   this.events.magnify(frame.scale);
   this.schedule();
  }
 });
 resetMagnification(){
  if(this.busy||this.pressed||this.reviewDrag)return;
  this.handLens.set(fullFrame);
  this.look(forward);
  this.park();
 }
 zoom(factor:number){
  if(this.focus==="hand")this.handLens.zoom(factor);
  else super.zoom(factor);
 }
 private clearTrack(){
  this.groove.clear();delete this.device.domElement.dataset.groove;delete this.device.domElement.dataset.aperture;
 }
 private lift(){
  this.clearTrack();this.pressure.clear();delete this.device.domElement.dataset.pressure;
 }
 // A blade can start on the mat. Lock the first contact it reaches,
 // retaining the unwarped ray hit for both the stroke and the cut.
 private indent(hit?:Hit){
  const st=this.pressed,tool=this.tool;
  if(!st||this.guide.pending||this.guide.drawing||tool!=="scalpel"&&tool!=="scissors")return hit?.point;
  if(hit&&st.bearing?.row===hit.row&&st.bearing.part!==hit.part&&!hit.row.body.deck.assembly){
   this.pressure.clear();st.bearing=hit;
  }
  if(!hit||st.bearing&&(st.bearing.row!==hit.row||st.bearing.part!==hit.part)){
   if(this.pressure.active){this.lift();this.schedule()}
   return hit?.point;
  }
  st.bearing??=hit;
  const body=hit.row.body,axis=hit.local.clone().sub(body.native(this.camera.position));
  if(!this.pressure.touch(body,hit.part,hit.local,axis,tool)){
   this.lift();return hit.point;
  }
  if(st.target?.node===hit.node)st.soft=true;
  this.device.domElement.dataset.pressure=tool;
  return body.point(this.pressure.adjust(body,hit.part,hit.local));
 }
 setPull(value:boolean){
  if(this.busy)return;
  this.release();this.pulling=value;
  this.events.notice(value?this.selectedSlit()?"夹住切口一边向外拖，松开回弹":"拖动柔软部位，松开回弹 · 模拟形变":"拖动翻转整个标本");
 }
 private dropFlex(){
  this.pinch.clear();this.flex.clear();delete this.device.domElement.dataset.flex;
 }
 private tug(t:Hit,p:T.Vector2,plane:T.Plane){
  const point=this.rayThrough(p).intersectPlane(plane,new V());
  if(!point||!this.flex.active&&!this.pinch.active)return;
  const {row:{body},local,part}=t;
  const delta=body.native(point).sub(local);
  if(this.pinch.active){
   this.pinch.pull(delta);
   this.placeTool("forceps",body.point(this.pinch.adjust(body,part,local)),1,.06);
   this.schedule();return;
  }
  const lift=body.native(this.camera.position).sub(local).normalize();
  delta.addScaledVector(lift,Math.min(this.flex.radius*.17,this.flex.radius*.035+.55*delta.length()));
  this.flex.move(delta);
  this.placeTool("forceps",body.point(this.flex.adjust(body,part,local)),1,.06);
  this.schedule();
 }
 private held?:HeldView;
 private review?:CutReview;
 private spread=0;
 private reviewDrag?:{id:number;roll:Trackball;start:T.Vector2;grip:boolean};
 private opening?:{start:number;angle:number};
 private inspectionCamera?:{gaze:Gaze;eye:T.Vector3;aim:T.Vector3;aspect:number;frame:ViewBox};
 private readonly pinch=new MarginGrip();
 private readonly stretch=new SlitStretch();
 private tensioning?:{from:number;to:number;start:number};
 private selectedSlit(){
  return latestIncision(this.tray.current?.body,this.activePart,!!this.solo);
 }
 startStretch(value:number){
  if(this.busy||this.guide.pending||this.review||this.pressed||this.tool!=="observe")return;
  const target=this.selectedSlit();
  if(!target)return;
  this.settle();this.release();this.interrupt();this.park();
  if(!this.stretch.begin(this.tray.current.body,target,this.context==="cpu")){
   this.events.notice("当前视图没有可以撑开的切缘");return;
  }
  this.events.notice("正在原位查看 · 可调整撑开幅度，松开后保留原切口");
  this.stretchTo(value,true);
 }
 stretchTo(value:number,animate=false){
  if(!this.stretch.active||!Number.isFinite(value))return;
  const level=T.MathUtils.clamp(value,0,100);
  this.events.stretch(level);
  this.device.domElement.dataset.tension=String(level);
  if(animate&&this.context==="gpu"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
   this.tensioning={from:this.stretch.amount,to:level*.01,start:performance.now()};
  }else{
   this.tensioning=undefined;
   this.stretch.move(level*.01);
  }
  this.schedule();
 }
 releaseStretch(animate=false){
  if(!this.stretch.active)return;
  if(animate){
   this.events.notice("已松开 · 保留原切口和标记");
   if(this.stretch.amount>0){
    this.stretchTo(0,true);
    if(this.tensioning)return;
   }
  }
  this.tensioning=undefined;
  this.stretch.clear();
  delete this.device.domElement.dataset.tension;
  this.events.stretch(undefined);
  this.schedule();
 }
 startReview(value:number){
  if(!this.held||this.focus!=="hand"||this.guide.pending||this.busy||this.review||this.pressed)return;
  this.releaseStretch();
  const match=this.findPair();
  if(!match){this.events.notice("缺少配对的切面，原位回看需要同时保留两侧样品");return}
  this.settle();this.release();this.interrupt();
  this.inspectionCamera={gaze:this.gaze,eye:this.camera.position.clone(),aim:this.controls.target.clone(),aspect:this.camera.aspect,frame:this.handLens.current};
  this.handLens.set(fullFrame);
  const review=this.review=new CutReview(match,this.tray.state.items,!!this.solo||this.tray.current.body.parts.length===1);
  this.accessories.add(review.group);
  review.place(this.held);
  this.events.reviewing(true);
  this.events.identify("");
  const name=match.part&&benchName(this.db,match.part);
  this.events.notice((name?name+" · ":"")+(review.sliced?"薄片与两侧样品":review.count+" 件同源样品")+(review.supportedTip?" · 末端小片由相邻切面托住":"")+" · 拉开后可分别拖动翻面");
  super.view("hand",false);
  this.openingView.copy(this.camera.quaternion);
  this.openTo(value);
  if(value>0&&this.context==="gpu"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
   this.opening={start:performance.now(),angle:this.spread};
   this.renderOpening(0);
  }
 }
 private findPair(){
  const b=this.tray.current?.body;
  if(!b?.edited)return;
  const pair=matchingCut(b,this.tray.state.items,this.activePart);
  return this.solo&&pair?.part!==this.solo.id?undefined:pair;
 }
 openTo(value:number){
  if(!this.review||!this.held||!Number.isFinite(value))return;
  this.spread=T.MathUtils.clamp(value,0,100);
  this.opening=undefined;
  this.renderOpening(this.spread);
  this.schedule();
 }
 private renderOpening(value:number){
  if(!this.review||!this.held)return;
  const at=this.review.set(value,this.openingView);
  const arm=this.review.loadAt(value,this.openingView);
  if(value<1){
   super.park();this.held.releaseTool();
  }else if(arm){
   super.park();this.held.carry(arm);
  }else this.placeTool("forceps",at,1,.11);
 }
 private stopTurning(){
  const id=this.reviewDrag?.id;
  if(id!==undefined&&this.device.domElement.hasPointerCapture(id))this.device.domElement.releasePointerCapture(id);
  this.reviewDrag=undefined;this.controls.enabled=!this.busy;
 }
 endReview(){
  if(!this.review)return;
  this.stopTurning();
  this.opening=undefined;this.review.close();this.review=undefined;
  this.events.reviewing(false);
  this.events.notice("退出回看 · 各件样品和标记保持原状");
  const pose=this.inspectionCamera;
  if(pose){this.gaze=pose.gaze;this.events.gaze?.(this.gaze)}
  this.homeInHand(true);
  if(pose&&pose.aspect===this.camera.aspect){
   this.camera.position.copy(pose.eye);this.controls.target.copy(pose.aim);this.controls.update();
   this.handLens.set(pose.frame);
  }
  this.inspectionCamera=undefined;
  this.park();
 }
 private inspectPoint(e:MouseEvent){
  if(!this.review)return;
  this.setRay(e);
  const hit=firstHit(this.ray,this.review.group);
  if(!hit||this.held?.covers(this.ray,hit.distance))return;
  const surf=hit.object.userData.surface as Surface;
  const local=hit.object.worldToLocal(hit.point.clone());
  this.events.notice(titleFor(hit.object.userData.fragment)+" · "+(surf.region?.(local)??surf.label)+" · 回看中");
 }
 private contactName?:HTMLSpanElement;
 private showContact(t?:Hit){
  const tag=this.contactName;
  if(!tag)return;
  if(!t||this.guide?.pending||this.busy){tag.hidden=true;return}
  const {body}=t.row,blade=this.tool==="scalpel"||this.tool==="scissors";
  const allowed=body.cuttable||!!t.part&&canSection(t.part,body.deck.carpRevision);
  const caption=t.name+(blade&&!allowed?" · 仅观察":blade&&body.parts.length>1?" · 原位":"");
  if(tag.textContent!==caption)tag.textContent=caption;
  tag.dataset.blocked=String(blade&&!allowed);
  tag.hidden=false;
 }
 setHandScale(fixed:boolean){
  if(this.focus!=="hand"||!this.held||this.busy||this.guide.pending)return false;
  this.release();this.settle();this.held.setProportion(fixed);
  this.homeInHand(true);this.park();
  this.events.notice(fixed?"同源等比 · 分离后保留相对大小，镜头自动拉近":"适应手掌 · 每件样品单独放大显示");
  this.schedule();
  return true;
 }
 private homeInHand(reset=false){
  if(this.focus!=="hand"||!this.held||!this.tray.current)return;
  this.tray.show(this.tray.state.items);
  const refocus=this.held.place(this.tray.current,this.solo?.id);
  if(reset||refocus){this.handLens.set(fullFrame);super.view("hand",false)}
  else{
   const camera=this.held.camera(this.camera.aspect);
   this.controls.minDistance=camera.minimum;
   if(this.camera.position.distanceTo(this.controls.target)<camera.minimum)this.controls.update();
  }
 }
 protected park(){
  if(this.review){this.openTo(this.spread);return}
  super.park();this.showContact();
  this.held?.releaseTool();
  if(this.held&&this.focus==="hand"&&!this.busy&&this.tool!=="observe"&&this.tool!=="pin"&&!this.guide?.pending){
   this.held.present(this.tool,this.bench.tools[this.tool]);
  }
 }
 protected placeTool(tool:PhysicalTool,point:T.Vector3,amount:number,jaw:number){
  super.placeTool(tool,point,amount,jaw);
  if(this.focus==="hand"&&this.held){
   const start=this.pressed?.bearing?.point;
   this.held.present(tool,this.bench.tools[tool],point,!!this.pressed,jaw,start&&point.clone().sub(start));
  }
 }
 view(mode:Focus,animate=true){
  if(mode!==this.focus)this.releaseStretch();
  const switched=(mode==="hand")!==(this.focus==="hand");
  if(mode==="hand"&&!this.tray.current)return;
  if(this.focus==="hand"||mode==="hand"){
   this.handLens.clearPointers();this.handLens.set(fullFrame);
  }
  if(switched){
   this.settle();this.release();
   this.guide.reset();
   this.controls.enablePan=mode!=="hand";
   this.controls.enableRotate=mode!=="hand";
   this.controls.zoomToCursor=mode!=="hand";
   if(mode==="hand"){
    if(!this.held){
     // A whole mounted specimen uses an open palm. Avoid first
     // building a cupped glove that setup would immediately discard.
     this.held=new HeldView(this.context==="cpu",this.tray.current.body.deck.assembly?"open":"cup");
     this.accessories.add(this.held.root);
    }
    this.held.place(this.tray.current,this.solo?.id);
    if(!this.busy)this.events.notice("已托起 "+titleFor(this.tray.current.body.uid)+" · 拖动翻转，滚轮拉近");
   }else{
    this.held?.hide();
    this.tray.show(this.tray.state.items);
    if(!this.busy)this.events.notice("样品已放回原位");
   }
  }
  super.view(mode,animate&&!switched);
  if(switched)this.park();
 }
 private displayRadius(b:Fragment){
  if(this.focus==="hand"&&this.held)return this.held.radius;
  return b.radius*this.tray.factor;
 }
 protected get opticalFocus(){
  if(this.focus==="hand"&&this.held)return this.camera.position.distanceTo(this.held.center)+this.held.radius;
  return super.opticalFocus;
 }
 protected get moving(){return !!this.flight||this.flex.easing||this.pinch.easing||this.pressure.easing||!!this.opening||!!this.tensioning}
 constructor(host:HTMLDivElement,events:Handlers,private db:Catalog){
  super(host,events);
  this.contactName=host.parentElement?.querySelector<HTMLSpanElement>(".pe-contact")??undefined;
  this.curveInk=host.parentElement?.querySelector<SVGPathElement>("[data-pe-trail]")??undefined;
  this.band=host.parentElement?.querySelector<SVGLineElement>("[data-pe-stroke]")??undefined;
  this.guide=new SampleGuide(host.parentElement!,events.draft);
  this.mount(this.tray.root,"虚拟解剖自由实验台");
 }
 protected prepare(kind:"gpu"|"cpu"){
  if(kind!==this.context)this.releaseStretch();
  this.context=kind;
  this.handLens.bind(this.device.domElement,this.cancel.signal);
  for(const d of this.tray.models)d.eye?.prepare(kind);
 }
 protected step(now:number){
  if(this.tensioning){
   const {from,to,start}=this.tensioning;
   const f=T.MathUtils.clamp((now-start)/(to>0?380:285),0,1);
   this.stretch.move(from+(to-from)*f*f*(3-2*f));
   if(f===1){
    this.tensioning=undefined;
    if(to===0)this.releaseStretch();
   }
  }
  if(this.opening){
   const f=T.MathUtils.clamp((now-this.opening.start)/(this.review?.layout.paired?765:540),0,1);
   this.renderOpening(this.opening.angle*f*f*(3-2*f));
   if(f>=1)this.opening=undefined;
  }
  if(this.pinch.easing){
   this.pinch.relax(now);
   if(!this.pinch.active)delete this.device.domElement.dataset.flex;
  }
  if(this.flex.easing){
   this.flex.relax(now);
   if(!this.flex.active)delete this.device.domElement.dataset.flex;
  }
  if(this.pressure.easing){
   this.pressure.relax(now);
   if(!this.pressure.active)delete this.device.domElement.dataset.pressure;
  }
  if(!this.flight?.advance(now))this.flight=undefined;
 }
 private settle(){
  if(this.opening)this.openTo(this.spread);
  if(this.flex.easing||this.pinch.easing)this.dropFlex();
  if(this.pressure.easing)this.lift();
  if(!this.flight)return;
  this.flight.end();this.flight=undefined;
  this.schedule();
 }
 private previous(){
  this.settle();return remember(this.tray.state.items);
 }
 private animate(old:SourcePose,split?:Separation){
  if(this.focus==="hand"||this.context==="cpu"||matchMedia("(prefers-reduced-motion: reduce)").matches||this.done)return;
  this.flight=new LayoutMotion(old,this.tray.state.items,performance.now(),split,split?690:440);
  this.schedule();
 }
 protected placement(mode:Focus){
  const a=this.camera.aspect;
  if(mode==="hand"&&this.held){
   this.held.clearSight(this.gaze.side,this.gaze.lift);
   const shot=this.held.camera(a);
   this.camera.near=shot.near;this.camera.far=100;
   this.controls.minDistance=shot.minimum;
   this.camera.updateProjectionMatrix();
   if(this.review){
    const {aim,frame}=this.review.layout;
    const eye=shot.position.clone().sub(shot.at);
    const across=new V().crossVectors(UP,eye).normalize();
    shot.at.addScaledVector(across,aim);
    const distance=Math.max(eye.length(),frame/(Math.max(.1,a)*.5));
    shot.position.copy(shot.at).addScaledVector(eye.normalize(),distance);
   }
   leanEye(shot.at,shot.position,this.gaze);
   return shot;
  }
  const at=new V(0,-.37,.1);
  let width=15.42,height=9.6,tilt=.382;
  const {items}=this.tray.state;
  if(items.length&&mode!=="desk"){
   const list=mode==="specimen"?[this.tray.current]:mode==="related"&&this.tray.siblings.length?this.tray.siblings:items;
   const box=new T.Box3();
   for(const row of list)box.union(row.body.extents.clone().translate(row.body.group.position));
   if(mode==="specimen"&&this.solo){
    box.makeEmpty();
    for(const mesh of this.solo.body.group.children)if(mesh.visible)box.expandByObject(mesh);
   }
   const size=box.getSize(new V());box.getCenter(at);
   const close=mode==="related"||mode==="specimen"&&this.tray.current.body.parts.length>0;
   const min=close?.04:1.025;
   at.y-=Math.min(.076,size.y*.055);tilt=.282;
   width=Math.max(min,size.x+size.z*.28)*1.32;height=Math.max(min,size.y+size.z*.42)*1.36;
  }
  const distance=Math.max(height,width/a)/.55465;
  this.camera.near=Math.min(.055,distance*.018);
  this.controls.minDistance=Math.min(1.46,Math.max(.018,distance*.24));
  this.camera.far=Math.max(100,distance+40);this.camera.updateProjectionMatrix();
  return {at,position:new V(0,-Math.sin(tilt),Math.cos(tilt)).multiplyScalar(distance).add(at)};
 }
 private clearPart(){
  if(this.solo){
   for(const node of this.solo.body.group.children)node.visible=true;
   this.solo.body.displayLine(false);
   this.solo=undefined;
  }
 }
 private focusPart(body:Fragment,id:string){
  this.clearPart();
  if(flankFor(id))body.displayLine(true);
  for(const node of body.group.children)node.visible=node.userData.surface.id===id;
  this.solo={body,id};
 }
 private pickPart(key?:string){
  const body=this.tray.current?.body;
  if(!body?.deck.assembly){this.activePart=undefined;this.clearPart();return}
  if(this.solo&&(this.solo.body!==body||key&&key!==this.solo.id))this.clearPart();
  const parts=body.parts;
  const candidate=key??this.activePart;
  this.activePart=candidate&&parts.includes(candidate)?candidate:body.deck.assembly.parts.find(id=>parts.includes(id));
 }
 choosePart(key:string,solo:boolean){
  const body=this.tray.current?.body;
  if(this.busy||!body?.parts.includes(key)||body.parts.length<2)return;
  this.release();this.settle();this.guide.reset();
  this.releaseStretch();this.pickPart(key);
  if(solo)this.focusPart(body,key);else this.clearPart();
  this.events.identify("");
  this.change((solo?"单看部位 · ":"组合内选中 · ")+benchName(this.db,key),"specimen");
 }
 detach(ids:string[],keepMain=false){
  if(this.busy||!this.tray.current)return;
  this.release();this.guide.reset();
  const old=this.previous(),parent=this.tray.current.body;
  if(!this.tray.detach(ids,keepMain)){this.events.notice(DROPPED);return}
  this.clearPart();this.events.identify("");this.pickPart(keepMain?undefined:ids[0]);
  this.change(this.tray.state.message,keepMain||this.tray.current.body.radius*this.tray.factor<.45?"specimen":"group");
  this.animate(old,{parent,normal:new V(),parts:true});
 }
 join(){
  if(this.busy||!this.tray.current)return;
  this.release();this.guide.reset();this.settle();
  if(!this.tray.join()){this.events.notice("无法合并，请检查同组部位和可用空间");return}
  this.clearPart();this.events.identify("");
  this.change(this.tray.state.message,"group");
 }
 private allowCut(row:Location,member?:string){
  if(row.body.cuttable||member&&row.body.parts.length>1&&row.body.parts.includes(member)&&canSection(member,row.body.deck.carpRevision))return true;
  this.guide.reset();this.tray.select(row.body.uid);this.events.identify("");this.pickPart(member);
  const label=member&&benchName(this.db,member);
  this.change((label||"当前部位")+" 可观察、翻转和标记，暂不支持切分"+(row.body.parts.length>1?"。可从列表选择标有「可切」的部位。":""));
  return false;
 }
 private afterCut(member?:string){
  if(member&&this.solo?.id===member){
   // A modified organ can have several surfaces. Keep the isolated
   // view instead of hiding those surfaces behind an intact exterior.
   this.focusPart(this.tray.current.body,member);
  }
  this.events.identify("");this.change(this.tray.state.message,this.frameCut());
 }
 private frameCut():Focus{
  const c=this.tray.current?.body;
  return c?.records.size?"specimen":c?.deck.assembly&&c.edited&&this.tray.siblings.length>1?"related":"group";
 }
 private axisSuggestion(){
  const b=this.tray.current?.body;
  if(!b?.deck.assembly)return;
  const id=b.parts.length===1?b.parts[0]:this.activePart;
  if(id&&!(b.parts.length===1?b.edited:b.records.has(id)))return alternativePlane(id);
 }
 private change(message?:string,view?:Focus){
  if(this.done)return;
  const {tray}=this,s=tray.state;
  this.pickPart();
  const slit=this.selectedSlit();
  if(this.stretch.active&&!this.stretch.matches(tray.current?.body,slit))this.releaseStretch();
  this.events.update({
   canStretch:!!slit,
   pieces:s.items.map(({body,dish})=>({uid:body.uid,title:titleFor(body.uid),id:body.deck.id,dish,cut:body.edited,slit:body===tray.current?.body?!!slit:!!latestIncision(body),parts:body.parts,cuttable:body.cuttable,carp:body.deck.carpRevision,folded:body.deck.folded,arched:body.deck.arched})),
   paired:!!this.findPair(),alternate:this.axisSuggestion(),part:this.activePart,solo:!!this.solo,siblingCount:tray.siblings.length,canJoin:!!tray.current?.body.deck.assembly&&tray.current.body.mountable&&tray.uncut.length>1,
   marks:s.marks.map(({uid,body,caption})=>({uid,body,caption})),
   selected:s.selected,undo:tray.canUndo,redo:tray.canRedo,cutCount:tray.cuts
  });
  if(message)this.events.notice(message);
  if(this.focus==="hand")this.homeInHand();
  else if(view)this.view(view);
  this.schedule();
 }
 private start(text:string){
  this.releaseStretch();
  this.handLens.clearPointers();
  this.settle();this.guide.reset();this.release();this.park();this.busy=true;this.controls.enabled=false;
  this.events.working(text);
 }
 private finish(){
  if(this.done)return;
  this.tray.sweep();
  this.busy=false;this.controls.enabled=true;this.events.working("");this.park();this.schedule();
 }
 async load(id:string,replace=false,held=false,folded:CarpPose=false){
  if(this.busy||this.done)return;
  this.start("正在准备三维标本");
  try{
   const deck=this.loader=new SpecimenDeck(id,this.db,false,undefined,folded);
   deck.eye?.prepare(this.context);
   const ok=await this.tray.add(deck,this.context==="cpu",replace);
   if(this.done)return;
   if(!ok){this.events.notice(DROPPED);return}
   this.loader=undefined;
   this.events.identify("");
   this.change(held?"已托起标本 · 拖动翻面，双击看局部":this.tray.state.message,held?"hand":"desk");
   if(this.context==="gpu"){
    this.linking=true;
    this.events.working("正在准备标本光照");
    this.schedule();
   }
  }catch{
   if(!this.done){
    if(!this.tray.state.items.length)this.events.fail();
    else this.events.notice("新标本未载入，桌上的标本已保留");
   }
  }finally{this.loader?.dispose();this.loader=undefined;if(!this.linking)this.finish()}
 }
 cancelStroke(){
  if(this.busy||!this.pressed||!this.incisionMode||this.pressed.station)return false;
  this.pauseGesture();this.events.notice("已取消划动 · 标本保持原样");
  return true;
 }
 pauseGesture(){this.handLens.clearPointers();if(!this.busy){this.settle();if(this.reviewDrag)this.stopTurning();if(this.pressed)this.release()}}
 save(title:string){
  if(this.done||this.busy||this.guide.pending)throw Error("busy");
  return describe(this.tray.state,title);
 }
 cancelLoad(){this.recovery?.abort()}
 async recover(file:BenchFile){
  if(this.busy||this.done)return;
  const job=this.recovery=new AbortController();
  this.start("正在恢复实验台");
  try{
   await rebuild(this.tray,this.db,file,this.context,job.signal,(i,n)=>{
    if(!this.done)this.events.working("正在恢复实验台 · "+i+" / "+n);
   });
   if(this.done)return;
   this.prepare(this.context);
   this.events.identify("");
   this.change(this.tray.state.message,this.frameCut());
  }catch{
   if(!this.done)this.events.notice(job.signal.aborted?"已取消恢复，原样品已保留":"存档还原失败，原样品已保留");
  }finally{this.recovery=undefined;this.finish()}
 }
 private xy(e:MouseEvent){
  const b=this.device.domElement.getBoundingClientRect();
  return new T.Vector2(e.clientX-b.left,e.clientY-b.top);
 }
 private pointOnPad(){
  const hit=this.ray.ray.intersectPlane(new T.Plane(UP,0),new V());
  return hit?new T.Vector2(hit.x,hit.y):undefined;
 }
 private hit(e:MouseEvent):Hit|undefined{
  this.setRay(e);return this.intersect(this.ray);
 }
 private intersect(ray:T.Raycaster):Hit|undefined{
  // The lateral line is a labelled overlay on the flank. It has its own
  // selection ray in observe mode, but must not interrupt a blade crossing
  // the intact skin. Detached and isolated parts still own their rays.
  const accept=this.incisionMode&&!this.solo?(node:T.Object3D)=>{
   if(!pickable(node))return false;
   const skin=flankFor(node.userData.surface?.id);
   return !skin||!this.tray.state.items.some(t=>t.body.uid===node.userData.fragment&&t.body.parts.includes(skin));
  }:pickable;
  const first=firstHit(ray,this.focus==="hand"?this.tray.current.body.group:this.tray.root,true,accept);
  if(!first||this.focus==="hand"&&this.held?.covers(ray,first.distance))return;
  const row=this.tray.state.items.find(i=>i.body.uid===first.object.userData.fragment);
  if(!row)return;
  const local=row.body.native(first.point);
  const s=first.object.userData.surface as Surface;
  return {row,node:first.object as T.Mesh<T.BufferGeometry>,local,point:first.point,part:s.id,name:s.region?.(local)??s.label};
 }
 private rayThrough(p:T.Vector2){
  const ndc=new T.Vector2(p.x*2/this.width-1,1-p.y*2/this.height);
  this.rayLine.setFromCamera(ndc,this.camera);
  return this.rayLine.ray;
 }
 // Choose the foremost piece actually crossed by the finite gesture,
 // including a gesture that starts on empty mat and ends off the sample.
 private lineTarget(a:T.Vector2,b:T.Vector2,hit?:Hit){
  if(hit)return {row:hit.row,contact:hit.local,part:hit.part};
  const delta=a.distanceTo(b),n=Math.min(112,Math.max(4,Math.ceil(delta/6)));
  const point=new T.Vector2();
  const candidates=(this.focus==="hand"?[this.tray.current]:this.tray.state.items).map(row=>({
   row,sphere:new T.Sphere(this.focus==="hand"&&this.held?this.held.center:row.body.group.position,this.displayRadius(row.body))
  }));
  for(let i=0;i<=n;i++){
   const ray=this.rayThrough(point.lerpVectors(a,b,i/n));
   let first:{row:Location;contact:T.Vector3;part?:string}|undefined,near=Infinity;
   for(const {row,sphere} of candidates){
    if(!ray.intersectsSphere(sphere))continue;
    const t=firstHit(this.rayLine,row.body.group,true,pickable);
    if(t&&t.distance<near){near=t.distance;first={row,contact:row.body.native(t.point),part:t.object.userData.surface?.id}}
   }
   if(first&&!(this.focus==="hand"&&this.held?.covers(this.rayLine,near)))return first;
  }
 }
 private stroke(row:Location,a:T.Vector2,b:T.Vector2,contact:T.Vector3){
  const body=row.body;
  const eye=body.native(this.camera.position);
  const x=body.native(this.rayThrough(a).at(1,new V()));
  const y=body.native(this.rayThrough(b).at(1,new V()));
  const normal=new V().crossVectors(x.sub(eye),y.sub(eye));
  if(normal.lengthSq()<1e-18)return;
  normal.normalize();
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,eye);
  if(this.effectiveAngle){
   // Pivot at the first surface contact so tilting the tool does not
   // silently move the cut away from the place the pointer touched.
   const midpoint=plane.projectPoint(contact,new V());
   const axis=new V().crossVectors(normal,eye.clone().sub(midpoint)).normalize();
   normal.applyAxisAngle(axis,this.effectiveAngle);
   plane.setFromNormalAndCoplanarPoint(normal,midpoint);
  }
  return plane;
 }
 private strokeSupport(start:Hit){
  const body=start.row.body,member=body.parts.length>1?start.part:undefined;
  return (axis:T.Vector3)=>{
   let min=Infinity;
   for(const s of body.surfaces)if(!member||s.id===member)min=Math.min(min,extent(s.geometry,axis).min);
   return min;
  };
 }
 private strokeOpening(start:Hit,samples:T.Vector3[],eye:T.Vector3){
  return incision(samples,eye,this.strokeSupport(start),this.slitDepth,this.slitSpread);
 }
 private bendTrack(st:Press,trace:Trace){
  const start=st.target;
  if(!start||!trace.bent||trace.invalid||trace.extent<8)return;
  const {body}=start.row,eye=body.native(this.camera.position);
  const layer=start.node.userData.surface as Surface;
  const track=followSurface(trace.points,start,eye,p=>{
   this.rayThrough(p);
   const hit=this.intersect(this.rayLine);
   if(!sameBed(start,hit))return;
   const next=hit.node.userData.surface as Surface;
   // A previous cut wall can be the start of an edit. It must never
   // act as a stepping stone between two disjoint patches of skin.
   if(layer!==next&&(layer.face||next.face))return;
   return hit;
  });
  if(!track)return;
  const {tip,hits,edge}=track;
  const curve=curvedPath(hits.map(h=>h.local),eye,this.strokeSupport(start),this.slitDepth,this.slitSpread);
  if(!curve)return;
  const nodes=[...new Set(hits.map(h=>h.node))];
  const overlay=lineFor(start.part);
  if(overlay){
   const line=body.group.children.find(p=>p.visible&&p.userData.surface?.id===overlay);
   if(line instanceof T.Mesh)nodes.push(line);
  }
  return {curve,tip:tip.sub(st.from),end:hits[hits.length-1].local,
   middle:hits[hits.length>>1].local,edge,nodes};
 }
 private traceGroove(start:Hit,track:NonNullable<Press["track"]>){
  const layers=track.nodes.map(mesh=>{
   const surface=mesh.userData.surface as Surface;
   return {mesh,source:surface.geometry,
    lining:surface.primary&&!surface.face?start.row.body.deck.liningFor(surface):undefined};
  });
  if(track.curve)return this.groove.showCurve(layers,track.curve,this.slitDepth);
  const eye=start.row.body.native(this.camera.position);
  const opening=this.strokeOpening(start,[start.local,track.middle,track.end],eye);
  return this.groove.showLayers(layers,start.local,track.end,track.middle,
   eye,this.slitSpread,this.slitDepth,opening);
 }
 // A single organ can span more than one draw mesh. At the edge of a
 // mounted member, keep the covered span instead of pressing into its
 // neighbour. The final edit resamples the original, unwarped geometry.
 private drawGroove(st:Press,to:T.Vector2,target?:Hit,trace?:Trace){
  const start=st.target;
  if(!start||!this.incisionMode)return false;
  if(trace?.bent){
   st.track=this.pressure.rest(()=>this.bendTrack(st,trace));
   if(!st.track||!st.soft||!this.traceGroove(start,st.track))return false;
   this.device.domElement.dataset.groove="pressure";
   if(this.groove.open)this.device.domElement.dataset.aperture="live";
   return true;
  }
  if(st.track?.curve)st.track=undefined;
  if(!st.soft||st.from.distanceToSquared(to)<64)return false;
  const body=start.row.body;
  const compatible=(hit?:Hit):hit is Hit=>sameBed(start,hit)&&
   compliantBed(hit.part??body.deck.id,(hit.node.userData.surface as Surface).material.userData.tissue);
  const draw=(track:NonNullable<Press["track"]>)=>{
   if(!this.traceGroove(start,track))return false;
   this.device.domElement.dataset.groove="pressure";
   if(this.groove.open)this.device.domElement.dataset.aperture="live";
   return true;
  };
  const cursor=to.clone().sub(st.from),prior=st.track;
  const lastAligned=prior&&cursor.dot(prior.tip)>=prior.tip.lengthSq()&&
    Math.abs(prior.tip.cross(cursor))<1.5*cursor.length();
  if(!compatible(target)&&prior?.edge&&lastAligned)return draw(prior);
  const span=this.pressure.rest(()=>{
   const sample=(t:number)=>{
    this.rayThrough(st.from.clone().addScaledVector(cursor,t));
    const hit=this.intersect(this.rayLine);
    return compatible(hit)?hit:undefined;
   };
   let end=compatible(target)?target:undefined;
   let middle=sample(.5),reach=1;
   const edge=!middle||!end;
   if(edge){
    let hi=middle?1:.5;
    reach=middle ? .5 : 0;end=middle;
    if(prior&&lastAligned){
     const t=prior.tip.length()/cursor.length();
     if(t>reach&&t<hi){
      const previous=sample(t);
      if(previous){reach=t;end=previous}
     }
    }
    for(let i=0;i<11&&(hi-reach)*cursor.length()>.85;i++){
     const t=(reach+hi)*.5,p=sample(t);
     if(p){reach=t;end=p}else hi=t;
    }
    if(!end||reach*cursor.length()<8)return;
    middle=sample(.5*reach);
   }
   if(!end||!middle)return;
   const nodes=[...new Set([middle.node,start.node,end.node])];
   const overlay=lineFor(start.part);
   if(overlay){
    const line=body.group.children.find(p=>p.visible&&p.userData.surface?.id===overlay);
    if(line instanceof T.Mesh)nodes.push(line);
   }
   return {tip:cursor.multiplyScalar(reach),end:end.local,middle:middle.local,edge,nodes};
  });
  if(!span||!draw(span))return false;
  st.track=span;return true;
 }
 private ink(a?:T.Vector2,b?:T.Vector2,trace?:Trace,track?:Press["track"]){
  const curve=this.curveInk;
  if(curve){
   const visible=!!trace?.bent;
   curve.style.visibility=visible?"visible":"hidden";
   if(visible&&trace){
    const points=track?.curve?.nodes.map(p=>{
     const world=this.pressed!.target!.row.body.point(p).project(this.camera);
     return new T.Vector2((world.x+1)*.5*this.width,(1-world.y)*.5*this.height);
    })??trace.points;
    curve.setAttribute("d",points.map((p,i)=>(i?"L":"M")+p.x+","+p.y).join(" "));
    curve.setAttribute("stroke",track?"#ffdf92":"#fa8072");
    curve.setAttribute("stroke-dasharray",track?"none":"5 4");
   }else curve.removeAttribute("d");
   if(visible)a=b=undefined;
  }
  const line=this.band;
  if(!line)return;
  line.style.visibility=a&&b?"visible":"hidden";
  if(a&&b){
   line.setAttribute("x1",String(a.x));line.setAttribute("y1",String(a.y));
   line.setAttribute("x2",String(b.x));line.setAttribute("y2",String(b.y));
  }
 }
 protected down=(e:PointerEvent)=>{
  if(this.busy||e.button!==0||!this.tray.current)return;
  this.settle();this.interrupt();
  if(this.guide.pending&&this.focus!=="hand")return;
  if(!e.isPrimary){this.release();return}
  if(this.review){
   const start=this.xy(e);
   this.device.domElement.focus({preventScroll:true});
   this.setRay(e);
   const hit=firstHit(this.ray,this.review.group);
   const grip=!!hit&&!this.held?.covers(this.ray,hit.distance)&&this.review.turnable(hit.object.userData.fragment);
   const heading=grip?this.review.grip:this.review.attitude;
   this.reviewDrag={id:e.pointerId,start,grip,roll:new Trackball(this.camera.quaternion.clone(),Math.min(this.width,this.height)*.75,heading,start)};
   this.controls.enabled=false;this.device.domElement.setPointerCapture(e.pointerId);return;
  }
  this.device.domElement.focus({preventScroll:true});
  const target=this.hit(e),from=this.xy(e);
  const station=target||this.focus==="hand"?undefined:this.castBench();
  const press:Press=this.pressed={id:e.pointerId,from,target,station};
  if(this.incisionMode&&target)press.trail=new StrokeTrail(from);
  if(this.tool==="scalpel"&&this.localized&&!this.guide.pending){
   const b=target?.row.body??this.tray.current.body;
   const dist=this.camera.position.distanceTo(b.group.position);
   const span=this.displayRadius(b)*this.height*this.camera.projectionMatrix.elements[5]/Math.max(.01,dist);
   this.guide.begin(from,Math.min(span,this.height*.83,this.width*.9)*(b.parts.length>1&&!this.solo?0.62:1));
  }
  if(target&&(this.tool==="scissors"||this.tool==="scalpel"&&!this.localized)&&!this.guide.pending){
   this.showContact(target);
   if(this.incisionMode)this.events.notice("划动中 · 松开保留切缝，Esc 取消");
   this.lastPointer=target.point;
   this.placeTool(this.tool,this.indent(target)??target.point,1,.16);
   this.schedule();
  }
  const pad=this.pointOnPad();
  if(this.focus==="hand"&&this.tool==="forceps"&&this.pulling&&target){
   // Use the closed instrument pose, not a pixel-space drag direction.
   const {point,local,part,row:{body}}=target;
   this.placeTool("forceps",point,1,.06);
   const across=body.native(jawSpan(this.bench.tools.forceps).add(point)).sub(local);
   const sight=body.native(this.camera.position).sub(local);
   const margin=this.pinch.engage(body,part,local,this.context==="cpu",!!this.solo);
   if(!margin&&!this.flex.begin(body,part,local,{across,sight,surface:target.node})){
    this.pressed=undefined;
    this.events.notice("当前表面不支持提拉 · 可以切回自由翻转");return;
   }
   press.pull=new T.Plane().setFromNormalAndCoplanarPoint(this.camera.position.clone().sub(this.controls.target).normalize(),target.point);
   this.device.domElement.dataset.flex=margin?"margin":"pull";
   this.events.notice(margin?"沿切缘向外牵开 · 松开回弹":"正在提拉 "+target.name+" · 松开回弹");
   this.showContact(target);this.tug(target,from,press.pull);
  }else if(this.focus==="hand"&&(this.guide.pending||this.tool==="observe"||this.tool==="forceps")){
   const row=press.hand=this.tray.current;
   const span=Math.min(this.width,this.height)*.64;
   press.roll=new Trackball(this.camera.quaternion.clone(),span,row.attitude,from);
  }else if(target&&this.tool==="forceps"&&pad){
   press.offset=target.row.xy.clone().sub(pad);
   if(this.turnMode!==e.shiftKey){
    const hit=target.row.body;
    const distance=this.camera.position.distanceTo(hit.group.position);
    const span=hit.radius*this.tray.factor*this.height*2/(Math.max(distance,.01)*.55465);
    press.roll=new Trackball(this.camera.quaternion.clone(),Math.min(span,this.height*.83),target.row.attitude,from);
   }
  }
  if(press.hand||this.tool!=="observe"&&(target||station||this.tool==="scalpel"||this.tool==="scissors")){
    this.controls.enabled=false;
    this.device.domElement.setPointerCapture(e.pointerId);
  }
 };
 protected move=(e:PointerEvent)=>{
  if(this.review&&this.reviewDrag?.id===e.pointerId){
   this.lastMove=e;
   this.queuePointer(this.hover);
   return;
  }
  if(this.busy||this.moving||this.guide.pending&&!this.pressed?.hand||!e.isPrimary||this.tool==="observe"&&!this.pressed?.hand)return;
  if(this.guide.drawing)this.guide.record(this.xy(e));
  const st=this.pressed;
  if(st?.trail&&st.id===e.pointerId){
   const box=this.device.domElement.getBoundingClientRect();
   for(const p of e.getCoalescedEvents?.()??[]){
    st.trail.record(new T.Vector2(p.clientX-box.left,p.clientY-box.top));
   }
   st.trail.record(new T.Vector2(e.clientX-box.left,e.clientY-box.top));
  }
  this.lastMove=e;
  this.queuePointer(this.hover);
 };
 private hover=()=>{
  const e=this.lastMove;this.lastMove=undefined;
  if(!e||this.done||this.busy||this.moving)return;
  if(this.review&&this.reviewDrag?.id===e.pointerId&&this.held){
   const heading=this.reviewDrag.roll.turn(this.xy(e));
   if(this.reviewDrag.grip)this.review.grip.copy(heading);
   else{this.review.turnBase(heading);this.review.place(this.held)}
   this.openTo(this.spread);return;
  }
  const st=this.pressed;
  if(st?.pull&&st.target&&st.id===e.pointerId){this.tug(st.target,this.xy(e),st.pull);return}
  if(st?.hand&&st.roll&&this.held&&st.id===e.pointerId){
   const item=st.hand,attitude=st.roll.turn(this.xy(e));
   st.preview=moveItem(this.tray.state.items,item.body,item.xy,item.dish,attitude);
   this.held.place(item,this.solo?.id,st.preview?attitude:item.attitude);
   if(this.tool==="forceps"&&st.target)this.placeTool("forceps",item.body.point(st.target.local),1,.14);
   this.schedule();return;
  }
  if(this.tool==="observe")return;
  if(this.tool==="pin"){this.showContact(this.hit(e));return}
  if(st&&st.id!==e.pointerId||!st&&e.buttons)return;
  if(this.guide.drawing)this.guide.draw();
  else if(st&&this.tool!=="forceps"&&!this.incisionMode)this.ink(st.from,this.xy(e));
  if(st?.target&&st.offset&&this.tool==="forceps"){
   this.setRay(e);
   const xy=this.pointOnPad();
   if(!xy){
    st.preview=undefined;st.rejectedDish=undefined;
    this.tray.show(this.tray.state.items);this.park();return;
   }
   const item=st.target.row;
   xy.add(st.offset);
   const dish=dishAt(xy.x,xy.y);
   st.rejectedDish=!st.roll&&dish&&this.tray.state.items.some(i=>i!==item&&i.dish===dish)?dish:0;
   const items=st.roll?
    moveItem(this.tray.state.items,item.body,item.xy,item.dish,st.roll.turn(this.xy(e))):
    moveItem(this.tray.state.items,item.body,xy,dish);
   if(items){
    this.tray.show(items);st.preview=items;
    this.placeTool("forceps",item.body.point(st.target.local),1,.05);
    this.schedule();
   }else if(st.preview){
    st.preview=undefined;this.tray.show(this.tray.state.items);this.park();
   }
   return;
  }
  this.groove.rest();delete this.device.domElement.dataset.groove;delete this.device.domElement.dataset.aperture;
  const target=this.pressure.rest(()=>this.hit(e));
  if(this.incisionMode&&st&&!st.station&&!st.target&&target){
   st.target=target;st.from=this.xy(e);st.trail=new StrokeTrail(st.from);
  }
  const offBed=this.incisionMode&&st?.target&&!sameBed(st.target,target);
  const contact=this.indent(offBed?undefined:target);
  if(st&&this.incisionMode&&!this.guide.drawing){
   const to=this.xy(e);
   const trace=st.trail?.trace(to);
   if(this.drawGroove(st,to,target,trace)){
    this.ink();
    // Once a local stroke leaves the current member, keep its tip on
    // the last supported point, not on the glove or a nearby organ.
    if(st.track?.edge&&st.target&&this.focus==="hand"){
     const edge=st.target.row.body.point(st.track.end);
     this.showContact(st.target);this.lastPointer=edge;
     this.placeTool(this.tool,edge,1,.16);this.schedule();return;
    }
   }else this.ink(st.from,to,trace,st.track);
  }
  this.showContact(target);
  if(target){
   this.lastPointer=target.point;
   this.placeTool(this.tool,contact??target.point,1,st?.16:.7);
   this.schedule();
  }else if(this.focus==="hand"&&this.held){
   const point=this.held.hover(this.ray.ray,this.camera.position.clone().sub(this.controls.target).normalize(),this.lastPointer);
   if(point){this.placeTool(this.tool,point,1,.72);this.schedule()}
  }else if(this.lastPointer)this.park();
 };
 protected release=()=>{
  this.endReview();
  const st=this.pressed;
  if(!this.flex.easing&&!this.pinch.easing)this.dropFlex();
  if(this.pressure.easing)this.clearTrack();else this.lift();
  this.pressed=undefined;this.controls.enabled=!this.busy;
  this.ink();this.lastMove=undefined;
  if(this.guide.drawing)this.guide.reset();
  if(st?.preview)this.tray.show(this.tray.state.items);
  if(st?.hand)this.homeInHand();
  if(st&&this.device.domElement.hasPointerCapture(st.id))this.device.domElement.releasePointerCapture(st.id);
  this.park();
 };
 protected leave=()=>{if(!this.pressed&&!this.busy){this.lastMove=undefined;this.park()}};
 protected up=(e:PointerEvent)=>{
  if(this.review&&this.reviewDrag?.id===e.pointerId){
   if(this.reviewDrag.start.distanceTo(this.xy(e))<5)this.inspectPoint(e);
   else{this.lastMove=e;this.hover()}
   this.stopTurning();return;
  }
  const st=this.pressed;if(!st||st.id!==e.pointerId||e.button!==0)return;
  if(st.target&&!this.tray.state.items.includes(st.target.row)){this.release();return}
  const to=this.xy(e),drag=(st.trail?.trace(to).extent??st.from.distanceTo(to))>7;
  if(st.pull&&st.target){
   this.tug(st.target,to,st.pull);
   if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&this.context!=="cpu"){
    if(this.pinch.active)this.pinch.release(performance.now());
    else this.flex.release(performance.now());
    if(this.flex.easing||this.pinch.easing)this.device.domElement.dataset.flex="return";
   }
   this.release();this.events.notice("已松开 · 组织恢复原形，切面与标记保留");return;
  }
  if(this.guide.drawing&&(!st.station||drag)){
   this.guide.record(to);
   const initial=st.target&&{body:st.target.row.body,local:st.target.local,part:st.target.part};
   const body=this.guide.plan(this.camera,p=>this.rayThrough(p),p=>{
    this.rayThrough(p);
    const t=this.intersect(this.rayLine);
    return t&&{body:t.row.body,local:t.local,part:t.part};
   },initial);
   this.release();
   if(!body){this.guide.reset();this.events.notice("圈选范围未覆盖样品，请改在表面点选或画圈");return}
   const target=this.tray.state.items.find(i=>i.body===body);
   const member=this.guide.pending?.member;
   if(!target||!this.allowCut(target,member))return;
   this.tray.select(body.uid);this.events.identify("");this.pickPart(member);
   const name=member?benchName(this.db,member):"";
   this.change((name?"已锁定 "+name:"范围已锁定")+" · 拖动可换角度，调好深度后点「取出」");
   return;
  }
  if(!drag&&this.pressure.active&&this.context!=="cpu"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
   this.pressure.release(performance.now());
   this.device.domElement.dataset.pressure="return";
  }
  if(drag&&(st.offset||st.hand)){this.lastMove=e;this.hover()}
  this.release();
  if(this.done||this.busy)return;
  if(st.hand&&drag){
   if(!st.preview){this.events.notice(DROPPED);return}
   this.tray.commit({items:st.preview},"已在手中翻转 "+titleFor(st.hand.body.uid));
   this.change(this.tray.state.message);return;
  }
  if(this.guide.pending)return;
  if(st.station&&!drag){
   if("tool" in st.station)this.events.tool(st.station.tool);
   else{
    const dish=st.station.dish+1;
    const row=this.tray.state.items.find(i=>i.dish===dish);
    if(row)this.select(row.body.uid,true);
    else this.events.notice("分样皿是空的，可用镊子拖入样品");
   }
   return;
  }
  if(this.tool==="scalpel"&&this.incisionMode){void this.notch(st,to);return}
  if(this.tool==="scalpel"&&this.blade==="split"||this.tool==="scissors"){
   if(!drag){this.events.notice("按住并划过要切的样品，松开后分开两侧");return}
   const picked=this.lineTarget(st.from,to,st.target);
   if(!picked){this.events.notice("划线未经过样品");return}
   const {row,contact,part}=picked;
   const member=row.body.parts.length>1?part:undefined;
   if(!this.allowCut(row,member))return;
   const plane=this.stroke(row,st.from,to,contact);
   if(!plane)return;
   this.tray.select(row.body.uid);this.pickPart(member);this.change();void this.cut(plane,this.tool==="scissors",member);return;
  }
  if(!st.target||drag&&this.tool!=="forceps")return;
  const {row,name,local}=st.target;
  if(this.tool==="forceps"&&drag){
   if(!st.preview){
    this.events.notice(st.rejectedDish?st.rejectedDish+" 号皿已有样品，原选择和摆放不变":DROPPED);return;
   }
   this.events.identify("");
   this.tray.commit({items:st.preview,selected:row.body.uid},(st.roll?"已翻转 ":"已移动 ")+titleFor(row.body.uid));
   this.change(this.tray.state.message);return;
  }
  this.tray.select(row.body.uid);this.pickPart(st.target.part);
  if(this.tool==="pin"){
   const uid=this.tray.mark(local,name,st.target.part);
   this.events.identify(name,uid);this.change("已标记 "+name);
  }else{this.events.identify(name);this.change("已选 "+titleFor(row.body.uid)+"  ·  "+name)}
 };
 protected closeup=(e:MouseEvent)=>{
  if(this.busy||this.tool!=="observe"||this.pressed)return;
  if(this.focus==="hand"){
   if(e.shiftKey)return;
   const p=this.xy(e);
   this.handLens.closeup({x:p.x/this.width,y:p.y/this.height});
   this.events.notice(this.handLens.current.scale>1?"已放大 · 右键拖动画面，双击恢复":"已恢复手中全景");return;
  }
  if(this.review)return;
  const t=this.hit(e);
  if(t)this.select(t.row.body.uid,true);else this.view("desk");
 };
 setTool(value:Instrument){
  if(this.busy)return;
  this.releaseStretch();this.settle();this.guide.reset();this.release();super.setTool(value);
  this.blade=bladeDefault;
  this.device.domElement.style.cursor=value==="forceps"?"move":value==="observe"?"grab":"crosshair";
 }
 setTurnMode(active:boolean){
  this.release();this.turnMode=active;
  this.events.notice(active?"按住样品向任意方向拖动，松开后保留角度":"用镊子拖动标本，也可以把标本放进皿中");
 }
 setBladeMode(mode:BladeMode){
  if(this.busy||this.tool!=="scalpel")return;
  this.release();this.guide.reset();this.blade=mode;
  this.events.notice(mode==="slit"?"沿表面划出切口 · 两端仍相连":mode==="sample"?"点选或圈选，确认取出后才会分离":"整块切分 · 划线将贯穿所选部位");
 }
 setIncision(reach:number,spread:number){
  this.slitDepth=T.MathUtils.clamp(reach,2,100);
  this.slitSpread=T.MathUtils.clamp(spread,3,24);
 }
 private straightOpening(st:Press,first:Hit,to:T.Vector2){
  const body=first.row.body;
  // Stop at the first gap, occluder or different member. Joining two
  // disjoint screen intervals would silently edit the far side as well.
  const samples=[first.local];
  const n=T.MathUtils.clamp(Math.ceil(st.from.distanceTo(to)/7),6,96);
  const eye=body.native(this.camera.position);
  const p=new T.Vector2();
  const at=(t:number)=>{
   this.rayThrough(p.lerpVectors(st.from,to,t));
   const hit=this.intersect(this.rayLine);
   if(!sameBed(first,hit))return;
   const prev=samples[samples.length-1],along=hit.local.clone().sub(prev);
   const normal=eye.clone().sub(prev).normalize();
   if(Math.abs(normal.dot(along.normalize()))>.96)return;
   return hit.local;
  };
  for(let i=1;i<=n;i++){
   const next=at(i/n);
   if(next){samples.push(next);continue}
   // Refine the last supported screen interval. Never accept a later
   // valid hit on the far side of this first discontinuity.
   let lo=(i-1)/n,hi=i/n,tail:T.Vector3|undefined;
   for(let k=0;k<9&&(hi-lo)*st.from.distanceTo(to)>.85;k++){
    const mid=(lo+hi)*.5,surface=at(mid);
    if(surface){lo=mid;tail=surface}else hi=mid;
   }
   if(tail)samples.push(tail);
   break;
  }
  if(samples.length<3)return;
  return this.strokeOpening(first,samples,eye)?.cell;
 }
 private async notch(st:Press,to:T.Vector2){
  const first=st.target,trace=st.trail?.trace(to);
  if(!first||(trace?.extent??st.from.distanceTo(to))<8){this.events.notice("从标本表面开始，划出一段短线");return}
  const {row,part}=first,body=row.body;
  const member=body.parts.length>1?part:undefined;
  if(!this.allowCut(row,member))return;
  if(trace?.invalid){this.events.notice("路径交叉或过于复杂，标本保持原样");return}
  if(trace?.bent)st.track=this.bendTrack(st,trace);
  else if(st.track?.curve)st.track=undefined;
  const opening=trace?.bent?st.track?.curve:this.straightOpening(st,first,to);
  if(!opening){
   this.events.notice(trace?.bent?"转弯太急或可见表面太短，未生成切口":"可见表面太短，已保留原样品");return;
  }
  this.tray.select(body.uid);this.pickPart(member);this.events.identify("");this.change();
  const job=this.sampling=new AbortController();
  this.start("正在生成切缝");
  try{
   // Display a reversible groove while the worker computes exact walls.
   // It is a draw mesh only. Tray history and CSG retain native geometry.
   if(st.soft&&st.track&&first.node.visible&&this.traceGroove(first,st.track))
    this.device.domElement.dataset.groove="pending";
   const result=await this.tray.incise(opening,this.context==="cpu",(i,total)=>{
    if(!this.done)this.events.working(i===total?"正在对齐切缝":"正在生成切缝 "+(i+1)+" / "+total);
   },job.signal,member);
   if(this.done)return;
   if(result==="limit"){this.events.notice(FULL);return}
   if(result==="mark"){this.events.notice("划线经过已有标记，本次未改动标本");return}
   if(result!=="ok"){this.events.notice(job.signal.aborted?"已取消切缝，原样品已保留":"切缘无法闭合，原样品已保留");return}
   if(member&&this.solo?.id===member)this.focusPart(this.tray.current.body,member);
   this.change(this.tray.state.message);
  }catch{
   if(!this.done)this.events.notice(job.signal.aborted?"已取消切缝，原样品已保留":"无法生成完整切缝，原样品已保留");
  }finally{this.clearTrack();this.sampling=undefined;this.finish()}
 }
 setSpan(percent:number){this.guide.setSpan(percent);this.schedule()}
 setDepth(percent:number){this.guide.setDepth(percent);this.schedule()}
 cancelSample(){
  if(this.sampling){this.sampling.abort();return}
  this.guide.reset();this.park();this.events.notice("已取消选择 · 可以重新画圈");
 }
 async sample(){
  if(this.busy||this.done)return;
  const cell=this.guide.cell,member=this.guide.pending?.member;
  if(!cell||this.guide.pending?.body!==this.tray.current.body)return;
  if(!this.tray.fitsEdit(this.tray.current.body,member,1,1)){this.events.notice(FULL);return}
  const old=this.previous();
  const parent=this.tray.current.body;
  const job=this.sampling=new AbortController();
  this.start("正在计算取样范围");
  try{
   const ok=await this.tray.sample(cell,this.context==="cpu",(i,n)=>{
    if(!this.done)this.events.working(i===n?"正在生成凹口与组织块":"正在生成取样面 "+(i+1)+" / "+n);
   },job.signal,member);
   if(this.done)return;
   if(!ok){this.events.notice("未能取出独立组织块，原样品已保留。可调整范围或深度再试。");return}
   this.afterCut(member);
   this.animate(old,{parent,normal:cell[cell.length-1].normal,window:true});
  }catch{
   if(!this.done)this.events.notice(job.signal.aborted?"已取消取样，原样品已保留":"未能形成完整切缘，原样品已保留");
  }finally{this.sampling=undefined;this.finish()}
 }
 setWidth(width:number){this.thickness=T.MathUtils.clamp(width/100,.035,.45)}
 setAngle(angle:number){this.effectiveAngle=T.MathUtils.degToRad(T.MathUtils.clamp(angle,-70,70))}
 select(uid:number,inspect=false){
  if(this.busy)return;
  this.release();this.settle();this.guide.reset();this.tray.select(uid);this.events.identify("");
  const view=inspect||this.focus==="specimen"?"specimen":this.focus==="related"?
   (this.tray.siblings.length>1?"related":"specimen"):undefined;
  this.change("当前样品 "+titleFor(uid),view);
 }
 turn(vertical:boolean,direction:number){
  if(this.busy||!this.tray.current)return;
  this.release();this.guide.reset();
  const old=this.previous();
  const horizontal=new V(1,0,0).applyQuaternion(this.camera.quaternion).projectOnPlane(UP).normalize();
  const axis=vertical?horizontal:UP;
  const ok=this.tray.turn(axis,direction);
  this.change(ok?this.tray.state.message:DROPPED);
  if(ok)this.animate(old);
 }
 sendTo(dish:Vessel){
  if(this.busy||!this.tray.current)return;
  this.release();this.guide.reset();
  const t=this.tray.current;
  const items=moveItem(this.tray.state.items,t.body,new T.Vector2(),dish);
  if(!items){this.events.notice(dish?"分样皿已占用，请选另一个或先移走里面的样品":DROPPED);return}
  const old=this.previous();
  const before=this.tray.factor;
  this.tray.commit({items},dish?"已放入 "+dish+" 号皿":"已放回托盘");
  if(this.focus==="hand")this.view("desk",false);
  this.change(this.tray.state.message+(Math.abs(before-this.tray.factor)>.001?" · 已等比调整全盘样品":""),"desk");
  this.animate(old);
 }
 remove(){
  if(this.busy||this.tray.state.items.length<2)return;
  this.guide.reset();
  this.release();this.settle();const before=this.tray.current;
  this.tray.remove();this.events.identify("");this.change(this.tray.current!==before?"已移走样品":DROPPED,"desk");
 }
 undo(redo=false){
  if(this.busy)return;
  this.releaseStretch();this.release();this.settle();
  if(this.guide.pending){this.cancelSample();return}
  if(redo)this.tray.redo();else this.tray.undo();
  this.events.identify("");this.change(redo?"已重做":"已撤销",this.focus==="desk"?"desk":this.frameCut());
 }
 erase(uid?:number){
  if(this.busy)return;
  this.tray.erase(uid);this.events.identify("");this.change("已移除标记");
 }
 rename(uid:number,name:string){
  if(this.busy)return;
  this.tray.rename(uid,name);
  const mark=this.tray.state.marks.find(m=>m.uid===uid);
  if(mark)this.events.identify(mark.caption,uid);
  this.change("标记已更新");
 }
 pinpoint(uid:number){
  const item=this.tray.state.marks.find(m=>m.uid===uid);if(!item||this.busy)return;
  this.release();this.settle();this.guide.reset();this.tray.select(item.body);
  this.pickPart(item.part);
  if(item.part&&this.tray.current.body.parts.length>1)this.focusPart(this.tray.current.body,item.part);
  this.events.identify(item.caption,item.uid);
  this.change("已选中标记 · "+item.caption,"specimen");
 }
 private range(n:T.Vector3,member?:string){
  let min=Infinity,max=-Infinity;
  for(const s of this.tray.current.body.surfaces){
   if(member&&s.id!==member)continue;
   const limits=extent(s.geometry,n);min=Math.min(min,limits.min);max=Math.max(max,limits.max);
  }
  return {min,max};
 }
 straight(axis:"x"|"y"|"z",pct:number,slab=false){
  if(!this.tray.current||this.busy)return;
  const alt=this.axisSuggestion();
  if(!slab&&alt&&axis==="y"&&pct===50){
   this.events.notice("切面落在组织间隙，可改用 "+alt.axis.toUpperCase()+" 轴 "+alt.percent+"%");return;
  }
  const dir=new V();dir[axis]=1;
  const member=this.tray.current.body.parts.length>1?this.activePart:undefined;
  const {min,max}=this.range(dir,member);
  void this.cut(new T.Plane(dir,-T.MathUtils.lerp(min,max,pct/100)),slab,member);
 }
 private async cut(plane:T.Plane,slab=this.tool==="scissors",member?:string){
  if(this.busy||!this.tray.current)return;
  if(!this.allowCut(this.tray.current,member))return;
  if(!this.tray.fitsEdit(this.tray.current.body,member,slab?2:1,slab?2:1)){
   this.events.notice(FULL);return;
  }
  const old=this.previous(),parent=this.tray.current.body;
  this.start(slab?"正在计算薄片的两个断面":"正在生成切面");
  try{
    const compact=this.device instanceof SoftwareRenderer;
    const {min,max}=this.range(plane.normal,member);
    if(!(-plane.constant>min&&-plane.constant<max)){
     this.events.notice("切面没有穿过这块样品");return;
    }
    const result=slab?await this.tray.slab(plane,(max-min)*this.thickness,compact,member):await this.tray.cut(plane,compact,this.tray.current,member);
    if(this.done)return;
    if(!result){
     this.events.notice(slab?"两面未同时穿过或桌面空间不足，请移动切线或减小厚度":"切面未闭合或桌面空间不足，原样品已保留");
     return;
    }
    this.afterCut(member);
    this.animate(old,{parent,normal:plane.normal});
  }catch{
   if(!this.done)this.events.notice("此处无法生成完整切面，已保留原样品");
  }finally{this.finish()}
 }
 private labelPoint(body:Fragment,part:string|undefined,p:T.Vector3){
  if(this.stretch.active)return this.stretch.adjust(body,part,p);
  if(this.pinch.active)return this.pinch.adjust(body,part,p);
  return this.pressure.adjust(body,part,this.flex.adjust(body,part,p));
 }
 protected locate(){
  if(this.linking){this.linking=false;this.finish()}
  const parent=this.host.parentElement;
  if(!parent)return;
  const {items,marks,selected}=this.tray.state;
  const {width:w,height:h}=this;
  this.guide.locate(this.camera,w,h);
  for(const node of parent.querySelectorAll<HTMLElement>("[data-pe-piece]")){
   const uid=Number(node.dataset.pePiece);
   const t=items.find(i=>i.body.uid===uid);
   node.hidden=!t||items.length===1||this.focus==="hand";if(!t||node.hidden)continue;
   const pos=t.body.group.position,v=pos.clone().project(this.camera);
   const box=new T.Box3().copy(t.body.extents).translate(pos);
   if(this.solo?.body===t.body){
    box.makeEmpty();
    for(const mesh of t.body.group.children)if(mesh.visible)box.expandByObject(mesh);
   }
   const ndc=box.getCenter(new V()).project(this.camera);
   let top=Infinity;
   for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
     const p=new V(x,y,z).project(this.camera);
     top=Math.min(top,(1-p.y)*.5*h);
   }
   const px=(ndc.x+1)*.5*w,py=Math.max(14,top-9);
   node.hidden=v.z>1||v.z< -1||px<13||px>w-13||py>=h-15||ndc.y>1.5;
   node.dataset.active=String(uid===selected);
   node.style.transform="translate("+Math.round(px-node.offsetWidth/2)+"px,"+Math.round(py-node.offsetHeight/2)+"px)";
  }
  const shown:T.Vector2[]=[];
  const ray=new T.Raycaster();
  for(const node of parent.querySelectorAll<HTMLElement>("[data-pe-note]")){
   const note=marks.find(i=>i.uid===Number(node.dataset.peNote)),t=items.find(i=>i.body.uid===note?.body);
   if(!t||!note||!this.review&&(this.focus==="hand"&&note.body!==selected||this.solo?.body===t.body&&note.part!==this.solo.id)){node.hidden=true;continue}
   const world=this.review?this.review.mark(note):t.body.point(this.labelPoint(t.body,note.part,note.local));
   if(!world){node.hidden=true;continue}
   const v=world.clone().project(this.camera),x=(v.x+1)*w/2,y=(1-v.y)*h/2;
   node.hidden=v.z< -1||v.z>1||x<3||x>w-3||y<4||y>h-4;
   if(node.hidden)continue;
   const origin=this.camera.position;
   ray.set(origin,world.clone().sub(origin).normalize());
   ray.far=origin.distanceTo(world)-.008;
   if(this.focus==="hand"&&this.held?.covers(ray,ray.far)||firstHit(ray,this.review?.group??this.tray.root,true,p=>pickable(p)&&!(p as T.Mesh<T.BufferGeometry,T.Material>).material.transparent)){
    node.hidden=true;continue;
   }
   const loc=new T.Vector2(x,y);
   const duplicate=shown.some(p=>p.distanceTo(loc)<17);
   node.hidden=duplicate;if(duplicate)continue;
   shown.push(loc);
   node.style.transform="translate("+Math.round(x-node.offsetWidth/2)+"px,"+Math.round(y-node.offsetHeight/2)+"px)";
  }
 }
 dispose(){
  this.flight=undefined;this.sampling?.abort();this.recovery?.abort();
  this.handLens.clearPointers();this.loader?.dispose();
  this.pinch.clear();this.stretch.clear();this.tensioning=undefined;
  this.review?.close();this.flex.clear();this.groove.clear();this.pressure.clear();this.tray.dispose();super.dispose();
 }
}
