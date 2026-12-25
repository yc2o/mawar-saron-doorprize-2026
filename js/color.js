globalThis.Doorprize = globalThis.Doorprize || {};

(function () {
  // Kept this close to pure black and white because a softer pair cannot reach
  // 4.5:1 against every mid-grey.
  const NEAR_BLACK = '#040404';
  const NEAR_WHITE = '#fefefe';
  const TEXT_CONTRAST = 4.5;
  const CONTROL_CONTRAST = 3;
  const ERROR_HUE = '#e5484d';
  const MUTED_PERCENT = 40;

  function isHex(text) {
    return typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text);
  }

  function toChannels(hex) {
    return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  }

  function mix(hexFrom, hexTo, amount) {
    const target = toChannels(hexTo);
    const channels = toChannels(hexFrom).map((value, i) =>
      Math.round(value + (target[i] - value) * amount));
    return '#' + channels.map((value) => value.toString(16).padStart(2, '0')).join('');
  }

  // WCAG 2.x relative luminance.
  function luminance(hex) {
    const [red, green, blue] = toChannels(hex).map((value) => {
      const unit = value / 255;
      return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrastRatio(hexA, hexB) {
    const [darker, lighter] = [luminance(hexA), luminance(hexB)].sort((a, b) => a - b);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function readableOn(hex) {
    return contrastRatio(hex, NEAR_BLACK) >= contrastRatio(hex, NEAR_WHITE) ? NEAR_BLACK : NEAR_WHITE;
  }

  // Shifts the preferred colour towards white or black only as far as needed,
  // so the palette hue survives. Returns null when no shade satisfies every background.
  function shadeFor(preferred, backgrounds, minimum) {
    for (let percent = 0; percent <= 100; percent += 1) {
      for (const pole of [NEAR_WHITE, NEAR_BLACK]) {
        const shade = mix(preferred, pole, percent / 100);
        if (backgrounds.every((background) => contrastRatio(shade, background) >= minimum)) {
          return shade;
        }
      }
    }
    return null;
  }

  function mutedOn(background) {
    const text = readableOn(background);
    let percent = MUTED_PERCENT;
    let muted = mix(text, background, percent / 100);
    while (percent > 0 && contrastRatio(muted, background) < TEXT_CONTRAST) {
      percent -= 5;
      muted = mix(text, background, percent / 100);
    }
    return muted;
  }

  // Some ground and surface pairs leave no single focus colour visible on both.
  // The surface then moves towards the ground until one exists.
  function fitSurface(ground, surface, accent) {
    let fitted;
    let focus = null;
    for (let percent = 0; !focus; percent += 5) {
      fitted = mix(surface, ground, percent / 100);
      focus = shadeFor(accent, [ground, fitted], CONTROL_CONTRAST);
    }
    return { surface: fitted, focus };
  }

  /**
   * Expects every role to be a six-digit hex colour. The returned --surface can
   * differ from the requested one, see fitSurface.
   */
  function deriveTokens(palette) {
    const [ground, requestedSurface, primary, secondary, tertiary] =
      ['ground', 'surface', 'primary', 'secondary', 'tertiary']
        .map((role) => palette[role].toLowerCase());
    const { surface, focus } = fitSurface(ground, requestedSurface, tertiary);
    return {
      '--ground': ground,
      '--on-ground': readableOn(ground),
      '--surface': surface,
      '--on-surface': readableOn(surface),
      '--on-surface-muted': mutedOn(surface),
      '--primary': primary,
      '--on-primary': readableOn(primary),
      '--secondary': secondary,
      '--on-secondary': readableOn(secondary),
      '--tertiary': tertiary,
      '--on-tertiary': readableOn(tertiary),
      '--outline': shadeFor(surface, [surface], CONTROL_CONTRAST),
      '--focus': focus,
      '--lead': mix(ground, NEAR_BLACK, 0.75),
      '--error-text': shadeFor(ERROR_HUE, [surface], TEXT_CONTRAST),
    };
  }

  globalThis.Doorprize.color = { isHex, contrastRatio, readableOn, deriveTokens };
})();
