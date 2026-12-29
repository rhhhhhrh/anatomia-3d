import * as T from "three";

// Display-only interpolating subdivision. Geometric edges and attribute
// corners are distinct: two UV/normal charts share a curve, not a colour.
type Edge={
  a:number;b:number;otherA:number;otherB:number;
  first:number;second:number;
  midpoint:T.Vector3;offset:T.Vector3;
};
type Corner={a:number;b:number;edge:Edge};
type Face={
  p:T.Vector3[];normal:T.Vector3;twiceArea:number;
  box:T.Box3;edges:Edge[];reach:number;
};
const maxFaces=45000;
const clamp=T.MathUtils.clamp;
const axes=["x","y","z"] as const;

function canonical(points:T.Vector3[],bounds:T.Box3,extent:number){
  // Only coalesce coincident copies (including the sin(2π) seam of Three
  // primitives). The actual input samples are never snapped or replaced.
  const quantum=extent*1e-9,center=bounds.getCenter(new T.Vector3());
  const mask=2**Math.ceil(Math.log2(points.length*2))-1;
  const slots=new Uint32Array(mask+1),next=new Uint32Array(points.length);
  const ids=new Uint32Array(points.length);
  for(let i=0;i<points.length;i++){
    const p=points[i];
    const hash=(Math.imul(Math.round((p.x-center.x)/quantum),73856093)^
      Math.imul(Math.round((p.y-center.y)/quantum),19349663)^
      Math.imul(Math.round((p.z-center.z)/quantum),83492791))&mask;
    let j=slots[hash]-1;
    while(j>=0&&points[j].distanceToSquared(p)>quantum*quantum)j=next[j]-1;
    if(j<0){next[i]=slots[hash];slots[hash]=i+1;j=i}
    ids[i]=j;
  }
  return ids;
}

function lift(edge:Edge,positions:T.Vector3[],normals:T.Vector3[],faces:Face[],work:T.Vector3[]){
  if(edge.second<0)return; // an open boundary must remain on its original line
  const first=faces[edge.first],second=faces[edge.second];
  if(first.normal.dot(second.normal)<.57)return;
  const na=normals[edge.a],nb=normals[edge.b],nc=normals[edge.otherA],nd=normals[edge.otherB];
  if(na.dot(nc)<.55||nb.dot(nd)<.55)return;
  const a=na===nc?na:work[0].addVectors(na,nc).normalize();
  const b=nb===nd?nb:work[1].addVectors(nb,nd).normalize();
  if(a.dot(b)<.4||a.dot(first.normal)<.46||b.dot(first.normal)<.46||
      a.dot(second.normal)<.46||b.dot(second.normal)<.46)return;
  const chord=work[2].subVectors(positions[edge.b],positions[edge.a]);
  const length=chord.length();
  // The normal component of a cubic PN edge at t=1/2. Removing the
  // tangential part prevents a short branch from sliding along a longer one.
  const height=(chord.dot(b)-chord.dot(a))*.115;
  const limit=Math.min(length*.1,.115*Math.min(first.twiceArea,second.twiceArea)/length);
  const axis=edge.offset.addVectors(a,b);
  const delta=clamp(height*axis.length()*.5,-limit,limit);
  axis.normalize().multiplyScalar(delta);
  first.reach=Math.max(first.reach,Math.abs(delta));
  second.reach=Math.max(second.reach,Math.abs(delta));
}

function separated(a:Face,b:Face,axis:T.Vector3,margin:number){
  const x=axis.dot(a.p[0]),y=axis.dot(a.p[1]),z=axis.dot(a.p[2]);
  const u=axis.dot(b.p[0]),v=axis.dot(b.p[1]),w=axis.dot(b.p[2]);
  const gap=Math.max(Math.min(x,y,z)-Math.max(u,v,w),Math.min(u,v,w)-Math.max(x,y,z));
  return gap>0&&gap*gap>margin*margin*axis.lengthSq();
}

// Each child is contained in its parent triangle expanded by the greatest
// incident midpoint displacement. Prove separation with conservative bounds.
// If a nearby unrelated sheet cannot be excluded, freeze both neighbourhoods.
function protect(faces:Face[],axis:"x"|"y"|"z"){
  const sweep=faces.slice().sort((a,b)=>a.box.min[axis]-b.box.min[axis]);
  const count=sweep.length;
  const u=axis==="x"?"y":"x",v=axis==="z"?"y":"z";
  // Keep the broad-phase scan in compact contiguous arrays. A long vessel
  // can have hundreds of triangles at nearly the same axial coordinate.
  const begin=new Float64Array(count),loU=new Float64Array(count),hiU=new Float64Array(count);
  const loV=new Float64Array(count),hiV=new Float64Array(count);
  for(let i=0;i<count;i++){
    const {min,max}=sweep[i].box;
    begin[i]=min[axis];loU[i]=min[u];hiU[i]=max[u];loV[i]=min[v];hiV[i]=max[v];
  }
  const side=new T.Vector3(),line=new T.Vector3(),cross=new T.Vector3();
  let checks=0,scans=0;
  for(let i=0;i<count;i++){
    const a=sweep[i],end=a.box.max[axis];
    const x=loU[i],y=loV[i],maxX=hiU[i],maxY=hiV[i];
    let j=i+1;
    for(;j<count&&begin[j]<=end;j++){
      if(loU[j]>maxX||hiU[j]<x||loV[j]>maxY||hiV[j]<y)continue;
      if(++checks>count*120)return false;
      const b=sweep[j],margin=a.reach+b.reach;
      if(!margin)continue;
      if(b.p.includes(a.p[0])||b.p.includes(a.p[1])||b.p.includes(a.p[2]))continue;
      if(separated(a,b,a.normal,margin)||separated(a,b,b.normal,margin))continue;
      let safe=false;
      for(let e=0;e<3&&!safe;e++){
        side.subVectors(a.p[(e+1)%3],a.p[e]);
        line.subVectors(b.p[(e+1)%3],b.p[e]);
        safe=separated(a,b,cross.crossVectors(side,a.normal),margin)||
          separated(a,b,cross.crossVectors(line,b.normal),margin);
        for(let f=0;f<3&&!safe;f++){
          line.subVectors(b.p[(f+1)%3],b.p[f]);
          safe=separated(a,b,cross.crossVectors(side,line),margin);
        }
      }
      if(safe)continue;
      for(const edge of a.edges)edge.offset.setScalar(0);
      for(const edge of b.edges)edge.offset.setScalar(0);
    }
    scans+=j-i-1;
    if(scans>count*1800)return false;
  }
  return true;
}

function interpolate(name:string,source:T.BufferAttribute|T.InterleavedBufferAttribute,
                     corners:Corner[],normals:T.Vector3[]){
  const width=source.itemSize;
  const Ctor=source.array.constructor as T.TypedArrayConstructor;
  const values=new Ctor((source.count+corners.length)*width);
  const out=new T.BufferAttribute(values,width,source.normalized);
  out.name=source.name;
  if("data" in source){
    for(let i=0;i<source.count;i++)for(let c=0;c<width;c++){
      values[i*width+c]=source.array[i*source.data.stride+source.offset+c];
    }
  }else{
    values.set(source.array);
    out.gpuType=source.gpuType;
  }
  const n=new T.Vector3();
  for(let i=0;i<corners.length;i++){
    const {a,b,edge}=corners[i],j=i+source.count;
    if(name==="position"){
      const p=edge.midpoint,d=edge.offset;
      out.setXYZ(j,p.x+d.x,p.y+d.y,p.z+d.z);
    }else if(name==="normal"){
      n.addVectors(normals[a],normals[b]);
      if(n.lengthSq()<1e-12)n.copy(normals[a]);
      n.normalize();
      out.setXYZ(j,n.x,n.y,n.z);
    }else{
      for(let c=0;c<width;c++){
        const value=(source.getComponent(a,c)+source.getComponent(b,c))*.5;
        out.setComponent(j,c,value);
      }
    }
  }
  return out;
}

function subdivide(source:T.BufferGeometry){
  const position=source.getAttribute("position"),normal=source.getAttribute("normal"),index=source.index;
  const count=index?.count??position?.count??0;
  if(!count||count%3!==0||count>3*maxFaces||!position||!normal||position.itemSize!==3||normal.itemSize!==3||
      position.count>3*maxFaces||!(position.array instanceof Float32Array||position.array instanceof Float64Array)||
      source.drawRange.start!==0||source.drawRange.count<count||
      Object.keys(source.morphAttributes).length||source.attributes.skinIndex||source.attributes.skinWeight||
      Object.values(source.attributes).some(a=>a.count!==position.count||a instanceof T.Float16BufferAttribute||
        a instanceof T.InstancedBufferAttribute)||source.groups.some(g=>g.start%3||g.count%3||g.start+g.count>count))return;
  const size=position.count,points:T.Vector3[]=[],normals:T.Vector3[]=[];
  const bounds=new T.Box3();
  for(let i=0;i<size;i++){
    const p=new T.Vector3().fromBufferAttribute(position,i),n=new T.Vector3().fromBufferAttribute(normal,i);
    if(!Number.isFinite(p.lengthSq())||!Number.isFinite(n.lengthSq())||n.lengthSq()<1e-12)return;
    points.push(p);normals.push(n.normalize());bounds.expandByPoint(p);
  }
  const span=bounds.getSize(new T.Vector3()),extent=Math.max(span.x,span.y,span.z);
  if(!(extent>0))return;
  const canonicalId=canonical(points,bounds,extent);
  const welded=points.map((_,i)=>points[canonicalId[i]]);
  const physical=new Map<number,Edge>(),attribute=new Map<number,number>();
  const corners:Corner[]=[],faces:Face[]=[];
  const output=new Uint32Array(count*4);
  const e1=new T.Vector3(),e2=new T.Vector3();
  function midpoint(a:number,b:number,id:number){
    const x=canonicalId[a],y=canonicalId[b];
    const key=Math.min(x,y)*size+Math.max(x,y);
    let edge=physical.get(key);
    if(!edge){
      edge={a,b,otherA:-1,otherB:-1,first:id,second:-1,
        midpoint:new T.Vector3().addVectors(welded[a],welded[b]).multiplyScalar(.5),offset:new T.Vector3()};
      physical.set(key,edge);
    }else{
      if(edge.second>=0||canonicalId[edge.a]!==y)return -1;
      edge.second=id;edge.otherA=b;edge.otherB=a;
    }
    faces[id].edges.push(edge);
    const chart=Math.min(a,b)*size+Math.max(a,b);
    let result=attribute.get(chart);
    if(result===undefined){
      result=size+corners.length;
      attribute.set(chart,result);
      corners.push({a,b,edge});
    }
    return result;
  }
  for(let i=0;i<count;i+=3){
    const a=index?index.getX(i):i,b=index?index.getX(i+1):i+1,c=index?index.getX(i+2):i+2;
    const p=[welded[a],welded[b],welded[c]];
    if(!p[0]||!p[1]||!p[2])return;
    const n=new T.Vector3().crossVectors(e1.subVectors(p[1],p[0]),e2.subVectors(p[2],p[0]));
    const twiceArea=n.length();
    if(!(twiceArea>0))return;
    const id=faces.length;
    faces.push({p,normal:n.divideScalar(twiceArea),twiceArea,box:new T.Box3().setFromPoints(p),edges:[],reach:0});
    const ab=midpoint(a,b,id),bc=midpoint(b,c,id),ca=midpoint(c,a,id);
    if(ab<0||bc<0||ca<0)return;
    output.set([a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca],i*4);
  }
  const work=[e1,e2,new T.Vector3()];
  for(const edge of physical.values())lift(edge,welded,normals,faces,work);
  for(const face of faces)face.box.expandByScalar(face.reach);
  if(!protect(faces,axes[span.x===extent?0:span.y===extent?1:2]))return;

  const result=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(source.attributes)){
    result.setAttribute(name,interpolate(name,attr,corners,normals));
  }
  const p=result.attributes.position;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  // Recheck actual typed output. A large coordinate offset plus very small
  // triangles can make theoretically distinct samples coincide in Float32.
  for(let i=0;i<output.length;i+=3){
    a.fromBufferAttribute(p,output[i]);
    b.fromBufferAttribute(p,output[i+1]).sub(a);
    c.fromBufferAttribute(p,output[i+2]).sub(a);
    const parent=faces[Math.floor(i/12)];
    if(!(b.cross(c).dot(parent.normal)>parent.twiceArea*.025))return;
  }
  result.setIndex(new T.BufferAttribute(p.count<=65535?new Uint16Array(output):output,1));
  for(const g of source.groups)result.addGroup(4*g.start,4*g.count,g.materialIndex);
  result.name=source.name;
  return result;
}

/** Optional local-space display copy for a limited number of close-up parts.
 * Keep the original geometry for clipping, measurement and saved landmarks.
 * Unsupported input or any unsafe refinement returns undefined.
 */
export function refineSurface(source:T.BufferGeometry):T.BufferGeometry|undefined{
  const first=subdivide(source);
  if(!first)return;
  if(first.index!.count>1800*12)return first;
  const second=subdivide(first);
  if(!second)return first;
  first.dispose();
  return second;
}
