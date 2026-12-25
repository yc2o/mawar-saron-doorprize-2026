globalThis.Doorprize = globalThis.Doorprize || {};

// "Glass": the reels in front of a rose window whose light follows the draw.
(function () {
  const { designs, reelShow, roseWindow } = globalThis.Doorprize;
  const TAU = Math.PI * 2;

  function createGround(layer) {
    const [glass, glow, lead] = ['layer', 'layer layer-glow', 'layer'].map((className) => {
      const canvas = Object.assign(document.createElement('canvas'), { className });
      layer.append(canvas);
      return canvas;
    });
    const rose = roseWindow.createRoseWindow({ glass, glow, lead });
    return {
      rebuild: rose.rebuild,
      paint: (light, reels) => rose.draw(roseWindow.lightLevels({ reels, ...light })),
      warmUp: () => rose.draw(() => 0.01),
    };
  }

  function drawThumbnail(context, width, height, tokens) {
    context.save();
    context.scale(height / 100, height / 100);
    const centre = { x: (width * 100) / height / 2, y: 84 };
    context.fillStyle = tokens['--ground'];
    context.fillRect(0, 0, centre.x * 2, 100);
    context.strokeStyle = tokens['--lead'];
    context.lineWidth = 1.4;
    const ring = (inner, outer, sectors, colours) => {
      for (let i = 0; i < sectors; i += 1) {
        const [from, to] = [(i / sectors) * TAU, ((i + 1) / sectors) * TAU];
        context.beginPath();
        context.arc(centre.x, centre.y, outer, from, to);
        context.arc(centre.x, centre.y, inner, to, from, true);
        context.closePath();
        context.fillStyle = tokens[colours[i % colours.length]];
        context.fill();
        context.stroke();
      }
    };
    ring(68, 82, 30, ['--primary', '--secondary']);
    ring(62, 68, 60, ['--tertiary', '--secondary']);
    ring(36, 62, 20, ['--secondary', '--primary']);
    ring(31, 36, 40, ['--tertiary', '--secondary']);
    ring(10, 31, 10, ['--primary', '--primary', '--tertiary']);
    context.beginPath();
    context.arc(centre.x, centre.y, 12, 0, TAU);
    context.fillStyle = tokens['--tertiary'];
    context.fill();
    context.lineWidth = 3;
    context.stroke();
    reelShow.drawPanelThumbnail(context, centre.x, tokens, true);
    context.restore();
  }

  designs.register({
    id: 'glass',
    usesReels: true,
    create: (parts) => reelShow.createReelShow(parts, { createGround, frameParts: ['face', 'lead', 'ridge'] }),
    drawThumbnail,
  });
})();
