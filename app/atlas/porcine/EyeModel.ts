import * as T from "three";
import {cavityLight} from "./eyeFinish";
import {add,finishes,point,polar,seam,sheet,shell,smooth,type P} from "./eyeGeometry";
import {anterior,attachments,conjunctiva,posterior,rimAngle,wall} from "./eyeAnatomy";
import type {Action,State,Structure} from "./labState";

export type Pose={ [K in keyof State]: number };
export function poseOf(s:State):Pose{
 return {incised:+s.incised,open:+s.open,lens:+s.lens,gel:+s.gel,lift:+s.lift};
}
export function blendPose(from:Pose,to:Pose,t:number){
 const pose={...from};
 for(const k of Object.keys(pose) as (keyof Pose)[])pose[k]=T.MathUtils.lerp(from[k],to[k],t);
 return pose;
}
function chooseSupport(group:T.Object3D,at:P){return {owner:group,local:point(at)}}
type Anchor=ReturnType<typeof chooseSupport>;
type Flex={mesh:T.Mesh<T.BufferGeometry>;offsets:Uint32Array;original:Float32Array;delta:Float32Array;normals:Float32Array;value:number};
const V=T.Vector3;
const {PI,sin,cos,pow}=Math;
const tmp=new V();

// Incision compliance is confined to the sector reached by the virtual
// blade. Move opposite sides of the same edge, not a dark line on top.
function shift(x:number,y:number,z:number,sign:number,out:T.Vector3){
 const a=Math.atan2(y/.965,x);
 const sector=smooth((cos(a-rimAngle)-.81)/.184);
 const weight=smooth(1-Math.abs(z-seam(a))*4.1)*sector;
 return out.set(-x*.019*weight,-y*.019*weight,sign*weight*(.074+.007*sin(9*a)));
}
function elastic(mesh:T.Mesh<T.BufferGeometry>,sign:number){
 const {position:p,normal:n}=mesh.geometry.attributes;
 // Only the small sector beside the opening can move. Keep exactly
 // these coordinates even on the dense, branching vessel meshes.
 const offsets:number[]=[],original:number[]=[],delta:number[]=[],normals:number[]=[];
 const d=new V(),axis=new V(),u=new V(),v=new V(),du=new V(),dv=new V(),temp=new V();
 const step=.0001;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  if(Math.abs(z)>.28||x<=0)continue;
  shift(x,y,z,sign,d);
  if(!d.lengthSq())continue;
  offsets.push(3*i);original.push(x,y,z);
  delta.push(d.x,d.y,d.z);
  // Transport the two tangent vectors through this smooth deformation.
  // Their cross product is quadratic in the amount of opening. Store its
  // coefficients once so the untouched tubes and UV seams stay smooth.
  axis.fromBufferAttribute(n,i);
  u.set(0,0,1);
  if(Math.abs(axis.z)>.9)u.set(1,0,0);
  u.cross(axis).normalize();v.crossVectors(axis,u);
  shift(x+step*u.x,y+step*u.y,z+step*u.z,sign,du).sub(d).multiplyScalar(1/step);
  shift(x+step*v.x,y+step*v.y,z+step*v.z,sign,dv).sub(d).multiplyScalar(1/step);
  temp.crossVectors(du,v).add(u.cross(dv));du.cross(dv);
  normals.push(axis.x,axis.y,axis.z,temp.x,temp.y,temp.z,du.x,du.y,du.z);
 }
 return {mesh,original:new Float32Array(original),offsets:new Uint32Array(offsets),
   delta:new Float32Array(delta),normals:new Float32Array(normals),value:0};
}
function deflect(flex:Flex,v:number){
 const {mesh,original,offsets,delta,normals}=flex;
 if(v===flex.value||!offsets.length)return;
 flex.value=v;
 const {position:p,normal:n}=mesh.geometry.attributes;
 for(let j=0;j<offsets.length;j++){
   const at=offsets[j],i=j*3,b=j*9;
   for(let k=0;k<3;k++)p.array[at+k]=original[i+k]+delta[i+k]*v;
   tmp.set(normals[b]+v*(normals[b+3]+v*normals[b+6]),
    normals[b+1]+v*(normals[b+4]+v*normals[b+7]),
    normals[b+2]+v*(normals[b+5]+v*normals[b+8]));
   if(v)tmp.normalize();
   n.setXYZ(at/3,tmp.x,tmp.y,tmp.z);
 }
 p.needsUpdate=n.needsUpdate=true;
 mesh.geometry.boundingSphere=null;
}

export class EyeModel{
 readonly root=new T.Group();
 readonly front=new T.Group();
 readonly rear=new T.Group();
 readonly optics=finishes();
 readonly lens:T.Mesh;
 readonly gel:T.Mesh;
 private film:ReturnType<typeof posterior>;
 private fibres:T.Mesh;
 private lips:Flex[];
 private beads=new T.Group();
 private strands=new T.Group();
 private anchors:Partial<Record<Structure,Anchor>>;
 private last:Pose|undefined;
 private foldMark=new V();
 private gelBase:Float32Array;
 private gelDish:Float32Array;
 private readonly end=new T.Quaternion();
 private readonly q=new T.Quaternion();
 private readonly focus=new V();
 constructor(){
  this.root.name="porcine-specimen";this.front.name="anterior";this.rear.name="posterior";
  const {front,rear,optics:m}=this;
  this.root.add(front,rear,this.strands);
  const fore=wall(front,m,true),aft=wall(rear,m,false);
  this.lips=[...fore.map(g=>elastic(g,1)),...aft.map(g=>elastic(g,-1))];
  this.fibres=anterior(front,m);
  this.film=posterior(rear,m);
  const branches=conjunctiva(front,rear,m,[fore[0].geometry,aft[0].geometry]);
  for(const {mesh,sign} of branches)this.lips.push(elastic(mesh,sign));
  attachments(rear,m);
  const fluid=m.fluid;
  for(const [u,r] of [[.13,.048],[.04,.041],[-.023,.05],[-.095,.037],[-.166,.024],[-.24,.014]]){
   const drop=add(this.beads,new T.SphereGeometry(r,20,13),fluid,"gel");
   const a=u+rimAngle;
   drop.position.set(...shell(a,seam(a)-.002,1.004));
   drop.scale.set(1,1.17,.96);drop.renderOrder=8;
  }
  rear.add(this.beads);
  this.lens=add(this.root,sheet(112,54,(a,t)=>{
   const b=(t-.5)*(PI-.0001);
   return polar(a,.433*cos(b),sin(b)*(b>0?.261:.292),.977);
  }),m.lens,"lens");
  this.lens.renderOrder=6;
  const gelShape=(a:number,t:number,loose:boolean):P=>{
   const b=(t-.5)*(PI-.0001),h=sin(b);
   const noise=sin(a*5+h*3)*.46+cos(7*a-2*h)*.33+sin(a*12+h*7)*.17;
   if(!loose){
    const r=cos(b)*(.871+.014*noise);
    return polar(a,r,(h>0?.246*h-.105*pow(h,7):.826*h)+.007*noise*cos(b),.966);
   }
   const r=pow(Math.max(0,cos(b)),.78)*(.981+noise*.107+.034*cos(a*2));
   const p=polar(a,r,h<0?.177*h:.335*h+cos(b)*noise*.084,.865);
   p[0]+=.07*h;
   return p;
  };
  const gel=sheet(112,54,(a,t)=>gelShape(a,t,false));
  this.gelBase=new Float32Array(gel.attributes.position.array);
  const relaxed=sheet(112,54,(a,t)=>gelShape(a,t,true));
  this.gelDish=new Float32Array(relaxed.attributes.position.array);
  relaxed.dispose();
  this.gel=add(this.root,gel,m.gel,"gel");this.gel.renderOrder=5;
  for(let i=0;i<3;i++){
   const filament=add(this.strands,new T.SphereGeometry(1,12,15),fluid,"gel");
   filament.position.y=(i-1)*.053;
  }
  this.anchors={
   cornea:chooseSupport(front,[.235,.15,1.014]),iris:chooseSupport(front,[-.272,-.19,.718]),
   nerve:chooseSupport(rear,[1.294,-.06,-1]),sclera:chooseSupport(front,shell(.44,.45)),
   muscle:chooseSupport(rear,shell(.67,-.41,1.06)),fat:chooseSupport(rear,shell(.06,-.82,1.08)),
   lens:chooseSupport(this.lens,[.047,.024,-.289]),gel:chooseSupport(this.gel,[.27,.07,.171]),
   ciliary:chooseSupport(front,polar(2.32,.585,.48)),
   retina:chooseSupport(rear,[.41,-.31,-.711]),disc:chooseSupport(rear,[.135,-.163,-.828]),
   choroid:chooseSupport(rear,shell(-.29,seam(-.29),.931))
  };
 }
 /** The desktop, the hand tools and the sample all use the same world
  * coordinates. Moving an isolated structure also moves its attached label. */
 anchor(id:Structure,target=new V()){
  const ref=this.anchors[id]!;
  if(id==="sclera"&&this.last?.open)return target.set(...shell(-2.16,seam(-2.16),.973)).applyMatrix4(this.rear.matrixWorld);
  if(id==="choroid"&&this.last?.lift)return target.set(...shell(1.88,-.16,.94)).applyMatrix4(this.rear.matrixWorld);
  if(id==="retina"&&this.last?.lift)return target.copy(this.foldMark).applyMatrix4(this.rear.matrixWorld);
  if(id==="gel"&&this.last?.gel)return target.set(.14,.17,.307).applyMatrix4(this.gel.matrixWorld);
  return target.copy(ref.local).applyMatrix4(ref.owner.matrixWorld);
 }
 workPoint(action:Action,t:number){
  if(action==="incise"||action==="open"){
    const a=rimAngle+(t-.5)*(action==="incise"?.83:1.64);
    return this.rear.localToWorld(point(shell(a,seam(a),1.008)));
  }
  if(action==="lift")return this.rear.localToWorld(this.foldMark.clone());
  if(action==="gel")return this.anchor("gel");
  return this.lens.localToWorld(new V(.1,-.06,-.27));
 }
 private moveSample(mesh:T.Mesh,parent:T.Group,from:P,to:P,t:number,lift:number){
  this.focus.set(...from).applyQuaternion(parent.quaternion).add(parent.position);
  mesh.position.copy(this.focus).lerp(tmp.set(...to),t);
  mesh.position.z+=lift*sin(PI*t);
  this.end.setFromAxisAngle(tmp.set(0,1,0),mesh===this.lens?-PI-.12:0);
  mesh.quaternion.copy(parent.quaternion).slerp(this.end,t);
  if(t>0&&t<1){
   this.q.setFromAxisAngle(tmp.set(1,0,0),.22*sin(PI*t));
   mesh.quaternion.premultiply(this.q);
  }
 }

 update(p:Pose){
  const last=this.last;this.last={...p};
  const open=p.open,incision=p.incised*(1-smooth(open*2));
  const {front,rear,gel,film,lens}=this;
  if(!last||last.incised!==p.incised||last.open!==open){
    for(const lip of this.lips)deflect(lip,incision);
    this.beads.visible=incision>.04;
    this.beads.scale.z=Math.max(.05,incision);
    const pitch=.07+.052*open;
    const opening=smooth((open-.14)/.86);
    front.rotation.set(pitch,-.966-2.025*opening,-.057+.14*opening,"XYZ");
    rear.rotation.set(pitch,-.966+.776*opening,-.057-.08*opening,"XYZ");
    front.position.set(-.18-1.29*open,-.15*open,1.096+.49*sin(open*PI)-.052*open);
    rear.position.set(-.18+1.424*open,.069*open,1.096+.107*sin(open*PI)+.024*open);
    const bulge=1-.025*incision;
    front.scale.set(1,bulge,1-.016*incision);rear.scale.copy(front.scale);
  }
  this.fibres.visible=p.lens<.035;
  // Consequence of opening the light-tight globe. The isolated lens
  // remains optically clear when it is viewed against the tray.
  cavityLight(this.optics,smooth(open*1.65));
  this.moveSample(lens,front,[0,0,.435],[4.65,1.64,.36],p.lens,1.73);
  this.moveSample(gel,rear,[0,0,0],[4.65,-1.64,.27],p.gel,1.64);
  if(!last||last.gel!==p.gel){
   const pos=gel.geometry.attributes.position;
   const q=smooth((p.gel-.2)/.8),stretch=.185*sin(p.gel*PI);
   for(let i=0;i<pos.count;i++){
    const x=i*3;
    const local=this.gelBase[x+2];
    const z=T.MathUtils.lerp(local,this.gelDish[x+2],q);
    pos.setXYZ(i,T.MathUtils.lerp(this.gelBase[x],this.gelDish[x],q)*(1-stretch*.54),
      T.MathUtils.lerp(this.gelBase[x+1],this.gelDish[x+1],q)*(1-stretch*.27),
      z+stretch*local);
   }
   pos.needsUpdate=true;gel.geometry.computeVertexNormals();gel.geometry.boundingSphere=null;
   this.strands.visible=p.gel>.075&&p.gel<.565;
   if(this.strands.visible){
    const start=new V(.47,-.22,-.61).applyQuaternion(rear.quaternion).add(rear.position);
    const end=gel.position.clone().add(new V(-.41,.13,-.24));
    const direction=end.clone().sub(start);
    this.strands.position.lerpVectors(start,end,.5);
    const length=direction.length();
    this.strands.quaternion.setFromUnitVectors(new V(0,0,1),direction.normalize());
    this.strands.children.forEach((thread,i)=>{
     const r=(1-p.gel*1.69)*(.037-i*.009);
     thread.scale.set(r,r,length*.54);
    });
   }
  }
  if(!last||last.lift!==p.lift){
    for(const layer of [film,...film.vesselsOnSheet]){
     const pos=layer.lining.geometry.attributes.position;
     for(let i=0;i<pos.array.length;i++)pos.array[i]=T.MathUtils.lerp(layer.baseXYZ[i],layer.liftedXYZ[i],p.lift);
     pos.needsUpdate=true;layer.lining.geometry.computeVertexNormals();
     layer.lining.geometry.boundingSphere=null;
    }
    this.foldMark.fromBufferAttribute(film.lining.geometry.attributes.position,67);
  }
  this.root.updateWorldMatrix(true,true);
 }
}
