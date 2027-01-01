import type * as T from "three";
import {mottle} from "./eyeFinish";

// The native relief has welded interior fans. Spokes shared by two
// triangles cancel, including diagonals. The remaining odd spokes locate
// the shell edge and the real chamber openings before any local clipping.
function rim(g:T.BufferGeometry,rest:Float32Array,w:number,h:number,original?:Uint8Array){
 const {position:p,uv}=g.attributes,idx=g.index!;
 const boundary=original??new Uint32Array(p.count);
 if(!original)for(let j=0;j<idx.count;j+=3){
  const a=idx.getX(j),b=idx.getX(j+1),c=idx.getX(j+2);
  boundary[a]^=b^c;boundary[b]^=a^c;boundary[c]^=a^b;
 }
 // Measure chart scale across a far pair of points on the datum, never
 // along the slope of a displaced triangle. Both native cap windings
 // have the same endpoint positions and the same unflipped coordinates.
 let first=-1,last=-1,longest=0;
 for(let i=0;i<p.count;i++){
  const s=uv.getX(i),t=uv.getY(i);
  if(!(s>=0&&s<=1&&t>=0&&t<=1))return;
  if(!boundary[i])continue;
  if(first<0){first=i;continue}
  const x=w*(s-uv.getX(first)),y=h*(t-uv.getY(first));
  const d=x*x+y*y;
  if(d>longest){longest=d;last=i}
 }
 if(last<0)return;
 const x=p.getX(last)-p.getX(first),y=p.getY(last)-p.getY(first),z=p.getZ(last)-p.getZ(first);
 const step=Math.sqrt((x*x+y*y+z*z)/longest);
 if(!(step>0&&Number.isFinite(step)))return;
 // Stamp a soft support per rim vertex, with width varying continuously
 // along the undeformed contour. Max instead of summing prevents a dense
 // cluster or a thin bridge from being double darkened. The scratch grid
 // is capped at 224 x 224 and is never used by the renderer.
 const scale=Math.min(step/.43,222/Math.max(w,h)),sx=w*scale,sy=h*scale;
 const cols=Math.ceil(sx)+2,rows=Math.ceil(sy)+2;
 const field=new Float32Array(cols*rows);
 for(let i=0;i<p.count;i++)if(boundary[i]){
  const x=uv.getX(i)*sx,y=uv.getY(i)*sy;
  const u=p.getX(i),v=p.getY(i),r=p.getZ(i);
  const wide=mottle(.148*u,.166*v,.156*r);
  const fleck=mottle(.502*u,.539*v,.464*r);
  const reach=(2.19+.82*wide+.35*fleck)*scale/step;
  const inv=1/(reach*reach);
  const l=Math.max(0,Math.ceil(x-reach)),right=Math.min(cols-1,Math.floor(x+reach));
  const top=Math.max(0,Math.ceil(y-reach)),bottom=Math.min(rows-1,Math.floor(y+reach));
  for(let j=top;j<=bottom;j++){
   const dy=y-j,f=1-dy*dy*inv;
   for(let k=l;k<=right;k++){
    const dx=x-k,t=f-dx*dx*inv;
    const q=j*cols+k;
    if(t>field[q])field[q]=t;
   }
  }
 }
 for(let i=0;i<p.count;i++){
  const x=uv.getX(i)*sx,y=uv.getY(i)*sy;
  const a=Math.floor(x),b=Math.floor(y),j=b*cols+a,s=x-a,t=y-b;
  const f=(1-t)*(field[j]*(1-s)+field[j+1]*s)+t*(field[j+cols]*(1-s)+field[j+cols+1]*s);
  rest[4*i+3]=f*f;
 }
 return true;
}

// SectionModel gives each pair one unique byte buffer and identical
// vertex order. Reuse just the fourth component across the reflection.
// This avoids a second bake and round-off differences along oblique rims.
type Chart={width:number;height:number;data:Uint8Array};
const paired=new WeakMap<Uint8Array,Float32Array>();
export function heartCut(g:T.BufferGeometry,rest:Float32Array,chart:Chart){
 const {position:p,uv,color}=g.attributes;
 // Compact window packets retain the full native rim, in its original
 // order. Discard its temporary mask on both sides before final clipping.
 const original=g.attributes.windowRim?.array;
 if(original)g.deleteAttribute("windowRim");
 const {width:w,height:h,data}=chart;
 if(!g.index||!uv||!color||color.itemSize!==3||!(color.array instanceof Float32Array)
   ||uv.count!==p.count||color.count!==p.count||!(w>0&&h>0)||data.length!==4*w*h)return;
 const twin=paired.get(data);
 if(twin?.length===rest.length){
  paired.delete(data);
  for(let j=3;j<rest.length;j+=4)rest[j]=twin[j];
 }else{
  if(!rim(g,rest,w,h,original instanceof Uint8Array?original:undefined))return;
  paired.set(data,rest);
 }
 for(let i=0;i<p.count;i++){
  const edge=rest[4*i+3];
  color.setXYZ(i,color.getX(i)*(.95-.31*edge),color.getY(i)*(.92-.337*edge),color.getZ(i)*(.893-.306*edge));
 }
}

// Smooth the height between magnified texels, where differentiating a
// bilinear chart would give one flat slope per cell. Four bilinear taps
// reconstruct a cubic B-spline with positive weights, including in the
// painted margin. Keep most of the native colour and all its mip levels.
export const heartClose=/* glsl */`
 #ifdef USE_MAP
 {
  vec2 size=vec2(textureSize(map,0));
  vec2 pixel=vMapUv*size-.5;
  vec2 dx=dFdx(pixel),dy=dFdy(pixel);
  float zoom=1.-smoothstep(.105,.63,dot(dx,dx)+dot(dy,dy));
  if(zoom>0.){
   vec2 f=fract(pixel),g=1.-f;
   vec2 a=g*g*g/6.,d=f*f*f/6.;
   vec2 lo=a+(4.-6.*f*f+3.*f*f*f)/6.;
   vec2 hi=1.-lo;
   vec2 base=floor(pixel)+.5;
   vec2 l=(base-a/lo)/size,r=(base+1.+d/hi)/size;
   vec4 soft=mix(mix(textureLod(map,l,0.),textureLod(map,vec2(r.x,l.y),0.),hi.x),
                 mix(textureLod(map,vec2(l.x,r.y),0.),textureLod(map,r,0.),hi.x),hi.y);
   sampledDiffuseColor.a=mix(sampledDiffuseColor.a,soft.a,.91*zoom);
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*soft.rgb,.22*zoom);
  }
 }
 #endif
`;

// Map alpha stores bundle height. Use the deformed view-space tangent
// plane for lighting. Tray and HeldView both use uniform scales, so the
// normal matrix supplies the inverse native length even during a drag.
// Keep Three's geometric normal intact for its own derivative filter.
export const heartTooth=/* glsl */`
 #ifdef USE_MAP
 float heartWet;
 {
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  float scale2=max(dot(normalMatrix[0],normalMatrix[0]),1.e-10);
  float footprint=.5*scale2*(dot(dx,dx)+dot(dy,dy));
  float detail=1.-smoothstep(.032,.33,footprint);
  vec3 a=cross(dy,nonPerturbedNormal),b=cross(nonPerturbedNormal,dx);
  float det=dot(a,dx);
  float tooth=sampledDiffuseColor.a-.5;
  float edge=clamp(padWeight,0.,1.);
  float film=.48*(fine.b-.5)+.46*(pore.r-.5)+.21*(body.r-.5)+.28*(pore.b-.5);
  float depth=.427*tooth+.033*film-.096*smoothstep(.05,.975,edge);
  vec3 slope=a*dFdx(depth)+b*dFdy(depth);
  slope*=faceDirection*sign(det)*inversesqrt(scale2)/max(abs(det),1.e-13);
  slope*=detail*min(1.,.278*inversesqrt(max(dot(slope,slope),1.e-9)));
  heartWet=smoothstep(-.095,.179,film+.69*tooth+.064*edge);
  normal=normalize(normal-slope-.068*tangentGrain);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-.48*slope+.157*tangentGrain);
  #endif
  roughnessFactor=clamp(roughnessFactor+.047-.157*heartWet-.031*edge-.025*detail,.298,.64);
  float fibre=smoothstep(.24,.72,fine.r+.212*tooth+.092*(body.b-.5));
  diffuseColor.rgb*=mix(vec3(.784,.728,.765),vec3(.973,.944,.947),fibre);
  diffuseColor.rgb*=clamp(.989+.22*film+.139*tooth+.066*detail*(pore.a-.5),.79,1.23);
 }
 #endif
`;

// A smoother, discontinuous film over the same relief. Preserve the
// renderer's geometric roughness and its normal light / environment pass.
export const heartFilm=/* glsl */`
 #if defined(USE_MAP) && defined(USE_CLEARCOAT)
  material.clearcoat*=.79+1.16*heartWet;
  material.clearcoatRoughness=max(.092,material.clearcoatRoughness-.187*heartWet);
 #endif
`;
