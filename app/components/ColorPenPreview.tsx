"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../atlas/Icon";
import { CameraCaptureSession } from "../anatomy/dissection/input/camera/CameraCaptureSession";
import { COLOR_PROTOCOL, ConfiguredPenWorker, penColorName } from "../anatomy/dissection/input/camera/ColorPenConfiguration";
import { ColorPenTracker } from "../anatomy/dissection/input/camera/ColorPenTracker";
import { sampleColorPenFrame } from "../anatomy/dissection/input/camera/ColorPenSampling";
import { parseHoverChildSignal, type HoverBridgeMessage } from "../anatomy/dissection/input/camera/HoverBridgeProtocol";
import { penFeedback } from "../camera-color-pen/feedback";

const colors = new Map([[0, "#ff5e60"], [300, "#f577e6"], [120, "#6add76"], [240, "#628dfa"]]);

/** The camera can only send image-plane poses to the read-only hover viewport. */
export default function ColorPenPreview() {
  const video = useRef<HTMLVideoElement>(null);
  const child = useRef<HTMLIFrameElement>(null);
  const capture = useRef<CameraCaptureSession | null>(null);
  const tracker = useRef(new ColorPenTracker(true));
  const state = useRef({ receiver: "", session: "", generation: 0, epoch: 0, sequence: 0, running: false, disposed: false });
  const lastBox = useRef(-Infinity);
  const [bounds, setBounds] = useState<[number, number, number, number] | null>(null);
  const [aspect, setAspect] = useState<number | null>(null);
  const [dockLeft, setDockLeft] = useState(false);
  const [actualHue, setActualHue] = useState<number | null>(null);
  const [hue, setHue] = useState(0);
  const [running, setRunning] = useState(false);
  const [reason, setReason] = useState("");
  const [stable, setStable] = useState(0);
  const [armed, setArmed] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [ready, setReady] = useState(false);
  const [receiverReady, setReceiverReady] = useState(false);

  const send = useCallback((kind: HoverBridgeMessage["kind"], extra: object = {}) => {
    const s = state.current;
    if (s.receiver && s.session) child.current?.contentWindow?.postMessage({
      v: 1, kind, receiverId: s.receiver, sessionId: s.session, sessionGeneration: s.generation,
      authorizationEpoch: s.epoch, sequence: s.sequence, ...extra,
    }, location.origin);
  }, []);

  // Loss preserves the calibration in the tracker. Ending the session clears it.
  const clear = useCallback((why: string, forget: boolean) => {
    send("clear");
    if (forget) {
      tracker.current.forget(why);
      setCalibrated(false);
    } else tracker.current.revoke(why);
    setBounds(null);
    setArmed(false);
    setStable(0);
    setReady(false);
    setReason(why);
  }, [send]);

  const stop = useCallback((why = "已停止") => {
    const s = state.current;
    if (!s.running && !capture.current) return;
    s.running = false;
    clear(why, true);
    // Invalidate callbacks before dispose, including a late permission result.
    s.session = "";
    capture.current?.dispose();
    capture.current = null;
    setRunning(false);
    setActualHue(null);
    setAspect(null);
  }, [clear]);

  const requestReceiver = useCallback(() => {
    child.current?.contentWindow?.postMessage({ v: 1, kind: "hover-parent-ready" }, location.origin);
  }, []);

  useEffect(() => {
    const s = state.current;
    s.disposed = false;
    const message = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== child.current?.contentWindow) return;
      const signal = parseHoverChildSignal(e.data);
      if (!signal) return;
      if (signal.kind === "hover-child-ready") {
        if (s.receiver === signal.receiverId) return;
        if (s.running) clear("预览就绪，请校准", true);
        s.receiver = signal.receiverId;
        s.generation++;
        s.epoch = 0;
        s.sequence = 0;
        setReceiverReady(true);
        send("reset");
      } else if (s.running && signal.receiverId === s.receiver && signal.sessionId === s.session
        && signal.sessionGeneration === s.generation && signal.authorizationEpoch === s.epoch) {
        clear(signal.reason, false);
      }
    };
    const timer = setInterval(() => {
      if (!s.running) return;
      const now = performance.now(), wasActive = tracker.current.active;
      tracker.current.expire(now);
      setStable(Math.min(tracker.current.stable, 5));
      setReady(tracker.current.canConfirm(now));
      if (now - lastBox.current > 300) setBounds(null);
      if (wasActive && !tracker.current.active) clear("stale-frame", false);
    }, 50);
    const blur = () => stop("失焦安全停止");
    const hidden = () => { if (document.hidden) stop("后台安全停止"); };
    const leave = () => stop("页面退出");
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") stop("Esc 安全停止"); };
    window.addEventListener("message", message);
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    requestReceiver();
    return () => {
      s.disposed = true;
      clearInterval(timer);
      window.removeEventListener("message", message);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
      leave();
    };
  }, [clear, requestReceiver, send, stop]);

  const authorize = () => {
    state.current.epoch++;
    state.current.sequence = 0;
    send("authorize", { poseMode: "color-pen" });
    setArmed(true);
  };
  const confirm = () => {
    if (!state.current.running || !state.current.receiver || !capture.current?.hasStream) return;
    if (!tracker.current.confirm(performance.now())) {
      clear("stale-frame", true);
      return;
    }
    setCalibrated(true);
    authorize();
  };

  const start = async () => {
    const s = state.current;
    if (s.running || s.disposed || !video.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.crypto?.randomUUID) {
      setReason("unavailable");
      return;
    }
    const id = crypto.randomUUID();
    s.running = true;
    s.session = id;
    s.generation++;
    s.epoch = 0;
    s.sequence = 0;
    tracker.current = new ColorPenTracker(true);
    setRunning(true);
    setReason("pending");
    send("reset");

    const current = () => s.session === id && !s.disposed;
    const session = new CameraCaptureSession({
      previewPassiveOnTrackingFault: true,
      getStream: () => navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
      }),
      createWorker: () => {
        const worker = new Worker(new URL("../anatomy/dissection/input/camera/ColorPenWorker.ts", import.meta.url));
        return new ConfiguredPenWorker(worker, { protocol: COLOR_PROTOCOL, session: id, hue }, value => {
          if (current()) setActualHue(value);
        });
      },
      bitmap: sampleColorPenFrame,
      now: () => performance.now(),
    }, frame => {
      if (!s.running || !current()) return;
      const wasActive = tracker.current.active;
      const sample = tracker.current.update(frame.penDetection ?? { pen: null, reason: "missing-color-result" },
        frame.timestamp, performance.now());
      if (wasActive && !tracker.current.active) clear(tracker.current.reason, false);
      const fresh = performance.now() - frame.timestamp <= 300;
      setBounds(fresh ? (frame.penDetection?.pen?.bounds ?? null) : null);
      lastBox.current = frame.timestamp;
      // Auto-recovery is only possible after this session's explicit confirmation.
      if (!wasActive && tracker.current.active) authorize();
      setStable(Math.min(tracker.current.stable, 5));
      setReady(tracker.current.canConfirm(performance.now()));
      setReason(tracker.current.reason);
      if (sample) {
        s.sequence++;
        send("sample", {
          capturedAt: performance.timeOrigin + sample.timestamp,
          pointer: sample.pointer, relativeQuaternion: sample.relativeQuaternion,
        });
      }
    }, why => {
      if (current()) setReason(why);
    }, why => {
      if (!current()) return;
      clear(why, true);
      // Faulted passive video still needs the Stop control. A disconnected
      // device has already released its stream and can be opened again.
      if (!session.hasStream) {
        s.running = false;
        capture.current = null;
        setRunning(false);
        setActualHue(null);
        setAspect(null);
      }
    });
    capture.current = session;
    await session.start(video.current);
    if (!session.hasStream && current()) {
      s.running = false;
      capture.current = null;
      setRunning(false);
    }
  };

  const updateAspect = () => {
    const element = video.current;
    if (state.current.running && element?.srcObject && element.videoWidth && element.videoHeight) {
      setAspect(element.videoWidth / element.videoHeight);
      setReason(previous => previous.startsWith("请求摄像头") ? "starting" : previous);
    }
  };
  const { phase, title, hint } = penFeedback({
    hue, actualHue, running, receiverReady, ready, armed, calibrated, stable, reason,
  });
  const showVideo = running && aspect !== null;
  const canConfirm = running && ready && receiverReady;
  const red = hue === 0;

  return (
    <section className="pen-workspace" aria-label="颜色笔跟随" data-color-pen data-authorized={armed}
      data-phase={phase} style={{ "--pen-ink": colors.get(hue) } as CSSProperties}>
      <div className="pen-stage">
        <div className="pen-stage-head">
          <h2><Icon name="cube" size={19} />刀具预览</h2>
          <span className="pen-mode">仅悬空 · 不切割</span>
          {showVideo && <button type="button" className="pen-dock" onClick={() => setDockLeft(left => !left)}
            aria-label={dockLeft ? "将摄像头小窗移至右侧" : "将摄像头小窗移至左侧"}>
            <Icon name="arrow" size={15} style={{ transform: dockLeft ? undefined : "rotate(180deg)" }} />
            小窗换边
          </button>}
        </div>
        <div className="pen-viewport">
          <iframe ref={child} title="红笔跟随预览" src="/camera-hover-child" onLoad={requestReceiver}
            tabIndex={-1} allow="camera 'none'; microphone 'none'" />
          <div className="pen-monitor" data-dock={dockLeft ? "left" : "right"} hidden={!showVideo}
            style={{ "--pen-aspect": aspect ?? 1 } as CSSProperties}>
            <video ref={video} muted playsInline onLoadedMetadata={updateAspect} onResize={updateAspect}
              aria-label="本机摄像头画面" />
            {bounds && <div data-pen-box data-bounds={JSON.stringify(bounds)} style={{
              left: bounds[0] * 100 + "%", top: bounds[1] * 100 + "%",
              width: bounds[2] * 100 + "%", height: bounds[3] * 100 + "%",
            }} />}
          </div>
        </div>
        <div className="pen-readout">
          <div role="status" aria-atomic="true" id="pen-status">
            <h3><i />{title}</h3>
            <p>{hint}</p>
          </div>
          <div className="pen-progress" role="progressbar" aria-label="稳定帧数"
            aria-valuenow={stable} aria-valuemin={0} aria-valuemax={5}>
            <span>稳定 <b>{stable}/5</b></span>
            <div aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <i key={n} data-filled={n <= stable} />)}</div>
          </div>
        </div>
      </div>

      <aside className="pen-panel" aria-label="红笔设置">
        <div className="pen-panel-head">
          <h2><Icon name="sliders" />跟随设置</h2>
          <span data-actual-pen-hue={actualHue ?? "unconfirmed"}>
            {actualHue === null ? (running ? (phase === "fault" ? "识别暂停" : "等待识别") : "未连接")
              : <>实际识别颜色 · {penColorName(actualHue)}</>}
          </span>
        </div>
        <label className="pen-choice">
          笔的颜色
          <span>
            <i />
            <select aria-label="笔的颜色" aria-describedby="pen-tip" disabled={running} value={hue}
              onChange={e => setHue(Number(e.target.value))}>
              {Array.from(colors.keys(), value => <option key={value} value={value}>{penColorName(value)}</option>)}
            </select>
            <Icon name="down" size={15} />
          </span>
        </label>

        <div className="pen-tip" id="pen-tip">
          <PenDiagram red={red} />
          <div>
            <h3>{red ? "露出红色笔端" : "露出完整笔身"}</h3>
            <p>{red ? "一小段红色就够了。刀具跟随红色区域移动，朝向保持不变。"
              : "请用细长的" + penColorName(hue) + "笔。刀具跟随笔身在平面上移动、转向。"}</p>
          </div>
        </div>
        <div className="pen-actions">
          <button type="button" className="pen-start" disabled={running} onClick={() => void start()}>
            <Icon name="play" size={17} />开启颜色笔摄像头
          </button>
          <button type="button" className="pen-confirm" disabled={!canConfirm} onClick={confirm} aria-describedby="pen-status">
            <Icon name="locate" size={17} />确认当前笔并校准
          </button>
          <button type="button" className="pen-stop" disabled={!running} onClick={() => stop()}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <rect x="2" y="2" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>停止颜色笔
          </button>
        </div>
        <p className="pen-guide">{running
          ? <>按 <kbd>Esc</kbd> 或切换窗口会停止摄像头。更换笔色前请先停止。</>
          : <>等绿框稳定 5 帧，确认框住的是自己的笔，再点击校准。</>}</p>

        <details className="pen-help">
          <summary><Icon name="help" size={16} />识别和恢复跟随<Icon name="down" size={15} /></summary>
          <p>{red
            ? "背景中有多块红色时，优先跟随靠近上次位置的色块，否则选择最大的一块。"
            : "避免同色背景，笔身应完整入镜。识别到多支同色笔时，刀具会暂停跟随。"}
            颜色无法证明目标身份，局部遮挡也可能被误认。</p>
          <p>目标丢失会冻结刀具。校准过的笔重新稳定 5 帧后会自动恢复。过期画面不能用于校准。</p>
          <p>超过 500 毫秒没有新结果会暂停跟踪，视频可能仍在播放。请先点击“停止颜色笔”，再开启摄像头并重新校准。</p>
        </details>
        <p className="pen-privacy"><Icon name="info" size={15} />仅在本机处理，不录制、不上传，不保存图像或轨迹。</p>
      </aside>
    </section>
  );
}

function PenDiagram({ red }: { red: boolean }) {
  return (
    <svg className="pen-diagram" viewBox="0 0 162 74" fill="none" aria-hidden="true">
      <g transform="rotate(-19 81 37)">
        <path d="M25 37 40 31h86a6 6 0 0 1 0 12H40Z" fill={red ? "#a8bdd0" : "var(--pen-ink)"} />
        <path d="M25 37 40 31v12Z" fill="#597184" />
        <path d="M19 37 30 34v6Z" fill="var(--pen-ink)" />
        <path d="M40 31h21v12H40Z" fill="var(--pen-ink)" />
        <path d="M65 31h3v12h-3ZM110 31h3v12h-3Z" fill="#263e52" />
        <path d="M44 33.5h80" stroke="#fff" strokeOpacity=".36" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M121 31v-3H94" stroke="#bfd1e2" strokeWidth="2" strokeLinecap="round" />
      </g>
      <path d={red ? "M24 32H14v10m0 14v10h10m31 0h10V56m0-14V32H55"
        : "M22 6H12v10m0 42v10h10m110 0h10V58m0-42V6h-10"}
        stroke="var(--pen-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
