import {VirtualPenIncision} from './VirtualPenIncision';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RealScalpelInteractionController} from '../../RealScalpelInteractionController';
import {Scalpel} from '../../tools/Scalpel';
import {ProfessionalToolAssetLoader} from '../../tools/ProfessionalToolAssetLoader';
import {activeProfessionalToolAssets} from '../../tools/ProfessionalToolAssetManifest';
import {SingleLayerBlindIncision} from '../../subcell/SingleLayerBlindIncision';
import {StraightStrokeInputBridge} from '../../subcell/StraightStrokeInputBridge';
import {CameraRenderBudget} from './CameraRenderBudget';
import {CameraRenderQuality} from './CameraRenderQuality';

/** Same B0a frame, but this workspace has no geometry-changing backend, even for mouse input. */
export class HoverOnlySurfaceBridge extends StraightStrokeInputBridge {
 override record(){this.cancel('workspace-hover-only');}
 override finish(){this.cancel('workspace-hover-only');return false;}
}
export function workspacePreparationResult(error:string|undefined,enabled:boolean){const failed=typeof error==='string'&&error.length>0;const ready=!failed&&enabled;return{ready,reason:ready?'轻量操作台已就绪；仅悬空，不切割。':failed?'刀具准备失败：'+error:'刀具尚未启用，请重新点击①；摄像头未开启。'};}


/** Fit the 174 mm horizontal tool and its 120 × 80 mm pad without moving
 * either object or changing the camera basis used by the hover controller. */
export function frameColorPenPreview(camera:THREE.PerspectiveCamera,width:number,height:number,dpr:number){
 const aspect=width/height;
 camera.zoom=Math.min(1.1,aspect*.45);
 // Leave more space to the left of the tip, including at the near edge of the pad.
 camera.setViewOffset(width,height,-width*.19,0,width,height);
 // One bounded drawing buffer. Keep inference priority and the existing render cadence.
 return Math.min(Math.max(1.25,dpr),1.75,1600/width,1200/height,Math.sqrt(1_200_000/(width*height)));
}

/** Style only this scene's material. The finite contact proxy and mesh stay untouched. */
function colorPenMat(surface:SingleLayerBlindIncision){
 for(const part of surface.group.children){
  if(part instanceof THREE.Mesh&&part.material instanceof THREE.MeshStandardMaterial){
   part.material.color.setHex(0x102531);
  }
 }
 const material=surface.mesh.material;
 material.color.setHex(0x183b4b);
 material.roughness=.87;
 const pad=document.createElement("canvas");
 pad.width=768;pad.height=512;
 const ctx=pad.getContext("2d");
 if(!ctx)return;
 const fill=ctx.createRadialGradient(384,236,8,384,256,480);
 fill.addColorStop(0,"#1f4252");fill.addColorStop(1,"#122f40");
 ctx.fillStyle=fill;ctx.fillRect(0,0,pad.width,pad.height);
 ctx.strokeStyle="#396070";ctx.lineWidth=1.6;
 ctx.beginPath();
 for(let x=64;x<pad.width;x+=64){ctx.moveTo(x,0);ctx.lineTo(x,pad.height)}
 for(let y=64;y<pad.height;y+=64){ctx.moveTo(0,y);ctx.lineTo(pad.width,y)}
 ctx.stroke();
 ctx.lineWidth=4;ctx.strokeStyle="#326070";ctx.strokeRect(2,2,764,508);
 ctx.lineWidth=5;ctx.strokeStyle="#47847e";
 for(const x of [15,753])for(const y of [15,497]){
  ctx.beginPath();ctx.moveTo(x+(x<384?34:-34),y);ctx.lineTo(x,y);ctx.lineTo(x,y+(y<256?34:-34));ctx.stroke();
 }
 const texture=new THREE.CanvasTexture(pad);
 texture.colorSpace=THREE.SRGBColorSpace;
 material.color.setHex(0xffffff);
 material.map=texture;
 return texture;
}

/** Dedicated small scene: no AnatomyScene, body registry, clipping or body preloads. */
export class CameraWorkspaceScene {
 readonly scene=new THREE.Scene();readonly camera=new THREE.PerspectiveCamera(38,1,.001,5);
 readonly tool=new Scalpel();readonly surface=new SingleLayerBlindIncision();
 readonly penIncision=new VirtualPenIncision(this.surface);
 readonly renderer:THREE.WebGLRenderer;readonly controls:OrbitControls;
 readonly controller:RealScalpelInteractionController;
 private loader=new ProfessionalToolAssetLoader();private bridge:HoverOnlySurfaceBridge;private environment:THREE.CubeTexture;
 private budget=new CameraRenderBudget();private quality:CameraRenderQuality;
 private inferencePriority=false;
 private penMat?:THREE.CanvasTexture;
 private gripView=false;private inspectingCut=false;
 inspectCut(value:boolean){this.inspectingCut=value;this.tool.root.visible=!value;this.camera.position.set(0,value?.88:.98,value?.29:.4);this.controls.target.set(0,.8,.2);this.controls.update();this.canvas.dataset.cutInspection=String(value);}

 private inspectTip=new THREE.Vector3();private inspectEdge=new THREE.Vector3();
 /** Child view stays low-power even before calibration, while parent model initializes. */
 setInferencePriority(value:boolean){this.inferencePriority=value;}
 /** Keep the whole real-size candidate handle in the first-person tool viewport. */
 setGripView(value:boolean){if(this.gripView===value)return;this.gripView=value;this.camera.position.set(0,value ? 1.08 : .98,value ? .52 : .4);this.controls.target.set(0,.8,.2);this.controls.update();this.canvas.dataset.cameraView=value?'first-person-grip-table':'legacy-table';}
 private abort=new AbortController();private observer:ResizeObserver;private disposed=false;private generation=0;private frame=0;private renders=0;private updates=0;private renderTimes:number[]=[];private assets:Promise<unknown>;
 constructor(readonly canvas:HTMLCanvasElement,private readonly colorPenPreview=false){
  this.renderer=new THREE.WebGLRenderer({canvas,antialias:colorPenPreview,alpha:colorPenPreview});
  if(colorPenPreview){
   this.renderer.setClearColor(0x101c2a,0);
   this.penMat=colorPenMat(this.surface);
  }else{
   this.renderer.setPixelRatio(Math.min(devicePixelRatio,1));
   this.renderer.setClearColor(0xe7efeb);
  }
  this.quality=new CameraRenderQuality(this.renderer);
  this.camera.position.set(0,.98,.4);this.controls=new OrbitControls(this.camera,canvas);this.controls.target.set(0,.8,.2);this.controls.update();
  this.scene.add(new THREE.HemisphereLight(0xffffff,0x56655b,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(1,2,2);this.scene.add(light);
  // Small local studio reflection, not an external HDR download or a material replacement.
  const faces=Array.from({length:6},(_,i)=>{const face=document.createElement('canvas');face.width=face.height=16;const ctx=face.getContext('2d')!;const gradient=ctx.createLinearGradient(0,0,16,16);if(colorPenPreview){
   gradient.addColorStop(0,i===3?'#273f55':'#e8f5ff');gradient.addColorStop(.35,'#92b4c9');gradient.addColorStop(.53,'#f8fdff');gradient.addColorStop(.69,'#698ca7');gradient.addColorStop(1,'#213b51');
  }else{
   gradient.addColorStop(0,i===3?'#687975':'#ffffff');gradient.addColorStop(.5,'#b9c8c3');gradient.addColorStop(1,'#53655e');
  }ctx.fillStyle=gradient;ctx.fillRect(0,0,16,16);return face;});this.environment=new THREE.CubeTexture(faces);this.environment.colorSpace=THREE.SRGBColorSpace;this.environment.needsUpdate=true;this.scene.environment=this.environment;
  this.surface.group.rotation.x=-Math.PI/2;this.surface.group.position.set(0,.8,.2);this.scene.add(this.surface.group,this.tool.root);this.tool.setVisible(true);
  this.bridge=new HoverOnlySurfaceBridge(this.surface);
  this.controller=new RealScalpelInteractionController(this.scene,this.camera,canvas,this.controls,()=>[this.surface.structure()],'human',undefined,{loadHandAsset:false});this.controller.hand.setDisplayEnabled(false);canvas.dataset.virtualHandPolicy='hidden-no-hand-glb';
  const record=activeProfessionalToolAssets.find(r=>r.kind==='scalpel'&&r.id.includes('phase11-scalpel')&&r.id.includes('blade10'));
  this.assets=record?this.loader.upgrade(this.tool,record).catch(()=>{if(!this.disposed)this.tool.setFallbackVisible(true);}):Promise.resolve();
  window.addEventListener('anatomia-camera-prepare',this.prepare,{signal:this.abort.signal});
  this.observer=new ResizeObserver(this.resize);this.observer.observe(canvas.parentElement!);this.resize();
  canvas.dataset.workspace='lightweight-hover-only';canvas.dataset.productionCut='false';this.tick();
 }
 private prepare=(event:Event)=>{const d=(event as CustomEvent<{kind:string;requestId:string}>).detail;if(d.kind==='cancel'){this.generation++;return;}const token=++this.generation;void this.assets.then(()=>{if(this.disposed||token!==this.generation)return;this.controller.disable(true);this.controller.setStraightBridge(this.bridge);this.controller.enable(this.tool);const result=workspacePreparationResult(this.controller.b0aInputDiagnostics()?.error,this.controller.snapshot().enabled);window.dispatchEvent(new CustomEvent('anatomia-camera-prepared',{detail:{requestId:d.requestId,...result}}));});};
 private resize=()=>{
  if(this.disposed)return;
  const p=this.canvas.parentElement!,width=Math.max(1,p.clientWidth),height=Math.max(1,p.clientHeight);
  if(this.colorPenPreview){
   const ratio=frameColorPenPreview(this.camera,width,height,devicePixelRatio);
   this.renderer.setDrawingBufferSize(width,height,ratio);
   this.canvas.dataset.workspaceLogicalWidth=String(width);
  }else{
   const renderWidth=Math.min(840,width);
   this.renderer.setSize(renderWidth,Math.max(1,Math.round(height*renderWidth/width)),false);
   this.canvas.dataset.workspaceLogicalWidth=String(renderWidth);
   this.camera.aspect=width/height;
   this.camera.updateProjectionMatrix();
  }
 };
 private tick=()=>{if(this.disposed)return;const now=performance.now();this.controller.updateLayered();this.controls.update();this.updates++;const active=this.controller.cameraHoverActive||this.inferencePriority;this.quality.setActive(!this.colorPenPreview&&active&&!this.inspectingCut);if(this.budget.shouldRender(now,this.controller.cameraComputeInFlight||this.inferencePriority,active)){if(this.inspectingCut)this.tool.root.visible=false;this.renderer.render(this.scene,this.camera);this.renders++;this.renderTimes.push(now);if(this.renderTimes.length>64)this.renderTimes.shift();this.canvas.dataset.recentRenderTimes=JSON.stringify(this.renderTimes);}
  Object.assign(this.canvas.dataset,{actualRenderCount:String(this.renders),sceneUpdateAt:String(now),workspaceUpdates:String(this.updates),cameraRenderQuality:this.colorPenPreview?'pen-bounded-no-shadow':active?'bounded-0.5-dpr-no-shadow':'normal',actualPixelRatio:String(this.renderer.getPixelRatio()),actualShadowsEnabled:String(this.renderer.shadowMap.enabled),workspaceToolPosition:JSON.stringify(this.tool.root.position.toArray()),workspaceToolQuaternion:JSON.stringify(this.tool.root.quaternion.toArray()),virtualHandVisible:String(this.controller.hand.root.visible),workspaceToolTip:JSON.stringify(this.tool.tip.getWorldPosition(this.inspectTip).toArray()),workspaceToolEdge:JSON.stringify(this.tool.edge.getWorldPosition(this.inspectEdge).toArray()),workspaceTriangles:String(this.renderer.info.render.triangles),workspaceGeometries:String(this.renderer.info.memory.geometries),virtualCutHeld:String(this.penIncision.held),virtualCutReason:this.penIncision.bridge.snapshot().reason,virtualCutTriangles:String(this.surface.mesh.geometry.index!.count/3),workspaceCommitted:String(this.surface.snapshot().committed)});
  this.frame=requestAnimationFrame(this.tick);
 };
 dispose(){if(this.disposed)return;this.disposed=true;this.generation++;cancelAnimationFrame(this.frame);this.abort.abort();this.observer.disconnect();this.controller.dispose();this.loader.dispose();this.tool.dispose();this.penIncision.dispose();this.surface.dispose();this.controls.dispose();this.quality.dispose();this.penMat?.dispose();this.environment.dispose();this.renderer.dispose();this.canvas.dataset.workspaceDisposed='true';}
}
