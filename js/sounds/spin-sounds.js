globalThis.Doorprize = globalThis.Doorprize || {};

// The sounds of a running draw. Each one answers the same six cues, so it fits every
// design. "design" is missing here, because that sound belongs to the design itself.
(function () {
  const { voices } = globalThis.Doorprize;

  // Reels pass figures faster than a bell or a clock can follow.
  function createGate(now, seconds) {
    let last = -Infinity;
    return () => {
      const at = now();
      if (Math.abs(at - last) < seconds) return false;
      last = at;
      return true;
    };
  }

  const ROLL_STROKES = 26;

  // One second of snare: every stroke is a burst of rattling wires over a short skin tone.
  function paintRoll(samples, rate) {
    const length = Math.round(rate * 0.07);
    for (let stroke = 0; stroke < ROLL_STROKES; stroke += 1) {
      const from = Math.round(((stroke + Math.random() * 0.16) / ROLL_STROKES) * samples.length);
      const force = (stroke % 2 ? 0.78 : 1) * (0.85 + Math.random() * 0.15);
      for (let i = 0; i < length; i += 1) {
        const fade = Math.exp(-i / (rate * 0.013));
        const skin = Math.sin((i / rate) * Math.PI * 2 * 196) * 0.55;
        samples[(from + i) % samples.length] += force * fade * (skin + (Math.random() * 2 - 1) * 0.6);
      }
    }
  }

  function drums({ loop, tone, thud, sweep, now }) {
    let roll = null;
    function end() {
      roll?.stop(now());
      roll = null;
    }
    return {
      started() {
        end();
        roll = loop({ seconds: 1, paint: paintRoll, at: now() });
        roll?.level(0.3, now(), 0.5);
      },
      pulse() {},
      settling(seconds) { roll?.level(1, now(), seconds * 0.8); },
      revealed(index, isLast) {
        const at = now();
        if (isLast) end();
        const weight = isLast ? 1 : 0.6;
        tone({ type: 'sine', from: 150, to: 58, at, peak: 0.95 * weight, attack: 0.002, decay: 0.55 });
        thud({ frequency: 1500, sharpness: 0.7, at, peak: 0.9 * weight, decay: 0.12 });
        if (isLast) {
          thud({ frequency: 6800, sharpness: 0.5, at, peak: 0.7, decay: 1.4 });
          sweep({ from: 7200, to: 4200, at, seconds: 1.2, peak: 0.1 });
        }
      },
      finished: end,
      stopped: end,
    };
  }

  function sleigh(blocks) {
    const { now } = blocks;
    const isDue = createGate(now, 0.17);
    let beat = 0;
    const shake = (at, weight) => voices.jingle(blocks, at, weight);
    return {
      started() {
        beat = 0;
        for (let i = 0; i < 3; i += 1) shake(now() + i * 0.07, 0.6 + i * 0.2);
      },
      pulse(slowness) {
        if (!isDue()) return;
        beat += 1;
        shake(now(), (beat % 2 ? 1 : 0.6) * (0.75 + slowness * 0.45));
      },
      settling() {},
      revealed(index, isLast) {
        for (let i = 0; i < (isLast ? 7 : 3); i += 1) shake(now() + i * 0.065, isLast ? 1.35 - i * 0.12 : 1.1);
      },
      finished() {},
      stopped() {},
    };
  }

  function clock({ tone, thud, ringBell, now }) {
    const isDue = createGate(now, 0.24);
    let isTock = false;
    function click(weight) {
      const at = now();
      thud({ frequency: isTock ? 1900 : 2700, sharpness: 5, at, peak: 2.6 * weight, decay: 0.05 });
      tone({ type: 'triangle', from: isTock ? 760 : 1020, at, peak: 0.24 * weight, attack: 0.001, decay: 0.06 });
      isTock = !isTock;
    }
    return {
      started() {
        isTock = false;
        click(0.9);
      },
      pulse(slowness) {
        if (isDue()) click(0.75 + slowness * 0.5);
      },
      settling() {},
      revealed(index, isLast) {
        const at = now();
        ringBell(isLast ? 293.66 : 587.33, at, isLast ? 0.42 : 0.26, isLast ? 3.2 : 1.5);
        if (isLast) ringBell(587.33, at, 0.2, 2.4);
      },
      finished() {},
      stopped() {},
    };
  }

  // A turning figure over D and G that never settles, until the last digit answers it.
  const FIGURE = [587.33, 880, 739.99, 1174.66, 880, 739.99, 783.99, 1174.66, 987.77, 783.99, 880, 739.99];

  function musicBox({ tone, now }) {
    const isDue = createGate(now, 0.16);
    let step = 0;
    function tine(frequency, at, peak) {
      tone({ type: 'sine', from: frequency, at, peak, attack: 0.003, decay: 1.3 });
      tone({ type: 'sine', from: frequency * 2, at, peak: peak * 0.24, attack: 0.003, decay: 0.7 });
      tone({ type: 'sine', from: frequency * 6.27, at, peak: peak * 0.2, attack: 0.001, decay: 0.1 });
    }
    return {
      started() {
        step = 0;
        tine(587.33, now(), 0.3);
      },
      pulse(slowness) {
        if (!isDue()) return;
        tine(FIGURE[step % FIGURE.length], now(), 0.26 + slowness * 0.14);
        step += 1;
      },
      settling() {},
      revealed(index, isLast) {
        const chord = isLast ? [293.66, 587.33, 739.99, 880, 1174.66] : [587.33, 880];
        chord.forEach((frequency, i) => tine(frequency, now() + i * 0.06, 0.3));
      },
      finished() {},
      stopped() {},
    };
  }

  globalThis.Doorprize.spinSounds = {
    drums: { create: drums, level: 0.8 },
    sleigh: { create: sleigh, level: 1.4 },
    clock: { create: clock, level: 0.8 },
    musicBox: { create: musicBox, level: 0.85 },
  };
})();
