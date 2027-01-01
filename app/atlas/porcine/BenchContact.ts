import * as T from "three";

// A fixed orthographic receiver below the pad measures distance to the
// UNDERSIDE of actual geometry. Red = narrow contact, green = medium and
// blue = broad occlusion. Each channel fades with height before filtering,
// so a lifted tool, a toroidal handle and a concave cut cast distinct masks.
const halfWidth=6.6,halfHeight=3.85;
const contactVertex=`
 varying vec3 benchPoint;
 uniform vec2 shear;
 void main(){
   vec4 p=modelMatrix*vec4(position,1.);
   benchPoint=p.xyz;
   p.xy+=shear*p.z;
   gl_Position=projectionMatrix*viewMatrix*p;
   if(dot(shear,shear)>0.)gl_Position.z=-gl_Position.z;
 }`;
const contactFragment=`
 varying vec3 benchPoint;
 uniform float density;
 uniform vec2 shear;
 void main(){
   vec2 delta=vec2(benchPoint.x-4.65,abs(benchPoint.y)-1.64);
   float floorHeight=.09*(1.-smoothstep(1.28,1.365,length(delta)));
   float height=max(0.,benchPoint.z-floorHeight);
   vec3 weight=exp2(-height*vec3(12.,4.6,1.95));
   if(dot(shear,shear)>0.){
     // Height bands are interpolated before filtering. A thin tool lying
     // on the pad has a narrow shadow, a raised object a wider penumbra.
     float mid=smoothstep(.04,.64,height),high=smoothstep(.51,1.7,height);
     weight=vec3(1.-mid,mid-high,high);
   }
   gl_FragColor=vec4(density*weight,1.);
 }`;

// Resolve the two irradiance terms once per pose. A full-resolution camera
// orbit then costs a single lookup on the physical pad, regardless of DPR.
const filterMask=`
 varying vec2 padCoord;
 uniform sampler2D benchMask,benchKey;
 void main(){
  vec2 stepSize=vec2(1./768.,1./448.);
  // Average adjacent mip texels at both radii. This keeps the softer lobes
  // continuous at high magnification, including around thin finger loops.
  vec2 diagonal=vec2(1.,-1.);
  float tight=textureLod(benchMask,padCoord,1.32).r;
  vec2 midStep=stepSize*3.7;
  float medium=.25*(textureLod(benchMask,padCoord+midStep,3.).g+
       textureLod(benchMask,padCoord-midStep,3.).g+
       textureLod(benchMask,padCoord+midStep*diagonal,3.).g+
       textureLod(benchMask,padCoord-midStep*diagonal,3.).g);
  vec2 farStep=stepSize*8.1;
  float broad=.25*(textureLod(benchMask,padCoord+farStep,4.32).b+
       textureLod(benchMask,padCoord-farStep,4.32).b+
       textureLod(benchMask,padCoord+farStep*diagonal,4.32).b+
       textureLod(benchMask,padCoord-farStep*diagonal,4.32).b);
  float shade=clamp(.44*tight+.47*medium+.44*broad,0.,.86);
  vec2 offset=stepSize*5.5;
  vec2 penumbra=.25*(textureLod(benchKey,padCoord+offset,3.66).gb+
       textureLod(benchKey,padCoord-offset,3.66).gb+
       textureLod(benchKey,padCoord+offset*diagonal,3.66).gb+
       textureLod(benchKey,padCoord-offset*diagonal,3.66).gb);
  float shadow=textureLod(benchKey,padCoord,1.23).r+
    mix(textureLod(benchKey,padCoord,2.45).g,penumbra.x,.33)+
    mix(penumbra.y,textureLod(benchKey,padCoord,4.33).b,.51);
  float focus=1.-mix(textureLod(benchKey,padCoord,.82).a,textureLod(benchKey,padCoord,1.86).a,.48);
  gl_FragColor=vec4(shade,clamp(shadow,0.,1.),focus,1.);
 }`;

const receiver=`
  vec2 padCoord=benchXY*vec2(${.5/halfWidth},${-.5/halfHeight})+.5;
  vec3 loss=texture2D(benchCoverage,padCoord).rgb;
  outgoingLight*=(1.-loss.x)*(1.-loss.y*vec3(.59,.53,.48));

  // The transparent dishes touch the pad only along their narrow annular
  // foot. The offset shadow and transmitted catchlight follow the key.
  vec2 dishPoint=vec2(benchXY.x-4.65,abs(benchXY.y)-1.64);
  float dishRadius=length(dishPoint);
  float support=abs(dishRadius-1.32);
  vec2 lightStep=benchSlope*vec2(1.,sign(benchXY.y));
  float edge=length(dishPoint-.23*lightStep);
  float vessel=.27*exp2(-17.*support)+.40*exp2(-62.*support);
  vessel+=.095*(1.-smoothstep(1.29,1.37,dishRadius))+.12*exp2(-8.*abs(edge-1.394));
  outgoingLight*=1.-vessel;
  float gathered=loss.z*(1.-smoothstep(1.24,1.38,dishRadius));
  outgoingLight+=gathered*(outgoingLight*vec3(.84,1.2,1.14)+vec3(.043,.078,.079));
  float through=length(dishPoint-.35*lightStep);
  outgoingLight+=vec3(.007,.020,.022)*exp2(-53.*abs(through-1.30))*
    smoothstep(1.33,1.49,dishRadius);
`;

// Send light from each illuminated triangle towards the receiving glass.
// Compare its footprint before / after refraction to estimate the local
// concentration. This is a single-interface approximation for a broad
// lamp. Only the spare alpha of the existing key atlas is affected.
function converging(shear:T.Vector2,ior:number){
 const m=new T.ShaderMaterial({
   uniforms:{shear:{value:shear},eta:{value:1/ior},reach:{value:0}},
   vertexShader:`
    uniform vec2 shear;
    uniform float eta;
    varying vec2 straight,bent;
    varying float lit;
    void main(){
     vec3 p=(modelMatrix*vec4(position,1.)).xyz;
     vec3 n=normalize(transpose(mat3(viewMatrix))*normalMatrix*normal);
     vec3 fromLamp=normalize(vec3(shear,-1.));
     lit=-dot(fromLamp,n);
     vec3 through=refract(fromLamp,n,eta);
     float h=max(0.,p.z-.09);
     straight=p.xy+shear*h;
     bent=p.xy+h*through.xy/max(.19,-through.z);
     gl_Position=projectionMatrix*viewMatrix*vec4(bent,.09,1.);
    }`,
   fragmentShader:`
    varying vec2 straight,bent;
    varying float lit;
    uniform float reach;
    float area(vec2 p){
     vec2 a=dFdx(p),b=dFdy(p);
     return abs(a.x*b.y-a.y*b.x);
    }
    void main(){
     float ratio=area(straight)/max(1.e-9,area(bent));
     float energy=clamp((ratio-.85)*.285,0.,.89)*smoothstep(.015,.39,lit);
     gl_FragColor=vec4(0.,0.,0.,energy*reach);
    }`,
   side:T.DoubleSide,transparent:true,toneMapped:false,depthTest:false,depthWrite:false,
   blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.OneFactor,
   blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
 });
 m.forceSinglePass=true;
 return m;
}

type ProxyMesh=T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
type Contact={shape:ProxyMesh;version:number;stamp:number;
 optical?:{light:ProxyMesh;shade:T.ShaderMaterial}};

/** No screen-facing geometry or hit targets. Pure camera turns reuse the
 * existing height field. The meshes, indices and transforms remain owned
 * by each specimen; only the lightweight proxies live in this scene. */
export class BenchContact{
 private readonly mask=new T.WebGLRenderTarget(768,448,{
   depthBuffer:true,stencilBuffer:false,generateMipmaps:true,
   minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter
 });
 private readonly scene=new T.Scene();
 private readonly keyMask=this.mask.clone();
 private readonly coverage=new T.WebGLRenderTarget(768,448,{depthBuffer:false,stencilBuffer:false});
 private readonly filter=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms:{benchMask:{value:this.mask.texture},benchKey:{value:this.keyMask.texture}},
   vertexShader:"varying vec2 padCoord;void main(){padCoord=uv;gl_Position=vec4(position.xy,0.,1.);}",
   fragmentShader:filterMask,toneMapped:false,depthWrite:false,depthTest:false
 }));
 private readonly shear=new T.Vector2();
 private readonly camera=new T.OrthographicCamera(-halfWidth,halfWidth,halfHeight,-halfHeight,.01,3.63);
 private readonly solids=this.finish(1);
 private readonly clear=this.finish(.51);
 private readonly contacts=new Map<T.Mesh,Contact>();
 private stamp=0;
 private dirty=true;
 constructor(private subjects:T.Object3D[],pad:T.MeshStandardMaterial,private light:T.Vector3){
   this.mask.texture.name="bench.underside";
   this.keyMask.texture.name="bench.penumbra";
   this.coverage.texture.name="bench.irradiance";
   this.filter.frustumCulled=false;
   this.scene.background=new T.Color(0);
   this.camera.position.set(0,0,-.11);this.camera.up.set(0,-1,0);this.camera.lookAt(0,0,0);
   const patch=pad.onBeforeCompile;
   const originalKey=pad.customProgramCacheKey();
   pad.customProgramCacheKey=()=>originalKey+"-contact-3";
   pad.onBeforeCompile=(program,device)=>{
     patch.call(pad,program,device);
     program.uniforms.benchCoverage={value:this.coverage.texture};
     program.uniforms.benchSlope={value:this.shear};
     program.vertexShader="varying vec2 benchXY;\n"+program.vertexShader
       .replace("#include <begin_vertex>","#include <begin_vertex>\n benchXY=position.xy;");
     program.fragmentShader="varying vec2 benchXY; uniform highp sampler2D benchCoverage; uniform vec2 benchSlope;\n"+program.fragmentShader
       .replace("#include <opaque_fragment>",receiver+"\n#include <opaque_fragment>");
   };
 }
 private finish(density:number){
   return new T.ShaderMaterial({uniforms:{density:{value:density},shear:{value:this.shear}},
     vertexShader:contactVertex,fragmentShader:contactFragment,
     side:T.DoubleSide,toneMapped:false});
 }
 private collect=(item:T.Object3D)=>{
   if(!(item instanceof T.Mesh))return;
   const geo=item.geometry,mat=item.material;
   if(!geo.attributes.position||!mat.visible||mat.opacity<=0)return;
   let finish=mat.transparent?this.clear:this.solids;
   let source=this.contacts.get(item);
   if(!source){
     const shape=new T.Mesh(geo,finish);
     shape.matrixAutoUpdate=false;shape.frustumCulled=false;
     source={shape,version:-1,stamp:this.stamp};
     this.contacts.set(item,source);this.scene.add(shape);
   }
   const load=mat.transparent?mat.userData.dishLight?.value:0;
   if(load>0&&Number.isFinite(load)&&load<=1&&geo.attributes.normal&&mat.ior>1){
     if(!source.optical){
       const light=new T.Mesh(geo,converging(this.shear,mat.ior));
       light.matrixAutoUpdate=false;light.frustumCulled=false;
       this.scene.add(light);source.optical={light,shade:this.finish(.51)};
     }
     const {light,shade}=source.optical;
     if(light.material.uniforms.reach.value!==load)this.dirty=true;
     light.geometry=geo;light.matrix.copy(item.matrixWorld);light.matrixWorldNeedsUpdate=true;
     light.material.uniforms.reach.value=load;
     shade.uniforms.density.value=.51-load*.384;
     finish=shade;
   }else if(source.optical){
     this.removeLight(source);this.dirty=true;
   }
   const {shape}=source;
   const version=geo.attributes.position.version;
   if(shape.geometry!==geo||shape.material!==finish||version!==source.version||!shape.matrix.equals(item.matrixWorld)){
     shape.geometry=geo;shape.material=finish;
     shape.matrix.copy(item.matrixWorld);shape.matrixWorldNeedsUpdate=true;
     source.version=version;this.dirty=true;
   }
   source.stamp=this.stamp;
 };
 private removeLight(c:Contact){
   if(!c.optical)return;
   const {light,shade}=c.optical;
   this.scene.remove(light);light.material.dispose();shade.dispose();
   c.optical=undefined;
 }
 update(device:T.WebGLRenderer){
   this.stamp++;
   for(const subject of this.subjects){
     subject.updateWorldMatrix(true,true);subject.traverseVisible(this.collect);
   }
   for(const [mesh,entry] of this.contacts){
     if(entry.stamp!==this.stamp){
       this.removeLight(entry);this.scene.remove(entry.shape);this.contacts.delete(mesh);this.dirty=true;
     }
   }
   const x=-this.light.x/this.light.z,y=-this.light.y/this.light.z;
   if(!this.dirty&&x===this.shear.x&&y===this.shear.y)return false;
   const previous=device.getRenderTarget();
   try{
     for(const c of this.contacts.values())if(c.optical)c.optical.light.visible=false;
     this.shear.set(0,0);
     device.setRenderTarget(this.mask);
     device.render(this.scene,this.camera);
     for(const c of this.contacts.values())if(c.optical)c.optical.light.visible=true;
     this.shear.set(x,y);
     device.setRenderTarget(this.keyMask);
     device.render(this.scene,this.camera);
     device.setRenderTarget(this.coverage);
     device.render(this.filter,this.camera);
     this.dirty=false;
   }finally{device.setRenderTarget(previous)}
   return true;
 }
 dispose(){
   this.contacts.forEach(c=>this.removeLight(c));
   this.contacts.clear();this.scene.clear();
   this.mask.dispose();this.keyMask.dispose();this.coverage.dispose();
   this.filter.geometry.dispose();this.filter.material.dispose();
   this.solids.dispose();this.clear.dispose();
 }
}
