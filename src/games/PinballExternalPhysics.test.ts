import assert from 'node:assert/strict';
import test from 'node:test';
import { BALL_RADIUS, LEVELS, PLUNGER_BALL_REST_Y, PLUNGER_SPRING_BASE_Y, PLUNGER_X } from './PinballExternalLevels';
import { PinballSimulation } from './PinballExternalPhysics';
import type { RampDef } from './PinballExternalLevels';
import type { PinballMechanisms } from './PinballMechanisms';

// Acceso limitado al estado para situar una bola ante una pieza real del motor.
type Fixture = {
  ballX: number; ballY: number; ballVx: number; ballVy: number;
  ballInPlunger: boolean; totalScore: number; activeRamp: RampDef | null;
  ballPlayTime: number; survivalBonusAwarded: boolean;
  launchProgress: number | null; bumperFlashes: Record<string, number>;
  shieldFlash: number;
  mechanisms: PinballMechanisms;
  balls: number; bonusBallsEarned: number; levelIndex: number; ended: boolean;
  plungerTension: number;
  plungerSpringBounce: number;
  trapGates: Array<{
    kind: 'left' | 'right' | 'center';
    a: { x: number; y: number };
    b: { x: number; y: number };
    cycleDuration: number;
    closedDuration: number;
    phaseOffset: number;
  }>;
  getTrapGatePhase(gate: Fixture['trapGates'][number]): { closed: boolean; warning: boolean; closeAmount: number };
  shakeMag: number;
  leftFlipper: { angle: number };
  setPlungerHeld(held: boolean): void;
  startNewCampaign(): void;
  nudge(dirX: number, dirY: number): void;
  addScore(points: number, x: number, y: number, label?: string, color?: string,
    isComboEligible?: boolean, hitKey?: string): void;
  stepPhysicsSubstep(dt: number): void;
};
function simulation() {
  const engine = new PinballSimulation({ onHudUpdate() {}, onLevelCleared() {},
    onAllLevelsCompleted() {}, onGameOver() {} });
  engine.startNewCampaign();
  return { engine, state: engine as unknown as Fixture };
}

test('el lanzador es exterior y entra al paño mediante una trayectoria continua', () => {
  const { engine, state } = simulation();
  assert.equal(state.ballX, PLUNGER_X);
  assert.ok(state.ballX > 480);
  engine.setPlungerHeld(true);
  for (let i = 0; i < 45; i++) engine.step(1 / 120);
  engine.setPlungerHeld(false);
  let curvedEntry = false;
  let entered = false;
  let previous = { x: state.ballX, y: state.ballY };
  for (let i = 0; i < 480; i++) {
    engine.step(1 / 240);
    curvedEntry ||= state.launchProgress !== null;
    const distance = Math.hypot(state.ballX - previous.x, state.ballY - previous.y);
    assert.ok(distance < 25, `salto de ${distance.toFixed(1)} px en el lanzador`);
    previous = { x: state.ballX, y: state.ballY };
    if (curvedEntry && state.launchProgress === null) {
      entered = state.ballX < 480;
      assert.ok(state.ballVx < -250 && state.ballVy > 450, 'la salida debe seguir recta por la tangente');
      break;
    }
  }
  assert.ok(curvedEntry && entered);
});

test('la física de la bola mantiene un desplazamiento fluido sin saltos', () => {
  const { engine, state } = simulation();
  engine.setPlungerHeld(true);
  for (let i = 0; i < 60; i++) engine.step(1 / 120);
  engine.setPlungerHeld(false);

  let previous = { x: state.ballX, y: state.ballY };
  let maxStep = 0;
  let travelled = 0;
  let movingSamples = 0;
  for (let i = 0; i < 180 && !state.ballInPlunger; i++) {
    engine.step(1 / 120);
    const step = Math.hypot(state.ballX - previous.x, state.ballY - previous.y);
    maxStep = Math.max(maxStep, step);
    travelled += step;
    if (step > 0.02) movingSamples += 1;
    previous = { x: state.ballX, y: state.ballY };
  }
  assert.ok(movingSamples > 90, 'la bola deja de actualizarse durante el recorrido');
  assert.ok(maxStep < 28, `salto físico excesivo de ${maxStep.toFixed(1)} px`);
  assert.ok(travelled > 300, 'la bola no recorre suficiente mesa');
});

test('la carga del resorte se comprime y aumenta la velocidad de lanzamiento', () => {
  const { engine, state } = simulation();
  assert.equal(state.ballY, PLUNGER_BALL_REST_Y);

  engine.setPlungerHeld(true);
  for (let i = 0; i < 12; i++) engine.step(1 / 120);
  const shortCharge = state.plungerTension;
  engine.setPlungerHeld(false);
  const shortLaunchSpeed = Math.abs(state.ballVy);

  engine.startNewCampaign();
  engine.setPlungerHeld(true);
  for (let i = 0; i < 120; i++) engine.step(1 / 120);
  assert.equal(state.plungerTension, 1);
  assert.ok(state.ballY > PLUNGER_BALL_REST_Y);
  engine.setPlungerHeld(false);

  assert.ok(shortCharge > 0 && shortCharge < 1);
  assert.ok(Math.abs(state.ballVy) > shortLaunchSpeed);
});

test('las compuertas laterales emergen para bloquear y bajan para abrir el canal de pérdida', () => {
  const { engine, state } = simulation();
  const leftGate = state.trapGates.find((gate) => gate.kind === 'left');
  const rightGate = state.trapGates.find((gate) => gate.kind === 'right');
  assert.ok(leftGate && rightGate);
  assert.equal(leftGate.a.y, 602);
  assert.equal(rightGate.a.y, 602);

  for (let i = 0; i < 8; i++) engine.step(0.05);
  const raised = state.getTrapGatePhase(leftGate);
  assert.equal(raised.closed, true);
  assert.ok(raised.closeAmount > 0.9, 'la compuerta no sube por completo');

  for (let i = 0; i < 110; i++) engine.step(0.05);
  const lowered = state.getTrapGatePhase(leftGate);
  assert.equal(lowered.closed, false);
  assert.ok(lowered.closeAmount < 0.05, 'la compuerta no baja para abrir el canal');
});

test('una salida insuficiente rebota en el resorte y queda lista para relanzar', () => {
  const { engine, state } = simulation();
  state.ballInPlunger = false;
  state.ballX = PLUNGER_X;
  state.ballY = PLUNGER_SPRING_BASE_Y - BALL_RADIUS - 1;
  state.ballVx = 0;
  state.ballVy = 300;
  const ballsBefore = state.balls;
  state.stepPhysicsSubstep(0);
  assert.equal(state.balls, ballsBefore);
  assert.ok(state.plungerSpringBounce > 0);
  for (let i = 0; i < 30; i++) engine.step(1 / 120);
  assert.equal(state.ballInPlunger, true);
  assert.equal(state.ballY, PLUNGER_BALL_REST_Y);
  engine.setPlungerHeld(true);
  for (let i = 0; i < 60; i++) engine.step(1 / 120);
  engine.setPlungerHeld(false);
  assert.equal(state.ballInPlunger, false);
  assert.ok(state.ballVy < 0);
});

test('Impulso aplica temblor visual y cambia la trayectoria de la bola', () => {
  const { engine, state } = simulation();
  state.ballInPlunger = false;
  state.ballX = 240; state.ballY = 400; state.ballVy = 300;
  engine.nudge(0, -1);
  assert.ok(state.shakeMag > 0);
  assert.equal(state.ballVy, 180);
});

test('el primer toque mueve la paleta sin retardo pesado', () => {
  const { engine, state } = simulation();
  state.ballInPlunger = false;
  state.ballX = 240;
  state.ballY = 500;
  state.ballVy = 120;
  const restAngle = state.leftFlipper.angle;
  engine.setLeftFlipper(true);
  engine.step(1 / 120);
  assert.ok(restAngle - state.leftFlipper.angle > 0.35);
});

test('el portal del nivel cuatro funciona en el motor completo y se detiene durante la pausa', () => {
  const { engine, state } = simulation();
  engine.advanceToNextLevel(4);
  state.ballInPlunger = false; state.ballX = 173; state.ballY = 515;
  state.ballVx = 0; state.ballVy = 0;
  state.stepPhysicsSubstep(0);
  assert.ok(state.mechanisms.isTransporting);
  const time = state.mechanisms.time;
  engine.setPaused(true); engine.step(0.05);
  assert.equal(state.mechanisms.time, time);
  assert.equal(state.ballX, 173);
  engine.setPaused(false);
  for (let i = 0; i < 120; i++) engine.step(1 / 240);
  assert.ok(!state.mechanisms.isTransporting);
  assert.ok(state.ballX > 280 && state.ballY < 515 && state.ballVy < 0);
  engine.startNewCampaign();
  assert.deepEqual(state.mechanisms.definitions, []);
  assert.equal(state.ballX, PLUNGER_X);
});

test('el cambio automático de nivel sustituye los mecanismos de la mesa', () => {
  const { engine, state } = simulation();
  engine.advanceToNextLevel(3);
  state.totalScore = LEVELS[2].targetScore - 100;
  state.ballInPlunger = false;
  state.ballX = 183; state.ballY = 185 + (26 + BALL_RADIUS - 1) * 0.76;
  state.ballVx = 0; state.ballVy = -120;
  state.stepPhysicsSubstep(0);
  assert.deepEqual(state.mechanisms.definitions.map((d) => d.kind), ['portal', 'portal', 'rotor', 'capacitor', 'pulseGate', 'comet']);
});

test('los cuerpos abombados y el pulsador naranja puntúan y rebotan en todos los niveles', () => {
  for (const level of LEVELS) {
    for (const bumper of level.bumpers) {
      const { engine, state } = simulation();
      engine.advanceToNextLevel(level.level);
      state.ballInPlunger = false;
      const yScale = bumper.collisionY ?? 1;
      state.ballX = bumper.x;
      state.ballY = bumper.y + (bumper.radius + BALL_RADIUS - 1) * yScale;
      state.ballVx = 0; state.ballVy = -40;
      state.stepPhysicsSubstep(0);
      assert.ok(state.totalScore > 0, `${level.level}/${bumper.id}: sin puntos`);
      assert.ok(state.bumperFlashes[bumper.id] > 0);
      const separation = Math.hypot(state.ballX - bumper.x, (state.ballY - bumper.y) / yScale);
      assert.ok(separation >= bumper.radius + BALL_RADIUS);
      assert.ok(state.ballVy > 0, 'la bola debe rebotar fuera de la pieza');
    }
  }
});

test('la bola abandona el primer bumper y no queda atrapada en el contacto', () => {
  const { engine, state } = simulation();
  const bumper = LEVELS[0].bumpers[1];
  const yScale = bumper.collisionY ?? 1;
  state.ballInPlunger = false;
  state.ballX = bumper.x;
  state.ballY = bumper.y + (bumper.radius + BALL_RADIUS - 1) * yScale;
  state.ballVx = 0;
  state.ballVy = -420;
  engine.step(1 / 120);
  for (let i = 0; i < 18; i++) engine.step(1 / 120);
  const distance = Math.hypot(state.ballX - bumper.x, (state.ballY - bumper.y) / yScale);
  assert.ok(distance > bumper.radius + BALL_RADIUS + 8, 'la bola sigue dentro del bumper');
  assert.ok(Math.hypot(state.ballVx, state.ballVy) > 180, 'la bola perdió su impulso de salida');
});

test('cada impacto base paga entre 1.000 y 10.000 puntos sin depender de la racha', () => {
  for (const level of LEVELS) {
    const { engine, state } = simulation();
    engine.advanceToNextLevel(level.level);
    for (let hit = 0; hit < 60; hit++) {
      const before = state.totalScore;
      state.addScore(1500, 240, 400);
      assert.equal(state.totalScore - before, 1500);
    }
    for (const points of [0, 50, 999, 1_000, 10_000, 900_000]) {
      const before = state.totalScore;
      state.addScore(points, 240, 400);
      assert.equal(state.totalScore - before, Math.max(1_000, Math.min(10_000, points)));
    }
  }
});

test('las metas acumuladas son 500.000, 1,5 y 2,5 millones, y la victoria llega a los 5 millones', () => {
  let finalScore = 0;
  let lastHudScore = 0;
  const transitions: number[] = [];
  const engine = new PinballSimulation({
    onHudUpdate(hud) { lastHudScore = hud.totalScore; },
    onLevelCleared(_completed, next) { transitions.push(next); },
    onAllLevelsCompleted(score) { finalScore = score; }, onGameOver() {},
  });
  engine.startNewCampaign();
  const state = engine as unknown as Fixture;
  assert.deepEqual(LEVELS.map((level) => level.targetScore), [500_000, 1_500_000, 2_500_000, 5_000_000]);
  const startingBalls = state.balls;
  for (const [index, threshold] of [500_000, 1_500_000, 2_500_000].entries()) {
    state.totalScore = threshold - 2_000;
    state.addScore(1_000, 240, 400);
    assert.equal(state.levelIndex, index, 'no adelanta el nivel antes del umbral');
    state.totalScore = threshold - 1_000;
    state.addScore(1_000, 240, 400);
    assert.equal(state.totalScore, threshold);
    assert.equal(state.levelIndex, index + 1);
    assert.equal(state.balls, startingBalls + index + 1);
  }
  state.totalScore = 5_000_000 - 1_000;
  state.addScore(1_000, 240, 400);
  assert.equal(finalScore, 5_000_000);
  assert.equal(lastHudScore, 5_000_000);
  assert.equal(state.bonusBallsEarned, 3);
  assert.equal(state.balls, startingBalls + 3);
  assert.equal(state.ended, true);
  assert.deepEqual(transitions, [2, 3, 4]);
  state.addScore(10_000, 240, 400);
  assert.equal(state.totalScore, 5_000_000, 'la partida terminada no sigue sumando');
});

test('repetir el mismo blanco activa doble, sirena y bono de racha', () => {
  const { state } = simulation();
  const hit = (key: string) => state.addScore(1_000, 240, 400, 'BLANCO', '#fff', true, key);
  hit('target-test');
  const afterFirst = state.totalScore;
  hit('target-test');
  assert.equal(state.totalScore - afterFirst, 2_000, 'el segundo toque dentro de 5 segundos paga doble');
  const beforeThird = state.totalScore;
  hit('target-test');
  assert.equal(state.totalScore - beforeThird, 52_000, 'el tercer toque dentro de 8 segundos paga el bono');
});

test('la bola que supera 30 segundos en mesa recibe el bono de supervivencia', () => {
  const { engine, state } = simulation();
  state.ballInPlunger = false;
  state.ballX = 240; state.ballY = 400; state.ballVx = 0; state.ballVy = 0;
  state.ballPlayTime = 29.99;
  engine.step(0.02);
  assert.equal(state.survivalBonusAwarded, true);
  assert.ok(state.totalScore >= 10_000, 'el bono de supervivencia debe sumarse aunque el paso active otro contacto');
});

test('el panel hexagonal rebota, se ilumina y puntúa una vez por impacto', () => {
  const { state } = simulation();
  state.ballInPlunger = false;
  const position = { x: 126, y: 296 };
  state.ballX = position.x; state.ballY = position.y;
  state.ballVx = -200; state.ballVy = 0;
  state.stepPhysicsSubstep(0);
  assert.ok(state.shieldFlash > 0);
  assert.ok(state.totalScore > 0);
  assert.ok(state.ballVx > 0);
  const score = state.totalScore;
  state.ballX = position.x; state.ballY = position.y;
  state.ballVx = -200; state.ballVy = 0;
  state.stepPhysicsSubstep(0);
  assert.equal(state.totalScore, score, 'el contacto sostenido no debe sumar cada fotograma');
});

test('las dos rampas y el carril lateral capturan la bola y siguen sus recorridos completos', () => {
  for (const ramp of LEVELS[0].ramps) {
    const { engine, state } = simulation();
    state.ballInPlunger = false;
    state.ballX = ramp.entryX;
    state.ballY = ramp.entryY + 2;
    state.ballVx = 0; state.ballVy = -250;
    state.stepPhysicsSubstep(0);
    assert.equal(state.activeRamp?.id, ramp.id);
    let previous = { x: state.ballX, y: state.ballY };
    for (let i = 0; i < 300 && state.activeRamp; i++) {
      engine.step(1 / 240);
      assert.ok(Math.hypot(state.ballX - previous.x, state.ballY - previous.y) < 22, 'salto en la rampa');
      previous = { x: state.ballX, y: state.ballY };
    }
    assert.equal(state.activeRamp, null);
    const end = ramp.waypoints[ramp.waypoints.length - 1];
    assert.ok(Math.hypot(state.ballX - end.x, state.ballY - end.y) < 1);
    assert.ok(state.ballVy > 0);
  }
});
