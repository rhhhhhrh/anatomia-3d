import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {assetRoot,type Catalog,type Part,type Vec3} from "./catalog";
import {modelBuffers} from "./bundles";
import {components,heartCavities,heartVessels,vesselBackTint,renalTract,airway,branchSource,type CutLine,type Viewing} from "./dissection";
import {localSpecimen} from "./localSpecimen";
import {sculptEpicardium} from "./epicardium";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import type {CutRequest,CutResponse,SectionResult} from "./sectionJob";
import type {ShellRequest,ShellResponse} from "./specimenShell";
import {reflectPoint,reflectedSurface} from "./opposingFace";
import {identifyRegion,type Regions} from "./sectionRegions";
import {sectionPlane,openPiece,newFrame,otherSide,type OpenFrame} from "./sectionPose";
import {pairTransmission,type Studio} from "./studio";

type Piece=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;

function generate(request:CutRequest,signal:AbortSignal):Promise<CutResponse>;
function generate(request:ShellRequest,signal:AbortSignal):Promise<ShellResponse>;
async function generate(request:CutRequest|ShellRequest,signal:AbortSignal):Promise<CutResponse|ShellResponse>{
 signal.throwIfAborted();
 // Serialize only fresh copies. If the worker cannot initialize, rebuild
 // the request from the still-mounted atlas and run locally on retry.
 return new Promise((resolve,reject)=>{
   let worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined;
   const end=()=>{
     clearTimeout(timer);worker?.terminate();signal.removeEventListener("abort",cancel);
   };
   const cancel=()=>{end();reject(signal.reason)};
   const error=()=>{end();reject(Error("section job unavailable"))};
   try{
     worker=new Worker(new URL("./sectionWorker.ts",import.meta.url),{type:"module"});
     worker.onmessage=({data}:MessageEvent<CutResponse|ShellResponse>)=>{
       if("prepare" in request&&!("display" in data)){error();return}
       end();resolve(data);
     };
     worker.onerror=e=>{e.preventDefault();error()};worker.onmessageerror=error;
     signal.addEventListener("abort",cancel,{once:true});
     timer=setTimeout(error,20000);
     const transfer=Object.values(request.surfaces).flatMap(buffers);
     if("display" in request&&request.display)for(const packet of Object.values(request.display))transfer.push(...buffers(packet));
     worker.postMessage(request,transfer);
   }catch{error()}
 });
}

export class SectionModel{
 readonly root=new T.Group();
 readonly whole=new T.Group();
 readonly split=new T.Group();
 readonly positive=new T.Group();
 readonly negative=new T.Group();
 readonly center=new T.Vector3();
 readonly guide=new T.Vector4();
 private originals=new Map<string,Piece>();
 private transmission:ReturnType<typeof pairTransmission>[]=[];
 private raw=new Map<string,T.BufferGeometry>();
 private plane?:T.Plane;
 reliefTriangles=0;
 refined=false;
 mouths:NonNullable<SectionResult["mouths"]>=[];
 private regional?:Part;
 private atlas=new GLTFLoader();
 private map?:T.DataTexture;
 private regions?:Regions;
 frame?:OpenFrame;
 private cut?:CutLine;
 private realistic=true;
 constructor(readonly part:Part,private db:Catalog,private studio:Studio){
   this.root.add(this.whole,this.split);
   this.split.add(this.positive,this.negative);this.split.visible=false;
 }
 get geometry(){return this.raw.get(this.part.id)!}
 get displayed(){return this.originals.get(this.part.id)!.geometry}
 describe(pick?:{object:T.Object3D;point:T.Vector3}){
   if(!pick)return "";
   return pick.object.userData.cutFace?identifyRegion(this.regions,pick.point):pick.object.userData.label;
 }
 counterpart(point:T.Vector3){
   return this.plane?reflectPoint(point,this.plane):point.clone();
 }
 private shells(compact:boolean):ShellRequest{
   const surfaces:ShellRequest["surfaces"]={},parts:ShellRequest["parts"]={};
   for(const [id,g] of this.raw){
     if(id===branchSource(this.part.id))continue;
     parts[id]=this.regional?.id===id?this.regional:this.db.byId.get(id)!;
     surfaces[id]=packMesh(g);
   }
   return {prepare:true,parts,surfaces,compact};
 }
 private surface(g:T.BufferGeometry,id:string,guide=false,map?:T.DataTexture,lip=false){
   const p=this.regional?.id===id?this.regional:this.db.byId.get(id)!;
   const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:!!g.getAttribute("color")});
   const lining=heartCavities.includes(id)||id===branchSource(this.part.id);
   const vesselBack=!guide&&!lip&&heartVessels.includes(id)?vesselBackTint:undefined;
   this.studio.assign(material,p,g,{guide:guide?this.guide:undefined,map,lining,vesselBack});
   material.userData.diagram=new T.Color(p.color);
   material.userData.lining=lining;
   material.userData.section=!!map;
   if(material.userData.lining){
     material.userData.pigment.setHex(id===airway?0xe8b79c:id===renalTract?0xe4ac82:id==="ventricle-l"?0x933c32:0x8c3834);
   }
   const piece=new T.Mesh(g,material);
   piece.userData.id=id;piece.userData.cutFace=!!map;piece.userData.label=map?"切面对应点":id===airway?"支气管内壁":id===renalTract?"肾内分支壁":p.name;
   piece.name=id+(map?"-section":"");
   g.computeBoundingBox();g.computeBoundingSphere();
   this.style(piece);return piece;
 }
 private style(piece:Piece){
   const m=piece.material,d=m.userData;
   m.roughness=d.section?(d.tissue==="bone"?.63:.445):d.lining?.395:d.finish.roughness;
   m.color.copy(this.realistic?d.pigment:d.diagram);
 }
 applyStyle(realistic:boolean){
   this.realistic=realistic;
   this.root.traverse(o=>{if(o instanceof T.Mesh)this.style(o as Piece)});
 }
 async load(signal:AbortSignal,compact=false){
   const ids=components(this.part.id);
   const files=new Set(ids.map(id=>this.db.byId.get(id)!.file));
   for(const file of files){
     const descriptor=this.db.packages[file];
     const url=assetRoot+"/models/"+file+".glb?v="+descriptor.hash;
     const data=await modelBuffers.read(url,descriptor,signal);
     signal.throwIfAborted();
     const gltf=await this.atlas.parseAsync(data,"").catch(e=>{modelBuffers.drop(url);throw e});
     gltf.scene.traverse(obj=>{
       if(!(obj instanceof T.Mesh))return;
       const id=obj.userData.partId;
       if(!signal.aborted&&ids.includes(id)&&!this.raw.has(id)){
         const geometry=localSpecimen(id,obj.geometry);
         if(geometry!==obj.geometry)obj.geometry.dispose();
         if(!geometry)throw Error("Unverified local specimen");
         if(geometry!==obj.geometry){
           // Use this piece's own centre while preserving the original part
           // size and long-axis convention for its surface and cut fibres.
           const center=geometry.boundingBox!.getCenter(new T.Vector3()).toArray() as Vec3;
           this.regional={...this.part,center};
         }
         this.raw.set(id,geometry);
         // A longer branch mesh can extend into neighbouring lobes or
         // out of the organ. Its full length must not affect the camera.
         if(id!==branchSource(this.part.id)){
           const piece=this.surface(geometry,id,true);
           this.originals.set(id,piece);this.whole.add(piece);
           if(heartCavities.includes(id))piece.visible=false;
         }
       }else obj.geometry.dispose();
       if(Array.isArray(obj.material))obj.material.forEach(m=>m.dispose());else obj.material.dispose();
     });
     signal.throwIfAborted();
   }
   if(ids.some(id=>!this.raw.has(id)))throw Error("missing specimen");
   if(this.part.id==="heart")sculptEpicardium(this.geometry,heartVessels.map(id=>this.originals.get(id)!.geometry));
   let reply:ShellResponse;
   try{reply=await generate(this.shells(compact),signal)}
   catch{
     signal.throwIfAborted();
     const {prepareShells}=await import("./specimenShell");
     signal.throwIfAborted();
     reply=prepareShells(this.shells(compact));
   }
   signal.throwIfAborted();
   for(const [id,packet] of Object.entries(reply.display)){
     const g=unpackMesh(packet);
     g.computeBoundingBox();g.computeBoundingSphere();
     this.originals.get(id)!.geometry=g;
   }
   this.geometry.boundingBox!.getCenter(this.center);
   this.whole.position.copy(this.center).negate();
 }
 guideAt(cut:CutLine){
   const plane=sectionPlane(this.geometry,cut);
   this.cut=cut;
   this.guide.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
 }
 private request(plane:T.Plane,resolution:number):CutRequest{
   const surfaces:Record<string,MeshPacket>={};
   const display:Record<string,MeshPacket>={};
   for(const [id,g] of this.raw){
     surfaces[id]=packMesh(g);
     const piece=this.originals.get(id);
     if(piece&&g!==piece.geometry)display[id]=packMesh(piece.geometry);
   }
   return {surfaces,display,part:this.regional??this.part,normal:plane.normal.toArray() as Vec3,constant:plane.constant,resolution};
 }
 async slice(signal:AbortSignal,eye:T.Quaternion,vertical:boolean,resolution:number){
   const plane=sectionPlane(this.geometry,this.cut!);
   let reply:CutResponse;
   try{reply=await generate(this.request(plane,resolution),signal)}
   catch{
     signal.throwIfAborted();
     const {cutSpecimen}=await import("./sectionJob");
     signal.throwIfAborted();
     reply=cutSpecimen(this.request(plane,512));
   }
   signal.throwIfAborted();
   if(!reply.result){
     if(reply.issue==="boundary")return;
     throw Error("section generation failed");
   }
   const frame=newFrame(plane,this.center,eye,[...this.originals.values()].map(m=>m.geometry),vertical);
   this.plane=plane;
   this.assemble(reply.result,frame);
   return reply.result.relief?reply.result.finish.label:this.part.name+" · 平滑切面（示意）";
 }
 private assemble({layers,cap,finish,relief,refined,vesselEdges,mouths}:SectionResult,frame:OpenFrame){
   this.mouths=mouths??[];
   this.refined=refined;
   const map=new T.DataTexture(finish.pixels,finish.width,finish.height);
   this.regions=finish.regions;
   this.map=map;map.name="atlas:section";
   map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.generateMipmaps=true;
   map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
   map.anisotropy=4;map.needsUpdate=true;
   const insert=(group:T.Group,g:T.BufferGeometry,id:string,face=false,lip=false)=>{
     const piece=this.surface(g,id,false,face?map:undefined,lip);
     if(lip){
       piece.userData.lip=true;
       piece.userData.label+=" · 断口壁（模拟）";
       piece.name+="-lip";
     }
     piece.position.copy(frame.pivot).negate();
     group.add(piece);
     return piece.material;
   };
   for(const layer of layers){
     const a=layer.positive.index?.length?insert(this.positive,unpackMesh(layer.positive),layer.id):undefined;
     const b=layer.negative.index?.length?insert(this.negative,unpackMesh(layer.negative),layer.id):undefined;
     if(a&&b)this.transmission.push(pairTransmission(a,b));
   }
   for(const edge of vesselEdges??[]){
     insert(this.positive,unpackMesh(edge.positive),edge.id,false,true);
     insert(this.negative,unpackMesh(edge.negative),edge.id,false,true);
   }
   const first=unpackMesh(relief??cap);
   this.reliefTriangles=relief?first.index!.count/3:0;
   insert(this.positive,first,this.part.id,true);
   insert(this.negative,relief?reflectedSurface(first,this.plane!):otherSide(first),this.part.id,true);
   this.frame=frame;
   this.whole.visible=false;this.split.visible=true;
 }
 position(angle:number,which:Viewing,rotation:T.Quaternion){
   this.split.quaternion.copy(rotation);
   this.positive.visible=which!=="negative";this.negative.visible=which!=="positive";
   openPiece(this.positive,this.frame!,true,T.MathUtils.degToRad(angle));
   openPiece(this.negative,this.frame!,false,T.MathUtils.degToRad(angle));
   if(which!=="pair"){
     this.positive.position.setScalar(0);this.negative.position.setScalar(0);
   }
   for(const join of this.transmission)join(angle===0&&which==="pair");
   // At zero the coincident caps are inside the intact object. Skipping them
   // avoids two competing coplanar surfaces along its silhouette.
   this.split.traverse(obj=>{
     if(obj instanceof T.Mesh&&(obj.material.userData.section||obj.userData.lip))obj.visible=angle>0||which!=="pair";
   });
 }
 // Rejoin the very same clipped surfaces in their native frame. Never
 // fill the cut openings with a second artificial model for this view.
 showLining(only:boolean,angle:number,which:Viewing){
   this.position(only?0:angle,only?"pair":which,only?new T.Quaternion():this.frame!.rotation);
   this.split.traverse(m=>{
     if(m instanceof T.Mesh&&!m.material.userData.section){
       m.visible=only?!!m.material.userData.lining:!m.userData.lip||angle>0||which!=="pair";
     }
   });
 }
 // Only during the face-on wall study. Retain both the cut surface and
 // the original vessel in the scene, including all of their shared poses.
 isolateVessel(id?:string){
   this.split.traverse(m=>{
     if(m instanceof T.Mesh)m.visible=!id||m.userData.id===id;
   });
 }
 restore(){
   this.transmission.length=0;
   for(const group of [this.positive,this.negative]){
     for(const mesh of group.children as Piece[]){
       mesh.visible=false;mesh.geometry.dispose();mesh.material.dispose();
     }
     group.clear();
   }
   this.map?.dispose();this.map=undefined;this.regions=undefined;this.mouths=[];
   this.frame=undefined;this.whole.visible=true;this.split.visible=false;
   this.plane=undefined;this.reliefTriangles=0;this.refined=false;
 }
 dispose(){
   this.restore();
   for(const m of this.originals.values()){m.geometry.dispose();m.material.dispose()}
   for(const [id,g] of this.raw)if(this.originals.get(id)?.geometry!==g)g.dispose();
   this.raw.clear();this.originals.clear();this.root.removeFromParent();
 }
}
