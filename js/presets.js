globalThis.Doorprize = globalThis.Doorprize || {};

// The operator ticks any number of presets in a group. This file knows which presets
// exist and which of the ticked ones take part in a draw. It never sees the drawn number.
(function () {
  const MODES = ['random', 'together'];

  const GROUPS = {
    effects: {
      ids: ['confetti', 'fireworks', 'petals', 'snow', 'stars'],
      fallback: { picks: ['confetti'], mode: 'together' },
    },
    celebrationMusic: {
      ids: ['joy', 'silentNight', 'jingleBells', 'deckTheHalls', 'faithful', 'gloria'],
      fallback: { picks: ['joy'], mode: 'random' },
    },
    celebrationEffects: {
      ids: ['applause', 'cheer', 'jeng', 'fanfare', 'partyHorns', 'bells', 'sleighBells', 'chime', 'cymbal', 'fireworks'],
      fallback: { picks: ['applause'], mode: 'random' },
    },
    spinSounds: {
      ids: ['design', 'drums', 'sleigh', 'clock', 'musicBox'],
      fallback: { picks: ['design'], mode: 'random' },
    },
  };

  /** Always returns a new, valid selection. An empty one is valid and means silence. */
  function cleanGroup(name, stored) {
    const { ids, fallback } = GROUPS[name];
    const known = Array.isArray(stored?.picks) ? ids.filter((id) => stored.picks.includes(id)) : [];
    const isUsable = Array.isArray(stored?.picks) && (known.length > 0 || stored.picks.length === 0);
    return {
      picks: isUsable ? known : [...fallback.picks],
      mode: MODES.includes(stored?.mode) ? stored.mode : fallback.mode,
    };
  }

  /** Returns a function that names the presets for the next draw. `previous` is not repeated. */
  function createChooser(random = Math.random, previous = []) {
    return function choose({ picks, mode }) {
      if (picks.length < 2 || mode === 'together') {
        previous = [...picks];
      } else {
        const fresh = picks.filter((id) => !previous.includes(id));
        const candidates = fresh.length > 0 ? fresh : picks;
        previous = [candidates[Math.floor(random() * candidates.length)]];
      }
      return previous;
    };
  }

  globalThis.Doorprize.presets = { GROUPS, MODES, cleanGroup, createChooser };
})();
