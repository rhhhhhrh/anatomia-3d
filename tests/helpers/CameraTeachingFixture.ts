import * as THREE from 'three';import type {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';import {readFile} from 'node:fs/promises';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RealScalpelInteractionController} from '../../app/anatomy/dissection/RealScalpelInteractionController';
import {SingleLayerBlindIncision} from '../../app/anatomy/dissection/subcell/SingleLayerBlindIncision';import {StraightStrokeInputBridge} from '../../app/anatomy/dissection/subcell/StraightStrokeInputBridge';import {Scalpel} from '../../app/anatomy/dissection/tools/Scalpel';import {ProfessionalToolAssetLoader} from '../../app/anatomy/dissection/tools/ProfessionalToolAssetLoader';import {phase11ToolAssets} from '../../app/anatomy/dissection/tools/ProfessionalToolAssetManifest';
import {CameraTeachingSession} from '../../app/anatomy/dissection/input/camera/CameraTeachingSession';import type {CameraFrame} from '../../app/anatomy/dissection/input/camera/CameraHandHoverMapper';
class Canvas extends EventTarget{dataset:Record<string,string>={};getBoundingClientRect(){return{left:0,top:0,width:800,height:600,right:800,bottom:600};}setPointerCapture(){}releasePointerCapture(){}}
export async function teachingFixture(professional=false,approved:boolean|'production'=true){
 const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window'),oldPerformance=Object.getOwnPropertyDescriptor(globalThis,'performance');let now=1000;
 const win=new EventTarget();Object.defineProperty(globalThis,'window',{value:win,configurable:true,writable:true});Object.defineProperty(globalThis,'performance',{value:{now:()=>now},configurable:true});
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,800/600,.1,100),canvas=new Canvas(),asset=new SingleLayerBlindIncision(),bridge=new StraightStrokeInputBridge(asset),tool=new Scalpel(),loader=new ProfessionalToolAssetLoader({loadAsync:async()=>{const b=await readFile('public/assets/models/tools/phase11/scalpel_no3_blade10_candidate.glb');return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}});
 scene.add(asset.group,tool.root);asset.group.rotation.x=-Math.PI/2;asset.group.position.set(0,.8,.2);asset.group.updateMatrixWorld(true);camera.position.set(0,.98,.4);camera.lookAt(0,.8,.2);camera.updateMatrixWorld(true);
 if(professional)await loader.upgrade(tool,phase11ToolAssets.find(a=>a.id.includes('blade10'))!);
 let approval=approved;const approvedNow=()=>approval===true;
 const controls={enabled:true,target:new THREE.Vector3(0,.8,.2)} as OrbitControls,controller=new RealScalpelInteractionController(scene,camera,canvas as unknown as HTMLCanvasElement,controls,()=>[asset.structure()],'human',approved==='production'?undefined:approvedNow);
 controller.setStraightBridge(bridge);controller.enable(tool);const session=new CameraTeachingSession('synthetic-test-approval-not-production',1,controller,approvedNow,.65);
 function frame(ratio=.8,shift=0):CameraFrame{now+=40;const landmarks=Array.from({length:21},()=>({x:.5+shift,y:.5,z:0})),world=Array.from({length:21},()=>({x:0,y:0,z:0}));world[0].y=-.04;world[9].y=.03;world[5].x=-.03;world[17].x=.03;world[4]={x:-.03,y:.01,z:0};world[8]={x:-.03+ratio*.06,y:.01,z:0};return{generation:1,timestamp:now,hands:[{label:'Right',labelScore:.95,landmarks,world}]};}
 const feed=(ratio=.8,shift=0)=>{const value=frame(ratio,shift);return session.update(value,now);};
 return{scene,camera,canvas,asset,bridge,tool,controller,session,controls,frame,feed,now:()=>now,advance:(ms:number)=>now+=ms,setApproval:(value:boolean)=>approval=value,
 calibrate(){session.start();for(let i=0;i<5;i++)feed();return session.confirm(now);},open(){for(let i=0;i<4;i++)feed(.8);},press(){for(let i=0;i<4;i++)feed(.1);},drag(){for(let i=1;i<=60;i++)feed(.1,i*.002);},release(){for(let i=0;i<4;i++)feed(.8,.12);},
 close(){session.dispose();controller.dispose();loader.dispose();asset.dispose();tool.dispose();if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else Reflect.deleteProperty(globalThis,'window');if(oldPerformance)Object.defineProperty(globalThis,'performance',oldPerformance);}
 };
}
