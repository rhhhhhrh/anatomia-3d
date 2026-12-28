import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import test from "node:test";
import {Matrix4,Vector3} from "three";
import {articulateHand,fingerNames,handPoses,type HandSide} from "../app/atlas/articulation";
import type {IndexData} from "../app/atlas/catalog";

// Check actual bind-space vertices and label points. The old and new atlas
// bundles share the same BP3D hands; a publication can retain both versions.
const root=["../public/assets/atlas/study/","../public/assets/atlas/"].map(path=>new URL(path,import.meta.url))
  .find(url=>existsSync(new URL("models/hands.glb",url))&&existsSync(new URL("index.json",url)))!;
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const bones=parts.filter(p=>p.file==="hands");
const bin=readFileSync(new URL("models/hands.glb",root));
const length=bin.readUInt32LE(12),gltf=JSON.parse(bin.toString("utf8",20,20+length));
const vertices=new Map<string,Vector3[]>();
for(const node of gltf.nodes){
  const primitive=gltf.meshes[node.mesh].primitives[0];
  const accessor=gltf.accessors[primitive.attributes.POSITION],view=gltf.bufferViews[accessor.bufferView];
  assert.equal(accessor.type,"VEC3");
  assert.equal(accessor.componentType,5126);
  const offset=28+length+(view.byteOffset??0)+(accessor.byteOffset??0);
  vertices.set(node.extras.partId,Array.from({length:accessor.count},(_,i)=>{
    const base=offset+i*(view.byteStride??12);
    return new Vector3(bin.readFloatLE(base),bin.readFloatLE(base+4),bin.readFloatLE(base+8));
  }));
}
const sides:HandSide[]=["left","right"];
const identity=new Matrix4();
function chain(side:HandSide,finger:number){
  const s=side[0],id=s+finger;
  return [
    ...(finger===1?["trapezium-"+s]:[]),"metacarpal-"+id,"finger-"+id+"-proximal",
    ...(finger===1?[]:["finger-"+id+"-middle"]),"finger-"+id+"-distal",
  ];
}
function posed(map:Map<string,Matrix4>,id:string){
  return vertices.get(id)!.map(v=>v.clone().applyMatrix4(map.get(id)!));
}
function closest(a:Vector3[],b:Vector3[]){
  let best=Infinity;
  for(const x of a)for(const y of b)best=Math.min(best,x.distanceToSquared(y));
  return Math.sqrt(best);
}

test("manual rest reproduces all 27 bones per side exactly and returns independent transforms",()=>{
  assert.equal(fingerNames.length,5);
  for(const side of sides){
    const map=articulateHand(side,handPoses.open);
    assert.equal(map.size,27);
    assert.deepEqual([...map.keys()].sort(),bones.filter(p=>p.tags.includes(side)).map(p=>p.id).sort());
    assert.equal(new Set(map.values()).size,27);
    for(const [id,m] of map)assert.ok(m.equals(identity)&&vertices.has(id),id);
    for(const m of articulateHand(side,[-1,NaN,Infinity,-Infinity]).values())assert.ok(m.equals(identity));
    assert.deepEqual(articulateHand(side,[4,2,9,1,15]),articulateHand(side,handPoses.fist));
  }
});

test("single sliders move their own chains, including the first metacarpal for opposition",()=>{
  for(const side of sides)for(let i=1;i<=5;i++){
    const values=Object.freeze(fingerNames.map((_,j)=>j===i-1 ? .44 : 0));
    const transforms=articulateHand(side,values);
    const moving=[...transforms].filter(([,m])=>!m.equals(identity)).map(([id])=>id);
    assert.deepEqual(moving.sort(),chain(side,i).slice(1).sort());
  }
});

test("rotation is rigid and mirrored, with no drift after successive slider changes",()=>{
  const mirror=new Matrix4().makeScale(-1,1,1);
  for(let step=0;step<=20;step++){
    const values=fingerNames.map((_,i)=>((step+3*i)%21)/20);
    const left=articulateHand("left",values),right=articulateHand("right",values);
    for(const [id,m] of left){
      assert.ok(m.elements.every(Number.isFinite),id);
      assert.ok(Math.abs(m.determinant()-1)<1e-10,id);
      const x=new Vector3(),y=new Vector3(),z=new Vector3();
      m.extractBasis(x,y,z);
      for(const v of [x,y,z])assert.ok(Math.abs(v.length()-1)<1e-10,id);
      assert.ok(Math.abs(x.dot(y))+Math.abs(y.dot(z))+Math.abs(x.dot(z))<1e-10,id);
      const other=right.get(id.replace("-l","-r"))!;
      const reflected=mirror.clone().multiply(m).multiply(mirror);
      assert.ok(other.elements.every((n,j)=>Math.abs(n-reflected.elements[j])<1e-9),id);
    }
  }
  for(const m of articulateHand("right",handPoses.open).values())assert.ok(m.equals(identity));
});

test("neighbouring joint surfaces remain close throughout closure and annotations stay on their bone",()=>{
  for(const side of sides)for(let step=0;step<=10;step++){
    const map=articulateHand(side,Array(5).fill(step/10));
    for(let finger=1;finger<=5;finger++){
      const ids=chain(side,finger),chainPoints=ids.map(id=>posed(map,id));
      for(let j=1;j<ids.length;j++){
        const gap=closest(chainPoints[j-1],chainPoints[j]);
        assert.ok(gap<1.8,ids[j]+" disconnected at "+step/10);
        const part=bones.find(p=>p.id===ids[j])!;
        const landmark=new Vector3(...part.point).applyMatrix4(map.get(part.id)!);
        assert.ok(closest([landmark],chainPoints[j])<.009,part.id);
      }
    }
  }
});

test("pinch brings thumb and index tips close and fist folds all four fingers toward the wrist in order",()=>{
  for(const side of sides){
    const sample=(values:readonly number[])=>{
      const map=articulateHand(side,values);
      return [1,2,3,4,5].map(i=>posed(map,"finger-"+side[0]+i+"-distal"));
    };
    const open=sample(handPoses.open),pinch=sample(handPoses.pinch),closed=sample(handPoses.fist);
    assert.ok(closest(open[0],open[1])>40);
    const gap=closest(pinch[0],pinch[1]);
    assert.ok(gap>1.5&&gap<5,side+" pinch gap "+gap);
    const mean=(points:Vector3[])=>points.reduce((sum,p)=>sum.add(p),new Vector3()).divideScalar(points.length);
    const tips=closed.map(mean);
    for(let i=1;i<=4;i++){
      assert.ok(tips[i].y>mean(open[i]).y+60);
      if(i>1)assert.ok(Math.abs(tips[i].x)<Math.abs(tips[i-1].x)-7);
    }
  }
});

test("independent thumb and finger settings keep their distal bones separated through the transition",()=>{
  for(const side of sides){
    const tips=Array.from({length:21},(_,i)=>{
      const map=articulateHand(side,Array(5).fill(i/20));
      return [1,2,3].map(digit=>posed(map,"finger-"+side[0]+digit+"-distal"));
    });
    // Each finger is independent, so separately sampling their two paths
    // covers 21 by 21 combinations without rebuilding the whole rig per pair.
    for(const [thumb] of tips)for(const [,index,middle] of tips){
      assert.ok(closest(thumb,index)>1.5,side+" thumb/index");
      assert.ok(closest(thumb,middle)>1.5,side+" thumb/middle");
    }
  }
});
