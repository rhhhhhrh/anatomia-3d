import * as T from "three";

type Finish={grain:T.Data3DTexture;slopes:T.Data3DTexture};
type Mat=T.MeshPhysicalMaterial;

// A narrow optical band on the actual lens / vitreous boundary. Deposit
// oriented samples of the uncut exterior in a small object-space volume.
// RGB = local outward direction, A = distance inside the original skin in
// voxel units. A missing neighbourhood is deep material, never a new edge.
// Nothing here is involved in intersection, placement or hit testing.
function envelope(g:T.BufferGeometry){
 const n=44,size=n*n*n;
 const p=g.attributes.position,norm=g.attributes.normal;
 const q=new T.Vector3(),box=new T.Box3();
 for(let i=0;i<p.count;i++)box.expandByPoint(q.fromBufferAttribute(p,i));
 const center=box.getCenter(new T.Vector3()),span=box.getSize(new T.Vector3());
 const pitch=Math.max(span.x,span.y,span.z)/(n-6);
 const grid=new Float32Array(size*5),pixels=new Uint8Array(size*4);
 const edge=(n-1)*.5;
 for(let i=0;i<p.count;i++){
  q.fromBufferAttribute(p,i).sub(center).multiplyScalar(1/pitch).addScalar(edge);
  const x=Math.floor(q.x),y=Math.floor(q.y),z=Math.floor(q.z);
  const nx=norm.getX(i),ny=norm.getY(i),nz=norm.getZ(i);
  for(let k=z-2;k<=z+2;k++){
   const dz=k-q.z;
   for(let j=y-2;j<=y+2;j++){
    const dy=j-q.y,d=4-dz*dz-dy*dy;
    if(d<=0)continue;
    for(let u=x-2;u<=x+2;u++){
     const dx=u-q.x,t=d-dx*dx;
     if(t<=0)continue;
     const a=(u+n*(j+n*k))*5,w=t*t;
     grid[a]+=w*nx;grid[a+1]+=w*ny;grid[a+2]+=w*nz;
     grid[a+3]-=w*(dx*nx+dy*ny+dz*nz);grid[a+4]+=w;
    }
   }
  }
 }
 const pack=(x:number)=>Math.round(255*T.MathUtils.clamp(x,0,1));
 for(let i=0;i<size;i++){
  const a=i*5,b=i*4,w=grid[a+4];
  if(w===0){pixels[b]=pixels[b+1]=pixels[b+2]=128;pixels[b+3]=255;continue}
  for(let k=0;k<3;k++)pixels[b+k]=pack(.5+.5*grid[a+k]/w);
  pixels[b+3]=pack(.25+.25*grid[a+3]/w);
 }
 const field=new T.Data3DTexture(pixels,n,n,n);
 field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
 return {field,box:new T.Vector4(center.x,center.y,center.z,1/(n*pitch)),
   shape:new T.Vector3(2/span.x,2/span.y,2/span.z)};
}

export function wetOptic(m:Mat,isLens:boolean,source:T.BufferGeometry,shared:()=>Finish){
 m.ior=isLens?1.412:1.337;
 m.specularIntensity=.97;
 m.clearcoat=isLens?.70:.78;
 m.clearcoatRoughness=.113;
 m.roughness=isLens?.153:.166;
 let data:ReturnType<typeof envelope>|undefined;
 m.addEventListener("dispose",()=>{data?.field.dispose();data=undefined});
 m.customProgramCacheKey=()=>"porcine-section-optic-1";
 m.onBeforeCompile=s=>{
  const {grain,slopes}=shared();
  const {field,box,shape}=data??=envelope(source);
  s.uniforms.eyeWall={value:field};
  s.uniforms.eyeBox={value:box};
  s.uniforms.eyeShape={value:shape};
  s.uniforms.eyeLens={value:Number(isLens)};
  s.uniforms.eyeGrain={value:grain};
  s.uniforms.eyeSlope={value:slopes};
  s.vertexShader="varying vec3 eyePoint;\n"+s.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\neyePoint=position;");
  s.fragmentShader=`varying vec3 eyePoint;
    uniform highp sampler3D eyeWall,eyeGrain,eyeSlope;
    uniform mat3 normalMatrix;
    uniform vec4 eyeBox;
    uniform vec3 eyeShape;
    uniform float eyeLens;
  `+s.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
   // Project the native envelope gradient onto *this* face. An oblique
   // slice or a later trim keeps the very same wet perimeter in 3D.
   vec3 local=eyePoint-eyeBox.xyz;
   vec4 sampleWall=texture(eyeWall,local*eyeBox.w+.5);
   mat3 toEye=normalMatrix/max(1.e-6,length(normalMatrix[0]));
   vec3 outDir=toEye*(sampleWall.xyz*2.-1.);
   vec3 tangentEdge=outDir-normal*dot(outDir,normal);
   float tangentSpan=length(tangentEdge);
   float wallDistance=max(0.,sampleWall.a*4.-1.)/max(.065,tangentSpan);
   float meniscus=(1.-smoothstep(.012,1.48,wallDistance))*smoothstep(.05,.62,tangentSpan);
   vec4 fluid=texture(eyeGrain,eyePoint*.56);
   // The pigment field includes cellular boundaries. Its gradients
   // would turn a soft-box reflection into a pattern of closed rings.
   // Use smooth long waves fixed to the sample for the fluid normal.
   vec3 waves=sin(local*vec3(4.8,5.2,6.3)+local.yzx*3.1);
   vec3 broad=toEye*(waves*.76+.24*sin(local.zxy*11.3+waves.yzx));
   vec3 fine=toEye*(texture(eyeSlope,eyePoint*2.42+fluid.brr*.077).xyz-.5);
   vec3 bow=toEye*(local*eyeShape);
   vec3 warp=bow*mix(.225,.435,eyeLens)+broad*mix(.064,.019,eyeLens)+fine*.034;
   warp-=normal*dot(warp,normal);
   vec3 film=normalize(normal+warp+tangentEdge*meniscus*1.05);
   normal=film;
   roughnessFactor=clamp(roughnessFactor+.054*(fluid.r-.5)-.032*meniscus,.087,.21);
  `).replace("#include <clearcoat_normal_fragment_maps>",`#include <clearcoat_normal_fragment_maps>
   #ifdef USE_CLEARCOAT
    clearcoatNormal=film;
   #endif
  `).replace("#include <opaque_fragment>",`
   // Three's transparent blend weights the entire reflected term by
   // opacity. Let reflected light survive where diffuse scattering is low.
   // No extra transmission pass: the other translucent layers stay visible.
   vec3 under=totalDiffuse;
   #ifdef USE_CLEARCOAT
    under*=1.-material.clearcoat*Fcc;
   #endif
   vec3 reflected=max(vec3(0.),outgoingLight-under);
   float grazing=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),5.);
   float scatter=diffuseColor.a*(mix(.49,.61,eyeLens)+.22*meniscus+.11*(fluid.b-.5));
   float coverage=clamp(scatter+.037+.64*grazing+.71*max3(reflected),.032,.97);
   outgoingLight=(under*scatter+reflected)/coverage;
   diffuseColor.a=coverage;
   #include <opaque_fragment>
  `);
 };
}
