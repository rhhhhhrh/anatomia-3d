import * as THREE from "three";
import type {ScalpelBladeId} from "./ScalpelBladeProfiles";

export type ReviewStatus="review-required"|"reviewed";

/** Meter-scale modeling envelope. Compatibility is sourced; dimensions remain unverified candidates. */
export interface ScalpelPhysicalSpec{
 id:string;
 kind:"handle"|"blade";
 length:number;
 width:number;
 thickness:number;
 gripCenter?:number;
 tipOffset?:THREE.Vector3;
 edgeCenter?:THREE.Vector3;
 sourceUrl:string;
 sourceUse:string;
 license:string;
 reviewStatus:ReviewStatus;
}

const sourceUrl="https://www.swann-morton.com/product/123.php";
const candidate=(id:ScalpelBladeId,length:number,width:number,thickness:number,tip:[number,number,number],edge:[number,number,number]):ScalpelPhysicalSpec=>({
 id:`blade-${id}`,
 kind:"blade",
 length,width,thickness,
 tipOffset:new THREE.Vector3(...tip),
 edgeCenter:new THREE.Vector3(...edge),
 sourceUrl,
 sourceUse:"Public product page used only to verify No.3 fitment compatibility; dimensions and geometry are original ANATOMIA approximations pending instrument-expert measurement.",
 license:"Project-created CC0 candidate geometry; manufacturer page/content is not redistributed.",
 reviewStatus:"review-required",
});

export const no3HandleCandidateSpec:ScalpelPhysicalSpec={
 id:"handle-no3",
 kind:"handle",
 length:.125,
 width:.012,
 thickness:.0045,
 gripCenter:.058,
 sourceUrl,
 sourceUse:"Public product page confirms stainless-steel No.3 fitment and compatible blade designations only. Candidate dimensions require physical measurement.",
 license:"Project-created CC0 candidate geometry; no manufacturer CAD or imagery included.",
 reviewStatus:"review-required",
};

export const bladeCandidateSpecs:Record<ScalpelBladeId,ScalpelPhysicalSpec>={
 "10":candidate("10",.049,.011,.0014,[.049,0,.0007],[.033,-.006,.0007]),
 "11":candidate("11",.052,.008,.0014,[.052,-.002,.0007],[.031,-.005,.0007]),
 "15":candidate("15",.040,.010,.0014,[.040,0,.0007],[.029,-.006,.0007]),
};

export interface GripContactResult{thumb:boolean;index:boolean;middle:boolean;maxGapMeters:number;reviewStatus:ReviewStatus}

/** Verifies the three-point candidate grip without claiming anatomical or surgical validation. */
export function verifyCandidateGripContacts(points:{thumb:THREE.Vector3;index:THREE.Vector3;middle:THREE.Vector3},handleAxis:{start:THREE.Vector3;end:THREE.Vector3},tolerance=.009):GripContactResult{
 const segment=new THREE.Line3(handleAxis.start,handleAxis.end);
 const gaps=[points.thumb,points.index,points.middle].map(point=>segment.closestPointToPoint(point,true,new THREE.Vector3()).distanceTo(point));
 return{thumb:gaps[0]<=tolerance,index:gaps[1]<=tolerance,middle:gaps[2]<=tolerance,maxGapMeters:Math.max(...gaps),reviewStatus:"review-required"};
}
