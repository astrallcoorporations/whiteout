export type Ride = 'skis' | 'sledge' | 'sleigh';

/** Earned with stars: three for a win, two for second, one for third. */
export const OUTFITS: (Outfit & { name: string; stars: number })[] = [
  { name: 'Racer', stars: 0, jacket: 0xe3273a, trim: 0x18a6e8, trousers: 0x1c2f66 },
  { name: 'Glacier', stars: 2, jacket: 0x2f8fe8, trim: 0xf2f6ff, trousers: 0x16305c },
  { name: 'Pine', stars: 5, jacket: 0x1f9d57, trim: 0xffd23f, trousers: 0x18352a },
  { name: 'Blaze', stars: 8, jacket: 0xff7a1a, trim: 0x2a2a33, trousers: 0x2a2a33 },
  { name: 'Violet', stars: 12, jacket: 0x7d3cf0, trim: 0x3dffd0, trousers: 0x241a45 },
  { name: 'Phantom', stars: 16, jacket: 0x23262f, trim: 0xff2f4f, trousers: 0x101218 },
  { name: 'Champion', stars: 21, jacket: 0xf2b705, trim: 0xffffff, trousers: 0x5c3d00 },
];

/** Jacket designs. The numbers are what the shader draws. */
export const JACKETS: { name: string; stars: number }[] = [
  { name: 'Plain', stars: 0 },
  { name: 'Stripes', stars: 1 },
  { name: 'Chevron', stars: 3 },
  { name: 'Camo', stars: 6 },
  { name: 'Split', stars: 10 },
];

/** One number for everything somebody is wearing, to send to the others in a race. */
export const packLook = (outfit: number, jacket: number, hat: number) => outfit + jacket * 10 + hat * 100;
export const unpackLook = (look: number): Outfit => ({ ...(OUTFITS[look % 10] ?? OUTFITS[0]!), pattern: Math.floor(look / 10) % 10, hat: Math.floor(look / 100) % 10 });

export interface Outfit {
  pattern?: number;
  hat?: number;
  jacket: number;
  trim: number; // helmet, skis, pole grips
  trousers: number;
}
