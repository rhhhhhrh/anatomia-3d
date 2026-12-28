import * as T from "three";
import {describe,meshFromThree,merge} from "./mesh.mjs";
const {PI}=Math;
export function globe(center,scale,rotation=[0,0,0],segments=36){
  const g=new T.SphereGeometry(1,segments,Math.ceil(segments*.66));
  g.scale(...scale);g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));g.translate(...center);
  return meshFromThree(g);
}
export function tube(points,radius,steps=42,sides=10){
  const line=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)));
  const g=new T.TubeGeometry(line,steps,1,sides,false);
  const p=g.getAttribute("position");
  for(let i=0;i<=steps;i++){
    const c=line.getPointAt(i/steps),w=typeof radius==="function"?radius(i/steps):radius;
    for(let j=0;j<=sides;j++){
      const k=i*(sides+1)+j,v=new T.Vector3().fromBufferAttribute(p,k).sub(c).multiplyScalar(w).add(c);
      p.setXYZ(k,v.x,v.y,v.z);
    }
  }
  return meshFromThree(g);
}
// Each cross section winds in the XZ plane, along increasing Y. Duplicate
// cap centres are welded only after the final anatomical deformation.
export function rings(fn,rows=48,sides=64,reverse=false){
  const p=[],indices=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<sides;j++){
    const a=2*PI*j/sides;
    p.push(...fn(i/rows,a));
    if(i<rows){
      const k=i*sides+j,l=i*sides+(j+1)%sides;
      if(reverse)indices.push(k,l,k+sides,l,l+sides,k+sides);
      else indices.push(k,k+sides,l,l,k+sides,l+sides);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setIndex(indices);
  return meshFromThree(g);
}
export function primitive(id,name,en,system,color,tags,geos,options={}){
  const part={species:"human",source:"illustration",file:"thorax",id,name,en,system,color,tags:tags.split(" "),...merge(geos),...options};
  describe(part);return part;
}
