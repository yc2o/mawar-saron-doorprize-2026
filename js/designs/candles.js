globalThis.Doorprize = globalThis.Doorprize || {};

// "Candles" (Cahaya Lilin): a vaulted stone hall with a fir garland along a long oak table
// and one punched-brass parchment lantern per digit. Each lantern's rotating drum projects
// its figure as warm light onto the front screen and softly up onto the stone arch behind.
//
// Static stone architecture, table, garland, lantern shells and digit sprites are rendered
// once per layout; each animation frame updates two lightweight canvases and CSS opacities.
(function () {
  const { designs, digitRoll, paintKit, reelMotion } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, createRandom, createCanvas, toOklch, ink, softGlow, measureDigits, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const CALM_FADE_SECONDS = 0.4;
  const AFTERGLOW = 0.84;
  const HALL_IDLE_LIGHT = 0.1;
  const WAVE_SECONDS = 0.34;
  const LANTERN_ASPECT = 1.54;

  /* Colour */

  // Keep stone warm or deep slate (never violet) and candlelight authentically golden across all 8 palettes.
  function createPaints(tokens) {
    const ground = toOklch(tokens['--ground']);
    const isDay = toOklch(tokens['--on-ground']).l < 0.5;
    const distance = ({ h }) => Math.abs(((h - 78 + 540) % 360) - 180);
    const [warmest] = ['--tertiary', '--primary', '--secondary']
      .map((role) => toOklch(tokens[role]))
      .sort((a, b) => (a.c < 0.04) - (b.c < 0.04) || distance(a) - distance(b));
    const gold = warmest.c < 0.04 ? 82 : clamp(warmest.h > 210 ? 74 : warmest.h, 70, 88);
    const amber = Math.max(gold - 16, 52);

    // Warm travertine on dawn/pink day palettes and sandstone/slate on dark palettes; never purple.
    let stoneHue = ground.h;
    if (stoneHue > 250 && stoneHue < 338) stoneHue = 46;
    else if (stoneHue >= 338 || stoneHue < 34) stoneHue = isDay ? 48 : 36;
    const stoneChroma = Math.min(isDay ? 0.038 : 0.036, ground.c * 0.65 + 0.009);
    const stone = (l, cShare = 1, alpha = 1) => ink(l, stoneChroma * cShare, stoneHue, alpha);

    // Fir needles stay natural evergreen while harmonising subtly with green palettes.
    const secondary = toOklch(tokens['--secondary']);
    const firHue = secondary.h >= 125 && secondary.h <= 172 ? lerp(146, secondary.h, 0.45) : 146;
    const fir = (l, c, alpha = 1) => ink(l, c, firHue, alpha);

    // Subtle warm holly/ribbon berry accent without ever slipping into purple or neon.
    const primary = toOklch(tokens['--primary']);
    const berryHue = primary.h >= 18 && primary.h <= 50 ? primary.h : 26;

    const woodHue = 46;
    const wood = (l, c = 0.045, alpha = 1) => ink(l, c, woodHue, alpha);
    const brass = (l, c = 0.11, alpha = 1) => ink(l, c, gold - 4, alpha);

    return {
      isDay,
      goldHue: gold,
      hall: isDay
        ? [stone(0.87, 0.85), stone(0.81, 0.95), stone(0.72, 1.0), stone(0.62, 0.95)]
        : [stone(0.11, 0.8), stone(0.165, 0.95), stone(0.225, 1.1), stone(0.29, 1.1)],
      alcove: isDay ? [stone(0.62, 0.9), stone(0.5, 0.85)] : [stone(0.08, 0.7), stone(0.135, 0.85)],
      archStone: isDay
        ? [stone(0.77, 0.95), stone(0.71, 0.9), stone(0.84, 0.75)]
        : [stone(0.24, 1.0), stone(0.195, 0.95), stone(0.32, 1.05)],
      mortar: isDay ? stone(0.54, 0.8, 0.4) : stone(0.07, 0.6, 0.55),
      table: {
        top: isDay ? wood(0.36, 0.052) : wood(0.24, 0.048),
        front: isDay ? wood(0.27, 0.048) : wood(0.18, 0.042),
        panel: isDay ? wood(0.21, 0.04) : wood(0.135, 0.034),
        deep: isDay ? wood(0.16, 0.036) : wood(0.095, 0.028),
        trim: isDay ? wood(0.46, 0.058) : wood(0.32, 0.055),
      },
      fir: {
        deep: fir(isDay ? 0.24 : 0.17, 0.058),
        mid: fir(isDay ? 0.34 : 0.26, 0.08),
        bright: fir(isDay ? 0.46 : 0.36, 0.092),
        cone: wood(isDay ? 0.37 : 0.28, 0.058),
        coneRim: wood(isDay ? 0.54 : 0.44, 0.062),
        berry: ink(0.48, 0.14, berryHue),
      },
      lantern: {
        metalDark: ink(0.13, 0.022, 52),
        metalMid: ink(0.24, 0.04, 56),
        metalHi: brass(0.58, 0.098),
        brassBright: brass(0.81, 0.128),
        faceDark: ink(0.13, 0.026, 56),
        faceMid: ink(0.19, 0.045, 58),
        faceWarm: ink(0.27, 0.068, amber),
        wax: ink(0.935, 0.034, 86),
        waxShade: ink(0.74, 0.05, 76),
      },
      brassButton: {
        hi: brass(0.92, 0.112),
        mid: brass(0.83, 0.135),
        base: brass(0.71, 0.135),
        lo: brass(0.54, 0.115),
        rim: ink(0.24, 0.05, 52),
        onBrass: ink(0.15, 0.034, 50),
        bronzeHi: ink(0.37, 0.064, 54),
        bronze: ink(0.25, 0.048, 50),
        bronzeRim: ink(0.15, 0.03, 48),
        onBronze: ink(0.89, 0.068, gold),
      },
      pale: (alpha = 1) => ink(0.978, 0.045, gold + 4, alpha),
      gold: (alpha = 1) => ink(0.85, 0.145, gold, alpha),
      amber: (alpha = 1) => ink(0.7, 0.155, amber, alpha),
      ember: (alpha = 1) => ink(0.56, 0.142, Math.max(amber - 10, 42), alpha),
      flameBlue: (alpha = 1) => ink(0.68, 0.165, 250, alpha),
      flameHollow: (alpha = 1) => ink(0.15, 0.04, 248, alpha),
      draughtScrim: (alpha = 1) => ink(isDay ? 0.11 : 0.035, 0.014, 228, alpha),
      draughtAir: (alpha = 1) => ink(isDay ? 0.92 : 0.8, 0.028, 224, alpha),
    };
  }

  /* Procedural textures and glows */

  function paintGrain(isDay) {
    const canvas = createCanvas(160, 160);
    const context = canvas.getContext('2d');
    const image = context.createImageData(160, 160);
    const random = createRandom(17);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(random() < 0.5 ? 0 : 255, i, i + 3);
      image.data[i + 3] = random() * (isDay ? 9 : 7);
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }

  function paintHallBeams(paints) {
    const width = 640;
    const height = 420;
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    const random = createRandom(41);
    const cx = width / 2;
    const originY = -height * 0.32;
    const fan = context.createConicGradient(0, cx, originY);
    fan.addColorStop(0, paints.gold(0));
    let at = 0.08;
    while (at < 0.42) {
      const span = 0.014 + random() * 0.022;
      const strength = 0.14 + random() * 0.2;
      fan.addColorStop(at, paints.gold(0));
      fan.addColorStop(Math.min(0.425, at + span * 0.5), paints.pale(strength));
      fan.addColorStop(Math.min(0.43, at + span), paints.gold(0));
      at += span + 0.006 + random() * 0.016;
    }
    fan.addColorStop(0.44, paints.gold(0));
    fan.addColorStop(1, paints.gold(0));
    context.fillStyle = fan;
    context.fillRect(0, 0, width, height);
    // Feather beams smoothly to zero before reaching the bottom or side edges.
    context.globalCompositeOperation = 'destination-in';
    const fade = context.createRadialGradient(cx, 0, 0, cx, height * 0.15, Math.max(width * 0.62, height * 0.98));
    fade.addColorStop(0, 'rgb(0 0 0 / 0.95)');
    fade.addColorStop(0.55, 'rgb(0 0 0 / 0.52)');
    fade.addColorStop(0.88, 'rgb(0 0 0 / 0.12)');
    fade.addColorStop(1, 'rgb(0 0 0 / 0)');
    context.fillStyle = fade;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = 'source-over';
    return canvas;
  }

  /* Real candle flame drawing */

  // A candle flame with a sapphire-blue foot, dark hollow above the wick, and a calm
  // teardrop body that ducks and bends smoothly when a draught crosses the hall.
  function drawFlame(context, x, y, size, {
    height = 1, lean = 0, brightness = 1, detailed = true, glowSprite = null,
  }, paints) {
    if (brightness <= 0.01 || height <= 0.04) return;
    const h = size * 2.6 * height;
    const w = size * 0.64 * (0.72 + 0.28 * height);
    const tipX = lean * h * 0.92;
    const midX = lean * h * 0.34;

    if (glowSprite) {
      const halo = size * (detailed ? 10.2 : 6.8) * (0.65 + 0.45 * height);
      context.globalAlpha = clamp(brightness * (detailed ? 0.68 : 0.48), 0, 1);
      context.drawImage(glowSprite, x + midX * 0.4 - halo / 2, y - h * 0.46 - halo / 2, halo, halo);
    }

    context.save();
    context.translate(x, y);
    context.globalAlpha = clamp(brightness, 0, 1);

    if (detailed) {
      context.strokeStyle = 'rgba(20, 12, 8, 0.94)';
      context.lineWidth = Math.max(1.2, size * 0.14);
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(0, size * 0.22);
      context.lineTo(lean * size * 0.18, -size * 0.18);
      context.stroke();
    }

    // Warm amber-to-ivory teardrop body.
    const body = context.createLinearGradient(0, size * 0.06, tipX, -h);
    body.addColorStop(0, paints.amber(0.95));
    body.addColorStop(0.28, paints.gold(0.98));
    body.addColorStop(0.68, paints.pale(0.98));
    body.addColorStop(1, paints.gold(0.58));
    context.fillStyle = body;
    context.beginPath();
    context.moveTo(0, size * 0.06);
    context.bezierCurveTo(-w * 1.16, -h * 0.16, -w * 0.92 + midX, -h * 0.58, tipX, -h);
    context.bezierCurveTo(w * 0.92 + midX, -h * 0.58, w * 1.16, -h * 0.16, 0, size * 0.06);
    context.closePath();
    context.fill();

    // Calm incandescent upper-middle core.
    context.fillStyle = paints.pale(0.95);
    context.beginPath();
    context.moveTo(midX * 0.22, -h * 0.16);
    context.bezierCurveTo(-w * 0.48 + midX * 0.35, -h * 0.34, -w * 0.34 + midX * 0.65, -h * 0.64, tipX * 0.82, -h * 0.82);
    context.bezierCurveTo(w * 0.34 + midX * 0.65, -h * 0.64, w * 0.48 + midX * 0.35, -h * 0.34, midX * 0.22, -h * 0.16);
    context.closePath();
    context.fill();

    // Sapphire-blue combustion foot wrapping the lower flame boundary.
    const blue = context.createRadialGradient(midX * 0.08, -h * 0.06, 0, midX * 0.08, -h * 0.08, w * 1.15);
    blue.addColorStop(0, paints.flameBlue(0.9));
    blue.addColorStop(0.55, paints.flameBlue(0.55));
    blue.addColorStop(1, paints.flameBlue(0));
    context.fillStyle = blue;
    context.beginPath();
    context.moveTo(0, size * 0.1);
    context.bezierCurveTo(-w * 1.06, -h * 0.06, -w * 0.78 + midX * 0.2, -h * 0.28, midX * 0.26, -h * 0.35);
    context.bezierCurveTo(w * 0.78 + midX * 0.2, -h * 0.28, w * 1.06, -h * 0.06, 0, size * 0.1);
    context.closePath();
    context.fill();

    if (detailed) {
      context.fillStyle = paints.flameHollow(0.56);
      context.beginPath();
      context.ellipse(midX * 0.08, -h * 0.13, w * 0.24, h * 0.12, lean * 0.4, 0, TAU);
      context.fill();
    }

    context.restore();
    context.globalAlpha = 1;
  }

  /* Layout planning */

  function planHallCandles(g) {
    const { width, arches, tableTop, unit: u, centre, lanterns, chandeliers } = g;
    const candles = [];
    const maxDist = width * 0.52;

    // Tier 1: Rows of beeswax pillars standing along the back stone arcade sill.
    const sillY = arches.sillY;
    arches.bays.forEach((bay, bayIndex) => {
      const count = 4;
      for (let k = 0; k < count; k += 1) {
        const share = (k + 0.5) / count;
        const x = lerp(bay.left + bay.width * 0.12, bay.right - bay.width * 0.12, share);
        const h = (26 + ((bayIndex * 7 + k * 13) % 20)) * u;
        const dist = Math.abs(x - centre) / maxDist;
        candles.push({
          x,
          y: sillY - h,
          footY: sillY,
          height: h,
          radius: (5.2 + (k % 2) * 1.4) * u,
          flameSize: (5.6 + (k % 2) * 0.9) * u,
          tier: 1,
          dist: clamp(dist, 0, 1),
          seed: bayIndex * 3.1 + k * 1.7,
          isSanctuary: (bayIndex === 0 || bayIndex === arches.bays.length - 1) && (k === 1 || k === 2),
        });
      }
    });

    // Tier 2: Twin-arm wrought-brass wall sconces on every stone pier.
    arches.piers.forEach((pierX, i) => {
      const sconceY = arches.springY + (sillY - arches.springY) * 0.34;
      const dist = Math.abs(pierX - centre) / maxDist;
      for (const side of [-1, 1]) {
        const cx = pierX + side * 14 * u;
        if (cx < 10 * u || cx > width - 10 * u) continue;
        const h = 26 * u;
        candles.push({
          x: cx,
          y: sconceY - h,
          footY: sconceY,
          height: h,
          radius: 3.9 * u,
          flameSize: 5.5 * u,
          tier: 2,
          sconceX: pierX,
          sconceY,
          dist: clamp(dist * 0.88 + 0.08, 0, 1),
          seed: i * 5.3 + side * 1.9,
          isSanctuary: i === 1 || i === arches.piers.length - 2 || i === 0 || i === arches.piers.length - 1,
        });
      }
    });

    // Tier 3: Hanging brass chandelier candle rings flanking the nave (or centered on tall portrait).
    chandeliers.forEach((ring, rIdx) => {
      const count = ring.candles;
      for (let i = 0; i < count; i += 1) {
        const share = count === 1 ? 0.5 : i / (count - 1);
        const x = lerp(ring.x - ring.rx, ring.x + ring.rx, share);
        const archLift = Math.sin(share * Math.PI) * ring.ry;
        const footY = ring.y + archLift * 0.4;
        const h = (18 + (i % 2) * 5) * u;
        const dist = Math.abs(x - centre) / maxDist;
        candles.push({
          x,
          y: footY - h,
          footY,
          height: h,
          radius: 3.2 * u,
          flameSize: 4.8 * u,
          tier: 3,
          dist: clamp(dist * 0.78 + 0.14, 0, 1),
          seed: rIdx * 9.1 + i * 2.3,
          isSanctuary: i === Math.floor(count / 2),
        });
      }
    });

    // Tier 0: Tall foreground altar tapers tucked on the left and right wings of the oak table.
    const leftWing = lanterns.left - 26 * u;
    const rightWing = lanterns.left + lanterns.width + 26 * u;
    for (const [startX, dir] of [[leftWing, -1], [rightWing, 1]]) {
      for (let i = 0; i < 3; i += 1) {
        const x = startX + dir * (28 + i * 54) * u;
        if (x < 22 * u || x > width - 22 * u) continue;
        const h = (48 - i * 8) * u;
        const dist = Math.abs(x - centre) / maxDist;
        candles.push({
          x,
          y: tableTop - h,
          footY: tableTop,
          height: h,
          radius: (6.8 - i * 0.7) * u,
          flameSize: (7.8 - i * 0.8) * u,
          tier: 0,
          dist: clamp(dist * 0.65, 0, 1),
          seed: i * 4.2 + dir * 7,
          isSanctuary: i === 0,
        });
      }
    }

    return candles;
  }

  function planStage({ width, height, bell, titleBottom, digitCount, figures }) {
    const u = Math.max((height / 1080) * 0.55, Math.min(height / 1080, width / 1200));
    const centre = (bell.left + bell.right) / 2;
    const tableTop = Math.round(bell.top - 16 * u);
    const topMargin = titleBottom + 18 * u;
    const availH = Math.max(140, tableTop - topMargin);

    // Give 3-digit compositions breathing room to showcase the vaulted stone arches and flanking candles,
    // while keeping digits comfortably above 300 px tall at 1920x1080.
    const rowShare = lerp(0.76, 0.91, clamp((digitCount - 3) / 3, 0, 1));
    const gap = clamp(width * 0.024, 10 * u, 38 * u);
    const maxRowWidth = Math.min(width * rowShare, width - 24);
    const roomPerLantern = (maxRowWidth - gap * (digitCount - 1)) / digitCount;
    const lanternWidth = Math.min(roomPerLantern, availH / LANTERN_ASPECT);
    const lanternHeight = Math.min(availH * 0.94, lanternWidth * 1.88);

    const capH = lanternHeight * 0.135;
    const friezeH = lanternHeight * 0.032;
    const windowTop = capH + friezeH;
    const windowH = lanternHeight * 0.648;
    const windowInsetX = lanternWidth * 0.095;
    const windowW = lanternWidth - windowInsetX * 2;
    const digitHeight = Math.min((windowW * 0.88) / figures.aspect, windowH * 0.84);
    const digitBase = windowTop + (windowH + digitHeight) / 2;

    const totalWidth = lanternWidth * digitCount + gap * (digitCount - 1);
    const left = centre - totalWidth / 2;
    const top = tableTop - lanternHeight;

    // Vaulted stone arcade spanning the hall behind the table.
    const isPortrait = height > width * 1.15;
    const bayCount = width / height > 1.35 ? 5 : 3;
    const baySpan = width / bayCount;
    const archTop = Math.max(titleBottom + 4 * u, isPortrait ? titleBottom + 24 * u : top - 28 * u);
    const archSpringY = archTop + baySpan * 0.34;
    const sillY = tableTop - Math.min(82 * u, availH * 0.15);
    const bays = Array.from({ length: bayCount }, (_, i) => ({
      left: i * baySpan + baySpan * 0.075,
      right: (i + 1) * baySpan - baySpan * 0.075,
      cx: (i + 0.5) * baySpan,
      width: baySpan * 0.85,
    }));
    const piers = Array.from({ length: bayCount + 1 }, (_, i) => i * baySpan);

    // Wrought-brass hanging candle rings: flanking on widescreen, centred high nave wheel on portrait.
    const chandeliers = [];
    if (isPortrait && top - titleBottom > 120 * u) {
      chandeliers.push({
        x: centre,
        y: lerp(titleBottom + 42 * u, top - 28 * u, 0.56),
        rx: width * 0.3,
        ry: 14 * u,
        candles: 5,
      });
    } else if (!isPortrait && left > 110 * u) {
      const sideX = left * 0.5;
      const ringY = lerp(archSpringY, sillY, 0.18);
      const rx = Math.min(left * 0.34, 72 * u);
      chandeliers.push(
        { x: sideX, y: ringY, rx, ry: 10 * u, candles: 3 },
        { x: width - sideX, y: ringY, rx, ry: 10 * u, candles: 3 },
      );
    }

    const g = {
      width,
      height,
      unit: u,
      centre,
      bell,
      titleBottom,
      tableTop,
      isPortrait,
      arches: { top: archTop, springY: archSpringY, sillY, baySpan, bays, piers },
      chandeliers,
      lanterns: {
        count: digitCount,
        left,
        top,
        bottom: tableTop,
        width: totalWidth,
        step: lanternWidth + gap,
      },
      lantern: {
        width: lanternWidth,
        height: lanternHeight,
        capH,
        friezeH,
        windowTop,
        windowH,
        windowInsetX,
        windowW,
        windowArchR: windowW * 0.18,
        hearthTop: windowTop + windowH,
        hearthH: lanternHeight - (windowTop + windowH),
        candleTopY: windowTop + windowH + (lanternHeight - (windowTop + windowH)) * 0.42,
        candleWidth: clamp(lanternWidth * 0.115, 11 * u, 28 * u),
        flameSize: clamp(lanternHeight * 0.044, 7.5 * u, 25 * u),
        figures,
        digitHeight,
        digitBase,
      },
    };
    g.hallCandles = planHallCandles(g);
    return g;
  }

  /* Static background: vaulted stone hall */

  function traceArchPath(context, left, right, springY, bottom) {
    const cx = (left + right) / 2;
    const r = (right - left) / 2;
    context.beginPath();
    context.moveTo(left, bottom);
    context.lineTo(left, springY);
    context.arc(cx, springY, r, Math.PI, 0);
    context.lineTo(right, bottom);
    context.closePath();
  }

  function paintStoneCourses(context, width, height, course, colour, random) {
    context.strokeStyle = colour;
    context.lineWidth = Math.max(1, course * 0.045);
    context.beginPath();
    for (let y = course, row = 0; y < height; y += course, row += 1) {
      for (let x = (row % 2 ? 0.4 : 1.1) * course; x < width; x += course * (1.8 + random() * 1.1)) {
        if (random() < 0.46) continue;
        const end = Math.min(width, x + course * (0.9 + random() * 1.1));
        context.moveTo(x, y);
        context.lineTo(end, y);
        if (random() < 0.5) context.lineTo(end, Math.max(0, y - course));
      }
    }
    context.stroke();
  }

  function paintChandeliers(context, g, paints, isLit) {
    const { unit: u } = g;
    const brassCol = isLit ? paints.lantern.brassBright : paints.lantern.metalHi;
    const ironCol = isLit ? paints.lantern.metalHi : paints.lantern.metalMid;
    for (const ring of g.chandeliers) {
      // Suspension chain rising into the upper vault.
      context.strokeStyle = ironCol;
      context.lineWidth = 2.2 * u;
      context.beginPath();
      context.moveTo(ring.x, 0);
      context.lineTo(ring.x, ring.y - 26 * u);
      context.stroke();

      // Three angled suspension rods down to the wrought-brass ring.
      context.lineWidth = 1.6 * u;
      context.beginPath();
      for (const side of [-0.92, 0, 0.92]) {
        context.moveTo(ring.x, ring.y - 26 * u);
        context.lineTo(ring.x + ring.rx * side, ring.y + (side === 0 ? ring.ry * 0.4 : 0));
      }
      context.stroke();

      // Brass hoop with small decorative rivets.
      context.strokeStyle = brassCol;
      context.lineWidth = 4.6 * u;
      context.beginPath();
      context.ellipse(ring.x, ring.y, ring.rx * 1.04, ring.ry * 0.6, 0, 0, TAU);
      context.stroke();
    }
  }

  function paintHall(context, g, paints) {
    const { width, height, arches, unit: u } = g;
    const random = createRandom(2026);

    const wall = context.createLinearGradient(0, 0, 0, g.tableTop);
    [0, 0.35, 0.72, 1].forEach((stop, i) => wall.addColorStop(stop, paints.hall[i]));
    context.fillStyle = wall;
    context.fillRect(0, 0, width, height);

    paintStoneCourses(context, width, g.tableTop, 36 * u, paints.mortar, random);

    // Upper vaulted ceiling groin ribs sweeping from every pier into the crown.
    context.save();
    context.strokeStyle = paints.archStone[0];
    context.lineWidth = 10 * u;
    for (const pierX of arches.piers) {
      context.beginPath();
      context.moveTo(pierX, arches.springY);
      context.quadraticCurveTo(pierX, 0, pierX + arches.baySpan * 0.5, -18 * u);
      context.moveTo(pierX, arches.springY);
      context.quadraticCurveTo(pierX, 0, pierX - arches.baySpan * 0.5, -18 * u);
      context.stroke();
    }
    context.restore();

    // Recessed stone arcade bays with inner lancet tracery and bevelled voussoirs.
    for (const bay of arches.bays) {
      const r = bay.width / 2;
      const alcoveGrad = context.createLinearGradient(0, arches.springY - r, 0, arches.sillY);
      alcoveGrad.addColorStop(0, paints.alcove[0]);
      alcoveGrad.addColorStop(1, paints.alcove[1]);
      traceArchPath(context, bay.left, bay.right, arches.springY, arches.sillY);
      context.fillStyle = alcoveGrad;
      context.fill();

      context.save();
      context.clip();
      paintStoneCourses(context, width, arches.sillY, 28 * u, paints.mortar, random);
      // Subtle gothic blind-tracery rosette inside the upper arch head.
      context.strokeStyle = paints.archStone[1];
      context.lineWidth = 2.4 * u;
      context.beginPath();
      context.arc(bay.cx, arches.springY - r * 0.36, r * 0.28, 0, TAU);
      context.stroke();
      context.strokeStyle = paints.mortar;
      context.lineWidth = 16 * u;
      traceArchPath(context, bay.left, bay.right, arches.springY, arches.sillY);
      context.stroke();
      context.restore();

      const stones = 13;
      const outerR = r + 22 * u;
      for (let i = 0; i < stones; i += 1) {
        const a0 = Math.PI + (i / stones) * Math.PI;
        const a1 = Math.PI + ((i + 1) / stones) * Math.PI;
        const isKey = i === (stones - 1) / 2;
        context.beginPath();
        context.arc(bay.cx, arches.springY, outerR + (isKey ? 9 * u : 0), a0 + 0.012, a1 - 0.012);
        context.arc(bay.cx, arches.springY, r, a1 - 0.015, a0 + 0.015, true);
        context.closePath();
        context.fillStyle = paints.archStone[i % 2];
        context.fill();
      }
    }

    // Carved stone pilasters & capitals between bays.
    const pierW = arches.baySpan * 0.145;
    for (const pierX of arches.piers) {
      const grad = context.createLinearGradient(pierX - pierW / 2, 0, pierX + pierW / 2, 0);
      grad.addColorStop(0, paints.archStone[1]);
      grad.addColorStop(0.5, paints.archStone[0]);
      grad.addColorStop(1, paints.archStone[1]);
      context.fillStyle = grad;
      context.fillRect(pierX - pierW / 2, arches.springY, pierW, g.tableTop - arches.springY);
      // Subtle vertical stone fluting groove.
      context.strokeStyle = paints.mortar;
      context.lineWidth = 2 * u;
      context.beginPath();
      context.moveTo(pierX, arches.springY + 12 * u);
      context.lineTo(pierX, arches.sillY);
      context.stroke();
      // Carved stone capital.
      context.fillStyle = paints.archStone[2];
      context.fillRect(pierX - pierW * 0.66, arches.springY - 11 * u, pierW * 1.32, 12 * u);
      context.fillStyle = paints.archStone[1];
      context.fillRect(pierX - pierW * 0.56, arches.springY + 1 * u, pierW * 1.12, 8 * u);
    }

    // Continuous stone arcade sill ledge where the back rows of candles rest.
    context.fillStyle = paints.archStone[2];
    context.fillRect(0, arches.sillY, width, 8 * u);
    context.fillStyle = paints.archStone[1];
    context.fillRect(0, arches.sillY + 8 * u, width, g.tableTop - arches.sillY);

    paintChandeliers(context, g, paints, false);

    // Unlit beeswax candle bodies and brass wall sconces (flames are painted live).
    for (const candle of g.hallCandles) {
      if (candle.tier === 0) continue;
      if (candle.tier === 2 && candle.sconceX !== undefined) {
        context.strokeStyle = paints.lantern.metalHi;
        context.lineWidth = 2.6 * u;
        context.beginPath();
        context.moveTo(candle.sconceX, candle.sconceY + 15 * u);
        context.quadraticCurveTo(candle.x, candle.sconceY + 10 * u, candle.x, candle.footY);
        context.stroke();
      }
      context.fillStyle = paints.lantern.metalHi;
      context.fillRect(candle.x - candle.radius * 1.55, candle.footY - 2 * u, candle.radius * 3.1, 3.6 * u);
      const waxGrad = context.createLinearGradient(candle.x - candle.radius, 0, candle.x + candle.radius, 0);
      waxGrad.addColorStop(0, paints.lantern.waxShade);
      waxGrad.addColorStop(0.42, paints.lantern.wax);
      waxGrad.addColorStop(1, paints.lantern.waxShade);
      context.fillStyle = waxGrad;
      context.fillRect(candle.x - candle.radius, candle.y, candle.radius * 2, candle.height);
    }

    context.fillStyle = context.createPattern(paintGrain(paints.isDay), 'repeat');
    context.fillRect(0, 0, width, height);
  }

  function paintHallLit(context, g, paints) {
    const { width, height, arches, unit: u } = g;
    const warmWash = context.createRadialGradient(
      g.centre, g.tableTop * 0.72, 20 * u, g.centre, g.tableTop * 0.48, Math.max(width, height) * 0.82,
    );
    warmWash.addColorStop(0, paints.gold(paints.isDay ? 0.62 : 0.76));
    warmWash.addColorStop(0.45, paints.amber(paints.isDay ? 0.38 : 0.48));
    warmWash.addColorStop(0.86, paints.ember(paints.isDay ? 0.16 : 0.26));
    warmWash.addColorStop(1, paints.ember(0));
    context.fillStyle = warmWash;
    context.fillRect(0, 0, width, height);

    const halo = softGlow(paints.gold, 0.8);
    for (const bay of arches.bays) {
      const r = bay.width / 2;
      context.save();
      traceArchPath(context, bay.left, bay.right, arches.springY, arches.sillY);
      context.clip();
      const bayGlow = context.createRadialGradient(bay.cx, arches.sillY, 10 * u, bay.cx, arches.springY + r * 0.35, bay.width * 1.2);
      bayGlow.addColorStop(0, paints.pale(0.62));
      bayGlow.addColorStop(0.44, paints.gold(0.38));
      bayGlow.addColorStop(1, paints.amber(0.08));
      context.fillStyle = bayGlow;
      context.fillRect(bay.left, arches.springY - r, bay.width, arches.sillY - (arches.springY - r));
      context.restore();

      context.strokeStyle = paints.gold(0.75);
      context.lineWidth = 4.2 * u;
      context.beginPath();
      context.arc(bay.cx, arches.springY, r + 1 * u, Math.PI, 0);
      context.stroke();
    }

    const pierW = arches.baySpan * 0.145;
    for (const pierX of arches.piers) {
      context.fillStyle = paints.gold(0.72);
      context.fillRect(pierX - pierW * 0.66, arches.springY - 11 * u, pierW * 1.32, 3.5 * u);
    }
    const sillRim = context.createLinearGradient(0, arches.sillY - 4 * u, 0, arches.sillY + 14 * u);
    sillRim.addColorStop(0, paints.pale(0.78));
    sillRim.addColorStop(0.5, paints.gold(0.42));
    sillRim.addColorStop(1, paints.amber(0));
    context.fillStyle = sillRim;
    context.fillRect(0, arches.sillY - 2 * u, width, 16 * u);

    paintChandeliers(context, g, paints, true);

    for (const candle of g.hallCandles) {
      if (candle.tier === 0) continue;
      const spread = candle.flameSize * 15;
      context.globalAlpha = candle.tier === 3 ? 0.42 : 0.54;
      context.drawImage(halo, candle.x - spread / 2, candle.y - spread * 0.55, spread, spread);
    }
    context.globalAlpha = 1;
  }

  /* Foreground: oak table, lush fir garland, cast-brass bell cradle */

  function paintFirSprig(context, x, y, angle, length, u, fir, random) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.strokeStyle = fir.cone;
    context.lineWidth = 2.4 * u;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(length, 0);
    context.stroke();

    const needles = Math.max(14, Math.round(length / (4.1 * u)));
    const layers = [
      [fir.deep, 1.15, 2.5 * u],
      [fir.mid, 0.94, 1.9 * u],
      [fir.bright, 0.7, 1.35 * u],
    ];
    for (const [colour, reachScale, strokeW] of layers) {
      context.strokeStyle = colour;
      context.lineWidth = strokeW;
      context.lineCap = 'round';
      context.beginPath();
      for (let i = 0; i < needles; i += 1) {
        const t = i / needles;
        const bx = t * length;
        const taper = Math.sin(Math.min(1, t * 0.88 + 0.12) * Math.PI);
        const nLen = (14 + random() * 11) * u * taper * reachScale;
        for (const side of [-1, 1]) {
          const spread = (0.52 + random() * 0.38) * side;
          context.moveTo(bx, 0);
          context.lineTo(bx + Math.cos(spread) * nLen, Math.sin(spread) * nLen);
        }
      }
      context.stroke();
    }
    context.restore();
  }

  function paintPinecone(context, x, y, size, angle, fir) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.fillStyle = fir.cone;
    context.beginPath();
    context.ellipse(0, 0, size * 0.72, size, 0, 0, TAU);
    context.fill();
    context.strokeStyle = fir.coneRim;
    context.lineWidth = Math.max(1, size * 0.1);
    for (let row = -2; row <= 2; row += 1) {
      const ry = row * size * 0.34;
      const rw = size * 0.56 * Math.cos((row / 3.2) * (Math.PI / 2));
      context.beginPath();
      context.arc(0, ry, Math.max(1, rw), 0.15 * Math.PI, 0.85 * Math.PI);
      context.stroke();
    }
    context.restore();
  }

  function paintTable(context, g, paints) {
    const { width, height, tableTop, bell, unit: u } = g;
    const random = createRandom(512);
    const slabH = 20 * u;

    // Outer table wing candles in brass candlesticks.
    for (const candle of g.hallCandles) {
      if (candle.tier !== 0) continue;
      context.fillStyle = paints.lantern.brassBright;
      context.beginPath();
      context.roundRect(candle.x - candle.radius * 1.8, tableTop - 6 * u, candle.radius * 3.6, 7 * u, 2 * u);
      context.fill();
      const waxGrad = context.createLinearGradient(candle.x - candle.radius, 0, candle.x + candle.radius, 0);
      waxGrad.addColorStop(0, paints.lantern.waxShade);
      waxGrad.addColorStop(0.4, paints.lantern.wax);
      waxGrad.addColorStop(1, paints.lantern.waxShade);
      context.fillStyle = waxGrad;
      context.fillRect(candle.x - candle.radius, candle.y, candle.radius * 2, candle.height);
    }

    // Long oak tabletop surface and bevelled bullnose lip.
    const topGrad = context.createLinearGradient(0, tableTop - 4 * u, 0, tableTop + slabH);
    topGrad.addColorStop(0, paints.table.trim);
    topGrad.addColorStop(0.35, paints.table.top);
    topGrad.addColorStop(1, paints.table.deep);
    context.fillStyle = topGrad;
    context.fillRect(0, tableTop, width, slabH);

    // Lower oak table apron.
    const apronGrad = context.createLinearGradient(0, tableTop + slabH, 0, height);
    apronGrad.addColorStop(0, paints.table.front);
    apronGrad.addColorStop(1, paints.table.deep);
    context.fillStyle = apronGrad;
    context.fillRect(0, tableTop + slabH, width, height - (tableTop + slabH));

    // Recessed Gothic-style oak panels with warm bevelled inner mouldings.
    const panelTop = tableTop + slabH + 22 * u;
    const panelBottom = height - 16 * u;
    if (panelBottom - panelTop > 26 * u) {
      const panelW = 196 * u;
      for (const side of [-1, 1]) {
        for (let step = 0; step < 5; step += 1) {
          const px = side < 0
            ? bell.left - 54 * u - (step + 1) * (panelW + 24 * u)
            : bell.right + 54 * u + step * (panelW + 24 * u);
          if (px + panelW < -20 || px > width + 20) continue;
          context.fillStyle = paints.table.panel;
          context.fillRect(px, panelTop, panelW, panelBottom - panelTop);
          context.strokeStyle = paints.table.deep;
          context.lineWidth = 3 * u;
          context.strokeRect(px, panelTop, panelW, panelBottom - panelTop);
          context.strokeStyle = paints.table.trim;
          context.lineWidth = 2 * u;
          context.strokeRect(px + 7 * u, panelTop + 7 * u, panelW - 14 * u, panelBottom - panelTop - 14 * u);
        }
      }
    }

    // Lush fir garland draped across the table edge, parting gently around the brass bell.
    const swagY = (x) => {
      const distBell = Math.abs(x - g.centre);
      const dip = distBell < bell.width * 0.72
        ? -4 * u
        : Math.sin((distBell / (230 * u)) * Math.PI) * 20 * u;
      return tableTop + 16 * u + Math.max(0, dip);
    };

    const stepX = 30 * u;
    for (let x = -24 * u; x <= width + 24 * u; x += stepX) {
      const distBell = Math.abs(x - g.centre);
      if (distBell < bell.width * 0.44) continue;
      const gy = swagY(x);
      const dir = x < g.centre ? -1 : 1;
      paintFirSprig(context, x, gy, dir * 0.24 + (random() - 0.5) * 0.36, (56 + random() * 26) * u, u, paints.fir, random);
      paintFirSprig(context, x, gy + 7 * u, Math.PI - dir * 0.22 + (random() - 0.5) * 0.32, (48 + random() * 22) * u, u, paints.fir, random);
    }

    // Subtle woven gold ribbon looping gracefully along the garland.
    context.save();
    context.strokeStyle = paints.gold(0.55);
    context.lineWidth = 3.2 * u;
    context.beginPath();
    for (const side of [-1, 1]) {
      const startX = g.centre + side * bell.width * 0.58;
      const endX = side < 0 ? 0 : width;
      const spans = 6;
      for (let s = 0; s < spans; s += 1) {
        const x0 = lerp(startX, endX, s / spans);
        const x1 = lerp(startX, endX, (s + 1) / spans);
        context.moveTo(x0, swagY(x0) - 2 * u);
        context.quadraticCurveTo((x0 + x1) / 2, swagY((x0 + x1) / 2) + 14 * u, x1, swagY(x1) - 1 * u);
      }
    }
    context.stroke();
    context.restore();

    // Pinecones, brass beads, and subtle winter berries nestled in the fir boughs.
    for (let x = 58 * u; x < width - 58 * u; x += 136 * u) {
      if (Math.abs(x - g.centre) < bell.width * 0.65) continue;
      const gy = swagY(x) + 5 * u;
      paintPinecone(context, x, gy, 12.5 * u, (random() - 0.5) * 0.8, paints.fir);
      for (const [ox, oy, isBerry] of [[-15, -5, true], [-20, 2, false], [-12, 5, true]]) {
        context.fillStyle = isBerry ? paints.fir.berry : paints.lantern.brassBright;
        context.beginPath();
        context.arc(x + ox * u, gy + oy * u, 3.6 * u, 0, TAU);
        context.fill();
      }
    }

    // Sculpted brass bell finial crown and flared rim cradle around #spin.
    const bellCx = (bell.left + bell.right) / 2;
    const bellW = bell.width;
    const bellH = bell.bottom - bell.top;
    const handleBaseY = bell.top + 3 * u;

    // Turned brass bell finial collar & knop above the dome.
    context.fillStyle = paints.brassButton.lo;
    context.beginPath();
    context.ellipse(bellCx, handleBaseY, bellW * 0.19, 6.5 * u, 0, 0, TAU);
    context.fill();
    context.fillStyle = paints.brassButton.base;
    context.beginPath();
    context.arc(bellCx, handleBaseY - 12 * u, 9.5 * u, 0, TAU);
    context.fill();
    context.strokeStyle = paints.brassButton.rim;
    context.lineWidth = 1.6 * u;
    context.stroke();
    context.fillStyle = paints.brassButton.hi;
    context.beginPath();
    context.arc(bellCx - 2.8 * u, handleBaseY - 14.5 * u, 3.2 * u, 0, TAU);
    context.fill();

    // Flared brass bell lip & clapper beneath #spin.
    const lipY = bell.bottom - 2 * u;
    context.fillStyle = paints.table.deep;
    context.beginPath();
    context.ellipse(bellCx, lipY + 12 * u, bellW * 0.64, 12 * u, 0, 0, TAU);
    context.fill();

    context.fillStyle = paints.brassButton.lo;
    context.beginPath();
    context.arc(bellCx, lipY + 8 * u, Math.max(6.5 * u, bellH * 0.072), 0, TAU);
    context.fill();
    context.fillStyle = paints.brassButton.hi;
    context.beginPath();
    context.arc(bellCx - 2.6 * u, lipY + 5.8 * u, Math.max(2.6 * u, bellH * 0.028), 0, TAU);
    context.fill();

    const lipGrad = context.createLinearGradient(bellCx - bellW * 0.58, 0, bellCx + bellW * 0.58, 0);
    lipGrad.addColorStop(0, paints.brassButton.lo);
    lipGrad.addColorStop(0.32, paints.brassButton.hi);
    lipGrad.addColorStop(0.55, paints.brassButton.base);
    lipGrad.addColorStop(1, paints.brassButton.lo);
    context.fillStyle = lipGrad;
    context.beginPath();
    context.roundRect(bellCx - bellW * 0.58, lipY - 4 * u, bellW * 1.16, 10.5 * u, 5 * u);
    context.fill();
    context.strokeStyle = paints.brassButton.rim;
    context.lineWidth = 2 * u;
    context.stroke();
  }

  function paintTableLit(context, g, paints) {
    const { width, tableTop, unit: u } = g;
    const sheen = context.createLinearGradient(0, tableTop - 3 * u, 0, tableTop + 42 * u);
    sheen.addColorStop(0, paints.pale(0.72));
    sheen.addColorStop(0.34, paints.gold(0.4));
    sheen.addColorStop(1, paints.amber(0));
    context.fillStyle = sheen;
    context.fillRect(0, tableTop - 3 * u, width, 45 * u);

    const halo = softGlow(paints.gold, 0.6);
    for (let i = 0; i < g.lanterns.count; i += 1) {
      const cx = g.lanterns.left + g.lantern.width / 2 + i * g.lanterns.step;
      const spread = g.lantern.width * 1.45;
      context.drawImage(halo, cx - spread / 2, tableTop - spread * 0.14, spread, spread * 0.4);
    }
  }

  /* Punched-metal & parchment lantern shell (prerendered once per layout) */

  function traceLanternWindow(context, x, y, w, h, archR) {
    const r = Math.min(archR, w * 0.45);
    context.beginPath();
    context.moveTo(x, y + h);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h);
    context.closePath();
  }

  function paintLanternShell(g, paints, scale, isLit) {
    const {
      width, height, capH, friezeH, windowTop, windowH, windowInsetX, windowW, windowArchR,
      hearthTop, hearthH, candleTopY, candleWidth,
    } = g.lantern;
    const padX = width * 0.08;
    const padY = height * 0.03;
    const canvas = createCanvas((width + padX * 2) * scale, (height + padY * 2) * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    context.translate(padX, padY);

    const { metalDark, metalMid, metalHi, brassBright, faceDark, faceMid, faceWarm, wax, waxShade } = paints.lantern;
    const frameEdge = isLit ? brassBright : metalHi;
    const frameBody = isLit ? metalHi : metalMid;
    const line = Math.max(1.2, width * 0.01);
    const cx = width / 2;

    // 1. Turned brass suspension ring & sculpted cupola chimney dome.
    const ringR = Math.min(capH * 0.24, width * 0.072);
    context.strokeStyle = frameEdge;
    context.lineWidth = line * 2.5;
    context.beginPath();
    context.arc(cx, ringR + line * 1.4, ringR, 0, TAU);
    context.stroke();

    const domeGrad = context.createLinearGradient(width * 0.1, 0, width * 0.9, 0);
    domeGrad.addColorStop(0, metalDark);
    domeGrad.addColorStop(0.28, frameBody);
    domeGrad.addColorStop(0.52, frameEdge);
    domeGrad.addColorStop(0.78, metalMid);
    domeGrad.addColorStop(1, metalDark);
    context.fillStyle = domeGrad;
    context.beginPath();
    context.moveTo(width * 0.035, capH);
    context.bezierCurveTo(width * 0.12, capH * 0.56, width * 0.28, capH * 0.34, cx - width * 0.11, ringR * 2.05);
    context.lineTo(cx + width * 0.11, ringR * 2.05);
    context.bezierCurveTo(width * 0.72, capH * 0.34, width * 0.88, capH * 0.56, width * 0.965, capH);
    context.closePath();
    context.fill();
    context.strokeStyle = metalDark;
    context.lineWidth = line * 1.4;
    context.stroke();

    // Punched-metal starlight & diamond vents across the chimney dome.
    const ventCount = 7;
    context.fillStyle = isLit ? paints.pale(0.96) : paints.amber(0.42);
    for (let i = 0; i < ventCount; i += 1) {
      const share = i / (ventCount - 1);
      const vx = lerp(width * 0.2, width * 0.8, share);
      const vy = capH * (0.76 - 0.14 * Math.sin(share * Math.PI));
      const vr = Math.max(2, width * (i % 2 === 1 ? 0.022 : 0.015));
      context.beginPath();
      context.moveTo(vx, vy - vr * 1.45);
      context.lineTo(vx + vr, vy);
      context.lineTo(vx, vy + vr * 1.45);
      context.lineTo(vx - vr, vy);
      context.closePath();
      context.fill();
    }

    // Flared brass cornice roof lip.
    context.fillStyle = domeGrad;
    context.beginPath();
    context.roundRect(width * 0.01, capH - line * 1.4, width * 0.98, friezeH * 0.7, line * 2);
    context.fill();

    // 2. Main bronze-and-brass body housing the arched parchment drum window.
    const bodyGrad = context.createLinearGradient(0, 0, width, 0);
    bodyGrad.addColorStop(0, metalDark);
    bodyGrad.addColorStop(0.09, frameBody);
    bodyGrad.addColorStop(0.91, frameBody);
    bodyGrad.addColorStop(1, metalDark);
    context.fillStyle = bodyGrad;
    context.fillRect(width * 0.045, capH + friezeH * 0.45, width * 0.91, height - capH - friezeH * 0.45 - hearthH * 0.16);

    // Punched-metal dot gallery directly above the parchment arch.
    const holes = 11;
    context.fillStyle = isLit ? paints.gold(0.95) : paints.amber(0.32);
    for (let i = 0; i < holes; i += 1) {
      const hx = lerp(windowInsetX + windowW * 0.05, windowInsetX + windowW * 0.95, i / (holes - 1));
      context.beginPath();
      context.arc(hx, windowTop - friezeH * 0.22, Math.max(1.4, friezeH * 0.18), 0, TAU);
      context.fill();
    }

    // Arched translucent parchment window with cylindrical inner-drum shading.
    context.save();
    traceLanternWindow(context, windowInsetX, windowTop, windowW, windowH, windowArchR);
    const paneGrad = context.createLinearGradient(windowInsetX, 0, windowInsetX + windowW, 0);
    paneGrad.addColorStop(0, faceDark);
    paneGrad.addColorStop(0.18, isLit ? faceWarm : faceMid);
    paneGrad.addColorStop(0.5, isLit ? ink(0.31, 0.082, paints.goldHue - 12) : ink(0.21, 0.046, 58));
    paneGrad.addColorStop(0.82, isLit ? faceWarm : faceMid);
    paneGrad.addColorStop(1, faceDark);
    context.fillStyle = paneGrad;
    context.fill();

    // Warm candlelight rising gently from the lower candle onto the bottom of the parchment.
    context.clip();
    const hearthGlow = context.createRadialGradient(
      cx, windowTop + windowH + windowH * 0.08, 4, cx, windowTop + windowH * 0.9, windowW * 0.95,
    );
    hearthGlow.addColorStop(0, paints.gold(isLit ? 0.45 : 0.24));
    hearthGlow.addColorStop(0.55, paints.amber(isLit ? 0.18 : 0.08));
    hearthGlow.addColorStop(1, paints.amber(0));
    context.fillStyle = hearthGlow;
    context.fillRect(windowInsetX, windowTop, windowW, windowH);
    context.restore();

    // Double brass window trim framing the arched pane.
    context.strokeStyle = frameEdge;
    context.lineWidth = line * 2;
    traceLanternWindow(context, windowInsetX, windowTop, windowW, windowH, windowArchR);
    context.stroke();

    // Vertical brass side mullions with decorative studs.
    for (const mx of [width * 0.066, width * 0.934]) {
      context.fillStyle = frameEdge;
      context.fillRect(mx - line * 0.7, windowTop, line * 1.4, windowH);
      for (let s = 0; s < 5; s += 1) {
        const sy = lerp(windowTop + windowH * 0.12, windowTop + windowH * 0.88, s / 4);
        context.beginPath();
        context.arc(mx, sy, line * 1.35, 0, TAU);
        context.fill();
      }
    }

    // 3. Lower candle hearth & turned brass pedestal foot.
    const sillH = hearthH * 0.14;
    context.fillStyle = domeGrad;
    context.fillRect(width * 0.025, hearthTop, width * 0.95, sillH);

    const alcoveW = width * 0.58;
    const alcoveLeft = cx - alcoveW / 2;
    const alcoveBottom = height - hearthH * 0.16;
    context.fillStyle = metalDark;
    context.beginPath();
    context.moveTo(alcoveLeft, alcoveBottom);
    context.lineTo(alcoveLeft, hearthTop + sillH + alcoveW * 0.18);
    context.quadraticCurveTo(cx, hearthTop + sillH - alcoveW * 0.04, alcoveLeft + alcoveW, hearthTop + sillH + alcoveW * 0.18);
    context.lineTo(alcoveLeft + alcoveW, alcoveBottom);
    context.closePath();
    context.fill();
    context.strokeStyle = frameEdge;
    context.lineWidth = line * 1.4;
    context.stroke();

    // Brass drip saucer & sculpted beeswax pillar seated in the hearth.
    const candleBottom = alcoveBottom - hearthH * 0.06;
    const candleH = Math.max(10, candleBottom - candleTopY);
    context.fillStyle = frameEdge;
    context.beginPath();
    context.ellipse(cx, candleBottom, candleWidth * 1.18, Math.max(3, hearthH * 0.055), 0, 0, TAU);
    context.fill();

    const waxGrad = context.createLinearGradient(cx - candleWidth / 2, 0, cx + candleWidth / 2, 0);
    waxGrad.addColorStop(0, waxShade);
    waxGrad.addColorStop(0.38, wax);
    waxGrad.addColorStop(1, waxShade);
    context.fillStyle = waxGrad;
    context.beginPath();
    context.roundRect(cx - candleWidth / 2, candleTopY, candleWidth, candleH, [candleWidth * 0.2, candleWidth * 0.2, 2, 2]);
    context.fill();

    context.fillStyle = paints.pale(0.86);
    context.beginPath();
    context.ellipse(cx, candleTopY + 1.5, candleWidth * 0.45, Math.max(1.8, candleWidth * 0.14), 0, 0, TAU);
    context.fill();

    // Stepped brass pedestal foot resting solidly on the table.
    context.fillStyle = domeGrad;
    context.beginPath();
    context.roundRect(0, height - hearthH * 0.17, width, hearthH * 0.17, [line * 2.5, line * 2.5, 0, 0]);
    context.fill();
    context.strokeStyle = metalDark;
    context.lineWidth = line * 1.2;
    context.stroke();

    return { canvas, padX, padY };
  }

  /* Prerendered luminous digit sprites (bright gold, dim ember for draught, and stone-wall projection) */

  function paintDigitSprites(g, paints, scale) {
    const { windowW, windowH, digitHeight, figures } = g.lantern;
    const spec = {
      width: windowW,
      digitHeight,
      digitBase: (windowH + digitHeight) / 2,
      figures,
    };

    const frontLit = DIGITS.map((digit) => {
      const canvas = createCanvas(windowW * scale, windowH * scale);
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.shadowColor = paints.gold(0.88);
      context.shadowBlur = Math.max(8, digitHeight * 0.085);
      drawDigit(context, digit, spec, paints.pale(1));
      context.shadowBlur = 0;
      drawDigit(context, digit, spec, paints.pale(1));
      return canvas;
    });

    const frontDim = DIGITS.map((digit) => {
      const canvas = createCanvas(windowW * scale, windowH * scale);
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.shadowColor = paints.ember(0.75);
      context.shadowBlur = Math.max(6, digitHeight * 0.06);
      drawDigit(context, digit, spec, paints.amber(0.92));
      return canvas;
    });

    // Unlit punched-metal cut-out numeral for the resting lantern before the first draw.
    const frontIdle = DIGITS.map((digit) => {
      const canvas = createCanvas(windowW * scale, windowH * scale);
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      const fill = context.createLinearGradient(0, (windowH - digitHeight) / 2, 0, (windowH + digitHeight) / 2);
      fill.addColorStop(0, paints.amber(0.11));
      fill.addColorStop(0.65, paints.amber(0.2));
      fill.addColorStop(1, paints.gold(0.34));
      drawDigit(context, digit, spec, fill);
      // Engraved stencil rim catching quiet light from the hearth candle below.
      const { left, right } = figures.boxes[digit];
      const fScale = digitHeight / figures.height;
      context.save();
      context.translate(windowW / 2, spec.digitBase);
      context.scale(fScale, fScale);
      context.font = figures.font;
      context.textAlign = 'left';
      context.textBaseline = 'alphabetic';
      context.lineWidth = Math.max(2.2, figures.height * 0.015);
      context.strokeStyle = paints.gold(0.46);
      context.strokeText(String(digit), (left - right) / 2, -figures.descent);
      context.restore();
      return canvas;
    });

    // Generous padding plus a radial alpha mask guarantees the projected wall digit fades
    // to exact zero on all sides with no rectangular canvas edge ever visible on the stone.
    const padX = Math.ceil(windowW * 0.42);
    const padY = Math.ceil(windowH * 0.36);
    const wallW = windowW + padX * 2;
    const wallH = windowH + padY * 2;
    const wallSpec = {
      width: wallW,
      digitHeight,
      digitBase: padY + (windowH + digitHeight) / 2,
      figures,
    };
    const wallProj = DIGITS.map((digit) => {
      const canvas = createCanvas(wallW * scale, wallH * scale);
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.shadowColor = paints.gold(0.85);
      context.shadowBlur = Math.max(16, digitHeight * 0.16);
      drawDigit(context, digit, wallSpec, paints.gold(0.75));
      context.shadowBlur = 0;
      context.globalCompositeOperation = 'destination-in';
      const cx = wallW / 2;
      const cy = wallH / 2;
      context.save();
      context.translate(cx, cy);
      context.scale(1, wallH / wallW);
      const feather = context.createRadialGradient(0, 0, wallW * 0.1, 0, 0, wallW * 0.48);
      feather.addColorStop(0, 'rgb(0 0 0 / 1)');
      feather.addColorStop(0.58, 'rgb(0 0 0 / 0.82)');
      feather.addColorStop(0.82, 'rgb(0 0 0 / 0.24)');
      feather.addColorStop(1, 'rgb(0 0 0 / 0)');
      context.fillStyle = feather;
      context.fillRect(-wallW, -wallW, wallW * 2, wallW * 2);
      context.restore();
      context.globalCompositeOperation = 'source-over';
      return canvas;
    });

    return {
      frontLit,
      frontDim,
      frontIdle,
      wallProj,
      wallRatioX: wallW / windowW,
      wallRatioY: wallH / windowH,
    };
  }

  /* Sound: breath of flame, low held string tone, small lantern bells, warm final chord */

  function createCues({ tone, thud, ringBell, sweep, loop, now, isAudible }) {
    const BELL_NOTES = [587.33, 659.25, 739.99, 880, 987.77];
    let stringDrone = null;
    let lastPulseAt = -Infinity;

    function stopDrone() {
      if (!stringDrone) return;
      try {
        stringDrone.stop(now());
      } catch {
        // Ignore stopped handles after audio context reset.
      }
      stringDrone = null;
    }

    function startDrone(at) {
      stopDrone();
      stringDrone = loop({
        seconds: 4,
        at,
        paint(samples, sampleRate) {
          const total = samples.length;
          // Exact integer cycles over 4 s keep the bowed string loop click-free.
          const f1 = Math.round(146.83 * 4) / 4;
          const f2 = Math.round(220.0 * 4) / 4;
          const f3 = Math.round(293.66 * 4) / 4;
          const vibHz = 1.25;
          for (let i = 0; i < total; i += 1) {
            const t = i / sampleRate;
            const vib = 0.0028 * Math.sin(TAU * vibHz * t);
            const s1 = Math.sin(TAU * f1 * t + vib * 12);
            const s2 = 0.42 * Math.sin(TAU * f2 * t + vib * 8);
            const s3 = 0.22 * Math.sin(TAU * f3 * t);
            const s4 = 0.1 * Math.sin(TAU * f1 * 3 * t);
            const breathe = 0.88 + 0.12 * Math.sin(TAU * 0.25 * t);
            samples[i] = (s1 + s2 + s3 + s4) * 0.11 * breathe;
          }
        },
      });
      if (stringDrone) stringDrone.level(0.58, at, 0.75);
    }

    return {
      started() {
        const at = now();
        lastPulseAt = -Infinity;
        sweep({ from: 210, to: 720, at, seconds: 0.72, peak: 0.22 });
        sweep({ from: 420, to: 1180, at: at + 0.18, seconds: 0.65, peak: 0.12 });
        startDrone(at);
      },
      pulse(slowness) {
        const at = now();
        if (!isAudible()) return;
        const minGap = slowness > 0 ? 0.11 : 0.15;
        if (Math.abs(at - lastPulseAt) < minGap) return;
        lastPulseAt = at;

        if (slowness > 0) {
          sweep({ from: 260, to: 140, at, seconds: 0.24, peak: 0.1 + 0.14 * slowness });
          tone({
            type: 'sine', from: 110, to: 82.41, at, peak: 0.16 + 0.22 * slowness, attack: 0.015, decay: 0.3,
          });
          if (stringDrone) stringDrone.level(lerp(0.52, 0.22, slowness), at, 0.22);
          return;
        }
        thud({ frequency: 380, sharpness: 1.4, at, peak: 0.1, decay: 0.07 });
      },
      settling(seconds) {
        const at = now();
        sweep({ from: 360, to: 220, at, seconds: Math.min(0.9, seconds * 0.25), peak: 0.12 });
      },
      revealed(index, isLast) {
        const at = now();
        if (!isLast) {
          const note = BELL_NOTES[index % BELL_NOTES.length];
          ringBell(note, at, 0.24, 1.9);
          sweep({ from: 290, to: 960, at, seconds: 0.28, peak: 0.15 });
          return;
        }
        if (stringDrone) stringDrone.level(0.76, at, 0.35);
        sweep({ from: 240, to: 1580, at, seconds: 1.35, peak: 0.22 });
        ringBell(293.66, at, 0.28, 3.2);
        ringBell(587.33, at + 0.03, 0.24, 2.8);
        ringBell(880.0, at + 0.07, 0.18, 2.5);
        const chord = [
          [146.83, 'triangle', 0.18, 0.08, 3.1],
          [220.0, 'triangle', 0.14, 0.1, 3.0],
          [293.66, 'sine', 0.18, 0.1, 3.1],
          [369.99, 'sine', 0.15, 0.12, 2.9],
          [440.0, 'sine', 0.14, 0.14, 2.8],
          [659.25, 'sine', 0.09, 0.18, 2.6],
        ];
        for (const [freq, type, peak, attack, decay] of chord) {
          tone({ type, from: freq, at, peak, attack, hold: 0.45, decay });
        }
      },
      finished() {
        stopDrone();
      },
      stopped() {
        stopDrone();
      },
    };
  }

  /* Show */

  function createCandlesShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    for (const name of ['hall', 'hall-lit', 'back', 'table', 'table-lit', 'front']) {
      canvases[name] = createCanvas(1, 1, `layer candles-${name}`);
      layer.append(canvases[name]);
    }
    const backCtx = canvases.back.getContext('2d');
    const frontCtx = canvases.front.getContext('2d');
    const cues = createCues(blocks);

    let g = null;
    let paints = null;
    let art = null;
    let scale = 1;
    let act = null;
    let lastDigits = null;
    let shown = null;
    let needsWarmUp = false;
    let warmUpFrame = 0;

    function paintLayer(name, paint, top = 0) {
      const canvas = canvases[name];
      canvas.width = Math.round(g.width * scale);
      canvas.height = Math.round((g.height - top) * scale);
      canvas.style.top = `${top}px`;
      canvas.style.height = `${canvas.height / scale}px`;
      const context = canvas.getContext('2d');
      context.scale(scale, scale);
      context.translate(0, -top);
      paint(context);
    }

    function setLayerOpacity(name, opacity) {
      const { style } = canvases[name];
      style.visibility = opacity < 0.004 ? 'hidden' : 'visible';
      style.opacity = clamp(opacity, 0, 1).toFixed(3);
    }

    function createArt() {
      const random = createRandom(707);
      return {
        amberGlow: softGlow(paints.amber, 0.92),
        goldGlow: softGlow(paints.gold, 0.96),
        paleGlow: softGlow(paints.pale, 0.96),
        beams: paintHallBeams(paints),
        shellDim: paintLanternShell(g, paints, scale, false),
        shellLit: paintLanternShell(g, paints, scale, true),
        digits: paintDigitSprites(g, paints, scale),
        wisps: Array.from({ length: 7 }, (_, i) => ({
          phase: i / 7 + random() * 0.06,
          speed: 0.34 + random() * 0.22,
          arcBias: 0.1 + random() * 0.24,
          size: 0.72 + random() * 0.26,
          seed: random() * TAU,
        })),
        motes: Array.from({ length: 48 }, () => ({
          x: random(),
          phase: random(),
          pace: 0.1 + random() * 0.16,
          sway: (12 + random() * 28) * g.unit,
          size: (4.5 + random() ** 2 * 11) * Math.max(0.65, g.unit),
          reach: 0.45 + random() * 0.45,
        })),
      };
    }

    /* Drawing helpers */

    function putGlow(context, sprite, x, y, w, h, alpha) {
      if (alpha <= 0.004) return;
      context.globalAlpha = clamp(alpha, 0, 1);
      context.drawImage(sprite, x - w / 2, y - h / 2, w, h);
      context.globalAlpha = 1;
    }

    // Throws the rotating drum figure softly onto the stone arch behind each lantern
    // (feathered to zero on all sides) and crisply onto the arched front parchment screen.
    function drawProjectedDigits(slot, lx, ly) {
      const { windowInsetX, windowTop, windowW, windowH, windowArchR } = g.lantern;
      const wx = lx + windowInsetX;
      const wy = ly + windowTop;
      const cx = wx + windowW / 2;
      const cy = wy + windowH / 2;

      // 1. Faint feathered light-figure cast onto the stone arch behind the lantern.
      if (slot.wallAlpha > 0.008) {
        const projScale = 1.48;
        const baseW = windowW * projScale;
        const baseH = windowH * projScale;
        const pw = baseW * art.digits.wallRatioX;
        const ph = baseH * art.digits.wallRatioY;
        const py = ly + windowH * 0.1;
        drawDrumPair(backCtx, art.digits.wallProj, slot, cx, py, pw, ph, slot.wallAlpha, 0.2, baseH * 0.62);
      }

      // 2. Front arched parchment window.
      frontCtx.save();
      traceLanternWindow(frontCtx, wx + 1, wy + 1, windowW - 2, windowH - 2, windowArchR);
      frontCtx.clip();

      if (slot.glow > 0.01) {
        putGlow(frontCtx, art.goldGlow, cx, cy, windowW * 1.7, windowH * 1.4, slot.glow * 0.66);
        putGlow(frontCtx, art.paleGlow, cx, cy, windowW * 1.08, windowH * 0.92, slot.glow * 0.36);
      }

      if (slot.isIdleCutout) {
        frontCtx.globalAlpha = clamp(slot.digitAlpha, 0, 1);
        frontCtx.drawImage(art.digits.frontIdle[slot.figure], wx, wy, windowW, windowH);
        frontCtx.globalAlpha = 1;
      } else if (slot.digitAlpha > 0.008) {
        const sprites = slot.useEmber ? art.digits.frontDim : art.digits.frontLit;
        drawDrumPair(frontCtx, sprites, slot, cx, cy, windowW, windowH, slot.digitAlpha, 0.92, windowH * 0.74);
      }

      // Cylindrical drum vignette at top and bottom of the arched glass pane.
      const drumShade = frontCtx.createLinearGradient(0, wy, 0, wy + windowH);
      drumShade.addColorStop(0, 'rgba(8, 5, 2, 0.54)');
      drumShade.addColorStop(0.14, 'rgba(8, 5, 2, 0)');
      drumShade.addColorStop(0.86, 'rgba(8, 5, 2, 0)');
      drumShade.addColorStop(1, 'rgba(8, 5, 2, 0.54)');
      frontCtx.fillStyle = drumShade;
      frontCtx.fillRect(wx, wy, windowW, windowH);

      frontCtx.restore();
    }

    function drawDrumPair(context, sprites, slot, cx, cy, w, h, alpha, blurBoost, travel) {
      if (slot.blend <= 0.001 || slot.figure === slot.next) {
        context.globalAlpha = clamp(alpha, 0, 1);
        context.drawImage(sprites[slot.figure], cx - w / 2, cy - h / 2, w, h);
        context.globalAlpha = 1;
        return;
      }
      const speedStretch = 1 + clamp(slot.speed / 18, 0, 1) * 0.18 * blurBoost;
      const parts = [
        { digit: slot.figure, phase: slot.blend },
        { digit: slot.next, phase: slot.blend - 1 },
      ];
      for (const { digit, phase } of parts) {
        const angle = phase * (Math.PI * 0.52);
        const cos = Math.cos(angle);
        if (cos <= 0.04) continue;
        const offsetY = -Math.sin(angle) * travel;
        const sy = Math.max(0.12, cos * speedStretch);
        const fade = alpha * (cos ** 0.72);
        const drawH = h * sy;
        context.globalAlpha = clamp(fade, 0, 1);
        context.drawImage(sprites[digit], cx - w / 2, cy + offsetY - drawH / 2, w, drawH);
      }
      context.globalAlpha = 1;
    }

    // Small glowing candle-wisps weaving from lantern to lantern while figures turn.
    function drawWanderingFlames(picture) {
      const { time, wispsAlpha, draught } = picture;
      if (wispsAlpha <= 0.01) return;
      const { left, width: rowW, top } = g.lanterns;
      const baseH = g.lantern.height;
      const baseFlame = Math.max(8 * g.unit, g.lantern.flameSize * 0.78);

      const posAt = (wisp, t) => {
        const cycle = (t * wisp.speed + wisp.phase) % 1;
        const across = 0.5 + 0.5 * Math.sin(cycle * TAU);
        const x = left + g.lantern.width * 0.4 + across * (rowW - g.lantern.width * 0.8);
        const hop = Math.abs(Math.sin(across * Math.max(1, g.lanterns.count - 1) * Math.PI));
        const y = top + baseH * (0.14 - wisp.arcBias * 0.45) - hop * baseH * 0.12
          + Math.sin(t * 2.6 + wisp.seed) * 18 * g.unit;
        return { x, y, vx: Math.cos(cycle * TAU) };
      };

      for (const wisp of art.wisps) {
        const nowPos = posAt(wisp, time);
        const tail1 = posAt(wisp, time - 0.055);
        const tail2 = posAt(wisp, time - 0.12);

        // Soft warm trail ribbon following each wandering flame.
        frontCtx.save();
        frontCtx.strokeStyle = paints.gold(wispsAlpha * 0.45 * (1 - draught * 0.5));
        frontCtx.lineWidth = baseFlame * wisp.size * 0.42;
        frontCtx.lineCap = 'round';
        frontCtx.beginPath();
        frontCtx.moveTo(nowPos.x, nowPos.y - baseFlame * 0.4);
        frontCtx.quadraticCurveTo(tail1.x, tail1.y - baseFlame * 0.3, tail2.x, tail2.y);
        frontCtx.stroke();
        frontCtx.restore();

        drawFlame(frontCtx, nowPos.x, nowPos.y, baseFlame * wisp.size, {
          height: (0.85 + 0.22 * Math.sin(time * 4.4 + wisp.seed)) * (1 - draught * 0.45),
          lean: -nowPos.vx * 0.26 + draught * 0.45,
          brightness: wispsAlpha * (0.95 - draught * 0.35),
          detailed: false,
          glowSprite: art.goldGlow,
        }, paints);
      }
    }

    function drawDraughtGusts(draught, time) {
      if (draught <= 0.02) return;
      backCtx.fillStyle = paints.draughtScrim(draught * (paints.isDay ? 0.64 : 0.82));
      backCtx.fillRect(0, 0, g.width, g.height);

      // Cool translucent draught ribbons sweeping across the stone hall.
      backCtx.save();
      backCtx.strokeStyle = paints.draughtAir(draught * 0.18);
      backCtx.lineCap = 'round';
      for (let i = 0; i < 5; i += 1) {
        const speed = 0.44 + i * 0.09;
        const progress = (time * speed + i * 0.23) % 1.45 - 0.22;
        const y = lerp(g.arches.top + 36 * g.unit, g.tableTop - 40 * g.unit, (i + 0.5) / 5);
        const x0 = progress * g.width - g.width * 0.24;
        const x1 = x0 + g.width * 0.38;
        backCtx.lineWidth = (2.6 + i * 1.1) * g.unit;
        backCtx.beginPath();
        backCtx.moveTo(x0, y);
        backCtx.bezierCurveTo(
          lerp(x0, x1, 0.33), y - 26 * g.unit * Math.sin(time * 2.4 + i),
          lerp(x0, x1, 0.66), y + 22 * g.unit * Math.cos(time * 2.0 + i),
          x1, y - 10 * g.unit,
        );
        backCtx.stroke();
      }
      backCtx.restore();
    }

    function drawHallCandles(picture) {
      const { wave, draught, time, isStill } = picture;
      for (const candle of g.hallCandles) {
        const ignited = wave >= 0
          ? unit((wave - candle.dist * 0.82) / 0.18)
          : (candle.isSanctuary ? 0.78 : 0);
        if (ignited <= 0.02) continue;
        const sway = isStill ? 0 : Math.sin(time * 2.7 + candle.seed) * 0.045;
        const lean = sway + draught * (0.64 + 0.14 * Math.sin(time * 7.2 + candle.seed));
        const duck = 1 - draught * 0.72;
        const height = (0.35 + 0.65 * easeOut(ignited)) * duck;
        const bright = ignited * (1 - draught * 0.68);
        const target = candle.tier === 0 ? frontCtx : backCtx;
        drawFlame(target, candle.x, candle.y, candle.flameSize, {
          height,
          lean,
          brightness: bright,
          detailed: candle.tier === 0,
          glowSprite: art.amberGlow,
        }, paints);
      }
    }

    function drawMotes(amount, time) {
      if (amount <= 0.01) return;
      for (const mote of art.motes) {
        const age = (mote.phase + time * mote.pace) % 1;
        const x = mote.x * g.width + Math.sin(age * 4.5 + mote.phase * TAU) * mote.sway;
        const y = g.tableTop - age * mote.reach * g.tableTop;
        const shimmer = Math.sin(age * Math.PI) * (0.72 + 0.28 * Math.sin(time * 2.8 + mote.phase * TAU));
        putGlow(frontCtx, art.paleGlow, x, y, mote.size * 2.4, mote.size * 2.4, amount * shimmer * 0.85);
      }
    }

    /* Frame composition */

    function draw(picture) {
      shown = picture;
      for (const context of [backCtx, frontCtx]) {
        context.setTransform(scale, 0, 0, scale, 0, 0);
        context.globalAlpha = 1;
        context.clearRect(0, 0, g.width, g.height);
      }

      const { hallLight, beams, draught, time, slots, motes } = picture;

      if (beams > 0.01) {
        backCtx.globalAlpha = clamp(beams, 0, 1);
        backCtx.drawImage(art.beams, 0, 0, g.width, g.tableTop * 1.05);
        backCtx.globalAlpha = 1;
      }

      drawHallCandles(picture);

      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        const lx = g.lanterns.left + i * g.lanterns.step;
        const ly = g.lanterns.top;
        const cx = lx + g.lantern.width / 2;
        const cy = ly + g.lantern.windowTop + g.lantern.windowH * 0.45;

        if (slot.halo > 0.01) {
          putGlow(backCtx, art.goldGlow, cx, cy, g.lantern.width * 2.45, g.lantern.height * 1.65, slot.halo * 0.76);
        }
        if (slot.flare > 0.01) {
          putGlow(backCtx, art.paleGlow, cx, cy, g.lantern.width * 2.8, g.lantern.height * 1.8, slot.flare * 0.7);
        }
      }

      drawDraughtGusts(draught, time);

      const shellW = g.lantern.width + art.shellDim.padX * 2;
      const shellH = g.lantern.height + art.shellDim.padY * 2;
      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        const lx = g.lanterns.left + i * g.lanterns.step;
        const ly = g.lanterns.top;
        const cx = lx + g.lantern.width / 2;

        // Soft shadow footprint under the brass lantern pedestal.
        frontCtx.fillStyle = 'rgba(6, 4, 2, 0.46)';
        frontCtx.beginPath();
        frontCtx.ellipse(cx, g.tableTop + 2 * g.unit, g.lantern.width * 0.47, 7 * g.unit, 0, 0, TAU);
        frontCtx.fill();

        frontCtx.drawImage(art.shellDim.canvas, lx - art.shellDim.padX, ly - art.shellDim.padY, shellW, shellH);
        if (slot.litShell > 0.01) {
          frontCtx.globalAlpha = clamp(slot.litShell, 0, 1);
          frontCtx.drawImage(art.shellLit.canvas, lx - art.shellLit.padX, ly - art.shellLit.padY, shellW, shellH);
          frontCtx.globalAlpha = 1;
        }

        drawProjectedDigits(slot, lx, ly);

        const flameY = ly + g.lantern.candleTopY;
        drawFlame(frontCtx, cx, flameY, g.lantern.flameSize, {
          height: slot.flameHeight,
          lean: slot.flameLean,
          brightness: slot.flameBright,
          detailed: true,
          glowSprite: art.amberGlow,
        }, paints);

        if (slot.flare > 0.01) {
          putGlow(
            frontCtx,
            art.paleGlow,
            cx,
            ly + g.lantern.windowTop + g.lantern.windowH * 0.5,
            g.lantern.width * 1.45,
            g.lantern.height * 0.98,
            slot.flare * 0.58,
          );
        }
      }

      drawWanderingFlames(picture);
      drawMotes(motes, time);

      setLayerOpacity('hall-lit', hallLight);
      setLayerOpacity('table-lit', clamp(hallLight * 1.08, 0, 1));
    }

    function warmUp() {
      for (const context of [backCtx, frontCtx]) {
        context.globalAlpha = 0.004;
        context.drawImage(art.beams, 0, 0, g.width, g.height);
        context.drawImage(art.shellLit.canvas, 0, 0, g.lantern.width, g.lantern.height);
        context.drawImage(art.digits.frontLit[0], 0, 0, g.lantern.windowW, g.lantern.windowH);
        context.drawImage(art.digits.frontDim[0], 0, 0, g.lantern.windowW, g.lantern.windowH);
        context.drawImage(art.digits.frontIdle[0], 0, 0, g.lantern.windowW, g.lantern.windowH);
        context.drawImage(art.digits.wallProj[0], 0, 0, g.lantern.windowW, g.lantern.windowH);
      }
      for (const name of ['hall-lit', 'table-lit']) {
        if (canvases[name].style.visibility === 'hidden') setLayerOpacity(name, 0.005);
      }
      warmUpFrame = requestAnimationFrame(() => draw(shown));
    }

    /* State builders */

    function idlePicture(digits) {
      const hasNumber = Array.isArray(digits) && digits.length === g.lanterns.count;
      return {
        time: 0,
        isStill: true,
        hallLight: hasNumber ? AFTERGLOW : HALL_IDLE_LIGHT,
        beams: hasNumber ? 0.48 : 0,
        wave: hasNumber ? 1 : -1,
        draught: 0,
        wispsAlpha: 0,
        motes: 0,
        slots: Array.from({ length: g.lanterns.count }, (_, i) => ({
          figure: hasNumber ? digits[i] : 0,
          next: hasNumber ? digits[i] : 0,
          blend: 0,
          speed: 0,
          digitAlpha: 1,
          wallAlpha: 0,
          useEmber: false,
          isIdleCutout: !hasNumber,
          glow: hasNumber ? 0.9 : 0.26,
          halo: hasNumber ? 0.78 : 0.24,
          litShell: hasNumber ? 1 : 0.26,
          flameHeight: hasNumber ? 1.08 : 0.76,
          flameLean: 0,
          flameBright: hasNumber ? 1 : 0.9,
          flare: 0,
        })),
      };
    }

    function activePicture(time) {
      const { roll, isCalm } = act;
      const count = g.lanterns.count;
      const last = count - 1;
      const prevRest = roll.restAt(last - 1);
      const lastContact = roll.motion.contactAt(last);
      const projection = easeInOut(unit((lastContact - time) / 0.45));

      let draught = 0;
      let wave = -1;
      if (!isCalm && Number.isFinite(lastContact)) {
        if (time > prevRest && time < lastContact) {
          const span = Math.max(0.25, lastContact - prevRest);
          const u = (time - prevRest) / span;
          const rampIn = easeInOut(u / 0.24);
          const gust = 0.88 + 0.12 * Math.sin(time * 5.8);
          draught = rampIn * gust;
        } else if (time >= lastContact) {
          const since = time - lastContact;
          draught = Math.exp(-since * 14) * 0.35;
          wave = unit(since / WAVE_SECONDS);
        }
      } else if (isCalm && Number.isFinite(lastContact) && time >= lastContact) {
        wave = easeInOut((time - lastContact) / CALM_FADE_SECONDS);
      }

      let settledCount = 0;
      const slots = Array.from({ length: count }, (_, i) => {
        const contact = roll.motion.contactAt(i);
        const caught = Number.isFinite(contact) && time >= contact;
        if (caught) settledCount += 1;
        const sinceCatch = caught ? time - contact : -1;
        const isLastSlot = i === last;

        if (isCalm) {
          const fade = caught ? easeInOut(sinceCatch / CALM_FADE_SECONDS) : 0;
          const { figure } = roll.at(i, time);
          return {
            figure: caught ? figure : 0,
            next: caught ? figure : 0,
            blend: 0,
            speed: 0,
            digitAlpha: caught ? fade : 1,
            wallAlpha: fade * 0.22 * projection,
            useEmber: false,
            isIdleCutout: !caught,
            glow: lerp(0.26, 0.88, fade),
            halo: lerp(0.22, 0.76, fade),
            litShell: lerp(0.24, 1, fade),
            flameHeight: lerp(0.72, 1.08, fade),
            flameLean: 0,
            flameBright: lerp(0.8, 1, fade),
            flare: 0,
          };
        }

        const state = roll.at(i, time);
        const sway = Math.sin(time * 2.5 + i * 1.9) * 0.04 + Math.sin(time * 5.0 + i * 3.1) * 0.015;
        const breath = 1 + 0.025 * Math.sin(time * 3.7 + i * 2.3);

        let flameHeight = caught
          ? (1.08 + 0.34 * Math.exp(-sinceCatch * 5.0)) * breath
          : (0.52 + 0.14 * Math.sin(time * 6.0 + i * 1.4));
        let flameBright = caught ? 1 : 0.76;
        let flameLean = caught ? sway : sway * 2.2 + 0.07 * Math.sin(time * 4.4 + i);

        // During the draught before the last digit locks, every flame ducks low and leans hard.
        if (draught > 0.01) {
          const quiver = Math.sin(time * 14.0 + i * 2.7) * 0.09;
          flameHeight *= 1 - draught * (isLastSlot ? 0.64 : 0.72);
          flameLean += draught * (0.68 + quiver);
          flameBright *= 1 - draught * (isLastSlot ? 0.56 : 0.7);
        }

        const flare = caught ? Math.exp(-sinceCatch * 4.4) * (isLastSlot ? 1 : 0.68) : 0;
        const useEmber = isLastSlot && !caught && draught > 0.32;

        // Keep wall projection soft and subtle while spinning rapidly, then clear as each digit slows.
        const slowClarity = 1 - clamp(state.speed / 16, 0, 0.65);
        return {
          figure: state.figure,
          next: state.next,
          blend: state.blend,
          speed: state.speed,
          digitAlpha: caught ? 1 : (useEmber ? lerp(0.88, 0.58, draught) : 0.92),
          wallAlpha: projection * (caught ? lerp(0.24, 0.05, draught) : lerp(0.18 * slowClarity, 0.04, draught)),
          useEmber,
          isIdleCutout: false,
          glow: caught ? lerp(0.88, 0.18, draught) : lerp(0.48, 0.14, draught),
          halo: caught ? lerp(0.8, 0.12, draught) : lerp(0.36, 0.08, draught),
          litShell: caught ? lerp(1, 0.25, draught) : lerp(0.44, 0.12, draught),
          flameHeight,
          flameLean,
          flameBright,
          flare,
        };
      });

      const progressLight = (settledCount / count) * 0.28;
      const waveGold = wave >= 0 ? easeOut(wave) * AFTERGLOW : 0;
      const hallLight = clamp(
        Math.max(HALL_IDLE_LIGHT + progressLight, waveGold) * (1 - draught * 0.9),
        0,
        1,
      );
      const wispsAlpha = isCalm || wave >= 0
        ? 0
        : unit(time / 0.32) * (1 - settledCount / count) * (1 - draught * 0.78);
      const beams = wave >= 0 ? easeOut(wave) * 0.52 : 0;
      const motes = isCalm ? 0 : (wave >= 0 ? easeOut(wave) * 0.9 : 0.2 * (1 - draught));

      return {
        time,
        isStill: isCalm,
        hallLight,
        beams,
        wave,
        draught,
        wispsAlpha,
        motes,
        slots,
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
      };
    };

    return {
      settleSeconds: reelMotion.settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        const b = paints.brassButton;
        stage.style.setProperty('--candles-brass-hi', b.hi);
        stage.style.setProperty('--candles-brass-mid', b.mid);
        stage.style.setProperty('--candles-brass', b.base);
        stage.style.setProperty('--candles-brass-lo', b.lo);
        stage.style.setProperty('--candles-brass-rim', b.rim);
        stage.style.setProperty('--candles-on-brass', b.onBrass);
        stage.style.setProperty('--candles-bronze-hi', b.bronzeHi);
        stage.style.setProperty('--candles-bronze', b.bronze);
        stage.style.setProperty('--candles-bronze-rim', b.bronzeRim);
        stage.style.setProperty('--candles-on-bronze', b.onBronze);

        g = planStage({
          width,
          height,
          bell: boxWithin(button),
          titleBottom: boxWithin(title).bottom,
          digitCount,
          figures: measureDigits(fontFamily),
        });
        scale = Math.min(pixelRatio, 2);
        art = createArt();

        paintLayer('hall', (context) => paintHall(context, g, paints));
        paintLayer('hall-lit', (context) => paintHallLit(context, g, paints));
        const tableSliceTop = Math.max(0, Math.floor(g.tableTop - 72 * g.unit));
        paintLayer('table', (context) => paintTable(context, g, paints), tableSliceTop);
        paintLayer('table-lit', (context) => paintTableLit(context, g, paints), tableSliceTop);
        for (const name of ['back', 'front']) paintLayer(name, () => {});
        needsWarmUp = true;
      },
      rest(digits) {
        act = null;
        lastDigits = Array.isArray(digits) ? [...digits] : null;
        draw(idlePicture(lastDigits));
        if (needsWarmUp) warmUp();
        needsWarmUp = false;
      },
      begin({ isCalm }) {
        cancelAnimationFrame(warmUpFrame);
        const fromDigits = lastDigits && lastDigits.length === g.lanterns.count
          ? [...lastDigits]
          : Array(g.lanterns.count).fill(0);
        const rollEmit = isCalm ? { ...emit, pulse() {} } : emit;
        act = {
          isCalm,
          roll: digitRoll.createRoll({ fromDigits, emit: rollEmit }),
          digits: null,
          settleEnd: Infinity,
        };
      },
      settle(digits, settleAt, seconds) {
        if (!act) return;
        act.digits = [...digits];
        act.settleEnd = settleAt + seconds;
        act.roll.settle(digits, settleAt, seconds);
      },
      frame(time) {
        if (!act) return;
        act.roll.step(time);
        if (act.digits && time >= act.settleEnd) {
          lastDigits = [...act.digits];
          draw(idlePicture(lastDigits));
          return;
        }
        draw(activePicture(time));
      },
      win(amount) {
        if (!lastDigits || lastDigits.length !== g.lanterns.count) return;
        const base = idlePicture(lastDigits);
        base.hallLight = lerp(AFTERGLOW, 1, amount);
        base.beams = lerp(0.48, 0.92, amount);
        base.motes = amount * 0.78;
        base.time = amount * 1.4;
        for (const slot of base.slots) {
          slot.halo = lerp(0.78, 1, amount);
          slot.glow = lerp(0.9, 1, amount);
          slot.flameHeight = lerp(1.08, 1.22, amount);
        }
        draw(base);
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { lanterns, bell, height, width } = g;
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (lanterns.count * 0.62));
        const bottom = bell.top - 0.012 * height;
        const top = Math.max(0.02 * height, Math.min(lanterns.top, bottom - content));
        const boxWidth = Math.min(width, lanterns.width + 0.04 * width);
        return {
          left: origin.left + g.centre - boxWidth / 2,
          top: origin.top + top,
          width: boxWidth,
          height: bottom - top,
          rise: Math.min(boxWidth, height) * 0.1,
        };
      },
      cues,
      dispose() {
        cancelAnimationFrame(warmUpFrame);
        cues.stopped();
        layer.replaceChildren();
        for (const name of [
          'brass-hi', 'brass-mid', 'brass', 'brass-lo', 'brass-rim', 'on-brass',
          'bronze-hi', 'bronze', 'bronze-rim', 'on-bronze',
        ]) {
          stage.style.removeProperty(`--candles-${name}`);
        }
      },
    };
  }

  /* Settings picker thumbnail (384 x 216 scaled from 100 unit height) */

  function drawThumbnail(context, width, height, tokens) {
    const paints = createPaints(tokens);
    const w = (width * 100) / height;
    context.save();
    context.scale(height / 100, height / 100);

    const wall = context.createLinearGradient(0, 0, 0, 82);
    [0, 0.35, 0.72, 1].forEach((stop, i) => wall.addColorStop(stop, paints.hall[i]));
    context.fillStyle = wall;
    context.fillRect(0, 0, w, 100);

    const bayW = w / 3;
    for (let i = 0; i < 3; i += 1) {
      const cx = (i + 0.5) * bayW;
      const r = bayW * 0.38;
      context.fillStyle = paints.alcove[0];
      context.beginPath();
      context.moveTo(cx - r, 78);
      context.lineTo(cx - r, 34);
      context.arc(cx, 34, r, Math.PI, 0);
      context.lineTo(cx + r, 78);
      context.closePath();
      context.fill();

      const glow = context.createRadialGradient(cx, 52, 2, cx, 48, r * 1.45);
      glow.addColorStop(0, paints.gold(0.62));
      glow.addColorStop(1, paints.amber(0));
      context.fillStyle = glow;
      context.fillRect(cx - r * 1.3, 10, r * 2.6, 70);
    }

    context.fillStyle = paints.table.front;
    context.fillRect(0, 77, w, 23);
    context.fillStyle = paints.table.trim;
    context.fillRect(0, 76, w, 3);
    context.strokeStyle = paints.fir.mid;
    context.lineWidth = 4.6;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(4, 82);
    context.quadraticCurveTo(w * 0.24, 88, w * 0.38, 81);
    context.moveTo(w * 0.62, 81);
    context.quadraticCurveTo(w * 0.76, 88, w - 4, 82);
    context.stroke();

    const lw = 28;
    const lh = 50;
    const gap = 8;
    const startX = (w - (lw * 3 + gap * 2)) / 2;
    for (let i = 0; i < 3; i += 1) {
      const lx = startX + i * (lw + gap);
      const ly = 77 - lh;
      const cx = lx + lw / 2;
      context.fillStyle = paints.lantern.metalHi;
      context.beginPath();
      context.moveTo(lx + 2, ly + 8);
      context.lineTo(cx, ly + 1);
      context.lineTo(lx + lw - 2, ly + 8);
      context.closePath();
      context.fill();
      context.fillStyle = paints.lantern.metalDark;
      context.fillRect(lx + 1.5, ly + 8, lw - 3, lh - 9);
      context.fillStyle = paints.lantern.faceWarm;
      context.fillRect(lx + 4.5, ly + 11, lw - 9, 27);
      context.strokeStyle = paints.lantern.brassBright;
      context.lineWidth = 1.1;
      context.strokeRect(lx + 4.5, ly + 11, lw - 9, 27);

      context.strokeStyle = paints.pale(0.95);
      context.lineWidth = 2.4;
      context.beginPath();
      context.ellipse(cx, ly + 24.5, 4.6, 8.2, 0, 0, TAU);
      context.stroke();

      context.fillStyle = paints.lantern.wax;
      context.fillRect(cx - 2, ly + 43, 4, 6);
      drawFlame(context, cx, ly + 43, 2.5, {
        height: 1, lean: 0, brightness: 1, detailed: false, glowSprite: null,
      }, paints);
    }

    context.fillStyle = paints.brassButton.base;
    context.beginPath();
    context.moveTo(w / 2 - 11, 95);
    context.quadraticCurveTo(w / 2 - 10, 81, w / 2, 81);
    context.quadraticCurveTo(w / 2 + 10, 81, w / 2 + 11, 95);
    context.closePath();
    context.fill();
    context.fillStyle = paints.brassButton.hi;
    context.fillRect(w / 2 - 12, 94, 24, 2.5);

    context.restore();
  }

  designs.register({
    id: 'candles',
    create: createCandlesShow,
    drawThumbnail,
    usesReels: false,
    soundLevel: 0.75,
  });
})();
