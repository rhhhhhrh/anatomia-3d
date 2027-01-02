import type {CarpPixels} from "./carpRecords";

export type FitTake="detail"|"broadside";
export type Plate=FitTake|"reverse";
export type Take=Plate|"heldOut";
export const referenceWidth=(take:Take)=>take==="detail"?1300:1024;

// Raw, annotated visible surface. No render enters this function. The
// plate in the public collection is white. Include dim edge pixels and
// pale belly scales, omit the detached grey shadow below the specimen.
// A thin edge in the original is already optically mixed with white.
// Measured contact lines exclude the shadow cast by the belly and fins.
// X intervals outside this strip rely solely on the image matte.
const nearContact:Outline=[[294,545],[320,548],[374,546],[399,546],[400,558],[403,565],[412,574],[420,587],
 [429,589],[460,592],[470,591],[481,587],[489,582],[520,561],[533,555],[564,561],
 [618,565],[664,566],[694,566],[720,565],[740,563],[784,557]];
const wideContact:Outline=[[453,351],[499,349],[523,342],[559,336],[600,343],[605,357],[614,361],[644,362],
 [677,357],[690,353],[718,357],[752,360],[795,354]];
// At integer sample centres on the 1024 x 512 exposure. Yellow
// highlights survive the studio exclusion even on the pale belly.
const reverseContact:Outline=[[0,364],[52,359],[70,368],[84,372],[91,365],[154,374],
 [252,403],[358,405],[443,400],[507,405],[571,412],[600,408],[704,372],[758,395],[803,389],[1024,368]];
function margin(points:Outline,u:number){
 if(u<points[0][0]||u>points[points.length-1][0])return Infinity;
 let i=1;
 while(points[i][0]<u)i++;
 const [a,x]=points[i-1],[b,y]=points[i];
 return x+(y-x)*(u-a)/(b-a);
}
export function foreground(image:CarpPixels,take:Take){
 const {width:w,height:h,data}=image;
 const mask=new Uint8Array(w*h);
 const unit=w/referenceWidth(take);
 const ground=Float32Array.from({length:w},(_,i)=>take==="heldOut"?Infinity:
  take==="reverse"?margin(reverseContact,(i+.5)/unit-.5)+.5:margin(take==="detail"?nearContact:wideContact,(i+.5)/unit));
 for(let y=0;y<h;y++){
  const v=(y+.5)/unit;
  for(let x=0,k=y*w;x<w;x++,k++){
   const i=k*4;
   const r=data[i],g=data[i+1],b=data[i+2];
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b);
   const studio=take==="detail"?v>495:take==="broadside"?v>307:false;
   const observed=take==="reverse"?lo<229&&(hi<185||hi-lo>8):lo<245&&(hi<241||hi-lo>=10);
   if(!observed||v>ground[x]||studio&&hi-lo<10&&hi>176)continue;
   const u=(x+.5)/unit;
   if(take==="detail"&&v>550&&u<390&&hi-lo<30)continue;
   if(take==="broadside"&&v>360&&u<904&&hi-lo<21)continue;
   if(take==="reverse"&&v>384.5&&hi-lo<18&&lo>162)continue;
   mask[k]=1;
  }
 }
 // Retain the continuous subject. This also excludes isolated studio
 // dust without eroding the narrow barbels, broken fin rays or pores.
 const stack=new Int32Array(w*h);
 let size=0,offset=0;
 for(let k=0;k<mask.length;k++){
  if(mask[k]!==1)continue;
  const begin=size;
  stack[size++]=k;mask[k]=2;
  while(offset<size){
   const u=stack[offset++],x=u%w;
   const lo=x?u-1:u,hi=x+1===w?u:u+1;
   for(let q=lo;q<=hi;q++){
    if(mask[q]===1){stack[size++]=q;mask[q]=2}
    if(mask[q-w]===1){stack[size++]=q-w;mask[q-w]=2}
    if(mask[q+w]===1){stack[size++]=q+w;mask[q+w]=2}
   }
  }
  if(size-begin<Math.ceil((take==="reverse"?6:8)*unit*unit))for(let i=begin;i<size;i++)mask[stack[i]]=0;
 }
 for(let i=0;i<mask.length;i++)if(mask[i])mask[i]=1;
 return mask;
}

// Apertures separate the fins, barbels, operculum, orbit and jaw from
// the torso. The material and thickness of each can then move in depth
// without a duplicate copy of the eye or fin printed on the flank.
export type Outline=readonly (readonly [number,number])[];
type Region=readonly [number,Outline];
const detail:Region[]=[
 [3,[[52,226],[117,203],[176,168],[263,128],[314,112],[379,94],[429,74],[453,64],[417,14],[126,46]]],
 [4,[[0,414],[95,413],[124,439],[175,465],[110,525],[15,508]]],
 [5,[[215,519],[314,517],[358,523],[417,546],[416,576],[286,578]]],
 [6,[[387,568],[406,554],[444,543],[504,521],[556,504],[605,491],[619,484],[649,481],[659,488],[649,504],[610,519],[564,535],[535,549],[489,584],[472,615],[386,603]]],
 [7,[[629,369],[636,312],[666,266],[694,227],[732,229],[771,243],[779,310],[763,372],[761,427],[779,471],[795,502],[716,497],[667,469],[642,427]]],
 [8,[[1044,472],[1118,483],[1112,547],[1032,527],[1013,485]]],
 [11,[[990,480],[1004,487],[1029,565],[1010,566],[997,517]]],
 [12,[[1011,445],[1022,434],[1023,475],[1013,472]]]
];
const side:Region[]=[
 [2,[[0,60],[132,112],[111,152],[113,198],[127,227],[160,257],[70,309],[0,313]]],
 [3,[[181,118],[244,112],[269,99],[340,82],[419,76],[514,78],[623,67],[572,23],[259,19]]],
 [4,[[176,241],[256,245],[278,257],[298,264],[327,276],[300,324],[163,323]]],
 [5,[[406,319],[453,314],[501,316],[559,330],[507,367],[402,355]]],
 [6,[[598,326],[604,310],[620,307],[671,316],[711,321],[736,320],[747,325],[739,334],[716,340],[680,355],[638,365],[603,361]]],
 [7,[[736,286],[742,252],[757,233],[784,201],[824,207],[828,235],[815,283],[823,321],[841,340],[784,339],[757,329],[743,308]]],
 [8,[[927,341],[971,333],[966,381],[922,366]]],
 [11,[[905,335],[915,336],[921,375],[910,376]]],
 [12,[[922,320],[928,320],[927,341],[923,339]]]
];
const reverse:Region[]=[
 [2,[[849,190],[908,104],[1024,117],[1024,371],[849,329],[865,308],[881,295],[890,283],[895,269],[898,251],[895,237],[889,221],[873,196]]],
 [3,[[414,134],[434,116],[680,98],[816,162],[798,202],[717,177],[623,153],[523,141]]],
 [4,[[698,361],[715,356],[736,347],[759,331],[773,330],[802,336],[813,406],[702,381]]],
 [5,[[468,379],[490,376],[517,375],[560,380],[586,382],[594,394],[594,406],[575,408],[539,404],[505,397],[480,386]]],
 [6,[[255,335],[275,334],[339,335],[365,338],[385,347],[404,358],[406,367],[398,383],[374,386],[344,385],[303,377],[279,354]]],
 [7,[[168,246],[179,230],[225,215],[247,250],[254,280],[242,317],[227,344],[199,362],[171,348]]],
 [8,[[38,301],[83,306],[103,335],[76,361],[38,366]]],
 [11,[[77,336],[85,335],[79,373],[70,367]]],
 [12,[[67,307],[78,307],[73,329],[65,329]]]
];
const ellipse=(x:number,y:number,rx:number,ry:number):Outline=>
 Array.from({length:48},(_,i)=>{
  const a=Math.PI*i/24;
  return [x+rx*Math.cos(a),y+ry*Math.sin(a)] as const;
 });
export function owners(subject:Uint8Array,width:number,take:Plate){
 const surface=subject.slice(),scale=width/referenceWidth(take),height=surface.length/width;
 const overlays:Region[]=take==="detail"?
  [...detail,[9,ellipse(876,351,38.5,39.5)],[10,ellipse(966,346,16,16)]]:
  take==="reverse"?[...reverse,[9,ellipse(122,271.5,15.2,15.8)],[10,ellipse(91,272,8,8)]]:
  [...side,[9,ellipse(872.5,282.7,16.8,17.7)],[10,ellipse(912,282,8.1,7.3)]];
 for(const [id,ring] of overlays){
  const points=ring.map(([x,y])=>[x*scale,y*scale]);
  const lo=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))));
  const hi=Math.min(height,Math.ceil(Math.max(...points.map(p=>p[1]))));
  for(let j=lo;j<hi;j++){
   const y=j+.5,ends=[];
   for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if((y<a[1])===(y<b[1]))continue;
    ends.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));
   }
   ends.sort((a,b)=>a-b);
   for(let i=0;i<ends.length;i+=2){
    const first=Math.max(0,Math.ceil(ends[i]-.5));
    const after=Math.min(width,Math.ceil(ends[i+1]-.5));
    for(let x=first;x<after;x++){
     const k=j*width+x;
     if(surface[k])surface[k]=id;
    }
   }
  }
 }
 return surface;
}
