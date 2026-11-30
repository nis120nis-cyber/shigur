// Our own scene art: a sunrise canyon. Flat shapes only, drawn from scratch.
export function CanyonArt() {
  return (
    <svg viewBox="0 0 300 440" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--c-sky-top)" />
          <stop offset=".55" stop-color="var(--c-sky-mid)" />
          <stop offset="1" stop-color="var(--c-sky-low)" />
        </linearGradient>
        <linearGradient id="path" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f3c48f" />
          <stop offset="1" stop-color="var(--c-sand)" />
        </linearGradient>
      </defs>
      <rect width="300" height="440" fill="url(#sky)" />
      <circle cx="150" cy="200" r="46" fill="#ffe3a3" />
      <circle cx="150" cy="200" r="70" fill="#ffe3a3" opacity=".25" />
      {/* far mesas */}
      <path d="M0 210 L40 210 L52 180 L95 180 L104 210 L300 210 L300 260 L0 260Z" fill="#a8466f" opacity=".7" />
      <path d="M190 210 L205 170 L250 170 L262 210Z" fill="#a8466f" opacity=".7" />
      {/* canyon walls */}
      <path d="M0 150 L70 165 L95 230 L118 440 L0 440Z" fill="var(--c-rock)" />
      <path d="M0 150 L70 165 L80 190 L0 185Z" fill="#d97447" />
      <path d="M300 140 L232 160 L205 230 L182 440 L300 440Z" fill="var(--c-rock)" />
      <path d="M300 140 L232 160 L222 186 L300 180Z" fill="#d97447" />
      <path d="M0 300 L104 330 L118 440 L0 440Z" fill="var(--c-rock-dark)" opacity=".55" />
      <path d="M300 290 L196 330 L182 440 L300 440Z" fill="var(--c-rock-dark)" opacity=".55" />
      {/* running path with three lanes */}
      <path d="M140 230 L160 230 L230 440 L70 440Z" fill="url(#path)" />
      <path d="M146.7 230 L123 440 M153.3 230 L177 440" stroke="#d99a5e" stroke-width="3" stroke-dasharray="10 14" />
      {/* obstacles: rock arch (duck) and cactus (jump) */}
      <path d="M135 262 q15 -22 30 0 v6 h-6 q-9 -12 -18 0 h-6z" fill="var(--c-rock-dark)" />
      <g transform="translate(118 330)" fill="#3f7d4a">
        <rect x="8" y="0" width="12" height="44" rx="6" />
        <rect x="0" y="12" width="8" height="18" rx="4" />
        <rect x="20" y="6" width="8" height="18" rx="4" />
      </g>
      {/* sun-coins */}
      {[[176, 300], [182, 330], [190, 366]].map(([x, y]) => (
        <g><circle cx={x} cy={y} r="9" fill="var(--c-badge)" /><circle cx={x} cy={y} r="5" fill="#ffe3a3" /></g>
      ))}
    </svg>
  );
}

// Placeholder art for future games: a colour block plus a simple motif.
export function PlainArt({ hue, motif }: { hue: string; motif: 'notes' | 'wings' }) {
  return (
    <svg viewBox="0 0 300 440" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
      <rect width="300" height="440" fill={hue} />
      {motif === 'notes'
        ? [60, 150, 240].map((x, i) => <circle cx={x} cy={150 + i * 40} r="26" fill="#fff" opacity=".85" />)
        : <path d="M80 200 q70 -80 140 0 q-70 -30 -140 0z" fill="#fff" opacity=".85" />}
    </svg>
  );
}

// Body outline for camera setup: a simple standing figure, drawn here.
export function Silhouette({ ok }: { ok: boolean }) {
  return (
    <svg class={`sil ${ok ? 'is-ok' : ''}`} viewBox="0 0 200 520" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path d="M100 18c20 0 34 15 34 35s-14 37-34 37-34-17-34-37 14-35 34-35z
        M62 104c10-6 24-9 38-9s28 3 38 9l26 18c8 5 12 13 12 22l2 120c0 9-6 15-13 15s-12-6-13-14l-6-100-6 4v120l12 168c1 11-7 20-18 20-10 0-17-7-18-17l-11-150h-4l-11 150c-1 10-8 17-18 17-11 0-19-9-18-20l12-168V154l-6-4-6 100c-1 8-6 14-13 14s-13-6-13-15l2-120c0-9 4-17 12-22z" />
    </svg>
  );
}
