import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";
import {splitWindow,subtractWindows,type WindowCell} from "../app/atlas/porcine/volumeWindow";

const V=T.Vector3;
const material=new T.MeshStandardMaterial({side:T.DoubleSide});
const plane=(x:number,y:number,z:number,c=0)=>new T.Plane(new V(x,y,z),c);
const box=(x=0,y=0,a=.7,b=.6,floor=0)=>[
 plane(1,0,0,a-x),plane(-1,0,0,a+x),plane(0,1,0,b-y),plane(0,-1,0,b+y),plane(0,0,1,-floor)
];
function surface(geometry:T.BufferGeometry,id="outer",face=false):Surface{
 const p=geometry.attributes.position,rgba:number[]=[],coords:number[]=[];
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   rgba.push(.43,.6,.1,.5+.04*x+.05*y-.03*z);
   coords.push(42,3*x+y-2*z,x+y+z);
 }
 geometry.setAttribute("color",new T.Float32BufferAttribute(rgba,4));
 geometry.setAttribute("probe",new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Float32Array(coords),3),2,1));
 return {geometry,material,label:id,id,region:q=>q.z>0?"upper":"lower",face,primary:!face,order:face?1:0};
}
function pair(p:T.Plane,i:number){
 function cap(sign:number){
   const n=p.normal.clone().multiplyScalar(sign),v=n.z?new V(0,1,0):new V(0,0,1);
   const g=new T.PlaneGeometry(4,4);
   g.applyMatrix4(new T.Matrix4().makeBasis(v.clone().cross(n),v,n));
   const c=p.coplanarPoint(new V());
   g.translate(c.x,c.y,c.z);
   return surface(g,"cut"+i,true);
 }
 return {positive:[cap(-1)],negative:[cap(1)]};
}
function near(actual:number,expected:number,tolerance=2e-5){
 assert.ok(Math.abs(actual-expected)<tolerance,actual+" vs "+expected);
}
function metrics(list:Surface[],limits:WindowCell=[]){
 const a=new V(),b=new V(),c=new V();
 let area=0,volume=0,count=0;
 for(const {geometry:g} of list){
   const {attributes:{position:p},index}=g;
   for(let k=0;k<p.count;k++){
     a.fromBufferAttribute(p,k);
     for(const q of limits)assert.ok(q.distanceToPoint(a)>-2e-6);
   }
   for(let i=0;i<(index?.count??p.count);i+=3){
     a.fromBufferAttribute(p,index?index.getX(i):i);
     b.fromBufferAttribute(p,index?index.getX(i+1):i+1).sub(a);
     c.fromBufferAttribute(p,index?index.getX(i+2):i+2).sub(a);
     const w=b.cross(c);
     assert.ok(w.lengthSq()>0);
     area+=w.length()*.5;volume+=w.dot(a)/6;count++;
   }
 }
 return {area,volume,count};
}
function firstHit(list:Surface[],x:number,y:number){
 const hits=new T.Raycaster(new V(x,y,3),new V(0,0,-1)).intersectObjects(list.map(s=>new T.Mesh(s.geometry,s.material)));
 return hits[0]?.point.z;
}
function dispose(list:Surface[]){for(const s of list)s.geometry.dispose()}

test("a finite pocket has paired sides, a visible floor and an independently movable solid",()=>{
 const exterior=surface(new T.BoxGeometry(4,4,4)),cell=box(),faces=cell.map(pair);
 const inputs=[exterior,...faces.flatMap(p=>[...p.positive,...p.negative])];
 const owned=new Set(inputs.map(s=>s.geometry.attributes.position.array.buffer));
 let released=0;
 for(const s of inputs)s.geometry.addEventListener("dispose",()=>released++);
 const result=splitWindow([exterior],[],[],cell,faces);
 assert.ok(result);
 const {sample,remainder}=result;
 const sampleStats=metrics(sample,cell),restStats=metrics(remainder);
 near(sampleStats.volume,1.4*1.2*2);
 near(sampleStats.volume+restStats.volume,64);
 near(sampleStats.area,2*(1.4*1.2+1.4*2+1.2*2));
 near(restStats.area,96+2*(1.4+1.2)*2);
 near(firstHit(remainder,.1,.1)!,0);near(firstHit(remainder,.8,.1)!,2);
 near(firstHit(sample,.1,.1)!,2);assert.equal(firstHit(sample,.8,.1),undefined);
 for(const s of [...sample,...remainder]){
   const base=inputs.find(x=>x.region===s.region)!;
   assert.ok(base);assert.equal(s.material,material);
   assert.equal(s.id,base.id);assert.equal(s.order,base.order);
   const {position:p,color,probe}=s.geometry.attributes;
   assert.equal(owned.has(p.array.buffer),false);
   owned.add(p.array.buffer);
   assert.equal(color.itemSize,4);
   for(let i=0;i<p.count;i++){
     const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
     near(color.getW(i),.5+.04*x+.05*y-.03*z);
     near(probe.getX(i),3*x+y-2*z);near(probe.getY(i),x+y+z);
   }
   if(!s.face)assert.equal(s.geometry.groups.reduce((n,g)=>n+g.count,0),s.geometry.index!.count);
 }
 sample[0].geometry.translate(20,0,0);
 near(firstHit(remainder,.1,.1)!,0);near(firstHit([exterior],.1,.1)!,2);
 dispose(sample);dispose(remainder);
 assert.equal(released,0);
});

test("later sections keep holes open, including when a second window overlaps or shares a wall",()=>{
 const src=surface(new T.BoxGeometry(4,4,4)),a=box();
 const one=splitWindow([src],[],[],a,a.map(pair))!;
 const p=plane(1,0,0),q=pair(p,9);
 const plus=subtractWindows(q.positive,[a]),minus=subtractWindows(q.negative,[a]);
 near(metrics(plus).area,16-1.2*2);
 near(metrics(minus).area,16-1.2*2);
 assert.notEqual(plus[0].geometry,q.positive[0].geometry);
 const cut=bisect(one.remainder,[],p,plus,minus);
 assert.ok(cut);
 near(metrics(cut.positive,[p]).volume,(64-3.36)/2);
 near(metrics(cut.negative).volume,(64-3.36)/2);
 const b=box(.4),two=splitWindow(one.remainder,[],[a],b,b.map(pair))!;
 near(metrics(two.sample,b).volume,.4*1.2*2);
 near(metrics(two.remainder).volume,64-1.8*1.2*2);
 near(metrics(subtractWindows(pair(plane(0,0,1,-1),2).positive,[a,b])).area,16-1.8*1.2);
 const adjacent=box(1.4),three=splitWindow(one.remainder,[],[a],adjacent,adjacent.map(pair))!;
 near(metrics(three.sample,adjacent).volume,1.3*1.2*2);
 near(metrics(three.remainder).volume,64-2.7*1.2*2);
 near(metrics(three.remainder).area,96+2*2.7*2);
 const deeper=box(0,0,.7,.6,-1);
 const four=splitWindow(one.remainder,[],[a],deeper,deeper.map(pair))!;
 near(metrics(four.sample,deeper).volume,1.4*1.2);
 near(firstHit(four.remainder,0,0)!,-1);
 const side=box(.8,0,.5,.4,-1);
 const five=splitWindow(cut.positive,[p],[a],side,side.map(pair))!;
 near(metrics(five.sample,[p,...side]).volume,.8*(3-2*.4));
 near(metrics(five.remainder,[p]).volume+metrics(five.sample).volume,metrics(cut.positive).volume);
 assert.equal(splitWindow(one.remainder,[],[a],a,a.map(pair)),undefined);
});

test("recutting exactly along an old floor or wall keeps the existing cap on the material side",()=>{
 const src=surface(new T.BoxGeometry(4,4,4)),cell=box(0,0,.7,.6,.23);
 const one=splitWindow([src],[],[],cell,cell.map(pair))!;
 for(const side of cell){
   for(const sign of [-1,1]){
     const p=sign>0?side:side.clone().negate(),f=pair(p,10);
     const a=subtractWindows(f.positive,[cell]),b=subtractWindows(f.negative,[cell]);
     const split=bisect(one.remainder,[],p,a,b)!;
     const unbroken=sign>0?split.negative:split.positive;
     const open=sign>0?split.positive:split.negative;
     near(metrics(unbroken).volume,16*(2-side.constant));
     near(metrics(unbroken).area,32+16*(2-side.constant));
     near(metrics(unbroken).volume+metrics(open).volume,64-1.4*1.2*(2-.23));
     assert.ok(unbroken.some(s=>s.id==="cut"+cell.indexOf(side)));
     assert.ok(!open.some(s=>s.id==="cut"+cell.indexOf(side)));
   }
 }
});

test("old walls on the same infinite plane but in different footprints keep their material side",()=>{
 const src=[surface(new T.BoxGeometry(4,4,4))];
 const a=box(-1,1,.5,.5,-2),b=box(0,-1,.5,.5,-2),c=box(0,1,.5,.5,-2);
 const one=splitWindow(src,[],[],a,a.map(pair))!;
 const two=splitWindow(one.remainder,[],[a],b,b.map(pair))!;
 // The left side of c coincides with a's right wall and the infinite
 // plane of b's left wall. The old bottom is also an exterior surface.
 const three=splitWindow(two.remainder,[],[a,b],c,c.map(pair))!;
 near(metrics(two.sample,b).volume,4);
 near(metrics(three.sample,c).volume,4);
 near(metrics(three.sample).area,18);
 near(metrics(three.remainder).volume,52);
 near(metrics(three.remainder).area,96-6+(6+4)*4);
});

test("empty, tangent and one-sided cuts fail, legitimate flush and off-edge windows keep the real shell",()=>{
 const src=[surface(new T.BoxGeometry(4,4,4))];
 for(const cell of [box(2.7),box(-4),box(0,0,.7,.6,2),box(0,0,3,3,-3)]){
   assert.equal(splitWindow(src,[],[],cell,cell.map(pair)),undefined);
 }
 const cell=box(),broken=cell.map(pair);
 broken[0].negative=[];
 assert.equal(splitWindow(src,[],[],cell,broken),undefined);
 assert.equal(splitWindow(src,[],[],cell,cell.map(()=>({positive:[],negative:[]}))),undefined);
 for(const x of [1.3,2]){
   const limits=box(x),faces=limits.map(pair);
   faces[1]={positive:[],negative:[]};
   const {sample,remainder}=splitWindow(src,[],[],limits,faces)!;
   near(metrics(sample,limits).volume,(2-x+.7)*1.2*2);
   near(metrics(remainder).volume+metrics(sample).volume,64);
 }
 const p=plane(1,0,0),f=pair(p,7);
 const cut=bisect(src,[],p,f.positive,f.negative)!;
 const clip=box(.7);
 const beside=splitWindow(cut.positive,[p],[],clip,clip.map(pair))!;
 near(metrics(beside.sample,[p,...clip]).area,13.76);
 near(metrics(beside.remainder).volume,32-3.36);
});

test("rotated 3, 6 and 8-sided cells preserve volume and do not split every outside triangle",()=>{
 const rotation=new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromEuler(new T.Euler(.3,-.84,.37)));
 for(const n of [3,6,8]){
   const sides=Array.from({length:n},(_,i)=>plane(Math.sin(2*Math.PI*i/n),Math.cos(2*Math.PI*i/n),0,.53));
   sides.push(plane(0,0,1,-.25));
   const src=surface(new T.BoxGeometry(4,4,4,32,32,32));
   const caps=sides.map(pair);
   for(const s of [src,...caps.flatMap(p=>[...p.positive,...p.negative])])s.geometry.applyMatrix4(rotation);
   for(const p of sides)p.applyMatrix4(rotation);
   const {sample,remainder}=splitWindow([src],[],[],sides,caps)!;
   const a=metrics(sample,sides),b=metrics(remainder);
   near(a.volume,1.75*n*.53**2*Math.tan(Math.PI/n));
   near(a.volume+b.volume,64);
   assert.ok(a.count+b.count<1.06*metrics([src]).count);
 }
});

test("a pig-eye window retains the optical layers and a second oblique section excludes the removed cell",()=>{
 const eye=new EyeVolume();
 const cell=box(.01,.04,.24,.19,.43),caps=cell.map(p=>eye.faces(p));
 const {sample,remainder}=splitWindow(eye.base,[],[],cell,caps)!;
 const ids=new Set(sample.filter(s=>s.face).map(s=>s.id));
 for(const id of ["cornea","iris","lens"])assert.ok(ids.has(id));
 assert.ok(sample.some(s=>s.id==="cornea"&&s.material.transparent));
 metrics(sample,cell);metrics(remainder);
 const p=new T.Plane(new V(1,.13,-.09).normalize(),.04);
 const face=eye.faces(p),a=subtractWindows(face.positive,[cell]),b=subtractWindows(face.negative,[cell]);
 const section=bisect(remainder,[],p,a,b)!;
 metrics(section.positive,[p]);metrics(section.negative,[p.clone().negate()]);
 for(const s of a){
   const q=new V(),attr=s.geometry.attributes.position;
   for(let i=0;i<attr.count;i++){
     q.fromBufferAttribute(attr,i);
     assert.ok(cell.some(w=>w.distanceToPoint(q)<2e-6));
   }
 }
 for(const f of [...caps,face,section]){dispose(f.positive);dispose(f.negative)}
 dispose(a);dispose(b);dispose(sample);dispose(remainder);
 eye.dispose();
});
