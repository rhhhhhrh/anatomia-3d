import {Quaternion} from "three";
import {WristImuPipeline} from "./WristImuPipeline";
export interface WristSerialPort {
 open(options:{baudRate:number}):Promise<void>;close():Promise<void>;
 setSignals?(signals:{dataTerminalReady:boolean}):Promise<void>;
 readable:ReadableStream<Uint8Array>|null;writable:WritableStream<Uint8Array>|null;
}
export interface WristSerialApi {requestPort():Promise<WristSerialPort>}
export type WristSerialStatus="idle"|"requesting"|"connected"|"calibrating"|"heading-required"|"ready"|"fault";
/** WebSerial lifecycle with explicit calibration and orientation-only output. */
export class WristSerialSession {
 private generation=0;private disposed=false;private port:WristSerialPort|null=null;
 private reader:ReadableStreamDefaultReader<Uint8Array>|null=null;
 private timer:ReturnType<typeof setInterval>|null=null;private calibrating=false;
 private pipeline:WristImuPipeline|null=null;private status:WristSerialStatus="idle";
 private mounting=new Quaternion();private openedAt=0;
 constructor(private readonly api:WristSerialApi,private readonly onPose:(q:Quaternion)=>void,private readonly onCancel:(reason:string)=>void,private readonly onStatus:(state:WristSerialStatus,reason:string)=>void){}
 async connect(){
  if(this.disposed||this.status!=="idle")return;
  const generation=++this.generation;this.publish("requesting","");
  let port:WristSerialPort|null=null;
  try{
   // Must be invoked directly by a user-gesture command, not a React effect.
   port=await this.api.requestPort();
   if(this.disposed||generation!==this.generation)return;
   await port.open({baudRate:115200});
   if(this.disposed||generation!==this.generation){await port.close();return;}
   await port.setSignals?.({dataTerminalReady:true});
   if(this.disposed||generation!==this.generation){await port.close();return;}
   if(!port.readable)throw new Error("Serial readable unavailable");
   this.port=port;
   this.pipeline=new WristImuPipeline("anatomia-xiao-wrist-candidate",reason=>this.fault(reason),q=>{if(generation===this.generation&&this.status==="ready")this.onPose(q);},this.mounting);
   this.reader=port.readable.getReader();this.publish("connected","Calibration required; IMU angle only, mouse position/trigger");
   this.openedAt=performance.now();
   this.timer=setInterval(()=>{
    if(this.disposed||generation!==this.generation)return;
    const now=performance.now();
    if(!this.pipeline?.receivedSample&&now-this.openedAt>3000)this.fault("no-serial-data");
    else this.pipeline?.tick(now);
   },50);
   void this.readLoop(generation,this.reader);
  }catch(error){
   if(generation!==this.generation||this.disposed)return;
   if(port&&port!==this.port)try{await port.close();}catch{/* unopened/failed port */}
   this.onCancel("connection-failed");
   this.publish("idle",error instanceof Error?error.message:"Connection rejected");
  }
 }
 calibrate(){if(!this.pipeline||!["connected","heading-required","ready"].includes(this.status)||!this.pipeline.beginCalibration())return;this.onCancel("recalibration");this.calibrating=true;this.publish("calibrating","Keep wrist still for 100 valid samples");}
 get progress(){return this.pipeline?.fusion.stationarySamples??0;}
 recenter(){return this.status==="ready"&&!!this.pipeline?.isFresh(performance.now())&&this.pipeline.fusion.resetHeading();}
 heading(){if(this.status!=="heading-required"||!this.pipeline?.isFresh(performance.now())||!this.pipeline.fusion.resetHeading())return false;this.calibrating=false;this.publish("ready","Relative yaw drifts; reset heading periodically");return true;}
 async recoverSensor(){
  if(this.status!=="fault"||!this.port?.writable||this.disposed)return;
  const generation=this.generation,port=this.port,writer=port.writable!.getWriter();
  try{await writer.write(new TextEncoder().encode("R"));if(generation!==this.generation||this.disposed)return;this.pipeline?.confirmNewSession();this.openedAt=performance.now();this.calibrating=false;this.publish("connected","Sensor recovery requested; recalibrate and confirm heading");}
  catch{if(generation===this.generation)this.fault("recovery-write-failed");}
  finally{writer.releaseLock();if(generation!==this.generation||this.disposed)try{await port.close();}catch{/* old detached port only */}}
 }
 async disconnect(){
  const generation=++this.generation;if(this.timer){clearInterval(this.timer);this.timer=null;}
  this.pipeline?.dispose();this.pipeline=null;this.calibrating=false;
  const reader=this.reader,port=this.port;this.reader=null;this.port=null;
  this.publish("idle","");
  if(reader){try{await reader.cancel();}catch{/* already closed */}try{reader.releaseLock();}catch{/* loop may release */}}
  if(port)try{await port.close();}catch{/* reader teardown/physical removal */}
  if(generation===this.generation)this.publish("idle","");
 }
 async dispose(){if(this.disposed)return;this.disposed=true;await this.disconnect();}
 getStatus(){return this.status;}
 setMounting(value:Quaternion){
  if(this.disposed||!value.toArray().every(Number.isFinite)||value.lengthSq()<1e-12)return false;
  this.onCancel("mounting-change");this.mounting.copy(value).normalize();
  this.pipeline?.dispose();const generation=this.generation;
  if(this.port){this.openedAt=performance.now();this.pipeline=new WristImuPipeline("anatomia-xiao-wrist-candidate",reason=>this.fault(reason),q=>{if(generation===this.generation&&this.status==="ready")this.onPose(q);},this.mounting);this.publish("connected","Mount changed: recalibrate and confirm heading");}
  this.calibrating=false;return true;
 }
 private async readLoop(generation:number,reader:ReadableStreamDefaultReader<Uint8Array>){
  const decoder=new TextDecoder("utf-8",{fatal:true});
  try{while(generation===this.generation&&!this.disposed){const result=await reader.read();if(generation!==this.generation)return;if(result.done){this.fault("serial-disconnected");return;}const text=decoder.decode(result.value,{stream:true});this.pipeline?.feed(text,performance.now(),this.calibrating);if(this.calibrating&&this.pipeline?.status().biasCalibrated){this.calibrating=false;this.publish("heading-required","Confirm neutral blade angle");}}}
  catch{if(generation===this.generation&&!this.disposed)this.fault("serial-read-failed");}
  finally{try{reader.releaseLock();}catch{/* disconnect may release */}}
 }
 private fault(reason:string){if(this.status==="fault"||this.disposed)return;this.calibrating=false;this.publish("fault",reason);this.onCancel(reason);}
 private publish(state:WristSerialStatus,reason:string){this.status=state;if(!this.disposed)this.onStatus(state,reason);}
}
