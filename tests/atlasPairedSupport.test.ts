import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {Trackball} from "../app/atlas/porcine/manipulation";
import {Tray} from "../app/atlas/porcine/Tray";
import {disposeTree} from "../app/atlas/porcine/BenchViewport";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {CutReview,matchingCut} from "../app/atlas/porcine/CutReview";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {gloveUnit,holdPair,palmAcross,type Payload} from "../app/atlas/porcine/pairedSupport";

const V=T.Vector3,Q=T.Quaternion;
const axis=new V(.4,1,.2).normalize();
const view=new Q().setFromRotationMatrix(new T.Matrix4().lookAt(new V(.105,-.572,.818),new V(),new V(0,0,1)));

test("large broad sections are passed to another palm, while globes, plugs and long slivers use forceps",()=>{
 const grip=(a:number,b:number,c:number,fan=false)=>holdPair(a*gloveUnit,b*gloveUnit,c*gloveUnit,fan);
 assert.ok(grip(82,71,45).paired);
 assert.equal(grip(30,24,20).paired,false);
 assert.equal(grip(82,23,19).paired,false);
 assert.equal(grip(90,65,20).paired,false);
 const a=grip(82,71,45),b=grip(82,71,45,true);
 assert.ok(a.reach<b.reach&&b.reach<b.frame&&a.aim<a.reach);
 assert.ok(Math.abs(palmAcross(view).length()-1)<1e-7);
});

function extent(mesh:T.Mesh,direction:T.Vector3){
 const p=mesh.geometry.attributes.position,v=new V();
 let edge=-Infinity;
 for(let i=0;i<p.count;i++)edge=Math.max(edge,v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).dot(direction));
 return edge;
}
// Check actual contact on the moving side in an independent voxel hash.
// Only an occupied sample counts, not the part's bounding volume.
function meets(mesh:T.Mesh,load:Payload){
 const p=mesh.geometry.attributes.position;
 const bins=new Set<number>(),v=new V();
 const key=(x:number,y:number,z:number)=>x+2048*y+4194304*z;
 const index=(x:number)=>Math.floor(x/1.35);
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i);
  bins.add(key(index(v.x),index(v.y),index(v.z)));
 }
 const m=mesh.matrixWorld.clone().invert().multiply(load.frame.matrixWorld);
 for(let i=0;i<load.points.length;i+=3){
  v.fromArray(load.points,i).applyMatrix4(m);
  if(bins.has(key(index(v.x),index(v.y),index(v.z))))return true;
 }
 return false;
}

// During transfer a fingertip can touch the side of the section before
// the palm lies under it. Check distance in all three glove coordinates.
function nearDigit(mesh:T.Mesh,load:Payload,range:number){
 const p=mesh.geometry.attributes.position;
 const bins=new Map<number,T.Vector3[]>();
 const key=(x:number,y:number,z:number)=>x+2048*y+4194304*z;
 const index=(x:number)=>Math.floor(x/range);
 for(let i=0;i<p.count;i++){
  const v=new V().fromBufferAttribute(p,i);
  const k=key(index(v.x),index(v.y),index(v.z));
  const group=bins.get(k);
  if(group)group.push(v);else bins.set(k,[v]);
 }
 const m=mesh.matrixWorld.clone().invert().multiply(load.frame.matrixWorld),v=new V();
 for(let i=0;i<load.points.length;i+=3){
  v.fromArray(load.points,i).applyMatrix4(m);
  const k=key(index(v.x),index(v.y),index(v.z));
  for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
   const points=bins.get(k+key(x,y,z));
   if(points?.some(p=>p.distanceToSquared(v)<=range*range))return true;
  }
 }
 return false;
}

test("both real glove meshes keep a separating plane and meet a lifted heart or flat lobe after turning",async()=>{
 const base=new URL("../public/assets/atlas/study/",import.meta.url);
 const db=new Catalog(JSON.parse(readFileSync(new URL("index.json",base),"utf8")) as IndexData);
 const read=modelBuffers.read,cancel=globalThis.cancelAnimationFrame;
 globalThis.cancelAnimationFrame??=()=>{};
 modelBuffers.read=async url=>{
  const file=url.split("?")[0].split("/").at(-1)!;
  assert.match(file,/^[a-zA-Z0-9_-]+\.glb$/);
  return new Uint8Array(readFileSync(new URL("models/"+file,base))).buffer;
 };
 try{
  for(const id of ["heart","frog-liver"]){
   const tray=new Tray(),held=new HeldView(true);
   let review:CutReview|undefined;
   try{
    assert.ok(await tray.add(new SpecimenDeck(id,db),true));
    const n=new V(0,1,0);
    assert.ok(await tray.cut(new T.Plane(n,-n.dot(tray.current.body.center)),true));
    const rows=tray.state.items,frame=tray.state;
    const before=rows.map(row=>row.body.group.matrixWorld.clone());
    const match=matchingCut(tray.current.body,rows);
    assert.ok(match);
    review=new CutReview(match,rows);
    review.place(held);
    assert.ok(review.layout.paired);
    const across=palmAcross(view),shade=across.clone().negate();
    const left=held.root.getObjectByName("glove.left")!.children[0] as T.Mesh;
    const original=Float32Array.from(left.geometry.attributes.position.array);
    const show=(percent:number)=>{
     review!.set(percent,view);
     const load=review!.loadAt(percent,view);
     assert.ok(load&&load.points.length);
     held.carry(load);
     const node=held.root.getObjectByName("glove.receiving")!;
     assert.ok(node.visible&&node.matrixWorld.determinant()<0);
     const mesh=node.children[0] as T.Mesh;
     assert.ok(extent(left,across)+extent(mesh,shade)<=-.99*gloveUnit,id+" "+percent+" clearance");
     assert.ok(load.rolling);
     if(percent>=50&&percent<=65)assert.ok(nearDigit(mesh,load,3.1),id+" "+percent+" handoff");
     if(percent>=84)assert.ok(meets(mesh,load),id+" "+percent+" pad");
     return node.matrixWorld.clone();
    };
    for(const pct of [1,27,39,50,55,60,65,84,90,100])show(pct);
    const normal=review.grip.clone(),open=show(100);
    for(const theta of [.69,1.38,2.1,Math.PI,4.52,5.37]){
     review.grip.copy(normal).premultiply(new Q().setFromAxisAngle(axis,theta));
     const turned=show(100);
     const {x,y,z,w}=review.grip;
     review.grip.set(-x,-y,-z,-w);
     assert.ok(show(100).equals(turned));
    }
    if(id==="frog-liver"){
     // A long drag on the open lobe used to cause a 177° snap when closing
     // from 54% to 53%. Exercise the same trackball and sampled 3D fragment.
     for(const [dx,dy] of [[-600,100],[-550,270],[595,-98]]){
      const track=new Trackball(view,600,normal,new T.Vector2());
      track.turn(new T.Vector2(0,dy));
      review.grip.copy(track.turn(new T.Vector2(dx,dy)));
      const pose=(pct:number)=>{
       review!.set(pct,view);
       const load=review!.loadAt(pct,view);
       assert.ok(load);
       if(pct>=50&&pct<=56)held.carry(load);
       return load.frame.quaternion.clone();
      };
      const full=pose(100);
      let previous=full,largest=0;
      for(let pct=99;pct>=1;pct--){
       const rotation=pose(pct);
       largest=Math.max(largest,previous.angleTo(rotation));
       previous=rotation;
      }
      assert.ok(largest<.32,"single slider step rotated "+T.MathUtils.radToDeg(largest)+" degrees");
      assert.ok(previous.angleTo(new Q())<1e-6);
      assert.ok(pose(100).angleTo(full)<1e-6);
     }
     const reference=review.attitude.clone();
     review.grip.copy(normal).premultiply(new Q().setFromAxisAngle(axis,Math.PI));
     const halfway=(pct:number)=>{
      review!.set(pct,view);
      return review!.loadAt(pct,view)!.frame.quaternion.clone();
     };
     const joined=halfway(53);
     for(const angle of [.5,2.4,Math.PI,5.9,0]){
      review.turnBase(reference.clone().premultiply(new Q().setFromAxisAngle(axis,angle)));
      review.place(held);
      assert.ok(halfway(53).angleTo(joined)<1e-6,"both pieces turn together before release");
     }
     halfway(100);
     const fixed=review.grip.clone();
     review.turnBase(reference.clone().premultiply(new Q().setFromAxisAngle(axis,.5)));
     assert.ok(review.grip.equals(fixed),"opening allows independent inspection");
     review.turnBase(reference);
     review.place(held);
    }
    review.grip.copy(normal);
    assert.ok(show(100).equals(open));
    review.set(0,view);held.releaseTool();
    assert.equal(review.loadAt(0,view),undefined);
    assert.ok(!held.root.getObjectByName("glove.receiving")!.visible);
    assert.deepEqual(left.geometry.attributes.position.array,original);
    assert.equal(held.root.children.filter(n=>n.name==="glove.receiving").length,1);
    review.close();review=undefined;
    assert.equal(tray.state,frame);
    rows.forEach((row,i)=>assert.ok(row.body.group.matrixWorld.equals(before[i])));
   }finally{review?.close();disposeTree(held.root);tray.dispose()}
  }
 }finally{modelBuffers.read=read;globalThis.cancelAnimationFrame=cancel}
});
