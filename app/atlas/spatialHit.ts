import * as T from "three";

// Static atlas and section meshes are stored in local coordinates. A clump
// of triangles usually belongs to one slice of the cell grid. Index their
// extents once, never split a vertex, and transform only the query as the
// two pieces turn. This index holds neither a mesh nor an extra vertex copy.
type Block={box:T.Box3;first:number;end:number;children?:Block[]};
type Positions=T.BufferAttribute|T.InterleavedBufferAttribute;
type Tree={root:Block;position:Positions;index:T.BufferAttribute|null;version:number;indexVersion?:number};
const cache=new WeakMap<T.BufferGeometry,Tree>();
function build(geometry:T.BufferGeometry){
 const position=geometry.getAttribute("position"),index=geometry.getIndex();
 const version="data" in position?position.data.version:position.version;
 const existing=cache.get(geometry);
 if(existing&&existing.position===position&&existing.index===index&&existing.version===version&&
   existing.indexVersion===index?.version)return existing;
 const count=index?.count??position.count,p=new T.Vector3();
 let level:Block[]=[];
 for(let first=0;first<count;first+=3*32){
   const end=Math.min(first+3*32,count),box=new T.Box3();
   for(let i=first;i<end;i++)box.expandByPoint(p.fromBufferAttribute(position,index?index.getX(i):i));
   level.push({box,first,end});
 }
 if(!level.length)return;
 while(level.length>1){
   const parents:Block[]=[];
   for(let i=0;i<level.length;i+=6){
     const children=level.slice(i,i+6),box=new T.Box3();
     for(const child of children)box.union(child.box);
     parents.push({box,first:children[0].first,end:children[children.length-1].end,children});
   }
   level=parents;
 }
 const tree={position,index,root:level[0],version,indexVersion:index?.version};
 cache.set(geometry,tree);
 return tree;
}
type Pick={object:T.Mesh;point:T.Vector3;distance:number};
// The first solid hit takes priority over translucent context, as it does
// in the atlas. A clipping plane may expose a farther triangle of one mesh.
export function surfaceHit(ray:T.Raycaster,objects:readonly T.Mesh[],clip?:T.Plane){
 let solid:Pick|undefined,context:Pick|undefined;
 const local=new T.Ray(),inverse=new T.Matrix4();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),p=new T.Vector3();
 for(const object of objects){
   if(!object.layers.test(ray.layers))continue;
   const g=object.geometry;
   const opaque=Array.isArray(object.material)||object.material.opacity>.52;
   if(!opaque&&solid)continue;
   const accept=(point:T.Vector3,distance:number)=>{
     if(distance<ray.near||distance>ray.far||clip&&clip.distanceToPoint(point)<0)return;
     if(opaque){
       if(!solid||distance<solid.distance)solid={point:point.clone(),distance,object};
     }else if(!context||distance<context.distance)context={point:point.clone(),distance,object};
   };
   // Leave non-static objects and special rendering ranges to their
   // native hit tests. The cache is only used for plain triangle meshes.
   if(object.raycast!==T.Mesh.prototype.raycast||Array.isArray(object.material)||object.morphTargetInfluences||
      g.drawRange.start!==0||g.drawRange.count!==Infinity||!g.getAttribute("position")){
     for(const hit of ray.intersectObject(object,false))accept(hit.point,hit.distance);
     continue;
   }
   inverse.copy(object.matrixWorld).invert();
   local.copy(ray.ray).applyMatrix4(inverse);
   if(!cache.has(g)&&g.boundingBox&&!local.intersectsBox(g.boundingBox))continue;
   const tree=build(g);
   if(!tree)continue;
   const {position,index}=tree,side=object.material.side;
   const visit=(block:Block)=>{
     if(!local.intersectsBox(block.box))return;
     if(block.children){
       for(const child of block.children)visit(child);
       return;
     }
     for(let i=block.first;i+2<block.end;i+=3){
       a.fromBufferAttribute(position,index?index.getX(i):i);
       b.fromBufferAttribute(position,index?index.getX(i+1):i+1);
       c.fromBufferAttribute(position,index?index.getX(i+2):i+2);
       const hit=side===T.BackSide?local.intersectTriangle(c,b,a,true,p):
         local.intersectTriangle(a,b,c,side===T.FrontSide,p);
       if(hit){
         p.applyMatrix4(object.matrixWorld);
         accept(p,ray.ray.origin.distanceTo(p));
       }
     }
   };
   visit(tree.root);
 }
 return solid??context;
}

// The A/B controls must move out of the silhouette, independently of the
// direction of a long bone or the shape of a cavity. Use a small off-axis
// frustum per candidate. A false positive simply moves the control farther.
export function marginOccupancy(camera:T.Camera,objects:readonly T.Mesh[],width:number,height:number){
 const view=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 const entries=objects.map(mesh=>({tree:build(mesh.geometry),mvp:view.clone().multiply(mesh.matrixWorld)}));
 const crop=new T.Matrix4(),clip=new T.Matrix4(),frustum=new T.Frustum();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 const overlaps=(tree:Tree,block:Block):boolean=>{
   if(!frustum.intersectsBox(block.box))return false;
   if(block.children){
     for(const child of block.children)if(overlaps(tree,child))return true;
     return false;
   }
   // A scan may mix distant triangles in the same index block. Test the
   // individual faces against the six planes before displacing a shortcut.
   const {position,index}=tree;
   triangles:for(let i=block.first;i+2<block.end;i+=3){
     a.fromBufferAttribute(position,index?index.getX(i):i);
     b.fromBufferAttribute(position,index?index.getX(i+1):i+1);
     c.fromBufferAttribute(position,index?index.getX(i+2):i+2);
     for(const plane of frustum.planes){
       if(plane.distanceToPoint(a)<0&&plane.distanceToPoint(b)<0&&plane.distanceToPoint(c)<0)continue triangles;
     }
     return true;
   }
   return false;
 };
 return (x:number,y:number)=>{
   const size=42;
   crop.makeScale(width/size,height/size,1).setPosition((width-2*x)/size,(2*y-height)/size,0);
   for(const {tree,mvp} of entries){
     if(!tree)continue;
     frustum.setFromProjectionMatrix(clip.multiplyMatrices(crop,mvp));
     if(overlaps(tree,tree.root))return true;
   }
   return false;
 };
}
