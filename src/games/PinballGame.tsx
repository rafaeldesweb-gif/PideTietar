import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Music, Pause, Play, RotateCcw, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react';
import { GameCelebration } from '../components/GameCelebration';
import { useGameScore } from './useGameScore';
import { LEVELS, TABLE_HEIGHT, VIEW_WIDTH } from './PinballExternalLevels';
import { loadPinballArtwork, type PinballArtwork } from './PinballReferenceArtwork';
import { PinballSimulation, type HudSnapshot } from './PinballExternalPhysics';
import { synthEngine } from './PinballExternalSynth';
import './PinballGame.css';

interface PinballGameProps { onClose?: () => void; }
type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'VICTORY';
const INITIAL_HUD: HudSnapshot = {
  level: 1, levelName: LEVELS[0].name, levelSubtitle: LEVELS[0].subtitle,
  levelStartScore: 0, levelScore: 0, levelGoal: LEVELS[0].targetScore,
  totalScore: 0, balls: LEVELS[0].startingBalls, bonusBallsEarned: 0,
  multiplier: 1, combo: 0, comboTimer: 0, elapsedMs: 0, ballSavedActive: false,
  tiltWarning: 0, plungerTension: 0, ballInPlunger: true,
  objectives: { rampsHit: 0, targetsCleared: 0, rolloversLit: 0, totalRollovers: LEVELS[0].rollovers.length },
};
const formatDuration = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export default function PinballGame({ onClose }: PinballGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const tableImageRef = useRef<HTMLImageElement | null>(null);
  const artworkRef = useRef<PinballArtwork | null>(null);
  const simulationRef = useRef<PinballSimulation | null>(null);
  const gameStateRef = useRef<GameState>('TITLE_MENU');
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [musicOn, setMusicOn] = useState(true);
  const [sfxOn, setSfxOn] = useState(true);
  const [levelBanner, setLevelBanner] = useState<{ next: number; name: string } | null>(null);
  const [gameOver, setGameOver] = useState<{ score: number; level: number; time: number } | null>(null);
  const [victory, setVictory] = useState(false);
  const levelBannerTimerRef = useRef<number | null>(null);
  const { bestScore, saving, saveScore } = useGameScore('pinball', 'pideya-game-pinball-best-v1');
  const saveScoreRef = useRef(saveScore);
  useEffect(() => { saveScoreRef.current = saveScore; }, [saveScore]);

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => {
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const scale = Math.max(0, Math.min(width / VIEW_WIDTH, height / TABLE_HEIGHT));
      stage.style.setProperty('--board-width', `${VIEW_WIDTH * scale}px`);
      stage.style.setProperty('--board-height', `${TABLE_HEIGHT * scale}px`);
    });
    observer.observe(stage);
    return () => {
      observer.disconnect();
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
    };
  }, []);

  const startGame = useCallback(() => {
    synthEngine.unlock();
    setGameOver(null); setVictory(false); setLevelBanner(null);
    gameStateRef.current = 'PLAYING'; setGameState('PLAYING');
    simulationRef.current?.startNewCampaign();
  }, []);
  const togglePause = useCallback(() => {
    const next = gameStateRef.current === 'PLAYING' ? 'PAUSED' : gameStateRef.current === 'PAUSED' ? 'PLAYING' : null;
    if (!next) return;
    simulationRef.current?.setPaused(next === 'PAUSED');
    gameStateRef.current = next; setGameState(next);
  }, []);
  const toggleMusic = () => { const next = !musicOn; setMusicOn(next); synthEngine.setMusicEnabled(next); };
  const toggleSfx = () => { const next = !sfxOn; setSfxOn(next); synthEngine.setSfxEnabled(next); };

  useEffect(() => {
    let disposed = false;
    void loadPinballArtwork().then((art) => { if (!disposed) artworkRef.current = art; }).catch(() => {});
    const table = new Image(); table.decoding = 'async';
    table.onload = () => { if (!disposed) tableImageRef.current = table; };
    table.src = '/assets/games/pinball/table-bg-clean.jpg';
    const simulation = new PinballSimulation({
      onHudUpdate: setHud,
      onLevelCleared: (_completed, next) => {
        setLevelBanner({ next, name: LEVELS[next - 1].name });
        if (levelBannerTimerRef.current !== null) window.clearTimeout(levelBannerTimerRef.current);
        levelBannerTimerRef.current = window.setTimeout(() => setLevelBanner(null), 3600);
      },
      onAllLevelsCompleted: (score) => {
        setVictory(true); gameStateRef.current = 'VICTORY'; setGameState('VICTORY');
        void saveScoreRef.current(score, LEVELS.length);
      },
      onGameOver: (score, level, time) => {
        setGameOver({ score, level, time }); gameStateRef.current = 'GAME_OVER'; setGameState('GAME_OVER');
        void saveScoreRef.current(score, level);
      },
    });
    simulation.setAttractMode(true); simulationRef.current = simulation;
    let frame = 0, lastTime = performance.now();
    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05); lastTime = now;
      simulation.step(dt);
      const canvas = canvasRef.current, ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.round(VIEW_WIDTH * dpr), height = Math.round(TABLE_HEIGHT * dpr);
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        simulation.render(ctx, tableImageRef.current ?? undefined, artworkRef.current ?? undefined);
      }
      frame = window.requestAnimationFrame(renderFrame);
    };
    frame = window.requestAnimationFrame(renderFrame);
    return () => {
      disposed = true; window.cancelAnimationFrame(frame);
      if (levelBannerTimerRef.current !== null) window.clearTimeout(levelBannerTimerRef.current);
      synthEngine.stopMusic(); tableImageRef.current = null; artworkRef.current = null; simulationRef.current = null;
    };
  }, []);

  useEffect(() => {
    const clearControls = () => {
      simulationRef.current?.setLeftFlipper(false); simulationRef.current?.setRightFlipper(false); simulationRef.current?.setPlungerHeld(false);
    };
    const keyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase(), state = gameStateRef.current;
      if ((key === 'enter' || key === ' ') && state === 'TITLE_MENU') { event.preventDefault(); startGame(); return; }
      if ((key === 'escape' || key === 'p') && (state === 'PLAYING' || state === 'PAUSED')) { event.preventDefault(); togglePause(); return; }
      if (state !== 'PLAYING') return;
      if (['arrowleft', 'z', 'a'].includes(key)) { event.preventDefault(); simulationRef.current?.setLeftFlipper(true); }
      else if (['arrowright', '/', 'm', 'd'].includes(key)) { event.preventDefault(); simulationRef.current?.setRightFlipper(true); }
      else if (key === ' ' || key === 'arrowdown') { event.preventDefault(); simulationRef.current?.setPlungerHeld(true); }
      else if (key === 'arrowup' || key === 'w') { event.preventDefault(); simulationRef.current?.nudge(0, -1); }
      else if (key === 'r') simulationRef.current?.rescueBall(false);
    };
    const keyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['arrowleft', 'z', 'a'].includes(key)) simulationRef.current?.setLeftFlipper(false);
      if (['arrowright', '/', 'm', 'd'].includes(key)) simulationRef.current?.setRightFlipper(false);
      if (key === ' ' || key === 'arrowdown') simulationRef.current?.setPlungerHeld(false);
    };
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', clearControls);
    return () => { window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', clearControls); };
  }, [startGame, togglePause]);

  const setControl = (control: 'left' | 'right' | 'plunger', pressed: boolean) => {
    if (gameStateRef.current !== 'PLAYING' && pressed) return;
    if (control === 'left') simulationRef.current?.setLeftFlipper(pressed);
    else if (control === 'right') simulationRef.current?.setRightFlipper(pressed);
    else simulationRef.current?.setPlungerHeld(pressed);
  };
  const progress = Math.min(100, Math.max(0, (hud.totalScore - hud.levelStartScore) / Math.max(1, hud.levelGoal - hud.levelStartScore) * 100));
  const controls = [
    { key: 'left' as const, label: 'Paleta izquierda', text: 'Paleta', icon: ArrowLeft },
    { key: 'plunger' as const, label: 'Mantener para lanzar la bola', text: 'Lanzar', icon: ArrowDown },
    { key: 'right' as const, label: 'Paleta derecha', text: 'Paleta', icon: ArrowRight },
  ];

  return (
    <section className="pideya-pinball" aria-label="Pinball Neon Overdrive">
      <header className="pideya-pinball__header">
        <div className="pideya-pinball__header-left">
          <button type="button" className="pideya-pinball__icon-button" onClick={onClose} aria-label="Volver a PideYa Play"><ArrowLeft /></button>
          <div className="pideya-pinball__header-balls" aria-label={`Bolas restantes: ${hud.balls}`}>
            <i aria-hidden="true"><b>{hud.balls}</b></i>
          </div>
        </div>
        <div className="pideya-pinball__scoreboard"><span>Pinball · PideYa Play</span><output aria-label="Puntos acumulados" aria-live="off">{hud.totalScore.toLocaleString('es-ES')}</output></div>
        <button type="button" className="pideya-pinball__icon-button" onClick={togglePause} disabled={!['PLAYING', 'PAUSED'].includes(gameState)} aria-label={gameState === 'PAUSED' ? 'Continuar partida' : 'Pausar partida'}>{gameState === 'PAUSED' ? <Play /> : <Pause />}<span>{gameState === 'PAUSED' ? 'Seguir' : 'Pausa'}</span></button>
        <div className="pideya-pinball__level-row"><b>Nivel {hud.level}/{LEVELS.length}</b><span title={hud.levelSubtitle}>{hud.levelName}</span><strong>Meta {hud.levelGoal.toLocaleString('es-ES')}</strong></div>
        <div className="pideya-pinball__progress" role="progressbar" aria-label="Avance al siguiente nivel" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div>
      </header>

      <main className="pideya-pinball__stage" ref={stageRef}>
        {levelBanner && <div className="pideya-pinball__level-toast" role="status"><strong>¡Nivel {levelBanner.next}! · +1 bola</strong><span>{hud.levelSubtitle}</span></div>}
        <div className="pideya-pinball__cabinet"><canvas ref={canvasRef} aria-label="Mesa de pinball interactiva" /></div>
      </main>

      <footer className="pideya-pinball__footer">
        <div className="pideya-pinball__status">
          <span>Tiempo <b>{formatDuration(hud.elapsedMs)}</b></span>
          <span>Récord <b>{Math.max(bestScore, hud.totalScore).toLocaleString('es-ES')}</b></span>
          <span className="pideya-pinball__streak">{hud.ballSavedActive ? 'Salva-bola activo' : hud.combo > 1 ? `Racha ${hud.combo}` : '+1 bola por nivel'}</span>
        </div>
        <div className="pideya-pinball__tools">
          <button type="button" onClick={toggleMusic} aria-pressed={musicOn} aria-label={musicOn ? 'Silenciar música' : 'Activar música'}><Music /><span>Música</span></button>
          <button type="button" onClick={toggleSfx} aria-pressed={sfxOn} aria-label={sfxOn ? 'Silenciar efectos' : 'Activar efectos'}>{sfxOn ? <Volume2 /> : <VolumeX />}<span>Efectos</span></button>
          <button type="button" onClick={() => simulationRef.current?.nudge(0, -1)}><ArrowUp /><span>Impulso</span></button>
        </div>
        <div className="pideya-pinball__controls">{controls.map((control) => <button key={control.key} type="button" className={control.key === 'plunger' ? 'is-plunger' : ''} aria-label={control.label}
          onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setControl(control.key, true); }}
          onPointerUp={() => setControl(control.key, false)} onPointerCancel={() => setControl(control.key, false)} onLostPointerCapture={() => setControl(control.key, false)}>
          <control.icon /><span>{control.text}</span>{control.key === 'plunger' && <i className="pideya-pinball__tension" style={{ width: `${hud.plungerTension * 100}%` }} />}</button>)}</div>
      </footer>

      {gameState === 'TITLE_MENU' && <div className="pideya-pinball__overlay"><div className="pideya-pinball__modal"><button type="button" className="pideya-pinball__modal-close" onClick={onClose} aria-label="Cerrar Pinball"><X /></button><div className="pideya-pinball__logo"><b>Neon Overdrive</b><span>Pinball espacial</span></div><p>{LEVELS.length} niveles · 5 millones de puntos para ganar</p><p className="pideya-pinball__rules">Blancos de 1.000 a 10.000 puntos. Repite el mismo blanco en menos de 5 s: ×2; un tercer impacto en menos de 8 s: +50.000, sirena y luces. Mantén la bola 30 s: +10.000.</p><button type="button" className="pideya-pinball__primary" onClick={startGame}><Zap /> Jugar</button><small>← / →: paletas · Espacio / ↓: lanzar · P: pausa</small></div></div>}
      {gameState === 'PAUSED' && <div className="pideya-pinball__overlay"><div className="pideya-pinball__modal"><h3>Juego en pausa</h3><p>Nivel {hud.level} · {hud.levelName}</p><button type="button" className="pideya-pinball__primary" onClick={togglePause}><Play /> Continuar</button><button type="button" className="pideya-pinball__secondary" onClick={startGame}><RotateCcw /> Reiniciar partida</button></div></div>}
      {gameState === 'GAME_OVER' && gameOver && <div className="pideya-pinball__overlay"><div className="pideya-pinball__modal"><Trophy className="pideya-pinball__modal-icon" /><h3>Fin de la partida</h3><strong className="pideya-pinball__final-score">{gameOver.score.toLocaleString('es-ES')}</strong><p>Nivel {gameOver.level}/{LEVELS.length} · Tiempo {formatDuration(gameOver.time)}</p>{saving && <small>Guardando puntuación…</small>}<button type="button" className="pideya-pinball__primary" onClick={startGame}><RotateCcw /> Reintentar</button></div></div>}
      <GameCelebration open={victory} gameTitle="Neon Overdrive Pinball" gameColor="#00f5ff" onClose={() => { setVictory(false); setGameState('TITLE_MENU'); }} />
    </section>
  );
}
