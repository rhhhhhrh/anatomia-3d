import * as T from "three";
import {brushing,dressSurface} from "./benchSurface";

type Tool = "scalpel" | "forceps" | "scissors";
type Bench = {room:(key:T.Vector3)=>T.Group;root:T.Group; tools:Record<Tool,T.Group>; dishes:[T.Group,T.Group];pad:T.MeshStandardMaterial};
type Material = T.MeshStandardMaterial;
type Point = [x:number,y:number,z:number,tone?:number];
type Loop = Point[];
type Profile = [radius:number,z:number,tone?:number][];
// Station along a tool from its working end. Half-width and thickness are
// separate so an edge can taper in both axes without pinching its normals.
type Station = [d:number,x:number,z:number,w:number,h:number,tone?:number];

const tau = 2*Math.PI;
const turn = (angle:number) => [Math.cos(angle), Math.sin(angle)] as const;
const clamp8 = (v:number) => Math.max(0,Math.min(255,Math.round(v)));

// One indexed draw call per finish and moving part. All the light/dark
// edges below have physical profiles. No screen-aligned highlights.
class Cast {
  private batches = new Map<Material,{xyz:number[];rgb:number[];idx:number[]}>();
  constructor(private group:T.Group,private pivotY=0){}
  private batch(m:Material){
    let b=this.batches.get(m);
    if(!b){b={xyz:[],rgb:[],idx:[]};this.batches.set(m,b)}
    return b;
  }
  rings(m:Material,rows:Loop[],flip=false,caps=0,close=false,open=false){
    if(!rows.length)return;
    const {xyz,rgb,idx}=this.batch(m),n=rows[0].length;
    const start=xyz.length/3;
    const vertex=([x,y,z,a=1]:Point)=>{
      xyz.push(x,y-this.pivotY,z);rgb.push(a,a,a);
    };
    if(rows.length>1)for(const ring of rows)for(const point of ring)vertex(point);
    const count=close?rows.length:rows.length-1;
    for(let k=0;k<count;k++){
      const p=start+k*n,q=start+((k+1)%rows.length)*n;
      for(let j=0;j<(open?n-1:n);j++){
        const r=(j+1)%n,a=p+j,b=p+r,c=q+r,d=q+j;
        if(flip)idx.push(a,d,b,b,d,c);else idx.push(a,b,d,b,c,d);
      }
    }
    const lid=(ring:Loop,reverse:boolean)=>{
      const at=xyz.length/3;
      let x=0,y=0,z=0,t=0;
      for(const [i,j,k,h=1] of ring){x+=i;y+=j;z+=k;t+=h}
      vertex([x/n,y/n,z/n,t/n]);
      for(const point of ring)vertex(point);
      for(let k=0;k<n;k++){
        const a=at+1+k,b=at+1+(k+1)%n;
        if(reverse)idx.push(at,b,a);else idx.push(at,a,b);
      }
    };
    if(caps&1)lid(rows[0],!flip);
    if(caps&2)lid(rows[rows.length-1],flip);
  }
  lathe(m:Material,x:number,y:number,profile:Profile,n=48,caps=0,closed=false){
    const rings=profile.map(([r,z,t])=>{
      const ring:Loop=[];
      for(let i=0;i<n;i++){
        const [c,s]=turn(tau*i/n);ring.push([x+r*c,y+r*s,z,t]);
      }
      return ring;
    });
    this.rings(m,rings,true,caps,closed);
  }
  finish(){
    for(const [material,{xyz,rgb,idx}] of this.batches){
      const geometry=new T.BufferGeometry();
      const uv=new Float32Array(xyz.length/3*2);
      for(let i=0,j=0;i<xyz.length;i+=3,j+=2){
        // A weak oblique component keeps the brushing on the rounded sides.
        uv[j]=xyz[i]+.31*xyz[i+2];uv[j+1]=xyz[i+1]+this.pivotY+.19*xyz[i+2];
      }
      geometry.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
      geometry.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
      geometry.setAttribute("uv",new T.BufferAttribute(uv,2));
      geometry.setIndex(idx);
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      const mesh=new T.Mesh(geometry,material);
      mesh.name=this.group.name+"."+material.name;
      mesh.castShadow=!material.transparent;
      mesh.receiveShadow=true;
      mesh.renderOrder=material.userData.glassOrder??0;
      this.group.add(mesh);
    }
    this.batches.clear();
  }
}

function group(parent:T.Group,name:string,x=0,y=0,z=0){
  const out=new T.Group();out.name=name;out.position.set(x,y,z);parent.add(out);return out;
}

// The rectangular sections visit each quarter in the same order, so
// adjacent rolled rims meet at the straight and circular tangent points.
function roundRect(w:number,h:number,r:number,n:number,point:(x:number,y:number)=>Point):Loop{
  const out:Loop=[];
  for(let i=0;i<4;i++){
    const cx=(i===0||i===3?1:-1)*(w-r),cy=(i<2?1:-1)*(h-r);
    for(let k=0;k<=n;k++){
      const [a,b]=turn((i+k/n)*Math.PI*.5);
      out.push(point(cx+r*a,cy+r*b));
    }
  }
  return out;
}

function plate(cast:Cast,m:Material,x:number,y:number,w:number,h:number,r:number,z:number,t:number,bevel:number,angle=0,n=4){
  const [c,s]=turn(angle);
  const shape=(d:number,z0:number,value=1)=>roundRect(w-d,h-d,r-d,n,
    (u,v)=>[x+c*u-s*v,y+s*u+c*v,z0,value]);
  cast.rings(m,[shape(bevel,z+t),shape(0,z+t-bevel,.91),shape(0,z+bevel,.78),shape(bevel,z,.63)],true,3);
}

function grip(cast:Cast,m:Material,stations:Station[],round=.49,n=2){
  cast.rings(m,stations.map(([d,x,z,w,h,t=1])=>
    roundRect(w,h,Math.min(w,h)*round,n,(u,v)=>{
      // The shoulder of a stamped groove stays burnished. Deep channels
      // have more trapped shade near their roots than the outer flanks.
      const rolled=(u*u/(w*w)+v*v/(h*h)-1);
      const satin=.967+.086*rolled-.19*(1-t)*(1-rolled);
      return [x+u,-d,z+v,t*satin];
    })),false,3);
}

// A blade is a solid asymmetric wedge. Separate coincident vertices
// at each grind boundary give it a hard bevel and a polished actual edge.
function blade(cast:Cast,m:Material,honed:Material,rows:Station[],side:number,lift:number){
  const rings=rows.map(([d,x,z,w,h,t=1])=>{
    const edge=Math.max(.0001,h*.09);
    // The last narrow return is steeper than the first ground facet.
    // Keep the original outermost working edge, tang and blade planes.
    const turn=edge+.232*(h-edge);
    const profile:Loop=[
      [-w,-h*.8,0,t*.79],[-w*.81,-h,0,t*.88],[w*.50,-h,0,t*.91],
      [w*.913,-turn,0,t*1.04],[w,-edge,0,t*1.1],[w,edge,0,t*1.1],
      [w*.907,turn,0,t*1.06],[w*.38,h,0,t*.94],[-w*.80,h,0,t],[-w,h*.72,0,t*.79]
    ];
    return profile.map(([u,v,,tone])=>[x+side*u,-d,z+v*lift,tone] as Point);
  });
  const flip=side*lift<0;
  // Split the open ribbons explicitly; closing a two-point cross section
  // would generate the same triangles twice.
  for(let j=0;j<rings[0].length;j++){
    const mat=(j>=3&&j<=5)||j===8?honed:m;
    cast.rings(mat,rings.map(r=>[r[j],r[(j+1)%r.length]]),flip,0,false,true);
  }
  cast.rings(m,[rings[0]],flip,1);
  cast.rings(m,[rings[rings.length-1]],flip,2);
}

// Tileable, deterministic texture data. Red is microheight, green roughness,
// blue reflectance variation. One UV domain from the physical part is used
// in every camera pose so reflections stay attached to the brushed profile.
// Only three small RGBA buffers, shared by all matching material instances.
function grain(kind:"steel"|"cloth"|"counter"){
  const width=kind==="cloth"||kind==="steel"?512:256,n=width*width;
  const data=new Uint8Array(n*4);
  let seed=kind==="counter"?947:kind==="steel"?1473:1771;
  const noise=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296-.5;
  };
  const lines=Float32Array.from({length:width},noise);
  for(let y=0,j=0;y<width;y++)for(let x=0;x<width;x++,j+=4){
    const grit=noise(),speck=noise();
    let bump:number,rough:number,value:number;
    if(kind==="cloth"){
      const repeat=width/16;
      const a=(x+y)/repeat,b=(x-y)/repeat;
      const s=a-Math.round(a),t=b-Math.round(b);
      const seam=Math.exp(-98*Math.min(s*s,t*t));
      const dip=Math.exp(-31*(s*s+t*t));
      const u=Math.sin(x*tau/8+grit*.26),v=Math.sin(y*tau/8+speck*.25);
      const stitch=u*v*.64+(u+v)*.18;
      const fleck=.54*grit+.36*speck+.10*lines[(x+y)&511];
      bump=151-35*seam-49*dip+19*stitch+82*fleck;
      rough=226+24*fleck-26*seam;
      value=134-16*seam-28*dip+21*stitch+79*fleck;
    }else if(kind==="steel"){
      const stripe=lines[x]*.72+lines[(x+1)&511]*.28;
      const score=lines[(x+Math.round(Math.sin(y*tau/width)*1.7))&511]>.489?.54+.43*Math.sin((y+2*x)*tau/width):0;
      bump=128+75*stripe+28*grit+11*speck-32*score;
      rough=205+70*stripe+25*grit+37*score;
      value=128+34*stripe+10*grit-26*score;
    }else{
      const grain=grit*.6+speck*.4;
      const spots=grit>.46?23:grit<-.47?-27:0;
      bump=132+32*grain+spots;
      rough=216+39*grain+spots;
      value=128+42*grain+spots;
    }
    data[j]=clamp8(bump);data[j+1]=clamp8(rough);data[j+2]=clamp8(value);data[j+3]=255;
  }
  if(kind==="steel")brushing(data,width);
  const tex=new T.DataTexture(data,width,width);
  tex.name="bench."+kind;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  const period=kind==="steel"?2.23:kind==="cloth"?2.08:2.72;
  tex.repeat.set(1/period,1/period);
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}

function finishes(){
  const steel=grain("steel"),stone=grain("counter");
  const solid=(name:string,color:number,metalness:number,roughness:number,map?:T.DataTexture,height=0)=>{
    const params={
      color,metalness,roughness,vertexColors:true,bumpMap:map??null,bumpScale:height,
      roughnessMap:map??null,envMapIntensity:metalness>.6?.88:.76
    };
    const out=map===steel?new T.MeshPhysicalMaterial({...params,anisotropy:.39}):new T.MeshStandardMaterial(params);
    if(map){
      out.customProgramCacheKey=()=>"bench-grain-1";
      out.onBeforeCompile=program=>{
        program.fragmentShader=program.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
           float patina=texture2D(bumpMap,vBumpMapUv).b;
           diffuseColor.rgb*=.50+patina;
        `);
      };
    }
    out.name=name;
    return out;
  };
  const glass=(name:string,color:number,opacity:number,roughness:number,order:number)=>{
    // Closed glass profiles with real inner and outer radii. The transparent
    // centre also works in a depth-sorted software renderer, without a
    // separate scene-colour transmission pass for every piece.
    const out=new T.MeshPhysicalMaterial({
      color,roughness,metalness:0,ior:1.49,specularIntensity:1,
      clearcoat:.28,clearcoatRoughness:.047,envMapIntensity:order===1?.67:1.57,
      vertexColors:true,transparent:true,opacity,depthWrite:false,
      side:T.DoubleSide
    });
    // Keep reflections at glancing angles even on an almost transparent
    // wall. Opacity here is the tint at normal incidence. The two actual
    // interfaces contribute separately without a full-size refraction pass.
    out.customProgramCacheKey=()=>"bench-fresnel-1";
    out.onBeforeCompile=program=>{
      program.fragmentShader=program.fragmentShader.replace("#include <opaque_fragment>",`
        float cosGlass=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
        float reflection=.039+.961*pow(1.-cosGlass,5.);
        vec3 glint=max(outgoingLight-totalDiffuse*.99,vec3(0.));
        float peak=max(glint.r,max(glint.g,glint.b));
        float coverage=opacity*.49/(cosGlass+.22)+reflection*.54+.68*smoothstep(.025,.34,peak);
        diffuseColor.a=clamp(coverage,.04,.97);
        outgoingLight=totalDiffuse*.38+glint/max(.13,diffuseColor.a);
        #include <opaque_fragment>`);
    };
    out.name=name;out.userData.glassOrder=order;return out;
  };
  const tray=solid("tray",0xabb1b3,.92,.313,steel,.00052);
  // Keep the receiver's historical ID and Z=0 support plane.
  const pad=solid("nonwoven",0x9fa8b2,.78,.50,steel,.00043);
  dressSurface(pad,"well");dressSurface(tray,"satin");
  return {
    counter:solid("mineral",0x233237,.035,.69,stone,.0024),
    rubber:solid("foot",0x202c32,.08,.78),
    tray,pad,
    handle:solid("satin",0xb6bec3,.92,.35,steel,.00074),
    blade:solid("blade",0xc5ced6,.96,.25,steel,.00035),
    edge:solid("burnish",0xf2f4f3,.94,.155),
    oxidized:solid("recess",0x475761,.69,.47,steel,.0005),
    base:glass("bottom",0x699299,.095,.089,1),
    side:glass("wall",0x517f87,.17,.072,2),
    foot:glass("edge",0x24545d,.34,.096,3),
    rim:glass("lip",0xb5d5d9,.49,.049,4)
  };
}

type Finish = ReturnType<typeof finishes>;

// A few extra samples along each straight flange let the CPU and GPU share
// the broad reflections of a pressed sheet, without extra meshes or maps.
function drawn(w:number,h:number,r:number,n:number,z:number,c:number,wall=false):Loop{
  const ring=roundRect(w,h,r,n,(x,y)=>[x,y,z]),out:Loop=[];
  for(let i=0;i<ring.length;i++){
    const [a,b]=ring[i],[u,v]=ring[(i+1)%ring.length];
    const steps=(i+1)%(n+1)===0?(Math.abs(u-a)>Math.abs(v-b)?16:8):1;
    for(let k=0;k<steps;k++){
      const x=a+(u-a)*k/steps,y=b+(v-b)*k/steps;
      const p=x+.27*y+z*.61;
      const wash=Math.sin(1.83*p+.42*y)+.56*Math.sin(4.1*p-y)+.33*Math.sin(7.6*x+1.3*y);
      const falloff=1-.29*T.MathUtils.smoothstep(Math.abs(x),3.47,5.48);
      const light=wall?1.04+.28*wash+.15*Math.cos(1.8*y+.3*x):(1-.085*y+.033*wash)*falloff;
      out.push([x,y,z,c*light]);
    }
  }
  return out;
}

function setting(root:T.Group,f:Finish){
  const table=new Cast(group(root,"bench.table"));
  const rect=(w:number,h:number,r:number,z:number,c:number,n=12)=>
    roundRect(w,h,r,n,(x,y)=>[x,y,z,c]);
  // An inset worktop with a hairline reveal, four countersunk fasteners
  // and a soft seat below the tray. The full backing extends to +/-20.
  const top=-.288;
  table.rings(f.counter,[
    rect(6.17,3.78,.69,top,.41),rect(6.52,4.13,.86,top,.63),
    rect(6.84,4.45,.97,top,.91),rect(7.19,4.8,1.07,top,1),
    rect(7.98,5.23,1.16,top,1),rect(8.012,5.262,1.192,top-.017,.72),
    rect(8.023,5.273,1.203,top-.032,.26),rect(8.048,5.298,1.228,top-.032,.26),
    rect(8.064,5.314,1.244,top-.013,.74),rect(8.093,5.343,1.273,top,.98),
    rect(19.91,19.91,.45,top,1),rect(20,20,.54,top-.09,.92),rect(20,20,.54,-.92,.69)
  ],true,3);
  for(const x of [-7.45,7.45])for(const y of [-4.64,4.64]){
    table.lathe(f.oxidized,x,y,[[.07,top+.003],[.09,top+.003,.74],[.107,top,.44]],24,1);
    table.lathe(f.handle,x,y,[[.029,top+.009],[.071,top+.009],[.083,top+.003]],24);
    table.lathe(f.oxidized,x,y,[[.031,top+.0085,.34],[.034,top+.0095,.55]],6,1);
    table.lathe(f.rubber,x*.716,y*.72,[[.186,-.145],[.207,-.172],[.197,-.273,.63],[.168,top,.41]],24,3);
  }
  table.finish();

  const tray=new Cast(group(root,"bench.tray"));
  const boundary=(d:number,z:number,c=1)=>drawn(5.784+d,3.384+d,d,11,z,c,true);
  // One continuous steel sheet. The outer curl rolls down underneath the
  // lip, followed by the reverse of the drawn wall and the flat bottom.
  tray.rings(f.tray,[
    boundary(.27,-.077,.48),boundary(.348,-.077,.55),
    boundary(.413,-.063,.46),boundary(.457,-.035,.32),boundary(.497,.018,.15),
    boundary(.526,.104,.36),boundary(.542,.155,.20),boundary(.565,.229,.071),
    boundary(.594,.284,.18),boundary(.638,.319,.58),boundary(.692,.336,1.37),
    boundary(.768,.34,.91),boundary(.838,.338,.72),
    boundary(.874,.33,1.38),boundary(.903,.309,.72),boundary(.916,.28,.34),
    boundary(.91,.249,.95),boundary(.894,.227,.87),boundary(.871,.221,.77),
    boundary(.854,.233,.64),boundary(.846,.263,.68),boundary(.832,.28,.77),
    boundary(.723,.281,.78),boundary(.668,.26,.83),boundary(.63,.217,.89),
    boundary(.557,-.002,.87),boundary(.51,-.077,.77),boundary(.449,-.12,.64),
    boundary(.364,-.143,.66),boundary(.27,-.15,.59)
  ],true,3);
  tray.finish();

  const mat=new Cast(group(root,"bench.pad"));
  // Shallow draw around the flat well. Its straight spans have the same
  // vertex count as the outer return and stay below the contact plane.
  const border=(d:number,z:number,c=1)=>drawn(5.766+d,3.335+d,d,8,z,c);
  const press=(d:number,z:number,c:number)=>drawn(5.38+d,2.96+d,.235+d,8,z,c);
  const flat=[.23,.45,.63,.78,.9].map(k=>drawn(5.276*k,2.856*k,.131*k,8,0,1));
  mat.rings(f.pad,[
    ...flat,press(-.104,0,1),press(-.036,0,.93),press(-.01,-.004,.71),
    press(.023,-.009,.58),press(.059,-.004,1.24),press(.098,0,1.04),
    border(.084,0,1.04),border(.148,0,.95),border(.192,-.001,.81),
    border(.272,-.014,.66),border(.34,-.026,.41),border(.372,-.015,1.31),
    border(.399,-.023,1.47),border(.415,-.033,.77),border(.423,-.049,.29),
    border(.419,-.061,.23),border(.404,-.075,.19)
  ],true,3);
  mat.finish();
}

// Sessile clear droplets. Each has a flattened contact line, curved flanks
// and its own cap. They sit only on glass near the wall or the rolled lip.
// They never take a pick away from a specimen or change the support plane.
function wetEdges(root:T.Group){
 const detail=group(root,"bench.condensate"),beads=new Cast(detail);
 const skin=new T.MeshPhysicalMaterial({
  name:"meniscus",color:0x719097,vertexColors:true,roughness:.063,ior:1.334,
  transparent:true,depthWrite:false,opacity:.27,envMapIntensity:1.48,
  clearcoat:.24,clearcoatRoughness:.061,side:T.FrontSide
 });
 skin.userData.glassOrder=6;
 skin.customProgramCacheKey=()=>"bench-water-1";
 skin.onBeforeCompile=s=>{
  s.fragmentShader=s.fragmentShader.replace("#include <opaque_fragment>",`
   float sight=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   vec3 spec=max(outgoingLight-totalDiffuse,vec3(0.));
   float sheen=max(max(spec.x,spec.y),spec.z);
   diffuseColor.a=clamp(.14+.44*pow(1.-sight,3.)+.57*smoothstep(.02,.23,sheen),.12,.91);
   outgoingLight=totalDiffuse*.44 + spec/max(.18,diffuseColor.a);
   #include <opaque_fragment>`);
 };
 let seed=18;
 const f=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const drop=(x:number,y:number,z:number,w:number)=>{
  const a=tau*f(),[c,s]=turn(a),h=w*(.42+.29*f()),l=w*(.89+.45*f());
  const n=w>.038?16:10;
  const rows:Loop[]=[];
  for(const [r,v,shade] of [[.13,1,1],[.49,.88,1],[.83,.53,1],[1,.095,.76],[.992,0,.37]]){
   const ring:Loop=[];
   for(let j=0;j<n;j++){
    const [i,k]=turn(j*tau/n);
    const ripple=1+.064*r*Math.cos(3*j*tau/n+a);
    const u=l*i*r*ripple,t=w*k*r*ripple;
    ring.push([x+c*u-s*t,y+s*u+c*t,z+v*h,shade]);
   }
   rows.push(ring);
  }
  beads.rings(skin,rows,true,3);
 };
 for(const [x,y,w] of [[2.71,4.126,.055],[2.84,4.13,.027],[2.93,4.107,.016],
  [4.56,-4.13,.058],[4.77,-4.14,.028],[-2.95,-4.1,.022],[-3.05,-4.123,.042]]){
  drop(x,y,.341,w);
 }
 for(const side of [-1,1]){
  for(const [a,r,w] of [[.79,1.17,.081],[.62,1.16,.031],[.47,1.194,.022],
   [1.75,1.205,.021],[2.35,1.18,.065],[2.21,1.21,.025],[2.67,1.16,.033]]){
   const [c,s]=turn(a+side*1.69+.041*f());
   drop(4.65+r*c,1.64*side+r*s,.0902,w*(.72+.34*f()));
  }
 }
 beads.finish();
 for(const mesh of detail.children)mesh.raycast=()=>{};
}

function dish(root:T.Group,f:Finish,index:0|1){
  const holder=group(root,"bench.dish."+index,4.65,index===0?1.64:-1.64,0);
  holder.userData.dish=index;
  const glass=new Cast(holder);
  // Revolve the full cross section, including the inner heel, rounded
  // fire-polished lip and the short support foot under the bottom plate.
  const turnGlass=(m:Material,p:Profile,caps=0)=>glass.lathe(m,0,0,p,96,caps);
  turnGlass(f.base,[[1.234,.09],[1.322,.09,.98],[1.343,.095,.94]],1);
  turnGlass(f.side,[
    [1.343,.095,.94],[1.36,.105,.96],[1.371,.123],[1.376,.145],
    [1.377,.222],[1.38,.387],[1.38,.421,.91]
  ]);
  turnGlass(f.rim,[
    [1.38,.421,.41],[1.384,.434,.55],[1.396,.444,1.46],[1.408,.446,1.85],
    [1.423,.443,.93],[1.434,.432,.55],[1.438,.417,.35]
  ]);
  turnGlass(f.side,[
    [1.438,.417,.73],[1.436,.393,.86],[1.429,.151,.98],[1.426,.104],
    [1.416,.066,.94],[1.391,.041,.8],[1.369,.033,.78]
  ]);
  turnGlass(f.foot,[
    [1.369,.033,.78],[1.353,.014,.69],[1.341,.003,.58],
    [1.299,.003,.67],[1.288,.011,.77],[1.279,.026,.91]
  ]);
  turnGlass(f.base,[[1.279,.026,.91],[1.264,.033],[1.231,.034]],2);
  glass.finish();
  return holder;
}

// Tool finishes keep the shared mip chain but own their material state.
// The bench, rail, feet and tray must not inherit the nearby tool light.
function instrumentFinishes(f:Finish):Finish{
  const metal=(source:Material,roughness:number,grain:number,depth:number)=>{
    const m=f.blade.clone() as T.MeshPhysicalMaterial;
    m.name=source.name;m.color.copy(source.color);m.metalness=source.metalness;
    m.roughness=roughness;m.anisotropy=grain;m.bumpScale=depth;
    m.customProgramCacheKey=f.blade.customProgramCacheKey;
    m.onBeforeCompile=f.blade.onBeforeCompile;
    return m;
  };
  return {...f,
    handle:metal(f.handle,.384,.56,.00091),
    blade:metal(f.blade,.286,.47,.00046),
    edge:metal(f.edge,.185,.24,.00016),
    oxidized:metal(f.oxidized,.505,.19,.00054)
  };
}

function scalpel(root:T.Group,f:Finish){
  const holder=group(root,"scalpel",-5.92,3.36,.104);
  holder.userData.tool="scalpel";
  const metal=new Cast(holder);
  // Slightly asymmetric belly, tapering spine and a ground edge extending
  // right around the tip. Width and thickness both fall towards the point.
  blade(metal,f.blade,f.edge,[
    [0,0,0,.0008,.00038],[.041,.012,0,.019,.004],[.12,.029,0,.048,.007],
    [.23,.047,0,.081,.011],[.386,.064,0,.117,.016],
    [.575,.071,0,.143,.019],[.782,.072,0,.156,.021],
    [1.035,.066,0,.163,.022],[1.274,.059,0,.168,.023],
    [1.432,.055,0,.168,.023],[1.479,.048,0,.162,.023],
    [1.547,.012,0,.129,.023],[1.603,-.013,0,.106,.023],
    [1.757,-.018,0,.103,.023],[1.821,-.019,0,.098,.021]
  ],1,1);
  // Recessed tang with a separate raised slide. Its ends are fully rounded.
  plate(metal,f.oxidized,-.009,-1.237,.051,.438,.047,.0234,.008,.002);
  plate(metal,f.handle,-.009,-1.312,.033,.33,.03,.0315,.014,.005);
  grip(metal,f.oxidized,[
    [.93,-.01,-.032,.04,.012],[1.07,-.01,-.035,.065,.016],
    [1.57,-.012,-.036,.086,.019],[1.764,-.012,-.022,.093,.038]
  ]);
  const shaft:Station[]=[
    [1.672,-.011,-.006,.094,.042],[1.712,-.011,-.005,.102,.051],
    [1.848,-.008,-.004,.108,.059],[2.02,-.006,-.002,.124,.069],
    [2.127,-.003,-.001,.146,.077],[2.235,0,0,.177,.086],[2.307,0,0,.19,.093],
    [2.379,0,0,.195,.097]
  ];
  // Each channel is a full relief around the handle, including its
  // shoulders. The brushed flat at the heel is left free for registration.
  for(let i=0;i<17;i++){
    const d=2.437+i*.111;
    const w=.196-.009*Math.sin(Math.PI*i/16);
    shaft.push([d,0,0,w,.097],[d+.014,0,0,w-.003,.094,.90],
      [d+.03,0,0,w-.012,.083,.63],[d+.050,0,0,w-.012,.083,.65],
      [d+.067,0,0,w-.002,.095,.94],[d+.076,0,0,w,.097]);
  }
  shaft.push([4.37,0,0,.197,.098],[4.59,0,0,.194,.101],[4.86,0,0,.188,.102],
    [5.13,0,0,.183,.102],[5.32,0,0,.182,.102],[5.69,0,0,.187,.102],
    [6.36,0,0,.21,.102],[6.59,0,0,.213,.102],
    [6.707,0,0,.208,.102],[6.774,0,0,.19,.101],
    [6.829,0,0,.155,.093],[6.863,0,0,.102,.073],
    [6.882,0,0,.045,.043],[6.887,0,0,.012,.015]);
  grip(metal,f.handle,shaft,.56);
  plate(metal,f.oxidized,0,-4.875,.042,.206,.038,.1024,.003,.001);
  plate(metal,f.handle,0,-4.875,.021,.16,.019,.1054,.003,.00085);
  for(let i=0;i<=16;i++){
    const half=i%4===0?.090:i%2===0?.062:.044;
    plate(metal,f.oxidized,-.121+half,-5.326-.078*i,half,.006,.004,.1022,.002,.00064,0,1);
  }
  metal.finish();
  return holder;
}

const tipOffset=.032;
export function jawSpan(holder:T.Group){
 const point=(name:string,side:number)=>{
  const arm=holder.getObjectByName(name)!;
  return arm.localToWorld(new T.Vector3(side*tipOffset,-arm.position.y,0));
 };
 return point("forceps.right",1).sub(point("forceps.left",-1));
}

function forceps(root:T.Group,f:Finish){
  const holder=group(root,"forceps",-5.337,3.27,.142);
  holder.userData.tool="forceps";
  const heel=6.195;
  for(const side of [-1,1]){
    const arm=group(holder,side===1?"forceps.right":"forceps.left",0,-heel);
    const metal=new Cast(arm,-heel);
    const shaft:Station[]=[[0,side*tipOffset,0,.012,.021],[.038,side*.037,0,.018,.031]];
    for(let i=0;i<7;i++){
      const d=.063+i*.055,centre=.043+i*.0032;
      shaft.push([d,side*centre,0,.017,.039+i*.003,.89],
        [d+.017,side*(centre-.004),0,.024,.042+i*.003],
        [d+.037,side*(centre-.003),0,.0225,.042+i*.003]);
    }
    shaft.push([.472,side*.071,0,.022,.064],[.625,side*.087,0,.024,.07],
      [.964,side*.122,0,.031,.078],[1.351,side*.155,0,.035,.088],
      [1.786,side*.182,0,.041,.099],[2.118,side*.197,0,.048,.112],
      [2.316,side*.205,0,.054,.128],[2.472,side*.21,0,.059,.136]);
    for(let i=0;i<22;i++){
      const d=2.525+.084*i;
      const x=side*(.211+.004*Math.sin(i/22*Math.PI)-.013*i/22);
      shaft.push([d,x,0,.061,.14],[d+.011,x,0,.059,.138,.91],
        [d+.025,x,0,.054,.128,.64],[d+.039,x,0,.055,.129,.68],
        [d+.056,x,0,.061,.14]);
    }
    shaft.push([4.423,side*.196,0,.06,.139],[4.725,side*.185,0,.06,.139],
      [5.015,side*.166,0,.059,.136],[5.407,side*.125,0,.057,.129],
      [5.774,side*.078,0,.054,.121],[5.997,side*.055,0,.053,.117],
      [6.18,side*.051,0,.05,.115],[6.38,side*.046,0,.045,.102]);
    grip(metal,f.handle,shaft,.64);
    metal.finish();
  }
  const cap=new Cast(holder);
  grip(cap,f.handle,[
    [5.993,0,0,.111,.122],[6.02,0,0,.118,.131],
    [6.113,0,0,.12,.137],[6.413,0,0,.115,.138],[6.509,0,0,.101,.129],
    [6.569,0,0,.065,.095],[6.595,0,0,.025,.045]
  ],.72,3);
  for(const y of [-6.142,-6.355]){
    cap.lathe(f.oxidized,0,y,[[.028,.139],[.041,.139],[.045,.135,.68]],20,1);
    cap.lathe(f.blade,0,y,[[.019,.145],[.029,.143],[.032,.138,.84]],20,1);
  }
  cap.finish();
  return holder;
}

function fingerRing(cast:Cast,m:Material,side:number){
  const loops:Loop[]=[];
  for(let i=0;i<64;i++){
    const [c,s]=turn(i*tau/64);
    const x=side*(.441-.044*s)+.335*c,y=-6.18+.66*s;
    let nx=.66*c,ny=.335*s+.044*side*c;
    const r=1/Math.hypot(nx,ny);nx*=r;ny*=r;
    const w=.089+.006*(1+s),h=.121-.008*(1+s);
    const section:Loop=[];
    for(let j=0;j<12;j++){
      const [u,v]=turn(j*tau/12);
      const polish=.945+.087*u+.038*v*v-.048*Math.max(0,-u);
      section.push([x+nx*w*u,y+ny*w*u,h*v,polish]);
    }
    loops.push(section);
  }
  // Separate profiles along both circumferences keep the finger holes
  // completely open when the instrument is turned over.
  cast.rings(m,loops,true,0,true);
}

function bearing(cast:Cast,f:Finish,y:number){
  cast.lathe(f.oxidized,0,y,[
    [.081,.128],[.141,.128],[.158,.119,.77],[.165,.105,.68],
    [.157,.089,.69],[.154,-.095,.71],[.137,-.113,.82]
  ],40,3);
  cast.lathe(f.edge,0,y,[[.114,.136],[.137,.135],[.146,.131],[.151,.123,.91]],40);
  cast.lathe(f.oxidized,0,y,[[.105,.14,.64],[.118,.132,.78],[.121,.12]],40,1);
  // The head is split into two circular segments, with the recessed
  // channel visible below it from either side of the slot.
  for(const side of [0,Math.PI]){
    const row=(r:number,z:number):Loop=>{
      const pts:Loop=[],angle=Math.asin(.013/r);
      for(let i=0;i<=20;i++){
        const [c,s]=turn(side+.55+angle+(Math.PI-2*angle)*i/20);
        pts.push([r*c,y+r*s,z]);
      }
      return pts;
    };
    cast.rings(f.blade,[row(.092,.165),row(.107,.156),row(.113,.143),row(.111,.13)],true,1);
  }
}

function scissors(root:T.Group,f:Finish){
  const holder=group(root,"scissors",-4.048,3.45,.124);
  holder.userData.tool="scissors";
  const pivot=-2.484;
  for(const side of [-1,1]){
    const half=group(holder,side===1?"scissors.upper":"scissors.lower",0,pivot);
    const metal=new Cast(half,pivot);
    // Crossing blades occupy separate heights throughout their travel.
    const points:Station[]=[
      [0,-.011,.003,.006,.0028],[.045,-.020,.007,.014,.006],
      [.19,-.033,.012,.025,.011],[.56,-.051,.017,.047,.016],
      [1.05,-.071,.024,.073,.022],[1.52,-.079,.029,.093,.026],
      [1.923,-.062,.034,.106,.031],[2.105,-.044,.039,.116,.036],
      [2.235,-.021,.043,.127,.04],[2.346,-.007,.047,.134,.044],[2.49,0,.049,.138,.046]
    ];
    blade(metal,f.blade,f.edge,points.map(([d,x,z,w,h])=>[d,x*side,z*side,w,h]),side,side);
    const shank:Station[]=[
      [2.19,-.012,.048,.10,.041],[2.309,-.009,.051,.14,.049],
      [2.423,-.002,.053,.174,.051],[2.493,0,.053,.182,.052],
      [2.609,.014,.054,.156,.052],[2.755,.061,.057,.116,.055],
      [2.92,.109,.058,.09,.056],[3.168,.16,.051,.079,.062],
      [3.536,.197,.033,.073,.07],[3.96,.222,.018,.071,.075],
      [4.483,.239,.008,.075,.079],[4.952,.262,0,.082,.084],
      [5.199,.286,0,.09,.091],[5.345,.319,0,.101,.095],
      [5.452,.341,0,.106,.097],[5.526,.345,0,.089,.081],[5.561,.351,0,.062,.061]
    ];
    grip(metal,f.handle,shank.map(([d,x,z,w,h])=>[d,x*side,z*side,w,h]),.69,3);
    fingerRing(metal,f.handle,side);
    metal.finish();
  }
  const axle=new Cast(holder);bearing(axle,f,pivot);axle.finish();
  return holder;
}

/**
 * Right-handed Z-up workstation in the specimen's model units.
 * The pad top is z=0, the clear inner floor is z=.09. Each tool's origin
 * is its nominal working tip (midpoint of the two tips for paired jaws).
 * The paired arms' local origins are their respective physical pivots.
 */
// The distant counter becomes visible only when looking around a held
// specimen. Keep the room separate from the raycastable instruments.
// All dimensions use the same world frame as the pad. No camera-facing
// plates or repeated transparent post effects are needed.
function prepareRoom(f:Finish,key:T.Vector3){
 const root=new T.Group();
 root.name="surround";
 const cast=new Cast(root),z=-.288;
 const solid=(name:string,c:number,m:number,r:number)=>{
  const out=new T.MeshStandardMaterial({color:c,metalness:m,roughness:r,vertexColors:true});
  out.name=name;return out;
 };
 const lacquer=solid("lacquer",0x65797a,.24,.32);
 const linen=solid("linen",0xc8d2cb,.0,.83);
 linen.bumpMap=linen.roughnessMap=grain("cloth");linen.bumpScale=.0038;
 const gasket=solid("seal",0x265854,.09,.54);
 const enamel=solid("enamel",0x9daea8,.06,.45);

 // Continuous worktop and the coved join to a shallow backsplash.
 // The extra surface begins below the worktop's rolled edge.
 plate(cast,f.counter,0,0,54,39,.52,z-.79,.38,.065,0,3);
 const cove=(m:Material,a:number,b:number)=>{
  const arc=(y:number,h:number,c=1):Loop=>[[a,y,h,c],[b,y,h,c]];
  const steps=[arc(14.62,z+.009,.85),arc(14.93,z+.011,.65),arc(15.18,z+.094,.55),
   arc(15.34,z+.25,.58),arc(15.417,z+.46,.65),arc(15.43,z+.84,.82),arc(15.43,z+1.38,1),
   arc(15.45,z+1.47),arc(15.54,z+1.50),arc(15.64,z+1.45,.66)];
  cast.rings(m,steps,false,0,false,true);
 };
 cove(f.tray,-44.98,44.98);
 plate(cast,lacquer,0,16,45,.345,.13,z-.34,15.2,.08);
 for(let i=-4;i<=4;i++){
  plate(cast,enamel,i*9.5,15.71,4.712,.083,.061,z+1.51,6.8,.036);
 }
 plate(cast,f.oxidized,0,15.58,45,.12,.1,8.08,.17,.05);
 plate(cast,f.tray,0,15.25,45,.44,.13,8.19,.154,.055);

 // Brushed rail and dark relief around its working base. Both posts
 // sit outside the instrument field, behind and to the sides of the mat.
 for(const x of [-12.7,12.7]){
  const y=9.4;
  cast.lathe(f.rubber,x,y,[[.93,z+.108],[1.08,z+.073,.78],[1.15,z+.042,.41],[1.16,z,.28]],32,1);
  cast.lathe(f.tray,x,y,[[.34,z+.57],[.48,z+.43],[.61,z+.343],[.94,z+.245],[1,z+.22],[1.016,z+.111,.76]],40,1);
  cast.lathe(f.oxidized,x,y,[[.357,z+.655],[.386,z+.612],[.367,z+.525,.57]],40);
  cast.lathe(f.handle,x,y,[[.228,z+7.13],[.247,z+7.09],[.245,z+.646,.84]],40,1);
  for(const h of [1.25,4.57,6.29]){
   cast.lathe(f.oxidized,x,y,[[.309,z+h+.21],[.35,z+h+.18],[.35,z+h],[.319,z+h-.026]],32,3);
   cast.lathe(f.handle,x,y,[[.347,z+h+.146],[.357,z+h+.139],[.357,z+h+.095],[.353,z+h+.084]],32);
  }
 }
 // Rounded steel storage well and a stack of folded, slightly offset
 // fabric pads. Each pad has an enclosed hem with a rolled-back edge.
 const well=(cx:number,cy:number,angle:number)=>{
  const [c,s]=turn(angle);
  const shape=(d:number,h:number,t:number)=>roundRect(2.27+d,1.43+d,.26+d,7,
   (x,y)=>[cx+c*x-s*y,cy+s*x+c*y,z+h,t]);
  cast.rings(f.oxidized,[shape(-.05,.083,.54),shape(.004,.064,.54),shape(.008,.001,.4)],true,3);
  cast.rings(f.tray,[shape(-.12,.13,.68),shape(-.026,.152,.62),shape(.03,.226,.78),
   shape(.105,.61,1),shape(.146,.667,1),shape(.184,.693,1),shape(.221,.69,1),
   shape(.247,.648,.94),shape(.25,.616,.87),shape(.209,.564,.62),shape(.169,.564,.49),
   shape(.096,.154,.61),shape(.029,.072,.48),shape(-.038,.044,.36)],true,3);
  for(let k=0;k<7;k++){
   const h=.16+k*.128;
   const skew=.019*Math.sin(k*6.7+.26)+.017*Math.sin(3.57*k);
   const [a,b]=turn(angle+skew);
   const x0=cx-.32+.042*Math.sin(k*2.8),y0=cy+.048*Math.cos(4.8*k);
   const rim=(d:number,t:number,w:number)=>roundRect(1.70+d,1.264+d,.173+d,8,(x,y)=>{
    const wave=.024*Math.sin(x*3.31+2*y+k)+.011*Math.cos(y*7.1+x*3.58);
    const lip=1-Math.min(1,Math.abs(x+1.69));
    const fold=.076*lip*lip*(1+.7*Math.sin(y*6.3+.53*k));
    return [x0+a*x-b*y,y0+b*x+a*y,z+h+t+wave+fold+.008*x*y,w*(.95+.036*Math.cos(11*x+8*y+k))];
   });
   cast.rings(linen,[rim(-.138,.148,1),rim(-.061,.144,.99),rim(.004,.121,.97),
    rim(.026,.092,.89),rim(.027,.057,.76),rim(.008,.03,.68),rim(-.043,.014,.49),
    rim(-.065,.01,.35)],true,3);
  }
 };
 well(-4.9,7.36,-.09);

 // Closed frosted sample containers. Rolled lips, recessed shoulder,
 // silicone seal, milled screw collar and a shallow dished top.
 function jar(x:number,y:number,r:number,h:number){
  const bands=(m:Material,s:Profile,caps=0)=>{
   cast.lathe(m,x,y,s.map(([q,t,v])=>[r*q,z+t,v]),48,caps);
  };
  bands(f.rubber,[[.912,.087],[.928,.062],[.925,.015,.51],[.903,.003,.41]],3);
  bands(enamel,[[.82,h-.19],[.83,h-.28,.62],[.882,h-.355,.87],[.97,h-.428],
    [1,h-.496],[1,.298,.88],[.996,.196,.74],[.981,.144,.72],[.947,.092,.56],[.82,.069,.43]],3);
  bands(gasket,[[.969,h-.068],[.977,h-.177],[.96,h-.204,.8],[.89,h-.217,.59]],3);
  bands(lacquer,[[.685,h+.38,.94],[.758,h+.385,.89],[.797,h+.417,.94],[.86,h+.429],
   [.92,h+.413],[.966,h+.388],[.988,h+.337],[.992,h+.262,.98],[.992,h+.004,.92],
   [.983,h-.059,.89],[.955,h-.107,.81],[.89,h-.12,.62]],3);
  bands(f.tray,[[.986,h-.026],[1.001,h-.053],[.998,h-.103,.91],[.978,h-.115,.77]]);
  for(let i=0;i<56;i++){
   const a=i*tau/56;
   plate(cast,lacquer,x+Math.cos(a)*r*.992,y+Math.sin(a)*r*.992,r*.026,r*.028,r*.014,z+h+.055,.233,r*.011,a,1);
  }
  // A flush frosted band. Highlights are set by the lamp, not the view.
  bands(linen,[[1.002,h*.691,.96],[1.008,h*.684],[1.008,h*.361,.96],[1.002,h*.355,.86]]);
 }
 jar(4.47,7.43,1.18,2.98);
 jar(7,6.99,.892,2.13);
 cast.finish();
 // They lie beyond the shadow map of the tray and never cast on a
 // specimen or hand. Shading under the bases is in the profile.
 for(const mesh of root.children)if(mesh instanceof T.Mesh){mesh.castShadow=false;mesh.receiveShadow=false}
 counterShade(f.counter,root,key);
 return root;
}

// The room is outside the tray's shadow frustum. Integrate its simple
// footprints along the lamp ray in counter coordinates, with penumbra
// proportional to height. The ordinary overhead view has no furniture.
function counterShade(m:Material,room:T.Group,key:T.Vector3){
 const base=m.onBeforeCompile,id=m.customProgramCacheKey(),active={value:0};
 m.customProgramCacheKey=()=>id+"-room-1";
 m.onBeforeRender=()=>{active.value=Number(room.visible)};
 m.onBeforeCompile=function(s,renderer){
  base.call(m,s,renderer);
  s.uniforms.roomActive=active;s.uniforms.roomLamp={value:key};
  s.vertexShader="varying vec3 worktop;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nworktop=position;");
  s.fragmentShader=`varying vec3 worktop;
    uniform float roomActive;
    uniform vec3 roomLamp;
    // True contact at the foot, then a widening projection towards
    // the light. Height, width and rounding are in counter units.
    vec2 occludeFoot(vec2 p,vec2 r,float w,float h,vec2 ray){
      vec2 sweep=h*ray;
      float along=clamp(dot(p,sweep)/max(.00001,dot(sweep,sweep)),0.,1.);
      float blur=.068+.19*h*along;
      float d=length(max(abs(p-sweep*along)-r,vec2(0)))-w;
      float floorDist=length(max(abs(p)-r,vec2(0)))-w;
      return vec2(1.-smoothstep(-blur,blur,d),
        exp2(-max(0.,floorDist)*3.2/max(.33,w+.7)));
    }
  `+s.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
   if(roomActive>.5&&worktop.y>2.75&&worktop.z>-.4){
     vec2 floorXY=worktop.xy;
     vec2 ray=-roomLamp.xy/max(.01,roomLamp.z);
     vec2 oc=occludeFoot(floorXY-vec2(4.47,7.43),vec2(0),1.16,3.38,ray);
     oc=max(oc,occludeFoot(floorXY-vec2(7.,6.99),vec2(0),.884,2.54,ray));
     vec2 stand=vec2(abs(floorXY.x)-12.7,floorXY.y-9.4);
     oc=max(oc,occludeFoot(stand,vec2(0),1.09,.32,ray));
     vec2 twin=vec2(ray.x*sign(floorXY.x),ray.y);
     oc=max(oc,occludeFoot(stand,vec2(0),.25,7.08,twin));
     mat2 align=mat2(.99595,.08988,-.08988,.99595);
     oc=max(oc,occludeFoot(align*(floorXY-vec2(-4.9,7.36)),vec2(1.99,1.15),.35,.93,align*ray));
     float sweepStart=smoothstep(2.75,4.42,worktop.y);
     oc*=sweepStart;
     reflectedLight.directDiffuse*=1.-oc.x*.78;
     reflectedLight.directSpecular*=1.-oc.x*.87;
     reflectedLight.indirectDiffuse*=1.-oc.y*.54;
     reflectedLight.indirectSpecular*=1.-oc.y*.65;
   }`);
 };
 m.needsUpdate=true;
}

export function buildBench():Bench{
  const root=new T.Group();root.name="bench";
  const f=finishes();
  setting(root,f);wetEdges(root);
  const m=instrumentFinishes(f);
  const tools={scalpel:scalpel(root,m),forceps:forceps(root,m),scissors:scissors(root,m)};
  // The final bevel is polished across the stock. Rotate its physical UV
  // frame once, keeping the other surfaces brushed along the handle.
  for(const tool of Object.values(tools))tool.traverse(o=>{
    if(!(o instanceof T.Mesh)||o.material!==m.edge)return;
    const uv=o.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      uv.setXY(i,.18*u+.984*v,.18*v-.984*u);
    }
  });
  const dishes:[T.Group,T.Group]=[dish(root,f,0),dish(root,f,1)];
  return {room:key=>prepareRoom(f,key),root,tools,dishes,pad:f.pad};
}
