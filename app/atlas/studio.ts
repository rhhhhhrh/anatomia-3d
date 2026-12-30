import * as T from "three";
import {wildProfile,prepareWildSurface} from "./wildSurface";
import {fibreDirection} from "./tissueFinish";
import {FilmPass,filmFrame} from "./FilmPass";
import {ViewFocus} from "./viewDetail";
import {SurfaceDepth} from "./surfaceDepth";
import {irisPixels,irisSize} from "./iris";
import {type Look,profile} from "./appearance";
import type {Part} from "./catalog";
import {surfaceVolume,surfaceSlopes,grainSize} from "./volume";
import {atlasVertex,atlasFragment} from "./studioShaders";
import {cameraSpan,type AtlasCamera} from "./spatialView";

export type AtlasRenderer="gpu"|"cpu";
export function accelerated(){
 // Some drivers have a usable context only without multisampling. Request
 // browser defaults first, without overriding the user's acceleration policy.
 for(const antialias of [true,false]){
  const canvas=document.createElement("canvas");
  let gl:WebGL2RenderingContext|null=null;
  try{
   gl=canvas.getContext("webgl2",{alpha:true,antialias,depth:true,stencil:false,powerPreference:"default"});
   if(!gl||gl.isContextLost())continue;
   const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias});
   renderer.setClearColor(0x000000,0);
   renderer.outputColorSpace=T.SRGBColorSpace;
   renderer.localClippingEnabled=true;
   return renderer;
  }catch{gl?.getExtension("WEBGL_lose_context")?.loseContext()}
 }
}

// Light travels through one continuous shell when two pieces of the same
// layer are rejoined. Give the two draw calls one shadow-mask identity
// only while joined. Each shader retains its original live uniform object.
export function pairTransmission(a:T.MeshStandardMaterial,b:T.MeshStandardMaterial){
 const first:T.Vector3=a.userData.optics,second:T.Vector3=b.userData.optics;
 const y=second.y,z=second.z;
 return (joined:boolean)=>{
   second.y=joined?first.y:y;
   second.z=joined?first.z:z;
 };
}

// Uniform references are shared by all atlas meshes in one viewport only.
// Keeping the geometry and standard material makes picking, clipping and the
// fallback renderer agree with the accelerated view.
export class Studio{
 private sun={value:new T.Vector3()};
 private view={value:new T.Vector4()};
 private lightMatrix={value:new T.Matrix4()};
 private bias={value:0};
 private fields={value:null as T.Data3DTexture|null};
 private slopes={value:null as T.Data3DTexture|null};
 private depth={value:null as T.DepthTexture|null};
 private lamp=new T.OrthographicCamera(-1,1,1,-1,.1,10000);
 private render={value:new T.Vector4()};
 private lightMask={value:null as T.Texture|null};
 private film?:FilmPass;
 private readonly prepass=new SurfaceDepth();
 readonly focus=new ViewFocus();
 private next=0;
 private samplingStart=0;
 cancelSamples(){
   cancelAnimationFrame(this.next);this.next=0;
 }
 private tag=0;
 private probe={value:new T.Vector3()};
 private caster=new T.ShaderMaterial({
  side:T.DoubleSide,clipping:true,uniforms:{code:this.probe},
  vertexShader:`
    #include <clipping_planes_pars_vertex>
    void main(){
      vec4 mvPosition=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <clipping_planes_vertex>
    }
  `,
  fragmentShader:`
    #include <clipping_planes_pars_fragment>
    uniform vec3 code;
    void main(){
      #include <clipping_planes_fragment>
      gl_FragColor=vec4(code,1.);
    }
  `
 });
 private eyeMap={value:null as T.DataTexture|null};
 private hasIris=false;
 private createIris(){
   if(!this.hasIris||this.eyeMap.value)return;
   const map=new T.DataTexture(irisPixels(),irisSize,irisSize);
   map.colorSpace=T.SRGBColorSpace;
   map.generateMipmaps=true;
   map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
   map.needsUpdate=true;this.eyeMap.value=map;
 }
 private shadow?:T.WebGLRenderTarget;
 private front?:T.WebGLRenderTarget;
 private screen={value:new T.Vector4()};
 private optics={value:new T.Vector4()};
 private cameraDepth={value:null as T.DepthTexture|null};
 private resolution=new T.Vector2();
 constructor(private compact=false){
   this.caster.onBeforeRender=(_renderer,_scene,_camera,_geometry,object)=>{
     const mesh=object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
     this.probe.value.copy(mesh.material.userData.optics);
     this.caster.uniformsNeedUpdate=true;
   };
 }
 assign(mat:T.MeshStandardMaterial,part:Part,geometry?:T.BufferGeometry,lab?:{guide?:T.Vector4;map?:T.DataTexture;lining?:boolean;vesselBack?:number}){
   const role=geometry&&!lab?.map?wildProfile(part):0;
   if(geometry&&role)prepareWildSurface(geometry,role);
   const prefix=(role?"#define WILD_DETAIL\n":"")+
     (lab?.map?"#define SECTION_DETAIL\n":"")+(lab?.guide?"#define SECTION_GUIDE\n":"");
   if(lab?.map)mat.userData.cutSurface=lab.map.image;
   if(lab?.guide)mat.userData.guide=lab.guide;
   const finish=profile(part);
   const {kind,span,scatter,tissue,pigment}=finish;
   const surface=new T.Vector4(kind,span,scatter,0);
   const axis=new T.Vector3().fromArray(fibreDirection(part)).normalize();
   // w > 0 is an exposed cavity, w < 0 is the reverse of a cut vessel.
   if(lab?.vesselBack)mat.userData.vesselBack=lab.vesselBack;
   const fibre=new T.Vector4(axis.x,axis.y,axis.z,lab?.lining?1:-(lab?.vesselBack??0));
   const center=new T.Vector3().fromArray(part.center);
   // Keep the fine grain in the same material space across the paired wall.
   if(!lab&&(part.id==="ascending-aorta"||part.id==="aortic-arch"))center.set(0,1280,128);
   const code=++this.tag;
   const optics=new T.Vector3(Math.min(1,scatter*(lab?.map ? .93 : 1.85)),(code&255)/255,(code>>8&255)/255);
   mat.userData.optics=optics;
   const ocular=new T.Vector4(part.center[0],part.center[1],1/Math.max(.001,part.size[0]),0);
   if(part.system==="eye"&&part.id.startsWith("iris-"))this.hasIris=true;
   mat.userData.ocular=ocular;
   mat.userData.finish=finish;
   mat.userData.pigment=new T.Color(pigment);
   mat.userData.tissue=tissue;
   mat.userData.surface=surface;
   mat.customProgramCacheKey=()=>"anatomia-volume-v3"+prefix;
   mat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{uFibre:{value:fibre},uCenter:{value:center},uOptics:{value:optics},uRender:this.render,uLightMask:this.lightMask,uAnimal:{value:role},uSun:this.sun,uView:this.view,uLightMatrix:this.lightMatrix,
       uShadowBias:this.bias,uSurface:{value:surface},uOcular:{value:ocular},uIris:this.eyeMap,uFields:this.fields,uSlopes:this.slopes,uDepth:this.depth,uFront:this.cameraDepth,uScreen:this.screen,uProjection:this.optics});
     if(lab?.map)shader.uniforms.uCutSurface={value:lab.map};
     if(lab?.guide)shader.uniforms.uGuide={value:lab.guide};
     shader.vertexShader=prefix+atlasVertex;
     shader.fragmentShader=prefix+atlasFragment;
   };
 }
 private texture(){
   if(this.fields.value)return;
   const field=(data:Uint8Array<ArrayBuffer>)=>{
     const volume=new T.Data3DTexture(data,grainSize,grainSize,grainSize);
     volume.format=T.RGBAFormat;volume.type=T.UnsignedByteType;
     volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping;
     volume.minFilter=T.LinearMipmapLinearFilter;volume.magFilter=T.LinearFilter;
     volume.generateMipmaps=true;volume.needsUpdate=true;
     return volume;
   };
   this.fields.value=field(surfaceVolume());this.slopes.value=field(surfaceSlopes());
 }
 private shadows(renderer:T.WebGLRenderer,scene:T.Scene,camera:AtlasCamera,target:T.Vector3,planes:T.Plane[]|null){
   const light=this.lamp;
   const size=Math.min(renderer.capabilities.maxTextureSize,this.compact?1024:2048);
   if(!this.shadow){
     const depth=new T.DepthTexture(size,size,T.UnsignedIntType);
     this.shadow=new T.WebGLRenderTarget(size,size,{depthTexture:depth,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
     this.depth.value=depth;this.lightMask.value=this.shadow.texture;
   }
   const {x:w,y:h}=renderer.getDrawingBufferSize(this.resolution);
   // Keep the perspective depth correction identical in the lighting,
   // focus and diffusion passes. The parallel case has a linear depth.
   const lens=camera instanceof T.PerspectiveCamera;
   const m=camera.projectionMatrix.elements,span=cameraSpan(camera);
   const beta=lens?1-camera.near/camera.far:0;
   const focal=.5*h*m[5];
   this.optics.value.set(beta,lens?1/focal:0,.5*w*(1-m[8]),.5*h*(1-m[9]));
   this.screen.value.set(1/w,1/h,lens?focal*beta:(camera.far-camera.near)*h/span.height,
     T.MathUtils.clamp(Math.min(w,h)*.037,10,54));
   if(!this.front){
     const depth=new T.DepthTexture(w,h,T.UnsignedIntType);
     this.front=new T.WebGLRenderTarget(w,h,{depthTexture:depth,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
     this.cameraDepth.value=depth;
   }else this.front.setSize(w,h);
   const scale=Math.max(Math.hypot(span.width,span.height)*.62,
     lens?Math.min(camera.focus*.44,span.height*camera.zoom*.83):span.height*camera.zoom*.48);
   light.position.copy(this.sun.value).applyQuaternion(camera.quaternion).multiplyScalar(4200).add(target);
   light.lookAt(target);
   light.left=light.bottom=-scale;light.top=light.right=scale;
   light.updateProjectionMatrix();light.updateMatrixWorld();
   this.lightMatrix.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
   this.bias.value=1.55*scale/(size*(light.far-light.near));
   this.view.value.w=1;
   const old=renderer.getRenderTarget(),original=scene.overrideMaterial,hidden:T.Mesh[]=[];
   if(!!this.caster.clippingPlanes!==!!planes)this.caster.needsUpdate=true;
   this.caster.clippingPlanes=planes;
   try{
     scene.traverseVisible(obj=>{
       if(obj instanceof T.Mesh&&obj.material.transparent){hidden.push(obj);obj.visible=false}
     });
     scene.overrideMaterial=this.caster;
     renderer.setRenderTarget(this.shadow);
     renderer.render(scene,light);
     renderer.setRenderTarget(this.front);
     renderer.render(scene,camera);
   }finally{
     renderer.setRenderTarget(old);
     scene.overrideMaterial=original;
     for(const obj of hidden)obj.visible=true;
   }
 }
 draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:AtlasCamera,target:T.Vector3,planes:T.Plane[]|null,
      still:boolean,anchor:T.Vector3,sample:number,again:(i:number)=>void){
   this.cancelSamples();
   const c=renderer.domElement;
   c.dataset.rasterWidth=String(c.width);c.dataset.rasterHeight=String(c.height);
   c.dataset.rasterPass=still?"resolve":"motion";
   if(!sample)this.samplingStart=performance.now();
   const frame=filmFrame(c.width,c.height,sample);
   const combine=still&&!this.compact&&scene.userData.look.cinema&&frame.count>1;
   // Orthographic offsets affect rasterization only. Restore the same
   // projection for controls, labels, picking and the next frame.
   const e=camera.projectionMatrix.elements,lens=camera instanceof T.PerspectiveCamera;
   const i=lens?8:12,sign=lens?-1:1,tx=e[i],ty=e[i+1];
   const focal=anchor.clone();
   try{
     if(sample){
       const dx=2*frame.x/c.width,dy=2*frame.y/c.height;
       e[i]+=sign*dx;e[i+1]+=sign*dy;focal.x+=dx;focal.y+=dy;
     }
     this.renderSample(renderer,scene,camera,target,planes,still,focal,sample,combine,frame.h,frame.v);
   }finally{e[i]=tx;e[i+1]=ty}
   // Prefer responsive interaction on slower GPUs. Stop after a pair of
   // offsets rather than leaving the image shifted by half a sample.
   const slow=sample===2&&performance.now()-this.samplingStart>340;
   const more=combine&&c.dataset.lens==="cinema"&&sample+1<frame.count&&!slow;
   c.dataset.samples=String(sample+1);
   c.dataset.quality=more?"sampling":still?"still":"moving";
   if(more)this.next=requestAnimationFrame(()=>{this.next=0;again(sample+1)});
 }
 private renderSample(renderer:T.WebGLRenderer,scene:T.Scene,camera:AtlasCamera,target:T.Vector3,
   planes:T.Plane[]|null,still:boolean,anchor:T.Vector3,sample:number,combine:boolean,horizontal:number,vertical:number){
   const look=scene.userData.look as Look;
   const {realistic,exposure,azimuth}=look;
   const film=look.cinema?1:0;
   this.sun.value.set(Math.sin(azimuth+horizontal)*.82,Math.cos(azimuth+horizontal)*.82,(film?.38:.53)+vertical).normalize();
   this.view.value.set(look.clay&&realistic?2:realistic?1:0,exposure,still?1:0,0);
   this.render.value.set(film,0,this.lamp.far-this.lamp.near,sample);
   const c=renderer.domElement;
   c.dataset.aperture="0";
   if(!realistic){
     this.optics.value.set(0,0,0,0);
     this.film?.clearHistory();renderer.domElement.dataset.lens="off";
     renderer.render(scene,camera);return;
   }
   this.createIris();this.texture();
   this.shadows(renderer,scene,camera,target,planes);
   // The compact comparison panes render at full size without an HDR pass.
   const {x:w,y:h}=this.resolution;
   const pass=!this.compact?(this.film??=new FilmPass()):undefined;
   const destination=pass?.target(renderer,w,h);
   if(!pass||!destination||!this.front){
     renderer.domElement.dataset.lens="direct";
     renderer.render(scene,camera);return;
   }
   renderer.domElement.dataset.lens=film?"cinema":"studio";
   this.render.value.y=1;
   const old=renderer.getRenderTarget();
   try{
     renderer.setRenderTarget(destination);
     if(!look.clay&&!planes)this.prepass.render(renderer,scene,camera);
     else renderer.render(scene,camera);
   }finally{
     renderer.setRenderTarget(old);
   }
   const aperture=this.focus.aperture(look,still);
   c.dataset.aperture=String(aperture);
   pass.present(renderer,this.front,this.screen.value,anchor,look,still,sample,combine,this.optics.value.x,aperture);
 }
 dispose(){
   this.cancelSamples();this.focus.dispose();
   this.eyeMap.value?.dispose();this.eyeMap.value=null;
   this.front?.dispose();this.front=undefined;this.cameraDepth.value=null;
   this.shadow?.dispose();this.shadow=undefined;this.depth.value=null;
   this.fields.value?.dispose();this.fields.value=null;
   this.slopes.value?.dispose();this.slopes.value=null;
   this.prepass.dispose();this.caster.dispose();this.film?.dispose();this.lightMask.value=null;
 }
}
