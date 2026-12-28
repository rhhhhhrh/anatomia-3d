import test from "node:test";import assert from "node:assert/strict";import {Vector3} from "three";
import {wristMounting} from "../app/anatomy/dissection/input/WristMounting";
test("right neutral candidate is identity not mirrored",()=>assert.deepEqual(new Vector3(1,0,0).applyQuaternion(wristMounting("right",[0,0,0])).toArray(),[1,0,0]));
test("left reference is proper rotation not reflection",()=>{const q=wristMounting("left",[0,0,0]),x=new Vector3(1,0,0).applyQuaternion(q),y=new Vector3(0,1,0).applyQuaternion(q),z=new Vector3(0,0,1).applyQuaternion(q);assert.ok(x.clone().cross(y).distanceTo(z)<1e-10);});
test("invalid mounting cannot generate nonfinite pose",()=>{assert.throws(()=>wristMounting("right",[NaN,0,0]));assert.throws(()=>wristMounting("left",[181,0,0]));});
