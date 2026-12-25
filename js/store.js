globalThis.Doorprize = globalThis.Doorprize || {};

(function () {
  const { numbers, color, themes, presets, i18n, title } = globalThis.Doorprize;

  // Project sites share one origin on GitHub Pages, so the key names this site.
  const STORAGE_KEY = 'doorprize-natal-2026';
  const STOP_MODES = ['auto', 'manual'];
  const DESIGN_MODES = ['single', 'random'];

  const DEFAULTS = Object.freeze({
    start: 1,
    end: 180,
    // What the range fields hold while it is not a valid range, otherwise null. Without
    // it a refresh would unlock the draw with a range nobody typed.
    rangeDraft: null,
    exclusionText: '',
    stopMode: 'auto',
    spinSeconds: 8,
    // Empty means the default title.
    titleText: '',
    fontId: '',
    // The design on the stage. With a random design every draw changes it, so a refresh
    // brings back the picture that the hall was looking at.
    designId: '',
    designMode: 'single',
    // The designs that a random draw skips. A design that is added later takes part.
    skippedDesigns: Object.freeze([]),
    themeId: '',
    customPalette: themes.PRESETS[0].palette,
    effects: presets.GROUPS.effects.fallback,
    celebrationMusic: presets.GROUPS.celebrationMusic.fallback,
    celebrationEffects: presets.GROUPS.celebrationEffects.fallback,
    spinSounds: presets.GROUPS.spinSounds.fallback,
    language: i18n.DEFAULT_LANGUAGE,
    volume: 0.8,
    muted: false,
    fullMotion: false,
    history: Object.freeze([]),
    // True from the moment a number is drawn until the operator answers the popup. The
    // number itself is the last history entry.
    hasOpenWinner: false,
  });

  // The stored text as this tab last read or wrote it. Any other text comes from
  // another tab.
  let knownText = null;

  const isText = (value) => typeof value === 'string';
  const isFlag = (value) => typeof value === 'boolean';
  const isDrawNumber = (value) => Number.isInteger(value) && value >= 0 && value <= numbers.MAX_NUMBER;
  const isBetween = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
  const pick = (value, isValid, fallback) => (isValid(value) ? value : fallback);
  const asObject = (value) => (value !== null && typeof value === 'object' ? value : {});

  function cleanRange(start, end) {
    const safeStart = pick(start, isDrawNumber, DEFAULTS.start);
    const safeEnd = pick(end, isDrawNumber, DEFAULTS.end);
    return safeStart < safeEnd
      ? { start: safeStart, end: safeEnd }
      : { start: DEFAULTS.start, end: DEFAULTS.end };
  }

  function cleanDraft(stored) {
    const { start, end } = asObject(stored);
    return isText(start) && isText(end) ? { start, end } : null;
  }

  function cleanPalette(stored) {
    const source = asObject(stored);
    return Object.fromEntries(Object.entries(DEFAULTS.customPalette)
      .map(([role, fallback]) => [role, pick(source[role], color.isHex, fallback)]));
  }

  // One damaged entry must not cost the operator the rest of the history.
  function cleanHistory(stored) {
    if (!Array.isArray(stored)) return [];
    return stored
      .map(asObject)
      .filter(({ number, at }) => isDrawNumber(number) && isText(at) && !Number.isNaN(Date.parse(at)))
      .map(({ number, at, excluded }) => ({ number, at, excluded: excluded === true }));
  }

  // Storage written when only one effect could be chosen holds its name, or "none".
  function readSingleEffect(name) {
    if (name === 'none') return { picks: [] };
    return isText(name) ? { picks: [name] } : undefined;
  }

  // Storage written when music and effects were one group. Its default says nothing about
  // the wishes of the operator, so both groups then start with their own default.
  function readMixedSounds(group, stored) {
    const { picks, mode } = asObject(stored);
    if (!Array.isArray(picks) || (picks.length === 1 && picks[0] === 'joy')) return undefined;
    return { picks: picks.filter((id) => presets.GROUPS[group].ids.includes(id)), mode };
  }

  function clean(stored) {
    const source = asObject(stored);
    const history = cleanHistory(source.history);
    return {
      ...cleanRange(source.start, source.end),
      rangeDraft: cleanDraft(source.rangeDraft),
      exclusionText: pick(source.exclusionText, isText, DEFAULTS.exclusionText),
      stopMode: pick(source.stopMode, (v) => STOP_MODES.includes(v), DEFAULTS.stopMode),
      spinSeconds: pick(source.spinSeconds, (v) => isBetween(v, 3, 30), DEFAULTS.spinSeconds),
      titleText: title.limit(pick(source.titleText, isText, DEFAULTS.titleText)),
      fontId: pick(source.fontId, isText, DEFAULTS.fontId),
      designId: pick(source.designId, isText, DEFAULTS.designId),
      designMode: pick(source.designMode, (v) => DESIGN_MODES.includes(v), DEFAULTS.designMode),
      skippedDesigns: Array.isArray(source.skippedDesigns) ? source.skippedDesigns.filter(isText) : [],
      themeId: pick(source.themeId, isText, DEFAULTS.themeId),
      customPalette: cleanPalette(source.customPalette),
      effects: presets.cleanGroup('effects', source.effects ?? readSingleEffect(source.celebration)),
      celebrationMusic: presets.cleanGroup('celebrationMusic', source.celebrationMusic ?? readMixedSounds('celebrationMusic', source.celebrationSounds)),
      celebrationEffects: presets.cleanGroup('celebrationEffects', source.celebrationEffects ?? readMixedSounds('celebrationEffects', source.celebrationSounds)),
      spinSounds: presets.cleanGroup('spinSounds', source.spinSounds),
      language: pick(source.language, i18n.isKnown, DEFAULTS.language),
      volume: pick(source.volume, (v) => isBetween(v, 0, 1), DEFAULTS.volume),
      muted: pick(source.muted, isFlag, DEFAULTS.muted),
      fullMotion: pick(source.fullMotion, isFlag, DEFAULTS.fullMotion),
      history,
      hasOpenWinner: source.hasOpenWinner === true && history.length > 0,
    };
  }

  // Reading the localStorage property itself throws when the browser blocks
  // storage, so every access stays inside the try blocks.
  function load() {
    try {
      knownText = globalThis.localStorage.getItem(STORAGE_KEY);
      return clean(JSON.parse(knownText));
    } catch {
      return clean(null);
    }
  }

  /**
   * True when another tab has saved since this one last read or wrote. Emptied storage
   * does not count, because then this tab holds the only copy left.
   */
  function isOutdated() {
    try {
      const text = globalThis.localStorage.getItem(STORAGE_KEY);
      return text !== null && text !== knownText;
    } catch {
      return false;
    }
  }

  /**
   * Returns 'saved', 'blocked' when the browser refuses to store, or 'outdated'. An
   * outdated tab must not write, or it would bring excluded numbers back into the draw.
   */
  function save(settings) {
    if (isOutdated()) return 'outdated';
    try {
      // Older pages treat a missing group or a list of unknown sounds as permission to play music.
      const { celebrationMusic: music, celebrationEffects: effects } = settings;
      const legacyIds = ['joy', 'silentNight', 'jeng', 'fanfare', 'bells', 'applause'];
      const picks = [...music.picks, ...effects.picks].filter((id) => legacyIds.includes(id));
      const mode = music.picks.length ? music.mode : effects.mode;
      const text = JSON.stringify({ ...settings, celebrationSounds: { picks, mode } });
      globalThis.localStorage.setItem(STORAGE_KEY, text);
      knownText = text;
      return 'saved';
    } catch {
      return 'blocked';
    }
  }

  globalThis.Doorprize.store = { DEFAULTS, load, save, isOutdated };
})();
