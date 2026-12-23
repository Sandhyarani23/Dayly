import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import { transcribeAudioBlob } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { VoiceAccessConsent } from '../types';

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  label?: string;
}

function getStorageKey(uid?: string) {
  return `solis_voice_consent_${uid || 'default'}`;
}

export function getSavedVoiceConsent(uid?: string, settingsConsent?: VoiceAccessConsent): VoiceAccessConsent {
  if (settingsConsent === 'granted' || settingsConsent === 'denied') return settingsConsent;
  try {
    const local = window.localStorage.getItem(getStorageKey(uid));
    if (local === 'granted' || local === 'denied') return local;
  } catch {
    // ignore storage errors
  }
  return 'unset';
}

export function setLocalVoiceConsent(uid: string | undefined, value: VoiceAccessConsent) {
  try {
    if (value === 'unset') {
      window.localStorage.removeItem(getStorageKey(uid));
    } else {
      window.localStorage.setItem(getStorageKey(uid), value);
    }
  } catch {
    // ignore storage errors
  }
}

export function VoiceInputButton({ onTranscript, disabled, label }: VoiceInputButtonProps) {
  const { user, settings, saveSettings } = useAuth();
  const { showToast } = useToast();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [showConsentPrompt, setShowConsentPrompt] = useState(false);
  const [consentDeniedNotice, setConsentDeniedNotice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showConsentPrompt && !consentDeniedNotice) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowConsentPrompt(false);
        setConsentDeniedNotice(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showConsentPrompt, consentDeniedNotice]);

  const persistConsent = async (value: VoiceAccessConsent) => {
    setLocalVoiceConsent(user?.uid, value);
    if (user?.emailVerified) {
      try {
        await saveSettings({ voiceAccessConsent: value });
      } catch {
        // Local persistence still remembers the user's choice immediately
      }
    }
  };

  const beginCapture = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported in this browser.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      await persistConsent('granted');
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;

        setTranscribing(true);
        try {
          const ext = (recorder.mimeType || 'audio/webm').includes('mp4') ? 'm4a' : 'webm';
          const res = await transcribeAudioBlob(blob, `voice.${ext}`);
          if (res.transcript) {
            onTranscript(res.transcript);
          } else {
            showToast('No speech was detected in the recording.', 'info');
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Transcription failed.', 'error');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      if (/denied|notallowed/i.test(msg)) {
        await persistConsent('denied');
      }
      showToast(`Could not access microphone: ${msg}`, 'error');
    }
  };

  const handleMicClick = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    const savedConsent = getSavedVoiceConsent(user?.uid, settings.voiceAccessConsent);
    if (savedConsent === 'granted') {
      await beginCapture();
      return;
    }

    // If the browser itself already granted microphone permission, save it and start right away
    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (status.state === 'granted') {
          await beginCapture();
          return;
        }
      } catch {
        // Fallback to our saved in-app prompt
      }
    }

    if (savedConsent === 'denied') {
      setConsentDeniedNotice(true);
      return;
    }

    setShowConsentPrompt(true);
  };

  const handleAllow = async () => {
    setShowConsentPrompt(false);
    setConsentDeniedNotice(false);
    await beginCapture();
  };

  const handleDecline = async () => {
    setShowConsentPrompt(false);
    setConsentDeniedNotice(false);
    await persistConsent('denied');
    showToast('Voice access preference saved. You can enable it anytime in Settings.', 'info');
  };

  return (
    <div ref={popoverRef} className="relative shrink-0">
      {showConsentPrompt && (
        <div
          role="dialog"
          aria-label="Allow microphone access"
          className="absolute bottom-full -left-8 sm:left-0 mb-2 w-72 max-w-[calc(100vw-2rem)] p-4 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] shadow-xl z-40 space-y-3"
        >
          <p className="text-xs font-medium text-[#1C1917] dark:text-[#F3F2EE]">
            Allow voice access?
          </p>
          <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed">
            Allow microphone access to talk with your companion. Your choice will be saved so we won&apos;t ask every time.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleDecline}
              className="px-2.5 py-1.5 rounded-lg text-[11px] text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={handleAllow}
              className="px-3 py-1.5 rounded-lg bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-[11px] font-medium"
            >
              Allow &amp; remember
            </button>
          </div>
        </div>
      )}

      {consentDeniedNotice && (
        <div
          role="dialog"
          aria-label="Voice access is turned off"
          className="absolute bottom-full -left-8 sm:left-0 mb-2 w-72 max-w-[calc(100vw-2rem)] p-4 rounded-2xl border border-[#E6E2DA] dark:border-[#2A302C] bg-white dark:bg-[#161917] shadow-xl z-40 space-y-3"
        >
          <p className="text-xs font-medium text-[#1C1917] dark:text-[#F3F2EE]">
            Voice access is turned off
          </p>
          <p className="text-[11px] text-[#6E6A63] dark:text-[#9EA39C] leading-relaxed">
            You previously chose not to enable microphone access. You can turn it back on now or in Companion Preferences.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConsentDeniedNotice(false)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] text-[#6E6A63] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleAllow}
              className="px-3 py-1.5 rounded-lg bg-[#2F5D50] hover:bg-[#254B40] dark:bg-[#6BA894] dark:text-[#0F1110] text-white text-[11px] font-medium"
            >
              Enable voice
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleMicClick}
        disabled={disabled || transcribing}
        aria-label={recording ? 'Stop voice recording' : 'Record voice input'}
        title={recording ? 'Stop recording' : 'Speak using Gemini transcription'}
        className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
          recording
            ? 'bg-[#9F1239] text-white'
            : 'text-[#6E6A63] dark:text-[#9EA39C] hover:bg-[#F2F0EB] dark:hover:bg-[#1F2421] hover:text-[#1C1917] dark:hover:text-[#F3F2EE]'
        }`}
      >
        {transcribing ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : recording ? (
          <Square className="w-3.5 h-3.5 fill-current" />
        ) : (
          <Mic className="w-4 h-4" />
        )}
        {label && <span>{transcribing ? 'Transcribing...' : recording ? 'Stop' : label}</span>}
      </button>
    </div>
  );
}
