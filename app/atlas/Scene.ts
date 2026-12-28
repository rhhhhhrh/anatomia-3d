import * as T from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {assetRoot,labelFor,type Catalog,type SceneView,type Part} from "./catalog";
import {fishHints} from "./fish";
import {frogHints} from "./frog";
import {birdHints} from "./bird";
import {locustHints} from "./locust";
import {wormHints} from "./worm";
import {ratHints} from "./rat";
import {modelBuffers} from "./bundles";
import {articulateHand,handPoses,type FingerValues} from "./articulation";

type Mesh=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
type Hooks={
 loading:(pending:number,total:number)=>void;
 select:(id:string)=>void;
 fail:(message:string)=>void;
 camera:(view:string)=>void;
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
 private renderer:T.WebGLRenderer;
 private pivot=new T.Group();
 private model=new T.Group();
 private controls:OrbitControls;
 private loaded=new Map<string,Mesh>();
 private coarse=new Map<string,Mesh>();
 private requests=new Map<string,Promise<void>>();
 private abort=new AbortController();
 private loader=new GLTFLoader();
 private resize:ResizeObserver;
 private frame=0;private disposed=false;private cameraId=-1;private generation=0;
 private width=0;private height=0;private range=1000;private bounds=new T.Box3();private fitSize=new T.Vector3(400,800,400);private overview=false;
 private active=new Set<string>();private view?:SceneView;
 private clipPlane=new T.Plane();private planeSet=[this.clipPlane];private labels:Tag[]=[];
 private svg=document.createElementNS(ns,"svg");
 private down?:{x:number;y:number};private showTags=true;
 private ray=new T.Raycaster();private pointer=new T.Vector2();
 private rig=new T.Quaternion();private live=new T.Quaternion();private lastFacing="";
 private fingerPose:number[]=[...handPoses.open];
 private bend?:{from:number[];target:FingerValues;start:number};
 private flexMatrices=new Map<string,T.Matrix4>();
 
 constructor(private host:HTMLElement,private overlay:HTMLElement,private catalog:Catalog,private hooks:Hooks,private compact=false){
  this.renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:"high-performance"});
  this.renderer.setClearColor(0x000000,0);
  this.renderer.outputColorSpace=T.SRGBColorSpace;
  this.renderer.localClippingEnabled=true;
  this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));
  const canvas=this.renderer.domElement;
  canvas.setAttribute("aria-label","三维解剖模型，拖动旋转，滚轮缩放，点击选择结构");
  canvas.tabIndex=0;
  this.host.append(canvas);this.overlay.append(this.svg);
  this.camera.position.set(0,0,3000);
  this.camera.lookAt(0,0,0);
  this.controls=new OrbitControls(this.camera,canvas);
  this.controls.minZoom=.14;this.controls.maxZoom=80;this.controls.rotateSpeed=.72;
  this.controls.panSpeed=1.0;this.controls.zoomSpeed=.92;
  this.controls.screenSpacePanning=true;
  this.controls.addEventListener("change",this.schedule);
  this.scene.add(this.pivot,this.camera);this.pivot.add(this.model);
  // A camera-mounted studio light rig keeps fine landmarks legible at any view.
  const hemi=new T.HemisphereLight(0xf7fcff,0x8094ad,1.36);
  this.scene.add(hemi);
  for(const [pos,color,power] of [
    [[-3,4,4],0xfff2dc,2.16],[[3,1,2],0xc5e5ff,1.16],
    [[1.2,2,-3],0xe0f4ff,2.5],[[-2,-2,-2],0x9ec5ee,.8]
  ] as const){
    const lamp=new T.DirectionalLight(color,power);
    lamp.position.set(pos[0],pos[1],pos[2]);lamp.target.position.set(0,0,0);
    this.camera.add(lamp,lamp.target);
  }
  canvas.addEventListener("pointerdown",this.begin);
  canvas.addEventListener("pointerup",this.pick);
  canvas.addEventListener("pointercancel",this.cancel);
  canvas.addEventListener("webglcontextlost",this.lost);
  canvas.addEventListener("webglcontextrestored",this.restored);
  this.resize=new ResizeObserver(this.measure);
  this.resize.observe(this.host);this.measure();
 }
 private lost=(e:Event)=>{e.preventDefault();this.hooks.fail("三维绘图暂时中断，请重试或重新加载页面。")};
 private restored=()=>{this.hooks.fail("");this.schedule()};
 private begin=(e:PointerEvent)=>{this.down=e.button===0&&e.isPrimary?{x:e.clientX,y:e.clientY}:undefined};
 private cancel=()=>{this.down=undefined};
 private pick=(e:PointerEvent)=>{
  const down=this.down;this.down=undefined;
  if(!down||!this.view||!e.isPrimary||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;
  const rect=this.renderer.domElement.getBoundingClientRect();
  this.pointer.set((e.clientX-rect.x)*2/rect.width-1,1-(e.clientY-rect.y)*2/rect.height);
  this.ray.setFromCamera(this.pointer,this.camera);
  const objects=[...this.loaded.values()].filter(m=>m.visible&&m.material.opacity>.12);
  const hits=this.ray.intersectObjects(objects,false).filter(h=>!this.view?.clip||this.clipPlane.distanceToPoint(h.point)>=0);
  const best=hits.find(h=>(h.object as Mesh).material.opacity>.52)??hits[0];
  if(best)this.hooks.select(best.object.userData.partId);
 };
 private measure=()=>{
  const w=this.host.clientWidth,h=this.host.clientHeight;
  if(w<1||h<1||this.disposed)return;
  this.width=w;this.height=h;
  this.renderer.setSize(w,h,false);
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
 private load(file:string){
  const existing=this.requests.get(file);if(existing)return existing;
  const descriptor=this.catalog.packages[file];
  const url=assetRoot+"/models/"+file+".glb?v="+descriptor.hash;
  const request=(async()=>{
    const data=await modelBuffers.read(url,descriptor,this.abort.signal);
    if(this.disposed)return;
    const gltf=await this.loader.parseAsync(data,"");
    const pending:Mesh[]=[];
    gltf.scene.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      const mesh=obj as Mesh,id=mesh.userData.partId;
      const part=this.catalog.byId.get(id);
      if(this.disposed||!part){mesh.geometry.dispose();mesh.material.dispose();return;}
      mesh.geometry.computeBoundingSphere();mesh.geometry.computeBoundingBox();
      mesh.visible=false;mesh.material.roughness=part.system==="bone"?.74:.56;
      mesh.material.metalness=0;mesh.material.side=T.DoubleSide;
      mesh.material.userData.base=mesh.material.color.clone();
      pending.push(mesh);
    });
    if(this.disposed)return;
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
    this.applyFingers();this.styleMeshes();this.schedule();
  })().catch(e=>{if(!this.disposed)modelBuffers.drop(url);this.requests.delete(file);throw e});
  this.requests.set(file,request);return request;
 }
 apply(view:SceneView){
  if(this.disposed)return;
  const reset=view.cameraId!==this.cameraId;
  const old=this.view;this.view=view;
  if(old?.preset!==view.preset)this.applyFingers();
  const different=old?.ids!==view.ids;
  if(different){
    this.active=new Set(view.ids);
    this.bounds=this.box(view.ids);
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
 retry(){this.hooks.fail("");this.ensureFiles()}
 private ensureFiles(){
  const generation=++this.generation;
  const preferLight=this.overview&&this.view?.preset==="overview"&&!!this.catalog.packages.overview;
  const needed=new Set(this.view?.fitting);
  const files=preferLight?(this.requests.has("overview")&&this.coarse.size?[]:["overview"]):
    [...new Set([...this.active].filter(id=>!this.loaded.has(id)||(this.loaded.get(id)===this.coarse.get(id)&&needed.has(id))).map(id=>this.catalog.byId.get(id)!.file))];
  this.hooks.fail("");let left=files.length;
  this.hooks.loading(left,files.length);
  const worker=async()=>{
   while(files.length&&!this.disposed&&generation===this.generation){
    const file=files.shift()!;
    try{await this.load(file)}
    catch{if(!this.disposed&&generation===this.generation)this.hooks.fail("有模型未能载入。可以重试，已载入的部位仍可使用。")}
    if(this.disposed||generation!==this.generation)return;
    this.hooks.loading(--left,total);
   }
  };
  const total=left;
  // Use at most three concurrent parses, even on slow teaching laptops.
  for(let i=0;i<Math.min(3,total);i++)void worker();
 }
 private styleMeshes(){
  if(!this.view)return;const v=this.view;
  for(const [id,m] of this.loaded){
   m.visible=this.active.has(id);if(!m.visible)continue;
   const selected=v.selected===id,material=m.material;
   const opacity=v.opacity[id]??1;
   if((material.clippingPlanes!==null)!==!!v.clip||material.transparent!==(opacity<1))material.needsUpdate=true;
   material.clippingPlanes=v.clip?this.planeSet:null;
   material.transparent=opacity<1;material.depthWrite=opacity===1;material.opacity=opacity;
   material.side=opacity<1?T.FrontSide:T.DoubleSide;
   material.color.copy(material.userData.base);
   if(selected&&v.preset!=="overview"&&this.active.size>1)material.color.lerp(new T.Color(0x47d9c6),.27);
   material.emissive.setHex(selected&&v.preset!=="overview"&&this.active.size>1?0x123f3a:0x000000);
   m.renderOrder=opacity<1?1:0;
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
  const bounds=this.box(ids),center=bounds.getCenter(new T.Vector3());
  this.model.position.copy(center).negate();
  const sz=bounds.getSize(this.fitSize);
  const overview=this.view?.preset==="overview"&&ids.length>40;
  this.overview=overview;
  if(overview){this.model.position.set(0,-1240,-96);sz.set(520,826,290)}
  if(this.view?.hand&&ids.length>8){sz.y*=1.12;sz.x*=1.12}
  this.camera.zoom=1;
  this.rig.identity();
  if(this.view?.hand)this.rig.setFromEuler(new T.Euler(-.28,0,Math.PI+(this.view.preset==="hand-left"?.13:-.13),"XYZ"));
  this.controls.target.set(0,0,0);
  if(reset)this.camera.position.copy(vector(overview?[.12,.035,1]:this.view?.species==="human"?[.12,.08,1]:[0,0,1])).normalize().multiplyScalar(3000);
  this.projection();this.controls.update();this.schedule();
 }
 face(key:string){
  if(!views[key])return;
  this.camera.position.copy(vector(views[key])).normalize().multiplyScalar(3000).add(this.controls.target);
  this.controls.update();this.schedule();
 }
 zoom(factor:number){
  this.camera.zoom=T.MathUtils.clamp(this.camera.zoom*factor,this.controls.minZoom,this.controls.maxZoom);
  this.camera.updateProjectionMatrix();this.schedule();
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
  
  this.controls.mouseButtons.LEFT=value?T.MOUSE.PAN:T.MOUSE.ROTATE;
  this.controls.touches.ONE=value?T.TOUCH.PAN:T.TOUCH.ROTATE;
  this.renderer.domElement.style.cursor=value?"move":"grab";
 }
 labelsVisible(value:boolean){this.showTags=value;this.overlay.hidden=!value;this.schedule()}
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
    const v=point.project(this.camera);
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
 private schedule=()=>{
  if(this.disposed||this.frame)return;
  this.frame=requestAnimationFrame(()=>{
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
   this.renderer.render(this.scene,this.camera);
   const d=this.camera.position.clone().sub(this.controls.target).normalize();
   const facing=Math.abs(d.y)>.9?(d.y>0?"top":"bottom"):Math.abs(d.x)>.9?(d.x>0?"left":"right"):d.z>.92?"front":d.z<-.92?"back":"oblique";
   if(facing!==this.lastFacing){this.lastFacing=facing;this.hooks.camera(facing)}
   this.drawLabels();
  });
 };
 dispose(){
  if(this.disposed)return;
  this.disposed=true;this.generation++;this.abort.abort();
  this.resize.disconnect();cancelAnimationFrame(this.frame);
  this.controls.removeEventListener("change",this.schedule);this.controls.dispose();
  for(const m of new Set([...this.loaded.values(),...this.coarse.values()])){m.geometry.dispose();m.material.dispose()}
  this.loaded.clear();this.coarse.clear();this.requests.clear();this.overlay.replaceChildren();
  const canvas=this.renderer.domElement;
  canvas.removeEventListener("pointerdown",this.begin);canvas.removeEventListener("pointerup",this.pick);
  canvas.removeEventListener("pointercancel",this.cancel);canvas.removeEventListener("webglcontextlost",this.lost);canvas.removeEventListener("webglcontextrestored",this.restored);
  this.renderer.dispose();this.renderer.forceContextLoss();canvas.remove();
 }
}
