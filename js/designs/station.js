globalThis.Doorprize = globalThis.Doorprize || {};

// "Station": a mountain railway station on Christmas Eve. A mechanical split-flap board
// hangs from the snowy canopy while a heritage steam train pulls in through falling snow.
// Static architecture, mountains, train art, and flap halves are prerendered once per layout;
// each frame repaints only the train and the active board and atmosphere canvas.
(function () {
  const { designs, digitRoll, paintKit, reelMotion } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, between, createRandom, createCanvas,
    toOklch, ink, paintGlow, softGlow, measureDigits, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const HALF_PI = Math.PI / 2;
  const SNOW_COUNT = 64;
  const STEAM_COUNT = 34;
  const SPARK_COUNT = 38;
  const CALM_FADE_SECONDS = 0.55;
  const LAND_BOUNCE_SECONDS = 0.34;
  const PAYOFF_SWELL_SECONDS = 0.58;
  const SHEEN_SECONDS = 0.72;

  /* Colour derivation for all dark and light palettes, keeping hues away from violet */

  function safeMountainHue(hue) {
    // Shift red and violet grounds toward warm slate-umber or deep alpine blue so snowy
    // slopes and shadows never turn purple under warm golden lantern light.
    if (hue > 255 && hue < 335) return 228;
    if (hue >= 335 || hue < 28) return 38;
    return hue;
  }

  function pickLocomotiveLivery(tokens, isDay) {
    // Give the steam locomotive a readable heritage enamel finish (crimson or alpine green)
    // derived from the active palette so it separates cleanly from dark firs behind it.
    const candidates = ['--primary', '--secondary'].map((role) => toOklch(tokens[role]));
    const redish = candidates.find(({ h, c }) => c > 0.05 && (h >= 345 || h <= 45));
    const greenish = candidates.find(({ h, c }) => c > 0.05 && h >= 120 && h <= 185);
    let hue = 24;
    let chroma = 0.125;
    if (redish) {
      hue = redish.h >= 345 ? 18 : clamp(redish.h, 16, 36);
      chroma = clamp(redish.c * 0.72, 0.1, 0.135);
    } else if (greenish) {
      hue = clamp(greenish.h, 138, 168);
      chroma = clamp(greenish.c * 0.78, 0.085, 0.115);
    } else {
      // Fallback to heritage railway crimson-claret when palette accents are purely cool blue.
      hue = 22;
      chroma = 0.115;
    }
    const baseL = isDay ? 0.37 : 0.35;
    return {
      body: ink(baseL, chroma, hue),
      highlight: ink(baseL + 0.14, chroma * 0.92, hue + 5),
      shade: ink(baseL - 0.11, chroma * 0.82, hue - 4),
      rim: ink(isDay ? 0.82 : 0.76, 0.055, 76, isDay ? 0.78 : 0.72),
      coach: ink(isDay ? 0.34 : 0.31, Math.min(0.085, chroma * 0.72), hue < 80 ? 34 : 42),
      coachHighlight: ink(isDay ? 0.44 : 0.41, 0.072, hue < 80 ? 38 : 46),
      wheelHub: ink(baseL + 0.06, chroma * 0.95, hue),
    };
  }

  function createPaints(tokens) {
    const ground = toOklch(tokens['--ground']);
    const isDay = toOklch(tokens['--on-ground']).l < 0.5;
    const distanceToGold = ({ h }) => Math.abs(((h - 82 + 540) % 360) - 180);
    const [warmest] = ['--tertiary', '--primary', '--secondary']
      .map((role) => toOklch(tokens[role]))
      .sort((a, b) => (a.c < 0.04) - (b.c < 0.04) || distanceToGold(a) - distanceToGold(b));
    const goldHue = warmest.c < 0.04 ? 82 : clamp(warmest.h > 220 ? 74 : warmest.h, 70, 92);
    const skyHue = safeMountainHue(ground.h);
    const chroma = Math.min(ground.c, 0.085);
    const firHue = skyHue > 105 && skyHue < 195 ? skyHue : 158;
    const livery = pickLocomotiveLivery(tokens, isDay);

    const nightTone = (l, share, alpha = 1) => ink(l, Math.min(0.075, chroma * share), skyHue, alpha);
    const dayTone = (l, maxC, alpha = 1) => ink(l, Math.min(maxC, chroma * 1.9 + 0.014), skyHue, alpha);

    return {
      isDay,
      sky: isDay
        ? [dayTone(0.78, 0.055), dayTone(0.84, 0.05), ink(0.905, 0.045, lerp(skyHue, goldHue, 0.25)), ink(0.94, 0.06, goldHue)]
        : [nightTone(0.14, 0.95), nightTone(0.205, 1.15), nightTone(0.295, 1.3), nightTone(0.385, 1.35)],
      peakFarTop: isDay ? dayTone(0.68, 0.055) : nightTone(0.31, 1.05),
      peakFarBase: isDay ? dayTone(0.78, 0.042) : nightTone(0.23, 0.98),
      peakMidTop: isDay ? dayTone(0.57, 0.058) : nightTone(0.245, 1.0),
      peakMidBase: isDay ? dayTone(0.69, 0.048) : nightTone(0.185, 0.92),
      peakNearTop: isDay ? dayTone(0.49, 0.058) : nightTone(0.2, 0.95),
      peakNearBase: isDay ? dayTone(0.6, 0.05) : nightTone(0.155, 0.85),
      peakSnowLit: isDay ? ink(0.97, 0.012, 220, 0.9) : ink(0.82, 0.028, 222, 0.44),
      peakSnowShade: isDay ? ink(0.76, 0.036, 226, 0.72) : nightTone(0.45, 0.95, 0.42),
      valleyMist: isDay ? ink(0.93, 0.022, skyHue, 0.5) : nightTone(0.38, 1.1, 0.38),
      firBack: isDay ? ink(0.42, 0.052, firHue) : nightTone(0.175, 0.95),
      firFront: isDay ? ink(0.3, 0.052, firHue) : ink(0.135, 0.038, firHue),
      firSnowBack: isDay ? ink(0.88, 0.022, skyHue) : nightTone(0.36, 0.85),
      firSnowFront: isDay ? ink(0.95, 0.012, 220) : nightTone(0.5, 0.72),
      snowCap: isDay ? ink(0.978, 0.008, 220) : ink(0.86, 0.022, 224),
      snowShade: isDay ? ink(0.83, 0.028, 224) : ink(0.58, 0.034, 226),
      snowGold: (alpha = 1) => ink(0.93, 0.115, goldHue, alpha),
      ironDark: isDay ? ink(0.22, 0.024, skyHue) : ink(0.125, 0.02, skyHue),
      ironMid: isDay ? ink(0.31, 0.028, skyHue) : ink(0.195, 0.024, skyHue),
      ironHighlight: isDay ? ink(0.5, 0.026, skyHue, 0.74) : ink(0.44, 0.028, 224, 0.48),
      timber: isDay ? ink(0.33, 0.048, 52) : ink(0.21, 0.038, 48),
      timberShade: isDay ? ink(0.23, 0.04, 48) : ink(0.135, 0.03, 46),
      stoneTop: isDay ? ink(0.52, 0.03, skyHue) : ink(0.245, 0.028, skyHue),
      stoneFace: isDay ? ink(0.36, 0.028, skyHue) : ink(0.17, 0.024, skyHue),
      stoneJoint: isDay ? ink(0.24, 0.024, skyHue, 0.55) : ink(0.1, 0.02, skyHue, 0.65),
      railSteel: isDay ? ink(0.68, 0.02, 225) : ink(0.62, 0.024, 225),
      trainBody: livery.body,
      trainHighlight: livery.highlight,
      trainShade: livery.shade,
      trainRim: livery.rim,
      trainCoach: livery.coach,
      trainCoachHighlight: livery.coachHighlight,
      trainWheelHub: livery.wheelHub,
      trainTrim: ink(0.82, 0.138, goldHue),
      trainTrimBright: ink(0.93, 0.105, goldHue + 5),
      trainTrimShade: ink(0.62, 0.12, goldHue - 8),
      firebox: ink(0.72, 0.17, 46, 0.92),
      cardTop: isDay ? ink(0.245, 0.022, skyHue) : ink(0.19, 0.022, skyHue),
      cardBottom: isDay ? ink(0.18, 0.02, skyHue) : ink(0.135, 0.02, skyHue),
      cardRim: isDay ? ink(0.36, 0.026, skyHue) : ink(0.31, 0.025, skyHue),
      cardEdge: ink(0.84, 0.1, goldHue),
      digitInk: ink(0.968, 0.022, goldHue + 6),
      digitShadow: ink(0.08, 0.015, skyHue, 0.72),
      hingeMetal: ink(0.6, 0.035, 76),
      brass: (alpha = 1) => ink(0.82, 0.138, goldHue, alpha),
      brassTop: ink(0.9, 0.115, goldHue + 4),
      brassBottom: ink(0.68, 0.13, goldHue - 8),
      brassHover: ink(0.94, 0.11, goldHue + 5),
      brassRim: ink(0.54, 0.11, goldHue - 10),
      brassShine: ink(0.975, 0.05, goldHue + 8, 0.85),
      onBrass: ink(0.18, 0.04, goldHue - 14),
      plateOff: ink(0.24, 0.036, 48),
      plateOffTop: ink(0.3, 0.04, 52),
      onPlateOff: ink(0.84, 0.085, goldHue),
      rivetOff: ink(0.45, 0.05, 55),
      gold: (alpha = 1) => ink(0.86, 0.15, goldHue, alpha),
      amber: (alpha = 1) => ink(0.73, 0.15, goldHue - 10, alpha),
      pale: (alpha = 1) => ink(0.98, 0.048, goldHue + 6, alpha),
      steam: (alpha = 1) => (isDay ? ink(0.98, 0.01, 220, alpha) : ink(0.91, 0.02, 224, alpha)),
      steamGold: (alpha = 1) => ink(0.95, 0.085, goldHue + 4, alpha),
      snowFlake: (alpha = 1) => (isDay ? ink(0.99, 0.008, 220, alpha) : ink(0.95, 0.016, 224, alpha)),
      star: (alpha = 1) => ink(0.95, 0.02, 225, alpha),
      clockFace: ink(0.945, 0.025, goldHue + 6),
      clockInk: ink(0.17, 0.025, skyHue),
      dimScrim: isDay ? ink(0.15, 0.024, skyHue, 1) : ink(0.055, 0.02, skyHue, 1),
      titleShadow: isDay ? 'rgb(255 255 255 / 0.55)' : 'rgb(0 0 0 / 0.45)',
    };
  }

  /* Layout planning across widescreen, 4:3, and mobile portrait */

  function planStage({ width, height, button, titleBottom, digitCount, figures }) {
    const u = Math.min(width / 1920, height / 1080);
    const isPortrait = height > width * 1.05;
    const canopyTop = Math.max(titleBottom + height * 0.01, height * 0.082);
    const canopyBeam = canopyTop + clamp(height * 0.042, 24, 50);
    const platformTop = Math.min(button.top - height * 0.028, height * (isPortrait ? 0.79 : 0.805));
    const railY = platformTop - clamp(height * 0.012, 6, 16);
    const trainHeight = clamp(height * (isPortrait ? 0.155 : 0.232), 96, 260);

    const columnWidth = clamp(width * 0.022, 14, 42);
    const leftColX = clamp(width * 0.048, 16, 92);
    const rightColX = width - leftColX;

    const sideMargin = width * (isPortrait ? 0.045 : digitCount <= 4 ? 0.125 : 0.082);
    const maxBoardWidth = Math.max(180, width - sideMargin * 2);

    const flapAspect = clamp(figures.aspect * 1.18, 0.62, 0.78);
    const gapRatio = 0.082;
    const padXRatio = 0.14;
    const padYRatio = 0.072;
    const widthUnits = digitCount * flapAspect + (digitCount - 1) * flapAspect * gapRatio + 2 * flapAspect * padXRatio;

    const preliminaryBoardTop = canopyBeam + clamp(height * 0.032, 16, 40);
    const trainWindowClearance = clamp(height * (isPortrait ? 0.15 : 0.185), 96, 208);
    const maxBoardBottom = Math.min(platformTop - trainWindowClearance, height * 0.65);
    const prelimFlapH = Math.max(64, Math.min(maxBoardWidth / widthUnits, Math.max(110, maxBoardBottom - preliminaryBoardTop) / (1 + 2 * padYRatio)));
    const prelimBoardW = prelimFlapH * widthUnits;
    const prelimLeftBay = (width - prelimBoardW) / 2 - (leftColX + columnWidth * 0.6);

    // Only place the clock in the left bay when there is generous room to keep it completely
    // clear of the evenly placed left column lantern and the hanging board.
    const useSideClock = !isPortrait && prelimLeftBay > 250 * Math.max(u, 0.55);

    const clockRadius = useSideClock
      ? clamp(Math.min(prelimLeftBay * 0.2, height * 0.052), 28, 54)
      : clamp(Math.min(width, height) * 0.044, 18, 30);

    const boardTop = useSideClock
      ? preliminaryBoardTop
      : canopyBeam + clockRadius * 2.35 + clamp(height * 0.012, 8, 16);
    const maxBoardHeight = Math.max(104, maxBoardBottom - boardTop);
    const flapHeight = Math.max(60, Math.min(maxBoardWidth / widthUnits, maxBoardHeight / (1 + 2 * padYRatio)));
    const flapWidth = flapHeight * flapAspect;
    const gap = flapWidth * gapRatio;
    const padX = flapWidth * padXRatio;
    const padY = flapHeight * padYRatio;

    const boardWidth = digitCount * flapWidth + (digitCount - 1) * gap + padX * 2;
    const boardHeight = flapHeight + padY * 2;
    const boardLeft = (width - boardWidth) / 2;
    const slackY = Math.max(0, maxBoardHeight - boardHeight);
    const actualBoardTop = boardTop + slackY * (isPortrait ? 0.3 : 0.2);

    const digitHeight = Math.min(flapHeight * 0.79, (flapWidth * 0.85) / figures.aspect);
    const digitBase = (flapHeight + digitHeight) / 2;

    // Evenly mirrored lantern groups on left and right columns so both flanks stay symmetrical
    // and never crowd the station clock.
    const lanternSize = clamp(Math.min(width, height) * 0.031, 15, 34);
    const lanternOffset = columnWidth * 1.48;
    const lanternY = canopyBeam + lanternSize * 1.72;
    const lanterns = [
      { x: leftColX + lanternOffset, y: lanternY, size: lanternSize, side: -1 },
      { x: rightColX - lanternOffset, y: lanternY, size: lanternSize, side: 1 },
    ];

    const leftLanternRightEdge = lanterns[0].x + lanternSize * 0.9;
    const clock = useSideClock
      ? {
        x: lerp(leftLanternRightEdge, boardLeft, 0.54),
        y: canopyBeam + clockRadius * 1.85,
        radius: clockRadius,
        isSide: true,
      }
      : {
        x: width / 2,
        y: canopyBeam + clockRadius * 1.18,
        radius: clockRadius,
        isSide: false,
      };

    return {
      width,
      height,
      centre: width / 2,
      u: Math.max(u, 0.42),
      isPortrait,
      button,
      titleBottom,
      canopyTop,
      canopyBeam,
      platformTop,
      railY,
      trainHeight,
      leftColX,
      rightColX,
      columnWidth,
      clock,
      lanterns,
      board: {
        left: boardLeft,
        top: actualBoardTop,
        width: boardWidth,
        height: boardHeight,
        bottom: actualBoardTop + boardHeight,
        padX,
        padY,
        gap,
        count: digitCount,
      },
      flap: {
        width: flapWidth,
        height: flapHeight,
        digitHeight,
        digitBase,
        figures,
      },
    };
  }

  /* Static background painting: alpine sky, soft sculpted snowy peaks (2 snow planes), mist, firs, tracks */

  function paintGrain(paints) {
    const canvas = createCanvas(160, 160);
    const context = canvas.getContext('2d');
    const image = context.createImageData(160, 160);
    const random = createRandom(19);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(random() < 0.5 ? 0 : 255, i, i + 3);
      image.data[i + 3] = random() * (paints.isDay ? 8 : 7);
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }

  // Smooth spline helper for organic rounded mountain crests and soft snowdrifts.
  function traceSmoothCurve(context, pts) {
    if (pts.length < 2) return;
    context.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i].x + pts[i + 1].x) * 0.5;
      const my = (pts[i].y + pts[i + 1].y) * 0.5;
      context.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    context.lineTo(last.x, last.y);
  }

  function paintSkyAndMountains(context, g, paints) {
    const { width, height, platformTop, u } = g;
    const skyGrad = context.createLinearGradient(0, 0, 0, platformTop);
    [0, 0.36, 0.72, 1].forEach((stop, i) => skyGrad.addColorStop(stop, paints.sky[i]));
    context.fillStyle = skyGrad;
    context.fillRect(0, 0, width, height);

    const random = createRandom(2026);
    if (!paints.isDay) {
      const moonGlow = softGlow(paints.star, 0.19);
      const moonX = width * 0.82;
      const moonY = height * 0.25;
      context.drawImage(moonGlow, moonX - 330 * u, moonY - 330 * u, 660 * u, 660 * u);

      const starCount = Math.round(clamp((width * platformTop) / 4500, 130, 410));
      for (let i = 0; i < starCount; i += 1) {
        const sx = random() * width;
        const sy = random() * platformTop * 0.72;
        const size = (0.55 + random() ** 3 * 1.9) * Math.max(0.65, u);
        const fade = 1 - between(0.4, 0.9, sy / platformTop);
        context.fillStyle = paints.star((0.24 + random() * 0.72) * fade);
        context.beginPath();
        context.arc(sx, sy, size, 0, TAU);
        context.fill();
      }
    } else {
      const puff = softGlow(paints.pale, 0.52);
      for (let i = 0; i < 8; i += 1) {
        const cx = random() * width;
        const cy = height * (0.14 + random() * 0.32);
        const cw = (280 + random() * 440) * u;
        const ch = (44 + random() * 54) * u;
        context.globalAlpha = 0.4;
        context.drawImage(puff, cx - cw / 2, cy - ch / 2, cw, ch);
      }
      context.globalAlpha = 1;
    }

    const horizon = platformTop - 16 * u;

    // Paint an alpine ridge with smooth organic crests and two sculptural snow planes
    // (a moonlit/sunlit eastern snow face and a cool shaded western glacier face).
    const drawAlpineRange = ({
      baseY, amp, freqA, freqB, phase, topColor, baseColor, snowDepth, litAlpha, shadeAlpha,
    }) => {
      const steps = 96;
      const pts = [];
      let minY = height;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const x = t * width;
        const valley = 0.48 + 0.58 * Math.pow(Math.abs(t - 0.5) * 2, 1.15);
        // Smooth rounded harmonics instead of Math.abs cusps keep mountain ridges natural.
        const h1 = (0.5 + 0.5 * Math.sin(t * freqA + phase)) ** 1.35;
        const h2 = (0.5 + 0.5 * Math.cos(t * freqB + phase * 1.65)) ** 1.5;
        const h3 = 0.5 + 0.5 * Math.sin(t * (freqB * 2.1) + phase * 0.7);
        const y = baseY - (h1 * 0.62 + h2 * 0.28 + h3 * 0.1) * amp * valley;
        if (y < minY) minY = y;
        pts.push({ x, y });
      }

      const ridgeGrad = context.createLinearGradient(0, minY, 0, horizon + 40 * u);
      ridgeGrad.addColorStop(0, topColor);
      ridgeGrad.addColorStop(0.7, baseColor);
      ridgeGrad.addColorStop(1, baseColor);

      const ridgePath = new Path2D();
      ridgePath.moveTo(-4, height);
      ridgePath.lineTo(-4, pts[0].y);
      for (let i = 1; i < pts.length - 1; i += 1) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ridgePath.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ridgePath.lineTo(width + 4, pts[pts.length - 1].y);
      ridgePath.lineTo(width + 4, height);
      ridgePath.closePath();

      context.fillStyle = ridgeGrad;
      context.fill(ridgePath);

      // Clip snow planes to the mountain silhouette so snow follows every curve softly.
      context.save();
      context.clip(ridgePath);

      // Second snow plane (shaded alpine snow apron sweeping softly across the upper slopes).
      if (shadeAlpha > 0.01) {
        const shadePts = pts.map((p, idx) => {
          const wave = 0.65 + 0.35 * Math.sin(idx * 0.42 + phase * 2.1);
          return { x: p.x, y: p.y + snowDepth * (0.85 + 0.55 * wave) };
        });
        const shadeGrad = context.createLinearGradient(0, minY, 0, minY + snowDepth * 2.2);
        shadeGrad.addColorStop(0, paints.peakSnowShade);
        shadeGrad.addColorStop(1, 'rgb(0 0 0 / 0)');
        context.fillStyle = shadeGrad;
        context.globalAlpha = shadeAlpha;
        context.beginPath();
        context.moveTo(-4, minY - 20);
        context.lineTo(width + 4, minY - 20);
        for (let i = shadePts.length - 1; i >= 0; i -= 1) {
          context.lineTo(shadePts[i].x, shadePts[i].y);
        }
        context.closePath();
        context.fill();
      }

      // Primary lit snow plane hugging the eastern crest faces and sweeping into soft gullies.
      if (litAlpha > 0.01) {
        context.globalAlpha = litAlpha;
        for (let i = 3; i < pts.length - 3; i += 1) {
          if (pts[i].y <= pts[i - 1].y && pts[i].y <= pts[i + 1].y && pts[i].y <= pts[i - 2].y && pts[i].y <= pts[i + 2].y) {
            const crest = pts[i];
            const rightEnd = pts[Math.min(pts.length - 1, i + 10)];
            const leftEnd = pts[Math.max(0, i - 4)];
            const drop = snowDepth * (0.95 + random() * 0.45);
            const litGrad = context.createLinearGradient(crest.x, crest.y, rightEnd.x, crest.y + drop * 1.4);
            litGrad.addColorStop(0, paints.peakSnowLit);
            litGrad.addColorStop(0.75, paints.peakSnowLit);
            litGrad.addColorStop(1, 'rgb(0 0 0 / 0)');
            context.fillStyle = litGrad;
            context.beginPath();
            context.moveTo(leftEnd.x, leftEnd.y - 4);
            context.quadraticCurveTo(crest.x, crest.y - 6, rightEnd.x, rightEnd.y - 4);
            context.quadraticCurveTo(
              lerp(crest.x, rightEnd.x, 0.55), crest.y + drop * 1.12,
              crest.x + 12 * u, crest.y + drop * 0.72,
            );
            context.quadraticCurveTo(
              lerp(leftEnd.x, crest.x, 0.55), crest.y + drop * 0.46,
              leftEnd.x, leftEnd.y + drop * 0.25,
            );
            context.closePath();
            context.fill();
          }
        }
      }

      context.restore();
    };

    // Far snow-crowned alpine range.
    drawAlpineRange({
      baseY: horizon - 140 * u,
      amp: 295 * u,
      freqA: 8.6,
      freqB: 17.4,
      phase: 0.7,
      topColor: paints.peakFarTop,
      baseColor: paints.peakFarBase,
      snowDepth: 88 * u,
      litAlpha: paints.isDay ? 0.92 : 0.82,
      shadeAlpha: paints.isDay ? 0.78 : 0.68,
    });

    // Soft atmospheric valley mist separating the far snow peaks from the mid ridge.
    const mist1 = context.createLinearGradient(0, horizon - 310 * u, 0, horizon - 55 * u);
    mist1.addColorStop(0, 'rgb(0 0 0 / 0)');
    mist1.addColorStop(0.55, paints.valleyMist);
    mist1.addColorStop(1, 'rgb(0 0 0 / 0)');
    context.fillStyle = mist1;
    context.fillRect(0, horizon - 310 * u, width, 255 * u);

    // Mid alpine ridge with softer rounded shoulders and secondary shaded snow layer.
    drawAlpineRange({
      baseY: horizon - 72 * u,
      amp: 205 * u,
      freqA: 10.2,
      freqB: 21.0,
      phase: 2.35,
      topColor: paints.peakMidTop,
      baseColor: paints.peakMidBase,
      snowDepth: 62 * u,
      litAlpha: paints.isDay ? 0.72 : 0.55,
      shadeAlpha: paints.isDay ? 0.62 : 0.52,
    });

    // Near misty foothills framing the tree line.
    drawAlpineRange({
      baseY: horizon - 28 * u,
      amp: 118 * u,
      freqA: 7.4,
      freqB: 15.6,
      phase: 4.1,
      topColor: paints.peakNearTop,
      baseColor: paints.peakNearBase,
      snowDepth: 34 * u,
      litAlpha: paints.isDay ? 0.35 : 0.22,
      shadeAlpha: paints.isDay ? 0.38 : 0.28,
    });

    context.fillStyle = context.createPattern(paintGrain(paints), 'repeat');
    context.fillRect(0, 0, width, height);
  }

  function paintFirTree(context, x, footY, treeH, color, snowColor, snowShare, random) {
    const tiers = 7;
    const baseW = treeH * (0.28 + random() * 0.08);
    context.fillStyle = color;
    context.fillRect(x - treeH * 0.022, footY - treeH * 0.22, treeH * 0.044, treeH * 0.25);

    for (let t = 0; t < tiers; t += 1) {
      const share = t / (tiers - 1);
      const tipY = footY - treeH * (0.98 - share * 0.68);
      const bottomY = tipY + treeH * (0.18 + share * 0.085);
      const halfW = baseW * (0.2 + share * 0.8);
      const sway = (random() - 0.5) * halfW * 0.14;
      const notch = treeH * 0.022;

      context.beginPath();
      context.moveTo(x + sway, tipY);
      context.quadraticCurveTo(x + halfW * 0.46, lerp(tipY, bottomY, 0.52), x + halfW, bottomY);
      context.lineTo(x + halfW * 0.62, bottomY - notch * 0.8);
      context.lineTo(x + halfW * 0.36, bottomY + notch * 0.4);
      context.lineTo(x, bottomY - notch * 0.5);
      context.lineTo(x - halfW * 0.36, bottomY + notch * 0.4);
      context.lineTo(x - halfW * 0.62, bottomY - notch * 0.8);
      context.lineTo(x - halfW, bottomY);
      context.quadraticCurveTo(x - halfW * 0.46, lerp(tipY, bottomY, 0.52), x + sway, tipY);
      context.closePath();
      context.fillStyle = color;
      context.fill();

      if (snowShare > 0.05 && t < tiers - 1) {
        context.beginPath();
        context.moveTo(x + sway, tipY);
        context.quadraticCurveTo(x + halfW * 0.4, lerp(tipY, bottomY, 0.42), x + halfW * 0.78, lerp(tipY, bottomY, 0.68));
        context.quadraticCurveTo(x + halfW * 0.25, lerp(tipY, bottomY, 0.44), x, lerp(tipY, bottomY, 0.54));
        context.quadraticCurveTo(x - halfW * 0.25, lerp(tipY, bottomY, 0.44), x - halfW * 0.78, lerp(tipY, bottomY, 0.68));
        context.quadraticCurveTo(x - halfW * 0.4, lerp(tipY, bottomY, 0.42), x + sway, tipY);
        context.closePath();
        context.fillStyle = snowColor;
        context.globalAlpha = snowShare * (0.68 - share * 0.34);
        context.fill();
        context.globalAlpha = 1;
      }
    }
  }

  function paintFirsAndTracks(context, g, paints) {
    const { width, railY, platformTop, u } = g;
    const random = createRandom(412);

    const slopeGrad = context.createLinearGradient(0, railY - 95 * u, 0, railY + 20 * u);
    slopeGrad.addColorStop(0, paints.firBack);
    slopeGrad.addColorStop(1, paints.firFront);
    context.fillStyle = slopeGrad;
    context.fillRect(0, railY - 46 * u, width, 96 * u);

    const backStep = Math.max(36, 70 * u);
    for (let x = -20 * u; x < width + 40 * u; x += backStep * (0.72 + random() * 0.55)) {
      const away = Math.abs(x - g.centre) / (width * 0.5);
      const treeH = (135 + random() * 105 + away * 100) * u;
      paintFirTree(context, x, railY - 14 * u, treeH, paints.firBack, paints.firSnowBack, 0.55, random);
    }

    if (!g.isPortrait) {
      const hutX = width * 0.855;
      const hutBase = railY - 10 * u;
      const hutW = 68 * u;
      const hutH = 52 * u;
      context.fillStyle = paints.timberShade;
      context.fillRect(hutX, hutBase - hutH, hutW, hutH);
      context.fillStyle = paints.ironDark;
      context.beginPath();
      context.moveTo(hutX - 10 * u, hutBase - hutH + 3 * u);
      context.lineTo(hutX + hutW / 2, hutBase - hutH - 28 * u);
      context.lineTo(hutX + hutW + 10 * u, hutBase - hutH + 3 * u);
      context.closePath();
      context.fill();
      context.fillStyle = paints.snowCap;
      context.beginPath();
      context.moveTo(hutX - 9 * u, hutBase - hutH + 2 * u);
      context.quadraticCurveTo(hutX + hutW * 0.25, hutBase - hutH - 18 * u, hutX + hutW / 2, hutBase - hutH - 30 * u);
      context.quadraticCurveTo(hutX + hutW * 0.75, hutBase - hutH - 18 * u, hutX + hutW + 9 * u, hutBase - hutH + 2 * u);
      context.quadraticCurveTo(hutX + hutW / 2, hutBase - hutH - 19 * u, hutX - 9 * u, hutBase - hutH + 2 * u);
      context.fill();
      const hutGlow = softGlow(paints.amber, 0.58);
      context.drawImage(hutGlow, hutX + hutW * 0.2, hutBase - hutH * 0.85, hutW * 0.7, hutW * 0.7);
      context.fillStyle = paints.gold(0.92);
      context.fillRect(hutX + hutW * 0.36, hutBase - hutH * 0.62, hutW * 0.28, hutH * 0.28);
    }

    const frontStep = Math.max(46, 92 * u);
    for (let x = -30 * u; x < width + 50 * u; x += frontStep * (0.75 + random() * 0.6)) {
      const away = Math.abs(x - g.centre) / (width * 0.5);
      if (away < 0.36 && random() < 0.5) continue;
      const treeH = (165 + random() * 130 + away * 125) * u;
      paintFirTree(context, x, railY - 4 * u, treeH, paints.firFront, paints.firSnowFront, 0.7, random);
    }

    if (!g.isPortrait) {
      const sigX = width * 0.905;
      const sigBase = railY - 4 * u;
      const sigH = 198 * u;
      context.fillStyle = paints.ironDark;
      context.fillRect(sigX - 3.5 * u, sigBase - sigH, 7 * u, sigH);
      context.fillRect(sigX - 10 * u, sigBase - sigH * 0.94, 48 * u, 9 * u);
      context.fillStyle = paints.amber(0.88);
      context.beginPath();
      context.arc(sigX + 10 * u, sigBase - sigH * 0.86, 4.4 * u, 0, TAU);
      context.fill();
    }

    // Soft snow-banked ballast bed and timber sleepers.
    context.fillStyle = paints.snowShade;
    context.fillRect(0, railY - 12 * u, width, platformTop - railY + 24 * u);
    context.fillStyle = paints.timberShade;
    const sleeperStep = Math.max(18, 30 * u);
    for (let x = -10; x < width + sleeperStep; x += sleeperStep) {
      context.beginPath();
      context.moveTo(x, railY - 5 * u);
      context.lineTo(x + 11 * u, railY - 5 * u);
      context.lineTo(x + 15 * u, railY + 7 * u);
      context.lineTo(x - 3 * u, railY + 7 * u);
      context.closePath();
      context.fill();
    }

    for (const [offsetY, thick] of [[-4 * u, 2.4 * u], [3.5 * u, 3.2 * u]]) {
      context.fillStyle = paints.ironDark;
      context.fillRect(0, railY + offsetY, width, thick);
      context.fillStyle = paints.railSteel;
      context.fillRect(0, railY + offsetY, width, thick * 0.48);
    }
  }

  /* Prerendered heritage enamel steam locomotive + tender + three passenger carriages */

  function createTrainArt(g, paints, scale) {
    const h = g.trainHeight;
    const coachLen = h * 1.92;
    const coachGap = h * 0.08;
    const tenderLen = h * 0.98;
    const locoLen = h * 2.02;
    const coachCount = 3;
    const totalW = coachCount * (coachLen + coachGap) + tenderLen + coachGap * 0.6 + locoLen + h * 0.42;
    const totalH = h * 1.28;

    const baseCanvas = createCanvas(totalW * scale, totalH * scale);
    const litCanvas = createCanvas(totalW * scale, totalH * scale);
    const ctx = baseCanvas.getContext('2d');
    const lit = litCanvas.getContext('2d');
    ctx.scale(scale, scale);
    lit.scale(scale, scale);

    const floorY = totalH - h * 0.05;
    const wheelR = h * 0.138;
    const chassisY = floorY - wheelR * 1.5;
    const bodyTop = chassisY - h * 0.62;
    const bodyH = chassisY - bodyTop;

    const paintBrassFill = (context, x, y, w, bh) => {
      const grad = context.createLinearGradient(x, y, x, y + bh);
      grad.addColorStop(0, paints.trainTrimBright);
      grad.addColorStop(0.5, paints.trainTrim);
      grad.addColorStop(1, paints.trainTrimShade);
      return grad;
    };

    const drawBogieWheel = (wx, r) => {
      const wy = floorY - r;
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, TAU);
      ctx.fillStyle = paints.trainWheelHub;
      ctx.fill();
      ctx.strokeStyle = paints.railSteel;
      ctx.lineWidth = Math.max(1.6, r * 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wx, wy, r * 0.34, 0, TAU);
      ctx.fillStyle = paints.trainTrim;
      ctx.fill();
    };

    const drawCoach = (x, len) => {
      ctx.fillStyle = paints.ironDark;
      ctx.fillRect(x + len * 0.06, chassisY - h * 0.02, len * 0.88, h * 0.1);
      for (const wx of [x + len * 0.16, x + len * 0.28, x + len * 0.72, x + len * 0.84]) {
        drawBogieWheel(wx, wheelR * 0.76);
      }
      ctx.fillStyle = paints.ironDark;
      ctx.fillRect(x + len, chassisY - h * 0.05, coachGap + 4, h * 0.06);

      // Heritage wood-and-enamel alpine carriage body with glossy top highlight & brass lining.
      const coachGrad = ctx.createLinearGradient(0, bodyTop, 0, chassisY);
      coachGrad.addColorStop(0, paints.trainCoachHighlight);
      coachGrad.addColorStop(0.45, paints.trainCoach);
      coachGrad.addColorStop(1, paints.trainShade);
      ctx.fillStyle = coachGrad;
      ctx.beginPath();
      ctx.roundRect(x, bodyTop, len, bodyH, [h * 0.04, h * 0.04, 2, 2]);
      ctx.fill();
      ctx.strokeStyle = 'rgb(0 0 0 / 0.18)';
      ctx.lineWidth = 1;
      for (let px = x + len * 0.08; px < x + len * 0.94; px += len * 0.07) {
        ctx.beginPath();
        ctx.moveTo(px, bodyTop + h * 0.04);
        ctx.lineTo(px, chassisY - bodyH * 0.36);
        ctx.stroke();
      }
      ctx.fillStyle = paints.trainShade;
      ctx.fillRect(x, chassisY - bodyH * 0.33, len, bodyH * 0.33);
      ctx.fillStyle = paints.trainTrim;
      ctx.fillRect(x + len * 0.02, chassisY - bodyH * 0.35, len * 0.96, Math.max(1.8, h * 0.02));
      ctx.fillStyle = paints.trainTrimBright;
      ctx.fillRect(x + len * 0.02, bodyTop + h * 0.025, len * 0.96, Math.max(1.2, h * 0.012));

      // Clerestory arched roof with plump rounded snow cushion.
      ctx.fillStyle = paints.ironMid;
      ctx.beginPath();
      ctx.roundRect(x - h * 0.05, bodyTop - h * 0.09, len + h * 0.1, h * 0.1, h * 0.045);
      ctx.fill();
      ctx.fillStyle = paints.snowCap;
      ctx.beginPath();
      ctx.moveTo(x - h * 0.02, bodyTop - h * 0.085);
      ctx.bezierCurveTo(x + len * 0.18, bodyTop - h * 0.17, x + len * 0.38, bodyTop - h * 0.145, x + len * 0.54, bodyTop - h * 0.13);
      ctx.bezierCurveTo(x + len * 0.72, bodyTop - h * 0.175, x + len * 0.9, bodyTop - h * 0.15, x + len + h * 0.02, bodyTop - h * 0.085);
      ctx.quadraticCurveTo(x + len * 0.5, bodyTop - h * 0.055, x - h * 0.02, bodyTop - h * 0.085);
      ctx.closePath();
      ctx.fill();

      // Six arched passenger windows per carriage.
      const winCount = 6;
      const margin = len * 0.075;
      const span = len - margin * 2;
      const winStep = span / winCount;
      const winW = winStep * 0.68;
      const winH = bodyH * 0.45;
      const winY = bodyTop + bodyH * 0.13;
      const windowGlow = softGlow(paints.gold, 0.95);

      for (let w = 0; w < winCount; w += 1) {
        const wx = x + margin + w * winStep + (winStep - winW) / 2;
        const r = winW * 0.24;

        ctx.fillStyle = paints.ironDark;
        ctx.beginPath();
        ctx.roundRect(wx - 2, winY - 2, winW + 4, winH + 4, [r + 2, r + 2, 2, 2]);
        ctx.fill();
        ctx.fillStyle = paints.amber(0.28);
        ctx.beginPath();
        ctx.roundRect(wx, winY, winW, winH, [r, r, 1, 1]);
        ctx.fill();

        // Warm festive golden lit windows with rich spill halo on the lit overlay.
        lit.drawImage(windowGlow, wx - winW * 1.4, winY - winH * 1.0, winW * 3.8, winH * 3.2);
        const wGrad = lit.createLinearGradient(0, winY, 0, winY + winH);
        wGrad.addColorStop(0, paints.pale(1));
        wGrad.addColorStop(0.55, paints.gold(1));
        wGrad.addColorStop(1, paints.amber(0.98));
        lit.fillStyle = wGrad;
        lit.beginPath();
        lit.roundRect(wx, winY, winW, winH, [r, r, 1, 1]);
        lit.fill();
        lit.fillStyle = paints.ironDark;
        lit.fillRect(wx, winY + winH * 0.46, winW, Math.max(1.2, h * 0.012));
        lit.fillRect(wx + winW * 0.48, winY, Math.max(1.2, h * 0.012), winH);
      }
    };

    let cursorX = h * 0.08;
    for (let c = 0; c < coachCount; c += 1) {
      drawCoach(cursorX, coachLen);
      cursorX += coachLen + coachGap;
    }

    // Coal tender painted in readable heritage enamel with gold lining and rim highlight.
    const tenderX = cursorX;
    const tenderTop = chassisY - h * 0.45;
    const tenderGrad = ctx.createLinearGradient(0, tenderTop, 0, chassisY);
    tenderGrad.addColorStop(0, paints.trainHighlight);
    tenderGrad.addColorStop(0.35, paints.trainBody);
    tenderGrad.addColorStop(1, paints.trainShade);
    ctx.fillStyle = tenderGrad;
    ctx.beginPath();
    ctx.roundRect(tenderX, tenderTop, tenderLen, chassisY - tenderTop, [h * 0.03, h * 0.03, 2, 2]);
    ctx.fill();
    // Crisp top rim highlight and gold livery panel box on the tender.
    ctx.fillStyle = paints.trainRim;
    ctx.fillRect(tenderX + 2, tenderTop, tenderLen - 4, Math.max(1.8, h * 0.018));
    ctx.strokeStyle = paints.trainTrim;
    ctx.lineWidth = Math.max(1.5, h * 0.015);
    ctx.strokeRect(tenderX + tenderLen * 0.09, tenderTop + h * 0.075, tenderLen * 0.82, chassisY - tenderTop - h * 0.15);

    // Mound of coal dusted with a soft snow cap.
    ctx.fillStyle = paints.ironDark;
    ctx.beginPath();
    ctx.moveTo(tenderX + tenderLen * 0.08, tenderTop);
    ctx.quadraticCurveTo(tenderX + tenderLen * 0.5, tenderTop - h * 0.17, tenderX + tenderLen * 0.92, tenderTop);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = paints.snowCap;
    ctx.beginPath();
    ctx.moveTo(tenderX + tenderLen * 0.16, tenderTop - h * 0.02);
    ctx.quadraticCurveTo(tenderX + tenderLen * 0.5, tenderTop - h * 0.18, tenderX + tenderLen * 0.82, tenderTop - h * 0.02);
    ctx.quadraticCurveTo(tenderX + tenderLen * 0.5, tenderTop - h * 0.1, tenderX + tenderLen * 0.16, tenderTop - h * 0.02);
    ctx.fill();

    for (const wx of [tenderX + tenderLen * 0.25, tenderX + tenderLen * 0.75]) {
      drawBogieWheel(wx, wheelR * 0.82);
    }
    cursorX += tenderLen + coachGap * 0.6;

    // Heritage enamel steam locomotive: cab, glossy cylindrical boiler, brass dome & whistle,
    // flared chimney, illuminated wheels, cowcatcher, and brass headlamp.
    const locoX = cursorX;
    const cabW = locoLen * 0.34;
    const cabTop = bodyTop - h * 0.06;
    const boilerX = locoX + cabW;
    const boilerLen = locoLen * 0.58;
    const boilerTop = bodyTop + h * 0.1;
    const boilerH = chassisY - boilerTop - h * 0.05;

    // Cab painted in rich heritage enamel with brass lining and warm lit cab window.
    const cabGrad = ctx.createLinearGradient(locoX, cabTop, locoX, chassisY);
    cabGrad.addColorStop(0, paints.trainHighlight);
    cabGrad.addColorStop(0.35, paints.trainBody);
    cabGrad.addColorStop(1, paints.trainShade);
    ctx.fillStyle = cabGrad;
    ctx.fillRect(locoX, cabTop, cabW, chassisY - cabTop);
    ctx.strokeStyle = paints.trainTrim;
    ctx.lineWidth = Math.max(1.5, h * 0.015);
    ctx.strokeRect(locoX + cabW * 0.08, cabTop + h * 0.38, cabW * 0.84, chassisY - cabTop - h * 0.44);
    // Brass builder nameplate medallion on the cab side.
    ctx.fillStyle = paintBrassFill(ctx, locoX + cabW * 0.28, chassisY - h * 0.2, cabW * 0.44, h * 0.08);
    ctx.beginPath();
    ctx.roundRect(locoX + cabW * 0.28, chassisY - h * 0.2, cabW * 0.44, h * 0.08, h * 0.025);
    ctx.fill();

    // Cab roof & soft snow cushion.
    ctx.fillStyle = paints.ironMid;
    ctx.beginPath();
    ctx.roundRect(locoX - h * 0.08, cabTop - h * 0.07, cabW + h * 0.14, h * 0.085, h * 0.035);
    ctx.fill();
    ctx.fillStyle = paints.snowCap;
    ctx.beginPath();
    ctx.moveTo(locoX - h * 0.06, cabTop - h * 0.065);
    ctx.bezierCurveTo(locoX + cabW * 0.22, cabTop - h * 0.165, locoX + cabW * 0.72, cabTop - h * 0.155, locoX + cabW + h * 0.04, cabTop - h * 0.065);
    ctx.quadraticCurveTo(locoX + cabW * 0.48, cabTop - h * 0.04, locoX - h * 0.06, cabTop - h * 0.065);
    ctx.closePath();
    ctx.fill();

    // Warm firebox glow illuminating the undercarriage beneath the cab.
    const fireboxGlow = softGlow(paints.amber, 0.75);
    ctx.drawImage(fireboxGlow, locoX - h * 0.1, chassisY - h * 0.26, cabW + h * 0.4, h * 0.52);
    ctx.fillStyle = paints.firebox;
    ctx.fillRect(locoX + cabW * 0.15, chassisY - h * 0.085, cabW * 0.62, h * 0.055);

    const cabWinX = locoX + cabW * 0.2;
    const cabWinY = cabTop + h * 0.09;
    const cabWinW = cabW * 0.6;
    const cabWinH = h * 0.24;
    ctx.fillStyle = paints.ironDark;
    ctx.beginPath();
    ctx.roundRect(cabWinX - 2, cabWinY - 2, cabWinW + 4, cabWinH + 4, [h * 0.05, h * 0.05, 2, 2]);
    ctx.fill();
    ctx.fillStyle = paints.amber(0.56);
    ctx.beginPath();
    ctx.roundRect(cabWinX, cabWinY, cabWinW, cabWinH, [h * 0.04, h * 0.04, 2, 2]);
    ctx.fill();
    lit.drawImage(softGlow(paints.gold, 0.85), cabWinX - cabWinW * 0.7, cabWinY - cabWinH * 0.7, cabWinW * 2.4, cabWinH * 2.4);
    lit.fillStyle = paints.pale(1);
    lit.beginPath();
    lit.roundRect(cabWinX, cabWinY, cabWinW, cabWinH, [h * 0.04, h * 0.04, 2, 2]);
    lit.fill();

    // Cylindrical heritage enamel boiler with bright upper rim light and dark smokebox front.
    const smokeboxX = boilerX + boilerLen * 0.72;
    const boilerGrad = ctx.createLinearGradient(0, boilerTop, 0, boilerTop + boilerH);
    boilerGrad.addColorStop(0, paints.trainHighlight);
    boilerGrad.addColorStop(0.24, paints.trainBody);
    boilerGrad.addColorStop(0.75, paints.trainShade);
    boilerGrad.addColorStop(1, paints.ironDark);
    ctx.fillStyle = boilerGrad;
    ctx.beginPath();
    ctx.roundRect(boilerX - 2, boilerTop, boilerLen, boilerH, [0, h * 0.07, h * 0.04, 0]);
    ctx.fill();

    // Contrasting polished gunmetal smokebox at the front of the boiler.
    const smokeGrad = ctx.createLinearGradient(0, boilerTop, 0, boilerTop + boilerH);
    smokeGrad.addColorStop(0, paints.ironHighlight);
    smokeGrad.addColorStop(0.28, paints.ironMid);
    smokeGrad.addColorStop(1, paints.ironDark);
    ctx.fillStyle = smokeGrad;
    ctx.beginPath();
    ctx.roundRect(smokeboxX, boilerTop, boilerLen * 0.28, boilerH, [0, h * 0.07, h * 0.04, 0]);
    ctx.fill();

    // Crisp specular rim of light along the entire upper contour of the boiler.
    ctx.fillStyle = paints.trainRim;
    ctx.fillRect(boilerX, boilerTop + 1, boilerLen * 0.94, Math.max(2, h * 0.024));

    // Gleaming brass steam dome, brass whistle turret, sand dome, boiler bands, and handrail.
    ctx.fillStyle = paintBrassFill(ctx, boilerX + boilerLen * 0.2, boilerTop - h * 0.13, h * 0.24, h * 0.16);
    ctx.beginPath();
    ctx.arc(boilerX + boilerLen * 0.31, boilerTop + h * 0.02, h * 0.125, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = paints.trainRim;
    ctx.lineWidth = Math.max(1.2, h * 0.012);
    ctx.beginPath();
    ctx.arc(boilerX + boilerLen * 0.31, boilerTop + h * 0.02, h * 0.118, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Brass steam whistle beside the dome.
    ctx.fillStyle = paints.trainTrimBright;
    ctx.fillRect(boilerX + boilerLen * 0.12, boilerTop - h * 0.1, Math.max(2.5, h * 0.026), h * 0.11);

    // Enamel sand dome with brass cap rim.
    ctx.fillStyle = paints.trainHighlight;
    ctx.beginPath();
    ctx.arc(boilerX + boilerLen * 0.56, boilerTop + h * 0.02, h * 0.088, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = paints.trainTrim;
    ctx.fillRect(boilerX + boilerLen * 0.56 - h * 0.09, boilerTop - h * 0.005, h * 0.18, Math.max(2, h * 0.022));

    // Gleaming brass boiler straps and horizontal handrail.
    for (const share of [0.16, 0.44, 0.72]) {
      ctx.fillStyle = paintBrassFill(ctx, boilerX + boilerLen * share, boilerTop, Math.max(2.5, h * 0.024), boilerH);
      ctx.fillRect(boilerX + boilerLen * share, boilerTop, Math.max(2.5, h * 0.024), boilerH);
    }
    ctx.fillStyle = paints.trainTrimBright;
    ctx.fillRect(boilerX, boilerTop + boilerH * 0.32, boilerLen * 0.92, Math.max(1.8, h * 0.018));

    // Flared vintage mountain chimney with metallic body shading and brass crown ring.
    const stackX = boilerX + boilerLen * 0.84;
    const stackTop = cabTop - h * 0.14;
    const stackGrad = ctx.createLinearGradient(stackX - h * 0.09, 0, stackX + h * 0.09, 0);
    stackGrad.addColorStop(0, paints.ironDark);
    stackGrad.addColorStop(0.38, paints.ironHighlight);
    stackGrad.addColorStop(0.75, paints.ironMid);
    stackGrad.addColorStop(1, paints.ironDark);
    ctx.fillStyle = stackGrad;
    ctx.beginPath();
    ctx.moveTo(stackX - h * 0.06, boilerTop + h * 0.03);
    ctx.lineTo(stackX - h * 0.044, stackTop + h * 0.065);
    ctx.lineTo(stackX - h * 0.105, stackTop);
    ctx.lineTo(stackX + h * 0.105, stackTop);
    ctx.lineTo(stackX + h * 0.044, stackTop + h * 0.065);
    ctx.lineTo(stackX + h * 0.06, boilerTop + h * 0.03);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = paintBrassFill(ctx, stackX - h * 0.105, stackTop, h * 0.21, h * 0.038);
    ctx.fillRect(stackX - h * 0.105, stackTop, h * 0.21, h * 0.038);

    // Running board with bright brass trim, steam piston cylinder, and slatted cowcatcher.
    const noseX = boilerX + boilerLen;
    ctx.fillStyle = paints.trainShade;
    ctx.fillRect(locoX, chassisY - h * 0.085, noseX - locoX + h * 0.09, h * 0.1);
    ctx.fillStyle = paints.trainTrim;
    ctx.fillRect(locoX, chassisY - h * 0.088, noseX - locoX + h * 0.09, Math.max(2, h * 0.02));
    // Steam cylinder housing near front wheel.
    ctx.fillStyle = paints.ironMid;
    ctx.beginPath();
    ctx.roundRect(noseX - h * 0.28, chassisY - h * 0.04, h * 0.24, h * 0.16, h * 0.03);
    ctx.fill();
    ctx.strokeStyle = paints.trainTrim;
    ctx.lineWidth = Math.max(1.2, h * 0.012);
    ctx.stroke();

    // Slatted iron cowcatcher catching rim light.
    ctx.fillStyle = paints.ironDark;
    ctx.beginPath();
    ctx.moveTo(noseX + h * 0.02, chassisY - h * 0.06);
    ctx.lineTo(noseX + h * 0.27, floorY - h * 0.02);
    ctx.lineTo(noseX - h * 0.02, floorY - h * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = paints.trainRim;
    ctx.lineWidth = Math.max(1.4, h * 0.014);
    for (let b = 0; b < 4; b += 1) {
      const s = b / 3;
      ctx.beginPath();
      ctx.moveTo(noseX + h * 0.01, chassisY - h * 0.04 + s * h * 0.16);
      ctx.lineTo(noseX + h * (0.07 + s * 0.18), floorY - h * 0.02);
      ctx.stroke();
    }

    // Brass headlamp housing with luminous lens.
    const lampX = noseX + h * 0.02;
    const lampY = boilerTop + h * 0.04;
    ctx.fillStyle = paintBrassFill(ctx, lampX - h * 0.07, lampY - h * 0.055, h * 0.11, h * 0.12);
    ctx.beginPath();
    ctx.roundRect(lampX - h * 0.07, lampY - h * 0.055, h * 0.11, h * 0.12, h * 0.02);
    ctx.fill();
    ctx.fillStyle = paints.pale(1);
    ctx.beginPath();
    ctx.ellipse(lampX + h * 0.042, lampY + h * 0.005, h * 0.03, h * 0.052, 0, 0, TAU);
    ctx.fill();

    // Warm golden rim glow overlay on the whole locomotive & carriages when the station lights up!
    lit.fillStyle = paints.gold(0.28);
    lit.fillRect(boilerX, boilerTop, boilerLen * 0.95, boilerH * 0.24);
    lit.fillRect(locoX, cabTop, cabW, h * 0.08);
    lit.fillRect(tenderX, tenderTop, tenderLen, h * 0.07);

    const driveWheels = [
      { x: boilerX + boilerLen * 0.14, y: floorY - wheelR * 1.16, r: wheelR * 1.16 },
      { x: boilerX + boilerLen * 0.44, y: floorY - wheelR * 1.16, r: wheelR * 1.16 },
      { x: boilerX + boilerLen * 0.74, y: floorY - wheelR * 0.86, r: wheelR * 0.86 },
    ];

    return {
      base: baseCanvas,
      lit: litCanvas,
      width: totalW,
      height: totalH,
      floorOffset: floorY,
      stack: { x: stackX, y: stackTop },
      cylinder: { x: noseX - h * 0.16, y: chassisY + h * 0.08 },
      headlamp: { x: lampX + h * 0.042, y: lampY + h * 0.005 },
      driveWheels,
    };
  }

  /* Static station architecture: rounded snowdrifts on canopy & platform, symmetric lanterns, columns, board cabinet */

  function paintScrollBracket(context, x, y, w, h, flip, color, lineW) {
    context.save();
    context.translate(x, y);
    if (flip) context.scale(-1, 1);
    context.strokeStyle = color;
    context.lineWidth = lineW;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(0, h);
    context.quadraticCurveTo(0, 0, w, 0);
    context.moveTo(w * 0.16, h * 0.64);
    context.bezierCurveTo(w * 0.18, h * 0.24, w * 0.56, h * 0.18, w * 0.64, h * 0.42);
    context.bezierCurveTo(w * 0.68, h * 0.56, w * 0.46, h * 0.6, w * 0.42, h * 0.44);
    context.moveTo(w * 0.36, h * 0.18);
    context.arc(w * 0.24, h * 0.18, Math.min(w, h) * 0.12, 0, TAU);
    context.stroke();
    context.restore();
  }

  function paintLanternFixture(context, { x, y, size }, paints) {
    const s = size;
    context.strokeStyle = paints.ironDark;
    context.lineWidth = Math.max(1.8, s * 0.12);
    context.beginPath();
    context.moveTo(x, y - s * 1.85);
    context.lineTo(x, y - s * 0.72);
    context.stroke();

    context.fillStyle = paints.ironDark;
    context.beginPath();
    context.moveTo(x, y - s * 0.84);
    context.lineTo(x + s * 0.64, y - s * 0.34);
    context.lineTo(x - s * 0.64, y - s * 0.34);
    context.closePath();
    context.fill();

    // Soft rounded snow puff resting on the lantern hood.
    context.fillStyle = paints.snowCap;
    context.beginPath();
    context.moveTo(x - s * 0.52, y - s * 0.42);
    context.bezierCurveTo(x - s * 0.32, y - s * 0.86, x + s * 0.32, y - s * 0.86, x + s * 0.52, y - s * 0.42);
    context.quadraticCurveTo(x, y - s * 0.54, x - s * 0.52, y - s * 0.42);
    context.fill();

    context.fillStyle = paints.amber(0.5);
    context.beginPath();
    context.moveTo(x - s * 0.44, y - s * 0.34);
    context.lineTo(x + s * 0.44, y - s * 0.34);
    context.lineTo(x + s * 0.32, y + s * 0.56);
    context.lineTo(x - s * 0.32, y + s * 0.56);
    context.closePath();
    context.fill();

    context.strokeStyle = paints.ironDark;
    context.lineWidth = Math.max(1.5, s * 0.1);
    context.stroke();
    context.beginPath();
    context.moveTo(x, y - s * 0.34);
    context.lineTo(x, y + s * 0.56);
    context.moveTo(x - s * 0.38, y + s * 0.56);
    context.lineTo(x + s * 0.38, y + s * 0.56);
    context.moveTo(x, y + s * 0.56);
    context.lineTo(x, y + s * 0.84);
    context.stroke();
  }

  function paintClockDial(context, { x, y, radius, isSide }, g, paints) {
    context.strokeStyle = paints.ironDark;
    context.lineWidth = Math.max(2.5, radius * 0.11);
    context.beginPath();
    context.moveTo(x, g.canopyBeam - 4);
    context.lineTo(x, y - radius);
    if (!isSide) {
      context.moveTo(x - radius * 1.9, g.canopyBeam + 2);
      context.quadraticCurveTo(x - radius * 1.45, y + radius * 0.35, x - radius * 1.05, y);
      context.moveTo(x + radius * 1.9, g.canopyBeam + 2);
      context.quadraticCurveTo(x + radius * 1.45, y + radius * 0.35, x + radius * 1.05, y);
    } else {
      // Ornamental wrought-iron crown arch suspending the station clock cleanly from the canopy.
      context.moveTo(x - radius * 1.35, g.canopyBeam + 2);
      context.quadraticCurveTo(x - radius * 1.15, y - radius * 0.55, x - radius * 0.65, y - radius * 0.85);
      context.moveTo(x + radius * 1.35, g.canopyBeam + 2);
      context.quadraticCurveTo(x + radius * 1.15, y - radius * 0.55, x + radius * 0.65, y - radius * 0.85);
    }
    context.stroke();

    context.beginPath();
    context.arc(x, y, radius * 1.12, 0, TAU);
    context.fillStyle = paints.ironDark;
    context.fill();
    context.beginPath();
    context.arc(x, y, radius * 1.02, 0, TAU);
    context.fillStyle = paints.brass(0.95);
    context.fill();
    context.beginPath();
    context.arc(x, y, radius * 0.92, 0, TAU);
    context.fillStyle = paints.clockFace;
    context.fill();

    const dialShade = context.createRadialGradient(x, y, radius * 0.45, x, y, radius * 0.92);
    dialShade.addColorStop(0, 'rgb(0 0 0 / 0)');
    dialShade.addColorStop(1, 'rgb(0 0 0 / 0.16)');
    context.fillStyle = dialShade;
    context.fill();

    context.strokeStyle = paints.clockInk;
    context.lineCap = 'round';
    for (let i = 0; i < 60; i += 1) {
      const isHour = i % 5 === 0;
      const isQuarter = i % 15 === 0;
      if (!isHour && radius < 26) continue;
      const angle = (i / 60) * TAU - HALF_PI;
      const inner = radius * (isQuarter ? 0.64 : isHour ? 0.72 : 0.8);
      const outer = radius * 0.86;
      context.lineWidth = Math.max(1, radius * (isQuarter ? 0.068 : isHour ? 0.044 : 0.018));
      context.beginPath();
      context.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      context.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
      context.stroke();
    }
  }

  // Organic pillowy snow bank composed of overlapping smooth Bezier cushions and soft drifts.
  function paintSnowBlanket(context, width, baseY, maxThickness, seed, capColor, shadeColor, u) {
    const random = createRandom(seed);
    const segments = 24;
    const topPts = [];
    const botPts = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const x = -12 + t * (width + 24);
      const bump = 0.42 + 0.36 * Math.sin(t * 15.2 + seed) ** 2 + 0.22 * Math.cos(t * 31.4 + seed * 1.7) ** 2;
      topPts.push({ x, y: baseY - maxThickness * bump });
      botPts.push({ x, y: baseY + maxThickness * (0.28 + 0.24 * Math.sin(t * 19.3 + seed * 0.6) ** 2) });
    }

    // Soft cool-shaded snow underside.
    context.beginPath();
    traceSmoothCurve(context, topPts);
    for (let i = botPts.length - 1; i >= 0; i -= 1) {
      const prev = botPts[Math.max(0, i - 1)];
      const curr = botPts[i];
      context.quadraticCurveTo(curr.x, curr.y + 4 * u, (curr.x + prev.x) * 0.5, (curr.y + prev.y) * 0.5 + 4 * u);
    }
    context.closePath();
    context.fillStyle = shadeColor;
    context.fill();

    // Plump bright snow crest on top.
    context.beginPath();
    traceSmoothCurve(context, topPts);
    for (let i = botPts.length - 1; i >= 0; i -= 1) {
      const prev = botPts[Math.max(0, i - 1)];
      const curr = botPts[i];
      context.quadraticCurveTo(curr.x, curr.y - 2 * u, (curr.x + prev.x) * 0.5, (curr.y + prev.y) * 0.5 - 2 * u);
    }
    context.closePath();
    context.fillStyle = capColor;
    context.fill();

    // Small rounded wind-sculpted secondary snowdrifts.
    for (let d = 0; d < 11; d += 1) {
      const dx = (0.04 + (d / 10) * 0.92 + (random() - 0.5) * 0.04) * width;
      const dw = (48 + random() * 88) * u;
      const dh = (7 + random() * 11) * u;
      const dy = baseY + (random() - 0.35) * maxThickness * 0.35;
      context.beginPath();
      context.ellipse(dx, dy, dw, dh, 0, 0, TAU);
      context.fillStyle = capColor;
      context.fill();
    }
  }

  function paintStationArchitecture(context, g, paints) {
    const {
      width, height, u, canopyTop, canopyBeam, platformTop,
      leftColX, rightColX, columnWidth, board, button,
    } = g;
    const random = createRandom(773);

    // 1. Snowy stone station platform with soft rounded snowdrifts (no hard straight curb bars).
    const platH = height - platformTop;
    const platGrad = context.createLinearGradient(0, platformTop, 0, height);
    platGrad.addColorStop(0, paints.stoneTop);
    platGrad.addColorStop(0.24, paints.stoneFace);
    platGrad.addColorStop(1, paints.ironDark);
    context.fillStyle = platGrad;
    context.fillRect(0, platformTop, width, platH);

    context.strokeStyle = paints.stoneJoint;
    context.lineWidth = Math.max(1, 1.8 * u);
    const curbH = clamp(platH * 0.11, 10, 22);
    context.beginPath();
    context.moveTo(0, platformTop + curbH);
    context.lineTo(width, platformTop + curbH);
    context.moveTo(0, platformTop + platH * 0.52);
    context.lineTo(width, platformTop + platH * 0.52);
    const slabStep = Math.max(64, 138 * u);
    for (let x = -slabStep; x < width + slabStep; x += slabStep) {
      const lean = (x - g.centre) * 0.22;
      context.moveTo(x, platformTop + curbH);
      context.lineTo(x + lean, height);
    }
    context.stroke();

    // Soft pillowy snow blanket and rounded wind-blown drifts along the platform edge.
    paintSnowBlanket(context, width, platformTop + 4 * u, 16 * u, 307, paints.snowCap, paints.snowShade, u);

    // Additional soft rounded snow drifts nestled along the left and right platform wings.
    const drawSoftDrift = (cx, cy, rx, ry) => {
      context.beginPath();
      context.ellipse(cx, cy + ry * 0.18, rx * 1.04, ry * 0.95, 0, 0, TAU);
      context.fillStyle = paints.snowShade;
      context.fill();
      context.beginPath();
      context.ellipse(cx, cy, rx, ry, 0, 0, TAU);
      context.fillStyle = paints.snowCap;
      context.fill();
    };
    drawSoftDrift(width * 0.08, platformTop + 14 * u, 155 * u, 22 * u);
    drawSoftDrift(width * 0.92, platformTop + 14 * u, 155 * u, 22 * u);
    drawSoftDrift(width * 0.26, platformTop + 12 * u, 95 * u, 12 * u);
    drawSoftDrift(width * 0.74, platformTop + 12 * u, 95 * u, 12 * u);

    // Cast-iron signal pedestal housing framing the riveted brass signal plate (#spin).
    const pedPadX = clamp(button.width * 0.09, 12, 26);
    const pedPadY = clamp(button.height * 0.16, 10, 18);
    const pedX = button.left - pedPadX;
    const pedY = button.top - pedPadY;
    const pedW = button.width + pedPadX * 2;
    const pedH = height - pedY + 8;
    context.fillStyle = paints.ironDark;
    context.beginPath();
    context.roundRect(pedX, pedY, pedW, pedH, [14, 14, 0, 0]);
    context.fill();
    context.strokeStyle = paints.brass(0.55);
    context.lineWidth = Math.max(1.5, 2.2 * u);
    context.beginPath();
    context.roundRect(pedX + 5, pedY + 5, pedW - 10, pedH - 5, [10, 10, 0, 0]);
    context.stroke();

    // 2. Wrought-iron station columns & scrolled arch brackets.
    const drawColumn = (cx, isRight) => {
      const colTop = canopyBeam - 4;
      const colFoot = platformTop + curbH * 1.45;
      const colGrad = context.createLinearGradient(cx - columnWidth / 2, 0, cx + columnWidth / 2, 0);
      colGrad.addColorStop(0, paints.ironDark);
      colGrad.addColorStop(0.35, paints.ironMid);
      colGrad.addColorStop(0.55, paints.ironHighlight);
      colGrad.addColorStop(1, paints.ironDark);
      context.fillStyle = colGrad;
      context.fillRect(cx - columnWidth / 2, colTop, columnWidth, colFoot - colTop);

      context.fillStyle = paints.ironDark;
      context.fillRect(cx - columnWidth * 0.95, colFoot - 22 * u, columnWidth * 1.9, 26 * u);
      context.fillStyle = paints.ironMid;
      context.fillRect(cx - columnWidth * 0.72, colFoot - 42 * u, columnWidth * 1.44, 22 * u);
      // Small soft snow drift banked around the foot of each column.
      drawSoftDrift(cx, colFoot + 2 * u, columnWidth * 1.5, 9 * u);

      context.fillStyle = paints.ironDark;
      context.fillRect(cx - columnWidth * 0.88, colTop, columnWidth * 1.76, 18 * u);
      context.fillStyle = paints.brass(0.7);
      context.fillRect(cx - columnWidth * 0.7, colTop + 18 * u, columnWidth * 1.4, 4 * u);

      const bracketW = clamp(width * (g.isPortrait ? 0.16 : 0.115), 54, 220);
      const bracketH = clamp(height * 0.145, 76, 165);
      const anchorX = isRight ? cx - columnWidth * 0.5 : cx + columnWidth * 0.5;
      paintScrollBracket(context, anchorX, canopyBeam, bracketW, bracketH, isRight, paints.ironDark, Math.max(2.4, 4.4 * u));
      paintScrollBracket(context, anchorX, canopyBeam, bracketW, bracketH, isRight, paints.ironHighlight, Math.max(1, 1.3 * u));
    };
    drawColumn(leftColX, false);
    drawColumn(rightColX, true);

    // 3. Snow-laden mountain station canopy roof & rounded Victorian valance arches.
    const beamH = canopyBeam - canopyTop;
    context.fillStyle = paints.timberShade;
    context.fillRect(0, canopyTop + beamH * 0.34, width, beamH * 0.66);
    context.fillStyle = paints.timber;
    context.fillRect(0, canopyTop + beamH * 0.46, width, beamH * 0.24);
    context.fillStyle = paints.brass(0.48);
    context.fillRect(0, canopyTop + beamH * 0.78, width, Math.max(1.2, 2 * u));
    context.fillStyle = paints.ironDark;
    context.fillRect(0, canopyBeam - 4 * u, width, 6 * u);

    const scallopW = clamp(width * 0.024, 18, 42);
    const scallopH = clamp(beamH * 0.34, 8, 16);
    context.fillStyle = paints.ironDark;
    context.beginPath();
    context.moveTo(0, canopyBeam);
    for (let x = 0; x < width + scallopW; x += scallopW) {
      context.quadraticCurveTo(x + scallopW * 0.5, canopyBeam + scallopH * 1.35, x + scallopW, canopyBeam);
    }
    context.lineTo(width, canopyBeam - 2);
    context.lineTo(0, canopyBeam - 2);
    context.closePath();
    context.fill();

    // Soft pillowy rounded snow cushions drifting along the station roof ridge.
    paintSnowBlanket(context, width, canopyTop + beamH * 0.36, beamH * 0.44, 521, paints.snowCap, paints.snowShade, u);

    // Translucent tapered icicles hanging along the eaves.
    context.fillStyle = paints.snowCap;
    context.globalAlpha = 0.48;
    for (let x = 24 * u; x < width - 24 * u; x += (34 + random() * 58) * u) {
      if (Math.abs(x - g.centre) < board.width * 0.46 && random() < 0.55) continue;
      const icicleH = (11 + random() * 20) * u;
      const icicleW = (1.8 + random() * 2.1) * u;
      context.beginPath();
      context.moveTo(x - icicleW, canopyBeam + scallopH * 0.55);
      context.lineTo(x + icicleW, canopyBeam + scallopH * 0.55);
      context.lineTo(x, canopyBeam + scallopH * 0.55 + icicleH);
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;

    // 4. Round vintage station clock dial & symmetrically matched hanging lanterns.
    paintClockDial(context, g.clock, g, paints);
    for (const lantern of g.lanterns) paintLanternFixture(context, lantern, paints);

    // 5. Mechanical split-flap board outer cabinet & twin iron hanger rods.
    const rodInset = Math.min(board.width * 0.16, 130 * u);
    for (const rx of [board.left + rodInset, board.left + board.width - rodInset]) {
      context.fillStyle = paints.ironDark;
      context.fillRect(rx - 4 * u, canopyBeam, 8 * u, board.top - canopyBeam + 8 * u);
      context.fillStyle = paints.ironHighlight;
      context.fillRect(rx - 1.5 * u, canopyBeam, 2.5 * u, board.top - canopyBeam + 6 * u);
      context.fillStyle = paints.brass(0.88);
      context.fillRect(rx - 11 * u, board.top - 7 * u, 22 * u, 9 * u);
    }

    context.save();
    context.shadowColor = 'rgb(0 0 0 / 0.62)';
    context.shadowBlur = 32 * u;
    context.shadowOffsetY = 14 * u;
    context.fillStyle = paints.ironDark;
    context.beginPath();
    context.roundRect(board.left, board.top, board.width, board.height, clamp(14 * u, 8, 20));
    context.fill();
    context.restore();

    const frameGrad = context.createLinearGradient(0, board.top, 0, board.bottom);
    frameGrad.addColorStop(0, paints.ironMid);
    frameGrad.addColorStop(0.12, paints.ironDark);
    frameGrad.addColorStop(0.88, paints.ironDark);
    frameGrad.addColorStop(1, paints.ironMid);
    context.fillStyle = frameGrad;
    context.beginPath();
    context.roundRect(board.left, board.top, board.width, board.height, clamp(14 * u, 8, 20));
    context.fill();

    context.strokeStyle = paints.brass(0.72);
    context.lineWidth = Math.max(1.4, 2.4 * u);
    context.beginPath();
    context.roundRect(
      board.left + 6 * u, board.top + 6 * u,
      board.width - 12 * u, board.height - 12 * u,
      clamp(10 * u, 5, 14),
    );
    context.stroke();

    context.fillStyle = paints.brass(0.28);
    context.fillRect(board.left + 22 * u, board.top + 2 * u, board.width - 44 * u, Math.max(1.5, 2.5 * u));

    context.fillStyle = paints.brass(0.8);
    const rivetR = Math.max(1.5, 3 * u);
    const rivetPositions = [board.left + 16 * u, board.left + board.width - 16 * u];
    for (let i = 1; i < board.count; i += 1) {
      rivetPositions.push(board.left + board.padX + i * (g.flap.width + board.gap) - board.gap / 2);
    }
    for (const rx of rivetPositions) {
      for (const ry of [board.top + 14 * u, board.bottom - 14 * u]) {
        context.beginPath();
        context.arc(rx, ry, rivetR, 0, TAU);
        context.fill();
      }
    }

    for (let i = 0; i < board.count; i += 1) {
      const fx = board.left + board.padX + i * (g.flap.width + board.gap);
      const fy = board.top + board.padY;
      context.fillStyle = 'rgb(0 0 0 / 0.78)';
      context.beginPath();
      context.roundRect(fx - 4 * u, fy - 4 * u, g.flap.width + 8 * u, g.flap.height + 8 * u, clamp(8 * u, 4, 12));
      context.fill();
    }
  }

  /* Prerendered split-flap digit halves (0..9) for crisp <0.5ms per-frame folding */

  function createFlapHalves(g, paints, scale) {
    const { width, height, digitHeight, digitBase, figures } = g.flap;
    const halfH = height / 2;
    const pw = Math.max(1, Math.round(width * scale));
    const ph = Math.max(1, Math.round(height * scale));
    const halfPh = Math.max(1, Math.round(halfH * scale));
    const radius = clamp(width * 0.055, 5, 16);

    const topHalves = [];
    const bottomHalves = [];

    for (let digit = 0; digit < 10; digit += 1) {
      const full = createCanvas(pw, ph);
      const ctx = full.getContext('2d');
      ctx.scale(scale, scale);

      const cardGrad = ctx.createLinearGradient(0, 0, 0, height);
      cardGrad.addColorStop(0, paints.cardTop);
      cardGrad.addColorStop(0.49, paints.cardBottom);
      cardGrad.addColorStop(0.51, paints.cardTop);
      cardGrad.addColorStop(1, paints.cardBottom);
      ctx.fillStyle = cardGrad;
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, radius);
      ctx.fill();

      const sheen = ctx.createLinearGradient(0, 0, 0, halfH);
      sheen.addColorStop(0, 'rgb(255 255 255 / 0.06)');
      sheen.addColorStop(1, 'rgb(255 255 255 / 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, width, halfH);

      ctx.strokeStyle = paints.cardRim;
      ctx.lineWidth = Math.max(1, width * 0.012);
      ctx.beginPath();
      ctx.roundRect(1, 1, width - 2, height - 2, radius - 1);
      ctx.stroke();

      ctx.save();
      ctx.translate(0, Math.max(1.5, height * 0.008));
      drawDigit(ctx, digit, { width, digitHeight, digitBase, figures }, paints.digitShadow);
      ctx.restore();
      drawDigit(ctx, digit, { width, digitHeight, digitBase, figures }, paints.digitInk);

      const topC = createCanvas(pw, halfPh);
      topC.getContext('2d').drawImage(full, 0, 0, pw, halfPh, 0, 0, pw, halfPh);
      const botC = createCanvas(pw, ph - halfPh);
      botC.getContext('2d').drawImage(full, 0, halfPh, pw, ph - halfPh, 0, 0, pw, ph - halfPh);

      topHalves.push(topC);
      bottomHalves.push(botC);
    }

    return { topHalves, bottomHalves };
  }

  /* Mechanical split-flap folding physics */

  function flapAngle(blend, speed, isLastAlone) {
    const u = unit(blend);
    const hangStrength = isLastAlone ? clamp(1 - speed / 4.4, 0, 1) : clamp(1 - speed / 2.2, 0, 0.45);
    if (hangStrength <= 0.01) return Math.PI * easeInOut(u);

    let slowTheta;
    if (u < 0.4) {
      slowTheta = lerp(0, Math.PI * 0.4, easeOut(u / 0.4));
    } else if (u < 0.78) {
      const hold = (u - 0.4) / 0.38;
      slowTheta = lerp(Math.PI * 0.4, Math.PI * 0.494, hold) + Math.sin(hold * Math.PI * 3) * 0.016;
    } else {
      const drop = (u - 0.78) / 0.22;
      slowTheta = lerp(Math.PI * 0.494, Math.PI, drop * drop * (2.2 - 1.2 * drop));
    }
    return lerp(Math.PI * easeInOut(u), slowTheta, hangStrength);
  }

  function drawSplitFlapModule(context, flaps, x, y, w, h, state, paints, goldLight = 0) {
    const halfH = h / 2;
    const midY = y + halfH;
    const edgeThick = clamp(h * 0.018, 2.2, 6.2);
    const radius = clamp(w * 0.055, 5, 16);

    if (state.isCalm) {
      context.drawImage(flaps.topHalves[state.figure], x, y, w, halfH);
      context.drawImage(flaps.bottomHalves[state.figure], x, midY, w, halfH);
      if (state.calmNext !== null && state.calmFade > 0.005) {
        context.save();
        context.globalAlpha = state.calmFade;
        context.drawImage(flaps.topHalves[state.calmNext], x, y, w, halfH);
        context.drawImage(flaps.bottomHalves[state.calmNext], x, midY, w, halfH);
        context.restore();
      }
    } else if (state.theta <= 0.005) {
      context.drawImage(flaps.topHalves[state.figure], x, y, w, halfH);
      if (state.bounce > 0.01) {
        context.fillStyle = 'rgb(0 0 0 / 0.58)';
        context.fillRect(x, midY, w, halfH);
        const bounceH = halfH * Math.cos(state.bounce);
        context.drawImage(flaps.bottomHalves[state.figure], x, midY, w, bounceH);
        context.fillStyle = paints.cardEdge;
        context.fillRect(x + 2, midY + bounceH, w - 4, Math.max(1.8, edgeThick * Math.sin(state.bounce) * 1.5));
      } else {
        context.drawImage(flaps.bottomHalves[state.figure], x, midY, w, halfH);
      }
    } else {
      const { figure, next, theta } = state;
      context.drawImage(flaps.topHalves[next], x, y, w, halfH);
      context.drawImage(flaps.bottomHalves[figure], x, midY, w, halfH);

      if (theta < HALF_PI) {
        const foldCos = Math.max(0.015, Math.cos(theta));
        const foldSin = Math.sin(theta);
        const shadowTop = context.createLinearGradient(0, midY - halfH * foldCos, 0, midY);
        shadowTop.addColorStop(0, `rgb(0 0 0 / ${(0.45 * foldCos).toFixed(3)})`);
        shadowTop.addColorStop(1, `rgb(0 0 0 / ${(0.2 * foldCos).toFixed(3)})`);
        context.fillStyle = shadowTop;
        context.fillRect(x, y, w, halfH);

        const drawH = halfH * foldCos;
        const topEdge = midY - drawH;
        context.drawImage(flaps.topHalves[figure], x, topEdge, w, drawH);
        context.fillStyle = `rgb(0 0 0 / ${(0.36 * foldSin).toFixed(3)})`;
        context.fillRect(x, topEdge, w, drawH);
        const thick = edgeThick * foldSin;
        context.fillStyle = paints.cardEdge;
        context.fillRect(x + 2, topEdge - thick, w - 4, thick);
      } else {
        const foldCos = Math.max(0.015, -Math.cos(theta));
        const foldSin = Math.sin(theta);
        const drawH = halfH * foldCos;

        const shadowBot = context.createLinearGradient(0, midY + drawH, 0, midY + halfH);
        shadowBot.addColorStop(0, `rgb(0 0 0 / ${(0.62 * foldSin).toFixed(3)})`);
        shadowBot.addColorStop(1, 'rgb(0 0 0 / 0)');
        context.fillStyle = shadowBot;
        context.fillRect(x, midY + drawH, w, halfH - drawH);

        context.drawImage(flaps.bottomHalves[next], x, midY, w, drawH);
        context.fillStyle = `rgb(0 0 0 / ${(0.46 * foldSin).toFixed(3)})`;
        context.fillRect(x, midY, w, drawH);
        const thick = edgeThick * foldSin;
        context.fillStyle = paints.cardEdge;
        context.fillRect(x + 2, midY + drawH, w - 4, thick);
      }
    }

    if (goldLight > 0.01) {
      context.strokeStyle = paints.gold(0.88 * goldLight);
      context.lineWidth = Math.max(1.8, w * 0.015);
      context.beginPath();
      context.roundRect(x + 1, y + 1, w - 2, h - 2, radius - 1);
      context.stroke();
    }

    // Center mechanical split seam and cylindrical steel hinge bushings.
    const seamH = clamp(h * 0.014, 2, 4.5);
    context.fillStyle = 'rgb(0 0 0 / 0.88)';
    context.fillRect(x, midY - seamH / 2, w, seamH);

    const lugW = clamp(w * 0.044, 4, 10.5);
    const lugH = clamp(h * 0.086, 12, 30);
    context.fillStyle = paints.ironDark;
    context.fillRect(x - 1, midY - lugH / 2, lugW, lugH);
    context.fillRect(x + w - lugW + 1, midY - lugH / 2, lugW, lugH);
    context.fillStyle = goldLight > 0.05 ? paints.trainTrimBright : paints.hingeMetal;
    context.fillRect(x + lugW * 0.25, midY - lugH * 0.34, lugW * 0.45, lugH * 0.68);
    context.fillRect(x + w - lugW * 0.7, midY - lugH * 0.34, lugW * 0.45, lugH * 0.68);
  }

  /* Sound design: clattering flaps thinning to single clacks, distant steam, low rumble, warm two-tone whistle */

  function paintTrainLoop(samples, rate) {
    const length = samples.length;
    let lastNoise = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / rate;
      const rumble = Math.sin(TAU * 52 * t) * 0.19 + Math.sin(TAU * 78.5 * t) * 0.11;
      const white = Math.random() * 2 - 1;
      lastNoise = lastNoise * 0.82 + white * 0.18;
      const phase = (t * 2.5) % 1;
      const chuff = Math.sin(Math.min(1, phase * 2.4) * Math.PI) * Math.exp(-phase * 3.4);
      samples[i] = rumble + lastNoise * (0.14 + 0.34 * chuff);
    }
  }

  function createCues({ tone, thud, sweep, loop, now, isAudible }) {
    let rumbleLoop = null;
    let lastClick = -Infinity;

    function stopLoop() {
      rumbleLoop?.stop(now());
      rumbleLoop = null;
    }

    function playWhistle(at) {
      const voice = (start, hold, decay, gain) => {
        sweep({ from: 680, to: 1350, at: start, seconds: hold + decay * 0.6, peak: 0.08 * gain });
        for (const [freq, share, type] of [
          [293.66, 0.26, 'triangle'],
          [369.99, 0.22, 'triangle'],
          [440.0, 0.09, 'sine'],
          [587.33, 0.06, 'sine'],
        ]) {
          tone({
            type,
            from: freq * 0.965,
            to: freq,
            at: start,
            peak: share * gain,
            attack: 0.09,
            hold,
            decay,
          });
        }
      };
      voice(at, 0.42, 0.72, 1);
      voice(at + 0.76, 0.24, 0.95, 0.82);
    }

    return {
      started() {
        stopLoop();
        const at = now();
        lastClick = -Infinity;
        rumbleLoop = loop({ seconds: 1.6, paint: paintTrainLoop, at });
        rumbleLoop?.level(0.38, at, 0.65);
        thud({ frequency: 1450, sharpness: 2.4, at, peak: 0.75, decay: 0.045 });
        tone({ type: 'triangle', from: 195, to: 105, at, peak: 0.22, attack: 0.002, decay: 0.08 });
        sweep({ from: 1500, to: 620, at: at + 0.05, seconds: 0.95, peak: 0.14 });
      },
      pulse(slowness) {
        if (!isAudible()) return;
        const at = now();
        const minGap = slowness > 0 ? 0.1 : 0.052;
        if (Math.abs(at - lastClick) < minGap) return;
        lastClick = at;
        if (slowness > 0) {
          const weight = 0.72 + slowness * 0.55;
          thud({ frequency: lerp(1850, 1180, slowness), sharpness: 2.2, at, peak: 1.25 * weight, decay: 0.055 });
          tone({ type: 'triangle', from: lerp(340, 210, slowness), to: 96, at, peak: 0.24 * weight, attack: 0.001, decay: 0.07 });
          return;
        }
        const jitter = Math.random();
        thud({ frequency: 2150 + jitter * 680, sharpness: 3.1, at, peak: 0.72 + jitter * 0.2, decay: 0.028 });
        tone({ type: 'triangle', from: 410 + jitter * 120, to: 210, at, peak: 0.11, attack: 0.001, decay: 0.024 });
      },
      settling(seconds) {
        const at = now();
        rumbleLoop?.level(0.08, at, Math.max(0.4, seconds * 0.62));
        sweep({ from: 2250, to: 480, at, seconds: clamp(seconds * 0.42, 0.85, 2.2), peak: 0.24 });
      },
      revealed(index, isLast) {
        const at = now();
        if (!isLast) {
          thud({ frequency: 1620, sharpness: 1.9, at, peak: 1.35, decay: 0.065 });
          thud({ frequency: 360, sharpness: 1.2, at, peak: 0.78, decay: 0.11 });
          tone({ type: 'triangle', from: 490 + index * 32, to: 185, at, peak: 0.22, attack: 0.002, decay: 0.12 });
          return;
        }
        stopLoop();
        thud({ frequency: 1780, sharpness: 1.8, at, peak: 1.6, decay: 0.085 });
        tone({ type: 'sine', from: 148, to: 54, at, peak: 0.72, attack: 0.003, decay: 0.36 });
        playWhistle(at + 0.14);
      },
      finished: stopLoop,
      stopped: stopLoop,
    };
  }

  /* Main station show */

  function createStationShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const titleEl = stage.querySelector('#title');

    const canvases = {};
    for (const name of ['sky', 'firs', 'train', 'station', 'front']) {
      canvases[name] = createCanvas(1, 1, `layer station-${name}`);
      layer.append(canvases[name]);
    }
    const trainCtx = canvases.train.getContext('2d');
    const frontCtx = canvases.front.getContext('2d');

    let g = null;
    let paints = null;
    let scale = 1;
    let art = null;
    let flaps = null;
    let trainTop = 0;
    let shownDigits = [0, 0, 0];
    let hasShownResult = false;
    let act = null;
    let lastWin = 0;
    let lastTime = 0;
    let warmUpFrame = 0;
    let needsWarmUp = false;

    function paintStaticLayer(name, paint, top = 0) {
      const canvas = canvases[name];
      canvas.width = Math.max(1, Math.round(g.width * scale));
      canvas.height = Math.max(1, Math.round((g.height - top) * scale));
      canvas.style.top = `${top}px`;
      canvas.style.height = `${canvas.height / scale}px`;
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.translate(0, -top);
      paint(context);
    }

    function sizeDynamicLayer(name, top = 0, bottom = g.height) {
      const canvas = canvases[name];
      const h = Math.max(1, bottom - top);
      canvas.width = Math.max(1, Math.round(g.width * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.style.top = `${top}px`;
      canvas.style.height = `${canvas.height / scale}px`;
    }

    function createArt() {
      const random = createRandom(1225);
      const snowflakes = Array.from({ length: SNOW_COUNT }, () => ({
        x: random(),
        y: random(),
        size: 1.5 + random() * 3.4,
        speed: 0.08 + random() * 0.14,
        drift: 0.02 + random() * 0.05,
        phase: random() * TAU,
        alpha: 0.36 + random() * 0.56,
      }));
      const steamPuffs = Array.from({ length: STEAM_COUNT }, (_, i) => ({
        phase: i / STEAM_COUNT,
        pace: 0.22 + random() * 0.16,
        spread: (random() - 0.5) * 1.4,
        size: 0.78 + random() * 0.92,
        lift: 0.52 + random() * 0.56,
      }));
      const sparks = Array.from({ length: SPARK_COUNT }, () => ({
        x: random(),
        spread: (random() - 0.5) * 1.6,
        phase: random(),
        pace: 0.26 + random() * 0.34,
        size: 2.0 + random() * 3.8,
        rise: 0.45 + random() * 0.65,
      }));
      return {
        train: createTrainArt(g, paints, scale),
        lanternGlow: softGlow(paints.gold, 0.98),
        amberGlow: softGlow(paints.amber, 0.88),
        paleGlow: softGlow(paints.pale, 0.96),
        steamPuff: paintGlow(128, [
          [0, paints.steam(0.56)],
          [0.38, paints.steam(0.34)],
          [0.74, paints.steam(0.1)],
          [1, paints.steam(0)],
        ]),
        goldSteamPuff: paintGlow(128, [
          [0, paints.steamGold(0.62)],
          [0.38, paints.steamGold(0.38)],
          [0.74, paints.steamGold(0.12)],
          [1, paints.steamGold(0)],
        ]),
        snowflakes,
        steamPuffs,
        sparks,
      };
    }

    const boxWithin = (element) => {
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
    };

    function computeTrainPose(time, state) {
      const trainW = art.train.width;
      const stopX = g.width * (g.isPortrait ? 0.94 : 0.88) - trainW;
      const idleX = g.width * (g.isPortrait ? 0.56 : 0.44) - trainW;
      const startX = g.width * (g.isPortrait ? 0.24 : 0.16) - trainW;

      if (state.mode === 'idle') {
        return { x: state.hasResult ? stopX : idleX, wheelTurn: 0, speed: 0, steamFlow: 0 };
      }
      if (state.isCalm) {
        return { x: stopX, wheelTurn: 0, speed: 0, steamFlow: 0 };
      }

      const haltAt = state.haltAt;
      if (Number.isFinite(haltAt)) {
        const approachDuration = Math.max(1.2, haltAt);
        const progress = unit(time / approachDuration);
        const eased = 1 - (1 - progress) ** 2.4;
        const x = lerp(startX, stopX, eased);
        const vel = progress < 1 ? (2.4 * (1 - progress) ** 1.4) * (stopX - startX) / approachDuration : 0;
        return {
          x,
          wheelTurn: (x - startX) / Math.max(12, g.trainHeight * 0.14),
          speed: vel,
          steamFlow: progress < 1 ? 0.92 : 0.55,
        };
      }

      const enter = easeOut(time / 2.2);
      const cruiseSpan = g.trainHeight * 2.0;
      const cruiseOffset = Math.max(0, time - 1.6) * (g.trainHeight * 0.65);
      const wrap = cruiseOffset % cruiseSpan;
      const x = lerp(startX, stopX - cruiseSpan * 0.35, enter) + wrap * 0.22;
      return {
        x,
        wheelTurn: time * 4.2,
        speed: g.trainHeight * 0.6,
        steamFlow: 0.95,
      };
    }

    function drawTrainLayer(pose, { windowLight, headlight, time, isMoving, burstSteam = 0 }) {
      const h = g.platformTop + 26 * g.u - trainTop;
      trainCtx.setTransform(scale, 0, 0, scale, 0, 0);
      trainCtx.clearRect(0, 0, g.width, h);
      trainCtx.translate(0, -trainTop);

      const { train } = art;
      const drawY = g.railY - train.floorOffset;
      const lampWorldX = pose.x + train.headlamp.x;
      const lampWorldY = drawY + train.headlamp.y;

      // Volumetric headlight cone cutting through snow and glinting along steel rails.
      if (headlight > 0.01) {
        const beamLen = g.width * (g.isPortrait ? 0.54 : 0.5);
        const beamSpread = g.trainHeight * 0.78;
        trainCtx.save();
        const beamGrad = trainCtx.createLinearGradient(lampWorldX, lampWorldY, lampWorldX + beamLen, lampWorldY);
        beamGrad.addColorStop(0, paints.pale(0.62 * headlight));
        beamGrad.addColorStop(0.32, paints.gold(0.32 * headlight));
        beamGrad.addColorStop(1, paints.gold(0));
        trainCtx.fillStyle = beamGrad;
        trainCtx.beginPath();
        trainCtx.moveTo(lampWorldX, lampWorldY - g.trainHeight * 0.045);
        trainCtx.lineTo(lampWorldX + beamLen, lampWorldY - beamSpread * 0.32);
        trainCtx.lineTo(lampWorldX + beamLen, lampWorldY + beamSpread * 0.72);
        trainCtx.lineTo(lampWorldX, lampWorldY + g.trainHeight * 0.045);
        trainCtx.closePath();
        trainCtx.fill();

        const railGrad = trainCtx.createLinearGradient(lampWorldX, g.railY, lampWorldX + beamLen * 0.9, g.railY);
        railGrad.addColorStop(0, paints.pale(0.72 * headlight));
        railGrad.addColorStop(1, paints.gold(0));
        trainCtx.fillStyle = railGrad;
        trainCtx.fillRect(lampWorldX, g.railY + 2 * g.u, beamLen * 0.9, 3.6 * g.u);
        trainCtx.restore();
      }

      // Smokestack steam plumes during approach plus celebratory golden-lit steam burst on reveal.
      const totalSteam = Math.max(isMoving ? pose.steamFlow : 0, burstSteam);
      if (totalSteam > 0.01) {
        const sx = pose.x + train.stack.x;
        const sy = drawY + train.stack.y;
        const puffTex = burstSteam > 0.2 ? art.goldSteamPuff : art.steamPuff;
        for (let i = 0; i < 16; i += 1) {
          const p = art.steamPuffs[i];
          const age = (p.phase + time * p.pace * (1 + burstSteam * 0.6)) % 1;
          const driftX = burstSteam > 0.2
            ? p.spread * 110 * g.u * age - age * 40 * g.u
            : -age * (95 + pose.speed * 0.35) * g.u + Math.sin(age * 4 + p.phase * TAU) * 18 * g.u;
          const px = sx + driftX;
          const py = sy - age * (215 + burstSteam * 125) * g.u * p.lift;
          const size = (54 + age * (185 + burstSteam * 80)) * g.u * p.size;
          trainCtx.globalAlpha = totalSteam * Math.sin(age * Math.PI) * 0.78;
          trainCtx.drawImage(puffTex, px - size / 2, py - size / 2, size, size);
        }
        // Cylinder side steam jets venting joyously beside the front driving wheels on payoff.
        if (burstSteam > 0.1) {
          const cx = pose.x + train.cylinder.x;
          const cy = drawY + train.cylinder.y;
          for (let i = 16; i < 24; i += 1) {
            const p = art.steamPuffs[i];
            const age = (p.phase + time * p.pace * 1.1) % 1;
            const px = cx + (p.spread * 150 + 40 * age) * g.u;
            const py = cy - age * 85 * g.u;
            const size = (48 + age * 130) * g.u * p.size;
            trainCtx.globalAlpha = burstSteam * Math.sin(age * Math.PI) * 0.68;
            trainCtx.drawImage(art.goldSteamPuff, px - size / 2, py - size / 2, size, size);
          }
        }
        trainCtx.globalAlpha = 1;
      }

      trainCtx.drawImage(train.base, pose.x, drawY, train.width, train.height);

      // Warm under-chassis wheel glow + brightly lit heritage driving wheels and brass coupling rod.
      const w0 = train.driveWheels[0];
      const w1 = train.driveWheels[1];
      const wheelLight = 0.42 + 0.58 * windowLight;
      const wheelGlowW = (w1.x - w0.x) * 2.2;
      trainCtx.globalAlpha = wheelLight * 0.6;
      trainCtx.drawImage(art.amberGlow, pose.x + w0.x - wheelGlowW * 0.25, drawY + w0.y - w0.r * 1.4, wheelGlowW, w0.r * 3.1);
      trainCtx.globalAlpha = 1;

      for (const w of train.driveWheels) {
        const wx = pose.x + w.x;
        const wy = drawY + w.y;
        trainCtx.fillStyle = paints.trainWheelHub;
        trainCtx.beginPath();
        trainCtx.arc(wx, wy, w.r, 0, TAU);
        trainCtx.fill();
        trainCtx.strokeStyle = windowLight > 0.5 ? paints.pale(0.92) : paints.railSteel;
        trainCtx.lineWidth = Math.max(2, w.r * 0.18);
        trainCtx.stroke();
        trainCtx.strokeStyle = paints.trainTrimBright;
        trainCtx.lineWidth = Math.max(1.3, w.r * 0.1);
        for (let s = 0; s < 5; s += 1) {
          const ang = pose.wheelTurn + (s / 5) * Math.PI;
          trainCtx.beginPath();
          trainCtx.moveTo(wx - Math.cos(ang) * w.r * 0.82, wy - Math.sin(ang) * w.r * 0.82);
          trainCtx.lineTo(wx + Math.cos(ang) * w.r * 0.82, wy + Math.sin(ang) * w.r * 0.82);
          trainCtx.stroke();
        }
        trainCtx.fillStyle = paints.trainTrimBright;
        trainCtx.beginPath();
        trainCtx.arc(wx, wy, w.r * 0.26, 0, TAU);
        trainCtx.fill();
      }
      const crankR = w0.r * 0.56;
      const ox = Math.cos(pose.wheelTurn) * crankR;
      const oy = Math.sin(pose.wheelTurn) * crankR;
      trainCtx.strokeStyle = paints.trainTrimBright;
      trainCtx.lineWidth = Math.max(2.6, g.trainHeight * 0.026);
      trainCtx.lineCap = 'round';
      trainCtx.beginPath();
      trainCtx.moveTo(pose.x + w0.x + ox, drawY + w0.y + oy);
      trainCtx.lineTo(pose.x + w1.x + ox, drawY + w1.y + oy);
      trainCtx.stroke();

      if (windowLight > 0.01) {
        trainCtx.globalAlpha = unit(windowLight);
        trainCtx.drawImage(train.lit, pose.x, drawY, train.width, train.height);
        trainCtx.globalAlpha = 1;
      }

      if (headlight > 0.01) {
        const glowSize = g.trainHeight * 0.68;
        trainCtx.globalAlpha = 0.92 * headlight;
        trainCtx.drawImage(art.paleGlow, lampWorldX - glowSize / 2, lampWorldY - glowSize / 2, glowSize, glowSize);
        trainCtx.globalAlpha = 1;
      }
    }

    function drawClockHands(context, progress) {
      const { x, y, radius } = g.clock;
      const minuteAngle = lerp(-TAU / 12, 0, unit(progress)) - HALF_PI;
      const hourAngle = lerp(-TAU / 144, 0, unit(progress)) - HALF_PI;

      context.strokeStyle = paints.clockInk;
      context.lineCap = 'round';
      context.lineWidth = Math.max(2, radius * 0.085);
      context.beginPath();
      context.moveTo(x - Math.cos(hourAngle) * radius * 0.14, y - Math.sin(hourAngle) * radius * 0.14);
      context.lineTo(x + Math.cos(hourAngle) * radius * 0.5, y + Math.sin(hourAngle) * radius * 0.5);
      context.stroke();

      context.lineWidth = Math.max(1.5, radius * 0.055);
      context.beginPath();
      context.moveTo(x - Math.cos(minuteAngle) * radius * 0.18, y - Math.sin(minuteAngle) * radius * 0.18);
      context.lineTo(x + Math.cos(minuteAngle) * radius * 0.74, y + Math.sin(minuteAngle) * radius * 0.74);
      context.stroke();

      context.fillStyle = paints.brass(1);
      context.beginPath();
      context.arc(x, y, Math.max(2.2, radius * 0.09), 0, TAU);
      context.fill();
    }

    function drawFrontLayer({
      flapStates, dimAmount, steamCover, lanternPower, windowReflect,
      goldenSweep, winGlow, clockProgress, snowActive, time, recoilY, lastFocus,
      trainPose, trainBurst = 0,
    }) {
      frontCtx.setTransform(scale, 0, 0, scale, 0, 0);
      frontCtx.clearRect(0, 0, g.width, g.height);

      // 1. Warm golden station-wide atmospheric radiance when the winning number stands.
      if (winGlow > 0.01) {
        const skyBloom = frontCtx.createRadialGradient(
          g.centre, g.board.top + g.board.height * 0.52, g.board.width * 0.12,
          g.centre, g.board.top + g.board.height * 0.52, Math.max(g.width, g.height) * 0.78,
        );
        skyBloom.addColorStop(0, paints.gold((paints.isDay ? 0.34 : 0.44) * winGlow));
        skyBloom.addColorStop(0.55, paints.amber((paints.isDay ? 0.16 : 0.24) * winGlow));
        skyBloom.addColorStop(1, paints.gold(0));
        frontCtx.fillStyle = skyBloom;
        frontCtx.fillRect(0, 0, g.width, g.height);

        // Warm golden catchlight bathing the snow-laden canopy eaves above.
        const roofGlow = frontCtx.createLinearGradient(0, g.canopyTop - 8 * g.u, 0, g.canopyBeam + 26 * g.u);
        roofGlow.addColorStop(0, paints.snowGold(0.42 * winGlow));
        roofGlow.addColorStop(1, paints.gold(0));
        frontCtx.fillStyle = roofGlow;
        frontCtx.fillRect(0, g.canopyTop - 8 * g.u, g.width, g.canopyBeam - g.canopyTop + 34 * g.u);
      }

      // 2. Animated round station clock hands.
      drawClockHands(frontCtx, clockProgress);

      // 3. Generous warm golden light bathing the snowy platform and drifts from lit carriages.
      if (windowReflect > 0.01) {
        const refGrad = frontCtx.createLinearGradient(0, g.platformTop - 16 * g.u, 0, g.height);
        refGrad.addColorStop(0, paints.snowGold(0.68 * windowReflect));
        refGrad.addColorStop(0.24, paints.gold(0.42 * windowReflect));
        refGrad.addColorStop(0.65, paints.amber(0.18 * windowReflect));
        refGrad.addColorStop(1, paints.gold(0));
        frontCtx.fillStyle = refGrad;
        frontCtx.fillRect(0, g.platformTop - 16 * g.u, g.width, g.height - g.platformTop + 16 * g.u);

        // Bright golden crest highlight along the snowy platform drifts.
        const snowRim = frontCtx.createLinearGradient(0, g.platformTop - 14 * g.u, 0, g.platformTop + 34 * g.u);
        snowRim.addColorStop(0, paints.pale(0.45 * windowReflect));
        snowRim.addColorStop(0.5, paints.gold(0.32 * windowReflect));
        snowRim.addColorStop(1, paints.gold(0));
        frontCtx.fillStyle = snowRim;
        frontCtx.fillRect(0, g.platformTop - 14 * g.u, g.width, 48 * g.u);
      }

      // 4. Evenly balanced station lanterns flaring warmly on payoff and dimming for suspense.
      if (lanternPower > 0.01) {
        for (const lantern of g.lanterns) {
          const halo = lantern.size * (7.2 + 4.8 * winGlow);
          frontCtx.globalAlpha = unit(lanternPower * (paints.isDay ? 0.68 : 0.96));
          frontCtx.drawImage(art.lanternGlow, lantern.x - halo / 2, lantern.y - halo / 2, halo, halo);
          if (winGlow > 0.1) {
            const brightCore = lantern.size * (3.6 + 2.2 * winGlow);
            frontCtx.globalAlpha = winGlow * 0.72;
            frontCtx.drawImage(art.paleGlow, lantern.x - brightCore / 2, lantern.y - brightCore / 2, brightCore, brightCore);
          }
          frontCtx.globalAlpha = 1;
          frontCtx.fillStyle = paints.pale(0.95 * lanternPower);
          frontCtx.beginPath();
          frontCtx.ellipse(lantern.x, lantern.y + lantern.size * 0.08, lantern.size * 0.27, lantern.size * 0.37, 0, 0, TAU);
          frontCtx.fill();
        }
        frontCtx.globalAlpha = 1;
      }

      // 5. Suspense dimming scrim over the surroundings while the final flap creeps down.
      if (dimAmount > 0.005) {
        frontCtx.fillStyle = paints.dimScrim;
        frontCtx.globalAlpha = dimAmount * (paints.isDay ? 0.48 : 0.62);
        frontCtx.fillRect(0, 0, g.width, g.height);
        frontCtx.globalAlpha = 1;
      }

      // 6. Dense rolling steam clouds covering the platform as the locomotive stops for the final digit.
      if (steamCover > 0.01) {
        const puffTex = winGlow > 0.25 ? art.goldSteamPuff : art.steamPuff;
        for (let i = 0; i < art.steamPuffs.length; i += 1) {
          const p = art.steamPuffs[i];
          const age = (p.phase + time * p.pace * 0.58) % 1;
          const px = g.width * ((i + 0.5) / art.steamPuffs.length) + Math.sin(age * TAU + p.phase * 7) * 72 * g.u;
          const py = g.platformTop + 28 * g.u - age * 195 * g.u * p.lift;
          const rw = (280 + age * 340) * g.u * p.size;
          const rh = (145 + age * 165) * g.u * p.size;
          frontCtx.globalAlpha = steamCover * Math.sin(age * Math.PI) * (paints.isDay ? 0.64 : 0.72);
          frontCtx.drawImage(puffTex, px - rw / 2, py - rh / 2, rw, rh);
        }
        frontCtx.globalAlpha = 1;
      }

      // 7. Mechanical split-flap board rendered above steam and dim scrim so numbers stay hero.
      const { board, flap } = g;
      frontCtx.save();
      if (Math.abs(recoilY) > 0.05) frontCtx.translate(0, recoilY);

      // Rich full-board golden halo illuminating the cabinet and all flaps evenly on reveal.
      if (winGlow > 0.01) {
        frontCtx.globalAlpha = winGlow * (paints.isDay ? 0.54 : 0.84);
        frontCtx.drawImage(
          art.lanternGlow,
          board.left - board.width * 0.3,
          board.top - board.height * 0.36,
          board.width * 1.6,
          board.height * 1.72,
        );
        frontCtx.globalAlpha = 1;
      }

      // Focused golden spotlight behind the final split-flap module during its slow crawl.
      if (lastFocus > 0.01) {
        const lastIdx = board.count - 1;
        const lx = board.left + board.padX + lastIdx * (flap.width + board.gap) + flap.width / 2;
        const ly = board.top + board.padY + flap.height / 2;
        frontCtx.globalAlpha = lastFocus * 0.74;
        frontCtx.drawImage(art.lanternGlow, lx - flap.width * 1.25, ly - flap.height * 0.92, flap.width * 2.5, flap.height * 1.84);
        frontCtx.globalAlpha = 1;
      }

      // Warm golden cabinet backlight sheen on the board housing itself.
      if (winGlow > 0.01) {
        const cabGold = frontCtx.createLinearGradient(board.left, board.top, board.left, board.bottom);
        cabGold.addColorStop(0, paints.gold(0.28 * winGlow));
        cabGold.addColorStop(0.5, paints.amber(0.14 * winGlow));
        cabGold.addColorStop(1, paints.gold(0.24 * winGlow));
        frontCtx.fillStyle = cabGold;
        frontCtx.beginPath();
        frontCtx.roundRect(board.left, board.top, board.width, board.height, clamp(14 * g.u, 8, 20));
        frontCtx.fill();
      }

      // Keep the moving reflection on the cabinet so the cream figures retain their contrast.
      if (goldenSweep > 0 && goldenSweep < 1) {
        frontCtx.save();
        frontCtx.beginPath();
        frontCtx.roundRect(board.left, board.top, board.width, board.height, clamp(14 * g.u, 8, 20));
        frontCtx.clip();
        const sweepX = lerp(board.left - board.width * 0.35, board.left + board.width * 1.35, easeInOut(goldenSweep));
        const bandW = board.width * 0.42;
        const sheen = frontCtx.createLinearGradient(sweepX - bandW, board.top, sweepX + bandW, board.bottom);
        const strength = Math.sin(goldenSweep * Math.PI);
        sheen.addColorStop(0, paints.gold(0));
        sheen.addColorStop(0.32, paints.gold(0.32 * strength));
        sheen.addColorStop(0.5, paints.pale(0.68 * strength));
        sheen.addColorStop(0.68, paints.gold(0.32 * strength));
        sheen.addColorStop(1, paints.gold(0));
        frontCtx.fillStyle = sheen;
        frontCtx.fillRect(board.left, board.top, board.width, board.height);
        frontCtx.restore();
      }

      for (let i = 0; i < board.count; i += 1) {
        const fx = board.left + board.padX + i * (flap.width + board.gap);
        const fy = board.top + board.padY;
        drawSplitFlapModule(frontCtx, flaps, fx, fy, flap.width, flap.height, flapStates[i], paints, winGlow);
      }

      // Gleaming golden double border and illuminated brass rivets around the entire cabinet.
      if (winGlow > 0.01) {
        frontCtx.strokeStyle = paints.pale(0.85 * winGlow);
        frontCtx.lineWidth = Math.max(2.4, 4.6 * g.u);
        frontCtx.beginPath();
        frontCtx.roundRect(
          board.left + 4 * g.u, board.top + 4 * g.u,
          board.width - 8 * g.u, board.height - 8 * g.u,
          clamp(12 * g.u, 6, 16),
        );
        frontCtx.stroke();

        frontCtx.strokeStyle = paints.gold(0.95 * winGlow);
        frontCtx.lineWidth = Math.max(1.8, 3 * g.u);
        frontCtx.beginPath();
        frontCtx.roundRect(
          board.left + 9 * g.u, board.top + 9 * g.u,
          board.width - 18 * g.u, board.height - 18 * g.u,
          clamp(8 * g.u, 4, 12),
        );
        frontCtx.stroke();
      }
      frontCtx.restore();

      // 8. Drifting Christmas Eve snowfall during active draw (completely still at idle).
      if (snowActive) {
        for (const f of art.snowflakes) {
          const sy = ((f.y + time * f.speed) % 1) * g.height;
          const sx = ((f.x + time * f.drift + Math.sin(time * 1.3 + f.phase) * 0.016) % 1 + 1) % 1 * g.width;
          const r = f.size * Math.max(0.65, g.u);
          frontCtx.fillStyle = winGlow > 0.35
            ? paints.pale(f.alpha * 0.92)
            : paints.snowFlake(f.alpha * (1 - 0.3 * dimAmount));
          frontCtx.beginPath();
          frontCtx.arc(sx, sy, r, 0, TAU);
          frontCtx.fill();
        }
      }

      // 9. Celebratory golden sparks streaming from the locomotive chimney and rising across the station.
      if ((winGlow > 0.15 || trainBurst > 0.1) && (snowActive || trainBurst > 0.1)) {
        const stackX = trainPose ? trainPose.x + art.train.stack.x : g.width * 0.78;
        const stackY = g.railY - art.train.floorOffset + art.train.stack.y;
        const sparkStrength = Math.max(winGlow, trainBurst);
        for (let i = 0; i < art.sparks.length; i += 1) {
          const s = art.sparks[i];
          const age = (s.phase + time * s.pace) % 1;
          const fromStack = i < 20;
          const sx = fromStack
            ? stackX + s.spread * 240 * g.u * age + Math.sin(age * 6 + s.phase * TAU) * 24 * g.u
            : g.width * (0.08 + s.x * 0.84) + Math.sin(age * 5 + s.phase * TAU) * 28 * g.u;
          const sy = fromStack
            ? stackY - age * (g.height * 0.62) * s.rise
            : g.platformTop - age * g.height * 0.68 * s.rise;
          const glow = Math.sin(age * Math.PI) * sparkStrength;
          const sz = s.size * (fromStack ? 6.8 : 5.8) * Math.max(0.65, g.u);
          frontCtx.globalAlpha = unit(glow * 0.92);
          frontCtx.drawImage(art.paleGlow, sx - sz / 2, sy - sz / 2, sz, sz);
        }
        frontCtx.globalAlpha = 1;
      }
    }

    function renderIdle(digits, winAmount = 0) {
      const hasResult = digits !== null;
      const activeDigits = digits ? [...digits] : Array(g.board.count).fill(0);
      shownDigits = activeDigits;
      hasShownResult = hasResult;

      // Once a draw has resolved, keep the whole station richly bathed in warm gold until
      // the next draw begins or the popup closes and fades light back down.
      const glowLevel = hasResult ? lerp(0.84, 1, winAmount) : 0;
      const pose = computeTrainPose(0, { mode: 'idle', hasResult, isCalm: false, haltAt: 0 });
      drawTrainLayer(pose, {
        windowLight: hasResult ? 1 : 0.24,
        headlight: hasResult ? 0.72 : 0.78,
        time: lastTime,
        isMoving: false,
        burstSteam: hasResult ? lerp(0.52, 0.85, winAmount) : 0,
      });

      const flapStates = activeDigits.map((figure) => ({
        isCalm: false,
        figure,
        next: figure,
        theta: 0,
        bounce: 0,
      }));
      drawFrontLayer({
        flapStates,
        dimAmount: 0,
        steamCover: hasResult ? lerp(0.18, 0.28, winAmount) : 0,
        lanternPower: hasResult ? 1 : 0.82,
        windowReflect: hasResult ? lerp(0.92, 1, winAmount) : 0.14,
        goldenSweep: 0,
        winGlow: glowLevel,
        clockProgress: hasResult ? 1 : 0,
        snowActive: false,
        time: lastTime,
        recoilY: 0,
        lastFocus: 0,
        trainPose: pose,
        trainBurst: hasResult ? lerp(0.62, 0.95, winAmount) : 0,
      });
    }

    function renderFrame(time) {
      const { roll, isCalm, fromDigits, targetDigits } = act;
      const count = g.board.count;
      const lastIndex = count - 1;
      lastTime = time;

      roll.step(time);

      const prevRest = count > 1 ? roll.restAt(lastIndex - 1) : 0;
      const lastContact = roll.motion.contactAt(lastIndex);
      const lastRest = roll.restAt(lastIndex);
      const isRevealed = Number.isFinite(lastContact) && time >= lastContact;
      if (isRevealed && targetDigits) {
        shownDigits = [...targetDigits];
        hasShownResult = true;
      }

      const haltAt = Number.isFinite(prevRest) ? prevRest : Infinity;
      const pose = computeTrainPose(time, { mode: 'running', hasResult: isRevealed, isCalm, haltAt });

      let suspense = 0;
      if (!isCalm && Number.isFinite(prevRest) && time > prevRest && !isRevealed) {
        suspense = easeInOut((time - prevRest) / Math.max(0.35, (lastContact - prevRest) * 0.36));
      }

      const sinceReveal = isRevealed ? Math.max(0, time - lastContact) : -1;
      const payoff = isRevealed ? easeOut(sinceReveal / PAYOFF_SWELL_SECONDS) : 0;
      const goldenSweep = isRevealed && !isCalm ? unit(sinceReveal / SHEEN_SECONDS) : 0;

      let recoilY = 0;
      const flapStates = [];
      for (let i = 0; i < count; i += 1) {
        const contact = roll.motion.contactAt(i);
        const rest = roll.restAt(i);
        if (isCalm) {
          const finalDigit = targetDigits ? targetDigits[i] : fromDigits[i];
          const fadeStart = Number.isFinite(rest) ? rest - CALM_FADE_SECONDS : Infinity;
          const fade = Number.isFinite(fadeStart) ? easeInOut((time - fadeStart) / CALM_FADE_SECONDS) : 0;
          flapStates.push({
            isCalm: true,
            figure: fromDigits[i],
            calmNext: targetDigits ? finalDigit : null,
            calmFade: fade,
          });
          continue;
        }

        if (Number.isFinite(contact) && time >= contact) {
          const dt = time - contact;
          const finalDigit = roll.at(i, rest).figure;
          const bounce = dt < LAND_BOUNCE_SECONDS
            ? 0.27 * Math.exp(-12.5 * dt) * Math.abs(Math.sin(24 * dt)) * (i === lastIndex ? 1.25 : 1)
            : 0;
          if (dt < 0.16) {
            recoilY += Math.sin((dt / 0.16) * Math.PI) * Math.exp(-16 * dt) * (i === lastIndex ? 5 : 2.4) * g.u;
          }
          flapStates.push({ isCalm: false, figure: finalDigit, next: finalDigit, theta: 0, bounce });
          continue;
        }

        const rawPos = roll.motion.position(i, time);
        if (time < 0.55 && rawPos < fromDigits[i]) {
          flapStates.push({ isCalm: false, figure: fromDigits[i], next: fromDigits[i], theta: 0, bounce: 0 });
          continue;
        }

        const sample = roll.at(i, time);
        const isLastAlone = i === lastIndex && Number.isFinite(prevRest) && time >= prevRest;
        flapStates.push({
          isCalm: false,
          figure: sample.figure,
          next: sample.next,
          theta: flapAngle(sample.blend, sample.speed, isLastAlone),
          bounce: 0,
        });
      }

      // Platform steam thickens during the final-digit crawl, then erupts into golden steam on reveal.
      const steamCover = isCalm
        ? 0
        : isRevealed
          ? lerp(0.92, 0.34, easeOut(sinceReveal / 1.4))
          : Number.isFinite(prevRest)
            ? 0.24 + 0.72 * between(prevRest - 0.75, prevRest + 0.45, time)
            : 0.18 * easeOut(time / 1.1);

      const windowLight = isRevealed
        ? lerp(0.45, 1, payoff)
        : lerp(0.32, 0.08, suspense);

      const headlight = isRevealed
        ? lerp(0.95, 0.72, payoff)
        : lerp(1, 0.34, suspense);

      const lanternPower = isRevealed
        ? lerp(0.55, 1, payoff)
        : lerp(0.86, 0.15, suspense);

      const totalEnd = Number.isFinite(lastRest) ? lastRest : 10;
      const clockProgress = isRevealed ? 1 : unit(time / Math.max(2, totalEnd)) * 0.92;
      const trainBurst = isRevealed && !isCalm ? lerp(0.98, 0.72, easeOut(sinceReveal / 1.6)) : 0;

      drawTrainLayer(pose, {
        windowLight,
        headlight,
        time,
        isMoving: !isCalm,
        burstSteam: trainBurst,
      });
      drawFrontLayer({
        flapStates,
        dimAmount: isCalm ? 0 : suspense * (1 - payoff),
        steamCover,
        lanternPower,
        windowReflect: isRevealed ? lerp(0.55, 0.96, payoff) : 0.14 * (1 - suspense),
        goldenSweep,
        winGlow: isRevealed ? lerp(0.42, 0.88, payoff) : 0,
        clockProgress,
        snowActive: !isCalm,
        time,
        recoilY,
        lastFocus: suspense * (1 - payoff),
        trainPose: pose,
        trainBurst,
      });
    }

    function warmUp() {
      frontCtx.save();
      frontCtx.globalAlpha = 0.004;
      frontCtx.drawImage(art.train.base, 0, 0, 16, 16);
      frontCtx.drawImage(art.train.lit, 0, 0, 16, 16);
      frontCtx.drawImage(flaps.topHalves[0], 0, 0, 16, 16);
      frontCtx.drawImage(flaps.bottomHalves[0], 0, 0, 16, 16);
      frontCtx.restore();
      warmUpFrame = requestAnimationFrame(() => renderIdle(hasShownResult ? shownDigits : null, lastWin));
    }

    return {
      settleSeconds: reelMotion.settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        cancelAnimationFrame(warmUpFrame);
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        scale = Math.min(pixelRatio, 2);

        stage.style.setProperty('--station-brass', paints.brass(1));
        stage.style.setProperty('--station-brass-top', paints.brassTop);
        stage.style.setProperty('--station-brass-bottom', paints.brassBottom);
        stage.style.setProperty('--station-brass-hover', paints.brassHover);
        stage.style.setProperty('--station-brass-rim', paints.brassRim);
        stage.style.setProperty('--station-brass-shine', paints.brassShine);
        stage.style.setProperty('--station-on-brass', paints.onBrass);
        stage.style.setProperty('--station-iron', paints.ironDark);
        stage.style.setProperty('--station-rivet', paints.ironDark);
        stage.style.setProperty('--station-shadow', 'rgb(0 0 0 / 0.45)');
        stage.style.setProperty('--station-plate-off', paints.plateOff);
        stage.style.setProperty('--station-plate-off-top', paints.plateOffTop);
        stage.style.setProperty('--station-on-plate-off', paints.onPlateOff);
        stage.style.setProperty('--station-rivet-off', paints.rivetOff);
        stage.style.setProperty('--station-title-shadow', paints.titleShadow);

        g = planStage({
          width,
          height,
          button: boxWithin(button),
          titleBottom: boxWithin(titleEl).bottom,
          digitCount,
          figures: measureDigits(fontFamily),
        });
        trainTop = Math.max(0, Math.floor(g.canopyBeam - 12));
        art = createArt();
        flaps = createFlapHalves(g, paints, scale);

        paintStaticLayer('sky', (context) => paintSkyAndMountains(context, g, paints), 0);
        paintStaticLayer('firs', (context) => paintFirsAndTracks(context, g, paints), Math.max(0, Math.floor(g.railY - 380 * g.u)));
        sizeDynamicLayer('train', trainTop, Math.min(g.height, Math.ceil(g.platformTop + 26 * g.u)));
        paintStaticLayer('station', (context) => paintStationArchitecture(context, g, paints), 0);
        sizeDynamicLayer('front', 0, g.height);

        if (shownDigits.length !== digitCount) shownDigits = Array(digitCount).fill(0);
        needsWarmUp = true;
      },
      rest(digits) {
        act = null;
        lastWin = 0;
        renderIdle(digits, 0);
        if (needsWarmUp) warmUp();
        needsWarmUp = false;
      },
      begin({ isManual, isCalm }) {
        cancelAnimationFrame(warmUpFrame);
        const fromDigits = shownDigits.length === g.board.count ? [...shownDigits] : Array(g.board.count).fill(0);
        const roll = digitRoll.createRoll({
          fromDigits,
          emit: isCalm ? { ...emit, pulse() {} } : emit,
        });
        act = { isManual, isCalm, roll, fromDigits, targetDigits: null };
        lastWin = 0;
      },
      settle(digits, settleAt, settleSeconds) {
        if (!act) return;
        act.targetDigits = [...digits];
        act.roll.settle(digits, settleAt, settleSeconds);
      },
      frame(time) {
        if (!act) return;
        renderFrame(time);
      },
      win(amount) {
        lastWin = unit(amount);
        const active = act?.targetDigits || (hasShownResult ? shownDigits : null);
        renderIdle(active, lastWin);
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { board, button: btn, height, width } = g;
        const content = 0.22 * height + Math.min(0.46 * height, (0.78 * width) / (board.count * 0.62));
        const bottom = btn.top - 0.016 * height;
        const top = Math.max(0.02 * height, Math.min(board.top, bottom - content));
        const boxWidth = Math.min(width - 16, Math.max(board.width + 0.04 * width, Math.min(width * 0.88, 420)));
        return {
          left: origin.left + g.centre - boxWidth / 2,
          top: origin.top + top,
          width: boxWidth,
          height: Math.max(180, bottom - top),
          rise: Math.min(boxWidth, height) * 0.09,
        };
      },
      cues: createCues(blocks),
      dispose() {
        cancelAnimationFrame(warmUpFrame);
        layer.replaceChildren();
        for (const prop of [
          'brass', 'brass-top', 'brass-bottom', 'brass-hover', 'brass-rim', 'brass-shine',
          'on-brass', 'iron', 'rivet', 'shadow', 'plate-off', 'plate-off-top', 'on-plate-off',
          'rivet-off', 'title-shadow',
        ]) {
          stage.style.removeProperty(`--station-${prop}`);
        }
      },
    };
  }

  /* Picker thumbnail (384 x 216 aspect) */

  function drawThumbnail(context, width, height, tokens) {
    const paints = createPaints(tokens);
    const w = (width * 100) / height;
    context.save();
    context.scale(height / 100, height / 100);

    const sky = context.createLinearGradient(0, 0, 0, 82);
    [0, 0.36, 0.72, 1].forEach((stop, i) => sky.addColorStop(stop, paints.sky[i]));
    context.fillStyle = sky;
    context.fillRect(0, 0, w, 100);

    // Soft rounded alpine ridges.
    context.fillStyle = paints.peakFarTop;
    context.beginPath();
    context.moveTo(0, 78);
    context.quadraticCurveTo(w * 0.16, 36, w * 0.34, 58);
    context.quadraticCurveTo(w * 0.54, 32, w * 0.74, 56);
    context.quadraticCurveTo(w * 0.9, 36, w, 58);
    context.lineTo(w, 100);
    context.lineTo(0, 100);
    context.fill();

    context.fillStyle = paints.firFront;
    for (const fx of [10, 22, w - 22, w - 10]) {
      context.beginPath();
      context.moveTo(fx, 44);
      context.lineTo(fx + 10, 80);
      context.lineTo(fx - 10, 80);
      context.fill();
    }

    // Heritage enamel steam train with lit golden carriage windows.
    context.fillStyle = paints.trainBody;
    context.fillRect(10, 64, w * 0.72, 18);
    context.fillStyle = paints.trainTrim;
    context.fillRect(10, 64, w * 0.72, 1.8);
    context.fillStyle = paints.gold(0.98);
    for (let x = 18; x < w * 0.68; x += 12) {
      context.fillRect(x, 68, 7, 7);
    }

    context.fillStyle = paints.timberShade;
    context.fillRect(0, 7, w, 6);
    context.fillStyle = paints.snowCap;
    context.beginPath();
    context.ellipse(w * 0.25, 6.5, w * 0.3, 2.4, 0, 0, TAU);
    context.ellipse(w * 0.75, 6.5, w * 0.3, 2.4, 0, 0, TAU);
    context.fill();

    const lanternGlow = softGlow(paints.gold, 0.9);
    for (const lx of [16, w - 16]) {
      context.drawImage(lanternGlow, lx - 14, 10, 28, 28);
      context.fillStyle = paints.pale(0.95);
      context.fillRect(lx - 2, 18, 4, 6);
    }

    const bw = 92;
    const bh = 44;
    const bx = (w - bw) / 2;
    const by = 17;
    context.fillStyle = paints.ironDark;
    context.fillRect(bx + 12, 13, 2, 5);
    context.fillRect(bx + bw - 14, 13, 2, 5);
    context.beginPath();
    context.roundRect(bx, by, bw, bh, 3.5);
    context.fill();
    context.strokeStyle = paints.brass(0.85);
    context.lineWidth = 1;
    context.stroke();

    const fw = 24;
    const fh = 34;
    const gap = 4.5;
    const startX = bx + (bw - (3 * fw + 2 * gap)) / 2;
    const fy = by + 5;
    ['1', '2', '5'].forEach((ch, idx) => {
      const x = startX + idx * (fw + gap);
      context.fillStyle = paints.cardTop;
      context.beginPath();
      context.roundRect(x, fy, fw, fh, 2);
      context.fill();
      context.fillStyle = paints.digitInk;
      context.font = '900 24px Georgia, serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(ch, x + fw / 2, fy + fh / 2 + 1);
      context.fillStyle = 'rgb(0 0 0 / 0.82)';
      context.fillRect(x, fy + fh / 2 - 0.8, fw, 1.6);
    });

    context.fillStyle = paints.stoneFace;
    context.fillRect(0, 82, w, 18);
    context.fillStyle = paints.snowCap;
    context.beginPath();
    context.ellipse(w * 0.2, 83, w * 0.25, 2.2, 0, 0, TAU);
    context.ellipse(w * 0.8, 83, w * 0.25, 2.2, 0, 0, TAU);
    context.fill();
    context.fillStyle = paints.brass(1);
    context.beginPath();
    context.roundRect(w / 2 - 17, 87, 34, 9, 2);
    context.fill();

    context.restore();
  }

  designs.register({ id: 'station', create: createStationShow, drawThumbnail, soundLevel: 0.85 });
})();
