globalThis.Doorprize = globalThis.Doorprize || {};

// "Star": the night over Bethlehem. Lights gather into a star and it flies as a meteor past
// figures of starlight that keep turning. It falls behind the town, arched panels rise around
// the figures, and one after the other stops. The last light waits over the last panel.
//
// Everything that does not change during a draw is painted once per layout on its own
// canvas and only faded or moved by CSS. A frame repaints two canvases, one behind the
// hills and one in front of them.
(function () {
  const { designs, digitRoll, paintKit } = globalThis.Doorprize;
  const {
    clamp, unit, lerp, easeOut, easeInOut, between, createRandom, createCanvas, toOklch, ink, softGlow, measureDigits, placeDigit, drawDigit,
  } = paintKit;

  const TAU = Math.PI * 2;
  const GATHER_SECONDS = 0.95;
  const LAUNCH_SECONDS = 0.9;
  const LEAVE_SECONDS = 0.5;
  const CALM_FADE_SECONDS = 0.6;
  const HOVER_SHARE = 0.55;
  // The light on the stage once the number stands and before the celebration adds to it.
  const AFTERGLOW = 0.62;
  const LIT_SKY_AT_REST = 0.88;
  // The first light after the impact stays below that, so the last stop can surpass it.
  const FIRST_LIGHT = { sky: 0.74, rays: 0.42, town: 0.6 };
  // Two changes make a flash, and nothing on the stage may flash more than three times in a
  // second.
  const MOST_TURNS_PER_SECOND = 5;
  // Figures that pass faster than this stay dim, because bright ones would flash.
  const DIM_SPEED = 3;
  const CLEAR_SPEED = 1.4;
  const CARD_ASPECT = 1.62;

  /* Colour */

  /** Every colour of the picture, from the active palette. Light palettes turn night into dawn. */
  function createPaints(tokens) {
    const ground = toOklch(tokens['--ground']);
    const isDay = toOklch(tokens['--on-ground']).l < 0.5;
    const distance = ({ h }) => Math.abs(((h - 80 + 540) % 360) - 180);
    const [warmest] = ['--tertiary', '--primary', '--secondary']
      .map((role) => toOklch(tokens[role]))
      .sort((a, b) => (a.c < 0.04) - (b.c < 0.04) || distance(a) - distance(b));
    // A red or green accent still has to read as gold in the last row of the hall.
    const gold = warmest.c < 0.04 ? 84 : clamp(warmest.h > 220 ? 70 : warmest.h, 70, 92);
    // The outer glow would turn pink if it left orange.
    const glowHue = (shift) => Math.max(gold - shift, 50);
    // Wine red hills look violet beside a golden sky, so red grounds lean towards brown.
    const hue = ground.h > 330 || ground.h < 34 ? 34 : ground.h;
    const chroma = ground.c;
    const night = (l, share, alpha) => ink(l, Math.min(0.085, chroma * share), hue, alpha);
    const day = (l, c, alpha) => ink(l, Math.min(c, chroma * 2.2 + 0.012), hue, alpha);
    return {
      isDay,
      sky: isDay
        ? [day(0.75, 0.07), day(0.82, 0.06), ink(0.89, 0.055, lerp(hue, gold, Math.abs(hue - gold) < 90 ? 0.5 : 0)), ink(0.93, 0.075, gold)]
        : [night(0.17, 1), night(0.235, 1.2), night(0.335, 1.45), night(0.45, 1.5)],
      ridge: isDay ? [day(0.72, 0.06), day(0.62, 0.065)] : [night(0.335, 1.25), night(0.285, 1.15)],
      terrace: isDay ? day(0.52, 0.07, 0.5) : night(0.42, 1.3, 0.5),
      // Houses from the back row to the front row: lit wall, wall in shade, foot of the wall.
      rows: isDay
        ? [[0.62, 0.55, 0.58], [0.52, 0.45, 0.46], [0.42, 0.35, 0.35]].map((row) => row.map((l) => day(l, 0.07)))
        : [[0.315, 0.265, 0.27], [0.27, 0.22, 0.22], [0.235, 0.19, 0.18]].map((row) => row.map((l) => night(l, 1.1))),
      near: isDay
        ? { wall: day(0.37, 0.07), shade: day(0.31, 0.06), ground: day(0.24, 0.055), deep: day(0.19, 0.05), stones: [day(0.46, 0.07), day(0.54, 0.07)] }
        : { wall: night(0.245, 1), shade: night(0.2, 0.95), ground: night(0.165, 0.85), deep: night(0.11, 0.65), stones: [night(0.335, 1), night(0.4, 1)] },
      // The sky once the star has come down, from the place of the impact to the far corners.
      litSky: isDay
        ? [ink(0.985, 0.05, gold + 4), ink(0.94, 0.12, gold), ink(0.89, 0.135, glowHue(6)), ink(0.84, 0.115, glowHue(14)), ink(0.8, 0.07, glowHue(18)), day(0.76, 0.07)]
        : [ink(0.975, 0.07, gold + 4), ink(0.88, 0.14, gold), ink(0.74, 0.155, glowHue(14)), ink(0.5, 0.125, glowHue(30)), ink(0.29, 0.06, glowHue(40)), night(0.17, 0.9)],
      card: isDay ? [day(0.3, 0.07), day(0.21, 0.06)] : [night(0.2, 1.2), night(0.12, 0.9)],
      cloud: (alpha) => day(0.7, 0.075, alpha),
      cool: (alpha) => ink(0.95, 0.025, 235, alpha),
      ice: (alpha) => ink(isDay ? 0.93 : 0.8, isDay ? 0.05 : 0.085, 232, alpha),
      pale: (alpha) => ink(0.965, 0.045, gold + 4, alpha),
      gold: (alpha) => ink(0.84, 0.145, gold, alpha),
      amber: (alpha) => ink(0.7, 0.15, gold - 10, alpha),
      ember: (alpha) => ink(0.52, 0.11, gold - 16, alpha),
      star: (alpha) => (isDay ? ink(0.985, 0.012, gold, alpha) : ink(0.95, 0.02, 235, alpha)),
      figure: (alpha) => (isDay ? day(0.3, 0.07, alpha) : ink(0.93, 0.035, 232, alpha)),
      figureFill: isDay ? 0.09 : 0.2,
      litFigure: (alpha) => ink(0.9, 0.11, gold, alpha),
      onGold: ink(0.2, 0.045, gold - 15),
      closedDoor: ink(0.29, 0.062, 46),
      onClosedDoor: ink(0.86, 0.08, gold),
    };
  }

  /* Pictures of light, painted once and stretched, turned and faded afterwards */

  // The tail points left, with the head at its right edge. Fibres run along it, because an
  // even gradient looks like a torch beam and not like something burning.
  function shapeTail(width, height, fullness) {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    const image = context.createImageData(width, height);
    const random = createRandom(71);
    const fibres = Array.from({ length: 5 }, () => [6 + random() * 34, random() * TAU, 0.6 + random() * 2.2]);
    for (let y = 0; y < height; y += 1) {
      const across = (y + 0.5) / height * 2 - 1;
      for (let x = 0; x < width; x += 1) {
        const along = 1 - (x + 0.5) / width;
        const nose = Math.sqrt(1 - (1 - Math.min(1, along / 0.09)) ** 2);
        const spread = fullness * (0.1 + 0.9 * (1 - along) ** 1.15) * (0.05 + 0.95 * nose);
        const lane = across / spread;
        let fibre = 0;
        for (const [frequency, phase, drift] of fibres) fibre += Math.sin(lane * frequency * 0.5 + phase + along * drift);
        const body = Math.exp(-lane * lane * 2.8) * (1 - along) ** 1.7;
        const edge = unit((1 - Math.abs(across)) * 6) * easeInOut(along / 0.055);
        image.data[(y * width + x) * 4 + 3] = 255 * unit(body * edge * (0.86 + fibre * 0.07));
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }

  function tint(shape, stops) {
    const canvas = createCanvas(shape.width, shape.height);
    const context = canvas.getContext('2d');
    context.drawImage(shape, 0, 0);
    context.globalCompositeOperation = 'source-in';
    const gradient = context.createLinearGradient(0, 0, shape.width, 0);
    for (const [at, colour] of stops) gradient.addColorStop(at, colour);
    context.fillStyle = gradient;
    context.fillRect(0, 0, shape.width, shape.height);
    return canvas;
  }

  // A single spark with its light trailing off to the left.
  function paintStreak(colour) {
    const canvas = createCanvas(256, 16);
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 256, 0);
    for (const [at, alpha] of [[0, 0], [0.5, 0.16], [0.85, 0.6], [0.965, 1], [1, 0]]) gradient.addColorStop(at, colour(alpha));
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(0, 8);
    context.quadraticCurveTo(170, 2.5, 246, 1.5);
    context.arc(247, 8, 6.5, -TAU / 4, TAU / 4);
    context.quadraticCurveTo(170, 13.5, 0, 8);
    context.fill();
    return canvas;
  }

  // Eight rays with a long one pointing down, the way the star over Bethlehem is drawn.
  function traceStar(context, radius) {
    const rays = [1, 0.4, 0.86, 0.4, 1.9, 0.4, 0.86, 0.4];
    const waist = 0.105;
    context.beginPath();
    rays.forEach((reach, i) => {
      const angle = (i / rays.length) * TAU - TAU / 4;
      const valley = angle + TAU / rays.length / 2;
      const [tipX, tipY] = [Math.cos(angle) * reach * radius, Math.sin(angle) * reach * radius];
      if (i === 0) context.moveTo(tipX, tipY);
      else context.lineTo(tipX, tipY);
      context.lineTo(Math.cos(valley) * waist * radius, Math.sin(valley) * waist * radius);
    });
    context.closePath();
  }

  function paintStar(edge, core) {
    const size = 640;
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d');
    context.translate(size / 2, size / 2);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, size * 0.47);
    gradient.addColorStop(0, core(1));
    gradient.addColorStop(0.3, core(1));
    gradient.addColorStop(0.62, edge(0.9));
    gradient.addColorStop(1, edge(0));
    context.fillStyle = gradient;
    traceStar(context, size * 0.25);
    context.fill();
    context.beginPath();
    context.arc(0, 0, size * 0.038, 0, TAU);
    context.fillStyle = core(1);
    context.fill();
    return canvas;
  }

  // Rays fan out from the lower middle of the picture. A conic gradient keeps both sides
  // of every ray soft, which single wedges do not.
  function paintRays(paints) {
    const reach = 520;
    const canvas = createCanvas(reach * 2, reach);
    const context = canvas.getContext('2d');
    const random = createRandom(29);
    const fan = context.createConicGradient(Math.PI, reach, reach);
    fan.addColorStop(0, paints.gold(0));
    let at = 0.012;
    while (at < 0.488) {
      const width = 0.006 + random() * 0.016;
      const strength = 0.3 + random() * 0.7;
      fan.addColorStop(at, paints.gold(0.05));
      fan.addColorStop(Math.min(0.49, at + width * 0.5), paints.pale(strength));
      fan.addColorStop(Math.min(0.492, at + width), paints.gold(0.05));
      at += width + 0.003 + random() * 0.012;
    }
    fan.addColorStop(0.5, paints.gold(0));
    fan.addColorStop(1, paints.gold(0));
    context.fillStyle = fan;
    context.fillRect(0, 0, reach * 2, reach);
    context.globalCompositeOperation = 'destination-in';
    const fade = context.createRadialGradient(reach, reach, 0, reach, reach, reach);
    for (const [stop, alpha] of [[0, 0.95], [0.3, 0.7], [0.65, 0.3], [1, 0]]) fade.addColorStop(stop, `rgb(0 0 0 / ${alpha})`);
    context.fillStyle = fade;
    context.fillRect(0, 0, reach * 2, reach);
    context.globalCompositeOperation = 'source-in';
    const colour = context.createRadialGradient(reach, reach, 0, reach, reach, reach);
    for (const [stop, tone] of [[0, paints.pale(1)], [0.45, paints.pale(1)], [0.75, paints.gold(1)], [1, paints.amber(1)]]) colour.addColorStop(stop, tone);
    context.fillStyle = colour;
    context.fillRect(0, 0, reach * 2, reach);
    return canvas;
  }

  // Fine grain hides the steps a projector shows in long dark gradients.
  function paintGrain(paints) {
    const canvas = createCanvas(160, 160);
    const context = canvas.getContext('2d');
    const image = context.createImageData(160, 160);
    const random = createRandom(5);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data.fill(random() < 0.5 ? 0 : 255, i, i + 3);
      image.data[i + 3] = random() * (paints.isDay ? 9 : 7);
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }

  /* The still picture */

  // Long thin clouds that the sun below the horizon already reaches from underneath.
  function paintClouds(context, g, paints) {
    const { width, skyline, unit: u } = g;
    const random = createRandom(640);
    const veil = softGlow(paints.cloud, 0.9);
    const shine = softGlow(paints.pale, 0.9);
    for (let i = 0; i < 9; i += 1) {
      const x = random() * width;
      const y = skyline * (0.3 + 0.5 * ((i + random()) / 9));
      const long = (420 + random() * 760) * u;
      for (let puff = 0; puff < 7; puff += 1) {
        const share = random() - 0.5;
        const reach = long * (0.4 + random() * 0.4);
        const thick = (64 + random() * 60) * u * (1 - Math.abs(share));
        const [left, top] = [x + share * long - reach / 2, y + (random() - 0.5) * 16 * u - thick / 2];
        context.globalAlpha = 0.2;
        context.drawImage(veil, left, top, reach, thick);
        context.globalAlpha = 0.36;
        context.drawImage(shine, left, top + thick * 0.36, reach, thick * 0.6);
      }
    }
    context.globalAlpha = 1;
  }

  function paintSky(context, g, paints) {
    const { width, height, skyline } = g;
    const gradient = context.createLinearGradient(0, 0, 0, skyline + 40 * g.unit);
    [0, 0.38, 0.76, 1].forEach((at, i) => gradient.addColorStop(at, paints.sky[i]));
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    if (paints.isDay) paintClouds(context, g, paints);
    context.fillStyle = context.createPattern(paintGrain(paints), 'repeat');
    context.fillRect(0, 0, width, height);
  }

  function paintLitSky(context, g, paints) {
    const { width, height, impact } = g;
    // Wider than high, so the light lies along the horizon.
    const stretch = Math.max(1, (width / height) * 0.72);
    const reach = Math.hypot(width / 2 / stretch, impact.y) * 1.02;
    context.save();
    context.translate(impact.x, impact.y);
    context.scale(stretch, 1);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, reach);
    [0, 0.16, 0.36, 0.58, 0.82, 1].forEach((at, i) => gradient.addColorStop(at, paints.litSky[i]));
    context.fillStyle = gradient;
    context.fillRect(-width, -height * 1.5, width * 2, height * 3);
    context.restore();
    context.fillStyle = context.createPattern(paintGrain(paints), 'repeat');
    context.fillRect(0, 0, width, height);
  }

  function paintSparkle(context, x, y, radius, colour) {
    context.beginPath();
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * TAU;
      const valley = angle + TAU / 8;
      context.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      context.lineTo(x + Math.cos(valley) * radius * 0.1, y + Math.sin(valley) * radius * 0.1);
    }
    context.fillStyle = colour;
    context.fill();
  }

  function paintStars(context, g, paints) {
    const { width, height, skyline, unit: u } = g;
    const random = createRandom(2026);
    const bell = () => (random() + random() + random() - 1.5) / 1.5;
    const [from, to] = [{ x: -0.04 * width, y: skyline * 0.98 }, { x: 1.02 * width, y: -0.06 * height }];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
    const girth = 0.2 * Math.min(height, width * 1.1);
    const strength = paints.isDay ? 0.5 : 1;
    const haze = softGlow(paints.star, 0.12 * strength);
    for (let i = 0; i < 240; i += 1) {
      const along = random() * length;
      const across = bell() * girth * 0.62;
      const size = girth * (0.55 + random() * 1.15);
      context.globalAlpha = 0.1 + random() * 0.24;
      context.drawImage(haze, from.x + dx * along - dy * across - size / 2, from.y + dy * along + dx * across - size / 2, size, size);
    }
    context.globalAlpha = 1;
    const scatter = (count, place, smallest, largest, faintest) => {
      for (let i = 0; i < count; i += 1) {
        const [x, y] = place();
        const share = random() ** 3;
        // Stars thin out towards the bright horizon.
        const depth = 1 - 0.75 * between(0.45, 1, y / skyline);
        context.fillStyle = paints.star((faintest + share * (1 - faintest)) * depth * strength);
        context.beginPath();
        context.arc(x, y, lerp(smallest, largest, share) * Math.max(u, 0.62), 0, TAU);
        context.fill();
      }
    };
    const inBand = () => {
      const along = random() * length;
      const across = bell() * girth;
      return [from.x + dx * along - dy * across, from.y + dy * along + dx * across];
    };
    const anywhere = () => [random() * width, random() * skyline];
    const area = (width * skyline) / (1920 * 800);
    scatter(Math.round(1250 * Math.min(1, area * 1.6)), inBand, 0.45, 1.25, 0.16);
    scatter(Math.round(430 * Math.max(0.4, area)), anywhere, 0.6, 2.1, 0.24);
    const large = Math.round(26 * Math.max(0.4, area));
    for (let i = 0; i < large; i += 1) {
      const [x, y] = anywhere();
      const size = (5 + random() ** 2 * 15) * Math.max(u, 0.62);
      const depth = (1 - 0.7 * between(0.4, 0.95, y / skyline)) * strength;
      context.globalAlpha = depth;
      context.drawImage(haze, x - size * 2.4, y - size * 2.4, size * 4.8, size * 4.8);
      context.globalAlpha = depth;
      paintSparkle(context, x, y, size, paints.star(0.9));
      context.beginPath();
      context.arc(x, y, size * 0.17, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  /* The town */

  // Plans houses from the back row to the front row. The town is low in the middle, where
  // the number will stand, and climbs its hills towards both edges.
  function planTown(g) {
    const { width, skyline, unit: u, centre, cards } = g;
    const random = createRandom(314);
    const houses = [];
    const flank = Math.max(0.2, (cards.width * 0.5) / (width / 2));
    [[74, 0.8], [34, 1], [2, 1.2]].forEach(([lift, size], row) => {
      let x = -random() * 90 * u;
      while (x < width) {
        const w = (62 + random() * 92) * size * u;
        const away = Math.abs(x + w / 2 - centre) / (width / 2);
        // A wide number reaches the hills at the edges, where a house would cover its feet.
        const isBelowCards = cards.stands && x < cards.left + cards.width && x + w > cards.left;
        const climb = isBelowCards ? 0 : between(flank * 0.82, 1.12, away);
        const roof = skyline - (lift * (0.16 + climb * 2) + random() * 34 * (0.3 + climb * 1.7) - 10) * u;
        const chance = random();
        let crown = 'flat';
        if (chance < 0.2) crown = 'dome';
        else if (chance < 0.36 && climb > 0.25) crown = 'tower';
        else if (chance < 0.6) crown = 'loft';
        const windows = [];
        const columns = Math.max(1, Math.floor(w / (30 * size * u)));
        for (let level = 0; level < 3; level += 1) {
          for (let column = 0; column < columns; column += 1) {
            if (random() < 0.42) continue;
            windows.push({
              x: x + ((column + 0.5 + (random() - 0.5) * 0.2) / columns) * w * 0.8 + w * 0.03,
              y: roof + (24 + level * 44 + random() * 6) * size * u,
              size: (6.2 + random() * 2.2) * size * u,
              isLit: random() < 0.3,
            });
          }
        }
        houses.push({ row, x, w, roof, crown, size: size * u, windows, flip: random() < 0.5, away, isLow: isBelowCards || away < flank * 1.05 });
        x += w * (0.84 + random() * 0.26);
      }
    });
    // Trees stay beside the place of the number, because a crown in front of a digit
    // would spoil it.
    const clear = Math.max(0.42, (cards.width / 2 + 70 * u) / (width / 2));
    const trees = Array.from({ length: 15 }, (_, i) => {
      const x = random() * width;
      const away = Math.abs(x - centre) / (width / 2);
      const isPalm = random() < 0.45;
      return {
        row: i % 3, x, away, isPalm, foot: skyline + 40 * u, height: (120 + random() * 60 + away * 60) * (isPalm ? 1 : 0.86) * u, lean: random() * 0.24 - 0.12,
      };
    }).filter(({ away }) => away > clear);
    return { houses, trees };
  }

  const archWindow = (context, x, y, size) => {
    context.moveTo(x - size, y + size * 1.7);
    context.lineTo(x - size, y);
    context.arc(x, y, size, Math.PI, 0);
    context.lineTo(x + size, y + size * 1.7);
    context.closePath();
  };

  /** The outline of a house. Its parts carry the shade they are painted with. */
  function houseParts({ x, w, roof, crown, size, flip, isLow }, floor) {
    const parts = [];
    const box = (left, top, right, bottom) => {
      const path = new Path2D();
      path.rect(left, top, right - left, bottom - top);
      return path;
    };
    const at = (share) => x + w * (flip ? 1 - share : share);
    const span = (from, to) => [Math.min(at(from), at(to)), Math.max(at(from), at(to))];
    if (crown === 'dome') {
      const middle = at(0.46);
      const radius = Math.min(w * 0.34, 34 * size) * (isLow ? 0.62 : 1);
      const drum = roof - 7 * size;
      const dome = new Path2D();
      dome.moveTo(middle - radius, drum);
      dome.bezierCurveTo(middle - radius * 1.02, drum - radius * 0.86, middle - radius * 0.34, drum - radius * 1.08, middle, drum - radius * 1.16);
      dome.bezierCurveTo(middle + radius * 0.34, drum - radius * 1.08, middle + radius * 1.02, drum - radius * 0.86, middle + radius, drum);
      dome.closePath();
      parts.push({ path: box(middle - radius * 1.08, drum, middle + radius * 1.08, roof), tone: 1 });
      parts.push({ path: dome, tone: 0, isRound: true, middle, radius, top: drum - radius * 1.16 });
    }
    if (crown === 'loft') {
      const [left, right] = span(0.52, 0.94);
      parts.push({ path: box(left, roof - 25 * size, right, roof), tone: 0 });
      parts.push({ path: box(left - 2 * size, roof - 28 * size, right + 2 * size, roof - 24 * size), tone: 0, isRim: true });
    }
    if (crown === 'tower') {
      const [left, right] = span(0.1, 0.5);
      const top = roof - 58 * size;
      parts.push({ path: box(left, top, right, roof), tone: 0, opening: [(left + right) / 2, top + 19 * size, (right - left) * 0.2] });
      parts.push({ path: box(left - 3 * size, top - 5 * size, right + 3 * size, top), tone: 0, isRim: true });
    }
    parts.push({ path: box(x, roof, x + w, floor), tone: 0, isWall: true });
    const [shadeLeft, shadeRight] = span(0.8, 1);
    parts.push({ path: box(shadeLeft, roof, shadeRight, floor), tone: 1 });
    parts.push({ path: box(x - 2.5 * size, roof - 5 * size, x + w + 2.5 * size, roof), tone: 0, isRim: true });
    return parts;
  }

  function paintPalm(context, x, foot, height, lean, colour) {
    const top = { x: x + lean * height, y: foot - height };
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x - height * 0.026, foot);
    context.quadraticCurveTo(x + lean * height * 0.1, foot - height * 0.55, top.x - height * 0.014, top.y);
    context.lineTo(top.x + height * 0.014, top.y);
    context.quadraticCurveTo(x + lean * height * 0.1 + height * 0.04, foot - height * 0.55, x + height * 0.03, foot);
    context.fill();
    context.lineWidth = height * 0.011;
    for (let i = 0; i < 12; i += 1) {
      const angle = -Math.PI * 1.16 + (i / 11) * Math.PI * 1.32;
      const reach = height * (0.42 + 0.05 * Math.sin(i * 2.4));
      const tip = { x: top.x + Math.cos(angle) * reach, y: top.y + Math.sin(angle) * reach * 0.62 + reach * 0.3 };
      const bend = { x: top.x + Math.cos(angle) * reach * 0.62, y: top.y + Math.sin(angle) * reach * 0.75 - reach * 0.12 };
      context.beginPath();
      for (let step = 0; step <= 15; step += 1) {
        const s = step / 15;
        const px = (1 - s) ** 2 * top.x + 2 * s * (1 - s) * bend.x + s * s * tip.x;
        const py = (1 - s) ** 2 * top.y + 2 * s * (1 - s) * bend.y + s * s * tip.y;
        const leaf = reach * 0.2 * Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.12));
        context.moveTo(px, py);
        context.lineTo(px - Math.cos(angle) * -leaf * 0.35, py + leaf);
        context.moveTo(px, py);
        context.lineTo(px + Math.cos(angle) * leaf * 0.9, py + leaf * 0.35);
      }
      context.stroke();
      context.beginPath();
      context.moveTo(top.x, top.y);
      context.quadraticCurveTo(bend.x, bend.y, tip.x, tip.y);
      context.stroke();
    }
  }

  function paintCypress(context, x, foot, height, colour) {
    context.fillStyle = colour;
    context.beginPath();
    context.moveTo(x, foot - height);
    context.bezierCurveTo(x + height * 0.11, foot - height * 0.66, x + height * 0.15, foot - height * 0.2, x + height * 0.05, foot);
    context.lineTo(x - height * 0.05, foot);
    context.bezierCurveTo(x - height * 0.15, foot - height * 0.2, x - height * 0.1, foot - height * 0.62, x, foot - height);
    context.fill();
  }

  function paintTree(context, { x, foot, height, lean, isPalm }, colour) {
    if (isPalm) paintPalm(context, x, foot, height, lean, colour);
    else paintCypress(context, x, foot, height, colour);
  }

  function paintRidges(context, g, paints) {
    const { width, height, skyline, unit: u } = g;
    const random = createRandom(88);
    paints.ridge.forEach((colour, i) => {
      const crest = (x) => skyline - (i ? 34 : 74) * u
        - Math.sin((x / width) * 4.1 + i * 2.3 + 0.7) * 44 * u
        - Math.sin((x / width) * 9.7 + i * 1.1) * 13 * u
        - Math.abs(x / width - 0.5) * 120 * u;
      context.beginPath();
      context.moveTo(0, height);
      for (let step = 0; step <= 80; step += 1) context.lineTo((step / 80) * width, crest((step / 80) * width));
      context.lineTo(width, height);
      context.fillStyle = colour;
      context.fill();
      // Terraces follow the slope, with olive trees on them.
      context.strokeStyle = paints.terrace;
      context.lineWidth = 1.6 * u;
      for (let level = 1; level < 6; level += 1) {
        const from = random() * 0.5;
        const to = from + 0.25 + random() * 0.4;
        const terrace = (share) => crest(share * width) + (level * 19 + 8 * Math.sin(share * 11 + level)) * u;
        context.beginPath();
        for (let step = 0; step <= 40; step += 1) context.lineTo(lerp(from, to, step / 40) * width, terrace(lerp(from, to, step / 40)));
        context.stroke();
        context.fillStyle = paints.terrace;
        context.beginPath();
        for (let tree = 0; tree < 9; tree += 1) {
          const share = lerp(from, to, random());
          const size = (3.4 + random() * 3.4) * u;
          const [x, y] = [share * width, terrace(share) - size * 0.8];
          context.moveTo(x + size * 1.3, y);
          context.ellipse(x, y, size * 1.3, size, 0, 0, TAU);
        }
        context.fill();
      }
      // Distant houses sit on the ridge in small clusters, each with a window or two.
      for (let cluster = 0; cluster < 4; cluster += 1) {
        const middle = random() * width;
        for (let house = 0; house < 5; house += 1) {
          const x = middle + (random() - 0.5) * 120 * u;
          const [w, h] = [(9 + random() * 15) * u, (8 + random() * 13) * u];
          context.fillStyle = colour;
          context.fillRect(x, crest(x) - h, w, h * 2);
          if (random() < 0.45) {
            context.fillStyle = paints.gold(0.75);
            context.fillRect(x + w * 0.4, crest(x) - h * 0.55, 2 * u, 3 * u);
          }
        }
      }
    });
  }

  function paintTown(context, g, paints, { houses, trees }) {
    const lamp = softGlow(paints.amber, 0.55);
    const floor = g.height;
    let row = 0;
    const plant = (level) => {
      for (const tree of trees) if (tree.row === level) paintTree(context, tree, paints.rows[level][2]);
    };
    for (const house of houses) {
      if (house.row !== row) {
        plant(row);
        row = house.row;
      }
      const [wall, shade, foot] = paints.rows[house.row];
      const size = house.size;
      for (const part of houseParts(house, floor)) {
        if (part.isWall) {
          const gradient = context.createLinearGradient(0, house.roof, 0, house.roof + 170 * size);
          gradient.addColorStop(0, wall);
          gradient.addColorStop(1, foot);
          context.fillStyle = gradient;
        } else {
          context.fillStyle = part.tone ? shade : wall;
        }
        context.fill(part.path);
        if (part.isRound) {
          context.save();
          context.clip(part.path);
          context.fillStyle = shade;
          context.beginPath();
          context.ellipse(part.middle + part.radius * 1.12, part.top + part.radius * 0.7, part.radius * 1.02, part.radius * 1.5, 0, 0, TAU);
          context.fill();
          context.restore();
          context.fillStyle = wall;
          context.fillRect(part.middle - 1.4 * size, part.top - 9 * size, 2.8 * size, 11 * size);
          context.beginPath();
          context.arc(part.middle, part.top - 10 * size, 3 * size, 0, TAU);
          context.fill();
        }
        if (part.opening) {
          context.beginPath();
          archWindow(context, part.opening[0], part.opening[1], part.opening[2]);
          context.fillStyle = foot;
          context.fill();
        }
        if (part.isRim) {
          context.fillStyle = paints.isDay ? paints.pale(0.16) : paints.cool(0.1);
          context.fill(part.path);
        }
      }
      for (const { x, y, size: opening, isLit } of house.windows) {
        if (isLit) context.drawImage(lamp, x - opening * 5, y - opening * 4.4, opening * 10, opening * 10);
        context.beginPath();
        archWindow(context, x, y, opening);
        context.fillStyle = isLit ? paints.gold(0.95) : foot;
        context.fill();
        if (!isLit) continue;
        context.fillStyle = foot;
        context.fillRect(x - opening * 0.1, y - opening, opening * 0.2, opening * 2.7);
      }
    }
    plant(2);
  }

  // What the light behind the town adds: burning edges and every window lit. Each house
  // first erases what lies behind it, so no edge shines through a wall. Trees do the same.
  function paintTownLight(context, g, paints, { houses, trees }) {
    const floor = g.height;
    let row = 0;
    const hide = (level) => {
      context.globalCompositeOperation = 'destination-out';
      for (const tree of trees) if (tree.row === level) paintTree(context, tree, 'black');
      context.globalCompositeOperation = 'source-over';
    };
    for (const house of houses) {
      if (house.row !== row) {
        hide(row);
        row = house.row;
      }
      const near = 1 - 0.85 * unit(house.away);
      const parts = houseParts(house, floor);
      context.globalCompositeOperation = 'destination-out';
      context.fillStyle = 'black';
      for (const { path } of parts) context.fill(path);
      context.globalCompositeOperation = 'source-over';
      const wash = context.createLinearGradient(0, house.roof - 70 * house.size, 0, house.roof + 60 * house.size);
      wash.addColorStop(0, paints.amber(0.42 * near));
      wash.addColorStop(1, paints.amber(0));
      context.fillStyle = wash;
      for (const { path } of parts) context.fill(path);
      for (const part of parts) {
        if (part.isRim) {
          context.fillStyle = paints.gold(0.85 * near);
          context.fill(part.path);
        }
        if (part.isRound) {
          context.strokeStyle = paints.gold(0.85 * near);
          context.lineWidth = 3 * house.size;
          context.save();
          context.clip(part.path);
          context.stroke(part.path);
          context.restore();
        }
      }
      context.beginPath();
      for (const { x, y, size } of house.windows) archWindow(context, x, y, size);
      context.fillStyle = paints.gold(0.3 + 0.6 * near);
      context.fill();
    }
    hide(2);
  }

  // Courses of stone with some of the joints left out, so the wall looks laid by hand.
  function paintMasonry(context, { left, top, right, bottom }, course, colour, random) {
    context.globalAlpha = 0.6;
    context.strokeStyle = colour;
    context.lineWidth = Math.max(1, course * 0.06);
    context.beginPath();
    for (let y = top + course, row = 0; y < bottom; y += course, row += 1) {
      for (let x = left + (row % 2 ? 0.5 : 1.1) * course; x < right - course * 0.4; x += course * (1.5 + random() * 0.9)) {
        if (random() < 0.42) continue;
        const end = Math.min(right, x + course * (0.7 + random() * 0.9));
        context.moveTo(x, y);
        context.lineTo(end, y);
        if (random() < 0.55) context.lineTo(end, Math.max(top, y - course));
      }
    }
    context.stroke();
    context.globalAlpha = 1;
  }

  function paintSheep(context, x, foot, size, isFacingLeft, wool, dark) {
    context.save();
    context.translate(x, foot);
    context.scale(isFacingLeft ? -size : size, size);
    context.fillStyle = dark;
    for (const leg of [-0.34, -0.2, 0.2, 0.33]) context.fillRect(leg - 0.035, -0.32, 0.07, 0.32);
    context.fillStyle = wool;
    context.beginPath();
    for (const [cx, cy, radius] of [[-0.36, -0.5, 0.2], [-0.16, -0.62, 0.22], [0.1, -0.63, 0.22], [0.33, -0.54, 0.2], [-0.2, -0.4, 0.2], [0.15, -0.4, 0.21]]) {
      context.moveTo(cx + radius, cy);
      context.arc(cx, cy, radius, 0, TAU);
    }
    context.fill();
    context.fillStyle = dark;
    context.beginPath();
    context.ellipse(0.58, -0.68, 0.17, 0.105, 0.5, 0, TAU);
    context.ellipse(0.46, -0.76, 0.1, 0.04, -0.5, 0, TAU);
    context.fill();
    context.restore();
  }

  function paintShepherd(context, x, foot, size, robe, dark) {
    context.save();
    context.translate(x, foot);
    context.scale(size, size);
    context.strokeStyle = dark;
    context.lineWidth = 0.035;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(0.36, 0);
    context.lineTo(0.3, -1.06);
    context.arc(0.4, -1.08, 0.1, Math.PI, 0.3);
    context.stroke();
    context.fillStyle = robe;
    context.beginPath();
    context.moveTo(-0.27, 0);
    context.quadraticCurveTo(-0.2, -0.5, -0.15, -0.76);
    context.quadraticCurveTo(0, -0.88, 0.14, -0.76);
    context.lineTo(0.33, -0.56);
    context.lineTo(0.29, -0.49);
    context.lineTo(0.14, -0.56);
    context.quadraticCurveTo(0.17, -0.25, 0.23, 0);
    context.fill();
    context.strokeStyle = dark;
    context.lineWidth = 0.028;
    context.beginPath();
    context.moveTo(-0.2, -0.46);
    context.quadraticCurveTo(-0.02, -0.4, 0.16, -0.46);
    context.moveTo(-0.08, -0.4);
    context.quadraticCurveTo(-0.1, -0.2, -0.13, -0.03);
    context.moveTo(0.05, -0.4);
    context.quadraticCurveTo(0.08, -0.2, 0.08, -0.03);
    context.stroke();
    context.beginPath();
    context.arc(0, -0.9, 0.115, 0, TAU);
    context.fill();
    context.fillStyle = dark;
    context.beginPath();
    context.moveTo(-0.15, -0.72);
    context.quadraticCurveTo(-0.2, -1.05, 0.02, -1.045);
    context.quadraticCurveTo(0.1, -1.03, 0.11, -0.95);
    context.quadraticCurveTo(0, -0.97, -0.03, -0.74);
    context.fill();
    context.restore();
  }

  // The house with the draw button as its door stands in front of everything and never
  // moves, because a control has to stay where the operator found it.
  function paintForeground(context, g, paints) {
    const { width, height, door, houseTop, centre, cards } = g;
    const { near } = paints;
    const reach = door.width / 200;
    const lane = door.bottom;
    const random = createRandom(77);
    const glow = softGlow(paints.amber, 0.5);

    const block = (left, top, right, tone) => {
      context.fillStyle = tone;
      context.fillRect(left, top, right - left, lane - top);
      paintMasonry(context, { left, top: top + 6 * reach, right, bottom: lane }, 24 * reach, near.deep, random);
      context.fillStyle = near.stones[0];
      context.fillRect(left - 5 * reach, top - 8 * reach, right - left + 10 * reach, 10 * reach);
      context.fillStyle = near.stones[1];
      context.fillRect(left - 5 * reach, top - 8 * reach, right - left + 10 * reach, 2.5 * reach);
    };
    const opening = (x, y, size) => {
      context.beginPath();
      archWindow(context, x, y, size);
      context.fillStyle = near.deep;
      context.fill();
    };

    const tall = lane - houseTop;
    const half = door.width * 1.2;
    const [left, right] = [centre - half, centre + half];
    const wallTop = houseTop + tall * 0.56;
    const barn = { left: right + 70 * reach, right: right + 440 * reach, top: houseTop + tall * 0.33 };

    for (const [x, height, lean] of [[centre - door.width * 3.35, tall * 1.02, -0.1], [barn.right + 60 * reach, tall * 0.98, 0.12]]) {
      const isBelowCards = Math.abs(x - centre) - height * 0.5 < cards.width / 2;
      paintPalm(context, x, lane, isBelowCards ? tall * 0.7 : height, lean, near.ground);
    }
    paintCypress(context, barn.right + 210 * reach, lane, tall * 0.9, near.ground);
    paintCypress(context, barn.right + 268 * reach, lane, tall * 0.7, near.ground);
    block(-20, wallTop, left, near.shade);
    block(right, wallTop + 14 * reach, width + 20, near.shade);
    for (let x = left - 330 * reach; x > -60 * reach; x -= (150 + random() * 170) * reach) opening(x, wallTop + 58 * reach, 24 * reach);
    for (let x = barn.right + 130 * reach; x < width; x += (150 + random() * 170) * reach) opening(x, wallTop + 70 * reach, 24 * reach);

    // An outer stair leads to the flat roof, where people slept in summer.
    const treads = 8;
    for (let i = 0; i < treads; i += 1) {
      const top = lerp(houseTop + 26 * reach, lane - 12 * reach, i / (treads - 1));
      const x = left - (i + 1) * 25 * reach;
      context.fillStyle = near.wall;
      context.fillRect(x, top, 25 * reach + 1, lane - top);
      context.fillStyle = near.stones[0];
      context.fillRect(x - 2 * reach, top, 27 * reach, 4 * reach);
    }

    // The stable, with the light of the manger inside.
    block(barn.left, barn.top, barn.right, near.wall);
    context.fillStyle = near.stones[0];
    for (let x = barn.left + 26 * reach; x < barn.right - 10 * reach; x += 40 * reach) context.fillRect(x, barn.top + 12 * reach, 9 * reach, 8 * reach);
    const middle = (barn.left + barn.right) / 2;
    const vault = 92 * reach;
    const spring = lane - 58 * reach;
    context.save();
    context.beginPath();
    context.moveTo(middle - vault, lane);
    context.lineTo(middle - vault, spring);
    context.bezierCurveTo(middle - vault, spring - 62 * reach, middle - vault * 0.5, spring - 72 * reach, middle, spring - 72 * reach);
    context.bezierCurveTo(middle + vault * 0.5, spring - 72 * reach, middle + vault, spring - 62 * reach, middle + vault, spring);
    context.lineTo(middle + vault, lane);
    context.closePath();
    context.strokeStyle = near.stones[0];
    context.lineWidth = 17 * reach;
    context.stroke();
    context.fillStyle = near.deep;
    context.fill();
    context.clip();
    const cradle = lane - 34 * reach;
    context.drawImage(glow, middle - 150 * reach, cradle - 150 * reach, 300 * reach, 300 * reach);
    context.drawImage(glow, middle - 90 * reach, cradle - 90 * reach, 180 * reach, 180 * reach);
    context.fillStyle = paints.gold(1);
    context.beginPath();
    context.ellipse(middle, cradle - 2 * reach, 29 * reach, 9 * reach, 0, Math.PI, 0);
    context.fill();
    context.strokeStyle = near.deep;
    context.lineWidth = 5 * reach;
    context.beginPath();
    for (const side of [-1, 1]) {
      context.moveTo(middle + side * 32 * reach, cradle - 2 * reach);
      context.lineTo(middle - side * 24 * reach, lane);
    }
    context.stroke();
    context.fillStyle = near.deep;
    context.fillRect(middle - 33 * reach, cradle - 2 * reach, 66 * reach, 15 * reach);
    context.restore();

    const face = context.createLinearGradient(left, 0, right, 0);
    face.addColorStop(0, near.shade);
    face.addColorStop(0.5, near.wall);
    face.addColorStop(1, near.shade);
    block(left, houseTop, right, face);

    for (const side of [-1, 1]) {
      const [x, y] = [centre + side * door.width * 0.94, lerp(door.top, door.bottom, 0.3)];
      const size = 330 * reach;
      context.save();
      context.beginPath();
      context.rect(left, houseTop, right - left, lane - houseTop);
      context.clip();
      context.drawImage(glow, x - size / 2, y - size / 2, size, size);
      context.restore();
      context.strokeStyle = near.deep;
      context.lineWidth = 3 * reach;
      context.beginPath();
      context.moveTo(x, y - 34 * reach);
      context.lineTo(x, y - 14 * reach);
      context.stroke();
      context.fillStyle = paints.gold(1);
      context.beginPath();
      archWindow(context, x, y - 4 * reach, 7.5 * reach);
      context.fill();
      context.stroke();
    }

    // Wedge stones around the door, with the keystone in the middle.
    const radius = door.width / 2;
    const shoulder = door.top + radius;
    const [inner, outer] = [radius + 5 * reach, radius + 32 * reach];
    const stones = 11;
    for (let i = 0; i < stones; i += 1) {
      const [from, to] = [Math.PI + (i / stones) * Math.PI, Math.PI + ((i + 1) / stones) * Math.PI];
      context.beginPath();
      context.arc(centre, shoulder, outer + (i === (stones - 1) / 2 ? 9 * reach : 0), from + 0.014, to - 0.014);
      context.arc(centre, shoulder, inner, to - 0.018, from + 0.018, true);
      context.closePath();
      context.fillStyle = near.stones[i % 2];
      context.fill();
    }
    for (const side of [-1, 1]) {
      const blocks = Math.max(2, Math.round((door.bottom - shoulder) / (34 * reach)));
      const rise = (door.bottom - shoulder) / blocks;
      for (let i = 0; i < blocks; i += 1) {
        const long = (i % 2 ? 27 : 37) * reach;
        context.fillStyle = near.stones[i % 2];
        context.fillRect(side < 0 ? centre - inner - long : centre + inner, shoulder + i * rise + 1.5 * reach, long, rise - 3 * reach);
      }
    }
    context.fillStyle = near.deep;
    context.beginPath();
    context.arc(centre, shoulder, inner, Math.PI, 0);
    context.lineTo(centre + inner, door.bottom);
    context.lineTo(centre - inner, door.bottom);
    context.fill();

    const earth = context.createLinearGradient(0, lane, 0, height);
    earth.addColorStop(0, near.ground);
    earth.addColorStop(1, near.deep);
    context.fillStyle = earth;
    context.fillRect(0, lane, width, height - lane);
    const steps = 3;
    const tread = Math.max(4, (height - lane) / (steps + 0.4));
    for (let i = 0; i < steps; i += 1) {
      const wide = door.width * (0.7 + i * 0.15);
      context.fillStyle = near.stones[1];
      context.fillRect(centre - wide, lane + i * tread, wide * 2, tread * 0.36);
      context.fillStyle = near.wall;
      context.fillRect(centre - wide, lane + i * tread + tread * 0.36, wide * 2, tread * 0.64);
    }
    context.save();
    context.beginPath();
    context.rect(0, lane, width, height - lane);
    context.clip();
    context.drawImage(glow, centre - door.width * 1.9, lane - door.width * 0.5, door.width * 3.8, door.width);
    context.drawImage(glow, middle - 170 * reach, lane - 40 * reach, 340 * reach, 80 * reach);
    context.restore();

    const flock = centre - door.width * 2.35;
    const meadow = lane + (height - lane) * 0.42;
    paintShepherd(context, flock, meadow, 118 * reach, near.stones[1], near.stones[0]);
    paintSheep(context, flock - 92 * reach, meadow + 6 * reach, 66 * reach, false, near.stones[1], near.stones[0]);
    paintSheep(context, flock - 176 * reach, meadow, 58 * reach, true, near.stones[1], near.stones[0]);
    paintSheep(context, flock + 86 * reach, meadow + 8 * reach, 60 * reach, false, near.stones[1], near.stones[0]);
  }

  function paintForegroundLight(context, g, paints) {
    const { houseTop, door } = g;
    const reach = door.width / 200;
    const half = door.width * 1.2 + 5 * reach;
    const rim = context.createLinearGradient(g.centre - half, 0, g.centre + half, 0);
    rim.addColorStop(0, paints.gold(0.6));
    rim.addColorStop(0.5, paints.pale(1));
    rim.addColorStop(1, paints.gold(0.6));
    context.fillStyle = rim;
    context.fillRect(g.centre - half, houseTop - 8 * reach, half * 2, 3.5 * reach);
    const wash = context.createLinearGradient(0, houseTop, 0, houseTop + 60 * reach);
    wash.addColorStop(0, paints.amber(0.3));
    wash.addColorStop(1, paints.amber(0));
    context.fillStyle = wash;
    context.fillRect(g.centre - half + 5 * reach, houseTop + 2 * reach, half * 2 - 10 * reach, 60 * reach);
  }

  /* The cards */

  function cardOutline(width, height) {
    const path = new Path2D();
    path.moveTo(0, height);
    path.lineTo(0, width / 2);
    path.arc(width / 2, width / 2, width / 2, Math.PI, 0);
    path.lineTo(width, height);
    path.closePath();
    return path;
  }

  function paintCard(card, { paints, scale }, isLit) {
    const { width, height } = card;
    const canvas = createCanvas(width * scale, height * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    const outline = cardOutline(width, height);
    context.clip(outline);
    const line = width / 100;
    const middle = card.digitBase - card.digitHeight / 2;
    const face = context.createLinearGradient(0, 0, 0, height);
    face.addColorStop(0, paints.card[0]);
    face.addColorStop(1, paints.card[1]);
    context.fillStyle = face;
    context.fillRect(0, 0, width, height);

    const crest = { x: width / 2, y: card.crest };
    context.strokeStyle = isLit ? paints.gold(0.2) : paints.ember(0.16);
    context.lineWidth = line * 0.7;
    context.beginPath();
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * TAU + TAU / 56;
      context.moveTo(crest.x + Math.cos(angle) * width * 0.15, crest.y + Math.sin(angle) * width * 0.15);
      context.lineTo(crest.x + Math.cos(angle) * height, crest.y + Math.sin(angle) * height);
    }
    context.stroke();
    if (isLit) {
      const halo = softGlow(paints.amber, 0.42);
      const size = card.digitHeight * 2.3;
      context.drawImage(halo, width / 2 - size / 2, middle - size / 2, size, size);
    }
    context.save();
    context.translate(crest.x, crest.y);
    context.fillStyle = isLit ? paints.gold(1) : paints.ember(0.8);
    traceStar(context, width * 0.085);
    context.fill();
    context.restore();

    context.lineWidth = line * 7;
    context.strokeStyle = isLit ? paints.gold(1) : paints.ember(1);
    context.stroke(outline);
    context.beginPath();
    context.moveTo(line * 6.4, height);
    context.lineTo(line * 6.4, width / 2);
    context.arc(width / 2, width / 2, width / 2 - line * 6.4, Math.PI, 0);
    context.lineTo(width - line * 6.4, height);
    context.lineWidth = line * 0.9;
    context.strokeStyle = isLit ? paints.gold(0.75) : paints.ember(0.6);
    context.stroke();
    return canvas;
  }

  /* The figures */

  // Glow reaches beyond the ink, so every picture of a figure has this much room around it.
  const FIGURE_ROOM = 0.12;

  function figureCanvas({ width, digitHeight, figures }, scale) {
    const canvas = createCanvas(width * scale, digitHeight * (1 + 2 * FIGURE_ROOM) * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    return { canvas, context, box: { width, digitHeight, figures, digitBase: digitHeight * (1 + FIGURE_ROOM) } };
  }

  function paintPlainFigure(digit, card, { paints, scale }) {
    const { canvas, context, box } = figureCanvas(card, scale);
    drawDigit(context, digit, box, paints.pale(1));
    return canvas;
  }

  /** Points on the edge of a figure, read from a small picture of it. */
  function findEdge(digit, card) {
    const grain = 72 / card.digitHeight;
    const { canvas, context, box } = figureCanvas(card, grain);
    drawDigit(context, digit, box, 'black');
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    const isInk = (x, y) => data[(y * width + x) * 4 + 3] > 127;
    const edge = [];
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        if (isInk(x, y) && !(isInk(x - 1, y) && isInk(x + 1, y) && isInk(x, y - 1) && isInk(x, y + 1))) edge.push([(x + 0.5) / grain, (y + 0.5) / grain]);
      }
    }
    return edge;
  }

  // A thin bright line around a faint body. Only small areas change much when the figure
  // turns, so it stays readable without flashing.
  function paintStarFigure(digit, card, { paints, scale }, colour, fill) {
    const { canvas, context, box } = figureCanvas(card, scale);
    // Below this a line would be thinner than a pixel on a phone.
    const line = Math.max(card.digitHeight / 400, 0.45);
    placeDigit(context, digit, box, (text, x, y, zoom) => {
      context.fillStyle = colour(fill);
      context.fillText(text, x, y);
      context.lineJoin = 'round';
      for (const [width, alpha] of [[15, 0.07], [8, 0.13], [3.2, 0.85]]) {
        context.lineWidth = (width * line) / zoom;
        context.strokeStyle = colour(alpha);
        context.strokeText(text, x, y);
      }
    });
    const random = createRandom(40 + digit);
    const glow = softGlow(paints.star, 0.9);
    const edge = findEdge(digit, card);
    for (let i = 0; i < 40 && edge.length > 0; i += 1) {
      const [x, y] = edge[Math.floor(random() * edge.length)];
      const size = (4 + random() ** 3 * 13) * line;
      context.drawImage(glow, x - size * 1.5, y - size * 1.5, size * 3, size * 3);
      paintSparkle(context, x, y, size, paints.star(1));
    }
    return canvas;
  }

  /* Layout */

  function planStage({ width, height, door, titleBottom, digitCount, figures }) {
    const u = Math.max((height / 1080) * 0.55, Math.min(height / 1080, width / 1100));
    const centre = (door.left + door.right) / 2;
    const houseTop = door.top - door.width * 0.23;
    const skyline = houseTop + 4 * u;
    const top = titleBottom + 6 * u;
    const gap = Math.min(34 * u, width * 0.022);
    const room = Math.min(width * 0.94, width - 24) - gap * (digitCount - 1);
    const cardWidth = Math.min(room / digitCount, (skyline - top) / CARD_ASPECT);
    const cardHeight = Math.min(skyline - top, cardWidth * 1.9);
    const digitHeight = Math.min((cardWidth * 0.83) / figures.aspect, cardHeight - cardWidth * 0.56);
    const total = cardWidth * digitCount + gap * (digitCount - 1);
    // On a tall screen the cards would be a small row at the bottom of an empty sky.
    const slack = skyline - top - cardHeight;
    const lift = slack > cardHeight * 0.55 ? slack * 0.3 : 0;
    const hidden = 26 * u;
    const digitBase = cardHeight - cardWidth * 0.145;
    return {
      width,
      height,
      unit: u,
      centre,
      door,
      houseTop,
      skyline,
      cards: {
        count: digitCount,
        left: centre - total / 2,
        width: total,
        step: cardWidth + gap,
        top: skyline - lift - cardHeight,
        bottom: skyline - lift + (lift > 0 ? 0 : hidden),
        stands: lift === 0,
      },
      card: {
        width: cardWidth,
        height: cardHeight + (lift > 0 ? 0 : hidden),
        figures,
        digitHeight,
        digitBase,
        crest: (digitBase - digitHeight) * 0.5,
      },
      impact: { x: centre, y: skyline - 12 * u },
      heading: Math.atan2(height * 0.5, width),
      gatherAt: { x: centre, y: lerp(titleBottom, skyline, 0.34) },
      cruiseAt: { x: width * 0.655, y: lerp(titleBottom, skyline, 0.5) },
      hoverAt: { x: centre, y: lerp(titleBottom, skyline, 0.3) },
    };
  }

  /* Timing */

  function settleSeconds(stopMode, spinSeconds, digitCount) {
    const extra = digitCount - 3;
    if (stopMode === 'manual') return 5.7 + 0.1 * extra;
    return Math.min(spinSeconds * 0.64, 6 + 0.25 * extra);
  }

  /** Moments since settling began. The sound follows the same plan as the picture. */
  function planSettling(seconds) {
    const rollStart = Math.max(seconds * 0.1, 0.3);
    return {
      impact: clamp(seconds * 0.15, 0.28, 0.85),
      rollStart,
      // What is left after the last stop belongs to the light.
      rollSeconds: seconds * 0.88 - rollStart,
    };
  }

  /** `stops` are the moments at which the figures get their final digits. */
  function planCards(impact, stops) {
    const stagger = Math.min(0.07, (0.5 * (stops[0] - impact)) / stops.length);
    return stops.map((stop, i) => {
      const start = impact + stagger * i;
      // Stops that follow each other within a third of a second must not all flare up.
      const isQuick = i > 0 && i < stops.length - 1 && stop - stops[i - 1] < 1 / 3;
      return { start, rise: clamp(stop - start, 0.12, 0.42), stop, flare: isQuick ? 0.25 : 0.8 };
    });
  }

  /* Sound */

  const SCALE = [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66, 1479.98, 1760, 2349.32];

  function createCues({ tone, thud, ringBell, sweep, now, isAudible }) {
    const RUSH_SECONDS = 2.4;
    const TICK_GAP_SECONDS = 1 / MOST_TURNS_PER_SECOND;
    let lastRush = -Infinity;
    let lastTick = -Infinity;
    let ticks = 0;
    let isFalling = false;

    function rush(at, peak) {
      sweep({ from: 260, to: 980, at, seconds: RUSH_SECONDS, peak });
      sweep({ from: 1300, to: 3400, at: at + 0.3, seconds: RUSH_SECONDS * 0.8, peak: peak * 0.24 });
      // A quiet fifth under the air gives the flight a direction the ear can hold on to.
      tone({ type: 'sine', from: 146.83, at, peak: peak * 0.12, attack: 0.9, decay: RUSH_SECONDS - 0.9 });
      tone({ type: 'sine', from: 220, at, peak: peak * 0.08, attack: 1.1, decay: RUSH_SECONDS - 1.1 });
    }

    // Starlight turning: a small glass tick that wanders through the scale.
    function tick(at) {
      if (Math.abs(at - lastTick) < TICK_GAP_SECONDS) return;
      lastTick = at;
      ticks += 1;
      const frequency = SCALE[4 + ((ticks * 3) % 5)] * 2;
      tone({ type: 'sine', from: frequency, at, peak: 0.075, attack: 0.001, decay: 0.07 });
      thud({ frequency: 5200, sharpness: 4, at, peak: 0.22, decay: 0.02 });
    }

    return {
      started() {
        const at = now();
        lastRush = at;
        isFalling = false;
        SCALE.forEach((frequency, i) => {
          tone({ type: 'sine', from: frequency * 2, at: at + i * 0.085, peak: 0.07 + i * 0.012, attack: 0.02, decay: 0.7 });
          tone({ type: 'triangle', from: frequency, at: at + i * 0.085, peak: 0.05, attack: 0.03, decay: 0.5 });
        });
        sweep({ from: 700, to: 6400, at, seconds: 1.3, peak: 0.16 });
        rush(at + 0.7, 1.1);
      },
      pulse(slowness) {
        const at = now();
        if (!isAudible()) return;
        if (slowness > 0) {
          // Every figure the last place passes beats like a heart, heavier as it slows.
          tone({ type: 'sine', from: 98, to: 55, at, peak: 0.25 + 0.6 * slowness, attack: 0.005, decay: 0.2 + 0.2 * slowness });
          thud({ frequency: 1500 - 700 * slowness, sharpness: 2.5, at, peak: 0.45 + 0.7 * slowness, decay: 0.03 + 0.03 * slowness });
          tone({ type: 'sine', from: 1174.66 + 587.33 * slowness, at, peak: 0.05 + 0.08 * slowness, attack: 0.002, decay: 0.12 + 0.2 * slowness });
          return;
        }
        tick(at);
        // Compared without direction, because a preview plans ahead of the clock.
        if (isFalling || Math.abs(at - lastRush) < RUSH_SECONDS * 0.45) return;
        lastRush = at;
        rush(at, 1);
      },
      settling(seconds) {
        const at = now();
        const { impact: fall } = planSettling(seconds);
        const impact = at + fall;
        isFalling = true;
        sweep({ from: 3200, to: 420, at, seconds: fall * 1.1, peak: 0.5 });
        tone({ type: 'sine', from: 118, to: 36, at: impact, peak: 0.95, attack: 0.012, decay: 1.5 });
        tone({ type: 'triangle', from: 73.42, at: impact, peak: 0.24, attack: 0.05, decay: 1.4 });
        thud({ frequency: 210, sharpness: 0.6, at: impact, peak: 0.9, decay: 0.7 });
        sweep({ from: 380, to: 2400, at: impact, seconds: 1.2, peak: 0.2 });
      },
      revealed(index, isLast) {
        const at = now();
        const steps = [587.33, 739.99, 880, 987.77, 1174.66];
        if (!isLast) {
          ringBell(steps[index % steps.length], at, 0.36, 2);
          tone({ type: 'sine', from: 164, to: 73.42, at, peak: 0.5, attack: 0.003, decay: 0.4 });
          thud({ frequency: 700, sharpness: 1.2, at, peak: 0.6, decay: 0.07 });
          return;
        }
        for (const [frequency, peak, seconds] of [[293.66, 0.36, 3.6], [587.33, 0.24, 3.2], [1174.66, 0.34, 3]]) ringBell(frequency, at, peak, seconds);
        ringBell(880, at + 0.06, 0.2, 2.6);
        ringBell(1479.98, at + 0.12, 0.16, 2.4);
        tone({ type: 'sine', from: 146.83, to: 55, at, peak: 0.95, attack: 0.004, decay: 1.3 });
        thud({ frequency: 320, sharpness: 0.7, at, peak: 0.9, decay: 0.4 });
        sweep({ from: 900, to: 5200, at, seconds: 1.3, peak: 0.22 });
      },
      finished() {},
      stopped() {},
    };
  }

  /* The show */

  function createStarShow({ stage, layer, blocks, emit }) {
    const button = stage.querySelector('#spin');
    const title = stage.querySelector('#title');
    const canvases = {};
    for (const name of ['sky', 'lit-sky', 'stars', 'flight', 'ridge', 'light', 'town', 'town-light', 'near', 'near-light']) {
      canvases[name] = createCanvas(1, 1, `layer star-${name}`);
      layer.append(canvases[name]);
    }
    // The flight and the rays pass behind the hills, the cards stand in front of them.
    const sky = canvases.flight.getContext('2d');
    const front = canvases.light.getContext('2d');
    const wideTail = shapeTail(640, 160, 0.95);
    const coreTail = shapeTail(640, 48, 0.8);

    let g = null;
    let paints = null;
    let art = null;
    let look = null;
    let outline = null;
    let number = null;
    let scale = 1;
    let faces = null;
    let act = null;
    let shown = null;
    let needsWarmUp = false;
    let warmUpFrame = 0;

    /* Prerendering */

    // A layer that only covers the ground starts at `top`, which spares the graphics
    // memory of a small laptop.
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

    function setLayer(name, opacity, drop = 0) {
      const { style } = canvases[name];
      style.visibility = opacity < 0.004 ? 'hidden' : 'visible';
      style.opacity = opacity.toFixed(3);
      style.transform = `translateY(${drop.toFixed(1)}px)`;
    }

    function createArt() {
      const random = createRandom(909);
      return {
        iceGlow: softGlow(paints.ice),
        wisp: softGlow(paints.cool),
        goldGlow: softGlow(paints.gold),
        paleGlow: softGlow(paints.pale),
        coolStar: paintStar(paints.ice, paints.cool),
        streak: paintStreak(paints.star),
        goldStreak: paintStreak(paints.gold),
        goldStar: paintStar(paints.gold, paints.pale),
        coolWide: tint(wideTail, [[0, paints.ice(0.45)], [0.7, paints.ice(0.7)], [1, paints.cool(0.85)]]),
        coolCore: tint(coreTail, [[0, paints.cool(0.9)], [1, paints.cool(1)]]),
        goldWide: tint(wideTail, [[0, paints.amber(0.5)], [0.7, paints.amber(0.8)], [1, paints.gold(1)]]),
        goldCore: tint(coreTail, [[0, paints.gold(0.9)], [0.8, paints.pale(1)], [1, paints.pale(1)]]),
        rays: paintRays(paints),
        // Three depths of the star field that streaks past: count, speed, thickness, light.
        depths: [[110, 0.45, 2, 0.5], [64, 1, 3.2, 0.7], [30, 2.1, 5.4, 0.85]].map(([count, speed, thickness, alpha]) => ({
          speed,
          thickness,
          alpha,
          stars: Array.from({ length: count }, () => [random(), random(), 0.6 + random() * 0.8]),
        })),
        wisps: Array.from({ length: 24 }, () => ({
          phase: random(), pace: 0.5 + random() * 0.6, side: random() + random() - 1, size: 5 + random() * 11, reach: 0.4 + random() * 0.4,
        })),
        sparks: Array.from({ length: 84 }, () => ({
          phase: random(), pace: 0.7 + random() * 0.9, side: random() + random() - 1, size: 0.6 + random() ** 2 * 2.4, reach: 0.35 + random() * 0.65,
        })),
        embers: Array.from({ length: 90 }, () => ({
          x: random(), phase: random(), pace: 0.16 + random() * 0.2, sway: 10 + random() * 34, size: 7 + random() ** 2 * 17, reach: 0.4 + random() * 0.55,
        })),
        shower: Array.from({ length: 120 }, () => ({
          angle: -TAU / 4 + (random() - random()) * TAU * 0.42, speed: 0.25 + random() * 1.15, size: 7 + random() ** 2 * 14, delay: random() * 0.2,
        })),
        motes: Array.from({ length: 150 }, (_, i) => {
          const angle = random() * TAU;
          const isFromTown = i % 3 === 0;
          return {
            x: isFromTown ? random() * g.width : g.gatherAt.x + Math.cos(angle) * g.width * (0.3 + random() * 0.3),
            y: isFromTown ? g.skyline + random() * 60 * g.unit : g.gatherAt.y + Math.sin(angle) * g.height * (0.3 + random() * 0.3),
            bend: (random() - 0.5) * 0.9,
            start: random() * 0.42,
            size: 2.6 + random() ** 2 * 6,
            isWarm: isFromTown,
          };
        }),
      };
    }

    const makeFaces = () => ({
      waiting: paintCard(g.card, look, false),
      lit: paintCard(g.card, look, true),
      plain: Array.from({ length: 10 }, (_, digit) => paintPlainFigure(digit, g.card, look)),
      starlight: Array.from({ length: 10 }, (_, digit) => paintStarFigure(digit, g.card, look, paints.figure, paints.figureFill)),
      candlelight: Array.from({ length: 10 }, (_, digit) => paintStarFigure(digit, g.card, look, paints.litFigure, 0.24)),
    });

    /* Drawing one moment */

    function putGlow(context, picture, x, y, width, height, alpha) {
      if (alpha <= 0.004) return;
      context.globalAlpha = Math.min(1, alpha);
      context.drawImage(picture, x - width / 2, y - height / 2, width, height);
    }

    function drawRays(amount, turn, swell) {
      if (amount <= 0.004) return;
      const reach = Math.hypot(g.width / 2, g.impact.y) * 1.04 * swell;
      for (const [side, share] of [[1, 1], [-1, 0.6]]) {
        sky.save();
        sky.translate(g.impact.x, g.impact.y);
        sky.rotate(turn * side);
        sky.scale(side, 1);
        sky.globalAlpha = unit(amount * share);
        sky.drawImage(art.rays, -reach, -reach, reach * 2, reach);
        sky.restore();
      }
    }

    function drawStreaks(distance, speed, alpha) {
      if (alpha <= 0.01) return;
      const span = Math.hypot(g.width, g.height) * 1.12;
      sky.save();
      sky.translate(g.width / 2, g.height / 2);
      // The field moves against the star, so its light trails off ahead of it.
      sky.rotate(g.heading + Math.PI);
      for (const depth of art.depths) {
        const length = 4 * g.unit + speed * depth.speed * 0.13 * g.width;
        const thick = depth.thickness * Math.max(0.7, g.unit);
        for (const [along, across, share] of depth.stars) {
          const reach = length * share;
          const at = ((along * (span + reach) + distance * depth.speed * g.width) % (span + reach)) - span / 2;
          sky.globalAlpha = alpha * depth.alpha * share;
          sky.drawImage(art.streak, at - reach, (across - 0.5) * span - thick / 2, reach, thick);
        }
      }
      sky.restore();
    }

    function drawMeteor({ x, y, angle, length, girth, warmth, alpha, size, time, isBurning }) {
      if (alpha <= 0.004) return;
      front.save();
      front.translate(x, y);
      const glow = size * 6.4;
      putGlow(front, art.iceGlow, 0, 0, glow, glow, alpha * (1 - warmth) * 0.8);
      putGlow(front, art.goldGlow, 0, 0, glow * 1.1, glow * 1.1, alpha * warmth * 0.75);
      if (length > 1) {
        front.rotate(angle);
        // A short tail as wide as a long one would end in a flat edge under the star.
        const wide = Math.min(girth, length * 0.13) * 2;
        const nose = size * 0.3 + length * 0.035;
        for (const [wideTone, coreTone, share] of [[art.coolWide, art.coolCore, 1 - warmth], [art.goldWide, art.goldCore, warmth]]) {
          if (share <= 0.004) continue;
          front.globalAlpha = alpha * share;
          front.drawImage(wideTone, -length, -wide / 2, length + nose, wide);
          front.drawImage(wideTone, -length * 0.55, -wide * 0.3, length * 0.55 + nose * 0.8, wide * 0.6);
          front.drawImage(coreTone, -length * 0.85, -wide * 0.12, length * 0.85 + nose * 0.5, wide * 0.24);
        }
        if (isBurning) drawSparks(length, wide / 2, warmth, alpha, time);
        front.rotate(-angle);
      }
      const reach = size * 2.9 * (1 + 0.035 * Math.sin(time * 7.3));
      front.rotate(0.1 * Math.sin(time * 1.7));
      for (const [picture, share] of [[art.coolStar, 1 - warmth], [art.goldStar, warmth]]) {
        if (share <= 0.004) continue;
        front.globalAlpha = alpha * share;
        front.drawImage(picture, -reach / 2, -reach / 2, reach, reach);
      }
      putGlow(front, art.paleGlow, 0, 0, size * 1.5, size * 1.5, alpha);
      front.restore();
    }

    // Wisps run down the tail and sparks drift out of it.
    function drawSparks(length, girth, warmth, alpha, time) {
      const picture = warmth > 0.5 ? art.goldGlow : art.wisp;
      for (const { phase, pace, side, size, reach } of art.wisps) {
        const age = (phase + time * pace) % 1;
        const long = length * 0.34 * (0.4 + age);
        const thick = size * 2.2 * g.unit;
        front.globalAlpha = alpha * 0.9 * (1 - age) ** 1.2 * unit(age * 8);
        front.drawImage(picture, -age * length * reach - long, side * girth * 0.5 * (1 - age * 0.55) - thick / 2, long, thick);
      }
      front.fillStyle = warmth > 0.5 ? paints.pale(1) : paints.cool(1);
      for (const { phase, pace, side, size, reach } of art.sparks) {
        const age = (phase + time * pace) % 1;
        const away = age ** 0.8 * length * reach;
        const drift = side * girth * (0.16 + age * 1.15);
        const thick = size * (1 - age * 0.6) * Math.max(0.7, g.unit);
        front.globalAlpha = alpha * (1 - age) ** 1.2 * unit(age * 12);
        front.fillRect(-away, drift - thick / 2, thick * (1.5 + 4 * (1 - age)), thick);
      }
    }

    // Gold dust that the impact has thrown up keeps the picture alive while the hall waits.
    function drawEmbers({ amount, time }) {
      if (amount <= 0.01) return;
      for (const { x, phase, pace, sway, size, reach } of art.embers) {
        const age = (phase + time * pace) % 1;
        const across = x * g.width + Math.sin(age * 5 + phase * TAU) * sway * g.unit;
        const above = g.skyline - age * reach * g.skyline;
        const shine = Math.sin(age * Math.PI) * (0.75 + 0.25 * Math.sin(time * 3 + phase * TAU));
        const wide = size * Math.max(0.6, g.unit);
        putGlow(sky, art.paleGlow, across, above, wide, wide, amount * shine);
      }
    }

    function drawGathering(progress) {
      if (progress <= 0 || progress >= 1) return;
      const target = g.gatherAt;
      const placeOf = (mote, share) => {
        const s = share * share * (1.6 - 0.6 * share);
        const [dx, dy] = [target.x - mote.x, target.y - mote.y];
        const swing = Math.sin(s * Math.PI) * mote.bend * 0.5;
        return [mote.x + dx * s - dy * swing, mote.y + dy * s + dx * swing];
      };
      for (const mote of art.motes) {
        const local = (progress - mote.start) / 0.56;
        if (local <= 0 || local >= 1) continue;
        const [x, y] = placeOf(mote, local);
        const [fromX, fromY] = placeOf(mote, Math.max(0, local - 0.07 - local * 0.09));
        const thick = mote.size * Math.max(0.8, g.unit) * (1.5 - local * 0.6);
        const long = Math.max(thick, Math.hypot(x - fromX, y - fromY));
        front.save();
        front.translate(x, y);
        front.rotate(Math.atan2(y - fromY, x - fromX));
        front.globalAlpha = unit(local * 5) * unit((1 - local) * 6);
        front.drawImage(mote.isWarm ? art.goldStreak : art.streak, -long, -thick / 2, long, thick);
        front.restore();
      }
    }

    const placeOfCard = (index) => g.cards.left + g.card.width / 2 + index * g.cards.step;
    const crestOfLast = () => ({ x: placeOfCard(g.cards.count - 1), y: g.cards.bottom - g.card.height + g.card.crest });

    // A figure on its way: the one that leaves moves up and fades, the next one follows it.
    function drawFigure(pictures, x, { figure, next, blend, clarity }, alpha, zoom = 1) {
      if (alpha <= 0.004) return;
      const { width, digitHeight, digitBase } = g.card;
      const [wide, tall] = [width * zoom, digitHeight * (1 + 2 * FIGURE_ROOM) * zoom];
      const middle = g.cards.bottom - g.card.height + digitBase - digitHeight / 2;
      // Fast figures change almost in place, so each of them can be read for a moment. Slow
      // ones roll the whole way.
      const pitch = digitHeight * 1.14 * lerp(0.26, 1, clarity);
      const overlap = lerp(0.1, 0.34, clarity);
      const leaving = 1 - between(0.5 - overlap, 0.5 + overlap * 1.3, blend);
      const arriving = between(0.5 - overlap * 1.3, 0.5 + overlap, blend);
      for (const [digit, share, shift] of [[figure, leaving, -blend], [next, arriving, 1 - blend]]) {
        if (share <= 0.004) continue;
        front.globalAlpha = alpha * share;
        front.drawImage(pictures[digit], x - wide / 2, middle + shift * pitch - tall / 2, wide, tall);
      }
    }

    function drawCard(index, pose) {
      const { card, cards } = g;
      const x = placeOfCard(index);
      const top = cards.bottom - card.height + (1 - pose.height) * card.height;
      const middle = top + card.height / 2;
      const left = x - card.width / 2;
      putGlow(front, art.goldGlow, x, middle, card.width * 2.5, card.height * 1.9, pose.alpha * (0.2 * pose.light + 0.7 * pose.flare));
      front.save();
      if (!cards.stands && pose.height < 1) {
        front.beginPath();
        front.rect(0, 0, g.width, cards.bottom);
        front.clip();
      }
      front.globalAlpha = pose.alpha;
      if (pose.light < 1) front.drawImage(faces.waiting, left, top, card.width, card.height);
      front.globalAlpha = pose.alpha * pose.light;
      if (pose.light > 0) front.drawImage(faces.lit, left, top, card.width, card.height);
      if (pose.figure) {
        // The panel rises around its figure, so the figure keeps its place and is cut off
        // where the panel has not arrived yet.
        front.translate(left, top);
        front.clip(outline);
        front.translate(-left, -top);
        drawFigure(faces.candlelight, x, pose.figure, pose.alpha * pose.outline);
        drawFigure(faces.plain, x, pose.figure, pose.alpha * pose.ink, 1 + 0.09 * pose.flare);
      }
      front.restore();
      putGlow(front, art.paleGlow, x, middle, card.width * 1.5, card.height * 1.15, pose.alpha * pose.flare * 0.8);
    }

    // The last light breaks up into falling stars when the last place has stopped.
    function drawShower({ age, alpha }) {
      if (alpha <= 0.004) return;
      const from = crestOfLast();
      const reach = Math.max(g.width * 0.55, g.height * 0.5);
      for (const { angle, speed, size, delay } of art.shower) {
        const t = age - delay;
        if (t <= 0) continue;
        const drag = 1 - Math.exp(-3.1 * t);
        const [vx, vy] = [Math.cos(angle) * speed * reach, Math.sin(angle) * speed * reach];
        const fall = 0.62 * g.height;
        const [x, y] = [from.x + vx * drag, from.y + vy * drag + fall * t * t];
        const [dx, dy] = [vx * 3.1 * (1 - drag), vy * 3.1 * (1 - drag) + 2 * fall * t];
        const long = Math.max(24 * g.unit, Math.hypot(dx, dy) * 0.12);
        const thick = size * Math.max(0.7, g.unit);
        front.save();
        front.translate(x, y);
        front.rotate(Math.atan2(dy, dx));
        front.globalAlpha = alpha * unit(t * 14);
        front.drawImage(art.goldStreak, -long, -thick / 2, long, thick);
        front.drawImage(art.paleGlow, -thick * 1.6, -thick * 1.6, thick * 3.2, thick * 3.2);
        front.restore();
      }
    }

    // `picture` names everything that can differ between two moments.
    function draw(picture) {
      shown = picture;
      const {
        litSky, rays, rayTurn, raySwell, bloom, beam, stars, townDrop, townLight, streaks, meteor, gathering, embers, cards, figures, spot, burst, shower,
      } = picture;
      for (const context of [sky, front]) {
        context.setTransform(scale, 0, 0, scale, 0, 0);
        context.globalAlpha = 1;
        context.clearRect(0, 0, g.width, g.height);
      }
      const { x, y } = g.impact;
      const wide = Math.max(g.width, g.height * 0.8);
      drawRays(rays, rayTurn, raySwell);
      if (streaks) drawStreaks(streaks.distance, streaks.speed, streaks.alpha);
      putGlow(sky, art.paleGlow, x, y - g.height * 0.32, g.width * 0.05 + g.unit * 260 * (1 - beam), g.height * 1.7, beam);
      putGlow(sky, art.goldGlow, x, y, wide * (0.8 + 1.4 * bloom), g.height * (0.8 + 1.4 * bloom), bloom);
      putGlow(sky, art.paleGlow, x, y, wide * (0.4 + 0.8 * bloom), g.height * (0.4 + 0.8 * bloom), bloom);
      if (embers) drawEmbers(embers);
      figures.forEach((figure, i) => drawFigure(faces.starlight, placeOfCard(i), figure, figure.alpha));
      const crest = crestOfLast();
      // The burst lights the panels from behind, so the number stays readable in it.
      putGlow(front, art.goldGlow, crest.x, crest.y, wide * (0.7 + 1.3 * burst), g.height * (0.8 + 1.4 * burst), burst);
      putGlow(front, art.paleGlow, crest.x, crest.y, wide * (0.3 + 0.8 * burst), g.height * (0.4 + burst), burst);
      if (shower) drawShower(shower);
      cards.forEach((pose, i) => { if (pose) drawCard(i, pose); });
      putGlow(front, art.goldGlow, crest.x, crest.y + g.card.height * 0.3, g.card.width * 2.1, g.card.height * 1.7, spot * 0.42);
      // The star passes in front of the figures and has the main role.
      if (meteor) drawMeteor(meteor);
      putGlow(front, art.paleGlow, crest.x, crest.y, g.card.width * 2.2, g.card.width * 2.2, burst);
      if (gathering !== null) drawGathering(gathering);
      putGlow(front, art.paleGlow, x, y, wide * 1.3, g.height * 0.9, bloom * 0.4);

      for (const name of ['flight', 'light']) setLayer(name, 1);
      const drop = townDrop * g.height * 0.2;
      setLayer('lit-sky', litSky);
      setLayer('stars', stars);
      setLayer('ridge', 1, drop * 0.45);
      setLayer('town', 1, drop);
      setLayer('town-light', townLight, drop);
      setLayer('near-light', townLight);
    }

    // Browsers hand a picture to the graphics card only when it is first shown, and prepare
    // each way of drawing at its first use. Showing all of it almost invisibly for one frame
    // moves that work away from the first draw.
    function warmUp() {
      if (shown.cards.length === 0) rehearse();
      for (const context of [sky, front]) {
        context.globalAlpha = 0.004;
        for (const picture of Object.values(art)) {
          if (picture instanceof HTMLCanvasElement) context.drawImage(picture, 0, 0, g.width, g.height);
        }
      }
      for (const picture of [faces.waiting, faces.lit, ...faces.plain, ...faces.starlight, ...faces.candlelight]) front.drawImage(picture, 0, 0, g.card.width, g.card.height);
      for (const name of ['lit-sky', 'town-light', 'near-light']) {
        if (canvases[name].style.visibility === 'hidden') setLayer(name, 0.005);
      }
      warmUpFrame = requestAnimationFrame(() => draw(shown));
    }

    // Fades both moving layers, so it must not run while a number stands on the stage.
    function rehearse() {
      for (const name of ['flight', 'light']) setLayer(name, 0.005);
      drawRays(1, 0.09, 1);
      drawStreaks(1, 1, 1);
      drawGathering(0.4);
      drawEmbers({ amount: 1, time: 1 });
      drawShower({ age: 0.4, alpha: 1 });
      for (const warmth of [0, 1]) {
        drawMeteor({ ...g.cruiseAt, angle: g.heading, time: 1, warmth, alpha: 1, isBurning: true, size: 100 * g.unit, length: g.width, girth: 150 * g.unit });
      }
    }

    const stillness = () => ({
      litSky: 0, rays: 0, rayTurn: 0, raySwell: 1, bloom: 0, beam: 0, stars: 1, townDrop: 0, townLight: 0, streaks: null, meteor: null, gathering: null, embers: null, cards: [], figures: [], spot: 0, burst: 0, shower: null,
    });

    const still = (digit) => ({ figure: digit, next: digit, blend: 0, clarity: 1 });
    const standing = (digit) => ({ height: 1, light: 1, flare: 0, alpha: 1, ink: 1, outline: 0, figure: still(digit) });

    const withNumber = (digits) => ({
      ...stillness(), litSky: LIT_SKY_AT_REST, rays: AFTERGLOW, townLight: AFTERGLOW, stars: 0.6, cards: digits.map(standing),
    });

    /* The story */

    function flightAt(time) {
      const launch = easeInOut((time - GATHER_SECONDS) / LAUNCH_SECONDS);
      const since = Math.max(0, time - GATHER_SECONDS);
      const u = g.unit;
      return {
        launch,
        x: lerp(g.gatherAt.x, g.cruiseAt.x + (Math.sin(since * 0.9) * 34 + Math.sin(since * 2.3) * 8) * u, launch),
        y: lerp(g.gatherAt.y, g.cruiseAt.y + (Math.sin(since * 1.3 + 1) * 24 + Math.sin(since * 3.1) * 5) * u, launch),
        angle: g.heading + Math.sin(since * 1.1) * 0.02,
      };
    }

    // The way travelled is the integral of the speed, so the streaks never jump when the
    // star slows down.
    function travelAt(time) {
      const cruise = (t) => {
        const since = Math.max(0, t - GATHER_SECONDS);
        return since < LAUNCH_SECONDS ? since ** 2 / (2 * LAUNCH_SECONDS) : since - LAUNCH_SECONDS / 2;
      };
      const speedOf = (t) => unit((t - GATHER_SECONDS) / LAUNCH_SECONDS);
      if (!act.settling || time < act.settling.at) return { distance: cruise(time), speed: speedOf(time) };
      const brake = act.settling.impact * HOVER_SHARE;
      const since = Math.min(brake, time - act.settling.at);
      const speed = speedOf(act.settling.at);
      return { distance: cruise(act.settling.at) + speed * (since - since ** 2 / (2 * brake)), speed: speed * (1 - since / brake) };
    }

    /** How clearly a passing figure may be seen: 0 at full speed, 1 when it creeps. */
    const clarityOf = (speed) => unit((DIM_SPEED - speed) / (DIM_SPEED - CLEAR_SPEED));

    const nearest = ({ figure, next, blend }) => (blend < 0.5 ? figure : next);

    // A place that rolls too fast to be read only shows some of the figures it passes.
    function figureAt(index, time) {
      const beat = time * MOST_TURNS_PER_SECOND + index * 0.37;
      const phase = beat - Math.floor(beat);
      const from = time - phase / MOST_TURNS_PER_SECOND;
      const upcoming = act.roll.at(index, from + 1 / MOST_TURNS_PER_SECOND);
      if (upcoming.speed > MOST_TURNS_PER_SECOND) {
        return { figure: nearest(act.roll.at(index, from)), next: nearest(upcoming), blend: between(0.2, 0.8, phase), clarity: 0 };
      }
      const { figure, next, blend, speed } = act.roll.at(index, time);
      return { figure, next, blend, clarity: clarityOf(speed) };
    }

    // The places of the digits stand in the sky from the press on.
    const starFigures = (time) => Array.from({ length: g.cards.count }, (_, i) => ({
      ...figureAt(i, time), alpha: easeInOut((time - 0.08 - i * 0.06) / 0.4),
    }));

    function gatherPicture(time) {
      const progress = time / GATHER_SECONDS;
      const formed = easeOut((progress - 0.45) / 0.55);
      const { x, y, launch, angle } = flightAt(time);
      return {
        ...stillness(),
        gathering: progress,
        figures: starFigures(time),
        stars: 1 - 0.72 * launch,
        townDrop: launch,
        meteor: {
          x, y, angle, time, warmth: 0, alpha: unit(progress * 2.2), isBurning: launch > 0.05,
          size: (24 + 80 * formed) * Math.max(0.55, g.unit) * (1 + 0.5 * Math.sin(unit((progress - 0.7) / 0.6) * Math.PI)),
          length: launch * g.width, girth: 150 * g.unit * launch,
        },
      };
    }

    function flightPicture(time) {
      const picture = gatherPicture(time);
      const { distance, speed } = travelAt(time);
      picture.streaks = { distance, speed, alpha: easeInOut((time - GATHER_SECONDS * 0.8) / 0.7) };
      return picture;
    }

    function fallingPicture(time, since) {
      const { impact } = act.settling;
      const picture = flightPicture(time);
      const hover = easeInOut(since / (impact * HOVER_SHARE));
      const fall = unit((since / impact - HOVER_SHARE) / (1 - HOVER_SHARE));
      const drop = fall ** 2.2;
      const { meteor } = picture;
      meteor.warmth = easeInOut(since / (impact * HOVER_SHARE * 0.9));
      meteor.x = lerp(meteor.x, g.hoverAt.x, hover);
      meteor.y = lerp(lerp(meteor.y, g.hoverAt.y, hover), g.impact.y, drop);
      meteor.angle = lerp(meteor.angle, Math.PI / 2, hover);
      const calmLength = lerp(meteor.length, g.height * 0.46, hover);
      meteor.length = lerp(calmLength, g.height * 0.95, drop);
      meteor.girth *= 1 - 0.12 * hover;
      meteor.size *= 1 + 0.35 * hover - 0.35 * drop;
      picture.stars = lerp(picture.stars, 1, hover);
      picture.townDrop *= 1 - easeInOut(since / (impact * 0.8));
      picture.streaks.alpha *= 1 - hover;
      picture.litSky = 0.2 * fall ** 5;
      picture.townLight = 0.35 * fall ** 3;
      return picture;
    }

    /** The quiet before the last stop, 0 to 1. A short draw has no time to turn dark. */
    function hushAt(since) {
      const { plan } = act.settling;
      const [previous, last] = plan.slice(-2).map(({ stop }) => stop);
      const alone = last - previous;
      const depth = clamp((alone - 0.35) / 0.9, 0.3, 1);
      return depth * easeInOut((since - previous - 0.12) / Math.min(0.9, alone * 0.55));
    }

    function cardPose(entry, index, time, since, hush) {
      const { start, rise, stop, flare } = entry;
      if (since < start) return null;
      const figure = figureAt(index, time);
      const stopped = since - stop;
      const isLast = index === g.cards.count - 1;
      const light = stopped < 0 ? 0 : easeOut(stopped / 0.14) * (isLast ? 1 : 1 - 0.6 * hush);
      const ink = stopped < 0 ? 0.88 * figure.clarity ** 1.5 : lerp(isLast ? 0.88 : 0.5, 1, light);
      return {
        height: easeOut((since - start) / rise), light, flare: stopped < 0 ? 0 : flare * Math.exp(-stopped * 6), alpha: 1, ink, outline: 1 - ink, figure,
      };
    }

    /** The star that rises with the last panel and stays above its figure. */
    function lanternAt(time, since, hush, final) {
      const { plan, impact } = act.settling;
      const { start, rise } = plan[plan.length - 1];
      const up = easeOut((since - start) / (rise * 1.3));
      const crest = crestOfLast();
      const leaving = unit(final / 0.45);
      const breath = 1 + 0.07 * Math.sin((since - impact) * 6);
      return {
        x: lerp(g.impact.x, crest.x, up),
        y: lerp(g.impact.y, crest.y, up) - Math.sin(up * Math.PI) * 60 * g.unit,
        angle: Math.PI / 2,
        time,
        warmth: 1,
        alpha: unit((since - impact) * 6) * (0.75 + 0.25 * hush) * (1 - leaving),
        isBurning: false,
        size: g.card.width * (0.13 + 0.08 * hush) * breath * (1 + 1.6 * easeOut(leaving)),
        length: 0,
        girth: 0,
      };
    }

    function settlingPicture(time) {
      const { at, seconds, impact, plan } = act.settling;
      const since = time - at;
      if (since < impact) return fallingPicture(time, since);
      const lit = since - impact;
      const { stop } = plan[plan.length - 1];
      const final = Math.max(0, since - stop);
      const rise = easeOut(lit / 0.5);
      const waiting = hushAt(Math.min(since, stop));
      const hush = waiting * (1 - easeOut(final / 0.16));
      // The last stop brings more light than the impact did, then all of it comes to rest.
      const triumph = easeOut(final / 0.22);
      const calmDown = easeInOut((final - 0.2) / (seconds - stop - 0.2));
      const level = (first, quiet, atRest) => lerp(lerp(first, quiet, hush), lerp(1, atRest, calmDown), triumph);
      const cards = plan.map((entry, i) => cardPose(entry, i, time, since, hush));
      const isDone = unit((seconds - since) / (seconds - stop));
      return {
        ...stillness(),
        litSky: Math.min(easeOut(lit / 0.2) * 0.8 + 0.2, level(FIRST_LIGHT.sky, paints.isDay ? 0.3 : 0.1, LIT_SKY_AT_REST)),
        rays: rise * level(FIRST_LIGHT.rays, 0.03, AFTERGLOW),
        rayTurn: 0.1 * (1 - unit(since / seconds)) + 0.1 * triumph * (1 - calmDown),
        raySwell: lerp(0.35 + 0.45 * rise, lerp(1.12, 1, calmDown), triumph),
        bloom: lit < 0.12 ? easeOut(lit / 0.12) : Math.exp(-(lit - 0.12) * 4.2),
        beam: Math.exp(-lit * 5) * unit(1 - lit / 0.8),
        stars: lerp(lerp(1, 0.6, rise), 1, hush),
        townLight: unit(0.35 + lit / 0.12) * level(FIRST_LIGHT.town, 0.08, AFTERGLOW),
        embers: { time, amount: unit(lit / 0.4) * (1 - 0.75 * hush) * isDone },
        cards,
        figures: starFigures(time).map((figure, i) => ({ ...figure, alpha: cards[i] ? 1 - cards[i].height : 1 })),
        meteor: lanternAt(time, since, hush, final),
        spot: hush * unit((since - plan[plan.length - 1].start) * 3),
        burst: final > 0 ? easeOut(final / 0.09) * Math.exp(-Math.max(0, final - 0.09) * 4.4) * isDone : 0,
        shower: final > 0 ? { age: final, alpha: isDone ** 0.6 } : null,
      };
    }

    // With reduced motion the same story is told by fading alone, without turning figures.
    function calmPicture(time) {
      const picture = stillness();
      const star = {
        ...g.hoverAt, angle: Math.PI / 2, time: 0, warmth: 0, alpha: easeInOut(time / CALM_FADE_SECONDS), size: 86 * Math.max(0.55, g.unit), length: 0, girth: 0, isBurning: false,
      };
      picture.meteor = star;
      if (!act.settling) return picture;
      const { at, impact, plan, digits } = act.settling;
      const since = time - at;
      star.warmth = easeInOut(since / impact);
      const lit = easeInOut((since - impact) / CALM_FADE_SECONDS);
      star.alpha *= 1 - lit;
      Object.assign(picture, { litSky: lit * LIT_SKY_AT_REST, rays: lit * AFTERGLOW, townLight: lit * AFTERGLOW, stars: 1 - 0.4 * lit });
      picture.cards = plan.map(({ stop }, i) => {
        const arrived = easeInOut((since - stop + CALM_FADE_SECONDS / 2) / CALM_FADE_SECONDS);
        return { ...standing(digits[i]), alpha: lit, light: arrived, ink: arrived };
      });
      return picture;
    }

    // What the last draw left on the stage makes room for the new star.
    function addLeaving(picture, time) {
      if (!act.leaving || time >= LEAVE_SECONDS) return;
      const gone = easeInOut(time / LEAVE_SECONDS);
      const { leaving } = act;
      picture.litSky += leaving.litSky * (1 - gone);
      picture.rays += leaving.rays * (1 - gone);
      picture.townLight += leaving.townLight * (1 - gone);
      picture.cards = leaving.cards.map((pose) => pose && {
        ...pose, alpha: act.isCalm ? 1 - gone : 1, height: act.isCalm ? 1 : 1 - gone ** 1.6,
      });
    }

    const boxWithin = (element) => {
      const rect = element.getBoundingClientRect();
      const origin = stage.getBoundingClientRect();
      return {
        left: rect.left - origin.left, right: rect.right - origin.left, top: rect.top - origin.top, bottom: rect.bottom - origin.top, width: rect.width,
      };
    };

    return {
      settleSeconds,
      rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
        const { width, height } = stage.getBoundingClientRect();
        paints = createPaints(tokens);
        stage.style.setProperty('--star-gold', paints.gold(1));
        stage.style.setProperty('--star-on-gold', paints.onGold);
        stage.style.setProperty('--star-closed', paints.closedDoor);
        stage.style.setProperty('--star-on-closed', paints.onClosedDoor);
        g = planStage({ width, height, door: boxWithin(button), titleBottom: boxWithin(title).bottom, digitCount, figures: measureDigits(fontFamily) });
        // Phones report ratios of three and more, which costs time and shows nothing.
        scale = Math.min(pixelRatio, 2);
        look = { paints, scale };
        art = createArt();
        const town = planTown(g);
        paintLayer('sky', (context) => paintSky(context, g, paints));
        paintLayer('lit-sky', (context) => paintLitSky(context, g, paints));
        paintLayer('stars', (context) => paintStars(context, g, paints));
        const hills = Math.max(0, Math.floor(g.skyline - 300 * g.unit));
        const roofs = Math.max(0, Math.floor(g.houseTop - 130 * g.unit));
        paintLayer('ridge', (context) => paintRidges(context, g, paints), hills);
        paintLayer('town', (context) => paintTown(context, g, paints, town), hills);
        paintLayer('town-light', (context) => paintTownLight(context, g, paints, town), hills);
        paintLayer('near', (context) => paintForeground(context, g, paints), roofs);
        paintLayer('near-light', (context) => paintForegroundLight(context, g, paints), roofs);
        for (const name of ['flight', 'light']) paintLayer(name, () => {});
        outline = cardOutline(g.card.width, g.card.height);
        faces = makeFaces();
        if (act) act.leaving = null;
        needsWarmUp = true;
      },
      rest(digits) {
        act = null;
        number = digits;
        draw(digits ? withNumber(digits) : stillness());
        if (needsWarmUp) warmUp();
        needsWarmUp = false;
      },
      begin({ isCalm }) {
        cancelAnimationFrame(warmUpFrame);
        const { count } = g.cards;
        act = {
          isCalm,
          settling: null,
          leaving: shown?.cards.length > 0 ? shown : null,
          roll: digitRoll.createRoll({
            fromDigits: number?.length === count ? number : Array.from({ length: count }, (_, i) => (i * 3 + 1) % 10),
            emit: isCalm ? { ...emit, pulse() {} } : emit,
          }),
        };
        number = null;
      },
      settle(digits, settleAt, seconds) {
        const { impact, rollStart, rollSeconds } = planSettling(seconds);
        act.roll.settle(digits, settleAt + rollStart, rollSeconds);
        const stops = digits.map((_, i) => act.roll.motion.contactAt(i) - settleAt);
        act.leaving = null;
        act.settling = { digits, at: settleAt, seconds, impact, plan: planCards(impact, stops) };
        number = digits;
      },
      frame(time) {
        act.roll.step(time);
        const { settling } = act;
        if (settling && time >= settling.at + settling.seconds) {
          draw(withNumber(settling.digits));
          return;
        }
        let picture;
        if (act.isCalm) picture = calmPicture(time);
        else picture = settling && time >= settling.at ? settlingPicture(time) : flightPicture(time);
        addLeaving(picture, time);
        draw(picture);
      },
      win(amount) {
        // Another range can take the number off the stage while its light still fades.
        if (!number) return;
        draw({
          ...withNumber(number),
          rays: lerp(AFTERGLOW, 1, amount),
          raySwell: 1 + 0.12 * amount,
          rayTurn: 0.03 * amount,
          townLight: lerp(AFTERGLOW, 1, amount),
          litSky: lerp(LIT_SKY_AT_REST, 1, amount),
        });
      },
      popupBox() {
        const origin = stage.getBoundingClientRect();
        const { cards, door, height, width } = g;
        // The heading, the number and the buttons of the popup need this much height.
        const content = 0.225 * height + Math.min(0.48 * height, (0.8 * width) / (cards.count * 0.62));
        const bottom = door.top - 0.012 * height;
        const top = Math.max(0.02 * height, Math.min(cards.top, bottom - content));
        const boxWidth = Math.min(width, cards.width + 0.03 * width);
        return {
          left: origin.left + g.centre - boxWidth / 2, top: origin.top + top, width: boxWidth, height: bottom - top, rise: Math.min(boxWidth, height) * 0.1,
        };
      },
      cues: createCues(blocks),
      dispose() {
        cancelAnimationFrame(warmUpFrame);
        layer.replaceChildren();
        for (const name of ['gold', 'on-gold', 'closed', 'on-closed']) stage.style.removeProperty(`--star-${name}`);
      },
    };
  }

  /* The picker */

  function drawThumbnail(context, width, height, tokens) {
    const paints = createPaints(tokens);
    const w = (width * 100) / height;
    context.save();
    context.scale(height / 100, height / 100);
    const sky = context.createLinearGradient(0, 0, 0, 82);
    [0, 0.38, 0.76, 1].forEach((at, i) => sky.addColorStop(at, paints.sky[i]));
    context.fillStyle = sky;
    context.fillRect(0, 0, w, 100);
    const random = createRandom(12);
    context.fillStyle = paints.star(0.8);
    for (let i = 0; i < 40; i += 1) {
      context.beginPath();
      context.arc(random() * w, random() * 66, 0.25 + random() ** 3 * 0.7, 0, TAU);
      context.fill();
    }
    const head = { x: w * 0.6, y: 40 };
    context.save();
    context.translate(head.x, head.y);
    context.rotate(0.5);
    const tail = context.createLinearGradient(-w * 0.62, 0, 0, 0);
    tail.addColorStop(0, paints.gold(0));
    tail.addColorStop(1, paints.pale(0.95));
    context.fillStyle = tail;
    context.beginPath();
    context.moveTo(-w * 0.62, 0);
    context.quadraticCurveTo(-14, -6.5, 0, -5);
    context.arc(0, 0, 5, -TAU / 4, TAU / 4);
    context.quadraticCurveTo(-14, 6.5, -w * 0.62, 0);
    context.fill();
    context.rotate(-0.5);
    context.fillStyle = paints.pale(1);
    traceStar(context, 15);
    context.fill();
    context.restore();
    for (let x = -4, i = 0; x < w; i += 1) {
      const wide = 9 + random() * 11;
      const top = 80 - random() * 11 - Math.abs(x + wide / 2 - w / 2) * 0.12;
      context.fillStyle = paints.rows[i % 2 ? 1 : 2][0];
      context.fillRect(x, top, wide, 100 - top);
      if (i % 3 === 1) {
        context.beginPath();
        context.arc(x + wide / 2, top, wide * 0.34, Math.PI, 0);
        context.fill();
      }
      context.fillStyle = paints.gold(0.9);
      if (i % 2) context.fillRect(x + wide * 0.4, top + 5, 1.6, 2.6);
      x += wide * 0.95;
    }
    context.fillStyle = paints.near.ground;
    context.fillRect(0, 93, w, 7);
    context.beginPath();
    context.moveTo(w / 2 - 8, 96);
    context.lineTo(w / 2 - 8, 84);
    context.arc(w / 2, 84, 8, Math.PI, 0);
    context.lineTo(w / 2 + 8, 96);
    context.fillStyle = paints.gold(1);
    context.fill();
    context.restore();
  }

  // Its low impact and long rushes are louder than the ticks of the reels.
  designs.register({ id: 'star', create: createStarShow, drawThumbnail, soundLevel: 0.6 });
})();
