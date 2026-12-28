import {Quaternion} from "three";
import {WristImuProtocol} from "./WristImuProtocol";
import {WristOrientationFusion} from "./WristOrientationFusion";
/** Transport-neutral safety boundary. Cancel sink must lift/cancel, never commit. */
export class WristImuPipeline {
 private parser:WristImuProtocol;readonly fusion:WristOrientationFusion;
 private failed=false;private disposed=false;private lastArrival:number|null=null;
 constructor(deviceId:string,private readonly cancel:(reason:string)=>void,private readonly orientation:(value:Quaternion)=>void,mounting=new Quaternion()){this.parser=new WristImuProtocol(deviceId);this.fusion=new WristOrientationFusion(mounting);}
 feed(text:string,arrivalMs:number,calibrate=false){
  if(this.disposed||this.failed)return;
  const result=this.parser.push(text);
  if(result.fault||result.errors){this.fail("invalid-or-sensor-fault");return;}
  for(const packet of result.packets){this.lastArrival=arrivalMs;if(calibrate&&!this.fusion.status().biasCalibrated)this.fusion.calibrateStationary(packet);else{const armed=this.fusion.status().headingCalibrated,value=this.fusion.update(packet);if(armed&&!this.fusion.status().headingCalibrated){this.fail("device-time-gap");return;}if(value)this.orientation(this.fusion.displayOrientation());}}
 }
 tick(now:number){if(!this.disposed&&this.lastArrival!==null&&now-this.lastArrival>250)this.fail("sample-timeout");}
 confirmNewSession(){if(this.disposed)return false;this.parser.reset();this.fusion.reset();this.failed=false;this.lastArrival=null;return true;}
 // Calibration may start during a USB packet. Keep the framing and sequence check.
 beginCalibration(){if(this.disposed||this.failed)return false;this.fusion.reset();return true;}
 get receivedSample(){return this.lastArrival!==null;}
 isFresh(now:number){return this.lastArrival!==null&&now-this.lastArrival<=250&&!this.failed&&!this.disposed;}
 disconnect(){this.fail("disconnected");}
 dispose(){if(this.disposed)return;this.fail("disposed");this.disposed=true;}
 status(){return{failed:this.failed,disposed:this.disposed,...this.fusion.status()};}
 private fail(reason:string){if(this.failed)return;this.failed=true;this.fusion.reset();this.cancel(reason);}
}
