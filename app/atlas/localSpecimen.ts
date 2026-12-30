import * as T from "three";
import {buildSectionGeometry} from "./sectionGeometry";

// Bounds and enclosed volumes are fingerprints in the original teaching
// meshes' local units. These identify existing, individually modelled pieces,
// not new anatomical divisions. Adjacent fish segments even share positions:
// use the indexed connectivity, never weld the original model by position.
type Target={center:[number,number,number];size:[number,number,number];volume:number};
const targets=new Map<string,Target>([
 ["frog-kidneys",{center:[-7.848,-16.20,-8.064],size:[9.628,31.264,5.177],volume:768.408}],
 ["bird-liver",{center:[-23.664,-14.09,-9.8],size:[37.413,28.93,18.96],volume:9502.347}],
 ["fish-liver",{center:[-91.911,-27.62,-4.616],size:[33.903,34.016,27.025],volume:15469.249}],
 ["fish-muscle",{center:[22.26,32.10,-8.40],size:[19.78,39.78,16.55],volume:4777}],
 ["bird-breast",{center:[-28.03,-29.39,6.90],size:[37.50,14.90,21.14],volume:5097}],
 ["locust-muscle",{center:[-47.80,9.91,0],size:[20.57,4.72,7.37],volume:282}],
 ["frog-liver",{center:[-12.06,4.74,9.53],size:[20.46,24.17,10.76],volume:2508}]
]);

type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
function copyAttribute(a:Attribute,vertices:number[]){
 // Copy raw components, including the original normalized integer occlusion.
 const size=a.itemSize,stride="data" in a?a.data.stride:size,offset="data" in a?a.offset:0;
 const array=new (a.array.constructor as T.TypedArrayConstructor)(vertices.length*size);
 for(let i=0;i<vertices.length;i++){
  const from=vertices[i]*stride+offset;
  for(let k=0;k<size;k++)array[i*size+k]=a.array[from+k];
 }
 const result=a instanceof T.Float16BufferAttribute?new T.Float16BufferAttribute(array,size,a.normalized):
   new T.BufferAttribute(array,size,a.normalized);
 result.name=a.name;
 return result;
}

/** A local specimen owns its copies. An ordinary part is returned by reference.
 * Neither case transfers, edits, or disposes the caller's original buffers. */
export function localSpecimen(id:string,source:T.BufferGeometry):T.BufferGeometry|undefined{
 const target=targets.get(id);
 if(!target)return source;

 const p=source.getAttribute("position"),idx=source.getIndex();
 if(!p||p.itemSize!==3||!idx||idx.itemSize!==1||idx.normalized||idx.count%3||
    source.drawRange.start!==0||source.drawRange.count<idx.count)return;
 const n=p.count;
 if(!Number.isInteger(n)||n<4||idx.count<12)return;
 const attributes=Object.entries(source.attributes);
 if(attributes.some(([,a])=>a.count!==n))return;
 const parent=new Uint32Array(n);
 for(let i=0;i<n;i++)parent[i]=i;
 function root(i:number){
  while(parent[i]!==i){
   parent[i]=parent[parent[i]];
   i=parent[i];
  }
  return i;
 }
 const faces=idx.array;
 for(let i=0;i<faces.length;i+=3){
  const a=faces[i],b=faces[i+1],c=faces[i+2];
  if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c)||
     Math.min(a,b,c)<0||Math.max(a,b,c)>=n||a===b||b===c||c===a)return;
  const r=root(a);
  parent[root(b)]=r;
  parent[root(c)]=r;
 }

 const boxes=new Map<number,T.Box3>(),point=new T.Vector3();
 for(let i=0;i<n;i++){
  const r=root(i);
  let box=boxes.get(r);
  if(!box){box=new T.Box3();boxes.set(r,box)}
  point.fromBufferAttribute(p,i);
  if(!Number.isFinite(point.x+point.y+point.z))return;
  box.expandByPoint(point);
 }
 // Require one and only one spatial match. Missing, shifted or duplicated
 // assets must never silently select a neighbouring segment.
 let selected:number|undefined;
 const center=new T.Vector3(),size=new T.Vector3();
 for(const [r,box] of boxes){
  box.getCenter(center);box.getSize(size);
  const matches=target.size.every((span,i)=>Math.abs(size.getComponent(i)-span)<.10*span&&
    Math.abs(center.getComponent(i)-target.center[i])<.10*span);
  if(!matches)continue;
  if(selected!==undefined)return;
  selected=r;
 }
 if(selected===undefined)return;
 boxes.get(selected)!.getCenter(center);

 const vertices:number[]=[],remap=new Uint32Array(n),indices:number[]=[];
 for(let i=0;i<n;i++)if(root(i)===selected){
  remap[i]=vertices.length;
  vertices.push(i);
 }
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 let volume6=0;
 for(let i=0;i<faces.length;i+=3){
  const x=faces[i],y=faces[i+1],z=faces[i+2];
  if(root(x)!==selected)continue;
  a.fromBufferAttribute(p,x).sub(center);
  b.fromBufferAttribute(p,y).sub(center);
  c.fromBufferAttribute(p,z).sub(center);
  volume6+=a.dot(b.cross(c));
  indices.push(remap[x],remap[y],remap[z]);
 }
 if(!Number.isFinite(volume6)||Math.abs(Math.abs(volume6)/6-target.volume)>.12*target.volume)return;

 const result=new T.BufferGeometry();
 for(const [name,attribute] of attributes)result.setAttribute(name,copyAttribute(attribute,vertices));
 result.setIndex(indices);
 // The sectioner's full closed-shell check rejects open or non-manifold
 // edges anywhere on the component, including far away from this plane.
 const cap=buildSectionGeometry(result,new T.Plane(new T.Vector3(0,0,1),-center.z));
 if(!cap){result.dispose();return}
 cap.dispose();
 result.computeBoundingBox();result.computeBoundingSphere();
 return result;
}
