globalThis.Doorprize = globalThis.Doorprize || {};

// "Capsule": an old capsule machine of enamel and brass in a Christmas shop window. The draw
// button is the plate of its turning handle. One capsule per digit rolls out and bursts open,
// and its digit comes forward out of the machine.
//
// What never changes during a draw is painted once per layout. A frame repaints the canvas
// in the glass dome and the one that carries the digits and the loose capsules.
(function () {
  const { designs, digitRoll, reelMotion, paintKit } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, createRandom, createCanvas, toOklch, ink, measureDigits, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const TUMBLE_STEP = 1 / 100;
  const MOST_STEPS_PER_FRAME = 40;
  const RETURN_SECONDS = 0.55;
  const GROW_SECONDS = 0.5;
  const ROLL_OUT_SECONDS = 1.1;
  const CALM_FADE_SECONDS = 0.6;
  const PAYOFF_SECONDS = 3.2;
  const RATCHET_SECONDS = 0.17;
  const HANDLE_LOBES = 8;
  // The light behind a standing number before the celebration adds to it.
  const AFTERGLOW = 0.5;
  const IDLE_LAMPS = 0.72;
  const DIGIT_SHARE = 0.69;
  const BEZEL = 1.07;
  // Moments of the last capsule, as shares of the time the last digit is alone.
  const LEAP = [0.12, 0.25, 0.37, 0.5];
  const PEEKS = [[0.6, 0.72, 0.45], [0.78, 0.94, 0.85]];
  // The hall has to see the last capsule from the last row, so it is larger than the others.
  const LAST_SIZE = 1.5;
  // The order in which the toy colours come out of the machine. The last capsule is gold.
  const ROLL_ORDER = [1, 0, 2, 5, 4];

  // Everything that is painted only once stays off the graphics card. Preparing the card for
  // each new kind of gradient held the page still for seconds after it had opened.
  const PAINTED_ONCE = { willReadFrequently: true };

  const overshoot = (x) => { const u = unit(x) - 1; return 1 + 2.4 * u ** 3 + 1.4 * u ** 2; };
  const bump = (x, from, to) => Math.sin(unit((x - from) / (to - from)) * Math.PI);

  /* Colour */

  function createPaints(tokens) {
    const roles = Object.fromEntries(['ground', 'primary', 'secondary', 'tertiary'].map((role) => [role, toOklch(tokens[`--${role}`])]));
    const isDay = toOklch(tokens['--on-ground']).l < 0.5;
    const { ground } = roles;
    const hue = ground.h;
    const chroma = Math.min(ground.c, 0.06);
    // Brass fittings would drown in a yellow or grey cabinet.
    const isBrassLike = ({ c, h }) => c < 0.04 || (h > 62 && h < 112);
    const enamel = [roles.primary, roles.secondary, roles.tertiary].find((tone) => !isBrassLike(tone)) || { l: 0.42, c: 0.14, h: 26 };
    const base = { l: clamp(enamel.l, 0.4, 0.5), c: clamp(enamel.c, 0.07, 0.165), h: enamel.h };
    const toy = ({ l, c, h }) => ({ l: clamp(l, 0.5, 0.74), c: clamp(c, 0.09, 0.17), h });
    const [sun, cream] = [{ l: 0.84, c: 0.135, h: 88 }, { l: 0.93, c: 0.035, h: 88 }];
    const wall = (l, share = 1, alpha = 1) => ink(l, chroma * share, hue, alpha);
    return {
      isDay,
      ground: tokens['--ground'],
      wall: isDay
        ? { far: wall(0.8, 1.1), near: wall(0.91, 0.7), stripe: wall(0.7, 1.2, 0.2), shelf: ink(0.62, 0.06, 62), shelfShade: ink(0.47, 0.055, 55), toyL: 0.7, toyC: 0.6 }
        : { far: wall(0.19, 1), near: wall(0.33, 1.2), stripe: wall(0.42, 1.1, 0.24), shelf: ink(0.36, 0.055, 58), shelfShade: ink(0.22, 0.04, 50), toyL: 0.4, toyC: 0.55 },
      frame: isDay ? [wall(0.5, 1.5), wall(0.62, 1.5), wall(0.38, 1.4)] : [wall(0.2, 1.1), wall(0.31, 1.2), wall(0.11, 0.8)],
      lamp: (alpha) => ink(isDay ? 0.95 : 0.78, isDay ? 0.075 : 0.125, 76, alpha),
      enamel: (shift, alpha = 1) => ink(base.l + shift, base.c * (shift > 0.2 ? 0.55 : 1), base.h, alpha),
      brass: (l, alpha = 1) => ink(l, l > 0.9 ? 0.06 : 0.035 + 0.105 * unit((l - 0.15) / 0.55), 84 - (0.8 - l) * 18, alpha),
      cream: (l = 0.955, alpha = 1) => ink(l, 0.036, 88, alpha),
      figure: ink(0.2, 0.05, base.h),
      // Shade over a pink room would look violet if it kept the hue of the room.
      dark: (alpha) => ink(isDay ? 0.17 : 0.09, 0.028, hue > 330 || hue < 34 ? 52 : hue, alpha),
      snow: isDay ? [ink(0.985, 0.006, 235), ink(0.86, 0.03, 238)] : [ink(0.95, 0.014, 235), ink(0.66, 0.05, 242)],
      fir: [ink(0.27, 0.05, 156), ink(0.36, 0.068, 152), ink(0.46, 0.085, 146)],
      berry: ink(0.52, 0.17, 27),
      pale: (alpha) => ink(0.975, 0.045, 92, alpha),
      gold: (alpha) => ink(0.85, 0.145, 86, alpha),
      amber: (alpha) => ink(0.72, 0.15, 72, alpha),
      glass: (alpha) => ink(0.97, 0.012, 225, alpha),
      toys: [roles.primary, roles.secondary, roles.tertiary, { l: 0.8, c: 0.15, h: 86 }, { l: 0.56, c: 0.17, h: 26 }, { l: 0.56, c: 0.11, h: 158 }].map(toy),
      // The upper halves, one for each of the toy colours.
      lids: [sun, cream, { l: 0.93, c: 0.05, h: 175 }, { l: 0.6, c: 0.16, h: 32 }, sun, cream],
    };
  }

  /* Layout */

  /** All measures in stage pixels. `k` is the unit of the machine, `v` that of the page. */
  function planStage({ width, height, knob, titleBottom, digitCount: count, figures }) {
    const v = height / 1080;
    const cx = knob.left + knob.width / 2;
    const knobAt = { x: cx, y: (knob.top + knob.bottom) / 2, r: knob.width / 2 };
    const spread = count * 1.1 + 0.42;
    const small = Math.min(274 * v, (0.93 * width) / spread);
    const k = small / 300;
    const wheel = knobAt.r * 1.3;
    const rowY = knobAt.y - wheel - 14 * k - (small / 2) * BEZEL;
    const rc = Math.max(11, 40 * k);
    const railY = rowY - (small / 2) * BEZEL - 6 * k;
    const bodyTop = railY - 2 * rc - 6 * k;
    const collar = { top: bodyTop - 30 * k, bottom: bodyTop };
    const bodyWidth = small * spread;
    const fasciaBottom = titleBottom + 8 * v;
    // A long title on a low screen would leave no height for the dome at all.
    const room = Math.max(130 * k, collar.top - fasciaBottom - 44 * k);
    const a = Math.min(bodyWidth * 0.41, room * 1.5);
    const domeHeight = Math.min(room, a * 1.55);
    const b = domeHeight / 1.6;
    const dome = { x: cx, y: collar.top - domeHeight + b, a, b, top: collar.top - domeHeight, floor: collar.top + 2 * k };
    dome.neck = a * Math.sqrt(1 - ((dome.floor - dome.y) / b) ** 2);
    const big = Math.min(0.475 * height, (0.955 * width) / (count * 1.045));
    const highest = fasciaBottom + 2 * LAST_SIZE * rc + 6 * v + big * 0.545;
    const lowest = knobAt.y - wheel - 6 * v - big / 2;
    const bigY = Math.min((highest + lowest) / 2, Math.max(highest, lowest));
    const digitHeight = Math.min(big * DIGIT_SHARE, (big * 0.72) / figures.aspect);
    return {
      width, height, v, k, cx, count, knob: knobAt, wheel, rowY, rc, railY, collar, fasciaBottom, dome, figures, digitHeight,
      body: { left: cx - bodyWidth / 2, right: cx + bodyWidth / 2, top: bodyTop, width: bodyWidth, corner: 150 * k },
      ledge: knobAt.y + wheel + 10 * k,
      small,
      big,
      bigY,
      smallAt: (index) => ({ x: cx + (index - (count - 1) / 2) * small * 1.1, y: rowY, d: small }),
      bigAt: (index) => ({ x: cx + (index - (count - 1) / 2) * big * 1.045, y: bigY, d: big }),
    };
  }

  /* Capsules */

  const tone = ({ l, c, h }, shift, alpha = 1) => ink(l + shift, c, h, alpha);

  // Halves are drawn apart, so a capsule can open.
  function paintHalf(size, colour, isUpper) {
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d', PAINTED_ONCE);
    const r = size * 0.47;
    context.translate(size / 2, size / 2);
    context.beginPath();
    if (isUpper) context.arc(0, 0, r, Math.PI, 0);
    else context.arc(0, 0, r, 0, Math.PI);
    context.closePath();
    const fill = context.createLinearGradient(0, isUpper ? -r : 0, 0, isUpper ? 0 : r);
    fill.addColorStop(0, tone(colour, isUpper ? 0.02 : 0.05));
    fill.addColorStop(1, tone(colour, -0.09));
    context.fillStyle = fill;
    context.fill();
    context.fillStyle = tone(colour, -0.17);
    if (isUpper) context.fillRect(-r, -r * 0.07, r * 2, r * 0.07);
    else context.fillRect(-r, 0, r * 2, r * 0.12);
    return canvas;
  }

  // Light comes from above and does not turn with the capsule, so it is a picture of its own.
  function paintGloss(size, paints) {
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d', PAINTED_ONCE);
    const r = size * 0.475;
    context.translate(size / 2, size / 2);
    context.beginPath();
    context.arc(0, 0, r, 0, TAU);
    context.clip();
    const shade = context.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.2, 0, 0, r * 1.04);
    shade.addColorStop(0, paints.dark(0));
    shade.addColorStop(0.62, paints.dark(0.05));
    shade.addColorStop(0.9, paints.dark(0.36));
    shade.addColorStop(1, paints.dark(0.62));
    context.fillStyle = shade;
    context.fillRect(-r, -r, r * 2, r * 2);
    context.strokeStyle = paints.pale(0.34);
    context.lineWidth = r * 0.07;
    context.lineCap = 'round';
    context.beginPath();
    context.arc(0, 0, r * 0.84, 0.35, 1.25);
    context.stroke();
    context.fillStyle = paints.glass(0.85);
    context.beginPath();
    context.ellipse(-r * 0.36, -r * 0.5, r * 0.26, r * 0.13, -0.6, 0, TAU);
    context.fill();
    return canvas;
  }

  function joinHalves(upper, lower, veil) {
    const canvas = createCanvas(upper.width, upper.height);
    const context = canvas.getContext('2d', PAINTED_ONCE);
    context.drawImage(upper, 0, 0);
    context.drawImage(lower, 0, 0);
    if (veil) {
      context.globalCompositeOperation = 'source-atop';
      context.fillStyle = veil;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    return canvas;
  }

  /**
   * The capsules in the dome fall, push and pile up like real ones. The steps are fixed and
   * the seed is constant, so the same moment always shows the same picture.
   */
  function createTumble({ dome, radius, count, seed, k }) {
    const random = createRandom(seed);
    const { x: cx, y: cy, floor } = dome;
    const [a, b] = [dome.a - radius - 5 * k, dome.b - radius - 5 * k];
    const gravity = 2500 * k;
    const cruise = 1250 * k;
    const balls = Array.from({ length: count }, (_, i) => ({
      x: cx + (random() - 0.5) * a * 1.5, y: cy + (random() - 0.7) * b * 1.1, vx: 0, vy: 0, turn: random() * TAU, spin: 0, colour: i % 6, zest: 0.7 + random() * 0.6,
    }));

    function collide() {
      for (let i = 0; i < count; i += 1) {
        const one = balls[i];
        for (let j = i + 1; j < count; j += 1) {
          const two = balls[j];
          const dx = two.x - one.x;
          const dy = two.y - one.y;
          const square = dx * dx + dy * dy;
          if (square >= 4 * radius * radius || square === 0) continue;
          const distance = Math.sqrt(square);
          const [nx, ny] = [dx / distance, dy / distance];
          const push = (2 * radius - distance) / 2;
          one.x -= nx * push;
          one.y -= ny * push;
          two.x += nx * push;
          two.y += ny * push;
          const closing = (two.vx - one.vx) * nx + (two.vy - one.vy) * ny;
          if (closing < 0) {
            const kick = closing * 0.62;
            one.vx += nx * kick;
            one.vy += ny * kick;
            two.vx -= nx * kick;
            two.vy -= ny * kick;
          }
        }
      }
    }

    function keepInside(ball) {
      const [dx, dy] = [ball.x - cx, ball.y - cy];
      const reach = Math.sqrt((dx / a) ** 2 + (dy / b) ** 2);
      if (reach > 1) {
        ball.x = cx + dx / reach;
        ball.y = cy + dy / reach;
        const [gx, gy] = [dx / (a * a), dy / (b * b)];
        const size = Math.hypot(gx, gy);
        const outward = (ball.vx * gx + ball.vy * gy) / size;
        if (outward > 0) {
          ball.vx -= (1.3 * outward * gx) / size;
          ball.vy -= (1.3 * outward * gy) / size;
        }
      }
      if (ball.y > floor - radius) {
        ball.y = floor - radius;
        if (ball.vy > 0) ball.vy *= -0.3;
        ball.vx *= 0.96;
      }
    }

    function step(stir, seconds) {
      for (const ball of balls) {
        const [nx, ny] = [(ball.x - cx) / a, (ball.y - cy) / b];
        ball.vy += gravity * seconds * (1 - 0.55 * stir);
        if (stir > 0) {
          const pull = 7 * stir * ball.zest * seconds;
          ball.vx += (-ny * cruise * ball.zest - ball.vx) * pull;
          ball.vy += (nx * cruise * 0.85 * ball.zest - ball.vy) * pull;
        }
        const drag = stir > 0.02 ? 0.998 : 0.985;
        ball.vx *= drag;
        ball.vy *= drag;
        ball.x += ball.vx * seconds;
        ball.y += ball.vy * seconds;
        ball.spin += (ball.vx / radius - ball.spin) * 0.08;
        ball.turn += ball.spin * seconds;
      }
      collide();
      collide();
      for (const ball of balls) keepInside(ball);
    }

    for (let i = 0; i < 260; i += 1) step(0, TUMBLE_STEP);
    for (const ball of balls) Object.assign(ball, { vx: 0, vy: 0, spin: 0 });
    return { balls, radius, step };
  }

  /* Pictures of the places */

  function paintBrassRing(context, r, width, paints) {
    const sheen = context.createLinearGradient(-r, -r, r, r);
    for (const [at, l] of [[0, 0.93], [0.2, 0.78], [0.42, 0.52], [0.58, 0.68], [0.74, 0.86], [1, 0.4]]) sheen.addColorStop(at, paints.brass(l));
    context.strokeStyle = sheen;
    context.lineWidth = width;
    context.beginPath();
    context.arc(0, 0, r, 0, TAU);
    context.stroke();
    context.strokeStyle = paints.brass(0.26, 0.8);
    context.lineWidth = width * 0.09;
    for (const edge of [r - width / 2, r + width / 2]) {
      context.beginPath();
      context.arc(0, 0, edge, 0, TAU);
      context.stroke();
    }
    context.strokeStyle = paints.brass(0.96, 0.8);
    context.lineWidth = width * 0.1;
    context.beginPath();
    context.arc(0, 0, r + width * 0.18, Math.PI * 1.02, Math.PI * 1.62);
    context.stroke();
  }

  function centred(size, paint) {
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d', PAINTED_ONCE);
    context.translate(size / 2, size / 2);
    paint(context, size);
    return canvas;
  }

  const paintGlow = (stops) => centred(256, (context, size) => {
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, size / 2);
    for (const [at, colour] of stops) gradient.addColorStop(at, colour);
    context.fillStyle = gradient;
    context.fillRect(-size / 2, -size / 2, size, size);
  });

  const softGlow = (colour, strength = 1) => paintGlow([
    [0, colour(strength)], [0.12, colour(0.66 * strength)], [0.3, colour(0.29 * strength)],
    [0.55, colour(0.085 * strength)], [0.8, colour(0.015 * strength)], [1, colour(0)],
  ]);

  const PLACE_ROOM = 1.24;

  function paintDrum(size, paints) {
    return centred(size * PLACE_ROOM, (context) => {
      const r = size / 2;
      const roll = context.createLinearGradient(0, -r, 0, r);
      for (const [at, l] of [[0, 0.5], [0.16, 0.78], [0.38, 0.955], [0.6, 0.955], [0.84, 0.78], [1, 0.46]]) roll.addColorStop(at, paints.cream(l));
      context.fillStyle = roll;
      context.beginPath();
      context.arc(0, 0, r * 0.93, 0, TAU);
      context.fill();
    });
  }

  function paintDrumFront(size, paints) {
    return centred(size * PLACE_ROOM, (context) => {
      const r = size / 2;
      context.save();
      context.beginPath();
      context.arc(0, 0, r * 0.93, 0, TAU);
      context.clip();
      const shade = context.createLinearGradient(0, -r, 0, r);
      for (const [at, alpha] of [[0, 0.72], [0.17, 0.3], [0.32, 0], [0.68, 0], [0.84, 0.3], [1, 0.76]]) shade.addColorStop(at, paints.dark(alpha));
      context.fillStyle = shade;
      context.fillRect(-r, -r, size, size);
      context.fillStyle = paints.glass(0.2);
      context.beginPath();
      context.ellipse(-r * 0.2, -r * 1.02, r * 1.15, r * 0.62, -0.2, 0, TAU);
      context.fill();
      context.restore();
      paintBrassRing(context, r * 0.985, r * 0.13, paints);
    });
  }

  // An opened capsule: its two halves lie around the digit as a coloured frame.
  function paintOpened(size, colour, paints) {
    return centred(size * PLACE_ROOM, (context) => {
      const r = size / 2;
      const face = context.createRadialGradient(0, -r * 0.1, 0, 0, 0, r * 0.95);
      face.addColorStop(0, paints.pale(1));
      face.addColorStop(0.6, paints.cream(0.96));
      face.addColorStop(0.88, ink(0.92, 0.075, 88));
      face.addColorStop(1, ink(0.76, 0.12, 80));
      context.fillStyle = face;
      context.beginPath();
      context.arc(0, 0, r * 0.92, 0, TAU);
      context.fill();
      context.rotate(-0.2);
      const gap = 0.05;
      const shells = [[Math.PI + gap, -gap, [0.99, 0.9, 0.74], null], [gap, Math.PI - gap, [0.1, 0, -0.15], colour]];
      for (const [from, to, lights, shell] of shells) {
        const at = (l) => (shell ? tone(shell, l) : paints.cream(l));
        const sheen = context.createRadialGradient(0, 0, r * 0.86, 0, 0, r * 1.09);
        sheen.addColorStop(0, at(lights[2]));
        sheen.addColorStop(0.3, at(lights[1]));
        sheen.addColorStop(0.62, at(lights[0]));
        sheen.addColorStop(1, at(lights[2]));
        context.strokeStyle = sheen;
        context.lineWidth = r * 0.21;
        context.beginPath();
        context.arc(0, 0, r * 0.98, from, to);
        context.stroke();
      }
      for (const side of [-1, 1]) {
        context.fillStyle = paints.brass(0.8);
        context.strokeStyle = paints.brass(0.36);
        context.lineWidth = r * 0.014;
        context.beginPath();
        context.roundRect(side * r * 0.98 - r * 0.125, -r * 0.075, r * 0.25, r * 0.15, r * 0.04);
        context.fill();
        context.stroke();
      }
      context.rotate(0.2);
      context.strokeStyle = paints.glass(0.75);
      context.lineCap = 'round';
      context.lineWidth = r * 0.035;
      context.beginPath();
      context.arc(0, 0, r * 1.015, Math.PI * 1.13, Math.PI * 1.36);
      context.stroke();
      context.strokeStyle = paints.dark(0.22);
      context.lineWidth = r * 0.02;
      context.beginPath();
      context.arc(0, 0, r * 0.87, 0, TAU);
      context.stroke();
    });
  }

  // Both pictures of a figure share one frame that leaves room for the smear.
  function paintFigure(digit, g, paints, scale, isSmeared) {
    const height = g.digitHeight * scale;
    const canvas = createCanvas(height * g.figures.aspect * 1.08, height * 1.5);
    const context = canvas.getContext('2d', PAINTED_ONCE);
    const at = (shift) => ({ width: canvas.width, digitHeight: height, digitBase: height * (1.25 + shift), figures: g.figures });
    if (!isSmeared) {
      drawDigit(context, digit, at(0), paints.figure);
      return canvas;
    }
    context.globalAlpha = 0.13;
    for (let i = -8; i <= 8; i += 1) drawDigit(context, digit, at(i * 0.022), paints.figure);
    return canvas;
  }

  function paintWheel(size, paints) {
    return centred(size, (context) => {
      const r = size * 0.5;
      const outline = (scale) => {
        context.beginPath();
        for (let i = 0; i <= 180; i += 1) {
          const angle = (i / 180) * TAU;
          const reach = r * scale * (0.92 + 0.065 * Math.cos(angle * HANDLE_LOBES));
          context.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
        }
        context.closePath();
      };
      const metal = context.createRadialGradient(0, 0, r * 0.6, 0, 0, r);
      for (const [at, l] of [[0, 0.4], [0.35, 0.72], [0.62, 0.88], [0.82, 0.68], [1, 0.42]]) metal.addColorStop(at, paints.brass(l));
      outline(1);
      context.fillStyle = metal;
      context.fill();
      context.strokeStyle = paints.brass(0.24);
      context.lineWidth = r * 0.02;
      context.stroke();
      for (let i = 0; i < HANDLE_LOBES; i += 1) {
        const angle = (i / HANDLE_LOBES) * TAU;
        const [x, y] = [Math.cos(angle) * r * 0.87, Math.sin(angle) * r * 0.87];
        const pit = context.createRadialGradient(x - r * 0.015, y - r * 0.02, 0, x, y, r * 0.06);
        pit.addColorStop(0, paints.enamel(0.16));
        pit.addColorStop(1, paints.enamel(-0.12));
        context.fillStyle = pit;
        context.beginPath();
        context.arc(x, y, r * 0.055, 0, TAU);
        context.fill();
        context.strokeStyle = paints.brass(0.3, 0.8);
        context.stroke();
      }
    });
  }

  // Rays leave the centre in all directions. A conic gradient keeps their sides soft.
  function paintRays(paints) {
    const random = createRandom(41);
    return centred(1000, (context) => {
      const fan = context.createConicGradient(0, 0, 0);
      let at = 0;
      while (at < 0.985) {
        const width = 0.008 + random() * 0.018;
        fan.addColorStop(at, paints.gold(0.02));
        fan.addColorStop(Math.min(1, at + width / 2), paints.pale(0.35 + random() * 0.65));
        fan.addColorStop(Math.min(1, at + width), paints.gold(0.02));
        at += width + 0.006 + random() * 0.016;
      }
      context.fillStyle = fan;
      context.fillRect(-500, -500, 1000, 1000);
      context.globalCompositeOperation = 'destination-in';
      const fade = context.createRadialGradient(0, 0, 0, 0, 0, 500);
      for (const [stop, alpha] of [[0, 1], [0.35, 0.8], [0.7, 0.3], [1, 0]]) fade.addColorStop(stop, `rgb(0 0 0 / ${alpha})`);
      context.fillStyle = fade;
      context.fillRect(-500, -500, 1000, 1000);
      context.globalCompositeOperation = 'source-in';
      const colour = context.createRadialGradient(0, 0, 0, 0, 0, 500);
      for (const [stop, shade] of [[0, paints.pale(1)], [0.4, paints.gold(1)], [1, paints.amber(1)]]) colour.addColorStop(stop, shade);
      context.fillStyle = colour;
      context.fillRect(-500, -500, 1000, 1000);
    });
  }

  /* The shop */

  const TOYS = {
    gift(context, w, h, [main, trim, shade]) {
      context.fillStyle = main;
      context.fillRect(-w * 0.42, -h * 0.62, w * 0.84, h * 0.62);
      context.fillStyle = shade;
      context.fillRect(w * 0.2, -h * 0.62, w * 0.22, h * 0.62);
      context.fillStyle = main;
      context.fillRect(-w * 0.47, -h * 0.74, w * 0.94, h * 0.15);
      context.fillStyle = trim;
      context.fillRect(-w * 0.07, -h * 0.74, w * 0.14, h * 0.74);
      for (const side of [-1, 1]) {
        context.beginPath();
        context.ellipse(side * w * 0.15, -h * 0.83, w * 0.15, h * 0.08, side * -0.5, 0, TAU);
        context.fill();
      }
    },
    drum(context, w, h, [main, trim, shade]) {
      context.fillStyle = main;
      context.fillRect(-w * 0.4, -h * 0.58, w * 0.8, h * 0.52);
      context.fillStyle = shade;
      context.fillRect(w * 0.18, -h * 0.58, w * 0.22, h * 0.52);
      context.strokeStyle = trim;
      context.lineWidth = w * 0.035;
      context.beginPath();
      for (let i = 0; i <= 6; i += 1) context.lineTo(-w * 0.4 + (i * w * 0.8) / 6, i % 2 ? -h * 0.1 : -h * 0.54);
      context.stroke();
      context.fillStyle = trim;
      context.fillRect(-w * 0.44, -h * 0.66, w * 0.88, h * 0.1);
      context.fillRect(-w * 0.44, -h * 0.1, w * 0.88, h * 0.1);
    },
    tree(context, w, h, [main, trim, shade]) {
      context.fillStyle = shade;
      context.fillRect(-w * 0.06, -h * 0.16, w * 0.12, h * 0.16);
      context.fillStyle = main;
      for (const [top, foot, half] of [[1, 0.62, 0.22], [0.8, 0.38, 0.32], [0.58, 0.12, 0.42]]) {
        context.beginPath();
        context.moveTo(0, -h * top);
        context.lineTo(w * half, -h * foot);
        context.quadraticCurveTo(0, -h * (foot - 0.07), -w * half, -h * foot);
        context.fill();
      }
      context.fillStyle = trim;
      for (const [x, y] of [[-0.1, 0.62], [0.13, 0.5], [-0.18, 0.36], [0.04, 0.26], [0.25, 0.22]]) {
        context.beginPath();
        context.arc(x * w, -y * h, w * 0.035, 0, TAU);
        context.fill();
      }
    },
    house(context, w, h, [main, trim, shade]) {
      context.fillStyle = main;
      context.fillRect(-w * 0.34, -h * 0.55, w * 0.68, h * 0.55);
      context.fillStyle = shade;
      context.beginPath();
      context.moveTo(-w * 0.45, -h * 0.52);
      context.lineTo(0, -h * 0.98);
      context.lineTo(w * 0.45, -h * 0.52);
      context.fill();
      context.fillStyle = trim;
      for (const x of [-0.2, 0.08]) context.fillRect(x * w, -h * 0.42, w * 0.13, h * 0.17);
    },
    bear(context, w, h, [main, trim, shade]) {
      const blob = (x, y, r, colour) => {
        context.fillStyle = colour;
        context.beginPath();
        context.arc(x * w, y * h, r * w, 0, TAU);
        context.fill();
      };
      blob(-0.2, -0.95, 0.1, shade);
      blob(0.2, -0.95, 0.1, shade);
      blob(-0.26, -0.1, 0.13, shade);
      blob(0.26, -0.1, 0.13, shade);
      blob(0, -0.33, 0.31, main);
      blob(0, -0.76, 0.25, main);
      blob(0, -0.69, 0.11, trim);
      blob(-0.1, -0.82, 0.024, shade);
      blob(0.1, -0.82, 0.024, shade);
      blob(0, -0.72, 0.034, shade);
    },
    train(context, w, h, [main, trim, shade]) {
      context.fillStyle = main;
      context.fillRect(-w * 0.45, -h * 0.75, w * 0.36, h * 0.6);
      context.fillRect(-w * 0.12, -h * 0.5, w * 0.52, h * 0.35);
      context.fillStyle = shade;
      context.fillRect(-w * 0.5, -h * 0.82, w * 0.46, h * 0.1);
      context.fillRect(w * 0.2, -h * 0.76, w * 0.11, h * 0.27);
      context.fillStyle = trim;
      context.fillRect(-w * 0.36, -h * 0.63, w * 0.17, h * 0.2);
      for (const x of [-0.3, 0, 0.27]) {
        context.beginPath();
        context.arc(x * w, -h * 0.12, h * 0.13, 0, TAU);
        context.fill();
      }
    },
  };

  function paintShelves(context, g, paints) {
    const { width, k, v, cx, body, ledge, dome, collar } = g;
    const s = Math.max(k, v * 0.6);
    const random = createRandom(77);
    const names = Object.keys(TOYS);
    const top = g.fasciaBottom + 240 * s;
    const rows = Math.max(2, Math.round((ledge - top) / (245 * s)));
    let kind = 0;
    for (let row = 0; row < rows; row += 1) {
      const y = lerp(top, ledge - 40 * s, row / (rows - 1 || 1));
      let x = 40 * v + 14 * s;
      while (x < width) {
        const w = (112 + random() * 44) * s;
        const middle = x + w / 2;
        const colour = paints.toys[Math.floor(random() * 6)];
        const shade = (l) => ink(paints.wall.toyL + l, colour.c * paints.wall.toyC, colour.h);
        // Behind the glass toys would be hard to tell from capsules.
        const isBesideBody = middle < body.left + 40 * s || middle > body.right - 40 * s;
        const isBesideDome = y < collar.top && Math.abs(middle - cx) > dome.a + w * 0.4;
        if (isBesideBody || isBesideDome || y < dome.top - 30 * k) {
          context.save();
          context.translate(middle, y);
          TOYS[names[kind % names.length]](context, w, w * (0.98 + random() * 0.3), [shade(0.04), ink(paints.wall.toyL + 0.24, 0.085, 84), shade(-0.11)]);
          context.restore();
        }
        kind += 1;
        x += w * (1.04 + random() * 0.16);
      }
      context.fillStyle = paints.wall.shelf;
      context.fillRect(0, y, width, 13 * s);
      context.fillStyle = paints.wall.shelfShade;
      context.fillRect(0, y + 13 * s, width, 7 * s);
      const under = context.createLinearGradient(0, y + 20 * s, 0, y + 74 * s);
      under.addColorStop(0, paints.dark(0.34));
      under.addColorStop(1, paints.dark(0));
      context.fillStyle = under;
      context.fillRect(0, y + 20 * s, width, 54 * s);
    }
  }

  function paintRoom(context, g, paints) {
    const { width, height, cx, dome, v } = g;
    const wall = context.createRadialGradient(cx, dome.y, 0, cx, dome.y, Math.max(width, height) * 0.68);
    wall.addColorStop(0, paints.wall.near);
    wall.addColorStop(1, paints.wall.far);
    context.fillStyle = wall;
    context.fillRect(0, 0, width, height);
    context.fillStyle = paints.wall.stripe;
    const stripe = 74 * v;
    for (let x = (cx % stripe) - stripe; x < width; x += stripe) context.fillRect(x, 0, stripe * 0.46, height);
    paintShelves(context, g, paints);
    const lamp = softGlow(paints.lamp, 0.92);
    const reach = Math.max(dome.a * 4.4, width * 0.9);
    context.globalAlpha = paints.isDay ? 0.85 : 0.8;
    context.drawImage(lamp, cx - reach / 2, dome.y - reach * 0.4, reach, reach * 0.8);
    // Small lamps over the shelves warm the toys from above.
    context.globalAlpha = paints.isDay ? 0.4 : 0.3;
    for (const side of [0.09, 0.91]) {
      for (const y of [g.fasciaBottom + 60 * v, height * 0.5, height * 0.8]) context.drawImage(lamp, width * side - 260 * v, y - 170 * v, 520 * v, 400 * v);
    }
    context.globalAlpha = 1;
  }

  // The street behind the viewer: lamps out of focus and the slanted shine of the pane.
  function paintReflections(context, g, paints) {
    const { width, height, v, cx } = g;
    const random = createRandom(303);
    for (let i = 0; i < 30; i += 1) {
      const side = i % 2 ? 1 : -1;
      const x = cx + side * width * (0.3 + random() * 0.22);
      const y = height * (0.16 + random() * 0.62);
      const r = (12 + random() * 34) * v;
      const colour = paints.toys[Math.floor(random() * 6)];
      const isWarm = random() < 0.6;
      const alpha = 0.05 + random() * 0.09;
      context.fillStyle = isWarm ? paints.lamp(alpha) : ink(0.75, colour.c, colour.h, alpha);
      context.beginPath();
      context.arc(x, y, r, 0, TAU);
      context.fill();
      context.strokeStyle = isWarm ? paints.lamp(alpha) : ink(0.8, colour.c, colour.h, alpha);
      context.lineWidth = 1.6 * v;
      context.stroke();
    }
    for (const [at, wide, alpha] of [[0.035, 0.07, 0.075], [0.12, 0.018, 0.06], [0.82, 0.055, 0.06], [0.9, 0.016, 0.07]]) {
      context.fillStyle = paints.glass(alpha);
      context.beginPath();
      context.moveTo(width * (at + 0.12), 0);
      context.lineTo(width * (at + 0.12 + wide), 0);
      context.lineTo(width * (at - 0.06 + wide), height);
      context.lineTo(width * (at - 0.06), height);
      context.fill();
    }
  }

  function paintFir(context, points, thick, paints, random) {
    context.lineCap = 'round';
    for (const colour of paints.fir) {
      context.strokeStyle = colour;
      context.lineWidth = Math.max(1, thick * 0.075);
      context.beginPath();
      for (const { x, y } of points) {
        for (let i = 0; i < 3; i += 1) {
          const angle = random() * TAU;
          const reach = thick * (0.32 + random() * 0.36);
          const [fromX, fromY] = [x + (random() - 0.5) * thick * 0.3, y + (random() - 0.5) * thick * 0.3];
          context.moveTo(fromX, fromY);
          context.lineTo(fromX + Math.cos(angle) * reach, fromY + Math.sin(angle) * reach);
        }
      }
      context.stroke();
    }
  }

  function paintBauble(context, x, y, r, colour, paints) {
    const ball = context.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
    ball.addColorStop(0, tone(colour, 0.24));
    ball.addColorStop(0.4, tone(colour, 0.03));
    ball.addColorStop(1, tone(colour, -0.2));
    context.fillStyle = ball;
    context.beginPath();
    context.arc(x, y, r, 0, TAU);
    context.fill();
    context.fillStyle = paints.brass(0.8);
    context.fillRect(x - r * 0.18, y - r * 1.2, r * 0.36, r * 0.26);
  }

  function planGarland(g) {
    const { width, fasciaBottom, v, k } = g;
    const s = Math.max(v * 0.72, Math.min(v, k * 1.6));
    const swags = Math.max(2, 2 * Math.round(width / (960 * s)));
    const drop = 44 * s;
    const points = [];
    const step = 6 * s;
    for (let x = 0; x <= width + step; x += step) {
      const share = (x / (width / swags)) % 1;
      points.push({ x, y: fasciaBottom + 6 * s + drop * (1 - (2 * share - 1) ** 2) });
    }
    return { points, thick: 42 * s, s };
  }

  function paintFascia(context, g, paints) {
    const { width, height, fasciaBottom, v } = g;
    const post = 30 * v;
    for (const [x, flip] of [[0, 1], [width, -1]]) {
      const wood = context.createLinearGradient(x, 0, x + flip * post, 0);
      wood.addColorStop(0, paints.frame[2]);
      wood.addColorStop(0.5, paints.frame[0]);
      wood.addColorStop(0.86, paints.frame[1]);
      wood.addColorStop(1, paints.frame[2]);
      context.fillStyle = wood;
      context.fillRect(Math.min(x, x + flip * post), 0, post, height);
    }
    // Frost grows out of the corners of the pane.
    const frost = softGlow(paints.glass, paints.isDay ? 0.8 : 0.5);
    for (const x of [post, width - post]) {
      context.drawImage(frost, x - 190 * v, g.ledge - 170 * v, 380 * v, 260 * v);
    }
    context.fillStyle = paints.dark(0.34);
    context.fillRect(0, fasciaBottom, width, 12 * v);
    context.fillStyle = paints.ground;
    context.fillRect(0, 0, width, fasciaBottom);
    const trim = context.createLinearGradient(0, 0, width, 0);
    for (const [at, l] of [[0, 0.5], [0.2, 0.82], [0.5, 0.94], [0.8, 0.82], [1, 0.5]]) trim.addColorStop(at, paints.brass(l));
    context.fillStyle = trim;
    context.fillRect(0, fasciaBottom - 4 * v, width, 6 * v);
  }

  function paintGarland(context, g, paints, garland) {
    const random = createRandom(909);
    const { points, thick, s } = garland;
    paintFir(context, points, thick, paints, random);
    for (let i = 8; i < points.length; i += 17) {
      const { x, y } = points[i];
      if (i % 2) paintBauble(context, x, y + thick * 0.3, 10 * s, paints.toys[i % 6], paints);
      else {
        context.fillStyle = paints.berry;
        for (const [dx, dy] of [[-5, 2], [4, 5], [1, -4]]) {
          context.beginPath();
          context.arc(x + dx * s, y + dy * s, 4.4 * s, 0, TAU);
          context.fill();
        }
      }
    }
  }

  /* The machine */

  function traceBody(context, g, inset = 0) {
    const { body, dome, ledge, k } = g;
    const neck = dome.neck + 26 * k - inset;
    const corner = Math.min(body.corner, (body.width / 2 - neck) * 0.96);
    const [left, right, top] = [body.left + inset, body.right - inset, body.top + inset];
    context.beginPath();
    context.moveTo(g.cx - neck, top);
    context.lineTo(left + corner, top + 8 * k);
    context.quadraticCurveTo(left, top + 8 * k, left, top + corner);
    context.lineTo(left, ledge - inset * 1.4);
    context.lineTo(right, ledge - inset * 1.4);
    context.lineTo(right, top + corner);
    context.quadraticCurveTo(right, top + 8 * k, right - corner, top + 8 * k);
    context.lineTo(g.cx + neck, top);
    context.closePath();
  }

  function planBulbs(g) {
    const { body, k, cx, ledge, dome } = g;
    const inset = 25 * k;
    const neck = dome.neck + 26 * k - inset;
    const corner = Math.min(body.corner, (body.width / 2 - neck) * 0.96);
    const outline = [];
    const add = (x, y) => outline.push({ x, y });
    for (let i = 0; i <= 20; i += 1) add(lerp(neck, body.width / 2 - inset - corner, i / 20), body.top + inset + 8 * k * (i / 20));
    for (let i = 1; i <= 20; i += 1) {
      const s = i / 20;
      const half = body.width / 2 - inset;
      add((1 - s) ** 2 * (half - corner) + (1 - (1 - s) ** 2) * half, body.top + inset + 8 * k + s * s * corner);
    }
    add(body.width / 2 - inset, ledge - 60 * k);
    const bulbs = [];
    let due = 14 * k;
    for (let i = 1; i < outline.length; i += 1) {
      const [from, to] = [outline[i - 1], outline[i]];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      while (due <= length) {
        const s = due / length;
        const [x, y] = [lerp(from.x, to.x, s), lerp(from.y, to.y, s)];
        bulbs.push({ x: cx - x, y }, { x: cx + x, y });
        due += 47 * k;
      }
      due -= length;
    }
    return bulbs;
  }

  function paintBulbs(context, bulbs, r, paints, isLit) {
    const glow = isLit ? softGlow(paints.lamp, 0.95) : null;
    for (const { x, y } of bulbs) {
      if (isLit) context.drawImage(glow, x - r * 5, y - r * 5, r * 10, r * 10);
      else {
        context.fillStyle = paints.brass(0.32);
        context.beginPath();
        context.arc(x, y, r * 1.32, 0, TAU);
        context.fill();
      }
      const bulb = context.createRadialGradient(x - r * 0.3, y - r * 0.35, 0, x, y, r);
      bulb.addColorStop(0, isLit ? paints.pale(1) : paints.brass(0.9));
      bulb.addColorStop(1, isLit ? paints.gold(1) : paints.brass(0.52));
      context.fillStyle = bulb;
      context.beginPath();
      context.arc(x, y, r, 0, TAU);
      context.fill();
    }
  }

  function brassSheen(context, left, right, paints) {
    const sheen = context.createLinearGradient(left, 0, right, 0);
    for (const [at, l] of [[0, 0.36], [0.1, 0.62], [0.22, 0.92], [0.34, 0.7], [0.55, 0.56], [0.76, 0.8], [0.88, 0.62], [1, 0.32]]) sheen.addColorStop(at, paints.brass(l));
    return sheen;
  }

  // Tapered scrolls, like the painted lines on an old fairground machine.
  function paintScroll(context, x, y, size, flip, paints) {
    context.save();
    context.translate(x, y);
    context.scale(flip * size, size);
    context.strokeStyle = paints.brass(0.8);
    context.fillStyle = paints.brass(0.8);
    context.lineCap = 'round';
    context.lineWidth = 0.05;
    context.beginPath();
    context.moveTo(-1, 0.3);
    context.bezierCurveTo(-0.4, 0.45, 0.1, 0.2, 0.3, -0.1);
    context.bezierCurveTo(0.5, -0.42, 0.95, -0.36, 0.9, -0.04);
    context.bezierCurveTo(0.86, 0.18, 0.56, 0.14, 0.62, -0.05);
    context.moveTo(-0.55, 0.36);
    context.bezierCurveTo(-0.35, 0.1, -0.5, -0.2, -0.75, -0.14);
    context.bezierCurveTo(-0.92, -0.08, -0.84, 0.1, -0.72, 0.04);
    context.stroke();
    for (const [cx, cy, angle] of [[-0.05, 0.12, -0.9], [0.12, 0.3, 0.3], [-0.24, 0.1, -1.6]]) {
      context.beginPath();
      context.ellipse(cx, cy, 0.15, 0.052, angle, 0, TAU);
      context.fill();
    }
    context.restore();
  }

  function paintPlate(context, x, y, w, h, k, paints) {
    context.save();
    context.translate(x, y);
    context.shadowColor = paints.dark(0.55);
    context.shadowBlur = 12 * k;
    context.shadowOffsetY = 5 * k;
    context.fillStyle = brassSheen(context, -w / 2, w / 2, paints);
    context.beginPath();
    context.roundRect(-w / 2, -h / 2, w, h, 16 * k);
    context.fill();
    context.shadowColor = 'transparent';
    context.strokeStyle = paints.brass(0.28);
    context.lineWidth = 2 * k;
    context.stroke();
    context.fillStyle = paints.brass(0.4);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      context.beginPath();
      context.arc(sx * (w / 2 - 13 * k), sy * (h / 2 - 13 * k), 4.4 * k, 0, TAU);
      context.fill();
    }
    context.restore();
  }

  function paintFittings(context, g, paints) {
    const { cx, knob, k, body, wheel } = g;
    const away = (wheel + body.width / 2) / 2;
    const size = Math.min(1, (body.width / 2 - wheel - 60 * k) / (250 * k)) * k;
    const [w, h] = [176 * size, 124 * size];
    paintPlate(context, cx - away, knob.y, w, h, size, paints);
    context.save();
    context.translate(cx - away, knob.y);
    context.fillStyle = paints.dark(0.94);
    context.beginPath();
    context.roundRect(-56 * size, -42 * size, 112 * size, 84 * size, [40 * size, 40 * size, 8 * size, 8 * size]);
    context.fill();
    context.clip();
    context.fillStyle = tone(paints.toys[2], -0.04);
    context.beginPath();
    context.arc(14 * size, 32 * size, 30 * size, Math.PI, 0);
    context.fill();
    context.fillStyle = paints.brass(0.66);
    context.fillRect(-56 * size, -42 * size, 112 * size, 40 * size);
    context.fillStyle = paints.brass(0.9);
    context.fillRect(-56 * size, -5 * size, 112 * size, 4 * size);
    context.restore();
    paintPlate(context, cx + away, knob.y, w, h, size, paints);
    context.save();
    context.translate(cx + away, knob.y);
    context.fillStyle = paints.dark(0.92);
    context.beginPath();
    context.roundRect(-46 * size, -36 * size, 13 * size, 72 * size, 6 * size);
    context.fill();
    context.strokeStyle = paints.brass(0.34);
    context.lineWidth = 3.4 * size;
    context.beginPath();
    context.arc(26 * size, 0, 31 * size, 0, TAU);
    context.moveTo(-5 * size, 0);
    context.lineTo(57 * size, 0);
    context.stroke();
    context.restore();
    const gap = (away - w / 2 - wheel) / 2;
    if (gap > 26 * k) {
      for (const flip of [-1, 1]) paintScroll(context, cx + flip * (wheel + gap), knob.y + 8 * k, Math.min(gap * 0.76, 62 * k), -flip, paints);
    }
  }

  function paintBody(context, g, paints) {
    const { body, k, cx, dome, ledge, railY, small, count } = g;
    const shadow = paintGlow([[0, paints.dark(0.75)], [0.6, paints.dark(0.4)], [1, paints.dark(0)]]);
    context.drawImage(shadow, body.left - 90 * k, body.top - 20 * k, body.width + 180 * k, ledge - body.top + 120 * k);
    traceBody(context, g);
    const coat = context.createLinearGradient(body.left, 0, body.right, 0);
    for (const [at, shift] of [[0, -0.2], [0.035, -0.04], [0.075, 0.13], [0.13, 0.02], [0.5, 0.035], [0.87, 0], [0.94, 0.07], [0.975, -0.07], [1, -0.23]]) coat.addColorStop(at, paints.enamel(shift));
    context.fillStyle = coat;
    context.fill();
    const fall = context.createLinearGradient(0, body.top, 0, ledge);
    fall.addColorStop(0, paints.lamp(0.3));
    fall.addColorStop(0.22, paints.lamp(0));
    fall.addColorStop(0.62, paints.dark(0));
    fall.addColorStop(1, paints.dark(0.5));
    context.fillStyle = fall;
    context.fill();
    context.strokeStyle = brassSheen(context, body.left, body.right, paints);
    context.lineWidth = 9 * k;
    traceBody(context, g, 4 * k);
    context.stroke();
    context.lineWidth = 2.6 * k;
    const [line, start, foot] = [body.width / 2 - 45 * k, g.rowY - small * 0.42, ledge - 46 * k];
    context.beginPath();
    context.moveTo(cx - line, start);
    context.arcTo(cx - line, foot, cx, foot, 26 * k);
    context.arcTo(cx + line, foot, cx + line, start, 26 * k);
    context.lineTo(cx + line, start);
    context.stroke();

    // The rail the capsules roll along falls a little to both sides.
    const reach = ((count - 1) / 2) * small * 1.1 + 40 * k;
    for (const flip of [-1, 1]) {
      context.beginPath();
      context.moveTo(cx, railY);
      context.lineTo(cx + flip * reach, railY + 4 * k);
      context.strokeStyle = paints.dark(0.4);
      context.lineWidth = 13 * k;
      context.stroke();
      context.strokeStyle = paints.brass(0.82);
      context.lineWidth = 7 * k;
      context.stroke();
      context.strokeStyle = paints.brass(0.96);
      context.lineWidth = 2 * k;
      context.stroke();
    }
    context.fillStyle = paints.dark(0.95);
    context.beginPath();
    context.arc(cx, body.top + 4 * k, g.rc * 1.24, 0, Math.PI);
    context.fill();
    context.strokeStyle = paints.brass(0.84);
    context.lineWidth = 6 * k;
    context.stroke();

    for (let index = 0; index < count; index += 1) {
      const { x, y, d } = g.smallAt(index);
      context.save();
      context.translate(x, y);
      context.fillStyle = paints.dark(0.94);
      context.beginPath();
      context.arc(0, 0, d / 2, 0, TAU);
      context.fill();
      paintBrassRing(context, d * 0.505, d * 0.05, paints);
      context.restore();
    }
    paintFittings(context, g, paints);

    const base = ledge - 26 * k;
    context.fillStyle = brassSheen(context, body.left - 16 * k, body.right + 16 * k, paints);
    context.beginPath();
    context.roundRect(body.left - 16 * k, base, body.width + 32 * k, 44 * k, 8 * k);
    context.fill();
    context.fillStyle = paints.brass(0.24, 0.5);
    context.fillRect(body.left - 16 * k, base + 18 * k, body.width + 32 * k, 3 * k);

    context.save();
    traceDome(context, dome);
    context.clip();
    const inside = context.createLinearGradient(0, dome.top, 0, dome.floor);
    inside.addColorStop(0, paints.lamp(paints.isDay ? 0.5 : 0.34));
    inside.addColorStop(1, paints.dark(paints.isDay ? 0.36 : 0.62));
    context.fillStyle = inside;
    context.fillRect(dome.x - dome.a, dome.top, dome.a * 2, dome.floor - dome.top);
    context.restore();
  }

  function traceDome(context, { x, y, a, b, floor }) {
    const angle = Math.asin((floor - y) / b);
    context.beginPath();
    context.ellipse(x, y, a, b, 0, angle, Math.PI - angle, true);
    context.closePath();
  }

  function paintGlass(context, g, paints) {
    const { dome, k, cx, collar } = g;
    const { x, y, a, b } = dome;
    context.save();
    traceDome(context, dome);
    context.clip();
    const rim = context.createRadialGradient(0, 0, 0.7, 0, 0, 1);
    rim.addColorStop(0, paints.glass(0));
    rim.addColorStop(0.8, paints.glass(0.1));
    rim.addColorStop(1, paints.glass(0.5));
    context.save();
    context.translate(x, y);
    context.scale(a, b);
    context.fillStyle = rim;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
    // A shop window mirrored in the glass, bent along the curve.
    context.strokeStyle = paints.glass(0.42);
    context.lineCap = 'round';
    context.lineWidth = 26 * k;
    context.beginPath();
    context.ellipse(x, y, a * 0.86, b * 0.82, 0, Math.PI * 1.07, Math.PI * 1.31);
    context.stroke();
    context.lineWidth = 11 * k;
    context.beginPath();
    context.ellipse(x, y, a * 0.86, b * 0.82, 0, Math.PI * 1.34, Math.PI * 1.41);
    context.stroke();
    context.strokeStyle = paints.lamp(0.36);
    context.lineWidth = 9 * k;
    context.beginPath();
    context.ellipse(x, y, a * 0.91, b * 0.9, 0, -0.1, 0.42);
    context.stroke();
    context.restore();
    context.strokeStyle = paints.glass(0.7);
    context.lineWidth = 2.6 * k;
    traceDome(context, dome);
    context.stroke();

    const half = dome.neck + 24 * k;
    context.fillStyle = brassSheen(context, cx - half, cx + half, paints);
    context.beginPath();
    context.roundRect(cx - half, collar.top - 4 * k, half * 2, collar.bottom - collar.top + 8 * k, 9 * k);
    context.fill();
    context.fillStyle = paints.brass(0.25, 0.55);
    context.fillRect(cx - half, collar.top + 8 * k, half * 2, 2.6 * k);
    context.fillRect(cx - half, collar.bottom - 9 * k, half * 2, 2.6 * k);

    const cap = a * 0.33;
    const capFoot = y - b * Math.sqrt(1 - (cap / a) ** 2) + 3 * k;
    context.fillStyle = brassSheen(context, cx - cap, cx + cap, paints);
    context.beginPath();
    context.moveTo(cx - cap, capFoot);
    context.bezierCurveTo(cx - cap * 0.9, dome.top - 20 * k, cx - cap * 0.36, dome.top - 25 * k, cx, dome.top - 25 * k);
    context.bezierCurveTo(cx + cap * 0.36, dome.top - 25 * k, cx + cap * 0.9, dome.top - 20 * k, cx + cap, capFoot);
    context.quadraticCurveTo(cx, capFoot + 13 * k, cx - cap, capFoot);
    context.fill();
    context.strokeStyle = paints.brass(0.28, 0.7);
    context.lineWidth = 2.2 * k;
    context.stroke();
    paintBauble(context, cx, dome.top - 32 * k, 15 * k, { l: 0.76, c: 0.13, h: 84 }, paints);
  }

  function paintCollarFir(context, g, paints) {
    const { dome, cx, collar, k, rc } = g;
    const random = createRandom(515);
    const points = [];
    const half = dome.neck + 16 * k;
    // The mouth in the middle stays free for the capsules.
    for (let x = rc * 1.7; x <= half; x += 5 * k) {
      const y = collar.top + (16 + 15 * Math.sin((x / half) * Math.PI * 3) ** 2) * k;
      points.push({ x: cx - x, y }, { x: cx + x, y });
    }
    paintFir(context, points, 34 * k, paints, random);
    context.fillStyle = paints.berry;
    for (let i = 6; i < points.length; i += 13) {
      context.beginPath();
      context.arc(points[i].x, points[i].y + 3 * k, 5.6 * k, 0, TAU);
      context.fill();
    }
  }

  function paintSnow(context, g, paints) {
    const { width, height, ledge, v, body, k } = g;
    const top = ledge + 8 * k;
    const crest = (x) => {
      const isBeside = Math.min(Math.abs(x - body.left), Math.abs(x - body.right));
      return top - (5 * Math.sin(x / (97 * v)) + 4 * Math.sin(x / (41 * v) + 2) + 24 * Math.exp(-((isBeside / (120 * v)) ** 2))) * v;
    };
    const trace = (shift) => {
      context.beginPath();
      context.moveTo(0, height);
      for (let x = 0; x <= width + 12; x += 12) context.lineTo(x, crest(x) + shift);
      context.lineTo(width, height);
      context.closePath();
    };
    trace(-6 * v);
    context.fillStyle = paints.dark(0.25);
    context.fill();
    trace(0);
    const snow = context.createLinearGradient(0, top - 26 * v, 0, height);
    snow.addColorStop(0, paints.snow[0]);
    snow.addColorStop(0.4, paints.snow[0]);
    snow.addColorStop(1, paints.snow[1]);
    context.fillStyle = snow;
    context.fill();
    const random = createRandom(64);
    context.fillStyle = paints.glass(0.95);
    for (let i = 0; i < 60; i += 1) {
      const x = random() * width;
      context.beginPath();
      context.arc(x, crest(x) + random() * 34 * v + 8 * v, (0.8 + random()) * v, 0, TAU);
      context.fill();
    }
  }

  function paintLamps(context, g, paints, garland, bulbs) {
    const { width, dome, cx } = g;
    const spots = [];
    for (let i = 4; i < garland.points.length; i += 9) spots.push({ x: garland.points[i].x, y: garland.points[i].y + ((i * 7) % 11 - 5) * garland.s });
    paintBulbs(context, spots, 4.6 * garland.s, paints, true);
    paintBulbs(context, bulbs, 8.4 * g.k, paints, true);
    const lamp = softGlow(paints.lamp, 0.4);
    const reach = Math.min(width, dome.a * 3.2);
    context.drawImage(lamp, cx - reach / 2, dome.y - reach * 0.32, reach, reach * 0.64);
  }

  /* Sound */

  const POP_NOTES = [587.33, 659.26, 783.99, 880, 987.77];

  // Dull knocks of plastic on plastic, scattered over two seconds without a beat.
  function paintRattle(samples, rate) {
    const length = Math.round(rate * 0.05);
    for (let knock = 0; knock < 74; knock += 1) {
      const from = Math.floor(Math.random() * samples.length);
      const force = 0.25 + Math.random() ** 2 * 0.75;
      const pitch = 210 + Math.random() * 420;
      for (let i = 0; i < length; i += 1) {
        const at = i / rate;
        samples[(from + i) % samples.length] += force * Math.exp(-at * 95) * (Math.sin(TAU * pitch * at) * 0.5 + (Math.random() - 0.5) * 0.08);
      }
    }
  }

  function createCues({ tone: play, thud, ringBell, sweep, loop, now }, findHops) {
    let rattle = null;
    let lastTick = -Infinity;
    let isHigh = false;

    function ratchet(at, weight) {
      thud({ frequency: 2300, sharpness: 5, at, peak: 1.5 * weight, decay: 0.03 });
      play({ type: 'triangle', from: 340, to: 210, at, peak: 0.24 * weight, attack: 0.001, decay: 0.05 });
    }

    function knock(at, weight) {
      play({ type: 'sine', from: 330, to: 190, at, peak: 0.5 * weight, attack: 0.002, decay: 0.12 });
      thud({ frequency: 760, sharpness: 2.4, at, peak: 1.1 * weight, decay: 0.06 });
    }

    function pop(at, weight) {
      play({ type: 'sine', from: 260, to: 920, at, peak: 0.55 * weight, attack: 0.002, decay: 0.09 });
      thud({ frequency: 1500, sharpness: 0.9, at, peak: 1.1 * weight, decay: 0.07 });
      play({ type: 'sine', from: 170, to: 74, at: at + 0.01, peak: 0.6 * weight, attack: 0.003, decay: 0.3 });
    }

    function end() {
      rattle?.stop(now());
      rattle = null;
    }

    return {
      started() {
        end();
        const at = now();
        lastTick = at + 0.7;
        for (let i = 0; i < 10; i += 1) ratchet(at + i * 0.078, 0.7 + (i % 2) * 0.25);
        rattle = loop({ seconds: 2, paint: paintRattle, at });
        rattle?.level(0.6, at + 0.12, 0.6);
      },
      pulse(slowness) {
        const at = now();
        if (slowness > 0) {
          isHigh = !isHigh;
          thud({ frequency: isHigh ? 1250 : 980, sharpness: 5, at, peak: 1.5 + slowness, decay: 0.05 });
          play({ type: 'triangle', from: isHigh ? 392 : 330, at, peak: 0.16 + 0.22 * slowness, attack: 0.002, decay: 0.11 });
          return;
        }
        // Compared without direction, because a preview plans ahead of the clock.
        if (Math.abs(at - lastTick) < RATCHET_SECONDS) return;
        lastTick = at;
        ratchet(at, 0.36);
      },
      settling(seconds) {
        const at = now();
        rattle?.level(0.02, at, seconds * 0.34);
        // The wooden roll of the first capsules along the rail.
        sweep({ from: 150, to: 330, at, seconds: seconds * 0.45, peak: 0.55 });
        findHops(seconds).forEach((moment, i) => knock(at + moment, 0.95 - i * 0.12));
      },
      revealed(index, isLast) {
        const at = now();
        pop(at, isLast ? 1.25 : 0.95);
        if (!isLast) {
          ringBell(POP_NOTES[index % POP_NOTES.length], at + 0.02, 0.24, 1.5);
          return;
        }
        end();
        play({ type: 'sine', from: 130, to: 44, at, peak: 0.75, attack: 0.004, decay: 1.1 });
        [783.99, 987.77, 1174.66, 1567.98, 1975.53, 2349.32].forEach((frequency, i) => ringBell(frequency, at + 0.04 + i * 0.07, 0.3 - i * 0.03, 2.8));
      },
      finished() {
        const at = now();
        end();
        for (const frequency of [392, 783.99, 1174.66, 1567.98]) ringBell(frequency, at + 0.28, 0.17, 3.2);
      },
      stopped: end,
    };
  }

  /* The show */

  function createCapsuleShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    let g = null;
    let paints = null;
    let scale = 1;
    let art = null;
    let tumbles = [];
    let tumbled = 0;
    let act = null;
    let shown = null;
    let light = 0;
    let payoffFrame = 0;
    let warmUpFrame = 0;
    let needsWarmUp = false;

    for (const name of ['room', 'dome', 'front', 'dim', 'lamps', 'show']) {
      canvases[name] = createCanvas(1, 1, `capsule-layer capsule-${name}`);
      layer.append(canvases[name]);
    }
    const front = canvases.show.getContext('2d');
    const domeContext = canvases.dome.getContext('2d');

    function openCanvas(name, box = { left: 0, top: 0, width: g.width, height: g.height }) {
      const canvas = canvases[name];
      canvas.width = Math.round(box.width * scale);
      canvas.height = Math.round(box.height * scale);
      Object.assign(canvas.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
      const context = canvas.getContext('2d', PAINTED_ONCE);
      context.setTransform(scale, 0, 0, scale, -box.left * scale, -box.top * scale);
      return context;
    }

    function createArt() {
      const random = createRandom(8);
      const sizeOf = (r) => Math.ceil(r * 2.14 * scale);
      const drum = Math.ceil(g.big * scale);
      const loose = sizeOf(g.rc);
      const halves = paints.lids.map((lid, i) => [paintHalf(loose, lid, true), paintHalf(loose, paints.toys[i], false)]);
      const gold = { l: 0.82, c: 0.145, h: 86 };
      return {
        halves,
        goldHalves: [paintHalf(loose, { l: 0.95, c: 0.06, h: 90 }, true), paintHalf(loose, gold, false)],
        whole: halves.map(([upper, lower]) => joinHalves(upper, lower)),
        shaded: halves.map(([upper, lower]) => joinHalves(upper, lower, paints.dark(paints.isDay ? 0.34 : 0.5))),
        gloss: paintGloss(loose, paints),
        drum: paintDrum(drum, paints),
        drumFront: paintDrumFront(drum, paints),
        opened: paints.toys.map((colour) => paintOpened(drum, colour, paints)),
        openedGold: paintOpened(drum, gold, paints),
        figures: Array.from({ length: 10 }, (_, digit) => paintFigure(digit, g, paints, scale, false)),
        smears: Array.from({ length: 10 }, (_, digit) => paintFigure(digit, g, paints, scale, true)),
        wheel: paintWheel(Math.ceil(g.wheel * 2 * scale), paints),
        rays: paintRays(paints),
        paleGlow: softGlow(paints.pale, 1),
        goldGlow: softGlow(paints.gold, 1),
        shadow: paintGlow([[0, paints.dark(0.8)], [0.62, paints.dark(0.55)], [0.8, paints.dark(0.2)], [1, paints.dark(0)]]),
        fountain: Array.from({ length: 54 }, (_, i) => {
          const side = random() * 2 - 1;
          return {
            delay: random() ** 1.5 * 0.7, across: side * (0.16 + random() * 0.5), lift: 0.72 + random() * 0.5, size: 0.62 + random() * 0.5, turn: (random() - 0.5) * 16, colour: i % 6, from: side * 0.1,
          };
        }),
        dust: Array.from({ length: 70 }, () => ({
          x: random(), y: random(), delay: random() * 0.9, size: 5 + random() ** 2 * 15, sway: random() * TAU,
        })),
      };
    }

    // Pictures that are drawn in every frame move to the graphics card as finished images.
    function upload(picture) {
      if (Array.isArray(picture)) return picture.map(upload);
      if (!(picture instanceof HTMLCanvasElement)) return picture;
      const copy = createCanvas(picture.width, picture.height);
      copy.getContext('2d').drawImage(picture, 0, 0);
      return copy;
    }

    /* Drawing one moment */

    function put(picture, x, y, width, height = width, alpha = 1) {
      if (alpha <= 0.004) return;
      front.globalAlpha = Math.min(1, alpha);
      front.drawImage(picture, x - width / 2, y - height / 2, width, height);
    }

    function drawDome() {
      domeContext.clearRect(0, 0, g.width, g.height);
      for (const [depth, { balls, radius }] of tumbles.entries()) {
        const pictures = depth === 0 ? art.shaded : art.whole;
        const size = radius * 2.14;
        for (const { x, y, turn, colour } of balls) {
          domeContext.save();
          domeContext.translate(x, y);
          domeContext.save();
          domeContext.rotate(turn);
          domeContext.drawImage(pictures[colour], -size / 2, -size / 2, size, size);
          domeContext.restore();
          domeContext.drawImage(art.gloss, -size / 2, -size / 2, size, size);
          domeContext.restore();
        }
      }
    }

    function drawRays(amount, turn, swell) {
      if (amount <= 0.004) return;
      const reach = Math.hypot(g.width, g.height) * 1.15 * swell;
      for (const [side, share] of [[1, 1], [-1, 0.55]]) {
        front.save();
        front.translate(g.cx, g.bigY);
        front.rotate(turn * side);
        put(art.rays, 0, 0, reach, reach, amount * share);
        front.restore();
      }
    }

    function drawFigures({ x, y, d }, { figure, blend, speed }, alpha) {
      const factor = (d / g.big) / scale;
      const smear = unit((speed - 4) / 9) * 0.7;
      const { width, height } = art.figures[0];
      for (let step = -1; step <= 2; step += 1) {
        const angle = (step - blend) * 1.15;
        if (Math.abs(angle) > 1.4) continue;
        const digit = (figure + step + 10) % 10;
        const flat = Math.cos(angle);
        const middle = y - Math.sin(angle) * 0.5625 * d;
        put(art.figures[digit], x, middle, width * factor, height * factor * flat, alpha * (1 - smear));
        put(art.smears[digit], x, middle, width * factor, height * factor * flat, alpha * smear);
      }
    }

    function drawPlace(pose) {
      const { x, y, d, opened, flare, shade, figures, picture, alpha, digit, ink: inkAlpha } = pose;
      const size = d * PLACE_ROOM;
      put(art.shadow, x, y + d * 0.05, d * 1.42, d * 1.42, 0.6 * alpha * pose.lift);
      put(art.goldGlow, x, y, d * 2.5, d * 2.5, flare * alpha);
      if (opened < 1) {
        put(art.drum, x, y, size, size, alpha);
        if (figures) {
          front.save();
          front.beginPath();
          front.arc(x, y, d * 0.465, 0, TAU);
          front.clip();
          drawFigures(pose, figures, alpha);
          front.restore();
        }
        put(art.drumFront, x, y, size, size, alpha);
      }
      if (opened > 0) {
        const swing = size * (0.9 + 0.1 * overshoot(opened));
        put(picture, x, y, swing, swing, alpha * unit(opened * 2.5));
        const factor = (d / g.big) / scale;
        const { width, height } = art.figures[0];
        put(art.figures[digit], x, y, width * factor, height * factor, alpha * inkAlpha);
      }
      if (shade > 0.004) {
        front.globalAlpha = shade;
        front.fillStyle = paints.dark(1);
        front.beginPath();
        front.arc(x, y, d * 0.545, 0, TAU);
        front.fill();
      }
      put(art.paleGlow, x, y, d * 1.5, d * 1.5, flare * 0.3 * alpha);
    }

    function drawCapsule({ x, y, turn, gap, size, halves, alpha, leak }) {
      const reach = g.rc * 2.14 * size;
      put(art.goldGlow, x, y, reach * 3.4, reach * 3.4, leak * alpha);
      front.save();
      front.translate(x, y);
      front.rotate(turn);
      if (leak > 0) put(art.paleGlow, 0, 0, reach * 1.9, reach * 0.9, leak * alpha);
      const apart = (gap * g.rc * size) / 2;
      put(halves[0], 0, -apart, reach, reach, alpha);
      put(halves[1], 0, apart, reach, reach, alpha);
      front.restore();
      if (gap < 0.02) put(art.gloss, x, y, reach, reach, alpha);
    }

    // After the burst both halves fly off in opposite directions and fall.
    function drawShells({ x, y, since, halves, force }) {
      const span = 0.8;
      if (since < 0 || since > span) return;
      const reach = g.rc * 2.14 * force * (1 + since * 0.5);
      halves.forEach((half, i) => {
        const side = i === 0 ? -1 : 1;
        front.save();
        front.translate(x + side * since * 620 * g.k * force, y - (since * 1500 - since ** 2 * 2500) * g.k);
        front.rotate(side * since * 9);
        put(half, 0, 0, reach, reach, unit((span - since) * 4));
        front.restore();
      });
    }

    function drawFountain(since) {
      const span = Math.min(g.width * 0.62, g.height * 1.1);
      for (const { delay, across, lift, size, turn, colour, from } of art.fountain) {
        const age = since - delay;
        if (age <= 0 || age > 2) continue;
        const x = g.cx + from * g.width + across * span * age * 1.25;
        const y = g.bigY - (lift * 1.75 * age - 1.3 * age * age) * g.height * 0.72;
        const reach = g.rc * 2.14 * size;
        front.save();
        front.translate(x, y);
        front.rotate(turn * age);
        put(art.whole[colour], 0, 0, reach, reach, unit((2 - age) * 4));
        front.restore();
        put(art.gloss, x, y, reach, reach, unit((2 - age) * 4));
      }
    }

    function drawDust(since) {
      for (const { x, y, delay, size, sway } of art.dust) {
        const age = (since - delay) / 1.9;
        if (age <= 0 || age >= 1) continue;
        const reach = size * Math.max(0.6, g.v) * 1.5;
        put(art.paleGlow, x * g.width + Math.sin(age * 4 + sway) * 22 * g.v, (y * 0.8 + age * 0.22) * g.height, reach, reach, Math.sin(age * Math.PI) * 0.9);
      }
    }

    function draw(picture) {
      shown = picture;
      front.setTransform(scale, 0, 0, scale, 0, 0);
      front.globalAlpha = 1;
      front.clearRect(0, 0, g.width, g.height);
      // The sign with the title hangs in front of the window, so light and capsules pass behind it.
      front.save();
      front.beginPath();
      front.rect(0, g.fasciaBottom + 2 * g.v, g.width, g.height);
      front.clip();
      drawRays(picture.rays, picture.rayTurn, picture.raySwell);
      put(art.goldGlow, g.cx, g.bigY, g.width * 1.5, g.height * 1.7, picture.bloom + picture.rays * 0.4);
      front.save();
      front.translate(g.knob.x, g.knob.y);
      put(art.shadow, 0, 8 * g.k, g.wheel * 2.5, g.wheel * 2.5, 0.7);
      front.rotate(picture.handle);
      put(art.wheel, 0, 0, g.wheel * 2);
      front.restore();
      if (picture.fountain > 0) drawFountain(picture.fountain);
      for (const capsule of picture.capsules) if (capsule.isBehind) drawCapsule(capsule);
      for (const pose of picture.places) drawPlace(pose);
      for (const capsule of picture.capsules) if (!capsule.isBehind) drawCapsule(capsule);
      for (const shells of picture.shells) drawShells(shells);
      if (picture.fountain > 0) drawDust(picture.fountain);
      front.restore();
      canvases.dim.style.opacity = picture.dim.toFixed(3);
      canvases.lamps.style.opacity = picture.lamps.toFixed(3);
    }

    // Browsers hand a picture to the graphics card when it is first shown. One frame shows
    // all of them almost invisibly, so that work does not fall into the first draw.
    function warmUp() {
      const everything = Object.values(art).flat(2).filter((picture) => picture instanceof HTMLCanvasElement);
      for (const picture of everything) put(picture, g.cx, g.bigY, 40, 40, 0.005);
      warmUpFrame = requestAnimationFrame(() => draw(shown));
    }

    /* The story */

    const pictureOf = (index) => (index === g.count - 1 ? art.openedGold : art.opened[ROLL_ORDER[index]]);

    const still = () => ({
      rays: 0, rayTurn: 0, raySwell: 1, bloom: 0, handle: 0, fountain: 0, dim: 0, lamps: IDLE_LAMPS, places: [], capsules: [], shells: [],
    });

    const placeAt = (index, at, more) => ({
      ...at, index, opened: 0, flare: 0, shade: 0, lift: 0, alpha: 1, figures: null, digit: 0, ink: 1, picture: pictureOf(index), ...more,
    });

    const resting = (figure) => ({ figure, blend: 0, speed: 0 });

    function idlePicture() {
      return { ...still(), places: Array.from({ length: g.count }, (_, i) => placeAt(i, g.smallAt(i), { figures: resting(0) })) };
    }

    function numberPicture(digits, amount) {
      return {
        ...still(),
        rays: lerp(AFTERGLOW, 1, amount),
        rayTurn: 0.05 + 0.04 * amount,
        raySwell: 1 + 0.1 * amount,
        lamps: lerp(0.85, 1, amount),
        dim: 0.3 * (1 - amount * 0.6),
        places: digits.map((digit, i) => placeAt(i, g.bigAt(i), { digit, opened: 1, lift: 1, flare: 0.1 + 0.25 * amount })),
      };
    }

    const mix = (from, to, share) => ({ x: lerp(from.x, to.x, share), y: lerp(from.y, to.y, share), d: lerp(from.d, to.d, share) });

    // Every click of the ratchet moves the handle on by one lobe, so it always stops in place.
    function handleAt(time) {
      const { settling } = act;
      const until = settling ? Math.ceil((settling.at + 0.12) / RATCHET_SECONDS) : Infinity;
      const clicks = Math.min(time / RATCHET_SECONDS, until);
      const whole = Math.floor(clicks);
      return ((whole + easeInOut((clicks - whole) * 1.7)) * TAU) / HANDLE_LOBES;
    }

    function stirAt(time) {
      const start = easeInOut((time - 0.12) / 0.5);
      if (!act.settling) return start;
      const { at, seconds } = act.settling;
      return start * (1 - easeInOut((time - at) / Math.min(1, seconds * 0.3)));
    }

    function tumbleTo(time) {
      let steps = Math.floor((time - tumbled) / TUMBLE_STEP);
      if (steps > MOST_STEPS_PER_FRAME) {
        tumbled = time - MOST_STEPS_PER_FRAME * TUMBLE_STEP;
        steps = MOST_STEPS_PER_FRAME;
      }
      for (let i = 0; i < steps; i += 1) {
        tumbled += TUMBLE_STEP;
        const stir = stirAt(tumbled);
        for (const tumble of tumbles) tumble.step(stir, TUMBLE_STEP);
      }
      if (steps > 0) drawDome();
    }

    function planSettling(digits, at, seconds) {
      const contacts = digits.map((_, i) => act.roll.motion.contactAt(i));
      const last = digits.length - 1;
      return { digits, at, seconds, contacts, last, alone: contacts[last - 1], final: contacts[last], wait: contacts[last] - contacts[last - 1] };
    }

    function poseOf(index, time) {
      const { settling, leaving } = act;
      const home = g.smallAt(index);
      const figures = act.roll.at(index, time);
      if (!settling || time < Math.min(settling.contacts[index], settling.alone)) {
        if (!leaving || time > RETURN_SECONDS) return placeAt(index, home, { figures });
        const back = easeInOut(time / RETURN_SECONDS);
        return placeAt(index, mix(g.bigAt(index), home, back), { figures, digit: leaving[index], opened: 1 - unit(time / 0.2), ink: 1 - unit(time / 0.2), lift: 1 - back });
      }
      const { contacts, last, alone, wait, final, digits } = settling;
      const since = time - contacts[index];
      const goal = g.bigAt(index);
      if (index === last && since < 0) {
        const near = easeInOut((time - alone - 0.05 * wait) / (0.33 * wait));
        return placeAt(index, mix(home, goal, near), { figures, lift: near });
      }
      const flare = 0.9 * unit(since / 0.05) * Math.exp(-since * 3);
      const opened = unit(since / 0.14);
      const wave = time - final - 0.16 - index * 0.09;
      const cheer = wave > 0 ? 0.075 * Math.exp(-wave * 4.5) * Math.sin(wave * 15) : 0;
      const quiet = time < final ? 0.42 * easeInOut((time - alone - 0.1 * wait) / (0.4 * wait)) : 0.42 * (1 - unit((time - final) / 0.1));
      const at = index === last ? { ...goal, d: goal.d * (1 + 0.13 * Math.exp(-since * 7) * unit(since / 0.04)) } : mix(home, goal, overshoot(since / GROW_SECONDS));
      return placeAt(index, { ...at, d: at.d * (1 + cheer) }, {
        digit: digits[index], figures: opened > 0 ? null : figures, opened, flare: Math.max(flare, 0.1), lift: 1, shade: index === last ? 0 : quiet,
      });
    }

    // A capsule drops out of the mouth, rolls along the rail and bounces on top of its window.
    function rollingCapsule(index, time) {
      const { contacts, at } = act.settling;
      const contact = contacts[index];
      const from = Math.max(at, contact - ROLL_OUT_SECONDS);
      if (time < from || time >= contact) return null;
      const share = (time - from) / (contact - from);
      const { x: goal } = g.smallAt(index);
      const roll = easeInOut((share - 0.16) / 0.56) * 0.5 + unit((share - 0.16) / 0.56) ** 2 * 0.5;
      const x = lerp(g.cx, goal, roll);
      const rest = g.railY - g.rc - 2 * g.k;
      const drop = unit(share / 0.16) ** 2;
      const hop = share > 0.72 ? Math.abs(Math.sin(((share - 0.72) / 0.28) * TAU)) * (1 - share) * 2.6 * g.rc : 0;
      return {
        x, y: lerp(g.collar.top, rest, drop) - hop, turn: (x - g.cx) / g.rc, gap: 0, size: lerp(0.7, 1, drop), halves: art.halves[ROLL_ORDER[index]], alpha: unit(share * 14), leak: 0.5 * unit((share - 0.8) / 0.2),
      };
    }

    const topOf = (index, lean = 0) => {
      const { x, y, d } = g.bigAt(index);
      const reach = d * 0.545 + g.rc * LAST_SIZE;
      return { x: x + Math.sin(lean) * reach, y: y - Math.cos(lean) * reach };
    };

    // The last capsule leaps from digit to digit, then rocks on top of the last window.
    function lastCapsule(time) {
      const { alone, wait, last, final } = act.settling;
      const share = (time - alone) / wait;
      if (share < LEAP[0] || time >= final) return null;
      const halves = art.goldHalves;
      const between = { x: (g.bigAt(last - 2).x + g.bigAt(last - 1).x) / 2, y: g.bigY };
      const stops = [between, topOf(last - 2), topOf(last - 1), topOf(last)];
      for (let i = 1; i < LEAP.length; i += 1) {
        if (share >= LEAP[i]) continue;
        const s = (share - LEAP[i - 1]) / (LEAP[i] - LEAP[i - 1]);
        const [from, to] = [stops[i - 1], stops[i]];
        const height = i === 1 ? g.big * 0.1 : g.rc * 0.9;
        const x = lerp(from.x, to.x, s);
        return { x, y: lerp(from.y, to.y, i === 1 ? easeOut(s) : s) - Math.sin(s * Math.PI) * height, turn: ((x - g.cx) / g.rc) * 0.8, gap: 0, size: LAST_SIZE, halves, alpha: 1, leak: 0.3, isBehind: i === 1 && s < 0.6 };
      }
      const sway = (share - LEAP[3]) / (1 - LEAP[3]);
      const lean = (0.05 + 0.13 * sway) * Math.sin(sway * wait * 0.5 * TAU * 1.25) * unit(sway * 8);
      const { x, y } = topOf(last, lean);
      const gap = PEEKS.reduce((sum, [from, to, wide]) => sum + wide * bump(share, from, to), 0);
      return { x, y, turn: ((topOf(last).x - g.cx) / g.rc) * 0.8 % 0.4 + lean * 5, gap, size: LAST_SIZE, halves, alpha: 1, leak: 0.3 + gap };
    }

    function shellsAt(time) {
      const { contacts, last } = act.settling;
      return contacts.map((contact, i) => ({
        ...(i === last ? topOf(last) : { x: g.smallAt(i).x, y: g.railY - g.rc }),
        since: time - contact,
        halves: i === last ? art.goldHalves : art.halves[ROLL_ORDER[i]],
        force: i === last ? LAST_SIZE : 1,
      }));
    }

    function spinPicture(time) {
      const { settling, leaving } = act;
      const picture = still();
      picture.handle = handleAt(time);
      picture.places = Array.from({ length: g.count }, (_, i) => poseOf(i, time));
      const fading = leaving ? 1 - unit(time / RETURN_SECONDS) : 0;
      picture.rays = AFTERGLOW * fading;
      picture.rayTurn = 0.05;
      picture.dim = 0.3 * fading;
      if (!settling || time < settling.at) return picture;
      const { alone, wait, final, last } = settling;
      picture.capsules = settling.contacts.map((_, i) => (i === last ? lastCapsule(time) : rollingCapsule(i, time))).filter(Boolean);
      picture.shells = shellsAt(time);
      const quiet = easeInOut((time - alone - 0.1 * wait) / (0.38 * wait));
      if (time < final) {
        picture.dim = 0.74 * quiet;
        picture.lamps = lerp(IDLE_LAMPS, 0.12, quiet);
        return picture;
      }
      const since = time - final;
      const calm = easeInOut(since / PAYOFF_SECONDS);
      const rise = easeOut(since / 0.7);
      picture.dim = lerp(0.74 * (1 - unit(since / 0.14)), 0.3, calm);
      picture.lamps = lerp(1, 0.85, calm);
      picture.rays = rise * lerp(1, AFTERGLOW, calm);
      picture.rayTurn = 0.05 + 0.3 * (1 - calm) ** 2;
      picture.raySwell = 0.4 + 0.6 * rise;
      picture.bloom = 0.8 * unit(since / 0.06) * Math.exp(-since * 2.4) * (1 - calm);
      picture.fountain = since;
      return picture;
    }

    // With reduced motion the windows stand still and each digit fades in on its own card.
    function calmPicture(time) {
      const { settling, leaving } = act;
      const picture = still();
      const gone = easeInOut(time / CALM_FADE_SECONDS);
      const empty = (alpha) => Array.from({ length: g.count }, (_, i) => placeAt(i, g.bigAt(i), { alpha, lift: 1 }));
      picture.dim = leaving ? 0.3 : 0.3 * gone;
      picture.places = leaving
        ? numberPicture(leaving, 0).places.map((pose) => ({ ...pose, ink: 1 - gone }))
        : [...idlePicture().places.map((pose) => ({ ...pose, alpha: 1 - gone })), ...empty(gone).map((pose) => ({ ...pose, opened: 1, ink: 0 }))];
      picture.rays = leaving ? AFTERGLOW * (1 - gone) : 0;
      if (!settling) return picture;
      const { digits, contacts, at, last } = settling;
      picture.places = digits.map((digit, i) => {
        const start = Math.max(at, contacts[i] - 0.35);
        return placeAt(i, g.bigAt(i), { digit, opened: 1, lift: 1, flare: 0.1, alpha: 1, ink: easeInOut((time - start) / (act.roll.restAt(i) - start)) });
      });
      picture.rays = AFTERGLOW * easeInOut((time - contacts[last]) / 0.3);
      return picture;
    }

    const pictureAt = (time) => (act.isCalm ? calmPicture(time) : spinPicture(time));

    function drawMoment(time) {
      if (!act.isCalm) tumbleTo(time);
      const picture = pictureAt(time);
      if (light > 0) {
        picture.rays = Math.max(picture.rays, lerp(AFTERGLOW, 1, light));
        picture.lamps = Math.max(picture.lamps, lerp(0.85, 1, light));
      }
      draw(picture);
    }

    // The page stops asking for frames once the last digit rests, but the capsules in the
    // air still have to come down.
    function startPayoff() {
      const { final } = act.settling;
      const startedAt = performance.now();
      const offset = act.time - final;
      const step = (now) => {
        const since = offset + Math.max(0, now - startedAt) / 1000;
        if (since >= PAYOFF_SECONDS) {
          payoffFrame = 0;
          draw(numberPicture(act.settling.digits, light));
          return;
        }
        drawMoment(final + since);
        payoffFrame = requestAnimationFrame(step);
      };
      payoffFrame = requestAnimationFrame(step);
    }

    function stopFrames() {
      cancelAnimationFrame(payoffFrame);
      cancelAnimationFrame(warmUpFrame);
      payoffFrame = 0;
    }

    const boxWithin = (element) => {
      const rect = element.getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      return { left: rect.left - origin.left, top: rect.top - origin.top, bottom: rect.bottom - origin.top, width: rect.width };
    };

    function hopMoments(seconds) {
      const plan = act?.settling;
      const [alone, wait] = plan ? [plan.alone - plan.at, plan.wait] : [seconds * 0.5, seconds * 0.45];
      return LEAP.slice(1).map((share) => alone + wait * share);
    }

    let digits = null;

    return {
      settleSeconds: reelMotion.settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        for (const [name, colour] of [['plate', paints.brass(0.84)], ['plate-light', paints.brass(0.95)], ['on-plate', ink(0.2, 0.045, 60)], ['plate-off', paints.brass(0.42)], ['on-plate-off', paints.brass(0.96)]]) {
          stage.style.setProperty(`--capsule-${name}`, colour);
        }
        g = planStage({ width, height, knob: boxWithin(button), titleBottom: boxWithin(title).bottom, digitCount, figures: measureDigits(fontFamily) });
        // Phones report ratios of three and more, which costs time and shows nothing.
        scale = Math.min(pixelRatio, 2);
        art = Object.fromEntries(Object.entries(createArt()).map(([name, picture]) => [name, upload(picture)]));
        const garland = planGarland(g);
        const bulbs = planBulbs(g);
        const room = openCanvas('room');
        paintRoom(room, g, paints);
        paintReflections(room, g, paints);
        paintBody(room, g, paints);
        paintBulbs(room, bulbs, 8.4 * g.k, paints, false);
        const { dome } = g;
        openCanvas('dome', { left: Math.floor(dome.x - dome.a), top: Math.floor(dome.top), width: Math.ceil(dome.a * 2), height: Math.ceil(dome.floor - dome.top + 4) });
        const glass = openCanvas('front');
        paintGlass(glass, g, paints);
        paintCollarFir(glass, g, paints);
        paintFascia(glass, g, paints);
        paintGarland(glass, g, paints, garland);
        paintSnow(glass, g, paints);
        const dim = openCanvas('dim');
        dim.fillStyle = paints.dark(1);
        dim.fillRect(0, g.fasciaBottom + 2 * g.v, width, height);
        paintLamps(openCanvas('lamps'), g, paints, garland, bulbs);
        openCanvas('show');
        const area = Math.PI * dome.a * dome.b * 0.9;
        const radius = Math.max(8, Math.min(31 * g.k, dome.b * 0.17));
        const count = Math.round((area * 0.47) / (Math.PI * radius * radius));
        tumbles = [[radius * 0.94, 5], [radius, 23]].map(([size, seed]) => createTumble({ dome, radius: size, count: Math.min(66, count), seed, k: g.k }));
        tumbled = act?.time ?? 0;
        drawDome();
        needsWarmUp = true;
      },
      rest(shownDigits) {
        stopFrames();
        act = null;
        light = 0;
        digits = shownDigits ? [...shownDigits] : null;
        draw(digits ? numberPicture(digits, 0) : idlePicture());
        if (needsWarmUp) warmUp();
        needsWarmUp = false;
      },
      begin({ isCalm }) {
        stopFrames();
        light = 0;
        tumbled = 0;
        act = {
          isCalm,
          time: 0,
          settling: null,
          leaving: digits,
          roll: digitRoll.createRoll({ fromDigits: digits || Array(g.count).fill(0), emit: isCalm ? { ...emit, pulse() {} } : emit }),
        };
      },
      settle(result, settleAt, seconds) {
        act.roll.settle(result, settleAt, seconds);
        act.settling = planSettling([...result], settleAt, seconds);
        digits = [...result];
      },
      frame(time) {
        act.time = time;
        act.roll.step(time);
        drawMoment(time);
        const { settling } = act;
        if (!settling || time < settling.at + settling.seconds) return;
        if (act.isCalm) draw(numberPicture(settling.digits, 0));
        else startPayoff();
      },
      win(amount) {
        light = amount;
        // Another range can take the number off the stage while its light still fades.
        if (digits === null || digits.length !== g.count || payoffFrame !== 0) return;
        draw(numberPicture(digits, amount));
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { big, bigY, knob, height, width, count, cx } = g;
        const rowWidth = big * 1.045 * count;
        // The heading, the number and the buttons of the popup need this much height.
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (count * 0.62));
        const bottom = knob.y - knob.r - 0.012 * height;
        const top = Math.max(0.02 * height, Math.min(bigY - big * 0.56, bottom - content));
        const boxWidth = Math.min(width, rowWidth + 0.03 * width);
        return {
          left: origin.left + cx - boxWidth / 2, top: origin.top + top, width: boxWidth, height: bottom - top, rise: Math.min(boxWidth, height) * 0.1,
        };
      },
      cues: createCues(blocks, hopMoments),
      dispose() {
        stopFrames();
        layer.replaceChildren();
        for (const name of ['plate', 'plate-light', 'on-plate', 'plate-off', 'on-plate-off']) stage.style.removeProperty(`--capsule-${name}`);
      },
    };
  }

  /* The picker */

  function drawThumbnail(context, width, height, tokens) {
    const paints = createPaints(tokens);
    const w = (width * 100) / height;
    const middle = w / 2;
    context.save();
    context.scale(height / 100, height / 100);
    const wall = context.createRadialGradient(middle, 32, 4, middle, 40, w * 0.62);
    wall.addColorStop(0, paints.lamp(1));
    wall.addColorStop(0.42, paints.wall.near);
    wall.addColorStop(1, paints.wall.far);
    context.fillStyle = wall;
    context.fillRect(0, 0, w, 100);
    const dome = { x: middle, y: 29, a: 38, b: 23, floor: 45 };
    context.fillStyle = paints.dark(0.5);
    traceDome(context, dome);
    context.fill();
    context.save();
    context.clip();
    const random = createRandom(4);
    const pairs = paints.lids.map((lid, i) => joinHalves(paintHalf(48, lid, true), paintHalf(48, paints.toys[i], false)));
    const gloss = paintGloss(48, paints);
    for (let row = 0; row < 4; row += 1) {
      for (let i = 0; i < 10; i += 1) {
        const [x, y] = [middle - 41 + i * 8.7 + (row % 2) * 4.3, 41 - row * 6.7 - random() * 2];
        context.save();
        context.translate(x, y);
        context.rotate(random() * TAU);
        context.drawImage(pairs[Math.floor(random() * 6)], -4.9, -4.9, 9.8, 9.8);
        context.restore();
        context.drawImage(gloss, x - 4.9, y - 4.9, 9.8, 9.8);
      }
    }
    context.restore();
    context.strokeStyle = paints.glass(0.8);
    context.lineWidth = 0.8;
    traceDome(context, dome);
    context.stroke();
    context.fillStyle = paints.brass(0.8);
    context.fillRect(middle - 31, 44, 62, 4);
    context.beginPath();
    context.ellipse(middle, 7, 13, 3.4, 0, 0, TAU);
    context.fill();
    const coat = context.createLinearGradient(middle - 56, 0, middle + 56, 0);
    for (const [at, shift] of [[0, -0.15], [0.1, 0.12], [0.2, 0.02], [0.85, 0], [1, -0.18]]) coat.addColorStop(at, paints.enamel(shift));
    context.fillStyle = coat;
    context.beginPath();
    context.roundRect(middle - 56, 48, 112, 46, [11, 11, 2, 2]);
    context.fill();
    context.strokeStyle = paints.brass(0.8);
    context.lineWidth = 1;
    context.stroke();
    const figures = measureDigits(getComputedStyle(document.documentElement).getPropertyValue('--display') || 'serif');
    [4, 0, 7].forEach((digit, i) => {
      const x = middle + (i - 1) * 34;
      context.drawImage(paintDrum(120, paints), x - 18.6, 48.4, 37.2, 37.2);
      context.save();
      context.translate(x - 15, 52);
      drawDigit(context, digit, { width: 30, digitHeight: 19, digitBase: 24.5, figures }, paints.figure);
      context.restore();
      context.drawImage(paintDrumFront(120, paints), x - 18.6, 48.4, 37.2, 37.2);
    });
    context.fillStyle = paints.snow[0];
    context.beginPath();
    context.moveTo(0, 100);
    for (let x = 0; x <= w + 4; x += 4) context.lineTo(x, 93.5 + Math.sin(x / 9) * 1.2);
    context.lineTo(w, 100);
    context.fill();
    context.restore();
  }

  designs.register({ id: 'capsule', create: createCapsuleShow, drawThumbnail, soundLevel: 0.8 });
})();
