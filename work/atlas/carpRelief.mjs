// Resolve the correspondence at the actual surface of the overlapping
// scales and the gill cover. This build-time pass writes pigment in the
// rest chart. It never projects a frame over the live model.
import {require as readTypeScript} from "tsx/cjs/api";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {camera} from "./carpPigment.mjs";
import {sampler} from "./carpChart.mjs";
import {smooth,mix} from "./fishGeometry.mjs";

const code=file=>readTypeScript("../../app/atlas/"+file+".ts",import.meta.url);
const {Catalog}=code("catalog");
const {modelBuffers}=code("bundles");
const {SpecimenDeck}=code("porcine/SpecimenDeck");
const {flankCoordinates,carpCoordinates}=code("porcine/carpSurvey");
const {floor,min,max,abs,round}=Math;

async function withCarp(fn){
 const base=new URL("../../public/assets/atlas/study/",import.meta.url);
 const catalog=JSON.parse(await readFile(new URL("index.json",base),"utf8"));
 const glb=await readFile(new URL("models/fish.glb",base));
 assert.equal(glb.length,catalog.packages.fish.size);
 const hash=createHash("sha256").update(glb).digest("hex").slice(0,16);
 assert.equal(hash,catalog.packages.fish.hash);
 const stock=modelBuffers.read;
 const deck=new SpecimenDeck("fish",new Catalog(catalog));
 try{
  // Reuse the exact mounting and local picking geometry. No device,
  // external asset or other animal is requested by the baker.
  modelBuffers.read=async url=>{
   assert.ok(url.endsWith("/models/fish.glb?v="+hash));
   return Uint8Array.from(glb).buffer;
  };
  const {surfaces}=await deck.load(false);
  return fn(surfaces);
 }finally{
  modelBuffers.read=stock;
  deck.dispose();
 }
}

// Orthographic depth along the *chart's* transverse direction. The
// front plate wins even if another plate was loaded last. The far
// side is not another independent capture.
function raster({geometry:g,id},coord,plate,{width:w,height:h},out){
 const {position:p,flankTissue:t}=g.attributes;
 const order=g.index.array;
 const u=i=>coord.getX(i)*w-.5,v=i=>coord.getY(i)*h-.5;
 const cover=id==="fish-operculum";
 for(let i=0;i<order.length;i+=3){
  const a=order[i],b=order[i+1],c=order[i+2];
  if(t&&(t.getX(a)>0||t.getX(b)>0||t.getX(c)>0))continue;
  if(min(p.getZ(a),p.getZ(b),p.getZ(c))<-.001)continue;
  if(min(coord.getZ(a),coord.getZ(b),coord.getZ(c))<.045)continue;
  if(!plate&&max(coord.getW(a),coord.getW(b),coord.getW(c))>0)continue;
  const u0=u(a),u1=u(b),u2=u(c),v0=v(a),v1=v(b),v2=v(c);
  // Keep the polar strips, eye, barbels and oral recess on their own
  // charts. There is no useful planar inverse at those poles.
  const left=Math.ceil(min(u0,u1,u2)),right=floor(max(u0,u1,u2));
  const top=Math.ceil(min(v0,v1,v2)),bottom=floor(max(v0,v1,v2));
  if(plate?left<2048:right>=1791||bottom>=1887)continue;
  if(left<0||top<0||right>=w||bottom>=h||right-left>235||bottom-top>214)continue;
  const du=u1-u0,dv=v1-v0,ds=u2-u0,dt=v2-v0;
  const det=du*dt-dv*ds;
  if(abs(det)<1e-6)continue;
  const ax=p.getX(a),ay=p.getY(a),az=p.getZ(a);
  const bx=p.getX(b)-ax,by=p.getY(b)-ay,bz=p.getZ(b)-az;
  const cx=p.getX(c)-ax,cy=p.getY(c)-ay,cz=p.getZ(c)-az;
  for(let y=top;y<=bottom;y++){
   let k=3*(y*w+left);
   for(let x=left;x<=right;x++,k+=3){
    const r=((x-u0)*dt-(y-v0)*ds)/det;
    const s=(du*(y-v0)-dv*(x-u0))/det;
    if(r<0||s<0||r+s>1)continue;
    const z=az+bz*r+cz*s;
    if(z<=abs(out[k+2]))continue;
    out[k]=ax+bx*r+cx*s;out[k+1]=ay+by*r+cy*s;
    out[k+2]=cover?-z:z;
   }
  }
 }
}



// Invert each visible fan by its own parametric coordinates. Use the
// geometric mid-surface so a supporting ray and both sides of the
// membrane meet at one pigment value. Reject the table and nearby skin.
// The spread pectoral has moved between the two exposures. Its near-side
// texture therefore comes mainly from the less foreshortened profile.
function drapeFans(surfaces,sheet,detail,whole){
 const {fins,spans,fanCount,webCount}=code("porcine/carpFin");
 const {data,width}=sheet;
 const zoom=sampler(detail,1300),wide=sampler(whole,1024);
 for(const [f,id] of fins.entries()){
  const {geometry:g}=surfaces.find(p=>p.id===id);
  const p=g.attributes.position,n=spans[f],base=f>=3?fanCount(n):0;
  const half=webCount(n)/2,cols=n*5;
  assert.equal(p.count,base+fanCount(n));
  const positions=new Float64Array(half*3);
  for(let i=0;i<half;i++){
   const a=3*(i+base);
   for(let d=0;d<3;d++)positions[3*i+d]=(p.array[a+d]+p.array[a+d+3*half])*.5;
  }
  const segment=[2,3,4,6,5][f];
  const side=camera("broadside",whole,wide,segment);
  const close=f===0||f===3?null:camera("detail",detail,zoom,segment);
  for(let j=-4;j<204;j++){
   const a=max(0,min(cols-1.e-6,(j+.5)*cols/200));
   const i=floor(a),v=a-i;
   for(let k=-6;k<1222;k++){
    const b=max(0,min(9.999999,(k+.5)*10/1216)),u=b-floor(b);
    const index=3*(i*11+floor(b));
    const at=d=>mix(mix(positions[index+d],positions[index+d+3],u),
       mix(positions[index+d+33],positions[index+d+36],u),v);
    const x=at(0),y=at(1),z=at(2);
    const A=side(x,y,z),B=close?.(x,y,z);
    const wa=(A?.t??0)*[.932,.83,.51,.936,.554][f];
    const wb=(B?.t??0)*[0,.866,.867,0,.821][f];
    const offset=3*((1932+224*f+j)*width+784+k);
    for(let d=0;d<3;d++){
     let colour=data[offset+d];
     if(wa)colour=mix(colour,A.colour[d],wa);
     if(wb)colour=mix(colour,B.colour[d],wb);
     data[offset+d]=round(colour);
    }
   }
  }
 }
}

export async function registerRelief(sheet,detail,whole){
 const {width,height,data}=sheet;
 const out=new Float32Array(width*height*3);
 let hits=0;
 await withCarp(surfaces=>{
  drapeFans(surfaces,sheet,detail,whole);
  for(const p of surfaces){
   if(!["fish-body","fish-wall","fish-operculum"].includes(p.id))continue;
   const coord=carpCoordinates(p.id,p.geometry);
   assert.ok(coord,p.id);
   raster(p,coord,false,sheet,out);
   const belt=flankCoordinates(p.id,p.geometry);
   if(belt)raster(p,belt,true,sheet,out);
   hits++;
  }
 });
 assert.equal(hits,3);
 const close=camera("detail",detail,sampler(detail,1300));
 const wide=camera("broadside",whole,sampler(whole,1024));
 const paint=(k,target,t)=>{
  if(!target||t<=0)return;
  const gain=target.t*t;
  for(let i=0;i<3;i++)data[k+i]=round(mix(data[k+i],target.colour[i],gain));
 };
 let count=0;
 for(let k=0;k<out.length;k+=3){
  const x=out[k],y=out[k+1],z=abs(out[k+2]);
  if(z<=1||x<=-167||x>124)continue;
  const under=smooth((x+118)/17)*(1-smooth((x+78)/16))*smooth((-y-18)/15);
  const root=1-.7*smooth((x-111)/12);
  const fade=.964*smooth((z-1)/8)*smooth((x+167)/10)*(1-under)*root;
  if(fade<=0)continue;
  const tail=smooth((x-42)/24);
  if(tail<1)paint(k,close(x,y,z),fade*(1-tail));
  if(tail>0)paint(k,wide(x,y,z),fade*tail);
  count++;
 }
 assert.ok(count>1e6,"No visible flank");
 return sheet;
}
