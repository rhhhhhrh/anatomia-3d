// Original teaching geometry. All views use one coordinate scale. The helper
// primitives build indexed solids with closed poles, including the wing veins.
import {sat} from "./fishGeometry.mjs";
import {merge,describe,bake} from "./mesh.mjs";
export {bell,loft,mix,oval,patch,profile,sat,smooth,strand} from "./fishGeometry.mjs";

// Rotate the side pose into a dorsal view without mirroring the animal.
// The insect's left (+Z) becomes the viewer's left (-X).
export function dorsal(shape){
  const {p,n,t,tone}=shape;
  const rotate=arr=>{
    const out=new Float32Array(arr.length);
    for(let i=0;i<arr.length;i+=3){
      out[i]=-arr[i+2]; out[i+1]=-arr[i]; out[i+2]=arr[i+1];
    }
    return out;
  };
  return {p:rotate(p),n:rotate(n),t,tone};
}

export const pair=fn=>[1,-1].flatMap(sign=>fn(sign));
export const interpolate=(a,b,q)=>a.map((x,i)=>x+(b[i]-x)*q);

export function assembly(){
  const parts=[],tones=[];
  function add(key,name,en,groups,color,shapes,anchor){
    const tags=groups.split(" ").map(group=>"locust-"+group);
    const p={id:"locust-"+key,name,en,system:tags[0],color,tags:["locust",...tags],
      file:"locust",species:"locust",source:"illustration",...merge(shapes)};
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
