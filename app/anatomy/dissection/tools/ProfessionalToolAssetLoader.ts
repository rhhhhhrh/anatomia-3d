import * as THREE from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import type {SurgicalTool} from "./SurgicalTool";
import type {ProfessionalToolAssetRecord} from "./ProfessionalToolAssetManifest";
import {validateProfessionalToolAsset} from "./ProfessionalToolAssetManifest";
import {deriveToolCuttingFrame} from './ToolCuttingFrame';
export interface GltfLike{scene:THREE.Group}
export interface GltfAsyncLoader{loadAsync(path:string):Promise<GltfLike>}
export interface LoadedProfessionalToolAsset{root:THREE.Group;record:ProfessionalToolAssetRecord;anchors:Map<string,THREE.Object3D>;triangles:number;fallback:false;}
export function disposeToolAssetRoot(root:THREE.Object3D){const textures=new Set<THREE.Texture>();root.traverse(o=>{const m=o as THREE.Mesh;m.geometry?.dispose();const mats=m.material?(Array.isArray(m.material)?m.material:[m.material]):[];mats.forEach(material=>{Object.values(material).forEach(value=>{if(value instanceof THREE.Texture)textures.add(value)});material.dispose()})});textures.forEach(texture=>texture.dispose());root.removeFromParent()}
/** Replaceable GLB/GLTF loader with generation-token protection for late async resolves. */
export class ProfessionalToolAssetLoader{
 private loaded=new Set<THREE.Object3D>();private disposed=false;private generations=new WeakMap<SurgicalTool,number>();
 constructor(private loader:GltfAsyncLoader=new GLTFLoader()){}
 async load(record:ProfessionalToolAssetRecord):Promise<LoadedProfessionalToolAsset>{const issues=validateProfessionalToolAsset(record);if(issues.length||!record.path)throw new Error(`Asset blocked: ${issues.join(", ")}`);const gltf=await this.loader.loadAsync(record.path);if(this.disposed){disposeToolAssetRoot(gltf.scene);throw new DOMException("Loader disposed","AbortError")}const root=gltf.scene,anchors=new Map<string,THREE.Object3D>();let triangles=0;root.traverse(o=>{anchors.set(o.name,o);const m=o as THREE.Mesh;if(m.isMesh){m.castShadow=true;m.receiveShadow=true;const count=m.geometry.index?.count??m.geometry.getAttribute("position")?.count??0;triangles+=count/3}});if(triangles>record.triangleBudget){disposeToolAssetRoot(root);throw new Error(`Triangle budget exceeded: ${triangles}`)}return{root,record,anchors,triangles,fallback:false}}
 async upgrade(tool:SurgicalTool,record:ProfessionalToolAssetRecord){
  const generation=(this.generations.get(tool)??0)+1;this.generations.set(tool,generation);
  const loaded=await this.load(record);
  if(this.disposed||this.generations.get(tool)!==generation||!tool.root.parent){disposeToolAssetRoot(loaded.root);throw new DOMException("Stale tool asset resolve","AbortError")}
  const previous=tool.root.children.filter(child=>child.name===`PROFESSIONAL_ASSET_${record.kind.toUpperCase()}`);
  previous.forEach(root=>{this.loaded.delete(root);disposeToolAssetRoot(root)});
  const semantic=new Set([tool.tip,tool.edge,tool.jaw,tool.pivot]);tool.root.children.filter(o=>!semantic.has(o)).forEach(o=>o.visible=false);
  loaded.root.name=`PROFESSIONAL_ASSET_${record.kind.toUpperCase()}`;loaded.root.userData.assetRecordId=record.id;tool.root.add(loaded.root);tool.root.updateWorldMatrix(true,true);
  const map:Array<[string|undefined,THREE.Object3D]>=[[record.tipAnchor,tool.tip],[record.edgeAnchor,tool.edge],[record.jawAnchor,tool.jaw],[record.pivotAnchor,tool.pivot]];
  map.forEach(([name,target])=>{const source=name?loaded.anchors.get(name):null;if(source){source.getWorldPosition(target.position);tool.root.worldToLocal(target.position)}});
  const frame=deriveToolCuttingFrame(loaded.root,tool.root);
  tool.root.userData.bladeFaceNormalLocal=frame?.faceNormal??new THREE.Vector3(0,1,0);
  tool.root.userData.bladeCutDirectionLocal=frame?.cutDirection??new THREE.Vector3(0,0,1);
  tool.root.userData.professionalJoints=Object.fromEntries([...loaded.anchors].filter(([name])=>/ARM|BLADE|JAW/i.test(name)).map(([name,node])=>[name,{node,position:node.position.clone(),rotation:node.rotation.clone()}]));
  tool.root.userData.professionalAsset={id:record.id,reviewStatus:record.reviewStatus,license:record.licenseId,triangles:loaded.triangles,fallback:false};this.loaded.add(loaded.root);return loaded;
 }
 invalidate(tool:SurgicalTool){this.generations.set(tool,(this.generations.get(tool)??0)+1)}
 dispose(){if(this.disposed)return;this.disposed=true;this.generations=new WeakMap();this.loaded.forEach(disposeToolAssetRoot);this.loaded.clear()}
}
