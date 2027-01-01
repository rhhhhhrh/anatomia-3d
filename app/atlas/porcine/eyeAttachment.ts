import * as T from "three";
import {mergeVertices} from "three/addons/utils/BufferGeometryUtils.js";
import {mottle} from "./eyeFinish";
import {add,merge,randomSequence,ry,rz,sheet,shell,smooth,tint,turn,type Materials} from "./eyeGeometry";

const {cos,sin}=Math;
const V=T.Vector3;
const bands=[[.68,.19,-.245],[2.1,.15,-.32],[3.4,.23,-.24],[4.96,.172,-.38]];
const headingAt=(heading:number,t:number)=>heading+t*.18+.04*sin(t*6.3);
const spanAt=(heading:number,width:number,t:number)=>width*(.77+.28*t+.06*sin(8*t+heading));

// Compress the existing lobules beneath each strap. Fall away on both
// margins so that the same closed solid can be sectioned at any angle.
function pressure(a:number,b:number){
 let value=0;
 for(const [heading,width,end] of bands){
  const t=(end-b)/.91;
  if(t<-.066||t>1.08)continue;
  const offset=Math.abs(T.MathUtils.euclideanModulo(a-headingAt(heading,t)+Math.PI,turn)-Math.PI);
  const reach=offset/spanAt(heading,width,t);
  if(reach>1.58)continue;
  const roll=smooth((1.58-reach)/.93)*smooth((t+.066)/.112)*smooth((1.08-t)/.145);
  value=Math.max(value,roll);
 }
 return value;
}

// Each footprint is expressed in the tangent frame of the existing
// sclera. Keep the original seed stream independent of mesh resolution.
function pockets(){
 const random=randomSequence(8765);
 return Array.from({length:95},(_,i)=>{
  const a=i*turn/95+random()*.074,b=-(.52+.87*random());
  const s=(.064+random()*.086)*(.91+.26*cos(4*a));
  const phase=turn*random(),pocket=random();
  for(let k=2;k<140;k++)random();
  const normal=new V(cos(a)*cos(b),sin(a)*cos(b),sin(b));
  const up=new V(sin(b)*cos(a),sin(b)*sin(a),-cos(b)).applyAxisAngle(normal,phase);
  const side=new V().crossVectors(normal,up);
  return {normal,up,side,s,phase,pocket};
 });
}
type Pocket=ReturnType<typeof pockets>[number];

function lobe(seed:T.BufferGeometry,{normal,up,side,s,phase,pocket}:Pocket){
 const g=seed.clone(),p=g.attributes.position,rgb=new Float32Array(p.count*3);
 const warm=tint(0xbe8159),pale=tint(0xf3d698),amber=tint(0x954938);
 const q=new V(),colour=new T.Color();
 const breadth=1.22+.468*pocket;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const pad=mottle(1.45*x+phase,1.77*y+4*pocket,.61*phase);
  const ridge=mottle(3.33*x+phase,2.72*y+pad,.79*phase+1.9*z);
  // Vary the outline, valleys and the volume above the contact bed
  // together. The same radial footprint is used for both hemispheres.
  const crease=smooth(1-Math.abs(.92*x+.21*sin(4*y+phase)+.23*cos(phase))/.36);
  const pleat=crease*smooth(.48+.66*pad+.29*sin(3*y+phase));
  // Each lobule broadens into a shallow, folded skirt where it joins
  // the coat. Neighbouring skirts bind the pockets together underneath
  // the exposed domes, which stay independent for oblique sections.
  const web=smooth(.96-.88*z);
  const width=s*(1+.218*web+.154*pad+.091*sin(3*x+phase)*cos(4*y+phase)-.117*pleat);
  q.copy(normal).addScaledVector(up,width*breadth*(x+.15*y))
   .addScaledVector(side,width*(1.18-.22*pocket)*y).normalize();
  const a=Math.atan2(q.y,q.x),b=Math.atan2(q.z,Math.hypot(q.x,q.y));
  const [px,py,pz]=shell(a,b);
  const radius=Math.hypot(px,py/ry,pz/rz);
  const root=Math.max(.99708,radius-.0049);
  const waist=(.011+.086*s)*(1+.179*pad-.222*pleat);
  // The buried half is a shallow curved foot. Avoid clamping vertex
  // positions into a flat sheet or creating an open rim on a fine slice.
  const top=(.014+.641*s)*(.781+.46*pocket)*Math.max(0,z);
  const depth=z<0?waist*(1+z)**3.6:waist+.127*Math.tanh(top*(1+.235*pad+.143*ridge-.375*pleat)/.127);
  const pressureAt=pressure(a,b);
  const scale=(root+depth*(1-.86*pressureAt))/radius;
  p.setXYZ(i,px*scale,py*scale,pz*scale);
  const cover=smooth(.46+.56*z);
  const highlight=smooth(.29+.37*pad+.51*ridge+.44*pocket);
  const vein=mottle(14*q.x+.36*pad,12*q.y+.31*ridge,6*q.z+.32*pleat);
  const seam=smooth(.8-Math.abs(vein-.069)/.23)*smooth(.38+.62*ridge-.23*pad);
  const shade=.717+.164*cover+.108*pad+.114*ridge-.16*pleat-.097*pressureAt;
  colour.copy(warm).lerp(pale,.19+.48*highlight+.077*cover)
   .lerp(amber,.298*(1-cover)+.245*pleat+.192*seam).multiplyScalar(shade).toArray(rgb,3*i);
 }
 g.setAttribute("color",new T.BufferAttribute(rgb,3));g.computeVertexNormals();
 return g;
}

// Use the actual section of the band at both ends. Matching opposite
// points have the same longitude and latitude, even where the end bows.
function band(heading:number,width:number,end:number){
 const cols=36,rows=44;
 const geometry=sheet(cols,rows,(u,t)=>{
  const x=cos(u),y=sin(u);
  const patch=mottle(1.45*x,3.9*t,heading);
  const spring=smooth(t*2.2),fold=.52+.48*sin(18*x+.84*sin(4*t)+heading);
  const tendril=.036*(1-x*x)+.022*patch-.017*fold+.009*cos(x*11+heading);
  const b=end-.91*t+tendril*(1-spring)+.012*patch*t**5;
  const w=spanAt(heading,width,t)+width*.064*patch;
  const a=headingAt(heading,t)+w*x;
  const thickness=(.0178+.045*spring+.014*t)*(.83+.138*patch+.247*fold);
  const r=.9964+thickness*(.5+.5*y);
  return shell(a,b,r);
 },(u,t)=>{
  const x=cos(u),y=sin(u);
  const patch=mottle(x*3.7,3.2*t,heading);
  const fibres=.154*cos(51*x+4*t+1.41*patch)+.121*cos(x*28+.71*sin(t*9));
  const insertion=smooth(1-t*2.05+.16*patch);
  const light=.89+fibres+.157*patch-.28*smooth(.57-.6*y);
  return tint(0x914e43).lerp(tint(0xd6bda1),insertion*.97).multiplyScalar(light);
 });
 const tri=Array.from(geometry.index!.array);
 for(const end of [0,rows*(cols+1)])for(let i=0;i<cols/2;i++){
  const q=end+i,r=q+1,p=end+(cols-i)%cols,t=end+cols-i-1;
  if(q!==p){if(end)tri.push(q,r,p);else tri.push(r,q,p)}
  if(r!==t){if(end)tri.push(p,r,t);else tri.push(r,p,t)}
 }
 geometry.setIndex(tri);
 return geometry;
}

// A restrained contact tint on existing scleral vertices, evaluated
// before either lesson mode moves the specimen. No floating decal.
function shadeBed(g:T.BufferGeometry,patches:Pocket[]){
 const {position:p,color:c}=g.attributes,q=new V();
 for(let i=0;i<p.count;i++){
  if(p.getZ(i)>-.22)continue;
  q.set(p.getX(i),p.getY(i)/ry,p.getZ(i)/rz).normalize();
  let cover=0;
  for(const {normal,s} of patches){
   const d=q.distanceToSquared(normal)/(s*s);
   if(d<3.1)cover=Math.max(cover,smooth((3.1-d)/2.64));
  }
  const root=smooth(1-Math.hypot(q.x-.135,q.y+.163/ry)/.294)*smooth(-q.z);
  // A narrow warm insertion fades into the coat just ahead of the
  // tapering muscle. All coverage comes from the same angular chart.
  const a=Math.atan2(q.y,q.x),b=Math.atan2(q.z,Math.hypot(q.x,q.y));
  const flange=pressure(a,b+.028);
  const blush=mottle(11*q.x,12*q.y,9*q.z);
  const stain=(.195+.086*blush)*cover+.208*root+(.123+.039*blush)*flange;
  c.setXYZ(i,c.getX(i)*(1-.52*stain),c.getY(i)*(1-stain),c.getZ(i)*(1-1.31*stain));
 }
}

export function rearBed(rear:T.Group,m:Materials){
 for(const [a,w,b] of bands){
  add(rear,band(a,w,b),m.muscle,"muscle");
 }
 const initial=new T.IcosahedronGeometry(1,4);
 initial.deleteAttribute("normal");initial.deleteAttribute("uv");
 const seed=mergeVertices(initial,1e-5);initial.dispose();
 const patches=pockets(),bed=merge(patches.map(patch=>lobe(seed,patch)));
 bed.userData.island={count:seed.attributes.position.count,indices:seed.index!.count};
 seed.dispose();
 add(rear,bed,m.fat,"fat");
 const ext=rear.children.find(o=>o instanceof T.Mesh&&o.material===m.sclera);
 if(ext instanceof T.Mesh)shadeBed(ext.geometry,patches);
}
