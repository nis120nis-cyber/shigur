import { useState } from 'preact/hooks';
import { Settings, Pause } from 'lucide-preact';
import { Button, IconButton, Chip, SelectChip, GoalCard, ProgressRing, GameCard, Carousel, Medal, StreakCalendar, Cue, Toast } from '../ui';
import { CanyonArt, PlainArt } from '../ui/art';

const sec = { display: 'grid', gap: 'var(--sp-4)', padding: 'var(--sp-5) var(--gutter)' } as const;
const row = { display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-3)', alignItems: 'center' } as const;

export function Design() {
  const [len, setLen] = useState(10);
  const [sel, setSel] = useState(0);
  const [loading, setLoading] = useState(false);
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', paddingBottom: 64 }}>
      <header style={sec}><h1 style={{ margin: 0, fontSize: 'var(--fs-display)', fontWeight: 800 }}>מערכת העיצוב</h1>
        <p style={{ margin: 0, color: 'var(--c-text-muted)' }}>כל הרכיבים במצב בודד. טוקנים מ־replica/design/tokens.json.</p></header>

      <section style={sec}><h2>כפתורים</h2>
        <div style={row}>
          <Button>התחל</Button>
          <Button variant="secondary">הגדרות</Button>
          <Button variant="ghost">דלג</Button>
          <Button variant="danger">צא</Button>
          <Button disabled>לא זמין</Button>
          <Button loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}>טוען</Button>
          <IconButton label="הגדרות"><Settings size={26} /></IconButton>
          <IconButton label="השהה"><Pause size={26} /></IconButton>
        </div>
        <Button size="lg">כל בוקר, בלי הגבלה</Button>
      </section>

      <section style={sec}><h2>צ׳יפים</h2>
        <div style={row}>
          <SelectChip label="אורך האימון" value={len} options={[5, 10, 20]} onChange={setLen} unit="דק׳" />
          <Chip kind="category">קרדיו · 2 דק׳</Chip>
          <Chip kind="badge">שיא בהתחלה ובסוף</Chip>
          <Chip kind="streak">4 ימים ברצף</Chip>
          <Chip>1 דק׳</Chip>
        </div>
      </section>

      <section style={sec}><h2>מטרה יומית</h2>
        <div style={row}>
          <ProgressRing value={0} max={180} ofLabel="מתוך" />
          <ProgressRing value={95} max={180} ofLabel="מתוך" />
          <ProgressRing value={180} max={180} ofLabel="מתוך" />
        </div>
        <GoalCard hello="בוקר טוב · יום 1" left="עוד 1:25 להיום" adds="ריצת הקניון מוסיפה 2 דק׳" value={95} max={180} ofLabel="מתוך" />
      </section>

      <section style={{ ...sec, paddingInline: 0 }}><h2 style={{ paddingInline: 'var(--gutter)' }}>כרטיסי משחק</h2>
        <Carousel count={3} label="משחקים">
          <GameCard title="ריצת הקניון" pitch="קופצים, מתכופפים, נוטים. עד הזריחה." art={<CanyonArt />}
            chips={<><Chip kind="category">קרדיו · 2 דק׳</Chip></>} selected={sel === 0} onSelect={() => setSel(0)} />
          <GameCard title="קצב החול" pitch="מגיעים, כורעים וקופצים על הביט." art={<PlainArt hue="#6d3fb8" motif="notes" />}
            chips={<Chip kind="category">קצב · 1 דק׳</Chip>} selected={sel === 1} onSelect={() => setSel(1)} />
          <GameCard title="נשר" pitch="מנופפים בידיים ועפים בין הצוקים." art={<PlainArt hue="#1f7a4d" motif="wings" />}
            chips={<Chip kind="badge">בקרוב</Chip>} locked selected={sel === 2} onSelect={() => setSel(2)} />
        </Carousel>
      </section>

      <section style={sec}><h2>מדליות</h2>
        <div style={row}><Medal kind="none" label="אין" /><Medal kind="bronze" label="ארד" /><Medal kind="silver" label="כסף" /><Medal kind="gold" label="זהב" /></div>
      </section>

      <section style={sec}><h2>לוח שנה</h2>
        <div style={{ background: 'var(--c-surface)', borderRadius: 'var(--r-xl)', padding: 'var(--sp-4)', boxShadow: 'var(--sh-card)' }}>
          <StreakCalendar year={2026} month={10} today={30} stamped={new Set([3, 4, 5, 9, 12, 13, 14, 15, 27, 28, 29, 30])}
            weekdays={['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש']} weekStart={0} />
        </div>
      </section>

      <section style={sec}><h2>אות פתיחה, שכבת השהיה והודעות</h2>
        <div style={{ position: 'relative', height: 260, borderRadius: 'var(--r-xl)', overflow: 'hidden' }}>
          <CanyonArt />
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><Cue>רוץ!</Cue></div>
        </div>
        <div style={{ position: 'relative', height: 200, borderRadius: 'var(--r-xl)', overflow: 'hidden' }}>
          <CanyonArt />
          <div class="overlay"><div><div style={{ fontSize: 'var(--fs-xl)', fontWeight: 700 }}>הושהה</div><p>חזור לתוך הפריים כדי להמשיך</p><Button>המשך</Button></div></div>
        </div>
        <div style={row}><Toast>מצוין, רואים אותך מכף רגל ועד ראש</Toast><Toast kind="warning">קצת חשוך. תדליק אור?</Toast></div>
      </section>
    </main>
  );
}
