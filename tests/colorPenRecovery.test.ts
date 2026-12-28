import test from 'node:test';import assert from 'node:assert/strict';
import {ColorPenTracker} from '../app/anatomy/dissection/input/camera/ColorPenTracker';
import {detectColorPen} from '../app/anatomy/dissection/input/camera/ColorPenDetector';
const p=(axis=.3)=>({pen:{center:[.5,.5] as [number,number],axis,area:300,confidence:1},reason:'image-axis-only'});
function ready(){const t=new ColorPenTracker(true);for(let i=1;i<=5;i++)t.update(p(),i*20,i*20);assert.equal(t.active,false);t.confirm(100);return t;}
test('initial consent required even with auto recovery enabled',()=>{const t=new ColorPenTracker(true);for(let i=1;i<=10;i++)assert.equal(t.update(p(),i*20,i*20),null);});
test('loss freezes then five stable frames recover original angle baseline',()=>{const t=ready();assert.equal(t.update({pen:null,reason:'missing-occluded-or-not-elongated'},120,120),null);for(let i=7;i<11;i++)assert.equal(t.update(p(.5),i*20,i*20),null);const sample=t.update(p(.5),220,220)!;assert.ok(sample);assert.ok(Math.abs(sample.relativeQuaternion[2]-Math.sin(-.1))<1e-8);});
test('interrupted recovery must restart five consecutive frames',()=>{const t=ready();t.revoke('lost');for(let i=6;i<9;i++)t.update(p(),i*20,i*20);t.update({pen:null,reason:'missing-occluded-or-not-elongated'},180,180);for(let i=10;i<14;i++)assert.equal(t.update(p(),i*20,i*20),null);assert.ok(t.update(p(),280,280));});
test('ambiguous and stale observations do not move',()=>{const t=ready();assert.equal(t.update({pen:null,reason:'ambiguous-color-components'},120,120),null);assert.equal(t.update(p(),140,441),null);assert.equal(t.active,false);});
test('stop or real fault forgets calibration',()=>{const t=ready();t.forget('stop');for(let i=6;i<=15;i++)assert.equal(t.update(p(),i*20,i*20),null);assert.equal(t.active,false);});
test('different area cannot recover under old calibration',()=>{const t=ready();t.revoke('lost');for(let i=6;i<=15;i++){const q=p();q.pen.area=100;assert.equal(t.update(q,i*20,i*20),null);}});
test('watchdog expires at301ms with no extrapolation',()=>{const t=ready();t.expire(401);assert.equal(t.active,false);});
test('detector normalized bounds match pixel edges',()=>{const d=new Uint8ClampedArray(40000);for(let y=20;y<80;y++)for(let x=45;x<51;x++)d.set([255,0,0,255],(y*100+x)*4);assert.deepEqual(detectColorPen(d,100,100,0).pen?.bounds,[.45,.2,.06,.6]);});
