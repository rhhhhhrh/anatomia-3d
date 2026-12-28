// Mesh primitives shared with the carp are just geometry. The underlying
// loft uses unique poles, so even the thin vanes are closed solids.
import {loft,mix,sat} from "./fishGeometry.mjs";
import {merge,describe,bake} from "./mesh.mjs";
export {bell,loft,mix,oval,patch,profile,sat,smooth,strand} from "./fishGeometry.mjs";

const {PI,cos,sin,pow,abs}=Math;

// point(t,h) returns the centre plane of the vane and its local reflectance.
// h is the signed fraction of half-width. Crown the shaft and camber the vane.
export function plume(point,{rows=20,sides=12,tip=.5,root=.44,thickness=.48,sign=1,axis=2,asym=0}={}){
  return loft(rows,sides,(v,a)=>{
    const t=.5-.5*cos(PI*v);
    const edge=pow(sin(PI*t),mix(root,tip,t));
    const h=cos(a),offset=edge*h*(1+asym*h);
    const [x,y,z,k=1]=point(t,offset);
    const rib=pow(1-abs(h),8);
    const coords=[x,y,z,k*(.91+.11*sin(a)**2-.095*abs(h)**6+.09*rib)];
    coords[axis]+=sign*thickness*edge*(sin(a)*(1+.58*rib)+.21*(1-h*h));
    return coords;
  });
}

// The folded bird, respiratory tree, digestive tract and spread wing are
// independent teaching layers. Bake each in isolation so anatomical layers
// never cast the shadow of an unrelated pose or a removed surface.
export function assembly(){
  const parts=[],tones=[];
  function add(key,name,en,groups,color,shapes,anchor){
    const tags=groups.split(" ").map(group=>"bird-"+group);
    const p={id:"bird-"+key,name,en,system:tags[0],color,tags:["bird",...tags],
      file:"bird",species:"bird",source:"illustration",...merge(shapes)};
    describe(p);
    if(anchor){
      let best=Infinity;
      for(let i=0;i<p.p.length;i+=3){
        const d=(p.p[i]-anchor[0])**2+(p.p[i+1]-anchor[1])**2+.5*(p.p[i+2]-anchor[2])**2;
        if(d<best){
          best=d;
          p.point=Array.from(p.p.subarray(i,i+3),v=>Math.round(v*100)/100);
        }
      }
    }
    parts.push(p);
    tones.push(shapes.flatMap(g=>g.tone));
  }
  function finish(){
    for(const group of new Set(parts.map(p=>p.system)))bake(parts.filter(p=>p.system===group),16);
    for(const [i,p] of parts.entries()){
      const k=tones[i];
      if(p.ao.length!==k.length||!k.every(Number.isFinite))throw Error("Bad reflectance "+p.id);
      for(let j=0;j<p.ao.length;j++){
        p.ao[j]=Math.round(255*sat((.24+.76*p.ao[j]/255)*k[j]));
      }
    }
    return parts;
  }
  return {add,finish};
}
