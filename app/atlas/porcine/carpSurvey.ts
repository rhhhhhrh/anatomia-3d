import * as T from "three";
import {fins,spans,webCount,fanCount,rayStation} from "./carpFin";
import {orbitalSample} from "./carpOrbit";
import {oralChart,barbelChart} from "./carpJaw";
import {surveyRest} from "./carpFit";
import type {Surface} from "./serialSection";
import {fieldImage,applyPlate,readField,finishField,type Fields} from "./carpCoat";
import {regionFor,restVisibility} from "./carpVisibility";
import {carpRecord,decodeCarp,type CarpPixels} from "./carpRecords";

const {round,abs,floor,max}=Math;
const {clamp,smoothstep:smooth,lerp}=T.MathUtils;
// Parametrise by the section before its posture change. This smooth
// coordinate has no jump at a plate perimeter or where the wall joins
// the shell. The fixed, reflected material map follows every deformation.
export function flankCoordinates(id:string,g:T.BufferGeometry){
 const p=surveyRest(g);
 const wall=id==="fish-wall",shell=id==="fish-body";
 const {atlasWild:f,flankTissue:inner}=g.attributes;
 if(!(wall||shell)||p?.count!==(shell?37683:27438)||f?.count!==p.count||inner?.count!==p.count)return;
 const belt=new T.BufferAttribute(new Float32Array(p.count*3),3);
 const start=wall?13566:20630;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i);
  if(shell&&i>0&&i<=60*108&&g.attributes.position.getX(0)>-181){
   const k=1+floor((i-1)/108),j=(i-1)%108;
   const arc=Math.min(j,108-j);
   if(k>=26&&k<=55&&arc<=18){
    const u=(20+864*(k-26)/33)/width,v=(20+396*arc/18)/height;
    const amount=smooth(k,26,31)*(1-smooth(k,47,55))*(1-smooth(arc,10,17));
    belt.setXYZ(i,u,v,amount*(1-inner.getX(i)));continue;
   }
   if(k>=10&&k<=25){
    const u=(1816+10.4*(k-10))/width,v=(20+1852*Math.min(j,108-j)/54)/height;
    belt.setXYZ(i,u,v,smooth(k,12,14)*(1-smooth(k,21,25)));continue;
   }
  }
  const dx=clamp(124-x,0,272);
  const a=clamp(3072-15.5*y,2064,4080);
  const b=16+dx*(5+.0225*dx);
  const cap=i>=start&&i<start+408*34;
  const throat=smooth(y,12,36);
  const cover=smooth(x,-111-23*throat,-101-19*throat);
  const amount=cap?1:i<start?cover*(1-inner.getX(i)):0;
  const join=shell&&i>55*108&&i<=56*108?0:amount;
  belt.setXYZ(i,a/width,b/height,join);
 }
 return belt;
}

const width=4096,height=3072;
const channels=[...Array(256)].map((_,i)=>new T.Color(i/255,0,0).convertSRGBToLinear().r);

// One chart per surface. Its coordinates and visibility are clipped and
// carried by the same geometry operators as the plate frame and benchRest.
// The transverse cut faces are new surfaces and never receive this attribute.
export function carpCoordinates(id:string,g:T.BufferGeometry,legacy=false){
 if(id==="fish-barbels")return g.hasAttribute("carpChart")?undefined:barbelChart(g);
 if(id==="fish-mouth")return g.hasAttribute("carpChart")?undefined:oralChart(g);
 const p=surveyRest(g);
 const {atlasWild:f,flankTissue:inner,fishZone:zone}=g.attributes;
 const shell=id==="fish-body",wall=id==="fish-wall",cover=id==="fish-operculum";
 const lateral=id==="fish-lateral",eye=id==="fish-eye",fin=fins.indexOf(id);
 if(!p||!g.index||(!shell&&!wall&&!cover&&!eye&&!lateral&&fin<0)||g.hasAttribute("carpChart"))return;
 if(eye?(zone?.count!==p.count):lateral?p.count!==1843:(f?.count!==p.count))return;
 if((shell||wall)&&(!inner||p.count!==(shell?37683:27438)))return;
 const at=new T.BufferAttribute(new Float32Array(p.count*4),4);
 const start=shell?20630:13566;
 const n=spans[fin],web=webCount(n),per=fanCount(n);
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const u=f?.getX(i),v=f?.getY(i),label=f?.getW(i);
  let a=0,b=0,weight=0,mode=0;
  if(lateral&&i<499)continue;
  if(lateral||(shell&&i>=36339)){
   const k=(i-(lateral?499:36339))%42;
   const dx=clamp(124-x,0,272);
   a=clamp(3072-15.5*y,2064,4080);
   b=16+dx*(5+.0225*dx);
   weight=k<33?.88:k===41?.16:.31;mode=7;
  }else if(eye){
   const orbital=zone.getX(i);
   [a,b]=orbitalSample(orbital,x,y);
   weight=orbital>.5?.94:.982;mode=2;
  }else if(fin>=0){
   const k=i%per;
   // The web has two grids, followed by primary supports and two
   // forked branches after each interior support. All use a common
   // station coordinate even where the web is hidden behind a shaft.
   let s=u/n;
   if(k>=web)s=rayStation(n,k,v);
   a=784+clamp(v,0,1)*1216;b=1932+224*fin+clamp(s,0,1)*200;
   weight=legacy?(label>0?.834:.548):(label>0?.91:.77);
   mode=label>0?3:4;
  }else if((shell||wall)&&i>=start&&i<start+408*34&&label>=1){
   weight=.993;mode=1;
  }else if(shell&&i>=35584&&i<35840){
   a=192-(x+166.75)*105;b=2848-(y-4)*147;weight=.937;mode=5;
  }else if(cover||i<start||label<0){
   if(shell&&i<1+12*108&&p!==g.attributes.position&&g.attributes.position.getX(0)>-181){
    const k=i?1+floor((i-1)/108):0;
    const angle=(i-1)*Math.PI/54;
    a=420+296*abs(Math.sin(angle))*(k/12)**1.47;
    b=2688+320*(.5-.088*Math.cos(angle)*k/12);
    at.setXYZW(i,a/width,b/height,.992,6);continue;
   }
   const face=1-smooth(x,-103,-92);
   const skin=inner?.getX(i)??0;
   a=clamp((x+192)*16,14,1777);b=clamp((60-y)*16,12,1875);
   const nose=smooth(x,-185.5,-177);
   if(!cover&&label===0)mode=-smooth(x,-110,-95)*(1-skin);
   const age=cover||label<0?1:face;
   weight=.95*age*(1-skin)*(.57+.43*nose);
   // There is no second eye on the underside of an extracted cover.
   if(cover||label<0)weight*=smooth(abs(z),10,16);
  }
  at.setXYZW(i,a/width,b/height,weight,mode);
 }
 return at;
}

const layer=/* glsl */`
 #ifdef CARP_PRECISION
  vec4 surveyPrinted=vec4(0.);
  float surveyShare=0.;
  bool mirroredPigment=false;
  vec3 restAxis=shiftCarp;
  vec3 platePoint=labCoord;
  bool backPlate=false;
 #endif
 {
  vec2 chart=registeredCarp.xy;
  vec3 observed=texture2D(carpSkin,chart).rgb;
  float kind=registeredCarp.w;
  float activeChart=registeredCarp.z;
  float scaleMask=step(.5,kind)*(1.-step(1.5,kind));
  float glass=step(1.5,kind)*(1.-step(2.5,kind));
  float fan=step(2.5,kind)*(1.-step(4.5,kind));
  float wire=step(3.5,kind)*(1.-step(4.5,kind));
  float facial=1.-step(.5,kind);
  float coverage=0.;
  #ifdef CARP_BELT
   coverage=beltUV.z;
   vec3 pigment=texture2D(carpSkin,beltUV.xy).rgb;
   observed=mix(observed,pigment,coverage);
   activeChart=mix(activeChart,.993,coverage);
   chart=mix(chart,beltUV.xy,coverage);
  #endif
  ${readField}
  float rim=smoothstep(.31,.466,length(chart*vec2(4096.,3072.)-vec2(368.,2272.))/736.);
  #ifdef CARP_ORIGINAL
   float shade=1.-.18*wire-glass*(.28+.264*rim)-.236*(step(4.5,kind)-step(5.5,kind));
  #else
   float shade=1.-.117*wire-glass*(.119+.175*rim)-.236*(step(4.5,kind)-step(5.5,kind));
  #endif
  float linen=.232*fan+.053*facial+.043*scaleMask;
  vec3 base=observed*shade;
  // Estimate the neutral body colour in linear light, leaving wet
  // highlights and angle-dependent reflections to the physical coat.
  float local=dot(base,vec3(.2126,.7152,.0722));
  float shadow=smoothstep(.017,.172,local);
  vec3 diffuse=base*mix(.683,1.051,shadow);
  vec3 poreMark=texture(benchData,labCoord*vec3(.43,.97,.861)).rgb;
  float specMark=(poreMark.r-.5)*.23+(fine.b-.5)*.19;
  diffuse*=1.+specMark*(1.-.84*glass);
  diffuse+=linen*mix(vec3(.008,.006,.004),vec3(.013,.008,.007),shadow);
  #ifndef CARP_ORIGINAL
  // A shallow scattering layer draws down broad reflections on the
  // crown and the pale chin. Keep the dark recess distinct from the rim.
  float chin=smoothstep(105.,164.,-labCoord.x);
  float skirt=1.-smoothstep(-32.,-8.,labCoord.y);
  float coat=facial*chin;
  float lip=step(5.5,kind)*(1.-step(6.5,kind));
  float sheen=smoothstep(.095,.535,local);
  float broad=1.-.117*coat-.106*skirt*coat*sheen-.18*lip;
  diffuse*=broad*mix(vec3(1.),vec3(1.012,.977,.908),coat);
  float crest=smoothstep(13.,44.,labCoord.y);
  diffuse*=1.-.107*crest*(facial+scaleMask);
  float shadowed=(1.-smoothstep(.019,.225,local))*(1.-fan)*(1.-glass);
  diffuse*=1.-.057*shadowed;
  #endif
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuse,activeChart);

  // Surface gradient in view space. No screen UVs, double highlights,
  // or displacement across the newly exposed lining. Avoid differences
  // spanning different charts or grazing-angle pixel footprints.
  vec3 sx=-dFdx(vViewPosition),sy=-dFdy(vViewPosition);
  vec3 ex=cross(sy,normal),ey=cross(normal,sx);
  float jac=dot(sx,ex);
  vec2 dp=vec2(dFdx(local),dFdy(local));
  float footprint=length(fwidth(chart)*vec2(4096.,3072.));
  float gate=1.-smoothstep(2.4,21.,footprint);
  vec3 sg=sign(jac)*(dp.x*ex+dp.y*ey)/max(1.e-7,abs(jac));
  vec3 tilt=sg/max(1.,length(sg)*.42);
  float relief=(.032+.029*scaleMask+.028*fan)*activeChart*gate*(1.-.9*glass);
  normal=normalize(normal-tilt*relief);
  #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(clearcoatNormal-tilt*(.62*relief));
  #endif
  // Smaller scales continue around the abdominal and dorsal arcs.
  // Coordinates are in rest space on the cylinder. The two sides meet
  // at the same cell on each meridian, even when a slit stretches open.
  float band=clamp(-registeredCarp.w,0.,1.);
  vec3 xyz=labCoord;
  float turn=atan(xyz.z,.584*abs(xyz.y-1.)+.0001);
  // The tips of one row tuck into the middles of the next. Trace
  // pairs of changing circular arcs, staggered by half a period. The
  // phase moves continuously along the tissue even under traction.
  vec3 ripple=texture(benchData,labCoord*vec3(.031,.038,.061)+.035*(fine.rrr-.5)).rgb;
  float baseRow=5.91*turn+.061*sin(.11*xyz.x)+.386*(ripple.b-.5)+.13*(fine.b-.5);
  float golden=1.-smoothstep(-1.,26.,xyz.y);
  float edges=1.-smoothstep(.67,1.06,abs(turn));
  float behind=smoothstep(97.,119.,xyz.x);
  vec2 slitUV=vec2((xyz.x+96.2)/6.91+.104*sin(1.11*baseRow)+.253*(ripple.r-.5),baseRow);
  vec2 row=vec2(floor(baseRow),ceil(baseRow));
  vec2 phase=abs(slitUV.y-row);
  vec2 arcs=.49*phase*phase+.102*phase*(1.-phase)+.041*sin(3.14159*phase)*sin(3.34*row+1.64*xyz.x);
  vec2 lanes=fract(slitUV.x+.5*row+arcs+.5)-.5;
  float pixel=length(fwidth(slitUV));
  vec2 dist=abs(lanes);
  float gap=min(dist.x,dist.y);
  float rowFilter=1.-smoothstep(.136,.51,pixel);
  float crease=1.-smoothstep(0.,.164+.47*pixel,gap);
  float glint=1.-smoothstep(.0,.069+.36*pixel,min(abs(lanes.x+.075),abs(lanes.y+.075)));
  float reliefBand=band*max(edges,behind);
  float soft=clamp(.77+.75*(ripple.g-.5)+.32*(body.b-.5),.22,1.)*rowFilter;
  vec3 under=mix(vec3(.08,.088,.092),vec3(.657,.485,.232),golden);
  under=mix(under,vec3(.88,.737,.565),golden*(1.-smoothstep(.02,.731,abs(turn)))*.863);
  under*=1.+.22*(fine.r-.5)+.23*(poreMark.b-.5)+.31*(ripple.r-.5);
  under*=1.+mix(.39,.19,golden)*soft*(.52*glint-.86*crease);
  float seam=smoothstep(.046,.689,abs(turn));
  float underside=band*edges;
  vec3 baseBand=mix(under,observed*(1.+soft*(.25*glint-.32*crease)),.73+.27*seam);
  diffuseColor.rgb=mix(diffuseColor.rgb,baseBand,underside*(.74-.38*seam));
  float boundary=soft*(crease-.39*glint);
  vec3 creaseNormal=sign(jac)*(dFdx(boundary)*ex+dFdy(boundary)*ey)/max(1.e-7,abs(jac));
  normal=normalize(normal+creaseNormal/max(1.,length(creaseNormal)*.41)*reliefBand*.043);

  float scales=smoothstep(.053,.221,local);
  float shine=.449-.092*scales+.038*fan+.023*scaleMask-.14*glass;
  roughnessFactor=mix(roughnessFactor,shine+(poreMark.g-.5)*.113,activeChart*.774);
  #ifdef CARP_FAN
   // Interpolate along the actual supporting rays and their two
   // terminal branches. Filter each rib at its own footprint so
   // foreshortened membranes cannot turn into a flickering grille.
   vec2 webUV=registeredCarp.xy*vec2(4096.,3072.)-vec2(784.,1932.);
   float tract=floor((webUV.y+8.)/224.);
   float rays=tract<.5?20.:tract<1.5?19.:tract<2.5?8.:tract<3.5?15.:9.;
   float station=clamp((webUV.y-224.*tract)*.005,0.,1.)*rays;
   float lengthwise=clamp(webUV.x/1216.,0.,1.);
   float fork=.27*clamp((lengthwise-.57)/.43,0.,1.);
   vec3 stria=texture(benchData,vec3(station*.163,lengthwise*.192,tract*.193)).rgb;
   float bend=sin(3.14159*lengthwise)*(.082*sin(.81*station)+.33*(stria.g-.5));
   float across=station+bend+.034*(fine.r-.5);
   float lane=abs(fract(across+.5)-.5);
   float span=fwidth(station)+.008;
   float fineLane=1.-smoothstep(.12,.455,span);
   float edge=1.-smoothstep(.0,.166+.58*span,lane);
   float split=smoothstep(.07,.21,fork)*(1.-smoothstep(.0,.093+.36*span,abs(lane-fork)));
   float web=fineLane*(edge+.64*split)*(1.-wire)+.65*wire;
   float pull=cos(17.63*across+3.2*stria.x+3.1*lengthwise)*.5+.5;
   float stripe=(pull-.5)*(1.-smoothstep(.025,.183,span));
   float nearRay=clamp(.58+.49*(stria.b-.5)+.19*stripe,.1,.99);
   float travel=smoothstep(.01,.81,lengthwise);
   float webHeight=web*(.62+.38*travel)*nearRay+.047*stripe;
   vec2 dh=vec2(dFdx(webHeight),dFdy(webHeight));
   vec3 shape=sign(jac)*(dh.x*ex+dh.y*ey)/max(1.e-7,abs(jac));
   shape*=.097/max(1.,length(shape)*.417);
   normal=normalize(normal-shape);
   #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(clearcoatNormal-shape*.81);
   #endif
   float cover=smoothstep(2.5,2.8,tract);
   float basal=1.-smoothstep(.06,.61,lengthwise);
   float damp=(1.018-.083*basal)*(1.-cover*(.088+.15*basal));
   float raised=1.+.26*webHeight+.152*stripe+.31*(stria.r-.5);
   diffuseColor.rgb*=raised*damp*mix(vec3(1.),vec3(.903,.967,1.017),cover);
   roughnessFactor=clamp(roughnessFactor+.051*wire-.116*webHeight+.108*(stria.g-.5),.227,.599);
  #endif
 }`;

const membrane=/* glsl */`
 // Transmitted light and longitudinal sheen of the thin web. The
 // supporting rays are denser, and the folded base absorbs more light
 // than the distal part. Integrate only real lights behind the surface.
 #if NUM_DIR_LIGHTS > 0
 {
  vec2 uv=registeredCarp.xy;
  float shaft=step(3.5,registeredCarp.w);
  float reach=clamp((uv.x*4096.-784.)/1216.,0.,1.);
  float distanceThrough=mix(1.53,.47,reach)+.93*shaft;
  vec3 P=-vViewPosition;
  vec3 T=dFdx(P)*dFdy(uv.y)-dFdy(P)*dFdx(uv.y);
  T/=max(1e-9,length(T));
  vec3 V=normalize(vViewPosition);
  float grazing=abs(dot(normal,V));
  float visibility=smoothstep(.06,.42,grazing);
  vec3 tint=sqrt(max(diffuseColor.rgb,vec3(0.)));
  vec3 absorb=(vec3(1.09,1.21,1.38)-.93*tint)*distanceThrough;
  vec3 through=vec3(0.),film=vec3(0.);
  for(int fi=0;fi<NUM_DIR_LIGHTS;fi++){
   vec3 L=directionalLights[fi].direction;
   float incident=dot(normal,L);
   vec3 colour=directionalLights[fi].color;
   float path=1./max(.29,.53*grazing+.47*abs(incident));
   through+=colour*max(0.,-incident)*exp(-absorb*path);
   vec3 H=V+L;
   H/=max(length(H),1e-6);
   float axial=dot(T,H);
   film+=colour*max(0.,incident)*exp(-62.*axial*axial)*pow(max(0.,dot(normal,H)),12.);
  }
  #ifdef CARP_ORIGINAL
   outgoingLight+=visibility*registeredCarp.z*(.094*tint*through+(.013+.018*shaft)*film);
  #else
   outgoingLight+=visibility*registeredCarp.z*(.077*tint*through+(.018+.012*shaft)*film);
  #endif
 }
 #endif
 // Scattered fill through paired webs. A dark ground plane gives a
 // strong difference between diffuse sky and ground irradiance.

 #if defined(CARP_FAN) && defined(CARP_PRECISION) && NUM_HEMI_LIGHTS > 0
 {
  vec3 sky=hemisphereLights[0].skyColor;
  vec3 bed=hemisphereLights[0].groundColor;
  const vec3 luma=vec3(.2126,.7152,.0722);
  float ratio=dot(bed,luma)/max(.0001,dot(sky,luma));
  float lowFill=1.-smoothstep(.44,.76,ratio);
  float paired=step(4.5,coatZone)*(1.-step(6.5,coatZone));
  float shadow=1.-smoothstep(.017,.095,dot(outgoingLight,luma));
  float reach=clamp((registeredCarp.x*4096.-784.)/1216.,0.,1.);
  float shaft=step(3.5,registeredCarp.w);
  float web=(.038+.029*reach)*mix(1.,.74,shaft);
  vec3 tissue=max(material.diffuseColor,.44*surveyPrinted.a*surveyPrinted.rgb);
  vec3 scatter=sqrt(clamp(tissue,vec3(0.),vec3(.19)));
  outgoingLight+=paired*shadow*lowFill*web*(bed+.77*sky)*scatter;
 }
 #endif
`;

function bind(m:T.MeshPhysicalMaterial,map:T.Texture,flank:boolean,thin:boolean,legacy:boolean,zone:number|undefined,fields?:Fields){
 const prev=m.onBeforeCompile,key=m.customProgramCacheKey();
 const ref=zone?fields:undefined;
 m.customProgramCacheKey=()=>key+"-refracted-carp-8-"+Number(flank)+"-"+Number(thin)+"-"+Number(legacy)+"-"+(ref?ref.near?"spread":"fold":"chart")+
  (ref?.reverse?ref.arched?"-arch":"-pair":"");
 m.onBeforeCompile=function(s,r){
  prev.call(this,s,r);
  if(!s.uniforms.benchData)return;
  const v="varying vec4 registeredCarp;\n",anchor="#include <begin_vertex>",hook="#include <lights_physical_fragment>";
  s.uniforms.carpSkin={value:map};
  if(ref&&zone)applyPlate(s,ref,zone);
  const def=(legacy?"#define CARP_ORIGINAL\n":"")+
   (flank?"#define CARP_BELT\nvarying vec3 beltUV;\n":thin&&!legacy?"#define CARP_FAN\n":"");
  const input=flank?"attribute vec3 carpBelt;\n":"";
  const assign=flank?"beltUV=carpBelt;\n":"";
  s.vertexShader=def+input+v+"attribute vec4 carpChart;\n"+s.vertexShader.replace(anchor,anchor+"\nregisteredCarp=carpChart;\n"+assign);
  if(thin){
   const frag="#include <opaque_fragment>";
   s.fragmentShader=s.fragmentShader.replace(frag,membrane+"\n"+frag);
  }
  s.fragmentShader=def+v+"uniform sampler2D carpSkin;\n"+s.fragmentShader.replace(hook,layer+"\n"+hook+"\n"+finishField);
 };
 m.needsUpdate=true;
}

function page(image:CarpPixels){
 if(image.width!==width||image.height!==height||image.data.byteLength!==4*width*height)throw Error("Invalid carp chart");
 return rawTexture(image);
}
function rawTexture(image:CarpPixels){
 const tex=new T.DataTexture(image.data,image.width,image.height,T.RGBAFormat);
 tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
 tex.anisotropy=8;tex.needsUpdate=true;
 return tex;
}

export function mountCarpMap(surfaces:readonly Surface[],image:CarpPixels,tex=page(image),legacy=false,fields?:Fields){
 for(const {id,geometry:g,material:m,face} of surfaces){
  if(!id||face||!(m instanceof T.MeshPhysicalMaterial)||m.userData.lining||m.userData.cutSurface)continue;
  const attr=carpCoordinates(id,g,legacy);
  if(!attr)continue;
  g.setAttribute("carpChart",attr);
  const belt=flankCoordinates(id,g);
  if(belt)g.setAttribute("carpBelt",belt);
  const base=g.attributes.color;
  if(base?.itemSize===4&&base.count===attr.count&&m.vertexColors){
   const c=base.clone();
   // The CPU renderer has no fragment shader. Give it corresponding
   // sample colours without altering cavity vertices, topology or AO.
   for(let i=0;i<c.count;i++){
    const field=belt?.getZ(i)??0;
    const amount=lerp(attr.getZ(i),.993,field);
    if(amount<=0)continue;
    const sample=(a:T.BufferAttribute)=>4*(clamp(round(a.getY(i)*height-.5),0,height-1)*width+clamp(round(a.getX(i)*width-.5),0,width-1));
    const off=sample(attr),skin=belt?sample(belt):off;
    const gain=attr.getW(i)===4?.874:.97;
    const channel=(k:number,value:number,tint:number)=>{
     const raw=lerp(channels[image.data[off+k]],channels[image.data[skin+k]],field);
     return lerp(value,raw*gain/max(.001,tint),amount);
    };
    c.setXYZ(i,channel(0,base.getX(i),m.color.r),channel(1,base.getY(i),m.color.g),channel(2,base.getZ(i),m.color.b));
   }
   g.setAttribute("color",c);
  }
  if(id==="fish-wall"||id==="fish-body"||id==="fish-operculum"){
   m.clearcoat=.137;m.clearcoatRoughness=.316;m.specularIntensity=.322;
  }else if(fins.includes(id)){
   m.clearcoat=.118;m.clearcoatRoughness=.424;m.specularIntensity=.26;
  }else if(id==="fish-eye"){
   m.clearcoat=legacy?.19:.208;m.clearcoatRoughness=legacy?.168:.24;m.specularIntensity=legacy?.341:.317;
  }
  const zone=regionFor(id);
  if(zone&&fields)g.setAttribute("carpSeed",g.attributes.normal.clone());
  bind(m,tex,!!belt,fins.includes(id),legacy,zone,fields);
 }
 return tex;
}

// A deck and the comparison viewer may have different WebGL contexts.
// Give each its own disposable texture handle, with one shared source of
// pixels (48 MiB). Three also reuses the allocation within a renderer.
// Cancelling the viewer must not abort the tray's in-flight read.
type Sheet={image:CarpPixels; texture:T.DataTexture};
type Supply={controller:AbortController; count:number; decoded:Promise<Sheet>};
export class CarpSheet{
 private supply?:Supply;
 constructor(private readonly read=(signal:AbortSignal)=>decodeCarp(carpRecord.flank,signal),private readonly build=page){}
 async acquire(signal:AbortSignal):Promise<Sheet>{
  signal.throwIfAborted();
  if(!this.supply){
   const controller=new AbortController();
   const decoded=this.read(controller.signal).then(image=>{
    controller.signal.throwIfAborted();
    return {image,texture:this.build(image)};
   });
   this.supply={controller,count:0,decoded};
  }
  const stock=this.supply;
  ++stock.count;
  let returned=false;
  const release=()=>{
   if(returned)return;
   returned=true;signal.removeEventListener("abort",release);
   if(--stock.count===0){
    if(this.supply===stock)this.supply=undefined;
    stock.controller.abort();
   }
  };
  signal.addEventListener("abort",release,{once:true});
  try{
   const source=await stock.decoded;
   signal.throwIfAborted();
   const texture=source.texture.clone();
   const dispose=()=>{
    texture.removeEventListener("dispose",dispose);
    release();
   };
   texture.addEventListener("dispose",dispose);
   return {image:source.image,texture};
  }catch(error){
   release();throw error;
  }
 }
}

const stock=new CarpSheet();
// Rest-space patches are shared by the experiment and its comparison
// window. The camera being measured cannot choose or replace a patch.
function patch(take:"detail"|"broadside"){
 return new CarpSheet(async signal=>{
  const image=await decodeCarp(carpRecord[take],signal);
  signal.throwIfAborted();
  return fieldImage(take,image);
 },rawTexture);
}
const sideStock=patch("broadside"),nearStock=patch("detail");
// Two whole-specimen images share a mip chain. The unused studio
// margins keep the two rows separate over the range of visible scales.
const pairStock=new CarpSheet(async signal=>{
 const front=fieldImage("broadside",await decodeCarp(carpRecord.broadside,signal));
 const rear=fieldImage("reverse",await decodeCarp(carpRecord.reverse,signal));
 signal.throwIfAborted();
 const data=new Uint8Array(front.data.length+rear.data.length);
 data.set(front.data);data.set(rear.data,front.data.length);
 return {data,width:front.width,height:front.height+rear.height};
},rawTexture);
const firstSheet=new CarpSheet(signal=>decodeCarp(carpRecord.legacy,signal));
export async function surveyCarp(surfaces:readonly Surface[],signal:AbortSignal,revision:0|1|2|3|4=3,folded=false,compact=false,arched=false){
 if(typeof createImageBitmap!=="function"||typeof document==="undefined")return;
 const supply=revision===1?firstSheet:stock;
 const measured=revision>=3&&!compact;
 const reverse=revision===4&&measured&&surfaces.every(({id,geometry:g})=>!id||!regionFor(id)||
  g.hasAttribute("carpMate")&&g.hasAttribute("carpMateAxis"));
 const [sheet,wide,close]=await Promise.all([
  supply.acquire(signal).catch(()=>undefined),
  measured?(reverse?pairStock:sideStock).acquire(signal).catch(()=>undefined):undefined,
  measured&&!folded?nearStock.acquire(signal).catch(()=>undefined):undefined
 ]);
 let released=false;
 const release=()=>{
  if(released)return;
  released=true;wide?.texture.dispose();close?.texture.dispose();
 };
 if(!sheet||signal.aborted){
  release();sheet?.texture.dispose();signal.throwIfAborted();return;
 }
 try{
  const fields=wide&&(folded||close)?{
   side:wide.texture,near:close?.texture,reverse,arched,visibility:restVisibility(surfaces,!folded,reverse,arched)
  }:undefined;
  if(fields){
   const drop=()=>{
    sheet.texture.removeEventListener("dispose",drop);
    fields.visibility.dispose();release();
   };
   sheet.texture.addEventListener("dispose",drop);
  }else release();
  return mountCarpMap(surfaces,sheet.image,sheet.texture,revision===1,fields);
 }catch(error){
  sheet.texture.dispose();release();throw error;
 }
}
