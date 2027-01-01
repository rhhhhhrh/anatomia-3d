import * as T from "three";
import {hasFootprint,prune,type Surface} from "./serialSection";

/** Inward-facing planes in the specimen's rest coordinates, including the floor. */
export type WindowCell=readonly T.Plane[];
type Pair={positive:readonly Surface[];negative:readonly Surface[]};
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
type Polygon=number[];
type EdgeHit={a:number;b:number;t:number;point:T.Vector3};
type Boundary={plane:T.Plane;edges:Map<number,number>};
type Mask={sides:Boundary[];outside:Uint32Array;positive?:Uint32Array};
type Coverage={above:number;below:number;exclude:number;walls:WindowCell[][]};

function validPlanes(planes:WindowCell){
 return planes.every(p=>p.normal.lengthSq()>0&&Number.isFinite(p.normal.lengthSq())&&Number.isFinite(p.constant));
}
function validCell(cell:WindowCell){
 return cell.length>=4&&cell.length<=9&&validPlanes(cell)&&
   !cell.some((p,i)=>cell.some((q,j)=>j<i&&samePlane(p,q)));
}
export function samePlane(a:T.Plane,b:T.Plane){
 return a.normal.distanceToSquared(b.normal)<1e-16&&
   Math.abs(a.constant-b.constant)<Math.max(1,Math.abs(a.constant),Math.abs(b.constant))*2**-23;
}

// Share crossings between adjacent indexed triangles. Keep recipes in
// double precision until the final upload, including intersections made
// by clipping a previously clipped edge. UV seams retain separate indices.
class Vertices{
 readonly extra:EdgeHit[]=[];
 readonly p:Attribute;
 readonly precision:number;
 constructor(readonly source:T.BufferGeometry){
   this.p=source.attributes.position;
   this.precision=this.p.array instanceof Float64Array?1e-13:2**-23;
 }
 point(id:number,out:T.Vector3){
   return id<this.p.count?out.fromBufferAttribute(this.p,id):out.copy(this.extra[id-this.p.count].point);
 }
 distance(p:T.Plane,v:T.Vector3){
   const x=p.normal.x*v.x,y=p.normal.y*v.y,z=p.normal.z*v.z,d=x+y+z+p.constant;
   // Coincident previous surfaces can be a float ULP off their plane.
   return Math.abs(d)<=this.precision*Math.max(1,Math.abs(x)+Math.abs(y)+Math.abs(z)+Math.abs(p.constant))?0:d;
 }
 intersect(side:Boundary,a:number,b:number,x:number,y:number):number{
   if(a>b)return this.intersect(side,b,a,y,x);
   const key=b*(b+1)/2+a;
   let id=side.edges.get(key);
   if(id===undefined){
     const t=x/(x-y);
     const point=this.point(a,new T.Vector3()).lerp(this.point(b,new T.Vector3()),t);
     id=this.p.count+this.extra.length;
     this.extra.push({a,b,t,point});
     side.edges.set(key,id);
   }
   return id;
 }
 // Each mask is evaluated per vertex. Most triangles are either fully
 // kept or fully rejected and require no new point or polygon allocation.
 mask(planes:WindowCell,coverage?:Coverage):Mask{
   const sides=planes.map(plane=>({plane,edges:new Map<number,number>()}));
   const outside=new Uint32Array(this.p.count),q=new T.Vector3();
   const positive=coverage?new Uint32Array(this.p.count):undefined;
   for(let i=0;i<this.p.count;i++){
     q.fromBufferAttribute(this.p,i);
     if(!Number.isFinite(q.x+q.y+q.z))throw Error("non-finite vertex");
     let above=0,below=0;
     for(let j=0;j<planes.length;j++){
       const d=this.distance(planes[j],q);
       if(d<0)below|=1<<j;
       else if(d>0)above|=1<<j;
     }
     outside[i]=below;
     if(positive)positive[i]=above;
   }
   return {sides,outside,positive};
 }
 attribute(input:Attribute,ids:number[]){
   const width=input.itemSize,half=input instanceof T.Float16BufferAttribute;
   const Kind:T.TypedArrayConstructor=half?Float32Array:input.normalized?
     input.array.constructor as T.TypedArrayConstructor:input.array instanceof Float64Array?Float64Array:Float32Array;
   const out=new T.BufferAttribute(new Kind(ids.length*width),width,input.normalized&&!half);
   out.name=input.name;
   const stride="data" in input?input.data.stride:width,offset="data" in input?input.offset:0;
   const n=this.p.count;
   // Resolve new edge recipes once in dependency order. Deeply overlapping
   // holes can otherwise repeatedly evaluate the same subexpression.
   const values=new Float64Array(this.extra.length*width);
   const component=(id:number,j:number):number=>id>=n?values[(id-n)*width+j]:
     half?T.DataUtils.fromHalfFloat(input.array[id*stride+offset+j]):input.getComponent(id,j);
   for(let i=0;i<this.extra.length;i++){
     const {a,b,t}=this.extra[i];
     for(let j=0;j<width;j++){
       const x=component(a,j);
       values[i*width+j]=x+(component(b,j)-x)*t;
     }
   }
   for(let i=0;i<ids.length;i++){
     const id=ids[i];
     for(let j=0;j<width;j++){
       if(id<n&&!half)out.array[i*width+j]=input.array[id*stride+offset+j];
       else out.setComponent(i,j,component(id,j));
     }
   }
   return out;
 }
}

class Output{
 private table:Uint32Array;
 private hits=new Map<number,number>();
 private ids:number[]=[];
 private indices:number[]=[];
 private offsets?:Uint32Array;
 constructor(private vertices:Vertices,count:number){
   this.table=new Uint32Array(vertices.p.count);
   if(vertices.source.groups.length)this.offsets=new Uint32Array(count/3+1);
 }
 mark(i:number){if(this.offsets)this.offsets[i]=this.indices.length}
 private at(id:number){
   if(id<this.table.length)return (this.table[id]||=this.ids.push(id))-1;
   let target=this.hits.get(id);
   if(target===undefined){target=this.ids.push(id)-1;this.hits.set(id,target)}
   return target;
 }
 triangle(a:number,b:number,c:number){
   this.indices.push(this.at(a),this.at(b),this.at(c));
 }
 polygon(p:Polygon){
   for(let i=2;i<p.length;i++)this.triangle(p[0],p[i-1],p[i]);
 }
 geometry(start:number,end:number){
   if(!this.indices.length)return;
   const source=this.vertices.source;
   const g=new T.BufferGeometry();
   for(const [name,attr] of Object.entries(source.attributes)){
     g.setAttribute(name,this.vertices.attribute(attr,this.ids));
   }
   const morphs:Record<string,T.BufferAttribute[]>={};
   for(const [name,attrs] of Object.entries(source.morphAttributes)){
     if(attrs)morphs[name]=attrs.map(a=>this.vertices.attribute(a,this.ids));
   }
   g.morphAttributes=morphs;g.morphTargetsRelative=source.morphTargetsRelative;
   g.setIndex(this.indices);
   if(this.offsets){
     for(const group of source.groups){
       const from=Math.max(start,group.start),to=Math.min(end,group.start+group.count);
       if(to<=from)continue;
       const a=this.offsets[(from-start)/3],b=this.offsets[(to-start)/3];
       if(b>a)g.addGroup(a,b-a,group.materialIndex);
     }
   }
   if(prune(g))return g;
   g.dispose();
 }
}

// Intersect one *convex polygon* with a batch of half-spaces, saving
// rejected strips only if the entire intersection really has area.
// No fan is built across a cavity and no intermediate plane becomes a cap.
function clip(vertices:Vertices,input:Polygon,batch:Mask,bits:number,reject?:Polygon[]):Polygon|undefined{
 const q=new T.Vector3();
 let poly=input;
 for(let j=0;bits!==0;j++,bits>>>=1){
   if(!(bits&1))continue;
   const side=batch.sides[j];
   const discarded:Polygon=[];
   const next:Polygon=[];
   let below=false,above=false;
   let a=poly[poly.length-1],x=vertices.distance(side.plane,vertices.point(a,q));
   for(const b of poly){
     const y=vertices.distance(side.plane,vertices.point(b,q));
     if((x>0&&y<0)||(x<0&&y>0)){
       const hit=vertices.intersect(side,a,b,x,y);
       next.push(hit);if(reject)discarded.push(hit);
     }
     below||=y<0;above||=y>0;
     if(y>=0)next.push(b);
     if(reject&&y<=0)discarded.push(b);
     a=b;x=y;
   }
   if(!below)continue;
   if(!above||next.length<3)return;
   if(reject&&discarded.length>=3)reject.push(discarded);
   poly=next;
 }
 return poly;
}

function geometry(g:T.BufferGeometry,retain:WindowCell,holes:readonly WindowCell[],coverage?:Coverage){
 const p=g.attributes.position,index=g.index,start=g.drawRange.start;
 if(!p||p.itemSize!==3)throw Error("invalid position");
 const end=Math.min(index?.count??p.count,start+g.drawRange.count);
 if(!Number.isInteger(start)||start<0||!Number.isInteger(end)||end<start||(end-start)%3)throw Error("invalid range");
 const vertices=new Vertices(g);
 const keep:Mask[]=[];
 for(let i=0;i<retain.length;i+=30)keep.push(vertices.mask(retain.slice(i,i+30),coverage));
 const remove=holes.map(h=>vertices.mask(h));
 const mid=new T.Vector3(),point=new T.Vector3();
 const inside=new Output(vertices,end-start),outside=coverage?new Output(vertices,end-start):undefined;
 let n=0;
 next:for(let i=start;i<end;i+=3,n++){
   inside.mark(n);outside?.mark(n);
   const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
   if(!(a>=0&&b>=0&&c>=0&&a<p.count&&b<p.count&&c<p.count)||
     !Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c))throw Error("invalid index");
   let poly:Polygon|undefined;
   let strips:Polygon[]|undefined;
   for(const batch of keep){
     const m=batch.outside,x=m[a],y=m[b],z=m[c],bits=x|y|z;
     if(coverage&&batch.positive){
       const hi=batch.positive,above=hi[a]|hi[b]|hi[c];
       coverage.above|=above;
       coverage.below|=bits;
       const coplanar=coverage.exclude&~(above|bits);
       if(coplanar){
         // Two spatially separate recesses can share a supporting plane
         // but have opposite walls. Identify the old cell by its footprint.
         vertices.point(a,mid).add(vertices.point(b,point)).add(vertices.point(c,point)).multiplyScalar(1/3);
         for(let j=0;j<coverage.walls.length;j++){
           if(!(coplanar&(1<<j)))continue;
           if(coverage.walls[j].some(h=>h.every(side=>vertices.distance(side,mid)>=0))){
             outside!.triangle(a,b,c);
             continue next;
           }
         }
       }
     }
     if(!bits)continue;
     if(x&y&z){outside?.triangle(a,b,c);continue next}
     if(outside)strips=[];
     poly=clip(vertices,poly??[a,b,c],batch,bits,strips);
     if(!poly){outside?.triangle(a,b,c);continue next}
   }
   if(outside&&strips)for(const strip of strips)outside.polygon(strip);
   let pieces:Polygon[]|undefined;
   for(const batch of remove){
     const m=batch.outside,x=m[a],y=m[b],z=m[c],bits=x|y|z;
     if(!bits)continue next;
     if(x&y&z)continue;
     const remaining:Polygon[]=[];
     for(const fragment of pieces??[poly??[a,b,c]]){
       const rejected:Polygon[]=[];
       if(clip(vertices,fragment,batch,bits,rejected))remaining.push(...rejected);
       else remaining.push(fragment);
     }
     if(!remaining.length)continue next;
     pieces=remaining;
   }
   if(pieces)for(const fragment of pieces)inside.polygon(fragment);
   else if(poly)inside.polygon(poly);
   else inside.triangle(a,b,c);
 }
 inside.mark(n);outside?.mark(n);
 return {inside:inside.geometry(start,end),outside:outside?.geometry(start,end)};
}

function trim(faces:readonly Surface[],limits:WindowCell,holes:readonly WindowCell[],out:Surface[],inward?:T.Vector3){
 for(const s of faces){
   const {inside}=geometry(s.geometry,limits,holes);
   if(inside)out.push(inward?{...s,geometry:inside,wallInward:inward.clone()}:{...s,geometry:inside});
 }
}

/** Clip a later section or an attached surface to the same native partition. */
export function subtractWindows(faces:readonly Surface[],holes:readonly WindowCell[],limits:WindowCell=[]):Surface[]{
 const result:Surface[]=[];
 if(!validPlanes(limits)||!holes.every(validCell))return result;
 try{
   trim(faces,limits,holes,result);
   return result;
 }catch{
   for(const s of result)s.geometry.dispose();
   return [];
 }
}

/**
 * The specimen already includes earlier cuts. Only the NEW boundary
 * surfaces start from the complete specimen. The positive side of each
 * supplied section belongs to the sample, the negative to the cutout.
 * All returned geometries are owned exclusively by their new pieces.
 */
export function splitWindow(surfaces:readonly Surface[],limits:WindowCell,holes:readonly WindowCell[],
 cell:WindowCell,faces:readonly Pair[]):{sample:Surface[];remainder:Surface[]}|undefined{
 if(!surfaces.length||!validCell(cell)||faces.length!==cell.length||!validPlanes(limits)||!holes.every(validCell))return;
 const sample:Surface[]=[],remainder:Surface[]=[];
 const coverage:Coverage={above:0,below:0,exclude:0,walls:[]};
 for(let i=0;i<cell.length;i++){
   // A coincident old recess wall belongs to the material *outside*
   // that recess. Adjacent windows keep the shared wall on one part only.
   coverage.walls.push(holes.filter(h=>h.some(p=>samePlane(p,cell[i]))));
   if(coverage.walls[i].length)coverage.exclude|=1<<i;
 }
 let committed=false;
 try{
   for(const s of surfaces){
     const {inside,outside}=geometry(s.geometry,cell,[],coverage);
     if(inside)sample.push({...s,geometry:inside});
     if(outside)remainder.push({...s,geometry:outside});
   }
   if(!sample.length||!remainder.length||coverage.above!==(1<<cell.length)-1)return;
   let closed=false;
   for(let i=0;i<cell.length;i++){
     const plane=cell[i];
     if(!(coverage.below&(1<<i))||limits.some(p=>samePlane(p,plane)))continue;
     const {positive,negative}=faces[i];
     if(!positive.length&&!negative.length)continue;
     const bounds=[...limits,...cell.filter((_,j)=>i!==j)];
     const a=sample.length,b=remainder.length;
     trim(positive,bounds,holes,sample,plane.normal);
     trim(negative,bounds,holes,remainder,plane.normal.clone().negate());
     const left=sample.slice(a).some(s=>hasFootprint(s.geometry,plane.normal));
     const right=remainder.slice(b).some(s=>hasFootprint(s.geometry,plane.normal));
     if(left!==right)return;
     if(!left){
       for(const s of sample.splice(a))s.geometry.dispose();
       for(const s of remainder.splice(b))s.geometry.dispose();
     }else closed=true;
   }
   if(!closed)return;
   committed=true;
   return {sample,remainder};
 }catch{
   return;
 }finally{
   if(!committed)for(const s of [...sample,...remainder])s.geometry.dispose();
 }
}
