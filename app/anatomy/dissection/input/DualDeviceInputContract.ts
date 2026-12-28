import { Quaternion, Vector3 } from "three";

export type DeviceSide = "left" | "right";
/** Transport-neutral contract, not a hardware SDK or position tracker. */
export interface DeviceSample {
  deviceId: string;
  timestamp: number;
  orientation: Quaternion;
  position?: Vector3;
  trigger: boolean;
}
export interface DevicePose extends DeviceSample { calibrated: boolean; connected: boolean }

/** Orientation-only samples retain the last explicit position; never integrate IMU drift. */
export class DualDeviceInputContract {
  private disposed = false;
  private slots = new Map<DeviceSide, DevicePose>();
  private baselines = new Map<DeviceSide, Quaternion>();
  constructor(private readonly timeoutMs = 500) {}
  receive(side: DeviceSide, sample: DeviceSample): boolean {
    if (this.disposed) return false;
    const previous = this.slots.get(side);
    if (!sample.deviceId || !Number.isFinite(sample.timestamp) ||
      !sample.orientation.toArray().every(Number.isFinite) || sample.orientation.lengthSq() < 1e-12 ||
      (sample.position && !sample.position.toArray().every(Number.isFinite)) ||
      (previous && previous.deviceId === sample.deviceId && sample.timestamp <= previous.timestamp)) return false;
    if (previous && previous.deviceId !== sample.deviceId) this.baselines.delete(side);
    const baseline = this.baselines.get(side);
    const orientation = sample.orientation.clone().normalize();
    if (baseline) orientation.premultiply(baseline.clone().invert());
    this.slots.set(side, { ...sample, orientation, position: sample.position?.clone() ?? (previous?.deviceId===sample.deviceId?previous.position?.clone():undefined), calibrated: !!baseline, connected: true });
    return true;
  }
  calibrate(side: DeviceSide, rawOrientation: Quaternion): boolean {
    if (this.disposed || !this.slots.has(side) || !rawOrientation.toArray().every(Number.isFinite) || rawOrientation.lengthSq() < 1e-12) return false;
    const nextBaseline=rawOrientation.clone().normalize();
    const pose=this.slots.get(side)!;
    const oldBaseline=this.baselines.get(side);
    const rawCurrent=pose.orientation.clone();
    if(oldBaseline) rawCurrent.premultiply(oldBaseline);
    this.baselines.set(side,nextBaseline);
    pose.orientation.copy(rawCurrent.premultiply(nextBaseline.clone().invert()).normalize());
    pose.calibrated=true;
    return true;
  }
  read(side: DeviceSide, now: number): DevicePose | undefined {
    const pose = this.slots.get(side);
    if (!pose) return undefined;
    const connected = pose.connected && now >= pose.timestamp && now - pose.timestamp <= this.timeoutMs;
    return { ...pose, orientation: pose.orientation.clone(), position: pose.position?.clone(), connected, trigger: connected && pose.trigger };
  }
  disconnect(side: DeviceSide): void { const pose = this.slots.get(side); if (pose) { pose.connected = false; pose.trigger = false; } }
  dispose(): void { this.disposed=true; this.slots.clear(); this.baselines.clear(); }
}
