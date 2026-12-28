import * as THREE from "three";
import { anatomicalPlaneAxes } from "../data/coordinateSystem";
import type { ClippingMode, ClippingState, Vector3Tuple } from "./clippingTypes";

export type Box3Tuple = { min: Vector3Tuple; max: Vector3Tuple };
export type PlaneTuple = { normal: Vector3Tuple; constant: number };
const axisIndex = { x: 0, y: 1, z: 2 } as const;

export function isFiniteBounds(box: THREE.Box3): boolean {
  return !box.isEmpty() && [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].every(Number.isFinite);
}

export function serializeBounds(box: THREE.Box3): Box3Tuple | null {
  return isFiniteBounds(box) ? { min: box.min.toArray() as Vector3Tuple, max: box.max.toArray() as Vector3Tuple } : null;
}

export function normalForMode(mode: Exclude<ClippingMode, "none" | "free">): THREE.Vector3 {
  const axis = anatomicalPlaneAxes[mode];
  return new THREE.Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0);
}

export function normalizedToWorld(mode: Exclude<ClippingMode, "none" | "free">, value: number, box: THREE.Box3): number | null {
  if (!isFiniteBounds(box)) return null;
  const index = axisIndex[anatomicalPlaneAxes[mode]];
  const t = (THREE.MathUtils.clamp(value, -1, 1) + 1) / 2;
  return THREE.MathUtils.lerp(box.min.getComponent(index), box.max.getComponent(index), t);
}

export function createPlane(state: ClippingState, box: THREE.Box3): THREE.Plane | null {
  if (!state.enabled || state.mode === "none") return null;
  let normal: THREE.Vector3;
  let point: THREE.Vector3;
  if (state.mode === "free") {
    normal = new THREE.Vector3(...state.freePlaneNormal);
    point = new THREE.Vector3(...state.freePlanePoint);
    if (!normal.toArray().every(Number.isFinite) || normal.lengthSq() < 1e-12 || !point.toArray().every(Number.isFinite)) return null;
    normal.normalize();
  } else {
    const coordinate = normalizedToWorld(state.mode, state.normalizedPosition, box);
    if (coordinate === null) return null;
    normal = normalForMode(state.mode);
    point = box.getCenter(new THREE.Vector3());
    point.setComponent(axisIndex[anatomicalPlaneAxes[state.mode]], coordinate);
  }
  if (state.invert) normal.negate();
  return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
}

export function serializePlane(plane: THREE.Plane | null): PlaneTuple | null {
  return plane ? { normal: plane.normal.toArray() as Vector3Tuple, constant: plane.constant } : null;
}

export function restorePlane(value: PlaneTuple): THREE.Plane | null {
  const normal = new THREE.Vector3(...value.normal);
  if (!normal.toArray().every(Number.isFinite) || normal.lengthSq() < 1e-12 || !Number.isFinite(value.constant)) return null;
  const length = normal.length();
  return new THREE.Plane(normal.normalize(), value.constant / length);
}

export function isIntersectionVisibleUnderClipping(point: THREE.Vector3, planes: readonly THREE.Plane[], epsilon = 1e-5): boolean {
  return planes.every((plane) => plane.distanceToPoint(point) >= -epsilon);
}
