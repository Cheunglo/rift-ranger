import { bossBodies } from './boss-bodies.mjs?v=82';
import { riftbeastMoves } from './boss-attacks.mjs?v=97';
import { baseLockThresholds, createBossLocks } from './boss-locks.mjs?v=64';
import { bossProfiles } from './boss-profiles.mjs?v=64';

// Codes store a literal configuration, independent of the random number generator.
// RR1 selects the body profile. Locks are encoded in HP order, with any extra
// lock first. The remaining lock types must be distinct.
const moveCodes = {
  regular: { L: 'laser', N: 'needle', A: 'aftershock', R: 'rapid', B: 'slash', S: 'shot', C: 'counter' },
  special: { F: 'flame', G: 'grab', M: 'meteor', C: 'cocoon', R: 'reflect', H: 'swap', A: 'steal' },
  status: { S: 'shout', C: 'confusion', M: 'smoke', W: 'web', P: 'poison', R: 'rotation', K: 'marked' },
};
const moveSlots = Object.entries(moveCodes);
const defaultMoveCode = moveSlots.map(([slot, codes]) =>
  Object.keys(codes).find(code => codes[code] === riftbeastMoves[slot])).join('');
const randomMoveCodes = moveSlots.reduce(
  (prefixes, [, codes]) => prefixes.flatMap(prefix => Object.keys(codes).map(code => prefix + code)),
  [''],
).filter(code => code !== defaultMoveCode);
const lockCodes = { S: 'basic', P: 'power', L: 'beam' };
const codesByMove = Object.fromEntries(Object.entries(lockCodes).map(([code, move]) => [move, code]));
const lockLetters = Object.keys(lockCodes);

/** Validate a shared fight ID and resolve its body, loadout, and ordered locks. */
export function parseFightId(input) {
  const id = input.trim().toUpperCase();
  const match = /^RR1-([A-Z])-([A-Z]{3})-([SPL]{2,4})$/.exec(id);
  if (!match) return null;
  const [, bodyCode, moveCode, lockOrder] = match;
  if (!Object.hasOwn(bossBodies, bodyCode)) return null;
  const moves = {};
  for (const [index, [slot, codes]] of moveSlots.entries()) {
    const move = codes[moveCode[index]];
    if (!move) return null;
    moves[slot] = move;
  }
  const profile = bossProfiles[bodyCode];
  const standardCount = (profile.lockThresholds ?? baseLockThresholds).length;
  const lockCount = standardCount + Number(Boolean(profile.extraLock));
  if (lockOrder.length !== lockCount || new Set(lockOrder.slice(-standardCount)).size !== standardCount) return null;
  return { id, body: bossBodies[bodyCode], profile, moves, lockOrder: [...lockOrder].map(code => lockCodes[code]) };
}

/** Roll a fight, optionally excluding the previous fight's loadout from a random roll. */
export function rollFight(bodyCode = 'R', random = Math.random, previousFightId) {
  const bodies = Object.keys(bossBodies);
  const chosen = bodyCode === 'random' ? bodies[Math.floor(random() * bodies.length)] : bodyCode;
  const profile = bossProfiles[chosen];
  const extra = profile.extraLock ? lockLetters[Math.floor(random() * lockLetters.length)] : '';
  const standardCount = (profile.lockThresholds ?? baseLockThresholds).length;
  const lockOrder = createBossLocks(random).slice(0, standardCount).map(lock => codesByMove[lock.move]).join('');
  const previousMoveCode = previousFightId?.trim().toUpperCase().split('-')[2];
  const choices = previousMoveCode ? randomMoveCodes.filter(code => code !== previousMoveCode) : randomMoveCodes;
  const moveCode = bodyCode === 'random'
    ? choices[Math.floor(random() * choices.length)]
    : defaultMoveCode;
  return parseFightId('RR1-' + chosen + '-' + moveCode + '-' + extra + lockOrder);
}
