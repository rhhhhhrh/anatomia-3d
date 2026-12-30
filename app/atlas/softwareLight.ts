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

// The laboratory light is fixed in the world. Capture its current
// camera-space direction with the frame, including worker submissions.
// This transient value does not enter the atlas preferences.
type LitView=Look&{benchLight?:[number,number,number]};
export function studio(scene:T.Scene):LitView{
 const view:LitView=normaliseLook(scene.userData.look);
 const l=scene.userData.benchLight;
 if(l&&[l.x,l.y,l.z].every(Number.isFinite)){
  const n=Math.hypot(l.x,l.y,l.z);
  if(n>1e-6&&Number.isFinite(n)){
   view.benchLight=[l.x/n,l.y/n,l.z/n];
   const ev=scene.userData.look?.exposure;
   if(Number.isFinite(ev))view.exposure=Math.min(1.35,Math.max(.55,ev));
  }
 }
 return view;
}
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
// Precompute one trilinear polynomial per cell. A sample reads a single
// contiguous block, still evaluating all three axes at every visible point.
let cells:Float32Array;
function makeCells(){
  const field=new Float32Array(32*32*32);
  const coeff=new Float32Array(8*field.length);
  let seed=8887;
  for(let i=0;i<field.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    field[i]=seed/2147483648-1;
  }
  for(let i=0,k=0;i<field.length;i++,k+=8){
    const dx=(i&31)===31?-31:1;
    const dy=((i>>5)&31)===31?-31*32:32;
    const dz=(i>>10)===31?-31*1024:1024;
    const a=field[i],b=field[i+dx]-a,c=field[i+dy]-a,d=field[i+dx+dy]-a-b-c;
    const j=i+dz;
    const e=field[j],f=field[j+dx]-e,g=field[j+dy]-e,h=field[j+dx+dy]-e-f-g;
    coeff[k]=a;coeff[k+1]=b;coeff[k+2]=c;coeff[k+3]=d;
    coeff[k+4]=e-a;coeff[k+5]=f-b;coeff[k+6]=g-c;coeff[k+7]=h-d;
  }
  return coeff;
}
function noise(x:number,y:number,z:number){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
  const at=(((iz&31)<<10)|((iy&31)<<5)|(ix&31))*8;
  const u=x-ix,v=y-iy,w=z-iz;
  return cells[at]+u*cells[at+1]+v*(cells[at+2]+u*cells[at+3])+
    w*(cells[at+4]+u*cells[at+5]+v*(cells[at+6]+u*cells[at+7]));
}

export const contactMargin=23;
type Samples={dx:number;dy:number;distance:number;weight:number}[][];
function distribution(width:number,height:number,lx:number,ly:number){
  const sets:Samples=[];
  const radius=Math.max(6,Math.min(contactMargin,Math.min(width,height)*.024));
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

// Cache a smooth specular response by roughness. Linear interpolation keeps
// the glint stable as the eye moves, without a power operation per fragment.
const highlights=new Map<number,Float32Array>();
function highlight(power:number){
  let table=highlights.get(power);
  if(!table){
    if(highlights.size>=32)highlights.clear();
    table=new Float32Array(4097);
    for(let i=0;i<=4096;i++)table[i]=(i/4096)**power;
    highlights.set(power,table);
  }
  return table;
}
// Linear-light pigment of the unlabelled porous matrix. Local field
// frequencies are in model units, independent of section UV resolution.
const boneWall={r:.50,g:.27,b:.15,frequency:10.8};
const lungWall={r:.55,g:.17,b:.143,frequency:5.2};
function prepare(s:Surface,look:Look,emboss:boolean,scale:number){
  const mat=s.material;
  const m=s.normals.elements;
  const finish=finishes[mat.userData.tissue]??finishes.organ;
  const roughness=Number.isFinite(mat.roughness)?mat.roughness:.6;
  const power=14+118*(1-roughness)**2;
  const specular=look.realistic?finish.sheen*(1.60-.92*roughness):.027;
  const intensity=mat.emissiveIntensity??1;
  const ocular=look.realistic?mat.userData.ocular as T.Vector4|undefined:undefined;
  const role=ocular?.w??0;
  const cut=mat.userData.cutSurface as {data:Uint8Array;width:number;height:number}|undefined;
  const coords=s.coords;
  const wall=cut&&s.stride===4&&s.color instanceof Float32Array?
    finish===finishes.bone?boneWall:finish===finishes.lung?lungWall:undefined:undefined;
  const plane=mat.userData.guide as T.Vector4|undefined;
  // These caches belong to this frame, and are filled only for triangles
  // surviving the depth test. Motion, guide edits and relighting start fresh.
  const faces=Math.floor((s.end-s.first)/3);
  const guide=plane&&plane.x**2+plane.y**2+plane.z**2>.5?{plane,pixels:new Float32Array(faces)}:undefined;
  const relief=coords&&emboss?{ready:new Uint8Array(faces),gain:new Float32Array(2*faces)}:undefined;
  return {
    first:s.first,material:mat,normal:s.normal,position:s.position,index:s.index,
    m0:m[0],m1:m[1],m2:m[2],m3:m[3],m4:m[4],m5:m[5],m6:m[6],m7:m[7],m8:m[8],
    color:s.color,colorFactor:s.colorFactor,stride:s.stride,transparent:s.transparent,
    wallGain:wall?Math.min(1,scale/(wall.frequency*2.5)):0,
    source:s,cut,coords,wall,guide,relief,finish,shine:highlight(look.clay?42:power),specular:specular*(role===1?.085:role===2?.04:1),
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

export function createLighting(frame:Frame,look:LitView,final:boolean){
  const {width,scale,layers,lens}=frame;
  const {azimuth,realistic,exposure}=look;
  const emboss=realistic;
  if(emboss&&!look.clay)cells??=makeCells();
  const materials=frame.surfaces.map(surface=>prepare(surface,look,emboss,scale));
  const lamp=look.benchLight;
  const sx=lamp?lamp[0]:Math.sin(azimuth),sy=lamp?lamp[1]:Math.cos(azimuth);
  const film=!!(look.cinema&&realistic);
  const lx=lamp?sx:(film?.907:.82)*sx,ly=lamp?sy:(film?.907:.82)*sy;
  const lz=lamp?lamp[2]:film?.4205:.5724;
  const halfLength=Math.sqrt(2+2*lz);
  const samples=final&&emboss?distribution(frame.width,frame.height,sx,sy):null;
  const light={x:lx,y:ly,z:lz,scale};
  // Only transparent scenes need a linear-light accumulation row. Its
  // double precision preserves layer compositing before the display curve.
  const blend=layers.length===1?null:new Float64Array(width*4);
  return function illuminate(out:Uint8ClampedArray,y0:number,y1:number,outRow=0){
    const offset=frame.firstRow*width,shift=offset-outRow*width;
    for(let y=y0;y<y1;y++){
      const start=y*width-offset;
      if(blend)blend.fill(0);
      for(let layer=0;layer<layers.length;layer++){
        const {owner,uv}=layers[layer];
        for(let x=0,k=start;x<width;x++,k++){
          const key=owner[k];
          if(!key){
            if(!blend){
              const o=(k+shift)*4;
              out[o]=out[o+1]=out[o+2]=out[o+3]=0;
            }
            continue;
          }
          const mat=materials[(key&surfaceMask)-1],idx=mat.index;
          const face=(key&~backMask)>>>12,i=mat.first+3*face;
          const ia=idx?idx[i]:i,ib=idx?idx[i+1]:i+1,ic=idx?idx[i+2]:i+2;
          const p=ia*3,q=ib*3,r=ic*3;
          const n=mat.normal,v=mat.position;
          // A run belongs to one unmodified triangle (including its facing).
          // Hoist only vertex data. Barycentrics, local texture coordinates,
          // view vector and all light samples remain independent per pixel.
          const smooth=n&&!mat.material.flatShading;
          const u1=smooth?n[p]:0,u2=smooth?n[q]:0,u3=smooth?n[r]:0;
          const t1=smooth?n[p+1]:0,t2=smooth?n[q+1]:0,t3=smooth?n[r+1]:0;
          const w1=smooth?n[p+2]:0,w2=smooth?n[q+2]:0,w3=smooth?n[r+2]:0;
          const x1=v[p],x2=v[q],x3=v[r];
          const y1=v[p+1],y2=v[q+1],y3=v[r+1];
          const z1=v[p+2],z2=v[q+2],z3=v[r+2];
          const color=mat.color,s=mat.stride,f=mat.colorFactor,ca=ia*s,cb=ib*s,cc=ic*s;
          const r1=color?color[ca]:0,r2=color?color[cb]:0,r3=color?color[cc]:0;
          const g1=color?color[ca+1]:0,g2=color?color[cb+1]:0,g3=color?color[cc+1]:0;
          const b1=color?color[ca+2]:0,b2=color?color[cb+2]:0,b3=color?color[cc+2]:0;
          const wall=emboss?mat.wall:undefined;
          const h1=wall&&color?1-color[ca+3]:0,h2=wall&&color?1-color[cb+3]:0,h3=wall&&color?1-color[cc+3]:0;
          for(;;){
            const packed=uv[k];
            const b=(packed&65535)/65535,c=(packed>>>16)/65535,a=1-b-c;
            let u:number,t:number,w:number;
            if(smooth){
              u=a*u1+b*u2+c*u3;
              t=a*t1+b*t2+c*t3;
              w=a*w1+b*w2+c*w3;
            }else{
              const dx=x2-x1,dy=y2-y1,dz=z2-z1;
              const ex=x3-x1,ey=y3-y1,ez=z3-z1;
              u=dy*ez-dz*ey;t=dz*ex-dx*ez;w=dx*ey-dy*ex;
            }
            let nx=mat.m0*u+mat.m3*t+mat.m6*w,ny=mat.m1*u+mat.m4*t+mat.m7*w,nz=mat.m2*u+mat.m5*t+mat.m8*w;
            const vx=lens?(lens.cx-x)/lens.focal:0,vy=lens?(y-lens.cy)/lens.focal:0;
            const inv=lens?1/Math.sqrt(1+vx*vx+vy*vy):1;
            const unit=(key&backMask?-1:1)/Math.sqrt(nx*nx+ny*ny+nz*nz||1);
            nx*=unit;ny*=unit;nz*=unit;
            let baseR=mat.cut?1:mat.red,baseG=mat.cut?1:mat.green,baseB=mat.cut?1:mat.blue;
            let coverage=mat.opacity;
            if(mat.ocular&&mat.iris){
              const eye=mat.ocular;
              const u=(a*x1+b*x2+c*x3-eye.x)*eye.z+.5;
              const t=(a*y1+b*y2+c*y3-eye.y)*eye.z+.5;
              const row=Math.min(irisSize-1,Math.max(0,Math.floor(t*irisSize)));
              const col=Math.min(irisSize-1,Math.max(0,Math.floor(u*irisSize)));
              const off=4*(row*irisSize+col);
              baseR=pigmentChannel[mat.iris[off]];baseG=pigmentChannel[mat.iris[off+1]];baseB=pigmentChannel[mat.iris[off+2]];
            }else if(mat.role===2){baseR=.0025;baseG=.004;baseB=.0055}
            else if(mat.role===3){baseR*=.10;baseG*=.155;baseB*=.155}
            if(color){
              baseR*=f*(a*r1+b*r2+c*r3);
              baseG*=f*(a*g1+b*g2+c*g3);
              baseB*=f*(a*b1+b*b2+c*b3);
              if(s===4&&mat.transparent&&!mat.wall)coverage*=f*(a*color[ca+3]+b*color[cb+3]+c*color[cc+3]);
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
              let pigmentR:number,pigmentG:number,pigmentB:number;
              const st=mat.coords,{data,width:w,height:h}=mat.cut;
              const u=a*st[ia*2]+b*st[ib*2]+c*st[ic*2];
              const t=a*st[ia*2+1]+b*st[ib*2+1]+c*st[ic*2+1];
              const px=Math.min(w-1,Math.max(0,u*w-.5)),py=Math.min(h-1,Math.max(0,t*h-.5));
              const col=Math.floor(px),row=Math.floor(py);
              const at=4*(row*w+col);
              if(col+1<w&&row+1<h){
                const j=at+4*w;
                pigmentR=pigment(data,at,j,px-col,py-row);
                pigmentG=pigment(data,at+1,j+1,px-col,py-row);
                pigmentB=pigment(data,at+2,j+2,px-col,py-row);
              }else{
                pigmentR=pigmentChannel[data[at]];pigmentG=pigmentChannel[data[at+1]];pigmentB=pigmentChannel[data[at+2]];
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
              if(wall){
                const weight=a*h1+b*h2+c*h3;
                if(weight>.002){
                  // A vertical wall can share one texel over its entire
                  // depth. Replace stretched albedo and height together.
                  const hz=wall.frequency;
                  const x=hz*(a*x1+b*x2+c*x3),y=hz*(a*y1+b*y2+c*y3),z=hz*(a*z1+b*z2+c*z3);
                  const fleck=noise(.8*x-.6*y,.48*x+.64*y-.6*z,.36*x+.48*y+.8*z)*mat.wallGain;
                  const tone=1+.24*fleck;
                  pigmentR+=(wall.r*tone-pigmentR)*weight;
                  pigmentG+=(wall.g*tone-pigmentG)*weight;
                  pigmentB+=(wall.b*tone-pigmentB)*weight;
                  variation+=(.072*fleck-variation)*weight;
                }
              }
              baseR*=pigmentR;baseG*=pigmentG;baseB*=pigmentB;
            }else if(emboss){
              const {scale:freq,grain,variation:strength}=mat.finish;
              const px=freq*(a*x1+b*x2+c*x3),py=freq*(a*y1+b*y2+c*y3);
              const pz=freq*(a*z1+b*z2+c*z3);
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
            const half=norm>1e-6?Math.min(1,Math.max(0,(facing+nv)/norm)):0;
            const index=half*4096,leftIndex=Math.min(4095,index|0),table=mat.shine;
            const spec=table[leftIndex]+(index-leftIndex)*(table[leftIndex+1]-table[leftIndex]);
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
              const d=Math.abs(g.x*(a*x1+b*x2+c*x3)+g.y*(a*y1+b*y2+c*y3)+g.z*(a*z1+b*z2+c*z3)+g.w)*factor;
              if(factor>0&&d<2.3){
                const line=Math.min(1,Math.max(0,1.77-d));
                litR=litR*.43*(1-line)+line*1.84;litG=litG*.43*(1-line)+line*.94;litB=litB*.43*(1-line)+line*.16;
              }
            }
            if(blend){
              const j=x*4,left=1-coverage;
              blend[j]=blend[j]*left+litR*coverage;
              blend[j+1]=blend[j+1]*left+litG*coverage;
              blend[j+2]=blend[j+2]*left+litB*coverage;
              blend[j+3]=blend[j+3]*left+coverage;
            }else{
              const o=(k+shift)*4;
              if(!coverage)out[o]=out[o+1]=out[o+2]=out[o+3]=0;
              else{
                const gain=exposure/coverage;
                out[o]=channel(litR*coverage*gain);
                out[o+1]=channel(litG*coverage*gain);
                out[o+2]=channel(litB*coverage*gain);
                out[o+3]=255*coverage;
              }
            }
            if(x+1===width||owner[k+1]!==key)break;
            x++;k++;
          }
        }
      }
      if(blend)for(let j=0,o=(start+shift)*4;j<blend.length;j+=4,o+=4){
        const alpha=blend[j+3];
        if(!alpha){out[o]=out[o+1]=out[o+2]=out[o+3]=0;continue}
        const gain=exposure/alpha;
        out[o]=channel(blend[j]*gain);out[o+1]=channel(blend[j+1]*gain);out[o+2]=channel(blend[j+2]*gain);out[o+3]=255*alpha;
      }
    }
  };
}
