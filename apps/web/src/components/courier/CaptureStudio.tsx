'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { toPersianDigits } from '@barrow/types';
import { compressImage } from '@/lib/courier/kyc-compress';

gsap.registerPlugin(useGSAP);

export type CaptureFacing = 'user' | 'environment';
export type CaptureShape = 'rect' | 'circle' | 'video';

export type CaptureStep = {
  id: string;
  title: string;
  hint: string;
  shape: CaptureShape;
  facing: CaptureFacing;
  script?: string;
};

type Phase = 'live' | 'review';

const MIN_VIDEO_MS = 10_000;
const MAX_VIDEO_MS = 15_000;
const SQUARE_PX = 720;
const VIDEO_FPS = 24;
const VIDEO_BPS = 1_800_000;
const AUDIO_BPS = 96_000;

export function CaptureStudio({
  open,
  steps,
  onClose,
  onComplete,
}: {
  open: boolean;
  steps: CaptureStep[];
  onClose: () => void;
  onComplete: (files: Record<string, Blob>) => void;
}) {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('live');
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const filesRef = useRef<Record<string, Blob>>({});
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const recRafRef = useRef(0);
  const recCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recExtraTracksRef = useRef<MediaStreamTrack[]>([]);
  const recStartedAtRef = useRef(0);

  const step = steps[index];

  const stopTicker = () => {
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const stopRecLoop = () => {
    if (recRafRef.current) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = 0;
    }
    recCanvasRef.current?.remove();
    recCanvasRef.current = null;
    recExtraTracksRef.current.forEach((t) => t.stop());
    recExtraTracksRef.current = [];
  };

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    stopRecLoop();
  }, []);

  const startCamera = useCallback(async (facing: CaptureFacing, withAudio: boolean) => {
    stopStream();
    setError('');
    const tryConstraints = async (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
    const square = withAudio;
    let stream: MediaStream;
    try {
      stream = await tryConstraints({
        audio: withAudio,
        video: square
          ? {
              facingMode: { ideal: facing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, min: 15 },
            }
          : { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch {
      stream = await tryConstraints({ audio: withAudio, video: true });
    }
    streamRef.current = stream;
    const el = videoRef.current;
    if (el) {
      el.srcObject = stream;
      el.muted = true;
      el.playsInline = true;
      await el.play().catch(() => undefined);
    }
  }, [stopStream]);

  useEffect(() => {
    if (!open || !step) return;
    setPhase('live');
    setPreview(null);
    setBlob(null);
    setRecording(false);
    setElapsed(0);
    setError('');
    void startCamera(step.facing, step.shape === 'video').catch(() => {
      setError('دسترسی به دوربین داده نشد. لطفاً مجوز دوربین را در مرورگر فعال کنید.');
    });
    return () => {
      stopTicker();
      recorderRef.current?.stop();
    };
  }, [open, step, startCamera]);

  useEffect(() => {
    if (!open) {
      stopStream();
      stopTicker();
      setIndex(0);
      filesRef.current = {};
      setPhase('live');
      setPreview(null);
      setBlob(null);
    }
  }, [open, stopStream]);

  useEffect(() => {
    if (phase !== 'live') return;
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    el.muted = true;
    el.playsInline = true;
    void el.play().catch(() => undefined);
  }, [phase, index]);

  useGSAP(
    () => {
      if (!open || !overlayRef.current || !sheetRef.current) return;
      gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' });
      gsap.fromTo(
        sheetRef.current,
        { y: 28, scale: 0.985, opacity: 0 },
        { y: 0, scale: 1, opacity: 1, duration: 0.4, ease: 'power3.out' },
      );
    },
    { dependencies: [open] },
  );

  useGSAP(
    () => {
      if (!open || !stageRef.current) return;
      gsap.fromTo(
        stageRef.current,
        { autoAlpha: 0, x: 18 },
        { autoAlpha: 1, x: 0, duration: 0.36, ease: 'power3.out' },
      );
    },
    { dependencies: [open, index, phase] },
  );

  const capturePhoto = async () => {
    const video = videoRef.current;
    const viewport = viewportRef.current;
    const frame = frameRef.current;
    if (!video || !viewport || video.videoWidth === 0) return;
    setBusy(true);
    try {
      const snapped = cropFromOverlay(video, viewport, frame, step?.shape === 'circle');
      const raw = await canvasToBlob(snapped);
      const maxEdge = step?.shape === 'circle' ? 720 : 1400;
      const file = await compressImage(raw, maxEdge);
      setBlob(file);
      setPreview(URL.createObjectURL(file));
      setPhase('review');
    } catch {
      setError('ثبت تصویر ناموفق بود. دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  };

  const startRecording = () => {
    const stream = streamRef.current;
    const video = videoRef.current;
    const viewport = viewportRef.current;
    if (!stream || !video || recording) return;
    if (!video.videoWidth || !video.videoHeight) {
      setError('دوربین هنوز آماده نیست. یک لحظه صبر کنید و دوباره بزنید.');
      return;
    }
    setError('');
    stopRecLoop();

    const canvas = document.createElement('canvas');
    canvas.width = SQUARE_PX;
    canvas.height = SQUARE_PX;
    canvas.className = 'bx-cam-rec-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    (viewport ?? document.body).appendChild(canvas);
    recCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) {
      canvas.remove();
      recCanvasRef.current = null;
      setError('ضبط ویدیو در این مرورگر پشتیبانی نمی‌شود.');
      return;
    }

    let recStream: MediaStream;
    try {
      recStream = canvas.captureStream(VIDEO_FPS);
    } catch {
      recStream = new MediaStream();
    }
    if (recStream.getVideoTracks().length === 0) {
      for (const track of stream.getVideoTracks()) {
        const cloned = track.clone();
        recStream.addTrack(cloned);
        recExtraTracksRef.current.push(cloned);
      }
    }

    for (const track of stream.getAudioTracks()) {
      if (recStream.getAudioTracks().some((existing) => existing.id === track.id)) continue;
      const cloned = track.clone();
      recStream.addTrack(cloned);
      recExtraTracksRef.current.push(cloned);
    }

    const canvasTrack = recStream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
    const paint = () => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw && vh) {
        const side = Math.min(vw, vh);
        const sx = (vw - side) / 2;
        const sy = (vh - side) / 2;
        ctx.drawImage(video, sx, sy, side, side, 0, 0, SQUARE_PX, SQUARE_PX);
        canvasTrack.requestFrame?.();
      }
      recRafRef.current = requestAnimationFrame(paint);
    };
    paint();

    const mime = pickRecorderMime();
    const options: MediaRecorderOptions = {
      videoBitsPerSecond: VIDEO_BPS,
      audioBitsPerSecond: AUDIO_BPS,
    };
    if (mime) options.mimeType = mime;
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(recStream, options);
    } catch {
      rec = new MediaRecorder(recStream);
    }
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      stopTicker();
      stopRecLoop();
      setRecording(false);
      const type = rec.mimeType || 'video/webm';
      const file = new Blob(chunksRef.current, { type });
      const recordedMs = Math.max(0, Date.now() - recStartedAtRef.current);
      const minBytes = Math.max(120_000, Math.floor(recordedMs * 12));
      if (!file.size || (recordedMs >= MIN_VIDEO_MS && file.size < minBytes)) {
        setError('ویدیو کامل ضبط نشد. دوباره تلاش کنید.');
        setPhase('live');
        return;
      }
      setBlob(file);
      setPreview(URL.createObjectURL(file));
      setPhase('review');
    };
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
    setElapsed(0);
    recStartedAtRef.current = Date.now();
    tickRef.current = window.setInterval(() => {
      const ms = Date.now() - recStartedAtRef.current;
      setElapsed(ms);
      if (ms >= MAX_VIDEO_MS && rec.state === 'recording') {
        flushRecorder(rec);
      }
    }, 80);
  };

  const stopRecording = () => {
    if (!recording || elapsed < MIN_VIDEO_MS) return;
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    flushRecorder(rec);
  };

  const confirmStep = () => {
    if (!blob || !step) return;
    filesRef.current[step.id] = blob;
    const next = index + 1;
    if (next >= steps.length) {
      onComplete({ ...filesRef.current });
      onClose();
      return;
    }
    setIndex(next);
  };

  if (!open || typeof document === 'undefined' || !step) return null;

  const progress = Math.min(1, elapsed / MAX_VIDEO_MS);
  const canStop = elapsed >= MIN_VIDEO_MS;
  const secs = Math.max(0, Math.ceil((MAX_VIDEO_MS - elapsed) / 1000));
  const squareView = step.shape === 'video' || step.shape === 'circle';

  return createPortal(
    <div ref={overlayRef} className="bx-cam-ov" dir="rtl">
      <div ref={sheetRef} className="bx-cam-sheet">
        <header className="bx-cam-head">
          <div>
            <div className="bx-cam-kicker">
              گام {toPersianDigits(String(index + 1))} از {toPersianDigits(String(steps.length))}
            </div>
            <h2>{step.title}</h2>
          </div>
          <button type="button" className="bx-cam-x" onClick={onClose} aria-label="بستن">×</button>
        </header>

        <div className="bx-cam-dots">
          {steps.map((s, i) => (
            <span key={s.id} className={`bx-cam-dot${i === index ? ' is-on' : ''}${i < index ? ' is-done' : ''}`} />
          ))}
        </div>

        {error ? <div className="bx-cam-err">{error}</div> : null}

        <div ref={stageRef} className="bx-cam-stage">
          <div ref={viewportRef} className={`bx-cam-view is-${step.shape}${squareView ? ' is-square' : ''}`}>
            {phase === 'review' && preview ? (
              step.shape === 'video' ? (
                <video className="bx-cam-media" src={preview} controls playsInline />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="bx-cam-media" src={preview} alt="" />
              )
            ) : (
              <video ref={videoRef} className="bx-cam-media" autoPlay playsInline muted />
            )}
            {phase === 'live' ? (
              <>
                <div
                  ref={frameRef}
                  className={`bx-cam-frame is-${step.shape}${recording ? ' is-rec' : ''}`}
                />
                {step.shape === 'rect' ? <div className="bx-cam-brackets" aria-hidden /> : null}
                {step.shape === 'circle' ? <div className="bx-cam-ring" aria-hidden /> : null}
                {recording ? (
                  <div className="bx-cam-recpulse">REC {toPersianDigits(String(Math.min(15, Math.floor(elapsed / 1000))))}ث</div>
                ) : null}
                {step.script ? (
                  <div className="bx-cam-script-ov">
                    <span>این متن را با صدای واضح بخوانید</span>
                    {step.script}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <p className="bx-cam-hint">{step.hint}</p>

        <div className="bx-cam-actions">
          {phase === 'review' ? (
            <>
              <button type="button" className="bx-cam-btn ghost" onClick={() => {
                setPhase('live');
                setPreview(null);
                setBlob(null);
                setElapsed(0);
              }}>
                گرفتن دوباره
              </button>
              <button type="button" className="bx-cam-btn primary" onClick={confirmStep}>
                تایید و ادامه
              </button>
            </>
          ) : step.shape === 'video' ? (
            recording ? (
              <button type="button" className="bx-cam-shutter is-rec" onClick={stopRecording} disabled={!canStop}>
                <svg className="bx-cam-ring-svg" viewBox="0 0 72 72">
                  <circle cx="36" cy="36" r="32" />
                  <circle cx="36" cy="36" r="32" style={{ strokeDashoffset: 201 * (1 - progress) }} />
                </svg>
                <span>{canStop ? 'پایان ضبط' : `${toPersianDigits(String(secs))} ثانیه`}</span>
              </button>
            ) : (
              <button type="button" className="bx-cam-shutter" onClick={startRecording}>
                شروع ضبط مربعی
              </button>
            )
          ) : (
            <button type="button" className="bx-cam-shutter" onClick={capturePhoto} disabled={busy}>
              {busy ? 'در حال فشرده‌سازی…' : 'ثبت تصویر'}
            </button>
          )}
        </div>
      </div>
      <style>{captureCss}</style>
    </div>,
    document.body,
  );
}

function flushRecorder(rec: MediaRecorder) {
  try {
    rec.requestData();
  } catch {
    /* some browsers flush only on stop */
  }
  rec.stop();
}

function pickRecorderMime() {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c));
}

function cropFromOverlay(
  video: HTMLVideoElement,
  viewport: HTMLElement,
  frame: HTMLElement | null,
  circle: boolean,
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const vr = video.getBoundingClientRect();
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const drawnW = vw * scale;
  const drawnH = vh * scale;
  const dx = (vr.width - drawnW) / 2;
  const dy = (vr.height - drawnH) / 2;

  const fr = frame ? frame.getBoundingClientRect() : viewport.getBoundingClientRect();
  let sx = (fr.left - vr.left - dx) / scale;
  let sy = (fr.top - vr.top - dy) / scale;
  let sw = fr.width / scale;
  let sh = fr.height / scale;
  if (circle) {
    const side = Math.min(sw, sh);
    sx += (sw - side) / 2;
    sy += (sh - side) / 2;
    sw = side;
    sh = side;
  }
  sx = Math.max(0, sx);
  sy = Math.max(0, sy);
  sw = Math.min(vw - sx, sw);
  sh = Math.min(vh - sy, sh);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw));
  canvas.height = Math.max(1, Math.round(sh));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.9);
  });
}

const captureCss = `
  .bx-cam-ov {
    position: fixed; inset: 0; z-index: 90;
    background: color-mix(in srgb, #07141f 78%, transparent);
    backdrop-filter: blur(10px);
    display: flex; align-items: stretch; justify-content: center;
  }
  .bx-cam-sheet {
    width: min(430px, 100%);
    height: 100dvh;
    max-height: 100dvh;
    overflow: hidden;
    display: flex; flex-direction: column;
    background: linear-gradient(180deg, #0b2233 0%, #12354d 100%);
    color: #e8f4fc;
    padding: calc(10px + env(safe-area-inset-top, 0px)) 12px calc(12px + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
  }
  .bx-cam-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-shrink: 0; }
  .bx-cam-kicker { font-size: .64rem; font-weight: 800; color: #72c6f4; letter-spacing: .06em; }
  .bx-cam-head h2 { margin: 2px 0 0; font-size: .98rem; font-weight: 900; line-height: 1.25; }
  .bx-cam-x {
    width: 36px; height: 36px; border: none; border-radius: 12px; cursor: pointer;
    background: rgba(255,255,255,.08); color: #e8f4fc; font-size: 1.3rem; flex-shrink: 0;
  }
  .bx-cam-dots { display: flex; gap: 6px; margin: 8px 0 8px; flex-shrink: 0; }
  .bx-cam-dot { width: 8px; height: 8px; border-radius: 99px; background: rgba(255,255,255,.22); }
  .bx-cam-dot.is-on { width: 22px; background: #72c6f4; transition: width .35s cubic-bezier(.22,1,.36,1); }
  .bx-cam-dot.is-done { background: #4A7C59; }
  .bx-cam-err {
    background: rgba(160,69,69,.18); color: #ffd4d4; border-radius: 12px;
    padding: 7px 10px; font-size: .74rem; font-weight: 700; margin-bottom: 8px; flex-shrink: 0;
  }
  .bx-cam-stage {
    flex: 1 1 auto; min-height: 0; display: grid; place-items: center;
  }
  .bx-cam-view {
    position: relative; overflow: hidden; background: #041018;
    border-radius: 22px; isolation: isolate; width: 100%; height: 100%;
  }
  .bx-cam-view.is-square {
    width: min(100%, 100%);
    height: auto;
    aspect-ratio: 1 / 1;
    max-height: 100%;
  }
  .bx-cam-media { width: 100%; height: 100%; object-fit: cover; display: block; }
  .bx-cam-rec-canvas {
    position: absolute; inset: 0; width: 100%; height: 100%;
    opacity: 0.04; pointer-events: none; z-index: 1;
  }
  .bx-cam-frame {
    position: absolute; pointer-events: none; z-index: 2;
    box-shadow: 0 0 0 999px rgba(4,16,24,.55);
    border: 2px solid rgba(114,198,244,.9);
  }
  .bx-cam-frame.is-rect {
    left: 7%; right: 7%; top: 18%; height: 38%;
    border-radius: 16px;
  }
  .bx-cam-frame.is-circle {
    width: 72%; aspect-ratio: 1; height: auto;
    left: 14%; top: 14%;
    border-radius: 50%;
  }
  .bx-cam-frame.is-video {
    inset: 0; border-radius: 22px; border-width: 0;
    box-shadow: none;
  }
  .bx-cam-frame.is-rec { border-color: #ff6b6b; }
  .bx-cam-brackets {
    position: absolute; inset: 16% 5% 42% 5%; pointer-events: none; z-index: 3;
    background:
      linear-gradient(#72c6f4,#72c6f4) top left / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top left / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top right / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top right / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom left / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom left / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom right / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom right / 3px 22px no-repeat;
  }
  .bx-cam-ring {
    position: absolute; left: 10%; top: 10%; width: 80%; aspect-ratio: 1;
    border-radius: 50%; border: 1px dashed rgba(232,244,252,.35); pointer-events: none; z-index: 3;
  }
  .bx-cam-recpulse {
    position: absolute; top: 10px; left: 10px; z-index: 4;
    background: #c44545; color: #fff; font-size: .68rem; font-weight: 800;
    padding: 4px 8px; border-radius: 999px;
  }
  .bx-cam-script-ov {
    position: absolute; inset-inline: 10px; bottom: 10px; z-index: 4;
    padding: 8px 10px; border-radius: 14px;
    background: color-mix(in srgb, #07141f 72%, transparent);
    backdrop-filter: blur(8px);
    font-size: .74rem; font-weight: 800; line-height: 1.55; color: #e8f4fc;
    max-height: 38%; overflow: hidden;
  }
  .bx-cam-script-ov span {
    display: block; font-size: .62rem; font-weight: 700; color: #72c6f4; margin-bottom: 3px;
  }
  .bx-cam-hint {
    margin: 8px 2px 0; font-size: .72rem; line-height: 1.4; color: rgba(232,244,252,.78);
    flex-shrink: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .bx-cam-actions { display: flex; gap: 8px; margin-top: 10px; flex-shrink: 0; }
  .bx-cam-btn {
    flex: 1; border: none; border-radius: 14px; padding: 12px 10px; cursor: pointer;
    font-family: inherit; font-weight: 800; font-size: .84rem;
  }
  .bx-cam-btn.primary { background: #1677bb; color: #f8fcff; }
  .bx-cam-btn.ghost { background: rgba(255,255,255,.08); color: #e8f4fc; }
  .bx-cam-shutter {
    width: 100%; border: none; border-radius: 18px; padding: 13px 12px;
    background: #1677bb; color: #f8fcff; font-family: inherit; font-weight: 900;
    font-size: .92rem; cursor: pointer; position: relative;
    box-shadow: 0 12px 28px rgba(22,119,187,.35);
  }
  .bx-cam-shutter:disabled { opacity: .55; cursor: not-allowed; box-shadow: none; }
  .bx-cam-shutter.is-rec { background: #c44545; box-shadow: 0 12px 28px rgba(196,69,69,.35); }
  .bx-cam-ring-svg {
    position: absolute; left: 12px; top: 50%; transform: translateY(-50%) rotate(-90deg);
    width: 28px; height: 28px;
  }
  .bx-cam-ring-svg circle {
    fill: none; stroke: rgba(255,255,255,.25); stroke-width: 4;
  }
  .bx-cam-ring-svg circle:last-child {
    stroke: #fff; stroke-dasharray: 201; stroke-linecap: round;
    transition: stroke-dashoffset .08s linear;
  }
`;
