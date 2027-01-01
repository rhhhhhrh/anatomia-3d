import * as T from "three";
import {mottle} from "./eyeFinish";
import {digestSurface,digestProgram,digestGrain} from "./digestFilm";
import {localFill} from "./visceralBody";
import {solidFinish} from "./visceralFilm";
import type {Surface} from "./serialSection";

// Rendering characteristics of illustrated models only. These are not
// measurements, histology labels, additional anatomy or new pick targets.
type Profile={
 shell:number; coat:number; blur:number; thread:number; fibre:number;
 pigment:[number,number,number]; core:[number,number,number];
};
const styles=new Map<string,Profile>();
function assign(profile:Profile,list:string){
 for(const id of list.trim().split(/\s+/))styles.set(id,profile);
}
assign({shell:.381,coat:.181,blur:.29,thread:.69,fibre:.83,
 pigment:[.85,.74,.73],core:[.66,.38,.46]},`
 frog-esophagus frog-stomach frog-duodenum frog-intestine frog-rectum frog-cloaca
 bird-esophagus bird-crop bird-proventriculus bird-duodenum bird-intestine bird-rectum bird-cloaca
 fish-esophagus fish-intestine`);
assign({shell:.385,coat:.198,blur:.272,thread:.22,fibre:.29,
 pigment:[.83,.73,.86],core:[.86,.62,.72]},`
 frog-liver frog-kidneys frog-spleen bird-liver bird-kidneys fish-liver fish-kidney`);
assign({shell:.37,coat:.206,blur:.294,thread:.47,fibre:.91,
 pigment:[.82,.78,.86],core:[.76,.68,.76]},`
 frog-atrium-l frog-atrium-r frog-ventricle frog-outflow bird-heart bird-gizzard fish-heart`);
assign({shell:.414,coat:.108,blur:.365,thread:.14,fibre:.22,
 pigment:[.88,.84,.83],core:[.77,.68,.62]},`
 frog-fat frog-pancreas bird-pancreas`);
assign({shell:.334,coat:.218,blur:.245,thread:.17,fibre:.31,
 pigment:[.76,.80,.79],core:[.68,.76,.67]},`
 frog-bladder frog-ureters frog-gallbladder fish-bladder fish-duct fish-gallbladder`);
assign({shell:.46,coat:.105,blur:.346,thread:.20,fibre:.19,
 pigment:[.85,.75,.76],core:[.71,.67,.64]},`
 frog-lung-r frog-lung-l bird-lungs`);
assign({shell:.413,coat:.114,blur:.34,thread:.08,fibre:.62,
 pigment:[.85,.82,.81],core:[.82,.72,.75]},`
 bird-trachea bird-syrinx bird-bronchi locust-foregut locust-crop locust-proventriculus
 locust-midgut locust-hindgut locust-rectum locust-caeca worm-buccal worm-pharynx
 worm-esophagus worm-crop worm-gizzard worm-intestine worm-gut-wall`);

// These coats belong only to the standalone bench. They must not be
// painted onto atlas or assembly structures by a broad tissue match.
const single=new Map<string,Profile>([
 ["kidney-l",{shell:.36,coat:.238,blur:.271,thread:.46,fibre:.33,
   pigment:[.813,.81,.837],core:[1,1,1]}],
 ["lung-r-upper",{shell:.44,coat:.128,blur:.344,thread:.45,fibre:.29,
   pigment:[.866,.843,.885],core:[1,1,1]}]
]);

const {lerp,smoothstep}=T.MathUtils;
// Only the listed solids have this finish. Other atlas and animal
// structures can have the same broad tissue type or the same base colour.
function solidKind(id:string){
 switch(id){
  case "kidney-l":case "frog-kidneys":case "bird-kidneys":case "fish-kidney":return "kidney";
  case "frog-liver":case "bird-liver":case "fish-liver":return "liver";
 }
}
const value=(x:number)=>Math.max(.0005,Math.min(1,x));
const V=T.Vector3;
type Coords={center:T.Vector3;size:T.Vector3;frequency:number;reach:number};
function frame(g:T.BufferGeometry):Coords{
 const box=new T.Box3().setFromBufferAttribute(g.getAttribute("position") as T.BufferAttribute);
 const size=box.getSize(new V()),center=box.getCenter(new V());
 const longest=Math.max(size.x,size.y,size.z,1e-5),shortest=Math.min(size.x,size.y,size.z);
 const span=Math.max(longest*.12,Math.min(longest,shortest*2.45));
 return {center,size,frequency:7/span,reach:Math.max(1e-6,Math.min(.074*longest,.185*shortest))};
}

// Broad veils belong to the vertex colour, shared by GPU and CPU. Both
// skins and caps evaluate the same 3D point without a UV seam or a camera
// projection. The source AO and the alpha channel remain independent.
function veil(q:T.Vector3,coords:Coords){
 const {x,y,z}=q.sub(coords.center).multiplyScalar(coords.frequency);
 const a=mottle(x+2.35,y-.32,z+1.46);
 const b=mottle(2.61*y+.25*a,2.59*z+3.9,2.73*x-.76);
 return a*.76+b*.44;
}

// A standalone specimen is re-tessellated for the first split. Use the
// intact outline as its pigment frame on both pieces, even when they share
// a material. Never repaint an existing vertex colour or mutate the atlas.
const dyed=new WeakSet<T.BufferAttribute|T.InterleavedBufferAttribute>();
export function visceralSurface(id:string,g:T.BufferGeometry,m:T.MeshStandardMaterial,reference?:T.BufferGeometry):void{
 const role=styles.get(id)??(reference?single.get(id):undefined),p=g.getAttribute("position"),source=g.getAttribute("color");
 if(!role||!p||!p.count||!source||source.count!==p.count||source.itemSize<3||dyed.has(source))return;
 const intact=reference??g,coords=frame(intact),q=new V();
 const solid=solidKind(id),fill=solid&&localFill(intact);
 const c=source.clone();
 for(let i=0;i<p.count;i++){
  q.fromBufferAttribute(p,i);
  const volume=fill?.(q.x,q.y,q.z);
  const a=veil(q,coords);
  if(volume!==undefined){
   // Low-frequency colour seen through the surface. Preserve the thin,
   // reddish return around convex margins and a cooler tone in recesses.
   // q is now in the intact model's normalized pigment frame.
   const pool=mottle(q.y*.403+.77,q.z*.416-1.32,q.x*.38+2.54);
   const pale=1-smoothstep(volume,.14,.435);
   const hollow=smoothstep(volume,.37,.71);
   const flush=smoothstep(a-.51*pool,-.12,.58);
   const shade=.879+.178*a+.151*pool-.171*hollow+.126*pale;
   c.setXYZ(i,value(source.getX(i)*(shade+.073*flush)),
    value(source.getY(i)*(shade-.108*flush+.052*pale)),
    value(source.getZ(i)*(shade-.061*flush+.043*hollow)));
   continue;
  }
  const warmth=smoothstep(a,.01,.53);
  const tint=.935+.133*a;
  c.setXYZ(i,value(source.getX(i)*(tint+.036*warmth)),
   value(source.getY(i)*(tint-.137*warmth)),value(source.getZ(i)*(tint-.084*warmth)));
 }
 if(!reference)digestSurface(id,g,c,m);
 g.setAttribute("color",c);dyed.add(c);
 if(m.userData.visceral===id)return;
 m.color.multiply(new T.Color(...role.pigment));
 m.roughness=solid==="liver"?.414:solid==="kidney"?.391:role.shell;
 m.vertexColors=true;
 m.userData.visceral=id;
}

// Distance to the intact membrane, not to an artificial section perimeter.
// A central, entirely internal sample should have no new membrane at all.
// Cache triangle references only while the immutable source is still live.
type Block={box:T.Box3;first:number;end:number;lower?:Block;upper?:Block};
function sourceField(g:T.BufferGeometry){
 const coords=frame(g),{reach}=coords,p=g.getAttribute("position"),index=g.getIndex();
 const pts=Array.from({length:p.count},(_,i)=>new V().fromBufferAttribute(p,i));
 const at=(i:number)=>pts[index?index.getX(i):i],n=index?index.count:p.count;
 const tris:T.Triangle[]=[];
 for(let i=0;i+2<n;i+=3)tris.push(new T.Triangle(at(i),at(i+1),at(i+2)));
 const size=new V(),h=new V(),threshold=reach*reach*1e-10;
 // Partition references by the longest dimension without sorting the mesh.
 // Split the nearer box first so the second can usually be skipped entirely.
 function build(first:number,end:number):Block{
  const box=new T.Box3(),block:Block={box,first,end};
  for(let i=first;i<end;i++){
   const t=tris[i];
   box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c);
  }
  if(end-first<=8)return block;
  box.getSize(size);
  const k=size.x>size.y&&size.x>size.z?"x":size.y>size.z?"y":"z";
  const mid=1.5*(box.min[k]+box.max[k]);
  let j=first;
  for(let i=first;i<end;i++){
   const t=tris[i];
   if(t.a[k]+t.b[k]+t.c[k]<mid){tris[i]=tris[j];tris[j++]=t}
  }
  if(j===first||j===end)j=(first+end)>>>1;
  block.lower=build(first,j);
  block.upper=build(j,end);
  return block;
 }
 const root=build(0,tris.length);
 function gap({min,max}:T.Box3,p:T.Vector3){
  const dx=Math.max(0,min.x-p.x,p.x-max.x),dy=Math.max(0,min.y-p.y,p.y-max.y),dz=Math.max(0,min.z-p.z,p.z-max.z);
  return dx*dx+dy*dy+dz*dz;
 }
 function closest(b:Block,q:T.Vector3,best:number):number{
  const {lower,upper}=b;
  if(lower&&upper){
   const a=gap(lower.box,q),c=gap(upper.box,q);
   if(Math.min(a,c)<best)best=closest(a<c?lower:upper,q,best);
   if(Math.max(a,c)<best)best=closest(a<c?upper:lower,q,best);
   return best;
  }
  for(let i=b.first;i<b.end;i++){
   const d=tris[i].closestPointToPoint(q,h).distanceToSquared(q);
   if(d<best)best=d;
   if(best<threshold)return 0;
  }
  return best;
 }
 function depth(q:T.Vector3){return Math.sqrt(closest(root,q,reach*reach))/reach}
 return {depth,coords};
}
const fields=new WeakMap<T.BufferGeometry,ReturnType<typeof sourceField>>();

// Apply once to the native, already triangulated cap. The opposite side,
// subsequent cuts and windows inherit the same interpolated attributes.
// No movement of the existing rim or new geometric subdivisions.
export function visceralCap(source:Surface,cap:T.BufferGeometry):void{
 const role=source.id&&styles.get(source.id),p=cap.getAttribute("position"),c=cap.getAttribute("color");
 const base=(source.material as T.MeshStandardMaterial).color;
 if(!role||source.face||!base||!p||!c||p.count!==c.count||c.itemSize!==3)return;
 let data=fields.get(source.geometry);
 if(!data){data=sourceField(source.geometry);fields.set(source.geometry,data)}
 const solid=solidKind(source.id!),fill=solid&&localFill(source.geometry);
 const q=new V(),depth=new Float32Array(p.count);
 for(let i=0;i<p.count;i++){
  q.fromBufferAttribute(p,i);
  const d=depth[i]=data.depth(q);
  const volume=fill?.(q.x,q.y,q.z);
  const a=veil(q,data.coords);
  if(volume!==undefined){
   // The soft edge is tied only to distance from the true shell. Local
   // fill varies its return across lobes without outlining a cut window.
   const t=smoothstep(d+.062*a,.04,.88);
   const rim=1-smoothstep(Math.abs(d-.15-.035*a),.028,.283);
   const pool=mottle(q.y*.403+.77,q.z*.416-1.32,q.x*.38+2.54);
   const light=.976+.247*a+.126*pool+.163*rim-.131*smoothstep(volume,.38,.93);
   c.setXYZ(i,value(base.r*lerp(1,role.core[0],t)*light),
    value(base.g*lerp(1.02,role.core[1],t)*(light-.115*a+.125*rim)),
    value(base.b*lerp(1,role.core[2],t)*(light-.06*a+.083*rim)));
   continue;
  }
  const t=smoothstep(d+.057*a,.08,.93);
  const soft=1-smoothstep(Math.abs(d-.235-.04*a),0,.255);
  const light=.94+.23*a+.11*soft;
  c.setXYZ(i,value(base.r*lerp(.99,role.core[0],t)*light),
   value(base.g*lerp(.95,role.core[1],t)*(light-.075*a)),
   value(base.b*lerp(.96,role.core[2],t)*(light-.041*a)));
 }
 c.needsUpdate=true;
 cap.setAttribute("visceralDepth",new T.BufferAttribute(depth,1));
}

// Optical texture only: a sparse fine blush, not segmented or labelled
// vessels. The thread widths fade below one pixel. The same model field
// drives the two sides and every cutting angle. No new samplers.
const detail=/* glsl */`
 {
  float deep=visceralDepthValue;
  float lining=visceralResponse.z;
  float fascia=visceralResponse.y;
  vec3 nativeAt=(labCoord-benchOrigin)/benchScale.x;
  vec3 flow=nativeAt+.022*(body.brr-.5)+.009*(fine.rbb-.5);
  vec3 narrow=flow-benchAxis*dot(flow,benchAxis)*(.25+.56*fascia);
  vec3 warp=(narrow*visceralResponse.w)*10.6+vec3(.31,.74,.09);
  vec4 fibre=texture(benchData,warp);
  vec4 tint=texture(benchData,flow*visceralResponse.w*3.32+vec3(.21,.53,.61));
  vec3 uvw=flow*visceralResponse.w*15.2+.049*(fibre.brg-.5);
  vec4 speckle=texture(benchData,uvw);
  float a=tint.r-.50+.155*(fine.b-.5)+.011*(speckle.b-.5);
  float b=fibre.b-.50+.124*(body.b-.5);
  float px=max(.0001,fwidth(a));
  float py=max(.0001,fwidth(b));
  float rim=1.-smoothstep(.05,.81,deep);
  float alive=smoothstep(.45,.65,tint.b+.16*(body.r-.5));
  float stem=(1.-smoothstep(.0013,.0085+.62*px,abs(a)))*min(1.,.015/px);
  float wisp=(1.-smoothstep(.0015,.011+.61*py,abs(b)))*min(1.,.021/py);
  float taper=.52+.48*smoothstep(.36,.61,fibre.r);
  float hint=alive*(stem*taper+.56*wisp*(1.-smoothstep(.054,.215,abs(a))));
  float blush=visceralResponse.x*hint*(.37+.63*rim);
  float vein=smoothstep(.57,.71,tint.b+.12*(fine.r-.5));
  float pearl=1.-smoothstep(.02,.18+fwidth(deep),abs(deep-.20));
  float fleck=.44*(fibre.r-.5)+.18*(fibre.b-.5)+.28*(speckle.r-.5)+.112*(speckle.a-.5);
  float fleckGain=.63+.31*lining+.17*fascia;
  // The underlying digital solid stays filled. Darken the deeper field
  // gently and leave a softer, lighter return at its true outer surface.
  float lift=1.+fleck*fleckGain+.083*lining*pearl-.075*deep+.146*(tint.r-.5);
  vec3 tone=vec3(1.012,.974,.954)+vec3(.041,-.092,-.053)*vein;
  tone*=vec3(1.-.175*blush,1.-.53*blush,1.-.382*blush);
  diffuseColor.rgb*=clamp(tone*lift,vec3(.42),vec3(1.45));
  vec4 slopeField=texture(benchSlope,warp);
  vec3 slope=normalMatrix*(slopeField.rgb-.5)/max(.0001,length(normalMatrix[0]));
  vec3 perturb=slope-dot(slope,normal)*normal;
  normal=normalize(normal-.31*tangentGrain+perturb*(.43+.25*lining+.15*fascia));
  roughnessFactor=clamp(roughnessFactor+.10*fleck+.12*(tint.b-.5)
    +.055*deep-.045*rim+.053*slopeField.a,.245,.63);
 }
`;

// Vary both the width and the elevation of the thin reflective film.
// This shading lives in native model coordinates, never in camera pixels.
const film=(tube:boolean)=>/* glsl */`
 #include <lights_physical_fragment>
 #ifdef USE_CLEARCOAT
 {
  vec3 u=(labCoord-benchOrigin)/benchScale.x;
  vec3 wash=u+.056*(body.brr-.5)+.015*(fine.rgb-.5);
  vec4 tint=texture(benchData,wash*2.06+vec3(.73,.62,.19));
  ${tube?digestGrain:"vec4 grains=texture(benchData,wash*11.8+.085*tint.brr);"}
  vec4 bump=texture(benchSlope,wash*3.65+.119*body.rgb);
  vec3 slope=normalMatrix*(bump.xyz-.5)/max(.0001,length(normalMatrix[0]));
  float damp=smoothstep(.276,.721,.72*tint.b+.28*body.r+.26*(grains.r-.5));
  float fineScale=1.-smoothstep(.0008,.008,length(fwidth(wash)));
  float veil=(.32+.68*fineScale)*(1.-smoothstep(.018,.125+fwidth(grains.g),grains.g));
  float shade=(tint.r-.5)*.32+(grains.b-.5)*.35-.115*veil;
  vec3 colour=mix(vec3(.954,1.,.982),vec3(.84,.916,.936),damp);
  material.diffuseColor*=clamp(colour*(1.+shade),vec3(.54),vec3(1.32));
  vec3 shape=clearcoatNormal;
  slope-=dot(shape,slope)*shape;
  clearcoatNormal=normalize(mix(shape,normal,.236+.077*damp)+.29*slope);
  material.clearcoat=clamp(.12+material.clearcoat*(.56+1.02*damp+.35*shade),.10,.55);
  material.clearcoatRoughness=clamp(material.clearcoatRoughness+.063-.19*damp+.111*veil+.091*bump.w,.14,.46);
 }
 #endif
`;

// Called once after BenchFinish has attached the native coordinate and
// noise stages. Detailed atlas sections with their own maps take precedence.
export function visceralShader(id:string,cut:boolean,skin:T.MeshPhysicalMaterial):void{
 const role=styles.get(id)??(!cut&&skin.userData.visceral===id?single.get(id):undefined);
 if(skin.userData.visceralShader||(!cut&&skin.userData.visceral!==id))return;
 const solid=solidKind(id);
 if(solid&&(role||skin.userData.cutSurface))return solidFinish(solid,cut,skin);
 if(!role||skin.userData.cutSurface)return;
 skin.userData.visceralShader=true;
 skin.clearcoat=cut?role.coat*.57:role.coat;
 skin.clearcoatRoughness=cut?.39:role.blur;
 skin.specularIntensity=cut?.43:.51;
 const previous=skin.onBeforeCompile,key=skin.customProgramCacheKey();
 const response=new T.Vector4(role.thread,role.fibre,cut?1:0,1+.48*role.fibre);
 const tube=!cut&&skin.userData.digestFilm===id;
 skin.customProgramCacheKey=()=>key+(cut?":viscera-cut-v1":":viscera-coat-v2")+(tube?":digest-v1":"");
 skin.onBeforeCompile=function(s,renderer){
  previous.call(this,s,renderer);
  s.uniforms.visceralResponse={value:response};
  const start="#include <begin_vertex>",end="#include <clearcoat_normal_fragment_begin>";
  if(cut){
   s.vertexShader="attribute float visceralDepth; varying float visceralDepthValue;\n"+
    s.vertexShader.replace(start,start+"\nvisceralDepthValue=visceralDepth;\n");
  }
  const header=cut?"varying float visceralDepthValue;":"const float visceralDepthValue=0.;";
  s.fragmentShader=header+"\nuniform vec4 visceralResponse;\n"+
   s.fragmentShader.replace(end,detail+"\n"+end);
  if(!cut)s.fragmentShader=s.fragmentShader.replace("#include <lights_physical_fragment>",film(tube));
  if(tube)digestProgram(s);
 };
}
