import {spawn} from "node:child_process";
import path from "node:path";
import {writeBuildSourceHash} from "./e2e-build-identity.mjs";

const root=process.cwd(),nextEntry=path.join(root,"node_modules","next","dist","bin","next");
const child=spawn(process.execPath,[nextEntry,"build"],{cwd:root,stdio:"inherit",shell:false,windowsHide:true});
const exitCode=await new Promise((resolve,reject)=>{child.once("error",reject);child.once("exit",code=>resolve(code??1));});
if(exitCode!==0)process.exit(exitCode);
const sourceHash=await writeBuildSourceHash(root);
console.log(`ANATOMIA_SOURCE_HASH=${sourceHash}`);
