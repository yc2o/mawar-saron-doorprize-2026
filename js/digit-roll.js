globalThis.Doorprize = globalThis.Doorprize || {};

// Figures that roll and stop, one place per digit, for every design that shows them its own
// way. The movement comes from reel-motion.js. This file reads it as figures and reports the
// beats and the reveals, so all designs share one rhythm and one sound.
(function () {
  const { reelMotion } = globalThis.Doorprize;

  const SPEED_SAMPLE_SECONDS = 0.02;
  // The last place counts as slow below this speed, in figures per second.
  const SLOW_SPEED = 9;

  const figureOf = (position) => ((position % 10) + 10) % 10;

  /**
   * Times are seconds since the press. `fromDigits` are the figures showing then, one per
   * place. `emit.pulse(slowness)` and `emit.reveal(index, isLast)` are called by `step`.
   */
  function createRoll({ fromDigits, emit }) {
    const motion = reelMotion.createSpin(fromDigits);
    const last = fromDigits.length - 1;
    const passed = Array(fromDigits.length).fill(null);
    const revealed = Array(fromDigits.length).fill(false);

    const speedOf = (index, time) => (
      motion.position(index, time) - motion.position(index, time - SPEED_SAMPLE_SECONDS)) / SPEED_SAMPLE_SECONDS;

    function emitBeats(time) {
      for (let index = 0; index <= last; index += 1) {
        const nearest = Math.floor(motion.position(index, time) + 0.5);
        if (passed[index] !== null && nearest > passed[index] && time < motion.contactAt(index)) {
          const isAlone = index === last && time > motion.restAt(last - 1);
          emit.pulse(isAlone ? 1 - Math.min(1, speedOf(index, time) / SLOW_SPEED) : 0);
        }
        passed[index] = nearest;
      }
    }

    function emitReveals(time) {
      for (let index = 0; index <= last; index += 1) {
        if (revealed[index] || time < motion.contactAt(index)) continue;
        revealed[index] = true;
        emit.reveal(index, index === last);
      }
    }

    return {
      settle: motion.settle,
      /**
       * `figure` is the figure last passed, `next` the one after it and `blend` the way
       * between them, 0 to 1. From its reveal on a place never shows less than its final
       * digit, although the movement still swings until it rests.
       */
      at(index, time) {
        const position = time < motion.contactAt(index)
          ? motion.position(index, time)
          : Math.max(motion.position(index, time), motion.position(index, Infinity));
        const whole = Math.floor(position);
        return {
          figure: figureOf(whole),
          next: figureOf(whole + 1),
          blend: position - whole,
          speed: Math.abs(speedOf(index, time)),
          isResting: time >= motion.restAt(index),
        };
      },
      restAt: motion.restAt,
      /** Belongs in every frame. A step after a stall makes up for all missed reveals. */
      step(time) {
        emitBeats(time);
        emitReveals(time);
      },
      /** The movement itself, for a picture that needs positions instead of figures. */
      motion,
    };
  }

  globalThis.Doorprize.digitRoll = { createRoll };
})();
