globalThis.Doorprize = globalThis.Doorprize || {};

// The settings drawer. It owns the form fields, writes valid values into the shared
// settings object and reports what changed. What the operator typed counts even when
// it is not valid yet, so the draw is judged by the fields and not by the last saved values.
(function () {
  const { numbers, color, themes, title, fonts, designs, i18n, presetPicker } = globalThis.Doorprize;
  const PALETTE_ROLES = ['ground', 'surface', 'primary', 'secondary', 'tertiary'];
  const SVG = 'http://www.w3.org/2000/svg';

  const byId = (id) => document.getElementById(id);

  // A small arched window glazed with the five real colours of a palette.
  function paneGlass(palette) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 76 104');
    svg.setAttribute('class', 'pane-glass');
    svg.setAttribute('aria-hidden', 'true');
    const lead = color.deriveTokens(palette)['--lead'];
    const petal = 'M38 42C27 35 25 17 33 17q4 0 5 4q1-4 5-4c8 0 6 18-5 25z';
    const shapes = [
      ['path', { d: 'M3 101V38a35 35 0 0 1 70 0v63z', fill: palette.ground }],
      ['circle', { cx: 38, cy: 42, r: 29, fill: palette.secondary }],
      ...[0, 72, 144, 216, 288].map((turn) => ['path', { d: petal, fill: palette.primary, transform: `rotate(${turn} 38 42)` }]),
      ['circle', { cx: 38, cy: 42, r: 8, fill: palette.tertiary }],
      ['path', { d: 'M3 78h70v23H3z', fill: palette.surface }],
      ['path', { d: 'M3 101V38a35 35 0 0 1 70 0v63z', fill: 'none', 'stroke-width': 5 }],
    ];
    for (const [name, attributes] of shapes) {
      const shape = document.createElementNS(SVG, name);
      Object.entries({ stroke: lead, 'stroke-width': 2.5, 'stroke-linejoin': 'round', ...attributes })
        .forEach(([key, value]) => shape.setAttribute(key, value));
      svg.append(shape);
    }
    return svg;
  }

  function createSettingsPanel({
    settings, save, reducedMotion, sounds, isSilent, onPoolChange, onTitleChange, onFontChange, onThemeChange, onDesignChange, onMotionChange, onSoundChange, onLanguageChange,
  }) {
    const drawer = byId('drawer');
    const form = byId('settings');
    const { start, end, exclusions, duration, fullMotion, volume, muted, title: titleText } = form.elements;
    let lastPreset = themes.findPreset(settings.themeId);
    let customPane = null;
    const designInputs = [];
    const sampler = presetPicker.createSampler(sounds);
    const pickers = [...form.querySelectorAll('[data-presets]')].map((container) => presetPicker.createPresetPicker({
      container,
      group: container.dataset.presets,
      settings,
      sampler: container.dataset.presets === 'effects' ? null : sampler,
      onChange() {
        showSummaries();
        save();
      },
    }));

    function readPool() {
      const range = numbers.validateRange(start.value, end.value);
      const { ranges, invalid } = numbers.parseExclusions(exclusions.value);
      const total = range.ok ? range.end - range.start + 1 : 0;
      const eligible = range.ok ? numbers.countEligible(range.start, range.end, ranges) : 0;
      const rangeError = range.ok ? '' : i18n.strings.problems[range.error];
      let exclusionError = '';
      if (invalid.length > 0) exclusionError = i18n.strings.unreadable(invalid);
      else if (range.ok && eligible === 0) exclusionError = i18n.strings.noneLeft;
      const problem = rangeError || exclusionError;
      const isEmpty = range.ok && invalid.length === 0 && eligible === 0;
      return {
        ok: problem === '',
        notice: isEmpty ? i18n.strings.noneLeftOnStage : i18n.strings.fixInSettings(problem),
        range,
        ranges,
        hasUnreadable: invalid.length > 0,
        rangeError,
        exclusionError,
        count: range.ok && invalid.length === 0 ? i18n.strings.poolCount(eligible, total) : '',
      };
    }

    function showPool() {
      const pool = readPool();
      const { error } = pool.range;
      start.setAttribute('aria-invalid', String(['start-invalid', 'start-too-large', 'not-ascending'].includes(error)));
      end.setAttribute('aria-invalid', String(['end-invalid', 'end-too-large', 'not-ascending'].includes(error)));
      exclusions.setAttribute('aria-invalid', String(pool.exclusionError !== ''));
      byId('range-error').textContent = pool.rangeError;
      byId('exclusions-error').textContent = pool.exclusionError;
      byId('pool-count').textContent = pool.count;
      onPoolChange(pool);
      return pool;
    }

    function poolEdited() {
      const pool = showPool();
      if (pool.range.ok) {
        settings.start = pool.range.start;
        settings.end = pool.range.end;
      }
      settings.rangeDraft = pool.range.ok ? null : { start: start.value, end: end.value };
      settings.exclusionText = exclusions.value;
      save();
    }

    function tidyExclusions() {
      const pool = readPool();
      if (pool.hasUnreadable) return;
      const tidy = numbers.formatExclusions(pool.ranges);
      if (tidy === exclusions.value) return;
      exclusions.value = tidy;
      poolEdited();
    }

    function showSpin() {
      const isManual = settings.stopMode === 'manual';
      byId('duration-field').hidden = isManual;
      byId('manual-hint').hidden = !isManual;
      byId('duration-value').textContent = i18n.strings.seconds(duration.value);
      duration.setAttribute('aria-valuetext', i18n.strings.seconds(duration.value));
    }

    // The choice only makes sense while the system asks for calm, which can change while
    // the page is open.
    function showMotion() {
      byId('motion-field').hidden = !reducedMotion.matches;
    }

    function showSound() {
      byId('volume-value').textContent = i18n.strings.percent(Math.round(settings.volume * 100));
      volume.setAttribute('aria-valuetext', i18n.strings.percent(Math.round(settings.volume * 100)));
      muted.checked = settings.muted;
      volume.value = String(Math.round(settings.volume * 100));
      byId('silent-hint').hidden = !isSilent();
    }

    // Each closed group says what is set inside, so nobody has to open it to check.
    function showSummaries() {
      const { strings } = i18n;
      const namesOf = (group) => settings[group].picks.map((id) => strings.presetNames[group][id]).join(', ')
        || strings.nothingChosen;
      const summaries = {
        spin: settings.stopMode === 'manual'
          ? strings.stopModes.manual
          : `${strings.stopModes.auto}, ${strings.seconds(settings.spinSeconds)}`,
        title: fonts.find(settings.fontId).family,
        design: settings.designMode === 'random'
          ? strings.randomDesigns(designs.withoutSkipped(settings.skippedDesigns).length)
          : strings.designNames[designs.find(settings.designId).id],
        theme: strings.themeNames[form.elements.themeId.value],
        effects: namesOf('effects'),
        sound: isSilent() ? strings.muted : strings.percent(Math.round(settings.volume * 100)),
        language: strings.languageName,
        history: strings.historyCount(settings.history.length),
      };
      for (const [group, text] of Object.entries(summaries)) byId(`now-${group}`).textContent = text;
    }

    function addPane(id, palette) {
      const label = document.createElement('label');
      label.className = 'pane';
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'themeId', value: id });
      const caption = Object.assign(document.createElement('span'), { className: 'pane-name' });
      caption.dataset.i18n = `themeNames.${id}`;
      label.append(input, paneGlass(palette), caption);
      byId('themes').append(label);
      return label;
    }

    function addDesign({ id }) {
      const label = document.createElement('label');
      label.className = 'design';
      const input = Object.assign(document.createElement('input'), { name: 'designId', value: id });
      designInputs.push(input);
      label.append(
        input,
        Object.assign(document.createElement('canvas'), { width: 384, height: 216 }),
        document.createElement('span'),
      );
      label.querySelector('span').dataset.i18n = `designNames.${id}`;
      label.querySelector('canvas').setAttribute('aria-hidden', 'true');
      byId('designs').append(label);
    }

    function addFont({ id, family }) {
      const label = document.createElement('label');
      label.className = 'choice';
      const name = Object.assign(document.createElement('span'), { textContent: `${family} 2026` });
      name.style.fontFamily = fonts.stackOf(id);
      label.append(Object.assign(document.createElement('input'), { type: 'radio', name: 'fontId', value: id }), name);
      byId('fonts').append(label);
    }

    function addLanguage(code) {
      const label = document.createElement('label');
      label.className = 'choice';
      label.append(
        Object.assign(document.createElement('input'), { type: 'radio', name: 'language', value: code }),
        Object.assign(document.createElement('span'), { lang: code, textContent: i18n.dictionary(code).languageName }),
      );
      byId('languages').append(label);
    }

    // One design is a choice between pictures, a random one a list of pictures to tick.
    function showDesignChoice() {
      const isRandom = settings.designMode === 'random';
      const chosen = isRandom ? designs.withoutSkipped(settings.skippedDesigns) : [designs.find(settings.designId).id];
      for (const input of designInputs) input.type = isRandom ? 'checkbox' : 'radio';
      for (const input of designInputs) input.checked = chosen.includes(input.value);
      byId('designs-legend').textContent = i18n.strings.designChoice[settings.designMode];
    }

    function designEdited() {
      if (settings.designMode === 'random') {
        settings.skippedDesigns = designInputs.filter((input) => !input.checked).map((input) => input.value);
        showDesignChoice();
        return;
      }
      settings.designId = designInputs.find((input) => input.checked).value;
      onDesignChange();
    }

    function showDesigns() {
      showDesignChoice();
      const tokens = color.deriveTokens(themes.paletteFor(settings));
      for (const { id, drawThumbnail } of designs.all()) {
        const canvas = form.querySelector(`[name="designId"][value="${id}"] + canvas`);
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, canvas.width, canvas.height);
        drawThumbnail(context, canvas.width, canvas.height, tokens);
      }
    }

    function showTheme() {
      const isCustom = settings.themeId === themes.CUSTOM_ID;
      form.elements.themeId.value = isCustom ? themes.CUSTOM_ID : lastPreset.id;
      byId('custom').hidden = !isCustom;
      byId('copy-preset').textContent = i18n.strings.startFrom(i18n.strings.themeNames[lastPreset.id]);
      customPane.querySelector('.pane-glass').replaceWith(paneGlass(settings.customPalette));
      const palette = themes.paletteFor(settings);
      PALETTE_ROLES.forEach((role) => { form.elements[role].value = palette[role]; });
      byId('surface-adjusted').hidden =
        color.deriveTokens(palette)['--surface'] === palette.surface.toLowerCase();
    }

    function themeEdited() {
      showTheme();
      showDesigns();
      showSummaries();
      save();
      onThemeChange();
    }

    function showHistory() {
      const { history } = settings;
      const reels = numbers.reelCount(settings.end);
      const rows = [...history].reverse().map(({ number, at, excluded }) => {
        const row = document.createElement('tr');
        const cells = [
          numbers.padNumber(number, reels),
          i18n.strings.historyTime(at),
          excluded ? i18n.strings.historyExcluded : i18n.strings.historyKept,
        ];
        row.append(...cells.map((text) => Object.assign(document.createElement('td'), { textContent: text })));
        return row;
      });
      byId('history').tBodies[0].replaceChildren(...rows);
      byId('history').hidden = history.length === 0;
      byId('history-empty').hidden = history.length > 0;
      byId('clear-history').hidden = history.length === 0;
      byId('clear-confirm').hidden = true;
    }

    function askToClear(isAsking) {
      byId('clear-question').textContent = i18n.strings.confirmClear(settings.history.length);
      byId('clear-confirm').hidden = !isAsking;
      byId('clear-history').hidden = isAsking;
      byId(isAsking ? 'clear-no' : 'clear-history').focus();
    }

    function clearHistory() {
      settings.history = [];
      save();
      showHistory();
      showSummaries();
      byId('drawer-status').textContent = i18n.strings.historyCleared;
      byId('history-empty').focus();
    }

    designs.all().forEach(addDesign);
    fonts.FONTS.forEach(addFont);
    for (const preset of themes.PRESETS) addPane(preset.id, preset.palette);
    customPane = addPane(themes.CUSTOM_ID, settings.customPalette);
    i18n.languages().forEach(addLanguage);

    const range = settings.rangeDraft || settings;
    start.value = String(range.start);
    end.value = String(range.end);
    exclusions.value = settings.exclusionText;
    duration.value = String(settings.spinSeconds);
    fullMotion.checked = settings.fullMotion;
    form.elements.stopMode.value = settings.stopMode;
    form.elements.designMode.value = settings.designMode;
    form.elements.language.value = settings.language;
    form.elements.fontId.value = fonts.find(settings.fontId).id;
    titleText.value = settings.titleText;
    titleText.maxLength = title.MAX_LENGTH;
    titleText.placeholder = title.DEFAULT_TITLE;

    for (const field of [start, end, exclusions]) field.addEventListener('input', poolEdited);
    exclusions.addEventListener('blur', tidyExclusions);

    form.addEventListener('input', ({ target }) => {
      if (target === duration) {
        settings.spinSeconds = Number(duration.value);
        showSpin();
      } else if (target === fullMotion) {
        settings.fullMotion = fullMotion.checked;
        onMotionChange();
      } else if (target === volume) {
        settings.volume = Number(volume.value) / 100;
        onSoundChange();
        showSound();
      } else if (target === muted) {
        settings.muted = muted.checked;
        onSoundChange();
        showSound();
      } else if (target.name === 'stopMode') {
        settings.stopMode = target.value;
        showSpin();
      } else if (target.name === 'language') {
        settings.language = target.value;
        onLanguageChange();
      } else if (target === titleText) {
        settings.titleText = title.limit(titleText.value);
        if (titleText.value !== settings.titleText) titleText.value = settings.titleText;
        onTitleChange();
      } else if (target.name === 'fontId') {
        settings.fontId = target.value;
        onFontChange();
      } else if (target.name === 'designId') {
        designEdited();
      } else if (target.name === 'designMode') {
        settings.designMode = target.value;
        showDesignChoice();
      } else if (target.name === 'themeId') {
        const isCustom = target.value === themes.CUSTOM_ID;
        if (!isCustom) lastPreset = themes.findPreset(target.value);
        settings.themeId = target.value;
        themeEdited();
        return;
      } else if (PALETTE_ROLES.includes(target.name)) {
        settings.customPalette = { ...settings.customPalette, [target.name]: target.value };
        themeEdited();
        return;
      } else {
        return;
      }
      showSummaries();
      save();
    });
    volume.addEventListener('change', () => {
      sampler.stop();
      sounds.testVolume();
    });
    form.addEventListener('submit', (event) => event.preventDefault());

    byId('copy-preset').addEventListener('click', () => {
      settings.customPalette = { ...lastPreset.palette };
      themeEdited();
    });
    byId('clear-history').addEventListener('click', () => askToClear(true));
    byId('clear-no').addEventListener('click', () => askToClear(false));
    byId('clear-yes').addEventListener('click', clearHistory);

    byId('close-settings').addEventListener('click', () => drawer.close());
    // The stage stays visible beside the drawer, and pressing it closes the drawer.
    drawer.addEventListener('pointerdown', (event) => {
      if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) drawer.close();
    });
    drawer.addEventListener('close', () => {
      sampler.stop();
      tidyExclusions();
    });
    reducedMotion.addEventListener('change', showMotion);

    function translate() {
      i18n.apply(form);
      for (const picker of pickers) picker.translate();
      showSpin();
      showSound();
      showTheme();
      showDesignChoice();
      showHistory();
      showPool();
      showSummaries();
    }

    showMotion();
    tidyExclusions();
    translate();

    return {
      readPool,
      translate,
      showSound,
      open() {
        showHistory();
        showDesigns();
        showSummaries();
        byId('drawer-status').textContent = '';
        drawer.showModal();
        drawer.scrollTop = 0;
        byId('drawer-title').focus();
      },
      close: () => drawer.close(),
      warnAboutStorage() {
        byId('storage-warning').hidden = false;
      },
      exclude(number) {
        const { ranges } = readPool();
        exclusions.value = numbers.formatExclusions(numbers.addExclusion(ranges, number));
        poolEdited();
      },
    };
  }

  globalThis.Doorprize.settingsPanel = { createSettingsPanel };
})();
