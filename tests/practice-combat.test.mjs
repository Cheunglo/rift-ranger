import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attackTell, trainingMoves } from '../boss-attacks.mjs';
import { parseFightId } from '../boss-fights.mjs';
import { createCombatRound } from '../combat-round.mjs';
import { grabLift, grabTiming } from '../practice-moves.mjs';

const idle = () => null;
const media = { readPose: idle, readAudio: idle };

/** Run combat on a deterministic frame clock with the real wind-ups. */
function runCombat(session, id, mode, devices = media) {
  let clock = 0;
  const impacts = [];
  const fight = parseFightId(id);
  const round = createCombatRound({ mode, session, fight, now: clock }, {
    health: idle, aura: idle, stock: idle, locks: idle, pose: idle, shaken: idle, burning: idle,
    effect(kind, now, detail) { impacts.push({ kind, now, detail }); },
  });
  round.initialize();

  /** Advance simulated time while servicing the same queue as the frame loop. */
  function advance(ms) {
    const end = clock + ms;
    while (clock < end) {
      clock = Math.min(end, clock + 10);
      if (round.step(clock, devices)) round.continueTraining(clock);
    }
  }

  /** Hold an action through its normal wind-up and release it. */
  function hold(action, ms = 210) {
    round.press(action, clock);
    advance(ms);
    round.release(action, clock);
  }

  /** Start a hold that lasts across arbitrary frame advances. */
  function start(action) {
    round.press(action, clock);
  }

  /** Release a held input at the current simulated time. */
  function stop(action) {
    round.release(action, clock);
  }

  /** Briefly press an action and cancel before commitment. */
  function tap(action) {
    hold(action, 10);
  }

  /** Queue one or more moves at the current time. */
  function queue(...moves) {
    round.enqueue(moves, clock);
    advance(10);
  }

  /** Inspect the current tell without relying on presentation text. */
  function cue() {
    return attackTell(round.state, clock).practice;
  }

  return { ...round, isBusy: () => round.trainingBusy, advance, hold, start, stop, tap, queue, cue, impacts };
}

function training() {
  return runCombat('training', 'RR1-R-LFS-SPL', 'keyboard');
}

test('a live loadout resumes rotation after gold camera Aura blocks Marked', () => {
  const round = runCombat('battle', 'RR1-R-RRK-SPL', 'camera');
  assert.equal(round.state.strikeKind, 'rapid');
  round.advance(7000);
  assert.equal(round.state.strikeKind, 'rapid');
  assert.equal(round.state.turnsSinceStatus, 0);
  assert.equal(round.cue().phase, 'burst');
  round.advance(580);
  assert.equal(round.state.strikeKind, 'reflect');
  assert.equal(round.state.turnsSinceStatus, 1);
  round.advance(21_000);
  assert.equal(round.auraForDraw().auraStage, 3);
  assert.equal(round.state.marks, 0);
  assert(round.impacts.some(({ detail }) => detail?.kind === 'marked' && detail.outcome === 'absorb'));
  assert.equal(round.state.strikeKind, 'rapid');
  assert.equal(round.state.practicePhase, null);
  assert.equal(round.state.locks.length, 3);
  assert.equal(round.state.damageTaken, 36);
});

test('live Health Swap waits for the final lock, keeps lock credits, and fires only once', () => {
  const round = runCombat('battle', 'RR1-R-BHS-SPL', 'camera');
  round.advance(7000);
  assert.equal(round.state.strikeKind, 'slash');
  const [first, second, final] = round.state.locks;
  first.done = first.total;
  second.done = second.total;
  final.engaged = true;
  final.done = 2;
  round.state.hp.enemy = 10;
  round.state.nextHeal = Infinity;
  round.advance(6600);
  assert.equal(round.state.strikeKind, 'swap');
  round.advance(4200);
  assert.equal(round.state.hp.enemy, 74);
  assert.equal(round.state.hp.player, 10);
  assert.equal(final.done, 2);
  assert.equal(round.state.strike - 17_800, 5383);
  round.state.hp.player = 100;
  round.advance(5390);
  assert.equal(round.state.strikeKind, 'shout');
  round.advance(920);
  assert.equal(round.state.strikeKind, 'slash');
});

test('a complete Cocoon reopens only the most recently cleared lock it reaches', () => {
  const round = runCombat('battle', 'RR1-R-BCS-SPL', 'camera');
  const [first, second, final] = round.state.locks;
  Object.assign(first, { done: first.total, engaged: true, openedAt: 1000 });
  Object.assign(second, { done: second.total, engaged: true, openedAt: 2000 });
  final.done = 2;
  round.state.hp.enemy = 15;
  round.state.nextHeal = Infinity;
  round.advance(11_040);
  assert.equal(round.state.hp.enemy, 27);
  assert.equal(second.done, second.total);
  round.advance(1710);
  assert.equal(round.state.hp.enemy, 43);
  assert.equal(first.done, first.total);
  assert.equal(second.done, 0);
  assert.equal(final.done, 2);
  assert.equal(round.state.powerCharges, 0);
});

test('gold Block against Needle banks a Powerwave for live locks without spending Aura', () => {
  const round = runCombat('battle', 'RR1-R-NMK-PSL', 'camera');
  round.hold('aura', 5700);
  round.hold('guard', 1300);
  assert.equal(round.state.hp.player, 100);
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.auraMs, 5600);
  assert.equal(round.state.locks[0].move, 'power');
});

test('all 21 moves and the Flame combo complete a standalone practice queue', () => {
  assert.equal(trainingMoves.length, 22);
  assert.deepEqual(Object.fromEntries(['regular', 'special', 'status'].map(slot => [
    slot, trainingMoves.filter(move => move.slot === slot && move.id !== 'flame-combo').length,
  ])), { regular: 7, special: 7, status: 7 });
  for (const move of trainingMoves) {
    const round = training();
    round.queue(move.id);
    assert.equal(round.isBusy(), true, move.name);
    round.advance(10_000);
    assert.equal(round.state.finished, undefined, move.name);
    assert.equal(round.isBusy(), false, move.name);
    assert.equal(round.state.strike, Infinity, move.name);
    assert.deepEqual(round.state.locks, []);
  }
});

test('Marks apply through guard, chip per blocked bolt, and disappear at zero', () => {
  const marked = training();
  marked.queue('marked', 'marked', 'rapid');
  marked.hold('guard', 1200);
  assert.equal(marked.state.marks, 1);
  marked.advance(2020);
  assert.equal(marked.state.marks, 2);
  marked.hold('guard', 2600);
  assert.equal(marked.state.marks, 0);
  assert.equal(marked.state.hp.player, 100);
  assert.equal(marked.state.powerCharges, 1);
  assert.equal(marked.impacts.filter(({ detail }) => detail?.outcome === 'chip').length, 2);

  const gold = training();
  gold.hold('aura', 5700);
  gold.queue('marked');
  gold.advance(1200);
  assert.equal(gold.state.marks, 0);
  assert.equal(gold.state.auraMs, 5600);
});

test('each unblocked hit applies the Mark bonus and leaves the stacks in place', () => {
  const round = training();
  round.queue('marked', 'marked', 'rapid');
  round.advance(5800);
  assert.equal(round.state.marks, 2);
  assert.equal(round.state.hp.player, 100 - 3 * (6 + 2 * 3));

  round.queue('slash');
  round.hold('guard', 1000);
  assert.equal(round.state.marks, 1);
  assert.equal(round.state.hp.player, 64);
});

test('web consumes quick taps and smoke preserves ranged resources until four Slashes', () => {
  const round = training();
  round.hold('aura', 2550);
  round.queue('web', 'smoke');
  round.advance(1200);
  assert.equal(round.state.restraint.remaining, 4);
  round.hold('aura', 100);
  const struggleActions = ['guard', 'basic', 'power', 'beam'];
  for (const action of struggleActions) round.tap(action);
  assert.deepEqual(
    round.impacts.filter(({ detail }) => detail?.outcome === 'struggle').map(({ detail }) => detail.detail.action),
    struggleActions,
  );
  assert.equal(round.state.restraint, null);
  assert.equal(round.state.hp.enemy, 100);
  round.advance(2400);
  assert.equal(round.state.smoke, 4);
  round.hold('beam');
  assert.ok(round.state.auraMs >= 2400);
  for (let i = 0; i < 4; i++) round.hold('basic');
  assert.equal(round.state.smoke, 0);
  assert.equal(round.state.hp.enemy, 100);
  round.hold('beam');
  assert.ok(round.state.hp.enemy < 100);
});

test('Meteor holds the queue and accepts a cyan release without spending a wave', () => {
  const round = training();
  round.queue('meteor', 'slash');
  round.advance(1660);
  assert.equal(round.cue().phase, 'catch');
  round.hold('power');
  assert.equal(round.cue().phase, 'held');
  round.hold('aura', 950);
  round.hold('beam');
  assert.equal(round.state.hp.enemy, 100);
  assert.equal(round.state.auraMs, 0);
  assert.equal(round.state.powerCharges, 0);
  round.advance(1800);
  assert.equal(round.state.hp.player, 87);
});

test('committed Slash, Powerwave and Laser stay posed until release and fire once per hold', () => {
  const round = training();
  round.state.powerCharges = 2;
  round.hold('aura', 900);
  for (const [action, effect, pose] of [
    ['basic', 'basic', { left: false, right: true, beam: false }],
    ['power', 'power', { left: true, right: true, beam: false }],
    ['beam', null, { left: false, right: false, beam: true }],
  ]) {
    round.start(action);
    round.advance(210);
    const hp = round.state.hp.enemy;
    round.advance(1000);
    assert.deepEqual(round.heldPoseForDraw(), pose, action);
    assert.equal(round.state.hp.enemy, hp, action);
    if (effect) assert.equal(round.impacts.filter(hit => hit.kind === effect).length, 1, action);
    round.stop(action);
    assert.deepEqual(round.heldPoseForDraw(), { left: false, right: false, beam: false }, action);
  }
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.auraMs, 0);
});

test('Powerwave held through Meteor descent catches it without spending stock or attacking', () => {
  const round = training();
  round.state.powerCharges = 1;
  round.queue('meteor');
  round.start('power');
  round.advance(1660);
  assert.equal(round.cue().phase, 'catch');
  round.advance(650);
  assert.equal(round.cue().phase, 'held');
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.hp.enemy, 100);
  assert.equal(round.state.hp.player, 100);
  round.stop('power');

  const released = training();
  released.queue('meteor');
  released.hold('power', 1200);
  released.advance(1120);
  assert.equal(released.state.hp.player, 80);
  assert.equal(released.isBusy(), false);
});

test('Directional Grab checks the committed arm at contact, including long Slash holds', () => {
  const round = training();
  round.queue('grab');
  assert.equal(round.cue().side, 1);
  round.start('basic');
  round.advance(1250);
  assert.equal(round.state.restraint, undefined);
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.impacts.filter(hit => hit.kind === 'basic').length, 1);
  round.stop('basic');

  round.queue('grab');
  assert.equal(round.cue().side, -1);
  round.hold('guard', 1250);
  assert.equal(round.state.restraint, undefined);
  assert.equal(round.state.hp.player, 100);
  assert.equal(round.state.powerCharges, 2);
  assert.deepEqual(
    round.impacts.filter(({ detail }) => detail?.kind === 'grab' && detail.outcome === 'block')
      .map(({ detail }) => detail.detail),
    [1, -1],
  );

  const released = training();
  released.queue('grab');
  released.hold('basic', 700);
  released.advance(550);
  assert.equal(released.state.restraint.kind, 'grab');
  assert.deepEqual(released.heldPoseForDraw(), {});
});

test('three fresh struggle inputs still let the Ranger drop safely during the pause', () => {
  const round = training();
  round.queue('grab');
  round.advance(1200);
  assert.equal(round.state.restraint.remaining, 3);
  assert(grabLift(1500) > grabLift(500));
  assert.equal(grabLift(grabTiming.hold - grabTiming.pause), grabLift(grabTiming.hold));

  round.hold('aura', 400);
  assert.equal(round.state.restraint.remaining, 3);
  round.tap('guard');
  round.tap('basic');
  assert.equal(round.state.restraint.remaining, 1);
  round.advance(grabTiming.hold - 600);
  assert.equal(round.cue().phase, 'held');
  round.tap('beam');
  assert.equal(round.state.restraint, null);
  assert.equal(round.state.playerFall.kind, 'grab-escape');
  assert.equal(round.state.hp.player, 100);
  assert.equal(round.isBusy(), false);
  assert.equal(round.state.beamFlash, undefined);
});

test('a missed Grab escape locks out inputs during the throw and deals damage on landing', () => {
  const round = training();
  round.queue('grab');
  round.advance(1200 + grabTiming.hold);
  assert.equal(round.cue().phase, 'throw');
  assert.equal(round.state.hp.player, 100);
  for (const input of ['guard', 'basic', 'beam']) round.tap(input);
  assert.equal(round.state.restraint.remaining, 3);
  round.advance(grabTiming.throw - 50);
  assert.equal(round.state.hp.player, 100);
  round.advance(20);
  assert.equal(round.state.hp.player, 78);
  assert.equal(round.state.restraint, null);
  assert.equal(round.state.playerFall.kind, 'grab');
  assert.equal(round.isBusy(), false);
  round.hold('basic');
  assert(round.impacts.some(({ kind }) => kind === 'basic'));
});

test('Breakable Shot meets the shield first and stays slashable on its way to the Ranger', () => {
  const blocked = training();
  blocked.queue('shot');
  blocked.advance(1450);
  blocked.hold('guard', 450);
  assert.equal(blocked.state.hp.player, 100);
  assert.equal(blocked.state.powerCharges, 1);
  assert.equal(blocked.isBusy(), false);

  const missed = training();
  missed.queue('shot');
  missed.advance(1810);
  assert.equal(missed.cue().phase, 'approach');
  assert.equal(missed.state.hp.player, 100);
  missed.hold('guard', 1100);
  assert.equal(missed.state.hp.player, 100);
  missed.advance(50);
  assert.equal(missed.state.hp.player, 85);
  assert.equal(missed.state.powerCharges, 0);

  const cut = training();
  cut.queue('shot');
  cut.advance(2100);
  cut.hold('basic');
  assert.equal(cut.isBusy(), false);
  assert.equal(cut.state.hp.enemy, 100);
  assert.equal(cut.state.hp.player, 100);
  assert(cut.impacts.some(({ detail }) => detail?.outcome === 'break' && detail.detail.phase === 'approach'));
});

test('the delayed Aftershock pulse, Counter retaliation and Reflect return have their own deadlines', () => {
  const round = training();
  round.queue('aftershock');
  round.advance(1060);
  round.advance(80);
  assert.equal(round.state.hp.player, 91);
  const fall = round.state.playerFall;
  assert.equal(fall.kind, 'aftershock');
  round.hold('guard', 850);
  assert.equal(round.state.hp.player, 91);
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.playerFall, fall);
  const pulses = round.impacts.filter(({ detail }) => detail?.kind === 'aftershock');
  assert.deepEqual(pulses.map(({ detail }) => detail.outcome), ['hit', 'block']);
  assert.equal(pulses[1].now - pulses[0].now, 800);
  round.queue('counter');
  round.hold('basic');
  assert.equal(round.state.hp.enemy, 100);
  assert.equal(round.cue().phase, 'retaliate');
  round.hold('guard', 710);
  assert.equal(round.state.hp.player, 91);
  round.queue('reflect');
  round.advance(310);
  round.hold('basic');
  assert.equal(round.state.hp.enemy, 100);
  round.advance(1100);
  assert.ok(round.state.hp.player < 91);
});

test('Reflect banks a Powerwave for each blocked return', () => {
  const round = training();
  round.queue('reflect');
  round.advance(310);
  for (let i = 1; i <= 2; i++) {
    round.hold('basic');
    round.hold('guard', 1120);
    assert.equal(round.state.powerCharges, i);
  }
  assert.equal(round.state.hp.player, 100);

  const missed = training();
  missed.queue('reflect');
  missed.advance(310);
  missed.hold('basic');
  missed.advance(1120);
  assert.equal(missed.state.hp.player, 90);
  assert.equal(missed.state.powerCharges, 0);

  const wave = training();
  wave.state.powerCharges = 1;
  wave.queue('reflect');
  wave.advance(310);
  wave.hold('power');
  assert.equal(wave.state.powerCharges, 0);
  wave.hold('guard', 1120);
  assert.equal(wave.state.powerCharges, 1);

  const gold = training();
  gold.hold('aura', 5650);
  gold.queue('reflect');
  gold.advance(310);
  gold.hold('beam');
  gold.start('guard');
  gold.advance(1120);
  assert.equal(gold.state.powerCharges, 1);
  assert.equal(gold.state.hp.player, 84);
  assert.equal(gold.state.keyboardGuardBroken, true);
  gold.stop('guard');
});

test('Reflect warns before the third return, which pierces a formed shield', () => {
  const round = training();
  round.queue('reflect');
  round.advance(310);
  round.hold('basic');
  round.hold('basic');
  assert.equal(round.cue().piercing, true);
  round.hold('basic');
  assert.equal(round.cue().piercing, false);
  const piercing = round.state.reflected[2];
  assert.equal(piercing.piercing, true);
  round.hold('basic');
  round.start('guard');
  round.advance(700);
  assert.equal(round.state.keyboardGuard, true);
  assert.equal(round.state.powerCharges, 2);
  assert.equal(round.state.hp.player, 100);
  round.advance(210);
  assert.equal(round.state.hp.player, 100 - piercing.damage * 2);
  assert.equal(round.state.powerCharges, 2);
  round.advance(210);
  assert.equal(round.state.powerCharges, 3);
  assert.equal(round.state.hp.player, 100 - piercing.damage * 2);
  round.stop('guard');

  round.advance(1650);
  round.queue('reflect');
  round.advance(310);
  round.hold('basic');
  round.hold('guard', 1120);
  assert.equal(round.cue().piercing, false);
  assert.equal(round.state.powerCharges, 4);
});

test('a camera player can lower their Slash arm and then raise a guard before Reflect returns', () => {
  let raisedArm = 'right';
  const devices = {
    readAudio: idle,
    readPose() {
      const points = [];
      for (const [side, shoulder, wrist, x] of [['left', 11, 15, .35], ['right', 12, 16, .65]]) {
        points[shoulder] = { x, y: .55, visibility: 1 };
        points[wrist] = { x, y: raisedArm === side ? .30 : .72, visibility: 1 };
      }
      return { points };
    },
  };
  const round = runCombat('training', 'RR1-R-LFS-SPL', 'camera', devices);
  raisedArm = null;
  round.queue('reflect');
  round.advance(310);
  raisedArm = 'right';
  round.advance(140);
  const reflection = round.state.reflected[0];
  assert.equal(reflection.at - reflection.start, 1100);
  raisedArm = null;
  round.advance(640);
  assert.equal(round.state.hp.player, 100);
  raisedArm = 'left';
  round.advance(470);
  assert.equal(round.state.hp.player, 100);
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.reflected.length, 0);
});

test('Reflect keeps a late return queued after the silver rim goes out', () => {
  const round = training();
  round.queue('reflect', 'grab');
  round.advance(3040);
  round.hold('basic');
  const reflection = round.state.reflected[0];
  round.advance(580);
  assert.equal(round.cue().phase, 'drain');
  assert.equal(round.state.reflected[0], reflection);
  round.hold('guard', 550);
  assert.equal(round.state.powerCharges, 1);
  assert.equal(round.state.hp.player, 100);
  assert.equal(round.impacts.find(({ detail }) => detail?.outcome === 'return-block').now, reflection.at);
});

test('Confusion leaves Aura in place and Heal through its remapped control clears it', () => {
  const round = training();
  round.queue('confusion');
  round.advance(1500);
  assert.equal(Object.keys(round.state.confusion).length, 4);
  for (const [source, mapped] of Object.entries(round.state.confusion)) assert.notEqual(source, mapped);
  const swap = Object.entries(round.state.confusion).find(([, action]) => action === 'power')[0];
  round.hold('aura', 900);
  round.hold(swap);
  assert.equal(round.state.confusion, null);
  assert.equal(round.state.auraMs, 0);
});

test('rotation waits for the follow-up move and responds to a feint on a fresh input', () => {
  const round = training();
  round.queue('rotation', 'slash');
  round.advance(1500);
  const angle = round.state.rotation;
  assert.ok([90, 180, 270].includes(Math.abs(angle)));
  round.tap('guard');
  assert.equal(round.state.rotation, angle);
  round.advance(1800);
  round.tap('guard');
  assert.equal(round.state.rotation, angle - 90);
  assert.equal(round.state.keyboardGuard, false);
});
