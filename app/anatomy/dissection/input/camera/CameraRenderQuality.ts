interface CameraRenderer {getPixelRatio():number;setPixelRatio(value:number):void;shadowMap:{enabled:boolean}}
/** Per-renderer snapshot, restoring the user's actual settings, never fixed defaults. */
export class CameraRenderQuality {
 private saved:{pixelRatio:number;shadows:boolean}|null=null;
 constructor(private renderer:CameraRenderer){}
 setActive(active:boolean){
  if(active&&!this.saved){
   this.saved={pixelRatio:this.renderer.getPixelRatio(),shadows:this.renderer.shadowMap.enabled};
   this.renderer.setPixelRatio(.5);this.renderer.shadowMap.enabled=false;
  }else if(!active&&this.saved){
   const saved=this.saved;this.saved=null;
   this.renderer.setPixelRatio(saved.pixelRatio);this.renderer.shadowMap.enabled=saved.shadows;
  }
 }
 dispose(){this.setActive(false);}
}
