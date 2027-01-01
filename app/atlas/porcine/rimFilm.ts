import type * as T from "three";

// A strip is wrapped around a measured intersection, then tapered at the
// ends. Its material coordinates travel with the fold when the forceps
// move it. There are no camera-aligned marks or additional draw calls.
const film=/* glsl */`
 varying vec4 vRimFrame;
 float rimSeed(vec2 q){
  vec3 p=fract(q.xyx*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
 }
 // Value and both analytic derivatives in the material chart. Differencing
 // tiny highlights in screen space would give one slope per pixel quad.
 vec3 rimField(vec2 uv){
  vec2 lo=floor(uv),t=fract(uv);
  vec2 f=t*t*(3.-2.*t),df=6.*t*(1.-t);
  float a=rimSeed(lo),b=rimSeed(lo+vec2(1,0));
  float c=rimSeed(lo+vec2(0,1)),d=rimSeed(lo+vec2(1,1));
  float m=mix(a,b,f.x),n=mix(c,d,f.x);
  return vec3(mix(m,n,f.y)-.5,df*vec2(mix(b-a,d-c,f.y),n-m));
 }
 float rimFilter(vec2 uv){
  return 1.-smoothstep(.34,1.37,length(fwidth(uv)));
 }
`;
const curve=/* glsl */`
 // Crests carry shallow longitudinal fibres and small, broken-up
 // accumulations of fluid. The buried return has a much wider highlight.
 float alongRim=vRimFrame.x;
 float rootRim=vRimFrame.y;
 float liveRim=smoothstep(.086,.68,vRimFrame.w)*(1.-smoothstep(.073,.249,vRimFrame.z));
 vec2 poolRim=vec2(2.36*alongRim,rootRim*1.95);
 vec3 basinField=rimField(poolRim);
 float basinRim=basinField.x*rimFilter(poolRim);
 float curlRim=rootRim+.238*basinRim;
 float fiberPath=rootRim+.238*basinField.x;
 vec2 layRim=vec2(alongRim*5.11,fiberPath*12.38);
 vec3 fiberField=rimField(layRim);
 float fibersRim=fiberField.x*rimFilter(layRim);
 vec2 pressAtRim=vec2(alongRim*18.54,rootRim*3.9-.44*fiberField.x);
 vec3 pressField=rimField(pressAtRim);
 float pressRim=pressField.x*rimFilter(pressAtRim);
 vec2 speckAt=vec2(39.2*alongRim,rootRim*27.81);
 float dustRim=rimField(speckAt).x*rimFilter(speckAt);
 float crestRim=1.-smoothstep(.036,.227,abs(curlRim-.631-.048*pressRim));
 float pearlRim=smoothstep(.015,.366,basinRim+.282*pressRim);
 float ridgeRim=crestRim*pearlRim;
 float edgeRim=liveRim*smoothstep(.05,.29,rootRim);
 float innerRim=smoothstep(.44,.96,curlRim);
 float striaRim=liveRim*(.34*fibersRim+.23*pressRim+.29*basinRim+.09*dustRim);
 float shellRim=1.-smoothstep(.17,.40,abs(vRimFrame.z-.04));
 diffuseColor.rgb*=max(vec3(.4),vec3(1.+striaRim-.15*edgeRim*innerRim)
   +vec3(.054,.112,.094)*ridgeRim*liveRim+vec3(.14,-.084,-.094)*basinRim*edgeRim);
 float polishRim=clamp(.043+.354*edgeRim+liveRim*(.23*basinRim+.39*ridgeRim+.11*pressRim),.025,1.);
`;
const rough=/* glsl */`
 roughnessFactor=clamp(roughnessFactor+.014-.184*polishRim+.077*fibersRim*liveRim,.218,.54);
 vec2 curlSlope=vec2(0.,1.)+.238*basinField.yz*vec2(2.36,1.95);
 vec2 fiberSlope=vec2(5.11*fiberField.y,0.)+12.38*fiberField.z*curlSlope;
 vec2 pressSlope=vec2(18.54,3.9)*pressField.yz-.44*pressField.z*fiberSlope;
 vec2 slopesRim=.0032*fiberSlope*rimFilter(layRim)+.0023*pressSlope*rimFilter(pressAtRim);
 // Map the derivatives to the actual folded surface. The common chart
 // metric cancels object scale and keeps the film stable during zoom.
 vec3 dxRim=-dFdx(vViewPosition),dyRim=-dFdy(vViewPosition);
 vec3 aRim=cross(dyRim,normal),bRim=cross(normal,dxRim);
 vec3 uRim=dFdx(alongRim)*aRim+dFdy(alongRim)*bRim;
 vec3 vRim=dFdx(rootRim)*aRim+dFdy(rootRim)*bRim;
 vec3 tiltRim=(slopesRim.x*uRim+slopesRim.y*vRim)*sign(dot(dxRim,aRim));
 tiltRim*=liveRim*shellRim/max(1.e-12,length(uRim)+.087*length(vRim));
 tiltRim*=min(1.,.152/max(.00001,length(tiltRim)));
 normal=normalize(normal-tiltRim);
`;
const wet=/* glsl */`
 #ifdef USE_CLEARCOAT
  material.clearcoat=clamp(material.clearcoat+.299*polishRim+.037*shellRim*liveRim,.11,.55);
  material.clearcoatRoughness=clamp(material.clearcoatRoughness-.149*polishRim+.043*fibersRim*liveRim,.147,1.);
  clearcoatNormal=normalize(mix(clearcoatNormal,normal,.449));
 #endif
`;

export function hydrateRim(m:T.MeshPhysicalMaterial){
 m.customProgramCacheKey=()=>"lab-fold-film-2";
 m.onBeforeCompile=s=>{
  const begin="#include <begin_vertex>",colour="#include <color_fragment>";
  const tilt="#include <normal_fragment_maps>",coat="#include <lights_physical_fragment>";
  s.vertexShader="attribute vec4 rimFrame; varying vec4 vRimFrame;\n"+
   s.vertexShader.replace(begin,begin+"\nvRimFrame=rimFrame;");
  s.fragmentShader=film+s.fragmentShader.replace(colour,colour+curve)
   .replace(tilt,tilt+rough).replace(coat,coat+wet);
 };
}
