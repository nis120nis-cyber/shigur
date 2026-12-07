import { useEffect, useState } from 'preact/hooks';
import { AlertTriangle, Film } from 'lucide-preact';
import { Job, listJobs, onChange } from '../db';
import { BlobImg } from '../ui/BlobImg';
import { statusText } from '../copy';

export function useJobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    const load = () => listJobs().then(setJobs);
    load();
    return onChange(load);
  }, []);
  return jobs;
}

export function Progress(props: { job: Job }) {
  const { job } = props;
  if (job.status === 'done') return null;
  if (job.status === 'failed')
    return (
      <span class="badge bad">
        <AlertTriangle size={14} aria-hidden="true" /> {statusText.failed}
      </span>
    );
  const p = job.progress ?? 0;
  return (
    <span class="badge">
      {statusText[job.status]}
      {job.status === 'processing' && p > 0 ? ` ${p}%` : '…'}
    </span>
  );
}

export function Library() {
  const jobs = useJobs();
  return (
    <main class="page">
      <header class="bar">
        <h1>הסרטונים שלי</h1>
      </header>
      {jobs === null && <div class="lib-grid">{[0, 1, 2, 3].map((i) => <div class="lib-card ph" key={i} />)}</div>}
      {jobs?.length === 0 && (
        <div class="empty">
          <Film size={40} aria-hidden="true" />
          <p>עוד לא יצרתם סרטון.</p>
          <a class="btn-primary" href="#/">
            ליצירה הראשונה
          </a>
        </div>
      )}
      {!!jobs?.length && (
        <ul class="lib-grid">
          {jobs.map((j) => (
            <li key={j.id}>
              <a class="lib-card" href={`#/library/${j.id}`} aria-label={`סרטון מ־${new Date(j.createdAt).toLocaleString('he-IL')}`}>
                <BlobImg blob={j.thumb} alt="" />
                <Progress job={j} />
                {j.demo && <span class="tag">הדגמה</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
