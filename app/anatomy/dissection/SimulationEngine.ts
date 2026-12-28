import * as THREE from "three";
import type { RegisteredStructure } from "../types";
import { ToolController } from "./tools/ToolController";
import { ToolCollision,type ToolCollisionEvent } from "./collision/ToolCollision";
import { calculateTissueContact } from "./collision/TissueCollision";
import { getTissueProperty,tissueTypeForSystem } from "./tissue/TissueProperty";
import { TissueStateManager } from "./tissue/TissueStateManager";
import { TissueMaterialManager } from "./tissue/TissueMaterialManager";
import { VesselDamageManager } from "./damage/VesselDamageManager";
import { ForcepsGrabController } from "./grab/ForcepsGrabController";
import { CutVisualization } from "./cutting/CutVisualization";
import { SimulationDissectionSession } from "./DissectionSession";

export class SimulationEngine {
  readonly tools:ToolController; readonly visualization=new CutVisualization(); readonly session:SimulationDissectionSession;
  readonly tissueStates=new TissueStateManager(); readonly materials=new TissueMaterialManager(); readonly vesselDamage=new VesselDamageManager(); readonly forceps=new ForcepsGrabController();
  private collision=new ToolCollision(); private activePath:string|null=null; private lastContact:ToolCollisionEvent|null=null; private lastPosition=new THREE.Vector3(); private detachInputObserver:(()=>void)|null=null; private structuresProvider:()=>readonly RegisteredStructure[]=()=>[];
  constructor(private scene:THREE.Scene,public readonly speciesId:string){this.tools=new ToolController(scene);this.session=new SimulationDissectionSession(speciesId);scene.add(this.visualization.group);}
  selectTool(type:"scalpel"|"forceps"|"probe"|"scissors"){this.tools.select(type);this.session.selectTool(type);}
  bindInteraction(structures:()=>readonly RegisteredStructure[]){this.structuresProvider=structures;this.tissueStates.register(structures());this.detachInputObserver?.();this.detachInputObserver=this.tools.onInput(state=>{const available=structures();this.tissueStates.register(available);const contact=this.detect(available),speed=state.position.distanceTo(this.lastPosition);this.lastPosition.copy(state.position);if(state.active&&contact&&this.tools.current().type==="scalpel"){if(!this.activePath)this.beginCut(contact,state.pressure||.5);else this.extendCut(contact.point,state.pressure||.5);this.lastContact=contact;return;}if(!state.active&&this.activePath&&this.lastContact)this.finishCut(this.lastContact,speed,.1);if(!contact&&this.activePath){this.session.cuts.cancel(this.activePath);this.activePath=null;}this.lastContact=contact;});return()=>{this.detachInputObserver?.();this.detachInputObserver=null;};}
  detect(structures:readonly RegisteredStructure[]){return this.collision.detect(this.tools.current(),structures);}
  beginCut(event:ToolCollisionEvent,pressure=.5){if(this.tools.current().type!=="scalpel")return null;const tissue=getTissueProperty(tissueTypeForSystem(event.system as RegisteredStructure["system"]));if(tissue.tissueType==="bone"||tissue.tissueType==="unknown")return null;const path=this.session.cuts.start(event.toolId,event.targetId,tissue.tissueType,event.point,pressure);this.activePath=path.id;return path;}
  extendCut(point:[number,number,number],pressure=.5){if(!this.activePath)return false;const added=this.session.cuts.append(this.activePath,point,pressure),path=this.session.cuts.allPaths().find(x=>x.id===this.activePath);if(added&&path)this.visualization.update(path);return added;}
  finishCut(event:ToolCollisionEvent,speed=.1,area=.1){if(!this.activePath)return null;const tissue=getTissueProperty(tissueTypeForSystem(event.system as RegisteredStructure["system"])),contact=calculateTissueContact(event,tissue,speed,area),cut=this.session.cuts.finish(this.activePath,contact);this.activePath=null;if(!cut)return null;this.session.recordCut(cut);const structures=this.structuresProvider();this.tissueStates.register(structures);const state=this.tissueStates.applyCut(cut.targetId,cut.id,cut.depth);const target=structures.find(item=>item.id===cut.targetId);if(state){this.session.recordTissueChange(state);if(target)this.materials.apply(target,state.state);}const damage=this.vesselDamage.apply(cut,tissue.tissueType==="vessel");if(damage)this.session.recordVesselDamage(damage);return cut;}
  grab(structure:RegisteredStructure|null){if(this.tools.current().type!=="forceps")return null;const event=this.forceps.grab(structure);if(event)this.session.recordGrab(event);return event;}
  moveGrab(position:THREE.Vector3,alpha=.35){return this.forceps.move(position,alpha);}
  releaseGrab(restore=false){const event=this.forceps.release(restore);if(event)this.session.recordGrab(event);return event;}
  undo(){const operation=this.session.undo();if(!operation)return null;if(operation.type==="tissue-change"){const state=this.tissueStates.undo();const target=this.structuresProvider().find(item=>item.id===state?.structureId);if(target&&state)this.materials.apply(target,state.state);}if(operation.type==="vessel-damage")this.vesselDamage.undo();if(operation.type==="grab")this.forceps.undo();const latestCancelled=this.session.cuts.allPaths().findLast(path=>path.state==="cancelled");if(latestCancelled)this.visualization.remove(latestCancelled.id);return operation;}
  reset(){this.session.reset();this.tissueStates.reset();this.vesselDamage.reset();this.forceps.dispose();this.visualization.dispose();this.materials.restoreAll(this.structuresProvider());}
  dispose(){this.detachInputObserver?.();this.forceps.dispose();this.materials.dispose(this.structuresProvider());this.visualization.dispose();this.scene.remove(this.visualization.group);this.tools.dispose();}
}
