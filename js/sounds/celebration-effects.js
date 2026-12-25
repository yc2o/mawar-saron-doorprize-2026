globalThis.Doorprize = globalThis.Doorprize || {};

// The sound effects for a drawn number. Everything with a clear pitch belongs to D major,
// so an effect fits every piece of music. `seconds` and `level` as in celebration-music.js.
(function () {
  const { jingle, pitch, trumpet } = globalThis.Doorprize.voices;
  const between = (low, high) => low + Math.random() * (high - low);

  // Two blows of a whole orchestra: the dominant, a held breath, then the tonic with a crash.
  function jeng({ tone, thud, sweep }, start) {
    const blow = (notes, at, weight, ringing) => {
      notes.forEach((note, i) => {
        tone({
          type: 'sawtooth', from: pitch(note), at, peak: 0.15 * weight, attack: 0.012, hold: 0.1, decay: ringing * (1 - i * 0.07),
        });
      });
      tone({ type: 'sine', from: 118, to: 62, at, peak: 0.8 * weight, attack: 0.002, decay: 0.75 });
      thud({ frequency: 950, sharpness: 0.7, at, peak: 0.9 * weight, decay: 0.16 });
      thud({ frequency: 6200, sharpness: 0.5, at, peak: 0.5 * weight, decay: ringing });
    };
    blow(['A1', 'A2', 'E3', 'A3', 'C#4', 'E4'], start, 0.8, 0.5);
    sweep({ from: 1800, to: 5200, at: start + 0.4, seconds: 0.3, peak: 0.12 });
    blow(['D2', 'A2', 'D3', 'A3', 'D4', 'F#4'], start + 0.68, 1, 1.9);
  }

  // Two trumpets a third or a fourth apart: note, second voice, start and length in seconds.
  const FANFARE = [
    ['D5', 'A4', 0, 0.3], ['A4', 'F#4', 0.32, 0.13], ['D5', 'A4', 0.48, 0.13], ['F#5', 'D5', 0.64, 0.46],
    ['E5', 'C#5', 1.14, 0.13], ['F#5', 'D5', 1.3, 0.13], ['A5', 'F#5', 1.46, 1.25],
  ];

  function fanfare(blocks, start) {
    for (const [upper, lower, at, length] of FANFARE) {
      trumpet(blocks, pitch(upper), start + at, length, 0.13);
      trumpet(blocks, pitch(lower), start + at, length, 0.09);
    }
  }

  // A cast bell normally sounds a minor third. Bells tuned to a major third exist as well,
  // and only those agree with the other sounds.
  const TOWER_PARTIALS = [
    [0.5, 0.4, 1.3], [1, 0.62, 1], [1.25, 0.34, 0.8], [1.5, 0.2, 0.6], [2, 1, 0.62], [3, 0.36, 0.34], [4.1, 0.2, 0.2],
  ];
  const PEAL = ['F#4', 'D4', 'A3'];
  const STRIKE_GAP_SECONDS = 0.52;

  function bells({ tone, thud }, start) {
    for (let strike = 0; strike < 9; strike += 1) {
      const at = start + strike * STRIKE_GAP_SECONDS;
      const frequency = pitch(PEAL[strike % PEAL.length]);
      for (const [ratio, share, ringing] of TOWER_PARTIALS) {
        tone({ type: 'sine', from: frequency * ratio, at, peak: 0.2 * share, attack: 0.004, decay: 3 * ringing });
      }
      thud({ frequency: 1900, sharpness: 1.2, at, peak: 0.12, decay: 0.05 });
    }
  }

  // Many single hands over a soft rush that stands for the rest of the hall.
  function applause({ thud, sweep }, start) {
    const seconds = 4.6;
    const claps = 190;
    for (let i = 0; i < claps; i += 1) {
      const moment = i / claps;
      const swell = Math.min(1, moment * 6) * Math.min(1, (1 - moment) * 2.4);
      thud({
        frequency: 850 + Math.random() * 1500,
        sharpness: 1.1 + Math.random(),
        at: start + moment * seconds + Math.random() * 0.05,
        peak: (0.25 + Math.random() * 0.6) * (0.12 + swell),
        decay: 0.05 + Math.random() * 0.05,
      });
    }
    sweep({ from: 1500, to: 1150, at: start, seconds, peak: 0.2 });
  }

  // Single voices that glide up over the roar of the rest, and a few whistles between them.
  function cheer({ tone, sweep }, start) {
    for (let i = 0; i < 34; i += 1) {
      const from = between(260, 620);
      tone({
        type: 'triangle', from, to: from * between(1.15, 1.5), at: start + between(0, 1.5), peak: between(0.03, 0.07), attack: between(0.12, 0.3), hold: between(0.3, 0.9), decay: between(0.8, 1.4),
      });
    }
    for (const [at, from] of [[0.35, 1700], [0.95, 1950], [1.7, 1800]]) {
      tone({ type: 'sine', from, to: from * 1.45, at: start + at, peak: 0.07, attack: 0.05, hold: 0.12, decay: 0.34 });
    }
    sweep({ from: 750, to: 1100, at: start, seconds: 4, peak: 0.5 });
    sweep({ from: 1700, to: 1300, at: start + 0.2, seconds: 3.4, peak: 0.22 });
  }

  // A paper horn: a buzzing reed that jumps up to its note and falls off at the end.
  const HORNS = [['A4', 0, 0.42], ['D5', 0.16, 0.5], ['F#4', 0.72, 0.3], ['D5', 1.08, 0.26], ['A4', 1.12, 0.62], ['F#5', 1.3, 0.72]];

  function partyHorns({ tone, thud }, start) {
    for (const [note, at, seconds] of HORNS) {
      const frequency = pitch(note);
      tone({ type: 'sawtooth', from: frequency * 0.86, to: frequency, at: start + at, peak: 0.16, attack: 0.02, hold: seconds, decay: 0.09 });
      tone({ type: 'square', from: frequency * 0.86, to: frequency * 1.006, at: start + at, peak: 0.07, attack: 0.02, hold: seconds, decay: 0.07 });
      thud({ frequency: 2600, sharpness: 1.4, at: start + at, peak: 0.3, decay: 0.06 });
    }
  }

  // The rocket whistles up, the shell opens with a deep blow, and the stars crackle.
  function rocket({ tone, thud }, start, weight) {
    const burst = start + 0.62;
    tone({ type: 'sine', from: 620, to: 2100, at: start, peak: 0.09 * weight, attack: 0.1, hold: 0.05, decay: 0.5 });
    tone({ type: 'sine', from: 104, to: 38, at: burst, peak: 0.9 * weight, attack: 0.003, decay: 0.9 });
    thud({ frequency: 420, sharpness: 0.5, at: burst, peak: 1.5 * weight, decay: 0.55 });
    thud({ frequency: 1700, sharpness: 0.6, at: burst, peak: 0.5 * weight, decay: 0.3 });
    for (let i = 0; i < 34; i += 1) {
      thud({
        frequency: between(3200, 7200), sharpness: 2.4, at: burst + 0.22 + between(0, 1) ** 1.4 * 1.3, peak: between(0.2, 0.75) * weight, decay: between(0.012, 0.035),
      });
    }
  }

  function fireworks(blocks, start) {
    for (const [at, weight] of [[0, 0.85], [1.05, 0.7], [1.9, 1]]) rocket(blocks, start + at, weight);
  }

  // A hand that strokes a row of small bars upwards, and the glitter that stays in the air.
  const GLITTER = ['D6', 'E6', 'F#6', 'A6', 'B6', 'D7', 'E7', 'F#7', 'A7', 'B7', 'D8'];

  function chime({ tone }, start) {
    const strike = (frequency, at, peak) => {
      tone({ type: 'sine', from: frequency, at, peak, attack: 0.002, decay: 1.5 });
      tone({ type: 'sine', from: frequency * 2.76, at, peak: peak * 0.25, attack: 0.001, decay: 0.3 });
    };
    GLITTER.forEach((note, i) => strike(pitch(note), start + i * 0.075, 0.2));
    for (let i = 0; i < 22; i += 1) {
      strike(pitch(GLITTER[Math.floor(between(3, GLITTER.length))]), start + 0.85 + i * 0.1 + between(0, 0.05), 0.15 * (1 - i / 26));
    }
  }

  // The trot of a horse: a strong shake, then a weak one just before the next.
  function sleighBells(blocks, start) {
    for (let step = 0; step < 9; step += 1) {
      jingle(blocks, start + step * 0.36, step % 2 ? 0.8 : 1.1);
      jingle(blocks, start + step * 0.36 + 0.24, 0.5);
    }
  }

  function cymbal({ tone, thud, sweep }, start) {
    const strokes = 30;
    for (let stroke = 0; stroke < strokes; stroke += 1) {
      const growth = stroke / strokes;
      thud({ frequency: 5200 + 900 * (stroke % 2), sharpness: 0.6, at: start + growth * 1.15, peak: 0.06 + 0.5 * growth ** 2, decay: 0.16 });
    }
    const crash = start + 1.24;
    thud({ frequency: 6400, sharpness: 0.4, at: crash, peak: 1.5, decay: 2.6 });
    thud({ frequency: 3300, sharpness: 0.7, at: crash, peak: 0.7, decay: 1.5 });
    tone({ type: 'sine', from: 110, to: 55, at: crash, peak: 0.7, attack: 0.002, decay: 0.6 });
    sweep({ from: 8200, to: 5200, at: crash, seconds: 2.4, peak: 0.22 });
  }

  globalThis.Doorprize.celebrationEffects = {
    applause: { play: applause, seconds: 4.8, level: 2.7 },
    cheer: { play: cheer, seconds: 4.2, level: 1.45 },
    jeng: { play: jeng, seconds: 2.7, level: 0.95 },
    fanfare: { play: fanfare, seconds: 3, level: 0.82 },
    partyHorns: { play: partyHorns, seconds: 2.3, level: 1.25 },
    bells: { play: bells, seconds: 7.4, level: 1.8 },
    sleighBells: { play: sleighBells, seconds: 3.6, level: 2.3 },
    chime: { play: chime, seconds: 4.6, level: 0.88 },
    cymbal: { play: cymbal, seconds: 4, level: 0.68 },
    fireworks: { play: fireworks, seconds: 4.6, level: 1.2 },
  };
})();
