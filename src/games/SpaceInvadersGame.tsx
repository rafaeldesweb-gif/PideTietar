import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, RotateCcw, X, Zap } from 'lucide-react';
import { useGameScore } from './useGameScore';
import './SpaceInvadersGame.css';

interface SpaceInvadersGameProps { onClose?: () => void; }
type Screen = 'start' | 'playing' | 'over' | 'won';
type Aviso = { text: string; until: number; tone: 'vida' | 'logro' };
type Control = 'left' | 'right' | 'fire';
type InvaderKind = 0 | 1 | 2 | 3;

interface Invader {
  x: number;
  y: number;
  alive: boolean;
  row: number;
  kind: InvaderKind;
  diving: boolean;
}
interface Shot { x: number; y: number; speed: number; enemy: boolean; }
interface ExplosionFx {
  x: number;
  y: number;
  startedAt: number;
  until: number;
  color: string;
  scale: number;
}
/** Nave de la fila superior que se desprende, persigue y vuelve a su puesto. */
interface Diver {
  invader: Invader;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  targetX: number;
  amp: number;
  verticalAmp: number;
  freq: number;
  phase: number;
  elapsed: number;
  returnElapsed: number;
  returnStartX: number;
  returnStartY: number;
  returning: boolean;
  completed: boolean;
  angle: number;
}
/** Bono cometa: pasa horizontalmente de un lado a otro del tablero. */
interface Comet {
  x: number;
  y: number;
  speed: number;
  direction: 1 | -1;
  startedAt: number;
  duration: number;
}
interface InvadersState {
  playerX: number;
  pointerTarget: number | null;
  invaders: Invader[];
  divers: Diver[];
  diverCooldown: number;
  shots: Shot[];
  score: number;
  lives: number;
  level: number;
  direction: 1 | -1;
  lastTime: number;
  fireCooldown: number;
  enemyCooldown: number;
  levelTransitionUntil: number;
  ended: boolean;
  invulnerableUntil: number;
  flashUntil: number;
  explosions: ExplosionFx[];
  shipExplosion: ExplosionFx | null;
  kamikazeHitFx: { x: number; y: number; until: number } | null;
  comet: Comet | null;
  cometPass: number;
  nextCometAt: number;
  cometHitFx: { x: number; y: number; until: number } | null;
  message: Aviso | null;
}

const WIDTH = 700;
/* 760 × 1,2 = 912: un 10 % más de alto por arriba y otro 10 % por abajo. */
/** Altura ampliada un 25 % para dar más pista de vuelo a la partida. */
const HEIGHT = 1140;
const COLS = 8;
const ROWS = 4;
const SHIP_Y = HEIGHT - 130;
/** 0,99 equivale a hacer la nave un 40 % más pequeña que la versión 1,65. */
const SHIP_DRAW_SCALE = 0.99;
const SHIP_BOUND_X = 62;
const SHIP_HIT_RADIUS_X = 36;
const SHIP_HIT_RADIUS_Y = 30;
const HORIZONTE = HEIGHT * 0.64;
const TARGET_EXPLOSION_MS = 250;
const SHIP_EXPLOSION_MS = 1000;
const INVULNERABLE_MS = 2000;
const MAX_LEVELS = 5;
/** Vidas máximas que se muestran en el dashboard (una extra por nivel superado). */
const MAX_LIVES = 5;
const START_LIVES = 3;
/** Cada nivel empieza un 50 % más rápido que el anterior. */
const VELOCIDAD_POR_NIVEL = 0.5;
/** Marcha lateral base de la formación en el nivel 1 (px/s). */
const MARCHA_BASE = 30;
/** Al despejar la formación, marcha y descenso llegan gradualmente hasta ×2. */
const ACELERACION_MAX_FACTOR = 2;
/** Velocidad de descenso de la formación en el nivel 1 (px/s), +30 %. */
const DESCENSO_BASE = 6.5;
const BONO_KAMIKAZE = 150;
/** Bono por acertar al cometa: 300 puntos. */
const BONO_COMET = 300;
/** Bonos cometa que aparecen por nivel: 3 pases con duración decreciente. */
const COMET_POR_NIVEL = 3;
const DURACIONES_COMETAS = [3, 2.5, 2];
const MARGEN_COMET = 70;
/** Cada bono cometa empieza diez segundos después del anterior. */
const COMET_INTERVAL_MS = 10000;
/** Desde el nivel 3 se desprende una nave superior cada 7 segundos. */
const DIVER_START_LEVEL = 3;
const DIVER_INTERVAL_SECONDS = 7;
const DIVER_INTERVAL_LEVEL_4_SECONDS = 5;
const DIVER_INTERVAL_LEVEL_5_SECONDS = 3;
/** Tiempo máximo de una incursión antes de regresar a la formación. */
const DIVER_ACTIVE_SECONDS = 5;
const DIVER_RETURN_SECONDS = 0.45;

type SpaceInvadersSoundName = 'shoot' | 'hit' | 'kamikaze' | 'kamikazeHit' | 'comet' | 'cometPass' | 'playerHit' | 'victory';
interface SpaceInvadersNote {
  frequency: number;
  delay?: number;
  duration?: number;
  type?: OscillatorType;
  volume?: number;
  endFrequency?: number | null;
}

let spaceInvadersAudioContext: AudioContext | null = null;
let spaceInvadersMusicGain: GainNode | null = null;
let spaceInvadersMusicTimer: number | null = null;

function ensureSpaceInvadersAudioContext(): AudioContext | null {
  if (!spaceInvadersAudioContext) {
    const AudioContextCtor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    try {
      spaceInvadersAudioContext = new AudioContextCtor();
    } catch {
      return null;
    }
  }
  const audio = spaceInvadersAudioContext;
  if (audio.state === 'suspended') void audio.resume();
  return audio;
}

function playSpaceInvadersNote({
  frequency,
  delay = 0,
  duration = 0.12,
  type = 'sine',
  volume = 0.06,
  endFrequency = null,
}: SpaceInvadersNote) {
  const audio = ensureSpaceInvadersAudioContext();
  if (!audio) return;
  try {
    const startAt = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    if (endFrequency !== null) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), startAt + duration);
    }
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
  } catch {
    // Web Audio no está disponible: la partida sigue funcionando sin sonido.
  }
}

function playSpaceInvadersSound(name: SpaceInvadersSoundName) {
  if (name === 'shoot') {
    playSpaceInvadersNote({ frequency: 430, duration: 0.14, type: 'square', volume: 0.08, endFrequency: 150 });
    return;
  }
  if (name === 'hit') {
    playSpaceInvadersNote({ frequency: 230, duration: 0.28, type: 'sawtooth', volume: 0.1, endFrequency: 38 });
    playSpaceInvadersNote({ frequency: 110, duration: 0.3, type: 'triangle', volume: 0.08, endFrequency: 30 });
    return;
  }
  if (name === 'kamikaze') {
    playSpaceInvadersNote({ frequency: 720, duration: 0.32, type: 'sawtooth', volume: 0.09, endFrequency: 120 });
    return;
  }
  if (name === 'kamikazeHit') {
    playSpaceInvadersNote({ frequency: 680, duration: 0.34, type: 'square', volume: 0.1, endFrequency: 140 });
    return;
  }
  if (name === 'playerHit') {
    playSpaceInvadersNote({ frequency: 200, duration: 0.3, type: 'sawtooth', volume: 0.11, endFrequency: 40 });
    return;
  }
  if (name === 'comet') {
    playSpaceInvadersNote({ frequency: 880, duration: 0.36, type: 'square', volume: 0.1, endFrequency: 220 });
    return;
  }
  if (name === 'cometPass') {
    playSpaceInvadersNote({ frequency: 520, duration: 0.5, type: 'sawtooth', volume: 0.06, endFrequency: 180 });
    return;
  }
  // Fanfarria espacial para el objetivo superado o la partida final.
  const victoryNotes: SpaceInvadersNote[] = [
    { frequency: 523.25, delay: 0, duration: 0.16, type: 'triangle', volume: 0.12 },
    { frequency: 659.25, delay: 0.11, duration: 0.18, type: 'triangle', volume: 0.12 },
    { frequency: 783.99, delay: 0.22, duration: 0.24, type: 'triangle', volume: 0.12 },
    { frequency: 1046.5, delay: 0.38, duration: 0.45, type: 'sine', volume: 0.09 },
  ];
  victoryNotes.forEach((note) => playSpaceInvadersNote(note));
}

function startSpaceInvadersMusic() {
  stopSpaceInvadersMusic();
  const audio = ensureSpaceInvadersAudioContext();
  if (!audio) return;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.055, audio.currentTime + 1.5);
  gain.connect(audio.destination);
  spaceInvadersMusicGain = gain;

  // Música alegre tipo «Guerra de las Galaxias»: progresión de acordes con bajo y arpegio.
  const CHORD_PROGRESION = [
    { bass: 110, notes: [220, 261.63, 329.63] },
    { bass: 87.31, notes: [174.61, 220, 261.63] },
    { bass: 130.81, notes: [261.63, 329.63, 392] },
    { bass: 98, notes: [196, 246.94, 293.66] },
  ];
  let step = 0;
  const playStep = () => {
    if (!spaceInvadersMusicGain) return;
    const now = audio.currentTime;
    const chord = CHORD_PROGRESION[Math.floor(step / 4) % CHORD_PROGRESION.length];
    const noteIndex = step % 4;
    const frequency = chord.notes[noteIndex % chord.notes.length];
    const oscillator = audio.createOscillator();
    const noteGain = audio.createGain();
    oscillator.type = noteIndex === 0 || noteIndex === 2 ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    oscillator.connect(noteGain);
    noteGain.connect(spaceInvadersMusicGain);
    oscillator.start(now);
    oscillator.stop(now + 0.24);

    const bassOscillator = audio.createOscillator();
    const bassGain = audio.createGain();
    bassOscillator.type = 'sine';
    bassOscillator.frequency.setValueAtTime(chord.bass, now);
    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    bassOscillator.connect(bassGain);
    bassGain.connect(spaceInvadersMusicGain);
    bassOscillator.start(now);
    bassOscillator.stop(now + 0.26);
    step += 1;
  };
  playStep();
  spaceInvadersMusicTimer = window.setInterval(playStep, 220);
}

function stopSpaceInvadersMusic() {
  if (spaceInvadersMusicTimer !== null) {
    window.clearInterval(spaceInvadersMusicTimer);
    spaceInvadersMusicTimer = null;
  }
  if (spaceInvadersMusicGain) {
    spaceInvadersMusicGain.disconnect();
    spaceInvadersMusicGain = null;
  }
}

/* Paleta del icono: naranja, verde, rosa y cian, con núcleo neón más claro. */
const ROW_COLORS = [
  { main: '#ff8a1f', deep: '#9a3200', light: '#ffd9a0', edge: '#fff2b7', glow: 'rgba(255, 138, 31, .95)' },
  { main: '#8ef23a', deep: '#2c8700', light: '#e2ffb8', edge: '#f2ffd1', glow: 'rgba(142, 242, 58, .95)' },
  { main: '#ff3ec3', deep: '#8e075b', light: '#ffc4f0', edge: '#ffe0fb', glow: 'rgba(255, 62, 195, .95)' },
  { main: '#26e6ff', deep: '#075eaa', light: '#cdd9ff', edge: '#e4ffff', glow: 'rgba(38, 230, 255, .95)' },
];

/**
 * Cada invasor es una pieza independiente, como los accesorios de Pinball.
 * Además de cambiar el acabado entre niveles, la variante conserva su propia
 * silueta y caja de impacto para que lo que se ve y lo que se alcanza al
 * disparar permanezcan sincronizados.
 */
const INVADER_VARIANTS: ReadonlyArray<{
  name: string;
  hitX: number;
  hitY: number;
}> = [
  { name: 'explorador', hitX: 28, hitY: 22 },
  { name: 'trituradora', hitX: 30, hitY: 23 },
  { name: 'orbital', hitX: 31, hitY: 20 },
  { name: 'aguijon', hitX: 27, hitY: 24 },
];

const INVADER_LEVEL_TRIMS = ['#fff0ad', '#b9ffff', '#ffd6fb', '#e7dcff', '#ffffff'];

const buildFormation = (level = 1): Invader[] => Array.from({ length: COLS * ROWS }, (_, index) => ({
  // La formación ocupa menos ancho que el paño para tener un recorrido real
  // de ida y vuelta; el hueco visible entre sprites sigue siendo estrecho.
  x: 112 + (index % COLS) * 68,
  y: 174 + Math.floor(index / COLS) * 68,
  alive: true,
  row: Math.floor(index / COLS),
  kind: ((index + level - 1) % INVADER_VARIANTS.length) as InvaderKind,
  diving: false,
}));

/**
 * Factor multiplicativo por nivel: 1×, 1,5×, 2,25×, 3,375× y 5,0625×.
 * Se comparte entre marcha lateral, descenso, kamikazes y disparos.
 */
const factorNivel = (level: number) => Math.pow(1 + VELOCIDAD_POR_NIVEL, Math.max(0, level - 1));

const diverIntervalForLevel = (level: number) => {
  if (level >= 5) return DIVER_INTERVAL_LEVEL_5_SECONDS;
  if (level === 4) return DIVER_INTERVAL_LEVEL_4_SECONDS;
  return DIVER_INTERVAL_SECONDS;
};

const createState = (): InvadersState => ({
  playerX: WIDTH / 2,
  pointerTarget: null,
  invaders: buildFormation(1),
  divers: [],
  diverCooldown: DIVER_INTERVAL_SECONDS,
  shots: [],
  score: 0,
  lives: START_LIVES,
  level: 1,
  direction: 1,
  lastTime: performance.now(),
  fireCooldown: 0,
  enemyCooldown: 1.2,
  levelTransitionUntil: 0,
  ended: false,
  invulnerableUntil: performance.now() + 900,
  flashUntil: 0,
  explosions: [],
  shipExplosion: null,
  kamikazeHitFx: null,
  comet: null,
  cometPass: 0,
  nextCometAt: performance.now(),
  cometHitFx: null,
  message: null,
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Prepara la formación y los kamikazes de un nivel. */
const prepareLevel = (state: InvadersState, level: number, ahora: number) => {
  state.level = level;
  state.invaders = buildFormation(level);
  state.divers = [];
  state.diverCooldown = diverIntervalForLevel(level);
  state.direction = 1;
  state.shots = [];
  state.enemyCooldown = 1.1;
  state.levelTransitionUntil = 0;
  state.explosions = [];
  state.shipExplosion = null;
  state.kamikazeHitFx = null;
  state.comet = null;
  state.cometPass = 0;
  state.nextCometAt = ahora;
  state.cometHitFx = null;
  state.message = {
    text: level >= DIVER_START_LEVEL
      ? `Nivel ${level} · incursión cada ${diverIntervalForLevel(level)} s`
      : `Nivel ${level}`,
    until: ahora + 1800,
    tone: 'logro',
  };
};

/** Desprende una nave viva de la fila superior y guarda su posición de retorno. */
const createDiver = (state: InvadersState): Diver | null => {
  const candidatos = state.invaders.filter((invader) => (
    invader.alive && !invader.diving && invader.row === 0
  ));
  if (!candidatos.length) return null;

  const invader = candidatos[Math.floor(Math.random() * candidatos.length)];
  const homeX = invader.x;
  const homeY = invader.y;
  invader.diving = true;
  return {
    invader,
    x: homeX,
    y: homeY,
    homeX,
    homeY,
    targetX: clamp(state.playerX + (Math.random() - 0.5) * 150, 70, WIDTH - 70),
    amp: 45 + Math.random() * 70,
    verticalAmp: 55 + Math.random() * 55,
    freq: 1.2 + Math.random() * 1.5,
    phase: Math.random() * Math.PI * 2,
    elapsed: 0,
    returnElapsed: 0,
    returnStartX: homeX,
    returnStartY: homeY,
    returning: false,
    completed: false,
    angle: 0,
  };
};

/** Suelta el bono cometa del pase indicado: 1 derecha→izquierda, 2 izquierda→derecha, 3 derecha→izquierda. */
const createComet = (pass: number, ahora: number): Comet => {
  const direction: 1 | -1 = pass % 2 === 0 ? -1 : 1;
  // `pass` empieza en 0; el índice no debe caer en -1 porque produciría
  // una duración undefined, velocidad NaN y un fallo al pintar el cometa.
  const duration = DURACIONES_COMETAS[Math.min(pass, DURACIONES_COMETAS.length - 1)];
  return {
    x: direction === -1 ? WIDTH + 60 : -60,
    y: 400 + Math.random() * 160,
    speed: (WIDTH + MARGEN_COMET * 2) / duration,
    direction,
    startedAt: ahora,
    duration,
  };
};

// ---------------------------------------------------------------------------
// Sprites cacheados de los invasores.
// ---------------------------------------------------------------------------
const spriteCache = new Map<string, HTMLCanvasElement>();

const invaderRoundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) => {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const invaderPolygon = (ctx: CanvasRenderingContext2D, points: ReadonlyArray<[number, number]>) => {
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
};

const buildInvaderSprite = (level: number, kind: InvaderKind, row: number, frame: 0 | 1): HTMLCanvasElement => {
  const canvasWidth = 86;
  const canvasHeight = 74;
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.translate(canvasWidth / 2, canvasHeight / 2);
  const colors = ROW_COLORS[row % ROW_COLORS.length];
  const trim = INVADER_LEVEL_TRIMS[(level - 1) % INVADER_LEVEL_TRIMS.length];
  const body = ctx.createLinearGradient(0, -28, 0, 27);
  body.addColorStop(0, colors.edge);
  body.addColorStop(0.18, colors.main);
  body.addColorStop(0.68, colors.main);
  body.addColorStop(1, colors.deep);
  const step = frame === 0 ? -3 : 3;

  // Igual que en los accesorios de Pinball: volumen trasero, pieza frontal,
  // bisel y núcleo luminoso, todo en un sprite cacheado por pieza y nivel.
  const plate = (shape: () => void, highlight = true) => {
    ctx.save();
    ctx.translate(4, 6);
    ctx.fillStyle = colors.deep;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 8;
    shape();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = body;
    ctx.shadowColor = colors.glow;
    ctx.shadowBlur = 10;
    shape();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (highlight) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      shape();
      ctx.stroke();
      ctx.restore();
    }
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colors.deep;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-17, 15); ctx.lineTo(-23, 23 + step);
  ctx.moveTo(17, 15); ctx.lineTo(23, 23 - step);
  ctx.stroke();

  if (kind === 0) {
    plate(() => {
      invaderRoundRect(ctx, -25, -14, 50, 29, 8);
    });
    plate(() => invaderPolygon(ctx, [[-23, -8], [-35, 0], [-27, 8], [-22, 6]]), false);
    plate(() => invaderPolygon(ctx, [[23, -8], [35, 0], [27, 8], [22, 6]]), false);
    ctx.strokeStyle = trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(-14, -23); ctx.moveTo(10, -14); ctx.lineTo(14, -23); ctx.stroke();
  } else if (kind === 1) {
    plate(() => invaderPolygon(ctx, [[-27, -7], [-19, -20], [19, -20], [27, -7], [21, 17], [-21, 17]]));
    plate(() => invaderPolygon(ctx, [[-27, -7], [-37, 2], [-26, 12], [-21, 5]]), false);
    plate(() => invaderPolygon(ctx, [[27, -7], [37, 2], [26, 12], [21, 5]]), false);
    ctx.strokeStyle = trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-12, 17); ctx.lineTo(-16, 25 + step); ctx.moveTo(12, 17); ctx.lineTo(16, 25 - step); ctx.stroke();
  } else if (kind === 2) {
    ctx.save();
    ctx.strokeStyle = trim; ctx.lineWidth = 2.4; ctx.shadowColor = colors.glow; ctx.shadowBlur = 7;
    ctx.beginPath(); ctx.ellipse(0, 1, 34, 11, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    plate(() => { ctx.beginPath(); ctx.ellipse(0, -2, 25, 18, 0, 0, Math.PI * 2); ctx.closePath(); });
    plate(() => invaderRoundRect(ctx, -18, 8, 36, 11, 5), false);
    ctx.strokeStyle = trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-13, -17); ctx.lineTo(-8, -25); ctx.moveTo(13, -17); ctx.lineTo(8, -25); ctx.stroke();
  } else if (kind === 3) {
    plate(() => invaderPolygon(ctx, [[0, -25], [28, -5], [19, 20], [0, 27], [-19, 20], [-28, -5]]));
    plate(() => invaderPolygon(ctx, [[-28, -5], [-38, 6], [-22, 10], [-18, 2]]), false);
    plate(() => invaderPolygon(ctx, [[28, -5], [38, 6], [22, 10], [18, 2]]), false);
    ctx.strokeStyle = trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, 23); ctx.lineTo(-12, 29 + step); ctx.moveTo(8, 23); ctx.lineTo(12, 29 - step); ctx.stroke();
  } else {
    plate(() => invaderRoundRect(ctx, -21, -22, 42, 44, 9));
    plate(() => invaderPolygon(ctx, [[-21, -11], [-34, -2], [-25, 12], [-19, 7]]), false);
    plate(() => invaderPolygon(ctx, [[21, -11], [34, -2], [25, 12], [19, 7]]), false);
    ctx.strokeStyle = trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-11, -22); ctx.lineTo(-15, -29); ctx.moveTo(11, -22); ctx.lineTo(15, -29); ctx.stroke();
  }

  // Visera, ojos y núcleo: cambian de posición/forma según la pieza, pero
  // todos comparten el lenguaje de metal iluminado de Pinball.
  const eyeY = kind === 2 ? -4 : -5;
  ctx.fillStyle = '#08132f';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(-9, eyeY, 5, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(9, eyeY, 5, 4, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = colors.light;
  ctx.shadowColor = colors.glow; ctx.shadowBlur = 6;
  ctx.beginPath(); ctx.arc(-9, eyeY, 2, 0, Math.PI * 2); ctx.arc(9, eyeY, 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.arc(0, kind === 2 ? 8 : 9, kind === 3 ? 5 : 4, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  return canvas;
};

const invaderSprite = (level: number, kind: InvaderKind, row: number, frame: 0 | 1) => {
  const key = `${level}-${kind}-${row}-${frame}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const sprite = buildInvaderSprite(level, kind, row, frame);
  spriteCache.set(key, sprite);
  return sprite;
};

// Los invasores y la nave principal son GIF independientes, igual que los
// accesorios de Pinball. Mientras un GIF termina de cargar se usa el sprite
// procedural cacheado como respaldo para no detener la partida.
const gifCache = new Map<string, HTMLImageElement>();

const getGameGif = (key: string, source: string): HTMLImageElement | null => {
  if (typeof Image === 'undefined') return null;
  const cached = gifCache.get(key);
  if (cached) return cached;
  const image = new Image();
  image.decoding = 'async';
  image.src = source;
  gifCache.set(key, image);
  return image;
};

const getInvaderGif = (level: number, kind: InvaderKind) => getGameGif(
  `invader-${level}-${kind}`,
  `/assets/games/space-invaders/invader-level-${level}-model-${kind + 1}.gif`,
);

const getPlayerShipGif = () => getGameGif(
  'player-ship',
  '/assets/games/space-invaders/player-ship.gif',
);

const getBonusGif = (name: 'descending' | 'comet' | 'enemy-shot' | 'player-shot') => getGameGif(
  `bonus-${name}`,
  `/assets/games/space-invaders/${name === 'descending'
    ? 'bonus-descending'
    : name === 'comet'
      ? 'bonus-comet'
      : name === 'enemy-shot'
        ? 'shot-enemy'
        : 'shot-player'}.gif`,
);

const drawInvader = (
  ctx: CanvasRenderingContext2D,
  level: number,
  kind: InvaderKind,
  row: number,
  frame: 0 | 1,
  x: number,
  y: number,
  ahora: number,
  phase: number,
  ritmoDescenso: number,
) => {
  const colors = ROW_COLORS[row % ROW_COLORS.length];
  const pulso = 0.55 + 0.45 * Math.abs(Math.sin(ahora / 135 + phase));
  // Cada nave oscila desde el centro hasta 30 grados a izquierda y derecha.
  // Cada transición base dura 0,5 s y se acorta al subir el ritmo de descenso.
  const intervaloInclinacion = 500 / Math.max(1, ritmoDescenso);
  const duracionCiclo = intervaloInclinacion * 4;
  const tiempoCiclo = (ahora + phase * intervaloInclinacion) % duracionCiclo;
  const fase = tiempoCiclo / intervaloInclinacion;
  const suavizar = (progreso: number) => progreso * progreso * (3 - 2 * progreso);
  let inclinacionGrados = 0;
  if (fase < 1) {
    inclinacionGrados = -30 * suavizar(fase);
  } else if (fase < 2) {
    inclinacionGrados = -30 * (1 - suavizar(fase - 1));
  } else if (fase < 3) {
    inclinacionGrados = 30 * suavizar(fase - 2);
  } else {
    inclinacionGrados = 30 * (1 - suavizar(fase - 3));
  }
  const inclinacion = inclinacionGrados * (Math.PI / 180);

  const gif = getInvaderGif(level, kind);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(inclinacion);
  if (gif?.complete && gif.naturalWidth > 0) {
    const size = 86;
    ctx.drawImage(gif, -size / 2, -size / 2, size, size);
  } else {
    const sprite = invaderSprite(level, kind, row, frame);
    ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
  }
  ctx.restore();

  // Núcleo/poder animado independiente del GIF para que la energía tenga
  // pulso visible incluso cuando el navegador mantiene el mismo frame.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.12 + pulso * 0.2;
  const power = ctx.createRadialGradient(x, y - 2, 1, x, y - 2, 25 + pulso * 7);
  power.addColorStop(0, colors.light);
  power.addColorStop(0.35, colors.glow);
  power.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = power;
  ctx.beginPath();
  ctx.arc(x, y - 2, 25 + pulso * 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

const roundedPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const paintPlanet = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  deep: string,
  bright: string,
  ring = false,
) => {
  const fill = ctx.createRadialGradient(cx - radius * 0.38, cy - radius * 0.42, radius * 0.1, cx, cy, radius);
  fill.addColorStop(0, bright);
  fill.addColorStop(0.55, deep);
  fill.addColorStop(1, 'rgba(10, 6, 30, .95)');
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 200, 255, .28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (!ring) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42);
  ctx.strokeStyle = 'rgba(255, 170, 240, .5)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.7, radius * 0.46, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 220, 255, .3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.9, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
};

const paintGalaxy = (ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.5);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 1.4);
  halo.addColorStop(0, 'rgba(255, 200, 255, .55)');
  halo.addColorStop(0.45, 'rgba(190, 110, 255, .28)');
  halo.addColorStop(1, 'rgba(120, 40, 200, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.4, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * (0.35 + i * 0.16), radius * (0.14 + i * 0.1), 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 150, 235, ${0.42 - i * 0.06})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
};

const paintBackdrop = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#040b2b');
  sky.addColorStop(0.42, '#0b1647');
  sky.addColorStop(1, '#291066');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Nebulosas.
  const nebula = (cx: number, cy: number, r: number, color: string) => {
    const gradient = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(20, 8, 50, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  };
  nebula(WIDTH * 0.2, HEIGHT * 0.16, 260, 'rgba(60, 150, 255, .18)');
  nebula(WIDTH * 0.84, HEIGHT * 0.3, 300, 'rgba(255, 80, 200, .14)');
  nebula(WIDTH * 0.45, HEIGHT * 0.62, 340, 'rgba(120, 60, 255, .16)');

  // Planetas y galaxia del icono.
  paintPlanet(ctx, WIDTH * 0.04, HEIGHT * 0.04, 132, '#14225d', '#a467ff', true);
  paintGalaxy(ctx, WIDTH * 0.84, HEIGHT * 0.11, 52);
  paintPlanet(ctx, WIDTH * 1.02, HEIGHT * 0.38, 74, '#1a367d', '#6f8dff', false);
  paintPlanet(ctx, WIDTH * 0.02, HEIGHT * 0.5, 46, '#3d1160', '#ff74d6');
  paintPlanet(ctx, WIDTH * 0.95, HEIGHT * 0.88, 96, '#24145d', '#8e5cff', true);

  // Estrellas y destellos fijos.
  for (let i = 0; i < 96; i += 1) {
    const x = (i * 137.5 + 31) % WIDTH;
    const y = (i * 91.7 + 17) % (HEIGHT * 0.8);
    const r = i % 7 === 0 ? 1.9 : i % 3 === 0 ? 1.3 : 0.9;
    ctx.globalAlpha = 0.28 + (i % 4) * 0.16;
    ctx.fillStyle = i % 5 === 0 ? '#cfe6ff' : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Resplandor del horizonte.
  const horizonte = ctx.createRadialGradient(WIDTH / 2, HORIZONTE, 8, WIDTH / 2, HORIZONTE, WIDTH * 0.85);
  horizonte.addColorStop(0, 'rgba(255, 90, 220, .5)');
  horizonte.addColorStop(0.35, 'rgba(140, 60, 255, .22)');
  horizonte.addColorStop(1, 'rgba(20, 8, 50, 0)');
  ctx.fillStyle = horizonte;
  ctx.fillRect(0, HORIZONTE - 220, WIDTH, HEIGHT - HORIZONTE + 220);

  // Rejilla neón en perspectiva.
  ctx.save();
  ctx.strokeStyle = 'rgba(140, 235, 255, .32)';
  ctx.lineWidth = 1;
  for (let i = -12; i <= 12; i += 1) {
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2 + i * 13, HORIZONTE);
    ctx.lineTo(WIDTH / 2 + i * 148, HEIGHT + 4);
    ctx.stroke();
  }
  for (let k = 1; k <= 9; k += 1) {
    const t = k / 9;
    const y = HORIZONTE + (HEIGHT - HORIZONTE) * Math.pow(t, 1.9);
    ctx.globalAlpha = 0.12 + t * 0.44;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Carriles laterales de la pista: el naranja de la referencia da escala y
  // conduce la mirada hacia la nave del jugador.
  ctx.save();
  const railLeft = ctx.createLinearGradient(0, HORIZONTE, 42, HEIGHT);
  railLeft.addColorStop(0, 'rgba(255, 142, 49, .15)');
  railLeft.addColorStop(1, 'rgba(255, 142, 49, .75)');
  const railRight = ctx.createLinearGradient(WIDTH, HORIZONTE, WIDTH - 42, HEIGHT);
  railRight.addColorStop(0, 'rgba(255, 142, 49, .15)');
  railRight.addColorStop(1, 'rgba(255, 142, 49, .75)');
  ctx.lineWidth = 6;
  ctx.shadowColor = 'rgba(255, 122, 34, .9)';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = railLeft;
  ctx.beginPath();
  ctx.moveTo(WIDTH * 0.43, HORIZONTE);
  ctx.lineTo(22, HEIGHT + 4);
  ctx.stroke();
  ctx.strokeStyle = railRight;
  ctx.beginPath();
  ctx.moveTo(WIDTH * 0.57, HORIZONTE);
  ctx.lineTo(WIDTH - 22, HEIGHT + 4);
  ctx.stroke();
  ctx.shadowBlur = 0;

  for (let i = 1; i <= 5; i += 1) {
    const t = i / 6;
    const y = HORIZONTE + (HEIGHT - HORIZONTE) * Math.pow(t, 1.45);
    const leftX = WIDTH * 0.43 + (22 - WIDTH * 0.43) * t;
    const rightX = WIDTH * 0.57 + (WIDTH - 22 - WIDTH * 0.57) * t;
    const segment = 8 + t * 9;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffb24c';
    ctx.shadowColor = '#ff7b24';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(leftX - segment, y);
    ctx.lineTo(leftX + segment, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightX - segment, y);
    ctx.lineTo(rightX + segment, y);
    ctx.stroke();
  }
  ctx.restore();

  const linea = ctx.createLinearGradient(0, HORIZONTE - 3, 0, HORIZONTE + 3);
  linea.addColorStop(0, 'rgba(255, 120, 226, 0)');
  linea.addColorStop(0.5, 'rgba(255, 178, 245, .9)');
  linea.addColorStop(1, 'rgba(255, 120, 226, 0)');
  ctx.fillStyle = linea;
  ctx.fillRect(0, HORIZONTE - 3, WIDTH, 6);

  // Viñeta para que los bordes no distraigan.
  const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.32, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.86);
  vignette.addColorStop(0, 'rgba(6, 3, 20, 0)');
  vignette.addColorStop(1, 'rgba(6, 3, 20, .55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
};

const SPARKLES = [
  { x: 88, y: 210, r: 8, phase: 0 },
  { x: 300, y: 108, r: 6, phase: 1.2 },
  { x: 560, y: 176, r: 7, phase: 2.4 },
  { x: 646, y: 268, r: 5, phase: 3.1 },
  { x: 210, y: 396, r: 6, phase: 4.2 },
  { x: 480, y: 470, r: 7, phase: 5.3 },
  { x: 120, y: 560, r: 5, phase: 0.6 },
  { x: 612, y: 600, r: 6, phase: 2.9 },
];

const drawSparkles = (ctx: CanvasRenderingContext2D, ahora: number) => {
  SPARKLES.forEach((sparkle) => {
    const pulse = 0.4 + 0.6 * Math.abs(Math.sin(ahora / 900 + sparkle.phase));
    const r = sparkle.r * (0.7 + pulse * 0.5);
    ctx.save();
    ctx.translate(sparkle.x, sparkle.y);
    ctx.globalAlpha = 0.35 + pulse * 0.5;
    ctx.fillStyle = '#e6f9ff';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0);
    ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r);
    ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0);
    ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r);
    ctx.fill();
    ctx.restore();
  });
  ctx.globalAlpha = 1;
};

const drawShip = (ctx: CanvasRenderingContext2D, x: number, ahora: number) => {
  ctx.save();
  ctx.translate(x, SHIP_Y);
  // La nave es el primer plano de la referencia: ocupa el carril inferior,
  // pero sigue dejando espacio visible para los controles táctiles.
  ctx.scale(SHIP_DRAW_SCALE, SHIP_DRAW_SCALE);

  // Aura neón bajo la nave.
  const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
  aura.addColorStop(0, 'rgba(120, 230, 255, .32)');
  aura.addColorStop(1, 'rgba(120, 230, 255, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();

  const shipGif = getPlayerShipGif();
  if (shipGif?.complete && shipGif.naturalWidth > 0) {
    // El GIF aporta la pieza 3D animada; la escala conserva la reducción del
    // 40 % solicitada para la nave dentro del paño ampliado.
    ctx.drawImage(shipGif, -58, -58, 116, 116);
    ctx.restore();
    return;
  }

  // Dos motores independientes: la llama se abre como la de la nave de la
  // referencia y el doble núcleo evita que la nave parezca un simple triángulo.
  const largo = 24 + Math.sin(ahora / 70) * 7;
  const dibujarLlama = (motorX: number, escala: number) => {
    const llama = ctx.createLinearGradient(motorX, 15, motorX, 20 + largo * escala);
    llama.addColorStop(0, 'rgba(255, 255, 255, .98)');
    llama.addColorStop(0.28, 'rgba(60, 239, 255, .94)');
    llama.addColorStop(1, 'rgba(71, 92, 255, 0)');
    ctx.fillStyle = llama;
    ctx.beginPath();
    ctx.moveTo(motorX - 6, 14);
    ctx.quadraticCurveTo(motorX, 22 + largo * escala, motorX + 6, 14);
    ctx.closePath();
    ctx.fill();
  };
  dibujarLlama(-16, 0.9);
  dibujarLlama(16, 1.05);

  // Alas rojas con sombra azul y reflejo blanco.
  const ala = ctx.createLinearGradient(0, -4, 0, 28);
  ala.addColorStop(0, '#ff6b5b');
  ala.addColorStop(0.35, '#ff243f');
  ala.addColorStop(1, '#9d123a');
  ctx.fillStyle = ala;
  ctx.shadowColor = 'rgba(255, 59, 70, .9)';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.lineTo(-48, 18);
  ctx.lineTo(-39, 28);
  ctx.lineTo(-10, 20);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(10, -8);
  ctx.lineTo(48, 18);
  ctx.lineTo(39, 28);
  ctx.lineTo(10, 20);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 214, 205, .9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-13, 1);
  ctx.lineTo(-39, 19);
  ctx.moveTo(13, 1);
  ctx.lineTo(39, 19);
  ctx.stroke();

  // Cápsulas de energía en las alas.
  const energia = ctx.createLinearGradient(0, 4, 0, 20);
  energia.addColorStop(0, '#dcffff');
  energia.addColorStop(0.45, '#36eaff');
  energia.addColorStop(1, '#1673e8');
  ctx.fillStyle = energia;
  roundedPath(ctx, -35, 10, 12, 8, 3);
  ctx.fill();
  roundedPath(ctx, 23, 10, 12, 8, 3);
  ctx.fill();

  // Casco metálico ancho.
  const casco = ctx.createLinearGradient(-22, -24, 22, 24);
  casco.addColorStop(0, '#6d7f9e');
  casco.addColorStop(0.25, '#f5fbff');
  casco.addColorStop(0.55, '#ffffff');
  casco.addColorStop(0.8, '#c3d2e8');
  casco.addColorStop(1, '#526681');
  ctx.fillStyle = casco;
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.quadraticCurveTo(17, -23, 21, 6);
  ctx.lineTo(25, 22);
  ctx.lineTo(12, 31);
  ctx.lineTo(-12, 31);
  ctx.lineTo(-25, 22);
  ctx.lineTo(-21, 6);
  ctx.quadraticCurveTo(-17, -23, 0, -38);
  ctx.closePath();
  ctx.shadowColor = 'rgba(120, 210, 255, .8)';
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.shadowBlur = 0;
  // Contorno neón.
  ctx.strokeStyle = 'rgba(150, 240, 255, .95)';
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(95, 230, 255, .95)';
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Franja roja y línea central de energía.
  ctx.fillStyle = 'rgba(255, 59, 70, .88)';
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.lineTo(3.6, 20);
  ctx.lineTo(-3.6, 20);
  ctx.closePath();
  ctx.fill();

  // Cabina cian con núcleo azul profundo.
  const cabina = ctx.createRadialGradient(-2, -17, 1, 0, -13, 14);
  cabina.addColorStop(0, '#ffffff');
  cabina.addColorStop(0.22, '#9effff');
  cabina.addColorStop(0.62, '#25d9ff');
  cabina.addColorStop(1, '#0750a2');
  ctx.fillStyle = cabina;
  ctx.shadowColor = 'rgba(95, 240, 255, .95)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.ellipse(0, -15, 11, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(227, 255, 255, .9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -15, 11, 15, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
};

const drawShots = (ctx: CanvasRenderingContext2D, shots: Shot[], ahora: number) => {
  shots.forEach((shot) => {
    if (shot.enemy) {
      const trail = ctx.createLinearGradient(0, shot.y - 22, 0, shot.y + 22);
      trail.addColorStop(0, 'rgba(255, 54, 117, 0)');
      trail.addColorStop(0.45, '#ff547e');
      trail.addColorStop(0.7, '#ffd0a5');
      trail.addColorStop(1, 'rgba(255, 62, 195, 0)');
      ctx.fillStyle = trail;
      ctx.shadowColor = 'rgba(255, 62, 130, .95)';
      ctx.shadowBlur = 16;
      roundedPath(ctx, shot.x - 4, shot.y - 20, 8, 40, 4);
      ctx.fill();
      ctx.fillStyle = '#fff0d4';
      roundedPath(ctx, shot.x - 1.5, shot.y - 14, 3, 25, 1.5);
      ctx.fill();
    } else {
      const trail = ctx.createLinearGradient(0, shot.y - 25, 0, shot.y + 25);
      trail.addColorStop(0, 'rgba(50, 180, 255, 0)');
      trail.addColorStop(0.4, '#22dfff');
      trail.addColorStop(0.7, '#ffffff');
      trail.addColorStop(1, 'rgba(30, 120, 255, 0)');
      ctx.fillStyle = trail;
      ctx.shadowColor = 'rgba(25, 220, 255, 1)';
      ctx.shadowBlur = 20;
      roundedPath(ctx, shot.x - 4, shot.y - 22, 8, 44, 4);
      ctx.fill();
      ctx.fillStyle = '#fffaff';
      roundedPath(ctx, shot.x - 1.5, shot.y - 17, 3, 30, 1.5);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Proyectil 3D animado: rojo/magenta para los invasores y cian/azul para
    // la nave del jugador. La estela procedural permanece para no perder la
    // lectura de velocidad del disparo.
    const gif = getBonusGif(shot.enemy ? 'enemy-shot' : 'player-shot');
    if (gif?.complete && gif.naturalWidth > 0) {
      const pulse = 0.94 + Math.sin(ahora / 90 + shot.x) * 0.06;
      ctx.drawImage(gif, shot.x - 17 * pulse, shot.y - 36 * pulse, 34 * pulse, 72 * pulse);
    }
  });
};

const drawMiniShip = (ctx: CanvasRenderingContext2D, x: number, y: number, filled: boolean) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.45, 1.45);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#e8fbff';
    ctx.shadowColor = 'rgba(95, 240, 255, .95)';
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(150, 245, 255, .9)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(150, 220, 255, .4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
};

/** Nave kamikaze: cápsula roja con núcleo naranja, halo y estela. */
const drawDiver = (ctx: CanvasRenderingContext2D, diver: Diver, level: number, ahora: number) => {
  const pulso = 0.5 + 0.5 * Math.sin(ahora / 150);
  ctx.save();
  ctx.translate(diver.x, diver.y);
  ctx.rotate(diver.angle);

  // Estela.
  const estela = ctx.createLinearGradient(0, -14, 0, -64);
  estela.addColorStop(0, 'rgba(255, 120, 60, .55)');
  estela.addColorStop(1, 'rgba(255, 60, 20, 0)');
  ctx.fillStyle = estela;
  ctx.beginPath();
  ctx.moveTo(-7, -12);
  ctx.lineTo(0, -64);
  ctx.lineTo(7, -12);
  ctx.closePath();
  ctx.fill();

  // Halo pulsante para distinguirla de los aliens.
  ctx.strokeStyle = `rgba(255, 130, 180, ${0.3 + pulso * 0.4})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 25 + pulso * 5, 0, Math.PI * 2);
  ctx.stroke();

  // El kamikaze conserva el modelo que tenía en la fila superior: no se
  // transforma en el diseño del bono descendente mientras realiza la carga.
  const invaderGif = getInvaderGif(level, diver.invader.kind);
  if (invaderGif?.complete && invaderGif.naturalWidth > 0) {
    const escala = 0.98 + pulso * 0.05;
    ctx.drawImage(invaderGif, -43 * escala, -43 * escala, 86 * escala, 86 * escala);
    ctx.restore();
    return;
  }

  ctx.scale(1.12, 1.12);

  // Respaldo procedural con la misma silueta y paleta del invasor elegido.
  const sprite = invaderSprite(level, diver.invader.kind, diver.invader.row, Math.floor(ahora / 380) % 2 as 0 | 1);
  ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);

  ctx.restore();
};

const drawComet = (ctx: CanvasRenderingContext2D, comet: Comet, ahora: number) => {
  const pulso = 0.7 + 0.3 * Math.sin(ahora / 130);
  const colaLargo = 132 + pulso * 18;
  const colaX = comet.x - comet.direction * colaLargo;

  // Halo cálido alrededor del núcleo, sin anillos ni retículas: el bono es un
  // objeto espacial con volumen, no un marcador plano.
  const halo = ctx.createRadialGradient(comet.x, comet.y, 2, comet.x, comet.y, 50);
  halo.addColorStop(0, `rgba(255, 255, 220, ${0.9 * pulso})`);
  halo.addColorStop(0.28, 'rgba(255, 231, 104, .64)');
  halo.addColorStop(0.62, 'rgba(255, 159, 32, .25)');
  halo.addColorStop(1, 'rgba(255, 90, 20, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(comet.x, comet.y, 50, 0, Math.PI * 2);
  ctx.fill();

  // Cola ancha y translúcida, siempre detrás según el sentido de avance.
  const cola = ctx.createLinearGradient(comet.x, comet.y, colaX, comet.y);
  cola.addColorStop(0, 'rgba(255, 255, 238, .98)');
  cola.addColorStop(0.18, 'rgba(255, 235, 113, .86)');
  cola.addColorStop(0.58, 'rgba(255, 161, 43, .32)');
  cola.addColorStop(1, 'rgba(255, 80, 20, 0)');
  ctx.fillStyle = cola;
  ctx.shadowColor = 'rgba(255, 157, 42, .85)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(comet.x - comet.direction * 3, comet.y - 7);
  ctx.lineTo(colaX, comet.y - 22);
  ctx.lineTo(colaX, comet.y + 22);
  ctx.lineTo(comet.x - comet.direction * 3, comet.y + 7);
  ctx.closePath();
  ctx.fill();

  // Filamento central, más blanco y estrecho, para marcar la dirección.
  const filamento = ctx.createLinearGradient(comet.x, comet.y, colaX, comet.y);
  filamento.addColorStop(0, 'rgba(255, 255, 255, .98)');
  filamento.addColorStop(0.3, 'rgba(255, 230, 160, .68)');
  filamento.addColorStop(1, 'rgba(255, 155, 44, 0)');
  ctx.fillStyle = filamento;
  ctx.beginPath();
  ctx.moveTo(comet.x - comet.direction * 1, comet.y - 3);
  ctx.lineTo(colaX, comet.y - 7);
  ctx.lineTo(colaX, comet.y + 7);
  ctx.lineTo(comet.x - comet.direction * 1, comet.y + 3);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Partículas doradas que continúan la cola sin crear un contorno circular.
  ctx.fillStyle = 'rgba(255, 235, 132, .78)';
  for (let i = 1; i <= 3; i += 1) {
    const t = i / 4;
    const particleX = comet.x - comet.direction * (28 + t * 88);
    const particleY = comet.y + Math.sin(ahora / 120 + i) * (2 + i);
    ctx.globalAlpha = 0.72 - i * 0.14;
    ctx.beginPath();
    ctx.arc(particleX, particleY, 2.4 - i * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Cabeza facetada: primero la extrusión oscura, después la carcasa dorada.
  const dibujarCabeza = () => {
    ctx.beginPath();
    ctx.moveTo(comet.x + comet.direction * 16, comet.y);
    ctx.lineTo(comet.x + comet.direction * 7, comet.y - 13);
    ctx.lineTo(comet.x - comet.direction * 6, comet.y - 11);
    ctx.lineTo(comet.x - comet.direction * 15, comet.y - 2);
    ctx.lineTo(comet.x - comet.direction * 10, comet.y + 10);
    ctx.lineTo(comet.x + comet.direction * 3, comet.y + 14);
    ctx.lineTo(comet.x + comet.direction * 13, comet.y + 7);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(4, 5);
  ctx.fillStyle = '#9b430b';
  ctx.shadowColor = 'rgba(255, 143, 30, .85)';
  ctx.shadowBlur = 15;
  dibujarCabeza();
  ctx.fill();
  ctx.restore();

  const nucleo = ctx.createRadialGradient(comet.x - comet.direction * 4, comet.y - 5, 1, comet.x, comet.y, 16);
  nucleo.addColorStop(0, '#ffffff');
  nucleo.addColorStop(0.2, '#fffbd0');
  nucleo.addColorStop(0.52, '#ffe34f');
  nucleo.addColorStop(0.82, '#f69b19');
  nucleo.addColorStop(1, '#b84b0b');
  ctx.fillStyle = nucleo;
  ctx.shadowColor = 'rgba(255, 208, 82, 1)';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  dibujarCabeza();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Faceta inferior y reflejo especular para ligar el bono con la nave y los
  // invasores, que también usan carcasa, sombra y núcleo luminoso.
  ctx.fillStyle = 'rgba(178, 57, 8, .48)';
  ctx.beginPath();
  ctx.moveTo(comet.x - comet.direction * 10, comet.y + 2);
  ctx.lineTo(comet.x - comet.direction * 3, comet.y + 14);
  ctx.lineTo(comet.x + comet.direction * 10, comet.y + 6);
  ctx.lineTo(comet.x + comet.direction * 4, comet.y - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 232, .92)';
  ctx.beginPath();
  ctx.ellipse(comet.x - comet.direction * 4, comet.y - 5, 4, 2.5, comet.direction === 1 ? -0.3 : 0.3, 0, Math.PI * 2);
  ctx.fill();

  const cometGif = getBonusGif('comet');
  if (cometGif?.complete && cometGif.naturalWidth > 0) {
    const escala = 0.92 + pulso * 0.12;
    ctx.save();
    ctx.translate(comet.x, comet.y);
    ctx.scale(comet.direction, 1);
    ctx.drawImage(cometGif, -27 * escala, -27 * escala, 54 * escala, 54 * escala);
    ctx.restore();
  }
};

/** Dashboard superior: puntos, nivel, vidas y récord en una barra translúcida. */
const drawDashboard = (ctx: CanvasRenderingContext2D, state: InvadersState | null, bestScore: number) => {
  const x = 16;
  const y = 14;
  const w = WIDTH - 32;
  const h = 88;

  ctx.save();
  roundedPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = 'rgba(9, 5, 28, .7)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(94, 226, 255, .5)';
  ctx.lineWidth = 1.4;
  ctx.shadowColor = 'rgba(60, 200, 255, .5)';
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Puntos.
  ctx.textAlign = 'left';
  ctx.font = '900 13px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(190, 224, 255, .85)';
  ctx.fillText('PUNTOS', x + 24, y + 27);
  ctx.font = '900 38px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(120, 230, 255, .95)';
  ctx.shadowBlur = 18;
  ctx.fillText(String(state?.score ?? 0), x + 24, y + 70);
  ctx.shadowBlur = 0;

  // Récord.
  ctx.textAlign = 'right';
  ctx.font = '900 13px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255, 200, 242, .9)';
  ctx.fillText('RÉCORD', x + w - 24, y + 27);
  ctx.font = '900 38px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255, 120, 220, .95)';
  ctx.shadowBlur = 18;
  ctx.fillText(String(bestScore), x + w - 24, y + 70);
  ctx.shadowBlur = 0;

  // Vidas y nivel.
  const lives = state?.lives ?? START_LIVES;
  const centro = WIDTH / 2;
  const hueco = 27;
  const inicioVidas = centro - ((MAX_LIVES - 1) * hueco) / 2;
  for (let i = 0; i < MAX_LIVES; i += 1) {
    drawMiniShip(ctx, inicioVidas + i * hueco, y + 33, i < lives);
  }
  ctx.textAlign = 'center';
  ctx.font = '900 16px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(176, 245, 255, .98)';
  ctx.shadowColor = 'rgba(80, 220, 255, .95)';
  ctx.shadowBlur = 14;
  ctx.fillText(`NIVEL ${state?.level ?? 1}/${MAX_LEVELS}`, centro, y + 74);
  ctx.shadowBlur = 0;
  ctx.restore();
};

const drawMessage = (ctx: CanvasRenderingContext2D, message: Aviso | null, ahora: number) => {
  if (!message || ahora >= message.until) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (message.until - ahora) / 320);
  ctx.font = '900 17px system-ui, -apple-system, "Segoe UI", sans-serif';
  const ancho = ctx.measureText(message.text).width + 42;
  roundedPath(ctx, (WIDTH - ancho) / 2, 108, ancho, 46, 23);
  ctx.fillStyle = 'rgba(12, 5, 32, .85)';
  ctx.fill();
  ctx.strokeStyle = message.tone === 'logro' ? 'rgba(80, 236, 255, .85)' : 'rgba(255, 90, 130, .85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = message.tone === 'logro' ? '#a9fbff' : '#ffd0dc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message.text, WIDTH / 2, 132);
  ctx.restore();
};

const drawHitFlash = (ctx: CanvasRenderingContext2D, ahora: number, until: number) => {
  if (ahora >= until) return;
  const fuerza = (until - ahora) / 420;
  const gradient = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.2, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.78);
  gradient.addColorStop(0, 'rgba(255, 40, 90, 0)');
  gradient.addColorStop(1, `rgba(255, 40, 90, ${0.55 * fuerza})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
};

/** Explosión breve de impacto, con volumen y fragmentos radiales. */
const drawExplosion = (ctx: CanvasRenderingContext2D, fx: ExplosionFx, ahora: number) => {
  if (ahora >= fx.until) return;
  const duracion = Math.max(1, fx.until - fx.startedAt);
  const progreso = clamp((ahora - fx.startedAt) / duracion, 0, 1);
  const restante = 1 - progreso;
  const pulso = Math.sin(progreso * Math.PI);
  const radio = fx.scale * (18 + progreso * 48);

  ctx.save();
  ctx.translate(fx.x, fx.y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.3 + restante * 0.7;

  const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, radio * 1.55);
  halo.addColorStop(0, 'rgba(255, 255, 238, .98)');
  halo.addColorStop(0.18, 'rgba(255, 221, 130, .92)');
  halo.addColorStop(0.5, `${fx.color}b8`);
  halo.addColorStop(1, `${fx.color}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radio * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = (0.45 + pulso * 0.55) * restante;
  ctx.strokeStyle = '#fff8d8';
  ctx.lineWidth = Math.max(1.5, fx.scale * 3.2 * restante);
  ctx.beginPath();
  ctx.arc(0, 0, radio * (0.45 + progreso * 0.7), 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = fx.color;
  ctx.lineWidth = Math.max(1, fx.scale * 2.2 * restante);
  for (let indice = 0; indice < 10; indice += 1) {
    const angulo = (indice / 10) * Math.PI * 2 + progreso * 1.4;
    const inicio = radio * (0.35 + progreso * 0.25);
    const fin = radio * (0.78 + progreso * 0.55);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angulo) * inicio, Math.sin(angulo) * inicio);
    ctx.lineTo(Math.cos(angulo) * fin, Math.sin(angulo) * fin);
    ctx.stroke();
  }
  ctx.restore();
};

export default function SpaceInvadersGame({ onClose }: SpaceInvadersGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<InvadersState | null>(null);
  const screenRef = useRef<Screen>('start');
  const keysRef = useRef(new Set<string>());
  const controlsRef = useRef(new Set<Control>());
  const draggingRef = useRef(false);
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [tamanio, setTamanio] = useState<{ w: number; h: number } | null>(null);
  const [screen, setScreen] = useState<Screen>('start');
  const { bestScore, saving, saveScore } = useGameScore('space-invaders', 'pideya-game-space-invaders-best-v1');

  useEffect(() => { screenRef.current = screen; }, [screen]);

  // Ajusta el lienzo al hueco disponible conservando la proporción 700 × 1140
  // (con `max-height` a secas el navegador aplastaba el dibujo).
  useEffect(() => {
    const contenedor = sectionRef.current;
    if (!contenedor) return undefined;
    const ajustar = () => {
      const ancho = contenedor.clientWidth;
      const alto = contenedor.clientHeight;
      if (!ancho || !alto) return;
      const escala = Math.min(ancho / WIDTH, alto / HEIGHT);
      setTamanio({
        w: Math.max(1, Math.floor(WIDTH * escala)),
        h: Math.max(1, Math.floor(HEIGHT * escala)),
      });
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(contenedor);
    return () => observador.disconnect();
  }, []);

  const finishGame = useCallback((next: 'over' | 'won') => {
    const state = stateRef.current;
    if (!state || state.ended) return;
    state.ended = true;
    keysRef.current.clear();
    controlsRef.current.clear();
    screenRef.current = next;
    setScreen(next);
    stopSpaceInvadersMusic();
    void saveScore(state.score, state.level);
  }, [saveScore]);

  const startGame = useCallback(() => {
    const state = createState();
    state.message = { text: 'Nivel 1', until: performance.now() + 1800, tone: 'logro' };
    stateRef.current = state;
    keysRef.current.clear();
    controlsRef.current.clear();
    screenRef.current = 'playing';
    setScreen('playing');
    startSpaceInvadersMusic();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    if (!backdropRef.current) {
      const backdrop = document.createElement('canvas');
      backdrop.width = WIDTH;
      backdrop.height = HEIGHT;
      paintBackdrop(backdrop);
      backdropRef.current = backdrop;
    }
    const backdrop = backdropRef.current;

    const shoot = () => {
      const state = stateRef.current;
      if (!state || screenRef.current !== 'playing' || state.fireCooldown > 0) return;
      state.shots.push({ x: state.playerX, y: SHIP_Y - 32, speed: -430, enemy: false });
      state.fireCooldown = 0.3;
      playSpaceInvadersSound('shoot');
    };

    let frame = 0;

    const draw = (now: number) => {
      // Red de seguridad ante cualquier transformación sin restaurar.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const state = stateRef.current;
      const delta = state ? Math.min(0.035, Math.max(0.008, (now - state.lastTime) / 1000)) : 0.016;
      if (state) state.lastTime = now;

      if (state && screenRef.current === 'playing') {
        // Cambio de nivel pendiente.
        if (state.levelTransitionUntil && now >= state.levelTransitionUntil) {
          prepareLevel(state, state.level + 1, now);
        }

        const factor = factorNivel(state.level);
        const izquierda = keysRef.current.has('ArrowLeft') || keysRef.current.has('a') || controlsRef.current.has('left');
        const derecha = keysRef.current.has('ArrowRight') || keysRef.current.has('d') || controlsRef.current.has('right');
        if (izquierda || derecha) {
          state.pointerTarget = null;
          state.playerX += (derecha ? 1 : -1) * 330 * delta;
        } else if (state.pointerTarget !== null) {
          state.playerX += (state.pointerTarget - state.playerX) * Math.min(1, delta * 14);
        }
        state.playerX = clamp(state.playerX, SHIP_BOUND_X, WIDTH - SHIP_BOUND_X);

        if (keysRef.current.has(' ') || controlsRef.current.has('fire')) shoot();
        state.fireCooldown = Math.max(0, state.fireCooldown - delta);
        state.enemyCooldown -= delta;

        const alive = state.invaders.filter((invader) => invader.alive);
        const formationAlive = alive.filter((invader) => !invader.diving);
        const total = state.invaders.length;
        // Marcha y bajada: ambas velocidades aumentan de forma continua
        // conforme se destruye la formación, hasta un máximo del 100 %. Antes
        // solo se aplicaba esta aceleración al movimiento lateral, por eso el
        // descenso permanecía casi constante.
        const desgaste = Math.min(
          ACELERACION_MAX_FACTOR,
          1 + (1 - alive.length / total) * (ACELERACION_MAX_FACTOR - 1),
        );
        const velocidad = MARCHA_BASE * factor * desgaste;
        const bajada = DESCENSO_BASE * factor * desgaste;
        if (formationAlive.length > 0) {
          const margenInvasores = 44;
          const izquierda = Math.min(...formationAlive.map((invader) => invader.x));
          const derecha = Math.max(...formationAlive.map((invader) => invader.x));
          const paso = velocidad * delta;
          const alcanzaBorde = state.direction === 1
            ? derecha + paso >= WIDTH - margenInvasores
            : izquierda - paso <= margenInvasores;
          if (alcanzaBorde) state.direction = state.direction === 1 ? -1 : 1;

          const desplazamiento = state.direction * paso;
          formationAlive.forEach((invader) => {
            invader.x = clamp(invader.x + desplazamiento, margenInvasores, WIDTH - margenInvasores);
            invader.y += bajada * delta;
          });
        }

        // Desde el nivel 3, una nave de la fila superior se desprende con el
        // intervalo del nivel. Nunca se superponen dos kamikazes.
        if (!state.levelTransitionUntil && state.level >= DIVER_START_LEVEL) {
          state.diverCooldown -= delta;
          if (state.diverCooldown <= 0 && state.divers.length === 0) {
            const diver = createDiver(state);
            if (diver) {
              state.divers.push(diver);
              playSpaceInvadersSound('kamikaze');
              state.diverCooldown = diverIntervalForLevel(state.level);
            } else {
              // Si ya no quedan naves en la fila superior, se evita intentar
              // crear un kamikaze en cada fotograma.
              state.diverCooldown = diverIntervalForLevel(state.level);
            }
          }
        }
        state.divers.forEach((diver) => {
          if (diver.returning) {
            diver.returnElapsed += delta;
            const progreso = clamp(diver.returnElapsed / DIVER_RETURN_SECONDS, 0, 1);
            const suavizado = progreso * progreso * (3 - 2 * progreso);
            diver.x = diver.returnStartX + (diver.homeX - diver.returnStartX) * suavizado;
            diver.y = diver.returnStartY + (diver.homeY - diver.returnStartY) * suavizado;
            diver.angle *= Math.max(0, 1 - suavizado);
            if (progreso >= 1) {
              diver.invader.diving = false;
              diver.invader.x = diver.homeX;
              diver.invader.y = diver.homeY;
              diver.completed = true;
            }
            return;
          }

          diver.elapsed += delta;
          if (diver.elapsed >= DIVER_ACTIVE_SECONDS) {
            diver.returning = true;
            diver.returnElapsed = 0;
            diver.returnStartX = diver.x;
            diver.returnStartY = diver.y;
            return;
          }

          // La nave baja hacia la altura del jugador, pero zigzaguea en ambos
          // ejes y corrige su rumbo hacia la posición actual del jugador.
          const onda = diver.elapsed * diver.freq * factor + diver.phase;
          const avance = clamp(diver.elapsed / 2.4, 0, 1);
          const jugadorX = clamp(state.playerX, 50, WIDTH - 50);
          const persecucionX = diver.homeX + (jugadorX - diver.homeX) * avance * 0.72;
          // Órbita circular/ovalada alrededor de un centro que desciende y
          // sigue al jugador. El mismo ángulo gobierna ambos ejes para que
          // la nave trace círculos visibles, no dos oscilaciones separadas.
          diver.x = clamp(persecucionX + Math.cos(onda) * diver.amp, 30, WIDTH - 30);
          const alturaObjetivo = SHIP_Y - 28;
          const descenso = diver.homeY + (alturaObjetivo - diver.homeY) * clamp(diver.elapsed / 2.2, 0, 1);
          diver.y = clamp(
            descenso + Math.sin(onda) * diver.verticalAmp,
            diver.homeY - 18,
            SHIP_Y - 8,
          );
          diver.angle = clamp(Math.sin(onda) * 0.55, -0.6, 0.6);
        });
        state.divers = state.divers.filter((diver) => !diver.completed);

        // Bono cometa: pasa horizontalmente de un lado a otro del tablero.
        if (state.comet) {
          state.comet.x += state.comet.speed * delta * state.comet.direction;
          const fuera = state.comet.direction === -1
            ? state.comet.x < -MARGEN_COMET
            : state.comet.x > WIDTH + MARGEN_COMET;
          if (fuera) state.comet = null;
        }
        if (
          !state.comet
          && state.cometPass < COMET_POR_NIVEL
          && now >= state.nextCometAt
          && !state.levelTransitionUntil
        ) {
          state.comet = createComet(state.cometPass, now);
          state.cometPass += 1;
          state.nextCometAt = now + COMET_INTERVAL_MS;
          playSpaceInvadersSound('cometPass');
        }

        if (state.enemyCooldown <= 0 && formationAlive.length) {
          const shooter = formationAlive[Math.floor(Math.random() * formationAlive.length)];
          state.shots.push({ x: shooter.x, y: shooter.y + 22, speed: 220 * factor, enemy: true });
          state.enemyCooldown = Math.max(0.45, 1.35 - state.score / 900 - state.level * 0.05);
        }

        state.shots.forEach((shot) => { shot.y += shot.speed * delta; });
        state.shots = state.shots.filter((shot) => shot.y > -30 && shot.y < HEIGHT + 30);

        for (let shotIndex = state.shots.length - 1; shotIndex >= 0; shotIndex -= 1) {
          const shot = state.shots[shotIndex];
          if (shot.enemy) continue;
          const objetivo = state.invaders.find(
            (item) => {
              const hitbox = INVADER_VARIANTS[item.kind];
              return item.alive
                && !item.diving
                && Math.abs(item.x - shot.x) < hitbox.hitX
                && Math.abs(item.y - shot.y) < hitbox.hitY;
            },
          );
          if (objetivo) {
            objetivo.alive = false;
            state.explosions.push({
              x: shot.x,
              y: shot.y,
              startedAt: now,
              until: now + TARGET_EXPLOSION_MS,
              color: ROW_COLORS[objetivo.row % ROW_COLORS.length].main,
              scale: 1,
            });
            playSpaceInvadersSound('hit');
            state.shots.splice(shotIndex, 1);
            state.score += 10;
            continue;
          }
          // Derribar un kamikaze da un bono.
          const kamikaze = state.divers.findIndex(
            (diver) => Math.abs(diver.x - shot.x) < 26 && Math.abs(diver.y - shot.y) < 24,
          );
          if (kamikaze !== -1) {
            const diver = state.divers[kamikaze];
            diver.invader.alive = false;
            diver.invader.diving = false;
            state.kamikazeHitFx = { x: shot.x, y: shot.y, until: now + TARGET_EXPLOSION_MS };
            state.explosions.push({
              x: shot.x,
              y: shot.y,
              startedAt: now,
              until: now + TARGET_EXPLOSION_MS,
              color: '#ff5f8c',
              scale: 1.15,
            });
            playSpaceInvadersSound('kamikazeHit');
            state.divers.splice(kamikaze, 1);
            state.shots.splice(shotIndex, 1);
            state.score += BONO_KAMIKAZE;
            state.message = { text: `¡Bono +${BONO_KAMIKAZE}!`, until: now + 1400, tone: 'logro' };
          }
          const cometa = state.comet;
          if (cometa && Math.abs(cometa.x - shot.x) < 30 && Math.abs(cometa.y - shot.y) < 26) {
            state.comet = null;
            state.cometHitFx = { x: shot.x, y: shot.y, until: now + TARGET_EXPLOSION_MS };
            state.explosions.push({
              x: shot.x,
              y: shot.y,
              startedAt: now,
              until: now + TARGET_EXPLOSION_MS,
              color: '#ffb52e',
              scale: 1.25,
            });
            playSpaceInvadersSound('comet');
            state.shots.splice(shotIndex, 1);
            state.score += BONO_COMET;
            state.message = { text: `¡Bono +${BONO_COMET}!`, until: now + 1400, tone: 'logro' };
          }
        }

        if (now > state.invulnerableUntil) {
          const disparoEnemigo = state.shots.find(
            (shot) => shot.enemy
              && Math.abs(shot.x - state.playerX) < SHIP_HIT_RADIUS_X
              && Math.abs(shot.y - SHIP_Y) < SHIP_HIT_RADIUS_Y,
          );
          const choqueKamikaze = state.divers.find(
            (diver) => Math.abs(diver.x - state.playerX) < SHIP_HIT_RADIUS_X
              && Math.abs(diver.y - SHIP_Y) < SHIP_HIT_RADIUS_Y,
          );
          if (disparoEnemigo || choqueKamikaze) {
            state.shots = state.shots.filter((shot) => !shot.enemy);
            if (choqueKamikaze) {
              state.divers = state.divers.filter((diver) => {
                if (diver !== choqueKamikaze) return true;
                diver.invader.diving = false;
                diver.invader.x = diver.homeX;
                diver.invader.y = diver.homeY;
                return false;
              });
            }
            playSpaceInvadersSound('playerHit');
            state.shipExplosion = {
              x: state.playerX,
              y: SHIP_Y,
              startedAt: now,
              until: now + SHIP_EXPLOSION_MS,
              color: '#ff476e',
              scale: 1.75,
            };
            state.lives -= 1;
            state.flashUntil = now + 420;
            if (state.lives <= 0) {
              finishGame('over');
            } else {
              // La inmunidad empieza al recibir el impacto y cubre la
              // explosión de 1 s más los 2 s de parpadeo al reaparecer.
              state.invulnerableUntil = now + SHIP_EXPLOSION_MS + INVULNERABLE_MS;
              state.message = { text: '¡Vida perdida!', until: now + 1500, tone: 'vida' };
            }
          }
        }

        if (state.invaders.some((invader) => invader.alive && invader.y > SHIP_Y - 40) && !state.ended) {
          finishGame('over');
        }

        // Nivel despejado o partida ganada.
        if (state.invaders.every((invader) => !invader.alive) && !state.ended && !state.levelTransitionUntil) {
          if (state.level >= MAX_LEVELS) {
            playSpaceInvadersSound('victory');
            finishGame('won');
          } else {
            playSpaceInvadersSound('victory');
            state.levelTransitionUntil = now + 1800;
            state.divers = [];
            state.shots = [];
            // Recompensa: una vida al superar cada nivel (hasta el máximo del HUD).
            const premio = state.lives < MAX_LIVES;
            state.lives = Math.min(MAX_LIVES, state.lives + 1);
            state.message = {
              text: `¡Nivel ${state.level} superado!${premio ? ' · +1 vida' : ''}`,
              until: now + 1700,
              tone: 'logro',
            };
          }
        }
      }

      ctx.drawImage(backdrop, 0, 0);
      drawSparkles(ctx, now);

      if (state) {
        const frameAlien: 0 | 1 = Math.floor(now / 380) % 2 === 0 ? 0 : 1;
        const invasoresVivos = state.invaders.filter((invader) => invader.alive).length;
        const desgaste = state.invaders.length
          ? Math.min(
            ACELERACION_MAX_FACTOR,
            1 + (1 - invasoresVivos / state.invaders.length) * (ACELERACION_MAX_FACTOR - 1),
          )
          : 1;
        const ritmoDescenso = factorNivel(state.level) * desgaste;
        state.invaders.forEach((invader, index) => {
          if (!invader.alive || invader.diving) return;
          drawInvader(
            ctx,
            state.level,
            invader.kind,
            invader.row,
            frameAlien,
            invader.x,
            invader.y,
            now,
            index * 0.7 + invader.row * 0.33,
            ritmoDescenso,
          );
        });

        state.divers.forEach((diver) => drawDiver(ctx, diver, state.level, now));
        drawShots(ctx, state.shots, now);
        if (state.comet) drawComet(ctx, state.comet, now);

        if (state.kamikazeHitFx && now < state.kamikazeHitFx.until) {
          const hitFx = state.kamikazeHitFx;
          const radius = 30 + (hitFx.until - now) * 0.2;
          const glow = ctx.createRadialGradient(hitFx.x, hitFx.y, 2, hitFx.x, hitFx.y, radius);
          glow.addColorStop(0, 'rgba(255, 150, 90, 0.55)');
          glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(hitFx.x - radius, hitFx.y - radius, radius * 2, radius * 2);
        }

        if (state.cometHitFx && now < state.cometHitFx.until) {
          const hitFx = state.cometHitFx;
          const radius = 30 + (hitFx.until - now) * 0.2;
          const glow = ctx.createRadialGradient(hitFx.x, hitFx.y, 2, hitFx.x, hitFx.y, radius);
          glow.addColorStop(0, 'rgba(255, 170, 90, 0.55)');
          glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(hitFx.x - radius, hitFx.y - radius, radius * 2, radius * 2);
        }

        // Los impactos contra cualquier objetivo duran exactamente 250 ms.
        state.explosions = state.explosions.filter((explosion) => now < explosion.until);
        state.explosions.forEach((explosion) => drawExplosion(ctx, explosion, now));

        // La nave permanece sustituida por la explosión durante 1 s. Después
        // reaparece parpadeando durante 2 s, periodo en el que sigue inmune.
        const shipExplosionActive = state.shipExplosion && now < state.shipExplosion.until;
        if (shipExplosionActive && state.shipExplosion) {
          drawExplosion(ctx, state.shipExplosion, now);
        } else {
          const invulnerable = screenRef.current === 'playing' && now < state.invulnerableUntil;
          ctx.globalAlpha = invulnerable ? 0.35 + 0.55 * Math.abs(Math.sin(now / 75)) : 1;
          drawShip(ctx, state.playerX, now);
          ctx.globalAlpha = 1;
          if (state.shipExplosion) state.shipExplosion = null;
        }

        drawDashboard(ctx, state, bestScore);
        drawMessage(ctx, state.message, now);
        drawHitFlash(ctx, now, state.flashUntil);
      } else {
        drawDashboard(ctx, null, bestScore);
      }

      frame = window.requestAnimationFrame(draw);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose?.(); return; }
      if (event.key.toLowerCase() === 'r' && (screenRef.current === 'over' || screenRef.current === 'won')) { startGame(); return; }
      if (['ArrowLeft', 'ArrowRight', 'a', 'd', ' '].includes(event.key)) {
        event.preventDefault();
        keysRef.current.add(event.key);
        if (event.key === ' ') shoot();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => { keysRef.current.delete(event.key); };

    const pointerX = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return clamp(((event.clientX - rect.left) / rect.width) * WIDTH, SHIP_BOUND_X, WIDTH - SHIP_BOUND_X);
    };
    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      draggingRef.current = true;
      const state = stateRef.current;
      if (state) state.pointerTarget = pointerX(event);
      shoot();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!draggingRef.current) return;
      const state = stateRef.current;
      if (state) state.pointerTarget = pointerX(event);
    };
    const onPointerEnd = () => { draggingRef.current = false; };
    const onBlur = () => { keysRef.current.clear(); controlsRef.current.clear(); draggingRef.current = false; };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('pointerleave', onPointerEnd);
    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('pointerleave', onPointerEnd);
      stopSpaceInvadersMusic();
    };
  }, [bestScore, finishGame, onClose, startGame]);

  const pressControl = (control: Control) => (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    controlsRef.current.add(control);
  };
  const releaseControl = (control: Control) => (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    controlsRef.current.delete(control);
  };

  return (
    <section className="pideya-space-invaders" aria-label="Juego Space Invaders" ref={sectionRef}>
      <div className="pideya-space-invaders__stage">
        <canvas
          ref={canvasRef}
          width={WIDTH}
          height={HEIGHT}
          className="pideya-space-invaders__canvas"
          style={tamanio ? { width: `${tamanio.w}px`, height: `${tamanio.h}px` } : undefined}
        />
        {screen === 'start' && (
          <div className="pideya-space-invaders__panel">
            <span>PideYa Play</span>
            <h2>Space Invaders</h2>
            <p>Supera los 5 niveles, esquiva las naves kamikaze y derríbalas para ganar bonos.</p>
            <button type="button" onClick={startGame}><Play /> Empezar</button>
            <small>Botones ◀ ▶ para moverte y el rayo para disparar · teclado A/D y Espacio</small>
          </div>
        )}
        {(screen === 'over' || screen === 'won') && (
          <div className="pideya-space-invaders__panel">
            <span>{screen === 'won' ? '¡Misión cumplida!' : 'Fin de la partida'}</span>
            <h2>{screen === 'won' ? '¡Victoria espacial!' : '¡Nave alcanzada!'}</h2>
            <p>
              Nivel {stateRef.current?.level ?? 1}/{MAX_LEVELS} · Puntuación: {stateRef.current?.score ?? 0} · Récord: {bestScore}
            </p>
            <button type="button" onClick={startGame}><RotateCcw /> Volver a jugar</button>
            <button type="button" className="is-secondary" onClick={onClose}><X /> Salir</button>
            {saving && <small>Guardando puntuación…</small>}
          </div>
        )}
      </div>
      {screen === 'playing' && (
        <div className="pideya-space-invaders__controls" role="group" aria-label="Controles de la nave">
          <div className="pideya-space-invaders__pad" aria-label="Mover la nave">
            <button
              type="button"
              className="pideya-space-invaders__control"
              aria-label="Mover a la izquierda"
              onPointerDown={pressControl('left')}
              onPointerUp={releaseControl('left')}
              onPointerCancel={releaseControl('left')}
              onPointerLeave={releaseControl('left')}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              className="pideya-space-invaders__control"
              aria-label="Mover a la derecha"
              onPointerDown={pressControl('right')}
              onPointerUp={releaseControl('right')}
              onPointerCancel={releaseControl('right')}
              onPointerLeave={releaseControl('right')}
            >
              <ChevronRight />
            </button>
          </div>
          <button
            type="button"
            className="pideya-space-invaders__fire"
            aria-label="Disparar"
            onPointerDown={pressControl('fire')}
            onPointerUp={releaseControl('fire')}
            onPointerCancel={releaseControl('fire')}
            onPointerLeave={releaseControl('fire')}
          >
            <Zap />
          </button>
        </div>
      )}
    </section>
  );
}
