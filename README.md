# Talonfall

A 3D downhill racer that runs in the browser. Ski or sledge down eight mountains against three rivals, or against friends online, while an avalanche chases you and an eagle hunts overhead.

Made for the RUN.world **Snow Surprise** jam. The published version is still called **Whiteout**: [play it here](https://w.run/noblestork604/whiteout). Talonfall is the next version and shares its game ID, so publishing it replaces Whiteout.

- [Run it](#run-it)
- [Controls](#controls)
- [What is in the game](#what-is-in-the-game)
- [How it works](#how-it-works)
- [Performance and browsers](#performance-and-browsers)
- [Status](#status)
- [Direction](#direction)
- [Roadmap](#roadmap)

## Run it

```bash
npm install
npm run dev
```

| Task | Command |
|---|---|
| Type check and build | `npm run build` |
| Build without RUN's shared libraries (other hosts, Android) | `npm run build:bundled` |
| Repack the open mountain (`alpine.stow`) | `node tools/bake/pack.mjs` |
| Repack `default` or `skier` | `npx @series-inc/stowkit-cli build`, in a copy of the project whose `assets/` holds only that pack's files. Run here it would pull every mountain asset into `default`. |
| Check it is fit for RUN | `rundot predeploy` |
| Put it on RUN behind a private link | `rundot deploy` |
| Publish to RUN | `rundot deploy --public` |

Pushing to `main` also deploys to Vercel. Online races work on RUN, and on your own machine: with `npm run dev` running, open the game in two tabs and each one plays as its own person.

Leaderboards (`rundot/leaderboard.config.json`) and the community page for player-made maps (`rundot/ugc.config.json`) only exist on RUN after the next `rundot deploy`. On your own machine the community page runs on a stand-in, `src/community.dev.ts`, which stays out of the build.

**Race every track with bots.** This prints times, places and falls for five skill levels:

```bash
npx esbuild scripts/playtest.ts --bundle --platform=node --outfile=node_modules/.tmp/playtest.cjs
node node_modules/.tmp/playtest.cjs races
```

`scripts/steer-test.ts` runs the same way and measures how well somebody on a keyboard can hold a line, turning and drifting.

Add a track id, such as `ember-descent`, to run just one. Set `WHY=1` to list what players crash on.

Open the game with `?test` in the address to get `window.__snow`, the running game, for scripted checks.

## Controls

In a race:

Every key can be changed in Settings. Touch and controllers work too.

| Key | Does |
|---|---|
| A / D | Steer |
| W | Push with the poles. Hold to tuck, or to front flip in the air |
| S or Shift | Slow down. Hold it in a turn to drift, let go to shoot out. S backflips in the air |
| Space | Jump. Again in the air for a rocket |
| C | Hold to ski on one ski |
| Q / E | Kick. Hold to pull a rival off. Spin in the air |
| G / X | Ski grab / special trick |
| Z | Dive: smash through ice |
| R | Adrenaline when the bar is full. Rewind after a crash |
| F | Focus: slows time |
| B / V | Look back / switch camera |
| M / H / Esc | Mute / hide the HUD / pause |

On the open mountain A, D, W, S, Space, Q, E and V do the same, except that V moves the camera closer or further. Shift is the boost, F looks back, Tab swaps skis for the sledge, and R starts again.

## What is in the game

| Track | Length | Known for |
|---|---|---|
| First Light | 1.5 km | Big jumps and one big surprise |
| Timberline | 1.9 km | Bridge, plunge or cable car |
| Polar Night | 2.1 km | Sheet ice under the northern lights |
| Deep Blue | 2.3 km | Canyons and crevasses |
| Ember Descent | 2.6 km | High bridges and long drops |
| The Collapse | 3.1 km | Everything at once |
| Glass Serpent | 2.8 km | Hairpins on ice |
| Eagle's Nest | 3.4 km | From the summit, straight down |

**Other events**
- **Daily:** one new track a day for everyone, with a leaderboard and a streak.
- **Glide:** off the edge and through the rings.
- **Eagle Chase:** it hunts you all the way down.
- **Endless:** outrun the avalanche for as long as you can.

**Rides:** skis, a sledge, and a reindeer sleigh that opens after three wins.

## How it works

### Tech

| Part | What | Where |
|---|---|---|
| 3D | three.js 0.170, no game engine | `src/GameScene.ts` |
| Physics | Custom, 120 steps a second | `src/SkiPhysics.ts` |
| Menus and HUD | React 18. It never touches the 3D scene | `src/App.tsx`, `src/ui/` |
| Build | Vite 6, TypeScript | `vite.config.ts` |
| Platform | RUN SDK: saves, leaderboards, online rooms | `rundot/` |
| Art | StowKit packs: the skier first (1.2 MB), then the rest (3.3 MB) | `src/loadStowKitPack.ts` |

### Where things are

| File | Holds |
|---|---|
| `src/GameScene.ts` | Input, camera, race rules, crashes, lighting. The biggest file, and due to be split up |
| `src/SkiPhysics.ts` | All movement. No graphics, so bots can test it |
| `src/terrain.ts` | The shape of the mountain, as pure maths |
| `src/tracks.ts` | The courses, daily track and unlocks |
| `src/setPieces.ts` | Places the eagle's chasms and the boss jump |
| `src/World.ts`, `src/world/` | Ground, snow, sky and scenery |
| `src/Skier.ts`, `src/SkierSkin.ts`, `src/RiderAnim.ts` | The rider's pose, model and acting |
| `src/Ski.ts`, `src/Sled.ts`, `src/Sleigh.ts`, `src/Reindeer.ts` | The rides |
| `src/Rival.ts`, `src/bot.ts` | Computer racers |
| `src/Avalanche.ts`, `src/AvalancheView.ts` | The slide, and how it looks |
| `src/Eagle.ts`, `src/EagleChase.ts`, `src/TalonRun.ts` | The eagle, its chase, and its lifts over chasms |
| `src/Rewind.ts` | Going back after a crash |
| `src/Effects.ts`, `src/Post.ts` | Powder, falling snow, and screen effects |
| `src/SkiAudio.ts` | Synthesised effects and recorded music |
| `src/rooms/`, `src/Online.ts`, `src/Friends.ts` | Online races, parties and friends |
| `src/ui/` | Menus and HUD. `layout.css` loads last and keeps the home screen buttons on screen |

### Terrain

- The mountain is a formula. Every point is measured from the centre line of the run (`trackCenter` and `snowHeight` in `terrain.ts`).
- The ground is a strip 168 m wide, built in 60 m pieces up to 480 m ahead. New scenery is built one piece per frame, so it does not stutter.
- Riders are stopped about 32 m from the centre, further out where the course widens.
- The far mountains are a ring 540 to 835 m away that moves with the camera.

### Riding

- **Skis** carve. The turn comes from the lean, and the ski's curve limits how tight it gets, so going faster means turning wider.
- **The sledge** has its own rules. Weight shift bends the runners, a held turn digs a heel in, and on ice the tail slides.
- **Snow** is groomed, powder or ice, and each one grips and drags differently.
- **Spins** keep their momentum: slow stretched out, fast tucked in.
- **Not realistic on purpose:** gravity is 24 instead of 9.8, and the legs are pulled toward the snow so that bumps do not launch you.

### Camera and look

- The chase camera widens with speed, lags behind bursts of acceleration, and shakes with the snow. There is also first person with mouse look.
- One sun with shadows, sky light and fog, in three moods: clear day, northern lights and golden hour (`zones.ts`).
- The snow has ski tracks, points of sparkle, blue shade and light through the surface (`snowMaterial` in `World.ts`).

## Performance and browsers

Measured on a laptop with AMD integrated graphics, at 1600×900:

| | Before the speed pass | After |
|---|---|---|
| Worst stutter | 64 ms | 16 ms |
| Drawing a frame | about 23 ms | about 19 ms |

60 fps needs less than 16.7 ms, so the game lowers its own resolution to keep up. Shadows and the skier models cost the most.

- Needs WebGL 2.
- Android gets no shadow maps, because they can crash the graphics there.
- Not tested yet: real phones, iPhone and Safari.

## Status

**Works**
- All eight tracks can be finished, on skis and on the sledge (bot tested).
- The home, wardrobe, settings, pause and results screens fit 17 window sizes, from small phones to desktop.
- Today's daily track, Glide, Eagle Chase and the sleigh.

**Unfinished**
- Online races work between two tabs on one machine: lobby, room code, race and podium. They have not been tried between two real accounts.
- The open mountain (Free Ride, Freestyle, Endless) is for one player. Online is races only.
- Near-miss refills, the boss jump and the T-A-L-O-N letters need a person to try them.
- Nobody has checked the sound by ear.

**Known problems**
- Large flat orange arrows lie on the snow, and some float in the air (The Collapse).
- Beginners fall four to nine times on the harder tracks.
- Blur, streaks and a wide view pile up at speed and smear the edges of the picture.
- Too many systems ask for attention at once.
- Vercel and Android builds cannot race online. They send players to RUN.

## Direction

The goal is the feeling of Ubisoft's *Steep* (2016): real mountain scale, calm air, satisfying downhill physics, and two rides that feel nothing alike.

**What stands in the way**
1. **No freedom.** The run is a corridor. Steep lets you point anywhere and go.
2. **False scale.** The far mountains follow you, so you never reach them.
3. **No calm.** Something happens every few seconds.
4. **Mixed art.** A detailed skier among boxy props.
5. **Effects instead of speed.** Blur hides the ground that should show how fast you are going.

| Keep | Improve | Replace | Rebuild |
|---|---|---|---|
| Ski and sledge physics | Camera, with less blur | Rock towers and boxy props | Terrain, for free roam |
| Snow shader | Cliffs and trees | Orange arrows | `GameScene.ts`, split up |
| Avalanche and eagle | Rivals, who are pushed to match a target time | Mountains that follow you | |
| Tracks, online play and saves | HUD, with fewer systems | | |

## Roadmap

**Before the jam closes** (January 11, noon PT)

- [ ] Declutter: less blur, fewer streaks, no floor arrows, half the HUD
- [ ] Scale: far mountains that stay put, and a wider run
- [ ] Art: cliffs, trees and props
- [ ] Feel: quieter camera, wind, calm stretches, and a heavier, wilder sledge
- [ ] Test on a real phone, and with two real players online
- [ ] Publish. After that, bug fixes only

**Stretch goal:** Free Ride, one wide mountain with no clock, no rivals and no walls. It is built apart from the races, so it can be dropped if it is not good enough.

**After the jam**

- [ ] A height-map mountain with several ways down. Terrain, physics, bots, races and online play all rely on the one centre line today, so this is a rebuild
- [ ] Split up `GameScene.ts`

## License

See [LICENSE.txt](LICENSE.txt).
