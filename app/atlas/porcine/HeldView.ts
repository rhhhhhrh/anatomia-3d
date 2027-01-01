import {firstHit} from "./firstHit";
import * as T from "three";
import type {MovingContact} from "./MovingContact";
import {CradleBend} from "./cradleBend";
import {SupportMap} from "./palmSupport";
import {gloveUnit,holdPair,edgeAlong,palmAcross,receiveHalf,type RightLoad} from "./pairedSupport";
import {heldProfile,holdLens,type Grip} from "./heldScale";
import type {PhysicalTool} from "./labState";
import type {Fragment,Location} from "./Tray";
import {gloveGeometry,ringGrip,pinchGrip,type HandSide} from "./gloveGeometry";

const V=T.Vector3,Q=T.Quaternion;
const up=new V(0,0,1);
const scale=gloveUnit;
const at=new V(-.15,-2.04,3.81);
const wrist=new Q().setFromEuler(new T.Euler(.22,-.135,-.62,"ZXY"));
const offering=new Q().setFromEuler(new T.Euler(.22,-.135,-.107,"ZXY"));

// The holding wrist follows a small fraction of a turn, with the
// specimen centre as pivot. The sine of the relative rotation gives
// the same bounded pose for q and -q, including after a full turn.
// Never apply the wrist transform to the specimen or to the camera.
function supportAttitude(attitude:T.Quaternion,rest?:T.Quaternion,wristPose=wrist){
 if(!rest)return wristPose;
 const q=attitude.clone().multiply(rest.clone().invert()).normalize();
 const bend=new V(q.x,q.y,q.z).multiplyScalar(2*q.w).applyQuaternion(wristPose.clone().invert());
 bend.x*=.184;bend.y*=.204;bend.z*=.165;
 const angle=bend.length();
 if(angle<1e-8)return wristPose;
 return wristPose.clone().multiply(new Q().setFromAxisAngle(bend.multiplyScalar(1/angle),angle));
}
function nitrile(side:HandSide){
 const left=side==="left";
 const m=new T.MeshPhysicalMaterial({
  color:0x3c729f,roughness:.475,metalness:0,vertexColors:true,
  specularIntensity:.46,clearcoat:.12,clearcoatRoughness:.46,envMapIntensity:.65,
  sheen:.24,sheenColor:0x91b2c2,sheenRoughness:.55
 });
 m.userData.tissue="glove";
 if(left){
  m.color.setHex(0x4077a5);
  m.roughness=.447;m.clearcoat=.096;m.sheen=.139;
  m.sheenRoughness=.637;m.specularIntensity=.528;
 }
 if(!left){m.roughness=.462;m.clearcoat=.096;m.clearcoatRoughness=.48;m.sheen=.154}
 m.customProgramCacheKey=()=>left?"nitrile-held-v6":"nitrile-grip-v4";
 m.onBeforeCompile=s=>{
  const field=left?"varying vec4 heldFold;\nvarying vec4 heldBand;\n":"varying vec4 gripBand;\n";
  const channels=left?"attribute vec2 gloveFold;\nattribute float gloveContact;\nattribute vec3 gloveRest;\nattribute vec4 gloveBand;\n":"attribute vec4 gripFold;\nattribute vec2 gripRest;\n";
  // Large excursions come from articulated digits. Only local changes
  // in the support patch should iron the fine pressure wrinkles flat.
  const sample=left?"latex=gloveRest;\nheldBand=gloveBand;\nfloat deflection=length(position-gloveRest);\nfloat supportLoad=1.0-smoothstep(3.2,7.8,deflection);\nheldFold=vec4(gloveFold,min(deflection*1.15,1.0)*mix(.24,1.0,supportLoad),gloveContact);":"latex=vec3(gripRest.x,position.y,gripRest.y);\ngripBand=gripFold;";
  s.vertexShader=field+channels+"varying vec3 latex;\n"+s.vertexShader.replace("#include <begin_vertex>",
   "#include <begin_vertex>\n"+sample);
  const folds=left?"":`
  // Shallow transverse rib with a narrow trough. Positions are local
  // to the glove, independent of the lens, stroke and instrument.
  vec3 gripLip(vec3 d){
   vec3 r=d*d;
   return exp(-r*.71)-1.59*exp(-r*3.68);
  }
  `;
  s.fragmentShader=field+folds+`varying vec3 latex;
  float fine(vec3 p) {
   vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
   vec4 a=dot(i,vec3(1,157,113))+vec4(0,1,157,158);
   vec4 b=mix(fract(sin(a)*18563.953),fract(sin(a+113.0)*18563.953),f.z);
   return mix(mix(b.x,b.y,f.x),mix(b.z,b.w,f.x),f.y)-.5;
  }
  `+s.fragmentShader.replace("#include <normal_fragment_maps>",`
    #include <normal_fragment_maps>
    float px=max(length(dFdx(latex)),length(dFdy(latex)));
    ${left?`
    // Heights are in the glove's rest units. Filter each octave against
    // its pixel footprint before converting to view-space gradients.
    float grain=(1.0-smoothstep(.065,.42,px))*fine(latex*3.06);
    float pores=(1.0-smoothstep(.19,1.17,px))*fine(latex*1.03);
    float bloom=fine(latex*.297)*.48+fine(latex*.074)*.52;
    float wrinkle=heldFold.x;
    float tension=heldFold.y;
    float pressure=heldFold.z;
    float taut=heldBand.z;
    float pleat=wrinkle/(1.0+2.55*abs(wrinkle));
    // Transverse compression follows the local bend axis. Fade
    // competing folds at the webs and subpixel detail in distant views.
    float warp=.87*bloom+.23*pores;
    float arc=heldBand.x/max(heldBand.y,.002)+warp;
    vec3 rib=vec3(arc,arc-3.15-.41*bloom,arc+3.68+.53*bloom);
    vec3 band=exp(-rib*rib*.79)-1.61*exp(-rib*rib*3.31);
    // Secondary wrinkles terminate across the joint instead of
    // forming complete rings around each finger.
    float sidePull=fine(latex*.115+vec3(1.,1.,.15));
    vec2 tuck=vec2(arc+1.35-1.8*sidePull,arc-1.51+.57*bloom);
    vec2 liplet=exp(-tuck*tuck*3.1)-1.78*exp(-tuck*tuck*13.);
    float bias=smoothstep(-.18,.24,sidePull+.29*bloom);
    float interrupted=dot(liplet,vec2(.066*bias,.048*(1.-bias)));
    float finger=(dot(band,vec3(.158,.088,.072))+interrupted)*heldBand.y;
    // Compliant film over the thumb saddle and heel of the palm.
    // Under load local extension smooths the fine crests before they
    // reach the contact patch. Noise stays at its original material point.
    vec2 hand=latex.xy;
    float thumb=hand.x+.013*(hand.y-9.0)*(hand.y-9.0)+7.4;
    float saddle=hand.y-.277*hand.x-9.5+.0042*hand.x*hand.x;
    float wrist=hand.y+39.0+.118*hand.x+.004*hand.x*hand.x;
    vec3 d=vec3(thumb,saddle,wrist)+warp;
    vec3 limits=vec3((hand.y+6.0)*.051,hand.x*.033,hand.x*.042);
    vec3 lip=exp(-limits*limits)*(exp(-d*d*.71)-exp(-d*d*3.5)*1.57);
    float palm=dot(lip,vec3(.101,.108,.078))*smoothstep(-12.0,-3.0,latex.z)
      *(1.0-smoothstep(7.0,15.0,latex.z));
    float valley=hand.y-.32*hand.x+.006*hand.x*hand.x+17.+1.23*warp;
    vec3 fan=vec3(valley,valley+4.21-.159*hand.x,valley-1.54+.086*hand.x);
    vec3 run=exp(-fan*fan*.62)-1.36*exp(-fan*fan*4.61);
    float drawn=dot(run,vec3(.113,.077,.053))*exp(-.0026*(hand.x-9.)*(hand.x-9.))
      *smoothstep(-9.,-2.,latex.z)*(1.-smoothstep(4.,15.,latex.z));
    float trace=(finger+palm+drawn)*(1.0-smoothstep(.33,1.43,px))+.19*heldBand.w;
    trace*=1.0-.53*pressure;
    float crease=min(0.0,pleat)+.88*min(0.0,trace);
    float stretch=clamp(.63*taut+.24*tension+.39*pressure,0.,1.);
    diffuseColor.rgb*=vec3(1.)+vec3(.126,.065,.019)*stretch
      +.073*bloom+.036*grain+.036*pores+.38*crease;
    roughnessFactor=clamp(roughnessFactor+.116*grain+.073*pores+.067*bloom
     -.032*tension-.027*pressure+.019*taut-.17*crease,.325,.708);
    vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
    vec3 U=cross(dy,normal),V=cross(normal,dx);
    float det=dot(dx,U);
    float micro=(.025*grain+.037*pores+.061*bloom)*(1.0-.26*taut-.21*pressure);
    // The glove is still dry beyond the contact zone. Film edge and
    // small beads are expressed in material coordinates, so turning the
    // camera changes their reflection but cannot slide them over skin.
    float loadFilm=smoothstep(.026,.55,heldFold.w);
    float pools=.86*bloom+.43*pores+.27*grain;
    float wet=loadFilm*(.085+.915*smoothstep(.12,.59,loadFilm*.49+pools));
    // Tiny fluid menisci can collect on the edges of real contact
    // patches. Each drop is a filtered material-space height, with a
    // rounded crown, a narrow pinning ring, and its own coat roughness.
    float beadBand=smoothstep(.008,.16,heldFold.w)*(1.-smoothstep(.51,.91,heldFold.w));
    vec3 bath=latex*.54+vec3(.17,.31,.07)*bloom;
    vec3 cell=floor(bath);
    vec3 coin=fract(sin(dot(cell,vec3(93.,17.,131.))+vec3(4.,22.,73.))*917.27);
    vec3 delta=fract(bath)-(.327+.346*coin);
    float dome=1.-dot(delta,delta)/(.013+.067*coin.z);
    float lens=beadBand*smoothstep(.26,.71,coin.x)*(1.-smoothstep(.13,.75,px));
    float bead=smoothstep(-.091,.33,dome)*lens;
    float meniscus=clamp(dome,0.,1.)*lens;
    wet=max(wet,bead);
    float fringe=wet*(1.0-wet);
    diffuseColor.rgb*=vec3(1.)-wet*vec3(.179,.137,.115);
    diffuseColor.rgb+=vec3(.008,.004,.002)*heldFold.w;
    roughnessFactor=mix(roughnessFactor,.222+.052*pores+.039*bloom,wet);
    float h=micro*(1.-.57*wet)+(.35+.172*tension-.09*pressure)*pleat+trace
      +.072*wet+.083*fringe+.122*meniscus;
    vec3 relief=sign(det)*(dFdx(h)*U+dFdy(h)*V);
    normal=normalize(normal+relief*.0335/max(1.e-7,abs(det)));`:`
    float grain=(1.0-smoothstep(.065,.42,px))*fine(latex*3.03);
    float pores=(1.0-smoothstep(.19,1.12,px))*fine(latex*1.04);
    float bloom=fine(latex*.291)*.47+fine(latex*.074)*.51;
    float lift=gripBand.z/(1.0+2.6*abs(gripBand.z));
    float tension=gripBand.w;
    float waviness=.87*bloom+.23*pores;
    float arc=gripBand.x/max(.002,gripBand.y)+waviness;
    vec3 joints=vec3(arc,arc-3.23+.56*bloom,arc+3.81-.42*bloom);
    float joint=dot(gripLip(joints),vec3(.142,.089,.062))*gripBand.y;
    // The compressed web fans towards the knuckle. The back of the
    // hand carries weaker ridges along the pull, away from the web.
    float x=latex.x, y=latex.y+24.0, z=latex.z;
    float hinge=x+4.1-.34*y+.012*y*y+.25*(z-28.0)+waviness;
    vec3 fan=vec3(hinge,hinge-4.0-.15*y,hinge+3.6+.09*y+.004*y*y);
    float web=dot(gripLip(fan),vec3(.125,.075,.055))
      *smoothstep(8.0,22.0,z)*exp(-.0031*y*y);
    float ridgeY=latex.y+46.0;
    vec3 pull=vec3(x-19.0+.20*ridgeY,x-29.7-.09*ridgeY,x-38.0-.31*ridgeY);
    float dorsal=dot(gripLip((pull+.0021*ridgeY*ridgeY+waviness)*.63),vec3(.072,.062,.048))
      *smoothstep(26.0,43.0,z)*exp(-.0016*ridgeY*ridgeY);
    float cuff=latex.y+68.0+.156*(x-27.0)+.17*(z-28.0)+1.14*sin(x*.142+z*.06)+waviness;
    vec3 wrist=vec3(cuff,cuff-4.36+.068*(x-23.0),cuff+5.1-.091*(x-23.0));
    float gather=dot(gripLip(wrist*.84),vec3(.131,.096,.075));
    float layer=(joint+web+dorsal+gather)*(1.0-smoothstep(.31,1.35,px));
    float crease=min(0.0,layer)+.27*min(0.0,lift);
    diffuseColor.rgb*=vec3(1.)+vec3(.124,.068,.014)*tension+
      .064*bloom+.044*grain+.044*pores+.4*crease;
    roughnessFactor=clamp(roughnessFactor+.117*grain+.082*pores+.068*bloom
      -.044*tension-.16*layer,.323,.715);
    vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
    vec3 U=cross(dy,normal),V=cross(normal,dx);
    float det=dot(dx,U);
    float h=.024*grain+.039*pores+.07*bloom+.31*lift+layer;
    vec3 relief=sign(det)*(dFdx(h)*U+dFdy(h)*V);
    normal=normalize(normal+relief*.0335/max(1.e-7,abs(det)));`}
  `);
  if(left)s.fragmentShader=s.fragmentShader.replace("#include <clearcoat_normal_fragment_maps>",`
   #include <clearcoat_normal_fragment_maps>
   #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(mix(clearcoatNormal,normal,.87*wet));
   #endif
  `).replace("#include <lights_physical_fragment>",`
   #include <lights_physical_fragment>
   #ifdef USE_CLEARCOAT
    material.clearcoat=mix(material.clearcoat,.85,wet);
    material.clearcoatRoughness=mix(material.clearcoatRoughness,.141+.093*fringe+.051*bloom-.041*bead,wet);
   #endif
  `);
 };
 return m;
}

// A soft gathered coat, with a slightly flared knit cuff over the wrist.
function sleeve(side:HandSide){
 const group=new T.Group();
 const left=side==="left",start=left?new V(-9,-81,-27):new V(37,-101,14);
 const dir=left?new V(-.25,-1,-.21):new V(.18,-1,-.29);
 const axis=dir.normalize(),a=new V().crossVectors(axis,up).normalize(),b=new V().crossVectors(a,axis);
 function rings(steps:number[][],cloth:boolean){
  const xyz:number[]=[],shades:number[]=[],tri:number[]=[];
  const n=72;
  for(let j=0;j<steps.length;j++){
   const [d,r,ao]=steps[j];
   for(let i=0;i<n;i++){
    const u=i*Math.PI*2/n;
    const t=Math.sin(7*u+.1*d)*.9+Math.sin(12*u-.04*d)*.68+Math.sin(29*u+.14*d)*.44;
    const ll=cloth?t*2.1:t*.45;
    const p=start.clone().addScaledVector(axis,d+Math.cos(4*u)*.75)
      .addScaledVector(a,(r+ll)*Math.cos(u)).addScaledVector(b,(r+ll)*Math.sin(u)*.84);
    xyz.push(...p.toArray());
    const lum=ao*(1+.08*t);
    shades.push(lum,lum,lum);
    if(j>0){
     const i0=(j-1)*n+i,i1=(j-1)*n+(i+1)%n;
     tri.push(i0,i0+n,i1,i1,i0+n,i1+n);
    }
   }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(shades,3));
  geo.setIndex(tri);geo.computeVertexNormals();
  const shirt=new T.MeshStandardMaterial({color:cloth?0x285561:0x254977,vertexColors:true,
    metalness:0,roughness:cloth?.93:.59,side:T.DoubleSide});
  const obj=new T.Mesh(geo,shirt);obj.castShadow=obj.receiveShadow=true;group.add(obj);
 }
 rings([[-3,28,.55],[0,31,.8],[1,33,1],[2,34,1],[4,34,.95],[5,33,.6],[7,32,.75],[13,32,.86],[18,34,.77],[24,35,.47]],false);
 rings([[11,26,.48],[16,34,.58],[20,38,.93],[24,37,.8],[28,41,1],[34,42,1],
   [43,38,.74],[49,41,.9],[66,48,1],[83,47,.89],[97,42,.76],[107,48,.86],[165,54,1],[278,60,1]],true);
 return group;
}

function hand(side:HandSide,compact:boolean,geometry=gloveGeometry(side,compact)){
 const node=new T.Group();node.name="glove."+side;
 const mesh=new T.Mesh(geometry,nitrile(side));
 mesh.castShadow=mesh.receiveShadow=true;
 node.add(mesh,sleeve(side));node.scale.setScalar(scale);
 return {node,mesh};
}

// Reusable height map of the upward-facing glove. The rigid object
// moves in model coordinates, the palm follows its underside in 3D.
class Palm{
 support:SupportMap;
 private bend?:CradleBend;
 private form:Grip="cup";
 get fanned(){return this.form==="open"}
 settle(stand:number,nativeSize:boolean){
  const h=nativeSize?this.support.seat(stand,this.form):stand;
  this.bend?.restore();
  this.support.resolve(h,this.form);
  this.bend?.apply(this.support,h);
  return h;
 }
 constructor(readonly mesh:T.Mesh<T.BufferGeometry>,private compact:boolean){
  this.support=this.prepare();
 }
 private prepare(){
  // Capture unaltered contact normals and vertex coordinates first.
  // The lighting normals are shared by raster and WebGL, never the solver.
  const g=this.mesh.geometry;
  const support=new SupportMap(g);
  g.setAttribute("normal",g.getAttribute("gloveForm"));
  g.deleteAttribute("gloveForm");
  this.bend=g.userData.axes?new CradleBend(g,g.userData.axes):
   g.userData.cupAxes?new CradleBend(g,g.userData.cupAxes,true):undefined;
  return support;
 }
 open(pose:Grip){
  if(this.form===pose)return;
  this.form=pose;
  const prior=this.mesh.geometry;
  this.mesh.geometry=gloveGeometry("left",this.compact,pose);
  prior.dispose();
  this.support=this.prepare();
 }
}

// The displayed specimen stays attached to its original Fragment. Native
// points, cuts, tags and file recipes do not include the grip transform.
export class HeldView{
 readonly root=new T.Group();
 private left:ReturnType<typeof hand>;
 private right?:ReturnType<typeof hand>;
 private pinch?:ReturnType<typeof pinchGrip>;
 private rings?:ReturnType<typeof hand> & {move:(jaw:number)=>void};
 private palm:Palm;
 private supportHand?:ReturnType<typeof hand>&{pad:Palm};
 private subject?:Fragment;
 private visible?:string;
 private centre=new V();
 private size=1;
 private reach=0;
 private framing=1;
 private fixed=true;
 setProportion(fixed:boolean){
  if(this.fixed!==fixed){this.fixed=fixed;this.subject=undefined}
 }
 private stand=0;
 private idle?:T.Vector3;
 constructor(private compact:boolean){
  this.root.name="first-person";
  this.left=hand("left",compact);
  this.palm=new Palm(this.left.mesh,compact);
  this.left.node.quaternion.copy(wrist);
  this.root.add(this.left.node);
 }
 camera(aspect:number){
  const {distance,minimum,near,offset}=holdLens(aspect,this.framing,this.reach);
  const aim=at.clone().addScaledVector(new V(.12,.08,-.065),offset);
  const dir=new V(.105,-.572,.818).normalize();
  return {at:aim,position:aim.clone().addScaledVector(dir,distance),minimum,near};
 }
 private setup(b:Fragment,id?:string){
  if(this.subject===b&&this.visible===id)return;
  this.subject=b;this.visible=id;
  const box=new T.Box3();
  for(const s of b.surfaces)if(!id||id===s.id){
   if(!s.geometry.boundingBox)s.geometry.computeBoundingBox();
   box.union(s.geometry.boundingBox!);
  }
  const dimensions=box.getSize(new V()).toArray().sort((a,b)=>b-a);
  box.getCenter(this.centre);
  const flat=dimensions[2]<.46*dimensions[0];
  const animal=!!b.deck.assembly&&b.parts.length>1&&!id;
  const globe=!!b.deck.eye&&!b.edited;
  const profile=heldProfile(!!b.deck.eye,!!b.deck.assembly,globe||animal,flat,b.scale,dimensions[0],this.fixed);
  if(globe)this.centre.setScalar(0);
  this.size=profile.factor;
  this.framing=profile.framing;
  let r2=0;
  for(const s of b.surfaces)if(!id||id===s.id){
   const p=s.geometry.attributes.position;
   for(let i=0;i<p.count;i++){
    const x=p.getX(i)-this.centre.x,y=p.getY(i)-this.centre.y,z=p.getZ(i)-this.centre.z;
    r2=Math.max(r2,x*x+y*y+z*z);
   }
  }
  this.reach=Math.sqrt(r2)*scale*this.size;
  this.palm.open(profile.grip);
  const exposed=b.surfaces.filter(s=>!id||id===s.id);
  const dry=exposed.every(s=>s.material?.userData?.tissue==="bone");
  this.palm.support.moisture=dry||b.deck.id==="bird"&&!b.edited&&!id?0:1;
 }
 place(row:Location,solo?:string,attitude=row.attitude,offer?:readonly [number,number,number]){
  const {body}=row;
  const former=this.framing;
  this.setup(body,solo);
  this.root.visible=true;
  const centre=this.centre;
  const factor=this.size*scale;
  const passing=offer&&holdPair(offer[0]*factor,offer[1]*factor,offer[2]*factor).paired;
  const support=supportAttitude(attitude,body.deck.restRotation,passing?offering:wrist);
  this.left.node.quaternion.copy(support);
  const m=new T.Matrix4().makeRotationFromQuaternion(support.clone().invert().multiply(attitude)).elements;
  let lift=-Infinity,floor=Infinity;
  this.palm.support.begin();
  const scaleMM=this.size;
  // Evaluate the lower envelope after rotation. No screen-space guess
  // is involved. Sparse, disconnected structures can bridge the palm.
  for(const s of body.surfaces){
   if(solo&&s.id!==solo)continue;
   const p=s.geometry.attributes.position;
   for(let i=0;i<p.count;i++){
    const x=(p.getX(i)-centre.x)*scaleMM,y=(p.getY(i)-centre.y)*scaleMM,z=(p.getZ(i)-centre.z)*scaleMM;
    const a=m[0]*x+m[4]*y+m[8]*z,b=m[1]*x+m[5]*y+m[9]*z,d=m[2]*x+m[6]*y+m[10]*z;
    lift=Math.max(lift,this.palm.support.offer(a,b,d));
    floor=Math.min(floor,d);
   }
  }
  this.stand=Math.max(-floor-8,Math.min(-floor+9,lift))-1;
  if(!this.fixed&&body.deck.eye&&!body.edited)this.stand=32.5;
  this.stand=this.palm.settle(this.stand,this.fixed);
  this.left.node.position.copy(at).addScaledVector(up.clone().applyQuaternion(support),-scale*this.stand);
  this.left.node.updateMatrixWorld(true);
  const display=scaleMM*scale;
  body.group.scale.setScalar(display);
  body.group.quaternion.copy(attitude);
  body.group.position.copy(body.center).sub(centre).multiplyScalar(display).applyQuaternion(attitude).add(at);
  body.group.updateMatrixWorld(true);
  this.idle=at.clone().addScaledVector(new V(1.38,-.54,.82),this.framing);
  return Math.abs(this.framing-former)>Math.min(this.framing,former)*.03;
 }
 receive(contact:MovingContact){
  // Contact follows the posed pieces while palm height stays fixed.
  contact.attach(this.palm.support,this.left.node,this.stand,()=>this.palm.settle(this.stand,false));
 }
 get fanned(){return this.palm.fanned}
 carry(load:RightLoad){
  this.releaseTool();
  if(!this.supportHand){
   const model=hand("left",this.compact);
   model.node.name="glove.receiving";
   this.supportHand={...model,pad:new Palm(model.mesh,this.compact)};
   this.root.add(model.node);
  }
  const {node,pad,mesh}=this.supportHand;
  pad.support.moisture=this.palm.support.moisture;
  node.visible=true;
  const across=palmAcross(load.camera);
  const limit=edgeAlong(this.left.mesh,across,at)+1;
  const opposite=across.clone().negate();
  // A flat specimen spreads the supporting digits much farther than a
  // cupped grip. Re-seat the right hand after any lateral correction.
  let correction=0;
  for(let trial=0;trial<2;trial++){
   const height=receiveHalf(node,pad.support,load,at,correction);
   pad.settle(height,false);
   const gap=limit+edgeAlong(mesh,opposite,at);
   if(gap<=0)break;
   if(!trial){correction=gap+.55;continue}
   node.position.addScaledVector(across,gap*scale);
   node.updateMatrixWorld(true);
  }
 }
 get center(){return at}
 get radius(){return this.reach}
 covers(ray:T.Raycaster,depth:number){
  const receiving=this.supportHand;
  if(receiving?.node.visible){
   const hit=firstHit(ray,receiving.mesh,false);
   if(hit&&hit.distance<depth-.0001)return true;
  }
  const pt=ray.ray.at(depth,new V()).sub(this.left.node.position)
   .applyQuaternion(this.left.node.quaternion.clone().invert()).multiplyScalar(1/scale);
  if(pt.z>65||Math.abs(pt.x)>67||pt.y>110)return false;
  const hit=firstHit(ray,this.left.mesh,false);
  return !!hit&&hit.distance<depth-.0001;
 }
 // The hand may leave the silhouette without dropping the tool back
 // into its stand. Empty space is for hovering only, never for picking.
 hover(ray:T.Ray,dir:T.Vector3,last?:T.Vector3){
  const z=last?T.MathUtils.clamp(dir.dot(last.clone().sub(at)),0,this.reach):.65*this.reach;
  const point=ray.intersectPlane(new T.Plane(dir,-dir.dot(at)-z),new V());
  if(!point)return;
  return point.sub(at).clampLength(0,this.reach+1.4).add(at);
 }
 hide(){
  this.root.visible=false;
  this.releaseTool();
  this.subject=undefined;
 }
 private orientation=0;
 private grip?:{wrist:T.Group;instrument:T.Group};
 // When the observer leans over the right wrist, let the elbow move
 // around the point of contact. Move the whole grip rigidly together.
 clearSight(side:number,lift:number){
  const yaw=T.MathUtils.degToRad(Math.max(0,side)+Math.max(0,-lift*.52)*T.MathUtils.smoothstep(side,-16,16));
  const d=yaw-this.orientation;
  this.orientation=yaw;
  if(!this.grip||Math.abs(d)<1e-8)return;
  const change=new Q().setFromAxisAngle(up,d);
  const {wrist,instrument}=this.grip;
  wrist.position.sub(instrument.position).applyQuaternion(change).add(instrument.position);
  wrist.quaternion.premultiply(change);instrument.quaternion.premultiply(change);
 }
 releaseTool(){
  this.grip=undefined;
  if(this.supportHand)this.supportHand.node.visible=false;
  if(this.right)this.right.node.visible=false;
  if(this.rings)this.rings.node.visible=false;
 }
 private pose(tool:PhysicalTool,jaw:number){
  this.releaseTool();
  if(tool==="scissors"){
   if(!this.rings){
    const {mesh,move}=ringGrip(this.compact);
    this.rings={...hand("right",this.compact,mesh),move};
    this.root.add(this.rings.node);
   }
   this.rings.move(jaw);
   return this.rings.node;
  }
  if(!this.right){
   this.right=hand("right",this.compact);
   this.root.add(this.right.node);
  }
  return this.right.node;
 }
 present(tool:PhysicalTool,obj:T.Group,point?:T.Vector3,press=false,jaw=.7,stroke?:T.Vector3){
  const right=this.pose(tool,jaw);
  if(tool==="forceps"){
   this.pinch??=pinchGrip(this.right!.mesh.geometry);
   this.pinch(obj.getObjectByName("forceps.right")?.rotation.z??0);
  }else if(tool==="scalpel")this.pinch?.();
  right.visible=true;
  if(tool==="scissors")for(const arm of obj.children)if(arm instanceof T.Group)
   arm.rotation.z=(arm.name.endsWith("upper")?1:-1)*.115*jaw;
  const forward=new V(-.799,.565,press?-.59:-.44).normalize();
  // Steer the glove and handle about their common tip. The double-angle
  // term is continuous even if the stroke reverses or crosses the wrist.
  let turn=0;
  if(press&&stroke&&tool!=="forceps"){
   const dx=stroke.x,dy=stroke.y,l2=dx*dx+dy*dy;
   if(l2>.0009&&Number.isFinite(l2)){
    const along=forward.x*dx+forward.y*dy,across=forward.x*dy-forward.y*dx;
    turn=.67*along*across*T.MathUtils.smoothstep(Math.sqrt(l2),.03,.46)/(l2*(1-forward.z**2));
    forward.applyAxisAngle(up,turn);
   }
  }
  forward.applyAxisAngle(up,this.orientation);
  const x=new V().crossVectors(forward,up).normalize().applyAxisAngle(forward,turn*.39);
  const z=new V().crossVectors(x,forward).normalize();
  const pose=new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,forward,z));
  const size=tool==="scissors"?.58:tool==="forceps"?.86:.82;
  const offset=tool==="scissors"?6.18:tool==="forceps"?2.94:3.3;
  obj.position.copy(point??this.idle??at);
  obj.quaternion.copy(pose);obj.scale.setScalar(size);
  right.scale.setScalar(scale*size);
  right.position.copy(obj.position).addScaledVector(forward,-offset*size);
  right.quaternion.copy(pose);
  this.grip={wrist:right,instrument:obj};
 }
}
