import * as T from "three";
import {cavityContours} from "./sectionGeometry";
import {heartVessels} from "./dissection";

export type SectionGrid={
 width:number;height:number;origin:T.Vector3;u:T.Vector3;v:T.Vector3;step:number;
};
type Crossing={x:number;direction:1|-1};
type Edge={a:T.Vector2;b:T.Vector2};

// The four epicardial meshes are separate from the myocardial wall. Some
// branches sink into its surface. A vessel's cross section may self-overlap
// or project outside the wall. Keep both original shells and the heart cap
// intact. Only tint the shared cap where a real cross section reaches it.
// This is a tissue interface, not a reconstruction of an internal lumen.
export function markVessels(meshes:Map<string,T.BufferGeometry>,plane:T.Plane){
 return (grid:SectionGrid,pixels:Uint8ClampedArray)=>{
   const body=meshes.get("heart");
   if(!body)return;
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
