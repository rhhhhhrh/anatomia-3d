import type { SpeciesId } from "./SpeciesManifest";
export interface SpeciesState { activeSpeciesId:SpeciesId; switchCount:number; notice:string|null; }
export class SpeciesStateController { private state:SpeciesState={activeSpeciesId:"human",switchCount:0,notice:null};snapshot():SpeciesState{return{...this.state}};select(id:SpeciesId,loadable:boolean):SpeciesState{this.state=loadable?{activeSpeciesId:id,switchCount:this.state.switchCount+1,notice:null}:{...this.state,notice:"该物种当前没有授权明确的可靠模型"};return this.snapshot();} }
