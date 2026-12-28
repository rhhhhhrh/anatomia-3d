import type {CameraHand,HandPoint} from './CameraHandHoverMapper';
export type FrameSamplingMode='legacy-320'|'center-roi-320';
export interface FrameGeometry{mode:'center-roi-320';sourceWidth:number;sourceHeight:number;x:number;y:number;width:number;height:number;outputWidth:320;outputHeight:320}
/** Fixed central square, no learned target/history or automatic mode switch. */
export function centerFrameGeometry(sourceWidth:number,sourceHeight:number):FrameGeometry{
 if(![sourceWidth,sourceHeight].every(n=>Number.isSafeInteger(n)&&n>=64&&n<=8192))throw Error('invalid-video-dimensions');
 const side=Math.floor(Math.min(sourceWidth,sourceHeight)*.8);return{mode:'center-roi-320',sourceWidth,sourceHeight,x:Math.floor((sourceWidth-side)/2),y:Math.floor((sourceHeight-side)/2),width:side,height:side,outputWidth:320,outputHeight:320};
}
export function parseFrameGeometry(value:unknown,inputWidth:number,inputHeight:number):FrameGeometry|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;const g=value as FrameGeometry;
 if(Object.keys(g).sort().join(',')!=='height,mode,outputHeight,outputWidth,sourceHeight,sourceWidth,width,x,y')return null;
 try{const expected=centerFrameGeometry(g.sourceWidth,g.sourceHeight);if(Object.keys(expected).some(k=>g[k as keyof FrameGeometry]!==expected[k as keyof FrameGeometry])||inputWidth!==320||inputHeight!==320)return null;return{...expected};}catch{return null;}
}
export function toSourcePoint(p:HandPoint,g:FrameGeometry):HandPoint{return{...p,x:(g.x+p.x*g.width)/g.sourceWidth,y:(g.y+p.y*g.height)/g.sourceHeight,z:p.z*g.width/g.sourceWidth};}
/** Image points return to unmirrored full-video coordinates; hand-relative world coordinates unchanged. */
export function restoreSourceHand(hand:CameraHand,g:FrameGeometry):CameraHand{return{...hand,landmarks:hand.landmarks.map(p=>toSourcePoint(p,g)),cropBoundaryRejected:hand.landmarks.some(p=>p.x<.02||p.x>.98||p.y<.02||p.y>.98)};}
export function frameGeometryFacts(g:FrameGeometry){return{mode:g.mode,sourceWidth:g.sourceWidth,sourceHeight:g.sourceHeight,outputWidth:g.outputWidth,outputHeight:g.outputHeight,cropWidth:g.width,cropHeight:g.height,pixelScaleGainX:g.sourceWidth/g.width,pixelScaleGainY:g.sourceHeight/g.height*(g.outputHeight/240),scaleComparison:'legacy-320x240',normalizedArea:g.width*g.height/(g.sourceWidth*g.sourceHeight),prediction:false};}
/** Align an HTML guide with object-fit:contain, including letterbox and preview-only mirror. */
export function frameGuideRect(g:FrameGeometry,displayWidth:number,displayHeight:number,mirror=false){if(![displayWidth,displayHeight].every(n=>Number.isFinite(n)&&n>0))return null;const scale=Math.min(displayWidth/g.sourceWidth,displayHeight/g.sourceHeight),width=g.width*scale,height=g.height*scale,left=(displayWidth-g.sourceWidth*scale)/2+g.x*scale,top=(displayHeight-g.sourceHeight*scale)/2+g.y*scale;return{left:mirror?displayWidth-left-width:left,top,width,height};}
