globalThis.Doorprize = globalThis.Doorprize || {};

// "Plain": the same reels on the bare wall, for rooms where the window is too much.
(function () {
  const { designs, reelShow } = globalThis.Doorprize;

  const createGround = () => ({ rebuild() {}, paint() {}, warmUp() {} });

  function drawThumbnail(context, width, height, tokens) {
    context.save();
    context.scale(height / 100, height / 100);
    const centre = (width * 100) / height / 2;
    context.fillStyle = tokens['--ground'];
    context.fillRect(0, 0, centre * 2, 100);
    context.beginPath();
    context.arc(centre, 84, 12, 0, Math.PI * 2);
    context.fillStyle = tokens['--tertiary'];
    context.fill();
    reelShow.drawPanelThumbnail(context, centre, tokens, false);
    context.restore();
  }

  designs.register({
    id: 'plain',
    usesReels: true,
    create: (parts) => reelShow.createReelShow(parts, { createGround, frameParts: ['face', 'lead'] }),
    drawThumbnail,
  });
})();
