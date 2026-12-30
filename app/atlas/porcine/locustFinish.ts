import * as T from "three";
import type {Part} from "../catalog";
import {prepareWildSurface,wildProfile} from "../wildSurface";
import {mottle} from "./eyeFinish";

// Only the assembled side-view illustration. The spread-wing pose, cutaway,
// internal tissues and new section faces have their own source materials.
type Kind="plate"|"leg"|"wing"|"eye";
const kinds=new Map<string,Kind>();
for(const id of ["capsule","prothorax","mesothorax","metathorax","abdomen"])
 kinds.set("locust-"+id,"plate");
for(const id of ["forelegs","midlegs","coxa","trochanter","femur","tibia","spines","tarsus","antennae"])
 kinds.set("locust-"+id,"leg");
kinds.set("locust-folded","wing");
kinds.set("locust-eyes","eye");

const {smoothstep:smooth,clamp}=T.MathUtils;
const coated=new WeakSet<T.Material>();
const dyed=new WeakSet<T.BufferAttribute|T.InterleavedBufferAttribute>();

// Recover the two actual ellipsoids in work/atlas/locustHead.mjs. Do not
// project a facet pattern onto an unrelated or revised mesh by id alone.
function compoundFrame(g:T.BufferGeometry){
 const p=g.attributes.position,frame=new T.Int16BufferAttribute(new Int16Array(4*p.count),4,true);
 const c=Math.cos(-.27),s=Math.sin(-.27);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i)+131.8,y=p.getY(i)-31.4;
  const u=(x*c+y*s)/9.7,v=(y*c-x*s)/13.7,w=(Math.abs(p.getZ(i))-16.5)/5.85;
  if(!(Math.abs(u*u+v*v+w*w-1)<.002))return;
  frame.setXYZW(i,clamp(u,-1,1),clamp(v,-1,1),clamp(w,-1,1),1);
 }
 g.setAttribute("atlasWild",frame);
}

// Dye the original AO, never overwrite it. Keeping the material pigment
// unchanged also preserves the colour source used by nativeFaces(). The
// software renderer and subsequent cuts read these very same attributes.
function pigment(g:T.BufferGeometry,id:string,kind:Kind){
 const {position:p,normal:n,color:src,atlasWild:f}=g.attributes;
 if(dyed.has(src))return;
 const size=src.itemSize,packed=src.normalized&&src.array instanceof Uint8Array;
 const color=new T.BufferAttribute(packed?new Uint8Array(p.count*size):new Float32Array(p.count*size),size,packed);
 const leg=kind==="leg",belly=id==="locust-abdomen",head=id==="locust-capsule";
 const amber=id==="locust-tibia"||id==="locust-spines"||id==="locust-tarsus"||id==="locust-antennae"||id==="locust-trochanter";
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const u=f.getX(i),v=f.getY(i),w=f.getZ(i),outer=f.getW(i);
  const broad=mottle(.066*x+.13,.077*y-.61,.091*z+.84);
  const wash=leg?mottle(u*11+.01*x,v*48+.025*y,w*48+.031*z):
   mottle(.164*x+.15*broad,.202*y+.21,.162*z+.14*broad);
  const grit=mottle(.37*x+.17*wash,.351*y+.1*broad,.404*z-.71);
  const bruise=smooth(.7*broad+.53*wash+.21*grit,.036,.59);
  const speck=smooth(.76*grit+.48*wash,.24,.68);
  const shade=1-smooth(src.getY(i),.2,.73);
  let r=1,h=1,b=1;
  if(kind==="plate"){
   // Sidewise normals tilt around the bevel of each real segment. Vary
   // those bevels, rather than painting evenly spaced stripes on the body.
   const turn=Math.abs(n.getX(i)-.125*n.getY(i));
   const roll=head?0:smooth(turn,.25,.85);
   const top=smooth(y+.133*x+(head?-4:-6)+2.7*wash,-15,16);
   const edge=.18*roll+.127*shade;
   const light=.93+.124*wash+.107*grit-.32*bruise-.19*speck-edge;
   r=light*(1.01-.20*top+.061*wash);
   h=light*(.91+.046*top-.132*bruise-.082*shade-(belly?.066:0));
   b=light*(.84+.23*top+.091*grit-.086*shade);
   const skin=clamp(outer,0,1);
   r=1+skin*(r-1);h=1+skin*(h-1);b=1+skin*(b-1);
  }else if(leg){
   // u is arc length; v and w close around each bent segment. The
   // archived dark articular folds, tiny claws and spine tips stay dark.
   const stripe=mottle(u*6+.021*y,v*68+.014*z,w*59+.011*x);
   const shadow=.249*shade+.21*bruise+.14*speck;
   const light=.884+.142*wash+.111*stripe+.067*grit-shadow;
   r=light*((amber?1.02:.95)+.078*broad);
   h=light*((amber?.79:.92)-.14*shade-.097*bruise+.059*stripe);
   b=light*((amber?.74:.88)+.127*broad-.15*shade);
  }else if(kind==="wing"){
   // The folded wing has both sheet vertices and separate vein tubes.
   const vein=outer<0;
   const silk=vein?wash:mottle(7*u,11*v,.31*broad+.23);
   const light=.876+.14*silk+.097*grit-.17*bruise-.119*speck-(vein?.16:0);
   r=light*(.97+.093*broad);h=light*(.88-.094*shade);b=light*(.77-.081*broad);
  }else{
   const rim=1-smooth(w,.02,.67);
   const depth=.85-.194*rim-.132*shade+.109*wash+.065*grit;
   r=depth;h=depth*(.79+.105*broad-.16*rim);b=depth*(.65+.088*wash);
  }
  color.setXYZ(i,clamp(src.getX(i)*r,0,1),clamp(src.getY(i)*h,0,1),clamp(src.getZ(i)*b,0,1));
  if(size===4)color.setW(i,src.getW(i));
 }
 dyed.add(color);g.setAttribute("color",color);
}

// Native 3D pigment and two filtered slopes. The direction of the low
// frequencies follows the segment or the folded membrane. Fine bumps use
// the unrotated specimen coordinates so their gradients can be transformed
// by the model's normal matrix even at a grazing angle.
const chitin=/* glsl */`
 {
  float limb=locustFinish.x;
  float wing=locustFinish.y;
  float tube=wing*(1.-step(-.5,vLocust.w));
  float exterior=mix(clamp(vLocust.w,0.,1.),1.,wing);
  vec3 q=vLocust.xyz*256.;
  vec3 washAt=mix(q*vec3(.032,.051,.043),q*vec3(.017,.094,.087)+.003*labCoord,limb);
  vec3 membrane=vec3(vLocust.x*3.28,vLocust.y*3.06,.41+.13*vLocust.z);
  washAt=mix(washAt,mix(membrane,labCoord*.042,tube),wing);
  vec4 wash=texture(benchData,washAt+vec3(.17,.72,.28));
  vec3 spotAt=.109*labCoord+.059*(wash.bgr-.5);
  vec4 spot=texture(benchData,spotAt);
  vec3 dustAt=.349*labCoord+.047*(spot.rbg-.5);
  vec4 dust=texture(benchData,dustAt);
  float patchTone=.69*wash.b+.31*wash.r+.29*(spot.b-.5);
  float stain=smoothstep(.541,.678+.32*fwidth(patchTone),patchTone);
  float small=.73*spot.r+.27*dust.b+.136*(wash.r-.5);
  float fleck=smoothstep(.565,.676+.41*fwidth(small),small);
  float pit=smoothstep(.612,.731+.41*fwidth(dust.r),dust.r+.15*(spot.r-.5));
  float wax=smoothstep(.508,.7+.48*fwidth(dust.b),dust.b+.11*(spot.b-.5));
  float pigment=.22*stain+.236*fleck+.19*pit;
  float bright=.31*(spot.b-.5)+.211*(dust.b-.5)+.093*(dust.a-.5)+.124*wax;
  vec3 tone=vec3(1.028+bright)-vec3(.91,1.18,1.1)*pigment;
  tone+=vec3(.126,-.035,-.066)*(wash.r-.48);
  diffuseColor.rgb*=mix(vec3(1.),clamp(tone,vec3(.29),vec3(1.38)),exterior);
  vec4 nap=texture(benchSlope,spotAt);
  vec4 grainSlope=texture(benchSlope,dustAt);
  vec3 tilt=.57*(nap.xyz-.5)+(.56+.34*pit)*(grainSlope.xyz-.5);
  tilt=normalMatrix*tilt/max(.0001,length(normalMatrix[0]));
  vec3 bump=(tilt-normal*dot(tilt,normal))*(1.-.43*wing);
  normal=normalize(normal+exterior*(bump-.49*tangentGrain));
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(nonPerturbedNormal+.67*exterior*bump);
  #endif
  float film=locustFinish.z+.118*(dust.b-.5)+.091*(wash.r-.5)+.095*pit
    -.061*wax-.036*stain+.071*grainSlope.a+.054*nap.a-.052*tube;
  roughnessFactor=mix(roughnessFactor,clamp(film,.24,.574),exterior);
 }
`;

// A fine optical treatment over the existing amber bands. The smooth
// equal-area frame follows each convex eye and fades before the rear
// projection pole. Apparent cell spacing is illustrative, not a count.
const facets=/* glsl */`
 {
  vec3 q=normalize(vLocust.xyz);
  vec2 arc=q.xy*vec2(9.7,13.7)*inversesqrt(max(.26,.5+.5*q.z));
  vec4 wash=texture(benchData,labCoord*.158);
  vec2 uv=arc*1.84+.068*(wash.br-.5);
  vec2 period=vec2(1.,1.7320508);
  vec2 odd=mod(uv,period)-period*.5;
  vec2 even=mod(uv+period*.5,period)-period*.5;
  vec2 cell=dot(odd,odd)<dot(even,even)?odd:even;
  float px=max(length(dFdx(uv)),length(dFdy(uv)));
  float visibleCells=smoothstep(-.21,.36,q.z)*(1.-smoothstep(.116,.57,px));
  float r=2.*max(abs(cell.x),dot(abs(cell),vec2(.5,.8660254)));
  float edge=smoothstep(.74,.972+px*.4,r);
  float crest=1.-smoothstep(.06,.69,r);
  float flare=.24*(wash.r-.5)+.19*(wash.b-.5);
  diffuseColor.rgb*=vec3(1.,.956,.93)*(1.+flare+visibleCells*(.083*crest-.228*edge));
  vec3 tilt=normalMatrix*vec3(.964*cell.x+.267*cell.y,-.267*cell.x+.964*cell.y,0.);
  tilt/=max(.0001,length(normalMatrix[0]));
  vec3 bump=visibleCells*.42*(tilt-normal*dot(tilt,normal));
  normal=normalize(normal-.64*tangentGrain+bump);
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(nonPerturbedNormal+.86*bump);
  #endif
  roughnessFactor=clamp(.233+.091*(wash.r-.5)+visibleCells*(.068*edge-.032*crest),.178,.38);
 }
`;

const optical:Record<Kind,[number,number,number]>={
 plate:[.369,.156,.298],leg:[.387,.143,.286],wing:[.438,.09,.337],eye:[.236,.321,.174]
};

/** Called once on the intact, privately decoded free-bench assembly after
 * BenchFinish.convert. Never call on a generated section or on atlas UI. */
export function locustFinish(part:Part,g:T.BufferGeometry,material:T.Material):void{
 const kind=kinds.get(part.id);
 if(!kind||part.source!=="illustration"||part.species!=="locust"||coated.has(material)||
    material.userData.cutSurface||material.userData.animalCoat!==undefined||material.userData.visceral)return;
 const skin=material as T.MeshPhysicalMaterial;
 const {position:p,color:c,normal:n}=g.attributes;
 if(!skin.isMeshPhysicalMaterial||!g.index||!p?.count||p.itemSize!==3||n?.count!==p.count||
    !c||c.count!==p.count||(c.itemSize!==3&&c.itemSize!==4))return;
 if(!g.hasAttribute("atlasWild")){
  if(kind==="eye")compoundFrame(g);
  else prepareWildSurface(g,wildProfile(part));
 }
 const frame=g.getAttribute("atlasWild");
 if(!frame||frame.count!==p.count||frame.itemSize!==4)return;
 pigment(g,part.id,kind);
 coated.add(skin);
 const [roughness,coat,spread]=optical[kind];
 skin.vertexColors=true;skin.roughness=roughness;
 skin.clearcoat=coat;skin.clearcoatRoughness=spread;
 skin.specularIntensity=kind==="eye"?.62:.477;
 const response=new T.Vector3(Number(kind==="leg"),Number(kind==="wing"),roughness);
 const previous=skin.onBeforeCompile,key=skin.customProgramCacheKey(),eye=kind==="eye";
 skin.customProgramCacheKey=()=>key+(eye?":locust-facets-1":":locust-shell-1");
 skin.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  if(!s.uniforms.benchData||!s.uniforms.benchSlope)return;
  s.uniforms.locustFinish={value:response};
  const vertex="#include <begin_vertex>",finish="#include <clearcoat_normal_fragment_begin>";
  s.vertexShader="attribute vec4 atlasWild; varying vec4 vLocust;\n"+
   s.vertexShader.replace(vertex,vertex+"\nvLocust=atlasWild;\n");
  s.fragmentShader="varying vec4 vLocust; uniform vec3 locustFinish;\n"+
   s.fragmentShader.replace(finish,(eye?facets:chitin)+"\n"+finish);
 };
}
