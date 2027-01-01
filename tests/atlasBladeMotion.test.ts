import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {BladeMotion} from "../app/atlas/porcine/BladeMotion";
import {incision} from "../app/atlas/porcine/incision";
import {StrokeRelief} from "../app/atlas/porcine/StrokeRelief";

const V=T.Vector3;
const eye=new V(0,0,6);
const a=new V(-1,0,0),b=new V(1,0,0),m=new V(0,0,0);
function plan(start=a,end=b,spread=5){
 const slit=incision([start,m,end],eye,()=>-1,11,spread);
 assert.ok(slit);return slit;
}
function sheet(res:number){
 const g=new T.PlaneGeometry(4,4,res,res);
 g.setAttribute("rest",g.attributes.position.clone());
 const mesh=new T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>(g,new T.MeshStandardMaterial({side:T.DoubleSide}));
 mesh.material.userData.tissue="skin";
 mesh.userData.surface={geometry:g,id:"frog-wall",primary:true,material:mesh.material};
 return {mesh,source:g};
}
const shot=(x:number,y:number)=>new T.Raycaster(new V(x,y,5),new V(0,0,-1));
const cut=(patch:ReturnType<typeof sheet>,trace:StrokeRelief,start=a,end=b,spread=5)=>
 trace.showLayers([patch],start,end,m,eye,spread,11,plan(start,end,spread));
const hit=(mesh:T.Mesh,x:number,y:number)=>shot(x,y).intersectObject(mesh,false)[0];

test("a moving tip physically parts the contacted draw mesh, with a finite recessed lining",()=>{
 for(const grid of [8,11,24]){
  const trace=new StrokeRelief(),patch=sheet(grid),{mesh,source}=patch;
  const original=source.attributes.position.array.slice(),indices=source.index!.array.slice();
  assert.ok(cut(patch,trace));
  assert.equal(mesh.children.length,1);
  const lining=mesh.children[0] as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;
  assert.equal(lining.name,"live-slit-lining");
  assert.equal(hit(mesh,.07,0),undefined);
  assert.equal(hit(mesh,.07,.026),undefined);
  assert.ok(hit(mesh,.07,.065).point.z>0);
  assert.ok(hit(mesh,.07,-.065).point.z>0);
  assert.equal(hit(mesh,-1.19,0).point.z,0);
  assert.equal(hit(mesh,1.13,0).point.z,0);
  assert.equal(hit(mesh,.201,.42).point.z,0);
  assert.equal(hit(lining,.07,0),undefined);
  const bed=new T.Mesh(lining.geometry,lining.material);
  assert.ok(hit(bed,.07,0).point.z<-.032);
  assert.ok(hit(bed,.07,plan().half*.8).point.z>hit(bed,.07,0).point.z);
  assert.equal(hit(bed,1.14,0),undefined);
  for(let x=-.975;x<.976;x+=.013)for(const y of [-.055,-.031,0,.006,.027,.052]){
   assert.ok(hit(mesh,x,y)||hit(bed,x,y),"hole at "+x+", "+y+" with grid "+grid);
  }
  const {position,rest,normal}=mesh.geometry.attributes;
  for(let i=0;i<mesh.geometry.drawRange.count;i+=3){
   const j=mesh.geometry.index!.getX(i);
   assert.ok(Math.abs(position.getX(j)-rest.getX(j))<1e-6);
   assert.ok(Math.abs(new V().fromBufferAttribute(normal,j).length()-1)<1e-5);
   assert.ok(Math.abs(position.getY(j)-rest.getY(j))<.051);
  }
  const live=mesh.geometry;
  assert.ok(cut(patch,trace,b,a));
  assert.equal(mesh.geometry,live);assert.equal(mesh.children[0],lining);
  assert.equal(hit(mesh,.07,0),undefined);
  assert.ok(cut(patch,trace,new V(0,1,0),new V(0,-1,0)));
  assert.equal(hit(mesh,.53,0).point.z,0);assert.equal(hit(mesh,0,.18),undefined);
  trace.rest();
  assert.equal(mesh.geometry,source);assert.equal(mesh.children.length,0);
  assert.deepEqual(source.attributes.position.array,original);
  assert.deepEqual(source.index!.array,indices);
  let disposed=0;
  for(const item of [live,lining.geometry,lining.material])item.addEventListener("dispose",()=>disposed++);
  assert.ok(cut(patch,trace));
  trace.clear();trace.clear();
  assert.equal(disposed,3);
  assert.equal(mesh.geometry,source);assert.equal(mesh.children.length,0);
 }
});

test("motion transports normals with the arched contact and does not invert the tissue",()=>{
 const p=new T.BufferAttribute(new Float64Array(3),3),n=p.clone();
 const original=new V(.28,.15,.928).normalize();
 const eu=new V(1,0,0),ev=new V(0,1,0),ew=new V(0,0,1),du=new V().crossVectors(original,ev).normalize(),dv=new V().crossVectors(original,du);
 for(const width of [3,5,13,24]){
  const opening=plan(a,b,width);
  const blade=new BladeMotion(opening,.087,.12,.31,1);
  const project=(at:T.Vector3)=>{
   const t=(at.x+1)*.5,z=(at.z-blade.bow*(4*t*(1-t)))/blade.reach;
   p.setXYZ(0,at.x,at.y,at.z);n.setXYZ(0,original.x,original.y,original.z);
   blade.apply(t,at.y/blade.radius,z,0,p,n);return new V().fromBufferAttribute(p,0);
  };
  for(const x of [-.91,-.54,.017,.74,.94])for(const y of [-.87,-.44,-.13,.02,.51,.77])for(const z of [-.71,-.26,.01,.31,.78]){
   const at=new V(x,y*blade.radius,z*blade.reach+blade.bow*(1-x*x));
   const diff=(v:T.Vector3)=>project(at.clone().addScaledVector(v,1e-6)).sub(project(at.clone().addScaledVector(v,-1e-6))).multiplyScalar(5e5);
   const check=diff(du).cross(diff(dv)).normalize();
   project(at);
   assert.ok(new V().fromBufferAttribute(n,0).distanceTo(check)<1e-7);
   assert.ok(diff(eu).cross(diff(ev)).dot(diff(ew))>.17);
  }
 }
});

test("a mounted observation layer follows the opening without a second lining or a retained hit target",()=>{
 const trace=new StrokeRelief(),base=sheet(7),coat=sheet(8);
 coat.mesh.userData.surface.id="fish-lateral";
 assert.ok(trace.showLayers([base,coat],a,b,m,eye,5,11,plan()));
 assert.equal(base.mesh.children.length,1);assert.equal(coat.mesh.children.length,0);
 assert.equal(hit(base.mesh,.07,0),undefined);assert.equal(hit(coat.mesh,.07,0),undefined);
 assert.equal(trace.showLayers([base,coat],a,a,m,eye,5,11,plan()),false);
 for(const patch of [base,coat]){
  assert.equal(patch.mesh.children.length,0);assert.equal(patch.mesh.geometry,patch.source);
 }
 trace.clear();
});

test("a thin mounted wall exposes the space behind it only after the stroke reaches its return",()=>{
 const trace=new StrokeRelief();
 const upper=sheet(8),lower=sheet(11);
 const stock=new T.BufferGeometry();
 const A=upper.source.toNonIndexed(),B=lower.source.toNonIndexed();
 const g=new T.MeshPhysicalMaterial({vertexColors:true});
 let releases=0;g.addEventListener("dispose",()=>releases++);
 B.translate(0,0,-.052);
 for(const attr of ["position","normal"]){
  const input=attr==="normal"?B.attributes.normal.array.map(v=>-v):B.attributes.position.array;
  stock.setAttribute(attr,new T.Float32BufferAttribute([...A.attributes[attr].array,...input],3));
 }
 const size=stock.attributes.position.count;
 stock.setAttribute("atlasWild",new T.BufferAttribute(new Float32Array(size*4),4));
 stock.setAttribute("flankTissue",new T.BufferAttribute(new Float32Array(size).fill(1,A.attributes.position.count),1));
 const node=upper.mesh;node.userData.surface.id="fish-wall";node.geometry=stock;
 const preview={mesh:node,source:stock,lining:g};
 for(const depth of [3,11,3,11]){
  const slit=incision([a,m,b],eye,()=>-1,depth,5);
  assert.ok(slit);
  assert.ok(trace.showLayers([preview],a,b,m,eye,5,depth,slit));
  assert.ok(trace.open);
  const wall=node.children[0] as T.Mesh;
  assert.equal(wall.material,g);
  const screen=new T.Mesh(wall.geometry,new T.MeshStandardMaterial({side:T.DoubleSide}));
  if(depth<5){
   assert.ok(hit(node,.123,0).point.z<-.05);
   const floor=hit(screen,.123,0);
   assert.ok(floor&&floor.point.z>-.032&&floor.point.z<0);
  }else{
   assert.equal(hit(node,.123,0),undefined);
   assert.equal(hit(screen,.123,0),undefined);
   // Check a ray between the tapered return and the outer edge.
   assert.ok(hit(screen,.123,slit.half*.78));
   for(let i=1;i<100;i++){
    const y=slit.half*i/85;
    const above=hit(node,.123,y),inside=hit(screen,.123,y);
    if(i<35)assert.equal(inside,undefined);
    if(i>=51)assert.ok(above||inside,"unlined wall at "+y);
   }
  }
  assert.equal(stock.drawRange.count,Infinity);
 }
 trace.clear();
 assert.equal(trace.open,false);assert.equal(releases,0);
 g.dispose();assert.equal(releases,1);
});
