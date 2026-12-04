/**
 * Acceso visual a la página de juegos de "PideYa Play".
 *
 * Las portadas viven únicamente en la página completa de PideYa Play. En el
 * resto de vistas se muestra este botón para no repetir el catálogo al final
 * de cada página.
 */

import React from 'react';
import { Gamepad2 } from 'lucide-react';

interface GameCardsRowProps {
  /** Abre la página con el catálogo completo de juegos. */
  onOpenGames: () => void;
}

export const GameCardsRow: React.FC<GameCardsRowProps> = ({ onOpenGames }) => (
  <section
    aria-labelledby="pide-play-title"
    className="my-10 mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8"
  >
    {/* Acceso al catálogo: las portadas se muestran en la página #juegos. */}
    <button
      type="button"
      className="pide-play-header pide-play-header--button"
      onClick={onOpenGames}
      aria-label="Abrir la página con todos los juegos de PideYa Play"
    >
      <div className="pide-play-header__row">
        <span className="pide-play-header__rule" aria-hidden="true" />
        <h2 id="pide-play-title" className="pide-play-header__title">
          <span className="pide-play-header__brand">PideYa</span>
          <span className="pide-play-header__play">Play</span>
        </h2>
        <span
          className="pide-play-header__rule pide-play-header__rule--reverse"
          aria-hidden="true"
        />
      </div>
      <p className="pide-play-header__subtitle">
        <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
        Minijuegos de PideYa
      </p>
    </button>
  </section>
);
