/**
 * What the rivals say, and when. Three loud people with three different mouths:
 *
 *   Moose  big, warm, loud. Talks about himself in the third person, lives for snacks, bumps into things.
 *   Yuki   cool, smug, bored. Short sentences. Rates everything out of ten.
 *   Bjorn  rides a sledge with no brakes. Dramatic, holds grudges, swears revenge by his beard.
 *
 * Every line comes out of a shuffled bag, so nobody repeats themselves until they have said everything.
 * The Chatter director decides who gets to talk: one voice at a time, urgent news can cut in, small talk waits.
 */

export type Moment =
  | 'start'
  | 'passing'
  | 'passed'
  | 'kicked'
  | 'avalanche'
  | 'escaped'
  | 'youFell'
  | 'theyFell'
  | 'bridge'
  | 'trick'
  | 'sloppy'
  | 'slingshot'
  | 'rage'
  | 'secret'
  | 'smash'
  | 'idle'
  | 'won'
  | 'lost'
  | 'gold'
  | 'hex'
  | 'eagle'
  | 'feathers'
  | 'taken'
  | 'eagleEscaped'
  | 'rings'
  | 'touchdown';

/** How each one sounds: blips at this pitch, this fast, on this wave. */
export interface Voice {
  /** Base pitch in Hz. */
  pitch: number;
  /** Semitones the pitch wanders by from blip to blip. */
  spread: number;
  wave: OscillatorType;
  /** Letters a second the bubble types out at. */
  rate: number;
}

export const VOICES: Record<string, Voice> = {
  Moose: { pitch: 105, spread: 3, wave: 'square', rate: 34 },
  Yuki: { pitch: 520, spread: 5, wave: 'sine', rate: 58 },
  Bjorn: { pitch: 190, spread: 7, wave: 'sawtooth', rate: 46 },
};
/** Real people in an online race, or anyone new. */
export const PLAIN_VOICE: Voice = { pitch: 300, spread: 4, wave: 'triangle', rate: 48 };

type Lines = Partial<Record<Moment, string[]>>;

const LINES: Record<string, Lines> = {
  Moose: {
    start: [
      'Moose is HUNGRY. For winning.',
      'Moose first. Always.',
      'Stretch the legs. Big legs.',
      'Out of my lane, small one.',
      'Moose had three breakfasts. Ready.',
    ],
    passing: [
      'Beep beep! Wide load!',
      'Moose coming through!',
      'Hello from the front!',
      'Scoot over, buddy!',
      'Smell the moose dust!',
    ],
    passed: [
      'Hey! Moose was using that snow!',
      'Moose remembers this.',
      'Okay. Okay. Moose is mad now.',
      'Show off!',
      'Moose let you. Moose is kind.',
    ],
    kicked: [
      'OW! My good leg!',
      'Not the antlers!',
      'Moose is telling the lodge!',
      'Rude! RUDE!',
      'Who does that?!',
    ],
    avalanche: [
      'That was NOT Moose!',
      'Who sneezed?!',
      'RUN! Moose is running!',
      'Mountain is angry! Moose is sorry!',
    ],
    escaped: ['We LIVED! Snacks for everyone!', 'Moose knew we would make it. Mostly.'],
    youFell: [
      'Haha! Snow angel!',
      'Nice nap?',
      'Moose saw that. Moose will tell everyone.',
      'Ooh. Moose felt that one.',
    ],
    theyFell: ['Moose is fine! Moose meant that!', 'The tree moved!', 'Ow. Who put that there?'],
    bridge: [
      'Is this bridge rated for moose?',
      'Do not wobble. Do not wobble.',
      'Moose does not like heights.',
    ],
    trick: [
      'WHOA! Do it again!',
      'Moose could do that. Moose will not.',
      'Okay that was cool.',
      'Big air! BIG AIR!',
    ],
    sloppy: ['Wobbly landing! Moose saw!', 'Ooh, crunchy.', 'Legs like jelly, buddy!'],
    slingshot: [
      'Hey! Stop riding behind Moose!',
      'You used Moose as a windbreak!',
      'That is MY wind!',
    ],
    rage: ['Uh oh. Somebody is angry.', 'Moose is moving out of the way now.'],
    secret: [
      'Where are you going?! Wait!',
      'Is that a shortcut? Moose wants in.',
      'Hey! That is not the road!',
    ],
    smash: ['You just broke that!', 'Moose likes the smashing.'],
    idle: [
      'You smell like pine. Nice.',
      'Want a granola bar? No. Moose ate it.',
      'Moose skis better hungry.',
      'Moose is doing great, thanks for asking.',
    ],
    won: [
      'Moose came second. Second is a big number.',
      'Rematch. After lunch.',
      'You are fast. Moose respects it.',
    ],
    lost: [
      'MOOSE WINS! Moose is buying cocoa!',
      'Big legs, big win.',
      'Moose first. Like Moose said.',
    ],
    gold: ['GOLD! Moose is proud of you!'],
    hex: ['You beat THAT time?! Moose is scared now.'],
    eagle: ['Bird! BIG BIRD! Go left!', 'It wants you! Carve!', 'Moose is hiding in the lodge.'],
    feathers: ['That was so close! Moose screamed!', 'Feathers! Moose saw feathers!'],
    taken: ['NO! Bring them back, bird!', 'Moose will save you! After snacks.'],
    eagleEscaped: ['You beat the bird! HUG!', 'Bird went home sad. Good.'],
    rings: ['Through the hoops! Like a dolphin!', 'Moose counts... a lot of rings!'],
    touchdown: ['You landed! Moose cried a little.'],
  },
  Yuki: {
    start: [
      'Watch and learn.',
      'Try to keep up. Or do not.',
      'I already know how this ends.',
      'Do not get in my photos.',
      'Wake me at the finish.',
    ],
    passing: [
      'Too easy.',
      'Say hi to my skis.',
      'You blinked.',
      'Bye.',
      'Left lane is for winners.',
    ],
    passed: [
      'Enjoy it while it lasts.',
      'I let you.',
      'Cute.',
      'Fine. Ten seconds. Then I am back.',
      'Was that on purpose?',
    ],
    kicked: ['Rude!', 'My hair!', 'You will regret that.', 'Do you know what these skis cost?'],
    avalanche: [
      'Finally, some snow.',
      'Run now. Pose later.',
      'Oh, this is very bad.',
      'Great. Now I am in a disaster movie.',
    ],
    escaped: ['Told you it was fine.', 'Not even a hair out of place.'],
    youFell: [
      'Zero out of ten.',
      'I felt that from here.',
      'Bold landing choice.',
      'I will remember this forever.',
    ],
    theyFell: ['That was intentional.', 'Nobody saw that.', 'The snow is wrong today.'],
    bridge: ['Do not look down.', 'Nice view. For losers.', 'If this falls I am suing.'],
    trick: [
      'Six out of ten.',
      'Okay. Seven.',
      'Not bad. For you.',
      'I did that last year.',
      'Fine. That was clean.',
    ],
    sloppy: ['Three out of ten.', 'Stick the landing next time.', 'Yikes.'],
    slingshot: ['Get your own wind.', 'Stop hiding behind me.', 'I am not your sail.'],
    rage: ['Oh. You are angry now. Cute.', 'Calm down, wild one.'],
    secret: ['Where did you go?', 'Cheater. Clever cheater.', 'Taking the scenic route?'],
    smash: ['Graceful.', 'You owe the mountain an apology.'],
    idle: [
      'Your form is... a choice.',
      'I could do this blindfolded.',
      'You ski like a shopping cart.',
      'Are we there yet?',
    ],
    won: ['Fine. Today was yours.', 'I was going easy.', 'Rematch. Now.'],
    lost: ['As expected.', 'Ten out of ten. Me.', 'Take notes next time.'],
    gold: ['Gold. Not bad. Not bad at all.'],
    hex: ['Okay. I am actually impressed.'],
    eagle: ['Bird at six. Move.', 'It is diving. Carve. Now.', 'Do not get eaten. Embarrassing.'],
    feathers: ['That was almost lunch.', 'Close. Very close.'],
    taken: ['Well. That happened.', 'Carried off. Iconic.'],
    eagleEscaped: ['Outran a bird. Eight out of ten.', 'You are faster than lunch. Nice.'],
    rings: ['Threading needles. Show off.', 'Clean lines. Fine.'],
    touchdown: ['Stuck it. Finally.'],
  },
  Bjorn: {
    start: [
      'Sledge goes brrr.',
      'Brakes? What brakes?',
      'Today I ride for glory!',
      'By my beard, I am fast!',
      'I waxed the sledge. Too much.',
    ],
    passing: [
      'CANNOT STOP!',
      'Coming through! Sorry! Not sorry!',
      'Out of the way! No brakes!',
      'Sledge power!',
      'Wheeeeeeee!',
    ],
    passed: [
      'Come back here!',
      'I will find you.',
      'Revenge will be mine!',
      'My beard swears vengeance!',
      'This is not over!',
    ],
    kicked: [
      'You will pay for that!',
      'That is a paddling!',
      'Remember this face!',
      'My sledge! My beautiful sledge!',
    ],
    avalanche: [
      'FASTER! FASTER!',
      'Oh no no no no.',
      'I was born for this! HELP!',
      'The mountain wants a duel!',
    ],
    escaped: ['We have beaten the mountain!', 'Sing of this day!'],
    youFell: [
      'Finally. Justice.',
      'Stay down there!',
      'HA! The snow is on my side!',
      'A fall worthy of song!',
    ],
    theyFell: ['I meant to do that!', 'A tactical crash!', 'Who moved the tree?!'],
    bridge: [
      'Why is it creaking?',
      'Sledges do not belong this high!',
      'Hold together, little bridge!',
    ],
    trick: ['SHOW OFF!', 'Bah. Spins are for dancers.', 'Do that again and I will cry!'],
    sloppy: ['HA! Wobble wobble!', 'The snow rejects you!'],
    slingshot: ['Thief! You stole my wind!', 'My draft is not for sharing!'],
    rage: ['Now THAT is a warrior face!', 'Finally, a worthy foe!'],
    secret: ['Where are you going, coward?!', 'A secret path? Take me with you!'],
    smash: ['YES! Smash it all!', 'Glorious destruction!'],
    idle: [
      'My grandfather sledged this hill. Badly.',
      'I have no brakes and no regrets.',
      'Do you hear my sledge singing?',
      'Sledge says hello.',
    ],
    won: [
      'I will be back. With MORE wax.',
      'You have won the battle. Not the war.',
      'Next time, I bring a bigger sledge.',
    ],
    lost: ['VICTORY! My beard is proud!', 'No brakes. No mercy.', 'Write a song about me!'],
    gold: ['Gold! You ride like a legend!'],
    hex: ['That time was cursed! And you broke it!'],
    eagle: ['The great bird! Fight it! No, run!', 'Dodge it! Dodge it!', 'It wants your hat!'],
    feathers: ['You stole its feathers! Hero!', 'A hair from death! Wonderful!'],
    taken: ['NOOOO! Give them back, beast!', 'Taken by the sky! Tragic!'],
    eagleEscaped: ['You have defeated the beast!', 'The bird flees! Glory!'],
    rings: ['Rings! Like a circus!', 'Fly, little bird!'],
    touchdown: ['Back on the snow! Where you belong!'],
  },
};

/** Something to say about the track before the gun, by course id. */
const COURSE: Record<string, Partial<Record<string, string[]>>> = {
  'first-light': {
    Moose: ['Big jumps today. Moose loves big jumps.'],
    Yuki: ['Easy hill. Easy win.'],
    Bjorn: ['First Light! First blood!'],
  },
  timberline: {
    Moose: ['Moose is taking the cable car.'],
    Yuki: ['Over, under, whatever. I win.'],
    Bjorn: ['I will ride the cable. On the sledge.'],
  },
  'polar-night': {
    Moose: ['Ice! Moose slides on ice!'],
    Yuki: ['The lights match my jacket.'],
    Bjorn: ['Ice and sledges. What could go wrong?'],
  },
  'deep-blue': {
    Moose: ['Do not fall in the holes. Moose did once.'],
    Yuki: ['Mind the crevasses. Or do not.'],
    Bjorn: ['If I fall in, tell my sledge I loved it.'],
  },
  'ember-descent': {
    Moose: ['High bridges. Moose closes eyes.'],
    Yuki: ['No mercy. Good.'],
    Bjorn: ['Long drops! Short prayers!'],
  },
  'the-collapse': {
    Moose: ['Everything at once?! Moose wants to go home.'],
    Yuki: ['Finally, a real track.'],
    Bjorn: ['The whole mountain falls today! Excellent!'],
  },
  'glass-serpent': {
    Moose: ['Hairpins on ice. Moose has no hair pins.'],
    Yuki: ['Brake? Me? No.'],
    Bjorn: ['I cannot brake. This will be beautiful.'],
  },
  'eagles-nest': {
    Moose: ['So high. Moose can see the lodge.'],
    Yuki: ['Straight down. My favourite.'],
    Bjorn: ['From the summit! To glory!'],
  },
  'eagle-chase': {
    Moose: ['Moose is staying here. Good luck!'],
    Yuki: ['Try not to get eaten.'],
    Bjorn: ['Face the beast! I will watch!'],
  },
  glide: {
    Moose: ['You are flying?! Moose is jealous.'],
    Yuki: ['Wings suit you.'],
    Bjorn: ['Off the edge! Like a hero!'],
  },
};
/** Any other track: by its sky. */
const ZONE: Partial<Record<string, string[]>>[] = [
  {
    Moose: ['Blue sky! Good snacking weather.'],
    Yuki: ['Perfect light for me.'],
    Bjorn: ['A fine day to be fast!'],
  },
  {
    Moose: ['Dark out. Moose is not scared.'],
    Yuki: ['Night race. Mysterious. Like me.'],
    Bjorn: ['Under the lights, legends are made!'],
  },
  {
    Moose: ['So warm. Moose is sweating.'],
    Yuki: ['Golden hour. My best angle.'],
    Bjorn: ['The sky burns! So will my sledge!'],
  },
];
/** The daily: everyone races the same one. */
const DAILY: Partial<Record<string, string[]>> = {
  Moose: ['New hill today! Moose has a map. Upside down.'],
  Yuki: ['Same track for everyone. I still win.'],
  Bjorn: ['A new hill! It does not know me yet!'],
};
/** You turned up on Santa's sleigh. */
const SLEIGH: Partial<Record<string, string[]>> = {
  Moose: ['REINDEER! Can Moose pet them?', 'Moose wants a sleigh too!'],
  Yuki: ['A sleigh. Seriously.', 'Nice reindeer. Shame about the driver.'],
  Bjorn: ['A sleigh?! My sledge challenges it!', 'Your deer will tire. My sledge never does!'],
};

/** Small talk on each mountain, riding along: what they notice about where they are. */
const TALK: Record<string, Partial<Record<string, string[]>>> = {
  'first-light': {
    Moose: ['Big jumps ahead. Moose loves big jumps.', 'Something is waiting down there. Moose can smell it.'],
    Yuki: ['Hold your line off the kickers.', 'Wait for the surprise. You will scream. Seven out of ten.'],
    Bjorn: ['Every jump, I see my whole life!', 'What is the big surprise? Tell me! TELL ME!'],
  },
  timberline: {
    Moose: ['Over the trees or under? Moose goes through.', 'Mind the pylons. Moose did not.'],
    Yuki: ['The high line is faster. If you are brave.', 'Trees are not soft. Ask Bjorn.'],
    Bjorn: ['I hit that pine last year. It hit back!', 'Who builds a cable car over a race?!'],
  },
  'polar-night': {
    Moose: ['Look up! Pretty lights! Moose is distracted.', 'Slippy. Very slippy. Moose is fine.'],
    Yuki: ['Gentle on the edges. Gentle!', 'Nice lights. Eyes on the ice.'],
    Bjorn: ['I cannot feel my face!', 'Is the sky supposed to be green?!'],
  },
  'deep-blue': {
    Moose: ['Do not fall in the blue cracks.', 'Echo! ECHO! Moose likes canyons.'],
    Yuki: ['Jump the cracks. Do not think, jump.', 'The walls are closer than they look.'],
    Bjorn: ['I heard something fall down there!', 'Narrow! Narrow! NARROW!'],
  },
  'ember-descent': {
    Moose: ['Long way down. Moose is not looking.', 'Warm in here. Why is it warm?'],
    Yuki: ['Bridges are for people who cannot fly.', 'Big drop ahead. Commit or cry.'],
    Bjorn: ['Why are the bridges so thin?!', 'I left my stomach at the top!'],
  },
  'the-collapse': {
    Moose: ['Was that the mountain moving?', 'Everything is falling. Moose is not.'],
    Yuki: ['Keep moving. It all comes down behind us.', 'Chaos suits me. Ten out of ten.'],
    Bjorn: ['Everything is shaking! Is that me?!', 'This mountain has a grudge. Like me!'],
  },
  'glass-serpent': {
    Moose: ['Brake early, little one.', 'Moose went off the edge here once. Fun.'],
    Yuki: ['Hairpin. Brake. Now. Too late.', 'Ice like glass. Pretty. Rude.'],
    Bjorn: ['Left! No, right! NO!', 'This snake wants me dead!'],
  },
  'eagles-nest': {
    Moose: ['The eagles are watching Moose.', 'Straight down! Moose goes straight down!'],
    Yuki: ['Longest run there is. Pace yourself. Or not.', 'Do not look the eagles in the eye.'],
    Bjorn: ['My ears just popped!', 'How much further? HOW MUCH?!'],
  },
  'eagle-chase': {
    Moose: ['Carve away when it dives!', 'Moose is too big to carry. Hopefully.'],
    Yuki: ['Turn hard when its shadow drops.', 'It likes slow riders. Just saying.'],
    Bjorn: ['Is it still behind us?!', 'It looked at me! It LOOKED at me!'],
  },
  glide: {
    Moose: ['Fly through the rings! Moose believes!', 'Do not touch the ground!'],
    Yuki: ['Thread the rings. Clean lines only.', 'Low and fast. Like me.'],
    Bjorn: ['Flying is just falling with style!', 'Mind the cliffs! MIND THE CLIFFS!'],
  },
};
/** Small talk on any other mountain: by its sky. */
const ZONE_TALK: Partial<Record<string, string[]>>[] = [
  { Moose: ['Moose packed snacks. Moose ate snacks.'], Yuki: ['Good snow today. Shame to waste it on you.'], Bjorn: ['Fresh snow! Fresh revenge!'] },
  { Moose: ['So dark. Moose follows your jacket.'], Yuki: ['Night snow is faster. Keep up.'], Bjorn: ['I cannot see! Excellent!'] },
  { Moose: ['The sun is in Moose eyes.'], Yuki: ['Golden light. Golden me.'], Bjorn: ['The sky is on fire! So is my sledge!'] },
];
/** Riding along beside the reindeer sleigh. */
const SLEIGH_TALK: Partial<Record<string, string[]>> = {
  Moose: ['Moose hears bells. Moose is happy.', 'The reindeer are running so pretty!'],
  Yuki: ['Those bells are so loud.', 'The deer do all the work. Typical.'],
  Bjorn: ['Your reindeer looked at me! Rude!', 'Sledge versus sleigh! Forever!'],
};

/** How much each moment matters: higher cuts in on lower, and is more likely to be said at all. */
const WEIGHT: Record<Moment, { rank: number; chance: number }> = {
  start: { rank: 2, chance: 1 },
  passing: { rank: 1, chance: 0.75 },
  passed: { rank: 2, chance: 0.9 },
  kicked: { rank: 4, chance: 1 },
  avalanche: { rank: 4, chance: 1 },
  escaped: { rank: 3, chance: 1 },
  youFell: { rank: 3, chance: 0.85 },
  theyFell: { rank: 2, chance: 0.6 },
  bridge: { rank: 1, chance: 0.6 },
  trick: { rank: 2, chance: 0.45 },
  sloppy: { rank: 1, chance: 0.4 },
  slingshot: { rank: 2, chance: 0.8 },
  rage: { rank: 2, chance: 0.7 },
  secret: { rank: 3, chance: 0.9 },
  smash: { rank: 1, chance: 0.35 },
  idle: { rank: 0, chance: 1 },
  won: { rank: 4, chance: 1 },
  lost: { rank: 4, chance: 1 },
  gold: { rank: 4, chance: 1 },
  hex: { rank: 4, chance: 1 },
  eagle: { rank: 2, chance: 0.6 },
  feathers: { rank: 3, chance: 0.8 },
  taken: { rank: 4, chance: 1 },
  eagleEscaped: { rank: 4, chance: 1 },
  rings: { rank: 1, chance: 0.5 },
  touchdown: { rank: 4, chance: 1 },
};

/** Lines still to say, per name and pool. Refilled and reshuffled when empty, never starting on the last line said. */
const bags = new Map<string, string[]>();
const lastSaid = new Map<string, string>();

function draw(key: string, pool: string[]): string {
  let bag = bags.get(key);
  if (!bag || !bag.length) {
    bag = [...pool];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
    if (bag.length > 1 && bag[bag.length - 1] === lastSaid.get(key))
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1]!, bag[0]!];
    bags.set(key, bag);
  }
  const line = bag.pop()!;
  lastSaid.set(key, line);
  return line;
}

/** Where the race is, so the opening line can be about it. */
export interface Setting {
  course: string;
  zone: number;
  daily: boolean;
  sleigh: boolean;
}

/** A line for the moment. Null for anybody who is a real person, or has nothing to say about it. */
export function lineFor(name: string, moment: Moment, where?: Setting): string | null {
  const own = LINES[name];
  if (!own) return null;
  if (moment === 'start' && where) {
    const special = where.sleigh
      ? SLEIGH[name]
      : where.daily
        ? DAILY[name]
        : (COURSE[where.course] ?? ZONE[where.zone % ZONE.length])?.[name];
    if (special?.length && Math.random() < (where.sleigh ? 0.8 : 0.6))
      return draw(
        `${name}:start:${where.sleigh ? 'sleigh' : where.daily ? 'daily' : where.course}`,
        special,
      );
  }
  if (moment === 'idle' && where) {
    // Small talk mostly about the mountain you are on, now and then about the reindeer if you brought them.
    if (where.sleigh && SLEIGH_TALK[name]?.length && Math.random() < 0.25) return draw(`${name}:idle:sleigh`, SLEIGH_TALK[name]!);
    const local = where.daily ? ZONE_TALK[where.zone % ZONE_TALK.length]?.[name] : (TALK[where.course] ?? ZONE_TALK[where.zone % ZONE_TALK.length])?.[name];
    if (local?.length && Math.random() < 0.6) return draw(`${name}:idle:${where.daily ? 'daily' : where.course}`, local);
  }
  const pool = own[moment];
  return pool?.length ? draw(`${name}:${moment}`, pool) : null;
}

export const voiceOf = (name: string): Voice => VOICES[name] ?? PLAIN_VOICE;

export type ChatterLevel = 'voice' | 'text' | 'off';

/** The line being said right now. */
export interface Speech {
  /** Which rival, 0-based. */
  who: number;
  name: string;
  text: string;
  /** Seconds since it started. */
  age: number;
  /** Seconds it stays up. */
  life: number;
  rank: number;
  /** Letters typed out so far. */
  shown: number;
  /** Not riding beside you: the line comes over the radio. */
  radio: boolean;
}

const GAP = 0.9; // seconds of quiet between one line and the next, unless it is urgent
const OWN_GAP = 4.5; // seconds before the same person talks again
const IDLE_AFTER = 9; // seconds of nobody talking before small talk

/**
 * Decides who talks. One line on screen at a time, so it can be read at 200 km/h.
 * Urgent moments cut in, chatter waits its turn or is dropped, and nobody talks over themselves.
 */
export class Chatter {
  level: ChatterLevel = 'voice';
  now: Speech | null = null;
  private hush = 0;
  private since = 0;
  private own: number[] = [];
  /** Called for each new letter typed, so the voice can blip along. */
  onLetter: ((who: number, letter: string, index: number) => void) | null = null;

  reset(): void {
    this.now = null;
    this.hush = 0;
    this.since = 0;
    this.own = [];
  }

  /** Try to have rival `who` say something about `moment`. True if they did. */
  say(
    who: number,
    name: string,
    moment: Moment,
    opts: { radio?: boolean; where?: Setting; force?: boolean } = {},
  ): boolean {
    if (this.level === 'off') return false;
    const { rank, chance } = WEIGHT[moment];
    if (!opts.force && Math.random() > chance) return false;
    const busy = this.now && this.now.age < this.now.life;
    if (busy && this.now!.rank >= rank && !opts.force) return false;
    if (!busy && !opts.force && rank < 3 && this.hush > 0) return false;
    if (!opts.force && rank < 4 && (this.own[who] ?? 0) > 0) return false;
    const text = lineFor(name, moment, opts.where);
    if (!text) return false;
    this.start(who, name, text, rank, !!opts.radio);
    return true;
  }

  /** Put words in someone's mouth: a real person's quick line in an online race. People always get heard. */
  put(who: number, name: string, text: string): void {
    this.start(who, name, text, 3, false);
  }

  private start(who: number, name: string, text: string, rank: number, radio: boolean) {
    const rate = voiceOf(name).rate;
    // Long enough to type it out, then to read it twice at a glance.
    const life = Math.min(4.2, text.length / rate + 1.1 + text.length * 0.022);
    this.now = { who, name, text, age: 0, life, rank, shown: 0, radio };
    this.own[who] = OWN_GAP + life;
    this.since = 0;
  }

  /** Nothing has been said for a while: true when there is room for small talk. */
  get bored(): boolean {
    return !this.now && this.since > IDLE_AFTER && this.level !== 'off';
  }

  step(dt: number): void {
    for (let i = 0; i < this.own.length; i++) this.own[i] = Math.max(0, (this.own[i] ?? 0) - dt);
    this.hush = Math.max(0, this.hush - dt);
    const s = this.now;
    if (!s) {
      this.since += dt;
      return;
    }
    s.age += dt;
    const typed = Math.min(s.text.length, Math.floor(s.age * voiceOf(s.name).rate));
    for (let i = s.shown; i < typed; i++) this.onLetter?.(s.who, s.text[i]!, i);
    s.shown = typed;
    if (s.age >= s.life) {
      this.now = null;
      this.hush = GAP;
    }
  }

  /** Stop talking: the run ended or the player skipped the line. */
  hushUp(): void {
    if (this.now) this.now.age = this.now.life;
  }
}
