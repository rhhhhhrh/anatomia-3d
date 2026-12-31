import * as T from "three";
import type {Part} from "../catalog";
import {mottle} from "./eyeFinish";

// Native station ranges in work/atlas/wormBody.mjs. The saddle is a
// second surface of segments 32–37; neither it nor either pole adds rings.
const layers={
 first:[0,1,444],anterior:[1,31,10304],trunk:[31,105,25264],tail:[105,132,9874],
 clitellum:[31,37,8322],prostomium:[0,0,590],mouth:[0,0,590],
 bristles:[1,132,17816],anus:[132,132,590]
} as const;
type Layer=keyof typeof layers;
const {sin,cos,PI,max,min}=Math;
const {smoothstep:smooth}=T.MathUtils;
const dorsal=new T.Color(0x854b51),flank=new T.Color(0xaa665f),ventral=new T.Color(0xcb9687);
const girdle=new T.Color(0xb97f68),tip=new T.Color(0xa9685d);
const bristle=new T.Color(0xbda381),dark=new T.Color(0x542e36);
const wet=new WeakSet<T.Material>();

// Decode the archived loft, not an XY projection. Directions at matching
// stations one period apart follow the bend without riding every groove.
// Paired sine/cosine components stay continuous across the back midline.
function pigment(key:Layer,g:T.BufferGeometry,m:T.MeshPhysicalMaterial){
 const [start,end,count]=layers[key],saddle=key==="clitellum";
 const skin=end>start&&key!=="bristles",steps=(end-start)*(saddle?12:10);
 // The tail mesh also contains a small terminal oval after the loft.
 const loftEnd=saddle?count:2+34*(steps+3);
 const {position:p,color:ao}=g.attributes;
 const colors=new T.BufferAttribute(new Float32Array(count*4),4);
 const flow=skin?new T.BufferAttribute(new Int16Array(count*4),4,true):null;
 const axis=skin?new T.BufferAttribute(new Int8Array(count*3),3,true):null;
 const tangent=new T.Vector3(),other=new T.Vector3(),tint=new T.Color();
 const basic=key==="bristles"?bristle:key==="mouth"||key==="anus"?dark:tip;
 for(let i=0;i<count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  let shade=ao.getX(i);
  tint.copy(basic);
  if(flow&&axis&&i<loftEnd){
   const cols=saddle?57:34;
   const k=saddle?i%(73*57):i-35;
   const row=Math.floor(k/cols),col=k-row*cols;
   const q=start+min(steps,max(0,row))/(saddle?12:10);
   const a=saddle?(2*col/56-1)*2.28:2*PI*col/34;
   const d=cos(a),side=sin(a);
   const outer=saddle?i<73*57:row>=0&&row<=steps;
   const washes=mottle(.073*q-.31,d*1.37+.29,side*1.52+.74);
   const shadeBand=mottle(.746*q+.15*side,1.26+.41*d,side*.86-.56);
   const silk=mottle(.068*q+.12*washes,side*4.52,d*4.52);
   const speck=mottle(.36*x+.24*washes,.61*y,.68*z);
   if(saddle){
    const edge=smooth(min(q-31,37-q),0,.84)*smooth(2.28-Math.abs(a),0,.33);
    tint.copy(girdle).lerp(ventral,.22*smooth(-d,-.3,.67)).lerp(flank,.44*(1-edge));
    shade*=(outer?.91+.107*edge:.84)*(1+.264*washes+.17*silk+.124*shadeBand+.13*speck);
   }else{
    tint.copy(flank).lerp(dorsal,.96*smooth(d+.093*washes,-.25,.93))
     .lerp(ventral,smooth(-d+.08*silk,.08,.91));
    tint.lerp(ventral,.17*smooth(q,57,125));
    if(outer){
     const valley=(.5+.5*cos(2*PI*q))**4;
     const colour=smooth(.81*washes+.46*silk,.002,.61);
     // Keep the authored self-shading. Soften its fixed bright side bands
     // so the view-dependent reflections can follow the actual normals.
     const band=Math.exp(-((d-.46)**2)/.0169);
     shade*=(1-.165*band+.14*valley)*(.994+.24*washes+.16*silk+.127*shadeBand+.113*speck);
     tint.g*=1-.143*colour;tint.b*=1-.081*colour;
    }
   }
   flow.setXYZW(i,d,side,q/132,Number(outer));
   if(outer){
    const step=saddle?6:5,lo=i-cols*min(step,row),hi=i+cols*min(step,steps-row);
    tangent.fromBufferAttribute(p,hi).sub(other.fromBufferAttribute(p,lo)).normalize();
    axis.setXYZ(i,tangent.x,tangent.y,tangent.z);
   }
  }else{
   const fleck=mottle(x*.369,y*.351,z*.395);
   shade*=.961+.17*fleck;
  }
  // A native section rebuild uses the unmodified material pigment.
  colors.setXYZW(i,shade*tint.r/m.color.r,shade*tint.g/m.color.g,shade*tint.b/m.color.b,ao.getW(i));
 }
 g.setAttribute("color",colors);
 if(flow&&axis){g.setAttribute("wormFlow",flow);g.setAttribute("wormAxis",axis)}
 return skin;
}

const finish=/* glsl */`
 #include <clearcoat_normal_fragment_begin>
 float wormDamp=0.;
 {
  float q=vWorm.z*132.;
  vec2 wheel=vWorm.xy/max(.001,length(vWorm.xy));
  float outer=smoothstep(.63,.997,vWorm.w);
  vec4 swath=texture(benchData,vec3(.025*q,.38*wheel));
  vec3 coord=vec3(.047*q,4.5*wheel)+.163*(swath.brr-.5);
  vec4 silk=texture(benchData,coord);
  vec3 slope=texture(benchSlope,coord).xyz-.5;
  float detailGain=outer*(1.-smoothstep(.073,.33,length(fwidth(coord))));
  float fold=pow(.5+.5*cos(6.2831853*q),4.)*(1.-wormSaddle)*outer;
  float wisp=detailGain*((silk.r-.5)*.28+(silk.b-.5)*.12);
  wormDamp=outer*smoothstep(.21,.76,swath.r+.22*(body.b-.5)+.125*fold);
  diffuseColor.rgb*=1.+wisp+.119*(swath.b-.5)*outer;
  vec3 along=normalMatrix*vWormAxis/max(.0001,length(normalMatrix[0]));
  vec3 across=cross(along,normal);
  across*=inversesqrt(max(.001,dot(across,across)));
  float ripple=dot(slope.yz,vec2(-wheel.y,wheel.x))*detailGain;
  normal=normalize(normal+across*(.49*ripple)-.31*outer*tangentGrain);
  roughnessFactor=clamp(roughnessFactor-.064*wormDamp+.05*fold+.079*wisp,.213,.56);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(mix(clearcoatNormal,normal,.38)+.247*ripple*across);
  #endif
 }
`;
const film=/* glsl */`
 #include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
  material.clearcoat*=.71+.72*wormDamp;
  material.clearcoatRoughness=clamp(material.clearcoatRoughness+.077-.133*wormDamp,.125,.36);
 #endif
`;

export function wormBodyFinish(part:Part,g:T.BufferGeometry,material:T.Material):void{
 if(part.species!=="worm"||part.system!=="worm-overview"||part.file!=="worm"||
   part.source!=="illustration"||!part.id.startsWith("worm-")||material.userData.cutSurface)return;
 const key=part.id.slice(5) as Layer;
 if(!Object.prototype.hasOwnProperty.call(layers,key))return;
 const m=material as T.MeshPhysicalMaterial,{position:p,color:c,normal:n}=g.attributes;
 if(!m.isMeshPhysicalMaterial||!m.vertexColors||Math.min(m.color.r,m.color.g,m.color.b)<.001||
    !g.index||p?.count!==layers[key][2]||p.itemSize!==3||n?.count!==p.count||
    c?.itemSize!==4||!c.normalized||!(c.array instanceof Uint8Array)||c.count!==p.count)return;
 const skin=pigment(key,g,m);
 if(wet.has(m))return;
 wet.add(m);
 const saddle=key==="clitellum",dry=key==="bristles";
 m.roughness=dry?.427:saddle?.367:.341;
 m.clearcoat=dry?.101:saddle?.296:.36;
 m.clearcoatRoughness=dry?.32:saddle?.237:.186;
 if(!skin)return;
 const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>cache+":worm-skin-1";
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  if(!s.uniforms.benchData||!s.uniforms.benchSlope)return;
  s.uniforms.wormSaddle={value:Number(saddle)};
  const start="#include <begin_vertex>";
  const vary="varying vec4 vWorm; varying vec3 vWormAxis;\n";
  s.vertexShader=vary+"attribute vec4 wormFlow; attribute vec3 wormAxis;\n"+
    s.vertexShader.replace(start,start+"\nvWorm=wormFlow;vWormAxis=wormAxis;\n");
  s.fragmentShader=vary+"uniform float wormSaddle;\n"+
    s.fragmentShader.replace("#include <clearcoat_normal_fragment_begin>",finish)
     .replace("#include <lights_physical_fragment>",film);
 };
}
