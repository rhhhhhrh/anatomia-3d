import * as T from "three";
import type {Surface} from "./serialSection";
import type {SurveyPose} from "./CarpProjection";
import {referenceWidth,type Take} from "./carpContour";

// Rigid photographic registration. Fitted plates have fixed calibration
// frames for the pigment estimate. The holdout never contributes to it.
// The comparison uses the actual mounted surfaces and actual lighting.
// Frame centre, scale, roll, yaw, pitch (rad) and focal length.
export const sweep={
 Bed:[0xfff8f2,1.976],Sky:[0xeff5ff,1.976],Key:[0xfff9f6,1.98],
 Fill:[0xe9f2ff,1.184],Rim:[0xf7fcff,1.52],Bounce:[0xfff4e9,2.38]
} as const;
export const settings={
 broadside:[466.3,210.7,2.626,0.129,-0.028,0.358,3470],
 detail:[337.7,337,4.164,0.017,0.579,0.016,2110],
 reverse:[552.251282,271.051304,2.606891103,-.0346766077,-.0440122185,-.156803827,1137.354938],
 // Fixed camera only. 35 mm, 1677.418 px/cm, 5158 px crop to 1024.
 // Fit the rigid mount from matching head and trunk landmarks on the
 // detail stock. Keep the same camera on every pose and model version.
 heldOut:[162.940394,329.9969403,3.7500775,-0.0869046,0.2918546,0.0165259,1165.5420706]
} as const;

export class CarpBenchView{
 readonly scene=new T.Scene();
 readonly camera:T.PerspectiveCamera;
 private readonly rig=new T.Group();
 private readonly key=new T.DirectionalLight(...sweep.Key);
 constructor(surfaces:readonly Surface[],take:Take){
  const [ox,oy,scale,roll,yaw,pitch,f]=settings[take];
  const w=referenceWidth(take),h=take==="heldOut"?683:w*.5;
  // Work close to the actual specimen depth. A near plane of 1 at
  // this focal length cannot reliably separate rim, iris and pupil.
  const radius=240*scale;
  this.camera=new T.PerspectiveCamera(2*Math.atan(h/(2*f))*180/Math.PI,w/h,Math.max(1,f-radius),f+radius);
  this.camera.position.z=f;this.camera.updateMatrixWorld();
  const fish=new T.Group();
  for(const surface of surfaces){
   if(!surface.id?.startsWith("fish-"))continue;
   const mesh=new T.Mesh(surface.geometry,surface.material);
   mesh.name=surface.id;
   fish.add(mesh);
  }
  if(!fish.children.length)throw Error("找不到实验台的鲤鱼模型");
  // Match the photographed orientation, including the opposing
  // cheek, paired fins and ventral lip of the left-facing specimen.
  if(take==="reverse")fish.scale.set(scale,scale,-scale);
  else fish.scale.set(-scale,scale,scale);
  fish.rotation.set(pitch,-yaw,-roll,"ZXY");
  this.rig.add(fish);
  this.rig.position.set(ox-w/2,h/2-oy,0);
  const lift=new T.HemisphereLight(sweep.Sky[0],...sweep.Bed);
  const fill=new T.DirectionalLight(...sweep.Fill);
  fill.position.set(-.94,-.76,.92);
  const rim=new T.DirectionalLight(...sweep.Rim);
  rim.position.set(.25,1,-.38);
  // The original studio uses a high-key surround. Approximate the
  // soft bounce from the pale sweep with a low, broad white fill.
  const bounce=new T.DirectionalLight(...sweep.Bounce);
  bounce.position.set(.18,-1,-.31);
  this.scene.add(this.rig,lift,this.key,fill,rim,bounce);
  this.pose({yaw:0,pitch:0,light:0});
 }
 pose(p:SurveyPose){
  this.rig.rotation.set(p.pitch*Math.PI/180,p.yaw*Math.PI/180,0,"YXZ");
  this.key.position.set(.65+p.light,1,.98);
 }
 // Only the camera rig is ours. The living tray owns its materials,
 // geometries, GPU atlas and undo stack.
 dispose(){
  this.rig.clear();this.scene.clear();
 }
}
