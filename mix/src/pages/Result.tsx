import { useEffect, useState } from 'preact/hooks';
import { ArrowRight, Download, RotateCcw, Share2, Trash2, Wand2 } from 'lucide-preact';
import { Job, deleteJob, getJob, onChange } from '../db';
import { useBlobUrl, BlobImg } from '../ui/BlobImg';
import { errText, etaText, stageText } from '../copy';
import type { Draft } from './Mix';
import { retry } from '../jobs';
import { unlockAudio } from '../engine/audio';
import { saveFile, saveText } from '../save';

export function Result(props: { id: string; onRemix: (d: Partial<Draft>) => void }) {
  const [job, setJob] = useState<Job | null | undefined>(undefined);
  useEffect(() => {
    const load = () => getJob(props.id).then((j) => setJob(j ?? null));
    load();
    return onChange(load);
  }, [props.id]);
  const url = useBlobUrl(job?.output);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState<string>();

  if (job === undefined) return <main class="page dark" />;
  if (job === null)
    return (
      <main class="page dark">
        <div class="empty">
          <p>הסרטון הזה לא נמצא במכשיר.</p>
          <a class="btn-primary" href="#library">
            לסרטונים שלי
          </a>
        </div>
      </main>
    );

  const ext = (job.output?.type || '').includes('webm') ? 'webm' : 'mp4';
  const file = () => new File([job.output!], `mix-${job.id.slice(0, 8)}.${ext}`, { type: job.output!.type || 'video/mp4' });
  const [saving, setSaving] = useState(false);
  async function save() {
    if (saving) return;
    setNote(undefined);
    setSaving(true);
    try {
      setNote(saveText[await saveFile(file())]);
    } catch {
      setNote(saveText.nowhere);
    } finally {
      setSaving(false);
    }
  }
  const canShare = typeof navigator.canShare === 'function' && job.output && navigator.canShare({ files: [file()] });

  return (
    <main class="page dark result">
      <header class="bar">
        <a class="icon-btn" href="#library" aria-label="חזרה">
          <ArrowRight size={22} />
        </a>
        <h1>{job.status === 'done' ? 'הסרטון מוכן' : job.status === 'failed' ? 'היצירה נכשלה' : 'יוצרים את הסרטון'}</h1>
        <span />
      </header>

      <div class="stage">
        {job.status === 'done' && url ? (
          <video src={url} controls autoplay loop playsInline />
        ) : (
          <div class="waiting">
            <BlobImg blob={job.thumb} alt="" class="blur" />
            <div class="waiting-info">
              {job.status === 'failed' ? (
                <p role="alert">{errText(job.error)}</p>
              ) : (
                <>
                  <p class="pct" aria-hidden="true">
                    {job.progress ?? 0}
                    <small>%</small>
                  </p>
                  <div class="bar-track" role="progressbar" aria-label="התקדמות" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress ?? 0}>
                    <div class="bar-fill" style={{ width: `${Math.max(2, job.progress ?? 0)}%` }} />
                  </div>
                  <p class="stage-line">{job.status === 'queued' ? 'ממתין בתור' : stageText[job.stage ?? ''] ?? 'מתחילים'}</p>
                  {job.status === 'processing' && <p class="eta">{etaText(job.etaS)}</p>}
                  <p class="muted small">הסרטון נוצר כאן במכשיר. משאירים את המסך פתוח ולא עוברים לאפליקציה אחרת.</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>


      {note && (
        <p class="muted center small" role="status">
          {note}
        </p>
      )}
      <div class="actions">
        {job.status === 'done' && job.output && (
          <>
            <button class="btn" onClick={save} disabled={saving}>
              <Download size={18} aria-hidden="true" /> {saving ? 'שומרים…' : 'שמירה'}
            </button>
            {canShare && (
              <button class="btn" onClick={() => navigator.share({ files: [file()] }).catch(() => {})}>
                <Share2 size={18} aria-hidden="true" /> שיתוף
              </button>
            )}
          </>
        )}
        {job.status === 'failed' && (
          <button class="btn" onClick={() => { unlockAudio(); retry(job.id); }}>
            <RotateCcw size={18} aria-hidden="true" /> לנסות שוב
          </button>
        )}
        <button
          class="btn"
          onClick={() => {
            props.onRemix({ motionId: job.motionId, characterId: job.characterId, ...job.settings });
            location.hash = '#mix';
          }}
        >
          <Wand2 size={18} aria-hidden="true" /> {job.status === 'failed' ? 'לשנות ולנסות' : 'עוד אחד כזה'}
        </button>
        {sure ? (
          <button
            class="btn danger"
            onClick={async () => {
              await deleteJob(job.id);
              location.hash = '#library';
            }}
          >
            <Trash2 size={18} aria-hidden="true" /> כן, למחוק
          </button>
        ) : (
          <button class="btn ghost" onClick={() => setSure(true)}>
            <Trash2 size={18} aria-hidden="true" /> מחיקה
          </button>
        )}
      </div>
    </main>
  );
}
