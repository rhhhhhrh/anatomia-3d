import * as T from "three";
import {vesselField} from "./epicardium";
import {heartLobes} from "./heartLobes";

// Low, continuous tissue over the four registered vessel beds. A single
// displacement at each native XYZ keeps duplicated normal charts and
// nearby triangles together. The artery, vein and cavity meshes do not
// move. Only the refined outer wall in the section worker is eligible.
const V=T.Vector3;
const {smoothstep:smooth}=T.MathUtils;

export function epicardialDrape(wall:T.BufferGeometry,branches:readonly T.BufferGeometry[]){
 const {position:p,normal:n}=wall.attributes;
 const index=wall.index;
 if(branches.length!==4||!index||!(p instanceof T.BufferAttribute)||p.itemSize!==3||
  !(n instanceof T.BufferAttribute)||n.count!==p.count||n.itemSize!==3||wall.hasAttribute("padRelief"))return;
 const box=new T.Box3().setFromBufferAttribute(p),size=box.getSize(new V());
 if(box.getCenter(new V()).distanceToSquared(new V(28.18,1220.72,128.86))>1||
    size.distanceToSquared(new V(101,90.6,93.93))>1)return;
 const field=vesselField(p,branches,7.15),channel=vesselField(p,branches,2.28);
 if(!field||!channel)return;
 const pitch=1.47,origin=box.min.clone().addScalar(-pitch*1.5);
 const [width,height,depth]=size.divideScalar(pitch).ceil().addScalar(4).toArray();
 const plane=width*height;
 const cells=new Float32Array(4*width*height*depth);
 const shade=new Float32Array(p.count);
 const pos=new V(),shift=new V(),axis=new V();
 const zone=(i:number,write:boolean)=>{
  const u=(p.getX(i)-origin.x)/pitch,v=(p.getY(i)-origin.y)/pitch,w=(p.getZ(i)-origin.z)/pitch;
  const x=Math.floor(u),y=Math.floor(v),z=Math.floor(w);
  const s=u-x,t=v-y,h=w-z;
  for(let c=0;c<2;c++)for(let b=0;b<2;b++)for(let a=0;a<2;a++){
   const weight=(a?s:1-s)*(b?t:1-t)*(c?h:1-h);
   const j=4*(x+a+(y+b)*width+(z+c)*plane);
   if(write){
    cells[j]+=weight*axis.x;cells[j+1]+=weight*axis.y;cells[j+2]+=weight*axis.z;
    cells[j+3]+=weight;
   }else if(cells[j+3]){
    const f=weight/Math.max(cells[j+3],.91);
    shift.x+=f*cells[j];shift.y+=f*cells[j+1];shift.z+=f*cells[j+2];
   }
  }
 };
 for(let i=0;i<p.count;i++){
  pos.fromBufferAttribute(p,i);
  const {x,y,z}=pos,density=field[i*4];
  const support=smooth(density,.041,.917);
  let lift=0;
  if(support){
   const fold=heartLobes(x,y,z);
   const drift=.5+.21*Math.sin(.257*x+.173*y-.301*z)+.29*Math.sin(.133*x-.156*y+.213*z);
   const fat=smooth(.81*fold+.58*drift,.154,.967);
   // Keep the top of a vessel visible. The narrow footprint forms
   // a shallow channel within the broader, uneven pad on either side.
   const contact=smooth(channel[4*i],.165,1.29);
   shade[i]=support*(.143+.857*fat)*(1-.25*contact);
   lift=support*(.167+.665*fat)*(1-.475*contact);
  }
  axis.fromBufferAttribute(n,i).multiplyScalar(lift);
  zone(i,true);
 }
 const target=p.clone(),distance=new Float32Array(3*p.count),q=new V();
 let peak=0;
 for(let i=0;i<p.count;i++){
  shift.set(0,0,0);zone(i,false);
  const blend=smooth(field[4*i],.007,.093);
  shift.multiplyScalar(blend);
  const d=shift.length();
  if(!Number.isFinite(d))return;
  peak=Math.max(peak,d);
  shift.toArray(distance,3*i);
 }
 if(peak<.01)return;
 const faces=index.array;
 const a=new V(),b=new V(),c=new V(),original=new V(),updated=new V();
 const face=(attr:T.BufferAttribute,j:number,out:T.Vector3)=>{
  a.fromBufferAttribute(attr,faces[j]);b.fromBufferAttribute(attr,faces[j+1]);c.fromBufferAttribute(attr,faces[j+2]);
  return out.crossVectors(b.sub(a),c.sub(a));
 };
 // Keep at least half the projected area of every triangle. A rejected
 // candidate never changes the input or any subsequent section.
 for(const amplitude of [1,.78,.56,.39,.24]){
  for(let i=0;i<p.count;i++){
   pos.fromBufferAttribute(p,i).addScaledVector(q.fromArray(distance,3*i),amplitude);
   target.setXYZ(i,pos.x,pos.y,pos.z);
  }
  let safe=true;
  for(let j=0;j<faces.length;j+=3){
   face(p,j,original);face(target,j,updated);
   if(updated.dot(original)<.5*original.lengthSq()){safe=false;break}
  }
  if(!safe)continue;
  // Transfer only the geometric normal change. Preserve the broad source
  // shading around the grooves instead of flattening the native crease.
  const tmp=new T.BufferGeometry().setIndex(index);
  tmp.setAttribute("position",p);tmp.computeVertexNormals();
  const before=tmp.attributes.normal.clone();
  tmp.setAttribute("position",target);tmp.computeVertexNormals();
  const normal=n.clone();
  for(let i=0;i<p.count;i++){
   axis.fromBufferAttribute(n,i).sub(q.fromBufferAttribute(before,i))
    .add(q.fromBufferAttribute(tmp.attributes.normal,i)).normalize();
   normal.setXYZ(i,axis.x,axis.y,axis.z);
  }
  tmp.dispose();
  wall.setAttribute("position",target);wall.setAttribute("normal",normal);
  wall.setAttribute("padRelief",new T.BufferAttribute(shade,1));
  wall.computeBoundingBox();wall.computeBoundingSphere();return;
 }
}
