import * as T from "three";
import {NearField} from "./NearField";

// A small volume beside the active tool contains actual glove and specimen
// surfels in world space. The distant light tent still supplies the room.
// Quantise the origin to whole cells to avoid crawling on a stationary pose.
const n=64,step=.104,span=n*step;
const axis=new T.Vector3(.73,-.47,.48);
const resolve=`
 if(toolLocalOn>.5){
  vec3 src=(vSteelPoint-toolLocalOrigin)/${span.toFixed(5)}+.5;
  vec3 edge=abs(src-.5);
  float fade=1.-smoothstep(.41,.5,max(max(edge.x,edge.y),edge.z));
  if(fade>0.){
   vec3 reflected=reflect(-normalize(vViewPosition),normal);
   vec3 ray=normalize((vec4(reflected,0.)*viewMatrix).xyz);
   vec4 local=vec4(0.);
   for(int i=0;i<24;++i){
    float d=.8+float(i)*.88;
    vec3 uv=src+ray*(d/${n.toFixed(1)});
    if(any(greaterThan(abs(uv-.5),vec3(.494))))break;
    float level=clamp(log2(.78+d*.32*roughnessFactor),.16,1.7);
    vec4 sampleAt=textureLod(toolLocalColor,uv,level);
    local+=(1.-local.a)*sampleAt*(.99-.022*d);
    if(local.a>.981)break;
   }
   // Replace only reflected room light. The steel's own pigmentation,
   // directional lights, bevel glints and cast shadows stay in the BRDF.
   float k=fade*metalnessFactor*(.53+.15*smoothstep(.09,.32,roughnessFactor));
   outgoingLight=max(vec3(0.),outgoingLight-k*local.a*reflectedLight.indirectSpecular);
   float average=dot(local.rgb,vec3(.2126,.7152,.0722));
   outgoingLight+=k*mix(vec3(average),local.rgb,.84)*diffuseColor.rgb*.96;
  }
 }
`;

type Stream=T.BufferAttribute|T.InterleavedBufferAttribute|undefined;
const version=(a:Stream)=>a instanceof T.BufferAttribute?a.version:a?.data.version??-1;
type Stamp={
 mesh:T.Mesh;geo:T.BufferGeometry;model:T.Matrix4;from:number;count:number;
 rgb:T.Color;pos:Stream;normal:Stream;color:Stream;index:T.BufferAttribute|null;
 pv:number;nv:number;cv:number;iv:number;
};
export class ToolBounce{
 private data=new Uint8Array(n*n*n*4);
 private base=this.data.slice();
 private fixed:T.Mesh[]=[];
 private changing:T.Mesh[]=[];
 private stamp:Stamp[]=[];
 private live:Stamp[]=[];
 private refresh=false;
 private dirty=true;
 private aim=new T.Vector3();
 private incoming=new T.Vector3();
 private field=new T.Data3DTexture(this.data,n,n,n);
 private origin=new T.Vector3();
 private active={value:0};
 private near=new NearField(this.field,this.origin,span);
 private sun=new T.Vector3();
 private objects:T.Group[];
 private restore:(()=>void)[]=[];
 constructor(tools:T.Group[]){
  this.objects=tools;
  const seen=new Set<T.MeshStandardMaterial>();
  this.field.minFilter=T.LinearMipmapLinearFilter;
  this.field.magFilter=T.LinearFilter;
  this.field.generateMipmaps=true;this.field.needsUpdate=true;
  this.field.name="nearby-surface-light";
  for(const root of tools)root.traverse(o=>{
   if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return;
   const m=o.material;
   if(seen.has(m)||m.metalness<.6)return;
   seen.add(m);
   const base=m.onBeforeCompile,cache=m.customProgramCacheKey,key=cache.call(m);
   m.customProgramCacheKey=()=>key+"-tool-radiance";
   m.onBeforeCompile=(shader,device)=>{
    base.call(m,shader,device);
    shader.uniforms.toolLocalOn=this.active;
    shader.uniforms.toolLocalOrigin={value:this.origin};
    shader.uniforms.toolLocalColor={value:this.field};
    shader.vertexShader="varying vec3 vSteelPoint;\n"+shader.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\nvSteelPoint=(modelMatrix*vec4(transformed,1.)).xyz;");
    shader.fragmentShader="varying vec3 vSteelPoint; uniform float toolLocalOn; uniform vec3 toolLocalOrigin; uniform highp sampler3D toolLocalColor;\n"+
     shader.fragmentShader.replace("#include <opaque_fragment>",resolve+"\n#include <opaque_fragment>");
   };
   this.restore.push(()=>{m.customProgramCacheKey=cache;m.onBeforeCompile=base;m.needsUpdate=true});
   m.needsUpdate=true;
  });
 }

 private track=(o:T.Object3D)=>{
  if(!(o instanceof T.Mesh)||!o.material.visible||!o.material.color||o.material.opacity<.4||
    (!o.userData.surface&&o.material.userData.tissue!=="glove"))return;
  this.near.bind(o.material);
  // The shadow pass tracks transforms. Local reflections also depend
  // on vertex colours, normals, material tint and partial draw ranges.
  const dynamic=o.parent?.name==="glove.right"||o.userData.surface&&o.geometry!==o.userData.surface.geometry;
  const list=dynamic?this.changing:this.fixed,log=dynamic?this.live:this.stamp;
  const i=list.length,prev=log[i];
  list.push(o);
  const geo=o.geometry as T.BufferGeometry;
  const pos=geo.attributes.position,normal=geo.attributes.normal,index=geo.index;
  const color=o.material.vertexColors?geo.attributes.color:undefined;
  const pv=version(pos),nv=version(normal),cv=version(color),iv=index?.version??-1;
  const {start:from,count}=geo.drawRange;
  if(prev&&prev.mesh===o&&prev.geo===geo&&pos===prev.pos&&normal===prev.normal&&color===prev.color&&index===prev.index&&
     pv===prev.pv&&nv===prev.nv&&cv===prev.cv&&iv===prev.iv&&from===prev.from&&count===prev.count&&
     prev.rgb.equals(o.material.color)&&o.matrixWorld.equals(prev.model))return;
  log[i]={mesh:o,geo,model:(prev?.model??new T.Matrix4()).copy(o.matrixWorld),from,count,
          rgb:(prev?.rgb??new T.Color()).copy(o.material.color),pos,normal,color,index,pv,nv,cv,iv};
  if(dynamic)this.refresh=true;
  else this.dirty=true;
 };
 private stampMesh(o:T.Mesh,pixels:Uint8Array,budget:number){
  const m=o.material as T.MeshStandardMaterial;
  const geometry=o.geometry as T.BufferGeometry;
  const p=geometry.attributes.position,normal=geometry.attributes.normal;
  if(!p||!normal)return;
  const c=m.vertexColors?geometry.attributes.color:undefined;
  const mat=o.matrixWorld,invScale=1/mat.getMaxScaleOnAxis();
  const {x,y,z}=this.origin,e=mat.elements,h=n/2;
  const east=(e[12]-x)/step+h,north=(e[13]-y)/step+h,height=(e[14]-z)/step+h;
  const warm=m.color.r*255,green=m.color.g*255,cool=m.color.b*255;
  const light=this.sun;
  const lx=(e[0]*light.x+e[1]*light.y+e[2]*light.z)*invScale;
  const ly=(e[4]*light.x+e[5]*light.y+e[6]*light.z)*invScale;
  const lz=(e[8]*light.x+e[9]*light.y+e[10]*light.z)*invScale;
  // Refined live patches reuse a larger allocation. Never read the
  // unused tail of that pool or positions outside the current draw.
  const draw=geometry.drawRange,capacity=geometry.index?.count??p.count;
  const partial=draw.start>0||draw.count<capacity;
  const indices=partial?geometry.index:null,first=partial?draw.start:0;
  const count=partial?Math.min(draw.count,capacity-first):p.count;
  const stepSize=Math.max(1,Math.ceil(count/budget));
  // Indexed triangle soups should not sample the same corner each time.
  const rate=indices&&stepSize%3===0?stepSize+1:stepSize;
  for(let k=first;k<first+count;k+=rate){
   const i=indices?indices.getX(k):k;
   const u=p.getX(i),v=p.getY(i),w=p.getZ(i);
   const a=Math.floor((u*e[0]+v*e[4]+w*e[8])/step+east);
   const b=Math.floor((u*e[1]+v*e[5]+w*e[9])/step+north);
   const d=Math.floor((u*e[2]+v*e[6]+w*e[10])/step+height);
   if(!(a>=0&&a<n&&b>=0&&b<n&&d>=0&&d<n))continue;
   const slot=4*(a+n*(b+n*d));
   if(pixels[slot+3])continue;
   const brightness=.37+.6*Math.max(0,normal.getX(i)*lx+normal.getY(i)*ly+normal.getZ(i)*lz);
   pixels[slot]=T.MathUtils.clamp(brightness*warm*(c?c.getX(i):1),0,255);
   pixels[slot+1]=T.MathUtils.clamp(brightness*green*(c?c.getY(i):1),0,255);
   pixels[slot+2]=T.MathUtils.clamp(brightness*cool*(c?c.getZ(i):1),0,255);
   pixels[slot+3]=255;
  }
 }

 update(held:boolean,moved:boolean,light:T.Vector3,groups:T.Object3D[],center:T.Vector3){
  this.active.value=held&&this.objects.some(o=>o.visible&&o.position.z>1)?1:0;
  this.near.enabled.value=held?1:0;
  if(!held){
   for(const root of groups)root.traverseVisible(o=>{
    if(o instanceof T.Mesh&&o.userData.surface)this.near.bind(o.material);
   });
   this.active.value=0;this.fixed.length=this.changing.length=this.stamp.length=this.live.length=0;this.dirty=true;
   return;
  }
  this.incoming.copy(light).normalize();
  this.aim.copy(center).addScaledVector(axis,.38).multiplyScalar(1/step).round().multiplyScalar(step);
  if(!this.incoming.equals(this.sun)||!this.aim.equals(this.origin))this.dirty=true;
  this.refresh=moved;
  this.sun.copy(this.incoming);this.origin.copy(this.aim);
  this.fixed.length=this.changing.length=0;
  for(const root of groups)root.traverseVisible(this.track);
  if(this.stamp.length!==this.fixed.length)this.dirty=true;
  if(!this.dirty&&!this.refresh&&this.live.length===this.changing.length)return;
  this.live.length=this.changing.length;
  if(this.dirty){
   this.base.fill(0);
   const quota=Math.max(460,Math.min(10800,95000/this.fixed.length));
   for(const obj of this.fixed)this.stampMesh(obj,this.base,quota);
   this.stamp.length=this.fixed.length;this.dirty=false;
  }
  this.data.set(this.base);
  for(const obj of this.changing)this.stampMesh(obj,this.data,7200);
  this.field.needsUpdate=true;
 }
 dispose(){this.near.dispose();for(const restore of this.restore)restore();this.restore=[];this.field.dispose()}
}
