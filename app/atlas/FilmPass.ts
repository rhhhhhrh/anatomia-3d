import * as T from "three";
import {standardAperture,type Look} from "./appearance";

// All shading is linear until the last pass. A modest toe in the shadows
// preserves dark vessels and joint spaces. The shoulder rolls off the bright
// reflectors without blowing out the pale surfaces of the skeleton.
export const finishGLSL=/* glsl */`
vec3 printLight(vec3 x,float film){
 x=max(x,vec3(0.));
 vec3 toe=x/(x+vec3(.024));
 x*=mix(vec3(1.),.66+.42*toe,film);
 float y=dot(x,vec3(.2126,.7152,.0722));
 x=mix(vec3(y),x,1.-film*.055);
 vec3 edge=max(x-vec3(.45),vec3(0.));
 x=min(x,vec3(.45))+edge/(1.+edge/.555);
 return clamp(x,0.,1.);
}
`;

const vertexShader=/* glsl */`
varying vec2 tc;
void main(){
 tc=position.xy*.5+.5;
 gl_Position=vec4(position.xy,0.,1.);
}
`;
const fragmentShader=/* glsl */`
varying vec2 tc;
uniform sampler2D beauty;
uniform highp sampler2D zBuffer;
uniform sampler2D surfaceId;
uniform vec4 focus;
uniform vec4 scale;
uniform vec4 settings;
${finishGLSL}
const mat2 spiral=mat2(-.737368878,.675490294,-.675490294,-.737368878);
float printLuma(vec3 v){return dot(v,vec3(.2126,.7152,.0722));}
float sharp(float x){return clamp(x,0.,1.);}
float square(float x){return x*x;}
// Relative optical separation in pixels, using the second sample as
// reference in the reciprocal-depth projection.
float separation(float a,float b){
 return (a-b)*scale.z/max(.000001,1.-settings.w*b);
}

// The opaque prepass stores an ID and a tissue response. Light diffuses
// farther in the red band. Do not diffuse across silhouettes, transparency,
// different structures, or the two exposed sides of a section.
vec3 soften(vec3 color,vec4 material,float depth){
 float radius=material.r*scale.w;
 if(radius<.65||material.a<.99)return color;
 vec3 sum=color,weights=vec3(1.);
 vec2 direction=vec2(.707,.707);
 float shine=smoothstep(.5,1.3,max(color.r,max(color.g,color.b)));
 for(int i=0;i<12;i++){
   float t=(float(i)+.65)/12.;
   vec2 where=tc+scale.xy*direction*(.65+t*t*radius);
   vec4 id=textureLod(surfaceId,where,0.);
   float dz=separation(textureLod(zBuffer,where,0.).r,depth);
   vec4 nearby=textureLod(beauty,where,0.);
   float same=1.-step(.001,distance(id.gb,material.gb));
   float valid=same*nearby.a/(1.+square(dz/(1.2+.64*radius)));
   vec3 w=exp2(-vec3(2.2,7.5,16.)*(t*t))*valid;
   sum+=w*min(nearby.rgb,color+.31);
   weights+=w;
   direction=spiral*direction;
 }
 vec3 soft=sum/weights;
 float strength=material.r*(1.-.87*shine);
 return color+strength*vec3(.75,.55,.34)*(soft-color);
}

// Focus is measured in the active lens depth buffer, at the point
// selected on the specimen. Depth discontinuities reject foreground colour
// leaking onto a distant surface. Ambient colour is not baked into the mesh.
vec3 lens(vec3 color,float depth,float focal){
 if(settings.y<=0.||depth>=1.)return color;
 float gap=separation(depth,focal);
 float r=settings.y*clamp((abs(gap)-focus.w*.051)*.055,0.,focus.w*.017);
 if(r<.58)return color;
 vec3 sum=color;
 float weight=1.;
 vec2 d=vec2(.5299,.848);
 float fall=sign(gap);
 int taps=settings.z>.5?24:8;
 for(int i=0;i<24;i++){
   if(i>=taps)break;
   vec2 p=tc+scale.xy*d*r*sqrt((float(i)+.5)/float(taps));
   vec4 sampleColor=textureLod(beauty,p,0.);
   float z=textureLod(zBuffer,p,0.).r;
   float dz=separation(z,focal)*fall;
   float valid=smoothstep(-.5,.38, dz/max(1.,abs(gap)))*step(z,.99998);
   float bokeh=1.+1.2*smoothstep(.37,1.5,printLuma(sampleColor.rgb));
   sum+=valid*bokeh*sampleColor.rgb;
   weight+=valid*bokeh*sampleColor.a;
   d=spiral*d;
 }
 return mix(color,sum/weight,smoothstep(.58,2.8,r));
}
void main(){
 vec4 src=textureLod(beauty,tc,0.);
 if(src.a<=.0001){gl_FragColor=vec4(0.);return;}
 vec3 color=src.rgb/src.a;
 float depth=textureLod(zBuffer,tc,0.).r;
 if(src.a>.985&&depth<.99999){
   if(settings.z>.5)color=soften(color,textureLod(surfaceId,tc,0.),depth);
   if(settings.y>0.){
     float target=textureLod(zBuffer,clamp(focus.xy,vec2(0.),vec2(1.)),0.).r;
     float focal=target<.99999?target:focus.z;
     color=lens(color,depth,focal);
   }
 }
 gl_FragColor=vec4(printLight(color,settings.x),src.a);
 #include <colorspace_fragment>
 gl_FragColor.rgb*=src.a;
}
`;

// Bound the sum of multisample and resolve textures on large desktop
// displays. Rendering never depends on float color buffers being enabled.
export function filmSamples(width:number,height:number,supported:number[]){
 const limit=width*height<=1150000?4:width*height<=2350000?2:0;
 return Math.max(0,...supported.filter(v=>Number.isSafeInteger(v)&&v>0&&v<=limit));
}
// One central frame is always available immediately. Subsequent paired
// samples cover a rotated pixel pattern and a finite key light. Opposite
// offsets cancel exactly so labels, picking and cut guides never drift.
const offsets=[
 [0,0,0,0],
 [-.354,.152,-.057,.028],[.354,-.152,.057,-.028],
 [.152,.354,.022,.061],[-.152,-.354,-.022,-.061]
] as const;
export function filmFrame(width:number,height:number,pass:number){
 const budget=width*height;
 const count=budget>3200000?1:budget>1450000?3:5;
 const [x,y,h,v]=offsets[pass]??offsets[0];
 return {x,y,h,v,count};
}
const displayFragment=/* glsl */`
varying vec2 tc;
uniform sampler2D resolved;
void main(){
 vec4 c=textureLod(resolved,tc,0.);
 if(c.a<=.0001){gl_FragColor=vec4(0.);return;}
 gl_FragColor=vec4(c.rgb/c.a,c.a);
 #include <colorspace_fragment>
 gl_FragColor.rgb*=c.a;
}
`;

export class FilmPass{
 private resolved?:T.WebGLRenderTarget;
 private output=new T.Scene();
 private screen=new T.ShaderMaterial({vertexShader,fragmentShader:displayFragment,uniforms:{resolved:{value:null}},
   depthTest:false,depthWrite:false,blending:T.NoBlending});
 private image?:T.WebGLRenderTarget;
 private motion?:T.WebGLRenderTarget;
 private supported?:number[];
 private camera=new T.Camera();
 private uniforms={
   beauty:{value:null as T.Texture|null},
   zBuffer:{value:null as T.DepthTexture|null},
   surfaceId:{value:null as T.Texture|null},
   focus:{value:new T.Vector4()},
   scale:{value:new T.Vector4()},
   settings:{value:new T.Vector4()},
 };
 private scene=new T.Scene();
 private mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 constructor(){
   const geometry=new T.BufferGeometry();
   geometry.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
   const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:this.uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending});
   this.mesh=new T.Mesh(geometry,mat);this.mesh.frustumCulled=false;
   this.scene.add(this.mesh);
   const screen=new T.Mesh(geometry,this.screen);screen.frustumCulled=false;this.output.add(screen);
 }
 target(renderer:T.WebGLRenderer,w:number,h:number,still=true){
   const gl=renderer.getContext() as WebGL2RenderingContext;
   if(!renderer.extensions.has("EXT_color_buffer_float")||w*h>4300000)return;
   this.supported??=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)??[]);
   const samples=filmSamples(w,h,this.supported);
   // Keep a full-resolution linear pass during interaction. The mesh,
   // depth and lighting stay active. Reuse a single-sample target instead
   // of rebuilding the multisample buffers at every stop and start.
   if(this.motion&&(this.motion.width!==w||this.motion.height!==h||!samples)){
     this.motion.dispose();this.motion=undefined;
   }
   if(!still&&samples){
     this.motion??=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:true});
     this.uniforms.beauty.value=this.motion.texture;
     return this.motion;
   }
   if(this.image?.samples!==samples){
     this.image?.dispose();
     this.image=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples,depthBuffer:true,resolveDepthBuffer:false});
   }else this.image.setSize(w,h);
   this.uniforms.beauty.value=this.image.texture;
   return this.image;
 }
 present(renderer:T.WebGLRenderer,front:T.WebGLRenderTarget,screen:T.Vector4,anchor:T.Vector3,look:Look,still:boolean,sample:number,combine:boolean,beta=0){
   const {uniforms:u}=this;
   const size=Math.min(front.width,front.height);
   u.surfaceId.value=front.texture;u.zBuffer.value=front.depthTexture;
   const film=look.cinema?1:0;
   u.settings.value.set(film,look.clay?0:film*(look.aperture??standardAperture),still&&!look.clay?1:0,beta);
   u.focus.value.set(anchor.x*.5+.5,anchor.y*.5+.5,anchor.z*.5+.5,size);
   u.scale.value.set(screen.x,screen.y,screen.z,Math.min(11,Math.max(3.0,size*.0098)));
   const material=this.mesh.material;
   // Resolve after lens and diffusion. The accumulation buffer is linear,
   // premultiplied and private to this viewport, with no depth attachment.
   // Only blend samples from the same stopped camera and the same pose.
   if(!combine){
     if(!film)this.clearHistory();
     material.blending=T.NoBlending;
     renderer.render(this.scene,this.camera);
     return;
   }
   if(!this.resolved){
     this.resolved=new T.WebGLRenderTarget(front.width,front.height,{type:T.HalfFloatType,
       depthBuffer:false,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
   }else this.resolved.setSize(front.width,front.height);
   const original=renderer.getRenderTarget(),auto=renderer.autoClear;
   try{
     renderer.setRenderTarget(this.resolved);
     material.blending=sample===0?T.NoBlending:T.CustomBlending;
     material.blendAlpha=1/(sample+1);
     material.blendSrc=material.blendSrcAlpha=T.ConstantAlphaFactor;
     material.blendDst=material.blendDstAlpha=T.OneMinusConstantAlphaFactor;
     renderer.autoClear=sample===0;
     renderer.render(this.scene,this.camera);
   }finally{
     renderer.setRenderTarget(original);renderer.autoClear=auto;
   }
   this.screen.uniforms.resolved.value=this.resolved.texture;
   renderer.render(this.output,this.camera);
 }
 clearHistory(){
   this.resolved?.dispose();this.resolved=undefined;
   this.screen.uniforms.resolved.value=null;
 }
 dispose(){
   this.clearHistory();this.screen.dispose();
   this.motion?.dispose();this.motion=undefined;
   this.image?.dispose();this.image=undefined;this.supported=undefined;
   this.mesh.material.dispose();this.mesh.geometry.dispose();
   this.uniforms.beauty.value=this.uniforms.surfaceId.value=this.uniforms.zBuffer.value=null;
 }
}
