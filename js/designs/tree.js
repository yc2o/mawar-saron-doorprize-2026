globalThis.Doorprize = globalThis.Doorprize || {};

// "Tree": a close-up dense Christmas fir with layered needle boughs, straw stars,
// warm garland lamps, a golden topper star, and large glass baubles turning on their
// threads so figures pass across each globe.
(function () {
  const { designs, paintKit, digitRoll, reelMotion } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, between, createRandom, createCanvas, toOklch, ink, paintGlow, softGlow, measureDigits, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const CALM_FADE_SECONDS = 0.55;
  const CLIMB_SECONDS = 0.95;
  // Angular spacing around the glass equator keeps neighboring digits past the limb when resting at 0.
  const GLOBE_STEP_RAD = 1.54;
  const GLOBE_EDGE_RAD = 1.38;
  const SWING_DAMP = 6.8;
  const SWING_FREQ = 11.2;

  // Hue guard keeps accents in festive pine, crimson, navy, teal, or warm gold, never violet.
  function safeAccentHue(hue, fallback) {
    if (hue > 276 && hue < 336) return fallback;
    return hue;
  }

  /** Derives all stage, foliage, glass, straw, and brass tones from the active palette. */
  function createPaints(tokens) {
    const ground = toOklch(tokens['--ground']);
    const primary = toOklch(tokens['--primary']);
    const secondary = toOklch(tokens['--secondary']);
    const tertiary = toOklch(tokens['--tertiary']);
    const isLight = toOklch(tokens['--on-ground']).l < 0.5;

    const warmCandidates = [tertiary, primary, secondary]
      .sort((a, b) => (a.c < 0.04) - (b.c < 0.04) || Math.abs(((a.h - 82 + 540) % 360) - 180) - Math.abs(((b.h - 82 + 540) % 360) - 180));
    const goldHue = warmCandidates[0].c < 0.04 ? 82 : clamp(warmCandidates[0].h > 220 ? 78 : warmCandidates[0].h, 72, 92);

    const greenSource = [secondary, primary, ground].find((col) => col.h >= 120 && col.h <= 195 && col.c > 0.03);
    const pineHue = greenSource ? clamp(lerp(152, greenSource.h, 0.42), 140, 168) : 152;

    const redSource = [primary, secondary, tertiary].find((col) => (col.h <= 38 || col.h >= 345) && col.c > 0.06);
    const baubleHue = redSource
      ? (redSource.h >= 345 ? redSource.h : clamp(redSource.h, 14, 32))
      : safeAccentHue(primary.h, 22);
    const smallAccentHue = safeAccentHue(secondary.h, 155);

    const bgHue = safeAccentHue(ground.h, 36);
    const bgChroma = Math.min(0.06, ground.c * 0.95);

    return {
      isLight,
      goldHue,
      pineHue,
      baubleHue,
      bg: isLight
        ? [ink(Math.max(0.84, ground.l * 0.97), Math.min(0.045, ground.c), bgHue), ink(Math.max(0.75, ground.l * 0.87), Math.min(0.055, ground.c * 1.1), bgHue)]
        : [ink(clamp(ground.l * 0.95, 0.13, 0.24), bgChroma, bgHue), ink(clamp(ground.l * 0.62, 0.08, 0.16), bgChroma * 0.9, bgHue)],
      titleShadow: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(0, 0, 0, 0.65)',
      trunk: [ink(0.19, 0.04, 48), ink(0.28, 0.055, 52), ink(0.13, 0.03, 44)],
      pine: isLight
        ? {
          deep: ink(0.165, 0.048, pineHue + 6),
          shadow: ink(0.235, 0.064, pineHue + 3),
          mid: ink(0.32, 0.080, pineHue),
          tip: ink(0.42, 0.090, pineHue - 5),
          frost: ink(0.55, 0.062, pineHue - 8),
        }
        : {
          deep: ink(0.115, 0.036, pineHue + 6),
          shadow: ink(0.18, 0.056, pineHue + 3),
          mid: ink(0.265, 0.075, pineHue),
          tip: ink(0.365, 0.086, pineHue - 5),
          frost: ink(0.47, 0.070, pineHue - 9),
        },
      litPine: {
        mid: ink(0.40, 0.088, lerp(pineHue, goldHue, 0.36)),
        tip: ink(0.58, 0.115, lerp(pineHue, goldHue, 0.60)),
        glowTip: ink(0.78, 0.125, goldHue + 4),
      },
      cord: ink(0.14, 0.025, pineHue),
      bead: [ink(0.84, 0.125, goldHue), ink(0.58, 0.095, goldHue - 8)],
      straw: [ink(0.86, 0.11, 86), ink(0.73, 0.10, 78), ink(0.54, 0.08, 70)],
      strawTie: ink(0.45, 0.16, 24),
      gold: (alpha = 1) => ink(0.86, 0.145, goldHue, alpha),
      pale: (alpha = 1) => ink(0.975, 0.042, goldHue + 5, alpha),
      amber: (alpha = 1) => ink(0.72, 0.152, goldHue - 10, alpha),
      warmHalo: (alpha = 1) => ink(0.84, 0.145, goldHue - 3, alpha),
      brass: {
        shine: ink(0.92, 0.11, goldHue + 3),
        mid: ink(0.79, 0.132, goldHue - 2),
        edge: ink(0.49, 0.095, goldHue - 10),
        rim: ink(0.87, 0.12, goldHue),
        onBrass: ink(0.15, 0.04, goldHue - 18),
        woodMid: ink(0.30, 0.055, 48),
        woodDeep: ink(0.20, 0.042, 42),
        woodRim: ink(0.54, 0.082, 56),
        onWood: ink(0.93, 0.052, goldHue + 4),
      },
      // Hero glass baubles stay deep and rich so ivory-gold figures maintain >10:1 contrast on every palette.
      heroGlass: {
        core: ink(0.25, 0.115, baubleHue),
        mid: ink(0.17, 0.086, baubleHue),
        rim: ink(0.098, 0.048, baubleHue),
        bounce: (alpha = 1) => ink(0.55, 0.145, lerp(baubleHue, goldHue, 0.58), alpha),
        digit: ink(0.975, 0.036, goldHue + 6),
        digitShadow: ink(0.07, 0.03, baubleHue, 0.78),
        digitLit: ink(0.994, 0.022, goldHue + 8),
        filigree: ink(0.85, 0.115, goldHue, 0.44),
      },
      decoColors: [
        [ink(0.58, 0.17, 22), ink(0.35, 0.125, 20), ink(0.19, 0.07, 18)],
        [ink(0.80, 0.14, goldHue), ink(0.58, 0.115, goldHue - 6), ink(0.35, 0.08, goldHue - 10)],
        [ink(0.54, 0.115, smallAccentHue), ink(0.34, 0.088, smallAccentHue), ink(0.19, 0.055, smallAccentHue)],
        [ink(0.70, 0.145, 48), ink(0.46, 0.11, 42), ink(0.25, 0.07, 36)],
      ],
    };
  }

  function paintGrain(isLight) {
    const canvas = createCanvas(160, 160);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(160, 160);
    const random = createRandom(19);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(random() < 0.5 ? 0 : 255, i, i + 3);
      image.data[i + 3] = random() * (isLight ? 7 : 8);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /* Botanical pine sprig stamps: prerendered once per layout for dense layered needles */

  function createPineSprig(tones, seed, isLitVariant) {
    const w = 168;
    const h = 104;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    const rand = createRandom(seed);
    const cy = h * 0.52;

    ctx.strokeStyle = isLitVariant ? tones.mid : tones.deep;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, cy + 2);
    ctx.quadraticCurveTo(w * 0.48, cy - 5, w - 14, cy + 1);
    ctx.stroke();

    const passes = isLitVariant
      ? [[tones.mid, 30, 3.2, 0.86], [tones.tip, 40, 2.4, 0.96], [tones.glowTip, 26, 1.75, 0.88]]
      : [[tones.deep, 38, 3.8, 1], [tones.shadow, 42, 3.0, 1], [tones.mid, 44, 2.4, 1], [tones.tip, 32, 1.8, 0.96], [tones.frost, 12, 1.35, 0.58]];

    for (const [colour, count, width, alpha] of passes) {
      ctx.strokeStyle = colour;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        const along = 0.04 + (i / count) * 0.88 + (rand() - 0.5) * 0.04;
        const bx = 8 + along * (w - 24);
        const by = cy + Math.sin(along * Math.PI) * -4 + (rand() - 0.5) * 6;
        const side = i % 2 === 0 ? -1 : 1;
        const spread = (0.36 + (1 - along * 0.46) * 0.58 + (rand() - 0.5) * 0.28) * side;
        const len = (19 + rand() * 23) * (1 - along * 0.30);
        const ex = bx + Math.cos(spread) * len;
        const ey = by + Math.sin(spread) * len;
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo((bx + ex) * 0.5 + 2, (by + ey) * 0.5 + side * 2.2, ex, ey);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return canvas;
  }

  /* Traditional Nordic straw star sprite */

  function createStrawStar(paints, seed) {
    const size = 96;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const c = size / 2;
    const rand = createRandom(seed);
    ctx.translate(c, c);

    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * TAU;
      const reach = i % 2 === 0 ? c * 0.88 : c * 0.64;
      const halfW = i % 2 === 0 ? c * 0.145 : c * 0.115;
      ctx.save();
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-halfW, -reach * 0.36);
      ctx.lineTo(0, -reach);
      ctx.closePath();
      ctx.fillStyle = paints.straw[0];
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(halfW, -reach * 0.36);
      ctx.lineTo(0, -reach);
      ctx.closePath();
      ctx.fillStyle = paints.straw[1];
      ctx.fill();

      ctx.strokeStyle = paints.straw[2];
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -reach * 0.1);
      ctx.lineTo(0, -reach * 0.94);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = paints.strawTie;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.16, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = paints.straw[0];
    ctx.beginPath();
    ctx.arc(0, 0, c * 0.08 + rand() * 0.01, 0, TAU);
    ctx.fill();
    return canvas;
  }

  function paintSmallBauble(ctx, x, y, r, palette, paints) {
    const [bright, mid, deep] = palette;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.arc(x + r * 0.12, y + r * 0.18, r * 1.06, 0, TAU);
    ctx.fill();

    ctx.fillStyle = paints.brass.mid;
    ctx.fillRect(x - r * 0.25, y - r * 1.24, r * 0.5, r * 0.32);
    ctx.strokeStyle = paints.brass.shine;
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.arc(x, y - r * 1.32, r * 0.15, 0, TAU);
    ctx.stroke();

    const grad = ctx.createRadialGradient(x - r * 0.34, y - r * 0.34, r * 0.08, x, y, r);
    grad.addColorStop(0, bright);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(1, deep);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.94, 0, TAU);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = r * 0.18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, -Math.PI * 0.84, -Math.PI * 0.56);
    ctx.stroke();
    ctx.restore();
  }

  /* Topper star sprites: resting sculpted brass star + opened golden sunburst */

  function traceTopperStar(ctx, outerR, innerR, points) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const angle = (i / (points * 2)) * TAU - TAU / 4;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function createTopperStar(paints, isOpen) {
    const size = 360;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const c = size / 2;
    ctx.translate(c, c);

    const outer = isOpen ? c * 0.90 : c * 0.66;
    const secondary = isOpen ? c * 0.60 : c * 0.39;
    const waist = isOpen ? c * 0.22 : c * 0.16;

    // Coiled brass spring mount seating the topper on the fir apex.
    ctx.strokeStyle = isOpen ? paints.gold(0.9) : paints.brass.mid;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, waist * 0.9);
    ctx.lineTo(0, outer * 0.88);
    ctx.stroke();

    if (isOpen) {
      ctx.save();
      ctx.rotate(TAU / 16);
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * TAU;
        ctx.save();
        ctx.rotate(angle);
        const grad = ctx.createLinearGradient(0, 0, 0, -outer * 0.98);
        grad.addColorStop(0, paints.pale(0.96));
        grad.addColorStop(0.52, paints.gold(0.86));
        grad.addColorStop(1, paints.amber(0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-c * 0.085, -outer * 0.35);
        ctx.lineTo(0, -outer * 0.98);
        ctx.lineTo(c * 0.085, -outer * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * TAU - TAU / 4;
      const tipR = i % 2 === 0 ? outer : secondary;
      const leftA = angle - TAU / 16;
      const rightA = angle + TAU / 16;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(leftA) * waist, Math.sin(leftA) * waist);
      ctx.lineTo(Math.cos(angle) * tipR, Math.sin(angle) * tipR);
      ctx.closePath();
      ctx.fillStyle = isOpen ? paints.pale(1) : paints.brass.shine;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(rightA) * waist, Math.sin(rightA) * waist);
      ctx.lineTo(Math.cos(angle) * tipR, Math.sin(angle) * tipR);
      ctx.closePath();
      ctx.fillStyle = isOpen ? paints.gold(1) : paints.brass.edge;
      ctx.fill();
    }

    const core = ctx.createRadialGradient(-c * 0.04, -c * 0.04, 0, 0, 0, waist * 1.15);
    core.addColorStop(0, isOpen ? paints.pale(1) : paints.brass.shine);
    core.addColorStop(0.6, paints.gold(1));
    core.addColorStop(1, paints.brass.edge);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, waist * 0.92, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = isOpen ? paints.pale(0.92) : paints.brass.edge;
    ctx.lineWidth = 2.4;
    traceTopperStar(ctx, outer, waist, 4);
    ctx.stroke();

    return canvas;
  }

  /* Hero glass bauble sprites: back glass body, front specular/cap overlay, and pre-rendered digits */

  function createBaubleBack(radius, paints) {
    // Generous padding ensures the offset drop shadow reaches alpha 0 well inside the canvas with no clipped edge.
    const pad = Math.ceil(radius * 0.44);
    const size = Math.ceil((radius + pad) * 2);
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const c = size / 2;

    // Grounded drop shadow onto the fir needles behind the glass sphere.
    const shadow = ctx.createRadialGradient(c + radius * 0.06, c + radius * 0.12, radius * 0.62, c + radius * 0.06, c + radius * 0.12, radius * 1.24);
    shadow.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    shadow.addColorStop(0.68, 'rgba(0, 0, 0, 0.24)');
    shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, size, size);

    const body = ctx.createRadialGradient(c - radius * 0.28, c - radius * 0.30, radius * 0.05, c, c, radius);
    body.addColorStop(0, paints.heroGlass.core);
    body.addColorStop(0.56, paints.heroGlass.mid);
    body.addColorStop(0.91, paints.heroGlass.rim);
    body.addColorStop(1, 'rgba(4, 4, 7, 0.96)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, radius * 0.985, 0, TAU);
    ctx.clip();

    // Warm bounce light reflected from tree lamps below into the lower glass curve.
    const under = ctx.createRadialGradient(c, c + radius * 0.80, radius * 0.05, c, c + radius * 0.80, radius * 0.86);
    under.addColorStop(0, paints.heroGlass.bounce(0.36));
    under.addColorStop(0.58, paints.heroGlass.bounce(0.12));
    under.addColorStop(1, paints.heroGlass.bounce(0));
    ctx.fillStyle = under;
    ctx.fillRect(c - radius, c - radius, radius * 2, radius * 2);

    // Delicate gold-leaf polar bands framing the equator where figures turn.
    ctx.strokeStyle = paints.heroGlass.filigree;
    ctx.lineWidth = Math.max(1.2, radius * 0.012);
    for (const yOff of [-0.75, 0.75]) {
      const py = c + radius * yOff;
      const halfChord = Math.sqrt(Math.max(0, 1 - yOff * yOff)) * radius;
      ctx.beginPath();
      ctx.moveTo(c - halfChord, py);
      ctx.quadraticCurveTo(c, py + radius * (yOff < 0 ? 0.075 : -0.075), c + halfChord, py);
      ctx.stroke();
    }
    ctx.restore();

    return { canvas, offset: c };
  }

  function createBaubleFront(radius, paints) {
    const padX = Math.ceil(radius * 0.16);
    const padTop = Math.ceil(radius * 0.44);
    const padBottom = Math.ceil(radius * 0.16);
    const w = Math.ceil((radius + padX) * 2);
    const h = Math.ceil(radius * 2 + padTop + padBottom);
    const cx = w / 2;
    const cy = padTop + radius;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.995, 0, TAU);
    ctx.clip();

    const rim = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius);
    rim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rim.addColorStop(0.76, 'rgba(0, 0, 0, 0.22)');
    rim.addColorStop(0.95, paints.gold(0.26));
    rim.addColorStop(1, paints.pale(0.48));
    ctx.fillStyle = rim;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // Signature curved blown-glass studio highlight on the upper-left shoulder.
    ctx.save();
    ctx.translate(cx - radius * 0.45, cy - radius * 0.47);
    ctx.rotate(-0.68);
    const spec = ctx.createLinearGradient(0, -radius * 0.13, 0, radius * 0.13);
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.44)');
    spec.addColorStop(0.45, 'rgba(255, 252, 240, 0.15)');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = spec;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.32, radius * 0.115, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.54)';
    ctx.beginPath();
    ctx.ellipse(cx - radius * 0.63, cy - radius * 0.24, radius * 0.055, radius * 0.10, -0.35, 0, TAU);
    ctx.fill();

    for (const [rx, ry, sr, a] of [[0.55, 0.50, 0.05, 0.28], [0.69, 0.30, 0.032, 0.22], [0.35, 0.69, 0.038, 0.20]]) {
      ctx.fillStyle = paints.pale(a);
      ctx.beginPath();
      ctx.arc(cx + radius * rx, cy + radius * ry, radius * sr, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = paints.gold(0.42);
    ctx.lineWidth = Math.max(1.2, radius * 0.012);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.stroke();

    // Sculpted brass cap crown & suspension ring at top pole.
    const capW = radius * 0.36;
    const capH = radius * 0.19;
    const capTop = cy - radius - capH * 0.68;
    const capGrad = ctx.createLinearGradient(cx - capW / 2, 0, cx + capW / 2, 0);
    capGrad.addColorStop(0, paints.brass.edge);
    capGrad.addColorStop(0.28, paints.brass.shine);
    capGrad.addColorStop(0.52, paints.brass.mid);
    capGrad.addColorStop(0.78, paints.brass.shine);
    capGrad.addColorStop(1, paints.brass.edge);

    ctx.strokeStyle = paints.brass.shine;
    ctx.lineWidth = Math.max(2, radius * 0.03);
    ctx.beginPath();
    ctx.arc(cx, capTop - radius * 0.085, radius * 0.095, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.roundRect(cx - capW / 2, capTop, capW, capH, radius * 0.04);
    ctx.fill();
    ctx.strokeStyle = paints.brass.edge;
    ctx.lineWidth = Math.max(1, radius * 0.012);
    ctx.stroke();

    ctx.fillStyle = capGrad;
    ctx.beginPath();
    const prongs = 5;
    const baseY = capTop + capH - 1;
    ctx.moveTo(cx - capW * 0.56, baseY);
    for (let i = 0; i < prongs; i += 1) {
      const x0 = lerp(cx - capW * 0.56, cx + capW * 0.56, i / prongs);
      const x1 = lerp(cx - capW * 0.56, cx + capW * 0.56, (i + 1) / prongs);
      const xm = (x0 + x1) * 0.5;
      ctx.quadraticCurveTo(xm, baseY + radius * 0.095, x1, baseY);
    }
    ctx.lineTo(cx + capW * 0.5, baseY - 2);
    ctx.lineTo(cx - capW * 0.5, baseY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    return { canvas, cx, cy, ringTopOffset: radius + capH * 0.68 + radius * 0.18 };
  }

  /** Pre-renders crisp ivory-gold digits and an idle golden ornament star for fast globe projection. */
  function createDigitSprites(radius, figures, paints) {
    // Digit height at 1.38 * radius guarantees >= 300px tall digits for 3 places at 1920x1080.
    const digitHeight = Math.round(radius * 1.38);
    const boxW = Math.ceil(Math.max(digitHeight * figures.aspect * 1.24, radius * 1.32));
    const boxH = Math.ceil(digitHeight * 1.28);
    const digitBase = Math.round((boxH + digitHeight) * 0.5);

    const make = (digit, isLit) => {
      const canvas = createCanvas(boxW, boxH);
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.translate(0, Math.max(2, radius * 0.028));
      drawDigit(ctx, digit, { width: boxW, digitHeight, digitBase, figures }, paints.heroGlass.digitShadow);
      ctx.restore();
      drawDigit(ctx, digit, { width: boxW, digitHeight, digitBase, figures }, isLit ? paints.heroGlass.digitLit : paints.heroGlass.digit);
      return canvas;
    };

    const idleStar = createCanvas(boxW, boxH);
    const sCtx = idleStar.getContext('2d');
    sCtx.translate(boxW / 2, boxH / 2);
    const starR = radius * 0.44;
    // Delicate filigree ring around the idle Bethlehem star.
    sCtx.strokeStyle = paints.gold(0.28);
    sCtx.lineWidth = Math.max(1.2, radius * 0.01);
    sCtx.beginPath();
    sCtx.arc(0, 0, starR * 0.72, 0, TAU);
    sCtx.stroke();
    sCtx.fillStyle = paints.gold(0.88);
    traceTopperStar(sCtx, starR, starR * 0.15, 4);
    sCtx.fill();
    sCtx.rotate(TAU / 8);
    sCtx.fillStyle = paints.pale(0.76);
    traceTopperStar(sCtx, starR * 0.62, starR * 0.13, 4);
    sCtx.fill();
    sCtx.fillStyle = paints.pale(0.95);
    sCtx.beginPath();
    sCtx.arc(0, 0, starR * 0.10, 0, TAU);
    sCtx.fill();

    return {
      normal: Array.from({ length: 10 }, (_, d) => make(d, false)),
      lit: Array.from({ length: 10 }, (_, d) => make(d, true)),
      idleStar,
      digitHeight,
      w: boxW,
      h: boxH,
    };
  }

  /* Stage geometry & close-up fir silhouette */

  function planStage({ width, height, buttonBox, titleBottom, digitCount, figures }) {
    const u = Math.min(width / 1920, height / 1080);
    const centre = width / 2;
    const isWide = width / height > 1.15;

    // Topper sits clearly below the title so neither its upper point nor its rays overlap the heading.
    const topperR = clamp(Math.min(width * 0.040, height * 0.050), 26, 54);
    const topperY = Math.max(titleBottom + topperR * 1.62, height * 0.155);
    const treeTop = topperY + topperR * 0.42;

    // Leave generous space beneath the topper star so the center bauble cap never touches it.
    const rowTopBound = topperY + topperR * 1.80;
    const rowBottomBound = buttonBox.top - Math.max(22, height * 0.028);
    const availableH = Math.max(110, rowBottomBound - rowTopBound);
    const isWideRow = digitCount >= 5;
    const marginX = Math.max(14, width * (isWideRow && isWide ? 0.068 : 0.036));
    const availableW = Math.max(200, width - marginX * 2);

    const gapRatio = digitCount <= 3 ? 0.088 : digitCount === 4 ? 0.07 : 0.052;
    const maxByWidth = availableW / (digitCount + (digitCount - 1) * gapRatio);
    // For 3 digits at 1920x1080: diameter ~454px -> digitHeight ~313px (>= 300px) with room for topper.
    const maxByHeight = availableH * (digitCount <= 3 ? 0.84 : 0.78);
    const diameter = Math.min(maxByWidth, maxByHeight, height * 0.428);
    const radius = diameter * 0.5;
    const gap = diameter * gapRatio;
    const rowWidth = digitCount * diameter + (digitCount - 1) * gap;
    const rowLeft = centre - rowWidth / 2;
    const rowCenterY = rowTopBound + availableH * (isWideRow ? 0.63 : 0.54);

    // Wide close-up fir profile fills the stage behind the baubles on both desktop and mobile.
    // Broaden the upper crown for 5-6 digits so outer hanging threads stay anchored in branches.
    const treeSpanY = height * 1.07 - treeTop;
    const halfWidthAt = (t) => {
      const spread = (isWide ? width * 0.80 : Math.max(width * 0.72, height * 0.58)) * (isWideRow ? 1.24 : 1);
      const curve = isWideRow ? 0.40 : 0.56;
      return (0.06 + Math.pow(unit(t), curve) * 1.04) * spread;
    };

    const baubles = Array.from({ length: digitCount }, (_, i) => {
      const share = digitCount === 1 ? 0 : (i / (digitCount - 1)) * 2 - 1;
      const bx = rowLeft + radius + i * (diameter + gap);
      const drapeY = (share * share - 0.35) * radius * 0.07;
      const by = rowCenterY + drapeY;
      // Keep every hanging thread a natural, uniform ornament length anchored cleanly inside the fir boughs.
      const naturalAnchor = by - radius * 1.46;
      return {
        index: i,
        x: bx,
        y: by,
        anchorY: Math.max(treeTop + 26 * u, naturalAnchor),
        radius,
      };
    });

    const rand = createRandom(20261225);
    const tierCount = 10;
    const lamps = [];
    const garlands = [];
    const strawStars = [];
    const smallBaubles = [];

    const nearButton = (x, y) => {
      const bcx = buttonBox.left + buttonBox.width / 2;
      const bcy = buttonBox.top + buttonBox.height / 2;
      return Math.hypot(x - bcx, y - bcy) < buttonBox.width * 0.74;
    };

    for (let tier = 0; tier < tierCount; tier += 1) {
      const t = (tier + 0.52) / tierCount;
      const yBase = treeTop + t * treeSpanY;
      const hw = halfWidthAt(t);

      if (tier >= 1) {
        const leftX = Math.max(-width * 0.04, centre - hw * 0.88);
        const rightX = Math.min(width * 1.04, centre + hw * 0.88);
        const sag = (22 + tier * 7.5) * Math.max(0.55, u);
        const tilt = (tier % 2 === 0 ? 1 : -1) * 14 * Math.max(0.5, u);
        const y0 = yBase - tilt;
        const y1 = yBase + tilt;
        const ym = yBase + sag;
        garlands.push({ leftX, y0, rightX, y1, cx: centre, cy: ym, hasBeads: tier % 2 === 1 });

        const lampCount = Math.max(5, Math.round((rightX - leftX) / Math.max(72, 118 * Math.max(0.55, u))));
        for (let k = 0; k < lampCount; k += 1) {
          const s = (k + 0.5) / lampCount;
          const inv = 1 - s;
          const lx = inv * inv * leftX + 2 * inv * s * centre + s * s * rightX;
          const ly = inv * inv * y0 + 2 * inv * s * ym + s * s * y1;
          if (lx < -12 || lx > width + 12 || ly > height - 10) continue;

          let nearest = 0;
          let bestDist = Infinity;
          for (let b = 0; b < baubles.length; b += 1) {
            const dist = Math.hypot(lx - baubles[b].x, (ly - baubles[b].y) * 0.75);
            if (dist < bestDist) {
              bestDist = dist;
              nearest = b;
            }
          }
          lamps.push({
            x: lx,
            y: ly,
            normY: unit((ly - treeTop) / Math.max(1, height - treeTop)),
            tier,
            phase: rand() * TAU,
            zone: nearest,
            distToZone: bestDist / Math.max(1, radius),
            size: (0.95 + rand() * 0.35) * Math.max(0.65, u),
          });
        }
      }

      const decoCount = 3 + Math.floor(tier * 0.95);
      for (let d = 0; d < decoCount; d += 1) {
        const sideSpread = ((d + 0.5) / decoCount) * 2 - 1 + (rand() - 0.5) * 0.16;
        const dx = centre + sideSpread * hw * 0.80;
        const dy = yBase + (rand() - 0.5) * (treeSpanY / tierCount) * 0.52;
        if (dx < 16 || dx > width - 16 || dy < treeTop + 26 * u || dy > height - 22) continue;
        if (nearButton(dx, dy)) continue;
        if (rand() < 0.40) {
          strawStars.push({
            x: dx,
            y: dy,
            size: (30 + rand() * 24) * Math.max(0.55, u),
            angle: (rand() - 0.5) * 0.65,
            variant: Math.floor(rand() * 3),
          });
        } else {
          smallBaubles.push({
            x: dx,
            y: dy,
            r: (12 + rand() * 11) * Math.max(0.55, u),
            colorIndex: Math.floor(rand() * 4),
          });
        }
      }
    }

    return {
      width,
      height,
      unit: Math.max(0.45, u),
      centre,
      titleBottom,
      topper: { x: centre, y: topperY, r: topperR },
      treeTop,
      tierCount,
      halfWidthAt,
      baubles,
      rowLeft,
      rowWidth,
      rowTop: rowCenterY - radius,
      rowBottom: rowCenterY + radius,
      radius,
      buttonBox,
      garlands,
      lamps,
      strawStars,
      smallBaubles,
      figures,
    };
  }

  /* Painting the prerendered layers */

  function paintBackdrop(ctx, g, paints) {
    const { width, height, topper, unit: u } = g;
    const bg = ctx.createRadialGradient(topper.x, topper.y * 1.15, 0, topper.x, height * 0.46, Math.hypot(width * 0.68, height * 0.78));
    bg.addColorStop(0, paints.bg[0]);
    bg.addColorStop(1, paints.bg[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Warm sanctuary bokeh in the upper parlor corners adds depth behind the silhouette of the fir.
    const rand = createRandom(773);
    const bokehGlow = softGlow(paints.isLight ? paints.pale : paints.warmHalo, paints.isLight ? 0.34 : 0.16);
    for (let i = 0; i < 18; i += 1) {
      const bx = rand() * width;
      const by = rand() * height * 0.62;
      const size = (44 + rand() * 110) * u;
      ctx.globalAlpha = 0.22 + rand() * 0.36;
      ctx.drawImage(bokehGlow, bx - size / 2, by - size / 2, size, size);
    }
    ctx.globalAlpha = 1;

    const aura = softGlow(paints.isLight ? paints.pale : paints.amber, paints.isLight ? 0.32 : 0.2);
    const auraW = Math.min(width, height) * 0.92;
    ctx.drawImage(aura, topper.x - auraW / 2, topper.y - auraW * 0.42, auraW, auraW * 0.84);

    ctx.fillStyle = ctx.createPattern(paintGrain(paints.isLight), 'repeat');
    ctx.fillRect(0, 0, width, height);
  }

  function paintDenseFir(ctx, g, paints, sprigs, isLitLayer) {
    const { width, height, centre, treeTop, tierCount, halfWidthAt, unit: u } = g;
    const rand = createRandom(88421);
    const spanY = height * 1.08 - treeTop;

    if (!isLitLayer) {
      // Deep spruce interior stays tucked behind the feathered outer sprigs so no polygonal edge peeks out.
      ctx.beginPath();
      ctx.moveTo(centre, treeTop + 16 * u);
      for (let i = 1; i <= 20; i += 1) {
        const t = i / 20;
        const y = treeTop + 16 * u + t * (spanY - 16 * u);
        const hw = halfWidthAt(t) * (0.64 + 0.18 * t);
        const notch = i % 2 === 0 ? 0.92 : 1.01;
        ctx.lineTo(centre + hw * notch, y);
      }
      ctx.lineTo(centre + halfWidthAt(1.06), height + 12);
      ctx.lineTo(centre - halfWidthAt(1.06), height + 12);
      for (let i = 20; i >= 1; i -= 1) {
        const t = i / 20;
        const y = treeTop + 16 * u + t * (spanY - 16 * u);
        const hw = halfWidthAt(t) * (0.64 + 0.18 * t);
        const notch = i % 2 === 0 ? 0.92 : 1.01;
        ctx.lineTo(centre - hw * notch, y);
      }
      ctx.closePath();
      const coreGrad = ctx.createLinearGradient(0, treeTop, 0, height);
      coreGrad.addColorStop(0, paints.pine.shadow);
      coreGrad.addColorStop(0.5, paints.pine.deep);
      coreGrad.addColorStop(1, ink(0.085, 0.03, paints.pineHue));
      ctx.fillStyle = coreGrad;
      ctx.fill();

      const trunkW = 58 * u;
      const trunkGrad = ctx.createLinearGradient(centre - trunkW, 0, centre + trunkW, 0);
      trunkGrad.addColorStop(0, paints.trunk[2]);
      trunkGrad.addColorStop(0.42, paints.trunk[1]);
      trunkGrad.addColorStop(1, paints.trunk[0]);
      ctx.fillStyle = trunkGrad;
      ctx.fillRect(centre - trunkW * 0.5, height * 0.88, trunkW, height * 0.14);
    }

    // Feathered apex tuft frames the topper mount with natural pine needles.
    for (let k = 0; k < 12; k += 1) {
      const frac = (k / 11) * 2 - 1;
      const sprig = sprigs[k % sprigs.length];
      const s = (0.48 + (1 - Math.abs(frac)) * 0.24) * Math.max(0.55, u);
      const ax = centre + frac * 42 * u;
      const ay = treeTop + (8 + Math.abs(frac) * 28) * u;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(frac * 0.72 + (frac >= 0 ? -0.22 : Math.PI + 0.22));
      if (frac < 0) ctx.scale(1, -1);
      if (isLitLayer) ctx.globalAlpha = 0.72;
      ctx.drawImage(sprig, -sprig.width * 0.16 * s, -sprig.height * 0.5 * s, sprig.width * s, sprig.height * s);
      ctx.restore();
    }

    // Blend dense bough clusters behind every bauble anchor so outer hanging threads emerge naturally from the tree.
    for (const b of g.baubles) {
      const s = 0.96 * Math.max(0.55, u);
      const inward = b.x < centre ? 1 : -1;
      for (const [dx, dy, ang, flip] of [
        [0, 6 * u, 0.28, false],
        [0, 6 * u, Math.PI - 0.28, true],
        [inward * 48 * u, 22 * u, inward > 0 ? 0.16 : Math.PI - 0.16, inward < 0],
      ]) {
        const sprig = sprigs[(b.index + (flip ? 1 : 0)) % sprigs.length];
        ctx.save();
        ctx.translate(b.x + dx, b.anchorY + dy);
        ctx.rotate(ang);
        if (flip) ctx.scale(1, -1);
        if (isLitLayer) ctx.globalAlpha = 0.62;
        ctx.drawImage(sprig, -sprig.width * 0.22 * s, -sprig.height * 0.5 * s, sprig.width * s, sprig.height * s);
        ctx.restore();
      }
    }

    // Layered tiers of dense curved boughs with cast under-shadows for true 3D depth.
    for (let tier = 0; tier < tierCount + 2; tier += 1) {
      const t = tier / (tierCount + 1);
      const yBase = treeTop + t * spanY;
      const hw = halfWidthAt(t);
      const boughScale = (0.76 + t * 0.95) * Math.max(0.55, u);

      if (!isLitLayer && tier > 0) {
        const shGrad = ctx.createLinearGradient(0, yBase - 20 * u, 0, yBase + 52 * u);
        shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
        shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.ellipse(centre, yBase + 16 * u, hw * 0.96, 40 * boughScale, 0, 0, TAU);
        ctx.fill();
      }

      const sprigCount = Math.max(9, Math.round(11 + t * 30));
      for (let i = 0; i < sprigCount; i += 1) {
        const frac = sprigCount === 1 ? 0 : (i / (sprigCount - 1)) * 2 - 1;
        const x = centre + frac * hw * (0.95 + (rand() - 0.5) * 0.1);
        const droop = Math.abs(frac) * 30 * boughScale + (rand() - 0.5) * 20 * boughScale;
        const y = yBase + droop;
        if (x < -180 * boughScale || x > width + 180 * boughScale || y > height + 110 * boughScale) continue;

        const sprig = sprigs[Math.floor(rand() * sprigs.length)];
        const angle = frac * 0.48 + (rand() - 0.5) * 0.36 + (frac >= 0 ? 0.14 : Math.PI - 0.14);
        const s = boughScale * (0.84 + rand() * 0.46);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        if (frac < 0) ctx.scale(1, -1);
        if (isLitLayer) {
          ctx.globalAlpha = 0.58 + rand() * 0.40;
        }
        ctx.drawImage(sprig, -sprig.width * 0.18 * s, -sprig.height * 0.5 * s, sprig.width * s, sprig.height * s);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  function paintTreeOrnaments(ctx, g, paints, strawSprites, isLitLayer) {
    // Draped garland wires and alternating golden beaded garlands.
    for (const { leftX, y0, cx, cy, rightX, y1, hasBeads } of g.garlands) {
      if (!isLitLayer) {
        ctx.strokeStyle = paints.cord;
        ctx.lineWidth = Math.max(1.8, 3 * g.unit);
        ctx.beginPath();
        ctx.moveTo(leftX, y0);
        ctx.quadraticCurveTo(cx, cy, rightX, y1);
        ctx.stroke();
      }
      if (hasBeads) {
        const beadSteps = Math.max(16, Math.round((rightX - leftX) / Math.max(14, 22 * g.unit)));
        const br = Math.max(2.1, 3.6 * g.unit);
        for (let k = 0; k <= beadSteps; k += 1) {
          const s = k / beadSteps;
          const inv = 1 - s;
          const bx = inv * inv * leftX + 2 * inv * s * cx + s * s * rightX;
          const by = inv * inv * y0 + 2 * inv * s * cy + s * s * y1 + 8 * g.unit;
          if (bx < -8 || bx > g.width + 8 || by > g.height) continue;
          ctx.fillStyle = isLitLayer ? paints.pale(0.75) : (k % 2 === 0 ? paints.bead[0] : paints.bead[1]);
          ctx.beginPath();
          ctx.arc(bx, by, isLitLayer ? br * 0.65 : br, 0, TAU);
          ctx.fill();
        }
      }
    }

    for (const b of g.smallBaubles) {
      if (!isLitLayer) {
        paintSmallBauble(ctx, b.x, b.y, b.r, paints.decoColors[b.colorIndex], paints);
      } else {
        ctx.fillStyle = paints.gold(0.46);
        ctx.beginPath();
        ctx.arc(b.x, b.y + b.r * 0.28, b.r * 0.72, 0, TAU);
        ctx.fill();
      }
    }

    for (const s of g.strawStars) {
      const sprite = strawSprites[s.variant % strawSprites.length];
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      if (isLitLayer) ctx.globalAlpha = 0.58;
      ctx.drawImage(sprite, -s.size / 2, -s.size / 2, s.size, s.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (!isLitLayer) {
      for (const lamp of g.lamps) {
        const r = 4.0 * lamp.size;
        ctx.fillStyle = paints.brass.edge;
        ctx.fillRect(lamp.x - r * 0.45, lamp.y - r * 1.4, r * 0.9, r * 0.9);
        ctx.fillStyle = paints.amber(0.45);
        ctx.beginPath();
        ctx.ellipse(lamp.x, lamp.y + r * 0.25, r * 0.68, r * 1.08, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  /* Sound: soft glass clinks per turn, a bell per stop, rising run of small bells on the climb */

  const STOP_BELLS = [523.25, 587.33, 659.25, 783.99, 880.0];
  const CLIMB_BELLS = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98, 1760.0];

  function createCues({ tone, thud, ringBell, sweep, now, isAudible }) {
    let clinkIndex = 0;

    return {
      started() {
        const at = now();
        sweep({ from: 850, to: 2500, at, seconds: 0.75, peak: 0.11 });
        [1174.66, 1479.98, 1760.0, 2349.32].forEach((freq, i) => {
          tone({ type: 'sine', from: freq, at: at + i * 0.055, peak: 0.06, attack: 0.004, decay: 0.24 });
        });
      },
      pulse(slowness) {
        if (!isAudible()) return;
        const at = now();
        clinkIndex += 1;
        const jitter = 1 + ((clinkIndex % 5) - 2) * 0.018;
        const baseFreq = lerp(2420, 1520, slowness) * jitter;
        const peak = lerp(0.055, 0.145, slowness);
        const decay = lerp(0.048, 0.14, slowness);
        tone({ type: 'sine', from: baseFreq, at, peak, attack: 0.002, decay });
        tone({ type: 'sine', from: baseFreq * 1.52, at, peak: peak * 0.45, attack: 0.002, decay: decay * 0.65 });
        if (slowness > 0.25) {
          thud({ frequency: 1850, sharpness: 5.5, at, peak: 0.08 * slowness, decay: 0.032 });
        }
      },
      settling(seconds) {
        const at = now();
        sweep({ from: 1900, to: 680, at, seconds: Math.min(0.9, seconds * 0.25), peak: 0.09 });
      },
      revealed(index, isLast) {
        const at = now();
        if (!isLast) {
          const freq = STOP_BELLS[index % STOP_BELLS.length];
          ringBell(freq, at, 0.28, 1.9);
          tone({ type: 'sine', from: freq * 4, at, peak: 0.05, attack: 0.003, decay: 0.25 });
          return;
        }
        ringBell(293.66, at, 0.26, 2.8);
        ringBell(587.33, at, 0.28, 2.5);
        CLIMB_BELLS.forEach((freq, step) => {
          const t = at + 0.10 + step * 0.075;
          const level = 0.09 + (step / CLIMB_BELLS.length) * 0.11;
          ringBell(freq, t, level, 0.85 + step * 0.12);
        });
        const crownAt = at + 0.10 + CLIMB_BELLS.length * 0.075;
        ringBell(1174.66, crownAt, 0.22, 2.6);
        ringBell(1760.0, crownAt + 0.03, 0.16, 2.4);
      },
      finished() {},
      stopped() {},
    };
  }

  /* Show lifecycle */

  function createTreeShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    for (const name of ['backdrop', 'tree-dark', 'tree-lit', 'lights', 'baubles']) {
      canvases[name] = createCanvas(1, 1, `layer tree-${name}`);
      layer.append(canvases[name]);
    }
    const lightsCtx = canvases.lights.getContext('2d');
    const baublesCtx = canvases.baubles.getContext('2d');

    let g = null;
    let paints = null;
    let art = null;
    let scale = 1;
    let act = null;
    let lastShown = null;
    let currentDigits = null;
    let warmUpFrame = 0;
    let needsWarmUp = false;

    function settleSeconds(stopMode, spinSeconds, digitCount) {
      const base = reelMotion.settleSeconds(stopMode, spinSeconds, digitCount);
      if (stopMode === 'manual') return Math.min(6.0, base + 0.72);
      return Math.min(spinSeconds - 0.7, base + CLIMB_SECONDS);
    }

    function paintLayer(name, paint) {
      const canvas = canvases[name];
      canvas.width = Math.round(g.width * scale);
      canvas.height = Math.round(g.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      paint(ctx);
    }

    function setLayerOpacity(name, opacity) {
      const { style } = canvases[name];
      style.visibility = opacity < 0.004 ? 'hidden' : 'visible';
      style.opacity = opacity.toFixed(3);
    }

    function boxWithin(element) {
      const rect = element.getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      return {
        left: rect.left - origin.left,
        right: rect.right - origin.left,
        top: rect.top - origin.top,
        bottom: rect.bottom - origin.top,
        width: rect.width,
        height: rect.height,
      };
    }

    function createArt() {
      const rand = createRandom(417);
      return {
        darkSprigs: [101, 202, 303, 404].map((seed) => createPineSprig(paints.pine, seed, false)),
        litSprigs: [505, 606, 707].map((seed) => createPineSprig(paints.litPine, seed, true)),
        strawSprites: [11, 22, 33].map((seed) => createStrawStar(paints, seed)),
        topperClosed: createTopperStar(paints, false),
        topperOpen: createTopperStar(paints, true),
        lampGlow: softGlow(paints.warmHalo, 0.96),
        paleGlow: softGlow(paints.pale, 0.96),
        goldGlow: softGlow(paints.gold, 0.92),
        uplightGlow: paintGlow(256, [
          [0, paints.gold(0.62)],
          [0.35, paints.amber(0.32)],
          [0.72, paints.amber(0.09)],
          [1, paints.amber(0)],
        ]),
        baubleBack: createBaubleBack(g.radius, paints),
        baubleFront: createBaubleFront(g.radius, paints),
        digits: createDigitSprites(g.radius, g.figures, paints),
        sparkles: Array.from({ length: 52 }, () => ({
          x: (rand() - 0.5) * 1.45,
          phase: rand(),
          size: 4.5 + rand() ** 2 * 11,
          sway: 10 + rand() * 26,
        })),
      };
    }

    function putGlow(ctx, sprite, x, y, w, h, alpha) {
      if (alpha <= 0.004) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
    }

    function drawTopper(ctx, openAmount, winAmount) {
      const { x, y, r } = g.topper;
      // Keep the topper's glow and upward rays strictly beneath the title band.
      const topClearance = Math.max(r * 1.15, y - g.titleBottom - 8);
      const halo = Math.min(topClearance * 2.4, r * lerp(2.2, 5.2, openAmount) * (1 + 0.14 * winAmount));
      putGlow(ctx, art.goldGlow, x, y, halo * 1.15, halo, lerp(0.32, 0.94, openAmount));
      putGlow(ctx, art.paleGlow, x, y, halo * 0.56, halo * 0.52, lerp(0.20, 0.90, openAmount));

      if (openAmount > 0.02) {
        ctx.save();
        ctx.translate(x, y);
        const rayCount = 14;
        const baseReach = r * lerp(1.2, 5.4, openAmount) * (1 + 0.14 * winAmount);
        const rayStrength = paints.isLight ? 0.42 : 0.60;
        for (let i = 0; i < rayCount; i += 1) {
          const angle = (i / rayCount) * TAU + openAmount * 0.14;
          const upComponent = Math.cos(angle);
          const reach = upComponent > 0.12
            ? Math.min(baseReach, (topClearance * 0.96) / upComponent)
            : baseReach;
          const width = (i % 2 === 0 ? 0.08 : 0.044) * Math.min(baseReach, reach * 1.15);
          ctx.save();
          ctx.rotate(angle);
          const grad = ctx.createLinearGradient(0, 0, 0, -reach);
          grad.addColorStop(0, paints.pale(rayStrength * openAmount));
          grad.addColorStop(0.55, paints.gold(0.24 * openAmount));
          grad.addColorStop(1, paints.gold(0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-width, -reach);
          ctx.lineTo(width, -reach);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      const closedSize = r * 2.35 * lerp(1, 1.12, openAmount);
      const openSize = Math.min(topClearance * 2.02, r * 2.55 * lerp(0.74, 1.12 + 0.06 * winAmount, easeOut(openAmount)));
      ctx.globalAlpha = 1 - openAmount * 0.68;
      ctx.drawImage(art.topperClosed, x - closedSize / 2, y - closedSize / 2, closedSize, closedSize);
      if (openAmount > 0.01) {
        ctx.globalAlpha = easeOut(openAmount);
        ctx.drawImage(art.topperOpen, x - openSize / 2, y - openSize / 2, openSize, openSize);
      }
      ctx.globalAlpha = 1;
    }

    function drawBauble(ctx, bauble, state) {
      const { x, y, anchorY, radius } = bauble;
      const { sway, rotPhase, figure, next, blend, speed, lit, isIdleEmblem, calmAlpha, dim } = state;

      const pivotY = anchorY;
      const hangDist = y - pivotY;
      const tipX = x + Math.sin(sway) * hangDist;
      const tipY = pivotY + Math.cos(sway) * hangDist;
      const ringReach = art.baubleFront.ringTopOffset;

      // Gleaming brass thread anchored inside the fir bough above.
      ctx.strokeStyle = paints.brass.shine;
      ctx.lineWidth = Math.max(1.3, radius * 0.016);
      ctx.beginPath();
      ctx.moveTo(x, pivotY);
      ctx.lineTo(tipX - Math.sin(sway) * ringReach, tipY - Math.cos(sway) * ringReach);
      ctx.stroke();

      // Tiny gold ornament hook knot tucked into the pine branch at the anchor point.
      ctx.fillStyle = paints.brass.mid;
      ctx.beginPath();
      ctx.arc(x, pivotY, Math.max(2.2, radius * 0.024), 0, TAU);
      ctx.fill();

      ctx.save();
      ctx.translate(x, pivotY);
      ctx.rotate(-sway);
      ctx.translate(0, hangDist);

      if (lit > 0.02) {
        putGlow(ctx, art.goldGlow, 0, radius * 0.14, radius * 3.15, radius * 3.15, lit * 0.44);
      }

      ctx.globalAlpha = 1;
      ctx.drawImage(art.baubleBack.canvas, -art.baubleBack.offset, -art.baubleBack.offset);

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.96, 0, TAU);
      ctx.clip();

      if (lit > 0.01) {
        putGlow(ctx, art.uplightGlow, 0, radius * 0.72, radius * 2.15, radius * 1.85, lit * 0.68);
      }

      if (isIdleEmblem) {
        const em = art.digits.idleStar;
        ctx.globalAlpha = 0.92;
        ctx.drawImage(em, -em.width / 2, -em.height / 2);
      } else {
        const spriteSet = lit > 0.5 ? art.digits.lit : art.digits.normal;
        const blurWidth = 1 + clamp((speed - 5) / 22, 0, 0.22);
        const candidates = [
          { d: (figure + 9) % 10, theta: (-1 - blend) * GLOBE_STEP_RAD + rotPhase },
          { d: figure, theta: -blend * GLOBE_STEP_RAD + rotPhase },
          { d: next, theta: (1 - blend) * GLOBE_STEP_RAD + rotPhase },
          { d: (next + 1) % 10, theta: (2 - blend) * GLOBE_STEP_RAD + rotPhase },
        ];
        for (const { d, theta } of candidates) {
          const absT = Math.abs(theta);
          if (absT >= GLOBE_EDGE_RAD) continue;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const gx = radius * 0.88 * sinT;
          const sx = Math.max(0.03, cosT * blurWidth);
          const sy = 0.93 + 0.07 * cosT;
          const limbFade = unit(1 - Math.pow(absT / GLOBE_EDGE_RAD, 2.2));
          const alpha = limbFade * calmAlpha * (1 - dim * 0.42);
          if (alpha <= 0.01) continue;
          const sprite = spriteSet[d];
          ctx.save();
          ctx.translate(gx, 0);
          ctx.scale(sx, sy);
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
          ctx.restore();
        }
      }
      ctx.restore();

      ctx.globalAlpha = 1;
      ctx.drawImage(art.baubleFront.canvas, -art.baubleFront.cx, -art.baubleFront.cy);
      ctx.restore();
    }

    function drawFrame(picture) {
      lastShown = picture;
      lightsCtx.setTransform(scale, 0, 0, scale, 0, 0);
      baublesCtx.setTransform(scale, 0, 0, scale, 0, 0);
      lightsCtx.clearRect(0, 0, g.width, g.height);
      baublesCtx.clearRect(0, 0, g.width, g.height);

      setLayerOpacity('tree-lit', picture.treeLitOpacity);

      // Spotlight hush darkens the rest of the fir when only the final bauble is turning.
      const focusLast = picture.lastSpotlight;
      const lastIndex = g.baubles.length - 1;
      if (focusLast > 0.01) {
        const lb = g.baubles[lastIndex];
        const spot = lightsCtx.createRadialGradient(lb.x, lb.y, g.radius * 0.95, lb.x, lb.y, Math.max(g.width, g.height) * 0.72);
        spot.addColorStop(0, 'rgba(0, 0, 0, 0)');
        spot.addColorStop(0.32, `rgba(0, 0, 0, ${(0.36 * focusLast).toFixed(3)})`);
        spot.addColorStop(1, `rgba(0, 0, 0, ${(0.58 * focusLast).toFixed(3)})`);
        lightsCtx.fillStyle = spot;
        lightsCtx.fillRect(0, 0, g.width, g.height);
      }

      // Localized warm uplight blooms beneath each settled bauble column.
      for (let i = 0; i < g.baubles.length; i += 1) {
        const zoneLit = picture.zoneLight[i];
        if (zoneLit <= 0.01) continue;
        const b = g.baubles[i];
        const poolW = g.radius * 4.5;
        const poolH = g.height * 0.84;
        putGlow(lightsCtx, art.uplightGlow, b.x, Math.min(g.height * 0.95, b.y + g.radius * 1.4), poolW, poolH, zoneLit * 0.75);
      }

      // Climbing golden wave rising from the foot of the tree to the topper star.
      if (picture.climb > 0.01) {
        const waveY = lerp(g.height * 1.02, g.topper.y, easeInOut(picture.climb));
        const bandH = g.height * 0.50;
        putGlow(lightsCtx, art.goldGlow, g.centre, waveY, g.width * 1.15, bandH, Math.sin(picture.climb * Math.PI) * 0.62);
      }

      // Individual garland warm lamps.
      for (const lamp of g.lamps) {
        let brightness = picture.baseLamp;

        if (picture.waveTime !== null) {
          const wave = Math.sin(lamp.normY * 6.5 - picture.waveTime * 3.1 + lamp.phase * 0.35);
          brightness = lerp(0.20, 0.98, 0.5 + 0.5 * wave);
        }

        const zLit = picture.zoneLight[lamp.zone];
        if (zLit > 0) brightness = Math.max(brightness, lerp(brightness, 0.98, zLit));

        if (focusLast > 0.01) {
          const isNearLast = lamp.zone === lastIndex && lamp.distToZone < 2.2;
          const target = isNearLast ? lerp(1.0, 0.45, unit((lamp.distToZone - 0.85) / 1.35)) : 0.0;
          brightness = lerp(brightness, target, focusLast);
        }

        if (picture.climb > 0.01) {
          const climbReach = 1 - lamp.normY;
          const reached = unit((picture.climb * 1.25 - climbReach) * 3.6);
          brightness = lerp(brightness, 1.0, reached);
        }

        if (picture.winAmount > 0) {
          brightness = lerp(brightness, 1.0, picture.winAmount * 0.88);
        }

        if (brightness <= 0.015) continue;
        const haloSize = (36 + 42 * brightness) * lamp.size;
        putGlow(lightsCtx, art.lampGlow, lamp.x, lamp.y, haloSize, haloSize, brightness * 0.88);
        const coreR = (2.8 + 2.2 * brightness) * lamp.size;
        lightsCtx.globalAlpha = Math.min(1, brightness);
        lightsCtx.fillStyle = paints.pale(1);
        lightsCtx.beginPath();
        lightsCtx.arc(lamp.x, lamp.y, coreR, 0, TAU);
        lightsCtx.fill();
      }

      // Rising golden sparkles during the light climb and celebration.
      if (picture.climb > 0.04) {
        const sparkAlpha = picture.climb * (1 - picture.climb * 0.2) + picture.winAmount * 0.48;
        for (const sp of art.sparkles) {
          const progress = unit((picture.climb * 1.35 - sp.phase * 0.45));
          if (progress <= 0 || progress >= 1) continue;
          const sy = lerp(g.height * 0.96, g.topper.y, progress);
          const halfW = g.halfWidthAt(1 - progress) * 0.70;
          const sx = g.centre + sp.x * halfW * 0.55 + Math.sin(progress * 7 + sp.phase * TAU) * sp.sway * g.unit;
          const sz = sp.size * g.unit * Math.sin(progress * Math.PI);
          putGlow(lightsCtx, art.paleGlow, sx, sy, sz * 3.6, sz * 3.6, sparkAlpha * Math.sin(progress * Math.PI));
        }
      }

      lightsCtx.globalAlpha = 1;
      drawTopper(lightsCtx, picture.topperOpen, picture.winAmount);

      for (let i = 0; i < g.baubles.length; i += 1) {
        drawBauble(baublesCtx, g.baubles[i], picture.baubles[i]);
      }
    }

    function idlePicture(digits) {
      const hasDigits = Array.isArray(digits) && digits.length === g.baubles.length;
      return {
        treeLitOpacity: hasDigits ? 0.68 : 0.16,
        baseLamp: hasDigits ? 0.88 : 0.66,
        waveTime: null,
        zoneLight: Array(g.baubles.length).fill(hasDigits ? 0.64 : 0),
        lastSpotlight: 0,
        climb: hasDigits ? 1 : 0,
        topperOpen: hasDigits ? 0.85 : 0,
        winAmount: 0,
        baubles: g.baubles.map((_, i) => ({
          sway: 0,
          rotPhase: 0,
          figure: hasDigits ? digits[i] : 0,
          next: hasDigits ? (digits[i] + 1) % 10 : 1,
          blend: 0,
          speed: 0,
          lit: hasDigits ? 0.85 : 0,
          isIdleEmblem: !hasDigits,
          calmAlpha: 1,
          dim: 0,
        })),
      };
    }

    function activePicture(time) {
      const { roll, isCalm, settling } = act;
      const count = g.baubles.length;
      const last = count - 1;
      const motion = roll.motion;

      const lastContact = motion.contactAt(last);
      const prevRest = count > 1 ? motion.restAt(last - 1) : 0;

      let lastSpotlight = 0;
      if (settling && count > 1 && time > prevRest - 0.15) {
        const hushIn = easeInOut((time - (prevRest - 0.15)) / 0.42);
        const hushOut = time > lastContact ? easeOut((time - lastContact) / 0.34) : 0;
        lastSpotlight = hushIn * (1 - hushOut);
      }

      let climb = 0;
      if (settling && time > lastContact) {
        const climbSpan = Math.max(0.45, (settling.at + settling.seconds) - lastContact);
        climb = easeInOut((time - lastContact) / climbSpan);
      }
      const topperOpen = climb > 0.38 ? easeOut((climb - 0.38) / 0.62) : 0;

      const zoneLight = Array(count).fill(0);
      const baubles = g.baubles.map((_, i) => {
        const state = roll.at(i, time);
        const contact = motion.contactAt(i);
        const rest = motion.restAt(i);

        if (isCalm) {
          const revealed = settling && time >= contact;
          const fade = revealed ? easeOut((time - contact) / CALM_FADE_SECONDS) : 0;
          zoneLight[i] = fade * 0.72;
          return {
            sway: 0,
            rotPhase: 0,
            figure: revealed ? settling.digits[i] : 0,
            next: revealed ? (settling.digits[i] + 1) % 10 : 1,
            blend: 0,
            speed: 0,
            lit: fade * 0.85,
            isIdleEmblem: !revealed,
            calmAlpha: revealed ? fade : 1,
            dim: 0,
          };
        }

        let sway = 0;
        let rotPhase = 0;
        if (!settling || time < contact) {
          const spinEffort = unit(state.speed / 15);
          sway = Math.sin(time * 3.1 + i * 1.7) * 0.018 * spinEffort;
          if (i === last && lastSpotlight > 0.2) {
            sway += Math.sin(state.blend * Math.PI) * 0.018 * (1 - spinEffort);
          }
        } else {
          const sinceStop = time - contact;
          const settleWindow = Math.max(0.25, rest - contact);
          const env = Math.exp(-SWING_DAMP * sinceStop) * unit(1 - sinceStop / (settleWindow + 0.55));
          const amp = i === last ? 0.105 : 0.072;
          sway = Math.sin(sinceStop * SWING_FREQ) * amp * env;

          const rawPos = motion.position(i, time);
          const finalPos = motion.position(i, Infinity);
          const overshoot = rawPos - finalPos;
          rotPhase = -overshoot * GLOBE_STEP_RAD * (i === last ? 1.55 : 0.85);
        }

        const lit = settling && time >= contact ? easeOut((time - contact) / 0.45) : 0;
        zoneLight[i] = lit * (1 - lastSpotlight * (i === last ? 0 : 0.76));

        const showFigures = time > 0.04;
        return {
          sway,
          rotPhase,
          figure: state.figure,
          next: state.next,
          blend: time >= contact ? 0 : state.blend,
          speed: state.speed,
          lit: lit * 0.88,
          isIdleEmblem: !showFigures,
          calmAlpha: showFigures ? unit((time - 0.04) / 0.1) : 1,
          dim: i === last ? 0 : lastSpotlight,
        };
      });

      const settledShare = zoneLight.reduce((sum, val) => sum + val, 0) / count;
      const treeLitOpacity = isCalm
        ? lerp(0.16, 0.74, Math.max(settledShare, climb))
        : lerp(0.16 + settledShare * 0.34, 0.82, climb) * (1 - lastSpotlight * 0.65);

      return {
        treeLitOpacity,
        baseLamp: isCalm ? 0.58 : 0.46,
        waveTime: isCalm ? null : time,
        zoneLight,
        lastSpotlight,
        climb,
        topperOpen,
        winAmount: 0,
        baubles,
      };
    }

    function warmUp() {
      lightsCtx.globalAlpha = 0.004;
      for (const item of [art.topperClosed, art.topperOpen, art.lampGlow, art.goldGlow, art.paleGlow]) {
        lightsCtx.drawImage(item, 0, 0, 64, 64);
      }
      setLayerOpacity('tree-lit', 0.005);
      warmUpFrame = requestAnimationFrame(() => drawFrame(lastShown));
    }

    return {
      settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        cancelAnimationFrame(warmUpFrame);
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        stage.style.setProperty('--tree-brass-shine', paints.brass.shine);
        stage.style.setProperty('--tree-brass-mid', paints.brass.mid);
        stage.style.setProperty('--tree-brass-edge', paints.brass.edge);
        stage.style.setProperty('--tree-brass-rim', paints.brass.rim);
        stage.style.setProperty('--tree-on-brass', paints.brass.onBrass);
        stage.style.setProperty('--tree-wood-mid', paints.brass.woodMid);
        stage.style.setProperty('--tree-wood-deep', paints.brass.woodDeep);
        stage.style.setProperty('--tree-wood-rim', paints.brass.woodRim);
        stage.style.setProperty('--tree-on-wood', paints.brass.onWood);
        stage.style.setProperty('--tree-title-shadow', paints.titleShadow);

        scale = Math.min(pixelRatio, 2);
        g = planStage({
          width,
          height,
          buttonBox: boxWithin(button),
          titleBottom: boxWithin(title).bottom,
          digitCount,
          figures: measureDigits(fontFamily),
        });
        art = createArt();

        paintLayer('backdrop', (ctx) => paintBackdrop(ctx, g, paints));
        paintLayer('tree-dark', (ctx) => {
          paintDenseFir(ctx, g, paints, art.darkSprigs, false);
          paintTreeOrnaments(ctx, g, paints, art.strawSprites, false);
        });
        paintLayer('tree-lit', (ctx) => {
          paintDenseFir(ctx, g, paints, art.litSprigs, true);
          paintTreeOrnaments(ctx, g, paints, art.strawSprites, true);
        });
        paintLayer('lights', () => {});
        paintLayer('baubles', () => {});
        needsWarmUp = true;
      },
      rest(digits) {
        act = null;
        currentDigits = digits ? [...digits] : null;
        drawFrame(idlePicture(currentDigits));
        if (needsWarmUp) warmUp();
        needsWarmUp = false;
      },
      begin({ isCalm }) {
        cancelAnimationFrame(warmUpFrame);
        const count = g.baubles.length;
        const fromDigits = currentDigits && currentDigits.length === count
          ? currentDigits
          : Array.from({ length: count }, (_, i) => (i * 3 + 1) % 10);
        const rollEmit = isCalm ? { ...emit, pulse() {} } : emit;
        act = {
          isCalm,
          roll: digitRoll.createRoll({ fromDigits, emit: rollEmit }),
          settling: null,
        };
      },
      settle(digits, settleAt, seconds) {
        currentDigits = [...digits];
        const climbDuration = Math.min(CLIMB_SECONDS, seconds * 0.28);
        const rollSeconds = Math.max(0.9, seconds - climbDuration);
        act.settling = { digits: currentDigits, at: settleAt, seconds };
        act.roll.settle(currentDigits, settleAt, rollSeconds);
      },
      frame(time) {
        if (!act) return;
        act.roll.step(time);
        const { settling } = act;
        if (settling && time >= settling.at + settling.seconds) {
          drawFrame(idlePicture(settling.digits));
          return;
        }
        drawFrame(activePicture(time));
      },
      win(amount) {
        if (!currentDigits || currentDigits.length !== g.baubles.length) return;
        const pic = idlePicture(currentDigits);
        pic.treeLitOpacity = lerp(0.68, 0.96, amount);
        pic.topperOpen = lerp(0.85, 1.0, amount);
        pic.winAmount = amount;
        pic.baubles.forEach((b) => { b.lit = lerp(0.85, 1.0, amount); });
        drawFrame(pic);
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { width, height, centre, rowTop, rowWidth, buttonBox, baubles } = g;
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (baubles.length * 0.62));
        const bottom = buttonBox.top - 0.02 * height;
        const top = Math.max(0.02 * height, Math.min(rowTop - 0.02 * height, bottom - content));
        const boxWidth = Math.min(width, rowWidth + 0.012 * width);
        return {
          left: origin.left + centre - boxWidth / 2,
          top: origin.top + top,
          width: boxWidth,
          height: bottom - top,
          rise: Math.min(boxWidth, height) * 0.09,
        };
      },
      cues: createCues(blocks),
      dispose() {
        cancelAnimationFrame(warmUpFrame);
        layer.replaceChildren();
        for (const prop of [
          'brass-shine', 'brass-mid', 'brass-edge', 'brass-rim', 'on-brass',
          'wood-mid', 'wood-deep', 'wood-rim', 'on-wood', 'title-shadow',
        ]) {
          stage.style.removeProperty(`--tree-${prop}`);
        }
      },
    };
  }

  /* Picker thumbnail (384 x 216) */

  function drawThumbnail(ctx, width, height, tokens) {
    const paints = createPaints(tokens);
    const w = (width * 100) / height;
    ctx.save();
    ctx.scale(height / 100, height / 100);

    const bg = ctx.createLinearGradient(0, 0, 0, 100);
    bg.addColorStop(0, paints.bg[0]);
    bg.addColorStop(1, paints.bg[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, 100);

    const cx = w / 2;
    const tiers = [
      [18, 16], [28, 30], [40, 48], [54, 68], [70, 88], [86, 106], [104, 120],
    ];
    for (let i = tiers.length - 1; i >= 0; i -= 1) {
      const [y, hw] = tiers[i];
      ctx.fillStyle = i % 2 === 0 ? paints.pine.mid : paints.pine.shadow;
      ctx.beginPath();
      ctx.moveTo(cx, y - 16);
      ctx.lineTo(cx + hw, y + 10);
      ctx.quadraticCurveTo(cx, y + 15, cx - hw, y + 10);
      ctx.closePath();
      ctx.fill();
    }

    for (let row = 0; row < 4; row += 1) {
      const y = 32 + row * 18;
      const hw = 28 + row * 22;
      for (let k = -2; k <= 2; k += 1) {
        const lx = cx + (k / 2.2) * hw;
        const ly = y + (1 - (k / 2.2) ** 2) * 5;
        ctx.fillStyle = paints.gold(0.55);
        ctx.beginPath();
        ctx.arc(lx, ly, 3.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = paints.pale(1);
        ctx.beginPath();
        ctx.arc(lx, ly, 1.4, 0, TAU);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(cx, 12);
    ctx.fillStyle = paints.gold(0.45);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = paints.pale(1);
    traceTopperStar(ctx, 8.8, 2.2, 4);
    ctx.fill();
    ctx.restore();

    const labels = ['7', '2', '5'];
    for (let i = 0; i < 3; i += 1) {
      const bx = cx + (i - 1) * 33;
      const by = 55 + (i === 1 ? -1.2 : 1.2);
      const r = 13.5;
      ctx.strokeStyle = paints.brass.shine;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(bx, by - r - 12);
      ctx.lineTo(bx, by - r - 2);
      ctx.stroke();

      ctx.fillStyle = paints.brass.mid;
      ctx.fillRect(bx - 3.4, by - r - 2.5, 6.8, 3.2);

      const grad = ctx.createRadialGradient(bx - 4, by - 4, 1, bx, by, r);
      grad.addColorStop(0, paints.heroGlass.core);
      grad.addColorStop(0.65, paints.heroGlass.mid);
      grad.addColorStop(1, paints.heroGlass.rim);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, TAU);
      ctx.fill();

      ctx.fillStyle = paints.heroGlass.digit;
      ctx.font = '900 16px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[i], bx, by + 1);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.ellipse(bx - 5.2, by - 5.5, 4.4, 1.8, -0.7, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = paints.brass.mid;
    ctx.beginPath();
    ctx.arc(cx, 88, 7.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = paints.brass.shine;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  designs.register({ id: 'tree', create: createTreeShow, drawThumbnail, usesReels: false, soundLevel: 0.72 });
})();
