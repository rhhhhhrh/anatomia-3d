import * as T from "three";
import type {Part} from "./catalog";

const smooth=(x:number)=>{
 const t=T.MathUtils.clamp(x,0,1);
 return t*t*(3-2*t);
};

// The atlas divides a continuous vessel into two separately selectable
// closed pieces. Each piece has a rounded, shadowed end cap. Use the
// nearby outer wall to shade the lip, leaving its cap, index and positions
// intact. No bridge, extra vessel, or connection to an unrelated opening.
export function softenAorticLip(g:T.BufferGeometry,part:Part){
 const arch=part.id==="aortic-arch";
 if(!arch&&part.id!=="ascending-aorta")return;
 const p=g.attributes.position,n=g.attributes.normal,c=g.attributes.color;
 if(!n||!c||!c.normalized||c.itemSize!==4)return;
 const rim=part.center[1]+(arch?-.5:.5)*part.size[1];
 const side=arch?1:-1,front=part.center[2]+part.size[2]*.5;
 // The arch has two ends in this axial range. Only its anterior end
 // borders the ascending segment. Validate the measured annulus before use.
 const box=new T.Box3(),v=new T.Vector3();
 const sample:number[]=[];
 for(let i=0;i<p.count;i++){
   const d=(p.getY(i)-rim)*side;
   if(d<-.1||d>3.6||p.getZ(i)<front-30)continue;
   if(c.getX(i)!==c.getY(i)||c.getX(i)!==c.getZ(i))return;
   if(d>=1.6&&Math.abs(n.getY(i))<.5){
     box.expandByPoint(v.fromBufferAttribute(p,i));
     sample.push(i);
   }
 }
 const center=box.getCenter(new T.Vector3()),span=box.getSize(v),radius=(span.x+span.z)/4;
 if(Math.abs(radius-12)>1||Math.abs(span.x-span.z)>2)return;
 const count=24,weight=new Float64Array(count),shade=new Float64Array(count);
 function angle(i:number){
   return (Math.atan2(p.getZ(i)-center.z,p.getX(i)-center.x)/(Math.PI*2)+1)*count;
 }
 for(const i of sample){
   const a=angle(i);
   for(let j=Math.floor(a)-2;j<=a+2;j++){
     const k=j%count,w=1-smooth(Math.abs(a-j)/2);
     weight[k]+=w;shade[k]+=w*c.getX(i);
   }
 }
 if(weight.some(w=>w<.1))return;
 for(let k=0;k<count;k++)shade[k]/=weight[k];
 const outward=new T.Vector3();
 for(let i=0;i<p.count;i++){
   const d=(p.getY(i)-rim)*side;
   if(d<-.1||d>3.1)continue;
   outward.set(p.getX(i)-center.x,0,p.getZ(i)-center.z);
   const r=outward.length()/radius;
   if(r<.79||r>1.16)continue;
   const blend=smooth((r-.79)/.17)*(1-smooth((d-.28)/2.82));
   const a=angle(i),j=Math.floor(a);
   const adjacent=T.MathUtils.lerp(shade[j%count],shade[(j+1)%count],a-j);
   const grey=T.MathUtils.lerp(c.getX(i),adjacent,blend*.93);
   c.setXYZ(i,grey,grey,grey);
   v.fromBufferAttribute(n,i);outward.normalize();
   if(v.dot(outward)<0)continue;
   v.lerp(outward,blend*.71).normalize();
   n.setXYZ(i,v.x,v.y,v.z);
 }
}
