import {Quaternion,Vector3,MathUtils} from "three";
import type {WristImuPacket} from "./WristImuProtocol";
/** Candidate complementary orientation filter, not a position/force tracker. */
export class WristOrientationFusion {
 private orientation=new Quaternion();private display=new Quaternion();private bias=new Vector3();private baseline=new Quaternion();
 private previousTime:number|null=null;private calibrationSum=new Vector3();private sampleCount=0;
 get stationarySamples(){return this.sampleCount;}
 private calibrated=false;private headingCalibrated=false;
 constructor(private readonly mounting=new Quaternion(),private readonly smoothingSeconds=.025){
  if(!mounting.toArray().every(Number.isFinite)||mounting.lengthSq()<1e-12)throw new Error("Invalid proper mounting rotation");
  this.mounting.normalize();
 }
 reset(){this.orientation.identity();this.display.identity();this.bias.set(0,0,0);this.previousTime=null;this.calibrationSum.set(0,0,0);this.sampleCount=0;this.calibrated=false;this.headingCalibrated=false;this.baseline.identity();}
 calibrateStationary(packet:WristImuPacket){
  const a=new Vector3(...packet.accelG),g=new Vector3(...packet.gyroDps);
  const gap=this.previousTime===null?0:packet.timestampMs-this.previousTime;
  this.previousTime=packet.timestampMs;
  if(Math.abs(a.length()-1)>.05||g.length()>3||gap<0||gap>100){this.calibrationSum.set(0,0,0);this.sampleCount=0;return false;}
  this.calibrationSum.add(g);if(++this.sampleCount<100)return false;
  this.bias.copy(this.calibrationSum).multiplyScalar(1/this.sampleCount);
  this.orientation.setFromUnitVectors(a.normalize(),new Vector3(0,0,1));this.previousTime=packet.timestampMs;this.calibrated=true;this.headingCalibrated=false;this.calibrationSum.set(0,0,0);return true;
 }
 resetHeading(){if(!this.calibrated)return false;this.baseline.copy(this.mapped());this.display.identity();this.headingCalibrated=true;return true;}
 update(packet:WristImuPacket){
  if(!this.calibrated)return null;
  const prior=this.previousTime;this.previousTime=packet.timestampMs;
  if(prior===null)return null;const dt=(packet.timestampMs-prior)/1000;
  if(dt<=0||dt>.1){this.headingCalibrated=false;return null;}
  const omega=new Vector3(...packet.gyroDps).sub(this.bias).multiplyScalar(MathUtils.DEG2RAD),speed=omega.length();
  const predicted=this.orientation.clone();
  if(speed>1e-10)predicted.multiply(new Quaternion().setFromAxisAngle(omega.multiplyScalar(1/speed),speed*dt)).normalize();
  const accel=new Vector3(...packet.accelG);
  if(Math.abs(accel.length()-1)<.15){
   const gravity=accel.normalize().applyQuaternion(predicted);
   const correction=new Quaternion().setFromUnitVectors(gravity,new Vector3(0,0,1));
   correction.slerp(new Quaternion(),Math.exp(-dt/.5));
   predicted.premultiply(correction).normalize();
  }
  this.orientation.copy(predicted).normalize();
  if(!this.headingCalibrated)return null;
  const physical=this.mapped().premultiply(this.baseline.clone().invert()).normalize();
  this.display.slerp(physical,1-Math.exp(-dt/this.smoothingSeconds)).normalize();
  return physical;
 }
 displayOrientation(){return this.display.clone();}
 private mapped(){return this.mounting.clone().multiply(this.orientation).multiply(this.mounting.clone().invert()).normalize();}
 status(){return{biasCalibrated:this.calibrated,headingCalibrated:this.headingCalibrated,biasDps:this.bias.toArray(),orientationOnly:true as const,yawReference:"relative-drifting" as const};}
}
