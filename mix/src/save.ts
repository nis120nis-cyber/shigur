// Save a file: through the claude.ai downloads capability when the app runs as an
// artifact (in the Claude iPhone app that opens the share sheet), else the phone's
// own share sheet, else a normal browser download. Always says what happened.

type Downloads = { save(r: { filename: string; data: Blob }): Promise<unknown> };
const host = (globalThis as any).claude as { use?: (n: string) => Promise<unknown> } | undefined;
let downloads: Downloads | null | undefined; // undefined: not known yet
if (host?.use) (host.use('downloads') as Promise<Downloads | null>).then((d) => (downloads = d), () => (downloads = null));
else downloads = null;

export type SaveOutcome = 'saved' | 'shared' | 'declined' | 'busy' | 'cancelled' | 'nowhere';

function canShareFile(f: File) {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

async function share(f: File): Promise<SaveOutcome | null> {
  if (!canShareFile(f)) return null;
  try {
    await navigator.share({ files: [f] });
    return 'shared';
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancelled' : null;
  }
}

/** Call straight from the tap (no await before it): sharing needs the tap. */
export async function saveFile(f: File): Promise<SaveOutcome> {
  if (downloads) {
    try {
      // A confirmation the viewer never answers should not leave the button stuck.
      const r = await Promise.race([downloads.save({ filename: f.name, data: f }).then(() => 'ok'), new Promise((ok) => setTimeout(() => ok('late'), 60000))]);
      if (r === 'ok') return 'saved';
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'declined') return 'declined';
      if (code === 'rate_limited') return 'busy';
      // anything else: this view can't save; try the share sheet
    }
  }
  const s = await share(f);
  if (s) return s;
  if (host?.use) return 'nowhere'; // inside claude.ai a plain download link does nothing
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'saved';
}

export const saveText: Record<SaveOutcome, string> = {
  saved: 'נשמר. אם נפתח תפריט שיתוף, בוחרים בו "שמירת סרטון" כדי שיופיע בתמונות.',
  shared: 'נשלח. אם בחרתם "שמירת סרטון" הוא נמצא באפליקציית תמונות.',
  declined: 'השמירה בוטלה.',
  busy: 'רגע, חלון שמירה כבר פתוח. מנסים שוב בעוד כמה שניות.',
  cancelled: 'השמירה בוטלה.',
  nowhere: 'כאן אי אפשר לשמור קבצים. פותחים את הקישור בדפדפן (Safari או Chrome) ושומרים משם.',
};
