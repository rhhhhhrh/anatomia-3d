import * as T from "three";

// A fixed-size set of depth intervals keeps framing independent of the
// amount of detail in the surface. Within a bin we take the extreme X and
// Y and the nearest Z. This is conservative even for disconnected parts
// with a long shaft coming towards the lens.
const slices=96;
type Subject={mesh:T.Mesh;matrix:T.Matrix4};
export function frameSilhouette(scene:T.Object3D,orientation:T.Quaternion,aspect:number,
    heightFill:number,widthFill:number,perspective:boolean,faceOnly=false){
 const toCamera=new T.Matrix4().makeRotationFromQuaternion(orientation.clone().invert());
 const items:Subject[]=[];
 const p=new T.Vector3();
 let radius=0;
 scene.updateMatrixWorld(true);
 scene.traverseVisible(o=>{
   if(!(o instanceof T.Mesh)||faceOnly&&!o.material.userData.section)return;
   const g=o.geometry as T.BufferGeometry;
   if(!g.boundingSphere)g.computeBoundingSphere();
   radius=Math.max(radius,p.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld).length()+
     g.boundingSphere!.radius*o.matrixWorld.getMaxScaleOnAxis());
   items.push({mesh:o,matrix:new T.Matrix4().multiplyMatrices(toCamera,o.matrixWorld)});
 });
 if(!(radius>0)||!items.length)return;
 const bounds=new T.Box3();
 const bins=Array.from({length:perspective?slices:1},()=>new T.Box3());
 const inverse=.5*slices/radius;
 for(const {mesh,matrix} of items){
   // Geometry is immutable during unfolding. The transform here is
   // affine (no projection yet), so process each vertex only once.
   const positions=mesh.geometry.getAttribute("position"),m=matrix.elements;
   const xyz=positions instanceof T.BufferAttribute&&!positions.normalized&&positions.itemSize===3&&
     positions.array instanceof Float32Array?
     positions.array:undefined;
   for(let i=0;i<positions.count;i++){
     const j=3*i;
     const x=xyz?xyz[j]:positions.getX(i),y=xyz?xyz[j+1]:positions.getY(i),z=xyz?xyz[j+2]:positions.getZ(i);
     const vx=m[0]*x+m[4]*y+m[8]*z+m[12],vy=m[1]*x+m[5]*y+m[9]*z+m[13],vz=m[2]*x+m[6]*y+m[10]*z+m[14];
     const k=perspective?Math.min(slices-1,Math.max(0,Math.floor(vz*inverse+.5*slices))):0;
     const {min,max}=bins[k];
     if(vx<min.x)min.x=vx;if(vx>max.x)max.x=vx;
     if(vy<min.y)min.y=vy;if(vy>max.y)max.y=vy;
     if(vz<min.z)min.z=vz;if(vz>max.z)max.z=vz;
   }
 }
 for(const bin of bins)bounds.union(bin);
 if(bounds.isEmpty())return;
 const target=bounds.getCenter(new T.Vector3()),size=bounds.getSize(p);
 const w=aspect*widthFill,h=heightFill;
 let range=Math.max(size.y/h,size.x/w,.1);
 if(perspective){
   // At a given focal distance D each vertex occupies a fraction
   // 1/(1-z/D) of its parallel projection. Solve both the distance and
   // the lateral shift using interval intersections. A longer final lens
   // can only decrease the extra margin used for the nearest vertices.
   const occupied=bins.filter(b=>!b.isEmpty());
   const fits=(span:number)=>{
     const focus=Math.max(radius*2.36,span*2.18,.05);
     let left=-Infinity,right=Infinity,bottom=-Infinity,top=Infinity;
     for(const b of occupied){
       const half=.5*span*(1-Math.max(0,b.max.z-target.z)/focus);
       left=Math.max(left,b.max.x-w*half);right=Math.min(right,b.min.x+w*half);
       bottom=Math.max(bottom,b.max.y-h*half);top=Math.min(top,b.min.y+h*half);
       if(right<left||top<bottom)return false;
     }
     // Choose the middle of the projected subject, not the centre of
     // its enclosing sphere. Clamping prevents an off-axis long bone
     // from colliding with the safe margin on either side.
     let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
     for(const b of occupied){
       const weight=focus/(focus-(b.max.z-target.z));
       x0=Math.min(x0,(b.min.x-target.x)*weight);x1=Math.max(x1,(b.max.x-target.x)*weight);
       y0=Math.min(y0,(b.min.y-target.y)*weight);y1=Math.max(y1,(b.max.y-target.y)*weight);
     }
     p.set(T.MathUtils.clamp(target.x+.5*(x0+x1),left,right),
       T.MathUtils.clamp(target.y+.5*(y0+y1),bottom,top),target.z);
     return true;
   };
   if(!fits(range)){
     let lo=range,hi=range*2.5;
     for(let i=0;i<17;i++){
       const r=.5*(lo+hi);
       if(fits(r))hi=r;else lo=r;
     }
     range=hi;fits(range);
   }
   target.copy(p);
 }
 return {target:target.applyQuaternion(orientation),range};
}
