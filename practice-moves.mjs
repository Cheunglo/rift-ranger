// These boss moves share their combat rules between battles and Training.
export const breakableShotFlight = { flight: 1050, approach: 1150 };
export const grabTiming = { hold: 3100, pause: 600, throw: 360 };

/** Lift over most of the struggle window, then hold at the top before release. */
export function grabLift(elapsed) {
  const rise = Math.max(0, Math.min(1, elapsed / (grabTiming.hold - grabTiming.pause)));
  return 14 + 94 * rise * rise * (3 - 2 * rise);
}

export const practiceMoves = {
  needle: { name: 'Needle', slot: 'regular', tell: 950, hint: 'Charge Aura, or Block with gold Aura.', damage: 11 },
  aftershock: { name: 'Aftershock', slot: 'regular', tell: 1100, hint: 'Block both ground pulses.', damage: 9 },
  rapid: { name: 'Rapid Fire', slot: 'regular', tell: 950, hint: 'Block the whole burst.', damage: 6 },
  slash: { name: 'Basic Slash', slot: 'regular', tell: 850, hint: 'Block the swing.', damage: 13 },
  shot: { name: 'Breakable Shot', slot: 'regular', tell: 750, hint: 'Slash the orb in flight, or Block the shot.', damage: 15 },
  counter: { name: 'Counter Stance', slot: 'regular', tell: 2200, hint: 'Wait out the shield, or guard after triggering a counter.', damage: 17 },
  grab: { name: 'Directional Grab', slot: 'special', tell: 1200, hint: 'Raise only the matching arm.', damage: 22 },
  meteor: { name: 'Meteor', slot: 'special', tell: 1650, hint: 'Hold Powerwave / Heal to catch. Then use Laser with Aura.', damage: 20 },
  cocoon: { name: 'Regen Cocoon', slot: 'special', tell: 550, hint: 'Break the shell with a Powerwave.' },
  reflect: { name: 'Reflect', slot: 'special', tell: 300, hint: 'Wait for the silver rim to disappear.' },
  swap: {
    name: 'Health Swap', slot: 'special', tell: 2000, hint: 'Interrupt the heart with Laser.',
    canSchedule: round => Boolean(round?.locks.at(-1)?.engaged && !round.healthSwapUsed &&
      round.hp.player > round.hp.enemy && round.hp.enemy < round.maxHp.enemy),
  },
  steal: { name: 'Aura Steal', slot: 'special', tell: 1150, hint: 'Block the suction.', damage: 8 },
  confusion: { name: 'Confusion', slot: 'status', tell: 1450, hint: 'Heal through the shuffled controls.' },
  smoke: {
    name: 'Smokescreen', slot: 'status', tell: 1150, hint: 'Clear the smoke with four Slashes.',
    canSchedule: round => !round.smoke,
  },
  web: { name: 'Web', slot: 'status', tell: 1200, hint: 'Block the web, or struggle to break its strands.' },
  poison: { name: 'Poison', slot: 'status', tell: 1400, hint: 'Block the goop. Heal to clear Poison.' },
  rotation: { name: 'Arena Rotation', slot: 'status', tell: 800, hint: 'Start Block to turn left or Slash to turn right.' },
  marked: { name: 'Marked', slot: 'status', tell: 1150, hint: 'Gold Aura prevents new Marks. A successful Block removes one.' },
};
