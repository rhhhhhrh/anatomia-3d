import type * as T from "three";
import type {AtlasCamera} from "./spatialView";
import {Rasterizer,type Frame} from "./softwareRaster";
import {createLighting,studio,type Look} from "./softwareLight";

type Request={scene:T.Scene;camera:AtlasCamera;look:Look;presented?:()=>void};

const sizeFor=(w:number,h:number,ratio:number,budget:number)=>{
  const s=Math.min(ratio,Math.sqrt(budget/(w*h)),4096/Math.max(w,h));
  return [Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))] as const;
};

function context(canvas:HTMLCanvasElement){
  const ctx=canvas.getContext("2d",{alpha:true});
  if(!ctx)throw new Error("Canvas 2D unavailable");
  return ctx;
}

// Software triangle renderer for atlas meshes. No DOM overlays or camera
// controls live here. OrbitControls, Raycaster and labels use the same canvas,
// world matrices, camera and clipping planes as the accelerated view.
export class SoftwareRenderer {
  readonly domElement:HTMLCanvasElement;
  onError?:(error:unknown)=>void;
  private readonly ctx:CanvasRenderingContext2D;
  private scratch?:CanvasRenderingContext2D;
  private width=1;
  private height=1;
  private pixelRatio=1;
  private disposed=false;
  private timer?:ReturnType<typeof setTimeout>;
  private active?:Frame;
  private queued?:Request;
  private moving=new Rasterizer();
  private still=new Rasterizer();
  private preview?:ImageData;
  private resolved?:ImageData;
  private previewPixels=114688;

  constructor(canvas:HTMLCanvasElement=document.createElement("canvas")){
    this.domElement=canvas;
    this.ctx=context(canvas);
  }

  setPixelRatio(value:number){
    this.pixelRatio=Number.isFinite(value)&&value>0?value:1;
    this.setSize(this.width,this.height,false);
  }
  setSize(w:number,h:number,updateStyle=true){
    if(this.disposed)return;
    this.cancel();
    this.width=Number.isFinite(w)?Math.max(1,w):1;
    this.height=Number.isFinite(h)?Math.max(1,h):1;
    const [width,height]=sizeFor(this.width,this.height,this.pixelRatio,1800000);
    const canvas=this.domElement;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    if(updateStyle){
      canvas.style.width=this.width+"px";
      canvas.style.height=this.height+"px";
    }
  }

  render(scene:T.Scene,camera:AtlasCamera,presented?:()=>void){
    if(this.disposed)return;
    scene.updateMatrixWorld();
    // A detached or parented camera must be current before projecting vertices.
    camera.updateWorldMatrix(true,false);
    const request={scene,camera,look:studio(scene),presented};
    // Coalesce pointer or pose updates instead of building an animation queue.
    // Always finish one interactive image, even under a steady stream of input.
    // A topic change can hide or detach the previous set of meshes while a
    // preview is being drawn. Never present that obsolete subject afterwards.
    if(this.active&&this.active.surfaces.every(s=>s.object.visible&&s.object.parent!==null)){
      this.queued=request;
      return;
    }
    this.cancel();
    try{this.previewFrame(request)}
    catch(error){
      // Synchronous failures still reach the caller's renderer fallback.
      this.cancel();
      throw error;
    }
  }

  // Continuations run outside the caller's try/catch. Cancel all pending
  // slices before reporting a failure so a retry can render immediately.
  private defer(task:()=>void,delay=0){
    const id=setTimeout(()=>{
      if(this.disposed||id!==this.timer)return;
      this.timer=undefined;
      try{task()}
      catch(error){
        this.cancel();
        this.onError?.(error);
      }
    },delay);
    this.timer=id;
  }

  private previewFrame(request:Request){
    const {scene,camera,look}=request,{width,height}=this.domElement;
    if(width*height<=16384||!this.domElement.ownerDocument){
      this.paint(request,width,height,true,true,()=>request.presented?.());
      return;
    }
    const start=performance.now();
    const [pw,ph]=sizeFor(width,height,1,this.previewPixels);
    this.paint(request,pw,ph,false,false,visible=>{
      this.active=undefined;
      const elapsed=performance.now()-start;
      if(elapsed>38&&this.previewPixels>69632)this.previewPixels=Math.max(69632,Math.floor(this.previewPixels*.72));
      else if(elapsed<18&&this.previewPixels<212992)this.previewPixels=Math.min(212992,Math.ceil(this.previewPixels*1.24));
      if(this.queued){
        const latest=this.queued;this.queued=undefined;
        this.defer(()=>this.previewFrame(latest));
        return;
      }
      if(visible){
        // Resolve fine silhouettes above CSS resolution, including on 1x displays.
        const [fw,fh]=sizeFor(this.width,this.height,Math.max(this.pixelRatio,1.55),1400000);
        this.defer(()=>this.paint({scene,camera,look},fw,fh,true,false,()=>{}),112);
      }
      // Only this complete, current preview can unlock labels and picking.
      // Schedule refinement first so a callback can safely issue a new render.
      request.presented?.();
    });
  }

  private paint({scene,camera,look}:Request,width:number,height:number,final:boolean,sync:boolean,done:(visible:boolean)=>void){
    const raster=final?this.still:this.moving;
    const frame=raster.prepare(scene,camera,width,height);
    if(!frame.surfaces.length){
      this.ctx.clearRect(0,0,this.domElement.width,this.domElement.height);
      done(false);
      return;
    }
    if(!final)this.active=frame;
    const image=this.image(final?this.resolved:this.preview,frame);
    if(final)this.resolved=image;
    else this.preview=image;
    const shade=createLighting(frame,look,final);
    let group=0,next=-1,y=0;
    // The front canvas never sees a partially drawn surface. Short slices
    // also keep a large, newly decoded model from blocking touch events.
    const step=()=>{
      const until=sync?Infinity:performance.now()+(final?11:18);
      while(group<frame.surfaces.length){
        const surface=frame.surfaces[group];
        if(next<0){raster.project(surface);next=surface.first}
        const stop=Math.min(surface.end,next+24576);
        raster.triangles(frame,group,next,stop);
        next=stop;
        if(next>=surface.end){group++;next=-1}
        if(performance.now()>=until){this.defer(step);return}
      }
      while(y<height){
        const stop=Math.min(y+16,height);
        shade(image.data,y,stop);y=stop;
        if(y<height&&performance.now()>=until){this.defer(step);return}
      }
      this.timer=undefined;
      this.present(image);
      done(true);
    };
    step();
  }

  private image(previous:ImageData|undefined,frame:Frame){
    return previous&&previous.width===frame.width&&previous.height===frame.height?
      previous:this.ctx.createImageData(frame.width,frame.height);
  }
  private present(image:ImageData){
    const {width,height}=this.domElement;
    if(image.width===width&&image.height===height){
      this.ctx.putImageData(image,0,0);
      return;
    }
    // Only the completed pixel buffer is scaled. The output canvas and its
    // client rect stay fixed during gestures and delayed antialiasing.
    const temp=this.scratch??=context(this.domElement.ownerDocument.createElement("canvas"));
    if(temp.canvas.width!==image.width)temp.canvas.width=image.width;
    if(temp.canvas.height!==image.height)temp.canvas.height=image.height;
    temp.putImageData(image,0,0);
    this.ctx.imageSmoothingEnabled=true;
    this.ctx.globalCompositeOperation="copy";
    try{this.ctx.drawImage(temp.canvas,0,0,width,height)}
    finally{this.ctx.globalCompositeOperation="source-over"}
  }
  private cancel(){
    this.queued=undefined;this.active=undefined;
    if(this.timer!==undefined){clearTimeout(this.timer);this.timer=undefined}
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.cancel();
    this.moving.dispose();this.still.dispose();
    this.preview=undefined;this.resolved=undefined;
    if(this.scratch){this.scratch.canvas.width=1;this.scratch.canvas.height=1;this.scratch=undefined}
    this.domElement.width=1;this.domElement.height=1;
  }
  forceContextLoss(){this.dispose()}
}
