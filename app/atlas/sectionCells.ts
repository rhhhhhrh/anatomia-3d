import * as T from "three";
import {sectionProjection,type SectionTexture} from "./sectionTissue";

// A Cartesian lattice in the specimen, with a narrow safety band at each
// real edge. A cell may become volumetric only if the *whole square* belongs
// to the cut and both pieces contain enough material underneath it.
type Face=Float64Array;
type Visitor=(cell:number,poly:Face,count:number)=>void;

function clip(src:Face,n:number,dst:Face,axis:0|1,value:number,positive:boolean){
 let out=0;
 for(let j=n-3,i=0;i<n;j=i,i+=3){
   const a=src[j+axis]-value,b=src[i+axis]-value;
   if(a*b<0){
     const f=a/(a-b);
     dst[out++]=axis===0?value:src[j]+f*(src[i]-src[j]);
     dst[out++]=axis===1?value:src[j+1]+f*(src[i+1]-src[j+1]);
     dst[out++]=src[j+2]+f*(src[i+2]-src[j+2]);
   }
   if(positive?b>=0:b<=0){
     dst[out++]=src[i];dst[out++]=src[i+1];dst[out++]=src[i+2];
   }
 }
 return out;
}

// Clip in rows first. A triangle from the ventricular sweep can be almost
// horizontal and hundreds of cells long. Bounding-box rasterization would
// also miss near-vertical walls when asking a single ray at the cell centre.
function visit(xyz:Face,index:T.TypedArray|undefined,w:number,h:number,emit:Visitor,options:{
  // Discard triangles outside a symmetric slab of this half-depth.
  slab?:number;skip?:Uint8Array;
}={}){
 const {slab=Infinity,skip}=options;
 const tri=new Float64Array(9),a=new Float64Array(30),row=new Float64Array(30),cell=new Float64Array(30);
 const size=index?.length??xyz.length/3;
 for(let f=0;f<size;f+=3){
   for(let j=0;j<3;j++){
     const k=(index?index[f+j]:f+j)*3;
     tri[3*j]=xyz[k];tri[3*j+1]=xyz[k+1];tri[3*j+2]=xyz[k+2];
   }
   if(Math.min(tri[2],tri[5],tri[8])>slab||Math.max(tri[2],tri[5],tri[8])< -slab)continue;
   const top=Math.max(0,Math.floor(Math.min(tri[1],tri[4],tri[7])));
   const end=Math.min(h-1,Math.floor(Math.max(tri[1],tri[4],tri[7])));
   // Conservative row rejection for small triangles only. Expand the
   // interval for round-off in both clipping passes and avoid quadratic
   // scans of the bounding box of a long, thin diagonal.
   const left=Math.min(tri[0],tri[3],tri[6]),right=Math.max(tri[0],tri[3],tri[6]);
   const pad=32*Number.EPSILON*Math.max(1,-left,right);
   const first=Math.max(0,Math.floor(left-pad));
   const last=Math.min(w-1,Math.floor(right+pad));
   for(let y=top;y<=end;y++){
     if(skip&&last-first<12){
       let x=first;
       while(x<=last&&skip[x+w*y])x++;
       if(x>last)continue;
     }
     const n=clip(a,clip(tri,9,a,1,y,true),row,1,y+1,false);
     if(!n)continue;
     let lo=Infinity,hi=-Infinity;
     for(let k=0;k<n;k+=3){lo=Math.min(lo,row[k]);hi=Math.max(hi,row[k])}
     const right=Math.min(w-1,Math.floor(hi));
     for(let x=Math.max(0,Math.floor(lo));x<=right;x++){
       const j=x+w*y;
       if(skip?.[j])continue;
       const count=clip(a,clip(row,n,a,0,x,true),cell,0,x+1,false);
       if(count)emit(j,cell,count);
     }
   }
 }
}

export type CutCells=NonNullable<ReturnType<typeof cutCells>>;
export function cutCells(cap:T.BufferGeometry,tissue:SectionTexture,plane:T.Plane,
 shells:T.BufferGeometry[],budget:number){
 const {width,height}=tissue;
 const chart=sectionProjection(cap,Math.max(width,height));
 if(!chart||chart.width!==width||chart.height!==height)return;
 const {step}=chart;
 const tile=Math.max(.8,Math.sqrt(width*height/budget),Math.max(width,height)/520);
 const pitch=tile*step,cols=Math.ceil(width/tile),rows=Math.ceil(height/tile);
 const u=chart.u.clone().projectOnPlane(plane.normal).setLength(pitch);
 const v=chart.v.clone().projectOnPlane(plane.normal).setLength(pitch);
 const origin=chart.origin.clone().addScaledVector(chart.u,-.5).addScaledVector(chart.v,-.5);
 const inward=plane.normal.clone().normalize();
 const handed=new T.Vector3().crossVectors(u,v).dot(inward)>0?1:-1;
 const uv=cap.getAttribute("uv"),idx=cap.index?.array;
 const data=new Float64Array(uv.count*3);
 for(let i=0;i<uv.count;i++){
   data[3*i]=uv.getX(i)*width/tile;data[3*i+1]=uv.getY(i)*height/tile;
 }
 const area=new Float64Array(cols*rows);
 visit(data,idx,cols,rows,(cell,p,n)=>{
   let twice=0;
   for(let i=6;i<n;i+=3)twice+=(p[i-3]-p[0])*(p[i+1]-p[1])-(p[i-2]-p[1])*(p[i]-p[0]);
   area[cell]+=.5*Math.abs(twice);
 });
 // The minimum depth over every clipped triangle bounds the *entire* cell,
 // even for a re-entrant surface, isolated island, or narrow chamber mouth.
 const space=new Float32Array(area.length).fill(Infinity);
 // Only complete cells can ever read a clearance value. Once the
 // minimum reaches the existing rejection threshold, further shell
 // intersections cannot make this cell eligible again.
 const skip=new Uint8Array(area.length);
 for(let i=0;i<area.length;i++)if(Math.abs(area[i]-1)>=.00005)skip[i]=1;
 const q=new T.Vector3(),reciprocal=1/(pitch*pitch);
 for(const shell of shells){
   const position=shell.getAttribute("position");
   const coords=new Float64Array(position.count*3);
   for(let i=0;i<position.count;i++){
     q.fromBufferAttribute(position,i);
     coords[i*3+2]=plane.distanceToPoint(q);
     q.sub(origin);
     coords[i*3]=q.dot(u)*reciprocal;coords[i*3+1]=q.dot(v)*reciprocal;
   }
   visit(coords,shell.index?.array,cols,rows,(cell,p,n)=>{
     let min=Infinity,max=-Infinity;
     for(let k=2;k<n;k+=3){min=Math.min(min,p[k]);max=Math.max(max,p[k])}
     space[cell]=Math.min(space[cell],Math.max(0,min,-max));
     if(space[cell]<=.0006)skip[cell]=1;
   },{slab:pitch*15,skip});
 }
 const solid=new Uint8Array(area.length);
 let count=0;
 for(let i=0;i<area.length;i++){
   if(Math.abs(area[i]-1)<.00005&&space[i]>.0006){solid[i]=1;count++}
 }
 if(!count)return;
 const stride=cols+1,span=stride*(rows+1),clearance=new Float32Array(span);
 for(let y=1;y<rows;y++)for(let x=1;x<cols;x++){
   const a=x+y*cols,b=a-cols;
   if(solid[a]&&solid[b]&&solid[a-1]&&solid[b-1]){
     clearance[x+stride*y]=Math.min(space[a],space[b],space[a-1],space[b-1]);
   }
 }
 return {cols,rows,stride,solid,clearance,span,pitch,tile,origin,u,v,inward,handed,plane,
    margin:(emit:Visitor)=>visit(data,idx,cols,rows,emit,{skip:solid})};
}
