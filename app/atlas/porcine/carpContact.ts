import * as T from "three";
import {registerCanal} from "./carpCanal";
import type {Surface} from "./serialSection";

const {sin,cos,PI,abs,sqrt}=Math;
const {smoothstep,clamp,lerp}=T.MathUtils;
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;

// The mounted flank has 408 staggered scale caps. The middle row is
// symmetric about the remaining 376. Vertex 19 is on the exposed face
// of the third ring. Use the *shaped* plates, not a second analytic fish.
const row=188*34,crest=19,stations=32;
const channel=71*7+2,pore=5*8+2,lineCount=channel+stations*pore;
const bodyCount=37683,wallCount=27438;

function frames(g:T.BufferGeometry,start:number){
 const {position:p,atlasWild:f,color:c}=g.attributes;
 if(!f||!c||f.count!==p.count||c.count!==p.count)return;
 const seats=[];
 for(let j=0;j<stations;j++){
  const k=start+row+34*j,i=k+crest;
  if(f.getW(i)<1||f.getW(i)!==f.getW(k+33)||f.getZ(i)<.92||
    abs(p.getX(i)-(-96.6+j*6.86))>1.4||abs(p.getY(i))>3.5)return;
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const u=new T.Vector3().fromBufferAttribute(p,i+8).sub(new T.Vector3().fromBufferAttribute(p,i-8));
  const v=new T.Vector3().fromBufferAttribute(p,i-1).sub(new T.Vector3().fromBufferAttribute(p,i+1));
  const normal=u.cross(v);
  if(abs(normal.z)<1e-4)return;
  seats.push({x,y,z,dx:-normal.x/normal.z,dy:-normal.y/normal.z,
   r:c.getX(i),g:c.getY(i),b:c.getZ(i)});
 }
 return seats;
}
type Seats=NonNullable<ReturnType<typeof frames>>;

// The two existing dark nasal lofts started in a single plane, leaving
// the forward half of each suspended over the narrowing snout. Roll their
// nine rings under the measured head profile, with a small wet margin.
function nose(g:T.BufferGeometry,pos:Attribute,color:Attribute){
 const width=headWidth(g.attributes.position);
 if(!width)return;
 const span=[0,.52,.97,1,.872,.738,.568,.444,.358,.165,0];
 const relief=[-.68,-.61,-.29,-.041,.122,.228,.247,.181,.083,.04,.027];
 const pigment=[.26,.32,.57,.92,1.14,1.09,.69,.18,.043,.031,.027];
 for(let side=0;side<2;side++){
  const start=35584+side*128,s=side===0?-1:1;
  for(let k=0;k<128;k++){
   const i=k+start,j=k===0?0:Math.floor((k-1)/14)+1;
   const phi=(k-1)*PI/7,r=span[j],u=r*cos(phi),v=s*r*sin(phi);
   const x=-166.75+1.224*u-.13*v,y=4+.691*v+.171*u;
   const h=width(x,y)!;
   pos.setXYZ(i,x,y,s*(h+relief[j]*(1.12+.274*u)));
   const tone=pigment[j]*(1-.24*v+.085*u);
   color.setXYZ(i,.192*tone,.137*tone,.071*tone);
  }
 }
}

function tintBarbels(g:T.BufferGeometry){
 const {position:p,color:source}=g.attributes;
 if(p?.count!==746||source?.count!==746||source.itemSize!==4)return;
 const c=source.clone();
 for(let i=0;i<c.count;i++){
  const k=i%373,j=k<173?k/172:(k-173)/199;
  const light=source.getX(i);
  const back=smoothstep(p.getY(i),-22,-10);
  const shade=.53-.232*back+.112*sin(j*PI)+.038*sin(p.getX(i)*1.73+p.getY(i)*.796);
  c.setXYZ(i,light*shade,light*shade*(.718+.137*j),light*shade*(.586+.321*j));
 }
 g.setAttribute("color",c);
}

// In an isolated lateral line the canal and all its short branches
// remain pickable. When assembled, the canal runs under the caps and
// only a recessed centre surrounded by a small rim breaks the surface.
// Reuse the existing closed 7-sided sweep and 32 closed 8-sided lofts.
// The far flank belongs to the body mesh, the near one has its own id.
function pores(s:Surface,seats:Seats,side:1|-1,registered:boolean){
 const g=s.geometry,{position:src,color:base}=g.attributes;
 const first=side>0?0:bodyCount-lineCount;
 const pos=src.clone();
 const color=side>0?new T.Float32BufferAttribute(new Float32Array(src.count*4),4):base.clone();
 const pigment=(s.material as T.MeshStandardMaterial).color;
 const gain=(c?:number)=>c&&c>0?1/c:1;
 const R=gain(pigment?.r),G=gain(pigment?.g),B=gain(pigment?.b);
 function tint(i:number,r:number,v:number,b:number){
  color.setXYZW(i,r*R,v*G,b*B,base.getW(i));
 }
 for(let i=0;i<channel;i++){
  const k=i+first,cap=i===0||i===channel-1;
  const t=clamp(Math.floor((i-1)/7),0,70)*31/70;
  const j=Math.min(30,Math.floor(t)),a=seats[j],b=seats[j+1];
  const phi=2*PI*((i-1)%7)/7,r=cap?0:.165+.013*sin(.45*t);
  pos.setXYZ(k,lerp(a.x,b.x,t-j)+(cap?(i ? .071 : -.071):0),
   lerp(a.y,b.y,t-j)-r*sin(phi),lerp(a.z,b.z,t-j)-1.17*side+r*cos(phi));
  tint(k,.176,.11,.068);
 }
 const radial=[0,.384,.987,.783,.456,.301,0];
 const height=[-1.47,-.92,-.146,.063,.089,.029,.012];
 const shade=[.47,.66,.72,.92,1.23,.167,.04];
 for(const [j,a] of seats.entries()){
  const reach=.947+.088*sin(.61*a.x+.36*a.y);
  for(let i=0;i<pore;i++){
   const k=first+channel+j*pore+i;
   const band=i===0?0:1+Math.floor((i-1)/8);
   const phi=(i-1)*PI/4,r=radial[band]*reach;
   const x=(registered?.631:.917)*r*cos(phi)+.11*height[band];
   const y=(registered?.667:.491)*r*sin(phi)*side+.052*x*sin(.1*a.x);
   pos.setXYZ(k,a.x+x,a.y+y,a.z+a.dx*x+a.dy*y+side*height[band]);
   const tone=shade[band]*(1-.129*x);
   tint(k,a.r*tone,a.g*tone*.944,a.b*tone*.847);
  }
 }
 if(side<0)nose(g,pos,color);
 // Never resmooth the wall, gill cover or grain on the far side.
 const n=g.attributes.normal.clone();
 g.setAttribute("position",pos);g.setAttribute("color",color);
 g.deleteAttribute("normal");g.computeVertexNormals();
 const fresh=g.attributes.normal;
 for(let i=side>0?first:35584;i<pos.count;i++)n.setXYZ(i,fresh.getX(i),fresh.getY(i),fresh.getZ(i));
 g.setAttribute("normal",n);g.computeBoundingSphere();g.computeBoundingBox();
}

export function mountPores(surfaces:readonly Surface[],registered=false){
 const find=(id:string)=>surfaces.find(s=>s.id===id);
 const wall=find("fish-wall"),body=find("fish-body"),line=find("fish-lateral");
 if(!body||!wall||!line||body.geometry.attributes.position?.count!==bodyCount||
   wall.geometry.attributes.position?.count!==wallCount||line.geometry.attributes.position?.count!==lineCount)return;
 for(const {geometry:g} of [line,body]){
  const {position:p,normal:n,color:c}=g.attributes;
  if(!g.index||!n||n.count!==p.count||!c||c.itemSize!==4||c.count!==p.count)return;
 }
 const near=frames(wall.geometry,13566),far=frames(body.geometry,20630);
 if(!near||!far)return;
 if(registered){
  registerCanal(wall.geometry,near,1);
  registerCanal(body.geometry,far,-1);
 }
 pores(line,near,1,registered);pores(body,far,-1,registered);
 const barbels=find("fish-barbels");
 if(barbels)tintBarbels(barbels.geometry);
}

// Reconstruct a cross section of the head from the original uncut
// half of the 192 x 108 loft. The removable gill window must not become
// the reference for the orbit on the near side.
export function headWidth(p:Attribute|undefined){
 if(!p||p.count!==bodyCount||abs(p.getX(0)+185)>.01)return;
 const rows:{x:number;hi:number;lo:number;w:number}[]=[];
 for(let i=1;i<20629;i+=108){
  const x=p.getX(i);
  if(x< -171||x> -130)continue;
  rows.push({x,hi:p.getY(i),lo:p.getY(i+54),w:-p.getZ(i+81)});
 }
 if(!rows.length||rows[0].x> -169||rows[rows.length-1].x< -138)return;
 return (x:number,y:number)=>{
  const k=rows.findIndex(a=>a.x>x);
  if(k<1)return;
  const a=rows[k-1],b=rows[k],t=(x-a.x)/(b.x-a.x);
  const high=lerp(a.hi,b.hi,t),low=lerp(a.lo,b.lo,t);
  const h=(2*y-high-low)/(high-low);
  return lerp(a.w,b.w,t)*sqrt(Math.max(0,1-h*h));
 };
}


/** The teaching panel is cut on a different grid from the head. Its
 * pointed end originally left a slit at each edge beside the eye.
 * Roll both faces of its leading four columns under the snout together.
 * Use the tangent of the uncut side at the visible return, not the
 * averaged normal of the almost vertical edge of the removable part. */
export function seatGillMargin(surfaces:readonly Surface[]){
 const head=surfaces.find(s=>s.id==="fish-body")?.geometry;
 const g=surfaces.find(s=>s.id==="fish-wall")?.geometry;
 if(!head||!g||!g.index||g.attributes.position.count!==wallCount)return;
 const width=headWidth(head.attributes.position);
 if(!width)return;
 const p=g.attributes.position,n=g.attributes.normal;
 const next=p.clone(),normal=n.clone(),v=new T.Vector3();
 const layer=133*51;
 for(let i=0;i<4*51;i++){
  const u=Math.floor(i/51),f=i%51/25-1;
  const weight=1-smoothstep(u,1.3,4);
  const x=p.getX(i)-1.113*weight,y=p.getY(i)+1.57*f*weight;
  const h=width(x,y);
  if(h===undefined)return;
  const inset=smoothstep(Math.min(u,(1-abs(f))*11),0,1.33);
  const z=h+lerp(-.097,.23,inset);
  next.setXYZ(i,x,y,z);
  next.setXYZ(i+layer,x,y,z-1.58);
  const a=width(x-.08,y)!-width(x+.08,y)!;
  const b=width(x,y-.08)!-width(x,y+.08)!;
  v.set(a,b,.16).normalize();
  normal.setXYZ(i,v.x,v.y,v.z);
 }
 // Stitch the shading along the unscaled ventral and dorsal returns
 // without moving the plate or replacing the separate shell topology.
 const du=new T.Vector3(),dv=new T.Vector3(),w=new T.Vector3();
 for(let u=4;u<132;u++)for(const j of [0,50]){
  const i=51*u+j;
  du.fromBufferAttribute(next,i+51).sub(w.fromBufferAttribute(next,i-51));
  dv.fromBufferAttribute(next,j?i:i+1).sub(w.fromBufferAttribute(next,j?i-1:i));
  v.crossVectors(du,dv).normalize();
  normal.setXYZ(i,v.x,v.y,v.z);
 }
 // Match highlights from the unbroken flank on the lip. Leave every
 // deep-facing triangle of the open cavity untouched.
 const q=head.attributes.position,n0=head.attributes.normal.clone();
 for(let i=0;i<20630;i++){
  const x=q.getX(i),y=q.getY(i),z=q.getZ(i);
  if(x< -152||x> -139||z<7)continue;
  const h=width(x,y)!;
  if(abs(z-h)>.25)continue;
  const a=width(x-.08,y)!-width(x+.08,y)!;
  const b=width(x,y-.08)!-width(x,y+.08)!;
  v.set(a,b,.16).normalize();
  n0.setXYZ(i,v.x,v.y,v.z);
 }
 head.setAttribute("normal",n0);
 g.setAttribute("position",next);g.setAttribute("normal",normal);
}

// The membrane has two 76 x 11 grids per fin followed by 16 shafts.
// Thicken both sides of the root together, then feather back into the
// native web. Keep the forked terminal supports and outline unmodified.
export function pectoralRoot(g:T.BufferGeometry,out:T.BufferAttribute){
 const {position:p,atlasWild:f,color:c}=g.attributes;
 if(p.count!==7160||!f||f.count!==p.count||!c||c.count!==p.count)return;
 const color=c.clone();
 for(let i=0;i<p.count;i++){
  const index=i%3580,web=index<1672,t=f.getY(i);
  if(t>=.39||f.getW(i)<-1.5)continue;
  const j=index-1672;
  const u=web?f.getX(i)/15:j<72?0:(1+Math.floor((j-72)/126))/15;
  const x=out.getX(i),y=out.getY(i),z=out.getZ(i);
  const weight=1-smoothstep(t,0,.39),side=i<3580?-1:1;
  const crown=4*u*(1-u);
  const fold=sin(PI*(u*2.3-.13));
  let pad=0;
  if(web){
   const face=index<836?1:-1;
   const gap=(p.getZ(i)-p.getZ(i+face*836))*.5;
   pad=face*(1.17+.31*crown+.072*fold-.83*t)-gap;
  }
  out.setXYZ(i,x-weight*(1.673*crown+.254*fold),y+weight*.36*fold,
    z+weight*(pad-side*(1.83-.36*crown+.123*fold)));
  const a=weight*(.74-.13*t),light=.9-.27*crown+.149*fold;
  color.setXYZ(i,lerp(c.getX(i),.325*light,a),lerp(c.getY(i),.173*light,a),lerp(c.getZ(i),.096*light,a));
 }
 // Narrow the embedded proximal shafts about each seven-point
 // centreline. Their terminal bifurcations keep the original contacts.
 const v=new T.Vector3(),c0=new T.Vector3();
 for(const off of [0,3580])for(let ray=0;ray<=15;ray++){
  const base=off+1672+(ray===0?0:72+(ray-1)*126);
  for(let k=0;k<=5;k++){
   const start=base+1+k*7;
   const r=lerp(.646+.045*sin(4.2*ray),1,smoothstep(k,1.42,5.07));
   c0.set(0,0,0);
   for(let j=start;j<start+7;j++)c0.add(v.fromBufferAttribute(out,j));
   c0.divideScalar(7);
   for(let j=start;j<start+7;j++){
    v.fromBufferAttribute(out,j).lerp(c0,1-r);out.setXYZ(j,v.x,v.y,v.z);
   }
  }
 }
 g.setAttribute("color",color);
}
