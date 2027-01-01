import * as T from "three";
import type {Joint} from "./Envelope";

type Tip={x:number;y:number;z:number;r:number;inv:number;t:T.Vector3;d:T.Vector3;u:T.Vector3};
const ease=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);

// Shape the continuous glove before capturing rest coordinates or
// measuring contacts. Work along the actual bent digit, independently of
// the pose. Neither the skinning axes nor the palm's seat move.
export function glovePads(g:T.BufferGeometry,digits:{j:Joint[]}[],tips:Tip[],tool:boolean){
 const p=g.attributes.position;
 const waists=digits.flatMap(({j},i)=>(i?[2,4]:[3]).map(k=>{
  const [x,y,z,r]=j[k];
  const prev=new T.Vector3().fromArray(j[k-1]),next=new T.Vector3().fromArray(j[k+1]);
  const t=next.sub(prev);
  const span=t.length();t.normalize();
  const side=tips[i].u.clone().addScaledVector(t,-t.dot(tips[i].u)).normalize();
  return {x,y,z,t,side,r,extent:.53*span,inv:1/r,depth:i?.044:.034,width:i?.079:.053};
 }));
 const shift=new T.Vector3();
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(tool?y< -39:y< -19)continue;
  // Keep the instrument channel fixed through the entire jaw sweep.
  const free=tool?ease(Math.max((Math.abs(x)-10.1)/8,(Math.abs(z)-6.8)/8)):1;
  if(!free)continue;
  shift.set(0,0,0);
  for(const k of waists){
   const a=x-k.x,b=y-k.y,c=z-k.z,r2=a*a+b*b+c*c;
   if(r2>k.extent*k.extent+1.7*k.r*k.r)continue;
   const h=a*k.t.x+b*k.t.y+c*k.t.z;
   const reach=h/k.extent;
   if(Math.abs(reach)>=1)continue;
   const radial=(r2-h*h)*k.inv*k.inv;
   // Return to zero before a neighbouring finger enters the cylinder.
   const mask=ease(1-reach*reach)*ease((1.54-radial)*2.55);
   if(!mask)continue;
   const side=a*k.side.x+b*k.side.y+c*k.side.z;
   const w=mask*k.depth;
   shift.x-=w*(a-h*k.t.x);shift.y-=w*(b-h*k.t.y);shift.z-=w*(c-h*k.t.z);
   shift.addScaledVector(k.side,-mask*(k.width-k.depth)*side);
  }
  for(let j=0;j<tips.length;j++){
   const k=tips[j],a=x-k.x,b=y-k.y,c=z-k.z;
   if(a*a+b*b+c*c>4*k.r*k.r)continue;
   const h=(a*k.t.x+b*k.t.y+c*k.t.z)*k.inv;
   if(h< -1.64)continue;
   const u=(a*k.u.x+b*k.u.y+c*k.u.z)*k.inv;
   const d=(a*k.d.x+b*k.d.y+c*k.d.z)*k.inv;
   const local=ease((1.45-u*u-d*d)*2.37)*ease((h+1.64)*1.2)*ease((1.28-h)*3.5);
   if(!local)continue;
   // The back flattens under the taut film. Keep a fuller cushion on
   // the opposing face and a gently off-centre, tapered terminal arc.
   const tip=ease((h+.92)/1.61),shoulder=ease((.82-h)*1.94);
   const back=ease((d-.18)*1.52),pad=ease((-.12-d)*1.45);
   const plane=ease(1.13-.87*u*u)*shoulder;
   const skew=(j===0?-.034:j===4?.042:.026)*tip;
   const taper=(j?.135:.097)*tip+.026*back-.026*pad*shoulder;
   const across=-u*taper+skew*Math.max(0,1-u*u);
   const depth=-back*plane*(.118+.042*d)+pad*(.042-.078*u*u)*shoulder;
   const length=-tip*(.018+.026*back+.018*u*u);
   const w=local*k.r;
   shift.addScaledVector(k.u,w*across).addScaledVector(k.d,w*depth).addScaledVector(k.t,w*length);
  }
  if(shift.lengthSq())p.setXYZ(i,x+free*shift.x,y+free*shift.y,z+free*shift.z);
 }
 g.computeVertexNormals();
 g.computeBoundingSphere();
}
