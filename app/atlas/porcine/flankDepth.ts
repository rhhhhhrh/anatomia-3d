import * as T from "three";
import type {Surface} from "./serialSection";
import {mottle} from "./eyeFinish";

const columns=132,rows=50,stride=rows+1,layer=(columns+1)*stride;
const {smoothstep,clamp}=T.MathUtils;

// The removable shell is a regular pair of 133 x 51 grids followed by
// independent scales. For each vertex, bound every other native triangle
// whose projection overlaps ANY incident quad. Use its highest corner
// as a stop. No newly thickened quad may cut through an adjacent organ.
function stops(p:T.BufferAttribute|T.InterleavedBufferAttribute,surfaces:readonly Surface[]){
 const floor=new Float32Array(layer).fill(1.15);
 const start=p.getX(0),rate=columns/(p.getX(layer-1)-start);
 const lows=new Float32Array(layer),highs=new Float32Array(layer);
 for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
  const k=i*stride+j;
  lows[k]=Math.min(p.getY(k),p.getY(k+stride));
  highs[k]=Math.max(p.getY(k+1),p.getY(k+stride+1));
 }
 for(const {geometry:g,id} of surfaces){
  if(id==="fish-wall"||id==="fish-lateral")continue;
  const xyz=g.attributes.position,faces=g.index?.array;
  for(let i=0;i<(faces?.length??xyz.count);i+=3){
   const a=faces?.[i]??i,b=faces?.[i+1]??i+1,c=faces?.[i+2]??i+2;
   const z=Math.max(xyz.getZ(a),xyz.getZ(b),xyz.getZ(c));
   if(z<0)continue;
   const left=Math.min(xyz.getX(a),xyz.getX(b),xyz.getX(c));
   const right=Math.max(xyz.getX(a),xyz.getX(b),xyz.getX(c));
   const bottom=Math.min(xyz.getY(a),xyz.getY(b),xyz.getY(c));
   const top=Math.max(xyz.getY(a),xyz.getY(b),xyz.getY(c));
   const first=Math.max(0,Math.floor((left-start)*rate-.0001));
   const last=Math.min(columns-1,Math.floor((right-start)*rate+.0001));
   for(let x=first;x<=last;x++)for(let k=x*stride;k<x*stride+rows;k++){
    if(bottom>highs[k]||top<lows[k])continue;
    floor[k]=Math.max(floor[k],z);
    floor[k+1]=Math.max(floor[k+1],z);
    floor[k+stride]=Math.max(floor[k+stride],z);
    floor[k+stride+1]=Math.max(floor[k+stride+1],z);
   }
  }
 }
 return floor;
}

// A teaching volume in the original fish coordinates. The outside,
// articulated ribs, deep muscle blocks and other pick targets stay put.
export function flankDepth(g:T.BufferGeometry,surfaces:readonly Surface[]){
 const p=g.attributes.position,floor=stops(p,surfaces);
 const position=p.clone(),colors=g.attributes.color.clone(),back=new Uint8Array(p.count);
 const tint=new T.Color(0xd9a28b);
 let extra=new Float32Array(layer);
 for(let i=0;i<layer;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i+layer),u=Math.floor(i/stride),v=i%stride;
  const blend=smoothstep(Math.min(u,columns-u,v,rows-v),0,3.4)*smoothstep(x,-119,-93);
  const mass=2.7+9.3*smoothstep(y,1,32)+5.2*smoothstep(x,28,79);
  extra[i]=blend*clamp(z-floor[i]-.81,0,mass);
 }
 for(let pass=0;pass<3;pass++){
  const copy=extra.slice();
  for(let i=stride;i<layer-stride;i++){
   if(!extra[i])continue;
   const mean=.25*(extra[i-1]+extra[i+1]+extra[i-stride]+extra[i+stride]);
   copy[i]=Math.min(extra[i],mean+.08);
  }
  extra=copy;
 }
 for(let i=0;i<layer;i++){
  const k=i+layer,x=p.getX(k),y=p.getY(k),z=p.getZ(k);
  const grain=mottle(x*.117,y*.092,z*.273);
  const fold=x+5*Math.sin(.077*y)+.24*grain;
  const ripple=Math.pow(Math.abs(Math.sin(.313*fold)),.55);
  const tone=.88+.112*ripple+.067*grain;
  position.setZ(k,z-extra[i]*(.958+.042*ripple));
  colors.setXYZ(k,tint.r*tone,tint.g*tone,tint.b*tone);back[k]=255;
 }
 g.setAttribute("position",position);
 g.setAttribute("color",colors);
 g.setAttribute("flankTissue",new T.Uint8BufferAttribute(back,1,true));
 // Recompute the moved return only. Keep the original outer shading,
 // even at the thin border around the removable plate.
 const normal=g.attributes.normal.clone();
 g.deleteAttribute("normal");g.computeVertexNormals();
 const update=g.attributes.normal;
 for(let i=layer;i<layer*2;i++)normal.setXYZ(i,update.getX(i),update.getY(i),update.getZ(i));
 g.setAttribute("normal",normal);
 g.computeBoundingBox();g.computeBoundingSphere();
 const deep=surfaces.find(s=>s.id==="fish-body")?.geometry;
 if(!deep)return;
 const {position:q,normal:n,atlasWild:frame,color:base}=deep.attributes;
 if(!frame)return;
 const lining=new Uint8Array(q.count),color=base.clone();
 for(let i=0;i<q.count;i++){
  if(frame.getW(i)!==0||q.getZ(i)>=0||n.getZ(i)<=0)continue;
  const w=smoothstep(n.getZ(i),.04,.67)*smoothstep(-q.getZ(i),0,5);
  const a=.77+.12*mottle(q.getX(i)*.12,q.getY(i)*.16,q.getZ(i)*.24);
  lining[i]=Math.round(255*w);
  color.setXYZ(i,base.getX(i)*(1-w)+w*a*.49,base.getY(i)*(1-w)+w*a*.206,base.getZ(i)*(1-w)+w*a*.156);
 }
 deep.setAttribute("color",color);
 deep.setAttribute("flankTissue",new T.Uint8BufferAttribute(lining,1,true));
}

// A single rest-space fibre field across the return, new section faces,
// and the illustrated chevrons on the opposite side of the cavity.
export function flankFilm(m:T.MeshPhysicalMaterial,id:string){
 const previous=m.onBeforeCompile,key=m.customProgramCacheKey(),blocks=id==="fish-muscle";
 m.customProgramCacheKey=()=>key+"-flank-2-"+id;
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  const varying="varying float myotome;\n",begin="#include <begin_vertex>";
  s.vertexShader=varying+(blocks?"":"attribute float flankTissue;\n")+
   s.vertexShader.replace(begin,begin+"\nmyotome="+(blocks?"1.":"flankTissue")+";\n");
  const hook="#include <lights_physical_fragment>";
  s.fragmentShader=varying+s.fragmentShader.replace(hook,/* glsl */`
  {
   float k=clamp(myotome,0.,1.);
   vec3 loc=labCoord;
   float taper=1.-.55*smoothstep(-110.,100.,loc.x);
   float fold=loc.x+5.*sin(.077*loc.y)*taper+.207*loc.z+.52*(fine.b-.5);
   vec3 plane=loc*vec3(.038,.054,.093);
   vec4 strata=texture(benchData,plane+.094*(fine.bgr-.5));
   float f=.098*fold+.118*(strata.r-.5)+.051*(body.r-.5)+.037*sin(.343*loc.z+.134*loc.x);
   float line=abs(fract(f+.5)-.5);
   float fw=fwidth(f);
   float septum=(1.-smoothstep(.006,.045+.52*fw,line))*(1.-smoothstep(.12,.44,fw));
   // Taper and occasional splitting of the connective septa follow
   // native XYZ on both cut walls, including the floor of the notch.
   float gap=fract(f+.5)-.5;
   float split=.131*smoothstep(.27,.84,strata.g);
   float inset=abs(gap-split-.013*(fine.b-.5));
   float branch=(1.-smoothstep(.007,.026+.49*fw,inset))*(1.-smoothstep(.062,.27,fw));
   float shadeLine=(1.-smoothstep(.026,.117+fw,abs(gap+.025)))*(1.-smoothstep(.14,.43,fw));
   vec3 warp=loc*vec3(.024,.213,.22);
   warp.yz+=vec2(.098*sin(.21*fold),.086*cos(.122*loc.y))+.081*(fine.rg-.5);
   vec4 fibre=texture(benchData,warp);
   float thread=smoothstep(.17,.8,fibre.g)-.5;
   float sheath=loc.y*.853+.53*loc.z-.197*loc.x+.25*sin(fold*.287)+.238*(fibre.r-.5);
   float resolve=1.-smoothstep(.135,.48,fwidth(sheath));
   float bundle=resolve*sin(6.2832*sheath);
   float shade=1.+.287*thread+.39*(fibre.b-.5)+.152*(strata.b-.5)+.066*bundle-.23*shadeLine;
   float dark=1.-smoothstep(1.,11.,abs(loc.y-1.5+.85*sin(loc.x*.061)));
   vec3 wet=diffuseColor.rgb*shade*mix(vec3(1.),vec3(.73,.44,.39),dark);
   wet*=mix(vec3(1.,.816,.791),vec3(1.04,1.153,1.094),strata.g);
   wet=mix(wet,vec3(.91,.712,.523),(.66+.31*thread)*max(septum,.61*branch));
   diffuseColor.rgb=mix(diffuseColor.rgb,wet,k);
   vec3 bump=normalMatrix*(texture(benchSlope,warp).xyz-.5)/max(.0001,length(normalMatrix[0]));
   bump-=dot(bump,normal)*normal;
   vec3 dir=normalMatrix*vec3(1.,.385*taper*cos(.077*loc.y),.207);
   dir/=max(.00001,length(dir));
   dir-=dot(dir,normal)*normal;
   bump+=dir*(clamp(13.*gap,-1.,1.)*.612*shadeLine+.118*bundle);
   normal=normalize(normal+bump*k*.433);
   roughnessFactor=mix(roughnessFactor,.382+.11*thread-.063*septum,k);
   #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(clearcoatNormal+bump*k*.23);
   #endif
  }
  `+hook);
 };
}
