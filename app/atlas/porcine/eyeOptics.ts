import * as T from "three";

type Finish={grain:T.Data3DTexture;slopes:T.Data3DTexture};
type Mat=T.MeshPhysicalMaterial;

// Illustrative porcine Y sutures. The two sets of short, offset
// branches are tied to the axis of the three-dimensional lens. The
// closed lens samples their scattering on the refracted path, and a
// section only sees the part of the same field that it crosses.
const crystalline=/* glsl */`
 uniform float equatorZ;
 float suture(vec3 local){
  vec3 q=local/vec3(.433,.423041,local.z>=0. ? .261 : .292);
  vec2 xy=q.xy;
  float angle=.197+.21*abs(q.z)-.18*dot(xy,xy);
  vec2 d=vec2(cos(angle),sin(angle));
  vec2 v=vec2(dot(xy,d),dot(xy,vec2(-d.y,d.x)))*sign(q.z);
  v.y=abs(v.y);
  vec2 axis=v.x>dot(v,vec2(-.5,.8660254))?vec2(1.,0.):vec2(-.5,.8660254);
  float along=dot(v,axis);
  float away=dot(v,vec2(-axis.y,axis.x));
  float width=.011+.006*abs(q.z);
  float footprint=clamp(length(fwidth(q.xy)),.0001,.12);
  float edge=exp2(-pow(abs(away)/(width+.55*footprint),2.));
  float reach=smoothstep(.15,.66,abs(q.z))*(1.-smoothstep(.34,.71,along));
  return edge*reach*width/(width+.49*footprint);
 }
`;
// Refract the curved surface using its actual two joined half ellipsoids.
// A released lens moves as a mesh. In the free specimen its vertices have
// already been baked into eye coordinates. Both share the same local ray.
const lensPath=/* glsl */`
 ${crystalline}
 float lensExit(vec3 p,vec3 ray,float radius){
  vec3 metric=1./vec3(.433,.423041,radius);
  vec3 q=p*metric,d=ray*metric;
  float b=dot(q,d),a=dot(d,d),c=dot(q,q)-1.;
  return (sqrt(max(0.,b*b-a*c))-b)/max(.00001,a);
 }
`;
const refractLens=T.ShaderChunk.transmission_fragment
 .replace("material.thickness = thickness;",/* glsl */`
  vec3 entering=normalize(transpose(normalMatrix)*refract(-geometryViewDir,normal,1./1.412));
  vec3 atLens=eyePoint-vec3(0.,0.,equatorZ);
  float frontExit=lensExit(atLens,entering,.261);
  float chord=atLens.z+frontExit*entering.z>=0.?frontExit:lensExit(atLens,entering,.292);
  material.thickness=clamp(chord,.008,.866);
  float scatterWidth=mix(.136+.155*smoothstep(.04,.74,material.thickness),.089,dishLight);
 `)
 .replace("material.roughness, material.diffuseColor","max(material.roughness,scatterWidth), material.diffuseColor");

// A shallow, continuous film on the existing curved media. The cut
// corneal strip also has a clear film but no transmission pass of its
// own. Its two faces remain translucent over the underlying specimen.
export function opticalFilm(m:Mat,role:"cornea"|"lens"|"gel"|"edge",shared:()=>Finish){
 const edge=role==="edge",lens=role==="lens";
 const loose=lens||role==="gel";
 if(loose)m.userData.dishLight={value:0};
 if(edge){
   m.ior=1.376;m.specularIntensity=.89;
   m.roughness=.158;m.clearcoat=.58;m.clearcoatRoughness=.118;
 }
 const ripple=role==="gel"?.025:role==="lens"?.006:edge?.024:.011;
 m.customProgramCacheKey=()=>edge?"porcine-corneal-section-1":lens?"porcine-lens-5":loose?"porcine-gel-3":"porcine-media-2";
 m.onBeforeCompile=s=>{
   s.uniforms.eyeRipple={value:ripple};
   if(loose)s.uniforms.dishLight=m.userData.dishLight;
   if(lens)s.uniforms.equatorZ={value:m.userData.equatorZ??0};
   s.uniforms.eyeGrain={value:shared().grain};
   s.vertexShader="varying vec3 eyePoint;\n"+s.vertexShader.replace(
    "#include <begin_vertex>","#include <begin_vertex>\neyePoint=position;");
   s.fragmentShader=`varying vec3 eyePoint;
    uniform highp sampler3D eyeGrain;
    uniform mat3 normalMatrix;
    uniform float eyeRipple;
    ${loose?"uniform float dishLight;":""}
    ${lens?lensPath:""}
   `+s.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
    vec2 localFilm=texture(eyeGrain,eyePoint*1.31).rb-.5;
    vec3 wave=sin(eyePoint*vec3(6.3,7.5,9.8)+eyePoint.zxy*4.8+localFilm.xyx);
    vec3 tilt=normalMatrix*(wave+vec3(localFilm.yx,localFilm.x));
    tilt*=eyeRipple/max(.0001,length(normalMatrix[0]));
    ${edge?`
     // Both domes share the same elliptical rim. Bend the highlight
     // across that narrow strip, without adding a solid blue hoop.
     vec2 unit=eyePoint.xy/vec2(.60,.52*.965);
     float ring=length(unit);
     float sag=.281-.049*unit.y*unit.y/max(.0001,ring*ring);
     float drop=sag*pow(ring,2.25);
     float through=clamp((1.044-eyePoint.z-drop)/(.0626+.08*drop),0.,1.);
     vec3 radial=normalize(normalMatrix*vec3(eyePoint.x*1.66,eyePoint.y*1.9,1.));
     tilt+=radial*(.56*(1.-2.*through));
    `:""}
    normal=normalize(normal+tilt-normal*dot(normal,tilt));
    roughnessFactor=clamp(roughnessFactor+.082*localFilm.x,.075,.24);
    ${loose?"roughnessFactor=mix(roughnessFactor,.072+.026*localFilm.x,dishLight);":""}
   `).replace("#include <clearcoat_normal_fragment_maps>",`#include <clearcoat_normal_fragment_maps>
    #ifdef USE_CLEARCOAT
     clearcoatNormal=normal;
    #endif
   `).replace("#include <transmission_fragment>",`
    vec3 dryDiffuse=totalDiffuse;
    ${loose?`
    material.diffuseColor=mix(material.diffuseColor,vec3(.964,.986,.977),dishLight);
    `:""}
    ${lens?refractLens:role==="gel"?T.ShaderChunk.transmission_fragment.replace("material.thickness = thickness;",`
      // Estimate the distance to the base of the released gel. Below
      // the visible horizon retain the fitted thickness of the seated gel.
      vec3 entering=normalize(transpose(normalMatrix)*refract(-geometryViewDir,normal,1./1.337));
      float zSpan=clamp((eyePoint.z+.178)/max(.46,-entering.z),.01,1.04);
      material.thickness=mix(thickness,zSpan,dishLight*smoothstep(.1,.46,-entering.z));
    `):"#include <transmission_fragment>"}
    #ifdef USE_TRANSMISSION
     float subtractDry=${lens?"mix(.91,.58,smoothstep(.05,.73,material.thickness))":".91"};
     ${loose?"subtractDry=mix(subtractDry,.887,dishLight);":""}
     totalDiffuse=max(vec3(0.),totalDiffuse-dryDiffuse*(1.-material.transmission)*subtractDry);
     ${lens?`
      vec3 path=entering*material.thickness;
      float scatter=(.72*suture(atLens+.051*path)+.28*suture(atLens+.946*path))*
       (.036+.034*dishLight)*smoothstep(.015,.165,material.thickness);
      totalDiffuse=mix(totalDiffuse,dryDiffuse*vec3(.92,.86,.74),scatter);
     `:""}
    #endif
   `);
   if(edge)s.fragmentShader=s.fragmentShader.replace("#include <opaque_fragment>",`
    vec3 under=totalDiffuse;
    #ifdef USE_CLEARCOAT
     under*=1.-material.clearcoat*Fcc;
    #endif
    vec3 reflected=max(vec3(0.),outgoingLight-under);
    float scatter=diffuseColor.a*(.43+.12*abs(1.-2.*through)+.065*localFilm.y);
    float grazing=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),5.);
    float coverage=clamp(scatter+.053+.55*grazing+.73*max3(reflected),.065,.94);
    outgoingLight=(under*scatter+reflected)/coverage;
    diffuseColor.a=coverage;
    #include <opaque_fragment>
   `);
 };
}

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
 m.customProgramCacheKey=()=>isLens?"porcine-section-lens-4":"porcine-section-optic-3";
 m.onBeforeCompile=s=>{
  const {grain,slopes}=shared();
  const {field,box,shape}=data??=envelope(source);
  s.uniforms.eyeWall={value:field};
  s.uniforms.eyeBox={value:box};
  s.uniforms.eyeShape={value:shape};
  s.uniforms.eyeLens={value:Number(isLens)};
  if(isLens)s.uniforms.equatorZ={value:m.userData.equatorZ??0};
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
    ${isLens?crystalline:""}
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
   vec3 warp=bow*mix(.235,.395,eyeLens)+broad*mix(.084,.026,eyeLens)+fine*.016;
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
   // Use the remaining chord in the original lenticular envelope as
   // a soft extinction cue. It varies with the actual plane and view.
   // Its small capped contribution is optical only, never a measured
   // thickness (a subsequent trim can remove part of the far wall).
   vec3 centreRay=local*eyeShape;
   vec3 into=normalize((transpose(toEye)*refract(-geometryViewDir,film,.7082))*eyeShape);
   float closest=dot(centreRay,into);
   float remain=1.-dot(centreRay,centreRay);
   float path=clamp(sqrt(max(0.,remain+closest*closest))-closest,0.,1.4);
   float inner=eyeLens*smoothstep(.03,.9,remain)*smoothstep(.0,1.2,path);
   float scatter=diffuseColor.a*(mix(.36,.186,eyeLens)+.218*meniscus+.041*(fluid.b-.5)+.189*inner);
   ${isLens?"scatter+=.021*suture(eyePoint-vec3(0.,0.,equatorZ));":""}
   under*=vec3(1.,.989,.956)+inner*vec3(.025,.024,.012);
   float coverage=clamp(scatter+.033+.64*grazing+.74*max3(reflected)+.119*inner,.032,.97);
   outgoingLight=(under*scatter+reflected)/coverage;
   diffuseColor.a=coverage;
   #include <opaque_fragment>
  `);
 };
}
