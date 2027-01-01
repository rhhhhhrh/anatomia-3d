import * as T from "three";

type Patch={id?:string;geometry:T.BufferGeometry;material:T.Material};
const {smoothstep:smooth}=T.MathUtils;
const painted=new WeakSet<T.BufferGeometry>();

// Gather only previously coloured samples in the shared native frame.
// There is no projected shadow between parts: the stored signal is
// pigmentation, which stays with a separated fragment when it moves.
function pigment(source:T.BufferGeometry,radius:number,islands?:Uint16Array){
 const {position:p,color:c,normal:n}=source.attributes;
 const box=new T.Box3(),point=new T.Vector3();
 for(let i=0;i<p.count;i++)box.expandByPoint(point.fromBufferAttribute(p,i));
 const {min:lo,max:hi}=box;
 const inv=1/radius;
 const width=Math.floor((hi.x-lo.x)*inv)+5,height=Math.floor((hi.y-lo.y)*inv)+5;
 const depth=Math.floor((hi.z-lo.z)*inv)+5,plane=width*height;
 if(!Number.isFinite(plane*depth)||plane*depth>2e6)return;
 const bins=new Int32Array(plane*depth).fill(-1),next=new Int32Array(p.count);
 for(let i=0;i<p.count;i++){
  const x=2+Math.floor((p.getX(i)-lo.x)*inv),y=2+Math.floor((p.getY(i)-lo.y)*inv);
  const z=2+Math.floor((p.getZ(i)-lo.z)*inv),k=x+width*y+plane*z;
  next[i]=bins[k];bins[k]=i;
 }
 return (x:number,y:number,z:number,out:T.Color,at:number,tilt?:Float32Array)=>{
  const a=2+Math.floor((x-lo.x)*inv),b=2+Math.floor((y-lo.y)*inv),d=2+Math.floor((z-lo.z)*inv);
  if(a<1||b<1||d<1||a>=width-1||b>=height-1||d>=depth-1)return 0;
  let r=0,g=0,blue=0,sum=0,close=0,nx=0,ny=0,nz=0;
  for(let k=d-1;k<=d+1;k++)for(let j=b-1;j<=b+1;j++)for(let l=a-1;l<=a+1;l++){
   for(let i=bins[l+width*j+plane*k];i>=0;i=next[i]){
    if(islands&&islands[at]===islands[i])continue;
    const u=x-p.getX(i),v=y-p.getY(i),w=z-p.getZ(i);
    const q=1-(u*u+v*v+w*w)*inv*inv;
    if(q<=0)continue;
    const weight=q*q*q;
    r+=weight*c.getX(i);g+=weight*c.getY(i);blue+=weight*c.getZ(i);
    if(tilt){nx+=weight*n.getX(i);ny+=weight*n.getY(i);nz+=weight*n.getZ(i)}
    sum+=weight;close=Math.max(close,q);
   }
  }
  if(sum<=.0001)return 0;
  out.setRGB(r/sum,g/sum,blue/sum);
  const near=smooth(close,.035,.92)*smooth(sum,.001,.095);
  if(tilt){
   const scale=near/sum;
   tilt[3*at]=nx*scale;tilt[3*at+1]=ny*scale;tilt[3*at+2]=nz*scale;
  }
  return near;
 };
}

// Each original panel carries two 17 x 13 faces with matching points.
// Reject an unfamiliar layout: never infer a membrane from the cut face.
function spacing(g:T.BufferGeometry){
 const {position:p,atlasWild:f}=g.attributes;
 const side=17*13;
 if(p.count%(2*side))return;
 const thickness=new Float32Array(p.count);
 let min=Infinity,max=0;
 for(let start=0;start<p.count;start+=2*side)for(let k=0;k<side;k++){
  const i=start+k,j=i+side;
  if(f.getX(i)!==f.getX(j)||f.getY(i)!==f.getY(j)||f.getZ(i)<.99||f.getZ(j)>-.99)return;
  const dx=p.getX(j)-p.getX(i),dy=p.getY(j)-p.getY(i),dz=p.getZ(j)-p.getZ(i);
  const depth=Math.sqrt(dx*dx+dy*dy+dz*dz);
  min=Math.min(min,depth);max=Math.max(max,depth);
  thickness[i]=thickness[j]=depth;
 }
 if(!(min>0&&max>min))return;
 for(let i=0;i<thickness.length;i++)thickness[i]=1-smooth(thickness[i],min,max);
 return thickness;
}

// Loft components are contiguous in this asset. The longitudinal arc
// returns to zero at each new pole. A digit may borrow a lighting normal
// from a close neighbouring pad, never from the far side of its own tube.
function poles(g:T.BufferGeometry){
 const f=g.attributes.atlasWild,group=new Uint16Array(f.count);
 let label=0;
 for(let i=0;i<f.count;i++){
  if(!i||f.getX(i)<f.getX(i-1))label++;
  group[i]=label;
 }
 return group;
}
function coat(g:T.BufferGeometry,mat:T.Material,contact:Float32Array){
 g.setAttribute("frogJoin",new T.BufferAttribute(contact,3));
 if(!(mat instanceof T.MeshPhysicalMaterial))return;
 const key=mat.customProgramCacheKey(),previous=mat.onBeforeCompile;
 mat.customProgramCacheKey=()=>key+":frog-join-1";
 mat.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  const varying="varying vec3 vFrogJoin;\n";
  shader.vertexShader="attribute vec3 frogJoin;\n"+varying+
   shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvFrogJoin=frogJoin;");
  shader.fragmentShader=varying+shader.fragmentShader.replace("#include <clearcoat_normal_fragment_begin>",`
   {
    vec3 sideNormal=normalMatrix*vFrogJoin/max(.00001,length(normalMatrix[0]));
    float reach=clamp(length(sideNormal),0.,1.);
    float same=dot(normal,sideNormal)/max(.00001,reach);
    vec3 direction=sideNormal-normal*dot(normal,sideNormal);
    vec3 deltaN=direction*smoothstep(-.36,.31,same);
    normal=normalize(normal+.52*deltaN);
    #ifdef USE_CLEARCOAT
      nonPerturbedNormal=normalize(nonPerturbedNormal+.45*deltaN);
    #endif
    roughnessFactor=mix(roughnessFactor,.318,.26*reach);
   }
   #include <clearcoat_normal_fragment_begin>`);
 };
}

export function frogFilm(surfaces:readonly Patch[]){
 const find=(id:string)=>{
  const item=surfaces.find(s=>s.id===id);
  if(!item||item.material.userData.animalCoat===undefined)return;
  const g=item.geometry,{position:p,color:c,atlasWild:f}=g.attributes;
  if(p?.count&&c?.count===p.count&&f?.count===p.count&&c.itemSize>=3)return g;
 };
 const web=find("frog-web"),feet=find("frog-feet");
 if(!web||!feet||painted.has(web))return;
 const film=spacing(web);if(!film)return;
 const changes=new Map<T.BufferGeometry,T.BufferAttribute|T.InterleavedBufferAttribute>();
 const tint=new T.Color(),light=new T.Color();
 const blend=(target:T.BufferGeometry,source:T.BufferGeometry,radius:number,amount:number)=>{
  const same=target===source&&!!source.attributes.normal;
  const sample=pigment(source,radius,same?poles(source):undefined);if(!sample)return;
  const tilt=same?new Float32Array(source.attributes.position.count*3):undefined;
  const {position:p,color:c}=target.attributes;
  const result=changes.get(target)??c.clone();
  changes.set(target,result);
  for(let i=0;i<p.count;i++){
   const near=sample(p.getX(i),p.getY(i),p.getZ(i),tint,i,tilt);
   if(target!==web&&!near)continue;
   light.setRGB(result.getX(i),result.getY(i),result.getZ(i));
   if(target===web){
    // Keep an opaque, double-sided surface. Light passes more freely
    // through the thinner unbacked folds, with a subdued warm tint.
    const clear=film[i]*(1-.76*near);
    light.r*=.904+.31*clear;light.g*=.926+.155*clear;light.b*=.96+.242*clear;
   }
   if(near){
    // Bound the colour transfer so contact does not erase native AO.
    const lum=.2126*light.r+.7152*light.g+.0722*light.b;
    const other=.2126*tint.r+.7152*tint.g+.0722*tint.b;
    const safe=T.MathUtils.clamp(other,.67*lum,1.32*lum);
    tint.multiplyScalar(safe/Math.max(.001,other));
    light.lerp(tint,amount*near);
    if(tilt){light.g*=1-.061*near;light.b*=1-.054*near}
   }
   result.setXYZ(i,Math.min(1,light.r),Math.min(1,light.g),Math.min(1,light.b));
  }
  if(tilt)coat(target,surfaces.find(s=>s.geometry===target)!.material,tilt);
 };
 blend(web,feet,2.75,.61);
 blend(feet,web,2.18,.26);
 const ankle=find("frog-hindlimbs"),hand=find("frog-hands"),wrist=find("frog-forelimbs");
 if(ankle)blend(feet,ankle,3.8,.42);
 if(hand&&wrist)blend(hand,wrist,3.2,.44);
 blend(feet,feet,1.54,.465);
 if(hand)blend(hand,hand,1.44,.465);
 // Commit together, after every query has read the same input.
 for(const [g,c] of changes){
  const dest=g.attributes.color;
  if(dest instanceof T.BufferAttribute&&c instanceof T.BufferAttribute){dest.copyArray(c.array);dest.needsUpdate=true}
  else g.setAttribute("color",c);
  painted.add(g);
 }
}

// Native coordinates are longitudinal u (root to free rim), transverse
// v (digit to digit), and signed sheet face. Both sides of a shared toe
// therefore reach the same value. The open spaces remain untouched.
export const frogWebFilm=/* glsl */`
 {
  float thin=smoothstep(.0,1.,vAnimal.x);
  float arc=4.*vAnimal.y*(1.-vAnimal.y);
  float slack=smoothstep(.08,.94,arc);
  float face=smoothstep(.23,.94,abs(vAnimal.z));
  float span=slack*face*(.27+.73*thin);
  // Local stretch and surface slope follow the curved sheet. Both
  // filtered fields are already in memory for the other bench materials.
  vec3 reach=labCoord*vec3(.038,.039,.068);
  vec3 chord=reach+vec3(.12*vAnimal.x,.21*arc,.045*thin);
  vec4 veil=texture(benchData,chord+.033*(body.brg-.5));
  vec4 grainSlope=texture(benchSlope,chord+.033*(body.brg-.5));
  float turnover=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
  vec3 filmTilt=normalMatrix*(grainSlope.rgb-.5)/max(.0001,length(normalMatrix[0]));
  filmTilt-=normal*dot(filmTilt,normal);
  normal=normalize(normal-.52*tangentGrain+filmTilt*(.34+.49*span));
  #ifdef USE_CLEARCOAT
   nonPerturbedNormal=normalize(nonPerturbedNormal+filmTilt*(.24+.39*span));
  #endif
  // Narrow changes in tension run out along the native web. Let them
  // vanish before the toe junction and on the wrapped return surface.
  float pull=vAnimal.y+.064*(veil.b-.5)+.036*(body.r-.5)*thin;
  float phase=pull*19.7+2.3*veil.r+.91*thin;
  float crease=span*(1.-smoothstep(.8,2.97,fwidth(phase)))*sin(phase);
  float film=smoothstep(.36,.64,veil.r+.29*(veil.b-.5))*span;
  float fold=(veil.b-.5)*.28+(veil.r-.5)*.19+.076*crease;
  float warmth=span*(.47+.53*turnover);
  diffuseColor.rgb*=vec3(.987,.977,.982)+fold+warmth*vec3(.188,.091,.075)
    +vec3(.014,.049,.074)*film;
  roughnessFactor=clamp(.339-.064*span+.107*(veil.r-.5)+.094*grainSlope.a-.051*film+.029*crease,.208,.471);
 }
`;
