import {standardAperture,type Look} from "./appearance";

// Match CSS pixels at minimum. Preserve the actual device density on
// ordinary displays, without allocating huge supersampled HDR attachments.
export function viewportDensity(width:number,height:number,device:number){
 const pixelCount=Math.max(1,width*height);
 const scale=Number.isFinite(device)?device:1;
 return Math.max(1,Math.min(scale,3,Math.sqrt(4032000/pixelCount)));
}

// A window can change monitors without any change to CSS width or height.
export function watchDensity(measure:()=>void,view:Window=window){
 const abort=new AbortController();
 let monitor:MediaQueryList;
 let scale=view.devicePixelRatio;
 const listen=()=>{
   monitor=view.matchMedia("(resolution: "+scale+"dppx)");
   monitor.addEventListener("change",check,{signal:abort.signal});
 };
 function check(){
   const density=view.devicePixelRatio;
   if(scale===density)return;
   monitor.removeEventListener("change",check);
   scale=density;listen();measure();
 }
 listen();
 // A window moved between displays can get a new DPR without receiving
 // either a media query change or a CSS resize. Check before the first
 // interaction too. No polling or per-frame layout reads while idle.
 const options={capture:true,passive:true,signal:abort.signal};
 for(const event of ["focus","pointerdown","wheel","keydown"])view.addEventListener(event,check,options);
 return ()=>abort.abort();
}

// An optional shallow focus is for the resting view. A slow drag can be
// still long enough for the higher quality lighting pass to run. Keep that
// refinement sharp until *all* fingers are lifted.
export class ViewFocus{
 private fingers=new Set<number>();
 private restore=false;
 private abort?:AbortController;

 bind(canvas:HTMLCanvasElement,redraw:()=>void){
   this.dispose();
   const stop=this.abort=new AbortController();
   const opts={capture:true,signal:stop.signal};
   const end=(event?:PointerEvent)=>{
     if(event)this.fingers.delete(event.pointerId);
     else this.fingers.clear();
     if(!this.fingers.size&&this.restore){
       this.restore=false;
       redraw();
     }
   };
   canvas.addEventListener("pointerdown",e=>this.fingers.add(e.pointerId),opts);
   canvas.addEventListener("pointerup",end,opts);
   canvas.addEventListener("pointercancel",end,opts);
   canvas.addEventListener("lostpointercapture",end,opts);
   canvas.ownerDocument.defaultView?.addEventListener("blur",()=>end(),opts);
 }
 aperture(look:Look,still:boolean){
   const depth=look.realistic&&look.cinema&&!look.clay?(look.aperture??standardAperture):0;
   this.restore=this.fingers.size>0&&depth>0;
   return still&&!this.restore?depth:0;
 }
 dispose(){
   this.abort?.abort();this.abort=undefined;
   this.restore=false;this.fingers.clear();
 }
}
