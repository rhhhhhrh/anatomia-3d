import type * as T from "three";
import {irisPixels,irisSize} from "./iris";
import {normaliseLook,type Look} from "./appearance";
export type {Look} from "./appearance";
import {surfaceMask,type Frame,type Surface} from "./softwareRaster";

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
  const {width,height,scale}=frame,depth=frame.layers[0].z,origin=depth[k];
  let sum=0;
  const taps=samples[(x*5+y*3+(x^y)*7+(x&y))&7];
  for(let i=0;i<taps.length;i++){
    const {dx,dy,distance,weight}=taps[i];
    if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
    const dz=(depth[k+dx+dy*width]-origin)*scale;
    // Measure height relative to the surface tangent. This avoids darkening
    // continuous inclined planes and ignores geometry across large gaps.
    const rise=nx*dx-ny*dy+nz*dz-.58;
    if(rise<=0)continue;
    const range=distance+dz*dz;
    sum+=weight*rise/(Math.sqrt(range)*(1+range*.00135));
  }
  return 1-Math.min(.52,sum*.97);
}
function prepare(s:Surface,look:Look){
  const mat=s.material;
  const finish=finishes[mat.userData.tissue]??finishes.organ;
  const roughness=Number.isFinite(mat.roughness)?mat.roughness:.6;
  const power=14+118*(1-roughness)**2;
  const specular=look.realistic?finish.sheen*(1.60-.92*roughness):.027;
  const intensity=mat.emissiveIntensity??1;
  const ocular=look.realistic?mat.userData.ocular as T.Vector4|undefined:undefined;
  const role=ocular?.w??0;
  return {
    first:s.first,material:mat,normal:s.normal,position:s.position,normals:s.normals,index:s.index,
    color:s.color,colorFactor:s.colorFactor,stride:s.stride,transparent:s.transparent,
    finish,power,specular:specular*(role===1?.085:role===2?.04:1),
    ocular,role,iris:role===1?irisPixels():undefined,
    red:mat.color.r,green:mat.color.g,blue:mat.color.b,
    er:(mat.emissive?.r??0)*intensity,eg:(mat.emissive?.g??0)*intensity,eb:(mat.emissive?.b??0)*intensity,
    selected:!!mat.userData.selected,opacity:mat.opacity,
  };
}

export function createLighting(frame:Frame,look:Look,final:boolean){
  const {width,scale,layers}=frame;
  const materials=frame.surfaces.map(surface=>prepare(surface,look));
  const {azimuth,realistic,exposure}=look;
  const sx=Math.sin(azimuth),sy=Math.cos(azimuth);
  const lx=.82*sx,ly=.82*sy;
  const samples=final&&realistic?distribution(frame.width,frame.height,sx,sy):null;
  const emboss=final&&realistic;
  return function illuminate(out:Uint8ClampedArray,y0:number,y1:number){
    for(let y=y0,k=y0*width;y<y1;y++)for(let x=0;x<width;x++,k++){
      let red=0,green=0,blue=0,alpha=0;
      for(let layer=0;layer<layers.length;layer++){
        const {owner,uv}=layers[layer];
        const key=owner[k];
        if(!key)continue;
        const mat=materials[(key&surfaceMask)-1],idx=mat.index;
        const i=mat.first+3*(key>>>12),packed=uv[k];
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
        const unit=(nz<0?-1:1)/Math.sqrt(nx*nx+ny*ny+nz*nz||1);
        nx*=unit;ny*=unit;nz*=unit;
        let baseR=mat.red,baseG=mat.green,baseB=mat.blue;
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
        const visibility=samples&&layer===0?contact(frame,samples,x,y,k,nx,ny,nz):1;
        let variation=0;
        if(emboss){
          const {scale:freq,grain,variation:strength}=mat.finish;
          const px=freq*(a*v[p]+b*v[q]+c*v[r]),py=freq*(a*v[p+1]+b*v[q+1]+c*v[r+1]);
          const pz=freq*(a*v[p+2]+b*v[q+2]+c*v[r+2]);
          const cloud=noise(px*.33,py*.33,pz*.33);
          const fleck=noise(px+cloud*.23,py*(1-.76*grain),pz);
          const fine=scale>freq*2.5?noise(px*3.67,py*(3.9-3.36*grain),pz*3.77):0;
          variation=strength*(.64*cloud+.92*fleck+.61*fine);
        }
        const facing=lx*nx+ly*ny+.5724*nz;
        const keyLight=Math.max(0,(facing+.15)/1.15),fill=Math.max(0,-lx*nx-ly*ny*.62+.45*nz);
        const edge=Math.max(0,-sx*nx*.83+(.31-sy*.5)*ny-.23*nz);
        const rim=edge*edge*(realistic?.22:.064);
        const half=Math.min(1,Math.max(0,(facing+nz)/1.773));
        const spec=Math.pow(half,mat.power);
        const glint=mat.specular*spec*(.85+spec*spec*.84+variation*2.3);
        if(mat.role===3)coverage+=(1-coverage)*Math.min(1,spec*spec*.82);
        const ambient=realistic?.169+.092*ny+.11*nz:.47+.057*ny+.071*nz;
        const direct=(realistic?.914:.616)*keyLight;
        const bounce=(realistic?.28:.18)*fill;
        const picked=mat.selected?.12*(1-nz)*(1-nz):0;
        const texture=visibility*(1+variation)*(realistic?.94:1);
        const litR=baseR*(ambient+direct*1.065+bounce*.74)*texture+visibility*(glint+rim*.57)+mat.er+picked*.16;
        const litG=baseG*(ambient+direct+bounce*.91)*texture+visibility*(glint*.99+rim*.83)+mat.eg+picked;
        const litB=baseB*(ambient+direct*.938+bounce*1.08)*texture+visibility*(glint*.989+rim)+mat.eb+picked*.83;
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
