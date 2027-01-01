import * as T from "three";

const {abs,min,max}=Math;
const {smoothstep,lerp}=T.MathUtils;

// Back-projected stations on the near shoulder. Only the first few
// marks can be separated in the close view. Continue the teaching count
// through the soft-focus tail and mirror the path on the unseen side.
const shoulder=[
 [-97.62,12.24],[-90.24,10.98],[-83.16,8.17],[-75.2,6.86],
 [-65.51,6.29],[-57.61,5.81],[-49.99,4.49],[-41.95,4.29],[-33.72,3.5]
];
type Site={x:number;y:number;z:number;dx:number;dy:number};

// Set the height from the actual overlapping scales. A single axial
// ellipse may leave a pore suspended in air or buried under a plate.
export function registerCanal(g:T.BufferGeometry,seats:Site[],side:1|-1){
 const triangles=g.index?.array,p=g.attributes.position;
 if(!triangles||!p||seats.length!==32)throw Error("Invalid lateral assembly");
 const last=shoulder.length-1;
 const lead=shoulder[last][0]-seats[last].x;
 const rise=shoulder[last][1]-seats[last].y;
 const sites=seats.map((v,i)=>{
  const tail=1-smoothstep(i,last,31);
  const x=shoulder[i]?.[0]??v.x+lead*tail;
  const y=shoulder[i]?.[1]??v.y+rise*tail;
  return {x,y,z:-Infinity,dx:0,dy:0};
 });
 const shoulderX=sites[0].x,tailX=sites[31].x;
 for(let t=0;t<triangles.length;t+=3){
  const i=triangles[t],j=triangles[t+1],k=triangles[t+2];
  // The opposite duct shares the body buffer. Its old pore rings
  // must never become the support surface for their own replacements.
  if(side<0&&max(i,j,k)>=35840)continue;
  const za=p.getZ(i),zb=p.getZ(j),zc=p.getZ(k);
  if(min(za*side,zb*side,zc*side)<1)continue;
  const a=p.getX(i),b=p.getX(j),c=p.getX(k);
  const lo=min(a,b,c),hi=max(a,b,c);
  if(hi<shoulderX||lo>tailX)continue;
  const d=p.getY(i),e=p.getY(j),f=p.getY(k);
  const bot=min(d,e,f),top=max(d,e,f);
  if(top< -5||bot>14)continue;
  const det=(b-a)*(f-d)-(e-d)*(c-a);
  if(abs(det)<1e-8)continue;
  for(const s of sites){
   if(s.x<lo||s.x>hi||s.y<bot||s.y>top)continue;
   const u=((s.x-a)*(f-d)-(s.y-d)*(c-a))/det;
   const v=((s.y-d)*(b-a)-(s.x-a)*(e-d))/det;
   if(min(u,v,1-u-v)<-1e-6)continue;
   const z=za+(zb-za)*u+(zc-za)*v;
   if(z*side<=s.z)continue;
   s.z=z*side;
   s.dx=((zb-za)*(f-d)-(zc-za)*(e-d))/det;
   s.dy=((zc-za)*(b-a)-(zb-za)*(c-a))/det;
  }
 }
 if(sites.some(v=>!Number.isFinite(v.z)))throw Error("Lateral contact missing");
 for(const [j,s] of sites.entries()){
  const seat=seats[j];
  seat.x=s.x;seat.y=s.y;seat.z=s.z*side;
  // Very near a scale edge the lower wall may be nearly vertical.
  seat.dx=lerp(seat.dx,T.MathUtils.clamp(s.dx,-.43,.43),.67);
  seat.dy=lerp(seat.dy,T.MathUtils.clamp(s.dy,-.43,.43),.67);
 }
}
