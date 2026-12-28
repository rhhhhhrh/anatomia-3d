import * as THREE from "three";
import {ExperimentalContiguousTissueAsset} from "../ExperimentalContiguousTissueAsset";
export interface LayeredCutSample {point:THREE.Vector3;depth:number;timestamp:number;worldEdgeDirection:THREE.Vector3;edgeDirection:THREE.Vector2;halfLength:number;halfWidth:number}
export interface CandidateEdgeFootprint {worldDirection:THREE.Vector3;halfLength:number;halfWidth:number}
export interface PhysicalStroke {id:number;samples:LayeredCutSample[]}
interface LayerGeometry {surface:THREE.Mesh;original:number[];floor:THREE.Mesh;walls:THREE.Mesh;kept:THREE.BufferAttribute;depths:Float64Array;edges:{a:number;b:number;triangles:number[]}[]}
/** Synthetic cell incision: blind floors retained, through cells open only at shared boundaries. */
export class LayeredIncisionCoordinator {
  private strokes:PhysicalStroke[]=[];private active:PhysicalStroke|null=null;private serial=0;private dirty=false;private disposed=false;
  private geometry:LayerGeometry[]=[];
  private centers:THREE.Vector2[]=[];private buckets=new Map<string,number[]>();private depths=new Float64Array();
  private cellBuckets:(number[]|undefined)[]=[];private readonly emptyCell:number[]=[];
  private scanMs=0;private geometryMs=0;
  private rejectedNonUnitScaleSamples=0;
  private lastFlushTime=-Infinity;private lastRebuildMs=0;
  readonly maxStrokes=24;readonly maxSamples=400;
  constructor(readonly asset:ExperimentalContiguousTissueAsset){
    for(const surface of asset.surfaces.values()){
      const original=Array.from(surface.geometry.index!.array),material=surface.material;
      const create=(name:string,capacity:number)=>{const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(capacity*3),3));geometry.setAttribute("normal",new THREE.BufferAttribute(new Float32Array(capacity*3),3));geometry.setDrawRange(0,0);const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.frustumCulled=false;mesh.raycast=()=>{};surface.add(mesh);return mesh;};
      const edgeMap=new Map<string,{a:number;b:number;triangles:number[]}>();
      for(let i=0;i<original.length;i+=3)for(let j=0;j<3;j++){const a=original[i+j],b=original[i+(j+1)%3],key=a<b?`${a}:${b}`:`${b}:${a}`,edge=edgeMap.get(key);if(edge)edge.triangles.push(i/3);else edgeMap.set(key,{a,b,triangles:[i/3]});}
      const kept=new THREE.BufferAttribute(new Uint32Array(original),1);surface.geometry.setIndex(kept);surface.geometry.setDrawRange(0,original.length);
      this.geometry.push({surface,original,kept,depths:new Float64Array(original.length/3),edges:[...edgeMap.values()],floor:create("CONTIGUOUS_BLIND_FLOOR",original.length),walls:create("CONTIGUOUS_CUT_WALLS",original.length*6)});
    }
    const state=this.geometry[0],p=state.surface.geometry.getAttribute("position");
    for(let i=0;i<state.original.length;i+=3){const ids=state.original.slice(i,i+3),center=new THREE.Vector2(ids.reduce((n,id)=>n+p.getX(id),0)/3,ids.reduce((n,id)=>n+p.getY(id),0)/3),id=this.centers.length,key=`${Math.floor((center.x+.15)/.005)}:${Math.floor((center.y+.1)/.005)}`;this.centers.push(center);const bucket=this.buckets.get(key)??[];bucket.push(id);this.buckets.set(key,bucket);}
    this.depths=new Float64Array(this.centers.length);
    for(const [key,ids]of this.buckets){const [x,y]=key.split(":").map(Number);this.cellBuckets[x+y*60]=ids;}
  }
  /** Travel is consumed once across layers; these resistances are synthetic interaction values. */
  depthForTravel(travel:number,incidence:number,lock:number):number{
    if(![travel,incidence,lock].every(Number.isFinite))return 0;
    let remaining=Math.max(0,travel)*Math.sin(THREE.MathUtils.degToRad(THREE.MathUtils.clamp(incidence,0,90))),depth=0;
    for(const layer of this.asset.stack.layers){const threshold=.0005;remaining=Math.max(0,remaining-threshold);const local=Math.min(layer.thickness,remaining/(1+layer.resistance));depth+=local;remaining=Math.max(0,remaining-local*(1+layer.resistance));if(local<layer.thickness)break;}
    return Math.min(depth,Math.max(0,lock),this.asset.stack.totalThickness);
  }
  sample(contact:boolean,primary:boolean,worldPoint:THREE.Vector3,depth:number,timestamp:number,footprint?:CandidateEdgeFootprint):void{
    if(this.disposed)return;
    if(!contact||!primary){this.end();return;}
    if(!Number.isFinite(depth)||depth<=0){this.end();return;}
    if(footprint&&(!footprint.worldDirection.toArray().every(Number.isFinite)||![footprint.halfLength,footprint.halfWidth].every(n=>Number.isFinite(n)&&n>0&&n<=.01))){this.end();return;}
    if(footprint){const scale=this.asset.group.getWorldScale(new THREE.Vector3()),e=this.asset.group.matrixWorld.elements,orthogonal=Math.abs(e[0]*e[4]+e[1]*e[5]+e[2]*e[6])<1e-6&&Math.abs(e[0]*e[8]+e[1]*e[9]+e[2]*e[10])<1e-6&&Math.abs(e[4]*e[8]+e[5]*e[9]+e[6]*e[10])<1e-6;if(!scale.toArray().every(n=>Math.abs(n-1)<1e-6)||!orthogonal){this.rejectedNonUnitScaleSamples++;this.end();return;}}
    if(!this.active){this.active={id:++this.serial,samples:[]};this.strokes.push(this.active);if(this.strokes.length>this.maxStrokes)this.strokes.shift();}
    const local=this.asset.group.worldToLocal(worldPoint.clone());if(!local.toArray().every(Number.isFinite)||Math.abs(local.x)>.15||Math.abs(local.y)>.1){this.end();return;}local.z=0;
    const previous=this.active.samples.at(-1),distance=previous?previous.point.distanceTo(local):0;
    const inverse=this.asset.group.matrixWorld.clone().invert(),raw=footprint?.worldDirection.clone().transformDirection(inverse),direction=new THREE.Vector2(raw?.x??1,raw?.y??0);
    if(direction.lengthSq()<1e-10)direction.copy(previous?.edgeDirection??new THREE.Vector2(1,0));
    direction.normalize();if(previous&&previous.edgeDirection.dot(direction)<0)direction.negate();
    const halfLength=footprint?.halfLength??.004,baseWidth=footprint?.halfWidth??.004,targetWidth=footprint?Math.min(.0045,baseWidth+Math.min(depth,this.asset.stack.totalThickness)*.08):baseWidth,worldEdge=footprint?.worldDirection.clone().normalize()??new THREE.Vector3(1,0,0);
    if(previous&&distance<.0015&&Math.abs(depth-previous.depth)<.00001&&previous.edgeDirection.dot(direction)>.9999&&Math.abs(previous.halfLength-halfLength)<1e-8&&Math.abs(previous.halfWidth-targetWidth)<1e-8)return;
    const steps=previous?Math.max(1,Math.ceil(distance/.003)):1;
    if(previous&&previous.worldEdgeDirection.dot(worldEdge)<0)worldEdge.negate();
    for(let i=1;i<=steps&&this.active.samples.length<this.maxSamples;i++){const t=i/steps,d=Math.min(this.asset.stack.totalThickness,Math.max(0,previous?THREE.MathUtils.lerp(previous.depth,depth,t):depth));this.active.samples.push({point:previous?previous.point.clone().lerp(local,t):local.clone(),depth:d,worldEdgeDirection:previous?previous.worldEdgeDirection.clone().lerp(worldEdge,t).normalize():worldEdge.clone(),edgeDirection:previous?previous.edgeDirection.clone().lerp(direction,t).normalize():direction.clone(),halfLength:previous?THREE.MathUtils.lerp(previous.halfLength,halfLength,t):halfLength,halfWidth:previous?THREE.MathUtils.lerp(previous.halfWidth,targetWidth,t):targetWidth,timestamp:previous?THREE.MathUtils.lerp(previous.timestamp,timestamp,t):timestamp});}
    this.dirty=true;
  }
  end(){this.active=null;}
  cancel(){if(this.active)this.strokes=this.strokes.filter(stroke=>stroke!==this.active);this.active=null;this.dirty=true;this.flush();}
  undo(){this.active=null;this.strokes.pop();this.dirty=true;this.flush();}
  reset(){this.active=null;this.strokes=[];this.dirty=true;this.flush();}
  snapshot(){return{strokeCount:this.strokes.length,pointCount:this.strokes.reduce((n,s)=>n+s.samples.length,0),activeStrokeId:this.active?.id??null,dirty:this.dirty,geometryCount:this.geometry.length*2,removedTriangles:this.geometry.reduce((n,s)=>n+(s.original.length-s.surface.geometry.drawRange.count)/3,0),floorTriangles:this.geometry.reduce((n,s)=>n+s.floor.geometry.drawRange.count/3,0),wallTriangles:this.geometry.reduce((n,s)=>n+s.walls.geometry.drawRange.count/3,0)};}
  /** Called from the existing scene RAF: one coalesced rebuild, no new animation loop. */
  flush(now=Infinity):boolean{
    if(!this.dirty||this.disposed||(Number.isFinite(now)&&now-this.lastFlushTime<50))return false;
    const started=performance.now();this.dirty=false;if(Number.isFinite(now))this.lastFlushTime=now;
    // Spatial bins bound segment work to its footprint, rather than every cell × every sample.
    this.depths.fill(0);
    for(const stroke of this.strokes)for(let i=0;i<stroke.samples.length;i++){const b=stroke.samples[i],a=stroke.samples[Math.max(0,i-1)],dx=b.point.x-a.point.x,dy=b.point.y-a.point.y,length=dx*dx+dy*dy,margin=Math.max(a.halfLength,b.halfLength,a.halfWidth,b.halfWidth);
      const x0=Math.max(0,Math.floor((Math.min(a.point.x,b.point.x)-margin+.15)/.005)),x1=Math.min(59,Math.floor((Math.max(a.point.x,b.point.x)+margin+.15)/.005)),y0=Math.max(0,Math.floor((Math.min(a.point.y,b.point.y)-margin+.1)/.005)),y1=Math.min(39,Math.floor((Math.max(a.point.y,b.point.y)+margin+.1)/.005));
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const id of this.cellBuckets[x+y*60]??this.emptyCell){const center=this.centers[id],t=length?THREE.MathUtils.clamp(((center.x-a.point.x)*dx+(center.y-a.point.y)*dy)/length,0,1):1,ex=THREE.MathUtils.lerp(a.edgeDirection.x,b.edgeDirection.x,t),ey=THREE.MathUtils.lerp(a.edgeDirection.y,b.edgeDirection.y,t),norm=Math.hypot(ex,ey)||1,ux=ex/norm,uy=ey/norm,px=center.x-a.point.x-dx*t,py=center.y-a.point.y-dy*t,hl=THREE.MathUtils.lerp(a.halfLength,b.halfLength,t),hw=THREE.MathUtils.lerp(a.halfWidth,b.halfWidth,t);if(((px*ux+py*uy)/hl)**2+((-px*uy+py*ux)/hw)**2<1)this.depths[id]=Math.max(this.depths[id],THREE.MathUtils.lerp(a.depth,b.depth,t));}
    }
    this.scanMs=performance.now()-started;const geometryStarted=performance.now();
    for(let layerIndex=0;layerIndex<this.geometry.length;layerIndex++){
      const state=this.geometry[layerIndex],layer=this.asset.stack.layers[layerIndex],position=state.surface.geometry.getAttribute("position");
      const floor=state.floor.geometry.getAttribute("position") as THREE.BufferAttribute,wall=state.walls.geometry.getAttribute("position") as THREE.BufferAttribute;let floorVertices=0,wallVertices=0,keptCount=0;
      for(let i=0;i<state.original.length;i+=3){const absolute=this.depths[i/3],depth=absolute>=layer.bottom?layer.thickness:Math.max(0,Math.min(layer.thickness,absolute-layer.top));state.depths[i/3]=depth;
        for(let j=0;j<3;j++){const id=state.original[i+j];if(depth===0)state.kept.setX(keptCount++,id);else if(absolute<layer.bottom)floor.setXYZ(floorVertices++,position.getX(id),position.getY(id),-depth);}
      }
      for(const edge of state.edges){if(edge.triangles.length!==2)continue;const da=state.depths[edge.triangles[0]],db=state.depths[edge.triangles[1]];if(Math.abs(da-db)<1e-8)continue;const top=Math.min(da,db),bottom=Math.max(da,db),ax=position.getX(edge.a),ay=position.getY(edge.a),bx=position.getX(edge.b),by=position.getY(edge.b);
        wall.setXYZ(wallVertices++,ax,ay,-top);wall.setXYZ(wallVertices++,bx,by,-top);wall.setXYZ(wallVertices++,ax,ay,-bottom);
        wall.setXYZ(wallVertices++,bx,by,-top);wall.setXYZ(wallVertices++,bx,by,-bottom);wall.setXYZ(wallVertices++,ax,ay,-bottom);
      }
      state.surface.geometry.setDrawRange(0,keptCount);state.kept.clearUpdateRanges();if(keptCount){state.kept.addUpdateRange(0,keptCount);state.kept.needsUpdate=true;}
      this.finishRange(state.floor,floorVertices);this.finishRange(state.walls,wallVertices);
      state.surface.userData.layeredRemovedTriangles=(state.original.length-keptCount)/3;
    }
    this.geometryMs=performance.now()-geometryStarted;
this.lastRebuildMs=performance.now()-started;return true;
  }
  private finishRange(mesh:THREE.Mesh,count:number){
    mesh.geometry.setDrawRange(0,count);mesh.visible=count>0;
    const p=mesh.geometry.getAttribute("position") as THREE.BufferAttribute,n=mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    for(let i=0;i<count;i+=3){const ux=p.getX(i+1)-p.getX(i),uy=p.getY(i+1)-p.getY(i),uz=p.getZ(i+1)-p.getZ(i),vx=p.getX(i+2)-p.getX(i),vy=p.getY(i+2)-p.getY(i),vz=p.getZ(i+2)-p.getZ(i),nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,length=Math.hypot(nx,ny,nz)||1;for(let j=0;j<3;j++)n.setXYZ(i+j,nx/length,ny/length,nz/length);}
    p.clearUpdateRanges();n.clearUpdateRanges();if(count){p.addUpdateRange(0,count*3);n.addUpdateRange(0,count*3);p.needsUpdate=true;n.needsUpdate=true;}
  }
  dispose(){if(this.disposed)return;this.reset();this.disposed=true;for(const state of this.geometry)for(const mesh of[state.floor,state.walls]){mesh.removeFromParent();mesh.geometry.dispose();}this.geometry=[];}
  diagnostics(){return{lastRebuildMs:this.lastRebuildMs,geometryCount:this.geometry.length*2,indexReallocatedPerFlush:false,flushAdjacencyMapsAllocated:0,flushWallVectorsAllocated:0,scanMs:this.scanMs,geometryMs:this.geometryMs,rejectedNonUnitScaleSamples:this.rejectedNonUnitScaleSamples,worldMetresRequireUnitScale:true,medicalParameters:false};}
}
