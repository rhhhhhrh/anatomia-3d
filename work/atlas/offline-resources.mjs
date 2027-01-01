// Only bundled into the direct-open file edition. There is no HTTP fallback.
import {root,index,pictures,guide,optics} from "anatomia:catalog";
export const offlinePictures=pictures;
export const assetRoot=root;
export function sitePath(path){
 if(path==="/offline-guide")return "./ANATOMIA/"+guide;
 if(path==="/"){
  const home=new URL(location.href);
  home.search="";home.hash="";return home.href;
 }
 // The camera preview requires its own same-origin iframe on localhost.
 return "http://127.0.0.1:3058"+path;
}

function bytes(text){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text);
 const raw=atob(text),result=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)result[i]=raw.charCodeAt(i);
 return result;
}

// file: cannot fetch adjacent files in a normal browser. One immutable,
// classic script per model hands its data to its own script element. No
// shared callback, global registry, or switches to loosen browser policy.
function model(hash,signal,folder="models"){
 return new Promise((resolve,reject)=>{
  const tag=document.createElement("script");
  function finish(){
   tag.onload=tag.onerror=null;
   signal?.removeEventListener("abort",cancel);
   tag.remove();delete tag.atlasPayload;
  }
  function cancel(){finish();reject(signal.reason)}
  tag.async=true;
  tag.src="./ANATOMIA/"+folder+"/"+hash+".js";
  tag.onerror=()=>{finish();reject(Error("找不到离线模型，请保留网页旁的 ANATOMIA 文件夹。"))};
  tag.onload=()=>{
   try{
    const data=bytes(tag.atlasPayload);
    const packed=new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
    resolve(new Response(packed));
   }catch(e){reject(e)}finally{finish()}
  };
  signal?.addEventListener("abort",cancel,{once:true});
  document.head.append(tag);
 });
}

export async function readAsset(url,{signal}={}){
 signal?.throwIfAborted();
 if(url===root+"/index.json")return Response.json(index);
 const opticsRoot=root+"/optics/";
 if(url.startsWith(opticsRoot)){
  const pair=/^(carp-[a-z-]+\.webp)\?v=([0-9a-f]{16})$/.exec(url.slice(opticsRoot.length));
  if(!pair||optics[pair[1]]!==pair[2])throw Error("Unknown survey asset");
  return model(pair[2],signal,"optics");
 }
 const prefix=root+"/models/";
 const m=url.startsWith(prefix)&&/^([a-z0-9_-]+)\.glb\?v=([0-9a-f]{16})$/i.exec(url.slice(prefix.length));
 if(!m||index.packages[m[1]]?.hash!==m[2])throw Error("Unknown offline model");
 return model(m[2],signal);
}
