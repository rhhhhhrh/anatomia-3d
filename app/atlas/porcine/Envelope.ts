import * as T from "three";

const V=T.Vector3;
type Vec=[number,number,number];
export type Joint=[number,number,number,number];
const sat=(n:number)=>Math.max(0,Math.min(1,n));

// Signed distance samples live in an individual glove's rest frame.
// Each capsule updates only its own box. The surface and the creases
// are continuous across finger joints, webs and the transition to the wrist.
export class Envelope{
 private field:Float32Array;
 private cols:number;
 private rows:number;
 private slices:number;
 private plane:number;
 constructor(private lo:Vec,hi:Vec,private h:number){
  this.cols=Math.ceil((hi[0]-lo[0])/h)+1;
  this.rows=Math.ceil((hi[1]-lo[1])/h)+1;
  this.slices=Math.ceil((hi[2]-lo[2])/h)+1;
  this.plane=this.cols*this.rows;
  this.field=new Float32Array(this.plane*this.slices).fill(80);
 }
 stroke(a:Joint,b:Joint,join:number,axes:Vec=[1,1,1]){
  const {lo,h,field,plane,cols,rows}=this;
  const [mx,my,mz]=axes;
  const r=Math.max(a[3],b[3])+join+Math.max(4,2*h);
  const start=(k:number)=>Math.max(0,Math.floor((Math.min(a[k],b[k])-r*axes[k]-lo[k])/h));
  const end=(k:number,n:number)=>Math.min(n-1,Math.ceil((Math.max(a[k],b[k])+r*axes[k]-lo[k])/h));
  const i0=start(0),j0=start(1),k0=start(2),i1=end(0,cols),j1=end(1,rows),k1=end(2,this.slices);
  const dx=(b[0]-a[0])/mx,dy=(b[1]-a[1])/my,dz=(b[2]-a[2])/mz;
  const inv=1/Math.max(.0001,dx*dx+dy*dy+dz*dz),dr=b[3]-a[3];
  const scale=Math.min(mx,my,mz);
  for(let k=k0;k<=k1;k++){
   const z=(lo[2]+k*h-a[2])/mz;
   for(let j=j0;j<=j1;j++){
    const y=(lo[1]+j*h-a[1])/my;
    let idx=k*plane+j*cols+i0;
    for(let i=i0;i<=i1;i++,idx++){
     const x=(lo[0]+i*h-a[0])/mx;
     const t=sat((x*dx+y*dy+z*dz)*inv);
     const u=x-dx*t,v=y-dy*t,w=z-dz*t;
     const d=(Math.sqrt(u*u+v*v+w*w)-(a[3]+t*dr))*scale;
     const prior=field[idx];
     const l=Math.max(0,join-Math.abs(prior-d));
     field[idx]=Math.min(prior,d)-l*l/(4*join);
    }
   }
  }
 }
 oval(center:Vec,radii:Vec,join=4){
  const r=Math.max(...radii),s:Joint=[...center,r];
  this.stroke(s,s,join,[radii[0]/r,radii[1]/r,radii[2]/r]);
 }
 chain(points:Joint[],join=2.4,axes:Vec=[1,1,1]){
  for(let i=1;i<points.length;i++)this.stroke(points[i-1],points[i],join,axes);
 }
 // Surface nets. A dual vertex is shared among every face of a cell.
 // Its position averages all the intersections with the twelve edges.
 mesh(wrinkle:(x:number,y:number,z:number,n:T.Vector3)=>number){
  const {cols:n,rows:m,plane:p,slices:l,field:f,lo,h}=this;
  const offset=[0,1,n,n+1,p,p+1,p+n,p+n+1];
  const vertex=new Int32Array(f.length).fill(-1);
  const pts:number[]=[],idx:number[]=[],shades:number[]=[];
  const axes=[1,n,p];
  const normal=new V();
  const edge:number[]=[];
  for(let i=0;i<8;i++)for(let j=1;j<=4;j*=2)if(!(i&j))edge.push(i,i+j);
  const signs=new Int16Array(8);
  const probe=(x:number,y:number,z:number)=>{
   if(x<0||x>n-1||y<0||y>m-1||z<0||z>l-1)return 32;
   return f[Math.round(x)+n*Math.round(y)+p*Math.round(z)];
  };
  for(let k=0;k<l-1;k++)for(let j=0;j<m-1;j++){
   let q=k*p+j*n;
   for(let i=0;i<n-1;i++,q++){
    if(Math.abs(f[q])>h*3.4)continue;
    const s=f[q]<0?1:0;let count=0;
    for(let a=0;a<8;a++)count+=(signs[a]=f[q+offset[a]]<0?1:0);
    if(!count||count===8)continue;
    let x=0,y=0,z=0,c=0;
    normal.set(0,0,0);
    for(let a=0;a<edge.length;a+=2){
     const v=edge[a],w=edge[a+1],d0=f[q+offset[v]],d1=f[q+offset[w]];
     const bit=w-v,d=d1-d0;
     if(bit===1)normal.x+=d;else if(bit===2)normal.y+=d;else normal.z+=d;
     if(signs[v]===signs[w])continue;
     const t=-d0/d;
     x+=(v&1)+(bit===1?t:0);y+=((v>>1)&1)+(bit===2?t:0);z+=((v>>2)&1)+(bit===4?t:0);c++;
    }
    x=i+x/c;y=j+y/c;z=k+z/c;
    normal.normalize();
    let cavity=0;
    for(const distance of [3.5,7,13,22]){
     const d=distance/h;
     cavity+=sat(1-probe(x+normal.x*d,y+normal.y*d,z+normal.z*d)/distance);
    }
    const a=lo[0]+x*h,b=lo[1]+y*h,r=lo[2]+z*h;
    const fold=wrinkle(a,b,r,normal);
    const crease=sat(-fold*1.2);
    const ao=Math.max(.33,1-.135*cavity-.15*crease);
    shades.push(ao*.98,ao,ao*1.01);
    vertex[q]=pts.length/3;
    pts.push(a+normal.x*fold,b+normal.y*fold,r+normal.z*fold);
    for(let axis=0;axis<3;axis++){
     if(signs[1<<axis]===s)continue;
     const x=axes[(axis+1)%3],y=axes[(axis+2)%3];
     const v0=vertex[q],v1=vertex[q-x],v2=vertex[q-x-y],v3=vertex[q-y];
     if(v1<0||v2<0||v3<0)continue;
     if(s)idx.push(v0,v1,v2,v0,v2,v3);
     else idx.push(v0,v3,v2,v0,v2,v1);
    }
   }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  g.setAttribute("color",new T.Float32BufferAttribute(shades,3));
  g.setIndex(idx);
  g.computeVertexNormals();g.computeBoundingSphere();
  return g;
 }
}
