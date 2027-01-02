import * as T from "three";

// The well and the rim share a single mipmapped machining texture.
const microRelief=/* glsl */`
 float surfaceWash(vec2 q){
  float thread=sin(q.x*5.61+q.y*2.03+1.42*sin(q.y*1.50));
  return thread*.43 + sin(q.x*1.80-q.y*3.73+thread)*.57;
 }
 float pressedCrease(vec2 q,vec2 a,vec2 n,float w,float l){
  vec2 p=q-a;
  float y=dot(p,vec2(n.y,-n.x));
  float d=(dot(p,n)+y*y*.025+.014*sin(y*6.))/w;
  float v=y/l;
  return exp2(-d*d-v*v*1.6)*(.96+.20*d);
 }`;
const well=/* glsl */`
   vec2 padLocal=vBumpMapUv*2.23;
   // Fine draw marks near the return and a thin wet annulus at each foot.
   float drawMark=
     pressedCrease(padLocal,vec2(-4.8,2.61),vec2(.17,-.985),.026,1.78)+
     .67*pressedCrease(padLocal,vec2(.08,-3.01),vec2(.08,.997),.032,2.93)+
     .49*pressedCrease(padLocal,vec2(4.85,-1.33),vec2(.97,-.24),.018,1.28);
   float stain=surfaceWash(3.2*padLocal+.1*polish);
   vec2 drip=vec2(padLocal.x-4.65,abs(padLocal.y)-1.64);
   float pool=length(drip)+.029*stain+.022*polish+(.45-patina)*.054;
   float moisture=(1.-smoothstep(1.34,1.53,pool))*smoothstep(1.14,1.31,pool)*
    clamp(.19-.09*sin(4.1*drip.x-padLocal.y)+.12*polish,0.,.39);
   diffuseColor.rgb*=1.-.092*drawMark+.025*stain-.38*moisture;`;
const wellSlope=/* glsl */`
   float trace=-.00043*drawMark+.00023*stain;
   normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(trace),dFdy(trace)),faceDirection);
   roughnessFactor=clamp(roughnessFactor-.39*moisture+.038*stain+.08*drawMark,.22,.64);`;

// A broad ceiling reflector on this material only. Its footprint follows
// the reflected world ray. BenchContact attenuates it with the other light.
const ceiling=/* glsl */`
   vec3 roofRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
   vec2 roof=padLocal+3.4*roofRay.xy/max(.18,roofRay.z);
   float widthX=abs(roof.x+.27*roof.y-.42);
   float canopy=(1.-smoothstep(2.1,8.8,widthX))*(1.-smoothstep(3.4,9.2,abs(roof.y)));
   float gloss=1.-smoothstep(.18,.8,roughnessFactor);
   float strip=1.-smoothstep(.04,1.08-.57*gloss,abs(widthX-3.62));
   outgoingLight+=diffuseColor.rgb*vec3(1.09,1.,.89)*smoothstep(.04,.72,roofRay.z)*
     (.22+.26*canopy+.25*gloss*strip);`;
const satin=/* glsl */`
   vec2 stock=vBumpMapUv;
   // Independent longitudinal and diagonal feeds on drawn steel soften
   // long repetitive bands when the rim is seen at a grazing angle.
   vec3 scuff=texture2D(bumpMap,mat2(.537,-.147,.147,.537)*stock.yx+.41).rgb;
   float polish=surfaceWash(stock*.81);
   float nick=texture2D(bumpMap,mat2(.24,-.41,.41,.24)*stock).a;
   diffuseColor.rgb*=.976+.062*polish+.41*(scuff.b-.5)-.19*nick;`;
const steelSlope=/* glsl */`
   float field=.0019*polish+.00022*scuff.r-.00029*nick;
   normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(field),dFdy(field)),faceDirection);
   roughnessFactor=clamp(roughnessFactor+.023*polish+.12*(scuff.g-.79)+.21*nick,.165,.51);`;

export function dressSurface(f:T.MeshStandardMaterial,type:"well"|"satin"){
 const previous=f.onBeforeCompile,base=f.customProgramCacheKey();
 f.customProgramCacheKey=()=>base+"-bench-surface-2-"+type;
 f.onBeforeCompile=function(program,renderer){
  previous.call(this,program,renderer);
  const floor=type==="well";
  program.fragmentShader=microRelief+"\n"+program.fragmentShader
   .replace("#include <roughnessmap_fragment>",satin+(floor?well:"")+"\n#include <roughnessmap_fragment>")
   .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\n"+steelSlope+(floor?wellSlope:""));
  if(floor)program.fragmentShader=program.fragmentShader.replace("#include <opaque_fragment>",ceiling+"\n#include <opaque_fragment>");
 };
}

// Reuse the spare channel of the mipmapped machining texture. The sparse
// curved strokes are baked once, with wrapping, never evaluated per frame.
export function brushing(bytes:Uint8Array,size:number){
 for(let i=3;i<bytes.length;i+=4)bytes[i]=0;
 let seed=13139;
 const next=()=>{seed=Math.imul(1664525,seed)+1013904223>>>0;return seed/4294967296};
 for(let i=0;i<91;i++){
  let x=next()*size,y=next()*size,angle=next()*Math.PI;
  const turn=(next()-.5)*.022,length=21+97*next(),power=next()*.83;
  for(let j=0;j<length;j++){
   x+=Math.cos(angle);y+=Math.sin(angle);angle+=turn;
   const f=power*(.66+.34*next())*Math.sin(Math.PI*j/length);
   for(let k=0;k<4;k++){
    const a=Math.floor(x)+(k&1),b=Math.floor(y)+(k>>1);
    const h=Math.round(255*f*(1-Math.abs(x-a))*(1-Math.abs(y-b)));
    const index=4*(((a+size)%size)+size*((b+size)%size))+3;
    bytes[index]=Math.max(bytes[index],h);
   }
  }
 }
}
