import * as T from "three";

type RibSurface={id?:string;face?:boolean;geometry:T.BufferGeometry;material:T.Material};
const coated=new WeakSet<T.Material>();

// Each stock rib has eight rails. Recompute distance on the final
// posed centres; preserve the rail identities when a preparation bends.
// xy on each ring avoids a discontinuity along the cylindrical seam.
function arcField(g:T.BufferGeometry){
 const p=g.attributes.position,I=g.index?.array;
 if(!p||!I||p.count!==3408||I.length!==6656*3)return;
 const values=new Float32Array(4*p.count),c=new T.Vector3(),prev=new T.Vector3(),v=new T.Vector3();
 let first=0,part=0,offset=0;
 while(first<p.count){
  let end=first;
  const start=offset;
  do{
   if(offset+2>=I.length)return;
   const a=I[offset],b=I[offset+1],d=I[offset+2];
   if(Math.min(a,b,d)<first)return;
   end=Math.max(end,a,b,d);offset+=3;
  }while(offset<I.length&&Math.min(I[offset],I[offset+1],I[offset+2])<=end);
  const count=end-first+1;
  if((count!==114&&count!==50)||offset-start!==6*(count-2)||end>=p.count)return;
  let length=0;
  const rings=(count-2)/8;
  for(let i=-1;i<=rings;i++){
   const cap=i<0||i===rings,n=cap?1:8,a=i<0?first:i===rings?end:first+1+i*8;
   c.set(0,0,0);
   for(let j=0;j<n;j++)c.add(v.fromBufferAttribute(p,a+j));
   c.multiplyScalar(1/n);
   if(i>=0)length+=prev.distanceTo(c);
   prev.copy(c);
   for(let j=0;j<n;j++){
    const k=4*(a+j);
    values[k]=length;
    values[k+1]=cap?0:Math.cos(j*Math.PI*.25);
    values[k+2]=cap?0:Math.sin(j*Math.PI*.25);
   }
  }
  if(!(length>0&&Number.isFinite(length)))return;
  for(let i=first;i<=end;i++)values[4*i+3]=part+.125+.75*values[4*i]/length;
  first=end+1;part++;
 }
 if(offset!==I.length||part!==40)return;
 return new T.BufferAttribute(values,4);
}

// The existing directional lamp owns the only shadow map. Reconstruct
// soft occlusion with a rotated filter (16 depth reads instead of 17
// on this renderer). The more distant blockers also attenuate sky fill.
// The ordinary shadow path remains available for every other setup.
const shade=/* glsl */`
float ribCover=0.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 float ribReceiver(sampler2D depths,vec2 size,float strength,float bias,float radius,vec4 coord){
  #if defined(SHADOWMAP_TYPE_PCF) && !defined(USE_REVERSED_DEPTH_BUFFER)
   if(radius>=2.4&&radius<=3.){
    vec3 p=coord.xyz/coord.w;
    if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
    vec2 uv=p.xy*size-.5;
    vec2 cell=.2*vec2(2.*uv.x-uv.y,uv.x+2.*uv.y);
    vec2 base=floor(cell)-1.,f=fract(cell);
    vec2 start=vec2(2.*base.x+base.y,2.*base.y-base.x);
    float k=clamp(3.*radius*radius/68.-1./12.,.19,.308);
    vec4 w=vec4(k,1.-2.*k,k,0.);
    vec4 wx=mix(w,w.wxyz,f.x),wy=mix(w,w.wxyz,f.y);
    float pen=max(.000019,.74*abs(bias));
    float blocked=0.,deep=0.;
    ivec2 limit=ivec2(size)-1;
    for(int j=0;j<4;j++)for(int i=0;i<4;i++){
     vec2 pixel=start+vec2(2.,-1.)*float(i)+vec2(1.,2.)*float(j);
     ivec2 at=clamp(ivec2(round(pixel)),ivec2(0),limit);
     float z=unpackRGBAToDepth(texelFetch(depths,at,0));
     float gap=p.z+bias-z;
     float hit=wx[i]*wy[j]*smoothstep(-pen,pen,gap);
     blocked+=hit;
     deep+=hit*smoothstep(.58*pen,6.3*pen,gap);
    }
    ribCover=max(ribCover,clamp(strength*deep,0.,1.));
    return 1.-clamp(strength*blocked,0.,1.);
   }
  #endif
  return getShadow(depths,size,strength,bias,radius,coord);
 }
#endif
`;

const film=/* glsl */`
 vec2 ribWet;
 {
  float arc=vRibArc.x,part=floor(vRibArc.w);
  float path=clamp((fract(vRibArc.w)-.125)/.75,0.,1.);
  vec2 ring=vRibArc.yz;
  float side=smoothstep(.09,.77,dot(ring,ring));
  float seed=.59*sin(2.41*part+.71)+.41*sin(3.83*part-.15);
  vec2 axis=vec2(cos(1.47*part),sin(1.47*part));
  float across=dot(axis,ring),rounding=dot(vec2(-axis.y,axis.x),ring);
  // A longitudinal tissue sheath modulates the existing bone pigment.
  // Its individual wisps follow the bent rib around its circumference.
  vec3 chart=vec3(.043*arc,.159*across,.177*rounding)
    +vec3(.324,.112,.671)*part+.068*(fine.brr-.5)+.097*(body.rbr-.5);
  vec4 haze=texture(benchData,chart);
  float wrap=clamp(.40+.26*seed+.71*(haze.r-.5)+.83*(body.b-.5)
    +.137*sin(.235*arc+.57*part+.97*rounding)+.087*across,.032,.96);
  float strand=1.37*across+.52*rounding+.014*arc+.167*sin(.26*arc+part)
    +.27*(haze.b-.5)+.085*(fine.r-.5);
  vec2 d=vec2(dFdx(strand),dFdy(strand));
  float fw=length(d),visible=side*(1.-smoothstep(.16,.47,fw));
  float ripple=visible*sin(6.283185*strand);
  float glint=visible*smoothstep(.49,.99,cos(6.283185*strand));
  float nearJoint=1.-smoothstep(.018,.158,path);
  float tip=smoothstep(.71,.992,path);
  float value=1.+.293*(haze.b-.5)+.205*(haze.r-.5)+.078*seed+
   .062*ripple+.085*glint-.121*nearJoint+.054*tip;
  vec3 sheath=mix(vec3(.943,1.012,1.459),vec3(.857,.708,1.021),wrap);
  diffuseColor.rgb*=sheath*clamp(value,.636,1.36);
  roughnessFactor=clamp(.412+.104*(haze.r-.5)+.091*(body.r-.5)
   +.028*nearJoint-.046*glint+.041*(1.-side),.30,.541);

  // A small tangent perturbation follows material points. The normal is
  // expressed in the current view frame, the slope in specimen units.
  float scaleInv=max(.00001,length(normalMatrix[0]));
  vec3 ax=-dFdx(vViewPosition)*scaleInv,ay=-dFdy(vViewPosition)*scaleInv;
  vec3 A=cross(ay,normal),B=cross(normal,ax);
  float det=dot(ax,A);
  vec3 basis=cross(ax,ay);
  vec3 tilt=(d.x*A+d.y*B)*(.047*ripple*det/max(1.e-15,max(det*det,.04*dot(basis,basis))));
  tilt*=inversesqrt(1.+63.*dot(tilt,tilt));
  normal=normalize(normal+tilt);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal+1.26*tilt);
  #endif
  ribWet=vec2(clamp(.177+.172*wrap+.063*glint+.11*(haze.b-.5),.121,.45),
   clamp(.326-.063*wrap+.074*(body.b-.5)-.043*glint,.212,.404));
 }
 #include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
  material.clearcoat=ribWet.x;
  material.clearcoatRoughness=min(1.,ribWet.y+geometryRoughness);
 #endif
`;

// Install once on the v4 assembly after posing, before any native cut.
// New section faces have their own material; leave them and the GLB
// arrays, rig, silhouette, collision, and picking data intact.
export function carpRibFilm(surfaces:readonly RibSurface[]){
 const rib=surfaces.find(s=>s.id==="fish-ribs"&&!s.face);
 if(!rib||!(rib.material instanceof T.MeshPhysicalMaterial)||!rib.material.userData.nativeGrain||
    coated.has(rib.material)||surfaces.some(s=>s!==rib&&s.material===rib.material))return false;
 const arc=arcField(rib.geometry);
 if(!arc)return false;
 rib.geometry.setAttribute("carpRib",arc);
 const m=rib.material,old=m.onBeforeCompile,key=m.customProgramCacheKey();
 coated.add(m);
 m.customProgramCacheKey=()=>key+"-carp-rib-v4-1";
 m.onBeforeCompile=function(s,renderer){
  old.call(this,s,renderer);
  const vary="varying vec4 vRibArc;\n",shadow="#include <shadowmap_pars_fragment>";
  s.vertexShader="attribute vec4 carpRib;\n"+vary+
   s.vertexShader.replace("#include <begin_vertex>","$&\nvRibArc=carpRib;");
  const lights=T.ShaderChunk.lights_fragment_begin.replace(/getShadow\(\s*directionalShadowMap/,"ribReceiver( directionalShadowMap");
  s.fragmentShader=vary+s.fragmentShader.replace(shadow,shadow+"\n"+shade)
   .replace("#include <lights_physical_fragment>",film)
   .replace("#include <lights_fragment_begin>",lights)
   .replace("#include <aomap_fragment>",/* glsl */`$&
    reflectedLight.indirectDiffuse*=vec3(1.)-vec3(.177,.238,.278)*ribCover;
    reflectedLight.indirectSpecular*=1.-.284*ribCover;
    #ifdef USE_CLEARCOAT
     clearcoatSpecularIndirect*=1.-.225*ribCover;
    #endif
   `);
 };
 return true;
}
