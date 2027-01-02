import {archShape} from "./carpReverse";
import {carpRibSeat} from "./carpRibSeat";
import {carpBodySpec,fitBackCover,reviewCarpBody} from "./carpBilateral";
import {regionFor,registerMateBody} from "./carpVisibility";
import {specimenShape} from "./carpPosture";
import * as T from "three";
import {buildSectionGeometry,closedSurface} from "../sectionGeometry";
import {nativeClusters,nativeLayers} from "./nativeClusterInventory";
import type {Surface} from "./serialSection";
import {mountPores,seatGillMargin} from "./carpContact";
import {carpCavity} from "./carpCavity";
import {seatOperculum,followSeam} from "./carpCover";
import {carpMuzzle} from "./carpMuzzle";
import {carpBladder} from "./carpBladder";
import {bendFan,carpPectoral} from "./carpPectoral";
import {carpAbdomen} from "./carpAbdomen";
import {seatOutlet} from "./carpOutlet";
import {archGut,carpGut} from "./carpGut";
import {archTrunk,carpTrunk,restoreTrunkRim,trunkSpec} from "./carpTrunk";
import {carpFit} from "./carpFit";
import {carpForm} from "./carpForm";
import {flankDepth,tintFlank} from "./flankDepth";
import {scaleSection} from "./scaleSection";

// Only complete, reviewed GLBs may be decomposed. An asset revision,
// partially extracted lobe or an already clipped geometry must not inherit
// eligibility from its label. This lightweight fingerprint is a revision
// check in addition to the bundle verification done by modelBuffers.
function signature(p:T.BufferAttribute|T.InterleavedBufferAttribute,index:T.BufferAttribute){
 const scalar=new Float32Array(1),bits=new Uint32Array(scalar.buffer);
 let h=0x811c9dc5;
 // Hash the same IEEE-754 words on every call, including after
 // a yield. Never rely on BufferAttribute.version for tamper checks.
 if(p instanceof T.BufferAttribute&&p.array instanceof Float32Array&&!p.normalized&&p.itemSize===3&&
    index.itemSize===1&&!index.normalized&&(index.array instanceof Uint16Array||index.array instanceof Uint32Array)){
  const packed=new Uint32Array(p.array.buffer,p.array.byteOffset,p.array.length);
  for(let i=0;i<packed.length;i++)h=Math.imul(h^packed[i],16777619);
  const ids=index.array;
  for(let i=0;i<ids.length;i++)h=Math.imul(h^ids[i],16777619);
  return h>>>0;
 }
 for(let i=0;i<p.count;i++){
  scalar[0]=p.getX(i);h=Math.imul(h^bits[0],16777619);
  scalar[0]=p.getY(i);h=Math.imul(h^bits[0],16777619);
  scalar[0]=p.getZ(i);h=Math.imul(h^bits[0],16777619);
 }
 for(let i=0;i<index.count;i++)h=Math.imul(h^index.getX(i),16777619);
 return h>>>0;
}

// This bench-only derivation starts with the reviewed intact model.
// A clone, altered surface or later fragment cannot reuse the revision.
const mounted=new WeakMap<T.BufferGeometry,{id:string;revision:number}>();
export function mountFlank(surfaces:readonly Surface[]){
 mountSide(surfaces,false);
}

function mountSide(surfaces:readonly Surface[],registered:boolean){
 const wall=surfaces.find(s=>s.id==="fish-wall");
 if(!wall)return;
 const g=wall.geometry,index=g.index,p=g.attributes.position;
 if(!index||!p||signature(p,index)!==nativeLayers.get("fish-wall")![3])return;
 carpForm(surfaces);
 seatGillMargin(surfaces);
 mountPores(surfaces,registered);
 flankDepth(g,surfaces);
 if(!registered)tintFlank(g,surfaces);
 mounted.set(g,{id:"fish-wall",revision:signature(g.attributes.position,index)});
}

// Correspondence uses native vertex identities, including individual
// paired fin rays. Allocate the mate once for a spread preparation,
// never in response to a live camera or to a comparison photo.
// Only two immutable arrays per optical region survive construction.
type Chart={point:T.BufferAttribute;axis:T.BufferAttribute;bodyIndex?:T.BufferAttribute};
let foldedChart:Map<string,Chart>|undefined;
function pairedChart(base:readonly Surface[]){
 if(foldedChart)return foldedChart;
 const dummy=new T.MeshStandardMaterial();
 const clone=base.map(s=>({...s,geometry:s.geometry.clone(),material:dummy}));
 const stock=new Map<string,Chart>();
 try{
  surveyMount(clone,4,true,false,false);
  for(const {id,geometry:g} of clone)if(id&&regionFor(id)){
   archShape(g,id);
   stock.set(id,{point:g.attributes.position as T.BufferAttribute,axis:g.attributes.normal as T.BufferAttribute,
    bodyIndex:id==="fish-body"?g.index??undefined:undefined});
  }
  foldedChart=stock;
  return stock;
 }finally{
  for(const s of clone)s.geometry.dispose();
  dummy.dispose();
 }
}
function completePose(surfaces:readonly Surface[],curved:boolean,chart:boolean,source?:Map<string,Chart>){
 for(const {id,geometry:g} of surfaces){
  // The mate goes through the same clipping interpolation as the rest
  // point. A display-only lift changes neither rest position.
  if(chart&&id&&regionFor(id)){
   const mate=source?.get(id);
   const pos=mate?.point??g.attributes.position,nor=mate?.axis??g.attributes.normal;
   if(!pos||!nor||pos.count!==g.attributes.position.count||nor.count!==pos.count||source&&!mate)
    throw Error("标本两侧的采样点不对应");
   const position=pos.clone(),normal=nor.clone();
   if(mate?.bodyIndex)registerMateBody(g,mate.bodyIndex);
   if(!curved&&!mate){
    const copy=new T.BufferGeometry();
    copy.setAttribute("position",position);copy.setAttribute("normal",normal);
    archShape(copy,id);copy.dispose();
   }
   g.setAttribute("carpMate",position);g.setAttribute("carpMateAxis",normal);
  }
  if(!curved)continue;
  if(id==="fish-muscle"){
   if(!archTrunk(g))throw Error("肌节与新姿态不匹配");
  }else if(id==="fish-intestine"){
   if(!archGut(g))throw Error("肠道与新姿态不匹配");
  }else archShape(g,id);
 }
}

// The optical edition is generated once, on the original complete
// assembly. A fingerprint of every independently sliceable cluster
// is checked before reshaping and bound to its own mounted instance.
export function surveyMount(surfaces:readonly Surface[],revision:1|2|3|4=3,folded=false,curved=false,chart=false){
 if(curved&&(revision!==4||!folded))throw Error("标本姿态与版本不匹配");
 const issued=new Map<string,T.BufferGeometry>();
 for(const id of ["fish-wall","fish-barbels","fish-gills","fish-ribs"]){
  const g=surfaces.find(s=>s.id===id)?.geometry;
  const spec=nativeClusters.get(id)??nativeLayers.get(id);
  if(!g||!spec||!g.index||!g.attributes.position||
     g.attributes.position.count!==spec[1]||g.index.count!==spec[2]*3||
     g.drawRange.start!==0||g.drawRange.count<g.index.count||
     signature(g.attributes.position,g.index)!==spec[3])throw Error("鲤鱼模型版本不匹配");
  issued.set(id,g);
 }
 const sealBody=revision===4?reviewCarpBody(surfaces):undefined;
 const mate=revision===4&&chart&&!folded?pairedChart(surfaces):undefined;
 mountSide(surfaces,true);
 carpFit(surfaces,revision===1?1:2,revision>=3?folded:undefined);
 if(revision>=3){
  const pose=specimenShape(folded);
  const fin=surfaces.find(s=>s.id==="fish-pectoral")?.geometry;
  if(!carpCavity(surfaces)||!seatOperculum(surfaces)||!carpTrunk(surfaces,pose)||!carpGut(surfaces,pose)||
     !carpMuzzle(surfaces,folded)||!carpBladder(surfaces)||!fin||!carpPectoral(fin,folded?0:1))
   throw Error("鲤鱼头部、内腔、躯干或鳍部版本不匹配");
  for(const s of surfaces){
   if(s.id&&bendFan(s.id,s.geometry,pose))continue;
   if(s.id!=="fish-muscle"&&s.id!=="fish-intestine")pose(s.geometry);
  }
  followSeam(surfaces);
  if(!carpAbdomen(surfaces))throw Error("鲤鱼体壁版本不匹配");
 }
 tintFlank(issued.get("fish-wall")!,surfaces);
 if(revision>=3){
  const body=surfaces.find(s=>s.id==="fish-body")?.geometry,gut=surfaces.find(s=>s.id==="fish-intestine")?.geometry;
  if(!body||!gut||!seatOutlet(body,gut))throw Error("鲤鱼腹壁版本不匹配");
 }
 if(revision===4){
  if(!fitBackCover(surfaces))throw Error("远侧鳃盖与标本不匹配");
  completePose(surfaces,curved,chart,mate);
  if(!carpRibSeat(surfaces))throw Error("鲤鱼肋骨与内壁不匹配");
  if(!sealBody?.())throw Error("鲤鱼主体版本不匹配");
 }
 for(const [id,g] of issued){
  mounted.set(g,{id,revision:signature(g.attributes.position,g.index!)});
 }
}

// Only rest-space positions and indices are needed for generating caps.
// The intact exterior, normals, colours and live sample history stay owned
// by the deck. Every component is kept, including the smallest one.
const cache=new WeakMap<T.BufferGeometry,T.BufferGeometry[]>();
function shells(id:string,source:T.BufferGeometry){
 const spec=id==="fish-muscle"?trunkSpec(source):id==="fish-body"?carpBodySpec(source):
  nativeClusters.get(id)??nativeLayers.get(id);
 const p=source.attributes.position,index=source.index;
 const record=mounted.get(source);
 if(!spec||!index||index.itemSize!==1||index.normalized||!p||p.itemSize!==3||p.normalized||
    !(p.array instanceof Float32Array)||p.count!==spec[1]||index.count!==spec[2]*3||
    source.drawRange.start!==0||source.drawRange.count<index.count||signature(p,index)!==(record?.id===id?record.revision:spec[3]))return;
 const ready=cache.get(source);
 if(ready)return ready;
 const parent=Uint32Array.from({length:p.count},(_,i)=>i);
 function root(i:number){
  while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
  return i;
 }
 const faces=index.array;
 for(let i=0;i<faces.length;i+=3){
  const a=faces[i],b=faces[i+1],c=faces[i+2];
  if(Math.min(a,b,c)<0||Math.max(a,b,c)>=p.count)return;
  const k=root(a);
  parent[root(b)]=k;parent[root(c)]=k;
 }
 const groups=new Map<number,{xyz:number[];indices:number[]}>();
 const remap=new Uint32Array(p.count);
 for(let i=0;i<p.count;i++){
  const k=root(i);
  let island=groups.get(k);
  if(!island){island={xyz:[],indices:[]};groups.set(k,island)}
  remap[i]=island.xyz.length/3;
  island.xyz.push(p.getX(i),p.getY(i),p.getZ(i));
 }
 if(groups.size!==spec[0])return;
 for(let i=0;i<faces.length;i+=3){
  const a=faces[i],b=faces[i+1],c=faces[i+2];
  groups.get(root(a))!.indices.push(remap[a],remap[b],remap[c]);
 }
 const result=Array.from(groups.values(),({xyz,indices})=>{
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setIndex(indices);return g;
 });
 const release=()=>{
  source.removeEventListener("dispose",release);cache.delete(source);
  for(const piece of result)piece.dispose();
 };
 if(result.some(g=>!closedSurface(g))){release();return}
 cache.set(source,result);source.addEventListener("dispose",release);
 return result;
}

function combine(caps:T.BufferGeometry[]){
 const total=caps.reduce((sum,g)=>sum+g.attributes.position.count,0);
 const xyz=new Float32Array(total*3),normals=new Float32Array(total*3);
 const indices:number[]=[];
 let offset=0;
 for(const cap of caps){
  xyz.set(cap.attributes.position.array,offset*3);
  normals.set(cap.attributes.normal.array,offset*3);
  for(const i of cap.index!.array)indices.push(i+offset);
  offset+=cap.attributes.position.count;
 }
 const result=new T.BufferGeometry();
 result.setAttribute("position",new T.BufferAttribute(xyz,3));
 result.setAttribute("normal",new T.BufferAttribute(normals,3));
 result.setIndex(indices);
 return result;
}

/** null means every separate solid missed the plane. undefined rejects
 * the entire operation, even when earlier components had valid caps. */
export function clusterCap(id:string,source:T.BufferGeometry,plane:T.Plane,bounds?:readonly T.Plane[]):T.BufferGeometry|null|undefined{
 const components=shells(id,source);
 if(!components)return;
 const caps:T.BufferGeometry[]=[];
 const layers=id==="fish-body"||nativeLayers.has(id)?[] as T.BufferGeometry[]:undefined;
 try{
  const {x,y,z}=plane.normal;
  for(const g of components){
   const p=g.attributes.position;
   // Tangencies of rotated, pointed myotomes must agree with the
   // section builder, including for non-normalised input planes.
   const eps=id==="fish-muscle"||id==="fish-body"?(closedSurface(g)?.tolerance??0)*plane.normal.length():0;
   let above=false,below=false;
   for(let i=0;i<p.count;i++){
    const d=p.getX(i)*x+p.getY(i)*y+p.getZ(i)*z+plane.constant;
    if(!Number.isFinite(d))return;
    above||=d>eps;below||=d< -eps;
    if(above&&below)break;
   }
   if(!(above&&below))continue;
   if(layers){layers.push(g);continue}
   const cap=buildSectionGeometry(g,plane);
   if(!cap)return;
   if(id==="fish-muscle"&&!restoreTrunkRim(cap)){cap.dispose();return}
   caps.push(cap);
  }
  if(layers)return layers.length?scaleSection(layers,components[0],plane,bounds):null;
  if(!caps.length)return null;
  if(caps.length===1)return caps.pop()!;
  return combine(caps);
 }finally{for(const cap of caps)cap.dispose()}
}
