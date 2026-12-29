import * as T from "three";
import type {Part} from "./catalog";

// Only the original, indexed teaching meshes use these coordinates.
// The role is uniform for the draw call. w in atlasWild distinguishes the
// component (e.g. an individual vane, its shaft or the skin behind it).
const neck=1,bib=2,wing=3,body=4,flank=5,fin=6;
const frogSkin=7,frogWall=8,frogLimb=9,frogWeb=10;
const cuticle=11,mount=12,leg=13,tegmen=14,fan=15,veins=16;
const roles=new Map<string,number>([
 ["bird-neck",neck],["bird-bib",bib],["bird-body",body],["bird-frame",body],
 ["bird-wing",wing],["bird-tail",wing],["bird-coverts",wing],["bird-alula",wing],
 ["bird-primaries",wing],["bird-secondaries",wing],
 ["fish-body",flank],["fish-wall",flank],["fish-operculum",flank],["fish-lateral",flank],
 ["fish-tail",fin],["fish-dorsal",fin],["fish-anal",fin],["fish-pectoral",fin],["fish-pelvic",fin],
 ["frog-skin",frogSkin],["frog-wall",frogWall],["frog-web",frogWeb],
 ["frog-forelimbs",frogLimb],["frog-hindlimbs",frogLimb],["frog-hands",frogLimb],["frog-feet",frogLimb],
 ["locust-capsule",cuticle],["locust-prothorax",cuticle],["locust-mesothorax",cuticle],
 ["locust-metathorax",cuticle],["locust-abdomen",cuticle],["locust-axis",mount],
 ["locust-frontbase",mount],["locust-rearbase",mount],
 ["locust-forelegs",leg],["locust-midlegs",leg],["locust-coxa",leg],["locust-trochanter",leg],
 ["locust-femur",leg],["locust-tibia",leg],["locust-spines",leg],["locust-tarsus",leg],
 ["locust-antennae",leg],["locust-folded",tegmen],["locust-forewing",tegmen],
 ["locust-hindwing",fan],["locust-veins",veins]
]);
export function wildProfile(p:Part):number{
 return p.source==="illustration"&&p.id.startsWith(p.species+"-")?roles.get(p.id)??0:0;
}

// The frog and locust fit in +/-256 native units. Signed normalized
// shorts keep the error below .004 native units and halve attribute memory.
function put(data:Int16Array,i:number,x:number,y:number,z:number,w:number){
 const k=4*i;
 data[k]=Math.round(32767*x);
 data[k+1]=Math.round(32767*y);
 data[k+2]=Math.round(32767*z);
 data[k+3]=Math.round(32767*w);
}

function compactFrame(geometry:T.BufferGeometry,data:Int16Array,role:number,start:number,end:number,sides:number){
 const pos=geometry.getAttribute("position"),count=end-start+1;
 if(role===frogWeb||role>=tegmen){
  // Only the existing sheets get membrane shading. Folded forewings
  // also contain individual 5-, 6- and 7-sided tubes for the real veins.
  const web=role===frogWeb,rows=web?16:role===fan?34:90,cols=web?12:role===fan?96:28;
  const sheet=(rows+1)*(cols+1);
  if(role!==veins&&sides===6&&count===2*sheet){
   for(let i=0;i<count;i++){
    const k=i%sheet;
    put(data,start+i,Math.floor(k/(cols+1))/rows,k%(cols+1)/cols,i<sheet?1:-1,1);
   }
  }else if(!web&&sides>=5&&sides<=7&&(count-2)%sides===0){
   for(let i=start;i<=end;i++)data[i*4+3]=-32767;
  }
  return;
 }
 if(role===frogSkin||role===frogWall){
  // The front of the trunk turns into a recessed lining. Recover the
  // original, unfolded ellipse in frog.mjs before classifying its lip.
  const trunk=role===frogSkin&&sides===168,wall=role===frogWall;
  const rows=1+(count-2)/sides;
  const lid=role===frogSkin&&sides===12;
  if(!Number.isInteger(rows)||!(trunk||lid||wall&&sides===96))return;
  const cosine=trunk?Float64Array.from({length:sides},(_,j)=>Math.cos(2*Math.PI*j/sides)):null;
  for(let i=start;i<=end;i++){
   const x=pos.getX(i),y=pos.getY(i),k=i-start-1;
   const v=wall?1:cosine?(i===start||i===end?0:cosine[k%sides]):-.7;
   let outer=1;
   if(trunk&&v>0){
    const r=Math.sqrt((1-v*v)/(.872*.872)+((y+6)/42.4)**2);
    outer=T.MathUtils.smoothstep(r,.95,1.02);
   }else if(wall){
    // Both faces of the removable wall have outward-facing normals.
    // Follow the original loft parameter to exclude the inner face.
    const t=(Math.floor(k/sides)+1)/rows;
    outer=1-T.MathUtils.smoothstep(t,.47,.51);
   }
   put(data,i,x/256,y/256,v,outer);
  }
  return;
 }
 if(role===cuticle||role===mount){
  // Undo the rotation of the dorsal view in locustGeometry.mjs. Its
  // simplified eye placeholders are not patches of waxy cuticle.
  if(role===mount&&sides===21&&count===296)return;
  for(let i=start;i<=end;i++){
   const x=pos.getX(i)/256,y=pos.getY(i)/256,z=pos.getZ(i)/256;
   const outer=sides!==6||i-start<count/2?1:0;
   if(role===mount)put(data,i,-y,z,-x,outer);
   else put(data,i,x,y,z,outer);
  }
  return;
 }
 // A bent leg is a sequence of rings, not a straight front-to-back
 // gradient. Measure arc length along the actual centreline. Two signed
 // radii close around the limb without a texture seam.
 const normal=geometry.getAttribute("normal");
 if(!normal||sides<5||(count-2)%sides!==0)return;
 const read=(v:T.Vector3,i:number)=>v.fromBufferAttribute(pos,i);
 const point=new T.Vector3(),centre=new T.Vector3(),prev=new T.Vector3();
 const across=new T.Vector3(),depth=new T.Vector3();
 let length=0;
 read(prev,start);
 put(data,start,0,0,role===leg?0:normal.getZ(start),1);
 for(let ring=start+1;ring<end;ring+=sides){
  centre.set(0,0,0);
  for(let j=0;j<sides;j++)centre.add(read(point,ring+j));
  centre.multiplyScalar(1/sides);
  length+=centre.distanceTo(prev);
  prev.copy(centre);
  read(across,ring).sub(centre).normalize();
  read(depth,ring+Math.round(sides/4)).sub(centre);
  depth.addScaledVector(across,-across.dot(depth)).normalize();
  for(let j=0;j<sides;j++){
   read(point,ring+j).sub(centre);
   const z=role===leg?point.dot(across)/256:normal.getZ(ring+j);
   put(data,ring+j,length/256,point.dot(depth)/256,z,1);
  }
 }
 length+=prev.distanceTo(read(point,end));
 put(data,end,length/256,0,role===leg?0:normal.getZ(end),1);
}

// fishGeometry.mjs emits closed solids into consecutive vertex ranges.
// A loft has a pole, ordered transverse rings and the opposite pole. Its
// first vertex is incident to exactly one triangle per sector. This also
// distinguishes shafts from vanes and scale caps from lateral line pores.
export function prepareWildSurface(geometry:T.BufferGeometry,role:number):void{
 if(!role||geometry.hasAttribute("atlasWild"))return;
 const pos=geometry.getAttribute("position");
 if(!pos)return;
 const compact=role>=frogSkin?new Int16Array(pos.count*4):null;
 const coords=new T.BufferAttribute(compact??new Float32Array(pos.count*4),4,!!compact);
 geometry.setAttribute("atlasWild",coords);
 const index=geometry.getIndex();
 if(!index)return;
 // Track the furthest neighbour of each smallest triangle index. A scan
 // then finds the disjoint ranges in linear time regardless of face order.
 const extent=new Uint32Array(pos.count),degree=new Uint16Array(pos.count);
 const tri=index.array;
 for(let i=0;i<tri.length;i+=3){
  const a=tri[i],b=tri[i+1],c=tri[i+2],first=Math.min(a,b,c);
  extent[first]=Math.max(extent[first],a,b,c);
  degree[first]++;
 }
 const read=(v:T.Vector3,i:number)=>v.fromBufferAttribute(pos,i);
 const point=new T.Vector3(),centre=new T.Vector3(),prev=new T.Vector3();
 const across=new T.Vector3(),depth=new T.Vector3();
 for(let start=0,end=0;start<pos.count;start=end+1){
  end=start;
  for(let i=start;i<=end;i++)end=Math.max(end,extent[i]);
  const sides=degree[start],count=end-start+1;
  if(compact){
   compactFrame(geometry,compact,role,start,end,sides);
   continue;
  }
  const seed=(start*.61803398875)%1;
  if(sides===6){
   // Each membrane uses two sheets. Five strips join each pair of
   // neighbouring rays and ten intervals trace a ray out to its tip.
   if(role===fin&&count%22===0&&(count/22-1)%5===0){
    for(let i=0;i<count;i++){
     const station=i%(count/2);
     coords.setXYZW(start+i,Math.floor(station/11)/5,station%11/10,i<count/2?1:-1,1);
    }
   }
   continue;
  }
  if(sides<5||(count-2)%sides!==0)continue;
  const rows=1+(count-2)/sides;
  if(role===flank){
   // The covers and scales have the same oval parameterization, but a
   // cover is smooth. The zeros on the cutaway lining are intentional.
   const scale=sides===8&&rows===5,cover=sides===40&&rows===28;
   if(!scale&&!cover)continue;
   const label=scale?1+seed:-1;
   coords.setXYZW(start,-1,0,0,label);
   coords.setXYZW(end,1,0,0,label);
   for(let i=1;i<rows;i++){
    const theta=Math.PI*i/rows,x=-Math.cos(theta),r=Math.sin(theta);
    for(let j=0;j<sides;j++){
     const angle=2*Math.PI*j/sides;
     coords.setXYZW(start+1+(i-1)*sides+j,x,r*Math.cos(angle),r*Math.sin(angle),label);
    }
   }
   continue;
  }
  if(role===fin||sides===7){
   // Separate tubes: primary fin rays, distal branches or feather shafts.
   const split=sides===5;
   if(!split&&sides!==7)continue;
   for(let i=start;i<=end;i++){
    const t=T.MathUtils.clamp(Math.floor((i-start-1)/sides)/(rows-2),0,1);
    coords.setXYZW(i,seed,split?.57+.43*t:t,0,split?-2:-1);
   }
   continue;
  }
  const shell=sides>14;
  if(sides%2||sides<8)continue;
  // Signed distance across the vane and arc length along it follow the
  // deformed feather, including the two mirrored wings and fanned tail.
  // For the large underlying shell retain both transverse dimensions so
  // down has no polar seam. No view or light direction enters this frame.
  let arc=seed*113;
  read(prev,start);
  coords.setXYZW(start,0,arc,0,shell?-2:1);
  for(let i=1;i<rows;i++){
   const ring=start+1+(i-1)*sides;
   read(centre,ring).lerp(read(point,ring+sides/2),.5);
   arc+=centre.distanceTo(prev);
   prev.copy(centre);
   const width=read(across,ring).sub(centre).length();
   if(shell){
    across.normalize();
    read(depth,ring+Math.round(sides/4)).sub(centre);
    depth.addScaledVector(across,-across.dot(depth)).normalize();
   }
   const t=.5-.5*Math.cos(Math.PI*i/rows);
   for(let j=0;j<sides;j++){
    if(shell){
     read(point,ring+j).sub(centre);
     coords.setXYZW(ring+j,point.dot(across),arc,point.dot(depth),-2);
    }else{
     const h=Math.cos(2*Math.PI*j/sides);
     coords.setXYZW(ring+j,width*h,arc,h,1+t);
    }
   }
  }
  coords.setXYZW(end,0,arc+prev.distanceTo(read(point,end)),0,shell?-2:2);
 }
}

// The noise volume is mip-filtered. Band-limit the few analytic details
// separately, in screen space, as their spacing changes across a curved vane.
export const wildGLSL=/* glsl */`
varying vec4 vWild;
float wildWave(float phase){
 return sin(phase)*(1.-smoothstep(.77,3.03,fwidth(phase)));
}
float wildLine(float d,float width){
 float px=max(.0001,fwidth(d));
 return min(1.,1.43*width/px)*(1.-smoothstep(.27*width,width+.66*px,abs(d)));
}
void wildDetail(float role,inout vec3 base,inout float gloss,inout float relief,
                vec3 n,vec3 p,vec4 wide,vec4 a,vec4 b,vec4 grain){
 vec3 h=normalize(uSun+vec3(0.,0.,1.));
 float light=sat(dot(h,n)),spark=grain.a-.5;
 if(role<4.5){
  float vane=step(.5,vWild.w),longVane=step(2.5,role)*(1.-step(3.5,role));
  float shaft=1.-step(.48,abs(vWild.w+1.));
  float x=vWild.x,y=vWild.y,t=sat(vWild.w-1.);
  float dist=sqrt(sq(x)+.024);
  // Equal phases run along barbs, from either side of the shaft towards
  // the tip. The secondary field breaks up even spacing without crawling.
  float sweep=.88+.50*longVane+.44*t+.16*(wide.b-.5);
  float flow=y-sweep*dist-.021*sq(x)+.18*sin(.42*y+.35*x)+.19*(a.r-.5);
  vec3 vaneUV=vec3(.0151*flow,.0026*x,.0011*y+.17);
  vec3 downUV=vec3(.016*vWild.x,.0025*vWild.y,.016*vWild.z)+.006*(a.rgb-.5);
  vec4 fibre=texture(uFields,mix(downUV,vaneUV,vane));
  // Let strands split into finer, uneven groups on close inspection.
  // A second mip chain fades these out before the wide groups disappear.
  vec3 strands=vec3(.048*flow+.016*(fibre.r-.5),.006*x,.0025*y+.62);
  vec4 barb=texture(uFields,mix(downUV*3.35+vec3(.27,.14,.69),strands,vane));
  float silk=wildWave(flow*24.9+9.*barb.r+3.5*fibre.b+1.2*grain.r);
  float streak=.76*(fibre.a-.5)+.52*(fibre.r-.5)+.93*(barb.a-.5)
               +.47*(barb.r-.5)+vane*.11*silk;
  float fringe=vane*smoothstep(.64,.995,abs(vWild.z));
  float spine=vane*wildLine(x,(.34+.19*longVane)*(1.-.65*t));
  float tip=vane*smoothstep(.78,1.,t);
  // Recover the tangent to a constant-flow curve on the actual triangle
  // in view space. Both sides of the vane catch the light as it rotates.
  vec3 dir=dFdx(atlasView)*dFdy(flow)-dFdy(atlasView)*dFdx(flow);
  float alignment=dot(dir,h)*inversesqrt(max(1.e-15,dot(dir,dir)));
  float sheen=exp2(-10.*sq(alignment))*sq(light)*vane;
  float lift=.46*streak+.11*(b.b-.5)-.17*fringe+.035*tip;
  if(role<2.5){
   // Short iridescent tracts. Keep AO and the underlying pigment at every
   // angle, changing the green/blue/violet reflection with light and view.
   float tilt=.57*(1.-light)+.43*(1.-sat(n.z))+.14*(fibre.b-.5)+.07*fringe;
   vec3 teal=mix(vec3(.21,1.42,.76),vec3(.14,1.01,1.40),smoothstep(.06,.27,tilt));
   vec3 violet=mix(vec3(1.42,.57,1.43),vec3(.78,.53,1.86),smoothstep(.01,.36,tilt));
   vec3 iridescent=role<1.5?mix(teal,violet,smoothstep(.23,.50,tilt)):violet;
   float luminance=dot(base,vec3(.213,.715,.072));
   base=mix(base,iridescent*luminance,.76)*(.74+.46*sq(sq(light))+.43*sheen);
   gloss=clamp(gloss-.103-.044*sheen+.075*streak,.32,.56);
   lift+=.085*spine+.075*tip;
  }else{
   lift+=.105*sheen+.24*spine+.28*shaft;
   gloss=clamp(gloss+.047-.064*shaft-.06*sheen+.06*streak,.34,.69);
  }
  base*=clamp(1.+lift,.42,1.74);
  relief=.51*relief+.00062*streak+.00072*spine-.00045*fringe;
 }else if(role<5.5){
  float scale=step(.5,vWild.w),cover=1.-step(-.5,vWild.w);
  vec2 q=vWild.xy;
  float seed=sat(vWild.w-1.);
  // The tail-facing crescent, fine circuli and radii are confined to each
  // pre-existing convex scale. No scales are painted on the lining, face,
  // lateral-line pores or opercula. q.x increases towards the tail.
  float radius=length((q+vec2(.096,0.))*vec2(.94,1.))+.018*(b.r-.5)+.024*(seed-.5);
  float rim=wildLine(radius-.968,.077);
  float lip=wildLine(radius-.841,.071);
  float ring=wildWave(radius*(78.+13.*seed)+2.*a.b);
  float ray=wildWave(atan(q.y,max(.08,q.x+.15))*19.+2.*b.r);
  float exposed=smoothstep(-.32,.52,q.x);
  float pattern=scale*(.14*(seed-.5)+.12*q.x+(.26*lip-.41*rim)*(.4+.6*exposed)
                      +.065*ring+.086*ray*exposed);
  float coverLine=wildLine(q.x-.87,.042)*cover;
  float dorsal=smoothstep(-.33,.66,p.y+.10*(wide.r-.5));
  vec3 pigment=mix(vec3(1.17,1.02,.87),vec3(.88,1.03,.75),dorsal);
  float silver=scale*sq(light)*(.47+.53*seed)*(.28+.72*exposed);
  float tint=scale*(.21*(a.b-.5)+.12*(seed-.5));
  pigment=mix(pigment,vec3(.97,1.13,1.27),silver)+vec3(tint,0.,-tint);
  base*=pigment*clamp(1.+pattern+.27*silver+.14*coverLine+.24*(b.b-.5)+.09*spark,.44,1.62);
  gloss=clamp(gloss+.054+.09*(a.r-.5)-.068*silver+.044*rim*scale,.23,.43);
  relief=.50*relief+scale*(.00061*lip-.00113*rim+.00012*ring+.00015*ray*exposed)+.00057*coverLine;
 }else if(role<6.5){
  // The membrane's x coordinate advances by one per real ray interval.
  // Both faces and both paired fins share the same root-to-margin flow.
  float web=step(.5,vWild.w),t=vWild.y;
  float along=vWild.x+.026*(b.b-.5)*t;
  float fold=wildWave(6.2831853*along+1.5707963);
  vec4 veil=texture(uFields,vec3(.135*along,.067*t,.12+.04*vWild.z));
  float thread=.74*(veil.a-.5)+.71*(veil.r-.5);
  float membrane=web*(.13*fold+.32*thread);
  float margin=smoothstep(.80,.99,t);
  base*=mix(vec3(.84,.66,.61),vec3(1.13,1.14,1.10),smoothstep(.04,.93,t));
  base*=1.+membrane+.16*margin+.17*(a.b-.5)+.09*(1.-web);
  gloss=clamp(gloss+.045*web+.041*thread-.032*margin,.29,.49);
  relief=.49*relief+web*(.00074*fold+.00063*thread);
 }else if(role<10.5){
  // Frog. The removable belly and the trunk share the same coordinates.
  // The back retains its existing markings, the underside is paler and
  // finer-grained. On the limbs pigment follows the bend of the limb.
  float web=step(9.5,role),limb=step(8.5,role)-web;
  vec2 q=vWild.xy*256.;
  vec3 uvw=vec3(q*mix(vec2(.032,.022),vec2(.049,.027),limb),atlasLocal.z*.032);
  uvw=mix(uvw,vec3(.83*vWild.x,.28*vWild.y,atlasLocal.x*.021),web);
  vec4 patches=texture(uFields,uvw+.089*(a.brg-.5)+.056*(wide.rgb-.5));
  float belly=smoothstep(-.24,.64,vWild.z+.41*(wide.b-.5)+.19*(a.b-.5));
  float throat=(1.-limb)*(1.-web)*smoothstep(29.,57.,atlasLocal.y)*belly;
  float value=.72*patches.b+.28*wide.b+.15*(a.r-.5)+.082*(b.r-.5);
  float feather=.046+.46*fwidth(value);
  float mark=smoothstep(.583-feather,.583+feather,value);
  float rim=1.-smoothstep(.005,.051+feather,abs(value-.512));
  // Broken, soft-edged stipples interrupt the large patches. Filter each
  // band before varying roughness so the highlights do not sparkle at a distance.
  float f=.73*b.b+.27*a.r+.12*(grain.r-.5);
  float stipple=smoothstep(.583,.68+.44*fwidth(f),f);
  float fleck=smoothstep(.63,.76,grain.b+.18*(b.r-.5));
  float band=mix(1.,.29+.18*limb,belly)*(1.-.65*web);
  vec3 tint=mix(vec3(.65,.94,.84),vec3(1.13,1.025,1.63),belly);
  tint*=mix(vec3(1.),vec3(.91,.977,.81),limb*belly);
  tint=mix(tint,vec3(1.11,1.08,1.38),web);
  tint*=vec3(1.+.08*throat,1.,1.+.14*throat);
  tint*=mix(vec3(1.),vec3(.49,.40,.50),mark*band);
  float grainLift=.21*(patches.r-.5)+.16*(b.r-.5)+.09*spark+.08*fleck;
  float lift=1.+grainLift+.15*rim*band-(.105+.19*band)*stipple;
  float outer=sat(vWild.w);
  base*=mix(vec3(1.),tint*lift,outer);
  float wet=.304+.056*belly-.047*web+.072*stipple+.19*(a.r-.5)-.083*fleck;
  gloss=mix(gloss,clamp(wet,.235,.47),outer);
  float bump=.00094*(b.b-.5)+.00049*stipple+.00027*fleck+.0002*spark;
  relief=mix(relief,.49*relief+bump*(1.-.68*web),outer);
 }else if(role<13.5){
  // Locust. Use one physical frame for plates in side and dorsal views.
  // The long limbs and antennae have their own curved longitudinal axis.
  float limb=step(12.5,role);
  vec3 q=vWild.xyz*256.;
  float dorsal=(1.-limb)*smoothstep(-13.,13.,q.y+.135*q.x-5.);
  float head=(1.-limb)*(1.-smoothstep(-125.,-72.,q.x));
  vec3 shellUV=q*mix(vec3(.026,.043,.040),vec3(.012,.071,.071),limb);
  vec4 wax=texture(uFields,shellUV+vec3(.24,.56,.33));
  float glaze=.73*wax.b+.27*wax.r+.27*(a.r-.5);
  float mottling=smoothstep(.48,.648+.32*fwidth(glaze),glaze);
  float fleck=.74*b.b+.26*a.b+.21*(grain.r-.5);
  float pits=smoothstep(.565,.68+.36*fwidth(fleck),fleck)*(.58+.57*wax.r);
  float ribs=.61*(wax.a-.5)+.46*(b.r-.5)+.44*(grain.r-.5);
  // A broken dark olive pigment and a much finer, less reflective grain
  // interrupt the coat. Keep the model's sculpted edges and sulci visible.
  vec3 tone=mix(vec3(1.065,.98,.98),vec3(.69,.96,1.15),dorsal);
  tone=mix(tone,vec3(.899,.95,.97),limb);
  tone*=mix(vec3(1.),vec3(.61,.49,.44),mottling*(1.-.26*limb));
  float lightness=1.+.55*ribs+.13*(a.r-.5)+.22*head*(wax.b-.5)-.367*pits;
  float outer=sat(vWild.w);
  base*=mix(vec3(1.),tone*lightness,outer);
  float coat=.382-.034*dorsal-.027*limb+.109*ribs+.114*pits-.071*mottling;
  gloss=mix(gloss,clamp(coat,.255,.505),outer);
  relief=mix(relief,.56*relief+.00081*ribs-.00091*pits,outer);
 }else{
  // Forewings use matching chord and span coordinates folded or spread.
  // On the hindwing the texture fans out towards the free edge. Only
  // actual raised vein tubes get the darker, smoother treatment.
  float film=step(14.5,role)*(1.-step(15.5,role));
  float vein=1.-step(-.5,vWild.w),sheet=step(.5,vWild.w);
  float span=vWild.x,chord=vWild.y;
  vec3 uvw=vec3(1.53*span,chord*mix(1.76,.25+7.37*span,film),.29+.22*chord);
  vec4 silk=texture(uFields,uvw+.032*(a.brg-.5));
  float threads=.68*(silk.a-.5)+.51*(silk.b-.5)+.43*(b.r-.5);
  float edge=smoothstep(.83,1.,span),glance=sq(1.-sat(n.z));
  // Cooler reflection on the thin fan at grazing angles. Preserve the
  // viewer's original opacity for both isolated and overlaid structures.
  float pearl=sat(1.64*glance+.48*sq(sq(light))+.27*(silk.b-.5));
  float haze=.38*threads+.24*(silk.r-.5)+.075*spark;
  vec3 filmTone=mix(vec3(.81,.93,1.77),vec3(.74,1.13,2.57),pearl);
  vec3 pigment=mix(vec3(.76,.89,1.16),filmTone,film);
  pigment*=1.+haze+.087*edge+glance*(.1+.26*film);
  base*=mix(vec3(1.),pigment,sheet);
  base*=1.+vein*(-.23+.31*(b.b-.5));
  float r=.397-.097*film+.101*threads-.033*edge;
  gloss=mix(gloss,r,sheet);
  gloss=mix(gloss,.307+.088*(b.b-.5),vein);
  relief=mix(relief,.32*relief+.00053*threads,sheet);
  relief*=1.-.51*vein;
 }
}
`;
