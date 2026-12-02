import type { BumperDef, LevelConfig, RampDef, Vec2, WallSegment } from './PinballExternalLevels';
import { levelMechanisms } from './PinballMechanisms';
import { PINBALL_POINTS } from '../../shared/gameScoreRules.js';

/** Muestreo compartido por los tubos visibles y la bola que los recorre. */
export function smoothRoute(points: Vec2[], steps = 10): Vec2[] {
  const result: Vec2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[i];
    const c = points[i + 1];
    const d = points[Math.min(points.length - 1, i + 2)];
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const axis = (key: 'x' | 'y') => 0.5 * ((2 * b[key]) + (-a[key] + c[key]) * t
        + (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t * t
        + (-a[key] + 3 * b[key] - 3 * c[key] + d[key]) * t * t * t);
      result.push({ x: axis('x'), y: axis('y') });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

export const RETURN_RAILS = {
  left: smoothRoute([{ x: 171, y: 82 }, { x: 105, y: 166 }, { x: 75, y: 288 },
    { x: 58, y: 355 }, { x: 118, y: 400 }, { x: 130, y: 459 }, { x: 128, y: 526 }]),
  right: smoothRoute([{ x: 344, y: 86 }, { x: 374, y: 189 }, { x: 383, y: 232 },
    { x: 303, y: 292 }, { x: 288, y: 337 }, { x: 344, y: 410 }, { x: 359, y: 467 }, { x: 359, y: 526 }]),
};

export const LAUNCH_ROUTE = smoothRoute([{ x: 506, y: 98 }, { x: 499, y: 64 },
  { x: 465, y: 45 }, { x: 411, y: 48 }, { x: 365, y: 80 }, { x: 346, y: 111 }]);

const GLASS_ROUTES = {
  left: smoothRoute([{ x: 171, y: 252 }, { x: 143, y: 224 }, { x: 105, y: 184 },
    { x: 106, y: 166 }, { x: 169, y: 119 }, { x: 188, y: 90 }, { x: 171, y: 82 }]),
  right: smoothRoute([{ x: 337, y: 292 }, { x: 380, y: 260 }, { x: 404, y: 215 },
    { x: 378, y: 166 }, { x: 328, y: 134 }, { x: 310, y: 102 }, { x: 344, y: 86 }]),
};

export function referenceWalls(): WallSegment[] {
  // Borde interior de la carcasa, medido en la imagen de 480×820.
  const outline = [{ x: 77, y: 98 }, { x: 103, y: 76 }, { x: 150, y: 64 },
    { x: 240, y: 57 }, { x: 328, y: 66 }, { x: 378, y: 86 }, { x: 404, y: 115 },
    { x: 420, y: 210 }, { x: 436, y: 338 }, { x: 452, y: 490 }, { x: 467, y: 654 },
    { x: 440, y: 677 }, { x: 354, y: 726 }, { x: 280, y: 735 }];
  const left = [{ x: 77, y: 98 }, { x: 58, y: 210 }, { x: 40, y: 338 },
    { x: 24, y: 490 }, { x: 13, y: 654 }, { x: 42, y: 678 }, { x: 126, y: 726 }, { x: 200, y: 735 }];
  const segments = (pts: Vec2[]): WallSegment[] => pts.slice(1).map((p, i) => ({ a: pts[i], b: p, restitution: 0.6 }));
  return [...segments(outline), ...segments(left),
    // Canal exterior real del lanzador, separado de la carcasa de 480 px.
    { a: { x: 488, y: 78 }, b: { x: 488, y: 791 }, restitution: 0.5 },
    { a: { x: 524, y: 78 }, b: { x: 524, y: 791 }, restitution: 0.5 },
    { a: { x: 488, y: 791 }, b: { x: 524, y: 791 }, restitution: 0.25 },
    // Guías inferiores que conectan con las paletas, siempre dentro del paño.
    ...segments(smoothRoute([{ x: 54, y: 551 }, { x: 59, y: 594 }, { x: 96, y: 625 }, { x: 132, y: 650 }], 6)),
    ...segments(smoothRoute([{ x: 426, y: 551 }, { x: 421, y: 594 }, { x: 384, y: 625 }, { x: 348, y: 650 }], 6)),
  ];
}

export function alignReferenceLevel(source: LevelConfig): LevelConfig {
  const n = source.level;
  const bumpers: BumperDef[] = [
    { id: 'ref-crown', x: 245, y: 143, radius: 28, collisionY: 0.76, points: PINBALL_POINTS.bumper, color: '#f400e7', accent: '#ffffff', kind: 'pop' },
    { id: 'ref-left', x: 183, y: 185, radius: 26, collisionY: 0.76, points: PINBALL_POINTS.bumper, color: '#00e5ff', accent: '#ffffff', kind: 'pop' },
    { id: 'ref-right', x: 309, y: 185, radius: 26, collisionY: 0.76, points: PINBALL_POINTS.bumper, color: '#00e5ff', accent: '#ffffff', kind: 'pop' },
    // Reactor compacto: conserva el centro de la mesa, pero ocupa la mitad
    // del espacio de la referencia para dejar más recorrido a la bola.
    { id: 'ref-reactor', x: 240, y: 389, radius: 38, collisionY: 0.78, points: PINBALL_POINTS.reactor, color: '#009dff', accent: '#00edff', kind: 'reactor' },
    { id: 'ref-orange', x: 116, y: 365, radius: 17, collisionY: 0.68, points: PINBALL_POINTS.orange,
      color: '#ff9800', accent: '#ffedb0', kind: 'pop', art: 'orange' },
  ];
  const ramps: RampDef[] = (['left', 'right'] as const).map((side, i) => ({
    id: `ref-ramp-${side}`, name: i ? 'ÓRBITA SOLAR' : 'ÓRBITA CIAN',
    entryX: GLASS_ROUTES[side][0].x, entryY: GLASS_ROUTES[side][0].y,
    entryRadius: 19, points: i ? PINBALL_POINTS.rightRamp : PINBALL_POINTS.leftRamp, color: i ? '#ff9900' : '#00eaff',
    waypoints: [...GLASS_ROUTES[side], ...RETURN_RAILS[side].slice(1)],
    returnPoints: RETURN_RAILS[side], artSide: side,
  }));
  ramps.push({
    id: 'ref-side-lane', name: 'CARRIL ESTELAR', entryX: 398, entryY: 424,
    entryRadius: 11, points: PINBALL_POINTS.sideLane, color: '#ffb000',
    waypoints: smoothRoute([{ x: 398, y: 424 }, { x: 387, y: 369 },
      { x: 398, y: 334 }, { x: 420, y: 307 }, { x: 415, y: 282 }]),
  });
  const targets = [0, 1, 2].flatMap((i) => [
    { id: `ref-target-l${i}`, bankId: 'ref-left', a: { x: 148 + i * 24, y: 298 - i * 8 },
      b: { x: 148 + i * 24, y: 318 - i * 8 }, points: PINBALL_POINTS.target, color: ['#00edff', '#f400e7', '#ffb000'][i], label: String(i + 1) },
    { id: `ref-target-r${i}`, bankId: 'ref-right', a: { x: 338 + i * 24, y: 310 + i * 8 },
      b: { x: 338 + i * 24, y: 330 + i * 8 }, points: PINBALL_POINTS.target, color: ['#ffb000', '#f400e7', '#00edff'][i], label: String(i + 4) },
  ]);
  return {
    ...source, bumpers, ramps, dropTargets: targets,
    mechanisms: levelMechanisms(n),
    subtitle: ['Mesa espacial clásica', 'Barrera cinética y cristal móvil', 'Turbina giratoria y cristal veloz',
      'Portales gemelos · Núcleo de tres impactos · Compuerta temporizada'][n - 1],
    rollovers: [{ id: 'ref-topgate', x: 241, y: 106, radius: 10, label: 'PUERTA', color: '#00eaff' },
      { id: 'ref-star-a', x: 244, y: 219, radius: 13, label: '★', color: '#ffd000' },
      { id: 'ref-star-b', x: 215, y: 242, radius: 13, label: '★', color: '#ffd000' },
      { id: 'ref-star-c', x: 273, y: 242, radius: 13, label: '★', color: '#ffd000' }],
    slingshots: [
      { id: 'sling-left', p1: { x: 54, y: 441 }, p2: { x: 42, y: 504 }, p3: { x: 108, y: 513 }, color: '#ed05df' },
      { id: 'sling-right', p1: { x: 426, y: 441 }, p2: { x: 438, y: 504 }, p3: { x: 372, y: 513 }, color: '#ed05df' },
    ],
    // La dificultad añade obstáculos en los claros, sin invadir el reactor.
    movingObstacles: [], spinners: [], saucers: [],
    orbitingTurbine: undefined, bossCore: undefined, hasUpperFlipper: false,
    extraWalls: [
      { id: 'ref-shield', a: { x: 81, y: 265 }, b: { x: 111, y: 259 }, restitution: 0.7 },
      { id: 'ref-shield', a: { x: 111, y: 259 }, b: { x: 129, y: 334 }, restitution: 0.7 },
      { id: 'ref-shield', a: { x: 129, y: 334 }, b: { x: 80, y: 349 }, restitution: 0.7 },
      { id: 'ref-shield', a: { x: 80, y: 349 }, b: { x: 72, y: 286 }, restitution: 0.7 },
      { id: 'ref-shield', a: { x: 72, y: 286 }, b: { x: 81, y: 265 }, restitution: 0.7 },
    ],
  };
}
