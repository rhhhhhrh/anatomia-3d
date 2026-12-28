import * as T from "three";
import {irisPixels,irisSize} from "./iris";
import {type Look,profile} from "./appearance";
import type {Part} from "./catalog";
import {surfaceVolume,grainSize} from "./volume";
import {atlasVertex,atlasFragment} from "./studioShaders";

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

// Uniform references are shared by all atlas meshes in one viewport only.
// Keeping the geometry and standard material makes picking, clipping and the
// fallback renderer agree with the accelerated view.
export class Studio{
 private sun={value:new T.Vector3()};
 private view={value:new T.Vector4()};
 private lightMatrix={value:new T.Matrix4()};
 private bias={value:0};
 private fields={value:null as T.Data3DTexture|null};
 private depth={value:null as T.DepthTexture|null};
 private lamp=new T.OrthographicCamera(-1,1,1,-1,.1,10000);
 private caster=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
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
 private cameraDepth={value:null as T.DepthTexture|null};
 private resolution=new T.Vector2();
 constructor(private compact=false){}
 assign(mat:T.MeshStandardMaterial,part:Part){
   const finish=profile(part);
   const {kind,span,scatter,tissue,pigment}=finish;
   const surface=new T.Vector4(kind,span,scatter,0);
   const ocular=new T.Vector4(part.center[0],part.center[1],1/Math.max(.001,part.size[0]),0);
   if(part.system==="eye"&&part.id.startsWith("iris-"))this.hasIris=true;
   mat.userData.ocular=ocular;
   mat.userData.finish=finish;
   mat.userData.pigment=new T.Color(pigment);
   mat.userData.tissue=tissue;
   mat.userData.surface=surface;
   mat.customProgramCacheKey=()=>"anatomia-volume-v1";
   mat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{uSun:this.sun,uView:this.view,uLightMatrix:this.lightMatrix,
       uShadowBias:this.bias,uSurface:{value:surface},uOcular:{value:ocular},uIris:this.eyeMap,uFields:this.fields,uDepth:this.depth,uFront:this.cameraDepth,uScreen:this.screen});
     shader.vertexShader=atlasVertex;
     shader.fragmentShader=atlasFragment;
   };
 }
 private texture(){
   if(this.fields.value)return;
   const volume=new T.Data3DTexture(surfaceVolume(),grainSize,grainSize,grainSize);
   volume.format=T.RGBAFormat;volume.type=T.UnsignedByteType;
   volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping;
   volume.minFilter=T.LinearMipmapLinearFilter;volume.magFilter=T.LinearFilter;
   volume.generateMipmaps=true;volume.needsUpdate=true;
   this.fields.value=volume;
 }
 private shadows(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.OrthographicCamera,target:T.Vector3,planes:T.Plane[]|null){
   const light=this.lamp;
   const size=Math.min(renderer.capabilities.maxTextureSize,this.compact?1024:2048);
   if(!this.shadow){
     const depth=new T.DepthTexture(size,size,T.UnsignedIntType);
     this.shadow=new T.WebGLRenderTarget(size,size,{depthTexture:depth,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
     this.depth.value=depth;
   }
   const {x:w,y:h}=renderer.getDrawingBufferSize(this.resolution);
   // Orthographic depth is linear. A unit of camera depth is therefore
   // the same number of pixels at the front and back of every specimen.
   this.screen.value.set(1/w,1/h,(camera.far-camera.near)*h*camera.zoom/(camera.top-camera.bottom),
     T.MathUtils.clamp(Math.min(w,h)*.037,10,54));
   if(!this.front){
     const depth=new T.DepthTexture(w,h,T.UnsignedIntType);
     this.front=new T.WebGLRenderTarget(w,h,{depthTexture:depth,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
     this.cameraDepth.value=depth;
   }else this.front.setSize(w,h);
   const scale=Math.hypot(camera.right-camera.left,camera.top-camera.bottom)*.57/camera.zoom;
   light.position.copy(this.sun.value).applyQuaternion(camera.quaternion).multiplyScalar(4200).add(target);
   light.lookAt(target);
   light.left=light.bottom=-scale;light.top=light.right=scale;
   light.updateProjectionMatrix();light.updateMatrixWorld();
   this.lightMatrix.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
   this.bias.value=1.55*scale/(size*(light.far-light.near));
   this.view.value.w=.85/size;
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
 draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.OrthographicCamera,target:T.Vector3,planes:T.Plane[]|null,still:boolean){
   const {realistic,exposure,azimuth}=scene.userData.look as Look;
   this.sun.value.set(Math.sin(azimuth)*.82,Math.cos(azimuth)*.82,.5724).normalize();
   this.view.value.set(realistic?1:0,exposure,still?1:0,0);
   if(realistic)this.createIris();
   if(realistic&&still){
      this.texture();
      this.shadows(renderer,scene,camera,target,planes);
   }
   renderer.render(scene,camera);
 }
 dispose(){
   this.eyeMap.value?.dispose();this.eyeMap.value=null;
   this.front?.dispose();this.front=undefined;this.cameraDepth.value=null;
   this.shadow?.dispose();this.shadow=undefined;this.depth.value=null;
   this.fields.value?.dispose();this.fields.value=null;
   this.caster.dispose();
 }
}
