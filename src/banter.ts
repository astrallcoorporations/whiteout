export type Moment =
  | 'start'
  | 'passing'
  | 'passed'
  | 'kicked'
  | 'avalanche'
  | 'youFell'
  | 'bridge'
  /** Riding side by side for a while with nothing happening. */
  | 'chat'
  /** You tucked in behind them to steal their slipstream. */
  | 'draft'
  /** The last stretch before the line. */
  | 'final'
  /** You landed something big right next to them. */
  | 'trick'
  /** On the start line, when you turn up on the reindeer sleigh. */
  | 'sleigh';

type Lines = Record<Moment, string[]>;

/** What each rival says anywhere. */
const LINES: Record<string, Lines> = {
  Moose: {
    start: [
      'Moose first. Always.',
      'Out of my lane.',
      'Moose has eaten. Moose is ready.',
      'Stretch your legs. Not that it helps.',
    ],
    passing: [
      'Beep beep!',
      'Move, small one.',
      'Wide load coming through!',
      'Moose in the mirror!',
      'Excuse me. Not sorry.',
    ],
    passed: [
      'Hey! I was using that snow!',
      'Moose remembers this.',
      'Lucky line.',
      'Moose lets you have that one.',
      'Rude. Fast, but rude.',
    ],
    kicked: [
      'OW! My good leg!',
      'Not the antlers!',
      'Moose felt that!',
      'You kick like a snowflake.',
    ],
    avalanche: ['That was NOT me!', 'Who sneezed?!', 'Moose runs now!', 'The mountain is angry!'],
    youFell: [
      'Haha! Snow angel!',
      'Nice nap?',
      'Moose saw that. Everyone saw that.',
      'Get up, little skier!',
    ],
    bridge: ['Is this thing rated for moose?', 'Do not bounce. Please do not bounce.'],
    chat: [
      'Nice day for it.',
      'You hear that wind? Moose hears it.',
      'Moose could do this all day.',
      'Keep up, keep up.',
    ],
    draft: [
      'Hiding behind Moose? Smart.',
      'Moose is a very good windbreak.',
      'I feel you breathing back there.',
    ],
    final: ['Line is right there!', 'All of Moose! Now!', 'Moose smells the finish!'],
    trick: ['Okay. That was big.', 'Show-off!', 'Moose would give that a seven.'],
    sleigh: [
      'A sleigh?! Moose wants a turn.',
      'Reindeer? Moose is not jealous.',
      'Who gave you reindeer?',
    ],
  },
  Yuki: {
    start: [
      'Watch and learn.',
      'Try to keep up. Or do not.',
      'I will see you at the bottom.',
      'Do not make this boring.',
    ],
    passing: [
      'Too easy.',
      'Say hi to my skis.',
      'You blinked.',
      'Left you a gap. Never mind.',
      'Bye!',
    ],
    passed: [
      'Enjoy it while it lasts.',
      'I let you.',
      'Cute.',
      'Oh, you are trying now?',
      'Fine. Game on.',
    ],
    kicked: ['Rude!', 'My hair!', 'That is going in my diary.', 'Touch me again and see.'],
    avalanche: ['Finally, some snow.', 'Run now. Pose later.', 'This is fine. I am fine.'],
    youFell: [
      'Zero out of ten.',
      'I felt that from here.',
      'Want me to film the next one?',
      'Gravity wins again.',
    ],
    bridge: ['Do not look down.', 'Pretty view. Shame about you.'],
    chat: [
      'Your line is messy.',
      'Lean more. No, more.',
      'Nice jacket. Slow, though.',
      'I could do this backwards.',
    ],
    draft: ['Get your own air.', 'Stop stealing my wind.', 'Personal space, please.'],
    final: ['Now I go.', 'This is the fun part.', 'Watch the finish. Watch me.'],
    trick: [
      'Okay, that was clean.',
      'Not bad. Not mine, but not bad.',
      'Do it twice and I will clap.',
    ],
    sleigh: ['You brought pets?', 'A sleigh. How festive.', 'The reindeer are faster than you.'],
  },
  Bjorn: {
    start: [
      'Sledge goes brrr.',
      'Brakes? What brakes?',
      'I waxed it with butter.',
      'Nobody steer into me. I cannot steer.',
    ],
    passing: [
      'CANNOT STOP!',
      'Coming through, sorry, not sorry!',
      'Sledge power!',
      'Out of the way, out of the way!',
    ],
    passed: [
      'Come back here!',
      'I will find you.',
      'My sledge is faster downhill!',
      'This is personal now.',
      'I never forget a jacket.',
    ],
    kicked: [
      'You will pay for that!',
      'That is a paddling.',
      'My sledge! My beautiful sledge!',
      'Grudge. Started. Now.',
    ],
    avalanche: ['FASTER! FASTER!', 'Oh no no no no.', 'I KNEW this would happen!'],
    youFell: ['Finally. Justice.', 'Stay down there!', 'That is for earlier!'],
    bridge: ['Why is it creaking?', 'Hold on, little sledge.'],
    chat: [
      'My hands are frozen to this thing.',
      'I can see my house from here.',
      'Is it always this fast?',
      'Wheee. I mean. Focus.',
    ],
    draft: ['Stop riding my tail!', 'I can hear you back there!', 'Get off my sledge track!'],
    final: ['Downhill! My favourite!', 'Nearly there, nearly there!', 'All in, sledge! ALL IN!'],
    trick: ['How are you even alive?', 'Do that again and I quit.', 'Big air! I hate it!'],
    sleigh: [
      'A sleigh?! That is cheating!',
      'Reindeer do not count as brakes!',
      'Fine. Sledge versus sleigh.',
    ],
  },
};

/** What each rival says on each mountain, at the start and while riding along. Endless runs get the general lines. */
const ON: Record<string, Partial<Record<string, Partial<Lines>>>> = {
  'first-light': {
    Moose: {
      start: ['First Light. Easy morning for Moose.'],
      chat: ['Big jumps ahead. Moose loves big jumps.', 'Something is waiting down there.'],
    },
    Yuki: {
      start: ['First run of the day. Try not to cry.'],
      chat: ['Hold your line off the kickers.', 'Wait for the surprise. You will scream.'],
    },
    Bjorn: {
      start: ['Jumps? On a sledge? Sure. Fine.'],
      chat: ['Every jump, I see my life.', 'What is the big surprise? Tell me!'],
    },
  },
  timberline: {
    Moose: {
      start: ['Moose takes the cable car. Kidding.'],
      chat: ['Over the trees or under? Moose goes through.', 'Mind the pylons.'],
    },
    Yuki: {
      start: ['Over, under, or embarrassed?'],
      chat: ['The high line is faster. If you are brave.', 'Trees are not soft, by the way.'],
    },
    Bjorn: {
      start: ['The trees hate me here.'],
      chat: ['I hit that pine last year. It hit back.', 'Who builds a cable car over a race?'],
    },
  },
  'polar-night': {
    Moose: {
      start: ['Ice! Moose has hooves for this.'],
      chat: ['Look up. Pretty lights.', 'Slippy. Very slippy.'],
    },
    Yuki: {
      start: ['Ice and lights. My kind of night.'],
      chat: ['Gentle on the edges. Gentle!', 'The lights are nice. Eyes on the ice.'],
    },
    Bjorn: {
      start: ['Ice. Great. Love ice.'],
      chat: ['I cannot feel my face.', 'Is the sky supposed to be green?'],
    },
  },
  'deep-blue': {
    Moose: {
      start: ['Canyons. Moose fits. Probably.'],
      chat: ['Do not fall in the blue cracks.', 'Echo! Echo!'],
    },
    Yuki: {
      start: ['Crevasses eat slow people.'],
      chat: ['Jump the cracks. Do not think, jump.', 'The canyon walls are closer than they look.'],
    },
    Bjorn: {
      start: ['How deep is Deep Blue? Do not tell me.'],
      chat: ['I heard something fall down there.', 'Narrow! Narrow! NARROW!'],
    },
  },
  'ember-descent': {
    Moose: {
      start: ['High bridges. Moose is brave. Mostly.'],
      chat: ['Long way down. Moose is not looking.', 'Warm in here. Why is it warm?'],
    },
    Yuki: {
      start: ['No mercy here. Good.'],
      chat: ['Bridges are for people who cannot fly.', 'The drop ahead is huge. Commit.'],
    },
    Bjorn: {
      start: ['Ember Descent. Even the name burns.'],
      chat: ['Why are the bridges so thin?', 'I left my stomach at the top.'],
    },
  },
  'the-collapse': {
    Moose: {
      start: ['Everything at once? Moose is ready.'],
      chat: ['Was that the mountain moving?', 'Everything is falling. Moose is not.'],
    },
    Yuki: {
      start: ['The Collapse. Finally, a real race.'],
      chat: ['Keep moving. It all comes down behind us.', 'Chaos suits me.'],
    },
    Bjorn: {
      start: ['Who named this The Collapse?!'],
      chat: ['Everything is shaking. Is that me?', 'I want my mum.'],
    },
  },
  'glass-serpent': {
    Moose: {
      start: ['Hairpins. Moose turns like a boat.'],
      chat: ['Brake early, little one.', 'Moose went off the edge here once.'],
    },
    Yuki: {
      start: ['Brake or fly off. I fly.'],
      chat: ['Hairpin. Brake. Now. Too late.', 'The ice shines like glass. So pretty. So rude.'],
    },
    Bjorn: {
      start: ['Hairpins on ice on a sledge. Wonderful.'],
      chat: ['Left! No, right! No!', 'This snake wants me dead.'],
    },
  },
  'eagles-nest': {
    Moose: {
      start: ['From the very top. Moose likes the top.'],
      chat: ['The eagles are watching.', 'Straight down! Moose goes straight down!'],
    },
    Yuki: {
      start: ['Summit to the bottom. No stops.'],
      chat: ['Longest run there is. Pace yourself. Or not.', 'Do not look the eagles in the eye.'],
    },
    Bjorn: {
      start: ["Eagle's Nest. I hate heights."],
      chat: ['My ears just popped.', 'How much further? HOW MUCH?'],
    },
  },
  'eagle-chase': {
    Moose: {
      start: ['Big bird hunting today.'],
      chat: ['Carve away when it dives!', 'Moose is too big to carry. Hopefully.'],
    },
    Yuki: {
      start: ['The eagle wants you. Not me.'],
      chat: ['Turn hard when its shadow drops!', 'It likes slow riders.'],
    },
    Bjorn: {
      start: ['No birds. Please, no birds.'],
      chat: ['Is it still behind us?', 'It looked at me! It looked at me!'],
    },
  },
  daily: {
    Moose: {
      start: ['New mountain today. Moose likes new.'],
      chat: ['Moose has never seen this bit.'],
    },
    Yuki: {
      start: ['Same course for everyone. No excuses.'],
      chat: ['Today you get a fair fight. Lucky you.'],
    },
    Bjorn: {
      start: ['A new course? I have not even crashed on it yet.'],
      chat: ['Where does this go? Anyone?'],
    },
  },
};

/** Their voices, for the little burble you hear when they talk. */
export const VOICES: Record<string, { pitch: number; rate: number; wave: OscillatorType }> = {
  Moose: { pitch: 118, rate: 7.5, wave: 'sawtooth' },
  Yuki: { pitch: 390, rate: 12, wave: 'triangle' },
  Bjorn: { pitch: 205, rate: 10, wave: 'square' },
};

let mountain: string | null = null;
/** Lines already said this race, so nobody repeats themselves until they have to. */
const said = new Map<string, Set<string>>();

/** A new race on `track` (a track id, 'daily', or null for endless): everyone has a fresh mouthful again. */
export function newRace(track: string | null): void {
  mountain = track;
  said.clear();
}

/** A line for the moment, never one already said this race if there is another to say. Null for anybody who is a real person. */
export function lineFor(name: string, moment: Moment): string | null {
  const own = LINES[name]?.[moment];
  if (!own) return null;
  const local = (mountain && ON[mountain]?.[name]?.[moment]) || [];
  const used = said.get(name) ?? new Set<string>();
  said.set(name, used);
  const fresh = (pool: string[]) => pool.filter((l) => !used.has(l));
  const pick = (pool: string[]) => pool[Math.floor(Math.random() * pool.length)]!;
  const localFresh = fresh(local);
  let line: string;
  // Lines about this mountain come up first, so each race sounds like where you are.
  if (localFresh.length && (moment === 'start' || Math.random() < 0.6)) line = pick(localFresh);
  else {
    const all = fresh(own).concat(localFresh);
    if (all.length) line = pick(all);
    else {
      // Run dry: start the bag over for this moment.
      for (const l of [...own, ...local]) used.delete(l);
      line = pick([...own, ...local]);
    }
  }
  used.add(line);
  return line;
}
