// A repeatable, bounded three-dimensional field in specimen coordinates.
// The broad envelope is sampled only around the four existing mesh paths.
// Separate lobes break up that envelope, both in relief (before clipping)
// and in surface finish. The field does not introduce additional vessels.
const reliefRamp=(t:number)=>{
 const v=Math.max(0,Math.min(1,t));
 return v*v*(3-2*v);
};
export function heartLobes(x:number,y:number,z:number){
 const u=x*.18+y*.044-z*.034,v=y*.165-x*.059+z*.035,w=z*.201-x*.027;
 const a=Math.floor(u),b=Math.floor(v),c=Math.floor(w);
 const dx=u-a,dy=v-b,dz=w-c;
 let d0=4,d1=4;
 for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  let n=Math.imul(a+i,2470183)^Math.imul(b+j,73856093)^Math.imul(c+k,83492791);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  n=Math.imul(n^(n>>>15),0x119de1f3);
  n^=n>>>16;
  const px=dx-i-.13-.74*(n&255)/255;
  const py=dy-j-.16-.68*((n>>>8)&255)/255;
  const pz=dz-k-.15-.70*((n>>>16)&255)/255;
  const q=px*px+py*py+pz*pz;
  if(q<d0){d1=d0;d0=q}else if(q<d1)d1=q;
 }
 const shoulder=reliefRamp((Math.sqrt(d1)-Math.sqrt(d0))/.235);
 return (.28+.72*shoulder)*(1-reliefRamp((d0-.052)/.69));
}
