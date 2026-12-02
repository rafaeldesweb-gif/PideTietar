// Procedural 80s Synthwave Music Sequencer + Classic Arcade Pinball SFX Engine

const LEVEL_THEMES = [
  // Level 1: Neon Overdrive (A minor, 112 BPM)
  {
    bpm: 112,
    bassNotes: [55, 55, 110, 55, 65.41, 65.41, 130.81, 65.41, 49, 49, 98, 49, 61.74, 61.74, 123.47, 82.41],
    leadNotes: [440, 0, 523.25, 659.25, 523.25, 0, 440, 392, 349.23, 0, 440, 523.25, 493.88, 392, 329.63, 0],
    cutoff: 1400,
  },
  // Level 2: Laser Labyrinth (F# minor, 118 BPM)
  {
    bpm: 118,
    bassNotes: [46.25, 92.5, 46.25, 92.5, 55, 110, 55, 110, 61.74, 123.47, 61.74, 123.47, 51.91, 103.83, 69.3, 138.59],
    leadNotes: [369.99, 440, 554.37, 440, 587.33, 554.37, 440, 0, 493.88, 554.37, 659.25, 554.37, 440, 369.99, 329.63, 440],
    cutoff: 1700,
  },
  // Level 3: Turbo Chrome (C minor, 124 BPM)
  {
    bpm: 124,
    bassNotes: [65.41, 65.41, 130.81, 65.41, 51.91, 51.91, 103.83, 51.91, 58.27, 58.27, 116.54, 58.27, 49, 49, 98, 123.47],
    leadNotes: [523.25, 622.25, 783.99, 622.25, 698.46, 622.25, 523.25, 392, 466.16, 587.33, 698.46, 587.33, 523.25, 493.88, 392, 493.88],
    cutoff: 2000,
  },
  // Level 4: Cyber Reactor (D minor, 130 BPM)
  {
    bpm: 130,
    bassNotes: [73.42, 146.83, 73.42, 146.83, 58.27, 116.54, 58.27, 116.54, 65.41, 130.81, 65.41, 130.81, 69.3, 138.59, 82.41, 164.81],
    leadNotes: [587.33, 698.46, 880, 698.46, 659.25, 587.33, 523.25, 587.33, 698.46, 880, 1046.5, 880, 783.99, 698.46, 659.25, 554.37],
    cutoff: 2300,
  },
  // Level 5: Omega Supernova (E minor anthemic, 136 BPM)
  {
    bpm: 136,
    bassNotes: [82.41, 164.81, 82.41, 164.81, 65.41, 130.81, 65.41, 130.81, 73.42, 146.83, 73.42, 146.83, 61.74, 123.47, 73.42, 146.83],
    leadNotes: [659.25, 783.99, 987.77, 1174.66, 987.77, 783.99, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51, 1174.66, 987.77, 880, 783.99],
    cutoff: 2700,
  },
];

class RetroSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicEnabled = true;
  private sfxEnabled = true;
  private isPlayingMusic = false;
  private currentLevel = 1;
  private energyBoost = 0; // 0..1 based on combo/progress

  private stepIndex = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private lastBeatTime = 0;
  private currentStepDuration = 0.13;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.34 : 0;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.72 : 0;
      this.sfxGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(enabled ? 0.34 : 0, this.ctx.currentTime, 0.04);
    }
  }

  public setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.72 : 0, this.ctx.currentTime, 0.04);
    }
  }

  public setLevel(level: number) {
    this.currentLevel = Math.max(1, Math.min(5, level));
  }

  public setEnergyBoost(boost: number) {
    this.energyBoost = Math.max(0, Math.min(1, boost));
  }

  public getBeatPulse(): number {
    if (!this.ctx || !this.isPlayingMusic) {
      // Gentle attract pulse
      const t = performance.now() / 1000;
      return Math.pow(Math.max(0, Math.cos(t * Math.PI * 2 * 1.85)), 4);
    }
    const elapsed = this.ctx.currentTime - this.lastBeatTime;
    const beatDur = this.currentStepDuration * 4;
    if (elapsed < 0 || beatDur <= 0) return 0;
    const norm = Math.min(1, elapsed / beatDur);
    return Math.pow(1 - norm, 2.2);
  }

  public startMusic(level = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.currentLevel = Math.max(1, Math.min(5, level));
    if (this.isPlayingMusic) return;
    this.isPlayingMusic = true;
    this.stepIndex = 0;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.lastBeatTime = this.nextNoteTime;

    const scheduleLoop = () => {
      if (!this.isPlayingMusic || !this.ctx) return;
      while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
        this.scheduleStep(this.stepIndex, this.nextNoteTime);
        const theme = LEVEL_THEMES[this.currentLevel - 1] ?? LEVEL_THEMES[0];
        const sixteenth = 60 / theme.bpm / 4;
        this.currentStepDuration = sixteenth;
        this.nextNoteTime += sixteenth;
        this.stepIndex = (this.stepIndex + 1) % 16;
      }
      this.timerId = window.setTimeout(scheduleLoop, 30);
    };
    scheduleLoop();
  }

  public stopMusic() {
    this.isPlayingMusic = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleStep(step: number, time: number) {
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out || !this.musicEnabled) return;

    const theme = LEVEL_THEMES[this.currentLevel - 1] ?? LEVEL_THEMES[0];
    const sixteenth = 60 / theme.bpm / 4;

    if (step % 4 === 0) {
      this.lastBeatTime = time;
      // 80s Punchy Kick
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(38, time + 0.12);
      gain.gain.setValueAtTime(0.65, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(time);
      osc.stop(time + 0.17);
    }

    // 80s Gated Snare on steps 4 and 12
    if (step === 4 || step === 12) {
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1600, time);
        filter.Q.value = 0.8;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.32, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.16);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        src.start(time);
        src.stop(time + 0.17);
      }
      const body = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195, time);
      body.frequency.exponentialRampToValueAtTime(95, time + 0.08);
      bodyGain.gain.setValueAtTime(0.24, time);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
      body.connect(bodyGain);
      bodyGain.connect(out);
      body.start(time);
      body.stop(time + 0.11);
    }

    // Crisp Hi-Hat on off-beats
    if (step % 2 === 1 && this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7500, time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(step % 4 === 2 ? 0.12 : 0.07, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      src.connect(hp);
      hp.connect(gain);
      gain.connect(out);
      src.start(time);
      src.stop(time + 0.05);
    }

    // Driving 16th-note Synthwave Bass
    const bassFreq = theme.bassNotes[step];
    if (bassFreq > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, time);

      filter.type = 'lowpass';
      const cutoff = theme.cutoff * (0.45 + this.energyBoost * 0.45);
      filter.frequency.setValueAtTime(cutoff * 1.4, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.4), time + sixteenth * 0.9);
      filter.Q.value = 3.2;

      gain.gain.setValueAtTime(0.26, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + sixteenth * 0.92);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(time);
      osc.stop(time + sixteenth * 0.95);
    }

    // Retro Poly-Synth Lead Arp
    const leadFreq = theme.leadNotes[step];
    if (leadFreq > 0) {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'square';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(leadFreq, time);
      osc2.frequency.setValueAtTime(leadFreq * 1.006, time); // 80s chorus detune

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(theme.cutoff + this.energyBoost * 1600, time);

      gain.gain.setValueAtTime(0.085 + this.energyBoost * 0.05, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + sixteenth * 1.45);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + sixteenth * 1.5);
      osc2.stop(time + sixteenth * 1.5);
    }
  }

  // --- Realistic & Arcade Sound Effects ---

  public playFlipper(up: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(up ? 190 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(up ? 58 : 42, now + 0.055);
    gain.gain.setValueAtTime(up ? 0.34 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);

    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(up ? 2800 : 1500, now);
      bp.Q.value = 2;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(up ? 0.18 : 0.08, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(this.sfxGain);
      click.start(now);
      click.stop(now + 0.03);
    }
  }

  public playBumper(combo = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    // Pop solenoid thump
    const thump = ctx.createOscillator();
    const thumpG = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(240, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    thumpG.gain.setValueAtTime(0.45, now);
    thumpG.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thump.connect(thumpG);
    thumpG.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.12);

    // Classic 80s arcade bell overtone scaled by combo
    const bell = ctx.createOscillator();
    const bellG = ctx.createGain();
    bell.type = 'square';
    const baseFreq = 520 + Math.min(combo, 10) * 65;
    bell.frequency.setValueAtTime(baseFreq, now);
    bell.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.06);
    bellG.gain.setValueAtTime(0.16, now);
    bellG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    bell.connect(bellG);
    bellG.connect(this.sfxGain);
    bell.start(now);
    bell.stop(now + 0.15);
  }

  public playRepeatSiren(jackpot = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const siren = ctx.createOscillator();
    const gain = ctx.createGain();
    siren.type = 'sawtooth';
    siren.frequency.setValueAtTime(jackpot ? 520 : 430, now);
    siren.frequency.linearRampToValueAtTime(jackpot ? 1040 : 860, now + 0.24);
    siren.frequency.linearRampToValueAtTime(jackpot ? 520 : 430, now + 0.48);
    siren.frequency.linearRampToValueAtTime(jackpot ? 1040 : 860, now + 0.72);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(jackpot ? 0.28 : 0.2, now + 0.025);
    gain.gain.setValueAtTime(jackpot ? 0.28 : 0.2, now + 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    siren.connect(gain);
    gain.connect(this.sfxGain);
    siren.start(now);
    siren.stop(now + 1);
  }

  public playSlingshot() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playWallHit(speed: number) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const intensity = Math.min(1, Math.max(0.12, speed / 950));
    if (intensity < 0.16) return;
    const now = ctx.currentTime;

    // Metallic rail / cabinet thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280 + intensity * 220, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.035);
    gain.gain.setValueAtTime(intensity * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.045);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, now);
      bp.Q.value = 3.5;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(intensity * 0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      n.start(now);
      n.stop(now + 0.03);
    }
  }

  public playTargetHit(bankCleared = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    const notes = bankCleared ? [523.25, 659.25, 783.99, 1046.5] : [660, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playRampClimb() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playSpinner() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.04;
      osc.frequency.setValueAtTime(920 + i * 110, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.04);
    }
  }

  public playSaucerEject() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playPlungerLaunch(power: number) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(240 + power * 360, now + 0.16);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  public playBallDrain() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.55);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playTilt() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.setValueAtTime(85, now + 0.12);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playLevelUp() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    fanfare.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (idx === fanfare.length - 1 ? 0.5 : 0.18));
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  // Grand Victory Celebration: Stadium Fanfare + Crowd Cheer ("Buya") + Applause + Confetti Pops!
  public playVictoryCelebration() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.sfxEnabled) return;
    const now = ctx.currentTime;

    // 1. Triumphant 80s Brass Fanfare
    const melody = [
      { f: 523.25, t: 0, d: 0.16 },
      { f: 659.25, t: 0.14, d: 0.16 },
      { f: 783.99, t: 0.28, d: 0.16 },
      { f: 1046.5, t: 0.42, d: 0.4 },
      { f: 783.99, t: 0.68, d: 0.16 },
      { f: 1046.5, t: 0.86, d: 0.85 },
    ];
    melody.forEach((n) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(n.f, now + n.t);
      osc2.frequency.setValueAtTime(n.f * 1.005, now + n.t);
      gain.gain.setValueAtTime(0.2, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.sfxGain!);
      osc1.start(now + n.t);
      osc2.start(now + n.t);
      osc1.stop(now + n.t + n.d + 0.02);
      osc2.stop(now + n.t + n.d + 0.02);
    });

    // 2. Synthesized Crowd Cheer ("Buya") using resonant swept bandpass noise
    if (this.noiseBuffer) {
      const cheerSrc = ctx.createBufferSource();
      cheerSrc.buffer = this.noiseBuffer;
      cheerSrc.loop = true;

      const formant1 = ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(650, now);
      formant1.frequency.linearRampToValueAtTime(1150, now + 0.6);
      formant1.frequency.linearRampToValueAtTime(850, now + 2.4);
      formant1.Q.value = 1.6;

      const cheerGain = ctx.createGain();
      cheerGain.gain.setValueAtTime(0.01, now);
      cheerGain.gain.linearRampToValueAtTime(0.45, now + 0.25);
      cheerGain.gain.setValueAtTime(0.4, now + 1.8);
      cheerGain.gain.exponentialRampToValueAtTime(0.001, now + 3.2);

      cheerSrc.connect(formant1);
      formant1.connect(cheerGain);
      cheerGain.connect(this.sfxGain);
      cheerSrc.start(now);
      cheerSrc.stop(now + 3.25);

      // 3. Rhythmic Applause Claps (staggered filtered noise bursts)
      for (let i = 0; i < 38; i++) {
        const t = now + 0.12 + i * 0.072 + Math.random() * 0.03;
        const clap = ctx.createBufferSource();
        clap.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400 + Math.random() * 1400, t);
        bp.Q.value = 1.8;
        const cg = ctx.createGain();
        const env = i < 24 ? 0.24 : 0.24 * (1 - (i - 24) / 15);
        cg.gain.setValueAtTime(Math.max(0.02, env), t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        clap.connect(bp);
        bp.connect(cg);
        cg.connect(this.sfxGain);
        clap.start(t);
        clap.stop(t + 0.075);
      }

      // 4. Confetti Popper Blasts
      [0.05, 0.55, 1.15].forEach((offset) => {
        const pop = ctx.createOscillator();
        const popG = ctx.createGain();
        pop.type = 'sine';
        pop.frequency.setValueAtTime(220, now + offset);
        pop.frequency.exponentialRampToValueAtTime(55, now + offset + 0.12);
        popG.gain.setValueAtTime(0.42, now + offset);
        popG.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
        pop.connect(popG);
        popG.connect(this.sfxGain!);
        pop.start(now + offset);
        pop.stop(now + offset + 0.15);
      });
    }
  }
}

export const synthEngine = new RetroSynthEngine();


