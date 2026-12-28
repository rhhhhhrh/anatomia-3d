import type {ToolCollisionEvent} from "./ToolCollision";import type {TissueProperty} from "../tissue/TissueProperty";
export interface TissueContact extends ToolCollisionEvent{tissue:TissueProperty;resistance:number;}
export function calculateTissueContact(event:ToolCollisionEvent,tissue:TissueProperty,speed:number,contactArea:number):TissueContact{const safeSpeed=Math.max(0,speed),safeArea=Math.max(0,contactArea),resistance=tissue.cutResistance*(1+safeSpeed)*Math.max(.05,safeArea);return{...event,tissue,resistance};}
