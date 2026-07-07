// Run: node --experimental-default-type=module engine.test.js
import { startHand, act, options, buildPots, award, potTotal } from './engine.js';
import assert from 'node:assert';

// --- side pots: 3-way all-in for different amounts ----------------------------
{
  // committed: A=100, B=60, C=30, all not folded
  const players = [
    { name: 'A', committed: 100, folded: false },
    { name: 'B', committed: 60, folded: false },
    { name: 'C', committed: 30, folded: false },
  ];
  const pots = buildPots(players);
  // layer 30: 3*30=90 (A,B,C) | layer 30-60: 2*30=60 (A,B) | layer 60-100: 40 (A)
  assert.deepEqual(pots, [
    { amount: 90, eligible: ['A', 'B', 'C'] },
    { amount: 60, eligible: ['A', 'B'] },
    { amount: 40, eligible: ['A'] },
  ]);
  assert.equal(pots.reduce((t, p) => t + p.amount, 0), 190);
}

// --- folded player's chips stay in pot but they can't win ---------------------
{
  const players = [
    { name: 'A', committed: 50, folded: false },
    { name: 'B', committed: 50, folded: true },  // called then folded? folds keep chips
    { name: 'C', committed: 20, folded: false },
  ];
  const pots = buildPots(players);
  assert.equal(pots.reduce((t, p) => t + p.amount, 0), 120);
  // B never eligible
  assert.ok(pots.every((p) => !p.eligible.includes('B')));
}

// --- full hand: blinds, calls, checks to showdown -----------------------------
{
  const seats = [
    { name: 'A', stack: 1000 },
    { name: 'B', stack: 1000 },
    { name: 'C', stack: 1000 },
  ];
  let s = startHand(seats, 0, 5, 10); // button A → B=SB, C=BB, A acts first
  assert.equal(potTotal(s), 15);
  assert.equal(s.players[1].streetBet, 5);  // B small blind
  assert.equal(s.players[2].streetBet, 10); // C big blind
  assert.equal(s.toAct, 0);                  // A (UTG, left of BB)

  s = act(s, 'call');                 // A calls 10
  s = act(s, 'call');                 // B completes to 10
  s = act(s, 'check');                // C (BB) checks option → flop
  assert.equal(s.street, 1);
  assert.equal(potTotal(s), 30);
  // first to act on flop is left of button = B
  assert.equal(s.players[s.toAct].name, 'B');

  // check around each street to river then showdown
  for (let st = 1; st <= 3; st++) {
    s = act(s, 'check'); s = act(s, 'check'); s = act(s, 'check');
  }
  assert.ok(s.pots, 'reached showdown');
  assert.equal(s.pots.length, 1);
  assert.equal(s.pots[0].amount, 30);

  s = award(s, [['A']]);
  assert.ok(s.done);
  assert.equal(s.players[0].stack, 1000 - 10 + 30); // A: lost 10, won 30
  assert.equal(s.winners.A, 30);
}

// --- min-raise enforcement ----------------------------------------------------
{
  const seats = [{ name: 'A', stack: 1000 }, { name: 'B', stack: 1000 }];
  let s = startHand(seats, 0, 5, 10); // HU: A button=SB acts first
  const o = options(s);
  assert.equal(o.toCall, 5);          // A needs 5 to match BB
  assert.equal(o.minRaiseTo, 20);     // min raise-to = currentBet(10)+minRaise(10)
  assert.throws(() => act({ ...s, players: s.players.map((p) => ({ ...p })) }, 'raise', 15));
}

// --- everyone all-in preflop runs out to showdown ------------------------------
{
  const seats = [{ name: 'A', stack: 100 }, { name: 'B', stack: 100 }];
  let s = startHand(seats, 0, 5, 10);
  s = act(s, 'raise', 100);  // A all-in
  s = act(s, 'call');        // B calls all-in → no one can act, run to showdown
  assert.ok(s.pots, 'auto-runout to showdown');
  assert.equal(s.pots[0].amount, 200);
}

console.log('all engine checks passed ✓');
