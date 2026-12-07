import { useEffect, useState } from 'preact/hooks';
import { ArrowRight, Download, RotateCcw, Share2, Trash2, Wand2 } from 'lucide-preact';
import { Job, deleteJob, getJob, onChange } from '../db';
import { useBlobUrl, BlobImg } from '../ui/BlobImg';
import { Progress } from './Library';
import { errText } from '../copy';
import type { Draft } from './Mix';
import { retry } from '../jobs';

export function Result(props: { id: string; onRemix: (d: Partial<Draft>) => void }) {
  const [job, setJob] = useState<Job | null | undefined>(undefined);
  useEffect(() => {
    const load = () => getJob(props.id).then((j) => setJob(j ?? null));
    load();
    return onChange(load);
  }, [props.id]);
  const url = useBlobUrl(job?.output);

  if (job === undefined) return <main class="page dark" />;
  if (job === null)
    return (
      <main class="page dark">
        <div class="empty">
          <p>הסרטון הזה לא נמצא במכשיר.</p>
          <a class="btn-primary" href="#/library">
            לסרטונים שלי
          </a>
        </div>
      </main>
    );

  const file = () => new File([job.output!], `mix-${job.id.slice(0, 8)}.mp4`, { type: job.output!.type || 'video/mp4' });
  const canShare = typeof navigator.canShare === 'function' && job.output && navigator.canShare({ files: [file()] });

  return (
    <main class="page dark result">
      <header class="bar">
        <a class="icon-btn" href="#/library" aria-label="חזרה">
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
                  <div class="bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress ?? undefined}>
                    <div class="bar-fill" style={{ width: `${Math.max(4, job.progress ?? 4)}%` }} />
                  </div>
                  <Progress job={job} />
                  <p class="muted small">הסרטון נוצר כאן במכשיר. בערך פעמיים מאורך הסרטון. משאירים את המסך פתוח.</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>


      <div class="actions">
        {job.status === 'done' && job.output && (
          <>
            <a class="btn" href={url} download={file().name}>
              <Download size={18} aria-hidden="true" /> שמירה
            </a>
            {canShare && (
              <button class="btn" onClick={() => navigator.share({ files: [file()] }).catch(() => {})}>
                <Share2 size={18} aria-hidden="true" /> שיתוף
              </button>
            )}
          </>
        )}
        {job.status === 'failed' && (
          <button class="btn" onClick={() => retry(job.id)}>
            <RotateCcw size={18} aria-hidden="true" /> לנסות שוב
          </button>
        )}
        <button
          class="btn"
          onClick={() => {
            props.onRemix({ motionId: job.motionId, characterId: job.characterId, ...job.settings });
            location.hash = '#/';
          }}
        >
          <Wand2 size={18} aria-hidden="true" /> {job.status === 'failed' ? 'לשנות ולנסות' : 'עוד אחד כזה'}
        </button>
        <button
          class="btn ghost"
          onClick={async () => {
            if (confirm('למחוק את הסרטון מהמכשיר?')) {
              await deleteJob(job.id);
              location.hash = '#/library';
            }
          }}
        >
          <Trash2 size={18} aria-hidden="true" /> מחיקה
        </button>
      </div>
    </main>
  );
}
