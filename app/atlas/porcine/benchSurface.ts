import * as T from "three";

// World-space wear on the work surface. Keep these albedo and normal
// changes independent from the movable tools' much finer machining marks.
const microRelief=/* glsl */`
 float clothFiber(vec2 q){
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
const mat=/* glsl */`
   vec2 padLocal=vBumpMapUv*2.08;
   float wrinkle=
     pressedCrease(padLocal,vec2(-4.8,2.61),vec2(.17,-.985),.12,2.25)+
     .53*pressedCrease(padLocal,vec2(-4.71,2.36),vec2(.26,-.966),.089,1.27)+
     .73*pressedCrease(padLocal,vec2(.08,-3.01),vec2(.08,.997),.105,2.93)+
     .41*pressedCrease(padLocal,vec2(-.82,-2.88),vec2(.05,.999),.072,1.98)+
     .69*pressedCrease(padLocal,vec2(4.85,-1.33),vec2(.97,-.24),.123,3.);
   float cushion=smoothstep(1.63,3.48,abs(padLocal.y));
   float fibre=clothFiber(padLocal);
   float weave=clothFiber(3.2*padLocal+.1*fibre);
   float fold=wrinkle*(.86+.14*fibre)+cushion*.27*fibre;
   diffuseColor.rgb*=vec3(1.03,1.,.96)*(.998-.105*fold+.054*fibre+.023*weave);
   // Wicking through an irregular network of fibres softens the margins
   // of the small wet areas at the bases of the two dishes.
   vec2 drip=vec2(padLocal.x-4.65,abs(padLocal.y)-1.64);
   float pool=length(drip)+.045*weave+.034*fibre+(.45-patina)*.096;
   float moisture=(1.-smoothstep(1.34,1.64,pool))*smoothstep(.95,1.28,pool)*
    clamp(.47-.28*sin(4.1*drip.x-padLocal.y)+.3*fibre,0.,1.);
   diffuseColor.rgb*=1.-moisture*vec3(.41,.34,.32);`;
const matSlope=/* glsl */`
   float field=fold*.016 + .0011*weave;
   normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(field),dFdy(field)),faceDirection);
   roughnessFactor=clamp(roughnessFactor-.39*moisture,.35,.99);`;
const satin=/* glsl */`
   vec2 stock=vBumpMapUv;
   // Independent longitudinal and diagonal feeds on drawn steel soften
   // long repetitive bands when the rim is seen at a grazing angle.
   vec3 scuff=texture2D(bumpMap,mat2(.537,-.147,.147,.537)*stock.yx+.41).rgb;
   float polish=clothFiber(stock*.81);
   float nick=texture2D(bumpMap,mat2(.24,-.41,.41,.24)*stock).a;
   diffuseColor.rgb*=.976+.062*polish+.41*(scuff.b-.5)-.19*nick;`;
const steelSlope=/* glsl */`
   float field=.0019*polish+.00022*scuff.r-.00029*nick;
   normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(field),dFdy(field)),faceDirection);
   roughnessFactor=clamp(roughnessFactor+.023*polish+.12*(scuff.g-.79)+.21*nick,.165,.51);`;

export function dressSurface(f:T.MeshStandardMaterial,type:"fabric"|"satin"){
 const previous=f.onBeforeCompile,base=f.customProgramCacheKey();
 f.customProgramCacheKey=()=>base+"-bench-surface-1-"+type;
 f.onBeforeCompile=function(program,renderer){
  previous.call(this,program,renderer);
  const fabric=type==="fabric";
  program.fragmentShader=microRelief+"\n"+program.fragmentShader
   .replace("#include <roughnessmap_fragment>",(fabric?mat:satin)+"\n#include <roughnessmap_fragment>")
   .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\n"+(fabric?matSlope:steelSlope));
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
