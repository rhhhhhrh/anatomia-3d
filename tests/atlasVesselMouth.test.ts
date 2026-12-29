import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {splitShellGeometry} from "../app/atlas/sectionGeometry";
import {vesselMouths} from "../app/atlas/vesselMouth";

const plane=new T.Plane(new T.Vector3(0,1,0),0);
const body=new T.BoxGeometry(4,12,12);
const tube=(z:number,x=3.7)=>new T.CylinderGeometry(1,1,11,17,24).translate(x,0,z);
const cut=(g:T.BufferGeometry)=>splitShellGeometry(g,plane)!;

function contour(g:T.BufferGeometry){
  const p=g.attributes.position,ring=new Set<string>();
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getY(i))<.0001)ring.add([p.getX(i),p.getZ(i)].join(","));
  }
  return ring;
}

test("a hollow lip has paired rims, a clear axis and a real inner wall on both faces",()=>{
  const source=tube(0),original=source.attributes.position.array.slice();
  const parts=new Map([["coronary-l",cut(source)],["coronary-sinus",cut(tube(1.78))]]);
  const {layers,targets}=vesselMouths(parts,body,plane);
  assert.deepEqual(targets.map(x=>x.id),[...parts.keys()]);
  assert.deepEqual(source.attributes.position.array,original);
  const limits:number[]=[];
  for(const {id,center} of targets){
    const wall=layers.get(id)!;
    const artery=id==="coronary-l";
    const ring=contour(wall.positive);
    assert.equal(ring.size,17);
    assert.deepEqual(ring,contour(wall.negative));
    const axial=[...ring].map(s=>Number(s.split(",")[1]));
    limits.push(artery?Math.max(...axial):Math.min(...axial));
    for(const [sign,g] of [[1,wall.positive],[-1,wall.negative]] as const){
      const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
      const start=new T.Vector3(...center);
      const down=new T.Raycaster(start,new T.Vector3(0,sign,0));
      assert.equal(down.intersectObject(mesh).length,0,"no disk across lumen");
      start.y=sign;
      const across=new T.Raycaster(start,new T.Vector3(1,0,0));
      const hits=across.intersectObject(mesh);
      assert.equal(hits.length,1);
      assert.ok(Math.abs(hits[0].distance-(artery ? .74 : .81))<.02);
      const {position,normal,color}=g.attributes;
      for(const field of [position,normal,color])assert.ok(field.array.every(Number.isFinite));
      for(let i=0;i<normal.count;i++){
        assert.ok(Math.abs(new T.Vector3().fromBufferAttribute(normal,i).length()-1)<.001);
        assert.ok(sign*position.getY(i)>=-.0001);
      }
      mesh.material.dispose();
    }
  }
  assert.ok(limits[1]>limits[0],"the two nearby outlets must stay apart");
});

test("deeply overlapping, embedded and unpaired contours do not acquire a false tube wall",()=>{
  const a=cut(tube(0)),b=cut(tube(1.2)),interior=cut(tube(0,0));
  const before=a.positive.attributes.position.array.slice();
  for(const parts of [
    new Map([["coronary-l",a],["coronary-sinus",b]]),
    new Map([["coronary-l",interior]]),
    new Map([["coronary-l",{positive:a.positive,negative:b.negative}]]),
  ]){
    const {layers,targets}=vesselMouths(parts,body,plane);
    assert.equal(layers.size,0);assert.equal(targets.length,0);
    assert.deepEqual(a.positive.attributes.position.array,before);
  }
});
