import { useEffect, useRef, useState } from 'preact/hooks';
import { Heart, Pause } from 'lucide-preact';
import { Runner, type Action, type RunState } from '../game/runner3d';
import { Button } from '../ui';

const KEYS: Record<string, Action> = {
  ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right',
  ArrowUp: 'jump', w: 'jump', ' ': 'jump', ArrowDown: 'duck', s: 'duck',
};

export function Run({ demo = false }: { demo?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Runner>();
  const [st, setSt] = useState<RunState>({ score: 0, coins: 0, lives: 3, distance: 0, speed: 0, over: false });
  const [pop, setPop] = useState(0);
  const [hit, setHit] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const g = new Runner(host.current!, {
      autopilot: demo,
      onState: s => setSt(s),
      onCoin: () => setPop(p => p + 1),
      onHit: () => { setHit(h => h + 1); navigator.vibrate?.(120); },
    });
    game.current = g;
    const key = (e: KeyboardEvent) => { const a = KEYS[e.key]; if (a) { e.preventDefault(); g.act(a); } };
    // swipes for touch testing until body pose drives it
    let sx = 0, sy = 0;
    const ts = (e: TouchEvent) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; };
    const te = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
      g.act(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'jump' : 'duck');
    };
    addEventListener('keydown', key);
    host.current!.addEventListener('touchstart', ts, { passive: true });
    host.current!.addEventListener('touchend', te, { passive: true });
    return () => { removeEventListener('keydown', key); g.dispose(); };
  }, [demo, round]);

  return (
    <div class="run" dir="rtl">
      <div class="run__stage" ref={host} />
      {hit > 0 && <div class="run__hit" key={hit} aria-hidden="true" />}

      <div class="hud">
        <div class="hud__score" aria-label={`ניקוד ${st.score}`}>{st.score.toLocaleString('he-IL')}</div>
        <div class="hud__row">
          <div class="hud__coins" key={pop}><span class="hud__coin" aria-hidden="true" />{st.coins}</div>
          <div class="hud__lives" aria-label={`${st.lives} חיים`}>
            {[0, 1, 2].map(i => <Heart size={30} fill={i < st.lives ? '#ff4d5e' : 'transparent'} color="#fff" strokeWidth={2.5} />)}
          </div>
        </div>
      </div>
      <button class="icon-btn run__pause" aria-label="השהה"><Pause size={26} /></button>

      {!demo && st.distance < 25 && (
        <div class="run__hint">← → מחליפים נתיב · ↑ קפיצה · ↓ התכופפות</div>
      )}

      {st.over && (
        <div class="overlay">
          <div class="run__over">
            <div class="run__over-title">סוף הריצה</div>
            <div class="run__over-score">{st.score.toLocaleString('he-IL')}</div>
            <div class="run__over-sub">{st.coins} מטבעות · {Math.floor(st.distance)} מ׳</div>
            <Button size="lg" onClick={() => setRound(r => r + 1)}>עוד ריצה</Button>
          </div>
        </div>
      )}
    </div>
  );
}
