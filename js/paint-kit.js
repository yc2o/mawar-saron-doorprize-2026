globalThis.Doorprize = globalThis.Doorprize || {};

// Drawing helpers shared by the designs that paint their whole stage on canvases.
(function () {
  const TAU = Math.PI * 2;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const unit = (value) => clamp(value, 0, 1);
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const easeOut = (x) => 1 - (1 - unit(x)) ** 3;
  const easeInOut = (x) => { const u = unit(x); return u * u * (3 - 2 * u); };
  const between = (from, to, x) => easeInOut((x - from) / (to - from));

  // A fixed seed keeps every star and every house in its place when the stage is repainted.
  function createRandom(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createCanvas(width, height, className = '') {
    const canvas = Object.assign(document.createElement('canvas'), { className });
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
  }

  /* Colour */

  function toOklch(hex) {
    const [r, g, b] = [1, 3, 5].map((offset) => {
      const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return {
      l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      c: Math.hypot(a, bb),
      h: ((Math.atan2(bb, a) / TAU) * 360 + 360) % 360,
    };
  }

  const ink = (l, c, h, alpha = 1) => `oklch(${l.toFixed(4)} ${c.toFixed(4)} ${h.toFixed(1)} / ${alpha})`;

  /* Pictures of light, painted once and stretched, turned and faded afterwards */

  function paintGlow(size, stops) {
    const canvas = createCanvas(size, size);
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, colour] of stops) gradient.addColorStop(at, colour);
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    return canvas;
  }

  const softGlow = (colour, strength = 1) => paintGlow(256, [
    [0, colour(strength)], [0.12, colour(0.66 * strength)], [0.3, colour(0.29 * strength)],
    [0.55, colour(0.085 * strength)], [0.8, colour(0.015 * strength)], [1, colour(0)],
  ]);

  /* Figures */

  // Fonts differ in the size of their figures, so all measures come from the ink.
  const FIGURE_SIZE = 200;
  const DIGITS = [...'0123456789'];

  function measureDigits(fontFamily) {
    const context = createCanvas(1, 1).getContext('2d');
    context.font = `900 ${FIGURE_SIZE}px ${fontFamily}`;
    const boxes = DIGITS.map((digit) => {
      const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = context.measureText(digit);
      return { left, right, ascent, descent };
    });
    const { ascent, descent } = boxes[0];
    const height = ascent + descent;
    return { font: context.font, boxes, height, descent, aspect: Math.max(...boxes.map(({ left, right }) => left + right)) / height };
  }

  /** Sets the context up so that `paint(text, x, y, scale)` puts the ink where the box wants it. */
  function placeDigit(context, digit, { width, digitHeight, digitBase, figures }, paint) {
    const { left, right } = figures.boxes[digit];
    const scale = digitHeight / figures.height;
    context.save();
    context.translate(width / 2, digitBase);
    context.scale(scale, scale);
    context.font = figures.font;
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    paint(String(digit), (left - right) / 2, -figures.descent, scale);
    context.restore();
  }

  function drawDigit(context, digit, box, colour) {
    placeDigit(context, digit, box, (text, x, y) => {
      context.fillStyle = colour;
      context.fillText(text, x, y);
    });
  }

  globalThis.Doorprize.paintKit = {
    clamp, unit, lerp, easeOut, easeInOut, between, createRandom, createCanvas, toOklch, ink, paintGlow, softGlow, measureDigits, placeDigit, drawDigit,
  };
})();
