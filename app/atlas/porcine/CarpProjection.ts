import * as T from "three";
import type {CarpPixels} from "./carpRecords";
import type {SurveyShell} from "./carpEnvelope";

const vertexShader=/* glsl */`
 attribute vec4 sourceRay;
 attribute vec4 sheltered;
 varying vec4 underneath;
 varying vec3 chart;
 varying vec3 rest;
 varying vec3 current;
 flat out int organ;
 void main(){
  chart=sourceRay.xyz;
  underneath=sheltered;
  rest=normal;
  current=normalMatrix*normal;
  organ=int(sourceRay.w+.5);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const fragmentShader=/* glsl */`
 precision highp sampler2DArray;
 uniform sampler2DArray plate;
 uniform vec2 extent;
 uniform vec2 tileSize;
 uniform float tiles;
 uniform float illumination;
 uniform float depthScale;
 varying vec3 chart;
 varying vec3 rest;
 varying vec3 current;
 varying vec4 underneath;
 flat in int organ;
 out vec4 measured;
 float light(vec3 n,vec3 k){
   vec3 l=normalize(vec3(.08,.72,.77)+vec3(k.x,0.,0.));
   vec3 h=normalize(l+vec3(0.,0.,1.));
   return .54*max(.0,dot(n,l))+.236*max(0.,dot(n,normalize(vec3(-.69,.61,.49))))
     +.223*pow(max(.0,dot(n,h)),27.);
 }
 void main(){
   // Homogeneous source-ray interpolation undoes the projection
   // denominator even if the fish was turned since registration.
   vec2 uv=chart.xy/chart.z;
   vec2 pixel=uv*extent;
   vec2 bucket=clamp(floor(pixel/tileSize),vec2(0.),extent/tileSize-1.);
   vec2 local=pixel-bucket*tileSize;
   float layer=bucket.y*tiles+bucket.x;
   ivec3 at=ivec3(clamp(local,vec2(0.),tileSize-1.),layer);
   vec4 raw=texelFetch(plate,at,0);
   int owner=int(255.*raw.a+.5);
   vec2 dx=dFdx(pixel),dy=dFdy(pixel);
   float footprint=max(length(dx),length(dy));
   vec4 filtered=textureGrad(plate,vec3(local/tileSize,layer),dx/tileSize,dy/tileSize);
   if(owner==0||min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)discard;
   bool hidden=owner!=organ;
   if(hidden&&(organ!=1||underneath.a<.45))discard;
   // Recess estimated material along the view ray. Only the inner
   // colour behind a free edge is ever exposed as the body turns.
   // The separation is in inverse view distance, not device depth.
   // d(window z)/d(-1/distance) = near*far/(far-near). Using a fixed
   // NDC bias makes the body cover the fins as the clip range tightens.
   float gap=(owner<6||owner==8)?2.e-5:4.e-6;
   gl_FragDepth=gl_FragCoord.z+(hidden?depthScale*gap:0.);
   // The source plate contains radiance under a fixed softbox. Apply a
   // differential light response as the normal rotates out of that pose.
   vec3 now=normalize(current),was=normalize(rest);
   float delta=light(now,vec3(illumination))-light(was,vec3(0.));
   float weight=smoothstep(1.03,1.65,footprint)*(1.-smoothstep(.08,.76,abs(filtered.a*255.-raw.a*255.)));
   vec3 colour=hidden?underneath.rgb*(owner==6?.86:.94):mix(raw.rgb,filtered.rgb,weight);
   measured=vec4(colour*clamp(1.+.44*delta,.45,1.52)+.18*delta,1.);
 }`;

// Upload *only* the isolated measured surface. There is no source-frame
// background / screen-aligned rectangle in the 3D renderer. An 18 MP
// plate also works on WebGL 2 devices limited to 2048 per texture edge.
function tiles(image:CarpPixels,labels:Uint8Array){
 const {width:w,height:h,data}=image;
 const across=w<=2048?1:4,down=h<=2048?1:2;
 const sx=w/across,sy=h/down;
 if(!Number.isInteger(sx)||!Number.isInteger(sy)||labels.length!==w*h)throw Error("Invalid capture grid");
 const bytes=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++){
  const base=Math.floor(y/sy)*across*sx*sy+(y%sy)*sx;
  for(let col=0;col<across;col++){
   let i=y*w+col*sx,offset=4*(base+col*sx*sy);
   for(let j=0;j<sx;j++,i++,offset+=4){
    const layer=labels[i];if(!layer)continue;
    bytes[offset]=data[4*i];bytes[offset+1]=data[4*i+1];
    bytes[offset+2]=data[4*i+2];bytes[offset+3]=layer;
   }
  }
 }
 const map=new T.DataArrayTexture(bytes,sx,sy,across*down);
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
 map.generateMipmaps=true;map.colorSpace=T.NoColorSpace;map.needsUpdate=true;
 return {map,across,sx,sy};
}

export type SurveyPose={yaw:number;pitch:number;light:number};
export const originalPose:SurveyPose={yaw:0,pitch:0,light:0};

export class CarpProjection{
 readonly encoded=true;
 readonly scene=new T.Scene();
 readonly camera:T.PerspectiveCamera;
 readonly mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
 private readonly texture:T.DataArrayTexture;
 private readonly pivot:T.Vector3;
 constructor(image:CarpPixels,form:SurveyShell){
  const {map,across,sx,sy}=tiles(image,form.labels);
  this.texture=map;
  const material=new T.ShaderMaterial({
   glslVersion:T.GLSL3,vertexShader,fragmentShader,
   uniforms:{
    plate:{value:map},extent:{value:new T.Vector2(image.width,image.height)},
    tileSize:{value:new T.Vector2(sx,sy)},tiles:{value:across},illumination:{value:0},depthScale:{value:1}
   },
   side:T.DoubleSide,toneMapped:false,blending:T.NoBlending
  });
  const {width,height,lens}=form;
  this.mesh=new T.Mesh(form.geometry,material);
  this.scene.add(this.mesh);
  this.pivot=form.geometry.boundingBox!.getCenter(new T.Vector3());
  const radius=.51*form.geometry.boundingBox!.getSize(new T.Vector3()).length()+1;
  const range=lens-this.pivot.z;
  this.camera=new T.PerspectiveCamera(2*Math.atan(.5*height/lens)*180/Math.PI,width/height,
   Math.max(1,range-radius),range+radius);
  material.uniforms.depthScale.value=-.5*this.camera.projectionMatrix.elements[14];
  this.camera.position.set(0,0,lens);
  this.camera.updateMatrixWorld();
 }
 pose(p:SurveyPose){
  const {mesh,pivot}=this;
  mesh.rotation.set(p.pitch*Math.PI/180,p.yaw*Math.PI/180,0,"YXZ");
  mesh.position.copy(pivot).applyQuaternion(mesh.quaternion).negate().add(pivot);
  mesh.material.uniforms.illumination.value=p.light;
 }
 dispose(){
  this.texture.dispose();this.mesh.material.dispose();this.mesh.geometry.dispose();
  this.scene.clear();
 }
}
