/** The direct-open build replaces this module and supplies a local manifest. */
export const offlinePictures:readonly string[]|undefined=undefined;
export const assetRoot="/assets/atlas/study";
export function readAsset(url:string,options:RequestInit){
 return fetch(url,options);
}
export function sitePath(path:string){return path}
