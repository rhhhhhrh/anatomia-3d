import * as T from "three";
import type {Surface} from "./serialSection";
import type {Catalog} from "../catalog";
import {SpecimenDeck} from "./SpecimenDeck";
import type {CarpPose} from "./assemblyCatalog";
import {CarpBenchView} from "./CarpBenchView";
import {CarpProjection,originalPose,type SurveyPose} from "./CarpProjection";
import {carpRecord,decodeCarp,type CarpPixels} from "./carpRecords";
import {foreground,type Take} from "./carpContour";
import {reconstructCarp} from "./carpEnvelope";
import {drawSurvey,measurePixels} from "./carpMeter";

export type SurveyKind="native"|"legacy"|"registered";
export type SurveyFrame={x:number;y:number;zoom:number};
export const wholePlate:SurveyFrame={x:.5,y:.5,zoom:1};
const {clamp}=T.MathUtils;

// Coordinates are fractions of the unscaled source, not CSS pixels.
// Identical view rectangles drive the two displays, even at high DPI.
export function crop(v:SurveyFrame,dx:number,dy:number,factor=1):SurveyFrame{
 const zoom=clamp(v.zoom*factor,1,32);
 const edge=.5/zoom;
 const offset=factor===1?-1/zoom:1/v.zoom-1/zoom;
 return {zoom,x:clamp(v.x+dx*offset,edge,1-edge),y:clamp(v.y+dy*offset,edge,1-edge)};
}

// A focal point chosen before a two-finger gesture must still be
// beneath its midpoint after both scale and position change. Clamp
// only the final frame, including when pinching against an edge.
export type PinchMark={x:number;y:number;distance:number};
export function pinch(v:SurveyFrame,before:PinchMark,after:PinchMark):SurveyFrame{
 if(before.distance<2||after.distance<2)return v;
 const zoom=clamp(v.zoom*after.distance/before.distance,1,32);
 const edge=.5/zoom;
 const x=v.x+before.x/v.zoom-after.x/zoom;
 const y=v.y+before.y/v.zoom-after.y/zoom;
 return {zoom,x:clamp(x,edge,1-edge),y:clamp(y,edge,1-edge)};
}

function put(target:HTMLCanvasElement,pixels:CarpPixels,buffer:Uint8ClampedArray<ArrayBuffer>){
 target.width=pixels.width;target.height=pixels.height;
 const c=target.getContext("2d",{alpha:false,colorSpace:"srgb"});
 if(!c)throw Error("此浏览器无法绘制原片");
 c.putImageData(new ImageData(buffer,pixels.width,pixels.height),0,0);
}

// Use a private deck with the same geometry, surface pipeline and lighting
// controls as the specimen tray. No temporary manipulation of live items,
// their transforms, visibility, edit history or shared GPU allocations.
export class CarpViewer{
 private renderer?:T.WebGLRenderer;
 private deck?:SpecimenDeck;
 private surfaces:readonly Surface[]=[];
 private photo?:CarpPixels;
 private mask?:Uint8Array;
 private labels?:Uint8Array;
 private model?:CarpBenchView|CarpProjection;
 private take?:Take;
 private controller?:AbortController;
 private measurement?:AbortController;
 private diff?:Uint8ClampedArray<ArrayBuffer>;
 private showingDiff=false;
 private raf=0;
 private viewport=wholePlate;
 private pose=originalPose;
 private readonly size:ResizeObserver;
 private readonly contextLost=(e:Event)=>{
  e.preventDefault();this.measurement?.abort();this.lost();
 };
 constructor(private readonly db:Catalog,private readonly frame:HTMLElement,private readonly photoCanvas:HTMLCanvasElement,
  private readonly volume:HTMLCanvasElement,private readonly lost:()=>void){
  this.size=new ResizeObserver(()=>this.request());
  this.size.observe(frame);
  this.volume.addEventListener("webglcontextlost",this.contextLost);
 }
 private gpu(){
  if(this.renderer)return this.renderer;
  const gl=this.volume.getContext("webgl2",{alpha:true,antialias:false,preserveDrawingBuffer:true});
  if(!gl||gl.isContextLost())return;
  const renderer=new T.WebGLRenderer({canvas:this.volume,context:gl,alpha:true,antialias:false,preserveDrawingBuffer:true});
  renderer.setClearColor(0xffffff,1);
  gl.disable(gl.DITHER);
  this.renderer=renderer;
  return renderer;
 }
 async select(take:Take,mode:SurveyKind,onPhoto:()=>void,folded:CarpPose=false){
  this.controller?.abort();
  this.measurement?.abort();
  const {signal}=this.controller=new AbortController();
  this.diff=undefined;
  this.model?.dispose();this.model=undefined;this.labels=undefined;
  if(!this.photo||this.take!==take){
   this.photo=undefined;this.mask=undefined;this.take=undefined;
   const plate=await decodeCarp(carpRecord[take],signal);
   signal.throwIfAborted();
   this.photo=plate;this.take=take;
   put(this.photoCanvas,plate,new Uint8ClampedArray(plate.data.buffer));
   this.showingDiff=false;
  }
  this.paint(false);onPhoto();
  const image=this.photo;
  await new Promise<void>(resolve=>setTimeout(resolve,0));signal.throwIfAborted();
  const renderer=this.gpu();
  if(!renderer||renderer.getContext().isContextLost())return false;
  this.mask??=foreground(image,take);
  if(mode!=="registered"){
   const revision=mode==="legacy"?1:4;
   if(this.deck?.carpRevision!==revision||this.deck.posture!==(revision===4&&folded)){
    // Keep only one comparison deck and one chart in this context.
    // The living tray has its own ownership of the shared sheet.
    this.deck?.dispose();this.deck=undefined;this.surfaces=[];
    const deck=new SpecimenDeck("fish",this.db,false,revision,folded);
    const abort=()=>deck.dispose();
    signal.addEventListener("abort",abort,{once:true});
    try{
     const packet=await deck.load(false);
     signal.throwIfAborted();
     if(!packet.surfaces.some(s=>s.id==="fish-wall"&&s.geometry.hasAttribute(revision===4?"carpSeed":"carpChart")))
      throw Error("实验台缺少实拍纹理，无法对照");
     this.deck=deck;this.surfaces=packet.surfaces;
    }catch(err){
     if(!signal.aborted)deck.dispose();throw err;
    }finally{signal.removeEventListener("abort",abort)}
   }
   this.model=new CarpBenchView(this.surfaces,take);
  }else{
   if(take==="heldOut"||take==="reverse")throw Error("该机位仅用于完整模型的对照");
   const form=reconstructCarp(image,this.mask,take);
   this.labels=form.labels;
   this.model=new CarpProjection(image,form);
  }
  this.render();return true;
 }
 private render(){
  const {renderer,model,photo,frame,viewport:v}=this;
  if(!renderer||!model||!photo||renderer.getContext().isContextLost())return;
  const rect=frame.getBoundingClientRect();
  if(rect.width<1||rect.height<1)return;
  const side=Math.min(renderer.capabilities.maxTextureSize,4096);
  const width=Math.min(Math.round(rect.width*devicePixelRatio),side);
  const height=Math.round(width*photo.height/photo.width);
  if(this.volume.width!==width||this.volume.height!==height)renderer.setSize(width,height,false);
  model.pose(this.pose);
  drawSurvey(renderer,model,photo,(v.x-.5/v.zoom)*photo.width,(v.y-.5/v.zoom)*photo.height,
    photo.width/v.zoom,photo.height/v.zoom);
 }
 private request(){
  if(!this.raf)this.raf=requestAnimationFrame(()=>{this.raf=0;this.render()});
 }
 show(v:SurveyFrame,pose:SurveyPose){
  this.viewport=v;this.pose=pose;this.request();
 }
 paint(diff:boolean){
  const {photo}=this;
  if(!photo||this.showingDiff===diff)return;
  const pixels=diff?this.diff:new Uint8ClampedArray(photo.data.buffer);
  if(!pixels)return;
  put(this.photoCanvas,photo,pixels);this.showingDiff=diff;
 }
 async measure(progress:(v:number)=>void){
  const {model,photo,mask,renderer}=this;
  if(!model||!photo||!mask||!renderer)throw Error("三维视图还未就绪");
  this.measurement?.abort();
  const {signal}=this.measurement=new AbortController();
  this.pose=originalPose;
  model.pose(originalPose);
  const delta=new Uint8ClampedArray(photo.data.length);
  const result=await measurePixels(renderer,model,photo,mask,signal,{delta,regions:this.labels,progress});
  signal.throwIfAborted();
  this.diff=delta;this.request();
  return result;
 }
 cancel(){this.measurement?.abort()}
 dispose(){
  this.controller?.abort();this.measurement?.abort();
  this.size.disconnect();cancelAnimationFrame(this.raf);
  this.volume.removeEventListener("webglcontextlost",this.contextLost);
  this.model?.dispose();this.deck?.dispose();
  this.renderer?.dispose();
  this.photoCanvas.width=this.photoCanvas.height=1;
  this.volume.width=this.volume.height=1;
 }
}
