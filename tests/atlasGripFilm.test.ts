import assert from "node:assert/strict";
import {test} from "node:test";
import {gloveGeometry,pinchGrip,ringGrip} from "../app/atlas/porcine/gloveGeometry";

test("Right glove folds stay on their vertices as the tool jaws move",()=>{
 const grip=gloveGeometry("right",true),pinch=pinchGrip(grip);
 const rings=ringGrip(true);
 for(const {mesh,move} of [{mesh:grip,move:pinch},rings]){
  const {position,gripFold,gripRest}=mesh.attributes;
  assert.equal(gripFold.count,position.count);
  assert.equal(gripRest.count,position.count);
  const load=gripFold.array.slice(),rest=gripRest.array.slice();
  assert.ok(load.every(Number.isFinite));
  let bent=0,taut=0;
  for(let i=0;i<position.count;i++){
   assert.equal(gripRest.getX(i),position.getX(i));
   assert.equal(gripRest.getY(i),position.getZ(i));
   const w=gripFold.getY(i),t=gripFold.getW(i);
   assert.ok(w>=0&&w<=1&&t>=0&&t<=1);
   if(w>.2)bent++;
   if(t>.2)taut++;
  }
  assert.ok(bent>position.count*.05&&bent<position.count*.5&&taut>0);
  const before=position.array.slice();
  move(mesh===grip ? .014 : .26);
  assert.ok(before.some((v,i)=>Math.abs(v-position.array[i])>.1));
  for(let i=1;i<before.length;i+=3)assert.equal(before[i],position.array[i]);
  assert.deepEqual(gripFold.array,load);
  assert.deepEqual(gripRest.array,rest);
  mesh.dispose();
 }
});
