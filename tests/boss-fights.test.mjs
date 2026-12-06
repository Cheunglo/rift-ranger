import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trainingMoves } from '../boss-attacks.mjs';
import { parseFightId, rollFight } from '../boss-fights.mjs';
import { bossHit, bossLocksForOrder } from '../boss-locks.mjs';

test('a shared ID restores the body, move set, and exact gate requirements', () => {
  const fight = parseFightId(' rr1-t-lfs-pls ');
  assert.equal(fight.id, 'RR1-T-LFS-PLS');
  assert.equal(fight.body.name, 'Barkjaw');
  assert.deepEqual(fight.moves, { regular: 'laser', special: 'flame', status: 'shout' });
  const locks = bossLocksForOrder(fight.lockOrder);
  assert.deepEqual(locks.map(({ hp, move, total }) => [hp, move, total]), [
    [40, 'power', 2], [20, 'beam', 4], [10, 'basic', 6],
  ]);
  locks[0].done++;
  assert.equal(bossLocksForOrder(fight.lockOrder)[0].done, 0);
});

test('a random fight rolls the body and loadout and can be replayed', () => {
  for (const [random, expected] of [[() => .12, 'Barkjaw'], [() => .23, 'Iron Beetle'], [() => .95, 'Moon Owl']]) {
    const fight = rollFight('random', random);
    assert.equal(fight.body.name, expected);
    assert.deepEqual(parseFightId(fight.id), fight);
  }

  const rolls = [.12, .99, .99, 0];
  const fight = rollFight('random', () => rolls.shift());
  assert.equal(fight.id, 'RR1-T-LFC-SPL');
  assert.deepEqual(fight.moves, { regular: 'laser', special: 'flame', status: 'confusion' });
  assert.deepEqual(parseFightId(fight.id), fight);
  assert.equal(rollFight('T', () => .99).id, 'RR1-T-LFS-SPL');
});

test('random fights can select every loadout except the default trio', () => {
  const choices = { regular: new Set(), special: new Set(), status: new Set() };
  const loadouts = new Set();
  const loadoutCount = 7 ** 3 - 1;
  for (let index = 0; index < loadoutCount; index++) {
    const rolls = [0, 0, 0, (index + .5) / loadoutCount];
    const { id, moves } = rollFight('random', () => rolls.shift());
    loadouts.add(id.split('-')[2]);
    for (const slot of Object.keys(choices)) choices[slot].add(moves[slot]);
  }
  assert.equal(loadouts.size, loadoutCount);
  assert.equal(loadouts.has('LFS'), false);
  for (const [slot, moves] of Object.entries(choices)) {
    assert.deepEqual(moves, new Set(trainingMoves.filter(move => move.slot === slot && move.id !== 'flame-combo').map(move => move.id)));
  }
});

test('reject unsupported versions, unknown parts, and repeated lock moves', () => {
  for (const id of ['RR2-R-LFS-SPL', 'RR1-X-LFS-SPL', 'RR1-R-XYZ-SPL', 'RR1-B-LFS-SSL', 'RR1-T-LFS-SPL-x', 'RR1-B-LFS-SPL', 'RR1-T-LFS-SSPL', 'RR1-B-LFS-PSSL', 'RR1-G-LFS-SPL', 'RR1-G-LFS-SS', 'RR1-T-LFS-SP']) {
    assert.equal(parseFightId(id), null);
  }
});

test('every released body has a stable RR1 body letter', () => {
  const names = {
    R: 'The Riftbeast', T: 'Barkjaw', B: 'Iron Beetle', H: 'The Duelist',
    D: 'Rift Raccoon', S: 'Coilfang', G: 'Rift Slime', W: 'Tidewhale', O: 'Moon Owl',
  };
  for (const [body, name] of Object.entries(names)) {
    assert.equal(parseFightId('RR1-' + body + '-LFS-' + (body === 'B' ? 'SSPL' : body === 'G' ? 'SL' : 'SPL')).body.name, name);
  }
});

test('Iron Beetle stores the extra lock before the three standard locks', () => {
  const fight = parseFightId('RR1-B-LFS-PSPL');
  const locks = bossLocksForOrder(fight.lockOrder, fight.profile);
  assert.deepEqual(locks.map(({ hp, move, total }) => [hp, move, total]), [
    [65, 'power', 2], [40, 'basic', 2], [20, 'power', 4], [10, 'beam', 6],
  ]);
});

test('Rift Slime replays two unique locks and retains the final 10 HP gate', () => {
  const rolled = rollFight('G', () => .9);
  assert.match(rolled.id, /^RR1-G-LFS-[SPL]{2}$/);
  assert.deepEqual(parseFightId(rolled.id), rolled);
  const fight = parseFightId('RR1-G-LFS-PL');
  assert.equal(fight.profile.maxHp, 150);
  const locks = bossLocksForOrder(fight.lockOrder, fight.profile);
  assert.deepEqual(locks.map(({ hp, move, total }) => [hp, move, total]), [
    [40, 'power', 2], [10, 'beam', 6],
  ]);
  assert.equal(bossHit(locks, 150, 130, 'power').hp, 40);
  assert.equal(bossHit(locks, 40, 10, 'power').lock.done, 2);
  const nextHit = bossHit(locks, 40, 35, 'beam', 1);
  assert.equal(nextHit.hp, 10);
  assert.equal(nextHit.lock.done, 1);
});
