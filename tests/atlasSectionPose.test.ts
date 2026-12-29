import {strict as assert} from "node:assert";
import test from "node:test";
import * as T from "three";
import {alignedCut} from "../app/atlas/dissection";
import {sectionPlane,strokePlane,newFrame,openPiece,otherSide,marginPin,openingProgress,openingPose} from "../app/atlas/sectionPose";
import {splitSectionGeometry} from "../app/atlas/sectionGeometry";
import {defaultLook,normaliseLook,startingLook,setMode} from "../app/atlas/appearance";
import {filmSamples,filmFrame} from "../app/atlas/FilmPass";

const z=new T.Vector3(0,0,1);
test("camera finishes reframing before any part of the silhouette swings into the controls",()=>{
  for(const lead of [112,208]){
    const start=openingPose(0,lead);
    assert.deepEqual(start,{view:0,swing:0});
    let moving=0,previous=start;
    for(let t=0;t<1;){
      t=openingProgress(t,160,lead);
      const pose=openingPose(t,lead);
      assert.ok(pose.swing>=previous.swing&&pose.view>=previous.view);
      if(pose.swing>0){
        assert.equal(pose.view,1);
        moving++;
      }
      previous=pose;
    }
    assert.ok(moving>=14);
    assert.deepEqual(previous,{view:1,swing:1});
  }
});
test("a cold frame cannot skip the visible 3D unfolding",()=>{
  let t=0;
  for(const elapsed of [0,1129,175])t=openingProgress(t,elapsed);
  assert.ok(t>0&&t<.15);
  assert.equal(openingProgress(t,-1),t);
  for(let i=2;i<13;i++)t=openingProgress(t,100);
  assert.ok(t<1);
  assert.equal(openingProgress(t,100),1);
  let normal=0;
  for(let i=0;i<40;i++)normal=openingProgress(normal,16);
  assert.equal(normal,1);
});
test("section stroke is finite and reversible in the native local frame",()=>{
 const g=new T.BoxGeometry(8,10,6).translate(70,-40,1120);
 const a=new T.Vector3(63,-43,0),b=new T.Vector3(78,-37,0);
 const first=strokePlane(g,a,b,z),reverse=strokePlane(g,b,a,z);
 assert.ok(first&&reverse);
 const p=sectionPlane(g,first),q=sectionPlane(g,reverse);
 assert.ok(p.normal.distanceTo(q.normal)<1e-6&&Math.abs(p.constant-q.constant)<1e-6);
 assert.ok(Math.abs(p.distanceToPoint(a))<1e-6&&Math.abs(p.distanceToPoint(b))<1e-6);
 assert.equal(strokePlane(g,a,a,z),undefined);
 assert.equal(strokePlane(g,a,a.clone().lerp(b,.1),z),undefined);
 assert.equal(strokePlane(g,a,b,new T.Vector3()),undefined);
 assert.equal(sectionPlane(g,alignedCut("y",25)).constant,42.5);
});
test("opening never overlaps halves and points both cut faces at the observer",()=>{
 for(const direction of [[1,0,0],[0,1,0],[0,0,-1],[.75,-.41,.28]]){
   const center=new T.Vector3(100,-130,70);
   const box=new T.BoxGeometry(9,21,4).translate(center.x,center.y,center.z);
   const n=new T.Vector3().fromArray(direction).normalize();
   const p=new T.Plane().setFromNormalAndCoplanarPoint(n,center.clone().addScaledVector(n,.5));
   const halves=splitSectionGeometry(box,p);
   assert.ok(halves);
   const reversed=otherSide(halves.cap);
   const j: ArrayLike<number>=halves.cap.index!.array;
   for(let i=0;i<reversed.index!.count;i+=3){
     assert.deepEqual([...reversed.index!.array.subarray(i,i+3)],[j[i],j[i+2],j[i+1]]);
   }
   for(const vertical of [true,false]){
     const frame=newFrame(p,center,new T.Quaternion(),[box],vertical);
     for(const sign of [1,-1]){
       const half=(sign===1?halves.positive:halves.negative).attributes.position;
       const obj=new T.Group(),v=new T.Vector3();
       for(let deg=0;deg<=90;deg+=5){
         openPiece(obj,frame,sign===1,deg*Math.PI/180);
         obj.updateMatrix();
         for(let j=0;j<half.count;j++){
           v.fromBufferAttribute(half,j).sub(frame.pivot).applyMatrix4(obj.matrix);
           assert.ok(v.dot(n)*sign>=-1e-4);
         }
       }
       const face=sign===1?halves.cap:reversed;
       const facing=v.fromBufferAttribute(face.attributes.normal,0).applyQuaternion(obj.quaternion).applyQuaternion(frame.rotation);
       assert.ok(facing.distanceTo(z)<1e-5);
     }
   }
 }
});
test("finite area-light samples cancel subpixel and key offsets",()=>{
 for(const [w,h,expected] of [[1200,830,5],[1600,1010,3],[3000,2000,1]]){
   const frames=Array.from({length:expected},(_,i)=>filmFrame(w,h,i));
   for(const key of ["x","y","h","v"] as const){
     assert.equal(frames[0][key],0);
     assert.ok(frames.every(f=>f.count===expected&&Math.abs(f[key])<.5));
     assert.ok(Math.abs(frames.reduce((a,f)=>a+f[key],0))<1e-8);
   }
 }
});
test("cinema settings keep previous links stable and stay bounded",()=>{
 const cinema=startingLook(new URL("https://example.org/?look=cinema"),null);
 assert.ok(cinema.realistic&&cinema.cinema);
 const plain=setMode(cinema,"diagram");
 assert.deepEqual(plain,{...defaultLook,realistic:false});
 assert.equal(normaliseLook({...cinema,aperture:8}).aperture,1);
 assert.equal(normaliseLook({...cinema,aperture:-3}).aperture,0);
 assert.equal(startingLook(new URL("https://example.org/?look=studio"),JSON.stringify(cinema)).cinema,undefined);
 assert.equal(filmSamples(1200,600,[8,4,2]),4);
 assert.equal(filmSamples(1920,1000,[8,4,2]),2);
 assert.equal(filmSamples(1920,1080,[8,4]),0);
 assert.equal(filmSamples(3000,2500,[2,4]),0);
});

test("panning a section match to a shortcut moves the button, never the correspondence",()=>{
 for(const [w,h] of [[390,362],[1134,718],[844,198]]){
   const original=[24,h*.5];
   assert.deepEqual(marginPin(original,true,w,h,[]),original);
   const marks=[original,[24,h*.5-35]];
   const button=marginPin(original,true,w,h,marks);
   assert.ok(button);
   assert.equal(button[0],24);
   for(const p of marks)assert.ok(Math.hypot(p[0]-button[0],p[1]-button[1])>=32);
   const top=marginPin([w*.5,22],false,w,h,[undefined,[w*.5,42]]);
   assert.ok(top&&Math.abs(top[0]-w*.5)>29);
   assert.deepEqual(original,[24,h*.5]);
 }
 assert.equal(marginPin([24,50],true,165,100,[[24,50]]),undefined);
});
