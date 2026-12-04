/**
 * GameHub – catálogo de juegos de "PideYa Play".
 *
 * Renderiza una tarjeta por juego registrado en GAMES_REGISTRY, cada una con su
 * ícono, nombre, categoría y un botón "Jugar". Si el usuario no tiene sesión,
 * se solicita iniciar sesión antes de abrir el juego.
 */

import React, { Suspense, useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { GAMES_REGISTRY, findGameById, resolveGameIcon } from '../games/registry';
import type { GameEntry } from '../games/registry';

interface GameHubProps {
  /** Si se proporciona, solo se muestra ese juego (detalle). Si no, se muestra el catálogo completo. */
  gameId?: string;
  /** Callback al abrir un juego (se usa para navegar a la vista de juegos). */
  onOpenGame: (game: GameEntry) => void;
  /** Callback cuando el usuario no tiene sesión y quiere jugar. */
  onRequestLogin: () => void;
}

export const GameHub: React.FC<GameHubProps> = ({
  gameId,
  onOpenGame,
  onRequestLogin,
}) => {
  const { currentUser } = useApp();
  const [openGameId, setOpenGameId] = useState<string | null>(null);

  const games = gameId ? GAMES_REGISTRY.filter((g) => g.id === gameId) : GAMES_REGISTRY;
  const selectedGame = findGameById(gameId || '');

  const handlePlay = (game: GameEntry) => {
    if (!currentUser) {
      onRequestLogin();
      return;
    }
    setOpenGameId(game.id);
    onOpenGame(game);
  };

  const Icon = selectedGame ? resolveGameIcon(selectedGame.icon ?? 'Gamepad2') : null;

  if (selectedGame && openGameId === selectedGame.id) {
    // Vista de un juego concreto cargado perezosamente.
    return (
      <section className="game-hub__detail mb-8">
        <Suspense fallback={<GameHubLoadingFallback />}>
          <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-4 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className={`flex h-12 w-12 items-center justify-center rounded-xl bg-[#ff7a00]/10 text-[#ff7a00] font-bold text-xl`}>
                {Icon ? <Icon className="h-6 w-6" aria-hidden="true" /> : null}
              </div>
              <div>
                <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                  {selectedGame.title}
                </h2>
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  {selectedGame.category} · {selectedGame.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handlePlay(selectedGame)}
                className="mt-4 sm:mt-0 sm:self-start rounded-xl border border-[#ff7a00] bg-[#ff7a00]/10 px-4 py-2 text-sm font-bold text-[#ff7a00] hover:bg-[#ff7a00] hover:text-white transition"
              >
                Jugar ahora
              </button>
            </div>
          </div>
        </Suspense>
      </section>
    );
  }

  // Catálogo completo de juegos.
  return (
    <section className="game-hub mb-8 mx-auto max-w-4xl">
      <div className="pide-play-header pide-play-header--static" aria-labelledby="pide-play-title">
        <div className="pide-play-header__row">
          <span className="pide-play-header__rule" aria-hidden="true" />
          <h1 id="pide-play-title" className="pide-play-header__title">
            <span className="pide-play-header__brand">PideYa</span>
            <span className="pide-play-header__play">Play</span>
          </h1>
          <span className="pide-play-header__rule pide-play-header__rule--reverse" aria-hidden="true" />
        </div>
        <p className="pide-play-header__subtitle">
          <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
          Minijuegos de PideYa
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
        {games.map((game) => {
          const disabled = !game.available;
          return (
            <button
              key={game.id}
              type="button"
              onClick={() => handlePlay(game)}
              disabled={disabled}
              aria-label={disabled ? `${game.title}, próximamente` : `Abrir el juego ${game.title}`}
              className="group relative aspect-[407/512] w-full overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition duration-200 hover:border-[#ff4e00] hover:shadow-[0_0_20px_rgba(255,78,0,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4e00] dark:border-stone-700 dark:bg-stone-900"
            >
              <img
                src={game.image}
                alt={`Portada del juego ${game.title}`}
                className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                loading="lazy"
                onError={(event) => {
                  (event.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              {disabled && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                  Próximamente
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};

const GameHubLoadingFallback: React.FC = () => (
  <div className="flex h-32 items-center justify-center rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/50">
    <span className="text-sm text-stone-500 dark:text-stone-400">Cargando juego…</span>
  </div>
);
