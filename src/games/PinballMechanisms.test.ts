import assert from 'node:assert/strict';
import test from 'node:test';
import { PinballMechanisms, levelMechanisms, mechanismPose, type MechanismBall } from './PinballMechanisms';

const ball = (x: number, y: number, vx = 0, vy = -250): MechanismBall => ({ x, y, vx, vy });
function engine(level: number) {
  const instance = new PinballMechanisms(); instance.configure(levelMechanisms(level)); return instance;
}

test('cada nivel nuevo introduce mecanismos distintos sin modificar la primera mesa', () => {
  assert.deepEqual(levelMechanisms(1), []);
  assert.deepEqual(levelMechanisms(2).map((d) => d.kind), ['gate', 'comet']);
  assert.deepEqual(levelMechanisms(3).map((d) => d.kind), ['rotor', 'comet', 'gate']);
  assert.deepEqual(levelMechanisms(4).map((d) => d.kind), ['portal', 'portal', 'rotor', 'capacitor', 'pulseGate', 'comet']);
  assert.deepEqual(levelMechanisms(5).map((d) => d.kind), ['rotor', 'capacitor', 'pulseGate']);
});

test('los recorridos dejan márgenes laterales y no invaden las paletas ni el reactor', () => {
  for (let level = 2; level <= 5; level++) {
    for (const def of levelMechanisms(level)) {
      for (let t = 0; t <= 15; t += 0.05) {
        const pose = mechanismPose(def, t);
        const extentX = def.kind === 'gate' || def.kind === 'pulseGate'
          ? def.width / 2 + pose.open * def.width * 0.36 : def.radius;
        assert.ok(pose.x - extentX > 80 && pose.x + extentX < 400, `${def.id}: borde lateral`);
        assert.ok(pose.y + def.radius * 0.78 < 610, `${def.id}: zona de paletas`);
        const clearance = Math.hypot((pose.x - 240) / 76, (pose.y - 389) / (76 * 0.78));
        assert.ok(clearance > 1.5, `${def.id}: reactor invadido`);
      }
    }
  }
});

test('la barrera móvil rebota en su posición actual y no en el centro antiguo', () => {
  const instance = engine(2);
  const gate = instance.definitions.find((d) => d.kind === 'gate')!;
  instance.tick(Math.PI / 2 / gate.speed);
  const pose = mechanismPose(gate, instance.time);
  const movingBall = ball(pose.x, pose.y + gate.height / 2 + 5);
  assert.ok(instance.collide(movingBall).some((hit) => hit.id === gate.id));
  assert.ok(movingBall.vy > 0);
  const oldCenter = ball(gate.x - 20, gate.y + 9);
  assert.ok(!instance.collide(oldCenter).some((hit) => hit.id === gate.id));
});

test('la turbina conserva el centro pero cambia de contacto al girar', () => {
  const instance = engine(3);
  const rotor = instance.definitions.find((d) => d.kind === 'rotor')!;
  const onBlade = ball(rotor.x + rotor.radius - 1, rotor.y, -120, 0);
  assert.ok(instance.collide(onBlade).some((hit) => hit.id === rotor.id));
  instance.tick(Math.PI / 3 / rotor.speed);
  const betweenBlades = ball(rotor.x + rotor.radius - 1, rotor.y, -120, 0);
  assert.ok(!instance.collide(betweenBlades).some((hit) => hit.id === rotor.id));
});

test('el portal oculta y traslada una bola, la expulsa hacia arriba y evita recapturas', () => {
  const instance = engine(4);
  const left = instance.definitions.find((d) => d.id === 'portal-left')!;
  const right = instance.definitions.find((d) => d.id === 'portal-right')!;
  const movingBall = ball(left.x, left.y);
  assert.equal(instance.collide(movingBall)[0]?.label, '¡PORTAL!');
  assert.ok(instance.isTransporting);
  instance.tick(0.23); instance.advanceTransport(movingBall);
  assert.ok(instance.ballScale < 0.05 && movingBall.x === left.x);
  instance.tick(0.02); instance.advanceTransport(movingBall);
  assert.ok(instance.ballScale < 0.05 && movingBall.x === right.x);
  instance.tick(0.24); instance.advanceTransport(movingBall);
  assert.ok(!instance.isTransporting && movingBall.vy < 0 && movingBall.y < right.y);
  assert.equal(instance.ballScale, 1);
  movingBall.x = right.x; movingBall.y = right.y;
  assert.ok(!instance.collide(movingBall).some((hit) => hit.kind === 'portal'));
});

test('el núcleo exige tres impactos independientes y reinicia sus tres luces tras el bono', () => {
  const instance = engine(5);
  const core = instance.definitions.find((d) => d.kind === 'capacitor')!;
  const strike = () => instance.collide(ball(core.x, core.y + (core.radius + 5) * 0.78));
  assert.equal(strike()[0]?.label, 'NÚCLEO 1/3');
  assert.equal(strike().length, 0, 'un contacto sostenido no puede recargarlo tres veces');
  instance.tick(0.3);
  assert.equal(strike()[0]?.label, 'NÚCLEO 2/3');
  instance.tick(0.3);
  const bonus = strike()[0];
  assert.equal(bonus?.label, '¡NÚCLEO CARGADO!'); assert.equal(bonus?.points, 10000);
  assert.equal(instance.state(core.id).charge, 3);
  instance.tick(1.4); assert.equal(instance.state(core.id).charge, 0);
});

test('la compuerta temporizada permite atravesar el centro abierto y rebota al cerrarse', () => {
  const instance = engine(5);
  const gate = instance.definitions.find((d) => d.kind === 'pulseGate')!;
  assert.ok(instance.collide(ball(gate.x, gate.y + 10)).some((hit) => hit.id === gate.id));
  instance.tick(gate.speed * 0.5);
  assert.ok(mechanismPose(gate, instance.time).warning);
  instance.tick(gate.speed * 0.3);
  assert.equal(mechanismPose(gate, instance.time).open, 1);
  assert.ok(!instance.collide(ball(gate.x, gate.y + 10)).some((hit) => hit.id === gate.id));
  instance.configure(levelMechanisms(1));
  assert.deepEqual(instance.definitions, []); assert.ok(!instance.isTransporting);
});
