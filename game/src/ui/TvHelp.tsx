// S10: how to put the game on the TV. The phone stays the camera; screen mirroring shows the game on the TV.
import { Tv, X } from 'lucide-preact';
import { useState } from 'preact/hooks';

const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);

export function TvButton({ label = 'טלוויזיה' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class="tv-btn" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: איך משחקים על הטלוויזיה`}><Tv size={22} aria-hidden="true" /><span class="tv-btn__label">{label}</span></button>
      {open && <TvSheet onClose={() => setOpen(false)} />}
    </>
  );
}

export function TvSheet({ onClose }: { onClose: () => void }) {
  return (
    <div class="sheet-scrim" onClick={onClose}>
      <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="tv-t" onClick={e => e.stopPropagation()}>
        <button class="sheet__x" aria-label="סגור" onClick={onClose}><X size={22} /></button>
        <h2 id="tv-t"><Tv size={26} aria-hidden="true" /> משחקים על הטלוויזיה</h2>
        <p class="sheet__lead">הטלפון נשאר המצלמה, והטלוויזיה מציגה את המשחק בגדול.</p>
        {isApple ? (
          <ol>
            <li>מחברים את האייפון והטלוויזיה (Apple TV או טלוויזיה עם AirPlay) לאותה רשת Wi‑Fi.</li>
            <li>מושכים מהפינה הימנית העליונה למטה, למרכז הבקרה.</li>
            <li>לוחצים <b>שיקוף מסך</b> (Screen Mirroring), שני מלבנים חופפים, ובוחרים את הטלוויזיה.</li>
            <li>מסובבים את הטלפון לרוחב ומעמידים אותו מתחת לטלוויזיה, כשהמצלמה פונה אליכם.</li>
          </ol>
        ) : (
          <ol>
            <li>מחברים את הטלפון והטלוויזיה (Chromecast או Smart TV) לאותה רשת Wi‑Fi.</li>
            <li>מושכים מלמעלה למטה פעמיים, להגדרות המהירות.</li>
            <li>לוחצים <b>Smart View</b>, <b>Cast</b> או <b>שיקוף מסך</b>, ובוחרים את הטלוויזיה.</li>
            <li>מסובבים את הטלפון לרוחב ומעמידים אותו מתחת לטלוויזיה, כשהמצלמה פונה אליכם.</li>
          </ol>
        )}
        <p class="sheet__tip">טיפ: שיקוף מסך מוסיף מעט השהיה. אם הטלוויזיה במצב <b>Game Mode</b>, מפעילים אותו, וזה מקצר אותה.</p>
        <button class="btn btn--primary" style={{ width: '100%' }} onClick={onClose}>הבנתי</button>
      </section>
    </div>
  );
}
