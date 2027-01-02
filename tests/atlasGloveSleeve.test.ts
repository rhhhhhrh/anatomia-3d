import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {gloveGeometry,ringGrip} from "../app/atlas/porcine/gloveGeometry";
import {gloveSleeve} from "../app/atlas/porcine/gloveSleeve";

test("the cuff covers the wrist in every grip and the outer sleeve overlaps the cuff",()=>{
 const V=T.Vector3;
 for(const compact of [true,false])for(const grip of ["normal","rings","open"] as const){
  const left=grip==="open",side=left?"left":"right";
  const rubber=grip==="rings"?ringGrip(compact).mesh:gloveGeometry(side,compact,left?"open":"cup");
  const coat=gloveSleeve(side,compact,grip==="rings");
  const [cuff,gown]=coat.children as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[];
  const start=left?new V(-9,-81,-27):new V(37,-101,14);
  const axis=(left?new V(-.25,-1,-.21):new V(.18,-1,-.29)).normalize();
  const across=new V().crossVectors(axis,new V(0,0,1)).normalize();
  const ray=new T.Ray(),a=new V(),b=new V(),c=new V(),out=new V();
  const radius=(g:T.BufferGeometry)=>{
   const p=g.attributes.position,arr=g.index?.array;
   let far=0;
   for(let i=0;i<(arr?.length??p.count);i+=3){
    a.fromBufferAttribute(p,arr?.[i]??i);b.fromBufferAttribute(p,arr?.[i+1]??(i+1));c.fromBufferAttribute(p,arr?.[i+2]??(i+2));
    if(ray.intersectTriangle(a,b,c,false,out))far=Math.max(far,out.distanceTo(ray.origin));
   }
   return far;
  };
  try{
   for(const sleeve of [cuff,gown])assert.equal(!!sleeve.material.normalMap,!compact);
   for(const d of [2,9,15.7]){
    ray.origin.copy(start).addScaledVector(axis,d);
    for(let k=0;k<16;k++){
     ray.direction.copy(across).applyAxisAngle(axis,(k+.33)*Math.PI/8);
     const lining=radius(cuff.geometry);
     assert.ok(lining>radius(rubber),"exposed rubber "+grip+" "+compact+" "+d+" "+k);
     if(d>14)assert.ok(radius(gown.geometry)>lining,"exposed cuff");
    }
   }
  }finally{
   rubber.dispose();
   for(const m of [cuff,gown]){m.geometry.dispose();m.material.dispose()}
  }
 }
});
