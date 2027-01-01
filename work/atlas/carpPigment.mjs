// Inverse texture mapping in the rest frame of the mounted carp.
// The two fixed cameras are used *at bake time*. The live surface has
// no access to a camera image or to the third, independent photograph.
import {require as readTypeScript} from "tsx/cjs/api";
import {body} from "./fishBody.mjs";
import {mix,smooth,profile} from "./fishGeometry.mjs";
const {muzzle}=readTypeScript("../../app/atlas/porcine/carpJaw.ts",import.meta.url);
const {rostrum,surveyPoint}=readTypeScript("../../app/atlas/porcine/carpFit.ts",import.meta.url);
const {settings}=readTypeScript("../../app/atlas/porcine/CarpBenchView.ts",import.meta.url);
const {owners}=readTypeScript("../../app/atlas/porcine/carpContour.ts",import.meta.url);
const {sin,cos,abs,sqrt,min,max,floor}=Math;

// At the margin of a measured patch blend over several pixels. In
// particular, do not transfer an eye to the cheek, or a resting fin,
// shadow or white paper to the pigment field beneath a moving limb.
function distance(image,kind,w,h,part){
 const labels=owners(new Uint8Array(w*h).fill(1),w,kind);
 const values=new Uint8Array(w*h),{width,height,data}=image,step=width/w;
 for(let i=0;i<values.length;i++)values[i]=(part?labels[i]===part:labels[i]===1||labels[i]===7)?128:0;
 for(let y=0;y<height;y++){
  const offset=w*floor(y/step);
  for(let x=0,j=y*width*3;x<width;x++,j+=3){
   const p=offset+floor(x/step);
   if(!values[p])continue;
   const r=data[j],g=data[j+1],b=data[j+2];
   const hi=max(r,g,b),low=min(r,g,b);
   if(low>234||hi>176&&hi-low<9||x===0||y===0||x===width-1||y===height-1)values[p]=0;
  }
 }
 for(let i=w+1;i<w*h-w-1;i++)if(values[i]){
  values[i]=min(values[i],values[i-1]+3,values[i-w]+3,values[i-w-1]+4,values[i-w+1]+4);
 }
 for(let i=w*h-w-2;i>w;i--)if(values[i]){
  values[i]=min(values[i],values[i+1]+3,values[i+w]+3,values[i+w-1]+4,values[i+w+1]+4);
 }
 return (u,v)=>{
  const x=floor(u-.5),y=floor(v-.5);
  if(x<0||y<0||x>=w-1||y>=h-1)return 0;
  const i=y*w+x,a=u-.5-x,b=v-.5-y;
  return mix(mix(values[i],values[i+1],a),mix(values[i+w],values[i+w+1],a),b)/3;
 };
}

export function camera(kind,plate,sample,part=0){
 const w=kind==="detail"?1300:1024,h=w/2;
 const distanceToEdge=plate?distance(plate,kind,w,h,part):null;
 const [ox,oy,s,r,y,p,lens]=settings[kind];
 const cr=cos(r),sr=sin(r),cy=cos(y),sy=sin(y),cp=cos(p),sp=sin(p);
 return (x,y,z)=>{
  const a=-x*cy-z*sy,b=z*cy-x*sy,c=cp*y-sp*b,d=b*cp+y*sp;
  const q=1-s*d/lens;
  const u=(s*(a*cr+c*sr)+ox-w/2)/q+w/2,v=(s*(a*sr-c*cr)+oy-h/2)/q+h/2;
  if(!distanceToEdge)return [u,v];
  const distance=distanceToEdge(u,v);
  if(distance<.65)return;
  const span=kind==="detail"?8.6:4.1;
  const t=smooth((distance-.65)/(part?.68*span:span));
  return {colour:sample(u,v),t};
 };
}

export function registerMaterial(detail,profile,photo,wide){
 const close=camera("detail",detail,photo),side=camera("broadside",profile,wide);
 const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
 return (x,y,fallback,head=false)=>{
  const [top,low,w]=body(x);
  const h=(2*y-top-low)/(top-low||1);
  if(x< -178||x>120||abs(h)>=.999)return fallback;
  // Use one smooth longitudinal section for both the scales and their
  // backing, preventing discontinuities at overlapping plate boundaries.
  const breadth=w*sqrt(1-h*h),z=breadth+.62*smooth((x+113)/17);
  const [tx,ty,tz]=x< -151?rostrum(x,y,z):[x,y,z];
  const [px,py,pz]=surveyPoint(tx,ty,tz);
  const a=close(px,py,pz),b=x>26?side(px,py,pz):undefined;
  const taper=smooth((x-42)/24);
  let tone=fallback;
  if(a&&taper<1)tone=blend(tone,a.colour,a.t*(1-taper));
  if(b)tone=blend(tone,b.colour,b.t*taper);
  const grazing=1-smooth((abs(h)-.92)/.079);
  const snout=smooth((x+178)/9);
  const attachment=head?1-.84*smooth((x+147)/10)*(1-smooth((x+116)/16)):1;
  const capture=blend(fallback,tone,.991*grazing*snout*attachment);
  // The spread pectoral in the close exposure casts a long dark
  // wedge over the belly. It must not remain on the abdomen when
  // the physical fin turns or is lifted. Borrow visible neighbouring
  // scales and blend to the same pale meridian on the two charts.
  const zone=smooth((x+119)/18)*(1-smooth((x+78)/18));
  const under=zone*smooth((-h-.54)/.309);
  if(under<=0)return capture;
  const u=336-3.43*(x+100)+13.6*h*h;
  const floor=313+min(207,.45*u+38);
  const arc=photo(u,301+(floor-301)*min(.958,-h));
  const remote=blend(arc,[238,215,179],.236+.516*smooth((-h-.72)/.26));
  return blend(capture,remote,under);
 };
}

// The snout turns through the lips and into the oral recess. Position
// alone is multivalued there. Unwrap it by ring and angle on its own
// island, so the tip does not compress an entire crop into a blue band.
const horizon=profile([[912,219],[955,246],[988,267],[1019,290],[1037,317],[1050,345],
 [1074,362],[1093,380],[1106,394],[1110,404]]);
export function faceCharts(photo){
 const project=camera("detail");
 const primary=(k,j)=>{
  const x=-185+309*(.5-.5*cos(Math.PI*k/192));
  const [hi,lo,r]=body(x),a=j*Math.PI/54;
  const raw=rostrum(x,mix(lo,hi,.5+.5*cos(a)),r*sin(a));
  const [u,v,z]=muzzle(1+(k-1)*108+j,...raw);
  return project(...surveyPoint(u,v,z));
 };
 const grid=Array.from({length:53},(_,r)=>Array.from({length:55},(_,j)=>primary(r+10,j)));
 const projectGrid=(k,row)=>{
  const a=max(0,min(51.999,k-10)),b=max(0,min(53.999,row));
  const i=floor(a),j=floor(b);
  const line=(l,p)=>mix(grid[l][j][p],grid[l][j+1][p],b-j);
  const along=p=>mix(line(i,p),line(i+1,p),a-i);
  return [along(0),along(1)];
 };
 const snout=(k,t)=>{
  const [u,v]=projectGrid(k,t*54);
  const rim=1-smooth((k-13)/14);
  const x=min(1103,u+23*rim*(1-smooth((t-.08)/.37)));
  const y=max(v+8*rim,horizon(x)[0]+7);
  const top=photo(x,min(y,422+.41*(1099-x)));
  const cheek=photo(977-(v-432)*.51+1.45*(k-18),421+(v-433)*.82);
  const lip=smooth((y-411-.36*(1090-x))/22);
  const jaw=smooth((t-.39)*4);
  return top.map((channel,n)=>mix(channel,cheek[n],max(lip,jaw)));
 };
 // Unwrap arc length across the crown. Side projection alone has
 // zero height derivative at the upper pole and leaves a comb of
 // stretched highlights on the forehead seen from above.
 const margin=[];
 for(let col=686;col<=1036;col++){
  let row=65;
  while(row<335&&min(...photo(col,row))>201)row++;
  margin.push(row);
 }
 const edge=margin.map((_,i)=>[-2,-1,0,1,2].reduce((q,k)=>q+.2*margin[max(0,min(i+k,margin.length-1))],0));
 const crown=(k,j)=>{
  const [u,v]=projectGrid(k,j);
  const a=max(0,min(edge.length-1.001,u-686)),i=floor(a);
  const top=mix(edge[i],edge[i+1],a-i);
  const uv=max(v,top+5.5);
  const y=mix(top+7+2.76*j,uv, smooth((j-1)/8));
  const gloss=1-.142*(1-smooth(j/9));
  return photo(u,y).map(c=>c*gloss);
 };
 return {snout,crown};
}
