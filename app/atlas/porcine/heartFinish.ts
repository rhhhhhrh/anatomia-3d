import * as T from "three";
import {heartCavities,heartVessels} from "../dissection";
import {heartLobes} from "../heartLobes";
import {mottle} from "./eyeFinish";
import {heartCut,heartClose,heartTooth,heartFilm} from "./heartCut";
import {heartShadow} from "./heartShadow";

const {smoothstep:smooth,lerp:mix}=T.MathUtils;
const muscle=new T.Color(0x6a302e),pale=new T.Color(0xcaa276);
const V=T.Vector3;
const cache=new WeakMap<T.Group,ReturnType<typeof vesselWash>>();

// Integrate the area of the four existing vessel meshes in their shared
// original frame. A broad, compact filter softens the transition beside the
// narrow epicardial contact already in the mesh. No centreline is invented.
// The grid is CPU-only and lasts at most as long as the intact specimen.
function vesselWash(whole:T.Group){
 const vessels=whole.children.filter((m):m is T.Mesh=>
  m instanceof T.Mesh&&heartVessels.includes(m.userData.id));
 if(!vessels.length)return ()=>0;
 const bounds=new T.Box3(),size=new V();
 for(const m of vessels){
  if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
  bounds.union(m.geometry.boundingBox!);
 }
 bounds.getSize(size);
 const pitch=Math.max(size.x,size.y,size.z)/43;
 if(!(pitch>0&&Number.isFinite(pitch)))return ()=>0;
 const n=56,nn=n*n,origin=bounds.min.clone().addScalar(-6*pitch);
 let grid=new Float32Array(n*nn),scratch=new Float32Array(grid.length);
 const a=new V(),b=new V(),c=new V(),u=new V(),v=new V();
 for(const m of vessels){
  const p=m.geometry.attributes.position,index=m.geometry.index;
  const count=index?.count??p.count;
  for(let i=0;i+2<count;i+=3){
   a.fromBufferAttribute(p,index?index.getX(i):i);
   b.fromBufferAttribute(p,index?index.getX(i+1):i+1);
   c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
   const area=.5*u.subVectors(b,a).cross(v.subVectors(c,a)).length()/(pitch*pitch);
   const center=a.add(b).add(c).multiplyScalar(1/3).sub(origin).divideScalar(pitch);
   const x=Math.floor(center.x),y=Math.floor(center.y),z=Math.floor(center.z);
   const i0=x+n*y+nn*z,s=center.x-x,t=center.y-y,r=center.z-z;
   for(let k=0;k<2;k++)for(let j=0;j<2;j++){
    const key=i0+k*nn+j*n,w=(k?r:1-r)*(j?t:1-t)*area;
    grid[key]+=w*(1-s);grid[key+1]+=w*s;
   }
  }
 }
 // Six cells of padding contain the full support of the separable filter.
 for(const d of [1,n,nn]){
  for(let i=4*d;i<grid.length-4*d;i++){
   scratch[i]=(.027*(grid[i-4*d]+grid[i+4*d])+.066*(grid[i-3*d]+grid[i+3*d])+
    .122*(grid[i-2*d]+grid[i+2*d])+.181*(grid[i-d]+grid[i+d])+.208*grid[i]);
  }
  const swap=grid;grid=scratch;scratch=swap;
 }
 const layer=(k:number,s:number,t:number)=>mix(mix(grid[k],grid[k+1],s),mix(grid[k+n],grid[k+n+1],s),t);
 return (x:number,y:number,z:number)=>{
  x=(x-origin.x)/pitch;y=(y-origin.y)/pitch;z=(z-origin.z)/pitch;
  if(x<0||x>=n-1||y<0||y>=n-1||z<0||z>=n-1)return 0;
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),p=i+j*n+k*nn;
  return mix(layer(p,x-i,y-j),layer(p+nn,x-i,y-j),z-k);
 };
}

function tone(x:number,y:number,z:number,narrow:number,support:number,relief=0){
 const wide=mottle(.067*x+.05*y,.062*y-.026*z,.072*z);
 const lobe=mottle(.265*x+.21*wide,.237*y,.262*z-.17*wide);
 const fleck=mottle(.49*y,.47*z,.41*x);
 const fold=narrow||support?heartLobes(x,y,z):0;
 const island=smooth(.76*wide+.58*lobe+.34*fleck+.46*(fold-.4),-.34,.448);
 const pad=Math.min(.95,support*(.093+.65*island+.34*fold)+narrow*(.076+.117*island+.121*fold));
 return {wide,lobe,fleck,pad:pad+(1-pad)*relief*.385*smooth(support,0,.53),fold};
}

// Sample the intact wall, never a branch's cut perimeter. A sparse
// neighbourhood of real surface points supplies a film tint and a
// slowly varying lighting normal. Empty space has zero influence.
function makeBed(whole:T.Group,wash:ReturnType<typeof vesselWash>){
 const source=whole.children.find((m):m is T.Mesh=>m instanceof T.Mesh&&m.userData.id==="heart");
 const g=source?.geometry as T.BufferGeometry|undefined;
 const p=g?.attributes.position,n=g?.attributes.normal,c=g?.attributes.color;
 if(!g||!p?.count||!n||n.count!==p.count)return null;
 if(!g.boundingBox)g.computeBoundingBox();
 const bounds=g.boundingBox!,size=bounds.getSize(new V()),lo=bounds.min;
 const pitch=Math.max(size.x,size.y,size.z)/48;
 if(!(pitch>0&&Number.isFinite(pitch)))return null;
 const inv=1/pitch,stride=52,plane=stride*stride;
 const bins=new Uint32Array(stride*plane);
 let cells=new Float32Array(6*8192),used=0;
 // Deposit local planes in a compact lattice. Store each intercept
 // relative to its cell, avoiding subtraction of large world offsets.
 for(let i=0;i<p.count;i++){
  const u=p.getX(i),v=p.getY(i),w=p.getZ(i);
  const edge=c&&c.count===p.count?smooth(c.getY(i)/Math.max(.001,c.getX(i)),1.01,2.42):0;
  const support=smooth(wash(u,v,w),.026,.465);
  const tint=support||edge?tone(u,v,w,edge,support,g.attributes.padRelief?.getX(i)).pad:0;
  const x=1+(u-lo.x)*inv,y=1+(v-lo.y)*inv,z=1+(w-lo.z)*inv;
  const a=Math.floor(x),b=Math.floor(y),d=Math.floor(z);
  const sx=x-a,sy=y-b,sz=z-d,base=a+stride*b+plane*d;
  const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
  for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let l=0;l<2;l++){
   const index=base+k*plane+j*stride+l;
   let at=bins[index];
   if(!at){
    at=bins[index]=used+=6;
    if(at+6>cells.length){const old=cells;cells=new Float32Array(old.length*2);cells.set(old)}
   }
   const q=(k?sz:1-sz)*(j?sy:1-sy)*(l?sx:1-sx);
   cells[at]+=q*nx;cells[at+1]+=q*ny;cells[at+2]+=q*nz;
   cells[at+3]+=q*((sx-l)*nx+(sy-j)*ny+(sz-k)*nz);
   cells[at+4]+=q*tint;cells[at+5]+=q;
  }
 }
 return (u:number,v:number,w:number,area:number,out:Float32Array,index:number)=>{
  const x=1+(u-lo.x)*inv,y=1+(v-lo.y)*inv,z=1+(w-lo.z)*inv;
  if(x<0||x>=stride-1||y<0||y>=stride-1||z<0||z>=stride-1)return;
  const a=Math.floor(x),b=Math.floor(y),d=Math.floor(z);
  const sx=x-a,sy=y-b,sz=z-d,base=a+stride*b+plane*d;
  let sum=0,nx=0,ny=0,nz=0,gap=0,pad=0;
  for(let k=0;k<2;k++)for(let j=0;j<2;j++)for(let l=0;l<2;l++){
   const at=bins[base+k*plane+j*stride+l];
   if(!at)continue;
   const q=(k?sz:1-sz)*(j?sy:1-sy)*(l?sx:1-sx);
   const ax=cells[at],ay=cells[at+1],az=cells[at+2];
   nx+=q*ax;ny+=q*ay;nz+=q*az;
   gap+=q*Math.abs((sx-l)*ax+(sy-j)*ay+(sz-k)*az-cells[at+3]);
   pad+=q*cells[at+4];sum+=q*cells[at+5];
  }
  const length=Math.sqrt(nx*nx+ny*ny+nz*nz);
  if(sum<.01||length<.01)return;
  // A slender termination can share more sheen with its bed,
  // but only where the actual wall gives a coherent local frame.
  const near=smooth(sum,.01,.31)*(1-smooth(gap/sum,.16,.86))*smooth(length/sum,.56,.91);
  const contact=near*(1-.504*smooth(area,.062,.215));
  const scale=contact/length;
  out[index]=nx*scale;out[index+1]=ny*scale;out[index+2]=nz*scale;
  out[index+3]=contact*pad/sum;
 };
}
const beds=new WeakMap<T.Group,ReturnType<typeof makeBed>>();

type Role="outer"|"lining"|"vessel"|"mouth"|"face";

// A sample, second cut and temporary forceps deformation all keep a
// linearly interpolated copy of the undeformed coordinate. The fourth
// channel is an optical blend, not a label or anatomical thickness.
export function heartFinish(whole:T.Group,id:string,g:T.BufferGeometry,skin:T.MeshPhysicalMaterial,
 cut=false,lip=false):void{
 const vessel=heartVessels.includes(id);
 if(id!=="heart"&&!vessel&&!heartCavities.includes(id))return;
 const p=g.getAttribute("position"),c=g.getAttribute("color");
 if(!p?.count||g.hasAttribute("heartRest"))return;
 const role:Role=cut?"face":vessel?(lip?"mouth":"vessel"):id==="heart"?"outer":"lining";
 const rest=new Float32Array(4*p.count);
 const outer=role==="outer"&&c?.itemSize>=3&&c.count===p.count;
 let wash=cache.get(whole);
 const conduit=role==="vessel"&&c?.itemSize>=3&&c.count===p.count;
 if((outer||conduit)&&!wash){wash=vesselWash(whole);cache.set(whole,wash)}
 const attachment=role==="vessel"?new Float32Array(rest.length):undefined;
 if(attachment&&wash&&!beds.has(whole))beds.set(whole,makeBed(whole,wash));
 const seat=attachment?beds.get(whole):null;
 const tint=outer?new Float32Array(c.count*c.itemSize):undefined;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),j=i*4;
  rest[j]=x;rest[j+1]=y;rest[j+2]=z;
  if(role==="lining"&&c&&c.itemSize>=3){
   // Crest pigment survives clipping in the colour channel. Keep the
   // film fixed to this wall when the forceps change its current position.
   rest[j+3]=smooth(c.getY(i)/Math.max(.01,c.getX(i)),.928,1.143);
  }
  if(conduit&&wash){
   // The return of a vessel meets the existing pad softly at darker
   // contact vertices. This value has no effect inside an open lip.
   const edge=1-smooth(c.getX(i),.36,.968);
   const area=wash(x,y,z),tissue=smooth(area,.051,.487);
   if(seat&&attachment)seat(x,y,z,area,attachment,j);
   rest[j+3]=tissue*(.113+.384*edge);
  }
  if(!tint||!wash)continue;
  const shadow=c.getX(i);
  // The source uses a neutral AO with a narrow warm contact gradient.
  // Preserve its channel shading instead of multiplying two warm tints.
  const narrow=smooth(c.getY(i)/Math.max(.001,shadow),1.01,2.42);
  const support=smooth(wash(x,y,z),.026,.465);
  const {wide,lobe,fleck,pad,fold}=tone(x,y,z,narrow,support,g.attributes.padRelief?.getX(i));
  const k=i*c.itemSize;
  const ao=mix(Math.max(0,shadow*(1-.135*narrow)),.969,pad*.42);
  const value=ao*(.961+.185*wide+.127*lobe+.072*fleck+pad*(fold-.38)*.264);
  tint[k]=value*mix(muscle.r*(1+.08*wide),pale.r,pad);
  tint[k+1]=value*mix(muscle.g*(1-.068*wide),pale.g,pad*(.94+.13*lobe));
  tint[k+2]=value*mix(muscle.b,pale.b,pad);
  if(c.itemSize===4)tint[k+3]=c.getW(i);
  rest[j+3]=pad;
 }
 const chart=skin.userData.cutSurface;
 const section=cut&&id==="heart"&&chart?.data instanceof Uint8Array&&skin.map?.image?.data===chart.data;
 if(section)heartCut(g,rest,chart);
 if(tint)g.setAttribute("color",new T.BufferAttribute(tint,c.itemSize));
 if(attachment)g.setAttribute("heartBed",new T.BufferAttribute(attachment,4));
 g.setAttribute("heartRest",new T.BufferAttribute(rest,4));
 if(skin.userData.heartCoat)return;
 skin.userData.heartCoat=role;
 if(tint){skin.color.setHex(0xffffff);skin.vertexColors=true}
 if(vessel){
  const venous=id==="coronary-sinus"||id==="marginal-vein";
  skin.color.setHex(venous?0x61424b:0x73352e);
 }
 if(role==="lining")skin.color.setHex(id==="ventricle-l"?0x98483f:0x924140);
 skin.roughness=vessel?.442:cut?.469:.416;
 skin.clearcoat=vessel?.093:cut?.119:.129;
 skin.clearcoatRoughness=vessel?.365:cut?.391:.318;
 skin.specularIntensity=vessel?.358:.392;
 skin.envMapIntensity=.575;
 if(role==="outer"){skin.roughness=.38;skin.clearcoat=.32;skin.clearcoatRoughness=.176;skin.envMapIntensity=.73}
 if(role==="lining"){skin.clearcoat=.249;skin.clearcoatRoughness=.19;skin.roughness=.382}
 if(role==="vessel"){skin.roughness=.409;skin.clearcoat=.155;skin.clearcoatRoughness=.196}
 const previous=skin.onBeforeCompile,key=skin.customProgramCacheKey();
 skin.customProgramCacheKey=()=>key+":bench-heart-8-"+role+(section?"-chart":"");
 skin.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  const seated=role==="vessel";
  const decl=seated?"varying vec4 vHeartBed;\n":"";
  const attr=seated?"attribute vec4 heartBed;\n":"";
  const assign=seated?"vHeartBed=heartBed;":"";
  s.vertexShader=attr+decl+"attribute vec4 heartRest; varying float padWeight;\n"+
   s.vertexShader.replace("labCoord=position;","labCoord=heartRest.xyz;padWeight=heartRest.w;"+assign);
  if(cut&&!section)return;
  heartShadow(s);
  s.fragmentShader=decl+"varying float padWeight;\n"+s.fragmentShader;
  if(section){
   s.fragmentShader=s.fragmentShader
    .replace("#include <map_fragment>","$&\n"+heartClose)
    .replace("#include <clearcoat_normal_fragment_maps>","$&\n"+heartTooth)
    .replace("#include <lights_physical_fragment>","$&\n"+heartFilm);
  }else{
   const code=vessel?tube(seated):role==="lining"?innerFilm:wall;
   s.fragmentShader=s.fragmentShader
    .replace("#include <clearcoat_normal_fragment_maps>","$&\nfloat cardiacFilm=.0;\n"+code)
    .replace("#include <lights_physical_fragment>","$&\n"+cardiacSheen);
  }
 };
}

// Only the existing two mip-filtered volume textures are sampled here.
// Quiet lengthwise striations and a softer irregular outer film share the
// same native field across both halves. The dedicated cut map stays intact.
const wall=/* glsl */`
 {
  vec3 q=(labCoord-benchOrigin)/max(.001,benchScale.x);
  float pad=clamp(padWeight,0.,1.);
  vec3 flow=vec3(q.x+.32*q.y*q.z,q.y+.21*q.x-.21*q.z*q.z,q.z-.29*q.x*q.y);
  vec3 axes=flow-.82*benchAxis*dot(flow,benchAxis);
  vec3 grainAt=axes*5.94+.094*(body.bgr-.5)+.021*(fine.rbb-.5);
  vec4 grainVeil=texture(benchData,grainAt);
  vec4 softGrain=texture(benchData,grainAt*2.38+.072*(fine.brg-.5));
  vec3 spotAt=q*3.76+.118*(body.rbg-.5)+.023*(grainVeil.brr-.5);
  vec4 pockets=texture(benchData,spotAt);
  vec4 wisps=texture(benchData,spotAt*2.73+.03*pockets.rgb);
  float flesh=1.-pad;
  float line=(1.-smoothstep(.025,.132+.46*fwidth(pockets.g),pockets.g));
  float strand=(grainVeil.b-.5)*.328+(grainVeil.r-.5)*.246+.235*(softGrain.b-.5);
  float apricot=smoothstep(.429,.695,pockets.b+.172*(wisps.r-.5));
  float light=flesh*strand+(.145+.257*pad)*(pockets.r-.5)
   +.173*(wisps.b-.5)-.115*pad*line+.068*(wisps.a-.5);
  float lace=1.-smoothstep(.018,.065+.55*fwidth(grainVeil.g),grainVeil.g);
  float sheen=lace*smoothstep(.528,.724,wisps.r)*(.55+.45*pad);
  // Larger native pads resolve into softly separated lobules up close.
  // The same coordinates persist through forceps motion and a second cut.
  float gap=smoothstep(.05,.50,pockets.g)*(.65+.35*smoothstep(.11,.75,wisps.g));
  float depth=clamp(.19+gap*.67+.63*(wisps.b-.5)+.51*(pockets.r-.5),0.,1.);
  float cover=pad*smoothstep(.09,.63,pad+(depth-.49)*.49);
  float fascicle=smoothstep(.29,.68,softGrain.b+.16*(grainVeil.r-.5));
  diffuseColor.rgb*=clamp(1.+1.15*light+pad*(.15*apricot-.04)+cover*(depth-.44)*.54,.49,1.48);
  diffuseColor.rgb*=mix(vec3(.882,.842,.862),vec3(1.05,1.09,1.064),fascicle*flesh+pad);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.543,.353,.195)*(.73+.39*depth),.32*cover*depth);
  diffuseColor.rgb+=pad*(.006+.04*apricot)*vec3(1.,.736,.408);
  diffuseColor.rgb+=vec3(.026,.017,.014)*sheen;
  vec4 soft=texture(benchSlope,spotAt);
  vec4 slant=texture(benchSlope,grainAt);
  vec3 bump=(soft.xyz-.5)*(.39+.77*pad)+(slant.xyz-.5)*(.51-.29*pad);
  vec3 tilt=normalMatrix*bump/max(.0001,length(normalMatrix[0]));
  tilt-=normal*dot(tilt,normal);
  // A small damp film bridges adjacent lobes and catches the lamp.
  vec3 dpdx=dFdx(-vViewPosition),dpdy=dFdy(-vViewPosition);
  vec3 gx=cross(dpdy,normal),gy=cross(normal,dpdx);
  float jac=dot(dpdx,gx);
  vec4 scatter=texture(benchData,spotAt*1.71+.084*wisps.gbr);
  float lobe=smoothstep(.07,.594,scatter.g+.23*(wisps.b-.5)+.22*(pockets.r-.5));
  float channel=cover*(1.-lobe)*(.43+.57*wisps.r);
  diffuseColor.rgb*=1.-.27*channel+.138*cover*(lobe-.41);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.536,.325,.158),.18*lobe*cover);
  float h=cover*(.054*gap+.091*depth+.088*lobe);
  vec3 slope=(gx*dFdx(h)+gy*dFdy(h))*sign(jac)/
   max(1.e-10,abs(jac)*length(normalMatrix[0]));
  slope*=min(1.,.24*inversesqrt(max(dot(slope,slope),1.e-10)));
  normal=normalize(normal-.33*tangentGrain+tilt-slope);
  cardiacFilm=smoothstep(.31,.71,.44*pockets.r+.56*wisps.b+.32*(fascicle-.46)+.14*sheen);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal+.65*tilt+.172*tangentGrain-.67*slope);
  #endif
  roughnessFactor=clamp(roughnessFactor-.051*cardiacFilm+.123*pad*(.65-apricot)+.059*line
   +.11*(pockets.r-.5)+.098*soft.a-.038,.271,.585);
 }
`;

// Let the supported shoulder of a small branch share some of the local
// wall's reflection. Preserve its crown pigment and stop at gaps, even
// when another edge happens to be close in projection.
const contactFilm=/* glsl */`
  float proximity=clamp(length(vHeartBed.xyz),0.,1.);
  vec3 bedAxis=normalMatrix*vHeartBed.xyz;
  bedAxis/=max(length(bedAxis),1.e-7);
  float alignment=dot(bedAxis,normal);
  float flank=1.-smoothstep(-.23,.94,alignment);
  float shoulder=flank*smoothstep(-.98,-.32,alignment);
  float support=proximity*(1.+.58*(1.-proximity));
  float pressure=support*(.193+.807*flank);
  float pad=clamp(vHeartBed.w/max(.001,proximity),0.,.95);
  vec3 tissue=mix(vec3(.171,.038,.033),vec3(.622,.401,.184),pad);
  float film=smoothstep(.32,.70,sheath.b+.23*(pore.r-.5));
  float sheathBed=smoothstep(.155,.55,pad+.24*(film-.5));
  float veil=pressure*(.643+.233*film)+.127*proximity*shoulder+
   sheathBed*proximity*(.11+.16*film)*(.34+.66*flank);
  diffuseColor.rgb=mix(diffuseColor.rgb,tissue*(.89+.23*(sheath.r-.5)+.16*(fine.b-.5)),min(.91,veil));
  float blend=support*shoulder*(1.18+.65*sheathBed);
  vec3 slope=bedAxis-normal*alignment;
  normal=normalize(normal+1.02*blend*slope);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal+1.17*blend*slope);
  #endif
  roughnessFactor=mix(roughnessFactor,.404-.093*film,.17*proximity+.6*pressure);
`;
const tube=(seated:boolean)=>/* glsl */`
 {
  vec3 point=(labCoord-benchOrigin)/max(.001,benchScale.x);
  vec3 atTube=point*5.79+.081*(body.rbb-.5);
  vec4 sheath=texture(benchData,atTube);
  float faded=smoothstep(.493,.681,sheath.b+.212*(fine.r-.5));
  float facing=abs(dot(normal,normalize(vViewPosition)));
  diffuseColor.rgb*=.976+.246*(sheath.r-.5)+.106*(pore.b-.5);
  cardiacFilm=clamp(.36+.65*faded-.19*pore.b,0.,1.);
  float warm=padWeight*(.38+.66*faded+.254*(1.-facing));
  float sheathFibre=smoothstep(.39,.71,pore.r+.18*(sheath.b-.5));
  diffuseColor.rgb*=mix(vec3(.846,.747,.79),vec3(1.084,1.036,.941),sheathFibre);
  diffuseColor.rgb+=vec3(.043,.023,.011)*faded*sheathFibre;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.324,.184,.097),
    min(.71,warm+(.086+.16*faded)*smoothstep(.18,.92,facing)));
  vec4 skinSlope=texture(benchSlope,atTube);
  vec3 shift=normalMatrix*(skinSlope.rgb-.5)/max(.0001,length(normalMatrix[0]));
  normal=normalize(normal-.44*tangentGrain+.31*(shift-normal*dot(shift,normal)));
  roughnessFactor=clamp(roughnessFactor+.114*(sheath.r-.5),.37,.63);${seated?contactFilm:""}
 }
`;

// Short oblique fibres, stretched translucent highlights and a wet
// lining on both faces. The coarse muscular ridges are already geometry.
const innerFilm=/* glsl */`
 {
  vec3 q=(labCoord-benchOrigin)/max(.001,benchScale.x);
  float crest=clamp(padWeight,0.,1.);
  vec3 longAxis=normalize(vec3(-.617,.448,-.67)+q.zxy*.535);
  vec3 acrossWall=q-longAxis*(.846*dot(q,longAxis));
  vec3 braid=acrossWall*6.47+.052*(body.bgr-.5)+.011*(fine.gbr-.5);
  vec4 muscle=texture(benchData,braid);
  vec4 fineVeil=texture(benchData,braid*2.54+.038*(muscle.rbb-.5));
  float vessel=1.-smoothstep(.011,.076+.49*fwidth(muscle.g),muscle.g);
  float thread=1.-smoothstep(.023,.09+.56*fwidth(fineVeil.g),fineVeil.g);
  float stripe=smoothstep(.426,.69,muscle.b+.091*(fineVeil.b-.5));
  float light=.28*(muscle.r-.5)+.23*(fineVeil.b-.5)+.24*(muscle.b-.5);
  float silk=crest*(.058+.49*stripe+.35*thread);
  diffuseColor.rgb*=clamp(1.+light-.12*vessel,.58,1.31);
  diffuseColor.rgb*=vec3(1.+.09*silk,1.+.19*silk,1.+.18*silk);
  diffuseColor.rgb+=vec3(.018,.011,.007)*silk+.0028*thread*(.31+.69*crest);
  vec4 pucker=texture(benchSlope,braid);
  vec3 bump=(pucker.xyz-.5)*(.57-.16*silk);
  vec3 tilt=normalMatrix*bump/max(.0001,length(normalMatrix[0]));
  tilt-=normal*dot(normal,tilt);
  normal=normalize(normal-.42*tangentGrain+tilt);
  cardiacFilm=clamp(.32+.78*(fineVeil.r-.47)+.31*stripe+.128*silk,0.,1.);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal+.24*tangentGrain+.68*tilt);
  #endif
  roughnessFactor=clamp(roughnessFactor+.079*(pucker.a-.3)-.074*cardiacFilm+.057*vessel,.22,.51);
 }
`;

const cardiacSheen=/* glsl */`
 #ifdef USE_CLEARCOAT
  material.clearcoat*=.72+.8*cardiacFilm;
  material.clearcoatRoughness=max(.097,material.clearcoatRoughness+.036-.096*cardiacFilm);
 #endif
`;
