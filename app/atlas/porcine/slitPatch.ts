import * as T from "three";
import type {SlitField} from "./slitField";
const V=T.Vector3;
const {min,max}=Math;
type Buffer=T.BufferGeometry;
type Attr=T.BufferAttribute|T.InterleavedBufferAttribute;

// A long triangle through a narrow elastic band would otherwise split
// away from the cap. Bisect edges in the native frame, once on entry.
// Edges shared by UV seams follow the same position-based criterion.
function refine(source:Buffer,field:SlitField,budget:number,compact:boolean){
 const p=source.attributes.position,faces=source.index,len=faces?.count??p.count;
 const bend=field.bend;
 if(bend){
  if(!source.boundingBox)source.computeBoundingBox();
  if(!bend.bounds.intersectsBox(source.boundingBox!))return;
 }
 // On a curve the endpoints of an edge need not belong to the same
 // chart. Keep Float32 rest positions, including the exact rounding of
 // every new midpoint, so skin, cap and marks use the same field.
 const rest=bend?new Float32Array(3*(p.count+budget)):undefined;
 const q=new Float32Array(3*(p.count+budget)),sample=new V(),coord=new V();
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity;
 for(let i=0;i<p.count;i++){
  const {x,y,z}=field.local(sample.fromBufferAttribute(p,i),coord);
  if(rest)sample.toArray(rest,3*i);
  q[i*3]=x;q[i*3+1]=y;q[i*3+2]=z;
  x0=min(x0,x);x1=max(x1,x);y0=min(y0,y);y1=max(y1,y);z0=min(z0,z);z1=max(z1,z);
 }
 if(!bend&&(x1<=-1||x0>=1||y1<=-1||y0>=1||z1<=0||z0>=2.6))return;
 const edges=new Map<number,number>(),extra:number[]=[],index:number[]=[];
 const factor=compact?.52:1,zone=.54*field.frame.half/field.radius;
 function score(i:number,j:number){
  if(rest&&bend)return factor*bend.edge(sample.fromArray(rest,i*3),coord.fromArray(rest,j*3));
  const a=i*3,b=j*3,x=q[a],u=q[b],y=q[a+1],v=q[b+1],z=q[a+2],w=q[b+2];
  if(min(x,u)>=1||max(x,u)<=-1||min(y,v)>=1||max(y,v)<=-1||min(z,w)>=2.6||max(z,w)<=0)return 0;
  const across=min(x,u)<zone&&max(x,u)>-zone?min(64,2.8/zone):9;
  return factor*((across*(x-u))**2+(14*(y-v))**2+(8*(z-w))**2);
 }
 function triangle(a:number,b:number,c:number,level:number){
  const ab=score(a,b),bc=score(b,c),ca=score(c,a);
  if(level>0&&max(ab,bc,ca)>1){
   if(bc>ab&&bc>=ca){const tmp=a;a=b;b=c;c=tmp}
   else if(ca>ab&&ca>bc){const tmp=c;c=b;b=a;a=tmp}
   const key=min(a,b)*(p.count+budget)+max(a,b);
   let mid=edges.get(key);
   if(mid===undefined&&edges.size<budget){
    mid=p.count+edges.size;edges.set(key,mid);extra.push(a,b);
    if(rest){
     for(let k=0;k<3;k++)rest[mid*3+k]=(rest[a*3+k]+rest[b*3+k])*.5;
     field.local(sample.fromArray(rest,mid*3),coord).toArray(q,mid*3);
    }else for(let k=0;k<3;k++)q[mid*3+k]=(q[a*3+k]+q[b*3+k])*.5;
   }
   if(mid!==undefined){
    triangle(a,mid,c,level-1);triangle(mid,b,c,level-1);return;
   }
  }
  index.push(a,b,c);
 }
 for(let i=0;i<len;i+=3){
  const a=faces?faces.getX(i):i,b=faces?faces.getX(i+1):i+1,c=faces?faces.getX(i+2):i+2;
  if(!bend&&max(q[3*a+2],q[3*b+2],q[3*c+2])<=0)index.push(a,b,c);
  else triangle(a,b,c,17);
 }
 const n=p.count+edges.size;
 const attribute=(attr:Attr)=>{
  if(rest&&attr===p)return new T.BufferAttribute(rest.slice(0,n*3),3);
  const width=attr.itemSize,out=new Float32Array(n*width);
  if(attr instanceof T.BufferAttribute&&!attr.normalized)out.set(attr.array);
  else for(let i=0;i<attr.count;i++)for(let k=0;k<width;k++)out[i*width+k]=attr.getComponent(i,k);
  for(let i=0;i<extra.length;i+=2){
   const a=extra[i]*width,b=extra[i+1]*width,c=(p.count+i/2)*width;
   for(let j=0;j<width;j++)out[c+j]=(out[a+j]+out[b+j])*.5;
  }
  return new T.BufferAttribute(out,width);
 };
 return {q,n,added:edges.size,attribute,index};
}

// Cache only the moving vertices. A slider tick is a polynomial evaluation,
// with no slicing worker, re-tessellation or per-vertex allocation.
export function stretchPatch(mesh:T.Mesh,field:SlitField,budget:number,compact:boolean){
 const source=mesh.geometry as Buffer;
 const plan=refine(source,field,budget,compact);
 if(!plan)return;
 const {q,n,attribute,index,added}=plan;
 const ids:number[]=[],packed:number[]=[];
 const normals=source.attributes.normal?attribute(source.attributes.normal):undefined;
 const norm=new V();
 for(let i=0;i<n;i++){
  if(normals)norm.fromBufferAttribute(normals,i).normalize();
  if(!field.sample(q[3*i],q[3*i+1],q[3*i+2],norm))continue;
  const {offset:d,linear:a,quadratic:b}=field;
  ids.push(i);
  packed.push(d.x,d.y,d.z,norm.x,norm.y,norm.z,a.x,a.y,a.z,b.x,b.y,b.z);
 }
 if(!ids.length)return;
 const display=new T.BufferGeometry();
 display.name="tensioned-margin";
 display.setIndex(index);
 for(const [name,attr] of Object.entries(source.attributes))
  display.setAttribute(name,name==="normal"&&normals?normals:attribute(attr));
 const pos=display.getAttribute("position") as T.BufferAttribute;
 pos.setUsage(T.DynamicDrawUsage);normals?.setUsage(T.DynamicDrawUsage);
 // Keep the visible surface grain and the section fibres on the same
 // material points throughout the opening. Only the display has this key.
 if((mesh.material as T.Material).userData?.nativeGrain){
  const chart=new T.BufferAttribute(new Float32Array(n*4),4);
  for(const i of ids)chart.setXYZW(i,pos.getX(i),pos.getY(i),pos.getZ(i),-1);
  display.setAttribute("benchRest",chart);
 }
 const rest=new Float32Array(ids.length*3);
 for(let k=0;k<ids.length;k++)norm.fromBufferAttribute(pos,ids[k]).toArray(rest,3*k);
 const coefficients=new Float32Array(packed);
 if(!source.boundingBox)source.computeBoundingBox();
 if(!source.boundingSphere)source.computeBoundingSphere();
 const pad=field.lift*(field.bend?1.26:1.2);
 display.boundingBox=source.boundingBox!.clone().expandByScalar(pad);
 display.boundingSphere=source.boundingSphere!.clone();display.boundingSphere.radius+=pad;
 return {
  added,mesh,source,display,
  move(amount:number){
   mesh.geometry=amount===0?source:display;
   if(amount===0)return;
   const n=coefficients,t=amount,t2=t*t;
   for(let k=0;k<ids.length;k++){
    const j=k*12,i=ids[k];
    pos.setXYZ(i,rest[k*3]+t*n[j],rest[k*3+1]+t*n[j+1],rest[k*3+2]+t*n[j+2]);
    if(normals){
     norm.set(n[j+3]+t*n[j+6]+t2*n[j+9],n[j+4]+t*n[j+7]+t2*n[j+10],n[j+5]+t*n[j+8]+t2*n[j+11]).normalize();
     normals.setXYZ(i,norm.x,norm.y,norm.z);
    }
   }
   pos.needsUpdate=true;
   if(normals)normals.needsUpdate=true;
  },
  free(){
   if(mesh.geometry===display)mesh.geometry=source;
   display.dispose();
  }
 };
}
