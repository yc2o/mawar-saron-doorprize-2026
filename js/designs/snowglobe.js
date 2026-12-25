globalThis.Doorprize = globalThis.Doorprize || {};

// "Snowglobe": a crystal snow globe resting on a carved wooden pedestal beside a
// frosted winter window. Shaking raises a swirling snowstorm where figures turn; each
// digit settles forward to the glass into bright ice/gold leaf until the storm drops
// all at once and the tiny village lights up window by window.
(function () {
  const { designs, paintKit, digitRoll, reelMotion } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, createRandom, createCanvas, toOklch, ink, softGlow, measureDigits, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const CALM_FADE_SECONDS = 0.55;
  const FINALE_SECONDS = 0.95;

  // Hue guard keeps accents in festive winter blue, pine, crimson, or gold, never violet.
  function safeHue(hue, fallback) {
    if (hue > 276 && hue < 336) return fallback;
    return hue;
  }

  /** Derives parlor, window frost, globe interior, village, ice, wood, and brass tones from tokens. */
  function createPaints(tokens) {
    const ground = toOklch(tokens['--ground']);
    const primary = toOklch(tokens['--primary']);
    const secondary = toOklch(tokens['--secondary']);
    const tertiary = toOklch(tokens['--tertiary']);
    const isLight = toOklch(tokens['--on-ground']).l < 0.5;

    const warmCandidates = [tertiary, primary, secondary]
      .sort((a, b) => (a.c < 0.04) - (b.c < 0.04) || Math.abs(((a.h - 82 + 540) % 360) - 180) - Math.abs(((b.h - 82 + 540) % 360) - 180));
    const goldHue = warmCandidates[0].c < 0.04 ? 82 : clamp(warmCandidates[0].h > 220 ? 78 : warmCandidates[0].h, 72, 92);

    const wallHue = safeHue(ground.h, 38);
    const wallChroma = Math.min(0.055, ground.c * 0.9);
    const greenSource = [secondary, primary, ground].find((col) => col.h >= 120 && col.h <= 195 && col.c > 0.03);
    const pineHue = greenSource ? clamp(lerp(154, greenSource.h, 0.4), 142, 168) : 154;
    const roofHue = safeHue(primary.h, 24);
    const skyHue = ground.h >= 210 && ground.h <= 268 ? ground.h : 238;

    return {
      isLight,
      goldHue,
      wall: isLight
        ? [ink(Math.max(0.84, ground.l * 0.97), Math.min(0.04, ground.c), wallHue), ink(Math.max(0.73, ground.l * 0.85), Math.min(0.05, ground.c * 1.1), wallHue)]
        : [ink(clamp(ground.l * 0.95, 0.14, 0.24), wallChroma, wallHue), ink(clamp(ground.l * 0.56, 0.08, 0.15), wallChroma * 0.85, wallHue)],
      windowSky: isLight
        ? [ink(0.76, 0.058, 226), ink(0.90, 0.036, 212)]
        : [ink(0.22, 0.068, skyHue), ink(0.36, 0.064, 224)],
      windowWood: isLight
        ? [ink(0.46, 0.055, 56), ink(0.32, 0.045, 50)]
        : [ink(0.25, 0.044, 50), ink(0.15, 0.030, 44)],
      frost: (alpha = 1) => ink(isLight ? 0.985 : 0.93, 0.024, 224, alpha),
      table: isLight
        ? [ink(0.44, 0.066, 54), ink(0.31, 0.054, 48), ink(0.22, 0.042, 42)]
        : [ink(0.22, 0.046, 48), ink(0.145, 0.036, 44), ink(0.095, 0.026, 40)],
      woodBase: {
        highlight: ink(0.44, 0.078, 54),
        mid: ink(0.30, 0.062, 48),
        deep: ink(0.17, 0.042, 42),
        groove: ink(0.10, 0.028, 38),
      },
      // Deep winter twilight inside the globe keeps snow, lit windows, and gold digits luminous on every palette.
      globeSky: [ink(0.14, 0.052, skyHue), ink(0.23, 0.068, 232), ink(0.34, 0.062, 220)],
      snow: {
        bright: ink(0.965, 0.014, 226),
        mid: ink(0.86, 0.028, 228),
        shade: ink(0.67, 0.045, 232),
      },
      village: {
        churchWall: ink(0.46, 0.034, 68),
        churchShade: ink(0.30, 0.030, 230),
        houseWall: [ink(0.40, 0.054, 42), ink(0.36, 0.048, 58), ink(0.34, 0.048, roofHue)],
        roof: ink(0.25, 0.052, roofHue),
        pineDark: ink(0.17, 0.048, pineHue),
        pineMid: ink(0.28, 0.070, pineHue),
        windowDark: ink(0.15, 0.032, 235),
      },
      gold: (alpha = 1) => ink(0.86, 0.148, goldHue, alpha),
      pale: (alpha = 1) => ink(0.98, 0.038, goldHue + 5, alpha),
      amber: (alpha = 1) => ink(0.73, 0.152, goldHue - 9, alpha),
      ice: (alpha = 1) => ink(0.92, 0.055, 222, alpha),
      brass: {
        shine: ink(0.92, 0.11, goldHue + 3),
        mid: ink(0.78, 0.132, goldHue - 2),
        edge: ink(0.49, 0.095, goldHue - 10),
        rim: ink(0.87, 0.12, goldHue),
        onBrass: ink(0.15, 0.04, goldHue - 18),
        woodMid: ink(0.29, 0.052, 48),
        woodDeep: ink(0.19, 0.040, 42),
        woodRim: ink(0.54, 0.080, 56),
        onWood: ink(0.93, 0.052, goldHue + 4),
      },
      digitOutline: ink(0.09, 0.035, 236, 0.92),
      titleShadow: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(0, 0, 0, 0.65)',
    };
  }

  function paintGrain(isLight) {
    const canvas = createCanvas(160, 160);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(160, 160);
    const rand = createRandom(37);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(rand() < 0.5 ? 0 : 255, i, i + 3);
      image.data[i + 3] = rand() * (isLight ? 7 : 8);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /* Organic painted pane frost rime (soft crystalline drifts, zero geometric spokes) */

  function paintPaneFrost(ctx, px, py, pw, ph, paints, seed) {
    const rand = createRandom(seed);
    const frostPuff = softGlow(paints.frost, 0.62);
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();

    // Soft rime hugging corners and lower sill edge of each windowpane.
    const corners = [
      [px, py], [px + pw, py], [px, py + ph], [px + pw, py + ph],
    ];
    for (const [cx, cy] of corners) {
      for (let i = 0; i < 4; i += 1) {
        const s = Math.min(pw, ph) * (0.34 + rand() * 0.42);
        const ox = (cx === px ? 1 : -1) * rand() * s * 0.25;
        const oy = (cy === py ? 1 : -1) * rand() * s * 0.25;
        ctx.globalAlpha = 0.24 + rand() * 0.22;
        ctx.drawImage(frostPuff, cx + ox - s / 2, cy + oy - s / 2, s, s);
      }
    }
    // Delicate crystalline snow shelf resting along the bottom muntin bar of each pane.
    const driftH = Math.min(18, ph * 0.10);
    const driftGrad = ctx.createLinearGradient(0, py + ph - driftH, 0, py + ph);
    driftGrad.addColorStop(0, paints.frost(0));
    driftGrad.addColorStop(1, paints.frost(0.45));
    ctx.globalAlpha = 1;
    ctx.fillStyle = driftGrad;
    ctx.fillRect(px, py + ph - driftH, pw, driftH);
    ctx.restore();
  }

  function paintDistantFir(ctx, x, footY, h, colour) {
    ctx.fillStyle = colour;
    const tiers = 5;
    for (let i = 0; i < tiers; i += 1) {
      const t = i / (tiers - 1);
      const y = footY - h * (1 - t * 0.78);
      const w = h * (0.09 + t * 0.22);
      const th = h * 0.26;
      ctx.beginPath();
      ctx.moveTo(x, y - th * 0.45);
      ctx.quadraticCurveTo(x + w * 0.55, y + th * 0.1, x + w, y + th * 0.52);
      ctx.quadraticCurveTo(x, y + th * 0.36, x - w, y + th * 0.52);
      ctx.quadraticCurveTo(x - w * 0.55, y + th * 0.1, x, y - th * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }

  function paintRoom(ctx, g, paints) {
    const { width, height, globe, tableY, unit: u } = g;

    const wall = ctx.createRadialGradient(globe.x, globe.y * 0.85, globe.r * 0.3, globe.x, height * 0.5, Math.hypot(width * 0.65, height * 0.7));
    wall.addColorStop(0, paints.wall[0]);
    wall.addColorStop(1, paints.wall[1]);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, width, height);

    // Subtle parlor wainscot molding across the wall behind the table.
    const railY = tableY - 76 * u;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(0, railY, width, 6 * u);
    ctx.fillStyle = paints.frost(paints.isLight ? 0.22 : 0.06);
    ctx.fillRect(0, railY - 2 * u, width, 2 * u);

    // Frosted winter parlor window on the left side, balancing the festive shelf on the right.
    const winW = width > height ? Math.min(width * 0.34, 580 * u) : width * 0.84;
    const winLeft = width > height ? Math.max(36 * u, globe.x - globe.r * 1.62) : (width - winW) / 2;
    const winTop = Math.max(g.titleBottom + 10 * u, height * 0.12);
    const winBottom = tableY - 26 * u;
    const winH = Math.max(120, winBottom - winTop);
    const frameThick = Math.max(10, 18 * u);

    ctx.fillStyle = paints.windowWood[1];
    ctx.fillRect(winLeft - frameThick, winTop - frameThick, winW + frameThick * 2, winH + frameThick * 2);

    const sky = ctx.createLinearGradient(0, winTop, 0, winBottom);
    sky.addColorStop(0, paints.windowSky[0]);
    sky.addColorStop(1, paints.windowSky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(winLeft, winTop, winW, winH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(winLeft, winTop, winW, winH);
    ctx.clip();
    const rand = createRandom(1225);
    ctx.fillStyle = paints.frost(paints.isLight ? 0.55 : 0.72);
    for (let i = 0; i < 42; i += 1) {
      const sx = winLeft + rand() * winW;
      const sy = winTop + rand() * winH * 0.65;
      ctx.beginPath();
      ctx.arc(sx, sy, (0.8 + rand() * 1.8) * u, 0, TAU);
      ctx.fill();
    }

    const distantTreeColor = paints.isLight ? ink(0.56, 0.048, 218, 0.44) : ink(0.14, 0.038, 232, 0.72);
    for (let i = 0; i < 8; i += 1) {
      const tx = winLeft + (i / 7) * winW + (rand() - 0.5) * 26 * u;
      const th = winH * (0.20 + rand() * 0.24);
      paintDistantFir(ctx, tx, winBottom + 8 * u, th, distantTreeColor);
    }

    const cols = 2;
    const rows = 2;
    const paneW = winW / cols;
    const paneH = winH / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        paintPaneFrost(ctx, winLeft + c * paneW, winTop + r * paneH, paneW, paneH, paints, 300 + r * 10 + c);
      }
    }

    const barW = Math.max(5, 9 * u);
    ctx.fillStyle = paints.windowWood[0];
    for (let c = 1; c < cols; c += 1) {
      ctx.fillRect(winLeft + c * paneW - barW / 2, winTop, barW, winH);
    }
    for (let r = 1; r < rows; r += 1) {
      ctx.fillRect(winLeft, winTop + r * paneH - barW / 2, winW, barW);
    }
    ctx.restore();

    ctx.fillStyle = paints.windowWood[0];
    ctx.fillRect(winLeft - frameThick * 1.5, winBottom, winW + frameThick * 3, frameThick * 1.15);
    ctx.fillStyle = paints.frost(0.32);
    ctx.fillRect(winLeft - frameThick * 1.5, winBottom, winW + frameThick * 3, Math.max(2, 3 * u));

    // Warm parlor shelf on the right wall with fir branch, pillar candles, and wrapped presents.
    if (width > height) {
      const shelfLeft = Math.min(width - 280 * u, globe.x + globe.r * 0.88);
      const shelfRight = width - Math.max(36 * u, width * 0.035);
      const shelfW = Math.max(200 * u, shelfRight - shelfLeft);
      const shelfY = lerp(winTop, winBottom, 0.56);
      const shelfH = Math.max(12, 20 * u);

      // Soft warm candlelight glow across the right wall.
      const warmWall = softGlow(paints.amber, paints.isLight ? 0.18 : 0.34);
      const glowW = shelfW * 1.45;
      ctx.drawImage(warmWall, shelfLeft + shelfW * 0.48 - glowW / 2, shelfY - 120 * u - glowW / 2, glowW, glowW);

      // Carved wall shelf corbels & plank.
      ctx.fillStyle = paints.windowWood[1];
      for (const bx of [shelfLeft + shelfW * 0.16, shelfRight - shelfW * 0.16]) {
        ctx.beginPath();
        ctx.moveTo(bx - 12 * u, shelfY + shelfH);
        ctx.lineTo(bx + 12 * u, shelfY + shelfH);
        ctx.lineTo(bx + 6 * u, shelfY + shelfH + 46 * u);
        ctx.lineTo(bx - 6 * u, shelfY + shelfH + 46 * u);
        ctx.closePath();
        ctx.fill();
      }
      const plankGrad = ctx.createLinearGradient(0, shelfY, 0, shelfY + shelfH);
      plankGrad.addColorStop(0, paints.woodBase.highlight);
      plankGrad.addColorStop(0.55, paints.woodBase.mid);
      plankGrad.addColorStop(1, paints.woodBase.deep);
      ctx.fillStyle = plankGrad;
      ctx.fillRect(shelfLeft, shelfY, shelfW, shelfH);

      // Evergreen fir bough draping across the shelf edge with tiny crimson berries.
      ctx.strokeStyle = paints.village.pineDark;
      ctx.lineWidth = 4 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(shelfLeft + 14 * u, shelfY + 2 * u);
      ctx.quadraticCurveTo(shelfLeft + shelfW * 0.5, shelfY + 14 * u, shelfRight - 14 * u, shelfY + 3 * u);
      ctx.stroke();
      for (let i = 0; i < 26; i += 1) {
        const s = i / 25;
        const bx = lerp(shelfLeft + 16 * u, shelfRight - 16 * u, s);
        const by = shelfY + 2 * u + Math.sin(s * Math.PI) * 8 * u;
        ctx.strokeStyle = i % 2 === 0 ? paints.village.pineMid : paints.village.pineDark;
        ctx.lineWidth = 2.4 * u;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + (10 + (i % 3) * 4) * u * (s > 0.5 ? 1 : -1), by + side * (10 + (i % 4) * 3) * u);
          ctx.stroke();
        }
      }
      ctx.fillStyle = ink(0.48, 0.165, 22);
      for (const frac of [0.18, 0.42, 0.66, 0.84]) {
        const rx = shelfLeft + shelfW * frac;
        const ry = shelfY + 6 * u + Math.sin(frac * Math.PI) * 5 * u;
        for (const [ox, oy] of [[-4, 0], [4, 2], [0, -3]]) {
          ctx.beginPath();
          ctx.arc(rx + ox * u, ry + oy * u, 3.2 * u, 0, TAU);
          ctx.fill();
        }
      }

      // Three staggered cream pillar candles on brass holders sitting on the shelf.
      const flameGlow = softGlow(paints.gold, 0.92);
      const candles = [
        { x: shelfLeft + shelfW * 0.28, w: 26 * u, h: 112 * u },
        { x: shelfLeft + shelfW * 0.44, w: 30 * u, h: 152 * u },
        { x: shelfLeft + shelfW * 0.59, w: 24 * u, h: 86 * u },
      ];
      for (const cd of candles) {
        ctx.fillStyle = paints.brass.mid;
        ctx.fillRect(cd.x - cd.w * 0.66, shelfY - 6 * u, cd.w * 1.32, 6 * u);
        const wax = ctx.createLinearGradient(cd.x - cd.w / 2, 0, cd.x + cd.w / 2, 0);
        wax.addColorStop(0, paints.snow.mid);
        wax.addColorStop(0.38, paints.pale(0.96));
        wax.addColorStop(1, paints.snow.shade);
        ctx.fillStyle = wax;
        ctx.fillRect(cd.x - cd.w / 2, shelfY - 6 * u - cd.h, cd.w, cd.h);
        const fy = shelfY - 6 * u - cd.h - 14 * u;
        ctx.drawImage(flameGlow, cd.x - 52 * u, fy - 52 * u, 104 * u, 104 * u);
        ctx.fillStyle = paints.pale(0.98);
        ctx.beginPath();
        ctx.ellipse(cd.x, fy, 4.8 * u, 12.5 * u, 0, 0, TAU);
        ctx.fill();
      }

      // Two small wrapped presents on the right end of the shelf.
      const drawGift = (gx, gy, gw, gh, bodyCol, ribbonCol) => {
        ctx.fillStyle = bodyCol;
        ctx.fillRect(gx, gy - gh, gw, gh);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.fillRect(gx + gw * 0.68, gy - gh, gw * 0.32, gh);
        ctx.fillStyle = ribbonCol;
        ctx.fillRect(gx + gw * 0.42, gy - gh, gw * 0.16, gh);
        ctx.fillRect(gx, gy - gh * 0.56, gw, gh * 0.14);
        // Simple satin bow loops.
        ctx.strokeStyle = ribbonCol;
        ctx.lineWidth = Math.max(2, 3 * u);
        ctx.beginPath();
        ctx.ellipse(gx + gw * 0.38, gy - gh - 6 * u, gw * 0.15, 6 * u, -0.35, 0, TAU);
        ctx.ellipse(gx + gw * 0.62, gy - gh - 6 * u, gw * 0.15, 6 * u, 0.35, 0, TAU);
        ctx.stroke();
      };
      drawGift(shelfLeft + shelfW * 0.70, shelfY, 56 * u, 52 * u, ink(0.42, 0.145, 22), paints.brass.shine);
      drawGift(shelfLeft + shelfW * 0.82, shelfY, 44 * u, 38 * u, paints.village.pineMid, paints.gold(0.95));
    }

    // Polished wooden tabletop across the lower stage.
    const tableGrad = ctx.createLinearGradient(0, tableY, 0, height);
    tableGrad.addColorStop(0, paints.table[0]);
    tableGrad.addColorStop(0.24, paints.table[1]);
    tableGrad.addColorStop(1, paints.table[2]);
    ctx.fillStyle = tableGrad;
    ctx.fillRect(0, tableY, width, height - tableY);

    ctx.fillStyle = paints.frost(paints.isLight ? 0.24 : 0.12);
    ctx.fillRect(0, tableY, width, Math.max(2, 3 * u));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.lineWidth = Math.max(1, 1.5 * u);
    for (let i = 1; i <= 7; i += 1) {
      const gy = tableY + (i / 8) * (height - tableY);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(width * 0.33, gy + 5 * u, width * 0.66, gy - 4 * u, width, gy + 2 * u);
      ctx.stroke();
    }

    // Two wrapped festive presents standing solidly on the wooden tabletop beside the globe.
    if (width > height) {
      const shelfLeft = Math.min(width - 280 * u, globe.x + globe.r * 0.88);
      const shelfRight = width - Math.max(36 * u, width * 0.035);
      const shelfW = Math.max(200 * u, shelfRight - shelfLeft);
      const drawTableGift = (gx, gy, gw, gh, bodyCol, ribbonCol) => {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.ellipse(gx + gw * 0.5, gy + 2 * u, gw * 0.62, 8 * u, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = bodyCol;
        ctx.fillRect(gx, gy - gh, gw, gh);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
        ctx.fillRect(gx + gw * 0.68, gy - gh, gw * 0.32, gh);
        ctx.fillStyle = ribbonCol;
        ctx.fillRect(gx + gw * 0.42, gy - gh, gw * 0.16, gh);
        ctx.fillRect(gx, gy - gh * 0.56, gw, gh * 0.14);
        ctx.strokeStyle = ribbonCol;
        ctx.lineWidth = Math.max(2, 3.2 * u);
        ctx.beginPath();
        ctx.ellipse(gx + gw * 0.37, gy - gh - 7 * u, gw * 0.15, 7 * u, -0.35, 0, TAU);
        ctx.ellipse(gx + gw * 0.63, gy - gh - 7 * u, gw * 0.15, 7 * u, 0.35, 0, TAU);
        ctx.stroke();
      };
      drawTableGift(shelfLeft + shelfW * 0.18, tableY + 42 * u, 92 * u, 78 * u, ink(0.38, 0.14, 22), paints.brass.shine);
      drawTableGift(shelfLeft + shelfW * 0.46, tableY + 52 * u, 72 * u, 58 * u, paints.village.pineDark, paints.gold(0.95));
    }

    // Grounded contact shadow beneath the carved pedestal base.
    const baseSh = ctx.createRadialGradient(globe.x, g.base.bottom - 6 * u, g.base.footHalfW * 0.25, globe.x, g.base.bottom - 6 * u, g.base.footHalfW * 1.42);
    baseSh.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
    baseSh.addColorStop(0.65, 'rgba(0, 0, 0, 0.30)');
    baseSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = baseSh;
    ctx.beginPath();
    ctx.ellipse(globe.x, g.base.bottom - 4 * u, g.base.footHalfW * 1.42, 36 * u, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = ctx.createPattern(paintGrain(paints.isLight), 'repeat');
    ctx.fillRect(0, 0, width, height);
  }

  /* Carved turned-wood pedestal base cradling the bottom of the crystal globe */

  function paintPedestal(ctx, g, paints) {
    const { globe, base, unit: u } = g;
    const cx = globe.x;
    const { top, bottom, neckHalfW, footHalfW } = base;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(cx - neckHalfW, top);
    ctx.bezierCurveTo(cx - neckHalfW * 1.05, lerp(top, bottom, 0.30), cx - footHalfW * 0.94, lerp(top, bottom, 0.56), cx - footHalfW, bottom - 14 * u);
    ctx.quadraticCurveTo(cx - footHalfW, bottom, cx - footHalfW * 0.94, bottom);
    ctx.lineTo(cx + footHalfW * 0.94, bottom);
    ctx.quadraticCurveTo(cx + footHalfW, bottom, cx + footHalfW, bottom - 14 * u);
    ctx.bezierCurveTo(cx + footHalfW * 0.94, lerp(top, bottom, 0.56), cx + neckHalfW * 1.05, lerp(top, bottom, 0.30), cx + neckHalfW, top);
    ctx.closePath();

    const woodGrad = ctx.createLinearGradient(cx - footHalfW, 0, cx + footHalfW, 0);
    woodGrad.addColorStop(0, paints.woodBase.deep);
    woodGrad.addColorStop(0.22, paints.woodBase.highlight);
    woodGrad.addColorStop(0.46, paints.woodBase.mid);
    woodGrad.addColorStop(0.78, paints.woodBase.highlight);
    woodGrad.addColorStop(1, paints.woodBase.deep);
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.strokeStyle = paints.woodBase.groove;
    ctx.lineWidth = Math.max(1.8, 2.6 * u);
    ctx.stroke();

    ctx.clip();
    // Carved wood rim shine and lathe-turned horizontal trim grooves.
    const topBevel = ctx.createLinearGradient(0, top, 0, top + 28 * u);
    topBevel.addColorStop(0, 'rgba(255, 232, 196, 0.22)');
    topBevel.addColorStop(1, 'rgba(255, 232, 196, 0)');
    ctx.fillStyle = topBevel;
    ctx.fillRect(cx - footHalfW, top, footHalfW * 2, 28 * u);

    for (const share of [0.16, 0.27, 0.87]) {
      const gy = lerp(top, bottom, share);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.lineWidth = Math.max(2, 3.2 * u);
      ctx.beginPath();
      ctx.moveTo(cx - footHalfW, gy);
      ctx.quadraticCurveTo(cx, gy + 8 * u, cx + footHalfW, gy);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 234, 200, 0.22)';
      ctx.lineWidth = Math.max(1, 1.6 * u);
      ctx.beginPath();
      ctx.moveTo(cx - footHalfW, gy + 3 * u);
      ctx.quadraticCurveTo(cx, gy + 11 * u, cx + footHalfW, gy + 3 * u);
      ctx.stroke();
    }
    ctx.restore();

    // Burnished brass collar ring cradling the base of the glass sphere.
    const collarH = Math.max(12, 18 * u);
    const brassGrad = ctx.createLinearGradient(cx - neckHalfW, 0, cx + neckHalfW, 0);
    brassGrad.addColorStop(0, paints.brass.edge);
    brassGrad.addColorStop(0.28, paints.brass.shine);
    brassGrad.addColorStop(0.54, paints.brass.mid);
    brassGrad.addColorStop(0.80, paints.brass.shine);
    brassGrad.addColorStop(1, paints.brass.edge);
    ctx.fillStyle = brassGrad;
    ctx.beginPath();
    ctx.roundRect(cx - neckHalfW * 1.03, top - collarH * 0.45, neckHalfW * 2.06, collarH, collarH * 0.42);
    ctx.fill();
    ctx.strokeStyle = paints.brass.edge;
    ctx.lineWidth = Math.max(1.2, 1.8 * u);
    ctx.stroke();
  }

  /* Miniature Christmas village painted inside the crystal sphere */

  function paintMiniFir(ctx, x, footY, h, paints) {
    const tiers = 5;
    for (let i = tiers - 1; i >= 0; i -= 1) {
      const t = i / (tiers - 1);
      const y = footY - h * (0.14 + (1 - t) * 0.80);
      const w = h * (0.12 + t * 0.25);
      const th = h * 0.30;
      ctx.fillStyle = i % 2 === 0 ? paints.village.pineMid : paints.village.pineDark;
      ctx.beginPath();
      ctx.moveTo(x, y - th * 0.62);
      ctx.quadraticCurveTo(x + w * 0.55, y + th * 0.05, x + w, y + th * 0.48);
      ctx.quadraticCurveTo(x, y + th * 0.62, x - w, y + th * 0.48);
      ctx.quadraticCurveTo(x - w * 0.55, y + th * 0.05, x, y - th * 0.62);
      ctx.closePath();
      ctx.fill();

      // Soft pillowed snow dusting along the upper bough tips.
      ctx.fillStyle = paints.snow.bright;
      ctx.beginPath();
      ctx.moveTo(x, y - th * 0.62);
      ctx.quadraticCurveTo(x + w * 0.28, y - th * 0.24, x + w * 0.50, y - th * 0.04);
      ctx.quadraticCurveTo(x, y + th * 0.08, x - w * 0.50, y - th * 0.04);
      ctx.quadraticCurveTo(x - w * 0.28, y - th * 0.24, x, y - th * 0.62);
      ctx.closePath();
      ctx.fill();
    }
  }

  function createGlobeInterior(radius, paints) {
    const size = Math.ceil(radius * 2 + 4);
    const c = size / 2;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const windows = [];

    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, radius * 0.99, 0, TAU);
    ctx.clip();

    const sky = ctx.createRadialGradient(c, c - radius * 0.32, radius * 0.05, c, c, radius * 1.05);
    sky.addColorStop(0, paints.globeSky[2]);
    sky.addColorStop(0.52, paints.globeSky[1]);
    sky.addColorStop(1, paints.globeSky[0]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size, size);

    const rand = createRandom(2026);
    ctx.fillStyle = paints.frost(0.75);
    for (let i = 0; i < 68; i += 1) {
      const sx = c + (rand() - 0.5) * radius * 1.85;
      const sy = c - radius * 0.95 + rand() * radius * 1.15;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.7 + rand() ** 2 * 1.8, 0, TAU);
      ctx.fill();
    }

    // Distant snowy ridge tucked into the lower third so floating digits stay clear of the church spire.
    const hillY = c + radius * 0.56;
    ctx.fillStyle = paints.snow.shade;
    ctx.beginPath();
    ctx.moveTo(c - radius, size);
    ctx.quadraticCurveTo(c - radius * 0.45, hillY - radius * 0.12, c, hillY - radius * 0.04);
    ctx.quadraticCurveTo(c + radius * 0.48, hillY - radius * 0.13, c + radius, hillY + radius * 0.05);
    ctx.lineTo(c + radius, size);
    ctx.closePath();
    ctx.fill();

    const bgFirs = [
      [-0.68, 0.53, 0.21], [-0.52, 0.56, 0.24], [-0.34, 0.55, 0.19],
      [0.34, 0.55, 0.20], [0.52, 0.55, 0.24], [0.68, 0.53, 0.20],
    ];
    for (const [fx, fy, fh] of bgFirs) {
      paintMiniFir(ctx, c + fx * radius, c + fy * radius, fh * radius, paints);
    }

    const groundY = c + radius * 0.69;
    const mound = ctx.createLinearGradient(0, groundY - radius * 0.14, 0, c + radius);
    mound.addColorStop(0, paints.snow.bright);
    mound.addColorStop(0.45, paints.snow.mid);
    mound.addColorStop(1, paints.snow.shade);
    ctx.fillStyle = mound;
    ctx.beginPath();
    ctx.moveTo(c - radius, size);
    ctx.quadraticCurveTo(c, groundY - radius * 0.18, c + radius, groundY + radius * 0.03);
    ctx.lineTo(c + radius, size);
    ctx.closePath();
    ctx.fill();

    // Central snow-capped village church with tall steeple & cross cleanly framed below the digits.
    const chX = c;
    const chFoot = groundY - radius * 0.03;
    const chW = radius * 0.21;
    const chH = radius * 0.17;
    const steepleW = radius * 0.074;
    const steepleTop = chFoot - chH - radius * 0.22;

    ctx.fillStyle = paints.village.churchWall;
    ctx.fillRect(chX - chW * 0.55, chFoot - chH, chW * 1.1, chH);
    ctx.fillStyle = paints.village.churchShade;
    ctx.fillRect(chX + chW * 0.18, chFoot - chH, chW * 0.37, chH);

    ctx.fillStyle = paints.village.roof;
    ctx.beginPath();
    ctx.moveTo(chX - chW * 0.68, chFoot - chH + 2);
    ctx.lineTo(chX, chFoot - chH * 1.56);
    ctx.lineTo(chX + chW * 0.68, chFoot - chH + 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = paints.village.churchWall;
    ctx.fillRect(chX - steepleW / 2, chFoot - chH * 1.48, steepleW, chH * 1.48);
    ctx.fillStyle = paints.village.roof;
    ctx.beginPath();
    ctx.moveTo(chX - steepleW * 0.64, chFoot - chH * 1.44);
    ctx.lineTo(chX, steepleTop);
    ctx.lineTo(chX + steepleW * 0.64, chFoot - chH * 1.44);
    ctx.closePath();
    ctx.fill();

    // Thick curved snow blanket on church roof.
    ctx.strokeStyle = paints.snow.bright;
    ctx.lineWidth = Math.max(3, radius * 0.020);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(chX - chW * 0.66, chFoot - chH + 1);
    ctx.lineTo(chX, chFoot - chH * 1.56);
    ctx.lineTo(chX + chW * 0.66, chFoot - chH + 1);
    ctx.stroke();

    ctx.strokeStyle = paints.brass.shine;
    ctx.lineWidth = Math.max(1.5, radius * 0.008);
    ctx.beginPath();
    ctx.moveTo(chX, steepleTop - radius * 0.055);
    ctx.lineTo(chX, steepleTop + radius * 0.01);
    ctx.moveTo(chX - radius * 0.022, steepleTop - radius * 0.036);
    ctx.lineTo(chX + radius * 0.022, steepleTop - radius * 0.036);
    ctx.stroke();

    const addWindow = (wx, wy, ww, wh, isArch, order, idleLit) => {
      ctx.fillStyle = paints.village.windowDark;
      ctx.beginPath();
      if (isArch) {
        ctx.moveTo(wx - ww / 2, wy + wh / 2);
        ctx.lineTo(wx - ww / 2, wy - wh * 0.1);
        ctx.arc(wx, wy - wh * 0.1, ww / 2, Math.PI, 0);
        ctx.lineTo(wx + ww / 2, wy + wh / 2);
        ctx.closePath();
      } else {
        ctx.rect(wx - ww / 2, wy - wh / 2, ww, wh);
      }
      ctx.fill();
      windows.push({ x: wx - c, y: wy - c, w: ww, h: wh, isArch, order, idleLit });
    };

    addWindow(chX, chFoot - chH * 0.50, radius * 0.038, radius * 0.090, true, 0.54, true);
    addWindow(chX - chW * 0.34, chFoot - chH * 0.44, radius * 0.028, radius * 0.068, true, 0.42, true);
    addWindow(chX + chW * 0.34, chFoot - chH * 0.44, radius * 0.028, radius * 0.068, true, 0.64, false);
    addWindow(chX, chFoot - chH * 1.15, radius * 0.030, radius * 0.044, true, 0.78, true);

    const houses = [
      { rx: -0.42, ry: 0.68, w: 0.17, h: 0.13, colorIdx: 0, order: 0.10, idleLit: true },
      { rx: -0.23, ry: 0.69, w: 0.15, h: 0.115, colorIdx: 1, order: 0.26, idleLit: false },
      { rx: 0.23, ry: 0.69, w: 0.15, h: 0.12, colorIdx: 2, order: 0.48, idleLit: true },
      { rx: 0.42, ry: 0.68, w: 0.17, h: 0.13, colorIdx: 0, order: 0.70, idleLit: false },
      { rx: -0.57, ry: 0.72, w: 0.135, h: 0.105, colorIdx: 2, order: 0.18, idleLit: false },
      { rx: 0.58, ry: 0.72, w: 0.135, h: 0.105, colorIdx: 1, order: 0.85, idleLit: false },
    ];

    for (const h of houses) {
      const hx = c + h.rx * radius;
      const hy = c + h.ry * radius;
      const hw = h.w * radius;
      const hh = h.h * radius;

      ctx.fillStyle = paints.village.houseWall[h.colorIdx];
      ctx.fillRect(hx - hw / 2, hy - hh, hw, hh);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(hx + hw * 0.18, hy - hh, hw * 0.32, hh);

      ctx.fillStyle = paints.village.churchShade;
      ctx.fillRect(hx + hw * 0.18, hy - hh * 1.48, hw * 0.14, hh * 0.46);

      ctx.fillStyle = paints.village.roof;
      ctx.beginPath();
      ctx.moveTo(hx - hw * 0.62, hy - hh + 2);
      ctx.lineTo(hx, hy - hh * 1.52);
      ctx.lineTo(hx + hw * 0.62, hy - hh + 2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = paints.snow.bright;
      ctx.lineWidth = Math.max(2.6, radius * 0.019);
      ctx.beginPath();
      ctx.moveTo(hx - hw * 0.62, hy - hh + 1);
      ctx.lineTo(hx, hy - hh * 1.52);
      ctx.lineTo(hx + hw * 0.62, hy - hh + 1);
      ctx.stroke();

      const ww = hw * 0.22;
      const wh = hh * 0.33;
      addWindow(hx - hw * 0.22, hy - hh * 0.46, ww, wh, false, h.order, h.idleLit);
      addWindow(hx + hw * 0.14, hy - hh * 0.46, ww, wh, false, h.order + 0.08, false);
    }

    for (const [fx, fy, fh] of [[-0.70, 0.75, 0.20], [-0.13, 0.74, 0.15], [0.14, 0.74, 0.15], [0.70, 0.75, 0.20]]) {
      paintMiniFir(ctx, c + fx * radius, c + fy * radius, fh * radius, paints);
    }

    const fore = ctx.createLinearGradient(0, c + radius * 0.75, 0, c + radius);
    fore.addColorStop(0, paints.snow.bright);
    fore.addColorStop(0.55, paints.snow.mid);
    fore.addColorStop(1, paints.snow.shade);
    ctx.fillStyle = fore;
    ctx.beginPath();
    ctx.moveTo(c - radius, size);
    ctx.quadraticCurveTo(c - radius * 0.35, c + radius * 0.75, c, c + radius * 0.81);
    ctx.quadraticCurveTo(c + radius * 0.38, c + radius * 0.74, c + radius, c + radius * 0.82);
    ctx.lineTo(c + radius, size);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    return { canvas, offset: c, windows };
  }

  /* Painted crystal glass front shell: curved window reflections, refraction meniscus, rim light */

  function createGlobeFront(radius, paints) {
    const pad = Math.ceil(radius * 0.18);
    const size = Math.ceil((radius + pad) * 2);
    const c = size / 2;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');

    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, TAU);
    ctx.clip();

    // Thick blown-glass meniscus & cool ice Fresnel rim band.
    const rim = ctx.createRadialGradient(c, c, radius * 0.78, c, c, radius);
    rim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rim.addColorStop(0.68, 'rgba(10, 22, 42, 0.16)');
    rim.addColorStop(0.88, paints.ice(0.22));
    rim.addColorStop(0.96, paints.frost(0.48));
    rim.addColorStop(1, 'rgba(255, 255, 255, 0.68)');
    ctx.fillStyle = rim;
    ctx.fillRect(c - radius, c - radius, radius * 2, radius * 2);

    // Sphero-curved four-pane window specular highlight following the dome contour.
    const drawCurvedPane = (a0, a1, rIn, rOut, alpha) => {
      const grad = ctx.createRadialGradient(c, c, rIn, c, c, rOut);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.35).toFixed(3)})`);
      grad.addColorStop(0.75, `rgba(245, 252, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(c, c, rOut, a0, a1);
      ctx.arc(c, c, rIn, a1, a0, true);
      ctx.closePath();
      ctx.fill();
    };
    // 2x2 curved panes reflecting the frosted parlor window on the upper-left dome.
    drawCurvedPane(-Math.PI * 0.87, -Math.PI * 0.755, radius * 0.77, radius * 0.89, 0.32);
    drawCurvedPane(-Math.PI * 0.735, -Math.PI * 0.615, radius * 0.77, radius * 0.89, 0.28);
    drawCurvedPane(-Math.PI * 0.86, -Math.PI * 0.755, radius * 0.64, radius * 0.745, 0.17);
    drawCurvedPane(-Math.PI * 0.735, -Math.PI * 0.625, radius * 0.64, radius * 0.745, 0.15);

    // Sharp outer rim highlight crescent on upper-left shoulder.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.lineWidth = Math.max(2, radius * 0.013);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, radius * 0.935, -Math.PI * 0.86, -Math.PI * 0.70);
    ctx.stroke();

    // Warm refracted golden bounce crescent along lower-right crystal wall.
    ctx.strokeStyle = paints.gold(0.36);
    ctx.lineWidth = Math.max(2, radius * 0.018);
    ctx.beginPath();
    ctx.arc(c, c, radius * 0.91, Math.PI * 0.10, Math.PI * 0.34);
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = paints.frost(0.58);
    ctx.lineWidth = Math.max(1.5, radius * 0.008);
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, TAU);
    ctx.stroke();

    return { canvas, offset: c };
  }

  /* Pre-rendered digit sprites: frosted turning ice figures + gleaming gold-leaf frozen figures */

  function createDigitSprites(digitHeight, figures, paints) {
    const boxW = Math.ceil(digitHeight * Math.max(figures.aspect * 1.24, 0.85));
    const boxH = Math.ceil(digitHeight * 1.26);
    const digitBase = Math.round((boxH + digitHeight) * 0.5);

    const make = (digit, isGold) => {
      const canvas = createCanvas(boxW, boxH);
      const ctx = canvas.getContext('2d');
      const cfg = { width: boxW, digitHeight, digitBase, figures };

      for (const [ox, oy] of [[0, 4], [-2.5, 2], [2.5, 2], [0, -2], [-2, -1], [2, -1]]) {
        ctx.save();
        ctx.translate(ox, oy);
        drawDigit(ctx, digit, cfg, paints.digitOutline);
        ctx.restore();
      }

      if (isGold) {
        drawDigit(ctx, digit, cfg, paints.gold(1));
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        const grad = ctx.createLinearGradient(0, digitBase - digitHeight, 0, digitBase);
        grad.addColorStop(0, paints.pale(1));
        grad.addColorStop(0.36, paints.gold(1));
        grad.addColorStop(0.76, paints.amber(1));
        grad.addColorStop(1, paints.gold(1));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, boxW, boxH);
        ctx.restore();
      } else {
        drawDigit(ctx, digit, cfg, paints.ice(0.96));
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        const grad = ctx.createLinearGradient(0, digitBase - digitHeight, 0, digitBase);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.55, paints.ice(0.95));
        grad.addColorStop(1, ink(0.78, 0.068, 224, 0.95));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, boxW, boxH);
        ctx.restore();
      }
      return canvas;
    };

    return {
      ice: Array.from({ length: 10 }, (_, d) => make(d, false)),
      gold: Array.from({ length: 10 }, (_, d) => make(d, true)),
      w: boxW,
      h: boxH,
    };
  }

  /* Layout planning */

  function planStage({ width, height, buttonBox, titleBottom, digitCount, figures }) {
    const u = Math.min(width / 1920, height / 1080);
    const centre = width / 2;

    // Carved wooden pedestal sits proudly around the brass nameplate button and cradles the sphere.
    const baseTop = buttonBox.top - Math.max(26, height * 0.032);
    const baseBottom = Math.min(height - 2, buttonBox.bottom + Math.max(14, height * 0.018));
    const tableY = baseTop + (baseBottom - baseTop) * 0.40;

    // Huge crystal sphere spans cleanly below the title down into the brass collar ring.
    const globeTopBound = titleBottom + Math.max(14, height * 0.018);
    const globeBottomSeat = baseTop + Math.max(22, height * 0.034);
    const maxDiameterH = Math.max(180, globeBottomSeat - globeTopBound);
    const maxDiameterW = width * 0.88;
    const diameter = Math.min(maxDiameterH, maxDiameterW);
    const radius = diameter * 0.5;
    const globeY = globeBottomSeat - radius;

    const neckHalfW = Math.max(buttonBox.width * 0.58, radius * 0.65);
    const footHalfW = Math.max(buttonBox.width * 0.72, radius * 0.82);

    // Digits stand large in gold inside/in front of the crystal globe (>= 300px tall for 3 digits at 1920x1080).
    const maxRowW = Math.min(width * 0.88, Math.max(diameter * 0.94, diameter * (digitCount <= 3 ? 0.98 : 1.34)));
    const slotW = maxRowW / digitCount;
    const heightByWidth = (slotW * 0.88) / Math.max(0.58, figures.aspect);
    const heightByGlobe = diameter * (digitCount <= 3 ? 0.44 : 0.38);
    const digitHeight = clamp(Math.min(heightByWidth, heightByGlobe), 56, height * 0.36);
    const step = Math.min(slotW, digitHeight * Math.max(0.68, figures.aspect * 1.12));
    const rowWidth = step * digitCount;
    const rowLeft = centre - rowWidth / 2;
    // Positioned in the clear upper-middle dome so the church steeple and lit cottages stay completely unobstructed.
    const digitY = globeY - radius * 0.23;

    const slots = Array.from({ length: digitCount }, (_, i) => ({
      index: i,
      x: rowLeft + step * (i + 0.5),
      y: digitY,
    }));

    return {
      width,
      height,
      unit: Math.max(0.45, u),
      centre,
      titleBottom,
      tableY,
      globe: { x: centre, y: globeY, r: radius },
      base: { top: baseTop, bottom: baseBottom, neckHalfW, footHalfW },
      buttonBox,
      digitHeight,
      step,
      rowWidth,
      rowLeft,
      digitY,
      slots,
      figures,
    };
  }

  /* Sound: rising/falling wind, glassy tinkles, crisp ice crack per digit, music-box chord at the end */

  const CRACK_BELLS = [783.99, 880.0, 987.77, 1174.66, 1318.51];
  const MUSIC_BOX = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 2093.0];

  function createCues({ tone, thud, ringBell, sweep, now, isAudible }) {
    let tinkleStep = 0;

    function musicBoxNote(freq, at, peak, decay) {
      tone({ type: 'sine', from: freq, at, peak, attack: 0.002, decay });
      tone({ type: 'sine', from: freq * 2.756, at, peak: peak * 0.16, attack: 0.002, decay: decay * 0.25 });
    }

    return {
      started() {
        const at = now();
        sweep({ from: 260, to: 1650, at, seconds: 1.15, peak: 0.22 });
        [2093.0, 2637.02, 3135.96, 3520.0].forEach((freq, i) => {
          tone({ type: 'sine', from: freq, at: at + 0.08 + i * 0.06, peak: 0.045, attack: 0.003, decay: 0.28 });
        });
      },
      pulse(slowness) {
        if (!isAudible()) return;
        const at = now();
        tinkleStep += 1;
        const jitter = 1 + ((tinkleStep % 5) - 2) * 0.02;
        const freq = lerp(2680, 1780, slowness) * jitter;
        const peak = lerp(0.048, 0.125, slowness);
        tone({ type: 'sine', from: freq, at, peak, attack: 0.002, decay: lerp(0.06, 0.18, slowness) });
        tone({ type: 'sine', from: freq * 1.49, at, peak: peak * 0.35, attack: 0.002, decay: 0.04 });
        if (slowness > 0.3) {
          sweep({ from: 420, to: 1120, at, seconds: 0.28, peak: 0.09 * slowness });
        }
      },
      settling(seconds) {
        const at = now();
        sweep({ from: 1550, to: 360, at, seconds: Math.min(1.3, seconds * 0.32), peak: 0.18 });
      },
      revealed(index, isLast) {
        const at = now();
        thud({ frequency: 3400, sharpness: 3.4, at, peak: 0.32, decay: 0.048 });
        thud({ frequency: 5800, sharpness: 4.2, at: at + 0.012, peak: 0.22, decay: 0.032 });

        if (!isLast) {
          ringBell(CRACK_BELLS[index % CRACK_BELLS.length], at + 0.01, 0.22, 1.4);
          return;
        }
        sweep({ from: 1200, to: 280, at: at + 0.02, seconds: 0.55, peak: 0.14 });
        MUSIC_BOX.forEach((freq, step) => {
          musicBoxNote(freq, at + 0.10 + step * 0.082, 0.14 - step * 0.005, 1.8 + step * 0.12);
        });
      },
      finished() {},
      stopped() {},
    };
  }

  /* Show lifecycle */

  function createSnowglobeShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    for (const name of ['room', 'stage-dyn']) {
      canvases[name] = createCanvas(1, 1, `layer sg-${name}`);
      layer.append(canvases[name]);
    }
    const dynCtx = canvases['stage-dyn'].getContext('2d');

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
      return Math.min(spinSeconds - 0.7, base + FINALE_SECONDS);
    }

    function paintLayer(name, paint) {
      const canvas = canvases[name];
      canvas.width = Math.round(g.width * scale);
      canvas.height = Math.round(g.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      paint(ctx);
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
      const rand = createRandom(91225);
      const interior = createGlobeInterior(g.globe.r, paints);
      // 250 deterministic snowflakes for a lush thick winter whirl and crisp sudden snowfall drop.
      const flakes = Array.from({ length: 250 }, () => ({
        angle: rand() * TAU,
        orbitR: 0.08 + Math.sqrt(rand()) * 0.88,
        orbitY: (rand() - 0.5) * 1.50,
        speed: (0.85 + rand() * 1.55) * (rand() < 0.14 ? -0.55 : 1),
        size: 1.6 + rand() ** 2 * 4.8,
        restX: (rand() - 0.5) * 1.44,
        restY: 0.46 + rand() * 0.42,
        dropDelay: rand() * 0.22,
        alpha: 0.58 + rand() * 0.42,
      }));
      // Rising golden flakes floating up inside the crystal globe during the radiant payoff.
      const goldFlakes = Array.from({ length: 58 }, () => ({
        x: (rand() - 0.5) * 1.56,
        phase: rand(),
        sway: 8 + rand() * 20,
        size: 3.5 + rand() ** 2 * 9.5,
      }));
      return {
        interior,
        globeFront: createGlobeFront(g.globe.r, paints),
        digits: createDigitSprites(g.digitHeight, g.figures, paints),
        winGlow: softGlow(paints.amber, 0.94),
        goldGlow: softGlow(paints.gold, 0.92),
        iceGlow: softGlow(paints.ice, 0.92),
        paleGlow: softGlow(paints.pale, 0.96),
        flakes,
        goldFlakes,
      };
    }

    function putGlow(ctx, sprite, x, y, w, h, alpha) {
      if (alpha <= 0.004) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
    }

    function drawFreezeSpark(ctx, x, y, size, alpha) {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = paints.pale(1);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * TAU;
        const r = i % 2 === 0 ? size : size * 0.14;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawFrame(picture) {
      lastShown = picture;
      const ctx = dynCtx;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, g.width, g.height);

      const { globe } = g;
      const pivotY = g.base.top;

      // 1. Generous golden light spreads from the globe across wall, frosted window, and wooden table on reveal.
      const glowLevel = Math.max(picture.finale, picture.winAmount);
      if (glowLevel > 0.02) {
        const roomBloom = Math.max(g.width, g.height) * lerp(0.92, 1.48, glowLevel);
        putGlow(ctx, art.goldGlow, globe.x, globe.y, roomBloom, roomBloom * 0.90, 0.72 * glowLevel);
        putGlow(ctx, art.paleGlow, globe.x, globe.y, globe.r * 3.1, globe.r * 3.1, 0.44 * glowLevel);
        // Warm golden reflection pooling across the polished wooden tabletop and window frost.
        putGlow(ctx, art.winGlow, globe.x, g.tableY + 36 * g.unit, g.width * 0.98, g.height * 0.38, 0.64 * glowLevel);
        ctx.globalAlpha = 1;
      }

      // 2. Crystal snow globe assembly (tilts smoothly when shaken on press).
      ctx.save();
      ctx.translate(globe.x, pivotY);
      ctx.rotate(picture.tilt);
      ctx.translate(0, globe.y - pivotY);

      ctx.globalAlpha = 1;
      ctx.drawImage(art.interior.canvas, -art.interior.offset, -art.interior.offset);

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, globe.r * 0.985, 0, TAU);
      ctx.clip();

      // Warm golden inner light floods the clear sky dome and snow floor during the finale.
      if (glowLevel > 0.02) {
        putGlow(ctx, art.goldGlow, 0, globe.r * 0.18, globe.r * 2.4, globe.r * 2.2, 0.54 * glowLevel);
        putGlow(ctx, art.paleGlow, 0, -globe.r * 0.14, globe.r * 1.9, globe.r * 1.6, 0.30 * glowLevel);
      }

      // Village windows light up window by window during the finale (with warm cozy glow at idle).
      for (const win of art.interior.windows) {
        let lit = win.idleLit ? picture.idleWindow : 0;
        if (picture.finale > 0.01) {
          const wLit = easeOut((picture.finale - win.order * 0.72) / 0.24);
          lit = Math.max(lit, wLit);
        }
        if (lit <= 0.01) continue;
        const glowR = Math.max(win.w, win.h) * (2.8 + 1.6 * lit);
        putGlow(ctx, art.winGlow, win.x, win.y, glowR, glowR, lit * 0.88);
        ctx.globalAlpha = lit;
        ctx.fillStyle = paints.pale(1);
        ctx.beginPath();
        if (win.isArch) {
          ctx.moveTo(win.x - win.w / 2, win.y + win.h / 2);
          ctx.lineTo(win.x - win.w / 2, win.y - win.h * 0.1);
          ctx.arc(win.x, win.y - win.h * 0.1, win.w / 2, Math.PI, 0);
          ctx.lineTo(win.x + win.w / 2, win.y + win.h / 2);
          ctx.closePath();
        } else {
          ctx.rect(win.x - win.w / 2, win.y - win.h / 2, win.w, win.h);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Soft swirling wind ribbons inside the snowstorm convey rotational blizzard flow.
      const snowVis = picture.snowIntensity;
      const dropProgress = picture.snowDrop;
      if (snowVis > 0.08 && dropProgress < 0.8) {
        ctx.save();
        ctx.strokeStyle = paints.frost(0.24 * snowVis);
        ctx.lineCap = 'round';
        for (let w = 0; w < 5; w += 1) {
          const wy = (-0.52 + w * 0.24) * globe.r + Math.sin(picture.swirlTime * 2.5 + w) * 14 * g.unit;
          const phase = (picture.swirlTime * (1.8 + w * 0.22) + w * 1.3) % TAU;
          const sx = Math.cos(phase) * globe.r * 0.52;
          ctx.lineWidth = (6 + w * 2.5) * g.unit;
          ctx.beginPath();
          ctx.ellipse(sx * 0.35, wy, globe.r * 0.68, globe.r * 0.16, 0.08, phase, phase + 1.15);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Back half of swirling snow particles.
      if (snowVis > 0.01 || dropProgress < 0.98) {
        ctx.fillStyle = paints.frost(1);
        for (let i = 0; i < art.flakes.length; i += 2) {
          const fl = art.flakes[i];
          const pos = flakePosition(fl, picture.swirlTime, snowVis, dropProgress, globe.r);
          if (pos.alpha <= 0.02) continue;
          ctx.globalAlpha = pos.alpha;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, fl.size * g.unit, 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Last-digit storm veil closes in around the globe while only the last digit's glow shines through.
      if (picture.lastStorm > 0.01) {
        const lastSlot = g.slots[g.slots.length - 1];
        const lx = lastSlot.x - globe.x;
        const ly = lastSlot.y - globe.y;
        const veil = ctx.createRadialGradient(lx, ly, g.digitHeight * 0.32, lx, ly, globe.r * 1.15);
        veil.addColorStop(0, paints.frost(0.06 * picture.lastStorm));
        veil.addColorStop(0.40, paints.frost(0.46 * picture.lastStorm));
        veil.addColorStop(1, paints.ice(0.64 * picture.lastStorm));
        ctx.fillStyle = veil;
        ctx.fillRect(-globe.r, -globe.r, globe.r * 2, globe.r * 2);

        putGlow(ctx, art.goldGlow, lx, ly, g.digitHeight * 2.0, g.digitHeight * 2.0, 0.78 * picture.lastStorm);
      }

      // Turning digits inside the globe.
      for (let i = 0; i < g.slots.length; i += 1) {
        const dState = picture.digits[i];
        if (!dState || dState.inFront) continue;
        drawDigitSlot(ctx, g.slots[i].x - globe.x, g.slots[i].y - globe.y, dState);
      }

      // Front half of swirling snow particles passing in front of whirling digits.
      if (snowVis > 0.01 || dropProgress < 0.98) {
        ctx.fillStyle = '#ffffff';
        for (let i = 1; i < art.flakes.length; i += 2) {
          const fl = art.flakes[i];
          const pos = flakePosition(fl, picture.swirlTime, snowVis, dropProgress, globe.r);
          if (pos.alpha <= 0.02) continue;
          ctx.globalAlpha = pos.alpha * 0.95;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, fl.size * 1.15 * g.unit, 0, TAU);
          ctx.fill();
        }
      }

      // Rising golden flakes float upward through the clear crystal dome during the payoff.
      if (glowLevel > 0.05) {
        const riseTime = picture.finale * 0.72 + picture.winAmount * 0.28;
        for (const gf of art.goldFlakes) {
          const prog = (gf.phase + riseTime * 0.85) % 1;
          const gy = lerp(globe.r * 0.72, -globe.r * 0.82, prog);
          const gx = gf.x * globe.r * 0.56 + Math.sin(prog * 6 + gf.phase * TAU) * gf.sway * g.unit;
          const sz = gf.size * g.unit * Math.sin(prog * Math.PI);
          if (sz <= 0.4) continue;
          putGlow(ctx, art.paleGlow, gx, gy, sz * 3.8, sz * 3.8, glowLevel * Math.sin(prog * Math.PI) * 0.92);
        }
      }

      ctx.restore();

      // Painted crystal glass front shell + glowing golden brass-and-frost rim catchlight during payoff.
      ctx.globalAlpha = 1;
      ctx.drawImage(art.globeFront.canvas, -art.globeFront.offset, -art.globeFront.offset);
      if (glowLevel > 0.04) {
        ctx.strokeStyle = paints.pale(0.52 * glowLevel);
        ctx.lineWidth = Math.max(2.5, globe.r * 0.014);
        ctx.beginPath();
        ctx.arc(0, 0, globe.r * 0.988, 0, TAU);
        ctx.stroke();
      }

      ctx.restore();

      // 3. Carved wooden pedestal rendered at full opacity on top of the lower glass rim.
      ctx.globalAlpha = 1;
      paintPedestal(ctx, g, paints);
      if (glowLevel > 0.04) {
        // Warm golden gleam across the brass pedestal collar when the globe glows.
        putGlow(ctx, art.paleGlow, globe.x, g.base.top, g.base.neckHalfW * 2.1, 44 * g.unit, 0.45 * glowLevel);
        ctx.globalAlpha = 1;
      }

      // 4. Frozen/revealed gold-leaf digits stand crisp and proud in front of the crystal glass.
      for (let i = 0; i < g.slots.length; i += 1) {
        const dState = picture.digits[i];
        if (!dState || !dState.inFront) continue;
        drawDigitSlot(ctx, g.slots[i].x, g.slots[i].y, dState);
      }
      ctx.globalAlpha = 1;
    }

    function flakePosition(fl, swirlTime, intensity, dropProgress, r) {
      const a = fl.angle + swirlTime * fl.speed * (1.2 + intensity * 1.9);
      const swirlX = Math.cos(a) * fl.orbitR * r * 0.94;
      const swirlY = fl.orbitY * r * 0.60 + Math.sin(a * 1.6) * r * 0.15;

      const drop = easeInOut((dropProgress - fl.dropDelay) / (1 - fl.dropDelay));
      const x = lerp(swirlX, fl.restX * r * 0.84, drop);
      const y = lerp(swirlY, fl.restY * r, drop);
      const alpha = fl.alpha * (1 - drop * 0.90) * clamp(intensity * 1.45 + (1 - drop) * 0.35, 0, 1);
      return { x, y, alpha };
    }

    function drawDigitSlot(ctx, x, y, state) {
      const { figure, next, blend, freeze, flash, scalePop, driftX, driftY, alpha, isGold, dim } = state;
      if (alpha <= 0.01) return;

      const spriteSet = isGold ? art.digits.gold : art.digits.ice;
      const slotH = g.digitHeight * 0.92;

      if (freeze > 0.05) {
        const gSize = g.digitHeight * lerp(1.2, 1.75, freeze);
        putGlow(ctx, isGold ? art.goldGlow : art.iceGlow, x + driftX, y + driftY, gSize, gSize, freeze * (0.48 - dim * 0.25));
      }

      ctx.save();
      ctx.translate(x + driftX, y + driftY);
      ctx.scale(scalePop, scalePop);

      if (blend <= 0.002) {
        ctx.globalAlpha = alpha * (1 - dim * 0.48);
        const sp = spriteSet[figure];
        ctx.drawImage(sp, -sp.width / 2, -sp.height / 2);
      } else {
        ctx.beginPath();
        ctx.rect(-art.digits.w * 0.6, -slotH * 0.64, art.digits.w * 1.2, slotH * 1.28);
        ctx.clip();

        const sp0 = spriteSet[figure];
        const sp1 = spriteSet[next];
        const y0 = -blend * slotH;
        const y1 = (1 - blend) * slotH;
        ctx.globalAlpha = alpha * (1 - blend * 0.85) * (1 - dim * 0.48);
        ctx.drawImage(sp0, -sp0.width / 2, y0 - sp0.height / 2);
        ctx.globalAlpha = alpha * (0.15 + blend * 0.85) * (1 - dim * 0.48);
        ctx.drawImage(sp1, -sp1.width / 2, y1 - sp1.height / 2);
      }
      ctx.restore();

      if (flash > 0.02) {
        drawFreezeSpark(ctx, x + g.digitHeight * 0.22, y - g.digitHeight * 0.34, g.digitHeight * 0.26 * flash, flash);
      }
    }

    function idlePicture(digits) {
      const hasDigits = Array.isArray(digits) && digits.length === g.slots.length;
      return {
        tilt: 0,
        swirlTime: 0,
        snowIntensity: 0,
        snowDrop: 1,
        lastStorm: 0,
        finale: hasDigits ? 1 : 0,
        idleWindow: hasDigits ? 1 : 0.78,
        winAmount: 0,
        digits: hasDigits
          ? digits.map((d) => ({
            figure: d,
            next: (d + 1) % 10,
            blend: 0,
            freeze: 0.9,
            flash: 0,
            scalePop: 1,
            driftX: 0,
            driftY: 0,
            alpha: 1,
            isGold: true,
            inFront: true,
            dim: 0,
          }))
          : [],
      };
    }

    function activePicture(time) {
      const { roll, isCalm, settling } = act;
      const count = g.slots.length;
      const last = count - 1;
      const motion = roll.motion;
      const lastContact = motion.contactAt(last);
      const prevRest = count > 1 ? motion.restAt(last - 1) : 0;

      const tilt = isCalm ? 0 : Math.sin(time * 15.5) * Math.exp(-time * 2.55) * 0.16 * unit(1 - time / 1.5);

      let lastStorm = 0;
      if (!isCalm && settling && count > 1 && time > prevRest - 0.15) {
        const surgeIn = easeInOut((time - (prevRest - 0.15)) / 0.42);
        const surgeOut = time > lastContact ? easeOut((time - lastContact) / 0.28) : 0;
        lastStorm = surgeIn * (1 - surgeOut);
      }

      let finale = 0;
      if (settling && time > lastContact) {
        const span = Math.max(0.45, (settling.at + settling.seconds) - lastContact);
        finale = easeInOut((time - lastContact) / span);
      }

      let snowIntensity = 0;
      let snowDrop = 0;
      if (isCalm) {
        snowIntensity = 0;
        snowDrop = 1;
      } else if (!settling) {
        snowIntensity = easeOut(time / 0.42);
        snowDrop = 0;
      } else if (time <= lastContact) {
        const settleProg = unit((time - settling.at) / Math.max(0.5, lastContact - settling.at));
        snowIntensity = Math.max(lerp(1, 0.36, settleProg), lastStorm * 1.0);
        snowDrop = 0;
      } else {
        snowDrop = easeOut((time - lastContact) / 0.62);
        snowIntensity = Math.max(0, 1 - snowDrop);
      }

      const digits = g.slots.map((_, i) => {
        const state = roll.at(i, time);
        const contact = motion.contactAt(i);

        if (isCalm) {
          const revealed = settling && time >= contact;
          const fade = revealed ? easeOut((time - contact) / CALM_FADE_SECONDS) : 0;
          return {
            figure: revealed ? settling.digits[i] : 0,
            next: 0,
            blend: 0,
            freeze: fade * 0.85,
            flash: 0,
            scalePop: 1,
            driftX: 0,
            driftY: 0,
            alpha: fade,
            isGold: true,
            inFront: true,
            dim: 0,
          };
        }

        const isFrozen = settling && time >= contact;
        const sinceFreeze = isFrozen ? time - contact : 0;
        const freezeProg = isFrozen ? easeOut(sinceFreeze / 0.36) : 0;
        const flash = isFrozen ? Math.exp(-sinceFreeze * 6.5) * unit(1 - sinceFreeze / 0.45) : 0;

        const spinEffort = unit(state.speed / 14);
        const driftX = isFrozen ? 0 : Math.cos(time * 2.9 + i * 2.1) * g.globe.r * 0.032 * spinEffort;
        const driftY = isFrozen ? 0 : Math.sin(time * 3.4 + i * 1.7) * g.globe.r * 0.036 * spinEffort;

        const scalePop = isFrozen
          ? lerp(0.92, 1.0, freezeProg) + 0.06 * Math.sin(unit(sinceFreeze / 0.24) * Math.PI)
          : lerp(0.84, 0.92, 1 - spinEffort);

        return {
          figure: state.figure,
          next: state.next,
          blend: isFrozen ? 0 : state.blend,
          freeze: freezeProg * 0.9,
          flash,
          scalePop,
          driftX,
          driftY,
          alpha: unit(time / 0.16),
          isGold: isFrozen && (freezeProg > 0.45 || finale > 0.1),
          inFront: isFrozen,
          dim: i === last ? 0 : lastStorm * 0.85,
        };
      });

      return {
        tilt,
        swirlTime: time,
        snowIntensity,
        snowDrop,
        lastStorm,
        finale,
        idleWindow: 0.42,
        winAmount: 0,
        digits,
      };
    }

    function warmUp() {
      dynCtx.globalAlpha = 0.004;
      for (const item of [art.interior.canvas, art.globeFront.canvas, art.goldGlow, art.iceGlow, art.winGlow]) {
        dynCtx.drawImage(item, 0, 0, 64, 64);
      }
      dynCtx.globalAlpha = 1;
      warmUpFrame = requestAnimationFrame(() => drawFrame(lastShown));
    }

    return {
      settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        cancelAnimationFrame(warmUpFrame);
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        stage.style.setProperty('--sg-brass-shine', paints.brass.shine);
        stage.style.setProperty('--sg-brass-mid', paints.brass.mid);
        stage.style.setProperty('--sg-brass-edge', paints.brass.edge);
        stage.style.setProperty('--sg-brass-rim', paints.brass.rim);
        stage.style.setProperty('--sg-on-brass', paints.brass.onBrass);
        stage.style.setProperty('--sg-wood-mid', paints.brass.woodMid);
        stage.style.setProperty('--sg-wood-deep', paints.brass.woodDeep);
        stage.style.setProperty('--sg-wood-rim', paints.brass.woodRim);
        stage.style.setProperty('--sg-on-wood', paints.brass.onWood);
        stage.style.setProperty('--sg-title-shadow', paints.titleShadow);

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

        paintLayer('room', (ctx) => paintRoom(ctx, g, paints));
        paintLayer('stage-dyn', () => {});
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
        const count = g.slots.length;
        const fromDigits = currentDigits && currentDigits.length === count
          ? currentDigits
          : Array.from({ length: count }, (_, i) => (i * 3 + 2) % 10);
        const rollEmit = isCalm ? { ...emit, pulse() {} } : emit;
        act = {
          isCalm,
          roll: digitRoll.createRoll({ fromDigits, emit: rollEmit }),
          settling: null,
        };
      },
      settle(digits, settleAt, seconds) {
        currentDigits = [...digits];
        const finaleDuration = Math.min(FINALE_SECONDS, seconds * 0.28);
        const rollSeconds = Math.max(0.9, seconds - finaleDuration);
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
        if (!currentDigits || currentDigits.length !== g.slots.length) return;
        const pic = idlePicture(currentDigits);
        pic.winAmount = amount;
        pic.digits.forEach((d) => { d.freeze = lerp(0.9, 1.0, amount); });
        drawFrame(pic);
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { width, height, centre, globe, base, rowWidth, slots } = g;
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (slots.length * 0.62));
        const bottom = base.top - 0.012 * height;
        const top = Math.max(0.02 * height, Math.min(globe.y - globe.r * 0.94, bottom - content));
        const boxWidth = Math.min(width, Math.max(globe.r * 2.02, rowWidth + 0.02 * width));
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
          stage.style.removeProperty(`--sg-${prop}`);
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
    bg.addColorStop(0, paints.wall[0]);
    bg.addColorStop(1, paints.wall[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, 100);

    ctx.fillStyle = paints.windowSky[1];
    ctx.fillRect(10, 14, 52, 58);
    ctx.strokeStyle = paints.windowWood[0];
    ctx.lineWidth = 2.6;
    ctx.strokeRect(10, 14, 52, 58);
    ctx.beginPath();
    ctx.moveTo(36, 14);
    ctx.lineTo(36, 72);
    ctx.moveTo(10, 43);
    ctx.lineTo(62, 43);
    ctx.stroke();

    ctx.fillStyle = paints.table[1];
    ctx.fillRect(0, 80, w, 20);

    const cx = w / 2;
    const cy = 44;
    const r = 34;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();
    const sky = ctx.createRadialGradient(cx, cy - 10, 2, cx, cy, r);
    sky.addColorStop(0, paints.globeSky[2]);
    sky.addColorStop(1, paints.globeSky[0]);
    ctx.fillStyle = sky;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.fillStyle = paints.snow.bright;
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.92, r * 0.78, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = paints.village.roof;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy + 16);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx + 6, cy + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = paints.pale(1);
    ctx.fillRect(cx - 1.4, cy + 14, 2.8, 4.5);

    ctx.fillStyle = '#ffffff';
    for (const [sx, sy, sr] of [[-18, -14, 1.4], [14, -18, 1.3], [-22, 4, 1.2], [20, -2, 1.5], [4, -22, 1.1]]) {
      ctx.beginPath();
      ctx.arc(cx + sx, cy + sy, sr, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = paints.gold(1);
    ctx.font = '900 19px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('247', cx, cy - 1);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.86, -Math.PI * 0.85, -Math.PI * 0.62);
    ctx.arc(cx, cy, r * 0.66, -Math.PI * 0.62, -Math.PI * 0.85, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = paints.frost(0.6);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = paints.woodBase.mid;
    ctx.beginPath();
    ctx.moveTo(cx - 24, 74);
    ctx.lineTo(cx + 24, 74);
    ctx.lineTo(cx + 30, 94);
    ctx.lineTo(cx - 30, 94);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = paints.brass.mid;
    ctx.fillRect(cx - 16, 79, 32, 11);

    ctx.restore();
  }

  designs.register({ id: 'snowglobe', create: createSnowglobeShow, drawThumbnail, usesReels: false, soundLevel: 0.72 });
})();
