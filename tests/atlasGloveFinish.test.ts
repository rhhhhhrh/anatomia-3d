import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {gloveGeometry,pinchGrip,ringGrip} from "../app/atlas/porcine/gloveGeometry";
import {filmLip} from "../app/atlas/porcine/glovePleats";
import {buildBench,jawSpan} from "../app/atlas/porcine/benchAssets";
import {ToolBounce} from "../app/atlas/porcine/ToolBounce";

const V=T.Vector3;
test("both sides of a glove pleat follow its actual off-axis height gradient",()=>{
 const a=new V(.48,.74,.25).normalize(),b=new V().crossVectors(a,new V(0,1,0)).normalize();
 const eps=1e-5,slope=new V();
 for(const lean of [-.53,.16,.7])for(const width of [.18,1.28,2.15]){
  const height=(d:number)=>filmLip(new V(),a,b,d,lean,width,.25);
  assert.ok(height(0)<0&&height(1.45*width)>height(-1.45*width));
  for(let q=-4;q<=4;q+=.1){
   const d=q*width;
   filmLip(slope.set(0,0,0),a,b,d,lean,width,.25);
   for(const axis of [a,b]){
    const step=eps*(axis===a?1:lean);
    const measured=(height(d+step)-height(d-step))/(2*eps);
    assert.ok(Math.abs(measured+slope.dot(axis))<1e-6);
   }
  }
 }
});

test("moving fingers retain bounded film normals across repeated tool changes",()=>{
 const grip=gloveGeometry("right",true),pinch=pinchGrip(grip);
 const rings=ringGrip(true);
 const a=new V(),b=new V();
 for(const {mesh,move} of [{mesh:grip,move:(jaw:number)=>pinch(jaw*.016)},rings]){
  const {position,normal,gripFold,gripRest}=mesh.attributes;
  const rest=gripRest.array.slice(),film=gripFold.array.slice();
  move(.28);
  const n=normal.array.slice(),p=position.array.slice();
  for(const jaw of [.7,.13,.47,.28]){
   move(jaw);
   const raw=mesh.clone();raw.computeVertexNormals();
   let changed=0;
   for(let i=0;i<normal.count;i++){
    a.fromBufferAttribute(normal,i);b.fromBufferAttribute(raw.attributes.normal,i);
    const dot=a.dot(b);
    assert.ok(Math.abs(a.lengthSq()-1)<1e-5&&dot>.95);
    if(dot<.994)changed++;
   }
   assert.ok(changed>normal.count*.04);
   raw.dispose();
  }
  assert.deepEqual(position.array,p);
  assert.deepEqual(normal.array,n);
  assert.deepEqual(gripFold.array,film);assert.deepEqual(gripRest.array,rest);
  mesh.dispose();
 }
});

test("the narrow polished return is a separate slope with independent tool lighting",()=>{
 const {root,tools}=buildBench();
 const metal=(name:string)=>(root.getObjectByName(name) as T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>);
 const blade=metal("scalpel.blade"),edge=metal("scalpel.burnish");
 const asset=metal("scalpel.satin"),table=metal("bench.table.satin");
 assert.notEqual(asset.material,table.material);
 assert.equal(edge.material.bumpMap,blade.material.bumpMap);
 assert.ok(edge.material.roughness<blade.material.roughness&&blade.material.roughness<asset.material.roughness);
 const profile:number[][]=[];
 for(const mesh of [blade,edge]){
  const p=mesh.geometry.attributes.position;
  for(let i=0;i<p.count;i++)if(Math.abs(p.getY(i)+1.274)<1e-5&&p.getZ(i)>0&&p.getX(i)>.1)
   profile.push([p.getX(i),p.getZ(i)]);
 }
 const flat=profile.find(p=>Math.abs(p[0]-.12284)<1e-5)!;
 const lip=profile.find(p=>p[0]>.20&&p[0]<.22)!;
 const end=profile.find(p=>Math.abs(p[0]-.227)<1e-5)!;
 assert.ok(flat&&lip&&end&&flat[1]>lip[1]&&lip[1]>end[1]);
 assert.ok((lip[1]-end[1])/(end[0]-lip[0])>1.35*(flat[1]-lip[1])/(lip[0]-flat[0]));
 assert.ok(Math.abs(jawSpan(tools.forceps).length()-.064)<1e-6);
 const original=table.material.onBeforeCompile,hook=edge.material.onBeforeCompile;
 const bounce=new ToolBounce(Object.values(tools));
 assert.equal(table.material.onBeforeCompile,original);
 const shader={...T.ShaderLib.physical,uniforms:{}};
 edge.material.onBeforeCompile(shader as Parameters<typeof hook>[0],{} as T.WebGLRenderer);
 assert.match(shader.fragmentShader,/patina/);
 assert.match(shader.fragmentShader,/toolLocalColor/);
 bounce.dispose();assert.equal(edge.material.onBeforeCompile,hook);
 let calls=0,faces=0;
 for(const tool of Object.values(tools))tool.traverse(o=>{
  if(o instanceof T.Mesh){calls++;faces+=o.geometry.index!.count/3}
 });
 assert.ok(calls<=18&&faces<19000);
});
