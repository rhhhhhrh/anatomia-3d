import {assetRoot,readAsset} from "../resources";

// Public-domain Cyprinus carpio images by Sam Stukel / USFWS. Source
// URLs, original file checksums and conversion in work/atlas/carpSurvey.mjs.
// The RGB hashes refer to unpremultiplied 8-bit sRGB, row-major, no alpha.
export const carpRecord={
 flank:{file:"carp-flank-mounted.webp",width:4096,height:3072,size:8003756,
  hash:"e46c0b767c2af991665088057e4df809a04723c4bd22cf8e024a2046f338ae26",
  rgb:"d1452b4843a60e3c85d7ebd4ff64a10a7ab580acd30ba27aca25f7c14d0d373d"},
 detail:{file:"carp-detail.webp",width:6000,height:3000,size:7473314,
  hash:"86f94aef1dda26660e7817bfd8464c1a54f56bf27daa47937b74fc14c4aaff69",
  rgb:"472aaf0db8bb426114e09d8f375ef7d03976b00ee2c0c9dfa9ba26c18c48d090"},
 broadside:{file:"carp-broadside.webp",width:1024,height:512,size:292344,
  hash:"9ec99a7ed773ae29dd19e2ba66169e12af3b932fc56037990b38b67c4f833191",
  rgb:"c46900cbeea9e4605bf4cbf99762b8c3a1706806ce38d4d5a6ae1594e52a1b5f"},
 reverse:{file:"carp-reverse.webp",width:1024,height:512,size:300186,
  hash:"c54d87b92ff7e9138ca2279167bf578f95503385ad0e55e6630f4790c1579359",
  rgb:"72fdb018d42712322241061d2d696c6e0f1c08e3d759eeb290844290a7f81e0a"},
 heldOut:{file:"carp-held-out.webp",width:1024,height:683,size:482602,
  hash:"7a0675301c09e1d13439dac2d02908745787c9b0ef0a68d131519532a19f70c5",
  rgb:"b135189c8313ea76393d70985ef7310fa960d553bf8acf7c6c98efeab8cfe00e"},
 legacy:{file:"carp-flank.webp",width:4096,height:3072,size:7815634,
  hash:"26a2ddb5f39c2f7eed73762979eb86fa5c7c0f1c789dd99c408d404c046972f0",
  rgb:"1ed5bcbccdb74018b7e6bfe91b8257c8a64315041afbc3a53eb98eea156a9ecd"}
} as const;
export type CarpRecord=(typeof carpRecord)[keyof typeof carpRecord];
export type CarpPixels={width:number;height:number;data:Uint8Array<ArrayBuffer>};

async function hash(bytes:Uint8Array<ArrayBuffer>){
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
}

export async function decodeCarp(spec:CarpRecord,signal:AbortSignal):Promise<CarpPixels>{
 signal.throwIfAborted();
 const url=assetRoot+"/optics/"+spec.file+"?v="+spec.hash.slice(0,16);
 const response=await readAsset(url,{signal});
 if(!response.ok||!response.body)throw Error("标本影像不可用");
 const reader=response.body.getReader();
 const buffer=new Uint8Array(spec.size);
 const cancel=()=>{void reader.cancel().catch(()=>{})};
 signal.addEventListener("abort",cancel,{once:true});
 let at=0;
 try{
  for(;;){
   signal.throwIfAborted();
   const {done,value}=await reader.read();
   if(done)break;
   if(at+value.length>spec.size){cancel();throw Error("标本影像长度有误")}
   buffer.set(value,at);at+=value.length;
  }
 }finally{
  reader.releaseLock();signal.removeEventListener("abort",cancel);
 }
 signal.throwIfAborted();
 if(at!==spec.size||globalThis.crypto?.subtle&&await hash(buffer)!==spec.hash)
  throw Error("标本影像校验失败");
 signal.throwIfAborted();
 const image=await createImageBitmap(new Blob([buffer],{type:"image/webp"}),{colorSpaceConversion:"none",premultiplyAlpha:"none"});
 const canvas=document.createElement("canvas");
 try{
  signal.throwIfAborted();
  const {width,height}=spec;
  if(image.width!==width||image.height!==height)throw Error("标本影像尺寸有误");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true,colorSpace:"srgb"});
  if(!ctx)throw Error("无法读取标本影像");
  ctx.drawImage(image,0,0);
  return {width,height,data:new Uint8Array(ctx.getImageData(0,0,width,height).data.buffer)};
 }finally{
  image.close();canvas.width=canvas.height=1;
 }
}
