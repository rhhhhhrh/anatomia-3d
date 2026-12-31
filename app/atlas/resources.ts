/** The direct-open build supplies a disk adapter for these same three calls. */
export const assetRoot="/assets/atlas/study";
export function readAsset(url:string,options:RequestInit){
 return fetch(url,options);
}
export function sitePath(path:string){return path}
