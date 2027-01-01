import * as THREE from 'three';
import type {
  AvatarAccessory,
  AvatarAppearanceConfig,
  AvatarHairStyle,
  AvatarOutfitStyle,
  VideoBackgroundPreset,
} from '../types';

export interface AvatarRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  spine2: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftArm: THREE.Group;
  leftForeArm: THREE.Group;
  leftHand: THREE.Group;
  leftFingers: THREE.Group[];
  leftThumb: THREE.Group;
  rightShoulder: THREE.Group;
  rightArm: THREE.Group;
  rightForeArm: THREE.Group;
  rightHand: THREE.Group;
  rightFingers: THREE.Group[];
  rightThumb: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftUpperLid: THREE.Mesh;
  rightUpperLid: THREE.Mesh;
  leftLowerLid: THREE.Mesh;
  rightLowerLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  jaw: THREE.Group;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  mouthCavity: THREE.Mesh;
  upperTeeth: THREE.Mesh;
  tongue: THREE.Mesh;
  leftSmileCorner: THREE.Mesh;
  rightSmileCorner: THREE.Mesh;
  leftBlush: THREE.Mesh;
  rightBlush: THREE.Mesh;
  blushMat: THREE.MeshBasicMaterial;
  studioGroup: THREE.Group;
  dustPoints: THREE.Points;
  textures: THREE.Texture[];
  disposables: Array<{ dispose: () => void }>;
}

function createIrisTexture(hexColor: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const base = new THREE.Color(hexColor);
    const dark = base.clone().multiplyScalar(0.45);
    const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.28);

    // Sclera outer
    ctx.fillStyle = '#FAF6F2';
    ctx.fillRect(0, 0, size, size);

    // Subtle iris limbal ring
    const grad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.42);
    grad.addColorStop(0, '#0D0C0E');
    grad.addColorStop(0.28, '#161316');
    grad.addColorStop(0.32, `#${light.getHexString()}`);
    grad.addColorStop(0.7, `#${base.getHexString()}`);
    grad.addColorStop(0.92, `#${dark.getHexString()}`);
    grad.addColorStop(1, 'rgba(30,24,20,0)');

    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Organic radial iris striations
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ctx.rotate((Math.PI * 2) / 48);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(size * 0.14, 0);
      ctx.lineTo(size * 0.36, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Pupil
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#110F12';
    ctx.fill();

    // Soft dual studio catchlights
    ctx.beginPath();
    ctx.arc(cx - size * 0.11, cy - size * 0.11, size * 0.068, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + size * 0.09, cy + size * 0.08, size * 0.032, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBlushTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, 'rgba(232, 128, 120, 0.72)');
    grad.addColorStop(0.5, 'rgba(232, 128, 120, 0.28)');
    grad.addColorStop(1, 'rgba(232, 128, 120, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFabricTexture(baseHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    // Subtle woven knit crosshatch
    for (let y = 0; y < size; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(x, 0, 2, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createBackdropTexture(bg: VideoBackgroundPreset): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, bg.skyTop);
    grad.addColorStop(1, bg.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle soft radial halo behind avatar center
    const glow = ctx.createRadialGradient(256, 210, 20, 256, 210, 260);
    glow.addColorStop(0, bg.dark ? 'rgba(255,244,232,0.16)' : 'rgba(255,255,255,0.42)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHand(
  side: 'left' | 'right',
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(d: T) => T
): { hand: THREE.Group; fingers: THREE.Group[]; thumb: THREE.Group } {
  const sign = side === 'left' ? 1 : -1;
  const hand = new THREE.Group();
  hand.name = side === 'left' ? 'LeftHand' : 'RightHand';

  const palmGeo = track(new THREE.BoxGeometry(0.088, 0.1, 0.036));
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.set(0, -0.052, 0);
  palm.scale.set(1, 1, 0.92);
  palm.castShadow = true;
  hand.add(palm);

  // Soft knuckle rounding
  const padGeo = track(new THREE.SphereGeometry(0.044, 12, 10));
  const pad = new THREE.Mesh(padGeo, skinMat);
  pad.position.set(0, -0.098, 0);
  pad.scale.set(1.02, 0.42, 0.42);
  hand.add(pad);

  const fingers: THREE.Group[] = [];
  const specs = [
    { x: -0.032 * sign, len: 0.072, r: 0.0095 }, // index
    { x: -0.011 * sign, len: 0.081, r: 0.0098 }, // middle
    { x: 0.011 * sign, len: 0.074, r: 0.0092 }, // ring
    { x: 0.031 * sign, len: 0.06, r: 0.008 }, // pinky
  ];

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const fg = new THREE.Group();
    fg.position.set(s.x, -0.098, 0.002);
    const segGeo = track(new THREE.CapsuleGeometry(s.r, s.len * 0.46, 5, 8));
    const seg1 = new THREE.Mesh(segGeo, skinMat);
    seg1.position.set(0, -s.len * 0.34, 0);
    fg.add(seg1);

    const seg2Geo = track(new THREE.CapsuleGeometry(s.r * 0.86, s.len * 0.34, 5, 8));
    const seg2 = new THREE.Mesh(seg2Geo, skinMat);
    seg2.position.set(0, -s.len * 0.78, 0.008);
    seg2.rotation.x = 0.22;
    fg.add(seg2);

    hand.add(fg);
    fingers.push(fg);
  }

  const thumb = new THREE.Group();
  thumb.position.set(-0.044 * sign, -0.042, 0.014);
  thumb.rotation.set(0.25, 0, -0.62 * sign);
  const tGeo = track(new THREE.CapsuleGeometry(0.0115, 0.046, 5, 8));
  const tMesh = new THREE.Mesh(tGeo, skinMat);
  tMesh.position.set(0, -0.028, 0);
  thumb.add(tMesh);
  hand.add(thumb);

  return { hand, fingers, thumb };
}

function buildHair(
  style: AvatarHairStyle,
  hairMat: THREE.Material,
  track: <T extends { dispose: () => void }>(d: T) => T
): THREE.Group {
  const hair = new THREE.Group();
  hair.name = 'HairGroup';

  // Full crown cap that sits snugly over upper cranium
  const capGeo = track(new THREE.SphereGeometry(0.194, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.62));
  const cap = new THREE.Mesh(capGeo, hairMat);
  cap.position.set(0, 0.026, -0.016);
  cap.scale.set(0.98, 1.05, 1.05);
  cap.castShadow = true;
  hair.add(cap);

  // Back skull volume
  const backGeo = track(new THREE.SphereGeometry(0.186, 22, 18));
  const back = new THREE.Mesh(backGeo, hairMat);
  back.position.set(0, 0.01, -0.055);
  back.scale.set(0.96, 0.96, 0.92);
  hair.add(back);

  // Soft parted front bangs framing forehead without covering eyebrows
  const bangL = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.036, 0.095, 6, 12)), hairMat);
  bangL.position.set(0.072, 0.132, 0.138);
  bangL.rotation.set(0.28, 0.18, -0.78);
  hair.add(bangL);

  const bangR = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.038, 0.11, 6, 12)), hairMat);
  bangR.position.set(-0.075, 0.136, 0.138);
  bangR.rotation.set(0.28, -0.18, 0.84);
  hair.add(bangR);

  if (style === 'soft-bob') {
    for (const sign of [-1, 1]) {
      const sidePanel = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.056, 0.21, 8, 14)),
        hairMat
      );
      sidePanel.position.set(sign * 0.165, -0.025, 0.018);
      sidePanel.rotation.z = sign * 0.08;
      sidePanel.scale.set(0.76, 1, 1.15);
      hair.add(sidePanel);
    }
    const backBob = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.22, 0.16)), hairMat);
    backBob.position.set(0, -0.06, -0.095);
    backBob.scale.set(1, 1, 0.92);
    hair.add(backBob);
    const backRoll = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.072, 0.2, 8, 14)), hairMat);
    backRoll.position.set(0, -0.155, -0.088);
    backRoll.rotation.z = Math.PI / 2;
    hair.add(backRoll);
  } else if (style === 'wavy-long') {
    for (const sign of [-1, 1]) {
      const waveTop = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.062, 0.34, 8, 14)),
        hairMat
      );
      waveTop.position.set(sign * 0.172, -0.085, 0.012);
      waveTop.rotation.z = sign * 0.12;
      waveTop.scale.set(0.78, 1, 1.12);
      hair.add(waveTop);

      const waveTip = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.05, 0.18, 6, 12)),
        hairMat
      );
      waveTip.position.set(sign * 0.19, -0.32, 0.04);
      waveTip.rotation.set(0.18, 0, sign * -0.1);
      hair.add(waveTip);
    }
    const drape = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.22, 0.42, 18)), hairMat);
    drape.position.set(0, -0.15, -0.115);
    drape.scale.set(1, 1, 0.56);
    hair.add(drape);
  } else if (style === 'short-textured') {
    const crestGeo = track(new THREE.SphereGeometry(0.075, 12, 10));
    const offsets = [
      [-0.08, 0.205, 0.05],
      [0.0, 0.22, 0.06],
      [0.08, 0.205, 0.05],
      [-0.05, 0.2, -0.04],
      [0.05, 0.2, -0.04],
    ];
    for (const [x, y, z] of offsets) {
      const puff = new THREE.Mesh(crestGeo, hairMat);
      puff.position.set(x, y, z);
      puff.scale.set(1.1, 0.65, 1.15);
      hair.add(puff);
    }
    for (const sign of [-1, 1]) {
      const temple = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.028, 0.09, 5, 10)), hairMat);
      temple.position.set(sign * 0.162, 0.03, 0.025);
      hair.add(temple);
    }
  } else if (style === 'high-bun') {
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 20, 16)), hairMat);
    bun.position.set(0, 0.255, -0.09);
    bun.scale.set(1.06, 0.94, 0.98);
    hair.add(bun);

    const bandMat = track(
      new THREE.MeshStandardMaterial({ color: '#D4B483', roughness: 0.42, metalness: 0.25 })
    );
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.082, 0.014, 10, 22)), bandMat);
    band.position.set(0, 0.215, -0.062);
    band.rotation.x = 0.72;
    hair.add(band);

    for (const sign of [-1, 1]) {
      const wisp = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.016, 0.095, 5, 8)), hairMat);
      wisp.position.set(sign * 0.162, -0.01, 0.065);
      wisp.rotation.z = sign * 0.12;
      hair.add(wisp);
    }
  } else {
    // curly-crown
    const curlGeo = track(new THREE.SphereGeometry(0.068, 12, 10));
    const count = 24;
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (i + 0.5) / count * 0.78);
      const theta = i * 2.39996;
      const r = 0.205 + (i % 3) * 0.012;
      const curl = new THREE.Mesh(curlGeo, hairMat);
      curl.position.set(
        Math.sin(phi) * Math.cos(theta) * r * 1.06,
        Math.cos(phi) * r * 1.08 + 0.055,
        Math.sin(phi) * Math.sin(theta) * r * 1.02 - 0.02
      );
      hair.add(curl);
    }
  }

  return hair;
}

function buildAccessory(
  accessory: AvatarAccessory,
  track: <T extends { dispose: () => void }>(d: T) => T
): THREE.Group {
  const group = new THREE.Group();
  if (accessory === 'none') return group;

  if (accessory === 'glasses' || accessory === 'round-glasses') {
    const isRound = accessory === 'round-glasses';
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: isRound ? '#C7A25B' : '#2D2A28',
        metalness: isRound ? 0.8 : 0.25,
        roughness: isRound ? 0.26 : 0.42,
      })
    );
    const lensMat = track(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.14,
        roughness: 0.08,
        reflectivity: 0.9,
      })
    );
    for (const sign of [-1, 1]) {
      const frame = new THREE.Mesh(
        track(
          isRound
            ? new THREE.TorusGeometry(0.044, 0.0045, 10, 28)
            : new THREE.TorusGeometry(0.042, 0.0052, 8, 4)
        ),
        frameMat
      );
      frame.position.set(sign * 0.066, 0.022, 0.172);
      if (!isRound) {
        frame.rotation.z = Math.PI / 4;
        frame.scale.set(1.12, 0.86, 1);
      }
      group.add(frame);

      const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.039, 24)), lensMat);
      lens.position.set(sign * 0.066, 0.022, 0.171);
      group.add(lens);

      // Temple arm
      const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.005, 0.005, 0.165)), frameMat);
      arm.position.set(sign * 0.118, 0.024, 0.092);
      arm.rotation.y = sign * -0.18;
      group.add(arm);
    }
    const bridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.036, 8)), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.028, 0.174);
    group.add(bridge);
  } else if (accessory === 'headphones') {
    const bandMat = track(
      new THREE.MeshStandardMaterial({ color: '#333638', roughness: 0.45, metalness: 0.35 })
    );
    const padMat = track(
      new THREE.MeshStandardMaterial({ color: '#BFA992', roughness: 0.68, metalness: 0.05 })
    );
    const arch = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.205, 0.015, 10, 32, Math.PI)),
      bandMat
    );
    arch.position.set(0, 0.052, -0.005);
    group.add(arch);
    for (const sign of [-1, 1]) {
      const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.052, 0.036, 20)), bandMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(sign * 0.194, 0.012, -0.004);
      group.add(cup);
      const cushion = new THREE.Mesh(track(new THREE.TorusGeometry(0.044, 0.015, 8, 20)), padMat);
      cushion.rotation.y = Math.PI / 2;
      cushion.position.set(sign * 0.178, 0.012, -0.004);
      group.add(cushion);
    }
  } else if (accessory === 'earrings') {
    const pearlMat = track(
      new THREE.MeshStandardMaterial({ color: '#F7EFE6', roughness: 0.18, metalness: 0.15 })
    );
    const goldMat = track(
      new THREE.MeshStandardMaterial({ color: '#D4B06A', roughness: 0.25, metalness: 0.85 })
    );
    for (const sign of [-1, 1]) {
      const hook = new THREE.Mesh(track(new THREE.TorusGeometry(0.011, 0.0022, 6, 14)), goldMat);
      hook.position.set(sign * 0.178, -0.03, 0.005);
      hook.rotation.y = Math.PI / 2;
      group.add(hook);
      const pearl = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 14, 12)), pearlMat);
      pearl.position.set(sign * 0.178, -0.05, 0.005);
      group.add(pearl);
    }
  }

  return group;
}

function buildOutfitDetail(
  style: AvatarOutfitStyle,
  outfitMat: THREE.Material,
  accentColor: string,
  track: <T extends { dispose: () => void }>(d: T) => T
): THREE.Group {
  const detail = new THREE.Group();
  const trimMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentColor).lerp(new THREE.Color('#FAF6F0'), 0.65),
      roughness: 0.82,
    })
  );

  if (style === 'sweater') {
    const rib = new THREE.Mesh(track(new THREE.TorusGeometry(0.116, 0.028, 12, 26)), outfitMat);
    rib.rotation.x = Math.PI / 2 - 0.18;
    rib.position.set(0, 0.34, 0.014);
    detail.add(rib);
  } else if (style === 'scarf') {
    const wrap = new THREE.Mesh(track(new THREE.TorusGeometry(0.132, 0.044, 12, 28)), trimMat);
    wrap.rotation.x = Math.PI / 2 - 0.12;
    wrap.position.set(0, 0.335, 0.018);
    detail.add(wrap);
    const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.085, 0.24, 0.032)), trimMat);
    tail.position.set(0.08, 0.2, 0.158);
    tail.rotation.set(-0.18, 0, -0.14);
    detail.add(tail);
  } else if (style === 'blazer') {
    const shirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 18)), trimMat);
    shirt.position.set(0, 0.23, 0.042);
    shirt.scale.set(0.76, 1, 0.85);
    detail.add(shirt);
    for (const sign of [-1, 1]) {
      const lapel = new THREE.Mesh(track(new THREE.BoxGeometry(0.072, 0.26, 0.032)), outfitMat);
      lapel.position.set(sign * 0.078, 0.22, 0.142);
      lapel.rotation.set(-0.16, sign * 0.18, sign * -0.26);
      detail.add(lapel);
    }
  } else if (style === 'hoodie') {
    const hood = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.148, 0.046, 10, 26, Math.PI * 1.45)),
      outfitMat
    );
    hood.rotation.set(Math.PI / 2 - 0.35, 0, Math.PI * 0.78);
    hood.position.set(0, 0.325, -0.02);
    detail.add(hood);
    for (const sign of [-1, 1]) {
      const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 8)), trimMat);
      cord.position.set(sign * 0.046, 0.2, 0.172);
      cord.rotation.x = -0.15;
      detail.add(cord);
    }
  }
  return detail;
}

function buildStudioEnvironment(
  bg: VideoBackgroundPreset,
  track: <T extends { dispose: () => void }>(d: T) => T,
  textures: THREE.Texture[]
): { studioGroup: THREE.Group; dustPoints: THREE.Points } {
  const studioGroup = new THREE.Group();

  // Gradient backdrop dome behind avatar
  const bgTex = createBackdropTexture(bg);
  textures.push(bgTex);
  const bgGeo = track(new THREE.PlaneGeometry(16, 10));
  const bgMat = track(new THREE.MeshBasicMaterial({ map: bgTex, fog: false }));
  const backdrop = new THREE.Mesh(bgGeo, bgMat);
  backdrop.position.set(0, 1.35, -3.4);
  studioGroup.add(backdrop);

  // Subtle floor grounding plane (soft studio desk horizon)
  const floorGeo = track(new THREE.CircleGeometry(6, 48));
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: bg.wallColor,
      roughness: 0.94,
      metalness: 0,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -0.5);
  floor.receiveShadow = true;
  studioGroup.add(floor);

  // Architectural soft arched alcove framing the companion
  const archMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bg.wallColor).lerp(new THREE.Color(bg.dark ? '#ffffff' : '#000000'), 0.08),
      roughness: 0.9,
    })
  );
  const archL = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.5, 0.18)), archMat);
  archL.position.set(-1.35, 1.25, -1.65);
  studioGroup.add(archL);
  const archR = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.5, 0.18)), archMat);
  archR.position.set(1.35, 1.25, -1.65);
  studioGroup.add(archR);

  // Backlit arched window silhouette centered behind companion
  const windowMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(bg.keyColor).lerp(new THREE.Color(bg.skyTop), bg.dark ? 0.65 : 0.35),
      transparent: true,
      opacity: bg.dark ? 0.22 : 0.42,
      fog: false,
    })
  );
  const archTop = new THREE.Mesh(
    track(new THREE.CircleGeometry(1.27, 40, 0, Math.PI)),
    windowMat
  );
  archTop.position.set(0, 1.98, -1.78);
  studioGroup.add(archTop);
  const windowBody = new THREE.Mesh(track(new THREE.PlaneGeometry(2.54, 1.5)), windowMat);
  windowBody.position.set(0, 1.23, -1.78);
  studioGroup.add(windowBody);

  // Subtle horizontal oak/slate foreground desk edge grounding the video call
  const deskMat = track(
    new THREE.MeshStandardMaterial({
      color: bg.dark ? '#23272B' : '#C9BBA8',
      roughness: 0.68,
      metalness: 0.04,
    })
  );
  const desk = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.06, 0.72)), deskMat);
  desk.position.set(0, 0.72, 0.68);
  desk.receiveShadow = true;
  studioGroup.add(desk);

  // Minimal ceramic vase + botanical sprig softly out of focus on left background
  const potMat = track(
    new THREE.MeshStandardMaterial({
      color: bg.dark ? '#3F4A54' : '#CFC5B4',
      roughness: 0.72,
    })
  );
  const pot = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.12, 0.24, 18)), potMat);
  pot.position.set(-1.05, 0.72, -1.45);
  studioGroup.add(pot);

  const leafMat = track(
    new THREE.MeshStandardMaterial({
      color: bg.dark ? '#4B6F66' : '#557A66',
      roughness: 0.78,
    })
  );
  for (let i = 0; i < 4; i++) {
    const stem = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.032, 0.2, 5, 10)), leafMat);
    stem.position.set(-1.05 + (i - 1.5) * 0.08, 0.98 + (i % 2) * 0.06, -1.45 + (i % 2) * 0.04);
    stem.rotation.z = (i - 1.5) * 0.36;
    stem.scale.set(0.65, 1, 0.3);
    studioGroup.add(stem);
  }

  // Soft warm pendant lamp orb on right background
  const lampMat = track(
    new THREE.MeshStandardMaterial({
      color: bg.keyColor,
      emissive: new THREE.Color(bg.keyColor),
      emissiveIntensity: bg.dark ? 1.1 : 0.45,
      roughness: 0.3,
    })
  );
  const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 18, 14)), lampMat);
  lamp.position.set(1.02, 1.85, -1.45);
  studioGroup.add(lamp);

  // Subtle ambient dust motes
  const count = 34;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 3.4;
    positions[i * 3 + 1] = 0.85 + Math.random() * 1.65;
    positions[i * 3 + 2] = -2.0 + Math.random() * 1.4;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = track(
    new THREE.PointsMaterial({
      color: bg.dark ? '#E8E0F8' : '#FFF7EA',
      size: 0.015,
      transparent: true,
      opacity: bg.dark ? 0.34 : 0.28,
      depthWrite: false,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  studioGroup.add(dustPoints);

  return { studioGroup, dustPoints };
}

export function buildAvatarRig(
  config: AvatarAppearanceConfig,
  bg: VideoBackgroundPreset
): AvatarRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const textures: THREE.Texture[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const root = new THREE.Group();
  root.name = 'SolisAvatarRoot';

  // Core PBR Materials
  const skinColor = new THREE.Color(config.skinTone);
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinColor,
      roughness: 0.56,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#FFD9C8'),
    })
  );
  const eyelidMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinColor.clone().multiplyScalar(0.95),
      roughness: 0.58,
    })
  );
  const lipColor = skinColor.clone().lerp(new THREE.Color('#C4686B'), 0.52);
  const lipMat = track(
    new THREE.MeshPhysicalMaterial({
      color: lipColor,
      roughness: 0.36,
      clearcoat: 0.2,
      clearcoatRoughness: 0.45,
    })
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: config.hairColor,
      roughness: 0.62,
      metalness: 0.08,
    })
  );
  const fabricTex = createFabricTexture(config.outfitColor);
  textures.push(fabricTex);
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      map: fabricTex,
      roughness: 0.88,
      sheen: 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(config.outfitColor).lerp(new THREE.Color('#ffffff'), 0.45),
    })
  );

  // Mixamo-compatible bone hierarchy
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, 0.9, 0);
  root.add(hips);

  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.06, 0);
  hips.add(spine);

  // Lower torso
  const lowerTorso = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.175, 0.165, 0.24, 24)),
    outfitMat
  );
  lowerTorso.position.set(0, 0.1, 0);
  lowerTorso.scale.set(1.16, 1, 0.78);
  lowerTorso.castShadow = true;
  spine.add(lowerTorso);

  const spine2 = new THREE.Group();
  spine2.name = 'Spine2';
  spine2.position.set(0, 0.2, 0);
  spine.add(spine2);

  // Upper chest contoured torso
  const chest = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.215, 0.178, 0.34, 26)),
    outfitMat
  );
  chest.position.set(0, 0.16, 0);
  chest.scale.set(1.22, 1, 0.76);
  chest.castShadow = true;
  spine2.add(chest);

  // Rounded shoulder cap bridge
  const shoulderBridge = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.096, 0.34, 8, 16)),
    outfitMat
  );
  shoulderBridge.rotation.z = Math.PI / 2;
  shoulderBridge.position.set(0, 0.285, 0);
  shoulderBridge.scale.set(1, 1, 0.92);
  shoulderBridge.castShadow = true;
  spine2.add(shoulderBridge);

  // Outfit collar / lapel / scarf / hoodie detail
  spine2.add(buildOutfitDetail(config.outfitStyle, outfitMat, config.outfitColor, track));

  // Neck
  const neck = new THREE.Group();
  neck.name = 'Neck';
  neck.position.set(0, 0.35, 0.005);
  spine2.add(neck);

  const neckMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.068, 0.078, 0.15, 20)),
    skinMat
  );
  neckMesh.position.set(0, 0.06, 0);
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  // Head
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.16, 0.015);
  neck.add(head);

  // Sculpted head cranium + gentle jaw taper
  const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.185, 32, 26)), skinMat);
  skull.position.set(0, 0.045, 0);
  skull.scale.set(0.95, 1.08, 1.02);
  skull.castShadow = true;
  head.add(skull);

  const chin = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 24, 20)), skinMat);
  chin.position.set(0, -0.055, 0.045);
  chin.scale.set(1.06, 1.02, 0.98);
  head.add(chin);

  // Ears
  for (const sign of [-1, 1]) {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 12, 10)), skinMat);
    ear.position.set(sign * 0.17, 0.01, -0.006);
    ear.scale.set(0.45, 1.15, 0.72);
    head.add(ear);
  }

  // Nose bridge & soft tip
  const noseBridge = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.016, 0.052, 6, 10)), skinMat);
  noseBridge.position.set(0, -0.004, 0.178);
  noseBridge.rotation.x = -0.22;
  head.add(noseBridge);
  const noseTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 12, 10)), skinMat);
  noseTip.position.set(0, -0.032, 0.194);
  noseTip.scale.set(1.12, 0.84, 0.9);
  head.add(noseTip);

  // Expressive Cheek Blush
  const blushTex = createBlushTexture();
  textures.push(blushTex);
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      map: blushTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  const blushGeo = track(new THREE.PlaneGeometry(0.088, 0.068));
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.position.set(0.098, -0.036, 0.156);
  leftBlush.rotation.y = 0.52;
  head.add(leftBlush);
  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.position.set(-0.098, -0.036, 0.156);
  rightBlush.rotation.y = -0.52;
  head.add(rightBlush);

  // Eyes with procedural radial iris texture + upper/lower eyelids
  const irisTex = createIrisTexture(config.eyeColor);
  textures.push(irisTex);
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    })
  );
  const lashMat = track(new THREE.MeshStandardMaterial({ color: '#1E191A', roughness: 0.72 }));

  const createEyeAssembly = (sign: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(sign * 0.064, 0.024, 0.145);

    const ball = new THREE.Mesh(track(new THREE.SphereGeometry(0.033, 24, 20)), eyeMat);
    // Align UV center forward (+Z)
    ball.rotation.y = -Math.PI / 2;
    pivot.add(ball);

    const upperLid = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.0365, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      eyelidMat
    );
    upperLid.rotation.x = -0.58; // open resting angle
    pivot.add(upperLid);

    // Subtle upper lash line
    const lash = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.036, 0.0038, 6, 18, Math.PI * 0.85)),
      lashMat
    );
    lash.rotation.set(0.32, 0, 0.24);
    lash.position.set(0, 0.008, 0.022);
    upperLid.add(lash);

    const lowerLid = new THREE.Mesh(
      track(
        new THREE.SphereGeometry(0.036, 18, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44)
      ),
      eyelidMat
    );
    lowerLid.rotation.x = 0.42;
    pivot.add(lowerLid);

    head.add(pivot);
    return { pivot, upperLid, lowerLid };
  };

  const eyeL = createEyeAssembly(1);
  const eyeR = createEyeAssembly(-1);

  // Articulated Eyebrows
  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.hairColor).multiplyScalar(0.86),
      roughness: 0.78,
    })
  );
  const browGeo = track(new THREE.CapsuleGeometry(0.0072, 0.056, 6, 10));
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.rotation.z = Math.PI / 2 - 0.06;
  leftBrow.position.set(0.064, 0.086, 0.165);
  head.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.rotation.z = Math.PI / 2 + 0.06;
  rightBrow.position.set(-0.064, 0.086, 0.165);
  head.add(rightBrow);

  // Lip-Sync Mouth Rig (driven by @met4citizen/headaudio Oculus visemes)
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.072, 0.132);
  head.add(jaw);

  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#451C22', roughness: 0.9 }));
  const mouthCavity = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 18, 12)), cavityMat);
  mouthCavity.position.set(0, -0.004, 0.016);
  mouthCavity.scale.set(1.15, 0.25, 0.65);
  jaw.add(mouthCavity);

  const teethMat = track(new THREE.MeshStandardMaterial({ color: '#FAF5EE', roughness: 0.25 }));
  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.014, 0.014)), teethMat);
  upperTeeth.position.set(0, 0.009, 0.032);
  upperTeeth.visible = false;
  jaw.add(upperTeeth);

  const tongueMat = track(new THREE.MeshStandardMaterial({ color: '#C86F74', roughness: 0.55 }));
  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 14, 10)), tongueMat);
  tongue.position.set(0, -0.014, 0.022);
  tongue.scale.set(0.95, 0.45, 0.9);
  tongue.visible = false;
  jaw.add(tongue);

  const upperLip = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0095, 0.044, 6, 12)), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, 0.008, 0.042);
  jaw.add(upperLip);

  const lowerLip = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0108, 0.042, 6, 12)), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.008, 0.04);
  jaw.add(lowerLip);

  const cornerGeo = track(new THREE.SphereGeometry(0.0082, 8, 8));
  const leftSmileCorner = new THREE.Mesh(cornerGeo, lipMat);
  leftSmileCorner.position.set(0.032, 0.002, 0.038);
  jaw.add(leftSmileCorner);

  const rightSmileCorner = new THREE.Mesh(cornerGeo, lipMat);
  rightSmileCorner.position.set(-0.032, 0.002, 0.038);
  jaw.add(rightSmileCorner);

  // Hair & Accessories
  head.add(buildHair(config.hairStyle, hairMat, track));
  head.add(buildAccessory(config.accessory, track));

  // Articulated Arms & Hands (Mixamo-named)
  const buildArmAssembly = (side: 'left' | 'right') => {
    const sign = side === 'left' ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.name = side === 'left' ? 'LeftShoulder' : 'RightShoulder';
    shoulder.position.set(sign * 0.24, 0.285, 0);
    spine2.add(shoulder);

    const arm = new THREE.Group();
    arm.name = side === 'left' ? 'LeftArm' : 'RightArm';
    shoulder.add(arm);

    const upperMesh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.068, 0.23, 8, 14)),
      outfitMat
    );
    upperMesh.position.set(0, -0.145, 0);
    upperMesh.castShadow = true;
    arm.add(upperMesh);

    const foreArm = new THREE.Group();
    foreArm.name = side === 'left' ? 'LeftForeArm' : 'RightForeArm';
    foreArm.position.set(0, -0.295, 0);
    arm.add(foreArm);

    const foreMesh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.058, 0.2, 8, 14)),
      outfitMat
    );
    foreMesh.position.set(0, -0.125, 0);
    foreMesh.castShadow = true;
    foreArm.add(foreMesh);

    // Subtle sleeve cuff
    const cuff = new THREE.Mesh(track(new THREE.CylinderGeometry(0.052, 0.052, 0.038, 16)), skinMat);
    cuff.position.set(0, -0.248, 0);
    foreArm.add(cuff);

    const { hand, fingers, thumb } = buildHand(side, skinMat, track);
    hand.position.set(0, -0.258, 0);
    foreArm.add(hand);

    return { shoulder, arm, foreArm, hand, fingers, thumb };
  };

  const left = buildArmAssembly('left');
  const right = buildArmAssembly('right');

  // Studio environment
  const { studioGroup, dustPoints } = buildStudioEnvironment(bg, track, textures);

  return {
    root,
    hips,
    spine,
    spine2,
    neck,
    head,
    leftShoulder: left.shoulder,
    leftArm: left.arm,
    leftForeArm: left.foreArm,
    leftHand: left.hand,
    leftFingers: left.fingers,
    leftThumb: left.thumb,
    rightShoulder: right.shoulder,
    rightArm: right.arm,
    rightForeArm: right.foreArm,
    rightHand: right.hand,
    rightFingers: right.fingers,
    rightThumb: right.thumb,
    leftEye: eyeL.pivot,
    rightEye: eyeR.pivot,
    leftUpperLid: eyeL.upperLid,
    rightUpperLid: eyeR.upperLid,
    leftLowerLid: eyeL.lowerLid,
    rightLowerLid: eyeR.lowerLid,
    leftBrow,
    rightBrow,
    jaw,
    upperLip,
    lowerLip,
    mouthCavity,
    upperTeeth,
    tongue,
    leftSmileCorner,
    rightSmileCorner,
    leftBlush,
    rightBlush,
    blushMat,
    studioGroup,
    dustPoints,
    textures,
    disposables,
  };
}

export function disposeAvatarRig(rig: AvatarRig | null): void {
  if (!rig) return;
  for (const t of rig.textures) {
    try {
      t.dispose();
    } catch {
      // ignore
    }
  }
  for (const d of rig.disposables) {
    try {
      d.dispose();
    } catch {
      // ignore
    }
  }
}
