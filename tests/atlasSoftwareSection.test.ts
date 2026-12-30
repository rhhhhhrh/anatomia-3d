import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {createLighting,studio} from "../app/atlas/softwareLight";
import {Rasterizer} from "../app/atlas/softwareRaster";

// One fixture pixel is 0.05 model units. The optical axis runs through
// the middle pixel, away from the outside silhouette.
function fixture(){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-2.025,2.025,2.025,-2.025,.1,15);
 const mat=new T.MeshStandardMaterial({color:0x858585,side:T.DoubleSide});
 const mesh=new T.Mesh(new T.PlaneGeometry(3,3),mat);
 camera.position.z=5;
 camera.updateMatrixWorld();
 scene.add(mesh);
 const raster=new Rasterizer();
 function render({cinema=false,realistic=true,final=true,azimuth=Math.PI/2}={}){
  scene.userData.look={realistic,cinema,azimuth,exposure:1};
  scene.updateMatrixWorld();
  const frame=raster.prepare(scene,camera,81,81);
  frame.surfaces.forEach((s,i)=>{
   raster.project(s);
   raster.triangles(frame,i,s.first,s.end);
  });
  const out=new Uint8ClampedArray(81*81*4);
  createLighting(frame,studio(scene),final)(out,0,81);
  return (x=40,y=40)=>out.slice((81*y+x)*4,(81*y+x+1)*4);
 }
 return {scene,mat,mesh,render};
}

test("cinema increases the warm and cool separation without changing diagram mode or coverage",()=>{
 const {render,mesh}=fixture();
 mesh.rotation.y=.5;
 const left=-Math.PI/2;
 const studioKey=render()(),studioFill=render({azimuth:left})();
 const cinema=render({cinema:true}),key=cinema(),fill=render({cinema:true,azimuth:left})();
 assert.ok(key[0]-key[2]>studioKey[0]-studioKey[2]);
 assert.ok(fill[2]-fill[0]>studioFill[2]-studioFill[0]);
 assert.ok(key[0]>fill[0]);
 assert.equal(key[3],255);
 assert.equal(cinema(0,0)[3],0);
 assert.deepEqual(render({realistic:false,cinema:true})(),render({realistic:false})());
});

test("an amber guide follows local coordinates and stops at occluders and empty pixels",()=>{
 const {render,scene,mesh,mat}=fixture();
 mesh.rotation.z=Math.PI/2;
 mesh.position.y=.5;
 const mask=new T.Mesh(new T.PlaneGeometry(.5,.5),new T.MeshStandardMaterial({color:0x1637bd}));
 mask.position.set(0,.5,.5);
 scene.add(mask);
 const before=render();
 mat.userData.guide=new T.Vector4(1,0,0,0);
 const after=render(),line=after(25,30);
 assert.ok(line[0]>line[1]&&line[1]>line[2]&&line[0]>before(25,30)[0]);
 assert.deepEqual(after(25,40),before(25,40));
 assert.deepEqual(after(40,30),before(40,30));
 assert.equal(after(0,30)[3],0);
});

test("a grazing guide stays narrow and a parallel or disabled guide adds no highlight",()=>{
 const {render,mat}=fixture();
 const base=render();
 const plane=new T.Vector4(.04,0,1,0).normalize();
 mat.userData.guide=plane;
 const grazing=render();
 assert.ok(grazing()[0]>base()[0]);
 for(const x of [20,34,46,60])assert.deepEqual(grazing(x),base(x));
 plane.set(0,0,1,0);
 assert.deepEqual(render()(),base());
 plane.set(0,0,0,0);
 assert.deepEqual(render()(),base());
 plane.set(1,0,0,-.5);
 const moved=render();
 assert.deepEqual(moved(),base());
 assert.ok(moved(50)[0]>base(50)[0]);
});

test("cut colour follows the unflipped UVs on either side and height never replaces coverage",()=>{
 const {render,mesh,mat}=fixture();
 const data=new Uint8Array([
  230,15,10,0,   10,220,15,90,
  15,20,230,255, 220,210,20,128,
 ]);
 mat.userData.cutSurface=new T.DataTexture(data,2,2).image;
 const front=render({cinema:true});
 function checkFace(pixel:ReturnType<typeof render>,left:number,right:number){
  const red=pixel(left,55),blue=pixel(left,25),green=pixel(right,55);
  assert.ok(red[0]>red[1]&&red[0]>red[2]);
  assert.ok(blue[2]>blue[1]&&blue[2]>blue[0]);
  assert.ok(green[1]>green[0]&&green[1]>green[2]);
  assert.equal(red[3],255);
  assert.equal(blue[3],255);
 }
 checkFace(front,25,55);
 mesh.rotation.y=Math.PI;
 checkFace(render({cinema:true}),55,25);
 mat.transparent=true;mat.opacity=.5;
 const faded=render({realistic:false});
 assert.equal(faded(55,55)[3],128);
 assert.equal(faded(55,25)[3],128);
});

test("relief turns with a cut, survives reverse winding and ignores degenerate UVs",()=>{
 const {render,mat,mesh}=fixture();
 const data=new Uint8Array(9*9*4);
 for(let i=0;i<81;i++)data.set([145,145,145,(i%9)*30],i*4);
 mat.userData.cutSurface=new T.DataTexture(data,9,9).image;
 const left=-Math.PI/2;
 // Interactive frames sample the same height gradient as settled frames.
 assert.deepEqual(render({final:false})(),render()());
 assert.deepEqual(render({final:false,azimuth:left})(),render({azimuth:left})());
 const contrast=()=>render({azimuth:left})()[0]-render()()[0];
 const initial=contrast();
 assert.ok(initial>0);
 mesh.rotation.z=Math.PI;
 assert.ok(contrast()<0);
 mesh.geometry.setIndex(Array.from(mesh.geometry.index!.array).reverse());
 assert.ok(contrast()<0);
 mesh.rotation.z=0;
 assert.equal(contrast(),initial);
 // A collapsed UV triangle can still cover the screen. Its constant
 // height must give neither a spurious slope nor a dark or missing pixel.
 const uv=mesh.geometry.getAttribute("uv");
 for(let i=0;i<uv.count;i++)uv.setXY(i,.5,.5);
 assert.equal(contrast(),0);
 const neutral=render()();
 assert.ok(neutral[0]>0&&neutral[3]===255);
});
