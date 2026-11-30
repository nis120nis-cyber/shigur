// S04 home hub: today's goal, streak, session length, game carousel, Start.
import { useState } from 'preact/hooks';
import { Lock } from 'lucide-preact';
import { store, GAMES as ALL_GAMES, localDate } from '../data/store';

// only games that really exist are shown; new ones appear here once they are built
const GAMES = ALL_GAMES.filter(g => g.ready);
import { Button, Chip, SelectChip, GoalCard, GameCard, Carousel, Medal, formatTime } from '../ui';
import { CanyonArt } from '../ui/art';
import { TvButton } from '../ui/TvHelp';
import { worldCard, type WorldId } from '../game/worlds';

const WEEK = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

function greeting(h = new Date().getHours()) {
  return h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
}

export function Home() {
  const s = store();
  const [len, setLen] = useState(s.data.profile.sessionMin);
  const [sel, setSel] = useState(0);
  const [jump, setJump] = useState<{ to: number }>();
  const firstReady = GAMES.findIndex(g => g.ready);
  const today = localDate();
  const goal = s.goalS();
  const done = s.activeToday(today);
  const left = Math.max(0, goal - done);
  const game = GAMES[sel];
  const streak = s.streak(today);
  const best = s.data.bests[game.id];

  // this week, Sunday first
  const now = new Date();
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + i);
    const ymd = localDate(d);
    return { label: WEEK[i], stamped: s.isStamped(ymd), today: ymd === today, future: d > now && ymd !== today };
  });

  return (
    <main class="home">
      <div class="home__brand">
        <span class="home__logo" aria-hidden="true"><CanyonArt /></span>
        <div><div class="home__name">ריצת הקניון</div><div class="home__tag">5 דקות של תנועה, כל בוקר</div></div>
      </div>
      <header class="home__top">
        <SelectChip label="אורך האימון היומי" value={len} options={[5, 10, 20]} unit="דק׳"
          onChange={v => { setLen(v); s.setSessionMin(v); }} />
        <TvButton />
        <Chip kind="streak">{streak} {streak === 1 ? 'יום' : 'ימים'} ברצף</Chip>
      </header>

      <div class="home__pad">
        <GoalCard
          hello={`${greeting()} · יום ${s.dayNumber(today)}`}
          left={left > 0 ? `עוד ${formatTime(left)} להיום` : 'היום הוחתם! 🎉'}
          adds={game.ready ? `${game.title} מוסיפה עד ${game.lengthMin} דק׳` : 'המשחק הזה יגיע בקרוב'}
          value={Math.min(done, goal)} max={goal} ofLabel="מתוך" size={104} />
        <ol class="week" aria-label="השבוע">
          {week.map(d => (
            <li class={`${d.stamped ? 'is-stamped' : ''} ${d.today ? 'is-today' : ''} ${d.future ? 'is-future' : ''}`}
              aria-label={`${d.label}${d.stamped ? ' – הוחתם' : ''}${d.today ? ' – היום' : ''}`}>{d.label}</li>
          ))}
        </ol>
      </div>

      {/* roving focus: only the current card is in the Tab order; arrow keys move between cards */}
      <div onKeyDown={e => {
        const next = (dir: number) => { const n = Math.max(0, Math.min(GAMES.length - 1, sel + dir)); setSel(n); setJump({ to: n }); requestAnimationFrame(() => (document.querySelectorAll('.gcard')[n] as HTMLElement)?.focus({ preventScroll: true })); };
        const rtl = document.dir === 'rtl' || document.documentElement.dir === 'rtl';
        if (e.key === 'ArrowLeft') { e.preventDefault(); next(rtl ? 1 : -1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); next(rtl ? -1 : 1); }
      }}>
      <Carousel count={GAMES.length} label="משחקים" onIndex={setSel} jump={jump}>
        {GAMES.map((g, i) => (
          <GameCard key={g.id} title={g.title} pitch={g.pitch} selected={sel === i} locked={!g.ready}
            onSelect={() => { setSel(i); setJump({ to: i }); }} tabIndex={sel === i ? 0 : -1}
            art={<img src={g.id === 'canyon' ? import.meta.env.BASE_URL + 'backdrop/canyon.jpg' : worldCard(g.id as WorldId)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            chips={g.ready ? <Chip kind="category">{g.kind} · {g.lengthMin} דק׳</Chip> : <Chip kind="badge"><Lock size={14} aria-hidden="true" /> בקרוב</Chip>} />
        ))}
      </Carousel>
      </div>

      <div class="home__pad home__bottom">
        <div class="home__best">
          {best ? <><Medal kind={best.medal} size={32} label={best.medal} /> השיא שלך: {best.score.toLocaleString('he-IL')}</>
            : game.ready ? <>עוד לא שיחקת · ארד ב־{game.medals[0]}</> : <>&nbsp;</>}
        </div>
        {!game.ready && (
          <div class="home__locked" role="status">
            🔒 {game.title} יגיע בקרוב. בינתיים משחקים ב{GAMES[firstReady].title}.
            <button class="home__back" onClick={() => setJump({ to: firstReady })}>חזרה ל{GAMES[firstReady].title}</button>
          </div>
        )}
        {game.ready && <Button size="lg" onClick={() => (location.hash = `#/play?w=${game.id}`)}>
          {left > 0 ? 'התחל' : 'עוד סיבוב'}
        </Button>}
        <p class="home__privacy">המצלמה עובדת רק על המכשיר. שום תמונה לא נשמרת.</p>
      </div>
    </main>
  );
}
