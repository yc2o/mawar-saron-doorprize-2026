(function () {
  'use strict';

  const { paintKit, digitRoll, reelMotion, designs } = globalThis.Doorprize;
  const { unit, easeOut, createCanvas, createRandom, measureDigits, drawDigit, ink, toOklch } = paintKit;
  const gold = '#ffcf72';
  const cream = '#fff2cb';
  const bronze = '#955124';
  const shadow = '#170f17';
  const tau = Math.PI * 2;

  function palette(tokens) {
    const hue = key => toOklch(tokens['--' + key]).h;
    const sky = hue('ground');
    const primary = hue('primary');
    const secondary = hue('secondary');
    return {
      sky: ink(0.23, 0.056, sky), wall: ink(0.37, 0.065, sky),
      trim: ink(0.5, 0.095, secondary), deep: ink(0.24, 0.065, secondary),
      red: ink(0.49, 0.154, primary), dark: ink(0.26, 0.08, primary),
      snow: ink(0.88, 0.036, secondary),
    };
  }

  function brush(c) {
    function fill(colour, edge, weight) {
      c.fillStyle = colour;
      c.fill();
      if (edge) {
        c.lineWidth = weight;
        c.strokeStyle = edge;
        c.stroke();
      }
    }
    function box(x, y, w, h, colour, r = 0, edge, weight = 1) {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      fill(colour, edge, weight);
    }
    function dot(x, y, r, colour, edge, weight = 1) {
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      fill(colour, edge, weight);
    }
    function shape(points, colour, edge, weight = 1) {
      c.beginPath();
      for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
      c.closePath();
      fill(colour, edge, weight);
    }
    function gradient(x, y, w, h, ...colours) {
      const g = c.createLinearGradient(x, y, x + w, y + h);
      colours.forEach((colour, i) => g.addColorStop(i / (colours.length - 1), colour));
      return g;
    }
    function star(x, y, r, colour, n = 4) {
      const coords = [];
      for (let i = 0; i < n * 2; i++) {
        const a = tau * i / (n * 2);
        const d = i % 2 ? r * 0.34 : r;
        coords.push(x + Math.sin(a) * d, y - Math.cos(a) * d);
      }
      shape(coords, colour);
    }
    return { box, dot, shape, gradient, star };
  }

  function tile(w, h, scale, paint) {
    const canvas = createCanvas(w * scale, h * scale);
    const c = canvas.getContext('2d');
    c.scale(canvas.width / 100, canvas.height / 100);
    paint(c, brush(c));
    return canvas;
  }

  function pine({ shape }, x, y, w, h, colour, snow) {
    for (let i = 0; i < 4; i++) {
      const r = w * (1 - 0.17 * i);
      const b = y - h * 0.2 * i;
      shape([x - r, b, x, b - 0.4 * h, x + r, b, x, b - 0.05 * h], colour);
      shape([x - r, b, x, b - 0.4 * h, x, b - 0.05 * h], '#0003');
      shape([x - r, b, x - r * 0.55, b - 0.19 * h, x - r * 0.5, b - 0.09 * h, x, b - 0.05 * h], snow);
    }
  }

  function shutters(w, h, scale, p, small, variant) {
    return tile(w, h, scale, (c, b) => {
      const { box, dot, star, shape, gradient } = b;
      const random = createRandom(506);
      const [light, dark] = variant ? [p.trim, p.deep] : [p.red, p.dark];
      box(0, 0, 100, 100, gradient(0, 0, 0, 100, dark, light, dark));
      for (let i = 0; i < 9; i++) {
        box(i * 12.5, 0, 0.7, 100, '#0003');
        box(i * 12.5 + 0.7, 0, 0.45, 100, '#fff2');
      }
      for (let i = 0; i < (small ? 30 : 300); i++) {
        box(random() * 100, random() * 100, 0.28, random() * 16, i % 2 ? '#fff1' : '#0002');
      }
      if (small) {
        box(6, 5, 88, 90, '#0001', 4, gold, 1.2);
        star(50, 16, 6, gold);
        dot(85, 71, 3, gold);
        return;
      }
      for (const side of [0, 1]) {
        c.save();
        if (side) {
          c.translate(100, 0);
          c.scale(-1, 1);
        }
        box(4, 4, 44, 92, '#0001', 2, bronze, 1.7);
        box(4, 4, 44, 92, '#0000', 2, gold, 0.48);
        box(6, 6, 40, 88, '#0001', 1, gold, 0.24);
        for (let i = 0; i < 20; i++) star(10 + random() * 33, 15 + random() * 57, random() * 1.4, cream);
        shape([6, 72, 24, 62, 46, 77, 46, 94, 6, 94], '#ffda982e');
        shape([6, 80, 46, 70, 46, 94, 6, 94], p.deep);
        for (let i = 0; i < 6; i++) pine(b, 12 + i * 6, 86 + random() * 6, 5, 14 + random() * 19, i % 2 ? p.trim : p.deep, cream);
        shape([6, 87, 20, 91, 46, 85, 46, 94, 6, 94], p.snow);
        for (const y of [24, 78]) {
          shape([0, y - 2, 13, y - 1, 19, y, 13, y + 1, 0, y + 2], shadow, bronze, 0.5);
          dot(4, y, 1, gold);
          dot(12, y, 0.65, gold);
        }
        c.restore();
      }
      box(49.4, 0, 1.2, 100, gold);
      c.translate(50, 46);
      c.scale(1, w / h);
      const metal = gradient(-24, -24, 48, 48, bronze, cream, gold, bronze, gold);
      dot(0, 0, 25, dark, metal, 2);
      dot(0, 0, 22, p.deep, gold, 0.5);
      for (let i = 0; i < 32; i++) {
        c.rotate(tau / 32);
        dot(0, 20, 0.48, gold);
      }
      if (variant) {
        for (let i = 0; i < 6; i++) {
          c.rotate(tau / 6);
          box(-0.9, -16, 1.8, 16, cream);
          shape([-6, -14, 0, -10, 6, -14, 0, -7], gold);
          shape([0, -18, 2, -15, 0, -12, -2, -15], cream);
        }
      } else {
        star(0, 0, 18, metal, 8);
        star(0, 0, 12, cream);
      }
      dot(0, 0, 4, light, gold, 1);
      box(-0.45, -27, 0.9, 54, '#3018009c');
    });
  }

  function treasure(w, h, scale, kind) {
    return tile(w, h, scale, (c, { box, star, shape, dot, gradient }) => {
      box(0, 0, 100, 100, gradient(0, 0, 0, 100, bronze, gold, cream, gold));
      c.translate(50, 53);
      c.scale(1, w / h);
      const red = '#bc3621';
      const green = '#175443';
      if (!kind) star(0, 0, 39, red, 6);
      if (kind === 1) {
        dot(0, 23, 8, bronze);
        dot(0, -24, 7, bronze);
        box(-22, -26, 44, 49, red, [22, 22, 0, 0]);
        box(-30, 14, 60, 9, bronze, 4);
        star(-8, -6, 9, gold);
      }
      if (kind === 2) {
        box(-10, -5, 20, 35, red, 3);
        box(-23, 25, 46, 7, green, 3);
        shape([0, -39, 8, -19, 0, -8, -8, -19], bronze);
        dot(0, -19, 4, cream);
      }
      if (kind === 3) {
        shape([-36, -7, -6, 0, -26, 18], green);
        dot(1, 5, 21, red);
        dot(14, -11, 14, green);
        dot(17, -15, 3, cream);
        shape([26, -15, 38, -10, 26, -7], bronze);
        dot(-7, 4, 12, green);
      }
      if (kind === 4) {
        box(-2, -28, 5, 23, bronze);
        shape([0, -23, 11, -32, 26, -32, 16, -22], green);
        for (const x of [-9, 9]) dot(x, 5, 20, red);
        dot(-16, -2, 5, cream);
      }
    });
  }

  function layout(w, h, count) {
    const portrait = w <= h * 0.95;
    const pitch = Math.min(w * (portrait ? 0.95 : 0.785) / count, h * 0.41);
    const tall = Math.min(h * (portrait ? 0.202 : 0.42), pitch * 1.88);
    const middle = h * (portrait ? 0.505 : 0.51);
    const top = middle - tall / 2;
    const left = (w - count * pitch) / 2;
    const slots = Array.from({ length: count }, (_, i) => ({
      x: left + (i + 0.096) * pitch, y: top + tall * 0.058, w: pitch * 0.808, h: tall * 0.884,
    }));
    const windows = [];
    function row(n, start, end, y, maxHeight) {
      const step = (end - start) / n;
      const width = Math.min(step * 0.61, maxHeight * 0.86);
      for (let i = 0; i < n; i++) {
        windows.push({ x: start + step * (i + 0.5) - width / 2, y: y - width * 0.56, w: width, h: width * 1.12 });
      }
    }
    if (portrait) {
      for (const y of [0.246, 0.353, 0.659, 0.766]) row(6, w * 0.02, w * 0.98, h * y, h * 0.072);
    } else {
      row(10, w * 0.04, w * 0.96, h * 0.21, h * 0.106);
      for (const ratio of [0.37, 0.51, 0.65]) {
        row(1, 0, left, ratio * h, h * 0.096);
        row(1, w - left, w, ratio * h, h * 0.096);
      }
      row(4, w * 0.038, w * 0.393, h * 0.833, h * 0.129);
      row(4, w * 0.607, w * 0.962, h * 0.833, h * 0.129);
    }
    return { w, h, portrait, slots, windows, pitch, top, tall, middle, left };
  }

  function snowfall(c, w, h, p) {
    const random = createRandom(724);
    const { dot, star } = brush(c);
    for (let i = 0; i < 450; i++) {
      const x = random() * w;
      const y = random() * h;
      const r = h * (0.0004 + random() ** 3 * 0.002);
      if (i % 11 === 0) star(x, y, r * 3, cream);
      else dot(x, y, r, i % 3 ? '#fff8' : p.snow);
    }
  }

  function facade(c, g, p, scale) {
    const { w, h, top, tall, middle, left, windows, slots, portrait, pitch } = g;
    const b = brush(c);
    const { gradient, box, shape, dot, star } = b;
    const random = createRandom(23);
    const s = Math.min(h, w) * 0.01;
    const roof = portrait ? h * 0.182 : h * 0.124;
    const floor = h * 0.936;
    const brass = (x, width) => gradient(x, 0, width, 0, bronze, gold, cream, bronze, gold, bronze);
    box(0, 0, w, h, gradient(0, 0, 0, h, p.sky, p.trim, p.sky));
    snowfall(c, w, h, p);
    box(0, roof, w, floor - roof, gradient(0, roof, 0, floor, p.deep, p.wall, p.deep));
    for (let y = roof; y < floor; y += s * 2.1) {
      for (let x = -random() * 6 * s; x < w; x += s * 6) {
        box(x, y, 5.86 * s, 1.95 * s, random() > 0.5 ? '#fff1' : '#0001', s * 0.24);
      }
    }
    const snow = (x, y, width, depth) => {
      box(x, y, width, depth, p.snow, depth / 2);
      for (let a = x + depth; a < x + width - depth; a += depth * 0.66) {
        const r = depth * (0.45 + random() * 0.46);
        dot(a, y + depth * 0.35, r, '#fff9ec');
        if (random() < 0.17) shape([a - r * 0.42, y + r, a, y + 2.6 * r, a + r * 0.48, y + r], p.snow);
      }
    };
    function cornice(y, depth) {
      box(0, y, w, depth * 2.4, gradient(0, y, 0, depth * 2.4, shadow, bronze, p.dark, shadow));
      box(0, y + depth, w, depth * 0.16, gold);
      snow(0, y - depth * 0.74, w, depth);
    }
    cornice(roof, 1.14 * s);
    cornice(top - 1.4 * s, s);
    cornice(top + tall + s, s);
    box(0, floor, w, h - floor, gradient(0, floor, 0, h - floor, p.snow, p.trim, p.sky));
    snow(0, floor, w, 1.4 * s);
    for (let i = 0; i < 4; i++) {
      const width = Math.min(w * 0.75, h * (0.26 + i * 0.04));
      const y = floor + h * 0.014 * i;
      box((w - width) / 2, y, width, 0.018 * h, gradient(0, y, 0, h * 0.017, p.snow, p.wall, shadow));
    }

    for (const [i, win] of windows.entries()) {
      const { x, y, w: a, h: height } = win;
      const u = a / 100;
      c.save();
      c.translate(x, y);
      c.scale(u, u);
      box(-13, -12, 126, 141, shadow, 6);
      box(-10, -9, 120, 129, brass(-10, 120), 4);
      box(-6, -6, 112, 122, p.dark);
      box(-2, -2, 104, 116, gold);
      if (i % 3 !== 1) {
        shape([-22, -7, 50, -37, 122, -7, 115, -1, -15, -1], p.dark, bronze, 2);
        shape([-24, -7, 50, -41, 124, -7, 120, -1, 50, -29, -20, -1], cream);
        star(50, -14, 11, gold);
      } else {
        box(-14, -21, 128, 20, p.trim, [10, 10, 0, 0], bronze, 2);
        snow(-17, -25, 134, 9);
      }
      box(-18, 114, 136, 13, bronze, 3);
      snow(-20, 112, 140, 8);
      c.restore();
      win.door = tile(a, height, scale, (ctx) => {
        ctx.drawImage(shutters(a, height, scale, p, true, i % 2), 0, 0, 100, 100);
        ctx.fillStyle = cream;
        ctx.textAlign = 'center';
        ctx.font = 'bold 55px Georgia, serif';
        ctx.fillText(String(1 + (i * 7 + 4) % 24), 50, 70);
      });
    }
    box(left, top, w - left * 2, tall, gradient(0, top, 0, tall, shadow, p.dark, shadow), s);
    for (const { x, y, w: a, h: height } of slots) {
      const r = Math.min(a * 0.1, height * 0.055);
      box(x - r, y - r, a + 2 * r, height + 2 * r, brass(x - r, a + 2 * r), r);
      box(x - r * 0.82, y - r * 0.82, a + r * 1.64, height + r * 1.64, p.dark, r * 0.75);
      box(x - r * 0.5, y - r * 0.5, a + r, height + r, brass(x, a), r * 0.5);
      box(x - r * 0.28, y - r * 0.28, a + r * 0.56, height + r * 0.56, shadow);
      for (const cx of [x - r * 0.66, x + a + r * 0.66]) {
        for (let k = 0; k < 11; k++) dot(cx, y + k * height / 10, r * 0.105, gold);
      }
    }
    for (let i = 0; i <= slots.length; i++) {
      const x = left + pitch * i;
      const r = pitch * 0.032;
      box(x - r, top, 2 * r, tall, brass(x - r, 2 * r));
      for (const y of [top, top + tall]) {
        box(x - 2 * r, y - r, 4 * r, r * 2, bronze, r / 3, gold, r * 0.14);
        star(x, y, r, cream);
      }
      dot(x, middle, r * 1.6, shadow, bronze, r * 0.3);
      star(x, middle, r * 1.4, gold);
    }
    for (const x of [0, w]) {
      for (let i = 0; i < 4; i++) {
        const height = (portrait ? 23 : 30) * s * (1 - 0.17 * i);
        pine(b, x + (x ? -1 : 1) * i * s * 1.65, floor + s * (1 + 0.65 * i), height * 0.23, height, i % 2 ? p.deep : p.trim, p.snow);
      }
    }

    function garland(start, end, y, drop, size) {
      const steps = Math.ceil((end - start) / size * 2.6);
      for (let i = 0; i <= steps; i++) {
        const x = start + (end - start) * i / steps;
        const cy = y + Math.sin(Math.PI * i / steps) * drop;
        const r = size * (0.72 + random() * 0.35);
        dot(x, cy, r, '#0d2a22');
        for (let k = 0; k < 8; k++) {
          const a = random() * tau;
          shape([x - r * 0.26, cy, x + Math.cos(a) * r * 1.7, cy + Math.sin(a) * r * 1.48, x + r * 0.4, cy], k % 2 ? '#24634c' : '#163f36');
        }
        if (i % 4 === 0) {
          dot(x, cy + size * 0.53, size * 0.51, i % 8 ? '#c53024' : gold);
          dot(x - size * 0.18, cy + size * 0.36, size * 0.15, cream);
        }
      }
    }
    for (let i = 0; i < slots.length; i++) {
      garland(left + pitch * i, left + pitch * (i + 1), top + tall - s, s * 2.2, s * 0.98);
    }
    const lampGlow = paintKit.softGlow(alpha => ink(0.8, 0.15, 68, alpha));
    function lamp(x, y, size) {
      c.save();
      c.translate(x, y);
      c.scale(size, size);
      c.drawImage(lampGlow, -6, -6, 12, 12);
      box(-0.14, -2, 0.28, 4, shadow);
      shape([-1.36, -1.12, 0, -2.24, 1.36, -1.12], shadow, bronze, 0.1);
      shape([-1.04, -1.08, 1.04, -1.08, 0.74, 1.36, -0.74, 1.36], gradient(0, -1.08, 0, 2.44, gold, cream, gold), shadow, 0.18);
      box(-0.18, -1.08, 0.16, 2.4, bronze);
      box(-1, 1.23, 2, 0.32, shadow);
      dot(0, 1.9, 0.26, gold);
      c.drawImage(lampGlow, -3, -3, 6, 6);
      c.restore();
    }
    for (const sign of [-1, 1]) {
      lamp(w / 2 + sign * (portrait ? w * 0.235 : w * 0.093), floor - h * (portrait ? 0.052 : 0.079), s * 1.27);
    }
    const swags = portrait ? 2 : 5;
    for (let i = 0; i < swags; i++) {
      garland(w * i / swags, w * (i + 1) / swags, roof - s * 1.28, s * 1.38, s * 0.73);
    }
    for (let i = 0; i < 6000; i++) box(random() * w, random() * h, s * 0.22, s * 0.12, i % 2 ? '#fff1' : '#0001');
  }

  function createCues({ tone, thud, now, isAudible, ringBell }) {
    let tick = -1;
    function knock(at, frequency, peak, decay) {
      thud({ frequency, sharpness: 0.72, at, peak, decay });
      tone({ type: 'sine', from: frequency * 1.36, to: frequency, at, attack: 0.002, peak: peak * 0.58, decay });
    }
    return {
      started() {
        if (!isAudible()) return;
        const at = now();
        knock(at, 680, 0.43, 0.06);
        knock(at + 0.066, 290, 0.5, 0.13);
        for (let i = 0; i < 8; i++) {
          tone({ type: 'triangle', from: 370 - 23 * i, to: 315 - 21 * i, at: at + 0.07 + 0.024 * i, attack: 0.008, peak: 0.07, decay: 0.053 });
        }
      },
      pulse(slow) {
        if (!isAudible()) return;
        const at = now();
        if (at - tick < 0.074) return;
        tick = at;
        knock(at, 470 - slow * 145, 0.108 + slow * 0.12, 0.047 + slow * 0.04);
      },
      settling() {},
      revealed(index, last) {
        if (!isAudible()) return;
        knock(now(), last ? 110 : 190 + index * 17, 0.72, last ? 0.42 : 0.23);
      },
      finished() {
        if (!isAudible()) return;
        const at = now();
        [784, 988, 1175, 1568, 1976].forEach((frequency, i) => ringBell(frequency, at + i * 0.082, 0.19, 1.48));
      },
      stopped() { tick = -1; },
    };
  }

  function create({ layer, stage, emit, blocks }) {
    const house = createCanvas(1, 1, 'layer');
    const front = createCanvas(1, 1, 'layer');
    layer.append(house, front);
    const c = front.getContext('2d');
    const glow = paintKit.softGlow(alpha => ink(0.83, 0.149, 75, alpha));
    const { star } = brush(c);
    let g, doors, icons, figures, drum, veil, shown, roll, end, calm, animation;
    let closed = true;

    function light(x, y, r, opacity) {
      c.globalAlpha = unit(opacity);
      c.drawImage(glow, x - r, y - r, 2 * r, 2 * r);
      c.globalAlpha = 1;
    }

    function rebuild({ tokens, fontFamily, digitCount, pixelRatio }) {
      cancelAnimationFrame(animation);
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const scale = Math.min(2, pixelRatio);
      const p = palette(tokens);
      g = layout(w, h, digitCount);
      for (const canvas of [house, front]) {
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        canvas.getContext('2d').scale(scale, scale);
      }
      facade(house.getContext('2d'), g, p, scale);
      const slot = g.slots[0];
      const windowSize = Math.max(...g.windows.map(win => win.w));
      icons = Array.from({ length: 5 }, (_, i) => treasure(windowSize, windowSize * 1.12, scale, i));
      doors = [0, 1].map(i => shutters(slot.w, slot.h, scale, p, false, i));
      const metrics = measureDigits(fontFamily);
      const digitHeight = Math.min(slot.h * 0.84, slot.w * 0.86 / metrics.aspect);
      const box = { width: slot.w, digitHeight, digitBase: (slot.h + digitHeight) / 2, figures: metrics };
      figures = Array.from({ length: 10 }, (_, i) => {
        const canvas = createCanvas(slot.w * scale, slot.h * scale);
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        ctx.translate(0, slot.h * 0.009);
        drawDigit(ctx, i, box, '#fff4bb');
        ctx.translate(0, -slot.h * 0.009);
        drawDigit(ctx, i, box, p.sky);
        return canvas;
      });
      drum = tile(slot.w, slot.h, scale, (ctx, b) => {
        b.box(0, 0, 100, 100, b.gradient(0, 0, 0, 100, bronze, gold, cream, '#fffae6', cream, gold, bronze));
        const random = createRandom(59);
        for (let i = 0; i < 230; i++) b.box(random() * 100, random() * 100, random() * 40, 0.17, '#9b491009');
      });
      veil = tile(slot.w, slot.h, scale, (ctx, b) => {
        b.box(0, 0, 100, 100, b.gradient(0, 0, 0, 100, '#240c00be', '#49200105', '#0000', '#49200105', '#240c00be'));
        b.box(0, 0, 100, 100, b.gradient(0, 0, 100, 0, '#57220154', '#0000', '#0000', '#0000', '#57220154'));
      });
    }

    function windowAt(win, i, time, dark) {
      const { x, y, w, h } = win;
      const distance = Math.abs((x + w / 2) / g.w - 0.5) * 2;
      const last = g.slots.length - 1;
      const group = i % 2 ? last : Math.min(last - 1, Math.floor(distance * last));
      const at = roll ? roll.motion.contactAt(group) : -1;
      const delay = group === last ? distance * 0.45 : 0;
      const open = closed ? 0 : calm ? unit((time - at) * 4) : easeOut((time - at - delay) * 3.8);
      const pulse = roll && !calm && time < end ? Math.max(0, 1 - Math.abs((time * 7 + 24 - i) % 24 - 1)) : 0;
      if (open > 0) c.drawImage(icons[i % 5], x, y, w, h);
      if (open < 1) {
        c.globalAlpha = calm ? 1 - open : 1;
        c.drawImage(win.door, x, y, calm ? w : w * (1 - open), h);
        c.globalAlpha = 1;
      }
      if (pulse || open) light(x + w / 2, y + h / 2, w * 1.34, (pulse * 0.94 + open * 0.26) * (1 - dark));
    }

    function slotAt(slot, i, time, dark, celebration) {
      const { x, y, w, h } = slot;
      const last = i === g.slots.length - 1;
      const age = roll ? time - roll.motion.contactAt(i) : 2;
      const open = closed ? 0 : calm ? unit(age / 0.3) : Math.min(easeOut((time + 0.03) * 3.2), 1 - (last ? dark * 0.68 : 0));
      if (open > 0) {
        const { figure, next, blend } = roll && !calm ? roll.at(i, time) : { figure: shown[i], blend: 0 };
        c.save();
        c.beginPath();
        c.rect(x, y, w, h);
        c.clip();
        c.drawImage(drum, x, y, w, h);
        function stamp(digit, offset) {
          const height = h * (1 - 0.28 * offset * offset);
          c.drawImage(figures[digit], x, y + h * 0.5 + offset * h * 0.98 - height / 2, w, height);
        }
        stamp(figure, -blend);
        if (blend) stamp(next, 1 - blend);
        c.drawImage(veil, x, y, w, h);
        if (dark && !last) {
          c.fillStyle = 'rgba(8,13,20,' + dark * 0.54 + ')';
          c.fillRect(x, y, w, h);
        }
        c.restore();
      }
      if (open < 1) {
        const face = doors[i % 2];
        const half = face.width / 2;
        const width = w / 2 * (calm ? 1 : 1 - open);
        c.globalAlpha = calm ? 1 - open : 1;
        // Each leaf grows taller at the free edge as it swings toward the audience.
        const strips = calm || open === 0 || dark === 1 ? 1 : 9;
        for (let j = 0; j < strips; j++) {
          const depth = calm ? 0 : h * 0.048 * Math.sin(open * Math.PI) * (j + 0.5) / strips;
          const sx = j * half / strips;
          const dx = j * width / strips;
          const piece = width / strips + 0.35;
          c.drawImage(face, sx, 0, half / strips, face.height, x + dx, y - depth, piece, h + depth * 2);
          c.drawImage(face, face.width - sx - half / strips, 0, half / strips, face.height, x + w - dx - piece, y - depth, piece, h + depth * 2);
        }
        c.globalAlpha = 1;
        light(x + w / 2, y + h * 0.46, w * 0.33, 0.32 * (1 - open));
      }
      if (!calm && age >= 0 && age < 0.85) {
        const t = unit(age / 0.85);
        const spread = easeOut(t);
        for (let k = 0; k < 24; k++) {
          const angle = k / 24 * tau;
          const dx = Math.cos(angle) * w * (0.42 + spread * 0.31);
          const dy = Math.sin(angle) * h * (0.43 + spread * 0.29);
          star(x + w / 2 + dx, y + h / 2 + dy + t * t * w * 0.18, (1 - t) * w * (k % 3 ? 0.023 : 0.058), k % 2 ? gold : cream);
        }
        light(x + w / 2, y + h * 0.9, w, (1 - t) ** 3);
      }
      if (celebration) light(x + w / 2, y, w, celebration * 0.38);
    }

    function burst(age) {
      if (age < 0 || age > 1.12 || calm) return;
      const t = age / 1.12;
      const { w, middle, tall } = g;
      const reach = easeOut(t * 1.55);
      const fade = (1 - t) ** 2;
      for (const sign of [-1, 1]) {
        const x = w / 2 + sign * w * 0.53 * reach;
        for (const edge of [-1, 1]) {
          const y = middle + edge * tall / 2;
          light(x, y, tall * 0.72, fade);
          for (let i = 0; i < 22; i++) {
            const u = i / 22;
            const dx = -sign * w * 0.36 * reach * u;
            const dy = edge * tall * (0.05 + reach * 0.43 * Math.sin(i * 2.44) ** 2);
            star(x + dx, y + dy, tall * (i % 5 ? 0.018 : 0.049) * (1 - t), i % 2 ? gold : cream);
          }
        }
      }
    }

    function paint(time, celebration = 0) {
      const last = g.slots.length - 1;
      const remaining = roll ? roll.motion.contactAt(last) - time : Infinity;
      const dark = !roll || calm ? 0 : unit((time - roll.motion.contactAt(last - 1)) * 3) * (1 - easeOut(-remaining * 5));
      c.clearRect(0, 0, g.w, g.h);
      g.windows.forEach((win, i) => windowAt(win, i, time, dark));
      if (dark) {
        c.fillStyle = 'rgba(2,8,17,' + 0.69 * dark + ')';
        c.fillRect(0, 0, g.w, g.h);
      }
      g.slots.forEach((slot, i) => slotAt(slot, i, time, dark, celebration));
      burst(-remaining);
    }

    return {
      rebuild,
      settleSeconds: reelMotion.settleSeconds,
      cues: createCues(blocks),
      rest(digits) {
        cancelAnimationFrame(animation);
        roll = null;
        closed = !digits;
        shown = digits || Array(g.slots.length).fill(0);
        paint(2);
      },
      begin({ isCalm }) {
        cancelAnimationFrame(animation);
        calm = isCalm;
        roll = digitRoll.createRoll({ fromDigits: shown, emit: calm ? { ...emit, pulse() {} } : emit });
        closed = false;
        end = Infinity;
      },
      settle(digits, at, seconds) {
        shown = digits;
        end = at + seconds;
        roll.settle(digits, at, seconds);
      },
      frame(time) {
        roll.step(time);
        paint(time);
        if (time >= end) {
          // The app pauses on the number before the popup. Finish the outward wave in that pause.
          const start = performance.now();
          function tail(now) {
            const elapsed = (now - start) / 1000;
            paint(time + elapsed);
            if (elapsed < 0.89) animation = requestAnimationFrame(tail);
          }
          animation = requestAnimationFrame(tail);
        }
      },
      win(amount) {
        if (!closed) paint(roll ? end + 2 : 2, amount);
      },
      popupBox() {
        const rect = stage.getBoundingClientRect();
        const width = Math.min(g.w * 0.96, g.w - 2 * g.left + g.w * 0.08);
        return {
          left: rect.left + (g.w - width) / 2,
          top: rect.top + g.h * (g.portrait ? 0.188 : 0.1),
          width,
          height: g.h * (g.portrait ? 0.61 : 0.665),
          rise: g.h * 0.065,
        };
      },
      dispose() {
        cancelAnimationFrame(animation);
        house.remove();
        front.remove();
      },
    };
  }

  function drawThumbnail(c, width, height, tokens) {
    const p = palette(tokens);
    const g = layout(width, height, 3);
    facade(c, g, p, 1);
    for (const win of g.windows) c.drawImage(win.door, win.x, win.y, win.w, win.h);
    g.slots.forEach(({ x, y, w, h }, i) => c.drawImage(shutters(w, h, 1, p, false, i % 2), x, y, w, h));
  }

  designs.register({ id: 'advent', create, drawThumbnail, usesReels: false, soundLevel: 0.72 });
})();


