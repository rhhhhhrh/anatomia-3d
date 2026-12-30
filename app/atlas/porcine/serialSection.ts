import * as T from "three";
import {splitShellGeometry} from "../sectionGeometry";

export type Surface={
  geometry:T.BufferGeometry;
  material:T.Material;
  label:string;
  region?:(point:T.Vector3)=>string;
  primary?:boolean;
  face?:boolean;
  id?:string;
  order?:number;
  /** For a coincident later cut, which half owns this existing wall? */
  wallInward?:T.Vector3;
  /** Outward-facing, unraised datum of an atlas cut, in rest coordinates. */
  reliefPlane?:T.Plane;
};
type Piece={positive:Surface[];negative:Surface[]};

function unit(plane:T.Plane){
  const length=plane.normal.length();
  if(!(length>0)||!Number.isFinite(length)||!Number.isFinite(plane.constant/length))return;
  return plane.clone().normalize();
}

// Work on the active triangles only. A vertex outside drawRange, or a
// remote island on the other side of an empty gap, cannot establish a cut.
function extent(g:T.BufferGeometry,plane:T.Plane){
  const p=g.attributes.position,index=g.index;
  if(!p||p.itemSize!==3)return;
  const start=g.drawRange.start,end=Math.min(index?.count??p.count,start+g.drawRange.count);
  if(!Number.isInteger(start)||start<0||!Number.isInteger(end)||end<start||(end-start)%3)return;
  const {x,y,z}=plane.normal,h=plane.constant;
  let low=Infinity,high=-Infinity,magnitude=1;
  for(let j=start;j<end;j++){
    const i=index?index.getX(j):j;
    if(i<0||i>=p.count||!Number.isInteger(i))return;
    const a=x*p.getX(i),b=y*p.getY(i),c=z*p.getZ(i),d=a+b+c+h;
    if(!Number.isFinite(d))return;
    if(d<low)low=d;
    if(d>high)high=d;
    magnitude=Math.max(magnitude,Math.abs(a),Math.abs(b),Math.abs(c));
  }
  // Only use this tolerance to decide whether there is material on both
  // sides. The actual clipping always uses exact plane distances.
  const eps=Math.max(1e-8,magnitude*(p.array instanceof Float64Array?1e-12:2**-22));
  return {p,index,start,end,low,high,eps};
}
type Extent=NonNullable<ReturnType<typeof extent>>;

function crossing({p,index,start,end,eps}:Extent,plane:T.Plane,seams:Map<string,number>){
  const q=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let j=start;j<end;j+=3){
    a.fromBufferAttribute(p,index?index.getX(j):j);
    b.fromBufferAttribute(p,index?index.getX(j+1):j+1);
    c.fromBufferAttribute(p,index?index.getX(j+2):j+2);
    const x=plane.distanceToPoint(a),y=plane.distanceToPoint(b),z=plane.distanceToPoint(c);
    const low=Math.min(x,y,z),high=Math.max(x,y,z);
    if(low< -eps&&high>eps){
      if(q.subVectors(b,a).cross(c.sub(a)).lengthSq()>0)return true;
      continue;
    }
    if(low>eps||high< -eps)continue;
    // A perfectly aligned cut can run entirely along existing edges.
    // Match positions because independent UV islands need not share indices.
    const onA=Math.abs(x)<=eps,onB=Math.abs(y)<=eps,onC=Math.abs(z)<=eps;
    if(Number(onA)+Number(onB)+Number(onC)!==2)continue;
    const u=onA?a:b,v=onC?c:b;
    if(u.distanceToSquared(v)<=eps*eps)continue;
    const s=u.toArray().join(","),t=v.toArray().join(",");
    const key=s<t?s+"|"+t:t+"|"+s,side=high>eps?1:-1;
    if(seams.get(key)===-side)return true;
    seams.set(key,side);
  }
  return false;
}

// Rounding an edge hit back to GLB precision can land it on an endpoint.
// Cull only triangles with exactly zero area at the stored precision. Keep
// every nonzero sliver, the original winding and material-group offsets.
export function prune(g:T.BufferGeometry){
  const index=g.index,p=g.attributes.position,start=g.drawRange.start;
  const end=Math.min(index?.count??p.count,start+g.drawRange.count);
  const removed:number[]=[];
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let i=start;i<end;i+=3){
    a.fromBufferAttribute(p,index?index.getX(i):i);
    b.fromBufferAttribute(p,index?index.getX(i+1):i+1).sub(a);
    c.fromBufferAttribute(p,index?index.getX(i+2):i+2).sub(a);
    if(b.cross(c).lengthSq()===0)removed.push(i);
  }
  const count=end-start-3*removed.length;
  if(!count||!removed.length)return count>0;
  const clean=p.count>65535?new Uint32Array(count):new Uint16Array(count);
  for(let i=start,j=0,k=0;i<end;i+=3){
    if(i===removed[k]){k++;continue}
    for(let q=i;q<i+3;q++)clean[j++]=index?index.getX(q):q;
  }
  const offset=(i:number)=>{
    const edge=Math.min(end,Math.max(start,i));
    let moved=edge-start;
    for(const j of removed){if(j>=edge)break;moved-=3}
    return moved;
  };
  const groups=g.groups.slice();
  g.clearGroups();
  for(const group of groups){
    const from=offset(group.start),to=offset(group.start+group.count);
    if(to>from)g.addGroup(from,to-from,group.materialIndex);
  }
  g.setIndex(new T.BufferAttribute(clean,1));
  g.setDrawRange(0,count);
  return true;
}

// A cap can be porous and need not be planar. An edge or a vertical
// lining alone has no footprint across the new plane and cannot close it.
export function hasFootprint(g:T.BufferGeometry,normal:T.Vector3){
  const p=g.attributes.position,index=g.index,start=g.drawRange.start;
  const end=Math.min(index?.count??p.count,start+g.drawRange.count);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let i=start;i<end;i+=3){
    a.fromBufferAttribute(p,index?index.getX(i):i);
    b.fromBufferAttribute(p,index?index.getX(i+1):i+1).sub(a);
    c.fromBufferAttribute(p,index?index.getX(i+2):i+2).sub(a);
    if(Math.abs(b.cross(c).dot(normal))>1e-12)return true;
  }
  return false;
}

/**
 * All inputs stay in the original specimen frame. surfaces has already
 * been clipped to the current piece. Its previous caps are just meshes.
 * Both new faces come from the caller's whole-specimen section, including
 * holes and branch walls, so no polygon fan is generated across an opening.
 * Every returned geometry is exclusively owned by the new piece. Materials,
 * region lookups and other metadata retain their identity.
 */
export function bisect(surfaces:readonly Surface[],restrictions:readonly T.Plane[],plane:T.Plane,
  positiveFaces:readonly Surface[],negativeFaces:readonly Surface[]):Piece|undefined{
  const cut=unit(plane);
  if(!cut||!surfaces.length||!positiveFaces.length||!negativeFaces.length)return;
  const section=cut;
  const limits:T.Plane[]=[];
  for(const restriction of restrictions){
    const p=unit(restriction);
    if(!p)return;
    limits.push(p);
  }
  const positive:Surface[]=[],negative:Surface[]=[],seams=new Map<string,number>();
  const pending=new Set<T.BufferGeometry>();
  function own(g:T.BufferGeometry){pending.add(g);return g}
  function discard(g:T.BufferGeometry){if(pending.delete(g))g.dispose()}
  function append(item:Surface,g:T.BufferGeometry,target:Surface[]){
    if(!prune(g)){discard(g);return}
    target.push({...item,geometry:g});
  }
  function insert(faces:readonly Surface[],target:Surface[]){
    let covered=false;
    nextFace: for(const face of faces){
      let g=face.geometry;
      for(const p of limits){
        const bounds=extent(g,p);
        if(!bounds)return false;
        if(bounds.high<0){discard(g);continue nextFace}
        if(bounds.low>=0)continue;
        const split=splitShellGeometry(g,p);
        if(!split)return false;
        discard(g);
        g=own(split.positive);
        split.negative.dispose();
      }
      if(!limits.length&&!extent(g,section))return false;
      if(!covered)covered=hasFootprint(g,section.normal);
      const wallInward=section.normal.clone().multiplyScalar(target===positive?1:-1);
      append({...face,wallInward},g===face.geometry?own(g.clone()):g,target);
    }
    return covered;
  }
  try{
    let above=false,below=false,intersects=false;
    for(const s of surfaces){
      const bounds=extent(s.geometry,cut);
      if(!bounds)return;
      const {low,high,eps}=bounds;
      if(low>high)continue;
      // The old wall already closes one piece. The matching area was
      // removed from both new caps before this cut. Float rounding can
      // otherwise classify the floor as an arbitrary set of tiny slivers.
      if(s.wallInward&&low>=-eps&&high<=eps){
        const alignment=cut.normal.dot(s.wallInward);
        if(Math.abs(alignment)>1-1e-10){
          append(s,own(s.geometry.clone()),alignment>0?positive:negative);
          continue;
        }
      }
      above||=high>eps;
      below||=low< -eps;
      if(!intersects&&low<=eps&&high>=-eps)intersects=crossing(bounds,cut,seams);
      if(low>=0||high<=0){
        append(s,own(s.geometry.clone()),low>=0?positive:negative);
      }else{
        const split=splitShellGeometry(s.geometry,cut);
        if(!split)return;
        append(s,own(split.positive),positive);
        append(s,own(split.negative),negative);
      }
    }
    if(!above||!below||!intersects||!positive.length||!negative.length)return;
    if(!insert(positiveFaces,positive)||!insert(negativeFaces,negative))return;
    pending.clear();
    return {positive,negative};
  }finally{
    for(const g of pending)g.dispose();
  }
}
