import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {SurfacePress} from "../app/atlas/porcine/SurfacePress";
import {TissueFlex} from "../app/atlas/porcine/TissueFlex";
import {Fragment} from "../app/atlas/porcine/Tray";
import type {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Rasterizer} from "../app/atlas/softwareRaster";

const V=T.Vector3,contact=new V(),down=new V(0,0,-1);
const key="frog-wall",other="frog-stomach";
function model(assembly=true){
 const deck=(assembly?{id:"frog",assembly:{parts:[key,other]}}:{id:"pig-eye"}) as unknown as SpecimenDeck;
 const surface=(id:string,x=0)=>{
  const g=new T.PlaneGeometry(4,4,40,40).translate(x,0,0);
  const material=new T.MeshStandardMaterial();
  material.userData.tissue="organ";
  return {id,label:id,geometry:g,material};
 };
 const surfaces=[surface(key),{...surface(key),face:true},surface(other),surface(key,5)];
 const body=new Fragment(deck,1,surfaces,[],1);
 body.group.scale.setScalar(.4);
 return {body,originals:surfaces.map(s=>s.geometry),meshes:body.group.children as T.Mesh<T.BufferGeometry>[]};
}
const centreIndex=20*41+20;

test("pressure follows a moving local mark, restores old patches and preserves the native surfaces",()=>{
 const {body,meshes:[a,b,c,e],originals:[g,h,j,k]}=model();
 const press=new SurfacePress(),saved=g.attributes.position.array.slice(),normal=g.attributes.normal.array.slice();
 const input=down.clone().multiplyScalar(7);
 assert.ok(press.touch(body,key,contact,input,"scalpel"));
 const display=a.geometry;
 assert.notEqual(display,g);assert.notEqual(b.geometry,h);assert.equal(c.geometry,j);assert.equal(e.geometry,k);
 const p=display.attributes.position,n=display.attributes.normal;
 const mark=press.adjust(body,key,contact),recovered=body.native(body.point(mark));
 assert.ok(mark.z<0&&mark.z>-.18&&recovered.distanceTo(mark)<1e-7);
 assert.equal(input.z,-7);assert.equal(contact.z,0);
 assert.ok(Math.abs(p.getZ(centreIndex)-mark.z)<1e-7);
 assert.equal(press.adjust(body,other,contact),contact);
 assert.equal(press.adjust(body,undefined,contact),contact);
 assert.deepEqual(p.array,b.geometry.attributes.position.array);
 assert.ok(n.array.some((x,i)=>x!==normal[i]));
 for(let i=0;i<n.count;i++){
  assert.ok(Math.abs(new V().fromBufferAttribute(n,i).length()-1)<1e-6);
  assert.ok(n.getZ(i)>.75);
 }
 const once=p.array.slice();
 assert.ok(press.touch(body,key,contact,down,"scalpel"));assert.deepEqual(p.array,once);
 for(let i=1;i<=14;i++){
  const hit=new V(i*.1,0,0);
  assert.ok(press.touch(body,key,hit,down,"scalpel"));
  assert.equal(a.geometry,display);
  assert.ok(Math.abs(p.getZ(centreIndex+i)-press.adjust(body,key,hit).z)<1e-6);
 }
 assert.equal(p.getZ(centreIndex),0);assert.equal(n.getX(centreIndex),0);
 assert.ok(press.touch(body,key,new V(5,0,0),down,"scalpel"));
 assert.deepEqual(p.array,saved);assert.deepEqual(n.array,normal);
 assert.notEqual(e.geometry,k);assert.ok(e.geometry.attributes.position.getZ(centreIndex)<0);
 assert.deepEqual(g.attributes.position.array,saved);assert.deepEqual(g.attributes.normal.array,normal);
 assert.equal(body.edited,false);
 press.clear();press.clear();assert.equal(press.active,false);
 assert.equal(a.geometry,g);assert.equal(b.geometry,h);assert.equal(c.geometry,j);assert.equal(e.geometry,k);
});

test("restoring the original for ray tests is nested, exception safe and non-accumulating",()=>{
 const {body,meshes:[mesh],originals:[g]}=model(false);
 const press=new SurfacePress();
 assert.ok(press.touch(body,key,contact,down,"scissors"));
 const temp=mesh.geometry;body.group.updateMatrixWorld(true);
 const ray=new T.Raycaster(body.point(new V(0,0,2)),down);
 const trace=()=>ray.intersectObject(mesh,false)[0].point.z;
 const mark=press.adjust(body,undefined,contact);
 assert.ok(mark.z<0);assert.ok(Math.abs(trace()-mark.z*.4)<1e-6);
 assert.ok(Math.abs(press.rest(()=>press.rest(trace)))<1e-7);
 assert.throws(()=>press.rest(()=>{assert.equal(mesh.geometry,g);throw Error("aborted")}),/aborted/);
 assert.equal(mesh.geometry,temp);assert.equal(press.active,true);
 let disposal=0;temp.addEventListener("dispose",()=>disposal++);
 press.release(0);press.release(70);assert.ok(press.easing);
 press.relax(105);assert.ok(Math.abs(press.adjust(body,key,contact).z-.5*mark.z)<1e-7);
 assert.ok(Math.abs(trace()-.2*mark.z)<1e-6);
 press.relax(215);assert.equal(mesh.geometry,g);assert.equal(disposal,1);
 assert.ok(!press.active&&!press.easing);
 assert.ok(press.touch(body,key,contact,down,"scissors"));
 press.rest(()=>press.clear());
 assert.equal(mesh.geometry,g);assert.ok(!press.active);
});

test("a press cannot claim hidden, rigid or uncuttable parts, another tool or the active pull",()=>{
 const {body,meshes,originals}=model(),press=new SurfacePress();
 const touch=()=>press.touch(body,key,contact,down,"scalpel");
 assert.ok(!press.touch(body,undefined,contact,down,"scalpel"));
 assert.ok(!press.touch(body,key,new V(42,0,0),down,"scalpel"));
 assert.ok(!press.touch(body,key,contact,new V(),"scalpel"));
 assert.ok(!press.touch(body,key,new V(NaN,0,0),down,"scissors"));
 meshes[0].visible=meshes[1].visible=false;assert.ok(!touch());
 meshes[0].visible=meshes[1].visible=true;
 for(const s of body.surfaces)s.material.userData.tissue="bone";
 assert.ok(!touch());
 for(const s of body.surfaces)s.material.userData.tissue="skin";
 const pull=new TissueFlex();
 assert.ok(pull.begin(body,key,contact));pull.move(new V(0,.1,0));
 const pulled=meshes[0].geometry;
 assert.ok(!touch());assert.equal(meshes[0].geometry,pulled);pull.clear();
 assert.ok(touch());
 assert.ok(!press.touch(body,other,contact,down,"scalpel"));
 assert.ok(!press.touch(body,key,contact,down,"scissors"));
 assert.ok(!press.touch(model().body,key,contact,down,"scalpel"));
 assert.equal(meshes[2].geometry,originals[2]);
 press.release(100);assert.ok(press.touch(body,other,contact,down,"scissors"));
 assert.equal(meshes[0].geometry,originals[0]);assert.notEqual(meshes[2].geometry,originals[2]);
 press.release(110);press.relax(Infinity);assert.equal(press.active,false);
});

test("software projection resolves the same indentation as geometry, then returns to its initial depth",()=>{
 const {body,meshes:[mesh]}=model();
 const press=new SurfacePress(),scene=new T.Scene();
 scene.add(body.group);body.group.position.setScalar(0);
 const camera=new T.PerspectiveCamera(35,1,.05,100);
 const target=body.point(contact);camera.position.copy(target);camera.position.z+=2;
 camera.lookAt(target);camera.updateMatrixWorld(true);
 for(const m of body.group.children)m.visible=m===mesh;
 function render(){
  scene.updateMatrixWorld(true);
  const raster=new Rasterizer(),frame=raster.prepare(scene,camera,128,128);
  frame.surfaces.forEach((s,i)=>{raster.project(s);raster.triangles(frame,i,s.first,s.end)});
  return frame.layers[0].z;
 }
 const rest=render();assert.ok(press.touch(body,key,contact,down,"scalpel"));
 const image=render(),centre=64*128+64;
 assert.ok(Number.isFinite(image[centre])&&image[centre]<rest[centre]-.01);
 assert.deepEqual(press.rest(render),rest);press.clear();assert.deepEqual(render(),rest);
});

test("grazing contact does not invert the surface and rigid or unsupported assemblies remain intact",()=>{
 const {body,meshes:[mesh]}=model();
 const press=new SurfacePress(),ray=new V(1,.04,-.01);
 assert.ok(press.touch(body,key,contact,ray,"scalpel"));
 const first=press.adjust(body,key,contact).length();
 const {position:p,normal:n}=mesh.geometry.attributes;
 for(let i=0;i<p.count;i++){
  if(i%41)assert.ok(p.getX(i)>p.getX(i-1));
  assert.ok(n.getZ(i)>.99);
 }
 press.clear();
 for(const s of body.surfaces)s.material.userData.tissue="cartilage";
 assert.ok(press.touch(body,key,contact,ray,"scalpel"));
 assert.ok(press.adjust(body,key,contact).length()<first);
 press.clear();
 for(const id of ["frog-not-a-cuttable-part","fish-ribs"]){
  const b=new Fragment(body.deck,2,[{...body.surfaces[0],id}],[],1);
  assert.ok(!press.touch(b,id,contact,down,"scissors"));
  assert.ok(!press.active);
 }
});
