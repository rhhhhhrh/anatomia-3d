/** Cooperative inference priority, never an unbounded render suspension. */
export class CameraRenderBudget {
  private lastRender = -Infinity;
  readonly maximumPauseMs = 120;
  shouldRender(now: number, computeBusy: boolean, cameraActive=computeBusy): boolean {
    if (!cameraActive || now - this.lastRender >= (computeBusy?this.maximumPauseMs:66)) {
      this.lastRender = now;
      return true;
    }
    return false;
  }
}
