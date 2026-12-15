// Release, contact, and persistent Ranger-side effects for Training.
const ice = '#c2f7ff';
const violet = '#dc9aff';
const gold = '#ffe094';
const green = '#a9ed68';
const twoPi = Math.PI * 2;
export const poisonShieldDuration = 1050;
export const poisonCoatDuration = 1320;
export const grabImpactDuration = 1100;

/** Bind release and persistent status artwork to the shared arena canvas. */
export function createPracticeEffects(ctx, reducedMotion, { line, polygon, mix }, cues) {
  const { oval, ring, mark, needleOrigin, needleDrill, meteor, meteorRadius, meteorHoldY, meteorArms, grabArm,
    heart, heartPosition, swirl, web, portalLimb, counterPunch, counterShield, katanaImpact, katanaShards, breakableShotPoint,
    aftershockSwell } = cues;

  /** Scatter short-lived fragments from a contact point. */
  function scatter(x, y, p, scale, colors, count = 9, facing = 1) {
    for (let i = 0; i < count; i++) {
      const a = i * twoPi / count + i * .22;
      const r = (13 + (i % 4) * 11) * p * scale;
      const px = x + facing * Math.cos(a) * r;
      const py = y + Math.sin(a) * r + p * 14 * scale;
      const size = (2 + i % 3) * scale;
      polygon(colors[i % colors.length], [[px,py-size*2],[px+size,py+size],[px-size,py]]);
    }
  }

  /** Put the slash contact above the Ranger so it reads at the shield or armour. */
  function katanaContact(scene, elapsed, outcome) {
    const { x, floor, scale: s } = scene;
    const y = floor - 59 * s;
    if (outcome === 'block') {
      katanaShards(scene, elapsed);
      if (elapsed >= 210) return;
      const p = reducedMotion.matches ? .35 : elapsed / 210;
      ctx.save();
      ctx.globalAlpha *= 1 - p;
      ring(x, y, (12 + p * 27) * s, (6 + p * 11) * s, ice, 3);
      scatter(x, y, p, s, [ice, '#f4ffff', gold], 7);
      ctx.restore();
      return;
    }
    if (outcome !== 'hit' || elapsed >= 280) return;
    const p = reducedMotion.matches ? .28 : elapsed / 280;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (1 - p) * 2.2);
    for (let i = 0; i < 8; i++) {
      const reach = 32 + (i * 17) % 51;
      const rise = 13 + (i * 11) % 48;
      const px = x + (6 + p * reach) * s;
      const py = y + (-p * rise + p ** 2 * 69) * s;
      const size = (2.5 + i % 3) * s;
      const trail = (1 - p) * (8 + i % 3 * 4) * s;
      polygon(i % 3 ? '#e5394f' : '#a11934', [
        [px - trail, py + trail * .28], [px + size, py - size * .52], [px + size * .45, py + size],
      ]);
    }
    ctx.restore();
  }

  /** Throw a sheet of foam up and around the glass after a blocked ground wave. */
  function aftershockSplash(scene, elapsed) {
    if (elapsed >= 340) return;
    const { guardBox: box, scale: s } = scene;
    const still = reducedMotion.matches;
    const p = still ? .3 : elapsed / 340;
    const floor = box.y + box.height;
    const rise = Math.sin(Math.PI * Math.min(1, p * 1.35));
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (1 - p) * 2);
    line([[box.x, floor - 5 * s], [scene.x, floor - 12 * s], [box.x + box.width, floor - 5 * s]], '#b7f5ff95', 5 * s);
    for (const side of [-1, 1]) {
      const edge = side < 0 ? box.x : box.x + box.width;
      const at = (out, up) => [edge + side * out * s, floor - up * s];
      polygon('#65c7e6ba', [
        at(-9, 7), at(-5, 20 + rise * 19), at(5, 34 + rise * 30), at(10, 23 + rise * 24),
        at(24 + p * 26, 14 + rise * 8), at(19 + p * 32, 4), at(3, 6),
      ]);
      line([at(-5, 18), at(2, 26 + rise * 27), at(10, 18 + rise * 18), at(19 + p * 20, 9)], '#dafaff', 2.6 * s);
      for (let i = 0; i < 6; i++) {
        const [x, y] = at(3 + i * 4 + p * (9 + i * 4), 9 + rise * (28 + i % 3 * 13) - p * i);
        oval(x, y, (2 + i % 3) * s, (1.4 + i % 2) * s, i % 2 ? '#d7faff' : '#8ce4fa');
      }
    }
    ctx.restore();
  }

  /** Draw the air rushing up past the Ranger during the downward throw. */
  function grabWind(scene, pose, progress) {
    if (reducedMotion.matches) return;
    const { scale: s, floor } = scene;
    const x = scene.x;
    const y = floor - (pose.lift + 34) * s;
    ctx.save();
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const drift = (progress * 1.8 + i * .23) % 1;
      const startX = x + side * (27 + i * 4.5 + 9 * drift) * s;
      const startY = y + (16 - (65 + progress * 40) * drift) * s;
      const length = (19 + (i % 3) * 8 + progress * 38) * s;
      ctx.globalAlpha = Math.min(1, progress * 4) * Math.sin(Math.PI * drift);
      line([[startX + side * 11 * s, startY - length], [startX, startY - length * .34],
        [startX - side * 4 * s, startY]], i % 3 ? ice : '#b199ee', (i % 3 ? 1.6 : 3) * s);
    }
    ctx.restore();
  }

  /** Leave a broken rim on the floor as the impact dust and rubble disperse. */
  function grabCrater(scene, elapsed) {
    const { x, scale: s } = scene;
    const y = scene.floor - 7 * s;
    const still = reducedMotion.matches;
    const burst = still ? .38 : Math.min(1, elapsed / 490);
    const rim = [[-61,0],[-47,-7],[-32,-8],[-20,-15],[4,-10],[18,-14],[30,-8],
      [49,-8],[62,-1],[45,7],[24,8],[9,13],[-7,9],[-25,13],[-41,7]];
    const point = ([dx, dy]) => [x + dx * 1.13 * s, y + dy * s];
    polygon('#7f5763', rim.map(point));
    polygon('#170e22', rim.map(([dx, dy]) => point([dx * .84, dy * .67 + 1])));
    for (const crack of [[[-37,-3],[-59,-9],[-78,-9],[-86,-13]], [[33,-4],[57,-10],[70,-9]],
      [[32,5],[53,10],[75,9]], [[-29,6],[-53,11],[-66,10]]]) {
      line(crack.map(point), '#21142d', 2.8 * s);
      line(crack.slice(1).map(([dx, dy]) => point([dx, dy - 1.5])), '#bb826d', 1.1 * s);
    }
    if (burst < 1) {
      ctx.save();
      ctx.globalAlpha *= (1 - burst) ** 1.4;
      ring(x, y, (32 + burst * 82) * s, (5 + burst * 10) * s, '#fff0c5', 3);
      for (let i = 0; i < 12; i++) {
        const direction = i % 2 === 0 ? 1 : -1;
        const reach = 28 + i * 5;
        const height = 16 + i % 4 * 8;
        const px = x + direction * (18 + reach * burst) * s;
        const py = y - (4 + 4 * burst * (1 - burst) * height) * s;
        oval(px, py + 10 * s, (8 + burst * 14) * s, (4 + burst * 6) * s, '#d5a18162');
        polygon(i % 3 ? '#cb957b' : '#ffe0a0',
          [[px - 3*s, py], [px + 2*s, py - 5*s], [px + 5*s, py + 2*s]]);
      }
      ctx.restore();
    }
  }

  /** Draw a broad directional swipe and its shield contact. */
  function crescent(x, y, r, color, flip = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip ? -1 : 1, 1);
    ctx.beginPath();
    ctx.moveTo(-r,-r*.22);
    ctx.quadraticCurveTo(0,r*.97,r,-r*.57);
    ctx.quadraticCurveTo(r*.35,r*.57,-r,-r*.22);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  /** Hold the caught attack at the boss, then show it crossing the arena before contact. */
  function reflectReturn(scene, reflection, now, guard) {
    const { action, piercing, start, at } = reflection;
    const { target, scale: s } = scene;
    const still = reducedMotion.matches;
    const charge = Math.max(0, Math.min(1, (now - start) / (at - start)));
    const flight = Math.max(0, Math.min(1, 1 - (at - now) / 720));
    const travel = still ? (flight ? .55 : 0) : flight ** 1.18;
    const [endX, endY] = guard && !piercing ? scene.guardCenter : [scene.x, scene.floor - 55 * s];
    const x = mix(target.x, endX, travel);
    const y = mix(target.y, endY, travel);
    const color = piercing ? '#ff647b' : ice;
    const wake = Math.max(0, travel - .21);
    const wakeX = mix(target.x, endX, wake);
    const wakeY = mix(target.y, endY, wake);
    if (flight === 0) {
      const radius = (28 - charge * 15) * s;
      ring(x, y, radius, radius * .8, color + 'c0', 2.5);
      if (!still && now - start < 130) {
        const flash = 1 - (now - start) / 130;
        const bloom = ctx.createRadialGradient(x, y, 0, x, y, 38 * s);
        bloom.addColorStop(0, color);
        bloom.addColorStop(1, color + '00');
        ctx.save();
        ctx.globalAlpha *= flash;
        ctx.fillStyle = bloom;
        ctx.fillRect(x - 38 * s, y - 38 * s, 76 * s, 76 * s);
        ctx.restore();
      }
    } else {
      line([[wakeX, wakeY], [x, y]], color + '80', 4 * s);
    }
    if (action === 'basic') {
      if (flight && !still) crescent(wakeX, wakeY, 18 * s, color + '56');
      crescent(x, y, (17 + charge * 10) * s, color);
    } else if (action === 'power') {
      ring(x, y, (14 + charge * 13) * s, (7 + charge * 6) * s, color, 3.5);
      ring(x, y, (9 + charge * 8) * s, (4 + charge * 4) * s, color, 2);
    } else {
      oval(x, y, (6 + charge * 6) * s, (6 + charge * 6) * s, color);
      oval(x, y, 4 * s, 4 * s, '#fff6f4');
    }
  }

  /** Draw falling, rebounding, and shattering Meteor outcomes. */
  function meteorImpact(scene, p, outcome, detail) {
    const { x, floor, scale: s, target } = scene;
    if (outcome === 'catch') {
      ring(x, floor-96*s, (20+p*34)*s, (8+p*8)*s, ice);
    } else if (outcome === 'release') {
      const radius = meteorRadius(scene);
      if (detail === 1) scatter(x, meteorHoldY(scene, .5), p, s*3.7, ['#ffc48d','#8e5a61',ice], 18);
      if (detail > 1) {
        const outward = Math.max(0, p - .27) / .73;
        const atBoss = Math.min(1, p / .27);
        if (atBoss === 1) meteorArms(scene, target.y, 1 - outward, Math.min(1, .45 + outward));
        if (detail === 2 || p < .27) {
          meteor(x + outward * 180*s, mix(meteorHoldY(scene, .5), target.y, atBoss) - outward * 157*s, radius);
        } else scatter(target.x, target.y + outward*35*s, outward, s*4.5, ['#ffc48d','#8e5a61',gold], 18);
      }
    } else {
      ring(x, floor-4*s, (20+p*64)*s, (4+p*9)*s, '#ff936b', 4);
      scatter(x, floor-20*s, p, s*2, ['#ffe09a','#aa574f','#ff854f'], 16);
    }
  }

  /** Draw an uneven, rounded blot with short fingers around its edge. */
  function goopBlot(x, y, width, height, color) {
    const lobes = [1, .68, .93, .71, 1.06, .8, 1.12, .74, .98, .7, 1.03, .82];
    const points = lobes.map((radius, i) => {
      const angle = i / lobes.length * twoPi;
      return [x + Math.cos(angle) * width * radius, y + Math.sin(angle) * height * radius];
    });
    const last = points.at(-1);
    ctx.beginPath();
    ctx.moveTo((last[0] + points[0][0]) * .5, (last[1] + points[0][1]) * .5);
    points.forEach(([px, py], i) => {
      const next = points[(i + 1) % points.length];
      ctx.quadraticCurveTo(px, py, (px + next[0]) * .5, (py + next[1]) * .5);
    });
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Splatter at the shield center, then stretch the goop into sliding drips. */
  function poisonOnShield(scene, elapsed) {
    const { guardBox: box, scale } = scene;
    const [x, y] = scene.guardCenter;
    const still = reducedMotion.matches;
    const spread = still ? 1 : Math.min(1, elapsed / 145);
    const slide = still ? .28 : Math.max(0, (elapsed - 125) / (poisonShieldDuration - 125));
    const radius = Math.min(49 * scale, box.width * .25) * mix(.19, 1, 1 - (1 - spread) ** 2);
    const fall = (box.height * .5 + 11 * scale) * slide ** 1.45;
    const blobY = y + fall;
    const outer = '#5c266d';
    const inner = '#a1dc58';

    ctx.save();
    ctx.globalAlpha *= 1 - slide * .38;
    goopBlot(x, blobY, radius * (1 - slide * .34), radius * (.56 + slide * .25), outer);
    goopBlot(x - radius * .09, blobY - radius * .06, radius * (.74 - slide * .19), radius * .4, inner);
    goopBlot(x + radius * .22, blobY + radius * .10, radius * .44, radius * .24, '#853ba6');
    oval(x - radius * .37, blobY - radius * .14, radius * .19, radius * .062, '#e7ffa8');

    // Small droplets fan out from the first hit and stretch as they run.
    for (let i = 0; i < 9; i++) {
      const angle = i / 9 * twoPi + .14;
      const distance = radius * (1.1 + (i % 3) * .17) * spread;
      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance * .63 + fall * (.72 + i % 3 * .22);
      const size = (2.5 + i % 3) * scale * spread;
      if (slide > 0) line([[px,py - (3 + 24 * slide) * scale],[px,py]], i % 2 ? outer : inner, size);
      oval(px, py, size * .62, size * (.7 + slide * .8), i % 2 ? violet : green);
    }
    ctx.restore();
  }

  /** Engulf the Ranger, then drain the slime from helmet to boots. */
  function poisonCoat(scene, elapsed, kneel, lift) {
    const { x, floor, scale } = scene;
    const still = reducedMotion.matches;
    const arrival = still ? 1 : Math.min(1, elapsed / 125);
    const filling = 1 - (1 - arrival) ** 2;
    const draining = still ? 0 : Math.max(0, (elapsed - 420) / (poisonCoatDuration - 420));
    const height = (117 - 22 * kneel) * mix(.24, 1, filling) * (1 - .94 * draining) ** 1.25;
    const width = mix(24, 58, filling) + draining * 8;
    const base = 4 - lift - (1 - filling) * 29;

    ctx.save();
    ctx.translate(x, floor);
    ctx.scale(scale, scale);
    ctx.globalAlpha *= 1 - draining * .58;

    const blob = new Path2D();
    const top = base - height;
    blob.moveTo(-width * .77, base);
    blob.bezierCurveTo(-width * 1.17, base - height * .05, -width * 1.07, top + height * .52, -width * .83, top + height * .29);
    blob.bezierCurveTo(-width * .60, top + height * .07, -width * .38, top, -width * .11, top);
    blob.bezierCurveTo(width * .36, top - height * .04, width * .67, top + height * .13, width * .86, top + height * .39);
    blob.bezierCurveTo(width * 1.07, top + height * .66, width * 1.16, base - height * .08, width * .77, base);
    blob.quadraticCurveTo(0, base + height * .067, -width * .77, base);
    blob.closePath();

    const slime = ctx.createLinearGradient(-width, top, width, base);
    slime.addColorStop(0, '#b3f36bd9');
    slime.addColorStop(.42, '#72c050bc');
    slime.addColorStop(.69, '#8b4b9dc9');
    slime.addColorStop(1, '#522b67e7');
    ctx.fillStyle = slime;
    ctx.fill(blob);

    ctx.save();
    ctx.clip(blob);
    goopBlot(-width * .42, top + height * .66, width * .50, height * .17, '#53206565');
    goopBlot(width * .33, top + height * .38, width * .57, height * .19, '#d8ff8f70');
    for (let i = 0; i < 4; i++) {
      const dx = (i - 1.5) * width * .40;
      const upper = top + height * (.24 + i % 2 * .18);
      const lower = Math.min(base, upper + height * (.40 + draining * .34));
      line([[dx - 4,upper],[dx,upper + (lower-upper)*.55],[dx - 2,lower]],
        i % 2 ? '#f1ffbda8' : '#75368bb2', 4 - draining * 1.6);
    }
    ctx.restore();

    ctx.strokeStyle = '#543066';
    ctx.lineWidth = 4;
    ctx.stroke(blob);
    ctx.strokeStyle = '#d3ff95ae';
    ctx.lineWidth = 1.65;
    ctx.stroke(blob);

    if (draining > 0) {
      for (let i = 0; i < 3; i++) {
        const side = i === 1 ? 1 : -1;
        const startX = side * width * (.78 + i * .06);
        const startY = top + height * (.48 + i * .10);
        const endY = Math.min(base + 3, startY + height * draining * (1 + i * .14));
        const endX = startX - side * 4 * draining;
        const color = i % 2 ? '#a7ec69bd' : '#9349a7c5';
        line([[startX, startY], [endX, endY]], color, 3.3 - draining);
        oval(endX, endY, 2.7, 4 + draining * 2, color);
      }
    }
    ctx.restore();
  }

  /** Leave irregular, stationary silk spokes anchored to the shield face. */
  function cobwebOnShield(scene) {
    const [x, y] = scene.guardCenter;
    const { width, height } = scene.guardBox;
    const spans = [[-.43,-.34],[-.08,-.44],[.36,-.35],[.45,-.02],[.32,.37],[-.02,.41],[-.35,.32],[-.44,.05]];
    const anchors = spans.map(([u, v]) => [u * width, v * height]);
    const center = [x, y];
    for (const [dx, dy] of anchors) {
      line([center, [x + dx, y + dy]], '#330f536e', 4);
      line([center, [x + dx, y + dy]], '#f0e3ffe6', 1.9);
    }
    for (const fraction of [.27, .5, .74, .94]) {
      ctx.beginPath();
      for (let i = 0; i < anchors.length; i++) {
        const [dx, dy] = anchors[i];
        const [nextX, nextY] = anchors[(i + 1) % anchors.length];
        if (i === 0) ctx.moveTo(x + fraction * dx, y + fraction * dy);
        ctx.quadraticCurveTo(x + (dx + nextX) * fraction * .42, y + (dy + nextY) * fraction * .42,
          x + fraction * nextX, y + fraction * nextY);
      }
      ctx.strokeStyle = '#e9d9ffdc';
      ctx.lineWidth = 1.45;
      ctx.stroke();
    }
    oval(x, y, 3.6 * scene.scale, 3.6 * scene.scale, '#fff5ff');
  }

  /** Split the orb where Slash meets it and drop the two halves. */
  function splitShot(scene, { phase, progress }, elapsed) {
    const [x, y] = breakableShotPoint(scene, phase, progress);
    const scale = scene.scale;
    const radius = Math.max(13, 28 * scale) * .61;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(x + side * elapsed * 39 * scale, y + elapsed ** 2 * 51 * scale);
      ctx.rotate(side * elapsed);
      ctx.beginPath();
      ctx.arc(0, 0, radius, -Math.PI * .5, Math.PI * .5, side < 0);
      ctx.closePath();
      ctx.fillStyle = side < 0 ? '#6de7ed' : ice;
      ctx.fill();
      ctx.strokeStyle = '#effcff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Draw the visually distinct endpoint of a resolved boss move. */
  function drawImpact(scene, elapsed, { outcome, kind, detail }) {
    const p = reducedMotion.matches ? .45 : Math.min(1, elapsed / 540);
    const { floor, scale: s, boss, target, mouth } = scene;
    const block = outcome === 'block' || outcome === 'return-block';
    const [x, y] = block ? scene.guardCenter : [scene.x, floor - 55*s];
    const flight = Math.min(1, .8 + p * 1.5);

    switch (kind) {
      case 'needle': {
        const [startX, startY] = needleOrigin(scene);
        const end = outcome === 'absorb' ? y - 19 * s : y;
        const angle = Math.atan2(end - startY, x - startX);
        const start = 47 * s / Math.hypot(x - startX, end - startY);
        const travel = reducedMotion.matches ? 1 : mix(Math.min(.86, start), 1, Math.min(1, elapsed / 140));
        if (travel < 1 || (!block && outcome !== 'absorb' && (reducedMotion.matches || elapsed < 205))) {
          needleDrill(mix(startX, x, travel), mix(startY, end, travel), angle, s,
            reducedMotion.matches ? 5 : (elapsed / 6) % 12);
        } else if (outcome === 'absorb') {
          for (const sign of [-1,1]) line([[x,end],[x+sign*(5+p*23)*s,end+8*s]], ice, 3);
        } else if (block) {
          line([[x-19*s,y],[x+19*s,y]], gold, 4);
        }
        break;
      }
      case 'aftershock': {
        const wash = reducedMotion.matches ? .37 : Math.min(1, elapsed / 325);
        if (block) aftershockSplash(scene, elapsed);
        else if (wash < 1) aftershockSwell(scene, 1, detail === 'tell' ? .83 : 1.06, wash);
        break;
      }
      case 'rapid': {
        const from = target.x + (detail % 2 ? -1 : 1) * boss.width * .39;
        const bolt = [mix(from,x,flight),mix(target.y,y,flight)];
        line([[mix(from,bolt[0],.75),mix(target.y,bolt[1],.75)],bolt], gold, 6);
        if (block) scatter(x,y,p,s,[ice,gold],5);
        break;
      }
      case 'slash':
        if (!scene.bossObscured) katanaImpact(scene, elapsed, block);
        break;
      case 'counter':
        if (outcome === 'counter') {
          scatter(target.x,target.y,p,s,[ice,gold]);
        } else if (outcome === 'expire') {
          ctx.save();
          ctx.globalAlpha *= 1 - p;
          counterShield(scene, 1 - p * .24);
          ctx.restore();
        } else {
          const still = reducedMotion.matches;
          const recovery = Math.max(0, (elapsed - 125) / 255);
          const travel = still ? 1 : Math.min(1, elapsed / 90) * (1 - Math.min(1, recovery));
          if (still || recovery < 1) {
            counterPunch(scene, [x, y], travel, still ? 1 : 1 - recovery * .7);
          }
          if (block && (still || elapsed >= 90)) scatter(x, y, Math.max(.08, p - .17), s, [ice,gold], 7);
        }
        break;
      case 'shot':
        if (outcome === 'break') {
          splitShot(scene, detail, p);
        } else if (block) {
          oval(x,y,26*s,(10-p*6)*s,ice);
          scatter(x,y,p,s,[ice,'#6de7ed']);
        } else scatter(x,y,p,s*1.3,[ice,'#6de7ed']);
        break;
      case 'grab':
        if (outcome === 'struggle') {
          scatter(x,floor-(51+scene.rangerLift)*s,p,s,[ice,gold],5);
        } else if (block) {
          const contact = [scene.x + detail * 43 * s, floor - 65 * s];
          const wrist = [scene.x + detail * (64 + p * 21) * s, floor - (67 + p * 16) * s];
          grabArm(scene, detail, 1, .20, 1 - p, wrist);
          ring(...contact, (9 + p * 18) * s, (9 + p * 16) * s, ice, 2);
          scatter(...contact, p, s, [ice,gold], 6, detail);
        } else if (outcome === 'hit') {
          grabCrater(scene, elapsed);
        }
        break;
      case 'meteor':
        meteorImpact(scene, p, outcome, detail);
        break;
      case 'cocoon':
        if (outcome === 'heal') {
          if (detail === 2 && !scene.bossObscured) cues.drawTell(scene, { kind, phase: 'open', progress: p }, elapsed);
          ring(target.x,target.y,(24+p*(34+detail*16))*s,(13+p*35)*s,green,4);
        }
        else scatter(target.x,target.y,p,s*2.2,[green,'#42745d','#cdf9b4'],14);
        break;
      case 'reflect': {
        const { action, piercing } = detail;
        const returnColor = piercing ? '#ff526c' : ice;
        if (outcome === 'collect') {
          ring(target.x, target.y, (18 + p * 25) * s, (12 + p * 19) * s, returnColor, 2.5);
        } else if (action === 'beam') {
          ring(x, y, (8 + p * 20) * s, (8 + p * 15) * s, returnColor, 3.5);
        } else if (action === 'basic') {
          crescent(x, y, (26 + p * 14) * s, returnColor);
        } else {
          ring(x, y, (19 + p * 46) * s, (9 + p * 11) * s, returnColor, 5);
        }
        if (block) scatter(x, y, p, s, [ice,gold]);
        break;
      }
      case 'swap': {
        const [heartX, heartY, size] = heartPosition(scene);
        if (outcome === 'swap') heart(scene,true,true);
        else scatter(heartX,heartY,p,size/23,['#ff849e','#e8ff75'],12);
        break;
      }
      case 'steal':
        if (block) {
          line([mouth, [x, y]], ice, 3);
          for (const sign of [-1,1]) line([[x,y],[x+sign*16*s,y-9*s],[x+sign*25*s,y-17*s]], ice, 2.5);
        } else if (outcome === 'drain') {
          const bead = [mix(x,mouth[0],p),mix(floor-55*s,mouth[1],p)];
          line([[x,floor-55*s],bead], ['#ff8aa3',ice,violet,gold][detail], 6*s);
          oval(...bead,8*s,8*s,'#fff6ea');
        }
        break;
      case 'web':
        if (outcome === 'struggle') {
          const side = detail?.action === 'basic' ? 1 : detail?.action === 'guard' ? -1 : 0;
          scatter(x + side * 24*s, floor-54*s,p,s,[ice,violet],5);
        } else if (block) cobwebOnShield(scene);
        else web([x-28*s,y-32*s],[x+28*s,y-30*s],20*s,'#f1e5ff');
        break;
      case 'poison':
        if (block) poisonOnShield(scene, elapsed);
        break;
      case 'smoke':
        if (outcome === 'cut') crescent(target.x,target.y,47*s,ice,true);
        else scatter(target.x,boss.y+boss.height,p,s,[ice,'#bba0ce']);
        break;
      case 'marked':
        if (outcome === 'chip') scatter(x,floor-53*s,p,s,[violet,'#fff3ff'],4);
        else if (outcome === 'absorb') scatter(x,floor-53*s,p,s*1.3,[gold,'#fff8ce'],12);
        else ring(x,floor-53*s,(13+p*20)*s,(12+p*16)*s,violet);
        break;
      case 'confusion':
        ring(x,floor-82*s,(17+p*29)*s,(8+p*15)*s,violet);
        break;
    }
  }

  /** Draw the positive Mark count directly on the Ranger's current backplate. */
  function drawMark(count) {
    if (!count) return;
    mark(0,-54,26,1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 16px system-ui';
    ctx.strokeStyle = '#251534';
    ctx.lineWidth = 4;
    ctx.strokeText(count,0,-51);
    ctx.fillStyle = '#fff7ff';
    ctx.fillText(count,0,-51);
  }

  /** Keep restraints and confusion aligned to the character during movement. */
  function drawRangerStatus({ confusion, restraint, tugLeft, tugRight }) {
    if (confusion) {
      const a = reducedMotion.matches ? 0 : (confusion % 2000) / 2000 * twoPi;
      swirl(0,-114,11,a,violet);
      for (const angle of [a, a + Math.PI]) {
        const x = Math.cos(angle)*29;
        const y = -115 + Math.sin(angle)*7;
        line([[x-7,y],[x-2,y-3],[x+1,y+1],[x+6,y-3],[x+9,y-2]], '#ffe7aa', 2.5);
      }
    }
    if (restraint?.kind === 'web') {
      const strands = [[[-26,-49],[22,-23]],[[26,-49],[-20,-22]],[[21,-22],[-20,-4]],[[-23,-23],[20,-4]]];
      strands.slice(0, restraint.remaining).forEach((points, i) => {
        const tug = points[0][0] < 0 ? tugLeft : tugRight;
        const pulled = [[points[0][0], points[0][1] - tug * 24], points[1]];
        line(pulled, '#241735', 5);
        line(pulled, tug > .14 || i % 2 ? '#f9eaff' : '#bdc5ff', 2.5);
      });
    }
  }

  /** Paint one bubble per point of next-tick damage over the Ranger sprite. */
  function poison(scene, count, now, rise) {
    const { x, floor, scale: s } = scene;
    for (let i = 0; i < count; i++) {
      const progress = reducedMotion.matches ? (i + 1) / (count + 1) : ((now + i * 193) % 1560) / 1560;
      const px = x + (i % 3 - 1) * 22*s + Math.sin(i*3)*8*s;
      const y = floor - progress * (103 - rise * 18)*s;
      const r = (3.5 + (i % 3) * 1.7) * s;
      if (progress < .88) {
        const color = i % 2 ? violet : green;
        oval(px,y,r,r,color+'a8');
        ring(px,y,r,r,color,1.5);
      } else {
        ring(px,y,r*(1+progress*.7),r*(1+progress*.7),i%2 ? violet : green,1);
      }
    }
  }

  return { drawImpact, drawMark, drawRangerStatus, grabWind, katanaContact, poison, poisonCoat, reflectReturn };
}
