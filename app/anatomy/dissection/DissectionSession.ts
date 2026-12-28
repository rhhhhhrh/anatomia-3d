import type { MedicalAnnotation } from "../interaction/AnnotationManager";
import { CutManager } from "./cutting/CutManager";
import type { CutEvent } from "./cutting/CutEvent";
import type { SurgicalToolType } from "./tools/SurgicalTool";
import type { TissueState } from "./tissue/TissueStateManager";
import type { VesselDamage } from "./damage/VesselDamageManager";

export type SimulationOperation={id:string;type:"tool-change"|"cut"|"marker"|"tissue-change"|"vessel-damage"|"grab";timestamp:string;payload:unknown};
export class SimulationDissectionSession {
  readonly id:string; readonly startedAt:string; readonly cuts=new CutManager();
  private tool:SurgicalToolType="probe"; private operations:SimulationOperation[]=[]; private markers:MedicalAnnotation[]=[];
  constructor(public readonly speciesId:string,now=new Date().toISOString()){this.id=`${speciesId}-simulation-${now}`;this.startedAt=now;}
  selectTool(tool:SurgicalToolType){this.tool=tool;this.record("tool-change",tool);}
  currentTool(){return this.tool;}
  recordCut(event:CutEvent){this.record("cut",event);}
  recordTissueChange(state:TissueState){this.record("tissue-change",state);}
  recordVesselDamage(damage:VesselDamage){this.record("vessel-damage",damage);}
  recordGrab(payload:unknown){this.record("grab",payload);}
  addMarker(marker:MedicalAnnotation){if(marker.speciesId!==this.speciesId)throw new Error("Marker species mismatch");this.markers.push(marker);this.record("marker",marker.id);}
  history(){return[...this.operations];} cutHistory(){return this.cuts.history();} markerHistory(){return[...this.markers];}
  undo(){const operation=this.operations.pop()??null;if(!operation)return null;if(operation.type==="cut")this.cuts.undo();if(operation.type==="marker")this.markers.pop();if(operation.type==="tool-change"){const prior=[...this.operations].reverse().find(item=>item.type==="tool-change");this.tool=(prior?.payload as SurgicalToolType)??"probe";}return operation;}
  reset(){this.operations=[];this.markers=[];this.cuts.clear();this.tool="probe";}
  private record(type:SimulationOperation["type"],payload:unknown){this.operations.push({id:`operation-${this.operations.length+1}`,type,timestamp:new Date().toISOString(),payload});}
}
