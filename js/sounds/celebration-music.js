globalThis.Doorprize = globalThis.Doorprize || {};

// The music for a drawn number: old carols in the public domain, each with its own voice.
// All of them stand in D major, so any of them can play together, also with the sound
// effects. `seconds` is the length and `level` evens out the loudness, measured with the
// K-weighting of ITU-R BS.1770.
(function () {
  const { jingle, pitch, tine, trumpet } = globalThis.Doorprize.voices;

  /** Reads a part written as "note:beats", where "-" is a rest. */
  function readPart(text) {
    let beat = 0;
    return text.trim().split(/\s+/).flatMap((entry) => {
      const [note, beats] = entry.split(':');
      const start = beat;
      beat += Number(beats);
      return note === '-' ? [] : [{ frequency: pitch(note), beat: start, beats: Number(beats) }];
    });
  }

  function playPart(text, start, beatSeconds, play) {
    for (const { frequency, beat, beats } of readPart(text)) play(frequency, start + beat * beatSeconds, beats * beatSeconds);
  }

  // "Joy to the world, the Lord is come". Each entry holds the melody note with its
  // harmony, then the start and the length in quarter notes.
  const JOY_QUARTER = 0.5;
  const JOY = [
    [['D6', 'F#6', 'D4'], 0, 1],
    [['C#6'], 1, 0.75],
    [['B5'], 1.75, 0.25],
    [['A5', 'D5', 'A4'], 2, 1.5],
    [['G5'], 3.5, 0.5],
    [['F#5', 'D5', 'A4'], 4, 1],
    [['E5', 'A4'], 5, 1],
    [['D5', 'F#5', 'A5', 'D4'], 6, 3],
  ];

  function joy({ ringBell }, start) {
    for (const [notes, beat, length] of JOY) {
      notes.forEach((note, voice) => {
        ringBell(pitch(note), start + beat * JOY_QUARTER, voice === 0 ? 0.26 : 0.09, 2.4 + length * 1.1);
      });
    }
  }

  // "Silent night, holy night, all is calm, all is bright, sleep in heavenly peace, sleep
  // in heavenly peace" in 6/8, counted in eighths.
  const SILENT_EIGHTH = 0.29;
  const SILENT_MELODY = [
    ['A5', 0], ['B5', 1.5], ['A5', 2], ['F#5', 3],
    ['A5', 6], ['B5', 7.5], ['A5', 8], ['F#5', 9],
    ['E6', 12], ['E6', 14], ['C#6', 15],
    ['D6', 18], ['D6', 20], ['A5', 21],
    ['E6', 24], ['E6', 26], ['G6', 27], ['E6', 28.5], ['C#6', 29],
    ['D6', 30], ['F#6', 33],
    ['D6', 36], ['A5', 37.5], ['F#5', 38], ['A5', 39], ['G5', 40.5], ['E5', 41],
    ['D5', 42],
  ];
  // One broken chord for each half of a bar.
  const SILENT_ACCOMPANIMENT = [
    ['D4', 'A4', 'D5'], ['D4', 'A4', 'D5'], ['D4', 'A4', 'D5'], ['D4', 'A4', 'D5'],
    ['A3', 'E4', 'C#5'], ['A3', 'E4', 'C#5'], ['D4', 'A4', 'F#5'], ['D4', 'A4', 'F#5'],
    ['A3', 'E4', 'G4'], ['A3', 'E4', 'G4'], ['D4', 'A4', 'F#5'], ['D4', 'A4', 'F#5'],
    ['A3', 'F#4', 'D5'], ['A3', 'G4', 'C#5'], ['D3', 'A3', 'F#4'],
  ];

  function silentNight(blocks, start) {
    for (const [note, eighth] of SILENT_MELODY) tine(blocks, pitch(note), start + eighth * SILENT_EIGHTH, 0.34);
    SILENT_ACCOMPANIMENT.forEach((chord, half) => {
      chord.forEach((note, i) => tine(blocks, pitch(note), start + (half * 3 + i) * SILENT_EIGHTH, 0.11));
    });
    // The keynote rings on after the other tines have died away.
    const [keynote, at] = SILENT_MELODY.at(-1);
    blocks.tone({
      type: 'sine', from: pitch(keynote), at: start + at * SILENT_EIGHTH, peak: 0.14, attack: 0.003, decay: 2.6,
    });
  }

  // "Jingle bells, jingle bells, jingle all the way", the whole chorus.
  const JINGLE_BEAT = 0.27;
  const JINGLE_MELODY = `
    F#5:1 F#5:1 F#5:2 F#5:1 F#5:1 F#5:2 F#5:1 A5:1 D5:1.5 E5:0.5 F#5:4
    G5:1 G5:1 G5:1.5 G5:0.5 G5:1 F#5:1 F#5:1 F#5:0.5 F#5:0.5 A5:1 A5:1 G5:1 E5:1 D5:4`;
  const JINGLE_BASS = `
    D4:2 A3:2 D4:2 A3:2 D4:2 A3:2 D4:2 A3:2 G3:2 D4:2 D4:2 A3:2 A3:2 C#4:2 D4:2 D3:2`;
  const JINGLE_BEATS = 32;

  function jingleBells(blocks, start) {
    playPart(JINGLE_MELODY, start, JINGLE_BEAT, (frequency, at) => blocks.ringBell(frequency * 2, at, 0.24, 1.1));
    playPart(JINGLE_MELODY, start, JINGLE_BEAT, (frequency, at) => tine(blocks, frequency, at, 0.16));
    playPart(JINGLE_BASS, start, JINGLE_BEAT, (frequency, at) => tine(blocks, frequency, at, 0.2));
    for (let beat = 0; beat < JINGLE_BEATS; beat += 1) jingle(blocks, start + beat * JINGLE_BEAT, beat % 2 ? 0.22 : 0.4);
  }

  // "Deck the halls with boughs of holly, fa la la la la, la la la la".
  const DECK_BEAT = 0.4;
  const DECK_MELODY = `
    A5:1.5 G5:0.5 F#5:1 E5:1 D5:1 E5:1 F#5:1 D5:1
    E5:0.5 F#5:0.5 G5:0.5 E5:0.5 F#5:1.5 E5:0.5 D5:1 C#5:1 D5:2`;
  const DECK_BASS = 'D3:1 A3:1 D4:1 A3:1 D3:1 A3:1 D4:1 A3:1 A3:1 C#4:1 D4:1 D3:1 A3:1 A3:1 D3:2';

  // A string that a quill plucks: every partial is there at once, the high ones fade first.
  function pluck({ tone }, frequency, at, peak) {
    [1, 0.7, 0.62, 0.4, 0.3, 0.2].forEach((share, i) => {
      tone({
        type: 'sine', from: frequency * (i + 1), at, peak: peak * share, attack: 0.002, decay: 1.5 / (1 + i * 0.6),
      });
    });
  }

  function deckTheHalls(blocks, start) {
    playPart(DECK_MELODY, start, DECK_BEAT, (frequency, at) => pluck(blocks, frequency, at, 0.2));
    playPart(DECK_MELODY, start, DECK_BEAT, (frequency, at) => pluck(blocks, frequency / 2, at + 0.012, 0.08));
    playPart(DECK_BASS, start, DECK_BEAT, (frequency, at) => pluck(blocks, frequency, at, 0.12));
  }

  // "O come, all ye faithful, joyful and triumphant", then the end of the refrain, "O come
  // let us adore him, Christ the Lord".
  const FAITHFUL_BEAT = 0.34;
  const FAITHFUL_MELODY = `
    D5:1 D5:2 A4:1 D5:1 E5:2 A4:2 F#5:1 E5:1 F#5:1 G5:1 F#5:2 E5:1
    F#5:1 G5:1 F#5:1 E5:1 D5:1 C#5:2 D5:1 G5:1 F#5:2 E5:1.5 D5:0.5 D5:3`;
  const FAITHFUL_ALTO = `
    A4:1 A4:2 F#4:1 A4:1 B4:2 A4:2 A4:1 A4:1 A4:1 B4:1 A4:2 A4:1
    D5:1 A4:1 A4:1 A4:1 G4:1 A4:2 A4:1 B4:1 A4:2 A4:1.5 F#4:0.5 F#4:3`;
  const FAITHFUL_BASS = `
    D3:1 D3:2 D3:1 D3:1 D3:2 C#3:2 D3:1 C#3:1 D3:1 G2:1 A2:2 A2:1
    D3:1 E3:1 D3:1 C#3:1 B2:1 A2:2 F#2:1 G2:1 A2:2 A2:1.5 D3:0.5 D3:3`;

  function faithful(blocks, start) {
    const speak = (peak) => (frequency, at, seconds) => trumpet(blocks, frequency, at, seconds, peak);
    playPart(FAITHFUL_MELODY, start, FAITHFUL_BEAT, speak(0.11));
    playPart(FAITHFUL_ALTO, start, FAITHFUL_BEAT, speak(0.05));
    playPart(FAITHFUL_BASS, start, FAITHFUL_BEAT, speak(0.07));
  }

  // "Gloria in excelsis Deo", the refrain that everybody knows this carol by.
  const GLORIA_BEAT = 0.36;
  const GLORIA_MELODY = `
    A5:2 B5:0.5 A5:0.5 G5:0.5 F#5:0.5 G5:2 A5:0.5 G5:0.5 F#5:0.5 E5:0.5 F#5:2 G5:0.5 F#5:0.5 E5:0.5 D5:0.5
    E5:1.5 A4:0.5 A4:2 D5:1 E5:1 F#5:1 G5:1 F#5:2 E5:2 D5:4`;
  const GLORIA_LOWER = `
    F#4:4 B4:2 D5:2 A4:4 A4:2 E4:2
    F#4:1 A4:1 D5:2 D5:2 C#5:2 A4:4`;
  const GLORIA_BASS = 'D3:4 G3:4 D3:4 A3:2 A2:2 D3:2 D3:2 A2:4 D3:4';

  // Three singers who never agree on the exact pitch sound like many.
  function sing({ tone }, frequency, at, seconds, peak) {
    for (const drift of [0.9965, 1, 1.0038]) {
      [1, 0.45, 0.3, 0.12].forEach((share, i) => {
        tone({
          type: 'sine', from: frequency * drift * (i + 1), at, peak: (peak * share) / 2, attack: 0.05, hold: Math.max(0.02, seconds - 0.12), decay: 0.36,
        });
      });
    }
  }

  function gloria(blocks, start) {
    const voice = (peak) => (frequency, at, seconds) => sing(blocks, frequency, at, seconds, peak);
    playPart(GLORIA_MELODY, start, GLORIA_BEAT, voice(0.24));
    playPart(GLORIA_LOWER, start, GLORIA_BEAT, voice(0.1));
    playPart(GLORIA_BASS, start, GLORIA_BEAT, voice(0.12));
  }

  globalThis.Doorprize.celebrationMusic = {
    joy: { play: joy, seconds: 8.1, level: 1 },
    silentNight: { play: silentNight, seconds: 14.4, level: 1.02 },
    jingleBells: { play: jingleBells, seconds: 9.9, level: 1 },
    deckTheHalls: { play: deckTheHalls, seconds: 6.9, level: 1.2 },
    faithful: { play: faithful, seconds: 11.1, level: 1 },
    gloria: { play: gloria, seconds: 11, level: 1 },
  };
})();
