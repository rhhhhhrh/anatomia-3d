import * as T from "three";
import assert from "node:assert/strict";
import {test,after} from "node:test";
import {EyeModel} from "../app/atlas/porcine/EyeModel";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";

const V=T.Vector3;
const model=new EyeModel();
after(()=>{
 model.root.traverse(obj=>{if(obj instanceof T.Mesh)obj.geometry.dispose()});
 for(const material of Object.values(model.optics))material.dispose();
});

function measure(g:T.BufferGeometry){
 const p=g.attributes.position,index=g.index!;
 const a=new V(),b=new V(),c=new V();
 let volume=0;
 for(let i=0;i<index.count;i+=3){
  a.fromBufferAttribute(p,index.getX(i));
  b.fromBufferAttribute(p,index.getX(i+1));
  c.fromBufferAttribute(p,index.getX(i+2));
  volume+=a.dot(b.cross(c))/6;
 }
 return volume;
}

test("the fossa conforms to the posterior lens, free of it during opening and either transfer order",()=>{
 const {gel,lens}=model,p=gel.geometry.attributes.position;
 const map=new T.Matrix4(),v=new V();
 for(let step=0;step<=24;step++){
  const t=step/24;
  for(const [open,l,g] of [[0,0,0],[t,0,0],[1,t,0],[1,0,t]]){
   model.update({incised:t,open,lens:l,gel:g,lift:0});
   map.copy(lens.matrixWorld).invert().multiply(gel.matrixWorld);
   let seat=0;
   for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).applyMatrix4(map);
    const r2=(v.x/.433)**2+(v.y/.423041)**2;
    assert.ok(r2+(v.z/(v.z>0?.261:.292))**2>1);
    if(!open&&r2<.65&&v.z>-.32){
     const gap=-.292*Math.sqrt(1-r2)-v.z;
     assert.ok(gap>.004&&gap<.014);
     seat++;
    }
   }
   if(!open)assert.ok(seat>600);
  }
 }
});

test("transfer preserves volume, labels and normals and lands on the glass without intersecting the dish",()=>{
 const {gel}=model,g=gel.geometry,p=g.attributes.position,n=g.attributes.normal;
 const pose={incised:1,open:1,lens:1,gel:0,lift:0};
 model.update(pose);
 const before=p.array.slice(),volume=measure(g),v=new V(),ref=new V(),label=new V();
 assert.ok(volume>0);
 let floor=0;
 const steps=160;
 for(let i=0;i<=steps;i++){
  model.update({...pose,gel:i/steps});
  assert.equal(model.optics.lens.userData.dishLight.value,1);
  if(i===0)assert.equal(model.optics.gel.userData.dishLight.value,0);
  assert.ok(Math.abs(measure(g)/volume-1)<1e-6);
  model.anchor("gel",label);
  let gap=Infinity;
  for(let k=0;k<p.count;k++){
   v.fromBufferAttribute(p,k).applyMatrix4(gel.matrixWorld);
   gap=Math.min(gap,v.distanceTo(label));
   assert.ok(Math.abs(ref.fromBufferAttribute(n,k).length()-1)<.0001);
   const d=Math.hypot(v.x-4.65,v.y+1.64);
   if(d<1.44)assert.ok(v.z>(d>1.34?.446:.09));
   if(i===steps){
    assert.ok(d<1.32);
    if(v.z<.096)floor++;
   }
  }
  assert.ok(gap<1e-6);
 }
 assert.ok(floor>300);
 assert.equal(model.optics.gel.userData.dishLight.value,1);
 model.update(pose);
 assert.equal(model.optics.gel.userData.dishLight.value,0);
 assert.deepEqual(p.array,before);
});

test("free sections expose matching gel boundaries through flat and slanted cuts",()=>{
 const eye=new EyeVolume();
 try{
  for(let i=0;i<9;i++){
   const n=new V(Math.cos(i*.73),Math.sin(i*.73),.69*Math.sin(i)).normalize();
   const plane=new T.Plane(n,.145*Math.sin(i*1.42));
   const halves=eye.faces(plane);
   const a=halves.positive.find(s=>s.id==="gel"),b=halves.negative.find(s=>s.id==="gel");
   try{
    assert.ok(a?.face&&b?.face);
    const p=a.geometry.attributes.position;
    assert.deepEqual(p.array,b.geometry.attributes.position.array);
    assert.ok(p.count>45);
    const q=new V();
    for(let j=0;j<p.count;j++)assert.ok(Math.abs(plane.distanceToPoint(q.fromBufferAttribute(p,j)))<.0001);
   }finally{
    for(const part of [...halves.positive,...halves.negative])part.geometry.dispose();
   }
  }
 }finally{eye.dispose()}
});
