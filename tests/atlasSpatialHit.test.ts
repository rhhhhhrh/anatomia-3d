import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {surfaceHit,marginOccupancy} from "../app/atlas/spatialHit";
import {marginPin} from "../app/atlas/sectionPose";
import {volumeExposure} from "../app/atlas/volumeLighting";

test("local cell queries agree with triangle picking across holes, clip planes and transforms",()=>{
 const camera=new T.PerspectiveCamera(44,1.5,.1,34);
 camera.position.set(.3,-.7,7);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const g=new T.TorusGeometry(1.4,.6,47,90);
 const objects=[new T.Mesh(g,new T.MeshBasicMaterial()),new T.Mesh(g.toNonIndexed(),new T.MeshBasicMaterial())];
 objects[0].position.set(-.92,.05,-.48);objects[0].scale.set(.8,1,1.3);
 objects[0].rotation.set(.32,-.15,.5);
 objects[1].position.set(.54,.45,.55);objects[1].rotation.set(-.17,.5,-.14);
 objects[1].material.opacity=.32;
 for(const m of objects)m.updateMatrixWorld();
 const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,-1),.16);
 for(const side of [T.DoubleSide,T.BackSide,T.FrontSide]){
   for(const m of objects)m.material.side=side;
   for(let i=0;i<48;i++){
     const clip=i%2?plane:undefined;
     ray.setFromCamera(new T.Vector2(.58*Math.sin(73*i),.78*Math.cos(47*i)),camera);
     const hits=ray.intersectObjects(objects,false).filter(h=>!clip||clip.distanceToPoint(h.point)>=0);
     const expected=hits.find(h=>h.object===objects[0])??hits[0],picked=surfaceHit(ray,objects,clip);
     assert.equal(picked?.object,expected?.object);
     if(picked)assert.ok(expected.point.distanceTo(picked.point)<1e-7);
   }
 }
 ray.layers.set(2);assert.equal(surfaceHit(ray,objects),undefined);
});

test("hit index invalidates after a vertex update and respects partial draws",()=>{
 const g=new T.PlaneGeometry(2,2,9,10),mesh=new T.Mesh(g,new T.MeshBasicMaterial());
 const ray=new T.Raycaster(new T.Vector3(.1,.1,2),new T.Vector3(0,0,-1));
 assert.equal(surfaceHit(ray,[mesh])?.distance,2);
 const pos=g.getAttribute("position");
 for(let i=0;i<pos.count;i++)pos.setX(i,pos.getX(i)+4);
 pos.needsUpdate=true;ray.ray.origin.x+=4;
 assert.equal(surfaceHit(ray,[mesh])?.distance,2);
 g.setDrawRange(0,3);
 assert.equal(surfaceHit(ray,[mesh]),undefined);
});

test("the margin shortcut clears the silhouette at the side and the top of a phone",()=>{
 const w=390,h=426,top=60,bottom=77;
 const camera=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,.1,400);
 camera.position.z=100;camera.updateMatrixWorld();
 const mesh=new T.Mesh(new T.BoxGeometry(62,60,48));
 for(const side of [true,false]){
   const [x,y]=side?[24,h*.5]:[w*.5,60];
   mesh.position.set(x-w*.5,h*.5-y,0);mesh.updateMatrixWorld();
   const covered=marginOccupancy(camera,[mesh],w,h);
   assert.equal(covered(x,y),true);assert.equal(covered(340,210),false);
   const result=marginPin([x,y],side,w,h,[],{top,bottom,covered});
   assert.ok(result&&result[1]>=top&&result[1]<=h-bottom&&!covered(result[0],result[1]));
 }
 assert.equal(marginPin([24,h*.5],true,w,h,[],{top,bottom,covered:()=>true}),undefined);
});

test("an empty space between two triangles in the same mesh block remains available",()=>{
 const camera=new T.OrthographicCamera(-200,200,220,-220,.1,400);
 camera.position.z=150;camera.updateMatrixWorld();
 const mesh=new T.Mesh(new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute([
   -198,112,5,-162,121,2,-196,148,7,-198,-112,5,-162,-121,2,-196,-148,7
 ],3)));
 const over=marginOccupancy(camera,[mesh],400,440);
 assert.equal(over(24,220),false);
 assert.equal(over(24,100),true);
 assert.deepEqual(marginPin([24,220],true,400,440,[],{top:66,bottom:90,covered:over}),[24,220]);
});

test("light access changes with the walls around a pore at the same position and depth",()=>{
 const cols=20,rows=20,stride=21,span=441,steps=10;
 const field=new Float32Array(span*(steps+1)).fill(-1);
 field.fill(1,span*7);
 const sample=volumeExposure({field,steps,depth:9.5,dz:1},{cols,rows,stride,span,pitch:1});
 const free=sample(10,10,6.5,0,0,-1);
 assert.equal(free,1);
 for(let z=1;z<7;z++)for(let y=0;y<=rows;y++)for(let x=11;x<=cols;x++)field[span*z+stride*y+x]=1;
 const beside=sample(10,10,6.5,0,0,-1);
 assert.ok(beside<free&&beside>.4);
 const toward=sample(10,10,6.5,.8,0,-.6),away=sample(10,10,6.5,-.8,0,-.6);
 assert.ok(toward+.25<away);
 for(let z=1;z<7;z++)for(let y=0;y<=rows;y++)for(let x=0;x<10;x++)field[span*z+stride*y+x]=1;
 const narrow=sample(10,10,6.5,0,0,-1);
 assert.ok(narrow>0&&narrow<beside);
});
