// Everything tunable about the demo lives here: dice faces, default numbers,
// pawn colours and what each card does when it is played or drawn.
window.OTR_RULES = {
  segments: ['A', 'B', 'C', 'D', 'E', 'F'],

  // The real dice. The game has three orange peril dice, each with two jaguar faces.
  // Bridge dice faces are segment indexes: 0 is A (H'mraa's end), 5 is F (Xal-Tok's end).
  dice: {
    peril: { name: 'Peril die', faces: ['jaguar', 'jaguar', 'blank', 'blank', 'blank', 'blank'] },
    brown: { name: 'Brown die', faces: [0, 1, 2, 3, 4, 5] },
    blue: { name: 'Blue die', faces: [0, 0, 1, 1, 2, 2] },
    red: { name: 'Red die', faces: [3, 3, 4, 4, 5, 5] },
  },

  // The climb act's dice, for when the climb is built. Nothing reads these yet.
  climbDice: {
    strength: { name: 'Strength loss die', colour: 'yellow', faces: [-1, -1, -1, -2, -2, -2] },
    steady: { name: 'Steady climb die', colour: 'green', faces: [0, 1, 1, 1, 2, 2] },
    risky: { name: 'Risky climb die', colour: 'black', faces: [0, 0, 0, 2, 2, 3] },
  },

  defaults: {
    players: 4,
    strength: 7,
    maxStrength: 10,
    ropes: 3,
    startCards: 3,
    handLimit: 6,
    picks: 2,
    frees: 2,
    hands: 'items',
    // Who deals the pool: 'screen' deals from its own shuffled deck, 'host' taps in
    // what came off a physical deck.
    deal: 'screen',
    // Which cards are in the box: 'bridge' leaves out the cards listed in
    // `climbOnly` below, 'full' plays them all.
    cards: 'bridge',
    cubes: true,
    // Where the host's controls sit: 'right' or 'left' rail, or 'spread' across the screen.
    layout: 'right',
    // The bridge on screen: 'full' draws it, 'compact' shows a rope counter and enlarges the cards.
    bridge: 'compact',
  },

  // Allegiance cubes dealt at random, by player count: [blue, red, neutral].
  cubes: { 4: [2, 2, 0], 5: [2, 2, 1], 6: [2, 2, 2], 7: [3, 3, 1], 8: [3, 3, 2] },

  minPlayers: 4,
  maxPlayers: 8,

  pawns: [
    { name: 'Yellow', hex: '#f2c230' },
    { name: 'Green', hex: '#58b947' },
    { name: 'Purple', hex: '#a66be0' },
    { name: 'Orange', hex: '#f28a2e' },
    { name: 'Pink', hex: '#ef6fae' },
    { name: 'Teal', hex: '#22b8aa' },
    { name: 'White', hex: '#f1eee4' },
    { name: 'Grey', hex: '#8b93a0' },
  ],

  // Cards not listed here have no on-screen effect: playing one just announces it.
  effects: {
    // The current player looks at the next cards of the deck and may reorder them.
    'toucan-warning': { type: 'peek', count: 4 },
    // Actions and items
    heal: { type: 'strength', target: 1, self: 0, anyone: true, prompt: 'Who gains 1 strength?' },
    'blood-jade-scarab': { type: 'strength', target: -1, self: 1, anyone: false, prompt: 'Which adjacent player loses 1 strength?' },
    'strength-of-the-jaguars': { type: 'jaguars', dice: 3 },
    'veridian-talon': { type: 'cut' },
    run: { type: 'moves', count: 2 },
    defend: { type: 'shield', shield: 'cards' },
    brace: { type: 'shield', shield: 'pawn' },
    'cinnabar-dust': { type: 'blind' },
    steal: { type: 'take' },
    'hooky-stick': { type: 'take' },
    switch: { type: 'swap' },
    // Replays the last action or item card anyone played, with these exceptions.
    'hissing-hourglass': { type: 'repeat', except: ['veridian-talon'] },

    // Acts of God
    'strength-trial': { type: 'trial', maxDice: 3 },
    'divine-thunderstorm': { type: 'storm', die: 'brown', dice: 3 },
    'mischief-monkey': { type: 'monkey', die: 'brown' },
    termites: { type: 'termites', die: 'brown' },
    'rage-of-hmraa': { type: 'weaken', die: 'blue' },
    'rage-of-xal-tok': { type: 'weaken', die: 'red' },
    'wrath-of-the-maw': { type: 'weaken', die: 'brown' },
    'gift-from-hmraa': { type: 'gift', side: 'blue' },
    'gift-from-xal-tok': { type: 'gift', side: 'red' },
    'the-vulture-scavenges': { type: 'vulture' },
  },

  // Bristol Gold at the tally: each Rocks card its holder has is painted. The
  // holder rolls the peril dice and the jaguars decide, in this order: fooled,
  // rejected, the holder is sacrificed, the holder's whole wall dies.
  // Left out of a bridge-only game, which stops at the tribute: the Golden
  // Sarcophagus (Deck B), Rocks (starting gold) and the two climbing gifts.
  climbOnly: ['golden-sarcophagus', 'rocks', 'climbing-rope', 'pickaxe'],
  bristol: { card: 'bristol-gold', rocks: 'rocks', perRock: 2, dice: 3 },

  gods: {
    blue: { name: "H'mraa", short: 'Blue' },
    red: { name: 'Xal-Tok', short: 'Red' },
  },
};
