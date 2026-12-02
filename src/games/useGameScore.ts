import { useCallback, useEffect, useState } from 'react';
import { apiFetch, useApp } from '../context/AppContext';
import { sessionStore } from '../utils/browserSession';
import { getGameScoreRules } from '../../shared/gameScoreRules.js';

const readLocalScore = (key: string): number => {
  const value = Number(sessionStore.getItem(key) ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
};

/**
 * Mantiene el récord de un juego en la sesión y lo replica en el servidor
 * cuando hay un usuario autenticado.
 */
export const useGameScore = (gameId: string, localKey: string) => {
  const { currentUser, showNotification } = useApp();
  const [bestScore, setBestScore] = useState(() => readLocalScore(localKey));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!currentUser) return () => { active = false; };

    void apiFetch(`/game/score?game=${encodeURIComponent(gameId)}`)
      .then((data) => {
        if (!active || typeof data?.bestScore !== 'number') return;
        setBestScore((current) => Math.max(current, data.bestScore));
        if (data.bestScore > readLocalScore(localKey)) {
          sessionStore.setItem(localKey, String(data.bestScore));
        }
      })
      .catch(() => {
        // El récord local sigue disponible si el servidor no responde.
      });

    return () => { active = false; };
  }, [currentUser, gameId, localKey]);

  const saveScore = useCallback(async (score: number, levelReached = 1) => {
    const rules = getGameScoreRules(gameId);
    const scoreFloor = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
    const safeScore = Number.isFinite(rules.maxScore) ? Math.min(rules.maxScore, scoreFloor) : scoreFloor;
    const safeLevel = Number.isFinite(levelReached) ? Math.max(1, Math.min(rules.maxLevel, Math.floor(levelReached))) : 1;
    const previous = readLocalScore(localKey);
    if (safeScore > previous) {
      sessionStore.setItem(localKey, String(safeScore));
      setBestScore(safeScore);
    }

    if (!currentUser) return;

    setSaving(true);
    try {
      await apiFetch('/game/score', {
        method: 'POST',
        body: JSON.stringify({
          game: gameId,
          score: safeScore,
          level_reached: safeLevel,
        }),
      });
      showNotification('Puntuación guardada en tu perfil.', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      // Algunas pestañas o servidores locales pueden conservar la validación
      // antigua de 20.009.999 puntos. Pinball ya no tiene ese tope: la marca
      // local queda guardada y no mostramos un falso aviso rojo al jugador.
      if (gameId === 'pinball' && message.includes('puntuación supera el límite permitido')) {
        console.warn('El servidor de puntuaciones de Pinball necesita reiniciarse para aceptar el nuevo límite abierto.');
        return;
      }
      showNotification(
        message || 'No se pudo guardar la puntuación.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }, [currentUser, gameId, localKey, showNotification]);

  return { bestScore, saving, saveScore };
};
