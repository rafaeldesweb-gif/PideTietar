import { alignReferenceLevel, referenceWalls } from './PinballReferenceLayout';
import type { MechanismDef } from './PinballMechanisms';
import { PINBALL_LEVEL_GOALS } from '../../shared/gameScoreRules.js';

export interface Vec2 {
  x: number;
  y: number;
}

export interface WallSegment {
  id?: string;
  a: Vec2;
  b: Vec2;
  restitution?: number;
  isKicker?: boolean;
  color?: string;
}

export interface BumperDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  points: number;
  color: string;
  accent: string;
  kind?: 'pop' | 'star' | 'reactor';
  collisionY?: number;
  art?: 'orange';
}

export interface SlingshotDef {
  id: string;
  p1: Vec2; // top
  p2: Vec2; // outer bottom
  p3: Vec2; // inner bottom (p1->p3 is kicker edge)
  color: string;
}

export interface DropTargetDef {
  id: string;
  bankId: string;
  a: Vec2;
  b: Vec2;
  points: number;
  color: string;
  label: string;
}

export interface RolloverLaneDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  label: string;
  color: string;
}

export interface RampDef {
  id: string;
  name: string;
  entryX: number;
  entryY: number;
  entryRadius: number;
  points: number;
  color: string;
  waypoints: Vec2[];
  artSide?: 'left' | 'right';
  returnPoints?: Vec2[];
}

export interface MovingObstacleDef {
  id: string;
  baseX: number;
  baseY: number;
  width: number;
  height: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
  points: number;
  color: string;
  label: string;
}

export interface SpinnerDef {
  id: string;
  x: number;
  y: number;
  width: number;
  points: number;
  color: string;
}

export interface SaucerDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  points: number;
  color: string;
  label: string;
}

export interface OrbitingVaneDef {
  centerX: number;
  centerY: number;
  orbitRadius: number;
  vaneCount: number;
  vaneRadius: number;
  angularSpeed: number;
  color: string;
  points: number;
}

export interface BossCoreDef {
  x: number;
  y: number;
  radius: number;
  maxShield: number;
  pointsPerHit: number;
  jackpotPoints: number;
  color: string;
}

export interface LevelPalette {
  bgTop: string;
  bgBottom: string;
  gridColor: string;
  primaryNeon: string;
  secondaryNeon: string;
  accentGold: string;
  flipperTop: string;
  flipperGlow: string;
  railChrome: string;
  dangerGlow: string;
}

export interface LevelConfig {
  mechanisms?: MechanismDef[];
  level: number;
  name: string;
  subtitle: string;
  targetScore: number;
  startingBalls: number;
  gravity: number;
  palette: LevelPalette;
  bumpers: BumperDef[];
  slingshots: SlingshotDef[];
  dropTargets: DropTargetDef[];
  rollovers: RolloverLaneDef[];
  ramps: RampDef[];
  movingObstacles: MovingObstacleDef[];
  spinners: SpinnerDef[];
  saucers: SaucerDef[];
  orbitingTurbine?: OrbitingVaneDef;
  bossCore?: BossCoreDef;
  hasUpperFlipper?: boolean;
  hasOutlaneKickbacks?: boolean;
  extraWalls: WallSegment[];
}

export const TABLE_WIDTH = 480;
export const TABLE_HEIGHT = 820;
export const VIEW_WIDTH = 536;
export const PLUNGER_X = 506;
export const BALL_RADIUS = 7;
export const LEVEL_SCORE_GOALS = PINBALL_LEVEL_GOALS;
export const LEVEL_SCORE_GOAL = LEVEL_SCORE_GOALS[0];

// Geometría compartida del nuevo túnel de lanzamiento exterior.
// El resorte en reposo ocupa 84 px (el doble de los 42 px anteriores) y se
// comprime casi por completo mientras se mantiene pulsado el botón.
export const PLUNGER_BALL_REST_Y = 678;
export const PLUNGER_HEAD_REST_Y = 690;
export const PLUNGER_TRAVEL = 80;
export const PLUNGER_SPRING_BASE_Y = 782;

// Escala visual y física común de las paletas. Se reduce el largo un 15 % sin
// mover los pivotes, y el grosor otro 20 % para conservar la nueva proporción.
export const FLIPPER_SIZE_SCALE = 0.85;
export const FLIPPER_THICKNESS_SCALE = 0.8;

export const MAIN_FLIPPERS = {
  left: { x: 132, y: 650, length: 99 * FLIPPER_SIZE_SCALE, baseRadius: 13 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE, tipRadius: 7.7 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE, restAngle: 0.48, activeAngle: -0.52 },
  right: { x: 348, y: 650, length: 99 * FLIPPER_SIZE_SCALE, baseRadius: 13 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE, tipRadius: 7.7 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE, restAngle: Math.PI - 0.48, activeAngle: Math.PI + 0.52 },
};

export const UPPER_LEFT_FLIPPER = {
  x: 78,
  y: 356,
  length: 54 * FLIPPER_SIZE_SCALE,
  baseRadius: 9 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE,
  tipRadius: 5 * FLIPPER_SIZE_SCALE * FLIPPER_THICKNESS_SCALE,
  restAngle: 0.52,
  activeAngle: -0.45,
};

// Build shared outer cabinet & lower lane geometry with >=32px clearance in all lanes
export function buildBaseWalls(): WallSegment[] {
  return referenceWalls();
}

/** Geometría histórica conservada para el formato del proyecto original. */
export function buildOriginalBaseWalls(): WallSegment[] {
  const walls: WallSegment[] = [];

  // Top elliptical arch from (22, 185) -> (242, 24) -> (462, 185)
  const archPoints: Vec2[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = Math.PI + (i / steps) * Math.PI; // PI -> 2*PI
    const x = 242 + Math.cos(t) * 220;
    const y = 185 + Math.sin(t) * 161;
    archPoints.push({ x, y });
  }
  for (let i = 0; i < archPoints.length - 1; i++) {
    walls.push({ a: archPoints[i], b: archPoints[i + 1], restitution: 0.55 });
  }

  // Left outer wall down to drain funnel (vertical past y=678 so outlane stays >=28px wide)
  walls.push({ a: { x: 22, y: 185 }, b: { x: 22, y: 678 }, restitution: 0.5 });
  walls.push({ a: { x: 22, y: 678 }, b: { x: 28, y: 706 }, restitution: 0.4 });
  walls.push({ a: { x: 28, y: 706 }, b: { x: 72, y: 744 }, restitution: 0.4 });
  walls.push({ a: { x: 72, y: 744 }, b: { x: 122, y: 755 }, restitution: 0.4 });
  walls.push({ a: { x: 122, y: 755 }, b: { x: 148, y: 780 }, restitution: 0.35 });
  walls.push({ a: { x: 148, y: 780 }, b: { x: 168, y: 805 }, restitution: 0.35 });

  // Right outer wall of plunger lane
  walls.push({ a: { x: 462, y: 185 }, b: { x: 462, y: 785 }, restitution: 0.45 });
  walls.push({ a: { x: 424, y: 785 }, b: { x: 462, y: 785 }, restitution: 0.25 });

  // Plunger lane inner divider (main playfield right boundary)
  walls.push({ a: { x: 424, y: 175 }, b: { x: 424, y: 785 }, restitution: 0.5 });

  // Main playfield right drain funnel (starts at y=678 so right outlane stays >=28px wide)
  walls.push({ a: { x: 424, y: 678 }, b: { x: 452, y: 706 }, restitution: 0.4 });
  walls.push({ a: { x: 452, y: 706 }, b: { x: 408, y: 744 }, restitution: 0.4 });
  walls.push({ a: { x: 408, y: 744 }, b: { x: 358, y: 755 }, restitution: 0.4 });
  walls.push({ a: { x: 358, y: 755 }, b: { x: 332, y: 780 }, restitution: 0.35 });
  walls.push({ a: { x: 332, y: 780 }, b: { x: 312, y: 805 }, restitution: 0.35 });

  // Left & Right Inlane guide rails (x=54 & x=390 -> 32px outlanes, 32px inlanes!)
  walls.push({ a: { x: 54, y: 558 }, b: { x: 52, y: 590 }, restitution: 0.45 });
  walls.push({ a: { x: 52, y: 590 }, b: { x: 54, y: 648 }, restitution: 0.45 });
  walls.push({ a: { x: 54, y: 648 }, b: { x: 90, y: 684 }, restitution: 0.4 });
  walls.push({ a: { x: 90, y: 620 }, b: { x: 132, y: 650 }, restitution: 0.35 });

  walls.push({ a: { x: 390, y: 558 }, b: { x: 388, y: 590 }, restitution: 0.45 });
  walls.push({ a: { x: 388, y: 590 }, b: { x: 390, y: 648 }, restitution: 0.45 });
  walls.push({ a: { x: 390, y: 648 }, b: { x: 354, y: 684 }, restitution: 0.4 });
  walls.push({ a: { x: 354, y: 620 }, b: { x: 312, y: 650 }, restitution: 0.35 });

  // Top lane dividers (A - B - C)
  walls.push({ a: { x: 124, y: 94 }, b: { x: 124, y: 134 }, restitution: 0.65 });
  walls.push({ a: { x: 184, y: 88 }, b: { x: 184, y: 134 }, restitution: 0.65 });
  walls.push({ a: { x: 244, y: 82 }, b: { x: 244, y: 132 }, restitution: 0.65 });
  walls.push({ a: { x: 304, y: 88 }, b: { x: 304, y: 134 }, restitution: 0.65 });

  return walls;
}

const DEFAULT_SLINGSHOTS = (color: string): SlingshotDef[] => [
  {
    id: 'sling-left',
    p1: { x: 86, y: 562 },
    p2: { x: 86, y: 632 },
    p3: { x: 132, y: 668 },
    color,
  },
  {
    id: 'sling-right',
    p1: { x: 358, y: 562 },
    p2: { x: 358, y: 632 },
    p3: { x: 312, y: 668 },
    color,
  },
];

const ORIGINAL_LEVELS: LevelConfig[] = [
  // NIVEL 1: NEON OVERDRIVE (Classic 80s Midnight Cyan & Amber)
  {
    level: 1,
    name: 'NEON OVERDRIVE',
    subtitle: 'Mesa Clásica 1984',
    targetScore: LEVEL_SCORE_GOALS[0],
    startingBalls: 7,
    gravity: 780,
    palette: {
      bgTop: '#0b0e26',
      bgBottom: '#15193d',
      gridColor: '#2a3570',
      primaryNeon: '#00f5ff',
      secondaryNeon: '#e600ff',
      accentGold: '#ffb700',
      flipperTop: '#00f5ff',
      flipperGlow: '#ff7b00',
      railChrome: '#aeb9d8',
      dangerGlow: '#ff00aa',
    },
    bumpers: [
      { id: 'b1', x: 182, y: 235, radius: 24, points: 500, color: '#d400ff', accent: '#ffd000', kind: 'pop' },
      { id: 'b2', x: 274, y: 235, radius: 24, points: 500, color: '#00f5ff', accent: '#ff8800', kind: 'pop' },
      { id: 'b3', x: 228, y: 312, radius: 26, points: 1000, color: '#ff8800', accent: '#00f5ff', kind: 'star' },
    ],
    slingshots: DEFAULT_SLINGSHOTS('#d400ff'),
    dropTargets: [
      { id: 'dt1', bankId: 'bank1', a: { x: 344, y: 282 }, b: { x: 362, y: 316 }, points: 1200, color: '#00f5ff', label: 'N' },
      { id: 'dt2', bankId: 'bank1', a: { x: 364, y: 324 }, b: { x: 378, y: 360 }, points: 1200, color: '#00f5ff', label: 'E' },
      { id: 'dt3', bankId: 'bank1', a: { x: 380, y: 368 }, b: { x: 388, y: 406 }, points: 1200, color: '#00f5ff', label: 'O' },
    ],
    rollovers: [
      { id: 'ro-a', x: 154, y: 112, radius: 13, label: 'A', color: '#00f5ff' },
      { id: 'ro-b', x: 214, y: 106, radius: 13, label: 'B', color: '#ffb700' },
      { id: 'ro-c', x: 274, y: 106, radius: 13, label: 'C', color: '#e600ff' },
    ],
    ramps: [
      {
        id: 'ramp-left-1',
        name: 'RAMPA NEÓN',
        entryX: 82,
        entryY: 270,
        entryRadius: 21,
        points: 5000,
        color: '#00f5ff',
        waypoints: [
          { x: 82, y: 265 },
          { x: 56, y: 170 },
          { x: 115, y: 92 },
          { x: 230, y: 66 },
          { x: 345, y: 105 },
          { x: 384, y: 220 },
          { x: 386, y: 470 },
          { x: 374, y: 545 },
        ],
      },
    ],
    movingObstacles: [],
    spinners: [{ id: 'sp1', x: 104, y: 405, width: 32, points: 400, color: '#ffb700' }],
    saucers: [],
    extraWalls: [
      { a: { x: 116, y: 292 }, b: { x: 122, y: 350 }, restitution: 0.65 },
    ],
  },

  // NIVEL 2: LASER LABYRINTH (Shifting deflector bar + Dual Ramps + Diamond Bumpers)
  {
    level: 2,
    name: 'LASER LABYRINTH',
    subtitle: 'Barrera Láser Móvil',
    targetScore: LEVEL_SCORE_GOALS[1],
    startingBalls: 7,
    gravity: 820,
    palette: {
      bgTop: '#120a2b',
      bgBottom: '#21104a',
      gridColor: '#43217d',
      primaryNeon: '#ff2ef5',
      secondaryNeon: '#22d3ee',
      accentGold: '#facc15',
      flipperTop: '#22d3ee',
      flipperGlow: '#ff2ef5',
      railChrome: '#c4b5fd',
      dangerGlow: '#ff2ef5',
    },
    bumpers: [
      { id: 'b2-1', x: 222, y: 192, radius: 22, points: 700, color: '#ff2ef5', accent: '#22d3ee', kind: 'star' },
      { id: 'b2-2', x: 164, y: 252, radius: 22, points: 700, color: '#22d3ee', accent: '#facc15', kind: 'pop' },
      { id: 'b2-3', x: 280, y: 252, radius: 22, points: 700, color: '#22d3ee', accent: '#facc15', kind: 'pop' },
      { id: 'b2-4', x: 222, y: 314, radius: 24, points: 1200, color: '#facc15', accent: '#ff2ef5', kind: 'reactor' },
    ],
    slingshots: DEFAULT_SLINGSHOTS('#22d3ee'),
    dropTargets: [
      { id: 'dt2-1', bankId: 'bank-l', a: { x: 58, y: 390 }, b: { x: 68, y: 428 }, points: 1500, color: '#ff2ef5', label: 'L' },
      { id: 'dt2-2', bankId: 'bank-l', a: { x: 70, y: 436 }, b: { x: 82, y: 474 }, points: 1500, color: '#ff2ef5', label: 'A' },
      { id: 'dt2-3', bankId: 'bank-r', a: { x: 386, y: 390 }, b: { x: 376, y: 428 }, points: 1500, color: '#22d3ee', label: 'S' },
      { id: 'dt2-4', bankId: 'bank-r', a: { x: 374, y: 436 }, b: { x: 362, y: 474 }, points: 1500, color: '#22d3ee', label: 'R' },
    ],
    rollovers: [
      { id: 'ro2-a', x: 154, y: 112, radius: 13, label: 'X', color: '#ff2ef5' },
      { id: 'ro2-b', x: 214, y: 106, radius: 13, label: 'Y', color: '#22d3ee' },
      { id: 'ro2-c', x: 274, y: 106, radius: 13, label: 'Z', color: '#facc15' },
    ],
    ramps: [
      {
        id: 'ramp-left-2',
        name: 'RAMPA LÁSER',
        entryX: 84,
        entryY: 272,
        entryRadius: 21,
        points: 6000,
        color: '#ff2ef5',
        waypoints: [
          { x: 84, y: 268 },
          { x: 52, y: 170 },
          { x: 130, y: 84 },
          { x: 240, y: 66 },
          { x: 350, y: 120 },
          { x: 386, y: 340 },
          { x: 374, y: 545 },
        ],
      },
      {
        id: 'ramp-right-2',
        name: 'RAMPA ÓRBITA',
        entryX: 356,
        entryY: 272,
        entryRadius: 21,
        points: 6500,
        color: '#22d3ee',
        waypoints: [
          { x: 356, y: 268 },
          { x: 388, y: 165 },
          { x: 315, y: 82 },
          { x: 205, y: 68 },
          { x: 90, y: 125 },
          { x: 56, y: 345 },
          { x: 70, y: 545 },
        ],
      },
    ],
    movingObstacles: [
      {
        id: 'mov2-1',
        baseX: 222,
        baseY: 425,
        width: 78,
        height: 16,
        ampX: 92,
        ampY: 0,
        speed: 1.9,
        phase: 0,
        points: 2500,
        color: '#facc15',
        label: 'ESCUDO',
      },
    ],
    spinners: [{ id: 'sp2', x: 222, y: 368, width: 34, points: 500, color: '#22d3ee' }],
    saucers: [],
    extraWalls: [
      { a: { x: 128, y: 195 }, b: { x: 112, y: 248 }, restitution: 0.6 },
      { a: { x: 316, y: 195 }, b: { x: 332, y: 248 }, restitution: 0.6 },
    ],
  },

  // NIVEL 3: TURBO CHROME (Upper Mini-Flipper + Patrolling Targets + Outlane Kickbacks)
  {
    level: 3,
    name: 'TURBO CHROME',
    subtitle: 'Mini-Paleta Superior + Turbo',
    targetScore: LEVEL_SCORE_GOALS[2],
    startingBalls: 7,
    gravity: 860,
    palette: {
      bgTop: '#161124',
      bgBottom: '#281833',
      gridColor: '#56315e',
      primaryNeon: '#ff6a00',
      secondaryNeon: '#00f5ff',
      accentGold: '#ffd500',
      flipperTop: '#ffd500',
      flipperGlow: '#ff3c00',
      railChrome: '#e2e8f0',
      dangerGlow: '#ff3c00',
    },
    hasUpperFlipper: true,
    hasOutlaneKickbacks: true,
    bumpers: [
      { id: 'b3-1', x: 205, y: 198, radius: 22, points: 900, color: '#ff6a00', accent: '#ffd500', kind: 'pop' },
      { id: 'b3-2', x: 294, y: 198, radius: 22, points: 900, color: '#00f5ff', accent: '#ff6a00', kind: 'pop' },
      { id: 'b3-3', x: 250, y: 274, radius: 25, points: 1400, color: '#ffd500', accent: '#00f5ff', kind: 'star' },
      { id: 'b3-4', x: 338, y: 292, radius: 20, points: 1200, color: '#ff007f', accent: '#ffd500', kind: 'reactor' },
    ],
    slingshots: DEFAULT_SLINGSHOTS('#ff6a00'),
    dropTargets: [
      { id: 'dt3-1', bankId: 'turbo', a: { x: 344, y: 355 }, b: { x: 360, y: 386 }, points: 1600, color: '#ffd500', label: 'T' },
      { id: 'dt3-2', bankId: 'turbo', a: { x: 362, y: 392 }, b: { x: 376, y: 424 }, points: 1600, color: '#ffd500', label: 'U' },
      { id: 'dt3-3', bankId: 'turbo', a: { x: 378, y: 430 }, b: { x: 388, y: 464 }, points: 1600, color: '#ff6a00', label: 'R' },
      { id: 'dt3-4', bankId: 'turbo', a: { x: 58, y: 425 }, b: { x: 70, y: 462 }, points: 1600, color: '#00f5ff', label: 'B' },
      { id: 'dt3-5', bankId: 'turbo', a: { x: 72, y: 468 }, b: { x: 86, y: 504 }, points: 1600, color: '#00f5ff', label: 'O' },
    ],
    rollovers: [
      { id: 'ro3-a', x: 154, y: 112, radius: 13, label: '1', color: '#ffd500' },
      { id: 'ro3-b', x: 214, y: 106, radius: 13, label: '9', color: '#ff6a00' },
      { id: 'ro3-c', x: 274, y: 106, radius: 13, label: '8', color: '#00f5ff' },
    ],
    ramps: [
      {
        id: 'ramp-turbo-cross',
        name: 'LOOP TURBO',
        entryX: 348,
        entryY: 230,
        entryRadius: 21,
        points: 7500,
        color: '#ffd500',
        waypoints: [
          { x: 348, y: 225 },
          { x: 384, y: 138 },
          { x: 265, y: 62 },
          { x: 120, y: 88 },
          { x: 60, y: 210 },
          { x: 58, y: 410 },
          { x: 70, y: 545 },
        ],
      },
    ],
    movingObstacles: [
      {
        id: 'mov3-1',
        baseX: 230,
        baseY: 385,
        width: 58,
        height: 16,
        ampX: 62,
        ampY: 18,
        speed: 2.3,
        phase: 0,
        points: 3000,
        color: '#ff6a00',
        label: 'TURBO-1',
      },
      {
        id: 'mov3-2',
        baseX: 215,
        baseY: 475,
        width: 54,
        height: 15,
        ampX: 62,
        ampY: 0,
        speed: 2.7,
        phase: Math.PI,
        points: 3000,
        color: '#00f5ff',
        label: 'TURBO-2',
      },
    ],
    spinners: [{ id: 'sp3', x: 145, y: 290, width: 34, points: 650, color: '#ffd500' }],
    saucers: [],
    extraWalls: [
      { a: { x: 22, y: 312 }, b: { x: 78, y: 356 }, restitution: 0.45 },
    ],
  },

  // NIVEL 4: CYBER REACTOR (Rotating Central Turbine + Eject Saucer + Dual Ramps)
  {
    level: 4,
    name: 'CYBER REACTOR',
    subtitle: 'Turbina Giratoria + Cráter Ejector',
    targetScore: LEVEL_SCORE_GOALS[3],
    startingBalls: 7,
    gravity: 900,
    palette: {
      bgTop: '#061a21',
      bgBottom: '#0d2b36',
      gridColor: '#164e63',
      primaryNeon: '#a3ff12',
      secondaryNeon: '#ff2a85',
      accentGold: '#00f5ff',
      flipperTop: '#a3ff12',
      flipperGlow: '#ff2a85',
      railChrome: '#94a3b8',
      dangerGlow: '#ff2a85',
    },
    hasOutlaneKickbacks: true,
    bumpers: [
      { id: 'b4-1', x: 154, y: 196, radius: 21, points: 1200, color: '#a3ff12', accent: '#00f5ff', kind: 'reactor' },
      { id: 'b4-2', x: 294, y: 196, radius: 21, points: 1200, color: '#ff2a85', accent: '#a3ff12', kind: 'reactor' },
      { id: 'b4-3', x: 108, y: 300, radius: 20, points: 1200, color: '#00f5ff', accent: '#ff2a85', kind: 'pop' },
      { id: 'b4-4', x: 340, y: 300, radius: 20, points: 1200, color: '#00f5ff', accent: '#a3ff12', kind: 'pop' },
    ],
    orbitingTurbine: {
      centerX: 224,
      centerY: 315,
      orbitRadius: 44,
      vaneCount: 3,
      vaneRadius: 15,
      angularSpeed: 2.35,
      color: '#a3ff12',
      points: 2500,
    },
    slingshots: DEFAULT_SLINGSHOTS('#a3ff12'),
    dropTargets: [
      { id: 'dt4-1', bankId: 'core', a: { x: 136, y: 425 }, b: { x: 162, y: 450 }, points: 1800, color: '#ff2a85', label: 'C1' },
      { id: 'dt4-2', bankId: 'core', a: { x: 286, y: 450 }, b: { x: 312, y: 425 }, points: 1800, color: '#a3ff12', label: 'C2' },
      { id: 'dt4-3', bankId: 'core', a: { x: 368, y: 350 }, b: { x: 384, y: 390 }, points: 1800, color: '#00f5ff', label: 'C3' },
      { id: 'dt4-4', bankId: 'core', a: { x: 64, y: 350 }, b: { x: 80, y: 390 }, points: 1800, color: '#00f5ff', label: 'C4' },
    ],
    rollovers: [
      { id: 'ro4-a', x: 154, y: 112, radius: 13, label: 'R', color: '#a3ff12' },
      { id: 'ro4-b', x: 214, y: 106, radius: 13, label: 'A', color: '#00f5ff' },
      { id: 'ro4-c', x: 274, y: 106, radius: 13, label: 'D', color: '#ff2a85' },
    ],
    ramps: [
      {
        id: 'ramp-4a',
        name: 'DUCTO ÁCIDO',
        entryX: 84,
        entryY: 242,
        entryRadius: 21,
        points: 8500,
        color: '#a3ff12',
        waypoints: [
          { x: 84, y: 238 },
          { x: 56, y: 155 },
          { x: 150, y: 74 },
          { x: 295, y: 74 },
          { x: 386, y: 175 },
          { x: 388, y: 450 },
          { x: 374, y: 545 },
        ],
      },
      {
        id: 'ramp-4b',
        name: 'DUCTO PLASMA',
        entryX: 358,
        entryY: 242,
        entryRadius: 21,
        points: 8500,
        color: '#ff2a85',
        waypoints: [
          { x: 358, y: 238 },
          { x: 388, y: 155 },
          { x: 295, y: 74 },
          { x: 145, y: 76 },
          { x: 56, y: 175 },
          { x: 56, y: 450 },
          { x: 70, y: 545 },
        ],
      },
    ],
    movingObstacles: [
      {
        id: 'mov4-1',
        baseX: 224,
        baseY: 488,
        width: 72,
        height: 15,
        ampX: 86,
        ampY: 0,
        speed: 2.5,
        phase: 0.7,
        points: 3500,
        color: '#ff2a85',
        label: 'COMPUERTA',
      },
    ],
    spinners: [{ id: 'sp4', x: 224, y: 218, width: 32, points: 800, color: '#a3ff12' }],
    saucers: [
      { id: 'sau4', x: 224, y: 162, radius: 17, points: 7500, color: '#00f5ff', label: 'EJECTOR' },
    ],
    extraWalls: [],
  },

  // NIVEL 5: OMEGA SUPERNOVA (Final Boss Core + Upper Flipper + Turbine + Dual Ramps + Sweeps)
  {
    level: 5,
    name: 'OMEGA SUPERNOVA',
    subtitle: 'Núcleo Final · Máxima Potencia',
    targetScore: LEVEL_SCORE_GOALS[4],
    startingBalls: 7,
    gravity: 940,
    palette: {
      bgTop: '#1c061d',
      bgBottom: '#310a2e',
      gridColor: '#6b1457',
      primaryNeon: '#ffd700',
      secondaryNeon: '#00f7ff',
      accentGold: '#ff007f',
      flipperTop: '#00f7ff',
      flipperGlow: '#ffd700',
      railChrome: '#f8fafc',
      dangerGlow: '#ff007f',
    },
    hasUpperFlipper: true,
    hasOutlaneKickbacks: true,
    bossCore: {
      x: 228,
      y: 235,
      radius: 34,
      maxShield: 5,
      pointsPerHit: 4000,
      jackpotPoints: 10000,
      color: '#ffd700',
    },
    bumpers: [
      { id: 'b5-1', x: 146, y: 184, radius: 20, points: 1500, color: '#ff007f', accent: '#ffd700', kind: 'star' },
      { id: 'b5-2', x: 310, y: 184, radius: 20, points: 1500, color: '#00f7ff', accent: '#ffd700', kind: 'star' },
      { id: 'b5-3', x: 140, y: 318, radius: 21, points: 1800, color: '#ffd700', accent: '#ff007f', kind: 'reactor' },
      { id: 'b5-4', x: 316, y: 318, radius: 21, points: 1800, color: '#ffd700', accent: '#00f7ff', kind: 'reactor' },
    ],
    orbitingTurbine: {
      centerX: 228,
      centerY: 368,
      orbitRadius: 40,
      vaneCount: 3,
      vaneRadius: 13,
      angularSpeed: -2.8,
      color: '#ff007f',
      points: 3000,
    },
    slingshots: DEFAULT_SLINGSHOTS('#ffd700'),
    dropTargets: [
      { id: 'dt5-1', bankId: 'omega', a: { x: 344, y: 355 }, b: { x: 360, y: 386 }, points: 2000, color: '#ffd700', label: 'O' },
      { id: 'dt5-2', bankId: 'omega', a: { x: 362, y: 392 }, b: { x: 376, y: 424 }, points: 2000, color: '#ff007f', label: 'M' },
      { id: 'dt5-3', bankId: 'omega', a: { x: 378, y: 430 }, b: { x: 388, y: 464 }, points: 2000, color: '#00f7ff', label: 'E' },
      { id: 'dt5-4', bankId: 'omega', a: { x: 58, y: 425 }, b: { x: 70, y: 462 }, points: 2000, color: '#00f7ff', label: 'G' },
      { id: 'dt5-5', bankId: 'omega', a: { x: 72, y: 468 }, b: { x: 86, y: 504 }, points: 2000, color: '#ffd700', label: 'A' },
    ],
    rollovers: [
      { id: 'ro5-a', x: 154, y: 112, radius: 13, label: '★', color: '#ffd700' },
      { id: 'ro5-b', x: 214, y: 106, radius: 13, label: 'Ω', color: '#ff007f' },
      { id: 'ro5-c', x: 274, y: 106, radius: 13, label: '★', color: '#00f7ff' },
    ],
    ramps: [
      {
        id: 'ramp-5a',
        name: 'SUPERNOVA IZQ',
        entryX: 84,
        entryY: 236,
        entryRadius: 21,
        points: 9500,
        color: '#ffd700',
        waypoints: [
          { x: 84, y: 232 },
          { x: 54, y: 148 },
          { x: 165, y: 66 },
          { x: 315, y: 72 },
          { x: 390, y: 185 },
          { x: 386, y: 465 },
          { x: 374, y: 545 },
        ],
      },
      {
        id: 'ramp-5b',
        name: 'SUPERNOVA DER',
        entryX: 358,
        entryY: 236,
        entryRadius: 21,
        points: 9500,
        color: '#00f7ff',
        waypoints: [
          { x: 358, y: 232 },
          { x: 390, y: 148 },
          { x: 280, y: 66 },
          { x: 130, y: 74 },
          { x: 54, y: 190 },
          { x: 56, y: 465 },
          { x: 70, y: 545 },
        ],
      },
    ],
    movingObstacles: [
      {
        id: 'mov5-1',
        baseX: 224,
        baseY: 492,
        width: 76,
        height: 16,
        ampX: 68,
        ampY: 0,
        speed: 2.9,
        phase: 0,
        points: 4500,
        color: '#ffd700',
        label: 'HIPER-BAR',
      },
    ],
    spinners: [{ id: 'sp5', x: 228, y: 165, width: 34, points: 1000, color: '#ffd700' }],
    saucers: [
      { id: 'sau5', x: 228, y: 438, radius: 16, points: 9000, color: '#00f7ff', label: 'JACKPOT' },
    ],
    extraWalls: [{ a: { x: 22, y: 312 }, b: { x: 78, y: 356 }, restitution: 0.45 }],
  },
];

// Render, sensores y colisiones comparten el mismo plano de la referencia.
export const LEVELS: LevelConfig[] = ORIGINAL_LEVELS.slice(0, LEVEL_SCORE_GOALS.length).map(alignReferenceLevel);
