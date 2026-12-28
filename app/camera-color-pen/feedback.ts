import { penColorName } from "../anatomy/dissection/input/camera/ColorPenConfiguration";

export type PenState = {
  hue: number;
  actualHue: number | null;
  running: boolean;
  receiverReady: boolean;
  ready: boolean;
  armed: boolean;
  calibrated: boolean;
  stable: number;
  reason: string;
};

export function penFeedback(state: PenState) {
  const { hue, reason, running, actualHue, armed, calibrated, stable, ready, receiverReady } = state;
  const target = hue === 0 ? "红色笔端" : penColorName(hue) + "笔身";
  if (!running) {
    if (!reason) return { phase: "idle", title: "摄像头未开启", hint: "先选笔的颜色，再开启摄像头。" };
    if (reason === "已停止" || reason.endsWith("安全停止")) {
      return { phase: "stopped", title: reason, hint: "摄像头已关闭，再次开启后需重新校准。" };
    }
    if (reason.startsWith("权限/摄像头失败")) {
      if (/NotAllowed|Permission|SecurityError/i.test(reason)) {
        return { phase: "error", title: "未获得摄像头权限", hint: "允许此网站使用摄像头后，再点击开启。" };
      }
      if (reason.includes("NotFound")) {
        return { phase: "error", title: "未找到摄像头", hint: "检查摄像头是否已连接，再点击开启。" };
      }
      return { phase: "error", title: "无法开启摄像头", hint: "请检查设备连接和权限，关闭占用摄像头的应用后再试。" };
    }
    if (reason === "unavailable") {
      return { phase: "error", title: "当前页面无法使用摄像头", hint: "请用支持摄像头的浏览器，通过 HTTPS 或本机地址打开。" };
    }
    if (reason === "摄像头已结束") {
      return { phase: "error", title: "摄像头连接已中断", hint: "检查设备连接，再开启摄像头并重新校准。" };
    }
    return { phase: "error", title: "识别已停止", hint: "请重新开启摄像头，等画面稳定后再校准。" };
  }
  // The capture watchdog can stop all recognition while leaving a passive feed.
  if (reason.startsWith("跟踪已暂停")) {
    return { phase: "fault", title: "跟踪已暂停", hint: "视频可能仍在播放。请先停止颜色笔，再开启摄像头并重新校准。" };
  }
  if (actualHue === null) {
    return reason.startsWith("请求摄像头") || reason === "pending"
      ? { phase: "permission", title: "等待摄像头授权", hint: "在浏览器中允许使用摄像头，只请求视频权限。" }
      : { phase: "starting", title: "正在准备识别", hint: "请将" + target + "移入画面。" };
  }
  if (armed) return {
    phase: "active", title: "正在跟随",
    hint: hue === 0 ? "移动红色笔端，刀具会跟随位置并保持朝向。" : "缓慢平移或转动笔身，观察刀具在平面上的变化。",
  };
  if (calibrated) {
    const hint = reason === "target-area-changed-reconfirm"
      ? "请恢复校准时的距离，或停止后重新开启并校准。"
      : reason === "ambiguous-color-components"
        ? "请让画面中只剩一支同色笔，稳定后会自动恢复。"
        : "将" + target + "移回画面，稳定 5 帧后自动恢复。";
    return { phase: "recovering", title: "刀具已冻结", hint };
  }
  if (ready) return receiverReady
    ? { phase: "ready", title: "可以校准", hint: "确认绿框圈住了" + target + "，再点击校准。" }
    : { phase: "loading", title: "等待刀具就绪", hint: "目标已稳定，预览就绪后即可校准。" };
  if (reason === "ambiguous-color-components") {
    return { phase: "ambiguous", title: "检测到多个目标", hint: "请移开同色物品，只保留一支笔。" };
  }
  if (stable > 0 || reason.includes("300毫秒") || reason === "stale-frame") {
    return { phase: "stabilizing", title: "等待稳定画面", hint: "请保持" + target + "清晰可见，稳定 5 帧后即可校准。" };
  }
  return { phase: "searching", title: "正在寻找" + target, hint: hue === 0
    ? "露出一小段红色即可，移开背景中的红色物品。"
    : "将细长的" + target + "完整放进画面，避免遮挡。" };
}
