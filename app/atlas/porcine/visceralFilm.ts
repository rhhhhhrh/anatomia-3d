import * as T from "three";

// The capsule and the darker body share one rest-space field. Sample
// colour and normal at precisely the same position for each scale. The
// slope of the stretched grain has to follow the same axial compression.
const bodyFinish=/* glsl */`
 {
  float renal=visceralResponse.x;
  float cutFace=visceralResponse.y;
  vec3 p=(labCoord-benchOrigin)/benchScale.x;
  vec3 wash=p+.029*(body.brr-.5)+.006*(fine.rbb-.5);
  vec3 broad=wash*2.73+vec3(.21,.53,.61);
  vec4 hue=texture(benchData,broad);
  vec4 film=texture(benchSlope,broad);
  float stretch=.12+.48*renal;
  vec3 narrow=wash-stretch*benchAxis*dot(wash,benchAxis);
  vec3 uvw=narrow*10.63+.033*(hue.brr-.5)+vec3(.51,.24,.09);
  vec4 grainField=texture(benchData,uvw);
  vec4 bump=texture(benchSlope,uvw);
  float depth=visceralDepthValue;
  float roll=cutFace*(1.-smoothstep(.04,.74,depth));
  float scale=1.-smoothstep(.006,.024,length(fwidth(p)));
  float cord=(1.-smoothstep(.025,.18+.57*fwidth(grainField.g),grainField.g))*scale;
  float flush=smoothstep(.355,.71,hue.b+.23*(body.r-.5));
  float shade=.36*(hue.r-.5)+(.32+.21*cutFace)*(grainField.r-.5)
             +.17*(grainField.b-.5)-(.115-.073*renal)*cord;
  float wet=smoothstep(.29,.72,.68*hue.b+.32*body.r+.24*(grainField.b-.5)-.086*cord);
  vec3 tone=mix(vec3(1.01,1.041,.996),vec3(.932,.777,.829),flush);
  tone+=roll*vec3(.062,.096,.091)-depth*vec3(.049,.068,.05);
  diffuseColor.rgb*=clamp(tone*(1.+shade),vec3(.51),vec3(1.43));

  vec3 raw=bump.xyz-.5;
  float variance=max(0.,.25*bump.w-dot(raw,raw));
  float invSize=faceDirection/max(1.e-6,length(normalMatrix[0]));
  vec3 n=nonPerturbedNormal;
  vec3 relief=normalMatrix*(raw-stretch*benchAxis*dot(raw,benchAxis))*invSize;
  vec3 gloss=normalMatrix*(film.xyz-.5)*invSize;
  relief-=n*dot(relief,n);
  gloss-=n*dot(gloss,n);
  // The film smooths the smallest ridges; cutting exposes a rougher
  // underlying layer. Don't accumulate a second unrelated grain normal.
  vec3 skinSlope=gloss*(.184+.056*wet)+relief*(.21+.27*cutFace);
  normal=normalize(n-skinSlope-.094*tangentGrain*faceDirection);
  roughnessFactor=clamp(roughnessFactor+.037-.098*wet+.099*cord
    +.041*depth-.032*roll+.54*variance,.293,.635);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-gloss*.22-relief*(.059+.09*cutFace));
  #endif
  visceralWet=wet;
  visceralBlur=.063*cord+.62*variance+.031*depth;
 }
`;

// The standalone section chart stores existing relief in linear alpha.
// Four filtered central samples keep it continuous across magnified texels.
// Its gradients are expressed in UV, then lifted onto the deformed view
// plane. A cut, rotated piece or change in zoom never creates a new chart.
const chartFinish=/* glsl */`
 #ifdef USE_MAP
 {
  vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
  vec2 stepUV=max(1./vec2(textureSize(map,0)),.67*sqrt(ux*ux+uy*uy));
  vec2 u=vec2(stepUV.x,0.),v=vec2(0.,stepUV.y);
  vec2 grad=vec2(textureGrad(map,vMapUv+u,ux,uy).a-textureGrad(map,vMapUv-u,ux,uy).a,
                 textureGrad(map,vMapUv+v,ux,uy).a-textureGrad(map,vMapUv-v,ux,uy).a)*.5/stepUV;
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 a=cross(dy,nonPerturbedNormal),b=cross(nonPerturbedNormal,dx);
  float det=dot(a,dx);
  float invSize=1./max(1.e-6,length(normalMatrix[0]));
  float heightScale=benchScale.x*(.0047+.0014*visceralResponse.x);
  vec3 relief=(a*dot(grad,ux)+b*dot(grad,uy))*heightScale;
  relief*=faceDirection*sign(det)*invSize/max(abs(det),1.e-13);
  relief*=min(1.,(.263-.042*visceralResponse.x)*inversesqrt(max(dot(relief,relief),1.e-9)));
  float tooth=sampledDiffuseColor.a-.5;
  float moist=.49*(fine.b-.5)+.25*(body.r-.5)+.41*(pore.r-.5)+.69*tooth;
  float wet=smoothstep(-.126,.155,moist);
  normal=normalize(nonPerturbedNormal-relief-.224*tangentGrain*faceDirection);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-.52*relief-.086*tangentGrain*faceDirection);
  #endif
  // Keep all authored pigment, branch walls, margins and opacity intact.
  roughnessFactor=clamp(roughnessFactor+.033-.136*wet+.052*length(relief),.336,.65);
  visceralWet=wet*(1.-.39*visceralResponse.x);
  visceralBlur=.072*length(relief)+.062*visceralResponse.x;
 }
 #endif
`;

const wetFinish=/* glsl */`
 #include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
  material.clearcoat*=.62+.86*visceralWet;
  material.clearcoatRoughness=clamp(material.clearcoatRoughness+.049
     -.17*visceralWet+visceralBlur,.157,1.);
 #endif
`;

export function solidFinish(kind:"kidney"|"liver",cut:boolean,skin:T.MeshPhysicalMaterial){
 const chart=skin.userData.cutSurface;
 if(chart){
  // A hand-authored illustration or a different kind of map has no
  // guaranteed height encoding. Only the bench's own RGBA chart qualifies.
  const {width,height,data}=chart;
  if(!cut||!skin.userData.nativeGrain||skin.userData.lining||!(skin.map instanceof T.DataTexture)
   ||!(data instanceof Uint8Array)||skin.map.image.data!==data||skin.map.image.width!==width
   ||skin.map.image.height!==height||width<2||height<2||data.length!==4*width*height)return;
 }
 const kidney=kind==="kidney",nativeCut=cut&&!chart;
 const previous=skin.onBeforeCompile,key=skin.customProgramCacheKey();
 const response=new T.Vector2(kidney?1:0,cut?1:0);
 skin.userData.visceralShader=true;
 if(!chart){
  skin.clearcoat=cut?.128:kidney?.213:.186;
  skin.clearcoatRoughness=cut?.371:kidney?.298:.315;
  skin.specularIntensity=cut?.411:.461;
 }
 skin.customProgramCacheKey=()=>key+(chart?":solid-chart-v2":nativeCut?":solid-cut-v1":":solid-film-v1");
 skin.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  s.uniforms.visceralResponse={value:response};
  const start="#include <begin_vertex>",end="#include <lights_physical_fragment>";
  if(nativeCut){
   s.vertexShader="attribute float visceralDepth; varying float visceralDepthValue;\n"+
    s.vertexShader.replace(start,start+"\nvisceralDepthValue=visceralDepth;\n");
  }
  const header=nativeCut?"varying float visceralDepthValue;":"const float visceralDepthValue=0.;";
  s.fragmentShader=header+"\nuniform vec2 visceralResponse;\n"+s.fragmentShader.replace(end,
   "float visceralWet=.5;float visceralBlur=0.;\n"+(chart?chartFinish:bodyFinish)+wetFinish);
 };
}
