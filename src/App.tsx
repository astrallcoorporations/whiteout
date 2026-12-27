import { useCallback, useRef, useState, type CSSProperties } from 'react';
import '@fontsource/dinish/latin-300.css';
import '@fontsource/dinish/latin-400.css';
import '@fontsource/dinish/latin-500.css';
import '@fontsource/dinish/latin-600.css';
import '@fontsource/dinish/latin-700.css';
// Before the screens, whose own styles build on these.
import './style.css';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { CHALLENGES, FRESH_PROGRESS, type AlpineApi, type AlpineMode, type AlpineResult, type AlpineState, type MenuView, type Progress, type Quality, type StartOptions } from './alpine/types';
import { bootTo } from './boot';
import { medalTimesOf, type CustomMap } from './alpine/custom';
import { challengeInAddress, mapInAddress, readChallenge, shareMap, type Challenge } from './challenge';
import type { Posted } from './community';
import type { DailyState } from './daily';
import { sentToRun, type FriendList, type Ping } from './Friends';
import { GameScene } from './GameScene';
import type { GameState, Mode, Rating, RunResult } from './GameEvents';
import type { DailyJobs, JobNews } from './jobs';
import { DEFAULT_CONTROLS, type Controls } from './keys';
import { OUTFITS, type Ride } from './models';
import type { Lobby } from './Online';
import { loadName, saveName, suggestName } from './player';
import { rankRun, readBoard, type Ranking } from './ranking';
import { RIVALS } from './Rival';
import { Peak } from './ui/Wordmark';
import { askForLike } from './likes';
import { note, nowOn, reached } from './stats';
import { TODAY, TRACKS, newDay, nextTrack, racesWon, sleighOpen, starsOf, trackById, type Career } from './tracks';
import { AlpineHud, PerfReadout } from './ui/alpine/AlpineHud';
import { AlpineHudView, factsOf } from './ui/alpine/AlpineHudView';
import { loadAlpine } from './ui/alpine/load';
import { startFocus } from './ui/focus';
import { HudView } from './ui/HudView';
import { LobbyScreen } from './ui/LobbyScreen';
import { MakerScreen } from './ui/Maker';
import { HexRecPill } from './ui/Medals';
import { CommunityPage, NewMapPage, placeOf } from './ui/menu/Community';
import { CustomisePage } from './ui/menu/Customise';
import { Menu, sectionOf, type Page } from './ui/menu/Menu';
import { MultiplayerPage } from './ui/menu/Multiplayer';
import { PlayPage } from './ui/menu/Play';
import { ProgressionPage } from './ui/menu/Progression';
import { RacingPage } from './ui/menu/Racing';
import { ChallengesPage, EndlessPage, RegionPage, type EndlessKind } from './ui/menu/Ride';
import { SettingsPage } from './ui/menu/SettingsPage';
import {
  DEFAULT_MOUNTAIN, DEFAULT_SOUND, defaultMode, saveClean, saveControls, saveGraphics, saveMode, saveMountain, saveOutfit, saveRide, saveSound, saveWardrobe,
  savedClean, savedControls, savedGraphics, savedMode, savedMountain, savedOutfit, savedRide, savedSound, savedWardrobe, type MountainPrefs, type Wardrobe,
} from './ui/mode';
import { NameScreen } from './ui/NameScreen';
import { RaceHud } from './ui/RaceHud';
import { AlpineOverScreen, GameOverScreen, MapOverScreen, PauseScreen, RaceOverScreen } from './ui/Screens';
import type { Sound } from './ui/Settings';
import { useShelf, type Draft } from './ui/shelf';
import { Toast } from './ui/Toast';
import { Wipeout } from './ui/alpine/Wipeout';

/** Two games share the screen: the open mountain, which is also what the menus stand in front of, and the races. */
type Stage = 'alpine' | 'race';

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const MODES: Record<AlpineMode, string> = { freeride: 'Free Ride', freestyle: 'Freestyle', challenge: 'Challenge', endless: 'Endless', custom: 'Custom map' };
/** How long the screen stays dark between the two games: long enough to line one up and draw it once. */
const CUT = 260;

/** Where the backdrop looks behind each page. */
const viewOf = (page: Page): MenuView =>
  page === 'freeride' || page === 'freestyle' || page === 'challenges' || page === 'endless' || page === 'community' || page === 'newmap' ? 'mountain' : (sectionOf(page) as MenuView);

/** Only one game may draw, listen and make noise at a time. */
const wake = (game: GameScene | null, on: boolean) => (game as unknown as { setActive?: (on: boolean) => void } | null)?.setActive?.(on);

function App() {
  const gameRef = useRef<GameScene | null>(null);
  const viewRef = useRef<HudView | null>(null);
  const alpineRef = useRef<AlpineApi | null>(null);
  const rideViewRef = useRef<AlpineHudView | null>(null);

  const [stage, setStage] = useState<Stage>('alpine');
  const stageRef = useRef<Stage>('alpine');
  const [veil, setVeil] = useState(false);
  const cutting = useRef(0);
  /** Which turn of the dark this is, so one that was overtaken does not switch the light on. */
  const dark = useRef(0);
  const [blink, setBlink] = useState(0);

  // --- The menus ---
  const [page, setPage] = useState<Page>('play');
  /** The card you last went through, so coming back lands on it. */
  const [from, setFrom] = useState<Page>('freeride');
  const [mode, setMode] = useState<Mode>(defaultMode);
  const firstMode = useRef(mode);
  const [name, setName] = useState<string | null | undefined>(undefined);
  /** The name picker is open to change the name you have. */
  const [renaming, setRenaming] = useState(false);
  const [ping, setPing] = useState<(Ping & { id: number }) | null>(null);

  // --- The open mountain ---
  const [alpine, setAlpine] = useState<AlpineApi | null>(null);
  const [alpineState, setAlpineState] = useState<AlpineState>('off');
  const [progress, setProgress] = useState<Progress>(FRESH_PROGRESS);
  const [alpineResult, setAlpineResult] = useState<AlpineResult | null>(null);
  const [alpineRanking, setAlpineRanking] = useState<Ranking | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [prefs, setPrefs] = useState<MountainPrefs>(DEFAULT_MOUNTAIN);
  const prefsRef = useRef(prefs);
  const [challenge, setChallenge] = useState(CHALLENGES[0]!.id);
  const [endless, setEndless] = useState<EndlessKind>('mountain');
  /** The run on the mountain now, and its number: a new one brings the key hints back. */
  const [run, setRun] = useState<{ n: number; options: StartOptions } | null>(null);
  const shelf = useShelf();
  /** Whose map you are on. None while trying out your own. */
  const [onMap, setOnMap] = useState<Posted | null>(null);
  /** Dark until the mountain has been rebuilt for a map. */
  const waiting = useRef(false);

  // --- The races ---
  const [gameState, setGameState] = useState<GameState>('loading');
  const [rating, setRating] = useState<(Rating & { id: number }) | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [career, setCareer] = useState<Career>({ results: {} });
  const careerRef = useRef(career);
  const [selected, setSelected] = useState(TRACKS[0]!.id);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const lastState = useRef<GameState>('loading');
  const [ride, setRide] = useState<Ride>('skis');
  const rideRef = useRef<Ride>('skis');
  /** The saved career has arrived, so a locked ride can be told from one still loading. */
  const careerKnown = useRef(false);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [online, setOnline] = useState(false);
  const [friends, setFriends] = useState<FriendList>({ code: '', friends: [], asks: [], note: '' });
  const [jobs, setJobs] = useState<DailyJobs | null>(null);
  /** Jobs the last run on the mountain finished, for its result screen. */
  const [jobNews, setJobNews] = useState<JobNews[]>([]);
  /** Days away before this visit, once the jobs have loaded. */
  const [away, setAway] = useState(0);
  /** The friend whose ghost you are racing from their link. */
  const [rival, setRival] = useState<GameScene['challenger']>(null);
  /** Racing the Hex record run's ghost where you have gold. */
  const [hexOn, setHexOn] = useState(false);
  const [daily, setDaily] = useState<DailyState | null>(null);
  const [todayBoard, setTodayBoard] = useState<Ranking | null>(null);
  const [outrunBoard, setOutrunBoard] = useState<Ranking | null>(null);
  /** Today's board has answered, or failed to. */
  const [boardReady, setBoardReady] = useState(false);

  // --- What you wear and how it sounds, the same in both games ---
  const [sound, setSound] = useState<Sound>(DEFAULT_SOUND);
  const soundRef = useRef(sound);
  const [outfit, setOutfit] = useState(0);
  const [wardrobe, setWardrobe] = useState<Wardrobe>({ jacket: 0, hat: 0 });
  const worn = useRef<Wardrobe & { outfit: number }>({ outfit: 0, jacket: 0, hat: 0 });
  /** Nothing over the picture, for recording clips. */
  const [clean, setClean] = useState(false);
  const [graphics, setGraphics] = useState(0);
  const [controls, setControls] = useState<Controls>(DEFAULT_CONTROLS);

  const dress = useCallback(() => {
    const { outfit, jacket, hat, trousers } = worn.current;
    const kit = { ...OUTFITS[outfit]!, trousers: (OUTFITS[trousers ?? outfit] ?? OUTFITS[outfit]!).trousers, pattern: jacket, hat };
    gameRef.current?.setOutfit(kit);
    alpineRef.current?.wear(kit);
  }, []);
  const hear = useCallback((s: Sound) => {
    soundRef.current = s;
    const game = gameRef.current;
    game?.setSound(s.music, s.effects);
    game?.setShake(s.shake ?? 1);
    game?.setChatter(s.chatter ?? 'voice');
    alpineRef.current?.setSound(s.music, s.effects);
    alpineRef.current?.setShake(s.shake ?? 1);
  }, []);

  const mountHud = useCallback((root: HTMLDivElement | null) => {
    if (root) viewRef.current = new HudView(root);
  }, []);
  const mountRide = useCallback((root: HTMLDivElement | null) => {
    rideViewRef.current?.dispose();
    rideViewRef.current = root ? new AlpineHudView(root) : null;
  }, []);

  /** The open mountain, in its own chunk. The menus wait for it: it is what they stand in front of. */
  const mountAlpine = useCallback((container: HTMLDivElement | null) => {
    if (!container || alpineRef.current || container.dataset['asked']) return;
    container.dataset['asked'] = '';
    startFocus();
    bootTo(0.35);
    void loadAlpine(container).then(
      (api) => {
        alpineRef.current = api;
        setAlpine(api);
        setProgress(api.progress);
        setAlpineState(api.state);
        api.on('load', (share) => bootTo(0.35 + share * 0.6));
        api.on('progress', setProgress);
        api.on('result', (r) => {
          setAlpineResult(r);
          setAlpineRanking(null);
          // Today's jobs count on the mountain too. What this run finished goes on its result screen.
          setJobNews([]);
          gameRef.current?.jobs.mountain(r);
          reached('finished_run');
          note('run_ended', { course: `mountain_${r.mode}`, score: Math.round(r.points), distance: Math.round(r.distance), reason: 'finished', time: Math.round(r.time) });
          if ((r.newBest && r.points > 0) || r.medal > 0) void askForLike(() => api.state === 'finished');
          if (r.mode === 'custom' && r.clean) riddenRef.current(r.time);
          // Challenges are for medals. Everything else has a board for the day.
          if (r.mode === 'challenge' || r.mode === 'custom') return;
          void rankRun(r.mode, r.mode === 'endless' ? r.distance : r.points, r.time).then((found) => setAlpineRanking((now) => (api.state === 'finished' ? found : now)));
        });
        api.on('saved', (ok) => setUnsaved(!ok));
        api.on('tick', (t) => rideViewRef.current?.tick(t));
        api.on('feed', (line) => rideViewRef.current?.feed(line));
        api.on('objective', (o) => rideViewRef.current?.objective(o));
        let ready = false;
        const arrived = (s: AlpineState) => {
          // An invite can open the races before the mountain has loaded. It must not wake up underneath them.
          if (s === 'menu' && stageRef.current === 'race') return api.sleep();
          setAlpineState(s);
          if (waiting.current && (s === 'making' || s === 'dropin' || s === 'menu')) {
            waiting.current = false;
            clearTimeout(cutting.current);
            cutting.current = window.setTimeout(() => setVeil(false), 160);
          }
          if (s !== 'menu') return;
          setTimeout(() => void gameRef.current?.warm(() => api.state === 'menu' && stageRef.current === 'alpine'), 1500);
          if (ready) return;
          ready = true;
          bootTo(1);
          reached('menu');
        };
        api.on('state', arrived);
        const p = prefsRef.current;
        api.setQuality(p.quality);
        api.setRide(p.ride);
        if (stageRef.current === 'alpine') api.menu('play', p.region, p.light);
        else bootTo(1);
        if (new URLSearchParams(location.search).has('test')) Object.assign(window, { __alpine: api });
        hear(soundRef.current);
        dress();
        arrived(api.state);
      },
      (error: unknown) => {
        RundotGameAPI.error('[Talonfall] The mountain did not load', error);
        // Thrown while drawing, so the error screen with its Reload button takes over.
        setStage(() => {
          throw error instanceof Error ? error : new Error('The mountain did not load');
        });
      },
    );
    // Never keep anybody waiting for paint.
    setTimeout(() => bootTo(1), 12000);
  }, []);

  const mountScene = useCallback((container: HTMLDivElement | null) => {
    if (!container || gameRef.current) return;
    // Asleep until a race: the menus belong to the mountain.
    const game = new GameScene(container, firstMode.current, false);
    gameRef.current = game;
    game.holdMenu = true;
    void savedMode().then((saved) => {
      if (!saved || game.getState() === 'playing') return;
      setMode(saved);
      game.setMode(saved);
    });
    void savedMountain().then((p) => {
      prefsRef.current = p;
      setPrefs(p);
      const api = alpineRef.current;
      api?.setQuality(p.quality);
      api?.setRide(p.ride);
      if (api?.state === 'menu') api.menu('play', p.region, p.light);
    });
    void savedSound().then((saved) => {
      setSound(saved);
      hear(saved);
    });
    void savedClean().then(setClean);
    void savedControls().then((c) => {
      setControls(c);
      game.setKeys(c.keys);
      game.leftHanded = c.left;
    });
    void savedGraphics().then((level) => {
      setGraphics(level);
      if (level) void game.loaded.then(() => game.setGraphics(level));
    });
    void savedRide().then((saved) => {
      // A sleigh saved on this device still has to be earned by this player.
      const mine = saved === 'sleigh' && careerKnown.current && !sleighOpen(careerRef.current) ? 'skis' : saved;
      rideRef.current = mine;
      setRide(mine);
      game.setRide(mine);
    });
    void Promise.all([savedOutfit(), savedWardrobe()]).then(([saved, w]) => {
      const known = OUTFITS[saved] ? saved : 0;
      setOutfit(known);
      setWardrobe(w);
      worn.current = { outfit: known, ...w };
      dress();
    });
    void loadName().then(setName);
    let id = 0;
    game.events.on('stateChange', (s) => {
      setGameState(s);
      const was = lastState.current;
      lastState.current = s;
      if (s !== 'playing') return;
      // Back to the start of the course: a blink of dark hides the jump.
      if (was !== 'paused') setBlink((n) => n + 1);
      setRating(null);
      viewRef.current?.reset();
    });
    game.events.on('rating', (r) => {
      viewRef.current?.rated();
      setRating({ ...r, id: ++id });
    });
    game.events.on('result', (r) => {
      setResult(r);
      if (r.race ? r.place <= 3 : r.isBest && r.score > 0) void askForLike(() => game.getState() === 'gameover');
    });
    game.events.on('ranking', (r) => {
      setRanking(r);
      if (r?.board === 'today') setTodayBoard(r);
      if (r?.board === 'default') setOutrunBoard(r);
    });
    game.events.on('daily', setDaily);
    game.events.on('career', (c) => {
      careerRef.current = c;
      careerKnown.current = true;
      setCareer(c);
      if (rideRef.current === 'sleigh' && !sleighOpen(c)) {
        rideRef.current = 'skis';
        setRide('skis');
        game.setRide('skis');
      }
      // A result arrives while its race is still the one on screen. Only a fresh load picks for you.
      // A friend's challenge link has already picked.
      if (lastState.current !== 'playing' && !game.challenger) setSelected(nextTrack(c).id);
    });
    game.events.on('jobs', (state) => {
      setJobs(state);
      setAway(game.jobs.away);
    });
    game.events.on('jobDone', (news) => {
      if (stageRef.current !== 'race') setJobNews((was) => [...was, news]);
    });
    game.events.on('friends', setFriends);
    game.events.on('ping', (p) => {
      // Strangers looking for a race can wait until yours is over.
      const busy = stageRef.current === 'race' ? game.getState() === 'playing' : alpineRef.current?.state === 'riding';
      if (p.kind === 'seek' && busy) return;
      setPing({ ...p, id: ++id });
    });
    game.events.on('lobby', (l) => {
      setLobby(l);
      if (l) setOnline(true);
    });
    game.events.on('clean', () =>
      setClean((on) => {
        saveClean(!on);
        return !on;
      }),
    );
    game.events.on('menu', (move) => move === 'back' && leaveRef.current());
    game.events.on('tick', (t) => viewRef.current?.update(t));
    const soon = new Promise((r) => setTimeout(r, 12000));
    void Promise.race([game.loaded, soon]).then(() => {
      game.friends.start();
      void readBoard('today').then((found) => {
        if (found) setTodayBoard(found);
        setBoardReady(true);
      });
      // Opened from a friend's invite: straight to their gate. From their challenge: straight to their ghost.
      const take = (c: Challenge | null) => {
        if (!c || !game.takeChallenge(c)) return;
        setSelected(c.run.id);
        setRival(game.challenger);
        openRef.current('racing');
      };
      RundotGameAPI.app
        .resolveLaunchIntent({ maxWaitMs: 1500 })
        .then(({ params }) => {
          const room = params?.['room'];
          const map = params?.['map'] ?? mapInAddress();
          if (map) void shelf.visit(map).then((found) => found && openRef.current('community'));
          else if (room && game.getState() === 'ready') joinRef.current(room);
          else take(readChallenge(params) ?? challengeInAddress());
        })
        .catch(() => take(challengeInAddress()));
    });
    if (new URLSearchParams(location.search).has('test')) {
      (window as unknown as { __snow: GameScene }).__snow = game;
    }
  }, []);

  // --- Moving between the two games ---------------------------------------------------------------

  /** Dark, swap what is underneath, light again. */
  const cut = (work: () => void) => {
    dark.current++;
    clearTimeout(cutting.current);
    setVeil(true);
    cutting.current = window.setTimeout(() => {
      work();
      cutting.current = window.setTimeout(() => setVeil(false), CUT);
    }, 180);
  };
  /** Dark, and light again once the mountain has changed shape underneath. */
  const rebuild = (work: () => void) => {
    dark.current++;
    clearTimeout(cutting.current);
    setVeil(true);
    waiting.current = true;
    cutting.current = window.setTimeout(() => {
      work();
      cutting.current = window.setTimeout(() => setVeil(false), 6000);
    }, 180);
  };
  const show = (next: Stage) => {
    stageRef.current = next;
    setStage(next);
  };

  /** Hand the screen to the races behind the dark. It stays dark until they can run without stopping, and then `go`. */
  const toRaces = (work: (game: GameScene) => void, go?: (game: GameScene) => void) => {
    const turn = ++dark.current;
    clearTimeout(cutting.current);
    setVeil(true);
    cutting.current = window.setTimeout(() => {
      const game = gameRef.current;
      if (!game) return setVeil(false);
      const strong = alpineRef.current?.strong ?? false;
      alpineRef.current?.sleep();
      wake(game, true);
      game.holdMenu = false;
      show('race');
      work(game);
      void game.prepare(strong, go && (() => go(game))).then(() => {
        if (turn !== dark.current || stageRef.current !== 'race') return;
        cutting.current = window.setTimeout(() => setVeil(false), CUT);
      });
    }, 180);
  };

  /** To a course, and off. Its mountain is built in the dark too: starting straight away does that before anyone looks. */
  const race = (id: string) => {
    setSelected(id);
    reached('picked_run');
    toRaces(
      (game) => {
        if (game.courseId() !== id || game.getState() !== 'ready') game.select(id);
        setRival(game.challenger);
      },
      (game) => game.play(),
    );
  };

  /** Out of the races and back to the menus, on the page you came from. */
  const leave = () => {
    const game = gameRef.current;
    if (stageRef.current !== 'race' || !game) return;
    cut(() => {
      game.leaveOnline();
      setOnline(false);
      setLobby(null);
      game.holdMenu = true;
      const last = game.courseId();
      // Midnight may have passed since the page opened: yesterday's daily track is over.
      const here = newDay() && last.startsWith('daily-') ? TODAY.id : last;
      // Back to the gate of the same course. The next one is only built once you choose to race it.
      game.select(here);
      const next = TRACKS.some((t) => t.id === here) ? nextTrack(careerRef.current).id : here;
      if (trackById(next)) setSelected(next);
      setRival(game.challenger);
      setRanking(null);
      wake(game, false);
      show('alpine');
      const p = prefsRef.current;
      alpineRef.current?.menu(viewOf(page), p.region, p.light);
    });
  };

  /** To the gate with other people. */
  const gather = (work: (game: GameScene) => void) => {
    if (sentToRun()) return;
    setPage('multiplayer');
    if (stageRef.current === 'race' && online) return void (gameRef.current && work(gameRef.current));
    toRaces((game) => {
      if (game.getState() !== 'ready') game.select(game.courseId());
      setOnline(true);
      work(game);
    });
  };
  const join = (how: string) => {
    reached('picked_run');
    note('online_joined', { how: how === 'quick' || how === 'friends' ? how : how.startsWith('@') ? 'watch' : 'code' });
    gather((game) => game.joinOnline(how));
  };

  const open = (next: Page) => {
    if (sectionOf(next) === 'play' && next !== 'play') setFrom(next);
    setPage(next);
    const p = prefsRef.current;
    alpineRef.current?.menu(viewOf(next), p.region, p.light);
    if (next === 'community') shelf.open();
    if (next === 'endless') void readBoard('default').then((found) => found && setOutrunBoard(found));
  };

  // The scene is wired up once, but these change with every draw.
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const joinRef = useRef(join);
  joinRef.current = join;
  const openRef = useRef(open);
  openRef.current = open;

  /** Drop in on the open mountain. */
  const ridePlace = (options: StartOptions) => {
    setAlpineResult(null);
    setRun((r) => ({ n: (r?.n ?? 0) + 1, options }));
    rideViewRef.current?.start(options.mode);
    alpineRef.current?.start(options);
    reached('picked_run');
    reached('riding');
    note('run_started', { mode: options.ride, course: `mountain_${options.mode}`, kind: options.mode, racers: 0 });
  };
  const drop = (mode: AlpineMode) => {
    const c = mode === 'challenge' ? CHALLENGES.find((x) => x.id === challenge) : undefined;
    // Medals only mean something if everybody rides the same mountain.
    ridePlace({ mode, region: c?.region ?? prefs.region, ride: prefs.ride, light: prefs.light, intensity: c ? 'normal' : prefs.intensity, challenge: c?.id });
  };
  const again = () => {
    setAlpineResult(null);
    setRun((r) => r && { ...r, n: r.n + 1 });
    if (run) rideViewRef.current?.start(run.options.mode);
    alpineRef.current?.restart();
  };
  const backToMenu = () => {
    setAlpineResult(null);
    alpineRef.current?.menu(viewOf(page), prefs.region, prefs.light);
  };

  // --- Maps -----------------------------------------------------------------------------------------

  const onMountain = (map: CustomMap, mapId?: string): StartOptions => ({ mode: 'custom', region: placeOf(map).id, ride: prefs.ride, light: map.light, intensity: 'normal', map, mapId });
  const build = (map: CustomMap) => {
    setAlpineResult(null);
    rebuild(() => alpineRef.current?.make(map));
  };
  const newMap = (region: StartOptions['region'], light: StartOptions['light'], gates: boolean) => {
    const map = alpineRef.current?.blank(region, light, gates);
    if (map) build(shelf.bench(map).map);
  };
  const tryOut = () => {
    const d = shelf.draft;
    if (!d) return;
    setOnMap(null);
    rebuild(() => ridePlace(onMountain(d.map)));
  };
  const playMap = (p: Posted) => {
    setOnMap(p);
    shelf.played(p);
    rebuild(() => ridePlace(onMountain(p.map, p.id)));
  };
  /** Back to the maps, whichever way you were on the mountain. */
  const toMaps = () => {
    setAlpineResult(null);
    setPage('community');
    shelf.open();
    rebuild(() => alpineRef.current?.menu('mountain', prefs.region, prefs.light));
  };
  const leaveMap = () => (onMap || !shelf.draft ? toMaps() : build(shelf.draft.map));
  const post = () => void shelf.post().then((ok) => ok && toMaps());
  const share = async (p: { id: string; name: string }) => ({ shared: 'Sent', copied: 'Link copied', cancelled: '', failed: 'Could not share' })[(await shareMap(p.id, p.name)).outcome];
  const ridden = (time: number) => !onMap && shelf.ridden(time);
  const riddenRef = useRef(ridden);
  riddenRef.current = ridden;
  /** The same map as it stands on the shelf now, likes and all. */
  const liked = onMap && (shelf.found.find((p) => p.id === onMap.id) ?? onMap);

  // --- Choices --------------------------------------------------------------------------------------

  const changePrefs = (part: Partial<MountainPrefs>) => {
    const next = { ...prefsRef.current, ...part };
    prefsRef.current = next;
    setPrefs(next);
    saveMountain(next);
    const api = alpineRef.current;
    if (part.quality) api?.setQuality(part.quality);
    if (part.ride) api?.setRide(part.ride);
    if ((part.region || part.light) && api?.state === 'menu') api.menu(viewOf(page), next.region, next.light);
  };
  const chooseChallenge = (id: string) => {
    setChallenge(id);
    const c = CHALLENGES.find((x) => x.id === id);
    if (c) alpineRef.current?.menu('mountain', c.region, prefs.light);
  };
  /** Pick a race. The course itself is only lined up when you go. */
  const select = useCallback((id: string) => {
    setSelected(id);
    setRanking(null);
  }, []);
  const changeRide = useCallback((next: Ride) => {
    rideRef.current = next;
    setRide(next);
    saveRide(next);
    gameRef.current?.setRide(next);
  }, []);
  const changeOutfit = (index: number) => {
    setOutfit(index);
    saveOutfit(index);
    worn.current.outfit = index;
    dress();
  };
  const changeWardrobe = (w: Wardrobe) => {
    setWardrobe(w);
    saveWardrobe(w);
    Object.assign(worn.current, w);
    dress();
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    saveMode(m);
    gameRef.current?.setMode(m);
  };
  const changeSound = (next: Sound) => {
    setSound(next);
    saveSound(next);
    hear(next);
  };
  const changeGraphics = (level: number) => {
    setGraphics(level);
    saveGraphics(level);
    gameRef.current?.setGraphics(level);
  };
  const changeControls = (c: Controls) => {
    setControls(c);
    saveControls(c);
    const game = gameRef.current;
    if (!game) return;
    game.setKeys(c.keys);
    game.leftHanded = c.left;
  };
  const changeClean = (on: boolean) => {
    setClean(on);
    saveClean(on);
  };
  const pickName = (picked: string) => {
    const saved = saveName(picked);
    if (!saved) return;
    setName(saved);
    setRenaming(false);
  };

  const press = useCallback((button: Parameters<GameScene['press']>[0], down: boolean) => gameRef.current?.press(button, down), []);
  const skipCrash = useCallback(() => gameRef.current?.skipCrash(), []);
  /** A new map has just been put in the page, or the old one taken out. */
  const rescan = useCallback((slot: HTMLDivElement | null) => {
    if (slot) viewRef.current?.rescan();
  }, []);

  // --- What is up ------------------------------------------------------------------------------------

  const touch = mode === 'phone';
  const racing = stage === 'race';
  nowOn(racing ? (gameState === 'ready' ? (online ? 'lobby' : 'race_loading') : `race_${gameState}`) : alpineState === 'menu' ? `menu_${page}` : `mountain_${alpineState}`);
  const inMenu = !racing && (alpineState === 'menu' || alpineState === 'loading' || alpineState === 'off');
  const riding = !racing && (alpineState === 'dropin' || alpineState === 'riding' || alpineState === 'crashed' || alpineState === 'paused');
  const colors = [OUTFITS[outfit]!, ...RIVALS.map((r) => r.outfit)].map((o) => css(o.jacket));
  /** The course being raced. None on the classic run, which has no track to name or to map. */
  const track = trackById(gameRef.current?.courseId() ?? '');
  const place = TRACKS.findIndex((t) => t.id === track?.id);
  const after = place < 0 ? undefined : TRACKS[place + 1];
  const next = track && after && (career.results[track.id]?.place ?? 9) <= 3 ? after : null;
  const stars = starsOf(career) + (jobs?.stars ?? 0);
  const wins = racesWon(career);
  const settings = {
    mode, sound, onMode: changeMode, onSound: changeSound, clean, onClean: changeClean, graphics, onGraphics: changeGraphics, controls, onControls: changeControls,
    quality: prefs.quality, onQuality: (quality: Quality) => changePrefs({ quality }), perf: prefs.perf, onPerf: (perf: boolean) => changePrefs({ perf }),
  };
  const people = {
    friends,
    onAdd: (code: string) => gameRef.current?.friends.add(code),
    onAccept: (id: string) => gameRef.current?.friends.accept(id),
    onDrop: (id: string) => gameRef.current?.friends.drop(id),
    onWatch: (id: string) => join(`@${id}`),
  };
  const answer = () => {
    const room = ping?.room;
    setPing(null);
    if (room) join(room);
    else open('multiplayer');
  };
  const mountainProps = { prefs, onChange: changePrefs, progress };

  const pages: Record<Page, () => React.ReactNode> = {
    play: () => (
      <PlayPage
        from={from}
        onPage={open}
        daily={daily}
        jobs={jobs}
        away={away}
        stars={stars}
        best={career.results[TODAY.id]?.time ?? null}
        board={todayBoard}
        onEvent={() => {
          select(TODAY.id);
          open('racing');
        }}
        onNewDay={() => {
          // Yesterday's track is gone. Draw the new one.
          if (newDay()) setTodayBoard(null);
          gameRef.current?.jobs.roll();
          void readBoard('today').then((found) => found && setTodayBoard(found));
        }}
      />
    ),
    freeride: () => <RegionPage {...mountainProps} kind="freeride" onGo={() => drop('freeride')} />,
    freestyle: () => <RegionPage {...mountainProps} kind="freestyle" onGo={() => drop('freestyle')} />,
    challenges: () => <ChallengesPage {...mountainProps} chosen={challenge} onChoose={chooseChallenge} onGo={() => drop('challenge')} />,
    endless: () => <EndlessPage {...mountainProps} kind={endless} onKind={setEndless} onGo={() => drop('endless')} onRun={() => race('outrun')} board={outrunBoard} ride={ride} onRide={changeRide} wins={wins} />,
    racing: () => (
      <RacingPage
        career={career}
        selected={selected}
        onSelect={select}
        onRace={() => race(selected)}
        onOnline={() => open('multiplayer')}
        ride={ride}
        onRide={changeRide}
        rival={rival?.track === selected ? rival : null}
        board={todayBoard}
        boardReady={boardReady}
        daily={daily}
        jobs={jobs}
        hexGhost={{ open: !!gameRef.current?.hexGhostOpen(selected), on: hexOn }}
        onHexGhost={(on) => {
          gameRef.current?.raceHex(on);
          setHexOn(on);
        }}
      />
    ),
    customise: () => <CustomisePage outfit={outfit} onOutfit={changeOutfit} wardrobe={wardrobe} onWardrobe={changeWardrobe} ride={ride} onRide={changeRide} wins={wins} stars={stars} />,
    progression: () => <ProgressionPage progress={progress} career={career} jobs={jobs} daily={daily} stars={stars} />,
    multiplayer: () => (
      <MultiplayerPage
        {...people}
        onJoin={join}
        onInvite={(id) => gather((game) => game.inviteFriend(id))}
        rival={rival}
        onRival={() => rival && race(rival.track)}
      />
    ),
    community: () => (
      <CommunityPage
        progress={progress}
        ride={prefs.ride}
        onRide={(ride) => changePrefs({ ride })}
        onPlay={playMap}
        onNew={() => open('newmap')}
        onBuild={(d: Draft) => build(shelf.bench(d.map, d.id).map)}
        onShare={share}
      />
    ),
    newmap: () => <NewMapPage prefs={prefs} onChange={changePrefs} onGo={newMap} />,
    settings: () => <SettingsPage {...settings} name={name ?? ''} onName={() => setRenaming(true)} />,
  };

  return (
    <div className="app-container" data-mode={mode} data-hand={controls.left ? 'left' : 'right'} style={{ '--pad-size': controls.size } as CSSProperties}>
      <div ref={mountAlpine} className="stage" data-on={!racing || undefined} />
      <div ref={mountScene} className="stage" data-on={racing || undefined} onPointerDown={skipCrash} />

      <RaceHud
        key={mode}
        mount={mountHud}
        rescan={rescan}
        state={racing ? gameState : 'loading'}
        mode={mode}
        keys={controls.keys}
        clean={clean}
        track={racing ? track : null}
        colors={colors}
        rating={rating}
        press={press}
        onPause={() => gameRef.current?.togglePause()}
        onCamera={() => gameRef.current?.toggleView()}
      />
      <AlpineHud mount={mountRide} run={run?.n ?? 0} live={riding && alpineState !== 'paused'} touch={touch} clean={clean} api={alpine} onPause={() => alpineRef.current?.pause()} />
      {prefs.perf && <PerfReadout key={stage} api={racing ? null : alpine} />}

      {inMenu && typeof name === 'string' && (
        <Menu page={page} onPage={open} name={name} onName={() => setRenaming(true)} progress={progress} touch={touch}>
          {pages[page]()}
        </Menu>
      )}
      {inMenu && (name === null || renaming) && <NameScreen start={name ?? suggestName()} focus={!touch} onDone={pickName} onCancel={name ? () => setRenaming(false) : null} />}

      {!racing && alpineState === 'making' && alpine?.maker && (
        <MakerScreen
          api={alpine}
          touch={touch}
          onChange={(s) => shelf.edited(s.map)}
          onRide={tryOut}
          onPost={post}
          onLeave={toMaps}
        />
      )}
      {!racing && alpineState === 'crashed' && <Wipeout hint={!touch && run?.options.mode !== 'endless'} />}
      {!racing && alpineState === 'paused' && run && (
        <PauseScreen
          where={run.options.map?.name ?? (run.options.challenge ? CHALLENGES.find((c) => c.id === run.options.challenge)!.name : MODES[run.options.mode])}
          facts={factsOf(rideViewRef.current?.now ?? null)}
          settings={settings}
          again="Start over"
          onResume={() => alpineRef.current?.resume()}
          leave={run.options.map ? (onMap ? 'Community' : 'Keep building') : 'End run'}
          onRestart={again}
          onMenu={() => {
            if (run.options.map) leaveMap();
            else if (!alpineRef.current?.finish()) backToMenu();
          }}
        />
      )}
      {!racing && alpineState === 'finished' && alpineResult && run?.options.map && (
        <MapOverScreen
          result={alpineResult}
          map={{
            name: run.options.map.name,
            by: onMap?.by ?? '',
            testing: !onMap,
            posted: !onMap && !!shelf.draft?.posted,
            posting: shelf.posting,
            liked: liked && !liked.ours ? liked.liked : null,
            note: shelf.note,
            times: onMap ? medalTimesOf(onMap.map) : null,
          }}
          unsaved={unsaved}
          onAgain={again}
          onPost={post}
          onLike={() => liked && void shelf.like(liked)}
          onLeave={leaveMap}
        />
      )}
      {!racing && alpineState === 'finished' && alpineResult && run && !run.options.map && <AlpineOverScreen result={alpineResult} region={run.options.region} ranking={alpineRanking} unsaved={unsaved} jobs={jobs} news={jobNews} onAgain={again} onMenu={backToMenu} />}

      {racing && gameState === 'paused' && (
        <PauseScreen
          race
          where={track?.name ?? 'Outrun'}
          settings={settings}
          again={online ? '' : track ? 'Restart race' : 'Start over'}
          onResume={() => gameRef.current?.resume()}
          onRestart={() => gameRef.current?.restart()}
          onMenu={leave}
        />
      )}
      {racing && gameState === 'ready' && online && (
        <LobbyScreen
          {...people}
          lobby={lobby}
          onJoin={join}
          onGo={() => gameRef.current?.onlineGo()}
          onInviteLink={() => gameRef.current?.onlineInvite()}
          onBack={leave}
          onInvite={(id) => gather((game) => game.inviteFriend(id))}
          onEmote={(n) => gameRef.current?.emote(n)}
        />
      )}
      {racing && gameState === 'gameover' && result?.race && (
        <RaceOverScreen
          ranking={ranking}
          result={result}
          race={result.race}
          onPlay={result.race.online ? () => gameRef.current?.onlineAgain() : () => gameRef.current?.play()}
          onMenu={leave}
          onNext={result.race.online ? null : next && (() => race(next.id))}
          onWatch={result.race.online && gameRef.current?.othersRacing ? () => gameRef.current?.watchRest() : null}
          onMeet={(id) => gameRef.current?.friends.meet(id)}
          onShare={() => gameRef.current?.shareRun() ?? Promise.resolve({ outcome: 'failed' as const })}
        />
      )}
      {racing && gameState === 'gameover' && result && !result.race && <GameOverScreen result={result} ranking={ranking} onPlay={() => gameRef.current?.play()} onMenu={leave} />}

      {ping && <Toast key={ping.id} ping={ping} onGone={() => setPing(null)} onJoin={(racing && gameState !== 'gameover' && !online) || riding ? null : answer} />}
      <HexRecPill />
      {blink > 0 && racing && <div key={blink} className="blink" />}
      <div className="veil" data-on={veil || undefined}>
        <p>
          <Peak />
          Grooming the run
        </p>
      </div>
    </div>
  );
}

export default App;
