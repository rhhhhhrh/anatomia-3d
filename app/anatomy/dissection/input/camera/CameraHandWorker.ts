import {FilesetResolver,HandLandmarker} from '@mediapipe/tasks-vision';
import type {CameraHand} from './CameraHandHoverMapper';
import {parseFrameGeometry,restoreSourceHand} from './CameraFrameGeometry';
import {parseCameraInit,cameraModelOptions,probeCameraGpu} from './CameraBackendConfiguration';
const scope=self as unknown as {onmessage:((event:MessageEvent)=>void)|null;postMessage(message:unknown):void};
let model:HandLandmarker|null=null,generation=0,initializing=false;
let gpu:ReturnType<typeof probeCameraGpu>|null=null;
const releaseGpu=()=>{gpu?.canvas?.removeEventListener('webglcontextlost',contextLost);gpu?.dispose();gpu=null;};
const contextLost=()=>{generation++;model?.close();model=null;scope.postMessage({kind:'error',generation:generation-1,reason:'GPU WebGL2 context lost; output stopped; manual restart required'});releaseGpu();};
const rejectConfiguration=(reason:string,requestedGeneration?:number)=>{const failedGeneration=generation||(Number.isSafeInteger(requestedGeneration)&&Number(requestedGeneration)>0?requestedGeneration:0);generation++;model?.close();model=null;releaseGpu();scope.postMessage({kind:'error',generation:failedGeneration,reason});};
/** Absolute monotonic clock allows browser diagnostics to separate worker work from message delivery. */
const stage=(name:string,details:Record<string,unknown>={})=>scope.postMessage({kind:'stage',generation,stage:name,workerAt:performance.timeOrigin+performance.now(),details});
scope.onmessage=async(event:MessageEvent)=>{
 if(!event.data||typeof event.data!=='object'||Array.isArray(event.data)){rejectConfiguration('Invalid Worker envelope');return;}
 const m=event.data as {kind:string;generation:number;timestamp:number;frameId:number;bitmap?:ImageBitmap;origin?:string;frameGeometry?:unknown};
 if(typeof m.kind!=='string'||!['probe','init','stop','frame'].includes(m.kind)){rejectConfiguration('Invalid primitive Worker kind',Number.isSafeInteger(m.generation)?m.generation:undefined);return;}
 if(m.kind==='probe'){const init=parseCameraInit(event.data,self.location.origin);if(!init||model||initializing){rejectConfiguration('Invalid capability probe',m.generation);return;}try{const probe=probeCameraGpu();try{scope.postMessage({kind:'capability',generation:init.generation,backend:init.backend,...probe.capability});}finally{probe.dispose();}}catch(error){scope.postMessage({kind:'error',generation:init.generation,reason:'GPU capability probe failed: '+String(error)});}return;}
 if(m.kind==='init'){
  const init=parseCameraInit(event.data,self.location.origin);if(!init){rejectConfiguration('Invalid fixed-asset backend configuration',m.generation);return;}
  if(initializing||model)return;initializing=true;generation=m.generation;
  try{if(init.backend==='GPU'){gpu=probeCameraGpu();stage('gpu-capability',{backend:init.backend,...gpu.capability});if(!gpu.gl||!gpu.canvas)throw new Error('GPU requires Worker OffscreenCanvas WebGL2; no CPU fallback');gpu.canvas.addEventListener('webglcontextlost',contextLost);}const root=new URL('/assets/vision/tasks-vision-0.10.32/wasm',init.origin).href;stage('resolving-local-wasm',{root,backend:init.backend});const files=await FilesetResolver.forVisionTasks(root);if(generation!==m.generation)return;const options={...cameraModelOptions(init.origin,init.backend),...(gpu?.canvas?{canvas:gpu.canvas}:{})};stage('creating-local-hand-model',{files,options:{...cameraModelOptions(init.origin,init.backend),canvas:gpu?'worker-offscreen-webgl2':'default'}});const loaded=await HandLandmarker.createFromOptions(files,options);if(generation!==m.generation){loaded.close();return;}model=loaded;
    // Compile lazy graph kernels inside the existing 15s initialization budget.
    // Synthetic black pixels only; no camera frame or recording is involved.
    stage('warming-local-hand-model');
    const warmup=new OffscreenCanvas(320,240),context=warmup.getContext('2d');
    if(!context)throw new Error('Worker warmup canvas unavailable');
    context.fillStyle='#333';context.fillRect(0,0,320,240);
    model.detectForVideo(warmup,0);warmup.width=1;warmup.height=1;
    scope.postMessage({kind:'ready',generation,backend:init.backend,capability:gpu?.capability??null,workerAt:performance.timeOrigin+performance.now(),resources:performance.getEntriesByType('resource').map(e=>e.toJSON())});
  }catch(error){model?.close();model=null;releaseGpu();if(generation===m.generation)scope.postMessage({kind:'error',generation,reason:String(error)});}finally{initializing=false;}return;
 }
 if(m.kind==='stop'){generation++;model?.close();model=null;releaseGpu();return;}
 if(m.kind!=='frame'||!m.bitmap)return;
 try{if(!model||generation!==m.generation)return;const geometry=m.frameGeometry===undefined?null:parseFrameGeometry(m.frameGeometry,m.bitmap.width,m.bitmap.height);if(m.frameGeometry!==undefined&&!geometry)throw Error('invalid-frame-geometry');const workerStartedAt=performance.timeOrigin+performance.now(),result=model.detectForVideo(m.bitmap,m.timestamp),workerFinishedAt=performance.timeOrigin+performance.now(),hands:CameraHand[]=result.landmarks.map((landmarks,i)=>({landmarks,world:result.worldLandmarks[i]??[],label:result.handedness[i]?.[0]?.categoryName??'',labelScore:result.handedness[i]?.[0]?.score??0}));scope.postMessage({kind:'result',generation,frameId:m.frameId,timestamp:m.timestamp,workerStartedAt,workerFinishedAt,hands:geometry?hands.map(h=>restoreSourceHand(h,geometry)):hands});}catch(error){scope.postMessage({kind:'error',generation,reason:String(error)});}finally{m.bitmap.close();}
};
