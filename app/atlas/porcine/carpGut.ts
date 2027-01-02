import {archShape} from "./carpReverse";
import * as T from "three";

type Layer={id?:string;geometry:T.BufferGeometry;material?:T.Material};
const rings=225,sides=18,count=rings*sides;
const registered=new WeakMap<T.BufferGeometry,number>();

function fingerprint(g:T.BufferGeometry){
 const p=g.attributes.position,index=g.index;
 if(!index||index.itemSize!==1||index.normalized||!p||p.itemSize!==3||p.normalized||
    !(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||
    g.drawRange.start!==0||g.drawRange.count<index.count)return;
 const bits=new Uint32Array(p.array.buffer,p.array.byteOffset,p.count*3);
 let h=0x811c9dc5;
 for(let i=0;i<bits.length;i++)h=Math.imul(h^bits[i],16777619);
 for(let i=0;i<index.count;i++)h=Math.imul(h^index.getX(i),16777619);
 return h>>>0;
}

// Only the intact registered assembly can generate new cap contours.
// Fragments inherit attributes, but cannot be recast as fresh sources.
export function fittedGut(g:T.BufferGeometry){
 const issued=registered.get(g);
 return issued!==undefined&&g.attributes.position?.count===2*count&&
    g.index?.count===12*count&&fingerprint(g)===issued;
}

export function archGut(g:T.BufferGeometry){
 if(!fittedGut(g))return false;
 archShape(g);registered.set(g,fingerprint(g)!);
 return true;
}

// The source is a bent solid strand with single-vertex end caps. Reuse
// all 4,050 side samples verbatim. Inset the second sheet in the actual
// transported sections, including v2's asymmetrical returning bends.
// The thickness and folds are illustrative, not scan measurements.
function hollow(source:T.BufferGeometry){
 const p=source.attributes.position,c=source.attributes.color,n=source.attributes.normal;
 const xyz=new T.BufferAttribute(new Float32Array(6*count),3);
 const rgb=new T.BufferAttribute(new Uint8Array(8*count),4,true);
 const frame=new T.BufferAttribute(new Float32Array(8*count),4);
 const index:number[]=[];
 const prev=new T.Vector3(),center=new T.Vector3(),v=new T.Vector3();
 let arc=0;
 for(let j=0;j<rings;j++){
  center.set(0,0,0);
  for(let k=0;k<sides;k++)center.add(v.fromBufferAttribute(p,1+j*sides+k));
  center.multiplyScalar(1/sides);
  if(j)arc+=prev.distanceTo(center);
  prev.copy(center);
  for(let k=0;k<sides;k++){
   const i=j*sides+k,inside=i+count,theta=2*Math.PI*k/sides;
   const u=Math.cos(theta),w=Math.sin(theta);
   const fold=Math.cos(5*theta+.041*arc+.25*Math.sin(.117*arc));
   const wave=Math.sin(3*theta-.068*arc+.27*Math.sin(.173*arc));
   const scale=.775+.016*fold+.009*wave;
   v.fromBufferAttribute(p,i+1);
   xyz.setXYZ(i,v.x,v.y,v.z);
   v.sub(center).multiplyScalar(scale).add(center);
   xyz.setXYZ(inside,v.x,v.y,v.z);
   const r=c.getX(i+1),g=c.getY(i+1),b=c.getZ(i+1),alpha=c.getW(i+1);
   rgb.setXYZW(i,r,g,b,alpha);
   const shade=.892-.053*fold-.026*wave;
   rgb.setXYZW(inside,r*shade,g*shade*.814,b*shade*.857,alpha);
   frame.setXYZW(i,arc,u,w,0);frame.setXYZW(inside,arc,u,w,1);
  }
 }
 // Each old side triangle and its opposite-facing inner counterpart.
 const native=source.index!;
 for(let t=3*sides;t<native.count-3*sides;t+=3){
  const a=native.getX(t)-1,b=native.getX(t+1)-1,c=native.getX(t+2)-1;
  index.push(a,b,c,a+count,c+count,b+count);
 }
 // Join only the annular end rims. There is no triangle across either
 // center. One connected, oriented shell retains a continuous lumen.
 for(let k=0;k<sides;k++){
  const i=k,j=(k+1)%sides,a=count-sides+i,b=count-sides+j;
  index.push(i,i+count,j+count,i,j+count,j);
  index.push(a,b+count,a+count,a,b,b+count);
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",xyz);g.setAttribute("color",rgb);
 g.setAttribute("gutFrame",frame);g.setIndex(index);g.computeVertexNormals();
 const normals=g.attributes.normal;
 for(let i=0;i<count;i++)normals.setXYZ(i,n.getX(i+1),n.getY(i+1),n.getZ(i+1));
 g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}


// A subdued wet film on the existing outer sheet only. Its single
// lighter border and short branches follow the transported frame.
// There is no extra membrane mesh, opacity or independent pick target.
const coated=new WeakSet<T.Material>();
function film(material:T.MeshStandardMaterial){
 if(coated.has(material))return;
 coated.add(material);
 const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.customProgramCacheKey=()=>key+":carp-gut-1";
 material.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  const begin="#include <begin_vertex>",light="#include <lights_physical_fragment>";
  if(!shader.vertexShader.includes(begin)||!shader.fragmentShader.includes(light))return;
  const pass="varying vec4 vCarpGut;\n";
  shader.vertexShader="attribute vec4 gutFrame;\n"+pass+
   shader.vertexShader.replace(begin,begin+"\nvCarpGut=gutFrame;\n");
  shader.fragmentShader=pass+shader.fragmentShader.replace(light,/* glsl */`
   {
    float s=vCarpGut.x;
    vec2 side=normalize(vCarpGut.yz+vec2(.000001,0.));
    float phase=.017*s+.31*sin(.083*s);
    vec2 rail=vec2(cos(phase),sin(phase));
    float across=dot(side,vec2(-rail.y,rail.x));
    float tissue=(1.-smoothstep(.08,.85,vCarpGut.w))*smoothstep(.35,.82,dot(side,rail));
    float wash=exp(-8.*across*across)*tissue;
    float fine=.118*s+.72*across+.11*sin(.41*s+.9*across);
    float aa=min(.5,fwidth(fine));
    float strand=(1.-smoothstep(.012,.033+aa,abs(fract(fine+.5)-.5)))*(1.-smoothstep(.09,.4,aa));
    float branch=wash*strand*smoothstep(-.46,.13,across);
    diffuseColor.rgb*=vec3(1.)+vec3(.058,.046,.034)*wash-vec3(.009,.097,.068)*branch;
    roughnessFactor=clamp(roughnessFactor-.042*wash,.16,1.);
   }
   #include <lights_physical_fragment>
  `);
 };
 material.needsUpdate=true;
}

// Only after the v3 mount and carpCavity, before the first draw or cut.
export function carpGut(surfaces:readonly Layer[],pose?:(g:T.BufferGeometry)=>void){
 const layer=surfaces.find(s=>s.id==="fish-intestine");
 if(!layer)return false;
 const source=layer.geometry,{position:p,normal:n,color:c}=source.attributes;
 if(!p||p.count!==count+2||n?.itemSize!==3||n.count!==p.count||
    c?.count!==p.count||c.itemSize!==4||!c.normalized||!(c.array instanceof Uint8Array)||
    source.index?.count!==count*6||fingerprint(source)!==1810021196)return false;
 const g=hollow(source);
 pose?.(g);
 registered.set(g,fingerprint(g)!);
 g.addEventListener("dispose",()=>registered.delete(g));
 const material=layer.material;
 if(material instanceof T.MeshStandardMaterial&&surfaces.every(s=>s===layer||s.material!==material))film(material);
 layer.geometry=g;
 source.dispose();
 return true;
}
