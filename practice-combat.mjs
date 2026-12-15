import { attackDamage } from './boss-profiles.mjs?v=64';
import { breakableShotFlight, grabLift, grabTiming, practiceMoves } from './practice-moves.mjs?v=98';

const reflectActiveMessage = 'Reflect active · watch for a returning attack';
const reflectReturnDelay = 1100;
const remappableActions = ['guard', 'basic', 'beam', 'power'];
// These are the nine layouts in which all four inputs change action.
const confusionLayouts = [
  [1, 0, 3, 2], [1, 2, 3, 0], [1, 3, 0, 2],
  [2, 0, 3, 1], [2, 3, 0, 1], [2, 3, 1, 0],
  [3, 0, 1, 2], [3, 2, 0, 1], [3, 2, 1, 0],
];
const cocoonPulses = [430, 1290, 3000];
const rotationDuration = 650;
const poisonInterval = 1800;

/** Resolve the additional boss moves and keep their state on the round clock. */
export function createPracticeCombat(round, combat) {
  if (round.usesPracticeMoves) {
    Object.assign(round, { marks: 0, smoke: 0, rotation: 0, grabSide: -1, reflected: [] });
  }

  /** Show a short warning without changing the current boss deadline. */
  function notice(message, now) {
    round.strikeNotice = message;
    round.strikeNoticeUntil = now + 1400;
  }

  /** Record a visible outcome attached to the current move. */
  function effect(now, outcome, detail) {
    combat.effect('practice', now, { kind: round.strikeKind, outcome, detail });
  }

  /** Advance a sequence to its next stage before starting a new boss turn. */
  function phase(name, now, duration, options) {
    round.practicePhase = { name, duration, ...options };
    round.strike = now + duration;
  }

  /** Finish the entire move before advancing the rotation or training queue. */
  function finish(now) {
    round.practicePhase = null;
    combat.finishStrike(now);
  }

  /** Add the damage bonus for every active Mark on a direct hit. */
  function directHit(damage, now) {
    return combat.hurt(damage + (round.marks ?? 0) * 3, now);
  }

  /** Remove one Mark on each successful individual block. */
  function blocked(now) {
    if (round.marks) {
      round.marks--;
      combat.effect('practice', now, { kind: 'marked', outcome: 'chip' });
    }
  }

  /** Apply a standard practice hit with per-move damage and optional stock credit. */
  function strike(move, now, guard, { bank = true, hit = true, detail } = {}) {
    effect(now, guard ? 'block' : hit ? 'hit' : 'absorb', detail);
    if (guard) {
      blocked(now);
      if (bank) combat.bank(now, round.strikeKind);
      notice(bank ? 'Blocked · Powerwave banked' : 'Blocked', now);
    } else if (hit && move.damage) {
      const damage = directHit(attackDamage(round.profile, move.damage, move.slot), now);
      notice(move.name + ' hit · −' + damage + ' HP', now);
    }
  }

  /** Start a spin using the same arena clock as the cues. */
  function turn(now, target, duration) {
    round.rotation = target;
    round.rotationMotion = { from: angleAt(now), target, start: now, duration };
  }

  /** Interpolate the current arena angle, including interrupted correction turns. */
  function angleAt(now) {
    const motion = round.rotationMotion;
    if (!motion) return 0;
    const p = Math.max(0, Math.min(1, (now - motion.start) / motion.duration));
    return motion.from + (motion.target - motion.from) * (1 - (1 - p) ** 3);
  }

  /** Unlock correction after the next queued attack or when there is no follow-up. */
  function allowRotationCorrection() {
    if (round.rotation) round.canTurnArena = true;
  }

  /** React to a fresh input before its ordinary commitment wind-up. */
  function beginInput(action, now) {
    const restraint = round.restraint;
    if (restraint && action !== 'aura') {
      if (restraint.kind === 'grab' && round.practicePhase?.name === 'throw') return false;
      if (!--restraint.remaining) {
        round.restraint = null;
        if (restraint.kind === 'grab') {
          round.playerFall = { kind: 'grab-escape', now, lift: grabLift(grabTiming.hold - (round.strike - now)) };
          finish(now);
        }
        notice('Escaped', now);
      }
      combat.effect('practice', now, { kind: restraint.kind, outcome: 'struggle', detail: { remaining: restraint.remaining, action } });
      return false;
    }
    if (round.canTurnArena && round.rotation % 360 !== 0) {
      const direction = action === 'guard' ? -1 : action === 'basic' && !round.shaken ? 1 : 0;
      if (direction) turn(now, round.rotation + direction * 90, 280);
    }
    return true;
  }

  /** Keep the four actions in a fixed derangement until the Ranger heals. */
  function mapInput(action) {
    return round.confusion?.[action] ?? action;
  }

  /** Clear the conditions that respond to Heal, even at full health. */
  function clearHealable() {
    const cleared = [];
    if (round.confusion) cleared.push('Confusion');
    if (round.poison) cleared.push('Poison');
    round.confusion = round.poison = null;
    return cleared;
  }

  /** Prepare status and phase-specific resources once the tell is visible. */
  function prepare(now) {
    const move = practiceMoves[round.strikeKind];
    if (!move || round.practicePhase || now < round.strike - move.tell) return;
    if (round.strikeKind === 'grab') {
      round.grabSide *= -1;
      round.practicePhase = { name: 'tell', duration: move.tell, side: round.grabSide };
    } else if (round.strikeKind === 'cocoon') {
      if (round.training && !round.powerCharges) combat.stock(1);
      round.practicePhase = { name: 'tell', duration: move.tell };
    } else if (round.strikeKind === 'rotation') {
      const side = Math.random() < .5 ? -1 : 1;
      round.practicePhase = { name: 'tell', duration: move.tell, side };
    } else if (round.strikeKind === 'smoke' && round.smoke) {
      notice('Clear the remaining smoke before using Smokescreen again', now);
      finish(now);
    }
  }

  /** Process persistent effects and the start of a tell. */
  function update(now, guard) {
    prepare(now);
    while (round.poison && now >= round.poison.next && !round.finished) {
      combat.hurt(round.poison.damage, now);
      round.poison.next += poisonInterval;
      round.poison.damage = Math.min(8, round.poison.damage * 2);
    }
    while (round.reflected?.length && now >= round.reflected[0].at && !round.finished) {
      const result = round.reflected.shift();
      const stopped = guard && !result.piercing;
      combat.effect('practice', now, {
        kind: 'reflect', outcome: stopped ? 'return-block' : 'return-hit',
        detail: { action: result.action, piercing: result.piercing },
      });
      if (!stopped) {
        directHit(result.damage * 2, now);
      } else {
        blocked(now);
        combat.bank(now, 'reflect');
        if (result.action === 'beam') {
          const drop = result.stage - 1;
          const current = combat.stage();
          if (drop) combat.setAura(Math.max(0, current - drop));
          if (drop > current) combat.hurt((drop - current) * 8, now);
          if (result.stage === 3) combat.shatterGuard(now);
        }
      }
      if (result.stage === 3 && stopped) {
        combat.effect('guard-fatigue', now);
        guard = false;
      }
    }
    return guard;
  }

  /** Reopen the most recently cleared lock reached by a completed Cocoon. */
  function rearmCocoonLock(startHp) {
    let latest;
    for (const lock of round.locks) {
      if (lock.done !== lock.total || lock.hp < startHp || lock.hp > round.hp.enemy) continue;
      if (!latest || lock.openedAt >= latest.openedAt) latest = lock;
    }
    if (latest) {
      latest.done = 0;
      latest.engaged = true;
      combat.refreshLocks();
    }
  }

  /** Start a debuff or advance one timed attack beat. */
  function resolve(now, { guard, left, right, charging, power }) {
    const kind = round.strikeKind;
    const move = practiceMoves[kind];
    const current = round.practicePhase;
    const name = current?.name ?? 'tell';
    switch (kind) {
      case 'needle': {
        const aura = combat.stage();
        const solidGuard = aura === 3 && guard;
        strike(move, now, solidGuard, { hit: !charging && !aura });
        break;
      }
      case 'aftershock':
        if (!guard) round.playerFall = { kind: 'aftershock', now, side: name === 'tell' ? 1 : -1 };
        strike(move, now, guard, { detail: name });
        if (name === 'tell') return phase('second', now, 800, { message: 'Second pulse · hold or raise Block' });
        break;
      case 'rapid': {
        const count = (current?.count ?? 0) + 1;
        const allBlocked = (current?.allBlocked ?? true) && guard;
        strike(move, now, guard, { bank: count === 3 && allBlocked, detail: count });
        if (count < 3) return phase('burst', now, 285, { count, allBlocked, message: 'Rapid Fire · keep guarding' });
        break;
      }
      case 'slash':
        strike(move, now, guard);
        break;
      case 'shot':
        if (name === 'tell') return phase('flight', now, breakableShotFlight.flight, { message: 'Slash the orb now, or Block' });
        if (name === 'flight' && !guard) {
          return phase('approach', now, breakableShotFlight.approach, { message: 'Slash the orb before it lands' });
        }
        strike(move, now, name === 'flight' && guard);
        break;
      case 'counter':
        if (name === 'retaliate') strike(move, now, guard);
        else effect(now, 'expire');
        break;
      case 'grab': {
        if (name === 'held') {
          return phase('throw', now, grabTiming.throw, { side: current.side, message: 'Thrown' });
        }
        if (name === 'throw') {
          round.restraint = null;
          round.playerFall = { kind: 'grab', now, side: current.side };
          strike(move, now, false);
        } else if (current?.side < 0 ? left && !right : right && !left) {
          strike(move, now, true, { detail: current.side });
        } else {
          effect(now, 'grab', current?.side);
          round.restraint = { kind: 'grab', remaining: 3 };
          combat.cancelInput();
          return phase('held', now, grabTiming.hold, { side: current?.side, message: 'Grabbed · struggle to escape' });
        }
        break;
      }
      case 'meteor':
        if (name === 'tell') {
          phase('catch', now, 620, { message: 'Hold Powerwave / Heal to catch' });
          return;
        }
        if (name === 'catch' && power && catchMeteor(now)) return;
        if (name === 'held') round.playerFall = { kind: 'meteor', now };
        strike(move, now, false, { detail: name });
        combat.burn(now);
        break;
      case 'cocoon': {
        if (name === 'tell') return phase('healing', now, cocoonPulses[0], { pulse: 0, startHp: round.hp.enemy });
        const pulse = current.pulse;
        const amount = Math.round((4 * 2 ** pulse) / (round.profile.healInterval ?? 1));
        combat.health('enemy', round.hp.enemy + amount);
        effect(now, 'heal', pulse);
        if (pulse < 2) {
          return phase('healing', now, cocoonPulses[pulse + 1] - cocoonPulses[pulse], {
            pulse: pulse + 1, startHp: current.startHp,
          });
        }
        rearmCocoonLock(current.startHp);
        break;
      }
      case 'reflect': {
        if (name === 'tell') return phase('active', now, 3000, { returns: 0, message: reflectActiveMessage });
        if (name === 'active') {
          const lastReturn = round.reflected.at(-1);
          const drain = lastReturn ? Math.max(530, lastReturn.at - now) : 530;
          return phase('drain', now, drain, { message: 'Reflect ended · watch for any returning attacks' });
        }
        break;
      }
      case 'swap': {
        const { player, enemy } = round.hp;
        if (!round.training && (player <= enemy || enemy >= round.maxHp.enemy)) break;
        combat.health('enemy', player);
        if (enemy < player) combat.hurt(player - enemy, now);
        else if (enemy > player) {
          combat.health('player', enemy);
          combat.effect('heal', now);
        }
        effect(now, 'swap');
        break;
      }
      case 'steal': {
        if (guard) {
          strike(move, now, true);
          break;
        }
        const stage = combat.stage();
        const restore = stage ? 2 ** stage : directHit(attackDamage(round.profile, move.damage, move.slot), now);
        combat.health('enemy', round.hp.enemy + restore);
        if (stage) combat.setAura(stage - 1);
        effect(now, 'drain', stage);
        break;
      }
      case 'confusion': {
        if (!round.confusion) {
          const layout = confusionLayouts[Math.floor(Math.random() * confusionLayouts.length)];
          round.confusion = Object.fromEntries(remappableActions.map((action, index) => [action, remappableActions[layout[index]]]));
          combat.cancelInput();
        }
        effect(now, 'hit');
        break;
      }
      case 'smoke':
        round.smoke = 4;
        break;
      case 'web':
        strike(move, now, guard);
        if (!guard && !round.restraint) {
          round.restraint = { kind: 'web', remaining: 4 };
          combat.cancelInput();
        }
        break;
      case 'poison':
        strike(move, now, guard);
        if (!guard) round.poison ??= { next: now + poisonInterval, damage: 1 };
        break;
      case 'rotation':
        if (name === 'tell') {
          const direction = current.side;
          const offset = direction * (1 + Math.floor(Math.random() * 3)) * 90;
          round.canTurnArena = false;
          const target = round.rotation + offset;
          turn(now, target % 360 === 0 ? target + direction * 90 : target, rotationDuration);
          return phase('spin', now, rotationDuration, { message: 'The arena is turning' });
        }
        break;
      case 'marked':
        if (combat.stage() === 3) effect(now, 'absorb');
        else {
          round.marks++;
          effect(now, 'hit');
        }
        break;
    }
    if (kind !== 'rotation') allowRotationCorrection();
    finish(now);
  }

  /** Catch a falling Meteor with the raised-arms pose, preserving Powerwave stock. */
  function catchMeteor(now) {
    if (round.shaken && !combat.heal(now)) return false;
    effect(now, 'catch');
    phase('held', now, 4000, { message: 'Charge Aura, then use Laser to release the Meteor' });
    return true;
  }

  /** Reserve a Powerwave input during descent or spend a new Laser to release the catch. */
  function meteorInput(action, now) {
    if (round.strikeKind !== 'meteor') return false;
    const name = round.practicePhase?.name;
    const windUp = !name && now >= round.strike - practiceMoves.meteor.tell;
    if (action === 'power' && (windUp || name === 'catch')) {
      if (name === 'catch' && now <= round.strike) catchMeteor(now);
      return true;
    }
    if (name !== 'held' || (action !== 'beam' && action !== 'power')) return false;
    if (action === 'beam' && combat.stage()) {
      const stage = combat.stage();
      combat.setAura(0);
      effect(now, 'release', round.smoke ? 1 : stage);
      finish(now);
      allowRotationCorrection();
      if (!round.smoke && stage > 1) combat.meteorDamage(stage, now);
    }
    return true;
  }

  /** Check if smoke consumes a Slash or stops a ranged action before resources are spent. */
  function smokeIntercept(action, now) {
    if (!round.smoke) return false;
    if (action === 'basic') {
      round.smoke--;
      round.attackPose = { move: 'basic', until: now + 360 };
    }
    combat.effect('practice', now, { kind: 'smoke', outcome: action === 'basic' ? 'cut' : 'fizzle' });
    notice(round.smoke ? 'Smoke · ' + round.smoke + ' layers left' : 'Smoke cleared', now);
    return true;
  }

  /** Redirect an attack that reaches a projectile, shell, shield or other move cue. */
  function intercept(action, damage, stage, now) {
    const { strikeKind: kind, strike, practicePhase: current } = round;
    const move = practiceMoves[kind];
    if (!move || now < strike - (current?.duration ?? move.tell) || now >= strike) return '';
    if (kind === 'counter' && current?.name !== 'retaliate') {
      effect(now, 'counter');
      phase('retaliate', now, 650, { message: 'Counter punch incoming · Block now' });
      return 'Counter triggered';
    }
    if (kind === 'reflect' && current?.name === 'active') {
      const piercing = ++current.returns === 3;
      current.piercing = current.returns === 2;
      current.message = current.piercing ? 'Red rim · the next return pierces Block' : reflectActiveMessage;
      round.reflected.push({ action, damage, stage, piercing, start: now, at: now + reflectReturnDelay });
      effect(now, 'collect', { action, piercing });
      return piercing ? 'Piercing reflection incoming' : 'Attack reflected · Block the return';
    }
    const broken = (kind === 'shot' && (current?.name === 'flight' || current?.name === 'approach') && action === 'basic') ||
      (kind === 'cocoon' && current?.name === 'healing' && action === 'power') ||
      (kind === 'swap' && action === 'beam');
    if (!broken) return '';
    const flight = kind === 'shot' ? { phase: current.name, progress: 1 - (strike - now) / current.duration } : undefined;
    effect(now, 'break', flight);
    allowRotationCorrection();
    finish(now);
    return move.name + ' interrupted';
  }

  return { resolve, update, beginInput, mapInput, meteorInput, smokeIntercept, intercept, directHit, blocked,
    clearHealable, angleAt, allowRotationCorrection };
}
