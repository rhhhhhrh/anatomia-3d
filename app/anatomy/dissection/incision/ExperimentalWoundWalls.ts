import * as THREE from "three";

/** Open wound sidewalls only: not a sealed solid, soft-body solver or anatomical asset. */
export class ExperimentalWoundWalls {
  readonly mesh:THREE.Mesh;
  private buffer:THREE.BufferAttribute;
  constructor(private target:THREE.Mesh, private originalIndices:ArrayLike<number>){
    const geometry=new THREE.BufferGeometry();
    this.buffer=new THREE.BufferAttribute(new Float32Array(originalIndices.length*18),3);
    geometry.setAttribute("position",this.buffer);geometry.setDrawRange(0,0);
    this.mesh=new THREE.Mesh(geometry,target.material);
    this.mesh.name="EXPERIMENTAL_WOUND_SIDEWALLS";
    this.mesh.raycast=()=>{}; // Visual response must not become a second contact target.
    this.mesh.frustumCulled=false;target.add(this.mesh);
  }
  update(kept:number[],depthAt:(x:number,y:number)=>number):number{
    const edges=(indices:ArrayLike<number>)=>{const map=new Map<string,{a:number;b:number;count:number}>();for(let i=0;i<indices.length;i+=3)for(const [a,b]of[[indices[i],indices[i+1]],[indices[i+1],indices[i+2]],[indices[i+2],indices[i]]]){const key=a<b?`${a}:${b}`:`${b}:${a}`;const old=map.get(key);if(old)old.count++;else map.set(key,{a,b,count:1});}return map;};
    const original=edges(this.originalIndices),remaining=edges(kept),positions=this.target.geometry.getAttribute("position");let vertex=0;
    for(const [key,edge]of remaining){if(edge.count!==1||original.get(key)?.count!==2)continue;
      const a=new THREE.Vector3().fromBufferAttribute(positions,edge.a),b=new THREE.Vector3().fromBufferAttribute(positions,edge.b);
      const depth=depthAt((a.x+b.x)/2,(a.y+b.y)/2);if(!Number.isFinite(depth)||depth<=0)continue;
      // Experimental surfaces start at local Z=0; depth is absolute, not another offset.
      const lowerA=a.clone(),lowerB=b.clone();lowerA.z=Math.min(a.z,-depth);lowerB.z=Math.min(b.z,-depth);
      for(const point of[a,b,lowerA,b,lowerB,lowerA]){this.buffer.setXYZ(vertex++,point.x,point.y,point.z);}
    }
    this.buffer.needsUpdate=true;this.mesh.geometry.setDrawRange(0,vertex);this.mesh.visible=vertex>0;
    this.mesh.geometry.computeVertexNormals();return vertex/6;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();} // Material owned by target.
}
