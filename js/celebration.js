globalThis.Doorprize = globalThis.Doorprize || {};

// Five effects on one canvas, any number of them at once. Each effect is a recipe: how
// often it adds particles, how they move, and how they look. The loop, the particle budget
// and the ending are shared.
(function () {
  const TAU = Math.PI * 2;
  const EMIT_SECONDS = 8;
  const LONGEST_SECONDS = 18;
  // What a weak laptop still draws smoothly. Several effects at once divide it.
  const PARTICLE_BUDGET = 620;
  // Fireworks brighten part of the screen, so bursts stay below three per second. They are
  // the only effect that flashes, so this also holds when every effect runs at once.
  const BURST_GAP_SECONDS = 0.62;

  const between = (low, high) => low + Math.random() * (high - low);
  const pick = (items) => items[Math.floor(Math.random() * items.length)];

  // A gradient drawn at the first burst makes the graphics card prepare a new program and
  // freezes the show for a third of a second. A picture made while loading does not.
  const SMOKE = (() => {
    const half = 128;
    const picture = Object.assign(document.createElement('canvas'), { width: half * 2, height: half * 2 });
    const context = picture.getContext('2d', { willReadFrequently: true });
    const smoke = context.createRadialGradient(half, half, 0, half, half, half);
    smoke.addColorStop(0, 'rgb(0 0 0 / 0.72)');
    smoke.addColorStop(0.6, 'rgb(0 0 0 / 0.5)');
    smoke.addColorStop(1, 'rgb(0 0 0 / 0)');
    context.fillStyle = smoke;
    context.fillRect(0, 0, half * 2, half * 2);
    return picture;
  })();

  const confetti = {
    limit: 260,
    lift: 9,
    begin(stage) {
      for (const side of [0, 1]) {
        for (let i = 0; i < stage.portion(70); i += 1) stage.add(this.piece(stage, side));
      }
    },
    emit(stage, seconds) {
      stage.every(seconds, 26, () => stage.add(this.piece(stage, null)));
    },
    piece({ width, height, unit, colours }, side) {
      const thrown = side !== null;
      return {
        x: thrown ? side * width : between(0, width),
        y: thrown ? height * 0.92 : -20 * unit,
        vx: thrown ? (side ? -1 : 1) * between(180, 1150) * unit : between(-40, 40) * unit,
        vy: thrown ? -between(760, 1750) * unit : between(40, 120) * unit,
        long: between(24, 42) * unit,
        wide: between(13, 20) * unit,
        turn: between(0, TAU),
        turnSpeed: between(-3, 3),
        flip: between(0, TAU),
        flipSpeed: between(5, 11),
        colour: pick(colours.glass),
      };
    },
    move(p, seconds, { unit }) {
      // Paper falls slower while its flat side faces down, which makes it flutter.
      const flat = Math.abs(Math.cos(p.flip));
      const drag = 1.1 + 1.7 * flat;
      p.vx += (Math.sin(p.flip) * 90 * unit - p.vx * drag) * seconds;
      p.vy += (560 * unit - p.vy * drag) * seconds;
      p.flip += p.flipSpeed * seconds;
      p.turn += p.turnSpeed * seconds;
    },
    trace(context, p) {
      context.rotate(p.turn);
      context.scale(1, Math.max(0.08, Math.abs(Math.cos(p.flip))));
      context.rect(-p.long / 2, -p.wide / 2, p.long, p.wide);
    },
    colour: (p) => (Math.cos(p.flip) > 0 ? p.colour.front : p.colour.back),
  };

  const petals = {
    limit: 90,
    lift: 13,
    begin(stage) {
      for (let i = 0; i < stage.portion(30); i += 1) stage.add({ ...this.piece(stage), y: between(-0.4, 0.05) * stage.height });
    },
    emit(stage, seconds) {
      stage.every(seconds, 11, () => stage.add(this.piece(stage)));
    },
    piece({ width, unit, colours }) {
      return {
        x: between(-0.1, 1) * width,
        y: -50 * unit,
        vx: 0,
        vy: between(200, 420) * unit,
        size: between(24, 48) * unit,
        turn: between(0, TAU),
        flip: between(0, TAU),
        flipSpeed: between(1.1, 2.4),
        sway: between(0.7, 1.4),
        phase: between(0, TAU),
        colour: pick(colours.petal),
      };
    },
    move(p, seconds, { unit, time }) {
      // A petal rocks from side to side and sinks fastest at the end of each swing.
      const swing = Math.sin(time * p.sway * 2 + p.phase);
      p.vx = (swing * 95 + 34) * unit;
      p.vy += ((150 + 90 * Math.abs(swing)) * unit - p.vy) * seconds * 3;
      p.flip += p.flipSpeed * seconds;
      p.turn += swing * 1.5 * seconds;
    },
    trace(context, p) {
      const s = p.size;
      context.rotate(p.turn);
      context.scale(0.3 + 0.7 * Math.abs(Math.cos(p.flip)), 1);
      context.moveTo(0, s);
      context.bezierCurveTo(-s * 0.95, s * 0.45, -s * 1.05, -s * 0.75, -s * 0.34, -s * 0.86);
      context.quadraticCurveTo(-s * 0.06, -s * 0.88, 0, -s * 0.66);
      context.quadraticCurveTo(s * 0.06, -s * 0.88, s * 0.34, -s * 0.86);
      context.bezierCurveTo(s * 1.05, -s * 0.75, s * 0.95, s * 0.45, 0, s);
    },
    colour: (p) => (Math.cos(p.flip) > 0 ? p.colour.front : p.colour.back),
    detail(context, p) {
      context.beginPath();
      context.moveTo(0, p.size * 0.82);
      context.quadraticCurveTo(p.size * 0.1, 0, 0, -p.size * 0.44);
      context.strokeStyle = Math.cos(p.flip) > 0 ? p.colour.back : p.colour.front;
      context.lineWidth = Math.max(1, p.size * 0.05);
      context.stroke();
    },
  };

  const snow = {
    limit: 280,
    lift: 3,
    begin(stage) {
      for (let i = 0; i < stage.portion(150); i += 1) stage.add({ ...this.piece(stage), y: between(-0.2, 1) * stage.height });
    },
    emit(stage, seconds) {
      stage.every(seconds, 34, () => stage.add(this.piece(stage)));
    },
    piece({ width, unit, colours }) {
      const near = Math.random() ** 2;
      return {
        x: between(-0.1, 1.05) * width,
        y: -14 * unit,
        vx: 0,
        vy: 0,
        near,
        size: (3.4 + near * 11) * unit,
        phase: between(0, TAU),
        colour: colours.snow,
      };
    },
    move(p, seconds, { unit, time }) {
      // One slow gust moves every flake, and near flakes answer it more than far ones.
      const gust = Math.sin(time * 0.55) * 46 + 22;
      p.vx = (gust * (0.4 + p.near) + Math.sin(time * 1.3 + p.phase) * 24) * unit;
      p.vy = (62 + p.near * 125) * unit;
    },
    // Snow is already falling everywhere when it becomes visible.
    opacity: (p, stage) => Math.min(1, stage.time / 0.8),
    trace: (context, p) => context.arc(0, 0, p.size, 0, TAU),
    colour: (p) => p.colour.front,
    detail(context, p) {
      context.strokeStyle = p.colour.back;
      context.lineWidth = Math.max(0.75, p.size * 0.14);
      context.stroke();
    },
  };

  const stars = {
    limit: 48,
    lift: 8,
    begin(stage) {
      for (let i = 0; i < stage.portion(7); i += 1) stage.add(this.piece(stage));
    },
    emit(stage, seconds) {
      stage.every(seconds, 8, () => stage.add(this.piece(stage)));
    },
    piece({ width, height, unit, colours }) {
      const fromLeft = Math.random() < 0.5;
      return {
        x: fromLeft ? between(-0.08, 0.35) * width : between(0.65, 1.08) * width,
        y: between(-0.12, 0.16) * height,
        vx: (fromLeft ? 1 : -1) * between(210, 480) * unit,
        vy: -between(10, 130) * unit,
        size: between(16, 34) * unit,
        turn: between(0, TAU),
        turnSpeed: between(-2.2, 2.2),
        trail: [],
        colour: pick(colours.star),
      };
    },
    move(p, seconds, { unit }) {
      p.trail.unshift([p.x, p.y]);
      p.trail.length = Math.min(p.trail.length, 24);
      p.vy += 300 * unit * seconds;
      p.turn += p.turnSpeed * seconds;
    },
    under: (context, p) => drawTrail(context, p, p.size * 0.5, p.colour.back),
    trace(context, p) {
      context.rotate(p.turn);
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 ? p.size * 0.42 : p.size;
        context.lineTo(radius * Math.sin((i * TAU) / 10), -radius * Math.cos((i * TAU) / 10));
      }
      context.closePath();
    },
    colour: (p) => p.colour.front,
  };

  const fireworks = {
    limit: 620,
    begin(stage) {
      stage.sinceBurst = BURST_GAP_SECONDS;
    },
    emit(stage, seconds) {
      stage.sinceBurst += seconds;
      if (stage.sinceBurst < BURST_GAP_SECONDS) return;
      stage.sinceBurst = between(-0.12, 0);
      stage.add(this.rocket(stage));
    },
    // The popup stands in the middle, so rockets rise along both sides of it.
    rocket({ width, height, unit, colours }) {
      const side = Math.random() < 0.5 ? between(0.06, 0.27) : between(0.73, 0.94);
      const peak = height * between(0.14, 0.46);
      const rise = between(0.75, 0.95);
      return {
        rocket: true,
        x: side * width,
        y: height + 10,
        vx: between(-30, 30) * unit,
        vy: (2 * (peak - height)) / rise,
        gravity: (2 * (height - peak)) / rise ** 2,
        life: rise,
        age: 0,
        size: 3.4 * unit,
        trail: [],
        colour: pick(colours.spark),
      };
    },
    burst(stage, rocket) {
      const { unit } = stage;
      const reach = between(720, 1000) * unit;
      const second = pick(stage.colours.spark);
      const sparks = stage.portion(96);
      stage.add({
        smoke: true, x: rocket.x, y: rocket.y, vx: 0, vy: 0, gravity: 0, life: 2.3, age: 0, size: reach * 0.5, trail: [],
      });
      for (let i = 0; i < sparks; i += 1) {
        const angle = (i / sparks) * TAU + between(-0.04, 0.04);
        const strength = i % 3 ? between(0.82, 1) : between(0.3, 0.6);
        stage.add({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * reach * strength,
          vy: Math.sin(angle) * reach * strength,
          gravity: 190 * unit,
          drag: 2.3,
          life: between(1.4, 2.2),
          age: 0,
          size: between(3.6, 5.6) * unit,
          trail: [],
          colour: i % 3 ? rocket.colour : second,
        });
      }
    },
    move(p, seconds, stage) {
      p.trail.unshift([p.x, p.y]);
      p.trail.length = Math.min(p.trail.length, 22);
      p.vy += p.gravity * seconds;
      if (p.drag) {
        p.vx -= p.vx * p.drag * seconds;
        p.vy -= p.vy * p.drag * seconds;
      }
      p.age += seconds;
      if (p.rocket && p.age >= p.life) this.burst(stage, p);
    },
    opacity: (p) => Math.max(0, 1 - (p.age / p.life) ** (p.smoke ? 1 : 3)),
    // Sparks need a dark sky. The smoke dims the lit glass right behind each burst.
    backdrop(context, p) {
      if (!p.smoke) return;
      context.drawImage(SMOKE, -p.size, -p.size, p.size * 2, p.size * 2);
    },
    under(context, p) {
      if (!p.smoke) drawTrail(context, p, p.size * 2, p.colour.back);
    },
    trace(context, p) {
      if (!p.smoke) context.arc(0, 0, p.size, 0, TAU);
    },
    colour: (p) => (p.smoke ? 'transparent' : p.colour.front),
  };

  // The context is already moved to the particle, so trail points become relative. Three
  // steps of fading are enough for the eye and keep hundreds of trails cheap.
  function drawTrail(context, p, width, colour) {
    const steps = 3;
    if (p.trail.length <= steps) return;
    const opacity = context.globalAlpha;
    context.strokeStyle = colour;
    context.lineCap = 'round';
    let [fromX, fromY] = [0, 0];
    for (let step = 1; step <= steps; step += 1) {
      const [x, y] = p.trail[Math.floor(((p.trail.length - 1) * step) / steps)];
      const left = 1 - (step - 1) / steps;
      context.globalAlpha = opacity * left * 0.85;
      context.lineWidth = width * (0.4 + 0.6 * left);
      context.beginPath();
      context.moveTo(fromX, fromY);
      context.lineTo(x - p.x, y - p.y);
      context.stroke();
      [fromX, fromY] = [x - p.x, y - p.y];
    }
    context.globalAlpha = opacity;
  }

  // Painted from back to front. The smoke of the fireworks darkens what is behind it, so
  // everything else flies in front.
  const EFFECTS = { fireworks, snow, petals, confetti, stars };

  function mix(hex, target, amount) {
    const parse = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
    const to = parse(target);
    return `rgb(${parse(hex).map((channel, i) => Math.round(channel + (to[i] - channel) * amount)).join(' ')})`;
  }

  function colourSets(tokens) {
    const [primary, secondary, tertiary] = ['--primary', '--secondary', '--tertiary'].map((name) => tokens[name]);
    const pair = (hex, light, dark) => ({ front: mix(hex, '#ffffff', light), back: mix(hex, '#000000', dark) });
    const spark = (hex) => ({ front: mix(hex, '#ffffff', 0.78), back: mix(hex, '#ffffff', 0.34) });
    return {
      glass: [pair(primary, 0.1, 0.25), pair(secondary, 0.1, 0.25), pair(tertiary, 0.2, 0.2), pair(tertiary, 0.78, 0), pair(tertiary, 0.78, 0)],
      petal: [pair(primary, 0.06, 0.28), pair(primary, 0.24, 0.12), pair(primary, 0.42, 0)],
      spark: [spark(tertiary), spark(primary), spark(secondary)],
      star: [pair(tertiary, 0.25, 0), pair(tertiary, 0.6, 0)],
      // The thin rim keeps white flakes visible on the light palettes.
      snow: { front: '#ffffff', back: mix(secondary, '#ffffff', 0.45) },
    };
  }

  function createCelebration(canvas) {
    const context = canvas.getContext('2d');
    let frame = 0;

    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    }

    const moveTo = (scale, x, y) => context.setTransform(scale, 0, 0, scale, x * scale, y * scale);

    // The lit window has the same colours as the particles. A soft shadow lifts them off
    // the glass, so they stay visible in front of any palette.
    function paint(effect, p, { scale, unit, opacity }) {
      if (effect.lift) {
        moveTo(scale, p.x + effect.lift * unit * 0.6, p.y + effect.lift * unit);
        context.globalAlpha = opacity * 0.34;
        context.beginPath();
        effect.trace(context, p);
        context.fillStyle = '#000000';
        context.fill();
      }
      moveTo(scale, p.x, p.y);
      context.globalAlpha = opacity;
      effect.under?.(context, p);
      context.beginPath();
      effect.trace(context, p);
      context.fillStyle = effect.colour(p);
      context.fill();
      effect.detail?.(context, p);
    }

    function createAct(effect, scene, share) {
      const particles = [];
      const limit = Math.round(effect.limit * share);
      const stage = {
        ...scene,
        time: 0,
        owed: 0,
        portion: (count) => Math.ceil(count * share),
        add(particle) {
          if (particles.length < limit) particles.push(particle);
        },
        every(seconds, perSecond, make) {
          this.owed += seconds * perSecond * share;
          for (; this.owed >= 1; this.owed -= 1) make();
        },
      };
      effect.begin(stage);
      return { effect, stage, particles };
    }

    function advance({ effect, stage, particles }, seconds) {
      const { width, height, unit } = stage;
      stage.time += seconds;
      if (stage.time < EMIT_SECONDS) effect.emit(stage, seconds);
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        effect.move(p, seconds, stage);
        p.x += p.vx * seconds;
        p.y += p.vy * seconds;
        const gone = p.y > height + 90 * unit || p.x < -0.2 * width || p.x > 1.2 * width || p.age >= p.life;
        if (gone) particles.splice(i, 1);
      }
    }

    function paintAct({ effect, stage, particles }, scale) {
      const ending = Math.min(1, Math.max(0, LONGEST_SECONDS - stage.time));
      const opacityOf = (p) => ending * (effect.opacity ? effect.opacity(p, stage) : 1);
      // Every backdrop comes first, so a new burst never greys the sparks of an older one.
      if (effect.backdrop) {
        for (const p of particles) {
          moveTo(scale, p.x, p.y);
          context.globalAlpha = opacityOf(p);
          effect.backdrop(context, p);
        }
      }
      for (const p of particles) paint(effect, p, { scale, unit: stage.unit, opacity: opacityOf(p) });
    }

    function start(kinds, tokens) {
      stop();
      const chosen = Object.keys(EFFECTS).filter((kind) => kinds.includes(kind)).map((kind) => EFFECTS[kind]);
      if (chosen.length === 0) return;
      const scale = Math.min(globalThis.devicePixelRatio || 1, 1.5);
      const width = globalThis.innerWidth;
      const height = globalThis.innerHeight;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const scene = {
        width,
        height,
        unit: Math.min(1.7, Math.max(0.5, Math.min(width, height) / 1080)),
        colours: colourSets(tokens),
      };
      const wanted = chosen.reduce((sum, { limit }) => sum + limit, 0);
      const share = Math.min(1, PARTICLE_BUDGET / wanted);
      const acts = chosen.map((effect) => createAct(effect, scene, share));

      let last = performance.now();
      const step = (now) => {
        // A long pause must not throw every particle off the screen in one step.
        const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        for (const act of acts) advance(act, seconds);
        for (const act of acts) paintAct(act, scale);
        const isOver = acts.every(({ stage, particles }) => stage.time >= LONGEST_SECONDS
          || (stage.time >= EMIT_SECONDS && particles.length === 0));
        if (isOver) stop();
        else frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }

    return { start, stop };
  }

  globalThis.Doorprize.celebration = { createCelebration };
})();
