import {validFile,type BenchFile} from "./benchFiles";

// A portable backup contains only the bench recipe and labels, not scene
// buffers, source paths, camera images, other slots or the undo stack.
const tag="anatomia.bench/1";
const limit=512000;
const keys=[
 "format","bench","version","date","title","selected",
 "sources","id","root","set","parts","carp","folded","arched","planes","curve","positive","negative",
 "items","uid","xy","attitude","dish","mounted",
 "marks","body","caption","local","part"
];

export function packBench(file:BenchFile){
 if(!validFile(file))throw Error("Invalid bench");
 const json=JSON.stringify({format:tag,bench:file},keys);
 if(json.length>=limit)throw Error("Oversized bench");
 return json;
}
export async function unpackBench(file:Pick<File,"size"|"text">):Promise<BenchFile>{
 if(!Number.isSafeInteger(file.size)||file.size<1||file.size>limit*4)throw Error("Invalid file size");
 const text=await file.text();
 if(text.length>=limit)throw Error("Oversized bench");
 const record=JSON.parse(text);
 if(record?.format!==tag||!validFile(record.bench))throw Error("Invalid backup");
 // Drop fields not in the persisted format before presenting it.
 return JSON.parse(packBench(record.bench)).bench;
}
export function exportBench(file:BenchFile){
 const url=URL.createObjectURL(new Blob([packBench(file)],{type:"application/json"}));
 const link=document.createElement("a");
 link.download="ANATOMIA-"+new Date(file.date).toISOString().slice(0,19).replace(/[:T]/g,"-")+".json";
 link.href=url;
 try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),15000)}
}
