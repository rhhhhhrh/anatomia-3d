export type DissectionTool="select"|"rotate"|"pan"|"zoom"|"probe"|"peel"|"hide"|"isolate"|"opacity"|"standardClip"|"freeClip";
export interface DissectionSession {id:string;speciesId:string;startedAt:string;activeTool:DissectionTool;}
export function createDissectionSession(speciesId:string,startedAt=new Date().toISOString()):DissectionSession{return{id:`${speciesId}-session`,speciesId,startedAt,activeTool:"select"};}
export class DissectionToolController { private active:DissectionTool="select";setTool(tool:DissectionTool){this.active=tool;}getTool(){return this.active;} }
