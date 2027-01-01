import * as T from "three";
import {strokeBand} from "./curveBand";
import type {CurvedPath} from "./curvedPath";

type Side=ReturnType<typeof strokeBand>["rows"][number]&{planes:T.Plane[]};
type Triangle=(a:number,b:number,c:number)=>boolean;
type Lerp=(a:number,b:number,t:number)=>number;
const {min,max}=Math,V=T.Vector3;
const distance=(p:T.Plane,f:Float64Array,k:number)=>
 p.normal.x*f[3*k]+p.normal.y*f[3*k+1]+p.normal.z*f[3*k+2]+p.constant;
function disjoint(box:T.Box3,x:number,y:number,z:number,u:number,v:number,w:number){
 return x>box.max.x||u<box.min.x||y>box.max.y||v<box.min.y||z>box.max.z||w<box.min.z;
}

// The nearest point of a bent centreline is not a continuous coordinate.
// In particular a triangle can meet both legs of a U. Partition the native
// triangle by the actual mitre planes, then split each strip at its own
// centre. Outside pieces retain all interpolated skin channels.
export class BendTrace{
 readonly radius:number;
 private readonly strips:Side[];
 private readonly bounds=new T.Box3();
 private readonly side=new V();
 private readonly direction=new V();
 private readonly top=new V();
 private readonly scratch=new V();
 private readonly axes:{side:T.Vector3;direction:T.Vector3;normal:T.Vector3;top:T.Vector3;vertical:T.Vector3};
 constructor(readonly path:CurvedPath,radius:number,readonly reach:number){
  const {normal}=path;
  const band=strokeBand(path,radius);
  this.radius=max(1e-8,band.radius);
  this.strips=band.rows.map(row=>{
   const {s,a,b,box}=row;
   for(const v of [-this.radius,this.radius])for(const h of [-reach,reach]){
    box.expandByPoint(this.scratch.copy(s.a).addScaledVector(a,v).addScaledVector(normal,h));
    box.expandByPoint(this.scratch.copy(s.b).addScaledVector(b,v).addScaledVector(normal,h));
   }
   this.bounds.union(box);
   const span=(d:T.Vector3,r:number)=>[new T.Plane(d,r-s.a.dot(d)),new T.Plane(d.clone().negate(),r+s.a.dot(d))];
   const planes=[s.cell[0],s.cell[1],...span(s.side,this.radius),...span(s.vertical,reach)];
   return {...row,planes};
  });
  this.axes={side:this.side,direction:this.direction,normal,top:this.top,vertical:normal};
 }
 frame(x:number){
  const {path,strips,axes}=this;
  const d=x*path.length;
  let i=0;
  while(i+1<strips.length&&d>strips[i].s.start+strips[i].s.length)i++;
  const {s,a,b}=strips[i],f=T.MathUtils.clamp((d-s.start)/s.length,0,1);
  this.side.lerpVectors(a,b,f).projectOnPlane(path.normal).normalize();
  this.direction.crossVectors(this.side,path.normal);
  this.top.lerpVectors(s.a,s.b,f);
  axes.vertical=s.vertical;
  return axes;
 }
 raster(f:Float64Array,coords:Float32Array,lerp:Lerp,emit:Triangle,draw:Triangle,coarse=false){
  const {strips,bounds,path,radius,reach}=this;
  const epsilon=min(2e-7*path.length,1e-5*radius,1e-5*reach);
  const side=(plane:T.Plane,k:number)=>{
   const d=distance(plane,f,k);
   return Math.abs(d)<=epsilon?0:d;
  };
  const fan=(poly:number[],fn:Triangle)=>{
   for(let k=2;k<poly.length;k++)if(!fn(poly[0],poly[k-1],poly[k]))return false;
   return true;
  };

  // Subdivide along common width and length levels. This keeps the two
  // sides of every contacted edge in agreement even when one triangle
  // spans a bend or only just touches the mitre.
  function stripsOf(poly:number[],axis:number,steps:number):boolean{
   let lo=1,hi=-1;
   for(const k of poly){
    const value=coords[k*3+axis];lo=min(lo,value);hi=max(hi,value);
   }
   const fanOrContinue=(selection:number[])=>selection.length<3||(
    axis===1?stripsOf(selection,0,coarse?10:18):fan(selection,draw));
   let current=poly;
   for(let n=Math.floor(lo*steps+1e-5)+1;n<hi*steps-1e-5;n++){
    // The seam itself belongs to TraceSurface.bisect. It emits both
    // copies and records the contact edges for the lining.
    if(!n&&axis===1)continue;
    const boundary=n/steps,before:number[]=[],after:number[]=[];
    let a=current.at(-1)!;
    const d=(id:number)=>{const s=coords[id*3+axis]-boundary;return Math.abs(s)<1e-6?0:s};
    let da=d(a);
    for(const b of current){
     const db=d(b);
     if(da*db<0){
      const i=min(a,b),j=max(a,b),t=a===i?da/(da-db):db/(db-da);
      const k=lerp(i,j,t);if(k<0)return false;
      for(let h=0;h<3;h++)coords[k*3+h]=coords[i*3+h]+(coords[j*3+h]-coords[i*3+h])*t;
      coords[k*3+axis]=boundary;
      before.push(k);after.push(k);
     }
     if(db<=0)before.push(b);
     if(db>=0)after.push(b);
     a=b;da=db;
    }
    if(!fanOrContinue(before))return false;
    if(after.length<3)return true;
    current=after;
   }
   return fanOrContinue(current);
  }
  // Re-run the remaining strips only for polygons rejected at a boundary.
  // There are at most sixteen strips and a fixed per-mesh vertex budget.
  function visit(poly:number[],start:number):boolean{
   if(poly.length<3)return true;
   let x=Infinity,y=x,z=x,u=-x,v=u,w=u;
   for(const k of poly){
    x=min(x,f[3*k]);y=min(y,f[3*k+1]);z=min(z,f[3*k+2]);
    u=max(u,f[3*k]);v=max(v,f[3*k+1]);w=max(w,f[3*k+2]);
   }
   scan:for(let j=start;j<strips.length;j++){
    const {s,box,planes}=strips[j];
    if(disjoint(box,x,y,z,u,v,w))continue;
    let mask=0;
    for(let m=0;m<planes.length;m++){
     const plane=planes[m];let inside=false,free=false;
     for(const k of poly){
      const d=side(plane,k);if(d<0)free=true;else if(d>0)inside=true;
     }
     if(!inside&&free)continue scan;
     if(free)mask|=1<<m;
    }
    let part=poly;
    for(let m=0;m<planes.length;m++)if(mask&(1<<m)){
     const plane=planes[m],left:number[]=[],out:number[]=[];
     let a=part.at(-1)!,da=side(plane,a);
     for(const b of part){
      const db=side(plane,b);
      if(da*db<0){
       const k=a<b?lerp(a,b,da/(da-db)):lerp(b,a,db/(db-da));
       if(k<0)return false;
       left.push(k);out.push(k);
      }
      if(db>=0)left.push(b);
      if(db<=0)out.push(b);
      a=b;da=db;
     }
     if(!visit(out,j+1))return false;
     if(left.length<3)return true;
     part=left;
    }
    for(const k of part){
     const l=max(0,distance(planes[0],f,k)/s.entryCos),r=max(0,distance(planes[1],f,k)/s.exitCos);
     const dx=f[k*3]-s.a.x,dy=f[k*3+1]-s.a.y,dz=f[k*3+2]-s.a.z;
     const h=s.vertical,b=s.side;
     coords[k*3]=(s.start+s.length*(l/(l+r||1)))/path.length;
     const y=(dx*b.x+dy*b.y+dz*b.z)/radius;
     coords[k*3+1]=Math.abs(y)<1e-6?0:y;
     coords[k*3+2]=(dx*h.x+dy*h.y+dz*h.z)/reach;
    }
    return stripsOf(part,1,coarse?3:5);
   }
   return fan(poly,emit);
  }
  return (a:number,b:number,c:number)=>{
   const i=3*a,j=3*b,k=3*c;
   if(disjoint(bounds,min(f[i],f[j],f[k]),min(f[i+1],f[j+1],f[k+1]),min(f[i+2],f[j+2],f[k+2]),
     max(f[i],f[j],f[k]),max(f[i+1],f[j+1],f[k+1]),max(f[i+2],f[j+2],f[k+2])))return emit(a,b,c);
   return visit([a,b,c],0);
  };
 }
}
