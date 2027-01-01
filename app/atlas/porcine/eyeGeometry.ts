import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {clearMedia,eyeTissue} from "./eyeFinish";
import type {Structure} from "./labState";

export const turn=2*Math.PI;
export const smooth=(v:number)=>{const a=Math.min(1,Math.max(0,v));return a*a*(3-2*a)};
export type P=[x:number,y:number,z:number];
type Draw=(a:number,t:number)=>P;
type Paint=(a:number,t:number,p:P)=>T.Color;
export const point=(p:P)=>new T.Vector3(...p);
export function randomSequence(seed:number){
 return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
}
const {sin,cos}=Math;
export function tone(a:number,t:number){
 return sin(7*a+3*t)*.4+sin(a*11-9*t)*.3+sin(19*a+cos(t*9)+5*t)*.17+cos(35*a+27*t)*.095+sin(61*a+65*t)*.035;
}
export const tint=(rgb:number,power=1)=>new T.Color(rgb).multiplyScalar(power);

/** A periodic, indexed patch in specimen space. The final (duplicate)
 * meridian gives the tiles correct UV derivatives; weld its two normals. */
export function sheet(n:number,m:number,draw:Draw,paint?:Paint,invert=false,closed=true){
 const xyz=[],rgb=[],uv=[],triangles=[];
 for(let j=0;j<=m;j++){
  const t=j/m;
  for(let i=0;i<=n;i++){
   const a=turn*i/n,p=draw(a,t);
   xyz.push(...p);
   if(paint)rgb.push(...paint(a,t,p).toArray());
   uv.push(i/n,t);
   if(i===n||j===m)continue;
   const b=j*(n+1)+i,d=b+n+1;
   if(invert)triangles.push(b,d,b+1,b+1,d,d+1);
   else triangles.push(b,b+1,d,b+1,d+1,d);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 if(paint)g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
 g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 g.setIndex(triangles);
 g.computeVertexNormals();
 if(closed){
  const normals=g.attributes.normal;
  for(let j=0;j<=m;j++){
   const k=j*(n+1);
   const v=new T.Vector3().fromBufferAttribute(normals,k).add(new T.Vector3().fromBufferAttribute(normals,k+n)).normalize();
   for(const i of [k,k+n])normals.setXYZ(i,v.x,v.y,v.z);
  }
 }
 return g;
}

export function add(parent:T.Object3D,g:T.BufferGeometry,m:T.MeshStandardMaterial,key?:Structure){
 const mesh=new T.Mesh(g,m);
 mesh.name=key??"surface";
 if(key)mesh.userData.structure=key;
 if(g.hasAttribute("color"))m.vertexColors=true;
 mesh.castShadow=!m.transparent;mesh.receiveShadow=true;
 if(m.transparent)mesh.renderOrder=5;
 parent.add(mesh);
 return mesh;
}
export function merge(parts:T.BufferGeometry[]){
 const geo=mergeGeometries(parts,false);
 for(const p of parts)p.dispose();
 return geo;
}
export function line(p:P[],radius:number,sides=5,taper=.58){
 const curve=new T.CatmullRomCurve3(p.map(point));
 const g=new T.TubeGeometry(curve,Math.max(5,p.length*2),radius,sides,false);
 const x=g.attributes.position;
 const v=new T.Vector3(),q=new T.Vector3();
 for(let i=0;i<x.count;i++){
  const t=Math.floor(i/(sides+1))/(x.count/(sides+1)-1);
  q.copy(curve.getPointAt(t));
  v.fromBufferAttribute(x,i).lerp(q,taper*t);
  x.setXYZ(i,v.x,v.y,v.z);
 }
 return g;
}

// Kept for callers that request a tile. The specimen uses a shared volume.
export function grain(seed:number,repeat:[number,number]){
 const n=256,arr=new Uint8Array(n*n),random=randomSequence(seed);
 const waves=Array.from({length:28},(_,i)=>[1+Math.floor(random()*(3+i*1.75)),1+Math.floor(random()*(3+i)),random()*turn,1/(i+3)]);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  let v=(random()-.5)*.25;
  for(const [i,j,p,k] of waves)v+=sin(turn*(x*i+y*j)/n+p)*k;
  arr[x+y*n]=Math.max(0,Math.min(255,Math.round(128+v*105)));
 }
 const tex=new T.DataTexture(arr,n,n,T.RedFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(...repeat);
 tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
 return tex;
}

export function finishes(){
 function mat(name:string,color:number,roughness:number,coat=.18){
  const m=new T.MeshPhysicalMaterial({color,roughness,metalness:0,side:T.DoubleSide,
   clearcoat:coat,clearcoatRoughness:roughness*.43,specularIntensity:.58,
   ior:1.395,envMapIntensity:.75});
  m.name=name;return m;
 }
 function glaze(name:string,color:number,opacity:number,roughness:number,coat:number){
  const m=mat(name,color,roughness,coat);
  m.opacity=opacity;m.transparent=true;m.depthWrite=false;m.side=T.FrontSide;
  m.ior=1.37;m.specularIntensity=1;m.envMapIntensity=1.05;m.userData.tissue="membrane";
  return m;
 }
 const result={
  sclera:mat("sclera",0xffffff,.363,.63),
  edge:mat("sclera-cut",0xffffff,.368,.58),
  muscle:mat("muscle",0xffffff,.395,.46),
  fat:mat("fat",0xffffff,.357,.54),
  nerve:mat("nerve",0xffffff,.418,.39),
  vein:mat("vessel",0x803937,.402,.29),
  artery:mat("retinal-vessel",0x823932,.37,.16),
  capillary:mat("scleral-capillary",0xae6258,.436,.21),
  retinal:mat("retinal-capillary",0xad594f,.455,.14),
  choroid:mat("choroid",0xffffff,.366,.36),
  iris:mat("iris",0xffffff,.63,.048),
  zonule:mat("zonule",0x786455,.61,.026),
  ciliary:mat("ciliary",0xffffff,.46,.17),
  retina:mat("retina",0xffffff,.364,.47),
  disc:mat("disc",0xffffff,.405,.32),
  lens:glaze("lens",0xe3efe6,.56,.105,.42),
  cornea:glaze("cornea",0xc2dbe1,.21,.104,.64),
  gel:glaze("vitreous",0xd5e0de,.23,.142,.62),
  fluid:glaze("fluid",0xd8e6e2,.29,.123,.82)
 };
 for(const [name,material] of Object.entries(result))eyeTissue(result.sclera,material,name);
 result.iris.specularIntensity=.21;
 result.zonule.specularIntensity=.22;result.zonule.envMapIntensity=.42;
 result.retinal.userData.tissue=result.artery.userData.tissue=result.vein.userData.tissue=result.capillary.userData.tissue="vessel";
 clearMedia(result);
 return result;
}
export type Materials=ReturnType<typeof finishes>;

// Representative porcine proportions, model radius ~12 mm. No measurement
// or diagnostic uses. The limbus is oval, not a round human iris decal.
export const ry=.965,rz=.953;
export function border(a:number){return Math.acos(1/Math.hypot(cos(a)/.6,sin(a)/.52))}
export function seam(a:number){return .012*sin(a*3+.6)+.007*cos(a*8-1.1)+.0023*sin(17*a)+.0014*cos(53*a)}
export function shell(a:number,b:number,r=1):P{
 const irregular=1+.006*sin(3*a+b)*cos(b)**2+.0025*cos(7*a+3*b)*cos(b)**2;
 return [r*irregular*cos(a)*cos(b),ry*r*irregular*sin(a)*cos(b),rz*r*sin(b)];
}
export function polar(a:number,r:number,z:number,squash=1):P{return [cos(a)*r,sin(a)*r*squash,z]}
