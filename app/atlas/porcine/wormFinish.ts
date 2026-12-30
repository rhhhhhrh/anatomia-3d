import * as T from "three";
import type {Part} from "../catalog";
import {mottle} from "./eyeFinish";

// Only the two illustrated bench plates. The intact teaching atlas and
// native cap pigments continue to use their own, unchanged source colours.
const palette={
 epidermis:["skin",0x9e665e],circular:["ring",0xc7a99a],longitudinal:["bundle",0x9e5a60],
 setae:["bristle",0xcbb694],coelom:["fluid",0x758e8d],"gut-wall":["gut",0xbe957f],
 typhlosole:["fold",0xac7165],"dorsal-section":["vessel",0x9d494d],
 "ventral-section":["vessel",0x8d3d43],"cord-section":["cord",0xd3c4a0],
 wall:["wall",0xa06e67],septa:["veil",0xcbaea3],buccal:["organ",0xb58a7b],
 pharynx:["organ",0xae6b66],esophagus:["organ",0xc3a694],crop:["organ",0xc1a787],
 gizzard:["organ",0x9a5958],intestine:["organ",0xb38c78],dorsal:["vessel",0x974246],
 ventral:["vessel",0x913842],arches:["vessel",0xa04e4c],branches:["vessel",0x853537],
 brain:["cord",0xcdbfa5],collar:["cord",0xc8b495],cord:["cord",0xd4c79d],ganglia:["cord",0xd9cba0]
} as const;
type Kind=(typeof palette)[keyof typeof palette][0];
// Base roughness, clearcoat, coat roughness and a rest-space frame selector.
const optics:Record<Kind,[number,number,number,number]>={
 skin:[.334,.34,.205,1],ring:[.392,.224,.26,1],bundle:[.415,.216,.261,2],
 bristle:[.391,.104,.313,0],fluid:[.218,.59,.147,3],gut:[.367,.257,.217,1],
 fold:[.314,.305,.223,0],vessel:[.33,.301,.202,0],cord:[.362,.237,.256,0],
 wall:[.336,.354,.218,4],veil:[.352,.273,.24,0],organ:[.382,.236,.243,0]
};
const coated=new WeakSet<T.Material>();
const {smoothstep:smooth}=T.MathUtils;

// Bake low frequencies in linear light. Float multipliers can lift weak
// channels (the old blue fluid, orange fold and yellow cords) without
// changing material.color, which nativeFaces also uses after a fresh split.
function pigment(g:T.BufferGeometry,kind:Kind,tint:T.Color){
 const {position:p,color:source,normal:n}=g.attributes;
 const stride=source.itemSize;
 const out=new T.BufferAttribute(new Float32Array(p.count*stride),stride);
 const fluid=kind==="fluid",wall=kind==="wall",cord=kind==="cord"||kind==="bristle";
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const radius=Math.max(.01,Math.hypot(x,y));
  const u=fluid?x*3.76/radius:.133*x,v=fluid?y*3.76/radius:.144*y;
  const a=mottle(.64+u,v+.037*x,.12*z-.33);
  const b=mottle(2.62*u-.57,2.27*v+.28*a,1.21+.401*z);
  const tinting=smooth(.72*a+.41*b,.003,.483);
  let gain=1+.303*a+.183*b;
  if(wall){
   // Five model units per pre-existing segment in wormInside.mjs.
   const furrow=(.5+.5*Math.cos(x*1.25663706))**3;
   gain*=1-.144*furrow+.16*mottle(x*.42+.043*z,y*.064,.051*z);
  }else if(kind==="bundle"){
   const rim=smooth(radius,22.55,25.1);
   gain*=.85+.207*rim+.25*mottle(18*x/radius,18*y/radius,z*.13);
  }else if(kind==="ring"||kind==="skin"||kind==="gut"){
   const outside=(x*n.getX(i)+y*n.getY(i))/radius;
   gain*=.96+.112*outside+.065*Math.abs(n.getZ(i));
  }else if(fluid){
   gain=.97+.163*a+.106*b-.147*smooth(radius,19.4,22.22);
  }else if(cord)gain=1+.147*a+.089*b;
  const warm=(fluid||cord ? .074 : .128)*tinting;
  out.setXYZ(i,source.getX(i)*tint.r*(gain+.21*warm),
   source.getY(i)*tint.g*(gain-warm),source.getZ(i)*tint.b*(gain-.54*warm));
  if(stride===4)out.setW(i,source.getW(i));
 }
 g.setAttribute("color",out);
}

// Native transverse rings are XY around Z, the anterior plate runs along X.
// Continuous unit vectors avoid a polar UV seam. Keep the very shallow
// fluid volume opaque and pickable, with a softer interior and a glossier
// rim at its actual inner and outer radii. No screen-space overlay.
const grain=/* glsl */`
 #include <clearcoat_normal_fragment_begin>
 {
  vec3 q=labCoord;
  float r=max(length(q.xy),.001);
  vec3 radial=vec3(q.xy/r,0.);
  vec3 fibre=q*.106;
  float edge=0.;
  float fluid=0.;
  if(wormFrame==1.){
   fibre=vec3(r*.265,q.x*.031+q.z*.059,q.y*.037);
  }else if(wormFrame==2.){
   fibre=vec3(radial.xy*6.21,r*.067+q.z*.041);
  }else if(wormFrame==3.){
   fluid=1.;
   fibre=q*.039;
   edge=1.-smoothstep(.02,1.24,min(r-13.48,22.22-r));
  }else if(wormFrame==4.){
   fibre=q*vec3(.242,.031,.037);
  }
  vec3 bent=fibre+(body.brr-.5)*.176+(fine.rgb-.5)*.037;
  vec4 folds=texture(benchData,bent);
  vec4 relief=texture(benchSlope,bent+.061*folds.brr);
  vec3 slope=relief.rgb-.5;
  if(wormFrame==1.)slope=radial*slope.x+vec3(slope.yz*.22,.0);
  if(wormFrame==2.)slope-=radial*dot(slope,radial)*.81;
  if(wormFrame==4.)slope.yz*=.36;
  float fade=1.-smoothstep(.027,.156,length(fwidth(fibre)));
  vec3 dn=normalMatrix*slope/max(.0001,length(normalMatrix[0]));
  dn-=dot(dn,normal)*normal;
  float shade=(folds.r-.5)*.52+(folds.b-.5)*.29;
  float soft=(.5-fine.b)*.21;
  diffuseColor.rgb*=clamp(1.+shade*(1.-.57*fluid)-.32*edge,.54,1.41);
  if(fluid>.5){
   float inner=step(r,17.85)*2.-1.;
   vec3 bevel=normalMatrix*(inner*radial)/max(.0001,length(normalMatrix[0]));
   dn+=.25*edge*(bevel-normal*dot(bevel,normal));
   normal=normalize(normal-.58*tangentGrain);
  }
  normal=normalize(normal+dn*(.56-.19*fluid)*fade);
  roughnessFactor=clamp(roughnessFactor+.074*shade+.19*soft-.051*edge,.174,.59);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(mix(clearcoatNormal,normal,.36)+dn*.284*fade);
  #endif
 }
`;

export function wormFinish(part:Part,g:T.BufferGeometry,material:T.Material):void{
 if(part.species!=="worm"||part.source!=="illustration"||!part.id.startsWith("worm-")||
    material.userData.cutSurface||material.userData.animalCoat!==undefined)return;
 const key=part.id.slice(5);
 if(!Object.prototype.hasOwnProperty.call(palette,key))return;
 const m=material as T.MeshPhysicalMaterial,{color,position,normal}=g.attributes;
 if(!m.isMeshPhysicalMaterial||!m.vertexColors||!g.index||!position?.count||position.itemSize!==3||
    normal?.count!==position.count||color?.count!==position.count||color.itemSize!==4||
    !color.normalized||!(color.array instanceof Uint8Array)||
    Math.min(m.color.r,m.color.g,m.color.b)<.001)return;
 const [kind,hex]=palette[key as keyof typeof palette];
 const base=new T.Color(hex);
 // The first detailed split can remesh each half but reuse its material.
 // Replace each fresh RGBA8 attribute once; patch the shader only once.
 pigment(g,kind,new T.Color(base.r/m.color.r,base.g/m.color.g,base.b/m.color.b));
 if(coated.has(m))return;
 coated.add(m);
 const [rough,coat,blur,frame]=optics[kind];
 m.roughness=rough;m.clearcoat=coat;m.clearcoatRoughness=blur;
 if(kind==="organ")return; // The existing visceral film owns these surfaces.
 const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>cache+":worm-finish-1";
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  if(!s.uniforms.benchData||!s.uniforms.benchSlope)return;
  s.uniforms.wormFrame={value:frame};
  s.fragmentShader="uniform float wormFrame;\n"+s.fragmentShader.replace("#include <clearcoat_normal_fragment_begin>",grain);
 };
}
