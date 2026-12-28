import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from 'three';
import {teachingFixture} from './helpers/CameraTeachingFixture';
import {HoverOnlySurfaceBridge,type CameraWorkspaceScene} from '../app/anatomy/dissection/input/camera/CameraWorkspaceScene';
import {VirtualPenIncision} from '../app/anatomy/dissection/input/camera/VirtualPenIncision';
import {HoverChildRuntime} from '../app/anatomy/dissection/input/camera/HoverChildRuntime';
test('color pen uses camera-plane rotation in actual controller without incision',async()=>{const f=await teachingFixture(true,'production');const penIncision=new VirtualPenIncision(f.asset);
 let runtime:HoverChildRuntime|null=null;try{
 Object.defineProperty(globalThis,'performance',{value:{now:f.now,timeOrigin:100000},configurable:true});f.controller.disable(true);f.controller.setStraightBridge(new HoverOnlySurfaceBridge(f.asset));f.bridge.dispose();const source={} as Window;runtime=new HoverChildRuntime({controller:f.controller,tool:f.tool,canvas:f.canvas,penIncision} as unknown as CameraWorkspaceScene,'child','http://local',source,()=>{});
 const h={v:1,receiverId:'child',sessionId:'pen',sessionGeneration:1,authorizationEpoch:0,sequence:0};const receive=(data:object)=>runtime!.receive({data,origin:'http://local',source});receive({...h,kind:'reset'});receive({...h,kind:'authorize',authorizationEpoch:1,poseMode:'color-pen'});assert.equal(runtime.receiver.snapshot.authorized,true);
 const before=f.tool.root.position.clone(),q=f.tool.root.quaternion.clone();f.advance(20);receive({...h,kind:'sample',authorizationEpoch:1,sequence:1,capturedAt:100000+f.now(),pointer:[.1,.1],relativeQuaternion:[0,0,Math.sin(.05),Math.cos(.05)]});
 assert.ok(f.tool.root.position.distanceTo(before)>1e-5);assert.ok(f.tool.root.quaternion.angleTo(q)>.09);assert.equal(f.canvas.dataset.cameraPoseMode,'color-pen');assert.ok(f.canvas.dataset.cameraAppliedPosition);assert.ok(Math.abs(f.tool.tip.getWorldPosition(new THREE.Vector3()).y-.8005)<.002);assert.equal(f.controller.snapshot().actualDepth,0);assert.equal(f.asset.snapshot().committed,false);assert.equal(penIncision.held,false);
 receive({...h,kind:'clear',authorizationEpoch:1,sequence:1});const frozen=f.tool.root.position.clone();f.advance(20);receive({...h,kind:'sample',authorizationEpoch:1,sequence:2,capturedAt:100000+f.now(),pointer:[.2,.1],relativeQuaternion:[0,0,0,1]});assert.ok(f.tool.root.position.equals(frozen));assert.equal(runtime.receiver.snapshot.authorized,false);
 }finally{runtime?.dispose();penIncision.dispose();f.close();}});
