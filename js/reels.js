globalThis.Doorprize = globalThis.Doorprize || {};

// Draws the digit reels. Every digit is painted once per blur strength onto a tall
// strip, and a frame copies one slice of a strip per reel. That keeps a frame cheap
// enough for the weak laptops that usually sit next to a projector.
(function () {
  // Strip order from top to bottom: 1, 0, 9, 8 ... 1, 0, 9. Higher figures sit above
  // lower ones, so the reel falls as it counts up. The outer slots are never shown whole.
  // They let both ends wrap and give the streaks at the ends something to run into.
  const SLOTS = 13;
  const TOP_OF_ZERO = 11;
  // How much of a reel the ink of the figures fills, whichever font draws them.
  const INK_HEIGHT = 0.8297;
  const MOST_INK_WIDTH = 0.92;
  const MEASURING_SIZE = 1000;
  // Speeds are in figures per second, streaks in figures. The slow half shows what a
  // shutter of 1/48 s would record. Sharp figures above that speed make a whole reel
  // flash up to 15 times per second, which can trigger seizures on a large screen, so
  // the fast half has longer streaks and less contrast than a real shutter would give.
  const BLURS = [
    { speed: 0, streak: 0, contrast: 1 },
    { speed: 1.7, streak: 0.035, contrast: 1 },
    { speed: 2.9, streak: 0.06, contrast: 1 },
    { speed: 4.8, streak: 0.1, contrast: 1 },
    { speed: 7.7, streak: 0.5, contrast: 0.55 },
    { speed: 11.5, streak: 0.7, contrast: 0.45 },
    { speed: 15.8, streak: 0.8, contrast: 0.4 },
  ];
  const BLUR_SCALE = 0.5;
  const MAX_CANVAS_SIDE = 16000;

  const modulo = (value, size) => ((value % size) + size) % size;

  function createStrip(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
  }

  // Averaging a picture with a shifted copy of itself, halving the shift each time,
  // gives an even streak of 32 exposures in five passes.
  function streak(source, length) {
    let current = createStrip(source.width * BLUR_SCALE, source.height * BLUR_SCALE);
    current.getContext('2d').drawImage(source, 0, 0, current.width, current.height);
    let shift = (length * current.height) / SLOTS / 2;
    for (let pass = 0; pass < 5; pass += 1) {
      const next = createStrip(current.width, current.height);
      const context = next.getContext('2d');
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = 0.5;
      context.drawImage(current, 0, -shift / 2);
      context.drawImage(current, 0, shift / 2);
      current = next;
      shift /= 2;
    }
    return current;
  }

  // Halving the height until one row is left averages ten figures, which is the tone
  // every column of the reel has over a full turn.
  function averageRow(strip) {
    const slotHeight = strip.height / SLOTS;
    let row = createStrip(strip.width, slotHeight * 5);
    row.getContext('2d').drawImage(strip, 0, slotHeight, strip.width, slotHeight * 10, 0, 0, row.width, row.height);
    while (row.height > 1) {
      const next = createStrip(row.width, row.height / 2);
      next.getContext('2d').drawImage(row, 0, 0, next.width, next.height);
      row = next;
    }
    return row;
  }

  function soften(strip, contrast) {
    const softened = createStrip(strip.width, strip.height);
    const context = softened.getContext('2d');
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = contrast;
    context.drawImage(strip, 0, 0);
    context.globalAlpha = 1 - contrast;
    context.drawImage(averageRow(strip), 0, 0, strip.width, strip.height);
    return softened;
  }

  function createReels(canvas) {
    const context = canvas.getContext('2d');
    let layout = null;
    let strips = [];
    let colours = null;
    let digits = [0, 0, 0];

    function digitSize(brush, cellWidth, cellHeight, fontFamily) {
      brush.font = `900 ${MEASURING_SIZE}px ${fontFamily}`;
      const zero = brush.measureText('0');
      const widest = Math.max(...Array.from({ length: 10 }, (_, figure) => {
        const box = brush.measureText(String(figure));
        return box.actualBoundingBoxRight + box.actualBoundingBoxLeft;
      }));
      const byHeight = (cellHeight * INK_HEIGHT) / (zero.actualBoundingBoxAscent + zero.actualBoundingBoxDescent);
      return MEASURING_SIZE * Math.min(byHeight, (cellWidth * MOST_INK_WIDTH) / widest);
    }

    function buildStrips(cellWidth, cellHeight, fontFamily) {
      const sharp = createStrip(cellWidth, cellHeight * SLOTS);
      const brush = sharp.getContext('2d');
      brush.font = `900 ${digitSize(brush, cellWidth, cellHeight, fontFamily)}px ${fontFamily}`;
      brush.fillStyle = colours.digit;
      brush.textBaseline = 'alphabetic';
      for (let slot = 0; slot < SLOTS; slot += 1) {
        const figure = String(modulo(TOP_OF_ZERO - slot, 10));
        const box = brush.measureText(figure);
        // Centred on the ink, because a 1 or a 7 looks off-centre on its advance width.
        const x = (cellWidth - box.actualBoundingBoxRight + box.actualBoundingBoxLeft) / 2;
        const zero = brush.measureText('0');
        const y = (slot + 0.5) * cellHeight + (zero.actualBoundingBoxAscent - zero.actualBoundingBoxDescent) / 2;
        brush.fillText(figure, x, y);
      }
      strips = BLURS.map((blur) => {
        const strip = blur.streak === 0 ? sharp : streak(sharp, blur.streak);
        return blur.contrast === 1 ? strip : soften(strip, blur.contrast);
      });
    }

    /** `size` is the CSS size of the canvas, `reels` how many digits it holds. */
    function rebuild({ width, height, reels, pixelRatio, divider, fontFamily, tokens }) {
      const scale = Math.min(pixelRatio, 2, MAX_CANVAS_SIDE / (height * SLOTS));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const gap = divider * scale;
      const cellWidth = (canvas.width - gap * (reels - 1)) / reels;
      layout = { reels, gap, cellWidth, cellHeight: canvas.height };
      colours = { digit: tokens['--on-surface'], face: tokens['--surface'], lead: tokens['--lead'] };
      digits = digits.length === reels ? digits : Array(reels).fill(0);
      buildStrips(cellWidth, canvas.height, fontFamily);
      // Painting every blur strength once lets the graphics card prepare for them now and
      // not in the first moving frame. The still digits cover the result at once.
      for (const { speed } of BLURS) paintReel(0, 0.5, speed, 1);
      drawStill(() => 1);
    }

    function paintFace(x) {
      context.fillStyle = colours.face;
      context.fillRect(x, 0, layout.cellWidth, layout.cellHeight);
    }

    // The reel is a drum, so its face turns away from the light at both edges.
    function paintCurve(x) {
      const shade = context.createLinearGradient(0, 0, 0, layout.cellHeight);
      shade.addColorStop(0, 'rgb(0 0 0 / 0.34)');
      shade.addColorStop(0.04, 'rgb(0 0 0 / 0.12)');
      shade.addColorStop(0.12, 'rgb(0 0 0 / 0)');
      shade.addColorStop(0.88, 'rgb(0 0 0 / 0)');
      shade.addColorStop(0.96, 'rgb(0 0 0 / 0.12)');
      shade.addColorStop(1, 'rgb(0 0 0 / 0.34)');
      context.fillStyle = shade;
      context.fillRect(x, 0, layout.cellWidth, layout.cellHeight);
    }

    function paintReel(index, position, speed, opacity) {
      const { gap, cellWidth, cellHeight } = layout;
      const x = index * (cellWidth + gap);
      let level = 0;
      while (level < BLURS.length - 1 && Math.abs(speed) > (BLURS[level].speed + BLURS[level + 1].speed) / 2) level += 1;
      const strip = strips[level];
      const slotHeight = strip.height / SLOTS;
      const top = (TOP_OF_ZERO - modulo(position, 10)) * slotHeight;
      paintFace(x);
      context.globalAlpha = opacity;
      context.drawImage(strip, 0, top, strip.width, slotHeight, x, 0, cellWidth, cellHeight);
      context.globalAlpha = 1;
      paintCurve(x);
    }

    function paintDividers() {
      context.fillStyle = colours.lead;
      for (let index = 1; index < layout.reels; index += 1) {
        const x = index * (layout.cellWidth + layout.gap) - layout.gap;
        context.fillRect(Math.floor(x), 0, Math.ceil(layout.gap) + 1, layout.cellHeight);
      }
    }

    /** Draws resting digits. `opacityOf(index)` fades single reels for reduced motion. */
    function drawStill(opacityOf) {
      digits.forEach((digit, index) => paintReel(index, digit, 0, opacityOf(index)));
      paintDividers();
    }

    function drawSpin(spin, time) {
      for (let index = 0; index < spin.reels; index += 1) {
        const position = spin.position(index, time);
        const speed = (position - spin.position(index, time - 0.008)) / 0.008;
        paintReel(index, position, speed, 1);
        digits[index] = modulo(Math.round(position), 10);
      }
      paintDividers();
    }

    return {
      rebuild,
      drawStill,
      drawSpin,
      /** The figures in the middle of the opening, read back from the reel positions. */
      showing: () => [...digits],
      setDigits(next) { digits = [...next]; },
    };
  }

  globalThis.Doorprize.reels = { createReels };
})();
