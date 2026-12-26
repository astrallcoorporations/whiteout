/**
 * The loading screen in index.html has to be on the glass before anything heavy starts: starting the game keeps the
 * browser too busy to draw, and until its first picture a page is plain white.
 */
const drawn = new Promise<void>((done) => {
  requestAnimationFrame(() => requestAnimationFrame(() => done()));
  // A tab in the background never draws. It still has to load.
  setTimeout(done, document.hidden ? 0 : 2500);
});

void drawn.then(() => import('./start')).catch((error: unknown) => console.error('[Talonfall] The game did not start', error));

export {};
