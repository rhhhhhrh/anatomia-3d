import * as T from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {SectionModel} from "./SectionModel";
import {SoftwareRenderer} from "./SoftwareRenderer";
import {Studio,accelerated,type AtlasRenderer} from "./studio";
import {normaliseLook,type Look} from "./appearance";
import type {Catalog,Part} from "./catalog";
import type {CutLine,Viewing} from "./dissection";
import {marginPin,strokePlane} from "./sectionPose";

type Renderer=T.WebGLRenderer|SoftwareRenderer;
type Hooks={
 engine:(kind:AtlasRenderer,lens:boolean)=>void;
 fail:(message:string)=>void;
 pick:(label:string)=>void;
 pins:(a?:number[],b?:number[])=>void;
 marks:(a?:number[],b?:number[])=>void;
};
type Pose={target:T.Vector3;eye:T.Vector3;zoom:number;range:number;w:number;h:number};
const front=new T.Vector3(0,0,1);
const smooth=(t:number)=>t*t*(3-2*t);

export class SectionStage{
 private scene=new T.Scene();
 private camera=new T.OrthographicCamera(-1,1,1,-1,.01,12000);
 private studio=new Studio();
 private renderer!:Renderer;
 private controls!:OrbitControls;
 private size=new ResizeObserver(()=>this.measure());
 private abort=new AbortController();
 private model:SectionModel;
 private frame=0;
 private finish?:ReturnType<typeof setTimeout>;
 private animation=0;
 private width=1;
 private height=1;
 private range=110;
 private down?:{x:number;y:number};
 private ready=false;
 private disposed=false;
 private frozen=false;
 private pending=false;
 private drawId=0;
 private userFramed=false;
 private internal=false;
 private cameraBefore?:Pose;
 private focal?:{object:T.Object3D;point:T.Vector3};
 private anchor=new T.Vector3();
 private which:Viewing="pair";
 private angle=62;
 private detail=false;
 private panning=false;
 private lens?:boolean;
 constructor(private host:HTMLElement,db:Catalog,part:Part,look:Look,private hooks:Hooks){
   this.model=new SectionModel(part,db,this.studio);
   this.scene.add(this.model.root,this.camera);
   this.scene.userData.look=normaliseLook(look);
   this.camera.position.z=3000;
   const software=new URLSearchParams(location.search).get("renderer")==="cpu";
   this.install((software?undefined:accelerated())??new SoftwareRenderer());
   this.size.observe(host);
 }
 async start(cut:CutLine){
   await this.model.load(this.abort.signal);
   if(this.disposed)return;
   this.model.guideAt(cut);
   this.model.applyStyle(this.scene.userData.look.realistic);
   this.ready=true;
   this.measure();this.home();
 }
 private install(next:Renderer){
   const target=this.controls?.target.clone()??new T.Vector3();
   if(this.renderer)this.detach();
   this.renderer=next;this.lens=undefined;
   const canvas=next.domElement;
   const cpu=next instanceof SoftwareRenderer;
   canvas.dataset.renderer=cpu?"cpu":"gpu";
   canvas.setAttribute("aria-label","虚拟解剖模型，拖动旋转，滚轮缩放，点击对焦");
   canvas.tabIndex=0;
   this.host.append(canvas);
   this.controls=new OrbitControls(this.camera,canvas);
   this.controls.target.copy(target);this.controls.update();
   this.controls.rotateSpeed=.78;this.controls.zoomSpeed=.94;
   this.controls.minZoom=.22;this.controls.maxZoom=48;
   this.controls.screenSpacePanning=true;
   this.controls.addEventListener("change",this.viewChanged);
   this.controls.enabled=!this.frozen;this.pan(this.panning);
   canvas.addEventListener("pointerdown",this.begin);
   canvas.addEventListener("pointerup",this.pick);
   canvas.addEventListener("pointercancel",this.cancel);
   if(cpu){
     next.onError=()=>this.fallback(next);
     this.hooks.engine("cpu",false);
   }else{
     next.debug.onShaderError=(gl,program,vs,fs)=>{
       console.warn("Section shader",gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));
       queueMicrotask(()=>this.fallback(next));
     };
     canvas.addEventListener("webglcontextlost",this.lost);
   }
   this.measure();
 }
 private detach(){
   this.drawId++;this.pending=false;this.down=undefined;
   // Keep the local hit for a successful redraw, never keep coordinates
   // from a canvas that no longer exists.
   this.hooks.marks();this.hooks.pins();
   this.controls.removeEventListener("change",this.viewChanged);this.controls.dispose();
   const r=this.renderer,c=r.domElement;
   c.removeEventListener("pointerdown",this.begin);
   c.removeEventListener("pointerup",this.pick);
   c.removeEventListener("pointercancel",this.cancel);
   c.removeEventListener("webglcontextlost",this.lost);
   this.studio.dispose();r.dispose();
   if(r instanceof T.WebGLRenderer&&!r.getContext().isContextLost())r.forceContextLoss();
   c.remove();
 }
 private lost=(e:Event)=>{
   e.preventDefault();
   const source=this.renderer;
   queueMicrotask(()=>this.fallback(source));
 };
 private fallback(source:Renderer){
   if(this.disposed||source!==this.renderer)return;
   if(source instanceof T.WebGLRenderer){
     try{this.install(new SoftwareRenderer());return}catch{/* no drawing surface left */}
   }
   this.ready=false;
   this.hooks.fail("暂时无法绘制标本，请重新载入。");
 }
 accelerate(){
   if(this.disposed||this.renderer instanceof T.WebGLRenderer)return;
   const renderer=accelerated();
   if(renderer)this.install(renderer);
   return !!renderer;
 }
 light(look:Look){
   if(this.disposed)return;
   this.scene.userData.look=normaliseLook(look);
   this.model.applyStyle(look.realistic);this.schedule();
 }
 private cap(group:T.Group){
   return group.children.find(m=>m instanceof T.Mesh&&m.material.userData.section) as T.Mesh|undefined;
 }
 // Both sides keep the same local 3-D coordinates. Only show the marker on
 // a cap actually hit by a line of sight, including after the model turns.
 private markPair(){
   const pick=this.focal;
   if(!pick?.object.userData.cutFace||!this.model.frame||this.frozen){
     this.hooks.marks();return [];
   }
   const meshes:T.Mesh[]=[];
   this.model.root.traverseVisible(obj=>{if(obj instanceof T.Mesh)meshes.push(obj)});
   const ray=new T.Raycaster();
   const project=(group:T.Group)=>{
     const cap=this.cap(group);
     if(!cap?.visible||!group.visible)return;
     const world=pick.point.clone().applyMatrix4(cap.matrixWorld);
     const p=world.clone().project(this.camera);
     if(Math.abs(p.x)>=1||Math.abs(p.y)>=1||Math.abs(p.z)>=1)return;
     ray.setFromCamera(new T.Vector2(p.x,p.y),this.camera);
     const hit=ray.intersectObjects(meshes,false)[0];
     if(hit?.object!==cap||hit.point.distanceTo(world)>.001)return;
     return [(p.x*.5+.5)*this.width,(.5-p.y*.5)*this.height];
   };
   const a=project(this.model.positive),b=project(this.model.negative);
   this.hooks.marks(a,b);return [a,b];
 }
 // The letters are view annotations. Project the actual two cap centres
 // before placing each shortcut in the closest free margin.
 private showSides(){
   const marks=this.markPair();
   const {frame,positive,negative}=this.model;
   if(!frame||this.which!=="pair"||this.angle<14||this.frozen)return this.hooks.pins();
   const uv=[positive,negative].map(group=>{
     const cap=this.cap(group)!;
     const p=cap.geometry.boundingBox!.getCenter(new T.Vector3()).applyMatrix4(cap.matrixWorld).project(this.camera);
     return [(p.x*.5+.5)*this.width,(.5-p.y*.5)*this.height];
   });
   if(uv.some(([x,y])=>x<1||x>this.width||y<1||y>this.height))return this.hooks.pins();
   const [a,b]=uv,dx=a[0]-b[0],dy=a[1]-b[1];
   if(Math.hypot(dx,dy)<Math.min(this.width,this.height)*.22)return this.hooks.pins();
   const sides=Math.abs(dx)>=Math.abs(dy);
   if(sides){
     a[0]=dx>0?this.width-24:24;b[0]=this.width-a[0];
   }else{
     a[1]=dy>0?this.height-22:22;b[1]=this.height-a[1];
   }
   const place=(p:number[])=>marginPin(p,sides,this.width,this.height,marks);
   this.hooks.pins(place(a),place(b));
 }
 private draw(still:boolean,sample=0){
   if(!this.ready||this.disposed)return;
   const renderer=this.renderer,c=renderer.domElement;
   try{
     c.dataset.phase=this.model.frame?"open":"whole";
     if(renderer instanceof SoftwareRenderer){
       const id=++this.drawId;
       this.pending=true;c.dataset.quality="preparing";
       renderer.render(this.scene,this.camera,()=>{
         if(this.disposed||renderer!==this.renderer||this.drawId!==id||this.frame)return;
         this.pending=false;c.dataset.quality="preview";this.showSides();
       });
       return;
     }
     if(renderer.getContext().isContextLost()){this.fallback(renderer);return}
     this.camera.updateMatrixWorld();
     const pick=this.focal;
     if(pick){
       pick.object.updateWorldMatrix(true,false);
       this.anchor.copy(pick.point).applyMatrix4(pick.object.matrixWorld);
     }
     else this.anchor.copy(this.controls.target);
     this.anchor.project(this.camera);
     this.studio.draw(renderer,this.scene,this.camera,this.controls.target,null,still,this.anchor,sample,i=>this.draw(true,i));
     const lens=c.dataset.lens==="studio"||c.dataset.lens==="cinema";
     if(this.lens!==lens){this.lens=lens;this.hooks.engine("gpu",lens)}
     if(!sample)this.showSides();
   }catch{this.fallback(renderer)}
 }
 private sync(){
   this.internal=true;
   try{this.controls.update()}finally{this.internal=false}
   this.schedule();
 }
 private viewChanged=()=>{
   if(!this.internal)this.userFramed=true;
   this.schedule();
 };
 get presenting(){return this.pending||!!this.frame}
 private schedule=()=>{
   this.studio.cancelSamples();
   if(this.frame||!this.ready||this.disposed)return;
   clearTimeout(this.finish);
   this.frame=requestAnimationFrame(()=>{
     this.frame=0;
     this.draw(false);
     if(this.renderer instanceof T.WebGLRenderer)this.finish=setTimeout(()=>this.draw(true),130);
   });
 };
 private measure(){
   if(this.disposed)return;
   const w=this.host.clientWidth,h=this.host.clientHeight;
   if(w<1||h<1)return;
   this.width=w;this.height=h;
   this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.85,Math.sqrt(3940000/(w*h))));
   this.renderer.setSize(w,h,false);
   if(this.ready&&!this.animation&&!this.userFramed)this.fit(false);
   else this.projection();
   this.schedule();
 }
 private projection(){
   const c=this.camera;
   c.top=this.range*.5;c.bottom=-c.top;
   c.right=c.top*this.width/this.height;c.left=-c.right;
   c.updateProjectionMatrix();
 }
 private begin=(e:PointerEvent)=>{
   // A second contact is the start of a pinch, even if the first finger
   // has not moved. It must never be picked when that first finger lifts.
   this.down=e.button===0&&e.isPrimary&&!this.frozen&&!this.presenting?
     {x:e.clientX,y:e.clientY}:undefined;
 };
 private cancel=()=>{this.down=undefined};
 private pick=(e:PointerEvent)=>{
   const p=this.down;this.down=undefined;
   if(!this.ready||this.frozen||this.presenting||!e.isPrimary||!p||Math.hypot(e.clientX-p.x,e.clientY-p.y)>5)return;
   const rect=this.host.getBoundingClientRect();
   const objects:T.Mesh[]=[];
   this.scene.traverseVisible(obj=>{if(obj instanceof T.Mesh)objects.push(obj)});
   const ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height),this.camera);
   const hit=ray.intersectObjects(objects,false)[0];
   this.focal=hit?{object:hit.object,point:hit.object.worldToLocal(hit.point.clone())}:undefined;
   this.hooks.pick(hit?.object.userData.label??"");
   this.schedule();
 };
 pickedSide(){
   if(!this.focal?.object.userData.cutFace)return;
   return this.focal.object.parent===this.model.negative?"negative":"positive";
 }
 private clearPick(){
   this.focal=undefined;this.hooks.pick("");this.hooks.marks();
 }
 guide(cut:CutLine){
   if(!this.ready||this.model.frame)return;
   this.model.guideAt(cut);this.schedule();
 }
 // Mapping is inverted from the same orthographic camera used for rendering,
 // independent of the CSS/device pixel ratio, panning and orbit orientation.
 line(from:{x:number;y:number},to:{x:number;y:number}){
   if(!this.ready||this.model.frame||this.presenting||Math.hypot(to.x-from.x,to.y-from.y)<14)return;
   this.camera.updateMatrixWorld();
   const unproject=(p:typeof from)=>new T.Vector3(2*p.x/this.width-1,1-2*p.y/this.height,0)
     .unproject(this.camera).add(this.model.center);
   const eye=front.clone().applyQuaternion(this.camera.quaternion);
   return strokePlane(this.model.geometry,unproject(from),unproject(to),eye);
 }
 private fit(reset:boolean){
   const bounds=new T.Box3();
   const p=new T.Vector3(),transform=new T.Matrix4();
   const c=this.camera;
   const orientation=reset?new T.Quaternion():c.quaternion.clone();
   const inverse=new T.Matrix4().makeRotationFromQuaternion(orientation.clone().invert());
   const scene=this.model.root;
   scene.updateMatrixWorld(true);
   scene.traverseVisible(o=>{
     if(!(o instanceof T.Mesh)||this.detail&&!o.material.userData.section)return;
     const positions=o.geometry.getAttribute("position");
     transform.multiplyMatrices(inverse,o.matrixWorld);
     // The actual projected silhouette keeps oblique sections and narrow
     // long bones large enough to study without clipping their extremities.
     for(let i=0;i<positions.count;i++){
       bounds.expandByPoint(p.fromBufferAttribute(positions,i).applyMatrix4(transform));
     }
   });
   if(bounds.isEmpty())return;
   const size=bounds.getSize(p),aspect=this.width/this.height;
   const padding=this.height<420?.72:.805;
   this.range=Math.max(size.y/padding,size.x/(aspect*.86),.1);
   bounds.getCenter(this.controls.target).applyQuaternion(orientation);
   // A and B share the point in specimen coordinates. At a face-on angle
   // the same field of view centres on that point even after switching
   // sides. Without a point, frame the complete cut surface as before.
   const hit=this.focal;
   if(this.detail&&this.which!=="pair"&&hit?.object.userData.cutFace&&this.which===this.pickedSide()){
     this.controls.target.copy(hit.point).applyMatrix4(hit.object.matrixWorld);
     this.range/=2.55;
   }
   c.position.copy(front).applyQuaternion(orientation).multiplyScalar(3000).add(this.controls.target);
   if(reset){c.zoom=1;this.userFramed=false}
   this.projection();this.sync();
 }
 home(){
   if(!this.ready||this.animation)return;
   this.clearPick();this.detail=false;
   this.fit(true);
 }
 zoom(factor:number){
   if(this.frozen||!this.ready)return;
   this.camera.zoom=T.MathUtils.clamp(this.camera.zoom*factor,.22,48);
   this.userFramed=true;this.projection();this.sync();
 }
 pan(enabled:boolean){
   this.panning=enabled;
   this.controls.mouseButtons.LEFT=enabled?T.MOUSE.PAN:T.MOUSE.ROTATE;
   this.controls.touches.ONE=enabled?T.TOUCH.PAN:T.TOUCH.ROTATE;
 }
 private freeze(value:boolean){
   this.frozen=value;this.controls.enabled=!value;this.down=undefined;
 }
 async open(angle:number){
   if(this.frozen||this.model.frame||!this.ready)return;
   this.freeze(true);this.clearPick();
   const c=this.camera;
   const before={target:this.controls.target.clone(),eye:c.position.clone(),range:this.range,zoom:c.zoom,w:this.width,h:this.height};
   this.cameraBefore=before;
   const start=c.quaternion.clone().invert();
   const signal=this.abort.signal;
   try{
     const label=await this.model.slice(signal,c.quaternion.clone(),this.width<this.height*.86,
       this.renderer instanceof SoftwareRenderer?576:Math.min(this.width,this.height)>650?896:704);
     if(!label){this.cameraBefore=undefined;return}
     this.angle=angle;this.which="pair";this.detail=false;
     const destination=this.model.frame!.rotation;
     // At t=0 render exactly the user's current inspection frame. Interpolate
     // the pan and visible height into the wide view as the halves open.
     const oldCenter=before.target.clone().add(this.model.center).sub(this.model.frame!.pivot).applyQuaternion(start);
     const oldRange=before.range/before.zoom;
     const apply=(t:number)=>{
       this.model.position(this.angle*t,this.which,start.clone().slerp(destination,t));
       this.fit(true);
       if(t<1){
         this.controls.target.lerp(oldCenter,1-t);
         c.position.copy(this.controls.target).addScaledVector(front,3000);
         this.range=T.MathUtils.lerp(oldRange,this.range,t);
         this.projection();this.sync();
       }
     };
     if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches&&this.renderer instanceof T.WebGLRenderer){
       await new Promise<void>((resolve,reject)=>{
         let first=0;
         const cancel=()=>{cancelAnimationFrame(this.animation);reject(signal.reason)};
         signal.addEventListener("abort",cancel,{once:true});
         const step=(now:number)=>{
           if(!first)first=now;
           const t=Math.min(1,(now-first)/620);
           try{apply(smooth(t))}catch(error){signal.removeEventListener("abort",cancel);this.animation=0;reject(error);return}
           if(t<1)this.animation=requestAnimationFrame(step);
           else{signal.removeEventListener("abort",cancel);this.animation=0;resolve()}
         };
         this.animation=requestAnimationFrame(step);
       });
     }else apply(1);
     return label;
   }catch(error){
     if(!this.disposed)this.restore();
     throw error;
   }finally{if(!this.disposed){this.freeze(false);this.schedule()}}
 }
 unfold(angle:number,which:Viewing,detail=false,keep=false){
   if(!this.ready||!this.model.frame||this.frozen)return;
   const pick=this.focal;
   if(pick?.object.userData.cutFace&&angle>0){
     if(which!=="pair")pick.object=this.cap(which==="positive"?this.model.positive:this.model.negative)!;
   }else this.clearPick();
   this.which=which;this.angle=angle;this.detail=detail;
   this.model.position(angle,which,this.model.frame.rotation);
   if(keep&&this.userFramed)this.schedule();else this.fit(true);
 }
 restore(){
   if(!this.ready)return;
   this.model.restore();this.detail=false;this.clearPick();
   const before=this.cameraBefore;
   this.cameraBefore=undefined;
   if(before){
     this.camera.position.copy(before.eye);
     this.camera.zoom=before.zoom;this.range=before.range;
     this.controls.target.copy(before.target);
     this.userFramed=true;
     if(before.w===this.width&&before.h===this.height){this.projection();this.sync()}
     else{this.sync();this.fit(false)}
   }else this.home();
   this.schedule();
 }
 dispose(){
   if(this.disposed)return;
   this.disposed=true;this.abort.abort();
   cancelAnimationFrame(this.animation);cancelAnimationFrame(this.frame);
   clearTimeout(this.finish);this.size.disconnect();
   this.model.dispose();this.detach();
 }
}
