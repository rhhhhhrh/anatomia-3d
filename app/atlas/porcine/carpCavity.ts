import * as T from "three";

type Shell={id?:string;geometry:T.BufferGeometry};

// These fits apply only to the complete, posture-corrected v2 meshes.
// Check both before touching either. Quantize model-space coordinates
// to 0.001 for the revision check and include the actual triangle order.
function matches(g:T.BufferGeometry,count:number,faces:number,expected:number){
 const {position:p,normal:n}=g.attributes,index=g.index;
 if(!(p instanceof T.BufferAttribute)||!(n instanceof T.BufferAttribute)||
    p.count!==count||n.count!==count||p.itemSize!==3||n.itemSize!==3||
    !index||index.itemSize!==1||index.count!==faces*3||
    g.drawRange.start!==0||g.drawRange.count<index.count)return false;
 let h=0x811c9dc5;
 for(let i=0;i<count;i++){
  h=Math.imul(h^Math.round(p.getX(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getY(i)*1000),16777619);
  h=Math.imul(h^Math.round(p.getZ(i)*1000),16777619);
 }
 for(let i=0;i<index.count;i++)h=Math.imul(h^index.getX(i),16777619);
 return (h>>>0)===expected;
}

// The deep return of the intestine touches the far cavity floor and
// one rib. Translate complete transported rings without changing their
// cross sections. Preserve both ends, the contact with the biliary duct,
// the terminal opening and the superficial return seated by seatCarp.
function liftReturn(g:T.BufferGeometry){
 const {position:p,normal:n}=g.attributes;
 const sides=18,smooth=T.MathUtils.smoothstep;
 for(let j=78;j<=104;j++){
  const dy=1.86*smooth(j,77,85)*(1-smooth(j,94,103));
  const dz=.48*smooth(j,84,93)*(1-smooth(j,96,105));
  for(let i=1+j*sides;i<1+(j+1)*sides;i++){
   p.setXYZ(i,p.getX(i),p.getY(i)+dy,p.getZ(i)+dz);
  }
 }
 // Only the changed rings and their one-ring neighbours have new
 // incident faces. Keep the v2 normals exactly everywhere else.
 const old=n.array.slice();
 g.computeVertexNormals();
 const begin=3*(1+77*sides),end=3*(1+106*sides);
 n.array.set(old.subarray(0,begin));
 n.array.set(old.subarray(end),end);
}

// Fitted against the mounted fish.glb triangulation. Each row has
// the source pivot, the target pivot, and a row-major local map.
// Positive determinants retain orientation. No lobe is removed or
// split. All nine original inter-lobe joins remain present.
// These maps redistribute covered surfaces while constraining each
// lobe volume, local contact patches and the opposite body walls.
type Pivot=[number,number,number];
const fits:([Pivot,Pivot,[...Pivot,...Pivot,...Pivot]]|null)[]=[
 [[-92,-24.5,-4.6],[-85.601,-23.926,-8.229],[0.991,-0.119,0.058, -0.094,1.112,-0.294, 0.004,-0.322,1]],
 [[-80,-28.3,0.3],[-84.608,-30.893,-2.976],[0.953,0.077,0.058, 0.141,0.859,-0.041, 0.092,-0.183,1.253]],
 [[-92.7,-26.6,10.3],[-93.491,-31.358,11.793],[1.19,-0.086,-0.024, -0.184,0.895,0.113, -0.056,0.216,0.979]],
 [[-79,-29,10.2],[-78.145,-31.304,11.656],[1.034,-0.093,-0.061, -0.026,1.025,-0.003, 0.015,-0.046,0.944]],
 [[-61,-29.3,-5.8],[-59.332,-23.519,-8.08],[1.032,-0.025,0.013, -0.04,1.019,0.085, 0.068,0.186,0.968]],
 [[-45,-17.7,-10.8],[-44.561,-15.771,-13.262],[1.007,-0.016,0.009, -0.067,1.011,0.032, 0.128,0.086,0.987]],
 [[-2,-16,-9.8],[-2.65,-14.09,-13.71],[0.95,0.01,-0.01, 0.08,1.06,0.03, -0.06,0.02,1]],
];
function seatLobes(g:T.BufferGeometry){
 const {position:p,normal:n}=g.attributes;
 const stride=2+22*22;
 const v=new T.Vector3(),origin=new T.Vector3(),target=new T.Vector3();
 const map=new T.Matrix3(),normal=new T.Matrix3();
 for(let j=0;j<fits.length;j++){
  const fit=fits[j];
  if(!fit)continue;
  const [a,b,m]=fit;
  origin.set(...a);target.set(...b);
  map.set(...m);normal.copy(map).invert().transpose();
  for(let i=j*stride;i<(j+1)*stride;i++){
   v.fromBufferAttribute(p,i).sub(origin).applyMatrix3(map).add(target);
   p.setXYZ(i,v.x,v.y,v.z);
   v.fromBufferAttribute(n,i).applyNormalMatrix(normal);
   n.setXYZ(i,v.x,v.y,v.z);
  }
 }
}

// v3 only, immediately after carpFit(surfaces,2), before tintFlank.
// Return false without edits on an unrecognized or already fitted pair.
export function carpCavity(surfaces:readonly Shell[]){
 const gut=surfaces.find(s=>s.id==="fish-intestine")?.geometry;
 const liver=surfaces.find(s=>s.id==="fish-liver")?.geometry;
 if(!gut||!liver||!matches(gut,4052,8100,3697486436)||
    !matches(liver,3402,6776,3629123604))return false;
 liftReturn(gut);
 seatLobes(liver);
 for(const g of [gut,liver]){
  g.attributes.position.needsUpdate=true;
  g.attributes.normal.needsUpdate=true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
 }
 return true;
}
