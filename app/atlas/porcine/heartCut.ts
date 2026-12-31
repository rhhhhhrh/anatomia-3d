import type * as T from "three";
import {mottle} from "./eyeFinish";

// The native relief has welded interior fans. Spokes shared by two
// triangles cancel, including diagonals. The remaining odd spokes locate
// the shell edge and the real chamber openings before any local clipping.
function rim(g:T.BufferGeometry,rest:Float32Array,w:number,h:number){
 const {position:p,uv}=g.attributes,idx=g.index!;
 const boundary=new Uint32Array(p.count);
 for(let j=0;j<idx.count;j+=3){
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
 const {width:w,height:h,data}=chart;
 if(!g.index||!uv||!color||color.itemSize!==3||!(color.array instanceof Float32Array)
   ||uv.count!==p.count||color.count!==p.count||!(w>0&&h>0)||data.length!==4*w*h)return;
 const twin=paired.get(data);
 if(twin?.length===rest.length){
  paired.delete(data);
  for(let j=3;j<rest.length;j+=4)rest[j]=twin[j];
 }else{
  if(!rim(g,rest,w,h))return;
  paired.set(data,rest);
 }
 for(let i=0;i<p.count;i++){
  const edge=rest[4*i+3];
  color.setXYZ(i,color.getX(i)*(.95-.31*edge),color.getY(i)*(.92-.337*edge),color.getZ(i)*(.893-.306*edge));
 }
}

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
  float film=.59*(fine.b-.5)+.37*(pore.r-.5)+.26*(body.r-.5);
  float depth=.321*tooth+.018*film-.114*edge;
  vec3 slope=a*dFdx(depth)+b*dFdy(depth);
  slope*=faceDirection*sign(det)*inversesqrt(scale2)/max(abs(det),1.e-13);
  slope*=detail*min(1.,.254*inversesqrt(max(dot(slope,slope),1.e-9)));
  heartWet=smoothstep(-.105,.188,film+.61*tooth+.069*edge);
  normal=normalize(normal-slope-.132*tangentGrain);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-.43*slope+.115*tangentGrain);
  #endif
  roughnessFactor=clamp(roughnessFactor+.052-.116*heartWet-.034*edge-.021*detail,.328,.64);
  diffuseColor.rgb*=clamp(.987+.21*film+.142*tooth,.78,1.19);
 }
 #endif
`;

// A smoother, discontinuous film over the same relief. Preserve the
// renderer's geometric roughness and its normal light / environment pass.
export const heartFilm=/* glsl */`
 #if defined(USE_MAP) && defined(USE_CLEARCOAT)
  material.clearcoat*=.72+.76*heartWet;
  material.clearcoatRoughness-=.123*heartWet;
 #endif
`;
