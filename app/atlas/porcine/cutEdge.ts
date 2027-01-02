import {lineFor} from "./bilateralCatalog";
import * as T from "three";
import {hydrateRim} from "./rimFilm";
import {seatRim,type RimPoint as LinePoint} from "./rimSeat";
import {mottle} from "./eyeFinish";
import type {Surface} from "./serialSection";
import type {WindowCell} from "./volumeWindow";
import type {CurvedPath,CurveSegment} from "./curvedPath";
import {softSurface} from "./TissueFlex";

const V=T.Vector3;
const {clamp,smoothstep}=T.MathUtils;
type Basis={
 cell:WindowCell;up:T.Vector3;across:T.Vector3;along:T.Vector3;center:T.Vector3;
 sides:T.Plane[];half:number;reach:number;depth:number;eps:number;curve?:CurvedPath;
};
type MeshData={position:number[];index:number[];color:number[];rim:number[];
 shoulder:{index:number;n:T.Vector3;weight:number}[]};

// Recover an incision frame from the immutable supporting half-spaces.
// In contrast with a parallel-sided sampling window, the central planes
// have a common positive inward tilt. Their opposite pairs meet on the
// same centre line. Do not assume the order or number of shoulder planes.
export type IncisionFrame=Basis;
export function incisionFrame(cell:WindowCell):Basis|undefined{
 if(cell.length<5||cell.length>16||cell.some(p=>!Number.isFinite(p.constant)||
   !(Math.abs(p.normal.lengthSq()-1)<1e-5)))return;
 for(const base of cell){
  const up=base.normal;
  const sides=cell.filter(p=>p!==base);
  const inclined=sides.filter(p=>p.normal.dot(up)>1e-6);
  if(inclined.length<4||sides.some(p=>p.normal.dot(up)<-1e-6))continue;
  const flat=(p:T.Plane)=>p.normal.clone().addScaledVector(up,-p.normal.dot(up));
  const ref=flat(inclined[0]).normalize(),across=new V();
  for(const p of inclined){
   const t=flat(p).normalize();
   across.addScaledVector(t,t.dot(ref)<0?-1:1);
  }
  if(across.length()<inclined.length*.8)continue;
  across.normalize();
  // Stable direction under reversed paths and arbitrary plane order.
  const axis=[across.x,across.y,across.z].reduce((a,b)=>Math.abs(a)>=Math.abs(b)?a:b);
  if(axis<0)across.negate();
  const along=new V().crossVectors(up,across).normalize();
  // Choose two well-separated projected axes for a stable 2x2 solve.
  const rows=sides.map(p=>({u:p.normal.dot(across),v:p.normal.dot(along),w:p.normal.dot(up),c:p.constant}));
  let x=0,y=0,best=0,paired=0;
  for(const a of rows){
   const b=rows.find(b=>Math.abs(a.u+b.u)+Math.abs(a.v+b.v)+Math.abs(a.w-b.w)<1e-5);
   if(!b)continue;
   paired++;
   for(const d of rows){
    const det=a.u*d.v-d.u*a.v;
    if(Math.abs(det)<=Math.abs(best))continue;
    const e=rows.find(e=>Math.abs(d.u+e.u)+Math.abs(d.v+e.v)+Math.abs(d.w-e.w)<1e-5);
    if(!e)continue;
    best=det;
    x=((b.c-a.c)*d.v-(e.c-d.c)*a.v)*.5/det;
    y=((e.c-d.c)*a.u-(b.c-a.c)*d.u)*.5/det;
   }
  }
  if(Math.abs(best)<.002||paired!==rows.length)continue;
  const center=up.clone().multiplyScalar(-base.constant).addScaledVector(across,x).addScaledVector(along,y);
  const floorHalf=Math.min(...inclined.map(p=>p.distanceToPoint(center)/Math.abs(p.normal.dot(across))));
  // The existing incision narrows by 71% towards its finite floor.
  const half=floorHalf/.29;
  const k=inclined[0].normal.dot(up)/Math.abs(inclined[0].normal.dot(across));
  if(!(half>0&&k>0&&Number.isFinite(half/k))||
    inclined.some(p=>Math.abs(p.normal.dot(up)-k*Math.abs(p.normal.dot(across)))>1e-5))continue;
  const top=center.clone().addScaledVector(up,.71*half/k);
  let reach=Infinity;
  for(const p of sides){
   const v=Math.abs(p.normal.dot(along));
   if(v>1e-6)reach=Math.min(reach,p.distanceToPoint(top)/v);
  }
  const eps=Math.max(.00009*half,.0000004*Math.max(center.length(),reach));
  if(!(reach>3.95*half&&reach<half*500&&eps<half*.009))continue;
  return {cell,up,across,along,center,sides,half,reach,eps,depth:top.distanceTo(center)};
 }
}

// A curve's orientation at its midpoint is a reference only. Rim rows,
// face tests and traction use the local transverse axis at each station.
export function curvedFrame(curve:CurvedPath):IncisionFrame{
 const reach=curve.length/2;
 const s=curve.segments.find(a=>a.start+a.length>=reach)!;
 const center=s.a.clone().lerp(s.b,(reach-s.start)/s.length).addScaledVector(curve.normal,-curve.depth);
 const eps=Math.max(.00009*curve.half,.0000004*Math.max(center.length(),reach));
 return {curve,center,along:s.along,across:s.side,up:curve.normal,depth:curve.depth,
  half:curve.half,reach,eps,sides:s.cell.slice(2,6),cell:s.cell};
}

function openFaces(s:Surface,surfaces:readonly Surface[],b:Basis){
 const visible=surfaces.filter(q=>q.face&&q.id===s.id&&q.wallInward);
 return b.sides.map(f=>visible.some(q=>{
  if(q.wallInward!.dot(f.normal)>-.99999)return false;
  const a=q.geometry.attributes.position;
  if(!a?.count)return false;
  const p=new V();
  for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/12))){
   p.fromBufferAttribute(a,i);
   if(Math.abs(f.distanceToPoint(p))<b.half*.18+b.eps&&b.cell.every(v=>v.distanceToPoint(p)>-b.half*.2))return true;
  }
  return false;
 }));
}

// Read actual on-plane edges of the retained primary shell, not the
// analytic polygon. A partially clipped strip can extend past a corner,
// so clip the edge against all the other sides before sampling its span.
function trace(s:Surface,b:Basis,visible:boolean[],steps:number,skin?:Uint8Array,
 segment?:CurveSegment,rows?:(LinePoint|undefined)[][]){
 const {up,across,along,center,sides,cell,eps,reach}=b;
 const g=s.geometry,{position:p,normal:n,color:c}=g.attributes;
 const chains=rows??Array.from({length:2},()=>new Array<LinePoint|undefined>(steps+1));
 if(!p||!n||!visible.some(Boolean))return chains;
 const stride=2*reach/steps;
 const mask=new Uint16Array(p.count),index=g.index;
 const a=new V(),z=new V(),temp=new V(),target=new V();
 for(let i=0;i<p.count;i++){
  if(skin&&!skin[i])continue;
  a.fromBufferAttribute(p,i);
  if(segment){
   temp.copy(a).sub(segment.a);
   if(Math.abs(temp.dot(across))>b.half+eps||temp.dot(segment.vertical)<-b.depth-eps)continue;
  }else{
   temp.copy(a).sub(center);
   if(Math.abs(temp.dot(along))>reach*1.9||Math.abs(temp.dot(across))>reach*1.24||temp.dot(up)<-eps)continue;
  }
  if(z.fromBufferAttribute(n,i).dot(up)<.13)continue;
  for(let j=0;j<sides.length;j++){
   if(visible[j]&&Math.abs(sides[j].distanceToPoint(a))<=eps)mask[i]|=1<<j;
  }
 }
 const pigment=(s.material as T.MeshStandardMaterial).color??new T.Color(0xffffff);
 function tint(i:number){
  return c?new T.Color(c.getX(i),c.getY(i),c.getZ(i)).multiply(pigment):pigment.clone();
 }
 function edge(i:number,j:number,common:number){
  a.fromBufferAttribute(p,i);z.fromBufferAttribute(p,j);
  let lo=0,hi=1;
  for(const f of cell){
   const u=f.distanceToPoint(a),v=f.distanceToPoint(z);
   if(Math.min(u,v)>=-eps)continue;
   if(Math.max(u,v)<-eps)return;
   if(u<0)lo=Math.max(lo,u/(u-v));else hi=Math.min(hi,u/(u-v));
  }
  if(hi<=lo)return;
  // On a mitre a row is the locus where entry/(entry+exit) is
  // constant. Intersect it with the retained edge in native space.
  const u=segment?cell[0].distanceToPoint(a)/segment.entryCos:temp.copy(a).sub(center).dot(along)+reach;
  const v=segment?cell[0].distanceToPoint(z)/segment.entryCos:temp.copy(z).sub(center).dot(along)+reach;
  const du=segment?u+cell[1].distanceToPoint(a)/segment.exitCos:1;
  const dv=segment?v+cell[1].distanceToPoint(z)/segment.exitCos:1;
  const station=(f:number)=>{
   const q=u+f*(v-u);
   return (segment?segment.start+q*segment.length/Math.max(eps,du+f*(dv-du)):q)/stride;
  };
  const start=station(lo),end=station(hi);
  if(Math.abs(end-start)<1e-7)return;
  const left=Math.max(0,Math.ceil(Math.min(start,end)-.001));
  const right=Math.min(steps,Math.floor(Math.max(start,end)+.001));
  if(left>right)return;
  const na=new V().fromBufferAttribute(n,i),nb=new V().fromBufferAttribute(n,j),ca=tint(i),cb=tint(j);
  for(let h=left;h<=right;h++){
   const k=segment?clamp((h*stride-segment.start)/segment.length,0,1):h*stride;
   const ratio=v-u-k*(dv-du);
   if(Math.abs(ratio)<eps*1e-4)continue;
   const t=clamp((k*du-u)/ratio,lo,hi);
   target.lerpVectors(a,z,t);
   temp.copy(target).sub(segment?segment.a:center);
   const cross=temp.dot(across),height=segment?temp.dot(segment.vertical)+b.depth:temp.dot(up);
   if(height<=eps*4||Math.abs(cross)<eps*3)continue;
   const chain=chains[cross>0?1:0];
   if(chain[h]&&chain[h]!.height>=height)continue;
   const face=sides[31-Math.clz32(common)];
   if(face.normal.dot(across)*cross>=0)continue;
   chain[h]={p:target.clone(),n:na.clone().lerp(nb,t).normalize(),
    color:ca.clone().lerp(cb,t),cross,height,span:0,
    across:segment?new V().crossVectors(up,cell[0].normal.clone().multiplyScalar(1-k)
     .addScaledVector(cell[1].normal,-k)).normalize():undefined};
  }
 }
 const end=Math.min(g.drawRange.start+g.drawRange.count,index?.count??p.count);
 for(let k=g.drawRange.start;k+2<end;k+=3){
  const i=index?index.getX(k):k,j=index?index.getX(k+1):k+1,l=index?index.getX(k+2):k+2;
  if(mask[i]&mask[j])edge(i,j,mask[i]&mask[j]);
  if(mask[j]&mask[l])edge(j,l,mask[j]&mask[l]);
  if(mask[l]&mask[i])edge(l,i,mask[l]&mask[i]);
 }
 return chains;
}

// The profile curls back beneath the existing corner. The hidden return
// and terminal fans give every short, detached span a closed volume.
// x is towards intact tissue, y points out through the native surface.
// The third coordinate mixes the visible surface into a moist return.
const profile=[
 [.357,-.081,.015],[.311,-.012,.025],[.265,.008,.043],[.191,.021,.093],
 [.122,.071,.219],[.059,.109,.405],[-.006,.127,.611],[-.094,.089,.797],
 [-.129,.012,.937],[-.119,-.061,.982],[-.026,-.169,1],[.119,-.162,.69]
];
// The illustrated abdominal panel has pale skin and a warm return.
// Curl the same number of rows around its actual clipped boundary.
// The root stays below the source shell and both ends still taper to it.
const panelProfile=[
 [.374,-.102,.016],[.321,-.012,.028],[.259,.012,.055],[.203,.049,.145],
 [.139,.1,.312],[.059,.139,.475],[-.012,.137,.694],[-.076,.094,.874],
 [-.112,.025,.967],[-.099,-.061,1],[-.034,-.142,1],[.127,-.169,.85]
];
// On the mounted flank the plate itself remains rigid. Only the thin
// connective bed below the scales draws back, exposing a darker band,
// a pale strand and then the pink muscle of the existing section.
const flankProfile=[
 [.316,-.094,.013],[.28,-.016,.034],[.19,.003,.065],[.115,.035,.141],
 [.052,.079,.263],[.009,.107,.346],[-.042,.132,.418],[-.081,.159,.51],
 [-.144,.153,.56],[-.181,.119,.651],[-.217,.073,.726],[-.229,.006,.785],
 [-.192,-.076,.862],[-.185,-.112,.919],[-.124,-.207,.969],[-.053,-.241,1],[.077,-.181,.98]
];
const fascia=new T.Color(0xdfcebd);
const colors:Record<string,number>={
 "fish-wall":0x956f76,"fish-body":0x956f76,
 "frog-wall":0x955640,
 heart:0x8a3729,muscle:0x9b4438,skin:0x9c5240,organ:0xa85845,sclera:0xc29479,lung:0xaf5c50
};
function roll(data:MeshData,b:Basis,chain:(LinePoint|undefined)[],side:number,
 first:number,last:number,returnTint:T.Color,id:string|undefined,tissue:string){
 const panel=id==="frog-wall",flank=!!lineFor(id),muscle=tissue==="heart"||tissue==="muscle";
 const {up,half,reach}=b;
 const stride=2*reach/(chain.length-1);
 const radius=Math.max(2,Math.round(half*1.38/stride));
 const shape=panel?panelProfile:flank?flankProfile:profile;
 const {position,index,color}=data,N=shape.length,offset=position.length/3;
 // The straight frame derives its tangent as up × across. A directed
 // curve instead uses across = up × tangent, reversing the handedness.
 const forward=b.curve?side<0:side>0;
 const emit=(i:number,j:number,k:number)=>forward?index.push(i,j,k):index.push(i,k,j);
 const pos=new V(),tint=new T.Color(),ground=new T.Color();
 let previousTilt=0;
 for(let i=first;i<=last;i++){
  const node=chain[i]!,{p,n,cross,span,seat}=node;
  const across=node.across??b.across;
  // Taper inside the current valid run and before any later clip. The
  // measured line plus two contact shoulders always remains the anchor.
  const end=Math.min(i-first,last-i);
  const width=Math.min(span,half*(.086+.914*smoothstep(end*stride,0,half*1.58)));
  const open=smoothstep(width/half,.065,.715);
  let sum=0,total=0;
  for(let k=Math.max(i-radius,first);k<=Math.min(i+radius,last);k++){
   const w=radius+1-Math.abs(i-k);
   sum+=w*chain[k]!.cross;total+=w;
  }
  const curve=clamp((sum/total-cross)*side,-width*.127,width*.017);
  const slope=n.dot(across)*side/Math.max(.3,n.dot(up));
  const tilt=previousTilt=clamp(i===first?slope:clamp(slope,previousTilt-.16,previousTilt+.16),-.88,.88);
  const t=1/Math.sqrt(1+tilt*tilt);
  const finishTilt=seat?clamp(side*seat.normal.dot(across)/Math.max(.3,seat.normal.dot(up)),-.98,.98):tilt;
  const d=(i/(chain.length-1)-.5)*(2*reach/half)+side*13.;
  const phase=d*1.59+.5*Math.sin(d*2.03-side)+side;
  const seam=Math.sin(phase*2.18)+.41*Math.sin(d*9.65+Math.sin(phase))+.28*Math.sin(14.63*d);
  const tension=mottle(p.x*.93/half,p.y*.93/half,p.z*.93/half);
  const bunch=mottle(p.y*2.47/half+.7,p.z*2.47/half+tension*.43,p.x*2.47/half-1.1);
  const wave=.073*seam+.094*Math.sin(d*2.13+side)+.157*tension+.132*bunch;
  const warm=.206*Math.sin(d*2.7+1.)+.119*Math.sin(d*6.88)+.077*Math.sin(phase*3.81);
  // Slowly changing tension, shared by the whole cross-section. Native
  // positions anchor it when a later cut shortens a run or a view turns.
  const strain=panel?Math.sin(.87*p.x+.72*p.y+.33*p.z+side*2.5)+.42*Math.sin(1.3*p.y-.66*p.z+.73*p.x):0;
  const ripple=panel?.58*Math.sin(phase*1.23+strain)+.22*Math.sin(d*6.91+strain)+.20*strain/1.42:0;
  const pad=.45*Math.sin(phase*1.26+.23*seam)+.35*bunch+.49*tension;
  const crease=clamp(.59*tension+.69*bunch+.36*pad+.27*(tilt-finishTilt),-1,1);
  const give=panel?.83:muscle?1:.91;
  // A thin relaxed margin curls differently where it is compressed by
  // a scale or stretched over a fold. Keep the outer contact shoulder
  // fixed, and move the upper lip and its short undercut together.
  const slack=.46*Math.sin(.82*d+1.54*tension+side)+.36*Math.sin(.295*d+side*2.93)
    +.28*Math.sin(d*4.03+.742*seam)+.097*Math.sin(8.12*d+2.27*bunch);
  const gather=open*clamp(slack+.28*crease,-1,1)*(flank?1:panel?.38:.63);
  const tuck=flank?.153+.037*Math.sin(d*2.11+tension+side):.084;
  for(const [x,y,w] of shape){
   const fold=Math.sin(phase*4.09+3.*w)+.54*Math.sin(14.6*d-2.7*w);
   const live=smoothstep(w,.052,.68);
   const into=clamp((panel?.046*ripple:.019*seam)+.069*crease*give,-.073,.041);
   const acrossSpan=width*(x*(1.+wave*(.072+.248*live))+into*live-tuck*gather*live)
     +Math.max(-.047*width,curve)*live;
   const crest=smoothstep(w,.035,.43)*(1-smoothstep(w,.8,1));
   const gain=clamp(1+crest*(.312*pad+.073*fold+.126*crease)+live*(.35*wave+.11*ripple),.55,1.54);
   const rise=y*width*gain*(y>0?.47+.53*open:1)+(flank?.091:.041)*width*gather*crest;
   const lateral=t*(acrossSpan+tilt*rise);
   // A cubic section between the real intersection and the retained
   // shoulder. Its endpoint derivatives follow the two shell normals.
   const u=seat?clamp(lateral/seat.offset,0,1):0;
   const secant=seat?tilt*(1-u)*(1-u)+seat.tilt*u*(3-2*u)-finishTilt*u*(1-u):tilt;
   const lift=rise/t-lateral*clamp(secant,-.98,.98);
   const fit=Math.min(1,.52*width/Math.max(b.eps,Math.sqrt(lateral*lateral+lift*lift)));
   pos.copy(p).addScaledVector(across,side*lateral*fit).addScaledVector(up,lift*fit);
   const feather=(1-smoothstep(w,.043,.243))*smoothstep(y,-.072,-.008);
   if(feather>0)data.shoulder.push({index:position.length/3,
    n:seat?n.clone().lerp(seat.normal,u).normalize():n,weight:feather});
   position.push(pos.x,pos.y,pos.z);
   ground.copy(node.color);
   if(seat)ground.lerp(seat.tint,u);
   if(flank){
     const root=smoothstep(w,.055,.37)*(1-smoothstep(w,.35,.56));
     const thread=smoothstep(w,.334,.627)*(1-smoothstep(w,.657,.926));
     tint.copy(ground).multiplyScalar(1.-.59*root)
       .lerp(returnTint,smoothstep(w,.39,.914))
       .lerp(fascia,thread*clamp(.667+.26*warm+.125*fold+.22*tension+.21*gather,.23,.99))
       .multiplyScalar((.966+.103*bunch+.071*seam+.044*fold)*(1.-.41*smoothstep(-y,.01,.14)));
   }else if(panel){
     const under=smoothstep(-y,-.07,.16);
     const hue=clamp(w+.148*warm+.048*strain,0,1);
     tint.copy(ground).lerp(returnTint,hue)
       .multiplyScalar((.919+.209*wave+.057*fold+.153*ripple)*(.965-.423*under));
   }else tint.copy(ground).lerp(returnTint,clamp(w*(.91+warm+.093*bunch),0,1))
     .multiplyScalar((1.+.171*wave+.046*fold)*(.963+.078*smoothstep(y,.02,.09)-.389*smoothstep(-y,.0,.124)));
   tint.lerp(ground,Math.max(feather,(1-open)*.61));
   // Optical return follows the same physical roll in both renderers.
   data.rim.push(d,w,x,width/half);
   const soft=crest*(.112*pad+.057*fold);
   color.push(tint.r*(1+soft),tint.g*(1+soft*1.36),tint.b*(1+soft*1.46));
  }
 }
 for(let i=first;i<last;i++){
  const k=offset+(i-first)*N;
  for(let j=0;j<N;j++){
   const a=k+j,c=k+(j+1)%N;
   emit(a,a+N,c+N);emit(a,c+N,c);
  }
 }
 // Use the source intersection itself as the centre of each cap.
 // Its projection lies inside every section of this star-shaped profile.
 for(const i of [first,last]){
  const node=chain[i]!,middle=position.length/3,r=offset+(i-first)*N;
  position.push(node.p.x,node.p.y,node.p.z);
  tint.copy(node.color).lerp(returnTint,.54);
  color.push(tint.r,tint.g,tint.b);
  data.rim.push((i/(chain.length-1)-.5)*(2*reach/half)+side*13,.54,0,0);
  for(let j=0;j<N;j++){
   const a=r+j,b=r+(j+1)%N;
   if(i===first)emit(middle,a,b);else emit(middle,b,a);
  }
 }
}

function widthLimit(chain:(LinePoint|undefined)[],b:Basis,barriers:readonly WindowCell[],limits:readonly T.Plane[]){
 for(let i=0;i<chain.length;i++){
  const node=chain[i];if(!node)continue;
  const {p,cross,height}=node;
  let width=Math.min(b.half,Math.abs(cross)*1.1,height*1.25);
  // The profile radius is always below .53 times its scale. Keep it in
  // this half of a later section and clear of all other discarded cells.
  for(const f of limits)width=Math.min(width,1.69*f.distanceToPoint(p));
  const old=chain[i-1];
  let clearance=Infinity;
  for(const cell of barriers){
   // A *single* separating plane must exist for the whole strip.
   // Endpoints outside different sides could bridge a narrow old hole.
   let d=-Infinity;
   for(const f of cell){
    const current=-f.distanceToPoint(p);
    d=Math.max(d,old?Math.min(current,-f.distanceToPoint(old.p)):current);
   }
   clearance=Math.min(clearance,1.69*d);
  }
  width=Math.min(width,clearance);
  if(!(width>Math.max(b.eps*14,b.half*.015))){chain[i]=undefined;continue}
  node.span=width;
  if(old&&barriers.length)old.span=Math.min(old.span,clearance);
 }
}

/** Display-only geometry. Recreate from a member's current mesh packet
 * and native constraints, after clipping. Leave these owned geometries and
 * materials out of the model packet, raycasting and edit history. */
export function cutEdge(surfaces:readonly Surface[],holes:readonly WindowCell[],compact:boolean,
 limits:readonly T.Plane[]=[],curves:readonly CurvedPath[]=[]):Surface[]{
 const out:Surface[]=[];
 if(!holes.length)return out;
 const owned=new Set<WindowCell>(curves.flatMap(c=>c.cells));
 const frames=holes.filter(h=>!owned.has(h)).map(incisionFrame).filter((f):f is Basis=>!!f);
 for(const c of curves)frames.push(curvedFrame(c));
 if(!frames.length)return out;
 for(const s of surfaces){
  const tissue=s.material.userData.tissue;
  if(!s.primary||s.face||s.material.transparent||s.material.visible===false)continue;
  let skin:Uint8Array|undefined;
  if(lineFor(s.id)){
   const {position:p,atlasWild:frame,flankTissue:back}=s.geometry.attributes;
   if(!p||frame?.itemSize!==4||frame.count!==p.count||back?.count!==p.count)continue;
   skin=new Uint8Array(p.count);
   for(let i=0;i<p.count;i++)if(frame.getW(i)===0&&back.getX(i)===0)skin[i]=1;
  }else if(!softSurface(s.id??"",tissue))continue;
  const tint=new T.Color(colors[s.id??""]??colors[tissue]??0xb26e54);
  const data:MeshData={position:[],color:[],index:[],rim:[],shoulder:[]};
  for(const b of frames){
   const steps=Math.min(compact?246:564,Math.ceil(b.reach/b.half*(compact?11:22)));
   let chains:(LinePoint|undefined)[][]|undefined;
   if(b.curve){
    for(const segment of b.curve.segments){
     const local={...b,cell:segment.cell,sides:segment.cell.slice(2,6),across:segment.side};
     const visible=openFaces(s,surfaces,local);
     if(visible.some(Boolean))chains=trace(s,local,visible,steps,skin,segment,chains);
    }
   }else{
    const visible=openFaces(s,surfaces,b);
    if(visible.some(Boolean))chains=trace(s,b,visible,steps,skin);
   }
   if(!chains)continue;
   const others=holes.filter(h=>b.curve?!b.curve.cells.some(c=>c===h):h!==b.cell);
   for(const chain of chains)widthLimit(chain,b,others,limits);
   if(!chains.some(chain=>chain.some(Boolean)))continue;
   // Keep the shallow lip seated on skin, never on individual scales.
   seatRim(s,b,chains,skin);
   for(const [i,chain] of chains.entries()){
    let start=0;
    for(let j=0;j<=steps+1;j++){
     const p=chain[j],q=chain[j-1];
     if(p&&(!q||p.p.distanceTo(q.p)<=b.reach*6/steps)){if(!q)start=j;continue}
     if(j-start>=5&&q)roll(data,b,chain,i?1:-1,start,j-1,tint,s.id,tissue);
     start=j;
    }
   }
  }
  if(!data.index.length)continue;
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(data.position,3));
  g.setAttribute("color",new T.Float32BufferAttribute(data.color,3));
  g.setAttribute("rimFrame",new T.Float32BufferAttribute(data.rim,4));
  g.setIndex(data.index);g.computeVertexNormals();g.computeBoundingSphere();
  // Buried triangles keep the display strip closed, but their normals
  // must not leave a dark outline at the feathered surface contact.
  const normals=g.getAttribute("normal"),v=new V();
  for(const {index,n,weight} of data.shoulder){
   v.fromBufferAttribute(normals,index).lerp(n,weight).normalize();
   normals.setXYZ(index,v.x,v.y,v.z);
  }
  const source=s.material as T.MeshPhysicalMaterial;
  const m=new T.MeshPhysicalMaterial({vertexColors:true,metalness:0,
   roughness:clamp(source.roughness??.365,.326,.441),
   clearcoat:clamp(source.clearcoat??.18,.105,.236),
   clearcoatRoughness:clamp(source.clearcoatRoughness??.284,.245,.344),
   specularIntensity:clamp(source.specularIntensity??.48,.36,.56),
   envMapIntensity:source.envMapIntensity??.66});
  hydrateRim(m);
  m.userData.tissue=tissue;
  out.push({...s,geometry:g,material:m,primary:false});
 }
 return out;
}
