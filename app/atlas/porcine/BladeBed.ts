import {lineFor,innerFlank} from "./bilateralCatalog";
import * as T from "three";
import {carpTissue} from "./carpMuscle";
import type {BladeMotion} from "./BladeMotion";
import type {Surface} from "./serialSection";

const V=T.Vector3;
const {min,max,abs,sin}=Math;
// Horizontal position across the opening, recess, and reflected light.
// Every cross-section ends on the two new vertices in the live skin.
const section=[
 [-1,0,.83],[-.958,.044,1.17],[-.902,.095,1.33],[-.826,.249,.88],
 [-.691,.52,.64],[-.466,.787,.37],[-.234,.944,.19],[0,1,.114],
 [0,1,.114],[.248,.934,.19],[.491,.792,.34],[.676,.537,.59],[.816,.272,.89],
 [.901,.097,1.29],[.96,.042,1.22],[1,0,.84],
] as const;
const K=section.length,H=K/2;
const crest=(x:number)=>max(0,1-abs(abs(x)-.91)*13);

type Rows=ReturnType<typeof allocate>;
function allocate(segments:number){
 const g=new T.BufferGeometry(),count=segments*K*2;
 const attr=()=>new T.BufferAttribute(new Float32Array(3*count),3).setUsage(T.DynamicDrawUsage);
 const position=attr(),normal=attr(),color=attr();
 const layer=new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage);
 const seat=new T.BufferAttribute(new Float32Array(4*count),4).setUsage(T.DynamicDrawUsage);
 g.setAttribute("flankTissue",layer);g.setAttribute("cutAperture",seat);
 g.setAttribute("position",position);g.setAttribute("normal",normal);g.setAttribute("color",color);
 const index=new Uint32Array(segments*(K-2)*6);
 for(let i=0,p=0;i<segments;i++)for(let j=0;j<K-1;j++){
  if(j===H-1)continue;
  const a=2*K*i+j,b=a+K;
  index[p++]=a;index[p++]=b;index[p++]=a+1;index[p++]=a+1;index[p++]=b;index[p++]=b+1;
 }
 g.setIndex(new T.BufferAttribute(index,1));
 return {g,position,normal,color,layer,seat,segments};
}

/** A transient, non-pickable lining, attached under the exact mesh that
 * owns this gesture. It has no entry in a specimen or its saved recipe. */
export class BladeBed{
 private readonly wall:T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
 private rows:Rows;
 private readonly pigment=new T.Color();
 private readonly light=new T.Color();
 private readonly center=new V();
 private readonly n=new V();
 private readonly delta=new V();
 private readonly temp=new V();
 private readonly shade=new T.Color();
 private readonly rear:{a:number;b:number}[]=[];
 private readonly floor=new V();
 private readonly gap=new V();
 private readonly lo=new V();
 private readonly hi=new V();
 private readonly ownsMaterial:boolean;
 private readonly shell:boolean;
 private readonly part?:string;
 constructor(private host:T.Mesh,s:Surface,material?:T.MeshPhysicalMaterial){
  this.ownsMaterial=!material;
  this.part=s.id;this.shell=!!lineFor(s.id);
  const kind=s.material.userData.tissue;
  const pale=s.id==="sclera"||kind==="membrane";
  this.pigment.set(pale?0xbda59b:kind==="heart"?0x8a3930:kind==="skin"?0xb87757:0x9e4937);
  this.light.set(pale?0xefe2cf:this.shell?0xc9baa0:0xd39770);
  this.rows=allocate(64);
  const m=material??new T.MeshPhysicalMaterial({metalness:0,side:T.DoubleSide,vertexColors:true,
   roughness:.365,clearcoat:.24,clearcoatRoughness:.24,specularIntensity:.42,envMapIntensity:.59});
  this.wall=new T.Mesh(this.rows.g,m);
  this.wall.name="live-slit-lining";
  this.wall.raycast=()=>{};
  this.wall.frustumCulled=false;
  this.wall.receiveShadow=true;
  this.wall.layers.mask=host.layers.mask;
  this.wall.renderOrder=host.renderOrder;
 }
 get active(){return this.wall.parent===this.host}
 // Intersect the underside in the same longitudinal coordinate as
 // the outer seam. An interval belongs to ONE original backing face.
 // Never interpolate across a gap, a missing triangle or a previous cut.
 private seat(i:number,p:T.BufferAttribute|T.InterleavedBufferAttribute,m:BladeMotion,coords:Float32Array,width:number){
  const {normal,depth}=m.slit;
  this.floor.copy(normal).multiplyScalar(-min(width*1.66,depth*.97));
  this.gap.set(0,0,0);
  if(!this.rear.length||!width)return;
  const x=coords[3*i];
  let lo=0,hi=this.rear.length;
  while(lo<hi){
   const j=(lo+hi)>>1;
   if(coords[this.rear[j].b*3]<x)lo=j+1;else hi=j;
  }
  const pair=this.rear[lo];
  if(!pair)return;
  const {a,b}=pair,l=coords[3*a],r=coords[3*b];
  if(x<l||r-l<1e-8)return;
  const t=(x-l)/(r-l);
  const z=coords[3*a+2]*(1-t)+coords[3*b+2]*t;
  const front=coords[3*i+2];
  if(front<=z||Math.max(0,m.bow)-z*m.reach>depth)return;
  const left=this.lo.fromBufferAttribute(p,a+1).lerp(this.temp.fromBufferAttribute(p,b+1),t);
  const right=this.hi.fromBufferAttribute(p,a).lerp(this.temp.fromBufferAttribute(p,b),t);
  const along=this.temp.subVectors(right,left).dot(m.bend?.frame(x).side??m.slit.side)*.5;
  if(along<1e-7)return;
  this.floor.addVectors(left,right).multiplyScalar(.5).sub(this.center);
  this.gap.subVectors(right,left).multiplyScalar(.5);
 }
 // Pairs at i and i+1 are the two copies of an intersection point.
 // Use their actual pressed positions. Do not project a strip onto a
 // camera-facing plane, which floats over folds on a curved specimen.
 private row(i:number,offset:number,skin:T.BufferGeometry,m:BladeMotion,coords:Float32Array){
  const {position:p,normal:n}=skin.attributes;
  const frame=m.bend?.frame(coords[3*i]);
  const {side,normal,top:origin,direction}=frame??m.slit;
  const middle=this.center.fromBufferAttribute(p,i),v=this.delta.fromBufferAttribute(p,i+1);
  v.sub(middle).multiplyScalar(-.5);middle.sub(v);
  const width=max(0,v.dot(side));
  this.seat(i,p,m,coords,width);
  const depth=-this.floor.dot(normal),through=this.gap.length();
  const span=max(1e-8,width-through);
  const local=frame?coords[3*i]*m.slit.length:this.temp.copy(middle).sub(origin).dot(direction);
  const wave=sin(middle.x*1.193+middle.z*2.41-middle.y*.77)+.53*sin(middle.y*3.5-local*1.28);
  const till=this.n.fromBufferAttribute(n,i).add(this.temp.fromBufferAttribute(n,i+1)).normalize();
  if(till.dot(normal)<0)till.negate();
  const {position,color,normal:dest,layer,seat}=this.rows;
  const up=frame?.vertical??normal,top=origin.dot(up);
  for(let j=0;j<K;j++){
   const [u,h,gain]=section[j];
   const sign=j<H?-1:1;
   const k=offset+j,ripple=1+.085*wave*h*(1-h);
   const roll=width*.078*(1+.24*wave);
   this.temp.copy(middle).addScaledVector(v,u).addScaledVector(this.floor,h*ripple)
    .addScaledVector(this.gap,sign*(1-abs(u))).addScaledVector(normal,roll*crest(u));
   // The permanent section measures its light cone from the highest
   // point of the stroke. Account for scales standing above the skin
   // and the bow of a curved surface in that same local coordinate.
   const dive=max(0,top-this.temp.dot(up));
   layer.setX(k,this.shell?T.MathUtils.smoothstep(h,.025,.23):0);
   seat.setXYZW(k,coords[i*3]*2-1,dive/m.slit.half,dive/m.slit.depth,-1/m.slit.half);
   position.setXYZ(k,this.temp.x,this.temp.y,this.temp.z);
   if(this.shell)carpTissue(this.temp.x,this.temp.y,this.temp.z,this.pigment);
   const a=section[max(j<H?0:H,j-1)],b=section[min(j<H?H-1:K-1,j+1)];
   const slope=((b[1]-a[1])*depth-roll*(crest(b[0])-crest(a[0])))/((b[0]-a[0])*span);
   this.temp.copy(till).addScaledVector(side,slope).normalize();
   dest.setXYZ(k,this.temp.x,this.temp.y,this.temp.z);
   const white=max(0,1-abs(abs(u)-.916)*16)*(.49+wave*.08);
   const stamp=this.ownsMaterial?gain:this.shell?.41+.52*gain:gain*.64+.35;
   const c=this.shade.copy(this.pigment).lerp(this.light,white).multiplyScalar(stamp*(1+.116*wave));
   const shade=this.shell?.11:1;
   color.setXYZ(k,c.r,c.g*(1-.48*h*shade),c.b*(1-.34*h*shade));
  }
 }
 render(skin:T.BufferGeometry,m:BladeMotion,pairs:Int32Array,count:number,coords:Float32Array){
  const {position:p}=skin.attributes;
  if(!count)return;
  if(count>this.rows.segments*2){
   const old=this.rows;
   this.rows=allocate(2**Math.ceil(Math.log2(count/2)));
   this.wall.geometry=this.rows.g;old.g.dispose();
  }
  const back=skin.attributes.flankTissue;
  const inner=(a:number)=>this.shell&&!!back&&innerFlank(this.part,back.getX(a),m.slit.normal.z);
  this.rear.length=0;
  for(let i=0;i<count;i+=2){
   const a=pairs[i],b=pairs[i+1];
   if(inner(a))this.rear.push(coords[3*a]<coords[3*b]?{a,b}:{a:b,b:a});
  }
  this.rear.sort((a,b)=>coords[3*a.b]-coords[3*b.b]);
  const delta=(j:number)=>abs(p.getX(j)-p.getX(j+1))+abs(p.getY(j)-p.getY(j+1))+abs(p.getZ(j)-p.getZ(j+1));
  let used=0;
  for(let i=0;i<count;i+=2){
   let a=pairs[i],b=pairs[i+1];
   if(coords[3*a]>coords[3*b]){const swap=a;a=b;b=swap}
   if(inner(a))continue;
   if(delta(a)+delta(b)<1e-8)continue;
   this.row(a,used,skin,m,coords);this.row(b,used+K,skin,m,coords);used+=2*K;
  }
  if(!used)return;
  const {g,position,normal,color,seat,layer}=this.rows;
  for(const attr of [position,normal,color,seat,layer]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,used*attr.itemSize);attr.needsUpdate=true;
  }
  g.setDrawRange(0,used/(2*K)*(K-2)*6);
  this.host.add(this.wall);
 }
 detach(){this.wall.removeFromParent()}
 dispose(){this.detach();this.rows.g.dispose();if(this.ownsMaterial)this.wall.material.dispose()}
}
