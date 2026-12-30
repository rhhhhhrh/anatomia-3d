import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {studio} from "../app/atlas/softwareLight";
import {clampLamp,firstLamp,lampStops,lightSource} from "../app/atlas/porcine/benchLight";

test("light positions stay above the desk and reverse the projected dish shadow",()=>{
 const left=lightSource(firstLamp),right=lightSource({x:-firstLamp.x,y:firstLamp.y});
 assert.ok(new T.Vector3(...left).distanceTo(new T.Vector3(-4.7,-3.1,9.8))<1e-7);
 assert.ok(left[0]<0&&right[0]>0);
 assert.equal(-left[0]/left[2],right[0]/right[2]);
 assert.equal(left[1]/left[2],right[1]/right[2]);
 for(const pos of [...lampStops,{x:100,y:100},{x:300,y:-250},{x:Infinity,y:NaN}]){
  const [x,y,z]=lightSource(pos);
  assert.ok(Math.hypot(x,y)<9.5&&z>0);
 }
 assert.deepEqual(clampLamp(NaN,34),firstLamp);
 assert.deepEqual(clampLamp(0,0),{x:0,y:0});
});

test("a software frame keeps its own view-space light through a subsequent camera move",()=>{
 const scene=new T.Scene(),source=new T.Vector3(3,4,0);
 scene.userData.look={realistic:true,cinema:true,exposure:.55,azimuth:1,benchLight:[1,1,1]};
 assert.equal(studio(scene).benchLight,undefined);
 scene.userData.benchLight=source;
 const previous=studio(scene);
 source.set(0,0,23);
 const next=studio(scene);
 assert.deepEqual(previous.benchLight,[.6,.8,0]);
 assert.deepEqual(next.benchLight,[0,0,1]);
 assert.equal(previous.exposure,.55);
 source.set(0,0,0);assert.equal(studio(scene).benchLight,undefined);
 source.set(0,NaN,3);assert.equal(studio(scene).benchLight,undefined);
});
