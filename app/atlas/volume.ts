// Periodic volume fields. Local positions remain attached to a moving bone,
// even when a different model is loaded or the viewpoint is inverted.
let cached:Uint8Array<ArrayBuffer>|undefined;
export const grainSize=64;
export function surfaceVolume(){
 if(cached)return cached;
 const N=grainSize,M=N*N*N,bytes=new Uint8Array(M*4);
 let seed=0xd59b87;
 const random=()=>{
   seed=(Math.imul(1664525,seed)+1013904223)>>>0;
   return seed/4294967296;
 };
 function layer(stride:number,channel:number,gain:number){
  const n=stride,d=n*n,a=Float32Array.from({length:d*n},()=>random());
  const ramp=Float32Array.from({length:N},(_,i)=>{const v=i*n/N%1;return v*v*(3-2*v)});
  let k=channel;
  for(let z=0;z<N;z++){
   const i=Math.floor(z*n/N),z0=i*d,z1=(i+1)%n*d,fz=ramp[z];
   for(let y=0;y<N;y++){
    const j=Math.floor(y*n/N),y0=j*n,y1=(j+1)%n*n,fy=ramp[y];
    const a0=z0+y0,a1=z0+y1,a2=z1+y0,a3=z1+y1;
    for(let x=0;x<N;x++,k+=4){
     const l=Math.floor(x*n/N),h=(l+1)%n,fx=ramp[x];
     const m=(a[a0+l]*(1-fx)+a[a0+h]*fx)*(1-fy)+(a[a1+l]*(1-fx)+a[a1+h]*fx)*fy;
     const b=(a[a2+l]*(1-fx)+a[a2+h]*fx)*(1-fy)+(a[a3+l]*(1-fx)+a[a3+h]*fx)*fy;
     bytes[k]+=Math.round((m*(1-fz)+b*fz)*gain);
    }
   }
  }
 }
 layer(5,0,129);layer(11,0,73);layer(23,0,36);layer(41,0,17);
 layer(4,2,163);layer(9,2,63);layer(19,2,29);
 // A continuous distance to a cell boundary, useful for mottling and lobules.
 const cells=8,mask=cells-1;
 const seeds=Float32Array.from({length:cells**3*3},()=>.13+.74*random());
 let k=0;
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++,k+=4){
   const vx=x*cells/N,vy=y*cells/N,vz=z*cells/N;
   const i=Math.floor(vx),j=Math.floor(vy),l=Math.floor(vz);
   let first=10,second=10;
   for(let iz=l-1;iz<=l+1;iz++)for(let iy=j-1;iy<=j+1;iy++){
    const row=((iz&mask)*cells+(iy&mask))*cells;
    for(let ix=i-1;ix<=i+1;ix++){
     const spot=(row+(ix&mask))*3;
     const dx=ix+seeds[spot]-vx,dy=iy+seeds[spot+1]-vy,dz=iz+seeds[spot+2]-vz;
     const q=dx*dx+dy*dy+dz*dz;
     if(q<first){second=first;first=q}else if(q<second)second=q;
    }
   }
   bytes[k+1]=Math.round(255*Math.min(1,(Math.sqrt(second)-Math.sqrt(first))*2.6));
   bytes[k+3]=Math.floor(256*random());
 }
 cached=bytes;
 return bytes;
}

// Store a gradient in the material's own axes, plus its squared length.
// Filtering these together gives an unresolved variance at every mip.
// The film normal no longer has to come from differencing two neighbouring
// fragments, which quantizes glossy highlights into moving 2 x 2 blocks.
let slopes:Uint8Array<ArrayBuffer>|undefined;
export function surfaceSlopes(){
 if(slopes)return slopes;
 const a=surfaceVolume(),n=grainSize,m=n*n;
 const height=new Float32Array(n*m);
 for(let i=0;i<height.length;i++){
   const k=i*4;
   height[i]=(.68*a[k]+.095*a[k+1]+.29*a[k+2])*(1.20/255);
 }
 const clamp=(x:number)=>Math.min(255,Math.max(0,Math.round(127.5+255*x)));
 const field=new Uint8Array(a.length);
 for(let z=0,i=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++,i++){
   const u=height[i+(x===n-1?1-n:1)]-height[i+(x===0?n-1:-1)];
   const v=height[i+(y===n-1?1-n:1)*n]-height[i+(y===0?n-1:-1)*n];
   const w=height[i+(z===n-1?1-n:1)*m]-height[i+(z===0?n-1:-1)*m];
   const k=i*4;
   field[k]=clamp(u);field[k+1]=clamp(v);field[k+2]=clamp(w);
   field[k+3]=Math.min(255,Math.round(1020*(u*u+v*v+w*w)));
 }
 slopes=field;
 return field;
}
