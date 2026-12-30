import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {firstHit} from "../app/atlas/porcine/firstHit";
import {SurfacePress} from "../app/atlas/porcine/SurfacePress";
import {StrokeRelief} from "../app/atlas/porcine/StrokeRelief";
import {Tray,bounds} from "../app/atlas/porcine/Tray";
import type {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";

const V=T.Vector3;
function cast(from:T.Vector3,to=new V()){
 return new T.Raycaster(from,to.clone().sub(from).normalize());
}
function visible(node:T.Object3D){
 for(let p:T.Object3D|null=node;p;p=p.parent)if(!p.visible)return false;
 return true;
}
function check(r:T.Raycaster,root:T.Object3D,recursive=true,accept?:(o:T.Object3D)=>boolean){
 const saved=r.ray.clone(),near=r.near,far=r.far;
 const actual=firstHit(r,root,recursive,accept);
 const expected=r.intersectObject(root,recursive).find(h=>!accept||accept(h.object));
 assert.ok(r.ray.equals(saved));assert.equal(r.near,near);assert.equal(r.far,far);
 assert.ok(actual?.object===expected?.object,"different object");
 assert.equal(actual?.distance,expected?.distance);
 if(expected)assert.ok(actual?.point.equals(expected.point));
 return actual;
}

test("matches closest world hit, stable ties, layers, hidden parents and no-op lip raycasts",()=>{
 const root=new T.Group(),hidden=new T.Group(),nested=new T.Group();
 const geo=new T.SphereGeometry(1,32,16),m=new T.MeshBasicMaterial();
 const a=new T.Mesh(geo,m),b=new T.Mesh(geo,m),c=new T.Mesh(geo,m),lip=new T.Mesh(geo,m);
 root.rotation.set(.38,-.64,.24);root.position.set(-3,2,5);root.scale.set(1.3,.7,1.4);
 nested.rotation.set(.19,.23,-.1);nested.scale.set(-.7,1.3,1.2);
 b.position.z=2;hidden.visible=false;hidden.add(b);
 lip.position.z=4;lip.raycast=()=>{};
 root.add(nested);nested.add(lip,hidden,a,c);root.updateMatrixWorld(true);
 const ray=cast(nested.localToWorld(new V(0,0,7)),nested.localToWorld(new V()));
 assert.ok(!check(ray,root,false));
 assert.ok(check(ray,root)?.object===b);
 assert.ok(check(ray,root,true,visible)?.object===a);
 a.layers.set(2);root.layers.set(2);nested.layers.set(2);
 assert.ok(check(ray,root,true,visible)?.object===c);
 ray.layers.set(2);assert.ok(check(ray,root,true,visible)?.object===a);
 for(const side of [T.BackSide,T.FrontSide,T.DoubleSide] as const){
  m.side=side;
  for(let i=0;i<29;i++){
   const o=nested.localToWorld(new V(2*Math.cos(i),1.4*Math.sin(i),3.1));
   const u=nested.localToWorld(new V(.45*Math.cos(i),.2*Math.sin(i),0));
   const r=cast(o,u);r.layers.set(2);
   const first=check(r,root,true,visible)!;
   r.far=r.near=first.distance;check(r,root,true,visible);
   r.near=0;r.far=first.distance-1e-7;assert.ok(!check(r,root,true,visible));
   r.near=first.distance+1e-7;r.far=Infinity;check(r,root,true,visible);
  }
 }
});

test("respects indexed, expanded, unaligned and grouped draw ranges, including exact edge rays",()=>{
 const geo=new T.BoxGeometry(4,4,4,9,9,9);
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
 for(const g of [geo,geo.toNonIndexed()]){
  const mesh=new T.Mesh(g,mat),grouped=new T.Mesh(g,[mat,mat,mat,mat,mat,mat]);
  const count=g.index?.count??g.attributes.position.count;
  for(const [start,n] of [[0,Infinity],[count/2,Infinity],[count-42,42],[0,0],[7,count-10],[0,count-8]]){
   g.setDrawRange(start,n);
   for(const p of [0,2,-2,2.01]){
    const r=cast(new V(p,0,5),new V(p,0,0));
    check(r,mesh);check(r,grouped);
   }
  }
 }
});

test("refits after position/index versions and replacements without retaining displaced geometry",()=>{
 // All selected triangles start wholly off the queried ray. The unused
 // vertices keep the geometry's bounding sphere and box valid throughout.
 const g=new T.BufferGeometry(),xyz:number[]=[];
 for(let i=0;i<120;i++)xyz.push(8,-1,0,10,-1,0,9,1,0);
 xyz.push(-1,-1,0,1,-1,0,0,1,0);
 const p=new T.Float32BufferAttribute(xyz,3);g.setAttribute("position",p);
 g.setIndex(Array.from({length:360},(_,i)=>i));g.computeBoundingBox();g.computeBoundingSphere();
 const m=new T.Mesh(g,new T.MeshBasicMaterial()),r=cast(new V(0,0,2));
 assert.ok(!check(r,m));
 for(let i=0;i<3;i++)p.setX(i,p.getX(i)-9);p.needsUpdate=true;
 assert.ok(check(r,m));
 const clean=new T.Float32BufferAttribute(xyz,3);
 clean.needsUpdate=true;g.setAttribute("position",clean);
 assert.ok(!check(r,m));
 const index=g.index!;
 index.setXYZ(0,360,361,362);index.needsUpdate=true;
 assert.ok(check(r,m));
 const restored=new T.Uint16BufferAttribute(Array.from({length:360},(_,i)=>i),1);
 restored.needsUpdate=true;g.setIndex(restored);
 assert.ok(!check(r,m));
 m.geometry=new T.PlaneGeometry(2,2,24,24);
 const held=check(r,m)!;m.geometry=g;assert.ok(!check(r,m));
 assert.ok(held.point.equals(new V()));
});

test("real frog wall retains pressure, stroke, restore and tray undo/redo hits",async()=>{
 const folder=new URL("../public/assets/atlas/study/",import.meta.url),id="frog-wall";
 const {parts}=JSON.parse(readFileSync(new URL("index.json",folder),"utf8")) as IndexData;
 const part=parts.find(p=>p.id===id)!;
 const bytes=readFileSync(new URL("models/"+part.file+".glb",folder));
 const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer,"");
 const geometry=(gltf.scene.getObjectByName(id) as T.Mesh).geometry;
 const material=new T.MeshStandardMaterial({side:T.DoubleSide});
 const surfaces=[{id,geometry,material,label:id,primary:true}];
 const source={surfaces,...bounds(surfaces),rotation:new T.Quaternion()};
 const deck={id:"frog",assembly:{parts:[id]},load:async()=>source,sweep(){},dispose(){}} as unknown as SpecimenDeck;
 const tray=new Tray(),press=new SurfacePress(),groove=new StrokeRelief();
 try{
  assert.ok(await tray.add(deck,false));
  const body=tray.current.body,node=body.group.children[0] as T.Mesh;
  const eye=new V(0,-6,180);
  const ray=(y=-6)=>cast(body.point(eye),body.point(new V(0,y,10)));
  const hit=(y=-6)=>check(ray(y),tray.root,true,visible)!;
  const sourceHit=hit(),point=body.native(sourceHit.point);
  const dir=point.clone().sub(eye).normalize();
  assert.ok(press.touch(body,id,point,dir,"scalpel"));
  const pushed=hit().distance;
  assert.ok(pushed>sourceHit.distance);
  assert.equal(press.rest(()=>hit().distance),sourceHit.distance);
  assert.equal(hit().distance,pushed);
  press.release(100);press.relax(205);
  assert.ok(hit().distance<pushed);press.clear();
  const start=body.native(hit(-23).point),end=body.native(hit(11).point);
  assert.ok(groove.show(node,geometry,start,end,point,eye,12,18));
  check(ray(),tray.root,true,visible);groove.rest();assert.equal(hit().distance,sourceHit.distance);
  assert.ok(tray.turn(new V(.3,.6,.1).normalize(),.65));hit();
  tray.undo();assert.equal(hit().distance,sourceHit.distance);
  tray.redo();hit();
 }finally{
  press.clear();groove.clear();tray.dispose();material.dispose();
 }
});
