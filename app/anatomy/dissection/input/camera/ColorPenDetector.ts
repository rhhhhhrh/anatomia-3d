export interface PenObservation {center:[number,number];axis:number;confidence:number;area:number;redRegion?:boolean;bounds?:[number,number,number,number]}
export interface PenDetection {pen:PenObservation|null;reason:string}
/** Bounded HSV components and PCA. Axis is undirected modulo pi, NOT wrist roll or depth. */
export function detectColorPen(data:Uint8ClampedArray,width:number,height:number,hue:number,tolerance=18,redRegion?:{previous:[number,number]|null}):PenDetection {
 const fail=(reason:string):PenDetection=>({pen:null,reason});
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<16||height<16||width*height>160000||data.length!==width*height*4||!Number.isFinite(hue)||hue<0||hue>=360||!Number.isFinite(tolerance)||tolerance<3||tolerance>35)return fail('invalid-input');
 const relaxed=hue===0&&!!redRegion;
 const mask=new Uint8Array(width*height),queue=new Int32Array(mask.length);
 for(let i=0;i<mask.length;i++){const r=data[i*4]/255,g=data[i*4+1]/255,b=data[i*4+2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;if(max<(relaxed?.12:.25)||d/Math.max(max,.001)<(relaxed?.25:.55)||data[i*4+3]<200)continue;let h=d===0?0:max===r?60*((g-b)/d%6):max===g?60*((b-r)/d+2):60*((r-g)/d+4);h=(h+360)%360;const delta=Math.abs(h-hue);if(Math.min(delta,360-delta)<=(relaxed?30:tolerance))mask[i]=1;}
 const candidates:PenObservation[]=[];let plausibleShafts=0;
 for(let seed=0;seed<mask.length;seed++){if(mask[seed]!==1)continue;let head=0,tail=1,sx=0,sy=0,sxx=0,syy=0,sxy=0,border=false,minX=width,minY=height,maxX=0,maxY=0;queue[0]=seed;mask[seed]=2;
  while(head<tail){const p=queue[head++],x=p%width,y=Math.floor(p/width);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;border ||= x<2||y<2||x>=width-2||y>=height-2;for(const q of [x>0?p-1:-1,x<width-1?p+1:-1,y>0?p-width:-1,y<height-1?p+width:-1])if(q>=0&&mask[q]===1){mask[q]=2;queue[tail++]=q;}}
  if(tail<30)continue;const x=sx/tail,y=sy/tail,a=sxx/tail-x*x,b=syy/tail-y*y,c=sxy/tail-x*y,disc=Math.hypot(a-b,2*c),major=(a+b+disc)/2,minor=(a+b-disc)/2,ratio=major/Math.max(minor,.1);
  // Only shaft-like components compete for identity. Border-truncated or
  // oversized shafts still count: do not silently choose another visible pen.
  if(ratio>=9&&major>=25)plausibleShafts++;
  if(relaxed||!border&&tail<mask.length*.15&&ratio>=9&&major>=25)candidates.push({...(relaxed?{redRegion:true}:{}),center:[x/(width-1),y/(height-1)],axis:.5*Math.atan2(2*c,a-b),confidence:Math.min(1,ratio/25),area:tail,bounds:[minX/width,minY/height,(maxX-minX+1)/width,(maxY-minY+1)/height]});
 }
 if(relaxed&&candidates.length){const previous=redRegion?.previous;const near=previous?candidates.filter(p=>Math.hypot(p.center[0]-previous[0],p.center[1]-previous[1])<=.25):[];const pool=near.length?near:candidates;pool.sort((a,b)=>near.length&&previous?Math.hypot(a.center[0]-previous[0],a.center[1]-previous[1])-Math.hypot(b.center[0]-previous[0],b.center[1]-previous[1]):b.area-a.area);return{pen:pool[0],reason:'red-region-position-only'};}
 if(plausibleShafts>1)return fail('ambiguous-color-components');
 return candidates.length===1?{pen:candidates[0],reason:'image-axis-only'}:fail('missing-occluded-or-not-elongated');
}
