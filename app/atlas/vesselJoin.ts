import * as T from "three";
import type {Part} from "./catalog";

// Display copy only. This measured seam lies inside a single selectable
// structure, near a third, smaller side branch. Do not infer anatomical
// connections across independent organs or fill the gaps between end caps.
export function softenVesselJoin(g:T.BufferGeometry,part:Pick<Part,"id">){
 if(part.id!=="coronary-sinus"||!g.index||g.groups.length||g.attributes.uv)return;
 const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color,t=g.index.array;
 if(!p||!n||!c||c.itemSize!==4||!c.normalized||!(c.array instanceof Uint8Array))return;
 if(n.count!==p.count||c.count!==p.count||n.itemSize!==3||p.itemSize!==3)return;
 // Fitted to the atlas model in its native coordinates. A transformed
 // or updated model must pass the cap geometry checks again.
 const center=new T.Vector3(41.57,1215.01,83.91),axis=new T.Vector3(.52,.83,.21).normalize(),radius=1.93;
 const owner=new Int32Array(p.count).fill(-1),at=new Map<string,number>();
 const v=new T.Vector3(),u=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
 const local:number[]=[],extent=(2.6*radius)**2;
 function group(i:number){
   while(i!==owner[i]){owner[i]=owner[owner[i]];i=owner[i]}
   return i;
 }
 // Reunite shading charts in this neighbourhood only. No source indices
 // or positions are modified. Exclude a painted or partially missing rim.
 for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i);
   if(v.distanceToSquared(center)>extent)continue;
   if(c.getX(i)!==c.getY(i)||c.getX(i)!==c.getZ(i))return;
   const key=v.toArray().join(",");
   if(!at.has(key))at.set(key,i);
   owner[i]=at.get(key)!;
   local.push(i);
 }
 if(!local.length)return;
 const faces:number[]=[],caps=new Map<number,{area:number;mean:T.Vector3;out:T.Vector3}>();
 for(let j=0;j<t.length;j+=3){
   const x=t[j],y=t[j+1],z=t[j+2];
   if(owner[x]<0||owner[y]<0||owner[z]<0)continue;
   owner[group(y)]=owner[group(z)]=group(x);
   faces.push(j);
 }
 for(const j of faces){
   const x=t[j],y=t[j+1],z=t[j+2];
   v.fromBufferAttribute(p,x);a.fromBufferAttribute(p,y);b.fromBufferAttribute(p,z);
   u.copy(v).add(a).add(b).divideScalar(3).sub(center);
   if(Math.abs(u.dot(axis))>.165*radius||u.length()>1.07*radius)continue;
   a.sub(v).cross(b.sub(v));
   const twice=a.length();
   if(!twice||Math.abs(a.dot(axis)/twice)<.93)continue;
   const id=group(x);
   if(!caps.has(id))caps.set(id,{area:0,mean:new T.Vector3(),out:new T.Vector3()});
   const cap=caps.get(id)!;
   cap.area+=twice;cap.mean.addScaledVector(u,twice);cap.out.add(a);
 }
 // A matching radius is insufficient. The two closed segments must
 // have opposing, nearly coincident caps of the expected area.
 const pair:{id:number;mean:T.Vector3;out:T.Vector3}[]=[];
 for(const [id,cap] of caps){
   const area=cap.area/(2*Math.PI*radius*radius);
   cap.mean.divideScalar(cap.area);cap.out.normalize();
   if(area<.73||area>1.21||cap.mean.length()>.16*radius)continue;
   pair.push({id,mean:cap.mean,out:cap.out});
 }
 if(pair.length!==2||pair[0].out.dot(pair[1].out)>-.99||pair[0].mean.distanceTo(pair[1].mean)>.14*radius)return;
 const samples:{k:number;grey:number;out:T.Vector3}[]=[],byChart=new Map<string,T.Vector3[]>();
 const target=new Map<number,{out:T.Vector3;r:number;d:number;incident:T.Vector3[]}>();
 for(const i of local){
   const k=pair.findIndex(half=>half.id===group(i));
   if(k<0)continue;
   v.fromBufferAttribute(p,i).sub(center);
   const d=v.dot(axis)/radius,r=v.projectOnPlane(axis).length()/radius;
   if(r<.73||r>1.3)continue;
   v.normalize();u.fromBufferAttribute(n,i);
   const facing=v.dot(u);
   if(facing>.70&&Math.abs(d)>.25&&Math.abs(d)<1.09)samples.push({k,grey:c.getX(i),out:v.clone()});
   if(facing>.06&&Math.abs(d)<.72){
     const key=a.fromBufferAttribute(p,i).toArray().concat(u.toArray()).join(",");
     if(!byChart.has(key))byChart.set(key,[]);
     target.set(i,{out:v.clone(),r,d,incident:byChart.get(key)!});
   }
 }
 // Include every incident triangle, even if it extends past the sample.
 for(let j=0;j<t.length;j+=3){
   const x=t[j],y=t[j+1],z=t[j+2];
   if(!target.has(x)&&!target.has(y)&&!target.has(z))continue;
   v.fromBufferAttribute(p,x);
   const f=a.fromBufferAttribute(p,y).sub(v).cross(b.fromBufferAttribute(p,z).sub(v)).normalize().clone();
   for(const i of [x,y,z])target.get(i)?.incident.push(f);
 }
 const smooth=(x:number)=>{const y=T.MathUtils.clamp(x,0,1);return y*y*(3-2*y)};
 for(const [i,{out,r,d,incident}] of target){
   const shade=[0,0],weight=[0,0];
   for(const s of samples){
     const w=Math.max(0,(s.out.dot(out)-.73)/.27)**2;
     shade[s.k]+=w*s.grey;weight[s.k]+=w;
   }
   if(!incident.length||Math.min(...weight)<.03)continue;
   const grey=.5*(shade[0]/weight[0]+shade[1]/weight[1]);
   const amount=smooth((r-.73)/.19)*(1-smooth((r-1.12)/.18))*(1-smooth((Math.abs(d)-.06)/.66));
   u.fromBufferAttribute(n,i);
   let blend=.92*amount;
   for(const f of incident){
     const h=f.dot(u),j=f.dot(out);
     if(j<.125&&h>j)blend=Math.min(blend,(h-.125)/(h-j));
   }
   if(blend>0){
     v.copy(u).lerp(out,blend).normalize();
     if(incident.every(f=>f.dot(v)>.12)&&v.dot(u)>.58)n.setXYZ(i,v.x,v.y,v.z);
   }
   const old=c.getX(i),w=old+amount*.9*T.MathUtils.clamp(grey-old,-.17,.24);
   c.setXYZ(i,w,w,w);
 }
}
