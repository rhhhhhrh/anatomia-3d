import * as T from "three";

export function reflectPoint(point:T.Vector3,plane:T.Plane){
 return point.clone().addScaledVector(plane.normal,-2*plane.distanceToPoint(point));
}

// Reflection preserves UVs and point correspondence across A and B. Swap
// winding too: the reflected surface must face out of the other piece.
export function reflectedSurface(g:T.BufferGeometry,plane:T.Plane){
 const copy=g.clone(),p=copy.getAttribute("position"),n=copy.getAttribute("normal"),t=copy.index!;
 const point=new T.Vector3(),normal=new T.Vector3();
 for(let i=0;i<p.count;i++){
   point.fromBufferAttribute(p,i).addScaledVector(plane.normal,-2*plane.distanceToPoint(point));
   normal.fromBufferAttribute(n,i).reflect(plane.normal);
   p.setXYZ(i,point.x,point.y,point.z);
   n.setXYZ(i,normal.x,normal.y,normal.z);
 }
 for(let i=0;i<t.count;i+=3){
   const a=t.array[i+1];t.array[i+1]=t.array[i+2];t.array[i+2]=a;
 }
 return copy;
}
