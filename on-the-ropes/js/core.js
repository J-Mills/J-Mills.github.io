'use strict';

// State, persistence, undo and the rules helpers the screens share.

const CARDS = window.OTR_CARDS;
const RULES = window.OTR_RULES;
const CARD = {};
// A card in both bridge decks is printed twice: Deck A's copy on a light
// surround, Deck B's on a dark one. A Deck B copy is written as the card's id
// plus this mark wherever it sits (deck, pool, hand, discard), so it keeps its
// own picture. It is the same card in every other way: CARD gives the one
// card for either spelling, and baseId() gives its plain id.
const DECK_B = '--b';
CARDS.forEach((card) => {
  CARD[card.id] = card;
  if (card.pictureB) CARD[card.id + DECK_B] = card;
});

function baseId(id) {
  return CARD[id] ? CARD[id].id : id;
}

function copyOf(cardId, deck) {
  return deck === 'B' && CARD[cardId].pictureB ? cardId + DECK_B : cardId;
}

function cardSrc(id) {
  return 'assets/cards/' + (id !== baseId(id) ? 'b/' : '') + baseId(id) + '.png';
}
// Every gold card is this one stand-in on screen. Which gold it really is stays
// the player's secret: the host hands over a physical card.
const GOLD = 'gold';
CARD[GOLD] = { id: GOLD, name: 'Treasure', group: 'treasure', kind: 'treasure', label: 'Treasure', text: 'The host hands over a treasure card, to keep hidden.', hold: true, discard: false, qty: {} };

function onScreenId(cardId) {
  return CARD[cardId].group === 'treasure' ? GOLD : cardId;
}

const SEG = RULES.segments;
const STORE_KEY = 'on-the-ropes-demo-v1';
const HISTORY_MAX = 60;
const LOG_MAX = 150;

let state = null;
let history = [];

/* ------------------------------- helpers -------------------------------- */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(text) {
  return String(text).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function randInt(n) {
  return Math.floor(Math.random() * n);
}

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

let uidSeq = 0;
function uid() {
  uidSeq += 1;
  return Date.now().toString(36) + '-' + uidSeq.toString(36) + '-' + randInt(1e6).toString(36);
}

function plural(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

function signed(n) {
  return (n > 0 ? '+' : '') + n;
}

/* ----------------------------- setup and start --------------------------- */

const HAND_MODES = ['items', 'all'];

// A bridge-only game stops at the tribute, so the cards in RULES.climbOnly are
// left out of every deck. Before a game starts the setup screen's
// choice counts; a game saved before this option existed plays every card.
function bridgeOnly() {
  if (state.screen === 'game' || state.screen === 'tally') return state.cfg.cards === 'bridge';
  return (state.setup.cards || RULES.defaults.cards) === 'bridge';
}

function inPlay(card) {
  return !(RULES.climbOnly.includes(card.id) && bridgeOnly());
}

// Copies of a card in one deck: A, B, S (starting gold) or G (gifts).
function qtyOf(card, key) {
  return inPlay(card) ? card.qty[key] || 0 : 0;
}

function freshSetup(previous) {
  const d = RULES.defaults;
  const old = previous || {};
  return {
    // The demo rests on the idle screen until someone taps it.
    screen: 'idle',
    modal: null,
    setup: {
      count: old.count || d.players,
      names: Array.from({ length: RULES.maxPlayers }, (_, i) => (old.names && old.names[i]) || ''),
      pawns: old.pawns || RULES.pawns.map((_, i) => i),
      first: old.first || 0,
      // Only these two hand modes are offered now; an older saved choice falls back.
      hands: HAND_MODES.includes(old.hands) ? old.hands : d.hands,
      deal: old.deal || d.deal,
      cards: old.cards || d.cards,
      layout: old.layout || d.layout,
      bridge: old.bridge || d.bridge,
      cubes: old.cubes == null ? d.cubes : old.cubes,
      strength: old.strength || d.strength,
      maxStrength: old.maxStrength || d.maxStrength,
      ropes: old.ropes || d.ropes,
      startCards: old.startCards == null ? d.startCards : old.startCards,
    },
  };
}

function playerName(setup, i) {
  return (setup.names[i] || '').trim() || RULES.pawns[setup.pawns[i]].name;
}

function startGame() {
  const s = state.setup;
  const d = RULES.defaults;
  const players = [];
  for (let i = 0; i < s.count; i++) {
    const hand = [];
    // Starting gold is handed out face-down by the host, so the screen only
    // knows that each player holds that many hidden cards.
    if (s.hands !== 'off') for (let k = 0; k < s.startCards; k++) hand.push({ u: uid(), c: null, k: 'start' });
    players.push({
      name: playerName(s, i),
      colour: RULES.pawns[s.pawns[i]].hex,
      strength: s.strength,
      hand,
      shields: {},
      blindNext: false,
      cube: null,
      dist: 0,
      side: null,
      fell: null,
    });
  }
  state = {
    screen: 'game',
    modal: null,
    setup: s,
    cfg: {
      hands: s.hands,
      deal: s.deal || d.deal,
      cards: s.cards || d.cards,
      cubes: s.cubes,
      maxStrength: s.maxStrength,
      ropes: s.ropes,
      handLimit: d.handLimit,
      picks: d.picks,
      frees: d.frees,
    },
    players,
    turn: null,
    pool: [null, null, null, null],
    bridge: SEG.map(() => s.ropes),
    snapped: null,
    drawn: {},
    discard: [],
    gifts: { blue: 0, red: 0 },
    // The tribute each god has been brought, counted by the host at the tally.
    tribute: { blue: 0, red: 0 },
    declared: false,
    gameId: uid(),
    termites: 0,
    log: [],
  };
  state.turn = newTurn(Math.min(s.first, s.count - 1), 1);
  if (state.cfg.deal === 'screen') buildDeck();
  if (s.cubes) dealCubes();
  history = [];
  log('Game started with ' + plural(s.count, 'player') + '. ' + current().name + ' goes first.');
}

function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The screen's own bridge deck: Deck A shuffled, on top of Deck B shuffled.
// `deckB` is how many of Deck B's cards are still in it, at the bottom. Cards
// already out (`drawn`, when the host switches to this mid-game) are left out.
function buildDeck(drawn) {
  const pile = (key) => {
    const ids = [];
    CARDS.forEach((card) => {
      for (let k = 0; k < qtyOf(card, key); k++) ids.push(copyOf(onScreenId(card.id), key));
    });
    return shuffled(ids);
  };
  const b = pile('B');
  state.deck = pile('A').concat(b);
  state.deckB = b.length;
  state.drawn = {};
  Object.keys(drawn || {}).forEach((id) => {
    for (let k = 0; k < drawn[id]; k++) takeFromDeck(onScreenId(id));
  });
}

function screenDeals() {
  return state.cfg.deal === 'screen' && Array.isArray(state.deck);
}

// Takes the top card off the screen's deck, or the topmost copy of one named
// card (a host correction). Returns null if there is no such card left in it.
function takeFromDeck(id) {
  const at = id ? state.deck.findIndex((copy) => baseId(copy) === id) : 0;
  if (at < 0 || !state.deck.length) return null;
  if (at >= state.deck.length - state.deckB) state.deckB -= 1;
  const taken = state.deck.splice(at, 1)[0];
  state.drawn[baseId(taken)] = (state.drawn[baseId(taken)] || 0) + 1;
  return taken;
}

// Shuffles the allegiance cubes for this player count and hands one to each player.
function dealCubes() {
  const [blue, red, neutral] = RULES.cubes[state.players.length];
  const bag = shuffled([].concat(Array(blue).fill('blue'), Array(red).fill('red'), Array(neutral).fill('neutral')));
  state.players.forEach((player, p) => {
    player.cube = bag[p];
  });
}

function cubeName(cube) {
  return RULES.gods[cube] ? RULES.gods[cube].name : 'Neutral';
}

// A player sworn to one god who is caught on the other god's side of the
// break has to leap. Neutral players simply join the side they are on.
function mustLeap(player, where) {
  return !!where && !!RULES.gods[player.cube] && player.cube !== where;
}

/* ------------------------------ persistence ------------------------------ */

function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ state, history }));
  } catch (err) {
    // A full or blocked store only costs resume-after-refresh.
    console.warn('Could not save the game', err);
  }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved && saved.state && saved.state.screen) {
      state = saved.state;
      history = saved.history || [];
      // A setup saved with a hand mode that is no longer offered.
      if (state.setup && !HAND_MODES.includes(state.setup.hands) && (state.screen === 'idle' || state.screen === 'setup')) state.setup.hands = RULES.defaults.hands;
      return true;
    }
  } catch (err) {
    console.warn('Could not read the saved game', err);
  }
  return false;
}

// A change the host can undo.
function commit(change) {
  history.push(JSON.stringify(state));
  if (history.length > HISTORY_MAX) history.shift();
  change();
  persist();
  render();
}

// Navigation only: opening and closing things is not an undo step.
function tweak(change) {
  change();
  persist();
  render();
}

function undo() {
  if (!history.length) {
    toast('Nothing to undo');
    return;
  }
  state = JSON.parse(history.pop());
  persist();
  juiceQuiet = true;
  render();
  toast('Undone');
}

function log(text) {
  state.log.push({ n: state.turn ? state.turn.n : 0, t: text });
  if (state.log.length > LOG_MAX) state.log.shift();
}

/* --------------------------------- rules --------------------------------- */

function current() {
  return state.players[state.turn.p];
}

// Which of this turn's markers show as used, for kind 'picks' or 'frees'. The
// turn only counts how many are left; `marks` remembers the ones the host
// tapped, so the marker that was tapped is the one that changes. Anything else
// that uses one up dims the last marker still lit.
function markerMask(kind) {
  const t = state.turn;
  const total = state.cfg[kind];
  const want = clamp(total - t[kind], 0, total);
  const kept = (t.marks && t.marks[kind]) || [];
  const mask = [];
  for (let i = 0; i < total; i++) mask.push(!!kept[i]);
  let used = mask.filter(Boolean).length;
  for (let i = total - 1; i >= 0 && used < want; i--) {
    if (!mask[i]) {
      mask[i] = true;
      used += 1;
    }
  }
  for (let i = 0; i < total && used > want; i++) {
    if (mask[i]) {
      mask[i] = false;
      used -= 1;
    }
  }
  return mask;
}

// Cards the current player must still take from the bridge before the turn
// can pass on. The host can clear it with Card picks left in the menu.
function picksOwed() {
  return Math.max(0, Math.min(state.turn.picks, state.pool.filter(Boolean).length));
}

function newTurn(p, n) {
  const player = state.players[p];
  const blind = !!player.blindNext;
  player.blindNext = false;
  player.shields = {};
  return {
    p,
    n,
    picks: state.cfg.picks,
    frees: state.cfg.frees,
    bonus: 0,
    blind,
    seen: [false, false, false, false],
    taken: [false, false, false, false],
  };
}

// A player who has walked away sits out: they are skipped in turn order and
// left out of dice rolls, the snap and the tally until the host brings them back.
function nextActive(from, step) {
  const n = state.players.length;
  for (let k = 1; k <= n; k++) {
    const p = (((from + (step || 1) * k) % n) + n) % n;
    if (!state.players[p].out) return p;
  }
  return from;
}

function effectOf(cardId) {
  return RULES.effects[baseId(cardId)] || { type: 'none' };
}

function rollDie(kind) {
  const faces = RULES.dice[kind].faces;
  return faces[randInt(faces.length)];
}

function rollPeril(count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(rollDie('peril'));
  return out;
}

function jaguars(rolls) {
  return rolls.filter((face) => face === 'jaguar').length;
}

function addStrength(p, delta) {
  const player = state.players[p];
  const before = player.strength;
  player.strength = clamp(before + delta, 0, state.cfg.maxStrength);
  return player.strength - before;
}

// Cuts one rope. When a segment runs out the bridge snaps and the act ends.
function cutRope(seg, why) {
  if (state.bridge[seg] <= 0) return false;
  state.bridge[seg] -= 1;
  log(why + ': segment ' + SEG[seg] + ' is down to ' + plural(state.bridge[seg], 'rope') + '.');
  if (state.bridge[seg] === 0 && state.snapped == null) {
    state.snapped = seg;
    state.modal = { type: 'snap', seg };
    log('The bridge snaps at segment ' + SEG[seg] + '!');
    return true;
  }
  return false;
}

// Every card a player holds is in their hand on screen, face-up or face-down.
function fullHands() {
  return state.cfg.hands === 'all' || state.cfg.hands === 'items';
}

// The game as played: gold and gifts are hidden information. The player holds
// the physical card; on screen it is a face-down card and nothing more.
function hides(cardId) {
  const group = CARD[cardId].group;
  return state.cfg.hands === 'items' && (group === 'treasure' || group === 'gift');
}

// Which cards the screen keeps in a player's hand, by tracking mode.
function tracks(cardId) {
  const mode = state.cfg.hands;
  if (mode === 'all' || mode === 'items') return true;
  if (mode === 'treasure') {
    const card = CARD[cardId];
    return card.group === 'treasure' || card.group === 'gift';
  }
  return false;
}

function giveCard(p, cardId) {
  if (!tracks(cardId)) return false;
  const entry = hides(cardId) ? { c: null, k: CARD[cardId].group === 'gift' ? 'gift' : 'gold' } : { c: cardId };
  state.players[p].hand.push(Object.assign({ u: uid() }, entry));
  return true;
}

function takeFromHand(p, u) {
  const hand = state.players[p].hand;
  const at = hand.findIndex((entry) => entry.u === u);
  return at < 0 ? null : hand.splice(at, 1)[0];
}

function overLimit(p) {
  return fullHands() && state.players[p].hand.length > state.cfg.handLimit;
}

// During the bridge act a hand over the limit stops play: that player must
// play or discard a card before anything else happens.
function mustDispose(p) {
  return state.screen === 'game' && overLimit(p);
}

function whoMustDispose() {
  return state.players.findIndex((player, p) => mustDispose(p));
}

// Why a card cannot be played right now, or '' if it can.
function cantPlay(cardId, actor) {
  const fx = effectOf(cardId);
  if (fx.type === 'repeat') {
    const last = state.lastAction;
    if (!last) return 'No action has been played yet, so there is nothing to repeat';
    if (fx.except.includes(last)) return CARD[last].name + ' cannot be repeated';
    return cantPlay(last, actor);
  }
  if (fx.type === 'take') {
    const open = state.players.some((player, p) => p !== actor && !player.out && !takeBlock(fx, player));
    if (!open) return 'No other player has a card that can be taken';
  }
  return '';
}

// A blinded player chooses blind: a card turned over has to be used before
// another is turned, so no more are face-up than there are picks left.
function cantFlip() {
  const t = state.turn;
  const faceUp = state.pool.filter((id, i) => id && t.seen[i]).length;
  if (t.picks <= 0) return 'No card picks left this turn';
  if (faceUp >= t.picks) return 'Use the card already turned over first';
  return '';
}

// Why a held card cannot be played from a hand right now, or ''.
function cantPlayHeld(p, entry) {
  if (state.screen !== 'game' || !entry.c) return '';
  if (p !== state.turn.p && !mustDispose(p)) return 'Held cards are played on your own turn';
  return cantPlay(entry.c, p);
}

function cardLabel(entry) {
  if (entry.c) return CARD[entry.c].name;
  return entry.k === 'gift' ? 'a hidden gift' : entry.k ? 'a hidden treasure card' : 'a face-down card';
}

// What a face-down card is called on screen: `k` says where it came from.
function hiddenName(entry) {
  return entry.k === 'gift' ? 'Hidden gift' : entry.k ? 'Hidden treasure' : 'Face-down card';
}

function bridgeDeckSize() {
  let total = 0;
  CARDS.forEach((card) => {
    total += qtyOf(card, 'A') + qtyOf(card, 'B');
  });
  return total;
}

function drawnCount() {
  return Object.values(state.drawn).reduce((sum, n) => sum + n, 0);
}

function deckSize(key) {
  return CARDS.reduce((sum, card) => sum + qtyOf(card, key), 0);
}

// Deck A sits on top of Deck B, so the draw comes from A until A is used up.
function deckPhase() {
  if (screenDeals()) return state.deck.length > state.deckB ? 'A' : 'B';
  return drawnCount() < deckSize('A') ? 'A' : 'B';
}

function leftInPhase() {
  if (screenDeals()) return state.deck.length > state.deckB ? state.deck.length - state.deckB : state.deck.length;
  return Math.max(0, (deckPhase() === 'A' ? deckSize('A') : bridgeDeckSize()) - drawnCount());
}

// Copies of a card that can still come off the deck. While Deck A is on top
// only its own copies count, unless `whole` asks about both decks together.
function leftInDeck(cardId, whole) {
  if (screenDeals()) {
    const top = whole || deckPhase() === 'B' ? state.deck : state.deck.slice(0, state.deck.length - state.deckB);
    return top.filter((id) => baseId(id) === cardId).length;
  }
  // Gold is one card on screen: its count is every gold card in the deck.
  if (cardId === GOLD) {
    const sum = (key) => CARDS.reduce((n, c) => n + (c.group === 'treasure' ? qtyOf(c, key) : 0), 0);
    return (whole || deckPhase() === 'B' ? sum('A') + sum('B') : sum('A')) - (state.drawn[GOLD] || 0);
  }
  const card = CARD[cardId];
  const drawn = state.drawn[cardId] || 0;
  if (whole || deckPhase() === 'B') return qtyOf(card, 'A') + qtyOf(card, 'B') - drawn;
  return qtyOf(card, 'A') - drawn;
}

// Bristol Gold paints its holder's Rocks. Until the risk is rolled the
// outcome is pending; see RULES.bristol for what the jaguars mean.
function riskOf(player) {
  const B = RULES.bristol;
  const holds = player.hand.some((entry) => entry.c === B.card);
  const rocks = holds ? player.hand.filter((entry) => entry.c === B.rocks).length : 0;
  if (!rocks) return { rocks: 0, state: 'none' };
  if (!player.risk) return { rocks, state: 'pending' };
  return { rocks, state: ['good', 'rejected', 'sacrificed', 'wiped'][Math.min(3, player.risk.n)] };
}

// A player's tribute to the god of the wall they end up on.
function tributeOf(player) {
  let total = 0;
  let hidden = 0;
  let treasure = 0;
  player.hand.forEach((entry) => {
    if (!entry.c) {
      hidden += 1;
      return;
    }
    if (CARD[entry.c].group === 'treasure') treasure += 1;
    if (player.side) total += CARD[entry.c][player.side] || 0;
  });
  const risk = riskOf(player);
  if (risk.state === 'good') total += risk.rocks * RULES.bristol.perRock;
  return { total, hidden, treasure, risk };
}

// With hands kept off screen, a player's tribute is unknown until the host
// has entered what they revealed.
function awaitsTreasure(player) {
  return state.cfg.hands === 'off' && !player.counted;
}

// A survivor with no treasure to reveal is sacrificed, and so is one whose
// painted rocks were seen through.
function isSacrificed(tribute) {
  return tribute.hidden === 0 && (tribute.treasure === 0 || tribute.risk.state === 'sacrificed');
}

function hasFallen(player) {
  return player.fell == null ? player.strength <= 0 : player.fell;
}

/* --------------------------------- toasts -------------------------------- */

function toast(text, cardId) {
  const box = document.getElementById('toasts');
  const node = document.createElement('div');
  node.className = 'toast';
  node.innerHTML = (cardId ? '<img src="' + cardSrc(cardId) + '" alt="" />' : '') + '<div>' + text + '</div>';
  box.appendChild(node);
  while (box.children.length > 2) box.removeChild(box.firstChild);
  setTimeout(() => node.classList.add('leaving'), cardId ? 4200 : 2200);
  setTimeout(() => node.remove(), cardId ? 4700 : 2700);
}
