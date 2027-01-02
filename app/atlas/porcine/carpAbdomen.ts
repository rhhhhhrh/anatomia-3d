import * as T from "three";

type Layer={id?:string;geometry:T.BufferGeometry};
const stride=51,rows=133,layer=rows*stride;
const {smoothstep:smooth}=T.MathUtils;

// Fit the inner belly wall on first assembly, after posing and before
// generating lining pigments and issuing a surface revision.
// Thicken the existing closed return. No new component, duplicate material,
// cut-specific plane, camera dependence or change to a skin/scale vertex.
export function carpAbdomen(surfaces:readonly Layer[]){
 const get=(id:string)=>surfaces.find(s=>s.id==="fish-"+id)?.geometry;
 const wall=get("wall"),p=wall?.attributes.position,n=wall?.attributes.normal,I=wall?.index;
 if(!wall||!(p instanceof T.BufferAttribute)||!(n instanceof T.BufferAttribute)||
    !I||I.count!==53240*3||p.count!==27438||n.count!==p.count||
    p.itemSize!==3||n.itemSize!==3||!(p.array instanceof Float32Array)||
    wall.drawRange.start!==0||wall.drawRange.count<I.count||
    !get("ribs")||!get("body")||!get("intestine")||!get("muscle")||!get("bladder"))return false;
 let add=new Float32Array(layer);
 // Illustrative muscle envelope in model units. Narrow toward the
 // underside and blend out at the cranial, caudal and removable seams.
 for(let i=0;i<layer;i++){
  const j=i+layer,x=p.getX(j),y=p.getY(j),u=Math.floor(i/stride),v=i%stride;
  const taper=smooth(Math.min(u,rows-1-u,v,stride-1-v),2,6)*
   smooth(x,-114,-80)*(1-smooth(x,31,64))*smooth(y,-39,-21)*(1-smooth(y,19,27));
  const target=6.2+3.45*smooth(y,-23,4)+3.8*smooth(y,4,19);
  add[i]=taper*Math.max(0,target-(p.getZ(i)-p.getZ(j)));
 }
 // Conservatively rasterize the highest projected obstacle over EVERY
 // touched cell, including tiny ribs. This field is a mount-time lookup
 // only. No runtime texture, slab or substitute for the actual mesh.
 const x0=-128,y0=-56,w=417,h=193;
 const X=(x:number)=>Math.floor((x-x0)*2),Y=(y:number)=>Math.floor((y-y0)*2);
 const stop=new Float32Array(w*h);
 for(const {id,geometry:g} of surfaces){
  if(g===wall||id==="fish-lateral")continue;
  const q=g.attributes.position,idx=g.index?.array;
  for(let f=0;f<(idx?.length??q.count);f+=3){
   const a=idx?.[f]??f,b=idx?.[f+1]??f+1,c=idx?.[f+2]??f+2;
   const z=Math.max(q.getZ(a),q.getZ(b),q.getZ(c));
   if(z<=0)continue;
   const xa=Math.max(0,X(Math.min(q.getX(a),q.getX(b),q.getX(c))));
   const xb=Math.min(w-1,X(Math.max(q.getX(a),q.getX(b),q.getX(c))));
   if(xa>xb)continue;
   const ya=Math.max(0,Y(Math.min(q.getY(a),q.getY(b),q.getY(c))));
   const yb=Math.min(h-1,Y(Math.max(q.getY(a),q.getY(b),q.getY(c))));
   for(let y=ya;y<=yb;y++)for(let k=y*w+xa;k<=y*w+xb;k++)stop[k]=Math.max(stop[k],z);
  }
 }
 // XY stays fixed. The maximum obstacle Z over the whole projected
 // triangle bounds every interior point. If the old triangle already
 // overlaps that bound, freeze *all* its vertices. Otherwise every
 // moved corner remains above the same bound, hence so does its face.
 for(let f=0;f<I.count;f+=3){
  const a=I.getX(f),b=I.getX(f+1),c=I.getX(f+2);
  if(Math.min(a,b,c)<layer||Math.max(a,b,c)>=2*layer||
     !(add[a-layer]||add[b-layer]||add[c-layer]))continue;
  const xa=X(Math.min(p.getX(a),p.getX(b),p.getX(c)));
  const xb=X(Math.max(p.getX(a),p.getX(b),p.getX(c)));
  const ya=Y(Math.min(p.getY(a),p.getY(b),p.getY(c)));
  const yb=Y(Math.max(p.getY(a),p.getY(b),p.getY(c)));
  let limit=xa<0||ya<0||xb>=w||yb>=h?Infinity:0;
  if(Number.isFinite(limit)){
   for(let y=ya;y<=yb;y++)for(let k=y*w+xa;k<=y*w+xb;k++)limit=Math.max(limit,stop[k]);
  }
  limit+=.65;
  if(Math.min(p.getZ(a),p.getZ(b),p.getZ(c))<=limit)add[a-layer]=add[b-layer]=add[c-layer]=0;
  else for(const j of [a,b,c])add[j-layer]=Math.min(add[j-layer],p.getZ(j)-limit);
 }
 // Only reduce the permitted displacement. Roll smoothly up at each
 // obstacle and preserve the relative relief of the old uncut wall.
 for(let pass=0;pass<7;pass++){
  const next=add.slice();
  for(let i=stride;i<layer-stride;i++){
   if(add[i]<=0)continue;
   const l=add[i-1],r=add[i+1],u=add[i-stride],v=add[i+stride];
   next[i]=Math.min(add[i],Math.min(l,r,u,v)+.88,(4*add[i]+l+r+u+v)*.125);
  }
  add=next;
 }
 const original=n.array.slice();
 for(let i=0;i<layer;i++)if(add[i]>0)p.setZ(i+layer,p.getZ(i+layer)-add[i]);
 wall.computeVertexNormals();
 n.array.set(original.subarray(0,layer*3));
 n.array.set(original.subarray(6*layer),6*layer);
 p.needsUpdate=true;n.needsUpdate=true;
 wall.computeBoundingBox();wall.computeBoundingSphere();
 return true;
}
