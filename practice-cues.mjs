import { breakableShotFlight } from './practice-moves.mjs?v=97';
import { createPortalArms } from './practice-portals.mjs?v=92';

// Wind-ups and active boss-side effects. All coordinates share the combat canvas.
const twoPi = Math.PI * 2;
const ice = '#c2f7ff';
const gold = '#ffe094';
const violet = '#dc9aff';
const ink = '#20152f';
const healthRed = '#ff849e';
const healthGreen = '#e8ff75';
// The standing Ranger is roughly 74 units across. The rock's silhouette spans 1.9 radii.
const meteorRadiusFactor = 3 * 74 / 1.9;
const mPoints = [[-.5,.5],[-.5,-.5],[0,.13],[.5,-.5],[.5,.5]];

/** Draw a progressively traced shape, with progress measured in segments. */
function trace(points, progress, mix) {
  const count = (points.length - 1) * Math.max(0, Math.min(1, progress));
  const whole = Math.floor(count);
  if (whole === points.length - 1) return points;
  const end = points[whole].map((value, axis) => mix(value, points[whole + 1][axis], count - whole));
  return [...points.slice(0, whole + 1), end];
}

/** Bind the Training wind-ups and shared canvas shapes. */
export function createPracticeCues(ctx, reducedMotion, { line, polygon, mix }) {
  const shadowArm = createPortalArms(ctx, { line, mix });
  /** Paint an ellipse in scene coordinates. */
  function oval(x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, twoPi);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Draw a ring with a dark outline when it would otherwise blend into the scene. */
  function ring(x, y, rx, ry, color, width = 3) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, twoPi);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /** Draw the same M at the boss and on the Ranger's backplate. */
  function mark(x, y, size, progress = 1, color = violet) {
    const points = mPoints.map(([u, v]) => [x + u * size, y + v * size]);
    const shown = trace(points, progress, mix);
    line(shown, ink, Math.max(4, size * .17));
    line(shown, color, Math.max(2, size * .095));
  }

  /** Draw a pixel-edged meteor and its progressively deeper fault lines. */
  function meteor(x, y, r, pressure = 0) {
    const rock = [[-.9,-.29],[-.63,-.8],[.2,-.97],[.82,-.52],[1,.05],[.58,.81],[-.23,.96],[-.83,.53]];
    /** Project rock coordinates to the current size. */
    const point = ([u, v]) => [x + u * r, y + v * r];
    polygon(ink, rock.map(point));
    polygon('#654753', rock.map(([u, v]) => point([u * .9, v * .9])));
    polygon('#a66b60', [[-.66,-.28],[-.53,-.65],[.19,-.82],[.52,-.52],[.21,-.11],[-.22,.12]].map(point));
    const crack = [[-.65,-.7],[-.35,-.24],[-.55,.02],[.1,.12],[.31,.55],[.7,.65]];
    if (pressure) line(trace(crack.map(point), pressure, mix), '#ffbd77', Math.max(1, r / 12));
  }

  /** Locate the hand that launches Needle. */
  function needleOrigin(scene, extension = 1) {
    const { target, boss } = scene;
    return [target.x + boss.width * mix(.32, .47, extension), target.y + boss.width * .21];
  }

  /** Draw a pointed gold drill bit with flutes winding toward the tip. */
  function needleDrill(x, y, angle, scale, spin) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const cone = new Path2D();
    cone.moveTo(0, 0);
    cone.lineTo(-51, 15);
    cone.quadraticCurveTo(-61, 0, -51, -15);
    cone.closePath();

    const metal = ctx.createLinearGradient(0, -15, 0, 15);
    metal.addColorStop(0, '#ffcb64');
    metal.addColorStop(.39, '#fff3ba');
    metal.addColorStop(.66, '#e3a443');
    metal.addColorStop(1, '#a64d31');
    ctx.fillStyle = metal;
    ctx.fill(cone);

    ctx.save();
    ctx.clip(cone);
    // Diagonal grooves narrow naturally where the cone clips them near the tip.
    for (let n = -65; n < 0; n += 12) {
      const base = n + spin;
      line([[base + 10, -16], [base + 5, 0], [base - 7, 16]], '#63303a', 3.8);
      line([[base + 12, -16], [base + 7, 0], [base - 5, 16]], '#ffca69', 1.35);
    }
    ctx.restore();

    ctx.strokeStyle = '#53273a';
    ctx.lineWidth = 2.4;
    ctx.stroke(cone);
    line([[-43, -12], [0, 0]], '#fff3ba', 1.5);
    ctx.restore();
  }

  /** Place a kite shield or opening shell plate with a readable silhouette. */
  function kite(x, y, w, h, fill, rim) {
    const points = [[x,y-h*.5],[x+w*.46,y-h*.29],[x+w*.39,y+h*.15],[x,y+h*.5],
      [x-w*.39,y+h*.15],[x-w*.46,y-h*.29]];
    polygon(fill, points);
    line([...points, points[0]], rim, 3);
    line([[x,y-h*.38],[x,y+h*.32]], rim, 1.5);
  }

  /** Draw a hypnosis swirl with a still version for reduced motion. */
  function swirl(x, y, size, angle, color) {
    const points = Array.from({ length: 54 }, (_, i) => {
      const p = i / 53;
      const a = angle + p * 16;
      return [x + Math.cos(a) * p * size, y + Math.sin(a) * p * size];
    });
    line(points, ink, Math.max(3, size * .15));
    line(points, color, Math.max(1.8, size * .075));
  }

  /** Place the Health Swap symbol over the upper face for both the tell and outcome. */
  function heartPosition(scene) {
    const { x, boss, scale } = scene;
    return [x, boss.y + boss.height * .31, Math.min(boss.width * .29, 82 * scale)];
  }

  /** Draw the heart with the two HP-bar colours exchanging halves on completion. */
  function heart(scene, split, swapped = false) {
    const [x, y, size] = heartPosition(scene);
    const primary = swapped ? healthGreen : healthRed;
    const secondary = swapped ? healthRed : healthGreen;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    const shape = new Path2D();
    shape.moveTo(0,.84);
    shape.bezierCurveTo(-.17,.62,-1,.12,-.88,-.38);
    shape.bezierCurveTo(-.76,-.91,-.23,-.93,0,-.48);
    shape.bezierCurveTo(.23,-.93,.76,-.91,.88,-.38);
    shape.bezierCurveTo(1,.12,.17,.62,0,.84);
    shape.closePath();

    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = primary;
    ctx.fillRect(-1,-1,2,2);
    if (split) {
      const seam = new Path2D();
      seam.moveTo(0,-.58);
      seam.bezierCurveTo(.78,-.2,-.72,.39,0,.9);
      ctx.strokeStyle = '#302036';
      ctx.lineWidth = .055;
      ctx.stroke(seam);
      seam.lineTo(1,1);
      seam.lineTo(1,-1);
      seam.closePath();
      ctx.fillStyle = secondary;
      ctx.fill(seam);
      oval(-.31,-.23,.09,.09,secondary);
      oval(.29,.16,.09,.09,primary);
    }
    ctx.restore();
    ctx.strokeStyle = '#2d1734';
    ctx.lineWidth = .13;
    ctx.stroke(shape);
    ctx.strokeStyle = '#ffeddc';
    ctx.lineWidth = .055;
    ctx.stroke(shape);
    ctx.restore();
  }

  /** Size the Meteor consistently during its drop, hold, and return. */
  function meteorRadius(scene) {
    return meteorRadiusFactor * scene.scale;
  }

  /** Keep the bottom of the rock against the Ranger as their knees give way. */
  function meteorHoldY(scene, progress = 0) {
    return scene.floor - (98 - 28 * progress) * scene.scale - .87 * meteorRadius(scene);
  }

  /** Push down with two portal arms or snap them back as the Meteor returns. */
  function meteorArms(scene, rockY, opening = 1, recoil = 0) {
    if (scene.bossObscured) return;
    const { x, boss, scale } = scene;
    const radius = meteorRadius(scene);
    const rootY = boss.y + boss.height * .28;
    for (const side of [-1, 1]) {
      const root = [x + side * Math.min(scene.width * .43, radius + 39 * scale), rootY];
      const tip = [x + side * radius * (.73 + .31 * recoil),
        Math.max(22 * scale, rockY - radius * .43 - recoil * 52 * scale)];
      shadowArm(root, tip, scale, opening, .42 * (1 - recoil));
    }
  }

  /** Lunge from the indicated side and curl the fingers around the Ranger. */
  function grabArm(scene, side, progress = 1, grip = 0, opening = 1, endpoint, wristFlex = 0) {
    const { x, floor, scale, boss } = scene;
    const root = [x + Math.min(scene.width * .4, boss.width * .60), floor - 122 * scale];
    const tip = endpoint ? [x + side * (endpoint[0] - x), endpoint[1]] :
      [x + mix(95, 24, progress) * scale, floor - mix(121, 71, progress) * scale];
    const towardFloor = Math.PI / 2 - Math.atan2(tip[1] - root[1], tip[0] - root[0]);
    const wristBend = Math.atan2(Math.sin(towardFloor), Math.cos(towardFloor)) * wristFlex;
    ctx.save();
    if (side < 0) {
      ctx.translate(2 * x, 0);
      ctx.scale(-1, 1);
    }
    shadowArm(root, tip, scale, opening, grip, false, wristBend);
    ctx.restore();
  }

  /** Draw a side-to-side web whose tips remain attached to the limbs. */
  function web(left, right, sag, color) {
    for (let i = 0; i < 4; i++) {
      const p = (i + 1) / 5;
      const mid = [mix(left[0], right[0], p), mix(left[1], right[1], p) + sag];
      line(i % 2 ? [left, mid] : [mid, right], color, 2);
      line([left, [mid[0], mid[1] * .6 + left[1] * .4], right], '#c3a9e688', 1.4);
    }
  }

  /** Locate a portal beside one edge of the boss sprite. */
  function portalOrigin(scene, side) {
    const { sprite, boss, scale, width } = scene;
    const edge = side < 0 ? sprite.x : sprite.x + sprite.width;
    const x = Math.max(18 * scale, Math.min(width - 18 * scale, edge + side * 10 * scale));
    return [x, boss.y + boss.height * .54];
  }

  /** Draw a gesturing arm from a rift just outside the boss sprite. */
  function portalLimb(scene, side, tip, opening = 1) {
    shadowArm(portalOrigin(scene, side), tip, scene.scale, opening, .22);
  }

  /** Keep the arm on the left and let the blade reach the Ranger from above. */
  function katanaPose(scene, raise, swing) {
    const { x, floor, scale: s } = scene;
    return {
      x: x + mix(mix(-123, -73, raise), -45, swing) * s,
      y: floor - mix(mix(170, 224, raise), 167, swing) * s,
      angle: mix(mix(-2.06, -1.10, raise), 1.17, swing),
    };
  }

  /** Paint a curved steel blade, wrapped handle, and short guard at the shadow fist. */
  function drawKatana(scene, pose, opacity, broken = false) {
    const { x, floor, scale: s } = scene;
    const origin = [x - 143 * s, floor - 174 * s];
    const fistAngle = pose.angle - .18;
    const wrist = [pose.x - 8 * Math.cos(fistAngle) * s, pose.y - 8 * Math.sin(fistAngle) * s];
    const armAngle = Math.atan2(wrist[1] - origin[1], wrist[0] - origin[0]);
    const flex = fistAngle - armAngle;

    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    ctx.scale(s, s);
    line([[-26, 0], [15, 0]], '#161124', 11);
    line([[-26, 0], [14, 0]], '#8954a3', 7);
    for (const grip of [-23, -15, -7, 1]) line([[grip, -3], [grip + 5, 3]], '#e8b8f2', 1.8);
    line([[12, -9], [12, 9]], '#24172b', 7);
    line([[12, -8], [12, 8]], gold, 3.5);

    if (broken) {
      polygon('#91b5d7', [[17, -4], [31, -4], [27, 0], [30, 4], [17, 4]]);
      line([[27, 0], [30, 4]], '#d0edff', 1.8);
    } else {
      ctx.beginPath();
      ctx.moveTo(17, -4);
      ctx.quadraticCurveTo(78, -8, 116, 0);
      ctx.quadraticCurveTo(97, 7, 17, 4);
      ctx.closePath();
      ctx.fillStyle = '#91b5d7';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#201a37';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, 2);
      ctx.quadraticCurveTo(80, 4, 113, 0);
      ctx.strokeStyle = '#e9faff';
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }
    ctx.restore();

    shadowArm(origin, wrist, s, 1, 0, true, Math.atan2(Math.sin(flex), Math.cos(flex)));
    ctx.restore();
  }

  /** Raise the blade, briefly hold it high, then bring its edge down into contact. */
  function katanaTell(scene, progress) {
    const still = reducedMotion.matches;
    const raise = still ? 1 : 1 - (1 - Math.min(1, progress / .50)) ** 2;
    const swing = still ? 0 : (Math.max(0, progress - .77) / .23) ** 1.7;
    const opacity = still ? 1 : Math.min(1, progress * 5);
    if (swing > .02) {
      const from = katanaPose(scene, 1, Math.max(0, swing - .13));
      const to = katanaPose(scene, 1, swing);
      const point = (pose, reach) => [pose.x + Math.cos(pose.angle) * reach * scene.scale,
        pose.y + Math.sin(pose.angle) * reach * scene.scale];
      polygon('#8cdcff50', [point(from, 38), point(from, 113), point(to, 116), point(to, 44)]);
    }
    drawKatana(scene, katanaPose(scene, raise, swing), opacity);
  }

  /** Pull the sword back, leaving just a jagged stump after a block. */
  function katanaImpact(scene, elapsed, block) {
    const still = reducedMotion.matches;
    const recovery = still ? 0 : Math.max(0, (elapsed - 95) / 260);
    if (recovery >= 1) return;
    const settle = still ? 0 : Math.min(1, elapsed / 95);
    const pose = katanaPose(scene, 1 - recovery, 1 - recovery);
    pose.angle += block ? -.30 * settle * (1 - recovery) : .18 * settle * (1 - recovery);
    drawKatana(scene, pose, 1 - recovery, block);
  }

  /** Break the blade along its contact pose and throw the shards out from the guard. */
  function katanaShards(scene, elapsed) {
    if (elapsed >= 370) return;
    const p = reducedMotion.matches ? .28 : elapsed / 370;
    const { scale: s } = scene;
    const blade = katanaPose(scene, 1, 1);
    const cos = Math.cos(blade.angle);
    const sin = Math.sin(blade.angle);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (1 - p) * 2.1);
    for (let i = 0; i < 7; i++) {
      const reach = 34 + i * 12;
      const side = i % 2 === 0 ? 1 : -1;
      const x = blade.x + (cos * reach + side * (8 + p * (34 + i * 7))) * s;
      const y = blade.y + (sin * reach - p * (29 + i * 6) + p ** 2 * 76) * s;
      const length = 6.5 - i * .45;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(blade.angle + side * (.24 + p * 3.1));
      ctx.scale(s, s);
      polygon('#5d779d', [[-length, -3], [length, -2], [length - 3, 4], [-length + 2, 3]]);
      polygon('#d0edff', [[-length, -3], [length, -2], [0, 1], [-length + 2, 3]]);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Build a foaming swell in perspective, then let it spread into a low wash. */
  function aftershockSwell(scene, travel, strength, wash = 0) {
    const { x, floor, scale: s, boss, width } = scene;
    const source = Math.min(boss.y + boss.height, floor - 74 * s);
    const y = mix(source, floor - 6 * s, travel);
    const breadth = Math.min(width * .43, mix(89, 164, travel) * s * (1 + wash * .30));
    const height = mix(21, 68, travel) * s * strength * (1 - wash * .85);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, strength * 1.55) * (1 - wash) ** 1.35;
    oval(x, y, breadth, mix(5, 12, travel) * s, '#21548185');

    ctx.translate(x, y);
    ctx.scale(breadth, height);
    ctx.beginPath();
    ctx.moveTo(-1, .07);
    ctx.bezierCurveTo(-.84, -.25, -.69, -.20, -.53, -.52);
    ctx.bezierCurveTo(-.43, -.83, -.21, -.82, -.12, -.62);
    ctx.bezierCurveTo(.01, -.68, .03, -1.03, .25, -1.04);
    ctx.bezierCurveTo(.41, -1.10, .56, -.94, .52, -.78);
    ctx.bezierCurveTo(.66, -.68, .78, -.39, 1, .07);
    ctx.quadraticCurveTo(.36, .43, -.19, .31);
    ctx.quadraticCurveTo(-.68, .35, -1, .07);
    ctx.fillStyle = '#24658b';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-.91, .04);
    ctx.bezierCurveTo(-.70, -.11, -.67, -.31, -.48, -.46);
    ctx.bezierCurveTo(-.35, -.57, -.25, -.65, -.14, -.39);
    ctx.bezierCurveTo(.02, -.37, .10, -.85, .29, -.86);
    ctx.bezierCurveTo(.45, -.89, .37, -.53, .55, -.55);
    ctx.bezierCurveTo(.75, -.45, .79, -.07, .94, .08);
    ctx.quadraticCurveTo(.26, .19, -.33, .18);
    ctx.closePath();
    const face = ctx.createLinearGradient(0, -.92, 0, .28);
    face.addColorStop(0, '#63d4e6');
    face.addColorStop(.55, '#3296b5');
    face.addColorStop(1, '#1d5c89');
    ctx.fillStyle = face;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(.19, -.53);
    ctx.bezierCurveTo(.32, -.86, .50, -.86, .53, -.66);
    ctx.bezierCurveTo(.40, -.76, .31, -.62, .35, -.53);
    ctx.bezierCurveTo(.38, -.46, .49, -.48, .54, -.44);
    ctx.bezierCurveTo(.39, -.38, .24, -.40, .19, -.53);
    ctx.fillStyle = '#205b87';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-.58, -.47);
    ctx.bezierCurveTo(-.45, -.76, -.23, -.88, -.12, -.60);
    ctx.bezierCurveTo(-.23, -.67, -.30, -.44, -.39, -.49);
    ctx.quadraticCurveTo(-.48, -.54, -.58, -.47);
    ctx.moveTo(-.06, -.54);
    ctx.bezierCurveTo(.02, -.66, .08, -1.07, .27, -1.07);
    ctx.bezierCurveTo(.41, -1.11, .53, -.98, .54, -.80);
    ctx.bezierCurveTo(.43, -.99, .39, -.76, .31, -.82);
    ctx.bezierCurveTo(.18, -.89, .12, -.52, -.06, -.54);
    ctx.fillStyle = '#c8f8ff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha *= Math.min(1, strength * 1.55) * (1 - wash);
    for (const [across, up, size] of [[-.60, .56, 2], [-.42, .91, 2.8], [-.23, .78, 1.5],
      [.11, .91, 1.8], [.23, 1.22, 2.9], [.37, 1.20, 2], [.59, .81, 2.5], [.72, .55, 1.5]]) {
      const dx = across * breadth * (1 + wash * .24);
      const dy = up * height + wash * 12 * s;
      oval(x + dx, y - dy, size * s, size * .58 * s, '#a6eaff');
    }
    ctx.restore();
  }

  /** Pull back a closed fist, then drive its knuckles to the contact point. */
  function counterPunch(scene, contact, extension, opening = 1) {
    const { scale } = scene;
    const [x, y] = portalOrigin(scene, -1);
    const cocked = [x + 19 * scale, y + 21 * scale];
    const dx = contact[0] - x;
    const dy = contact[1] - y;
    const reach = Math.max(1, Math.hypot(dx, dy));
    const wrist = [contact[0] - dx / reach * 27 * scale, contact[1] - dy / reach * 27 * scale];
    const tip = [mix(cocked[0], wrist[0], extension), mix(cocked[1], wrist[1], extension)];
    shadowArm([x, y], tip, scale, opening, 0, true);
  }

  /** Project the shot's path with matching speeds at the shield plane. */
  function breakableShotPoint(scene, phase, progress) {
    const from = [scene.target.x, Math.max(61, scene.boss.y - 11 * scene.scale)];
    const shield = scene.guardCenter;
    const ranger = [scene.x, scene.floor - 55 * scene.scale];
    const firstSpeed = Math.hypot(shield[0] - from[0], shield[1] - from[1]) / breakableShotFlight.flight;
    const lastSpeed = Math.hypot(ranger[0] - shield[0], ranger[1] - shield[1]) / breakableShotFlight.approach;
    // Match the two slopes at the shield even when the canvas changes proportions.
    const finalLeg = phase === 'approach';
    const speed = finalLeg ? lastSpeed : firstSpeed;
    const adjustment = speed ? 1 - Math.min(firstSpeed, lastSpeed) / speed : 0;
    const position = progress + (finalLeg ? -1 : 1) * adjustment * progress * (1 - progress);
    const start = finalLeg ? shield : from;
    const end = finalLeg ? ranger : shield;
    return [mix(start[0], end[0], position), mix(start[1], end[1], position)];
  }

  /** Draw the amber shield at a chosen scale for its entrance and exit. */
  function counterShield(scene, scale) {
    const { target, boss } = scene;
    kite(target.x, target.y + 14 * scene.scale, boss.width * .47 * scale,
      boss.height * .53 * scale, '#6b3d26da', gold);
  }

  /** Draw the local tell and change pose at distinct gameplay beats. */
  function drawTell(scene, cue, now) {
    if (!cue) return;
    const { kind, phase, side = 1 } = cue;
    const p = cue.progress;
    const still = reducedMotion.matches;
    const { x, floor, scale: s, boss, target } = scene;
    const center = target.x;
    const y = target.y;
    const w = boss.width;
    const front = boss.y + boss.height;
    const r = Math.max(13, 28 * s);
    const lift = phase === 'tell' && !still ? Math.min(1, p * 6) : 1;
    const lifted = [center - w * .52, mix(y + 16*s, boss.y + boss.height * .18, lift)];
    const raised = [center + w * .52, lifted[1]];
    const chest = [center, y + w * .12];

    switch (kind) {
      case 'needle': {
        const hand = needleOrigin(scene, lift);
        portalLimb(scene, 1, hand, lift);
        if (lift > .24) {
          const angle = Math.atan2(floor - 55 * s - hand[1], x - hand[0]);
          const size = s * mix(.6, 1, lift);
          const reach = 47 * size;
          needleDrill(hand[0] + Math.cos(angle) * reach, hand[1] + Math.sin(angle) * reach,
            angle, size, still ? 5 : (now / 12) % 12);
        }
        break;
      }
      case 'aftershock': {
        if (phase === 'tell') {
          const slam = still ? 0 : Math.min(1, Math.max(0, (p - .52) / .17)) ** 1.6;
          for (const [side, hand] of [[-1, lifted], [1, raised]]) {
            portalLimb(scene, side, [hand[0], mix(hand[1], front - 7 * s, slam)], lift);
          }
        } else {
          portalLimb(scene, -1, [lifted[0], front - 7 * s]);
          portalLimb(scene, 1, [raised[0], front - 7 * s]);
        }
        const first = phase === 'tell';
        const gatherAt = first ? .53 : .18;
        const rollAt = first ? .69 : .57;
        const fill = still ? 1 : Math.min(1, Math.max(0, (p - gatherAt) / (rollAt - gatherAt)));
        const travel = still ? .46 : (Math.max(0, p - rollAt) / (1 - rollAt)) ** 1.13;
        if (fill > 0) aftershockSwell(scene, travel, fill * (first ? .83 : 1.06));
        break;
      }
      case 'rapid':
        portalLimb(scene, -1, [lifted[0], y + 12 * s], lift);
        portalLimb(scene, 1, [raised[0], y + 12 * s], lift);
        for (let i = 0; i < (cue.remaining ?? 3); i++) {
          const px = center + (i - 1) * 14 * s;
          line([[px, y + 14*s],[px, y+26*s]], gold, 5 * s);
        }
        break;
      case 'slash':
        katanaTell(scene, p);
        break;
      case 'counter':
        if (phase === 'tell') {
          // Grow from a visible outline and hold the finished shield for the stance.
          const growth = still ? 1 : Math.min(1, p / .20);
          const scale = mix(.19, 1, 1 - (1 - growth) ** 2);
          counterShield(scene, scale);
        } else {
          counterPunch(scene, [x, floor - 55 * s], 0, still ? 1 : Math.min(1, p * 5));
        }
        break;
      case 'shot': {
        const launching = phase === 'flight' || phase === 'approach';
        const orb = breakableShotPoint(scene, phase, launching ? p : 0);
        const size = r * (launching ? .61 : .22 + p * .39);
        if (!launching) {
          for (const side of [-1, 1]) {
            portalLimb(scene, side, [orb[0] + side * (size + 17*s), orb[1] + 8*s], lift);
          }
        }
        oval(...orb,size,size,ink);
        for (let i = 0; i < 4; i++) {
          const angle = i * Math.PI / 2 + (still ? 0 : (p + (phase === 'approach' ? 1 : 0)) * 1.4);
          oval(orb[0]+Math.cos(angle)*size*.49,orb[1]+Math.sin(angle)*size*.49,size*.42,size*.42,i%2 ? '#6de7ed' : ice);
        }
        break;
      }
      case 'grab': {
        const held = phase === 'held';
        if (phase === 'throw') {
          const release = still ? .34 : p;
          const flick = Math.min(1, release / .24);
          const recoil = Math.max(0, (release - .36) / .64);
          const tip = [x + side * mix(24, 79, recoil) * s, floor - ((still ? 94 : 156) - 27 * flick) * s];
          if (recoil < .9) grabArm(scene, side, 1, (1 - flick) * (.32 + scene.grabRemaining * .22),
            1 - recoil, tip, flick * (1 - recoil * .65));
        } else if (held) {
          const tip = [x + side * 24 * s, floor - (48 + scene.rangerLift) * s];
          grabArm(scene, side, 1, .32 + scene.grabRemaining * .22, 1, tip);
        } else {
          const sweep = still ? .22 : Math.max(0, (p - .63) / .37);
          grabArm(scene, side, sweep, sweep * .45, still ? 1 : Math.min(1, p * 4));
          const start = x + side * 43 * s;
          line([[start-side*10*s,floor-81*s],[start,floor-81*s],[start,floor-49*s],[start-side*10*s,floor-49*s]], gold, 3);
        }
        break;
      }
      case 'meteor': {
        const radius = meteorRadius(scene);
        if (phase !== 'held') {
          const shadow = phase === 'catch' ? 1 : .25 + p * .75;
          oval(x, floor - 5 * s, radius * shadow, 15 * s * shadow, '#0b0915d8');
        }
        if (phase === 'tell') {
          const opening = still ? 1 : Math.min(1, p * 4);
          meteorArms(scene, boss.y + 28 * s, opening);
        } else {
          const rockY = phase === 'catch' ? mix(-radius * .95, meteorHoldY(scene), still ? .88 : p) : meteorHoldY(scene, p);
          meteorArms(scene, rockY);
          meteor(x, rockY, radius, phase === 'held' ? p : 0);
        }
        break;
      }
      case 'cocoon': {
        const close = phase === 'healing' ? 1 : phase === 'open' ? 1 - p : p;
        const shellW = w * .68;
        for (const sign of [-1, 1]) {
          const dx = sign * (1 - close) * w * .46;
          kite(center + sign * shellW * .18 + dx, y, shellW*.7, boss.height*.73, '#395b49ed', '#a1e79c');
        }
        break;
      }
      case 'swap':
        heart(scene, p >= .39);
        break;
      case 'steal':
      case 'poison': {
        const [mx,my] = scene.mouth;
        const suction = kind === 'steal';
        const breath = suction ? p : (p * 3) % 1;
        oval(mx,my,10*s + breath*5*s,5*s+breath*5*s,'#191224');
        for (let i = 0; i < 5; i++) {
          const a = still ? i / 5 : (1 - breath + i / 5) % 1;
          const dx = (i - 2) * (suction ? 14 : 9) * s;
          const start = [mix(mx, x+dx, a), my + a * (suction ? 79 : 35) * s];
          line([start, [start[0] + dx*.2, start[1]+10*s]], suction ? ice : '#d4ec9d', 2);
        }
        break;
      }
      case 'confusion':
        oval(...chest,r*1.22,r*1.22,'#231630e8');
        swirl(...chest,r,still ? 0 : p*p*25, p > .92 ? '#fff1ff' : violet);
        break;
      case 'smoke':
        if (p < 1) smoke(scene, p * 3.8, now);
        break;
      case 'web': {
        const reach = w * .5 * (still ? .72 : p);
        const left = [chest[0]-reach, chest[1]];
        const right = [chest[0]+reach, chest[1]];
        portalLimb(scene, -1, left, lift);
        portalLimb(scene, 1, right, lift);
        web(left, right, reach*.5, '#e4d7ff');
        break;
      }
      case 'rotation':
        if (phase === 'tell') {
          const angle = (still ? .9 : .3 + p * 2.25) * side;
          const dx = Math.cos(angle) * w * .65;
          const dy = Math.sin(angle) * w * .42;
          portalLimb(scene, -1, [center-dx,y-dy], lift);
          portalLimb(scene, 1, [center+dx,y+dy], lift);
          ctx.beginPath();
          ctx.arc(center,y,w*.49,angle-.9,angle+.9);
          ctx.strokeStyle = gold;
          ctx.lineWidth = 4;
          ctx.stroke();
        }
        break;
      case 'marked': {
        const size = r * 2.1;
        const v = y + w*.04;
        const left = trace(mPoints.slice(0,3).map(([u,j]) => [center+u*size,v+j*size]), p*1.16, mix).at(-1);
        const right = [center * 2 - left[0], left[1]];
        portalLimb(scene,-1,left,lift);
        portalLimb(scene,1,right,lift);
        const progress = Math.min(1,p*1.16);
        const color = p > .91 ? '#fff5ff' : violet;
        const point = ([u, j]) => [center+u*size,v+j*size];
        line(trace(mPoints.slice(0,3).map(point), progress, mix), ink, size*.17);
        line(trace(mPoints.slice(0,3).map(point), progress, mix), color, size*.095);
        const half = trace(mPoints.slice(2).reverse().map(point), progress, mix);
        line(half, ink, size*.17);
        line(half, color, size*.095);
        break;
      }
    }
  }

  /** Layer rolling opaque smoke over the boss before released attacks are drawn. */
  function smoke(scene, layers, now) {
    const { boss: b, sprite } = scene;
    if (layers >= 3.99) {
      ctx.fillStyle = '#342a43';
      ctx.beginPath();
      ctx.roundRect(sprite.x - 9, sprite.y - 8, sprite.width + 18, sprite.height + 16, 27);
      ctx.fill();
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, .22 + layers * .2);
    for (let i = 0; i < 20; i++) {
      const row = i % 4;
      const col = Math.floor(i / 4);
      const drift = reducedMotion.matches ? 0 : Math.sin(now / 610 + i * 2) * 8;
      if (layers < 3.95 && col < (4 - layers) * .77) continue;
      const shade = ['#342a43','#503d5b','#695271','#46364f'][(i * 3 + col) % 4];
      oval(b.x + col*b.width*.25 + drift + Math.sin(i*2.3)*17, b.y + row*b.height*.28 + Math.cos(i*3)*15,
        Math.max(12, sprite.width*(.16 + i%5*.028)), Math.max(12, b.height*(.16 + i%4*.034)), shade);
    }
    ctx.restore();
  }

  return { oval, ring, mark, needleOrigin, needleDrill, meteor, meteorRadius, meteorHoldY, meteorArms, grabArm, kite,
    swirl, heart, heartPosition, web, portalLimb, counterPunch, counterShield, katanaImpact, katanaShards, breakableShotPoint,
    aftershockSwell, drawTell, smoke };
}
