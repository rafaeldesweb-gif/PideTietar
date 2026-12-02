import { PINBALL_POINTS } from '../../shared/gameScoreRules.js';

export type MechanismKind = 'gate' | 'rotor' | 'portal' | 'capacitor' | 'comet' | 'pulseGate';
export interface MechanismDef {
  id: string; kind: MechanismKind; x: number; y: number;
  radius: number; width: number; height: number;
  travelX: number; travelY: number; speed: number; phase: number;
  points: number; color: string; pairId?: string;
}
export interface MechanismBall { x: number; y: number; vx: number; vy: number; }
export interface MechanismState { flash: number; cooldown: number; charge: number; }
export interface MechanismHit { id: string; kind: MechanismKind; points: number; label: string; color: string; }
export interface MechanismPose { x: number; y: number; angle: number; open: number; warning: boolean; }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Una única pose determina dónde se dibuja y dónde colisiona cada mecanismo. */
export function mechanismPose(def: MechanismDef, time: number): MechanismPose {
  const phase = time * def.speed + def.phase;
  let open = 0;
  let warning = false;
  if (def.kind === 'pulseGate') {
    const cycle = ((time / def.speed + def.phase) % 1 + 1) % 1;
    warning = cycle > 0.45 && cycle < 0.58;
    if (cycle >= 0.58 && cycle < 0.7) open = (cycle - 0.58) / 0.12;
    else if (cycle >= 0.7 && cycle < 0.9) open = 1;
    else if (cycle >= 0.9) open = (1 - cycle) / 0.1;
  }
  return { x: def.x + Math.sin(phase) * def.travelX,
    y: def.y + Math.cos(phase) * def.travelY,
    angle: def.kind === 'rotor' ? phase : 0, open, warning };
}

export function levelMechanisms(level: number): MechanismDef[] {
  const make = (id: string, kind: MechanismKind, x: number, y: number, config: Partial<MechanismDef> = {}): MechanismDef => ({
    id, kind, x, y, radius: 16, width: 40, height: 12, travelX: 0, travelY: 0,
    speed: 1.4, phase: 0, points: PINBALL_POINTS[kind], color: '#00eaff', ...config,
  });
  if (level === 2) return [
    make('gate-2', 'gate', 240, 575, { width: 64, height: 14, travelX: 48, speed: 1.45 }),
    make('comet-2', 'comet', 240, 505, { radius: 14, travelX: 50, travelY: 5, speed: 1.15, color: '#ed35ff' }),
  ];
  if (level === 3) return [
    make('rotor-3', 'rotor', 240, 510, { radius: 29, width: 9, speed: 1.9, color: '#00f5ff' }),
    make('comet-3', 'comet', 240, 575, { radius: 14, travelX: 75, travelY: 4, speed: 1.85, points: 5_200, color: '#ff71ff' }),
    make('gate-3', 'gate', 170, 520, { width: 48, height: 13, travelX: 30, speed: 2.15, points: 4_000, color: '#ff6a00' }),
  ];
  if (level === 4) return [
    make('portal-left', 'portal', 173, 515, { radius: 17, pairId: 'portal-right', color: '#c83cff' }),
    make('portal-right', 'portal', 307, 515, { radius: 17, pairId: 'portal-left', color: '#00eaff' }),
    make('rotor-final', 'rotor', 243, 285, { radius: 18, width: 7, speed: -3.1 }),
    make('capacitor-final', 'capacitor', 240, 530, { radius: 25, color: '#ff32df' }),
    make('pulse-final', 'pulseGate', 240, 574, { width: 68, height: 12, speed: 3.2, points: 8_000, color: '#ff32df' }),
    make('comet-final', 'comet', 120, 465, { radius: 13, travelX: 24, travelY: 6, speed: 2.1, points: 5_500, color: '#ffd000' }),
  ];
  if (level === 5) return [
    make('rotor-5', 'rotor', 243, 285, { radius: 18, width: 7, speed: -3.1 }),
    make('capacitor-5', 'capacitor', 240, 530, { radius: 25, color: '#ff32df' }),
    make('pulse-5', 'pulseGate', 240, 574, { width: 68, height: 12, speed: 3.2, color: '#ff32df' }),
  ];
  return [];
}

/** Física de las piezas nuevas, aislada del audio, el canvas y la sesión. */
export class PinballMechanisms {
  public definitions: MechanismDef[] = [];
  public time = 0;
  private states = new Map<string, MechanismState>();
  private transit: { from: MechanismDef; to: MechanismDef; time: number } | null = null;
  constructor(private readonly ballRadius = 7) {}

  public configure(definitions: MechanismDef[]) {
    this.definitions = definitions;
    this.time = 0;
    this.states = new Map(definitions.map((def) => [def.id, { flash: 0, cooldown: 0, charge: 0 }]));
    this.transit = null;
  }
  public state(id: string): Readonly<MechanismState> {
    return this.states.get(id) ?? { flash: 0, cooldown: 0, charge: 0 };
  }
  public get isTransporting() { return this.transit !== null; }
  public get ballScale() {
    if (!this.transit) return 1;
    const phase = clamp(this.transit.time / 0.48, 0, 1);
    return phase < 0.5 ? 1 - phase * 2 : (phase - 0.5) * 2;
  }
  public cancelTransport() { this.transit = null; }
  public tick(dt: number) {
    this.time += dt;
    for (const state of this.states.values()) {
      state.flash = Math.max(0, state.flash - dt);
      state.cooldown = Math.max(0, state.cooldown - dt);
      if (state.charge === 3 && state.flash === 0) state.charge = 0;
    }
    if (this.transit) this.transit.time += dt;
  }
  public advanceTransport(ball: MechanismBall): boolean {
    const transit = this.transit;
    if (!transit) return false;
    const position = transit.time < 0.24 ? transit.from : transit.to;
    ball.x = position.x; ball.y = position.y; ball.vx = 0; ball.vy = 0;
    if (transit.time >= 0.48) {
      ball.y = transit.to.y - transit.to.radius - this.ballRadius - 3;
      ball.vx = transit.to.x > 240 ? -100 : 100;
      ball.vy = -380;
      this.states.get(transit.from.id)!.cooldown = 1.4;
      this.states.get(transit.to.id)!.cooldown = 1.4;
      this.transit = null;
    }
    return true;
  }

  private circle(ball: MechanismBall, x: number, y: number, radius: number, velocityX: number, velocityY: number) {
    const dy = (ball.y - y) / 0.78;
    const dx = ball.x - x;
    const distance = Math.hypot(dx, dy);
    const reach = radius + this.ballRadius;
    if (distance >= reach) return false;
    const ux = distance > 0.001 ? dx / distance : 0;
    const uy = distance > 0.001 ? dy / distance : 1;
    const length = Math.hypot(ux, uy / 0.78);
    const nx = ux / length, ny = uy / 0.78 / length;
    ball.x = x + ux * (reach + 0.4);
    ball.y = y + uy * (reach + 0.4) * 0.78;
    const incoming = (ball.vx - velocityX) * nx + (ball.vy - velocityY) * ny;
    if (incoming < 0) { ball.vx -= 1.75 * incoming * nx; ball.vy -= 1.75 * incoming * ny; }
    ball.vx += nx * 120; ball.vy += ny * 120;
    return true;
  }

  private segment(ball: MechanismBall, ax: number, ay: number, bx: number, by: number,
    radius: number, velocityX = 0, velocityY = 0) {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((ball.x - ax) * dx + (ball.y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const cx = ax + dx * t, cy = ay + dy * t;
    const distance = Math.hypot(ball.x - cx, ball.y - cy);
    const reach = this.ballRadius + radius;
    if (distance >= reach) return false;
    const nx = distance > 0.001 ? (ball.x - cx) / distance : 0;
    const ny = distance > 0.001 ? (ball.y - cy) / distance : 1;
    ball.x = cx + nx * (reach + 0.4); ball.y = cy + ny * (reach + 0.4);
    const incoming = (ball.vx - velocityX) * nx + (ball.vy - velocityY) * ny;
    if (incoming < 0) { ball.vx -= 1.85 * incoming * nx; ball.vy -= 1.85 * incoming * ny; }
    ball.vx += nx * 70; ball.vy += ny * 70;
    return true;
  }

  public collide(ball: MechanismBall): MechanismHit[] {
    if (this.transit) return [];
    const events: MechanismHit[] = [];
    for (const def of this.definitions) {
      const state = this.states.get(def.id)!;
      const pose = mechanismPose(def, this.time);
      let hit = false;
      if (def.kind === 'portal') {
        if (state.cooldown > 0) continue;
        const distance = Math.hypot(ball.x - pose.x, (ball.y - pose.y) / 0.78);
        const destination = this.definitions.find((item) => item.id === def.pairId);
        if (distance < def.radius && destination) {
          this.transit = { from: def, to: destination, time: 0 };
          state.flash = 0.6; state.cooldown = 1.9;
          this.states.get(destination.id)!.flash = 0.6;
          this.states.get(destination.id)!.cooldown = 1.9;
          ball.x = pose.x; ball.y = pose.y; ball.vx = 0; ball.vy = 0;
          events.push({ id: def.id, kind: def.kind, points: def.points, label: '¡PORTAL!', color: def.color });
          return events;
        }
        continue;
      }
      if (def.kind === 'rotor') {
        for (let blade = 0; blade < 3; blade++) {
          const angle = pose.angle + blade * Math.PI * 2 / 3;
          const x = Math.cos(angle) * def.radius;
          const y = Math.sin(angle) * def.radius * 0.72;
          hit = this.segment(ball, pose.x, pose.y, pose.x + x, pose.y + y,
            def.width / 2, -Math.sin(angle) * def.radius * def.speed,
            Math.cos(angle) * def.radius * def.speed * 0.72) || hit;
        }
      } else if (def.kind === 'gate') {
        const velocity = Math.cos(this.time * def.speed + def.phase) * def.travelX * def.speed;
        const extent = (def.width - def.height) / 2;
        hit = this.segment(ball, pose.x - extent, pose.y, pose.x + extent, pose.y, def.height / 2, velocity);
      } else if (def.kind === 'pulseGate') {
        const separation = pose.open * def.width * 0.36;
        const derivative = (mechanismPose(def, this.time + 0.001).open - mechanismPose(def, this.time - 0.001).open) / 0.002;
        const width = def.width / 2;
        for (const sign of [-1, 1]) {
          const x = pose.x + sign * (width / 2 + separation);
          const extent = (width - def.height) / 2;
          hit = this.segment(ball, x - extent, pose.y, x + extent, pose.y, def.height / 2,
            sign * derivative * def.width * 0.36) || hit;
        }
      } else {
        const phase = this.time * def.speed + def.phase;
        hit = this.circle(ball, pose.x, pose.y, def.radius,
          Math.cos(phase) * def.travelX * def.speed, -Math.sin(phase) * def.travelY * def.speed);
      }
      if (!hit || state.cooldown > 0) continue;
      state.cooldown = 0.25; state.flash = 0.22;
      let points = def.points;
      let label = def.kind === 'rotor' ? '¡TURBINA!' : def.kind === 'comet' ? '¡CRISTAL!' : '¡REBOTE!';
      if (def.kind === 'capacitor') {
        state.charge += 1;
        label = `NÚCLEO ${state.charge}/3`;
        if (state.charge === 3) {
          points = 10000; label = '¡NÚCLEO CARGADO!';
          state.cooldown = 1.3; state.flash = 1.2;
        }
      }
      events.push({ id: def.id, kind: def.kind, points, label, color: def.color });
    }
    return events;
  }
}
