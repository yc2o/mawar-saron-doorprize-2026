globalThis.Doorprize = globalThis.Doorprize || {};

(function () {
  const {
    numbers, color, store, themes, presets, title, fonts, designs, designChange, arch, i18n, reelMotion, celebration, audio, soundboard,
    settingsPanel,
  } = globalThis.Doorprize;

  const READING_MS = 1100;
  const CELEBRATION_LEAD_MS = 650;
  // A key or click that was meant for the reels must not reach the popup.
  const STRAY_INPUT_MS = 900;
  // Shorter than this, a second press is a double click and not a decision to stop.
  const DOUBLE_PRESS_SECONDS = 0.45;
  const FULL_LIGHT_SECONDS = 0.9;
  const DIM_SECONDS = 0.8;
  // A download that hangs must not keep the stage dark. A plain serif can run the draw.
  const FONT_PATIENCE_MS = 3000;
  // The title has room for this many rows of the size that the style sheet names.
  const TITLE_ROWS = 2.4;
  const SHORT_TITLE_GROWTH = 1.3;
  const LOWEST_ARCH = 12;

  const byId = (id) => document.getElementById(id);
  const root = document.documentElement;
  const stage = byId('stage');
  const spinButton = byId('spin');
  const muteButton = byId('mute');
  const fullscreenButton = byId('fullscreen');
  const settingsButton = byId('open-settings');
  const winnerDialog = byId('winner');
  const reelsCanvas = byId('reels');

  const settings = store.load();
  const sound = audio.createAudio();
  const sounds = soundboard.createSoundboard({
    sound,
    findDesignCues: () => show.cues,
    findDesignLevel: () => designs.find(root.dataset.design).soundLevel,
  });
  const effects = celebration.createCelebration(byId('celebration'));
  const chooseEffects = presets.createChooser();
  const change = designChange.createDesignChange({ button: spinButton, onOpening: sounds.openDesign });
  const reducedMotion = globalThis.matchMedia('(prefers-reduced-motion: reduce)');

  let panel = null;
  let pool = null;
  let tokens = null;
  // 'idle', 'changing' while a random design opens, 'spinning' until the last reel rests,
  // then 'revealed' until the popup closes.
  let phase = 'idle';
  let draw = null;
  let winner = null;
  let popupOpenedAt = 0;
  let show = null;
  // The digits of the last draw, which stay on the stage until the next one.
  let lastDigits = null;
  // The digit revealed in the current frame. After a stall several arrive in one frame,
  // and their sounds would add up and clip, so only one is passed on.
  let reveal = null;
  // The celebration light on the stage, 0 to 1.
  let light = 0;
  let lightFrame = 0;

  // The operator can have the full show on a computer that asks every page for calm.
  const isCalm = () => reducedMotion.matches && !settings.fullMotion;

  function save() {
    const outcome = store.save(settings);
    if (panel === null) return;
    if (outcome === 'blocked') panel.warnAboutStorage();
    if (outcome === 'outdated') checkOtherTabs();
  }

  /* Design */

  const digitCount = () => numbers.reelCount(settings.end);

  const emit = {
    pulse: (slowness) => sounds.cue('pulse', slowness),
    reveal: (index, isLast) => { reveal = { index, isLast: isLast || reveal?.isLast === true }; },
  };

  // A picture that fails must not cost the hall its number. The draw goes on, and the
  // popup still shows the result.
  function perform(step, ...details) {
    try {
      return show[step](...details);
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  function openShow(designId) {
    const design = designs.find(designId);
    const layer = byId('layer');
    if (show) perform('dispose');
    layer.replaceChildren();
    root.dataset.design = design.id;
    root.classList.toggle('has-reels', design.usesReels);
    try {
      show = design.create({ stage, layer, blocks: sounds.designBlocks, emit });
    } catch (error) {
      if (design.id === designs.DEFAULT_ID) throw error;
      console.error(error);
      openShow(designs.DEFAULT_ID);
    }
  }

  let queuedPlay = false;
  let stageReady = true;

  async function changeDesign(designId) {
    await change.run(() => {
      stageReady = false;
      cancelAnimationFrame(lightFrame);
      light = 0;
      openShow(designId);
      layOut();
      stageReady = true;
    }, { isCalm: isCalm() });
    if (queuedPlay && !change.isRunning()) {
      queuedPlay = false;
      startSpin();
    }
  }

  // Chosen before the number exists, and never repeated while there is another design.
  function designForDraw() {
    if (settings.designMode !== 'random') return root.dataset.design;
    const choose = presets.createChooser(Math.random, [root.dataset.design]);
    return choose({ picks: designs.withoutSkipped(settings.skippedDesigns), mode: 'random' })[0];
  }

  /* Title and font */

  const widthOf = (text) => fonts.widthOf(text, fonts.stackOf(settings.fontId));

  function applyTitle() {
    const lines = title.linesOf(settings.titleText).map((line) => Object.assign(document.createElement('span'), { textContent: line }));
    // The spaces keep the lines apart for screen readers.
    byId('title').replaceChildren(...lines.flatMap((line, i) => (i === 0 ? [line] : [' ', line])));
    document.title = title.tabTitle(settings.titleText);
  }

  function fitTitle() {
    const element = byId('title');
    // A design can set the lines side by side.
    const isOneRow = getComputedStyle(element.firstElementChild).display === 'inline';
    const lines = isOneRow ? [title.tabTitle(settings.titleText)] : title.linesOf(settings.titleText);
    element.style.fontSize = '';
    const style = getComputedStyle(element);
    const base = Number.parseFloat(style.fontSize);
    const lineHeight = Number.parseFloat(style.lineHeight) / base;
    const { size, breaks } = title.fit({
      lines,
      widthOf,
      width: 0.96 * Math.min(Number.parseFloat(style.maxWidth) || Infinity, stage.clientWidth),
      height: base * lineHeight * TITLE_ROWS,
      lineHeight,
      largest: base * (lines.length === 1 && !isOneRow ? SHORT_TITLE_GROWTH : 1),
    });
    element.style.fontSize = `${size}px`;
    element.style.whiteSpace = breaks ? 'normal' : 'nowrap';
  }

  const loadFont = () => document.fonts.load(`900 100px ${fonts.stackOf(settings.fontId)}`, '0123456789').catch(() => {});

  function applyFont() {
    const stack = fonts.stackOf(settings.fontId);
    root.style.setProperty('--display', stack);
    for (const [name, value] of Object.entries(fonts.figureStyle(stack))) root.style.setProperty(name, value);
    fitWords();
  }

  // Words get longer or wider with the language and the font.
  function fitWords() {
    spinButton.style.fontSize = '';
    const style = getComputedStyle(spinButton);
    const widest = Math.max(...byId('spin-label').textContent.split(' ').map(widthOf));
    const largest = (spinButton.clientWidth * Number.parseFloat(style.getPropertyValue('--label-room'))) / widest;
    if (Number.parseFloat(style.fontSize) > largest) spinButton.style.fontSize = `${largest}px`;
    winnerDialog.style.setProperty('--heading-width', widthOf(i18n.strings.congratulations));
  }

  /* Stage layout */

  function rebuildShow() {
    fitTitle();
    fitWords();
    laidOut = layoutKey();
    show.rebuild({
      tokens,
      fontFamily: fonts.stackOf(settings.fontId),
      digitCount: digitCount(),
      pixelRatio: globalThis.devicePixelRatio || 1,
    });
    if (phase === 'spinning') return;
    show.rest(shownDigits());
    if (light > 0) show.win(light);
  }

  function layOut() {
    root.style.setProperty('--reel-count', digitCount());
    try {
      rebuildShow();
    } catch (error) {
      if (root.dataset.design === designs.DEFAULT_ID || phase === 'spinning') throw error;
      console.error(error);
      openShow(designs.DEFAULT_ID);
      rebuildShow();
    }
    describeReels();
    if (winnerDialog.open) arrangePopup();
  }

  let isReady = false;
  let layoutFrame = 0;
  let laidOut = '';

  function layoutKey() {
    const origin = stage.getBoundingClientRect();
    const boxes = [stage, byId('title'), reelsCanvas, spinButton, byId('board'), stage.querySelector('.tools')].map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return [left - origin.left, top - origin.top, width, height];
    });
    return JSON.stringify([boxes, globalThis.devicePixelRatio]);
  }

  function scheduleLayout() {
    if (!isReady) return;
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(layOut);
  }

  // Building a design again takes a noticeable moment, so it only happens when something
  // on the stage really moved.
  function stageResized() {
    if (layoutKey() !== laidOut) scheduleLayout();
  }

  const shownDigits = () => (lastDigits?.length === digitCount() ? lastDigits : null);

  function describeReels() {
    const label = phase === 'spinning'
      ? i18n.strings.reelsSpinning
      : i18n.strings.reelsShowing((shownDigits() || Array(digitCount()).fill(0)).join(''));
    reelsCanvas.setAttribute('aria-label', label);
  }

  function applyLanguage() {
    i18n.use(settings.language);
    root.lang = i18n.language;
    i18n.apply(document.body);
    if (panel === null) return;
    panel.translate();
    describeReels();
  }

  function applyMotion() {
    root.classList.toggle('has-full-motion', settings.fullMotion);
  }

  function applyTheme() {
    tokens = color.deriveTokens(themes.paletteFor(settings));
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
    document.querySelector('meta[name="theme-color"]').content = tokens['--ground'];
  }

  /* Controls */

  // Once another tab has saved, this one holds old exclusions and could draw a banned
  // number. Until it is reloaded, reloading is the only thing it offers.
  let offersReload = false;

  function showControls() {
    const isIdle = phase === 'idle';
    const isSpinning = phase === 'spinning' || phase === 'changing';
    const canStop = phase === 'spinning' && draw.isManual && draw.settleAt === Infinity;
    offersReload = isIdle && store.isOutdated();
    const isLocked = offersReload || !pool.ok;
    let label = i18n.strings.spin;
    if (offersReload) label = i18n.strings.reload;
    else if (canStop) label = i18n.strings.stop;
    else if (isSpinning) label = i18n.strings.spinning;
    byId('spin-label').textContent = label;
    spinButton.classList.toggle('has-long-label', label !== i18n.strings.spin);
    fitWords();
    spinButton.classList.toggle('is-lit', phase === 'revealed');
    spinButton.disabled = !isReady || !(offersReload || canStop || (isIdle && pool.ok));
    settingsButton.disabled = !isReady || !isIdle || offersReload;
    root.classList.toggle('is-locked', isLocked);
    byId('notice').hidden = !isLocked;
    byId('notice').textContent = offersReload ? i18n.strings.changedInOtherTab : pool.notice;
  }

  function checkOtherTabs() {
    if (store.isOutdated()) {
      panel.close();
      byId('status').textContent = i18n.strings.changedInOtherTab;
    }
    showControls();
  }

  // A volume of zero is as silent as muting, so the stage shows both the same way.
  const isSilent = () => settings.muted || settings.volume === 0;

  function showSound() {
    muteButton.setAttribute('aria-pressed', String(isSilent()));
    sound.setMuted(settings.muted);
    sound.setVolume(settings.volume);
  }

  function poolChanged(next) {
    const needsLayout = pool === null || pool.ok !== next.ok
      || Number(root.style.getPropertyValue('--reel-count')) !== numbers.reelCount(next.range.ok ? next.range.end : settings.end);
    pool = next;
    showControls();
    if (needsLayout) scheduleLayout();
  }

  /* Light */

  const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

  function fadeLight(target, seconds) {
    cancelAnimationFrame(lightFrame);
    const from = light;
    const startedAt = performance.now();
    const step = (now) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / 1000 / seconds));
      light = from + (target - from) * easeOut(progress);
      perform('win', light);
      if (progress < 1) lightFrame = requestAnimationFrame(step);
    };
    lightFrame = requestAnimationFrame(step);
  }

  /* Draw */

  async function startSpin() {
    if (!isReady || phase !== 'idle' || !pool.ok || document.querySelector('dialog[open]')) return;
    if (change.isRunning()) {
      queuedPlay = true;
      return;
    }
    if (store.isOutdated()) {
      checkOtherTabs();
      return;
    }
    const designId = designForDraw();
    if (designId !== root.dataset.design) {
      phase = 'changing';
      showControls();
      await changeDesign(designId);
      phase = 'idle';
      if (store.isOutdated()) {
        checkOtherTabs();
        return;
      }
    }
    try {
      try {
        if (!stageReady) throw new Error('Stage unavailable');
        beginDraw();
      } catch (error) {
        if (root.dataset.design === designs.DEFAULT_ID) throw error;
        console.error(error);
        phase = 'idle';
        openShow(designs.DEFAULT_ID);
        layOut();
        stageReady = true;
        beginDraw();
      }
      if (settings.designId !== root.dataset.design) {
        settings.designId = root.dataset.design;
        save();
      }
      requestAnimationFrame(drawFrameAt);
    } catch (error) {
      console.error(error);
      phase = 'idle';
      draw = null;
      showControls();
      spinButton.focus();
      sounds.silence();
    }
  }

  function beginDraw() {
    const isManual = settings.stopMode === 'manual';
    const settleSeconds = show.settleSeconds(settings.stopMode, settings.spinSeconds, digitCount());
    cancelAnimationFrame(lightFrame);
    light = 0;
    draw = {
      isManual,
      settleSeconds,
      settleAt: isManual ? Infinity : settings.spinSeconds - settleSeconds,
      startedAt: performance.now(),
      isSettling: false,
    };
    phase = 'spinning';
    show.begin({ isManual, isCalm: isCalm() });
    sounds.startSpin(settings.spinSounds);
    showControls();
    describeReels();
    byId('status').textContent = i18n.strings.spinStarted;
    if (isManual) spinButton.focus();
  }

  function requestStop() {
    if (phase !== 'spinning' || !draw.isManual || draw.settleAt !== Infinity) return;
    const elapsed = (performance.now() - draw.startedAt) / 1000;
    if (elapsed < DOUBLE_PRESS_SECONDS) return;
    draw.settleAt = Math.max(elapsed, reelMotion.SPIN_UP_SECONDS);
    showControls();
  }

  // The number is drawn here and nowhere else. Speed, duration and the moment of the
  // press only decide when this runs, never what it returns.
  function drawWinner() {
    winner = numbers.drawNumber(pool.range.start, pool.range.end, pool.ranges);
    lastDigits = [...winnerDigits()].map(Number);
    draw.isSettling = true;
    // Stored before the reels show it, so a refresh in the last seconds cannot lose it.
    settings.history = [...settings.history, { number: winner, at: new Date().toISOString(), excluded: false }];
    settings.hasOpenWinner = true;
    save();
    perform('settle', lastDigits, draw.settleAt, draw.settleSeconds);
    sounds.cue('settling', draw.settleSeconds);
  }

  // The exclusions changed in another tab while the reels were turning.
  function abandonSpin() {
    phase = 'idle';
    sounds.cue('stopped');
    sounds.silence();
    perform('rest', shownDigits());
    describeReels();
    checkOtherTabs();
  }

  function drawFrameAt(now) {
    const time = Math.max(0, (now - draw.startedAt) / 1000);
    if (!draw.isSettling && time >= draw.settleAt) {
      if (store.isOutdated()) {
        abandonSpin();
        return;
      }
      drawWinner();
    }
    reveal = null;
    perform('frame', time);
    if (reveal) sounds.cue('revealed', reveal.index, reveal.isLast);
    if (time >= draw.settleAt + draw.settleSeconds) finishSpin();
    else requestAnimationFrame(drawFrameAt);
  }

  function finishSpin() {
    phase = 'revealed';
    sounds.cue('finished');
    showControls();
    describeReels();
    byId('status').textContent = i18n.strings.winner(winnerDigits());
    setTimeout(celebrate, READING_MS);
  }

  const winnerDigits = () => numbers.padNumber(winner, digitCount());

  function celebrate() {
    setTimeout(openPopup, CELEBRATION_LEAD_MS);
    fadeLight(1, FULL_LIGHT_SECONDS);
    try {
      sounds.celebrate(settings.celebrationMusic, settings.celebrationEffects);
      if (!isCalm()) effects.start(chooseEffects(settings.effects), tokens);
    } catch (error) {
      console.error(error);
    }
  }

  /* Winner popup */

  // The popup lies where the design wants it, over the panel or over the digits. When its
  // content needs more width, it grows to both sides as far as the screen allows.
  function arrangePopup() {
    const box = perform('popupBox') || stage.getBoundingClientRect();
    winnerDialog.style.setProperty('--popup-width', `${box.width}px`);
    winnerDialog.style.setProperty('--popup-height', `${box.height}px`);
    winnerDialog.style.setProperty('--popup-top', `${Math.max(0, box.top)}px`);
    const { offsetWidth: width, offsetHeight: height } = winnerDialog;
    const room = root.clientWidth - width;
    winnerDialog.style.setProperty('--popup-left', `${Math.max(0, Math.min(box.left + (box.width - width) / 2, room))}px`);
    // The outline has to stay inside the dialog, so it moves in by half its stroke.
    const inset = Number.parseFloat(getComputedStyle(winnerDialog.querySelector('.frame-lead')).strokeWidth) / 2;
    arch.draw(byId('winner-frame'), {
      left: inset, top: inset, right: width - inset, bottom: height - inset,
    }, popupRise(box.rise ?? 0, inset));
  }

  function popupRise(rise, inset) {
    const { left, top, width } = winnerDialog.getBoundingClientRect();
    // The dialog grows into place, and a scaled box would mislead the comparison.
    const scale = width / winnerDialog.offsetWidth;
    const panel = { left: left + inset * scale, top: top + inset * scale, width: width - 2 * inset * scale };
    return arch.riseAbove([winnerDialog.querySelector('h2')], panel, Math.max(rise, LOWEST_ARCH), {
      margin: inset, lowest: LOWEST_ARCH,
    });
  }

  function openPopup() {
    byId('winner-number').textContent = winnerDigits();
    popupOpenedAt = performance.now();
    winnerDialog.showModal();
    arrangePopup();
    // Focus rests on the text, so Enter and Space have nothing to press yet.
    byId('winner-text').focus({ focusVisible: false });
  }

  // A refresh between the draw and the answer brings the winner back, already lit.
  function reviveWinner() {
    winner = settings.history[settings.history.length - 1].number;
    phase = 'revealed';
    light = 1;
    lastDigits = [...winnerDigits()].map(Number);
  }

  const isStrayInput = () => performance.now() - popupOpenedAt < STRAY_INPUT_MS;

  function excludeWinner() {
    if (isStrayInput()) return;
    const last = settings.history.length - 1;
    settings.history = settings.history.map((entry, i) => (i === last ? { ...entry, excluded: true } : entry));
    panel.exclude(winner);
    byId('status').textContent = i18n.strings.excluded(winnerDigits(), panel.readPool().count);
    winnerDialog.close();
  }

  function popupClosed() {
    effects.stop();
    phase = 'idle';
    settings.hasOpenWinner = false;
    save();
    showControls();
    fadeLight(0, DIM_SECONDS);
    (spinButton.disabled ? settingsButton : spinButton).focus();
  }

  /* Input */

  function press() {
    if (offersReload) globalThis.location.reload();
    else if (phase === 'idle') startSpin();
    else requestStop();
  }

  const isPressKey = (event) => event.key === ' ' || event.key === 'Enter';

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (winnerDialog.open && isStrayInput()) event.preventDefault();
      else if (document.fullscreenElement && !document.querySelector('dialog[open]')) document.exitFullscreen();
      return;
    }
    if (!isPressKey(event)) return;
    const isStageControl = event.target.closest?.('.stage button');
    // A held key repeats, which would start a draw and stop it again at once.
    if (event.repeat && (isStageControl || event.target === document.body)) {
      event.preventDefault();
      return;
    }
    if (document.querySelector('dialog[open]') || event.target.closest?.('button, a, input, select, textarea')) return;
    event.preventDefault();
    press();
  });

  spinButton.addEventListener('click', press);
  byId('winner-exclude').addEventListener('click', excludeWinner);
  byId('winner-close').addEventListener('click', () => {
    if (!isStrayInput()) winnerDialog.close();
  });
  // Escape is stopped at the key, because browsers let a page refuse only one close request
  // per gesture. The back gesture of a phone has no key and arrives here.
  winnerDialog.addEventListener('cancel', (event) => {
    if (isStrayInput()) event.preventDefault();
  });
  winnerDialog.addEventListener('close', popupClosed);

  settingsButton.addEventListener('click', () => {
    queuedPlay = false;
    if (phase === 'idle') panel.open();
  });
  // Space and Enter belong to the next draw again, not to the button that opened the drawer.
  byId('drawer').addEventListener('close', () => {
    if (!spinButton.disabled) spinButton.focus();
  });
  muteButton.addEventListener('click', () => {
    settings.muted = !isSilent();
    if (settings.volume === 0) settings.volume = store.DEFAULTS.volume;
    save();
    showSound();
    panel.showSound();
  });

  // A mouse unlocks the sound when it goes down. A finger only counts as a gesture once it
  // is lifted, and some browsers wait for the click.
  for (const gesture of ['pointerdown', 'pointerup', 'click', 'keydown']) {
    document.addEventListener(gesture, () => sound.unlock(), true);
  }

  if (document.fullscreenEnabled) {
    fullscreenButton.hidden = false;
    fullscreenButton.addEventListener('click', async () => {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      try {
        await root.requestFullscreen();
        // Escape has to reach the popup. Chrome would leave fullscreen instead.
        await globalThis.navigator.keyboard?.lock?.(['Escape']);
      } catch {
        fullscreenButton.hidden = !document.fullscreenEnabled;
      }
    });
    document.addEventListener('fullscreenchange', () => {
      fullscreenButton.setAttribute('aria-pressed', String(document.fullscreenElement !== null));
    });
  }

  globalThis.addEventListener('storage', checkOtherTabs);

  /* Start */

  applyMotion();
  applyLanguage();
  applyTheme();
  applyTitle();
  panel = settingsPanel.createSettingsPanel({
    settings,
    save,
    reducedMotion,
    sounds,
    isSilent,
    onPoolChange: poolChanged,
    onThemeChange() {
      applyTheme();
      scheduleLayout();
    },
    onTitleChange() {
      applyTitle();
      scheduleLayout();
    },
    onFontChange() {
      loadFont().then(() => {
        applyFont();
        scheduleLayout();
      });
    },
    onDesignChange: () => changeDesign(settings.designId),
    onMotionChange: applyMotion,
    onSoundChange: showSound,
    onLanguageChange: applyLanguage,
  });
  openShow(settings.designId);
  showSound();
  save();

  // The digits are painted on canvas, so the first layout waits for the font, and a font
  // that arrives late needs a second one.
  const fontArrival = loadFont();
  const patience = new Promise((resolve) => { setTimeout(resolve, FONT_PATIENCE_MS, 'late'); });
  Promise.race([fontArrival, patience]).then((outcome) => {
    if (settings.hasOpenWinner) reviveWinner();
    applyFont();
    layOut();
    isReady = true;
    if (outcome === 'late') {
      fontArrival.then(() => {
        applyFont();
        scheduleLayout();
      });
    }
    showControls();
    root.classList.add('is-ready');
    if (phase === 'revealed') openPopup();
    sound.prepare();
    const observer = new ResizeObserver(stageResized);
    for (const element of [stage, byId('title'), reelsCanvas, spinButton, byId('board')]) observer.observe(element);
    globalThis.addEventListener('resize', () => {
      stageResized();
      if (winnerDialog.open) arrangePopup();
    });
  });
})();
