// Small indexed solids for the carp. All dimensions use the same local units.
// A sample has [x, y, z, optional reflectance]. Reflectance modulates the
// existing grey vertex channel, so the GLB and CPU thumbnails stay identical.
import { BufferGeometry, Float32BufferAttribute, CatmullRomCurve3, Vector3 } from "three";
import { merge, describe, bake } from "./mesh.mjs";
const {PI,sin,cos,exp,max,min,abs} = Math;
export const bell = (x,s) => exp(-(x*x)/(s*s));
export const mix = (a,b,t) => a+(b-a)*t;
export const sat = x => max(0,min(1,x));
export function smooth(t){ const x=sat(t); return x*x*(3-2*x) }

// Piecewise Hermite interpolation with horizontal tangents at local extrema.
// A profile row consists of an abscissa followed by any number of ordinates.
export function profile(keys) {
  const slopes=keys.map((k,i)=>k.slice(1).map((v,j)=>{
    const left=keys[i-1],right=keys[i+1];
    const a=left?(v-left[j+1])/(k[0]-left[0]):0;
    const b=right?(right[j+1]-v)/(right[0]-k[0]):0;
    return !left?b:!right?a:a*b<=0?0:2*a*b/(a+b);
  }));
  return x=>{
    let i=0;
    while(i<keys.length-2&&keys[i+1][0]<x)i++;
    const a=keys[i],b=keys[i+1],d=b[0]-a[0],u=sat((x-a[0])/d),v=1-u;
    return slopes[i].map((s,j)=>mix(a[j+1],b[j+1],u*u*(3-2*u))+d*v*u*(s*v-slopes[i+1][j]*u));
  };
}

function solid(){
  const p=[],tone=[],t=[];
  const vertex=([x,y,z,k=1])=>{p.push(x,y,z);return tone.push(k)-1};
  function join(a,b,c,d) {
    if(a!==b&&b!==c&&a!==c)t.push(a,b,c);
    if(a!==c&&c!==d&&a!==d)t.push(a,c,d);
  }
  function finish(){
    // Evaluate signed volume after deformation to keep mirrored left and
    // right structures outward facing even in single-sided transparent mode.
    let sign=0;
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=p[a]-p[0],y=p[a+1]-p[1],z=p[a+2]-p[2];
      const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2];
      const l=p[c]-p[a],m=p[c+1]-p[a+1],n=p[c+2]-p[a+2];
      sign+=x*(v*n-w*m)+y*(w*l-u*n)+z*(u*m-v*l);
    }
    if(sign<0)for(let i=0;i<t.length;i+=3){const a=t[i];t[i]=t[i+1];t[i+1]=a}
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(p,3));
    g.setIndex(t);g.computeVertexNormals();
    const mesh={p:g.getAttribute("position").array,n:g.getAttribute("normal").array,t:g.index.array,tone};
    g.dispose();
    return mesh;
  }
  return {vertex,join,finish};
}

// End points are single vertices, not zero-area rings.
export function loft(rows,sides,fn){
  const {vertex,join,finish}=solid();
  let prev;
  for(let i=0;i<=rows;i++){
    const line=i===0||i===rows?Array(sides).fill(vertex(fn(i/rows,0))):
      Array.from({length:sides},(_,j)=>vertex(fn(i/rows,2*PI*j/sides)));
    if(prev)for(let j=0;j<sides;j++){
      const k=(j+1)%sides;
      join(prev[j],prev[k],line[k],line[j]);
    }
    prev=line;
  }
  return finish();
}

export function patch(rows,cols,fn){
  const {vertex,join,finish}=solid();
  const planes=[1,-1].map(side=>Array.from({length:rows+1},(_,i)=>
    Array.from({length:cols+1},(_,j)=>vertex(fn(i/rows,j/cols,side)))));
  const [a,b]=planes;
  for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
    join(a[i][j],a[i+1][j],a[i+1][j+1],a[i][j+1]);
    join(b[i][j],b[i][j+1],b[i+1][j+1],b[i+1][j]);
  }
  for(let i=0;i<rows;i++){
    join(a[i][0],b[i][0],b[i+1][0],a[i+1][0]);
    join(a[i][cols],a[i+1][cols],b[i+1][cols],b[i][cols]);
  }
  for(let j=0;j<cols;j++){
    join(a[0][j],a[0][j+1],b[0][j+1],b[0][j]);
    join(a[rows][j],b[rows][j],b[rows][j+1],a[rows][j+1]);
  }
  return finish();
}

export function oval([x,y,z],[rx,ry,rz],tilt=0,k=1,n=22){
  return loft(n,Math.round(n*1.4),(u,a)=>{
    const dx=-cos(PI*u)*rx,dy=sin(PI*u)*ry*cos(a),dz=sin(PI*u)*rz*sin(a);
    return [x+dx*cos(tilt)-dy*sin(tilt),y+dy*cos(tilt)+dx*sin(tilt),z+dz,typeof k==="function"?k(u,a):k];
  });
}

// Sweep a parallel-transport frame down the centreline. Tangent and normal
// are shared by a whole ring. At either pole use a short rounded end cap.
export function strand(path,radius,steps=24,sides=10,tone=1){
  const curve=typeof path==="function"?null:new CatmullRomCurve3(path.map(v=>new Vector3(...v)));
  const positions=Array.from({length:steps+1},(_,i)=>curve?curve.getPointAt(i/steps):new Vector3(...path(i/steps)));
  const normal=new Vector3(),binormal=new Vector3(),tangent=new Vector3();
  let last=-1;
  return loft(steps+2,sides,(u,a)=>{
    const idx=Math.round(u*(steps+2))-1,i=max(0,min(steps,idx)),q=i/steps;
    if(last!==i){
      tangent.subVectors(positions[min(steps,i+1)],positions[max(0,i-1)]).normalize();
      if(!i) normal.set(0,abs(tangent.z)>.92?1:0,abs(tangent.z)>.92?0:1);
      binormal.crossVectors(tangent,normal).normalize();
      normal.crossVectors(binormal,tangent).normalize();
      last=i;
    }
    const r=typeof radius==="function"?radius(q,a):radius,v=positions[i].clone();
    if(idx===i)v.addScaledVector(normal,r*cos(a)).addScaledVector(binormal,r*sin(a));
    else v.addScaledVector(tangent,(idx<i?-1:1)*r*.45);
    return [v.x,v.y,v.z,typeof tone==="function"?tone(q,a):tone];
  });
}

export function assembly(){
  const parts=[],reflectance=[];
  function add(key,name,en,group,color,shapes,anchor,other="",cut=true){
    const id="fish-"+key,system="fish-"+group;
    const tags=["fish",...new Set([system,...(cut?["fish-overview"]:[]),...other.split(" ").filter(Boolean).map(s=>"fish-"+s)])];
    const g={id,name,en,system,color,tags,file:"fish",species:"fish",source:"illustration",...merge(shapes)};
    describe(g);
    if(anchor){
      let best=Infinity;
      for(let j=0;j<g.p.length;j+=3){
        const score=(g.p[j]-anchor[0])**2+(g.p[j+1]-anchor[1])**2+.28*(g.p[j+2]-anchor[2])**2;
        if(score<best){
          best=score;
          g.point=Array.from(g.p.subarray(j,j+3),v=>Math.round(v*100)/100);
        }
      }
    }
    reflectance.push(shapes.flatMap(m=>m.tone));
    parts.push(g);
  }
  function finish(){
    // Bake the removable external plates separately so the open specimen
    // doesn't acquire their shadow. Leave a little fill light for solo views.
    const exposed=p=>p.tags.includes("fish-overview");
    bake(parts.filter(exposed),20);
    bake(parts.filter(p=>!exposed(p)),12);
    for(const [i,p] of parts.entries()){
      const shades=reflectance[i];
      if(p.ao.length!==shades.length||!shades.every(Number.isFinite))throw Error("Invalid shade "+p.id);
      for(let j=0;j<p.ao.length;j++)p.ao[j]=Math.round(255*sat((.22+.78*p.ao[j]/255)*shades[j]));
    }
    return parts;
  }
  return {add,finish};
}
