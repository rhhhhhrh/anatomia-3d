import * as T from "three";
import {accelerated,Studio,type AtlasRenderer} from "./studio";
import {defaultLook,normaliseLook,type Look} from "./appearance";
import {Closeups,type SurfaceRequest} from "./closeup";
import {AortaPair} from "./aortaPair";
import {opticalRole} from "./iris";
import {SoftwareRenderer} from "./SoftwareRenderer";
import {sculptEpicardium} from "./epicardium";
import {SpatialView} from "./spatialView";
import {viewportDensity,watchDensity} from "./viewDetail";
import {surfaceHit} from "./spatialHit";
import {AtlasOrbitControls as OrbitControls} from "./AtlasOrbitControls";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {assetRoot,labelFor,type Catalog,type SceneView,type Part} from "./catalog";
import {fishHints} from "./fish";
import {frogHints} from "./frog";
import {birdHints} from "./bird";
import {locustHints} from "./locust";
import {wormHints} from "./worm";
import {ratHints} from "./rat";
import {modelBuffers,ModelQueue} from "./bundles";
import {articulateHand,handPoses,type FingerValues} from "./articulation";

type Mesh=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
type Hooks={
 loading:(pending:number,total:number)=>void;
 select:(id:string)=>void;
 fail:(message:string)=>void;
 camera:(view:string)=>void;
 renderer?:(kind:AtlasRenderer)=>void;
 lens?:(enabled:boolean)=>void;
};
type Tag={button:HTMLButtonElement;path:SVGPathElement;dot:SVGCircleElement;part:Part};
const ns="http://www.w3.org/2000/svg";
const vector=(v:number[])=>new T.Vector3(v[0],v[1],v[2]);
const views:Record<string,number[]>={front:[0,0,1],back:[0,0,-1],left:[1,0,0],right:[-1,0,0],top:[0,1,.00001],bottom:[0,-1,.00001],oblique:[.64,.12,1]};
const hints:Record<string,string[]>={
 ...fishHints,...frogHints,...birdHints,...ratHints,...locustHints,...wormHints,
 overview:["frontal-bone","clavicle-r","trachea","lung-r-upper","heart","humerus-l","liver","stomach","transverse-colon","ileum","hip-r","hip-l"],
 hand:["finger-r3-distal","finger-r2-middle","finger-r5-proximal","finger-r1-distal","metacarpal-r3","metacarpal-r5","capitate-r","scaphoid-r","lunate-r"],
 bone:["frontal-bone","clavicle-r","sternum","humerus-l","rib-r8","radius-r","hip-l","femur-r","patella-l","tibia-l","fibula-r","talus-l"],
 heart:["aortic-arch","pulmonary-trunk","atrium-r","atrium-l","coronary-l","coronary-r","heart","coronary-sinus"],
 lung:["trachea","bronchus-r","lung-r-upper","lung-l-upper","lung-r-middle","lung-l-lower","lung-r-lower","diaphragm"],
 digest:["tongue","esophagus","liver","stomach","gallbladder","transverse-colon","jejunum","ileum","descending-colon","rectum"],
 neural:["frontal-r","parietal-l","temporal-r","occipital-l","cerebellum","medulla"],
 muscle:["pectoral-r","minor-l","brachialis-l","serratus-r","oblique-l","psoas-r","piriformis-l"],
 eye:["iris-l","sclera-l","choroid-l","lens-l","lacrimal-l"],
};
const round=Math.round;
hints["hand-left"]=hints.hand.map(id=>id.replace("-r","-l"));
export class AtlasScene{
 private scene=new T.Scene();
 private camera=new T.OrthographicCamera(-1,1,1,-1,.01,12000);
 private spatial=new SpatialView(this.camera);
 private renderer!:T.WebGLRenderer|SoftwareRenderer;
 private studio:Studio;
 private closeups=new Closeups(()=>this.surfacesReady());
 private aorta=new AortaPair();
 private motionRequested=false;
 private lens?:boolean;
 private panning=false;
 private renderVersion=0;
 private awaitingPreview=false;
 private drawingFailed=false;
 private refinement?:ReturnType<typeof setTimeout>;
 private hearts=new Map<Mesh,{base:T.BufferGeometry;fine:T.BufferGeometry;vessels:T.BufferGeometry[]}>();
 private pivot=new T.Group();
 private model=new T.Group();
 private controls!:OrbitControls;
 private unbindPinch?:()=>void;
 private loaded=new Map<string,Mesh>();
 private coarse=new Map<string,Mesh>();
 private requests=new ModelQueue(file=>this.load(file),
   (left,total)=>this.hooks.loading(left,total),
   ()=>this.hooks.fail("有模型未能载入。可以重试，已载入的部位仍可使用。"));
 private abort=new AbortController();
 private loader=new GLTFLoader();
 private resize:ResizeObserver;
 private unwatch:()=>void;
 private frame=0;private disposed=false;private cameraId=-1;
 private width=0;private height=0;private range=1000;private bounds=new T.Box3();private fitSize=new T.Vector3(400,800,400);private overview=false;
 private active=new Set<string>();private view?:SceneView;
 private clipPlane=new T.Plane();private planeSet=[this.clipPlane];private labels:Tag[]=[];
 private svg=document.createElementNS(ns,"svg");
 private down?:{x:number;y:number};private showTags=true;
 private focusPoint?:{part:string;point:T.Vector3};
 private focusScreen=new T.Vector3();
 private lensTarget(){
   const id=this.view?.selected;
   const picked=this.focusPoint;
   const p=id&&this.catalog.byId.get(id);
   const mesh=id&&this.loaded.get(id);
   const focal=this.focusScreen;
   if(this.spatial.zoomFocus)focal.copy(this.spatial.zoomFocus);
   else if(mesh&&p&&mesh.visible){
     mesh.updateWorldMatrix(true,false);
     if(picked&&picked.part===id)focal.copy(picked.point);
     else focal.fromArray(p.point);
     focal.applyMatrix4(mesh.matrixWorld);
   }else focal.copy(this.controls.target);
   focal.project(this.spatial.current);
   if(Math.abs(focal.x)>.992||Math.abs(focal.y)>.992)focal.set(0,0,focal.z);
   return focal;
 }
 private ray=new T.Raycaster();private pointer=new T.Vector2();
 private rig=new T.Quaternion();private live=new T.Quaternion();private lastFacing="";
 private fingerPose:number[]=[...handPoses.open];
 private bend?:{from:number[];target:FingerValues;start:number};
 private flexMatrices=new Map<string,T.Matrix4>();
 
 constructor(private host:HTMLElement,private overlay:HTMLElement,private catalog:Catalog,private hooks:Hooks,private compact=false){
  this.studio=new Studio(compact);
  this.scene.userData.look=defaultLook;
  this.overlay.append(this.svg);
  this.camera.position.set(0,0,3000);
  this.camera.lookAt(0,0,0);
  this.scene.add(this.pivot,this.camera);this.pivot.add(this.model);
  const software=new URLSearchParams(location.search).get("renderer")==="cpu";
  this.install((software?undefined:accelerated())??new SoftwareRenderer());
  this.resize=new ResizeObserver(this.measure);
  this.unwatch=watchDensity(this.measure);
  this.resize.observe(this.host);this.measure();
 }
 private install(next:T.WebGLRenderer|SoftwareRenderer){
  const center=this.controls?.target.clone();
  const focused=this.renderer&&document.activeElement===this.renderer.domElement;
  if(this.renderer)this.detach();
  this.renderer=next;
  this.drawingFailed=false;this.awaitingPreview=false;
  this.overlay.hidden=!this.showTags;
  const canvas=next.domElement;
  const kind=next instanceof SoftwareRenderer?"cpu":"gpu";
  canvas.dataset.renderer=kind;
  canvas.setAttribute("aria-label","三维解剖模型，拖动旋转，滚轮缩放，点击选择结构");
  canvas.tabIndex=0;
  if(next instanceof T.WebGLRenderer)this.studio.focus.bind(canvas,this.schedule);
  this.host.append(canvas);
  if(focused)canvas.focus({preventScroll:true});
  this.controls=new OrbitControls(this.camera,canvas);
  if(center)this.controls.target.copy(center);
  this.controls.minZoom=.14;this.controls.maxZoom=80;this.controls.rotateSpeed=.72;
  this.controls.panSpeed=1;this.controls.zoomSpeed=.92;
  this.controls.screenSpacePanning=true;
  this.controls.update();
  this.controls.addEventListener("change",this.schedule);
  this.setPan(this.panning);
  canvas.addEventListener("wheel",this.wheel,{capture:true,passive:false});
  canvas.addEventListener("pointerdown",this.begin);
  canvas.addEventListener("pointerup",this.pick);
  canvas.addEventListener("dblclick",this.closeUpPoint);
  canvas.addEventListener("pointercancel",this.cancel);
  this.unbindPinch=this.spatial.bindPinch(canvas,this.controls,()=>!this.drawingFailed,
    ray=>this.find(ray)?.point,()=>{this.controls.update();this.schedule()});
  if(next instanceof T.WebGLRenderer){
    next.debug.onShaderError=(gl,program,vertex,fragment)=>{
      console.warn("Atlas shader",gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment));
      queueMicrotask(()=>this.fallback(next));
    };
    canvas.addEventListener("webglcontextlost",this.lost);
  }else next.onError=()=>this.fallback(next);
  this.lens=undefined;
  this.hooks.renderer?.(kind);
  if(center){this.styleMeshes();this.measure()}
 }
 private freeDrawResources(){
  // dispose() drops the renderer bindings but leaves the source attributes in
  // memory. They can be uploaded again after a retry, without reloading GLBs.
  this.aorta.dispose();
  this.closeups.release();
  for(const m of new Set([...this.loaded.values(),...this.coarse.values()])){
    const pair=this.hearts.get(m);
    if(pair){pair.base.dispose();pair.fine.dispose()}else m.geometry.dispose();
    m.material.dispose();
  }
 }
 private detach(){
  this.renderVersion++;
  this.down=undefined;clearTimeout(this.refinement);this.refinement=undefined;
  this.unbindPinch?.();this.unbindPinch=undefined;
  this.controls.removeEventListener("change",this.schedule);this.controls.dispose();
  const canvas=this.renderer.domElement;
  canvas.removeEventListener("wheel",this.wheel,true);
  canvas.removeEventListener("pointerdown",this.begin);canvas.removeEventListener("pointerup",this.pick);
  canvas.removeEventListener("dblclick",this.closeUpPoint);
  canvas.removeEventListener("pointercancel",this.cancel);canvas.removeEventListener("webglcontextlost",this.lost);
  if(this.renderer instanceof T.WebGLRenderer||this.disposed)this.freeDrawResources();
  this.studio.dispose();
  this.renderer.dispose();
  if(this.renderer instanceof T.WebGLRenderer&&!this.renderer.getContext().isContextLost())this.renderer.forceContextLoss();
  canvas.remove();
 }
 private lost=(e:Event)=>{
   e.preventDefault();const source=this.renderer;
   queueMicrotask(()=>this.fallback(source));
 };
 private fallback(source:T.WebGLRenderer|SoftwareRenderer){
   if(this.disposed||source!==this.renderer)return;
   if(source instanceof T.WebGLRenderer){
     try{this.install(new SoftwareRenderer());return}catch{/* No remaining drawing context. */}
   }
   this.drawingFailed=true;
   this.overlay.hidden=true;
   this.hooks.fail("浏览器暂时无法绘制模型，请重新载入。");
 }
 tryAcceleration(){
   if(this.disposed||this.renderer instanceof T.WebGLRenderer)return;
   const next=accelerated();
   if(next)this.install(next);
   return !!next;
 }
 setLook(look:Look){
   if(this.disposed)return;
   this.scene.userData.look=normaliseLook(look);
   this.styleMeshes();this.schedule();
 }
 private draw(still:boolean,sample=0){
   if(this.disposed||this.drawingFailed||!this.width||!this.height)return;
   const renderer=this.renderer;
   try{
     const camera=this.spatial.update(this.scene,this.controls.target,this.scene.userData.look);
     renderer.domElement.dataset.projection=camera instanceof T.PerspectiveCamera?"perspective":"parallel";
     if(renderer instanceof SoftwareRenderer){
       const version=++this.renderVersion;
       this.awaitingPreview=true;
       renderer.domElement.dataset.quality="preparing";
       renderer.render(this.scene,camera,()=>{
         if(this.disposed||this.renderVersion!==version||this.frame)return;
         this.awaitingPreview=false;
         renderer.domElement.dataset.quality="preview";
         this.overlay.hidden=!this.showTags;
         this.drawLabels();
       });
       // There is no matching picking surface for a partially rendered pose.
       if(this.awaitingPreview)this.overlay.hidden=true;
       return;
     }
     if(renderer.getContext().isContextLost()){this.fallback(renderer);return}
     this.studio.draw(renderer,this.scene,camera,this.controls.target,this.view?.clip?this.planeSet:null,still,this.lensTarget(),sample,i=>this.draw(true,i));
     const lens=["cinema","studio"].includes(renderer.domElement.dataset.lens??"");
     if(lens!==this.lens){this.lens=lens;this.hooks.lens?.(lens)}
     if(!sample&&this.frame)this.studio.cancelSamples();
   }catch{this.fallback(renderer)}
 }
 private find(ray:T.Raycaster){
  const objects=[...this.loaded.values()].filter(m=>m.visible&&m.material.opacity>.12);
  return surfaceHit(ray,objects,this.view?.clip?this.clipPlane:undefined);
 }
 private wheel=(e:WheelEvent)=>{
   if(!this.controls.enabled||this.drawingFailed)return;
   const {target,minZoom,maxZoom}=this.controls;
   if(this.spatial.wheel(e,target,minZoom,maxZoom,r=>this.find(r)?.point)){
     this.controls.update();this.schedule();
   }
 };
 private begin=(e:PointerEvent)=>{
   this.spatial.clearWheel(true);
   const pick=this.focusPoint,mesh=pick&&this.loaded.get(pick.part);
   this.controls.panSpeed=this.spatial.panScale(pick&&mesh?.visible?pick.point.clone().applyMatrix4(mesh.matrixWorld):undefined);
   this.down=e.button===0&&e.isPrimary?{x:e.clientX,y:e.clientY}:undefined;
 };
 private closeUpPoint=(event:MouseEvent)=>{
   if(event.button!==0||!this.controls.enabled||this.drawingFailed||this.awaitingPreview)return;
   const rect=this.renderer.domElement.getBoundingClientRect();
   this.pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
   this.ray.setFromCamera(this.pointer,this.spatial.current);
   const hit=this.find(this.ray);
   if(!hit)return;
   const id=hit.object.userData.partId;
   this.focusPoint={part:id,point:hit.object.worldToLocal(hit.point.clone())};
   if(this.spatial.inspect(this.controls.target,hit.point,2.15,this.controls.maxZoom)){
     this.controls.update();this.schedule();
   }
 };
 private cancel=()=>{this.down=undefined};
 private pick=(e:PointerEvent)=>{
  const down=this.down;this.down=undefined;
  if(this.awaitingPreview||this.drawingFailed||!down||!this.view||!e.isPrimary||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;
  const rect=this.renderer.domElement.getBoundingClientRect();
  this.pointer.set((e.clientX-rect.x)*2/rect.width-1,1-(e.clientY-rect.y)*2/rect.height);
  this.ray.setFromCamera(this.pointer,this.spatial.current);
  const best=this.find(this.ray);
  if(best){
    this.spatial.clearWheel();
    this.focusPoint={part:best.object.userData.partId,point:best.object.worldToLocal(best.point.clone())};
    this.hooks.select(best.object.userData.partId);
    this.schedule();
  }
 };
 private measure=()=>{
  const w=this.host.clientWidth,h=this.host.clientHeight;
  if(w<1||h<1||this.disposed)return;
  this.width=w;this.height=h;
  const density=viewportDensity(w,h,devicePixelRatio);
  if(this.renderer instanceof T.WebGLRenderer)this.renderer.setDrawingBufferSize(w,h,density);
  else{this.renderer.setPixelRatio(density);this.renderer.setSize(w,h,false)}
  this.svg.setAttribute("viewBox","0 0 "+w+" "+h);
  this.projection();this.schedule();
 };
 private projection(){
  const aspect=(this.width||1)/(this.height||1);
  const top=this.height<530?45:this.width<530?66:56;
  const bottom=this.height<530?55:this.width<530?86:126;
  const available=this.compact?.82:Math.max(.36,1-(top+bottom)/Math.max(1,this.height));
  const sz=this.fitSize;
  this.range=Math.max(sz.y/(this.overview?.94:available),sz.x/(aspect*(this.width<570?.84:.77)),sz.z*.78,3);
  const r=this.range/2;this.camera.left=-r*aspect;this.camera.right=r*aspect;
  const shift=this.overview||this.compact?0:r*(bottom-top)/Math.max(1,this.height);
  this.camera.top=r-shift;this.camera.bottom=-r-shift;this.camera.updateProjectionMatrix();
 }
 private async load(file:string){
  const descriptor=this.catalog.packages[file];
  const url=assetRoot+"/models/"+file+".glb?v="+descriptor.hash;
  try{
    const data=await modelBuffers.read(url,descriptor,this.abort.signal);
    if(this.disposed||!this.requests.needs(file))return;
    const gltf=await this.loader.parseAsync(data,"");
    const pending:Mesh[]=[];
    gltf.scene.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      const mesh=obj as Mesh,id=mesh.userData.partId;
      const part=this.catalog.byId.get(id);
      if(this.disposed||!this.requests.needs(file)||!part){mesh.geometry.dispose();mesh.material.dispose();return;}
      mesh.geometry.computeBoundingSphere();mesh.geometry.computeBoundingBox();
      mesh.visible=false;mesh.material.roughness=part.system==="bone"?.74:.56;
      mesh.material.metalness=0;mesh.material.side=T.DoubleSide;
      mesh.material.userData.base=mesh.material.color.clone();
      this.studio.assign(mesh.material,part,mesh.geometry);
      pending.push(mesh);
    });
    if(this.disposed||!this.requests.needs(file))return;
    const expected=file==="overview"?this.catalog.groups.overview:this.catalog.all.filter(p=>p.file===file);
    if(pending.length!==expected.length)throw new Error("incomplete "+file);
    for(const mesh of pending){
      const id=mesh.userData.partId;
      if(file==="overview"){
       this.coarse.set(id,mesh);
       if(this.loaded.has(id))continue;
      }
      const old=this.loaded.get(id);
      if(old){old.visible=false;this.model.remove(old)}
      this.loaded.set(id,mesh);this.model.add(mesh);
    }
    this.applyFingers();this.surfacesReady();
  }catch(e){if(!this.disposed)modelBuffers.drop(url);throw e}
 }
 apply(view:SceneView){
  if(this.disposed)return;
  const reset=view.cameraId!==this.cameraId;
  const old=this.view;this.view=view;
  if(reset||this.focusPoint?.part!==view.selected||old?.clip!==view.clip)this.focusPoint=undefined;
  if(old?.selected!==view.selected||old?.clip!==view.clip||old?.preset!==view.preset)this.spatial.clearWheel();
  if(old?.preset!==view.preset)this.applyFingers();
  const different=old?.ids!==view.ids;
  if(different)this.active=new Set(view.ids);
  if(different||old?.fitting!==view.fitting){
    // A focused slice belongs to the current field of view. In particular
    // the midpoint of both orbits lies outside a close-up of the left lens.
    const fitted=view.fitting.filter(id=>this.active.has(id));
    this.bounds=this.box(fitted.length?fitted:view.ids);
  }
  if(reset){
   this.cameraId=view.cameraId;
   this.fit(view.fitting,true);
  }
  if(different||old?.selected!==view.selected||old?.preset!==view.preset)this.makeLabels();
  this.styleMeshes();this.schedule();
  if(!different&&!reset)return;
  this.ensureFiles();
 }
 retry(){
  if(this.disposed)return;
  this.hooks.fail("");
  if(this.drawingFailed){
    try{this.install(accelerated()??new SoftwareRenderer())}
    catch{this.hooks.fail("浏览器暂时无法绘制模型，请重新载入。");return}
  }
  this.ensureFiles();this.schedule();
 }
 private ensureFiles(){
  const preferLight=this.overview&&this.view?.preset==="overview"&&!!this.catalog.packages.overview;
  const needed=new Set(this.view?.fitting);
  const files=preferLight?(this.coarse.size?[]:["overview"]):
    [...new Set([...this.active].filter(id=>!this.loaded.has(id)||(this.loaded.get(id)===this.coarse.get(id)&&needed.has(id))).map(id=>this.catalog.byId.get(id)!.file))];
  if(!this.drawingFailed)this.hooks.fail("");
  this.requests.replace(files);
 }
 private heartSurface(wall:Mesh,realistic:boolean){
   let pair=this.hearts.get(wall);
   if(!pair&&(realistic||!this.compact)){
    const ids=["coronary-l","coronary-r","marginal-vein","coronary-sinus"];
    const vessels=ids.map(id=>this.loaded.get(id)).filter((mesh):mesh is Mesh=>!!mesh);
    if(vessels.length!==ids.length)return;
    if(wall!==this.coarse.get("heart")&&vessels.some(m=>m===this.coarse.get(m.userData.partId)))return;
    const fine=wall.geometry.clone();
    const shapes=vessels.map(m=>m.geometry);
    sculptEpicardium(fine,shapes);
    pair={base:wall.geometry,fine,vessels:shapes};
    this.hearts.set(wall,pair);
   }
   if(pair)wall.geometry=realistic?pair.fine:pair.base;
 }
 private styleMeshes(){
  if(!this.view)return;const v=this.view;
  const realistic=this.scene.userData.look.realistic;
  this.aorta.restore();
  this.closeups.restore();
  const requests:SurfaceRequest[]=[];
  for(const [id,m] of this.loaded){
   m.visible=this.active.has(id);if(!m.visible)continue;
   if(id==="heart")this.heartSurface(m,realistic);
   if(!this.compact&&!v.clip){
     const heart=this.hearts.get(m);
     requests.push({mesh:m,part:this.catalog.byId.get(id)!,source:heart?.fine??m.geometry,vessels:heart?.vessels});
   }
   const selected=v.selected===id&&v.preset!=="overview"&&this.active.size>1,material=m.material;
   const opacity=v.opacity[id]??1;
   if((material.clippingPlanes!==null)!==!!v.clip||material.transparent!==(opacity<1))material.needsUpdate=true;
   material.clippingPlanes=v.clip?this.planeSet:null;
   material.transparent=opacity<1;material.depthWrite=opacity===1;material.opacity=opacity;
   material.side=opacity<1?T.FrontSide:T.DoubleSide;
   const data=material.userData;
   data.surface.w=selected?1:0;data.selected=selected;
   data.ocular.w=realistic&&data.tissue==="iris"?opticalRole(this.catalog.byId.get(id)!,v):0;
   material.roughness=realistic?data.finish.roughness:.64;
   material.color.copy(realistic?data.pigment:data.base);
   if(selected&&!realistic)material.color.lerp(new T.Color(0x47d9c6),.27);
   material.emissive.setHex(selected&&!realistic?0x123f3a:0x000000);
   m.renderOrder=opacity<1?1:0;
  }
  if(!this.compact){
    const detailed=this.closeups.update(requests,{selected:v.selected,show:realistic,
      software:this.renderer instanceof SoftwareRenderer,overview:v.preset==="overview"});
    const info=this.renderer.domElement.dataset;
    info.refined=String(detailed.count);info.refinedFaces=String(detailed.triangles);
    info.refining=String(detailed.pending);
    if(realistic&&!v.clip)this.aorta.apply(this.loaded.get("ascending-aorta"),this.loaded.get("aortic-arch"));
  }
 }
 private box(ids:string[]){
  const box=new T.Box3();
  for(const id of ids){
    const p=this.catalog.byId.get(id);if(!p)continue;
    const c=vector(p.center),s=vector(p.size).multiplyScalar(.5);
    box.expandByPoint(c.clone().sub(s));box.expandByPoint(c.add(s));
  }
  if(box.isEmpty())box.setFromCenterAndSize(new T.Vector3(),new T.Vector3(100,100,100));
  return box;
 }
 private fit(ids:string[],reset:boolean){
  this.spatial.clearWheel();
  // A guided path through a finger still needs space for the other
  // fingertips after the hand rig tilts the whole skeleton.
  const hand=this.view?.hand&&ids.length>1;
  const bounds=this.box(hand?this.view!.ids:ids),center=bounds.getCenter(new T.Vector3());
  this.model.position.copy(center).negate();
  const sz=bounds.getSize(this.fitSize);
  const overview=this.view?.preset==="overview"&&ids.length>40;
  this.overview=overview;
  if(overview){this.model.position.set(0,-1240,-96);sz.set(520,826,290)}
  if(hand){sz.y*=1.12;sz.x*=1.12}
  this.camera.zoom=1;
  this.rig.identity();
  if(this.view?.hand)this.rig.setFromEuler(new T.Euler(-.28,0,Math.PI+(this.view.preset==="hand-left"?.13:-.13),"XYZ"));
  this.controls.target.set(0,0,0);
  if(reset)this.camera.position.copy(vector(overview?[.12,.035,1]:this.view?.species==="human"?[.12,.08,1]:[0,0,1])).normalize().multiplyScalar(3000);
  this.projection();this.controls.update();this.schedule();
 }
 /** Save the actual orbit and zoom, including a double-click surface anchor.
  * No device samples or scene data leave the running tab. */
 bookmark(){
  return {position:this.camera.position.clone(),target:this.controls.target.clone(),
    zoom:this.camera.zoom,focus:this.focusPoint&&{part:this.focusPoint.part,point:this.focusPoint.point.clone()}};
 }
 restoreBookmark(saved:ReturnType<AtlasScene["bookmark"]>){
  this.spatial.clearWheel();
  this.controls.target.copy(saved.target);
  this.camera.position.copy(saved.position);
  this.camera.zoom=saved.zoom;
  this.focusPoint=saved.focus;
  this.projection();this.controls.update();this.schedule();
 }
 face(key:string){
  if(!views[key])return;
  this.spatial.clearWheel();
  this.camera.position.copy(vector(views[key])).normalize().multiplyScalar(3000).add(this.controls.target);
  this.controls.update();this.schedule();
 }
 zoom(factor:number){
  const pick=this.focusPoint,mesh=pick&&this.loaded.get(pick.part);
  const anchor=pick&&mesh?.visible?pick.point.clone().applyMatrix4(mesh.matrixWorld):undefined;
  this.spatial.clearWheel();
  this.spatial.zoom(this.controls.target,factor,this.controls.minZoom,this.controls.maxZoom,anchor);
  this.controls.update();this.schedule();
 }
 orient(input:T.Quaternion){
  if(!input.toArray().every(Number.isFinite)||input.lengthSq()<.001)return;
  // A stream of identical poses need not keep the GPU busy. Comparisons use
  // the last rendered target so small real turns accumulate normally.
  if(Math.abs(this.live.dot(input))/Math.sqrt(input.lengthSq())>1-1e-8)return;
  this.live.copy(input).normalize();this.schedule();
 }
 clearOrientation(){this.live.identity();this.schedule();}
 setFingers(target:FingerValues,smooth=false){
  this.bend=smooth?{from:this.fingerPose.slice(),target,start:performance.now()}:undefined;
  if(!smooth){this.fingerPose=[...target];this.applyFingers()}
  this.schedule();
 }
 private applyFingers(){
  const preset=this.view?.preset;
  // Clear matrices when leaving either hand or switching systems. The
  // rest of the atlas always uses the unmodified reference coordinates.
  for(const id of this.flexMatrices.keys()){
   const m=this.loaded.get(id);if(m){m.matrix.identity();m.matrixWorldNeedsUpdate=true}
  }
  this.flexMatrices.clear();
  if(preset!=="hand"&&preset!=="hand-left")return;
  this.flexMatrices=articulateHand(preset==="hand-left"?"left":"right",this.fingerPose);
  for(const [id,matrix] of this.flexMatrices){
   const m=this.loaded.get(id);if(!m)continue;
   m.matrixAutoUpdate=false;m.matrix.copy(matrix);m.matrixWorldNeedsUpdate=true;
  }
 }
 rotate(y:number,x:number){
  const p=this.camera.position.clone().sub(this.controls.target);
  const s=new T.Spherical().setFromVector3(p);
  s.theta+=y;s.phi+=x;s.makeSafe();
  this.camera.position.setFromSpherical(s).add(this.controls.target);this.controls.update();this.schedule();
 }
 setPan(value:boolean){
  this.panning=value;
  this.controls.mouseButtons.LEFT=value?T.MOUSE.PAN:T.MOUSE.ROTATE;
  this.controls.touches.ONE=value?T.TOUCH.PAN:T.TOUCH.ROTATE;
  this.renderer.domElement.style.cursor=value?"move":"grab";
 }
 labelsVisible(value:boolean){this.showTags=value;this.overlay.hidden=!value||this.awaitingPreview||this.drawingFailed;this.schedule()}
 private makeLabels(){
  this.labels=[];this.overlay.replaceChildren(this.svg);this.svg.replaceChildren();
  if(!this.view)return;
  const {preset,ids,selected}=this.view;
  const important=[selected,...(this.view.fitting.length<=8?this.view.fitting:[]),...(hints[preset]??[])];
  const preferred=ids.map(id=>this.catalog.byId.get(id)!).sort((a,b)=>Math.max(...b.size)-Math.max(...a.size)).slice(0,14).map(p=>p.id);
  for(const id of new Set([...important,...preferred])){
    if(!this.active.has(id))continue;
    if(this.labels.length>=14)break;
    const part=this.catalog.byId.get(id)!;
    const button=document.createElement("button");
    button.type="button";button.textContent=labelFor(part);button.title=part.name;
    button.className="at-label"+(selected===id?" picked":"");
    button.addEventListener("click",()=>this.hooks.select(id));
    const path=document.createElementNS(ns,"path"),dot=document.createElementNS(ns,"circle");
    dot.setAttribute("r",selected===id?"4.2":"3");
    if(selected===id){path.classList.add("picked");dot.classList.add("picked")}
    this.svg.append(path,dot);this.overlay.append(button);this.labels.push({button,path,dot,part});
  }
 }
 private drawLabels(){
   const w=this.width,h=this.height;
   if(!this.showTags||!this.view||!w||!h)return;
   const rows:number[][]=[[],[]],dots:T.Vector2[]=[];
   const max=this.compact?(h<220?1:this.active.size===4?4:3):w<560?4:w<800?7:9;
   for(const {part:p,button,path,dot} of this.labels){
    const point=vector(p.point).applyMatrix4(this.loaded.get(p.id)?.matrixWorld??this.model.matrixWorld);
    const clipped=this.view.clip&&this.clipPlane.distanceToPoint(point)<0;
    const v=point.project(this.spatial.current);
    const x=round((v.x+1)*w/2),y=round((1-v.y)*h/2);
    const side=x<w*.5?0:1,target=rows[side];
    const inset=Math.min(w*.255,Math.max(w<550?77:109,w*.14,button.textContent!.length*(w<800?11:12)+31));
    const lineEnd=round(side?w-inset:inset);
    const pt=new T.Vector2(x,y);
    let show=!clipped&&this.loaded.has(p.id)&&dots.length<max&&Math.abs(v.x)<.95&&y>25&&y<h-47;
    if(dots.some(d=>d.distanceTo(pt)<25))show=false;
    let yy=T.MathUtils.clamp(y+(side?-13:13),this.compact?23:64,h-(this.compact?25:88));
    for(let j=0;j<5;j++){
      if(!target.some(k=>Math.abs(k-yy)<39))break;
      yy=round(y+(j%2===0?1:-1)*(1+Math.floor(j/2))*39);
    }
    if(yy<(this.compact?17:51)||yy>h-(this.compact?19:75)||target.some(k=>Math.abs(k-yy)<38)||Math.abs(lineEnd-x)<15||(!side&&lineEnd>x)||(side&&lineEnd<x))show=false;
    button.hidden=!show;path.style.display=dot.style.display=show?"":"none";
    if(!show)continue;
    dots.push(pt);target.push(yy);
    const elbow=x+Math.sign(lineEnd-x)*Math.min(Math.abs(x-lineEnd)*.66,Math.abs(yy-y)+10);
    button.style.transform="translate("+lineEnd+"px,"+yy+"px) translate("+(side?"5px":"calc(-100% - 5px)")+",-50%)";
    path.setAttribute("d","M"+x+" "+y+" L"+elbow+" "+yy+" H"+lineEnd);
    dot.setAttribute("cx",String(x));dot.setAttribute("cy",String(y));
   }
 }
 private centerStructure=()=>{
   if(this.disposed||this.drawingFailed||this.view?.clip)return;
   this.ray.setFromCamera(this.pointer.set(0,0),this.spatial.current);
   return this.find(this.ray)?.object.userData.partId as string|undefined;
 };
 // New model data is not a change of pose. Let an outstanding motion
 // or settle frame pick up the geometry. At rest, discard any unfinished
 // accumulation of the old mesh and group nearby replies into one redraw.
 private surfacesReady(){
  if(this.disposed)return;
  this.styleMeshes();
  if(this.renderer instanceof SoftwareRenderer||!this.scene.userData.look.realistic){
   this.schedule();
   return;
  }
  if(this.frame||this.refinement!==undefined)return;
  this.studio.cancelSamples();
  const info=this.renderer.domElement.dataset;
  info.quality="preparing";
  if(Number(info.refining)>0)this.settleAfter(64);
  else this.enqueue(false);
 }
 private settleAfter(delay:number){
  this.refinement=setTimeout(()=>{
   this.refinement=undefined;
   if(!this.disposed)this.enqueue(false);
  },delay);
 }
 private schedule=()=>this.enqueue(true);
 private enqueue(moving:boolean){
  this.studio.cancelSamples();
  if(this.disposed)return;
  // A gesture arriving between a worker reply and the next animation
  // frame wins, regardless of the order the two callbacks ran in.
  this.motionRequested||=moving;
  if(this.frame)return;
  this.frame=requestAnimationFrame(()=>{
   const motion=this.motionRequested;
   this.motionRequested=false;
   this.frame=0;if(this.disposed||!this.width||!this.height)return;
   if(this.bend){
    const {from,target,start}=this.bend;
    const t=T.MathUtils.clamp((performance.now()-start)/330,0,1);
    this.fingerPose=from.map((v,i)=>T.MathUtils.lerp(v,target[i],t*t*(3-2*t)));
    this.applyFingers();
    if(t<1)this.schedule();else this.bend=undefined;
   }
   this.pivot.quaternion.copy(this.camera.quaternion).multiply(this.live).multiply(this.camera.quaternion.clone().invert()).multiply(this.rig);
   this.model.updateWorldMatrix(true,false);
   if(this.view?.clip){
    const {axis,value,reverse}=this.view.clip;
    const at=T.MathUtils.lerp(this.bounds.min[axis],this.bounds.max[axis],value);
    const sign=reverse?1:-1;const normal=new T.Vector3();normal[axis]=sign;
    this.clipPlane.set(normal,-sign*at).applyMatrix4(this.model.matrixWorld);
   }
   clearTimeout(this.refinement);this.refinement=undefined;
   const refine=motion&&this.renderer instanceof T.WebGLRenderer&&this.scene.userData.look.realistic&&this.loaded.size>0;
   this.draw(!refine);
   if(!this.compact&&this.view)this.closeups.inspect(this.camera,this.model,this.view.ids,
     this.view.clip?0:this.loaded.size,this.centerStructure);
   if(refine)this.settleAfter(118);
   const d=this.camera.position.clone().sub(this.controls.target).normalize();
   const facing=Math.abs(d.y)>.9?(d.y>0?"top":"bottom"):Math.abs(d.x)>.9?(d.x>0?"left":"right"):d.z>.92?"front":d.z<-.92?"back":"oblique";
   if(facing!==this.lastFacing){this.lastFacing=facing;this.hooks.camera(facing)}
   if(this.renderer instanceof T.WebGLRenderer)this.drawLabels();
  });
 }
 dispose(){
  if(this.disposed)return;
  this.disposed=true;this.requests.clear();this.abort.abort();
  this.unwatch();this.resize.disconnect();cancelAnimationFrame(this.frame);
  this.detach();
  this.closeups.dispose();this.hearts.clear();this.loaded.clear();this.coarse.clear();this.overlay.replaceChildren();
 }
}
