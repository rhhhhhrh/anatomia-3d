import * as T from "three";
import {reversePlate} from "./carpBodyPlate";
import {filletTint} from "./carpMuscle";

// Opt in only when BenchFinish installs the current flank material.
// Nothing is attached to the intact mesh or to historical deck materials.
type Reader=(x:number,y:number,z:number,at?:T.Vector2)=>number;
const lookup=new WeakMap<T.BufferGeometry,Reader>();
function plateChart(m:T.Material,reverse=false){
 const state={
  reverse,
  data:{value:null as T.DataTexture|null},
  frame:{value:new T.Vector4(0,0,0,0)},
  range:{value:new T.Vector2(0,0)},
  source:undefined as T.BufferGeometry|undefined
 };
 m.addEventListener("dispose",()=>{
  state.data.value?.dispose();
  state.data.value=null;
  state.source=undefined;
  wallCoats.delete(m);
 });
 wallCoats.set(m,state);
 return state;
}
const wallCoats=new WeakMap<T.Material,ReturnType<typeof plateChart>>();

// flankDepth builds the plate as two regular 133 x 51 grids, followed
// by scale shells. Index the actual front triangles, not the raised scales
// or the return. Projection remains in native plate coordinates.
function outerWall(source:T.BufferGeometry):Reader|undefined{
 const old=lookup.get(source);
 if(old)return old;
 const p=source.attributes.position,faces=source.index?.array;
 const layer=133*51;
 if(!faces||!p||p.count<2*layer)return;
 let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
 for(let i=0;i<layer;i++){
  xmin=Math.min(xmin,p.getX(i));xmax=Math.max(xmax,p.getX(i));
  ymin=Math.min(ymin,p.getY(i));ymax=Math.max(ymax,p.getY(i));
 }
 if(!(xmax>xmin&&ymax>ymin))return;
 const nx=64,ny=32,sx=nx/(xmax-xmin),sy=ny/(ymax-ymin);
 const bx=(x:number)=>Math.max(0,Math.min(nx-1,Math.floor((x-xmin)*sx)));
 const by=(y:number)=>Math.max(0,Math.min(ny-1,Math.floor((y-ymin)*sy)));
 const start=new Uint32Array(nx*ny+1);
 const bins=(dst?:Uint32Array)=>{
  const head=dst?start.slice():start;
  let count=0;
  for(let j=0;j<faces.length;j+=3){
   const a=faces[j],b=faces[j+1],c=faces[j+2];
   if(a>=layer||b>=layer||c>=layer)continue;
   ++count;
   const x0=bx(Math.min(p.getX(a),p.getX(b),p.getX(c))-.0001);
   const x1=bx(Math.max(p.getX(a),p.getX(b),p.getX(c))+.0001);
   const y0=by(Math.min(p.getY(a),p.getY(b),p.getY(c))-.0001);
   const y1=by(Math.max(p.getY(a),p.getY(b),p.getY(c))+.0001);
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const k=x+y*nx;
    if(dst)dst[head[k]++]=j;
    else start[k+1]++;
   }
  }
  return count;
 };
 if(bins()!==2*132*50)return;
 for(let k=1;k<start.length;k++)start[k]+=start[k-1];
 const refs=new Uint32Array(start[nx*ny]);bins(refs);
 const read=(x:number,y:number,z:number,at?:T.Vector2)=>{
  const k=bx(x)+nx*by(y);
  for(let r=start[k];r<start[k+1];r++){
   const j=refs[r],a=faces[j],b=faces[j+1],c=faces[j+2];
   const X=p.getX(a),Y=p.getY(a),Z=p.getZ(a);
   const ux=p.getX(b)-X,uy=p.getY(b)-Y,vx=p.getX(c)-X,vy=p.getY(c)-Y;
   const det=ux*vy-uy*vx;
   if(Math.abs(det)<1.e-10)continue;
   const s=((x-X)*vy-(y-Y)*vx)/det,t=(ux*(y-Y)-uy*(x-X))/det;
   if(s<-.0001||t<-.0001||s+t>1.0001)continue;
   const uz=p.getZ(b)-Z,vz=p.getZ(c)-Z;
   const cos=Math.abs(det)/Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,det);
   const top=Z+s*uz+t*vz;
   if(at)at.set(top,cos);
   return Math.max(0,(top-z)*cos);
  }
  return -1;
 };
 lookup.set(source,read);
 return read;
}

// A plane almost parallel to the flank may have every triangle vertex
// on the plate, yet pass through several units of muscle in its interior.
// Store the intact surface once and query it at each rest-space fragment.
// RG = normalized height in 16 bits, B = projected normal, A = support.
// No image, pigment or view information is added to this chart.
export function carpSectionDepth(source:T.BufferGeometry,cap:T.BufferGeometry,material:T.Material){
 const state=wallCoats.get(material);
 if(!state||state.source===source||!state.reverse&&!cap.attributes.flankTissue)return;
 // Materials belong to one mounted specimen. Never reuse its frame
 // with an unrelated plate, for example after an invalid source swap.
 if(state.source){
  state.frame.value.set(0,0,0,0);
  return;
 }
 state.source=source;
 if(state.reverse){
  // A source uses one cap convention throughout its lifetime. Normal
  // layered caps carry flankTissue. A separate body-only preview may
  // omit it and is then treated as muscle, never as a scale texture.
  state.range.value.x=cap.attributes.flankTissue?0:1;
  const plate=reversePlate(source);
  if(plate){
   state.frame.value.copy(plate.frame);
   state.data.value=plate.map;
  }
  return;
 }
 const read=outerWall(source);
 if(!read)return;
 const p=source.attributes.position,at=new T.Vector2();
 const bounds=new T.Box3(),q=new T.Vector3();
 for(let i=0;i<133*51;i++)bounds.expandByPoint(q.fromBufferAttribute(p,i));
 const {min,max}=bounds;
 const w=256,h=128,bytes=new Uint8Array(w*h*4);
 const dx=(max.x-min.x)/(w-2),dy=(max.y-min.y)/(h-2);
 const lowX=min.x-dx,lowY=min.y-dy,span=max.z-min.z;
 if(!(dx>0&&dy>0&&span>0))return;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const x=lowX+(i+.5)*dx,y=lowY+(j+.5)*dy;
  if(read(x,y,min.z,at)<0)continue;
  const k=(j*w+i)*4;
  const code=Math.round(65535*T.MathUtils.clamp((at.x-min.z)/span,0,1));
  bytes[k]=code>>>8;bytes[k+1]=code&255;
  bytes[k+2]=Math.round(255*at.y);bytes[k+3]=255;
 }
 const map=new T.DataTexture(bytes,w,h,T.RGBAFormat);
 map.minFilter=map.magFilter=T.LinearFilter;
 map.generateMipmaps=false;map.needsUpdate=true;
 state.frame.value.set(lowX,lowY,1/(w*dx),1/(h*dy));
 state.range.value.set(min.z,span);
 state.data.value=map;
}

// Reverse wall depth is read in the specimen's mounting frame.
// A fragment needs both a valid exterior and a valid cavity return.
// Restrict the superficial film to the first part of that interval.
const rearChart=/* glsl */`
   vec2 rearUV=(loc.xy-carpPlateFrame.xy)*carpPlateFrame.zw;
   vec4 rearMap=texture(carpPlateDepth,rearUV);
   vec3 pairZ=rearMap.rgb/max(.001,rearMap.a);
   float quality=smoothstep(.23,.88,rearMap.a)*step(.000001,carpPlateFrame.z);
   float rise=(loc.z-pairZ.x)*pairZ.z;
   float bed=max(0.,rise);
   float thickness=max(.27,(pairZ.y-pairZ.x)*pairZ.z);
   float distanceIn=rise/thickness;
   float outerSkin=quality*smoothstep(-.089,-.027,rise)*(1.-smoothstep(.20,.47,distanceIn));
   float under=k*outerSkin;
   float rearReturn=k*quality*smoothstep(.683,.976,distanceIn)*(1.-smoothstep(1.016,1.14,distanceIn));
   // Alleviate the generic light lining on deep or unregistered cuts.
   // Keep the scale cap itself independent of the muscle chart.
   rearLining=k*(1.-outerSkin);
`;

// shadeRecess runs immediately after the film. Remove only its mouth
// tint when a newly exposed fragment belongs to the inside. Preserve
// the full aperture-dependent energy loss and moving light response.
const rearRecess=/* glsl */`
  float rearTintWeight=.39*bankLining*bankWet;
  vec3 tinted=mix(rearPigment,bankFiberTint,rearTintWeight);
  float rejectLip=rearLining*bankLive;
  material.diffuseColor*=mix(vec3(1.),rearPigment/max(vec3(.00001),tinted),rejectLip);
  material.roughness=min(1.,material.roughness+.069*bankLining*rejectLip);
`;

const chart=/* glsl */`
   vec2 plateUV=(loc.xy-carpPlateFrame.xy)*carpPlateFrame.zw;
   vec4 probe=texture(carpPlateDepth,plateUV);
   float support=max(.001,probe.a);
   float z0=carpPlateRange.x+carpPlateRange.y*
     dot(probe.rg,vec2(256./257.,1./257.))/support;
   float bed=max(0.,(z0-loc.z)*probe.b/support);
   float under=k*smoothstep(.23,.86,probe.a)*step(.000001,carpPlateFrame.z);
`;

// The v4 flank, its section surfaces and the return share one volume.
// Fillet and layer colours still come from carpMuscle / scaleSection.
// Curvature, seam widths and film slopes are illustrative, not measured
// histology, optical constants or dimensions of the individual fish.
const field=/* glsl */`
 // A periodic smooth strip. Increasing its radius with the pixel
 // footprint preserves the integral (r). Fade unresolved lines to their
 // mean. y gives the signed downhill profile for the surface normal.
 vec2 carpStrip(float phase,float r,float footprint){
  float w=min(.475,sqrt(r*r+.31*footprint*footprint));
  float x=clamp((fract(phase+.5)-.5)/w,-1.,1.);
  float resolved=1.-smoothstep(.155,.59,footprint);
  float h=r/w;
  return vec2(mix(r,h*(1.-smoothstep(0.,1.,abs(x))),resolved),
              4.*x*(1.-abs(x))*h*h*resolved);
 }
 // ax and ay measure current view-space travel in specimen units.
 // Solve both tangent constraints. Bound the result for grazing slivers.
 vec3 carpLift(vec2 slope,vec3 ax,vec3 ay,vec3 n){
  vec3 a=cross(ay,n),b=cross(n,ax);
  float det=dot(ax,a);
  vec3 face=cross(ax,ay);
  float safe=max(1.e-18,max(det*det,.036*dot(face,face)));
  vec3 tilt=(slope.x*a+slope.y*b)*(det/safe);
  return tilt*inversesqrt(1.+16.*dot(tilt,tilt));
 }
`;

export function carpSectionFilm(m:T.MeshPhysicalMaterial,id:string,cut:boolean){
 const previous=m.onBeforeCompile,key=m.customProgramCacheKey(),blocks=id==="fish-muscle";
 const lamina=cut&&id==="fish-wall";
 const rear=cut&&id==="fish-body";
 const depth=lamina||rear?plateChart(m,rear):undefined;
 // SpecimenDeck also installs shadeRecess for every cut material.
 const seat=cut?"slitSeat":"vec4(0.,0.,0.,-1.)";
 m.customProgramCacheKey=()=>key+"-carp-section-v4-3f-"+Number(blocks)+"-"+Number(lamina)+"-"+Number(cut)+(rear?"-body-1":"");
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  if(depth){
   s.uniforms.carpPlateDepth=depth.data;
   s.uniforms.carpPlateFrame=depth.frame;
   s.uniforms.carpPlateRange=depth.range;
   if(rear){
    s.uniforms.carpBodyBase={value:filletTint()};
    s.fragmentShader="uniform vec3 carpBodyBase;\n"+s.fragmentShader;
   }
   s.fragmentShader="uniform highp sampler2D carpPlateDepth;\n"+
     "uniform vec4 carpPlateFrame; uniform vec2 carpPlateRange;\n"+s.fragmentShader;
  }
  const varying="varying float myotome;\n",begin="#include <begin_vertex>";
  s.vertexShader=varying+(blocks?"":"attribute float flankTissue;\n")+
   s.vertexShader.replace(begin,begin+"\nmyotome="+(blocks?"1.":"flankTissue")+";\n");
  const hook="#include <lights_physical_fragment>";
  s.fragmentShader=varying+field+s.fragmentShader.replace(hook,/* glsl */`
  vec3 carpCoat=vec3(0.);${rear?" float rearLining=0.; vec3 rearPigment=vec3(0.);":""}
  {
   float k=clamp(myotome,0.,1.);${rear?" if(carpPlateRange.x>.5){ k=1.; diffuseColor.rgb=carpBodyBase; }":""}
   vec3 loc=labCoord;
   vec4 aperture=${seat};
   float localCut=step(0.,aperture.w);
   float tip=localCut*smoothstep(.73,.991,abs(aperture.x));
   ${lamina?chart:rear?rearChart:"float bed=0.; float under=0.;"}
   float lip=localCut*(1.-smoothstep(.033,.217,aperture.z))${rear?"*outerSkin":""};
   float deep=localCut*smoothstep(.42,.986,aperture.z);
   // Break the straight return into nested, oblique muscle segments.
   // The chevron field and the branching light seams share a native
   // frame, including on the opposite face of a newly opened slit.
   float course=8.15+5.63*(1.-smoothstep(-101.,-73.,loc.x))
    +1.67*(1.-smoothstep(-72.,-22.,loc.x))-2.25*smoothstep(1.,49.,loc.x)
    -10.4*smoothstep(37.,139.,loc.x);
   float rel=loc.y-course;
   float taper=1.-.42*smoothstep(-87.,115.,loc.x);
   float flank=32.1-25.3*smoothstep(0.,142.,loc.x)-5.21*(1.-smoothstep(-120.,-70.,loc.x));
   float depth=abs(loc.z)/max(flank,5.);
   // Avoid body/fine/pore in the phase: their coordinates depend on
   // the individual part's centroid, size and fibre direction.
   vec4 bands=texture(benchData,loc*vec3(.013,.022,.042));
   vec4 strata=texture(benchData,loc*vec3(.038,.054,.093)+.048*(bands.bgr-.5));
   float bend=rel+.108*loc.z+.56*(strata.r-.5)+.49*(bands.b-.5);
   float sweep=sqrt(2.57+bend*bend);
   float arc=6.43*sin(sweep*.109-.629)-.294*sweep;
   float fold=loc.x+arc*taper-.25*loc.z+.58*sin(.174*loc.x-.058*loc.z);
   // Interpolate offsets in the continuous folded chart, never by the
   // piece ID, camera or opening. Both walls sample the same warped sheet.
   float rack=.0867*fold+.234*sin(.056*loc.x+.28);
   vec2 station=floor(rack)+vec2(0.,1.);
   vec2 bias=.64*sin(2.37*station+.39)+.36*sin(3.86*station-.91);
   float r=fract(rack);
   float slip=mix(bias.x,bias.y,r*r*(3.-2.*r));
   float phase=rack+.154*slip+.11*(strata.r-.5)+.18*(bands.r-.5)
    +.092*sin(.256*loc.z+.14*bend)-.021*(abs(loc.z)-flank)*(.74+.26*sin(.052*loc.x+.097*rel));
   // Local curvature is correlated between septa and their bundles.
   // Keep both walls and every return in one 3-D material chart.
   float flex=sin(.193*fold+.31*bend-.367*loc.z+1.71*(strata.b-.5));
   float swell=.107*(strata.b-.5)+.046*flex*(.79+.39*slip);
   phase+=swell;
   vec2 dp=vec2(dFdx(phase),dFdy(phase));
   float fw=length(dp);
   // A narrow sheet can broaden, fork, then merge into the same surface.
   float fan=smoothstep(-.46,.83,sin(.235*bend+.31*loc.z+.142*fold)+.63*(strata.r-.5));
   float bond=clamp(.51+.34*slip+.65*(strata.b-.5)+.34*(bands.r-.5),.05,.97);
   float junction=clamp(.51+.93*(strata.r-.5)+.82*(bands.b-.5)+.156*flex,.09,.98);
   float width=.009+.024*bond+.012*junction+.007*fan;
   vec2 septum=carpStrip(phase,width,fw);
   float branchPhase=phase-(.096+.061*junction)*fan-.045*fan*(bands.b-.5);
   vec2 db=vec2(dFdx(branchPhase),dFdy(branchPhase));
   vec2 branch=fan*carpStrip(branchPhase,.48*width,length(db));
   float shadeLine=carpStrip(phase+.034,.096,fw).x;

   // Longitudinal bundles bend with the flank. Reserve the cellular
   // distance channel for weak breakup, not a printed polygon outline.
   // The thread field fans around a septum and bends along its
   // neighbourhood. The second displacement varies over shorter runs.
   float braid=.344*(strata.r-.5)-.256*(strata.b-.5)
    +.124*sin(.773*fold+.178*loc.z+.97*flex+2.14*(bands.b-.5));
   float turn=.311*sin(.417*fold+.118*loc.z+.85*flex)*(.51+.74*junction);
   float strandY=rel+.117*loc.z+.52*sin(.133*fold)+.38*(strata.r-.5)
    +turn+.37*(strata.b-.5)+.121*flex+braid;
   float strandZ=loc.z-.116*loc.y+.48*sin(.095*loc.x+.083*bend)
    -.47*turn+.324*(bands.r-.5)-.169*flex-.48*braid;
   vec3 warp=vec3(.047*loc.x,.224*strandY,.264*strandZ);
   warp.yz+=.074*(bands.rb-.5)+.052*(strata.br-.5);
   vec4 fibre=texture(benchData,warp);
   float thread=clamp(1.21*(fibre.r-.5)+.56*(fibre.b-.5)+.093*(fibre.g-.5),-.5,.5);
   float sheet=bend/(17.7*taper+3.8)+.114*sin(.062*loc.x-.018*loc.y)
    +.03*loc.z+.085*(fibre.r-.5)+.103*(bands.b-.5);
   vec2 ds=vec2(dFdx(sheet),dFdy(sheet));
   vec2 connective=carpStrip(sheet,.039,length(ds));
   float sheath=.827*strandY-.643*strandZ+.026*loc.x+.423*(fibre.r-.5)
    +.258*(bands.r-.5)+.192*sin(.158*fold+.43*strandZ)+.225*(fibre.b-.5);
   vec2 dyarn=vec2(dFdx(sheath),dFdy(sheath));
   float resolve=1.-smoothstep(.135,.48,length(dyarn));
   float rope=smoothstep(.26,.68,.52*fibre.b+.19*strata.r+.29*fibre.r);
   float bundle=resolve*sin(6.2832*sheath)*(.21+.79*rope);
   vec3 filament=vec3(.073*loc.x,.52*strandY,.68*strandZ)+.104*fibre.rbr+.056*strata.brr;
   vec4 fineThread=texture(benchData,filament);
   float furrow=(.88*(fineThread.b-.5)+.55*(fineThread.r-.5))*(1.-smoothstep(.062,.27,length(fwidth(filament))));
   float silk=clamp(.43+.51*thread+.37*(bands.b-.5)+.29*furrow+.16*bond,.08,.86);
   float cord=resolve*sin(3.871*sheath+2.87*(strata.r-.5)+.321*fold)*(.66-.46*rope);
   float shade=1.+.48*thread+.337*(fibre.b-.5)+.195*(strata.b-.5)+.113*bundle
    -(.073+.124*junction)*shadeLine+.71*furrow+.112*cord;
   float dark=(1.-smoothstep(1.12,9.37,abs(rel+1.56*(bands.g-.5))))*smoothstep(.64,.99,depth);
   vec3 wet=diffuseColor.rgb*max(.49,shade)*mix(vec3(1.),vec3(.856,.686,.726),dark);
   wet*=mix(vec3(.844,.74,.786),vec3(1.09,1.171,1.105),.57*strata.r+.43*bands.b);
   // Illustrate a transition over roughly one specimen unit.
   // Use actual native distance to the plate. A constant fraction
   // of the aperture depth misses the upper side of an oblique cut.
   float reach=.847+.31*strata.r+.19*fibre.b+.086*flex;
   ${rear?"reach=min(reach,.392*thickness); ":""}float skin=bed/max(.3,reach);
   float feather=clamp(fwidth(skin),.012,.52);
   float subcutis=under*(1.-smoothstep(.304,1.+feather,skin));
   float foldEdge=under*(1.-smoothstep(.0,.39+feather,abs(skin-.83)));
   float veil=(1.-.71*tip)*(1.-.56*max(subcutis,.63*lip))${rear?"*(1.-.27*rearReturn)":""};
   float filamentMask=veil*max(.43*connective.x,max((.32+.17*bond+.32*junction)*septum.x,(.19+.28*rope)*branch.x));
   wet=mix(wet,mix(vec3(.41,.323,.293),vec3(.76,.652,.548),fibre.b),silk*filamentMask);
   vec3 lining=mix(vec3(.334,.242,.242),vec3(.63,.549,.477),.41+.51*rope);
   wet=mix(wet,lining,subcutis*(.194+.158*junction+.089*thread));
   wet*=1.-.041*foldEdge;${rear?" wet=mix(wet,diffuseColor.rgb,.18*rearReturn);":""}
   diffuseColor.rgb=mix(diffuseColor.rgb,wet,k);${rear?" rearPigment=diffuseColor.rgb;":""}

   vec4 gradient=texture(benchSlope,warp);
   vec3 g=gradient.xyz-.5;
   vec2 grainSlope=vec2(dot(g,dFdx(warp)),dot(g,dFdy(warp)))/.259;
   vec2 rim=vec2(dFdx(skin),dFdy(skin));
   vec2 slope=.593*grainSlope+veil*(1.18*septum.y*dp+.33*branch.y*db
    +.41*connective.y*ds)+(.059*bundle+.236*furrow+.047*cord)*dyarn
    +.069*foldEdge*rim/(1.+dot(rim,rim));
   float lamina=${lamina||rear?"1.":"0."}*(1.-k);
   float invScale=max(.00001,length(normalMatrix[0]));
   vec3 ax=-dFdx(vViewPosition)*invScale,ay=-dFdy(vViewPosition)*invScale;
   vec3 tilt=carpLift(k*slope+lamina*.112*grainSlope,ax,ay,normal);
   normal=normalize(normal+tilt);
   float variance=max(0.,.25*gradient.w-dot(g,g));
   float damp=clamp(.53+.93*(fibre.b-.5)+.91*(bands.r-.5)+.26*filamentMask+.13*subcutis${rear?"+.082*rearReturn":""},.09,.98);
   float micro=clamp(.412+.11*thread-.056*filamentMask-.08*furrow+.21*sqrt(variance)-.072*damp,.245,.572);
   roughnessFactor=mix(roughnessFactor,micro,k);
   roughnessFactor=mix(roughnessFactor,.454+.056*(bands.b-.5),lamina);
   #ifdef USE_CLEARCOAT
    // A wet film follows undulating fibre bundles in the native chart.
    // Differentiate the smooth course first. Both shoulders of the
    // meniscus then taper out continuously, including below pixel scale.
    float rivulet=.487*strandY-.535*strandZ+.092*loc.x
     +.311*(strata.b-.5)+.265*(bands.r-.5)+.174*sin(.197*fold+.286*strandY)
     +.15*(fibre.r-.5)+.193*(fibre.b-.5)-.21*turn-.23*braid;
    vec2 flow=vec2(dFdx(rivulet),dFdy(rivulet));
    float span=length(flow);
    float film=smoothstep(.259,.754,.386*fibre.b+.31*strata.b+.304*bands.r+.41*thread+.071*subcutis);
    float sheenPatch=smoothstep(.258,.7,.48*strata.r+.37*fibre.r+.15*bands.b+.144*flex);
    vec2 shoulder=carpStrip(rivulet,.106+.092*film+.047*sheenPatch,span);
    float coverage=(k+.42*lamina)*(1.-.78*tip)*(1.-.34*deep)${rear?"*(1.-.22*rearReturn)":""};
    vec2 lens=(.467+1.23*film+.264*sheenPatch)*shoulder.y*flow+.46*grainSlope+(.064*bundle+.051*cord)*dyarn+.068*foldEdge*rim/(1.+dot(rim,rim));
    vec3 crest=6.*carpLift(lens/6.,ax,ay,clearcoatNormal);
    clearcoatNormal=normalize(clearcoatNormal+.59*tilt+coverage*crest);
    // Suppress the microfacets hidden at grazing angles. Three's
    // Fresnel layer otherwise removes the colour below a back-facing
    // perturbed normal even when the film catches no lamp at all.
    float visibleFilm=smoothstep(.08,.46,dot(clearcoatNormal,normalize(vViewPosition)));
    float gloss=film*(.48+.35*shoulder.x+.17*sheenPatch);
    carpCoat=vec3(coverage,mix(.062,.343+.202*damp+.249*gloss,visibleFilm),
     .336-.048*damp-.067*gloss+.021*(1.-sheenPatch)+.085*sqrt(variance)+.069*smoothstep(.17,.52,span));
   #endif
  }
  `+hook+/* glsl */`
  ${rear?rearRecess:""}#ifdef USE_CLEARCOAT
   // Keep the deck's moving lamps, occlusion, Fresnel and environment.
   // shadeRecess installs the aperture terms immediately before this.
   material.clearcoat=mix(material.clearcoat,carpCoat.y,carpCoat.x);
   material.clearcoatRoughness=mix(material.clearcoatRoughness,
    clamp(carpCoat.z+geometryRoughness,.204,.66),carpCoat.x);
  #endif
  `);
 };
}
