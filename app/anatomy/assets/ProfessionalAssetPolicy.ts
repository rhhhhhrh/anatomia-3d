import type {AnatomySystemId,ModelAssetLevel,RegisteredStructure} from "../types";
export type ProfessionalAssetQuality=ModelAssetLevel;
export interface ProfessionalAssetReview{quality:ProfessionalAssetQuality;ready:boolean;issues:string[];}
const supported=new Set<AnatomySystemId>(["skin","superficialMuscles","deepMuscles","skeleton","organs","heart","arteries","veins","nervous"]);
export function reviewProfessionalStructure(structure:RegisteredStructure):ProfessionalAssetReview{const issues:string[]=[];if(!supported.has(structure.system))issues.push("系统尚未进入专业资产接入序列");if(!structure.id)issues.push("缺少稳定 Structure ID");if(!structure.meshes.length)issues.push("没有独立 Mesh");if(structure.side==="unknown")issues.push("左右侧或中线信息未确认");if(!structure.license)issues.push("缺少授权记录");if(!structure.modelSource)issues.push("缺少来源记录");const quality=structure.assetLevel??(structure.isPlaceholder?"placeholder":"candidate");return{quality,ready:issues.length===0&&quality!=="placeholder",issues};}
