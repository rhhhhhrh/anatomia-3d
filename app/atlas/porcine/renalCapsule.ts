import * as T from "three";

// The coordinates of the intact left kidney are in atlas millimetres.
// These are procedural markings under the outer capsule. No branch is
// exposed as a labelled vessel, or copied onto the surface of a section.
const V=T.Vector3,step=2,reach=4.23,separation=12.5;
const halo=reach+step*Math.sqrt(3)*.5;

export function capsuleGrid(source:T.BufferGeometry){
 const {position:p,normal:n}=source.attributes;
 if(!p||p.itemSize!==3||!n||n.count!==p.count||n.itemSize!==3||p.count<32)return;
 const bounds=new T.Box3().setFromBufferAttribute(p as T.BufferAttribute);
 const size=bounds.getSize(new V()),center=bounds.getCenter(new V());
 if(!(size.x>0&&size.y>0&&size.z>0&&Math.max(...size.toArray())<140))return;
 const origin=bounds.min.clone().addScalar(-halo);
 const [nx,ny,nz]=size.clone().addScalar(2*halo).divideScalar(step).ceil().toArray();
 const nodes:{q:T.Vector3;normal:T.Vector3;seed:number}[]=[];
 let state=0x52454e41;
 const random=()=>{
  state^=state<<13;state^=state>>>17;state^=state<<5;
  return (state>>>0)/4294967296;
 };
 const indices=Array.from({length:p.count},(_,i)=>i);
 for(let i=indices.length;i>1;i--){
  const j=Math.floor(random()*i);
  [indices[j],indices[i-1]]=[indices[i-1],indices[j]];
 }
 for(const i of indices){
  const q=new V().fromBufferAttribute(p,i),normal=new V().fromBufferAttribute(n,i).normalize();
  // Avoid the hilum, concave pockets and corrupted normals. Start each
  // patch on the real specimen, never on the nearest cut edge.
  if(!(normal.dot(q.clone().sub(center))>5)||normal.lengthSq()<.99)continue;
  if(nodes.some(a=>a.q.distanceToSquared(q)<separation**2))continue;
  nodes.push({q,normal,seed:.01+.98*random()});
 }
 if(!nodes.length)return;
 // Two RGBA texels per cell. The complete support of a branch fits
 // inside its own region, even at the far corner of a voxel. No blend
 // between nearby coordinate systems and no per-frame search.
 const data=new Float32Array(8*nx*ny*nz);
 const radius=Math.ceil(halo/step),t=new V();
 for(const {q,normal,seed} of nodes){
  const [a,b,c]=q.clone().sub(origin).divideScalar(step).floor().toArray();
  for(let z=Math.max(0,c-radius);z<=Math.min(nz-1,c+radius);z++)
   for(let y=Math.max(0,b-radius);y<=Math.min(ny-1,b+radius);y++)
    for(let x=Math.max(0,a-radius);x<=Math.min(nx-1,a+radius);x++){
     t.set(x+.5,y+.5,z+.5).multiplyScalar(step).add(origin);
     if(t.distanceToSquared(q)>halo**2)continue;
     const k=8*(x+nx*(y+ny*z));
     q.toArray(data,k);data[k+3]=seed;
     normal.toArray(data,k+4);data[k+7]=reach;
    }
 }
 return {data,origin,nx,ny,nz,step,count:nodes.length};
}

const header=/* glsl */`
uniform highp sampler3D capsuleCells;
uniform vec4 capsuleOrigin;
vec2 capsuleAxis(float r){return vec2(cos(r),sin(r));}
// A main strand and an uneven, tapering side branch in the local plane.
// The strand varies continuously in width at sub-pixel scales.
float capsuleVein(vec2 uv,float angle,float phase,float width,float pixel){
 vec2 axis=capsuleAxis(angle);
 float x=dot(uv,axis),y=dot(uv,vec2(-axis.y,axis.x));
 float span=2.93+.75*sin(2.72*phase);
 float distanceAlong=clamp(x/span,0.,1.);
 float turn=.21*sin(phase*2.41)*x+.104*sin(2.67*x+phase)+.042*sin(6.4*x+2.3*phase);
 turn*=smoothstep(0.,.77,x);
 float radius=width*(1.-.84*distanceAlong);
 float core=abs(y-turn);
 float base=.71*(1.-smoothstep(.11*radius,radius+.75*pixel,core))
    +.29*(1.-smoothstep(.4*radius,2.74*radius+.83*pixel,core));
 base*=smoothstep(-.135,.068,x)*(1.-smoothstep(.62,1.,distanceAlong));
 float u=x-(.96+.345*cos(phase));
 float v=abs(y-turn-u*(.511+.326*cos(phase*2.07))-.052*sin(4.51*u));
 float fork=(1.-smoothstep(.003,.67*radius+.72*pixel,v))*smoothstep(-.061,.17,u)*(1.-smoothstep(.25,1.37,u));
 float root=x-(1.56+.524*sin(phase));
 float side=abs(y-turn+root*(.493+.17*sin(phase))+.064*sin(root*5.23));
 float minor=(1.-smoothstep(.002,.55*radius+.63*pixel,side))*smoothstep(-.086,.29,root)*(1.-smoothstep(.43,1.11,root));
 return max(base,max(.69*fork,.53*minor))*radius/(radius+.45*pixel);
}
`;

const capsule=/* glsl */`
 {
  vec3 loc=(labCoord-capsuleOrigin.xyz)*capsuleOrigin.w;
  ivec3 size=textureSize(capsuleCells,0);
  ivec3 cell=clamp(ivec3(floor(loc)),ivec3(0),ivec3(size.x/2-1,size.y-1,size.z-1));
  cell.x*=2;
  vec4 site=texelFetch(capsuleCells,cell,0);
  float px=max(.001,length(fwidth(labCoord))*.574);
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 mount=labCoord-benchOrigin;
  vec4 veil=texture(benchData,.257*mount+.071*(fine.rgb-.5));
  vec4 satin=texture(benchData,.043*mount+.129*(body.bbr-.5));
  float coarse=smoothstep(.24,.79,satin.b+.17*(fine.g-.5));
  float branch=0.,shroud=0.;
  if(site.w>0.&&px<1.12){
   vec4 patchAxis=texelFetch(capsuleCells,cell+ivec3(1,0,0),0);
   vec3 normalAt=patchAxis.xyz;
   vec3 lateral=normalize(cross(normalAt,abs(normalAt.y)<.87?vec3(0.,1.,0.):vec3(0.,0.,1.)));
   vec3 depth=cross(normalAt,lateral),delta=labCoord-site.xyz;
   float lift=dot(delta,normalAt);
   vec2 uv=vec2(dot(delta,lateral),dot(delta,depth));
   float phase=site.w*6.2831853;
   uv+=.078*(veil.gb-.5)+.076*lift*vec2(cos(phase),sin(phase));
   float r=length(delta);
   float fade=(1.-smoothstep(patchAxis.w*.63,patchAxis.w,r))*(1.-smoothstep(.26,1.12,px))
    *(1.-smoothstep(.49,1.17,abs(lift)));
   float girth=.146+.06*cos(phase*4.77);
   uv*=1.063+.179*sin(phase*3.44);
   float v0=capsuleVein(uv,phase,phase,girth,px);
   float v1=capsuleVein(uv,phase+2.063+.505*sin(3.1*phase),phase+2.46,girth*.88,px);
   float v2=capsuleVein(uv,phase+3.29-.34*cos(1.5*phase),phase+4.11,girth*.627,px);
   float v3=capsuleVein(uv,phase+4.47+.42*cos(2.13*phase),phase+1.11,girth*.78,px);
   branch=fade*max(max(v0,v1),max(v2,v3))*(.71+.22*sin(phase*8.1)+.163*coarse);
   shroud=fade*(1.-smoothstep(.09,1.86,r));
  }
  float micro=(veil.g-.5)*.108+(satin.r-.5)*.215;
  float veilLine=(1.-smoothstep(.02,.091,veil.g))*(1.-smoothstep(.13,.52,px));
  diffuseColor.rgb*=vec3(.91,.848,.816)*(1.+micro+.068*veilLine+.141*(coarse-.5)-.088*shroud);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.074,.021,.036),min(.698,branch*.882));
  // A continuous sheen covers the subcapsular markings. Surface gradients
  // are computed outside the branch so a cell boundary cannot flash.
  vec3 a=cross(dy,normal),b=cross(normal,dx);
  float height=.006*branch-.021*shroud+.016*(veil.b-.5)+.025*(satin.g-.5);
  vec3 tilt=(dFdx(height)*a+dFdy(height)*b)*sign(dot(dx,a))/
   max(1.e-10,abs(dot(dx,a))*length(normalMatrix[0]));
  tilt*=min(1.,.122/max(.00001,length(tilt)));
  normal=normalize(normal-tilt);
  roughnessFactor=clamp(roughnessFactor-.048+.091*(satin.g-.5)-.037*branch,.272,.55);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-.56*tilt);
  #endif
 }
`;

// Attach only to the standalone, uncut outer material. Fragments share
// their parent's material until the bench disposes the last reference.
export function renalCapsule(source:T.BufferGeometry,m:T.MeshPhysicalMaterial){
 if(m.userData.renalCapsule||m.userData.lining||m.userData.cutSurface||m.userData.visceral!=="kidney-l")return;
 const field=capsuleGrid(source);if(!field)return;
 const {origin,step,nx,ny,nz,data}=field;
 const map=new T.Data3DTexture(data,2*nx,ny,nz);
 map.type=T.FloatType;map.format=T.RGBAFormat;
 map.minFilter=map.magFilter=T.NearestFilter;map.generateMipmaps=false;map.needsUpdate=true;
 const anchor=new T.Vector4(origin.x,origin.y,origin.z,1/step);
 const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+":renal-capsule-v1";
 m.userData.renalCapsule=true;
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  s.uniforms.capsuleCells={value:map};s.uniforms.capsuleOrigin={value:anchor};
  const end="#include <lights_physical_fragment>";
  s.fragmentShader=header+s.fragmentShader.replace(end,capsule+end);
 };
 const release=()=>{m.removeEventListener("dispose",release);map.dispose()};
 m.addEventListener("dispose",release);
}
