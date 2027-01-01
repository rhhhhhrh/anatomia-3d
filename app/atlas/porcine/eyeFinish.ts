import {opticalFilm,wetOptic} from "./eyeOptics";
import * as T from "three";
import {grainSize,surfaceSlopes,surfaceVolume} from "../volume";

// Low frequencies belong to the mesh. That keeps the same tonal changes
// in the software renderer and across the free and guided experiments.
const noise=new Float32Array(32**3);
let seed=0x98260;
for(let i=0;i<noise.length;i++){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 noise[i]=seed/2147483648-1;
}
const ease=(t:number)=>t*t*(3-2*t);
export function mottle(x:number,y:number,z:number){
 const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
 const u=ease(x-a),v=ease(y-b),w=ease(z-c);
 const i=a&31,j=(a+1)&31,low=(b&31)<<5,high=((b+1)&31)<<5;
 const back=(c&31)<<10,front=((c+1)&31)<<10;
 return ((noise[back|low|i]*(1-u)+noise[back|low|j]*u)*(1-v)+
   (noise[back|high|i]*(1-u)+noise[back|high|j]*u)*v)*(1-w)+
   ((noise[front|low|i]*(1-u)+noise[front|low|j]*u)*(1-v)+
   (noise[front|high|i]*(1-u)+noise[front|high|j]*u)*v)*w;
}

type Mat=T.MeshPhysicalMaterial;
type Textures={grain:T.Data3DTexture;slopes:T.Data3DTexture};
const textures=new WeakMap<Mat,Textures>();

// All shell and section materials of one eye share two lazy GPU fields.
// A software-only bench does not allocate either texture. The sclera
// outlives its individual pieces and is disposed by both scene owners.
function fields(owner:Mat){
 const saved=textures.get(owner);
 if(saved)return saved;
 function field(data:Uint8Array<ArrayBuffer>){
   const tex=new T.Data3DTexture(data,grainSize,grainSize,grainSize);
   tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
   tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
   tex.generateMipmaps=true;tex.needsUpdate=true;
   return tex;
 }
 const pair={grain:field(surfaceVolume()),slopes:field(surfaceSlopes())};
 textures.set(owner,pair);
 const release=()=>{
   owner.removeEventListener("dispose",release);
   textures.delete(owner);
   pair.grain.dispose();pair.slopes.dispose();
 };
 owner.addEventListener("dispose",release);
 return pair;
}

// x = pigment amplitude, y = relief, z = anisotropy, w = fibre family.
// Coordinates remain in the original specimen frame on both sides of a
// section. No chart, polar texture seam, camera or projected pixel scale.
const profiles={
 sclera:[.77,.51,.71,0],edge:[1.04,.75,.65,0],muscle:[1.1,.83,.78,1],
 nerve:[.96,.61,.82,2],fat:[.72,.54,.32,-1],choroid:[1.05,.72,.49,0],
 iris:[1.37,.57,.91,3],ciliary:[.94,.61,.67,3],retina:[.61,.34,.37,0],
 disc:[.76,.38,.22,0]
};
export function eyeTissue(owner:Mat,m:Mat,key:string,section?:T.BufferGeometry){
 if(section&&key==="cornea"){
   opticalFilm(m,"edge",()=>fields(owner));
   return;
 }
 if(section&&(key==="gel"||key==="lens")){
   wetOptic(m,key==="lens",section,()=>fields(owner));
   return;
 }
 if(!Object.prototype.hasOwnProperty.call(profiles,key))return;
 const profile=new T.Vector4().fromArray(profiles[key as keyof typeof profiles]);
 m.userData.tissue=key==="iris"?"iris":key==="muscle"?"muscle":key==="retina"?"membrane":"organ";
 const wall=!!section&&(key==="sclera"||key==="choroid");
 if(wall){m.clearcoat=.60;m.clearcoatRoughness=.142;m.roughness=.36}
 m.customProgramCacheKey=()=>wall?"porcine-section-flat-3":"porcine-tissue-3";
 m.onBeforeCompile=shader=>{
   const {grain,slopes}=fields(owner);
   shader.uniforms.eyeProfile={value:profile};
   if(wall)shader.uniforms.eyePale={value:Number(key==="sclera")};
   shader.uniforms.eyeGrain={value:grain};
   shader.uniforms.eyeSlope={value:slopes};
   shader.vertexShader="varying vec3 eyePoint;\n"+shader.vertexShader.replace(
     "#include <begin_vertex>","#include <begin_vertex>\neyePoint=position;");
   shader.fragmentShader=`varying vec3 eyePoint;
     ${wall?"uniform float eyePale;":""}
     uniform highp sampler3D eyeGrain;
     uniform highp sampler3D eyeSlope;
     uniform mat3 normalMatrix;
     uniform vec4 eyeProfile;
   `+shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
     vec3 ep=eyePoint;
     vec4 tissueBody=texture(eyeGrain,ep*1.27);
     vec3 wander=(tissueBody.rbg-.5)*vec3(.46,.41,.092);
     vec3 bundle=ep*vec3(8.7,9.4,8.4);
     if(eyeProfile.w>2.5){
       // The iris fibres run radially and fork at different distances
       // from the aperture. Use a unit vector, not an atan seam.
       float radius=max(.035,length(ep.xy));
       bundle=vec3(ep.xy/radius*5.1,radius*2.6+ep.z*1.3);
       wander*=.48;
     }else if(eyeProfile.w>1.5){
       bundle.x*=1.-eyeProfile.z;
     }else if(eyeProfile.w>.5){
       bundle.z*=1.-eyeProfile.z;
     }else{
       bundle.yz=mat2(.8,.6,-.6,.8)*bundle.yz;
       bundle.y*=1.-eyeProfile.z;
     }
      ${wall?`
       // Fibres on a section turn with the original globe rather than
       // lining up along a single UV axis across both displayed halves.
       vec3 globe=ep*vec3(1.,1./.965,1./.953);
       float shell=length(globe);
       float cutDepth=clamp((1.-shell)/.06,0.,1.);
       bundle=mix(bundle,globe*4.7+shell*10.3+vec3(0.,.91,.25),.79);
       vec4 lamina=texture(eyeGrain,globe*1.91+shell*6.24+wander*.3);
       vec3 lining=mix(vec3(.68,.55,.50),vec3(1.02,.98,.95),1.-smoothstep(.66,.99,cutDepth));
       diffuseColor.rgb*=mix(vec3(.91,.86,.83),lining,eyePale)*(1.+(.54*(lamina.b-.5)));
      `:""}
     vec4 fibres=texture(eyeGrain,bundle+wander);
     vec4 speck=texture(eyeGrain,ep*22.57+wander+fibres.rrr*.145);
     float pigment=(fibres.r-.5)*.79+(speck.b-.5)*.37+(tissueBody.b-.5)*.32;
     pigment-=.082*(1.-smoothstep(.06,.34,fibres.g));
     vec3 tint=vec3(.13,-.033,-.072)*(tissueBody.r-.5)+vec3(.045,.012,0.)*(fibres.b-.5);
     diffuseColor.rgb*=max(vec3(.47),1.+eyeProfile.x*(pigment+tint));
     // A delicate connective network drapes over the posterior pad.
     // The low-frequency field is shared by adjacent solids, including
     // the freshly exposed part of an oblique cut. No extra texture.
     float partitions=0.;
     if(eyeProfile.w<-.5){
       vec3 at=ep*2.67+.162*(tissueBody.bgr-.5)+.038*(fibres.rbb-.5);
       vec4 cells=texture(eyeGrain,at);
       float width=.135+.53*fwidth(cells.g);
       float border=1.-smoothstep(.012,width,cells.g);
       float inner=1.-smoothstep(.024,.128+.43*fwidth(speck.g),speck.g);
       float tuft=smoothstep(.31,.68,cells.b+.21*(tissueBody.r-.5));
       partitions=border*(.33+.53*tuft)+.15*inner;
       diffuseColor.rgb*=vec3(1.)+vec3(.21,.36,.51)*(tuft-.53)
         -vec3(.153,.198,.24)*partitions;
       diffuseColor.rgb+=vec3(.044,.031,.026)*inner*(1.-tuft);
     }
   `).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
     vec4 slope=texture(eyeSlope,ep*8.93+wander);
     vec3 tilt=normalMatrix*(slope.rgb-.5)/max(.0001,length(normalMatrix[0]));
     tilt-=normal*dot(normal,tilt);
     normal=normalize(normal+tilt*eyeProfile.y);
     if(eyeProfile.w<-.5){
       vec3 du=dFdx(vViewPosition),dv=dFdy(vViewPosition);
       vec3 across=cross(dv,normal),along=cross(normal,du);
       float jac=dot(du,across);
       vec3 fold=sign(jac)*(dFdx(partitions)*across+dFdy(partitions)*along);
       normal=normalize(normal-.00054*fold/max(1.e-9,abs(jac)*length(normalMatrix[0])));
     }
     ${wall?`
       vec3 radial=normalMatrix*normalize(globe)/max(.0001,length(normalMatrix[0]));
       radial-=normal*dot(normal,radial);
       normal=normalize(normal+radial*(mix(.094,.56,eyePale)*(1.-2.*cutDepth)+.072*(lamina.r-.5)));
     `:""}
     float filmWidth=(fibres.b-.5)*.134+(tissueBody.r-.5)*.205+.064*slope.a;
     roughnessFactor=clamp(roughnessFactor+filmWidth-.084*partitions,.19,.79);
   `).replace("#include <clearcoat_normal_fragment_maps>",`#include <clearcoat_normal_fragment_maps>
     #ifdef USE_CLEARCOAT
       clearcoatNormal=normalize(mix(clearcoatNormal,normal,.42));
     #endif
   `).replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
     #ifdef USE_CLEARCOAT
       material.clearcoatRoughness=clamp(material.clearcoatRoughness+filmWidth*.55,.09,.39);
       material.clearcoat*=clamp(.93+.42*(speck.r-.5)-filmWidth,.59,1.06);
     #endif
   `);
 };
}

type Media={cornea:Mat;lens:Mat;gel:Mat;retina:Mat;disc:Mat;artery:Mat;retinal:Mat};
export function clearMedia(m:Media&{sclera:Mat}){
 m.cornea.ior=1.376;m.lens.ior=1.412;m.gel.ior=1.337;
 m.cornea.userData.ocular=new T.Vector4(0,0,0,3);
 m.lens.userData.ocular=new T.Vector4(0,0,0,2);
 for(const mat of [m.retina,m.disc,m.artery,m.retinal])mat.userData.ocular=new T.Vector4(0,0,0,2);
 for(const role of ["lens","cornea","gel"] as const)opticalFilm(m[role],role,()=>fields(m.sclera));
}

// Three's transmission pass samples opaque surfaces behind all clear
// layers. The enclosed fundus must not receive the light of an open bowl.
// Shade only the existing tissues. The iris aperture is an actual hole.
export function cavityLight(m:Media,open:number){
 const t=T.MathUtils.clamp(open,0,1);
 const light=.014+.986*t;
 m.retina.color.setScalar(light);m.disc.color.setScalar(light);
 m.artery.color.setHex(0x823932).multiplyScalar(light);
 m.retinal.color.setHex(0xad594f).multiplyScalar(light);
 for(const mat of [m.retina,m.disc,m.artery,m.retinal]){
   mat.specularIntensity=.025+.555*t;
   mat.userData.ocular.w=t<.1?2:0;
 }
 m.retina.clearcoat=.023+.447*t;m.disc.clearcoat=.018+.302*t;
 m.artery.clearcoat=.015+.145*t;m.retinal.clearcoat=.015+.125*t;
 m.lens.color.setHex(0x12151a).lerp(clearLens,t);
 m.lens.envMapIntensity=.22+.78*t;
 m.lens.specularIntensity=.12+.84*t;
 m.lens.clearcoat=.042+.35*t;
 m.lens.userData.ocular.w=t<.1?2:0;
 m.gel.color.setHex(0xd5e0de).multiplyScalar(.055+.945*t);
 m.gel.clearcoat=.061+.55*t;
 m.gel.envMapIntensity=.16+.75*t;
}
const clearLens=new T.Color(0xe3efe6);
