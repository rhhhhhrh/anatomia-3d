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
 float rimNoise(vec2 uv){
  vec2 lo=floor(uv),f=fract(uv);
  f=f*f*(3.-2.*f);
  float n=mix(mix(rimSeed(lo),rimSeed(lo+vec2(1,0)),f.x),
              mix(rimSeed(lo+vec2(0,1)),rimSeed(lo+vec2(1,1)),f.x),f.y);
  return n-.5;
 }
 float rimFilter(vec2 uv){
  return 1.-smoothstep(.34,1.37,length(fwidth(uv)));
 }
 float rimGrain(vec2 uv){
  return rimNoise(uv)*rimFilter(uv);
 }
`;
const curve=/* glsl */`
 // Crests carry shallow longitudinal fibres and small, broken-up
 // accumulations of fluid. The buried return has a much wider highlight.
 float alongRim=vRimFrame.x;
 float rootRim=vRimFrame.y;
 float liveRim=smoothstep(.048,.43,vRimFrame.w)*(1.-smoothstep(.075,.341,vRimFrame.z));
 float basinRim=rimGrain(vec2(2.36*alongRim,rootRim*1.95));
 float curlRim=rootRim+.238*basinRim;
 float fiberPath=rootRim+.238*rimNoise(vec2(2.36*alongRim,rootRim*1.95));
 vec2 layRim=vec2(alongRim*5.11,fiberPath*12.38);
 float fiberHeight=rimNoise(layRim);
 float fibersRim=fiberHeight*rimFilter(layRim);
 vec2 pressAtRim=vec2(alongRim*18.54,rootRim*3.9-.44*fiberHeight);
 float pressHeight=rimNoise(pressAtRim);
 float pressRim=pressHeight*rimFilter(pressAtRim);
 float dustRim=rimGrain(vec2(39.2*alongRim,rootRim*27.81));
 float crestRim=1.-smoothstep(.036,.227,abs(curlRim-.631-.048*pressRim));
 float pearlRim=smoothstep(.015,.366,basinRim+.282*pressRim);
 float ridgeRim=crestRim*pearlRim;
 float edgeRim=liveRim*smoothstep(.05,.29,rootRim);
 float innerRim=smoothstep(.44,.96,curlRim);
 float striaRim=liveRim*(.34*fibersRim+.23*pressRim+.29*basinRim+.09*dustRim);
 float shellRim=1.-smoothstep(.17,.40,abs(vRimFrame.z-.04));
 diffuseColor.rgb*=max(vec3(.4),vec3(1.+striaRim-.15*edgeRim*innerRim)
   +vec3(.054,.112,.094)*ridgeRim+vec3(.14,-.084,-.094)*basinRim*edgeRim);
 float polishRim=clamp(.065+.345*edgeRim+liveRim*(.23*basinRim+.39*ridgeRim+.11*pressRim),.025,1.);
`;
const rough=/* glsl */`
 roughnessFactor=clamp(roughnessFactor+.071-.196*polishRim+.093*fibersRim*liveRim,.16,.53);
 // Three.js uses view-space normals. Convert an intrinsic height
 // derivative through the local tangent frame, with a grazing-angle guard.
 vec2 slopesRim=vec2(dFdx(fiberHeight),dFdy(fiberHeight))*.095*rimFilter(layRim)
                +vec2(dFdx(pressHeight),dFdy(pressHeight))*.047*rimFilter(pressAtRim);
 slopesRim*=liveRim*shellRim;
 vec3 dxRim=-dFdx(vViewPosition),dyRim=-dFdy(vViewPosition);
 vec3 aRim=cross(dyRim,normal),bRim=cross(normal,dxRim);
 vec3 tiltRim=(slopesRim.x*aRim+slopesRim.y*bRim)*sign(dot(dxRim,aRim));
 tiltRim/=max(.00000001,.57*(length(aRim)+length(bRim))*max(.00001,length(fwidth(vRimFrame.xy))));
 tiltRim*=min(1.,.201/max(.00001,length(tiltRim)));
 normal=normalize(normal-tiltRim);
`;
const wet=/* glsl */`
 #ifdef USE_CLEARCOAT
  material.clearcoat=clamp(.137+.44*polishRim+.082*shellRim,.11,.69);
  material.clearcoatRoughness=clamp(.268-.191*polishRim+.054*fibersRim,.097,.31);
  clearcoatNormal=normalize(mix(clearcoatNormal,normal,.634));
 #endif
`;

export function hydrateRim(m:T.MeshPhysicalMaterial){
 m.customProgramCacheKey=()=>"lab-fold-film-1";
 m.onBeforeCompile=s=>{
  const begin="#include <begin_vertex>",colour="#include <color_fragment>";
  const tilt="#include <normal_fragment_maps>",coat="#include <lights_physical_fragment>";
  s.vertexShader="attribute vec4 rimFrame; varying vec4 vRimFrame;\n"+
   s.vertexShader.replace(begin,begin+"\nvRimFrame=rimFrame;");
  s.fragmentShader=film+s.fragmentShader.replace(colour,colour+curve)
   .replace(tilt,tilt+rough).replace(coat,coat+wet);
 };
}
