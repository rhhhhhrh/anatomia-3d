import * as T from "three";
import {mottle} from "./eyeFinish";

// The single sweeps in work/atlas/frog.mjs, including the two end rings.
// An assembly cuts its shell later and interpolates these rest coordinates.
const strands=new Map<string,[number,number]>([
 ["frog-esophagus",[39,16]],["frog-stomach",[59,28]],["frog-duodenum",[43,18]],
 ["frog-intestine",[179,18]],["frog-rectum",[31,16]]
]);
const {smoothstep,clamp}=T.MathUtils;
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;

// Verify both poles and every ring join. A reordered mesh or a new asset
// with the same vertex count should retain the ordinary visceral material.
export function sweepGrid(index:T.BufferAttribute,count:number,sides:number){
 if(index.itemSize!==1||index.count!==6*count*sides)return false;
 let k=0;
 function triangle(a:number,b:number,c:number){
  return index.getX(k++)===a&&index.getX(k++)===b&&index.getX(k++)===c;
 }
 for(let j=0;j<sides;j++)if(!triangle(0,1+(j+1)%sides,1+j))return false;
 for(let r=0;r<count;r++)for(let j=0;j<sides;j++){
  const start=1+r*sides,a=start+j,b=start+(j+1)%sides;
  if(r===count-1){
   if(!triangle(a,b,1+count*sides))return false;
  }else if(!triangle(a,b,b+sides)||!triangle(a,b+sides,a+sides))return false;
 }
 return true;
}

export function digestSurface(id:string,g:T.BufferGeometry,c:Attribute,m:T.MeshStandardMaterial):void{
 const ring=strands.get(id);
 if(!ring||g.hasAttribute("digestArc"))return;
 const [count,sides]=ring,p=g.attributes.position,n=g.attributes.normal,index=g.index;
 if(!p||p.itemSize!==3||p.count!==2+count*sides||n?.count!==p.count||
    c.count!==p.count||c.itemSize<3||!index||!sweepGrid(index,count,sides))return;

 // The native parallel-transport frame has a shared angular index. Keep
 // its two Cartesian components, so there is no UV cut through the bend.
 const arc=new T.BufferAttribute(new Float32Array(p.count*4),4);
 const at=new T.Vector3(),previous=new T.Vector3(),center=new T.Vector3();
 let s=0;
 for(let r=0;r<count;r++){
  const start=1+r*sides;
  center.set(0,0,0);
  for(let j=0;j<sides;j++)center.add(at.fromBufferAttribute(p,start+j));
  center.multiplyScalar(1/sides);
  let radius=0;
  for(let j=0;j<sides;j++)radius+=center.distanceTo(at.fromBufferAttribute(p,start+j));
  radius/=sides;
  if(r)s+=center.distanceTo(previous);
  if(!(radius>0&&Number.isFinite(radius)&&Number.isFinite(s)))return;
  previous.copy(center);
  const mask=smoothstep(Math.min(r,count-1-r),0,2.5);
  for(let j=0;j<sides;j++){
   const a=2*Math.PI*j/sides;
   arc.setXYZW(start+j,s,radius*Math.cos(a),radius*Math.sin(a),mask);
  }
 }
 arc.setX(p.count-1,s);

 // Apply only after validation. The caller supplies a private colour copy.
 // This broad wash also survives the software path and subsequent splits.
 for(let i=1;i<p.count-1;i++){
  const mask=arc.getW(i);
  if(mask===0)continue;
  const t=arc.getX(i),u=arc.getY(i),v=arc.getZ(i);
  const a=mottle(.135*t+.7,.41*u+.31,.41*v-1.12);
  const b=mottle(.33*t+.3*a,.83*u+2.9,.83*v+1.32);
  const veil=.074*a+.051*b,blush=smoothstep(a-.27*b,-.023,.68);
  c.setXYZ(i,clamp(c.getX(i)*(1+mask*(veil+.019*blush)),0,1),
    clamp(c.getY(i)*(1+mask*(veil-.11*blush)),0,1),
    clamp(c.getZ(i)*(1+mask*(veil-.052*blush)),0,1));
 }
 g.setAttribute("digestArc",arc);
 m.userData.digestFilm=id;
}

// Rotate the PCF grid in light space. Integer steps (2,-1), (1,2) always
// land on real texel centres. Interpolating a 3x3 filter between its four
// cell origins needs only 16 unique depth comparisons. Its phase-averaged
// variance per axis is 5*(2*a+1/6), matched to the 17-tap 7.5*radius^2/17.
const visibility=/* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float digestShadow(sampler2D depths,vec2 size,float strength,float bias,float radius,vec4 coord){
 #if defined( SHADOWMAP_TYPE_PCF )
 if(radius>=2.4&&radius<=3.){
  vec3 p=coord.xyz/coord.w;
  p.z+=bias;
  if(any(lessThan(p.xy,vec2(0.)))||any(greaterThan(p.xy,vec2(1.)))||p.z>1.)return 1.;
  vec2 t=p.xy*size-.5;
  vec2 grid=vec2(2.*t.x-t.y,t.x+2.*t.y)*.2;
  vec2 f=fract(grid),base=floor(grid)-1.;
  vec2 origin=vec2(2.*base.x+base.y,2.*base.y-base.x)+.5;
  vec2 stepX=vec2(2.,-1.)/size,stepY=vec2(1.,2.)/size;
  vec2 uv=origin/size;
  float a=3.*radius*radius/68.-1./12.;
  vec4 w=vec4(a,1.-2.*a,a,0.);
  vec4 wx=mix(w,w.wxyz,f.x),wy=mix(w,w.wxyz,f.y);
  float lit=0.;
  for(int j=0;j<4;j++){
   vec2 row=uv+float(j)*stepY;
   float sum=0.;
   for(int i=0;i<4;i++){
    sum+=wx[i]*texture2DCompare(depths,row+float(i)*stepX,p.z);
   }
   lit+=wy[j]*sum;
  }
  return mix(1.,lit,strength);
 }
 #endif
 return getShadow(depths,size,strength,bias,radius,coord);
}
#endif
`;

// Reuse the coat's existing grain lookup. Only the fine pigment follows
// the sweep. Light response, normal variation and broad colour keep their
// original native-space inputs. Fade out subpixel contrast in distant views.
export const digestGrain=/* glsl */`
  vec3 grainAt=vDigestArc.xyz*vec3(.109,.306,.306)
    +.084*(tint.brr-.5)+.032*(fine.bgr-.5)+vec3(.59,.41,.2);
  vec4 grains=texture(benchData,grainAt);
  float trace=grains.r-.5+.13*(tint.b-.5);
  float pixel=max(.0001,fwidth(trace));
  float fineLine=(1.-smoothstep(.002,.012+.54*pixel,abs(trace)))*min(1.,.022/pixel);
  float hint=vDigestArc.w*fineLine*smoothstep(.47,.67,tint.r+.18*(grains.b-.5));
  material.diffuseColor*=1.-vec3(.09,.29,.21)*hint;
`;

type Shader=Parameters<T.MeshPhysicalMaterial["onBeforeCompile"]>[0];
export function digestProgram(s:Shader):void{
 const start="#include <begin_vertex>",shadow="#include <shadowmap_pars_fragment>";
 const lights="#include <lights_fragment_begin>";
 const lit=T.ShaderChunk.lights_fragment_begin.replace(/getShadow\(\s*directionalShadowMap/,"digestShadow( directionalShadowMap");
 const varying="varying vec4 vDigestArc;\n";
 s.vertexShader="attribute vec4 digestArc;\n"+varying+s.vertexShader.replace(start,start+"\nvDigestArc=digestArc;\n");
 s.fragmentShader=varying+s.fragmentShader.replace(shadow,shadow+"\n"+visibility).replace(lights,lit);
}
