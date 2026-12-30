import type * as T from "three";
import type {AtlasCamera} from "./spatialView";
import {Rasterizer,type Frame,type View} from "./softwareRaster";
import {SoftwarePool} from "./softwarePool";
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
  private width=1;
  private height=1;
  private pixelRatio=1;
  private disposed=false;
  private timer?:ReturnType<typeof setTimeout>;
  private active?:View;
  private pool=new SoftwarePool();
  private queued?:Request;
  private raster=new Rasterizer();
  private pixels?:ImageData;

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
    if((canvas.width!==width||canvas.height!==height)&&canvas.dataset){
      delete canvas.dataset.rasterWidth;
      delete canvas.dataset.rasterHeight;
      delete canvas.dataset.rasterPass;
      delete canvas.dataset.rasterWorkers;
    }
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
    if(this.active&&this.active.surfaces.every(({object})=>{
      let parent:T.Object3D|null=object??null;
      while(parent&&parent!==scene&&parent.visible)parent=parent.parent;
      return parent===scene;
    })){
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
    const sync=width*height<=16384||!this.domElement.ownerDocument;
    const view=this.raster.collect(scene,camera,width,height);
    if(!view.surfaces.length){
      this.ctx.clearRect(0,0,width,height);
      request.presented?.();
      return;
    }
    if(!this.pixels||this.pixels.width!==width||this.pixels.height!==height){
      this.pixels=this.ctx.createImageData(width,height);
    }
    const image=this.pixels;
    let local:Frame|undefined;
    const paint=(resolve:boolean)=>{
      const done=(workers:number)=>{
        this.present(image,sync||resolve,workers);
        if(resolve)return;
        this.active=undefined;
        if(this.queued){
          const latest=this.queued;this.queued=undefined;
          this.defer(()=>this.previewFrame(latest));
          return;
        }
        // A settled frame adds contact shadows to the exact same depth,
        // ownership and UVs. A new camera update cancels that pass.
        if(!sync)this.defer(()=>paint(true),112);
        request.presented?.();
      };
      const fallback=()=>{
        // Reuse only a completed local depth pass. Marking a freshly
        // allocated frame as ready skips its geometry in optimized builds.
        const frame=local??this.raster.rows(view);
        this.localPass(frame,image,look,sync,resolve,!!local,()=>{
          local=frame;
          done(0);
        });
      };
      if(!sync&&!local&&this.pool.draw(view,look,image,resolve,()=>{
        try{done(this.pool.count)}
        catch(error){this.cancel();this.onError?.(error)}
      },()=>this.defer(fallback)))return;
      fallback();
    };
    if(!sync)this.active=view;
    paint(false);
  }

  private localPass(frame:Frame,image:ImageData,look:Look,sync:boolean,resolve:boolean,reuse:boolean,done:()=>void){
    const {width,height}=frame;
    const raster=this.raster;
    const shade=createLighting(frame,look,sync||resolve);
    let group=reuse?frame.surfaces.length:0,next=-1,y=0;
    // No partially shaded rows or resized previews ever reach the front canvas.
    const step=()=>{
      const until=sync?Infinity:performance.now()+10;
      while(group<frame.surfaces.length){
        const surface=frame.surfaces[group];
        if(next<0){raster.project(surface);next=surface.first}
        const stop=Math.min(surface.end,next+6144);
        raster.triangles(frame,group,next,stop);
        next=stop;
        if(next>=surface.end){group++;next=-1}
        if(performance.now()>=until){this.defer(step);return}
      }
      while(y<height){
        const stop=Math.min(y+Math.max(1,Math.floor(4096/width)),height);
        shade(image.data,y,stop);y=stop;
        if(y<height&&performance.now()>=until){this.defer(step);return}
      }
      this.timer=undefined;
      done();
    };
    step();
  }

  private present(image:ImageData,final:boolean,workers:number){
    const {dataset}=this.domElement;
    if(dataset){
      dataset.rasterWorkers=String(workers);
      dataset.rasterWidth=String(image.width);
      dataset.rasterHeight=String(image.height);
      dataset.rasterPass=final?"resolve":"motion";
    }
    this.ctx.putImageData(image,0,0);
  }
  private cancel(){
    this.queued=undefined;this.active=undefined;
    this.pool.cancel();
    if(this.timer!==undefined){clearTimeout(this.timer);this.timer=undefined}
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.cancel();
    this.raster.dispose();this.pool.release();
    this.pixels=undefined;
    this.domElement.width=1;this.domElement.height=1;
  }
  forceContextLoss(){this.dispose()}
}
