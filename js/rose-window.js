globalThis.Doorprize = globalThis.Doorprize || {};

// The stage is one stained-glass rose window. Its geometry is generated around the
// draw button, the golden heart of the rose. Five petals follow the Rose of Sharon,
// and every ring outside them divides the circle by a multiple of five.
//
// Three canvases are stacked: glass, a coarse glow, and the lead lines. Lit panes are
// pre-rendered once per ring and sector, so a frame only blends existing pictures.
(function () {
  const TAU = Math.PI * 2;
  const DEGREE = Math.PI / 180;
  const SECTORS = 20;
  const GLOW_SCALE = 1 / 10;

  const BAND = { rose: 0, calyx: 1, beads: 2, lancets: 3, roundels: 4, scallops: 5, rim: 6 };
  // Which reel stop lights each band, for three to six reels.
  const BAND_LOCKS = {
    3: [0, 0, 0, 1, 2, 2, 2],
    4: [0, 0, 0, 1, 2, 3, 3],
    5: [0, 1, 1, 2, 3, 4, 4],
    6: [0, 1, 1, 2, 3, 4, 5],
  };

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // A fixed seed keeps every pane in its own shade when the window is redrawn.
  function createRandom(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Shades are made in OKLCH because equal steps there look equally bright for red,
  // green and gold, which keeps unlit panes of every hue at the same depth.
  function toOklch(hex) {
    const [r, g, b] = [1, 3, 5].map((offset) => {
      const unit = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return {
      l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      c: Math.hypot(a, bb),
      h: Math.atan2(bb, a),
    };
  }

  function fromOklch({ l, c, h }) {
    const a = c * Math.cos(h);
    const b = c * Math.sin(h);
    const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const channels = [
      4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
      -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
      -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
    ].map((unit) => {
      const encoded = unit <= 0.0031308 ? 12.92 * unit : 1.055 * unit ** (1 / 2.4) - 0.055;
      return Math.round(clamp(encoded, 0, 1) * 255);
    });
    return `rgb(${channels.join(' ')})`;
  }

  // Collects one pane outline in polar coordinates: radius from the heart of the rose,
  // angle in degrees clockwise from the top.
  function createOutline(centre) {
    const path = new Path2D();
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const at = (radius, degrees) => {
      const x = centre.x + radius * Math.sin(degrees * DEGREE);
      const y = centre.y - radius * Math.cos(degrees * DEGREE);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
      return [x, y];
    };
    const outline = {
      path,
      box,
      move: (r, d) => { path.moveTo(...at(r, d)); return outline; },
      line: (r, d) => { path.lineTo(...at(r, d)); return outline; },
      curve: (r1, d1, r, d) => { path.quadraticCurveTo(...at(r1, d1), ...at(r, d)); return outline; },
      bezier: (r1, d1, r2, d2, r, d) => {
        path.bezierCurveTo(...at(r1, d1), ...at(r2, d2), ...at(r, d));
        return outline;
      },
      ring: (r, from, to) => {
        for (let i = 0; i <= 4; i += 1) at(r, from + ((to - from) * i) / 4);
        path.arc(centre.x, centre.y, r, (from - 90) * DEGREE, (to - 90) * DEGREE, to < from);
        return outline;
      },
      circle: (r, d, radius) => {
        const [x, y] = at(r, d);
        box.left = Math.min(box.left, x - radius);
        box.right = Math.max(box.right, x + radius);
        box.top = Math.min(box.top, y - radius);
        box.bottom = Math.max(box.bottom, y + radius);
        path.moveTo(x + radius, y);
        path.arc(x, y, radius, 0, TAU);
        return outline;
      },
      close: () => { path.closePath(); return outline; },
    };
    return outline;
  }

  /**
   * Builds every pane from the inside out. A pane with `covers` lies in front of the
   * panes listed before it, the way a petal lies over its calyx.
   */
  function buildPanes({ centre, hub, arch, rim }) {
    const panes = [];
    const cames = [];
    const depth = arch - hub;
    const at = (share) => hub + depth * share;
    const outline = () => createOutline(centre);
    const add = (band, angle, glass, { path, box }, covers = false) => {
      const sector = Math.round((((angle % 360) + 360) % 360) / (360 / SECTORS)) % SECTORS;
      panes.push({ band, sector, glass, covers, path, box });
    };
    const came = (weight, shape) => cames.push({ weight, path: shape.path });
    const cell = (inner, outer, from, to) =>
      outline().move(inner, from).ring(inner, from, to).line(outer, to).ring(outer, to, from).close();

    const petalTip = at(0.27);
    const calyxEdge = at(0.33);
    const beadEdge = at(0.375);
    const spring = at(0.66);
    const lancetEdge = at(0.81);
    const scallopEdge = arch + (rim - arch) * 0.66;
    const ringMiddle = (lancetEdge + arch) / 2;
    const roundel = (arch - lancetEdge) * 0.44;

    for (let i = 0; i < 10; i += 1) {
      add(BAND.calyx, i * 36 + 18, 'tertiary', cell(hub, calyxEdge, i * 36, i * 36 + 36));
    }
    for (let i = 0; i < 5; i += 1) {
      const middle = i * 72 + 36;
      for (const side of [-1, 1]) {
        add(BAND.calyx, middle + side * 4, 'secondary', outline()
          .move(hub, middle).line(calyxEdge, middle)
          .curve(at(0.24), middle + side * 17, hub, middle + side * 15).close(), true);
      }
    }
    for (let i = 0; i < 5; i += 1) {
      const middle = i * 72;
      for (const side of [-1, 1]) {
        add(BAND.rose, middle + side * 22, 'primary', outline()
          .move(hub, middle + side * 10)
          .curve(at(0.14), middle + side * 7, at(0.262), middle + side * 13)
          .bezier(petalTip * 1.01, middle + side * 26, at(0.2), middle + side * 40, hub, middle + side * 33)
          .close(), true);
      }
      add(BAND.rose, middle, 'blush', outline()
        .move(hub, middle - 10)
        .curve(at(0.14), middle - 7, at(0.262), middle - 13)
        .curve(petalTip, middle - 5, at(0.235), middle)
        .curve(petalTip, middle + 5, at(0.262), middle + 13)
        .curve(at(0.14), middle + 7, hub, middle + 10)
        .close(), true);
    }

    for (let i = 0; i < 40; i += 1) {
      const from = i * 9;
      add(BAND.beads, from + 4.5, i % 2 ? 'secondary' : 'opal', cell(calyxEdge, beadEdge, from, from + 9));
    }

    for (let i = 0; i < SECTORS; i += 1) {
      const middle = i * 18;
      const field = i % 2 ? 'secondary' : 'primary';
      const chevrons = [[beadEdge, beadEdge], [at(0.47), at(0.42)], [at(0.6), at(0.55)]];
      for (const side of [-1, 1]) {
        const edge = middle + side * 9;
        chevrons.forEach(([inner, innerEdge], step) => {
          const next = chevrons[step + 1];
          const pane = outline().move(inner, middle);
          if (next) pane.line(next[0], middle).line(next[1], edge);
          else pane.line(lancetEdge, middle).curve(at(0.755), middle + side * 7.6, spring, edge);
          add(BAND.lancets, middle + side * 4, step === 1 ? 'tertiary' : field, pane.line(innerEdge, edge).close());
        });
        add(BAND.lancets, middle + side * 2, i % 2 ? 'opal' : 'blush', outline()
          .move(at(0.44), middle)
          .curve(at(0.6), middle + side * 6.4, at(0.74), middle)
          .close(), true);
      }

      const seam = middle + 9;
      add(BAND.lancets, seam, 'tertiary', outline()
        .move(spring, seam)
        .curve(at(0.755), middle + 7.6, lancetEdge, middle)
        .ring(lancetEdge, middle, middle + 18)
        .curve(at(0.755), middle + 10.4, spring, seam)
        .close());
      add(BAND.lancets, seam, 'opal', outline().circle(at(0.768), seam, depth * 0.021), true);

      add(BAND.roundels, middle, i % 2 ? 'primary' : 'secondary', cell(lancetEdge, arch, middle - 9, middle + 9));
      add(BAND.roundels, middle, i % 2 ? 'secondary' : 'tertiary', outline().circle(ringMiddle, middle, roundel), true);
      const small = createOutline({
        x: centre.x + ringMiddle * Math.sin(middle * DEGREE),
        y: centre.y - ringMiddle * Math.cos(middle * DEGREE),
      });
      for (let petal = 0; petal < 5; petal += 1) {
        const turn = middle + petal * 72;
        small.move(roundel * 0.2, turn)
          .bezier(roundel * 0.62, turn - 46, roundel * 0.98, turn - 27, roundel * 0.84, turn)
          .bezier(roundel * 0.98, turn + 27, roundel * 0.62, turn + 46, roundel * 0.2, turn);
      }
      add(BAND.roundels, middle, i % 2 ? 'opal' : 'primary', small.close(), true);
    }
    for (let i = 0; i < SECTORS; i += 1) {
      const seam = i * 18 + 9;
      add(BAND.roundels, seam, 'opal', outline()
        .move(ringMiddle - roundel * 0.62, seam)
        .line(ringMiddle, seam - 2.1).line(ringMiddle + roundel * 0.62, seam).line(ringMiddle, seam + 2.1)
        .close(), true);
    }

    for (let i = 0; i < 40; i += 1) {
      const from = i * 9;
      const top = arch + (scallopEdge - arch) * 0.94;
      add(BAND.scallops, from + 4.5, 'tertiary', cell(arch, scallopEdge, from, from + 9));
      add(BAND.scallops, from + 4.5, i % 2 ? 'primary' : 'secondary', outline()
        .move(arch, from + 0.5)
        .bezier(top, from + 0.2, top, from + 2.6, top, from + 4.5)
        .bezier(top, from + 6.4, top, from + 8.8, arch, from + 8.5)
        .close(), true);
    }
    for (let i = 0; i < 60; i += 1) {
      add(BAND.rim, i * 6 + 3, i % 2 ? 'opal' : 'secondary', cell(scallopEdge, rim, i * 6, i * 6 + 6));
    }

    for (let i = 0; i < SECTORS; i += 1) {
      const seam = i * 18 + 9;
      came(1, outline().move(beadEdge, seam).line(spring, seam)
        .curve(at(0.755), seam - 1.4, lancetEdge, seam - 9)
        .move(spring, seam).curve(at(0.755), seam + 1.4, lancetEdge, seam + 9));
    }
    for (const radius of [calyxEdge, beadEdge, lancetEdge, arch, scallopEdge]) {
      came(1, outline().circle(0, 0, radius));
    }
    came(1.6, outline().circle(0, 0, rim));
    came(2.2, outline().circle(0, 0, hub));
    return { panes, cames };
  }

  function glassColours(tokens) {
    const roles = {
      primary: toOklch(tokens['--primary']),
      secondary: toOklch(tokens['--secondary']),
      tertiary: toOklch(tokens['--tertiary']),
    };
    // Two paler sheets of the same glass add sparkle without leaving the palette.
    roles.blush = { l: clamp(roles.primary.l + 0.13, 0, 0.86), c: roles.primary.c * 0.86, h: roles.primary.h };
    roles.opal = { l: clamp(roles.tertiary.l * 0.4 + 0.56, 0, 0.93), c: roles.tertiary.c * 0.45, h: roles.tertiary.h };
    return roles;
  }

  function shadeOf(base, variation, lit) {
    const hue = base.h + variation.hue * 0.07;
    if (lit) {
      return { l: clamp(base.l * 0.86 + 0.11 + variation.light * 0.045, 0, 0.95), c: base.c * 1.15, h: hue };
    }
    return { l: 0.14 + base.l * 0.3 + variation.light * 0.045, c: base.c * 0.64, h: hue };
  }

  function createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
    return canvas;
  }

  // Hand-made sheet glass is never even. The streaks are drawn small and enlarged by
  // the pattern, which softens them into pull marks.
  function createStreaks(context, random) {
    const size = 96;
    const canvas = createCanvas(size, size);
    const brush = canvas.getContext('2d');
    brush.lineCap = 'round';
    for (let i = 0; i < 70; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const length = 12 + random() * 36;
      brush.strokeStyle = i % 2 ? 'rgb(255 255 255 / 0.05)' : 'rgb(0 0 0 / 0.08)';
      brush.lineWidth = 1 + random() * 5;
      for (const [dx, dy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
        brush.beginPath();
        brush.moveTo(x + dx, y + dy);
        brush.lineTo(x + dx + length, y + dy + length * 0.24);
        brush.stroke();
      }
    }
    const pattern = context.createPattern(canvas, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(7));
    return pattern;
  }

  function fillPane(context, pane, colours, lit) {
    const { left, top, right, bottom } = pane.box;
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const reach = Math.max(right - left, bottom - top) * 0.62;
    const shade = shadeOf(colours[pane.glass], pane, lit);
    const gradient = context.createRadialGradient(x, y - reach * 0.2, 0, x, y, reach);
    const spread = lit ? 0.07 : 0.035;
    gradient.addColorStop(0, fromOklch({ ...shade, l: Math.min(0.97, shade.l + spread) }));
    gradient.addColorStop(1, fromOklch({ ...shade, l: shade.l - spread }));
    context.fillStyle = gradient;
    context.fill(pane.path);
  }

  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  function createRoseWindow({ glass, glow, lead }) {
    const glassContext = glass.getContext('2d');
    const glowContext = glow.getContext('2d');
    const leadContext = lead.getContext('2d');
    let unlit = null;
    let sprites = [];

    function paintLead(panes, cames, colour, highlight, weight) {
      leadContext.lineJoin = 'round';
      const strokeBoth = (path, width) => {
        leadContext.strokeStyle = colour;
        leadContext.lineWidth = width;
        leadContext.stroke(path);
        // The thin lighter line is the rounded back of the came.
        leadContext.strokeStyle = highlight;
        leadContext.lineWidth = Math.max(0.6, width * 0.16);
        leadContext.stroke(path);
      };
      for (const pane of panes) {
        if (pane.covers) {
          leadContext.globalCompositeOperation = 'destination-out';
          leadContext.fill(pane.path);
          leadContext.globalCompositeOperation = 'source-over';
        }
        strokeBoth(pane.path, weight * 0.55);
      }
      for (const { path, weight: share } of cames) strokeBoth(path, weight * share);
    }

    function createSprite(group, panes, colours, streaks, scale) {
      const box = {
        left: Math.floor(Math.min(...group.map((pane) => pane.box.left))) - 1,
        top: Math.floor(Math.min(...group.map((pane) => pane.box.top))) - 1,
        right: Math.ceil(Math.max(...group.map((pane) => pane.box.right))) + 1,
        bottom: Math.ceil(Math.max(...group.map((pane) => pane.box.bottom))) + 1,
      };
      const image = createCanvas((box.right - box.left) * scale, (box.bottom - box.top) * scale);
      const context = image.getContext('2d');
      context.scale(scale, scale);
      context.translate(-box.left, -box.top);
      const members = new Set(group);
      for (const pane of panes) {
        if (members.has(pane)) {
          fillPane(context, pane, colours, true);
        } else if (pane.covers && overlaps(pane.box, box)) {
          context.globalCompositeOperation = 'destination-out';
          context.fill(pane.path);
          context.globalCompositeOperation = 'source-over';
        }
      }
      context.globalCompositeOperation = 'source-atop';
      context.fillStyle = streaks;
      context.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
      return { image, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top };
    }

    /**
     * `geometry` holds the stage size, the heart of the rose and its radii in CSS
     * pixels. `opening` is the solid area that hides the glass behind the reels.
     */
    function rebuild(geometry, tokens, pixelRatio) {
      const { width, height, opening, centre, hub, arch, rim } = geometry;
      const scale = Math.min(pixelRatio, 1.5, 3200 / Math.max(width, height));
      for (const canvas of [glass, lead]) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      glow.width = Math.ceil(width * GLOW_SCALE);
      glow.height = Math.ceil(height * GLOW_SCALE);

      const random = createRandom(2026);
      const stage = { left: 0, top: 0, right: width, bottom: height };
      const built = buildPanes({ centre, hub, arch, rim });
      for (const pane of built.panes) {
        pane.light = random() * 2 - 1;
        pane.hue = random() * 2 - 1;
      }
      const isHidden = ({ left, top, right, bottom }) =>
        left > opening.left && right < opening.right && top > opening.top && bottom < opening.bottom;
      const panes = built.panes.filter((pane) => overlaps(pane.box, stage) && !isHidden(pane.box));
      const colours = glassColours(tokens);

      unlit = createCanvas(glass.width, glass.height);
      const context = unlit.getContext('2d');
      const streaks = createStreaks(context, random);
      context.scale(scale, scale);
      for (const pane of panes) fillPane(context, pane, colours, false);
      context.globalCompositeOperation = 'source-atop';
      context.fillStyle = streaks;
      context.fillRect(0, 0, width, height);

      const groups = new Map();
      for (const pane of panes) {
        const key = pane.band * SECTORS + pane.sector;
        groups.set(key, [...(groups.get(key) || []), pane]);
      }
      sprites = [...groups].map(([key, group]) => ({
        band: Math.floor(key / SECTORS),
        sector: key % SECTORS,
        ...createSprite(group, panes, colours, streaks, scale),
      }));

      const leadShade = toOklch(tokens['--lead']);
      leadContext.setTransform(scale, 0, 0, scale, 0, 0);
      const weight = clamp(arch * 0.0125, 4, 16);
      paintLead(panes, built.cames, tokens['--lead'], fromOklch({ ...leadShade, l: leadShade.l + 0.16 }), weight);

      glassContext.setTransform(scale, 0, 0, scale, 0, 0);
      glowContext.setTransform(GLOW_SCALE, 0, 0, GLOW_SCALE, 0, 0);
    }

    /** `levelOf(band, sector)` returns the brightness of one group of panes, 0 to 1. */
    function draw(levelOf) {
      // The light of the last draw can still be fading when this design is chosen.
      if (unlit === null) return;
      glassContext.globalAlpha = 1;
      glassContext.save();
      glassContext.setTransform(1, 0, 0, 1, 0, 0);
      glassContext.clearRect(0, 0, glass.width, glass.height);
      glassContext.drawImage(unlit, 0, 0);
      glassContext.restore();
      glowContext.clearRect(0, 0, glow.width / GLOW_SCALE, glow.height / GLOW_SCALE);
      for (const sprite of sprites) {
        const level = levelOf(sprite.band, sprite.sector);
        if (level <= 0.004) continue;
        for (const context of [glassContext, glowContext]) {
          context.globalAlpha = Math.min(1, level);
          context.drawImage(sprite.image, sprite.x, sprite.y, sprite.width, sprite.height);
        }
      }
    }

    return { rebuild, draw };
  }

  /**
   * Turns the state of a draw into pane brightness. `turns` counts how often the light
   * has gone round. Two beams travel, and at full reel speed a pane brightens less
   * than once per second, well below the three flashes per second limit.
   */
  function lightLevels({ reels, locks, turns, travel, full }) {
    const lockOf = BAND_LOCKS[reels];
    return (band, sector) => {
      const locked = locks[lockOf[band]] * 0.86;
      const angle = (sector + 0.5) / SECTORS;
      // Outer rings trail the inner ones, so the beams open like a rose.
      const behind = (((turns - angle - band * 0.035) * 2) % 1 + 1) % 1;
      const beam = behind < 0.12 ? behind / 0.12 : ((1 - behind) / 0.88) ** 1.8;
      const moving = travel * (0.05 + 0.85 * beam) * (1 - locks[lockOf[band]]);
      return Math.max(locked, moving) + (1 - Math.max(locked, moving)) * full;
    };
  }

  globalThis.Doorprize.roseWindow = { createRoseWindow, lightLevels };
})();
