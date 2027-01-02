import * as T from "three";

type Part={id?:string;geometry:T.BufferGeometry};
const V=T.Vector3;
const {lerp,smoothstep:smooth}=T.MathUtils;
const {PI,abs,cos,sin,exp}=Math;
const sides=32;
const sourceIndex=(k:number,a:number)=>1+(k-1)*sides+a;
const tubeIndex=(k:number,a:number)=>1+k*10+a%10;

// Restrict registration to the two intact, posed source meshes. The
// silhouette, duct sweep and native triangle order all matter here.
function matches(g:T.BufferGeometry,n:number,f:number,key:number){
 const p=g.attributes.position,I=g.index;
 if(!(p instanceof T.BufferAttribute)||p.count!==n||p.itemSize!==3||
    !I||I.itemSize!==1||I.count!==3*f||g.drawRange.start!==0||g.drawRange.count<I.count)return false;
 let h=0x811c9dc5;
 for(let i=0;i<n;i++){
  h=Math.imul(h^Math.round(p.getX(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getY(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getZ(i)*1000),16777619);
 }
 for(let i=0;i<I.count;i++)h=Math.imul(h^I.getX(i),16777619);
 return (h>>>0)===key;
}

function hollow(source:T.BufferGeometry,duct:T.BufferGeometry){
 const p=source.attributes.position,c=source.attributes.color,tube=duct.attributes.position;
 const xyz:number[]=[],rgb:number[]=[],index:number[]=[];
 const point=(v:T.Vector3,value:number,inside:boolean)=>{
  const i=xyz.length/3;
  xyz.push(v.x,v.y,v.z);
  // Keep the existing membrane finish. Reduce its blue cast on the
  // outside, with a quieter inner surface under the same illumination.
  rgb.push(value*(inside?.89:1.34),value*(inside?.74:1.01),value*(inside?.82:1.116),1);
  return i;
 };
 const quad=(a:number,b:number,c:number,d:number,flip=false)=>{
  if(flip)index.push(a,c,b,a,d,c);else index.push(a,b,c,a,c,d);
 };
 function sheet(inside:boolean){
  const ring:number[][]=[];
  const pole=(i:number,sign:number)=>{
   const v=new V().fromBufferAttribute(p,i);
   if(inside)v.x+=sign*.58;
   return point(v,c.getX(i),inside);
  };
  const front=pole(0,1);
  const v=new V(),w=new V(),center=new V();
  let previous:number[]=[];
  for(let step=4;step<=87*4;step+=step>=38*4&&step<44*4?1:4){
   const k=step/4,j=Math.floor(k),q=k-j;
   function load(a:number){
    const i=sourceIndex(j,a);
    v.fromBufferAttribute(p,i);
    if(q)v.lerp(w.fromBufferAttribute(p,i+sides),q);
   }
   center.set(0,0,0);
   for(let a=0;a<sides;a++){load(a);center.add(v)}
   center.multiplyScalar(1/sides);
   const x=center.x,waist=1-smooth(abs(x+36),.87,5.24);
   const row:number[]=[];
   for(let a=0;a<sides;a++){
    // Remove a patch from BOTH sheets for the existing duct seat.
    if(k>44&&k<48&&a>11&&a<17){row.push(-1);continue}
    load(a);
    const angle=a*2*PI/sides;
    v.y=lerp(v.y,center.y+1.87*cos(angle),waist);
    v.z=lerp(v.z,2.13*sin(angle),waist);
    // Small dorsal impression below the paired kidney lobes.
    const recess=exp(-(((x+66.6)/6.5)**2+((v.z+2.23)/3.72)**2));
    v.y-=1.02*recess*smooth(v.y,6.8,9.52);
    if(inside){
     const fold=cos(5*angle+.135*x)+.37*sin(8*angle-.23*x);
     const width=.635-.19*waist+.046*fold;
     const d=Math.hypot(v.y-center.y,v.z-center.z);
     v.lerp(center,width/Math.max(d,1.86));
     v.x+=.58*(1-smooth(x,-94,-87)-smooth(x,26,33));
    }
    const i=sourceIndex(j,a),shade=q?lerp(c.getX(i),c.getX(i+sides),q):c.getX(i);
    row.push(point(v,shade*(1-.052*waist),inside));
   }
   if(!q)ring[j]=row;
   for(let a=0;a<sides;a++){
    const b=(a+1)%sides;
    if(k===1){
     if(inside)index.push(front,row[a],row[b]);else index.push(front,row[b],row[a]);
    }else if(!(k>44&&k<=48&&a>=11&&a<17)){
     quad(previous[a],previous[b],row[b],row[a],inside);
    }
   }
   previous=row;
  }
  const back=pole(p.count-1,-1);
  for(let a=0;a<sides;a++){
   const b=(a+1)%sides;
   if(inside)index.push(previous[b],previous[a],back);else index.push(previous[a],previous[b],back);
  }
  const edge:number[]=[];
  for(let a=11;a<17;a++)edge.push(ring[44][a]);
  for(let k=44;k<48;k++)edge.push(ring[k][17]);
  for(let a=17;a>11;a--)edge.push(ring[48][a]);
  for(let k=48;k>44;k--)edge.push(ring[k][11]);
  return edge;
 }
 const outside=sheet(false),inside=sheet(true);
 const read=(i:number)=>new V().fromArray(xyz,i*3);
 // Reuse the posed duct's two proximal rings. Each polygon side has
 // two boundary samples. The duct stays a separate, removable object.
 const sweep=(row:number)=>Array.from({length:20},(_,j)=>{
  const a=j>>1;
  return new V().fromBufferAttribute(tube,tubeIndex(row,a))
   .lerp(new V().fromBufferAttribute(tube,tubeIndex(row,a+1)),(j%2)*.5);
 });
 const root=sweep(0),next=sweep(1);
 const center=(ring:T.Vector3[])=>ring.reduce((sum,v)=>sum.add(v),new V()).multiplyScalar(.05);
 const c0=center(root),c1=center(next);
 // The duct enters at an angle. Fit the rolled rim to the point where
 // each generator of the existing duct crosses the original wall.
 const a=new V(),b=new V(),d=new V(),e=new V(),hit=new V();
 const depth=root.map((v,i)=>{
  const ray=new T.Ray(v,next[i].clone().sub(v));
  for(let k=44;k<48;k++)for(let j=11;j<17;j++){
   const p0=sourceIndex(k,j);
   a.fromBufferAttribute(p,p0);b.fromBufferAttribute(p,p0+1);
   d.fromBufferAttribute(p,p0+sides+1);e.fromBufferAttribute(p,p0+sides);
   if(ray.intersectTriangle(a,b,d,false,hit)||ray.intersectTriangle(a,d,e,false,hit))
    return hit.distanceTo(v)/ray.direction.length();
  }
  return NaN;
 });
 if(!depth.every(t=>t>.2&&t<.92))return;
 function collar(offset:number,r:number){
  return root.map((v,i)=>{
   const t=depth[i]+offset;
   return v.clone().lerp(next[i],t).lerp(c0.clone().lerp(c1,t),1-r);
  });
 }
 const lip=collar(.054,1.068),lining=collar(-.235,1.058);
 let phase=0,min=Infinity;
 for(let k=0;k<20;k++){
  const cost=outside.reduce((s,i,j)=>s+read(i).distanceToSquared(lip[(j+k)%20]),0);
  if(cost<min){min=cost;phase=k}
 }
 const rim=(pts:T.Vector3[],value:number,inner:boolean)=>
  pts.map((_,i)=>point(pts[(i+phase)%20],value,inner));
 const join=(a:number[],b:number[])=>{
  for(let k=0;k<20;k++){const l=(k+1)%20;quad(a[k],a[l],b[l],b[k])}
 };
 const rims=[outside,rim(collar(-.046,1.55),.455,false),rim(collar(.098,1.22),.525,false),
  rim(lip,.497,false),rim(lining,.45,true),rim(collar(-.354,1.19),.459,true),
  rim(collar(-.382,1.52),.46,true),inside];
 for(let i=1;i<rims.length;i++)join(rims[i-1],rims[i]);

 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 g.setAttribute("color",new T.Uint8BufferAttribute(rgb.map(x=>Math.round(255*Math.min(1,x))),4,true));
 g.setIndex(index);g.computeVertexNormals();
 g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}


// Leave both ends at their source joints. The oesophageal bend passes
// above the gut rather than through the lumen. Indices and offsets refer
// to the matched 36 x 10 swept rings with a cap at each end.
function seatDuct(g:T.BufferGeometry){
 const {position:p,normal:n}=g.attributes;
 for(let row=26;row<=34;row++){
  const a=smooth(row,25,33)*(1-smooth(row,33,35));
  for(let i=tubeIndex(row,0);i<tubeIndex(row+1,0);i++){
   p.setXYZ(i,p.getX(i),p.getY(i)+2.21*a,p.getZ(i)+2.46*a);
  }
 }
 const old=n.array.slice(0,3*tubeIndex(25,0));
 g.computeVertexNormals();
 n.array.set(old);
 p.needsUpdate=true;n.needsUpdate=true;
 g.computeBoundingBox();g.computeBoundingSphere();
}

// v3 only. Chamber dimensions and wall thickness are illustrative model
// units. Both sides of the wall, the waist and the duct collar form one
// oriented closed mesh. Native section contours retain the central void.
export function carpBladder(surfaces:readonly Part[]){
 const item=surfaces.find(s=>s.id==="fish-bladder");
 const duct=surfaces.find(s=>s.id==="fish-duct")?.geometry;
 if(!item||!duct||!matches(item.geometry,2786,5568,1734206309)||!matches(duct,362,720,705130308))return false;
 const c=item.geometry.attributes.color;
 if(!c||c.itemSize!==4||c.count!==2786)return false;
 const result=hollow(item.geometry,duct);
 if(!result)return false;
 seatDuct(duct);
 item.geometry.dispose();item.geometry=result;
 return true;
}
