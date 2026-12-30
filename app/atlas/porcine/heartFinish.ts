import * as T from "three";
import {heartCavities,heartVessels} from "../dissection";
import {mottle} from "./eyeFinish";

const {smoothstep:smooth,lerp:mix}=T.MathUtils;
const muscle=new T.Color(0x743733),pale=new T.Color(0xcfaa77);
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
 const tint=outer?new Float32Array(c.count*c.itemSize):undefined;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),j=i*4;
  rest[j]=x;rest[j+1]=y;rest[j+2]=z;
  if(conduit&&wash){
   // The return of a vessel meets the existing pad softly at darker
   // contact vertices. This value has no effect inside an open lip.
   const edge=1-smooth(c.getX(i),.36,.968);
   const tissue=smooth(wash(x,y,z),.051,.487);
   rest[j+3]=tissue*(.113+.384*edge);
  }
  if(!tint||!wash)continue;
  const shadow=c.getX(i);
  // The source uses a neutral AO with a narrow warm contact gradient.
  // Preserve its channel shading instead of multiplying two warm tints.
  const narrow=smooth(c.getY(i)/Math.max(.001,shadow),1.01,2.42);
  const support=smooth(wash(x,y,z),.026,.465);
  const wide=mottle(.067*x+.05*y,.062*y-.026*z,.072*z);
  const lobe=mottle(.265*x+.21*wide,.237*y,.262*z-.17*wide);
  const fleck=mottle(.49*y,.47*z,.41*x);
  const island=smooth(.72*wide+.46*lobe+.21*fleck,-.28,.515);
  const pad=Math.min(.95,support*(.199+.696*island)+narrow*(.155+.18*island));
  const k=i*c.itemSize;
  const ao=mix(Math.max(0,shadow*(1-.135*narrow)),.969,pad*.42);
  const value=ao*(.956+.133*wide+.102*lobe+.035*fleck);
  tint[k]=value*mix(muscle.r*(1+.08*wide),pale.r,pad);
  tint[k+1]=value*mix(muscle.g*(1-.068*wide),pale.g,pad*(.94+.13*lobe));
  tint[k+2]=value*mix(muscle.b,pale.b,pad);
  if(c.itemSize===4)tint[k+3]=c.getW(i);
  rest[j+3]=pad;
 }
 if(tint)g.setAttribute("color",new T.BufferAttribute(tint,c.itemSize));
 g.setAttribute("heartRest",new T.BufferAttribute(rest,4));
 if(skin.userData.heartCoat)return;
 skin.userData.heartCoat=role;
 if(tint){skin.color.setHex(0xffffff);skin.vertexColors=true}
 if(vessel){
  const venous=id==="coronary-sinus"||id==="marginal-vein";
  skin.color.setHex(venous?0x634d58:0x89463f);
 }
 if(role==="lining")skin.color.setHex(id==="ventricle-l"?0x893a35:0x833639);
 skin.roughness=vessel?.442:cut?.469:.416;
 skin.clearcoat=vessel?.093:cut?.119:.129;
 skin.clearcoatRoughness=vessel?.365:cut?.391:.318;
 skin.specularIntensity=vessel?.358:.392;
 skin.envMapIntensity=.575;
 const previous=skin.onBeforeCompile,key=skin.customProgramCacheKey();
 skin.customProgramCacheKey=()=>key+":bench-heart-1-"+role;
 skin.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  s.vertexShader="attribute vec4 heartRest; varying float padWeight;\n"+
   s.vertexShader.replace("labCoord=position;","labCoord=heartRest.xyz;padWeight=heartRest.w;");
  if(cut)return;
  const code=vessel?tube:wall;
  s.fragmentShader="varying float padWeight;\n"+
   s.fragmentShader.replace("#include <clearcoat_normal_fragment_begin>",code+"\n#include <clearcoat_normal_fragment_begin>");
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
  diffuseColor.rgb*=clamp(1.+light+pad*(.147*apricot-.04),.56,1.39);
  diffuseColor.rgb+=pad*(.006+.04*apricot)*vec3(1.,.736,.408);
  diffuseColor.rgb+=vec3(.026,.017,.014)*sheen;
  vec4 soft=texture(benchSlope,spotAt);
  vec4 slant=texture(benchSlope,grainAt);
  vec3 bump=(soft.xyz-.5)*(.29+.53*pad)+(slant.xyz-.5)*(.39-.27*pad);
  vec3 tilt=normalMatrix*bump/max(.0001,length(normalMatrix[0]));
  tilt-=normal*dot(tilt,normal);
  normal=normalize(normal-.33*tangentGrain+tilt);
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(nonPerturbedNormal+.39*tilt+.147*tangentGrain);
  #endif
  roughnessFactor=clamp(roughnessFactor+.113*pad*(.65-apricot)+.059*line
   +.11*(pockets.r-.5)+.098*soft.a-.038,.271,.585);
 }
`;
const tube=/* glsl */`
 {
  vec3 point=(labCoord-benchOrigin)/max(.001,benchScale.x);
  vec3 atTube=point*5.79+.081*(body.rbb-.5);
  vec4 sheath=texture(benchData,atTube);
  float faded=smoothstep(.493,.681,sheath.b+.212*(fine.r-.5));
  float facing=abs(dot(normal,normalize(vViewPosition)));
  diffuseColor.rgb*=.976+.246*(sheath.r-.5)+.106*(pore.b-.5);
  float warm=padWeight*(.38+.746*faded+.254*(1.-facing));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.324,.184,.097),
    min(.56,warm+(.055+.105*faded)*smoothstep(.18,.92,facing)));
  vec4 skinSlope=texture(benchSlope,atTube);
  vec3 shift=normalMatrix*(skinSlope.rgb-.5)/max(.0001,length(normalMatrix[0]));
  normal=normalize(normal-.44*tangentGrain+.31*(shift-normal*dot(shift,normal)));
  roughnessFactor=clamp(roughnessFactor+.114*(sheath.r-.5),.37,.63);
 }
`;
