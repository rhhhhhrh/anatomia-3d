import * as T from "three";
import type {Surface} from "./serialSection";
import {headWidth,pectoralRoot} from "./carpContact";
import {plateTone} from "./animalFinish";
import {mottle} from "./eyeFinish";

const {smoothstep:smooth}=T.MathUtils;
const {sin,cos,abs,hypot,sign}=Math;
const fins=new Set(["fish-dorsal","fish-tail","fish-anal","fish-pectoral","fish-pelvic"]);

// Each existing cap is a pair of poles and four eight-point rings.
// Work in its tangent plane. Keep the compressed underside, larger free
// edge and smaller buried shoulder together before any section is made.
// The outer wall itself and every deep stop remain at their source XYZ.
function plates(g:T.BufferGeometry,source:T.BufferAttribute|T.InterleavedBufferAttribute,target:T.BufferAttribute,start:number){
 const uv=g.attributes.atlasWild;
 if(!uv||uv.count!==source.count||source.count<start+408*34)return false;
 for(let j=start;j<start+408*34;j+=34){
  if(uv.getW(j)<1||uv.getW(j)!==uv.getW(j+33)||uv.getX(j)>-.999||uv.getX(j+33)<.999)return false;
 }
 for(let j=start;j<start+408*34;j+=34){
  const seed=plateTone(uv.getW(j));
  const x=.5*(source.getX(j)+source.getX(j+33)),y=source.getY(j),side=sign(source.getZ(j));
  const slopeX=(source.getZ(j+33)-source.getZ(j)-side*.18)/9.2;
  const span=source.getY(j+9)-source.getY(j+13);
  const slopeY=(source.getZ(j+9)-source.getZ(j+13))/Math.max(1,span);
  const shoal=mottle(.041*x,.034*y,side*1.39);
  const scatter=mottle(.147*x,.163*y,side*.97);
  const bend=.43*sin(.041*x+.018*y)+.63*shoal+.53*scatter;
  const rake=.25*scatter+.314*seed+.27*cos(.086*x+.129*y);
  const rise=.042+.194*seed+.124*shoal;
  for(let i=j;i<j+34;i++){
   const u=uv.getX(i),v=uv.getY(i),depth=uv.getZ(i);
   const free=smooth(u,-.54,1);
   const dx=.68*scatter+.44*shoal+v*rake+.39*seed*u-.29*u**5;
   const dy=bend-.68*seed*u+.32*v*shoal+v*free*(.23+.26*scatter);
   // A smaller lower lip disappears into the envelope. It must not
   // float above the taper even when a whole column turns away.
   const lower=smooth(-y,19,43);
   const lift=free*rise+.081*depth-.202*(1-free)-.255*lower;
   target.setXYZ(i,source.getX(i)+dx,source.getY(i)+dy,source.getZ(i)+dx*slopeX+dy*slopeY+side*lift);
  }
 }
 return true;
}

// A continuous bend, evaluated in specimen units on the membrane and
// its shafts alike. No per-triangle offsets that would unzip the web.
function fin(id:string,x:number,y:number,z:number){
 const signZ=sign(z),side=abs(z);
 const wave=mottle(.057*x,.055*y,.023*z);
 if(id==="fish-pectoral"){
  const t=smooth(x+.34*side,-89,-47)*smooth(-y,31,47);
  return signZ*t*(3.1*sin(.084*x-.081*y)+2.27*wave-3.38);
 }
 if(id==="fish-pelvic"){
  const t=smooth(side,11,26);
  return signZ*t*(2.63*sin(.131*x+.089*y)+2.53*wave-1.66);
 }
 if(id==="fish-tail"){
  const t=smooth(x,113,173);
  return t*(4.27*sin(.053*y+.011*x)+2.51*wave+1.03*cos(y*.199-x*.083));
 }
 if(id==="fish-anal")return smooth(-y+.53*x,69,98)*(2.77*wave-2.71*sin(.171*x+.09*y));
 return smooth(y+.25*x,50,83)*(3.36*sin(x*.086-y*.022)+1.28*wave+1.41);
}

// Called once on the verified mounted carp. Other views retain the GLB.
// Clipping, ray hits, software rendering and highlights use the new shape.
export function carpForm(surfaces:readonly Surface[]){
 const breadth=headWidth(surfaces.find(s=>s.id==="fish-body")?.geometry.attributes.position);
 for(const {id,geometry:g} of surfaces){
  if(!id||!g.index)continue;
  const p=g.attributes.position;
  if(!(p instanceof T.BufferAttribute)||p.itemSize!==3)continue;
  const body=id==="fish-body",wall=id==="fish-wall",line=id==="fish-lateral";
  const eye=id==="fish-eye";
  if(!(body||wall||line||eye||fins.has(id)))continue;
  const target=p.clone();
  let from=0,to=p.count;
  if(body||wall){
   from=body?20630:13566;to=from+408*34;
   if(!plates(g,p,target,from))continue;
  }else if(eye&&p.count===5406){
   for(let i=0;i<p.count;i++){
    // Recess both ocular assemblies together and pitch the three
    // nested solids along the local head slope. Never flatten a pupil.
    const x=p.getX(i)+155,y=p.getY(i)-2,z=p.getZ(i),r=hypot(x,y);
    const h=breadth?.(p.getX(i),p.getY(i));
    if(h===undefined){
     target.setZ(i,z-sign(z)*(3.29-.276*x+.214*y+.014*r*r));
    }else{
     const outer=h-.52-.002*r*r+.814*(abs(z)-22.1);
     target.setZ(i,sign(z)*outer);
    }
   }
  }else if(line){
   for(let i=0;i<p.count;i++){
    const x=p.getX(i);
    target.setZ(i,p.getZ(i)-.274+.046*sin(x*.29));
   }
  }else if(fins.has(id)){
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    target.setZ(i,z+fin(id,x,y,z));
   }
   if(id==="fish-pectoral")pectoralRoot(g,target);
  }else continue;
  const n=g.attributes.normal;
  g.setAttribute("position",target);g.deleteAttribute("normal");g.computeVertexNormals();
  if(from&&n){
   const patched=n.clone(),fresh=g.attributes.normal;
   for(let i=from;i<to;i++)patched.setXYZ(i,fresh.getX(i),fresh.getY(i),fresh.getZ(i));
   g.setAttribute("normal",patched);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
 }
}
