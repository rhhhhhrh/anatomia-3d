export interface CameraTerminalDiagnostics{currentSessionPhase:string;lastWorkerStage:string;stoppedPhase?:string;results:number;messages:number;}
export interface CameraTerminalRecord{readonly runId:string;readonly reason:string;readonly phase:string;readonly lastWorkerStage:string;readonly results:number;readonly messages:number;}
/** First terminal evidence is immutable; cleanup is idempotent and independent of evidence. */
export class CameraTerminationLog{
 private runId='';private record:CameraTerminalRecord|null=null;private cleaned=false;
 begin(runId:string){this.runId=runId;this.record=null;this.cleaned=false;}
 finish(reason:string,d:CameraTerminalDiagnostics){if(this.record)return this.record;this.record=Object.freeze({runId:this.runId,reason,phase:d.currentSessionPhase==='requesting'?'requesting':d.stoppedPhase||d.currentSessionPhase,lastWorkerStage:d.lastWorkerStage,results:d.results,messages:d.messages});return this.record;}
 cleanupOnce(release:()=>void){if(this.cleaned)return;this.cleaned=true;release();}
 get current(){return this.record;}
}
