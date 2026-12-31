import * as T from "three";
import type {SupportMap} from "./palmSupport";

type Cloud={frame:T.Group;points?:Float32Array;density?:number};
const M=T.Matrix4;

// The support field has 1.6 mm cells. Keep at least one real vertex per
// 0.56 mm cell in each moving piece's own coordinates. This removes the
// coincident samples on cap triangles without sampling the gap between
// pieces or rebuilding a point cloud each time the opening changes.
function cloud(part:T.Group,density:number){
 const points:number[]=[],seen=new Float64Array(65536);
 const root=part.matrixWorld.clone().invert(),m=new M();
 part.traverseVisible(node=>{
  if(!(node instanceof T.Mesh)||!node.userData.surface)return;
  const p=node.geometry.attributes.position,e=m.multiplyMatrices(root,node.matrixWorld).elements;
  for(let i=0;i<p.count;i++){
   const u=p.getX(i),v=p.getY(i),w=p.getZ(i);
   const x=e[0]*u+e[4]*v+e[8]*w+e[12],y=e[1]*u+e[5]*v+e[9]*w+e[13],z=e[2]*u+e[6]*v+e[10]*w+e[14];
   const a=Math.round(x*density),b=Math.round(y*density),c=Math.round(z*density);
   // Direct-mapped cache. A collision adds a duplicate point and never
   // drops an occupied cell. The extra half distinguishes empty slots.
   const k=(Math.imul(a,37337)^Math.imul(b,34319)^Math.imul(c,59981))&65535;
   const key=a+65536*(b+65536*c)+.5;
   if(seen[k]===key)continue;
   points.push(x,y,z);seen[k]=key;
  }
 });
 return Float32Array.from(points);
}

// Opening never moves the anchored specimen or camera. Only the response
// of the glove changes. Fixed columns are evaluated once per palm pose.
export class MovingContact{
 private moving:Cloud[];
 private restore?:()=>void;
 private reset?:()=>void;
 private original?:()=>void;
 private support?:SupportMap;
 private frame=new M();
 private live=false;
 constructor(private union:T.Group,...parts:T.Group[]){
  this.moving=parts.filter(g=>g.children.length).map(frame=>({frame}));
 }
 payload(frame:T.Group){
  const points=this.live?this.moving.find(c=>c.frame===frame)?.points:undefined;
  return points?.length?{frame,points}:undefined;
 }
 attach(support:SupportMap,glove:T.Object3D,lift:number,refresh:()=>void){
  this.support=support;
  this.original=support.recall();
  this.reset=refresh;
  this.restore=undefined;
  this.live=false;
  this.frame.copy(glove.matrixWorld).invert();
  this.frame.elements[14]-=lift;
 }
 update(open:boolean){
  const map=this.support;
  if(!map||!this.reset||(!open&&!this.live))return;
  if(!open){
   this.original?.();this.live=false;this.reset();return;
  }
  const project=new M();
  if(!this.restore){
   map.begin();
   for(const obj of this.union.children){
    if(!obj.visible||!(obj instanceof T.Mesh)||!obj.userData.surface)continue;
    const p=obj.geometry.attributes.position,e=project.multiplyMatrices(this.frame,obj.matrixWorld).elements;
    for(let i=0;i<p.count;i++){
     const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
     map.offer(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]);
    }
   }
   this.restore=map.recall();
  }else this.restore();
  for(const c of this.moving){
   const e=project.multiplyMatrices(this.frame,c.frame.matrixWorld).elements;
   const density=project.getMaxScaleOnAxis()/.56;
   if(!c.points||!c.density||Math.abs(density/c.density-1)>.0001){
    c.points=cloud(c.frame,density);c.density=density;
   }
   const p=c.points;
   for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2];
    map.offer(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]);
   }
  }
  this.live=open;this.reset();
 }
}
