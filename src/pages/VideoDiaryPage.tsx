import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Square,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Loader2,
  Trash2,
  BookOpen,
  Star,
  Sparkles,
  Camera,
  AlertCircle,
  Bookmark,
  Images,
  Pencil,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteMediaRecord,
  getUserFriendlyError,
  saveJournal,
  upsertMediaItem,
  updateMediaItemFields,
} from '../lib/firestore';
import {
  deleteUserMediaFile,
  MAX_MEDIA_BYTES,
  normalizeMediaMimeType,
  uploadUserMedia,
  type CloudinaryResourceType,
} from '../lib/mediaStorage';
import {
  analyzeVideoFile,
  getMediaStorageStatus,
  type MediaStorageStatus,
} from '../lib/api';
import {
  ASSETS,
  formatBytes,
  formatDateShort,
  formatDuration,
  todayISO,
} from '../lib/constants';
import { safeId } from '../lib/validation';
import { SafeImage } from '../components/SafeImage';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SendToVaultButton } from '../components/vault/SendToVaultButton';
import type { MediaItem, MoodType } from '../types';

interface VideoDiaryPageProps {
  onOpenJournal?: (journalId: string) => void;
  onOpenMemories?: (monthKey?: string) => void;
}

export function VideoDiaryPage({ onOpenJournal, onOpenMemories }: VideoDiaryPageProps) {
  const { user } = useAuth();
  const { media, refreshMedia, refreshJournals } = useData();
  const { showToast } = useToast();

  const videoEntries = useMemo(() => media.filter((m) => m.type === 'video'), [media]);

  // Camera & MediaRecorder state
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [recordState, setRecordState] = useState<'idle' | 'recording' | 'paused' | 'preview'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedMime, setCapturedMime] = useState('video/webm');
  const [capturedName, setCapturedName] = useState('video-diary.webm');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Metadata & workflow state
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [runAiAnalysis, setRunAiAnalysis] = useState(true);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [workflowStep, setWorkflowStep] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Track current clip's ID and upload result so retries never duplicate metadata or re-upload
  const pendingMediaIdRef = useRef<string | null>(null);
  const uploadedAssetRef = useRef<{
    mediaId: string;
    storageUrl: string;
    storagePath: string;
    storageProvider: 'cloudinary';
    cloudinaryAssetId: string;
    cloudinaryPublicId: string;
    cloudinaryResourceType: CloudinaryResourceType;
    cloudinaryFormat: string;
    contentType: string;
    sizeBytes: number;
    durationSeconds?: number;
  } | null>(null);
  const [storageStatus, setStorageStatus] = useState<MediaStorageStatus | null>(null);

  // Selected saved entry
  const [selectedVideo, setSelectedVideo] = useState<MediaItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState(todayISO());
  const [savingMeta, setSavingMeta] = useState(false);

  const startEditingVideo = (item: MediaItem) => {
    setEditTitle(item.title);
    setEditDesc(item.description || '');
    setEditDate(item.date);
    setEditingMeta(true);
  };

  const handleSaveMeta = async () => {
    if (!user || !selectedVideo) return;
    setSavingMeta(true);
    try {
      const nextDate = editDate || selectedVideo.date;
      const updates = {
        title: editTitle.trim() || selectedVideo.title,
        description: editDesc.trim(),
        date: nextDate,
        monthKey: nextDate.slice(0, 7),
        year: Number(nextDate.slice(0, 4)),
      };
      await updateMediaItemFields(user.uid, selectedVideo.id, updates);
      setSelectedVideo({ ...selectedVideo, ...updates });
      await refreshMedia();
      setEditingMeta(false);
      showToast('Video details updated.', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleToggleGallery = async (item: MediaItem) => {
    if (!user) return;
    const nextInGallery = !(item.inGallery !== false);
    try {
      await updateMediaItemFields(user.uid, item.id, { inGallery: nextInGallery });
      setSelectedVideo((prev) => (prev?.id === item.id ? { ...prev, inGallery: nextInGallery } : prev));
      await refreshMedia();
      showToast(nextInGallery ? 'Shown in Gallery.' : 'Hidden from Gallery (video remains saved).', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  const handleToggleMemory = async (item: MediaItem) => {
    if (!user) return;
    const nextMem = !item.isMemory;
    try {
      await updateMediaItemFields(user.uid, item.id, { isMemory: nextMem });
      setSelectedVideo((prev) => (prev?.id === item.id ? { ...prev, isMemory: nextMem } : prev));
      await refreshMedia();
      showToast(nextMem ? 'Saved to Memories.' : 'Removed from Memories.', 'success');
    } catch (err) {
      showToast(getUserFriendlyError(err), 'error');
    }
  };

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getMediaStorageStatus()
      .then((status) => {
        if (!cancelled) setStorageStatus(status);
      })
      .catch(() => {
        if (!cancelled) setStorageStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopCameraStream = () => {
    stopTimer();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Camera recording is not supported in this browser. Try uploading a video file.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      setCameraActive(true);
      setRecordState('idle');
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Permission denied.';
      showToast(`Could not open camera/microphone: ${msg}`, 'error');
    }
  };

  const startRecording = () => {
    if (!streamRef.current) return;
    const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mime = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = mime ? new MediaRecorder(streamRef.current, { mimeType: mime }) : new MediaRecorder(streamRef.current);
    chunksRef.current = [];
    setCapturedMime(recorder.mimeType || 'video/webm');
    setCapturedName(`diary-${Date.now()}.${(recorder.mimeType || '').includes('mp4') ? 'mp4' : 'webm'}`);

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      stopTimer();
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      pendingMediaIdRef.current = null;
      uploadedAssetRef.current = null;
      setUploadError(null);
      setCapturedBlob(blob);
      setPreviewUrl(url);
      setRecordState('preview');
      stopCameraStream();
    };

    recorderRef.current = recorder;
    setElapsedSec(0);
    recorder.start(500);
    setRecordState('recording');
    timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (recordState === 'recording' && rec.state === 'recording') {
      rec.pause();
      stopTimer();
      setRecordState('paused');
    } else if (recordState === 'paused' && rec.state === 'paused') {
      rec.resume();
      setRecordState('recording');
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    pendingMediaIdRef.current = null;
    uploadedAssetRef.current = null;
    setUploadError(null);
    setPreviewUrl(null);
    setCapturedBlob(null);
    setElapsedSec(0);
    setRecordState('idle');
    startCamera();
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const detectedMime = normalizeMediaMimeType(file.type, file.name);
    if (!detectedMime.startsWith('video/')) {
      showToast('Please select a valid video file (MP4, WebM, MOV, or MKV).', 'error');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      showToast('Video exceeds the 100 MB cloud storage upload limit.', 'error');
      return;
    }
    if (file.size > 45 * 1024 * 1024) {
      showToast('Video exceeds the 45 MB limit for inline AI video analysis. You can still upload it with AI analysis turned off.', 'info');
    }
    stopCameraStream();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    pendingMediaIdRef.current = null;
    uploadedAssetRef.current = null;
    setUploadError(null);
    setCapturedBlob(file);
    setCapturedMime(detectedMime);
    setCapturedName(file.name);
    setPreviewUrl(URL.createObjectURL(file));
    setTitle((t) => t || file.name.replace(/\.[^.]+$/, ''));
    setRecordState('preview');
  };

  const handleSaveAndAnalyze = async () => {
    if (!user || !capturedBlob) return;
    setBusy(true);
    setUploadError(null);
    const mediaId = pendingMediaIdRef.current || safeId('med');
    pendingMediaIdRef.current = mediaId;
    const entryTitle = title.trim() || `Video diary · ${formatDateShort(date)}`;
    const normalizedMime = normalizeMediaMimeType(capturedMime, capturedName) || 'video/webm';

    try {
      let asset = uploadedAssetRef.current && uploadedAssetRef.current.mediaId === mediaId
        ? uploadedAssetRef.current
        : null;

      if (!asset) {
        setWorkflowStep('Uploading video to Cloudinary...');
        setUploadPct(0);
        const up = await uploadUserMedia({
          uid: user.uid,
          mediaId,
          mediaType: 'video',
          file: capturedBlob,
          fileName: capturedName,
          contentType: normalizedMime,
          onProgress: (pct) => setUploadPct(pct),
        });
        asset = {
          mediaId,
          storageUrl: up.storageUrl,
          storagePath: up.storagePath,
          storageProvider: up.storageProvider,
          cloudinaryAssetId: up.cloudinaryAssetId,
          cloudinaryPublicId: up.cloudinaryPublicId,
          cloudinaryResourceType: up.cloudinaryResourceType,
          cloudinaryFormat: up.cloudinaryFormat,
          contentType: up.contentType,
          sizeBytes: up.sizeBytes,
          durationSeconds: up.durationSeconds,
        };
        uploadedAssetRef.current = asset;
        setUploadPct(null);
      }

      // Idempotent create-or-update using the exact same mediaId (no duplicates on retry)
      const shouldAnalyze = runAiAnalysis && capturedBlob.size <= 45 * 1024 * 1024;
      const finalDuration = elapsedSec > 0 ? elapsedSec : Math.round(asset.durationSeconds || 0);
      setWorkflowStep('Saving video metadata...');
      await upsertMediaItem(user.uid, mediaId, {
        type: 'video',
        title: entryTitle,
        description: '',
        mimeType: asset.contentType,
        sizeBytes: asset.sizeBytes,
        storageUrl: asset.storageUrl,
        storagePath: asset.storagePath,
        storageProvider: asset.storageProvider,
        cloudinaryAssetId: asset.cloudinaryAssetId,
        cloudinaryPublicId: asset.cloudinaryPublicId,
        cloudinaryResourceType: asset.cloudinaryResourceType,
        cloudinaryFormat: asset.cloudinaryFormat,
        date,
        monthKey: date.slice(0, 7),
        year: Number(date.slice(0, 4)),
        isFavorite: false,
        durationSeconds: finalDuration,
        processingStatus: shouldAnalyze ? 'processing' : 'none',
      });

      if (shouldAnalyze) {
        setWorkflowStep('Analyzing video with Gemini (transcript, themes & journal draft)...');
        try {
          const typedBlob =
            capturedBlob.type && capturedBlob.type.startsWith('video/')
              ? capturedBlob
              : new Blob([capturedBlob], { type: normalizedMime });
          const analysis = await analyzeVideoFile(typedBlob, capturedName);
          await updateMediaItemFields(user.uid, mediaId, {
            transcript: analysis.transcript,
            aiSummary: analysis.summary,
            aiEvents: analysis.events,
            aiThemes: analysis.emotionalThemes,
            aiSuggestedMood: analysis.suggestedMood,
            aiSuggestedTags: analysis.suggestedTags,
            aiDraft: analysis.journalDraft,
            processingStatus: 'completed',
            processingError: '',
          });
          showToast('Video diary uploaded, saved, and analyzed.', 'success');
        } catch (aiErr) {
          const errMsg = getUserFriendlyError(aiErr);
          await updateMediaItemFields(user.uid, mediaId, {
            processingStatus: 'error',
            processingError: errMsg,
          });
          showToast(`Video uploaded and saved, but AI analysis failed: ${errMsg}`, 'error');
        }
      } else {
        showToast('Video diary uploaded and saved.', 'success');
      }

      await refreshMedia();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      pendingMediaIdRef.current = null;
      uploadedAssetRef.current = null;
      setUploadError(null);
      setPreviewUrl(null);
      setCapturedBlob(null);
      setTitle('');
      setElapsedSec(0);
      setRecordState('idle');
    } catch (err) {
      const msg = getUserFriendlyError(err);
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
      setWorkflowStep(null);
      setUploadPct(null);
    }
  };

  const handleSaveDraftToJournal = async (item: MediaItem) => {
    if (!user || !item.aiDraft) return;
    try {
      const moodVal = (item.aiSuggestedMood || 'neutral') as MoodType;
      const journalId = await saveJournal(user.uid, {
        title: item.title,
        content: item.aiDraft,
        summary: item.aiSummary || item.aiDraft.slice(0, 180),
        date: item.date,
        mood: moodVal,
        moodIntensity: 6,
        tags: item.aiSuggestedTags || ['video-diary'],
        mediaIds: [item.id],
        isDraft: false,
        isFavorite: false,
      });
      await updateMediaItemFields(user.uid, item.id, { journalId });
      await Promise.all([refreshJournals(), refreshMedia()]);
      showToast('Diary draft saved to your journal.', 'success');
      onOpenJournal?.(journalId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save draft.', 'error');
    }
  };

  const handleRetryAnalysis = async (item: MediaItem) => {
    if (!user || !item.storageUrl) {
      showToast('Video file URL is unavailable for retry.', 'error');
      return;
    }
    setRetryingId(item.id);
    try {
      await updateMediaItemFields(user.uid, item.id, {
        processingStatus: 'processing',
        processingError: '',
      });
      const resp = await fetch(item.storageUrl);
      if (!resp.ok) throw new Error(`Could not fetch saved video (HTTP ${resp.status}).`);
      const rawBlob = await resp.blob();
      const ext = item.cloudinaryFormat || (item.mimeType?.split('/')[1] || 'mp4');
      const fileName = `${item.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'video'}.${ext}`;
      const mime = normalizeMediaMimeType(item.mimeType || rawBlob.type, fileName) || 'video/mp4';
      const videoBlob = new Blob([rawBlob], { type: mime });
      const analysis = await analyzeVideoFile(videoBlob, fileName);
      const updatedFields = {
        transcript: analysis.transcript,
        aiSummary: analysis.summary,
        aiEvents: analysis.events,
        aiThemes: analysis.emotionalThemes,
        aiSuggestedMood: analysis.suggestedMood,
        aiSuggestedTags: analysis.suggestedTags,
        aiDraft: analysis.journalDraft,
        processingStatus: 'completed' as const,
        processingError: '',
      };
      await updateMediaItemFields(user.uid, item.id, updatedFields);
      setSelectedVideo((prev) => (prev?.id === item.id ? { ...prev, ...updatedFields } : prev));
      await refreshMedia();
      showToast('Video analysis completed.', 'success');
    } catch (err) {
      const msg = getUserFriendlyError(err);
      await updateMediaItemFields(user.uid, item.id, {
        processingStatus: 'error',
        processingError: msg,
      }).catch(() => {});
      setSelectedVideo((prev) =>
        prev?.id === item.id ? { ...prev, processingStatus: 'error', processingError: msg } : prev
      );
      await refreshMedia().catch(() => {});
      showToast(`Analysis retry failed: ${msg}`, 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleteTarget) return;
    try {
      await deleteUserMediaFile({
        publicId: deleteTarget.cloudinaryPublicId || deleteTarget.storagePath,
        resourceType: deleteTarget.cloudinaryResourceType || 'video',
      });
      await deleteMediaRecord(user.uid, deleteTarget.id);
      if (selectedVideo?.id === deleteTarget.id) setSelectedVideo(null);
      await refreshMedia();
      showToast('Video diary deleted.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete video.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-display text-3xl font-normal">Daily video diary</h1>
          <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C] mt-1">
            Record or upload a personal reflection. Gemini extracts your transcript, themes, and a diary draft.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] text-sm font-medium transition-colors"
          >
            <Upload className="w-4 h-4" />
            Upload video
          </button>
          {!cameraActive && recordState === 'idle' && (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-sm font-medium transition-colors"
            >
              <Camera className="w-4 h-4" />
              Open camera
            </button>
          )}
        </div>
      </header>

      {storageStatus && (!storageStatus.configured || (storageStatus.warnings && storageStatus.warnings.length > 0)) && (
        <div className="p-4 rounded-xl border border-[#FDE68A] dark:border-[#6B4F1D] bg-[#FFFBEB] dark:bg-[#241C0F] text-xs text-[#92400E] dark:text-[#FCD34D] flex items-start gap-2.5 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">
              {storageStatus.configured ? 'Cloudinary configuration warning.' : 'Cloudinary media storage is not configured correctly.'}
            </p>
            <p className="mt-0.5 opacity-90">
              {storageStatus.missingKeys.length > 0
                ? `Add ${storageStatus.missingKeys.join(', ')} to your server environment secrets to enable video uploads and playback. `
                : ''}
              {storageStatus.warnings && storageStatus.warnings.length > 0
                ? `${storageStatus.warnings.join(' ')} `
                : ''}
              Firebase stays on the free Spark plan.
            </p>
          </div>
        </div>
      )}

      {/* Recorder Studio */}
      <section className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] overflow-hidden">
        <div className="relative aspect-video max-h-[460px] w-full bg-[#121513] flex items-center justify-center overflow-hidden">
          {recordState === 'preview' && previewUrl ? (
            <video src={previewUrl} controls className="w-full h-full object-contain bg-black" />
          ) : cameraActive ? (
            <>
              <video ref={liveVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              {(recordState === 'recording' || recordState === 'paused') && (
                <div className="absolute top-4 left-4 px-3 py-1.5 rounded-lg bg-black/65 text-white text-xs font-mono tabular-nums flex items-center gap-2">
                  <span>{recordState === 'paused' ? 'PAUSED' : 'REC'}</span>
                  <span>{formatDuration(elapsedSec)}</span>
                </div>
              )}
            </>
          ) : (
            <div className="relative w-full h-full">
              <SafeImage
                src={ASSETS.videoDiaryPoster}
                alt="Sunlit window seat for quiet video journaling"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-[#141311]/55 flex flex-col items-center justify-center text-center p-6 text-white">
                <Video className="w-8 h-8 mb-3 opacity-90" />
                <p className="font-serif-display text-2xl mb-1.5">Speak honestly to your future self</p>
                <p className="text-xs text-white/80 max-w-md mb-5">
                  Your original recording stays private. AI analysis supports MP4, WebM, MOV, or MKV clips up to 45 MB.
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-5 py-2.5 rounded-xl bg-white text-[#1C1917] text-sm font-medium hover:bg-[#F2F0EB] transition-colors"
                >
                  Enable camera &amp; microphone
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Controls Bar */}
        <div className="p-5 space-y-4">
          {cameraActive && recordState !== 'preview' && (
            <div className="flex items-center justify-center gap-3 flex-wrap">
              {recordState === 'idle' && (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#9F1239] hover:bg-[#881337] text-white text-sm font-medium"
                >
                  <Video className="w-4 h-4" />
                  Start recording
                </button>
              )}
              {(recordState === 'recording' || recordState === 'paused') && (
                <>
                  <button
                    type="button"
                    onClick={togglePause}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-sm font-medium"
                  >
                    {recordState === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {recordState === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2F5D50] text-white text-sm font-medium"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    Stop &amp; preview
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setRecordState('idle');
                }}
                className="px-4 py-2.5 rounded-xl text-sm text-[#6E6A63]"
              >
                Close camera
              </button>
            </div>
          )}

          {recordState === 'preview' && capturedBlob && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Give this video diary a title..."
                  className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm"
                />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] bg-[#FAF9F6] dark:bg-[#121513] text-sm font-mono"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                  <input
                    type="checkbox"
                    checked={runAiAnalysis}
                    onChange={(e) => setRunAiAnalysis(e.target.checked)}
                    className="accent-[#2F5D50]"
                  />
                  <span>
                    Analyze with Gemini (transcript, summary &amp; diary draft) · {formatBytes(capturedBlob.size)}
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRetake}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveAndAnalyze}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-xs font-medium disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {busy ? 'Processing...' : runAiAnalysis ? 'Save & analyze' : 'Save video'}
                  </button>
                </div>
              </div>

              {uploadError && (
                <div className="p-3.5 rounded-xl border border-[#FECACA] dark:border-[#5B2127] bg-[#FFF5F5] dark:bg-[#2A1517] text-xs text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed">
                  {uploadError}
                </div>
              )}

              {workflowStep && (
                <div className="p-3.5 rounded-xl bg-[#F5F3EE] dark:bg-[#1F2421] text-xs space-y-2">
                  <div className="flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2F5D50]" />
                    <span>{workflowStep}</span>
                  </div>
                  {uploadPct !== null && (
                    <div className="w-full h-1.5 rounded-full bg-[#E6E2DA] dark:bg-[#2A302C] overflow-hidden">
                      <div
                        className="h-full bg-[#2F5D50] dark:bg-[#6BA894] transition-all"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Saved Video Diaries */}
      <section className="space-y-4">
        <h2 className="font-serif-display text-2xl font-normal">Saved video diaries</h2>

        {videoEntries.length === 0 ? (
          <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-10 text-center text-sm text-[#6E6A63] dark:text-[#9EA39C]">
            No video diaries saved yet. Record or upload your first clip above.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 space-y-2.5">
              {videoEntries.map((item) => {
                const active = selectedVideo?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedVideo(item);
                      setEditingMeta(false);
                    }}
                    className={`cursor-pointer p-4 rounded-2xl border transition-colors ${
                      active
                        ? 'border-[#2F5D50] bg-[#E6EFEC]/50 dark:bg-[#1C2E28]/50'
                        : 'border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] hover:border-[#2F5D50]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{item.title}</p>
                        <p className="text-xs font-mono tabular-nums text-[#6E6A63] dark:text-[#9EA39C] mt-0.5">
                          {formatDateShort(item.date)} · {formatBytes(item.sizeBytes)}
                          {item.aiSuggestedMood ? ` · ${item.aiSuggestedMood}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(item);
                        }}
                        aria-label="Delete video diary"
                        className="p-1.5 rounded text-[#6E6A63] hover:text-[#9F1239]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {item.aiSummary && (
                      <p className="text-xs text-[#6E6A63] dark:text-[#9EA39C] line-clamp-2 mt-2 leading-relaxed">
                        {item.aiSummary}
                      </p>
                    )}
                    {item.processingStatus === 'error' && (
                      <div className="mt-2 space-y-1.5">
                        <p className="text-xs text-[#9F1239] dark:text-[#FCA5A5]">
                          Analysis error: {item.processingError}
                        </p>
                        {item.storageUrl && (
                          <button
                            type="button"
                            disabled={retryingId === item.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRetryAnalysis(item);
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline disabled:opacity-50"
                          >
                            {retryingId === item.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3" />
                            )}
                            {retryingId === item.id ? 'Analyzing...' : 'Retry AI analysis'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-7">
              {selectedVideo ? (
                <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-6 space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono tabular-nums text-[#6E6A63] dark:text-[#9EA39C]">
                        {selectedVideo.date} · {formatDuration(selectedVideo.durationSeconds)}
                      </p>
                      <h3 className="font-serif-display text-2xl font-medium mt-1">{selectedVideo.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        try {
                          const nextFav = !selectedVideo.isFavorite;
                          await updateMediaItemFields(user.uid, selectedVideo.id, {
                            isFavorite: nextFav,
                          });
                          setSelectedVideo({ ...selectedVideo, isFavorite: nextFav });
                          await refreshMedia();
                        } catch (err) {
                          showToast(getUserFriendlyError(err), 'error');
                        }
                      }}
                      className="p-2 rounded-lg hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          selectedVideo.isFavorite ? 'fill-[#B45309] text-[#B45309]' : 'text-[#6E6A63]'
                        }`}
                      />
                    </button>
                  </div>

                  {editingMeta ? (
                    <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#121513] border border-[#E6E2DA] dark:border-[#2A302C] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Video title"
                          className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-sm"
                        />
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="px-3 py-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-xs font-mono"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Add a personal note or caption..."
                        className="w-full px-3 py-2 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMeta(false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-[#6E6A63]"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingMeta}
                          onClick={() => void handleSaveMeta()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingMeta ? 'Saving...' : 'Save changes'}
                        </button>
                      </div>
                    </div>
                  ) : selectedVideo.description ? (
                    <p className="text-sm text-[#6E6A63] dark:text-[#9EA39C]">{selectedVideo.description}</p>
                  ) : null}

                  {selectedVideo.storageUrl ? (
                    <video
                      src={selectedVideo.storageUrl}
                      controls
                      className="w-full rounded-xl bg-black max-h-[340px]"
                    />
                  ) : (
                    <div className="p-6 rounded-xl bg-[#F5F3EE] dark:bg-[#1F2421] text-xs text-[#6E6A63] dark:text-[#9EA39C]">
                      Video playback URL is unavailable because Cloudinary upload did not complete.
                    </div>
                  )}

                  {/* Connected workflow actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleGallery(selectedVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        selectedVideo.inGallery !== false
                          ? 'border-[#2F5D50]/40 bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 text-[#2F5D50] dark:text-[#6BA894]'
                          : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                      }`}
                    >
                      <Images className="w-3.5 h-3.5" />
                      {selectedVideo.inGallery !== false ? 'In Gallery' : 'Save to Gallery'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleMemory(selectedVideo)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        selectedVideo.isMemory
                          ? 'border-[#2F5D50]/40 bg-[#E6EFEC]/60 dark:bg-[#1C2E28]/60 text-[#2F5D50] dark:text-[#6BA894]'
                          : 'border-[#E6E2DA] dark:border-[#2A302C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${selectedVideo.isMemory ? 'fill-current' : ''}`} />
                      {selectedVideo.isMemory ? 'In Memories' : 'Save to Memories'}
                    </button>
                    {onOpenMemories && (
                      <button
                        type="button"
                        onClick={() => onOpenMemories(selectedVideo.monthKey)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Generate Recap
                      </button>
                    )}
                    {selectedVideo.journalId && onOpenJournal ? (
                      <button
                        type="button"
                        onClick={() => onOpenJournal(selectedVideo.journalId!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2F5D50]/40 text-[#2F5D50] dark:text-[#6BA894] text-xs font-medium hover:bg-[#E6EFEC]/50 dark:hover:bg-[#1C2E28]/50"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Open Linked Journal
                      </button>
                    ) : selectedVideo.aiDraft ? (
                      <button
                        type="button"
                        onClick={() => void handleSaveDraftToJournal(selectedVideo)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Generate Journal from Video
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => startEditingVideo(selectedVideo)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E2DA] dark:border-[#2A302C] text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Continue Editing
                    </button>
                    <SendToVaultButton
                      target={{ type: 'media', item: selectedVideo, vaultKind: 'video-diary' }}
                      label="Vault"
                      onMoved={async () => {
                        setSelectedVideo(null);
                        await refreshMedia();
                      }}
                    />
                  </div>

                  {selectedVideo.processingStatus === 'error' && selectedVideo.storageUrl && (
                    <div className="p-3.5 rounded-xl border border-[#FECACA] dark:border-[#5B2127] bg-[#FFF5F5] dark:bg-[#2A1517] flex items-center justify-between gap-3">
                      <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                        Analysis error: {selectedVideo.processingError}
                      </p>
                      <button
                        type="button"
                        disabled={retryingId === selectedVideo.id}
                        onClick={() => void handleRetryAnalysis(selectedVideo)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2F5D50] text-white text-xs font-medium shrink-0 disabled:opacity-50"
                      >
                        {retryingId === selectedVideo.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        Retry
                      </button>
                    </div>
                  )}

                  {selectedVideo.aiSummary && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">AI summary</h4>
                      <p className="text-sm leading-relaxed">{selectedVideo.aiSummary}</p>
                    </div>
                  )}

                  {selectedVideo.transcript && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">Transcript</h4>
                      <p className="text-sm leading-relaxed text-[#6E6A63] dark:text-[#9EA39C] whitespace-pre-wrap">
                        {selectedVideo.transcript}
                      </p>
                    </div>
                  )}

                  {selectedVideo.aiThemes && selectedVideo.aiThemes.length > 0 && (
                    <div className="space-y-1">
                      <h4 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">
                        Possible emotional themes (AI suggestion)
                      </h4>
                      <p className="text-sm">{selectedVideo.aiThemes.join(' · ')}</p>
                    </div>
                  )}

                  {selectedVideo.aiDraft && (
                    <div className="pt-4 border-t border-[#E6E2DA] dark:border-[#2A302C] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-medium text-[#6E6A63] dark:text-[#9EA39C]">
                          Generated diary draft
                        </h4>
                        <button
                          type="button"
                          onClick={() => handleSaveDraftToJournal(selectedVideo)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F5D50] dark:text-[#6BA894] hover:underline"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          Save to journal
                        </button>
                      </div>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{selectedVideo.aiDraft}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] p-10 text-center text-sm text-[#6E6A63]">
                  Select a saved video diary on the left to watch it and view its Gemini notes.
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete video diary permanently?"
        description="This permanently deletes the single video file from Cloudinary along with its AI transcript and summary. References to this video in your Gallery, Memories, and linked Journal entries will stop showing playback."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
