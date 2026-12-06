import { practiceMoves } from './practice-moves.mjs?v=97';
import { attackGapOffset, bossProfiles } from './boss-profiles.mjs?v=64';

// Owns boss attack timing, tells, and charge changes. The round applies hits and effects.
const warningStep = 1000;
const warningColors = ['green', 'yellow', 'red'];
/** Pick the first eye flash while preserving red as the final cue. */
export const randomWarningStart = () => Math.floor(Math.random() * warningColors.length);
/** Count the eye warning steps still available before the shot. */
const eyeWarningDuration = round => (warningColors.length - round.warningStart) * warningStep;
// Each phase stores its exclusive end time and the warning shown during it.
const flamePhases = [
  { until: 1400, name: 'red', color: '#ff352d', hint: 'Slash or laser to interrupt' },
  { until: 2800, name: 'orange', color: '#ff8b28', hint: 'Cool it · Stage 1+ laser cancels' },
  { until: 4200, name: 'yellow', color: '#ffdd39', hint: 'Cool it · Stage 2+ laser cancels' },
  { until: 6600, name: 'blue', color: '#43a8ff', hint: 'Cool it · Stage 3 laser cancels' },
  { until: 7100, name: 'white', color: '#ffffff', halo: '#43a8ff', hint: 'White-hot · guard now' },
];
const flameChargeTime = flamePhases.at(-1).until;
const comboLaserLeadTime = 2300;
export const riftbeastMoves = { regular: 'laser', special: 'flame', status: 'shout' };
const bossPace = {
  camera: { firstLaser: 7000, slowLaser: 6600, fastLaser: 3650, flamePause: 1000, openingFlame: 0, comboOdds: [.15, .40, .75, 1] },
  keyboard: { firstLaser: 5000, slowLaser: 4900, fastLaser: 3200, flamePause: 300, openingFlame: .35, comboOdds: [.45, .65, .90, 1] },
};
const shoutInhale = 800;
const shoutPause = 120;
const shoutTell = shoutInhale + shoutPause;
const shoutGap = 450;
const postSwapRecoveryReduction = 450;

// A move supplies scheduling, warning presentation and its hit outcome. The
// rotation chooses a slot without knowing how the move in it works.
const attacks = {
  laser: {
    name: 'Eye Lasers',
    randomizeWarning: true,
    /** Read the opening eye-shot delay for the selected input pace. */
    firstDelay: pace => pace.firstLaser,
    /** Interpolate eye-shot spacing between the full-health and low-health paces. */
    delay: ({ fastLaser, slowLaser }, hpRatio) => Math.round(fastLaser + (slowLaser - fastLaser) * hpRatio),
    warningDuration: eyeWarningDuration,
    tell: readLaserTell,
    hit: { type: 'guardable', effect: 'laser', damage: 19, name: 'Laser' },
  },
  flame: {
    name: 'Flame Breath',
    randomizeWarning: true,
    firstDelay: flameDelay,
    delay: flameDelay,
    /** Keep the full visible flame charge independent of recovery. */
    warningDuration: () => flameChargeTime,
    tell: readFlameTell,
    rollCombo: true,
    hit: { type: 'guardable', effect: 'flame', damage: 10, name: 'Flame', burns: true },
  },
  shout: {
    name: 'Shout',
    /** Allow a short rest before starting the shout tell. */
    delay: () => shoutGap + shoutTell,
    /** Reserve time for both the inhale and the pause before release. */
    warningDuration: () => shoutTell,
    tell: readShoutTell,
    /** Skip a rotation shout while the Ranger is already Shaken. */
    canSchedule: round => !round.shaken,
    hit: { type: 'shout', effect: 'shout' },
  },
};

const trainingGroups = {
  regular: ['laser'],
  special: ['flame', 'flame-combo'],
  status: ['shout'],
};

export const trainingMoves = Object.entries(trainingGroups).flatMap(([slot, opening]) => [
  ...opening,
  ...Object.keys(practiceMoves).filter(id => practiceMoves[id].slot === slot),
].map(id => ({ id, slot, name: (attacks[id] ?? practiceMoves[id])?.name ?? 'Flame Breath · Guard-break combo' })));

/** Get the move definition for the current strike kind. */
const currentAttack = round => attacks[round.strikeKind];

/** Check whether a move is available for the next live turn. */
function canSchedule(kind, round) {
  return (attacks[kind] ?? practiceMoves[kind]).canSchedule?.(round) ?? true;
}
/** Resolve a move's category in this fight's configured loadout. */
export function moveSlot(moves, kind) {
  if (kind === moves.special) return 'special';
  return kind === moves.status ? 'status' : 'regular';
}
/** Add the mode-specific recovery to the full flame charge. */
function flameDelay(pace) {
  return flameChargeTime + pace.flamePause;
}

/** Read the current move's visible warning window in milliseconds. */
export function warningDuration(round) {
  return practiceMoves[round.strikeKind]?.tell ?? currentAttack(round).warningDuration(round);
}
/** Return the current move's hit rules for the round resolver. */
export const strikeOutcome = round => currentAttack(round).hit;

/** Keep the default attack pacing and reserve the full tell for each new move. */
function attackDelay(kind, pace, hpRatio) {
  const extraMove = practiceMoves[kind];
  if (extraMove?.slot === 'status') return extraMove.tell + shoutGap;
  if (extraMove?.slot === 'special') return extraMove.tell + 1200 + pace.flamePause;
  const move = attacks[kind] ?? attacks.laser;
  return hpRatio === undefined ? move.firstDelay(pace) : move.delay(pace, hpRatio);
}

/** Roll the eye-laser combo only when the boss has both moves equipped. */
function comboDeadline(kind, moves) {
  return attacks[kind]?.rollCombo && moves.regular === 'laser' ? undefined : Infinity;
}

/** Initialize attack pacing and choose an opening move or wait for a drill input. */
export function openingStrike(mode, waitForInput, now, bossMoves = riftbeastMoves, profile = bossProfiles.R) {
  const pace = bossPace[mode];
  const openingSpecial = !waitForInput && pace.openingFlame > 0 && canSchedule(bossMoves.special) &&
    Math.random() < pace.openingFlame;
  const strikeKind = openingSpecial ? bossMoves.special : bossMoves.regular;
  const delay = attackDelay(strikeKind, pace) + attackGapOffset(profile, null, moveSlot(bossMoves, strikeKind));
  // The first eye warning has up to three steps. Recovery modifiers never cut a tell.
  const minimumTell = warningDuration({ strikeKind, warningStart: 0 });
  return {
    pace,
    strike: waitForInput ? Infinity : now + Math.max(minimumTell, delay),
    profile,
    bossMoves,
    strikeKind,
    comboLaserAt: comboDeadline(strikeKind, bossMoves),
    turnsSinceStatus: 0,
  };
}

/** Find the active flame phase on the round clock, if one is charging. */
function flamePhase(round, now) {
  if (round.strikeKind !== 'flame' || now >= round.strike) return;
  const elapsed = now - (round.strike - flameChargeTime);
  if (elapsed >= 0) return flamePhases.find(phase => elapsed < phase.until);
}

/** Advance battle rotation or return a controlled drill to its waiting state. */
export function scheduleNextStrike(round, now, hp, maxHp) {
  if (round.lessonIndex !== null || round.training) {
    clearScheduledStrike(round);
    return;
  }
  const previousSlot = moveSlot(round.bossMoves, round.strikeKind);
  const { regular, special, status } = round.bossMoves;
  if (round.strikeKind === status) {
    round.strikeKind = round.afterStatus;
  } else {
    round.strikeKind = round.strikeKind === regular ? special : regular;
    round.turnsSinceStatus++;
    const statusInterval = hp <= 40 ? 3 : 4;
    if (round.turnsSinceStatus >= statusInterval) {
      round.turnsSinceStatus = 0;
      if (canSchedule(status, round)) {
        round.afterStatus = round.strikeKind;
        round.strikeKind = status;
      }
    }
  }
  if (round.strikeKind === special && !canSchedule(special, round)) round.strikeKind = regular;
  const move = currentAttack(round);
  if (move?.randomizeWarning) round.warningStart = randomWarningStart();
  const delay = attackDelay(round.strikeKind, round.pace, hp / maxHp);
  const gap = attackGapOffset(round.profile, previousSlot, moveSlot(round.bossMoves, round.strikeKind)) -
    (round.healthSwapUsed ? postSwapRecoveryReduction : 0);
  round.strike = now + Math.max(warningDuration(round), delay + gap);
  round.comboLaserAt = comboDeadline(round.strikeKind, round.bossMoves);
  if (round.strikeKind === 'swap') round.healthSwapUsed = true;
}

/** Report whether a boss strike is scheduled, including time before its tell. */
export function hasScheduledStrike(round) {
  return round.strike !== Infinity;
}

/** Return both boss attack timers to their idle state. */
export function clearScheduledStrike(round) {
  round.strike = Infinity;
  round.comboLaserAt = Infinity;
}

/** Start a queued move with its full tell and a deterministic combo if selected. */
export function scheduleTrainingStrike(round, kind, now) {
  if (!round.training || hasScheduledStrike(round)) return;
  const combo = kind === 'flame-combo';
  if (!combo && !Object.hasOwn(attacks, kind) && !Object.hasOwn(practiceMoves, kind)) return;
  round.practicePhase = null;
  round.strikeKind = combo ? 'flame' : kind;
  // Show the entire tell and leave out random combo rolls.
  round.warningStart = 0;
  round.comboLaserAt = Infinity;
  round.strike = now + warningDuration(round);
  if (combo) round.comboLaserAt = round.strike - comboLaserLeadTime;
}

/** Set up a repeatable flame drill with an optional guard-breaking eye shot. */
export function scheduleTutorialFlame(round, now, pause, guardBreak) {
  round.warningStart = 0;
  round.strike = now + flameChargeTime + pause;
  round.comboGuardBlocked = false;
  round.comboLaserAt = guardBreak ? round.strike - comboLaserLeadTime : Infinity;
}

/** Roll once at the start of a flame charge using the number of opened locks. */
export function updateFlameCombo(round, now) {
  // undefined means the combo roll is pending. Infinity means there is no
  // pending shot (none was rolled, it fired, or the charge was cancelled).
  // A finite value is the shot's deadline on the animation clock.
  if (round.comboLaserAt !== undefined || now < round.strike - flameChargeTime) return;
  const opened = round.locks.filter(lock => lock.done === lock.total).length;
  round.comboLaserAt = Math.random() < round.pace.comboOdds[opened]
    ? round.strike - comboLaserLeadTime : Infinity;
}

/** Consume the optional combo shot once its deadline is reached. */
export function takeDueComboLaser(round, now) {
  if (now >= round.comboLaserAt) {
    round.comboLaserAt = Infinity;
    return true;
  }
  return false;
}

/** Apply Slash or Laser cooling and report a regressed or cancelled charge. */
export function coolFlame(round, move, now, stage) {
  const phase = flamePhase(round, now);
  if (!phase || phase.name === 'white') return null;
  const drop = move === 'basic' ? 1 : move === 'beam' && stage > 0 ? stage + 1 : 0;
  if (!drop) return null;
  const priorIndex = flamePhases.indexOf(phase) - drop;
  if (priorIndex >= 0) {
    const priorStart = flamePhases[priorIndex - 1]?.until ?? 0;
    round.strike = now + flameChargeTime - priorStart;
    // Move a pending combo with the charge. A laser that fired stays spent.
    if (round.comboLaserAt < Infinity) round.comboLaserAt = round.strike - comboLaserLeadTime;
    return { cooledTo: flamePhases[priorIndex].name };
  }
  return { interrupted: true };
}

/** Map the time before release to the current eye warning and flash colour. */
function readEyeFlashes(round, now, fireAt) {
  const elapsed = eyeWarningDuration(round) - (fireAt - now);
  const eyeWarning = elapsed >= 0;
  const index = round.warningStart + Math.floor(elapsed / warningStep);
  return { eyeWarning, flash: eyeWarning && elapsed % warningStep < 235 ? warningColors[index] : null };
}

/** Describe the eye flash and optional HUD warning for a standalone laser. */
function readLaserTell(round, now, timing) {
  return {
    ...readEyeFlashes(round, now, round.strike),
    warning: timing.danger ? { message: 'Incoming eye lasers' } : null,
  };
}

/** Combine the flame charge cue with any eye shot and guard-reset guidance. */
function readFlameTell(round, now, timing, { guardBroken, guardBreakDrill }) {
  const flame = flamePhase(round, now);
  const eyes = readEyeFlashes(round, now, flame ? round.comboLaserAt : round.strike);
  if (!flame) {
    // The charge is not visible during the pause after the preceding attack.
    return { ...eyes, warning: timing.danger ? { message: 'Incoming eye lasers' } : null };
  }
  const hint = eyes.eyeWarning ? 'Guard the eye lasers first.' :
    guardBroken ? 'Release, then guard again.' :
      now < round.strikeNoticeUntil && round.strikeNotice.startsWith('Eye laser hit') ? round.strikeNotice : undefined;
  const message = guardBreakDrill ? (round.comboLaserAt < Infinity ? 'Guard twice' : 'Guard the flames') : flame.hint;
  return {
    ...eyes,
    flame: { ...flame, charge: timing.elapsed / timing.duration },
    warning: { label: eyes.eyeWarning ? 'Flame + eye lasers' : 'Flamethrower', message, hint },
  };
}

/** Describe the inhale and warning while leaving the release pause visually clear. */
function readShoutTell(round, now, { danger, elapsed }) {
  return {
    inhale: danger && elapsed < shoutInhale ? elapsed / shoutInhale : null,
    warning: danger ? {
      label: 'Shockwave shout', message: 'Incoming shout', hint: 'Gold Aura absorbs it.', showGuardPose: false,
    } : null,
  };
}

/** Build a single frame of boss cues from the active move and strike deadline. */
export function attackTell(round, now, options = {}) {
  const practice = practiceMoves[round.strikeKind];
  const phase = round.practicePhase;
  const duration = phase?.duration ?? warningDuration(round);
  const elapsed = duration - (round.strike - now);
  const timing = { danger: elapsed >= 0, duration, elapsed };
  return {
    danger: timing.danger, eyeWarning: false, flash: null, flame: null, inhale: null,
    ...(practice ? {
      practice: timing.danger ? {
        kind: round.strikeKind, phase: phase?.name ?? 'tell', progress: Math.min(1, elapsed / duration),
        side: phase?.side, remaining: phase?.count ? 3 - phase.count : undefined, piercing: phase?.piercing,
      } : null,
      warning: timing.danger ? { label: practice.name, message: phase?.message ?? practice.hint, showGuardPose: false } : null,
    } : currentAttack(round).tell(round, now, timing, options)),
  };
}
