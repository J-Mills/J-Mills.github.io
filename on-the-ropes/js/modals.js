'use strict';

// Everything that opens over the main screen: the card picker, card effects
// and Acts of God, a player's sheet, the discard pile and the host menu.

function viewModal(m) {
  switch (m.type) {
    case 'picker':
      return viewPicker(m);
    case 'fx':
      return viewFx(m);
    case 'player':
      return viewPlayer(m);
    case 'discard':
      return viewDiscard();
    case 'menu':
      return viewMenu(m);
    case 'snap':
      return viewSnap(m);
    case 'zoom':
      return viewZoom(m);
    case 'confirm':
      return viewConfirm(m);
    case 'risk':
      return viewRisk(m);
    case 'cubes':
      return viewCubes();
    default:
      return '';
  }
}

function byName(a, b) {
  return a.name.localeCompare(b.name);
}

/* ---------------------------------- dice ---------------------------------- */

// A die is a real cube of six faces. The rolled face is at the front, where it
// comes to rest; the other five are the rest of that die's faces, so what flashes
// past as it tumbles is what the physical die could show.
const CUBE_SIDES = ['front', 'back', 'right', 'left', 'top', 'bottom'];

function dieHtml(kind, face, stamp, i) {
  const others = RULES.dice[kind].faces.slice();
  others.splice(others.indexOf(face), 1);
  const sides = [face].concat(others)
    .map((f, k) => '<i class="die-face ' + CUBE_SIDES[k] + (kind === 'peril' ? ' ' + f : '') + '">' + (kind === 'peril' ? '' : SEG[f]) + '</i>')
    .join('');
  const final = kind === 'peril' ? face : SEG[face];
  const label = kind === 'peril' ? (face === 'jaguar' ? 'Jaguar' : 'Blank') : 'Segment ' + SEG[face];
  return (
    '<span class="die ' + kind + '" data-roll="' + stamp + '-' + i + '" data-kind="' + kind + '" data-final="' + final + '" role="img" aria-label="' + label + '">' +
    '<span class="die-cube">' + sides + '</span></span>'
  );
}

function diceRow(kind, faces, stamp, offset) {
  return faces.map((face, i) => dieHtml(kind, face, stamp, (offset || 0) + i)).join('');
}

const seenRolls = new Set();

// How long one die takes to be thrown, tumble and come to rest, and the gap
// between one die leaving the hand and the next. The stylesheet uses the same
// figures (--roll and --d).
const ROLL_MS = 1150;
const ROLL_GAP_MS = 60;

// Throws any die that has not been shown yet. Each gets its own spin and drift,
// so a handful of dice do not move in step; all of them end face-on.
function animateDice() {
  const fresh = Array.from(document.querySelectorAll('#modal .die[data-roll]')).filter((die) => !seenRolls.has(die.dataset.roll));
  if (!fresh.length) return;
  const sheet = document.querySelector('#modal .sheet');
  if (sheet) sheet.classList.add('dice-busy');
  let pending = fresh.length;
  const turn = () => (randInt(2) ? 1 : -1) * (540 + randInt(720));
  fresh.forEach((die, i) => {
    seenRolls.add(die.dataset.roll);
    const delay = Math.min(i, 8) * ROLL_GAP_MS;
    die.style.setProperty('--rx', turn() + 'deg');
    die.style.setProperty('--ry', turn() + 'deg');
    die.style.setProperty('--rz', (randInt(2) ? 1 : -1) * randInt(200) + 'deg');
    die.style.setProperty('--tx', (randInt(2) ? 1 : -1) * (0.25 + randInt(60) / 100) + '');
    die.style.setProperty('--d', delay + 'ms');
    die.classList.add('rolling');
    setTimeout(() => {
      die.classList.remove('rolling');
      die.classList.add('landed');
      pending -= 1;
      if (pending === 0 && sheet) {
        sheet.classList.remove('dice-busy');
        sheet.classList.add('just-landed');
      }
    }, ROLL_MS + delay);
  });
}

/* --------------------------------- picker --------------------------------- */

function pickButton(card, showLeft, whole) {
  let badge = '';
  let out = false;
  if (showLeft) {
    const left = leftInDeck(card.id, whole);
    out = left <= 0;
    badge = '<span class="pick-left ' + (left <= 0 ? 'none' : '') + '">' + (left <= 0 ? 'all out' : left + ' left') + '</span>';
  }
  return (
    '<button class="pick' + (out ? ' out' : '') + '" data-act="pick-card" data-card="' + card.id + '"' + (out ? ' aria-disabled="true"' : '') + '>' + cardImg(card.id, 'pick-img') + badge + '<span class="pick-name">' + esc(card.name) + '</span></button>'
  );
}

function pickSection(label, cards, showLeft, whole) {
  if (!cards.length) return '';
  return '<section class="pick-sec"><h3>' + label + '</h3><div class="pick-grid">' + cards.slice().sort(byName).map((card) => pickButton(card, showLeft, whole)).join('') + '</div></section>';
}

function viewPicker(m) {
  const inBridge = (card) => qtyOf(card, 'A') + qtyOf(card, 'B') > 0;
  let title = '';
  let note = '';
  let body = '';
  let tools = '';
  // The quick reveal shows its few cards large; with more to offer it uses the normal grid.
  let dense = false;
  if (m.purpose === 'draw') {
    const empty = state.pool.filter((id) => !id).length;
    // Deck A is on top of Deck B: only the cards of the deck being drawn are offered.
    const phase = deckPhase();
    const here = (card) => (m.all ? inBridge(card) : qtyOf(card, phase) > 0);
    title = screenDeals() ? 'Put a card in the pool by hand' : 'Which card came off the deck?';
    note = '<b>' + esc(current().name) + '</b>&rsquo;s turn' + (state.turn.blind ? ' (blinded)' : '') + ' &middot; ' + plural(empty, 'empty space') + ' in the pool &middot; ' +
      (m.all ? 'every card in both decks' : 'Deck ' + phase + ', ' + plural(leftInPhase(), 'card') + ' left');
    tools = '<button class="btn ghost small" data-act="pick-all">' + (m.all ? 'Deck ' + phase + ' only' : 'Show every card') + '</button>';
    body =
      pickSection('Acts of God', CARDS.filter((c) => c.group === 'aog' && here(c)), true, m.all) +
      pickSection('Actions (play or discard)', CARDS.filter((c) => c.kind === 'action' && here(c)), true, m.all) +
      pickSection('Items (play, take or discard)', CARDS.filter((c) => c.kind === 'item' && here(c)), true, m.all) +
      pickSection('Treasure', [CARD[GOLD]], true, m.all);
  } else if (m.purpose === 'aog') {
    title = 'Trigger an Act of God';
    note = 'Does not count as a card drawn';
    body = pickSection('Acts of God', CARDS.filter((c) => c.group === 'aog'));
  } else if (m.purpose === 'held') {
    title = 'Which held card is ' + esc(current().name) + ' playing?';
    body = pickSection('Items', CARDS.filter((c) => c.kind === 'item')) + pickSection('Gifts from the Gods', CARDS.filter((c) => c.group === 'gift' && inPlay(c)));
  } else if (m.purpose === 'identify' && m.quick) {
    const hand = state.players[m.p].hand;
    const left = hand.filter((entry) => !entry.c).length;
    // What is offered first depends on where the face-down card came from.
    const kind = (hand.find((entry) => entry.u === m.u) || {}).k;
    dense = kind === 'gold';
    title = 'Which card is ' + esc(state.players[m.p].name) + ' revealing?';
    note = plural(left, 'face-down card') + ' left';
    body =
      (kind === 'gift'
        ? pickSection('Gifts from the Gods', CARDS.filter((c) => c.group === 'gift' && inPlay(c)))
        : pickSection('Starting treasure', CARDS.filter((c) => qtyOf(c, 'S'))) + (kind === 'gold' ? pickSection('Bridge treasure', CARDS.filter((c) => c.group === 'treasure' && inBridge(c))) : '')) +
      '<div class="pick-more"><button class="btn ghost" data-act="pick-more">Another card&hellip;</button></div>';
  } else if (m.purpose === 'add' && m.multi) {
    const hand = state.players[m.p].hand;
    const added = hand.filter((entry) => entry.c).map((entry) => CARD[entry.c].name);
    title = 'Add ' + esc(state.players[m.p].name) + '&rsquo;s treasure';
    note = added.length ? '<b>' + plural(added.length, 'card') + '</b>: ' + esc(added.slice(-5).join(', ')) + (added.length > 5 ? '&hellip;' : '') : 'Tap each card as it is revealed';
    tools = '<button class="btn ghost small" data-act="undo">Undo last</button>';
    body =
      pickSection('Starting treasure', CARDS.filter((c) => qtyOf(c, 'S'))) +
      pickSection('Bridge treasure', CARDS.filter((c) => c.group === 'treasure' && inBridge(c))) +
      pickSection('Gifts from the Gods', CARDS.filter((c) => c.group === 'gift' && inPlay(c)));
  } else {
    const who = esc(state.players[m.p].name);
    title = m.purpose === 'identify' ? 'Which card is ' + who + ' revealing?' : 'Add a card to ' + who + '&rsquo;s hand';
    body =
      pickSection('Starting treasure', CARDS.filter((c) => qtyOf(c, 'S'))) +
      pickSection('Bridge treasure', CARDS.filter((c) => c.group === 'treasure' && inBridge(c))) +
      pickSection('Items', CARDS.filter((c) => c.kind === 'item')) +
      pickSection('Gifts from the Gods', CARDS.filter((c) => c.group === 'gift' && inPlay(c)));
  }
  return (
    '<div class="sheet picker' + (m.quick && !dense ? ' quick' : '') + '">' +
    '<header class="sheet-head"><h2>' + title + '</h2><span>' + note + '</span>' + tools +
    '<button class="btn ' + (m.multi ? 'go' : 'ghost') + '" data-act="modal-close">' + (m.multi ? 'Done' : 'Close') + '</button></header>' +
    '<div class="pick-body">' + body + '</div></div>'
  );
}

/* ---------------------------- effects and Acts of God --------------------- */

// `blocked` may return a reason a player cannot be chosen; their button is then disabled.
function playerButtons(act, exclude, extra, blocked) {
  return (
    '<div class="who-grid">' +
    state.players
      .map((player, p) => {
        if (p === exclude || player.out) return '';
        const why = blocked ? blocked(player, p) : '';
        return (
          '<button class="who" style="--pc:' + player.colour + '" data-act="' + act + '" data-p="' + p + '"' + (why ? ' disabled' : '') + '>' +
          '<b>' + esc(player.name) + '</b><span>' + (why || (extra ? extra(player, p) : 'Strength ' + player.strength)) + '</span></button>'
        );
      })
      .join('') +
    '</div>'
  );
}

function handButtons(p, act) {
  const hand = state.players[p].hand;
  let out = hand.map((entry) => '<button class="hand-pick" data-act="' + act + '" data-u="' + entry.u + '">' + handThumb(entry, 'hand-pick-img') + '<span>' + esc(entry.c ? CARD[entry.c].name : hiddenName(entry)) + '</span></button>').join('');
  if (!fullHands()) out += '<button class="hand-pick off" data-act="' + act + '" data-u=""><span class="off-card">?</span><span>A card not shown on screen</span></button>';
  return '<div class="hand-grid">' + (out || '<em>No cards to choose from.</em>') + '</div>';
}

// Why a player cannot be the target of a take: Defend shields their cards, and
// with every hand on screen an empty hand has nothing to take.
function takeBlock(fx, player) {
  if (fx.type !== 'take') return '';
  if (player.shields.cards) return 'Defended';
  if (fullHands() && !player.hand.length) return 'No cards';
  return '';
}

function lossLine(player, n) {
  if (!n) return '<span class="loss none">Safe</span>';
  return '<span class="loss"><b>&minus;' + n + '</b><small>strength ' + player.strength + ' &rarr; ' + Math.max(0, player.strength - n) + '</small></span>';
}

// The result of a roll, in a few big words, shown once the dice come to rest.
function announceLine(big, detail, small) {
  return '<div class="fx-announce after-roll' + (small ? ' small' : '') + '"><b>' + big + '</b>' + (detail ? '<span>' + detail + '</span>' : '') + '</div>';
}

function hitLine(losses) {
  const hit = losses.filter((n) => n > 0).length;
  return announceLine(hit ? plural(hit, 'player') + ' hit' : 'Everyone is safe', '', true);
}

function fxButton(act, label, wait, cls) {
  return '<button class="btn ' + (cls || 'go') + '" data-act="' + act + '"' + (wait ? ' data-wait' : '') + '>' + label + '</button>';
}

function viewFx(m) {
  const card = CARD[m.card];
  const fx = effectOf(m.card);
  const actor = state.players[m.actor];
  const hands = state.cfg.hands;
  let body = '';
  let foot = '';

  switch (fx.type) {
    case 'weaken': {
      const dieName = RULES.dice[fx.die].name;
      if (m.seg == null) {
        body = '<p class="fx-prompt">Roll the ' + dieName + ' to see which segment weakens.</p>';
        foot = fxButton('fx-roll', 'Roll the ' + dieName);
      } else {
        const ropes = state.bridge[m.seg];
        body =
          '<div class="dice-line solo">' + dieHtml(fx.die, m.seg, m.stamp, 0) + '</div>' +
          announceLine('Segment ' + SEG[m.seg], 'Loses a rope: ' + ropes + ' &rarr; ' + Math.max(0, ropes - 1) + (ropes === 1 ? ' &mdash; <em>the bridge snaps!</em>' : ''));
        foot = fxButton('fx-apply', 'Cut the rope', true);
      }
      break;
    }
    case 'termites': {
      if (m.seg == null) {
        body = '<p class="fx-prompt">Roll the Brown die to see where the termites strike.</p>';
        foot = fxButton('fx-roll', 'Roll the Brown die');
      } else {
        body =
          '<div class="dice-line solo">' + dieHtml('brown', m.seg, m.stamp, 0) + '</div>' +
          announceLine('Segment ' + SEG[m.seg], 'Place a termite token on a space beside it. Nobody can stand there now.');
        foot = fxButton('fx-apply', 'Token placed', true);
      }
      break;
    }
    case 'gift': {
      const god = RULES.gods[fx.side];
      body = '<p class="fx-prompt">A gift token appears at <b class="' + fx.side + '">' + god.name + '</b>&rsquo;s end of the bridge. A player on that plank may discard it to take a Gift from the Gods.</p>';
      foot = fxButton('fx-apply', 'Place the gift token');
      break;
    }
    case 'trial': {
      if (!m.rolls) {
        const rows = state.players
          .map((player, p) => {
            if (player.out) return '';
            let steps = '';
            for (let n = 0; n <= fx.maxDice; n++) steps += '<button class="' + (m.dist[p] === n ? 'on' : '') + '" data-act="fx-dist" data-p="' + p + '" data-n="' + n + '">' + n + '</button>';
            return '<div class="roll-row" style="--pc:' + player.colour + '"><b>' + esc(player.name) + '</b><div class="seg-toggle dist">' + steps + '</div></div>';
          })
          .join('');
        body = '<p class="fx-prompt">How many planks is each player from the centre plank? They roll that many peril dice.</p><div class="roll-rows">' + rows + '</div>';
        foot = fxButton('fx-roll', 'Roll the peril dice');
      } else {
        let offset = 0;
        const rows = state.players
          .map((player, p) => {
            if (player.out) return '';
            const rolls = m.rolls[p] || [];
            const dice = rolls.length ? diceRow('peril', rolls, m.stamp, offset) : '<span class="no-dice">Centre plank: no dice</span>';
            offset += rolls.length;
            return '<div class="roll-row" style="--pc:' + player.colour + '"><b>' + esc(player.name) + '</b><div class="dice-line">' + dice + '</div><div class="after-roll">' + lossLine(player, jaguars(rolls)) + '</div></div>';
          })
          .join('');
        const active = state.players.filter((player) => !player.out);
        body = hitLine(state.players.map((player, p) => (player.out ? 0 : jaguars(m.rolls[p] || [])))) + '<div class="roll-rows' + (active.length > 4 ? ' cols-2' : '') + '">' + rows + '</div>';
        foot = fxButton('fx-apply', 'Apply the losses', true);
      }
      break;
    }
    case 'storm':
    case 'monkey': {
      const storm = fx.type === 'storm';
      if (m.seg == null) {
        body = '<p class="fx-prompt">Roll the Brown die to see where ' + (storm ? 'the lightning strikes' : 'the monkey lands') + '.</p>';
        foot = fxButton('fx-roll', 'Roll the Brown die');
      } else if (m.step === 'lost') {
        const rows = m.lost
          .map((loss) => {
            const player = state.players[loss.p];
            let thumb = backImg('bridge', 'lost-img');
            let text = 'Take one of their cards at random.';
            if (loss.none) {
              thumb = '';
              text = 'Holds nothing: the monkey leaves empty-handed.';
            } else if (loss.c && loss.c !== GOLD) {
              thumb = cardImg(loss.c, 'lost-img');
              text = '<b>' + esc(CARD[loss.c].name) + '</b> goes to the discard pile.';
            } else if (loss.k === 'gift') {
              thumb = backImg('gift', 'lost-img');
              text = 'A <b>hidden gift</b>: take it from their hand.';
            } else if (!loss.unseen) {
              thumb = cardImg(GOLD, 'lost-img');
              text = 'A <b>treasure card</b>: take one at random from their hand.';
            }
            return '<div class="lost-row" style="--pc:' + player.colour + '"><b>' + esc(player.name) + '</b>' + thumb + '<span>' + text + '</span></div>';
          })
          .join('');
        body = '<p class="fx-prompt">The monkey snatches a card from each of them:</p><div class="lost-rows">' + rows + '</div>';
        foot = fxButton('fx-done', 'Done');
      } else if (m.rolls) {
        let offset = 0;
        const rows = m.sel
          .map((p) => {
            const player = state.players[p];
            const row = '<div class="roll-row" style="--pc:' + player.colour + '"><b>' + esc(player.name) + '</b><div class="dice-line">' + diceRow('peril', m.rolls[p], m.stamp, offset) + '</div><div class="after-roll">' + lossLine(player, jaguars(m.rolls[p])) + '</div></div>';
            offset += m.rolls[p].length;
            return row;
          })
          .join('');
        body = hitLine(m.sel.map((p) => jaguars(m.rolls[p]))) + '<div class="roll-rows' + (m.sel.length > 4 ? ' cols-2' : '') + '">' + rows + '</div>';
        foot = fxButton('fx-apply', 'Apply the losses', true);
      } else {
        const chips = state.players
          .map((player, p) => player.out ? '' : '<button class="who toggle ' + (m.sel.includes(p) ? 'on' : '') + '" style="--pc:' + player.colour + '" data-act="fx-toggle" data-p="' + p + '"><b>' + esc(player.name) + '</b><span>' + (m.sel.includes(p) ? 'Hit' : 'Tap if next to ' + SEG[m.seg]) + '</span></button>')
          .join('');
        body =
          '<div class="dice-line solo mid">' + dieHtml('brown', m.seg, m.stamp, 0) + '</div>' +
          announceLine('Segment ' + SEG[m.seg], 'Who is standing on the planks either side of it?') +
          '<div class="who-grid after-roll">' + chips + '</div>';
        if (!m.sel.length) foot = fxButton('fx-done', 'Nobody is there', true, 'ghost');
        else if (storm) foot = fxButton('fx-roll', 'Roll ' + fx.dice + ' peril dice each', true);
        else foot = fxButton('fx-apply', plural(m.sel.length, 'player') + ' each lose a card', true);
      }
      break;
    }
    case 'vulture': {
      const pile = state.discard
        .map((id, i) => ({ id, i }))
        // Only cards with the "can be drawn to your hand" mark can be taken.
        .filter((entry) => CARD[entry.id].hold)
        .reverse();
      const cards = pile.map((entry) => '<button class="hand-pick" data-act="fx-vulture" data-i="' + entry.i + '">' + cardImg(entry.id, 'hand-pick-img') + '<span>' + esc(CARD[entry.id].name) + '</span></button>').join('');
      body = '<p class="fx-prompt"><b>' + esc(actor.name) + '</b> takes one card from the discard pile into their hand. Only cards marked &ldquo;can be drawn to your hand&rdquo; can be taken.</p><div class="hand-grid">' + (cards || '<em>There is nothing in the discard pile that can be taken.</em>') + '</div>';
      foot = fxButton('fx-done', cards ? 'Take nothing' : 'Done', false, 'ghost');
      break;
    }
    case 'peek': {
      if (!screenDeals()) {
        body = '<p class="fx-prompt"><b>' + esc(actor.name) + '</b> may look at the next ' + fx.count + ' cards of the deck, reorder them and put them back on top.</p>';
        foot = fxButton('fx-done', 'Done');
        break;
      }
      const n = Math.min(fx.count, state.deck.length);
      const order = m.order || Array.from({ length: n }, (_, i) => i);
      const place = ['Dealt next', '2nd', '3rd', '4th', '5th', '6th'];
      const cards = order
        .map((at, pos) => '<button class="hand-pick peek ' + (m.pick === pos ? 'sel' : '') + '" data-act="fx-peek" data-pos="' + pos + '" data-sort-i="' + pos + '">' + cardImg(state.deck[at], 'peek-img') + '<span>' + place[pos] + '</span></button>')
        .join('');
      const moved = order.some((at, pos) => at !== pos);
      body = n
        ? '<p class="fx-prompt">The next ' + plural(n, 'card') + ' of the deck. <b>' + esc(actor.name) + '</b> may reorder them: drag a card to a new place, or tap one card then another to swap them.</p><div class="peek-grid" data-sort="peek">' + cards + '</div>'
        : '<p class="fx-prompt">The deck has run out, so there is nothing to look at.</p>';
      foot = fxButton('fx-apply', moved ? 'Put them back in this order' : 'Leave them as they are');
      break;
    }
    case 'strength': {
      body = '<p class="fx-prompt">' + fx.prompt + '</p>' + playerButtons('fx-target', fx.anyone ? -1 : m.actor);
      foot = fxButton('fx-done', 'No effect', false, 'ghost');
      break;
    }
    case 'blind': {
      body = '<p class="fx-prompt">Who is blinded on their next turn?</p>' + playerButtons('fx-target', m.actor);
      foot = fxButton('fx-done', 'No effect', false, 'ghost');
      break;
    }
    case 'jaguars': {
      if (!m.rolls) {
        body = '<p class="fx-prompt"><b>' + esc(actor.name) + '</b> rolls ' + fx.dice + ' peril dice and gains 1 strength for each jaguar.</p>';
        foot = fxButton('fx-roll', 'Roll ' + fx.dice + ' peril dice');
      } else {
        const n = jaguars(m.rolls);
        body = '<div class="dice-line trio">' + diceRow('peril', m.rolls, m.stamp) + '</div>' + announceLine(n ? plural(n, 'jaguar') : 'No jaguars', '<b>' + esc(actor.name) + '</b> gains ' + n + ' strength');
        foot = fxButton('fx-apply', n ? 'Gain ' + n + ' strength' : 'No jaguars', true);
      }
      break;
    }
    case 'cut': {
      const segs = SEG.map((name, s) => '<button class="seg-pick ' + (state.bridge[s] === 1 ? 'danger' : '') + '" data-act="fx-seg" data-seg="' + s + '"' + (state.bridge[s] === 0 ? ' disabled' : '') + '><b>' + name + '</b><span>' + plural(state.bridge[s], 'rope') + '</span></button>').join('');
      body = '<p class="fx-prompt">Which rope segment next to <b>' + esc(actor.name) + '</b> gets cut?</p><div class="seg-grid">' + segs + '</div>';
      foot = fxButton('fx-done', 'No effect', false, 'ghost');
      break;
    }
    case 'take':
    case 'swap': {
      const count = (player) => (fullHands() ? plural(player.hand.length, 'card') : 'Strength ' + player.strength);
      const blocked = (player) => takeBlock(fx, player);
      if (m.step === 'player') {
        body = '<p class="fx-prompt">' + (fx.type === 'take' ? 'Who does <b>' + esc(actor.name) + '</b> take a card from?' : 'Who does <b>' + esc(actor.name) + '</b> switch cards with?') + '</p>' + playerButtons('fx-target', m.actor, count, blocked);
      } else if (m.step === 'give') {
        body = '<p class="fx-prompt">Which card does <b>' + esc(actor.name) + '</b> give to <b>' + esc(state.players[m.target].name) + '</b>?</p>' + handButtons(m.actor, 'fx-give');
      } else {
        body = '<p class="fx-prompt">Which card does <b>' + esc(actor.name) + '</b> take from <b>' + esc(state.players[m.target].name) + '</b>?</p>' + handButtons(m.target, 'fx-card');
      }
      foot = fxButton('fx-done', m.step === 'player' ? 'No effect' : 'Done', false, 'ghost');
      break;
    }
    default: {
      foot = fxButton('fx-done', 'Done');
    }
  }

  const aog = card.group === 'aog';
  return (
    '<div class="sheet fx ' + (aog ? 'aog' : 'play') + (m.rolls && (fx.type === 'trial' || fx.type === 'storm') ? ' rolled' : '') + '">' +
    '<div class="fx-card">' + cardImg(m.card, 'fx-img') + '</div>' +
    '<div class="fx-body">' +
    '<div class="fx-kicker">' + (aog ? 'Act of God' : esc(actor.name) + (m.via ? ' repeats' : ' plays')) + '</div>' +
    '<h2>' + esc(card.name) + '</h2>' +
    '<p class="fx-text">' + esc(card.text) + '</p>' +
    '<div class="fx-work">' + body + '</div>' +
    '<div class="fx-foot"><button class="btn ghost small" data-act="undo">Undo</button>' + foot + '</div>' +
    '</div></div>'
  );
}

/* ------------------------------ player sheet ------------------------------ */

function viewPlayer(m) {
  const player = state.players[m.p];
  const hands = state.cfg.hands;
  const over = overLimit(m.p);
  const selected = player.hand.find((entry) => entry.u === m.sel);
  const giveTo = state.players.map((other, p) => (p === m.p || other.out ? '' : '<button class="btn give" style="--pc:' + other.colour + '" data-act="hand-give" data-p="' + p + '">' + esc(other.name) + '</button>')).join('');
  // Over the limit the sheet cannot be left: a card has to be played or discarded.
  const stuck = mustDispose(m.p);

  // Everything but gold and gifts is public, so any player's sheet shows their cards.
  const cards = player.hand
    .map((entry, i) =>
      '<button class="hand-pick ' + (entry.u === m.sel ? 'sel' : '') + '" data-act="hand-select" data-u="' + entry.u + '" data-sort-i="' + i + '">' + handThumb(entry, 'hand-pick-img') + '<span>' + esc(entry.c ? CARD[entry.c].name : hiddenName(entry)) + '</span></button>'
    )
    .join('');

  let actions = '<p class="panel-note">Tap a card to play it, discard it or reveal it. Drag a card to rearrange the hand.</p>';
  if (selected) {
    const card = selected.c ? CARD[selected.c] : null;
    // A held card may only be discarded if it carries the discard icon, and
    // only to get back under the hand limit. Face-down cards are trusted.
    const mayDiscard = !card || card.discard;
    const dueDiscard = !fullHands() || over;
    const why = !mayDiscard ? 'This card cannot be discarded.' : !dueDiscard ? 'Held cards are only discarded when over the ' + state.cfg.handLimit + '-card limit.' : '';
    const playable = card && card.group !== 'treasure';
    const barred = playable ? cantPlayHeld(m.p, selected) : '';
    const notes = (barred ? [barred + '.'] : []).concat(why ? [why] : []);
    actions =
      '<div class="hand-actions">' +
      '<div class="btn-row">' +
      (playable && !barred ? '<button class="btn play" data-act="hand-play">Play</button>' : '') +
      (why ? '' : '<button class="btn discard" data-act="hand-discard">Discard</button>') +
      (card ? '<button class="btn ghost" data-act="hand-hide">Turn face down</button>' : '<button class="btn take" data-act="hand-identify">Reveal</button>') +
      '</div>' +
      (notes.length ? '<p class="panel-note">' + notes.join(' ') + '</p>' : '') +
      '</div>';
  }

  const toggles =
    (state.cfg.cubes ? '<button class="tag-btn cube-btn" data-act="player-cube" data-p="' + m.p + '">' + cubeIcon(player) + ' ' + cubeName(player.cube) + '</button>' : '') +
    '<button class="tag-btn ' + (player.shields.cards ? 'on' : '') + '" data-act="player-flag" data-flag="cards">Defend</button>' +
    '<button class="tag-btn ' + (player.shields.pawn ? 'on' : '') + '" data-act="player-flag" data-flag="pawn">Brace</button>' +
    '<button class="tag-btn ' + (player.blindNext ? 'on' : '') + '" data-act="player-flag" data-flag="blind">Blinded</button>' +
    '<button class="tag-btn ' + (player.out ? 'on' : '') + '" data-act="player-out">' + (player.out ? 'Sitting out' : 'Sit out') + '</button>';

  return (
    '<div class="sheet player" style="--pc:' + player.colour + '">' +
    '<header class="sheet-head"><h2>' + esc(player.name) + '</h2>' +
    '<div class="sheet-str"><button class="pm" data-act="str" data-p="' + m.p + '" data-d="-1">&minus;</button>' +
    '<div><b>' + player.strength + '</b><small>strength</small></div>' +
    '<button class="pm" data-act="str" data-p="' + m.p + '" data-d="1">+</button></div>' +
    '<div class="tag-btns">' + toggles + '</div>' +
    (stuck ? '<button class="btn ghost" data-act="undo">Undo</button>' : '<button class="btn ghost" data-act="modal-close">Close</button>') + '</header>' +
    (hands === 'off' ? '<p class="panel-note">Hands are switched off, but cards added here still count at the tally.</p>' : '') +
    (over ? '<p class="panel-note warn">' + esc(player.name) + ' holds ' + player.hand.length + ' cards. The limit is ' + state.cfg.handLimit + ': one must be played or discarded before play goes on. If none can be, undo the take.</p>' : '') +
    '<div class="hand-grid big" data-sort="hand" data-p="' + m.p + '">' + (cards || '<em>No cards held.</em>') + '</div>' +
    actions +
    '<div class="sheet-foot"><span>Host fixes</span><button class="btn ghost" data-act="hand-add">Add a card</button>' +
    '<button class="btn ghost" data-act="hand-add-hidden">Add a face-down card</button>' +
    '<button class="btn ghost" data-act="hand-remove"' + (selected ? '' : ' disabled') + '>Remove the chosen card</button>' +
    // Handing a card straight to another player skips the rules, so it sits here
    // with the other host fixes and only opens when asked for.
    (stuck ? '' : '<button class="btn ghost' + (m.giving ? ' on' : '') + '" data-act="hand-give-open"' + (selected ? '' : ' disabled') + '>Give it to&hellip;</button>') + '</div>' +
    (selected && m.giving && !stuck ? '<div class="give-row"><span>Give to</span>' + giveTo + '</div>' : '') +
    '</div>'
  );
}

/* ----------------------------- smaller sheets ----------------------------- */

function viewDiscard() {
  const cards = state.discard
    .slice()
    .reverse()
    .map((id) => '<button class="hand-pick" data-act="zoom" data-card="' + id + '">' + cardImg(id, 'hand-pick-img') + '<span>' + esc(CARD[id].name) + '</span></button>')
    .join('');
  return (
    '<div class="sheet wide">' +
    '<header class="sheet-head"><h2>Discard pile</h2><span>' + plural(state.discard.length, 'card') + ', newest first</span>' +
    '<button class="btn ghost" data-act="modal-close">Close</button></header>' +
    '<div class="hand-grid big scroll">' + (cards || '<em>Nothing has been discarded yet.</em>') + '</div></div>'
  );
}

// The cubes as dealt, shown once before the first turn. The host can redeal
// or tap a player to match the cubes handed out at the table.
function viewCubes() {
  const counts = RULES.cubes[state.players.length];
  const gold = state.cfg.hands === 'off' ? 0 : state.setup.startCards;
  const grid = state.players
    .map(
      (player, p) =>
        '<button class="who cube-pick ' + player.cube + '" style="--pc:' + player.colour + '" data-act="cubes-cycle" data-p="' + p + '">' +
        '<b>' + esc(player.name) + '</b><span>' + cubeIcon(player) + ' ' + cubeName(player.cube) + '</span></button>'
    )
    .join('');
  return (
    '<div class="sheet cubes">' +
    '<header class="sheet-head"><h2>Allegiance cubes</h2><span>' + counts[0] + ' blue, ' + counts[1] + ' red and ' + counts[2] + ' neutral, dealt at random. Tap a player to change their cube.</span></header>' +
    (gold ? '<p class="panel-note deal-note">Before play, hand each player <b>' + plural(gold, 'starting treasure card') + '</b>, face-down.</p>' : '') +
    '<div class="who-grid">' + grid + '</div>' +
    '<div class="btn-row"><button class="btn ghost" data-act="cubes-deal">Deal again</button>' +
    '<button class="btn start" data-act="cubes-done">Start the bridge</button></div>' +
    '</div>'
  );
}

// How many planks lie on each side of the break at segment `seg`.
function planksOn(seg, side) {
  return side === 'blue' ? seg + 1 : SEG.length - seg;
}

function viewSnap(m) {
  const kicker = '<div class="snap-kicker">Segment ' + SEG[m.seg] + ' has no ropes left</div>';
  if (!state.cfg.cubes) {
    return (
      '<div class="sheet snap">' + kicker +
      '<h1>The bridge snaps!</h1>' +
      '<p>Everyone swings to the wall on their side of the snap. Time to see who carried the greater tribute.</p>' +
      '<div class="btn-row"><button class="btn ghost" data-act="undo">Undo</button>' +
      '<button class="btn start" data-act="go-tally">Count the tribute</button></div>' +
      '</div>'
    );
  }

  // With cubes in play the host says which side of the break each player is
  // on. Anyone sworn to the other god must leap: one peril die per plank to
  // the rift, and one strength for the leap itself.
  const where = m.where || {};
  const planks = m.planks || {};
  let unplaced = 0;
  let leapers = 0;
  let offset = 0;
  const rows = state.players
    .map((player, p) => {
      if (player.out) return '';
      const out = player.strength <= 0;
      const side = where[p];
      const leap = !out && mustLeap(player, side);
      if (!out && !side) unplaced += 1;
      if (leap) leapers += 1;
      const sideBtn = (key) =>
        '<button class="' + key + (side === key ? ' on' : '') + '" data-act="snap-where" data-p="' + p + '" data-side="' + key + '"' + (out || m.rolls ? ' disabled' : '') + '>' + RULES.gods[key].name + ' side</button>';
      let status;
      if (out) status = '<span class="leap-note">Out of strength: falls</span>';
      else if (!side) status = '<span class="leap-note">Which side of the snap?</span>';
      else if (!leap) status = '<span class="leap-note ok">' + (RULES.gods[player.cube] ? 'Safe on ' + RULES.gods[side].name + '&rsquo;s wall' : 'Neutral: joins ' + RULES.gods[side].name) + '</span>';
      else if (!m.rolls) {
        let steps = '';
        for (let n = 0; n <= planksOn(m.seg, side); n++) steps += '<button class="' + ((planks[p] || 0) === n ? 'on' : '') + '" data-act="snap-planks" data-p="' + p + '" data-n="' + n + '">' + n + '</button>';
        status = '<span class="leap-note warn">Must leap. Planks to the rift:</span><div class="seg-toggle dist">' + steps + '</div>';
      } else {
        const rolls = m.rolls[p] || [];
        status =
          '<div class="dice-line">' + (rolls.length ? diceRow('peril', rolls, m.stamp, offset) : '<span class="no-dice">No planks to run</span>') + '</div>' +
          '<div class="after-roll">' + lossLine(player, 1 + jaguars(rolls)) + '</div>';
        offset += rolls.length;
      }
      return (
        '<div class="roll-row" style="--pc:' + player.colour + '"><b>' + cubeIcon(player) + ' ' + esc(player.name) + '</b>' +
        '<div class="seg-toggle side">' + sideBtn('blue') + sideBtn('red') + '</div>' + status + '</div>'
      );
    })
    .join('');

  let go;
  if (unplaced) go = '<button class="btn start" disabled>Place ' + plural(unplaced, 'more player') + '</button>';
  else if (leapers && !m.rolls) go = '<button class="btn start" data-act="snap-roll">Roll ' + plural(leapers, 'leap') + '</button>';
  else go = '<button class="btn start" data-act="snap-apply"' + (m.rolls ? ' data-wait' : '') + '>Count the tribute</button>';

  return (
    '<div class="sheet snap leap">' + kicker +
    '<h1>The bridge snaps!</h1>' +
    '<p>Which side of the snap is each player on? Anyone with an allegiance to the other god must make a death-defying leap.</p>' +
    '<div class="roll-rows' + (m.rolls && state.players.length <= 5 ? ' few' : '') + '">' + rows + '</div>' +
    '<div class="btn-row"><button class="btn ghost" data-act="undo">Undo</button>' + go + '</div>' +
    '</div>'
  );
}

function viewZoom(m) {
  const card = CARD[m.card];
  return (
    '<div class="sheet zoom" data-act="modal-close">' + cardImg(m.card, 'zoom-img') +
    '<div class="zoom-text"><h2>' + esc(card.name) + '</h2>' + (card.label ? '<h3>' + esc(card.label) + '</h3>' : '') +
    '<p>' + esc(card.text || 'Treasure: ' + card.blue + ' to H\'mraa, ' + card.red + ' to Xal-Tok.') + '</p>' +
    '<button class="btn ghost" data-act="modal-close">Close</button></div></div>'
  );
}

function viewConfirm(m) {
  return (
    '<div class="sheet confirm"><h2>' + m.title + '</h2><p>' + m.text + '</p>' +
    '<div class="btn-row"><button class="btn ghost" data-act="modal-close">Cancel</button>' +
    '<button class="btn start" data-act="' + m.yes + '">' + m.label + '</button></div></div>'
  );
}

// Bristol Gold at the tally: the holder's painted rocks are put to the gods.
function viewRisk(m) {
  const B = RULES.bristol;
  // At the tally the roll is made for whoever reveals Bristol Gold: no player is named.
  const anyone = m.p == null;
  const player = anyone ? null : state.players[m.p];
  const name = anyone ? 'That player' : esc(player.name);
  const rocks = anyone ? 0 : riskOf(player).rocks;
  const worth = anyone ? B.perRock + ' for each painted rock' : rocks * B.perRock;
  let body;
  let foot;
  if (!m.rolls) {
    body =
      '<p class="fx-prompt">' + (anyone ? 'A player reveals Bristol Gold with painted rocks.' : '<b>' + name + '</b> offers ' + plural(rocks, 'painted rock') + '.') + ' Roll ' + B.dice + ' peril dice.</p>' +
      '<p class="fx-prompt">No jaguars: worth +' + worth + '. One: rejected, worth nothing. Two: ' + (anyone ? 'that player' : name) + ' is sacrificed. Three: everyone on their wall dies.</p>';
    foot = '<button class="btn ghost small" data-act="modal-close">Not yet</button>' + fxButton('risk-roll', 'Roll ' + B.dice + ' peril dice');
  } else {
    const outcome = [
      'The gods are fooled: <b>+' + worth + '</b>' + (anyone ? '.' : ' tribute.'),
      'Rejected: the painted rocks are worth nothing.',
      '<b>' + name + '</b> is sacrificed.',
      'Everyone on <b>' + name + '</b>&rsquo;s wall dies: their god&rsquo;s tribute is lost.',
    ][Math.min(3, jaguars(m.rolls))];
    body = '<div class="dice-line trio">' + diceRow('peril', m.rolls, m.stamp) + '</div>' + announceLine(jaguars(m.rolls) ? plural(jaguars(m.rolls), 'jaguar') : 'No jaguars', outcome);
    foot = '<button class="btn ghost small" data-act="undo">Undo</button>' + fxButton('risk-apply', 'Done', true);
  }
  return (
    '<div class="sheet fx play">' +
    '<div class="fx-card">' + cardImg(B.card, 'fx-img') + '</div>' +
    '<div class="fx-body">' +
    '<div class="fx-kicker">' + (anyone ? 'Tricking the gods' : name + ' tricks the gods') + '</div>' +
    '<h2>' + esc(CARD[B.card].name) + '</h2>' +
    '<p class="fx-text">' + esc(CARD[B.card].text) + '</p>' +
    '<div class="fx-work">' + body + '</div>' +
    '<div class="fx-foot">' + foot + '</div>' +
    '</div></div>'
  );
}

/* -------------------------------- host menu ------------------------------- */

function miniStepper(act, attrs, value) {
  return (
    '<div class="stepper small"><button data-act="' + act + '" ' + attrs + ' data-d="-1">&minus;</button><output>' + value + '</output>' +
    '<button data-act="' + act + '" ' + attrs + ' data-d="1">+</button></div>'
  );
}

function viewMenu(m) {
  const inGame = state.screen !== 'setup';
  const head = '<header class="sheet-head"><h2>Host menu</h2><span>Everything here is for running and fixing the demo</span><button class="btn ghost" data-act="modal-close">Close</button></header>';
  if (!inGame) {
    return '<div class="sheet menu">' + head + '<div class="menu-cols"><section><h3>Screen</h3><button class="btn ghost" data-act="fullscreen">Full screen</button></section></div></div>';
  }

  const bridge = SEG.map((name, s) => '<div class="menu-row"><span>' + name + '</span>' + miniStepper('rope', 'data-seg="' + s + '"', state.bridge[s]) + '</div>').join('');
  const players = state.players
    .map(
      (player, p) =>
        '<div class="menu-row player" style="--pc:' + player.colour + '">' +
        '<input type="text" maxlength="14" value="' + esc(player.name) + '" data-rename="' + p + '" autocomplete="off" spellcheck="false" />' +
        miniStepper('str', 'data-p="' + p + '"', player.strength) +
        '<button class="btn ghost small ' + (state.turn.p === p ? 'on' : '') + '" data-act="menu-current" data-p="' + p + '">' + (state.turn.p === p ? 'Playing' : 'Make current') + '</button>' +
        '</div>'
    )
    .join('');
  const test = m.test ? '<div class="dice-line">' + dieHtml(m.test.kind, m.test.face, m.test.stamp, 0) + '</div>' : '<div class="dice-line"><span class="no-dice">Roll a die to test it</span></div>';
  const logLines = state.log
    .slice(-9)
    .reverse()
    .map((entry) => '<li><i>T' + entry.n + '</i>' + esc(entry.t) + '</li>')
    .join('');

  return (
    '<div class="sheet menu">' + head +
    '<div class="menu-cols">' +
    '<section><h3>Game</h3>' +
    '<div class="menu-btns">' +
    '<button class="btn ghost" data-act="undo"' + (history.length ? '' : ' disabled') + '>Undo last step</button>' +
    '<button class="btn ghost" data-act="go-tally">Go to tally</button>' +
    '<button class="btn ghost" data-act="ask-new-game">New game</button>' +
    '<button class="btn ghost" data-act="fullscreen">Full screen</button>' +
    '</div>' +
    '<h3>Hands on screen</h3>' + handModeButtons('menu-hands', state.cfg.hands) +
    '<h3>Host controls</h3><div class="seg-toggle">' +
    [['right', 'Right rail'], ['left', 'Left rail'], ['spread', 'Spread']].map(([key, label]) => '<button class="' + ((state.setup.layout || RULES.defaults.layout) === key ? 'on' : '') + '" data-act="menu-layout" data-layout="' + key + '">' + label + '</button>').join('') +
    '</div>' +
    '<h3>Bridge on screen</h3><div class="seg-toggle">' +
    [['compact', 'Counter, bigger cards'], ['full', 'Picture']].map(([key, label]) => '<button class="' + ((state.setup.bridge || RULES.defaults.bridge) === key ? 'on' : '') + '" data-act="menu-bridge" data-bridge="' + key + '">' + label + '</button>').join('') +
    '</div>' +
    '<h3>This turn</h3>' +
    '<div class="menu-row"><span>Card picks left</span>' + miniStepper('menu-turn', 'data-field="picks"', state.turn.picks) + '</div>' +
    '<div class="menu-row"><span>Free actions left</span>' + miniStepper('menu-turn', 'data-field="frees"', state.turn.frees) + '</div>' +
    '<h3>Bridge deck</h3><div class="seg-toggle">' +
    [['screen', 'Screen deals'], ['host', 'Host picks']].map(([key, label]) => '<button class="' + ((state.cfg.deal || 'host') === key ? 'on' : '') + '" data-act="menu-deal" data-mode="' + key + '">' + label + '</button>').join('') +
    '</div>' +
    (screenDeals()
      ? '<div class="menu-btns"><button class="btn ghost small" data-act="menu-deal-now">Deal to empty spaces</button><button class="btn ghost small" data-act="menu-pick">Pick a card by hand</button></div>' +
        '<div class="menu-row"><span>' + plural(state.deck.length, 'card') + ' in the deck</span><button class="btn ghost small" data-act="menu-reset-deck">Reshuffle all</button></div>'
      : '<div class="menu-row"><span>Deck count</span><button class="btn ghost small" data-act="menu-reset-deck">Reshuffled: reset</button></div>') +
    '</section>' +
    '<section><h3>Players</h3>' + players +
    '<h3>Ropes left on each segment</h3><div class="menu-grid">' + bridge + '</div>' +
    '<div class="menu-grid two">' +
    '<div class="menu-row"><span>Blue gifts</span>' + miniStepper('menu-count', 'data-field="blue"', state.gifts.blue) + '</div>' +
    '<div class="menu-row"><span>Red gifts</span>' + miniStepper('menu-count', 'data-field="red"', state.gifts.red) + '</div>' +
    '<div class="menu-row"><span>Termites</span>' + miniStepper('menu-count', 'data-field="termites"', state.termites) + '</div>' +
    '</div></section>' +
    '<section><h3>Tools</h3>' +
    '<div class="menu-btns one"><button class="btn ghost" data-act="menu-aog">Trigger an Act of God</button></div>' +
    '<h3>Dice test</h3><div class="menu-btns four">' +
    ['peril', 'brown', 'blue', 'red'].map((kind) => '<button class="btn ghost small" data-act="menu-roll" data-kind="' + kind + '">' + RULES.dice[kind].name.replace(' die', '') + '</button>').join('') +
    '</div>' + test +
    '<h3>Log</h3><ol class="menu-log">' + (logLines || '<li>Nothing yet.</li>') + '</ol>' +
    '<div class="menu-btns one"><button class="btn ghost small" data-act="menu-copy">Copy game state</button></div>' +
    '<p class="menu-credit">Hat: <a href="' + CREDIT.url + '" target="_blank" rel="noopener">' + CREDIT.text + '</a></p>' +
    '</section>' +
    '</div></div>'
  );
}
