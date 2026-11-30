import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowRight, ChevronDown, Flame, Star } from 'lucide-preact';

/* ---------- Button ---------- */
type BtnProps = JSX.HTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
};
export function Button({ variant = 'primary', size = 'md', loading, children, class: c, ...rest }: BtnProps) {
  return (
    <button class={`btn btn--${variant} ${size === 'lg' ? 'btn--lg' : ''} ${c ?? ''}`} aria-busy={loading} {...rest}>
      {loading && <span class="btn__spin" aria-hidden="true" />}
      <span>{children}</span>
      {size === 'lg' && (
        <span class="btn__disc" aria-hidden="true"><ArrowRight size={28} strokeWidth={2.5} /></span>
      )}
    </button>
  );
}

export function IconButton({ label, children, ...rest }: JSX.HTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button class="icon-btn" aria-label={label} {...rest}>{children}</button>;
}

/* ---------- Chip ---------- */
export function Chip({ kind = 'neutral', children }: { kind?: 'neutral' | 'category' | 'badge' | 'streak'; children: ComponentChildren }) {
  return <span class={`chip chip--${kind}`}>{kind === 'streak' && <Flame size={18} aria-hidden="true" />}{children}</span>;
}

export function SelectChip({ value, options, onChange, label, unit = 'min' }:
  { value: number; options: number[]; onChange: (v: number) => void; label: string; unit?: string }) {
  // Native select under a styled chip: accessible everywhere, a sheet can replace it later.
  return (
    <label class="chip chip--select" style={{ position: 'relative' }}>
      <span class="sr-only">{label}</span>
      <span aria-hidden="true">{value} {unit}</span>
      <ChevronDown size={20} aria-hidden="true" />
      <select value={value} onChange={e => onChange(Number((e.target as HTMLSelectElement).value))}
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>
        {options.map(o => <option value={o}>{o} {unit}</option>)}
      </select>
    </label>
  );
}

/* ---------- ProgressRing / GoalCard ---------- */
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export { fmt as formatTime };

export function ProgressRing({ value, max, size = 120, ofLabel = 'of' }: { value: number; max: number; size?: number; ofLabel?: string }) {
  const stroke = size * 0.09, r = (size - stroke) / 2, C = 2 * Math.PI * r;
  const p = Math.min(1, value / max);
  return (
    <div class="ring" style={{ width: size, height: size }} role="progressbar"
      aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}
      aria-valuetext={`${fmt(value)} ${ofLabel} ${fmt(max)}`}>
      <svg width={size} height={size} aria-hidden="true">
        <circle class="ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" stroke-width={stroke} />
        <circle class="ring__fill" cx={size / 2} cy={size / 2} r={r} fill="none" stroke-width={stroke}
          stroke-linecap="round" stroke-dasharray={C} stroke-dashoffset={C * (1 - p)} />
      </svg>
      <div class="ring__label"><div class="ring__value">{fmt(value)}</div><div class="ring__of">{ofLabel} {fmt(max)}</div></div>
    </div>
  );
}

export function GoalCard({ hello, left, adds, value, max, ofLabel, size = 120 }:
  { hello: string; left: string; adds: string; value: number; max: number; ofLabel: string; size?: number }) {
  return (
    <div class="goal">
      <ProgressRing value={value} max={max} ofLabel={ofLabel} size={size} />
      <div>
        <div class="goal__hello">{hello}</div>
        <div class="goal__left">{left}</div>
        <div class="goal__adds">{adds}</div>
      </div>
    </div>
  );
}

/* ---------- GameCard / Carousel ---------- */
export function GameCard({ title, pitch, art, chips, selected, locked, onSelect, tabIndex }:
  { title: string; pitch: string; art: ComponentChildren; chips?: ComponentChildren; selected?: boolean; locked?: boolean; onSelect?: () => void; tabIndex?: number }) {
  return (
    <button class={`gcard ${locked ? 'gcard--locked' : ''}`} aria-pressed={selected} onClick={onSelect} tabIndex={tabIndex}>
      <div class="gcard__art" aria-hidden="true">{art}</div>
      <div class="gcard__shade" aria-hidden="true" />
      {chips && <div class="gcard__top">{chips}</div>}
      <h3 class="gcard__title">{title}</h3>
      <p class="gcard__pitch">{pitch}</p>
    </button>
  );
}

/** Horizontal snap carousel. The card in the middle is the current one (reported through onIndex);
 *  change `jump` to scroll to a card from outside. */
export function Carousel({ children, count, label, onIndex, jump }:
  { children: ComponentChildren; count: number; label: string; onIndex?: (i: number) => void; jump?: { to: number } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const on = () => {
      // the card whose centre is nearest the carousel's centre (works in RTL and LTR)
      const mid = el.getBoundingClientRect().left + el.clientWidth / 2;
      let best = 0, d = Infinity;
      Array.from(el.children).forEach((c, n) => { const r = c.getBoundingClientRect(); const dd = Math.abs(r.left + r.width / 2 - mid); if (dd < d) { d = dd; best = n; } });
      setI(best); onIndex?.(best);
    };
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, [count, onIndex]);
  useEffect(() => { if (jump) (ref.current!.children[jump.to] as HTMLElement)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }, [jump]);
  const go = (n: number) => (ref.current!.children[n] as HTMLElement)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  return (
    <div>
      <div class="carousel" ref={ref} aria-label={label} role="region">{children}</div>
      {count > 1 && <div class="dots">
        {Array.from({ length: count }, (_, n) => (
          <button aria-label={`${n + 1} / ${count}`} aria-current={n === i} onClick={() => go(n)} />
        ))}
      </div>}
    </div>
  );
}

/* ---------- Medal ---------- */
export type MedalKind = 'none' | 'bronze' | 'silver' | 'gold';
const MEDAL_FILL: Record<MedalKind, [string, string]> = {
  none: ['#e9dccd', '#bfae9c'], bronze: ['#e09a5c', '#9c5a26'], silver: ['#e4e9ef', '#8d98a6'], gold: ['#ffd65a', '#c88a0a'],
};
export function Medal({ kind, size = 44, label, ribbon }: { kind: MedalKind; size?: number; label?: string; ribbon?: boolean }) {
  if (!ribbon) return (
    <span class={`medal medal--${kind}`} style={{ width: size, height: size }} role="img" aria-label={label ?? kind}>
      <Star size={size * 0.55} fill="currentColor" strokeWidth={0} />
    </span>
  );
  const [hi, lo] = MEDAL_FILL[kind];
  // our own medal: purple ribbon, outlined disc, star
  return (
    <svg class="medal-big" width={size} height={size * 1.35} viewBox="0 0 100 135" role="img" aria-label={label ?? kind}>
      <path d="M22 0h22l14 46H36z" fill="#6d3fb8" stroke="var(--c-ink)" stroke-width="4" stroke-linejoin="round" />
      <path d="M78 0H56L42 46h22z" fill="#8a5bd6" stroke="var(--c-ink)" stroke-width="4" stroke-linejoin="round" />
      <circle cx="50" cy="88" r="40" fill={lo} stroke="var(--c-ink)" stroke-width="5" />
      <circle cx="50" cy="85" r="33" fill={hi} />
      <circle cx="50" cy="85" r="25" fill="none" stroke={lo} stroke-width="4" />
      <path d="M50 66l5.6 11.6 12.8 1.7-9.3 8.9 2.3 12.6L50 94.8 38.6 100.8l2.3-12.6-9.3-8.9 12.8-1.7z" fill={lo} />
    </svg>
  );
}

/* ---------- Calendar ---------- */
export function StreakCalendar({ year, month, stamped, today, weekdays, weekStart }:
  { year: number; month: number; stamped: Set<number>; today: number; weekdays: string[]; weekStart: 0 | 1 }) {
  const first = new Date(year, month, 1).getDay();
  const offset = (first - weekStart + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, d) => d + 1)];
  while (cells.length % 7) cells.push(null);
  const rows = Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
  const wd = [...weekdays.slice(weekStart), ...weekdays.slice(0, weekStart)];
  return (
    <table class="cal" aria-label={new Date(year, month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}>
      <thead><tr>{wd.map(w => <th scope="col">{w}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr>{r.map(d => {
        if (!d) return <td />;
        const cls = stamped.has(d) ? 'is-stamped' : d > today ? 'is-future' : 'is-missed';
        return <td class={`${cls} ${d === today ? 'is-today' : ''}`}><span aria-label={new Date(year, month, d).toLocaleDateString()}>{d}</span></td>;
      })}</tr>)}</tbody>
    </table>
  );
}

/* ---------- Cue / Toast ---------- */
export const Cue = ({ children }: { children: ComponentChildren }) => <div class="cue" aria-live="assertive">{children}</div>;
export const Toast = ({ kind = 'info', children }: { kind?: 'info' | 'warning'; children: ComponentChildren }) =>
  <div class={`toast ${kind === 'warning' ? 'toast--warning' : ''}`} role="status">{children}</div>;
