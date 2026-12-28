import fs from "node:fs";
import * as T from "three";
import {mergeVertices} from "three/addons/utils/BufferGeometryUtils.js";
export const credit="BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";
const digits=v=>Math.round(v*100)/100;
export function meshFromThree(geometry){
  const raw=geometry.clone();
  raw.deleteAttribute("normal");raw.deleteAttribute("uv");raw.deleteAttribute("color");
  const g=mergeVertices(raw,1e-4);
  g.computeVertexNormals();
  const mesh={p:g.getAttribute("position").array,n:g.getAttribute("normal").array,t:g.index.array};
  raw.dispose();g.dispose();
  return mesh;
}
export function merge(geos){
  const vertices=geos.reduce((n,g)=>n+g.p.length/3,0),length=geos.reduce((n,g)=>n+g.t.length,0);
  const p=new Float32Array(vertices*3),n=new Float32Array(vertices*3),t=vertices>65534?new Uint32Array(length):new Uint16Array(length);
  let vertex=0,index=0;
  for(const g of geos){
    p.set(g.p,vertex*3);n.set(g.n,vertex*3);
    for(let i=0;i<g.t.length;i++)t[index++]=g.t[i]+vertex;
    vertex+=g.p.length/3;
  }
  return {p,n,t};
}
export function readOBJ(file){
  const coords=[],normals=[],faces=[];
  for(const line of fs.readFileSync(file,"utf8").split(/\r?\n/)){
    if(line.startsWith("v ")||line.startsWith("vn ")){
      const [x,y,z]=line.slice(line.indexOf(" ")+1).trim().split(/\s+/).map(Number);
      // Source is Z-up, negative Y anterior. This is a proper rotation.
      (line[1]==="n"?normals:coords).push(x,z,-y);
    }else if(line.startsWith("f ")){
      const poly=line.slice(2).trim().split(/\s+/).map(i=>parseInt(i,10)-1);
      for(let i=1;i+1<poly.length;i++)faces.push(poly[0],poly[i],poly[i+1]);
    }
  }
  if(!coords.length||!faces.length||coords.length!==normals.length||!coords.every(Number.isFinite)||!normals.every(Number.isFinite)||!faces.every(i=>i>=0&&i*3<coords.length))throw new Error("Malformed "+file);
  return {p:new Float32Array(coords),n:new Float32Array(normals),t:new Uint32Array(faces)};
}
export function bounds(parts){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const {p} of parts)for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++){
    lo[j]=Math.min(lo[j],p[i+j]);hi[j]=Math.max(hi[j],p[i+j]);
  }
  const center=lo.map((v,i)=>(v+hi[i])/2),size=lo.map((v,i)=>hi[i]-v);
  return {lo,hi,center,size};
}
export function describe(g){
  const {lo,hi,center,size}=bounds([g]);
  const {p,n}=g,near=[...center];let best=Infinity;
  // Select a real surface point near the projected centre, not the empty
  // centre of a crescent or the midpoint between two mesh components.
  for(let i=0;i<p.length;i+=3){
    const dx=(p[i]-center[0])/(size[0]||1),dy=(p[i+1]-center[1])/(size[1]||1),dz=(hi[2]-p[i+2])/(size[2]||1);
    const d=dx*dx+dy*dy+.22*dz*dz+.035*(1-n[i+2]);
    if(d<best){best=d;near[0]=p[i];near[1]=p[i+1];near[2]=p[i+2]}
  }
  if(!p.length||!g.t.length||!lo.concat(hi).every(Number.isFinite))throw new Error("Invalid mesh "+g.id);
  Object.assign(g,{lo,hi,center:center.map(digits),size:size.map(digits),point:near.map(digits)});
}
export function project(parts,dir,res,margin=.045,rot=0){
  const w=new T.Vector3(...dir).normalize();
  const u=new T.Vector3(Math.abs(w.y)>.99?1:0,Math.abs(w.y)>.99?0:1,0).cross(w).normalize().applyAxisAngle(w,rot);
  const v=new T.Vector3().crossVectors(w,u).negate();
  const views=[];let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const g of parts){
    const {p}=g, xyz=new Float32Array(p.length);
    for(let i=0;i<p.length;i+=3){
      const x=p[i]*u.x+p[i+1]*u.y+p[i+2]*u.z,y=p[i]*v.x+p[i+1]*v.y+p[i+2]*v.z;
      xyz[i]=x;xyz[i+1]=y;xyz[i+2]=p[i]*w.x+p[i+1]*w.y+p[i+2]*w.z;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    views.push({g,xyz});
  }
  const scale=res*(1-2*margin)/Math.max(x1-x0,y1-y0,.01),ox=res*.5-scale*(x1+x0)*.5,oy=res*.5-scale*(y1+y0)*.5;
  for(const view of views){
    const a=view.xyz;
    for(let i=0;i<a.length;i+=3){a[i]=a[i]*scale+ox;a[i+1]=a[i+1]*scale+oy}
  }
  return {views,u,v,w,scale};
}
// Orthographic triangle rasterizer for offline ambient occlusion and posters.
// All thumbnails are projections of the same inspectable geometry.
export function depthMap(views,res,rgba){
  const z=new Float32Array(res*res).fill(-1e6);
  for(const {g,xyz:a,colors} of views){
    const t=g.t;
    for(let i=0;i<t.length;i+=3){
      const ia=t[i]*3,ib=t[i+1]*3,ic=t[i+2]*3;
      const x=a[ia],y=a[ia+1],x1=a[ib],y1=a[ib+1],x2=a[ic],y2=a[ic+1];
      const dx=x1-x,dy=y1-y,ex=x2-x,ey=y2-y,area=dx*ey-dy*ex;
      if(Math.abs(area)<1e-7)continue;
      const minX=Math.max(0,Math.ceil(Math.min(x,x1,x2))),minY=Math.max(0,Math.ceil(Math.min(y,y1,y2)));
      const maxX=Math.min(res-1,Math.floor(Math.max(x,x1,x2))),maxY=Math.min(res-1,Math.floor(Math.max(y,y1,y2)));
      for(let py=minY;py<=maxY;py++)for(let px=minX;px<=maxX;px++){
        const b=((px-x)*ey-(py-y)*ex)/area,c=((py-y)*dx-(px-x)*dy)/area,r=1-b-c;
        if(b<-.00001||c<-.00001||r<-.00001)continue;
        const d=r*a[ia+2]+b*a[ib+2]+c*a[ic+2],k=py*res+px;
        if(d<=z[k])continue;
        z[k]=d;
        if(rgba){
          for(let j=0;j<3;j++)rgba[4*k+j]=Math.min(255,Math.max(0,r*colors[ia+j]+b*colors[ib+j]+c*colors[ic+j]));
          rgba[4*k+3]=255;
        }
      }
    }
  }
  return z;
}
export function bake(parts,samples=18){
  const acc=parts.map(g=>new Float32Array(g.p.length/3)),sum=acc.map(a=>new Float32Array(a.length));
  const res=768;
  for(let i=0;i<samples;i++){
    const y=1-2*(i+.5)/samples,r=Math.sqrt(1-y*y),t=i*Math.PI*(Math.sqrt(5)-1);
    const {w,scale,views}=project(parts,[r*Math.sin(t),y,r*Math.cos(t)],res,.01);
    const z=depthMap(views,res);
    for(let j=0;j<views.length;j++){
      const {g,xyz:a}=views[j],n=g.n,weight=sum[j],vis=acc[j];
      for(let k=0,m=0;k<a.length;k+=3,m++){
        const cosine=n[k]*w.x+n[k+1]*w.y+n[k+2]*w.z;
        if(cosine<=0)continue;
        weight[m]+=cosine;
        const d=(z[Math.round(a[k+1])*res+Math.round(a[k])]-a[k+2])*scale;
        if(d<1.4/Math.max(.2,cosine))vis[m]+=cosine;
      }
    }
  }
  for(let j=0;j<parts.length;j++){
    const g=parts[j],a=acc[j],t=g.t;
    for(let k=0;k<a.length;k++)a[k]=sum[j][k]?a[k]/sum[j][k]:1;
    const out=new Float32Array(a.length),count=new Uint16Array(a.length);
    for(let i=0;i<t.length;i+=3)for(let j=0;j<3;j++){
      const p=t[i+j];out[p]+=a[t[i+(j+1)%3]]+a[t[i+(j+2)%3]];count[p]+=2;
    }
    g.ao=Uint8Array.from(a,(v,k)=>Math.round(255*(.38+.62*(v*.45+.55*(count[k]?out[k]/count[k]:v)))));
  }
}
export function glb(parts,notice=credit){
  const bin=[],doc={asset:{version:"2.0",generator:"ANATOMIA offline atlas",copyright:notice},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],buffers:[],bufferViews:[],accessors:[]};
  let length=0;
  function accessor(data,componentType,type,target,ext={}){
    const bufferView=doc.bufferViews.length;
    doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:data.byteLength,target});
    const packed=Buffer.alloc(Math.ceil(data.byteLength/4)*4);
    Buffer.from(data.buffer,data.byteOffset,data.byteLength).copy(packed);bin.push(packed);length+=packed.length;
    const count=data.length/({SCALAR:1,VEC3:3,VEC4:4}[type]);
    return doc.accessors.push({bufferView,componentType,count,type,...ext})-1;
  }
  for(const g of parts){
    const {p,n,t,ao}=g,channels=new Uint8Array(4*p.length/3);
    for(let i=0;i<channels.length/4;i++){
      const value=ao?.[i]??255;channels.fill(value,i*4,i*4+3);channels[4*i+3]=255;
    }
    const attributes={POSITION:accessor(p,5126,"VEC3",34962,{min:g.lo,max:g.hi}),NORMAL:accessor(n,5126,"VEC3",34962),COLOR_0:accessor(channels,5121,"VEC4",34962,{normalized:true})};
    const indices=accessor(t,t.BYTES_PER_ELEMENT===2?5123:5125,"SCALAR",34963);
    const baseColorFactor=[...new T.Color(g.color).toArray(),1];
    const material=doc.materials.push({name:g.id,pbrMetallicRoughness:{baseColorFactor,metallicFactor:0,roughnessFactor:.63},doubleSided:true})-1;
    doc.scenes[0].nodes.push(doc.nodes.length);
    doc.nodes.push({mesh:doc.meshes.length,name:g.id,extras:{partId:g.id,zh:g.name,en:g.en,source:g.source}});
    doc.meshes.push({name:g.id,primitives:[{attributes,indices,material}]});
  }
  doc.buffers.push({byteLength:length});
  const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-json.length%4)%4,32);
  const header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  header.write("glTF");header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+pad.length+length,8);header.writeUInt32LE(json.length+pad.length,12);header.write("JSON",16);
  chunk.writeUInt32LE(length,0);chunk.write("BIN\0",4);
  return Buffer.concat([header,json,pad,chunk,...bin]);
}
