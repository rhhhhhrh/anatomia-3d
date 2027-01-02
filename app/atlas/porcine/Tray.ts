import {flankPairs} from "./bilateralCatalog";
import * as T from "three";
import {maxCutDepth,maxCutCells,maxPieces} from "./benchBudget";
import {canSection} from "./assemblyCatalog";
import {cutEdge,incisionFrame} from "./cutEdge";
import type {Surface} from "./serialSection";
import {samePlane,subtractWindows,type WindowCell} from "./volumeWindow";
import type {SpecimenDeck} from "./SpecimenDeck";
import {restoreCurvedPath,type CurvedPath} from "./curvedPath";

const V=T.Vector3;
const up=new V(0,0,1);
type GeometryRecord={center:T.Vector3;size:number};
export type Vessel=0|1|2;
// Shared native planes describe a piece independently of its render meshes.
// The route contains only committed operations, never pointer coordinates.
export type Branch={planes:T.Plane[];inside:boolean;curve?:CurvedPath};
export type Partition={constraints:T.Plane[];holes:WindowCell[];route:Branch[]};
export type Mark={uid:number;body:number;local:T.Vector3;caption:string;part?:string};
export type Frame={items:Location[];marks:Mark[];selected:number;message:string};
export type Location={body:Fragment;xy:T.Vector2;attitude:T.Quaternion;dish:Vessel};
export const selectedItem=(s:Frame)=>s.items.find(t=>t.body.uid===s.selected)!;
export const titleFor=(uid:number)=>uid<27?String.fromCharCode(64+uid):"样品 "+uid;

export function bounds(surfaces:Surface[]):GeometryRecord{
 const box=new T.Box3();
 for(const s of surfaces){
  if(!s.geometry.boundingBox)s.geometry.computeBoundingBox();
  box.union(s.geometry.boundingBox!);
 }
 const dims=box.getSize(new V());
 return {center:box.getCenter(new V()),size:Math.max(dims.x,dims.y,dims.z)};
}

/** Mesh packets and mark positions retain native atlas coordinates.
 * The outer group handles world scale and desk placement only. */
export class Fragment{
 readonly group=new T.Group();
 readonly parts:string[];
 get cuttable(){return !this.deck.assembly||this.parts.length===1&&canSection(this.parts[0],this.deck.carpRevision)}
 get edited(){return this.constraints.length>0||this.holes.length>0||this.records.size>0}
 get mountable(){return !this.edited||this.records.size>0}
 // A short incision does not turn the eye into a free section. Keep its
 // original palm pivot and dark cavity, including during replay and undo.
 readonly globe:boolean;
 readonly center:T.Vector3;
 readonly radius:number;
 readonly extents=new T.Box3();
 private orientation?:T.Quaternion;
 private sizeFactor=0;
 private edges?:Surface[];
 private laterals:{mesh:T.Mesh;source:Surface;visible?:Surface}[]=[];
 constructor(readonly deck:SpecimenDeck,readonly uid:number,readonly surfaces:Surface[],
             readonly constraints:T.Plane[],readonly scale:number,readonly holes:WindowCell[]=[],readonly route:Branch[]=[],
             readonly records:ReadonlyMap<string,Partition>=new Map()){
  this.globe=!!deck.eye&&!constraints.length&&!records.size&&
   holes.every(h=>h.length===9&&!!incisionFrame(h)||route.some(step=>step.curve?.cells.some(c=>c===h)));
  this.parts=deck.assembly?[...new Set(surfaces.map(s=>s.id!))].sort():[];
  this.center=bounds(surfaces).center;
  let max=0;
  for(const s of surfaces){
   const m=new T.Mesh(s.geometry,s.material);
   m.userData.surface=s;
   m.userData.fragment=uid;
   m.position.copy(this.center).negate();
   m.renderOrder=s.order??0;m.castShadow=!s.material.transparent;m.receiveShadow=true;
   this.group.add(m);
   const p=s.geometry.attributes.position,{x,y,z}=this.center;
   for(let i=0;i<p.count;i++){
    const a=p.getX(i)-x,b=p.getY(i)-y,c=p.getZ(i)-z;
    max=Math.max(max,a*a+b*b+c*c);
   }
  }
  this.group.name="fragment-"+uid;
  this.radius=Math.sqrt(max)*scale;
 }
 // A mounted fragment keeps independent histories per anatomical member.
 // Partitions always use the source coordinates. Nothing is baked into a
 // rotating or translated parent, including the saved face constraints.
 static assemble(deck:SpecimenDeck,uid:number,scale:number,surfaces:Surface[],histories:ReadonlyMap<string,Partition>){
  const order=deck.assembly!.parts;
  const ids=new Set(surfaces.map(s=>s.id!));
  if(!ids.size||!surfaces.length||[...ids].some(id=>!order.includes(id)))throw Error("unknown component");
  const held=new Map([...histories].filter(([id,h])=>ids.has(id)&&h.route.length));
  if(ids.size===1){
   const h=held.get(surfaces[0].id!);
   return new Fragment(deck,uid,surfaces,h?.constraints??[],scale,h?.holes,h?.route);
  }
  const sorted=surfaces.slice().sort((a,b)=>order.indexOf(a.id!)-order.indexOf(b.id!));
  return new Fragment(deck,uid,sorted,[],scale,[],[],held);
 }
 // Only an accepted tray body owns the display lip. Short-lived section
 // candidates and member views never allocate it. Neither the working
 // geometry nor the camera ray may see a second, pickable surface.
 showEdges(){
  if(this.edges||!this.holes.length&&!this.records.size)return;
  const paths=(steps:Branch[])=>steps.flatMap(s=>s.curve?[s.curve]:[]);
  const edges=cutEdge(this.surfaces,this.holes,this.deck.compact,this.constraints,paths(this.route));
  for(const [id,{holes,constraints,route}] of this.records)if(holes.length){
   edges.push(...cutEdge(this.surfaces.filter(s=>s.id===id),holes,this.deck.compact,constraints,paths(route)));
  }
  this.edges=edges;this.edgeNodes(this.group,this.center);
  // The lateral line is an independently labelled observation layer.
  // Trim only its mounted display and picking mesh. Isolating the line
  // still shows the intact part, and undo owns no second edit recipe.
  for(const [skin,line] of flankPairs){
   const wall=this.records.get(skin);
   if(!wall)continue;
   const mesh=this.group.children.find(m=>m.userData.surface?.id===line);
   if(mesh instanceof T.Mesh){
    const source:Surface=mesh.userData.surface;
    const [visible]=subtractWindows([source],wall.holes,wall.constraints);
    this.laterals.push({mesh,source,visible});
   }
  }
  this.displayLine(false);
 }
 // Inspection of a mounted assembly must retain its open windows even
 // when the observer last selected the intact, isolated annotation.
 mountedSurface(surface:Surface){
  const line=this.laterals.find(l=>l.source===surface);
  return line?line.visible:surface;
 }
 displayLine(isolated:boolean){
  for(const {mesh,source,visible} of this.laterals){
   const display=isolated?source:visible;
   mesh.visible=!!display;
   mesh.geometry=(display??source).geometry;
   mesh.userData.surface=display??source;
  }
 }
 edgeNodes(group:T.Group,origin:T.Vector3,id?:string){
  for(const s of this.edges??[]){
   if(id&&s.id!==id)continue;
   const mesh=new T.Mesh(s.geometry,s.material);
   mesh.name="incision-edge";
   mesh.userData.surface=s;mesh.userData.fragment=this.uid;
   mesh.position.copy(origin).negate();
   mesh.raycast=()=>{};mesh.receiveShadow=true;
   group.add(mesh);
  }
 }
 member(key?:string):Fragment|undefined{
  if(this.parts.length<=1)return this.cuttable&&(!key||this.parts.includes(key))?this:undefined;
  if(!key||!this.parts.includes(key)||!canSection(key,this.deck.carpRevision))return;
  return Fragment.assemble(this.deck,this.uid,this.scale,this.surfaces.filter(s=>s.id===key),this.records);
 }
 replace(leaf:Fragment){
  const [key]=leaf.parts;
  if(this.parts.length<2||leaf.parts.length!==1||!this.parts.includes(key)||leaf.deck!==this.deck||!leaf.route.length)
   throw Error("invalid mounted cut");
  const {constraints,holes,route}=leaf;
  const records=new Map(this.records).set(key,{constraints,holes,route});
  return Fragment.assemble(this.deck,this.uid,this.scale,[...this.surfaces.filter(s=>s.id!==key),...leaf.surfaces],records);
 }
 branch(planes:T.Plane[],inside:boolean){return [...this.route,{planes,inside}]}
 point(local:T.Vector3){return this.group.localToWorld(local.clone().sub(this.center))}
 native(world:T.Vector3){return this.group.worldToLocal(world.clone()).add(this.center)}
 footprint(item:Location,factor:number){
  if(this.orientation?.equals(item.attitude)&&this.sizeFactor===factor)return this.extents;
  this.orientation=item.attitude.clone();this.sizeFactor=factor;
  const scale=factor*this.scale;
  const q=new T.Matrix4().makeRotationFromQuaternion(item.attitude).elements;
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
  for(const s of this.surfaces){
   const p=s.geometry.attributes.position;
   for(let i=0;i<p.count;i++){
    const x=p.getX(i)-this.center.x,y=p.getY(i)-this.center.y,z=p.getZ(i)-this.center.z;
    const a=q[0]*x+q[4]*y+q[8]*z,b=q[1]*x+q[5]*y+q[9]*z,c=q[2]*x+q[6]*y+q[10]*z;
    x0=Math.min(x0,a);x1=Math.max(x1,a);y0=Math.min(y0,b);y1=Math.max(y1,b);z0=Math.min(z0,c);z1=Math.max(z1,c);
   }
  }
  this.extents.min.set(x0,y0,z0).multiplyScalar(scale);
  this.extents.max.set(x1,y1,z1).multiplyScalar(scale);
  return this.extents;
 }
 place(item:Location,factor:number){
  const {min}=this.footprint(item,factor);
  this.group.scale.setScalar(this.scale*factor);
  this.group.position.set(item.xy.x,item.xy.y,(item.dish?.094:.004)-min.z);
  this.group.quaternion.copy(item.attitude);
  this.group.updateMatrixWorld(true);
 }
 free(retained=new Set<T.BufferGeometry>()){
  this.group.removeFromParent();
  for(const edge of this.edges??[]){edge.geometry.dispose();edge.material.dispose()}
  this.edges=undefined;
  if(this.laterals.length){
   this.displayLine(true);
   for(const line of this.laterals)line.visible?.geometry.dispose();
   this.laterals.length=0;
  }
  // The source owns the whole. A newly split piece owns its mesh packets.
  if(this.edited)for(const s of this.surfaces){
   if(this.records.size&&(!s.id||!this.records.has(s.id)))continue;
   if(!retained.has(s.geometry)){s.geometry.dispose();retained.add(s.geometry)}
  }
 }
}

const dishY=(n:Vessel)=>n===1?1.64:-1.64;
export const dishAt=(x:number,y:number):Vessel=>Math.hypot(x-4.65,y-1.64)<1.36?1:Math.hypot(x-4.65,y+1.64)<1.36?2:0;
function pad(items:Location[]){return items.filter(i=>!i.dish)}
export function boardScale(items:Location[]){
 // Preserve relative scale between fragments. The view scales down as a
 // group if the tray becomes crowded, never just the piece being cut.
 const count=pad(items).length;
 let scale=count<=4?1:Math.min(.89,2/Math.ceil(Math.sqrt(count))+.08);
 // A specimen left in a dish must stay there when another piece is
 // discarded. A smaller tray count cannot make it outgrow the dish.
 for(const item of items)if(item.dish)scale=Math.min(scale,1.301/item.body.radius);
 return scale;
}
const gap=.109,area={left:-3.04,right:3.087,bottom:-3.23,top:3.23};
function footprints(i:Location,f:number){
 const box=i.body.footprint(i,f);
 return new T.Box2(new T.Vector2(box.min.x,box.min.y).add(i.xy),
  new T.Vector2(box.max.x,box.max.y).add(i.xy)).expandByScalar(gap*.48);
}
function fits(row:Location,other:Location[],factor:number){
 const {body,xy,dish}=row;
 if(dish)return !other.some(p=>p.dish===dish)&&body.radius*factor<1.303;
 const b=footprints(row,factor);
 if(b.min.x<area.left||b.min.y<area.bottom||b.max.x>area.right||b.max.y>area.top)return false;
 return other.every(i=>i.dish||!b.intersectsBox(footprints(i,factor)))&&
  Number.isFinite(xy.x+xy.y);
}
function onPad(row:Location,x:number,y:number,f:number):Location{
 const {min,max}=row.body.footprint(row,f);
 return {...row,dish:0,xy:new T.Vector2(
  T.MathUtils.clamp(x,area.left-min.x+gap*.51,area.right-max.x-gap*.51),
  T.MathUtils.clamp(y,area.bottom-min.y+gap*.51,area.top-max.y-gap*.51)
 )};
}
// Search from the requested position outwards, without shifting a
// neighbouring sample or merging two pieces in a single dish.
function nearest(row:Location,others:Location[],f:number){
 const tryAt=(x:number,y:number)=>{
  const t=onPad(row,x,y,f);
  return fits(t,others,f)?t:undefined;
 };
 const exact=tryAt(row.xy.x,row.xy.y);if(exact)return exact;
 const faces=others.filter(i=>!i.dish).map(i=>footprints(i,f));
 const size=row.body.footprint(row,f);
 const xs=[row.xy.x,area.left,area.right],ys=[row.xy.y,area.bottom,area.top];
 for(const b of faces){
  xs.push(b.min.x-size.max.x-gap*.51,b.max.x-size.min.x+gap*.51);
  ys.push(b.min.y-size.max.y-gap*.51,b.max.y-size.min.y+gap*.51);
 }
 let best:Location|undefined,d=Infinity;
 for(const x of xs)for(const y of ys){
  const r=tryAt(x,y);if(!r)continue;
  const delta=row.xy.distanceToSquared(r.xy);
  if(delta<d){best=r;d=delta}
 }
 return best;
}

export function arrange(items:Location[]){
 const f=boardScale(items),racks=items.filter(i=>i.dish&&i.body.radius*f<1.303);
 const queue=items.filter(i=>!racks.includes(i));
 const list=[...racks];
 for(const i of queue){
  const hit=nearest(i,list,f);
  if(!hit)break;
  list.push(hit);
 }
 if(list.length===items.length)return items.map(i=>list.find(j=>i.body===j.body)!);
 // Fallback shelf pack. Sort by height so long, thin sections still fit.
 const group=[...racks];
 const size=(i:Location)=>i.body.footprint(i,f).getSize(new V());
 queue.sort((a,b)=>size(b).y-size(a).y);
 for(const i of queue){
  const hit=nearest({...i,xy:new T.Vector2(-3.05,3.18)},group,f);
  if(!hit)return;
  group.push(hit);
 }
 // Centre the packed set, keeping dish coordinates fixed.
 const occupied=new T.Box2();
 for(const row of group)if(!row.dish)occupied.union(footprints(row,f));
 const delta=occupied.getCenter(new T.Vector2()).negate();
 delta.x+=(area.left+area.right)/2;
 return items.map(i=>{
  const row=group.find(j=>i.body===j.body)!;
  return row.dish?row:{...row,xy:row.xy.clone().add(delta)};
 });
}

export function moveItem(items:Location[],body:Fragment,xy:T.Vector2,dish:Vessel,attitude?:T.Quaternion){
 const before=items.find(i=>i.body===body);if(!before)return;
 const next={...before,xy:dish?new T.Vector2(4.65,dishY(dish)):xy,dish,attitude:attitude??before.attitude};
 const order=items.map(i=>i===before?next:i);
 const f=boardScale(order);
 const others=items.filter(i=>i!==before);
 if(dish&&others.some(i=>i.dish===dish))return;
 // Filling or emptying a dish can change the common display scale.
 // Pack from the requested layout if the old centres no longer fit.
 if(f!==boardScale(items))return arrange(order);
 const placed=dish?fits(next,others,f)?next:undefined:nearest(next,others,f);
 if(!placed)return;
 return items.map(i=>i===before?placed:i);
}

/** Undo snapshots hold mesh references and immutable transforms. Geometry
 * is released as soon as neither the scene nor the undo stack refers to it. */
export class Tray{
 readonly root=new T.Group();
 private nextId=1;
 private markId=1;
 private past:Frame[]=[];
 private future:Frame[]=[];
 private bodies=new Set<Fragment>();
 private decks=new Set<SpecimenDeck>();
 state:Frame={items:[],marks:[],selected:0,message:""};
 get current(){return selectedItem(this.state)}
 get factor(){return boardScale(this.state.items)}
 get canUndo(){return !!this.past.length}
 get canRedo(){return !!this.future.length}
 private countCuts(cells:boolean){
  // A cut remains in the retained piece's history after its sibling
  // leaves the tray. Count the common prefix only once per source.
  const roots=new Map<SpecimenDeck,Set<string>>();
  let n=0;
  for(const {body} of this.state.items){
   let paths=roots.get(body.deck);
   if(!paths)roots.set(body.deck,paths=new Set<string>());
   const trees=body.records.size?body.records:[[body.parts.join(","),body] as const];
   for(const [key,part] of trees){
    let path=key+"|";
    for(const step of part.route){
     if(!paths.has(path)){paths.add(path);n+=cells&&step.curve?step.curve.segments.length:1}
     path+=step.inside?"1":"0";
    }
   }
  }
  return n;
 }
 get cuts(){return this.countCuts(false)}
 // Estimate only newly retained branches. An incision creates no loose
 // piece, the existing prefix stays shared between siblings and holders.
 fitsEdit(body:Fragment,member:string|undefined,cells:number,loose=0){
  const route=body.parts.length>1&&member?body.records.get(member)?.route:body.route;
  return (route?.length??0)+Math.max(1,loose)<=maxCutDepth&&
    this.state.items.length+loose<=maxPieces&&this.countCuts(true)+cells<=maxCutCells;
 }
 // Keep a piece linked to the same physical source and anatomical subset,
 // even if another specimen of the very same species sits beside it.
 get siblings(){
  const b=this.current?.body;
  if(!b?.edited)return [];
  const keys=b.records.size?[...b.records.keys()]:[b.parts.join(",")];
  return this.state.items.filter(i=>i.body.deck===b.deck&&i.body.edited&&
   keys.some(k=>i.body.records.has(k)||i.body.parts.join(",")===k));
 }
 get models(){return [...new Set(this.state.items.map(i=>i.body.deck))]}
 sweep(){
  const keep=new Set([...this.past,...this.future,this.state].flatMap(s=>s.items.map(i=>i.body)));
  const decks=new Set([...keep].map(b=>b.deck));
  const retained=new Set([...keep].flatMap(b=>b.surfaces.map(s=>s.geometry)));
  for(const b of this.bodies)if(!keep.has(b)){b.free(retained);this.bodies.delete(b)}
  const materials=new Set<T.Material>();
  for(const b of keep)for(const surface of b.surfaces)materials.add(surface.material);
  for(const d of decks)d.sweep(materials);
  for(const d of this.decks)if(!decks.has(d)){d.dispose();this.decks.delete(d)}
 }
 show(items:Location[]){
  const f=boardScale(items);
  for(const i of items)i.body.place(i,f);
 }
 private apply(state:Frame){
  this.state=state;this.root.clear();
  for(const {body} of state.items){
   body.showEdges();
   this.root.add(body.group);this.bodies.add(body);this.decks.add(body.deck);
  }
  this.show(state.items);
  for(const d of this.models)d.eye?.setOpen(state.items.some(i=>i.body.deck===d&&!i.body.globe));
 }
 commit(patch:Partial<Frame>,message:string){
  if(this.state.items.length)this.past.push(this.state);
  if(this.past.length>32)this.past.shift();
  this.future=[];this.apply({...this.state,...patch,message});this.sweep();
 }
 restore(state:Frame){
  this.nextId=Math.max(this.nextId,...state.items.map(t=>t.body.uid+1));
  this.markId=Math.max(this.markId,...state.marks.map(m=>m.uid+1));
  this.commit(state,state.message);
 }
 select(uid:number){
  if(this.state.items.some(i=>i.body.uid===uid))this.state={...this.state,selected:uid};
 }
 undo(){
  const last=this.past.pop();if(!last)return;
  this.future.push(this.state);this.apply(last);
 }
 redo(){
  const next=this.future.pop();if(!next)return;
  this.past.push(this.state);this.apply(next);
 }
 async add(deck:SpecimenDeck,compact:boolean,replace=false){
  const p=await deck.load(compact);
  const body=new Fragment(deck,this.nextId++,p.surfaces,[],2.17/p.size);
  const others=replace?[]:this.state.items;
  const xy=new T.Vector2();
  const row:Location={body,xy,attitude:p.rotation,dish:0};
  let items:Location[]|undefined;
  if(others.length===1&&!others[0].dish&&others[0].xy.length()<.2){
   row.xy.x=1.42;items=arrange([{...others[0],xy:new T.Vector2(-1.42,0)},row]);
  }else items=arrange([...others,row]);
  if(!items){body.free();return false}
  this.commit({items,selected:body.uid,marks:replace?[]:this.state.marks},"已放上标本");
  return true;
 }
 turn(axis:T.Vector3,angle:number){
  const {body,xy,dish,attitude}=this.current;
  const items=moveItem(this.state.items,body,xy,dish,attitude.clone().premultiply(new T.Quaternion().setFromAxisAngle(axis,angle)));
  if(!items)return false;
  this.commit({items},"已翻转样品");return true;
 }
 // Split a collection along its native model boundaries. These meshes
 // are still owned by the source, so neither branch copies GPU data.
 detach(ids:string[],keepMain=false){
  const row=this.current;
  if(!row?.body.deck.assembly||row.body.parts.length<2)return false;
  const {body,attitude}=row,chosen=new Set(ids);
  const side=body.surfaces.filter(s=>s.id&&chosen.has(s.id));
  const rest=body.surfaces.filter(s=>!s.id||!chosen.has(s.id));
  if(!rest.length||!side.length||new Set(side.map(s=>s.id)).size!==chosen.size)return false;
  const create=(surfaces:Surface[])=>Fragment.assemble(body.deck,this.nextId++,body.scale,surfaces,body.records);
  const main=create(rest),part=create(side);
  const center=row.dish?new T.Vector2():row.xy;
  const drift=main.center.clone().sub(body.center).multiplyScalar(body.scale*this.factor).applyQuaternion(attitude);
  const before:Location={body:main,dish:0,xy:center.clone().add(new T.Vector2(drift.x,drift.y)),attitude};
  const moved:Location={body:part,dish:0,xy:new T.Vector2(center.x+Math.min(1.69,(main.radius+part.radius)*this.factor+.18),center.y),attitude};
  const items=arrange(this.state.items.flatMap(i=>i===row?[before,moved]:[i]));
  if(!items)return false;
  const marks=this.state.marks.map(m=>m.body!==body.uid?m:{...m,body:m.part&&chosen.has(m.part)?part.uid:main.uid});
  this.commit({items,marks,selected:keepMain?main.uid:part.uid},"已分离 "+titleFor(part.uid)+" · 原标本保留在 "+titleFor(main.uid));
  return true;
 }
 get uncut(){
  return this.state.items.filter(i=>i.body.mountable&&i.body.deck===this.current?.body.deck);
 }
 join(){
  const rows=this.uncut;
  if(!this.current?.body.deck.assembly||!this.current.body.mountable||rows.length<2)return false;
  const first=rows[0],{deck,scale}=first.body;
  const surfaces=rows.flatMap(r=>r.body.surfaces);
  const ids=rows.flatMap(r=>r.body.parts);
  if(new Set(ids).size!==ids.length)return false;
  const records=new Map(rows.flatMap(r=>[...r.body.records]));
  const body=Fragment.assemble(deck,this.nextId++,scale,surfaces,records);
  const joined:Location={body,attitude:first.attitude,xy:first.dish?new T.Vector2():first.xy,dish:0};
  const items=arrange(this.state.items.flatMap(i=>i===first?[joined]:rows.includes(i)?[]:[i]));
  if(!items)return false;
  const marks=this.state.marks.map(m=>rows.some(r=>r.body.uid===m.body)?{...m,body:body.uid}:m);
  this.commit({items,marks,selected:body.uid},"已按模型原位组合 · 取下的组织仍独立保留");
  return true;
 }
 mark(local:T.Vector3,caption:string,part?:string){
  const next={uid:this.markId++,body:this.state.selected,local:local.clone(),caption,
   ...(part&&this.current.body.parts.includes(part)?{part}:{})};
  this.commit({marks:[...this.state.marks,next]},"已在表面标记");return next.uid;
 }
 rename(uid:number,next:string){
  const label=next.trim().slice(0,32);
  if(!label)return;
  this.commit({marks:this.state.marks.map(m=>m.uid===uid?{...m,caption:label}:m)},"已更新标记");
 }
 erase(uid?:number){
  this.commit({marks:uid===undefined?[]:this.state.marks.filter(m=>m.uid!==uid)},"已移除标记");
 }
 remove(){
  if(this.state.items.length<2)return;
  const items=this.state.items.filter(i=>i!==this.current),packed=arrange(items);
  if(!packed)return;
  this.commit({items:packed,marks:this.state.marks.filter(m=>m.body!==this.state.selected),selected:items[0].body.uid},"已移走样品");
 }
 // A bounded sample and its matching pocket are a single edit. Both
 // carry their exact native clipping history through any later cuts.
 // Leave the retained side in its original orientation. Only pieces
 // removed from this one member are lifted onto the pad. An earlier
 // marker on an adjacent organ must not follow a coincident cutting ray.
 private mounted(row:Location,left:Fragment,loose:Location[],owner:(p:T.Vector3)=>number,kind:string){
  if(!this.state.items.includes(row))return false;
  const core=row.body.replace(left);
  const anchor={...row,body:core};
  const drift=core.center.clone().sub(row.body.center).multiplyScalar(row.body.scale*this.factor).applyQuaternion(row.attitude);
  if(!row.dish)anchor.xy=row.xy.clone().add(new T.Vector2(drift.x,drift.y));
  const items=arrange(this.state.items.flatMap(i=>i===row?[anchor,...loose]:[i]));
  if(!items)return false;
  const key=left.parts[0];
  const marks=this.state.marks.map(m=>m.body===core.uid&&m.part===key?{...m,body:owner(m.local)}:m);
  const titles=loose.map(t=>titleFor(t.body.uid)).join("、");
  this.commit({items,marks,selected:core.uid},"已原位"+kind+" · "+titles+" 已放在托盘上");
  return true;
 }
 // The two walls of a local opening remain part of the same sample.
 // A discarded sliver is represented by a null positive child in the
 // normal save recipe. No new specimen, virtual dish, or pointer path.
 async incise(cell:WindowCell|CurvedPath,compact:boolean,progress:(i:number,n:number)=>void=()=>{},
              signal:AbortSignal=new AbortController().signal,member?:string):Promise<"ok"|"mark"|"miss"|"limit">{
  const row=this.current,body=row?.body.member(member);
  if(!row||!body||signal.aborted)return "miss";
  // Own the normalized, immutable rest coordinates for the entire job.
  // A curve has one negative branch even though it spans many cells.
  const curve="recipe" in cell?restoreCurvedPath(cell.recipe):undefined;
  const region="recipe" in cell?[]:cell.map(p=>p.clone().normalize());
  if(!curve&&(region.length!==9||!region.every(p=>Number.isFinite(p.constant+p.normal.lengthSq()))))return "miss";
  const cuts=curve?.cells??[region];
  if(!this.fitsEdit(row.body,member,cuts.length))return "limit";
  // A repeated live stroke adds no material change. Stored routes
  // still pass directly through deck.carve during reconstruction.
  if(curve&&cuts.every(c=>body.holes.some(h=>h.length===c.length&&
    c.every(f=>h.some(p=>samePlane(p,f))))))return "miss";
  if(this.state.marks.some(m=>m.body===row.body.uid&&(!member||!m.part||m.part===member)&&
    cuts.some(c=>c.every(f=>f.distanceToPoint(m.local)>=0))))return "mark";
  const original=this.state;
  const pair=curve?undefined:await body.deck.sample(body.surfaces,body.constraints,body.holes,region,compact,progress,signal);
  const remainder=curve?await body.deck.carve(body.surfaces,body.constraints,body.holes,curve,compact,progress,signal):pair?.remainder;
  if(!remainder)return "miss";
  let accepted=false;
  try{
   if(signal.aborted||this.state!==original||!remainder.some(s=>s.face))return "miss";
   const route=curve?[...body.route,{planes:region,inside:false,curve}]:body.branch(region,false);
   const shard=new Fragment(body.deck,row.body.uid,remainder,[...body.constraints],body.scale,
     [...body.holes,...cuts],route);
   const result=body===row.body?shard:row.body.replace(shard);
   const shift=result.center.clone().sub(row.body.center).multiplyScalar(row.body.scale*this.factor).applyQuaternion(row.attitude);
   const xy=row.dish?row.xy:row.xy.clone().add(new T.Vector2(shift.x,shift.y));
   const updated={...row,body:result,xy};
   const ordered=original.items.map(t=>t===row?updated:t);
   const items=fits(updated,ordered.filter(t=>t!==updated),boardScale(ordered))?ordered:arrange(ordered);
   if(!items)return "miss";
   this.commit({items},"已局部划开 · 旋转查看切缘，可继续操作");
   accepted=true;return "ok";
  }finally{
   for(const s of pair?.sample??[])s.geometry.dispose();
   if(!accepted)for(const s of remainder)s.geometry.dispose();
  }
 }
 async sample(cell:WindowCell,compact:boolean,progress:(i:number,n:number)=>void=()=>{},
              signal:AbortSignal=new AbortController().signal,member?:string){
  const selected=this.current,body=selected?.body.member(member);
  if(!body||cell.length<4||cell.length>9||signal.aborted||!this.fitsEdit(selected.body,member,1,1))return false;
  const {attitude}=selected;
  const region=cell.map(p=>p.clone().normalize());
  if(!region.every(p=>Number.isFinite(p.constant+p.normal.lengthSq())))return false;
  const pair=await body.deck.sample(body.surfaces,body.constraints,body.holes,region,compact,progress,signal);
  if(!pair)return false;
  let accepted=false;
  try{
   if(signal.aborted||!this.state.items.includes(selected))return false;
   const chunk=new Fragment(body.deck,this.nextId++,pair.sample,[...body.constraints,...region],body.scale,body.holes,body.branch(region,true));
   const core=new Fragment(body.deck,this.nextId++,pair.remainder,[...body.constraints],body.scale,[...body.holes,region],body.branch(region,false));
   const normal=region[region.length-1].normal.clone().applyQuaternion(attitude);
   const orient=(dir:T.Vector3)=>new T.Quaternion().setFromUnitVectors(dir,up).multiply(attitude);
   const pivot=selected.dish?new T.Vector2():selected.xy.clone();
   const spacing=body.deck.assembly?Math.min(1,body.radius*this.factor+.065):1;
   const base:Location={body:core,dish:0,xy:pivot.clone().add(new T.Vector2(-.85*spacing,0)),attitude:orient(normal)};
   const lifted:Location={body:chunk,dish:0,xy:pivot.clone().add(new T.Vector2(1.19*spacing,0)),attitude:orient(normal.clone().negate())};
   if(body!==selected.body){
    accepted=this.mounted(selected,core,[lifted],p=>region.every(f=>f.distanceToPoint(p)>=0)?chunk.uid:body.uid,"取块");
    return accepted;
   }
   const items=arrange(this.state.items.flatMap(i=>i===selected?[base,lifted]:[i]));
   if(!items)return false;
   const marks=this.state.marks.map(m=>m.body!==body.uid?m:
    {...m,body:region.every(p=>p.distanceToPoint(m.local)>=0)?chunk.uid:core.uid});
   this.commit({items,marks,selected:chunk.uid},
    "已取出 "+titleFor(chunk.uid)+" 并翻面 · "+titleFor(core.uid)+" 保留取样位置");
   accepted=true;return true;
  }finally{
   if(!accepted)for(const s of [...pair.sample,...pair.remainder])s.geometry.dispose();
  }
 }
 // Two parallel sections are one atomic sampling operation. Only commit
 // after both complete contours and the placement of all three parts fit.
 async slab(at:T.Plane,width:number,compact:boolean,member?:string){
  const item=this.current,body=item?.body.member(member);
  if(!body||!Number.isFinite(width)||width<=0||!this.fitsEdit(item.body,member,2,2))return false;
  const {attitude}=item;
  const first=at.clone(),second=at.clone();
  first.constant+=width*.5;second.constant-=width*.5;
  const a=await body.deck.divide(body.surfaces,body.constraints,first,compact,body.holes);
  if(!a)return false;
  let committed=false;
  const dispose=[...a.negative];
  try{
   const cuts=[...body.constraints,first];
   const b=await body.deck.divide(a.positive,cuts,second,compact,body.holes);
   if(!b)return false;
   dispose.push(...b.negative,...b.positive);
   const lower=new Fragment(body.deck,this.nextId++,a.negative,[...body.constraints,first.clone().negate()],body.scale,body.holes,body.branch([first],false));
   const mid=new Fragment(body.deck,this.nextId++,b.negative,[...cuts,second.clone().negate()],body.scale,body.holes,[...body.branch([first],true),{planes:[second],inside:false}]);
   const upper=new Fragment(body.deck,this.nextId++,b.positive,[...cuts,second],body.scale,body.holes,[...body.branch([first],true),{planes:[second],inside:true}]);
   const head=at.normal.clone().applyQuaternion(attitude);
   const spacing=body.deck.assembly?Math.min(1,body.radius*this.factor+.065):1;
   const origin=spacing<1&&!item.dish?item.xy:new T.Vector2();
   const place=(chunk:Fragment,x:number,y:number,normal:T.Vector3):Location=>({
    body:chunk,dish:0,xy:new T.Vector2(x*spacing,y*spacing).add(origin),
    attitude:new T.Quaternion().setFromUnitVectors(normal,up).multiply(attitude)
   });
   const group=[place(lower,-1.42,1.26,head),place(mid,0,-1.31,head),place(upper,1.42,1.26,head.clone().negate())];
   if(!this.state.items.includes(item))return false;
   if(body!==item.body){
    committed=this.mounted(item,lower,group.slice(1),p=>first.distanceToPoint(p)<0?body.uid:second.distanceToPoint(p)>0?upper.uid:mid.uid,"取片");
    return committed;
   }
   const items=arrange(this.state.items.flatMap(i=>i===item?group:[i]));
   if(!items)return false;
   const marks=this.state.marks.map(m=>m.body!==body.uid?m:{...m,body:
    first.distanceToPoint(m.local)<0?lower.uid:second.distanceToPoint(m.local)>0?upper.uid:mid.uid});
   this.commit({items,marks,selected:mid.uid},"已取出 "+titleFor(mid.uid)+" 薄片，翻面可查看另一侧");
   committed=true;return true;
  }finally{
   for(const s of a.positive)s.geometry.dispose();
   if(!committed)for(const s of dispose)s.geometry.dispose();
  }
 }
 async cut(plane:T.Plane,compact:boolean,selected=this.current,member?:string){
  const body=selected?.body.member(member);
  if(!body||!this.fitsEdit(selected.body,member,1,1))return false;
  const {attitude}=selected;
  const split=await body.deck.divide(body.surfaces,body.constraints,plane,compact,body.holes);
  if(!split)return false;
  const span=body.deck.assembly?Math.min(1.27,body.radius*this.factor+.064):1.27;
  function slice(piece:Fragment,positive:boolean){
   const outer=plane.normal.clone().multiplyScalar(positive?-1:1).applyQuaternion(attitude);
   const pointing=new T.Quaternion().setFromUnitVectors(outer,up).multiply(attitude);
   const xy=selected.dish?new T.Vector2():selected.xy.clone();
   xy.x+=positive?-span:span;
   return {body:piece,attitude:pointing,dish:0 as const,xy};
  }
  const left=slice(new Fragment(body.deck,this.nextId++,split.positive,[...body.constraints,plane.clone()],body.scale,body.holes,body.branch([plane.clone()],true)),true);
  const right=slice(new Fragment(body.deck,this.nextId++,split.negative,[...body.constraints,plane.clone().negate()],body.scale,body.holes,body.branch([plane.clone()],false)),false);
  if(body!==selected.body){
   let accepted=false;
   try{
    accepted=this.mounted(selected,right.body,[left],p=>plane.distanceToPoint(p)>=0?left.body.uid:body.uid,"切开");
    return accepted;
   }finally{if(!accepted){left.body.free();right.body.free()}}
  }
  const rows=this.state.items.flatMap(i=>i.body===body?[left,right]:[i]);
  const items=arrange(rows);
  if(!items||!this.state.items.includes(selected)){
   left.body.free();right.body.free();return false;
  }
  const marks=this.state.marks.map(m=>m.body!==body.uid?m:
    {...m,body:(plane.distanceToPoint(m.local)>=0?left:right).body.uid});
  this.commit({items,marks,selected:left.body.uid},"已分为 "+titleFor(left.body.uid)+" 和 "+titleFor(right.body.uid)+"，可选择任意一块再切");
  return true;
 }
 dispose(){
  const released=new Set<T.BufferGeometry>();
  for(const b of this.bodies)b.free(released);
  for(const deck of this.decks)deck.dispose();
  this.root.clear();this.decks.clear();this.bodies.clear();this.past=[];this.future=[];
  this.state={items:[],marks:[],selected:0,message:""};
 }
}
