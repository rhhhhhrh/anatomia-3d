import * as T from "three";

// After splitting the far cover and canal, only the first 20,630
// vertices are the stock torso. Its 191 rings have 108 sectors each.
// The negative-sine half descends to the outer surface. The other half
// folds back and forms the cavity. Ignore all scale caps and nostrils.
export type BodyPlate={map:T.DataTexture;frame:T.Vector4};

export function reversePlate(source:T.BufferGeometry):BodyPlate|undefined{
 const p=source.attributes.position,t=source.attributes.flankTissue,I=source.index?.array;
 if(!p||!t||!I||p.count!==34758||t.count!==p.count||I.length!==67876*3)return;
 // Folded and spread meshes use different outlet diagonals. Check
 // both post-separation index layouts before trusting sector identity.
 let signature=0x811c9dc5;
 for(let i=0;i<I.length;i++)signature=Math.imul(signature^I[i],16777619);
 if((signature>>>0)!==2700230515&&(signature>>>0)!==3879008771)return;
 const sector=(id:number)=>(id-1)%108;
 const at=(i:number)=>i>0&&i<20629;
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
 let n=0;
 for(let i=1;i<20629;i++)if(sector(i)<54&&t.getX(i)>.68){
  const x=p.getX(i),y=p.getY(i);
  xmin=Math.min(x,xmin);xmax=Math.max(x,xmax);ymin=Math.min(y,ymin);ymax=Math.max(y,ymax);
  n++;
 }
 if(n<1500||!(xmax>xmin&&ymax>ymin))return;
 const w=256,h=128,size=w*h,dx=(xmax-xmin)/(w-2),dy=(ymax-ymin)/(h-2);
 const left=xmin-dx,base=ymin-dy;
 const outer=new Float32Array(size).fill(Infinity),inner=new Float32Array(size).fill(Infinity);
 const projection=new Float32Array(size),support=new Float32Array(size);
 const {smoothstep}=T.MathUtils;
 const front=(i:number)=>sector(i)===0||sector(i)>=54;
 const back=(i:number)=>sector(i)<=54;
 for(let j=0;j<I.length;j+=3){
  const a=I[j],b=I[j+1],c=I[j+2];
  if(!at(a)||!at(b)||!at(c))continue;
  const face=front(a)&&front(b)&&front(c);
  if(!face&&!(back(a)&&back(b)&&back(c)))continue;
  const ta=t.getX(a),tb=t.getX(b),tc=t.getX(c);
  if(face?Math.min(ta,tb,tc)>.08:Math.max(ta,tb,tc)<.48)continue;
  const x=p.getX(a),y=p.getY(a),z=p.getZ(a);
  const ux=p.getX(b)-x,uy=p.getY(b)-y,uz=p.getZ(b)-z;
  const vx=p.getX(c)-x,vy=p.getY(c)-y,vz=p.getZ(c)-z;
  const det=ux*vy-uy*vx;
  if(face?det>=-1e-10:det<=1e-10)continue;
  const nz=Math.abs(det)/Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,det);
  if(nz<.24)continue;
  const x0=Math.max(0,Math.ceil((x+Math.min(0,ux,vx)-left)/dx-.50001));
  const x1=Math.min(w-1,Math.floor((x+Math.max(0,ux,vx)-left)/dx-.49999));
  const y0=Math.max(0,Math.ceil((y+Math.min(0,uy,vy)-base)/dy-.50001));
  const y1=Math.min(h-1,Math.floor((y+Math.max(0,uy,vy)-base)/dy-.49999));
  for(let row=y0;row<=y1;row++)for(let col=x0;col<=x1;col++){
   const X=left+(col+.5)*dx-x,Y=base+(row+.5)*dy-y;
   const u=(X*vy-Y*vx)/det,v=(ux*Y-uy*X)/det;
   if(Math.min(u,v,1-u-v)<-1e-6)continue;
   const k=row*w+col,h0=z+u*uz+v*vz,mask=ta+u*(tb-ta)+v*(tc-ta);
   if(face&&h0<outer[k]&&mask<.08){outer[k]=h0;projection[k]=nz}
   if(!face&&h0<inner[k]&&mask>.48){
    inner[k]=h0;support[k]=smoothstep(mask,.48,.92)*smoothstep(nz,.24,.64);
   }
  }
 }
 // A weighted vector is reconstructed once per fragment. No interpolated
 // skin across missing regions, and no use of a scale as the muscle edge.
 const bytes=new Uint16Array(size*4),encode=T.DataUtils.toHalfFloat;
 let valid=0;
 for(let i=0;i<size;i++){
  // A one-texel guard prevents texture clamping from spreading a
  // valid return across a missing region, the vent or the head.
  if(i<w||i>=size-w||!((i+1)%w)||!(i%w))continue;
  const d=(inner[i]-outer[i])*projection[i];
  if(!(Number.isFinite(d)&&d>1.04&&d<9.8))continue;
  let complete=true;
  for(let y=i-w;y<=i+w;y+=w)for(let j=y-1;j<=y+1;j++){
   if(!support[j]||!(projection[j]>.29)||
      Math.abs(inner[j]-inner[i])>2.19||Math.abs(outer[j]-outer[i])>2.19)
    complete=false;
  }
  if(!complete)continue;
  const weight=support[i]*smoothstep(projection[i],.29,.66)*smoothstep(d,1.04,2.04);
  if(weight<=.02)continue;
  bytes[4*i]=encode(outer[i]*weight);
  bytes[4*i+1]=encode(inner[i]*weight);
  bytes[4*i+2]=encode(projection[i]*weight);
  bytes[4*i+3]=encode(weight);
  valid++;
 }
 if(valid<size*.3)return;
 const map=new T.DataTexture(bytes,w,h,T.RGBAFormat,T.HalfFloatType);
 map.minFilter=map.magFilter=T.LinearFilter;
 map.generateMipmaps=false;map.needsUpdate=true;
 return {map,frame:new T.Vector4(left,base,1/(dx*w),1/(dy*h))};
}
