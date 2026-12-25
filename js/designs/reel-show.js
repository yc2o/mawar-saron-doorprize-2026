globalThis.Doorprize = globalThis.Doorprize || {};

// The show shared by every design with digit reels. A design only adds the ground behind
// the panel: an object with rebuild(geometry, tokens, pixelRatio), paint(light, reels)
// and warmUp().
(function () {
  const { arch, digitRoll, reelMotion, reels } = globalThis.Doorprize;

  const LOCK_FADE_SECONDS = 0.45;
  const DIM_SECONDS = 0.8;
  const CALM_FADE_SECONDS = 0.45;
  const TICK_GAP_SECONDS = 0.062;
  const MOST_REELS = 6;
  // One figure turns the light by this share of a circle. At cruising speed a pane
  // brightens about 0.8 times per second.
  const TURNS_PER_FIGURE = 1 / 40;

  const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  const darkness = () => ({ locks: Array(MOST_REELS).fill(0), turns: 0, travel: 0, full: 0 });

  function createReelCues({ tone, thud, now, isAudible }) {
    let lastTick = -1;
    return {
      started() {},
      pulse(slowness) {
        const at = now();
        // Compared without direction, because a sample in the settings plans ahead and a
        // new sound device starts its clock again at zero.
        if (!isAudible() || Math.abs(at - lastTick) < TICK_GAP_SECONDS) return;
        lastTick = at;
        thud({ frequency: 2300 - 900 * slowness, sharpness: 3, at, peak: 0.8 + 1.4 * slowness, decay: 0.035 + 0.03 * slowness });
        tone({ type: 'triangle', from: 1250 - 450 * slowness, at, peak: 0.08 + 0.2 * slowness, attack: 0.001, decay: 0.045 });
      },
      settling() {},
      revealed(index, isLast) {
        const at = now();
        const weight = isLast ? 1 : 0.72;
        tone({ type: 'sine', from: 190, to: 74, at, peak: 0.95 * weight, attack: 0.002, decay: isLast ? 0.7 : 0.42 });
        tone({ type: 'triangle', from: 410, to: 250, at, peak: 0.35 * weight, attack: 0.001, decay: 0.12 });
        thud({ frequency: 820, sharpness: 1.4, at, peak: 1.3 * weight, decay: 0.08 });
      },
      finished() {},
      stopped() {},
    };
  }

  function createReelShow({ stage, layer, blocks, emit }, { createGround, frameParts }) {
    const board = stage.querySelector('#board');
    const title = stage.querySelector('#title');
    const canvas = stage.querySelector('#reels');
    const button = stage.querySelector('#spin');
    const ground = createGround(layer);
    const frame = arch.create(frameParts);
    layer.append(frame);
    const view = reels.createReels(canvas);

    let count = 0;
    let rise = 0;
    let light = darkness();
    let act = null;
    let needsWarmUp = false;
    let warmUpFrame = 0;

    const leadWidth = () => Number.parseFloat(getComputedStyle(canvas).borderTopWidth);
    const paintLight = () => ground.paint(light, count);

    function boxWithin(element, origin) {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left - origin.left,
        top: rect.top - origin.top,
        right: rect.right - origin.left,
        bottom: rect.bottom - origin.top,
        width: rect.width,
        height: rect.height,
      };
    }

    // The ground is generated around the controls that CSS has already placed: its heart
    // is the draw button, one of its rings touches the top of the panel, and its rim
    // leaves the wall free where the tool buttons sit.
    function measureStage() {
      const origin = stage.getBoundingClientRect();
      const heart = boxWithin(button, origin);
      const panel = boxWithin(board, origin);
      const lead = leadWidth();
      const transom = canvas.getBoundingClientRect().top - origin.top;
      const centre = { x: (heart.left + heart.right) / 2, y: (heart.top + heart.bottom) / 2 };
      const hub = heart.width / 2 + lead * 1.4;
      const nearestTool = Math.min(...[...stage.querySelectorAll('.tools .tool')]
        .filter((tool) => !tool.hidden)
        .map((tool) => {
          const box = boxWithin(tool, origin);
          const [dx, dy] = [(box.left + box.right) / 2 - centre.x, (box.top + box.bottom) / 2 - centre.y];
          return Math.hypot(dx, dy) - box.width / 2;
        }));
      const isAboveHeart = Math.abs((panel.left + panel.right) / 2 - centre.x) < 2;
      // Beside the panel there is no arch to follow, so the ground just outgrows the screen.
      const radius = isAboveHeart ? centre.y - panel.top : origin.height * 1.5;
      const rim = isAboveHeart ? Math.max(nearestTool - lead * 2, radius * 1.06) : radius * 1.2;
      return {
        width: origin.width, height: origin.height, opening: panel, lead, transom, centre, hub, arch: radius, rim, isAboveHeart,
      };
    }

    function drawFrame({ opening, lead, transom, centre, isAboveHeart }) {
      const half = (opening.right - opening.left) / 2;
      const radius = centre.y - opening.top;
      const concentricRise = isAboveHeart && radius > half ? radius - Math.sqrt(radius ** 2 - half ** 2) : Infinity;
      // Wide panels would cut through the reels with a concentric arch, so theirs is flatter.
      rise = Math.min(concentricRise, transom - opening.top - lead * 1.2, half);
      // A long first line would run through the arch, so the arch gives way to it.
      rise = arch.riseAbove(title.children, board.getBoundingClientRect(), rise, { margin: lead, lowest: lead });
      arch.draw(frame, opening, rise);
    }

    function moveLight(time) {
      const { roll, struckAt, dimming, isCalm } = act;
      const fading = 1 - easeOut(time / DIM_SECONDS);
      light = {
        full: dimming.full * fading,
        locks: Array.from({ length: MOST_REELS }, (_, index) => {
          const since = time - (struckAt[index] ?? Infinity);
          const lit = since >= 0 ? easeOut(since / LOCK_FADE_SECONDS) : 0;
          return Math.max(lit, dimming.locks[index] * fading);
        }),
        turns: roll.motion.position(count - 1, time) * TURNS_PER_FIGURE,
        travel: isCalm ? 0 : easeOut(time / 1.2),
      };
      paintLight();
    }

    // Without rolling, a reel is blank while it is undecided and its digit fades in.
    function fadeReels(time) {
      const { roll, digits } = act;
      if (digits) view.setDigits(digits);
      view.drawStill((index) => {
        const arriving = 1 - (roll.restAt(index) - time) / CALM_FADE_SECONDS;
        const leaving = 1 - time / CALM_FADE_SECONDS;
        return Math.min(1, Math.max(0, digits ? arriving : leaving));
      });
    }

    return {
      settleSeconds: reelMotion.settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        count = digitCount;
        const geometry = measureStage();
        drawFrame(geometry);
        ground.rebuild(geometry, tokens, pixelRatio);
        view.rebuild({
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          reels: count,
          pixelRatio,
          divider: geometry.lead,
          fontFamily,
          tokens,
        });
        needsWarmUp = true;
      },
      rest(digits) {
        view.setDigits(digits || Array(count).fill(0));
        view.drawStill(() => 1);
        light = darkness();
        // Browsers finish an off-screen picture only when it is first shown. Showing every
        // lit pane almost invisibly for one frame moves that work away from the first spin.
        if (needsWarmUp) {
          needsWarmUp = false;
          ground.warmUp();
          warmUpFrame = requestAnimationFrame(paintLight);
        } else {
          paintLight();
        }
      },
      begin({ isCalm }) {
        const struckAt = Array(count).fill(Infinity);
        act = {
          roll: digitRoll.createRoll({
            fromDigits: view.showing(),
            emit: {
              pulse(slowness) {
                if (!isCalm) emit.pulse(slowness);
              },
              reveal(index, isLast) {
                struckAt[index] = act.time;
                emit.reveal(index, isLast);
              },
            },
          }),
          time: 0,
          isCalm,
          digits: null,
          struckAt,
          dimming: { full: light.full, locks: [...light.locks] },
        };
      },
      settle(digits, settleAt, settleSeconds) {
        act.digits = digits;
        act.roll.settle(digits, settleAt, settleSeconds);
      },
      frame(time) {
        act.time = time;
        act.roll.step(time);
        if (act.isCalm) fadeReels(time);
        else view.drawSpin(act.roll.motion, time);
        moveLight(time);
      },
      win(amount) {
        // The panes stay lit from the reveal while the full light rises. At the end
        // everything goes out together.
        const isRising = amount >= light.full;
        light = {
          ...light,
          full: amount,
          travel: 0,
          locks: light.locks.map((lock) => (isRising ? Math.max(lock, amount) : amount)),
        };
        paintLight();
      },
      popupBox() {
        const box = board.getBoundingClientRect();
        const inset = leadWidth() * 0.75;
        return {
          left: box.left - inset,
          top: box.top - inset,
          width: box.width + 2 * inset,
          height: box.height + 2 * inset,
          rise,
        };
      },
      cues: createReelCues(blocks),
      dispose() {
        cancelAnimationFrame(warmUpFrame);
        layer.replaceChildren();
      },
    };
  }

  /** The panel of a reel design for the picker, in a picture 100 units high. */
  function drawPanelThumbnail(context, centreX, tokens, hasRidge) {
    const [left, top, right, transom, bottom] = [centreX - 46, 8, centreX + 46, 27, 66];
    const outline = new Path2D(`M${left} ${bottom}V${top + 13}Q${centreX} ${top - 8} ${right} ${top + 13}V${bottom}Z`);
    context.fillStyle = tokens['--surface'];
    context.fill(outline);
    context.fillStyle = tokens['--on-surface'];
    context.font = '900 34px Texturina, Georgia, serif';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    ['1', '2', '5'].forEach((digit, i) => context.fillText(digit, centreX + (i - 1) * 30.6, 59));
    context.fillRect(centreX - 24, 15, 48, 3);
    context.fillRect(centreX - 30, 20, 60, 3);
    context.fillStyle = tokens['--lead'];
    context.fillRect(left, transom, right - left, 2);
    context.fillRect(centreX - 16.3, transom, 2, bottom - transom);
    context.fillRect(centreX + 14.3, transom, 2, bottom - transom);
    context.lineJoin = 'round';
    context.strokeStyle = tokens['--lead'];
    context.lineWidth = hasRidge ? 4 : 3;
    context.stroke(outline);
    if (!hasRidge) return;
    context.strokeStyle = tokens['--tertiary'];
    context.lineWidth = 0.9;
    context.stroke(outline);
  }

  globalThis.Doorprize.reelShow = { createReelShow, drawPanelThumbnail };
})();
