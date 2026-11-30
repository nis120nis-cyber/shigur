// S03 camera permission → S05 setup → calibration → S06 cue → S07 play (pose-controlled) → S08 results.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Camera, Hand, Zap, House } from 'lucide-preact';
import { Silhouette } from '../ui/art';
import { TvButton } from '../ui/TvHelp';
const DEBUG = /[?&#]debug\b|\bdebug\b/.test(location.href); // works before or after the #
import { Runner, type RunState } from '../game/runner3d';
import type { WorldId } from '../game/worlds';
import { openCamera, loadPose, track, stopCamera, BONES, type CamError, type PoseFrame } from '../pose/detector';

const SIM = new URLSearchParams(location.search).has('sim');
import { PoseSignals, placement, type Placement } from '../pose/signals';
import { Button, ProgressRing, Cue, Medal, formatTime } from '../ui';
import { store, GAMES, type Round } from '../data/store';

// the world comes from the address: #/play?w=beach (canyon if missing or unknown)
const worldParam = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('w');
const GAME = GAMES.find(g => g.id === worldParam() && g.ready) ?? GAMES[0];
const ROUND_S = Number(new URLSearchParams(location.search).get('round')) || GAME.lengthMin * 60; // ?round=N for testing

type Phase = 'intro' | 'loading' | 'error' | 'setup' | 'calibrating' | 'ready' | 'cue' | 'playing' | 'over';

const PLACE_TEXT: Record<Placement, string> = {
  none: 'לא רואים אותך עדיין. תעמוד מול הטלפון',
  partial: 'כמעט! צריך לראות אותך מהראש ועד כפות הרגליים',
  tooClose: 'קרוב מדי. תתרחק עוד צעד או שניים',
  tooFar: 'רחוק מדי. תתקרב קצת',
  ok: 'מושלם! עמוד ישר רגע',
};
const ERR_TEXT: Record<CamError, string> = {
  denied: 'אין גישה למצלמה. אפשר לאשר אותה בהגדרות הדפדפן (סמל המנעול ליד הכתובת) ולנסות שוב.',
  notFound: 'לא מצאנו מצלמה במכשיר הזה.',
  insecure: 'המצלמה עובדת רק בכתובת מאובטחת (https).',
  unsupported: 'הדפדפן הזה לא תומך במצלמה. נסה Chrome או Safari מעודכנים.',
  busy: 'המצלמה תפוסה באפליקציה אחרת. סגור אותה ונסה שוב.',
  unknown: 'משהו השתבש בפתיחת המצלמה. נסה שוב.',
};

export function Play() {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const game = useRef<Runner>();
  const sig = useRef(new PoseSignals());
  const phaseRef = useRef<Phase>('intro');
  const [phase, setPhaseS] = useState<Phase>('intro');
  const [err, setErr] = useState<CamError>('unknown');
  const [place, setPlace] = useState<Placement>('none');
  const [calib, setCalib] = useState(0);
  const [hands, setHands] = useState(0);
  const [cue, setCue] = useState('');
  const [paused, setPaused] = useState(false);
  const [fps, setFps] = useState(0);
  const [inferMs, setInferMs] = useState(0);
  const [nudge, setNudge] = useState(false);
  const [effort, setEffort] = useState(0);
  const idle = useRef(0);
  const [st, setSt] = useState<RunState>({ score: 0, coins: 0, hits: 0, distance: 0, speed: 0, over: false });
  const [hit, setHit] = useState(0);
  const [pop, setPop] = useState(0);
  const cleanup = useRef<() => void>();
  const activeAtStart = useRef(0);
  const [result, setResult] = useState<{ round: Round; newRecord: boolean; done: number; goal: number } | null>(null);
  const [left, setLeft] = useState(ROUND_S);

  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseS(p); };

  async function start() {
    setPhase('loading');
    let stream: MediaStream | undefined;
    try {
      const okSince = { t: -1 };
      const handle = (f: PoseFrame) => {
        const p = sig.current, ph = phaseRef.current;
        draw(canvas.current!, video.current!, f.landmarks);
        setFps(Math.round(f.fps)); if (DEBUG) setInferMs(Math.round(f.inferMs ?? 0));
        const pl = placement(f.landmarks);
        if (ph === 'setup' || ph === 'calibrating') {
          setPlace(pl);
          if (pl === 'ok') { if (okSince.t < 0) okSince.t = f.t; } else okSince.t = -1;
          if (ph === 'setup' && okSince.t > 0 && f.t - okSince.t > 0.8) { p.resetCalibration(); setPhase('calibrating'); }
          if (ph === 'calibrating') {
            const prog = p.calibrate(f.landmarks);
            setCalib(prog);
            if (pl !== 'ok') { setPhase('setup'); setCalib(0); }
            else if (p.ready) setPhase('ready');
          }
          return;
        }
        const signals = p.update(f.landmarks, f.t, f.dt);
        const g = game.current;
        if (ph === 'ready' || ph === 'over') {
          // feedback while holding hands up
          const lm = f.landmarks;
          const up = !!lm && lm[15].y < lm[0].y && lm[16].y < lm[0].y;
          setHands(h => (up ? Math.min(1, h + f.dt / 0.6) : 0));
          if (signals.includes('handsUp')) { setHands(0); go(); }
          return;
        }
        if (ph === 'playing' && g) {
          const out = p.outOfFrameS > 1;
          if (out !== g.paused) { g.paused = out; setPaused(out); }
          if (out) return;
          g.setLane(p.lean);
          g.setEffort(p.effort);
          setEffort(p.effort);
          idle.current = p.effort < 0.18 ? idle.current + f.dt : 0;
          setNudge(idle.current > 1.2);
          for (const s of signals) if (s === 'jump' || s === 'duck') g.act(s);
        }
      };
      let stop: () => void;
      if (SIM) {
        // Test mode: synthetic bodies from window.__sim go through the same pipeline. No camera.
        let last = performance.now();
        const id = setInterval(() => {
          const now = performance.now(), dt = (now - last) / 1000; last = now;
          handle({ landmarks: (window as unknown as { __sim?: () => never }).__sim?.(), t: now / 1000, dt, fps: 30 });
        }, 33);
        stop = () => clearInterval(id);
      } else {
        const [s, pose] = await Promise.all([openCamera(video.current!), loadPose()]);
        stream = s;
        stop = track(video.current!, pose, handle);
      }
      cleanup.current = () => { stop(); stopCamera(stream); };
      setPhase('setup');
    } catch (e) {
      stopCamera(stream);
      setErr(((e as { code?: CamError }).code) ?? 'unknown');
      setPhase('error');
    }
  }

  function go() {
    setPhase('cue');
    const seq = ['3', '2', '1', 'רוץ!'];
    seq.forEach((c, i) => setTimeout(() => setCue(c), i * 700));
    setTimeout(() => { setCue(''); newGame(); setPhase('playing'); }, seq.length * 700);
  }

  function finishRound(s: RunState, elapsed: number) {
    const st = store();
    const activeS = Math.round(Math.min(elapsed, sig.current.activeS - activeAtStart.current));
    const { round, newRecord } = st.addRound({ gameId: GAME.id, startedAt: new Date(Date.now() - elapsed * 1000).toISOString(), durationS: Math.round(elapsed), activeS, score: s.score });
    setResult({ round, newRecord, done: st.activeToday(), goal: st.goalS() });
    setPhase('over');
  }

  function newGame() {
    activeAtStart.current = sig.current.activeS;
    setResult(null); setLeft(ROUND_S);
    game.current?.dispose();
    game.current = new Runner(stage.current!, {
      world: GAME.id as WorldId,
      onState: s => {
        setSt(s);
        const g = game.current;
        if (!g || phaseRef.current !== 'playing') return;
        setLeft(Math.max(0, Math.ceil(ROUND_S - g.elapsed)));
        if (!s.over && g.elapsed >= ROUND_S) g.finish();
        if (s.over) finishRound(s, g.elapsed);
      },
      onCoin: () => setPop(p => p + 1),
      onHit: () => { setHit(h => h + 1); navigator.vibrate?.(120); },
    });
  }

  // keyboard still works, for testing at a desk
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const g = game.current; if (!g || phaseRef.current !== 'playing') return;
      const m: Record<string, 'left' | 'right' | 'jump' | 'duck'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'jump', ' ': 'jump', ArrowDown: 'duck' };
      if (m[e.key]) { e.preventDefault(); g.act(m[e.key]); }
    };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); cleanup.current?.(); game.current?.dispose(); };
  }, []);

  const showCam = phase === 'setup' || phase === 'calibrating' || phase === 'ready';
  const inGame = phase === 'cue' || phase === 'playing' || phase === 'over';

  return (
    <div class="run play" dir="rtl">
      <div class="run__stage" ref={stage} />
      {!inGame && <div class="play__bg" aria-hidden="true" />}
      {(phase === 'intro' || showCam) && <TvButton />}
      {DEBUG && <div class="play__debug">מצלמה {fps} fps · זיהוי {inferMs} ms · ציור {Math.round(game.current?.renderMs ?? 0)} ms · ריצה {Math.round(effort * 100)}%</div>}

      {/* camera: full screen during setup, picture-in-picture during play */}
      <div class={`cam ${showCam ? 'cam--full' : inGame ? 'cam--pip' : 'cam--hidden'}`}>
        <video ref={video} playsInline muted />
        <canvas ref={canvas} />
        {showCam && <Silhouette ok={place === 'ok' || phase !== 'setup'} />}
      </div>

      {phase === 'intro' && (
        <section class="play__card" aria-labelledby="t1">
          <Camera size={48} color="var(--c-accent)" aria-hidden="true" />
          <h1 id="t1">הגוף שלך הוא השלט</h1>
          <p>נשתמש במצלמה הקדמית כדי לראות איך אתה זז. הכל קורה על המכשיר. שום תמונה לא נשמרת ולא נשלחת.</p>
          <ol class="play__steps">
            <li>מעמידים את הטלפון על משהו יציב</li>
            <li>מתרחקים 2–3 צעדים, שיהיה מקום לזוז</li>
            <li>קופצים, כורעים ונוטים לצדדים</li>
          </ol>
          <Button size="lg" onClick={start}>פתח מצלמה</Button>
        </section>
      )}
      {phase === 'loading' && <section class="play__card" role="status"><span class="btn__spin" style={{ width: 40, height: 40, color: 'var(--c-accent)' }} /><p>מכינים את זיהוי התנועה…</p></section>}
      {phase === 'error' && (
        <section class="play__card" role="alert">
          <h1>המצלמה לא נפתחה</h1>
          <p>{ERR_TEXT[err]}</p>
          <Button onClick={start}>נסה שוב</Button>
          <Button variant="ghost" onClick={() => (location.hash = '#/keys')}>לשחק עם המקלדת</Button>
        </section>
      )}

      {showCam && (
        <h1 class="play__headline">{phase === 'setup' ? 'תתרחק עד שרואים אותך מכף רגל ועד ראש' : phase === 'calibrating' ? 'מעולה! עמוד ישר רגע' : 'מוכן? ידיים למעלה!'}</h1>
      )}
      {showCam && (
        <div class="play__status" aria-live="polite">
          {phase === 'setup' && <span>{PLACE_TEXT[place]}</span>}
          {phase === 'calibrating' && <><ProgressRing value={calib * 100} max={100} size={64} ofLabel="" /><span>מכיר אותך… עמוד ישר</span></>}
          {phase === 'ready' && <><HandsMeter v={hands} /><span>הרם את שתי הידיים כדי להתחיל</span></>}
        </div>
      )}
      {phase === 'cue' && <div class="play__center"><Cue key={cue}>{cue}</Cue></div>}

      {(phase === 'playing' || phase === 'over') && (
        <>
          {hit > 0 && <div class="run__hit" key={hit} aria-hidden="true" />}
          <div class="hud">
            <div class="hud__score">{st.score.toLocaleString('he-IL')}</div>

            <div class="hud__row">
              <div class="hud__coins" key={pop}><span class="hud__coin" aria-hidden="true" />{st.coins}</div>
              {hit > 0 && <div class="hud__oops" key={hit} aria-hidden="true">אופס!</div>}
            </div>
          </div>
          {phase === 'playing' && (
            <div class="effort" role="meter" aria-label="כמה מהר אתה רץ" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(effort * 100)}>
              <div class="effort__fill" style={{ height: `${Math.round(effort * 100)}%` }} />
              <span class="effort__icon" aria-hidden="true">🏃</span>
            </div>
          )}
          {nudge && phase === 'playing' && !paused && <div class="nudge" role="status">רוץ במקום! 🏃</div>}
          <div class="timebar" role="progressbar" aria-label={`נשארו ${formatTime(left)}`} aria-valuemin={0} aria-valuemax={ROUND_S} aria-valuenow={left}>
            <div class="timebar__fill" style={{ width: `${(left / ROUND_S) * 100}%` }} />
            <span class="timebar__icon" aria-hidden="true"><Zap size={18} fill="currentColor" /></span>
            <span class="timebar__text">{formatTime(left)}</span>
          </div>
          {fps > 0 && fps < 15 && <div class="play__slow">המכשיר איטי ({fps} fps). סגור אפליקציות ברקע</div>}
        </>
      )}
      {paused && phase === 'playing' && (
        <div class="overlay" role="dialog" aria-label="הושהה"><div>
          <div class="run__over-title">הושהה</div>
          <p style={{ fontSize: 'var(--fs-lg)', fontWeight: 700 }}>חזור לתוך הפריים וממשיכים</p>
        </div></div>
      )}
      {phase === 'over' && (
        <div class="results" role="dialog" aria-labelledby="res-t">
          <div class="results__confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i style={{ '--i': i } as never} />)}</div>
          <h1 id="res-t" class="results__title">{st.hits === 0 ? 'ריצה מושלמת!' : 'כל הכבוד!'}</h1>
          {result?.newRecord && <div class="results__rec">שיא חדש!</div>}
          <div class="results__score">{st.score.toLocaleString('he-IL')}</div>
          {result && <Medal kind={result.round.medal} size={110} ribbon label={{ none: 'בלי מדליה', bronze: 'מדליית ארד', silver: 'מדליית כסף', gold: 'מדליית זהב' }[result.round.medal]} />}
          {result && <div class="results__plus">+{formatTime(result.round.activeS)} להיום</div>}
          {result && <div class="results__kcal">🔥 כ־{kcal(result.round.activeS)} קלוריות <span>(הערכה)</span></div>}
          <div class="results__sub">{st.coins} מטבעות · {Math.floor(st.distance)} מ׳ · {st.hits === 0 ? 'בלי אף פגיעה' : `${st.hits} פגיעות`}</div>
          {result && <div class="results__goal"><ProgressRing value={Math.min(result.done, result.goal)} max={result.goal} size={96} ofLabel="מתוך" />
            <span>{result.done >= result.goal ? 'היום הוחתם! 🎉' : `עוד ${formatTime(result.goal - result.done)} להיום`}</span></div>}
          <div class="results__hands"><HandsMeter v={hands} /><span>ידיים למעלה לעוד ריצה</span></div>
          <Button size="lg" onClick={go}>עוד ריצה</Button>
          <Button variant="ghost" onClick={() => (location.hash = '')}><House size={20} aria-hidden="true" /> לבית</Button>
        </div>
      )}
    </div>
  );
}

/** Rough estimate: running in place ≈ 8 METs, 70 kg body; kcal = MET × 3.5 × kg / 200 per minute. */
function kcal(activeS: number) { return Math.round(8 * 3.5 * 70 / 200 * activeS / 60); }

function HandsMeter({ v }: { v: number }) {
  return <span class="hands" style={{ '--p': v } as never}><Hand size={28} aria-hidden="true" /></span>;
}

function draw(c: HTMLCanvasElement, v: HTMLVideoElement, lm?: { x: number; y: number; visibility?: number }[]) {
  const w = v.videoWidth, h = v.videoHeight;
  if (!w) return;
  if (c.width !== w) { c.width = w; c.height = h; }
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  if (!lm) return;
  g.lineWidth = Math.max(4, w / 120); g.lineCap = 'round';
  g.strokeStyle = '#ffc23d'; g.fillStyle = '#fff';
  for (const [a, b] of BONES) {
    if ((lm[a].visibility ?? 1) < 0.5 || (lm[b].visibility ?? 1) < 0.5) continue;
    g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke();
  }
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if ((lm[i].visibility ?? 1) < 0.5) continue;
    g.beginPath(); g.arc(lm[i].x * w, lm[i].y * h, g.lineWidth * 1.1, 0, Math.PI * 2); g.fill();
  }
}
