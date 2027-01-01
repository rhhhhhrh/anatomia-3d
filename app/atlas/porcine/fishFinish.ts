import * as T from "three";
import type {Part} from "../catalog";
import {mottle} from "./eyeFinish";
import {plateTone} from "./animalFinish";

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

function surface(kind:Exclude<Role,"eye">,g:T.BufferGeometry,intervals:number){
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
   const s=f.getX(i),t=f.getY(i),seed=plateTone(part);
   const leading=1-smooth(s,-.82,.33);
   const edge=smooth(hypot(s+.14,t),.72,1.03)*(1-leading);
   const cool=.68*seed+.497*fleck-.25*wash;
   red=.969+.129*gold-.076*back-.107*edge-.114*cool;
   green=.987+.041*back+.058*gold+.022*edge+.07*cool;
   blue=1.092-.193*gold+.151*back+.09*edge+.329*cool;
   glow=.994+.162*wash+.142*fleck+.113*seed-.092*leading+.059*edge;
  }else if(kind==="fin"){
   const sheet=part>0,u=f.getX(i),t=f.getY(i);
   const reach=smooth(t,.04,.97),end=smooth(t,.72,1);
   const reed=sheet?cos(2*PI*u):0,ray=Math.round(u);
   const cloud=mottle(.071*x,.076*y,.087*z+.23);
   const root=mottle(.247*u,.316*t,.03*z+.19);
   // The model's two terminal branches diverge linearly from each
   // interior ray. Neither edge ray has these fine supports.
   const opening=clamp((t-.57)/.43,0,1);
   const branch=sheet&&ray>0&&ray<intervals?
     opening*(1-smooth(abs(abs(u-ray)-.27*opening),.018,.178)):0;
   const fork=part< -1.5?1:0;
   // Thin warm webs read lighter between the actual tapering, split
   // supports. Keep them depth-writing, including the reverse surfaces.
   red=.708+.121*reach+.119*cloud+.046*root;
   green=.737+.326*reach+.142*cloud+.119*root+.092*end;
   blue=1.014+.714*reach+.229*cloud+.19*end+.191*root;
   glow=(sheet?.906-.081*reed+.133*end-.143*branch:.667+.143*reach+.104*fork)
    +.148*wash+.119*fleck+.101*cloud;
  }else{
   // A continuous but less ink-dark line, still independently selectable.
   red=6.21;green=2.37;blue=1.067;glow=1.394+.388*wash+.269*fleck;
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
  float seed=sin(17.4*vAnimal.w+6.1*fine.b)*.5;
  float mask=step(.5,vAnimal.w)*(1.-smoothstep(.17,.57,fwidth(path)));
  float tail=smoothstep(-.27,.72,vAnimal.x);
  float rim=1.-smoothstep(.009,.218+fwidth(path),abs(path-.91));
  float phase=path*52.+4.*seed+1.62*(fine.r-.5);
  float stria=sin(phase)*(1.-smoothstep(.84,3.,fwidth(phase)));
  float bend=mask*(.26+.74*tail)*(.086*rim+.051*stria+.066*seed);
  ${fold}
  roughnessFactor=clamp(roughnessFactor+mask*(.061*(1.-tail)-.039*rim+.029*stria),.204,.56);
 }
`;
const fin=/* glsl */`
 {
  float sheet=step(.5,vAnimal.w),t=vAnimal.y;
  float path=vAnimal.x+.041*(fine.b-.5)*t;
  float pixel=fwidth(path),filtered=sheet*(1.-smoothstep(.16,.58,pixel));
  float station=floor(vAnimal.x+.5);
  float opening=clamp((t-.57)/.43,0.,1.);
  float span=step(.5,station)*(1.-step(fishIntervals-.5,station));
  float gap=abs(vAnimal.x-station)-.27*opening;
  float split=filtered*span*opening*(1.-smoothstep(.017,.099+.48*pixel,abs(gap)));
  float bend=filtered*(.098+.16*(fine.r-.5))*sin(6.283185*path)
    +.136*split*sign(vAnimal.x-station)*clamp(gap*15.,-1.,1.);
  ${fold}
  float through=.5-.5*cos(6.283185*path);
  float face=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
  float light=filtered*through*smoothstep(.1,.94,t)*(.49+.63*face);
  float branch=1.-step(-1.5,vAnimal.w);
  diffuseColor.rgb*=1.+vec3(.134,.216,.273)*light-.145*split
    +vec3(.083,.127,.152)*branch+sheet*(1.-face)*vec3(.084,.019,-.026);
  float fork=abs(vAnimal.x-station);
  float edge=smoothstep(.685,.996,t);
  vec4 cloud=texture(benchData,labCoord*vec3(.067,.11,.133)+.048*(fine.bgr-.5));
  float wisp=sin(18.85*path+1.1*(cloud.r-.5))*(1.-smoothstep(.045,.162,pixel));
  float along=t*35.+2.55*cloud.b+.21*path;
  float joints=(1.-smoothstep(.021,.19+fwidth(along),abs(fract(along)-.5)))
    *(1.-smoothstep(.24,.81,fwidth(along)));
  float ink=(1.-smoothstep(.02,.122+pixel,fork))*sheet*filtered;
  float fibre=1.+.147*(cloud.b-.5)+.161*(cloud.r-.5)-.23*ink-.07*split-.076*joints*(1.-sheet+ink);
  float veil=through*filtered*smoothstep(.04,.617,t)*(.48+.45*edge);
  diffuseColor.rgb*=fibre*(1.+.071*wisp*veil);
  diffuseColor.rgb+=vec3(.1,.087,.064)*veil*(.37+.61*cloud.r);
  diffuseColor.rgb*=mix(vec3(1.),vec3(1.048,.76,.618),edge*(.37+.56*cloud.b));
  roughnessFactor=clamp(roughnessFactor-.121*sheet+.012*(1.-sheet)-.063*light+.036*split,.207,.513);
  vec4 filmFin=texture(benchData,labCoord*vec3(.034,.021,.043)+.059*(cloud.gbr-.5));
  vec4 noiseFin=texture(benchData,vec3(path*.14,t*.29,.048*labCoord.z)+.032*(fine.brg-.5));
  // The proximal collar is continuous skin, with the darker shafts
  // emerging gradually from under it. Fine crossbars break up the
  // inter-ray web only where they occupy more than a pixel.
  float core=1.-smoothstep(.007,.342,t);
  float honey=smoothstep(.379,.696,.58*cloud.b+.28*filmFin.b+.14*noiseFin.r);
  float edgeWet=smoothstep(.01,.88,t);
  float splitTone=1.+.36*(noiseFin.b-.5)+.42*(filmFin.g-.5)-.268*sheet*joints*ink;
  diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(.972,.824,.711),vec3(.723,.805,.892),honey)*splitTone,
    vec3(.257,.153,.079)*(.67+.34*filmFin.r+.41*(noiseFin.b-.5)),core*.437);
  diffuseColor.rgb+=vec3(.112,.093,.054)*edgeWet*(.324+.676*honey)*sheet*through;
  roughnessFactor=clamp(roughnessFactor-.053+.072*(filmFin.r-.5),.207,.534);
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
  float ring=1.-smoothstep(.0,.27+.37*fwidth(radius),abs(radius-5.4));
  vec4 streak=texture(benchData,vec3(polar*1.78,.03*radius+.47*fibre.r));
  float spoke=iris*(.794*(fibre.r-.5)+.34*(fibre.b-.5)+.45*(streak.b-.5)-.201*ring);
  diffuseColor.rgb+=iris*vec3(.081,.066,.047)*smoothstep(.46,.716,streak.b);
  diffuseColor.rgb*=vec3(1.+spoke,1.+.85*spoke,1.+.61*spoke);
  float outerR=length((p-vec2(.7,-.08))*vec2(.98,1.));
  float border=smoothstep(6.03,7.29,outerR+.31*(streak.g-.5));
  float angleWave=polar.y*polar.x*99.+2.13*fibre.r+streak.b;
  vec4 grainIris=texture(benchData,vec3(1.53*polar+.066*(fibre.gb-.5),.139*radius));
  float dotIris=smoothstep(.546,.672,grainIris.b+.28*(streak.b-.5));
  float fineRay=sin(angleWave)*(1.-smoothstep(.52,3.22,fwidth(angleWave)));
  float upper=smoothstep(-3.1,4.63,p.y+2.62*(fibre.g-.5));
  float shade=1.-.77*border-.264*upper-.345*dotIris+.086*fineRay;
  diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.92,.938,.765),vec3(.66,.663,.571),upper)*max(.09,shade),iris);
  diffuseColor.rgb+=pupil*vec3(.001,.003,.0049)*(.2+upper);
  normal=normalize(mix(normal,nonPerturbedNormal,.81*iris+.954*pupil));
  roughnessFactor=mix(.354,.231+spoke*.21,iris)-.208*pupil;
  #ifdef USE_CLEARCOAT
   // A single, low-amplitude optical film follows the two existing
   // front faces. Real light sources supply every reflection.
   vec3 dome=normalize(normalMatrix*vec3(p*.133+vec2(-.298,.266),sign(labCoord.z)));
   float exposed=smoothstep(.4,.92,dot(dome,nonPerturbedNormal));
   clearcoatNormal=normalize(mix(clearcoatNormal,dome,(iris+pupil)*exposed*.63));
  #endif
 }
`;

function film(kind:Role,m:T.MeshPhysicalMaterial,intervals:number){
 if(layered.has(m))return;
 layered.add(m);
 if(kind==="line"){m.roughness=.391;return}
 const opticZone=kind==="eye";
 m.clearcoat=opticZone?.496:kind==="scale"?.409:.267;
 m.clearcoatRoughness=opticZone?.123:kind==="scale"?.18:.211;
 if(opticZone)m.roughness=.224;
 const previous=m.onBeforeCompile,cache=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>cache+":carp-film-4-"+kind;
 m.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  if(!shader.uniforms.benchData||(!opticZone&&!shader.fragmentShader.includes("varying vec4 vAnimal;")))return;
  if(kind==="fin"){
   shader.uniforms.fishIntervals={value:intervals};
   shader.fragmentShader="uniform float fishIntervals;\n"+shader.fragmentShader;
  }else if(opticZone){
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
 let intervals=0;
 if(kind==="fin")for(let i=0;i<f.count;i++)if(f.getW(i)>0)intervals=Math.max(intervals,f.getX(i));
 const colors=kind==="eye"?eye(g,m):surface(kind,g,intervals);
 done.add(colors);g.setAttribute("color",colors);
 film(kind,m,intervals);
}
