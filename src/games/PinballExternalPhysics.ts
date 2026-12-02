import { synthEngine } from './PinballExternalSynth';
import { drawReferenceBumpers, drawReferenceRamp, drawReferenceSlings, drawReferenceTargets,
  drawReferenceShield, drawReferenceFlipper, drawReferenceGuides, drawReferenceSideLanes,
  drawReferenceInserts, drawLevelMechanisms, drawWireRail, type PinballArtwork } from './PinballReferenceArtwork';
import { LAUNCH_ROUTE } from './PinballReferenceLayout';
import { PinballMechanisms, type MechanismBall } from './PinballMechanisms';
import {
  PINBALL_MAX_AWARD,
  PINBALL_MIN_AWARD,
  PINBALL_POINTS,
  PINBALL_REPEAT_BONUS,
  PINBALL_SURVIVAL_BONUS,
} from '../../shared/gameScoreRules.js';
import {
  BALL_RADIUS,
  buildBaseWalls,
  LEVEL_SCORE_GOAL,
  LEVELS,
  MAIN_FLIPPERS,
  PLUNGER_X,
  PLUNGER_BALL_REST_Y,
  PLUNGER_HEAD_REST_Y,
  PLUNGER_SPRING_BASE_Y,
  PLUNGER_TRAVEL,
  TABLE_HEIGHT,
  TABLE_WIDTH,
  VIEW_WIDTH,
  UPPER_LEFT_FLIPPER,
  type BumperDef,
  type LevelConfig,
  type LevelPalette,
  type RampDef,
  type SlingshotDef,
  type Vec2,
  type WallSegment,
} from './PinballExternalLevels';

export type LightShowMode = 'idle' | 'hit' | 'repeat' | 'ramp' | 'levelUp' | 'ballLost' | 'victory';

export interface HudSnapshot {
  level: number;
  levelName: string;
  levelSubtitle: string;
  levelStartScore: number;
  levelScore: number;
  levelGoal: number;
  totalScore: number;
  balls: number;
  bonusBallsEarned: number;
  multiplier: number;
  combo: number;
  comboTimer: number;
  elapsedMs: number;
  ballSavedActive: boolean;
  tiltWarning: number;
  plungerTension: number;
  ballInPlunger: boolean;
  objectives: {
    rampsHit: number;
    targetsCleared: number;
    rolloversLit: number;
    totalRollovers: number;
  };
}

export interface GameCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLevelCleared: (completedLevel: number, nextLevel: number, bonusBallAwarded: boolean) => void;
  onAllLevelsCompleted: (finalScore: number, elapsedMs: number, levelScores: number[]) => void;
  onGameOver: (finalScore: number, highestLevel: number, elapsedMs: number) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface FlipperState {
  x: number;
  y: number;
  length: number;
  baseRadius: number;
  tipRadius: number;
  restAngle: number;
  activeAngle: number;
  angle: number;
  prevAngle: number;
  angularVel: number;
  pressed: boolean;
}

interface TrapGateState {
  id: string;
  kind: 'left' | 'right' | 'center';
  a: Vec2;
  b: Vec2;
  cycleDuration: number;
  closedDuration: number;
  phaseOffset: number;
  hitFlash: number;
  hitCooldown: number;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

const BALL_VISUAL_SCALE = 1.1;
const PLUNGER_INTERIOR_ALPHA = 0.4; // 60% de transparencia.
const BALL_TRAIL_OPACITY = 0.7; // 30% de transparencia.

function distSq(ax: number, ay: number, bx: number, by: number) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function closestPointOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): { x: number; y: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return { x: ax, y: ay, t: 0 };
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return { x: ax + abx * t, y: ay + aby * t, t };
}

export class PinballSimulation {
  private levelIndex = 0;
  private levelConfig: LevelConfig = LEVELS[0];
  private mechanisms = new PinballMechanisms(BALL_RADIUS);
  private baseWalls: WallSegment[] = buildBaseWalls();

  // Ball state
  private ballX = PLUNGER_X;
  private ballY = PLUNGER_BALL_REST_Y;
  private ballVx = 0;
  private ballVy = 0;
  private ballTrail: Vec2[] = [];
  private ballInPlunger = true;
  private ballSaveTimer = 0;

  // Ramp travel state
  private activeRamp: RampDef | null = null;
  private rampProgress = 0;
  private rampFlashTimer = 0;
  private launchProgress: number | null = null;

  // Saucer capture state
  private capturedSaucerId: string | null = null;
  private saucerTimer = 0;
  private saucerCooldowns: Record<string, number> = {};

  // Plunger
  private plungerHolding = false;
  private plungerTension = 0; // 0..1
  private launchSpeedCap = 1480;
  private plungerSpringBounce = 0;

  // Flippers
  private leftFlipper: FlipperState = { ...MAIN_FLIPPERS.left, angle: MAIN_FLIPPERS.left.restAngle, prevAngle: MAIN_FLIPPERS.left.restAngle, angularVel: 0, pressed: false };
  private rightFlipper: FlipperState = { ...MAIN_FLIPPERS.right, angle: MAIN_FLIPPERS.right.restAngle, prevAngle: MAIN_FLIPPERS.right.restAngle, angularVel: 0, pressed: false };
  private upperFlipper: FlipperState = { ...UPPER_LEFT_FLIPPER, angle: UPPER_LEFT_FLIPPER.restAngle, prevAngle: UPPER_LEFT_FLIPPER.restAngle, angularVel: 0, pressed: false };

  // Dynamic level state
  private bumperFlashes: Record<string, number> = {};
  private bumperCooldowns: Record<string, number> = {};
  private shieldFlash = 0;
  private slingFlashes: Record<string, number> = {};
  private dropTargetsDown: Record<string, boolean> = {};
  private rolloversLit: Record<string, boolean> = {};
  private rolloverCooldowns: Record<string, number> = {};
  private spinnerAngle = 0;
  private spinnerSpinVel = 0;
  private turbineAngle = 0;
  private bossShield = 5;
  private bossFlash = 0;
  private kickbackLeftReady = true;
  private kickbackRightReady = true;
  private trapGates: TrapGateState[] = [
    {
      id: 'gate-left',
      kind: 'left',
      a: { x: 21, y: 602 },
      b: { x: 59, y: 602 },
      cycleDuration: 7.4,
      closedDuration: 4.6,
      phaseOffset: 0,
      hitFlash: 0,
      hitCooldown: 0,
    },
    {
      id: 'gate-right',
      kind: 'right',
      a: { x: 421, y: 602 },
      b: { x: 459, y: 602 },
      cycleDuration: 7.4,
      closedDuration: 4.6,
      phaseOffset: 3.7,
      hitFlash: 0,
      hitCooldown: 0,
    },
    {
      id: 'gate-center',
      kind: 'center',
      a: { x: 160, y: 796 },
      b: { x: 284, y: 796 },
      cycleDuration: 7.5,
      closedDuration: 4.8,
      phaseOffset: 1.5,
      hitFlash: 0,
      hitCooldown: 0,
    },
  ];
  private simTime = 0;

  // Progression & Score
  private totalScore = 0;
  private levelScore = 0;
  private levelScores: number[] = Array(LEVELS.length).fill(0);
  private balls = 7;
  private bonusBallsEarned = 0;
  private multiplier = 1;
  private combo = 0;
  private comboTimer = 0;
  private objectHitHistory = new Map<string, number[]>();
  private ballPlayTime = 0;
  private survivalBonusAwarded = false;
  private elapsedMs = 0;
  private rampsHitCount = 0;
  private targetsClearedCount = 0;

  // Nudge / Tilt
  private nudgeCooldown = 0;
  private tiltMeter = 0;
  private tilted = false;

  // FX & Light Shows
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private shakeMag = 0;
  private hitstopTimer = 0;
  private lightShowMode: LightShowMode = 'idle';
  private lightShowTimer = 0;
  private wallHitSfxCooldown = 0;

  // Mode
  private attractMode = true;
  private paused = false;
  private ended = false;
  private levelTransitionPending = false;
  private hudEmitAccum = 0;
  private stuckTimer = 0;
  private stuckAnchorX = 0;
  private stuckAnchorY = 0;
  private callbacks: GameCallbacks;

  constructor(callbacks: GameCallbacks) {
    this.callbacks = callbacks;
    // Las compuertas laterales forman parte del canal real de pérdida y
    // comparten su ciclo, dibujo y colisión.
    this.loadLevel(1, true);
  }

  public setAttractMode(enabled: boolean) {
    this.attractMode = enabled;
    if (enabled) {
      this.loadLevel(1, true);
      this.ballX = 222;
      this.ballY = 175;
      this.ballVx = 185;
      this.ballVy = -110;
      this.ballInPlunger = false;
    }
  }

  public startNewCampaign() {
    this.attractMode = false;
    this.paused = false;
    this.ended = false;
    this.levelTransitionPending = false;
    this.totalScore = 0;
    this.levelScores = Array(LEVELS.length).fill(0);
    this.balls = 7;
    this.bonusBallsEarned = 0;
    this.elapsedMs = 0;
    this.loadLevel(1, true);
    synthEngine.setLevel(1);
    synthEngine.startMusic(1);
    this.emitHud();
  }

  public advanceToNextLevel(nextLevel: number) {
    this.levelTransitionPending = false;
    this.paused = false;
    this.loadLevel(nextLevel, false);
    synthEngine.setLevel(nextLevel);
    synthEngine.startMusic(nextLevel);
    this.triggerLightShow('levelUp', 2.2);
    this.emitHud();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.setLeftFlipper(false);
      this.setRightFlipper(false);
      this.setPlungerHeld(false);
    }
  }

  private loadLevel(levelNum: number, resetBallCount: boolean) {
    this.levelIndex = clamp(levelNum, 1, LEVELS.length) - 1;
    this.levelConfig = LEVELS[this.levelIndex];
    this.mechanisms.configure(this.levelConfig.mechanisms ?? []);
    this.levelScore = 0;
    if (resetBallCount) {
      this.balls = this.levelConfig.startingBalls;
    }
    this.multiplier = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.objectHitHistory.clear();
    this.rampsHitCount = 0;
    this.targetsClearedCount = 0;
    this.bumperFlashes = {};
    this.bumperCooldowns = {};
    this.shieldFlash = 0;
    this.slingFlashes = {};
    this.dropTargetsDown = {};
    this.rolloversLit = {};
    this.rolloverCooldowns = {};
    this.saucerCooldowns = {};
    this.capturedSaucerId = null;
    this.activeRamp = null;
    this.bossShield = this.levelConfig.bossCore?.maxShield ?? 5;
    this.bossFlash = 0;
    this.kickbackLeftReady = Boolean(this.levelConfig.hasOutlaneKickbacks);
    this.kickbackRightReady = Boolean(this.levelConfig.hasOutlaneKickbacks);
    for (const gate of this.trapGates) {
      gate.hitFlash = 0;
      gate.hitCooldown = 0;
    }
    this.spawnBallInPlunger();
  }

  private spawnBallInPlunger() {
    this.mechanisms.cancelTransport();
    this.ballX = PLUNGER_X;
    this.ballY = PLUNGER_BALL_REST_Y;
    this.ballVx = 0;
    this.ballVy = 0;
    this.ballTrail = [];
    this.ballInPlunger = true;
    this.activeRamp = null;
    this.launchProgress = null;
    this.capturedSaucerId = null;
    this.plungerHolding = false;
    this.plungerTension = 0;
    this.launchSpeedCap = 1480;
    this.plungerSpringBounce = 0;
    this.objectHitHistory.clear();
    this.ballPlayTime = 0;
    this.survivalBonusAwarded = false;
    this.ballSaveTimer = 0;
    this.tilted = false;
    this.tiltMeter = 0;
  }

  public setLeftFlipper(pressed: boolean) {
    if (this.attractMode || this.paused || this.tilted) return;
    if (pressed && !this.leftFlipper.pressed) {
      synthEngine.playFlipper(true);
    } else if (!pressed && this.leftFlipper.pressed) {
      synthEngine.playFlipper(false);
    }
    this.leftFlipper.pressed = pressed;
    this.upperFlipper.pressed = pressed;
  }

  public setRightFlipper(pressed: boolean) {
    if (this.attractMode || this.paused || this.tilted) return;
    if (pressed && !this.rightFlipper.pressed) {
      synthEngine.playFlipper(true);
    } else if (!pressed && this.rightFlipper.pressed) {
      synthEngine.playFlipper(false);
    }
    this.rightFlipper.pressed = pressed;
  }

  public setPlungerHeld(held: boolean) {
    if (this.attractMode || this.paused) return;
    if (held) {
      this.plungerHolding = true;
    } else if (this.plungerHolding) {
      this.plungerHolding = false;
      if (this.ballInPlunger && this.plungerTension > 0.05) {
        const power = clamp(this.plungerTension, 0, 1);
        this.ballVy = -(760 + power * 840);
        this.launchSpeedCap = 1480 + power * 160;
        this.ballVx = (Math.random() - 0.5) * 14;
        this.ballInPlunger = false;
        this.ballPlayTime = 0;
        this.survivalBonusAwarded = false;
        this.ballSaveTimer = 8.5;
        this.stuckTimer = 0;
        synthEngine.playPlungerLaunch(power);
        this.spawnParticles(this.ballX, this.ballY + 10, 14, this.levelConfig.palette.primaryNeon);
      }
      this.plungerTension = 0;
    }
  }

  public rescueBall(isAuto = false) {
    if (this.attractMode || this.paused || this.ended) return;
    if (this.ballInPlunger || this.activeRamp || this.capturedSaucerId || this.mechanisms.isTransporting) return;
    this.stuckTimer = 0;
    // If inside plunger lane, re-dock cleanly on the plunger
    if (this.ballX > 488) {
      this.ballX = PLUNGER_X;
      this.ballY = PLUNGER_BALL_REST_Y;
      this.ballVx = 0;
      this.ballVy = 0;
      this.ballInPlunger = true;
      this.addFloatingText(410, 680, '¡LISTA!', '#00f5ff', 1.0);
      return;
    }
    // Pop toward center playfield (downward if near top arch, upward otherwise)
    const dirToCenter = this.ballX < 224 ? 1 : -1;
    if (this.ballY < 185) {
      this.ballY = Math.min(200, this.ballY + 14);
      this.ballVx = dirToCenter * (220 + Math.random() * 80);
      this.ballVy = 220;
    } else {
      this.ballY = Math.max(120, this.ballY - 12);
      this.ballVx = dirToCenter * (240 + Math.random() * 80);
      this.ballVy = -540;
    }
    this.stuckAnchorX = this.ballX;
    this.stuckAnchorY = this.ballY;
    synthEngine.playSaucerEject();
    this.spawnParticles(this.ballX, this.ballY, 16, '#00f5ff');
    this.addFloatingText(
      this.ballX,
      this.ballY - 18,
      isAuto ? '¡EXPULSIÓN AUTO!' : '¡BOLA LIBERADA!',
      '#00f5ff',
      1.1
    );
  }

  public nudge(dirX: number, dirY: number) {
    if (this.attractMode || this.paused || this.tilted || this.ballInPlunger || this.nudgeCooldown > 0) return;
    this.nudgeCooldown = 0.28;
    this.tiltMeter += 1.0;
    this.shakeMag = Math.max(this.shakeMag, 3.6);
    if (this.tiltMeter >= 3.2) {
      this.tilted = true;
      this.leftFlipper.pressed = false;
      this.rightFlipper.pressed = false;
      this.upperFlipper.pressed = false;
      synthEngine.playTilt();
      this.triggerLightShow('ballLost', 1.2);
      this.addFloatingText(224, 420, '¡TILT!', '#ff0055', 1.45);
      return;
    }
    this.ballVx += dirX * 145;
    this.ballVy += dirY * 120;
    synthEngine.playWallHit(650);
    if (this.tiltMeter >= 2.0) {
      this.addFloatingText(224, 460, '¡CUIDADO TILT!', '#ffb700', 1.05);
    }
  }

  private triggerLightShow(mode: LightShowMode, duration: number) {
    this.lightShowMode = mode;
    this.lightShowTimer = duration;
  }

  private addScore(
    basePoints: number,
    x: number,
    y: number,
    label?: string,
    color?: string,
    isComboEligible = true,
    hitKey?: string,
  ) {
    if (this.attractMode || this.tilted || this.levelTransitionPending || this.ended) return;
    if (!Number.isFinite(basePoints)) return;
    const baseAward = clamp(Math.round(basePoints), PINBALL_MIN_AWARD, PINBALL_MAX_AWARD);
    let repeatMultiplier = 1;
    let repeatBonus = 0;

    if (hitKey) {
      const recentHits = (this.objectHitHistory.get(hitKey) ?? [])
        .filter((hitAt) => this.simTime - hitAt < 8);
      const lastHit = recentHits.at(-1);
      repeatMultiplier = lastHit !== undefined && this.simTime - lastHit < 5 ? 2 : 1;
      if (recentHits.length >= 2) repeatBonus = PINBALL_REPEAT_BONUS;

      if (repeatBonus) {
        // La tercera activación cierra la racha; la siguiente inicia otra.
        this.objectHitHistory.delete(hitKey);
      } else {
        recentHits.push(this.simTime);
        this.objectHitHistory.set(hitKey, recentHits.slice(-2));
      }
    }

    const pts = baseAward * repeatMultiplier + repeatBonus;

    if (isComboEligible) {
      if (this.comboTimer > 0) {
        this.combo += 1;
      } else {
        this.combo = 1;
      }
      this.comboTimer = 2.8;
    }

    this.levelScore += pts;
    this.totalScore += pts;
    this.levelScores[this.levelIndex] = this.levelScore;

    if (repeatMultiplier > 1 || repeatBonus > 0) {
      this.triggerLightShow('repeat', 1);
      this.shakeMag = Math.max(this.shakeMag, repeatBonus > 0 ? 6 : 4.5);
      synthEngine.playRepeatSiren(repeatBonus > 0);
      this.spawnParticles(x, y, repeatBonus > 0 ? 24 : 14, repeatBonus > 0 ? '#ffd700' : '#ff2ef5');
      if (repeatMultiplier > 1) {
        this.addFloatingText(x, y - 22, '¡DOBLE! ×2', '#ffd700', 1.15);
      }
      if (repeatBonus > 0) {
        this.addFloatingText(x, y - 44, '¡BONO RÁFAGA +50.000!', '#00f5ff', 1.12);
      }
    }

    const textColor = color ?? this.levelConfig.palette.accentGold;
    const displayText = label
      ? `${label} +${pts.toLocaleString('es-ES')}`
      : `+${pts.toLocaleString('es-ES')}`;
    this.addFloatingText(x, y, displayText, textColor, pts >= 9000 ? 1.2 : 0.92);

    if (this.combo >= 3 && isComboEligible) {
      this.addFloatingText(x, y - 22, `¡Racha de ${this.combo}!`, '#ff2ef5', 1.05);
    }

    // Metas acumuladas: 500.000, 1,5 M, 2,5 M y victoria a los 5 M.
    if (this.totalScore >= this.levelConfig.targetScore && !this.levelTransitionPending) {
      this.handleLevelGoalReached();
    }
  }

  private handleLevelGoalReached() {
    if (this.levelIndex >= LEVELS.length - 1) {
      // Campaña completada: se conserva toda la puntuación del último impacto.
      this.ended = true;
      this.paused = true;
      this.triggerLightShow('victory', 8);
      synthEngine.stopMusic();
      synthEngine.playVictoryCelebration();
      this.emitHud();
      this.callbacks.onAllLevelsCompleted(this.totalScore, this.elapsedMs, [...this.levelScores]);
      return;
    }

    const completedLevel = this.levelConfig.level;
    const nextLevel = completedLevel + 1;

    // Seamless non-stop transition: award +1 ball, swap table immediately, keep playing!
    this.balls += 1;
    this.bonusBallsEarned += 1;
    this.levelIndex = nextLevel - 1;
    this.levelConfig = LEVELS[this.levelIndex];
    this.mechanisms.configure(this.levelConfig.mechanisms ?? []);
    this.levelScore = 0;
    this.rampsHitCount = 0;
    this.targetsClearedCount = 0;
    this.bumperFlashes = {};
    this.bumperCooldowns = {};
    this.slingFlashes = {};
    this.dropTargetsDown = {};
    this.rolloversLit = {};
    this.saucerCooldowns = {};
    this.capturedSaucerId = null;
    this.bossShield = this.levelConfig.bossCore?.maxShield ?? 5;
    this.bossFlash = 0;
    this.multiplier = 1;

    // If new level has a central boss core and ball overlaps it, push ball cleanly outside
    if (this.levelConfig.bossCore && !this.ballInPlunger && !this.activeRamp) {
      const boss = this.levelConfig.bossCore;
      const dx = this.ballX - boss.x;
      const dy = this.ballY - boss.y;
      const minD = boss.radius + BALL_RADIUS + 6;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : 0;
        const ny = d > 1e-4 ? dy / d : 1;
        this.ballX = boss.x + nx * minD;
        this.ballY = boss.y + ny * minD;
      }
    }

    this.triggerLightShow('levelUp', 2.4);
    this.shakeMag = Math.max(this.shakeMag, 5);
    synthEngine.playLevelUp();
    synthEngine.setLevel(nextLevel);
    synthEngine.startMusic(nextLevel);
    this.addFloatingText(224, 240, `¡NIVEL ${nextLevel}! +1 BOLA`, '#ffd700', 1.35);
    this.emitHud();
    this.callbacks.onLevelCleared(completedLevel, nextLevel, true);
  }

  private addFloatingText(x: number, y: number, text: string, color: string, scale = 1) {
    if (this.floatingTexts.length > 20) this.floatingTexts.shift();
    this.floatingTexts.push({
      x: clamp(x, 65, 385),
      y: clamp(y, 65, 740),
      vy: -42,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
      scale,
    });
  }

  private spawnParticles(x: number, y: number, count: number, color: string) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 160) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 1.8 + Math.random() * 2.6,
        color,
      });
    }
  }

  public step(rawDt: number) {
    const dt = Math.min(rawDt, 0.05);
    this.simTime += dt;

    if (this.paused || this.ended) {
      this.updateVisualFX(dt);
      return;
    }

    if (!this.attractMode && !this.ballInPlunger) {
      this.elapsedMs += dt * 1000;
      this.ballPlayTime += dt;
      if (!this.survivalBonusAwarded && this.ballPlayTime >= 30) {
        this.survivalBonusAwarded = true;
        this.addScore(
          PINBALL_SURVIVAL_BONUS,
          this.ballX,
          this.ballY - 18,
          '¡BONO 30 S!',
          '#ffd700',
          false,
        );
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateVisualFX(dt * 0.2);
      return;
    }

    // Cooldowns & timers
    this.mechanisms.tick(dt);
    if (this.ballSaveTimer > 0 && !this.ballInPlunger) {
      this.ballSaveTimer = Math.max(0, this.ballSaveTimer - dt);
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 0;
    }
    if (this.nudgeCooldown > 0) this.nudgeCooldown = Math.max(0, this.nudgeCooldown - dt);
    if (this.tiltMeter > 0) this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.45);
    if (this.wallHitSfxCooldown > 0) this.wallHitSfxCooldown = Math.max(0, this.wallHitSfxCooldown - dt);

    for (const k of Object.keys(this.saucerCooldowns)) {
      if (this.saucerCooldowns[k] > 0) this.saucerCooldowns[k] = Math.max(0, this.saucerCooldowns[k] - dt);
    }
    for (const k of Object.keys(this.rolloverCooldowns)) {
      if (this.rolloverCooldowns[k] > 0) this.rolloverCooldowns[k] = Math.max(0, this.rolloverCooldowns[k] - dt);
    }

    // Dynamic synth intensity boost
    const levelStartScore =
      this.levelIndex === 0 ? 0 : LEVELS[this.levelIndex - 1].targetScore;
    const levelSpan = Math.max(1, this.levelConfig.targetScore - levelStartScore);
    const progressRatio = clamp((this.totalScore - levelStartScore) / levelSpan, 0, 1);
    const comboBoost = clamp(this.combo / 6, 0, 1);
    synthEngine.setEnergyBoost(Math.max(progressRatio * 0.75, comboBoost));

    // Plunger charge
    if (this.plungerHolding && this.ballInPlunger) {
      this.plungerTension = clamp(this.plungerTension + dt * 1.35, 0, 1);
      this.ballY = PLUNGER_BALL_REST_Y + this.plungerTension * PLUNGER_TRAVEL;
    } else if (this.ballInPlunger) {
      this.ballY = PLUNGER_BALL_REST_Y;
    }

    // Attract mode AI flippers
    if (this.attractMode) {
      this.leftFlipper.pressed = this.ballY > 580 && this.ballX < 224 && this.ballVy > 0;
      this.rightFlipper.pressed = this.ballY > 580 && this.ballX >= 224 && this.ballVy > 0;
    }

    // Rotating turbine & spinner kinematics
    if (this.levelConfig.orbitingTurbine) {
      this.turbineAngle += this.levelConfig.orbitingTurbine.angularSpeed * dt;
    }
    if (this.spinnerSpinVel > 0) {
      this.spinnerAngle += this.spinnerSpinVel * dt;
      this.spinnerSpinVel = Math.max(0, this.spinnerSpinVel - dt * 18);
    }

    // La bola atraviesa también el codo superior del lanzador por una ruta
    // continua: no salta desde el canal exterior hasta el tablero.
    if (this.launchProgress !== null) {
      this.launchProgress = Math.min(1, this.launchProgress + dt * 2.2);
      const position = this.launchProgress * (LAUNCH_ROUTE.length - 1);
      const index = Math.min(LAUNCH_ROUTE.length - 2, Math.floor(position));
      const amount = position - index;
      const a = LAUNCH_ROUTE[index];
      const b = LAUNCH_ROUTE[index + 1];
      this.ballX = a.x + (b.x - a.x) * amount;
      this.ballY = a.y + (b.y - a.y) * amount;
      if (this.launchProgress >= 1) {
        this.launchProgress = null;
        // La salida conserva la tangente del último tramo del conducto: la
        // bola cruza la unión sin frenarse ni quedarse apoyada en el codo.
        const last = LAUNCH_ROUTE[LAUNCH_ROUTE.length - 1];
        const previous = LAUNCH_ROUTE[LAUNCH_ROUTE.length - 2];
        const dx = last.x - previous.x;
        const dy = last.y - previous.y;
        const length = Math.max(1, Math.hypot(dx, dy));
        const exitSpeed = 620;
        this.ballX = last.x + (dx / length) * 2;
        this.ballY = last.y + (dy / length) * 2;
        this.ballVx = (dx / length) * exitSpeed;
        this.ballVy = (dy / length) * exitSpeed;
        this.stuckTimer = 0;
        this.stuckAnchorX = this.ballX;
        this.stuckAnchorY = this.ballY;
      }
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    // Si la bola rebota en el muelle, permanece en el tubo y vuelve a quedar
    // disponible para cargar otro disparo; nunca consume una bola por fallar
    // la salida del canal exterior.
    if (this.plungerSpringBounce > 0) {
      const duration = 0.22;
      this.plungerSpringBounce = Math.max(0, this.plungerSpringBounce - dt);
      const progress = clamp(1 - this.plungerSpringBounce / duration, 0, 1);
      this.ballX = PLUNGER_X;
      this.ballY = PLUNGER_SPRING_BASE_Y - BALL_RADIUS - 1 - Math.sin(progress * Math.PI) * 24;
      this.ballVx = 0;
      this.ballVy = 0;
      if (this.plungerSpringBounce === 0) {
        this.ballInPlunger = true;
        this.ballY = PLUNGER_BALL_REST_Y;
        this.plungerTension = 0;
        this.ballTrail = [];
        this.ballPlayTime = 0;
        this.survivalBonusAwarded = false;
      }
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    const transportedBall = this.mechanismBall();
    if (this.mechanisms.advanceTransport(transportedBall)) {
      this.applyMechanismBall(transportedBall);
      this.ballTrail = [];
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    // Ramp ride state
    if (this.activeRamp) {
      this.stepRampRide(dt);
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    // Saucer capture state
    if (this.capturedSaucerId) {
      this.saucerTimer -= dt;
      const saucer = this.levelConfig.saucers.find((s) => s.id === this.capturedSaucerId);
      if (saucer) {
        this.ballX = saucer.x;
        this.ballY = saucer.y;
        this.ballVx = 0;
        this.ballVy = 0;
      }
      if (this.saucerTimer <= 0 && saucer) {
        this.capturedSaucerId = null;
        this.saucerCooldowns[saucer.id] = 1.4;
        const angle = Math.PI * 0.5 + (Math.random() - 0.5) * 0.65;
        this.ballVx = Math.cos(angle) * 580;
        this.ballVy = Math.sin(angle) * 580;
        synthEngine.playSaucerEject();
        this.spawnParticles(saucer.x, saucer.y, 20, saucer.color);
        this.shakeMag = Math.max(this.shakeMag, 4.5);
      }
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    // Sub-stepped rigid physics (8 substeps prevents any tunneling)
    const substeps = 8;
    const subDt = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      this.stepPhysicsSubstep(subDt);
      if (this.activeRamp || this.capturedSaucerId || this.launchProgress !== null || this.mechanisms.isTransporting) break;
    }

    // Re-dock cleanly if a weak launch falls back onto the plunger
    if (!this.ballInPlunger && this.ballX > 488 && this.ballY > 712 && Math.abs(this.ballVy) < 90) {
      this.ballX = PLUNGER_X;
      this.ballY = PLUNGER_BALL_REST_Y;
      this.ballVx = 0;
      this.ballVy = 0;
      this.ballInPlunger = true;
      this.stuckTimer = 0;
    }

    // Automatic displacement-based anti-trap rescue (catches both stationary and jittering trapped balls)
    if (!this.ballInPlunger && !this.activeRamp && !this.capturedSaucerId && !this.mechanisms.isTransporting) {
      const restingOnHeldFlipper =
        (this.leftFlipper.pressed || this.rightFlipper.pressed) && this.ballY > 610;
      const movedDist = Math.hypot(this.ballX - this.stuckAnchorX, this.ballY - this.stuckAnchorY);
      if (movedDist < 24 && !restingOnHeldFlipper) {
        this.stuckTimer += dt;
        if (this.stuckTimer >= 1.25) {
          if (this.attractMode) {
            this.ballX = 222;
            this.ballY = 175;
            this.ballVx = (Math.random() - 0.5) * 320;
            this.ballVy = -140;
            this.stuckTimer = 0;
            this.stuckAnchorX = this.ballX;
            this.stuckAnchorY = this.ballY;
          } else {
            this.rescueBall(true);
          }
        }
      } else {
        this.stuckAnchorX = this.ballX;
        this.stuckAnchorY = this.ballY;
        this.stuckTimer = 0;
      }
    }

    // Check if ball fell into an open trap or drained at bottom
    if (!this.ballInPlunger && !this.activeRamp && !this.capturedSaucerId) {
      if (this.checkOpenTrapFall()) {
        this.updateVisualFX(dt);
        this.periodicHudEmit(dt);
        return;
      }
    }

    if ((this.ballX < 480 && this.ballY > 736) || this.ballY > TABLE_HEIGHT + 24) {
      this.handleBallDrain('¡BOLA PERDIDA!', this.ballX, TABLE_HEIGHT - 24);
      this.updateVisualFX(dt);
      this.periodicHudEmit(dt);
      return;
    }

    // Update trail
    if (!this.ballInPlunger) {
      this.ballTrail.unshift({ x: this.ballX, y: this.ballY });
      if (this.ballTrail.length > 18) this.ballTrail.pop();
    }

    this.updateVisualFX(dt);
    this.periodicHudEmit(dt);
  }

  private stepRampRide(dt: number) {
    const ramp = this.activeRamp;
    if (!ramp) return;
    this.rampProgress += dt * 1.15;
    const pts = ramp.waypoints;
    const totalSegs = pts.length - 1;
    const scaled = clamp(this.rampProgress, 0, 1) * totalSegs;
    const idx = Math.min(totalSegs - 1, Math.floor(scaled));
    const localT = scaled - idx;
    this.ballX = pts[idx].x + (pts[idx + 1].x - pts[idx].x) * localT;
    this.ballY = pts[idx].y + (pts[idx + 1].y - pts[idx].y) * localT;
    this.ballTrail.unshift({ x: this.ballX, y: this.ballY });
    if (this.ballTrail.length > 18) this.ballTrail.pop();

    if (this.rampProgress >= 1) {
      this.activeRamp = null;
      const last = pts[pts.length - 1];
      this.ballX = last.x;
      this.ballY = last.y;
      this.ballVx = last.x < 224 ? 30 : -30;
      this.ballVy = 260;
      this.spawnParticles(this.ballX, this.ballY, 12, ramp.color);
    }
  }

  private mechanismBall(): MechanismBall {
    return { x: this.ballX, y: this.ballY, vx: this.ballVx, vy: this.ballVy };
  }

  private applyMechanismBall(ball: MechanismBall) {
    this.ballX = ball.x; this.ballY = ball.y; this.ballVx = ball.vx; this.ballVy = ball.vy;
  }

  private stepPhysicsSubstep(dt: number) {
    if (this.ballInPlunger) return;

    // Gravity
    this.ballVy += this.levelConfig.gravity * dt;

    // Air drag + speed clamp
    this.ballVx *= 1 - 0.04 * dt;
    this.ballVy *= 1 - 0.04 * dt;
    const maxSpeed = this.launchSpeedCap;
    const spd = Math.hypot(this.ballVx, this.ballVy);
    if (spd > maxSpeed) {
      const k = maxSpeed / spd;
      this.ballVx *= k;
      this.ballVy *= k;
    }

    // Integrate ball
    this.ballX += this.ballVx * dt;
    this.ballY += this.ballVy * dt;

    // Tope elástico del túnel: una salida débil cae sobre el resorte, rebota
    // y vuelve a quedar lista para el siguiente lanzamiento.
    if (this.ballX > 488 && this.ballY >= PLUNGER_SPRING_BASE_Y - BALL_RADIUS - 1 && this.ballVy > 0) {
      this.ballY = PLUNGER_SPRING_BASE_Y - BALL_RADIUS - 1;
      this.ballVx *= 0.35;
      this.ballVy = -Math.max(220, Math.min(420, Math.abs(this.ballVy) * 0.72));
      this.plungerSpringBounce = 0.22;
      this.ballTrail = [];
      this.shakeMag = Math.max(this.shakeMag, 2.8);
      this.spawnParticles(PLUNGER_X, PLUNGER_SPRING_BASE_Y - 4, 8, this.levelConfig.palette.primaryNeon);
      return;
    }

    // Update flippers smoothly
    this.updateFlipper(this.leftFlipper, dt, false);
    this.updateFlipper(this.rightFlipper, dt, true);
    if (this.levelConfig.hasUpperFlipper) {
      this.updateFlipper(this.upperFlipper, dt, false);
    }

    // El canal exterior desemboca por arriba, siguiendo el conducto de entrada.
    if (this.ballX > 488 && this.ballY < 98) {
      this.launchProgress = 0;
      this.ballY = 98;
      this.ballTrail = [];
      return;
    }

    // Collide base walls + extra level walls
    for (const w of this.baseWalls) {
      this.collideWallSegment(w.a, w.b, w.restitution ?? 0.5);
    }
    for (const w of this.levelConfig.extraWalls) {
      const hit = this.collideWallSegment(w.a, w.b, w.restitution ?? 0.55);
      if (hit && w.id === 'ref-shield' && this.shieldFlash <= 0) {
        this.shieldFlash = 0.28;
        this.triggerLightShow('hit', 0.35);
        synthEngine.playTargetHit(false);
        this.addScore(PINBALL_POINTS.shield, this.ballX, this.ballY - 12, 'ESCUDO', '#00eaff', true, 'shield');
      }
    }

    // Collide slingshots
    for (const s of this.levelConfig.slingshots) {
      this.collideWallSegment(s.p1, s.p2, 0.5);
      this.collideWallSegment(s.p2, s.p3, 0.5);
      const hitKicker = this.collideWallSegment(s.p1, s.p3, 1.15);
      if (hitKicker) {
        const dx = s.p3.x - s.p1.x;
        const dy = s.p3.y - s.p1.y;
        const len = Math.hypot(dx, dy) || 1;
        // Normal pointing toward center playfield
        let nx = -dy / len;
        let ny = dx / len;
        if (s.id === 'sling-left' && nx < 0) {
          nx = -nx;
          ny = -ny;
        }
        if (s.id === 'sling-right' && nx > 0) {
          nx = -nx;
          ny = -ny;
        }
        this.ballVx = nx * 560 + (Math.random() - 0.5) * 40;
        this.ballVy = ny * 560 - 120;
        this.slingFlashes[s.id] = 0.25;
        this.shakeMag = Math.max(this.shakeMag, 3);
        synthEngine.playSlingshot();
        this.spawnParticles(this.ballX, this.ballY, 10, s.color);
        this.addScore(PINBALL_POINTS.slingshot, this.ballX, this.ballY - 12, 'SLING', s.color, true, s.id);
      }
    }

    // Collide Bumpers
    for (const b of this.levelConfig.bumpers) {
      const dx = this.ballX - b.x;
      const dy = this.ballY - b.y;
      const yScale = b.collisionY ?? 1;
      const minD = b.radius + BALL_RADIUS;
      const scaledDy = dy / yScale;
      const d2 = dx * dx + scaledDy * scaledDy;
      if (d2 < minD * minD && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const surfaceX = dx / d;
        const surfaceY = scaledDy / d;
        const normalLength = Math.hypot(surfaceX, surfaceY / yScale);
        const nx = surfaceX / normalLength;
        const ny = surfaceY / yScale / normalLength;
        // Deja un margen real fuera del volumen elíptico. Con solo medio píxel
        // de separación, el siguiente subpaso podía volver a meter la bola
        // entre dos bumpers consecutivos y dejarla rebotando en el mismo sitio.
        const separation = minD + 2.4;
        this.ballX = b.x + surfaceX * separation;
        this.ballY = b.y + surfaceY * separation * yScale;

        const incoming = this.ballVx * nx + this.ballVy * ny;
        const contactReady = (this.bumperCooldowns[b.id] ?? 0) <= 0;
        if (contactReady && incoming < 0) {
          const kickSpeed = 590 + this.levelIndex * 25;
          const tangentX = -ny;
          const tangentY = nx;
          const tangentVelocity = this.ballVx * tangentX + this.ballVy * tangentY;
          const tangentKick = clamp(tangentVelocity * 0.28, -135, 135)
            + (tangentVelocity >= 0 ? 42 : -42);
          this.ballVx = nx * kickSpeed + tangentX * tangentKick + (Math.random() - 0.5) * 24;
          this.ballVy = ny * kickSpeed + tangentY * tangentKick;
          this.bumperCooldowns[b.id] = 0.16;
          this.bumperFlashes[b.id] = 0.24;
          this.shakeMag = Math.max(this.shakeMag, 4.2);
          this.triggerLightShow('hit', 0.45);
          synthEngine.playBumper(this.combo + 1);
          this.spawnParticles(b.x + nx * b.radius, b.y + ny * b.radius, 12, b.color);
          this.addScore(b.points, b.x, b.y - b.radius, undefined, b.color, true, b.id);
        } else if (incoming < 0) {
          // Si otro obstáculo lo devuelve contra este bumper durante el
          // enfriamiento, refleja la componente entrante sin volver a puntuar.
          const rebound = -(1 + 0.78) * incoming;
          this.ballVx += rebound * nx;
          this.ballVy += rebound * ny;
        }
      }
    }

    const ball = this.mechanismBall();
    const mechanismHits = this.mechanisms.collide(ball);
    this.applyMechanismBall(ball);
    const previousLevel = this.levelIndex;
    for (const hit of mechanismHits) {
      this.triggerLightShow(hit.kind === 'portal' ? 'ramp' : 'hit', 0.6);
      if (hit.kind === 'rotor') synthEngine.playSpinner();
      else if (hit.kind === 'portal') synthEngine.playSaucerEject();
      else synthEngine.playTargetHit(hit.label === '¡NÚCLEO CARGADO!');
      this.spawnParticles(this.ballX, this.ballY, 8, hit.color);
      if (hit.kind === 'portal') this.ballTrail = [];
      this.addScore(hit.points, this.ballX, this.ballY - 18, hit.label, hit.color, true, hit.id);
      if (this.levelIndex !== previousLevel) return;
    }
    if (this.mechanisms.isTransporting) return;

    // Collide Boss Core (Level 5)
    if (this.levelConfig.bossCore) {
      const boss = this.levelConfig.bossCore;
      const dx = this.ballX - boss.x;
      const dy = this.ballY - boss.y;
      const minD = boss.radius + BALL_RADIUS;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        this.ballX = boss.x + nx * (minD + 0.5);
        this.ballY = boss.y + ny * (minD + 0.5);
        this.ballVx = nx * 640;
        this.ballVy = ny * 640;
        this.bossFlash = 0.35;
        this.bossShield -= 1;
        this.shakeMag = Math.max(this.shakeMag, 6.5);
        this.hitstopTimer = 0.035;
        if (this.bossShield <= 0) {
          this.bossShield = boss.maxShield;
          this.triggerLightShow('ramp', 1.4);
          synthEngine.playTargetHit(true);
          this.spawnParticles(boss.x, boss.y, 28, boss.color);
          this.addScore(boss.jackpotPoints, boss.x, boss.y - 36, '¡NÚCLEO ROTO!', boss.color, true, 'boss-core-jackpot');
        } else {
          this.triggerLightShow('hit', 0.55);
          synthEngine.playBumper(this.combo + 3);
          this.spawnParticles(boss.x + nx * boss.radius, boss.y + ny * boss.radius, 14, boss.color);
          this.addScore(boss.pointsPerHit, boss.x, boss.y - 34, `ESCUDO ${this.bossShield}`, boss.color, true, 'boss-core');
        }
      }
    }

    // Collide Orbiting Turbine Vanes (Level 4 & 5)
    if (this.levelConfig.orbitingTurbine) {
      const t = this.levelConfig.orbitingTurbine;
      for (let i = 0; i < t.vaneCount; i++) {
        const a = this.turbineAngle + (i * Math.PI * 2) / t.vaneCount;
        const vx = t.centerX + Math.cos(a) * t.orbitRadius;
        const vy = t.centerY + Math.sin(a) * t.orbitRadius;
        const dx = this.ballX - vx;
        const dy = this.ballY - vy;
        const minD = t.vaneRadius + BALL_RADIUS;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const ny = dy / d;
          this.ballX = vx + nx * (minD + 0.5);
          this.ballY = vy + ny * (minD + 0.5);
          this.ballVx = nx * 560;
          this.ballVy = ny * 560;
          this.shakeMag = Math.max(this.shakeMag, 3.5);
          synthEngine.playBumper(this.combo + 2);
          this.spawnParticles(vx, vy, 10, t.color);
          this.addScore(t.points, vx, vy - 15, 'TURBINA', t.color, true, `turbine-${i}`);
        }
      }
    }

    // Collide Moving Obstacles
    for (const m of this.levelConfig.movingObstacles) {
      const cx = m.baseX + Math.sin(this.simTime * m.speed + m.phase) * m.ampX;
      const cy = m.baseY + Math.cos(this.simTime * m.speed + m.phase) * m.ampY;
      const hw = m.width / 2;
      const hh = m.height / 2;
      const closestX = clamp(this.ballX, cx - hw, cx + hw);
      const closestY = clamp(this.ballY, cy - hh, cy + hh);
      const dx = this.ballX - closestX;
      const dy = this.ballY - closestY;
      const d2 = dx * dx + dy * dy;
      if (d2 < BALL_RADIUS * BALL_RADIUS) {
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        this.ballX = closestX + nx * (BALL_RADIUS + 0.5);
        this.ballY = closestY + ny * (BALL_RADIUS + 0.5);
        const vn = this.ballVx * nx + this.ballVy * ny;
        if (vn < 0) {
          this.ballVx -= 1.85 * vn * nx;
          this.ballVy -= 1.85 * vn * ny;
          this.ballVx += Math.cos(this.simTime * m.speed + m.phase) * m.ampX * m.speed * 0.35;
          synthEngine.playBumper(this.combo + 1);
          this.spawnParticles(closestX, closestY, 10, m.color);
          this.addScore(m.points, cx, cy - 16, m.label, m.color, true, m.id);
        }
      }
    }

    // Collide Drop Targets
    for (const dtTarget of this.levelConfig.dropTargets) {
      if (this.dropTargetsDown[dtTarget.id]) continue;
      const hit = this.collideWallSegment(dtTarget.a, dtTarget.b, 0.88);
      if (hit) {
        this.dropTargetsDown[dtTarget.id] = true;
        this.targetsClearedCount += 1;
        const bankTargets = this.levelConfig.dropTargets.filter((t) => t.bankId === dtTarget.bankId);
        const bankCleared = bankTargets.every((t) => this.dropTargetsDown[t.id]);
        synthEngine.playTargetHit(bankCleared);
        this.spawnParticles((dtTarget.a.x + dtTarget.b.x) / 2, (dtTarget.a.y + dtTarget.b.y) / 2, 12, dtTarget.color);

        if (bankCleared) {
          this.triggerLightShow('ramp', 1.1);
          this.hitstopTimer = 0.03;
          this.addScore(PINBALL_POINTS.bankBonus, (dtTarget.a.x + dtTarget.b.x) / 2, dtTarget.a.y - 16, '¡BANCO COMPLETO!', '#ffd700', true, `bank-${dtTarget.bankId}`);
          // Reset bank after short delay
          const ids = bankTargets.map((t) => t.id);
          window.setTimeout(() => {
            ids.forEach((id) => {
              this.dropTargetsDown[id] = false;
            });
          }, 1100);
        } else {
          this.addScore(dtTarget.points, (dtTarget.a.x + dtTarget.b.x) / 2, dtTarget.a.y - 10, `BLANCO ${dtTarget.label}`, dtTarget.color, true, dtTarget.id);
        }
      }
    }

    // Rollover Lanes (Top A-B-C) — scores on EVERY pass going UP or DOWN
    for (const ro of this.levelConfig.rollovers) {
      const inLaneZone =
        Math.abs(this.ballX - ro.x) < 28 && Math.abs(this.ballY - ro.y) < 26;
      if (inLaneZone && (this.rolloverCooldowns[ro.id] ?? 0) <= 0) {
        this.rolloverCooldowns[ro.id] = 0.35;
        const wasLit = Boolean(this.rolloversLit[ro.id]);
        this.rolloversLit[ro.id] = true;
        this.spawnParticles(ro.x, ro.y, 8, ro.color);
        const dirArrow = this.ballVy < 0 ? '↑' : '↓';
        const allLit = this.levelConfig.rollovers.every((r) => this.rolloversLit[r.id]);
        if (!wasLit && allLit) {
          this.triggerLightShow('ramp', 1.0);
          synthEngine.playTargetHit(true);
          this.addScore(PINBALL_POINTS.starsBonus, ro.x, ro.y + 18, '¡BONO DE ESTRELLAS!', '#ffd700', true, 'rollover-bonus');
          window.setTimeout(() => {
            this.rolloversLit = {};
          }, 900);
        } else {
          synthEngine.playTargetHit(false);
          this.addScore(PINBALL_POINTS.star, ro.x, ro.y + 16, `CARRIL ${ro.label} ${dirArrow}`, ro.color, true, ro.id);
        }
      }
    }

    // Spinners
    for (const sp of this.levelConfig.spinners) {
      if (Math.abs(this.ballX - sp.x) < sp.width * 0.6 && Math.abs(this.ballY - sp.y) < BALL_RADIUS + 4 && this.spinnerSpinVel < 10) {
        if (Math.abs(this.ballVy) > 120) {
          this.spinnerSpinVel = Math.min(48, Math.abs(this.ballVy) * 0.055);
          synthEngine.playSpinner();
          this.spawnParticles(sp.x, sp.y, 7, sp.color);
          this.addScore(sp.points, sp.x, sp.y - 12, 'SPINNER', sp.color, true, sp.id);
        }
      }
    }

    // Ramp Entries (requires upward velocity into ramp sensor)
    for (const ramp of this.levelConfig.ramps) {
      if (this.ballVy < -170 && distSq(this.ballX, this.ballY, ramp.entryX, ramp.entryY) < (ramp.entryRadius + BALL_RADIUS) * (ramp.entryRadius + BALL_RADIUS)) {
        this.activeRamp = ramp;
        this.rampProgress = 0;
        this.rampFlashTimer = 1.2;
        this.rampsHitCount += 1;
        this.triggerLightShow('ramp', 1.25);
        synthEngine.playRampClimb();
        this.spawnParticles(ramp.entryX, ramp.entryY, 18, ramp.color);
        this.addScore(ramp.points, ramp.entryX, ramp.entryY - 14, `¡${ramp.name}!`, ramp.color, true, ramp.id);
        return;
      }
    }

    // Saucer Eject Holes
    for (const sau of this.levelConfig.saucers) {
      if ((this.saucerCooldowns[sau.id] ?? 0) <= 0 && distSq(this.ballX, this.ballY, sau.x, sau.y) < (sau.radius + 4) * (sau.radius + 4)) {
        this.capturedSaucerId = sau.id;
        this.saucerTimer = 0.62;
        this.triggerLightShow('hit', 0.65);
        synthEngine.playTargetHit(true);
        this.addScore(sau.points, sau.x, sau.y - 18, `¡${sau.label}!`, sau.color, true, sau.id);
        return;
      }
    }

    // Timed Trap Gates (Left/Right Outlanes & Center Drain Barrier)
    for (const gate of this.trapGates) {
      const { closeAmount } = this.getTrapGatePhase(gate);
      if (closeAmount < 0.55) continue;

      const segment = this.getTrapGateSegment(gate, closeAmount);

      const cp = closestPointOnSegment(
        this.ballX,
        this.ballY,
        segment.a.x,
        segment.a.y,
        segment.b.x,
        segment.b.y,
      );
      const gateRadius = 4;
      const minDist = BALL_RADIUS + gateRadius;
      const dx = this.ballX - cp.x;
      const dy = this.ballY - cp.y;
      const d2 = dx * dx + dy * dy;

      if (d2 < minDist * minDist && d2 > 1e-6) {
        // Side outlane gates only block balls dropping from above; kickback shots upward pass out
        if (gate.kind !== 'center' && (this.ballY > cp.y + 4 || this.ballVy < -60)) {
          continue;
        }
        // Center gate only blocks balls falling from above the barrier
        if (gate.kind === 'center' && this.ballY > gate.a.y + 4) {
          continue;
        }

        const d = Math.sqrt(d2);
        let nx = dx / d;
        let ny = dy / d;
        if (ny > 0) {
          nx = -nx;
          ny = -ny;
        }
        this.ballX = cp.x + nx * (minDist + 0.8);
        this.ballY = cp.y + ny * (minDist + 0.8);

        if (gate.kind === 'center') {
          const reboundVy = clamp(Math.abs(this.ballVy) * 0.82 + 260, 420, 660);
          this.ballVy = -reboundVy;
          this.ballVx += (this.ballX < 222 ? 95 : -95) + (Math.random() - 0.5) * 40;
        } else {
          const vn = this.ballVx * nx + this.ballVy * ny;
          if (vn < 0) {
            this.ballVx -= 1.65 * vn * nx;
            this.ballVy -= 1.65 * vn * ny;
          }
          // Guide deflected ball cleanly toward safe inlane
          this.ballVx += gate.kind === 'left' ? 95 : -95;
          this.ballVy = Math.min(this.ballVy, -180);
        }

        if (gate.hitCooldown <= 0) {
          gate.hitCooldown = 0.18;
          gate.hitFlash = 1;
          synthEngine.playTargetHit(false);
          this.spawnParticles(cp.x, cp.y, 12, this.levelConfig.palette.primaryNeon);
          this.addScore(
            250,
            cp.x,
            cp.y - 12,
            gate.kind === 'center' ? '¡ESCUDO!' : '¡TRAMPA CERRADA!',
            this.levelConfig.palette.primaryNeon,
            true,
            gate.id,
          );
        }
      }
    }

    // Collide Flippers
    this.collideFlipper(this.leftFlipper);
    this.collideFlipper(this.rightFlipper);
    if (this.levelConfig.hasUpperFlipper) {
      this.collideFlipper(this.upperFlipper);
    }
  }

  private getTrapGatePhase(g: TrapGateState): {
    closed: boolean;
    warning: boolean;
    closeAmount: number;
  } {
    const cyclePos = (this.simTime + g.phaseOffset) % g.cycleDuration;
    const closed = cyclePos < g.closedDuration;
    const warning = closed && cyclePos > g.closedDuration - 1.1;
    const animTime = 0.24;
    let closeAmount = 0;
    if (closed) {
      closeAmount = cyclePos < animTime ? cyclePos / animTime : 1;
    } else {
      const openElapsed = cyclePos - g.closedDuration;
      closeAmount = openElapsed < animTime ? 1 - openElapsed / animTime : 0;
    }
    return { closed, warning, closeAmount };
  }

  private getTrapGateSegment(g: TrapGateState, closeAmount: number): { a: Vec2; b: Vec2 } {
    // La barrera emerge verticalmente desde el paño: al subir, el travesaño
    // también sube y deja la misma posición para la imagen y la colisión.
    const lift = closeAmount * 14;
    return {
      a: { x: g.a.x, y: g.a.y - lift },
      b: { x: g.b.x, y: g.b.y - lift },
    };
  }

  private updateFlipper(f: FlipperState, dt: number, isRight: boolean) {
    f.prevAngle = f.angle;
    const target = f.pressed ? f.activeAngle : f.restAngle;
    const diff = target - f.angle;
    // Respuesta arcade: subida casi inmediata al tocar y retorno firme, sin
    // la sensación pesada de una interpolación lenta.
    const speed = f.pressed ? 58 : 30;
    const step = clamp(diff * speed * dt, -Math.abs(diff), Math.abs(diff));
    f.angle += step;
    if (Math.abs(target - f.angle) < 0.002) f.angle = target;
    f.angularVel = (f.angle - f.prevAngle) / Math.max(dt, 1e-5);
    void isRight;
  }

  private collideFlipper(f: FlipperState) {
    const tipX = f.x + Math.cos(f.angle) * f.length;
    const tipY = f.y + Math.sin(f.angle) * f.length;
    const cp = closestPointOnSegment(this.ballX, this.ballY, f.x, f.y, tipX, tipY);
    const localRadius = f.baseRadius + (f.tipRadius - f.baseRadius) * cp.t;
    const dx = this.ballX - cp.x;
    const dy = this.ballY - cp.y;
    const minDist = localRadius + BALL_RADIUS;
    const d2 = dx * dx + dy * dy;

    if (d2 < minDist * minDist && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;

      // Push ball outside flipper capsule
      this.ballX = cp.x + nx * (minDist + 0.4);
      this.ballY = cp.y + ny * (minDist + 0.4);

      // Surface velocity at contact point due to flipper rotation
      const rx = cp.x - f.x;
      const ry = cp.y - f.y;
      const surfVx = -f.angularVel * ry;
      const surfVy = f.angularVel * rx;

      const relVx = this.ballVx - surfVx;
      const relVy = this.ballVy - surfVy;
      const relVn = relVx * nx + relVy * ny;

      if (relVn < 0) {
        const isSwingingUp = Math.abs(f.angularVel) > 1.5;
        const restitution = isSwingingUp ? 0.85 : 0.45;
        const j = -(1 + restitution) * relVn;
        this.ballVx += j * nx;
        this.ballVy += j * ny;

        if (isSwingingUp) {
          // Strong responsive arcade kick scaled by distance along flipper
          const boost = (210 + cp.t * 310);
          this.ballVx += nx * boost * 0.45 + surfVx * 0.25;
          this.ballVy += ny * boost * 0.72 + surfVy * 0.25;
          this.spawnParticles(cp.x, cp.y, 7, this.levelConfig.palette.flipperTop);
        }
      }
    }
  }

  private collideWallSegment(a: Vec2, b: Vec2, restitution: number): boolean {
    const cp = closestPointOnSegment(this.ballX, this.ballY, a.x, a.y, b.x, b.y);
    const dx = this.ballX - cp.x;
    const dy = this.ballY - cp.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < BALL_RADIUS * BALL_RADIUS && d2 > 1e-7) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      this.ballX = cp.x + nx * (BALL_RADIUS + 0.25);
      this.ballY = cp.y + ny * (BALL_RADIUS + 0.25);

      const vn = this.ballVx * nx + this.ballVy * ny;
      if (vn < 0) {
        this.ballVx -= (1 + restitution) * vn * nx;
        this.ballVy -= (1 + restitution) * vn * ny;
        if (this.wallHitSfxCooldown <= 0 && Math.abs(vn) > 110) {
          synthEngine.playWallHit(Math.abs(vn));
          this.wallHitSfxCooldown = 0.045;
        }
        return true;
      }
    }
    return false;
  }

  private checkOpenTrapFall(): boolean {
    if (this.ballVy <= 0) return false;

    const leftGate = this.trapGates.find((g) => g.kind === 'left');
    if (
      leftGate &&
      this.getTrapGatePhase(leftGate).closeAmount < 0.55 &&
      this.ballX > 17 &&
      this.ballX < 63 &&
      this.ballY > 568 &&
      this.ballY < 710
    ) {
      this.spawnParticles(38, 590, 18, '#ff2a85');
      this.handleBallDrain('¡TRAMPA ABIERTA!', 78, 585);
      return true;
    }

    const rightGate = this.trapGates.find((g) => g.kind === 'right');
    if (
      rightGate &&
      this.getTrapGatePhase(rightGate).closeAmount < 0.55 &&
      this.ballX > 417 &&
      this.ballX < 463 &&
      this.ballY > 568 &&
      this.ballY < 710
    ) {
      this.spawnParticles(407, 590, 18, '#ff2a85');
      this.handleBallDrain('¡TRAMPA ABIERTA!', 364, 585);
      return true;
    }

    const centerGate = this.trapGates.find((g) => g.kind === 'center');
    if (
      centerGate &&
      this.getTrapGatePhase(centerGate).closeAmount < 0.55 &&
      this.ballX > 155 &&
      this.ballX < 289 &&
      this.ballY > 802
    ) {
      this.spawnParticles(this.ballX, 796, 18, '#ff2a85');
      this.handleBallDrain('¡BOLA PERDIDA!', 222, 770);
      return true;
    }

    return false;
  }

  private handleBallDrain(lossLabel = '¡BOLA PERDIDA!', textX = 224, textY = 740) {
    if (this.attractMode) {
      this.ballX = 222;
      this.ballY = 175;
      this.ballVx = (Math.random() - 0.5) * 320;
      this.ballVy = -140;
      this.ballTrail = [];
      return;
    }

    synthEngine.playBallDrain();
    this.triggerLightShow('ballLost', 1.4);
    this.shakeMag = Math.max(this.shakeMag, 8);
    this.addFloatingText(textX, textY, lossLabel, '#ff2a85', 1.2);
    this.balls -= 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.multiplier = 1;
    this.kickbackLeftReady = false;
    this.kickbackRightReady = false;

    if (this.balls <= 0) {
      this.ended = true;
      this.paused = true;
      synthEngine.stopMusic();
      this.emitHud();
      this.callbacks.onGameOver(this.totalScore, this.levelConfig.level, this.elapsedMs);
    } else {
      this.spawnBallInPlunger();
      this.emitHud();
    }
  }

  private updateVisualFX(dt: number) {
    this.shieldFlash = Math.max(0, this.shieldFlash - dt);
    if (this.shakeMag > 0) this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
    if (this.rampFlashTimer > 0) this.rampFlashTimer = Math.max(0, this.rampFlashTimer - dt);
    if (this.bossFlash > 0) this.bossFlash = Math.max(0, this.bossFlash - dt);

    if (this.lightShowTimer > 0) {
      this.lightShowTimer = Math.max(0, this.lightShowTimer - dt);
      if (this.lightShowTimer === 0) this.lightShowMode = 'idle';
    }

    for (const k of Object.keys(this.bumperFlashes)) {
      if (this.bumperFlashes[k] > 0) this.bumperFlashes[k] = Math.max(0, this.bumperFlashes[k] - dt);
    }
    for (const k of Object.keys(this.bumperCooldowns)) {
      this.bumperCooldowns[k] = Math.max(0, this.bumperCooldowns[k] - dt);
    }
    for (const k of Object.keys(this.slingFlashes)) {
      if (this.slingFlashes[k] > 0) this.slingFlashes[k] = Math.max(0, this.slingFlashes[k] - dt);
    }
    for (const gate of this.trapGates) {
      if (gate.hitFlash > 0) gate.hitFlash = Math.max(0, gate.hitFlash - dt * 4);
      if (gate.hitCooldown > 0) gate.hitCooldown = Math.max(0, gate.hitCooldown - dt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.2 * dt;
      p.vy *= 1 - 2.2 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private periodicHudEmit(dt: number) {
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private emitHud() {
    const levelStartScore =
      this.levelIndex === 0 ? 0 : LEVELS[this.levelIndex - 1].targetScore;
    this.callbacks.onHudUpdate({
      level: this.levelConfig.level,
      levelName: this.levelConfig.name,
      levelSubtitle: this.levelConfig.subtitle,
      levelStartScore,
      levelScore: this.levelScore,
      levelGoal: this.levelConfig.targetScore,
      totalScore: this.totalScore,
      balls: this.balls,
      bonusBallsEarned: this.bonusBallsEarned,
      multiplier: this.multiplier,
      combo: this.combo,
      comboTimer: this.comboTimer,
      elapsedMs: this.elapsedMs,
      ballSavedActive: this.ballSaveTimer > 0 && !this.ballInPlunger,
      tiltWarning: this.tiltMeter,
      plungerTension: this.plungerTension,
      ballInPlunger: this.ballInPlunger,
      objectives: {
        rampsHit: this.rampsHitCount,
        targetsCleared: this.targetsClearedCount,
        rolloversLit: Object.values(this.rolloversLit).filter(Boolean).length,
        totalRollovers: this.levelConfig.rollovers.length,
      },
    });
  }

  // =========================================================================
  // 1980s RETRO NEON & BRUSHED CHROME RENDERER
  // =========================================================================
  public render(ctx: CanvasRenderingContext2D, tableImage?: CanvasImageSource, artwork?: PinballArtwork) {
    if (tableImage && artwork) {
      this.renderArtworkTable(ctx, tableImage, artwork);
      return;
    }
    const pal = this.levelConfig.palette;
    const beat = synthEngine.getBeatPulse();

    ctx.save();
    if (this.shakeMag > 0.1) {
      const sx = (Math.random() - 0.5) * this.shakeMag * 2;
      const sy = (Math.random() - 0.5) * this.shakeMag * 2;
      ctx.translate(sx, sy);
    }

    // La imagen solo aporta el material del tablero y la carcasa. Todos los
    // objetos de juego se dibujan después con sus propias funciones.
    if (tableImage) {
      this.drawLevelBackdrop(ctx, tableImage, pal, beat);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, TABLE_HEIGHT);
      bgGrad.addColorStop(0, pal.bgTop);
      bgGrad.addColorStop(0.55, pal.bgBottom);
      bgGrad.addColorStop(1, '#08091a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
      this.drawPlayfieldMarkings(ctx, beat);
      this.drawLightShowLEDs(ctx, beat);
    }

    // Los elementos jugables quedan dentro del paño útil de la referencia;
    // la carcasa exterior ya la aporta la propia imagen base.
    if (tableImage) {
      ctx.beginPath();
      ctx.rect(22, 24, TABLE_WIDTH - 44, TABLE_HEIGHT - 54);
      ctx.clip();
    }

    // 4. Rollover Lanes (Top A-B-C)
    for (const ro of this.levelConfig.rollovers) {
      const lit = Boolean(this.rolloversLit[ro.id]);
      ctx.save();
      ctx.beginPath();
      ctx.arc(ro.x, ro.y, ro.radius, 0, Math.PI * 2);
      ctx.fillStyle = lit ? ro.color : 'rgba(15, 20, 48, 0.85)';
      if (lit) {
        ctx.shadowColor = ro.color;
        ctx.shadowBlur = 16;
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ro.color;
      ctx.stroke();

      ctx.fillStyle = lit ? '#050714' : ro.color;
      ctx.font = 'bold 12px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ro.label, ro.x, ro.y + 1);
      ctx.restore();
    }

    // 5. Saucers (Level 4 & 5)
    for (const sau of this.levelConfig.saucers) {
      const pulse = 0.65 + 0.35 * Math.sin(this.simTime * 7);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sau.x, sau.y, sau.radius + 4, 0, Math.PI * 2);
      ctx.strokeStyle = sau.color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = sau.color;
      ctx.shadowBlur = 14 * pulse;
      ctx.stroke();

      const holeGrad = ctx.createRadialGradient(sau.x, sau.y, 2, sau.x, sau.y, sau.radius);
      holeGrad.addColorStop(0, '#000000');
      holeGrad.addColorStop(0.7, '#111633');
      holeGrad.addColorStop(1, sau.color);
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(sau.x, sau.y, sau.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = sau.color;
      ctx.font = 'bold 9px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sau.label, sau.x, sau.y + sau.radius + 12);
      ctx.restore();
    }

    // 6. Drop Targets
    for (const dtTarget of this.levelConfig.dropTargets) {
      const down = Boolean(this.dropTargetsDown[dtTarget.id]);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dtTarget.a.x, dtTarget.a.y);
      ctx.lineTo(dtTarget.b.x, dtTarget.b.y);
      ctx.lineCap = 'round';
      ctx.lineWidth = down ? 3 : 8;
      ctx.strokeStyle = down ? 'rgba(148, 163, 184, 0.25)' : dtTarget.color;
      if (!down) {
        ctx.shadowColor = dtTarget.color;
        ctx.shadowBlur = 12;
      }
      ctx.stroke();
      ctx.restore();
    }

    // 7. Metallic Chrome Cabinet Rails & Walls
    this.drawChromeWalls(ctx, Boolean(tableImage));

    // 8. One-way Plunger Gate & Spring Plunger
    this.drawPlungerSystem(ctx);

    // 9. Spinners
    for (const sp of this.levelConfig.spinners) {
      const squash = Math.cos(this.spinnerAngle);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.fillStyle = sp.color;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 10;
      ctx.fillRect(-sp.width / 2, -4 * Math.abs(squash) - 1, sp.width, 8 * Math.abs(squash) + 2);
      ctx.restore();
    }

    // 10. Slingshots (Purple-Magenta & Gold Star caps like reference!)
    for (const s of this.levelConfig.slingshots) {
      const flash = (this.slingFlashes[s.id] ?? 0) > 0;
      this.drawSlingshot3D(ctx, s, flash);
    }

    // 11. Bumpers (Glowing 3D Chrome & Neon Pop Caps)
    for (const b of this.levelConfig.bumpers) {
      const flash = (this.bumperFlashes[b.id] ?? 0) > 0;
      this.drawBumper3D(ctx, b, flash, beat);
    }

    // 12. Orbiting Turbine (Level 4 & 5)
    if (this.levelConfig.orbitingTurbine) {
      const t = this.levelConfig.orbitingTurbine;
      ctx.save();
      ctx.beginPath();
      ctx.arc(t.centerX, t.centerY, t.orbitRadius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < t.vaneCount; i++) {
        const a = this.turbineAngle + (i * Math.PI * 2) / t.vaneCount;
        const vx = t.centerX + Math.cos(a) * t.orbitRadius;
        const vy = t.centerY + Math.sin(a) * t.orbitRadius;
        ctx.beginPath();
        ctx.arc(vx, vy, t.vaneRadius, 0, Math.PI * 2);
        ctx.fillStyle = t.color;
        ctx.shadowColor = t.color;
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(vx, vy, t.vaneRadius * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
      ctx.restore();
    }

    // 13. Boss Core (Level 5)
    if (this.levelConfig.bossCore) {
      const boss = this.levelConfig.bossCore;
      const flash = this.bossFlash > 0;
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 7, 0, (Math.PI * 2 * this.bossShield) / boss.maxShield);
      ctx.strokeStyle = '#00f7ff';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#00f7ff';
      ctx.shadowBlur = 14;
      ctx.stroke();

      const cg = ctx.createRadialGradient(-6, -6, 3, 0, 0, boss.radius);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, flash ? '#ff007f' : boss.color);
      cg.addColorStop(1, '#2d0626');
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius, 0, Math.PI * 2);
      ctx.fillStyle = cg;
      ctx.shadowColor = boss.color;
      ctx.shadowBlur = 22;
      ctx.fill();

      ctx.fillStyle = '#11041a';
      ctx.font = 'bold 12px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Ω ${this.bossShield}`, 0, 1);
      ctx.restore();
    }

    // 14. Moving Obstacles
    for (const m of this.levelConfig.movingObstacles) {
      const cx = m.baseX + Math.sin(this.simTime * m.speed + m.phase) * m.ampX;
      const cy = m.baseY + Math.cos(this.simTime * m.speed + m.phase) * m.ampY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = m.color;
      ctx.shadowColor = m.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.roundRect(-m.width / 2, -m.height / 2, m.width, m.height, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-m.width / 2 + 4, -2, m.width - 8, 3);
      ctx.restore();
    }

    // 15. Elevated Translucent Neon Ramps (drawn over lower playfield!)
    for (const ramp of this.levelConfig.ramps) {
      this.drawRampWireform(ctx, ramp, beat);
    }

    // 16. Timed Trap Gates, Outlane Kickback Shields & Ball Saver Indicator
    this.drawTrapGates(ctx, beat);
    this.drawSafetyLights(ctx, beat);

    // 17. Flippers (Cyan Neon Top + Warm Amber-Orange 3D Under-Glow + Chrome Pivot!)
    this.drawFlipper(ctx, this.leftFlipper);
    this.drawFlipper(ctx, this.rightFlipper);
    if (this.levelConfig.hasUpperFlipper) {
      this.drawFlipper(ctx, this.upperFlipper);
    }

    // 18. Comet-Trail Chrome Pinball (Pink -> Orange -> White trail like reference!)
    this.drawBallAndTrail(ctx);

    // 19. Particles & Floating Score Popups
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.font = `bold ${Math.round(13 * ft.scale)}px Orbitron, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#050714';
      ctx.fillText(ft.text, ft.x + 1.5, ft.y + 1.5);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 10;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private renderArtworkTable(ctx: CanvasRenderingContext2D, tableImage: CanvasImageSource, art: PinballArtwork) {
    const level = this.levelConfig;
    const pal = level.palette;
    const hue = [0, 45, 170, 265, 315][this.levelIndex];
    ctx.save();
    ctx.clearRect(0, 0, VIEW_WIDTH, TABLE_HEIGHT);
    ctx.fillStyle = '#09071b';
    ctx.fillRect(0, 0, VIEW_WIDTH, TABLE_HEIGHT);
    if (this.shakeMag > 0.1) {
      ctx.translate((Math.random() - 0.5) * this.shakeMag * 2,
        (Math.random() - 0.5) * this.shakeMag * 2);
    }
    ctx.drawImage(tableImage, 0, 0, TABLE_WIDTH, TABLE_HEIGHT);

    // Cada nivel conserva el material del mueble y cambia el ambiente del paño.
    if (this.levelIndex) {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = pal.primaryNeon;
      ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
      ctx.restore();
    }

    // Lámparas, canaletas y marcadores comparten el material de la referencia.
    drawReferenceSideLanes(ctx, art);
    drawReferenceInserts(ctx, art, level, this.rolloversLit, this.lightShowMode, this.simTime);

    // Líneas impresas del reactor y decoración distinta por nivel, bajo las piezas.
    ctx.save();
    ctx.translate(240, 389);
    ctx.scale(1, 0.78);
    ctx.beginPath(); ctx.arc(0, 0, 49, 0, Math.PI * 2);
    ctx.strokeStyle = pal.primaryNeon; ctx.globalAlpha = 0.42; ctx.lineWidth = 2;
    ctx.setLineDash([11 + this.levelIndex * 3, 5]); ctx.stroke();
    ctx.restore();

    drawReferenceBumpers(ctx, art, level, this.bumperFlashes, this.simTime);
    drawReferenceSlings(ctx, art, level, this.slingFlashes);
    drawReferenceShield(ctx, art, level, this.shieldFlash > 0);

    // Guías reales de las paletas, sin el polígono que cruzaba la cabecera.
    drawReferenceGuides(ctx, art);
    for (const obstacle of level.movingObstacles) {
      const x = obstacle.baseX + Math.sin(this.simTime * obstacle.speed + obstacle.phase) * obstacle.ampX;
      const y = obstacle.baseY + Math.cos(this.simTime * obstacle.speed + obstacle.phase) * obstacle.ampY;
      ctx.save(); ctx.translate(x, y);
      const metal = ctx.createLinearGradient(0, -9, 0, 9);
      metal.addColorStop(0, '#f6f7ff'); metal.addColorStop(0.3, obstacle.color); metal.addColorStop(1, '#1b183c');
      ctx.fillStyle = metal;
      ctx.beginPath(); ctx.roundRect(-obstacle.width / 2, -obstacle.height / 2, obstacle.width, obstacle.height, 5); ctx.fill();
      ctx.strokeStyle = '#cbd5f7'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
    for (const sp of level.spinners) {
      ctx.save(); ctx.translate(sp.x, sp.y); ctx.scale(1, Math.max(0.12, Math.abs(Math.cos(this.spinnerAngle))));
      ctx.fillStyle = '#e5c27b'; ctx.fillRect(-sp.width / 2, -4, sp.width, 8);
      ctx.fillStyle = sp.color; ctx.fillRect(-sp.width / 2 + 2, -2, sp.width - 4, 3); ctx.restore();
    }
    for (const saucer of level.saucers) {
      ctx.beginPath(); ctx.ellipse(saucer.x, saucer.y, saucer.radius, saucer.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#010612'; ctx.fill(); ctx.strokeStyle = saucer.color; ctx.lineWidth = 3; ctx.stroke();
    }

    // La bola de suelo pasa bajo las rampas elevadas. En una rampa se dibuja arriba.
    drawLevelMechanisms(ctx, art, this.mechanisms);
    drawReferenceFlipper(ctx, art, this.leftFlipper, false, level.level);
    drawReferenceFlipper(ctx, art, this.rightFlipper, true, level.level);
    if (!this.activeRamp && this.launchProgress === null && this.ballX <= 480) this.drawBallAndTrail(ctx);
    for (const ramp of level.ramps) {
      const active = this.activeRamp?.id === ramp.id;
      if (ramp.returnPoints) drawWireRail(ctx, ramp.returnPoints, ramp.color, active);
      if (ramp.artSide) drawReferenceRamp(ctx, art, ramp.artSide, hue, active);
    }
    drawReferenceTargets(ctx, art, level, this.dropTargetsDown);

    // Lanzador en una bahía añadida a la derecha del mueble, no sobre su borde.
    ctx.save(); ctx.translate(PLUNGER_X - 443, 0); this.drawPlungerSystem(ctx); ctx.restore();
    drawWireRail(ctx, LAUNCH_ROUTE, '#ffb000', this.launchProgress !== null);
    if (this.activeRamp || this.launchProgress !== null || this.ballX > 480) this.drawBallAndTrail(ctx);

    for (const p of this.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.1, p.size), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const text of this.floatingTexts) {
      ctx.save(); ctx.globalAlpha = clamp(text.life / text.maxLife, 0, 1);
      ctx.font = `bold ${Math.round(12 * text.scale)}px sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#070917'; ctx.strokeText(text.text, text.x, text.y);
      ctx.fillStyle = text.color; ctx.fillText(text.text, text.x, text.y); ctx.restore();
    }
    ctx.restore();
  }

  private drawLevelBackdrop(ctx: CanvasRenderingContext2D, tableImage: CanvasImageSource, pal: LevelPalette, beat: number) {
    ctx.drawImage(tableImage, 0, 0, TABLE_WIDTH, TABLE_HEIGHT);

    // Recolorea la carcasa y el paño sin tocar sus materiales ni su perspectiva.
    const tint = ctx.createLinearGradient(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
    tint.addColorStop(0, pal.bgTop);
    tint.addColorStop(0.52, pal.bgBottom);
    tint.addColorStop(1, pal.dangerGlow);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.08 + beat * 0.04;
    const aura = ctx.createRadialGradient(TABLE_WIDTH / 2, 390, 40, TABLE_WIDTH / 2, 390, 390);
    aura.addColorStop(0, pal.primaryNeon);
    aura.addColorStop(0.55, pal.secondaryNeon);
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, TABLE_WIDTH, TABLE_HEIGHT);
    ctx.restore();

    this.drawLevelDecoration(ctx, pal, beat);
  }

  private drawLevelDecoration(ctx: CanvasRenderingContext2D, pal: LevelPalette, beat: number) {
    const level = this.levelConfig.level;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.58;

    if (level === 1) {
      // Mesa clásica: tres carriles de energía y flechas de lanzamiento.
      ctx.strokeStyle = pal.primaryNeon;
      ctx.lineWidth = 2;
      for (let index = 0; index < 3; index += 1) {
        const y = 375 + index * 30;
        ctx.beginPath();
        ctx.moveTo(180, y);
        ctx.lineTo(240, y - 16);
        ctx.lineTo(300, y);
        ctx.stroke();
      }
      this.drawNeonChevron(ctx, 240, 520, pal.accentGold, 1);
    } else if (level === 2) {
      // Laberinto láser: barreras cruzadas y nodos de escaneo.
      ctx.strokeStyle = pal.primaryNeon;
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 9]);
      for (let index = 0; index < 4; index += 1) {
        const y = 300 + index * 54;
        ctx.beginPath();
        ctx.moveTo(56, y);
        ctx.lineTo(424, y - 44);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      this.drawNeonRing(ctx, 240, 405, 72, pal.secondaryNeon, 1 + beat * 0.18);
    } else if (level === 3) {
      // Turbo Chrome: líneas de velocidad y marcas naranjas de aceleración.
      ctx.strokeStyle = pal.primaryNeon;
      ctx.lineWidth = 3;
      for (let index = 0; index < 7; index += 1) {
        const x = 70 + index * 56;
        ctx.beginPath();
        ctx.moveTo(x, 430 + (index % 2) * 20);
        ctx.lineTo(x + 24, 390 + (index % 2) * 20);
        ctx.stroke();
      }
      this.drawNeonChevron(ctx, 240, 478, pal.accentGold, 1.15);
      this.drawNeonChevron(ctx, 240, 510, pal.primaryNeon, 0.85);
    } else if (level === 4) {
      // Cyber Reactor: anillo ácido giratorio y ocho indicadores radiales.
      this.drawNeonRing(ctx, 240, 405, 88, pal.primaryNeon, 1 + beat * 0.22);
      this.drawNeonRing(ctx, 240, 405, 112, pal.secondaryNeon, -1 - beat * 0.12);
      ctx.strokeStyle = pal.accentGold;
      ctx.lineWidth = 3;
      for (let index = 0; index < 8; index += 1) {
        const angle = this.simTime * 0.9 + (index * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(240 + Math.cos(angle) * 100, 405 + Math.sin(angle) * 100);
        ctx.lineTo(240 + Math.cos(angle) * 116, 405 + Math.sin(angle) * 116);
        ctx.stroke();
      }
    } else {
      // Omega Supernova: constelación, anillo de jefe y estrellas pulsantes.
      this.drawNeonRing(ctx, 240, 405, 122, pal.secondaryNeon, 1.2);
      this.drawNeonRing(ctx, 240, 405, 138, pal.primaryNeon, -0.75);
      const stars = [[116, 285], [240, 320], [364, 285], [144, 470], [336, 470]];
      stars.forEach(([x, y], index) => this.drawNeonStar(ctx, x, y, 9 + (index % 2) * 3, index % 2 ? pal.accentGold : pal.primaryNeon));
    }
    ctx.restore();
  }

  private drawNeonRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, rotation: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.setLineDash([18, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawNeonChevron(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, scale: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(-14, 8);
    ctx.lineTo(0, -8);
    ctx.lineTo(14, 8);
    ctx.stroke();
    ctx.restore();
  }

  private drawNeonStar(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let index = 0; index < 10; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      const distance = index % 2 === 0 ? radius : radius * 0.42;
      const px = Math.cos(angle) * distance;
      const py = Math.sin(angle) * distance;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * Render de la mesa de referencia: la imagen contiene la geometría fija
   * (rampas, raíles, reactor, estrellas y slingshots) y el motor solo pinta
   * encima los elementos que realmente se mueven o se iluminan.
   */
  private renderReferenceTable(ctx: CanvasRenderingContext2D, tableImage: CanvasImageSource) {
    const pal = this.levelConfig.palette;
    const beat = synthEngine.getBeatPulse();
    const flash = Object.values(this.bumperFlashes).some((value) => value > 0) || Object.values(this.slingFlashes).some((value) => value > 0);

    ctx.save();
    if (this.shakeMag > 0.1) {
      ctx.translate((Math.random() - 0.5) * this.shakeMag * 2, (Math.random() - 0.5) * this.shakeMag * 2);
    }
    ctx.drawImage(tableImage, 0, 0, TABLE_WIDTH, TABLE_HEIGHT);

    const light = (x: number, y: number, radius: number, color: string, active = false) => {
      const pulse = active ? 1 : 0.72 + Math.sin(this.simTime * 5 + x * 0.02) * 0.16;
      ctx.save();
      ctx.globalAlpha = Math.max(0.35, pulse);
      ctx.beginPath();
      ctx.arc(x, y, radius + (active ? 3 : 0), 0, Math.PI * 2);
      ctx.fillStyle = active ? '#ffffff' : color;
      ctx.shadowColor = color;
      ctx.shadowBlur = active ? 24 : 12 + beat * 8;
      ctx.fill();
      ctx.restore();
    };

    // Bumpers, reactor and the three stars occupy the same coordinates as the
    // visible objects in the supplied table artwork.
    light(183, 197, 8, '#00f5ff', flash);
    light(240, 165, 10, '#ff2ef5', flash);
    light(298, 197, 8, '#00f5ff', flash);
    light(240, 426, 17, '#00a8ff', this.activeRamp !== null || flash);
    light(240, 310, 6, '#ffd700', flash);
    light(211, 334, 6, '#ffd700', flash);
    light(269, 334, 6, '#ffd700', flash);
    light(83, 612, 7, '#ff2ef5', flash);
    light(397, 612, 7, '#ff2ef5', flash);

    // A moving light travels along each visible ramp instead of drawing a
    // second ramp over the artwork.
    const rampPhase = (this.simTime * 0.24) % 1;
    const leftRamp = [{ x: 82, y: 536 }, { x: 91, y: 445 }, { x: 128, y: 356 }, { x: 174, y: 245 }, { x: 132, y: 153 }];
    const rightRamp = [{ x: 398, y: 536 }, { x: 389, y: 445 }, { x: 352, y: 356 }, { x: 306, y: 245 }, { x: 348, y: 153 }];
    const drawRouteLight = (route: { x: number; y: number }[], color: string, offset: number) => {
      const position = (rampPhase + offset) * (route.length - 1);
      const index = Math.floor(position);
      const next = route[Math.min(route.length - 1, index + 1)];
      const current = route[index];
      const amount = position - index;
      light(current.x + (next.x - current.x) * amount, current.y + (next.y - current.y) * amount, 4, color, true);
    };
    drawRouteLight(leftRamp, '#00f5ff', 0);
    drawRouteLight(rightRamp, '#ff8a00', 0.5);

    // Level-specific moving elements retain the table's neon chrome language.
    for (const obstacle of this.levelConfig.movingObstacles) {
      const x = obstacle.baseX + Math.sin(this.simTime * obstacle.speed + obstacle.phase) * obstacle.ampX;
      const y = obstacle.baseY + Math.cos(this.simTime * obstacle.speed + obstacle.phase) * obstacle.ampY;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = obstacle.color;
      ctx.shadowColor = obstacle.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(-obstacle.width / 2, -obstacle.height / 2, obstacle.width, obstacle.height, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.88;
      ctx.fillRect(-obstacle.width / 2 + 5, -1.5, obstacle.width - 10, 3);
      ctx.restore();
    }

    this.drawFlipper(ctx, this.leftFlipper);
    this.drawFlipper(ctx, this.rightFlipper);
    if (this.levelConfig.hasUpperFlipper) this.drawFlipper(ctx, this.upperFlipper);
    this.drawBallAndTrail(ctx);

    for (const particle of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const text of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(text.life / text.maxLife, 0, 1);
      ctx.font = `bold ${Math.round(13 * text.scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#050714';
      ctx.fillText(text.text, text.x + 1.5, text.y + 1.5);
      ctx.fillStyle = text.color;
      ctx.shadowColor = text.color;
      ctx.shadowBlur = 10;
      ctx.fillText(text.text, text.x, text.y);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPlayfieldMarkings(ctx: CanvasRenderingContext2D, beat: number) {
    const pal = this.levelConfig.palette;
    ctx.save();

    // Subtle 80s perspective grid lines
    ctx.strokeStyle = pal.gridColor;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    for (let y = 120; y < 780; y += 52) {
      ctx.beginPath();
      ctx.moveTo(22, y);
      ctx.lineTo(424, y);
      ctx.stroke();
    }

    // Radial arc rings in upper-center playfield (matching reference image!)
    ctx.globalAlpha = 0.35 + beat * 0.25;
    ctx.strokeStyle = pal.primaryNeon;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(224, 585, 165, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(224, 585, 148, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    ctx.setLineDash([]);

    // Center level emblem watermark
    ctx.globalAlpha = 0.22 + beat * 0.14;
    ctx.fillStyle = pal.primaryNeon;
    ctx.font = 'bold 14px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`NIVEL ${this.levelConfig.level} · ${this.levelConfig.name}`, 224, 540);

    // Bottom Magenta Drain Semi-Circle Halo (matching reference!)
    ctx.globalAlpha = 0.65 + beat * 0.35;
    ctx.beginPath();
    ctx.arc(222, 780, 44, Math.PI, 0);
    ctx.strokeStyle = pal.dangerGlow;
    ctx.lineWidth = 3;
    ctx.shadowColor = pal.dangerGlow;
    ctx.shadowBlur = 18;
    ctx.stroke();

    // Glowing amber indicator bulbs near slingshots
    const bulbAlpha = 0.6 + beat * 0.4;
    [
      { x: 64, y: 676 },
      { x: 380, y: 676 },
    ].forEach((b) => {
      ctx.globalAlpha = bulbAlpha;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = pal.accentGold;
      ctx.shadowColor = pal.accentGold;
      ctx.shadowBlur = 16;
      ctx.fill();
    });

    ctx.restore();
  }

  private drawLightShowLEDs(ctx: CanvasRenderingContext2D, beat: number) {
    const pal = this.levelConfig.palette;
    const ledCount = 18;
    const mode = this.lightShowMode;

    ctx.save();
    for (let i = 0; i < ledCount; i++) {
      const y = 175 + i * 33;
      let color = pal.primaryNeon;
      let lit = false;

      if (mode === 'levelUp' || mode === 'victory') {
        const hue = ((i * 22 + this.simTime * 320) % 360);
        color = `hsl(${hue}, 100%, 60%)`;
        lit = true;
      } else if (mode === 'ballLost') {
        color = '#ff0044';
        lit = Math.floor(this.simTime * 14) % 2 === 0;
      } else if (mode === 'repeat') {
        const phase = Math.floor(this.simTime * 12) % 2;
        lit = (i + phase) % 2 === 0;
        color = i % 2 === 0 ? '#ff2ef5' : '#ffd700';
      } else if (mode === 'ramp') {
        const activeIdx = Math.floor(this.simTime * 22) % ledCount;
        lit = Math.abs(i - activeIdx) <= 2;
        color = pal.accentGold;
      } else if (mode === 'hit') {
        lit = i % 2 === Math.floor(this.simTime * 16) % 2;
        color = pal.secondaryNeon;
      } else {
        lit = beat > 0.35 || i % 3 === Math.floor(this.simTime * 4) % 3;
        color = i % 2 === 0 ? pal.primaryNeon : pal.accentGold;
      }

      // Left rail LED & Right rail LED
      [11, 471].forEach((x) => {
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 8, 6, 16, 3);
        ctx.fillStyle = lit ? color : 'rgba(255,255,255,0.1)';
        if (lit) {
          ctx.shadowColor = color;
          ctx.shadowBlur = 12;
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.fill();
      });
    }
    ctx.restore();
  }

  private drawSlingshot3D(ctx: CanvasRenderingContext2D, s: SlingshotDef, flash: boolean) {
    const cx = (s.p1.x + s.p2.x + s.p3.x) / 3;
    const cy = (s.p1.y + s.p2.y + s.p3.y) / 3;
    const trace = (inset: number, offsetY: number) => {
      const point = (p: Vec2) => ({
        x: p.x + (cx - p.x) * inset,
        y: p.y + (cy - p.y) * inset + offsetY,
      });
      const p1 = point(s.p1);
      const p2 = point(s.p2);
      const p3 = point(s.p3);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
    };

    ctx.save();
    ctx.lineJoin = 'round';

    // Bloque inferior extrusionado: da volumen sin cambiar el triángulo de colisión.
    trace(0, 7);
    ctx.fillStyle = '#090717';
    ctx.strokeStyle = '#241638';
    ctx.lineWidth = 7;
    ctx.shadowColor = s.color;
    ctx.shadowBlur = flash ? 26 : 13;
    ctx.fill();
    ctx.stroke();

    // Chapa exterior cromada.
    trace(0, 0);
    const body = ctx.createLinearGradient(0, s.p1.y, 0, s.p2.y);
    body.addColorStop(0, flash ? '#ffffff' : '#f8b8ff');
    body.addColorStop(0.18, flash ? '#ffffff' : '#d400ff');
    body.addColorStop(0.62, s.color);
    body.addColorStop(1, '#381052');
    ctx.fillStyle = body;
    ctx.shadowColor = s.color;
    ctx.shadowBlur = flash ? 24 : 12;
    ctx.fill();
    ctx.strokeStyle = '#eef2ff';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Panel interior hundido, con borde luminoso y reflejo superior.
    trace(0.16, -1);
    const panel = ctx.createLinearGradient(0, s.p1.y, 0, s.p2.y);
    panel.addColorStop(0, '#ff4fe8');
    panel.addColorStop(0.5, '#7412a6');
    panel.addColorStop(1, '#160b38');
    ctx.fillStyle = panel;
    ctx.shadowColor = '#ff2fd2';
    ctx.shadowBlur = flash ? 16 : 7;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Línea especular de la arista que mira a la bola.
    ctx.beginPath();
    ctx.moveTo(s.p1.x + 3, s.p1.y + 1);
    ctx.lineTo(s.p3.x - 3, s.p3.y - 2);
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Remaches metálicos de la pieza.
    for (const p of [s.p1, s.p2]) {
      const bolt = ctx.createRadialGradient(p.x - 1, p.y - 1, 0.5, p.x, p.y, 4.5);
      bolt.addColorStop(0, '#ffffff');
      bolt.addColorStop(0.45, '#aeb9d8');
      bolt.addColorStop(1, '#27314d');
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = bolt;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x - 1.2, p.y - 1.2, 1, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    this.drawStar(ctx, cx, cy + 2, 5, 12, 5, '#ffd000');
    ctx.restore();
  }

  private drawBumper3D(ctx: CanvasRenderingContext2D, b: BumperDef, flash: boolean, beat: number) {
    if (b.kind === 'reactor') {
      this.drawReactor3D(ctx, b, flash, beat);
      return;
    }

    const scale = flash ? 1.14 : 1 + beat * 0.04;
    const r = b.radius;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(scale, scale);

    // Sombra de contacto y halo que separan la pieza del tablero.
    ctx.beginPath();
    ctx.ellipse(3, 7, r * 0.92, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.58)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = flash ? '#ffffff' : b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = flash ? 28 : 17 + beat * 8;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Cuerpo cilíndrico inferior.
    const base = ctx.createLinearGradient(0, -r, 0, r + 7);
    base.addColorStop(0, '#f8fafc');
    base.addColorStop(0.12, b.color);
    base.addColorStop(0.62, '#26304f');
    base.addColorStop(1, '#090d24');
    ctx.beginPath();
    ctx.arc(0, 3, r, 0, Math.PI * 2);
    ctx.fillStyle = base;
    ctx.fill();

    // Aro cromado y disco superior abombado.
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    const rim = ctx.createRadialGradient(-r * 0.3, -r * 0.42, 2, 0, 0, r);
    rim.addColorStop(0, '#ffffff');
    rim.addColorStop(0.16, '#d7e5ff');
    rim.addColorStop(0.37, b.color);
    rim.addColorStop(0.76, '#252b54');
    rim.addColorStop(1, '#080b1c');
    ctx.fillStyle = rim;
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -2, r * 0.63, 0, Math.PI * 2);
    const dome = ctx.createRadialGradient(-r * 0.22, -r * 0.3, 1, 0, 0, r * 0.7);
    dome.addColorStop(0, '#ffffff');
    dome.addColorStop(0.2, b.color);
    dome.addColorStop(0.68, b.accent);
    dome.addColorStop(1, '#11152f');
    ctx.fillStyle = dome;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(-r * 0.2, -r * 0.35, r * 0.24, r * 0.1, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();

    if (b.kind === 'star') {
      this.drawStar(ctx, 0, 0, 5, r * 0.48, r * 0.22, b.accent);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = b.accent;
      ctx.shadowColor = b.accent;
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-r * 0.08, -r * 0.1, r * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();
  }

  private drawReactor3D(ctx: CanvasRenderingContext2D, b: BumperDef, flash: boolean, beat: number) {
    const r = b.radius;
    const rotation = this.simTime * 0.9;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(flash ? 1.1 : 1 + beat * 0.025, flash ? 1.1 : 1 + beat * 0.025);

    ctx.beginPath();
    ctx.ellipse(3, 8, r * 1.25, r * 0.43, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 3, r + 6, 0, Math.PI * 2);
    const base = ctx.createRadialGradient(-r * 0.4, -r * 0.45, 2, 0, 0, r + 7);
    base.addColorStop(0, '#f8fafc');
    base.addColorStop(0.22, '#9aa8cc');
    base.addColorStop(0.55, '#37405d');
    base.addColorStop(1, '#080c20');
    ctx.fillStyle = base;
    ctx.fill();
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 4;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = flash ? 26 : 14 + beat * 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let i = 0; i < 10; i++) {
      const start = rotation + (i * Math.PI * 2) / 10;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, start, start + 0.28);
      ctx.strokeStyle = i % 2 === 0 ? b.accent : b.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 6;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    const energy = ctx.createRadialGradient(-r * 0.18, -r * 0.22, 1, 0, 0, r * 0.68);
    energy.addColorStop(0, '#ffffff');
    energy.addColorStop(0.16, b.accent);
    energy.addColorStop(0.52, b.color);
    energy.addColorStop(1, '#06132e');
    ctx.fillStyle = energy;
    ctx.shadowColor = b.accent;
    ctx.shadowBlur = flash ? 22 : 12;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.ellipse(-r * 0.2, -r * 0.32, r * 0.25, r * 0.1, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.restore();
  }

  private drawChromeWalls(ctx: CanvasRenderingContext2D, referenceBackdrop = false) {
    const pal = this.levelConfig.palette;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const allWalls = [...this.baseWalls, ...this.levelConfig.extraWalls].filter((wall) => {
      if (!referenceBackdrop) return true;
      const isOuterSide = (wall.a.x <= 24 && wall.b.x <= 24) || (wall.a.x >= 460 && wall.b.x >= 460);
      const isPlungerDivider = wall.a.x >= 420 && wall.b.x >= 420;
      const isTopCabinetArc = wall.a.y < 190 && wall.b.y < 190;
      const isReferenceInlane = [wall.a, wall.b].every((point) => point.y >= 540 && point.y <= 660)
        && ((wall.a.x <= 145 && wall.b.x <= 145) || (wall.a.x >= 295 && wall.b.x >= 295));
      return !isOuterSide && !isPlungerDivider && !isTopCabinetArc && isReferenceInlane;
    });

    // Tubo inferior de sombra: conserva el relieve incluso sobre la textura de la imagen.
    ctx.strokeStyle = '#070918';
    ctx.lineWidth = 12;
    for (const w of allWalls) {
      ctx.beginPath();
      ctx.moveTo(w.a.x, w.a.y);
      ctx.lineTo(w.b.x, w.b.y);
      ctx.stroke();
    }

    // Cuerpo de acero con degradado vertical, como los raíles de la referencia.
    const chrome = ctx.createLinearGradient(0, 540, 0, 665);
    chrome.addColorStop(0, '#f8fafc');
    chrome.addColorStop(0.18, pal.railChrome);
    chrome.addColorStop(0.6, '#64748b');
    chrome.addColorStop(1, '#1e293b');
    ctx.strokeStyle = chrome;
    ctx.lineWidth = 8;
    for (const w of allWalls) {
      ctx.beginPath();
      ctx.moveTo(w.a.x, w.a.y);
      ctx.lineTo(w.b.x, w.b.y);
      ctx.stroke();
    }

    // Specular highlight
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.8;
    for (const w of allWalls) {
      ctx.beginPath();
      ctx.moveTo(w.a.x - 0.7, w.a.y - 1.3);
      ctx.lineTo(w.b.x - 0.7, w.b.y - 1.3);
      ctx.stroke();
    }

    if (referenceBackdrop) {
      // Remaches discretos: siguen los puntos de unión de las guías visibles.
      ctx.globalAlpha = 0.9;
      for (const w of allWalls) {
        for (const p of [w.a, w.b]) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = '#dbeafe';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.x - 0.6, p.y - 0.6, 0.7, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawPlungerSystem(ctx: CanvasRenderingContext2D) {
    const pal = this.levelConfig.palette;
    const plungerTopY = PLUNGER_HEAD_REST_Y + this.plungerTension * PLUNGER_TRAVEL;
    const tunnelLeft = 424;
    const tunnelWidth = 38;
    const tunnelCenter = tunnelLeft + tunnelWidth / 2;
    const outerTop = 146;
    const outerBottom = 792;
    const innerTop = 176;
    const innerBottom = 776;
    const bevel = (x: number, y: number, width: number, height: number, cut: number) => {
      ctx.beginPath();
      ctx.moveTo(x + cut, y);
      ctx.lineTo(x + width - cut, y);
      ctx.lineTo(x + width, y + cut);
      ctx.lineTo(x + width, y + height - cut);
      ctx.lineTo(x + width - cut, y + height);
      ctx.lineTo(x + cut, y + height);
      ctx.lineTo(x, y + height - cut);
      ctx.lineTo(x, y + cut);
      ctx.closePath();
    };

    ctx.save();
    // Cañón vertical inspirado en la referencia: carcasa facetada, cámara
    // oscura y módulos energéticos magenta/cian. Sigue fuera del paño jugable.
    ctx.shadowColor = pal.primaryNeon;
    ctx.shadowBlur = 18;
    bevel(tunnelLeft - 4, outerTop, tunnelWidth + 8, outerBottom - outerTop, 7);
    ctx.fillStyle = '#030416';
    ctx.fill();
    ctx.shadowBlur = 0;

    const casing = ctx.createLinearGradient(tunnelLeft, 0, tunnelLeft + tunnelWidth, 0);
    casing.addColorStop(0, '#090d28');
    casing.addColorStop(0.13, '#273154');
    casing.addColorStop(0.24, '#8e9bb8');
    casing.addColorStop(0.34, '#121936');
    casing.addColorStop(0.72, '#080d25');
    casing.addColorStop(0.88, '#526485');
    casing.addColorStop(1, '#090d28');
    bevel(tunnelLeft, outerTop + 4, tunnelWidth, outerBottom - outerTop - 8, 6);
    ctx.fillStyle = casing;
    ctx.fill();
    const frame = ctx.createLinearGradient(0, outerTop, 0, outerBottom);
    frame.addColorStop(0, '#00eaff');
    frame.addColorStop(0.3, '#d8e6ff');
    frame.addColorStop(0.58, '#ff2edb');
    frame.addColorStop(1, '#00eaff');
    ctx.strokeStyle = frame;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Facetas laterales, como los bloques angulados de la imagen de referencia.
    ctx.beginPath();
    ctx.moveTo(tunnelLeft + 3, outerTop + 12);
    ctx.lineTo(tunnelLeft + 8, outerTop + 5);
    ctx.lineTo(tunnelLeft + 8, outerBottom - 8);
    ctx.lineTo(tunnelLeft + 3, outerBottom - 16);
    ctx.closePath();
    ctx.fillStyle = '#151d3b';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tunnelLeft + tunnelWidth - 3, outerTop + 12);
    ctx.lineTo(tunnelLeft + tunnelWidth - 8, outerTop + 5);
    ctx.lineTo(tunnelLeft + tunnelWidth - 8, outerBottom - 8);
    ctx.lineTo(tunnelLeft + tunnelWidth - 3, outerBottom - 16);
    ctx.closePath();
    ctx.fillStyle = '#111935';
    ctx.fill();

    const chamber = ctx.createLinearGradient(tunnelLeft + 7, 0, tunnelLeft + tunnelWidth - 7, 0);
    chamber.addColorStop(0, '#03051a');
    chamber.addColorStop(0.5, '#130a31');
    chamber.addColorStop(1, '#020417');
    ctx.save();
    ctx.globalAlpha = PLUNGER_INTERIOR_ALPHA;
    bevel(tunnelLeft + 7, innerTop, tunnelWidth - 14, innerBottom - innerTop, 4);
    ctx.fillStyle = chamber;
    ctx.fill();
    ctx.strokeStyle = '#3e4c87';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();

    // Núcleo segmentado: magenta arriba y cian abajo, con brillo por módulo.
    const segmentCount = 18;
    const segmentGap = 3;
    const segmentHeight = (innerBottom - innerTop - segmentGap * (segmentCount - 1) - 16) / segmentCount;
    ctx.save();
    ctx.globalAlpha = PLUNGER_INTERIOR_ALPHA;
    for (let i = 0; i < segmentCount; i++) {
      const y = innerTop + 8 + i * (segmentHeight + segmentGap);
      const color = i < 10 ? '#d414e9' : '#00d7ef';
      const bright = this.ballInPlunger && (i >= segmentCount - Math.ceil(this.plungerTension * segmentCount));
      const gradient = ctx.createLinearGradient(tunnelLeft + 10, y, tunnelLeft + tunnelWidth - 10, y + segmentHeight);
      gradient.addColorStop(0, bright ? '#fb68ff' : color);
      gradient.addColorStop(0.22, bright ? '#ffb8ff' : '#7240b7');
      gradient.addColorStop(0.52, bright ? '#ffffff' : color);
      gradient.addColorStop(1, '#120b35');
      bevel(tunnelLeft + 10, y, tunnelWidth - 20, segmentHeight, 2);
      ctx.fillStyle = gradient;
      ctx.shadowColor = color;
      ctx.shadowBlur = bright ? 10 : 4;
      ctx.globalAlpha = PLUNGER_INTERIOR_ALPHA;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = bright ? '#f5ffff' : '#394d91';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = bright ? '#ffffff' : '#91a5e8';
      ctx.globalAlpha = PLUNGER_INTERIOR_ALPHA * (bright ? 0.9 : 0.4);
      ctx.fillRect(tunnelLeft + 13, y + 3, tunnelWidth - 26, 2);
      ctx.globalAlpha = PLUNGER_INTERIOR_ALPHA;
    }
    ctx.restore();

    // Raíles laterales de energía y pequeños cortes de luz del cañón.
    for (const [x, color] of [[tunnelLeft + 4, '#00eaff'], [tunnelLeft + tunnelWidth - 4, '#ff2edb']] as const) {
      ctx.beginPath(); ctx.moveTo(x, outerTop + 24); ctx.lineTo(x, outerBottom - 24);
      ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.stroke();
      ctx.shadowBlur = 0;
      for (let y = innerTop + 22; y < innerBottom - 8; y += 86) {
        ctx.beginPath(); ctx.moveTo(x - 1.5, y); ctx.lineTo(x + 1.5, y + 20);
        ctx.strokeStyle = '#e8f7ff'; ctx.globalAlpha = 0.72; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    // Coronas metálicas y ventanas de energía en ambos extremos.
    for (const [y, reverse] of [[outerTop - 2, false], [outerBottom - 16, true]] as const) {
      const cap = ctx.createLinearGradient(tunnelLeft, y, tunnelLeft + tunnelWidth, y);
      cap.addColorStop(0, '#26304c'); cap.addColorStop(0.25, '#e8f4ff'); cap.addColorStop(0.48, '#606f90');
      cap.addColorStop(0.72, '#f7fbff'); cap.addColorStop(1, '#202943');
      bevel(tunnelLeft - 2, y, tunnelWidth + 4, 15, 4);
      ctx.fillStyle = cap; ctx.fill(); ctx.strokeStyle = reverse ? '#ff2edb' : '#00eaff'; ctx.lineWidth = 1.2; ctx.stroke();
      bevel(tunnelLeft + 7, y + 4, tunnelWidth - 14, 6, 2);
      ctx.fillStyle = reverse ? '#00cce8' : '#ff9d1c'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
    }

    // El cabezal sigue moviéndose con la carga del resorte dentro de la cámara.
    const headY = clamp(plungerTopY, innerTop - 5, innerBottom - 13);
    const headGrad = ctx.createLinearGradient(tunnelLeft + 4, headY, tunnelLeft + tunnelWidth - 4, headY);
    headGrad.addColorStop(0, '#52617f'); headGrad.addColorStop(0.35, '#f8fbff'); headGrad.addColorStop(0.58, '#7b8baa'); headGrad.addColorStop(1, '#26314e');
    bevel(tunnelLeft + 4, headY, tunnelWidth - 8, 10, 3);
    ctx.fillStyle = headGrad; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
    if (this.ballInPlunger) {
      ctx.fillStyle = this.plungerTension > 0.7 ? '#ff007f' : pal.primaryNeon;
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
      ctx.fillRect(tunnelLeft + 9, headY + 3, tunnelWidth - 18, 3);
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }

  private drawRampWireform(ctx: CanvasRenderingContext2D, ramp: RampDef, beat: number) {
    const active = this.activeRamp?.id === ramp.id || this.rampFlashTimer > 0;
    const pulse = 0.55 + 0.45 * Math.sin(this.simTime * 6 + beat * 2);
    const trace = () => {
      ctx.beginPath();
      ramp.waypoints.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soportes bajo el tubo: mantienen la rampa separada del tablero y hacen
    // visible su recorrido sin añadir geometría a las colisiones.
    for (let i = 1; i < ramp.waypoints.length - 1; i += 2) {
      const p = ramp.waypoints[i];
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 2);
      ctx.lineTo(p.x, p.y + 18);
      ctx.strokeStyle = '#121a31';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#b7c5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y + 18, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
    }

    // Carril inferior en sombra, como una guía metálica real.
    trace();
    ctx.strokeStyle = 'rgba(0,0,0,0.72)';
    ctx.lineWidth = active ? 17 : 15;
    ctx.stroke();

    // Tubo cromado exterior y cámara translúcida de color.
    trace();
    ctx.strokeStyle = '#cbd5e1';
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = active ? 12 : 10;
    ctx.stroke();

    trace();
    const tube = ctx.createLinearGradient(0, ramp.waypoints[0].y, 0, ramp.waypoints[ramp.waypoints.length - 1].y);
    tube.addColorStop(0, active ? '#bffcff' : ramp.color);
    tube.addColorStop(0.18, ramp.color);
    tube.addColorStop(0.75, active ? '#ffffff' : ramp.color);
    tube.addColorStop(1, '#1b2450');
    ctx.strokeStyle = tube;
    ctx.globalAlpha = active ? 0.98 : 0.84;
    ctx.lineWidth = active ? 9 : 7;
    ctx.shadowColor = ramp.color;
    ctx.shadowBlur = active ? 23 : 12;
    ctx.stroke();

    trace();
    ctx.strokeStyle = '#f8fafc';
    ctx.globalAlpha = active ? 0.76 : 0.42;
    ctx.lineWidth = 1.5;
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Luz que recorre la rampa y hace evidente su sentido de juego.
    const routePhase = (this.simTime * 0.32 + (ramp.id.length % 5) * 0.11) % 1;
    const routePos = routePhase * (ramp.waypoints.length - 1);
    const routeIndex = Math.floor(routePos);
    const routeNext = ramp.waypoints[Math.min(ramp.waypoints.length - 1, routeIndex + 1)];
    const routeCurrent = ramp.waypoints[routeIndex];
    const routeAmount = routePos - routeIndex;
    const routeX = routeCurrent.x + (routeNext.x - routeCurrent.x) * routeAmount;
    const routeY = routeCurrent.y + (routeNext.y - routeCurrent.y) * routeAmount;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(routeX, routeY, active ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = ramp.color;
    ctx.shadowBlur = 16;
    ctx.fill();

    // Ramp Entry Chevron Arrow
    ctx.fillStyle = ramp.color;
    ctx.globalAlpha = pulse;
    ctx.shadowColor = ramp.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(ramp.entryX, ramp.entryY - 12);
    ctx.lineTo(ramp.entryX - 10, ramp.entryY + 8);
    ctx.lineTo(ramp.entryX, ramp.entryY + 2);
    ctx.lineTo(ramp.entryX + 10, ramp.entryY + 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawSafetyLights(ctx: CanvasRenderingContext2D, beat: number) {
    void ctx;
    void beat;
  }

  private drawTrapGates(ctx: CanvasRenderingContext2D, beat: number) {
    const pal = this.levelConfig.palette;
    for (const gate of this.trapGates) {
      const { closed, warning, closeAmount } = this.getTrapGatePhase(gate);
      const segment = this.getTrapGateSegment(gate, closeAmount);
      const midX = (segment.a.x + segment.b.x) * 0.5;
      const midY = (segment.a.y + segment.b.y) * 0.5;
      const blinkOff = warning && Math.floor(this.simTime * 14) % 2 === 0;

      ctx.save();

      // When trap is open, show crimson hazard mouth and downward warning chevron
      if (!closed) {
        const dangerPulse = 0.45 + 0.45 * Math.sin(this.simTime * 10);
        ctx.fillStyle = `rgba(255, 0, 90, ${0.22 * dangerPulse})`;
        ctx.beginPath();
        ctx.arc(midX, midY + 12, 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ff2a85';
        ctx.globalAlpha = 0.55 + 0.35 * dangerPulse;
        ctx.font = 'bold 10px Orbitron, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▼', midX, midY + 12);
        ctx.globalAlpha = 1;
      }

      // Dashed track indicating gate path
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.moveTo(gate.a.x, gate.a.y);
      ctx.lineTo(gate.b.x, gate.b.y);
      ctx.strokeStyle = closed ? 'rgba(255,255,255,0.22)' : 'rgba(255, 42, 133, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);

      // Compuerta emergente: dos soportes suben desde la mesa y elevan el
      // travesaño luminoso para bloquear el canal.
      if (closeAmount > 0.02) {
        const barColor =
          gate.hitFlash > 0.1
            ? '#ffffff'
            : blinkOff
              ? pal.accentGold
              : pal.primaryNeon;

        ctx.lineCap = 'round';
        ctx.strokeStyle = barColor;
        ctx.shadowColor = barColor;
        ctx.shadowBlur = gate.hitFlash > 0.1 ? 22 : 12 + beat * 6;
        ctx.lineWidth = 6;

        ctx.strokeStyle = '#d9e7ff';
        ctx.shadowColor = barColor;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(gate.a.x, gate.a.y + 2);
        ctx.lineTo(segment.a.x, segment.a.y);
        ctx.moveTo(gate.b.x, gate.b.y + 2);
        ctx.lineTo(segment.b.x, segment.b.y);
        ctx.stroke();

        ctx.strokeStyle = barColor;
        ctx.shadowColor = barColor;
        ctx.shadowBlur = gate.hitFlash > 0.1 ? 22 : 12 + beat * 6;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(segment.a.x, segment.a.y);
        ctx.lineTo(segment.b.x, segment.b.y);
        ctx.stroke();

        // Crisp white inner core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(segment.a.x, segment.a.y);
        ctx.lineTo(segment.b.x, segment.b.y);
        ctx.stroke();
      }

      // Anchor hinges / status LEDs
      const ledColor = closed ? (blinkOff ? pal.accentGold : pal.primaryNeon) : '#ff2a85';
      for (const pt of [gate.a, gate.b]) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#cbd5e1';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = ledColor;
        ctx.shadowColor = ledColor;
        ctx.shadowBlur = 8;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawFlipper(ctx: CanvasRenderingContext2D, f: FlipperState) {
    const pal = this.levelConfig.palette;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);

    // 3D Warm Amber-Orange Under-Glow Layer (matching reference image!)
    ctx.save();
    ctx.translate(0, 5);
    ctx.beginPath();
    ctx.arc(0, 0, f.baseRadius, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(f.length, 0, f.tipRadius, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.fillStyle = pal.flipperGlow;
    ctx.shadowColor = pal.flipperGlow;
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.restore();

    // Glowing Cyan/Neon Top Body
    ctx.beginPath();
    ctx.arc(0, 0, f.baseRadius, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(f.length, 0, f.tipRadius, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, -f.baseRadius, f.length, f.baseRadius);
    grad.addColorStop(0, '#a5f3fc');
    grad.addColorStop(0.45, pal.flipperTop);
    grad.addColorStop(1, '#0891b2');
    ctx.fillStyle = grad;
    ctx.shadowColor = pal.flipperTop;
    ctx.shadowBlur = 16;
    ctx.fill();

    // Specular edge
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Metallic Pivot Cap
    ctx.beginPath();
    ctx.arc(0, 0, f.baseRadius * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, f.baseRadius * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();

    ctx.restore();
  }

  private drawBallAndTrail(ctx: CanvasRenderingContext2D) {
    // Blazing Pink-Orange-White Comet Trail (matching reference image!)
    if (this.ballTrail.length > 1) {
      ctx.save();
      for (let i = this.ballTrail.length - 1; i >= 1; i--) {
        const p1 = this.ballTrail[i];
        const p0 = this.ballTrail[i - 1];
        const ratio = 1 - i / this.ballTrail.length;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p0.x, p0.y);
        ctx.lineCap = 'round';
        ctx.lineWidth = BALL_RADIUS * 1.85 * ratio;
        const hueColor =
          ratio > 0.72 ? '#ffffff' : ratio > 0.42 ? '#ff8a00' : '#ff1e8a';
        ctx.strokeStyle = hueColor;
        ctx.globalAlpha = ratio * BALL_TRAIL_OPACITY;
        ctx.shadowColor = '#ff5e00';
        ctx.shadowBlur = 14 * ratio;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Glossy Chrome Steel Pinball
    ctx.save();
    const scale = BALL_VISUAL_SCALE * (this.activeRamp ? 1.12 : 1) * this.mechanisms.ballScale;
    ctx.translate(this.ballX, this.ballY);
    ctx.scale(scale, scale);

    // Drop shadow when elevated on ramp
    if (this.activeRamp) {
      ctx.beginPath();
      ctx.arc(5, 10, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
    }

    const ballGrad = ctx.createRadialGradient(-3.5, -4, 1.5, 0, 0, BALL_RADIUS);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.35, '#e2e8f0');
    ballGrad.addColorStop(0.75, '#64748b');
    ballGrad.addColorStop(1, '#1e293b');

    ctx.beginPath();
    ctx.arc(0, 0, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = ballGrad;
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.restore();
  }

  private drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number, color: string) {
    const trace = (offsetY: number) => {
      let rot = (Math.PI / 2) * 3;
      const step = Math.PI / spikes;
      ctx.beginPath();
      ctx.moveTo(cx, cy - outerR + offsetY);
      for (let i = 0; i < spikes; i++) {
        ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR + offsetY);
        rot += step;
        ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR + offsetY);
        rot += step;
      }
      ctx.closePath();
    };

    ctx.save();
    // Extrusión oscura y borde naranja: la estrella deja de parecer un simple
    // polígono plano cuando se ve sobre las piezas magenta de la mesa.
    trace(4);
    ctx.fillStyle = '#572019';
    ctx.strokeStyle = '#ff7a00';
    ctx.lineWidth = Math.max(1.5, outerR * 0.13);
    ctx.fill();
    ctx.stroke();

    trace(0);
    const starGrad = ctx.createLinearGradient(cx, cy - outerR, cx, cy + outerR);
    starGrad.addColorStop(0, '#fffbd1');
    starGrad.addColorStop(0.24, color);
    starGrad.addColorStop(0.72, '#ff9d00');
    starGrad.addColorStop(1, '#9a2800');
    ctx.fillStyle = starGrad;
    ctx.shadowColor = color;
    ctx.shadowBlur = outerR > 8 ? 12 : 7;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff7c2';
    ctx.lineWidth = Math.max(1, outerR * 0.08);
    ctx.stroke();

    // Reflejo especular corto, coherente con los bumpers abombados.
    ctx.beginPath();
    ctx.ellipse(cx - outerR * 0.22, cy - outerR * 0.3, outerR * 0.2, outerR * 0.07, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fill();
    ctx.restore();
  }
}


