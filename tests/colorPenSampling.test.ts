import test from 'node:test';import assert from 'node:assert/strict';
import {colorPenSampleSize,sampleColorPenFrame} from '../app/anatomy/dissection/input/camera/ColorPenSampling';
import {detectColorPen} from '../app/anatomy/dissection/input/camera/ColorPenDetector';
import {ColorPenTracker} from '../app/anatomy/dissection/input/camera/ColorPenTracker';
// Same physical pixel-space axis, not normalized-image coordinates (which distort angles).
function raster(sw:number,sh:number,w:number,h:number,angle:number){const pixels=new Uint8ClampedArray(w*h*4),cx=.57*sw,cy=.43*sh,length=Math.min(sw,sh)*.42,thickness=Math.min(sw,sh)*.035;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=(x+.5)*sw/w-cx,dy=(y+.5)*sh/h-cy,u=dx*Math.cos(angle)+dy*Math.sin(angle),v=-dx*Math.sin(angle)+dy*Math.cos(angle);if(Math.abs(u)<length/2&&Math.abs(v)<thickness/2)pixels.set([255,0,255,255],(y*w+x)*4);}return pixels;}
const error=(a:number,b:number)=>Math.abs(Math.atan2(Math.sin(2*(a-b)),Math.cos(2*(a-b)))/2);
for(const [sw,sh,ew,eh] of [[1920,1080,320,180],[1080,1920,180,320],[640,480,320,240]]){
 test(`${sw}:${sh} retains isotropic pixels and off-center pointer`,()=>{const {width:w,height:h}=colorPenSampleSize(sw,sh);assert.deepEqual([w,h],[ew,eh]);assert.equal(w/sw,h/sh);const angle=.55,d=detectColorPen(raster(sw,sh,w,h,angle),w,h,300);assert.ok(d.pen);assert.ok(error(d.pen.axis,angle)<.015);assert.ok(Math.abs(d.pen.center[0]-.57)<.006);assert.ok(Math.abs(d.pen.center[1]-.43)<.006);
 const t=new ColorPenTracker();for(let i=1;i<=5;i++)t.update(d,i*20,i*20);assert.ok(t.confirm(100));const next=detectColorPen(raster(sw,sh,w,h,angle+.12),w,h,300),s=t.update(next,120,120)!;assert.ok(s);assert.ok(Math.abs(s.pointer[0]-.14)<.012);assert.ok(Math.abs(s.pointer[1]-.14)<.012);assert.ok(Math.abs(2*Math.atan2(s.relativeQuaternion[2],s.relativeQuaternion[3])+.12)<.025);});
}
test('old forced4:3 transform demonstrably distorts portrait and landscape axis',()=>{for(const [sw,sh] of [[1920,1080],[1080,1920]]){const d=detectColorPen(raster(sw,sh,320,240,.55),320,240,300);assert.ok(d.pen);assert.ok(error(d.pen.axis,.55)>.1);}});
test('invalid or extreme source sizes reject without stretching',()=>{for(const [w,h] of [[0,0],[NaN,240],[320,Infinity],[10,320],[100000,16]])assert.throws(()=>colorPenSampleSize(w,h));});
test('raster rounding is bounded and does not upscale small inputs',()=>{assert.deepEqual(colorPenSampleSize(160,90),{width:160,height:90});const s=colorPenSampleSize(641,479);assert.equal(s.width,320);assert.ok(Math.abs(s.height-479*320/641)<=.5);});
test('actual bitmap adapter forwards source-derived size and no crop/mirror',async()=>{const original=globalThis.createImageBitmap;let args:unknown[]=[];const bitmap={} as ImageBitmap;globalThis.createImageBitmap=((...a:unknown[])=>{args=a;return Promise.resolve(bitmap);}) as typeof createImageBitmap;try{const video={videoWidth:1080,videoHeight:1920} as HTMLVideoElement;assert.equal(await sampleColorPenFrame(video),bitmap);assert.deepEqual(args,[video,{resizeWidth:180,resizeHeight:320,resizeQuality:'high'}]);}finally{globalThis.createImageBitmap=original;}});
