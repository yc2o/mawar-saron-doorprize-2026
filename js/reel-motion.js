globalThis.Doorprize = globalThis.Doorprize || {};

// Reel positions are a pure function of elapsed time. A dropped frame or a hidden
// tab therefore skips pictures, never figures, and the reels always rest on the
// digits they were given. Positions are measured in figures: position 7 shows a 7
// in the middle of the opening, 7.5 shows the seam between 7 and 8.
(function () {
  const WIND_UP_SECONDS = 0.3;
  const WIND_UP_FIGURES = 0.34;
  const ACCELERATION_SECONDS = 0.6;
  const START_STAGGER_SECONDS = 0.07;
  // Slightly different speeds keep neighbouring reels from moving as one sheet.
  const CRUISE_SPEEDS = [15, 16.4, 14.4, 15.7, 16.9, 15.2];

  const BOUNCE_SECONDS = 0.3;
  const BOUNCE_RADIANS = 24;
  const BOUNCE_DAMPING = 9;

  const BRAKE = { seconds: 1, contactSpeed: 3.4 };
  const CRAWL = { seconds: 4.4, contactSpeed: 0.45 };

  const MANUAL_SETTLE_SECONDS = 4.8;
  const FIRST_REST = 0.3;
  const LAST_BUT_ONE_REST = 0.54;

  const smoothstep = (x) => x * x * (3 - 2 * x);
  const modulo = (value, size) => ((value % size) + size) % size;

  /** Seconds between the start of settling and the last reel at rest. */
  function settleSeconds(stopMode, spinSeconds, reels) {
    const extra = 0.35 * (reels - 3);
    if (stopMode === 'manual') return MANUAL_SETTLE_SECONDS + extra;
    return Math.min(5.2 + extra, Math.max(1.9, spinSeconds * 0.6));
  }

  // The last gap is the longest, because that is where the hall holds its breath.
  function restShares(reels) {
    return Array.from({ length: reels }, (_, i) => {
      if (i === reels - 1) return 1;
      return FIRST_REST + (LAST_BUT_ONE_REST - FIRST_REST) * (i / (reels - 2));
    });
  }

  function cruiseOffset(speed, elapsed) {
    if (elapsed <= 0) return 0;
    if (elapsed < WIND_UP_SECONDS) return -WIND_UP_FIGURES * smoothstep(elapsed / WIND_UP_SECONDS);
    const running = elapsed - WIND_UP_SECONDS;
    if (running < ACCELERATION_SECONDS) {
      return (speed * running * running) / (2 * ACCELERATION_SECONDS) - WIND_UP_FIGURES;
    }
    return speed * (running - ACCELERATION_SECONDS / 2) - WIND_UP_FIGURES;
  }

  // Figures still to travel at a given time before contact. The two polynomials are
  // integrals of speed ramps: 1-(1-x)^2 stops briskly, 1-(1-x^2)^2 stays almost still
  // near zero, which makes the last reel creep through its final figures.
  function remainingFigures(reel, before) {
    const window = Math.min(before, reel.window);
    const x = window / reel.window;
    const ramp = reel.crawls ? (2 * x ** 3) / 3 - x ** 5 / 5 : x * x - x ** 3 / 3;
    return reel.contactSpeed * window
      + (reel.speed - reel.contactSpeed) * reel.window * ramp
      + reel.speed * (before - window);
  }

  function planReel({ digit, speed, position, start, rest, crawls }) {
    const { seconds, contactSpeed } = crawls ? CRAWL : BRAKE;
    const contact = rest - BOUNCE_SECONDS;
    const span = contact - start;
    const reel = { crawls, speed, contactSpeed, start, contact, rest, window: Math.min(span, seconds) };
    // The figure that lines up at contact rarely matches the speed profile, so the
    // difference is spread over the fast part of the travel where the blur hides it.
    // Slowing down is limited, otherwise a reel could be seen running backwards.
    reel.blend = span * 0.65;
    const natural = position + remainingFigures(reel, span);
    const slowest = natural - Math.min(5, 0.27 * speed * reel.blend);
    const lowest = Math.ceil(slowest);
    reel.target = lowest + modulo(digit - lowest, 10);
    reel.correction = reel.target - natural;
    return reel;
  }

  function settlingPosition(reel, time) {
    if (time >= reel.rest) return reel.target;
    const bounce = time - reel.contact;
    if (bounce >= 0) {
      const fade = Math.exp(-BOUNCE_DAMPING * bounce) * (1 - bounce / BOUNCE_SECONDS);
      return reel.target + (reel.contactSpeed / BOUNCE_RADIANS) * Math.sin(BOUNCE_RADIANS * bounce) * fade;
    }
    const blended = smoothstep(Math.min(1, (time - reel.start) / reel.blend));
    return reel.target - remainingFigures(reel, -bounce) - reel.correction * (1 - blended);
  }

  /**
   * Times are seconds since the press. `fromDigits` are the figures showing when the
   * spin starts, one per reel.
   */
  function createSpin(fromDigits) {
    const reels = fromDigits.length;
    let plans = null;

    function cruisePosition(index, time) {
      return fromDigits[index]
        + cruiseOffset(CRUISE_SPEEDS[index], time - index * START_STAGGER_SECONDS);
    }

    return {
      reels,
      settle(digits, start, seconds) {
        const shares = restShares(reels);
        plans = digits.map((digit, index) => planReel({
          digit,
          speed: CRUISE_SPEEDS[index],
          position: cruisePosition(index, start),
          start,
          rest: start + seconds * shares[index],
          crawls: index === reels - 1,
        }));
      },
      isSettling: () => plans !== null,
      position(index, time) {
        return plans && time >= plans[index].start
          ? settlingPosition(plans[index], time)
          : cruisePosition(index, time);
      },
      contactAt: (index) => (plans ? plans[index].contact : Infinity),
      restAt: (index) => (plans ? plans[index].rest : Infinity),
    };
  }

  globalThis.Doorprize.reelMotion = {
    SPIN_UP_SECONDS: WIND_UP_SECONDS + ACCELERATION_SECONDS,
    settleSeconds,
    createSpin,
  };
})();
