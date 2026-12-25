globalThis.Doorprize = globalThis.Doorprize || {};

// The sound desk. Every sound is synthesised from a few building blocks and plays on its
// own channel, so one sound can be made quieter or cut off without touching the others.
(function () {
  const SILENCE = 0.0001;
  const NOISE_SECONDS = 1;
  // A device that wakes up holds its clock still. Sounds asked for in that time are kept
  // and start with the clock, so the first press after opening the page is not silent.
  const WAKING_MS = 1500;

  // Handbells ring with a strong twelfth above the fundamental. The upper partials
  // are slightly sharp and die first, which separates a bell from an organ.
  const BELL_PARTIALS = [
    { ratio: 1, level: 1, decay: 1 },
    { ratio: 2.003, level: 0.22, decay: 0.7 },
    { ratio: 3.01, level: 0.42, decay: 0.55 },
    { ratio: 4.17, level: 0.12, decay: 0.3 },
    { ratio: 5.43, level: 0.1, decay: 0.2 },
  ];

  // The limiter lets the first milliseconds of a hard blow through. Above this height the
  // wave is rounded instead of cut, so nothing ever reaches full scale and crackles.
  const CEILING_KNEE = 0.8;
  const CEILING_ROOM = 0.18;
  const CEILING_CURVE = Float32Array.from({ length: 2049 }, (_, i) => {
    const input = i / 1024 - 1;
    const height = Math.abs(input);
    if (height <= CEILING_KNEE) return input;
    return Math.sign(input) * (CEILING_KNEE + CEILING_ROOM * Math.tanh((height - CEILING_KNEE) / CEILING_ROOM));
  });

  /** Everything between the channels and the loudspeaker, for a live or an offline context. */
  function createDesk(context) {
    const master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    const ceiling = context.createWaveShaper();
    ceiling.curve = CEILING_CURVE;
    master.connect(limiter).connect(ceiling).connect(context.destination);
    const noise = context.createBuffer(1, Math.round(context.sampleRate * NOISE_SECONDS), context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
    return { context, master, noise };
  }

  /**
   * One strip of the desk. `findDesk` returns the desk of the moment, or null while there
   * is no sound device. The blocks outlive a broken device, because they ask for it anew.
   */
  function createChannel(findDesk, isAudible = () => findDesk() !== null) {
    let output = null;
    let level = 1;
    let pretendedTime = null;
    const loops = new Set();

    function findOutput() {
      const { context, master } = findDesk();
      if (output === null || output.context !== context) {
        output = context.createGain();
        output.gain.value = level;
        output.connect(master);
      }
      return output;
    }

    const now = () => pretendedTime ?? findDesk()?.context.currentTime ?? 0;

    // Exponential ramps cannot touch zero, and a jump to or from it would click.
    function envelope({ at, peak, attack, hold = 0, decay, output: target }) {
      const gain = findDesk().context.createGain();
      gain.gain.setValueAtTime(SILENCE, at);
      gain.gain.exponentialRampToValueAtTime(peak, at + attack);
      if (hold > 0) gain.gain.setValueAtTime(peak, at + attack + hold);
      gain.gain.exponentialRampToValueAtTime(SILENCE, at + attack + hold + decay);
      gain.connect(target || findOutput());
      return gain;
    }

    function tone({ type, from, to, at, peak, attack, hold = 0, decay, output: target }) {
      if (!isAudible()) return;
      const oscillator = findDesk().context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, at);
      if (to) oscillator.frequency.exponentialRampToValueAtTime(to, at + decay * 0.6);
      oscillator.connect(envelope({ at, peak, attack, hold, decay, output: target }));
      oscillator.start(at);
      oscillator.stop(at + attack + hold + decay + 0.02);
    }

    function playNoise({ at, seconds, filter, gain }) {
      const { context, noise } = findDesk();
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.connect(filter).connect(gain);
      // A new place in the noise each time, otherwise repeated hits sound like a machine.
      source.start(at, Math.random() * NOISE_SECONDS * 0.8);
      source.stop(at + seconds);
    }

    function createFilter(type, frequency, sharpness) {
      const filter = findDesk().context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = sharpness;
      return filter;
    }

    function thud({ frequency, sharpness, at, peak, decay, output: target }) {
      if (!isAudible()) return;
      playNoise({
        at,
        seconds: decay + 0.02,
        filter: createFilter('bandpass', frequency, sharpness),
        gain: envelope({ at, peak, attack: 0.001, decay, output: target }),
      });
    }

    /** A rush of filtered noise that swells for a third of its length. */
    function sweep({ from, to, at, seconds, peak, output: target }) {
      if (!isAudible()) return;
      const filter = createFilter('bandpass', from, 0.9);
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
      playNoise({
        at,
        seconds: seconds + 0.02,
        filter,
        gain: envelope({ at, peak, attack: seconds / 3, decay: (seconds * 2) / 3, output: target }),
      });
    }

    function ringBell(frequency, at, peak, seconds, target) {
      for (const { ratio, level: share, decay } of BELL_PARTIALS) {
        tone({
          type: 'sine', from: frequency * ratio, at, peak: peak * share, attack: 0.004, decay: seconds * decay, output: target,
        });
      }
    }

    /**
     * A sound that repeats until it is stopped. `paint` fills one turn of samples, and the
     * returned handle steers the loudness while it runs. Null while nothing can play.
     */
    function loop({ seconds, paint, at, output: target }) {
      if (!isAudible()) return null;
      const { context } = findDesk();
      const buffer = context.createBuffer(1, Math.round(seconds * context.sampleRate), context.sampleRate);
      paint(buffer.getChannelData(0), context.sampleRate);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.setValueAtTime(SILENCE, at);
      let loudness = SILENCE;
      source.connect(gain).connect(target || findOutput());
      source.start(at);
      loops.add(source);
      source.addEventListener('ended', () => loops.delete(source));
      return {
        level(value, from, duration) {
          gain.gain.cancelScheduledValues(from);
          gain.gain.setValueAtTime(loudness, from);
          gain.gain.exponentialRampToValueAtTime(value, from + duration);
          loudness = value;
        },
        stop(from) {
          gain.gain.cancelScheduledValues(from);
          gain.gain.setTargetAtTime(0, from, 0.02);
          source.stop(from + 0.2);
        },
      };
    }

    return {
      blocks: {
        tone,
        thud,
        ringBell,
        sweep,
        loop,
        now,
        isAudible,
        get master() { return isAudible() ? findOutput() : null; },
      },
      /** Runs `play` as if the clock showed `time`, which plans a whole sequence at once. */
      pretend(time, play) {
        pretendedTime = time;
        try {
          play();
        } finally {
          pretendedTime = null;
        }
      },
      setLevel(value) {
        level = value;
        if (output) output.gain.value = value;
      },
      /** Fades out what is playing or planned. The next sound gets a fresh strip. */
      cut(timeConstant = 0.08) {
        if (output === null) return;
        const { currentTime } = output.context;
        output.gain.setTargetAtTime(0, currentTime, timeConstant);
        for (const source of loops) source.stop(currentTime + 0.5);
        output = null;
      },
    };
  }

  function createAudio() {
    let desk = null;
    let volume = 0.8;
    let muted = false;
    let wokenAt = -Infinity;

    // Hearing is roughly logarithmic, so a squared slider feels even.
    const targetGain = () => (muted ? 0 : volume * volume);

    function applyGain() {
      if (desk) desk.master.gain.setTargetAtTime(targetGain(), desk.context.currentTime, 0.02);
    }

    /** Opening the sound device can block for 0.4 s, so it happens before anyone presses. */
    function prepare() {
      const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioContextClass || desk) return;
      try {
        const context = new AudioContextClass();
        desk = createDesk(context);
        // A context that lost its device stays broken. The next gesture opens a new one.
        context.addEventListener('error', () => discard(context));
      } catch {
        // Without a sound device the show goes on silently. The next press tries again.
        return;
      }
      desk.master.gain.value = targetGain();
    }

    function discard(context) {
      if (desk?.context !== context) return;
      desk = null;
      context.close().catch(() => {});
    }

    /** Browsers only start sound from a gesture, so this runs on every press. */
    function unlock() {
      if (desk?.context.state === 'closed') desk = null;
      prepare();
      if (!desk || desk.context.state === 'running') return;
      const { context } = desk;
      if (globalThis.navigator.userActivation?.isActive ?? true) wokenAt = performance.now();
      context.resume().catch(() => discard(context));
    }

    const isWaking = () => performance.now() - wokenAt < WAKING_MS;
    const isAudible = () => desk !== null && (desk.context.state === 'running' || isWaking());

    return {
      prepare,
      unlock,
      isAudible,
      createChannel: () => createChannel(() => desk, isAudible),
      setVolume(value) { volume = value; applyGain(); },
      setMuted(value) { muted = value; applyGain(); },
    };
  }

  globalThis.Doorprize.audio = { createAudio, createChannel, createDesk };
})();
