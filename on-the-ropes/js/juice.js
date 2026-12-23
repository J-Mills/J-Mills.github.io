'use strict';

// Feedback for things that change: a number floating off a player when their
// strength moves, a jolt on the rope that was cut, a card flying to where it
// went. It compares the game before and after each redraw, so every cause is
// covered alike: a card, an Act of God, or the host's plus and minus.

let juiceWas = null;
// Set before a redraw that should not animate, such as an undo.
let juiceQuiet = false;
const bumpSeen = {};
const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function juiceLayer() {
  let layer = document.getElementById('juice');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'juice';
    document.getElementById('stage').appendChild(layer);
  }
  return layer;
}

// Where an element sits, in the 1920 x 1080 space of the stage.
function stageBox(el) {
  const stage = document.getElementById('stage').getBoundingClientRect();
  const k = stage.width / 1920 || 1;
  const r = el.getBoundingClientRect();
  return { x: (r.left - stage.left) / k, y: (r.top - stage.top) / k, w: r.width / k, h: r.height / k };
}

function playerNode(p) {
  return document.querySelector('#v-strip [data-act="open-player"][data-p="' + p + '"]');
}

function floatText(el, text, tone, delay) {
  if (!el) return;
  const box = stageBox(el);
  if (!box.w) return;
  const node = document.createElement('div');
  node.className = 'float ' + tone;
  node.textContent = text;
  node.style.left = box.x + box.w / 2 + 'px';
  node.style.top = box.y + box.h / 2 + 'px';
  node.style.animationDelay = (delay || 0) + 'ms';
  juiceLayer().appendChild(node);
  setTimeout(() => node.remove(), 1700 + (delay || 0));
}

const JOLTS = {
  // Knocked: a quick shake with a red flare.
  hit: [
    [
      { transform: 'translateX(0)', filter: 'drop-shadow(0 0 0 rgba(255, 80, 50, 0))' },
      { transform: 'translateX(-12px) rotate(-2deg)', filter: 'drop-shadow(0 0 22px rgba(255, 80, 50, 0.95))', offset: 0.15 },
      { transform: 'translateX(11px) rotate(2deg)', offset: 0.32 },
      { transform: 'translateX(-8px)', offset: 0.5 },
      { transform: 'translateX(6px)', filter: 'drop-shadow(0 0 16px rgba(255, 80, 50, 0.7))', offset: 0.68 },
      { transform: 'translateX(0)', filter: 'drop-shadow(0 0 0 rgba(255, 80, 50, 0))' },
    ],
    620,
  ],
  // Lifted: a swell with a green glow.
  boost: [
    [
      { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(120, 230, 120, 0))' },
      { transform: 'scale(1.1)', filter: 'drop-shadow(0 0 26px rgba(120, 230, 120, 0.95))', offset: 0.35 },
      { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 rgba(120, 230, 120, 0))' },
    ],
    700,
  ],
  pop: [[{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.4 }, { transform: 'scale(1)' }], 380],
  arrive: [[{ transform: 'scale(0.9)', opacity: 0.4 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)' }], 420],
};

function jolt(el, kind, delay) {
  if (!el || !el.animate || calm) return;
  const [frames, ms] = JOLTS[kind];
  el.animate(frames, { duration: ms, delay: delay || 0, easing: 'ease-out' });
}

// A copy of a card that travels from where it was to where it has gone.
function flyCard(from, target) {
  if (calm || !from || !target) return;
  const to = stageBox(target);
  if (!to.w) return;
  const node = document.createElement('img');
  node.className = 'fly';
  node.src = from.src;
  node.style.left = from.x + 'px';
  node.style.top = from.y + 'px';
  node.style.width = from.w + 'px';
  node.style.height = from.h + 'px';
  juiceLayer().appendChild(node);
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  const scale = Math.max(0.16, Math.min(to.w / from.w, to.h / from.h, 0.5));
  const flight = node.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: 'translate(' + dx * 0.25 + 'px, ' + (dy * 0.25 - 60) + 'px) scale(1.06) rotate(-4deg)', opacity: 1, offset: 0.25 },
      { transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(' + scale + ') rotate(6deg)', opacity: 0.35 },
    ],
    { duration: 520, easing: 'cubic-bezier(0.5, 0, 0.7, 1)' }
  );
  flight.onfinish = () => {
    node.remove();
    jolt(target, 'pop');
  };
  setTimeout(() => node.remove(), 900);
}

// Where each player's panel sits in the strip along the top: the chips, and
// the current player's larger panel.
let stripWas = null;

function stripPanels() {
  const out = {};
  document.querySelectorAll('#v-strip .chip[data-p]').forEach((el) => {
    out[el.dataset.p] = { el, box: stageBox(el), hero: false };
  });
  const mid = document.querySelector('#v-strip .hero-mid[data-p]');
  if (mid) {
    const el = mid.closest('.hero-main');
    out[mid.dataset.p] = { el, box: stageBox(el), hero: true };
  }
  return out;
}

// A new player's turn: every panel travels from where it was to where it is
// now. The player who just went slides aside and shrinks to a chip, the others
// shuffle along, and the new player's chip grows into the large panel. A chip
// that goes off one end and comes back at the other fades in there instead of
// crossing the whole strip. Returns false if there was nothing to move.
function slideStrip(was) {
  if (calm || !was) return false;
  const now = stripPanels();
  const mid = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
  const moves = Object.keys(now)
    .filter((p) => was[p] && was[p].box.w && now[p].box.w && now[p].el.animate)
    .map((p) => ({ el: now[p].el, a: was[p].box, b: now[p].box, grows: now[p].hero && !was[p].hero, shrinks: was[p].hero && !now[p].hero }));
  const lead = moves.find((m) => m.shrinks);
  if (!lead) return false;
  // The way the strip travelled is the way the outgoing player went.
  const way = Math.sign(mid(lead.b).x - mid(lead.a).x) || -1;
  const timing = { duration: 480, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' };
  moves.forEach((m) => {
    const dx = mid(m.a).x - mid(m.b).x;
    const dy = mid(m.a).y - mid(m.b).y;
    if (!m.grows && !m.shrinks && Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (!m.grows && !m.shrinks && Math.sign(-dx) === -way) {
      m.el.animate([{ transform: 'translateX(' + -way * 70 + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], timing);
      return;
    }
    // One scale both ways, so the text never stretches: a panel that grows starts
    // at about its old size, and one that shrinks starts a little large.
    const scale = Math.max(0.45, Math.min(1.25, Math.sqrt((m.a.w * m.a.h) / (m.b.w * m.b.h))));
    m.el.animate([{ transform: 'translate(' + dx + 'px, ' + dy + 'px) scale(' + scale + ')' }, { transform: 'none' }], timing);
  });
  const marks = document.querySelector('#v-strip .markers');
  if (marks && marks.animate) marks.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 200, fill: 'backwards' });
  return true;
}

// What is on screen just before a redraw: the pool cards, to fly from.
function juiceBefore() {
  if (!state || state.screen !== 'game') return null;
  stripWas = stripPanels();
  const cards = [];
  for (let i = 0; i < 4; i++) {
    const img = document.querySelector('#v-slot-' + i + ' .card-face img');
    cards.push(img && img.getBoundingClientRect().width ? Object.assign({ src: img.src }, stageBox(img)) : null);
  }
  return cards;
}

function juiceShot() {
  if (!state || !state.players || (state.screen !== 'game' && state.screen !== 'tally')) return null;
  return {
    game: state.gameId || '',
    screen: state.screen,
    turn: state.turn.n + ':' + state.turn.p,
    p: state.turn.p,
    strength: state.players.map((player) => player.strength),
    hands: state.players.map((player) => player.hand.length),
    flags: state.players.map((player) => [!!player.shields.cards, !!player.shields.pawn, !!player.blindNext]),
    bridge: state.bridge.slice(),
    gifts: [state.gifts.blue, state.gifts.red],
    termites: state.termites,
    pool: state.pool.slice(),
    discard: state.discard.length,
  };
}

function juiceAfter(cards) {
  // Numbers marked data-bump pop when their value changes.
  document.querySelectorAll('[data-bump]').forEach((el) => {
    const key = el.dataset.bumpKey || el.className;
    if (key in bumpSeen && bumpSeen[key] !== el.dataset.bump && !juiceQuiet) jolt(el, 'pop');
    bumpSeen[key] = el.dataset.bump;
  });

  const was = juiceWas;
  const now = juiceShot();
  juiceWas = now;
  const skip = juiceQuiet;
  juiceQuiet = false;
  if (skip || !was || !now || was.game !== now.game || was.screen !== 'game' || now.screen !== 'game') return;
  if (was.strength.length !== now.strength.length) return;

  // A card that left the pool flies to the hand that took it, or to the discard pile.
  let flew = -1;
  if (cards && was.turn === now.turn) {
    for (let i = 0; i < 4; i++) {
      if (!was.pool[i] || now.pool[i] === was.pool[i] || !cards[i]) continue;
      if (now.hands[now.p] > was.hands[now.p]) {
        flyCard(cards[i], document.querySelector('#v-side .panel.hand') || playerNode(now.p));
        flew = now.p;
      } else if (now.discard > was.discard && !state.modal) {
        flyCard(cards[i], document.querySelectorAll('#v-piles .pile')[1]);
      }
    }
  }

  let order = 0;
  now.strength.forEach((value, p) => {
    const d = value - was.strength[p];
    if (!d) return;
    const el = playerNode(p);
    const delay = order++ * 110;
    floatText(el, (d > 0 ? '+' : '\u2212') + Math.abs(d), d > 0 ? 'gain' : 'loss', delay);
    jolt(el, d > 0 ? 'boost' : 'hit', delay);
  });

  now.hands.forEach((value, p) => {
    const d = value - was.hands[p];
    if (!d || p === flew) return;
    const el = playerNode(p);
    floatText(el, (d > 0 ? '+' : '\u2212') + Math.abs(d) + (Math.abs(d) === 1 ? ' card' : ' cards'), 'note', order++ * 110 + 60);
    if (was.strength[p] === now.strength[p]) jolt(el, 'pop');
  });

  const TAGS = ['Defending', 'Braced', 'Blinded'];
  now.flags.forEach((flags, p) => {
    flags.forEach((on, k) => {
      if (on && !was.flags[p][k]) {
        floatText(playerNode(p), TAGS[k], k === 2 ? 'loss small' : 'note', order++ * 110);
        jolt(playerNode(p), 'pop');
      }
    });
  });

  now.bridge.forEach((ropes, s) => {
    const d = ropes - was.bridge[s];
    if (!d) return;
    const button = document.querySelector('#v-bridge [data-act="rope"][data-seg="' + s + '"]');
    const cell = button ? button.closest('.rope-count') || button : null;
    floatText(cell, ropes === 0 ? 'Snap!' : d < 0 ? '\u2212' + -d + ' rope' : '+' + d + ' rope', d < 0 ? 'loss' : 'gain');
    jolt(cell, d < 0 ? 'hit' : 'boost');
  });

  ['blue', 'red'].forEach((side, k) => {
    if (now.gifts[k] > was.gifts[k]) {
      const god = document.querySelector('#v-bridge .god.' + side + ', #v-bridge [data-act="claim-gift"][data-side="' + side + '"]');
      floatText(god, 'Gift!', 'gain small');
      jolt(god, 'boost');
    }
  });
  if (now.termites > was.termites) floatText(document.querySelector('#v-bridge .termites'), 'Termites!', 'loss small');

  // A new turn: the strip moves round to the next player. If it could not (the
  // same player again), their panel just steps forward.
  if (now.turn !== was.turn && (now.p === was.p || !slideStrip(stripWas))) jolt(document.querySelector('#v-strip .hero'), 'arrive');
}
