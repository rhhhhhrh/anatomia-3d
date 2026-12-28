import sharp from "sharp";
import {project,depthMap} from "./mesh.mjs";
import {bristleDetail} from "./wormBody.mjs";
export function partPoster(g){
 if(g.id==="worm-bristles")return poster([bristleDetail(g)],224,[1,-.26,.25]);
 const dir=g.species!=="human"?[0,.2,1]:g.tags.includes("rib")?[.35,.67,1]:[.32,.16,1];
 return poster([g],224,dir,g.tags.includes("hand")?Math.PI-.36:0);
}
export async function poster(parts,size=252,dir=[.22,.11,1],roll=0,background=null,margin=.045){
 if(!parts.length)throw Error("Empty poster");
 const res=size*2,rgba=Buffer.alloc(res*res*4);
 const {views,u,v,w}=project(parts,dir,res,margin,roll);
 if(background)for(let i=0;i<rgba.length;i+=4){rgba[i]=background[0];rgba[i+1]=background[1];rgba[i+2]=background[2];rgba[i+3]=255}
 for(const view of views){
  const {n,ao,color}=view.g;
  const rgb=color.slice(1).match(/../g).map(c=>parseInt(c,16));
  const colors=view.colors=new Float32Array(n.length);
  for(let i=0;i<n.length;i+=3){
    const x=n[i]*u.x+n[i+1]*u.y+n[i+2]*u.z;
    const y=n[i]*v.x+n[i+1]*v.y+n[i+2]*v.z;
    const z=n[i]*w.x+n[i+1]*w.y+n[i+2]*w.z;
    const a=(ao?.[i/3]??255)/255;
    const key=Math.max(0,-.48*x-.65*y+.59*z),edge=Math.max(0,.75*x-.5*y-.36*z);
    const spec=32*Math.pow(Math.max(0,-.25*x-.36*y+.89*z),27),rim=20*Math.pow(1-Math.abs(z),3);
    const intensity=(.49+.62*key+.31*edge)*Math.pow(a,.66);
    for(let j=0;j<3;j++)colors[i+j]=(rgb[j]*intensity+spec+rim*(.6+.35*j)+edge*(j*10));
  }
 }
 depthMap(views,res,rgba);
 return sharp(rgba,{raw:{width:res,height:res,channels:4}}).resize(size,size).webp({quality:92}).toBuffer();
}
export const posterGroups={
 skeleton:g=>g.system==="bone"&&g.tags.includes("chest"),
 skull:g=>g.system==="bone"&&g.tags.includes("head"),
 bone:g=>g.system==="bone"&&g.tags.includes("head"),
 hand:g=>g.tags.includes("hand")&&g.tags.includes("right"),
 "hand-left":g=>g.tags.includes("hand")&&g.tags.includes("left"),
 knee:g=>g.tags.includes("knee")&&g.tags.includes("left"),
 heart:g=>g.system==="heart"&&!g.tags.includes("pulmonary"),
 lung:g=>g.system==="lung"&&g.id!=="diaphragm",
 neural:g=>g.system==="neural"&&g.tags.includes("head"),
 muscle:g=>g.system==="muscle"&&g.tags.includes("chest"),
 digest:g=>g.system==="digest"&&g.tags.includes("abdomen"),
 urinary:g=>g.system==="urinary",
 eye:g=>g.system==="eye"&&g.tags.includes("left")&&!["cornea-l","eye-l","lacrimal-l"].includes(g.id),
 artery:g=>g.system==="artery"&&g.tags.some(t=>["chest","neck","head"].includes(t)),
 vein:g=>g.system==="vein"&&g.tags.includes("chest"),
 immune:g=>g.system==="immune",endocrine:g=>g.id==="adrenal-l",
 head:g=>["bone","neural"].includes(g.system)&&g.tags.includes("head"),
 chest:g=>["heart","lung"].includes(g.system)&&!g.tags.includes("pulmonary"),
 body:g=>["bone","heart","lung","digest"].includes(g.system)&&g.center[1]>785&&g.id!=="diaphragm"&&!g.tags.includes("rib"),
};
