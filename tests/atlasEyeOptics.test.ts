import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {EyeVolume} from "../app/atlas/porcine/EyeVolume";
import {bisect,type Surface} from "../app/atlas/porcine/serialSection";

function compile(mat:T.Material){
 const {vertexShader,fragmentShader}=T.ShaderLib.physical;
 const shader={vertexShader,fragmentShader,uniforms:{}} as Parameters<T.Material["onBeforeCompile"]>[0];
 mat.onBeforeCompile(shader,{} as T.WebGLRenderer);
 return shader;
}
function dispose(parts:Surface[]){
 for(const s of parts)s.geometry.dispose();
}

test("ocular cut optics sample the intact skin in model coordinates and share it across all plane orientations",()=>{
 const eye=new EyeVolume(),textures=new Set<T.Data3DTexture>();
 const bodies:Surface[]=[];
 let released=0;
 try{
  const across=eye.faces(new T.Plane(new T.Vector3(0,1,0),0));
  const slant=eye.faces(new T.Plane(new T.Vector3(.8,.31,.16).normalize(),-.026));
  bodies.push(...across.positive,...across.negative,...slant.positive,...slant.negative);
  for(const id of ["gel","lens"]){
   const walls=bodies.filter(s=>s.id===id);
   const base=eye.base.find(s=>s.id===id)!;
   assert.equal(walls.length,4);
   const shader=compile(walls[0].material),u=shader.uniforms;
   assert.match(shader.vertexShader,/eyePoint=position/);
   assert.doesNotMatch(shader.fragmentShader,/gl_FragCoord/);
   assert.ok(u.eyeWall.value instanceof T.Data3DTexture);
   const field=u.eyeWall.value as T.Data3DTexture;
   const box=u.eyeBox.value as T.Vector4;
   textures.add(field);field.addEventListener("dispose",()=>released++);
   for(const s of walls){
    assert.equal(s.material,walls[0].material);
    assert.equal(compile(s.material).uniforms.eyeWall.value,field);
    assert.equal(s.material.depthWrite,false);
    assert.ok(s.material.transparent&&s.region);
   }
   // At the native outer surface the local outward gradient must agree
   // with the actual normal even on the asymmetric anterior gel profile.
   const {position:p,normal:norm}=base.geometry.attributes;
   const N=field.image.width,data=field.image.data as Uint8Array;
   const mid=(N-1)*.5;
   const at=(x:number,y:number,z:number)=>4*(x+N*(y+N*z));
   let matched=0,checked=0;
   const v=new T.Vector3(),q=new T.Vector3(),f=new T.Vector3();
   for(let i=11;i<p.count;i+=37){
    q.fromBufferAttribute(p,i);
    const k=at(Math.round(mid+(q.x-box.x)*N*box.w),
     Math.round(mid+(q.y-box.y)*N*box.w),Math.round(mid+(q.z-box.z)*N*box.w));
    f.fromArray(data,k).multiplyScalar(2/255).subScalar(1);
    if(f.dot(v.fromBufferAttribute(norm,i))>.87&&Math.abs(4*data[k+3]/255-1)<1)matched++;
    checked++;
   }
   assert.ok(matched>.96*checked,id+" wall samples "+matched+"/"+checked);
   const center=Math.floor(mid);
   assert.equal(data[at(center,center,center)+3],255);
  }
  assert.equal(textures.size,2);
 }finally{
  dispose(bodies);
  eye.dispose();
 }
 assert.equal(released,2);
});

test("transparent faces remain registered, pickable and closed on recutting or switching renderer",()=>{
 const eye=new EyeVolume(),parts:Surface[]=[];
 try{
  const a=new T.Plane(new T.Vector3(0,1,0),0),b=new T.Plane(new T.Vector3(1,.25,.07).normalize(),0);
  const first=eye.faces(a),next=eye.faces(b);
  parts.push(...first.positive,...first.negative,...next.positive,...next.negative);
  const half=bisect(eye.base,[],a,first.positive,first.negative);
  assert.ok(half);parts.push(...half.positive,...half.negative);
  const quarter=bisect(half.negative,[a.clone().negate()],b,next.positive,next.negative);
  assert.ok(quarter);parts.push(...quarter.positive,...quarter.negative);
  const rays=[["gel",-.22],["lens",.435]] as const;
  for(const [id,z] of rays){
   const faces:Surface[]=quarter.positive.filter(s=>s.id===id&&s.face);
   assert.equal(faces.length,2);
   const ray=new T.Raycaster(new T.Vector3(.108,1.2,z),new T.Vector3(0,-1,0));
   const before=faces.map(s=>s.geometry.attributes.position.array.slice());
   for(const kind of ["cpu","gpu","cpu"] as const){
    eye.prepare(kind);eye.setOpen(true);
    const targets=faces.map(s=>new T.Mesh(s.geometry,s.material));
    const hit=ray.intersectObjects(targets)[0];
    assert.ok(hit&&Math.abs(hit.point.y)<1e-6,id);
    for(const [i,s] of faces.entries()){
     assert.equal(s.region!(hit.point),s.label);
     assert.ok(s.material.transparent&&!s.material.depthWrite);
     assert.ok(s.material.opacity>.08&&s.material.opacity<.65);
     assert.deepEqual(s.geometry.attributes.position.array,before[i]);
    }
   }
  }
 }finally{
  dispose(parts);eye.dispose();
 }
});

test("only the lens carries offset sutures in both the native surface and oblique section",()=>{
 const eye=new EyeVolume(),n=new T.Vector3(.9,.33,-.17).normalize();
 const halves=eye.faces(new T.Plane(n,.018));
 try{
  for(const id of ["lens","gel"]){
   const boundary=eye.base.find(s=>s.id===id)!;
   const section=halves.positive.find(s=>s.id===id)!;
   const original=compile(boundary.material),slice=compile(section.material);
   assert.equal(original.uniforms.dishLight.value,0);
   assert.match(original.fragmentShader,/material\.thickness\s*=/);
   for(const shader of [original,slice]){
    if(id==="lens"){
     assert.equal(shader.uniforms.equatorZ.value,.435);
     assert.match(shader.fragmentShader,/float suture\(vec3 local\)/);
     assert.doesNotMatch(shader.fragmentShader,/gl_FragCoord/);
    }else assert.doesNotMatch(shader.fragmentShader,/suture\(/);
   }
  }
 }finally{
  dispose(halves.positive);dispose(halves.negative);eye.dispose();
 }
});
