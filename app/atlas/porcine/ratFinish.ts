import * as T from "three";
import {mottle} from "./eyeFinish";
import type {Assembly} from "./assemblyCatalog";
import type {Surface} from "./serialSection";

// The rat study is one scan partitioned into teaching regions. Recover
// one ring of shading neighbours across their coincident seams. The
// lookup is temporary and never welds the actual geometry or its indices.
function scanField(surfaces:readonly Surface[]){
 const count=surfaces.reduce((n,s)=>n+s.geometry.attributes.position.count,0);
 const xyz=new Float32Array(3*count),turn=new Float32Array(count),weight=new Uint16Array(count);
 const slots=new Uint32Array(2**Math.ceil(Math.log2(2*count))),mask=slots.length-1;
 let used=0;
 const refs=surfaces.map(({geometry:g})=>{
  const {position:p,normal:n}=g.attributes,index=g.index!.array;
  const pos=p.array,normal=n.array;
  const ref=new Uint32Array(p.count);
  for(let i=0;i<p.count;i++){
   const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2];
   // Hash only to locate a bucket. Compare all three unrounded coordinates
   // so adjacent thin sheets never share samples.
   let key=(Math.imul(x*4096,73856093)^Math.imul(y*4096,19349663)^Math.imul(z*4096,83492791))&mask;
   let j=slots[key]-1;
   while(j>=0&&(xyz[j*3]!==x||xyz[j*3+1]!==y||xyz[j*3+2]!==z)){
    key=(key+1)&mask;j=slots[key]-1;
   }
   if(j<0){
    j=used++;slots[key]=j+1;
    xyz[3*j]=x;xyz[3*j+1]=y;xyz[3*j+2]=z;
   }
   ref[i]=j;
  }
  // Signed normal change along the scanned edge. Convex ridges are
  // slightly smoother, recesses retain a little more warm pigment.
  function edge(i:number,j:number){
   const a=ref[i],b=ref[j],u=a*3,v=b*3;
   const x=xyz[v]-xyz[u],y=xyz[v+1]-xyz[u+1],z=xyz[v+2]-xyz[u+2];
   const d=(x*(normal[3*j]-normal[3*i])+y*(normal[3*j+1]-normal[3*i+1])+z*(normal[3*j+2]-normal[3*i+2]))/
     Math.sqrt(Math.max(1e-8,x*x+y*y+z*z));
   turn[a]+=d;turn[b]+=d;weight[a]++;weight[b]++;
  }
  for(let i=0;i<index.length;i+=3){
   const a=index[i],b=index[i+1],c=index[i+2];
   edge(a,b);edge(b,c);edge(c,a);
  }
  return ref;
 });
 return {refs,turn,weight};
}

const ivory=new T.Color(0xded2bc);
const smooth=T.MathUtils.smoothstep;
function tone(g:T.BufferGeometry,m:T.MeshPhysicalMaterial,field:ReturnType<typeof scanField>,part:number){
 const {position:p,color:source}=g.attributes,ref=field.refs[part];
 const rgb=new T.BufferAttribute(new Float32Array(4*p.count),4);
 const relief=new T.BufferAttribute(new Uint8Array(2*p.count),2,true);
 // Keep each material's original pigment intact; lift only the channels
 // suppressed by the educational palette via linear vertex multipliers.
 const r=ivory.r/m.color.r,h=ivory.g/m.color.g,b=ivory.b/m.color.b;
 for(let i=0;i<p.count;i++){
  const j=ref[i],amount=field.turn[j]/Math.max(1,field.weight[j]);
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ao=source.getX(i);
  const wash=mottle(x*.127+.47,y*.144-.31,z*.118+.25);
  const dust=mottle(z*.616+.13*wash,x*.553,y*.491-.39);
  const cavity=1-smooth(amount,-.3,.06);
  const ridge=smooth(amount,.13,.5)*smooth(ao,.39,.89);
  const wear=.37*cavity+.41*(1-smooth(ao,.38,.78))+.22*smooth(wash+.35*dust,.07,.55);
  const level=ao*(.957+.156*wash+.136*dust+.064*ridge-.167*cavity);
  rgb.setXYZW(i,r*level*(1-.21*wear),h*level*(1-.38*wear),b*level*(1-.518*wear),source.getW(i));
  relief.setXY(i,cavity,ridge);
 }
 g.setAttribute("color",rgb);
 g.setAttribute("ratRelief",relief);
}

// Filter the mineral speckle in the original scan frame, including on
// detached parts. Only the light response changes, never the silhouette.
const mineral=/* glsl */`
 {
  float hollow=vRatRelief.x;
  float ridge=vRatRelief.y;
  vec3 spot=labCoord*.36+.15*(body.rbb-.5)+.038*(fine.brr-.5);
  vec4 dust=texture(benchData,spot);
  vec4 slope=texture(benchSlope,spot+.032*dust.bbr);
  float fleck=(1.-smoothstep(.15,.34,.67*dust.r+.33*dust.b))*(1.-.53*ridge);
  float warmth=.096*(body.r-.5)+.104*(dust.b-.5)-(.16+.098*hollow)*fleck;
  diffuseColor.rgb*=vec3(1.+.68*warmth,1.+warmth,1.+1.29*warmth);
  vec3 grainDir=normalMatrix*(slope.xyz-.5)/max(.0001,length(normalMatrix[0]));
  grainDir-=normal*dot(grainDir,normal);
  normal=normalize(normal+grainDir*(.42+.12*hollow-.22*ridge));
  roughnessFactor=clamp(roughnessFactor+.079*hollow-.062*ridge+
    .095*(dust.r-.5)+.105*slope.w,.34,.72);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(mix(clearcoatNormal,normal,.58));
  #endif
 }
`;

function finish(m:T.MeshPhysicalMaterial){
 m.roughness=.504;m.clearcoat=.09;m.clearcoatRoughness=.318;m.specularIntensity=.426;
 const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+":rat-mineral-1";
 m.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  if(!s.uniforms.benchData||!s.uniforms.benchSlope)return;
  // The base bench shader normally centres and scales its noise per
  // object. Keep one common frame even across very different region sizes.
  s.uniforms.benchOrigin={value:new T.Vector3()};
  s.uniforms.benchScale={value:new T.Vector4(48,.64,0,1)};
  const start="#include <begin_vertex>",end="#include <clearcoat_normal_fragment_begin>";
  s.vertexShader="attribute vec2 ratRelief; varying vec2 vRatRelief;\n"+
   s.vertexShader.replace(start,start+"\nvRatRelief=ratRelief;\n");
  s.fragmentShader="varying vec2 vRatRelief;\n"+s.fragmentShader.replace(end,end+"\n"+mineral);
 };
}

export function ratFinish(group:Assembly,surfaces:readonly Surface[]):void{
 if(group.id!=="rat"||group.species!=="rat"||group.parts.length!==surfaces.length)return;
 for(const s of surfaces){
  const g=s.geometry,m=s.material as T.MeshPhysicalMaterial;
  const {position:p,normal:n,color:c}=g.attributes;
  if(!s.id||!group.parts.includes(s.id)||!s.primary||s.face||m.userData.tissue!=="bone"||
     !m.isMeshPhysicalMaterial||!m.vertexColors||Math.min(m.color.r,m.color.g,m.color.b)<.001||
     !p?.count||p.itemSize!==3||!(p.array instanceof Float32Array)||!g.index||
     n?.count!==p.count||n.itemSize!==3||!(n.array instanceof Float32Array)||
     !("isBufferAttribute" in p)||!("isBufferAttribute" in n)||c?.count!==p.count||c.itemSize!==4||
     !c.normalized||!(c.array instanceof Uint8Array)||g.hasAttribute("ratRelief"))return;
 }
 const field=scanField(surfaces);
 surfaces.forEach(({geometry,material},i)=>{
  const m=material as T.MeshPhysicalMaterial;
  tone(geometry,m,field,i);
  finish(m);
 });
}
