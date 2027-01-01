import * as T from "three";
import {AtlasOrbitControls as OrbitControls} from "./AtlasOrbitControls";
import {SpatialView} from "./spatialView";
import {viewportDensity,watchDensity} from "./viewDetail";
import {surfaceHit,marginOccupancy} from "./spatialHit";
import {perspective} from "./appearance";
import {frameOrbit,frameSilhouette} from "./frameSilhouette";
import {SectionModel} from "./SectionModel";
import {SoftwareRenderer} from "./SoftwareRenderer";
import {Studio,accelerated,type AtlasRenderer} from "./studio";
import {normaliseLook,type Look} from "./appearance";
import type {Catalog,Part} from "./catalog";
import type {CutLine,Viewing} from "./dissection";
import {marginPin,strokePlane,openingProgress,openingPose} from "./sectionPose";
import {SectionNotes,projectNotes,dragPlane,type WorkspaceMode,type PieceSide,type ScreenNote,type NoteSummary} from "./sectionWorkspace";

type Renderer=T.WebGLRenderer|SoftwareRenderer;
type Hooks={
 engine:(kind:AtlasRenderer,lens:boolean)=>void;
 fail:(message:string)=>void;
 pick:(label:string)=>void;
 pins:(a?:number[],b?:number[])=>void;
 marks:(a?:number[],b?:number[])=>void;
 notes:(items:NoteSummary[],undo:boolean,active?:number)=>void;
 projectNotes:(points:ScreenNote[])=>void;
 moved:(active:boolean)=>void;
 hint:(message:string)=>void;
};
type Pose={target:T.Vector3;eye:T.Vector3;zoom:number;range:number;w:number;h:number};
const front=new T.Vector3(0,0,1);

export class SectionStage{
 private scene=new T.Scene();
 private camera=new T.OrthographicCamera(-1,1,1,-1,.01,12000);
 private spatial=new SpatialView(this.camera);
 private studio=new Studio();
 private renderer!:Renderer;
 private controls!:OrbitControls;
 private unbindPinch?:()=>void;
 private size=new ResizeObserver(()=>this.measure());
 private unwatch:()=>void;
 private abort=new AbortController();
 private model:SectionModel;
 private frame=0;
 private finish?:ReturnType<typeof setTimeout>;
 private animation=0;
 private width=1;
 private height=1;
 private topBar=44;
 private bottomBar=74;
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
 private mouth?:number;
 private returnToSlice?:{
   pose:Pose;detail:boolean;angle:number;which:Viewing;framed:boolean;
   focal?:{object:T.Object3D;point:T.Vector3};perspective:boolean;
 };
 private focal?:{object:T.Object3D;point:T.Vector3};
 private anchor=new T.Vector3();
 private which:Viewing="pair";
 private angle=62;
 private detail=false;
 private panning=false;
 private tool:WorkspaceMode="view";
 private annotations=new SectionNotes();
 private dragging?:{id:number;side:PieceSide;x:number;y:number;toLocal:ReturnType<typeof dragPlane>};
 private lens?:boolean;
 constructor(private host:HTMLElement,db:Catalog,part:Part,look:Look,private hooks:Hooks){
   this.model=new SectionModel(part,db,this.studio);
   this.scene.add(this.model.root,this.camera);
   this.scene.userData.look=normaliseLook(look);
   this.camera.position.z=3000;
   const software=new URLSearchParams(location.search).get("renderer")==="cpu";
   this.install((software?undefined:accelerated())??new SoftwareRenderer());
   this.unwatch=watchDensity(()=>this.measure());
   this.size.observe(host);
 }
 async start(cut:CutLine){
   await this.model.load(this.abort.signal,this.renderer instanceof SoftwareRenderer);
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
   canvas.setAttribute("aria-label","切面精察模型，拖动旋转，滚轮缩放，点击对焦");
   canvas.tabIndex=0;
   this.host.append(canvas);
   this.controls=new OrbitControls(this.camera,canvas);
   this.controls.target.copy(target);this.controls.update();
   this.controls.rotateSpeed=.78;this.controls.zoomSpeed=.94;
   this.controls.minZoom=.22;this.controls.maxZoom=48;
   this.controls.screenSpacePanning=true;
   this.controls.addEventListener("change",this.viewChanged);
   this.controls.enabled=!this.frozen;this.pan(this.panning);
   canvas.dataset.tool=this.tool;
   canvas.addEventListener("pointerdown",this.grab,true);
   canvas.addEventListener("pointermove",this.drag,true);
   canvas.addEventListener("pointerup",this.release,true);
   canvas.addEventListener("pointercancel",this.release,true);
   canvas.addEventListener("lostpointercapture",this.release,true);
   canvas.addEventListener("wheel",this.wheel,{capture:true,passive:false});
   canvas.addEventListener("pointerdown",this.begin);
   canvas.addEventListener("pointerup",this.pick);
   canvas.addEventListener("dblclick",this.closeUp);
   canvas.addEventListener("pointercancel",this.cancel);
   this.unbindPinch=this.spatial.bindPinch(canvas,this.controls,()=>this.ready&&!this.frozen,
     ray=>this.find(ray)?.point,()=>{this.userFramed=true;this.sync()});
   if(cpu){
     next.onError=()=>this.fallback(next);
     this.hooks.engine("cpu",false);
   }else{
     this.studio.focus.bind(canvas,this.schedule);
     next.debug.onShaderError=(gl,program,vs,fs)=>{
       console.warn("Section shader",gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));
       queueMicrotask(()=>this.fallback(next));
     };
     canvas.addEventListener("webglcontextlost",this.lost);
   }
   this.measure();
 }
 private detach(){
   this.endDrag();this.hooks.projectNotes([]);
   this.drawId++;this.pending=false;this.down=undefined;clearTimeout(this.finish);
   // Keep the local hit for a successful redraw, never keep coordinates
   // from a canvas that no longer exists.
   this.hooks.marks();this.hooks.pins();
   this.unbindPinch?.();this.unbindPinch=undefined;
   this.controls.removeEventListener("change",this.viewChanged);this.controls.dispose();
   const r=this.renderer,c=r.domElement;
   c.removeEventListener("pointerdown",this.grab,true);
   c.removeEventListener("pointermove",this.drag,true);
   c.removeEventListener("pointerup",this.release,true);
   c.removeEventListener("pointercancel",this.release,true);
   c.removeEventListener("lostpointercapture",this.release,true);
   c.removeEventListener("wheel",this.wheel,true);
   c.removeEventListener("pointerdown",this.begin);
   c.removeEventListener("pointerup",this.pick);
   c.removeEventListener("dblclick",this.closeUp);
   c.removeEventListener("pointercancel",this.cancel);
   c.removeEventListener("webglcontextlost",this.lost);
   if(r instanceof T.WebGLRenderer&&!this.disposed)this.model.releaseDrawResources();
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
   const change=perspective(this.scene.userData.look)!==perspective(look);
   this.scene.userData.look=normaliseLook(look);
   if(change&&this.ready&&!this.animation&&!this.userFramed)this.fit(false);
   this.model.applyStyle(look.realistic);this.schedule();
 }
 private cap(group:T.Group){
   return group.children.find(m=>m instanceof T.Mesh&&m.material.userData.section) as T.Mesh|undefined;
 }
 // Reflect the selected position through the physical cut. Recheck both
 // lines of sight: a recess can be hidden behind a bridge on just one side.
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
     const local=pick.object===cap?pick.point.clone():this.model.counterpart(pick.point);
     const world=local.applyMatrix4(cap.matrixWorld);
     const p=world.clone().project(this.spatial.current);
     if(Math.abs(p.x)>=1||Math.abs(p.y)>=1||Math.abs(p.z)>=1)return;
     ray.setFromCamera(new T.Vector2(p.x,p.y),this.spatial.current);
     const hit=surfaceHit(ray,meshes);
     if(hit?.object!==cap||hit.point.distanceTo(world)>.001)return;
     return [(p.x*.5+.5)*this.width,(.5-p.y*.5)*this.height];
   };
   const a=project(this.model.positive),b=project(this.model.negative);
   this.hooks.marks(a,b);return [a,b];
 }
 // The letters are view annotations. Project the actual two cap centres
 // before placing each shortcut in the closest free margin.
 private showSides(){
   const correspondence=this.markPair(),marks=[...correspondence];
   if(this.annotations.list.length){
     const points=this.visibleNotes();
     this.hooks.projectNotes(points);
     for(const p of points)marks.push([p.x,p.y]);
   }
   const {frame,positive,negative}=this.model;
   if(!frame||this.which!=="pair"||this.angle<14||this.frozen)return this.hooks.pins();
   const uv=[positive,negative].map(group=>{
     const cap=this.cap(group)!;
     const p=cap.geometry.boundingBox!.getCenter(new T.Vector3()).applyMatrix4(cap.matrixWorld).project(this.spatial.current);
     return [(p.x*.5+.5)*this.width,(.5-p.y*.5)*this.height];
   });
   // Panning to a branch may move a cap centre outside the viewport
   // while both selected surfaces are still in sight. Their verified
   // projections are better anchors in that case. Never move the marks.
   const clipped=uv.some(([x,y])=>x<1||x>this.width||y<1||y>this.height);
   const a=clipped?correspondence[0]?.slice():uv[0],b=clipped?correspondence[1]?.slice():uv[1];
   if(!a||!b)return this.hooks.pins();
   const dx=a[0]-b[0],dy=a[1]-b[1];
   if(Math.hypot(dx,dy)<Math.min(this.width,this.height)*.22)return this.hooks.pins();
   const sides=Math.abs(dx)>=Math.abs(dy);
   if(sides){
     a[0]=dx>0?this.width-24:24;b[0]=this.width-a[0];
   }else{
     a[1]=dy>0?this.height-22:22;b[1]=this.height-a[1];
   }
   const objects:T.Mesh[]=[];
   this.model.root.traverseVisible(obj=>{if(obj instanceof T.Mesh)objects.push(obj)});
   const covered=marginOccupancy(this.spatial.current,objects,this.width,this.height);
   const stacked=!!this.focal&&this.width<=735&&this.topBar>37;
   const margins={top:this.topBar+(stacked?58:23),bottom:this.bottomBar+23,covered};
   const place=(p:number[])=>marginPin(p,sides,this.width,this.height,marks,margins);
   this.hooks.pins(place(a),place(b));
 }
 private draw(still:boolean,sample=0){
   if(!this.ready||this.disposed)return;
   const renderer=this.renderer,c=renderer.domElement;
   try{
     const camera=this.spatial.update(this.scene,this.controls.target,this.scene.userData.look);
     c.dataset.projection=camera instanceof T.PerspectiveCamera?"perspective":"parallel";
     c.dataset.phase=this.model.frame?"open":"whole";
     c.dataset.subject=this.mouth!==undefined?"vessel":this.returnToSlice?"lining":"tissue";
     c.dataset.reliefFaces=String(this.model.reliefTriangles);
     c.dataset.shell=this.model.frame?this.model.refined?"refined":"source":this.model.geometry===this.model.displayed?"source":"refined";
     if(renderer instanceof SoftwareRenderer){
       const id=++this.drawId;
       this.pending=true;c.dataset.quality="preparing";
       renderer.render(this.scene,camera,()=>{
         if(this.disposed||renderer!==this.renderer||this.drawId!==id||this.frame)return;
         this.pending=false;c.dataset.quality="preview";this.showSides();
       });
       return;
     }
     if(renderer.getContext().isContextLost()){this.fallback(renderer);return}
     camera.updateMatrixWorld();
     const pick=this.focal;
     if(this.spatial.zoomFocus)this.anchor.copy(this.spatial.zoomFocus);
     else if(pick){
       pick.object.updateWorldMatrix(true,false);
       this.anchor.copy(pick.point).applyMatrix4(pick.object.matrixWorld);
     }
     else this.anchor.copy(this.controls.target);
     this.anchor.project(camera);
     if(Math.abs(this.anchor.x)>.992||Math.abs(this.anchor.y)>.992)this.anchor.copy(this.controls.target).project(camera);
     this.studio.draw(renderer,this.scene,camera,this.controls.target,null,still,this.anchor,sample,i=>this.draw(true,i));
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
   this.endDrag();
   const w=this.host.clientWidth,h=this.host.clientHeight;
   if(w<1||h<1)return;
   this.width=w;this.height=h;
   const viewport=this.host.getBoundingClientRect(),scene=this.host.closest(".ds-scene");
   const bar=scene?.querySelector(".ds-tools")?.getBoundingClientRect();
   const key=scene?.querySelector(".ds-key")?.getBoundingClientRect();
   if(bar)this.bottomBar=Math.ceil(viewport.bottom-bar.top);
   if(key)this.topBar=Math.ceil(key.bottom-viewport.top);
   const density=viewportDensity(w,h,devicePixelRatio);
   if(this.renderer instanceof T.WebGLRenderer)this.renderer.setDrawingBufferSize(w,h,density);
   else{this.renderer.setPixelRatio(density);this.renderer.setSize(w,h,false)}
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
 private find(ray:T.Raycaster){
   const objects:T.Mesh[]=[];
   this.model.root.traverseVisible(obj=>{if(obj instanceof T.Mesh)objects.push(obj)});
   return surfaceHit(ray,objects);
 }
 private wheel=(e:WheelEvent)=>{
   if(this.dragging){e.preventDefault();e.stopImmediatePropagation();return}
   if(this.frozen||!this.ready||!this.controls.enabled)return;
   const {target,minZoom,maxZoom}=this.controls;
   if(this.spatial.wheel(e,target,minZoom,maxZoom,r=>this.find(r)?.point)){
     this.userFramed=true;this.sync();
   }
 };
 private closeUp=(event:MouseEvent)=>{
   if(this.tool==="view"&&event.button===0&&this.focal)this.inspect();
 };
 inspect(){
   if(this.frozen||!this.ready)return;
   const hit=this.focal;
   if(!hit)return;
   const world=hit.point.clone().applyMatrix4(hit.object.matrixWorld);
   if(this.spatial.inspect(this.controls.target,world,2.15,this.controls.maxZoom)){
     this.userFramed=true;this.projection();this.sync();
   }
 }
 private begin=(e:PointerEvent)=>{
   this.spatial.clearWheel(true);
   const hit=this.focal;
   this.controls.panSpeed=this.spatial.panScale(hit?.point.clone().applyMatrix4(hit.object.matrixWorld));
   // A second contact is the start of a pinch, even if the first finger
   // has not moved. It must never be picked when that first finger lifts.
   this.down=e.button===0&&e.isPrimary&&!this.frozen&&!this.presenting?
     {x:e.clientX,y:e.clientY}:undefined;
 };
 private cancel=()=>{this.down=undefined};
 private hitAt(e:PointerEvent){
   const rect=this.host.getBoundingClientRect(),ray=new T.Raycaster();
   ray.setFromCamera(new T.Vector2((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height),this.spatial.current);
   return this.find(ray);
 }
 private pick=(e:PointerEvent)=>{
   const p=this.down;this.down=undefined;
   if(!this.ready||this.frozen||this.presenting||!e.isPrimary||!p||Math.hypot(e.clientX-p.x,e.clientY-p.y)>5)return;
   const hit=this.hitAt(e);
   this.spatial.clearWheel();
   if(this.tool==="mark"){
     if(!hit){this.hooks.hint("请点在标本的可见表面上。");return}
     const rect=this.host.getBoundingClientRect();
     const old=this.visibleNotes().find(p=>Math.hypot(e.clientX-rect.left-p.x,e.clientY-rect.top-p.y)<7);
     const id=old?.id??this.annotations.add({mesh:hit.object,local:hit.object.worldToLocal(hit.point.clone())},"");
     this.hooks.hint("");this.publishNotes(id);return;
   }
   this.focal=hit?{object:hit.object,point:hit.object.worldToLocal(hit.point.clone())}:undefined;
   this.hooks.pick(this.model.describe(this.focal));
   this.schedule();
 };
 private visibleNotes(){
   if(this.frozen||!this.ready||!this.annotations.list.length)return [];
   const meshes:T.Mesh[]=[];
   this.model.root.traverseVisible(m=>{if(m instanceof T.Mesh)meshes.push(m)});
   return projectNotes(this.annotations.list,meshes,this.spatial.current,this.width,this.height);
 }
 private publishNotes(active?:number){
   this.hooks.notes(this.annotations.list.map(({id,name})=>({id,name})),this.annotations.canUndo,active);
   if(!this.annotations.list.length)this.hooks.projectNotes([]);
   this.schedule();
 }
 renameNote(id:number,name:string){this.annotations.rename(id,name);this.publishNotes(id)}
 removeNote(id?:number){this.annotations.remove(id);this.publishNotes()}
 undoNote(){this.annotations.undo();this.publishNotes()}
 workspace(mode:WorkspaceMode){
   if(this.tool===mode)return;
   this.endDrag();this.down=undefined;
   this.tool=mode;this.renderer.domElement.dataset.tool=mode;
   if(mode!=="view"&&this.focal){this.clearPick();this.schedule()}
 }
 // Capture only a one-pointer placement gesture. Normal camera tools and
 // two-finger navigation remain owned by the viewer outside placement mode.
 private grab=(e:PointerEvent)=>{
   if(this.tool!=="move"||e.button!==0)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(!this.ready||!e.isPrimary||this.frozen||this.presenting||this.returnToSlice||
     !this.model.frame||this.which!=="pair"||this.dragging)return;
   const hit=this.hitAt(e);
   if(!hit){this.hooks.hint("从要移动的那一半表面开始拖动。");return}
   const side=hit.object.parent===this.model.positive?"positive":hit.object.parent===this.model.negative?"negative":undefined;
   if(!side)return;
   this.hooks.hint("");this.spatial.clearWheel();
   this.renderer.domElement.setPointerCapture(e.pointerId);
   this.dragging={id:e.pointerId,x:e.clientX,y:e.clientY,side,
     toLocal:dragPlane(this.spatial.current,this.model.split,hit.point,this.model.offsets[side])};
 };
 private drag=(e:PointerEvent)=>{
   const d=this.dragging;
   if(!d||d.id!==e.pointerId)return;
   e.preventDefault();e.stopImmediatePropagation();
   const r=this.host.getBoundingClientRect();
   const x=T.MathUtils.clamp(e.clientX,r.left+6,r.right-6);
   const y=T.MathUtils.clamp(e.clientY,r.top+6,r.bottom-6);
   const pos=d.toLocal(2*(x-d.x)/r.width,2*(d.y-y)/r.height);
   const before=this.model.rearranged;
   this.model.place(d.side,pos,this.angle);
   if(before!==this.model.rearranged)this.hooks.moved(this.model.rearranged);
   this.userFramed=true;this.schedule();
 };
 private release=(e:PointerEvent)=>{
   if(e.pointerId!==this.dragging?.id)return;
   e.stopImmediatePropagation();this.endDrag();
 };
 private endDrag(){
   if(!this.dragging)return;
   const canvas=this.renderer.domElement,id=this.dragging.id;
   this.dragging=undefined;
   if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
 }
 resetPieces(){
   if(!this.model.frame||this.frozen||this.returnToSlice||this.which!=="pair")return;
   this.endDrag();this.model.resetPieces();this.hooks.moved(false);
   this.model.position(this.angle,"pair",this.model.frame.rotation);
   this.home();
 }
 pickedSide(){
   if(!this.focal?.object.userData.cutFace)return;
   return this.focal.object.parent===this.model.negative?"negative":"positive";
 }
 private clearPick(){
   this.spatial.clearWheel();this.focal=undefined;this.hooks.pick("");this.hooks.marks();
 }
 guide(cut:CutLine){
   if(!this.ready||this.model.frame)return;
   this.model.guideAt(cut);this.schedule();
 }
 // Mapping is inverted from the same physical camera used for rendering,
 // independent of the CSS/device pixel ratio, panning and orbit orientation.
 line(from:{x:number;y:number},to:{x:number;y:number}){
   if(!this.ready||this.model.frame||this.presenting||Math.hypot(to.x-from.x,to.y-from.y)<14)return;
   const camera=this.spatial.current;
   const z=this.controls.target.clone().project(camera).z;
   const unproject=(p:typeof from)=>new T.Vector3(2*p.x/this.width-1,1-2*p.y/this.height,z)
     .unproject(camera).add(this.model.center);
   const eye=front.clone().applyQuaternion(camera.quaternion);
   const lens=camera instanceof T.PerspectiveCamera?camera.position.clone().add(this.model.center):undefined;
   return strokePlane(this.model.displayed,unproject(from),unproject(to),eye,lens,this.model.geometry);
 }
 private fit(reset:boolean){
   const c=this.camera;
   const orientation=reset?new T.Quaternion():c.quaternion.clone();
   // Keep room for the controls in the initial pose. The drawing surface
   // runs to the rim of the viewer so macro views never end in blank strips.
   const room=Math.max(this.topBar,this.bottomBar)+(this.height<440?8:14);
   const padding=T.MathUtils.clamp(1-2*room/this.height,.32,.805);
   const lens=perspective(this.scene.userData.look),aspect=this.width/this.height;
   const fitted=this.returnToSlice&&this.mouth===undefined?frameOrbit(this.model.root,aspect,padding,.9,lens):
     frameSilhouette(this.model.root,orientation,aspect,padding,.86,lens,this.detail);
   if(!fitted)return;
   this.range=fitted.range;this.controls.target.copy(fitted.target);
   // A and B share the point in specimen coordinates. At a face-on angle
   // the same field of view centres on that point even after switching
   // sides. Without a point, frame the complete cut surface as before.
   const hit=this.focal;
   if(this.detail&&this.which!=="pair"&&hit?.object.userData.cutFace&&this.which===this.pickedSide()){
     this.controls.target.copy(hit.point).applyMatrix4(hit.object.matrixWorld);
     this.range/=2.55;
   }
   if(reset){this.spatial.clearWheel();c.zoom=1;this.userFramed=false}
   const mouth=this.mouth===undefined?undefined:this.model.mouths[this.mouth];
   if(mouth&&this.model.frame){
     // Orbit the actual opening on the selected half. Retain the normal
     // camera range so that zooming out reveals the entire specimen again.
     const half=this.which==="positive"?this.model.positive:this.model.negative;
     half.localToWorld(this.controls.target.fromArray(mouth.center).sub(this.model.frame.pivot));
     const span=mouth.radius*5.2/Math.min(aspect,padding);
     c.zoom=Math.min(this.controls.maxZoom*.87,Math.max(1,this.range/span));
   }
   c.position.copy(front).applyQuaternion(orientation).multiplyScalar(3000).add(this.controls.target);
   this.projection();this.sync();
 }
 home(){
   if(!this.ready||this.animation)return;
   this.clearPick();this.detail=false;
   this.fit(true);
 }
 zoom(factor:number){
   if(this.frozen||!this.ready)return;
   const pick=this.focal;
   const point=pick?pick.point.clone().applyMatrix4(pick.object.matrixWorld):undefined;
   this.spatial.clearWheel();
   this.spatial.zoom(this.controls.target,factor,.22,48,point);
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
   this.freeze(true);this.clearPick();this.hooks.projectNotes([]);
   const c=this.camera;
   const before={target:this.controls.target.clone(),eye:c.position.clone(),range:this.range,zoom:c.zoom,w:this.width,h:this.height};
   this.cameraBefore=before;
   const opticalDistance=this.spatial.current instanceof T.PerspectiveCamera?this.spatial.current.focus:0;
   const start=c.quaternion.clone().invert();
   const signal=this.abort.signal;
   try{
     const label=await this.model.slice(signal,c.quaternion.clone(),this.width<this.height*.86,
       this.renderer instanceof SoftwareRenderer?576:Math.min(this.width,this.height)>650?896:704);
     if(!label){this.cameraBefore=undefined;return}
     this.angle=angle;this.which="pair";this.detail=false;
     const destination=this.model.frame!.rotation;
     // Give a manual close-up longer to ease out to the complete specimen.
     const lead=this.userFramed?208:112;
     const oldCenter=before.target.clone().add(this.model.center).sub(this.model.frame!.pivot).applyQuaternion(start);
     const oldRange=before.range/before.zoom;
     const apply=(progress:number)=>{
       const {view:t,swing}=openingPose(progress,lead);
       this.spatial.transition=opticalDistance&&t<1?{focus:opticalDistance,t}:undefined;
       this.model.position(this.angle*swing,this.which,start.clone().slerp(destination,swing));
       this.fit(true);
       if(t<1){
         this.controls.target.lerp(oldCenter,1-t);
         c.position.copy(this.controls.target).addScaledVector(front,3000);
         c.zoom=T.MathUtils.lerp(before.zoom,1,t);
         this.range=T.MathUtils.lerp(oldRange,this.range,t)*c.zoom;
         this.projection();this.sync();
       }
     };
     if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches&&this.renderer instanceof T.WebGLRenderer){
       await new Promise<void>((resolve,reject)=>{
         let previous:number|undefined,t=0;
         const cancel=()=>{cancelAnimationFrame(this.animation);reject(signal.reason)};
         signal.addEventListener("abort",cancel,{once:true});
         const step=(now:number)=>{
           if(previous!==undefined)t=openingProgress(t,now-previous,lead);
           previous=now;
           try{apply(t)}catch(error){signal.removeEventListener("abort",cancel);this.animation=0;reject(error);return}
           if(t<1)this.animation=requestAnimationFrame(step);
           else{signal.removeEventListener("abort",cancel);this.animation=0;resolve()}
         };
         this.animation=requestAnimationFrame(step);
       });
     }else apply(1);
     this.annotations.remap(note=>this.model.rebind(note,true));this.publishNotes();
     return label;
   }catch(error){
     if(!this.disposed)this.restore();
     throw error;
   }finally{this.spatial.transition=undefined;if(!this.disposed){this.freeze(false);this.schedule()}}
 }
 private rememberSlice(){
   const c=this.camera;
   this.returnToSlice??={
     pose:{target:this.controls.target.clone(),eye:c.position.clone(),zoom:c.zoom,range:this.range,w:this.width,h:this.height},
     detail:this.detail,angle:this.angle,which:this.which,framed:this.userFramed,
     focal:this.focal,perspective:perspective(this.scene.userData.look)
   };
 }
 get vesselIds(){return this.model.mouths.map(m=>m.id)}
 isolateVessel(only:boolean){
   if(this.mouth===undefined||!this.ready||this.frozen)return false;
   this.clearPick();
   this.model.isolateVessel(only?this.model.mouths[this.mouth].id:undefined);
   this.schedule();return true;
 }
 vessel(index:number,side:"positive"|"negative",only:boolean){
   const frame=this.model.frame;
   if(!this.ready||!frame||this.frozen||!this.model.mouths[index])return false;
   this.rememberSlice();this.clearPick();this.mouth=index;
   this.which=side;this.angle=90;this.detail=false;
   this.model.position(90,side,frame.rotation);
   this.model.isolateVessel(only?this.model.mouths[index].id:undefined);
   this.fit(true);
   return true;
 }
 // Return to the exact point and zoom saved before a lumen or wall study.
 lining(visible:boolean){
   if(!this.ready||!this.model.frame||this.frozen)return false;
   const saved=this.returnToSlice;
   if(visible===!!saved)return true;
   const c=this.camera;
   if(!saved){
     this.rememberSlice();
     this.clearPick();this.which="pair";this.angle=0;this.detail=false;
     this.model.showLining(true,0,"pair");
     this.fit(true);
   }else{
     this.returnToSlice=undefined;this.mouth=undefined;
     this.clearPick();this.focal=saved.focal;
     this.hooks.pick(this.model.describe(this.focal));
     this.angle=saved.angle;this.which=saved.which;this.detail=saved.detail;
     this.model.showLining(false,this.angle,this.which);
     const pose=saved.pose;
     c.position.copy(pose.eye);c.zoom=pose.zoom;this.range=pose.range;
     this.controls.target.copy(pose.target);this.userFramed=saved.framed;
     if(pose.w===this.width&&pose.h===this.height&&saved.perspective===perspective(this.scene.userData.look)){
       this.projection();this.sync();
     }else{this.sync();this.fit(false)}
   }
   this.schedule();return true;
 }
 unfold(angle:number,which:Viewing,detail=false,keep=false){
   if(!this.ready||!this.model.frame||this.frozen||this.returnToSlice)return;
   this.endDrag();
   const pick=this.focal;
   if(pick?.object.userData.cutFace&&angle>0){
     if(which!=="pair"&&which!==this.pickedSide()){
       pick.point=this.model.counterpart(pick.point);
       pick.object=this.cap(which==="positive"?this.model.positive:this.model.negative)!;
     }
   }else this.clearPick();
   this.which=which;this.angle=angle;this.detail=detail;
   this.model.position(angle,which,this.model.frame.rotation);
   if(keep&&this.userFramed)this.schedule();else this.fit(true);
 }
 restore(){
   if(!this.ready)return;
   this.endDrag();this.annotations.remap(note=>this.model.rebind(note,false));this.publishNotes();
   this.hooks.moved(false);
   this.returnToSlice=undefined;this.mouth=undefined;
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
   this.unwatch();this.size.disconnect();
   this.model.dispose();this.detach();
 }
}
