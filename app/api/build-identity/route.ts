import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  let buildId=process.env.ANATOMIA_BUILD_ID??"";
  const output = process.env.ANATOMIA_ATLAS_BUILD === "2" ? ".next-atlas-release" :
    process.env.ANATOMIA_ATLAS_BUILD === "1" ? ".next-atlas" :
    process.env.ANATOMIA_COLOR_PEN_BUILD === "1" ? ".next-color-pen" : ".next";
  if(!buildId){try{buildId=(await readFile(/* turbopackIgnore: true */path.join(/* turbopackIgnore: true */process.cwd(),output,"BUILD_ID"),"utf8")).trim();}catch{buildId="development-unverified";}}
  const digest=(value:string)=>/^[a-f0-9]{64}$/i.test(value.trim())?value.trim():"development-unverified";
  const verified=buildId!=="development-unverified";
  const base=path.resolve(/* turbopackIgnore: true */process.cwd(),output);
  const [sourceHash,assetsHash]=await Promise.all([
    process.env.ANATOMIA_SOURCE_HASH??(verified?readFile(/* turbopackIgnore: true */path.join(base,"ANATOMIA_SOURCE_HASH"),"utf8").catch(()=>""):""),
    process.env.ANATOMIA_ASSETS_HASH??(verified?readFile(/* turbopackIgnore: true */path.join(base,"ANATOMIA_ASSETS_HASH"),"utf8").catch(()=>""):"")
  ]).then(([a,b])=>[digest(a),digest(b)]);
  return NextResponse.json({app:"ANATOMIA",buildId,sourceHash,assetsHash},{headers:{"Cache-Control":"no-store, max-age=0"}});
}
