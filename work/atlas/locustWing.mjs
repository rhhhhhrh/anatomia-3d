// Side view of the resting pair and a second, dorsally oriented study of the
// flight surfaces. Both use the same procedural vein network on a closed skin.
// No external image, texture, animation or rig is needed.
import {bell,dorsal,mix,oval,pair,patch,profile,smooth,strand} from "./locustGeometry.mjs";
import {trunk} from "./locustBody.mjs";
const {PI,cos,sin}=Math;

// Along each leathery forewing, width peaks before the middle. The colour
// pattern follows the surface in both poses, including the mottled distal field.
const opening=profile([[0,1.9],[.033,8.4],[.13,14.5],[.38,16.9],[.67,15],[.9,11.9],
  [.953,9.1],[.988,4.76],[1,.63]]);
function markings(t,v){
  const stripe=bell(v-.15,.056)+.71*bell(v-.76,.041);
  const dots=.5+.26*sin(31*v+14*t)+.21*sin(97*t-11*v)+.15*sin(63*v+57*t);
  return .98-.27*stripe-.57*smooth((dots-.51)/.36)*smooth((t-.08)/.36)
    -.27*bell(t-.48,.036)*bell(v-.61,.16)-.16*bell(t-.68,.039)*bell(v-.36,.25);
}
function forewing(s,rest){
  function surface(t,v,h){
    const [r]=opening(t),k=2*v-1;
    if(rest){
      const x=-52.1+223.2*t+2.2*k*sin(PI*t);
      const y=27.6-32.6*t+1.9*sin(PI*t)-.738*k*r+.56*h;
      const midline=.58+12*(1-smooth(t/.23));
      const fringe=16.4+7.72*smooth(t/.11)-19.4*smooth((t-.34)/.66)-3.48*smooth((t-.943)/.057);
      const z=s*(mix(midline,fringe,v)+5.25*sin(PI*v)*sin(PI*t)+.73*h);
      return [x,y,z];
    }
    const l=1.11*r;
    return [s*(13+223*t+.15*l*k),54.6+26*t+10*sin(PI*t)-l*k,
      25.2-1.7*t+6.6*sin(PI*t)+1.8*sin(PI*v)-.28*k*k+h];
  }
  const membrane=patch(90,28,(u,v,h)=>[...surface(u,v,.51*h),markings(u,v)]);
  const veins=[];
  for(const [i,v] of [.022,.146,.305,.489,.615,.752,.972].entries()){
    veins.push(strand(t=>surface(t,v+.043*sin(PI*2*t+i)*sin(PI*v),.511),
      t=>(i===0||i===2?.64:.41)*(1-.42*t),32,7,.6));
  }
  for(const [a,b,c] of [[.105,.354,.95],[.325,.29,.05],[.386,.54,.905],[.53,.29,.046],
    [.646,.465,.162],[.601,.59,.956],[.751,.486,.868],[.811,.15,.36]]){
    veins.push(strand(u=>surface(mix(a,.958,u),mix(b,c,smooth(u)),.49),
      t=>.4-.18*t,14,6,.58));
  }
  for(let i=0;i<15;i++){
    const t0=.174+.052*i;
    veins.push(strand(v=>surface(t0+.009*sin(v*33+i)+.014*v,.031+.942*v,.50),.20,17,5,.64));
  }
  return {membrane,veins};
}
export function tegmina(add){
  const wings=pair(s=>{
    const {membrane,veins}=forewing(s,true);
    return [membrane,...veins];
  });
  add("folded","收拢的前翅","Folded tegmina","overview","#a7c25c",wings,[118,-5,15]);
}

// The hindwing opens as a fluted fan, with additional, shorter radial veins
// between main folds. Vary radius smoothly rather than using a circular arc.
const radius=profile([[0,195],[.1,210],[.25,216],[.45,212],[.69,207],[.9,190],[1,170]]);
function hindwing(s){
  function surface(t,v,h){
    const a=-.064+1.532*v;
    const flute=cos(2*PI*12*v),r=8+t*(radius(v)[0]-8-1.95*flute);
    const wave=(.56+2.2*t)*flute;
    return [s*(8.5+r*cos(a)),25.2-r*sin(a),
      21.4-5*t+6*sin(PI*t)+wave-6.2*v+h];
  }
  const membrane=patch(34,96,(t,v,h)=>{
    const a=2*PI*12*v;
    const shade=.88+.065*cos(a)-.12*bell(t-.967,.027)-.12*bell(v-.045,.028);
    return [...surface(t,v,.348*h),shade];
  });
  const veins=[];
  for(let i=0;i<=24;i++){
    const long=i%2===0,v=i/24;
    veins.push(strand(t=>surface(mix(long?0:.22,1,t),v,.363),t=>(long?.69:.39)*(1-.53*t),
      15,7,long?.84:.69));
    if(i===24)continue;
    const u=.54+.12*cos(4.32*i);
    veins.push(strand(t=>surface(mix(u,.993,t),v+t/48,.345),.245,12,6,.67));
  }
  for(let i=0;i<7;i++){
    const a=.58+.065*i;
    veins.push(strand(v=>surface(a+.016*sin(24*PI*v+i),v,.345),.20,110,5,.71));
  }
  veins.push(strand(v=>surface(1,v,.13),.51,104,7,.95));
  return {membrane,veins};
}
export function spread(add){
  const mount=[],fore=[],hind=[],veins=[];
  // Reuse the chest profiles from the side pose. The head is represented by
  // a compact dorsal outline so the enlarged wings can fill the frame.
  trunk((key,name,en,groups,color,shapes)=>{
    const parts=shapes.map(dorsal);
    if(key==="mesothorax"||key==="metathorax"){
      const front=key==="mesothorax";
      const y=front?53:25;
      parts.push(...pair(s=>oval([s*15,y,23.5],[5.8,9.5,3.45],s*.12,.92,12)));
      add(front?"frontbase":"rearbase",name+"与"+(front?"前":"后")+"翅基部",
        (front?"Forewing and mesothoracic":"Hindwing and metathoracic")+" articulation",
        "flight",color,parts,[0,y,35]);
    }else if(key!=="tympanum")mount.push(...parts);
  });
  mount.push(oval([0,124,22],[18.7,22.7,23.1],0,.93,18));
  for(const s of [1,-1]){
    mount.push(oval([s*15,131,30],[6.2,10.63,13.7],0,.43,15));
    mount.push(strand([[s*11,140,26],[s*32,164,32],[s*61,182,34],[s*91,193,35]],
      t=>1.64-.69*t,44,9,t=>(.71-.25*t)*(.82+.17*cos(PI*32*t))));
    const a=forewing(s,false),b=hindwing(s);
    fore.push(a.membrane); hind.push(b.membrane);
    veins.push(...a.veins,...b.veins);
  }
  add("axis","展翅时的身体轮廓","Body in dorsal view","flight","#adca62",mount,[0,-58,14]);
  add("forewing","展开的前翅","Spread forewings (tegmina)","flight","#bfd26d",fore,[150,84,35]);
  add("hindwing","展开的后翅","Spread hindwings","flight","#f4db91",hind,[-149,-82,23]);
  add("veins","翅脉","Wing veins","flight","#8f8d42",veins,[158,-50,22]);
}
