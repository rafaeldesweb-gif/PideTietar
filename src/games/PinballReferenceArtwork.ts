import type { LevelConfig, Vec2 } from './PinballExternalLevels';
import { mechanismPose, type PinballMechanisms } from './PinballMechanisms';
import { FLIPPER_THICKNESS_SCALE } from './PinballExternalLevels';

export type PinballArtwork = Record<'cyanRamp' | 'amberRamp' | 'reactor' | 'bumper' | 'slingshot' | 'targets'
  | 'flipper' | 'shield' | 'flipperGuide' | 'sideLane' | 'outerRail' | 'orangeButton' | 'star' | 'arrow' | 'lamp'
  | 'kineticGate' | 'turbine' | 'quantumPortal' | 'hyperCapacitor' | 'cometCrystal' | 'timedGate', HTMLImageElement>;

export async function loadPinballArtwork(): Promise<PinballArtwork> {
  const files = { cyanRamp: 'ramp-cyan', amberRamp: 'ramp-amber', reactor: 'reactor',
    bumper: 'bumper', slingshot: 'slingshot', targets: 'targets', flipper: 'flipper',
    shield: 'shield', flipperGuide: 'flipper-guide', sideLane: 'side-lane', outerRail: 'outer-rail',
    orangeButton: 'orange-button', star: 'star', arrow: 'arrow', lamp: 'lamp', kineticGate: 'kinetic-gate',
    turbine: 'turbine', quantumPortal: 'quantum-portal', hyperCapacitor: 'hyper-capacitor',
    cometCrystal: 'comet-crystal', timedGate: 'timed-gate' } as const;
  const entries = await Promise.all(Object.entries(files).map(async ([name, file]) => {
    const image = new Image();
    image.decoding = 'async';
    image.src = `/assets/games/pinball/${file}-3d.webp`;
    await image.decode();
    return [name, image] as const;
  }));
  return Object.fromEntries(entries) as PinballArtwork;
}

// Los cambios de color se rasterizan una sola vez por pieza/nivel.
const tintCache = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();
function material(image: HTMLImageElement, hue: number, brightness: number): CanvasImageSource {
  if (!hue && brightness === 1) return image;
  let variants = tintCache.get(image);
  if (!variants) { variants = new Map(); tintCache.set(image, variants); }
  const key = `${hue}/${brightness}`;
  const cached = variants.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.filter = `hue-rotate(${hue}deg) brightness(${brightness})`;
  context.drawImage(image, 0, 0);
  variants.set(key, canvas);
  return canvas;
}

function sprite(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number,
  width: number, height: number, hue = 0, flash = false, flip = false, cropHeight = 512) {
  ctx.save();
  ctx.translate(x + (flip ? width : 0), y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(material(image, hue, flash ? 1.65 : 1), 0, 0, 512, cropHeight,
    0, 0, width, height * cropHeight / 512);
  ctx.restore();
}

export function drawReferenceRamp(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  side: 'left' | 'right', hue: number, active: boolean) {
  // Rampas completas con boca abierta y soportes; botoneras independientes.
  if (side === 'left') sprite(ctx, art.cyanRamp, 78, 63, 145, 230, hue, active);
  else sprite(ctx, art.amberRamp, 292, 64, 150, 278, hue, active);
}

export function drawReferenceBumpers(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  level: LevelConfig, flashes: Record<string, number>, time: number) {
  const hue = [0, 45, 170, 265, 315][level.level - 1];
  for (const b of level.bumpers) {
    const flash = (flashes[b.id] ?? 0) > 0;
    if (b.art === 'orange') {
      sprite(ctx, art.orangeButton, b.x - 23, b.y - 22 + (flash ? 1.5 : 0), 46, 45, 0, flash);
      continue;
    }
    if (b.kind === 'reactor') {
      // El reactor se muestra al 50 % de su tamaño original. La colisión usa
      // el mismo radio reducido en PinballReferenceLayout.ts.
      sprite(ctx, art.reactor, b.x - 44, b.y - 36, 88, 75, hue, flash);
      // La energía anima el propio cristal del reactor.
      ctx.save();
      ctx.translate(b.x, b.y - 2);
      ctx.scale(1, 0.78);
      ctx.rotate(time * 0.7);
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 1.2);
      ctx.strokeStyle = flash ? '#ffffff' : 'rgba(107,244,255,0.72)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    } else {
      const crownHue = b.id === 'ref-crown' ? 100 : 0;
      // Aro del bumper centrado en el mismo sensor elíptico que usa la física.
      sprite(ctx, art.bumper, b.x - 34, b.y - 31 + (flash ? 1.5 : 0), 68, 75, hue + crownHue, flash);
    }
  }
}

export function drawReferenceSlings(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  level: LevelConfig, flashes: Record<string, number>) {
  const hue = [0, 35, 155, 250, 300][level.level - 1];
  sprite(ctx, art.slingshot, 31, 429, 94, 110, hue, (flashes['sling-left'] ?? 0) > 0);
  sprite(ctx, art.slingshot, 355, 429, 94, 110, hue, (flashes['sling-right'] ?? 0) > 0, true);
}

export function drawReferenceTargets(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  level: LevelConfig, down: Record<string, boolean>) {
  sprite(ctx, art.targets, 126, 263, 94, 72);
  sprite(ctx, art.targets, 318, 291, 94, 72, 0, false, true);
  // La tapa individual se hunde en el mismo hueco de su carcasa.
  for (const target of level.dropTargets) {
    if (!down[target.id]) continue;
    const x = (target.a.x + target.b.x) / 2;
    const y = (target.a.y + target.b.y) / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(3,8,22,0.86)';
    ctx.strokeStyle = target.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - 7, y - 10, 14, 20, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

export function drawReferenceShield(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  level: LevelConfig, flash: boolean) {
  const hue = [0, 45, 170, 265, 315][level.level - 1];
  sprite(ctx, art.shield, 61, 249, 80, 110, hue, flash);
}

export interface FlipperArtworkState {
  x: number; y: number; length: number; angle: number;
}

export function drawReferenceFlipper(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  f: FlipperArtworkState, right: boolean, level: number) {
  // El pivote de la textura y el del segmento físico se transforman juntos.
  const hue = [0, 35, 155, 250, 300][level - 1];
  const sourceAngle = Math.atan2(50, 345);
  const scale = f.length / Math.hypot(345, 50);
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(right ? f.angle - Math.PI + sourceAngle : f.angle - sourceAngle);
  if (right) ctx.scale(-1, 1);
  ctx.scale(scale, scale * FLIPPER_THICKNESS_SCALE);
  // Una sola textura transformada mantiene cuerpo y punta sincronizados;
  // el estrechamiento se aplica perpendicularmente al eje de la paleta.
  ctx.drawImage(material(art.flipper, hue, 1), -100, -205);
  ctx.restore();
}

export function drawReferenceGuides(ctx: CanvasRenderingContext2D, art: PinballArtwork) {
  const sx = 0.185;
  const sy = 99 / 358;
  const shear = (78 - 84 * sx) / 358;
  const tx = 132 - 303 * sx - 393 * shear;
  const ty = 650 - 393 * sy;
  for (const right of [false, true]) {
    ctx.save();
    if (right) { ctx.translate(480, 0); ctx.scale(-1, 1); }
    ctx.transform(sx, 0, shear, sy, tx, ty);
    ctx.drawImage(art.flipperGuide, 0, 0);
    ctx.restore();
  }
}

export function drawReferenceSideLanes(ctx: CanvasRenderingContext2D, art: PinballArtwork) {
  sprite(ctx, art.sideLane, 354, 269, 96, 181);
  // El raíl exterior mantiene libre la bahía del lanzador, situada en x=488.
  sprite(ctx, art.outerRail, 421, 405, 59, 290);
  sprite(ctx, art.outerRail, 0, 405, 59, 290, 0, false, true);
}

export function drawReferenceInserts(ctx: CanvasRenderingContext2D, art: PinballArtwork,
  level: LevelConfig, litStars: Record<string, boolean>, lightMode: string, time: number) {
  for (const ro of level.rollovers) {
    const lit = Boolean(litStars[ro.id]);
    if (ro.label === '★') {
      sprite(ctx, art.star, ro.x - 17, ro.y - 18, 34, 34, 0, lit);
    } else {
      // Puerta superior: el rodillo y su aro luminoso tienen su propio sensor.
      ctx.save();
      const metal = ctx.createLinearGradient(ro.x - 3, 0, ro.x + 3, 0);
      metal.addColorStop(0, '#26344f'); metal.addColorStop(0.5, '#f2f7ff'); metal.addColorStop(1, '#63749a');
      ctx.fillStyle = metal; ctx.fillRect(ro.x - 2, ro.y - 19, 4, 20);
      ctx.beginPath(); ctx.ellipse(ro.x, ro.y + 1, 10, 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#08233c'; ctx.fill();
      ctx.strokeStyle = lit ? '#ffffff' : '#00eaff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
  }
  if (!level.mechanisms?.some((mechanism) => mechanism.kind === 'rotor' && mechanism.y < 330)) {
    sprite(ctx, art.arrow, 233, 257, 25, 28, 100);
    sprite(ctx, art.arrow, 233, 280, 25, 28);
  }
  if (level.level === 1) {
    sprite(ctx, art.arrow, 228, 469, 26, 29);
    sprite(ctx, art.arrow, 228, 491, 26, 29);
  }
  const lights: { x: number; y: number; w: number; h: number; round?: boolean }[] = [
    { x: 202, y: 61, w: 26, h: 12 }, { x: 244, y: 56, w: 28, h: 12 }, { x: 284, y: 61, w: 26, h: 12 },
    { x: 201, y: 105, w: 20, h: 12, round: true }, { x: 280, y: 105, w: 20, h: 12, round: true },
    { x: 411, y: 313, w: 17, h: 12, round: true }, { x: 405, y: 355, w: 17, h: 12, round: true }, { x: 398, y: 398, w: 17, h: 12, round: true },
    { x: 82, y: 598, w: 21, h: 16, round: true }, { x: 398, y: 598, w: 21, h: 16, round: true },
    { x: 36, y: 574, w: 12, h: 23 }, { x: 444, y: 574, w: 12, h: 23 },
  ];
  lights.forEach((lamp, i) => {
    const on = lightMode !== 'idle' || Math.sin(time * 2 + i * 0.6) > 0.65;
    ctx.save();
    if (lamp.round) {
      ctx.beginPath(); ctx.ellipse(lamp.x, lamp.y, lamp.w / 2, lamp.h / 2, 0, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(material(art.orangeButton, 0, on ? 1.65 : 1), 93, 92, 330, 170,
        lamp.x - lamp.w / 2, lamp.y - lamp.h / 2, lamp.w, lamp.h);
    } else {
      ctx.drawImage(material(art.lamp, 0, on ? 1.65 : 1), 42, 147, 424, 214,
        lamp.x - lamp.w / 2, lamp.y - lamp.h / 2, lamp.w, lamp.h);
    }
    ctx.restore();
  });
}

export function drawLevelMechanisms(ctx: CanvasRenderingContext2D, art: PinballArtwork, engine: PinballMechanisms) {
  for (const def of engine.definitions) {
    const pose = mechanismPose(def, engine.time);
    const state = engine.state(def.id);
    const brightness = state.flash > 0 ? 1.65 : 1;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    if (def.kind === 'gate') {
      ctx.drawImage(material(art.kineticGate, 0, brightness), 24, 184, 480, 190,
        -def.width / 2 - 2, -11, def.width + 4, 28);
    } else if (def.kind === 'rotor') {
      // La rotación ocurre en el plano de la mesa, conservando la perspectiva.
      ctx.scale(1, 0.72);
      ctx.rotate(pose.angle + Math.PI / 2);
      const r = def.radius * 1.15;
      ctx.drawImage(material(art.turbine, 0, brightness), 30, 25, 452, 452, -r, -r, r * 2, r * 2);
    } else if (def.kind === 'portal') {
      const hue = def.id.includes('right') ? 65 : 0;
      const portalBrightness = state.cooldown > 0 && state.flash === 0 ? 0.72 : brightness;
      ctx.drawImage(material(art.quantumPortal, hue, portalBrightness), 24, 110, 470, 340,
        -def.radius * 1.5, -def.radius * 1.1, def.radius * 3, def.radius * 2.25);
      // La energía late dentro del propio pozo.
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, -2, def.radius * 0.85, def.radius * 0.58, 0, 0, Math.PI * 2); ctx.clip();
      ctx.globalAlpha = 0.15 + Math.sin(engine.time * 4) * 0.06;
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = def.color; ctx.fillRect(-def.radius, -def.radius, def.radius * 2, def.radius * 2);
      ctx.restore();
    } else if (def.kind === 'capacitor') {
      const size = def.radius * 2.3;
      const height = def.radius * 2.2;
      const left = -def.radius * 1.15, top = -def.radius * 1.4;
      ctx.drawImage(material(art.hyperCapacitor, 0, brightness), 48, 38, 426, 400, left, top, size, height);
      const lamps = [[90, 315, 90, 90], [215, 329, 100, 90], [343, 303, 95, 90]];
      for (let i = 0; i < state.charge; i++) {
        const [x, y, w, h] = lamps[i];
        ctx.drawImage(material(art.hyperCapacitor, 0, 1.65), x, y, w, h,
          left + (x - 48) / 426 * size, top + (y - 38) / 400 * height, w / 426 * size, h / 400 * height);
      }
    } else if (def.kind === 'comet') {
      ctx.drawImage(material(art.cometCrystal, 0, brightness), 55, 40, 405, 403,
        -def.radius * 1.25, -def.radius * 1.9, def.radius * 2.5, def.radius * 3.15);
    } else {
      const warning = pose.warning && Math.floor(engine.time * 10) % 2 === 0;
      const image = material(art.timedGate, 0, warning ? 1.65 : brightness);
      const offset = pose.open * def.width * 0.36;
      const half = def.width / 2;
      // Cada hoja se desplaza igual que su cápsula de colisión independiente.
      ctx.drawImage(image, 24, 145, 230, 200, -half - offset, -9, half, def.height + 14);
      ctx.drawImage(image, 260, 145, 230, 200, offset, -9, half, def.height + 14);
    }
    ctx.restore();
  }
}

export function drawWireRail(ctx: CanvasRenderingContext2D, points: Vec2[], color: string, active: boolean) {
  const normal = (i: number) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: -dy / length, y: dx / length };
  };
  const trace = (offset: number) => {
    ctx.beginPath();
    points.forEach((p, i) => {
      const n = normal(i);
      const x = p.x + n.x * offset;
      const y = p.y + n.y * offset;
      if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 12; i < points.length - 3; i += 22) {
    const p = points[i];
    const n = normal(i);
    for (const sign of [-1, 1]) {
      const x = p.x + n.x * 9 * sign;
      const y = p.y + n.y * 9 * sign;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 15);
      ctx.strokeStyle = '#17182f'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#9b9fbf'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x, y + 15, 3.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b7b9d1'; ctx.fill();
    }
  }
  for (const offset of [-9, 9]) {
    trace(offset);
    ctx.strokeStyle = '#090b19'; ctx.lineWidth = 6; ctx.stroke();
    trace(offset);
    ctx.strokeStyle = '#8b94b7'; ctx.lineWidth = 3.8; ctx.stroke();
    trace(offset - 0.7);
    ctx.strokeStyle = '#d1d9e8'; ctx.lineWidth = 0.9; ctx.stroke();
  }
  for (let i = 4; i < points.length - 3; i += 9) {
    const p = points[i];
    const next = points[Math.min(i + 1, points.length - 1)];
    const angle = Math.atan2(next.y - p.y, next.x - p.x) + Math.PI / 2;
    ctx.save();
    ctx.translate(p.x, p.y - 4);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 6, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#171a2f'; ctx.lineWidth = 4.5; ctx.stroke();
    ctx.strokeStyle = '#bbc2df'; ctx.lineWidth = 2.3; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.restore();
  }
  if (active) {
    trace(0);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.globalAlpha = 0.6; ctx.stroke();
  }
  ctx.restore();
}
