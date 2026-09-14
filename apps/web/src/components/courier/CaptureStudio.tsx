'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { toPersianDigits } from '@barrow/types';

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

  const step = steps[index];

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const stopTicker = () => {
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const startCamera = useCallback(async (facing: CaptureFacing, withAudio: boolean) => {
    stopStream();
    setError('');
    const tryConstraints = async (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
    let stream: MediaStream;
    try {
      stream = await tryConstraints({
        audio: withAudio,
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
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
      gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.24, ease: 'power2.out' });
      gsap.fromTo(
        sheetRef.current,
        { y: 36, scale: 0.97, opacity: 0 },
        { y: 0, scale: 1, opacity: 1, duration: 0.42, ease: 'power3.out' },
      );
    },
    { dependencies: [open] },
  );

  const capturePhoto = async () => {
    const video = videoRef.current;
    const viewport = viewportRef.current;
    const frame = frameRef.current;
    if (!video || !viewport || video.videoWidth === 0) return;
    setBusy(true);
    try {
      const snapped = cropFromOverlay(video, viewport, frame, step?.shape === 'circle');
      const file = await canvasToBlob(snapped);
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
    if (!stream || recording) return;
    const mime = pickRecorderMime();
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      stopTicker();
      setRecording(false);
      const type = rec.mimeType || 'video/webm';
      const file = new Blob(chunksRef.current, { type });
      setBlob(file);
      setPreview(URL.createObjectURL(file));
      setPhase('review');
    };
    recorderRef.current = rec;
    rec.start(200);
    setRecording(true);
    setElapsed(0);
    const started = Date.now();
    tickRef.current = window.setInterval(() => {
      const ms = Date.now() - started;
      setElapsed(ms);
      if (ms >= MAX_VIDEO_MS) {
        rec.stop();
      }
    }, 80);
  };

  const stopRecording = () => {
    if (!recording || elapsed < MIN_VIDEO_MS) return;
    recorderRef.current?.stop();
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

        <div ref={viewportRef} className={`bx-cam-view is-${step.shape}`}>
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
            </>
          ) : null}
        </div>

        <p className="bx-cam-hint">{step.hint}</p>
        {step.script ? (
          <blockquote className="bx-cam-script">
            <span>این متن را با صدای واضح بخوانید</span>
            {step.script}
          </blockquote>
        ) : null}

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
                شروع ضبط
              </button>
            )
          ) : (
            <button type="button" className="bx-cam-shutter" onClick={capturePhoto} disabled={busy}>
              {busy ? 'در حال ثبت…' : 'ثبت تصویر'}
            </button>
          )}
        </div>
      </div>
      <style>{captureCss}</style>
    </div>,
    document.body,
  );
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
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.92);
  });
}

const captureCss = `
  .bx-cam-ov {
    position: fixed; inset: 0; z-index: 90;
    background: color-mix(in srgb, #07141f 72%, transparent);
    backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    padding: 12px;
  }
  .bx-cam-sheet {
    width: min(430px, 100%);
    max-height: 100dvh;
    overflow: auto;
    background: linear-gradient(180deg, #0b2233 0%, #12354d 100%);
    color: #e8f4fc;
    border-radius: 28px;
    padding: 14px 14px 18px;
    border: 1px solid color-mix(in srgb, #72c6f4 28%, transparent);
    box-shadow: 0 28px 70px rgba(7,20,31,.45);
  }
  .bx-cam-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .bx-cam-kicker { font-size: .68rem; font-weight: 800; color: #72c6f4; letter-spacing: .06em; }
  .bx-cam-head h2 { margin: 4px 0 0; font-size: 1.05rem; font-weight: 900; }
  .bx-cam-x {
    width: 36px; height: 36px; border: none; border-radius: 12px; cursor: pointer;
    background: rgba(255,255,255,.08); color: #e8f4fc; font-size: 1.3rem;
  }
  .bx-cam-dots { display: flex; gap: 6px; margin: 10px 0 12px; }
  .bx-cam-dot { width: 8px; height: 8px; border-radius: 99px; background: rgba(255,255,255,.22); }
  .bx-cam-dot.is-on { width: 22px; background: #72c6f4; }
  .bx-cam-dot.is-done { background: #4A7C59; }
  .bx-cam-err {
    background: rgba(160,69,69,.18); color: #ffd4d4; border-radius: 12px;
    padding: 8px 10px; font-size: .78rem; font-weight: 700; margin-bottom: 10px;
  }
  .bx-cam-view {
    position: relative; overflow: hidden; background: #041018;
    border-radius: 22px; aspect-ratio: 3/4; isolation: isolate;
  }
  .bx-cam-view.is-rect { aspect-ratio: 3/4; }
  .bx-cam-view.is-circle, .bx-cam-view.is-video { aspect-ratio: 3/4; }
  .bx-cam-media { width: 100%; height: 100%; object-fit: cover; display: block; }
  .bx-cam-frame {
    position: absolute; pointer-events: none; z-index: 2;
    box-shadow: 0 0 0 999px rgba(4,16,24,.55);
    border: 2px solid rgba(114,198,244,.9);
  }
  .bx-cam-frame.is-rect {
    left: 8%; right: 8%; top: 22%; height: 36%;
    border-radius: 16px;
    animation: bxCamPulse 2.4s ease-in-out infinite;
  }
  .bx-cam-frame.is-circle {
    width: 72%; aspect-ratio: 1; height: auto;
    left: 14%; top: 16%;
    border-radius: 50%;
    animation: bxCamPulse 2.4s ease-in-out infinite;
  }
  .bx-cam-frame.is-video {
    width: 78%; aspect-ratio: 1; left: 11%; top: 12%;
    border-radius: 50%;
  }
  .bx-cam-frame.is-rec { border-color: #ff6b6b; }
  @keyframes bxCamPulse {
    0%, 100% { box-shadow: 0 0 0 999px rgba(4,16,24,.55), 0 0 0 0 rgba(114,198,244,.35); }
    50% { box-shadow: 0 0 0 999px rgba(4,16,24,.55), 0 0 0 10px rgba(114,198,244,0); }
  }
  .bx-cam-brackets {
    position: absolute; inset: 20% 6% 40% 6%; pointer-events: none; z-index: 3;
    background:
      linear-gradient(#72c6f4,#72c6f4) top left / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top left / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top right / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) top right / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom left / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom left / 3px 22px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom right / 22px 3px no-repeat,
      linear-gradient(#72c6f4,#72c6f4) bottom right / 3px 22px no-repeat;
    animation: bxCamBrackets 1.8s ease-in-out infinite;
  }
  @keyframes bxCamBrackets {
    0%, 100% { opacity: .55; transform: scale(.98); }
    50% { opacity: 1; transform: scale(1); }
  }
  .bx-cam-ring {
    position: absolute; left: 10%; top: 12%; width: 80%; aspect-ratio: 1;
    border-radius: 50%; border: 1px dashed rgba(232,244,252,.35); pointer-events: none; z-index: 3;
    animation: bxCamSpin 12s linear infinite;
  }
  @keyframes bxCamSpin { to { transform: rotate(360deg); } }
  .bx-cam-recpulse {
    position: absolute; top: 12px; left: 12px; z-index: 4;
    background: #c44545; color: #fff; font-size: .68rem; font-weight: 800;
    padding: 4px 8px; border-radius: 999px;
    animation: bxCamBlink 1s ease-in-out infinite;
  }
  @keyframes bxCamBlink { 50% { opacity: .45; } }
  .bx-cam-hint { margin: 10px 2px 0; font-size: .78rem; line-height: 1.55; color: rgba(232,244,252,.78); }
  .bx-cam-script {
    margin: 10px 0 0; padding: 12px 14px; border-radius: 16px;
    background: rgba(114,198,244,.12); border: 1px solid rgba(114,198,244,.28);
    font-size: .84rem; font-weight: 800; line-height: 1.7; color: #e8f4fc;
  }
  .bx-cam-script span {
    display: block; font-size: .68rem; font-weight: 700; color: #72c6f4; margin-bottom: 4px;
  }
  .bx-cam-actions { display: flex; gap: 8px; margin-top: 14px; }
  .bx-cam-btn {
    flex: 1; border: none; border-radius: 14px; padding: 12px 10px; cursor: pointer;
    font-family: inherit; font-weight: 800; font-size: .84rem;
  }
  .bx-cam-btn.primary { background: #1677bb; color: #f8fcff; }
  .bx-cam-btn.ghost { background: rgba(255,255,255,.08); color: #e8f4fc; }
  .bx-cam-shutter {
    width: 100%; border: none; border-radius: 18px; padding: 14px 12px;
    background: #1677bb; color: #f8fcff; font-family: inherit; font-weight: 900;
    font-size: .95rem; cursor: pointer; position: relative;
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
  }
`;
