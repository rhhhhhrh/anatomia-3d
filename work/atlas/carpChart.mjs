// Material-space charts for the mounted carp, not a background plate.
// All reference landmarks use edge coordinates in the 1300 x 650 and
// 1024 x 512 frames. Source bytes are sampled at full native resolution.
// Sam Stukel, USFWS (public domain). See carpSurvey.mjs for provenance.
import {profile, mix, smooth, bell} from "./fishGeometry.mjs";
import {registerMaterial,faceCharts} from "./carpPigment.mjs";
import {body} from "./fishBody.mjs";

const {sin,cos,hypot,min,max,abs,floor,round,PI}=Math;
const limit=(x,a=0,b=1)=>max(a,min(b,x));
const mixColour=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const grade=(rgb,gain)=>rgb.map(v=>limit(round(v*gain),0,255));

export function sampler({width,height,data},extent){
 const ratio=width/extent,dx=width*3;
 return (x,y)=>{
  const a=limit(x*ratio-.5,0,width-1.00001),b=limit(y*ratio-.5,0,height-1.00001);
  const i=floor(a),j=floor(b),u=a-i,v=b-j,at=3*i+j*dx;
  const channel=k=>mix(mix(data[k],data[k+3],u),mix(data[k+dx],data[k+dx+3],u),v);
  return [channel(at),channel(at+1),channel(at+2)];
 };
}

// Transverse reference cuts. Follow the dorsal and ventral margins
// independently. There is no colour from the white tabletop in this chart.
const face=profile([
 [-189,1094,389,419,435],[-185,1081,378,418,456],[-180,1050,363,410,475],
 [-174,1010,300,388,482],[-167,963,270,369,498],[-161,921,241,361,511],
 [-156,872,212,361,509],[-151,839,188,356,506],[-146,807,169,349,501],
 [-140,773,158,345,498],[-130,729,208,344,499],[-121,691,236,345,482],
 [-112,660,270,342,471],[-105,644,305,342,450],[-99,629,325,340,434],
 [-93,601,151,315,444],[-86,559,121,307,455],[-79,526,101,296,472]
]);
const gillEdge=profile([[172,786],[215,724],[232,690],[271,661],[315,642],[361,636],[407,643],[450,665],[484,694],[505,761]]);
function headMap(photo,x,y){
 const [sx,hi,mid,lo]=face(x);
 const [a,b]=body(limit(x,-184.9,-79)),tall=y>=0?max(a,2):-b;
 const t=limit(abs(y)/tall);
 const lift=smooth((-126-x)/18)*smooth((x+182)/14);
 let v=mix(mid,y>=0?hi:lo,t);
 v=mix(v,361-4.64*(y-.045*(x+156)),.69*lift*(1-smooth((t-.34)/.64)));
 let u=sx+(.34*y+.003*y*y)*smooth((x+162)/30);
 // Give the operculum its own curve. The original cover remains
 // selectable. No photograph of a second cover is left underneath it.
 const lateral=smooth((x+145)/23);
 const q=limit((x+146+.117*y)/45);
 const margin=gillEdge(v)[0];
 u=mix(u,mix(770,margin+2,q),lateral);
 if(x> -121)u=max(u,margin+7.4);
 // Exclude the recorded pupil and nasal tube from the face. Those
 // structures have their own solid meshes and separate coordinates.
 const feather=(cx,cy,inner,outer)=>1-smooth((hypot(u-cx,v-cy)-inner)/(outer-inner));
 // Sample neighbouring cheek pigment beneath the independent optical
 // solids. Radially collapsing the border leaves a star at their seams.
 const orbit=feather(873,351,30,43);
 const nostril=feather(966,347,17,25);
 const sclera=photo(923+(u-873)*.36,391+(v-351)*.48);
 const bridge=photo(943+(u-966)*.47,319+(v-346)*.53);
 // Keep the barbels separate and continue the irregular, pale throat
 // around the folded underside. Never replicate the mouth on the head.
 const nose=smooth((-x-170.5)/12.9);
 const side=mix(u,946+113*nose,.91*smooth((-x-167)/11));
 // The remapped upper lip must never sample the nasal aperture.
 const bridgeHeight=379-.168*(side-984)-.72*y;
 const up=photo(side-.75*y,Math.max(366-.37*y,bridgeHeight));
 const low=photo(925+.96*(y+17)-1.19*(x+173),462+.822*(y+17)-.63*(x+173));
 const sunny=photo(980+2.38*y-1.62*(x+174),475+1.71*y);
 const rim=mixColour(up,mixColour(low,sunny,.44),smooth((-y-6)/8));
 const near=mixColour(mixColour(photo(u,v),sclera,orbit),bridge,nostril);
 const remove=smooth((u-969)/24)*smooth((v-395)/36);
 const source=mixColour(near,rim,max(remove,smooth((-x-167.9)/9.2)));
 const crown=smooth((y-10)/27)*(1-lift);
 const chin=smooth((-y-11)/23);
 const distant=photo(730-4.3*(x+132)+.23*y,214-1.9*y+1.63*sin(x*.19));
 const back=mixColour(distant,[80,81,89],.24);
 const base=mixColour(source,back,crown*.72*smooth((x+145)/19));
 return grade(mixColour(base,[236,215,185],.39*chin),1.027-.034*chin);
}

// A continuous pigment field, anchored to the dorsal meridian, pore
// canal and lower margin. Adjacent closed plates and the thin backing
// address exactly the same point when they meet. Keep the white table,
// folded fins and removable cover out of this layer.
const lateral=profile([
 [-148,830,876],[-130,761,810],[-117,709,778],[-102,640,738],
 [-96,606,719],[-87,562,694],[-76,512,662],[-64,465,633],
 [-50,411,596],[-32,348,548],[-10,268,491],[13,195,428],
 [36,121,360],[62,50,292],[78,12,253],[93,-17,219],
 [111,-51,169],[124,-78,117]
]);
// Pixel traces on the two source records. The field terminates *inside*
// the photographed edge. Traces are independent of the comparison masks.
const roll=profile([
 [0,257,314,388],[35,256,313,389],[58,248,311,394],
 [81,237,310,399],[99,223,310,406],[121,210,308,419],
 [165,183,303,444],[238,146,301,482],[309,122,300,505],
 [361,105,300,519],[428,88,298,536],[480,76,298,546],
 [540,74,299,549],[601,79,303,551],[664,87,313,549],
 [713,103,321,547],[772,126,328,535],[830,170,332,523]
]);
const rear=profile([
 [115,143,190,233],[161,140,190,236],[204,132,191,234],
 [260,110,193,243],[314,97,195,265],[372,86,203,283],
 [418,83,207,293],[484,84,214,304]
]);
const shadowLimit=profile([
 [0,610],[386,559],[404,551],[448,539],[500,521],
 [552,504],[602,491],[630,480],[669,475],[706,489],[754,505]
]);
function flank(photo,wide,longitudinal,register){
 const dx=(Math.sqrt(25+.09*max(0,longitudinal-16))-5)/.045;
 const x=limit(124-dx,-148,123.4);
 const [hi,lo]=body(x);
 const [u,w]=lateral(x);
 // Allow the station to wrap where the flank meets the back. The far
 // side, never seen independently, uses the reflected calibration.
 const warp=limit((x+140)/55)*limit((99-x)/55);
 const mid=mix(lo,hi,.5);
 const edge=(h,source)=>mix(source[1],h>0?source[0]:source[2],abs(h));
 return y=>{
  const h=limit((y-mid)/max(.3,hi-mid),-1,1);
  const dy=1-Math.sqrt(max(0,1-h*h));
  const s=limit(u+dy*(26+44*warp)+6.8*h,1.1,826);
  const t=edge(h,roll(s));
  const under=smooth((t-shadowLimit(s)[0]+23)/28)*smooth((s-371)/36);
  const hidden=smooth((s-gillEdge(t)[0]+19)/26)*smooth((t-136)/50);
  const border=limit(s,5,788);
  const local=photo(border,t);
  // Occluded shoulder: extend pigment from a neighbouring abdominal
  // column before fitting the real, separately movable pectoral fin.
  const q=302+61*Math.sin((border-468)/77)-8*dy;
  const belly=photo(q,edge(h,roll(q)));
  const ventral=mixColour(belly,[235,211,170],.45*smooth((-h-.66)/.34));
  let rgb=mixColour(local,ventral,under);
  const nape=photo(572+(s-659)*.48,106+limit((t-107)*.67,-13,265));
  rgb=mixColour(rgb,mixColour(nape,[86,86,93],.37),hidden*(1-under));
  const b=limit(w+3*h-13*smooth((x-91)/30),117,456),v=edge(h,rear(b));
  const far=wide(b,v);
  const taper=smooth((x-40)/17);
  const wet=1-.19*smooth((-h-.26)/.51);
  const side=mixColour(rgb,far,taper);
  // A shallow ventral roll carries the base pigment into the underside.
  const glint=smooth((-h-.42)/.51)*smooth((95-x)/44);
  const tone=mixColour(side,[240,222,187],glint*.42*wet);
  // Reduce the photograph's broad backlight before relighting it.
  const shine=bell(h-.83,.181)*smooth((-x-37)/57);
  const rim=smooth((abs(h)-.878)/.123);
  const shade=1.018-.149*shine-.062*rim;
  return register(x,y,grade(tone,shade));
 };
}

// Landmarks run along the crumpled distal margin, including the
// two faces of the returning fold. Positions lie inside the pigment.
const caudal=profile([
 [0,126,139,30,93],[1,122,144,28,109],[2,120,149,35,129],
 [3,119,155,49,149],[4,116,165,68,168],[5,115,178,75,184],
 [6,117,188,61,203],[7,119,198,48,215],[8,120,207,38,225],
 [9,122,214,35,243],[10,125,221,57,238],[11,127,224,94,231],
 [12,134,228,91,245],[13,129,230,61,266],[14,126,232,36,280]
]);
// Each membrane runs from its actual root to its own free edge. Sampling
// on either side of a ray is continuous as the web folds in depth.
function fan(photo,wide,i,s,t){
 const at=(a,b,c,d)=>mix(mix(a,b,s),mix(c,d,s),t);
 if(i===0){
  const [a,b,c,d]=caudal(14*s);
  const x=mix(a,c,t),y=mix(b,d,t)+sin(t*PI)*(5.1-9.5*s);
  const sample=wide(x,y);
  const fade=smooth((min(...sample)-142)/64);
  const neighbour=wide(mix(108,c,.54),mix(b,d,.57));
  const raw=mixColour(sample,neighbour,fade);
  const web=smooth((s-.14)/.154)*(1-smooth((s-.73)/.21));
  return grade(mixColour(raw,[104,96,89],.049),.949-.07*web);
 }
 if(i===1){
  // The front fold turns back over the longer, more translucent fan.
  // Sample on either side of the overlapping ridge, along the rays.
  const u=limit((s-.22)/.78);
  const edgeX=466-238*u,edgeY=53+36*u**3-3*sin(u*PI);
  const baseX=528-251*u,baseY=70+29*u**2;
  const ray=wide(mix(baseX,edgeX,t),mix(baseY,edgeY,t));
  const grain=photo(mix(281-146*u,245-147*u,t),mix(112+61*u*u,99+66*u*u,t));
  const tone=mixColour(ray,grain,.46);
  const front=photo(413-292*min(s,.29)-36*t,81-15*t+52*s);
  const light=mixColour(front,tone,smooth((s-.18)/.069));
  const margin=mixColour(light,[87,79,73],smooth((min(...light)-143)/64));
  return grade(margin,.868+.096*t);
 }
 if(i===2){
  const base=wide(at(282,251,250,223),at(267,250,299,261));
  const ventral=photo(at(130,103,100,73),at(455,424,489,437));
  return grade(mixColour(base,ventral,.48),.939);
 }
 if(i===3){
  const a=wide(at(739,736,610,620),at(324,332,312,352)+2*t*sin(PI*s));
  const b=photo(at(649,649,405,454),at(493,500,568,582)+3*t*sin(PI*s)-5*sin(t*PI));
  return grade(mixColour(a,b,.54),.995-.096*(1-t));
 }
 return wide(at(487,535,434,465),at(322,330,325,345));
}

// Follow the dark centre of each visible barbel and its two lighter
// margins in the detail exposure. Avoid any white beyond the tapered tip.
const frontWhisker=profile([[438,1021,2.82],[445,1018,3.16],[452,1015.6,2.47],
 [458,1015.7,1.78],[463,1016.64,1.36],[467.4,1019.4,.54]]);
const rearWhisker=profile([[485,996,5.3],[494,998,4.48],[506,1001,4],
 [518,1004.9,3.52],[532,1009.7,2.97],[541,1014,2.1],[551.5,1019,.61]]);
function whisker(photo,rear,t,u){
 const y=rear?mix(485,551.5,t):mix(438,467.4,t);
 const [x,r]=(rear?rearWhisker:frontWhisker)(y);
 const pigment=photo(x+r*(u-.5)*2,y);
 return grade(pigment,rear?1.05-.19*t:1.11);
}

// The mouth folds back on itself. Parameterise the upper and lower
// vermilion separately so the open area does not receive a white photo
// background. The recess samples the dark tissue inside the aperture.
function labial(photo,u,v){
 const upperX=1102-79*u**1.64,lowerX=1086-69*u**1.2;
 const upper=photo(upperX,430+.592*(1102-upperX)+26*(v-.206)+1.6*sin(12*u));
 const lower=photo(lowerX,499-12*u*u+34*(v-.744)+1.25*cos(14*u));
 const recess=photo(1061-11*u,471+32*(v-.5)-6.3*u);
 const bend=mixColour(upper,lower,smooth((v-.374)/.26));
 const throat=bell(v-.5,.122)*(1-smooth((u-.71)/.26));
 const roll=.884+.073*bell(v-.25,.115)+.063*bell(v-.75,.138);
 const shade=.471+.26*smooth(u)+.25*smooth(abs(v-.5)*8);
 return grade(mixColour(bend,grade(recess,shade),throat),roll);
}

export function materialChart(detail,whole){
 const photo=sampler(detail,1300),wide=sampler(whole,1024);
 const width=4096,height=3072,data=Buffer.alloc(width*height*3,104);
 function block(x0,y0,w,h,fn){
  for(let j=0;j<h;j++){
   let off=3*((j+y0)*width+x0);
   for(let i=0;i<w;i++){
    const c=fn(i+.5,j+.5);
    for(let k=0;k<3;k++)data[off++]=limit(round(c[k]),0,255);
   }
  }
 }
 const register=registerMaterial(detail,whole,photo,wide);
 block(0,0,1792,1888,(u,v)=>{
  const x=u/16-192,y=60-v/16;
  const side=register(x,y,headMap(photo,x,y),true);
  const [hi,lo]=body(limit(x,-183.5,-79));
  const h=(2*y-hi-lo)/(hi-lo);
  const dorsal=smooth((h-.67)/.32)*smooth((x+181)/9)*(1-smooth((x+120)/19));
  if(!dorsal)return side;
  const column=limit(846-5.34*(x+145)-.73*(y-24),701,995);
  const arc=photo(column,235+.57*(column-838)+.56*(hi-y)+.17*(y-20));
  return mixColour(side,arc,dorsal*.96);
 });
 // The right half of the chart is shared by all 816 caps. The
 // quadratic spacing reserves the most pixels for the close-up.
 let page;
 block(2048,0,2048,3072,(a,b)=>{
  if(a===.5)page=flank(photo,wide,b,register);
  return page((1024-a)/15.5);
 });
 // The unoccupied corner above the head silhouette holds the
 // transverse crown chart. Pad island edges for mip filtering.
 const {snout,crown}=faceCharts(photo);
 block(4,4,896,428,(a,b)=>crown(26+limit((a-16)/864)*33,limit((b-16)/396)*18));
 block(1800,4,240,1884,(a,b)=>snout(10+(a-16)/10.4,limit((b-16)/1852)));
 for(const row of [0,1]){
  block(8,1612+row*128,630,124,(a,b)=>whisker(photo,row,limit((a-15)/600),limit((b-12)/100)));
 }
 block(0,1904,736,736,(u,v)=>photo(872+(u-368)/8,351+(v-368)/8));
 block(0,2656,384,384,(u,v)=>photo(966+(u-192)/9,346+(v-192)/9));
 block(396,2656,352,400,(u,v)=>labial(photo,limit((u-24)/296),limit((v-32)/320)));
 for(let i=0;i<5;i++){
  block(768,1920+i*224,1248,224,(u,v)=>fan(photo,wide,i,limit((v-12)/200),limit((u-16)/1216)));
 }
 return {width,height,data};
}
