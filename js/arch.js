globalThis.Doorprize = globalThis.Doorprize || {};

// A straight-sided panel under a segmental arch, the outline of a church window.
(function () {
  const SVG = 'http://www.w3.org/2000/svg';

  /** Gives every path in the picture the same outline: face, lead and, if present, ridge. */
  function draw(svg, { left, top, right, bottom }, rise) {
    const half = (right - left) / 2;
    const radius = (half ** 2 + rise ** 2) / (2 * rise);
    const path = `M${left} ${bottom}V${top + rise}A${radius} ${radius} 0 0 1 ${right} ${top + rise}V${bottom}Z`;
    for (const shape of svg.children) shape.setAttribute('d', path);
  }

  /**
   * Flattens the arch of `panel` until every row of text inside `lines` lies below it, but
   * never beyond `lowest`. Panel and rows are measured on the screen.
   */
  function riseAbove(lines, panel, rise, { margin, lowest }) {
    const half = panel.width / 2;
    const middle = panel.left + half;
    const range = document.createRange();
    const corners = [...lines].flatMap((line) => {
      const size = Number.parseFloat(getComputedStyle(line).fontSize);
      range.selectNodeContents(line);
      return [...range.getClientRects()].map((row) => ({
        aside: Math.min(half, Math.max(middle - row.left, row.right - middle) + margin),
        // Capitals start about a third of the font size above the middle of a row.
        below: (row.top + row.bottom) / 2 - size * 0.35 - panel.top - margin,
      }));
    });
    const isCrossed = (height) => {
      const radius = (half ** 2 + height ** 2) / (2 * height);
      return corners.some(({ aside, below }) => radius - Math.sqrt(radius ** 2 - aside ** 2) > below);
    };
    let fitted = rise;
    while (fitted > lowest && isCrossed(fitted)) fitted *= 0.95;
    return fitted;
  }

  function create(parts) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'layer frame');
    for (const part of parts) {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('class', `frame-${part}`);
      svg.append(path);
    }
    return svg;
  }

  globalThis.Doorprize.arch = { create, draw, riseAbove };
})();
