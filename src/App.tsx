import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { GameScene, TALON } from './GameScene';
import type { Callout, GameState, MenuMove, Mode, Rating, RunResult, Tick } from './GameEvents';
import { RIVALS } from './Rival';
import { readBoard, type Ranking } from './ranking';
import { HoldButton } from './ui/HoldButton';
import { HudView } from './ui/HudView';
import { EndlessMap, MiniMap } from './ui/MiniMap';
import { GLIDE, HUNT, TODAY, TRACKS, newDay, nextTrack, sleighOpen, trackById, unlocked, type Career } from './tracks';
import { HomeScreen } from './ui/Home';
import { NameScreen } from './ui/NameScreen';
import { loadName, saveName, suggestName } from './player';
import type { DailyState } from './daily';
import { GameOverScreen, PauseScreen, RaceOverScreen } from './ui/Screens';
import type { Sound } from './ui/Settings';
import { CALLOUT_ICONS, CameraIcon, PauseIcon } from './ui/icons';
import type { DailyJobs } from './jobs';
import { sentToRun, type FriendList, type Ping } from './Friends';
import type { Lobby } from './Online';
import { Toast } from './ui/Toast';
import { HexRecPill } from './ui/Medals';
import { LobbyScreen } from './ui/LobbyScreen';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { DEFAULT_CONTROLS, keyFor, keyName, type Controls, type Keys, type Move } from './keys';
import { savedControls, saveControls, DEFAULT_SOUND, defaultMode, savedClean, savedGraphics, savedWardrobe, saveWardrobe, type Wardrobe, savedMode, savedOutfit, savedRide, savedSound, saveClean, saveGraphics, saveMode, saveOutfit, saveRide, saveSound } from './ui/mode';
import { OUTFITS, type Ride } from './models';
import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-600.css';
import '@fontsource/saira-condensed/latin-700.css';
import '@fontsource/saira-condensed/latin-800.css';
import { bootTo } from './boot';
import { challengeInAddress, readChallenge, type Challenge } from './challenge';
import './style.css';
import './ui/hud.css';
import './ui/screens.css';
import './ui/champion.css';
import './ui/steep.css';
import './ui/daily.css';
import './ui/dive.css';
import './ui/rewind.css';
import './ui/layout.css';

type Button = Parameters<GameScene['press']>[0];

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

type Hint = NonNullable<Tick['hint']>;
const HINTS: Hint[] = ['steer', 'jump', 'rocket', 'trick', 'look', 'drift', 'fly', 'ghost', 'rival', 'hex', 'hit'];

const TOUCH_HINTS: Record<Hint, string> = {
  steer: 'Slide your thumb to steer',
  jump: 'Tap Jump',
  rocket: 'Jump again for a rocket',
  trick: 'Hold Jump in the air for a trick',
  look: 'Hold Look back',
  drift: 'Hold Drift in a turn, then let go',
  fly: 'Slide your thumb: up dives, down climbs. Fly the rings',
  ghost: 'That is your best run. Beat it',
  rival: 'That is your friend\'s run. Beat it',
  hex: 'That is the Hex run. Beat it',
  hit: 'Tap Kick, or hold it to pull them off',
};

/** The same advice, naming whichever keys the player has chosen. */
function keyHint(hint: Hint, keys: Keys): ReactNode {
  const k = (move: Move) => <kbd>{keyName(keyFor(keys, move))}</kbd>;
  switch (hint) {
    case 'steer': return <>{k('KeyA')}{k('KeyD')}to steer</>;
    case 'jump': return <>{k('Space')}to jump</>;
    case 'rocket': return <>{k('Space')}again for a rocket</>;
    case 'trick': return <>Hold{k('KeyW')}or{k('KeyS')}to flip, let go and land in the green</>;
    case 'look': return <>Hold{k('KeyB')}to look back</>;
    case 'drift': return <>Hold{k('ShiftLeft')}in a turn, then let go</>;
    case 'fly': return <>{k('KeyW')}dive{k('KeyS')}climb{k('KeyA')}{k('KeyD')}turn. Fly the rings</>;
    case 'hit': return <>Tap{k('KeyQ')}{k('KeyE')}to kick, hold to pull them off</>;
    default: return TOUCH_HINTS[hint];
  }
}

/** What you can do, the key for it, and its picture. A ring round each one shows it recharging. */
const ABILITIES = [
  ['shield', 'Shield', 'Auto', 'M24 12l9 3.500v7c0 6-4 10-9 12.500-5-2.500-9-6.500-9-12.500v-7z'],
  ['rocket', 'Rocket', 'Space', 'M24 11c4 3 5.500 7 5.500 11.500L27.500 27h-7l-2-4.500C18.500 18 20 14 24 11zM18 24l-4 6 4.500-1.500M30 24l4 6-4.500-1.500M22 29l2 6 2-6z'],
  ['hover', 'Hover', 'ShiftLeft', 'M10 25c5-7 10-8 14-4 4-4 9-3 14 4-5-2-9-2-11 1l-3 4-3-4c-2-3-6-3-11-1z'],
  ['focus', 'Focus', 'KeyF', 'M11 24c4-6 8-9 13-9s9 3 13 9c-4 6-8 9-13 9s-9-3-13-9zM24 19.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z'],
] as const;

const CALLOUTS = Object.keys(CALLOUT_ICONS) as Callout['type'][];

function App() {
  const gameRef = useRef<GameScene | null>(null);
  const viewRef = useRef<HudView | null>(null);
  const [mode, setMode] = useState<Mode>(defaultMode);
  const firstMode = useRef(mode);
  const [gameState, setGameState] = useState<GameState>('loading');
  const [rating, setRating] = useState<(Rating & { id: number }) | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [career, setCareer] = useState<Career>({ results: {} });
  const careerRef = useRef(career);
  const [selected, setSelected] = useState(TRACKS[0]!.id);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  /** Each new key plays the fade from black once, over the cut between screens. */
  const [cut, setCut] = useState(0);
  const lastState = useRef<GameState>('loading');
  const [ride, setRide] = useState<Ride>('skis');
  const rideRef = useRef<Ride>('skis');
  /** The saved career has arrived, so a locked ride can be told from one still loading. */
  const careerKnown = useRef(false);
  const [sound, setSound] = useState<Sound>(DEFAULT_SOUND);
  const [outfit, setOutfit] = useState(0);
  /** Nothing over the picture, for recording clips. */
  const [clean, setClean] = useState(false);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [online, setOnline] = useState(false);
  const [friends, setFriends] = useState<FriendList>({ code: '', friends: [], asks: [], note: '' });
  const [ping, setPing] = useState<(Ping & { id: number }) | null>(null);
  const [graphics, setGraphics] = useState(0);
  const [controls, setControls] = useState<Controls>(DEFAULT_CONTROLS);
  const [wardrobe, setWardrobe] = useState<Wardrobe>({ jacket: 0, hat: 0 });
  const worn = useRef({ outfit: 0, jacket: 0, hat: 0 });
  const [jobs, setJobs] = useState<DailyJobs | null>(null);
  /** The friend whose ghost you are racing from their link. */
  const [rival, setRival] = useState<GameScene['challenger']>(null);
  /** Racing the Hex record run's ghost where you have gold. */
  const [hexOn, setHexOn] = useState(false);
  /** Your racing name. Undefined while it loads, null until you pick one. */
  const [name, setName] = useState<string | null | undefined>(undefined);
  /** The name picker is open to change the name you have. */
  const [renaming, setRenaming] = useState(false);
  const [daily, setDaily] = useState<DailyState | null>(null);
  /** Today's track board, for the daily card on the menu. */
  const [todayBoard, setTodayBoard] = useState<Ranking | null>(null);
  /** The board for the chosen event has answered, or failed to. */
  const [boardReady, setBoardReady] = useState(false);

  const press = useCallback((button: Button, down: boolean) => gameRef.current?.press(button, down), []);

  const mountHud = useCallback(
    (root: HTMLDivElement | null) => {
      if (!root) return;
      viewRef.current = new HudView(root);
    },
    [],
  );

  const menuRef = useRef<(move: MenuMove) => void>(() => undefined);

  const mountScene = useCallback((container: HTMLDivElement | null) => {
    if (!container || gameRef.current) return;
    bootTo(0.5);
    const game = new GameScene(container, firstMode.current);
    gameRef.current = game;
    void savedMode().then((saved) => {
      if (!saved || game.getState() === 'playing') return;
      setMode(saved);
      game.setMode(saved);
    });
    void savedSound().then((saved) => {
      setSound(saved);
      game.setSound(saved.music, saved.effects);
      game.setShake(saved.shake ?? 1);
      game.setChatter(saved.chatter ?? 'voice');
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
      const ride = saved === 'sleigh' && careerKnown.current && !sleighOpen(careerRef.current) ? 'skis' : saved;
      rideRef.current = ride;
      setRide(ride);
      game.setRide(ride);
    });
    void Promise.all([savedOutfit(), savedWardrobe()]).then(([saved, w]) => {
      const known = OUTFITS[saved] ? saved : 0;
      setOutfit(known);
      setWardrobe(w);
      worn.current = { outfit: known, ...w };
      game.setOutfit({ ...OUTFITS[known]!, pattern: w.jacket, hat: w.hat });
    });
    let id = 0;
    game.events.on('stateChange', (s) => {
      setGameState(s);
      const was = lastState.current;
      lastState.current = s;
      if ((s === 'playing' && was !== 'paused') || (s === 'ready' && was === 'gameover')) setCut((n) => n + 1);
      if (s === 'playing') {
        setRating(null);
        viewRef.current?.reset();
      }
    });
    game.events.on('rating', (r) => {
      viewRef.current?.rated();
      setRating({ ...r, id: ++id });
    });
    game.events.on('result', setResult);
    game.events.on('ranking', (r) => {
      setRanking(r);
      if (r?.board === 'today') setTodayBoard(r);
    });
    game.events.on('daily', setDaily);
    void loadName().then((found) => {
      // No name yet: the picker comes first, and the menu waits for it.
      game.holdMenu = !found;
      setName(found);
    });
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
    game.events.on('jobs', setJobs);
    game.events.on('friends', setFriends);
    game.events.on('ping', (p) => {
      // Strangers looking for a race can wait until yours is over.
      if (p.kind === 'seek' && game.getState() === 'playing') return;
      setPing({ ...p, id: ++id });
    });
    game.events.on('lobby', (l) => {
      setLobby(l);
      if (l) setOnline(true);
    });
    // Never keep anybody waiting for paint. Whatever is still on its way puts itself on when it arrives.
    const soon = new Promise((r) => setTimeout(r, 12000));
    void Promise.race([game.loaded, soon]).then(() => {
      bootTo(1);
      game.friends.start();
      void readBoard('today').then((found) => found && setTodayBoard(found));
      // Opened from a friend's invite: straight to their gate. From their challenge: straight to their ghost.
      const challenge = (c: Challenge | null) => {
        if (!c || !game.takeChallenge(c)) return;
        setSelected(c.run.id);
        setRival(game.challenger);
      };
      RundotGameAPI.app
        .resolveLaunchIntent({ maxWaitMs: 1500 })
        .then(({ params }) => {
          const room = params?.['room'];
          if (room && game.getState() === 'ready') game.joinOnline(room);
          else challenge(readChallenge(params) ?? challengeInAddress());
        })
        .catch(() => challenge(challengeInAddress()));
    });
    game.events.on('clean', () =>
      setClean((on) => {
        saveClean(!on);
        return !on;
      }),
    );
    game.events.on('menu', (move) => menuRef.current(move));
    game.events.on('tick', (t) => viewRef.current?.update(t));
    if (new URLSearchParams(location.search).has('test')) {
      (window as unknown as { __snow: GameScene }).__snow = game;
    }
  }, []);

  const play = useCallback(() => gameRef.current?.play(), []);
  const select = useCallback((id: string) => {
    setSelected(id);
    setCut((n) => n + 1);
    gameRef.current?.select(id);
    setRival(gameRef.current?.challenger ?? null);
  }, []);
  /** Pick an event. Ranked ones fetch today's board for the card. */
  const choose = useCallback(
    (id: string) => {
      select(id);
      setRanking(null);
      setBoardReady(false);
      const board = id === TODAY.id ? 'today' : id === 'outrun' ? 'default' : null;
      if (board)
        void readBoard(board).then((found) => {
          if (found?.board === 'today') setTodayBoard(found);
          if (gameRef.current?.getState() !== 'ready') return;
          setRanking(found);
          setBoardReady(true);
        });
    },
    [select],
  );
  /** Back to the event card: the same one, or the next if this was just won. */
  const toMenu = useCallback(() => {
    gameRef.current?.leaveOnline();
    setOnline(false);
    const last = gameRef.current?.courseId() ?? '';
    // Midnight may have passed since the page opened: yesterday's daily track is over.
    const here = newDay() && last.startsWith('daily-') ? TODAY.id : last;
    choose(TRACKS.some((t) => t.id === here) ? nextTrack(careerRef.current).id : here);
  }, [choose]);
  const changeRide = useCallback((next: Ride) => {
    rideRef.current = next;
    setRide(next);
    saveRide(next);
    gameRef.current?.setRide(next);
  }, []);

  const changeOutfit = useCallback((index: number) => {
    setOutfit(index);
    saveOutfit(index);
    worn.current.outfit = index;
    gameRef.current?.setOutfit({ ...OUTFITS[index]!, pattern: worn.current.jacket, hat: worn.current.hat });
  }, []);
  const changeWardrobe = useCallback((w: Wardrobe) => {
    setWardrobe(w);
    saveWardrobe(w);
    Object.assign(worn.current, w);
    gameRef.current?.setOutfit({ ...OUTFITS[worn.current.outfit]!, pattern: w.jacket, hat: w.hat });
  }, []);

  const step = (by: 1 | -1) => {
    const open = [...TRACKS.filter((_, i) => unlocked(career, i)).map((t) => t.id), TODAY.id, GLIDE.id, HUNT.id, 'outrun'];
    choose(open[(open.indexOf(selected) + by + open.length) % open.length]!);
  };
  const playNext = (id: string) => {
    select(id);
    play();
  };

  // Arrow keys and controllers walk through the open tracks.
  menuRef.current = (move) => {
    if (move === 'back') {
      if (gameState === 'paused' || gameState === 'gameover') toMenu();
      return;
    }
    if (gameState !== 'ready' || online) return;
    if (move === 'ride') {
      const rides: Ride[] = sleighOpen(career) ? ['skis', 'sledge', 'sleigh'] : ['skis', 'sledge'];
      return changeRide(rides[(rides.indexOf(ride) + 1) % rides.length]!);
    }
    step(move === 'down' ? 1 : -1);
  };
  const togglePause = useCallback((down: boolean) => {
    if (down) gameRef.current?.togglePause();
  }, []);
  const resume = useCallback(() => gameRef.current?.resume(), []);
  const restart = useCallback(() => gameRef.current?.restart(), []);
  const skipCrash = useCallback(() => gameRef.current?.skipCrash(), []);
  const changeMode = useCallback((m: Mode) => {
    setMode(m);
    saveMode(m);
    gameRef.current?.setMode(m);
  }, []);

  const tapView = useCallback((down: boolean) => {
    if (down) gameRef.current?.toggleView();
  }, []);
  const changeSound = useCallback((next: Sound) => {
    setSound(next);
    saveSound(next);
    gameRef.current?.setSound(next.music, next.effects);
    gameRef.current?.setShake(next.shake ?? 1);
    gameRef.current?.setChatter(next.chatter ?? 'voice');
  }, []);

  const changeGraphics = useCallback((level: number) => {
    setGraphics(level);
    saveGraphics(level);
    gameRef.current?.setGraphics(level);
  }, []);

  const changeControls = useCallback((c: Controls) => {
    setControls(c);
    saveControls(c);
    const game = gameRef.current;
    if (!game) return;
    game.setKeys(c.keys);
    game.leftHanded = c.left;
  }, []);

  const changeClean = useCallback((on: boolean) => {
    setClean(on);
    saveClean(on);
  }, []);

  /** A new map has just been put in the page, or the old one taken out. */
  const rescan = useCallback((slot: HTMLDivElement | null) => {
    if (slot) viewRef.current?.rescan();
  }, []);
  const colors = [OUTFITS[outfit]!, ...RIVALS.map((r) => r.outfit)].map((o) => css(o.jacket));

  const track = trackById(selected);
  const place = TRACKS.findIndex((t) => t.id === selected);
  const after = place < 0 ? undefined : TRACKS[place + 1];
  const next = track && after && (career.results[selected]?.place ?? 9) <= 3 ? after : null;
  const answer = () => {
    const room = ping?.room;
    setPing(null);
    if (gameState === 'gameover') toMenu();
    setOnline(true);
    if (room) gameRef.current?.joinOnline(room);
  };
  const pickName = (picked: string) => {
    const saved = saveName(picked);
    if (!saved) return;
    setName(saved);
    setRenaming(false);
    if (gameRef.current) gameRef.current.holdMenu = false;
  };
  const rename = () => {
    setRenaming(true);
    if (gameRef.current) gameRef.current.holdMenu = true;
  };
  const stopRenaming = () => {
    setRenaming(false);
    if (gameRef.current) gameRef.current.holdMenu = false;
  };
  const settings = { mode, sound, onMode: changeMode, onSound: changeSound, clean, onClean: changeClean, graphics, onGraphics: changeGraphics, controls, onControls: changeControls };

  return (
    <div className="app-container" data-mode={mode} data-hand={controls.left ? 'left' : 'right'} style={{ '--pad-size': controls.size } as CSSProperties}>
      <div ref={mountScene} className="scene-container" onPointerDown={skipCrash} />

      {cut > 0 && <div key={cut} className="cut" />}
      <HexRecPill />

      <div
        ref={mountHud}
        className="hud"
        data-state={gameState}
        data-clean={clean || undefined}
        onClick={(e) => (e.target as HTMLElement).closest('.screen button, .utility button') && gameRef.current?.click()}
      >
        <div className="play-layer">
          <div className="race plate">
            <div className="place" data-hud="placeBox">
              <span data-hud="place">1</span>
              <small data-hud="field">/{RIVALS.length + 1}</small>
            </div>
            <div className="distance" data-hud="distance" />
          </div>

          <div className="points">
            <div className="score" data-hud="score">
              0
            </div>
            <div className="combo" data-hud="combo" />
          </div>

          <div className="callout">
            {CALLOUTS.map((c) => (
              <span key={c} className="callout-icon" data-icon={c}>
                {CALLOUT_ICONS[c]}
              </span>
            ))}
            <b data-hud="nextDistance" />
          </div>

          <div className="danger">
            <div className="danger-text">
              <span data-hud="dangerLabel" />
              <b data-hud="dangerValue" />
            </div>
            <div className="danger-track">
              <i data-hud="dangerFill" />
            </div>
          </div>

          <div className="map-slot" key={track?.id ?? 'endless'} ref={rescan}>
            {track ? <MiniMap track={track} colors={colors} /> : <EndlessMap colors={colors} />}
          </div>
          <div className="film" />
          <p className="watching">
            Watching <b data-hud="watching" />
            <small>{mode === 'phone' ? '' : 'Space to switch'}</small>
          </p>
          {RIVALS.map((r, i) => (
            <div key={r.name} className="say" data-hud={`say${i + 1}`}>
              <div className="say-card" data-hud={`say${i + 1}Card`}>
                <b className="say-name" data-hud={`say${i + 1}Name`} />
                <p className="say-line">
                  <span data-hud={`say${i + 1}Text`} />
                  <span className="say-rest" data-hud={`say${i + 1}Rest`} />
                </p>
              </div>
            </div>
          ))}
          <div className="talk" data-hud="talk">
            <div className="talk-card" data-hud="talkCard">
              <b className="say-name" data-hud="talkName" />
              <small className="talk-radio">Radio</small>
              <p className="say-line">
                <span data-hud="talkText" />
                <span className="say-rest" data-hud="talkRest" />
              </p>
            </div>
          </div>

          <div className="hint">
            {HINTS.map((h) => (
              <p key={h} data-for={h}>
                {mode === 'phone' ? TOUCH_HINTS[h] : keyHint(h, controls.keys)}
              </p>
            ))}
          </div>

          <div className="gauge">
            <div className="gauge-zone" />
            <div className="gauge-marker" data-hud="marker" />
          </div>

          <div className="dive-cue" aria-hidden="true">
            <i data-hud="diveRing" />
            <b className="dive-save">{mode === 'phone' ? 'Dive' : <kbd>{keyName(keyFor(controls.keys, 'KeyZ'))}</kbd>}</b>
            <b className="dive-jump">{mode === 'phone' ? 'Jump' : <kbd>{keyName(keyFor(controls.keys, 'Space'))}</kbd>}</b>
            <span className="dive-save">Pull up</span>
            <span className="dive-jump">Boost up</span>
          </div>

          <div className="trick">
            <span data-hud="trick" />
            <b data-hud="trickPoints" />
          </div>

          <div className="letters" aria-hidden="true">
            {[...TALON].map((c, i) => (
              <b key={i} data-hud={`letter${i}`}>
                {c}
              </b>
            ))}
          </div>
          <div className="near">
            <span data-hud="near" />
          </div>
          <div className="tape" />
          <div className="rewind">
            <HoldButton className="rewind-btn" label="Rewind" onHold={(down) => down && press('rewind', true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M11 6v12L2 12zM21 6v12l-9-6z" />
              </svg>
              Rewind
              {mode === 'laptop' && <kbd>{keyName(keyFor(controls.keys, 'KeyR'))}</kbd>}
              <small data-hud="rewindLeft" />
            </HoldButton>
          </div>

          <div className="speedo">
            <svg viewBox="0 0 160 124" aria-hidden="true">
              <path className="rage-back" d="M15.1 117.500 A75 75 0 1 1 144.9 117.500" />
              <path className="rage-arc" pathLength={100} data-hud="rageArc" d="M15.1 117.500 A75 75 0 1 1 144.9 117.500" />
              <path className="dial-fill" pathLength={100} data-hud="speedArc" d="M24.6 112 A64 64 0 1 1 135.4 112" />
            </svg>
            <div className="digits">
              <span data-hud="speed">0</span>
              <small>km/h</small>
            </div>
          </div>

          <HoldButton className="rage" label="Adrenaline" onHold={(down) => press('rage', down)}>
            {mode === 'phone' ? 'Boost' : <kbd>{keyName(keyFor(controls.keys, 'KeyR'))}</kbd>}
          </HoldButton>

          <div className="multi" aria-hidden="true">
            <svg viewBox="0 0 72 72">
              <circle cx="36" cy="36" r="30" />
              <circle className="arc" cx="36" cy="36" r="30" pathLength={100} data-hud="multiArc" transform="rotate(-90 36 36)" />
            </svg>
            <b data-hud="multi">x1</b>
            <span data-hud="multiScore">0</span>
          </div>

          <div className="abilities">
            {ABILITIES.map(([id, name, key, icon]) => (
              <div key={id} className="ability" data-ability={id} role="img" aria-label={name}>
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <circle className="ring-back" cx="24" cy="24" r="20" />
                  <circle className="ring" cx="24" cy="24" r="20" pathLength={100} data-hud={`${id}Ring`} transform="rotate(-90 24 24)" />
                  <path d={icon} />
                </svg>
                {mode === 'laptop' && <span>{key === 'Auto' ? key : keyName(keyFor(controls.keys, key))}</span>}
              </div>
            ))}
          </div>


          <div className="utility">
            <HoldButton className="small-btn" label="Pause" onHold={togglePause}>
              <PauseIcon />
            </HoldButton>
            {mode === 'phone' && (
              <HoldButton className="small-btn" label="Switch camera" onHold={tapView}>
                <CameraIcon />
              </HoldButton>
            )}
          </div>

          {mode === 'phone' && (
            <div className="touch">
              <div className="stick" data-hud="stick">
                <i data-hud="stickDot" />
              </div>
              <HoldButton className="pad drift" label="Drift" onHold={(down) => press('brake', down)}>
                Drift
              </HoldButton>
              <HoldButton className="look-back" label="Look back" onHold={(down) => press('look', down)}>
                Look back
              </HoldButton>
              <HoldButton className="pad hit" label="Kick" onHold={(down) => press('hit', down)}>
                Kick
              </HoldButton>
              <HoldButton className="pad nudge" label="Air boost" onHold={(down) => down && press('nudge', true)}>
                Boost
              </HoldButton>
              <HoldButton className="pad dive" label="Dive" onHold={(down) => press('dive', down)}>
                Dive
              </HoldButton>
              <HoldButton className="pad main" label="Jump" onHold={(down) => press('jump', down)}>
                Jump
              </HoldButton>
            </div>
          )}

          {rating && (
            <div key={rating.id} className="rating" data-level={rating.level} data-tone={rating.tone}>
              <div className="rating-title">{rating.title}</div>
              <div className="rating-detail">{rating.detail}</div>
            </div>
          )}
        </div>

        {gameState === 'playing' && track && (
          <div className="intro">
            <h2>{track.name}</h2>
            <p>{track.about}</p>
          </div>
        )}

        {ping && <Toast key={ping.id} ping={ping} onGone={() => setPing(null)} onJoin={gameState === 'playing' || gameState === 'paused' ? null : answer} />}
        {gameState === 'paused' && (
          <PauseScreen {...settings} track={track?.name ?? 'Outrun the avalanche'} onResume={resume} onRestart={restart} onMenu={toMenu} />
        )}
        {gameState === 'ready' && online && (
          <LobbyScreen
            lobby={lobby}
            onJoin={(how) => gameRef.current?.joinOnline(how)}
            onGo={() => gameRef.current?.onlineGo()}
            onInvite={() => gameRef.current?.onlineInvite()}
            onBack={toMenu}
            friends={friends}
            onAdd={(code) => gameRef.current?.friends.add(code)}
            onAccept={(id) => gameRef.current?.friends.accept(id)}
            onDrop={(id) => gameRef.current?.friends.drop(id)}
            onInviteFriend={(id) => gameRef.current?.inviteFriend(id)}
            onWatchFriend={(id) => gameRef.current?.joinOnline(`@${id}`)}
            onEmote={(n) => gameRef.current?.emote(n)}
          />
        )}
        {gameState === 'ready' && !online && (name === null || renaming) && (
          <NameScreen start={name ?? suggestName()} focus={mode !== 'phone'} onDone={pickName} onCancel={name ? stopRenaming : null} />
        )}
        {gameState === 'ready' && !online && typeof name === 'string' && !renaming && (
          <HomeScreen
            daily={daily}
            todayBoard={todayBoard}
            boardReady={boardReady}
            name={name}
            onName={rename}
            jobs={jobs}
            onOnline={() => {
              if (sentToRun()) return;
              setOnline(true);
              gameRef.current?.joinOnline('friends');
            }}
            {...settings}
            ride={ride}
            onRide={changeRide}
            outfit={outfit}
            onOutfit={changeOutfit}
            wardrobe={wardrobe}
            onWardrobe={changeWardrobe}
            career={career}
            selected={selected}
            onSelect={choose}
            onStep={step}
            ranking={ranking}
            onPlay={play}
            rival={rival?.track === selected ? rival : null}
            hexGhost={{ open: !!gameRef.current?.hexGhostOpen(selected), on: hexOn }}
            onHexGhost={(on) => {
              gameRef.current?.raceHex(on);
              setHexOn(on);
            }}
          />
        )}
        {gameState === 'gameover' && result?.race && <RaceOverScreen onWatch={result.race.online && gameRef.current?.othersRacing ? () => gameRef.current?.watchRest() : null} onMeet={(id) => gameRef.current?.friends.meet(id)} ranking={ranking} result={result} race={result.race} onPlay={result.race.online ? () => gameRef.current?.onlineAgain() : play} onMenu={toMenu} onNext={result.race.online ? null : next && (() => playNext(next.id))} onShare={() => gameRef.current?.shareRun() ?? Promise.resolve({ outcome: 'failed' as const })} />}
        {gameState === 'gameover' && result && !result.race && <GameOverScreen result={result} ranking={ranking} onPlay={play} onMenu={toMenu} />}
      </div>
    </div>
  );
}

export default App;
