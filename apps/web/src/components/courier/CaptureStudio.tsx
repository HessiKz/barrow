'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CameraIcon, ImagePlusIcon, RefreshIcon, CheckIcon, CloseIcon } from '@/components/icons/v2';
import { Button } from '@/components/ui/button';
import { animate, enterUp, fadeIn } from '@/lib/motion/animate';
import { persianDigits } from '@/lib/courier/jalali';
import { compressImage } from '@/lib/courier/kyc-compress';
import { attachLiveStream, assertBlobPlayable, pauseLivePreview } from '@/lib/courier/kyc-playback';
import { KycPlaybackVideo } from '@/components/courier/KycPlaybackVideo';
import { cn } from '@/lib/utils';
import styles from './CaptureStudio.module.css';

export type CaptureFacing = 'user' | 'environment';
export type CaptureShape = 'rect' | 'circle' | 'video';

export type CaptureStep = {
  id: string;
  title: string;
  hint: string;
  /** Why this item is needed, shown before the camera opens. */
  reason?: string;
  shape: CaptureShape;
  facing: CaptureFacing;
  script?: string;
};

/** Liveness video length limits in seconds. */
export const VIDEO_MIN_S = 10;
export const VIDEO_MAX_S = 15;
const COUNTDOWN_S = 3;
const VIDEO_BPS = 1_000_000;
const AUDIO_BPS = 96_000;

type Phase = 'intro' | 'denied' | 'unavailable' | 'countdown' | 'live' | 'recording' | 'review';

export function cameraSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

/**
 * Full-screen camera for ID photos, the selfie and the liveness video.
 * The camera is requested only after the person taps the permission button,
 * every track is stopped when the sheet closes, and a file picker is always
 * there when the camera cannot be used.
 */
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
  const [phase, setPhase] = useState<Phase>('intro');
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The shutter waits until the camera has delivered a frame.
  const [camReady, setCamReady] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [count, setCount] = useState(COUNTDOWN_S);
  const [starting, setStarting] = useState(false);
  const filesRef = useRef<Record<string, Blob>>({});
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const countRef = useRef<number | null>(null);
  const recStartRef = useRef(0);
  const recTracksRef = useRef<MediaStreamTrack[]>([]);
  const stopAskedRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const lastBlobUrl = useRef<string | null>(null);

  const step = steps[index];

  const clearTimers = useCallback(() => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (countRef.current) window.clearInterval(countRef.current);
    tickRef.current = null;
    countRef.current = null;
  }, []);

  /** Stops every camera and microphone track this studio opened. */
  const stopAllTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recTracksRef.current.forEach((t) => t.stop());
    recTracksRef.current = [];
    const el = videoRef.current;
    if (el) {
      el.pause();
      el.srcObject = null;
    }
  }, []);

  const setPreviewUrl = useCallback((next: string | null) => {
    if (lastBlobUrl.current) URL.revokeObjectURL(lastBlobUrl.current);
    lastBlobUrl.current = next;
    setPreview(next);
  }, []);

  const stopRecorder = useCallback(() => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.onerror = null;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
  }, []);

  // Stop everything when the studio unmounts (leaving the page) or the app goes to the background.
  const phaseRef = useRef<Phase>('intro');
  phaseRef.current = phase;
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== 'hidden') return;
      const live = phaseRef.current === 'live' || phaseRef.current === 'countdown' || phaseRef.current === 'recording';
      stopRecorder();
      clearTimers();
      stopAllTracks();
      // The camera is gone; go back to the start of this item instead of showing a frozen view.
      if (live) setPhase('intro');
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stopRecorder();
      clearTimers();
      stopAllTracks();
      if (lastBlobUrl.current) URL.revokeObjectURL(lastBlobUrl.current);
    };
  }, [clearTimers, stopAllTracks, stopRecorder]);

  // Reset when the sheet opens or closes.
  useEffect(() => {
    if (open) return;
    stopRecorder();
    clearTimers();
    stopAllTracks();
    setIndex(0);
    filesRef.current = {};
    setPhase('intro');
    setPreviewUrl(null);
    setBlob(null);
    setError('');
  }, [open, clearTimers, stopAllTracks, stopRecorder, setPreviewUrl]);

  // Each new item starts at its intro, so the camera is never opened by surprise.
  useEffect(() => {
    if (!open) return;
    stopRecorder();
    clearTimers();
    stopAllTracks();
    setPhase(cameraSupported() ? 'intro' : 'unavailable');
    setPreviewUrl(null);
    setBlob(null);
    setElapsed(0);
    setCount(COUNTDOWN_S);
    setError('');
    stopAskedRef.current = false;
  }, [open, index, clearTimers, stopAllTracks, stopRecorder, setPreviewUrl]);

  useEffect(() => {
    if (!open) return;
    void fadeIn(overlayRef.current);
    void enterUp(sheetRef.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void animate(stageRef.current, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], {
      duration: 260,
    });
  }, [open, index, phase]);

  // Attach the live stream to the video element whenever the live view is shown.
  useEffect(() => {
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el) return;
    if (phase === 'live' || phase === 'countdown' || phase === 'recording') {
      if (stream) {
        attachLiveStream(el, stream);
        void el.play().catch(() => undefined);
      }
    } else {
      pauseLivePreview(el);
    }
  }, [phase]);

  const requestCamera = async () => {
    if (!step) return;
    setError('');
    setStarting(true);
    try {
      stopAllTracks();
      const withAudio = step.shape === 'video';
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: withAudio,
          video: { facingMode: { ideal: step.facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
      } catch (e) {
        if (isPermissionError(e)) {
          setPhase('denied');
          return;
        }
        // Some devices reject the size hints; try the plain request once.
        stream = await navigator.mediaDevices.getUserMedia({ audio: withAudio, video: true });
      }
      streamRef.current = stream;
      setCamReady(false);
      // Video waits on its own "start" press so the person can read the script first.
      setPhase('live');
    } catch (e) {
      if (isPermissionError(e)) setPhase('denied');
      else setPhase('unavailable');
    } finally {
      setStarting(false);
    }
  };

  const startCountdown = () => {
    if (!streamRef.current) return;
    let n = COUNTDOWN_S;
    setPhase('countdown');
    setCount(n);
    countRef.current = window.setInterval(() => {
      n -= 1;
      setCount(n);
      if (n <= 0) {
        if (countRef.current) window.clearInterval(countRef.current);
        countRef.current = null;
        startRecording();
      }
    }, 1000);
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    const viewport = viewportRef.current;
    const frame = frameRef.current;
    if (!video || !viewport || video.videoWidth === 0) {
      setError('دوربین هنوز آماده نیست. یک لحظه صبر کنید.');
      return;
    }
    setBusy(true);
    try {
      const snapped = cropFromOverlay(video, viewport, frame, step?.shape === 'circle');
      const raw = await canvasToBlob(snapped);
      const maxEdge = step?.shape === 'circle' ? 720 : 1400;
      const file = await compressImage(raw, maxEdge);
      stopAllTracks();
      setBlob(file);
      setPreviewUrl(URL.createObjectURL(file));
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
    if (!stream || !video) return;
    if (!video.videoWidth) {
      setError('دوربین هنوز آماده نیست. دوباره بزنید.');
      setPhase('live');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setError('ضبط ویدیو در این مرورگر پشتیبانی نمی‌شود. فایل ویدیو را از گالری انتخاب کنید.');
      setPhase('unavailable');
      return;
    }
    stopAskedRef.current = false;
    const recStream = new MediaStream();
    for (const track of stream.getTracks()) {
      try {
        const cloned = track.clone();
        recStream.addTrack(cloned);
        recTracksRef.current.push(cloned);
      } catch {
        recStream.addTrack(track);
      }
    }
    const mime = pickRecorderMime();
    const rec = openRecorder(recStream, mime);
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.onerror = () => {
      stopRecorderAndTracks();
      setError('ضبط ویدیو ناموفق بود. دوباره تلاش کنید.');
      setPhase('live');
    };
    rec.onstop = () => {
      clearTimers();
      const type = recorderContainerType(rec.mimeType || mime || '');
      const file = new Blob(chunksRef.current, { type });
      recTracksRef.current.forEach((t) => t.stop());
      recTracksRef.current = [];
      stopAllTracks();
      if (!file.size) {
        setError('ویدیو خالی ضبط شد. دوباره تلاش کنید.');
        setPhase('intro');
        return;
      }
      void assertBlobPlayable(file)
        .catch(() => undefined)
        .then(() => {
          setBlob(file);
          setPreviewUrl(URL.createObjectURL(file));
          setPhase('review');
        });
    };
    recorderRef.current = rec;
    rec.start();
    recStartRef.current = Date.now();
    setElapsed(0);
    setPhase('recording');
    tickRef.current = window.setInterval(() => {
      const ms = Date.now() - recStartRef.current;
      setElapsed(ms);
      if (ms >= VIDEO_MAX_S * 1000) stopRecording();
    }, 100);
  };

  const stopRecorderAndTracks = () => {
    clearTimers();
    stopRecorder();
    recTracksRef.current.forEach((t) => t.stop());
    recTracksRef.current = [];
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording' || stopAskedRef.current) return;
    if (Date.now() - recStartRef.current < VIDEO_MIN_S * 1000) return;
    stopAskedRef.current = true;
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
    rec.stop();
  };

  const retake = () => {
    setPreviewUrl(null);
    setBlob(null);
    setElapsed(0);
    setError('');
    setPhase(cameraSupported() ? 'intro' : 'unavailable');
  };

  const useFile = async (file: File | undefined) => {
    if (!file || !step) return;
    const isVideo = step.shape === 'video';
    if (isVideo && !file.type.startsWith('video/')) {
      setError('برای احراز، یک فایل ویدیو انتخاب کنید.');
      return;
    }
    if (!isVideo && !file.type.startsWith('image/')) {
      setError('فقط فایل تصویر قابل قبول است.');
      return;
    }
    if (file.size > 24 * 1024 * 1024) {
      setError('فایل بیش از ۲۴ مگابایت است. عکس کم‌حجم‌تری انتخاب کنید.');
      return;
    }
    if (!isVideo && !(await decodes(file))) {
      setError('این عکس باز نمی‌شود. عکس دیگری انتخاب کنید.');
      return;
    }
    setError('');
    setBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    setPhase('review');
  };

  const confirmStep = () => {
    if (!blob || !step) return;
    filesRef.current[step.id] = blob;
    const next = index + 1;
    if (next >= steps.length) {
      const files = { ...filesRef.current };
      stopAllTracks();
      onComplete(files);
      onClose();
      return;
    }
    setIndex(next);
  };

  const onCloseClick = () => {
    stopRecorderAndTracks();
    stopAllTracks();
    onClose();
  };

  if (!open || typeof document === 'undefined' || !step) return null;

  const squareView = step.shape === 'video' || step.shape === 'circle';
  const remaining = Math.max(0, Math.ceil(VIDEO_MAX_S - elapsed / 1000));
  const canStop = elapsed >= VIDEO_MIN_S * 1000;
  const fileAccept = step.shape === 'video' ? 'video/*' : 'image/*';
  // The face has to be taken now: these fall back to the phone's own camera, not to the gallery.
  const liveOnly = step.shape !== 'rect';
  const fallbackLabel = liveOnly ? 'باز کردن دوربین گوشی' : 'انتخاب فایل از گالری';
  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept={fileAccept}
      capture={step.shape === 'video' ? 'user' : step.facing}
      className="sr-only"
      tabIndex={-1}
      onChange={(e) => {
        void useFile(e.target.files?.[0]);
        e.target.value = '';
      }}
      aria-label={`انتخاب فایل برای ${step.title}`}
    />
  );

  return createPortal(
    <div ref={overlayRef} className={styles.overlay} dir="rtl" role="dialog" aria-modal="true" aria-label={step.title}>
      <div ref={sheetRef} className={styles.sheet}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <span className={styles.kicker}>
              گام {persianDigits(index + 1)} از {persianDigits(steps.length)}
            </span>
            <h2>{step.title}</h2>
          </div>
          <button type="button" className={styles.close} onClick={onCloseClick} aria-label="بستن دوربین">
            <CloseIcon size={20} />
          </button>
        </header>

        <div className={styles.dots} aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s.id} className={cn(styles.dot, i === index && styles.dotOn, i < index && styles.dotDone)} />
          ))}
        </div>

        {error ? (
          <div className={styles.err} role="alert">
            {error}
          </div>
        ) : null}

        <div ref={stageRef} className={styles.stage}>
          {phase === 'intro' ? (
            <div className={styles.intro}>
              <span className={styles.introIcon} aria-hidden="true">
                <CameraIcon size={28} />
              </span>
              <h3>اجازهٔ دوربین لازم است</h3>
              <p>
                {step.reason ??
                  (step.shape === 'video'
                    ? 'برای احراز هویت یک ویدئوی کوتاه از شما لازم است. تصویر فقط برای بررسی مدیریت استفاده می‌شود.'
                    : 'این عکس برای بررسی هویت شما لازم است. فقط برای مدیریت بارو دیده می‌شود.')}
              </p>
              <p className={styles.introSmall}>
                با زدن دکمهٔ زیر، مرورگر از شما اجازه می‌خواهد. دوربین فقط همین‌جا باز می‌شود و بعد از ثبت یا بستن، خاموش می‌شود.
              </p>
              <Button size="lg" block loading={starting} onClick={requestCamera} icon={<CameraIcon size={20} />}>
                باز کردن دوربین
              </Button>
              {liveOnly ? null : (
                <button type="button" className={styles.linkBtn} onClick={() => fileRef.current?.click()}>
                  <ImagePlusIcon size={18} /> {fallbackLabel}
                </button>
              )}
            </div>
          ) : null}

          {phase === 'denied' || phase === 'unavailable' ? (
            <div className={styles.intro}>
              <span className={styles.introIcon} aria-hidden="true">
                <CameraIcon size={28} />
              </span>
              <h3>{phase === 'denied' ? 'دسترسی به دوربین داده نشد' : 'دوربین در دسترس نیست'}</h3>
              <p>
                {phase === 'denied'
                  ? `از تنظیمات مرورگر یا گوشی، دسترسی دوربین را برای این سایت روشن کنید و دوباره تلاش کنید. یا ${liveOnly ? 'با دوربین گوشی بگیرید' : 'فایل را از گالری انتخاب کنید'}.`
                  : `این دستگاه یا مرورگر دوربین را باز نمی‌کند. ${liveOnly ? 'با دوربین گوشی بگیرید' : 'فایل را از گالری انتخاب کنید'}.`}
              </p>
              <Button size="lg" block onClick={() => fileRef.current?.click()} icon={liveOnly ? <CameraIcon size={20} /> : <ImagePlusIcon size={20} />}>
                {fallbackLabel}
              </Button>
              {phase === 'denied' ? (
                <button type="button" className={styles.linkBtn} onClick={requestCamera}>
                  دوباره تلاش برای دوربین
                </button>
              ) : null}
            </div>
          ) : null}

          {phase === 'live' || phase === 'countdown' || phase === 'recording' || phase === 'review' ? (
            <div ref={viewportRef} className={cn(styles.view, squareView && styles.square, styles[`shape_${step.shape}`])}>
              <video
                ref={videoRef}
                className={cn(styles.media, styles.live)}
                hidden={phase === 'review'}
                autoPlay
                playsInline
                muted
                onPlaying={() => setCamReady(true)}
              />
              {phase === 'review' && preview && step.shape === 'video' ? (
                <KycPlaybackVideo key={preview} className={styles.media} src={preview} />
              ) : null}
              {phase === 'review' && preview && step.shape !== 'video' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.media} src={preview} alt="پیش‌نمایش عکس" />
              ) : null}
              {phase === 'live' || phase === 'countdown' || phase === 'recording' ? (
                <>
                  <div ref={frameRef} className={cn(styles.frame, styles[`frame_${step.shape}`], phase === 'recording' && styles.frameRec)} />
                  {phase === 'countdown' ? (
                    <div className={styles.countdown} aria-live="assertive">
                      <span>{persianDigits(Math.max(1, count))}</span>
                      <small>ضبط شروع می‌شود</small>
                    </div>
                  ) : null}
                  {phase === 'recording' ? (
                    <div className={styles.rec} aria-live="polite">
                      ● ضبط ·{' '}
                      <span className={styles.recClock}>{persianDigits(Math.min(VIDEO_MAX_S, Math.floor(elapsed / 1000)))}</span> از {persianDigits(VIDEO_MAX_S)} ثانیه
                    </div>
                  ) : null}
                  {step.script && (phase === 'recording' || phase === 'countdown' || phase === 'live') ? (
                    <div className={styles.script}>
                      <span>این متن را با صدای واضح بخوانید</span>
                      {step.script}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <p className={styles.hint}>
          {phase === 'countdown'
            ? 'آماده باشید. چهره‌تان داخل کادر باشد.'
            : phase === 'recording'
              ? canStop
                ? `می‌توانید با دکمهٔ پایان، ضبط را تمام کنید. ${persianDigits(remaining)} ثانیه مانده.`
                : `حداقل ${persianDigits(VIDEO_MIN_S)} ثانیه ضبط کنید.`
              : step.hint}
        </p>

        {phase === 'review' ? (
          <div className={styles.actions}>
            <Button variant="outline" size="lg" onClick={retake} icon={<RefreshIcon size={18} />}>
              گرفتن دوباره
            </Button>
            <Button size="lg" onClick={confirmStep} icon={<CheckIcon size={18} />}>
              استفاده از این
            </Button>
          </div>
        ) : null}
        {phase === 'live' && step.shape !== 'video' ? (
          <div className={styles.actions}>
            <button type="button" className={styles.shutter} onClick={capturePhoto} disabled={busy || !camReady} aria-label="گرفتن عکس">
              <span className={styles.shutterInner} />
            </button>
          </div>
        ) : null}
        {phase === 'live' && step.shape === 'video' ? (
          <div className={styles.actions}>
            <Button size="lg" block onClick={startCountdown} icon={<span className={styles.recDot} aria-hidden="true" />}>
              شروع ضبط
            </Button>
          </div>
        ) : null}
        {phase === 'recording' ? (
          <div className={styles.actions}>
            <Button
              size="lg"
              block
              variant="danger"
              disabled={!canStop}
              onClick={stopRecording}
            >
              پایان ضبط
            </Button>
          </div>
        ) : null}
        {fileInput}
      </div>
    </div>,
    document.body,
  );
}

/** False for a file that only claims to be a picture, or a format this browser cannot show. */
async function decodes(file: Blob) {
  try {
    (await createImageBitmap(file)).close();
    return true;
  } catch {
    return false;
  }
}

function isPermissionError(e: unknown) {
  const name = (e as { name?: string } | null)?.name ?? '';
  return name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError';
}

function pickRecorderMime() {
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return candidates.find((c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c));
}

function recorderContainerType(mime: string) {
  const m = mime.toLowerCase();
  if (m.includes('mp4') || m.includes('quicktime')) return 'video/mp4';
  return 'video/webm';
}

function openRecorder(stream: MediaStream, mime?: string) {
  const withBits: MediaRecorderOptions = { videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS };
  if (mime) withBits.mimeType = mime;
  const attempts: MediaRecorderOptions[] = [withBits, mime ? { mimeType: mime } : {}, {}];
  for (const opts of attempts) {
    try {
      return new MediaRecorder(stream, opts);
    } catch {
      /* try a looser config: some phones reject bitrate or codec hints */
    }
  }
  return new MediaRecorder(stream);
}

function cropFromOverlay(video: HTMLVideoElement, viewport: HTMLElement, frame: HTMLElement | null, circle: boolean) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const vr = video.getBoundingClientRect();
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const dx = (vr.width - vw * scale) / 2;
  const dy = (vr.height - vh * scale) / 2;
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
