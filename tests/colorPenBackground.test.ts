import test from 'node:test';
import assert from 'node:assert/strict';
import {detectColorPen} from '../app/anatomy/dissection/input/camera/ColorPenDetector';
import {ColorPenTracker} from '../app/anatomy/dissection/input/camera/ColorPenTracker';
function detect(rects:number[][]){const data=new Uint8ClampedArray(100*100*4);for(const [x,y,w,h] of rects)for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.set([220,55,90,255],(j*100+i)*4);return detectColorPen(data,100,100,0);}
const shaft=[45,20,6,60];
test('red pen plus significant square is not ambiguous',()=>assert.ok(detect([shaft,[5,5,10,10]]).pen));
test('large roundish background does not compete with shaft',()=>assert.ok(detect([shaft,[65,20,30,30]]).pen));
test('background squares alone never create a pen',()=>assert.equal(detect([[5,5,10,10],[65,20,30,30]]).pen,null));
test('two similar shafts remain ambiguous even with square background',()=>assert.equal(detect([shaft,[70,20,6,60],[5,5,10,10]]).reason,'ambiguous-color-components'));
test('border truncated competing shaft remains ambiguous',()=>assert.equal(detect([shaft,[0,20,6,60]]).reason,'ambiguous-color-components'));
test('two fragments of a split shaft fail closed',()=>assert.equal(detect([[45,10,6,30],[45,60,6,30]]).reason,'ambiguous-color-components'));
test('background entering during authorized tracking no longer revokes',()=>{const t=new ColorPenTracker();for(let i=1;i<=5;i++)t.update(detect([shaft]),i*20,i*20);assert.ok(t.confirm(100));assert.ok(t.update(detect([shaft,[5,5,10,10]]),120,120));assert.equal(t.active,true);});
test('genuine one-frame loss still revokes and recovery requires manual authorization',()=>{const t=new ColorPenTracker();for(let i=1;i<=5;i++)t.update(detect([shaft]),i*20,i*20);t.confirm(100);assert.equal(t.update(detect([]),120,120),null);assert.equal(t.active,false);for(let i=7;i<=12;i++)t.update(detect([shaft]),i*20,i*20);assert.equal(t.active,false);});
