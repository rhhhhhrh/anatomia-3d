import * as T from "three";
import {owners,referenceWidth,type Plate} from "./carpContour";
import {settings} from "./CarpBenchView";
import type {Surface} from "./serialSection";

const {min,max,round,ceil,floor,abs}=Math;

const regions=new Map<string,number>([
 ["fish-body",1],["fish-wall",1],["fish-lateral",1],["fish-operculum",7],
 ["fish-tail",2],["fish-dorsal",3],["fish-anal",4],["fish-pectoral",6],["fish-pelvic",5],
 ["fish-eye",9],["fish-barbels",11],["fish-mouth",8]
]);

export const regionFor=(id:string)=>regions.get(id);

// The outlet in each body pose is bridged by its own triangulation.
// Positions are homologous, but a small ring may use different edges.
// Keep that rest topology for rasterising the opposite observation only.
// Do not replace the live index used by cuts or by the renderer.
const mateBody=new WeakMap<T.BufferGeometry,T.BufferAttribute>();
export function registerMateBody(g:T.BufferGeometry,index:T.BufferAttribute){
 mateBody.set(g,index);
}

// Fixed rest preparations. Their local coordinates, scale
// pattern and fin shape are fixed when the specimen is acquired. No
// photograph or comparison mode is selected from the live camera.
export function mountPlate(s:Plate){
 const [ox,oy,scale,roll,yaw,pitch,f]=settings[s],w=referenceWidth(s),h=w/2;
 const t=new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,-yaw,-roll,"ZXY"));
 t.scale(s==="reverse"?new T.Vector3(1,1,-1):new T.Vector3(-1,1,1));
 const basis=new T.Matrix3().setFromMatrix4(t);
 const point=new T.Vector3(w/2-ox,oy-h/2,f).applyMatrix3(basis.clone().transpose()).divideScalar(scale);
 t.scale(new T.Vector3(scale,scale,scale));t.setPosition(ox-w/2,h/2-oy,0);
 const uv=new T.Matrix4().set(1/w,0,-.5/f,.5, 0,-1/h,-.5/f,.5, 0,0,-1/f,1, 0,0,0,1).multiply(t);
 return {uv,point,basis};
}

// Reproject the intact, posed mesh once per plate. This tiny z-buffer
// belongs to the specimen, not the viewer. It remains fixed when a flap
// is lifted, the fish rotates or a piece is removed. In particular a ray
// that hit a barbel must not stamp its shadow onto the cheek behind it.
// RG = front depth in 1/100 of a model unit, B = mesh, A = skin weight.
function project(surfaces:readonly Surface[],take:Plate,output:Uint8Array,stride:number,top:number,mate=false){
 const w=referenceWidth(take),h=w/2;
 const D=new Float32Array(w*h);
 const {uv}=mountPlate(take);
 const subject=owners(new Uint8Array(w*h).fill(1),w,take);
 const params=settings[take],units=params[6]/params[2];
 const p=new T.Vector3();
 for(const {geometry:g,id,face} of surfaces){
  const zone=id&&regionFor(id);
  const attr=mate?g.attributes.carpMate:g.attributes.position;
  const tri=mate?mateBody.get(g)??g.index:g.index;
  if(!zone||face||!attr)continue;
  const xy=new Float64Array(3*attr.count);
  for(let i=0;i<attr.count;i++){
   p.fromBufferAttribute(attr,i).applyMatrix4(uv);
   const q=1/p.z;
   xy[3*i]=p.x*q*w-.5;xy[3*i+1]=p.y*q*h-.5;xy[3*i+2]=q;
  }
  for(let i=0;i<(tri?.count??attr.count);i+=3){
   const i0=3*(tri?.getX(i)??i),i1=3*(tri?.getX(i+1)??i+1),i2=3*(tri?.getX(i+2)??i+2);
   const x=xy[i0],y=xy[i0+1],x1=xy[i1],y1=xy[i1+1],x2=xy[i2],y2=xy[i2+1];
   const a=x1-x,b=x2-x,c=y1-y,e=y2-y,det=a*e-b*c;
   if(abs(det)<1e-10)continue;
   const left=max(0,ceil(min(x,x1,x2))),right=min(w-1,floor(max(x,x1,x2)));
   const start=max(0,ceil(min(y,y1,y2))),end=min(h-1,floor(max(y,y1,y2)));
   if(right<left||end<start)continue;
   const z=xy[i0+2],dz=xy[i1+2]-z,dq=xy[i2+2]-z;
   for(let v=start;v<=end;v++){
    const dy=v-y;
    for(let u=left;u<=right;u++){
     const dx=u-x,f=(dx*e-dy*b)/det,t=(dy*a-dx*c)/det;
     if(f<0||t<0||t+f>1)continue;
     // Reciprocal depth is affine in plate coordinates.
     const d=z+f*dz+t*dq,k=v*w+u;
     if(d<=D[k])continue;
     D[k]=d;output[4*((v+top)*stride+u)+2]=zone;
    }
   }
  }
 }
 // Label uncertainty is largest around paired fins. Both the marked
 // and projected margins bound the pigment observations on the trunk.
 // Taper over a few calibration samples, without changing geometry.
 const edge=new Uint8Array(subject.length).fill(254);
 const fin=(n:number)=>n===5||n===6;
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
  const mesh=output[4*((y+top)*stride+x)+2];
  if(fin(mesh)||fin(subject[k]))edge[k]=0;
 }
 for(let i=w+1;i<edge.length-w-1;i++)if(edge[i]){
  edge[i]=min(edge[i],edge[i-1]+3,edge[i-w]+3,edge[i-w-1]+4,edge[i-w+1]+4);
 }
 for(let i=edge.length-w-2;i>w;i--)if(edge[i]){
  edge[i]=min(edge[i],edge[i+1]+3,edge[i+w]+3,edge[i+w-1]+4,edge[i+w+1]+4);
 }
 for(let y=0,k=0;y<h;y++){
  let j=4*(y+top)*stride;
  for(let x=0;x<w;x++,k++,j+=4){
   if(!D[k])continue;
   const depth=round((1-1/D[k])*units*100)+32768;
   output[j]=depth>>>8;output[j+1]=depth&255;
   const span=take==="detail"?24:take==="reverse"?4:14;
   const protect=subject[k]===9||subject[k]>=2&&subject[k]<=4;
   output[j+3]=protect?0:round(255*T.MathUtils.smoothstep(edge[k],1,span));
  }
 }
}

export function restVisibility(surfaces:readonly Surface[],spread:boolean,reverse=false,arched=false){
 const wide=referenceWidth("broadside"),close=referenceWidth("detail");
 const w=spread?close:wide,rows=(wide+(spread?close:0))/2;
 const h=rows+(reverse?wide/2:0);
 const data=new Uint8Array(4*w*h);
 project(surfaces,"broadside",data,w,0,arched);
 if(spread)project(surfaces,"detail",data,w,wide/2);
 if(reverse)project(surfaces,"reverse",data,w,rows,!arched);
 const tex=new T.DataTexture(data,w,h);
 tex.flipY=false;tex.minFilter=T.NearestFilter;tex.magFilter=T.NearestFilter;
 tex.generateMipmaps=false;tex.needsUpdate=true;
 return tex;
}
