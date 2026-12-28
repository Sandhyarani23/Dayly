import { useEffect, useRef, useState } from 'react';
import { Circle, Loader2, Lock, Square, Video, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useVault } from '../../contexts/VaultContext';
import { useToast } from '../../contexts/ToastContext';
import { saveEncryptedVaultItem } from '../../lib/vault';

interface VaultRecorderModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function VaultRecorderModal({ open, onClose, onSaved }: VaultRecorderModalProps) {
  const { user } = useAuth();
  const { dek } = useVault();
  const { showToast } = useToast();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setRecordedBlob(null);
      setPreviewUrl(null);
      setRecording(false);
      setElapsed(0);
      setTitle('');
      setError(null);
      return;
    }

    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setError('Camera or microphone permission is required to record a private video diary.');
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open]);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  if (!open) return null;

  const startRecording = () => {
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    setError(null);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType.split(';')[0] });
      setRecordedBlob(blob);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
      stopStream();
    };
    recorderRef.current = rec;
    rec.start();
    setElapsed(0);
    setRecording(true);
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleSaveEncrypted = async () => {
    if (!user?.uid || !dek || !recordedBlob) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    try {
      await saveEncryptedVaultItem({
        uid: user.uid,
        dek,
        kind: 'video-diary',
        payload: {
          title: title.trim() || `Private Video Diary ${new Date().toLocaleDateString()}`,
          body: 'Recorded directly inside Solis Private Vault (encrypted client-side before upload).',
          mimeType: recordedBlob.type || 'video/webm',
          fileName: `private-diary-${Date.now()}.webm`,
          durationSeconds: elapsed,
          originalSection: 'vault',
        },
        rawFile: recordedBlob,
        onProgress: setProgress,
      });
      showToast('Encrypted video diary saved to Private Vault.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save encrypted video.');
    } finally {
      setUploading(false);
    }
  };

  const formatTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-3xl border border-[#D8C9EC] dark:border-[#3D2F53] bg-[#FCF9FF] dark:bg-[#171120] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#2E1F47] dark:text-[#F4EEFC]">
            <Video className="w-4 h-4 text-[#4B2E83] dark:text-[#C4AFE9]" />
            <h3 className="font-serif-display text-xl">Record Private Video Diary</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-black/5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#6B5B82] dark:text-[#BFAFD6] flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#4B2E83] dark:text-[#C4AFE9]" />
          Video stays strictly in memory until encrypted with AES-256-GCM before upload.
        </p>

        <div className="relative aspect-video rounded-2xl overflow-hidden bg-black">
          {previewUrl ? (
            <video src={previewUrl} controls playsInline className="w-full h-full object-cover" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover scale-x-[-1]"
            />
          )}
          {recording && (
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-rose-600/90 text-white text-xs font-mono flex items-center gap-1.5">
              <Circle className="w-2.5 h-2.5 fill-white" />
              {formatTime(elapsed)}
            </span>
          )}
        </div>

        {recordedBlob && (
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title for this private video diary..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4C5E8] dark:border-[#413257] bg-white dark:bg-[#110C18] text-sm focus:outline-none focus:border-[#4B2E83]"
          />
        )}

        {error && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          {!recordedBlob ? (
            recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="px-5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium flex items-center gap-2"
              >
                <Square className="w-3.5 h-3.5 fill-white" />
                Stop Recording
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                className="px-5 py-2.5 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] text-white text-sm font-medium flex items-center gap-2"
              >
                <Circle className="w-3.5 h-3.5 fill-rose-400 text-rose-400" />
                Start Recording
              </button>
            )
          ) : (
            <button
              type="button"
              disabled={uploading}
              onClick={handleSaveEncrypted}
              className="px-5 py-2.5 rounded-2xl bg-[#4B2E83] hover:bg-[#3C2469] disabled:opacity-60 text-white text-sm font-medium flex items-center gap-2"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              {uploading ? `Encrypting & uploading ${progress}%...` : 'Encrypt & Save to Vault'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
