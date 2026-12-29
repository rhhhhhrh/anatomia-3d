import type * as T from "three";
import {irisPixels,irisSize} from "./iris";
import {normaliseLook,type Look} from "./appearance";
export type {Look} from "./appearance";
import {backMask,surfaceMask,type Frame,type Surface} from "./softwareRaster";

// Material-specific response to a common studio light. The variation is
// intentionally low contrast so that the selected part and its true boundary
// are always clearer than the decorative surface detail.
type Finish={
  sheen:number; variation:number; scale:number; grain:number;
};
const finishes:Record<string,Finish>={
  bone:      {sheen:.047,variation:.11,scale:.46,grain:0},
  cartilage: {sheen:.105,variation:.044,scale:.36,grain:0},
  muscle:    {sheen:.067,variation:.14,scale:.45,grain:.8},
  heart:     {sheen:.125,variation:.105,scale:.42,grain:.38},
  vessel:    {sheen:.105,variation:.046,scale:.58,grain:.22},
  lung:      {sheen:.072,variation:.14,scale:.72,grain:0},
  organ:     {sheen:.098,variation:.085,scale:.46,grain:0},
  brain:     {sheen:.065,variation:.061,scale:.6,grain:0},
  iris:      {sheen:.123,variation:.077,scale:1.25,grain:.3},
  skin:      {sheen:.074,variation:.109,scale:.54,grain:0},
  scale:     {sheen:.157,variation:.105,scale:.78,grain:.25},
  feather:   {sheen:.052,variation:.121,scale:.98,grain:.82},
  shell:     {sheen:.131,variation:.08,scale:.91,grain:0},
  membrane:  {sheen:.118,variation:.046,scale:.85,grain:.18},
  worm:      {sheen:.134,variation:.093,scale:1.08,grain:0},
};

export function studio(scene:T.Scene):Look{return normaliseLook(scene.userData.look)}
const pigmentChannel=Float32Array.from({length:256},(_,i)=>{
  const c=i/255;
  return c<.04045?c/12.92:((c+.055)/1.055)**2.4;
});

// Smooth highlight rolloff in linear light followed by one display transform.
const display=Uint8ClampedArray.from({length:16385},(_,i)=>{
  const x=i/4096;
  const y=x<=.69?x:.69+(x-.69)/(1+(x-.69)/.31);
  return 255*(y<.0031308?y*12.92:1.055*y**(1/2.4)-.055);
});
const channel=(x:number)=>display[Math.min(16384,Math.max(0,(x*4096+.5)|0))];

// A periodic value field evaluated in local object space keeps the texture
// fixed on individual meshes as the camera rotates or a finger articulates.
const field=new Float32Array(32*32*32);
let seed=8887;
for(let i=0;i<field.length;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  field[i]=seed/2147483648-1;
}
function noise(x:number,y:number,z:number){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
  const a=ix&31,b=(ix+1)&31,c=(iy&31)<<5,d=((iy+1)&31)<<5,e=(iz&31)<<10,f=((iz+1)&31)<<10;
  const u=x-ix,v=y-iy,w=z-iz;
  return (1-w)*((1-v)*((1-u)*field[a+c+e]+u*field[b+c+e])+v*((1-u)*field[a+d+e]+u*field[b+d+e]))+
    w*((1-v)*((1-u)*field[a+c+f]+u*field[b+c+f])+v*((1-u)*field[a+d+f]+u*field[b+d+f]));
}

type Samples={dx:number;dy:number;distance:number;weight:number}[][];
function distribution(width:number,height:number,lx:number,ly:number){
  const sets:Samples=[];
  const radius=Math.max(6,Math.min(23,Math.min(width,height)*.024));
  // Rotate a short spiral per pixel, with extra samples towards the key light.
  for(let j=0;j<8;j++){
    const samples:Samples[number]=[];
    for(let i=0;i<12;i++){
      const theta=i*2.39996+j*.785398;
      const r=i<10?1.6+radius*(i/10)**1.65:radius*(i===10?.32:.78);
      const dx=Math.round(r*(i<10?Math.cos(theta):lx)),dy=Math.round(r*(i<10?Math.sin(theta):-ly));
      samples.push({dx,dy,distance:dx*dx+dy*dy,weight:i<10?.117:.15});
    }
    sets.push(samples);
  }
  return sets;
}
function contact(frame:Frame,samples:Samples,x:number,y:number,k:number,nx:number,ny:number,nz:number){
  const {width,height,scale,lens}=frame,depth=frame.layers[0].z,origin=depth[k];
  let sum=0;
  const taps=samples[(x*5+y*3+(x^y)*7+(x&y))&7];
  for(let i=0;i<taps.length;i++){
    const {dx,dy,distance,weight}=taps[i];
    if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
    const dz=(depth[k+dx+dy*width]-origin)*(lens?-lens.focal/origin:scale);
    if(!Number.isFinite(dz))continue;
    const dxEye=lens?dx-(x+dx-lens.cx)*dz/lens.focal:dx;
    const dyEye=lens?dy-(y+dy-lens.cy)*dz/lens.focal:dy;
    // Measure height relative to the surface tangent. This avoids darkening
    // continuous inclined planes and ignores geometry across large gaps.
    const rise=nx*dxEye-ny*dyEye+nz*dz-.58;
    if(rise<=0)continue;
    const range=distance+dz*dz;
    sum+=weight*rise/(Math.sqrt(range)*(1+range*.00135));
  }
  return 1-Math.min(.52,sum*.97);
}
// The rasterizer's transform maps the mesh axes to pixel X, downward
// pixel Y and eye-space Z. Differentiate signed distance in pixel space
// so a grazing cut still produces a narrow guide. A constant distance on
// a parallel face has no contour. Negative values cache that case.
function guidePixels(s:Surface,g:T.Vector4,p:number,q:number,r:number){
  const v=s.position,m=s.transform.elements;
  const ax=v[q]-v[p],ay=v[q+1]-v[p+1],az=v[q+2]-v[p+2];
  const bx=v[r]-v[p],by=v[r+1]-v[p+1],bz=v[r+2]-v[p+2];
  let x1=m[0]*ax+m[4]*ay+m[8]*az,y1=m[1]*ax+m[5]*ay+m[9]*az;
  let x2=m[0]*bx+m[4]*by+m[8]*bz,y2=m[1]*bx+m[5]*by+m[9]*bz;
  if(s.lens){
    const {cx,cy,focus}=s.lens;
    const x0=m[0]*v[p]+m[4]*v[p+1]+m[8]*v[p+2]+m[12]-cx;
    const y0=m[1]*v[p]+m[5]*v[p+1]+m[9]*v[p+2]+m[13]-cy;
    const z0=m[2]*v[p]+m[6]*v[p+1]+m[10]*v[p+2]+m[14];
    const f=-focus/z0,f1=-focus/(z0+m[2]*ax+m[6]*ay+m[10]*az),f2=-focus/(z0+m[2]*bx+m[6]*by+m[10]*bz);
    x1=x1*f1+x0*(f1-f);y1=y1*f1+y0*(f1-f);
    x2=x2*f2+x0*(f2-f);y2=y2*f2+y0*(f2-f);
  }
  const area=Math.abs(x1*y2-x2*y1);
  const da=g.x*ax+g.y*ay+g.z*az,db=g.x*bx+g.y*by+g.z*bz;
  const dx=da*y2-db*y1,dy=db*x1-da*x2;
  const slope=Math.sqrt(dx*dx+dy*dy);
  return area>1e-10&&slope>area*1e-6?Math.min(1e5,area/slope):-1;
}

type KeyLight={x:number;y:number;z:number;scale:number};
// Recover the view-space direction of increasing U and V. Reversing the
// winding preserves both directions, while rotating a separated piece
// rotates them with the specimen. Failed frames retain zero directional gain.
function reliefLight(s:Surface,st:T.TypedArray,i:number,j:number,k:number,light:KeyLight,out:Float32Array,at:number){
  const du=st[j*2]-st[i*2],dv=st[j*2+1]-st[i*2+1];
  const eu=st[k*2]-st[i*2],ev=st[k*2+1]-st[i*2+1];
  const det=du*ev-dv*eu;
  if(!(Math.abs(det)>1e-12))return;
  const v=s.position,m=s.transform.elements,p=3*i,q=3*j,r=3*k;
  const ax=v[q]-v[p],ay=v[q+1]-v[p+1],az=v[q+2]-v[p+2];
  const bx=v[r]-v[p],by=v[r+1]-v[p+1],bz=v[r+2]-v[p+2];
  const x1=m[0]*ax+m[4]*ay+m[8]*az,y1=-(m[1]*ax+m[5]*ay+m[9]*az);
  const x2=m[0]*bx+m[4]*by+m[8]*bz,y2=-(m[1]*bx+m[5]*by+m[9]*bz);
  const z1=light.scale*(m[2]*ax+m[6]*ay+m[10]*az);
  const z2=light.scale*(m[2]*bx+m[6]*by+m[10]*bz);
  for(let axis=0;axis<2;axis++){
    const a=axis?-eu:ev,b=axis?du:-dv;
    const x=a*x1+b*x2,y=a*y1+b*y2,z=a*z1+b*z2;
    const size=Math.sqrt(x*x+y*y+z*z);
    if(size>1e-12)out[at+axis]=Math.sign(det)*(x*light.x+y*light.y+z*light.z)/size;
  }
}

function prepare(s:Surface,look:Look,emboss:boolean){
  const mat=s.material;
  const finish=finishes[mat.userData.tissue]??finishes.organ;
  const roughness=Number.isFinite(mat.roughness)?mat.roughness:.6;
  const power=14+118*(1-roughness)**2;
  const specular=look.realistic?finish.sheen*(1.60-.92*roughness):.027;
  const intensity=mat.emissiveIntensity??1;
  const ocular=look.realistic?mat.userData.ocular as T.Vector4|undefined:undefined;
  const role=ocular?.w??0;
  const cut=mat.userData.cutSurface as {data:Uint8Array;width:number;height:number}|undefined;
  const coords=cut?s.object.geometry.getAttribute("uv")?.array:undefined;
  const plane=(mat.userData.guide as T.Vector4|undefined)?.clone();
  // These caches belong to this frame, and are filled only for triangles
  // surviving the depth test. Motion, guide edits and relighting start fresh.
  const faces=Math.floor((s.end-s.first)/3);
  const guide=plane&&plane.x**2+plane.y**2+plane.z**2>.5?{plane,pixels:new Float32Array(faces)}:undefined;
  const relief=coords&&emboss?{ready:new Uint8Array(faces),gain:new Float32Array(2*faces)}:undefined;
  return {
    first:s.first,material:mat,normal:s.normal,position:s.position,normals:s.normals,index:s.index,
    color:s.color,colorFactor:s.colorFactor,stride:s.stride,transparent:s.transparent,
    source:s,cut,coords,guide,relief,finish,power,specular:specular*(role===1?.085:role===2?.04:1),
    ocular,role,iris:role===1?irisPixels():undefined,
    red:mat.color.r,green:mat.color.g,blue:mat.color.b,
    er:(mat.emissive?.r??0)*intensity,eg:(mat.emissive?.g??0)*intensity,eb:(mat.emissive?.b??0)*intensity,
    selected:!!mat.userData.selected,opacity:mat.opacity,
  };
}

function pigment(data:Uint8Array,i:number,j:number,fx:number,fy:number){
  return (pigmentChannel[data[i]]*(1-fx)+pigmentChannel[data[i+4]]*fx)*(1-fy)+
    (pigmentChannel[data[j]]*(1-fx)+pigmentChannel[data[j+4]]*fx)*fy;
}

export function createLighting(frame:Frame,look:Look,final:boolean){
  const {width,scale,layers,lens}=frame;
  const {azimuth,realistic,exposure}=look;
  const emboss=final&&realistic;
  const materials=frame.surfaces.map(surface=>prepare(surface,look,emboss));
  const sx=Math.sin(azimuth),sy=Math.cos(azimuth);
  const film=!!(look.cinema&&realistic);
  const lx=(film?.907:.82)*sx,ly=(film?.907:.82)*sy;
  const lz=film?.4205:.5724;
  const halfLength=Math.sqrt(2+2*lz);
  const samples=emboss?distribution(frame.width,frame.height,sx,sy):null;
  const light={x:lx,y:ly,z:lz,scale};
  return function illuminate(out:Uint8ClampedArray,y0:number,y1:number){
    for(let y=y0,k=y0*width;y<y1;y++)for(let x=0;x<width;x++,k++){
      let red=0,green=0,blue=0,alpha=0;
      for(let layer=0;layer<layers.length;layer++){
        const {owner,uv}=layers[layer];
        const key=owner[k];
        if(!key)continue;
        const mat=materials[(key&surfaceMask)-1],idx=mat.index;
        const face=(key&~backMask)>>>12,i=mat.first+3*face,packed=uv[k];
        const b=(packed&65535)/65535,c=(packed>>>16)/65535,a=1-b-c;
        const ia=idx?idx[i]:i,ib=idx?idx[i+1]:i+1,ic=idx?idx[i+2]:i+2;
        const p=ia*3,q=ib*3,r=ic*3;
        const n=mat.normal,v=mat.position;
        let u:number,t:number,w:number;
        if(n&&!mat.material.flatShading){
          u=a*n[p]+b*n[q]+c*n[r];
          t=a*n[p+1]+b*n[q+1]+c*n[r+1];
          w=a*n[p+2]+b*n[q+2]+c*n[r+2];
        }else{
          const dx=v[q]-v[p],dy=v[q+1]-v[p+1],dz=v[q+2]-v[p+2];
          const ex=v[r]-v[p],ey=v[r+1]-v[p+1],ez=v[r+2]-v[p+2];
          u=dy*ez-dz*ey;t=dz*ex-dx*ez;w=dx*ey-dy*ex;
        }
        const m=mat.normals.elements;
        let nx=m[0]*u+m[3]*t+m[6]*w,ny=m[1]*u+m[4]*t+m[7]*w,nz=m[2]*u+m[5]*t+m[8]*w;
        const vx=lens?(lens.cx-x)/lens.focal:0,vy=lens?(y-lens.cy)/lens.focal:0;
        const inv=lens?1/Math.sqrt(1+vx*vx+vy*vy):1;
        const unit=(key&backMask?-1:1)/Math.sqrt(nx*nx+ny*ny+nz*nz||1);
        nx*=unit;ny*=unit;nz*=unit;
        let baseR=mat.cut?1:mat.red,baseG=mat.cut?1:mat.green,baseB=mat.cut?1:mat.blue;
        let coverage=mat.opacity;
        if(mat.ocular&&mat.iris){
          const eye=mat.ocular;
          const u=(a*v[p]+b*v[q]+c*v[r]-eye.x)*eye.z+.5;
          const t=(a*v[p+1]+b*v[q+1]+c*v[r+1]-eye.y)*eye.z+.5;
          const row=Math.min(irisSize-1,Math.max(0,Math.floor(t*irisSize)));
          const col=Math.min(irisSize-1,Math.max(0,Math.floor(u*irisSize)));
          const off=4*(row*irisSize+col);
          baseR=pigmentChannel[mat.iris[off]];baseG=pigmentChannel[mat.iris[off+1]];baseB=pigmentChannel[mat.iris[off+2]];
        }else if(mat.role===2){baseR=.0025;baseG=.004;baseB=.0055}
        else if(mat.role===3){baseR*=.10;baseG*=.155;baseB*=.155}
        const color=mat.color;
        if(color){
          const s=mat.stride,f=mat.colorFactor,j=ia*s,l=ib*s,h=ic*s;
          baseR*=f*(a*color[j]+b*color[l]+c*color[h]);
          baseG*=f*(a*color[j+1]+b*color[l+1]+c*color[h+1]);
          baseB*=f*(a*color[j+2]+b*color[l+2]+c*color[h+2]);
          if(s===4&&mat.transparent)coverage*=f*(a*color[j+3]+b*color[l+3]+c*color[h+3]);
        }
        if(!look.clay&&mat.material.userData.vesselBack&&(key&backMask)){
          const attenuation=mat.material.userData.vesselBack;
          baseR*=attenuation;baseG*=attenuation;baseB*=attenuation;
        }
        const visibility=samples&&layer===0?contact(frame,samples,x,y,k,nx,ny,nz):1;
        let variation=0;
        if(look.clay){
          baseR=.72;baseG=.70;baseB=.66;
        }else if(mat.cut&&mat.coords){
          const st=mat.coords,{data,width:w,height:h}=mat.cut;
          const u=a*st[ia*2]+b*st[ib*2]+c*st[ic*2];
          const t=a*st[ia*2+1]+b*st[ib*2+1]+c*st[ic*2+1];
          const px=Math.min(w-1,Math.max(0,u*w-.5)),py=Math.min(h-1,Math.max(0,t*h-.5));
          const col=Math.floor(px),row=Math.floor(py);
          const at=4*(row*w+col);
          if(col+1<w&&row+1<h){
            const j=at+4*w;
            baseR*=pigment(data,at,j,px-col,py-row);
            baseG*=pigment(data,at+1,j+1,px-col,py-row);
            baseB*=pigment(data,at+2,j+2,px-col,py-row);
          }else{
            baseR*=pigmentChannel[data[at]];baseG*=pigmentChannel[data[at+1]];baseB*=pigmentChannel[data[at+2]];
          }
          if(mat.relief&&row>0&&row<h-1&&col>0&&col<w-1){
            const {ready,gain}=mat.relief;
            if(!ready[face]){
              reliefLight(mat.source,st,ia,ib,ic,light,gain,face*2);
              ready[face]=1;
            }
            const dx=data[at+7]-data[at-1],dy=data[at+4*w+3]-data[at-4*w+3];
            variation=.00086*(data[at+3]-128)-.00145*(dx*gain[face*2]+dy*gain[face*2+1]);
          }
        }else if(emboss){
          const {scale:freq,grain,variation:strength}=mat.finish;
          const px=freq*(a*v[p]+b*v[q]+c*v[r]),py=freq*(a*v[p+1]+b*v[q+1]+c*v[r+1]);
          const pz=freq*(a*v[p+2]+b*v[q+2]+c*v[r+2]);
          const cloud=noise(px*.33,py*.33,pz*.33);
          const fleck=noise(px+cloud*.23,py*(1-.76*grain),pz);
          const fine=scale>freq*2.5?noise(px*3.67,py*(3.9-3.36*grain),pz*3.77):0;
          variation=strength*(.64*cloud+.92*fleck+.61*fine);
        }
        const facing=lx*nx+ly*ny+lz*nz;
        const keyLight=Math.max(0,(facing+.15)/1.15),fill=Math.max(0,-lx*nx-ly*ny*.62+.45*nz);
        const edge=Math.max(0,-sx*nx*.83+(.31-sy*.5)*ny-.23*nz);
        const rim=edge*edge*(film?.37:realistic?.22:.064);
        const nv=Math.max(0,(nx*vx+ny*vy+nz)*inv);
        const norm=lens?Math.sqrt(2+2*(lx*vx+ly*vy+lz)*inv):halfLength;
        const half=Math.min(1,Math.max(0,(facing+nv)/norm));
        const spec=Math.pow(half,look.clay?42:mat.power);
        const glint=(look.clay?.046:mat.specular)*spec*(.85+spec*spec*.84+variation*2.3);
        if(mat.role===3)coverage+=(1-coverage)*Math.min(1,spec*spec*.82);
        const ambient=film?.118+.069*ny+.084*nz:realistic?.169+.092*ny+.11*nz:.47+.057*ny+.071*nz;
        const direct=(film?1.24:realistic?.914:.616)*keyLight;
        const bounce=(film?.196:realistic?.28:.18)*fill;
        const picked=mat.selected&&!look.clay?.12*(1-nv)*(1-nv):0;
        const texture=visibility*(1+variation)*(realistic?.94:1);
        let litR=baseR*(ambient+direct*(film?1.24:1.065)+bounce*(film?.57:.74))*texture+visibility*(glint+rim*(film?.38:.57))+mat.er+picked*.16;
        let litG=baseG*(ambient+direct+bounce*.91)*texture+visibility*(glint*.99+rim*.83)+mat.eg+picked;
        let litB=baseB*(ambient+direct*(film?.768:.938)+bounce*(film?1.38:1.08))*texture+visibility*(glint*.989+rim)+mat.eb+picked*.83;
        if(mat.guide){
          const {plane:g,pixels}=mat.guide;
          const factor=pixels[face]||=guidePixels(mat.source,g,p,q,r);
          const d=Math.abs(g.x*(a*v[p]+b*v[q]+c*v[r])+g.y*(a*v[p+1]+b*v[q+1]+c*v[r+1])+g.z*(a*v[p+2]+b*v[q+2]+c*v[r+2])+g.w)*factor;
          if(factor>0&&d<2.3){
            const line=Math.min(1,Math.max(0,1.77-d));
            litR=litR*.43*(1-line)+line*1.84;litG=litG*.43*(1-line)+line*.94;litB=litB*.43*(1-line)+line*.16;
          }
        }
        const left=1-coverage;
        red=red*left+litR*coverage;green=green*left+litG*coverage;blue=blue*left+litB*coverage;
        alpha=alpha*left+coverage;
      }
      const o=k*4;
      if(!alpha){out[o]=out[o+1]=out[o+2]=out[o+3]=0;continue}
      const gain=exposure/alpha;
      out[o]=channel(red*gain);out[o+1]=channel(green*gain);out[o+2]=channel(blue*gain);out[o+3]=255*alpha;
    }
  };
}
