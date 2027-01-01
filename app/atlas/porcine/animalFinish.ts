import {frogWebFilm} from "./frogFilm";
import {birdLegFinish,birdLegShader} from "./birdLegFinish";
import * as T from "three";
import type {Part} from "../catalog";
import {prepareWildSurface,wildProfile} from "../wildSurface";
import {grainSize,surfaceVolume} from "../volume";

// This is an explicit list of illustrated exteriors. In particular, the
// separate bird-frame and the fresh caps created by a cut are not plumage.
type Finish="skin"|"web"|"scale"|"fin"|"feather"|"collar";
const finishes=new Map<string,Finish>();
function include(kind:Finish,ids:string){
 for(const id of ids.split(" "))finishes.set(id,kind);
}
include("skin","frog-skin frog-wall frog-forelimbs frog-hindlimbs frog-hands frog-feet");
include("web","frog-web");
include("scale","fish-body fish-wall fish-operculum");
include("fin","fish-dorsal fish-anal fish-pectoral fish-pelvic fish-tail");
include("feather","bird-body bird-wing bird-tail bird-primaries bird-secondaries bird-coverts bird-alula");
include("collar","bird-neck bird-bib");

// Base roughness, clear coat and its roughness. Feather direction and
// overlap carry the light on the bird, without a wet film over the plumage.
const response:Record<Finish,[number,number,number]>={
 skin:[.327,.208,.248],web:[.352,.157,.292],scale:[.32,.223,.25],
 fin:[.414,.11,.324],feather:[.651,.018,.56],collar:[.497,.052,.41]
};

const {smoothstep:smooth,lerp:mix}=T.MathUtils;
const saturate=(v:number)=>Math.min(1,Math.max(0,v));
// Resolve sRGB into linear light once, outside the vertex loop.
const olive=new T.Color(0x3d5937),ochre=new T.Color(0x959049);
const abdomen=new T.Color(0xb7b298),leg=new T.Color(0xaba77e);
const flush=new T.Color(0xb8735a),flank=new T.Color(0x645830),freckle=new T.Color(0x2f3021);
const webRoot=new T.Color(0x6c5d42),webMargin=new T.Color(0xb4996a);
const silver=new T.Color(0xb8af98),backTint=new T.Color(0x4a6359),bronze=new T.Color(0xa57943);
const finTint=new T.Color(0x83573f);
const throat=new T.Color(0x295456),collar=new T.Color(0x643f5a),slate=new T.Color(0x344456);
const ash=new T.Color(0x74808b),taupe=new T.Color(0x5f5750);

// The native plate labels are constant on each cap but adjacent labels
// advance by only .01316. Using them as brightness produces broad, regular
// stripes. Mix the label once, independent of vertex order and camera.
export function plateTone(label:number){
 const x=label*1.1132+.1243,h=x-Math.floor(x),a=h*(h+13.24),b=2*a*a;
 return b-Math.floor(b)-.5;
}
// Periodic trilinear samples of the bench's existing field. Baking the
// broad pigment into the original vertices keeps it on the same fragment
// in both renderers, even after a second split or a window extraction.
function sample(v:Uint8Array,x:number,y:number,z:number,ch:number){
 const n=grainSize;
 x*=n;y*=n;z*=n;
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
 const a=x-i,b=y-j,c=z-k;
 const i0=i&(n-1),j0=j&(n-1),k0=k&(n-1);
 const u=i0===n-1?4*(1-n):4,t=j0===n-1?4*n*(1-n):4*n;
 const s=k0===n-1?4*n*n*(1-n):4*n*n;
 const lo=ch+4*(i0+n*(j0+n*k0)),hi=lo+s;
 const near=mix(mix(v[lo],v[lo+u],a),mix(v[lo+t],v[lo+t+u],a),b);
 const far=mix(mix(v[hi],v[hi+u],a),mix(v[hi+t],v[hi+t+u],a),b);
 return mix(near,far,c)/255;
}

// Both illustrated lofts bend back at their rims. Keep the pale outside
// through the crest; colour the return only once it faces the interior.
function outerSkin(id:string,w:number){
 return id==="frog-wall"?smooth(w,.006,.146):smooth(w,.32,.738);
}

const painted=new WeakSet<T.BufferAttribute|T.InterleavedBufferAttribute>();
export function animalFinish(id:string,geometry:T.BufferGeometry,material:T.MeshStandardMaterial):void{
 if(id==="bird-leg"||id==="bird-shank"||id==="bird-toes"){
   birdLegFinish(id,geometry,material);
   return;
 }
 const finish=finishes.get(id),pos=geometry.getAttribute("position");
 if(!finish||!pos||pos.itemSize!==3||!pos.count)return;
 const source=geometry.getAttribute("color");
 if(source&&(source.count!==pos.count||source.itemSize<3))return;
 // The atlas decoder needs only the part identity. It recovers the vane,
 // plate, folded trunk and limb frames before any triangle can be split.
 const role=wildProfile({id,source:"illustration",species:id.split("-")[0]} as Part);
 prepareWildSurface(geometry,role);
 const frame=geometry.getAttribute("atlasWild");
 if(!frame)return;
 const [roughness,coat,spread]=response[finish];
 material.roughness=roughness;
 material.userData.animalCoat=coat;
 material.userData.animalCoatRoughness=spread;
 const original=material.color.clone();
 material.color.set(0xffffff);
 material.vertexColors=true;
 if(source&&painted.has(source))return;
 const channels=source?.itemSize===4?4:3;
 const bytes=source?.normalized&&source.array instanceof Uint8Array;
 const count=pos.count*channels;
 const color=new T.BufferAttribute(bytes?new Uint8Array(count):new Float32Array(count),channels,!!bytes);
 const field=surfaceVolume(),normal=geometry.getAttribute("normal");
 const tint=new T.Color(),other=new T.Color();
 const limb=finish==="skin"&&id!=="frog-skin"&&id!=="frog-wall";
 const frog=finish==="skin"||finish==="web",fish=finish==="scale";
 const distal=id==="frog-hands"||id==="frog-feet",bib=id==="bird-bib";
 let shaft=0;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const u=frame.getX(i),v=frame.getY(i),w=frame.getZ(i),part=frame.getW(i);
  const patch=sample(field,.0151*x+.37,.011*y+.23,.019*z+.62,2)-.5;
  const fleck=sample(field,.049*x-.11,.044*y,.047*z+.17,0)-.5;
  let light=1;
  tint.copy(original);
  if(frog){
   // The removable wall and the surrounding skin share one rest-space
   // pigment field. Avoid a flat patch or an artificial rim around the lid.
   const side=Math.abs(x);
   const speck=sample(field,x*.068+patch*.08,y*.055,z*.062+.41,2)-.5;
   const ochreWash=sample(field,x*.0074+.32,y*.0068+.08,z*.0139,0)-.5;
   const front=limb?w:Math.min(w,z*.098+.1);
   const belly=smooth(front+.57*patch+.26*fleck,limb?-.24:-.32,limb?1.04:.64);
   const spot=smooth(.54*patch+.36*fleck+.21*speck,.025,.173);
   const dark=smooth(speck+.36*fleck,.053,.218);
   const flankShade=limb?1-smooth(front,.22,.99):smooth(side+patch*8,12,33);
   const strength=(1-.68*belly)*(limb?1.14:1);
   const throat=limb?0:smooth(y,20,46);
   const flex=limb?1-smooth(side+6*fleck,29,57):0;
   // The transverse wash bends with the model ring centreline rather
   // than following a world axis or repeating stripes on both sides.
   const ripple=limb?sample(field,.046*u*256,.018*v*256,.16+patch*.135+(x>0?.43:0),2)-.5:0;
   const arc=smooth(.85*ripple+.51*fleck+.28*speck,.043,.21);
   const warmth=saturate(.34+1.38*ochreWash+.55*fleck+.28*ripple);
   other.copy(olive).lerp(ochre,saturate(.38+1.42*patch+.37*fleck));
   // Keep a cooler pale underside with a broken, darker margin. A
   // longitudinal wash along a limb turns with its native centreline.
   const margin=limb?1-smooth(w+.52*fleck,.07,.94):flankShade;
   const mask=limb?smooth(.87*ripple+.56*patch+.36*speck+.28*fleck,.036,.168):spot;
   other.lerp(limb?leg:abdomen,belly*(1-.22*margin*mask));
   other.lerp(flank,belly*(.142+.138*spot+.122*dark)*flankShade);
   other.lerp(flush,belly*warmth*(.258+throat*.263+flex*.42+(distal?.354:0)));
   other.lerp(freckle,saturate((.187*dark+.326*mask+.225*arc)*(.29+.51*strength+.38*margin)));
   if(finish==="web"){
    other.copy(webRoot).lerp(webMargin,saturate(.23+u*.48+patch*.52));
    other.lerp(flush,.343*warmth);
   }
   const outer=!limb&&finish==="skin"?outerSkin(id,part):saturate(part);
   tint.copy(original).lerp(other,outer);
   light+=outer*(.24*fleck+.22*patch+.19*ochreWash-.216*spot*strength
    -(.073+.088*strength)*dark-.068*arc-.13*margin*mask+.046*belly);
  }else if(fish){
   // Do not carry the pigmentation of the back onto the recessed wall.
   const lining=id==="fish-body"&&part===0&&z<0&&normal&&normal.getZ(i)>0;
   if(!lining){
    const back=smooth(y+patch*12,-43,46);
    const scale=part>=1,seed=scale?plateTone(part):0;
    const rim=scale?smooth(u*u+v*v,.57,1):0;
    tint.copy(silver).lerp(backTint,back);
    const face=1-smooth(x,-116,-94);
    const dorsal=smooth(y+patch*6,-24,22);
    const glaze=face*dorsal;
    const shadow=scale?(.172+.274*back)*rim*(.72+.28*u):0;
    tint.r*=1.062-.477*glaze;
    tint.g*=.987-.39*glaze;
    tint.b*=.945-.489*glaze;
    light-=shadow+.154*glaze;
    tint.lerp(bronze,saturate(.194+.62*patch+.28*seed+.14*back));
    light+=.31*fleck+.18*patch+.182*seed+(scale?.084*u-.082*rim:0);
   }
  }else if(finish==="fin"){
   // Use the existing ray and membrane solids rather than painting lines
   // through the open spaces between them.
   tint.lerp(finTint,.54+.22*patch);
   light+=.28*patch+.21*fleck+(part>0?-.16+.144*v:.044);
  }else{
   const vane=part>=1;
   // The arc at a real root is different for each feather. Carry a
   // single soft hue down that feather and let the vane open towards
   // its tip. Keep all source markings, including the dark wing bars.
   if(part===1)shaft=Math.sin(v*1.37+.53*Math.cos(v*3.1));
   const fringe=vane?smooth(Math.abs(w)+.14*fleck,.52,.986):0;
   const tip=vane?smooth(part,1.73,2):0;
   const spine=vane?1-smooth(Math.abs(u),.01,.51):0;
   if(finish==="collar"){
    tint.copy(bib?collar:throat).lerp(slate,saturate(.29+patch*.93));
   }else{
    tint.lerp(ash,id==="bird-body"?.70:.47);
    tint.lerp(taupe,saturate(.116+.47*patch+.17*fleck));
   }
   light+=.31*patch+.24*fleck+.074*spine-.093*fringe+.045*tip;
   if(vane){
    const split=sample(field,.047*(v-.84*Math.abs(u)),u*.014,part*.13,0)-.5;
    const hue=.047*shaft+.09*split;
    tint.r*=1+hue;tint.b*=1-.79*hue;
    light+=.058*shaft+(.23+.19*fringe)*split;
   }
  }
  // The archive's neutral AO and light/dark bars are preserved. Retain
  // the alpha channel verbatim for subsequent geometry operations.
  color.setXYZ(i,saturate((source?.getX(i)??1)*tint.r*light),
    saturate((source?.getY(i)??1)*tint.g*light),saturate((source?.getZ(i)??1)*tint.b*light));
  if(channels===4)color.setW(i,source.getW(i));
 }
 painted.add(color);
 geometry.setAttribute("color",color);
}

// Treat the two return surfaces as lining only on the assembled model.
// The exterior pass stays reusable on its own. Both renderers read the
// same rest-space pigment and occlusion from the existing colour attribute.
// Do this before any cuts: clipping then interpolates the exact same values
// on both sides of each rim, without dyeing a freshly generated cap.
const lined=new WeakSet<T.BufferAttribute|T.InterleavedBufferAttribute>();
const innerRose=new T.Color(0xa96150),innerPearl=new T.Color(0xcfa98b);
export function animalLining(id:string,g:T.BufferGeometry):void{
 if(id!=="frog-wall"&&id!=="frog-skin")return;
 const {position:pos,color,atlasWild:frame}=g.attributes;
 // Only touch the private copy created by animalFinish.
 if(!color||!painted.has(color)||lined.has(color)||!frame||!pos||color.count!==frame.count||pos.count!==frame.count)return;
 const field=surfaceVolume(),tint=new T.Color();
 for(let i=0;i<pos.count;i++){
  const inner=1-outerSkin(id,frame.getW(i));
  if(inner<=0)continue;
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const cloud=sample(field,.011*x+.37,.014*y+.22,.018*z+.57,2)-.5;
  const fold=x*(1+.00014*y*y)+cloud*8.5+.19*y;
  const wash=sample(field,.036*fold,.0121*y+.123,.025*z+.125,0)-.5;
  const thread=sample(field,.058*fold-.037*y,.024*y,.037*z+.47,2)-.5;
  const pale=saturate(.454+1.27*wash+1.32*cloud+.52*thread);
  tint.copy(innerRose).lerp(innerPearl,pale);
  // Neutral source occlusion is strongest in the original recessed
  // trunk, light on the thinner lift-out wall. Retain both gradients.
  const occ=color.getY(i)/.5;
  const gain=occ*(.947+.25*wash+.44*thread+.33*cloud);
  color.setXYZ(i,saturate(mix(color.getX(i),tint.r*gain,inner)),
    saturate(mix(color.getY(i),tint.g*gain,inner)),
    saturate(mix(color.getZ(i),tint.b*gain,inner)));
 }
 color.needsUpdate=true;lined.add(color);
}

// Insert after the shared bench normal/roughness pass. All coordinates
// are native 3D points or an interpolated mesh frame, never screen UVs.
// Fine structure is mip filtered; the few analytic ridges also fade as the
// projected spacing approaches one pixel at glancing angles.
const amphibian=/* glsl */`
 {
  float exterior=smoothstep(.04,.95,vAnimal.w);
  // The frame follows each curved limb. The wall and trunk instead share
  // a single continuous three-dimensional field in the native coordinates.
  const float limbMask=0.;
  const float wallMask=0.;
  vec3 q=labCoord;
  float under=smoothstep(-.21,.78,vAnimal.z);
  if(limbMask<.5){
   // Approximate the parent ellipse at the edge of the two lofts in
   // work/atlas/frog.mjs. The round return of the removable wall tilts
   // one way and the trunk recess tilts the other. Use the same lighting
   // frame over that narrow roll, without welding surfaces or moving a hit.
   float v=clamp((q.y+6.)/42.7,-1.,1.);
   float u=.877*sqrt(max(0.,1.-v*v));
   float cosine=sqrt(max(.001,1.-u*u));
   float transverse=(.59-.13*smoothstep(.61,1.,v))*u/cosine*clamp(q.x,-1.,1.);
   float longitudinal=-.46+.26*smoothstep(-.42,-.13,v)+.40*smoothstep(-.17,.44,v)-.55*smoothstep(.78,1.,-v);
   vec3 envelope=normalize(normalMatrix*vec3(transverse,longitudinal,1.));
   float edge=wallMask>.5?smoothstep(.012,.15,vAnimal.w)*(1.-smoothstep(.29,1.,vAnimal.w)):
    smoothstep(.32,.72,vAnimal.w)*(1.-smoothstep(.92,1.,vAnimal.w));
   edge*=smoothstep(1.5,4.,q.z);
   // Avoid bending a visible grazing return away from the eye when the
   // wall is lifted and turned over. This only affects the light response.
   float fair=.97*edge*smoothstep(-.07,.18,dot(envelope,normalize(vViewPosition)));
   normal=normalize(mix(normal,envelope,fair));
   #ifdef USE_CLEARCOAT
    nonPerturbedNormal=normalize(mix(nonPerturbedNormal,envelope,fair));
   #endif
   under=mix(under,smoothstep(-.21,.78,cosine),edge);
   exterior=wallMask>.5?smoothstep(.006,.146,vAnimal.w):smoothstep(.32,.738,vAnimal.w);
  }
  vec2 p=vec2(abs(q.x),q.y);
  float throat=(1.-limbMask)*under*(1.-smoothstep(3.,16.,abs(q.y-41.)));
  float joint=limbMask*(1.-smoothstep(3.1,14.5,min(min(length(p-vec2(48.,15.)),
    length(p-vec2(65.,-30.))),length(p-vec2(33.,-79.)))));
  float squeeze=.18+.64*throat+.74*joint+.13*limbMask;
  float flank=mix(.83-.58*under+.28*smoothstep(14.,31.,abs(q.x)),1.-.55*under,limbMask);
  float radius=q.y+.013*q.x*q.x;
  float foldAxis=mix(radius,256.*vAnimal.x,limbMask);
  // Coarse patches remain visible on the full animal. The two finer
  // fields are independently filtered at grazing angles and during zoom.
  vec3 place=q*vec3(.037,.028,.041)+vec3(.16,.38,.21);
  vec4 cloud=texture(benchData,place);
  vec3 closeAt=q*.113+.105*(cloud.brg-.5);
  vec4 micro=texture(benchData,closeAt);
  vec3 stippleAt=q*.321+.064*(micro.bgr-.5);
  vec4 stipple=texture(benchData,stippleAt);
  vec3 foldAt=vec3(foldAxis*.083,q.x*.024,q.z*.032)+.134*(cloud.rbg-.5)+.039*(micro.brg-.5);
  vec4 fold=texture(benchData,foldAt);
  float a=.57*cloud.b+.25*micro.r+.18*micro.b+.088*(stipple.b-.5)+.25*limbMask*(fold.b-.5);
  float blotch=smoothstep(.517,.625+.29*fwidth(a),a);
  float flecks=smoothstep(.564,.679+.41*fwidth(micro.b),micro.b+.23*(cloud.r-.5));
  float smoke=smoothstep(.51,.70,cloud.r+.227*(micro.r-.5));
  float motes=smoothstep(.588,.709+.48*fwidth(stipple.b),stipple.b+.21*(micro.b-.5));
  float wax=smoothstep(.56,.709+.45*fwidth(stipple.r),stipple.r+.31*(micro.r-.5));
  float hairline=(1.-smoothstep(.003,.016+.45*fwidth(a),abs(a-.533)))*min(1.,.018/max(.001,fwidth(a)));
  float marbling=hairline*smoothstep(.41,.638,micro.r)*under;
  float wrinkle=(1.-smoothstep(.011,.073+.55*fwidth(fold.r),abs(fold.r-.506)))
    *min(1.,.068/max(.001,fwidth(fold.r)))*smoothstep(.349,.642,fold.b)*squeeze;
  float pigment=.324*blotch+.341*flecks+.32*motes;
  float lift=.25*(micro.r-.5)+.154*(cloud.b-.5)+.16*(stipple.r-.5)+.063*(stipple.a-.5);
  vec3 tone=vec3(1.+lift-.21*wrinkle)-pigment*flank*vec3(1.09,.99,.84);
  tone+=smoke*under*vec3(.023,-.078,-.115)-marbling*vec3(.08,.218,.213);
  tone+=wax*vec3(.169,.164,.148);
  tone+=blotch*(1.-under)*vec3(-.069,.042,-.041);
  // The surface gradients are estimated in the same native rest frame
  // as the colour. Break up the film without a second silhouette or decal.
  vec4 relief=texture(benchSlope,closeAt);
  vec4 fleck=texture(benchSlope,stippleAt);
  vec4 crest=texture(benchSlope,foldAt);
  vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
  vec3 U=cross(dy,normal),V=cross(normal,dx);
  vec3 dir=sign(dot(dx,U))*(dFdx(foldAxis)*U+dFdy(foldAxis)*V);
  dir/=max(.000001,length(dir));
  vec3 grainSlope=.81*(relief.xyz-.5)+.51*(fleck.xyz-.5);
  vec3 slope=normalMatrix*grainSlope/max(.0001,length(normalMatrix[0]));
  vec3 bump=slope-normal*dot(slope,normal)+1.19*dir*(crest.x-.5)*squeeze;
  float film=.25+.026*under+.17*(cloud.r-.5)+.138*(micro.b-.5)
    +.087*flecks+.086*wrinkle+.061*relief.a+.14*fleck.a;
  if(limbMask<.5){
   // Follow the curved return wall through its full thickness. Gradients
   // are covectors, so project the two oblique warp axes separately.
   float arc=q.x*(1.+.00014*q.y*q.y)+.19*q.y;
   vec3 warp=vec3(arc*.136,q.y*.024,q.z*.054)+.286*(cloud.rbg-.5)+.061*(micro.rbg-.5);
   vec4 strand=texture(benchData,warp);
   vec4 ribbon=texture(benchData,vec3(arc*.217-q.y*.121,q.y*.044,q.z*.088)
    +.32*(cloud.brg-.5)+.131*(strand.brg-.5));
   vec4 ripple=texture(benchSlope,warp);
   float pearl=smoothstep(.4,.67,strand.b+.27*(cloud.r-.5));
   float fleece=smoothstep(.56,.71+.38*fwidth(ribbon.b),ribbon.b+.18*(strand.r-.5));
   float shade=.533*(strand.r-.5)+.444*(ribbon.b-.5)+.196*(micro.b-.5);
   vec3 tissue=vec3(.96+shade)+vec3(.046,.222,.236)*pearl+vec3(.089,.191,.173)*fleece
             -vec3(.055,.27,.265)*marbling;
   vec3 satin=normalMatrix*vec3((ripple.x-.5)*(1.+.00014*q.y*q.y),
    (ripple.x-.5)*(.00028*q.x*q.y+.19)+.18*(ripple.y-.5),.397*(ripple.z-.5));
   satin/=max(.0001,length(normalMatrix[0]));
   vec3 lining=.52*(slope-normal*dot(slope,normal))+.898*(satin-normal*dot(normal,satin));
   bump=mix(lining,bump,exterior);
   film=mix(.224+.153*(strand.r-.5)+.139*(ribbon.b-.5)+.122*ripple.a,film,exterior);
   tone=mix(tissue,tone,exterior);
   // Small islands of reflected light share the same filtered samples
   // as the pigment. No screen-space glints or extra texture reads.
   float bead=.55*micro.r+.32*stipple.b+.13*fold.b+.12*(cloud.r-.5);
   float isolation=.32+.68*smoothstep(.42,.64,cloud.b);
   float beads=smoothstep(.512,.604+.38*fwidth(bead),bead)*isolation;
   float wetted=smoothstep(.462,.619,micro.r+.28*(fold.b-.5));
   vec3 veil=dir*(crest.x-.5)+.28*(slope-normal*dot(slope,normal));
   vec3 fibreTint=vec3(.152,.224,.194)*(.67*fold.b+.33*stipple.b-.5)
                  +vec3(.068,.05,.018)*(wetted-.46)+vec3(.096,.096,.067)*beads-.047*isolation;
   tone+=fibreTint*exterior;
   bump+=veil*(.62+.98*beads)*exterior;
   film+=(-.025-.047*wetted+.044*isolation-.041*beads+.055*crest.a)*exterior;

  }
  diffuseColor.rgb*=clamp(tone,vec3(.255),vec3(1.46));
  normal=normalize(normal+bump-.52*tangentGrain);
  #ifdef USE_CLEARCOAT
    nonPerturbedNormal=normalize(nonPerturbedNormal+.65*bump+.081*tangentGrain);
  #endif
  roughnessFactor=clamp(film,.185,.536);
 }
`;
// The inner return has its own outward-facing surface. At a clipped
// outline MSAA can also retain a few samples of its unlit reverse side.
// Keep their depth and coverage, but avoid a bright rim of exterior light
// leaking through the opening. Visible lining and exposed skin stay lit.
const ventralWall=amphibian.replace("wallMask=0.","wallMask=1.")+/* glsl */`
 #ifdef DOUBLE_SIDED
  if(!gl_FrontFacing){
   float underside=1.-smoothstep(.006,.042,vAnimal.w);
   diffuseColor.rgb*=mix(vec3(1.),vec3(.17,.097,.081),underside);
   roughnessFactor=mix(roughnessFactor,.64,underside);
  }
 #endif
`;
const foldedSkin=amphibian.replace("limbMask=0.","limbMask=1.");
const scales=/* glsl */`
 {
  // Only actual convex caps have a positive label. Their shallow rims
  // curve around the full solid, including its returning edge.
  float cap=step(.5,vAnimal.w);
  vec2 q=vAnimal.xy;
  float hashPlate=fract(vAnimal.w*1.1132+.1243);
  hashPlate*=hashPlate+13.24;
  float gleam=fract(2.*hashPlate*hashPlate);
  float radius=length(q+vec2(.122,.036*(gleam-.5)));
  vec3 wash=labCoord*vec3(.126,.207,.148)+.062*(fine.bgr-.5);
  vec4 fleck=texture(benchData,wash);
  float exposed=smoothstep(-.28,.66,q.x+.32*(fleck.r-.5));
  float phase=radius*(49.+11.*gleam)+7.*gleam+3.08*fleck.r+1.33*pore.b;
  float ring=cos(phase)*exposed*(1.-smoothstep(.84,3.,fwidth(phase)));
  float rim=smoothstep(.738,.994,radius);
  float lip=1.-smoothstep(.006,.121+fwidth(radius),abs(radius-.89-.086*(fleck.b-.5)));
  // The poles of the small convex lofts face along the body axis.
  // Temper those end normals with the slope of the flanking shell.
  // Only the outside-facing overlap settles into this broader curve.
  vec3 view=normalize(vViewPosition);
  vec2 section=vec2(.31*(labCoord.y-1.25),labCoord.z);
  section/=max(.01,length(section));
  float taper=-.137+.343*smoothstep(-96.,66.,labCoord.x);
  vec3 flank=normalMatrix*vec3(taper,section);
  flank/=max(.00001,length(flank));
  float outside=cap*smoothstep(.06,.46,dot(flank,view));
  float settle=outside*(.17+.54*rim+.094*(1.-exposed));
  normal=normalize(mix(normal,flank,settle));
  float facing=clamp(abs(dot(normal,view)),0.,1.);
  float pearl=outside*(1.-facing*facing)*(.47+.53*gleam);
  // The leading overlap is quieter than the lip of each existing cap.
  float shoulder=smoothstep(.23,.93,radius)*(1.-exposed);
  float ridge=(.22+.78*exposed)*lip;
  float width=1.-smoothstep(.17,.53,fwidth(radius));
  float sheen=width*ridge*(.41+gleam)*(.82+.41*fleck.r);
  vec3 glint=vec3(.145,.164,.194)*sheen-.117*shoulder;
  float washLight=.063*ring-.076*rim+.304*(fleck.b-.5)+.085*(fleck.a-.5);
  diffuseColor.rgb*=1.+cap*(glint+vec3(washLight));
  diffuseColor.rgb+=cap*sheen*vec3(.012,.016,.02);
  float turn=clamp(.32+.48*gleam+.31*(1.-facing)+.35*(fleck.r-.5),0.,1.);
  vec3 hue=mix(vec3(1.18,1.046,.86),vec3(.811,1.117,1.277),turn);
  diffuseColor.rgb*=mix(vec3(1.),hue,pearl+.18*outside*exposed);
  // The head has no individual scale label. Continue the mottled back
  // around the orbit and along the real curved gill cover, stopping at
  // its return surface. These coordinates survive a removed panel.
  float faceMask=(1.-cap)*(1.-smoothstep(-112.,-94.,labCoord.x));
  float coatLine=1.-step(-.5,vAnimal.w);
  vec2 temple=labCoord.xy-vec2(-155.,2.);
  float orbit=length(temple*vec2(1.,1.064));
  vec3 planeAt=labCoord*vec3(.028,.042,.061)+.045*(fleck.gbr-.5);
  vec4 patches=texture(benchData,planeAt);
  vec4 flakes=texture(benchData,planeAt*4.71+.062*(patches.gbr-.5));
  float upper=smoothstep(-19.,16.,labCoord.y+.092*(labCoord.x+155.)+6.*(patches.r-.5));
  float soot=smoothstep(.54,.713,patches.b+.26*(flakes.b-.5)+.075*(pore.g-.5));
  float orbitRoll=exp(-.158*(orbit-9.4)*(orbit-9.4))*smoothstep(8.,15.,abs(labCoord.z));
  float arch=length(vec2(1.28*(q.x+.72),q.y-.285))+.033*(flakes.r-.5);
  float fan=sin(36.*arch+3.*patches.b)*(1.-smoothstep(.026,.088,fwidth(arch)));
  float margin=smoothstep(.79,1.,length(q))*(.6+.4*q.x);
  float blush=coatLine*(.27+.73*margin)*(1.-smoothstep(-39.,3.,labCoord.y));
  vec3 hueHead=mix(vec3(1.04,.958,.851),vec3(.384,.421,.329),upper);
  hueHead*=1.+.48*(patches.r-.5)+.276*(flakes.r-.5)-(.13+.241*upper)*soot-.392*orbitRoll;
  hueHead*=1.+coatLine*(.052*fan+.078*patches.g-.25*margin);
  hueHead+=vec3(.12,-.032,-.044)*blush;
  diffuseColor.rgb*=mix(vec3(1.),max(vec3(.154),hueHead),max(faceMask,coatLine));
  // Pigmented upper and lower margins follow the existing scale lofts.
  // The reflected band changes with the viewing direction; the speckle
  // and basal spot are fixed in the same coordinates as the scale.
  float dorsal=smoothstep(-37.,31.,labCoord.y+6.1*(patches.r-.5));
  float fringe=smoothstep(.681,.994,radius+.137*(fleck.r-.5));
  float overlap=smoothstep(-.16,.47,q.x+.35*abs(q.y));
  float spot=1.-smoothstep(.08,.524,length(q+vec2(.24+.19*gleam,.16*(gleam-.5))));
  float stain=(.12+.68*dorsal)*(.38*spot+.64*fringe*overlap);
  float bloom=1.-smoothstep(.043,.28+.38*fwidth(radius),abs(radius-.667));
  float amber=smoothstep(.275,.672,patches.b+.28*(fleck.r-.5));
  float flash=clamp((1.-facing)*.71+.57*(gleam-.46)+.62*(flakes.b-.5),0.,1.);
  vec3 brass=mix(vec3(1.065,.964,.809),vec3(1.24,.931,.583),amber);
  brass=mix(brass,vec3(.792,1.04,1.179),flash);
  vec3 temper=brass*(1.-stain)*(1.04+.34*(patches.r-.5)+.185*(flakes.b-.5)-.27*soot*dorsal);
  diffuseColor.rgb*=mix(vec3(1.),temper,cap);
  diffuseColor.rgb+=cap*exposed*width*bloom*vec3(.022,.017,.007)*(.4+.86*gleam);
  vec3 ripple=normalMatrix*(texture(benchSlope,wash).rgb-.5)/max(.0001,length(normalMatrix[0]));
  ripple-=dot(ripple,normal)*normal;
  vec3 curve=normalMatrix*vec3(.28*(q.x+.56),.16*q.y,0.)/max(.0001,length(normalMatrix[0]));
  curve-=normal*dot(normal,curve);
  normal=normalize(normal-tangentGrain*(.43+.16*cap)+ripple*(.48*cap+.31*faceMask)+.183*curve*coatLine*fan);
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(mix(nonPerturbedNormal,flank,settle)+.27*ripple*cap);
  #endif
  roughnessFactor=clamp(.307+.114*(fine.b-.5)+cap*(.056*rim-.075*gleam-.051*lip-.026*bloom)+.094*delta.w-.036*faceMask,.185,.51);
  // A moving highlight on the wet gill cover lies over fixed, broken
  // gold and olive patches. Keep the pore field in specimen coordinates.
  vec3 bed=labCoord*vec3(.056,.079,.091)+.066*(patches.grb-.5);
  vec4 dust=texture(benchData,bed+.024*(fleck.gbr-.5));
  float res=1.-smoothstep(.56,1.77,length(fwidth(labCoord)));
  float flecks=smoothstep(.617,.754,flakes.g+.31*(fleck.r-.5)+.21*(pore.b-.5));
  float grainLine=smoothstep(.556,.67,dust.r+.45*(patches.b-.5)+.35*(flakes.r-.5));
  float pupilRim=exp(-.36*(orbit-7.9)*(orbit-7.9));
  float hueShift=.43*patches.r+.29*dust.b+.28*fleck.g;
  float scallop=length((q+vec2(.72,.28))*vec2(.927,1.153))+.045*(dust.b-.5)+.074*(patches.g-.5);
  float shellWave=scallop*50.+4.17*patches.r+1.52*dust.g;
  float fold=cos(shellWave)*(1.-smoothstep(.7,3.3,fwidth(shellWave)));
  float gilt=clamp(upper*.78+.27*hueShift,0.,1.);
  vec3 olive=mix(vec3(.884,.89,.843),vec3(.562,.668,.539),gilt);
  vec3 copper=mix(vec3(1.,.865,.686),vec3(.91,.684,.435),gilt);
  float ink=(.14+.351*upper)*res*flecks;
  vec3 cheek=mix(olive,copper,smoothstep(.374,.674,hueShift))*max(.16,1.-ink-.42*pupilRim
             -.164*grainLine+.37*(dust.r-.5)+.148*res*(flakes.r-.5)+.07*coatLine*fold);
  float patchFace=max(faceMask,coatLine);
  float reflection=clamp(1.-facing,0.,1.);
  diffuseColor.rgb*=mix(vec3(1.),cheek,patchFace);
  diffuseColor.rgb+=patchFace*reflection*vec3(.066,.08,.092)*(.22+.71*dust.r+.49*grainLine);
  vec3 salt=texture(benchSlope,bed).xyz-.5;
  vec3 groove=normalMatrix*vec3(.44*(q.x+.72),.63*(q.y+.28),0.)/max(.0001,length(normalMatrix[0]));
  groove-=normal*dot(normal,groove);
  vec3 micro=normalMatrix*salt/max(.0001,length(normalMatrix[0]));
  micro-=normal*dot(normal,micro);
  normal=normalize(normal+patchFace*(.54*micro+.112*coatLine*fold*groove));
  roughnessFactor=clamp(roughnessFactor+patchFace*(.076*(dust.g-.5)-.021+.045*grainLine),.17,.53);
 }
`;
const membrane=/* glsl */`
 {
  float sheet=step(.5,vAnimal.w);
  vec4 film=texture(benchData,labCoord*.139+vec3(.35,.71,.09));
  vec4 crease=texture(benchData,vec3(vAnimal.x*.67,vAnimal.y*.386,labCoord.z*.07)+.023*film.brr);
  float striae=sheet*(.198*(crease.b-.5)+.217*(crease.r-.5));
  diffuseColor.rgb*=1.+.26*(film.b-.5)+.094*(film.a-.5)+striae;
  normal=normalize(normal-.38*tangentGrain);
  roughnessFactor=clamp(.379+.066*sheet+.12*(film.r-.5)+.11*delta.w,.3,.54);
 }
`;
// On the breast the very thin, closed vanes turn almost perpendicular
// to the loft beneath them. Carry the broader curvature through those
// tiny rolls in the lighting only. The cutaway and free wing are separate.
const breast=/* glsl */`
 {
  vec3 guide=normalMatrix*vec3(.253*(labCoord.x+6.2),.52*(labCoord.y-3.6),labCoord.z);
  guide/=max(.00001,length(guide));
  float outer=step(.5,vAnimal.w)*smoothstep(.03,.43,dot(guide,normalize(vViewPosition)));
  float tip=abs(2.*vAnimal.w-3.);
  float roll=smoothstep(.51,.979,max(abs(vAnimal.z),tip)+.24*(fine.b-.5));
  float amount=outer*(.235+.509*roll+.205*(pore.b-.5));
  normal=normalize(mix(normal,guide,amount));
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(mix(nonPerturbedNormal,guide,amount));
  #endif
 }
`;
const plumage=/* glsl */`
 {
  float vane=step(.5,vAnimal.w);
  float transverse=vAnimal.x;
  float arc=vAnimal.y;
  float width=sqrt(transverse*transverse+.012);
  float flightTip=clamp(vAnimal.w-1.,0.,1.);
  // Curve the two fields away from the existing shaft. On the larger
  // body loft, a pair of transverse coordinates closes around its poles.
  float sweep=.79+.61*flightTip+.26*(fine.b-.5)+.16*(body.r-.5);
  float flight=arc-sweep*width-.023*width*width+.36*(fine.b-.5)+.136*(pore.r-.5);
  vec3 down=vec3(vAnimal.x*.065,.011*vAnimal.y,vAnimal.z*.065);
  vec3 strands=vec3(.079*flight,.008*transverse,.002*arc);
  vec3 featherUV=mix(down,strands,vane)+.029*(body.brr-.5);
  featherUV=mix(labCoord*vec3(.042,.007,.042),featherUV,step(.55,abs(vAnimal.w)));
  vec4 tufts=texture(benchData,featherUV);
  float fan=vane*smoothstep(.21,.94,abs(vAnimal.z));
  vec3 forkUV=featherUV*2.53+.026*tufts.bgr;
  forkUV.x+=fan*(.066*(tufts.r-.5)+.019*transverse);
  vec4 filaments=texture(benchData,forkUV);
  float phase=flight*16.8+5.8*tufts.b+3.32*filaments.r;
  float barb=sin(phase)*(1.-smoothstep(.9,3.04,fwidth(phase)));
  float vein=vane*(1.-smoothstep(.066,.27+.71*fwidth(transverse),width));
  float strand=.41*(tufts.r-.5)+.38*(tufts.b-.5)+.56*(filaments.r-.5)+.17*(filaments.a-.5);
  float flank=smoothstep(.43,.965,abs(vAnimal.z))*vane;
  float softness=smoothstep(.25,.72,tufts.b+.09*(body.r-.5));
  float rachis=vane*(1.-smoothstep(.005,.107+.6*fwidth(transverse),abs(transverse)));
  // A few loose groups part along the native sweep. Filter their widths
  // before they become subpixel, keeping depth and coverage unchanged.
  float parting=tufts.b+.194*(filaments.r-.5)+.093*(tufts.r-.5);
  float px=max(.001,fwidth(parting));
  float split=(1.-smoothstep(.004,.024+.61*px,abs(parting-.51)))*min(1.,.046/px);
  split*=fan*smoothstep(.38,.61,filaments.b+.18*(body.r-.5));
  float dark=.032*flank+.052*flank*softness+.29*split;
  float strandsLight=.197*barb*(.26+.74*softness)+.095*vein+.056*rachis;
  diffuseColor.rgb*=clamp(1.+mix(.83,1.23,vane)*strand+vane*strandsLight-dark,.49,1.49);
  diffuseColor.rgb*=mix(vec3(.965,.98,1.057),vec3(1.065,1.,.926),softness);
  vec4 relief=texture(benchSlope,featherUV);
  vec3 slope=normalMatrix*(relief.rgb-.5)/max(.0001,length(normalMatrix[0]));
  // Vane ridges follow the loft, with a filtered low-amplitude response
  // in their own transverse direction rather than across the whole wing.
  vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
  vec3 U=cross(dy,normal),V=cross(normal,dx);
  vec3 comb=sign(dot(dx,U))*(dFdx(flight)*U+dFdy(flight)*V);
  comb/=max(.000001,length(comb));
  normal=normalize(normal-.49*tangentGrain+.62*(slope-normal*dot(slope,normal))
    +comb*(vane*.113*barb+.21*(filaments.r-.5)+.136*split*sign(parting-.51)));
  vec3 eye=normalize(vViewPosition);
  float along=dot(eye,comb);
  float glancing=1.-clamp(abs(dot(eye,normal)),0.,1.);
  float sheen=vane*exp2(-6.1*along*along)*sqrt(glancing)*(.63+.58*softness);
  diffuseColor.rgb*=1.+vec3(.141,.179,.205)*sheen;
  roughnessFactor=clamp(roughnessFactor+.108*strand-.087*vein+.06*relief.a+.037*flank-.138*sheen,.411,.79);
 }
`;
const iridescence=/* glsl */`
 {
  // Restricted to the existing neck and breast tracts.
  float angle=abs(dot(normal,normalize(vViewPosition)));
  float hue=smoothstep(.23,.849,angle+.27*(fine.r-.5)+.134*(body.b-.5));
  float shift=.67+.33*step(.5,vAnimal.w);
  vec3 tract=mix(vec3(1.43,.71,1.31),vec3(.76,1.329,1.096),hue);
  diffuseColor.rgb*=mix(vec3(1.),tract,shift);
  roughnessFactor=clamp(roughnessFactor-.079*shift,.329,.69);
 }
`;

export function animalShader(id:string):string{
 switch(finishes.get(id)){
  case "skin":return id==="frog-skin"?amphibian:id==="frog-wall"?ventralWall:foldedSkin;
  case "fin":return membrane;
  case "web":return frogWebFilm;
  case "scale":return scales;
  case "feather":return id==="bird-body"?breast+plumage:plumage;
  case "collar":return plumage+iridescence;
  default:return birdLegShader(id);
 }
}
