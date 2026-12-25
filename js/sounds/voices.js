globalThis.Doorprize = globalThis.Doorprize || {};

// Instruments that several sounds share. Each one plays a note on the blocks of a channel.
(function () {
  const STEPS = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const JINGLE_PARTIALS = [2960, 3740, 4480, 5290, 6170];

  /** The frequency of a note such as "F#5", in equal temperament with A4 at 440 Hz. */
  function pitch(note) {
    const octave = Number(note.at(-1));
    const sharp = note.includes('#') ? 1 : 0;
    return 440 * 2 ** (octave - 4 + (STEPS[note[0]] + sharp) / 12);
  }

  // A steel tine rings almost purely. Its one loud overtone dies within a blink, which is
  // the click at the start of every music box note.
  function tine({ tone }, frequency, at, peak) {
    tone({ type: 'sine', from: frequency, at, peak, attack: 0.003, decay: 1.9 });
    tone({ type: 'sine', from: frequency * 2, at, peak: peak * 0.22, attack: 0.003, decay: 0.9 });
    tone({ type: 'sine', from: frequency * 6.27, at, peak: peak * 0.16, attack: 0.001, decay: 0.12 });
  }

  // The upper partials of a trumpet speak later than the lower ones. That delay, more than
  // the spectrum itself, is what the ear takes for brass.
  const BRASS_PARTIALS = [0.62, 1, 0.86, 0.6, 0.42, 0.27, 0.16];

  function trumpet({ tone }, frequency, at, length, peak) {
    BRASS_PARTIALS.forEach((share, i) => {
      tone({
        type: 'sine',
        from: frequency * (i + 1),
        at,
        peak: peak * share,
        attack: 0.018 + i * 0.009,
        hold: Math.max(0.02, length - 0.12),
        decay: 0.26 - i * 0.02,
      });
    });
  }

  /** One shake of a strap of sleigh bells. */
  function jingle({ tone, thud }, at, weight) {
    for (const frequency of JINGLE_PARTIALS) {
      tone({
        type: 'triangle', from: frequency * (0.985 + Math.random() * 0.03), at, peak: 0.1 * weight, attack: 0.002, decay: 0.14 + Math.random() * 0.16,
      });
    }
    thud({ frequency: 7400, sharpness: 0.8, at, peak: 0.5 * weight, decay: 0.05 });
  }

  globalThis.Doorprize.voices = { jingle, pitch, tine, trumpet };
})();
