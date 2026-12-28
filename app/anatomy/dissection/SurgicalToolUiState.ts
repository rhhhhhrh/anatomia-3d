import type {ScalpelInteractionSnapshot} from "./RealScalpelInteractionController";
/** Only current controller snapshots select tools; late older events are ignored. */
export function surgicalToolUiState(previous:ScalpelInteractionSnapshot,next:ScalpelInteractionSnapshot){
 if((next.sequence??0)<(previous.sequence??0))return previous;
 return next;
}
export function activeSurgicalTool(snapshot:ScalpelInteractionSnapshot){
 return snapshot.enabled&&!snapshot.disposed?snapshot.toolType??null:null;
}
