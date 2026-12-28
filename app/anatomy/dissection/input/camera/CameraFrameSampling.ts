import {centerFrameGeometry,type FrameGeometry,type FrameSamplingMode} from './CameraFrameGeometry';
export interface PreparedCameraFrame{bitmap:ImageBitmap;geometry?:FrameGeometry}
/** Exactly one bitmap per source frame; caller retains existing timeout/ownership policy. */
export async function prepareCameraFrame(video:HTMLVideoElement,mode:FrameSamplingMode):Promise<PreparedCameraFrame>{
 if(mode==='legacy-320')return{bitmap:await createImageBitmap(video,{resizeWidth:320,resizeHeight:240,resizeQuality:'low'})};
 if(mode!=='center-roi-320')throw Error('invalid-frame-sampling-mode');
 const geometry=centerFrameGeometry(video.videoWidth,video.videoHeight),bitmap=await createImageBitmap(video,geometry.x,geometry.y,geometry.width,geometry.height,{resizeWidth:320,resizeHeight:320,resizeQuality:'high'});
 return{bitmap,geometry};
}
