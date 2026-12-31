import {OrbitControls} from "three/addons/controls/OrbitControls.js";

// OrbitControls subscribes on the root of the mounted canvas. By the time
// React runs a passive cleanup, the enclosing panel may already be detached.
// disconnect() would then look for those handlers on a different root.
export class AtlasOrbitControls extends OrbitControls{
 private readonly keyRoot=this.domElement?.getRootNode();

 override dispose(){
  // The installed Three version keeps the Ctrl handlers on the instance.
  // Its disconnect also omits the temporary keyup while Ctrl is held.
  const hooks=this as unknown as {
   _interceptControlDown?:EventListener;
   _interceptControlUp?:EventListener;
  };
  if(hooks._interceptControlDown)this.keyRoot?.removeEventListener("keydown",hooks._interceptControlDown,{capture:true});
  if(hooks._interceptControlUp)this.keyRoot?.removeEventListener("keyup",hooks._interceptControlUp,{capture:true});
  super.dispose();
 }
}
