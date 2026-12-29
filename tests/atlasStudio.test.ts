import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import * as T from "three";
import {Studio,pairTransmission} from "../app/atlas/studio";
import {defaultLook,normaliseLook,profile,startingLook,tissueTypes} from "../app/atlas/appearance";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {irisPixels,irisSize,opticalRole} from "../app/atlas/iris";
import {surfaceVolume,grainSize} from "../app/atlas/volume";

test("rejoined cavity walls share light without leaking across openings or adjacent organs",t=>{
 const {parts}:IndexData=JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8"));
 const studio=new Studio();
 // No browser animation loop is installed for this material-only test.
 t.mock.method(studio,"cancelSamples",()=>{});
 const make=(id:string)=>{
   const m=new T.MeshStandardMaterial();
   studio.assign(m,parts.find(p=>p.id===id)!,undefined,{lining:true});
   return m;
 };
 const a=make("ureter-l"),b=make("ureter-l"),other=make("bronchi-r");
 const left:T.Vector3=a.userData.optics,right:T.Vector3=b.userData.optics;
 // Exercise both bytes of the material tag, including a high-byte change.
 right.z=1/255;
 const separate=right.clone(),unrelated=other.userData.optics.clone();
 const setJoined=pairTransmission(a,b);
 assert.notDeepEqual(left,separate);
 for(const joined of [false,true,true,false,true,false]){
   setJoined(joined);
   assert.equal(b.userData.optics,right,"the compiled uniform still references the same vector");
   assert.equal(right.x,separate.x,"diffusion strength is independent of shadow identity");
   assert.deepEqual(right,joined?left:separate);
   assert.notDeepEqual(right,unrelated);
   assert.deepEqual(other.userData.optics,unrelated);
 }
 for(const material of [a,b,other])material.dispose();
 studio.dispose();
});

test("malformed local settings cannot turn the lights off or inject an invalid angle",()=>{
 const url=new URL("http://localhost/?view=hand");
 for(const raw of ["{","null","{}","[]","true","{}x",null]){
    assert.deepEqual(startingLook(url,raw),defaultLook);
 }
 assert.deepEqual(normaliseLook({realistic:"false",azimuth:Infinity,exposure:NaN}),defaultLook);
 assert.deepEqual(normaliseLook({realistic:false,exposure:-3,azimuth:10}),{realistic:false,exposure:.65,azimuth:Math.PI});
 const local=JSON.stringify({realistic:false,exposure:1.32,azimuth:-.3});
 assert.equal(startingLook(url,local).realistic,false);
 url.searchParams.set("look","studio");
 assert.deepEqual(startingLook(url,local),{realistic:true,exposure:1.32,azimuth:-.3});
 url.searchParams.set("look","diagram");
 assert.equal(startingLook(url,null).realistic,false);
});
test("all real atlas surfaces receive a valid tissue response without changing the index",()=>{
 const {parts}:IndexData=JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8"));
 const original=JSON.stringify(parts);
 const found=new Set<string>();
 for(const part of parts){
   const result=profile(part);
   found.add(result.tissue);
   assert.equal(tissueTypes[result.kind],result.tissue);
   assert.match(result.pigment,/^#[0-9a-f]{6}$/i);
   assert.ok(result.span>0&&result.roughness>0&&result.roughness<=1&&result.scatter>=0&&result.scatter<=1);
 }
 assert.deepEqual(found,new Set(tissueTypes));
 for(const [id,tissue] of [["heart","heart"],["lung-r-upper","lung"],["coronary-l","vessel"],["frontal-bone","bone"]]){
   assert.equal(profile(parts.find(p=>p.id===id)!).tissue,tissue);
 }
 assert.equal(JSON.stringify(parts),original);
});
test("iris pigment and optical effects are restricted to visible surfaces",()=>{
 const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")));
 const view=db.preset("eye");
 for(const side of ["l","r"]){
   const p=db.byId.get("lens-"+side)!;
   assert.equal(opticalRole(p,view),2);
   assert.equal(opticalRole(p,{...view,selected:p.id}),0);
   assert.equal(opticalRole(p,{...view,clip:{axis:"z",reverse:false,value:.3}}),0);
   assert.equal(opticalRole(p,{...view,opacity:{["iris-"+side]:.5}}),0);
   assert.equal(opticalRole(p,{...view,ids:[p.id]}),0);
   assert.equal(opticalRole(db.byId.get("iris-"+side)!,view),1);
   assert.equal(opticalRole(db.byId.get("cornea-"+side)!,view),3);
 }
 assert.equal(opticalRole(db.byId.get("heart")!,view),0);
 assert.equal(irisPixels(),irisPixels());
 assert.equal(irisPixels().length,4*irisSize*irisSize);
});
test("seamless procedural material fields are reused and each channel varies",()=>{
 const a=surfaceVolume();
 assert.equal(a,surfaceVolume());
 assert.equal(a.byteLength,4*grainSize**3);
 for(let c=0;c<4;c++){
   let lo=255,hi=0;
   for(let i=c;i<a.length;i+=4){lo=Math.min(a[i],lo);hi=Math.max(a[i],hi)}
   assert.ok(hi-lo>115);
 }
 // Test continuity at the wrap seam on the smoothed pigment channel.
 let seam=0,inside=0;
 for(let i=0;i<a.length;i+=grainSize*4){
    seam+=Math.abs(a[i]-a[i+4*(grainSize-1)]);
    inside+=Math.abs(a[i]-a[i+4]);
 }
 assert.ok(seam>0&&seam<inside*1.7);
});
