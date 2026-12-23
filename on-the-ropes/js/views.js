'use strict';

// The three screens: setup, the bridge, and the tribute tally.

const BACKS = { bridge: 'back-action-a', aog: 'back-aog-a', gift: 'back-gift-g' };

const SKELETON = {
  idle: '<div id="v-idle" class="idle" data-act="idle-start" role="button" tabindex="0" aria-label="Tap to start"></div>',
  setup: '<div id="v-setup" class="setup"></div>',
  game:
    '<div class="game">' +
    '<div class="g-top"><div id="v-piles" class="piles"></div><div id="v-strip" class="strip-cell"></div><div id="v-next" class="next-cell"></div></div>' +
    '<div class="g-pool" data-sort="pool">' + [0, 1, 2, 3].map((i) => '<div id="v-slot-' + i + '" class="slot-cell" data-sort-i="' + i + '"></div>').join('') + '</div>' +
    '<div id="v-side" class="g-side"></div>' +
    '<div id="v-bridge" class="g-bridge"></div>' +
    '</div>',
  tally: '<div id="v-tally" class="tally"></div>',
};

// Only touches the DOM when the markup changed, so running animations survive.
function put(id, html) {
  const node = document.getElementById(id);
  if (node && node._html !== html) {
    node.innerHTML = html;
    node._html = html;
  }
}

// The pop-up plays its entrance only when a different pop-up opens. A tap
// inside one redraws it in place, keeping any scroll position.
let modalKey = '';
let modalFresh = 0;

function modalKeyOf(m) {
  return m ? [m.type, m.card || '', m.purpose || '', m.p == null ? '' : m.p].join('|') : '';
}

function putModal() {
  const node = document.getElementById('modal');
  const key = modalKeyOf(state.modal);
  if (key !== modalKey) {
    modalKey = key;
    clearTimeout(modalFresh);
    node.classList.toggle('fresh', !!key);
    if (key) modalFresh = setTimeout(() => node.classList.remove('fresh'), 700);
    put('modal', state.modal ? viewModal(state.modal) : '');
  } else if (key) {
    const scroller = node.querySelector('.pick-body');
    const top = scroller ? scroller.scrollTop : 0;
    const html = viewModal(state.modal);
    if (node._html !== html) {
      clearTimeout(modalFresh);
      node.classList.remove('fresh');
      put('modal', html);
      const next = node.querySelector('.pick-body');
      if (next && top) next.scrollTop = top;
    }
  }
  node.classList.toggle('open', !!state.modal);
}

function render() {
  const flying = juiceBefore();
  const root = document.getElementById('screen');
  if (root.dataset.kind !== state.screen) {
    root.dataset.kind = state.screen;
    root.innerHTML = SKELETON[state.screen];
  }
  if (state.screen === 'idle') {
    put('v-idle', viewIdle());
  } else if (state.screen === 'setup') {
    put('v-setup', viewSetup());
    fitSetup();
  } else if (state.screen === 'game') {
    root.dataset.layout = state.setup.layout || RULES.defaults.layout;
    root.dataset.bridge = state.setup.bridge || RULES.defaults.bridge;
    put('v-piles', viewPiles());
    put('v-strip', viewStrip());
    put('v-next', viewNext());
    for (let i = 0; i < state.pool.length; i++) putSlot(i);
    put('v-side', viewSide());
    put('v-bridge', viewBridge());
  } else {
    put('v-tally', viewTally());
  }
  if (state.modal) document.getElementById('toasts').innerHTML = '';
  putModal();
  animateDice();
  juiceAfter(flying);
}

function cardImg(id, cls) {
  return '<img class="' + (cls || 'card-img') + '" src="' + cardSrc(id) + '" alt="' + esc(CARD[id].name) + '" draggable="false" />';
}

function backImg(kind, cls) {
  return '<img class="' + (cls || 'card-img') + '" src="assets/cards/' + BACKS[kind] + '.png" alt="Face-down card" draggable="false" />';
}

function cubeIcon(player) {
  return state.cfg.cubes && player.cube ? '<i class="cube ' + player.cube + '" title="' + cubeName(player.cube) + '"></i>' : '';
}

// Each player is ringed in the colour of their allegiance cube.
const RING = { blue: 'var(--blue)', red: 'var(--red)', neutral: '#d9d2bd' };

function ringStyle(player) {
  return state.cfg.cubes && RING[player.cube] ? ';--ring:' + RING[player.cube] : '';
}

function handThumb(entry, cls) {
  return entry.c ? cardImg(entry.c, cls) : backImg(entry.k === 'gift' ? 'gift' : 'bridge', cls);
}

/* ---------------------------------- idle ---------------------------------- */

// The meeples' fedora is a free Vecteezy vector, credited in the host menu.
const CREDIT = { text: 'Indiana Jones Hat Vectors by Vecteezy', url: 'https://www.vecteezy.com/free-vector/indiana-jones-hat' };

// What the screen shows between groups: the game's name, its pitch, and an
// invitation to tap. A tap anywhere opens the setup screen.
function viewIdle() {
  return (
    '<div class="idle-art"></div>' +
    '<img class="idle-vine left" src="assets/art/vine-top-left.png" alt="" draggable="false" />' +
    '<img class="idle-vine right" src="assets/art/vine-top-right.png" alt="" draggable="false" />' +
    '<img class="idle-god blue" src="assets/art/god-blue.png" alt="" draggable="false" />' +
    '<img class="idle-god red" src="assets/art/god-red.png" alt="" draggable="false" />' +
    '<div class="idle-mid">' +
    '<img class="idle-logo" src="assets/art/logo.png" alt="On the Ropes" draggable="false" />' +
    '<p class="idle-pitch">The gods are angry; the bridge is about to snap.<br />Can you save the gold and yourselves?</p>' +
    '<div class="idle-tap">Tap to start</div>' +
    '</div>' +
    '<button class="tool idle-tool" data-act="fullscreen">Full screen</button>'
  );
}

/* --------------------------------- setup --------------------------------- */

function stepper(field, value, label, hint) {
  return (
    '<div class="opt-row"><div class="opt-label">' + label + (hint ? '<small>' + hint + '</small>' : '') + '</div>' +
    '<div class="stepper">' +
    '<button data-act="setup-step" data-field="' + field + '" data-d="-1">&minus;</button>' +
    '<output>' + value + '</output>' +
    '<button data-act="setup-step" data-field="' + field + '" data-d="1">+</button>' +
    '</div></div>'
  );
}

function handModeButtons(act, mode) {
  const modes = [
    ['items', 'Hidden treasure'],
    ['all', 'All cards'],
  ];
  return (
    '<div class="seg-toggle">' +
    modes.map(([key, label]) => '<button class="' + (mode === key ? 'on' : '') + '" data-act="' + act + '" data-mode="' + key + '">' + label + '</button>').join('') +
    '</div>'
  );
}

// Text runs wider or narrower from one machine's fonts to the next. If the
// setup sheet ever comes out taller than the room under the logo, it is scaled
// down to fit, so the Start button can never fall off the bottom of the screen.
function fitSetup() {
  const sheet = document.querySelector('.setup-sheet');
  if (!sheet) return;
  sheet.style.transform = '';
  const room = 1080 - sheet.offsetTop - 20;
  if (sheet.offsetHeight > room) sheet.style.transform = 'scale(' + (room / sheet.offsetHeight).toFixed(4) + ')';
}

function viewSetup() {
  const s = state.setup;
  let counts = '';
  for (let n = RULES.minPlayers; n <= RULES.maxPlayers; n++) {
    counts += '<button class="' + (s.count === n ? 'on' : '') + '" data-act="setup-count" data-n="' + n + '">' + n + '</button>';
  }
  let rows = '';
  for (let i = 0; i < s.count; i++) {
    const pawn = RULES.pawns[s.pawns[i]];
    rows +=
      '<div class="p-row">' +
      '<button class="swatch" style="--pc:' + pawn.hex + '" data-act="setup-pawn" data-i="' + i + '" title="' + pawn.name + ' pawn"></button>' +
      '<input type="text" maxlength="14" placeholder="' + pawn.name + '" value="' + esc(s.names[i]) + '" data-name="' + i + '" autocomplete="off" spellcheck="false" />' +
      '<button class="first-btn ' + (s.first === i ? 'on' : '') + '" data-act="setup-first" data-i="' + i + '">' + (s.first === i ? 'Goes first' : 'First?') + '</button>' +
      '</div>';
  }
  const cubes = RULES.cubes[s.count];
  const cubeHint = s.cubes
    ? cubes[0] + ' blue, ' + cubes[1] + ' red and ' + cubes[2] + ' neutral, dealt at random when the game starts.'
    : 'Off: the host picks each player&rsquo;s wall at the tally.';
  const deal = s.deal || RULES.defaults.deal;
  const handHints = {
    items: 'Treasure stays hidden',
    all: 'Every card face-up',
  };
  const cards = s.cards || RULES.defaults.cards;
  // Each choice's hint is kept to one line so the six rows fit the sheet.
  const inDeck = plural(bridgeDeckSize(), 'card') + (cards === 'bridge' ? ', no climb' : ', with climb');
  // The host hands out physical starting gold, so warn when the box runs short.
  const goldNeeded = s.count * s.startCards;
  const goldHint = goldNeeded > deckSize('S')
    ? '<span class="opt-warn">' + s.count + ' players need ' + goldNeeded + ': only ' + deckSize('S') + ' in the box' + (bridgeOnly() ? ' without Rocks' : '') + '</span>'
    : 'Handed to each player face-down before play';
  return (
    '<button class="tool setup-tool" data-act="fullscreen">Full screen</button>' +
    '<button class="tool setup-tool back" data-act="idle-show">Idle screen</button>' +
    '<img class="setup-logo" src="assets/art/logo.png" alt="On the Ropes" />' +
    '<div class="setup-sheet">' +
    '<div class="setup-cols">' +
    '<section class="setup-players">' +
    '<h2>Players</h2>' +
    '<div class="seg-toggle count">' + counts + '</div>' +
    '<div class="p-rows">' + rows + '</div>' +
    '<div class="hint-row"><p class="hint">List players clockwise. Tap a pawn to change its colour. A player with no name goes by their pawn colour.</p>' +
    (s.names.some((name) => name) ? '<button class="first-btn" data-act="setup-clear">Clear names</button>' : '') + '</div>' +
    '<div class="opt-row cubes"><div class="opt-label">Allegiance cubes<small>' + cubeHint + '</small></div>' +
    '<div class="seg-toggle"><button class="' + (s.cubes ? 'on' : '') + '" data-act="setup-cubes" data-on="1">Deal</button>' +
    '<button class="' + (s.cubes ? '' : 'on') + '" data-act="setup-cubes" data-on="">Off</button></div></div>' +
    '</section>' +
    '<section class="setup-options">' +
    '<h2>Options</h2>' +
    '<div class="opt-row first choice"><div class="opt-label">Bridge deck<small>' + (deal === 'screen' ? 'Dealt by the screen' : 'Tapped in by the host') + '</small></div>' +
    '<div class="seg-toggle">' + [['screen', 'Screen deals'], ['host', 'Host picks']].map(([key, label]) => '<button class="' + (deal === key ? 'on' : '') + '" data-act="setup-deal" data-mode="' + key + '">' + label + '</button>').join('') + '</div></div>' +
    '<div class="opt-row choice"><div class="opt-label">Cards in play<small>' + inDeck + '</small></div>' +
    '<div class="seg-toggle">' + [['bridge', 'Bridge only'], ['full', 'Full game']].map(([key, label]) => '<button class="' + (cards === key ? 'on' : '') + '" data-act="setup-cards" data-mode="' + key + '">' + label + '</button>').join('') + '</div></div>' +
    '<div class="opt-row choice"><div class="opt-label">Hands on screen<small>' + handHints[s.hands] + '</small></div>' + handModeButtons('setup-hands', s.hands) + '</div>' +
    stepper('strength', s.strength, 'Starting strength') +
    stepper('ropes', s.ropes, 'Ropes per segment') +
    stepper('startCards', s.startCards, 'Starting treasure cards', goldHint) +
    '</section>' +
    '</div>' +
    // The start button sits under both columns, in the middle of the sheet.
    '<div class="setup-foot"><button class="btn start" data-act="setup-start">Start the bridge</button></div>' +
    '</div>'
  );
}

/* ------------------------------ game: top bar ----------------------------- */

function pips(player) {
  let out = '';
  // With cubes in play the pips take the colour of the player's god. Without
  // them they run green, gold, red as strength falls.
  const tone = state.cfg.cubes && RING[player.cube] ? 'god' : player.strength <= 1 ? 'low' : player.strength <= 3 ? 'mid' : 'ok';
  for (let i = 1; i <= state.cfg.maxStrength; i++) {
    out += '<i class="pip ' + (i <= player.strength ? 'full ' + tone : '') + '"></i>';
  }
  return out;
}

function statusTags(player) {
  let out = '';
  if (player.shields.cards) out += '<span class="tag shield">Defend</span>';
  if (player.shields.pawn) out += '<span class="tag shield">Brace</span>';
  if (player.blindNext) out += '<span class="tag blind">Blinded</span>';
  if (player.out) out += '<span class="tag down">Out</span>';
  else if (player.strength <= 0) out += '<span class="tag down">Spent</span>';
  return out;
}

// A meeple in the player's pawn colour: it takes --pc from the element it sits in.
// Every raider wears a fedora; the box is taller than the meeple to hold it.
const MEEPLE =
  '<svg class="meeple" viewBox="-8.5 -17 117 117" aria-hidden="true"><path d="M50 5 C40 5 33 12 33 21 C33 27 36 32 40 35 C24 39 6 47 6 57 C6 63 12 65 18 63 L30 58 L20 91 C19 94 21 96 24 96 L42 96 C44 96 45 95 46 93 L50 80 L54 93 C55 95 56 96 58 96 L76 96 C79 96 81 94 80 91 L70 58 L82 63 C88 65 94 63 94 57 C94 47 76 39 60 35 C64 32 67 27 67 21 C67 12 60 5 50 5 Z" /><image href="assets/art/fedora.png" x="20" y="-19" width="60" height="35.2" transform="rotate(-7 50 8)" /></svg>';

function chip(p, role) {
  const player = state.players[p];
  const shown = state.cfg.hands !== 'off';
  const cards = shown ? '<span class="chip-cards">' + plural(player.hand.length, 'card') + '</span>' : '';
  return (
    '<button class="chip ' + (player.out || player.strength <= 0 ? 'down' : '') + '" style="--pc:' + player.colour + ringStyle(player) + '" data-act="open-player" data-p="' + p + '">' +
    '<span class="chip-role">' + role + '</span>' +
    '<span class="chip-name">' + esc(player.name) + '</span>' +
    '<span class="chip-str">' + MEEPLE + '<b>' + player.strength + '</b></span>' +
    cards +
    '<span class="chip-tags">' + statusTags(player) + '</span>' +
    '</button>'
  );
}

function markers() {
  const t = state.turn;
  let out = '';
  for (let i = 0; i < state.cfg.picks; i++) {
    const used = i >= t.picks;
    out += '<button class="marker pick ' + (used ? 'used' : '') + '" data-act="marker" data-kind="picks" data-used="' + (used ? 1 : 0) + '"><b>Card</b></button>';
  }
  for (let i = 0; i < state.cfg.frees; i++) {
    const used = i >= t.frees;
    out += '<button class="marker free ' + (used ? 'used' : '') + '" data-act="marker" data-kind="frees" data-used="' + (used ? 1 : 0) + '"><b>Action</b></button>';
  }
  for (let i = 0; i < t.bonus; i++) {
    out += '<button class="marker bonus" data-act="marker" data-kind="bonus" data-used="0"><b>Run!</b></button>';
  }
  return out;
}

// The top of the screen is three regions, so a layout can place each on its own:
// the piles and host tools, the strip of players, and the Next player button.
function viewPiles() {
  const topDiscard = state.discard.length ? cardImg(state.discard[state.discard.length - 1], 'pile-img') : '<span class="pile-empty"></span>';
  return (
    '<button class="pile" data-act="draw-next">' + backImg('bridge', 'pile-img') + '<span class="pile-label">Deck ' + deckPhase() + ' <b>' + leftInPhase() + '</b></span></button>' +
    '<button class="pile" data-act="open-discard">' + topDiscard + '<span class="pile-label">Discard <b>' + state.discard.length + '</b></span></button>' +
    '<div class="pile-tools">' +
    '<button class="tool" data-act="open-menu">Menu</button>' +
    '<button class="tool" data-act="undo"' + (history.length ? '' : ' disabled') + '>Undo</button>' +
    '</div>'
  );
}

function viewStrip() {
  const t = state.turn;
  const n = state.players.length;
  const player = current();
  const nextP = nextActive(t.p);
  const lastP = nextActive(t.p, -1);
  const role = (p) => (p === nextP ? 'Next' : p === lastP ? 'Last' : '');
  const leftCount = Math.floor((n - 1) / 2);
  let left = '';
  for (let k = leftCount; k >= 1; k--) left += chip((t.p - k + n) % n, role((t.p - k + n) % n));
  let right = '';
  for (let k = 1; k <= n - 1 - leftCount; k++) right += chip((t.p + k) % n, role((t.p + k) % n));

  return (
    '<div class="strip" data-turn="' + t.n + '">' +
    '<div class="strip-side left">' + left + '</div>' +
    '<div class="hero ' + (player.strength <= 0 ? 'down' : '') + '" style="--pc:' + player.colour + ringStyle(player) + '">' +
    '<div class="hero-main">' +
    '<button class="pm" data-act="str" data-p="' + t.p + '" data-d="-1" aria-label="Lose 1 strength">&minus;</button>' +
    '<button class="hero-mid" data-act="open-player" data-p="' + t.p + '">' +
    '<span class="hero-label">Turn ' + t.n + (t.blind ? ' &middot; blinded' : '') + (state.cfg.cubes && player.cube ? ' &middot; ' + cubeIcon(player) + ' ' + cubeName(player.cube) : '') + '</span>' +
    '<span class="hero-who">' + MEEPLE + '<span class="hero-name">' + esc(player.name) + '</span></span>' +
    '<span class="hero-str"><span class="pips">' + pips(player) + '</span><b class="hero-num" aria-label="Strength ' + player.strength + '">' + player.strength + '</b></span>' +
    '<span class="hero-tags">' + statusTags(player) + '</span>' +
    '</button>' +
    '<button class="pm" data-act="str" data-p="' + t.p + '" data-d="1" aria-label="Gain 1 strength">+</button>' +
    '</div>' +
    '<div class="markers">' + markers() + '</div>' +
    '</div>' +
    '<div class="strip-side right">' + right + '</div>' +
    '</div>'
  );
}

function viewNext() {
  const t = state.turn;
  const next = state.players[nextActive(t.p)];
  const spare = t.picks + t.frees + t.bonus;
  const owed = picksOwed();
  const unused = owed
    ? plural(owed, 'card') + ' still to select'
    : [t.picks ? plural(t.picks, 'card') : '', t.frees + t.bonus ? plural(t.frees + t.bonus, 'action') : ''].filter(Boolean).join(', ') + ' unused';
  return (
    '<button class="next-btn ' + (owed ? 'locked' : spare === 0 ? 'ready' : '') + '" data-act="next-turn">' +
    (owed || spare ? '<small>' + unused + '</small>' : '') +
    '<span>Next player</span><b>' + esc(next.name) + '</b>' +
    '</button>'
  );
}

/* ------------------------------- game: pool ------------------------------- */

function viewSlot(i) {
  const id = state.pool[i];
  const t = state.turn;
  if (!id) {
    const quiet = t.taken[i];
    // The screen fills the space itself at the start of the next turn.
    if (screenDeals()) {
      return '<div class="slot empty"><div class="draw-slot quiet"><b>Empty</b><small>' + (state.deck.length ? 'Dealt from the deck at the start of the next turn' : 'The deck has run out') + '</small></div></div>';
    }
    return (
      '<div class="slot empty"><button class="draw-slot' + (quiet ? ' quiet' : '') + '" data-act="draw" data-slot="' + i + '">' +
      (quiet ? '<b>Empty</b><small>Refilled from the deck at the start of the next turn</small>' : '<b>Draw</b><small>Tap, then pick the card that came off the deck</small>') +
      '</button></div>'
    );
  }
  const card = CARD[id];
  if (t.blind && !t.seen[i]) {
    const stuck = cantFlip();
    return (
      '<div class="slot"><button class="card-face down" data-act="pool-flip" data-slot="' + i + '"' + (stuck ? ' data-why="' + esc(stuck) + '"' : '') + '>' + backImg('bridge') + '</button>' +
      '<div class="slot-btns"><div class="slot-note">' + (stuck ? esc(stuck) : 'Blinded: tap the card to turn it over') + '</div></div></div>'
    );
  }
  const spent = t.picks <= 0 ? ' spent' : '';
  const playable = card.group === 'action';
  let primary = '';
  // A card with nothing to act on cannot be played: the button says why.
  const barred = playable && !spent ? cantPlay(id, t.p) : '';
  if (playable) primary += '<button class="btn play' + spent + (barred ? ' blocked" data-why="' + esc(barred) : '') + '" data-act="pool-play" data-slot="' + i + '">Play</button>';
  if (card.hold) primary += '<button class="btn take' + spent + '" data-act="pool-take" data-slot="' + i + '">Take</button>';
  const discard = card.discard
    ? '<button class="btn discard' + spent + '" data-act="pool-discard" data-slot="' + i + '">Discard</button>'
    : '<div class="slot-note">Cannot be discarded</div>';
  return (
    '<div class="slot"><button class="card-face" data-act="zoom" data-card="' + id + '">' + cardImg(id) + '</button>' +
    '<div class="slot-btns"><div class="btn-row">' + primary + '</div>' + discard + '</div></div>'
  );
}

// Each pool space redraws on its own, and a card is dealt in only when it is
// new to its space: taking one card must not re-deal the other three.
function putSlot(i) {
  const node = document.getElementById('v-slot-' + i);
  const id = state.pool[i] || '';
  const html = viewSlot(i);
  if (node.dataset.card !== id) {
    node.dataset.card = id;
    node.classList.toggle('fresh', !!id);
  } else if (node._html !== html) {
    node.classList.remove('fresh');
  }
  put('v-slot-' + i, html);
}

/* ------------------------------- game: side ------------------------------- */

function viewSide() {
  const t = state.turn;
  const player = current();
  const canFree = t.frees > 0;
  const canMove = canFree || t.bonus > 0;
  const freeBtn = (kind, label, on) => '<button class="btn free-btn' + (on ? '' : ' spent') + '" data-act="free" data-kind="' + kind + '">' + label + '</button>';
  const left = t.frees + (t.bonus ? ' + ' + t.bonus + ' run' : '');

  let hand = '';
  if (state.cfg.hands === 'off') {
    hand =
      '<div class="panel hand"><h3>Held cards</h3>' +
      '<button class="btn held" data-act="play-held">Play a held card</button>' +
      '<p class="panel-note">Hands are not shown on screen.</p></div>';
  } else {
    const thumbs = player.hand
      .map((entry, i) => '<button data-act="open-player" data-p="' + t.p + '" data-u="' + entry.u + '" data-sort-i="' + i + '">' + handThumb(entry, 'hand-thumb') + '</button>')
      .join('');
    const over = overLimit(t.p);
    hand =
      '<div class="panel hand ' + (over ? 'over' : '') + '">' +
      '<h3>' + esc(player.name) + '&rsquo;s ' + 'hand <span>' + player.hand.length + (fullHands() ? ' / ' + state.cfg.handLimit : '') + '</span></h3>' +
      '<div class="hand-strip" data-sort="hand" data-p="' + t.p + '">' + (thumbs || '<button data-act="open-player" data-p="' + t.p + '"><em>' + 'No cards held' + '</em></button>') + '</div>' +
      (state.cfg.hands === 'treasure' ? '<button class="btn held small" data-act="play-held">Play a held card</button>' : '') +
      (over ? '<p class="panel-note warn">Over the limit: play or discard one.</p>' : '') +
      '</div>';
  }

  return (
    '<div class="panel free"><h3>Free actions <span>' + left + ' left</span></h3>' +
    '<div class="free-grid">' +
    freeBtn('move', 'Move', canMove) +
    freeBtn('push', 'Push', canFree) +
    freeBtn('pull', 'Pull', canFree) +
    freeBtn('pass', 'Pass', canFree) +
    '</div></div>' +
    hand
  );
}

/* ------------------------------ game: bridge ------------------------------ */

const BRIDGE = { width: 1872, x0: 258, plankW: 60, plankH: 120, top: 78, sag: 22, ropeY: [14, 60, 106] };

function plankX(i) {
  return BRIDGE.x0 + (i * (BRIDGE.width - 2 * BRIDGE.x0)) / 6;
}

function plankY(i) {
  return BRIDGE.top + BRIDGE.sag * (1 - Math.pow((i - 3) / 3, 2));
}

// The bridge as a counter, for a stand with a real bridge: each segment's ropes
// and its minus button, the gods' gifts and the termites, and no picture.
// Each god stands at their end of the bridge as a statue; a gift waiting there
// is their amulet, which the host taps when a player claims it.
function godImg(side) {
  return '<img class="god-img" src="assets/art/god-' + side + '.png" alt="" draggable="false" />';
}

function giftToken(side, gifts) {
  return (
    '<button class="gift-token art" data-act="claim-gift" data-side="' + side + '" aria-label="Claim a gift from ' + RULES.gods[side].name + '">' +
    '<img src="assets/art/gift-' + side + '.png" alt="" draggable="false" /><span>Gift' + (gifts > 1 ? ' &times;' + gifts : '') + '</span></button>'
  );
}

function viewRopesBar() {
  const god = (side) => {
    const gifts = state.gifts[side];
    return (
      '<div class="god ' + side + '">' + godImg(side) + '<span>' + RULES.gods[side].name + '</span>' +
      (gifts ? giftToken(side, gifts) : '') +
      '</div>'
    );
  };
  let segs = '';
  for (let s = 0; s < SEG.length; s++) {
    const ropes = state.bridge[s];
    const cls = ropes === 0 ? 'snapped' : ropes === 1 ? 'danger' : '';
    let lines = '';
    for (let k = 0; k < state.cfg.ropes; k++) lines += '<i class="' + (k < ropes ? '' : 'cut') + '"></i>';
    segs +=
      '<div class="rope-count ' + cls + '">' +
      '<div class="rope-id"><b>' + SEG[s] + '</b><span>' + (ropes === 0 ? 'Snapped' : ropes + ' / ' + state.cfg.ropes) + '</span></div>' +
      '<div class="rope-lines">' + lines + '</div>' +
      '<button class="seg-cut" data-act="rope" data-seg="' + s + '" data-d="-1"' + (ropes === 0 ? ' disabled' : '') + ' aria-label="Cut a rope on segment ' + SEG[s] + '">&minus;</button>' +
      '</div>';
  }
  return (
    '<div class="ropes-bar">' + god('blue') + segs +
    (state.termites ? '<div class="termites">Termites <b>' + state.termites + '</b></div>' : '') +
    god('red') + '</div>'
  );
}

function viewBridge() {
  if ((state.setup.bridge || RULES.defaults.bridge) === 'compact') return viewRopesBar();
  const B = BRIDGE;
  const half = B.plankW / 2;
  let svg = '';

  // Anchor ropes from each cliff to the end planks.
  B.ropeY.forEach((ry) => {
    svg += '<path class="rope anchor" d="M 176 ' + (B.top + ry - 14) + ' Q ' + (plankX(0) - 60) + ' ' + (plankY(0) + ry + 4) + ' ' + (plankX(0) - half) + ' ' + (plankY(0) + ry) + '" />';
    svg += '<path class="rope anchor" d="M ' + (B.width - 176) + ' ' + (B.top + ry - 14) + ' Q ' + (plankX(6) + 60) + ' ' + (plankY(6) + ry + 4) + ' ' + (plankX(6) + half) + ' ' + (plankY(6) + ry) + '" />';
  });

  for (let s = 0; s < SEG.length; s++) {
    const x1 = plankX(s) + half;
    const x2 = plankX(s + 1) - half;
    B.ropeY.forEach((ry, k) => {
      const y1 = plankY(s) + ry;
      const y2 = plankY(s + 1) + ry;
      if (k < state.bridge[s]) {
        const d = 'M ' + x1 + ' ' + y1 + ' Q ' + (x1 + x2) / 2 + ' ' + ((y1 + y2) / 2 + 10) + ' ' + x2 + ' ' + y2;
        svg += '<path class="rope shadow" d="' + d + '" /><path class="rope" d="' + d + '" />';
      } else {
        svg += '<path class="rope cut" d="M ' + x1 + ' ' + y1 + ' q 20 4 26 ' + (30 + k * 4) + '" />';
        svg += '<path class="rope cut" d="M ' + x2 + ' ' + y2 + ' q -20 4 -26 ' + (30 + k * 4) + '" />';
      }
    });
  }

  for (let i = 0; i < 7; i++) {
    svg += '<rect class="plank" x="' + (plankX(i) - half) + '" y="' + plankY(i) + '" width="' + B.plankW + '" height="' + B.plankH + '" rx="8" />';
    svg += '<line class="plank-grain" x1="' + (plankX(i) - 8) + '" y1="' + (plankY(i) + 10) + '" x2="' + (plankX(i) - 8) + '" y2="' + (plankY(i) + B.plankH - 10) + '" />';
    svg += '<line class="plank-grain" x1="' + (plankX(i) + 10) + '" y1="' + (plankY(i) + 16) + '" x2="' + (plankX(i) + 10) + '" y2="' + (plankY(i) + B.plankH - 14) + '" />';
  }

  let controls = '';
  for (let s = 0; s < SEG.length; s++) {
    const cx = (plankX(s) + plankX(s + 1)) / 2;
    const ropes = state.bridge[s];
    const cls = ropes === 0 ? 'snapped' : ropes === 1 ? 'danger' : '';
    controls +=
      '<div class="seg ' + cls + '" style="left:' + cx + 'px">' +
      '<button class="seg-cut" data-act="rope" data-seg="' + s + '" data-d="-1"' + (ropes === 0 ? ' disabled' : '') + ' aria-label="Cut a rope on segment ' + SEG[s] + '">&minus;</button>' +
      '<div class="seg-label"><b>' + SEG[s] + '</b><span>' + (ropes === 0 ? 'Snapped' : ropes + ' / ' + state.cfg.ropes) + '</span></div>' +
      '</div>';
  }

  const cliff = (side) => {
    const god = RULES.gods[side];
    const gifts = state.gifts[side];
    return (
      '<div class="cliff ' + side + '">' + godImg(side) + '<span>' + god.name + '</span>' +
      (gifts ? giftToken(side, gifts) : '') +
      '</div>'
    );
  };

  return (
    cliff('blue') +
    '<svg class="bridge-svg" viewBox="0 0 ' + B.width + ' 250" width="' + B.width + '" height="250">' + svg + '</svg>' +
    controls +
    cliff('red') +
    (state.termites ? '<div class="termites">Termites: <b>' + state.termites + '</b></div>' : '')
  );
}

/* ---------------------------------- tally --------------------------------- */

// The tribute is counted in person: players reveal their gold at the table and
// the host keeps each god's running total with the plus and minus buttons.
function survivorsOf(side) {
  return state.players.filter((player) => !player.out && !hasFallen(player) && player.side === side);
}

// Who wins, by the rulebook's order: the greater tribute, then the smaller
// team, then the wall that was nearer the snap.
function verdictOf(tribute) {
  const blue = survivorsOf('blue').length;
  const red = survivorsOf('red').length;
  const wins = (side, why) => ({ side, title: RULES.gods[side].name + ' wins', why });
  if (tribute.blue !== tribute.red) return wins(tribute.blue > tribute.red ? 'blue' : 'red', 'The greater tribute');
  if (blue !== red) return wins(blue < red ? 'blue' : 'red', 'Tied on tribute: the smaller team wins');
  if (state.snapped != null) return wins(state.snapped < SEG.length / 2 ? 'blue' : 'red', 'Tied on tribute and players: their wall was nearer the snap');
  return { side: '', title: 'A tie', why: 'Tied on tribute and players' };
}

function viewTally() {
  const tribute = state.tribute || { blue: 0, red: 0 };
  const verdict = verdictOf(tribute);
  const lead = tribute.blue - tribute.red;

  const rows = state.players
    .map((player, p) => {
      const sat = !!player.out;
      const fell = hasFallen(player);
      const sideBtn = (side) =>
        '<button class="' + side + (player.side === side ? ' on' : '') + '" data-act="tally-side" data-p="' + p + '" data-side="' + side + '">' + RULES.gods[side].name + '</button>';
      return (
        '<div class="t-row ' + (sat || fell ? 'fallen' : '') + ' ' + (player.side || '') + '" style="--pc:' + player.colour + '">' +
        '<div class="t-who"><b>' + cubeIcon(player) + ' ' + esc(player.name) + '</b><span>' + (sat ? 'Sat out' : fell ? 'Fell' : 'Strength ' + player.strength) + '</span></div>' +
        '<div class="t-side">' + sideBtn('blue') + sideBtn('red') +
        '<button class="fell' + (fell && !sat ? ' on' : '') + '" data-act="tally-fell" data-p="' + p + '">Fell</button></div>' +
        '</div>'
      );
    })
    .join('');

  const team = (side) => {
    const who = survivorsOf(side);
    const won = state.declared && verdict.side === side;
    return (
      '<div class="team ' + side + (won ? ' won' : state.declared && verdict.side ? ' lost' : '') + '"><h2>' + RULES.gods[side].name + '</h2>' +
      '<div class="team-score">' +
      '<button class="t-pm" data-act="tally-tribute" data-side="' + side + '" data-d="-1"' + (tribute[side] <= 0 ? ' disabled' : '') + ' aria-label="Take 1 from ' + RULES.gods[side].name + '">&minus;</button>' +
      '<div class="team-total" data-bump="' + tribute[side] + '" data-bump-key="tribute-' + side + '">' + tribute[side] + '</div>' +
      '<button class="t-pm" data-act="tally-tribute" data-side="' + side + '" data-d="1" aria-label="Add 1 to ' + RULES.gods[side].name + '">+</button>' +
      '</div>' +
      '<span>' + (who.length ? who.map((player) => esc(player.name)).join(', ') : 'No one on this wall') + '</span></div>'
    );
  };

  let middle = '';
  if (state.declared) {
    middle = '<b class="' + verdict.side + '">' + verdict.title + '</b><small>' + verdict.why + '</small><button class="btn ghost small" data-act="tally-declare">Keep counting</button>';
  } else {
    middle =
      '<small>' + (lead ? RULES.gods[lead > 0 ? 'blue' : 'red'].name + ' leads by ' + Math.abs(lead) : 'Level') + '</small>' +
      '<button class="btn start" data-act="tally-declare">Declare the winner</button>';
  }

  const where = state.snapped == null ? 'The bridge act was ended by the host.' : 'The bridge snapped at segment ' + SEG[state.snapped] + '.';
  return (
    '<header class="tally-head"><h1>The Tribute</h1><p>' + where + ' Players reveal their treasure; add each card&rsquo;s treasure value to the god of the wall they are on.</p></header>' +
    '<div class="teams">' + team('blue') + '<div class="verdict">' + middle + '</div>' + team('red') + '</div>' +
    '<div class="t-rows slim cols-' + (state.players.length > 4 ? 4 : 2) + '">' + rows + '</div>' +
    '<footer class="tally-foot">' +
    '<button class="btn ghost" data-act="tally-back">Back to the bridge</button>' +
    '<button class="btn ghost" data-act="undo"' + (history.length ? '' : ' disabled') + '>Undo</button>' +
    '<button class="btn ghost" data-act="open-menu">Menu</button>' +
    (inPlay(CARD[RULES.bristol.card]) ? '<button class="btn ghost" data-act="tally-risk">Bristol Gold roll</button>' : '') +
    '<button class="btn start" data-act="new-game">New game</button>' +
    '</footer>'
  );
}
