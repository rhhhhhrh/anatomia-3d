import * as T from "three";
import type {Surface} from "./serialSection";
import {mottle} from "./eyeFinish";
import {carpTissue,filletTint} from "./carpMuscle";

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
 const position=p.clone();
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
  position.setZ(k,z-extra[i]*(.958+.042*ripple));
 }
 g.setAttribute("position",position);
 // Recompute the moved return only. Keep the original outer shading,
 // even at the thin border around the removable plate.
 const normal=g.attributes.normal.clone();
 g.deleteAttribute("normal");g.computeVertexNormals();
 const update=g.attributes.normal;
 for(let i=layer;i<layer*2;i++)normal.setXYZ(i,update.getX(i),update.getY(i),update.getZ(i));
 g.setAttribute("normal",normal);
 g.computeBoundingBox();g.computeBoundingSphere();
}

// Evaluate the muscle colour on the final mounted surface. The optical
// fit changes the posture of each station after the backing is formed.
export function tintFlank(g:T.BufferGeometry,surfaces:readonly Surface[]){
 const position=g.attributes.position,colors=g.attributes.color.clone();
 const tint=filletTint(),back=new Uint8Array(position.count);
 for(let k=layer;k<2*layer;k++){
  const x=position.getX(k),y=position.getY(k),z=position.getZ(k);
  const grain=mottle(x*.117,y*.092,z*.273);
  const fold=x+5*Math.sin(.077*y)+.24*grain;
  const ripple=Math.pow(Math.abs(Math.sin(.313*fold)),.55);
  const tone=.88+.112*ripple+.067*grain;
  carpTissue(x,y,z,tint);
  colors.setXYZ(k,tint.r*tone,tint.g*tone,tint.b*tone);back[k]=255;
 }
 g.setAttribute("color",colors);
 g.setAttribute("flankTissue",new T.Uint8BufferAttribute(back,1,true));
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
  carpTissue(q.getX(i),q.getY(i),q.getZ(i),tint);
  color.setXYZ(i,base.getX(i)*(1-w)+w*a*tint.r,base.getY(i)*(1-w)+w*a*tint.g,base.getZ(i)*(1-w)+w*a*tint.b);
 }
 deep.setAttribute("color",color);
 deep.setAttribute("flankTissue",new T.Uint8BufferAttribute(lining,1,true));
}

// A single rest-space fibre field across the return, new section faces,
// and the illustrated chevrons on the opposite side of the cavity.
export function flankFilm(m:T.MeshPhysicalMaterial,id:string){
 const previous=m.onBeforeCompile,key=m.customProgramCacheKey(),blocks=id==="fish-muscle";
 m.customProgramCacheKey=()=>key+"-flank-5-"+Number(blocks);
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
   vec3 plane=loc*vec3(.038,.054,.093);
   vec4 strata=texture(benchData,plane+.094*(fine.bgr-.5));
   vec4 bands=texture(benchData,loc*vec3(.013,.022,.042)+.034*strata.rbg);
   float bend=rel+.108*loc.z+1.29*(strata.g-.5)+.62*(body.b-.5);
   float sweep=sqrt(2.57+bend*bend);
   float arc=6.43*sin(sweep*.109-.629)-.294*sweep;
   float fold=loc.x+arc*taper-.25*loc.z+.58*sin(.174*loc.x-.058*loc.z);
   float f=.0867*fold+.319*sin(.056*loc.x+.28)+.172*(strata.r-.5)
    +.086*(body.r-.5)+.107*sin(.213*loc.z+.163*bend)+.263*(bands.r-.5);
   float fw=fwidth(f);
   float gap=fract(f+.5)-.5;
   float cutOffset=.039*(fine.b-.5)+.021*(pore.g-.5);
   float width=mix(.014,.055,smoothstep(.21,.79,strata.g*.63+bands.b*.37));
   float line=abs(gap+cutOffset);
   float sepFade=1.-smoothstep(.096,.404,fw);
   float septum=(1.-smoothstep(.002,width+.58*fw,line))*sepFade;
   float split=.237*smoothstep(.23,.83,strata.g);
   float inset=abs(gap-split-.033*(fine.b-.5));
   float branch=(1.-smoothstep(.002,.42*width+.41*fw,inset))*(1.-smoothstep(.052,.239,fw));
   float shadeLine=(1.-smoothstep(.018,.103+fw,abs(gap+.038)))*(1.-smoothstep(.127,.45,fw));
   vec3 warp=vec3(.034*loc.x,.239*bend,.285*loc.z);
   warp.yz+=vec2(.23*sin(.078*fold),.133*cos(.137*loc.y))+.132*(fine.rg-.5)+.135*(strata.gb-.5);
   vec4 fibre=texture(benchData,warp);
   float thread=smoothstep(.147,.827,fibre.g)-.5;
   // Light longitudinal bands follow the dorsal and ventral arcs.
   float sheet=bend/(17.7*taper+3.8)+.114*sin(.062*loc.x-.018*loc.y)
    +.03*loc.z+.139*(fibre.r-.5)+.118*(bands.g-.5);
   float ribbon=abs(fract(sheet+.5)-.5);
   float span=fwidth(sheet);
   float connective=(1.-smoothstep(.006,.036+span*.41,ribbon))*(1.-smoothstep(.068,.34,span));
   float sheath=loc.y*.853+.53*loc.z-.097*loc.x+.19*sin(fold*.21)+.236*(fibre.r-.5);
   float resolve=1.-smoothstep(.135,.48,fwidth(sheath));
   float bundle=resolve*sin(6.2832*sheath);
   vec3 filament=vec3(loc.x*.033,loc.y*.69,loc.z*.843)+.178*fibre.rgb+.087*strata.rgb;
   filament.y+=.137*sin(.127*loc.x+.54*loc.z);
   filament.z-=.16*cos(.221*loc.x+.15*loc.y);
   float furrow=(texture(benchData,filament).b-.5)*(1.-smoothstep(.062,.27,length(fwidth(filament))));
   float silk=clamp(.53+.69*thread+.26*(bands.b-.5)+.29*furrow,.12,.9);
   float shade=1.+.326*thread+.317*(fibre.b-.5)+.223*(strata.b-.5)+.062*bundle-.192*shadeLine+.422*furrow;
   float dark=(1.-smoothstep(1.12,9.37,abs(rel+1.56*(bands.g-.5))))*smoothstep(.64,.99,depth);
   vec3 wet=diffuseColor.rgb*shade*mix(vec3(1.),vec3(.856,.686,.726),dark);
   wet*=mix(vec3(.844,.74,.786),vec3(1.09,1.171,1.105),.67*strata.g+.33*bands.b);
   float filamentMask=max(.683*connective,max(.837*septum,.449*branch));
   wet=mix(wet,mix(vec3(.41,.323,.293),vec3(.76,.652,.548),fibre.b),silk*filamentMask);
   diffuseColor.rgb=mix(diffuseColor.rgb,wet,k);
   vec3 bump=normalMatrix*(texture(benchSlope,warp).xyz-.5)/max(.0001,length(normalMatrix[0]));
   bump-=dot(bump,normal)*normal;
   vec3 dir=normalMatrix*vec3(1.,taper*bend*(.7*cos(.109*sweep-.629)-.294)/sweep,-.25);
   dir/=max(.00001,length(dir));
   dir-=dot(dir,normal)*normal;
   bump+=dir*(clamp(13.*gap,-1.,1.)*.57*shadeLine+.117*bundle);
   vec3 lean=normalMatrix*vec3(-.093,.71,.69);
   lean/=max(.00001,length(lean));
   bump+=(.67*furrow+.064*connective)*(lean-normal*dot(normal,lean));
   normal=normalize(normal+bump*k*.439);
   roughnessFactor=mix(roughnessFactor,clamp(.398+.13*thread-.095*filamentMask-.09*furrow,.223,.589),k);
   #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(clearcoatNormal+bump*k*.28);
   #endif
  }
  `+hook);
 };
}
