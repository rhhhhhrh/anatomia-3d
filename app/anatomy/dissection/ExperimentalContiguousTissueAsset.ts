import * as THREE from "three";
import {ExperimentalLayerStack,type ExperimentalLayerType} from "./layers/ExperimentalLayerStack";
import type {RegisteredStructure} from "../types";

/** Separate v2 fixture: adjacent slabs with explicit thickness, not a medical model. */
export class ExperimentalContiguousTissueAsset {
  readonly group=new THREE.Group();
  readonly surfaces=new Map<ExperimentalLayerType,THREE.Mesh>();
  readonly contactProxy=new THREE.Mesh(new THREE.PlaneGeometry(.3,.2),new THREE.MeshBasicMaterial({visible:false}));
  readonly metadata={id:"experimental-contiguous-v2",source:"ANATOMIA synthetic fixture",license:"Project-created experimental asset",reviewStatus:"review-required",assetLevel:"candidate",units:"metres",medicalParameters:false};
  private disposed=false;
  constructor(readonly stack=new ExperimentalLayerStack()){
    this.group.name="EXPERIMENTAL_CONTIGUOUS_V2";
    this.contactProxy.name="CONTIGUOUS_ORIGINAL_CONTACT_REFERENCE";this.contactProxy.userData.tissueType="skin";this.group.add(this.contactProxy);
    const colors={skin:0xc98c72,fat:0xe6c85f,muscle:0x9f3442};
    for(const layer of stack.layers){
      const material=new THREE.MeshPhysicalMaterial({color:colors[layer.id],roughness:.5,side:THREE.DoubleSide});
      const surface=new THREE.Mesh(new THREE.PlaneGeometry(.3,.2,60,40),material);
      surface.position.z=-layer.top;surface.name=`CONTIGUOUS_${layer.id.toUpperCase()}_SURFACE`;
      Object.assign(surface.userData,{experimentalTissue:true,tissueType:layer.id,layerTop:layer.top,layerBottom:layer.bottom,maxCutDepth:layer.thickness,cutResistance:layer.resistance,medicalParameters:false});
      this.surfaces.set(layer.id,surface);this.group.add(surface);
      // Four real side faces connect the exact shared boundaries; not overlapping boxes.
      for(const side of[-1,1]){
        const x=new THREE.Mesh(new THREE.PlaneGeometry(layer.thickness,.2),material);x.rotation.y=side*Math.PI/2;x.position.set(side*.15,0,-(layer.top+layer.bottom)/2);x.name=`${layer.id}_SIDE_X_${side}`;x.raycast=()=>{};this.group.add(x);
        const y=new THREE.Mesh(new THREE.PlaneGeometry(.3,layer.thickness),material);y.rotation.x=-side*Math.PI/2;y.position.set(0,side*.1,-(layer.top+layer.bottom)/2);y.name=`${layer.id}_SIDE_Y_${side}`;y.raycast=()=>{};this.group.add(y);
      }
    }
    const bottomLayer=stack.layers.at(-1)!;
    const bottom=new THREE.Mesh(new THREE.PlaneGeometry(.3,.2),this.surfaces.get(bottomLayer.id)!.material);bottom.rotation.y=Math.PI;bottom.position.z=-stack.totalThickness;bottom.name="CONTIGUOUS_BOTTOM";bottom.raycast=()=>{};this.group.add(bottom);
  }
  structures():RegisteredStructure[]{const mesh=this.contactProxy;return[{id:"experimental:contiguous-v2",nameZh:"连续三层合成实验组织",nameEn:"Synthetic contiguous tissue v2",system:"skin",layer:1,side:"unknown",description:"合成厚度与阻力，非医学组织资产",location:"独立实验台",relations:[],nodeName:mesh.name,meshes:[mesh],object3D:mesh,originalMaterial:mesh.material,originalPosition:mesh.position.clone(),originalScale:mesh.scale.clone(),originalQuaternion:mesh.quaternion.clone(),initialVisible:true,modelSource:this.metadata.source,modelId:this.metadata.id,isPlaceholder:true,assetLevel:"candidate",license:this.metadata.license,capabilities:{selectable:true,hideable:false,isolatable:false,opacityAdjustable:false,peelable:false,standardClipping:false,freeClipping:false},loadingState:"loaded",visibilityState:{systemEnabled:true,layerVisible:true,manuallyHidden:false,sideVisible:true,isolated:false,isolationAffected:false,loaded:true,selected:false,hiddenReason:null}}];}
  dispose(){if(this.disposed)return;this.disposed=true;const materials=new Set<THREE.Material>();this.group.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);}});materials.forEach(material=>material.dispose());this.group.removeFromParent();}
}
