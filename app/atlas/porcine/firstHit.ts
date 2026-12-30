import * as T from "three";

export type FirstHit = Pick<T.Intersection, "point" | "distance" | "object">;

// Keep the original triangle order. A leaf spans 16 triangles, a parent
// spans 16 leaves. No vertex copies, remap, sorting or geometry mutations.
const stride=16*3,fan=16,limit=8*1024*1024;
type Blocks={
 leaves:Float64Array;parents:Float64Array;
 p:T.BufferAttribute;index:T.BufferAttribute|null;
 xyz:T.TypedArray;ids?:T.TypedArray;pv:number;iv?:number;count:number;
};
let cache=new WeakMap<T.BufferGeometry,Blocks>();
let bytes=0,entries=0;

// Geometry (not mesh) is the key: pressure.rest() temporarily swaps the
// target for its original source. Refit only on position/index changes.
function blocks(g:T.BufferGeometry,p:T.BufferAttribute,count:number){
 const index=g.index,xyz=p.array,ids=index?.array;
 let b=cache.get(g);
 if(b&&b.p===p&&b.index===index&&b.xyz===xyz&&b.ids===ids&&
    b.pv===p.version&&b.iv===index?.version&&b.count===count)return b;
 const n=Math.ceil(count/stride);
 if(!b||b.leaves.length!==6*n){
  const size=(n+Math.ceil(n/fan))*6*8;
  if(size>limit)return;
  if(bytes+size>limit||entries>=256){
   cache=new WeakMap();bytes=entries=0;
  }
  b={leaves:new Float64Array(n*6),parents:new Float64Array(Math.ceil(n/fan)*6),
     p,index,xyz,ids,pv:p.version,iv:index?.version,count};
  cache.set(g,b);bytes+=size;entries++;
 }else{
  b.p=p;b.index=index;b.xyz=xyz;b.ids=ids;b.pv=p.version;b.iv=index?.version;b.count=count;
 }
 const leaf=b.leaves,parent=b.parents;
 for(let i=0,k=0;i<count;i+=stride,k+=6){
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
  for(let j=i,end=Math.min(count,i+stride);j<end;j++){
   const v=3*(ids?ids[j]:j),x=xyz[v],y=xyz[v+1],z=xyz[v+2];
   if(x<x0)x0=x;if(x>x1)x1=x;
   if(y<y0)y0=y;if(y>y1)y1=y;
   if(z<z0)z0=z;if(z>z1)z1=z;
  }
  leaf[k]=x0;leaf[k+1]=y0;leaf[k+2]=z0;
  leaf[k+3]=x1;leaf[k+4]=y1;leaf[k+5]=z1;
 }
 for(let k=0;k<parent.length;k+=6){
  const first=k*fan,end=Math.min(leaf.length,first+6*fan);
  for(let a=0;a<6;a++){
   let v=leaf[first+a];
   for(let j=first+6+a;j<end;j+=6)v=a<3?Math.min(v,leaf[j]):Math.max(v,leaf[j]);
   parent[k+a]=v;
  }
 }
 return b;
}

// Keep Raycaster semantics: callers that filter hidden ancestors or
// transparent layers pass the same predicate as their old .find(). A
// Raycaster itself tests layers but does not check Object3D.visible.
export function firstHit(caster:T.Raycaster,root:T.Object3D,recursive=true,
                         accept?:(object:T.Object3D)=>boolean):FirstHit|undefined{
 const ray=new T.Ray(),inv=new T.Matrix4(),sphere=new T.Sphere(),box=new T.Box3();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),q=new T.Vector3(),point=new T.Vector3();
 let distance=Infinity,object:T.Object3D|undefined;
 const hits:T.Intersection[]=[];
 function native(node:T.Object3D){
  hits.length=0;
  const result:unknown=node.raycast(caster,hits);
  for(const h of hits)if(h.distance<distance&&(!accept||accept(h.object))){
   distance=h.distance;point.copy(h.point);object=h.object;
  }
  return result!==false;
 }
 function mesh(m:T.Mesh){
  const g=m.geometry,p=g.attributes.position,index=g.index,mat=m.material;
  const count=index?.count??p?.count,start=Math.max(0,g.drawRange.start);
  if(!mat||Array.isArray(mat)||g.morphAttributes.position||m.getVertexPosition!==T.Mesh.prototype.getVertexPosition||
     !(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.itemSize!==3||p.normalized||
     index&&(index.normalized||index.itemSize!==1||!(index.array instanceof Uint32Array||index.array instanceof Uint16Array||index.array instanceof Uint8Array))||
     count%3||start%3)return native(m);
  if(accept&&!accept(m))return true;
  const end=Math.min(count,g.drawRange.start+g.drawRange.count);
  if(!(end>start))return true;

  // Apply the same broad phase and world-distance convention as Mesh.
  if(!g.boundingSphere)g.computeBoundingSphere();
  sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
  ray.copy(caster.ray).recast(caster.near);
  if(!sphere.containsPoint(ray.origin)&&(!ray.intersectSphere(sphere,q)||
     ray.origin.distanceToSquared(q)>(caster.far-caster.near)**2))return true;
  ray.copy(caster.ray).applyMatrix4(inv.copy(m.matrixWorld).invert());
  if(g.boundingBox&&!ray.intersectsBox(g.boundingBox))return true;
  const tree=count>4*stride?blocks(g,p,count):undefined;
  const side=mat.side,xyz=p.array,ids=index?.array;
  const pad=1e-10*(1+ray.origin.manhattanLength()+g.boundingSphere!.radius);
  function overlaps(data:Float64Array,k:number){
   box.min.fromArray(data,k).addScalar(-pad);box.max.fromArray(data,k+3).addScalar(pad);
   return ray.intersectsBox(box);
  }
  function scan(first:number,stop:number){
   for(let i=first;i<stop;i+=3){
    a.fromArray(xyz,3*(ids?ids[i]:i));b.fromArray(xyz,3*(ids?ids[i+1]:i+1));c.fromArray(xyz,3*(ids?ids[i+2]:i+2));
    if(!(side===T.BackSide?ray.intersectTriangle(c,b,a,true,q):ray.intersectTriangle(a,b,c,side===T.FrontSide,q)))continue;
    const d=caster.ray.origin.distanceTo(q.applyMatrix4(m.matrixWorld));
    if(d>=caster.near&&d<=caster.far&&d<distance){point.copy(q);distance=d;object=m}
   }
  }
  if(!tree)scan(start,end);
  else{
   const i0=Math.floor(start/stride),i1=Math.ceil(end/stride);
   for(let j=Math.floor(i0/fan);j*fan<i1;j++){
    if(!overlaps(tree.parents,j*6))continue;
    for(let i=Math.max(i0,j*fan),stop=Math.min(i1,(j+1)*fan);i<stop;i++){
     if(overlaps(tree.leaves,i*6))scan(Math.max(start,i*stride),Math.min(end,(i+1)*stride));
    }
   }
  }
  return true;
 }
 function visit(node:T.Object3D){
  if(node.layers.test(caster.layers)&&node.raycast!==T.Object3D.prototype.raycast){
   // In particular, Tray's incision lip has a no-op raycast. Preserve
   // that override, custom hit proxies, skinned and instanced meshes.
   const propagate=node instanceof T.Mesh&&node.raycast===T.Mesh.prototype.raycast?mesh(node):native(node);
   if(!propagate)return;
  }
  if(recursive)for(const child of node.children)visit(child);
 }
 visit(root);
 if(object)return {point,distance,object};
}
