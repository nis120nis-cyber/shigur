import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Clapperboard, Wand2 } from 'lucide-preact';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import './tokens.css';
import './styles.css';
import { resumeJobs } from './jobs';
import { prepare } from './engine/pose';
import { Draft, Mix } from './pages/Mix';
import { Library } from './pages/Library';
import { Result } from './pages/Result';

function useHash() {
  const [h, setH] = useState(location.hash || '#mix');
  useEffect(() => {
    const f = () => {
      setH(location.hash || '#mix');
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
}

function App() {
  const hash = useHash();
  const [draft, setDraft] = useState<Draft>({ background: 'video', keepAudio: true, hd: false });
  useEffect(() => {
    resumeJobs();
    // Start loading the pose model now, so it is ready by the time the user taps Create.
    setTimeout(() => prepare(() => {}).catch(() => {}), 1500);
  }, []);

  const m = hash.match(/^#v-([\w-]+)$/);
  const tab = hash === '#library' || m ? 'library' : 'mix';
  const page = m ? (
    <Result id={m[1]} onRemix={(d) => setDraft({ ...draft, ...d })} />
  ) : tab === 'library' ? (
    <Library />
  ) : (
    <Mix draft={draft} setDraft={setDraft} />
  );

  return (
    <>
      {page}
      <nav class="tabs" aria-label="ניווט">
        <a href="#mix" aria-current={tab === 'mix' ? 'page' : undefined}>
          <Wand2 size={22} aria-hidden="true" />
          מיקס
        </a>
        <a href="#library" aria-current={tab === 'library' ? 'page' : undefined}>
          <Clapperboard size={22} aria-hidden="true" />
          הסרטונים שלי
        </a>
      </nav>
    </>
  );
}

render(<App />, document.getElementById('app')!);
