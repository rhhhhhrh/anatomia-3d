import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {curvedPath} from "../app/atlas/porcine/curvedPath";
import {StrokeRelief} from "../app/atlas/porcine/StrokeRelief";

const V=T.Vector3;
const eye=new V(0,0,6);
function sheet(res:number){
 const g=new T.PlaneGeometry(4,4,res,res);
 g.setAttribute("rest",g.attributes.position.clone());
 const mesh=new T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>(g,new T.MeshStandardMaterial({side:T.DoubleSide}));
 mesh.material.userData.tissue="skin";
 mesh.userData.surface={geometry:g,id:"frog-wall",primary:true,material:mesh.material};
 return {mesh,source:g};
}
const shot=(x:number,y:number)=>new T.Raycaster(new V(x,y,5),new V(0,0,-1));
const hit=(mesh:T.Mesh,x:number,y:number)=>shot(x,y).intersectObject(mesh,false)[0];
function arc(a=0){
 const curve=Array.from({length:13},(_,i)=>new V(Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)-.5,0)
    .applyAxisAngle(new V(0,0,1),a));
 const center=curve.reduce((p,q)=>p.add(q),new V()).divideScalar(curve.length);
 const path=curvedPath(curve,eye.clone().add(center),()=>-1,32,6);
 assert.ok(path);return path;
}
test("bent openings have no chord between their endpoints",()=>{
 for(const res of [1,7,42])for(const a of [0,.36]){
  const trace=new StrokeRelief(),patch=sheet(res),{mesh,source}=patch;
  const path=arc(a);
  assert.ok(trace.showCurve([patch],path,32)&&trace.open);
  const lining=mesh.children[0] as T.Mesh;
  const bed=new T.Mesh(lining.geometry,lining.material);
  let gaps=0,missing=0,unopened=0,losing=0;
  for(const {a,b,side} of path.segments)for(let i=1;i<8;i++){
   const v=a.clone().lerp(b,i/8);
   if(hit(mesh,v.x,v.y))unopened++;
   const t=hit(bed,v.x,v.y);
   if(!t||t.point.z>1e-6)missing++;
   for(const coef of [-2.4,-1.48,-.93,-.67,-.25,.13,.5,.85,1.11,1.96,2.2]){
    const q=v.clone().addScaledVector(side,coef*path.half);
    if(!hit(mesh,q.x,q.y)&&!hit(bed,q.x,q.y)){gaps++}
   }
  }
  let inverted=0,small=0;
  const geo=mesh.geometry,p=geo.attributes.position,ids=geo.index!.array;
  for(let i=0;i<geo.drawRange.count;i+=3){
   const [A,B,C]=[0,1,2].map(j=>new V().fromBufferAttribute(p,ids[i+j]));
   const area=B.sub(A).cross(C.sub(A)).z;
   if(area< -1e-7)inverted++;
   if(Math.abs(area)<1e-11)small++;
  }
  for(let i=1;i<40;i++){
   const v=path.nodes[0].clone().lerp(path.nodes.at(-1)!,i/40);
   if(!hit(mesh,v.x,v.y))losing++;
  }
  assert.deepEqual({gaps,missing,unopened,losing,inverted,small},
   {gaps:0,missing:0,unopened:0,losing:0,inverted:0,small:0},"grid "+res+" angle "+a);
  trace.rest();
  assert.equal(mesh.geometry,source);
  assert.equal(mesh.children.length,0);
  trace.clear();source.dispose();mesh.material.dispose();
 }
});
