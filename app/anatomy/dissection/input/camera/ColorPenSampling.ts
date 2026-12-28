/** Full-frame, unmirrored sampling. Keep source aspect, never force a 4:3 box.
 * Integer raster rounding is bounded to half a pixel; no crop or inferred depth. */
export function colorPenSampleSize(sourceWidth:number,sourceHeight:number){
 if(!Number.isSafeInteger(sourceWidth)||!Number.isSafeInteger(sourceHeight)||sourceWidth<16||sourceHeight<16)throw Error('invalid-color-pen-video-size');
 const scale=Math.min(1,320/Math.max(sourceWidth,sourceHeight));
 const width=Math.round(sourceWidth*scale),height=Math.round(sourceHeight*scale);
 if(width<16||height<16)throw Error('unsupported-color-pen-video-aspect');
 return {width,height};
}
export function sampleColorPenFrame(video:HTMLVideoElement):Promise<ImageBitmap>{
 const {width,height}=colorPenSampleSize(video.videoWidth,video.videoHeight);
 return createImageBitmap(video,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'});
}
