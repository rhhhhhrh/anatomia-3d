import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {assemblies,individual} from "../app/atlas/porcine/assemblyCatalog";
import {locustMount,locustMountPin} from "../app/atlas/porcine/locustMount";

const folder="public/assets/atlas/study/";
const db=new Catalog(JSON.parse(readFileSync(folder+"index.json","utf8")) as IndexData);
const raw=new GLTFLoader().parseAsync(new Uint8Array(readFileSync(folder+"models/locust.glb")).buffer,"");
const set=assemblies.find(a=>a.id==="locust")!;
const key="locust-prothorax";
const v=T.Vector3;
async function geometry(id:string):Promise<T.BufferGeometry>{
 const m=(await raw).scene.children.find(o=>o.userData.partId===id) as T.Mesh;
 return m.geometry.clone();
}

test("bench collar is a local, repeatable fit of one non-cuttable loft",async()=>{
 assert.ok(!individual.has(key));
 for(const id of set.parts){
  const g=await geometry(id),part=db.byId.get(id)!;
  g.computeBoundingBox();g.computeBoundingSphere();
  const box=g.boundingBox!.clone();
  const {position:p,normal:n,color:c}=g.attributes,index=g.index!;
  const copy=p.array.slice(),normals=n.array.slice();
  locustMount(part,g);
  assert.ok(g.index===index&&g.attributes.color===c&&box.equals(g.boundingBox!),id);
  assert.deepEqual(p.array,copy,id);
  assert.deepEqual(n.array,normals,id);
  const {position:q,normal:qn}=g.attributes;
  if(id!==key){
   assert.ok(q===p&&qn===n,id);
   continue;
  }
  assert.notEqual(q,p);assert.notEqual(qn,n);
  assert.deepEqual(qn.array.subarray(974*3),n.array.subarray(974*3));
  let changed=0;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),dx=x-q.getX(i);
   assert.equal(p.getY(i),q.getY(i));
   assert.equal(p.getZ(i),q.getZ(i));
   if(dx===0)continue;
   assert.ok(i<974&&x< -99&&p.getY(i)<23&&dx>0&&dx<8);
   assert.ok(Math.abs(new v().fromBufferAttribute(qn,i).length()-1)<1e-5);
   changed++;
  }
  assert.ok(changed>0&&changed<250);
  for(let i=0;i<1944*3;i+=3){
   const area=(a:typeof p)=>{
    const u=(j:number)=>new v().fromBufferAttribute(a,index.getX(i+j));
    return u(1).sub(u(0)).cross(u(2).sub(u(0)));
   };
   const a=area(p),b=area(q);
   assert.ok(b.length()>.67*a.length()&&a.normalize().dot(b.normalize())>.66);
  }
  locustMount(part,g);
  assert.equal(g.attributes.position,q);
  const later=await geometry(id),revision=later.getAttribute("position");
  revision.setX(211,revision.getX(211)+.01);
  locustMount(part,later);
  assert.equal(later.attributes.position,revision);
 }
});

test("air tube and nerve sit behind the collar, still independently pickable when exposed",async()=>{
 const list=await Promise.all(["capsule","prothorax","tracheae","nerves"].map(async suffix=>{
  const id="locust-"+suffix;
  const mesh=new T.Mesh(await geometry(id),new T.MeshBasicMaterial({side:T.DoubleSide}));
  mesh.name=suffix;
  return mesh;
 }));
 const before=list[1].geometry.clone();
 const hits=(x:number,y:number)=>{
  const ray=new T.Raycaster(new v(x,y,60),new v(0,0,-1));
  return ray.intersectObjects(list,false).map(h=>h.object.name);
 };
 const earlier=[hits(-109,6.8),hits(-108,3.3)];
 assert.equal(earlier[0][0],"tracheae");
 assert.equal(earlier[1][0],"nerves");
 locustMount(db.byId.get(key)!,list[1].geometry);
 for(const [x,y,id] of [[-109,6.8,"tracheae"],[-108,3.3,"nerves"]] as const){
  const now=hits(x,y);
  assert.equal(now[0],"prothorax");
  assert.ok(now.includes(id));
 }
 const ray=new T.Raycaster(),forward=new v(.105,-.572,.818).normalize();
 const testView=(g:T.BufferGeometry)=>{
  list[1].geometry=g;
  let count=0;
  for(const x of [-111,-109,-107,-106])for(const y of [4,6,7]){
   ray.set(new v(x,y,9).addScaledVector(forward,60),forward.clone().negate());
   const first=ray.intersectObjects(list,false)[0]?.object;
   if(first===list[2]||first===list[3])count++;
  }
  return count;
 };
 assert.equal(testView(list[1].geometry),0);
 assert.ok(testView(before)>3);
});

test("restore only pins on the former collar, retain new and ambiguous positions",async()=>{
 const g=await geometry(key),old=g.attributes.position;
 const s=[{id:key,geometry:g,label:key,material:new T.MeshBasicMaterial()}];
 const m={part:key,local:new v().fromBufferAttribute(old,201).toArray()};
 assert.deepEqual(locustMountPin(m,s).toArray(),m.local);
 locustMount(db.byId.get(key)!,g);
 const pin=(p:T.Vector3,part=key)=>locustMountPin({part,local:p.toArray()},s);
 const p=g.attributes.position,index=g.index!;
 const blend=(attr:typeof p,i:number)=>{
  const result=new v();
  for(const [j,w] of [.17,.32,.51].entries()){
   result.addScaledVector(new v().fromBufferAttribute(attr,index.getX(i+j)),w);
  }
  return result;
 };
 let sampled=0;
 for(let i=0;i<1944*3;i+=51){
  const from=blend(old,i),to=blend(p,i);
  if(from.distanceTo(to)<.1)continue;
  const moved=pin(from);
  assert.ok(moved.distanceTo(to)<1e-8);
  assert.ok(pin(to).equals(to)&&pin(moved).equals(moved));
  assert.ok(pin(from,"locust-nerves").equals(from));
  const off=from.clone().lerp(to,.5);
  assert.ok(pin(off).equals(off));
  sampled++;
 }
 assert.ok(sampled>12);
 const improved=locustMountPin(m,s);
 assert.ok(improved.distanceTo(new v().fromBufferAttribute(p,201))<1e-7);
 assert.ok(new v().fromArray(m.local).distanceTo(improved)>6);
 const dorsal=blend(p,3*2500);
 assert.ok(pin(dorsal).equals(dorsal));
});
