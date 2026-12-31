import * as T from "three";

type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
type Shell={
  xyz:Float32Array|Float64Array;
  triangles:Uint32Array;
  center:T.Vector3;
  half:T.Vector3;
  tolerance:number;
};
type Entry={
  positions:Attribute;index:T.BufferAttribute|null;
  revision:number;indexRevision:number;start:number;count:number;
  shell?:Shell;
};
const cache=new WeakMap<T.BufferGeometry,Entry>();

// A contour alone cannot distinguish a solid cylinder from an open pipe.
// Verify the whole surface once, including seams where an exported normal or
// UV split gives the very same vertex several indices. Never bridge nearby
// boundaries to complete a broken contour.
function prepare(entry:Entry):Shell|undefined{
  const {positions:p,index,start,count}=entry;
  const n=p.count;
  if(n<4||p.itemSize!==3||!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<12||count%3)return;
  let xyz:Shell["xyz"];
  if(p instanceof T.BufferAttribute&&(p.array instanceof Float32Array||p.array instanceof Float64Array))xyz=p.array;
  else{
    xyz=new Float64Array(n*3);
    for(let i=0;i<n;i++){
      xyz[3*i]=p.getX(i);xyz[3*i+1]=p.getY(i);xyz[3*i+2]=p.getZ(i);
    }
  }
  const bounds=new T.Box3().setFromArray(xyz);
  const center=bounds.getCenter(new T.Vector3()),half=bounds.getSize(new T.Vector3()).multiplyScalar(.5);
  const radius=Math.max(half.x,half.y,half.z);
  if(!Number.isFinite(radius)||radius<=0)return;
  const tolerance=Math.max(radius*1e-9,Number.EPSILON*16*center.length());
  if(tolerance>radius*1e-4)return;

  const mask=2**Math.ceil(Math.log2(n*2))-1;
  const slots=new Uint32Array(mask+1),next=new Uint32Array(n),canonical=new Uint32Array(n);
  for(let i=0;i<n;i++){
    const x=xyz[i*3],y=xyz[i*3+1],z=xyz[i*3+2];
    const hash=(Math.imul(Math.round((x-center.x)/tolerance),73856093)^
      Math.imul(Math.round((y-center.y)/tolerance),19349663)^
      Math.imul(Math.round((z-center.z)/tolerance),83492791))&mask;
    let j=slots[hash]-1;
    while(j>=0){
      if(Math.abs(x-xyz[j*3])<=tolerance&&Math.abs(y-xyz[j*3+1])<=tolerance&&Math.abs(z-xyz[j*3+2])<=tolerance)break;
      j=next[j]-1;
    }
    if(j<0){next[i]=slots[hash];slots[hash]=i+1;j=i}
    canonical[i]=j;
  }

  // Every undirected edge needs precisely two opposing uses. This also
  // rejects a non-manifold branch even if its chosen slice looks closed.
  const edgeMask=2**Math.ceil(Math.log2(count*1.2))-1;
  const edgeKeys=new Float64Array(edgeMask+1),uses=new Int8Array(edgeMask+1);
  const triangles=new Uint32Array(count);
  let pending=0,length=0;
  function pair(a:number,b:number){
    const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*n+hi;
    let k=(Math.imul(lo,73856093)^Math.imul(hi,19349663))&edgeMask;
    while(edgeKeys[k]!==0&&edgeKeys[k]!==key)k=(k+1)&edgeMask;
    const direction=a<b?1:-1;
    if(!uses[k]){edgeKeys[k]=key;uses[k]=direction;pending++}
    else if(uses[k]===-direction){uses[k]=2;pending--}
    else return false;
    return true;
  }
  for(let i=start;i<start+count;i+=3){
    const a=canonical[index?index.getX(i):i],b=canonical[index?index.getX(i+1):i+1],c=canonical[index?index.getX(i+2):i+2];
    if(a===undefined||b===undefined||c===undefined)return;
    if(a===b||b===c||c===a)continue;
    if(!pair(a,b)||!pair(b,c)||!pair(c,a))return;
    triangles[length++]=a;triangles[length++]=b;triangles[length++]=c;
  }
  if(pending||length<12)return;
  return {xyz,triangles:triangles.subarray(0,length),center,half,tolerance};
}

function topology(geometry:T.BufferGeometry){
  const positions=geometry.getAttribute("position"),index=geometry.index;
  if(!positions)return;
  const revision="data" in positions?positions.data.version:positions.version;
  const indexRevision=index?.version??-1;
  const start=geometry.drawRange.start,count=Math.min(geometry.drawRange.count,(index?.count??positions.count)-start);
  const old=cache.get(geometry);
  if(old&&old.positions===positions&&old.index===index&&old.revision===revision&&old.indexRevision===indexRevision&&
      old.start===start&&old.count===count)return old.shell;
  const entry:Entry={positions,index,revision,indexRevision,start,count};
  entry.shell=prepare(entry);
  cache.set(geometry,entry);
  return entry.shell;
}

// The same validated, welded source is used by volume sampling and cuts.
export {topology as closedSurface};
type Point=T.Vector2;
type Node={point:Point;links:Node[];outgoing?:Node;seen?:boolean};
type Ring={points:Point[];bounds:T.Box2;area:number;depth:number;holes:Point[][]};
function turn(a:Point,b:Point,c:Point){
  return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
}

// A sweep on the projected contours rules out self-intersections, overlaps
// and touching holes before Earcut has a chance to connect them ambiguously.
function simple(rings:Ring[],eps:number){
  const segments=rings.flatMap(({points})=>points.map((a,i)=>{
    const b=points[(i+1)%points.length];
    return {a,b,x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y),
      tolerance:a.distanceTo(b)*eps};
  }));
  segments.sort((a,b)=>a.x0-b.x0);
  for(let i=0;i<segments.length;i++){
    const s=segments[i];
    for(let j=i+1;j<segments.length&&segments[j].x0<=s.x1+eps;j++){
      const t=segments[j];
      if(t.y1<s.y0-eps||t.y0>s.y1+eps||t.a===s.b||t.b===s.a)continue;
      const a=turn(s.a,s.b,t.a),b=turn(s.a,s.b,t.b);
      if(Math.min(a,b)>s.tolerance||Math.max(a,b)<-s.tolerance)continue;
      const c=turn(t.a,t.b,s.a),d=turn(t.a,t.b,s.b);
      if(Math.min(c,d)>t.tolerance||Math.max(c,d)<-t.tolerance)continue;
      return false;
    }
  }
  return true;
}
function inside(p:Point,ring:Ring){
  if(!ring.bounds.containsPoint(p))return false;
  let result=false;
  const q=ring.points;
  for(let i=0,j=q.length-1;i<q.length;j=i++){
    const a=q[i],b=q[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(b.x-a.x)*(p.y-a.y)/(b.y-a.y))result=!result;
  }
  return result;
}

function collect(nodes:Map<number,Node>,eps:number){
  const rings:Ring[]=[];
  for(const first of nodes.values()){
    if(first.seen)continue;
    const points:Point[]=[];
    let previous:Node|undefined,current=first;
    do{
      if(current.seen||current.links.length!==2)return;
      current.seen=true;points.push(current.point);
      const next=current.links[0]===previous?current.links[1]:current.links[0];
      previous=current;current=next;
    }while(current!==first);
    // An isolated, double-sided triangle can occur in an otherwise closed
    // export. Its two opposite faces trace the same segment out and back.
    // It encloses no material. Keep both original faces, never cap the line.
    if(points.length===2&&first.outgoing?.outgoing===first)continue;
    if(points.length<3)return;
    const bounds=new T.Box2().setFromPoints(points),area=Math.abs(T.ShapeUtils.area(points));
    if(area<=eps*bounds.min.distanceTo(bounds.max))return;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],c=points[(i+2)%points.length];
      if(a.distanceToSquared(b)<=eps*eps)return;
      if(Math.abs(turn(a,b,c))<=eps*a.distanceTo(b)&&(b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y)<0)return;
    }
    rings.push({points,bounds,area,depth:0,holes:[]});
  }
  if(!rings.length||!simple(rings,eps))return;
  // Even/odd nesting handles an island inside a cavity as a separate patch.
  rings.sort((a,b)=>b.area-a.area);
  for(let i=1;i<rings.length;i++){
    const ring=rings[i];
    for(let j=i-1;j>=0;j--){
      const parent=rings[j];
      if(!inside(ring.points[0],parent))continue;
      ring.depth=parent.depth+1;
      if(ring.depth%2)parent.holes.push(ring.points);
      break;
    }
  }
  return rings;
}

type Slice={normal:T.Vector3;constant:number;origin:T.Vector3;u:T.Vector3;v:T.Vector3};
function frameFor(shell:Shell,plane:T.Plane):Slice|undefined{
  const length=plane.normal.length();
  if(!(length>0)||!Number.isFinite(length)||!Number.isFinite(plane.constant))return;
  // u cross v points toward the removed half-space.
  const normal=plane.normal.clone().divideScalar(-length),constant=-plane.constant/length;
  const origin=shell.center.clone().addScaledVector(normal,-(normal.dot(shell.center)+constant));
  const u=Math.abs(normal.z)<.9?new T.Vector3(-normal.y,normal.x,0):new T.Vector3(normal.z,0,-normal.x);
  u.normalize();
  const v=new T.Vector3().crossVectors(normal,u);
  return {normal,constant,origin,u,v};
}

function distances(shell:Shell,{normal:n,constant}:Slice){
  const {center,half,xyz,tolerance}=shell;
  const radius=Math.abs(n.x)*half.x+Math.abs(n.y)*half.y+Math.abs(n.z)*half.z;
  if(Math.abs(n.dot(center)+constant)>=radius-tolerance)return;
  const d=new Float64Array(xyz.length/3);
  let plus=false,minus=false;
  for(let i=0,j=0;i<d.length;i++,j+=3){
    const value=-(n.x*xyz[j]+n.y*xyz[j+1]+n.z*xyz[j+2]+constant);
    if(value>tolerance){d[i]=value;plus=true}
    else if(value< -tolerance){d[i]=value;minus=true}
  }
  return plus&&minus?d:undefined;
}

function intersections(shell:Shell,slice:Slice,d:Float64Array){
  const {xyz,triangles:t}=shell;
  const {origin,u,v}=slice;
  const nodes=new Map<number,Node>(),onPlane=new Map<number,number>();
  const edge=(a:number,b:number)=>d.length+Math.min(a,b)*d.length+Math.max(a,b);
  // Topological keys, rather than proximity in the slice, prevent a nearby
  // vessel or a thin wall from being spliced to the wrong component.
  function point(a:number,b=a){
    const key=a===b?a:edge(a,b);
    let node=nodes.get(key);
    if(node)return node;
    const k=a===b?0:d[a]/(d[a]-d[b]);
    const x=xyz[3*a]+k*(xyz[3*b]-xyz[3*a])-origin.x;
    const y=xyz[3*a+1]+k*(xyz[3*b+1]-xyz[3*a+1])-origin.y;
    const z=xyz[3*a+2]+k*(xyz[3*b+2]-xyz[3*a+2])-origin.z;
    node={point:new T.Vector2(u.x*x+u.y*y+u.z*z,v.x*x+v.y*y+v.z*z),links:[]};
    nodes.set(key,node);
    return node;
  }
  // The extra direction follows the boundary of the clipped original face.
  // It is needed for winding tests on self-overlapping ventricular contours.
  function join(a:Node,b:Node,forward:boolean){
    a.links.push(b);b.links.push(a);
    if(forward)a.outgoing=b;
    else b.outgoing=a;
  }
  function coincident(a:number,b:number,side:number){
    const key=edge(a,b),previous=onPlane.get(key);
    if(previous===undefined){onPlane.set(key,side);return}
    onPlane.delete(key);
    // An edge on the plane cuts material only if its two incident faces
    // extend to opposite sides. A tangential ridge adds no section.
    if((previous>0)!==(side>0))join(point(a),point(b),side>0);
  }
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2],x=d[a],y=d[b],z=d[c];
    if((x>0&&y>0&&z>0)||(x<0&&y<0&&z<0))continue;
    if(x===0&&y===0&&z===0)return;
    if(x===0&&y===0)coincident(a,b,z);
    else if(y===0&&z===0)coincident(b,c,x);
    else if(z===0&&x===0)coincident(c,a,y);
    else if(x===0){if((y>0)!==(z>0))join(point(a),point(b,c),y<0)}
    else if(y===0){if((x>0)!==(z>0))join(point(b),point(a,c),z<0)}
    else if(z===0){if((x>0)!==(y>0))join(point(c),point(a,b),x<0)}
    else if((x>0)===(y>0))join(point(c,a),point(c,b),z>0);
    else if((y>0)===(z>0))join(point(a,b),point(a,c),x>0);
    else join(point(b,a),point(b,c),y<0);
  }
  if(onPlane.size)return;
  return nodes;
}

function cut(shell:Shell,slice:Slice,d:Float64Array){
  const nodes=intersections(shell,slice,d);
  if(nodes)return collect(nodes,shell.tolerance);
}

/** @internal Shared local frame and directed boundaries for the cavity sweep.
 * The outer wall must still pass the ordinary simple-ring validation. */
export function cavityContours(geometry:T.BufferGeometry,plane:T.Plane,voids:readonly T.BufferGeometry[]){
  const wall=topology(geometry);
  if(!wall)return;
  const slice=frameFor(wall,plane);
  if(!slice)return;
  const contours:[Point,Point][][]=[];
  for(const mesh of [geometry,...voids]){
    const shell=topology(mesh);
    if(!shell)return;
    const d=distances(shell,slice);
    if(!d){
      if(mesh===geometry)return;
      contours.push([]);
      continue;
    }
    const nodes=intersections(shell,slice,d);
    if(!nodes||!nodes.size)return;
    if(mesh===geometry&&!collect(nodes,shell.tolerance))return;
    const segments:[Point,Point][]=[];
    for(const node of nodes.values()){
      if(node.links.length!==2||!node.outgoing||node.outgoing===node)return;
      segments.push([node.point,node.outgoing.point]);
    }
    contours.push(segments);
  }
  return {slice,contours,tolerance:wall.tolerance};
}

// Disjoint solid regions in additional meshes can describe an enclosed
// cavity. Intersecting boundaries require a genuine mesh Boolean, so those
// sections are left open rather than inventing a connecting wall.
function subtract(rings:Ring[],voids:readonly T.BufferGeometry[],slice:Slice,eps:number){
  const holes:Ring[]=[];
  for(const geometry of voids){
    const inner=topology(geometry);
    if(!inner)return false;
    const d=distances(inner,slice);
    if(!d)continue;
    const candidate=cut(inner,slice,d);
    if(!candidate)return false;
    for(const ring of candidate){
      if(ring.depth!==0)return false;
      holes.push(ring);
    }
  }
  if(!holes.length)return true;
  if(!simple([...rings,...holes],eps))return false;
  for(const hole of holes){
    if(rings.some(r=>inside(r.points[0],hole))||holes.some(r=>r!==hole&&inside(r.points[0],hole)))return false;
    for(let i=rings.length-1;i>=0;i--){
      if(!inside(hole.points[0],rings[i]))continue;
      if(rings[i].depth%2===0)rings[i].holes.push(hole.points);
      break;
    }
  }
  return true;
}

function storedPoint(q:Point,{origin:o,u,v}:Slice){
  const p=new T.Vector3(Math.fround(o.x+u.x*q.x+v.x*q.y),Math.fround(o.y+u.y*q.x+v.y*q.y),
    Math.fround(o.z+u.z*q.x+v.z*q.y)).sub(o);
  return new T.Vector2(u.dot(p),v.dot(p));
}

// An isolated, very small island far from the local origin can change area
// noticeably when the two exterior halves round their shared edge to Float32.
// Verify the actual stored polygon, but only if rounding is too small to let
// any nonincident vertex reach an edge, including those of a different ring.
function intactIsland(points:Point[],rings:Ring[],slice:Slice,stored:number){
  let error=0;
  const rounded:Point[]=[];
  for(const ring of rings)for(const q of ring.points){
    const r=storedPoint(q,slice);
    error=Math.max(error,r.distanceTo(q));
    if(ring.points===points)rounded.push(r);
  }
  let twice=0;
  for(let i=2;i<rounded.length;i++)twice+=turn(rounded[0],rounded[i-1],rounded[i]);
  if(!(stored>0)||Math.abs(Math.abs(twice)*.5-stored)>stored*1e-7)return false;
  const edge=new T.Vector2(),delta=new T.Vector2();
  function clear(vertices:Point[],boundary:Point[]){
    for(let i=0;i<boundary.length;i++){
      const a=boundary[i],b=boundary[(i+1)%boundary.length];
      edge.subVectors(b,a);
      for(const q of vertices){
        if(q===a||q===b)continue;
        delta.subVectors(q,a);
        const t=T.MathUtils.clamp(delta.dot(edge)/edge.lengthSq(),0,1);
        if(delta.addScaledVector(edge,-t).lengthSq()<=4*error*error)return false;
      }
    }
    return true;
  }
  return rings.every(r=>clear(points,r.points)&&(r.points===points||clear(r.points,points)));
}

function section(geometry:T.BufferGeometry,plane:T.Plane,voids:readonly T.BufferGeometry[]){
  const shell=topology(geometry);
  if(!shell)return;
  const slice=frameFor(shell,plane);
  if(!slice)return;
  const d=distances(shell,slice);
  if(!d)return;
  const rings=cut(shell,slice,d);
  if(!rings||!subtract(rings,voids,slice,shell.tolerance))return;
  const {normal:n,origin:o,u,v}=slice;
  const position:number[]=[],normals:number[]=[],index:number[]=[];
  for(const {points,area,depth,holes} of rings){
    if(depth%2)continue;
    const expected=area-holes.reduce((a,h)=>a+Math.abs(T.ShapeUtils.area(h)),0);
    if(!(expected>0))return;
    const all=points.concat(...holes),offset=position.length/3;
    for(const p of all){
      position.push(Math.fround(o.x+u.x*p.x+v.x*p.y),Math.fround(o.y+u.y*p.x+v.y*p.y),Math.fround(o.z+u.z*p.x+v.z*p.y));
      normals.push(n.x,n.y,n.z);
    }
    // Tiny ears may collapse when a millimetre-scale surface far from zero
    // is uploaded as floats. Check the actual stored winding, not just the
    // double-precision Earcut input, and reject any significant loss of area.
    const pa=new T.Vector3(),pb=new T.Vector3(),pc=new T.Vector3();
    const triangulate=(p:Point[],h:Point[][])=>{
      let covered=0,stored=0;
      const faces:number[]=[];
      for(const [a,b,c] of T.ShapeUtils.triangulateShape(p,h)){
        const signed=turn(all[a],all[b],all[c]);
        covered+=Math.abs(signed)*.5;
        pa.fromArray(position,3*(offset+a));
        pb.fromArray(position,3*(offset+b)).sub(pa);
        pc.fromArray(position,3*(offset+c)).sub(pa);
        const emitted=pb.cross(pc).dot(n);
        if(emitted*signed<=0)continue;
        stored+=Math.abs(emitted)*.5;
        if(signed>0)faces.push(offset+a,offset+b,offset+c);
        else faces.push(offset+a,offset+c,offset+b);
      }
      if(Math.abs(covered-expected)>expected*1e-7)return;
      if(Math.abs(stored-expected)>expected*.001&&
        (holes.length||faces.length!==3*(points.length-2)||!intactIsland(points,rings,slice,stored)))return;
      return faces;
    };
    // Retry failed coverage in an orthogonal basis. If rounding flipped a
    // skinny ear, also try different diagonals from the stored outline. Both
    // attempts change only indices and must pass the original area tests.
    const rotate=(p:Point)=>new T.Vector2(p.y,-p.x);
    let faces=triangulate(points,holes)??triangulate(points.map(rotate),holes.map(h=>h.map(rotate)));
    if(!faces)return;
    if(!holes.length&&faces.length<3*(points.length-2)){
      const rounded=points.map(q=>storedPoint(q,slice));
      const retry=triangulate(rounded,[]);
      if(retry?.length===3*(points.length-2))faces=retry;
    }
    for(const i of faces)index.push(i);
  }
  if(!index.length)return;
  const cap=new T.BufferGeometry();
  cap.setAttribute("position",new T.Float32BufferAttribute(position,3));
  cap.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  cap.setIndex(index);
  return {cap,d};
}

/**
 * Cap for the retained distance >= 0 half. All inputs share local space.
 * A missing, open, branched or otherwise ambiguous section yields undefined.
 */
export function buildSectionGeometry(geometry:T.BufferGeometry,localPlane:T.Plane,
    voids:readonly T.BufferGeometry[]=[]):T.BufferGeometry|undefined{
  return section(geometry,localPlane,voids)?.cap;
}

// Recipes use original attribute indices, not the welded contour topology.
// A sharp edge, UV seam or per-face colour therefore stays split on both sides.
class Half {
  private originals:Uint32Array;
  private cuts=new Map<number,number>();
  private left:number[]=[];
  private right:number[]=[];
  private weights:number[]=[];
  private indices:number[]=[];
  private offsets?:Uint32Array;
  constructor(private d:Float64Array,grouped:boolean,count:number){
    this.originals=new Uint32Array(d.length);
    if(grouped)this.offsets=new Uint32Array(count/3+1);
  }
  mark(face:number){if(this.offsets)this.offsets[face]=this.indices.length}
  private add(a:number,b:number,k:number){
    const id=this.left.length;
    this.left.push(a);this.right.push(b);this.weights.push(k);
    return id;
  }
  private vertex(i:number){
    return (this.originals[i]||=this.add(i,i,0)+1)-1;
  }
  private intersect(i:number,j:number){
    const a=Math.min(i,j),b=Math.max(i,j),key=a*this.d.length+b;
    let id=this.cuts.get(key);
    if(id===undefined){
      id=this.add(a,b,this.d[a]/(this.d[a]-this.d[b]));
      this.cuts.set(key,id);
    }
    return id;
  }
  keep(a:number,b:number,c:number){
    this.indices.push(this.vertex(a),this.vertex(b),this.vertex(c));
  }
  clip(triangle:number[],sign:number){
    const polygon:number[]=[];
    for(let i=0;i<3;i++){
      const a=triangle[i],b=triangle[(i+1)%3],x=sign*this.d[a],y=sign*this.d[b];
      if(x>=0)polygon.push(this.vertex(a));
      if((x>0&&y<0)||(x<0&&y>0))polygon.push(this.intersect(a,b));
    }
    for(let i=2;i<polygon.length;i++)this.indices.push(polygon[0],polygon[i-1],polygon[i]);
  }
  private attribute(source:Attribute){
    const width=source.itemSize,count=this.left.length;
    const half=source instanceof T.Float16BufferAttribute;
    // Keep normalized integer storage (especially baked RGB/RGBA8). Plain
    // integers are promoted so that fractional cut attributes aren't truncated.
    const ArrayType:T.TypedArrayConstructor=half?Float32Array:source.normalized?
      source.array.constructor as T.TypedArrayConstructor:source.array instanceof Float64Array?Float64Array:Float32Array;
    const out=new T.BufferAttribute(new ArrayType(count*width),width,source.normalized&&!half);
    out.name=source.name;
    const input=source.array,stride="data" in source?source.data.stride:width,offset="data" in source?source.offset:0;
    for(let i=0;i<count;i++){
      const a=this.left[i],b=this.right[i],t=this.weights[i];
      for(let j=0;j<width;j++){
        const raw=input[a*stride+offset+j];
        if(a===b&&!half){
          out.array[i*width+j]=raw;
        }else{
          const x=half?T.DataUtils.fromHalfFloat(raw):source.getComponent(a,j);
          const y=half?T.DataUtils.fromHalfFloat(input[b*stride+offset+j]):source.getComponent(b,j);
          out.setComponent(i,j,x+(y-x)*t);
        }
      }
    }
    return out;
  }
  build(source:T.BufferGeometry,start:number,end:number){
    const result=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(source.attributes)){
      result.setAttribute(name,this.attribute(attribute));
    }
    const morphs:Record<string,T.BufferAttribute[]>={};
    for(const [name,attributes] of Object.entries(source.morphAttributes)){
      if(attributes)morphs[name]=attributes.map(a=>this.attribute(a));
    }
    result.morphAttributes=morphs;
    result.morphTargetsRelative=source.morphTargetsRelative;
    result.setIndex(this.indices);
    if(this.offsets){
      for(const group of source.groups){
        const from=Math.max(start,group.start),to=Math.min(end,group.start+group.count);
        if(from>=to)continue;
        const first=this.offsets[(from-start)/3],last=this.offsets[(to-start)/3];
        if(last>first)result.addGroup(first,last-first,group.materialIndex);
      }
    }
    return result;
  }
}

/**
 * Two clipped exterior meshes in the original local frame, plus a separate
 * cap for the positive half. Reverse the cap indices and normals to close the
 * negative half. Additional cavity meshes affect the cap, not the exterior.
 */
export function splitSectionGeometry(geometry:T.BufferGeometry,localPlane:T.Plane,
    voids:readonly T.BufferGeometry[]=[]){
  const data=section(geometry,localPlane,voids);
  if(!data)return;
  return {...splitFaces(geometry,data.d),cap:data.cap};
}

function shellDistances(geometry:T.BufferGeometry,plane:T.Plane){
  const p=geometry.getAttribute("position"),n=plane.normal,length=n.length();
  if(!p||p.itemSize!==3||!(length>0)||!Number.isFinite(length)||!Number.isFinite(plane.constant))return;
  const index=geometry.index,start=geometry.drawRange.start;
  const end=Math.min(index?.count??p.count,start+geometry.drawRange.count);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||(end-start)%3)return;
  const d=new Float64Array(p.count);
  for(let i=0;i<d.length;i++){
    const value=(n.x*p.getX(i)+n.y*p.getY(i)+n.z*p.getZ(i)+plane.constant)/length;
    if(!Number.isFinite(value))return;
    d[i]=value;
  }
  if(index)for(let i=start;i<end;i++){
    const vertex=index.getX(i);
    if(!Number.isInteger(vertex)||vertex<0||vertex>=d.length)return;
  }
  return d;
}

// Local sample faces validate the same lining even when the caller
// clips the original shell later. Avoid allocating both discarded halves.
export function validShellCut(geometry:T.BufferGeometry,plane:T.Plane){
  return !!shellDistances(geometry,plane);
}

/**
 * Clip an exterior or a cavity lining without testing enclosure or adding
 * caps. Empty halves are indexed geometries with zero vertices. A triangle
 * lying exactly in the plane belongs to the positive half only.
 */
export function splitShellGeometry(geometry:T.BufferGeometry,plane:T.Plane,band=Infinity){
  const d=shellDistances(geometry,plane);
  return d&&splitFaces(geometry,d,band);
}

function splitFaces(geometry:T.BufferGeometry,d:Float64Array,band=Infinity){
  const index=geometry.index,start=geometry.drawRange.start;
  const end=Math.min(index?.count??d.length,start+geometry.drawRange.count);
  const positive=new Half(d,!!geometry.groups.length,end-start),negative=new Half(d,!!geometry.groups.length,end-start);
  let face=0;
  for(let i=start;i<end;i+=3,face++){
    positive.mark(face);negative.mark(face);
    const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
    const x=d[a],y=d[b],z=d[c];
    if(band!==Infinity&&(Math.min(x,y,z)>band||Math.max(x,y,z)< -band))continue;
    if(x>=0&&y>=0&&z>=0)positive.keep(a,b,c);
    else if(x<=0&&y<=0&&z<=0)negative.keep(a,b,c);
    else{
      const triangle=[a,b,c];
      positive.clip(triangle,1);negative.clip(triangle,-1);
    }
  }
  positive.mark(face);negative.mark(face);
  return {positive:positive.build(geometry,start,end),negative:negative.build(geometry,start,end)};
}
