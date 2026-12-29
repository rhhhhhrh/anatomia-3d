import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {markVessels,type SectionGrid} from "../app/atlas/sectionVessels";

const plane=new T.Plane(new T.Vector3(0,0,1),0);
const grid:SectionGrid={
  origin:new T.Vector3(-5,-5,0),u:new T.Vector3(.1,0,0),v:new T.Vector3(0,.1,0),
  width:101,height:101,step:.1
};
const index=(x:number,y:number)=>4*(y*grid.width+x);
function render(id="coronary-l",z=0,normal=plane,layout=grid,size=2){
  const meshes=new Map<string,T.BufferGeometry>([
    ["heart",new T.BoxGeometry(10,10,10)],
    [id,new T.BoxGeometry(size,size,1).translate(2,-1,z)]
  ]);
  const pixels=new Uint8ClampedArray(layout.width*layout.height*4).fill(160);
  markVessels(meshes,normal)(layout,pixels);
  return pixels;
}
test("the tissue interface is confined to the projected vessel section, with a distinct rim and no hole",()=>{
  const pixels=render();
  const centre=index(70,40),rim=index(61,40),boundary=index(60,40);
  assert.ok(pixels[centre+1]<pixels[rim+1]&&pixels[rim+1]<pixels[boundary+1]&&pixels[boundary+1]<160);
  assert.ok(pixels[centre+3]>0&&pixels[centre+3]<pixels[rim+3]);
  for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
    if(x>=60&&x<=80&&y>=30&&y<=50)continue;
    const k=index(x,y);
    assert.ok(pixels[k]===160&&pixels[k+1]===160&&pixels[k+2]===160&&pixels[k+3]===160);
  }
  assert.ok(render("marginal-vein")[centre]<pixels[centre]);
  assert.deepEqual(render("coronary-r"),pixels);
  assert.deepEqual(render("coronary-sinus"),render("marginal-vein"));
});
test("vessel coordinates follow the section basis and are independent of which cut side is visible",()=>{
  const positive=render();
  assert.deepEqual(render("coronary-l",0,plane.clone().negate()),positive);
  const turned=render("coronary-l",0,plane,{...grid,origin:new T.Vector3(5,-5,0),u:grid.v,v:grid.u.clone().negate()});
  assert.equal(turned[index(40,30)],positive[index(70,40)]);
  assert.equal(turned[index(70,40)],160);
  assert.deepEqual(grid.origin.toArray(),[-5,-5,0]);
});
test("missing or out-of-plane vessels cannot add marks and fractional coverage is retained",()=>{
  for(const pixels of [render("not-a-vessel"),render("coronary-l",1)]){
    assert.ok(pixels.every(c=>c===160));
  }
  const pixels=render("coronary-l",0,plane,grid,.075);
  assert.ok(pixels[index(70,40)+1]<160);
  assert.equal(pixels[index(71,40)+1],160);
});

test("batch projection isolates a defective branch and preserves arterial and venous footprints",()=>{
 const artery=new T.BoxGeometry(2,2,1).translate(2,-1,0);
 const vein=new T.BoxGeometry(2,2,1).translate(-2,1,0);
 const meshes=new Map<string,T.BufferGeometry>([
   ["heart",new T.BoxGeometry(10,10,10)],["coronary-l",artery],["marginal-vein",vein]
 ]);
 const draw=()=>{
   const bytes=new Uint8ClampedArray(grid.width*grid.height*4).fill(160);
   markVessels(meshes,plane)(grid,bytes);return bytes;
 };
 const healthy=draw(),k=index(70,40),q=index(30,60);
 assert.deepEqual(healthy.slice(k,k+4),render().slice(k,k+4));
 assert.deepEqual(healthy.slice(q,q+4),render("marginal-vein").slice(k,k+4));
 meshes.set("coronary-r",new T.PlaneGeometry(1,1));
 assert.deepEqual(draw(),healthy);
});
