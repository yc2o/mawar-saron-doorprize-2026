globalThis.Doorprize = globalThis.Doorprize || {};

// Decides which of the chosen sounds play for a draw and how loud each of them is.
(function () {
  const { celebrationEffects, celebrationMusic, presets, spinSounds } = globalThis.Doorprize;
  const CELEBRATION = { celebrationMusic, celebrationEffects };

  const LEAD_SECONDS = 0.04;
  // Music and effect at the same time: the tune leads, and both together are about as loud
  // as one of them alone.
  const WITH_BOTH = { celebrationMusic: 0.88, celebrationEffects: 0.48 };

  // A draw in four seconds, for listening to a spin sound in the settings: the cue, the
  // moment, and what it is told.
  const REHEARSAL_SECONDS = 4.4;
  const REHEARSAL = [
    ['started', 0],
    ...Array.from({ length: 22 }, (_, i) => ['pulse', 0.12 + i * 0.075, 0]),
    ['settling', 1.4, 2.1],
    ['revealed', 1.8, 0, false],
    ['pulse', 1.95, 0.2], ['pulse', 2.1, 0.3], ['pulse', 2.28, 0.4],
    ['revealed', 2.4, 1, false],
    ['pulse', 2.6, 0.6], ['pulse', 2.88, 0.8], ['pulse', 3.2, 1],
    ['revealed', 3.5, 2, true],
    ['finished', 3.8],
  ].sort((a, b) => a[1] - b[1]);

  /**
   * `sound.createChannel` gives every preset its own strip. `findDesignCues` and
   * `findDesignLevel` ask for the sound of the design on the stage, which plays on
   * `designBlocks`.
   */
  function createSoundboard({ sound, findDesignCues, findDesignLevel }) {
    const chooseSpin = presets.createChooser();
    const chooseMusic = presets.createChooser();
    const chooseEffects = presets.createChooser();
    const channelsFor = (name) => Object.fromEntries(presets.GROUPS[name].ids.map((id) => [id, sound.createChannel()]));
    const spinChannels = channelsFor('spinSounds');
    const celebrationChannels = { celebrationMusic: channelsFor('celebrationMusic'), celebrationEffects: channelsFor('celebrationEffects') };
    const changeChannel = sound.createChannel();
    const spinCues = Object.fromEntries(Object.entries(spinSounds)
      .map(([id, { create }]) => [id, create(spinChannels[id].blocks)]));
    let active = [];

    const cuesOf = (id) => (id === 'design' ? findDesignCues() : spinCues[id]);

    // Sounds that have nothing to do with each other add up by their power, so this keeps
    // several of them about as loud as one.
    const share = (ids) => 1 / Math.sqrt(ids.length);

    function setSpinLevels(ids) {
      for (const id of ids) {
        const level = id === 'design' ? findDesignLevel() : spinSounds[id].level;
        spinChannels[id].setLevel(level * share(ids));
      }
    }

    // A sound that fails must never stop the draw.
    function attempt(play) {
      try {
        play();
      } catch (error) {
        console.error(error);
      }
    }

    function cue(name, ...details) {
      for (const id of active) attempt(() => cuesOf(id)[name](...details));
    }

    function playCelebration(group, ids, balance = 1) {
      for (const id of ids) {
        const preset = CELEBRATION[group]?.[id];
        if (!preset) continue;
        const { play, level } = preset;
        const channel = celebrationChannels[group][id];
        channel.setLevel(level * share(ids) * balance);
        attempt(() => play(channel.blocks, channel.blocks.now() + LEAD_SECONDS));
      }
    }

    function rehearseSpin(ids) {
      setSpinLevels(ids);
      for (const id of ids) {
        const { blocks, pretend } = spinChannels[id];
        const start = blocks.now() + LEAD_SECONDS;
        for (const [name, moment, ...details] of REHEARSAL) {
          attempt(() => pretend(start + moment, () => cuesOf(id)[name](...details)));
        }
      }
    }

    function silence(celebrationFade) {
      active = [];
      for (const channel of Object.values(spinChannels)) channel.cut();
      for (const channel of Object.values(celebrationChannels).flatMap(Object.values)) channel.cut(celebrationFade);
    }

    return {
      designBlocks: spinChannels.design.blocks,
      startSpin(group) {
        // Let the previous celebration fade under the opening second of the draw.
        silence(0.3);
        active = chooseSpin(group);
        setSpinLevels(active);
        cue('started');
      },
      cue,
      /** The air that moves while a new design opens. It ends before the draw is loud. */
      openDesign() {
        const { blocks } = changeChannel;
        const at = blocks.now() + LEAD_SECONDS;
        attempt(() => {
          blocks.sweep({ from: 320, to: 2100, at, seconds: 1.15, peak: 0.24 });
          blocks.sweep({ from: 180, to: 520, at, seconds: 1.3, peak: 0.2 });
        });
      },
      celebrate(music, effects) {
        const chosen = { celebrationMusic: chooseMusic(music), celebrationEffects: chooseEffects(effects) };
        const hasBoth = Object.values(chosen).every((ids) => ids.length > 0);
        for (const [group, ids] of Object.entries(chosen)) playCelebration(group, ids, hasBoth ? WITH_BOTH[group] : 1);
      },
      silence,
      /** Plays the named presets of one group as a sample and returns its length in seconds. */
      sample(name, ids) {
        silence();
        if (name === 'spinSounds') {
          rehearseSpin(ids);
          return REHEARSAL_SECONDS;
        }
        playCelebration(name, ids);
        return Math.max(0, ...ids.map((id) => CELEBRATION[name]?.[id]?.seconds ?? 0));
      },
      testVolume() {
        silence();
        const channel = celebrationChannels.celebrationMusic.joy;
        channel.setLevel(1);
        const { blocks } = channel;
        blocks.ringBell(1174.66, blocks.now() + LEAD_SECONDS, 0.34, 3.2);
      },
    };
  }

  globalThis.Doorprize.soundboard = { createSoundboard };
})();
