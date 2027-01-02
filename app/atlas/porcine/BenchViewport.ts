import {BenchFrame} from "./BenchFrame";
import {ToolBounce} from "./ToolBounce";
import * as T from "three";
import {AtlasOrbitControls as OrbitControls} from "../AtlasOrbitControls";
import {SoftwareRenderer} from "../SoftwareRenderer";
import {accelerated} from "../studio";
import {viewportDensity,watchDensity} from "../viewDetail";
import {buildBench} from "./benchAssets";
import {firstLamp,lightSource,type Lamp} from "./benchLight";
import {BenchLens} from "./BenchLens";
import {BenchContact} from "./BenchContact";
import {smooth} from "./eyeGeometry";
import type {Instrument,PhysicalTool,Focus} from "./labState";

// Holders and tools usually cover much of the tray. Render occluders
// before the opaque objects under them. Keep Three's stable material order
// *inside* each group so coincident tissue boundaries don't swap on turns.
// Transparent/refractive layers and explicit surface ordering are untouched.
type Solid={groupOrder:number;renderOrder:number;id:number;z:number;material:{id:number};object:T.Object3D};
function benchOrder(bench:ReturnType<typeof buildBench>){
 const {root,tools}=bench;
 function layer(obj:T.Object3D){
  for(let o:T.Object3D|null=obj;o;o=o.parent){
   if(o===root)return 3;
   if(o===tools.forceps||o===tools.scalpel||o===tools.scissors||o.name==="glove.right")return 0;
   if(o.name==="glove.left")return 2;
  }
  return 1;
 }
 return (a:Solid,b:Solid)=>a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder||
   layer(a.object)-layer(b.object)||a.material.id-b.material.id||a.z-b.z||a.id-b.id;
}

export type Renderer=T.WebGLRenderer|SoftwareRenderer;
export type ViewEvents={
 ready:(kind:"gpu"|"cpu")=>void;fail:()=>void;
 tool:(id:Instrument)=>void;notice:(text:string)=>void;view?:(mode:Focus)=>void;
};
const V=T.Vector3;
const Z=new V(0,0,1);
const tentDirection=new V(...lightSource(firstLamp)).normalize();
const physical=["scalpel","forceps","scissors"] as const;
export const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Irradiance and highlights come from the same small studio around the
 * work surface. Splitting the ceiling diffuser leaves seams in close
 * reflections. A cool wall and the dark worktop separate the two sides
 * of a convex surface as it turns. No marks are painted onto the screen. */
function lightTent(){
 const room=new T.Scene();
 room.background=new T.Color(.021,.027,.033);
 const shape=new T.PlaneGeometry(1,1);
 function emitter(x:number,y:number,z:number,w:number,h:number,flux:number,tint:number,angle=0,dx=0,dy=0){
  const m=new T.MeshBasicMaterial({color:new T.Color(tint).multiplyScalar(flux),side:T.DoubleSide});
  const panel=new T.Mesh(shape,m);panel.scale.set(w,h,1);
  panel.position.set(x,y,z);panel.lookAt(0,0,0);panel.rotateZ(angle);
  panel.translateX(dx);panel.translateY(dy);
  room.add(panel);
 }
 // The main reflection points toward the default movable lamp.
 for(let i=-1;i<=1;i++)for(const side of [-1,1]){
  emitter(-2.92,-1.92,6.1,1.15,.64,8.4-.65*Math.abs(i),0xfffaf2,.37,1.225*i,.355*side);
 }
 emitter(-3,-2.1,6.29,4.34,2.07,1.32,0xf2f5ff,.37);
 emitter(4.17,1.65,4.53,.67,4.58,6.16,0xe1eeff,-.14);
 emitter(4.5,.55,4.44,.32,4.51,2.87,0xf0f7ff,-.14);
 emitter(.7,5.9,2.4,5.3,.49,4.2,0xf7fcff,.08);
 emitter(-5,1.75,.8,1.42,3.6,1.17,0xb1ccd8);
 emitter(4.5,-2.9,.85,1.1,5.2,1.29,0xb7d8dd);
 emitter(-.27,4.94,1.2,7,1.91,.28,0x9eb9bd);
 emitter(.4,.2,-3.2,12,10,.132,0x709195);
 emitter(-1.4,-4.6,1.5,3.1,.47,1.45,0xfaf1dd);
 emitter(1.57,1.97,5.25,.29,3.7,1.85,0xe7fbff,.18);
 return room;
}

export function disposeTree(root:T.Object3D){
 const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),maps=new Set<T.Texture>();
 root.traverse(obj=>{
  if(obj instanceof T.Mesh){
   geometries.add(obj.geometry);
   for(const material of Array.isArray(obj.material)?obj.material:[obj.material])materials.add(material);
  }
 });
 for(const mat of materials){
  for(const value of Object.values(mat))if(value instanceof T.Texture)maps.add(value);
  mat.dispose();
 }
 geometries.forEach(g=>g.dispose());maps.forEach(m=>m.dispose());
}

/** The two modes share one physical table, navigation model and
 * instrument origins. The subject owns its geometry and interaction rules. */
export abstract class BenchViewport<H extends ViewEvents>{
 protected scene=new T.Scene();
 protected camera=new T.PerspectiveCamera(31,1,.055,95);
 protected controls!:OrbitControls;
 protected device!:Renderer;
 protected env?:T.WebGLRenderTarget;
 private bounce?:ToolBounce;
 private contact?:BenchContact;
 private room?:T.Group;
 private lens?:BenchLens;
 protected get opticalFocus(){return this.camera.focus+1.72}
 protected aperture=1;
 private readonly viewKey=new V();
 private readonly tentTilt=new T.Quaternion();
 private depthEffect=false;
 get backgroundControl(){return this.depthEffect&&this.focus==="hand"}
 private subject?:T.Object3D;
 protected resize!:ResizeObserver;
 protected unwatch!:()=>void;
 protected cancel=new AbortController();
 protected key=new T.DirectionalLight(0xfff5eb,2.44);
 protected hemi=new T.HemisphereLight(0xe4f0ff,0x94a4a1,.87);
 protected bench=buildBench();
 protected accessories=new T.Group();
 protected ray=new T.Raycaster();
 protected pointer=new T.Vector2();
 protected deskPose=new Map<PhysicalTool,T.Vector3>();
 protected focus:Focus="desk";
 protected tool:Instrument="observe";
 protected target?:{at:T.Vector3;position:T.Vector3;start:number;origin:T.Vector3;from:T.Vector3};
 private frames=new BenchFrame(now=>this.paint(now));
 protected queuePointer=(run:()=>void)=>this.frames.sample(run);
 protected done=false;
 protected first=true;
 protected linking=false;
 protected width=0;
 protected height=0;
 protected lastPointer?:T.Vector3;
 protected caption="";
 protected abstract down:(e:PointerEvent)=>void;
 protected abstract move:(e:PointerEvent)=>void;
 protected abstract up:(e:PointerEvent)=>void;
 protected abstract release:()=>void;
 protected abstract leave:()=>void;
 protected abstract closeup:(e:MouseEvent)=>void;
 protected abstract placement(mode:Focus):{at:T.Vector3;position:T.Vector3};
 protected abstract locate():void;
 protected abstract get moving():boolean;
 protected abstract step(now:number):void;
 protected abstract prepare(kind:"gpu"|"cpu"):void;
 protected constructor(protected host:HTMLDivElement,protected events:H){}
 protected mount(root:T.Object3D,caption:string){
  this.subject=root;
  this.caption=caption;
  this.camera.up.copy(Z);
  this.camera.position.set(0,-6.8,16.4);
  this.key.position.set(...lightSource(firstLamp));
  this.key.castShadow=true;
  const shadow=this.key.shadow;
  shadow.mapSize.set(2048,2048);shadow.bias=-.00019;shadow.normalBias=.008;shadow.radius=2.75;
  Object.assign(shadow.camera,{left:-8.7,right:8.7,top:7.1,bottom:-7.1,near:.25,far:23});
  shadow.camera.updateProjectionMatrix();
  // This bench uses Z-up. The hemisphere defaults to Y-up in Three.
  this.hemi.position.set(.05,-.16,1);
  const fill=new T.DirectionalLight(0xc9ddff,.47);fill.position.set(4,3.2,3.9);
  this.scene.userData.look={realistic:true,azimuth:-.82,exposure:1,cinema:true};
  this.scene.add(this.hemi,this.key,fill,this.bench.root,root,this.accessories);
  for(const k of physical)this.deskPose.set(k,this.bench.tools[k].position.clone());
  this.bench.root.traverse(mesh=>{
    if(mesh instanceof T.Mesh){
     // The mat receives a distance-filtered light mask rather than the
     // same narrow, fixed-radius shadow used by the metal surfaces.
     mesh.receiveShadow=mesh.material!==this.bench.pad;
     mesh.castShadow=!mesh.material.transparent&&!!this.owner(mesh,"tool");
    }
  });
  this.install(accelerated()??new SoftwareRenderer());
  this.resize=new ResizeObserver(this.measure);this.resize.observe(this.host);
  this.unwatch=watchDensity(this.measure);
  this.measure();
 }
 protected install(device:Renderer){
  this.device=device;
  const canvas=device.domElement;
  canvas.className="pe-viewport";canvas.tabIndex=0;
  canvas.setAttribute("aria-label",this.caption);
  canvas.dataset.renderer=device instanceof T.WebGLRenderer?"gpu":"cpu";
  canvas.style.touchAction="none";
  const options={signal:this.cancel.signal};
  canvas.addEventListener("pointerdown",this.down,options);
  canvas.addEventListener("pointermove",this.move,options);
  canvas.addEventListener("pointerup",this.up,options);
  canvas.addEventListener("pointercancel",this.release,options);
  canvas.addEventListener("pointerleave",this.leave,options);
  canvas.addEventListener("keydown",this.keys,options);
  canvas.addEventListener("wheel",this.interrupt,{...options,passive:true});
  canvas.addEventListener("contextmenu",e=>e.preventDefault(),options);
  canvas.addEventListener("dblclick",this.closeup,options);
  canvas.addEventListener("webglcontextlost",this.lost,options);
  this.host.replaceChildren(canvas);
  const orbit=this.controls=new OrbitControls(this.camera,canvas);
  orbit.minPolarAngle=.012;orbit.maxPolarAngle=1.45;
  orbit.minDistance=1.46;orbit.maxDistance=42;
  orbit.rotateSpeed=.61;orbit.zoomSpeed=.97;orbit.panSpeed=.72;
  orbit.screenSpacePanning=true;orbit.zoomToCursor=true;
  orbit.addEventListener("change",this.schedule);
  if(device instanceof T.WebGLRenderer){
   device.setClearColor(0x223438,1);
   device.toneMapping=T.ACESFilmicToneMapping;device.toneMappingExposure=1.025;
   device.shadowMap.enabled=true;device.shadowMap.type=T.PCFShadowMap;
   const room=lightTent(),pmrem=new T.PMREMGenerator(device);
   this.env=pmrem.fromScene(room,.018,.05,15);
   this.scene.environment=this.env.texture;
   pmrem.dispose();disposeTree(room);
   device.setOpaqueSort(benchOrder(this.bench));
   if(this.subject){
    this.contact=new BenchContact([this.subject,this.accessories,...Object.values(this.bench.tools)],this.bench.pad,this.key.position);
    device.shadowMap.autoUpdate=false;
   }
   this.prepare("gpu");
  }else{
   this.prepare("cpu");
   device.onError=()=>this.events.fail();
  }
 }
 protected lost=(e:Event)=>{e.preventDefault();this.fallback()};
 protected fallback(){
  if(this.done)return;
  if(this.device instanceof SoftwareRenderer){this.events.fail();return}
  // A context loss drops pointer capture. Cancel the in-progress gesture
  // before moving the scene to the software renderer.
  this.release();
  this.depthEffect=false;
  const old=this.device;
  this.bounce?.dispose();this.bounce=undefined;
  this.contact?.dispose();this.contact=undefined;this.lens?.dispose();this.lens=undefined;
  this.cancel.abort();this.cancel=new AbortController();
  this.env?.dispose();this.scene.environment=null;this.env=undefined;
  const {enablePan,enableRotate,zoomToCursor,minDistance,maxDistance,enabled}=this.controls;
  const center=this.controls.target.clone();
  this.controls.removeEventListener("change",this.schedule);this.controls.dispose();old.dispose();
  if(!old.getContext().isContextLost())old.forceContextLoss();
  try{
   this.first=true;this.install(new SoftwareRenderer());
   Object.assign(this.controls,{enablePan,enableRotate,zoomToCursor,minDistance,maxDistance,enabled});
   this.controls.target.copy(center);
   this.measure();this.controls.update();this.schedule();
  }catch{this.events.fail()}
 }
 protected measure=()=>{
  const w=this.host.clientWidth,h=this.host.clientHeight;
  if(w<2||h<2||this.done)return;
  const changed=w!==this.width||h!==this.height;
  this.width=w;this.height=h;
  const scale=viewportDensity(w,h,Math.max(1.32,devicePixelRatio));
  if(this.device instanceof T.WebGLRenderer)this.device.setDrawingBufferSize(w,h,scale);
  else {this.device.setPixelRatio(scale);this.device.setSize(w,h,false)}
  this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
  if(changed)this.view(this.focus,false);
  this.schedule();
 };
 protected present=()=>{
  if(this.done)return;
  if(this.first){
   this.first=false;
   this.events.ready(this.device instanceof T.WebGLRenderer?"gpu":"cpu");
  }
 };
 protected interrupt=()=>{this.target=undefined};
 protected schedule=()=>this.frames.paint();
 protected paint=(now:number)=>{
  if(this.done)return;
  try{
   if(this.target){
    const q=this.target,t=smooth((now-q.start)/485);
    this.camera.position.lerpVectors(q.from,q.position,t);
    this.controls.target.lerpVectors(q.origin,q.at,t);
    this.controls.update();
    if(t>=1)this.target=undefined;
   }
   if(this.moving)this.step(now);
   this.camera.focus=this.camera.position.distanceTo(this.controls.target);
   if(this.focus==="hand"&&!this.room){this.room=this.bench.room(this.key.position);this.scene.add(this.room)}
   if(this.room)this.room.visible=this.focus==="hand";
   if(this.device instanceof T.WebGLRenderer){
    const changed=this.contact?.update(this.device)??false;
    if(changed)this.device.shadowMap.needsUpdate=true;
    this.bounce??=new ToolBounce(Object.values(this.bench.tools));
    if(this.subject)this.bounce?.update(this.focus==="hand",changed,this.key.position,[this.subject,this.accessories],this.controls.target);
    this.lens??=new BenchLens();
    const held=this.focus==="hand";
    const mapped=this.lens.draw(this.device,this.scene,this.camera,held?this.opticalFocus:0,this.aperture,this.first||this.linking);
     if(mapped==="linking"){this.schedule();return}
    this.depthEffect=held&&mapped;
    if(!mapped){
     this.device.render(this.scene,this.camera);
    }
    this.present();
   }else{
    this.camera.updateMatrixWorld();
    this.scene.userData.benchLight=this.viewKey.copy(this.key.position).transformDirection(this.camera.matrixWorldInverse);
    this.device.render(this.scene,this.camera,this.present);
   }
   this.locate();
   if(this.target||this.moving)this.schedule();
  }catch{this.fallback()}
 };
 view(mode:Focus,animate=true){
  this.focus=mode;this.events.view?.(mode);
  const {at,position}=this.placement(mode);
  this.controls.maxDistance=Math.max(48,position.length()*1.3);
  if(!animate||reduced()||this.device instanceof SoftwareRenderer){
   this.camera.position.copy(position);this.controls.target.copy(at);this.target=undefined;
   this.controls.update();
  }else{
   this.target={at,position,from:this.camera.position.clone(),origin:this.controls.target.clone(),start:performance.now()};
  }
  this.schedule();
 }
 zoom(factor:number){
  this.interrupt();
  const pos=this.camera.position,aim=this.controls.target;
  pos.sub(aim).multiplyScalar(factor).clampLength(this.controls.minDistance,this.controls.maxDistance).add(aim);
  this.controls.update();this.schedule();
 }
 rotate(dx:number,dy:number){
  this.interrupt();
  const dir=this.camera.position.clone().sub(this.controls.target);
  const a=Math.atan2(dir.y,dir.x)+dx;
  const tilt=T.MathUtils.clamp(Math.acos(dir.z/dir.length())+dy,.015,1.45);
  this.camera.position.set(Math.cos(a)*Math.sin(tilt),Math.sin(a)*Math.sin(tilt),Math.cos(tilt)).multiplyScalar(dir.length()).add(this.controls.target);
  this.controls.update();this.schedule();
 }
 light(level:number,where:Lamp=firstLamp,blur=1){
  if(!Number.isFinite(level)||!Number.isFinite(blur))return;
  level=T.MathUtils.clamp(level,.55,1.35);
  this.aperture=T.MathUtils.clamp(blur,0,1.4);
  this.key.position.set(...lightSource(where));
  this.tentTilt.setFromUnitVectors(tentDirection,this.viewKey.copy(this.key.position).normalize());
  this.scene.environmentRotation.setFromQuaternion(this.tentTilt);
  if(this.device instanceof T.WebGLRenderer)this.device.shadowMap.needsUpdate=true;
  this.key.intensity=2.44*level;this.hemi.intensity=.87*level;
  this.scene.userData.look.exposure=level;
  if(this.device instanceof T.WebGLRenderer)this.device.toneMappingExposure=1.025*level;
  this.schedule();
 }
 protected owner(node:T.Object3D,key:string):T.Object3D|undefined{
   for(let p:T.Object3D|null=node;p;p=p.parent)if(p.userData[key]!==undefined)return p;
 }
 protected setRay(e:MouseEvent){
  const rect=this.device.domElement.getBoundingClientRect();
  this.pointer.set((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height);
  this.camera.updateMatrixWorld();this.ray.setFromCamera(this.pointer,this.camera);
 }
 protected castBench():{tool:PhysicalTool}|{dish:number}|undefined{
  const bench=this.ray.intersectObject(this.bench.root,true).find(h=>h.object.visible);
  if(!bench)return;
  const tool=this.owner(bench.object,"tool"),dish=this.owner(bench.object,"dish");
  if(tool)return {tool:tool.userData.tool as PhysicalTool};
  if(dish)return {dish:dish.userData.dish as number};
 }
 protected keys=(event:KeyboardEvent)=>{
   if(this.moving)return;
   const direction:Record<string,[number,number]>={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowUp:[0,-.16],ArrowDown:[0,.16]};
   const pair=direction[event.key];
   if(pair){event.preventDefault();this.rotate(...pair)}
   if(event.key==="+"||event.key==="=")this.zoom(.84);
   if(event.key==="-")this.zoom(1.19);
 };
 setTool(value:Instrument){
  if(this.moving)return;
  this.tool=value;this.park();
  this.device.domElement.style.cursor=value==="observe"?"grab":"crosshair";
 }
 protected park(){
  this.lastPointer=undefined;
  for(const tool of physical){
   const obj=this.bench.tools[tool];
   obj.position.copy(this.deskPose.get(tool)!);obj.quaternion.identity();obj.scale.setScalar(1);
   for(const arm of obj.children)if(arm instanceof T.Group)arm.rotation.z=0;
  }
  this.schedule();
 }
 protected placeTool(tool:PhysicalTool,point:T.Vector3,amount:number,jaw:number){
  const obj=this.bench.tools[tool];
  obj.scale.setScalar(1);
  obj.position.lerpVectors(this.deskPose.get(tool)!,point,amount);
  obj.position.z+=Math.sin(amount*Math.PI)*2.4+.037;
  const facing=this.camera.position.clone().sub(this.controls.target).normalize();
  const handle=new V(.54,-.85,.67).applyQuaternion(this.camera.quaternion).addScaledVector(facing,.24).normalize();
  obj.quaternion.identity().slerp(new T.Quaternion().setFromUnitVectors(new V(0,-1,0),handle),amount);
  const arc=tool==="scissors"?.115:.016;
  for(const arm of obj.children)if(arm instanceof T.Group)arm.rotation.z=(arm.name.endsWith("upper")||arm.name.endsWith("right")?1:-1)*arc*amount*jaw;
 }
 refreshMarks(){this.schedule()}
 dispose(){
  if(this.done)return;
  this.done=true;
  this.frames.dispose();
  this.cancel.abort();this.resize.disconnect();this.unwatch();this.controls.removeEventListener("change",this.schedule);this.controls.dispose();
  this.bounce?.dispose();this.lens?.dispose();this.contact?.dispose();this.env?.dispose();this.key.shadow.dispose();disposeTree(this.scene);
  this.device.dispose();
  if(this.device instanceof T.WebGLRenderer&&!this.device.getContext().isContextLost())this.device.forceContextLoss();
  this.device.domElement.remove();
 }
}
