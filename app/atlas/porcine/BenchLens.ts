import * as T from "three";
import {filmSamples} from "../FilmPass";

// A close work distance, with the entire volume of the specimen in focus.
// Only taps on the far side of the focus interval contribute to the out-
// of-focus table. The hands, tissues and tool edges keep the native raster.
const vertexShader=`
 varying vec2 tc;
 void main(){
  tc=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
 }`;
const fragmentShader=`
 varying vec2 tc;
 uniform highp sampler2D beauty,depthMap;
 uniform vec2 pixel,range,frustum,offset;
 uniform float farFocus;
 uniform float lens;
 float depthAt(vec2 uv){
  float d=textureLod(depthMap,uv,0.).r;
  return range.x*range.y/(range.y-d*(range.y-range.x));
 }
 vec3 point(vec2 uv,float d){return vec3((uv*2.-1.+offset)*frustum*d,-d);}
 const mat2 spiral=mat2(-.737369,.67549,-.67549,-.737369);
 // At a shallow roll the nearest two depth samples may be on opposite
 // sheets. Estimate just the receiver's tangent over a small symmetric
 // neighbourhood. Reject a sweep across a silhouette or deep opening.
 float lipBias(float z,float joint,inout vec3 normal){
  if(joint<=.001)return 0.;
  float r=clamp(.004/(z*frustum.y*pixel.y),2.5,11.5);
  vec2 dx=vec2(r*pixel.x,0.),dy=vec2(0.,r*pixel.y);
  float a=depthAt(tc-dx),b=depthAt(tc+dx),c=depthAt(tc-dy),d=depthAt(tc+dy);
  float jump=max(abs(a+b-2.*z),abs(c+d-2.*z));
  if(jump>=.022)return 0.;
  vec3 across=point(tc+dx,b)-point(tc-dx,a);
  vec3 along=point(tc+dy,d)-point(tc-dy,c);
  vec3 n=cross(across,along);
  n/=max(1.e-8,length(n));
  float support=joint*(1.-smoothstep(.010,.022,jump))*smoothstep(.17,.5,n.z);
  float kink=1.-dot(normal,n);
  normal=normalize(mix(normal,n,.93*support*smoothstep(.0003,.016,kink)));
  return min(.0034,.00054+.42*jump)*support;
 }
 float localShadow(float z,vec3 center,vec3 normal,vec2 ray,float joint){
  float bias=lipBias(z,joint,normal);
  // Scale the footprint in scene space so zooming keeps the contact
  // shadows attached to the same folds and rims.
  float reach=clamp(.14/(z*frustum.y*pixel.y),5.,68.);
  float occlusion=0.;
  for(int i=0;i<18;++i){
   ray=spiral*ray;
   vec2 uv=tc+pixel*ray*(1.6+reach*pow((float(i)+.5)/18.,1.74));
   float d=depthAt(uv);
   vec3 delta=point(uv,d)-center;
   float w=length(delta);
   float up=max(0.,(dot(normal,delta)-bias)/max(.00015,w)-.073);
   occlusion+=up*(1.-smoothstep(.035,.39,w));
  }
  return 1.-min(.42,occlusion*.093);
 }
 vec3 blurDesk(float z,vec3 color,vec2 ray){
  float defocus=smoothstep(farFocus,farFocus+2.25,z);
  float rad=defocus*min(12.,.009/pixel.y)*lens;
  if(rad<.75)return color;
  float sum=1.;
  for(int i=0;i<20;i++){
   ray=spiral*ray;
   vec2 q=tc+ray*pixel*rad*sqrt((float(i)+.5)*.05);
   float weight=smoothstep(farFocus-.06,farFocus+.16,depthAt(q));
   color+=weight*textureLod(beauty,q,0.).rgb;
   sum+=weight;
  }
  return color/sum;
 }
 void main(){
  float depth=depthAt(tc);
  vec3 center=point(tc,depth);
  vec3 v=cross(dFdx(center),dFdy(center));
  vec3 normal=v/max(1.e-8,length(v));
  float phi=6.28318*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec2 ray=vec2(cos(phi),sin(phi));
  vec4 lit=textureLod(beauty,tc,0.);
  vec3 color=lit.rgb;
  if(depth<=farFocus){
   color*=localShadow(depth,center,normal,ray,clamp(lit.a-1.,0.,1.));
  }else{
   color=blurDesk(depth,color,ray);
  }
  vec2 frame=tc-.5;
  float shadow=mix(.99,.89,smoothstep(.01,.42,dot(frame,frame)));
  color*=shadow*(1.-.117*smoothstep(farFocus,farFocus+3.,depth));
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;

export class BenchLens{
 private layer=new T.Scene();
 private camera=new T.Camera();
 private cached?:T.WebGLRenderTarget;
 private samples?:number[];
 private uniforms={
   beauty:{value:null as T.Texture|null},depthMap:{value:null as T.Texture|null},
   pixel:{value:new T.Vector2()},range:{value:new T.Vector2()},
   frustum:{value:new T.Vector2()},offset:{value:new T.Vector2()},farFocus:{value:1},lens:{value:1}
 };
 private pass=new T.Mesh(new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3)),
  new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:this.uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending}));
 constructor(){this.pass.frustumCulled=false;this.layer.add(this.pass)}
 draw(device:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera,farFocus:number,lens:number){
  const {width:w,height:h}=device.domElement;
  if(!w||!h||w*h>4300000||!device.extensions.has("EXT_color_buffer_float"))return false;
  const gl=device.getContext() as WebGL2RenderingContext;
  this.samples??=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)??[]);
  const msaa=filmSamples(w,h,this.samples);
  if(this.cached?.samples!==msaa){
   this.cached?.dispose();
   this.cached=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples:msaa,
    depthBuffer:true,resolveDepthBuffer:true,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)});
  }else this.cached.setSize(w,h);
  const map=this.cached,old=device.getRenderTarget(),u=this.uniforms;
  try{
   device.setRenderTarget(map);
   device.render(scene,camera);
  }finally{device.setRenderTarget(old)}
  u.beauty.value=map.texture;u.depthMap.value=map.depthTexture;
  u.range.value.set(camera.near,camera.far);
  u.pixel.value.set(1/w,1/h);
  u.frustum.value.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
  u.offset.value.set(camera.projectionMatrix.elements[8],camera.projectionMatrix.elements[9]);
  u.farFocus.value=farFocus;u.lens.value=lens;
  device.render(this.layer,this.camera);
  return true;
 }
 drop(){
  this.cached?.dispose();this.cached=undefined;
  this.uniforms.beauty.value=null;this.uniforms.depthMap.value=null;
 }
 dispose(){this.drop();this.pass.geometry.dispose();this.pass.material.dispose()}
}
