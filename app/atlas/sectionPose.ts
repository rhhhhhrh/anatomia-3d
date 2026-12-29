import * as T from "three";
import type {CutLine} from "./dissection";
import type {Vec3} from "./catalog";

export function extent(g:T.BufferGeometry,n:T.Vector3){
 const pos=g.getAttribute("position");
 let min=Infinity,max=-Infinity;
 for(let i=0;i<pos.count;i++){
   const d=pos.getX(i)*n.x+pos.getY(i)*n.y+pos.getZ(i)*n.z;
   min=Math.min(min,d);max=Math.max(max,d);
 }
 return {min,max};
}
export function sectionPlane(g:T.BufferGeometry,cut:CutLine){
 const n=new T.Vector3().fromArray(cut.normal).normalize(),{min,max}=extent(g,n);
 return new T.Plane(n,-T.MathUtils.lerp(min,max,cut.fraction));
}

// Check the actual finite stroke against projected triangles, so an empty
// stroke beside a model cannot trigger a section along its infinite line.
function crosses(g:T.BufferGeometry,plane:T.Plane,axis:T.Vector3,from:number,to:number){
 const p=g.getAttribute("position"),index=g.index,point=new T.Vector3();
 const d=[0,0,0],s=[0,0,0];
 for(let i=0;i<(index?.count??p.count);i+=3){
   for(let j=0;j<3;j++){
     point.fromBufferAttribute(p,index?index.getX(i+j):i+j);
     d[j]=plane.distanceToPoint(point);s[j]=axis.dot(point);
   }
   let lo=Infinity,hi=-Infinity;
   for(let j=0;j<3;j++){
     const k=(j+1)%3;
     if(d[j]!==0&&Math.sign(d[j])===Math.sign(d[k]))continue;
     const t=d[j]===0?0:d[j]/(d[j]-d[k]);
     const hit=s[j]+(s[k]-s[j])*t;
     lo=Math.min(lo,hit);hi=Math.max(hi,hit);
   }
   if(hi>=from&&lo<=to)return true;
 }
 return false;
}
export function strokePlane(g:T.BufferGeometry,a:T.Vector3,b:T.Vector3,eye:T.Vector3):CutLine|undefined{
 const axis=b.clone().sub(a);
 if(axis.lengthSq()<1e-12)return;
 axis.normalize();
 const n=new T.Vector3().crossVectors(eye,axis);
 if(n.lengthSq()<1e-10)return;
 n.normalize();
 // Canonicalize the sign so retracing a stroke in reverse does not swap sides.
 const first=[n.x,n.y,n.z].find(v=>Math.abs(v)>.00001);
 if(first&&first<0)n.negate();
 const {min,max}=extent(g,n),at=n.dot(a),fraction=(at-min)/(max-min);
 if(!(fraction>.005&&fraction<.995))return;
 if(!crosses(g,new T.Plane(n,-at),axis,axis.dot(a),axis.dot(b)))return;
 return {axis:"line",normal:n.toArray() as Vec3,fraction};
}

export function otherSide(g:T.BufferGeometry){
 const result=g.clone(),n=result.getAttribute("normal"),index=result.index!;
 for(let i=0;i<n.count;i++)n.setXYZ(i,-n.getX(i),-n.getY(i),-n.getZ(i));
 for(let i=0;i<index.count;i+=3){
   const b=index.array[i+1];index.array[i+1]=index.array[i+2];index.array[i+2]=b;
 }
 return result;
}

export type OpenFrame=ReturnType<typeof newFrame>;
export function newFrame(plane:T.Plane,center:T.Vector3,eye:T.Quaternion,sources:T.BufferGeometry[],vertical:boolean){
 const normal=plane.normal.clone();
 const pivot=plane.projectPoint(center,new T.Vector3());
 const front=new T.Vector3(0,0,1).applyQuaternion(eye).projectOnPlane(normal);
 if(front.lengthSq()<.01)front.set(1,0,0).applyQuaternion(eye).projectOnPlane(normal);
 front.normalize();
 const hinge=new T.Vector3().crossVectors(front,normal).normalize();
 // Rotate the assembly, not the camera up vector. This leaves OrbitControls
 // stable near the poles and keeps both pieces' local textures undisturbed.
 const frame=new T.Matrix4().makeBasis(normal,hinge,front);
 const side=new T.Vector3(vertical?0:1,vertical?1:0,0);
 const cameraSide=side.clone().applyQuaternion(eye);
 if(normal.dot(cameraSide)<-.0001)side.negate();
 const screen=new T.Matrix4().makeBasis(side,new T.Vector3(-side.y,side.x,0),new T.Vector3(0,0,1));
 const rotation=new T.Quaternion().setFromRotationMatrix(screen.multiply(frame.transpose()));
 const bounds=sources.map(g=>extent(g,front));
 const low=Math.min(...bounds.map(v=>v.min)),high=Math.max(...bounds.map(v=>v.max));
 const at=front.dot(pivot),margin=(high-low)*.058;
 return {normal,pivot,front,hinge,rotation,plus:at-low+margin,minus:at-high-margin};
}
export function openPiece(group:T.Group,frame:OpenFrame,positive:boolean,radians:number){
 // Every + vertex has n·p >= 0. The largest excursion towards the other
 // half is its depth behind the pivot times sin(angle). This bound keeps
 // both solids apart over the full sweep, including oblique planes.
 const {normal,hinge,plus,minus}=frame;
 group.position.copy(normal).multiplyScalar((positive?plus:minus)*Math.sin(radians));
 group.quaternion.setFromAxisAngle(hinge,positive?radians:-radians);
}

// The correspondence dot must stay on the tissue. Only the 34px A/B
// shortcut can move along the margin when the user pans a dot underneath.
export function marginPin(edge:number[],sides:boolean,w:number,h:number,marks:(number[]|undefined)[]){
 const lo=sides?44:24,hi=sides?h-34:w-24;
 if(lo>hi||w<60||h<85)return;
 const center=T.MathUtils.clamp(edge[sides?1:0],lo,hi);
 const fixed=sides?T.MathUtils.clamp(edge[0],24,w-24):T.MathUtils.clamp(edge[1],44,h-34);
 const candidates=[center,lo,hi];
 for(const mark of marks){
   if(!mark)continue;
   const d=fixed-mark[sides?0:1];
   if(Math.abs(d)>=32)continue;
   const clear=Math.ceil(Math.sqrt(32*32-d*d))+1;
   const axis=mark[sides?1:0];
   candidates.push(axis-clear,axis+clear);
 }
 for(const v of candidates.sort((a,b)=>Math.abs(a-center)-Math.abs(b-center))){
   if(v<lo||v>hi)continue;
   const [x,y]=sides?[fixed,v]:[v,fixed];
   if(marks.every(p=>!p||Math.hypot(x-p[0],y-p[1])>=32))return [x,y];
 }
}
