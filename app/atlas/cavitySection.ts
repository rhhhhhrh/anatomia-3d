import * as T from "three";
import {cavityContours,splitSectionGeometry} from "./sectionGeometry";

type Edge={
  from:T.Vector2;to:T.Vector2;group:number;winding:number;
  minX:number;maxX:number;length:number;mid:number;
};

function xAt(edge:Edge,y:number){
  const {from:a,to:b}=edge;
  if(y<=a.y)return a.x;
  if(y>=b.y)return b.x;
  return a.x+(y-a.y)/(b.y-a.y)*(b.x-a.x);
}

// Between successive event heights the ordering of all active lines is fixed.
// Same-chamber intersections are real events. Different chambers may never
// touch or overlap: drawing their union would imply an anatomical connection.
function levels(edges:Edge[],eps:number){
  const events=new Set<number>();
  edges.sort((a,b)=>a.from.y-b.from.y);
  for(let i=0;i<edges.length;i++){
    const a=edges[i];
    events.add(a.from.y);events.add(a.to.y);
    const ax=a.to.x-a.from.x,ay=a.to.y-a.from.y;
    for(let j=i+1;j<edges.length&&edges[j].from.y<=a.to.y+eps;j++){
      const b=edges[j];
      if(b.maxX<a.minX-eps||b.minX>a.maxX+eps)continue;
      if(a.from===b.from||a.to===b.to||a.from===b.to||a.to===b.from)continue;
      const bx=b.to.x-b.from.x,by=b.to.y-b.from.y;
      const dx=b.from.x-a.from.x,dy=b.from.y-a.from.y,det=ax*by-ay*bx;
      if(Math.abs(det)<=Number.EPSILON*16*a.length*b.length){
        // Overlapping coincident segments have no reliable event ordering.
        if(Math.abs(dx*ay-dy*ax)<=eps*a.length)return;
        continue;
      }
      const t=(dx*by-dy*bx)/det,u=(dx*ay-dy*ax)/det;
      if(t< -eps/a.length||t>1+eps/a.length||u< -eps/b.length||u>1+eps/b.length)continue;
      if(a.group!==b.group)return;
      if(t>0&&t<1&&u>0&&u<1)events.add(a.from.y+t*ay);
    }
  }
  const sorted=[...events].sort((a,b)=>a-b);
  return sorted.filter((y,i)=>i===0||y-sorted[i-1]>eps);
}

/**
 * Optional myocardial section. Subtract oriented cavity shells in the same
 * local coordinates. Never use an unverified ring or merge touching chambers.
 * Self-overlap within ONE cavity uses non-zero winding so that the overlap
 * remains empty instead of producing a spurious island of tissue.
 */
export function buildCavitySection(geometry:T.BufferGeometry,plane:T.Plane,
    voids:readonly T.BufferGeometry[]):T.BufferGeometry|undefined{
  const data=cavityContours(geometry,plane,voids);
  if(!data)return;
  const {slice:{normal:n,origin:o,u,v},tolerance:eps,contours}=data;
  const edges:Edge[]=[];
  for(let group=0;group<contours.length;group++){
    for(const [a,b] of contours[group]){
      const length=a.distanceTo(b);
      if(length<=eps)return;
      edges.push({
        from:a.y<b.y?a:b,to:a.y<b.y?b:a,group,winding:a.y<b.y?1:-1,
        minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),length,mid:0,
      });
    }
  }
  const heights=levels(edges,eps);
  if(!heights?.length)return;
  const position:number[]=[],normals:number[]=[],indices:number[]=[];
  const counts=new Int32Array(contours.length);
  let area=0,stored=0;
  const pa=new T.Vector3(),pb=new T.Vector3(),pc=new T.Vector3();
  function vertex(x:number,y:number){
    position.push(Math.fround(o.x+x*u.x+y*v.x),Math.fround(o.y+x*u.y+y*v.y),Math.fround(o.z+x*u.z+y*v.z));
    normals.push(n.x,n.y,n.z);
  }
  function triangle(a:number,b:number,c:number){
    pa.fromArray(position,3*a);
    pb.fromArray(position,3*b).sub(pa);
    pc.fromArray(position,3*c).sub(pa);
    const double=pb.cross(pc).dot(n);
    if(double>0){
      stored+=double*.5;
      indices.push(a,b,c);
    }
  }
  function band(left:Edge,right:Edge,y0:number,y1:number){
    const a=xAt(left,y0),b=xAt(right,y0),c=xAt(right,y1),d=xAt(left,y1);
    if(b<a-eps||c<d-eps)return false;
    const offset=position.length/3;
    vertex(a,y0);vertex(b,y0);vertex(c,y1);vertex(d,y1);
    if(b>a)triangle(offset,offset+1,offset+2);
    if(c>d)triangle(offset,offset+2,offset+3);
    area+=(b-a+c-d)*(y1-y0)*.5;
    return true;
  }

  let next=0;
  const active:Edge[]=[];
  for(let h=1;h<heights.length;h++){
    const y0=heights[h-1],y1=heights[h],mid=(y0+y1)*.5;
    while(next<edges.length&&edges[next].from.y<=mid)active.push(edges[next++]);
    let length=0;
    for(const edge of active){
      if(edge.to.y<=mid)continue;
      edge.mid=xAt(edge,mid);
      active[length++]=edge;
    }
    active.length=length;
    active.sort((a,b)=>a.mid-b.mid);
    let left:Edge|undefined,cavities=0,inside=false;
    for(const edge of active){
      const group=edge.group;
      if(group===0){
        if(cavities)return;
        inside=!inside;
      }else{
        if(!inside)return;
        if(counts[group]===0)cavities++;
        counts[group]+=edge.winding;
        if(counts[group]===0)cavities--;
        if(cavities>1)return;
      }
      if(inside&&!cavities){
        if(!left)left=edge;
      }else if(left){
        if(!band(left,edge,y0,y1))return;
        left=undefined;
      }
    }
    if(inside||left||cavities)return;
  }
  if(!indices.length||area<=0||Math.abs(stored-area)>area*.001)return;
  const cap=new T.BufferGeometry();
  cap.setAttribute("position",new T.Float32BufferAttribute(position,3));
  cap.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  cap.setIndex(indices);
  return cap;
}

/** Split the wall only. The caller supplies the separate inner chamber faces. */
export function splitCavitySection(geometry:T.BufferGeometry,plane:T.Plane,voids:readonly T.BufferGeometry[]){
  const cap=buildCavitySection(geometry,plane,voids);
  if(!cap)return;
  const halves=splitSectionGeometry(geometry,plane);
  if(!halves){cap.dispose();return}
  halves.cap.dispose();
  return {positive:halves.positive,negative:halves.negative,cap};
}
