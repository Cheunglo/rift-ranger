import { createPracticeCues } from './practice-cues.mjs?v=104';
import { createPracticeEffects, grabImpactDuration, poisonCoatDuration, poisonShieldDuration } from './practice-effects.mjs?v=104';
import { grabLift, grabTiming } from './practice-moves.mjs?v=99';
import { bossEffectDurations, createBossEffects } from './boss-effects.mjs?v=90';

const grabThrowTilt = [0, .33, .94, 1.84, 1.54];
const grabThrowJoints = {
  head: [0, -.55, .32, .48, -.24],
  leadingArm: [[0, 0], [-.90, -.59], [-1.08, .88], [-.26, .96], [.05, -.10]],
  trailingArm: [[0, 0], [.46, -.81], [1.05, .67], [.79, -.92], [-.10, .20]],
  leadingLeg: [[0, 0], [-.38, .69], [.58, -.86], [-.51, .74], [-.12, .32]],
  trailingLeg: [[0, 0], [.24, -.72], [.52, -.42], [-.34, .85], [.12, -.15]],
};
const torsoOutline = [[-21,-70],[21,-70],[25,-60],[19,-33],[13,-27],[-13,-27],[-19,-33],[-25,-60]];
const helmetOutline = [[-17,-86],[-11,-94],[11,-94],[17,-86],[16,-74],[10,-68],[-10,-68],[-16,-74]];

// Canvas coordinates are CSS pixels. The boss anchors follow its existing sprite.
/** Create the arena renderer and its per-round animation state. */
export function combatArt(canvas, beast, reducedMotion) {
  const ctx = canvas.getContext('2d');
  const effects = [];
  let leftLift = 0;
  let rightLift = 0;
  let kneel = 0;
  let previousTime;
  const duration = { basic: 480, power: 780, heal: 850, practice: 540, ...bossEffectDurations };
  const auraColors = ['#b7adc8', '#68dfff', '#ce8cff', '#ffe477'];
  const eyeColors = { green: '#69ff77', yellow: '#ffe663', red: '#ff243c' };
  /** Interpolate between two coordinates or pose values. */
  const mix = (from, to, amount) => from + (to - from) * amount;

  /** Fill a closed shape in the active canvas coordinate space. */
  function polygon(color, points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }

  /** Stroke a connected path with rounded joins and ends. */
  function line(points, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }

  const primitives = { line, polygon, mix };
  const bossEffects = createBossEffects(ctx, reducedMotion, primitives);
  const cues = createPracticeCues(ctx, reducedMotion, primitives);
  const practiceEffects = createPracticeEffects(ctx, reducedMotion, primitives, cues);
  const silver = document.createElement('canvas');
  const redRim = document.createElement('canvas');
  let coatingReady = false;

  /** Create a reusable white mask which follows the painted body's silhouette. */
  function prepareCoating() {
    for (const [canvas, color] of [[silver, '#d6f4ff'], [redRim, '#ff435d']]) {
      canvas.width = beast.width;
      canvas.height = beast.height;
      const mask = canvas.getContext('2d');
      mask.drawImage(beast, 0, 0);
      mask.globalCompositeOperation = 'source-in';
      mask.fillStyle = color;
      mask.fillRect(0, 0, canvas.width, canvas.height);
    }
    coatingReady = true;
  }

  /** Paint the original sprite with its own silhouette and Reflect coating. */
  function paintCompositedBoss(scene, cue) {
    const { x, y, width, height } = scene.sprite;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (beast.hasAttribute('data-impact')) ctx.filter = 'brightness(1.7)';
    ctx.drawImage(beast, x, y, width, height);
    ctx.filter = 'none';
    if (cue?.kind === 'reflect') {
      const active = cue.phase === 'active';
      const coverage = active ? 1 : cue.phase === 'drain' ? Math.max(0, 1 - cue.progress * 530 / 300) : cue.progress;
      if (coverage) {
        if (!coatingReady) prepareCoating();
        if (active) {
          const rim = cue.piercing ? redRim : silver;
          const thickness = cue.piercing ? 4 : 2;
          for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            ctx.drawImage(rim, x + dx * thickness, y + dy * thickness, width, height);
          }
          ctx.drawImage(beast, x, y, width, height);
        }
        ctx.beginPath();
        ctx.rect(x-1, y+height*(1-coverage), width+2, height*coverage);
        ctx.clip();
        ctx.globalAlpha = .60;
        ctx.drawImage(silver, x, y, width, height);
        if (!active) {
          ctx.beginPath();
          ctx.rect(x, y + height * (1 - coverage), width, 6);
          ctx.clip();
          ctx.globalAlpha = .45;
          ctx.drawImage(silver, x, y, width, height);
        }
      }
    }
    ctx.restore();
  }

  /** Rotate the artwork around both fighters, scaling sideways scenes to fit. */
  function rotateFight(scene, degrees) {
    if (degrees % 360 === 0) return;
    const angle = degrees * Math.PI / 180;
    const cx = scene.x;
    const cy = (scene.sprite.y - 16 + scene.floor) / 2;
    const w = Math.max(scene.sprite.width + 56, scene.boss.width * 1.65, 125);
    const h = scene.floor - scene.sprite.y + 56;
    const dx = Math.abs(Math.cos(angle));
    const dy = Math.abs(Math.sin(angle));
    const scale = Math.min(1, (scene.width - 18) / (w*dx+h*dy), (scene.height - 16) / (w*dy+h*dx));
    ctx.translate(cx, scene.height * .5);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }

  /** Compute shoulder, elbow, and hand coordinates for an arm lift. */
  function arm(side, lift) {
    // Side is -1 for the player's left and +1 for right on the rear-facing ranger.
    return [[side * 19, -62], [side * mix(28, 32, lift), mix(-44, -59, lift)],
      [side * mix(25, 38, lift), mix(-25, -88, lift)]];
  }

  const restArm = arm(1, 0);
  const armLengths = restArm.slice(1).map(([x, y], index) =>
    Math.hypot(x - restArm[index][0], y - restArm[index][1]));

  /** Ease into and out of an animation beat within a larger motion. */
  function easeBetween(progress, start, end) {
    const amount = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return amount * amount * (3 - 2 * amount);
  }

  /** Sample a throw keyframe interval. Each joint can use a different clock. */
  function throwBeat(progress) {
    const frame = progress * (grabThrowTilt.length - 1);
    const index = Math.min(grabThrowTilt.length - 2, Math.floor(frame));
    return [index, frame - index];
  }

  /** Let the limbs and helmet lag behind the waist, then settle from the impact. */
  function grabFlail(progress, direction, strength = 1, rebound = 0) {
    const lag = Math.sin(Math.PI * progress);
    const samplePair = (track, offset, kick) => {
      const [index, blend] = throwBeat(progress + lag * offset);
      return track[index].map((angle, joint) =>
        direction * (mix(angle, track[index + 1][joint], blend) * strength + kick * rebound * (joint ? -.72 : 1)));
    };
    const [headFrame, headBlend] = throwBeat(progress - lag * .085);
    return {
      direction,
      head: direction * (mix(grabThrowJoints.head[headFrame], grabThrowJoints.head[headFrame + 1], headBlend) * strength + .31 * rebound),
      leadingArm: samplePair(grabThrowJoints.leadingArm, .06, -.45),
      trailingArm: samplePair(grabThrowJoints.trailingArm, -.09, .34),
      leadingLeg: samplePair(grabThrowJoints.leadingLeg, -.055, .29),
      trailingLeg: samplePair(grabThrowJoints.trailingLeg, .075, -.40),
    };
  }

  /** Keep the waist on the vertical throw path while the torso rolls. */
  function grabPose(cue, fall, now, acting) {
    const still = reducedMotion.matches;
    if (cue?.kind === 'grab' && cue.phase === 'held') {
      return { lift: still ? 46 : grabLift(cue.progress * grabTiming.hold), tilt: 0, loose: .25, swing: 0 };
    }
    if (cue?.kind === 'grab' && cue.phase === 'throw') {
      const release = still ? 0 : Math.max(0, (cue.progress - .12) / .88);
      const direction = -cue.side;
      const [beat, blend] = throwBeat(release);
      return {
        lift: mix(still ? 46 : grabLift(grabTiming.hold), -13, release ** 1.65),
        tilt: direction * mix(grabThrowTilt[beat], grabThrowTilt[beat + 1], blend),
        loose: .25 + release * .75,
        swing: Math.sin(release * Math.PI * 1.5),
        flail: still ? null : grabFlail(release, direction),
      };
    }
    if (fall?.kind === 'grab-escape' && now - fall.now < 280 && !acting && !still) {
      const progress = (now - fall.now) / 280;
      return { lift: fall.lift * (1 - progress ** 2), tilt: 0, loose: (1 - progress) * .25, swing: 0 };
    }
    if (fall?.kind !== 'grab' || acting) return null;
    const elapsed = now - fall.now;
    if (elapsed >= (still ? 220 : 690)) return null;
    return floorRecovery(elapsed, -fall.side, still);
  }

  /** Push up from the floor following a throw or a wave hit. */
  function floorRecovery(elapsed, direction, still) {
    const progress = still ? 0 : elapsed / 690;
    const roll = easeBetween(progress, .12, .56);
    const rise = easeBetween(progress, .57, 1);
    const rebound = still ? 0 : Math.sin(Math.PI * Math.min(1, elapsed / 135));
    return {
      lift: mix(mix(-13, -19, roll), 0, rise) + 7 * rebound,
      tilt: direction * (mix(mix(grabThrowTilt.at(-1), .43, roll), 0, rise) + .17 * rebound),
      loose: 1 - rise,
      swing: roll - 1,
      flail: still ? null : grabFlail(1, direction, 1 - roll, rebound),
      recovery: {
        direction, rise,
        brace: easeBetween(progress, .13, .38) * (1 - easeBetween(progress, .63, .88)),
        plant: easeBetween(progress, .24, .57),
      },
    };
  }

  /** Pitch back towards the foreground, then roll onto a hand to get up. */
  function aftershockPose(fall, now, acting) {
    if (fall?.kind !== 'aftershock') return null;
    const elapsed = now - fall.now;
    const direction = fall.side;
    const landing = 210;
    const back = Math.PI * .5;
    if (reducedMotion.matches) {
      return elapsed < 220 ? { lift: -8, tilt: 0, pitch: back, loose: 1, swing: -1 } : null;
    }
    if (elapsed >= 755 || (acting && elapsed >= 230)) return null;
    if (elapsed >= landing) {
      const roll = easeBetween(elapsed, 242, 405);
      const recovery = floorRecovery((elapsed - landing) * 1.26, direction, false);
      const contact = easeBetween(roll, .82, 1);
      return {
        ...recovery,
        lift: mix(-8 + 6 * Math.sin(Math.PI * Math.min(1, (elapsed - landing) / 120)), recovery.lift, roll),
        tilt: recovery.tilt * roll,
        pitch: back * (1 - roll),
        recovery: { ...recovery.recovery, brace: recovery.recovery.brace * contact, plant: recovery.recovery.plant * contact },
      };
    }
    const drive = easeBetween(elapsed, 0, landing);
    return {
      lift: -8 * drive + 9 * Math.sin(Math.PI * drive),
      tilt: direction * .13 * Math.sin(Math.PI * drive),
      pitch: back * drive,
      loose: drive,
      swing: Math.sin(drive * Math.PI * 1.5),
      flail: grabFlail(drive, direction, 1 + .36 * Math.sin(Math.PI * drive)),
    };
  }

  /** Rotate each limb segment around its joint, optionally using the resting lengths. */
  function bendGrabLimb(joints, [upper, lower], lengths) {
    const [root, joint, tip] = joints;
    const segments = [[joint[0] - root[0], joint[1] - root[1]], [tip[0] - joint[0], tip[1] - joint[1]]];
    for (const [index, angle] of [[0, upper], [1, upper + lower]]) {
      const [dx, dy] = segments[index];
      const heading = Math.atan2(dy, dx) + angle;
      const length = lengths?.[index] ?? Math.hypot(dx, dy);
      joints[index + 1] = [joints[index][0] + length * Math.cos(heading), joints[index][1] + length * Math.sin(heading)];
    }
  }

  /** Blend a joint toward a floor-relative point in the tilted Ranger's local space. */
  function plantGrabJoint(joint, x, y, grab, weight) {
    const down = y + grab.lift + 34;
    const cos = Math.cos(grab.tilt);
    const sin = Math.sin(grab.tilt);
    joint[0] = mix(joint[0], x * cos + down * sin, weight);
    joint[1] = mix(joint[1], down * cos - x * sin - 34, weight);
  }

  /** Aim the bracing palm at the floor and bend the elbow within the arm's reach. */
  function braceGrabArm(joints, side, grab) {
    const { brace } = grab.recovery;
    if (!brace) return;
    const [shoulder, elbow, hand] = joints;
    const target = [...hand];
    plantGrabJoint(target, side * 49, -6, grab, 1);
    const dx = target[0] - shoulder[0];
    const dy = target[1] - shoulder[1];
    const direction = Math.atan2(dy, dx);
    const [upper, lower] = armLengths;
    const reach = Math.max(Math.abs(upper - lower) + .001, Math.min(upper + lower - .001, Math.hypot(dx, dy)));
    const upperGoal = direction - side * Math.acos((upper ** 2 + reach ** 2 - lower ** 2) / (2 * upper * reach));
    const lowerGoal = Math.atan2(reach * Math.sin(direction) - upper * Math.sin(upperGoal),
      reach * Math.cos(direction) - upper * Math.cos(upperGoal));
    const upperTurn = upperGoal - Math.atan2(elbow[1] - shoulder[1], elbow[0] - shoulder[0]);
    const lowerTurn = lowerGoal - Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
    const turnUpper = Math.atan2(Math.sin(upperTurn), Math.cos(upperTurn)) * brace;
    const turnLower = Math.atan2(Math.sin(lowerTurn), Math.cos(lowerTurn)) * brace;
    bendGrabLimb(joints, [turnUpper, turnLower - turnUpper], armLengths);
  }

  /** Tint one armour layer toward its impact colour while retaining its shading. */
  function pulseTint(color, tint, amount) {
    if (!amount) return color;
    const base = Number.parseInt(color.slice(1), 16);
    const target = Number.parseInt(tint.slice(1), 16);
    const channels = [16, 8, 0].map(shift => Math.round(mix((base >> shift) & 255, (target >> shift) & 255, amount)));
    return 'rgb(' + channels.join(',') + ')';
  }

  /** Paint the visible faces of an armour shell, including its thickness edge-on. */
  function armorShell(outline, centerY, thickness, project, faceColor, edgeColor, highlight) {
    const cap = depth => outline.map(([x, y]) => project(x * .83, mix(centerY, y, .87), depth));
    const rear = cap(thickness);
    const front = cap(-thickness);
    const rim = outline.map(([x, y]) => project(x, y, 0));
    const faces = [[rear, faceColor, 1.6], [front.slice().reverse(), faceColor, 1.6]];
    for (let i = 0; i < outline.length; i++) {
      const next = (i + 1) % outline.length;
      faces.push(
        [[rear[next], rear[i], rim[i], rim[next]], i < 3 ? highlight : edgeColor, .85],
        [[rim[next], rim[i], front[i], front[next]], i < 3 ? faceColor : highlight, .85],
      );
    }
    const visible = faces.filter(([points]) => points.reduce((area, [x, y], i) => {
      const next = points[(i + 1) % points.length];
      return area + x * next[1] - y * next[0];
    }, 0) > 0);
    const depthOf = points => points.reduce((sum, point) => sum + point[2], 0) / points.length;
    visible.sort(([a], [b]) => depthOf(a) - depthOf(b));
    for (const [points, color, width] of visible) {
      polygon(color, points);
      ctx.strokeStyle = '#171326';
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  /** Draw the selected armour, Aura, and pose including a right-knee kneel. */
  function ranger(scene, aura, auraStage, suit, damagePulse, beamWindUp, pose) {
    // Leave the Aura, trim, and outline at their own colours.
    const tint = damagePulse * .78;
    const plate = pulseTint(suit.plate, suit.pulse, tint);
    const helmet = pulseTint(suit.helmet, suit.pulse, tint);
    const armColor = pulseTint(suit.arm, suit.pulse, tint);
    const leg = pulseTint(suit.leg, suit.pulse, tint);
    const light = pulseTint(suit.light, suit.pulse, tint);
    const shade = pulseTint(suit.shade, suit.pulse, tint);
    const pitch = pose.grab?.pitch ?? 0;
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    const rearVisible = cos > .42 * sin;
    const project = (x, y, z = 0) => {
      const down = y + 34;
      const near = z * cos - down * sin;
      const perspective = 1 + near * .0028;
      return [x * perspective, (down * cos + z * sin + near * .42) * perspective - 34, near];
    };
    const projectLimb = (joints, side) => {
      if (!pitch) return joints;
      const rootY = joints[0][1];
      const reach = side * .65 * Math.sin(2 * pitch);
      return joints.map(([x, y]) => project(x, y, (y - rootY) * reach));
    };
    ctx.save();
    ctx.translate(scene.x, scene.floor);
    ctx.scale(scene.scale, scene.scale);
    ctx.fillStyle = '#140e24a0';
    ctx.beginPath();
    ctx.ellipse(0, -2 + 4 * sin, 36 + 4 * sin, 8 + 2 * sin, 0, 0, Math.PI * 2);
    ctx.fill();
    if (pose.grab) {
      ctx.translate(0, -pose.grab.lift - 34);
      ctx.rotate(pose.grab.tilt);
      ctx.translate(0, 34);
    } else if (pose.fall > 0) {
      ctx.translate(-23 * pose.fall, -1);
      ctx.rotate(-pose.fall * Math.PI * .46);
    }
    if (aura > .01) {
      const color = auraColors[auraStage];
      const glow = ctx.createRadialGradient(0, -48 + 21 * kneel, 17, 0, -48 + 21 * kneel, 43 + aura * 35);
      glow.addColorStop(0, color + '90');
      glow.addColorStop(.55, color + '70');
      glow.addColorStop(1, color + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(-82, -130, 164, 155);
      ctx.strokeStyle = color + 'dd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -6, 31 + aura * 30, 8 + aura * 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (pose.grab) {
      const { loose, swing, recovery, flail } = pose.grab;
      for (const side of [-1, 1]) {
        const bend = loose * (side === -1 ? 1 : .60);
        const joints = [[side * 10, -32], [side * mix(16, 27, bend), -17 + swing * side * 8],
          [side * mix(20, 37, bend), -3 - bend * 10 - swing * side * 8]];
        if (flail) bendGrabLimb(joints, side === flail.direction ? flail.leadingLeg : flail.trailingLeg);
        if (recovery) {
          const groundedKnee = side === recovery.direction;
          const kneeHeight = groundedKnee ? mix(-6, -17, recovery.rise) : -19;
          plantGrabJoint(joints[1], side * 17, kneeHeight, pose.grab, recovery.plant);
          plantGrabJoint(joints[2], side * mix(groundedKnee ? 30 : 22, 20, recovery.rise), -4, pose.grab, recovery.plant);
        }
        const visible = projectLimb(joints, -side);
        line(visible, '#171326', 14);
        line(visible, leg, 8);
        line(visible.slice(1), shade, 7);
      }
    } else if (kneel > .01) {
      // Rear view: the right knee touches the floor while the left foot stays planted.
      const leftLeg = [[-10, -32 + 22 * kneel], [-22, mix(-18,-4,pose.bothKnees)], [-24, -3]];
      const rightLeg = [[10, -32 + 22 * kneel], [mix(18, 13, kneel), mix(-18, -4, kneel)], [29, -3]];
      for (const joints of [leftLeg, rightLeg]) {
        line(joints, '#171326', 14);
        line(joints, leg, 8);
        line(joints.slice(1), shade, 7);
      }
      line([[-31, -3], [-23, -3]], '#171326', 8);
      line([[26, -3], [34, -3]], '#171326', 7);
    } else {
      polygon('#171326', [[-17,-34],[17,-34],[20,-8],[28,-3],[27,1],[8,1],[4,-22],[-4,-22],[-8,1],[-27,1],[-28,-3],[-20,-8]]);
      polygon(leg, [[-17,-32],[-5,-27],[-9,-8],[-19,-5]]);
      polygon(light, [[17,-32],[5,-27],[9,-8],[19,-5]]);
    }
    if (!pose.grab) ctx.translate(0, 22 * kneel);
    const nearArms = [];
    const paintArm = visible => {
      line(visible, '#171326', 17);
      line(visible, armColor, 11);
      line(visible.slice(1), shade, 7);
      const [handX, handY] = visible[2];
      ctx.fillStyle = '#e8ff75';
      ctx.fillRect(handX - 4, handY - 4, 8, 8);
    };
    for (const [side, lift] of [[-1, leftLift], [1, rightLift]]) {
      const joints = arm(side, lift);
      if (pose.grab) {
        const { loose, recovery, flail } = pose.grab;
        const [upper, lower] = (side === flail?.direction ? flail.leadingArm : flail?.trailingArm) ?? [0, 0];
        bendGrabLimb(joints, [upper - side * .35 * loose, lower + side * .30 * loose], armLengths);
        if (side === recovery?.direction) braceGrabArm(joints, side, pose.grab);
      }
      const visible = projectLimb(joints, side);
      if (pitch > .25 && visible[2][2] > project(0, -50)[2] + 5) nearArms.push(visible);
      else paintArm(visible);
    }
    if (pitch) {
      armorShell(torsoOutline, -50, 9, project, plate, shade, armColor);
      const face = rearVisible ? 9 : -9;
      const chest = [[0,-59],[7,-53],[0,-45],[-7,-53]];
      polygon('#e8ff75', chest.map(([x, y]) => project(x, y, face)));
      if (pose.marks) {
        const [x, y] = project(0, -54, face);
        ctx.save();
        ctx.translate(x, y + 54);
        practiceEffects.drawMark(pose.marks);
        ctx.restore();
      }

      const headTilt = pose.grab.flail?.head ?? 0;
      const headCos = Math.cos(headTilt);
      const headSin = Math.sin(headTilt);
      const headPoint = (x, y, z) => project(x * headCos - (y + 71) * headSin,
        (y + 71) * headCos + x * headSin - 71, z);
      const helmetDepth = 8;
      armorShell(helmetOutline, -81, helmetDepth, headPoint, helmet, shade, light);
      if (rearVisible) {
        polygon('#e8ff75', [[-2,-89],[2,-89],[2,-75],[-2,-75]].map(([x, y]) => headPoint(x, y, helmetDepth)));
      } else {
        polygon('#161b2c', [[-11,-85],[11,-85],[9,-76],[-9,-76]].map(([x, y]) => headPoint(x, y, -helmetDepth)));
        line([headPoint(-8, -82, -helmetDepth), headPoint(5, -82, -helmetDepth)], '#a6edff', 1.5);
      }
      nearArms.sort((a, b) => a[2][2] - b[2][2]).forEach(paintArm);
    } else {
      polygon('#171326', torsoOutline);
      polygon(plate, [[-19,-67],[19,-67],[22,-60],[15,-37],[-15,-37],[-22,-60]]);
      polygon(shade, [[-15,-37],[15,-37],[12,-31],[-12,-31]]);
      polygon('#4b416f', [[0,-61],[9,-54],[0,-44],[-9,-54]]);
      polygon('#e8ff75', [[0,-58],[5,-54],[0,-48],[-5,-54]]);
      practiceEffects.drawMark(pose.marks);
      ctx.save();
      if (pose.grab?.flail) {
        ctx.translate(0, -71);
        ctx.rotate(pose.grab.flail.head);
        ctx.translate(0, 71);
      }
      polygon('#171326', helmetOutline);
      polygon(helmet, [[-13,-85],[-9,-90],[9,-90],[13,-85],[12,-76],[8,-72],[-8,-72],[-12,-76]]);
      polygon('#e8ff75', [[-2,-89],[2,-89],[2,-75],[-2,-75]]);
      ctx.restore();
    }
    practiceEffects.drawRangerStatus(pose);
    if (beamWindUp) {
      line([[-10, -55], [10, -55]], '#fff5dd', 2);
      line([[0, -64], [0, -46]], '#fff5dd', 2);
    }
    ctx.restore();
  }

  /** Outline the guard and show spreading cracks as its hold runs out. */
  function shield(box, remaining = 1) {
    const { x, y, width, height } = box;
    const glass = ctx.createLinearGradient(x, y, x + width, y + height);
    glass.addColorStop(0, '#a5f1ff42');
    glass.addColorStop(.44, '#75d8ff14');
    glass.addColorStop(1, '#68d0ff36');
    ctx.fillStyle = glass;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = '#9cecffbb';
    ctx.lineWidth = 1.7;
    ctx.strokeRect(x, y, width, height);
    line([[x, y + height], [x + width, y + height]], '#dcfcff', 3);
    polygon('#ddf8ff1e', [[x, y], [x + width * .34, y], [x + width * .09, y + height], [x, y + height]]);
    for (const corner of [x, x + width]) {
      const inward = corner === x ? 1 : -1;
      line([[corner, y + 18], [corner, y], [corner + inward * 18, y]], '#dcfcff', 3);
      line([[corner, y + height - 18], [corner, y + height], [corner + inward * 18, y + height]], '#dcfcff', 3);
    }
    /** Convert proportional positions to coordinates on this shield. */
    const point = ([across, down]) => [x + across * width, y + down * height];
    if (remaining <= .45) {
      line([[.60, .99], [.54, .83], [.62, .76], [.51, .64], [.55, .54]].map(point), '#d8fbff', 3);
      line([[.54, .83], [.45, .85], [.41, .77]].map(point), '#a5ebff', 2);
    }
    if (remaining <= .2) {
      line([[.51, .64], [.43, .54], [.48, .45], [.39, .35]].map(point), '#d8fbff', 3);
      line([[.62, .76], [.74, .69], [.78, .56], [.89, .51]].map(point), '#d8fbff', 2);
      line([[.45, .85], [.34, .91], [.26, .82], [.12, .79]].map(point), '#d8fbff', 2);
    }
  }

  /** Some impacts cling to or break against the foreground shield. */
  function shieldContact(effect) {
    if (effect.kind === 'laser') return effect.strength === true;
    if (effect.kind !== 'practice') return false;
    const { kind, outcome } = effect.strength;
    return (outcome === 'block' || outcome === 'return-block') && kind !== 'grab' && kind !== 'slash';
  }

  function drawFrameEffect(scene, now, effect) {
    const elapsed = now - effect.now;
    ctx.globalAlpha = Math.min(1, (effect.lifetime - elapsed) / 130);
    if (effect.kind === 'basic') slash(scene, elapsed);
    else if (effect.kind === 'power') ripples(scene, elapsed);
    else if (effect.kind === 'heal') heal(scene, elapsed);
    else if (effect.kind === 'practice') practiceEffects.drawImpact(scene, elapsed, effect.strength);
    else bossEffects.drawEffect(scene, elapsed, effect);
  }

  /** Draw the Ranger's two-layer energy crescent. */
  function energySlash(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.55);
    ctx.scale(scale, scale);
    polygon('#a5ecff70', [[-68,21],[-24,-15],[36,-25],[68,-14],[17,-8],[-23,10],[-49,28]]);
    polygon('#e2fbff', [[-51,18],[-12,-13],[43,-22],[66,-14],[21,-9],[-13,5]]);
    ctx.restore();
  }

  /** Draw the Ranger's slash from the raised hand toward the boss anchor. */
  function slash(scene, elapsed) {
    const amount = reducedMotion.matches ? .65 : Math.min(1, elapsed / 350);
    const [handX, handY] = arm(1, rightLift)[2];
    const x = mix(scene.x + handX * scene.scale, scene.target.x, amount);
    const y = mix(scene.floor + handY * scene.scale, scene.target.y, amount);
    energySlash(x, y, scene.scale);
  }

  /** Draw the expanding Powerwave rings as they travel toward the boss. */
  function ripples(scene, elapsed) {
    const centerY = (scene.target.y + scene.floor - 60 * scene.scale) / 2;
    // Offset the start times so the three rings spread out in sequence.
    for (let i = 0; i < 3; i++) {
      const phase = (elapsed - i * 130) / 500;
      if (phase < 0 || phase > 1) continue;
      const radius = (20 + 160 * (reducedMotion.matches ? .45 : phase)) * scene.scale;
      ctx.save();
      ctx.globalAlpha *= 1 - phase * .7;
      ctx.strokeStyle = '#eaff9a';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(scene.x, centerY, radius, radius * .71, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Draw a Laser using the colour and width of the spent Aura stage. */
  function beam(scene, strength, stage) {
    const origin = [scene.x, scene.floor - 78 * scene.scale];
    const target = [scene.target.x, scene.target.y];
    const width = (12 + strength * 34) * scene.scale;
    const color = auraColors[stage];
    line([origin, target], color + '7d', width + 12);
    line([origin, target], color, width);
    line([origin, target], '#fff9f1', width * .28);
  }

  /** Draw the healing sweep around the current Ranger pose. */
  function heal(scene, elapsed) {
    const still = reducedMotion.matches;
    const buildup = still ? 1 : Math.min(1, elapsed / 180);
    ctx.save();
    ctx.translate(scene.x, scene.floor);
    ctx.scale(scene.scale, scene.scale);
    ctx.globalAlpha *= buildup;
    const opacity = ctx.globalAlpha;
    const glow = ctx.createRadialGradient(0, -49, 18, 0, -49, 108);
    glow.addColorStop(0, '#d7ffb3d9');
    glow.addColorStop(.45, '#66ff8c99');
    glow.addColorStop(1, '#2bff7800');
    ctx.fillStyle = glow;
    ctx.fillRect(-108, -157, 216, 167);
    ctx.shadowColor = '#42ff80';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#92ffabcf';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -4, 48 + buildup * 13, 10, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Draw two jagged streams from the floor to above the ranger's hands.
    for (const side of [-1, 1]) {
      const sway = still ? 0 : Math.sin(elapsed / 52 + side) * 7;
      ctx.save();
      ctx.scale(side, 1);
      polygon('#43ff7799', [[20,-3],[44,-27],[48,-55],[36,-46],[54,-90],
        [60 + sway,-134],[67,-93],[60,-59],[74,-72],[69,-38],[50,-10],[31,0]]);
      polygon('#c7ffabdf', [[28,-4],[49,-28],[54,-60],[61 + sway,-107],
        [62,-69],[57,-37],[67,-46],[52,-17]]);
      ctx.restore();
    }

    // Stagger the sparks so they keep rising while the aura fades.
    for (let i = 0; i < 20; i++) {
      const progress = still ? .24 + (i % 5) * .12 : (elapsed - i * 16) / 490;
      if (progress < 0 || progress >= 1) continue;
      const side = i % 2 ? 1 : -1;
      const x = side * (31 + (i * 13) % 42 + progress * 11);
      const y = -14 - (i * 11) % 48 - progress * 96;
      const size = 2 + (i % 4);
      ctx.globalAlpha = opacity * Math.min(1, progress * 7, (1 - progress) * 4);
      polygon(i % 3 === 0 ? '#efffd3' : '#8dff9f',
        [[x,y - size * 2],[x + 1,y - 1],[x + size,y],[x + 1,y + 1],
          [x,y + size],[x - 1,y + 1],[x - size,y],[x - 1,y - 1]]);
    }
    ctx.restore();
  }

  /** Draw persistent flame and embers around the Ranger's armour. */
  function burningRanger(scene, now) {
    const still = reducedMotion.matches;
    ctx.save();
    ctx.translate(scene.x, scene.floor);
    ctx.scale(scene.scale, scene.scale);

    const glow = ctx.createRadialGradient(0, -29, 8, 0, -29, 62);
    glow.addColorStop(0, '#ff782596');
    glow.addColorStop(.5, '#ff5b2d70');
    glow.addColorStop(1, '#ff5b2d00');
    ctx.fillStyle = glow;
    ctx.fillRect(-62, -91, 124, 96);

    // Flames rise beside the armor so the ranger's gestures stay readable.
    for (const side of [-1, 1]) {
      const flicker = still ? 0 : Math.sin(now / 95 + side);
      ctx.save();
      ctx.scale(side, 1);
      polygon('#fe522e', [[15,-5], [27,-28], [24,-47], [36,-37], [42 + flicker * 7,-83],
        [49,-54], [45,-34], [55 + flicker * 4,-48], [52,-19], [38,-5], [25,0]]);
      polygon('#ffb43c', [[25,-5], [34,-24], [37,-46], [44 + flicker * 4,-66],
        [44,-39], [40,-22], [47,-31], [45,-14], [33,-4]]);
      polygon('#ffe599', [[31,-7], [38,-19], [40,-35], [43,-22], [39,-11]]);
      ctx.restore();
    }

    // Stagger embers so the loop stays continuous between burn damage ticks.
    for (let i = 0; i < 12; i++) {
      const rise = still ? (i + 1) / 13 : ((now + i * 137) % 1050) / 1050;
      const side = i % 2 ? 1 : -1;
      const x = side * (28 + i * 13 % 19 + rise * 10);
      const y = -14 - i * 9 % 18 - rise * 96;
      const size = 1 + i % 3;
      ctx.globalAlpha = Math.min(1, rise * 7, (1 - rise) * 3);
      polygon(i % 3 ? '#ff9a44' : '#ffecaa',
        [[x,y - size * 2], [x + size,y], [x,y + size], [x - size,y]]);
    }
    ctx.restore();
  }

  return {
    /** Record a timed combat effect on the round clock. */
    play(kind, now, strength) {
      const poison = kind === 'practice' && strength.kind === 'poison';
      const coatsRanger = poison && strength.outcome === 'hit';
      const shieldWeb = kind === 'practice' && strength.kind === 'web' && strength.outcome === 'block';
      const grabImpact = kind === 'practice' && strength.kind === 'grab' && strength.outcome === 'hit';
      if (shieldWeb && effects.some(effect => effect.shieldWeb)) return;
      const lifetime = shieldWeb ? Infinity : coatsRanger ? poisonCoatDuration :
        poison ? poisonShieldDuration : grabImpact ? grabImpactDuration : duration[kind];
      effects.push({ kind, now, strength, lifetime, coatsRanger, shieldWeb });
    },
    /** Clear queued animations and reset the pose for the next round. */
    clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      effects.length = 0;
      previousTime = undefined;
      coatingReady = false;
      leftLift = rightLift = kneel = 0;
    },
    /** Composite the arena effects and Ranger for one animation frame. */
    render(now, { left, right, guard, guardRemaining, aura, auraStage = 0, suit, damagePulse = 0, flash, beamStrength, beamStage, beamWindUp, flame, inhale, shaken, burning, anchors, practice }) {
      // Draw at display pixel density while keeping layout and effect positions
      // in CSS pixels, including the boss anchors inside the scaled sprite.
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(rect.width * ratio);
      const height = Math.round(rect.height * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      const bounds = beast.getBoundingClientRect();
      const spriteX = bounds.left - rect.left;
      const spriteY = bounds.top - rect.top;
      // Extra wing space extends the sprite without widening the shield or flashes.
      const coreWidth = bounds.width * (anchors.coreWidth ?? 1);
      const boss = { x: spriteX + (bounds.width - coreWidth) / 2, y: spriteY, width: coreWidth, height: bounds.height };
      /** Project a normalized boss anchor into the effects canvas. */
      const point = ([x, y]) => [spriteX + x * bounds.width, spriteY + y * bounds.height];
      const [targetX, targetY] = point(anchors.target);
      const scale = Math.min(1.3, rect.width / 500, rect.height / 420);
      const floor = rect.height * .95;
      const guardBox = { x: rect.width * .5 - 53 * scale, y: floor - 112 * scale, width: 106 * scale, height: 114 * scale };
      const scene = {
        width: rect.width, height: rect.height, x: rect.width * .5, floor,
        bossObscured: practice?.smoke === 4,
        sprite: { x: spriteX, y: spriteY, width: bounds.width, height: bounds.height },
        scale,
        boss, guardBox,
        guardCenter: [guardBox.x + guardBox.width / 2, guardBox.y + guardBox.height / 2],
        eyes: anchors.eyes.map(point), mouth: point(anchors.mouth), target: { x: targetX, y: targetY },
      };
      const delta = previousTime === undefined ? 16 : now - previousTime;
      previousTime = now;
      const settle = reducedMotion.matches ? 1 : 1 - Math.exp(-delta / 34);
      const pending = effects.filter(effect => now - effect.now < effect.lifetime && (!effect.shieldWeb || guard));
      effects.splice(0, effects.length, ...pending);
      // An input event can be newer than the current animation-frame timestamp.
      const active = pending.filter(effect => effect.now <= now);
      const struggle = active.findLast(effect => effect.kind === 'practice' && ['web', 'grab'].includes(effect.strength.kind) &&
        effect.strength.outcome === 'struggle' && now - effect.now < 275);
      const tugProgress = struggle ? (now - struggle.now) / 275 : 0;
      const tug = struggle ? (reducedMotion.matches ? .19 : .34 * Math.sin(Math.PI * tugProgress) ** .85) : 0;
      const tugAction = struggle?.strength.detail?.action;
      const cue = practice?.cue;
      const heldMeteor = cue?.kind === 'meteor' && cue.phase === 'held';
      const acting = left || right || beamWindUp || beamStrength > 0;
      const grab = grabPose(cue, practice?.fall, now, acting) ?? aftershockPose(practice?.fall, now, acting);
      const pose = {
        marks: practice?.marks, confusion: practice?.confusion ? now : 0, restraint: practice?.restraint,
        lift: grab?.lift ?? 0, grab,
        tugLeft: tugAction !== 'basic' ? tug : 0, tugRight: tugAction !== 'guard' ? tug : 0,
        bothKnees: heldMeteor && cue.progress >= .75 ? 1 : 0,
        fall: practice?.fall?.kind === 'meteor' ? Math.max(0, 1 - (now - practice.fall.now) / 500) : 0,
      };
      scene.rangerLift = pose.lift;
      scene.grabRemaining = practice?.restraint?.remaining;
      leftLift = mix(leftLift, Math.max(pose.tugLeft, Number(!pose.restraint && (left || heldMeteor))), settle);
      rightLift = mix(rightLift, Math.max(pose.tugRight, Number(!pose.restraint && (right || heldMeteor))), settle);
      kneel = mix(kneel, Number(shaken || (heldMeteor && cue.progress >= .32)), settle);
      ctx.save();
      if (practice) {
        rotateFight(scene, practice.rotation);
        paintCompositedBoss(scene, cue);
      }
      const eyeColor = eyeColors[flash];
      if (eyeColor) {
        for (const [x, y] of scene.eyes) {
          ctx.shadowBlur = 17;
          ctx.shadowColor = eyeColor;
          ctx.fillStyle = eyeColor;
          ctx.fillRect(x - boss.width * .036, y - boss.width * .024, boss.width * .072, boss.width * .048);
        }
        ctx.shadowBlur = 0;
      }
      // Projectiles approach behind the Ranger. Blocked impacts render on the glass.
      const releasedCue = cue?.phase === 'flight' || cue?.phase === 'approach' || cue?.phase === 'catch';
      if (!practice || practice.smoke < 4) {
        if (flame) bossEffects.fireball(scene, flame);
        if (inhale !== null) bossEffects.inhaleAir(scene, inhale);
        if (cue?.phase !== 'held' && !releasedCue) cues.drawTell(scene, cue, now);
      }
      if (practice?.smoke) cues.smoke(scene, practice.smoke, now);
      if (releasedCue) cues.drawTell(scene, cue, now);
      if (beamStrength > 0) beam(scene, beamStrength, beamStage);
      if (cue?.kind === 'grab' && cue.phase === 'throw') practiceEffects.grabWind(scene, grab, cue.progress);
      for (const effect of active) {
        if (effect.coatsRanger || shieldContact(effect) || (guard && effect.kind === 'guard-fatigue')) continue;
        drawFrameEffect(scene, now, effect);
      }
      ctx.globalAlpha = 1;
      if (practice?.reflection) practiceEffects.reflectReturn(scene, practice.reflection, now, guard);
      // Keep the Grab arm behind the Ranger's sleeves while the fingers hold the waist.
      if (cue?.kind === 'grab' && cue.phase === 'held') cues.drawTell(scene, cue, now);
      if (burning) burningRanger(scene, now);
      ranger(scene, aura, auraStage, suit, damagePulse, beamWindUp, pose);
      if (cue?.phase === 'held' && cue.kind !== 'grab') cues.drawTell(scene, cue, now);
      const coating = active.findLast(effect => effect.coatsRanger);
      if (coating) {
        const elapsed = now - coating.now;
        ctx.globalAlpha = Math.min(1, (coating.lifetime - elapsed) / 160);
        practiceEffects.poisonCoat(scene, elapsed, kneel, pose.lift);
        ctx.globalAlpha = 1;
      } else if (practice?.poison) {
        practiceEffects.poison(scene, practice.poison, now, kneel);
      }
      const blockedFlame = active.findLast(effect => effect.kind === 'flame' && effect.strength);
      const shieldBroken = active.some(effect => effect.kind === 'guard-fatigue' || effect.kind === 'guard-break');
      const lingeringContact = active.some(effect => shieldContact(effect) && now - effect.now < 250);
      if (guard || (!shieldBroken && (blockedFlame || lingeringContact))) shield(scene.guardBox, guard ? guardRemaining : 1);
      for (const effect of active) if (shieldContact(effect)) drawFrameEffect(scene, now, effect);
      ctx.globalAlpha = 1;
      if (blockedFlame) bossEffects.flameSpill(scene, now - blockedFlame.now);
      const katana = active.findLast(effect => effect.kind === 'practice' && effect.strength.kind === 'slash');
      if (katana) practiceEffects.katanaContact(scene, now - katana.now, katana.strength.outcome);
      ctx.restore();
    },
  };
}
