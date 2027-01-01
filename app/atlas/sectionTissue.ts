import * as T from "three";
import type {Part} from "./catalog";
import type {SectionGrid} from "./sectionVessels";
import {profile} from "./appearance";
import {fibreDirection} from "./tissueFinish";
import {fibreBundles} from "./sectionBundles";
import {longBone} from "./longBone";
import {makeRegions,region,type Regions} from "./sectionRegions";
import {renalMaterial} from "./renalTissue";
import {airwayCollar,type BranchVolume} from "./branchVolume";

export type SectionTexture={
 width:number;height:number;
 /** sRGB colour plus an unsigned relief channel. Alpha is not opacity. */
 pixels:Uint8Array<ArrayBuffer>;
 /** One UV per cap vertex, in upload order (flipY=false). */
 uv:Float32Array;
 label:string;
 regions?:Regions;
};

const clamp=(x:number)=>x<0?0:x>1?1:x;
const smooth=(x:number)=>{x=clamp(x);return x*x*(3-2*x)};


// The display mesh and its pigment field use the same basis and the same
// undeformed coordinates. Their resolutions are independent.
export {projection as sectionProjection,noise as tissueNoise,fascia as bundleBoundary,material as sectionMaterial};

// Choose a well-conditioned triangle across the whole cap. Picking a face
// directly is unreliable on the narrow trapezoids surrounding cavities.
// Canonicalizing the normal makes both windings use the same texture frame.
function projection(g:T.BufferGeometry,detail:number){
 const pos=g.getAttribute("position");
 if(!pos||pos.itemSize!==3||pos.count<3)return;
 const origin=new T.Vector3().fromBufferAttribute(pos,0);
 const point=new T.Vector3(),line=new T.Vector3(),normal=new T.Vector3();
 for(let i=1;i<pos.count;i++){
  point.fromBufferAttribute(pos,i).sub(origin);
  if(point.lengthSq()>line.lengthSq())line.copy(point);
 }
 for(let i=1;i<pos.count;i++){
  point.fromBufferAttribute(pos,i).sub(origin).cross(line);
  if(point.lengthSq()>normal.lengthSq())normal.copy(point);
 }
 if(normal.lengthSq()<=1e-18*line.lengthSq()**2)return;
 normal.normalize();
 const {x,y,z}=normal,major=Math.max(Math.abs(x),Math.abs(y),Math.abs(z));
 if((Math.abs(z)===major?z:Math.abs(y)===major?y:x)<0)normal.negate();
 const u=Math.abs(normal.x)<.92?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
 u.addScaledVector(normal,-u.dot(normal)).normalize();
 const v=new T.Vector3().crossVectors(normal,u);
 const uv=new Float32Array(pos.count*2);
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 const eps=Math.max(origin.length()*5e-7,line.length()*1e-5,1e-7);
 for(let i=0;i<pos.count;i++){
  point.fromBufferAttribute(pos,i).sub(origin);
  if(Math.abs(point.dot(normal))>eps)return;
  const x=point.dot(u),y=point.dot(v);
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);
  minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  uv[i*2]=x;uv[i*2+1]=y;
 }
 const dx=maxX-minX,dy=maxY-minY,long=Math.max(dx,dy);
 if(!Number.isFinite(long)||Math.min(dx,dy)<=0)return;
 const target=Math.max(16,Math.min(1024,Number.isFinite(detail)?Math.round(detail):640));
 const pad=Math.min(5,Math.floor(target/6)),step=long/(target-2*pad);
 const width=Math.min(target,Math.ceil(dx/step)+pad*2);
 const height=Math.min(target,Math.ceil(dy/step)+pad*2);
 const left=(width-dx/step)*.5-minX/step,top=(height-dy/step)*.5-minY/step;
 for(let i=0;i<uv.length;i+=2){
  uv[i]=uv[i]/step+left;
  uv[i+1]=uv[i+1]/step+top;
 }
 // Texture samples are at the pixel centres. Transform the grid into
 // original object coordinates before evaluating any material patterns.
 u.multiplyScalar(step);v.multiplyScalar(step);
 origin.addScaledVector(u,.5-left).addScaledVector(v,.5-top);
 return {width,height,uv,origin,u,v,step};
}

// Rasterize the union of the cap triangles. The distance transform is
// driven by actual coverage, so shared edges, unwelded strips and invisible
// triangulation diagonals do not create extra cortical borders.
function border(g:T.BufferGeometry,uv:Float32Array,w:number,h:number){
 const index=g.index,vertices=uv.length/2,count=index?.count??vertices;
 if(count<3||count%3)return;
 const dist=new Uint16Array(w*h);
 let area=false;
 for(let i=0;i<count;i+=3){
  const a=(index?index.getX(i):i)*2,b=(index?index.getX(i+1):i+1)*2,c=(index?index.getX(i+2):i+2)*2;
  if(Math.max(a,b,c)>=uv.length||Math.min(a,b,c)<0)return;
  let x0=uv[a],y0=uv[a+1],x1=uv[b],y1=uv[b+1],x2=uv[c],y2=uv[c+1];
  if(y0>y1){[x0,x1]=[x1,x0];[y0,y1]=[y1,y0]}
  if(y1>y2){[x1,x2]=[x2,x1];[y1,y2]=[y2,y1]}
  if(y0>y1){[x0,x1]=[x1,x0];[y0,y1]=[y1,y0]}
  const slope=(x2-x0)/(y2-y0),lower=(x1-x0)/(y1-y0),upper=(x2-x1)/(y2-y1);
  for(let j=Math.ceil(y0-.5);j+.5<y2;j++){
   const y=j+.5;
   const l=x0+(y-y0)*slope,r=y<y1?x0+(y-y0)*lower:x1+(y-y1)*upper;
   const lo=Math.ceil(Math.min(l,r)-.5),hi=Math.ceil(Math.max(l,r)-.5);
   if(hi>lo){
    area=true;
    dist.fill(65535,j*w+lo,j*w+hi);
   }
  }
 }
 if(!area)return;
 // A 5/7 chamfer metric is accurate to a small fraction of the widths
 // used for the softly varying edges. The guard texels stay outside.
 let deepest=0;
 for(let i=w;i<dist.length-w;i++)if(dist[i]){
  dist[i]=Math.min(dist[i-1]+5,dist[i-w]+5,dist[i-w-1]+7,dist[i-w+1]+7);
 }
 for(let i=dist.length-w-1;i>=w;i--)if(dist[i]){
  const d=Math.min(dist[i],dist[i+1]+5,dist[i+w]+5,dist[i+w-1]+7,dist[i+w+1]+7);
  dist[i]=d;
  deepest=Math.max(deepest,d);
 }
 if(deepest)return {dist,deepest};
}

// A small periodic three-dimensional lattice, shared by every section.
// All frequencies and colours below are illustrative, not measurements.
// Repeat one plane at each far edge. All eight neighbours of a sample
// are then fixed offsets, even when the original 3-D point wraps a tile.
const pitch=33,slice=pitch*pitch;
const lattice=new Float32Array(pitch**3);
let seed=0x7790451;
for(let z=0;z<pitch;z++)for(let y=0;y<pitch;y++)for(let x=0;x<pitch;x++){
 const i=x+y*pitch+z*slice;
 if(x===32||y===32||z===32){
  lattice[i]=lattice[(x&31)+pitch*(y&31)+slice*(z&31)];
 }else{
  seed=(Math.imul(1664525,seed)+1013904223)|0;
  lattice[i]=seed/2147483648;
 }
}
function noise(x:number,y:number,z:number){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
 let a=x-i,b=y-j,c=z-k;
 a*=a*(3-2*a);b*=b*(3-2*b);c*=c*(3-2*c);
 const s=(i&31)+pitch*(j&31)+slice*(k&31);
 const p=(1-a)*lattice[s]+a*lattice[s+1];
 const q=(1-a)*lattice[s+pitch]+a*lattice[s+pitch+1];
 const u=(1-a)*lattice[s+slice]+a*lattice[s+slice+1];
 const v=(1-a)*lattice[s+slice+pitch]+a*lattice[s+slice+pitch+1];
 return (p+(q-p)*b)*(1-c)+(u+(v-u)*b)*c;
}

// Irregular bundle outlines in the two directions across the muscle.
// The 3-D warp supplied by the caller carries the boundaries along a
// longitudinal cut, so the strands stay continuous across neighbouring caps.
function fascia(x:number,y:number,sharpness=10){
 const a=Math.floor(x),b=Math.floor(y);
 let first=4,second=4;
 for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
  const hash=(i*971+j*1577)&16383;
  const key=2*(hash&15)+pitch*((hash>>4)&31)+slice*(hash>>9);
  const u=i+.5+.41*lattice[key]-x,v=j+.5+.41*lattice[key+1]-y;
  const d=u*u+v*v;
  if(d<first){second=first;first=d}
  else if(d<second)second=d;
 }
 return smooth(1.12-sharpness*(second-first));
}

const generic=0,bone=1,muscle=2,heart=3,lung=4,liver=5,kidney=6;
const labels=["组织切面","骨切面 · 致密边缘与骨小梁","肌肉切面 · 肌束走向","心肌切面 · 交错纤维",
 "肺切面 · 细网状质感","肝切面 · 细颗粒质感","肾切面 · 深浅过渡"];
function material(p:Part){
 const {tissue,pigment,span:outerSpan}=profile(p);
 const kind=tissue==="bone"?bone:tissue==="muscle"?muscle:tissue==="heart"?heart:tissue==="lung"?lung:
   /(?:^|-)liver$/.test(p.id)?liver:/(?:^|-)kidney(?:s|-[lr])?$/.test(p.id)?kidney:generic;
 const rgb=parseInt(pigment.slice(1),16);
 const [a,b,c]=p.size;
 const span=Math.max(4,Math.min(96,Math.min(a,b,c)*1.12));
 // Rotate the whole orthonormal frame with the model-space fibre axis.
 // A shortest rotation avoids swapping transverse axes on oblique muscles.
 const across=new T.Vector3(1,0,0),axis=new T.Vector3(0,1,0),depth=new T.Vector3(0,0,1);
 if(kind===muscle||kind===heart){
  const fibre=new T.Vector3().fromArray(fibreDirection(p)).normalize();
  const rotation=new T.Quaternion().setFromUnitVectors(axis,fibre);
  axis.copy(fibre);
  across.applyQuaternion(rotation);
  depth.applyQuaternion(rotation);
 }
 function orient(v:T.Vector3){
  const {x,y,z}=v.multiplyScalar(1/span);
  if(kind===muscle)return v.set(v.dot(across),v.dot(axis),v.dot(depth));
  if(kind===heart)return v; // Bend in the model frame before projection.
  return v.set(.8*x+.6*y,-.48*x+.64*y+.6*z,.36*x-.48*y+.8*z);
 }
 return {kind,span,orient,across,axis,depth,bendScale:span/outerSpan,r:rgb>>16&255,g:rgb>>8&255,b:rgb&255};
}

/**
 * Paint a single planar cap in its undeformed local frame. Both separated
 * halves use this same buffer and UV array, with opposite face winding.
 * Colour continues through the margin so bilinear samples never pick up a
 * transparent or black border. Only the caller's triangles define coverage.
 */
export function sectionTissue(geometry:T.BufferGeometry,part:Part,detail=640,
  paint?:(grid:SectionGrid,bytes:Uint8ClampedArray)=>void,branches?:BranchVolume):SectionTexture|undefined{
 const plane=projection(geometry,detail);
 if(!plane)return;
 const {width,height,uv,origin,u,v,step}=plane;
 const frame=material(part);
 const {kind,span,orient,r:r0,g:g0,b:b0}=frame;
 const bundles=kind===muscle||kind===heart?fibreBundles(frame,kind===heart,noise,fascia):undefined;
 // Retain 80% of each muscle's pigment shift from the reference psoas
 // (#af4840 outside and #a9413b inside), with the same heart palette.
 const muscleR=kind===heart?150:169+.8*(r0-175);
 const muscleG=kind===heart?54:65+.8*(g0-72);
 const muscleB=kind===heart?48:59+.8*(b0-64);
 const canal=longBone(part,span),kidneySample=renalMaterial(part,span,branches,noise);
 const collar=airwayCollar(part.id,part.center,span,branches);
 const field=border(geometry,uv,width,height);
 if(!field)return;
 const {dist,deepest}=field;
 const grid=paint||canal||kidneySample||collar?{width,height,step,origin:origin.clone(),u:u.clone(),v:v.clone()}:undefined;
 origin.sub(new T.Vector3().fromArray(part.center));
 // Float32 shell points a metre from the model origin have ~0.0001 mm
 // resolution. Stabilize only the material grid at that precision so two
 // crossing planes agree even at the steepest fine filament. Never shift
 // the actual cut, the native UVs or the grid for measured openings.
 let sampleStep=step;
 if(bundles&&step>.001){
   const halfW=(width-1)*.5,halfH=(height-1)*.5,size=Math.max(width,height);
   origin.addScaledVector(u,halfW).addScaledVector(v,halfH).multiplyScalar(1e4).round().multiplyScalar(.0001);
   sampleStep=Math.round(step*size*1e4)/(1e4*size);
   u.multiplyScalar(sampleStep/step);v.multiplyScalar(sampleStep/step);
   origin.addScaledVector(u,-halfW).addScaledVector(v,-halfH);
 }
 orient(origin);orient(u);orient(v);
 for(let i=0;i<uv.length;i+=2){uv[i]/=width;uv[i+1]/=height}
 const length=sampleStep/span;
 // The larger features do not need the full sampling rate of the fine
 // grain. Sampling them on a two-texel grid also softens subpixel seams.
 const shift=!bundles&&Math.max(width,height)>=384?1:0,stride=1<<shift;
 const nx=Math.ceil((width-1)/stride)+1,ny=Math.ceil((height-1)/stride)+1;
 const samples=new Uint8ClampedArray(nx*ny*4);
 // Do not evaluate the high-frequency bundle field in the empty chamber.
 // Keep a guard of five texels so the real outline always samples tissue.
 const support=bundles?new Uint8Array(width*height):undefined;
 if(support){
  for(let y=0;y<height;y++){
   let x=0;
   while(x<width){
    while(x<width&&!dist[y*width+x])x++;
    if(x===width)break;
    const left=Math.max(0,x-5);
    while(x<width&&dist[y*width+x])x++;
    const right=Math.min(width,x+5);
    for(let row=Math.max(0,y-5);row<=Math.min(height-1,y+5);row++){
     support.fill(1,row*width+left,row*width+right);
    }
   }
  }
 }
 const regions=grid&&(canal||kidneySample||collar)?makeRegions(grid,nx,ny,stride):undefined;
 const extent=Math.max(5,Math.min(deepest*(kind===kidney?.46:.21),(kind===kidney?.18:.048)*5/length));
 // Fade the smallest structures before they become subpixel.
 const fine=clamp((1/length-46)/89),grain=clamp((1/length-118)/176);
 // Broaden thin seams while reducing their contrast if their projected
 // width is smaller than a pair of samples in the colour grid.
 const sharpness=Math.max(2,10/(1+300*length*stride));
 const seamGain=Math.sqrt(.1*sharpness);
 let offset=0;
 for(let j=0;j<ny*stride;j+=stride){
  const ox=origin.x+j*v.x,oy=origin.y+j*v.y,oz=origin.z+j*v.z;
  for(let i=0;i<nx*stride;i+=stride,offset+=4){
   if(support&&!support[j*width+i]){
     samples[offset]=muscleR;
     samples[offset+1]=muscleG;
     samples[offset+2]=muscleB;
     samples[offset+3]=128;
     continue;
   }
   const x=ox+i*u.x,y=oy+i*u.y,z=oz+i*u.z;
   const d=i<width&&j<height?dist[j*width+i]:0;
   const wide=noise(x*4.6+1.4,y*4.6+.3,z*4.6-2.7);
   const mid=noise(x*11.7+.2,y*11.7-1.5,z*11.7+.6);
   let r,g,b,h;
   if(kind===bone){
    // Vary thickness and spacing across the section. Dense patches and
    // short connecting struts overlap instead of tracing every noise contour.
    const tx=x+.019*wide,ty=y+.013*mid,tz=z+.014*(wide-mid);
    const drift=noise(tx*15.8+2.1,ty*18.9+.5,tz*13.2+4.6);
    const web=noise(tx*45.1+.25*drift,ty*36.5-.29*drift,tz*41.7+2.2);
    const cross=fine*noise(tx*84.3-.7,ty*72.6-1.1,tz*87.4+6.2);
    const pore=grain*noise(tx*146+3.6,ty*139+1.3,tz*133+.3);
    const density=smooth(.57+.75*drift+.42*wide+.72*cross);
    const beam=smooth(.86+.27*density-3.71*Math.abs(web+.23*cross+.08*pore+.16*drift));
    const bridge=fine*smooth(.88-2.51*Math.abs(cross-.19*pore+.23*web));
    const mineral=smooth(2.6*(web*.37+cross*.52+.28*pore+.39*drift-.16));
    const trabecula=Math.max(beam*(.23+.61*density),bridge*(.22+.15*mid+.16*web),.58*mineral);
    const cortex=smooth((1.60-d/extent+.21*mid+.23*drift+.11*cross)*.75);
    const solid=cortex+(1-cortex)*trabecula;
    const m=13*wide+14*mid+11*drift+12*cross+18*pore;
    const hue=m*(1-.77*solid);
    r=165+72*solid+hue;g=102+113*solid+hue;b=68+109*solid+hue*.86;
    h=95+67*solid+(22-14*cortex)*pore+10*cross+6*mid;
    const medulla=canal?.sample(x,y,z);
    if(medulla){
     if(regions)regions.codes[offset/4]=medulla.marrow>.57?region.marrow:medulla.cortex>.57?region.cortex:region.plain;
     medulla.paint(r,g,b,h);
     r=medulla.r;g=medulla.g;b=medulla.b;h=medulla.h;
    }
   }else if(bundles){
     const cardiac=kind===heart;
     const {u:s,v:t,a,body,strand,rib,gap,fork,silver}=bundles(x,y,z,sharpness,fine>0);
     const filament=fine*rib;
     const silk=grain*noise(252*s+.33*filament,21*a+.36*strand,(cardiac?110:183)*t-.23*body);
     const thread=grain*smooth((silk+.16*filament-.19)*2.96)*(.28+.72*silver);
     const pale=seamGain*(gap*(.23+.93*silver)+.38*fork*silver)+.45*thread;
     const tone=13*wide+14*mid+16*body+20*strand+15*filament+16*silk-10*fork;
     r=muscleR+tone+(cardiac?38:48)*pale;
     g=muscleG+tone*.71+(cardiac?64:83)*pale;
     b=muscleB+tone*.61+(cardiac?48:65)*pale;
     h=132+.64*tone+11*silk-22*gap-11*fork+18*thread;
   }else if(kind===lung){
    // Broad groups of soft depressions and a delicate, discontinuous mesh.
    const cloud=noise(x*21+.31*mid,y*23+.51*wide,z*19-.47*mid);
    const net=noise(x*49+.28*cloud,y*52+.7,z*45-.27*mid);
    const lace=fine*noise(x*101-.13*cloud,y*110+.7,z*108-.4);
    const hollow=smooth(.4+1.35*net+.89*lace+.65*cloud);
    const ridge=smooth(1.14-4.35*Math.abs(net+.26*lace))*(.73+.46*mid-.27*cloud+.20*wide);
    const m=16*wide+12*mid+12*cloud+10*lace-20*hollow;
    r=194+37*ridge+m;g=110+44*ridge+m;b=102+36*ridge+m*.87;
    h=120+41*ridge-23*hollow+16*lace+10*mid;
    if(collar){
      const ring=collar(x,y,z,mid),baseTone=13*cloud+8*lace+9*mid;
      if(regions)regions.codes[offset/4]=ring>.5?region.bronchial:region.lung;
      r+=(231+baseTone-r)*ring;g+=(183+baseTone-g)*ring;b+=(156+baseTone-b)*ring;
      h+=(149+baseTone-h)*ring;
    }
   }else if(kidneySample){
    const {core,papilla,lining,fat,fibre,fleck,strand,margin,rind}=kidneySample(x,y,z,wide,mid,fine);
    if(regions)regions.codes[offset/4]=lining>.5?region.duct:fat>.5?region.sinus:core>.5?region.pyramid:region.renal;
    const cortex=1-core-fat-lining;
    const spots=fine*noise(x*85+.33*wide,y*74+.21*mid,z*79);
    const lobe=smooth((Math.abs(fleck+.16*mid)-.09)*5);
    const pulp=14*wide+10*mid+12*fleck+11*spots+8*smooth(3.2*(spots-.39))-16*rind;
    const rays=9*wide+7*mid+48*fibre+21*strand+6*spots;
    const cushion=12*wide+16*lobe+9*mid+7*spots;
    const edge=7*mid+8*spots;
    const seam=margin*(16-8*wide+13*spots);
    r=(148+pulp)*cortex+(187+rays)*core+(207+cushion)*fat+(227+edge)*lining+23*papilla-seam;
    g=(59+.77*pulp)*cortex+(98+.89*rays)*core+(154+cushion)*fat+(177+edge)*lining+29*papilla-.77*seam;
    b=(51+.67*pulp)*cortex+(79+.72*rays)*core+(100+.82*cushion)*fat+(139+edge)*lining+23*papilla-.56*seam;
    h=123+8*mid+7*spots+(29*fibre+14*strand)*core+10*fleck*cortex+fat*(28*lobe-14)+18*lining-.74*seam;
   }else if(kind===kidney){
    // The centre shapes the grain direction, while the real outer edge
    // controls how far the finely mottled outer zone reaches.
    const ray=1/(.195+Math.sqrt(x*x+y*y+z*z));
    const broad=noise(x*ray*14+.13*mid,y*ray*14+.22*wide,z*ray*14-.6);
    const brush=smooth(1.91-37*ray*length*stride)*noise(x*ray*42+.21*wide,y*ray*42-.15*mid,z*ray*42+.23*broad);
    const grainlet=fine*noise(x*69+wide,y*63+.31*mid,z*72+.17*brush);
    const shell=smooth(1.66-d/extent+.15*mid+.065*grainlet+.084*broad);
    const fleck=smooth(3.7*(grainlet-.27))*(.46+.48*shell);
    const m=14*wide+13*mid+broad*(22-16*shell)+brush*(32-21*shell)
      +grainlet*(13+10*shell)+13*fleck;
    r=184-31*shell+m;g=98-37*shell+m*.87;b=75-20*shell+m*.73;
    h=123+(23-12*shell)*brush+(12+13*shell)*grainlet+11*fleck+9*mid;
   }else{
    const fleck=fine*noise(x*59+wide,y*59+.1,z*59+mid);
    const m=16*wide+15*mid+16*fleck;
    if(kind===liver){
     const seam=smooth(1.-8*Math.abs(fleck+.11*mid))*fine;
     r=141+m+13*seam;g=63+.74*m+15*seam;b=51+.63*m+10*seam;
    }else{
     r=r0+m;g=g0+.86*m;b=b0+.78*m;
    }
    h=127+12*mid+24*fleck;
   }
   samples[offset]=r;samples[offset+1]=g;samples[offset+2]=b;samples[offset+3]=h;
  }
 }
 // Reconstruct the slowly varying colour and relief first. Add the finest
 // grain in local 3-D at native resolution, including in the padded margin.
 const bytes=shift?new Uint8ClampedArray(width*height*4):samples;
 const heightGrain=bundles?13:kind===bone?13:kidneySample?10:kind===kidney?23:19;
 const colourGrain=bundles?16:kind===bone?8:12;
 // Roll the surface normal gently into the outer rim and cavity mouths.
 // The height change follows the union of triangles, never a triangle edge.
 // Limit it to a few texels and fade it on small or extremely thin sections.
 const bevel=Math.min(4,.32/step,Math.max(width,height)*.0048,deepest/8);
 const roll=(kind===bone?13:27)*smooth(bevel*.63);
 const slope=1/Math.max(.001,bevel);
 offset=0;
 for(let j=0;j<height;j++){
  const ox=origin.x+j*v.x,oy=origin.y+j*v.y,oz=origin.z+j*v.z;
  const row=(j>>shift)*nx*4,dy=(j&(stride-1))*nx*4;
  for(let i=0;i<width;i++,offset+=4){
   if(support&&!support[offset>>2])continue;
   const first=row+(i>>shift)*4,last=first+dy,dx=(i&(stride-1))*4;
   const dust=grain?grain*noise((ox+i*u.x)*207+11.7,(oy+i*u.y)*207-.8,(oz+i*u.z)*207+9.5):0;
   const margin=dist[j*width+i]*.2;
   const edge=margin>bevel+.25?0:roll*smooth(1-(margin-.25)*slope);
   for(let c=0;c<4;c++){
    const a=first+c,b=last+c;
    const base=(samples[a]+samples[a+dx]+samples[b]+samples[b+dx])*.25;
    bytes[offset+c]=base+(c===3?heightGrain*dust-edge:colourGrain*dust);
   }
  }
 }
 if(grid)paint?.(grid,bytes);
 const label=canal?"长骨 · 骨皮质、骨松质与黄骨髓":kidneySample?"肾组织 · 放射纹与分支":collar?"肺组织 · 支气管与网状孔隙":"";
 return {width,height,pixels:new Uint8Array(bytes.buffer),uv,regions,label:(label||labels[kind])+"（示意）"};
}
