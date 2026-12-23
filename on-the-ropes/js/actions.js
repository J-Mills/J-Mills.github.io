'use strict';

// What every tap does. Buttons carry data-act="name"; the handler of that
// name runs with the button's data attributes.

function firstEmpty() {
  return state.pool.findIndex((id) => !id);
}

// Set by anything that puts a card in a hand, so the limit is checked once
// for that player instead of nagging on every later tap.
let limitFor = null;

function gained(p) {
  limitFor = p;
}

// A change the host can undo. If it took someone over the hand limit, their
// sheet opens and stays open until a card has been played or discarded.
function act(change) {
  commit(() => {
    limitFor = null;
    change();
    // Whoever just gained a card is asked first; anyone else over the limit is caught too.
    const over = limitFor != null && mustDispose(limitFor) ? limitFor : whoMustDispose();
    if (over >= 0 && !state.modal) state.modal = { type: 'player', p: over, sel: null, limit: true };
  });
}

function announce(html, cardId) {
  toast(html, cardId);
}

// Fills the gaps in the pool. The screen deals them itself; with a physical
// deck the picker opens instead, for the host to tap in what came off it.
function openDraw(all) {
  if (state.snapped != null) return;
  if (screenDeals()) {
    dealPool();
  } else if (firstEmpty() >= 0 && drawnCount() < bridgeDeckSize()) {
    state.modal = { type: 'picker', purpose: 'draw', slot: firstEmpty(), all: !!all };
  }
}

// Deals from the top of the screen's deck into each empty space. An Act of God
// takes effect at once; when it is done its space is dealt again.
function dealPool() {
  while (!state.modal && state.snapped == null && state.screen === 'game' && firstEmpty() >= 0 && state.deck.length) {
    const id = takeFromDeck();
    if (CARD[id].group === 'aog') {
      playCard(id, state.turn.p, true);
    } else {
      state.pool[firstEmpty()] = id;
      log('Dealt to the pool: ' + CARD[id].name + '.');
    }
  }
}

// Closes an effect. An Act of God that came off the deck leaves a gap in the
// pool, so its replacement is dealt (or the picker comes straight back for it).
function finish(fromDraw) {
  state.modal = null;
  if (fromDraw) openDraw();
}

// The sheet that opened because a hand went over the limit closes itself
// once the hand is back under it.
function settleLimit(m) {
  if (m.limit && !overLimit(m.p)) state.modal = null;
  else m.sel = null;
}

function playCard(cardId, actor, fromDraw) {
  const card = CARD[cardId];
  const player = state.players[actor];
  const aog = card.group === 'aog';
  state.discard.push(cardId);
  log(aog ? 'Act of God: ' + card.name + '.' : player.name + ' plays ' + card.name + '.');

  // A repeat card runs the last action card again in its own name.
  let run = cardId;
  if (effectOf(cardId).type === 'repeat') {
    const last = state.lastAction;
    if (!last || effectOf(cardId).except.includes(last)) {
      const why = last ? CARD[last].name + ' cannot be repeated.' : 'No action has been played yet, so there is nothing to repeat.';
      announce('<b>' + esc(player.name) + '</b> plays <b>' + esc(card.name) + '</b><small>' + esc(why) + '</small>', cardId);
      return finish(fromDraw);
    }
    run = last;
    log(player.name + ' repeats ' + CARD[run].name + '.');
  } else if (!aog) {
    state.lastAction = baseId(cardId);
  }

  const ran = CARD[run];
  const fx = effectOf(run);
  const said = '<b>' + esc(player.name) + '</b> ' + (run === cardId ? 'plays' : 'repeats') + ' <b>' + esc(ran.name) + '</b><small>' + esc(ran.text) + '</small>';
  const m = { type: 'fx', card: run, actor, fromDraw: !!fromDraw, via: run === cardId ? null : cardId };
  switch (fx.type) {
    case 'moves':
      state.turn.bonus += fx.count;
      announce(said, run);
      return finish(fromDraw);
    case 'shield':
      player.shields[fx.shield] = true;
      announce(said, run);
      return finish(fromDraw);
    case 'take':
    case 'swap':
      if (state.cfg.hands === 'off') {
        announce(said, run);
        return finish(fromDraw);
      }
      m.step = 'player';
      break;
    case 'trial':
      m.dist = state.players.map((p) => p.dist || 0);
      break;
    case 'storm':
    case 'monkey':
      m.sel = [];
      break;
    case 'none':
      if (ran.group !== 'aog') {
        announce(said, run);
        return finish(fromDraw);
      }
      break;
    default:
  }
  state.modal = m;
}

function loseStrength(p, n, why) {
  if (!n) return;
  const lost = -addStrength(p, -n);
  log(state.players[p].name + ' loses ' + lost + ' strength (' + why + ').');
}

const CUBE_ORDER = ['blue', 'red', 'neutral'];

function cycleCube(p) {
  const player = state.players[p];
  player.cube = CUBE_ORDER[(CUBE_ORDER.indexOf(player.cube) + 1) % CUBE_ORDER.length];
}

function spendPick() {
  state.turn.picks = Math.max(0, state.turn.picks - 1);
}

function clearSlot(slot) {
  state.pool[slot] = null;
  state.turn.seen[slot] = false;
  state.turn.taken[slot] = true;
}

const ACTIONS = {
  /* -------------------------------- setup -------------------------------- */

  'setup-count'(d) {
    tweak(() => {
      state.setup.count = Number(d.n);
      state.setup.first = Math.min(state.setup.first, state.setup.count - 1);
    });
  },
  'setup-pawn'(d) {
    tweak(() => {
      const pawns = state.setup.pawns;
      const i = Number(d.i);
      const wanted = (pawns[i] + 1) % RULES.pawns.length;
      const other = pawns.indexOf(wanted);
      pawns[other] = pawns[i];
      pawns[i] = wanted;
    });
  },
  'setup-first'(d) {
    tweak(() => {
      state.setup.first = Number(d.i);
    });
  },
  'setup-deal'(d) {
    tweak(() => {
      state.setup.deal = d.mode;
    });
  },
  'setup-cards'(d) {
    tweak(() => {
      state.setup.cards = d.mode === 'full' ? 'full' : 'bridge';
    });
  },
  'setup-hands'(d) {
    tweak(() => {
      state.setup.hands = d.mode;
    });
  },
  'setup-step'(d) {
    const limits = { strength: [1, state.setup.maxStrength], ropes: [1, 5], startCards: [0, 6] };
    tweak(() => {
      const [low, high] = limits[d.field];
      state.setup[d.field] = clamp(state.setup[d.field] + Number(d.d), low, high);
    });
  },
  'setup-clear'() {
    tweak(() => {
      state.setup.names = state.setup.names.map(() => '');
    });
  },
  'setup-cubes'(d) {
    tweak(() => {
      state.setup.cubes = !!d.on;
    });
  },
  'idle-start'() {
    tweak(() => {
      state.screen = 'setup';
    });
  },
  'idle-show'() {
    if (state.screen !== 'setup') return;
    tweak(() => {
      state.screen = 'idle';
    });
  },
  'setup-start'() {
    startGame();
    if (state.cfg.cubes) state.modal = { type: 'cubes' };
    else openDraw();
    persist();
    render();
    const gold = state.setup.startCards;
    if (!state.cfg.cubes && gold && state.cfg.hands !== 'off') toast('Hand each player <b>' + plural(gold, 'starting treasure card') + '</b>, face-down');
  },

  /* --------------------------- allegiance cubes -------------------------- */

  'cubes-deal'() {
    act(() => dealCubes());
  },
  'cubes-cycle'(d) {
    act(() => cycleCube(Number(d.p)));
  },
  'cubes-done'() {
    act(() => {
      log('Cubes: ' + state.players.map((player) => player.name + ' ' + cubeName(player.cube)).join(', ') + '.');
      state.modal = null;
      openDraw();
    });
  },
  'player-cube'(d) {
    act(() => {
      const p = Number(d.p);
      cycleCube(p);
      log(state.players[p].name + "'s cube is now " + cubeName(state.players[p].cube) + ' (host).');
    });
  },

  /* ----------------------------- the snap -------------------------------- */

  'snap-where'(d) {
    tweak(() => {
      const m = state.modal;
      m.where = m.where || {};
      m.where[d.p] = d.side;
    });
  },
  'snap-planks'(d) {
    tweak(() => {
      const m = state.modal;
      m.planks = m.planks || {};
      m.planks[d.p] = Number(d.n);
    });
  },
  'snap-roll'() {
    act(() => {
      const m = state.modal;
      m.rolls = {};
      m.stamp = uid();
      state.players.forEach((player, p) => {
        if (!player.out && player.strength > 0 && mustLeap(player, m.where[p])) m.rolls[p] = rollPeril(Math.min((m.planks || {})[p] || 0, planksOn(m.seg, m.where[p])));
      });
    });
  },
  // Everyone lands on a wall: neutrals where they stand, the sworn on their
  // own god's wall, paying for the leap if they had to make one.
  'snap-apply'() {
    act(() => {
      const m = state.modal;
      state.players.forEach((player, p) => {
        if (player.out || player.strength <= 0) return;
        const side = (m.where || {})[p];
        if (mustLeap(player, side)) {
          loseStrength(p, 1 + jaguars((m.rolls || {})[p] || []), 'death-defying leap');
          player.side = player.cube;
        } else {
          player.side = side;
        }
      });
      state.modal = null;
      state.screen = 'tally';
    });
  },

  /* ------------------------------ navigation ----------------------------- */

  undo() {
    undo();
  },
  'modal-close'() {
    const m = state.modal;
    if (!m) return;
    if (m.type === 'player' && mustDispose(m.p)) {
      return toast('<b>' + esc(state.players[m.p].name) + '</b> must play or discard a card first');
    }
    // Done on the tally's treasure entry: that player's tribute is now known,
    // even if it turned out to be nothing.
    if (m.type === 'picker' && m.multi) {
      return act(() => {
        state.players[m.p].counted = true;
        state.modal = null;
      });
    }
    tweak(() => {
      if (m.back) state.modal = m.back;
      else if (m.type === 'picker' && !m.direct && (m.purpose === 'identify' || m.purpose === 'add')) state.modal = { type: 'player', p: m.p, sel: m.u || null };
      else state.modal = null;
    });
  },
  zoom(d) {
    tweak(() => {
      state.modal = { type: 'zoom', card: d.card, back: state.modal };
    });
  },
  'open-player'(d) {
    tweak(() => {
      state.modal = { type: 'player', p: Number(d.p), sel: d.u || null };
    });
  },
  'open-discard'() {
    tweak(() => {
      state.modal = { type: 'discard' };
    });
  },
  'open-menu'() {
    tweak(() => {
      state.modal = { type: 'menu' };
    });
  },
  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => toast('Full screen was blocked by the browser'));
  },

  /* ----------------------------- drawing cards --------------------------- */

  draw(d) {
    if (screenDeals()) return;
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'draw', slot: Number(d.slot) };
    });
  },
  'draw-next'() {
    if (screenDeals()) return toast('The screen deals the pool at the start of each turn');
    const slot = firstEmpty();
    if (slot < 0) return toast('The pool is full');
    ACTIONS.draw({ slot });
  },
  'play-held'() {
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'held' };
    });
  },
  // The host hands over a random gift card, face-down. Which one is the
  // player's secret, so the screen only records that they hold a hidden gift.
  'claim-gift'(d) {
    const p = state.turn.p;
    act(() => {
      state.gifts[d.side] = Math.max(0, state.gifts[d.side] - 1);
      if (state.cfg.hands !== 'off') {
        state.players[p].hand.push({ u: uid(), c: null, k: 'gift' });
        gained(p);
      }
      log(current().name + ' takes a Gift from the Gods.');
    });
    toast('<b>' + esc(state.players[p].name) + '</b> takes a <b>Gift from the Gods</b><small>Hand them a random gift card, face-down</small>');
  },
  'pick-card'(d) {
    const m = state.modal;
    const id = d.card;
    const card = CARD[id];
    if (!m || m.type !== 'picker') return;
    if (m.purpose === 'draw' && leftInDeck(id, m.all) <= 0) {
      toast('Every <b>' + esc(card.name) + '</b> is already out of ' + (m.all ? 'both decks' : 'Deck ' + deckPhase()) + '. If the deck was reshuffled, reset the count in the Menu.');
      return;
    }
    act(() => {
      const turnPlayer = state.turn.p;
      switch (m.purpose) {
        case 'draw': {
          const slot = m.slot != null && !state.pool[m.slot] ? m.slot : firstEmpty();
          if (slot < 0) {
            state.modal = null;
            return;
          }
          // With the screen dealing, a pick here is a host correction: the card
          // comes out of the screen's deck and nothing else is dealt after it.
          const byHand = screenDeals();
          // Deck A is drawn before Deck B, so the deck in play says which copy this is.
          const deck = deckPhase() === 'A' && leftInDeck(id) <= 0 ? 'B' : deckPhase();
          let copy = byHand ? takeFromDeck(id) : null;
          if (!copy) {
            copy = copyOf(id, deck);
            state.drawn[id] = (state.drawn[id] || 0) + 1;
          }
          if (card.group === 'aog') {
            playCard(copy, turnPlayer, !byHand);
          } else {
            state.pool[slot] = copy;
            log('Drawn to the pool: ' + card.name + '.');
            if (byHand) {
              state.modal = null;
            } else {
              finish(true);
              if (m.all && state.modal && state.modal.type === 'picker') state.modal.all = true;
            }
          }
          break;
        }
        case 'aog':
          playCard(id, turnPlayer, false);
          break;
        case 'held':
          playCard(id, turnPlayer, false);
          break;
        case 'identify': {
          const hand = state.players[m.p].hand;
          const entry = hand.find((e) => e.u === m.u);
          if (entry) entry.c = id;
          const next = hand.find((e) => !e.c);
          if (!m.direct) state.modal = { type: 'player', p: m.p, sel: m.u };
          else state.modal = next ? { type: 'picker', purpose: 'identify', p: m.p, u: next.u, direct: true, quick: true } : null;
          break;
        }
        case 'add':
          state.players[m.p].hand.push({ u: uid(), c: id });
          if (!m.multi) state.modal = { type: 'player', p: m.p, sel: null };
          break;
        default:
      }
    });
  },

  /* ------------------------------- the pool ------------------------------ */

  'pool-flip'(d) {
    const why = cantFlip();
    if (why) return toast(why);
    act(() => {
      state.turn.seen[Number(d.slot)] = true;
    });
  },
  'pool-play'(d) {
    const slot = Number(d.slot);
    const why = state.turn.picks <= 0 ? 'No card picks left this turn' : cantPlay(state.pool[slot], state.turn.p);
    if (why) return toast(why);
    act(() => {
      const id = state.pool[slot];
      clearSlot(slot);
      spendPick();
      playCard(id, state.turn.p, false);
    });
  },
  'pool-take'(d) {
    const slot = Number(d.slot);
    if (state.turn.picks <= 0) return toast('No card picks left this turn');
    if (!CARD[state.pool[slot]].hold) return toast('This card cannot be taken');
    act(() => {
      const id = state.pool[slot];
      const player = current();
      clearSlot(slot);
      spendPick();
      giveCard(state.turn.p, id);
      gained(state.turn.p);
      log(player.name + ' takes ' + CARD[id].name + '.');
      announce('<b>' + esc(player.name) + '</b> takes <b>' + esc(CARD[id].name) + '</b>' + (hides(id) ? '<small>' + (id === GOLD ? 'Deal them a treasure card, face-down' : 'Hand them the card: it is theirs to keep hidden') + '</small>' : ''), id);
    });
  },
  'pool-discard'(d) {
    const slot = Number(d.slot);
    if (state.turn.picks <= 0) return toast('No card picks left this turn');
    if (!CARD[state.pool[slot]].discard) return toast('This card cannot be discarded');
    act(() => {
      const id = state.pool[slot];
      clearSlot(slot);
      spendPick();
      state.discard.push(id);
      log(current().name + ' discards ' + CARD[id].name + ' from the pool.');
    });
  },

  /* -------------------------------- the turn ----------------------------- */

  free(d) {
    const t = state.turn;
    const labels = { move: 'moves', push: 'pushes a player', pull: 'pulls a player', pass: 'passes a free action' };
    if (!(t.frees > 0 || (d.kind === 'move' && t.bonus > 0))) return toast('No free actions left this turn');
    act(() => {
      if (d.kind === 'move' && t.bonus > 0) state.turn.bonus -= 1;
      else state.turn.frees -= 1;
      log(current().name + ' ' + labels[d.kind] + '.');
    });
    toast('<b>' + esc(current().name) + '</b> ' + labels[d.kind]);
  },
  marker(d) {
    act(() => {
      const t = state.turn;
      if (d.kind === 'bonus') {
        t.bonus = Math.max(0, t.bonus - 1);
        return;
      }
      // The marker that was tapped is the one that turns on or off.
      const mask = markerMask(d.kind);
      const i = Number(d.i);
      if (!(i >= 0 && i < mask.length)) return;
      mask[i] = !mask[i];
      t.marks = t.marks || {};
      t.marks[d.kind] = mask;
      t[d.kind] = mask.filter((used) => !used).length;
    });
  },
  // One tap: the button itself shows what the player has not used, and the
  // deck picker opens for the new player's draw.
  'next-turn'() {
    const t = state.turn;
    const owed = picksOwed();
    if (owed) return toast('<b>' + esc(current().name) + '</b> still has ' + plural(owed, 'Bridge card') + ' to select');
    const over = whoMustDispose();
    if (over >= 0) {
      return tweak(() => {
        state.modal = { type: 'player', p: over, sel: null, limit: true };
      });
    }
    act(() => {
      const p = nextActive(t.p);
      state.turn = newTurn(p, t.n + 1);
      log(current().name + "'s turn.");
      openDraw();
    });
    // The deck picker names the player itself.
    if (!state.modal) toast('<b>' + esc(current().name) + '</b>&rsquo;s turn' + (state.turn.blind ? ' &middot; blinded' : ''));
  },
  str(d) {
    const p = Number(d.p);
    act(() => {
      const moved = addStrength(p, Number(d.d));
      if (moved) log(state.players[p].name + ' strength ' + signed(moved) + ' (host).');
    });
  },
  rope(d) {
    const seg = Number(d.seg);
    act(() => {
      if (Number(d.d) < 0) {
        cutRope(seg, 'Host');
      } else if (state.bridge[seg] < state.cfg.ropes) {
        state.bridge[seg] += 1;
        if (state.snapped === seg) state.snapped = null;
        log('Host restores a rope on segment ' + SEG[seg] + '.');
      }
    });
  },

  /* ------------------------ effects and Acts of God ---------------------- */

  'fx-roll'() {
    act(() => {
      const m = state.modal;
      const fx = effectOf(m.card);
      m.stamp = uid();
      if (fx.type === 'weaken' || fx.type === 'termites') {
        m.seg = rollDie(fx.die);
      } else if (fx.type === 'storm' || fx.type === 'monkey') {
        if (m.seg == null) {
          m.seg = rollDie(fx.die);
        } else {
          m.rolls = {};
          m.sel.forEach((p) => {
            m.rolls[p] = rollPeril(fx.dice);
          });
        }
      } else if (fx.type === 'trial') {
        m.rolls = {};
        state.players.forEach((player, p) => {
          player.dist = m.dist[p];
          m.rolls[p] = player.out ? [] : rollPeril(m.dist[p]);
        });
      } else if (fx.type === 'jaguars') {
        m.rolls = rollPeril(fx.dice);
      }
    });
  },
  'fx-apply'() {
    act(() => {
      const m = state.modal;
      const card = CARD[m.card];
      const fx = effectOf(m.card);
      switch (fx.type) {
        case 'weaken':
          finish(m.fromDraw);
          if (cutRope(m.seg, card.name)) return;
          break;
        case 'termites':
          state.termites += 1;
          log('Termites beside segment ' + SEG[m.seg] + '.');
          finish(m.fromDraw);
          break;
        case 'gift':
          state.gifts[fx.side] += 1;
          log('A gift token appears at ' + RULES.gods[fx.side].name + "'s end.");
          finish(m.fromDraw);
          break;
        case 'trial':
          state.players.forEach((_, p) => loseStrength(p, jaguars(m.rolls[p] || []), card.name));
          finish(m.fromDraw);
          break;
        case 'storm':
          m.sel.forEach((p) => loseStrength(p, jaguars(m.rolls[p]), card.name));
          finish(m.fromDraw);
          break;
        // The screen picks the lost card itself, from everything that player
        // holds: a card shown on screen, or one of the hidden ones in their hand.
        case 'monkey':
          m.lost = m.sel.map((p) => {
            const player = state.players[p];
            if (!fullHands()) return { p, unseen: true };
            if (!player.hand.length) {
              log(player.name + ' has no cards for the monkey.');
              return { p, none: true };
            }
            const entry = player.hand.splice(randInt(player.hand.length), 1)[0];
            if (entry.c && entry.c !== GOLD) state.discard.push(entry.c);
            log(player.name + ' loses ' + cardLabel(entry) + ' to the monkey.');
            return { p, c: entry.c, k: entry.k || null };
          });
          m.step = 'lost';
          break;
        case 'peek': {
          if (screenDeals() && m.order) {
            const top = m.order.map((at) => state.deck[at]);
            state.deck.splice(0, top.length, ...top);
            log(state.players[m.actor].name + ' reorders the next ' + plural(top.length, 'card') + ' of the deck.');
          }
          finish(m.fromDraw);
          break;
        }
        case 'jaguars': {
          const gained = addStrength(m.actor, jaguars(m.rolls));
          log(state.players[m.actor].name + ' gains ' + gained + ' strength.');
          finish(m.fromDraw);
          break;
        }
        default:
          finish(m.fromDraw);
      }
    });
  },
  // A card dragged onto another in the same row. In a hand or the Toucan's
  // cards it takes that place and the rest shuffle along; in the pool the two
  // spaces trade. None of it changes the game, so it is not an undo step.
  'sort-drop'(d) {
    const from = Number(d.from);
    const to = Number(d.to);
    if (from === to || !(from >= 0) || !(to >= 0)) return;
    const shift = (list) => list.splice(to, 0, list.splice(from, 1)[0]);
    juiceQuiet = true;
    tweak(() => {
      const m = state.modal;
      if (d.kind === 'peek' && m && m.type === 'fx') {
        const n = Math.min(effectOf(m.card).count, state.deck.length);
        m.order = m.order || Array.from({ length: n }, (_, i) => i);
        shift(m.order);
        m.pick = null;
      } else if (d.kind === 'hand' && state.players[Number(d.p)]) {
        shift(state.players[Number(d.p)].hand);
      } else if (d.kind === 'pool' && state.screen === 'game') {
        const swap = (list) => {
          [list[from], list[to]] = [list[to], list[from]];
        };
        swap(state.pool);
        if (state.turn.seen) swap(state.turn.seen);
      }
    });
  },
  // Toucan Warning: tap one of the next cards, then another, to swap them.
  'fx-peek'(d) {
    tweak(() => {
      const m = state.modal;
      const pos = Number(d.pos);
      const n = Math.min(effectOf(m.card).count, state.deck.length);
      m.order = m.order || Array.from({ length: n }, (_, i) => i);
      if (m.pick == null) {
        m.pick = pos;
      } else {
        [m.order[m.pick], m.order[pos]] = [m.order[pos], m.order[m.pick]];
        m.pick = null;
      }
    });
  },
  'fx-done'() {
    act(() => finish(state.modal.fromDraw));
  },
  'fx-dist'(d) {
    tweak(() => {
      state.modal.dist[Number(d.p)] = Number(d.n);
    });
  },
  'fx-toggle'(d) {
    tweak(() => {
      const sel = state.modal.sel;
      const p = Number(d.p);
      const at = sel.indexOf(p);
      if (at >= 0) sel.splice(at, 1);
      else sel.push(p);
      sel.sort((a, b) => a - b);
    });
  },
  'fx-vulture'(d) {
    act(() => {
      const m = state.modal;
      const id = state.discard.splice(Number(d.i), 1)[0];
      const player = state.players[m.actor];
      giveCard(m.actor, id);
      gained(m.actor);
      log(player.name + ' takes ' + CARD[id].name + ' from the discard pile (' + CARD[m.card].name + ').');
      announce('<b>' + esc(player.name) + '</b> takes <b>' + esc(CARD[id].name) + '</b><small>From the discard pile</small>', id);
      finish(m.fromDraw);
    });
  },
  'fx-target'(d) {
    const p = Number(d.p);
    act(() => {
      const m = state.modal;
      const fx = effectOf(m.card);
      const actor = state.players[m.actor];
      const target = state.players[p];
      if (fx.type === 'strength') {
        const moved = addStrength(p, fx.target);
        if (fx.self) addStrength(m.actor, fx.self);
        log(target.name + ' strength ' + signed(moved) + (fx.self ? ', ' + actor.name + ' ' + signed(fx.self) : '') + ' (' + CARD[m.card].name + ').');
        finish(m.fromDraw);
      } else if (fx.type === 'blind') {
        target.blindNext = true;
        log(target.name + ' is blinded for their next turn.');
        finish(m.fromDraw);
      } else if (fx.type === 'take') {
        if (takeBlock(fx, target)) return;
        m.target = p;
        m.step = 'card';
      } else if (fx.type === 'swap') {
        m.target = p;
        m.step = 'give';
      }
    });
  },
  'fx-seg'(d) {
    act(() => {
      const m = state.modal;
      finish(m.fromDraw);
      cutRope(Number(d.seg), CARD[m.card].name);
    });
  },
  'fx-give'(d) {
    act(() => {
      const m = state.modal;
      const entry = d.u ? takeFromHand(m.actor, d.u) : null;
      if (entry) {
        state.players[m.target].hand.push(entry);
      }
      log(state.players[m.actor].name + ' gives ' + (entry ? cardLabel(entry) : 'a card') + ' to ' + state.players[m.target].name + '.');
      m.step = 'card';
    });
  },
  'fx-card'(d) {
    act(() => {
      const m = state.modal;
      const entry = d.u ? takeFromHand(m.target, d.u) : null;
      if (entry) {
        state.players[m.actor].hand.push(entry);
      }
      gained(m.actor);
      log(state.players[m.actor].name + ' takes ' + (entry ? cardLabel(entry) : 'a card') + ' from ' + state.players[m.target].name + '.');
      finish(m.fromDraw);
    });
  },

  /* ----------------------------- player sheet ---------------------------- */

  'hand-select'(d) {
    tweak(() => {
      state.modal.sel = state.modal.sel === d.u ? null : d.u;
    });
  },
  'hand-play'() {
    const held = state.players[state.modal.p].hand.find((e) => e.u === state.modal.sel);
    if (!held) return;
    const why = cantPlayHeld(state.modal.p, held);
    if (why) return toast(why);
    act(() => {
      const m = state.modal;
      const entry = takeFromHand(m.p, m.sel);
      if (entry && entry.c) playCard(entry.c, m.p, false);
    });
  },
  'hand-discard'() {
    const held = state.players[state.modal.p].hand.find((e) => e.u === state.modal.sel);
    if (!held) return;
    if (held.c && !CARD[held.c].discard) return toast('This card cannot be discarded');
    if (fullHands() && state.screen === 'game' && !overLimit(state.modal.p)) return toast('Held cards are only discarded when over the ' + state.cfg.handLimit + '-card limit');
    act(() => {
      const m = state.modal;
      const entry = takeFromHand(m.p, m.sel);
      if (!entry) return;
      if (entry.c) state.discard.push(entry.c);
      log(state.players[m.p].name + ' discards ' + cardLabel(entry) + '.');
      settleLimit(m);
    });
  },
  // A host correction: the card leaves the hand without going to the discard pile.
  'hand-remove'() {
    act(() => {
      const m = state.modal;
      const entry = takeFromHand(m.p, m.sel);
      if (!entry) return;
      log('Host removes ' + cardLabel(entry) + ' from ' + state.players[m.p].name + '.');
      settleLimit(m);
    });
  },
  'hand-identify'() {
    const m = state.modal;
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'identify', p: m.p, u: m.sel };
    });
  },
  'hand-hide'() {
    act(() => {
      const m = state.modal;
      const entry = state.players[m.p].hand.find((e) => e.u === m.sel);
      if (entry) entry.c = null;
    });
  },
  'hand-give-open'() {
    tweak(() => {
      state.modal.giving = !state.modal.giving;
    });
  },
  'hand-give'(d) {
    const to = Number(d.p);
    act(() => {
      const m = state.modal;
      const entry = takeFromHand(m.p, m.sel);
      m.giving = false;
      if (!entry) return;
      state.players[to].hand.push(entry);
      log(state.players[m.p].name + ' gives ' + cardLabel(entry) + ' to ' + state.players[to].name + '.');
      settleLimit(m);
    });
  },
  'hand-add'() {
    const m = state.modal;
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'add', p: m.p };
    });
  },
  'hand-add-hidden'() {
    act(() => {
      state.players[state.modal.p].hand.push({ u: uid(), c: null });
    });
  },
  // Sits a player out, or brings them back. They keep their cards and cube.
  // If it was their turn, play moves straight on to the next player.
  'player-out'() {
    act(() => {
      const p = state.modal.p;
      const player = state.players[p];
      player.out = !player.out;
      log(player.name + (player.out ? ' sits out.' : ' is back in.'));
      if (player.out && state.screen === 'game' && state.turn.p === p && nextActive(p) !== p) {
        state.turn = newTurn(nextActive(p), state.turn.n + 1);
        log(current().name + "'s turn.");
        state.modal = null;
        openDraw();
      }
    });
  },
  'player-flag'(d) {
    act(() => {
      const player = state.players[state.modal.p];
      if (d.flag === 'blind') player.blindNext = !player.blindNext;
      else player.shields[d.flag] = !player.shields[d.flag];
    });
  },

  /* --------------------------------- tally ------------------------------- */

  'go-tally'() {
    act(() => {
      if (state.cfg.cubes) {
        state.players.forEach((player) => {
          if (player.side == null && RULES.gods[player.cube]) player.side = player.cube;
        });
      }
      state.modal = null;
      state.screen = 'tally';
    });
  },
  'tally-back'() {
    act(() => {
      state.screen = 'game';
    });
  },
  'tally-side'(d) {
    act(() => {
      const player = state.players[Number(d.p)];
      player.side = player.side === d.side ? null : d.side;
    });
  },
  'tally-reveal'(d) {
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'identify', p: Number(d.p), u: d.u, direct: true, quick: true };
    });
  },
  'tally-add'(d) {
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'add', p: Number(d.p), direct: true, multi: true };
    });
  },
  'pick-all'() {
    tweak(() => {
      state.modal.all = !state.modal.all;
    });
  },
  'pick-more'() {
    tweak(() => {
      state.modal.quick = false;
    });
  },
  'tally-risk'(d) {
    tweak(() => {
      state.modal = { type: 'risk', p: d.p == null ? null : Number(d.p) };
    });
  },
  'risk-roll'() {
    act(() => {
      state.modal.rolls = rollPeril(RULES.bristol.dice);
      state.modal.stamp = uid();
    });
  },
  'risk-apply'() {
    act(() => {
      const m = state.modal;
      const n = jaguars(m.rolls);
      if (m.p != null) state.players[m.p].risk = { n };
      log((m.p != null ? state.players[m.p].name + ' rolls ' : 'Bristol Gold: ') + plural(n, 'jaguar') + ' for the painted rocks.');
      state.modal = null;
    });
  },
  'tally-tribute'(d) {
    act(() => {
      state.tribute = state.tribute || { blue: 0, red: 0 };
      state.tribute[d.side] = Math.max(0, state.tribute[d.side] + Number(d.d));
    });
  },
  'tally-declare'() {
    act(() => {
      state.declared = !state.declared;
    });
  },
  'tally-fell'(d) {
    act(() => {
      const player = state.players[Number(d.p)];
      player.fell = !hasFallen(player);
    });
  },
  'new-game'() {
    ACTIONS['ask-new-game']();
  },
  'ask-new-game'() {
    tweak(() => {
      state.modal = {
        type: 'confirm',
        title: 'Start a new game?',
        text: 'This clears the bridge, hands and log. Player names are kept for the next setup, where they can be cleared.',
        yes: 'new-game-yes',
        label: 'New game',
      };
    });
  },
  'new-game-yes'() {
    history = [];
    state = freshSetup(state.setup);
    persist();
    render();
  },

  /* -------------------------------- host menu ---------------------------- */

  'menu-bridge'(d) {
    tweak(() => {
      state.setup.bridge = d.bridge;
    });
  },
  'menu-layout'(d) {
    tweak(() => {
      state.setup.layout = d.layout;
    });
  },
  'menu-hands'(d) {
    act(() => {
      state.cfg.hands = d.mode;
    });
  },
  'menu-turn'(d) {
    act(() => {
      state.turn[d.field] = Math.max(0, state.turn[d.field] + Number(d.d));
    });
  },
  'menu-reset-deck'() {
    const fresh = screenDeals();
    act(() => {
      if (fresh) buildDeck();
      else state.drawn = {};
      log(fresh ? 'Host reshuffles the whole deck.' : 'Host resets the deck count.');
    });
    toast(fresh ? 'Deck reshuffled' : 'Deck count reset');
  },
  // Who deals the pool. Switching to the screen mid-game builds its deck from
  // the cards that have not come out yet.
  'menu-deal'(d) {
    act(() => {
      state.cfg.deal = d.mode;
      state.setup.deal = d.mode;
      if (d.mode === 'screen') buildDeck(state.drawn);
      log(d.mode === 'screen' ? 'The screen now deals the pool.' : 'The host now picks what comes off the deck.');
    });
  },
  'menu-deal-now'() {
    if (firstEmpty() < 0) return toast('The pool is full');
    act(() => {
      state.modal = null;
      dealPool();
    });
  },
  'menu-pick'() {
    if (firstEmpty() < 0) return toast('The pool is full: there is no space to put a card in');
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'draw', slot: firstEmpty() };
    });
  },
  'menu-current'(d) {
    act(() => {
      state.turn = newTurn(Number(d.p), state.turn.n);
      log('Host makes ' + current().name + ' the current player.');
    });
  },
  'menu-count'(d) {
    act(() => {
      if (d.field === 'termites') state.termites = Math.max(0, state.termites + Number(d.d));
      else state.gifts[d.field] = Math.max(0, state.gifts[d.field] + Number(d.d));
    });
  },
  'menu-aog'() {
    tweak(() => {
      state.modal = { type: 'picker', purpose: 'aog' };
    });
  },
  'menu-roll'(d) {
    tweak(() => {
      state.modal.test = { kind: d.kind, face: rollDie(d.kind), stamp: uid() };
    });
  },
  'menu-copy'() {
    const text = JSON.stringify(state, null, 2);
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Game state copied'), () => toast('Could not copy'));
    else toast('Copying is not available here');
  },
};

/* ---------------------------------- wiring -------------------------------- */

// How long the setup screen may sit untouched before the idle screen returns.
const IDLE_AFTER_MS = 3 * 60 * 1000;

const CLOSE_ON_BACKDROP = ['picker', 'player', 'discard', 'menu', 'zoom', 'confirm'];

function fitStage() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.getElementById('stage').style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
}

// Stops the gestures a crowd will make by accident on a public touchscreen:
// pinch and double-tap zoom, the long-press menu, dragging images, and the
// screen going to sleep. A mouse right-click still works, for debugging.
function guardKiosk() {
  let pointer = 'mouse';
  // The page records which kind of pointer was used last, so the stylesheet can
  // keep hover states for a mouse and never leave one stuck after a touch.
  const noteInput = (event) => {
    const kind = event.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (document.documentElement.dataset.input !== kind) document.documentElement.dataset.input = kind;
  };
  document.addEventListener('pointermove', noteInput, true);
  document.addEventListener('pointerdown', (event) => {
    pointer = event.pointerType || 'mouse';
    noteInput(event);
  }, true);
  document.addEventListener('contextmenu', (event) => {
    if (pointer !== 'mouse') event.preventDefault();
  });
  document.addEventListener('dragstart', (event) => event.preventDefault());
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((name) => document.addEventListener(name, (event) => event.preventDefault()));
  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });

  let lock = null;
  const stayAwake = () => {
    if (lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then((held) => {
      lock = held;
      held.addEventListener('release', () => {
        lock = null;
      });
    }, () => {});
  };
  document.addEventListener('pointerdown', stayAwake);

  // A setup screen left untouched goes back to the idle screen, ready for the
  // next group. Names typed so far are kept. A game in progress is never left.
  let rest = 0;
  const restSoon = () => {
    clearTimeout(rest);
    rest = setTimeout(() => {
      if (state.screen === 'setup' && !state.modal) ACTIONS['idle-show']();
    }, IDLE_AFTER_MS);
  };
  ['pointerdown', 'keydown'].forEach((name) => document.addEventListener(name, restSoon, true));
  restSoon();
  document.addEventListener('visibilitychange', stayAwake);
  stayAwake();
}

function boot() {
  const stage = document.getElementById('stage');

  stage.addEventListener('click', (event) => {
    const target = event.target.closest('[data-act]');
    if (!target) {
      if (event.target.id === 'modal' && state.modal && CLOSE_ON_BACKDROP.includes(state.modal.type)) ACTIONS['modal-close']();
      return;
    }
    if (target.disabled) return;
    // A move the rules do not allow says why and does nothing.
    if (target.dataset.why) {
      toast(target.dataset.why);
      return;
    }
    if (target.classList.contains('spent')) {
      toast(target.dataset.act === 'free' ? 'No free actions left this turn' : 'No card picks left this turn');
      return;
    }
    const handler = ACTIONS[target.dataset.act];
    if (handler) handler(target.dataset, target);
  });

  // Typing a name must not redraw the field under the cursor.
  stage.addEventListener('input', (event) => {
    const i = event.target.dataset.name;
    if (i == null || state.screen !== 'setup') return;
    state.setup.names[Number(i)] = event.target.value;
    persist();
  });

  stage.addEventListener('change', (event) => {
    const p = event.target.dataset.rename;
    if (p == null) return;
    const name = event.target.value.trim();
    if (name) act(() => {
      state.players[Number(p)].name = name;
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.target.tagName === 'INPUT') return;
    if (event.key === 'Escape' && state.modal && CLOSE_ON_BACKDROP.includes(state.modal.type)) ACTIONS['modal-close']();
    if ((event.metaKey || event.ctrlKey) && event.key === 'z') {
      event.preventDefault();
      undo();
    }
  });

  window.addEventListener('resize', fitStage);
  fitStage();
  // A font that arrives after the first draw changes how much room text takes.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSetup);
  guardKiosk();
  bootDrag();

  if (!restore()) state = freshSetup();
  render();
}

boot();
