import assert from "node:assert/strict";
import {test} from "node:test";
import * as T from "three";
import {SupportMap} from "../app/atlas/porcine/palmSupport";

function sheet(){
 const g=new T.PlaneGeometry(64,64,40,40);
 g.setAttribute("color",new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
 return g;
}
test("the palm seats on the overlapping surface and ignores low overhangs",()=>{
 const palm=new SupportMap(sheet());
 palm.begin();palm.offer(48,0,-22);
 assert.equal(palm.seat(18,"open"),18);
 for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++)palm.offer(i*1.6,j*1.6,-11);
 const stand=palm.seat(18,"open");
 assert.ok(stand<11&&stand>=9.5);
 assert.equal(palm.seat(18,"nest"),18);
 assert.ok(palm.seat(18,"cup")>=12);
 assert.equal(palm.seat(7,"open"),7);
});

test("a raised side facing a volume darkens and yields outward without persistent warping",()=>{
 const g=sheet().rotateY(Math.PI/2).translate(-30,0,24);
 const {position:p,color:c}=g.attributes;
 const rest=p.array.slice(),clean=c.array.slice(),mid=20*41+20;
 const palm=new SupportMap(g);
 function resolve(t:number){
  palm.begin();
  for(let j=-8;j<=8;j++)for(let i=-16;i<=-5;i++){
   palm.offer(i*1.6,j*1.6,12+t);
   palm.offer(i*1.6,j*1.6,37+t);
  }
  palm.resolve(0,"cup");
 }
 resolve(0);
 const held=p.array.slice(),shadow=c.array.slice();
 assert.ok(p.getX(mid)<-30.15&&p.getX(mid)>-33);
 assert.ok(c.getX(mid)<.7&&c.getX(mid)>.12);
 assert.ok(c.getX(mid+18)>c.getX(mid));
 resolve(0);
 assert.deepEqual(held,p.array);assert.deepEqual(shadow,c.array);
 resolve(65);
 assert.ok(c.getX(mid)>.96&&p.getX(mid)===-30);
 palm.begin();palm.resolve(0);
 assert.deepEqual(p.array,rest);assert.deepEqual(c.array,clean);
});

test("surface relief never fills the gap between unrelated support patches",()=>{
 const g=sheet(),map=new SupportMap(g);
 map.begin();
 for(const side of [-22.4,22.4])for(let i=-3;i<=3;i++)for(let j=-4;j<=4;j++){
  map.offer(side+i*1.6,j*1.6,0);map.offer(side+i*1.6,j*1.6,17);
 }
 map.resolve(0);
 const i=20*41+20;
 assert.ok(g.attributes.color.getX(i)>.94);
 assert.equal(g.attributes.position.getZ(i),0);
 assert.ok(g.attributes.position.getZ(i-14)<-.6);
});
