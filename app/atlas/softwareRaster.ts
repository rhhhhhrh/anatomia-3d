import * as T from "three";
import type {AtlasCamera} from "./spatialView";

// A pixel refers back to the source triangle. Deferring all shading until after
// the depth test is important for the overlapping organs of the overview.
export type Projection={cx:number;cy:number;focus:number;focal:number};
export type Layer={z:Float32Array;owner:Uint32Array;uv:Uint32Array};
export type Material=Pick<T.MeshStandardMaterial,
  "side"|"clipIntersection"|"flatShading"|"color"|"roughness"|"emissive"|"emissiveIntensity"|"opacity"|"userData">;
export type Surface={
  object?:T.Mesh;
  coords?:T.TypedArray;
  position:Float32Array; normal:Float32Array|null;
  color:Float32Array|Uint8Array|null; stride:number; colorFactor:number;
  index:T.TypedArray|null; first:number; end:number;
  transform:T.Matrix4; normals:T.Matrix3;
  material:Material; reverse:boolean;
  planes:T.Plane[]; transparent:boolean; lens?:Projection;
};
export type View={
  width:number; height:number; scale:number;
  near:number; far:number; surfaces:Surface[]; lens?:Projection;
};
export type Frame=View&{layers:Layer[];firstRow:number;endRow:number};
type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;

// The atlas uses packed Float32 positions/normals and normalized RGBA8 vertex
// occlusion. Preserve floating-point tissue tints, including values above 1.
function unpack(a:Attribute,size:number){
  if(a instanceof T.BufferAttribute&&a.array instanceof Float32Array&&a.itemSize===size)return a.array;
  const result=new Float32Array(a.count*size);
  for(let i=0,k=0;i<a.count;i++){
    result[k++]=a.getX(i);result[k++]=a.getY(i);result[k++]=a.getZ(i);
    if(size===4)result[k++]=a.getW(i);
  }
  return result;
}
function makeLayer(length:number):Layer{
  return {z:new Float32Array(length),owner:new Uint32Array(length),uv:new Uint32Array(length)};
}
// Pack the draw call, the local triangle index and the facing of that
// triangle. Interpolated vertex normals alone cannot determine facing
// on a smooth silhouette, especially after a perspective projection.
export const surfaceMask=4095,backMask=0x80000000;
const maxIndices=3*524288;

export class Rasterizer {
  private layers:Layer[]=[];
  private projected=new Float32Array(0);

  dispose(){this.layers=[];this.projected=new Float32Array(0)}

  prepare(scene:T.Scene,camera:AtlasCamera,width:number,height:number):Frame{
    return this.rows(this.collect(scene,camera,width,height));
  }

  collect(scene:T.Scene,camera:AtlasCamera,width:number,height:number):View{
    const projection=camera.projectionMatrix,view=camera.matrixWorldInverse;
    const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(projection,view));
    // Keep view Z. The affine transform maps the focal plane to pixels,
    // then each perspective vertex is divided by its *own* viewing depth.
    const p=projection.elements;
    const lens=camera instanceof T.PerspectiveCamera?{
      cx:.5*width*(1-p[8])-.5,cy:.5*height*(1+p[9])-.5,focus:camera.focus,focal:.5*height*p[5]
    }:undefined;
    const scale=.5*height*p[5]/(lens?.focus??1);
    const worldToPixel=new T.Matrix4().set(
      .5*width*p[0]/(lens?.focus??1),0,0,lens?.cx??.5*width*(1+p[12])-.5,
      0,-scale,0,lens?.cy??.5*height*(1-p[13])-.5,
      0,0,1,0,
      0,0,0,1,
    ).multiply(view);
    const surfaces:Surface[]=[];
    scene.traverseVisible(object=>{
      if(!(object as T.Mesh).isMesh||!camera.layers.test(object.layers))return;
      const mesh=object as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial|T.MeshStandardMaterial[]>;
      const g=mesh.geometry;
      if(!g.attributes.position||(mesh.frustumCulled&&!frustum.intersectsObject(mesh)))return;
      const transform=new T.Matrix4().multiplyMatrices(worldToPixel,mesh.matrixWorld);
      const normals=new T.Matrix3().getNormalMatrix(new T.Matrix4().multiplyMatrices(view,mesh.matrixWorld));
      const reverse=mesh.matrixWorld.determinant()<0;
      const index=g.index?.array??null;
      const position=unpack(g.attributes.position,3);
      const normal=g.attributes.normal?unpack(g.attributes.normal,3):null;
      const a=g.attributes.color,stride=a?.itemSize===4?4:3;
      const color=a instanceof T.BufferAttribute&&a.normalized&&a.array instanceof Uint8Array?
        a.array:a?unpack(a,stride):null;
      const colorFactor=color instanceof Uint8Array?1/255:1;
      const draw=(material:T.MeshStandardMaterial,offset:number,count:number)=>{
        if(!material?.visible||material.opacity<=0||!material.color)return;
        const start=Math.max(offset,g.drawRange.start);
        const limit=Math.min(index?.length??position.length/3,offset+count,g.drawRange.start+g.drawRange.count);
        const planes=(material.clippingPlanes??[]).map(plane=>plane.clone().applyMatrix4(worldToPixel));
        const glass=material.opacity<1||material.transparent;
        for(let first=start;first+2<limit;first+=maxIndices){
          if(surfaces.length>=surfaceMask)throw new RangeError("Too many atlas surface groups");
          surfaces.push({object:mesh,position,normal,color:material.vertexColors?color:null,stride,colorFactor,index,first,
            coords:material.userData.cutSurface?g.attributes.uv?.array:undefined,
            end:Math.min(first+maxIndices,limit),transform,normals,material,reverse,planes,transparent:glass,lens});
        }
      };
      if(Array.isArray(mesh.material)){
        for(const group of g.groups)draw(mesh.material[group.materialIndex??0],group.start,group.count);
      }else draw(mesh.material,0,Infinity);
    });
    surfaces.sort((a,b)=>Number(a.transparent)-Number(b.transparent));
    return {width,height,scale,near:-camera.near,far:-camera.far,surfaces,lens};
  }

  // Preserve global pixel centres even when rendering a horizontal band.
  // Only buffer indices are local, so projection, clipping and noise agree.
  rows(view:View,firstRow=0,endRow=view.height,flexible=false):Frame{
    const length=view.width*(endRow-firstRow);
    const transparent=view.surfaces.reduce((sum,s)=>sum+Number(s.transparent),0);
    const count=1+Math.min(2,transparent);
    this.layers.length=count;
    for(let i=0;i<count;i++){
      const capacity=this.layers[i]?.z.length??0;
      if(capacity<length||capacity>length*(flexible?2:1)){
        // Adjacent poses may shift a border by a few rows. Reuse the
        // backing storage instead of allocating a fresh frame every time.
        this.layers[i]=makeLayer(flexible?Math.ceil(length*1.1):length);
      }
      this.layers[i].z.fill(-Infinity,0,length);
      this.layers[i].owner.fill(0,0,length);
    }
    return {...view,layers:this.layers,firstRow,endRow};
  }

  // These two calls can be split into short batches for the settled image.
  project(surface:Surface){
    const pos=surface.position,m=surface.transform.elements;
    if(this.projected.length<pos.length)this.projected=new Float32Array(Math.max(12288,2**Math.ceil(Math.log2(pos.length))));
    const xyz=this.projected,lens=surface.lens;
    const a=m[0],b=m[4],c=m[8],d=m[12],e=m[1],f=m[5],g=m[9],h=m[13],j=m[2],k=m[6],l=m[10],r=m[14];
    const cx=lens?.cx??0,cy=lens?.cy??0,focus=lens?.focus??0;
    for(let i=0;i<pos.length;i+=3){
      const x=pos[i],y=pos[i+1],z=pos[i+2];
      xyz[i]=a*x+b*y+c*z+d;
      xyz[i+1]=e*x+f*y+g*z+h;
      xyz[i+2]=j*x+k*y+l*z+r;
      if(lens){
        const ratio=-focus/xyz[i+2];
        xyz[i]=cx+(xyz[i]-cx)*ratio;
        xyz[i+1]=cy+(xyz[i+1]-cy)*ratio;
      }
    }
  }

  triangles(frame:Frame,group:number,start:number,end:number){
    const {width:w,firstRow,endRow,near,far,surfaces,layers}=frame;
    const s=surfaces[group],xyz=this.projected,idx=s.index;
    const {reverse,planes,transparent,first,lens}=s;
    const side=s.material.side,intersect=s.material.clipIntersection;
    const front=layers[0],zBuffer=front.z,owner=front.owner,uv=front.uv;
    const glass=layers[layers.length-1],second=layers.length===3?layers[1]:undefined;
    for(let i=start,face=(start-first)/3;i+2<end;i+=3,face++){
      const ia=3*(idx?idx[i]:i),ib=3*(idx?idx[i+1]:i+1),ic=3*(idx?idx[i+2]:i+2);
      const ay=xyz[ia+1],by=xyz[ib+1],cy=xyz[ic+1];
      if((ay<firstRow&&by<firstRow&&cy<firstRow)||(ay>=endRow&&by>=endRow&&cy>=endRow))continue;
      // The long-sliver trim decision below has to agree in every band.
      const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(frame.height-1,Math.floor(Math.max(ay,by,cy)));
      const minY=Math.max(firstRow,top),maxY=Math.min(endRow-1,bottom);
      if(minY>maxY)continue;
      const ax=xyz[ia],bx=xyz[ib],cx=xyz[ic];
      const minX=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),maxX=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)));
      if(minX>maxX)continue;
      const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay,det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-9)continue;
      const frontFacing=(det<0)!==reverse;
      if(side!==T.DoubleSide&&frontFacing!==(side===T.FrontSide))continue;
      const az=xyz[ia+2],dz=xyz[ib+2]-az,ez=xyz[ic+2]-az;
      const iz0=lens?1/az:0,iz1=lens?1/xyz[ib+2]:0,iz2=lens?1/xyz[ic+2]:0;
      const reciprocal=1/det;
      const stepB=ey*reciprocal,stepC=-dy*reciprocal,stepA=-stepB-stepC;
      const rowB=-ex*reciprocal,rowC=dx*reciprocal;
      // Some imported bilateral surfaces have consistent normals but
      // reversed indices. Orient the *whole* face before interpolating,
      // so a highlight cannot flip halfway across a silhouette triangle.
      let flip=!frontFacing;
      if(s.normal&&!s.material.flatShading&&side===T.DoubleSide){
        const p=s.position,n=s.normal;
        const px=p[ib]-p[ia],py=p[ib+1]-p[ia+1],pz=p[ib+2]-p[ia+2];
        const qx=p[ic]-p[ia],qy=p[ic+1]-p[ia+1],qz=p[ic+2]-p[ia+2];
        const nx=n[ia]+n[ib]+n[ic],ny=n[ia+1]+n[ib+1]+n[ic+1],nz=n[ia+2]+n[ib+2]+n[ic+2];
        if(nx*(py*qz-pz*qy)+ny*(pz*qx-px*qz)+nz*(px*qy-py*qx)<0)flip=!flip;
      }
      const key=(face<<12)|(group+1)|(flip?backMask:0);
      // Use the original trim for long slivers. For all newly trimmed spans
      // include the same barycentric tolerance as the per-pixel test below.
      const longSpans=maxX-minX>9;
      const margin=maxX-minX>18&&Math.abs(det)<(maxX-minX)*(bottom-top+1)*.54?0:1e-7;
      for(let y=minY;y<=maxY;y++){
        const startB=(y-ay)*rowB,startC=(y-ay)*rowC;
        let x0=minX,x1=maxX;
        // Trim long spans before visiting pixels. At high zoom a narrow
        // vessel or feather can otherwise cover a screen-sized bounding box.
        if(longSpans){
          if(stepB>0)x0=Math.max(x0,Math.ceil(ax-(startB+margin)/stepB-1e-5));
          else if(stepB<0)x1=Math.min(x1,Math.floor(ax-(startB+margin)/stepB+1e-5));
          if(stepC>0)x0=Math.max(x0,Math.ceil(ax-(startC+margin)/stepC-1e-5));
          else if(stepC<0)x1=Math.min(x1,Math.floor(ax-(startC+margin)/stepC+1e-5));
          if(stepA>0)x0=Math.max(x0,Math.ceil(ax-(1+margin-startB-startC)/stepA-1e-5));
          else if(stepA<0)x1=Math.min(x1,Math.floor(ax-(1+margin-startB-startC)/stepA+1e-5));
        }
        let b=startB+(x0-ax)*stepB,c=startC+(x0-ax)*stepC;
        for(let x=x0,k=(y-firstRow)*w+x0;x<=x1;x++,k++,b+=stepB,c+=stepC){
          if(b< -1e-7||c< -1e-7||b+c>1.0000001)continue;
          // Correct both depth and barycentric interpolation. Linear screen
          // weights alone make texture coordinates swim over slanted faces.
          const z=lens?1/((1-b-c)*iz0+b*iz1+c*iz2):az+b*dz+c*ez;
          if(z<=zBuffer[k]||z>near||z<far)continue;
          if(planes.length){
            const rx=lens?lens.cx-(x-lens.cx)*z/lens.focus:x;
            const ry=lens?lens.cy-(y-lens.cy)*z/lens.focus:y;
            if(clipped(planes,intersect,rx,ry,z))continue;
          }
          const wb=lens?b*iz1*z:b,wc=lens?c*iz2*z:c;
          const packed=((wc*65535+.5)<<16)|((wb*65535+.5)|0);
          if(!transparent){
            zBuffer[k]=z;owner[k]=key;uv[k]=packed;
          }else if(z>glass.z[k]){
            // Retain two distinct translucent surfaces in front of the
            // opaque layer. Avoid double-blending shared triangle edges.
            if(second&&(glass.owner[k]&surfaceMask)!==group+1){
              second.z[k]=glass.z[k];second.owner[k]=glass.owner[k];second.uv[k]=glass.uv[k];
            }
            glass.z[k]=z;glass.owner[k]=key;glass.uv[k]=packed;
          }else if(second&&z>second.z[k]&&(glass.owner[k]&surfaceMask)!==group+1){
            second.z[k]=z;second.owner[k]=key;second.uv[k]=packed;
          }
        }
      }
    }
  }
}
function clipped(planes:T.Plane[],intersect:boolean,x:number,y:number,z:number){
  for(let i=0;i<planes.length;i++){
    const {normal:n,constant}=planes[i];
    const outside=n.x*x+n.y*y+n.z*z+constant<0;
    if(outside!==intersect)return outside;
  }
  return intersect;
}
