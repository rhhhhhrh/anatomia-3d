import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {cutCells,type CutCells} from "../app/atlas/sectionCells";
import {sectionProjection} from "../app/atlas/sectionTissue";

// 54 one-unit cells across and five padded cells on either side.
function section(shells:T.BufferGeometry[],indexed=true){
 const cap=new T.PlaneGeometry(54,54,9,9);
 const chart=sectionProjection(cap,64)!;
 const uv=chart.uv.map(x=>x/64);
 cap.setAttribute("uv",new T.BufferAttribute(uv,2));
 const tissue={width:64,height:64,label:"test",uv,pixels:new Uint8Array(64*64*4)};
 const plane=new T.Plane(new T.Vector3(0,0,1),0);
 const mesh=indexed?cap:cap.toNonIndexed();
 const cells=cutCells(mesh,tissue,plane,shells,64*64);
 if(mesh!==cap)mesh.dispose();
 cap.dispose();
 assert.ok(cells);
 assert.equal(cells.pitch,1);
 return cells;
}
function rim(cells:CutCells){
 let area=0;
 cells.margin((i,p,n)=>{
  assert.equal(cells.solid[i],0);
  for(let j=6;j<n;j+=3){
   area+=.5*Math.abs((p[j-3]-p[0])*(p[j+1]-p[1])-(p[j-2]-p[1])*(p[j]-p[0]));
  }
 });
 return area;
}

test("only fully covered cells with positive clearance displace; retained margins stay exact",()=>{
 const far=new T.PlaneGeometry(58,58,58,58).translate(0,0,.026);
 const across=new T.PlaneGeometry(8,6,8,6).translate(.27,-.37,0);
 const left=section([across,far]),right=section([far,across],false);
 assert.deepEqual(left.solid,right.solid);
 assert.deepEqual(left.clearance,right.clearance);
 // Endpoints lie inside both marginal cells on each axis.
 assert.equal(left.solid.reduce((a,b)=>a+b,0),54*54-9*7);
 assert.equal(left.clearance[32*left.stride+32],0);
 assert.equal(left.clearance[12*left.stride+15],Math.fround(.026));
 assert.ok(Math.abs(rim(left)-63)<1e-8);
 assert.equal(rim(left),rim(right));
 far.dispose();across.dispose();
});

test("an occluding triangle on either side of the depth threshold remains order independent",()=>{
 const plate=new T.PlaneGeometry(8,6,8,6).translate(.27,-.37,.00061);
 const hidden=plate.clone().translate(0,0,-.00002);
 const safe=section([plate]);
 const first=section([hidden,plate]),last=section([plate,hidden]);
 assert.equal(safe.solid.reduce((a,b)=>a+b,0),54*54);
 assert.equal(safe.clearance[32*safe.stride+32],Math.fround(.00061));
 assert.deepEqual(first.solid,last.solid);
 assert.deepEqual(first.clearance,last.clearance);
 assert.equal(first.solid.reduce((a,b)=>a+b,0),54*54-63);
 plate.dispose();hidden.dispose();
});
