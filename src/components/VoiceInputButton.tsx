import { useRef, useState } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import { transcribeAudioBlob } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  label?: string;
}

export function VoiceInputButton({ onTranscript, disabled, label }: VoiceInputButtonProps) {
  const { showToast } = useToast();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported in this browser.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
      showToast(`Could not access microphone: ${msg}`, 'error');
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  return (
    <button
      type="button"
      onClick={recording ? stopRecording : startRecording}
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
  );
}
