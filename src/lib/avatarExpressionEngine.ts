import type { AvatarEmotion, AvatarGesture } from '../types';
import type { LiveVoiceState } from './liveVoiceClient';

export interface ExpressionSnapshot {
  emotion: AvatarEmotion;
  gesture: AvatarGesture;
  gestureStrength: number;
  valence: number; // -1 (sad/concerned) to +1 (happy/warm)
  arousal: number; // 0 (calm) to 1 (excited)
  talkingHeadMood: string;
  talkingHeadGesture: string | null;
  label: string;
}

const EMOTION_LABELS: Record<AvatarEmotion, string> = {
  neutral: 'Attentive',
  greeting: 'Welcoming',
  happy: 'Happy',
  warm: 'Warm',
  excited: 'Excited',
  thoughtful: 'Thoughtful',
  empathetic: 'Empathetic',
  sad: 'Gentle',
  curious: 'Curious',
  calm: 'Calm',
  surprised: 'Surprised',
};

const EMOTION_TO_TALKINGHEAD_MOOD: Record<AvatarEmotion, string> = {
  neutral: 'neutral',
  greeting: 'happy',
  happy: 'happy',
  warm: 'love',
  excited: 'happy',
  thoughtful: 'neutral',
  empathetic: 'sad',
  sad: 'sad',
  curious: 'neutral',
  calm: 'neutral',
  surprised: 'fear',
};

const GESTURE_TO_TALKINGHEAD: Record<AvatarGesture, string | null> = {
  idle: null,
  wave: 'handup',
  greet: 'namaste',
  explain: 'side',
  nod: 'thumbup',
  shake_head: 'thumbdown',
  think: 'index',
  heart_warm: 'namaste',
  shrug: 'shrug',
  celebrate: 'ok',
  listen_lean: null,
};

interface KeywordRule {
  re: RegExp;
  emotion: AvatarEmotion;
  gesture: AvatarGesture;
  valence: number;
  arousal: number;
  priority: number;
}

const RULES: KeywordRule[] = [
  {
    re: /\b(hello|hi there|hey there|good morning|good afternoon|good evening|welcome back|nice to see you|great to see you|goodbye|bye for now|see you soon|take care)\b/i,
    emotion: 'greeting',
    gesture: 'wave',
    valence: 0.78,
    arousal: 0.62,
    priority: 9,
  },
  {
    re: /\b(congratulations|congrats|amazing|awesome|fantastic|wonderful|so proud|brilliant|celebrate|yay|hooray|thrilled|excited)\b/i,
    emotion: 'excited',
    gesture: 'celebrate',
    valence: 0.95,
    arousal: 0.88,
    priority: 8,
  },
  {
    re: /\b(i understand|i hear you|that sounds (hard|tough|heavy|exhausting|painful)|i'm so sorry|sending you warmth|here for you|it makes complete sense|be gentle with yourself)\b/i,
    emotion: 'empathetic',
    gesture: 'heart_warm',
    valence: -0.25,
    arousal: 0.35,
    priority: 8,
  },
  {
    re: /\b(happy|glad|smile|joy|grateful|thankful|appreciate|lovely|delighted|love that|heartwarming|sweet)\b/i,
    emotion: 'happy',
    gesture: 'nod',
    valence: 0.82,
    arousal: 0.56,
    priority: 6,
  },
  {
    re: /\b(warm|comfort|kind|peaceful|safe|grounded|proud of you|gentle|breathe|slow down|calm)\b/i,
    emotion: 'warm',
    gesture: 'heart_warm',
    valence: 0.62,
    arousal: 0.25,
    priority: 5,
  },
  {
    re: /\b(sad|lonely|hurt|grief|miss|crying|overwhelmed|anxious|worried|stressed|drained|tired|struggling)\b/i,
    emotion: 'sad',
    gesture: 'heart_warm',
    valence: -0.58,
    arousal: 0.28,
    priority: 7,
  },
  {
    re: /\b(wow|whoa|really\?|no way|unexpected|surprising|incredible|oh!)\b/i,
    emotion: 'surprised',
    gesture: 'shrug',
    valence: 0.35,
    arousal: 0.82,
    priority: 7,
  },
  {
    re: /\b(because|first|second|third|for example|here's how|let me explain|notice that|one way|in other words|basically|step|means that)\b/i,
    emotion: 'thoughtful',
    gesture: 'explain',
    valence: 0.22,
    arousal: 0.45,
    priority: 5,
  },
  {
    re: /\b(perhaps|maybe|not sure|depends|hard to say|either way|on the other hand|who knows)\b/i,
    emotion: 'curious',
    gesture: 'shrug',
    valence: 0.1,
    arousal: 0.4,
    priority: 4,
  },
  {
    re: /\b(yes|exactly|definitely|absolutely|of course|agree|right|makes sense|totally)\b/i,
    emotion: 'happy',
    gesture: 'nod',
    valence: 0.55,
    arousal: 0.45,
    priority: 4,
  },
  {
    re: /\b(no|not quite|actually not|unfortunately not|can't)\b/i,
    emotion: 'thoughtful',
    gesture: 'shake_head',
    valence: -0.15,
    arousal: 0.38,
    priority: 3,
  },
];

export function analyzeConversationExpression(params: {
  text: string;
  role: 'user' | 'assistant';
  voiceState: LiveVoiceState;
  manualGesture?: AvatarGesture | null;
}): ExpressionSnapshot {
  const { text, role, voiceState, manualGesture } = params;
  const trimmed = (text || '').trim();

  // Default state-driven posture
  let emotion: AvatarEmotion = 'neutral';
  let gesture: AvatarGesture = 'idle';
  let valence = 0.25;
  let arousal = 0.32;
  let gestureStrength = 0.72;

  if (voiceState === 'connecting' || voiceState === 'ready') {
    emotion = 'greeting';
    gesture = 'wave';
    valence = 0.72;
    arousal = 0.55;
  } else if (voiceState === 'listening') {
    emotion = 'warm';
    gesture = 'listen_lean';
    valence = 0.38;
    arousal = 0.32;
  } else if (voiceState === 'processing') {
    emotion = 'thoughtful';
    gesture = 'think';
    valence = 0.15;
    arousal = 0.4;
  } else if (voiceState === 'interrupted') {
    emotion = 'surprised';
    gesture = 'nod';
    valence = 0.25;
    arousal = 0.6;
  } else if (voiceState === 'speaking') {
    emotion = 'warm';
    gesture = 'explain';
    valence = 0.42;
    arousal = 0.52;
  } else if (voiceState === 'paused') {
    emotion = 'calm';
    gesture = 'idle';
    valence = 0.15;
    arousal = 0.12;
  }

  // Refine using meaning & emotional context of recent text
  if (trimmed.length > 0) {
    let best: KeywordRule | null = null;
    for (const rule of RULES) {
      if (rule.re.test(trimmed)) {
        if (!best || rule.priority > best.priority) {
          best = rule;
        }
      }
    }

    if (best) {
      emotion = best.emotion;
      valence = best.valence;
      arousal = best.arousal;
      if (role === 'user') {
        // When user expresses sadness or happiness, avatar responds empathetically / warmly
        if (best.emotion === 'sad') {
          emotion = 'empathetic';
          gesture = 'listen_lean';
        } else if (best.emotion === 'greeting') {
          gesture = 'wave';
        } else if (best.emotion === 'happy' || best.emotion === 'excited') {
          emotion = 'happy';
          gesture = 'nod';
        } else {
          gesture = 'listen_lean';
        }
      } else {
        gesture = best.gesture;
      }
    } else if (trimmed.includes('?')) {
      emotion = 'curious';
      gesture = role === 'assistant' ? 'explain' : 'listen_lean';
      valence = 0.35;
      arousal = 0.46;
    } else if (trimmed.includes('!') && role === 'assistant') {
      emotion = 'happy';
      gesture = 'nod';
      valence = 0.68;
      arousal = 0.62;
    }
  }

  if (manualGesture) {
    gesture = manualGesture;
    gestureStrength = 1.0;
    if (manualGesture === 'wave' || manualGesture === 'greet') emotion = 'greeting';
    else if (manualGesture === 'celebrate') emotion = 'excited';
    else if (manualGesture === 'heart_warm') emotion = 'warm';
    else if (manualGesture === 'think') emotion = 'thoughtful';
    else if (manualGesture === 'nod') emotion = 'happy';
  }

  return {
    emotion,
    gesture,
    gestureStrength,
    valence,
    arousal,
    talkingHeadMood: EMOTION_TO_TALKINGHEAD_MOOD[emotion],
    talkingHeadGesture: GESTURE_TO_TALKINGHEAD[gesture],
    label: EMOTION_LABELS[emotion],
  };
}

export function getEmotionLabel(emotion: AvatarEmotion): string {
  return EMOTION_LABELS[emotion] || 'Attentive';
}
