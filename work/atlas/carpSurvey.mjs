// Regenerate locally from credited USFWS public domain photographs.
// No automatic downloads. Pass the original local files directory and
// a fresh output directory. A photo with different bytes needs review.
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
import {materialChart} from "./carpChart.mjs";
import {registerRelief} from "./carpRelief.mjs";

const digest=data=>createHash("sha256").update(data).digest("hex");
const inputs=[
  {
    "source": "https://www.fws.gov/media/common-carp-10",
    "url": "https://www.fws.gov/sites/default/files/banner_images/2021-08/51222524726_5291908340_6k.jpg",
    "file": "USFWS-Sam-Stukel-51222524726-6k.jpg",
    "width": 6000,
    "height": 3000,
    "author": "Sam Stukel / USFWS",
    "license": "Public Domain",
    "max": 3800000,
    "sha256": "dcb50770d2960a49ef64dbc4c0aa8271da3a0f8b164ed640d14bc79891ed4ab4"
  },
  {
    "source": "https://commons.wikimedia.org/wiki/File%3ACommon_Carp_%28Cyprinus_carpio%29_%282%29_%2851222524751%29.jpg",
    "file": "USFWS-Sam-Stukel-51222524751.jpg",
    "url": "https://live.staticflickr.com/65535/51222524751_a2bc8c692e_o.jpg",
    "width": 1024,
    "height": 512,
    "max": 3400000,
    "license": "Public Domain",
    "author": "Sam Stukel / USFWS",
    "sha256": "da18a0edac895613466d532d1c132ba1619ec2862b2738200be55b06a2e133f9"
  },
  {
    "source": "https://commons.wikimedia.org/wiki/File%3ACommon_Carp_%28Cyprinus_carpio%29_%281%29_%2851222524826%29.jpg",
    "file": "USFWS-Sam-Stukel-51222524826.jpg",
    "url": "https://live.staticflickr.com/65535/51222524826_b2eda6a8fa_o.jpg",
    "width": 1024,
    "height": 683,
    "max": 5400000,
    "license": "Public Domain",
    "author": "Sam Stukel / USFWS",
    "sha256": "37060cfb8afb4455991a07d26293ea26d2520744652ae561fa9914e3a5bc69c8"
  },
  {
    "source": "https://commons.wikimedia.org/wiki/File:Common_Carp_(Cyprinus_carpio)_(51022534501).jpg",
    "url": "https://live.staticflickr.com/65535/51022534501_e54ef385fc_o.jpg",
    "author": "Sam Stukel / USFWS",
    "license": "Public Domain",
    "file": "USFWS-Sam-Stukel-51022534501-1024.jpg",
    "max": 3650000,
    "width": 1024,
    "height": 512,
    "sha256": "e609482d22ec2d9efc91b66e5a80186ff0775fb08fe485fccf1b394de7f119f0"
  }
];
const [source,output]=process.argv.slice(2);
assert.ok(source&&output&&resolve(source)!==resolve(output),"Usage: node work/atlas/carpSurvey.mjs source_dir output_dir");
const records=[];
async function photo(spec){
 const bytes=await readFile(join(source,spec.file));
 assert.equal(digest(bytes),spec.sha256,spec.file);
 const {data,info:{width,height,channels}}=await sharp(bytes).toColourspace("srgb").removeAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([width,height,channels],[spec.width,spec.height,3]);
 return {width,height,data};
}
async function emit(name,{width,height,data}){
 const file="carp-"+name+".webp";
 const bytes=await sharp(data,{raw:{width,height,channels:3}}).webp({lossless:true,effort:4}).toBuffer();
 const restored=await sharp(bytes).removeAlpha().raw().toBuffer();
 assert.ok(restored.equals(data),file+" RGB mismatch");
 const sum=digest(bytes);
 const path=join(output,file);
 const previous=await readFile(path).catch(e=>{if(e.code!=="ENOENT")throw e});
 if(previous)assert.equal(digest(previous),sum,"Choose a new output directory");
 else await writeFile(path,bytes,{flag:"wx"});
 records.push({file,width,height,size:bytes.length,hash:sum,rgb:digest(data)});
}
await mkdir(output,{recursive:true});
const detail=await photo(inputs[0]),wide=await photo(inputs[1]);
// No access to the independent view while making the material charts.
await emit("flank-mounted",await registerRelief(materialChart(detail,wide),detail,wide));
if(!process.argv.includes("--flank-only")){
 await emit("detail",detail);
 await emit("broadside",wide);
 await emit("reverse",await photo(inputs[3]));
 await emit("held-out",await photo(inputs[2]));
}
console.log(JSON.stringify(records));
