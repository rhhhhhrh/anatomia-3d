import * as T from "three";
import {cavityContours} from "../sectionGeometry";
import {mottle} from "./eyeFinish";
import {carpTissue,filletTint} from "./carpMuscle";

type Edge={x:number;y:number;end:number;top:number;dir:number;layer:number};
type Interval={lo:number;hi:number;layer:number};
type Strip={left:Interval;right:Interval};
type Column={x:number;cuts:Set<number>;sorted?:number[];keys:Map<number,number>[]};
const at=(e:Edge,x:number)=>x===e.x?e.y:x===e.end?e.top:e.y+(e.top-e.y)*((x-e.x)/(e.end-e.x));

// Use the validated, directed intersection before triangulation. Tiny
// ears near a scale root can collapse when a triangulated patch is
// uploaded to Float32 before the union. Project along the largest normal.
function outline(g:T.BufferGeometry,plane:T.Plane,u:number,v:number,sign:number,layer:number,out:Edge[]){
 const contour=cavityContours(g,plane,[]);
 if(!contour)return false;
 const {origin:o,u:a,v:b}=contour.slice;
 const coord=(p:T.Vector2,k:number)=>o.getComponent(k)+a.getComponent(k)*p.x+b.getComponent(k)*p.y;
 for(const [p,q] of contour.contours[0]){
  const x=coord(p,u),y=coord(p,v),end=coord(q,u),top=coord(q,v);
  // The edge of the retained shell winds opposite its closing cap.
  if(x<end)out.push({x,end,y,top,dir:-sign,layer});
  if(x>end)out.push({x:end,end:x,y:top,top:y,dir:sign,layer});
 }
 return true;
}

// Every endpoint and every crossing is a sweep event. Between events
// the boundaries are straight lines with invariant vertical order.
function events(edges:Edge[]){
 edges.sort((a,b)=>a.x-b.x);
 const xs=new Set<number>();
 let active:Edge[]=[];
 for(const e of edges){
  xs.add(e.x);xs.add(e.end);
  active=active.filter(k=>k.end>e.x);
  for(const k of active){
   const end=Math.min(e.end,k.end),a=e.y-at(k,e.x),b=at(e,end)-at(k,end);
   if(a*b<0)xs.add(e.x+(end-e.x)*a/(a-b));
  }
  active.push(e);
 }
 return Array.from(xs).sort((a,b)=>a-b);
}

function strips(edges:Edge[],a:number,b:number){
 const mid=(a+b)*.5,depth=[0,0],rows:Strip[]=[];
 edges.sort((l,r)=>at(l,mid)-at(r,mid)||r.dir-l.dir);
 let bottom:Edge|undefined,layer=-1;
 for(const e of edges){
  depth[e.layer]+=e.dir;
  if(depth[e.layer]<0)return;
  // Scale roots intersect the tissue. Give the wall priority there;
  // exposed laminae keep their own pigment, including detached islands.
  const next=depth[0]?0:depth[1]?1:-1;
  if(next===layer)continue;
  if(bottom&&layer!==-1){
   const section=(x:number)=>({lo:at(bottom!,x),hi:at(e,x),layer});
   rows.push({left:section(a),right:section(b)});
  }
  bottom=e;layer=next;
 }
 if(depth[0]||depth[1])return;
 return rows;
}

function column(x:number):Column{
 return {x:Math.fround(x),cuts:new Set(),keys:[new Map(),new Map()]};
}

// The native flank consists of one removable plate plus hundreds of
// intersecting scale shells. A parity fill would carve holes at their
// roots. Concatenating the caps would leave coplanar, flickering faces.
export function scaleSection(parts:T.BufferGeometry[],wall:T.BufferGeometry,plane:T.Plane,bounds?:readonly T.Plane[]){
 const normal=plane.normal.clone().normalize().negate(),n=normal.toArray();
 const w=Math.abs(n[0])>=Math.max(Math.abs(n[1]),Math.abs(n[2]))?0:Math.abs(n[1])>=Math.abs(n[2])?1:2;
 const u=w===0?1:0,v=3-w-u,sign=Math.sign(w===1?-n[w]:n[w]);
 const offset=plane.constant/plane.normal.length();
 const edges:Edge[]=[];
 for(const g of parts)if(!outline(g,plane,u,v,sign,g===wall?0:1,edges))return;
 const xs=events(edges),columns=xs.map(column);
 const slabs:Strip[][]=[];
 let j=0,active:Edge[]=[],area=0;
 for(let i=0;i+1<xs.length;i++){
  const a=xs[i],b=xs[i+1];
  active=active.filter(e=>e.end>a);
  while(j<edges.length&&edges[j].x<=a)active.push(edges[j++]);
  const rows=strips(active,a,b);
  if(!rows)return;
  slabs.push(rows);
  for(const {left:l,right:r} of rows){
   area+=(b-a)*.5*(l.hi-l.lo+r.hi-r.lo);
   columns[i].cuts.add(Math.fround(l.lo)).add(Math.fround(l.hi));
   columns[i+1].cuts.add(Math.fround(r.lo)).add(Math.fround(r.hi));
  }
 }
 const xyz:number[]=[],normals:number[]=[],colors:number[]=[],index:number[]=[],muscle:number[]=[];
 const pigments=[filletTint(),new T.Color(0xc9baa0)];
 const point=new T.Vector3();
 function vertex(c:Column,y:number,layer:number){
  const known=c.keys[layer].get(y);
  if(known!==undefined)return known;
  const x=c.x,z=Math.fround((offset-x*n[u]-y*n[v])/n[w]);
  point.setComponent(u,x).setComponent(v,y).setComponent(w,z);
  const id=muscle.length;
  muscle.push(layer?0:255);
  xyz.push(point.x,point.y,point.z);c.keys[layer].set(y,id);
  return id;
 }
 // Both slabs meeting a column must have the same intermediate vertices
 // even when a new island begins halfway up its neighbour's side.
 function side(c:Column,row:Interval){
  const a=Math.fround(row.lo),b=Math.fround(row.hi);
  // Both neighbouring slabs use the same sorted event column.
  const cuts=c.sorted??=Array.from(c.cuts).sort((p,q)=>p-q),ids:number[]=[];
  for(const y of cuts){
   if(y<a)continue;
   if(y>b)break;
   ids.push(vertex(c,y,row.layer));
  }
  return ids;
 }
 const p=new T.Vector3(),q=new T.Vector3(),r=new T.Vector3();
 let stored=0;
 function triangle(a:number,b:number,c:number){
  p.fromArray(xyz,a*3);q.fromArray(xyz,b*3).sub(p);r.fromArray(xyz,c*3).sub(p);
  const d=sign*q.cross(r).dot(normal);
  if(!(d>0))return;
  stored+=d*.5;
  if(sign===1)index.push(a,b,c);else index.push(a,c,b);
 }
 for(const [i,rows] of slabs.entries()){
  if(columns[i].x===columns[i+1].x)continue;
  for(const row of rows){
   const l=side(columns[i],row.left),r=side(columns[i+1],row.right);
   if(!l.length||!r.length)return;
   for(let k=1;k<l.length;k++)triangle(l[k-1],r[0],l[k]);
   for(let k=1;k<r.length;k++)triangle(l[l.length-1],r[k-1],r[k]);
  }
 }
 if(!index.length||!(area>0)||Math.abs(stored*Math.abs(n[w])-area)>area*.001)return;
 // Validate the entire section above. Compact only triangles wholly
 // outside one outer plane, then shade the surviving vertices. The
 // original vertex order and all edges crossing a bound are retained.
 if(bounds?.length){
  const bits=new Uint32Array(muscle.length),used=new Uint32Array(muscle.length);
  for(let i=0;i<bits.length;i++){
   point.fromArray(xyz,3*i);
   for(let j=0;j<bounds.length&&j<30;j++){
    const b=bounds[j],n=b.normal;
    const scale=Math.abs(n.x*point.x)+Math.abs(n.y*point.y)+Math.abs(n.z*point.z)+Math.abs(b.constant);
    if(b.distanceToPoint(point)< -(2**-21)*Math.max(1,scale))bits[i]|=1<<j;
   }
  }
  let count=0;
  for(let i=0;i<index.length;i+=3){
   const a=index[i],b=index[i+1],c=index[i+2];
   if(bits[a]&bits[b]&bits[c])continue;
   used[a]=used[b]=used[c]=1;index[count++]=a;index[count++]=b;index[count++]=c;
  }
  if(!count)return null;
  index.length=count;count=0;
  for(let i=0;i<used.length;i++)if(used[i]){
   for(let j=0;j<3;j++)xyz[3*count+j]=xyz[3*i+j];
   muscle[count]=muscle[i];used[i]=count++;
  }
  muscle.length=count;xyz.length=3*count;
  for(let j=0;j<index.length;j++)index[j]=used[index[j]];
 }
 for(let i=0;i<muscle.length;i++){
  const s=xyz[3*i],t=xyz[3*i+1],r=xyz[3*i+2],layer=muscle[i]?0:1,base=pigments[layer];
  if(!layer)carpTissue(s,t,r,base);
  const grain=mottle(.124*s,.166*t,.21*r),stripe=mottle(.115*s-.14*t,.6*t,.8*r);
  const tone=.96+.098*grain+.073*stripe;
  colors.push(base.r*(tone+.034*grain),base.g*tone,base.b*(tone-.044*grain));
  normals.push(...n);
 }
 const result=new T.BufferGeometry();
 result.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 result.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
 result.setAttribute("color",new T.Float32BufferAttribute(colors,3));
 result.setAttribute("flankTissue",new T.Uint8BufferAttribute(muscle,1,true));
 result.setIndex(index);
 return result;
}
