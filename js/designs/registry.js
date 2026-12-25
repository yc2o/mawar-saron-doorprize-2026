globalThis.Doorprize = globalThis.Doorprize || {};

// Every design puts itself on this list when its file loads. A design whose file is
// missing is therefore never offered.
(function () {
  const DEFAULT_ID = 'glass';
  const designs = new Map();

  globalThis.Doorprize.designs = {
    DEFAULT_ID,
    /**
     * `usesReels` keeps the panel with the digit reels visible. `soundLevel` brings the
     * design's own sound to the loudness of the other spin sounds.
     */
    register({ id, create, drawThumbnail, usesReels = false, soundLevel = 1 }) {
      designs.set(id, { id, create, drawThumbnail, usesReels, soundLevel });
    },
    all: () => [...designs.values()],
    /** The ids a random draw can choose from. Skipping every design skips none. */
    withoutSkipped(skipped) {
      const ids = [...designs.keys()];
      const left = ids.filter((id) => !skipped.includes(id));
      return left.length > 0 ? left : ids;
    },
    /** Unknown ids resolve to the default, so stored settings never leave the page bare. */
    find: (id) => designs.get(id) || designs.get(DEFAULT_ID),
  };
})();
