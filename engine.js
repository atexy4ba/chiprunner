// No-Limit Hold'em cash-game betting engine. Money only — no cards.
// Pure functions over a hand-state object. UI drives it; engine.test.js checks it.
//
// A "seat" is session-level: { name, stack }. startHand() snapshots seats into
// per-hand players; endHand() writes stacks back.

const STREETS = ['preflop', 'flop', 'turn', 'river'];

// players left of `from` (exclusive), wrapping, in seat order
function nextActiveFrom(players, from, pred) {
  const n = players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (pred(players[i])) return i;
  }
  return -1;
}

const canAct = (p) => !p.folded && !p.allIn;

// Begin a hand. seats: [{name, stack}], button: seat index, sb/bb: amounts.
export function startHand(seats, button, sb, bb) {
  const players = seats.map((s) => ({
    name: s.name,
    stack: s.stack,
    committed: 0,   // total in this hand
    streetBet: 0,   // in this street
    folded: false,
    allIn: false,
    acted: false,   // has acted since last raise this street
  }));

  const active = players.filter((p) => p.stack > 0).length;
  if (active < 2) throw new Error('Need 2+ players with chips');

  // heads-up: button is the small blind and acts first preflop
  const heads = active === 2;
  const sbPos = heads ? button : nextActiveFrom(players, button, (p) => p.stack > 0);
  const bbPos = nextActiveFrom(players, sbPos, (p) => p.stack > 0);

  const s = {
    players, button, sb, bb,
    street: 0,
    currentBet: 0,
    minRaise: bb,
    toAct: -1,
    done: false,
    pots: null,     // set at showdown
    winners: null,  // set after award
  };

  post(players[sbPos], sb);
  post(players[bbPos], bb);
  s.currentBet = Math.max(sb, bb); // bb (sb<=bb)
  // blinds don't count as voluntary action; BB still has option
  players[sbPos].acted = false;
  players[bbPos].acted = false;

  s.toAct = heads
    ? sbPos                                        // SB/button acts first HU preflop
    : nextActiveFrom(players, bbPos, canAct);      // UTG, left of BB

  // if everyone is already all-in from blinds, run it out
  if (s.toAct === -1 || roundClosed(s)) closeOrAdvance(s);
  return s;
}

function post(p, amount) {
  const put = Math.min(amount, p.stack);
  p.stack -= put;
  p.committed += put;
  p.streetBet += put;
  if (p.stack === 0) p.allIn = true;
}

// What can the player to act legally do right now.
export function options(s) {
  if (s.done || s.toAct < 0) return null;
  const p = s.players[s.toAct];
  const toCall = s.currentBet - p.streetBet;
  const minRaiseTo = s.currentBet + s.minRaise;
  return {
    player: p,
    canCheck: toCall === 0,
    toCall: Math.min(toCall, p.stack),
    canRaise: p.stack > toCall,            // chips beyond a call
    minRaiseTo: Math.min(minRaiseTo, p.streetBet + p.stack),
    maxRaiseTo: p.streetBet + p.stack,     // all-in
  };
}

// Apply an action. type: 'fold' | 'check' | 'call' | 'raise'. For raise, `to`
// is the total streetBet the player is raising to (e.g. raise-to 50).
export function act(s, type, to) {
  if (s.done) throw new Error('hand over');
  const i = s.toAct;
  const p = s.players[i];
  const o = options(s);

  if (type === 'fold') {
    p.folded = true;
  } else if (type === 'check') {
    if (!o.canCheck) throw new Error('cannot check facing a bet');
  } else if (type === 'call') {
    post(p, o.toCall);
  } else if (type === 'raise') {
    const target = Math.min(to, o.maxRaiseTo);
    const isAllIn = target === o.maxRaiseTo;
    if (!isAllIn && target < o.minRaiseTo) throw new Error('raise below min');
    const add = target - p.streetBet;
    if (add <= 0) throw new Error('raise must increase bet');
    const raiseSize = target - s.currentBet;
    post(p, add);
    // a full raise reopens betting; a short all-in does not raise minRaise
    if (raiseSize >= s.minRaise) s.minRaise = raiseSize;
    if (target > s.currentBet) {
      s.currentBet = target;
      // everyone else must act again
      s.players.forEach((q, k) => { if (k !== i && canAct(q)) q.acted = false; });
    }
  } else {
    throw new Error('unknown action ' + type);
  }

  p.acted = true;
  closeOrAdvance(s);
  return s;
}

// Only one player not folded → hand ends now.
function onePlayerLeft(s) {
  return s.players.filter((p) => !p.folded).length <= 1;
}

// All players who still can act have matched the bet and acted.
function roundClosed(s) {
  const live = s.players.filter(canAct);
  return live.every((p) => p.acted && p.streetBet === s.currentBet);
}

function closeOrAdvance(s) {
  if (onePlayerLeft(s)) { showdown(s); return; }
  if (!roundClosed(s)) {
    s.toAct = nextActiveFrom(s.players, s.toAct, canAct);
    if (s.toAct === -1) advanceStreet(s); // no one left to act → run streets
    return;
  }
  advanceStreet(s);
}

function advanceStreet(s) {
  // if at most one player can still act, deal remaining streets out instantly
  while (s.street < 3) {
    s.street++;
    s.players.forEach((p) => { p.streetBet = 0; p.acted = false; });
    s.currentBet = 0;
    s.minRaise = s.bb;
    if (s.players.filter(canAct).length >= 2) {
      s.toAct = nextActiveFrom(s.players, s.button, canAct);
      return;
    }
  }
  showdown(s);
}

// Build main + side pots from committed amounts.
// Folded players' chips stay in the pots but they're not eligible to win.
export function buildPots(players) {
  const levels = [...new Set(players.filter((p) => p.committed > 0).map((p) => p.committed))]
    .sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const L of levels) {
    const layer = L - prev;
    const contributors = players.filter((p) => p.committed >= L);
    const amount = layer * contributors.length;
    const eligible = contributors.filter((p) => !p.folded).map((p) => p.name);
    if (amount > 0) pots.push({ amount, eligible });
    prev = L;
  }
  // merge adjacent pots contested by the same set
  const merged = [];
  for (const pot of pots) {
    const last = merged[merged.length - 1];
    if (last && sameSet(last.eligible, pot.eligible)) last.amount += pot.amount;
    else merged.push({ ...pot });
  }
  return merged;
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

function showdown(s) {
  s.pots = buildPots(s.players);
  s.toAct = -1;
  // if only one eligible across everything, auto-award; else dealer picks
  const stillIn = s.players.filter((p) => !p.folded);
  if (stillIn.length === 1) {
    award(s, s.pots.map(() => [stillIn[0].name]));
  }
}

// winnersByPot: array parallel to s.pots, each an array of winner names (ties split).
export function award(s, winnersByPot) {
  const byName = Object.fromEntries(s.players.map((p) => [p.name, p]));
  const won = {};
  s.pots.forEach((pot, k) => {
    const w = winnersByPot[k].filter((name) => pot.eligible.includes(name));
    if (w.length === 0) throw new Error('pot ' + k + ' has no eligible winner');
    const share = Math.floor(pot.amount / w.length);
    let remainder = pot.amount - share * w.length;
    w.forEach((name) => {
      const odd = remainder > 0 ? 1 : 0; remainder -= odd;
      byName[name].stack += share + odd;
      won[name] = (won[name] || 0) + share + odd;
    });
  });
  s.winners = won;
  s.done = true;
  return s;
}

export const potTotal = (s) => s.players.reduce((t, p) => t + p.committed, 0);
export const streetName = (s) => STREETS[s.street];
