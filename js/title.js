globalThis.Doorprize = globalThis.Doorprize || {};

// The rules for the title on the stage: how much text it takes, what an empty field means,
// and how large the text can be in the place a design leaves for it.
(function () {
  const DEFAULT_TITLE = 'Doorprize Natal\nGPdI Mawar Saron 2026';
  const MAX_LINES = 3;
  const MAX_LENGTH = 120;
  // Text that is broken into more rows has to become this much larger to be worth it.
  const WORTH_BREAKING = 1.35;

  /** Keeps what is typed as it is, apart from too many lines and too many characters. */
  function limit(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const kept = [...lines.slice(0, MAX_LINES - 1), ...(lines.length >= MAX_LINES ? [lines.slice(MAX_LINES - 1).join(' ')] : [])];
    return [...kept.join('\n')].slice(0, MAX_LENGTH).join('');
  }

  function linesOf(text) {
    const lines = limit(text).split('\n').map((line) => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
    return lines.length > 0 ? lines : DEFAULT_TITLE.split('\n');
  }

  const tabTitle = (text) => linesOf(text).join(' ');

  function rowsNeeded(line, width, widthOf) {
    let rows = 1;
    let row = '';
    for (const word of line.split(' ')) {
      if (widthOf(word) > width) return Infinity;
      const longer = row ? `${row} ${word}` : word;
      if (widthOf(longer) > width) {
        rows += 1;
        row = word;
      } else {
        row = longer;
      }
    }
    return rows;
  }

  /**
   * Finds the font size for a place of `width` by `height` pixels. `widthOf` measures a
   * text at a font size of one pixel. `breaks` tells whether lines have to be broken.
   */
  function fit({ lines, widthOf, width, height, lineHeight, largest }) {
    const unbroken = Math.min(
      largest,
      height / (lines.length * lineHeight),
      width / Math.max(...lines.map((line) => widthOf(line))),
    );
    for (let size = largest; size > unbroken * WORTH_BREAKING; size -= largest / 50) {
      const rows = lines.reduce((sum, line) => sum + rowsNeeded(line, width / size, widthOf), 0);
      if (rows * lineHeight * size <= height) return { size, breaks: true };
    }
    return { size: unbroken, breaks: false };
  }

  globalThis.Doorprize.title = { DEFAULT_TITLE, MAX_LENGTH, MAX_LINES, fit, limit, linesOf, tabTitle };
})();
