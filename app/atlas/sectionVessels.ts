import * as T from "three";
import {cavityContours} from "./sectionGeometry";
import {heartCavities,heartVessels} from "./dissection";

export type SectionGrid={
 width:number;height:number;origin:T.Vector3;u:T.Vector3;v:T.Vector3;step:number;
};
type Crossing={x:number;direction:1|-1};
type Edge={a:T.Vector2;b:T.Vector2};

// The material boundary comes from the new wall itself. Intersect each
// valve-bearing triangle with the same plane as the cap, interpolate the
// insert fraction on both crossed edges and feather into the muscle. A
// cord seen end-on has a pale centre; an intact cord behind the plane
// cannot leave a mark. The cap mesh alone determines visible coverage.
function cutLeaflets(meshes:Map<string,T.BufferGeometry>,plane:T.Plane,grid:SectionGrid,pixels:Uint8ClampedArray){
 const {width,height,step,origin,u,v}=grid;
 const inv=1/(step*step),reach=1.54/step+.38,margin=Math.ceil(reach);
 const from=new T.Vector3(),to=new T.Vector3(),point=new T.Vector3();
 let coverage:Float32Array|undefined;
 const distances=new Float64Array(3);
 const corners=new Uint32Array(3);
 for(const id of heartCavities){
  const lining=meshes.get(id),seat=lining?.attributes.valveSeat;
  if(!lining?.index||!seat)continue;
  const {index,attributes:{position:p}}=lining;
  for(let j=0;j<index.count;j+=3){
   const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
   if(!(seat.getX(a)||seat.getX(b)||seat.getX(c)))continue;
   corners[0]=a;corners[1]=b;corners[2]=c;
   for(let k=0;k<3;k++)distances[k]=plane.distanceToPoint(point.fromBufferAttribute(p,corners[k]));
   let ax=0,ay=0,wa=-1;
   for(let k=0;k<3;k++){
    const next=(k+1)%3,i=corners[k],h=corners[next],d=distances[k],e=distances[next];
    if((d<0)===(e<0))continue;
    const t=d/(d-e),w=seat.getX(i)*(1-t)+seat.getX(h)*t;
    point.lerpVectors(from.fromBufferAttribute(p,i),to.fromBufferAttribute(p,h),t).sub(origin);
    const bx=point.dot(u)*inv,by=point.dot(v)*inv;
    if(wa<0){ax=bx;ay=by;wa=w;continue}
    if(!coverage)coverage=new Float32Array(width*height);
    const dx=bx-ax,dy=by-ay,r2=Math.max(1e-9,dx*dx+dy*dy);
    const x0=Math.max(0,Math.floor(Math.min(ax,bx))-margin),x1=Math.min(width-1,Math.ceil(Math.max(ax,bx))+margin);
    const y0=Math.max(0,Math.floor(Math.min(ay,by))-margin),y1=Math.min(height-1,Math.ceil(Math.max(ay,by))+margin);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     const s=T.MathUtils.clamp(((x-ax)*dx+(y-ay)*dy)/r2,0,1);
     const offset=(x-ax-s*dx)**2+(y-ay-s*dy)**2;
     const q=(wa+s*(w-wa))*(1-T.MathUtils.smoothstep(offset,.11*reach*reach,reach*reach));
     const spot=x+width*y;
     if(coverage[spot]<q)coverage[spot]=q;
    }
    break;
   }
  }
 }
 if(!coverage)return;
 for(let i=0;i<coverage.length;i++){
  if(!coverage[i])continue;
  const k=4*i,f=.92*coverage[i],shade=.22*(pixels[k]-145)+.1*(pixels[k+3]-128);
  pixels[k]+=f*(213+shade-pixels[k]);
  pixels[k+1]+=f*(153+shade-pixels[k+1]);
  pixels[k+2]+=f*(129+shade-pixels[k+2]);
  pixels[k+3]+=f*.74*(129-pixels[k+3]);
 }
}

// The four epicardial meshes are separate from the myocardial wall. Some
// branches sink into its surface. A vessel's cross section may self-overlap
// or project outside the wall. Keep both original shells and the heart cap
// intact. Only tint the shared cap where a real cross section reaches it.
// Exposed wall segments are modelled separately in vesselMouth.
export function markVessels(meshes:Map<string,T.BufferGeometry>,plane:T.Plane){
 return (grid:SectionGrid,pixels:Uint8ClampedArray)=>{
   const body=meshes.get("heart");
   if(!body)return;
   cutLeaflets(meshes,plane,grid,pixels);
   const {width:w,height:h,origin,u,v,step}=grid;
   const doubled=2*h;
   const scratch=new T.Vector3();
   const ids=heartVessels.filter(id=>meshes.has(id));
   if(!ids.length)return;
   // Share one traversal of the heart. Isolate a defective branch if its
   // topology prevents the batch from returning closed contours.
   const batch=cavityContours(body,plane,ids.map(id=>meshes.get(id)!));
   const reach=Math.max(1,Math.min(7,Math.round(.29/step)));
   for(const [i,id] of ids.entries()){
     const result=batch??cavityContours(body,plane,[meshes.get(id)!]);
     const segments=result?.contours[batch?i+1:1];
     if(!result||!segments?.length)continue;
     const {slice}=result;
     const project=(p:T.Vector2)=>{
       scratch.copy(slice.origin).addScaledVector(slice.u,p.x).addScaledVector(slice.v,p.y).sub(origin);
       return new T.Vector2(scratch.dot(u)/(step*step),scratch.dot(v)/(step*step));
     };
     const edges:Edge[]=segments.map(([a,b])=>({a:project(a),b:project(b)}));
     const rows=new Map<number,Crossing[]>();
     for(const {a,b} of edges){
       if(a.y===b.y)continue;
       const y0=Math.max(0,Math.ceil(2*Math.min(a.y,b.y)+.5));
       const y1=Math.min(doubled,Math.ceil(2*Math.max(a.y,b.y)+.5));
       for(let row=y0;row<y1;row++){
         const scan=row*.5-.25;
         const x=a.x+(b.x-a.x)*((scan-a.y)/(b.y-a.y));
         const bucket=rows.get(row)??[];
         bucket.push({x,direction:b.y>a.y?1:-1});
         rows.set(row,bucket);
       }
     }
     const coverage=new Map<number,number>();
     for(const [row,crossings] of rows){
       crossings.sort((a,b)=>a.x-b.x);
       let winding=0,start=0;
       for(const event of crossings){
         if(!winding)start=event.x;
         winding+=event.direction;
         if(winding||event.x<=start)continue;
         const end=Math.min(w-1,Math.floor(event.x+.5));
         for(let x=Math.max(0,Math.ceil(start-.5));x<=end;x++){
           const span=Math.min(x+.5,event.x)-Math.max(x-.5,start);
           const key=(row>>1)*w+x;
           if(span>0)coverage.set(key,(coverage.get(key)??0)+span*.5);
         }
       }
     }
     const vein=id==="coronary-sinus"||id==="marginal-vein";
     for(const [i,weight] of coverage){
       const x=i%w;
       const centre=Math.min(1,weight);
       // A thin rim follows the data. Its width is defined in rest space
       // and is antialiased when a vessel is smaller than a texel.
       const inner=x<reach||x+reach>=w?0:Math.min(coverage.get(i-reach)??0,coverage.get(i+reach)??0,
         coverage.get(i-w*reach)??0,coverage.get(i+w*reach)??0);
       const edge=1-Math.min(1,inner);
       const k=i*4;
       const shade=(pixels[k]+pixels[k+1]+pixels[k+2])/3-88;
       const mix=(after:number,channel:number,t:number)=>{
         pixels[k+channel]+=(after-pixels[k+channel])*t*centre;
       };
       mix((vein?70:127)+shade*.19+50*edge,0,.88);
       mix((vein?53:34)+shade*.15+40*edge,1,.9);
       mix((vein?65:25)+shade*.11+27*edge,2,.85);
       mix(98+46*edge,3,.84);
     }
   }
 };
}
