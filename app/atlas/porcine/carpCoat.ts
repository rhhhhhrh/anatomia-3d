import * as T from "three";
import {foreground,referenceWidth,type Plate} from "./carpContour";
import {carpRecord,type CarpPixels} from "./carpRecords";
import {settings,sweep} from "./CarpBenchView";
import {mountPlate} from "./carpVisibility";

const {min,max,round}=Math;
const {smoothstep:smooth}=T.MathUtils;
export type Fields={side:T.DataTexture;near?:T.DataTexture;visibility:T.DataTexture;reverse?:boolean;arched?:boolean};

// Keep transparency separate from surface identifiers, so trilinear
// filtering and the anisotropic footprint also filter the pigment edge.
// Exclude the white support and its grey shadow using the raw sample.
// Dilate just the colour into the transparent gutter. This avoids dark
// fringes when the live sample footprint straddles a paper boundary.
function coverage(ink:CarpPixels["data"],q:number){
 const a=ink[q],b=ink[q+1],c=ink[q+2];
 const peak=max(a,b,c),low=min(a,b,c);
 const shadow=smooth(peak,169,212)*(1-smooth(peak-low,3,11));
 return round(255*(1-smooth(low,236,249))*(1-shadow));
}

// The full-resolution close plate is wider than 4096. Keep the native
// texel pitch on the front, put the left strip in the bottom gutter
// transposed, and overlap by 64 samples for anisotropic footprints.
// Side plates 1024×512, detail 4096×3584. Both whole-fish sheets
// share an atlas when present, keeping the same sampler budget.
export function fieldImage(s:Plate,image:CarpPixels):CarpPixels{
 const {width:w,height:h,data:source}=image;
 const close=s==="detail";
 if((s!=="detail"&&s!=="broadside"&&s!=="reverse")||carpRecord[s].width!==w||carpRecord[s].height!==h||source.length!==4*w*h)throw Error("标本采样尺寸有误");
 const width=close?4096:w,height=close?3584:h;
 const data=new Uint8Array(4*width*height);
 const start=close?224:0,limit=close?2688:h,end=close?5120:w;
 const u=new Uint32Array(source.byteOffset%4?source.slice().buffer:source.buffer,source.byteOffset%4?0:source.byteOffset,w*h);
 const v=new Uint32Array(data.buffer);
 const row=new Uint8Array(end);
 // The reverse studio ground includes a reflection below the fins.
 const matte=s==="reverse"?foreground(image,s):undefined;
 for(let y=start;y<limit;y++){
  const t=y-start,base=y*w;
  for(let x=0;x<end;x++)row[x]=matte?255*matte[base+x]:coverage(source,(base+x)*4);
  let prior=-32,next=-1;
  for(let x=0;x<end;x++){
   const bits=row[x];
   let col=x;
   if(bits)prior=x;
   else{
    if(next<x){
     next=x+1;
     while(next<end&&!row[next])next++;
    }
    const before=x-prior,after=next<end?next-x:32;
    if(min(before,after)>12)continue;
    col=before<after?prior:next;
   }
   const pixel=u[base+col];
   if(!close||x>=1024){
    const j=t*width+x-(close?1024:0);
    v[j]=pixel;data[4*j+3]=bits;
   }
   if(close&&x<1088){
    const j=(2496+x)*width+t;
    v[j]=pixel;data[4*j+3]=bits;
   }
  }
 }
 return {width,height,data};
}

// Only the physical shader uses this second sample, in rest coordinates.
// The studio is an estimate. Lighting the mounted specimen again is
// handled by the live renderer, including shadowing and clear coat.
type Shader=Parameters<T.MeshPhysicalMaterial["onBeforeCompile"]>[0];
export function applyPlate(s:Shader,fields:Fields,zone:number){
 const uniforms=s.uniforms;
 for(const [letter,take] of [["A","detail"],["B","broadside"],["C","reverse"]] as const){
  if(letter==="C"&&!fields.reverse)continue;
  const {basis,point,uv}=mountPlate(take),w=referenceWidth(take);
  const row=settings[take];
  uniforms["plateSize"+letter]={value:new T.Vector2(w,w/2)};
  uniforms["units"+letter]={value:new T.Vector2(row[6]/row[2],row[6])};
  uniforms["basis"+letter]={value:basis};
  uniforms["point"+letter]={value:point};
  uniforms["plate"+letter]={value:uv};
 }
 for(const [k,[colour,strength]] of Object.entries(sweep))
  uniforms["sweep"+k]={value:new T.Color(colour).multiplyScalar(strength)};
 uniforms.plateDepth={value:fields.visibility};
 uniforms.sideField={value:fields.side};
 if(fields.near)uniforms.detailField={value:fields.near};
 uniforms.coatZone={value:zone};
 const pars="#include <lights_physical_pars_fragment>";
 const header="#define CARP_PRECISION\n"+(fields.near?"#define CARP_SPREAD\n":"")+
  (fields.reverse?"#define CARP_PAIR\n"+(fields.arched?"#define CARP_ARCH\n":""):"");
 const other=fields.reverse?"attribute vec3 carpMate,carpMateAxis; varying vec3 matePoint,mateShift;\n":"";
 const assign=fields.reverse?"matePoint=carpMate;mateShift=carpMateAxis-normal;\n":"";
 s.vertexShader=header+other+"attribute vec3 carpSeed; varying vec3 shiftCarp;\n"+
  s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nshiftCarp=carpSeed-normal;\n"+assign);
 s.fragmentShader=header+calibration+s.fragmentShader.replace(pars,pars+lightSource);
}

const calibration=/* glsl */`
 varying vec3 shiftCarp;
 uniform mat3 basisA,basisB;
 uniform mat4 plateA,plateB;
 uniform vec3 pointA,pointB,sweepBed,sweepSky,sweepKey,sweepFill,sweepRim,sweepBounce;
 uniform float coatZone;
 uniform sampler2D sideField;
 #ifdef CARP_SPREAD
 uniform sampler2D detailField;
 #endif
 uniform sampler2D plateDepth;
 uniform vec2 plateSizeA,plateSizeB;
 uniform vec2 unitsA,unitsB;
 #ifdef CARP_PAIR
  varying vec3 matePoint,mateShift;
  uniform mat3 basisC;
  uniform mat4 plateC;
  uniform vec3 pointC;
  uniform vec2 plateSizeC,unitsC;
  #ifdef CARP_SPREAD
   const float reverseRow=1162.;
  #else
   const float reverseRow=512.;
  #endif
 #endif
 // The observation belongs only to the foremost surface. Interpolate
 // four independent visibility tests, never four packed identifiers.
 float visibleTap(ivec2 cell,float row,vec2 offset,vec3 N,vec3 ray,float z,vec2 units){
  ivec2 size=textureSize(plateDepth,0);
  vec4 packedSample=floor(texelFetch(plateDepth,clamp(cell+ivec2(0,int(row)),ivec2(0),size-1),0)*255.+.5);
  if(abs(packedSample.b-coatZone)>.5)return 0.;
  float front=(packedSample.x*256.+packedSample.y-32768.)*.01;
  // Compare against the local tangent plane. This removes the depth
  // gradient of oblique surfaces before testing for occlusion.
  vec2 stepXY=offset*vec2(1.,-1.)*(units.x-front)/units.y;
  float residual=abs(dot(N.xy,stepXY)+(front-z)*dot(ray,N));
  float conf=1.-smoothstep(.13,.63,residual);
  return coatZone==1.?conf*packedSample.a/255.:conf;
 }
 float opticalSupport(vec3 p, vec2 size, vec2 units, float row, vec3 N){
  vec2 map=p.xy/p.z;
  if(any(lessThan(map,vec2(0.)))||any(greaterThan(map,vec2(1.))))return 0.;
  vec2 at=map*size-.5;
  vec2 shift=fract(at);
  ivec2 cell=ivec2(floor(at));
  vec3 ray=vec3((.5-map)*vec2(size.x,-size.y)/units.y,1.);
  float z=(1.-p.z)*units.x;
  float a=visibleTap(cell,row,-shift,N,ray,z,units);
  float b=visibleTap(cell+ivec2(1,0),row,vec2(1,0)-shift,N,ray,z,units);
  float c=visibleTap(cell+ivec2(0,1),row,vec2(0,1)-shift,N,ray,z,units);
  float d=visibleTap(cell+ivec2(1,1),row,vec2(1,1)-shift,N,ray,z,units);
  return mix(mix(a,b,shift.x),mix(c,d,shift.x),shift.y);
 }
 float supported(vec3 P,vec3 N){
  #ifdef CARP_SPREAD
   vec3 sa=(plateA*vec4(P,1.)).xyz;
   float x=sa.x/sa.z*6000.;
   if(x>=16.)return opticalSupport(sa,plateSizeA,unitsA,plateSizeB.y,basisA*N);
  #endif
  return opticalSupport((plateB*vec4(P,1.)).xyz,plateSizeB,unitsB,0.,basisB*N);
 }
`;

const lightSource=/* glsl */`

#ifdef CARP_FAN
// The studio image includes fill crossing thin tissue. Account for
// the same web attenuation during reflectance recovery as in the live
// renderer. Only the calibrated lamps are used to recover that pigment.
vec3 rayResponse(vec3 N,vec3 D,vec3 T,vec3 tint,vec3 absorb,float shaft,vec3 L,vec3 colour){
 float grazing=abs(dot(N,D));
 float incident=dot(N,L);
 float path=1./max(.29,.53*grazing+.47*abs(incident));
 vec3 through=colour*max(0.,-incident)*exp(-absorb*path);
 vec3 H=D+L;
 H/=max(length(H),1e-6);
 float axial=dot(T,H);
 vec3 film=colour*max(0.,incident)*exp(-62.*axial*axial)*pow(max(0.,dot(N,H)),12.);
 return .077*tint*through+(.018+.012*shaft)*film;
}
vec3 studioWeb(vec3 N,vec3 D,vec3 T,vec4 chart,vec3 tint){
 float shaft=step(3.5,chart.w);
 float reach=clamp((chart.x*4096.-784.)/1216.,0.,1.);
 float distanceThrough=mix(1.53,.47,reach)+.93*shaft;
 vec3 absorb=(vec3(1.09,1.21,1.38)-.93*tint)*distanceThrough;
 vec3 light=rayResponse(N,D,T,tint,absorb,shaft,normalize(vec3(.65,1.,.98)),sweepKey)
  +rayResponse(N,D,T,tint,absorb,shaft,normalize(vec3(-.94,-.76,.92)),sweepFill)
  +rayResponse(N,D,T,tint,absorb,shaft,normalize(vec3(.25,1.,-.38)),sweepRim)
  +rayResponse(N,D,T,tint,absorb,shaft,normalize(vec3(.18,-1.,-.31)),sweepBounce);
 return smoothstep(.06,.42,abs(dot(N,D)))*chart.z*light;
}
#endif

// Approximate the pigments underneath a wet, reflective dielectric.
// Unlit, clipped pixels can't constrain the inverse. Leave the chart there.
void lampPaint(const in vec3 L, const in vec3 power, const in vec3 V,
  const in vec3 N,const in vec3 C,const in PhysicalMaterial film,
  inout vec3 incident,inout vec3 shine,inout vec3 coat){
 float f=max(0.,dot(N,L));
 incident+=power*f;
 if(f>0.)shine+=power*f*BRDF_GGX(L,V,N,film);
 #ifdef USE_CLEARCOAT
  float g=max(0.,dot(C,L));
  if(g>0.)coat+=power*g*BRDF_GGX_Clearcoat(L,V,C,film);
 #endif
}
vec3 pigmentEstimate(const in vec3 colour,const in vec3 V,const in vec3 N,
 const in vec3 C, inout PhysicalMaterial film,float weight){
 vec3 incident=mix(sweepBed,sweepSky,.5+.5*N.y);
 vec3 shine=vec3(0.),coat=vec3(0.);
 lampPaint(normalize(vec3(.65,1.,.98)),sweepKey,V,N,C,film,incident,shine,coat);
 lampPaint(normalize(vec3(-.94,-.76,.92)),sweepFill,V,N,C,film,incident,shine,coat);
 lampPaint(normalize(vec3(.25,1.,-.38)),sweepRim,V,N,C,film,incident,shine,coat);
 lampPaint(normalize(vec3(.18,-1.,-.31)),sweepBounce,V,N,C,film,incident,shine,coat);
  // One exposure cannot identify a saturated specular lobe. A fitted
 // achromatic dielectric must leave a non-negative pigment in every
 // channel. Reduce the fitted gloss smoothly where that bound is active
 // rather than leaving black craters at the next rotation.
 vec3 returnLight=shine;
 #ifdef USE_CLEARCOAT
  returnLight+=film.clearcoat*coat;
 #endif
 vec3 ratio=max(colour,vec3(0.))/max(returnLight,vec3(.00001));
 float room=min(ratio.x,min(ratio.y,ratio.z));
 float fraction=min(1.,.42*room);
 float gloss=mix(1.,fraction*(1.-.18*pow(1.-fraction,2.)),weight);
 film.specularColor*=gloss;
 film.specularF90*=gloss;
 shine*=gloss;
 #ifdef USE_CLEARCOAT
  film.clearcoat*=gloss;
 #endif
 vec3 estimate=colour;
 #ifdef USE_CLEARCOAT
   vec3 f=F_Schlick(film.clearcoatF0,film.clearcoatF90,saturate(dot(C,V)));
   estimate=(estimate-film.clearcoat*coat)/max(vec3(.001),1.-film.clearcoat*f);
 #endif
 return clamp((estimate-shine)*PI/incident,.001,1.);
}
`;

export const readField=/* glsl */`
 #ifdef CARP_PRECISION
  {
   vec3 P=labCoord;
   #ifdef CARP_ARCH
    P=matePoint;
    restAxis=mateShift;
   #endif
   vec3 n=cross(dFdx(P),dFdy(P));
   n/=max(1.e-12,length(n));
   float coverageRest=supported(P,n);
   #ifdef CARP_PAIR
    // Each triangle carries homologous rest positions, independent
    // of camera motion, scaling, peeling, and the current slit.
    #ifdef CARP_ARCH
     vec3 rear=labCoord,otherAxis=shiftCarp;
    #else
     vec3 rear=matePoint,otherAxis=mateShift;
    #endif
    vec3 sc=(plateC*vec4(rear,1.)).xyz;
    vec3 otherNormal=cross(dFdx(rear),dFdy(rear));
    otherNormal/=max(1e-12,length(otherNormal));
    float backRest=opticalSupport(sc,plateSizeC,unitsC,reverseRow,basisC*otherNormal);
    vec2 tc=sc.xy/sc.z*vec2(1.,.5)+vec2(0.,.5);
    vec4 reverseSample=textureGrad(sideField,tc,dFdx(tc),dFdy(tc));
   #else
   // Outside the observed hemisphere, reflect only for the matching
   // paired tissue. The UV chart supplies the occluded ventral seam.
   if(P.z<0.&&coverageRest<.38&&coatZone<1.5&&P.x>-119.){
    P.z=-P.z;
    mirroredPigment=true;
    float turns=smoothstep(-29.,-12.,P.y)*(1.-smoothstep(27.,55.,P.y));
    float shoulder=smoothstep(-119.,-96.,P.x);
    coverageRest=shoulder*turns*supported(P,vec3(0.));
   }
   #endif
   vec3 sb=(plateB*vec4(P,1.)).xyz;
   vec2 st=sb.xy/sb.z;
   #ifdef CARP_PAIR
    st.y*=.5;
   #endif
   vec4 rightSide=textureGrad(sideField,st,dFdx(st),dFdy(st));
   float nearRatio=0.;
   vec4 imageA=vec4(0.);
   #ifdef CARP_SPREAD
    vec3 sa=(plateA*vec4(P,1.)).xyz;
    vec2 uvClose=sa.xy/sa.z*vec2(6000.,3000.);
    vec2 sx=dFdx(uvClose),sy=dFdy(uvClose),ds=vec2(4096.,3584.);
    vec2 localUV=uvClose-vec2(1024.,224.);
    if(uvClose.x<1056.){
     localUV=uvClose.yx+vec2(-224.,2496.);
     sx=sx.yx;sy=sy.yx;
    }
    imageA=textureGrad(detailField,localUV/ds,sx/ds,sy/ds);
    float valid=step(0.,uvClose.x)*step(224.,uvClose.y)*step(uvClose.x,5119.)*step(uvClose.y,2687.);
    imageA.a*=valid;
    nearRatio=smoothstep(1.,16.,uvClose.x);
   #endif
   float weight=smoothstep(.018,.47,activeChart);
   if(coatZone==1.)weight*=1.-smoothstep(122.,127.,P.x);
   if(coatZone>=2.&&coatZone<=6.)weight=1.;
   float a=imageA.a*nearRatio,b=rightSide.a*(1.-nearRatio);
   vec3 tone=(imageA.rgb*a+rightSide.rgb*b)/max(.001,a+b);
   float tintWeight=(a+b)*weight*smoothstep(.01,.65,coverageRest);
   surveyShare=nearRatio;
   #ifdef CARP_PAIR
    vec3 liveAxis=normal*normalMatrix;
    float toward=dot(normalize(liveAxis+restAxis),normalize(mix(pointB,pointA,nearRatio)-P));
    float back=dot(normalize(liveAxis+otherAxis),normalize(pointC-rear));
    float rearWeight=coatZone==1.?smoothstep(.018,.47,activeChart):weight;
    float matchOther=reverseSample.a*rearWeight*smoothstep(.01,.65,backRest);
    // Pick the better constrained observation. A sample outside
    // its rest-space depth layer contributes no external pigment.
    if(back*matchOther>max(.0,toward*tintWeight)){
     backPlate=true;
     P=rear;restAxis=otherAxis;
     tone=reverseSample.rgb;
     tintWeight=matchOther;
    }
   #endif
   platePoint=P;
   surveyPrinted=vec4(tone,tintWeight);
   {
    vec3 A=normalize(normal*normalMatrix+restAxis);
    bool mirrorSheet=mirroredPigment;
    if(mirrorSheet&&labCoord.z<0.){A.z=-A.z;}
    mat3 Q=mat3(mix(basisB[0],basisA[0],surveyShare),mix(basisB[1],basisA[1],surveyShare),mix(basisB[2],basisA[2],surveyShare));
    vec3 D=normalize(Q*(mix(pointB,pointA,surveyShare)-P));
    vec3 N=normalize(Q*A);
    #ifdef CARP_PAIR
     if(backPlate){
      D=normalize(basisC*(pointC-P));
      N=normalize(basisC*A);
      A.z=-A.z;
     }
    #endif
    float incidence=dot(N,D);
    surveyPrinted.a*=smoothstep(.01,.18,incidence);
    float mainSkin=1.-step(1.5,coatZone);
    float nearAxis=abs(labCoord.z);
    float rise=smoothstep(.04,.35,A.z);
    surveyPrinted.a*=mirroredPigment?mix(1.,rise,mainSkin*(1.-smoothstep(6.,14.,nearAxis))):1.;
    // Close to the underside, the projecting rays graze the flank.
    // Continue the belt pigment around the roll instead of stretching
    // an occluding fin or its cast shadow into a second silhouette.
    float underJaw=(1.-smoothstep(-26.,-12.,P.y))*(1.-smoothstep(-145.,-104.,P.x));
    float ventral=(1.-smoothstep(-32.,-23.,P.y))*smoothstep(-146.,-121.,P.x)*(1.-smoothstep(-53.,-39.,P.x));
    float flank=abs(A.z);
    float underside=mix(1.,smoothstep(.04,.68,min(incidence,flank)),ventral);
    float cheek=mix(1.,smoothstep(.02,.45,A.z),underJaw);
    float crown=mix(1.,smoothstep(.035,.37,incidence),smoothstep(12.,32.,P.y));
    surveyPrinted.a*=mix(1.,underside*cheek*crown,mainSkin);
   }
   observed=mix(observed,tone,0.53*surveyPrinted.a);
  }
 #endif
`;

export const finishField=/* glsl */`

 #ifdef CARP_PRECISION
  {
   vec3 A=normalize(normal*normalMatrix);
   #ifdef USE_CLEARCOAT
    vec3 B=normalize(clearcoatNormal*normalMatrix);
   #else
    vec3 B=A;
   #endif
   A=normalize(A+restAxis);B=normalize(B+restAxis);
   bool mirrorSheet=mirroredPigment;
   if(mirrorSheet&&labCoord.z<0.){A.z=-A.z;B.z=-B.z;}
   vec3 P=platePoint;
   mat3 Q=mat3(mix(basisB[0],basisA[0],surveyShare),mix(basisB[1],basisA[1],surveyShare),mix(basisB[2],basisA[2],surveyShare));
   vec3 lampPoint=mix(pointB,pointA,surveyShare);
   #ifdef CARP_PAIR
    if(backPlate){Q=basisC;lampPoint=pointC;}
   #endif
   vec3 D=normalize(Q*(lampPoint-P));
   vec3 N=normalize(Q*A);
   vec3 C=normalize(Q*B);
   vec3 lightSample=surveyPrinted.rgb;
   #ifdef CARP_FAN
    vec3 U=-vViewPosition;
    vec3 t=dFdx(U)*dFdy(registeredCarp.y)-dFdy(U)*dFdx(registeredCarp.y);
    t=t*normalMatrix;
    if(mirrorSheet&&labCoord.z<0.)t.z=-t.z;
    t=Q*t;
    t/=max(1e-12,length(t));
    lightSample-=studioWeb(N,D,t,registeredCarp,sqrt(max(diffuseColor.rgb,vec3(0.))));
   #endif
   vec3 recover=pigmentEstimate(lightSample,D,N,C,material,surveyPrinted.a);
   material.diffuseColor=mix(material.diffuseColor,recover,surveyPrinted.a);
  }
 #endif
`;
