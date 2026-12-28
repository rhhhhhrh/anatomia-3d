import type { RegisteredStructure } from "../../types";
import { MeasurementTool } from "./MeasurementTool";
import type { PrintPreparationResult } from "../types";
export class PrintPreparationMode{constructor(private measurement=new MeasurementTool()){}analyze(structure:RegisteredStructure):PrintPreparationResult|null{const measured=this.measurement.measure(structure);if(!measured)return null;const issues:string[]=[];if(structure.isPlaceholder)issues.push("占位模型不能作为正式打印资源");if(structure.meshes.length===0)issues.push("结构没有可导出的网格");const nonPositive=[measured.width,measured.height,measured.depth].some(value=>value<=0);if(nonPositive)issues.push("BoundingBox 存在零尺寸，可能不是封闭实体");return{...measured,printable:issues.length===0,issues,exportFormat:"STL",exportReady:issues.length===0};}}
