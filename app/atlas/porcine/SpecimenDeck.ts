import * as T from "three";
import type {Catalog,Vec3} from "../catalog";
import {SectionModel} from "../SectionModel";
import {extent} from "../sectionPose";
import {identifyRegion} from "../sectionRegions";
import {branchSource,specimenFor,type CutLine} from "../dissection";
import {Studio} from "../studio";
import {grainSize,surfaceSlopes,surfaceVolume} from "../volume";
import {fibreDirection} from "../tissueFinish";
import {visceralShader,visceralSurface} from "./visceralFinish";
import {animalShader} from "./animalFinish";
import {renalCapsule} from "./renalCapsule";
import {heartFinish} from "./heartFinish";
import {wormFinish} from "./wormFinish";
import {carpSectionFilm} from "./carpSectionFilm";
import {flankFilm} from "./flankDepth";
import {filletTint} from "./carpMuscle";
import {seatLight,shadeRecess} from "./slitLight";
import {nativeFaces} from "./nativeSection";
import {fittedOperculum} from "./carpCover";
import {assemblyFor,currentCarp,canSection,detailed,type Assembly,type CarpRevision,type CarpPose} from "./assemblyCatalog";
import {loadAssembly} from "./assemblyModel";
import {splitBackParts} from "./carpBilateral";
import {joinCanal} from "./carpCanalJoin";
import {carpRibFilm} from "./carpRibFilm";
import {otherPlate,otherCanal} from "./bilateralCatalog";
import {surveyCarp} from "./carpSurvey";
import {EyeVolume} from "./EyeVolume";
import {seatRelief} from "./seamRelief";
import {curveFaceBounds,type CurvedPath} from "./curvedPath";
import {CurvedSection} from "./curvedSection";
import {bisect,type Surface} from "./serialSection";
import {splitWindow,subtractWindows,type WindowCell} from "./volumeWindow";

const V=T.Vector3;
// All decks sample the same two immutable fields. Three reference-counts
// the GPU allocation by Source while each deck owns its texture handles.
const fieldSources=new WeakMap<Uint8Array<ArrayBuffer>,T.Source>();
function field(bytes:Uint8Array<ArrayBuffer>){
 const t=new T.Data3DTexture(bytes,grainSize,grainSize,grainSize);
 t.format=T.RGBAFormat;t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;
 t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
 t.generateMipmaps=true;t.needsUpdate=true;
 // Set the handle version before sharing so a new deck does not flag a
 // resident field for another upload. Cut maps have separate sources.
 const source=fieldSources.get(bytes);
 if(source)t.source=source;
 else fieldSources.set(bytes,t.source);
 return t;
}
// Use the same rest-space fields on the table as in the dedicated
// inspector. Hardware filtering, including the normal variance, stays
// active during a drag. A second cut never reprojects the first texture.
// Many independently selectable parts use exactly the same shader.
// Share only the executable. Each material still owns its uniforms,
// visibility field, optical zone, texture handles and rest coordinates.
const shaderFamily=new Map<string,number>();
function benchProgram(animal:string){
 if(!animal)return 0;
 if(!shaderFamily.has(animal))shaderFamily.set(animal,shaderFamily.size+1);
 return shaderFamily.get(animal)!;
}

class BenchFinish{
 private grain=field(surfaceVolume());
 private slope=field(surfaceSlopes());
 private mats=new Map<T.Material,T.MeshPhysicalMaterial>();
 private maps=new Set<T.Texture>();
 constructor(private db:Catalog,private id:string,private readonly revision:CarpRevision=0){}
 convert(m:T.MeshStandardMaterial,cut:boolean,id=this.id){
  const old=this.mats.get(m);if(old)return old;
  const d=m.userData,branch=d.lining;
  const skin=new T.MeshPhysicalMaterial({
    side:T.DoubleSide,metalness:0,roughness:m.roughness,
    color:cut?0xffffff:m.color,vertexColors:m.vertexColors,
    clearcoat:d.animalCoat??(d.tissue==="bone"?.075:branch?.34:.235),
    clearcoatRoughness:d.animalCoatRoughness??.27,specularIntensity:.49,envMapIntensity:.62
  });
  if(id==="fish-muscle"&&!cut)skin.color.copy(filletTint()).multiplyScalar(1.66);
  this.mats.set(m,skin);
  skin.userData={...d,nativeGrain:true};delete skin.userData.guide;
  if(cut&&d.cutSurface){
   // The open interior is more diffuse than an intact outer film.
   // Keep reflected light from burying the texture on the tilted face.
   if(!d.lining&&d.tissue!=="bone"){
    skin.clearcoat=.142;skin.clearcoatRoughness=.337;
    skin.roughness=Math.max(.484,skin.roughness);skin.specularIntensity=.374;
   }
   const {data,width,height}=d.cutSurface;
   const tex=new T.DataTexture(data,width,height,T.RGBAFormat);
   tex.colorSpace=T.SRGBColorSpace;tex.flipY=false;tex.generateMipmaps=true;
   tex.anisotropy=6;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
   tex.needsUpdate=true;skin.map=tex;this.maps.add(tex);
  }
  const organ=this.db.byId.get(id)!;
  const axis=new V(...fibreDirection(organ)).normalize();
  // The frog closure is a separate pickable part of the same skin.
  // Keep its uncut coarse grain in the same frame as the parent shell.
  const seam=!cut&&d.animalCoat!==undefined&&(id==="frog-wall"||id==="frog-skin");
  const anchor=seam?this.db.byId.get("frog-skin")??organ:organ;
  const span=Math.max(.001,d.surface?.y??Math.max(...anchor.size));
  const muscle=d.tissue==="muscle";
  const mineral=d.tissue==="bone";
  const baseScale=new T.Vector4(span,cut?.63:1,muscle?1:0,mineral?1:0);
  const deep=cut&&(mineral||d.tissue==="lung");
  const animal=cut||d.animalCoat===undefined?"":animalShader(id);
  const pigment=new V(...anchor.center);
  const group=seam?id:benchProgram(animal);
   skin.customProgramCacheKey=()=>"bench-native-6-"+Number(deep)+"-"+group;
  skin.onBeforeCompile=s=>{
    s.uniforms.benchData={value:this.grain};s.uniforms.benchSlope={value:this.slope};
    s.uniforms.benchScale={value:baseScale};s.uniforms.benchAxis={value:axis};s.uniforms.benchOrigin={value:pigment};
    s.vertexShader="attribute vec4 benchRest; varying vec3 labCoord; varying float benchWall;\n"+s.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
      labCoord=position;
      if(benchRest.w<0.)labCoord=benchRest.xyz;
      benchWall=0.;
      #ifdef USE_COLOR_ALPHA
       benchWall=${deep?"clamp(1.-color.a,0.,1.)":"0."};
      #endif
    `);
    s.fragmentShader=`
      varying vec3 labCoord;
      varying float benchWall;
      uniform mat3 normalMatrix;
      uniform highp sampler3D benchData,benchSlope;
      uniform vec4 benchScale;
      uniform vec3 benchAxis,benchOrigin;
    `+s.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
      vec3 at=(labCoord-benchOrigin)/benchScale.x;
      vec3 axial=benchAxis*dot(at,benchAxis);
      vec3 sampleAt=mix(at,(at-axial)*2.2+axial*.26,benchScale.z);
      vec4 body=texture(benchData,sampleAt*1.42);
      vec4 fine=texture(benchData,sampleAt*6.54+body.rrr*.056);
      vec4 pore=texture(benchData,at*36.7);
      float band=1.-smoothstep(.01,.10,body.g);
      float grain=(body.r-.5)*.46+(fine.b-.5)*.28+(pore.r-.5)*.18;
      vec3 glaze=vec3(grain)+vec3(.14,.034,-.04)*(body.b-.5);
      float fog=smoothstep(.12,.53,length(fwidth(sampleAt))*9.);
      vec3 seam=mix(vec3(.13,.096,.081),vec3(.19),benchScale.w);
      vec3 wall=mix(vec3(.55,.17,.143),vec3(.50,.27,.15),benchScale.w);
      #ifdef USE_COLOR
        wall*=vColor.rgb;
      #endif
      diffuseColor.rgb=mix(diffuseColor.rgb,wall*(1.+grain*.5),benchWall);
      diffuseColor.rgb*=max(vec3(.48),1.+(glaze-seam*band*(1.-fog))*benchScale.y);
      diffuseColor.a=1.;
    `).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
      vec4 delta=texture(benchSlope,sampleAt*6.54);
      vec3 tangentGrain=normalMatrix*vec3(delta.xyz-.5)/max(.0001,length(normalMatrix[0]));
      tangentGrain-=dot(tangentGrain,normal)*normal;
      normal=normalize(normal+tangentGrain*(.72*benchScale.y)+.00001);
      roughnessFactor=clamp(roughnessFactor+(.5-fine.b)*.18+.16*delta.w,.19,.73);
      ${animal}
    `);
    if(animal){
     s.vertexShader="attribute vec4 atlasWild; varying vec4 vAnimal;\n"+
      s.vertexShader.replace("labCoord=position;","labCoord=position;vAnimal=atlasWild;");
     s.fragmentShader="varying vec4 vAnimal;\n"+s.fragmentShader;
     if(seam){
      // Tag just the outside roll in the floating-point beauty pass.
      // The direct display, opacity, depth and vertex alpha stay intact.
      const band=id==="frog-wall"?".074,.15,.69,.987":".58,.758,.924,1.";
      s.fragmentShader=s.fragmentShader.replace("#include <dithering_fragment>",`#include <dithering_fragment>
       #ifndef TONE_MAPPING
        const vec4 roll=vec4(${band});
        float joint=smoothstep(roll.x,roll.y,vAnimal.w)*(1.-smoothstep(roll.z,roll.w,vAnimal.w));
        gl_FragColor.a+=joint*smoothstep(1.5,4.,labCoord.z);
       #endif
      `);
     }
    }
  };
  visceralShader(id,cut,skin);
  if(id==="fish-wall"||id==="fish-muscle"||id==="fish-body"){
   if(this.revision===4)carpSectionFilm(skin,id,cut);
   else flankFilm(skin,id);
  }
  if(cut)shadeRecess(skin,id==="fish-wall"||id==="fish-muscle"||id==="fish-body");
  return skin;
 }
 sweep(kept:Set<T.Material>){
  for(const [original,m] of this.mats){
   if(kept.has(m))continue;
   if(m.map&&this.maps.delete(m.map))m.map.dispose();
   m.dispose();this.mats.delete(original);
  }
 }
 release(){
  for(const m of this.mats.values())m.dispose();
  for(const t of this.maps)t.dispose();
  this.slope.dispose();this.grain.dispose();
 }
}
export type NativeSample={
 surfaces:Surface[];center:T.Vector3;size:number;rotation:T.Quaternion;
};
type Sides={positive:Surface[];negative:Surface[]};

/** Data and render-space stay separate. No on-table scaling, turning,
 * shifting or extraction changes which coordinates a tissue occupies. */
export class SpecimenDeck{
 readonly eye?:EyeVolume;
 readonly assembly?:Assembly;
 private sections=new Map<string,SpecimenDeck>();
 private crossFinish=new Map<string,T.MeshPhysicalMaterial>();
 private atlas?:SectionModel;
 private studio?:Studio;
 private finish?:BenchFinish;
 private mountedPhoto?:T.DataTexture;
 private abort=new AbortController();
 private original:Surface[]=[];
 private compactMode=false;
 get compact(){return this.compactMode}
 readonly carpRevision:CarpRevision;
 readonly folded:boolean;
 readonly arched:boolean;
 get posture():CarpPose{return this.arched?"arched":this.folded}
 get photoFit(){return this.carpRevision!==0}
 constructor(readonly id:string,private db:Catalog,private readonly fromAssembly=false,revision:CarpRevision=id==="fish"?currentCarp:0,pose:CarpPose=false){
  this.carpRevision=id==="fish"?revision:0;
  this.arched=this.carpRevision===4&&pose==="arched";
  this.folded=this.arched||this.carpRevision>=3&&pose===true;
  if(id==="pig-eye"){this.eye=new EyeVolume();return}
  this.assembly=assemblyFor(id,this.carpRevision);
  if(this.assembly){this.finish=new BenchFinish(db,id,this.carpRevision);return}
  if(!specimenFor(id))throw Error("unknown specimen");
  this.studio=new Studio();
  this.atlas=new SectionModel(db.byId.get(id)!,db,this.studio);
  this.finish=new BenchFinish(db,id);
 }
 get shape(){return this.eye?.shape??this.atlas!.geometry}
 private nativeLayer(surfaces:Surface[]){
  const id=surfaces[0]?.id;
  if(!id||!canSection(id,this.carpRevision)||!surfaces.every(s=>s.id===id))return;
  const source=this.original.find(s=>s.id===id);
  if(!source)return;
  const material=this.liningFor(source);
  if(material)return {source,material};
 }
 // Live edges and committed native sections share the same volume
 // samplers. Only the deck owns these materials and their lifetime.
 liningFor(source:Surface){
  const id=source.id===otherPlate?"fish-operculum":source.id??this.id;
  if(!this.finish||!this.db.byId.has(id)||id==="fish-lateral"||id===otherCanal)return;
  let material=this.crossFinish.get(id);
  if(!material){
   const m=new T.MeshStandardMaterial({roughness:.46,vertexColors:true});
   m.userData.tissue=source.material.userData.tissue;
   material=this.finish.convert(m,true,id);
   m.dispose();this.crossFinish.set(id,material);
  }
  return material;
 }
 private async sectionFor(surfaces:Surface[],compact:boolean){
  const id=surfaces[0]?.id;
  if(!id||!detailed.has(id)||!surfaces.every(s=>s.id===id)||!this.assembly?.parts.includes(id))return;
  this.abort.signal.throwIfAborted();
  // Mounted covers now fit the current head. The older standalone
  // section package uses different coordinates and must stay on v0–2.
  if(id==="fish-operculum"&&this.original.some(s=>s.id===id&&fittedOperculum(s.geometry)))return;
  const ready=this.sections.get(id);
  if(ready)return ready;
  const detail=new SpecimenDeck(id,this.db,true);
  this.sections.set(id,detail);
  try{
   await detail.load(compact);
   this.abort.signal.throwIfAborted();
   return detail;
  }catch(e){
   this.sections.delete(id);detail.dispose();throw e;
  }
 }
 private read(group:T.Group,capOnly=false,reference?:T.Plane){
  const result:Surface[]=[];
  const regions=this.atlas!.sectionRegions;
  for(const m of group.children){
    if(!(m instanceof T.Mesh)||!m.visible)continue;
    const d=m.userData;
    if(capOnly&&!d.cutFace&&!d.lip)continue;
    const actual=specimenFor(this.id)!.material;
    const region=(p:T.Vector3)=>{
     const label=identifyRegion(regions,p);
     return label==="切面对应点"?actual+"切面":label;
    };
    const material=this.finish!.convert(m.material,!!d.cutFace);
    const geometry=m.geometry.clone();
    if(d.id===this.id&&!d.cutFace&&!d.lip&&!material.userData.lining){
     visceralSurface(this.id,geometry,material,this.shape);
     visceralShader(this.id,false,material);
     if(this.id==="kidney-l")renalCapsule(this.shape,material);
     // The first cut of a detailed member rebuilds its intact exterior.
     // Reapply the assembly pigment only on that outer layer.
     if(this.fromAssembly)wormFinish(this.db.byId.get(this.id)!,geometry,material);
    }
    if(this.id==="heart")heartFinish(this.atlas!.whole,d.id,geometry,material,!!d.cutFace,!!d.lip);
    result.push({
     id:d.id,label:d.cutFace?actual+"切面":d.label,material,
     geometry,primary:d.id===this.id&&!d.cutFace,
     face:!!d.cutFace,region:d.cutFace?region:undefined,
     reliefPlane:d.cutFace&&reference?(group===this.atlas!.positive?reference.clone().negate():reference.clone()).normalize():undefined
    });
  }
  return result;
 }
 restRotation?:T.Quaternion;
 async load(compact:boolean):Promise<NativeSample>{
  const initial=await this.loadNative(compact);
  this.restRotation=initial.rotation.clone();
  return initial;
 }
 private async loadNative(compact:boolean):Promise<NativeSample>{
  this.compactMode=compact;
  if(this.eye){
    return {surfaces:this.eye.base,center:new V(),size:2,rotation:this.eye.initialRotation.clone()};
  }
  if(this.assembly){
   const packet=await loadAssembly(assemblyFor(this.id)!,this.db,this.abort.signal,
    (m,id)=>this.finish!.convert(m,false,id),this.carpRevision,this.folded,this.arched,!compact&&typeof createImageBitmap==="function");
   this.original=packet.surfaces;
   if(this.assembly.id==="fish"&&this.photoFit){
    this.mountedPhoto=await surveyCarp(packet.surfaces,this.abort.signal,this.carpRevision,this.folded,compact,this.arched);
    this.abort.signal.throwIfAborted();
   }
   if(this.carpRevision===4){
    // Present the measured side when a new arched specimen is added.
    // Keep the vertices and any stored tray attitude in native space.
    if(this.arched)packet.rotation.set(0,1,0,0);
    if(!splitBackParts(packet.surfaces))throw Error("标本无法分出远侧组织");
    for(const part of packet.surfaces){
     if((part.id===otherCanal||part.id==="fish-lateral")&&!joinCanal(part.geometry))
      throw Error("标本无法连接侧线孔");
    }
    carpRibFilm(packet.surfaces);
   }
   return packet;
  }
  const atlas=this.atlas!;
  await atlas.load(this.abort.signal,compact);
  this.abort.signal.throwIfAborted();
  atlas.applyStyle(true);
  this.original=this.read(atlas.whole);
  this.shape.computeBoundingBox();
  const dims=this.shape.boundingBox!.getSize(new V());
  const size=Math.max(dims.x,dims.y,dims.z);
  if(!Number.isFinite(size)||size<=0||!this.original.length)throw Error("invalid model");
  const rotation=new T.Quaternion();
  if(dims.z>Math.max(dims.x,dims.y)*1.5)rotation.setFromAxisAngle(new V(1,0,0),-Math.PI/2);
  return {surfaces:this.original,center:atlas.center.clone(),size,rotation};
 }
 private plan(plane:T.Plane):CutLine{
  const n=plane.normal,{min,max}=extent(this.shape,n);
  return {axis:"line",normal:n.toArray() as Vec3,fraction:(-plane.constant-min)/(max-min)};
 }
 private async crossSection(plane:T.Plane,resolution:number,whole=false):Promise<Sides|undefined>{
  this.abort.signal.throwIfAborted();
  if(this.eye)return this.eye.faces(plane);
  const plan=this.plan(plane);
  if(!(plan.fraction>0&&plan.fraction<1))return;
  const model=this.atlas!;
  model.guideAt(plan);
  try{
   const detail=await model.slice(this.abort.signal,new T.Quaternion(),false,resolution);
   this.abort.signal.throwIfAborted();
   if(!detail)return;
   return {positive:this.read(model.positive,!whole,plane),negative:this.read(model.negative,!whole,plane)};
  }finally{
   if(!this.abort.signal.aborted)model.restore();
  }
 }
 async divide(surfaces:Surface[],limits:T.Plane[],plane:T.Plane,compact:boolean,holes:WindowCell[]=[]):Promise<Sides|undefined>{
  const whole=!this.eye&&!this.assembly&&!limits.length&&!holes.length;
  let faces:Sides|undefined;
  if(this.assembly){
   this.abort.signal.throwIfAborted();
   const model=await this.sectionFor(surfaces,compact);
   if(model)return model.divide(surfaces,limits,plane,compact,holes);
   const layer=this.nativeLayer(surfaces);
   if(!layer)return;
   // Rebuild the cap on the unmodified source every time. Earlier cuts
   // are constraints, not a mesh to feed back into the topology test.
   faces=nativeFaces(layer.source,plane,layer.material);
  }else faces=await this.crossSection(plane,compact?512:832,whole);
  if(!faces||whole)return faces;
  const {positive,negative}=faces;
  const dispose=[...positive,...negative];
  try{
   const current=surfaces.map(s=>seatRelief(s,[plane],[],dispose));
   for(const cap of [...positive,...negative])seatRelief(cap,limits,holes);
   if(!holes.length)return bisect(current,limits,plane,positive,negative);
   const first=subtractWindows(positive,holes);
   dispose.push(...first);
   const second=subtractWindows(negative,holes);
   dispose.push(...second);
   return bisect(current,limits,plane,first,second);
  }finally{
   for(const f of dispose)f.geometry.dispose();
  }
 }
 async sample(surfaces:Surface[],limits:T.Plane[],holes:WindowCell[],cell:WindowCell,
              compact:boolean,progress:(i:number,n:number)=>void,signal:AbortSignal):Promise<{sample:Surface[];remainder:Surface[]}|undefined>{
  const faces:Sides[]=[],linings:Surface[]=[],copies:Surface[]=[];
  try{
   if(this.assembly){
    const model=await this.sectionFor(surfaces,compact);
    signal.throwIfAborted();
    if(model){
     const source=limits.length||holes.length?surfaces:model.original;
     return model.sample(source,limits,holes,cell,compact,progress,signal);
    }
    const layer=this.nativeLayer(surfaces);
    if(!layer)return;
    for(let i=0;i<cell.length;i++){
     progress(i,cell.length);
     await new Promise<void>(ok=>setTimeout(ok,0));
     signal.throwIfAborted();this.abort.signal.throwIfAborted();
     const next=nativeFaces(layer.source,cell[i],layer.material);
     if(!next)return;
     faces.push(next);
    }
   }else if(this.eye){
    for(let i=0;i<cell.length;i++){
     progress(i,cell.length);
     await new Promise<void>(ok=>setTimeout(ok,0));
     signal.throwIfAborted();
     this.abort.signal.throwIfAborted();
     faces.push(this.eye.faces(cell[i]));
    }
   }else{
    const model=this.atlas!;
    let finished=0;
    progress(finished,cell.length);
    const work=AbortSignal.any([this.abort.signal,signal]);
    // A whole chest/renal specimen has no visible cavity walls in its
    // initial display. Add the native, untrimmed lining on the FIRST
    // local edit only. Later pieces already carry their clipped walls.
    const startInside=!limits.length&&!holes.length&&(this.id==="heart"||!!branchSource(this.id));
    await model.faces(cell,work,compact?288:416,(i,hit)=>{
      faces[i]=hit?{positive:this.read(model.positive,true,cell[i]),negative:this.read(model.negative,true,cell[i])}:{positive:[],negative:[]};
      if(hit){
        const guards=[...limits,...cell.filter((_,j)=>j!==i)];
        for(const cap of [...faces[i].positive,...faces[i].negative])seatRelief(cap,guards,holes);
      }
      progress(++finished,cell.length);
    },startInside?group=>linings.push(...this.read(group)):undefined,true);
    if(startInside&&!linings.length)return;
   }
   signal.throwIfAborted();
   progress(cell.length,cell.length);
   await new Promise<void>(ok=>setTimeout(ok,0));
   signal.throwIfAborted();
   this.abort.signal.throwIfAborted();
   const current=surfaces.map(s=>seatRelief(s,cell,[],copies));
   const pieces=splitWindow(linings.length?[...current,...linings]:current,limits,holes,cell,faces);
   if(pieces)seatLight(pieces.remainder,cell);
   return pieces;
  }finally{
   for(const s of copies)s.geometry.dispose();
   for(const s of linings)s.geometry.dispose();
   for(const side of faces)if(side)for(const face of [...side.positive,...side.negative])face.geometry.dispose();
  }
 }
 // A curved incision is one subtractive operation. Generate only the
 // walls facing the retained material and clip the surface just once,
 // never passing a row of overlapping holes through splitWindow.
 async carve(surfaces:Surface[],limits:T.Plane[],holes:WindowCell[],path:CurvedPath,
             compact:boolean,progress:(i:number,n:number)=>void,signal:AbortSignal):Promise<Surface[]|undefined>{
  const work=AbortSignal.any([this.abort.signal,signal]);
  work.throwIfAborted();
  if(this.assembly){
   const child=await this.sectionFor(surfaces,compact);
   work.throwIfAborted();
   if(child)return child.carve(limits.length||holes.length?surfaces:child.original,
     limits,holes,path,compact,progress,work);
  }
  const layer=this.assembly?this.nativeLayer(surfaces):undefined;
  if(this.assembly&&!layer)return;
  const caps=new CurvedSection(path,limits,holes),linings:Surface[]=[];
  const total=path.cells.length*5;
  const startInside=!this.assembly&&!this.eye&&!limits.length&&!holes.length&&
    (this.id==="heart"||!!branchSource(this.id));
  let done=0;
  // Keep every cancellation and UI turn, without paying the nested
  // timer clamp for all four pauses in every native segment.
  const channel=typeof MessageChannel==="function"?new MessageChannel():undefined;
  const yieldToUI=async()=>{
   await new Promise<void>(ok=>{
    if(!channel){setTimeout(ok,0);return}
    channel.port1.onmessage=()=>ok();channel.port2.postMessage(0);
   });
   work.throwIfAborted();
  };
  try{
   progress(0,total);
   for(let i=0;i<path.cells.length;i++){
    const cell=path.cells[i];
    await yieldToUI();
    if(layer||this.eye){
     for(let j=2;j<cell.length;j++){
      work.throwIfAborted();
      const plane=cell[j];
      const sides=layer?nativeFaces(layer.source,plane,layer.material,curveFaceBounds(path,i,j)):this.eye!.faces(plane);
      if(!sides)return;
      try{caps.add(i,j,sides.negative)}
      finally{
       for(const s of sides.positive)s.geometry.dispose();
       for(const s of sides.negative)s.geometry.dispose();
      }
      progress(++done,total);
      if(j%2===0)await yieldToUI();
     }
    }else{
     const model=this.atlas!;
     // Make the worker keep the same expanded joint bounds as the final
     // clipper. The first two planes are section limits, never exposed.
     const guards=caps.workerBounds(i);
     await model.faces(guards,work,compact?288:416,(j,hit)=>{
      if(hit){
       const side=this.read(model.negative,true,cell[j]);
       try{caps.add(i,j,side)}finally{for(const s of side)s.geometry.dispose()}
      }
      progress(++done,total);
     },i===0&&startInside?g=>linings.push(...this.read(g)):undefined,true,2);
     if(startInside&&!linings.length)return;
    }
   }
   await yieldToUI();
   return caps.finish(linings.length?[...surfaces,...linings]:surfaces);
  }finally{
   for(const s of linings)s.geometry.dispose();
   channel?.port1.close();channel?.port2.close();
   caps.dispose();
  }
 }
 sweep(keep:Set<T.Material>){
  for(const surface of this.original)keep.add(surface.material);
  for(const material of this.crossFinish.values())keep.add(material);
  for(const section of this.sections.values())section.sweep(keep);
  this.finish?.sweep(keep);
 }
 cancel(){this.abort.abort();for(const section of this.sections.values())section.cancel()}
 dispose(){
  this.cancel();
  for(const section of this.sections.values())section.dispose();
  this.sections.clear();this.crossFinish.clear();
  for(const s of this.original)s.geometry.dispose();
  this.mountedPhoto?.dispose();this.mountedPhoto=undefined;
  this.eye?.dispose();this.atlas?.dispose();this.studio?.dispose();this.finish?.release();
 }
}
