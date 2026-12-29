import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {refineSurface} from "../app/atlas/refineSurface";

function assertOriginals(source:T.BufferGeometry,out:T.BufferGeometry){
  for(const [name,input] of Object.entries(source.attributes)){
    const attr=out.getAttribute(name);
    assert.equal(attr.normalized,input.normalized);
    assert.equal(attr.itemSize,input.itemSize);
    assert.equal(attr.count,out.attributes.position.count);
    assert.notEqual(attr.array,input.array);
    assert.deepEqual(attr.array.subarray(0,input.array.length),input.array);
  }
}

// Weld only identical positions for this test. A rendering seam is fine,
// an edge without exactly one opposing use is a geometrical crack.
function closedVolume(g:T.BufferGeometry){
  const p=g.attributes.position,t=g.index!.array;
  const vertices=new Map<string,number>(),ids:number[]=[],edges=new Map<number,number>();
  for(let i=0;i<p.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].join(",");
    if(!vertices.has(key))vertices.set(key,i);
    ids.push(vertices.get(key)!);
  }
  const origin=new T.Box3().setFromBufferAttribute(p as T.BufferAttribute).getCenter(new T.Vector3());
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let volume=0;
  for(let i=0;i<t.length;i+=3){
    for(let k=0;k<3;k++){
      const u=ids[t[i+k]],v=ids[t[i+(k+1)%3]];
      const key=Math.min(u,v)*p.count+Math.max(u,v);
      const direction=u<v?1:-1,prior=edges.get(key);
      if(prior!==undefined&&prior!==-direction)assert.fail("reversed or non-manifold edge");
      edges.set(key,prior===undefined?direction:0);
    }
    a.fromBufferAttribute(p,t[i]).sub(origin);
    b.fromBufferAttribute(p,t[i+1]).sub(origin);
    c.fromBufferAttribute(p,t[i+2]).sub(origin);
    volume+=a.dot(b.cross(c))/6;
  }
  for(const use of edges.values())if(use!==0)assert.fail("unpaired boundary");
  return volume;
}

test("curved edge midpoints approach a smooth tube while the sharp end ring stays put",()=>{
  const source=new T.CylinderGeometry(1,1,4,8,2);
  const refined=refineSurface(source);
  assert.ok(refined);
  assertOriginals(source,refined);
  const p=refined.attributes.position,target=new T.Vector3(Math.sin(Math.PI/8),0,Math.cos(Math.PI/8));
  let closest=Infinity;
  for(let i=0;i<p.count;i++){
    const point=new T.Vector3().fromBufferAttribute(p,i);
    closest=Math.min(closest,point.distanceTo(target));
    if(Math.abs(point.y)===2){
      for(let j=0;j<8;j++){
        const t=(j+.5)*Math.PI/4;
        assert.ok(point.x*Math.sin(t)+point.z*Math.cos(t)<=Math.cos(Math.PI/8)+1e-6);
      }
    }
  }
  assert.ok(closest<.023,"a flat midpoint alone misses the arc by more than .076");
});

test("normal and UV charts remain separate and extra colour and scalar channels interpolate",()=>{
  const source=new T.BoxGeometry(2,2,2),p=source.attributes.position;
  const colors:number[]=[],data:number[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    colors.push(120+x*80,100+y*60,130+z*60,255);
    data.push(1.4+x*.5,2*y-z);
  }
  source.setAttribute("color",new T.Uint8BufferAttribute(colors,4,true));
  source.setAttribute("pigment",new T.Float32BufferAttribute(data,2));
  const refined=refineSurface(source);
  assert.ok(refined);
  assertOriginals(source,refined);
  assert.equal(refined.groups.length,6);
  assert.equal(refined.groups.reduce((sum,g)=>sum+g.count,0),refined.index!.count);
  const {position:q,color,pigment,normal}=refined.attributes;
  const seams=new Set<string>();
  for(let i=0;i<q.count;i++){
    const x=q.getX(i),y=q.getY(i),z=q.getZ(i);
    assert.equal(Math.max(Math.abs(x),Math.abs(y),Math.abs(z)),1);
    assert.ok(Math.abs(pigment.getX(i)-(1.4+x*.5))<1e-6);
    assert.ok(Math.abs(color.getX(i)*255-(120+80*x))<1e-5);
    if(x===1&&y===1&&z===0)seams.add([normal.getX(i),normal.getY(i),normal.getZ(i)].join());
  }
  assert.deepEqual(seams,new Set(["1,0,0","0,1,0"]));
  assert.ok(Math.abs(closedVolume(refined)-8)<1e-5);
});

test("close parallel sheets are protected and open edges never bulge",()=>{
  function sheet(z:number){
    const g=new T.PlaneGeometry(2,2);
    if(z>0)g.rotateY(Math.PI);
    g.translate(0,0,z);
    const {position:p,normal:n}=g.attributes;
    for(let i=0;i<p.count;i++){
      const normal=new T.Vector3(.32*p.getX(i),.32*p.getY(i),z>0?-1:1).normalize();
      n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    return g;
  }
  const open=refineSurface(sheet(-.01).toNonIndexed());
  assert.ok(open);
  const p=open.attributes.position;
  let rise=0;
  for(let i=0;i<p.count;i++){
    if(Math.abs(p.getX(i))===1||Math.abs(p.getY(i))===1)assert.ok(Math.abs(p.getZ(i)+.01)<1e-6);
    rise=Math.max(rise,p.getZ(i));
  }
  assert.ok(rise>.01);
  const pair=refineSurface(mergeGeometries([sheet(-.01),sheet(.01)]));
  assert.ok(pair);
  const q=pair.attributes.position;
  for(let i=0;i<q.count;i++)assert.ok(Math.abs(Math.abs(q.getZ(i))-.01)<1e-6);
});

test("oversized, malformed and partially drawn geometry stays with its original renderer",()=>{
  assert.equal(refineSurface(new T.PlaneGeometry(1,1,151,151)),undefined);
  const bad=new T.BoxGeometry();
  bad.deleteAttribute("normal");
  assert.equal(refineSurface(bad),undefined);
  const partial=new T.PlaneGeometry();
  partial.setDrawRange(0,3);
  assert.equal(refineSurface(partial),undefined);
  const degenerate=new T.PlaneGeometry();
  degenerate.attributes.position.setXYZ(0,.5,.5,0);
  assert.equal(refineSurface(degenerate),undefined);
});

test("registered coronary branches, arch and hand bones retain their samples and closed shells",async()=>{
  const loader=new GLTFLoader();
  for(const [file,ids] of [
    ["heart",["coronary-l","coronary-r","coronary-sinus","marginal-vein","aortic-arch"]],
    ["hands",["lunate-l","finger-l2-proximal","metacarpal-r3"]],
  ] as const){
    const data=readFileSync(new URL("../public/assets/atlas/study/models/"+file+".glb",import.meta.url));
    const gltf=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
    for(const id of ids){
      const g=(gltf.scene.getObjectByName(id) as T.Mesh).geometry;
      const original=g.attributes.position.array.slice(),indices=g.index!.array.slice();
      const refined=refineSurface(g);
      assert.ok(refined,id);
      assertOriginals(g,refined);
      assert.deepEqual(g.attributes.position.array,original);
      assert.deepEqual(g.index!.array,indices);
      assert.ok(refined.index!.count>=4*g.index!.count);
      const change=Math.abs(closedVolume(refined)/closedVolume(g)-1);
      assert.ok(change<.065,id+" excessive displacement: "+change);
      const n=refined.attributes.normal,v=new T.Vector3();
      for(let i=g.attributes.normal.count;i<n.count;i++){
        if(Math.abs(v.fromBufferAttribute(n,i).length()-1)>1e-5)assert.fail(id+" invalid interpolated normal");
      }
    }
  }
});
