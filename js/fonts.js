globalThis.Doorprize = globalThis.Doorprize || {};

// The fonts for the digits and the title. The files are named in css/style.css, and the
// browser fetches one only when something on the page is written in it.
(function () {
  const FONTS = [
    { id: 'texturina', family: 'Texturina' },
    { id: 'cinzel', family: 'Cinzel' },
    { id: 'bodoni', family: 'Bodoni Moda' },
    { id: 'sansita', family: 'Sansita Swashed' },
    { id: 'rubik', family: 'Rubik' },
    { id: 'anton', family: 'Anton' },
  ];
  // Texturina's figures in units of the font size. The style sheet places the number of
  // the popup for them, and other fonts are scaled and moved to the same place.
  const DRAWN_FOR = { height: 0.703125, advance: 0.653, drop: 0.1284 };
  const FIGURE_WIDTH = 0.62;
  const MEASURING_SIZE = 1000;

  let brush = null;

  const find = (id) => FONTS.find((font) => font.id === id) || FONTS[0];
  const stackOf = (id) => `"${find(id).family}", Georgia, serif`;

  function measure(text, stack) {
    brush ||= document.createElement('canvas').getContext('2d');
    brush.font = `900 ${MEASURING_SIZE}px ${stack}`;
    return brush.measureText(text);
  }

  const widthOf = (text, stack) => measure(text, stack).width / MEASURING_SIZE;

  /** The size, width and vertical shift that put any font's figures where Texturina's stand. */
  function figureStyle(stack) {
    const zero = measure('0', stack);
    const inkHeight = (zero.actualBoundingBoxAscent + zero.actualBoundingBoxDescent) / MEASURING_SIZE;
    const inkMiddle = (zero.actualBoundingBoxAscent - zero.actualBoundingBoxDescent) / 2;
    const lineMiddle = (zero.fontBoundingBoxAscent - zero.fontBoundingBoxDescent) / 2;
    const advance = Math.max(...[...'0123456789'].map((figure) => widthOf(figure, stack)));
    const scale = DRAWN_FOR.height / inkHeight;
    return {
      '--figure-scale': scale.toFixed(4),
      '--figure-width': ((FIGURE_WIDTH * advance * scale) / DRAWN_FOR.advance).toFixed(4),
      '--figure-shift': `${(DRAWN_FOR.drop / scale - (lineMiddle - inkMiddle) / MEASURING_SIZE).toFixed(4)}em`,
    };
  }

  globalThis.Doorprize.fonts = { FONTS, figureStyle, find, stackOf, widthOf };
})();
