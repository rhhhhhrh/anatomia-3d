import * as T from "three";
import {mottle} from "./eyeFinish";

// Native, indexed lofts from birdBody.mjs. Each starts and ends with a
// pole. The shank and the rounded end of the shank share one selectable
// part. Nothing here changes the mesh or its intersection surface.
const trouser=17*25+2,shaft=36*13+2,pad=12*18+2,toe=25*9+2;
const {smoothstep:smooth,lerp}=T.MathUtils;
const done=new WeakSet<T.BufferAttribute>();
const pale=new T.Color(0xa5b4c2),slate=new T.Color(0x758293),warm=new T.Color(0x928577);
const rose=new T.Color(0xbc6261),umber=new T.Color(0x89434a),buff=new T.Color(0xd08d73);

// Lower stations of the existing body loft. Blend only the small band
// of leg plumage lying close to that surface, on either side of the body.
const outline=[[-47,-17,-17,0],[-45,-35,4,11],[-39,-51,27,22],[-31,-64,50,30],
 [-19,-76,75,36],[-8,-82,87,39]];
function overlap(x:number,y:number,z:number){
 for(let i=1;i<outline.length;i++){
  const a=outline[i-1],b=outline[i];
  if(y<a[0]||y>b[0])continue;
  const t=(y-a[0])/(b[0]-a[0]),left=lerp(a[1],b[1],t),right=lerp(a[2],b[2],t);
  const u=(2*x-left-right)/Math.max(.01,right-left);
  const breadth=lerp(a[3],b[3],t)*Math.sqrt(Math.max(0,1-u*u));
  return 1-smooth(Math.abs(Math.abs(z)-breadth),.6,8.1);
 }
 return 0;
}

export function birdLegFinish(id:"bird-leg"|"bird-shank"|"bird-toes",g:T.BufferGeometry,m:T.MeshStandardMaterial){
 const {position:p,color:a}=g.attributes,coat=id==="bird-leg",digits=id==="bird-toes";
 const expected=coat?2*trouser:digits?8*toe:2*(shaft+pad);
 if(m.userData.cutSurface||!g.index||p?.count!==expected||p.itemSize!==3||a?.count!==p.count||
   !a.normalized||a.itemSize!==4||!(a.array instanceof Uint8Array))return;
 m.userData.animalCoat=coat?.009:.043;
 m.userData.animalCoatRoughness=coat?.62:.402;
 m.roughness=coat?.701:.526;
 m.vertexColors=true;m.color.set(0xffffff);
 if(a instanceof T.BufferAttribute&&done.has(a))return;
 const c=new T.BufferAttribute(new Uint8Array(a.array),4,true);
 const frame=new T.BufferAttribute(new Float32Array(4*p.count),4);
 const tone=new T.Color();
 if(coat){
  for(let start=0;start<p.count;start+=trouser){
   const last=start+trouser-1;
   const cx=(p.getX(start)+p.getX(last))*.5,cy=(p.getY(start)+p.getY(last))*.5;
   const dx=p.getX(last)-p.getX(start),dy=p.getY(last)-p.getY(start);
   const span=Math.max(.001,Math.hypot(dx,dy)),cos=dx/span,sin=dy/span;
   for(let i=start;i<=last;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const u=(x-cx)*cos+(y-cy)*sin,v=(x-cx)*sin-(y-cy)*cos;
    const w=Math.abs(z)-Math.abs(p.getZ(start)),join=overlap(x,y,z);
    frame.setXYZW(i,u,v,w,join);
    const stream=u*(1+.016*v)+.083*v;
    const tuft=mottle(stream*.41,v*.097,z*.37),wash=mottle(.11*x,.123*y,.17*z);
    const end=smooth(v+1.54*tuft,2.7,18.7);
    tone.copy(pale).lerp(slate,.199+.54*end+.16*wash)
     .lerp(warm,.092+.087*tuft).multiplyScalar(1+.21*tuft+.116*wash-.074*join);
    c.setXYZ(i,tone.r*a.getX(i),tone.g*a.getY(i),tone.b*a.getZ(i));
   }
  }
 }else{
  const sides=digits?9:13,steps=digits?24:35;
  for(let i=0;i<p.count;i++){
   const j=i%(digits?toe:shaft+pad),round=!digits&&j>=shaft;
   const t=T.MathUtils.clamp(Math.floor((j-1)/sides)/steps,0,1);
   const cap=j===0||j===(digits?toe:shaft)-1;
   const angle=2*Math.PI*((j-1)%sides)/sides;
   const u=cap||round?0:Math.cos(angle),v=cap||round?0:Math.sin(angle);
   // Recover the source's transported ring and its eight / thirteen
   // pigment cycles. No angular seam, even through the back of a toe.
   frame.setXYZW(i,u,v,t,round?0:digits?8:13);
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const field=mottle(.32*x,.37*y,.34*z),speck=mottle(.87*x,.79*y,.9*z);
   const ridge=round?0:Math.cos(2*Math.PI*(t*(digits?8:13)-(digits?.25:0)+.076*u+.036*field));
   const shadow=round?.47:1-smooth(t,.02,digits?.29:.42);
   const tip=digits?smooth(t,.785,.99):0;
   tone.copy(rose).lerp(umber,.12+.46*shadow+.27*tip+.093*field)
    .lerp(buff,.206+.119*ridge+.076*speck)
    .multiplyScalar(.934+.135*field+.082*speck+.078*ridge-.079*shadow);
   c.setXYZ(i,tone.r*a.getX(i),tone.g*a.getY(i),tone.b*a.getZ(i));
  }
 }
 done.add(c);g.setAttribute("color",c);g.setAttribute("atlasWild",frame);
}

const down=/* glsl */`
 {
  float u=vAnimal.x,v=vAnimal.y,w=vAnimal.z;
  float stream=u*(1.+.016*v)+.083*v;
  vec3 path=vec3(stream*.068,v*.013,w*.063)+.044*(fine.brr-.5);
  vec4 tuft=texture(benchData,path);
  vec3 track=path*2.71+.077*(tuft.brg-.5);
  vec4 hairs=texture(benchData,track);
  vec4 relief=texture(benchSlope,track);
  float sweep=stream+.76*(tuft.b-.5)+.32*(hairs.r-.5);
  float phase=sweep*8.1+5.7*tuft.r+3.1*hairs.b;
  float barb=sin(phase)*(1.-smoothstep(.9,3.,fwidth(phase)));
  float px=max(.001,fwidth(tuft.g));
  float parting=(1.-smoothstep(.052,.288+.52*px,tuft.g))*min(1.,.194/px);
  float fleck=.62*(tuft.r-.5)+.58*(hairs.b-.5)+.417*(hairs.r-.5);
  diffuseColor.rgb*=clamp(1.+fleck+.153*barb-.23*parting,.54,1.42);
  vec3 flank=normalMatrix*vec3(.265*(labCoord.x+8.),.72*(labCoord.y+1.),labCoord.z);
  flank/=max(.00001,length(flank));
  float join=vAnimal.w*smoothstep(.02,.54,dot(flank,normalize(vViewPosition)));
  vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
  vec3 U=cross(dy,normal),V=cross(normal,dx);
  vec3 dir=sign(dot(dx,U))*(dFdx(sweep)*U+dFdy(sweep)*V);
  dir/=max(.000001,length(dir));
  vec3 slope=normalMatrix*(relief.xyz-.5)/max(.0001,length(normalMatrix[0]));
  vec3 ruffle=dir*(.14*barb+.39*(tuft.b-.5)+.23*(hairs.r-.5));
  normal=normalize(mix(normal,flank,.69*join)+ruffle+.61*(slope-normal*dot(slope,normal))-.36*tangentGrain);
  roughnessFactor=clamp(.657+.129*fleck+.064*parting+.064*relief.a,.538,.785);
 }
`;

const scales=/* glsl */`
 {
  float cycles=vAnimal.w;
  float toe=1.-step(10.,cycles);
  float tube=step(1.,cycles)*smoothstep(.03,.42,length(vAnimal.xy));
  vec3 local=vec3(vAnimal.xy*.318,vAnimal.z*cycles*.135);
  vec3 atFoot=mix(labCoord*.126,local,tube)+.038*(fine.brg-.5);
  vec4 grainFoot=texture(benchData,atFoot);
  vec4 slopeFoot=texture(benchSlope,atFoot);
  float station=vAnimal.z*cycles-.25*toe+.076*vAnimal.x+.097*(grainFoot.b-.5);
  float px=max(.001,fwidth(station));
  float visible=tube*(1.-smoothstep(.23,.58,px));
  float edge=abs(fract(station)-.5);
  float groove=visible*(1.-smoothstep(.019,.107+.59*px,edge))*min(1.,.22/px);
  float line=sin(6.283185*station)*visible;
  float cell=1.-smoothstep(.063,.31+.7*fwidth(grainFoot.g),grainFoot.g);
  vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
  vec3 U=cross(dy,normal),V=cross(normal,dx);
  vec3 dir=sign(dot(dx,U))*(dFdx(station)*U+dFdy(station)*V);
  dir/=max(.000001,length(dir));
  vec3 tilt=normalMatrix*(slopeFoot.xyz-.5)/max(.0001,length(normalMatrix[0]));
  normal=normalize(normal+dir*(.177*line)+.72*(tilt-normal*dot(tilt,normal))-.39*tangentGrain);
  float pigment=.39*(grainFoot.r-.5)+.19*(grainFoot.b-.5)-.12*cell;
  diffuseColor.rgb*=1.+pigment+vec3(.068,.11,.12)*line-vec3(.27,.42,.39)*groove;
  roughnessFactor=clamp(.493+.122*cell+.139*groove+.105*(grainFoot.b-.5)-.039*line,.389,.717);
 }
`;

export function birdLegShader(id:string){
 return id==="bird-leg"?down:id==="bird-shank"||id==="bird-toes"?scales:"";
}

// The intact plumage and cutaway use different triangulations of the
// same body loft. Bias only the inner draw while those two originals
// coincide in one tray group. A separate view or a clipped piece uses
// its ordinary depth. Ray tests always see the original geometry.
type Layer={id?:string;geometry:T.BufferGeometry;material:T.Material};
export function birdOverlap(surfaces:readonly Layer[]){
 const plumage=surfaces.find(s=>s.id==="bird-body"),lining=surfaces.find(s=>s.id==="bird-frame");
 if(!plumage||!lining||plumage.material===lining.material)return;
 const material=lining.material,previous=material.onBeforeRender;
 const {polygonOffset,polygonOffsetFactor,polygonOffsetUnits}=material;
 material.onBeforeRender=function(...args){
   previous.apply(this,args);
   const [,,camera,geometry,node]=args;
   const together=geometry===lining.geometry&&node.parent?.children.some(other=>
    other instanceof T.Mesh&&other.visible&&other.geometry===plumage.geometry&&
    other.material===plumage.material&&plumage.material.visible&&other.layers.test(camera.layers)&&
    other.matrixWorld.equals(node.matrixWorld));
   this.polygonOffset=together||polygonOffset;
   this.polygonOffsetFactor=together?1.05:polygonOffsetFactor;
   this.polygonOffsetUnits=together?6:polygonOffsetUnits;
 };
}
