globalThis.Doorprize = globalThis.Doorprize || {};

// One group of presets in the settings: a box to tick for each preset, a button to listen
// to it, and, as soon as several are ticked, the question how they share a draw.
(function () {
  const { i18n, presets } = globalThis.Doorprize;
  const SVG = 'http://www.w3.org/2000/svg';
  const PLAY = 'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z';
  const STOP = 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z';

  function make(tag, properties, ...children) {
    const { i18nKey, ...rest } = properties;
    const element = Object.assign(document.createElement(tag), rest);
    if (i18nKey) element.dataset.i18n = i18nKey;
    element.append(...children);
    return element;
  }

  function icon(className, shape) {
    const svg = document.createElementNS(SVG, 'svg');
    const path = document.createElementNS(SVG, 'path');
    svg.setAttribute('class', `icon ${className}`);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', shape);
    svg.append(path);
    return svg;
  }

  /** Plays one sample at a time and keeps the buttons in step with it. */
  function createSampler(sounds) {
    let playing = null;
    let timer = 0;

    function label({ button, group, id }) {
      const name = i18n.strings.presetNames[group][id];
      const isPlaying = playing?.button === button;
      button.setAttribute('aria-label', isPlaying ? i18n.strings.stopListening(name) : i18n.strings.listen(name));
      button.classList.toggle('is-playing', isPlaying);
    }

    function rest() {
      clearTimeout(timer);
      const last = playing;
      playing = null;
      if (last) label(last);
    }

    return {
      label,
      stop() {
        if (playing) sounds.silence();
        rest();
      },
      toggle(sample) {
        const isSame = playing?.button === sample.button;
        this.stop();
        if (isSame) return;
        const seconds = sounds.sample(sample.group, [sample.id]);
        playing = sample;
        label(sample);
        timer = setTimeout(rest, seconds * 1000);
      },
    };
  }

  /** `sampler` is left out for groups that cannot be heard. */
  function createPresetPicker({ container, group, settings, sampler, onChange }) {
    const { ids } = presets.GROUPS[group];
    const boxes = ids.map((id) => make('input', { type: 'checkbox', name: group, value: id }));
    const samples = [];
    const picks = make('fieldset', { className: sampler ? 'picks' : 'picks has-pairs' },
      make('legend', { i18nKey: `presetGroups.${group}` }));
    ids.forEach((id, i) => {
      const choice = make('label', { className: 'choice' }, boxes[i], make('span', { i18nKey: `presetNames.${group}.${id}` }));
      if (!sampler) {
        picks.append(choice);
        return;
      }
      const button = make('button', { className: 'tool', type: 'button' }, icon('icon-on', PLAY), icon('icon-off', STOP));
      const sample = { button, group, id };
      button.addEventListener('click', () => sampler.toggle(sample));
      samples.push(sample);
      picks.append(make('div', { className: 'pick' }, choice, button));
    });
    const radios = presets.MODES.map((mode) => make('input', { type: 'radio', name: `${group}Mode`, value: mode }));
    const modes = make('fieldset', { className: 'choices' },
      make('legend', { i18nKey: 'presetMode' }),
      ...presets.MODES.map((mode, i) => make('label', { className: 'choice' }, radios[i], make('span', { i18nKey: `presetModes.${mode}` }))));
    container.append(picks, modes);

    function show() {
      for (const box of boxes) box.checked = settings[group].picks.includes(box.value);
      for (const radio of radios) radio.checked = settings[group].mode === radio.value;
      modes.hidden = settings[group].picks.length < 2;
    }

    container.addEventListener('input', () => {
      settings[group] = {
        picks: boxes.filter((box) => box.checked).map((box) => box.value),
        mode: radios.find((radio) => radio.checked).value,
      };
      show();
      onChange();
    });
    show();

    return { translate: () => samples.forEach((sample) => sampler.label(sample)) };
  }

  globalThis.Doorprize.presetPicker = { createPresetPicker, createSampler };
})();
