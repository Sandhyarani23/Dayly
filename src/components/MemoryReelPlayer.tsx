import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Download,
  Volume2,
  VolumeX,
  X,
  Loader2,
  Mic,
  BookmarkCheck,
  Sparkles,
} from 'lucide-react';
import { synthesizeSpeech, type MemoryReelPlan, type MemoryReelSlide } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import type { MediaItem, TtsVoice } from '../types';

export type ReelTheme = MemoryReelPlan['theme'];

interface MemoryReelPlayerProps {
  plan: MemoryReelPlan;
  mediaItems: MediaItem[];
  monthLabel: string;
  ttsVoice?: TtsVoice;
  onSaveReel?: (plan: MemoryReelPlan) => Promise<void>;
  onClose: () => void;
}

const CANVAS_W = 1280;
const CANVAS_H = 720;
const INTRO_DURATION = 2.8;
const SLIDE_DURATION = 4.2;
const OUTRO_DURATION = 2.6;
const FADE_DURATION = 0.7;

const THEME_PALETTES: Record<
  ReelTheme,
  {
    label: string;
    bg: string;
    accent: string;
    text: string;
    muted: string;
    vignette: string;
    overlayTint: string;
  }
> = {
  'warm-film': {
    label: 'Warm Film',
    bg: '#1A1613',
    accent: '#E2B484',
    text: '#FAF5EE',
    muted: '#C8B9A6',
    vignette: 'rgba(20,14,10,0.58)',
    overlayTint: 'rgba(226,180,132,0.08)',
  },
  botanical: {
    label: 'Botanical',
    bg: '#111815',
    accent: '#88C4AF',
    text: '#F3F7F5',
    muted: '#B2C6BE',
    vignette: 'rgba(10,20,16,0.58)',
    overlayTint: 'rgba(107,168,148,0.08)',
  },
  'golden-hour': {
    label: 'Golden Hour',
    bg: '#1F1710',
    accent: '#F5C470',
    text: '#FFF9EE',
    muted: '#E0C7A0',
    vignette: 'rgba(34,20,8,0.52)',
    overlayTint: 'rgba(245,196,112,0.1)',
  },
  midnight: {
    label: 'Midnight',
    bg: '#0E131D',
    accent: '#A5BBE6',
    text: '#F0F4FA',
    muted: '#9FB0CC',
    vignette: 'rgba(8,12,22,0.62)',
    overlayTint: 'rgba(130,160,220,0.08)',
  },
};

function filterToCss(filter: MemoryReelSlide['filter']): string {
  switch (filter) {
    case 'warm':
      return 'sepia(0.18) saturate(1.12) brightness(1.02) contrast(1.03)';
    case 'soft-film':
      return 'sepia(0.12) contrast(0.95) brightness(1.04) saturate(0.92)';
    case 'golden':
      return 'sepia(0.24) saturate(1.2) brightness(1.05) contrast(1.04)';
    default:
      return 'contrast(1.03) saturate(1.04)';
  }
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, 3);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  progress: number,
  motion: MemoryReelSlide['motion'],
  filter: MemoryReelSlide['filter'],
  alpha: number
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const scaleBase = Math.max(CANVAS_W / iw, CANVAS_H / ih);
  let scale = scaleBase;
  let tx = 0;
  let ty = 0;
  const eased = progress * progress * (3 - 2 * progress);

  if (motion === 'zoom-in') {
    scale = scaleBase * (1.02 + eased * 0.1);
  } else if (motion === 'zoom-out') {
    scale = scaleBase * (1.12 - eased * 0.1);
  } else if (motion === 'pan-left') {
    scale = scaleBase * 1.12;
    tx = (0.5 - eased) * (CANVAS_W * 0.06);
  } else {
    scale = scaleBase * 1.12;
    tx = (eased - 0.5) * (CANVAS_W * 0.06);
  }

  const drawW = iw * scale;
  const drawH = ih * scale;
  const dx = (CANVAS_W - drawW) / 2 + tx;
  const dy = (CANVAS_H - drawH) / 2 + ty;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.filter = filterToCss(filter);
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

export function MemoryReelPlayer({
  plan,
  mediaItems,
  monthLabel,
  ttsVoice = 'Kore',
  onSaveReel,
  onClose,
}: MemoryReelPlayerProps) {
  const { showToast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const playStartRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const musicDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const musicIntervalRef = useRef<number | null>(null);
  const narrationAudioRef = useRef<HTMLAudioElement | null>(null);

  const [theme, setTheme] = useState<ReelTheme>(plan.theme || 'warm-film');
  const [loadingImages, setLoadingImages] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [musicOn, setMusicOn] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [savingReel, setSavingReel] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [loadingVoiceover, setLoadingVoiceover] = useState(false);
  const [voiceoverPlaying, setVoiceoverPlaying] = useState(false);

  const mediaMap = useMemo(() => {
    const m = new Map<string, MediaItem>();
    for (const item of mediaItems) m.set(item.id, item);
    return m;
  }, [mediaItems]);

  const slides = useMemo(() => {
    const matched = plan.slides.filter((s) => mediaMap.get(s.mediaId)?.storageUrl);
    if (matched.length > 0) return matched;
    return mediaItems
      .filter((m) => m.type === 'photo' && m.storageUrl)
      .map((m, idx) => ({
        mediaId: m.id,
        caption: m.title,
        dateLabel: m.date,
        motion: (['zoom-in', 'pan-right', 'zoom-out', 'pan-left'] as const)[idx % 4],
        filter: 'warm' as const,
      }));
  }, [plan.slides, mediaMap, mediaItems]);

  const totalDuration = INTRO_DURATION + slides.length * SLIDE_DURATION + OUTRO_DURATION;

  const stopAmbientMusic = () => {
    if (musicIntervalRef.current !== null) {
      window.clearInterval(musicIntervalRef.current);
      musicIntervalRef.current = null;
    }
    if (masterGainRef.current && audioCtxRef.current) {
      try {
        masterGainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.15);
      } catch {
        // ignore
      }
    }
  };

  const ensureAmbientMusic = (forceStart = false) => {
    if (!musicOn && !forceStart) {
      stopAmbientMusic();
      return;
    }
    try {
      let ctx = audioCtxRef.current;
      if (!ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const gain = ctx.createGain();
        gain.gain.value = 0.08;
        gain.connect(ctx.destination);
        const dest = ctx.createMediaStreamDestination();
        gain.connect(dest);
        masterGainRef.current = gain;
        musicDestRef.current = dest;
      }
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      if (masterGainRef.current) {
        masterGainRef.current.gain.setTargetAtTime(musicOn ? 0.08 : 0, ctx.currentTime, 0.2);
      }
      if (musicIntervalRef.current !== null) return;

      // Gentle pentatonic/major-7 chord progressions per musicVibe
      const progressions: Record<MemoryReelPlan['musicVibe'], number[][]> = {
        'calm-piano': [
          [261.63, 329.63, 392.0, 493.88],
          [220.0, 261.63, 329.63, 392.0],
          [174.61, 220.0, 261.63, 329.63],
          [196.0, 246.94, 293.66, 392.0],
        ],
        'warm-ambient': [
          [196.0, 293.66, 392.0, 493.88],
          [164.81, 246.94, 329.63, 392.0],
          [146.83, 220.0, 293.66, 369.99],
          [174.61, 261.63, 329.63, 440.0],
        ],
        'lofi-breeze': [
          [293.66, 349.23, 440.0, 523.25],
          [246.94, 293.66, 369.99, 440.0],
          [220.0, 261.63, 329.63, 392.0],
          [196.0, 246.94, 329.63, 392.0],
        ],
      };

      const chords = progressions[plan.musicVibe] || progressions['warm-ambient'];
      let chordIdx = 0;

      const playChord = () => {
        const activeCtx = audioCtxRef.current;
        const out = masterGainRef.current;
        if (!activeCtx || !out) return;
        const now = activeCtx.currentTime;
        const notes = chords[chordIdx % chords.length];
        chordIdx += 1;

        notes.forEach((freq, i) => {
          const osc = activeCtx.createOscillator();
          const noteGain = activeCtx.createGain();
          osc.type = plan.musicVibe === 'calm-piano' ? 'triangle' : 'sine';
          osc.frequency.value = freq;
          const start = now + i * 0.14;
          noteGain.gain.setValueAtTime(0.0001, start);
          noteGain.gain.exponentialRampToValueAtTime(0.28 / notes.length, start + 0.35);
          noteGain.gain.exponentialRampToValueAtTime(0.0001, start + 3.4);
          osc.connect(noteGain);
          noteGain.connect(out);
          osc.start(start);
          osc.stop(start + 3.5);
        });
      };

      playChord();
      musicIntervalRef.current = window.setInterval(playChord, 3400);
    } catch {
      // Ignore Web Audio unsupported errors
    }
  };

  // Preload images with crossOrigin='anonymous' so Canvas export works cleanly
  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      setLoadingImages(true);
      let loaded = 0;
      const map = new Map<string, HTMLImageElement>();
      await Promise.all(
        slides.map(
          (slide) =>
            new Promise<void>((resolve) => {
              const url = mediaMap.get(slide.mediaId)?.storageUrl;
              if (!url) {
                loaded += 1;
                resolve();
                return;
              }
              // Resize high-res Cloudinary photos down slightly for buttery smooth 60fps canvas animation
              const optimizedUrl =
                url.includes('res.cloudinary.com') && url.includes('/upload/') && !url.includes('/upload/w_')
                  ? url.replace('/upload/', '/upload/w_1440,c_limit,q_85,f_jpg/')
                  : url;
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                map.set(slide.mediaId, img);
                loaded += 1;
                if (!cancelled) setLoadProgress(Math.round((loaded / Math.max(1, slides.length)) * 100));
                resolve();
              };
              img.onerror = () => {
                loaded += 1;
                if (!cancelled) setLoadProgress(Math.round((loaded / Math.max(1, slides.length)) * 100));
                resolve();
              };
              img.src = optimizedUrl;
            })
        )
      );
      if (!cancelled) {
        loadedImagesRef.current = map;
        setLoadingImages(false);
        setCurrentTime(0);
        setPlaying(true);
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [slides, mediaMap]);

  // Draw single frame at time `t`
  const renderFrame = (t: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pal = THEME_PALETTES[theme];

    // Base fill
    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();

    const drawTitleCard = (heading: string, sub: string, alpha: number, smallLabel?: string) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      // Subtle radial glow
      const grad = ctx.createRadialGradient(CANVAS_W / 2, CANVAS_H / 2, 40, CANVAS_W / 2, CANVAS_H / 2, 620);
      grad.addColorStop(0, pal.overlayTint);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (smallLabel) {
        ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = pal.accent;
        ctx.fillText(smallLabel.toUpperCase(), CANVAS_W / 2, CANVAS_H / 2 - 76);
      }

      ctx.font = '400 58px Georgia, "Times New Roman", serif';
      ctx.fillStyle = pal.text;
      const titleLines = wrapCanvasText(ctx, heading, CANVAS_W - 220);
      const startY = CANVAS_H / 2 - ((titleLines.length - 1) * 66) / 2 - 8;
      titleLines.forEach((ln, idx) => ctx.fillText(ln, CANVAS_W / 2, startY + idx * 66));

      if (sub) {
        ctx.font = '400 22px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = pal.muted;
        ctx.fillText(sub, CANVAS_W / 2, startY + titleLines.length * 66 + 18);
      }
      ctx.restore();
    };

    const drawSlide = (slideIdx: number, localT: number, alpha: number) => {
      const slide = slides[slideIdx];
      if (!slide) return;
      const img = loadedImagesRef.current.get(slide.mediaId);
      const progress = Math.max(0, Math.min(1, localT / SLIDE_DURATION));

      if (img) {
        drawCoverImage(ctx, img, progress, slide.motion, slide.filter, alpha);
      } else {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        ctx.restore();
      }

      // Soft bottom & vignette overlay
      ctx.save();
      ctx.globalAlpha = alpha;
      const grad = ctx.createLinearGradient(0, CANVAS_H * 0.45, 0, CANVAS_H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, pal.vignette);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.fillStyle = pal.overlayTint;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle caption reveal
      const capAlpha = Math.min(1, localT / 0.65) * Math.min(1, (SLIDE_DURATION - localT) / 0.45);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha * capAlpha));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.font = '500 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = pal.accent;
      ctx.fillText((slide.dateLabel || monthLabel).toUpperCase(), 68, CANVAS_H - 96);

      ctx.font = '400 32px Georgia, "Times New Roman", serif';
      ctx.fillStyle = pal.text;
      const capLines = wrapCanvasText(ctx, slide.caption, CANVAS_W - 140);
      capLines.forEach((ln, idx) => {
        ctx.fillText(ln, 68, CANVAS_H - 54 - (capLines.length - 1 - idx) * 38);
      });
      ctx.restore();
    };

    if (t < INTRO_DURATION) {
      const fadeIn = Math.min(1, t / 0.7);
      const fadeOut = Math.min(1, (INTRO_DURATION - t) / 0.6);
      drawTitleCard(plan.title, plan.subtitle || monthLabel, Math.min(fadeIn, fadeOut), `${monthLabel} · Memory Film`);
    } else if (t < INTRO_DURATION + slides.length * SLIDE_DURATION) {
      const slideTime = t - INTRO_DURATION;
      const idx = Math.min(slides.length - 1, Math.floor(slideTime / SLIDE_DURATION));
      const localT = slideTime - idx * SLIDE_DURATION;

      // Crossfade from previous slide or intro
      if (localT < FADE_DURATION && idx > 0) {
        const mix = localT / FADE_DURATION;
        drawSlide(idx - 1, SLIDE_DURATION, 1);
        drawSlide(idx, localT, mix);
      } else if (localT < FADE_DURATION && idx === 0) {
        const mix = localT / FADE_DURATION;
        drawSlide(0, localT, mix);
      } else {
        drawSlide(idx, localT, 1);
      }
    } else {
      const outroT = t - (INTRO_DURATION + slides.length * SLIDE_DURATION);
      const fadeIn = Math.min(1, outroT / 0.7);
      const fadeOut = Math.min(1, (OUTRO_DURATION - outroT) / 0.5);
      drawTitleCard('Kept in memory', `${monthLabel} · Solis`, Math.min(fadeIn, fadeOut));
    }

    // Thin progress bar at very bottom
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, CANVAS_H - 5, CANVAS_W, 5);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, CANVAS_H - 5, CANVAS_W * Math.min(1, t / Math.max(0.1, totalDuration)), 5);
    ctx.restore();
  };

  // Re-render current frame whenever theme/loading changes while paused
  useEffect(() => {
    if (!loadingImages) {
      renderFrame(currentTime);
    }
  }, [theme, loadingImages, currentTime]);

  // Animation loop
  useEffect(() => {
    if (!playing || loadingImages || exporting) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopAmbientMusic();
      return;
    }

    ensureAmbientMusic();
    playStartRef.current = performance.now() - currentTime * 1000;

    const tick = (now: number) => {
      const elapsed = (now - playStartRef.current) / 1000;
      if (elapsed >= totalDuration) {
        renderFrame(totalDuration - 0.01);
        setCurrentTime(totalDuration);
        setPlaying(false);
        stopAmbientMusic();
        return;
      }
      renderFrame(elapsed);
      setCurrentTime(elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, loadingImages, exporting, theme, musicOn, totalDuration]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAmbientMusic();
      narrationAudioRef.current?.pause();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const jumpToSlide = (slideIdx: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, slideIdx));
    const targetT = INTRO_DURATION + clamped * SLIDE_DURATION + 0.05;
    setCurrentTime(targetT);
    playStartRef.current = performance.now() - targetT * 1000;
    renderFrame(targetT);
  };

  const handleToggleVoiceover = async () => {
    if (voiceoverPlaying) {
      narrationAudioRef.current?.pause();
      setVoiceoverPlaying(false);
      return;
    }
    if (!plan.narrationScript?.trim()) return;
    setLoadingVoiceover(true);
    try {
      const res = await synthesizeSpeech(plan.narrationScript.slice(0, 600), ttsVoice);
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      narrationAudioRef.current?.pause();
      narrationAudioRef.current = audio;
      audio.onended = () => setVoiceoverPlaying(false);
      audio.onerror = () => setVoiceoverPlaying(false);
      await audio.play();
      setVoiceoverPlaying(true);
      if (!playing) {
        setCurrentTime(0);
        setPlaying(true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not play voiceover narration.', 'error');
    } finally {
      setLoadingVoiceover(false);
    }
  };

  const handleDownloadVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || exporting) return;
    if (typeof MediaRecorder === 'undefined' || !('captureStream' in canvas)) {
      showToast('Video export is not supported in this browser. Try Chrome or Edge.', 'error');
      return;
    }

    setPlaying(false);
    setExporting(true);
    setExportPct(0);

    try {
      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (musicOn) {
        ensureAmbientMusic(true);
        const audioTrack = musicDestRef.current?.stream.getAudioTracks()[0];
        if (audioTrack) tracks.push(audioTrack);
      }
      const combined = new MediaStream(tracks);
      const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const recorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 3_500_000 });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const exportDone = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        recorder.onerror = () => reject(new Error('Could not record memory video.'));
      });

      renderFrame(0);
      recorder.start(250);
      const startTs = performance.now();

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsed = (now - startTs) / 1000;
          if (elapsed >= totalDuration) {
            renderFrame(totalDuration - 0.01);
            setExportPct(100);
            resolve();
            return;
          }
          renderFrame(elapsed);
          setCurrentTime(elapsed);
          setExportPct(Math.min(99, Math.round((elapsed / totalDuration) * 100)));
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      stopAmbientMusic();
      const blob = await exportDone;
      const safeTitle = (plan.title || 'solis-memory').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle || 'memory-reel'}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Memory video downloaded.', 'success');
    } catch (err) {
      stopAmbientMusic();
      showToast(err instanceof Error ? err.message : 'Could not export memory video.', 'error');
    } finally {
      setExporting(false);
      setExportPct(0);
    }
  };

  const currentSlideIdx =
    currentTime < INTRO_DURATION
      ? -1
      : Math.min(slides.length - 1, Math.floor((currentTime - INTRO_DURATION) / SLIDE_DURATION));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="AI Memory Video Player"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-[#2A302C] bg-[#121513] text-[#F3F2EE] shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Top bar */}
        <div className="px-5 py-3.5 border-b border-[#2A302C] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-mono text-[#88C4AF] uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3 h-3" />
              AI Memory Film · {monthLabel}
            </p>
            <h2 className="font-serif-display text-xl truncate">{plan.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onSaveReel && (
              <button
                type="button"
                disabled={savingReel || savedOnce}
                onClick={async () => {
                  setSavingReel(true);
                  try {
                    await onSaveReel({ ...plan, theme });
                    setSavedOnce(true);
                  } finally {
                    setSavingReel(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2A302C] text-xs font-medium hover:bg-[#1F2421] disabled:opacity-60"
              >
                {savingReel ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BookmarkCheck className="w-3.5 h-3.5 text-[#88C4AF]" />
                )}
                {savedOnce ? 'Saved' : 'Save reel'}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadVideo}
              disabled={loadingImages || exporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#6BA894] hover:bg-[#5B9783] text-[#0F1110] text-xs font-medium disabled:opacity-60"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {exporting ? `Rendering ${exportPct}%` : 'Download video'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close memory video player"
              className="p-2 rounded-lg text-[#9EA39C] hover:text-white hover:bg-[#1F2421]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Canvas viewport */}
        <div className="relative bg-black aspect-video w-full max-h-[60vh] mx-auto flex items-center justify-center overflow-hidden">
          <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-full object-contain" />
          {loadingImages && (
            <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-3 text-sm text-[#C8C5BE]">
              <Loader2 className="w-6 h-6 animate-spin text-[#88C4AF]" />
              <span>Preparing your memory film... {loadProgress}%</span>
            </div>
          )}
          {exporting && (
            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-black/75 border border-[#2A302C] text-xs text-white flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#88C4AF]" />
              Recording WebM video ({exportPct}%) — keep this window open
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="p-4 border-t border-[#2A302C] space-y-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loadingImages || exporting}
                onClick={() => jumpToSlide(currentSlideIdx - 1)}
                aria-label="Previous slide"
                className="p-2 rounded-lg bg-[#1F2421] hover:bg-[#2A302C] disabled:opacity-40"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={loadingImages || exporting}
                onClick={() => {
                  if (currentTime >= totalDuration) {
                    setCurrentTime(0);
                    setPlaying(true);
                  } else {
                    setPlaying((p) => !p);
                  }
                }}
                aria-label={playing ? 'Pause' : 'Play'}
                className="p-2.5 rounded-xl bg-[#6BA894] text-[#0F1110] hover:bg-[#5B9783] disabled:opacity-40"
              >
                {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              </button>
              <button
                type="button"
                disabled={loadingImages || exporting}
                onClick={() => jumpToSlide(currentSlideIdx + 1)}
                aria-label="Next slide"
                className="p-2 rounded-lg bg-[#1F2421] hover:bg-[#2A302C] disabled:opacity-40"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-[#9EA39C] ml-1">
                {Math.min(totalDuration, currentTime).toFixed(0)}s / {Math.ceil(totalDuration)}s
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMusicOn((m) => !m)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#2A302C] text-xs hover:bg-[#1F2421]"
              >
                {musicOn ? <Volume2 className="w-3.5 h-3.5 text-[#88C4AF]" /> : <VolumeX className="w-3.5 h-3.5" />}
                {musicOn ? 'Music on' : 'Muted'}
              </button>
              {plan.narrationScript && (
                <button
                  type="button"
                  disabled={loadingVoiceover}
                  onClick={() => void handleToggleVoiceover()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#2A302C] text-xs hover:bg-[#1F2421] disabled:opacity-50"
                >
                  {loadingVoiceover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-[#88C4AF]" />
                  )}
                  {voiceoverPlaying ? 'Stop narration' : 'AI narration'}
                </button>
              )}
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ReelTheme)}
                aria-label="Film theme"
                className="px-2.5 py-1.5 rounded-lg border border-[#2A302C] bg-[#161917] text-xs"
              >
                {(Object.keys(THEME_PALETTES) as ReelTheme[]).map((t) => (
                  <option key={t} value={t}>
                    {THEME_PALETTES[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {plan.narrationScript && (
            <p className="text-xs text-[#9EA39C] leading-relaxed italic">
              &ldquo;{plan.narrationScript}&rdquo;
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
