import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ColorPenPreview from "../app/components/ColorPenPreview";
import { penFeedback, type PenState } from "../app/camera-color-pen/feedback";
import { ColorPenTracker } from "../app/anatomy/dissection/input/camera/ColorPenTracker";

const state: PenState = {
  hue: 0, actualHue: 0, running: true, receiverReady: true, ready: false,
  calibrated: false, armed: false, stable: 0, reason: "manual-confirm-required",
};
const feedback = (change: Partial<PenState> = {}) => penFeedback({ ...state, ...change });

test("pen panel starts idle, defaults to red and exposes only a read-only child", () => {
  const html = renderToStaticMarkup(createElement(ColorPenPreview));
  assert.match(html, /data-color-pen="true" data-authorized="false" data-phase="idle"/);
  assert.match(html, /data-actual-pen-hue="unconfirmed"/);
  assert.match(html, /<option value="0" selected="">大红色/);
  assert.equal((html.match(/<option /g) ?? []).length, 4);
  assert.match(html, /<iframe[^>]+src="\/camera-hover-child"[^>]+allow="camera &#x27;none&#x27;; microphone &#x27;none&#x27;"/);
  assert.match(html, /class="pen-monitor"[^>]+hidden=""/);
  assert.match(html, /<video muted="" playsInline=""/);
  assert.doesNotMatch(html, /data-pen-box|autoPlay/);
  const buttons = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)].map(match => [
    match[2].replace(/<[^>]*>/g, ""), match[1].includes("disabled"),
  ]);
  assert.deepEqual(buttons, [
    ["开启颜色笔摄像头", false], ["确认当前笔并校准", true], ["停止颜色笔", true],
  ]);
  assert.match(html, /不保存图像或轨迹/);
});

test("short red tip and elongated pen modes give different guidance", () => {
  assert.match(feedback({ reason: "missing-occluded-or-not-elongated" }).hint, /一小段红色/);
  for (const hue of [120, 240, 300]) {
    const tip = feedback({ hue, actualHue: hue, reason: "missing-occluded-or-not-elongated" });
    assert.match(tip.hint, /细长/);
    assert.doesNotMatch(tip.hint, /红色笔端/);
  }
  assert.equal(feedback({ reason: "ambiguous-color-components" }).phase, "ambiguous");
});

test("calibration status checks freshness and the viewport even with a full meter", () => {
  const tracker = new ColorPenTracker(true);
  const pen = { center: [0.5, 0.5] as [number, number], axis: 0, area: 100, confidence: 1, redRegion: true };
  for (let i = 1; i <= 5; i++) {
    assert.equal(tracker.update({ pen, reason: "red-region-position-only" }, 20 * i, 20 * i), null);
  }
  const reading = (now: number, receiverReady = true) => feedback({
    stable: tracker.stable, ready: tracker.canConfirm(now), armed: tracker.active, receiverReady,
  }).phase;
  assert.equal(reading(100, false), "loading");
  assert.equal(reading(400), "ready");
  assert.equal(reading(401), "stabilizing");
  assert.equal(tracker.confirm(401), false);
});

test("a calibrated loss freezes and recovers with the fifth fresh observation", () => {
  const tracker = new ColorPenTracker(true);
  const pen = { center: [0.5, 0.5] as [number, number], axis: 0, area: 100, confidence: 1, redRegion: true };
  const valid = (now: number) => tracker.update({ pen, reason: "red-region-position-only" }, now, now);
  const phase = (now: number) => feedback({
    calibrated: true, armed: tracker.active, ready: tracker.canConfirm(now), stable: tracker.stable, reason: tracker.reason,
  }).phase;
  for (let i = 1; i <= 5; i++) valid(i * 20);
  assert.ok(tracker.confirm(100));
  assert.equal(phase(100), "active");
  tracker.update({ pen: null, reason: "missing-occluded-or-not-elongated" }, 120, 120);
  assert.equal(phase(120), "recovering");
  for (let i = 7; i <= 10; i++) {
    assert.equal(valid(20 * i), null);
    assert.equal(phase(20 * i), "recovering");
  }
  assert.ok(valid(220));
  assert.equal(phase(220), "active");
});

test("passive video faults require Stop even after the worker forgets its hue", () => {
  for (const actualHue of [0, null]) {
    const message = feedback({ actualHue, reason: "跟踪已暂停，刀具已禁用" });
    assert.equal(message.phase, "fault");
    assert.match(message.hint, /停止颜色笔.*开启摄像头.*重新校准/);
  }
  assert.equal(feedback({ running: false, reason: "失焦安全停止" }).phase, "stopped");
  assert.match(feedback({ running: false, reason: "权限/摄像头失败：NotAllowedError" }).title, /权限/);
  assert.match(feedback({ running: false, reason: "权限/摄像头失败：NotFoundError" }).title, /未找到/);
});
