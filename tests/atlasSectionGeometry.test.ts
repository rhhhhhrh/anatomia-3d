import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {buildSectionGeometry,splitSectionGeometry,splitShellGeometry} from "../app/atlas/sectionGeometry";
import {alignedCut} from "../app/atlas/dissection";
import {sectionPlane} from "../app/atlas/sectionPose";

const xy=()=>new T.Plane(new T.Vector3(0,0,1),0);
const box=(w=2,h=w,z=w)=>new T.BoxGeometry(w,h,z);
function close(value:number,target:number,epsilon=1e-5){
  assert.ok(Math.abs(value-target)<=epsilon,`${value} vs ${target} within ${epsilon}`);
}
function inspect(geometry:T.BufferGeometry,plane?:T.Plane,epsilon=1e-5){
  const p=geometry.getAttribute("position"),normal=geometry.getAttribute("normal"),index=geometry.index;
  if(plane){
    assert.ok(normal&&index&&index.count>=3);
    const expected=plane.normal.clone().normalize().negate();
    for(let i=0;i<p.count;i++){
      close(plane.distanceToPoint(new T.Vector3().fromBufferAttribute(p,i)),0,epsilon);
      close(expected.distanceTo(new T.Vector3().fromBufferAttribute(normal,i)),0);
    }
  }
  let area=0,volume=0;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),cross=new T.Vector3();
  for(let i=0;i<(index?.count??p.count);i+=3){
    a.fromBufferAttribute(p,index?index.getX(i):i);
    b.fromBufferAttribute(p,index?index.getX(i+1):i+1);
    c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
    volume+=a.dot(cross.crossVectors(b,c))/6;
    cross.crossVectors(b.sub(a),c.sub(a));
    area+=cross.length()/2;
    if(plane)assert.ok(cross.dot(plane.normal)<0,"every stored triangle faces the removed half");
  }
  return {area,volume};
}
function covered(cap:T.BufferGeometry,x:number,y=0){
  const ray=new T.Raycaster(new T.Vector3(x,y,5),new T.Vector3(0,0,-1));
  return ray.intersectObject(new T.Mesh(cap,new T.MeshBasicMaterial({side:T.DoubleSide}))).length>0;
}

test("section respects non-unit planes, exact edge and vertex cuts, and does not change its inputs",()=>{
  const source=box();
  const positions=source.attributes.position.array.slice(),indices=source.index!.array.slice();
  const cuts:[T.Plane,number][]=[
    [new T.Plane(new T.Vector3(3,0,0),-.75),4],
    [new T.Plane(new T.Vector3(-1,-1,0),0),4*Math.SQRT2],
    [new T.Plane(new T.Vector3(1,1,1),-1),2*Math.sqrt(3)],
  ];
  for(const [plane,area] of cuts){
    const copy=plane.clone();
    const cap=buildSectionGeometry(source,plane);
    assert.ok(cap);
    close(inspect(cap,plane).area,area);
    assert.ok(plane.equals(copy));
  }
  assert.deepEqual(source.attributes.position.array,positions);
  assert.deepEqual(source.index!.array,indices);
});

test("nested closed shells keep a hole, an island and a separated solid",()=>{
  const source=mergeGeometries([box(10,10,4),box(6,6,3),box(),box().translate(12,0,0)]);
  const cap=buildSectionGeometry(source,xy());
  assert.ok(cap);
  close(inspect(cap,xy()).area,100-36+4+4);
  assert.deepEqual([0,2,4,8,12].map(x=>covered(cap,x,.22)),[true,false,true,false,true]);
});

test("the true annular cross section at the torus seam has no centre disk",()=>{
  const torus=new T.TorusGeometry(3,1,24,64);
  const cap=buildSectionGeometry(torus,xy());
  assert.ok(cap);
  close(inspect(cap,xy()).area,.5*64*(4**2-2**2)*Math.sin(Math.PI*2/64),.0001);
  assert.equal(covered(cap,0),false);
  assert.equal(covered(cap,3),true);
});

test("explicit voids subtract only enclosed volumes and never extend the cap beyond its source",()=>{
  const outer=box(6,6,4),voids=[box(),box(1).translate(2,0,0),box().translate(0,0,8)];
  const cut=splitSectionGeometry(outer,xy(),voids);
  assert.ok(cut);
  close(inspect(cut.cap,xy()).area,31);
  assert.deepEqual([0,1.25,2,2.8].map(x=>covered(cut.cap,x,.1)),[false,true,false,true]);
  assert.equal(buildSectionGeometry(outer,xy(),[box().translate(3,0,0)]),undefined);
  assert.equal(buildSectionGeometry(outer,xy(),[box(),box().translate(1.1,0,0)]),undefined);
  assert.equal(splitSectionGeometry(outer,xy(),[box().translate(2,0,0)]),undefined);
});

test("open surfaces, crossed boundaries, tangent planes and invalid inputs stay uncapped",()=>{
  const open=new T.CylinderGeometry(1,1,2,24,1,true);
  assert.equal(buildSectionGeometry(open,new T.Plane(new T.Vector3(0,1,0))),undefined);
  const source=box();
  assert.ok(buildSectionGeometry(source,xy()));
  source.setDrawRange(0,30);
  assert.equal(buildSectionGeometry(source,xy()),undefined);
  source.setDrawRange(0,Infinity);
  assert.ok(buildSectionGeometry(source,xy()));
  source.translate(0,0,4);
  assert.equal(buildSectionGeometry(source,xy()),undefined);
  const crossed=mergeGeometries([box(),box().translate(.3,.4,.2)]);
  assert.equal(buildSectionGeometry(crossed,xy()),undefined);
  assert.equal(buildSectionGeometry(box(),new T.Plane(new T.Vector3(0,0,1),-1)),undefined);
  assert.equal(buildSectionGeometry(box(),new T.Plane(new T.Vector3())),undefined);
  assert.equal(buildSectionGeometry(box(),new T.Plane(new T.Vector3(0,1,0),NaN)),undefined);
  assert.equal(buildSectionGeometry(new T.BufferGeometry(),xy()),undefined);
});

test("a zero-volume sheet adds no cap, and a collapsed Float32 outline cannot be rescued",()=>{
  const sheet=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(
    [3,0,-1,4,0,1,4,1,-1],3)).setIndex([0,1,2,0,2,1]);
  const solid=box().deleteAttribute("normal").deleteAttribute("uv");
  const cap=buildSectionGeometry(mergeGeometries([solid,sheet]),xy());
  assert.ok(cap);
  close(inspect(cap,xy()).area,4);
  assert.equal(buildSectionGeometry(sheet,xy()),undefined);
  sheet.setIndex([0,1,2]);
  assert.equal(buildSectionGeometry(mergeGeometries([solid,sheet]),xy()),undefined);
  const tip=new T.OctahedronGeometry(1,0);
  const plane=new T.Plane(new T.Vector3(0,0,1),-.995);
  assert.ok(buildSectionGeometry(tip,plane));
  assert.equal(buildSectionGeometry(tip.translate(2**20,0,0),plane),undefined);
});

test("the two exterior halves retain hard seams, normalized RGB, UVs, interleaved and custom attributes",()=>{
  const source=box(),p=source.attributes.position;
  const colors:number[]=[],extras:number[]=[],sensor:number[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    colors.push(100+80*x,120+90*y,130+100*z);
    extras.push(x,y,z,2*x-y,3*x+4*y+5*z);
    sensor.push(-100,4*x+y,x-z);
  }
  source.setAttribute("color",new T.Uint8BufferAttribute(colors,3,true));
  source.setAttribute("extra",new T.Float32BufferAttribute(extras,5));
  source.setAttribute("sensor",new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Float32Array(sensor),3),2,1));
  const plane=new T.Plane(new T.Vector3(1,0,0),-.25);
  const result=splitSectionGeometry(source,plane);
  assert.ok(result);
  const cap=inspect(result.cap,plane);
  close(cap.area,4);
  const positive=inspect(result.positive),negative=inspect(result.negative);
  close(positive.area+negative.area,24);
  close(positive.volume+cap.volume,3);
  close(negative.volume-cap.volume,5);
  for(const [half,sign] of [[result.positive,1],[result.negative,-1]] as const){
    const {position,normal,color,uv,extra,sensor}=half.attributes;
    assert.ok(uv&&color.normalized&&color.array instanceof Uint8Array);
    assert.equal(color.itemSize,3);
    assert.equal(half.groups.reduce((sum,g)=>sum+g.count,0),half.index!.count);
    assert.equal(half.groups.length,5);
    const seam=new Set<string>();
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      assert.ok((x-.25)*sign>=-1e-6);
      close(color.getX(i)*255,100+80*x,.5+1e-10);
      close(color.getY(i)*255,120+90*y,.5+1e-10);
      close(color.getZ(i)*255,130+100*z,.5+1e-10);
      close(extra.getComponent(i,4),3*x+4*y+5*z);
      close(sensor.getX(i),4*x+y);close(sensor.getY(i),x-z);
      if(x===.25&&y===1&&z===1)seam.add([normal.getX(i),normal.getY(i),normal.getZ(i)].join(","));
    }
    assert.deepEqual(seam,new Set(["0,1,0","0,0,1"]));
  }
  assert.deepEqual(Array.from(source.attributes.color.array),colors);
});

test("oblique cuts of non-indexed geometry conserve surface area and signed volume",()=>{
  const geometry=box(4,3,2).toNonIndexed();
  const plane=new T.Plane(new T.Vector3(.7,1,-.4),-.22).normalize();
  const result=splitSectionGeometry(geometry,plane);
  assert.ok(result);
  const positive=inspect(result.positive),negative=inspect(result.negative);
  inspect(result.cap,plane);
  close(positive.area+negative.area,inspect(geometry).area);
  close(positive.volume+negative.volume,inspect(geometry).volume);
});

test("shell clipping accepts open linings, never caps a lumen and permits empty halves",()=>{
  const pipe=new T.CylinderGeometry(1,1,3,20,2,true);
  const plane=new T.Plane(new T.Vector3(0,1,0),-.37);
  const result=splitShellGeometry(pipe,plane);
  assert.ok(result);
  assert.deepEqual(Object.keys(result).sort(),["negative","positive"]);
  close(inspect(result.positive).area+inspect(result.negative).area,inspect(pipe).area);
  for(const half of [result.positive,result.negative]){
    assert.ok(half.attributes.uv&&half.attributes.normal&&half.index!.count>0);
    const axial=new T.Raycaster(new T.Vector3(0,5,0),new T.Vector3(0,-1,0));
    assert.equal(axial.intersectObject(new T.Mesh(half,new T.MeshBasicMaterial({side:T.DoubleSide}))).length,0);
  }
  for(const side of [-1,1]){
    const outside=splitShellGeometry(pipe,new T.Plane(new T.Vector3(0,side,0),4*side))!;
    const empty=side>0?outside.negative:outside.positive;
    assert.equal(empty.attributes.position.count,0);
    assert.equal(empty.index!.count,0);
    close(inspect(side>0?outside.positive:outside.negative).area,inspect(pipe).area);
  }
  const coplanar=splitShellGeometry(new T.PlaneGeometry(2,3),xy())!;
  close(inspect(coplanar.positive).area,6);
  assert.equal(coplanar.negative.index!.count,0);
});

test("registered atlas hand and lung meshes produce correctly oriented local caps",async()=>{
  const loader=new GLTFLoader();
  for(const [file,id] of [["hands","lunate-l"],["thorax","lung-l-upper"]]){
    const data=readFileSync(new URL("../public/assets/atlas/study/models/"+file+".glb",import.meta.url));
    const gltf=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
    const mesh=gltf.scene.getObjectByProperty("name",id) as T.Mesh;
    const geometry=mesh.geometry;
    const center=new T.Box3().setFromBufferAttribute(geometry.getAttribute("position") as T.BufferAttribute).getCenter(new T.Vector3());
    const plane=xy().setFromNormalAndCoplanarPoint(new T.Vector3(0,0,1),center);
    const cut=splitSectionGeometry(geometry,plane);
    assert.ok(cut,id);
    assert.ok(inspect(cut.cap,plane,.00015).area>0);
    for(const half of [cut.positive,cut.negative]){
      assert.equal(half.attributes.color.itemSize,geometry.attributes.color.itemSize);
      assert.equal(half.attributes.color.normalized,geometry.attributes.color.normalized);
    }
  }
});

// Match the actual Float32 coordinates. A missing island or a dropped ear
// leaves unmatched directed edges even if its area is below a visual epsilon.
function checkSeam(half:T.BufferGeometry,cap:T.BufferGeometry,axis:number,level:number,side:number){
  const edges=new Map<string,number>();
  for(const [g,sign] of [[half,side],[cap,1]] as const){
    const p=g.attributes.position,t=g.index!.array;
    const key=(i:number)=>[p.getX(i),p.getY(i),p.getZ(i)].join(",");
    for(let i=0;i<t.length;i+=3)for(let j=0;j<3;j++){
      const a=t[i+j],b=t[i+(j+1)%3];
      if(p.getComponent(a,axis)!==level||p.getComponent(b,axis)!==level)continue;
      const x=key(a),y=key(b);
      if(x===y)continue;
      const k=x<y?x+"|"+y:y+"|"+x;
      const count=(edges.get(k)??0)+(x<y?sign:-sign);
      if(count)edges.set(k,count);else edges.delete(k);
    }
    if(g===half)assert.ok(edges.size>0);
  }
  assert.equal(edges.size,0,"cap and exterior cancel on every boundary edge");
}

test("real muscle and talus sections meet both shells exactly at the requested slider step",async()=>{
  const loader=new GLTFLoader();
  for(const [file,targets] of [
    ["muscle",[["minor-l","x",2.5],["minor-l","x",3.5],["minor-l","x",5],
      ["minor-l","y",4],["minor-l","y",55],["minor-l","z",83.5],["minor-l","z",95.5],
      ["psoas-l","z",73.5]]],
    ["feet",[["talus-l","y",31.5]]],
  ] as const){
    const data=readFileSync(new URL("../public/assets/atlas/study/models/"+file+".glb",import.meta.url));
    const {scene}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
    for(const [id,axis,at] of targets)for(const delta of [-.5,0,.5]){
      const g=(scene.getObjectByName(id) as T.Mesh).geometry;
      const plane=sectionPlane(g,alignedCut(axis,at+delta));
      const cut=splitSectionGeometry(g,plane);
      if(id==="minor-l"&&delta===0&&(at===5||at===95.5)){
        assert.equal(cut,undefined,"strictly crossing original contours must not be filled");
        continue;
      }
      assert.ok(cut,id+" "+axis+" "+(at+delta));
      const area=inspect(cut.cap,plane,.00015).area;
      assert.ok(area>0);
      if(id==="talus-l"&&!delta)close(area,1226.14085,.001);
      const level=Math.fround(-plane.constant);
      checkSeam(cut.positive,cut.cap,"xyz".indexOf(axis),level,1);
      checkSeam(cut.negative,cut.cap,"xyz".indexOf(axis),level,-1);
    }
  }
});
