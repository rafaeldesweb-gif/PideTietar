// Reglas públicas compartidas por el motor, el guardado y la validación de API.
export const PINBALL_LEVEL_GOALS = Object.freeze([500_000, 1_500_000, 2_500_000, 5_000_000]);
export const PINBALL_MIN_AWARD = 1_000;
export const PINBALL_MAX_AWARD = 10_000;
export const PINBALL_REPEAT_BONUS = 50_000;
export const PINBALL_SURVIVAL_BONUS = 10_000;
export const PINBALL_POINTS = Object.freeze({
  slingshot: 1_000, shield: 1_250, reactor: 1_500, bumper: 2_000, orange: 2_250,
  star: 2_500, target: 3_000, gate: 3_500, capacitor: 4_500, comet: 5_000,
  rotor: 6_000, pulseGate: 7_000, sideLane: 7_500, leftRamp: 8_000,
  rightRamp: 8_500, portal: 9_000, starsBonus: 9_500, bankBonus: 10_000,
});

const DEFAULT_GAME_RULES = Object.freeze({ maxScore: 100_000, maxLevel: 5, title: 'Juego' });
const GAME_SCORE_RULES = Object.freeze({
  'reparto-express': Object.freeze({ ...DEFAULT_GAME_RULES, title: 'Reparto Express' }),
  pinball: Object.freeze({
    // La meta de 5 millones termina la campaña, pero la puntuación guardada
    // no tiene un tope artificial si el último impacto la supera.
    maxScore: Number.POSITIVE_INFINITY,
    maxLevel: PINBALL_LEVEL_GOALS.length,
    title: 'Pinball',
  }),
});

export const getGameScoreRules = (game) => Object.hasOwn(GAME_SCORE_RULES, game)
  ? GAME_SCORE_RULES[game] : DEFAULT_GAME_RULES;
