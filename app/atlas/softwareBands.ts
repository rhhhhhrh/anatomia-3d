import type {TypedArray,BufferAttribute,InterleavedBufferAttribute} from "three";
import {Rasterizer,type View,type Surface} from "./softwareRaster";
import {createLighting,contactMargin,type Look} from "./softwareLight";

type Buffers=Map<number,TypedArray>;
type Draw=Omit<Surface,"object"|"position"|"normal"|"color"|"index"|"coords">&{
  position:number;normal:number;color:number;index:number;coords:number;cut:number;
};
type Packet=Omit<View,"surfaces">&{surfaces:Draw[];updates:Buffers};
export type Motion={id:number;first:number;end:number;packet:Packet;look:Look};
export type Command=Motion|{id:number;resolve:true};
export type Result={id:number;data:Uint8ClampedArray};

// Borrow read-only attribute arrays. Never detach a live scene's buffers.
// All workers receive the same FIFO updates, with subsequent frames carrying
// only transforms, lights and IDs for unchanged attributes and cut maps.
export class BandEncoder {
  private ids=new WeakMap<TypedArray,{id:number;version:number}>();
  private sent=new Set<number>();
  private next=1;

  pack(view:View):Packet{
    const updates:Buffers=new Map(),used=new Set<number>();
    const buffer=(values?:TypedArray|null,attribute?:BufferAttribute|InterleavedBufferAttribute|null)=>{
      if(!values)return 0;
      const version=attribute?("data" in attribute?attribute.data.version:attribute.version):0;
      let item=this.ids.get(values);
      if(!item||item.version!==version){
        item={id:this.next++,version};
        this.ids.set(values,item);
      }
      used.add(item.id);
      if(!this.sent.has(item.id))updates.set(item.id,values);
      return item.id;
    };
    const surfaces=view.surfaces.map((s):Draw=>{
      const {object,material:m,position,normal,color,index,coords,...rest}=s;
      const g=object?.geometry,a=g?.attributes,u=m.userData,t=u.cutSurface;
      const material={
        color:m.color,emissive:m.emissive,emissiveIntensity:m.emissiveIntensity,
        side:m.side,flatShading:m.flatShading,roughness:m.roughness,
        clipIntersection:m.clipIntersection,opacity:m.opacity,
        userData:{
          tissue:u.tissue,guide:u.guide,selected:!!u.selected,ocular:u.ocular,vesselBack:u.vesselBack,
          cutSurface:t?{width:t.width,height:t.height}:undefined,
        }
      };
      return {...rest,material,
        position:buffer(position,a?.position),normal:buffer(normal,a?.normal),
        color:buffer(color,a?.color),index:buffer(index,g?.index),
        coords:buffer(coords,a?.uv),cut:buffer(t?.data)};
    });
    this.sent=used;
    return {...view,surfaces,updates};
  }
}

export class BandRaster {
  private buffers:Buffers=new Map();
  private raster=new Rasterizer();

  prepare({first,end,look,packet}:Motion){
    const active:Buffers=new Map();
    const get=(id:number)=>{
      const values=packet.updates.get(id)??this.buffers.get(id);
      if(!values)throw new Error("Missing raster attribute");
      active.set(id,values);
      return values;
    };
    const {width,height,near,far,lens,scale}=packet;
    const surfaces=packet.surfaces.map(({position,normal,color,index,coords,cut,...rest}):Surface=>{
      if(cut)rest.material.userData.cutSurface.data=get(cut);
      return {...rest,
        position:get(position) as Float32Array,normal:normal?get(normal) as Float32Array:null,
        color:color?get(color) as Surface["color"]:null,index:index?get(index):null,
        coords:coords?get(coords):undefined};
    });
    this.buffers=active;
    // A narrow depth apron allows the delayed contact pass to see neighbours
    // across a band boundary, with exactly the full view's sampling pattern.
    const apron=look.realistic?contactMargin:0;
    const frame=this.raster.rows({width,height,near,far,lens,scale,surfaces},Math.max(0,first-apron),Math.min(packet.height,end+apron),true);
    surfaces.forEach((surface,group)=>{
      this.raster.project(surface);
      this.raster.triangles(frame,group,surface.first,surface.end);
    });
    return (resolve:boolean)=>{
      const shade=createLighting(frame,look,resolve);
      const data=new Uint8ClampedArray(frame.width*(end-first)*4);
      let row=first;
      return (limit=Infinity)=>{
        do{
          const until=Math.min(end,row+Math.max(1,Math.floor(8192/frame.width)));
          shade(data,row,until,first);
          row=until;
        }while(row<end&&performance.now()<limit);
        return row===end?data:undefined;
      };
    };
  }
}
