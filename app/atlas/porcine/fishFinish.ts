import * as T from "three";
import type {Part} from "../catalog";
import {mottle} from "./eyeFinish";

// The first-person carp reuses animalFinish's exact cap, web and ray
// frames. No second set of scales and no paint on the open lining.
const roles={
 "fish-body":"scale","fish-wall":"scale","fish-lateral":"line",
 "fish-tail":"fin","fish-dorsal":"fin","fish-anal":"fin","fish-pectoral":"fin","fish-pelvic":"fin",
 "fish-eye":"eye"
} as const;
type Role=(typeof roles)[keyof typeof roles];
const {smoothstep:smooth,clamp}=T.MathUtils;
const {abs,hypot,cos,PI}=Math;
const done=new WeakSet<T.BufferAttribute>();
const layered=new WeakSet<T.Material>();

// The existing two eyes in fishBody.mjs each have a 22x31 orbital loft,
// 32x45 iris and 22x31 pupil. Keep the three solids separate, including
// at oblique incidence. Z sign selects the original mirrored side.
const orb=21*31+2,iris=31*45+2,eyeCount=2*orb+iris;
function eye(g:T.BufferGeometry,m:T.MeshPhysicalMaterial){
 const {position:p,color:a}=g.attributes;
 const colors=new T.BufferAttribute(new Float32Array(p.count*4),4);
 const zone=new T.BufferAttribute(new Int8Array(p.count),1,true);
 const tint=new T.Color(),rim=new T.Color(0x443522),socket=new T.Color(0x817453);
 const amber=new T.Color(0xb9904f),straw=new T.Color(0xe2c177),deep=new T.Color(0x684623);
 for(let i=0;i<p.count;i++){
  const j=i%eyeCount,role=j<orb?-1:j<orb+iris?0:1;
  zone.setX(i,role);
  const x=p.getX(i)+156.3,y=p.getY(i)-2.28,z=p.getZ(i),r=hypot(x,y);
  const u=x/Math.max(.1,r),v=y/Math.max(.1,r);
  const spoke=mottle(9.4*u,9.4*v,.27*r+.12*z);
  const cloud=mottle(.46*x,.46*y,.32*z);
  const light=a.getX(i);
  if(role===0){
   const outer=hypot((x-.7)/7.65,(y+.08)/7.5);
   const margin=smooth(outer,.865,.998),inner=1-smooth(r,4.99,5.52);
   tint.copy(amber).lerp(straw,.43+.26*spoke-.22*v).lerp(deep,.78*margin+.42*inner);
   tint.multiplyScalar(light*(.98+.42*spoke+.23*cloud));
  }else if(role<0){
   tint.copy(rim).lerp(socket,1-smooth(abs(z),18.6,23.8));
   tint.multiplyScalar((.72+.17*cloud)*light/.08);
  }else{
   tint.setRGB(.0032,.0047,.0053).multiplyScalar(1+.18*cloud);
  }
  // Retain the material's own pigment for the separate section engine.
  colors.setXYZW(i,tint.r/m.color.r,tint.g/m.color.g,tint.b/m.color.b,a.getW(i));
 }
 g.setAttribute("fishZone",zone);
 return colors;
}

function surface(kind:Exclude<Role,"eye">,g:T.BufferGeometry){
 const {position:p,color:a,atlasWild:f}=g.attributes;
 const colors=new T.BufferAttribute(new Uint8Array(a.array),4,true);
 for(let i=0;i<p.count;i++){
  const part=f?.getW(i)??0;
  if(kind==="scale"&&part<1)continue;
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const wash=mottle(.041*x+.32,.061*y+.23,.057*z);
  const fleck=mottle(.247*x,.56*y+.17*wash,.39*z);
  let red=1,green=1,blue=1,glow=1;
  if(kind==="scale"){
   // Colours vary continuously across both flanks and the removable
   // panel. The radius follows the taper of the caudal peduncle.
   const h=y/(59-41*smooth(x,-27,113));
   const back=smooth(h+.135*wash,-.09,.81);
   const gold=smooth(wash+.23*fleck,-.73,.71);
   const s=f.getX(i),t=f.getY(i),seed=part-1.5;
   const leading=1-smooth(s,-.82,.33);
   const edge=smooth(hypot(s+.14,t),.72,1.03)*(1-leading);
   red=.921+.095*gold-.164*back-.076*edge;
   green=1.009+.102*back+.041*gold+.10*edge;
   blue=1.221-.197*gold+.21*back+.162*edge;
   glow=1.01+.164*wash+.109*fleck+.082*seed-.15*leading+.16*edge;
  }else if(kind==="fin"){
   const sheet=part>0,u=f.getX(i),t=f.getY(i);
   const reach=smooth(t,.04,.97),end=smooth(t,.72,1);
   const reed=sheet?cos(2*PI*u):0;
   const cloud=mottle(.19*u,.86*t,.12*z+.23);
   // Thin warm webs read lighter between the actual tapering, split
   // supports. Keep them depth-writing, including the reverse surfaces.
   red=.74+.108*reach+.096*cloud;
   green=.852+.236*reach+.112*cloud;
   blue=1.18+.48*reach+.19*cloud+.14*end;
   glow=(sheet?.948-.158*reed+.141*end:.777+.09*reach)+.186*wash+.139*fleck;
  }else{
   // A continuous but less ink-dark line, still independently selectable.
   red=1.92;green=1.08;blue=.83;glow=1+.168*wash+.13*fleck;
  }
  colors.setXYZ(i,clamp(a.getX(i)*glow*red,0,1),clamp(a.getY(i)*glow*green,0,1),clamp(a.getZ(i)*glow*blue,0,1));
 }
 return colors;
}

// A local surface gradient in view space, using derivatives of the mesh
// coordinate itself. It follows the same plate or web after a second cut.
const fold=/* glsl */`
  vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
  vec3 U=cross(dy,normal),V=cross(normal,dx);
  vec3 dir=sign(dot(dx,U))*(dFdx(path)*U+dFdy(path)*V);
  dir/=max(.000001,length(dir));
  normal=normalize(normal+dir*bend);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal+dir*(.57*bend));
  #endif
`;
const scale=/* glsl */`
 {
  vec2 q=vAnimal.xy+vec2(.12,0.);
  float path=length(q);
  float seed=vAnimal.w-1.5;
  float mask=step(.5,vAnimal.w)*(1.-smoothstep(.17,.57,fwidth(path)));
  float tail=smoothstep(-.27,.72,vAnimal.x);
  float rim=1.-smoothstep(.009,.218+fwidth(path),abs(path-.91));
  float phase=path*52.+4.*seed+1.62*(fine.r-.5);
  float stria=sin(phase)*(1.-smoothstep(.84,3.,fwidth(phase)));
  float bend=mask*(.25+.75*tail)*(.132*rim+.047*stria+.044*seed);
  ${fold}
  roughnessFactor=clamp(roughnessFactor+mask*(.061*(1.-tail)-.039*rim+.029*stria),.204,.56);
 }
`;
const fin=/* glsl */`
 {
  float sheet=step(.5,vAnimal.w),t=vAnimal.y;
  float path=vAnimal.x+.019*(fine.b-.5)*t;
  float filtered=sheet*(1.-smoothstep(.16,.51,fwidth(path)));
  float bend=.146*filtered*sin(6.283185*path);
  ${fold}
  float through=.5-.5*cos(6.283185*path);
  float light=filtered*through*smoothstep(.1,.94,t);
  diffuseColor.rgb*=1.+vec3(.113,.158,.183)*light;
  roughnessFactor=clamp(roughnessFactor-.11*sheet+.044*(1.-sheet)-.052*light,.242,.533);
 }
`;
const optic=/* glsl */`
 {
  float iris=1.-abs(vFishZone);
  float pupil=step(.5,vFishZone);
  vec2 p=labCoord.xy+vec2(156.3,-2.28);
  float radius=max(length(p),.1);
  vec2 polar=p/radius;
  vec4 fibre=texture(benchData,vec3(.61*polar,.012*radius+.043*labCoord.z));
  float spoke=iris*(.64*(fibre.r-.5)+.29*(fibre.b-.5));
  diffuseColor.rgb*=vec3(1.+spoke,1.+.85*spoke,1.+.61*spoke);
  normal=normalize(mix(normal,nonPerturbedNormal,.63*iris+.94*pupil));
  roughnessFactor=mix(.354,.231+spoke*.21,iris)-.208*pupil;
  #ifdef USE_CLEARCOAT
   // A single, low-amplitude optical film follows the two existing
   // front faces. Real light sources supply every reflection.
   vec3 dome=normalize(normalMatrix*vec3(p*.106,sign(labCoord.z)));
   float exposed=smoothstep(.4,.92,dot(dome,nonPerturbedNormal));
   clearcoatNormal=normalize(mix(clearcoatNormal,dome,(iris+pupil)*exposed*.63));
  #endif
 }
`;

function film(kind:Role,m:T.MeshPhysicalMaterial){
 if(layered.has(m))return;
 layered.add(m);
 if(kind==="line"){m.roughness=.391;return}
 const opticZone=kind==="eye";
 m.clearcoat=opticZone?.496:kind==="scale"?.314:.192;
 m.clearcoatRoughness=opticZone?.123:kind==="scale"?.207:.251;
 if(opticZone)m.roughness=.224;
 const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>cache+":carp-"+kind;
 m.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  if(!shader.uniforms.benchData||(!opticZone&&!shader.fragmentShader.includes("varying vec4 vAnimal;")))return;
  if(opticZone){
   const v="varying float vFishZone;\n",begin="#include <begin_vertex>";
   shader.vertexShader=v+"attribute float fishZone;\n"+shader.vertexShader.replace(begin,begin+"\nvFishZone=fishZone;\n");
   shader.fragmentShader=v+shader.fragmentShader;
  }
  const hook="#include <clearcoat_normal_fragment_begin>";
  shader.fragmentShader=shader.fragmentShader.replace(hook,hook+(opticZone?optic:kind==="scale"?scale:fin));
 };
}

export function fishFinish(part:Part,g:T.BufferGeometry,material:T.Material):void{
 if(part.species!=="fish"||part.file!=="fish"||part.source!=="illustration"||
  !Object.prototype.hasOwnProperty.call(roles,part.id)||material.userData.cutSurface)return;
 const kind=roles[part.id as keyof typeof roles],m=material as T.MeshPhysicalMaterial;
 const {position:p,normal:n,color:a,atlasWild:f}=g.attributes;
 if(!m.isMeshPhysicalMaterial||!m.vertexColors||!g.index||p?.itemSize!==3||n?.count!==p.count||
   a?.itemSize!==4||!a.normalized||!(a.array instanceof Uint8Array)||a.count!==p.count||
   (a instanceof T.BufferAttribute&&done.has(a)))return;
 if(kind==="eye"&&(p.count!==2*eyeCount||Math.min(m.color.r,m.color.g,m.color.b)<.001))return;
 if((kind==="scale"||kind==="fin")&&(f?.count!==p.count||f.itemSize!==4||!m.userData.animalCoat))return;
 const colors=kind==="eye"?eye(g,m):surface(kind,g);
 done.add(colors);g.setAttribute("color",colors);
 film(kind,m);
}
