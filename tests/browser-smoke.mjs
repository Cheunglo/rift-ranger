import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { firefox } from 'playwright';

const localOrigin = 'http://ranger.test';
const url = process.env.RANGER_TEST_URL || localOrigin;
const types = { html: 'text/html', css: 'text/css', mjs: 'text/javascript', svg: 'image/svg+xml' };
let browser;

before(async () => { browser = await firefox.launch(); });
after(async () => { await browser?.close(); });

/** Open an isolated page, route local assets, and check uncaught browser errors on teardown. */
async function openGame(t, options) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  // Serve the real modules directly to the browser with no external web server.
  if (!process.env.RANGER_TEST_URL) {
    await page.route(localOrigin + '/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      const name = pathname === '/' ? 'index.html' : pathname.slice(1);
      const match = /^[\w-]+\.(html|css|mjs|svg)$/.exec(name);
      if (!match) return route.fulfill({ status: 404 });
      const body = await readFile(new URL('../' + name, import.meta.url));
      return route.fulfill({ contentType: types[match[1]], body });
    });
  }
  await page.goto(url);
  return page;
}

/** Hold a keyboard combat action through the manual wind-up. */
async function holdKey(page, key, ms = 240) {
  await page.keyboard.down(key);
  await page.clock.runFor(ms);
  await page.keyboard.up(key);
}

/** Hold a mobile control through its pointer-driven wind-up. */
async function holdButton(page, button, ms = 240) {
  await button.hover();
  await page.mouse.down();
  await page.clock.runFor(ms);
  await page.mouse.up();
}

/** Sample the Ranger's armour beside the central emblem on the effects canvas. */
async function rangerArmourPixel(page) {
  return page.locator('#combat-fx').evaluate(canvas => {
    const { width, height } = canvas.getBoundingClientRect();
    const scale = Math.min(1.3, width / 500, height / 420);
    const x = Math.round((width * .5 - 13 * scale) * canvas.width / width);
    const y = Math.round((height * .95 - 54 * scale) * canvas.height / height);
    return Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data);
  });
}

/** Sample both elbows for the default gray suit's sleeve colors. */
async function rangerElbowPixels(page, lift = 0) {
  return page.locator('#combat-fx').evaluate((canvas, lift) => {
    const { width, height } = canvas.getBoundingClientRect();
    const scale = Math.min(1.3, width / 500, height / 420);
    const ratio = canvas.width / width;
    const ctx = canvas.getContext('2d');
    const y = Math.round((height * .95 - (lift + 46) * scale) * ratio);
    return [-1, 1].map(side => {
      const x = Math.round((width * .5 + side * 29 * scale) * ratio);
      const { data } = ctx.getImageData(x - 4, y - 4, 9, 9);
      let visible = 0;
      for (let index = 0; index < data.length; index += 4) {
        const [r, g, b] = data.subarray(index, index + 3);
        if ((r === 92 && g === 87 && b === 143) || (r === 163 && g === 164 && b === 219)) visible++;
      }
      return visible;
    });
  }, lift);
}

/** Read the current damage glow intensity on a health bar. */
async function healthPulse(bar) {
  return bar.evaluate(progress => Number(progress.style.getPropertyValue('--hp-pulse')));
}

test('desktop controls use Space and display combat HP from round state', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1280, height: 620 } });
  await page.clock.install();
  await page.locator('#keyboard').click();
  assert(await page.locator('#mobile-controls').isHidden());
  await page.locator('#warning-toggle').focus();
  const scrollY = await page.evaluate(() => window.scrollY);
  await page.keyboard.down('Space');
  await page.clock.runFor(840);
  await page.waitForFunction(() => document.querySelector('#arena').dataset.auraStage === '1');
  await page.keyboard.up('Space');
  assert.equal(await page.evaluate(() => window.scrollY), scrollY);
  assert.equal(await page.locator('#warning-toggle').getAttribute('aria-expanded'), 'true');
  // Changing the bar does not change the opponent's combat HP.
  await page.locator('#enemy').evaluate(bar => { bar.value = 10; });
  await holdKey(page, 'j');
  assert(Number(await page.locator('#enemy').getAttribute('value')) > 80);
  assert.equal(await page.locator('#arena').getAttribute('data-aura-stage'), '0');
  await holdKey(page, 'k');
  assert(Number(await page.locator('#enemy').getAttribute('value')) < 94);
  await page.locator('#exit').click();
  assert(await page.locator('#overlay').isVisible());
  assert.equal(await page.locator('#enemy').getAttribute('value'), '100');
});

test('mobile tutorial shows touch instructions and advances on Slash', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 360, height: 640 }, hasTouch: true });
  await page.clock.install();
  await page.locator('#tutorial').click();
  await page.locator('#mobile').click();
  assert.match(await page.locator('#tutorial-instruction').textContent(), /Hold Slash/);
  assert.equal(await page.locator('#mobile-controls button').count(), 5);
  const slash = page.locator('[data-action="basic"]');
  await slash.tap();
  await page.clock.runFor(240);
  assert.equal(await page.locator('#tutorial-title').textContent(), 'Basic slash');
  await holdButton(page, slash);
  await page.waitForFunction(() => document.querySelector('#tutorial-title').textContent === 'Block the laser');
  assert.match(await page.locator('#tutorial-instruction').textContent(), /hold Block/i);
});

test('camera setup returns control to the selected menu on cancel or failure', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1280, height: 720 } });
  await page.evaluate(() => {
    // Exercise camera permissions without opening the browser's real audio graph.
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined });
    let pending = true;
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        /** Hold the first request until cancellation, then simulate refused permissions. */
        async getUserMedia() {
          if (pending) {
            pending = false;
            await new Promise(resolve => { window.finishCameraRequest = resolve; });
          }
          throw new DOMException('Camera denied for test', 'NotAllowedError');
        },
      },
    });
  });
  await page.locator('#training').click();
  await page.locator('#webcam').click();
  assert(await page.locator('#training').isDisabled());
  assert(await page.locator('#exit').isVisible());
  await page.locator('#exit').click();
  await page.evaluate(() => window.finishCameraRequest());
  assert.equal(await page.locator('#overlay-title').textContent(), 'Training Mode');
  assert(await page.locator('#training').isEnabled());
  assert(await page.locator('#exit').isHidden());

  await page.locator('#webcam').click();
  await page.waitForFunction(() => document.querySelector('#webcam').textContent === 'Retry camera + mic');
  assert(await page.locator('#training').isEnabled());
  assert(await page.locator('#exit').isHidden());
  await page.locator('#keyboard').click();
  assert(await page.locator('#training-controls').isVisible());
  assert(await page.locator('#overlay').isHidden());
});

test('the Ranger colour persists and paints the suit on mobile', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  const color = page.getByLabel('Ranger colour');
  assert.equal(await color.inputValue(), 'Gray');
  await color.selectOption('Red');
  await page.reload();
  assert.equal(await color.inputValue(), 'Red');
  await page.locator('#mobile').click();
  await page.waitForFunction(() => {
    const canvas = document.getElementById('combat-fx');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((channel, index) => index % 4 === 0 && channel === 239 &&
      pixels[index + 1] === 83 && pixels[index + 2] === 98 && pixels[index + 3] === 255);
  });
});

test('Flame Breath pulses the armour on contact and on each Burn tick', { timeout: 25000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  await page.clock.install();
  await page.getByLabel('Ranger colour').selectOption('Red');
  await page.locator('#training').click();
  await page.locator('#mobile').click();
  await page.locator('#training-move').selectOption('flame');
  await page.locator('#training-add-move').click();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
  const base = await rangerArmourPixel(page);
  assert.deepEqual(base, [239, 83, 98, 255]);
  await page.locator('#training-run-queue').click();
  const health = page.locator('#player');

  await page.clock.runFor(7160);
  assert.equal(await health.getAttribute('value'), '90');
  assert((await rangerArmourPixel(page))[1] > base[1] + 40);
  assert(await healthPulse(health) > .5);
  assert.equal(await healthPulse(page.locator('#enemy')), 0);
  await page.clock.runFor(160);
  assert((await rangerArmourPixel(page))[1] > base[1] + 10);
  assert(await healthPulse(health) > .1);
  await page.clock.runFor(340);
  for (const hp of ['89', '88']) {
    assert.deepEqual(await rangerArmourPixel(page), base);
    assert.equal(await healthPulse(health), 0);
    await page.clock.runFor(500);
    assert.equal(await health.getAttribute('value'), hp);
    assert((await rangerArmourPixel(page))[1] > base[1] + 40);
    assert(await healthPulse(health) > .5);
    await page.clock.runFor(500);
  }
});

test('a blocked eye laser spreads across a head-to-floor shield on mobile', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, hasTouch: true });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#mobile').click();
  await page.locator('#training-move').selectOption('laser');
  await page.locator('#training-add-move').click();
  await page.locator('#combat-fx').evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    const strokeRect = ctx.strokeRect.bind(ctx);
    const gradient = ctx.createRadialGradient.bind(ctx);
    window.shieldDraws = [];
    window.fanDraws = [];
    ctx.strokeRect = (x, y, width, height) => {
      window.shieldDraws.push({ x, y, width, height });
      strokeRect(x, y, width, height);
    };
    ctx.createRadialGradient = (...args) => {
      if (args.slice(0, 5).every(value => value === 0)) {
        const transform = ctx.getTransform();
        window.fanDraws.push({ x: transform.e, y: transform.f });
      }
      return gradient(...args);
    };
  });
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.locator('#training-run-queue').click();
  await page.clock.runFor(2660);
  await page.keyboard.down('s');
  await page.clock.runFor(440);
  const impact = await page.locator('#combat-fx').evaluate(canvas => {
    const { width, height } = canvas.getBoundingClientRect();
    return { width, height, glass: window.shieldDraws.at(-1), fans: window.fanDraws.slice(-2) };
  });
  await page.keyboard.up('s');
  const { width, height, glass, fans } = impact;
  const floor = height * .95;
  const scale = Math.min(1.3, width / 500, height / 420);
  assert(glass);
  assert(Math.abs(glass.x + glass.width / 2 - width / 2) < 1);
  assert(glass.y < floor - 94 * scale && glass.y + glass.height >= floor);
  assert.equal(fans.length, 2);
  assert(fans.every(({ x, y }) => x > glass.x && x < glass.x + glass.width && y > glass.y && y < floor));
  assert(fans[0].x < width / 2 && fans[1].x > width / 2);
  assert.equal(await page.locator('#player').getAttribute('value'), '100');
  assert.match(await page.locator('#power-stock').textContent(), /Powerwaves: 1/);
});

test('a boss hit flashes while the Flame Breath warning stays active', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1280, height: 720 } });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#keyboard').click();
  await page.locator('#training-move').selectOption('flame');
  await page.locator('#training-add-move').click();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
  await page.locator('#training-run-queue').click();
  await page.clock.runFor(1800);
  await holdKey(page, 'k');

  const arena = page.locator('#arena');
  const boss = page.locator('#beast');
  const health = page.locator('#enemy');
  assert.equal(await arena.getAttribute('data-state'), 'danger');
  assert(Number(await health.getAttribute('value')) < 100);
  assert(await healthPulse(health) > .5);
  assert.equal(await healthPulse(page.locator('#player')), 0);
  const impact = await boss.evaluate(sprite => getComputedStyle(sprite).filter);
  assert.match(impact, /brightness\(2\)/);
  assert.equal((impact.match(/drop-shadow/g) ?? []).length, 2);
  await page.clock.runFor(200);
  assert.equal(await arena.getAttribute('data-state'), 'danger');
  assert.equal(await boss.getAttribute('data-impact'), null);
  assert(await healthPulse(health) > 0);
  await page.clock.runFor(100);
  assert.equal(await healthPulse(health), 0);
});

/** Count the opaque blade, shard, and blood colors on the effects canvas. */
async function katanaPixels(page) {
  return page.locator('#combat-fx').evaluate(canvas => {
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, width, height);
    const marks = {
      0xe9faff: { pixels: 0, totalY: 0 },
      0xd0edff: { pixels: 0, totalY: 0 },
      0xe5394f: { pixels: 0, totalY: 0 },
    };
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 245) continue;
      const color = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
      const mark = marks[color];
      if (!mark) continue;
      mark.pixels++;
      mark.totalY += Math.floor(index / 4 / width);
    }
    const { 0xd0edff: shards, 0xe5394f: blood, 0xe9faff: blade } = marks;
    return { blade: blade.pixels, bladeY: blade.totalY / blade.pixels / height,
      shards: shards.pixels, shardY: shards.totalY / shards.pixels / height, blood: blood.pixels };
  });
}

test('blocking Basic Slash shatters the blade and banks a Powerwave', { timeout: 20000 }, async t => {
  const page = await openGame(t);
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#keyboard').click();
  await page.locator('#training-move').selectOption('slash');
  await page.locator('#training-add-move').click();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
  await page.locator('#training-run-queue').click();
  await page.clock.runFor(550);
  const raised = await katanaPixels(page);
  await page.keyboard.down('s');
  await page.clock.runFor(340);
  const impact = await katanaPixels(page);
  await page.keyboard.up('s');
  assert(raised.blade > 15);
  assert.equal(impact.blade, 0);
  assert(impact.shards > 15 && impact.shardY > raised.bladeY + .15);
  assert.equal(impact.blood, 0);
  assert.equal(await page.locator('#player').getAttribute('value'), '100');
  assert.match(await page.locator('#power-stock').textContent(), /Powerwaves: 1/);
});

test('an unblocked Duelist slash produces blood without breaking the blade', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, hasTouch: true });
  await page.addInitScript(() => { Math.random = () => .9; });
  const fight = new URL(url);
  fight.searchParams.set('boss', 'RR1-H-BGP-SPL');
  await page.goto(fight.href);
  await page.clock.install();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.locator('#mobile').click();
  await page.clock.runFor(5080);
  const impact = await katanaPixels(page);
  assert(impact.blood > 15);
  assert(impact.blade > 15);
  assert.equal(impact.shards, 0);
  assert.equal(await page.locator('#player').getAttribute('value'), '87');
});

test('Reflect shows the Slash travelling back with boss warnings hidden', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, hasTouch: true });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#mobile').click();
  await page.locator('#warning-toggle').click();
  await page.locator('#training-move').selectOption('reflect');
  await page.locator('#training-add-move').click();
  const canvas = page.locator('#combat-fx');
  await canvas.evaluate(canvas => {
    const ctx = canvas.getContext('2d');
    const fill = ctx.fill.bind(ctx);
    ctx.fill = (...args) => {
      if (ctx.fillStyle === '#c2f7ff') canvas.dataset.returnY = ctx.getTransform().f;
      fill(...args);
    };
  });
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.locator('#training-run-queue').click();
  await page.clock.runFor(340);
  await holdKey(page, 'k', 240);

  assert.equal(await page.locator('#reflect-prompt, #reflect-progress').count(), 0);
  const caught = Number(await canvas.getAttribute('data-return-y'));
  assert(caught > 0);
  await page.clock.runFor(630);
  const returning = Number(await canvas.getAttribute('data-return-y'));
  assert(returning > caught + 25, 'The reflected Slash should travel toward the Ranger before contact.');
  assert.equal(await page.locator('#player').getAttribute('value'), '100');

  await holdKey(page, 's', 530);
  assert.equal(await page.locator('#player').getAttribute('value'), '100');
  assert.match(await page.locator('#power-stock').textContent(), /Powerwaves: 1/);
});

test('the Grab escape prompt shows inputs remaining even with boss warnings hidden', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1024, height: 650 } });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#keyboard').click();
  await page.locator('#warning-toggle').click();
  await page.locator('#training-move').selectOption('grab');
  await page.locator('#training-add-move').click();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
  await page.locator('#training-run-queue').click();
  await page.clock.runFor(1250);
  const prompt = page.locator('#grab-prompt');
  assert(await prompt.isVisible());
  assert.match(await prompt.textContent(), /3 inputs left/);
  assert.match(await prompt.textContent(), /Tap K or S repeatedly/);
  await holdKey(page, 'k', 32);
  await holdKey(page, 'k', 32);
  assert.match(await prompt.textContent(), /1 input left/);
  assert.equal(await page.locator('#grab-progress').evaluate(meter => meter.value), 2);
  await holdKey(page, 's', 32);
  await page.clock.runFor(32);
  assert(await prompt.isHidden());
  assert.equal(await page.locator('#player').getAttribute('value'), '100');
});

test('the Duelist Grab leaves both Ranger elbows visible on mobile', { timeout: 25000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, hasTouch: true, deviceScaleFactor: 2 });
  await page.addInitScript(() => { Math.random = () => .9; });
  const fight = new URL(url);
  fight.searchParams.set('boss', 'RR1-H-BGP-SPL');
  await page.goto(fight.href);
  await page.clock.install();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.locator('#mobile').click();
  await page.clock.runFor(10400);
  assert.equal(await page.locator('#boss-name').textContent(), 'The Duelist');
  assert(await page.locator('#grab-prompt').isVisible());

  const elbows = await rangerElbowPixels(page, 108);
  assert(elbows.every(pixels => pixels >= 20), 'Visible sleeve pixels at each elbow: ' + elbows.join(', '));
});

test('the Ranger keeps both arms after a struggle input newer than the animation frame', { timeout: 15000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, deviceScaleFactor: 2 });
  await page.evaluate(async () => {
    const renderModule = new URL('./combat-art.mjs', location.href).href;
    const bossModule = new URL('./boss-bodies.mjs', location.href).href;
    const [{ combatArt }, { bossBodies }] = await Promise.all([import(renderModule), import(bossModule)]);
    const canvas = document.querySelector('#combat-fx');
    const beast = document.querySelector('#beast');
    const renderer = combatArt(canvas, beast, { matches: false });
    const frame = {
      left: false, right: false, aura: 0, inhale: null,
      suit: { plate: '#d1cdf8', helmet: '#adabe4', arm: '#a3a4db', leg: '#8183bd', light: '#a6a7df', shade: '#5c578f' },
      anchors: bossBodies.H.anchors,
    };
    renderer.render(100, frame);
    renderer.play('practice', 117.4, { kind: 'grab', outcome: 'struggle', detail: { remaining: 0, action: 'basic' } });
    for (const time of [117, 134, 460]) renderer.render(time, frame);
  });
  const elbows = await rangerElbowPixels(page);
  assert(elbows.every(pixels => pixels >= 20), 'Visible sleeve pixels after escape: ' + elbows.join(', '));
});

test('the Grab throw and recovery keep both arm segments the same length', { timeout: 15000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 }, deviceScaleFactor: 2 });
  const poses = await page.evaluate(async () => {
    const renderModule = new URL('./combat-art.mjs', location.href).href;
    const bossModule = new URL('./boss-bodies.mjs', location.href).href;
    const [{ combatArt }, { bossBodies }] = await Promise.all([import(renderModule), import(bossModule)]);
    const canvas = document.querySelector('#combat-fx');
    const ctx = canvas.getContext('2d');
    const renderer = combatArt(canvas, document.querySelector('#beast'), { matches: false });
    const armColor = '#402c8e';
    const frame = {
      left: false, right: false, aura: 0, inhale: null, anchors: bossBodies.H.anchors,
      suit: { plate: '#d1cdf8', helmet: '#adabe4', arm: armColor, leg: '#8183bd', light: '#a6a7df', shade: '#5c578f' },
    };
    const moveTo = ctx.moveTo.bind(ctx);
    const lineTo = ctx.lineTo.bind(ctx);
    const stroke = ctx.stroke.bind(ctx);
    let path = [];
    let arms = [];
    ctx.moveTo = (x, y) => { path = [[x, y]]; moveTo(x, y); };
    ctx.lineTo = (x, y) => { path.push([x, y]); lineTo(x, y); };
    ctx.stroke = (...args) => {
      if (ctx.strokeStyle === armColor && path.length === 3) {
        arms.push(path.slice(1).map(([x, y], index) => Math.hypot(x - path[index][0], y - path[index][1])));
      }
      stroke(...args);
    };
    function sample(now, practice) {
      arms = [];
      renderer.render(now, { ...frame, practice });
      return arms;
    }
    const rest = sample(0);
    const grabs = [];
    for (const [offset, side] of [-1, 1].entries()) {
      const start = 100 + offset * 2000;
      const held = { kind: 'grab', remaining: 3 };
      grabs.push(sample(start, { smoke: 0, restraint: held, cue: { kind: 'grab', phase: 'held', progress: .6, side } }));
      for (const progress of [0, .2, .35, .5, .65, .8, 1]) {
        grabs.push(sample(start + 20 + progress * 360, {
          smoke: 0, restraint: held, cue: { kind: 'grab', phase: 'throw', progress, side },
        }));
      }
      const fall = { kind: 'grab', now: start + 400, side };
      for (const elapsed of [0, 60, 135, 260, 420, 620]) {
        grabs.push(sample(fall.now + elapsed, { smoke: 0, fall }));
      }
    }
    return { rest, grabs };
  });
  assert.equal(poses.rest.length, 2);
  for (const [frame, arms] of poses.grabs.entries()) {
    assert.equal(arms.length, 2);
    for (const [side, segments] of arms.entries()) {
      for (const [segment, length] of segments.entries()) {
        assert(Math.abs(length - poses.rest[side][segment]) < 1e-6,
          'Arm segment changed length in Grab frame ' + frame);
      }
    }
  }
});

test('Aftershock pitches the Ranger toward the foreground along the arena centerline', { timeout: 15000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 770 } });
  const poses = await page.evaluate(async () => {
    const art = new URL('./combat-art.mjs', location.href).href;
    const bodies = new URL('./boss-bodies.mjs', location.href).href;
    const [{ combatArt }, { bossBodies }] = await Promise.all([import(art), import(bodies)]);
    const canvas = document.querySelector('#combat-fx');
    const ctx = canvas.getContext('2d');
    const renderer = combatArt(canvas, document.querySelector('#beast'), { matches: false });
    const frame = {
      left: false, right: false, aura: 0, inhale: null, anchors: bossBodies.H.anchors,
      suit: { plate: '#e71385', helmet: '#152ae7', arm: '#a3a4db', leg: '#8183bd', light: '#a6a7df', shade: '#5c578f' },
    };
    function sample(now, fall) {
      renderer.render(now, { ...frame, practice: { smoke: 0, fall } });
      const { width, height } = canvas;
      const { data } = ctx.getImageData(0, 0, width, height);
      const chest = { x: 0, y: 0, count: 0 };
      const helmet = { x: 0, y: 0, count: 0 };
      for (let index = 0; index < data.length; index += 4) {
        const color = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
        const part = color === 0xe71385 ? chest : color === 0x152ae7 ? helmet : null;
        if (!part) continue;
        part.x += index / 4 % width;
        part.y += Math.floor(index / 4 / width);
        part.count++;
      }
      return { chestX: chest.x / chest.count, chestY: chest.y / chest.count, helmetY: helmet.y / helmet.count };
    }
    return [sample(0), ...[-1, 1].map((side, index) => {
      const start = 100 + 1000 * index;
      return sample(start + 210, { kind: 'aftershock', now: start, side });
    })];
  });
  const [standing, ...landed] = poses;
  assert(standing.helmetY < standing.chestY);
  for (const pose of landed) {
    assert(pose.helmetY > pose.chestY + 4, 'The helmet should come down in front of the chest.');
    assert(Math.abs(pose.chestX - standing.chestX) < 2, 'The torso should stay centered along the wave’s path.');
  }
});

test('keyboard training keeps the queue row and fight visible together', { timeout: 25000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1024, height: 600 } });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#keyboard').click();

  const picker = page.locator('#training-move');
  const add = page.locator('#training-add-move');
  const start = page.locator('#training-run-queue');
  assert(await page.locator('#mobile-controls').isHidden());
  assert.equal(await start.textContent(), 'Start');
  const rowY = await page.evaluate(() => window.scrollY);

  for (const id of ['flame-combo', 'swap', 'rotation']) {
    await picker.selectOption(id);
    await add.click();
  }
  const layout = await page.locator('#training-controls').evaluate(panel => {
    const [picker, firstMove, start] = ['#training-move', '#training-queue button', '#training-run-queue']
      .map(selector => panel.querySelector(selector).getBoundingClientRect());
    return {
      centers: [picker, firstMove, start].map(rect => rect.top + rect.height / 2),
      trainingTop: panel.getBoundingClientRect().top,
      arenaBottom: document.querySelector('#arena').getBoundingClientRect().bottom,
      viewport: window.innerHeight,
    };
  });
  assert(Math.max(...layout.centers) - Math.min(...layout.centers) <= 3);
  assert(layout.trainingTop >= 0);
  assert(layout.arenaBottom <= layout.viewport);
  assert.equal(await page.evaluate(() => window.scrollY), rowY);

  const enemy = page.locator('#enemy');
  await holdKey(page, 'k');
  assert(Number(await enemy.getAttribute('value')) < 100);
  assert(await start.isEnabled());
  await start.press('Enter');
  assert(await start.isDisabled());
});

test('the selected Training input controls touch buttons even on a narrow touch device', { timeout: 25000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 640 }, hasTouch: true });
  await page.locator('#training').click();
  await page.getByRole('button', { name: 'Train with keyboard' }).click();

  const touchControls = page.locator('#mobile-controls');
  const queue = page.locator('#training-controls');
  assert(await touchControls.isHidden());
  assert.equal(await touchControls.locator('button:visible').count(), 0);
  assert.equal(await queue.getAttribute('data-compact'), '');
  assert(await queue.locator('#training-run-queue').isVisible());

  await page.locator('#exit').click();
  await page.getByRole('button', { name: 'Train on mobile' }).click();
  assert(await touchControls.isVisible());
  assert.equal(await touchControls.locator('button:visible').count(), 5);
  assert.equal(await queue.getAttribute('data-compact'), null);
});

test('training queues three real attacks and lets the chosen boss reach zero HP', { timeout: 30000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  await page.clock.install();
  await page.locator('#training').click();
  await page.locator('#training-boss').selectOption('B');
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#boss-name').textContent(), 'Iron Beetle');
  assert(await page.locator('#lock-status').isHidden());
  assert.equal(await page.locator('#lock-markers .lock-marker').count(), 0);
  await holdButton(page, page.locator('[data-action="basic"]'));
  const enemy = page.locator('#enemy');
  const damagedHp = Number(await enemy.getAttribute('value'));
  assert(damagedHp < 100);
  await page.clock.runFor(8000);
  assert.equal(Number(await enemy.getAttribute('value')), damagedHp);
  assert.equal(await page.locator('#player').getAttribute('value'), '100');

  const select = page.locator('#training-move');
  const add = page.locator('#training-add-move');
  const run = page.locator('#training-run-queue');
  for (const move of ['laser', 'flame', 'shout']) {
    await select.selectOption(move);
    await add.click();
  }
  assert.equal(await page.locator('#training-queue li').count(), 3);
  assert(await add.isDisabled());
  await run.click();
  assert(await run.isDisabled());
  await page.keyboard.down('s');
  await page.clock.runFor(3100);
  await page.keyboard.up('s');
  assert.match(await page.locator('#power-stock').textContent(), /Powerwaves: 1/);
  assert(await run.isDisabled());
  await page.clock.runFor(950);
  assert.equal(await page.locator('#boss-panel-label').textContent(), 'Flamethrower');
  await holdKey(page, 'k');
  await page.clock.runFor(1900);
  assert(await page.locator('#shaken-status').isVisible());
  assert(await run.isEnabled());
  assert.equal(await page.locator('#player').getAttribute('value'), '100');

  await page.keyboard.down('Space');
  await page.clock.runFor(850);
  await page.keyboard.up('Space');
  await holdKey(page, 'd');
  assert(await page.locator('#shaken-status').isHidden());
  assert.equal(await page.locator('#training-queue li').count(), 3);
  await page.locator('#training-queue button').last().click();
  assert(await add.isEnabled());
  for (let i = 0; i < 40 && Number(await enemy.getAttribute('value')) > 0; i++) {
    await holdKey(page, 'k');
  }
  assert.equal(await enemy.getAttribute('value'), '0');
  await page.clock.runFor(600);
  assert.equal(await page.locator('#overlay-title').textContent(), 'Training complete');
  assert(await page.locator('#training-controls').isHidden());
  assert(await page.locator('#battle-result').isHidden());
});

test('boss selection and a shared fight ID restore the body and first lock', { timeout: 25000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  await page.locator('#fight-options summary').click();
  await page.locator('#boss-choice').selectOption('T');
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#boss-name').textContent(), 'Barkjaw');
  const treeId = await page.locator('#current-fight-id').inputValue();
  const firstLock = await page.locator('#lock-remaining').textContent();
  assert.match(treeId, /^RR1-T-LFS-[SPL]{3}$/);
  assert.deepEqual(await page.locator('#fight-moveset dd').allTextContents(), ['Eye Lasers', 'Flame Breath', 'Shout']);
  await page.locator('#exit').click();
  assert(await page.locator('#fight-moveset').isHidden());
  await page.locator('#fight-id-input').fill('RR1-T-LFS-SSS');
  await page.locator('#mobile').click();
  assert(await page.locator('#overlay').isVisible());
  assert.equal(await page.locator('#fight-id-input').getAttribute('aria-invalid'), 'true');
  await page.locator('#fight-id-input').fill(treeId);
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#boss-name').textContent(), 'Barkjaw');
  assert.equal(await page.locator('#lock-remaining').textContent(), firstLock);
  await page.locator('#exit').click();
  await page.locator('#boss-choice').selectOption('B');
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#boss-name').textContent(), 'Iron Beetle');
  assert.match(await page.locator('#current-fight-id').inputValue(), /^RR1-B-LFS-[SPL]{4}$/);
  assert.equal(await page.locator('#lock-markers .lock-marker').count(), 4);
  assert.match(await page.locator('#lock-title').textContent(), /65 HP/);
});

test('a link can prefill a fight ID', { timeout: 15000 }, async t => {
  const page = await openGame(t, { viewport: { width: 1280, height: 720 } });
  const link = new URL(url);
  link.searchParams.set('boss', 'RR1-B-AMP-LLPS');
  await page.goto(link.href);
  assert.equal(await page.locator('#fight-id-input').inputValue(), 'RR1-B-AMP-LLPS');
  await page.locator('#keyboard').click();
  assert.equal(await page.locator('#boss-name').textContent(), 'Iron Beetle');
  assert.equal(await page.locator('#lock-remaining').textContent(), '2 laser credits left');
  assert.deepEqual(await page.locator('#fight-moveset dd').allTextContents(), ['Tsunami', 'Meteor', 'Poison']);
  await page.locator('#exit').click();
  await page.locator('#training').click();
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#training-move option[value="aftershock"]').textContent(), 'Tsunami');
});

test('Random boss uses the rolled attacks and pasting its ID replays them', { timeout: 20000 }, async t => {
  const page = await openGame(t);
  await page.evaluate(() => { Math.random = () => .12; });
  await page.clock.install();
  await page.locator('#fight-options summary').click();
  await page.locator('#boss-choice').selectOption({ label: 'Random boss' });
  await page.locator('#keyboard').click();
  const id = await page.locator('#current-fight-id').inputValue();
  assert.match(id, /^RR1-T-LAS-[SPL]{3}$/);
  assert.deepEqual(await page.locator('#fight-moveset dd').allTextContents(), ['Eye Lasers', 'Aura Steal', 'Shout']);
  assert.equal(await page.locator('#boss-name').textContent(), 'Barkjaw');
  assert.equal(await page.locator('#beast').getAttribute('data-composited'), '');
  await page.clock.runFor(1850);
  assert.equal(await page.locator('#boss-panel-label').textContent(), 'Aura Steal');

  await page.locator('#exit').click();
  await page.locator('#boss-choice').selectOption('R');
  await page.locator('#fight-id-input').fill(id.toLowerCase());
  await page.locator('#keyboard').click();
  assert.equal(await page.locator('#current-fight-id').inputValue(), id);
  assert.equal(await page.locator('#boss-name').textContent(), 'Barkjaw');
  assert.deepEqual(await page.locator('#fight-moveset dd').allTextContents(), ['Eye Lasers', 'Aura Steal', 'Shout']);
  await page.clock.runFor(1850);
  assert.equal(await page.locator('#boss-panel-label').textContent(), 'Aura Steal');
});

test('Randomise previews each roll and starts the fight currently shown', { timeout: 20000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  await page.evaluate(() => { Math.random = () => .12; });
  await page.locator('#fight-options summary').click();
  const randomise = page.getByRole('button', { name: 'Randomise' });
  const idInput = page.locator('#fight-id-input');
  await randomise.tap();
  assert.match(await idInput.inputValue(), /^RR1-T-LAS-[SPL]{3}$/);
  assert.equal(await page.locator('#fight-preview').textContent(), 'Barkjaw · Eye Lasers · Aura Steal · Shout');
  await randomise.tap();
  const rerolledId = await idInput.inputValue();
  assert.match(rerolledId, /^RR1-T-LHK-[SPL]{3}$/);
  assert.equal(await page.locator('#fight-preview').textContent(), 'Barkjaw · Eye Lasers · Health Swap · Marked');
  await page.locator('#mobile').click();
  assert.equal(await page.locator('#current-fight-id').inputValue(), rerolledId);
  assert.deepEqual(await page.locator('#fight-moveset dd').allTextContents(), ['Eye Lasers', 'Health Swap', 'Marked']);
});

test('each new body is selectable and paints a distinct sprite', { timeout: 35000 }, async t => {
  const page = await openGame(t, { viewport: { width: 390, height: 740 }, hasTouch: true });
  await page.locator('#fight-options summary').click();
  const bodies = { H: 'The Duelist', D: 'Rift Raccoon', S: 'Coilfang', G: 'Rift Slime', W: 'Tidewhale', O: 'Moon Owl' };
  const sprites = new Set();
  for (const [code, name] of Object.entries(bodies)) {
    await page.locator('#boss-choice').selectOption(code);
    await page.locator('#mobile').click();
    assert.equal(await page.locator('#boss-name').textContent(), name);
    const maxHp = code === 'D' ? '85' : code === 'G' ? '150' : '100';
    assert.equal(await page.locator('#enemy').getAttribute('max'), maxHp);
    assert.equal(await page.locator('#enemy').getAttribute('value'), maxHp);
    const lockCount = code === 'G' ? 2 : 3;
    assert.match(await page.locator('#current-fight-id').inputValue(), new RegExp('^RR1-' + code + '-LFS-[SPL]{' + lockCount + '}$'));
    assert.equal(await page.locator('#lock-markers .lock-marker').count(), lockCount);
    if (code === 'G') {
      assert.equal(await page.locator('#lock-20').count(), 0);
      assert.equal(await page.locator('#lock-10').count(), 1);
    }
    const sprite = await page.locator('#beast').evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.some((value, i) => i % 4 === 3 && value > 0) ? canvas.toDataURL() : '';
    });
    assert(sprite);
    sprites.add(sprite);
    await page.locator('#exit').click();
  }
  assert.equal(sprites.size, Object.keys(bodies).length);
});
