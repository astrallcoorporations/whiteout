export type Moment = 'start' | 'passing' | 'passed' | 'kicked' | 'avalanche' | 'youFell' | 'bridge';

/** What each rival has to say for themselves. */
const LINES: Record<string, Record<Moment, string[]>> = {
  Moose: {
    start: ['Moose first. Always.', 'Out of my lane.'],
    passing: ['Beep beep!', 'Move, small one.', 'Wide load coming through!'],
    passed: ['Hey! I was using that snow!', 'Moose remembers this.'],
    kicked: ['OW! My good leg!', 'Not the antlers!'],
    avalanche: ['That was NOT me!', 'Who sneezed?!'],
    youFell: ['Haha! Snow angel!', 'Nice nap?'],
    bridge: ['Is this thing rated for moose?'],
  },
  Yuki: {
    start: ['Watch and learn.', 'Try to keep up. Or do not.'],
    passing: ['Too easy.', 'Say hi to my skis.', 'You blinked.'],
    passed: ['Enjoy it while it lasts.', 'I let you.'],
    kicked: ['Rude!', 'My hair!'],
    avalanche: ['Finally, some snow.', 'Run now. Pose later.'],
    youFell: ['Zero out of ten.', 'I felt that from here.'],
    bridge: ['Do not look down.'],
  },
  Bjorn: {
    start: ['Sledge goes brrr.', 'Brakes? What brakes?'],
    passing: ['CANNOT STOP!', 'Coming through, sorry, not sorry!'],
    passed: ['Come back here!', 'I will find you.'],
    kicked: ['You will pay for that!', 'That is a paddling.'],
    avalanche: ['FASTER! FASTER!', 'Oh no no no no.'],
    youFell: ['Finally. Justice.', 'Stay down there!'],
    bridge: ['Why is it creaking?'],
  },
};

const last = new Map<string, string>();

/** A line for the moment, never the same one twice running. Null for anybody who is a real person. */
export function lineFor(name: string, moment: Moment): string | null {
  const lines = LINES[name]?.[moment];
  if (!lines) return null;
  const fresh = lines.filter((l) => l !== last.get(name));
  const line = (fresh.length ? fresh : lines)[Math.floor(Math.random() * (fresh.length || lines.length))]!;
  last.set(name, line);
  return line;
}
