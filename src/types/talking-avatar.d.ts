declare module '@met4citizen/talkinghead' {
  export interface TalkingHeadOptions {
    ttsEndpoint?: string | null;
    lipsyncModules?: string[];
    lipsyncLang?: string;
    cameraView?: 'full' | 'mid' | 'upper' | 'head';
    cameraDistance?: number;
    cameraX?: number;
    cameraY?: number;
    cameraRotateX?: number;
    cameraRotateY?: number;
    cameraRotateEnable?: boolean;
    cameraPanEnable?: boolean;
    cameraZoomEnable?: boolean;
    avatarMood?: string;
    avatarMute?: boolean;
    lightAmbientColor?: number;
    lightAmbientIntensity?: number;
    lightDirectColor?: number;
    lightDirectIntensity?: number;
    lightDirectPhi?: number;
    lightDirectTheta?: number;
    lightSpotIntensity?: number;
    lightSpotColor?: number;
    pcmSampleRate?: number;
    mixerGainSpeech?: number;
    modelFPS?: number;
    modelPixelRatio?: number;
    update?: (dt: number) => void;
    dracoEnabled?: boolean;
  }

  export interface TalkingHeadAvatarConfig {
    url: string;
    body?: 'M' | 'F';
    avatarMood?: string;
    lipsyncLang?: string;
    ttsLang?: string;
    ttsVoice?: string;
    baseline?: Record<string, number>;
    retarget?: Record<string, unknown>;
  }

  export interface TalkingHeadMorphEntry {
    newvalue: number;
    needsUpdate: boolean;
    [key: string]: unknown;
  }

  export class TalkingHead {
    audioCtx: AudioContext;
    audioSpeechGainNode: GainNode;
    audioReverbNode: AudioNode;
    mtAvatar: Record<string, TalkingHeadMorphEntry>;
    scene: unknown;
    armature: unknown;
    constructor(node: HTMLElement, options?: TalkingHeadOptions);
    showAvatar(
      avatar: TalkingHeadAvatarConfig,
      onprogress?: ((ev: ProgressEvent) => void) | null,
      onpreprocess?: ((gltf: unknown) => void) | null
    ): Promise<void>;
    setView(view: 'full' | 'mid' | 'upper' | 'head', opt?: Record<string, unknown> | null): void;
    setLighting(opt: Record<string, unknown>): void;
    setMood(mood: string): void;
    playGesture(name: string, dur?: number, mirror?: boolean, ms?: number): void;
    playAnimation(
      url: string,
      onprogress?: ((ev: ProgressEvent) => void) | null,
      dur?: number,
      ndx?: number,
      scale?: number
    ): Promise<void>;
    stopGesture(ms?: number): void;
    lookAt(x: number | null, y: number | null, t?: number): void;
    lookAtCamera(t?: number): void;
    speakWithHands(): void;
    start(): void;
    stop(): void;
    streamStart(
      opt?: Record<string, unknown>,
      onAudioStart?: (() => void) | null,
      onAudioEnd?: (() => void) | null,
      onSubtitles?: ((text: string) => void) | null,
      onMetrics?: ((m: unknown) => void) | null
    ): Promise<void>;
    streamAudio(r: Record<string, unknown>): void;
    streamInterrupt(): void;
    streamStop(): void;
    setMixerGain(speech?: number | null, background?: number | null, fadeSecs?: number): void;
  }
}

declare module '@met4citizen/headaudio' {
  export interface HeadAudioOptions {
    visemeMinMs?: number;
    visemeMaxs?: number[];
    processorOptions?: Record<string, unknown>;
    parameterData?: {
      vadGateActiveDb?: number;
      vadGateInactiveDb?: number;
      [key: string]: number | undefined;
    };
  }

  export class HeadAudio extends AudioWorkletNode {
    onvalue: ((key: string, value: number) => void) | null;
    onstarted: (() => void) | null;
    onended: (() => void) | null;
    constructor(audioCtx: BaseAudioContext, options?: HeadAudioOptions);
    loadModel(url: string): Promise<void>;
    update(dt: number): void;
    start(): void;
    stop(): void;
    calibrate(): void;
    resetAll(): void;
    resetTimer(): void;
  }
}
