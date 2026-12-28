import * as THREE from "three";

export interface HandPose {
  handedness: "left" | "right";
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  grip: number;
  timestamp: number;
}

export interface ToolGrip {
  toolType: "scalpel" | "forceps" | "probe" | "scissors";
  handOffset: THREE.Vector3;
  handRotation: THREE.Quaternion;
  reviewStatus: "review-required" | "reviewed";
}

export const scalpelCandidateGrip: ToolGrip = {
  toolType: "scalpel",
  // Phase 11 hand/scalpel GLBs share the same metre-scale root convention and
  // GRIP anchor, so no legacy Phase 8 proxy offset is applied.
  // One micron separates coplanar candidate surfaces without changing the
  // measured grip; it also prevents depth-fighting in the fallback renderer.
  handOffset: new THREE.Vector3(0, 0, 0.000001),
  handRotation: new THREE.Quaternion(),
  reviewStatus: "review-required",
};

export const candidateToolGrips:Record<ToolGrip["toolType"],ToolGrip>={
 scalpel:scalpelCandidateGrip,
 forceps:{toolType:"forceps",handOffset:new THREE.Vector3(-.13,-.025,0),handRotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,-Math.PI/2)),reviewStatus:"review-required"},
 probe:{toolType:"probe",handOffset:new THREE.Vector3(-.12,-.018,0),handRotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,-Math.PI/2)),reviewStatus:"review-required"},
 scissors:{toolType:"scissors",handOffset:new THREE.Vector3(-.09,-.035,0),handRotation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,-Math.PI/2)),reviewStatus:"review-required"}
};
