import type {CameraFrame} from './CameraHandHoverMapper';
import type {CameraBackend} from './CameraBackendConfiguration';
import type {PreparedCameraFrame} from './CameraFrameSampling';
import {getTestOnlyCameraTiming} from './TestOnlyCameraTiming';
export interface CameraWorker{onmessage:((event:MessageEvent)=>void)|null;onerror:((event:ErrorEvent)=>void)|null;postMessage(message:unknown,transfer?:Transferable[]):void;terminate():void}
export interface CameraCaptureDependencies{getStream():Promise<MediaStream>;createWorker():CameraWorker;bitmap(video:HTMLVideoElement):Promise<ImageBitmap>;prepareFrame?(video:HTMLVideoElement):Promise<PreparedCameraFrame>;now():number;schedule?(tick:()=>void):()=>void;/** Must enqueue a cancellable task, never call inline. */scheduleLatest?(tick:()=>void):()=>void;computeState?(busy:boolean):void;previewPassiveOnTrackingFault?:boolean;backend?:CameraBackend}
const blankStats=()=>({startedAt:0,permissionAt:0,playAt:0,workerAt:0,readyAt:0,stoppedAt:0,stoppedPhase:'',pumpTicks:0,captures:0,bitmaps:0,posted:0,messages:0,results:0,stoppedTracks:0,lastResultTimestamp:0,lastResultHands:-1,lastMessage:'',reason:'',closedBitmaps:0});
interface StreamOwner{stream:MediaStream;tracks:Set<MediaStreamTrack>;attempted:Set<MediaStreamTrack>;errors:string[];released:boolean;}
/** Default policy unchanged. Passive fault policy is explicit and only used by the no-tool 2D page. */
export class CameraCaptureSession{
 private timing=getTestOnlyCameraTiming();
 private stats=blankStats();private generation=0;private worker:CameraWorker|null=null;private stream:MediaStream|null=null;private stopWatchdog:(()=>void)|null=null;private busy=false;private ready=false;private disposed=false;private frameId=0;private initializationStage='worker-start';private expectedFrame=0;private lastResult=0;private lastVideoTime=-1;private expectedTimestamp=0;private video:HTMLVideoElement|null=null;
 private trackingFault=false;private trackingFaultAt=0;private workerReleasedAt=0;private droppedLateResults=0;
 private cancelLatest:(()=>void)|null=null;
 private lastObservedTime:number|null=null;private stopping=false;
 private streamOwner:StreamOwner|null=null;
 private cancellationFailures:string[]=[];
 /** Snapshot accessible tracks once; a throwing item must not hide its siblings. */
 private inspectStream(owner:StreamOwner){
  const collect=(method:'getTracks'|'getVideoTracks'|'getAudioTracks')=>{try{
   const getter=owner.stream[method];if(typeof getter!=='function'){if(method==='getTracks')throw Error('getTracks unavailable');return;}
   const tracks=getter.call(owner.stream),length=tracks.length;
   if(!Number.isSafeInteger(length)||length<0)throw Error('invalid track list');
   for(let i=0;i<length;i++){try{const track=tracks[i];if(!track)throw Error('missing track');owner.tracks.add(track);}catch(error){owner.errors.push(String(error));}}
  }catch(error){owner.errors.push(String(error));}};
  collect('getTracks');if(owner.errors.length){collect('getVideoTracks');collect('getAudioTracks');}
 }
 /** One attempt per acquired track, regardless of another track/callback failure. */
 private releaseStream(owner:StreamOwner):string[]{
  const errors=owner.released?[]:[...owner.errors];owner.released=true;
  for(const track of owner.tracks){if(owner.attempted.has(track))continue;owner.attempted.add(track);try{track.removeEventListener('ended',this.ended);}catch(error){errors.push(String(error));}
   try{track.stop();}catch(error){errors.push(String(error));}this.stats.stoppedTracks++;
  }owner.tracks.clear();return errors;
 }
 /** One monotonic clock gate; cleanup never calls the failing clock again. */
 private observeTime():number|null{
  let now:number;try{now=this.dependencies.now();}catch{this.stop('时钟无效（读取失败）；输入已取消');return null;}
  if(!Number.isFinite(now)){this.stop('时钟无效；输入已取消');return null;}
  if(this.lastObservedTime!==null&&now<this.lastObservedTime){this.stop('时钟倒退；输入已取消');return null;}
  this.lastObservedTime=now;return now;
 }
 constructor(private dependencies:CameraCaptureDependencies,private result:(frame:CameraFrame)=>void,private status:(reason:string)=>void,private lost:(reason:string)=>void){}
 async start(video:HTMLVideoElement){
  if(this.stopping)return;if(this.stream||this.worker||this.stopWatchdog||this.video)this.stop();if(this.disposed)return;
  const startedAt=this.observeTime();if(startedAt===null)return;this.cancellationFailures=[];
  const generation=++this.generation;this.expectedTimestamp=-Infinity;this.stats=blankStats();this.trackingFault=false;this.trackingFaultAt=0;this.workerReleasedAt=0;this.droppedLateResults=0;this.stats.startedAt=startedAt;this.initializationStage='worker-start';this.video=video;this.trace();this.status('请求摄像头权限（仅视频，无音频）');
  let stream:MediaStream;try{stream=await this.dependencies.getStream();}catch(error){if(generation===this.generation){this.stop();this.status('权限/摄像头失败：'+String(error));}return;}
  const owner:StreamOwner={stream,tracks:new Set(),attempted:new Set(),errors:[],released:false};
  if(this.disposed||generation!==this.generation){this.inspectStream(owner);const errors=this.releaseStream(owner);if(errors.length)this.stats.reason+='；迟到流清理异常：'+errors.join(' | ');return;}
  this.stream=stream;this.streamOwner=owner;
  try{
   this.inspectStream(owner);if(owner.errors.length)throw Error(owner.errors.join(' | '));
   if(this.disposed||generation!==this.generation){this.releaseStream(owner);return;}
   const permissionAt=this.observeTime();if(permissionAt===null)return;this.stats.permissionAt=permissionAt;video.srcObject=stream;
   if(this.disposed||generation!==this.generation)return;
   this.trace();for(const track of owner.tracks){track.addEventListener('ended',this.ended);if(this.disposed||generation!==this.generation)return;}
   this.initializationStage='video-play';this.dependencies.computeState?.(true);if(this.disposed||generation!==this.generation)return;if(!this.startWatchdog(generation))return;
   await video.play();if(this.disposed||generation!==this.generation)return;const playAt=this.observeTime();if(playAt===null)return;this.stats.playAt=playAt;if(playAt-this.stats.permissionAt>15000){this.stop('模型初始化超时：video-play；已释放摄像头');return;}this.initializationStage='worker-start';this.trace();const worker=this.dependencies.createWorker();if(this.disposed||generation!==this.generation){worker.terminate();return;}this.worker=worker;const workerAt=this.observeTime();if(workerAt===null)return;this.stats.workerAt=workerAt;this.trace();
   worker.onmessage=e=>this.receive(worker,generation,e);
   worker.onerror=e=>{if(generation!==this.generation)return;if(this.trackingFault){this.releaseFaultedWorker();return;}this.status('Worker失败：'+e.message);this.stop('Worker失败：'+e.message);};
   worker.postMessage({kind:'init',generation,origin:window.location.origin,backend:this.dependencies.backend??'CPU'});
  }catch(error){if(generation===this.generation){this.stop('启动失败：'+String(error));try{this.status(this.stats.reason);}catch{/* Resources are already invalidated. */}}else{const errors=this.releaseStream(owner);if(errors.length)this.stats.reason+='；迟到流清理异常：'+errors.join(' | ');}}
 }
 private receive(worker:CameraWorker,generation:number,event:MessageEvent){
  const m=event.data;this.timing?.mark('capture.rawReceive',{generation,captureGeneration:m?.generation,frameId:m?.frameId,captureMs:m?.timestamp,workerStartMs:m?.workerStartedAt,workerEndMs:m?.workerFinishedAt});if(generation!==this.generation||this.worker!==worker){this.timing?.mark('capture.drop',{generation,reason:1});return;}if(m.generation!==generation){this.timing?.mark('capture.drop',{generation,frameId:m.frameId,reason:2});return;}this.stats.messages++;this.stats.lastMessage=String(m.kind);
  const now=this.observeTime();if(now===null)return;
  if(this.trackingFault){if(m.kind==='result')this.droppedLateResults++;this.timing?.mark('capture.drop',{generation,frameId:m.frameId,reason:3});this.releaseFaultedWorker();return;}
  this.trace();
  // Initialization messages cannot refresh an established inference deadline.
  if(m.kind==='stage'||m.kind==='ready'){
   if(this.ready||this.busy)return;
   if(now-this.stats.permissionAt>15000){this.status('模型初始化超时，已释放摄像头');this.stop('模型初始化超时：'+this.initializationStage+'；已释放摄像头');return;}
   if(m.kind==='stage'){this.initializationStage=String(m.stage);this.status('模型初始化：'+this.initializationStage);return;}
   this.timing?.mark('capture.ready',{generation});this.ready=true;this.dependencies.computeState?.(false);this.stats.readyAt=now;this.lastResult=now;this.trace();this.status('模型就绪：请只展示实际右/左手并校准（不会切割）');
  }
  else if(m.kind==='error'){this.lost('模型推理失败');this.status(String(m.reason));this.stop('模型推理失败：'+String(m.reason));}
  else if(m.kind==='result'){
   this.stats.results++;this.stats.lastResultTimestamp=m.timestamp;this.stats.lastResultHands=Array.isArray(m.hands)?m.hands.length:-1;this.trace();if(m.frameId!==this.expectedFrame||!this.busy){this.timing?.mark('capture.drop',{generation,frameId:m.frameId,reason:4});return;}this.busy=false;this.dependencies.computeState?.(false);
   if(m.timestamp!==this.expectedTimestamp||!Array.isArray(m.hands)){this.timing?.mark('capture.drop',{generation,frameId:m.frameId,captureMs:m.timestamp,reason:5});this.lost('Worker结果时间戳或形状不匹配');return;}
   if(this.dependencies.previewPassiveOnTrackingFault&&(now-m.timestamp>300||m.timestamp>now+10)){this.droppedLateResults++;this.timing?.mark('capture.drop',{generation,frameId:m.frameId,captureMs:m.timestamp,reason:6});this.lost('旧结果超过300毫秒；必须重新人工确认');this.trace();this.requestLatest(generation);return;}
   this.lastResult=now;this.timing?.mark('capture.accept',{generation,frameId:m.frameId,captureMs:m.timestamp});this.result({generation,timestamp:m.timestamp,hands:m.hands,...(m.penDetection?{penDetection:m.penDetection}:{})});this.requestLatest(generation);
  }
 }
 private async pump(generation:number){
  this.stats.pumpTicks++;const video=this.video;if(this.disposed||this.trackingFault||generation!==this.generation||!video||!this.worker||!this.ready||this.busy||video.readyState<2||video.currentTime===this.lastVideoTime){this.timing?.mark('capture.skip',{generation,reason:this.disposed?1:this.trackingFault?2:generation!==this.generation?3:!video?4:!this.worker?5:!this.ready?6:this.busy?7:video.readyState<2?8:9,busy:this.busy?1:0,videoTime:video?.currentTime});return;}
  const timestamp=this.observeTime();if(timestamp===null)return;if(timestamp===this.expectedTimestamp){this.timing?.mark('capture.skip',{generation,reason:10,captureMs:timestamp});return;}
  this.busy=true;this.dependencies.computeState?.(true);this.lastVideoTime=video.currentTime;const id=++this.frameId;this.expectedFrame=id;this.expectedTimestamp=timestamp;this.stats.captures++;this.timing?.mark('capture.begin',{generation,frameId:id,captureMs:timestamp,videoTime:video.currentTime});let captured:ImageBitmap|null=null;
  try{this.timing?.mark('capture.bitmapBegin',{generation,frameId:id,captureMs:timestamp,prepMode:this.dependencies.prepareFrame?1:0});const prepared=this.dependencies.prepareFrame?await this.dependencies.prepareFrame(video):{bitmap:await this.dependencies.bitmap(video)},bitmap=prepared.bitmap;captured=bitmap;this.timing?.mark('capture.bitmapEnd',{generation,frameId:id,captureMs:timestamp});this.stats.bitmaps++;this.trace();if(this.disposed||this.trackingFault||generation!==this.generation||!this.worker){bitmap.close();this.stats.closedBitmaps++;captured=null;if(this.trackingFault)this.releaseFaultedWorker();return;}this.timing?.mark('capture.post',{generation,frameId:id,captureMs:timestamp});this.worker.postMessage({kind:'frame',generation,timestamp,frameId:id,bitmap,...(prepared.geometry?{frameGeometry:prepared.geometry}:{})},[bitmap]);captured=null;this.stats.posted++;this.trace();}
  catch(error){if(captured){captured.close();this.stats.closedBitmaps++;}if(generation===this.generation){this.status('摄像头帧失败：'+String(error));this.stop('摄像头帧失败：'+String(error));}}
 }
 private requestLatest(generation:number){
  if(this.disposed||this.trackingFault||generation!==this.generation||!this.ready||this.busy||this.cancelLatest)return;
  const owner=this.streamOwner;let returned=false,ranInline=false;
  this.timing?.mark('capture.schedule',{generation,kind:2});
  const run=()=>{if(!returned){ranInline=true;return;}if(this.disposed||generation!==this.generation||this.streamOwner!==owner)return;this.timing?.mark('capture.execute',{generation,kind:2});this.cancelLatest=null;this.watchdogTick(generation);};
  try{
   const cancel=this.onceCancellation(this.dependencies.scheduleLatest?this.dependencies.scheduleLatest(run):(()=>{const timer=setTimeout(run,0);return()=>clearTimeout(timer);})());returned=true;
   if(ranInline||this.disposed||this.trackingFault||generation!==this.generation||this.streamOwner!==owner){cancel();if(ranInline&&generation===this.generation)this.stop('调度器必须异步执行；输入已取消');return;}
   this.cancelLatest=cancel;
  }catch(error){if(generation===this.generation)this.stop('调度失败：'+String(error));}
 }
 private latchTrackingFault(){if(this.trackingFault)return;this.cancelLatest?.();this.cancelLatest=null;this.trackingFault=true;this.trackingFaultAt=this.lastObservedTime??0;this.ready=false;this.stats.reason='跟踪已暂停，刀具已禁用；被动视频仍在显示，需本人重新识别/校准';this.dependencies.computeState?.(false);this.lost(this.stats.reason);this.status(this.stats.reason);if(!this.busy)this.releaseFaultedWorker();this.trace();}
 private releaseFaultedWorker(){const worker=this.worker;this.worker=null;if(!this.workerReleasedAt)this.workerReleasedAt=this.lastObservedTime??0;this.busy=false;this.ready=false;if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();}this.dependencies.computeState?.(false);this.trace();}
 private watchdogTick(generation:number){
  if(this.disposed||generation!==this.generation)return;const now=this.observeTime();if(now===null)return;this.trace();
  if(this.trackingFault){if(this.worker&&now-this.expectedTimestamp>2000)this.releaseFaultedWorker();return;}
  if(!this.ready&&now-this.stats.permissionAt>15000){this.status('模型初始化超时，已释放摄像头');this.stop('模型初始化超时：'+this.initializationStage+'；已释放摄像头');return;}
  if(this.ready&&now-this.lastResult>500){
   if(this.dependencies.previewPassiveOnTrackingFault){this.latchTrackingFault();return;}
   if(this.busy){this.stop('手部推理超时；已释放摄像头和渲染预算，需重新启动');return;}
   this.dependencies.computeState?.(false);this.lost('手部结果超时；需重新确认');
  }void this.pump(generation);
 }
 /** Mark before calling external cancellation: reentry and throws cannot retry it. */
 private onceCancellation(action:()=>void){let attempted=false;return()=>{if(attempted)return;attempted=true;try{action();}catch(error){this.cancellationFailures.push(String(error));this.stats.reason+='；调度清理异常：'+String(error);}};}
 private startWatchdog(generation:number):boolean{
  const owner=this.streamOwner,old=this.stopWatchdog;this.stopWatchdog=null;old?.();
  const current=()=>!this.disposed&&generation===this.generation&&this.streamOwner===owner&&owner!==null;
  if(!current())return false;
  this.timing?.mark('capture.schedule',{generation,kind:1});
  const tick=()=>{if(!current())return;this.timing?.mark('capture.execute',{generation,kind:1});this.watchdogTick(generation);};
  const cancel=this.onceCancellation(this.dependencies.schedule?this.dependencies.schedule(tick):(()=>{const timer=setInterval(tick,50);return()=>clearInterval(timer);})());
  if(!current()){cancel();return false;}this.stopWatchdog=cancel;return true;
 }
 diagnostics(){return{...this.stats,generation:this.generation,ready:this.ready,busy:this.busy,trackingFault:this.trackingFault,trackingFaultAt:this.trackingFaultAt,workerReleasedAt:this.workerReleasedAt,droppedLateResults:this.droppedLateResults,workerAlive:!!this.worker,outputEnabled:this.ready&&!this.trackingFault,initializationStage:this.initializationStage,lastWorkerStage:this.initializationStage,currentSessionPhase:!this.stream?'stopped':this.trackingFault?this.worker?'tracking-fault-worker-pending':'passive-video-worker-terminated':!this.ready?this.initializationStage:this.busy?'inferencing':this.stats.results?'result':'ready',hasStream:!!this.stream,videoReadyState:this.video?.readyState??0,videoWidth:this.video?.videoWidth??0,videoHeight:this.video?.videoHeight??0,videoTime:this.video?.currentTime??0};}
 private trace(){if(this.video?.dataset)this.video.dataset.cameraDiagnostics=JSON.stringify(this.diagnostics());}
 get sessionGeneration(){return this.generation;}get hasStream(){return !!this.stream;}
 private ended=()=>{this.status('摄像头已结束');this.stop('摄像头已结束');};
 stop(reason='摄像头停止；输入已取消'){
  if(this.stopping)return;this.stopping=true;
  // Detach every owner before callbacks: stop/dispose may be re-entered.
  const worker=this.worker,stream=this.stream,owner=this.streamOwner,video=this.video,watchdog=this.stopWatchdog,latest=this.cancelLatest;
  if(stream||worker||video||watchdog)this.stats.stoppedPhase=!stream?'stopped':this.trackingFault?worker?'tracking-fault-worker-pending':'passive-video-worker-terminated':!this.ready?this.initializationStage:this.busy?'inferencing':this.stats.results?'result':'ready';
  this.stats.stoppedAt=this.lastObservedTime??0;this.stats.reason=reason+(this.cancellationFailures.length?'；调度清理异常：'+this.cancellationFailures.join(' | '):'');this.generation++;this.ready=false;this.busy=false;this.lastVideoTime=-1;
  this.worker=null;this.stream=null;this.streamOwner=null;this.video=null;this.stopWatchdog=null;this.cancelLatest=null;
  const failures:string[]=[];const cleanup=(action:()=>void)=>{try{action();}catch(error){failures.push(String(error));}};
  try{
   cleanup(()=>this.timing?.mark('capture.stop',{generation:this.generation}));
   if(watchdog)cleanup(watchdog);if(latest)cleanup(latest);
   cleanup(()=>this.dependencies.computeState?.(false));
   if(worker){cleanup(()=>{worker.onmessage=null;worker.onerror=null;});cleanup(()=>worker.postMessage({kind:'stop'}));cleanup(()=>worker.terminate());}
   if(owner)failures.push(...this.releaseStream(owner));
   if(video)cleanup(()=>{video.srcObject=null;if(video.dataset)video.dataset.cameraDiagnostics=JSON.stringify(this.diagnostics());});
   cleanup(()=>this.lost(reason));
   if(failures.length){this.stats.reason+='；清理异常：'+failures.join(' | ');cleanup(()=>this.status(this.stats.reason));}
  }finally{this.stopping=false;}
 }
 dispose(){this.disposed=true;this.stop();}
}
