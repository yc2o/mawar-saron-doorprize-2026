globalThis.Doorprize = globalThis.Doorprize || {};

// The change from one design to the next. The browser keeps a picture of the old stage
// while the new one is built, then the new one opens like a lit door around the draw
// button. The picture is a View Transition, styled in css/style.css. It is only decoration:
// whatever happens to it, the new design is in place when `run` is done.
(function () {
  // A page in front starts the change within a frame or two. Longer means it is stuck.
  const START_PATIENCE_MS = 1000;
  // The graphics card prepares a design when it is first shown, which can take a second.
  // The old picture stands still for that time instead of a change that stutters.
  const PREPARE_PATIENCE_MS = 2400;
  const SMOOTH_FRAME_MS = 45;
  // The card lags a few frames behind the page, so a stall shows late.
  const SMOOTH_FRAMES = 8;
  // The animations in the style sheet end well before this.
  const END_PATIENCE_MS = 2000;
  // The share of the arch, from its middle outwards, that has no soft edge.
  const CLEAR_SHARE = 0.72;

  const after = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

  async function framesAreSmooth(nextFrame) {
    let last = await nextFrame();
    for (let smooth = 0; smooth < SMOOTH_FRAMES;) {
      const now = await nextFrame();
      smooth = now - last < SMOOTH_FRAME_MS ? smooth + 1 : 0;
      last = now;
    }
  }

  const changeAnimations = () => document.getAnimations()
    .filter(({ effect }) => effect?.pseudoElement?.startsWith('::view-transition'));

  /** `onOpening` is called when the new picture begins to open. */
  function createDesignChange({ button, onOpening }) {
    const root = document.documentElement;
    let ticket = 0;
    let runs = 0;

    function placeArch() {
      const { left, top, width, height } = button.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + height / 2];
      const farthest = Math.hypot(Math.max(x, root.clientWidth - x), Math.max(y, root.clientHeight - y));
      const lengths = { x, y, from: width / 2, to: farthest / CLEAR_SHARE };
      for (const [name, value] of Object.entries(lengths)) root.style.setProperty(`--change-${name}`, `${value}px`);
      root.style.setProperty('--change-growth', lengths.to / lengths.from);
    }

    function leaveStage() {
      root.classList.remove('is-changing-design', 'is-opening-design', 'is-calm-change');
    }

    async function animate(replace, isCalm) {
      let isOver = false;
      let started;
      const hasStarted = new Promise((resolve) => { started = resolve; });
      leaveStage();
      placeArch();
      root.classList.add('is-changing-design');
      root.classList.toggle('is-calm-change', isCalm);
      const transition = document.startViewTransition(() => {
        replace();
        if (!isOver) root.classList.add('is-opening-design');
        started();
      });
      const finished = transition.finished.catch(() => {});
      const isShowing = transition.ready.then(() => true, () => false);
      await Promise.race([hasStarted, after(START_PATIENCE_MS)]);
      replace();
      if (await Promise.race([isShowing, after(START_PATIENCE_MS)])) {
        const animations = changeAnimations();
        for (const animation of animations) animation.pause();
        // A slow display may never produce eight smooth frames, even after the transition ends.
        let frame;
        const nextFrame = () => new Promise((resolve) => { frame = requestAnimationFrame(resolve); });
        await Promise.race([framesAreSmooth(nextFrame), finished, after(PREPARE_PATIENCE_MS)]);
        cancelAnimationFrame(frame);
        for (const animation of animations) animation.play();
        if (!isCalm) onOpening();
        await Promise.race([finished, after(END_PATIENCE_MS)]);
      }
      isOver = true;
      transition.skipTransition();
    }

    return {
      isRunning: () => runs > 0,
      /** Calls `build` once, unless a newer run took over, and resolves when all is still. */
      async run(build, { isCalm }) {
        ticket += 1;
        const own = ticket;
        let isReplaced = false;
        const replace = () => {
          if (isReplaced) return;
          isReplaced = true;
          if (own !== ticket) return;
          try {
            build();
          } catch (error) {
            console.error(error);
          }
        };
        runs += 1;
        try {
          if (document.startViewTransition && !document.hidden) await animate(replace, isCalm);
        } catch (error) {
          console.error(error);
        }
        replace();
        runs -= 1;
        if (runs === 0) leaveStage();
      },
    };
  }

  globalThis.Doorprize.designChange = { createDesignChange };
})();
