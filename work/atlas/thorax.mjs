// Parametric teaching surfaces registered to the original BodyParts3D
// coordinates. Work in patient space: +Y is superior, +Z anterior, +X left.
// Each side uses a local positive lateral coordinate until final export.
import { primitive } from "./surfaces.mjs";
import { bake } from "./mesh.mjs";
const {PI,min,max,sqrt,exp,cos,sin,floor,round,abs} = Math;
const bell=(v,w)=>exp(-v*v/(w*w));
const smooth=t=>{const u=min(1,max(0,t));return u*u*(3-2*u)};
function unionMax(a,b,r){
  const k=max(0,r-abs(a-b));
  return max(a,b)+k*k/(4*r);
}
const unionMin=(a,b,r)=>-unionMax(-a,-b,r);

function lattice(origin,shape,h){
  const [nx,ny,nz]=shape,layer=nx*ny,length=layer*nz;
  const axis=shape.map((count,k)=>Float32Array.from({length:count},(_,i)=>origin[k]+i*h));
  function sample(field,x,y,z){
    const u=(x-origin[0])/h,v=(y-origin[1])/h,w=(z-origin[2])/h;
    const i=floor(u),j=floor(v),k=floor(w),n=i+j*nx+k*layer;
    const a=u-i,b=v-j,c=w-k;
    return ((field[n]*(1-a)+field[n+1]*a)*(1-b)+(field[n+nx]*(1-a)+field[n+nx+1]*a)*b)*(1-c)+
      ((field[n+layer]*(1-a)+field[n+layer+1]*a)*(1-b)+(field[n+layer+nx]*(1-a)+field[n+layer+nx+1]*a)*b)*c;
  }
  return {origin,h,nx,ny,nz,layer,length,axis,sample};
}

// A support plane can be set by a measured vertex or by a costal landmark.
// The envelope bounds the complete airway cloud, including short terminal
// branches. A small margin leaves room to round the exterior afterwards.
function hull(grid,sets,landmarks,count=198){
  const {nx,layer,length,axis:[xs,ys,zs]}=grid;
  const field=new Float32Array(length).fill(-1e4);
  for(let d=0;d<count+6;d++){
    const y=1-2*(d+.5)/count,r=sqrt(max(0,1-y*y)),a=d*PI*(sqrt(5)-1);
    const [dx,dy,dz]=d<count?[r*cos(a),y,r*sin(a)]:
      [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]][d-count];
    let far=-Infinity;
    for(const [p,margin,side=1] of sets){
      let last=-Infinity;
      for(let i=0;i<p.length;i+=3)last=max(last,dx*side*p[i]+dy*p[i+1]+dz*p[i+2]);
      far=max(far,last+margin);
    }
    for(const [x,y,z,r] of landmarks)far=max(far,dx*x+dy*y+dz*z+r);
    const xx=xs.map(x=>dx*x),yy=ys.map(y=>dy*y);
    for(let k=0;k<zs.length;k++){
      const z=dz*zs[k]-far;
      for(let j=0;j<ys.length;j++){
        const offset=k*layer+j*nx,q=z+yy[j];
        for(let i=0;i<nx;i++)field[offset+i]=max(field[offset+i],xx[i]+q);
      }
    }
  }
  return field;
}

// Compact binomial filtering on a signed field. The exterior is filtered
// once before subdividing it into independently closed lobes.
function soften(grid,field,passes){
  const {length,nx,layer}=grid;
  let temp=new Float32Array(length);
  for(let pass=0;pass<passes;pass++)for(const step of [1,nx,layer]){
    temp.set(field.subarray(0,step));
    temp.set(field.subarray(length-step),length-step);
    for(let i=step;i<length-step;i++)temp[i]=.5*field[i]+.25*(field[i-step]+field[i+step]);
    [temp,field]=[field,temp];
  }
  return field;
}

// Surface nets. Neighbouring cells share one vertex per crossing cell.
// The sign of the grid edge determines the winding of the surrounding quad.
function surface(grid,f,side=1){
  const {nx,ny,nz,layer,length,axis:[xs,ys,zs],h,sample}=grid;
  const offsets=[0,1,nx,nx+1,layer,layer+1,layer+nx,layer+nx+1];
  const pairs=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const v=new Int32Array(length).fill(-1),p=[],indices=[];
  // A tiny sliver at the triple junction can put opposite corners of
  // one grid face inside. Remove the least definite corner so each
  // intersected face contributes just one edge to the dual mesh.
  for(let pass=0;pass<3;pass++){
    let changed=false;
    for(let i=0;i<length-layer-nx;i++){
      const neg=f[i]<0;
      const x=(f[i+1]<0)!==neg,y=(f[i+nx]<0)!==neg,z=(f[i+layer]<0)!==neg;
      if(!(x&&y||x&&z||y&&z))continue;
      for(const [u,w] of [[1,nx],[1,layer],[nx,layer]]){
        if((f[i+u]<0)===neg||(f[i+w]<0)===neg||(f[i+u+w]<0)!==neg)continue;
        let a=i;
        for(const q of [i+u,i+w,i+u+w])if(abs(f[q])<abs(f[a]))a=q;
        f[a]=f[a]<0 ? .035 : -.035;
        changed=true;
      }
    }
    if(!changed)break;
  }
  const quad=(a,u,w,flip)=>{
    const b=v[a-u],c=v[a-u-w],d=v[a-w];
    if(min(b,c,d)<0)throw Error("Thoracic surface reaches grid boundary");
    if(flip)indices.push(v[a],d,c,v[a],c,b);
    else indices.push(v[a],b,c,v[a],c,d);
  };
  for(let k=0;k<nz-1;k++)for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
    const start=k*layer+j*nx+i,inside=f[start]<0;
    let mask=0;
    for(let b=1;b<8;b++)if((f[start+offsets[b]]<0)!==inside)mask|=1<<b;
    if(!mask)continue;
    let x=0,y=0,z=0,num=0;
    for(const [a,b] of pairs){
      const q=f[start+offsets[a]],s=f[start+offsets[b]];
      if((q<0)===(s<0))continue;
      const t=q/(q-s),dir=b-a;
      x+=dir===1?t:(a&1);y+=dir===2?t:(a>>1&1);z+=dir===4?t:(a>>2);
      num++;
    }
    v[start]=p.length/3;
    p.push(xs[i]+x*h/num,ys[j]+y*h/num,zs[k]+z*h/num);
    const flip=inside!==(side>0);
    if(mask&2)quad(start,nx,layer,flip);
    if(mask&4)quad(start,layer,1,flip);
    if(mask&16)quad(start,1,nx,flip);
  }
  // Redistribute small near-corner faces while retaining rounded fissure
  // rims. Field gradients give smooth normals even after overview reduction.
  const sums=new Float64Array(p.length),weights=new Uint16Array(p.length/3);
  for(const blend of [.39,.35,.21]){
    sums.fill(0);weights.fill(0);
    for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3];
      for(let c=0;c<3;c++)sums[3*a+c]+=p[3*b+c];
      weights[a]++;
    }
    for(let i=0;i<p.length;i++)p[i]+=blend*(sums[i]/weights[floor(i/3)]-p[i]);
  }
  const n=new Float32Array(p.length),delta=h*.66;
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],z=p[i+2];
    const dx=sample(f,x+delta,y,z)-sample(f,x-delta,y,z);
    const dy=sample(f,x,y+delta,z)-sample(f,x,y-delta,z);
    const dz=sample(f,x,y,z+delta)-sample(f,x,y,z-delta);
    const d=sqrt(dx*dx+dy*dy+dz*dz);
    if(!(d>1e-8))throw Error("Indeterminate thoracic surface normal");
    n[i]=side*dx/d;n[i+1]=dy/d;n[i+2]=dz/d;p[i]*=side;
  }
  return {p:Float32Array.from(p),n,t:p.length/3<65535?Uint16Array.from(indices):Uint32Array.from(indices)};
}

// Upper support for the diaphragm, or lower limit for the airway clearance,
// evaluated in two dimensions. The parabolic kernel fills sparse samples
// without introducing a hard edge around a single small branch.
function constraint(grid,p,side,axis,sign,margin,bend){
  const [a,b]=axis===0?[1,2]:axis===1?[0,2]:[0,1],xs=grid.axis[a],ys=grid.axis[b];
  const out=new Float32Array(xs.length*ys.length).fill(1e4);
  const span=Math.ceil(55/grid.h);
  for(let j=0;j<p.length;j+=3){
    const x=(a===0?side:1)*p[j+a],y=p[j+b],limit=sign*(axis===0?side:1)*p[j+axis]-margin;
    if(x<0)continue;
    const baseX=round((x-xs[0])/grid.h),baseY=round((y-ys[0])/grid.h);
    const lo=max(0,baseX-span),hi=min(xs.length-1,baseX+span);
    for(let k=max(0,baseY-span);k<=min(ys.length-1,baseY+span);k++){
      const off=k*xs.length,q=limit+bend*(ys[k]-y)**2;
      for(let i=lo;i<=hi;i++)out[off+i]=min(out[off+i],q+bend*(xs[i]-x)**2);
    }
  }
  return out;
}

const landmarks=[
  // Apex, costal dome, anterior margin, posterior and diaphragmatic edges.
  [41,1336,78,24],[59,1323,74,18],[49,1300,118,19],[31,1300,105,13],
  [79,1276,94,25],[86,1250,118,25],[95,1210,106,25],[96,1180,80,26],
  [105,1168,115,18],[98,1178,142,15],[83,1202,160,16],[66,1217,160,17],
  [45,1255,143,14],[27,1264,118,9],[18,1291,89,7],
  [45,1267,48,16],[66,1262,40,18],[77,1206,33,17],[57,1188,32,16],
  [55,1110,32,11],[73,1108,32,12],[91,1116,44,13],[105,1131,64,13],
  [112,1144,90,13],[111,1148,117,10],[97,1168,153,9],[69,1174,175,9],
  [33,1156,59,10],[30,1217,65,12],
];

function outline(grid,left,airways,diaphragm,ribs){
  const side=left?1:-1;
  const extras=left?[[37,1291,136,12],[63,1179,171,11],[42,1341,85,19]]:
    [[24,1249,149,10],[38,1229,172,12],[47,1193,177,12],[68,1172,173,14]];
  const f=hull(grid,[[airways,6.4,side]],[...landmarks,...extras]);
  const safeX=constraint(grid,airways,side,0,1,5.6,.016);
  const safeY=constraint(grid,airways,side,1,1,6.1,.017);
  const dome=constraint(grid,diaphragm,side,1,-1,1.5,.041);
  const front=[],flank=[];
  for(const {p} of ribs)for(let j=0;j<p.length;j+=3){
    const x=p[j]*side,y=p[j+1],z=p[j+2];
    if(x<0||y<1100||y>1344)continue;
    if(z>104+.62*(x-72))front.push(p[j],y,z);
    if(x>63&&z<85+.84*(x-54))flank.push(p[j],y,z);
  }
  const innerZ=constraint(grid,front,side,2,1,1.8,.024);
  const innerX=constraint(grid,flank,side,0,1,1.8,.024);
  const outerZ=constraint(grid,airways,side,2,-1,5.3,.016);
  const outerX=constraint(grid,airways,side,0,-1,5.3,.016);
  const {nx,ny,nz,layer,axis:[xs,ys,zs]}=grid;
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++){
    const y=ys[j],z=zs[k];
    const ribWeight=.75*smooth((y-1181)/59);
    const cardiac=left?62*bell(y-1214,53)*smooth((z-54)/76):19*bell(y-1233,54)*smooth((z-64)/38);
    const lingula=left?18*bell(y-1174,15)*smooth((z-138)/29):0;
    const mid=16+8*bell(z-46,26)+cardiac-lingula;
    const medial=unionMin(mid,safeX[k*ny+j],7);
    const flankX=unionMax(innerX[k*ny+j],-outerX[k*ny+j],6);
    for(let i=0;i<nx;i++){
      const idx=k*layer+j*nx+i,q=k*nx+i,x=xs[i];
      const base=unionMin(-dome[q],safeY[q],8);
      const frontZ=unionMax(innerZ[j*nx+i],-outerZ[j*nx+i],6);
      const costal=unionMax(f[idx],max(x-flankX,z-frontZ),10);
      f[idx]=unionMax(unionMax(f[idx]+ribWeight*(costal-f[idx]),medial-x,14),base-y,6);
    }
  }
  const body=soften(grid,f,12);
  // Rounding a narrow tip may consume its safety margin. Refit only
  // those neighbourhoods, with a compact taper into the surrounding wall.
  const expansion=new Float32Array(grid.length);
  for(let m=0;m<airways.length;m+=3){
    const x=airways[m]*side,y=airways[m+1],z=airways[m+2];
    const grow=grid.sample(body,x,y,z)+4.9;
    if(grow<=0)continue;
    const reach=10,r2=(reach*grid.h)**2;
    const a=round((x-xs[0])/grid.h),b=round((y-ys[0])/grid.h),c=round((z-zs[0])/grid.h);
    for(let k=max(0,c-reach);k<=min(nz-1,c+reach);k++)for(let j=max(0,b-reach);j<=min(ny-1,b+reach);j++){
      const off=k*layer+j*nx,dist=(ys[j]-y)**2+(zs[k]-z)**2;
      if(dist>=r2)continue;
      for(let i=max(0,a-reach);i<=min(nx-1,a+reach);i++){
        const q=max(0,1-(dist+(xs[i]-x)**2)/r2);
        expansion[off+i]=max(expansion[off+i],grow*q*q);
      }
    }
  }
  for(let i=0;i<body.length;i++)body[i]-=expansion[i];
  return soften(grid,body,2);
}

function lungs(left,bronchi,diaphragm,ribs){
  const grid=lattice([-16,1060,-16],[74,145,99],2.3);
  const f=outline(grid,left,bronchi,diaphragm,ribs);
  const {length,nx,ny,nz,layer,axis:[xs,ys,zs]}=grid;
  const forms={lower:new Float32Array(length),upper:new Float32Array(length)};
  if(!left)forms.middle=new Float32Array(length);
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const x=xs[i],y=ys[j],z=zs[k],idx=k*layer+j*nx+i;
    // Superior posterior origin, inferior anterior course. On the right
    // the horizontal fissure meets the oblique fissure at the lateral wall.
    const major=(y-(1288-(left ? .709 : .593)*(z-21)-.046*(x-63)+3*bell(x-56,36)))*.845;
    const minor=y-(1243+.034*(x-70)+2.1*bell(z-145,41));
    forms.lower[idx]=unionMax(f[idx],major-.12,4.1);
    forms.upper[idx]=unionMax(f[idx],(left?-major:unionMax(-major,-minor,1.1))-.12,4.1);
    if(!left)forms.middle[idx]=unionMax(f[idx],unionMax(-major,minor,1.1)-.12,4.1);
  }
  const lobes=[];
  for(const level of left?["lower","upper"]:["lower","middle","upper"]){
    const mesh=surface(grid,forms[level],left?1:-1);
    const part=primitive("lung-"+(left?"l":"r")+"-"+level,(left?"左":"右")+"肺"+({lower:"下",middle:"中",upper:"上"}[level])+"叶",
      level+" lobe of "+(left?"left":"right")+" lung","lung",{upper:"#dc9188",middle:"#d77971",lower:"#c86f6b"}[level],
      "chest lobes "+(left?"left":"right"),[mesh]);
    if(level==="lower"){
      // A lower lobe's centre projects into its upper neighbour in front
      // view. Attach the leader to its exposed anterolateral rim instead.
      let score=Infinity;
      for(let i=0;i<part.p.length;i+=3){
        const x=abs(part.p[i]),y=part.p[i+1],z=part.p[i+2];
        const distance=(x-91)**2+(y-(left?1174:1189))**2+.36*(z-174)**2+46*(1-part.n[i+2]);
        if(distance<score){
          score=distance;
          part.point=Array.from(part.p.subarray(i,i+3),q=>round(100*q)/100);
        }
      }
    }
    lobes.push(part);
  }
  return lobes;
}

export function thorax(human){
  const get=id=>{
    const g=human.find(p=>p.id===id);
    if(!g?.p?.length)throw Error("Missing thorax registration landmark "+id);
    return g.p;
  };
  const diaphragm=get("diaphragm"),ribs=human.filter(g=>g.tags.includes("rib")||g.tags.includes("cartilage"));
  const lobes=[...lungs(false,get("bronchi-r"),diaphragm,ribs),...lungs(true,get("bronchi-l"),diaphragm,ribs)];
  bake(lobes,24);
  const heart=myocardium(get);
  bake([heart],18);
  return [heart,...lobes];
}


// Fit a single smooth epicardial surface to the two chamber meshes. The
// outer vessels are landmarks only: altering their coordinates would break
// registration when the learner hides the muscle or isolates a chamber.
function myocardium(get){
  const g=lattice([-45,1150,58],[90,84,91],1.62);
  const rv=get("ventricle-r"),lv=get("ventricle-l");
  let f=soften(g,hull(g,[[rv,4.7],[lv,6.8],[get("pulmonary-valve"),1.9]],[
    [67,1182,141,9.6],[38,1182,128,6.8], // apex and diaphragmatic margin
    [25,1251,145,13.6],[19,1240,118,13.2], // roots of the two outflow tracts
  ],174),6);
  const {nx,ny,nz,length,layer,h,axis:[xs,ys,zs],sample}=g;
  const count=new Float32Array(length),offset=new Float32Array(length);
  const inward=new Float32Array(length).fill(12);
  function splat(p,r,guard=false){
    const span=Math.ceil(r/h);
    for(let m=0;m<p.length;m+=guard?6:12){
      const x=p[m],y=p[m+1],z=p[m+2],d=sample(f,x,y,z);
      if(!guard&&(y>1259||d>20||d< -14))continue;
      const a=round((x-xs[0])/h),b=round((y-ys[0])/h),c=round((z-zs[0])/h);
      const lo=max(0,a-span),hi=min(nx-1,a+span);
      for(let k=max(0,c-span);k<=min(nz-1,c+span);k++){
        const z2=(zs[k]-z)**2;
        for(let j=max(0,b-span);j<=min(ny-1,b+span);j++){
          const yz=(ys[j]-y)**2+z2,start=k*layer+j*nx;
          if(yz>r*r)continue;
          for(let i=lo;i<=hi;i++){
            const dist=(xs[i]-x)**2+yz,idx=start+i;
            if(dist>r*r)continue;
            if(guard)inward[idx]=min(inward[idx],-d-1.1+.022*dist);
            else{
              const q=1-dist/(r*r),w=q*q*q;
              count[idx]+=w;offset[idx]+=w*(.35-d);
            }
          }
        }
      }
    }
  }
  // Coarse-to-fine registration keeps the epicardial vessels close
  // without allowing the cavity or valve geometries to break the wall.
  for(const radius of [20,12]){
    count.fill(0);offset.fill(0);inward.fill(12);
    for(const id of ["coronary-r","coronary-l","coronary-sinus","marginal-vein"])splat(get(id),radius);
    for(const p of [rv,lv,get("pulmonary-valve")])splat(p,14,true);
    for(let i=0;i<length;i++)f[i]+=min(inward[i],offset[i]/(count[i]+.36));
    if(radius===20)f=soften(g,f,2);
  }
  const data=surface(g,soften(g,f,3));
  return primitive("heart","心室肌壁","Ventricular myocardium","heart","#ce5146","chest cardiac wall",[data]);
}

