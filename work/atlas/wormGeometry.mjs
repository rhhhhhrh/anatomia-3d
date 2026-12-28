import {BufferGeometry,Float32BufferAttribute} from "three";
import {bake,describe,merge} from "./mesh.mjs";
import {sat} from "./fishGeometry.mjs";
export {bell,loft,mix,oval,patch,profile,sat,smooth,strand} from "./fishGeometry.mjs";

// Closed annular wall. A continuous inner surface and a small rounded rim
// leave the lumen genuinely open from either end, including after rotation.
export function tube(rows,sides,point,faceRows=1){
  const rim=Math.min(.004,.2/rows),p=[],tone=[],t=[];
  const outline=[[0,.09],[0,.91]];
  for(let i=0;i<=rows;i++)outline.push([rim+(1-2*rim)*i/rows,1]);
  for(let i=0;i<=faceRows;i++)outline.push([1,.91-.82*i/faceRows]);
  for(let i=rows;i>=0;i--)outline.push([rim+(1-2*rim)*i/rows,0]);
  for(let i=0;i<outline.length;i++)for(let j=0;j<sides;j++){
    const [u,r]=outline[i], [x,y,z,value=1]=point(u,2*Math.PI*j/sides,r);
    p.push(x,y,z);tone.push(value);
    const a=i*sides+j,b=((i+1)%outline.length)*sides+j;
    const next=k=>k+(j===sides-1?1-sides:1);
    t.push(a,b,next(b),a,next(b),next(a));
  }
  let volume=0;
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    volume+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])
      +p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);
  }
  if(volume<0)for(let i=0;i<t.length;i+=3)[t[i+1],t[i+2]]=[t[i+2],t[i+1]];
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));g.setIndex(t);g.computeVertexNormals();
  const result={p:g.getAttribute("position").array,n:g.getAttribute("normal").array,t:g.index.array,tone};
  g.dispose();
  return result;
}

export function assembly(){
  const parts=[],reflectance=[];
  function add(key,name,en,groups,color,shapes,anchor){
    const tags=groups.split(" ").map(group=>"worm-"+group);
    const part={id:"worm-"+key,name,en,color,system:tags[0],tags:["worm",...tags],
      species:"worm",file:"worm",source:"illustration",...merge(shapes)};
    describe(part);
    const p=part.p;
    let best=Infinity;
    for(let i=0;i<p.length;i+=3){
      const d=(p[i]-anchor[0])**2+(p[i+1]-anchor[1])**2+.6*(p[i+2]-anchor[2])**2;
      if(d<best){part.point=Array.from(p.subarray(i,i+3));best=d}
    }
    parts.push(part);reflectance.push(shapes.flatMap(m=>m.tone));
  }
  function finish(){
    // Different magnifications of the animal must never shadow one another.
    for(const group of new Set(parts.map(p=>p.system)))bake(parts.filter(p=>p.system===group),14);
    for(const [i,part] of parts.entries()){
      const tone=reflectance[i];
      if(part.ao.length!==tone.length||!tone.every(Number.isFinite))throw Error("Bad shading: "+part.id);
      for(let k=0;k<tone.length;k++)part.ao[k]=Math.round(255*sat((.25+.75*part.ao[k]/255)*tone[k]));
    }
    return parts;
  }
  return {add,finish};
}
