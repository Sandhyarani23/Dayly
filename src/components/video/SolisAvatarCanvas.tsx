import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TalkingHead } from '@met4citizen/talkinghead';
import { buildAvatarRig, disposeAvatarRig, type AvatarRig } from '../../lib/avatarBuilder';
import { getVideoBackground } from '../../lib/avatarPresets';
import type {
  AvatarAppearanceConfig,
  AvatarEmotion,
  AvatarGesture,
  OculusVisemeState,
} from '../../types';
import type { LiveVoiceState } from '../../lib/liveVoiceClient';

export interface SolisAvatarCanvasProps {
  appearance: AvatarAppearanceConfig;
  voiceState: LiveVoiceState;
  emotion: AvatarEmotion;
  gesture: AvatarGesture;
  talkingHeadMood: string;
  talkingHeadGesture: string | null;
  gestureTriggerKey: number;
  visemeRef: React.MutableRefObject<OculusVisemeState>;
  onEngineStatus?: (status: {
    engine: 'procedural' | 'talkinghead-glb';
    message?: string;
    error?: string;
  }) => void;
}

const DEFAULT_VISEME: OculusVisemeState = {
  open: 0,
  wide: 0,
  round: 0,
  closed: 0,
  energy: 0,
  source: 'idle',
  raw: {},
};

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(name);
    }
  } catch {
    // Ignore extension errors
  }
  return false;
}

export function SolisAvatarCanvas({
  appearance,
  voiceState,
  emotion,
  gesture,
  talkingHeadMood,
  talkingHeadGesture,
  gestureTriggerKey,
  visemeRef,
  onEngineStatus,
}: SolisAvatarCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [glbLoading, setGlbLoading] = useState(false);

  // Mutable live state refs so React re-renders NEVER tear down the WebGL context
  const liveRef = useRef({
    voiceState,
    emotion,
    gesture,
    talkingHeadMood,
    talkingHeadGesture,
    autoGestures: appearance.autoGestures,
    pointerX: 0,
    pointerY: 0,
  });
  liveRef.current.voiceState = voiceState;
  liveRef.current.emotion = emotion;
  liveRef.current.gesture = gesture;
  liveRef.current.talkingHeadMood = talkingHeadMood;
  liveRef.current.talkingHeadGesture = talkingHeadGesture;
  liveRef.current.autoGestures = appearance.autoGestures;

  const talkingHeadRef = useRef<TalkingHead | null>(null);
  const lastGestureKeyRef = useRef(0);
  const activeGestureUntilRef = useRef(0);
  const activeGestureNameRef = useRef<AvatarGesture>('idle');

  useEffect(() => {
    if (gestureTriggerKey !== lastGestureKeyRef.current) {
      lastGestureKeyRef.current = gestureTriggerKey;
      activeGestureNameRef.current = gesture;
      activeGestureUntilRef.current = performance.now() + 2600;
      if (talkingHeadRef.current && talkingHeadGesture) {
        try {
          talkingHeadRef.current.playGesture(talkingHeadGesture, 2.4, false, 700);
        } catch {
          // ignore
        }
      }
    }
  }, [gestureTriggerKey, gesture, talkingHeadGesture]);

  // Update TalkingHead mood / animation smoothly when in GLB mode
  useEffect(() => {
    const head = talkingHeadRef.current;
    if (!head) return;
    try {
      head.setMood(talkingHeadMood);
    } catch {
      // ignore
    }
  }, [talkingHeadMood]);

  useEffect(() => {
    const head = talkingHeadRef.current;
    if (!head || !appearance.customAnimationUrl) return;
    head
      .playAnimation(appearance.customAnimationUrl, null, 12, 0, 0.01)
      .catch(() => {
        onEngineStatus?.({
          engine: 'talkinghead-glb',
          error: 'Could not load that Mixamo animation URL. Check CORS and file format (.fbx/.glb).',
        });
      });
  }, [appearance.customAnimationUrl, onEngineStatus]);

  // Track subtle mouse/touch gaze without React re-renders
  useEffect(() => {
    const onPointerMove = (ev: PointerEvent) => {
      const nx = (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (ev.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      liveRef.current.pointerX = Math.max(-1, Math.min(1, nx));
      liveRef.current.pointerY = Math.max(-1, Math.min(1, ny));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  // Engine B: MIT @met4citizen/talkinghead for user-supplied Mixamo-rigged GLB avatars
  const useTalkingHeadGlb =
    appearance.engine === 'talkinghead-glb' && Boolean(appearance.customGlbUrl?.trim());

  useEffect(() => {
    if (!useTalkingHeadGlb) return;
    const container = mountRef.current;
    if (!container) return;

    let cancelled = false;
    let headInstance: TalkingHead | null = null;
    let visemeRaf: number | null = null;
    container.innerHTML = '';
    setWebglError(null);
    setGlbLoading(true);

    const bg = getVideoBackground(appearance.backgroundId);

    const initTalkingHead = async () => {
      try {
        headInstance = new TalkingHead(container, {
          ttsEndpoint: null,
          lipsyncModules: ['en'],
          cameraView: 'upper',
          cameraRotateEnable: true,
          cameraPanEnable: false,
          cameraZoomEnable: true,
          avatarMood: liveRef.current.talkingHeadMood || 'neutral',
          lightAmbientColor: new THREE.Color(bg.hemiSky).getHex(),
          lightAmbientIntensity: bg.hemiIntensity * 1.35,
          lightDirectColor: new THREE.Color(bg.keyColor).getHex(),
          lightDirectIntensity: bg.keyIntensity * 0.9,
          modelPixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        });
        await headInstance.showAvatar({
          url: appearance.customGlbUrl!.trim(),
          avatarMood: liveRef.current.talkingHeadMood || 'neutral',
          lipsyncLang: 'en',
        });
        if (cancelled) {
          headInstance.stop();
          return;
        }
        talkingHeadRef.current = headInstance;
        setGlbLoading(false);
        onEngineStatus?.({
          engine: 'talkinghead-glb',
          message: 'Loaded custom GLB avatar with @met4citizen/talkinghead (MIT).',
        });

        // Push real-time HeadAudio Oculus visemes directly into TalkingHead morph targets
        const pushVisemes = () => {
          if (cancelled || !talkingHeadRef.current) return;
          const v = visemeRef.current || DEFAULT_VISEME;
          const mt = talkingHeadRef.current.mtAvatar;
          if (mt) {
            if (v.source === 'headaudio') {
              for (const [key, val] of Object.entries(v.raw)) {
                if (mt[key]) {
                  mt[key].newvalue = val;
                  mt[key].needsUpdate = true;
                }
              }
            } else {
              // Analyser fallback maps smoothly to core Oculus vowels
              const pairs: Array<[string, number]> = [
                ['viseme_aa', v.open * 0.85],
                ['viseme_O', v.round * 0.72],
                ['viseme_E', v.wide * 0.65],
                ['viseme_PP', v.closed * 0.75],
              ];
              for (const [k, val] of pairs) {
                if (mt[k]) {
                  mt[k].newvalue = val;
                  mt[k].needsUpdate = true;
                }
              }
            }
          }
          visemeRaf = requestAnimationFrame(pushVisemes);
        };
        visemeRaf = requestAnimationFrame(pushVisemes);
      } catch (err) {
        if (!cancelled) {
          setGlbLoading(false);
          const message =
            err instanceof Error
              ? err.message
              : 'Could not load that GLB avatar URL. Falling back to built-in 3D companion.';
          onEngineStatus?.({ engine: 'talkinghead-glb', error: message });
          setWebglError(message);
        }
      }
    };

    void initTalkingHead();

    return () => {
      cancelled = true;
      if (visemeRaf !== null) cancelAnimationFrame(visemeRaf);
      if (headInstance) {
        try {
          headInstance.stop();
        } catch {
          // ignore
        }
      }
      talkingHeadRef.current = null;
      container.innerHTML = '';
    };
  }, [
    useTalkingHeadGlb,
    appearance.customGlbUrl,
    appearance.backgroundId,
    visemeRef,
    onEngineStatus,
  ]);

  // Engine A (Default Guaranteed Zero-404 Engine): Articulated Three.js + Mixamo Bone Rig + HeadAudio Lip-Sync
  useEffect(() => {
    if (useTalkingHeadGlb) return;
    const container = mountRef.current;
    if (!container) return;

    container.innerHTML = '';
    setWebglError(null);
    setGlbLoading(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        powerPreference: 'high-performance',
        alpha: false,
        antialias: true,
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser. Audio conversation still works normally.');
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const bg = getVideoBackground(appearance.backgroundId);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = bg.dark ? 1.08 : 1.02;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError('3D viewport paused briefly. Audio conversation remains active.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bg.skyBottom);
    scene.fog = new THREE.Fog(bg.fogColor, 4.2, 10.5);

    // Always generate studio IBL via RoomEnvironment on every GPU & software GL
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(31, width / height, 0.1, 30);
    camera.position.set(0, 1.48, 2.08);
    camera.lookAt(0, 1.4, 0);
    renderer.setSize(width, height, false);

    // Balanced warm/cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(bg.hemiSky, bg.hemiGround, bg.hemiIntensity);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(bg.keyColor, bg.keyIntensity);
    keyLight.position.set(1.8, 2.6, 2.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 7.5;
      keyLight.shadow.camera.left = -1.6;
      keyLight.shadow.camera.right = 1.6;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = 0.2;
      keyLight.shadow.bias = -0.0006;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(bg.rimColor, bg.dark ? 1.55 : 0.95);
    rimLight.position.set(-2.0, 2.0, -1.5);
    scene.add(rimLight);

    // Soft fill light for warm eye catchlights & gentle under-chin illumination
    const fillLight = new THREE.DirectionalLight('#FFEFE2', 0.48);
    fillLight.position.set(-1.3, 1.2, 2.0);
    scene.add(fillLight);

    const rig: AvatarRig = buildAvatarRig(appearance, bg);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    for (const tex of rig.textures) {
      tex.anisotropy = Math.min(4, maxAniso);
    }
    scene.add(rig.studioGroup);
    scene.add(rig.root);

    // Responsive camera framing
    const updateSize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;
      camera.aspect = aspect;
      // Pull back gracefully on narrow mobile portrait viewports so shoulders & hands stay framed
      const targetZ = aspect < 0.85 ? 2.55 : aspect < 1.15 ? 2.2 : 1.9;
      camera.position.z = targetZ;
      camera.position.y = aspect < 0.85 ? 1.44 : 1.47;
      camera.lookAt(0, 1.38, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObs = new ResizeObserver(updateSize);
    resizeObs.observe(container);
    updateSize();

    // Animation state (zero GC allocations per frame)
    let disposed = false;
    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    // Blink scheduler
    let blinkTimer = 2.4 + Math.random() * 2.5;
    let blinkPhase = 0; // 0 = open, >0 = closing/opening
    let doubleBlinkQueued = false;

    // Smoothed animation channels
    let curOpen = 0;
    let curWide = 0;
    let curRound = 0;
    let curClosed = 0;
    let curSmile = 0.16;
    let curBrowLift = 0;
    let curBrowTilt = 0;
    let curHeadX = 0;
    let curHeadY = 0;
    let curHeadZ = 0;
    let curEyeX = 0;
    let curEyeY = 0;
    let curSpineX = 0;
    let curSpineY = 0;
    let curLArmX = 0.1;
    let curLArmZ = 0.24;
    let curLForeX = -0.32;
    let curLForeZ = -0.05;
    let curLHandZ = 0;
    let curRArmX = 0.1;
    let curRArmZ = -0.24;
    let curRForeX = -0.32;
    let curRForeZ = 0.05;
    let curRHandZ = 0;
    let curLFingerCurl = 0.28;
    let curRFingerCurl = 0.28;
    let curBlush = 0.34;

    const damp = THREE.MathUtils.damp;

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const state = liveRef.current;
      const vis = visemeRef.current || DEFAULT_VISEME;
      const isSpeaking = state.voiceState === 'speaking' || vis.energy > 0.06;
      const isListening = state.voiceState === 'listening';
      const isThinking = state.voiceState === 'processing';
      const isPaused = state.voiceState === 'paused';

      // Determine active gesture (manual trigger overrides for 2.6s)
      const gesture: AvatarGesture =
        now < activeGestureUntilRef.current
          ? activeGestureNameRef.current
          : state.autoGestures
            ? state.gesture
            : 'idle';

      // Breathing & subtle organic sway
      const breathRate = state.emotion === 'excited' ? 1.85 : isPaused ? 0.9 : 1.25;
      const breath = Math.sin(elapsed * breathRate);
      rig.spine2.scale.set(1 + breath * 0.012, 1 + breath * 0.015, 1 + breath * 0.018);
      rig.hips.position.y = 0.9 + Math.sin(elapsed * breathRate) * 0.006;

      // Ambient studio dust drift
      rig.dustPoints.rotation.y = elapsed * 0.018;
      rig.dustPoints.position.y = Math.sin(elapsed * 0.32) * 0.04;

      // 1) Realistic natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkPhase <= 0) {
        blinkPhase = 1.0;
        if (Math.random() < 0.22 && !doubleBlinkQueued) {
          doubleBlinkQueued = true;
          blinkTimer = 0.22;
        } else {
          doubleBlinkQueued = false;
          blinkTimer = 2.6 + Math.random() * 3.6;
        }
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase = Math.max(0, blinkPhase - dt * 5.8);
        blinkAmount = Math.sin(blinkPhase * Math.PI);
      }
      if (isPaused) blinkAmount = Math.max(blinkAmount, 0.72);
      const squint =
        state.emotion === 'happy' || state.emotion === 'excited'
          ? 0.24
          : state.emotion === 'warm'
            ? 0.14
            : 0;
      rig.leftUpperLid.rotation.x = THREE.MathUtils.lerp(-0.58 + squint * 0.35, 0.48, blinkAmount);
      rig.rightUpperLid.rotation.x = THREE.MathUtils.lerp(-0.58 + squint * 0.35, 0.48, blinkAmount);
      rig.leftLowerLid.rotation.x = THREE.MathUtils.lerp(0.42 - squint * 0.32, 0.04, blinkAmount);
      rig.rightLowerLid.rotation.x = THREE.MathUtils.lerp(0.42 - squint * 0.32, 0.04, blinkAmount);

      // 2) Emotional facial expressions (smile, brows, cheek blush)
      let tSmile = 0.16;
      let tBrowLift = 0.0;
      let tBrowTilt = 0.0;
      let tBlush = 0.32;

      switch (state.emotion) {
        case 'greeting':
          tSmile = 0.72;
          tBrowLift = 0.014;
          tBlush = 0.46;
          break;
        case 'happy':
          tSmile = 0.85;
          tBrowLift = 0.01;
          tBlush = 0.56;
          break;
        case 'excited':
          tSmile = 0.96;
          tBrowLift = 0.022;
          tBlush = 0.62;
          break;
        case 'warm':
          tSmile = 0.48;
          tBrowLift = 0.004;
          tBlush = 0.44;
          break;
        case 'empathetic':
          tSmile = -0.18;
          tBrowLift = 0.008;
          tBrowTilt = -0.18;
          tBlush = 0.34;
          break;
        case 'sad':
          tSmile = -0.35;
          tBrowLift = 0.006;
          tBrowTilt = -0.22;
          tBlush = 0.24;
          break;
        case 'curious':
          tSmile = 0.22;
          tBrowLift = 0.018;
          tBrowTilt = 0.08;
          break;
        case 'surprised':
          tSmile = 0.18;
          tBrowLift = 0.028;
          tBlush = 0.42;
          break;
        case 'thoughtful':
          tSmile = 0.08;
          tBrowLift = -0.004;
          tBrowTilt = 0.06;
          break;
        case 'calm':
          tSmile = 0.3;
          break;
        default:
          tSmile = 0.16;
      }

      curSmile = damp(curSmile, tSmile, 7, dt);
      curBrowLift = damp(curBrowLift, tBrowLift + (isSpeaking ? vis.energy * 0.01 : 0), 8, dt);
      curBrowTilt = damp(curBrowTilt, tBrowTilt, 7, dt);
      curBlush = damp(curBlush, tBlush, 4, dt);

      rig.blushMat.opacity = curBlush;
      rig.leftBrow.position.y = 0.086 + curBrowLift;
      rig.rightBrow.position.y = 0.086 + curBrowLift;
      rig.leftBrow.rotation.z = Math.PI / 2 - 0.06 - curBrowTilt;
      rig.rightBrow.rotation.z = Math.PI / 2 + 0.06 + curBrowTilt;

      // 3) Real-time Oculus Viseme Lip-Sync (HeadAudio AudioWorklet + analyser fallback)
      const speechTalk = isSpeaking ? Math.max(0.02, vis.open) : 0;
      const speechWide = isSpeaking ? vis.wide : 0;
      const speechRound = isSpeaking ? vis.round : 0;
      const speechClosed = isSpeaking ? vis.closed : 0;

      // Gentle lip closure on bilabial sounds (PP/M/B)
      const targetOpen = speechClosed > 0.42 ? 0.04 : speechTalk;
      curOpen = damp(curOpen, targetOpen, 22, dt);
      curWide = damp(curWide, speechWide, 20, dt);
      curRound = damp(curRound, speechRound, 20, dt);
      curClosed = damp(curClosed, speechClosed, 22, dt);

      const widthFactor = 1 + curSmile * 0.22 + curWide * 0.28 - curRound * 0.32;
      const jawDrop = curOpen * 0.026;
      rig.jaw.position.y = -0.072 - jawDrop * 0.35;
      rig.upperLip.position.y = 0.008 + curOpen * 0.006 + curClosed * -0.005;
      rig.lowerLip.position.y = -0.008 - jawDrop * 0.95 + curClosed * 0.005;
      rig.upperLip.scale.set(1, widthFactor, 1);
      rig.lowerLip.scale.set(1, widthFactor, 1 + curRound * 0.35);

      const cavityOpen = Math.max(0.06, curOpen * 1.15);
      rig.mouthCavity.visible = curOpen > 0.06;
      rig.mouthCavity.scale.set(1.12 * widthFactor, cavityOpen * 0.78, 0.62);
      rig.mouthCavity.position.y = -jawDrop * 0.42;

      rig.upperTeeth.visible = curOpen > 0.16;
      rig.upperTeeth.position.y = 0.009 - jawDrop * 0.08;
      rig.tongue.visible = curOpen > 0.28;
      rig.tongue.position.y = -0.01 - jawDrop * 0.48;

      const cornerLift = curSmile * 0.014 - (curRound > 0.35 ? 0.004 : 0);
      rig.leftSmileCorner.position.set(0.032 * widthFactor, 0.002 + cornerLift - jawDrop * 0.2, 0.038);
      rig.rightSmileCorner.position.set(-0.032 * widthFactor, 0.002 + cornerLift - jawDrop * 0.2, 0.038);

      // 4) Head movements, gaze tracking & torso posture
      let tHeadX = -state.pointerY * 0.09 + Math.sin(elapsed * 0.7) * 0.02;
      let tHeadY = state.pointerX * 0.15 + Math.sin(elapsed * 0.48) * 0.035;
      let tHeadZ = Math.sin(elapsed * 0.55) * 0.025;
      let tSpineX = 0;
      let tSpineY = Math.sin(elapsed * 0.36) * 0.02;

      if (isListening) {
        tSpineX = 0.065; // Attentive forward lean
        tHeadX += 0.03 + Math.sin(elapsed * 2.2) * 0.022;
        tHeadZ += 0.055; // Gentle empathetic listening tilt
      } else if (isThinking) {
        tHeadX = -0.08;
        tHeadY = -0.14;
        tHeadZ = 0.07;
      } else if (isSpeaking) {
        tHeadX += Math.sin(elapsed * 3.1) * 0.035 * (0.4 + vis.energy);
        tHeadY += Math.sin(elapsed * 1.45) * 0.06;
        tHeadZ += Math.cos(elapsed * 1.9) * 0.03;
      }

      if (gesture === 'nod') {
        tHeadX += Math.sin(elapsed * 8.5) * 0.14;
      } else if (gesture === 'shake_head') {
        tHeadY += Math.sin(elapsed * 8.0) * 0.19;
      } else if (gesture === 'wave' || gesture === 'greet') {
        tHeadZ += 0.06;
      }

      curHeadX = damp(curHeadX, tHeadX, 6, dt);
      curHeadY = damp(curHeadY, tHeadY, 6, dt);
      curHeadZ = damp(curHeadZ, tHeadZ, 6, dt);
      curSpineX = damp(curSpineX, tSpineX, 4.5, dt);
      curSpineY = damp(curSpineY, tSpineY, 4.5, dt);

      rig.spine.rotation.set(curSpineX, curSpineY, 0);
      rig.head.rotation.set(curHeadX, curHeadY, curHeadZ);

      // Subtle eye contact saccades
      const tEyeX = isThinking ? 0.12 : state.pointerX * 0.12;
      const tEyeY = isThinking ? -0.1 : state.pointerY * 0.09;
      curEyeX = damp(curEyeX, tEyeX, 11, dt);
      curEyeY = damp(curEyeY, tEyeY, 11, dt);
      rig.leftEye.rotation.set(curEyeY, curEyeX, 0);
      rig.rightEye.rotation.set(curEyeY, curEyeX, 0);

      // 5) Natural hand & body gestures (wave, greet, explain, think, heart_warm, shrug, celebrate)
      let tLArmX = 0.08 + breath * 0.015;
      let tLArmZ = 0.22;
      let tLForeX = -0.3;
      let tLForeZ = -0.05;
      let tLHandZ = 0;
      let tRArmX = 0.08 + breath * 0.015;
      let tRArmZ = -0.22;
      let tRForeX = -0.3;
      let tRForeZ = 0.05;
      let tRHandZ = 0;
      let tLFingerCurl = 0.28;
      let tRFingerCurl = 0.28;

      if (gesture === 'wave') {
        tRArmX = -0.58;
        tRArmZ = -0.95;
        tRForeX = -0.42;
        tRForeZ = 0.65 + Math.sin(elapsed * 7.8) * 0.26;
        tRHandZ = Math.sin(elapsed * 7.8) * 0.22;
        tRFingerCurl = 0.04;
      } else if (gesture === 'greet' || gesture === 'heart_warm') {
        tRArmX = -0.78;
        tRArmZ = 0.22;
        tRForeX = -1.18;
        tRForeZ = 0.42;
        tRFingerCurl = 0.14;
        if (gesture === 'greet') {
          tLArmX = -0.78;
          tLArmZ = -0.22;
          tLForeX = -1.18;
          tLForeZ = -0.42;
          tLFingerCurl = 0.14;
        }
      } else if (gesture === 'explain') {
        const beat = Math.sin(elapsed * 2.8) * (0.55 + vis.energy * 0.55);
        const beat2 = Math.cos(elapsed * 2.15) * (0.5 + vis.energy * 0.45);
        tRArmX = -0.48 + beat * 0.12;
        tRArmZ = -0.42 - Math.abs(beat) * 0.08;
        tRForeX = -0.82 + beat * 0.18;
        tRForeZ = 0.22;
        tRHandZ = beat * 0.18;
        tRFingerCurl = 0.1;

        tLArmX = -0.42 + beat2 * 0.1;
        tLArmZ = 0.38 + Math.abs(beat2) * 0.08;
        tLForeX = -0.76 + beat2 * 0.16;
        tLForeZ = -0.2;
        tLHandZ = -beat2 * 0.15;
        tLFingerCurl = 0.12;
      } else if (gesture === 'think') {
        tRArmX = -1.02;
        tRArmZ = 0.05;
        tRForeX = -1.32;
        tRForeZ = 0.36;
        tRFingerCurl = 0.42;
        tLArmX = -0.24;
        tLForeX = -0.55;
      } else if (gesture === 'shrug') {
        tRArmX = -0.35;
        tRArmZ = -0.58;
        tRForeX = -0.88;
        tRForeZ = 0.38;
        tRFingerCurl = 0.05;
        tLArmX = -0.35;
        tLArmZ = 0.58;
        tLForeX = -0.88;
        tLForeZ = -0.38;
        tLFingerCurl = 0.05;
      } else if (gesture === 'celebrate') {
        const cheer = Math.sin(elapsed * 6.5) * 0.12;
        tRArmX = -0.72;
        tRArmZ = -1.12;
        tRForeX = -0.55 + cheer;
        tRForeZ = 0.45;
        tRFingerCurl = 0.02;
        tLArmX = -0.72;
        tLArmZ = 1.12;
        tLForeX = -0.55 - cheer;
        tLForeZ = -0.45;
        tLFingerCurl = 0.02;
      }

      curLArmX = damp(curLArmX, tLArmX, 6.2, dt);
      curLArmZ = damp(curLArmZ, tLArmZ, 6.2, dt);
      curLForeX = damp(curLForeX, tLForeX, 6.8, dt);
      curLForeZ = damp(curLForeZ, tLForeZ, 6.8, dt);
      curLHandZ = damp(curLHandZ, tLHandZ, 8, dt);
      curRArmX = damp(curRArmX, tRArmX, 6.2, dt);
      curRArmZ = damp(curRArmZ, tRArmZ, 6.2, dt);
      curRForeX = damp(curRForeX, tRForeX, 6.8, dt);
      curRForeZ = damp(curRForeZ, tRForeZ, 6.8, dt);
      curRHandZ = damp(curRHandZ, tRHandZ, 8, dt);
      curLFingerCurl = damp(curLFingerCurl, tLFingerCurl, 7, dt);
      curRFingerCurl = damp(curRFingerCurl, tRFingerCurl, 7, dt);

      rig.leftArm.rotation.set(curLArmX, 0, curLArmZ);
      rig.leftForeArm.rotation.set(curLForeX, 0, curLForeZ);
      rig.leftHand.rotation.set(0, 0, curLHandZ);
      rig.rightArm.rotation.set(curRArmX, 0, curRArmZ);
      rig.rightForeArm.rotation.set(curRForeX, 0, curRForeZ);
      rig.rightHand.rotation.set(0, 0, curRHandZ);

      for (const fg of rig.leftFingers) fg.rotation.x = -curLFingerCurl;
      for (const fg of rig.rightFingers) fg.rotation.x = -curRFingerCurl;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync ? gl.clientWaitSync(sync, 0, 0) : gl.ALREADY_SIGNALED;
            if (status === gl.TIMEOUT_EXPIRED) {
              rafId = window.setTimeout(poll, 16) as unknown as number;
            } else {
              if (sync) gl.deleteSync(sync);
              rafId = window.setTimeout(animate, 0) as unknown as number;
            }
          };
          rafId = window.setTimeout(poll, 16) as unknown as number;
        } else {
          rafId = window.setTimeout(animate, 33) as unknown as number;
        }
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    onEngineStatus?.({
      engine: 'procedural',
      message: 'Active: Three.js + Mixamo-compatible rig + HeadAudio lip-sync (MIT).',
    });

    if (isSoftwareGl) {
      rafId = window.setTimeout(animate, 0) as unknown as number;
    } else {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      resizeObs.disconnect();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        clearTimeout(rafId);
      }
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeAvatarRig(rig);
      envTarget.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [appearance, useTalkingHeadGlb, visemeRef, onEngineStatus]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Dedicated empty mount point isolated from sibling HUD overlays */}
      <div ref={mountRef} className="w-full h-full" />

      {glbLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#121513]/75 text-white text-sm">
          Loading custom 3D avatar with TalkingHead...
        </div>
      )}

      {webglError && (
        <div className="absolute inset-x-4 bottom-24 max-w-md mx-auto rounded-xl bg-[#2A1517] border border-[#5B2127] text-[#FCA5A5] p-3 text-xs leading-relaxed">
          {webglError}
        </div>
      )}
    </div>
  );
}
