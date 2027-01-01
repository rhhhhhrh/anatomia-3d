import * as T from "three";
import type {CarpPixels} from "./carpRecords";

export type PixelArea={pixels:number;changed:number;absolute:number;peak:number;squares:number};
export type PixelStats={
 subject:PixelArea;frame:PixelArea;missing:number;outside:number;intersection:number;
 x:number;y:number;regions:PixelArea[]
};
const empty=():PixelArea=>({pixels:0,changed:0,absolute:0,peak:0,squares:0});
export const newStats=():PixelStats=>({
 subject:empty(),frame:empty(),missing:0,outside:0,intersection:0,
 x:-1,y:-1,regions:Array.from({length:13},empty)
});
export const mae=(a:PixelArea)=>a.pixels?a.absolute/(3*a.pixels):null;
export const rmse=(a:PixelArea)=>a.pixels?Math.sqrt(a.squares/(3*a.pixels)):null;
export const overlap=(a:PixelStats)=>a.subject.pixels?a.intersection/a.subject.pixels:0;

function add(area:PixelArea,r:number,g:number,b:number,alpha:boolean){
 area.pixels++;
 if(!r&&!g&&!b&&!alpha)return;
 area.changed++;
 area.absolute+=r+g+b;area.squares+=r*r+g*g+b*b;
 area.peak=Math.max(area.peak,r,g,b);
}

// Include missing and excess geometry. Measuring just the intersection
// would allow a renderer to improve its score by dropping difficult areas.
// Frame RGB includes the original background; the 3D stage is flat white.
export function compareTile(stats:PixelStats,photo:CarpPixels,subject:Uint8Array,
 rendered:Uint8Array,x0:number,y0:number,w:number,h:number,delta?:Uint8ClampedArray,
 regions?:Uint8Array){
 if(![x0,y0,w,h,photo.width,photo.height].every(Number.isSafeInteger)||
    x0<0||y0<0||w<1||h<1||x0+w>photo.width||y0+h>photo.height||
    photo.width*photo.height!==subject.length||rendered.length<4*w*h||
    photo.data.length!==subject.length*4||delta&&delta.length!==photo.data.length||
    regions&&regions.length!==subject.length)
  throw Error("Inconsistent measurement tile");
 for(let j=0;j<h;j++){
  let p=(j+y0)*photo.width+x0,k=(h-j-1)*w*4;
  for(let i=0;i<w;i++,p++,k+=4){
   const seen=rendered[k+3]>127,inside=subject[p]!==0;
   const a=4*p;
   const r=Math.abs((seen?rendered[k]:255)-photo.data[a]);
   const g=Math.abs((seen?rendered[k+1]:255)-photo.data[a+1]);
   const b=Math.abs((seen?rendered[k+2]:255)-photo.data[a+2]);
   add(stats.frame,r,g,b,false);
   if(inside||seen){
    if(seen&&inside)stats.intersection++;
    else if(inside)stats.missing++;
    else stats.outside++;
    if(stats.x<0&&(r+g+b>0||inside!==seen)){stats.x=i+x0;stats.y=j+y0}
    add(stats.subject,r,g,b,inside!==seen);
    if(regions)add(stats.regions[regions[p]],r,g,b,inside!==seen);
   }
   if(delta){
    const e=Math.min(255,Math.max(r,g,b)*5);
    delta[a]=seen&&!inside?28:inside&&!seen?254:e;
    delta[a+1]=seen&&!inside?211:inside&&!seen?106:.64*e;
    delta[a+2]=seen&&!inside?230:inside&&!seen?57:.34*e;
    delta[a+3]=255;
   }
  }
 }
}

export type PhotoView={encoded?:boolean;scene:T.Scene;camera:T.PerspectiveCamera|T.OrthographicCamera};
export function drawSurvey(renderer:T.WebGLRenderer,model:PhotoView,
 photo:CarpPixels,x:number,y:number,w:number,h:number){
 const {camera,scene}=model;
 camera.setViewOffset(photo.width,photo.height,x,y,w,h);
 try{renderer.render(scene,camera)}finally{camera.clearViewOffset()}
}

export async function measurePixels(renderer:T.WebGLRenderer,model:PhotoView,
 photo:CarpPixels,mask:Uint8Array,signal:AbortSignal,
 options:{regions?:Uint8Array;delta?:Uint8ClampedArray;tile?:number;progress?:(fraction:number)=>void}={}){
 const {width,height}=photo;
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0||
    width*height!==mask.length||photo.data.length!==mask.length*4)throw Error("Invalid image dimensions");
 signal.throwIfAborted();
 const size=Math.min(2048,renderer.capabilities.maxTextureSize,options.tile??1000);
 if(!Number.isSafeInteger(size)||size<16)throw Error("Invalid tile size");
 const w=Math.min(width,size),h=Math.min(height,size);
 const stats=newStats(),buffer=new Uint8Array(w*h*4);
 const old=renderer.getRenderTarget();
 const target=new T.WebGLRenderTarget(w,h,{depthBuffer:true,samples:0});
 // Captured radiance is already display-encoded. A physical material
 // instead writes linear light, which needs the sRGB framebuffer transfer.
 target.texture.colorSpace=model.encoded?T.NoColorSpace:T.SRGBColorSpace;
 const bg=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
 try{
  for(let y=0;y<height;y+=h)for(let x=0;x<width;x+=w){
   signal.throwIfAborted();
   if(renderer.getContext().isContextLost())throw Error("图形上下文已失效");
   const tw=Math.min(w,width-x),th=Math.min(h,height-y);
   target.viewport.set(0,0,tw,th);
   renderer.setRenderTarget(target);
   renderer.setClearColor(0xffffff,0);
   drawSurvey(renderer,model,photo,x,y,tw,th);
   renderer.readRenderTargetPixels(target,0,0,tw,th,buffer);
   renderer.setRenderTarget(old);
   renderer.setClearColor(bg,alpha);
   compareTile(stats,photo,mask,buffer,x,y,tw,th,options.delta,options.regions);
   if(options.progress){
    options.progress(stats.frame.pixels/(width*height));
    await new Promise<void>(resolve=>setTimeout(resolve,0));
   }
  }
 }finally{
  renderer.setRenderTarget(old);renderer.setClearColor(bg,alpha);
  target.dispose();
 }
 signal.throwIfAborted();
 if(stats.frame.pixels!==width*height||!stats.intersection)throw Error("未获得完整标本像素");
 return stats;
}
