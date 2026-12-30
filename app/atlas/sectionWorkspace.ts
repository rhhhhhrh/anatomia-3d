import * as T from "three";
import {surfaceHit} from "./spatialHit";

export type PieceSide="positive"|"negative";
export type WorkspaceMode="view"|"mark"|"move";
export type SurfaceAnchor={mesh:T.Mesh;local:T.Vector3};
export type SurfaceNote=SurfaceAnchor&{id:number;name:string};
export type NoteSummary=Pick<SurfaceNote,"id"|"name">;
export type ScreenNote={id:number;x:number;y:number;left:boolean;compact:boolean};

// Names and coordinates are confined to this specimen and this dialog.
// Undo keeps references to immutable snapshots, not copies of the meshes.
export class SectionNotes{
 private serial=0;
 private history:SurfaceNote[][]=[];
 private notes:SurfaceNote[]=[];
 get list():readonly SurfaceNote[]{return this.notes}
 get canUndo(){return this.history.length>0}
 private write(next:SurfaceNote[]){
   this.history.push(this.notes);if(this.history.length>40)this.history.shift();
   this.notes=next;
 }
 add(hit:SurfaceAnchor,name:string){
   const id=++this.serial;
   this.write([...this.notes,{id,name:name.trim()||"标注 "+id,mesh:hit.mesh,local:hit.local.clone()}]);
   return id;
 }
 rename(id:number,text:string){
   const name=text.trim();
   if(!name||!this.notes.some(n=>n.id===id&&n.name!==name))return;
   this.write(this.notes.map(n=>n.id===id?{...n,name}:n));
 }
 remove(id?:number){
   const next=id===undefined?[]:this.notes.filter(n=>n.id!==id);
   if(next.length!==this.notes.length)this.write(next);
 }
 undo(){this.notes=this.history.pop()??this.notes}
 // Rebind live and undoable marks together before releasing the old buffers.
 // Unavailable cut faces cannot be resurrected by undo after reassembly.
 remap(bind:(n:SurfaceAnchor)=>SurfaceAnchor|undefined){
   const mapped=new Map<number,SurfaceAnchor|undefined>();
   const snapshots:SurfaceNote[][]=[];
   for(const list of [...this.history,this.notes]){
     const next:SurfaceNote[]=[];
     for(const note of list){
       if(!mapped.has(note.id))mapped.set(note.id,bind(note));
       const point=mapped.get(note.id);
       if(point)next.push({...note,...point});
     }
     const previous=snapshots.at(-1);
     if(previous&&previous.length===next.length&&previous.every((n,i)=>n.id===next[i].id&&n.name===next[i].name))continue;
     snapshots.push(next);
   }
   this.notes=snapshots.pop()??[];
   this.history=snapshots;
 }
}

// Split shells use the same specimen coordinate system. Exact intersections
// remain fixed. If the cutter had to use a coarser shell, snap only to the
// nearby surface of the SAME structure, never a different organ or cut lid.
export function anchorOnShell(mesh:T.Mesh,local:T.Vector3):SurfaceAnchor|undefined{
 const g=mesh.geometry,p=g.getAttribute("position"),index=g.getIndex();
 if(!p||!Number.isFinite(local.x+local.y+local.z))return;
 if(!g.boundingBox)g.computeBoundingBox();
 const bounds=g.boundingBox!;
 const tolerance=Math.max(.0005,bounds.getSize(new T.Vector3()).length()*.006);
 if(bounds.distanceToPoint(local)>tolerance)return;
 const tri=new T.Triangle(),nearest=new T.Vector3(),best=new T.Vector3();
 const count=index?.count??p.count;
 let distance=Infinity;
 for(let i=0;i+2<count;i+=3){
   tri.a.fromBufferAttribute(p,index?index.getX(i):i);
   tri.b.fromBufferAttribute(p,index?index.getX(i+1):i+1);
   tri.c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
   tri.closestPointToPoint(local,nearest);
   const d=nearest.distanceToSquared(local);
   if(d<distance){best.copy(nearest);distance=d;if(d<1e-13)break}
 }
 if(distance<=tolerance*tolerance)return {mesh,local:best};
}

// A point is visible only when a second ray through its projection reaches
// that exact piece at the same depth. A back wall of the same mesh can hide
// a marker just as another specimen half can.
export function projectNotes(notes:readonly SurfaceNote[],meshes:T.Mesh[],camera:T.Camera,width:number,height:number){
 const points:ScreenNote[]=[],ray=new T.Raycaster();
 const visible=new Set(meshes);
 for(const note of notes){
   if(!visible.has(note.mesh))continue;
   const world=note.local.clone().applyMatrix4(note.mesh.matrixWorld);
   const p=world.clone().project(camera);
   if(!(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1))continue;
   ray.setFromCamera(new T.Vector2(p.x,p.y),camera);
   const hit=surfaceHit(ray,meshes);
   if(hit?.object!==note.mesh||hit.point.distanceToSquared(world)>1e-6)continue;
   const x=(p.x+1)*width/2,y=(1-p.y)*height/2;
   points.push({id:note.id,x,y,left:x>width*.56,compact:false});
 }
 // Keep the contact point exact. Move or fold its caption when crowded.
 const labels:{x:number;y:number}[]=[];
 const length=Math.min(122,width*.32);
 for(const note of points){
   const fits=(left:boolean)=>{
     const x=note.x+(left?-1:1)*(length*.5+10);
     if(x<length*.5+3||x>width-length*.5-3)return false;
     if(points.some(p=>p!==note&&Math.abs(p.y-note.y)<18&&Math.abs(p.x-x)<length*.5+9))return false;
     if(labels.some(p=>Math.abs(p.y-note.y)<24&&Math.abs(p.x-x)<length+4))return false;
     labels.push({x,y:note.y});return true;
   };
   if(!fits(note.left)){
     if(fits(!note.left))note.left=!note.left;
     else note.compact=true;
   }
 }
 return points;
}

// Work at grab depth, not at the orbit target. Convert the world delta to the
// split parent's axes before translating one independent, rotated group.
export function dragPlane(camera:T.Camera,parent:T.Object3D,hit:T.Vector3,offset:T.Vector3){
 const clip=hit.clone().project(camera);
 const basis=parent.matrixWorld.clone().invert().multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
 const start=clip.clone().applyMatrix4(basis),origin=offset.clone();
 return (dxNdc:number,dyNdc:number)=>{
   const p=clip.clone();p.x+=dxNdc;p.y+=dyNdc;
   return p.applyMatrix4(basis).sub(start).add(origin);
 };
}
