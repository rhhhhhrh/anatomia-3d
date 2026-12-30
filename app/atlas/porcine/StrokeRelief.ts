import * as T from "three";

// During a local stroke the tool depresses a narrow strip of the *actual*
// contacted surface. This is deliberately reversible. The nine clipping
// planes and the material exposed by them are committed only on release.
const V=T.Vector3,clamp=T.MathUtils.clamp;
const maxExtra=24576,limit=145000;
const finite=(v:T.Vector3)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
type Field={origin:T.Vector3;along:T.Vector3;across:T.Vector3;towards:T.Vector3;
  length:number;radius:number;reach:number;depth:number;bow:number};

function field(a:T.Vector3,b:T.Vector3,m:T.Vector3,eye:T.Vector3,width:number,depth:number):Field|undefined{
 if(!finite(a)||!finite(b)||!finite(eye)||!finite(m)||!Number.isFinite(width+depth))return;
 const length=a.distanceTo(b);
 if(!(length>1e-6)||!Number.isFinite(length))return;
 const along=b.clone().sub(a).normalize();
 const middle=a.clone().lerp(b,.5);
 const towards=eye.clone().sub(middle).normalize();
 if(Math.abs(towards.dot(along))>.9)return;
 const across=new V().crossVectors(towards,along).normalize();
 if(across.lengthSq()<.99)return;
 towards.crossVectors(along,across).normalize();
 const bow=m.clone().sub(middle).dot(towards);
 if(!Number.isFinite(bow)||Math.abs(bow)>length*.38)return;
 const radius=length*(.044+.0034*clamp(width,3,24));
 // Smooth finite support in depth so the underside of a convex shell
 // and geometry not belonging to this member don't move with the stroke.
 const reach=Math.max(radius*2.25,length*.12);
 const drop=radius*(.21+.215*Math.sqrt(clamp(depth,2,100)*.01));
 return {origin:a.clone(),along,across,towards,length,radius,reach,depth:drop,bow};
}

type Channel={name:string;dim:number;output:T.BufferAttribute;values:Float32Array};
type DrawMesh=T.Mesh<T.BufferGeometry>;
const indexOf=(g:T.BufferGeometry)=>g.index?.count??g.attributes.position.count;

class TraceSurface{
 readonly model=new T.BufferGeometry();
 private channels:Channel[]=[];
 private coords:Float32Array;
 private indices:Uint32Array;
 private vertexCount=0;
 private write=0;
 private readonly sourceCount:number;
 private readonly existing:number;
 private previous?:T.BufferGeometry;
 private maxZ=1;
 private minZ=-1;
 constructor(readonly mesh:DrawMesh,readonly source:T.BufferGeometry){
  this.sourceCount=source.attributes.position.count;
  this.existing=indexOf(source);
  const capacity=this.sourceCount+maxExtra;
  this.coords=new Float32Array(capacity*3);
  this.indices=new Uint32Array(this.existing+maxExtra*3);
  this.model.setIndex(new T.BufferAttribute(this.indices,1).setUsage(T.DynamicDrawUsage));
  for(const [name,attr] of Object.entries(source.attributes)){
   const dim=attr.itemSize;
   const values=new Float32Array(capacity*dim);
   const output=new T.BufferAttribute(values,dim).setUsage(T.DynamicDrawUsage);
   this.channels.push({name,dim,output,values});
   this.model.setAttribute(name,output);
  }
  this.model.name="live-pressure-groove";
 }

 // Reuse one vertex/index allocation for the entire gesture. Refine only
 // faces meeting the narrow band; split the longest projected edge first.
 // Subdivision interpolates all native attributes, including material-space
 // coordinates, so pigment remains fixed outside the compressed area.
 private triangle(a:number,b:number,c:number,level:number):boolean{
  const q=this.coords,u=3*a,v=3*b,w=3*c;
  const ax=q[u],ay=q[u+1],az=q[u+2],bx=q[v],by=q[v+1],bz=q[v+2],cx=q[w],cy=q[w+1],cz=q[w+2];
  if(level>0&&Math.max(ax,bx,cx)>0&&Math.min(ax,bx,cx)<1&&Math.max(ay,by,cy)>-1&&Math.min(ay,by,cy)<1
   &&Math.max(az,bz,cz)>this.minZ&&Math.min(az,bz,cz)<this.maxZ){
   const ab=(ax-bx)**2*4+(ay-by)**2+(az-bz)**2*.3;
   const bc=(bx-cx)**2*4+(by-cy)**2+(bz-cz)**2*.3;
   const ca=(cx-ax)**2*4+(cy-ay)**2+(cz-az)**2*.3;
   if(Math.max(ab,bc,ca)>.038){
    if(bc>ab&&bc>=ca){const tmp=a;a=b;b=c;c=tmp}
    else if(ca>ab&&ca>bc){const tmp=c;c=b;b=a;a=tmp}
    const next=this.vertexCount++;
    if(next>=this.sourceCount+maxExtra)return false;
    for(let j=0;j<3;j++)q[3*next+j]=(q[a*3+j]+q[b*3+j])*.5;
    for(const {values:attr,dim:n} of this.channels){
     for(let j=0;j<n;j++)attr[next*n+j]=(attr[a*n+j]+attr[b*n+j])*.5;
    }
    return this.triangle(a,next,c,level-1)&&this.triangle(next,b,c,level-1);
   }
  }
  const p=this.write;
  this.indices[p]=a;this.indices[p+1]=b;this.indices[p+2]=c;this.write+=3;
  return true;
 }

 render(f:Field){
  const {along,across,towards,radius,origin,length,reach,bow,depth}=f;
  const input=this.mesh.geometry;
  const n=this.sourceCount,q=this.coords;
  if(input.attributes.position.count!==n)return false;
  for(const {values,name,dim} of this.channels){
   const attr=input.attributes[name];
   if(!attr||attr.count!==n||attr.itemSize!==dim)return false;
   if(attr instanceof T.BufferAttribute&&!attr.normalized)values.set(attr.array);
   else for(let i=0;i<n;i++)for(let k=0;k<dim;k++)values[dim*i+k]=attr.getComponent(i,k);
  }
  const p=this.source.attributes.position;
  // Evaluate support before deformation. Existing pressure still moves
  // the output positions, but cannot shift the native stroke sideways.
  this.maxZ=1+Math.max(0,bow/reach);
  this.minZ=-1+Math.min(0,bow/reach);
  const xyz=p instanceof T.BufferAttribute&&!p.normalized&&p.itemSize===3&&p.array instanceof Float32Array?p.array:undefined;
  for(let i=0;i<n;i++){
   const a=(xyz?xyz[3*i]:p.getX(i))-origin.x;
   const b=(xyz?xyz[3*i+1]:p.getY(i))-origin.y;
   const c=(xyz?xyz[3*i+2]:p.getZ(i))-origin.z;
   q[3*i]=(a*along.x+b*along.y+c*along.z)/length;
   q[3*i+1]=(a*across.x+b*across.y+c*across.z)/radius;
   q[3*i+2]=(a*towards.x+b*towards.y+c*towards.z)/reach;
  }
  this.vertexCount=n;this.write=0;
  const faces=this.source.index?.array;
  for(let i=0;i<this.existing;i+=3){
   const a=faces?faces[i]:i,b=faces?faces[i+1]:i+1,c=faces?faces[i+2]:i+2;
   // Reject only a face wholly outside one side of the narrow strip.
   // A face spanning the stroke still enters the original refinement,
   // even if none of its three vertices lies inside the field.
   const ay=q[3*a+1],by=q[3*b+1],cy=q[3*c+1];
   if((ay<=-1&&by<=-1&&cy<=-1)||(ay>=1&&by>=1&&cy>=1)){
    const u=this.write;
    this.indices[u]=a;this.indices[u+1]=b;this.indices[u+2]=c;this.write+=3;
   }else if(!this.triangle(a,b,c,13))return false;
  }
  const {position:out,normal, color}=this.model.attributes;
  const axis=towards;
  // y is the transverse coordinate, z the distance from an arched
  // centreline. The side lobes rise slightly as the center moves in.
  // The inverse transpose of I + axis ⊗ grad h gives the visible normal.
  let peak=0;
  for(let i=0;i<this.vertexCount;i++){
   const x=q[i*3],y=q[i*3+1];
   if(x<=0||x>=1||Math.abs(y)>=1)continue;
   const t=4*x*(1-x),z=q[i*3+2]-t*bow/reach;
   if(Math.abs(z)>=1)continue;
   const ny=1-y*y,nz=1-z*z;
   const ny2=ny*ny,ny4=ny2*ny2,nz3=nz*nz*nz;
   const stripe=ny4*ny*(1-8*y*y);
   const envelope=t*t*nz3;
   const weight=stripe*envelope;
   peak=Math.max(peak,weight);
   const h=-depth*weight;
   out.setXYZ(i,out.getX(i)+h*axis.x,out.getY(i)+h*axis.y,out.getZ(i)+h*axis.z);
   const dw=depth*stripe*t*t*6*z*nz*nz/reach;
   const du=(-2*depth*t*stripe*nz3-bow*dw)*4*(1-2*x)/length;
   const dv=-depth*envelope*2*y*ny4*(48*y*y-13)/radius;
   const nx=normal.getX(i),my=normal.getY(i),mz=normal.getZ(i);
   const k=(nx*axis.x+my*axis.y+mz*axis.z)/(1+dw);
   const u=nx-k*(along.x*du+across.x*dv+axis.x*dw);
   const v=my-k*(along.y*du+across.y*dv+axis.y*dw);
   const w=mz-k*(along.z*du+across.z*dv+axis.z*dw);
   const inv=1/(Math.sqrt(u*u+v*v+w*w)||1);
   normal.setXYZ(i,u*inv,v*inv,w*inv);
   if(color&&color.itemSize>=3){
    const k=Math.max(0,weight);
    color.setXYZ(i,color.getX(i)*(1-.54*k),color.getY(i)*(1-.65*k),color.getZ(i)*(1-.61*k));
   }
  }
  if(peak<.045)return false;
  for(const {output,dim} of this.channels){
   output.clearUpdateRanges();output.addUpdateRange(0,dim*this.vertexCount);output.needsUpdate=true;
  }
  this.model.index!.clearUpdateRanges();this.model.index!.addUpdateRange(0,this.write);
  this.model.index!.needsUpdate=true;
  this.model.setDrawRange(0,this.write);
  this.model.boundingSphere=input.boundingSphere?.clone()??null;
  if(this.model.boundingSphere)this.model.boundingSphere.radius+=depth;
  this.previous=input;
  this.mesh.geometry=this.model;return true;
 }
 restore(){
  if(this.previous&&this.mesh.geometry===this.model)this.mesh.geometry=this.previous;
  this.previous=undefined;
 }
 dispose(){this.restore();this.model.dispose()}
}

type ContactLayer={mesh:DrawMesh;source:T.BufferGeometry};

export class StrokeRelief{
 private patches=new Map<DrawMesh,TraceSurface>();
 private contact?:Field;
 show(mesh:DrawMesh,source:T.BufferGeometry,start:T.Vector3,end:T.Vector3,middle:T.Vector3,eye:T.Vector3,width:number,depth:number){
  return this.showLayers([{mesh,source}],start,end,middle,eye,width,depth);
 }
 // A single organ may have several adjacent exterior materials. Share
 // one native displacement across their join, without welding the meshes.
 showLayers(layers:ContactLayer[],start:T.Vector3,end:T.Vector3,middle:T.Vector3,eye:T.Vector3,width:number,depth:number){
  this.rest();
  const f=field(start,end,middle,eye,width,depth);
  if(!f)return false;
  const contact=new Map<DrawMesh,T.BufferGeometry>();
  let budget=210000;
  for(const {mesh,source} of layers){
   const n=source.attributes.position?.count;
   if(contact.has(mesh)||!mesh.visible||!n||!source.attributes.normal||n>limit||n>budget||
     source.groups.length||source.drawRange.start||source.drawRange.count<indexOf(source)||
     indexOf(source)%3||Object.values(source.attributes).some(a=>a.count!==n||a.itemSize>4))continue;
   contact.set(mesh,source);budget-=n;
   if(contact.size===4)break;
  }
  for(const [mesh,patch] of this.patches)if(patch.source!==contact.get(mesh)){
   patch.dispose();this.patches.delete(mesh);
  }
  for(const [mesh,source] of contact){
   let patch=this.patches.get(mesh);
   if(!patch){patch=new TraceSurface(mesh,source);this.patches.set(mesh,patch)}
   if(patch.render(f))this.contact=f;
  }
  return this.active;
 }
 get active(){return !!this.contact}
 rest(){for(const patch of this.patches.values())patch.restore();this.contact=undefined}
 clear(){this.rest();for(const patch of this.patches.values())patch.dispose();this.patches.clear()}
}
