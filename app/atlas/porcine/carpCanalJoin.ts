import * as T from "three";

// v4 step on a complete single-side lateral line *after*
// the appearance charts and the original 1,843 vertices were split.
// Keep every pore and pick index fixed, including the 32 recesses.
// Connect the buried tube to each pore instead of overlapping end caps.
const duct=499,step=42,stations=32,V=T.Vector3;
export function joinCanal(g:T.BufferGeometry){
 const {position:p,normal:n,carpSeed:seed}=g.attributes,I=g.index;
 if(!(p instanceof T.BufferAttribute)||!(n instanceof T.BufferAttribute)||!I||
    p.itemSize!==3||n.itemSize!==3||p.count!==duct+stations*step||n.count!==p.count||
    I.count!==3554*3||g.groups.length||g.drawRange.start||g.drawRange.count<I.count)return false;
 const first=duct,last=duct+(stations-1)*step;
 const side=Math.sign(p.getZ(first+41)-p.getZ(first));
 if(!side||Math.abs(p.getZ(first+41)-p.getZ(first))<.8||p.getX(last)<p.getX(first)+150)return false;
 const get=(i:number)=>new V().fromBufferAttribute(p,i);
 const centers:T.Vector3[]=[],open=new Set<number>();
 const starts:number[]=[];
 for(let j=0;j<stations;j++){
  const b=duct+j*step,f=3*(994+j*80);
  if((p.getZ(b+41)-p.getZ(b))*side<.8)return false;
  for(let k=0;k<8;k++){
   if(I.getX(f+3*k)!==b||I.getX(f+3*k+1)!==b+1+(k+1)%8||I.getX(f+3*k+2)!==b+1+k)return false;
  }
  // Two seven-sided rings bracket each buried opening. Retain the
  // seven spare rings at intervals between consecutive pore sites.
  const left=Math.floor(j*69/31);
  const center=get(b).lerp(get(b+41),.04),span=.44;
  centers[left]=center.clone();centers[left].x-=span;
  centers[left+1]=center.clone();centers[left+1].x+=span;
  if(left>1&&!centers[left-1])centers[left-1]=centers[left-2].clone().lerp(centers[left],.5);
  starts.push(1+left*7);open.add(left);
 }
 const pos=p.clone(),indices:number[]=[];
 for(let i=0;i<71;i++){
  if(i&&!(centers[i].x>centers[i-1].x+.1))return false;
  const first=1+i*7,center=centers[i],axis=new V();
  for(let k=0;k<7;k++)axis.add(get(first+k));
  axis.multiplyScalar(1/7);
  for(let k=0;k<7;k++){
   const v=get(first+k).sub(axis).multiplyScalar(-side).add(center);
   pos.setXYZ(first+k,v.x,v.y,v.z);
  }
 }
 pos.setXYZ(0,centers[0].x-.071,centers[0].y,centers[0].z);
 pos.setXYZ(498,centers[70].x+.071,centers[70].y,centers[70].z);
 for(let f=0;f<994;f++){
  const q=f-7,i=Math.floor(q/14),k=Math.floor((q%14)/2);
  if(open.has(i)&&k>=2&&k<5)continue;
  indices.push(I.getX(f*3),I.getX(f*3+1),I.getX(f*3+2));
 }
 const v=(i:number)=>new V().fromBufferAttribute(pos,i);
 for(let j=0;j<stations;j++){
  const b=duct+j*step,l=starts[j],r=l+7;
  // Use the directed border of the three omitted quads. The opposite
  // directed loop on the pore foot is its eight original fan edges.
  const frame=[l+2,l+3,l+4,l+5,r+5,r+4,r+3,r+2];
  const pore=(i:number)=>b+1+(i+3)%8;
  for(let k=0;k<8;k++){
   const a=frame[k],x=frame[(k+1)%8],y=pore(k+1),d=pore(k);
   if(k===1){
    // Reuse the old root pole inside a single transition quad. This
    // retains all attribute and marker indices without a loose vertex.
    const m=v(a).add(v(x)).add(v(y)).add(v(d)).multiplyScalar(.25);
    pos.setXYZ(b,m.x,m.y,m.z);
    indices.push(a,x,b,x,y,b,y,d,b,d,a,b);
   }else if(v(a).distanceToSquared(v(y))<v(x).distanceToSquared(v(d))){
    indices.push(a,x,y,a,y,d);
   }else indices.push(a,x,d,x,y,d);
  }
  const f=3*(994+j*80);
  for(let k=24;k<240;k++)indices.push(I.getX(f+k));
 }
 if(indices.length!==3682*3)return false;
 const shell=new T.BufferGeometry();
 shell.setAttribute("position",pos);shell.setIndex(indices);shell.computeVertexNormals();
 const normal=shell.attributes.normal;
 for(let i=0;i<p.count;i++){
  if(i>=duct&&(i-duct)%step>8)continue;
  n.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));
  if(seed)seed.setXYZ(i,n.getX(i),n.getY(i),n.getZ(i));
 }
 n.needsUpdate=true;if(seed)seed.needsUpdate=true;
 g.setAttribute("position",pos);g.setIndex(shell.index);
 g.computeBoundingBox();g.computeBoundingSphere();
 shell.dispose();
 return true;
}
