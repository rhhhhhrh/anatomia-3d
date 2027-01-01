import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {CutReview,matchingCut} from "../app/atlas/porcine/CutReview";
import {Fragment,type Location,type Branch} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";

const V=T.Vector3,Q=T.Quaternion;
const op=(side:boolean,axis=new V(0,0,1),offset=0):Branch=>({inside:side,planes:[new T.Plane(axis,offset)]});
const pose=(body:Fragment):Location=>({attitude:new Q().setFromAxisAngle(new V(1,0,0),.37),xy:new T.Vector2(),dish:0,body});
const deck={id:"frog-stomach"} as SpecimenDeck;
const piece=(uid:number,route:Branch[],source=deck)=>{
 const mid=route[0].inside?.5:-.5;
 const geometry=new T.BoxGeometry(2,2,1).translate(0,0,mid);
 const material=new T.MeshStandardMaterial();
 return pose(new Fragment(source,uid,[{geometry,material,label:"sample"}],route.map(s=>s.inside?s.planes[0]:s.planes[0].clone().negate()),1,[],route));
};

test("a paired view aligns both faces in one native frame and never edits the tray",()=>{
 const a=piece(1,[op(false)]),b=piece(2,[op(true)]);
 const items=[a,b],source=new T.Group();
 for(const i of items){source.add(i.body.group);i.body.place(i,1)}
 const saved=items.map(i=>i.body.group.matrixWorld.toArray());
 const pair=matchingCut(b.body,items)!;
 assert.equal(pair.loose[0].body,b.body);assert.equal(pair.base[0].body,a.body);
 const review=new CutReview(pair,items);
 assert.equal(a.body.group.visible,false);assert.equal(b.body.group.visible,false);
 const left={uid:1,local:new V(.125,.1,0),body:1,caption:"base"};
 const right={...left,uid:2,body:2,caption:"section"};
 review.group.quaternion.copy(review.attitude);
 review.group.scale.setScalar(1.35);
 review.group.position.set(2,1,3);
 const eye=new Q().setFromAxisAngle(new V(1,0,0),.78);
 for(let j=0;j<5;j++){
  review.group.rotateY(.31);
  review.set(0,eye);
  const p=review.mark(left)!;
  assert.ok(p.distanceTo(review.mark(right)!)<1e-9);
  const at=review.set(95,eye);
  assert.ok([at.x,at.y,at.z].every(Number.isFinite));
  assert.ok(review.mark(right)!.distanceTo(p)>.25);
  assert.ok(review.mark(left)!.distanceTo(p)<1e-9);
  assert.equal(review.mark({...right,body:5}),undefined);
  review.set(0,eye);assert.ok(review.mark(right)!.distanceTo(p)<1e-9);
 }
 review.close();review.close();
 assert.ok(items.every(i=>i.body.group.visible));
 assert.deepEqual(items.map(i=>i.body.group.matrixWorld.toArray()),saved);
});
test("select the deepest complete counterpart, without materializing a missing side",()=>{
 const a=piece(1,[op(false)]),b=piece(2,[op(true),op(false,new V(1,0,0))]);
 const c=piece(3,[op(true),op(true,new V(1,0,0))]);
 const f=piece(4,[op(true)],{id:deck.id} as SpecimenDeck);
 assert.equal(matchingCut(a.body,[a,b,f]),undefined);
 assert.equal(matchingCut(a.body,[a, f]),undefined);
 assert.equal(matchingCut(c.body,[b,c])!.depth,1);
 const pair=matchingCut(a.body,[a,b,c])!;
 assert.equal(pair.depth,0);assert.equal(pair.loose.length,2);
 assert.equal(matchingCut(a.body,[a,piece(5,[op(true,new V(1,0,0))])]),undefined);
 assert.equal(matchingCut(a.body,[a,piece(6,[op(true,new V(0,0,1),.2)])]),undefined);
});
test("a window sample uses its bottom plane for lifting and preserves fixed neighbouring organs",()=>{
 const source={id:"frog",assembly:{parts:["wall","inner"]}} as unknown as SpecimenDeck;
 const mesh=(id:string)=>({geometry:new T.SphereGeometry(1,16,8),material:new T.MeshStandardMaterial(),label:id,id});
 const plane=new T.Plane(new V(0,1,0),.4),planes=[new T.Plane(new V(1,0,0)),plane];
 const records=new Map([["wall",{constraints:[],holes:[planes],route:[{inside:false,planes}]}]]);
 const a=pose(new Fragment(source,1,[mesh("wall"),mesh("inner")],[],1,[],[],records));
 const b=pose(new Fragment(source,2,[mesh("wall")],planes,1,[],[{inside:true,planes}]));
 const pair=matchingCut(a.body,[a,b],"wall")!;
 assert.deepEqual(pair.axis.toArray(),[0,1,0]);
 const review=new CutReview(pair,[a,b]);review.set(0,new Q());
 const fixed={uid:1,body:1,local:new V(),part:"inner",caption:"fixed"};
 const p=review.mark(fixed)!;review.set(99,new Q());
 assert.ok(p.distanceTo(review.mark(fixed)!)<1e-9);
 review.close();
 const solo=new CutReview(pair,[a,b],true);
 assert.equal(solo.mark(fixed),undefined);solo.close();
});

test("a parallel slice stays supported by one face, all three marks reunite after independent rolls",()=>{
 const at=(inside:boolean,y:number)=>op(inside,new V(0,0,1),y);
 const a=piece(1,[at(false,.12)]),b=piece(2,[at(true,.12),at(false,-.12)]),c=piece(3,[at(true,.12),at(true,-.12)]);
 const items=[a,b,c];
 for(const {body} of items){
  const result=matchingCut(body,items)!;
  assert.deepEqual([result.base[0].body.uid,result.slice!.body.uid,result.loose[0].body.uid],[1,2,3]);
 }
 const review=new CutReview(matchingCut(b.body,items)!,items);
 const contact=(body:number)=>review.mark({uid:body,local:new V(.22,-.05,.07),body,caption:"edge"})!;
 const camera=new Q().setFromAxisAngle(new V(1,0,0),.45);
 review.group.quaternion.copy(review.attitude);
 review.set(0,camera);
 assert.equal(review.turnable(3),false);
 assert.equal(review.count,3);
 const fixed=contact(1);
 assert.ok(contact(2).distanceTo(fixed)<1e-6&&contact(3).distanceTo(fixed)<1e-6);
 review.set(100,camera);
 const slip=contact(2),grip=contact(3);
 assert.ok(slip.distanceTo(fixed)>.1&&slip.distanceTo(fixed)<.72);
 assert.ok(grip.distanceTo(fixed)>1.3&&review.turnable(3)&&!review.turnable(2));
 review.grip.multiply(new Q().setFromAxisAngle(new V(0,1,0),.62));
 review.set(100,camera);
 assert.ok(contact(3).distanceTo(grip)>.05);
 assert.ok(contact(1).distanceTo(fixed)<1e-6&&contact(2).distanceTo(slip)<1e-6);
 const still=contact(3);
 review.group.rotateX(.4);review.set(100,camera);
 assert.ok(contact(3).distanceTo(still)<1e-6);
 review.set(0,camera);
 assert.ok(contact(2).distanceTo(contact(1))<1e-6&&contact(3).distanceTo(contact(1))<1e-6);
 review.close();
 assert.equal(matchingCut(b.body,[b,c])?.slice,undefined);
 assert.equal(matchingCut(a.body,[a,c]),undefined);
});

test("a skim off the far end of the stalk rests on the opposite face, with its mark, without moving the sample",async()=>{
 const d=new SpecimenDeck("pig-eye",{} as never);
 const {surfaces}=await d.load(false);
 const v=new V(0,1,0),plane=new T.Plane(v,.004);
 const split=await d.divide(surfaces,[],plane,false);
 assert.ok(split);
 const items=[pose(new Fragment(d,21,split.positive,[plane],1,[],[op(true,v,.004)])),
  pose(new Fragment(d,22,split.negative,[plane.clone().negate()],1,[],[op(false,v,.004)]))];
 const tip=split.positive.find(x=>x.id==="nerve"&&!x.face)!;
 const q=new V().fromBufferAttribute(tip.geometry.attributes.position,0);
 const note={body:21,local:q,uid:1,caption:"distal"};
 const review=new CutReview(matchingCut(items[0].body,items)!,items);
 try{
  assert.ok(review.supportedTip);
  const camera=new Q();
  review.set(0,camera);
  const p=review.mark(note)!;
  const at=review.set(100,camera);
  assert.ok(p.distanceTo(review.mark(note)!)<1e-7);
  assert.ok(review.turnable(21)&&!review.turnable(22));
  assert.ok(items[0].body.surfaces.includes(tip));
  assert.ok(items[0].body.group.children.find(n=>n.userData.surface===tip)?.userData.fragment===21);
  let nearest=Infinity;
  review.group.traverse(n=>{
   if(!(n instanceof T.Mesh)||n.userData.fragment!==21||n.userData.surface.id!=="sclera")return;
   const vertices=n.geometry.attributes.position;
   for(let k=0;k<vertices.count;k++){
    nearest=Math.min(nearest,new V().fromBufferAttribute(vertices,k).applyMatrix4(n.matrixWorld).distanceTo(at));
   }
  });
  assert.ok(nearest<1e-6);
  review.set(0,camera);
  assert.ok(p.distanceTo(review.mark(note)!)<1e-7);
 }finally{
  review.close();
  for(const side of [split.positive,split.negative])for(const s of side)s.geometry.dispose();
  d.dispose();
 }
});
