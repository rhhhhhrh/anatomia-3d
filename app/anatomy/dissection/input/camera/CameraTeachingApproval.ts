/** Real-hand acceptance is a release gate, never inferred from a gesture or UI click. */
export const cameraTeachingApproval=Object.freeze({realRightHandHoverVerified:false,explicitTeachingCutApproved:false,reviewId:null as string|null});
export const isCameraTeachingApproved=()=>cameraTeachingApproval.realRightHandHoverVerified&&cameraTeachingApproval.explicitTeachingCutApproved&&!!cameraTeachingApproval.reviewId;
