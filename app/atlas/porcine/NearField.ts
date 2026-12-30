import * as T from "three";

// These are queries against scene geometry, not offsets on the image.
// The six tangential taps form a stable diffuse lobe on any surface.
// Two mip levels add wider reach. Only indirect terms are replaced:
// the task lamp and its directional shadow are evaluated separately.
const bounce=`
 if(nearOn>.5){
  mat3 worldToView=mat3(viewMatrix);
  vec3 pointWS=cameraPosition-vViewPosition*worldToView;
  vec3 nWS=normalize(nonPerturbedNormal*worldToView);
  vec3 src=(pointWS-nearOrigin)*nearScale.x+.5;
  vec3 edge=abs(src-.5);
  float blend=1.-smoothstep(.364,.493,max(max(edge.x,edge.y),edge.z));
  if(blend>0.){
    float cell=nearScale.y;
    vec3 peak=src+(cell*2.18)*nWS;
    vec3 dx=(vec3(1,0,0)-nWS*nWS.x)*(2.28*cell);
    vec3 dy=(vec3(0,1,0)-nWS*nWS.y)*(2.28*cell);
    vec3 dz=(vec3(0,0,1)-nWS*nWS.z)*(2.28*cell);
    vec4 closeField=(textureLod(nearCells,peak+dx,1.)+textureLod(nearCells,peak-dx,1.)
       +textureLod(nearCells,peak+dy,1.)+textureLod(nearCells,peak-dy,1.)
       +textureLod(nearCells,peak+dz,1.)+textureLod(nearCells,peak-dz,1.))/6.;
    vec4 wide=textureLod(nearCells,src+(cell*4.2)*nWS,2.);
    vec4 farField=textureLod(nearCells,src+(cell*7.6)*nWS,3.);
    vec4 energy=closeField*.65+wide*.53+farField*.46;
    float cover=(1.-exp(-2.42*max(0.,energy.a-.025)))*blend;
    vec3 tint=energy.rgb/max(energy.a,.036);
    reflectedLight.indirectDiffuse*=1.-cover*(.81-.83*tint);
    reflectedLight.indirectSpecular*=1.-cover*.74;
    #ifdef USE_CLEARCOAT
     clearcoatSpecularIndirect*=1.-cover*.71;
    #endif
    #ifdef USE_SHEEN
     sheenSpecularIndirect*=1.-cover*.66;
    #endif
  }
 }
`;

export class NearField{
 private readonly attached=new Map<T.MeshStandardMaterial,()=>void>();
 readonly enabled={value:0};
 private readonly scale:T.Vector2;
 constructor(private cells:T.Data3DTexture,private origin:T.Vector3,span:number){
  this.scale=new T.Vector2(1/span,1/cells.image.width);
 }
 bind(m:T.Material){
  if(!(m instanceof T.MeshStandardMaterial)||this.attached.has(m)||
   m.transparent||m instanceof T.MeshPhysicalMaterial&&m.transmission>0)return;
  const base=m.onBeforeCompile,cache=m.customProgramCacheKey;
  const key=cache.call(m);
  m.customProgramCacheKey=()=>key+"-near-field-v1";
  m.onBeforeCompile=(shader,renderer)=>{
   base.call(m,shader,renderer);
   shader.uniforms.nearCells={value:this.cells};
   shader.uniforms.nearOrigin={value:this.origin};
   shader.uniforms.nearScale={value:this.scale};
   shader.uniforms.nearOn=this.enabled;
   shader.fragmentShader="uniform highp sampler3D nearCells; uniform vec3 nearOrigin; uniform vec2 nearScale; uniform float nearOn;\n"+
    shader.fragmentShader.replace("#include <aomap_fragment>","#include <aomap_fragment>\n"+bounce);
  };
  const restore=()=>{
   m.removeEventListener("dispose",restore);
   this.attached.delete(m);
   m.customProgramCacheKey=cache;m.onBeforeCompile=base;m.needsUpdate=true;
  };
  m.addEventListener("dispose",restore);
  this.attached.set(m,restore);
  m.needsUpdate=true;
 }
 dispose(){
  this.enabled.value=0;
  for(const restore of this.attached.values())restore();
 }
}
