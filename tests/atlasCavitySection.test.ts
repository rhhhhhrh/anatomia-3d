import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {buildCavitySection,splitCavitySection} from "../app/atlas/cavitySection";
import {buildSectionGeometry} from "../app/atlas/sectionGeometry";

const xy=new T.Plane(new T.Vector3(0,0,1),0);
const solid=(size=2)=>new T.BoxGeometry(size,size,size);
function capArea(cap:T.BufferGeometry,plane=xy){
  const p=cap.attributes.position,n=cap.attributes.normal,t=cap.index!.array;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let total=0;
  for(let i=0;i<t.length;i+=3){
    a.fromBufferAttribute(p,t[i]);
    b.fromBufferAttribute(p,t[i+1]).sub(a);
    c.fromBufferAttribute(p,t[i+2]).sub(a);
    const dot=b.cross(c).dot(plane.normal);
    assert.ok(dot<0);
    assert.ok(Math.abs(plane.distanceToPoint(a))<.00015);
    assert.ok(a.fromBufferAttribute(n,t[i]).dot(plane.normal)<-.9999);
    total-=dot*.5;
  }
  return total;
}

test("crossings inside one cavity subtract its union, never an even-odd island",()=>{
  const wall=solid(8),a=solid(),b=solid().translate(.7,.6,0);
  const cavity=mergeGeometries([a,b]);
  assert.equal(buildSectionGeometry(wall,xy,[cavity]),undefined);
  const cap=buildCavitySection(wall,xy,[cavity]);
  assert.ok(cap);
  assert.ok(Math.abs(capArea(cap)-(64-8+1.3*1.4))<.0001);
  // The intersection of the two diagonally offset squares is still a void.
  const ray=new T.Raycaster(new T.Vector3(.125,.3,-2),new T.Vector3(0,0,1));
  assert.equal(ray.intersectObject(new T.Mesh(cap)).length,0);
});

test("separate chambers cannot communicate through a fabricated cut",()=>{
  const wall=solid(8),left=solid();
  for(const right of [solid().translate(.7,.6,0),solid().translate(2,0,0),solid(1),solid().translate(3.5,0,0)]){
    assert.equal(buildCavitySection(wall,xy,[left,right]),undefined);
    assert.equal(splitCavitySection(wall,xy,[left,right]),undefined);
  }
  const open=new T.CylinderGeometry(1,1,2,24,1,true).rotateX(Math.PI/2);
  assert.equal(buildCavitySection(wall,xy,[open]),undefined);
  const valid=splitCavitySection(wall,xy,[solid().translate(-2,0,0),solid().translate(2,0,0)]);
  assert.ok(valid);
  assert.ok(Math.abs(capArea(valid.cap)-56)<.0001);
  assert.ok(valid.positive.attributes.uv&&valid.negative.attributes.normal);
});

test("a cut through exact mesh edges respects the shared oblique local frame",()=>{
  const plane=new T.Plane(new T.Vector3(1,1,0).normalize(),0);
  const cap=buildCavitySection(solid(6),plane,[solid()]);
  assert.ok(cap);
  assert.ok(Math.abs(capArea(cap,plane)-32*Math.SQRT2)<.0001);
});

async function source(file:string){
  const data=readFileSync(new URL("../public/assets/atlas/study/models/"+file+".glb",import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
  return (id:string)=>{
    const mesh=gltf.scene.getObjectByName(id) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    mesh.material.side=T.DoubleSide;
    return mesh;
  };
}

// An independent 3D test: the signed number of exits along an oblique ray
// tests inclusion in the source volume, without consulting any slice edges.
const direction=new T.Vector3(.325,.413,.973).normalize();
function contains(mesh:T.Mesh,p:T.Vector3){
  const ray=new T.Raycaster(p,direction);
  let winding=0;
  for(const hit of ray.intersectObject(mesh))winding+=Math.sign(hit.face!.normal.dot(direction));
  return winding!==0;
}
test("the registered myocardial cap matches measured wall and ventricular occupancy",async()=>{
  const thorax=await source("thorax"),heart=await source("heart");
  const wall=thorax("heart"),left=heart("ventricle-l"),right=heart("ventricle-r");
  const cavities=[left.geometry,right.geometry];
  const center=new T.Box3().setFromBufferAttribute(wall.geometry.attributes.position as T.BufferAttribute).getCenter(new T.Vector3());
  const hits=[0,0,0];
  for(const normal of [new T.Vector3(1,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,1)]){
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,center);
    const cut=splitCavitySection(wall.geometry,plane,cavities);
    assert.ok(cut);
    assert.ok(capArea(cut.cap,plane)>0);
    for(const [sign,half] of [[1,cut.positive],[-1,cut.negative]] as const){
      const positions=half.attributes.position;
      const p=new T.Vector3();
      for(let i=0;i<positions.count;i++){
        assert.ok(plane.distanceToPoint(p.fromBufferAttribute(positions,i))*sign>=-.00015);
      }
    }
    const patch=new T.Mesh(cut.cap);
    const u=new T.Vector3(normal.z,normal.x,normal.y),v=new T.Vector3().crossVectors(normal,u);
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
      const p=center.clone().addScaledVector(u,11.3*i+.287).addScaledVector(v,10.7*j-.37);
      const l=contains(left,p),r=contains(right,p),solid=contains(wall,p)&&!l&&!r;
      if(l)hits[0]++;
      if(r)hits[1]++;
      if(solid)hits[2]++;
      const ray=new T.Raycaster(p.clone().addScaledVector(normal,-10),normal);
      assert.equal(ray.intersectObject(patch).length>0,solid,`section mismatch at ${p.toArray()}`);
    }
  }
  assert.ok(hits.every(count=>count>10),"sample both chambers and the surrounding wall");
});
