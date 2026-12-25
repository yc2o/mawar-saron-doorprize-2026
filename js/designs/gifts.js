globalThis.Doorprize = globalThis.Doorprize || {};

// Wrapped presents in a warm room at night, one per digit. The figures turn inside the
// boxes behind a round window, and every digit leaves its box through the open top.
(function () {
  const { designs, digitRoll, paintKit, reelMotion } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, between, createRandom, createCanvas, toOklch, ink, softGlow, measureDigits, placeDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  // What follows the last figure falling into place: a breath, then the box opens.
  const FINALE_SECONDS = 1.45;
  const OPEN_SECONDS = 1;
  const PACK_SECONDS = 0.42;
  const CALM_FADE_SECONDS = 0.5;
  const REST_GOLD = 0.62;
  const FIGURE_STEP = 1.32;

  /* Colour */

  function createPaints(tokens) {
    // Violet accents are not part of this page, so such hues of a custom palette turn to red or blue.
    const safeHue = (h) => (h > 278 && h < 308 ? 262 : h >= 308 && h < 340 ? 12 : h);
    const read = (name) => {
      const { l, c, h } = toOklch(tokens[name]);
      return { l, c, h: safeHue(h) };
    };
    const ground = read('--ground');
    const primary = read('--primary');
    const secondary = read('--secondary');
    const tertiary = read('--tertiary');
    const isLight = ground.l > 0.6;
    const wallL = isLight ? 0.42 : clamp(ground.l + 0.05, 0.23, 0.29);
    const wallC = isLight ? Math.min(0.07, ground.c * 1.7) : Math.min(0.06, ground.c);
    const wall = (l, alpha) => ink(wallL * l, wallC, ground.h, alpha);
    const paper = (tone, l, c = tone.c) => ({ l, c: Math.min(c, 0.17), h: tone.h });
    const cream = { l: 0.93, c: 0.032, h: 88 };
    const kraft = { l: 0.64, c: 0.07, h: 68 };
    const gold = { l: 0.8, c: 0.135, h: 84 };
    const main = paper(primary, clamp(primary.l, 0.42, 0.52));
    const second = paper(secondary, clamp(secondary.l, 0.4, 0.5));
    const third = paper(tertiary, clamp(tertiary.l, 0.6, 0.8));
    return {
      isLight,
      wall,
      main,
      wax: ink(Math.min(main.l, 0.44), main.c, main.h),
      gold: (alpha = 1) => ink(0.84, 0.14, 84, alpha),
      pale: (alpha = 1) => ink(0.965, 0.045, 92, alpha),
      wood: (l, alpha) => ink((isLight ? 0.46 : 0.34) * l, 0.062, 54, alpha),
      shadow: (alpha) => ink(0.09, 0.025, 45, alpha),
      wraps: [
        { base: main, print: cream, ribbon: gold, kind: 'stars' },
        { base: cream, print: main, ribbon: second, kind: 'plaid' },
        { base: second, print: cream, ribbon: main.h === second.h ? gold : paper(primary, 0.5), kind: 'firs' },
        { base: third, print: cream, ribbon: main, kind: 'stripes' },
        { base: kraft, print: cream, ribbon: main, kind: 'flakes' },
        { base: paper(primary, 0.34), print: gold, ribbon: cream, kind: 'dots' },
      ],
    };
  }

  // Dyes lose their colour in the shade, otherwise dark paper looks lit from inside.
  const shade = ({ l, c, h }, factor, alpha) => ink(clamp(l * factor, 0, 0.99), c * (factor > 1 ? 0.85 : factor ** 0.7), h, alpha);

  /* Paper and ribbon */

  function traceStar(ctx, x, y, outer, inner, points, turn = 0) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const r = i % 2 === 0 ? outer : inner;
      const a = turn - Math.PI / 2 + (i * Math.PI) / points;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
  }

  const MOTIFS = {
    stars(ctx, x, y, s, row, column) {
      if ((row + column) % 2) {
        ctx.beginPath();
        ctx.arc(x, y, s * 0.07, 0, TAU);
      } else traceStar(ctx, x, y, s * 0.3, s * 0.1, 8);
      ctx.fill();
    },
    firs(ctx, x, y, s) {
      ctx.beginPath();
      for (const [top, half, foot] of [[-0.36, 0.15, -0.1], [-0.2, 0.21, 0.09], [-0.02, 0.27, 0.28]]) {
        ctx.moveTo(x, y + top * s);
        ctx.lineTo(x + half * s, y + foot * s);
        ctx.lineTo(x - half * s, y + foot * s);
        ctx.closePath();
      }
      ctx.rect(x - s * 0.035, y + s * 0.28, s * 0.07, s * 0.1);
      ctx.fill();
    },
    flakes(ctx, x, y, s) {
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * TAU) / 6;
        const at = (r, turn) => [x + Math.cos(a + turn) * r * s, y + Math.sin(a + turn) * r * s];
        ctx.moveTo(x, y);
        ctx.lineTo(...at(0.32, 0));
        ctx.moveTo(...at(0.29, 0.42));
        ctx.lineTo(...at(0.18, 0));
        ctx.lineTo(...at(0.29, -0.42));
      }
      ctx.stroke();
    },
    dots(ctx, x, y, s) {
      ctx.beginPath();
      ctx.arc(x, y, s * 0.12, 0, TAU);
      ctx.fill();
    },
  };

  /** Wrapping paper with its print, the folds at the edges and the light of the room on it. */
  function paintPaper(ctx, x, y, w, h, wrap, cell) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = shade(wrap.base, 1);
    ctx.fillRect(x, y, w, h);
    const print = (alpha) => shade(wrap.print, 1, alpha);
    if (wrap.kind === 'plaid') {
      for (const [offset, size, alpha] of [[0.1, 0.34, 0.2], [0.62, 0.07, 0.62], [0.78, 0.03, 0.62]]) {
        ctx.fillStyle = print(alpha);
        for (let at = -cell; at < Math.max(w, h) + cell; at += cell) {
          ctx.fillRect(x + at + offset * cell, y, size * cell, h);
          ctx.fillRect(x, y + at + offset * cell, w, size * cell);
        }
      }
    } else if (wrap.kind === 'stripes') {
      for (const [offset, size, alpha] of [[0, 0.3, 0.8], [0.42, 0.05, 0.6], [0.83, 0.05, 0.6]]) {
        ctx.fillStyle = print(alpha);
        for (let at = -h - cell; at < w + cell; at += cell) {
          const left = x + at + offset * cell;
          ctx.beginPath();
          ctx.moveTo(left, y + h);
          ctx.lineTo(left + h, y);
          ctx.lineTo(left + h + size * cell, y);
          ctx.lineTo(left + size * cell, y + h);
          ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = print(0.86);
      ctx.strokeStyle = print(0.9);
      ctx.lineWidth = cell * 0.035;
      const step = cell * 0.62;
      for (let row = 0; row * step < h + cell; row += 1) {
        for (let column = -1; column * step < w + cell; column += 1) {
          MOTIFS[wrap.kind](ctx, x + (column + (row % 2) * 0.5) * step * 1.15, y + (row + 0.3) * step, cell * 0.72, row, column);
        }
      }
    }
    const side = ctx.createLinearGradient(x, 0, x + w, 0);
    for (const [at, alpha] of [[0, 0.5], [0.07, 0.16], [0.4, 0], [0.8, 0.1], [0.95, 0.2], [1, 0.44]]) side.addColorStop(at, ink(0.12, 0.03, 40, alpha));
    ctx.fillStyle = side;
    ctx.fillRect(x, y, w, h);
    const foot = ctx.createLinearGradient(0, y, 0, y + h);
    foot.addColorStop(0, ink(0.98, 0.03, 90, 0.16));
    foot.addColorStop(0.35, ink(0.98, 0.03, 90, 0));
    foot.addColorStop(0.55, ink(0.1, 0.03, 40, 0));
    foot.addColorStop(1, ink(0.1, 0.03, 40, 0.46));
    ctx.fillStyle = foot;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function paintBand(ctx, x, y, w, h, tone, isUpright) {
    const across = isUpright ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
    for (const [at, f] of [[0, 0.66], [0.14, 1.02], [0.38, 1.16], [0.62, 0.94], [0.88, 0.8], [1, 0.58]]) across.addColorStop(at, shade(tone, f));
    ctx.save();
    ctx.shadowColor = ink(0.08, 0.02, 40, 0.55);
    ctx.shadowBlur = Math.min(w, h) * 0.22;
    ctx.fillStyle = across;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.fillStyle = shade(tone, 1.3, 0.6);
    const seam = Math.min(w, h) * 0.05;
    if (isUpright) {
      ctx.fillRect(x + w * 0.09, y, seam, h);
      ctx.fillRect(x + w * 0.88, y, seam, h);
    } else {
      ctx.fillRect(x, y + h * 0.09, w, seam);
      ctx.fillRect(x, y + h * 0.88, w, seam);
    }
  }

  /** One half of a bow, knot at the origin, opening to the right. */
  function paintBowHalf(ctx, s, tone) {
    const satin = (x0, y0, x1, y1, factors) => {
      const gradient = ctx.createLinearGradient(x0 * s, y0 * s, x1 * s, y1 * s);
      factors.forEach((f, i) => gradient.addColorStop(i / (factors.length - 1), shade(tone, f)));
      return gradient;
    };
    const fill = (style, trace) => {
      ctx.beginPath();
      trace();
      ctx.closePath();
      ctx.fillStyle = style;
      ctx.fill();
    };
    fill(satin(0, 0, 0.75, 0.4, [0.55, 0.95, 0.72, 1.05]), () => {
      ctx.moveTo(0, -0.03 * s);
      ctx.bezierCurveTo(0.22 * s, 0.03 * s, 0.4 * s, 0.1 * s, 0.76 * s, 0.24 * s);
      ctx.lineTo(0.68 * s, 0.33 * s);
      ctx.lineTo(0.66 * s, 0.45 * s);
      ctx.bezierCurveTo(0.42 * s, 0.32 * s, 0.18 * s, 0.24 * s, 0, 0.1 * s);
    });
    fill(satin(0.1, -0.5, 0.6, 0.1, [0.5, 0.42, 0.62]), () => {
      ctx.moveTo(0.02 * s, -0.02 * s);
      ctx.bezierCurveTo(0.2 * s, -0.42 * s, 0.62 * s, -0.62 * s, 0.78 * s, -0.36 * s);
      ctx.bezierCurveTo(0.86 * s, -0.12 * s, 0.4 * s, 0.1 * s, 0.02 * s, 0.05 * s);
    });
    fill(satin(0.05, -0.1, 0.75, -0.3, [0.62, 1.12, 0.86, 1.2, 0.8]), () => {
      ctx.moveTo(0, -0.06 * s);
      ctx.bezierCurveTo(0.16 * s, -0.46 * s, 0.56 * s, -0.68 * s, 0.75 * s, -0.42 * s);
      ctx.bezierCurveTo(0.6 * s, -0.44 * s, 0.36 * s, -0.3 * s, 0.24 * s, -0.04 * s);
      ctx.bezierCurveTo(0.4 * s, -0.02 * s, 0.62 * s, -0.12 * s, 0.78 * s, -0.34 * s);
      ctx.bezierCurveTo(0.86 * s, -0.04 * s, 0.36 * s, 0.16 * s, 0, 0.09 * s);
    });
    ctx.strokeStyle = shade(tone, 0.55, 0.6);
    ctx.lineWidth = s * 0.012;
    for (const bend of [0.3, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(0.08 * s, -0.03 * s);
      ctx.quadraticCurveTo(0.2 * s, -bend * s, (bend + 0.1) * s, -(bend + 0.06) * s);
      ctx.stroke();
    }
  }

  function paintKnot(ctx, s, tone) {
    const gradient = ctx.createRadialGradient(-0.03 * s, -0.05 * s, 0, 0, 0, 0.16 * s);
    gradient.addColorStop(0, shade(tone, 1.22));
    gradient.addColorStop(0.6, shade(tone, 0.95));
    gradient.addColorStop(1, shade(tone, 0.6));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(-0.11 * s, -0.12 * s, 0.22 * s, 0.25 * s, 0.07 * s);
    ctx.fill();
  }

  function paintTag(ctx, x, y, s, paints) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = paints.gold(0.9);
    ctx.lineWidth = s * 0.035;
    ctx.beginPath();
    ctx.moveTo(-s * 0.9, -s * 0.62);
    ctx.quadraticCurveTo(-s * 0.2, -s * 0.5, 0, s * 0.16);
    ctx.stroke();
    ctx.rotate(-0.16);
    ctx.shadowColor = ink(0.08, 0.02, 40, 0.5);
    ctx.shadowBlur = s * 0.12;
    ctx.shadowOffsetY = s * 0.05;
    ctx.fillStyle = ink(0.92, 0.035, 86);
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, 0);
    ctx.lineTo(s * 0.16, 0);
    ctx.lineTo(s * 0.33, s * 0.2);
    ctx.lineTo(s * 0.33, s * 1.05);
    ctx.lineTo(-s * 0.33, s * 1.05);
    ctx.lineTo(-s * 0.33, s * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = ink(0.35, 0.05, 50);
    ctx.beginPath();
    ctx.arc(0, s * 0.17, s * 0.055, 0, TAU);
    ctx.fill();
    ctx.fillStyle = shade(paints.main, 1);
    traceStar(ctx, 0, s * 0.62, s * 0.22, s * 0.075, 8);
    ctx.fill();
    ctx.restore();
  }

  function paintBodyRibbon(ctx, w, h, tone) {
    const band = w * 0.13;
    paintBand(ctx, 0, h * 0.5 - band / 2, w, band, tone, false);
    paintBand(ctx, w / 2 - band / 2, 0, band, h, tone, true);
  }

  /** Lid seen from slightly above, its lower front edge from (0, 0) to (w, 0). */
  function paintLid(ctx, w, height, depth, wrap, cell) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, -height);
    ctx.lineTo(w * 0.045, -height - depth);
    ctx.lineTo(w * 0.955, -height - depth);
    ctx.lineTo(w, -height);
    ctx.closePath();
    ctx.clip();
    paintPaper(ctx, 0, -height - depth, w, depth + 1, wrap, cell);
    ctx.fillStyle = ink(0.98, 0.03, 90, 0.2);
    ctx.fillRect(0, -height - depth, w, depth);
    ctx.restore();
    paintPaper(ctx, 0, -height, w, height, wrap, cell);
    ctx.fillStyle = shade(wrap.base, 1.35, 0.7);
    ctx.fillRect(0, -height, w, Math.max(1, height * 0.03));
    paintBand(ctx, w / 2 - w * 0.062, -height - depth, w * 0.124, height + depth, wrap.ribbon, true);
  }

  /** A folded star around the origin, one side of every ray in the light. */
  function paintPaperStar(ctx, size, bright, dark) {
    for (let k = 0; k < 16; k += 1) {
      const a = (k * TAU) / 16;
      const long = k % 2 === 0 ? 0.72 : 0.5;
      for (const side of [-1, 1]) {
        const flank = a + (side * TAU) / 32;
        ctx.fillStyle = side < 0 ? bright : dark;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * size * long, Math.sin(a) * size * long);
        ctx.lineTo(Math.cos(flank) * size * 0.25, Math.sin(flank) * size * 0.25);
        ctx.fill();
      }
    }
  }

  /** A whole closed present without a window, for the small ones around the draw. */
  function paintSmallPresent(ctx, x, base, w, h, wrap, paints) {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.72);
    glow.addColorStop(0, paints.shadow(0.7));
    glow.addColorStop(1, paints.shadow(0));
    ctx.save();
    ctx.translate(x, base);
    ctx.scale(1, 0.2);
    ctx.fillStyle = glow;
    ctx.fillRect(-w, -w, w * 2, w * 2);
    ctx.restore();
    ctx.save();
    ctx.translate(x - w / 2, base - h);
    paintPaper(ctx, 0, 0, w, h, wrap, w * 0.34);
    paintBodyRibbon(ctx, w, h, wrap.ribbon);
    const lid = w * 0.17;
    ctx.fillStyle = paints.shadow(0.35);
    ctx.fillRect(0, 0, w, lid * 0.24);
    ctx.translate(-w * 0.035, lid * 0.05);
    paintLid(ctx, w * 1.07, lid, w * 0.07, wrap, w * 0.34);
    ctx.translate(w * 0.535, -lid - w * 0.05);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      paintBowHalf(ctx, w * 0.46, wrap.ribbon);
      ctx.restore();
    }
    paintKnot(ctx, w * 0.46, wrap.ribbon);
    ctx.restore();
  }

  /* Geometry */

  function planStage({ width, height, buttonBox, titleBottom, digitCount, figures }) {
    const floorRoom = buttonBox.top - Math.max(8, height * 0.018);
    const top = titleBottom + height * 0.012;
    const available = floorRoom - top;
    const gapRatio = digitCount === 3 ? 0.17 : 0.09;
    const byWidth = (width * (width < height ? 0.94 : 0.95)) / (digitCount + (digitCount - 1) * gapRatio);
    const boxHeight = Math.min(available * 0.46, byWidth * 1.12);
    const boxWidth = Math.min(byWidth, boxHeight * 1.18);
    const sunk = boxHeight * 0.05;
    const digitHeight = Math.min(available - boxHeight + sunk - height * 0.036, boxWidth / figures.aspect);
    const base = floorRoom - Math.max(0, available - boxHeight - digitHeight) * 0.42;
    const gap = boxWidth * gapRatio;
    const rowWidth = digitCount * boxWidth + (digitCount - 1) * gap;
    const left = (width - rowWidth) / 2;
    return {
      width,
      height,
      buttonBox,
      top,
      base,
      boxWidth,
      boxHeight,
      rowWidth,
      figures,
      digitHeight,
      sunk,
      hole: Math.min(boxHeight * 0.44, boxWidth * 0.44),
      lidHeight: boxWidth * 0.155,
      lidDepth: boxWidth * 0.06,
      horizon: Math.max(height * 0.56, base - boxHeight * 0.62),
      boxes: Array.from({ length: digitCount }, (_, i) => left + boxWidth / 2 + i * (boxWidth + gap)),
    };
  }

  /* Room */

  function paintNightWindow(ctx, g, paints) {
    const { width, height, horizon } = g;
    const w = Math.min(width * 0.62, height * 1.15);
    const x = (width - w) / 2;
    const y = g.top + height * 0.028;
    const h = horizon - y - height * 0.045;
    const frame = Math.max(7, height * 0.017);
    const wood = (l) => ink((paints.isLight ? 0.86 : 0.62) * l, 0.045, 72);

    ctx.save();
    ctx.shadowColor = paints.shadow(0.6);
    ctx.shadowBlur = height * 0.04;
    ctx.fillStyle = wood(0.8);
    ctx.fillRect(x - frame, y - frame, w + frame * 2, h + frame * 2);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, ink(0.17, 0.05, 256));
    sky.addColorStop(0.7, ink(0.3, 0.065, 250));
    sky.addColorStop(1, ink(0.4, 0.06, 245));
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);
    const random = createRandom(91);
    for (let i = 0; i < 70; i += 1) {
      ctx.fillStyle = ink(0.95, 0.02, 90, 0.25 + random() * 0.55);
      ctx.beginPath();
      ctx.arc(x + random() * w, y + random() * h * 0.6, height * (0.0007 + random() * 0.001), 0, TAU);
      ctx.fill();
    }
    [[0.66, 0.42, 0.055], [0.78, 0.55, 0.075]].forEach(([at, l, swell], layer) => {
      ctx.fillStyle = ink(l, 0.045, 248);
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      for (let i = 0; i <= 40; i += 1) {
        const t = i / 40;
        ctx.lineTo(x + t * w, y + h * (at - Math.sin(t * 7 + layer * 2.2) * swell * 0.6 - Math.sin(t * 3.1 + layer) * swell));
      }
      ctx.lineTo(x + w, y + h);
      ctx.fill();
      for (let i = 0; i < 26; i += 1) {
        const t = random();
        const size = h * (0.07 + random() * 0.09) * (layer + 0.7);
        const fx = x + t * w;
        const fy = y + h * (at - Math.sin(t * 7 + layer * 2.2) * swell * 0.6 - Math.sin(t * 3.1 + layer) * swell) + size * 0.2;
        ctx.fillStyle = ink(0.24 - layer * 0.04, 0.045, 225);
        ctx.beginPath();
        ctx.moveTo(fx, fy - size);
        ctx.lineTo(fx + size * 0.27, fy);
        ctx.lineTo(fx - size * 0.27, fy);
        ctx.fill();
      }
    });
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = ink(0.97, 0.01, 240, 0.3 + random() * 0.5);
      ctx.beginPath();
      ctx.arc(x + random() * w, y + random() * h, height * (0.001 + random() * 0.0022), 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    const bar = frame * 0.62;
    const columns = w > height * 0.7 ? 4 : 3;
    ctx.fillStyle = wood(0.92);
    for (let i = 1; i < columns; i += 1) ctx.fillRect(x + (w * i) / columns - bar / 2, y, bar, h);
    ctx.fillRect(x, y + h * 0.4 - bar / 2, w, bar);
    ctx.fillStyle = wood(1.2);
    for (let i = 1; i < columns; i += 1) ctx.fillRect(x + (w * i) / columns - bar / 2, y, bar * 0.24, h);
    ctx.fillRect(x - frame, y - frame, w + frame * 2, frame * 0.2);
    ctx.fillStyle = ink(0.97, 0.012, 240, 0.9);
    for (let i = 0; i < columns; i += 1) {
      const left = x + (w * i) / columns + bar / 2;
      const pane = w / columns - bar;
      for (const foot of [y + h * 0.4 - bar / 2, y + h]) {
        ctx.beginPath();
        ctx.moveTo(left, foot);
        ctx.lineTo(left, foot - h * 0.05);
        ctx.quadraticCurveTo(left + pane * 0.25, foot - h * 0.008, left + pane * 0.55, foot - h * 0.012);
        ctx.quadraticCurveTo(left + pane * 0.85, foot - h * 0.012, left + pane, foot - h * 0.034);
        ctx.lineTo(left + pane, foot);
        ctx.fill();
      }
    }
    ctx.fillStyle = wood(1.08);
    ctx.fillRect(x - frame * 2, y + h + frame * 0.6, w + frame * 4, frame * 1.1);
    paintGarland(ctx, x - frame, x + w + frame, y - frame * 0.4, g, paints);
  }

  function paintGarland(ctx, from, to, y, g, paints) {
    const random = createRandom(33);
    const size = g.height * 0.034;
    const swags = 4;
    const at = (t) => {
      const p = (t * swags) % 1;
      return [lerp(from, to, t), y + size * (0.1 + 4 * p * (1 - p) * 0.95)];
    };
    const count = Math.round((to - from) / (size * 0.055));
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i += 1) {
      const [x, cy] = at(random() * 0.9999);
      const a = random() * TAU;
      const length = size * (0.4 + random() * 0.55);
      ctx.strokeStyle = ink(0.24 + random() * 0.2, 0.07, 150);
      ctx.lineWidth = size * 0.07;
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x + Math.cos(a) * length, cy + Math.sin(a) * length * 0.75);
      ctx.stroke();
    }
    const glow = softGlow(paints.gold, 0.9);
    for (let i = 0; i < 26; i += 1) {
      const [x, cy] = at((i + 0.5) / 26);
      const py = cy + (random() - 0.5) * size * 0.7;
      ctx.drawImage(glow, x - size * 0.9, py - size * 0.9, size * 1.8, size * 1.8);
      ctx.fillStyle = paints.pale();
      ctx.beginPath();
      ctx.arc(x, py, size * 0.1, 0, TAU);
      ctx.fill();
    }
  }

  function paintFloor(ctx, g, paints) {
    const { width, height, horizon } = g;
    const random = createRandom(58);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizon, width, height - horizon);
    ctx.clip();
    ctx.fillStyle = paints.wood(0.8);
    ctx.fillRect(0, horizon, width, height - horizon);
    const eye = horizon - height * 0.42;
    const edge = (x, y) => width / 2 + ((x - width / 2) * (y - eye)) / (height - eye);
    const plank = Math.max(46, height * 0.085);
    for (let x = width / 2 - width * 1.25; x < width / 2 + width * 1.25; x += plank) {
      let y = horizon - random() * height * 0.08;
      while (y < height) {
        const next = y + height * (0.07 + random() * 0.16) * (0.45 + (y - horizon) / (height - horizon));
        ctx.fillStyle = paints.wood(0.74 + random() * 0.42);
        ctx.beginPath();
        ctx.moveTo(edge(x, y), y);
        ctx.lineTo(edge(x + plank, y), y);
        ctx.lineTo(edge(x + plank, next), next);
        ctx.lineTo(edge(x, next), next);
        ctx.fill();
        ctx.strokeStyle = paints.wood(0.4, 0.75);
        ctx.lineWidth = Math.max(1, height * 0.0016);
        ctx.stroke();
        ctx.strokeStyle = paints.wood(0.5, 0.28);
        for (let i = 0; i < 3; i += 1) {
          const at = x + plank * (0.15 + random() * 0.7);
          ctx.beginPath();
          ctx.moveTo(edge(at, y), y);
          ctx.quadraticCurveTo(edge(at + plank * 0.08, (y + next) / 2), (y + next) / 2, edge(at, next), next);
          ctx.stroke();
        }
        y = next;
      }
    }
    const depth = ctx.createLinearGradient(0, horizon, 0, height);
    depth.addColorStop(0, paints.shadow(0.62));
    depth.addColorStop(0.3, paints.shadow(0.08));
    depth.addColorStop(1, paints.shadow(0.42));
    ctx.fillStyle = depth;
    ctx.fillRect(0, horizon, width, height - horizon);
    ctx.restore();
  }

  function paintRug(ctx, g, paints) {
    const { width, base, boxHeight, rowWidth } = g;
    ctx.save();
    ctx.translate(width / 2, base - boxHeight * 0.02);
    const rx = rowWidth * 0.6;
    const ring = (size, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * size, boxHeight * 0.3 * size, 0, 0, TAU);
      ctx.fill();
    };
    ring(1.015, paints.shadow(0.5));
    const [first, , second] = paints.wraps;
    ring(1, shade(first.base, 0.62));
    ring(0.965, ink(0.72, 0.05, 80));
    ring(0.945, shade(second.base, 0.6));
    ring(0.87, ink(0.72, 0.05, 80));
    ring(0.855, shade(first.base, 0.56));
    ctx.fillStyle = ink(0.78, 0.06, 82);
    for (let i = 0; i < 48; i += 1) {
      const a = (i * TAU) / 48;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * rx * 0.907, Math.sin(a) * boxHeight * 0.272, rx * 0.009, boxHeight * 0.009, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function paintRoom(ctx, g, paints) {
    const { width, height, horizon } = g;
    const wall = ctx.createLinearGradient(0, 0, 0, horizon);
    wall.addColorStop(0, paints.wall(0.82));
    wall.addColorStop(1, paints.wall(1.12));
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, horizon);
    const stripe = Math.max(26, height * 0.052);
    for (let x = (width / 2) % stripe - stripe, i = 0; x < width; x += stripe, i += 1) {
      ctx.fillStyle = paints.wall(1.22, i % 2 ? 0.34 : 0);
      ctx.fillRect(x, 0, stripe, horizon);
      if (i % 2) continue;
      ctx.fillStyle = paints.wall(1.5, 0.3);
      for (let y = stripe * 0.6; y < horizon; y += stripe * 1.3) {
        traceStar(ctx, x + stripe / 2, y, stripe * 0.17, stripe * 0.05, 4);
        ctx.fill();
      }
    }
    paintNightWindow(ctx, g, paints);
    const board = height * 0.036;
    ctx.fillStyle = paints.wall(1.55);
    ctx.fillRect(0, horizon - board, width, board);
    ctx.fillStyle = paints.wall(2, 0.7);
    ctx.fillRect(0, horizon - board, width, Math.max(1, board * 0.08));
    ctx.fillStyle = paints.wall(0.9, 0.7);
    ctx.fillRect(0, horizon - board * 0.72, width, Math.max(1, board * 0.06));
    paintFloor(ctx, g, paints);

    // The fire burns outside the picture on the right and reaches the wall and the floor.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const fire = softGlow((alpha) => ink(0.7, 0.16, 54, alpha), 0.85);
    ctx.drawImage(fire, width * 0.55, horizon - height * 0.62, width * 0.85, height * 1.15);
    const moon = softGlow((alpha) => ink(0.6, 0.07, 245, alpha), 0.3);
    ctx.drawImage(moon, width * 0.14, horizon - height * 0.1, width * 0.72, height * 0.44);
    ctx.restore();
    paintRug(ctx, g, paints);

    const frame = ctx.createRadialGradient(width / 2, height * 0.52, Math.min(width, height) * 0.45, width / 2, height * 0.52, Math.hypot(width, height) * 0.58);
    frame.addColorStop(0, paints.shadow(0));
    frame.addColorStop(1, paints.shadow(0.6));
    ctx.fillStyle = frame;
    ctx.fillRect(0, 0, width, height);
  }

  function paintSmallPresents(ctx, g, paints) {
    const { width, height, horizon } = g;
    const margin = (width - g.rowWidth) / 2;
    const { wraps } = paints;
    const small = Math.min(margin * 0.62, g.boxWidth * 0.52);
    if (small > 44) {
      const back = horizon + (g.base - horizon) * 0.62;
      paintSmallPresent(ctx, margin * 0.34, back, small, small * 1.15, wraps[2], paints);
      paintSmallPresent(ctx, margin * 0.66, back + small * 0.36, small * 0.74, small * 0.55, wraps[4], paints);
      paintSmallPresent(ctx, width - margin * 0.36, back, small * 1.02, small * 0.82, wraps[0], paints);
      paintSmallPresent(ctx, width - margin * 0.4, back - small * 0.82 - small * 0.18, small * 0.62, small * 0.46, wraps[1], paints);
      paintSmallPresent(ctx, width - margin * 0.72, back + small * 0.36, small * 0.6, small * 0.6, wraps[3], paints);
    }
    const front = Math.min(height * 0.082, (width - g.buttonBox.width) * 0.12);
    const floor = height - Math.max(8, height * 0.035);
    const beside = g.buttonBox.width / 2 + front * 1.25;
    paintSmallPresent(ctx, width / 2 - beside, floor, front * 1.3, front * 0.72, wraps[3], paints);
    paintSmallPresent(ctx, width / 2 + beside, floor, front * 1.1, front * 0.86, wraps[2], paints);
    if (width > height) {
      paintSmallPresent(ctx, width / 2 - beside - front * 1.7, floor - front * 0.12, front * 1.1, front * 1.02, wraps[1], paints);
      paintSmallPresent(ctx, width / 2 + beside + front * 1.6, floor - front * 0.1, front * 1.45, front * 0.7, wraps[5], paints);
    }
  }

  /** Light for the whole room, laid over it while the boxes stand open. */
  function paintGold(ctx, g, paints) {
    const { width, height, base, boxHeight } = g;
    const y = base - boxHeight;
    const reach = Math.hypot(width, height) * 0.7;
    const haze = ctx.createRadialGradient(width / 2, y, 0, width / 2, y, reach);
    haze.addColorStop(0, ink(0.78, 0.15, 74, 0.95));
    haze.addColorStop(0.45, ink(0.62, 0.15, 62, 0.86));
    haze.addColorStop(1, ink(0.42, 0.12, 50, 0.7));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, g.horizon);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, g.horizon);
    ctx.clip();
    ctx.translate(width / 2, y);
    const random = createRandom(12);
    const ray = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
    ray.addColorStop(0, paints.pale(0.42));
    ray.addColorStop(0.6, paints.gold(0.16));
    ray.addColorStop(1, paints.gold(0));
    ctx.fillStyle = ray;
    for (let i = 0; i < 26; i += 1) {
      const a = Math.PI * (1 + (i + random() * 0.7) / 26);
      const half = 0.012 + random() * 0.034;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - half) * reach, Math.sin(a - half) * reach);
      ctx.lineTo(Math.cos(a + half) * reach, Math.sin(a + half) * reach);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(softGlow(paints.gold, 0.4), -width * 0.05, g.horizon, width * 1.1, (height - g.horizon) * 1.1);
  }

  function paintHush(ctx, g) {
    const x = g.boxes.at(-1);
    const y = g.base - g.boxHeight * 0.55;
    const near = g.boxWidth * 0.55;
    const far = Math.max(g.boxWidth * 1.35, near * 2);
    const veil = ctx.createRadialGradient(x, y, near, x, y, far);
    veil.addColorStop(0, ink(0.06, 0.02, 40, 0));
    veil.addColorStop(0.5, ink(0.06, 0.02, 40, 0.46));
    veil.addColorStop(1, ink(0.06, 0.02, 40, 0.7));
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, g.width, g.height);
  }

  /* Sprites */

  function createArt(g, paints, scale) {
    const { boxWidth: w, boxHeight: h, hole, lidHeight, lidDepth, figures, digitHeight } = g;
    const cell = w * 0.2;
    const sprite = (width, height, paint) => {
      const canvas = createCanvas(width * scale, height * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      paint(ctx, width, height);
      return { canvas, width, height };
    };
    const punch = (ctx) => {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'black';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, hole, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    };
    const presents = g.boxes.map((_, i) => {
      const wrap = paints.wraps[i % paints.wraps.length];
      return {
        front: sprite(w, h, (ctx) => {
          paintPaper(ctx, 0, 0, w, h, wrap, cell);
          punch(ctx);
        }),
        ribbon: sprite(w, h, (ctx) => {
          paintBodyRibbon(ctx, w, h, wrap.ribbon);
          punch(ctx);
        }),
        cover: sprite(hole * 2, hole * 2, (ctx) => {
          ctx.translate(hole, hole);
          ctx.fillStyle = shade(wrap.base.l > 0.85 ? wrap.print : wrap.base, 0.62);
          ctx.beginPath();
          ctx.arc(0, 0, hole, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = paints.gold(0.75);
          ctx.lineWidth = hole * 0.016;
          for (const r of [0.86, 0.81]) {
            ctx.beginPath();
            ctx.arc(0, 0, hole * r, 0, TAU);
            ctx.stroke();
          }
          paintPaperStar(ctx, hole, ink(0.93, 0.06, 90), ink(0.72, 0.12, 78));
          ctx.fillStyle = shade(wrap.ribbon, 0.95);
          ctx.beginPath();
          ctx.arc(0, 0, hole * 0.1, 0, TAU);
          ctx.fill();
        }),
        lid: sprite(w * 1.3, (lidHeight + lidDepth) * 2.2, (ctx) => {
          ctx.translate(w * 0.115, lidHeight + lidDepth);
          paintLid(ctx, w * 1.07, lidHeight, lidDepth, wrap, cell);
          paintTag(ctx, w * 0.93, -lidHeight * 0.72, lidHeight * 0.95, paints);
        }),
        bow: sprite(w * 0.5, w * 0.62, (ctx) => {
          ctx.translate(w * 0.06, w * 0.36);
          paintBowHalf(ctx, w * 0.5, wrap.ribbon);
        }),
        knot: sprite(w * 0.2, w * 0.2, (ctx) => {
          ctx.translate(w * 0.1, w * 0.1);
          paintKnot(ctx, w * 0.5, wrap.ribbon);
        }),
      };
    });

    const rim = sprite(hole * 2.3, hole * 2.3, (ctx, size) => {
      const c = size / 2;
      const inner = ctx.createRadialGradient(c, c + hole * 0.05, hole * 0.72, c, c, hole);
      inner.addColorStop(0, paints.shadow(0));
      inner.addColorStop(1, paints.shadow(0.72));
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(c, c, hole, 0, TAU);
      ctx.fill();
      const metal = ctx.createLinearGradient(0, 0, size, size);
      [[0, 0.93], [0.3, 0.74], [0.5, 0.9], [0.75, 0.56], [1, 0.78]].forEach(([at, l]) => metal.addColorStop(at, ink(l, 0.115, 82)));
      ctx.shadowColor = paints.shadow(0.6);
      ctx.shadowBlur = hole * 0.08;
      ctx.strokeStyle = metal;
      ctx.lineWidth = hole * 0.085;
      ctx.beginPath();
      ctx.arc(c, c, hole * 1.02, 0, TAU);
      ctx.stroke();
    });

    const padding = digitHeight * 0.08;
    const digitWidth = figures.aspect * digitHeight + padding * 2;
    const digits = Array.from({ length: 10 }, (_, digit) => sprite(digitWidth, digitHeight + padding * 2, (ctx, width) => {
      placeDigit(ctx, digit, { width, digitHeight, digitBase: digitHeight + padding, figures }, (text, x, y, size) => {
        const deep = (digitHeight * 0.02) / size;
        ctx.lineJoin = 'round';
        ctx.lineWidth = (digitHeight * 0.05) / size;
        ctx.strokeStyle = ink(0.2, 0.055, 42);
        ctx.strokeText(text, x, y);
        ctx.strokeText(text, x, y + deep * 1.4);
        ctx.fillStyle = ink(0.68, 0.135, 70);
        ctx.fillText(text, x, y + deep);
        ctx.fillStyle = paints.pale();
        ctx.fillText(text, x, y);
      });
    }));

    const beam = sprite(w * 2, digitHeight * 1.35, (ctx, width, height) => {
      ctx.filter = `blur(${w * 0.05 * scale}px)`;
      const light = ctx.createLinearGradient(0, height, 0, height * 0.06);
      light.addColorStop(0, paints.pale(0.95));
      light.addColorStop(0.3, paints.gold(0.6));
      light.addColorStop(1, paints.gold(0));
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(width / 2 - w * 0.4, height);
      ctx.lineTo(width / 2 - w * 0.68, height * 0.06);
      ctx.lineTo(width / 2 + w * 0.68, height * 0.06);
      ctx.lineTo(width / 2 + w * 0.4, height);
      ctx.fill();
    });

    const bit = w * 0.15;
    const tones = [ink(0.9, 0.09, 90), shade(paints.wraps[0].base, 1.15), shade(paints.wraps[2].base, 1.2), ink(0.82, 0.14, 82)];
    const bits = tones.flatMap((tone, i) => [
      sprite(bit, bit, (ctx) => {
        ctx.fillStyle = tone;
        traceStar(ctx, bit / 2, bit / 2, bit * 0.48, bit * 0.2, 5 + (i % 2) * 3);
        ctx.fill();
        ctx.fillStyle = ink(0.99, 0.02, 90, 0.4);
        traceStar(ctx, bit / 2, bit / 2, bit * 0.24, bit * 0.1, 5 + (i % 2) * 3);
        ctx.fill();
      }),
      sprite(bit * 0.7, bit * 1.6, (ctx, width, height) => {
        ctx.strokeStyle = tone;
        ctx.lineWidth = bit * 0.12;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k <= 24; k += 1) ctx.lineTo(width / 2 + Math.sin(k * 0.36) * width * 0.34, height * (0.08 + (k / 24) * 0.84));
        ctx.stroke();
      }),
    ]);

    const inside = (stops, decorate) => sprite(w, h, (ctx) => {
      const gradient = ctx.createRadialGradient(w / 2, h * 0.5, 0, w / 2, h * 0.5, w * 0.62);
      stops.forEach(([at, colour]) => gradient.addColorStop(at, colour));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
      if (!decorate) return;
      ctx.translate(w / 2, h / 2);
      decorate(ctx);
    });
    return {
      presents,
      rim,
      digits,
      beam,
      bits,
      dark: inside([[0, ink(0.34, 0.085, 48)], [0.6, ink(0.2, 0.06, 40)], [1, ink(0.12, 0.03, 38)]]),
      bright: inside([[0, ink(0.95, 0.09, 92)], [0.5, ink(0.82, 0.15, 80)], [1, ink(0.6, 0.14, 62)]], (ctx) => paintPaperStar(ctx, hole, ink(0.99, 0.03, 95, 0.85), ink(0.88, 0.12, 84, 0.85))),
      glow: softGlow(paints.gold, 0.95),
      ground: softGlow(paints.shadow, 0.95),
    };
  }

  /* Sound: rustling paper, wooden hops, ribbon, a pop with a chime, a heartbeat */

  const CHIMES = [523.25, 659.25, 783.99, 880, 1046.5];
  const FANFARE = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];

  function createCues({ tone, thud, ringBell, sweep, now, isAudible }) {
    let nextHop = 0;
    let hops = 0;
    const rustle = (at, seconds, peak) => {
      for (let i = 0; i < 9; i += 1) {
        thud({ frequency: 2600 + ((i * 1370) % 3900), sharpness: 0.9, at: at + (seconds * i) / 9 + (i % 3) * 0.011, peak: peak * (0.5 + ((i * 5) % 4) / 6), decay: 0.035 });
      }
    };
    const pop = (at, peak) => {
      sweep({ from: 900, to: 4600, at, seconds: 0.26, peak: peak * 0.55 });
      tone({ type: 'sine', from: 230, to: 95, at: at + 0.16, peak, attack: 0.003, decay: 0.2 });
      thud({ frequency: 760, sharpness: 1.2, at: at + 0.16, peak: peak * 0.8, decay: 0.07 });
    };
    return {
      started() {
        const at = now();
        nextHop = at + 0.3;
        rustle(at, 0.42, 0.2);
        sweep({ from: 3200, to: 1100, at, seconds: 0.5, peak: 0.12 });
      },
      pulse(slowness) {
        if (!isAudible()) return;
        const at = now();
        if (slowness > 0.12) {
          for (const [delay, level] of [[0, 1], [0.17, 0.7]]) {
            tone({ type: 'sine', from: 74, to: 46, at: at + delay, peak: 0.62 * level * (0.45 + slowness * 0.55), attack: 0.008, decay: 0.22 });
          }
          thud({ frequency: 1500, sharpness: 3, at, peak: 0.16 * slowness, decay: 0.03 });
          return;
        }
        if (at < nextHop) return;
        hops += 1;
        nextHop = at + 0.17;
        thud({ frequency: 270 + (hops % 3) * 60, sharpness: 2.4, at, peak: 0.34, decay: 0.07 });
        tone({ type: 'sine', from: 150 + (hops % 3) * 26, to: 90, at, peak: 0.16, attack: 0.002, decay: 0.07 });
        if (hops % 3 === 0) rustle(at + 0.03, 0.12, 0.07);
      },
      settling() {
        sweep({ from: 700, to: 2600, at: now(), seconds: 0.5, peak: 0.14 });
      },
      revealed(index, isLast) {
        const at = now();
        pop(at, isLast ? 0.6 : 0.42);
        rustle(at + 0.05, 0.22, isLast ? 0.2 : 0.13);
        if (!isLast) {
          ringBell(CHIMES[index % CHIMES.length], at + 0.17, 0.28, 1.7);
          return;
        }
        ringBell(261.63, at + 0.17, 0.3, 2.8);
        FANFARE.forEach((frequency, step) => ringBell(frequency, at + 0.2 + step * 0.085, 0.15 + step * 0.018, 1.5 + step * 0.16));
      },
      finished() {},
      stopped() {},
    };
  }

  /* Show */

  const CLOSED = {
    hop: 0, squash: 0, tilt: 0, shift: 0, roll: null, cover: 1, ribbon: 0, lid: 0, crack: 0, rise: 0, glow: 0, halo: 0, digit: null,
  };
  const opened = (digit) => ({ ...CLOSED, cover: 0, ribbon: 1, lid: 1, rise: 1, glow: 1, digit });

  // Rises past its place and sinks back once, like something that jumped out of the box.
  const springOut = (x) => {
    const u = unit(x);
    return u === 1 ? 1 : 1 - Math.exp(-6.4 * u) * Math.cos(u * 5.6) * (1 - u ** 4);
  };

  function createGiftShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    for (const name of ['room', 'gold', 'around', 'scene', 'hush']) {
      canvases[name] = createCanvas(1, 1, `layer gifts-${name}`);
      layer.append(canvases[name]);
    }
    const scene = canvases.scene.getContext('2d');
    let g = null;
    let art = null;
    let shown = null;
    let act = null;
    let burst = null;

    function boxWithin(element) {
      const box = element.getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      return { top: box.top - origin.top, bottom: box.bottom - origin.top, left: box.left - origin.left, width: box.width };
    }

    function setOpacity(name, opacity) {
      const { style } = canvases[name];
      style.visibility = opacity < 0.004 ? 'hidden' : 'visible';
      style.opacity = opacity.toFixed(3);
    }

    const put = ({ canvas, width, height }, x, y) => scene.drawImage(canvas, x, y, width, height);

    function putDigit(digit, x, centre, size) {
      const { canvas, width, height } = art.digits[digit];
      const share = size / g.digitHeight;
      scene.drawImage(canvas, x - (width * share) / 2, centre - (height * share) / 2, width * share, height * share);
    }

    function drawPresent(index, state, alpha = 1) {
      const { boxWidth: w, boxHeight: h, hole, lidHeight, digitHeight, sunk } = g;
      const present = art.presents[index];
      const x = g.boxes[index];
      const small = hole * 1.42;

      if (state.halo > 0) {
        scene.globalAlpha = state.halo;
        scene.drawImage(art.glow, x - w * 1.25, g.base - h * 0.62 - w * 1.25, w * 2.5, w * 2.5);
      }
      scene.globalAlpha = alpha * lerp(1, 0.45, unit(state.hop / (w * 0.12)));
      scene.drawImage(art.ground, x - w * 0.72, g.base - w * 0.12, w * 1.44, w * 0.24);
      scene.globalAlpha = alpha;

      scene.save();
      scene.translate(x + state.shift, g.base - state.hop);
      scene.rotate(state.tilt);
      scene.scale(1 + state.squash * 0.6, 1 - state.squash);
      scene.translate(-w / 2, -h);

      if (state.lid > 0) {
        scene.fillStyle = ink(lerp(0.3, 0.72, state.glow), 0.12, 68);
        scene.beginPath();
        scene.moveTo(0, 1);
        scene.lineTo(w * 0.045, -g.lidDepth);
        scene.lineTo(w * 0.955, -g.lidDepth);
        scene.lineTo(w, 1);
        scene.fill();
      }
      put(art.dark, 0, 0);
      if (state.glow > 0) {
        scene.globalAlpha = alpha * state.glow;
        put(art.bright, 0, 0);
        scene.globalAlpha = alpha * state.glow * 0.8;
        put(art.beam, w / 2 - art.beam.width / 2, -art.beam.height + h * 0.03);
        scene.globalAlpha = alpha;
      }
      if (state.crack > 0) {
        scene.globalAlpha = alpha * unit(state.crack * 1.6) * 0.85;
        scene.drawImage(art.glow, -w * 0.15, -w * 0.3, w * 1.3, w * 0.55);
        scene.globalAlpha = alpha;
      }

      if (state.roll) {
        scene.save();
        scene.beginPath();
        scene.rect(0, 0, w, h);
        scene.clip();
        const { figure, next, blend, speed } = state.roll;
        // Bright figures rushing past would flicker, so they gain their full light as they slow down.
        scene.globalAlpha = alpha * lerp(1, 0.74, unit((speed - 3) / 9));
        putDigit(figure, w / 2, h / 2 - blend * small * FIGURE_STEP, small);
        putDigit(next, w / 2, h / 2 + (1 - blend) * small * FIGURE_STEP, small);
        if (blend < 0.5) putDigit((figure + 9) % 10, w / 2, h / 2 - (1 + blend) * small * FIGURE_STEP, small);
        scene.restore();
      } else if (state.digit !== null) {
        const size = lerp(small, digitHeight, Math.min(1, state.rise));
        const centre = lerp(h / 2, sunk - digitHeight / 2, state.rise);
        scene.save();
        if (centre + size / 2 < h * 0.09) {
          // The foot of a digit that has left the box would stay visible in the window.
          scene.beginPath();
          scene.rect(-w, -g.height, w * 3, g.height + h * 0.03);
          scene.clip();
        }
        putDigit(state.digit, w / 2, centre, size);
        scene.restore();
      }

      put(present.front, 0, 0);
      if (state.ribbon < 1) {
        // The ribbon slides off from the top, as the bow lets go of it.
        const gone = easeInOut(state.ribbon);
        const { canvas } = present.ribbon;
        const cut = Math.floor(canvas.height * gone);
        if (cut < canvas.height) {
          scene.drawImage(canvas, 0, cut, canvas.width, canvas.height - cut, 0, h * gone, w, h * (1 - gone));
        }
      }
      if (state.cover > 0.01) {
        scene.save();
        scene.translate(w / 2, h / 2);
        scene.rotate((1 - state.cover) * 2.4);
        scene.scale(state.cover, state.cover);
        put(present.cover, -hole, -hole);
        scene.restore();
      }
      put(art.rim, w / 2 - art.rim.width / 2, h / 2 - art.rim.height / 2);
      if (state.lid < 1) drawLid(present, state, index, alpha);
      if (state.ribbon > 0 && state.ribbon < 1) drawLooseBow(present, state.ribbon, alpha);
      scene.restore();
      scene.globalAlpha = 1;
    }

    function drawBow(present, spread, fall, turn) {
      const { boxWidth: w } = g;
      for (const side of [-1, 1]) {
        scene.save();
        scene.translate(side * spread, fall);
        scene.scale(side, 1);
        scene.rotate(turn);
        put(present.bow, -w * 0.06, -w * 0.36);
        scene.restore();
      }
    }

    function drawLid(present, state, index, alpha) {
      const { boxWidth: w, lidHeight, lidDepth, digitHeight } = g;
      const { lid } = state;
      const side = index % 2 ? 1 : -1;
      const away = easeOut(lid);
      scene.save();
      scene.globalAlpha = alpha * (1 - between(0.55, 1, lid));
      scene.translate(w / 2 + side * w * 0.55 * lid * away, lidHeight * 0.12 - digitHeight * 1.15 * away - state.crack * lidHeight * 0.5);
      scene.rotate(side * (lid * 1.15 + state.crack * 0.05));
      put(present.lid, -w * 0.65, -lidHeight - lidDepth);
      if (state.ribbon === 0) {
        scene.translate(0, -lidHeight - lidDepth * 0.6);
        drawBow(present, 0, 0, 0);
        put(present.knot, -w * 0.1, -w * 0.1);
      }
      scene.restore();
    }

    function drawLooseBow(present, amount, alpha) {
      const { boxWidth: w, lidHeight } = g;
      scene.save();
      scene.globalAlpha = alpha * (1 - between(0.6, 1, amount));
      scene.translate(w / 2, -lidHeight);
      drawBow(present, w * 0.42 * easeOut(amount), w * (1.1 * amount * amount - 0.28 * amount), 1.5 * amount);
      scene.restore();
    }

    /** Most of the paper flies behind the digits, so the number stays readable. */
    function drawBits({ index, age, isLast }, isFront) {
      const count = isLast ? 64 : 16;
      const life = isLast ? 2.1 : 0.95;
      if (age <= 0 || age >= life) return;
      const random = createRandom(77 + index * 13);
      const reach = isLast ? 1.9 : 0.95;
      const { digitHeight: unitSize, base, boxHeight } = g;
      for (let i = 0; i < count; i += 1) {
        const angle = -Math.PI / 2 + (random() - 0.5) * (isLast ? 2.3 : 1.7);
        const speed = unitSize * reach * (0.8 + random() * 1.5);
        const spin = (random() - 0.5) * 7;
        const size = 0.55 + random() * 0.8;
        const bit = art.bits[Math.floor(random() * art.bits.length)];
        if ((i % 4 === 0) !== isFront) continue;
        const drag = (1 - Math.exp(-2.1 * age)) / 2.1;
        const x = g.boxes[index] + Math.cos(angle) * speed * drag * 1.7;
        const y = base - boxHeight + Math.sin(angle) * speed * drag * 1.5 + unitSize * 0.75 * age * age;
        scene.save();
        scene.globalAlpha = 1 - between(0.62, 1, age / life);
        scene.translate(x, y);
        scene.rotate(spin * age + i);
        scene.scale(size, size * (0.35 + 0.65 * Math.abs(Math.cos(age * 5 + i))));
        put(bit, -bit.width / 2, -bit.height / 2);
        scene.restore();
      }
    }

    function drawPicture({ presents, gold, hush = 0, bursts = [] }) {
      scene.clearRect(0, 0, g.width, g.height);
      bursts.forEach((item) => drawBits(item, false));
      presents.forEach((state, index) => {
        if (state.fade === undefined) drawPresent(index, state);
        else {
          if (state.fade < 1) drawPresent(index, CLOSED);
          if (state.fade > 0) drawPresent(index, state, state.fade);
        }
      });
      bursts.forEach((item) => drawBits(item, true));
      setOpacity('gold', gold);
      setOpacity('hush', hush);
    }

    const restPicture = () => ({
      presents: g.boxes.map((_, i) => (shown ? opened(shown[i]) : CLOSED)),
      gold: shown ? REST_GOLD : 0,
    });

    function openingAt(index) {
      const { roll, breath } = act;
      return index === g.boxes.length - 1 ? roll.restAt(index) + breath : roll.motion.contactAt(index);
    }

    function hopping(state, index, time) {
      const { boxWidth: w } = g;
      const strength = unit((state.speed - 3) / 9) * unit((time - PACK_SECONDS * 0.7) / 0.35);
      const beat = (time * 1.75 + index * 0.37) % 1;
      const air = beat < 0.52 ? Math.sin((beat / 0.52) * Math.PI) : 0;
      const landing = beat >= 0.52 && beat < 0.78 ? Math.sin(((beat - 0.52) / 0.26) * Math.PI) : 0;
      return {
        hop: air * w * 0.11 * strength,
        squash: (landing * 0.055 - air * 0.03) * strength,
        tilt: Math.sin(time * 9.5 + index * 2.1) * 0.026 * strength,
        crack: air * 0.42 * strength,
      };
    }

    function turningState(index, time) {
      const { roll, from } = act;
      const last = g.boxes.length - 1;
      const state = roll.at(index, time);
      const picture = { ...CLOSED, cover: 1 - easeOut(time / 0.35), roll: state, ...hopping(state, index, time) };
      if (from && time < PACK_SECONDS) {
        const back = easeInOut(time / PACK_SECONDS);
        return {
          ...opened(from[index]), rise: 1 - back, lid: 1 - back, ribbon: back > 0.85 ? 1 - (back - 0.85) / 0.15 : 1, glow: 1 - back,
        };
      }
      if (index === last && time > roll.restAt(last - 1)) {
        // Light leaks out once per figure, which has to stay under three times a second.
        const alone = unit((time - roll.restAt(last - 1)) / 0.3) * (1 - unit((state.speed - 1.6) / 1.4));
        const push = Math.sin(state.blend * Math.PI) ** 2;
        const isStill = time >= roll.motion.contactAt(last);
        picture.halo = alone * (0.34 + 0.3 * (isStill ? 1 : push));
        picture.crack = Math.max(picture.crack, isStill ? 0 : push * alone);
        picture.tilt += isStill ? 0 : Math.sin(state.blend * TAU) * 0.028 * alone;
        picture.shift = isStill ? 0 : Math.sin(time * 38) * g.boxWidth * 0.008 * alone * push;
      }
      return picture;
    }

    function openingState(index, age, span) {
      const u = age / span;
      const digit = act.digits[index];
      if (u >= 1) return opened(digit);
      return {
        ...CLOSED,
        cover: 0,
        ribbon: unit(u / 0.42),
        lid: unit((u - 0.16) / 0.62),
        crack: u < 0.16 ? Math.sin((u / 0.16) * Math.PI) * 0.3 : 0,
        rise: springOut((u - 0.2) / 0.8),
        glow: easeOut((u - 0.14) / 0.3),
        halo: index === act.last ? 0.64 * (1 - unit(u / 0.5)) : 0,
        squash: Math.sin(unit(u / 0.3) * Math.PI) * 0.07,
        digit,
      };
    }

    function actPicture(time) {
      const { roll, isCalm } = act;
      const last = g.boxes.length - 1;
      const bursts = [];
      let open = 0;
      const presents = g.boxes.map((_, index) => {
        const age = act.digits ? time - openingAt(index) : -1;
        const span = index === last ? act.finale - act.breath : Math.min(OPEN_SECONDS, act.finale * 0.95);
        if (isCalm) {
          const fade = act.digits ? easeOut((time - roll.motion.contactAt(index)) / CALM_FADE_SECONDS) : 0;
          open += fade / g.boxes.length;
          return fade > 0 ? { ...opened(act.digits[index]), fade } : CLOSED;
        }
        if (age < 0) return turningState(index, time);
        open += (index === last ? 0.55 : 0.45 / Math.max(1, last)) * easeOut(age / (span * 0.6));
        bursts.push({ index, age: age - span * 0.2, isLast: index === last });
        return openingState(index, age, span);
      });
      let hush = 0;
      if (act.digits && !isCalm) {
        const quietFrom = roll.restAt(last - 1);
        hush = between(quietFrom, quietFrom + 0.6, time) * (1 - between(0, 0.3, time - openingAt(last)));
      }
      const leftover = act.from ? REST_GOLD * (1 - unit(time / PACK_SECONDS)) : 0;
      return { presents, gold: Math.max(leftover, open * REST_GOLD), hush: hush * 0.92, bursts };
    }

    function paintLayer(name, scale, paint) {
      const canvas = canvases[name];
      canvas.width = Math.round(g.width * scale);
      canvas.height = Math.round(g.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      if (paint) paint(ctx);
    }

    return {
      settleSeconds(stopMode, spinSeconds, digitCount) {
        const seconds = reelMotion.settleSeconds(stopMode, spinSeconds, digitCount) + FINALE_SECONDS;
        return Math.min(seconds, stopMode === 'manual' ? 6 : spinSeconds - 0.7);
      },
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        const { width, height } = stage.getBoundingClientRect();
        const paints = createPaints(tokens);
        const scale = Math.min(pixelRatio, 2);
        stage.style.setProperty('--gifts-wax', paints.wax);
        g = planStage({
          width, height, buttonBox: boxWithin(button), titleBottom: boxWithin(title).bottom, digitCount, figures: measureDigits(fontFamily),
        });
        art = createArt(g, paints, scale);
        paintLayer('room', scale, (ctx) => paintRoom(ctx, g, paints));
        paintLayer('around', scale, (ctx) => paintSmallPresents(ctx, g, paints));
        // Pure light has no edges, half the resolution is enough for it.
        paintLayer('gold', 0.5, (ctx) => paintGold(ctx, g, paints));
        paintLayer('hush', 0.5, (ctx) => paintHush(ctx, g));
        paintLayer('scene', scale);
        burst = null;
      },
      rest(digits) {
        act = null;
        burst = null;
        shown = digits ? [...digits] : null;
        drawPicture(restPicture());
      },
      begin({ isCalm }) {
        const from = shown;
        shown = null;
        burst = null;
        const last = g.boxes.length - 1;
        act = {
          isCalm,
          from: isCalm ? null : from,
          digits: null,
          finale: FINALE_SECONDS,
          breath: 0,
          isLastTold: false,
          // The last present is told when it opens, a breath after its figure came to rest.
          roll: digitRoll.createRoll({
            fromDigits: from || g.boxes.map((_, i) => (i * 3 + 1) % 10),
            emit: {
              pulse: isCalm ? () => {} : emit.pulse,
              reveal: (index, isLast) => { if (!isLast) emit.reveal(index, isLast); },
            },
          }),
          last,
        };
      },
      settle(digits, settleAt, seconds) {
        act.digits = [...digits];
        act.finale = Math.min(FINALE_SECONDS, seconds * 0.36);
        act.breath = act.finale * 0.26;
        act.endsAt = settleAt + seconds;
        act.roll.settle(act.digits, settleAt, seconds - act.finale);
      },
      frame(time) {
        if (!act) return;
        act.roll.step(time);
        if (act.digits && !act.isLastTold && time >= openingAt(act.last)) {
          act.isLastTold = true;
          emit.reveal(act.last, true);
        }
        drawPicture(actPicture(time));
        if (act.digits && time >= act.endsAt) {
          shown = act.digits;
          burst = act.isCalm ? null : { index: act.last, age: time - openingAt(act.last) - (act.finale - act.breath) * 0.2, isLast: true };
          act = null;
        }
      },
      win(amount) {
        if (!g || act || !shown) return;
        const picture = restPicture();
        picture.gold = lerp(REST_GOLD, 1, amount);
        if (burst) picture.bursts = [{ ...burst, age: burst.age + amount * (2.1 - burst.age) }];
        if (amount >= 1) burst = null;
        drawPicture(picture);
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { width, height, rowWidth, buttonBox, base, boxHeight, digitHeight, boxes } = g;
        const bottom = buttonBox.top - 0.015 * height;
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (boxes.length * 0.62));
        const top = Math.max(0.02 * height, Math.min(base - boxHeight - digitHeight - 0.045 * height, bottom - content));
        const boxWidth = Math.min(width, rowWidth);
        return {
          left: origin.left + (width - boxWidth) / 2,
          top: origin.top + top,
          width: boxWidth,
          height: bottom - top,
          rise: Math.min(boxWidth, height) * 0.08,
        };
      },
      cues: createCues(blocks),
      dispose() {
        act = null;
        layer.replaceChildren();
        stage.style.removeProperty('--gifts-wax');
      },
    };
  }

  /* Picker */

  function drawThumbnail(context, width, height, tokens) {
    const paints = createPaints(tokens);
    const horizon = height * 0.62;
    context.save();
    context.fillStyle = paints.wall(1);
    context.fillRect(0, 0, width, horizon);
    context.fillStyle = paints.wood(0.95);
    context.fillRect(0, horizon, width, height - horizon);
    context.fillStyle = paints.wood(0.5);
    for (let i = -6; i <= 6; i += 1) {
      context.beginPath();
      context.moveTo(width / 2 + i * width * 0.075, horizon);
      context.lineTo(width / 2 + i * width * 0.12, height);
      context.lineTo(width / 2 + i * width * 0.12 + 1.5, height);
      context.fill();
    }
    context.drawImage(softGlow(paints.gold, 0.9), width * 0.18, -height * 0.25, width * 0.64, height * 1.3);
    const base = height * 0.9;
    const w = width * 0.25;
    paintSmallPresent(context, width * 0.2, base, w, w * 0.9, paints.wraps[0], paints);
    paintSmallPresent(context, width * 0.8, base, w, w * 0.9, paints.wraps[2], paints);
    context.fillStyle = paints.gold(0.9);
    context.beginPath();
    context.ellipse(width / 2, base - w * 0.8, w * 0.5, w * 0.06, 0, 0, TAU);
    context.fill();
    context.font = `900 ${height * 0.52}px Georgia, serif`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    context.lineWidth = height * 0.03;
    context.strokeStyle = ink(0.2, 0.055, 42);
    context.strokeText('7', width / 2, base - w * 0.78);
    context.fillStyle = paints.pale();
    context.fillText('7', width / 2, base - w * 0.78);
    paintPaper(context, width / 2 - w / 2, base - w * 0.8, w, w * 0.8, paints.wraps[1], w * 0.3);
    context.save();
    context.translate(width / 2 - w / 2, base - w * 0.8);
    paintBodyRibbon(context, w, w * 0.8, paints.wraps[1].ribbon);
    context.restore();
    context.restore();
  }

  designs.register({ id: 'gifts', create: createGiftShow, drawThumbnail, usesReels: false, soundLevel: 0.85 });
})();
