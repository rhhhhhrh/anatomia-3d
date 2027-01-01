import * as T from "three";
import type {CarpPixels} from "./carpRecords";
import {owners,referenceWidth,type FitTake} from "./carpContour";

const {min,max,sqrt,sin,cos,PI,floor,ceil}=Math;
const {clamp,lerp,smoothstep}=T.MathUtils;
type Profile=readonly [number,number,number,number,number][];
// Longitudinal sections in the camera calibration frame. The columns
// are X, dorsal limit, ventral limit, optical-axis centre and half-width.
// A photo does NOT measure the last two columns. The volume is a prior.
// In the close-up the peduncle recedes considerably from the lens.
const close:Profile=[
 [0,245,401,-485,46],[48,242,402,-447,46],[92,220,414,-407,55],
 [150,185,447,-356,69],[230,139,495,-300,88],[306,113,519,-235,104],
 [371,93,536,-197,118],[439,71,548,-149,124],[532,68,558,-91,128],
 [618,74,564,-47,125],[696,88,565,-2,117],[754,108,556,34,109],
 [802,139,545,61,101],[847,179,530,83,96],[909,219,528,115,89],
 [956,250,525,137,78],[995,280,522,156,69],[1020,302,523,168,59],
 [1043,343,504,178,54],[1062,356,470,185,46],[1091,377,448,194,32],
 [1103,391,440,197,23],[1116,418,432,202,3]
];
const broad:Profile=[
 [90,158,222,-24,13],[117,132,251,-19,24],[146,134,248,-17,26],
 [193,128,240,-13,27],[227,118,242,-10,30],[255,105,245,-8,34],
 [302,93,267,-6,41],[367,81,290,-4,53],[439,74,308,-1,68],
 [515,77,318,0,75],[602,68,345,2,77],[660,80,351,6,73],
 [697,89,354,10,69],[748,107,358,11,65],[796,128,351,15,59],
 [839,161,350,17,50],[879,205,352,18,39],[913,236,354,20,30],
 [935,269,342,21,21],[958,298,328,22,12],[967,308,322,22,3]
];
function station(shape:Profile,x:number){
 let i=0;
 while(i<shape.length-2&&shape[i+1][0]<x)i++;
 const a=shape[i],b=shape[i+1],t=clamp((x-a[0])/(b[0]-a[0]),0,1);
 return {hi:lerp(a[1],b[1],t),lo:lerp(a[2],b[2],t),origin:lerp(a[3],b[3],t),span:lerp(a[4],b[4],t)};
}
type Band={first:number;last:number;hi:Float32Array;lo:Float32Array};
function bands(width:number,height:number,mask:Uint8Array){
 const result=Array.from({length:13},():Band=>({first:width,last:-1,
  hi:new Float32Array(width).fill(height),lo:new Float32Array(width).fill(-1)}));
 for(let i=0;i<mask.length;i++){
  const key=mask[i];if(!key)continue;
  const x=i%width,y=floor(i/width),b=result[key];
  b.first=min(b.first,x);b.last=max(b.last,x);b.hi[x]=min(b.hi[x],y);b.lo[x]=y+1;
 }
 return result;
}


// Only the exposed crescent *behind* a raised plate needs an estimate.
// Extend each sample from the neighbouring body, never from the fin/eye
// covering it. This colour is a diffuse prior, not a measured observation.
function undercoat(image:CarpPixels,labels:Uint8Array,unit:number){
 const {width:w,height:h,data}=image;
 const jump=max(1,Math.round(unit));
 const directions=[[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1]];
 const record=new Map<number,number>();
 return (x:number,y:number)=>{
  const at=x+y*w;
  const cached=record.get(at);
  if(cached!==undefined)return cached;
  let r=0,g=0,b=0,sum=0;
  if(labels[at]===1)return (data[4*at]<<16)+(data[4*at+1]<<8)+data[4*at+2];
  for(const [dx,dy] of directions){
   for(let j=1;j<=185;j+=1+floor(j*.1)){
    const u=x+j*jump*dx,v=y+j*jump*dy;
    if(u<0||v<0||u>=w||v>=h)break;
    const k=u+v*w;
    if(labels[k]!==1)continue;
    const weight=1/(9+(dx*dx+dy*dy)*j*j);
    r+=weight*data[4*k];g+=weight*data[4*k+1];b+=weight*data[4*k+2];sum+=weight;
    break;
   }
  }
  const rgb=sum?(Math.round(r/sum)<<16)+(Math.round(g/sum)<<8)+Math.round(b/sum):0xc5ad88;
  record.set(at,rgb);
  return rgb;
 };
}

export type SurveyShell={
 geometry:T.BufferGeometry;
 labels:Uint8Array;
 lens:number;
 width:number;
 height:number;
 zones:number;
};

// A pinhole section has a closed ring, not a displaced billboard. The
// two end faces seal the volume. Near appendages have their own rings
// and optical offsets. Clip only the subpixel silhouette of each part
// with its fixed photographic matte. A pose never changes the chart.
export function reconstructCarp(image:CarpPixels,subject:Uint8Array,take:FitTake):SurveyShell{
 const {width:w,height:h,data}=image;
 const width=referenceWidth(take),unit=w/width,height=h/unit;
 if((take!=="detail"&&take!=="broadside")||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||
    w<1||h<1||subject.length!==w*h||data.length!==w*h*4)throw Error("Incorrect capture");
 const labels=owners(subject,w,take);
 const detail=take==="detail",shape=detail?close:broad;
 const lens=detail?2570:3240;
 const regions=bands(w,h,labels);
 const parts:{key:number;step:number;ring:number;count:number;first:number;last:number}[]=[];
 let vertices=0,faces=0;
 for(let key=1;key<regions.length;key++){
  const {first,last}=regions[key];
  if(last<=first)continue;
  const step=key===1?max(1,Math.round(1.37*unit)):key<8?ceil(unit):max(1,floor(.63*unit));
  const ring=key===1?224:key===7?90:key===9?64:key>9?30:48;
  const count=ceil((last+1-first)/step)+1;
  parts.push({key,step,ring,count,first,last});
  vertices+=count*ring+2;
  faces+=count*ring*2;
 }
 if(!parts.length||parts[0].key!==1)throw Error("Missing specimen");
 const xyz=new Float32Array(vertices*3),uvq=new Float32Array(vertices*4);
 const tri=new Uint32Array(faces*3);
 const hidden=new Uint8Array(vertices*4),coat=undercoat(image,labels,unit);
 let cursor=0,t=0;
 function sample(u:number,v:number,z:number,key:number){
  const k=cursor++;
  const q=(lens-z)/lens;
  xyz[k*3]=(u-width*.5)*q;xyz[k*3+1]=(height*.5-v)*q;xyz[k*3+2]=z;
  uvq[4*k]=u/width*q;uvq[4*k+1]=v/height*q;uvq[4*k+2]=q;uvq[4*k+3]=key;
  return k;
 }
 function brightness(x:number,y:number){
  const a=(clamp(y,0,h-1)*w+clamp(x,0,w-1))*4;
  return (.23*data[a]+.69*data[a+1]+.08*data[a+2])/255;
 }
 for(const {key,step,ring,count,first,last} of parts){
  const begin=cursor,region=regions[key];
  const size=detail?1:.57,scale=size*(key===1?1:key===6?1.75:.73);
  for(let i=0;i<count;i++){
   const x=min(first+i*step,last+1),u=x/unit;
   const ref=station(shape,u);
   const pad=max(1,step);
   let top=h,bottom=0;
   for(let j=max(first,x-pad);j<=min(last,x+pad);j++){
    top=min(top,region.hi[j]);bottom=max(bottom,region.lo[j]);
   }
   if(top>=bottom){top=region.hi[first];bottom=region.lo[first]}
   let high=(top-.36)/unit,low=(bottom+.36)/unit;
   if(key===1){high=min(high,ref.hi);low=max(low,ref.lo)}
   // Close the section at the measured silhouette. The small extra
   // width used for conservative rasterisation must not leave a second
   // mirror-bright outline behind the near flank as the camera tilts.
   let dorsal=high,ventral=low;
   if(key===1){
    const ix=clamp(x,0,w-1),px=region.hi[ix]/unit,py=region.lo[ix]/unit;
    if(px<py){
     dorsal=px;
     ventral=py;
     if(px-ref.hi>10)dorsal=ref.hi;
     if(ref.lo-py>10)ventral=ref.lo;
    }
   }
   const start=cursor;
   const taper=min(smoothstep(i,0,5),smoothstep(count-1-i,0,5));
   const face=key>=6;
   const endZ=key===1?ref.origin:face?ref.origin+ref.span*1.012:ref.origin;
   for(let j=0;j<ring;j++){
    const angle=j*2*PI/ring,ny=cos(angle),nz=sin(angle);
    const v=lerp(low,high,.5+.5*ny);
    const xi=clamp(floor(u*unit),0,w-1),yi=clamp(floor(v*unit),0,h-1);
    const d=max(1,Math.round(unit*2.54));
    const mean=.25*(brightness(xi-d,yi)+brightness(xi+d,yi)+brightness(xi,yi-d)+brightness(xi,yi+d));
    const relief=labels[yi*w+xi]===key?clamp((brightness(xi,yi)-mean)*2.46,-.52,.51):0;
    const rim=1-.24*(1-taper);
    let z=ref.origin;
    if(key===1){
     const elevation=(2*v-dorsal-ventral)/max(1,ventral-dorsal);
     const thickness=sqrt(max(.00012,1-elevation*elevation));
     const round=lerp(nz,Math.sign(nz)*thickness,smoothstep(Math.abs(ny),.72,.94));
     z+=round*(ref.span*(.995-.046*ny)+scale*relief);
     const c=coat(xi,yi);
     hidden[cursor*4]=c>>16;hidden[cursor*4+1]=c>>8;hidden[cursor*4+2]=c;
     hidden[cursor*4+3]=Math.round(255*clamp(.5+min(v-ref.hi,ref.lo-v)/3,0,1));
    }else if(key<6){
     const twist=key===2?8*sin(u*.043+v*.061):key===3?6*cos(u*.047+v*.081):-7;
     z+=scale*(twist+nz*(2.2+.22*sin(.49*u+.083*v)+.36*relief)*rim);
    }else{
     const elevation=(2*v-ref.hi-ref.lo)/max(1,ref.lo-ref.hi);
     const hull=ref.span*sqrt(max(.001,1-elevation*elevation));
     const dx=(u-first/unit)/((last-first)/unit),crown=sqrt(max(0,4*dx*(1-dx)));
     if(key===6){
      // Curled pectoral with free end, attached only at the root.
      z+=max(hull+5*size,ref.span*(.76+.31*(1-dx)))+size*(11*(1-dx)+nz*(4+relief));
     }else if(key===7){
      z+=hull+size*(2+nz*(4*crown+1+relief));
     }else if(key===8){
      z+=size*(11+nz*(19*crown+3+relief));
     }else if(key===9){
      z+=hull+size*(1.7+nz*(15*crown+.85+.21*relief));
     }else if(key===10){
      z+=hull+size*(2+nz*(5.4*crown+1.8+relief));
     }else{
      z+=max(ref.span*.86,hull+4*size)+size*(9+3.9*ny+2.7*nz);
     }
    }
    sample(u,v,z,key);
   }
   if(i>0)for(let j=0;j<ring;j++){
    const a=start+j,b=start+(j+1)%ring;
    // The first end cap contributes one extra vertex.
    const prev=ring+(i===1?1:0);
    tri[t++]=a-prev;tri[t++]=b-prev;tri[t++]=b;
    tri[t++]=a-prev;tri[t++]=b;tri[t++]=a;
   }
   if(i===0||i===count-1){
    const centre=sample(u,(high+low)*.5,endZ,key);
    for(let j=0;j<ring;j++){
     const a=start+j,b=start+(j+1)%ring;
     tri[t++]=centre;tri[t++]=i?a:b;tri[t++]=i?b:a;
    }
   }
  }
  if(cursor-begin!==ring*count+2)throw Error("Unfinished optical section");
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.BufferAttribute(xyz,3));
 g.setAttribute("sourceRay",new T.BufferAttribute(uvq,4));
 g.setAttribute("sheltered",new T.BufferAttribute(hidden,4,true));
 g.setIndex(new T.BufferAttribute(tri,1));
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
 return {geometry:g,labels,lens,width,height,zones:parts.length};
}
