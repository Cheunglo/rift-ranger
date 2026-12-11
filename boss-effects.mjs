// Draws boss attack effects around the body's eye and mouth anchors.
const shieldShatterDuration = 460;
export const bossEffectDurations = {
  laser: 360, flame: 650, shout: 540, 'guard-break': shieldShatterDuration, 'guard-fatigue': shieldShatterDuration,
};

/** Bind the canvas primitives used by the boss tells and impact effects. */
export function createBossEffects(ctx, reducedMotion, { line, polygon, mix }) {
  /** Draw air converging on the mouth during the shout wind-up. */
  function inhaleAir(scene, progress) {
    const [x, y] = scene.mouth;
    const reach = Math.max(38, scene.boss.width * .52);
    const still = reducedMotion.matches;
    ctx.fillStyle = '#161326';
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + progress * 5, 3 + progress * 5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 12; i++) {
      const angle = Math.PI * 2 * i / 12;
      const travel = still ? .4 : (progress * 1.6 + i * .137) % 1;
      const radius = 14 + reach * (1 - travel);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle) * .68;
      line([[x + dx * radius, y + dy * radius], [x + dx * (radius + 13), y + dy * (radius + 13)]], '#c1f2ffb8', 2);
    }
  }

  /** Expand the shout ring and mark a successful gold Aura absorption. */
  function shoutWave(scene, elapsed, absorbed) {
    const [x, y] = scene.mouth;
    const progress = reducedMotion.matches ? .7 : Math.min(1, elapsed / 420);
    const radius = 20 + progress * Math.hypot(scene.width * .55, scene.floor - y);
    ctx.strokeStyle = '#d6f7ff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, radius, -.15, Math.PI + .15);
    ctx.stroke();
    ctx.strokeStyle = '#72c6ee90';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(5, radius - 12), -.15, Math.PI + .15);
    ctx.stroke();
    if (absorbed && progress >= .5) {
      ctx.strokeStyle = '#ffe477';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(scene.x, scene.floor - 42 * scene.scale, 40 * scene.scale, 51 * scene.scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** Flatten a blocked beam into a little fan of light across the glass. */
  function laserFan(scene, x, y, angle, elapsed) {
    const { guardBox: box, scale } = scene;
    const spread = reducedMotion.matches ? 1 : Math.min(1, .42 + elapsed / 120);
    const radius = 29 * scale * spread;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1, .54);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, '#fff2e9db');
    glow.addColorStop(.36, '#ff7386a6');
    glow.addColorStop(1, '#ff516400');
    ctx.fillStyle = glow;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    for (const side of [-1, 1]) {
      line([[0, 0], [side * radius * .47, -radius * .09], [side * radius * .89, -radius * .24]], '#ffd4d878', 1.8);
      line([[0, 0], [side * radius * .42, radius * .17], [side * radius * .74, radius * .47]], '#ff8d9a68', 1.3);
    }
    ctx.restore();
  }

  /** Draw a paired eye shot ending at the shield or Ranger. */
  function lasers(scene, blocked, elapsed) {
    scene.eyes.forEach(([x, y], i) => {
      const side = i ? 1 : -1;
      const [center, contactY] = scene.guardCenter;
      const endX = blocked ? center + side * scene.guardBox.width * .17 : scene.x + side * 8;
      const endY = blocked ? contactY : scene.floor - 62 * scene.scale;
      line([[x, y], [endX, endY]], '#ff204e8e', 14);
      line([[x, y], [endX, endY]], '#ff3559', 7);
      line([[x, y], [endX, endY]], '#fff0eb', 2);
      if (blocked) laserFan(scene, endX, endY, side * .28, elapsed);
    });
  }

  /** Scale the flame orb around the mouth using the active charge phase. */
  function fireball(scene, flame) {
    const [x, y] = scene.mouth;
    const radius = mix(6, 22, flame.charge) * scene.scale;
    const glow = ctx.createRadialGradient(x, y, radius * .2, x, y, radius * 2.3);
    glow.addColorStop(0, flame.color);
    glow.addColorStop(.4, (flame.halo ?? flame.color) + 'd0');
    glow.addColorStop(1, (flame.halo ?? flame.color) + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius * 2.3, y - radius * 2.3, radius * 4.6, radius * 4.6);
    ctx.fillStyle = flame.color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Scatter shield fragments outward from the center of the impact. */
  function shatteredShield(scene, elapsed) {
    const progress = reducedMotion.matches ? .35 : elapsed / shieldShatterDuration;
    const { width, height } = scene.guardBox;
    const [center, impactY] = scene.guardCenter;
    for (let i = 0; i < 12; i++) {
      const offset = (i % 6 - 2.5) / 2.5;
      const shardX = center + offset * width * (.32 + progress * .42);
      const shardY = impactY + (i % 2 ? -1 : 1) * height * (.06 + progress * .24) + progress * (i * 11 % 60 - 18);
      const size = (5 + i % 4 * 2) * scene.scale;
      polygon(i % 2 ? '#89ebff' : '#defaff', [[shardX - size,shardY - size],
        [shardX + size,shardY - size * .4],[shardX - size * .3,shardY + size * 1.5]]);
    }
  }

  /** Fan out a flame jet from the mouth to the shield or Ranger. */
  function flamethrower(scene, elapsed, blocked) {
    const [x, y] = scene.mouth;
    const endX = scene.x;
    const endY = blocked ? scene.guardBox.y + 3 * scene.scale : scene.floor - 30 * scene.scale;
    const dx = endX - x;
    const dy = endY - y;
    const still = reducedMotion.matches;
    const reach = still ? 1 : Math.min(1, elapsed / 130);
    const distance = Math.hypot(dx, dy);
    const length = distance * reach;
    ctx.save();
    if (blocked) {
      ctx.beginPath();
      ctx.rect(0, 0, scene.width, Math.max(0, endY + 2 * scene.scale));
      ctx.clip();
    }
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(-dx, dy));
    ctx.scale(scene.scale * Math.min(1, Math.max(.50, distance / (72 * scene.scale))), 1);
    // The jet fans out from the mouth. Its bright center stays attached to the sprite.
    for (const side of [-1, 1]) {
      const sway = still ? 0 : Math.sin(elapsed / 42 + side) * 9;
      polygon('#ff5729b0', [[0,0],[side * 11,length * .19],[side * (24 + sway),length * .39],
        [side * 19,length * .34],[side * 42,length * .65],[side * 34,length * .62],
        [side * (60 + sway),length],[side * 17,length * .82],[0,length]]);
      polygon('#ffbb32ed', [[0,0],[side * 8,length * .28],[side * 22,length * .51],
        [side * 16,length * .44],[side * (37 + sway),length * .9],[side * 12,length * .68],[0,length * .98]]);
    }
    polygon('#fff4c3', [[-5,0],[5,0],[13,length * .42],[0,length * .73],[-14,length * .44]]);
    polygon('#80c9ff', [[-10,0],[10,0],[0,length * .28]]);
    if (!still) {
      for (let i = 0; i < 14; i++) {
        const drift = ((elapsed + i * 31) % 230) / 230;
        const side = i % 2 ? 1 : -1;
        const sparkX = side * (10 + (i * 17) % 55) * drift;
        const sparkY = length * drift;
        ctx.fillStyle = i % 3 ? '#ff853e' : '#fff4ae';
        ctx.fillRect(sparkX, sparkY, 2 + i % 3, 3);
      }
    }
    ctx.restore();
  }

  /** Roll stopped flames down the outside edges while the glass protects the center. */
  function flameSpill(scene, elapsed) {
    const { guardBox: box, scale: s } = scene;
    const still = reducedMotion.matches;
    const arrival = still ? 1 : Math.min(1, Math.max(0, (elapsed - 85) / 180));
    if (!arrival) return;
    ctx.save();
    ctx.globalAlpha *= arrival * Math.min(1, (bossEffectDurations.flame - elapsed) / 140);
    line([[box.x - 4 * s, box.y], [scene.x, box.y - 5 * s], [box.x + box.width + 4 * s, box.y]], '#ffbf64b0', 4 * s);
    for (const side of [-1, 1]) {
      const edge = side < 0 ? box.x : box.x + box.width;
      const flicker = still ? 0 : Math.sin(elapsed / 42 + side) * 5;
      ctx.save();
      ctx.translate(edge, box.y);
      ctx.scale(side * s, s);
      ctx.beginPath();
      ctx.rect(0, -16, 76, box.height / s + 16);
      ctx.clip();
      polygon('#ff5729b0', [[0,-6],[16,-13],[38,-5],[51+flicker,18],[38,12],[55,42],
        [32,29],[34,63*arrival],[17,46*arrival],[10,65*arrival],[3,28],[0,16]]);
      polygon('#ffbc4de6', [[0,-3],[16,-6],[29,3],[35+flicker,19],[23,13],[30,43*arrival],
        [16,29*arrival],[11,44*arrival],[4,23],[0,10]]);
      polygon('#fff1b4', [[0,-1],[12,-3],[19,4],[16,19*arrival],[8,12],[4,22*arrival],[0,8]]);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Dispatch a timed boss impact effect from its recorded kind and outcome. */
  function drawEffect(scene, elapsed, { kind, strength }) {
    if (kind === 'shout') shoutWave(scene, elapsed, strength);
    else if (kind === 'flame') flamethrower(scene, elapsed, strength);
    else if (kind === 'guard-break' || kind === 'guard-fatigue') {
      if (kind === 'guard-break' && elapsed < bossEffectDurations.laser) lasers(scene, true, elapsed);
      shatteredShield(scene, elapsed);
    } else if (kind === 'laser') lasers(scene, strength, elapsed);
  }

  return { fireball, inhaleAir, drawEffect, flameSpill };
}
