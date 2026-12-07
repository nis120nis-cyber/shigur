import { useEffect, useRef, useState } from 'preact/hooks';
import { Check, Plus, Trash2 } from 'lucide-preact';
import { Asset, AssetKind, deleteAsset, listAssets, newId, onChange, putAsset } from '../db';
import { MediaError, readClip, readPhoto } from '../media';
import { errText } from '../copy';
import { Sheet } from './Sheet';
import { BlobImg } from './BlobImg';

const text = {
  clip: {
    title: 'סרטון התנועה',
    add: 'העלאת סרטון',
    hint: 'אדם אחד שרואים אותו מכף רגל ועד ראש, עד 30 שניות.',
    empty: 'עוד אין סרטונים. מעלים ריקוד, תנועה או כל קטע שבו מישהו זז.',
    accept: 'video/*',
  },
  photo: {
    title: 'הדמות',
    add: 'העלאת תמונה',
    hint: 'גוף שלם מכף רגל ועד ראש, פנים למצלמה, הידיים פתוחות לצדדים (כמו האות A או T) עם רווח בין היד לגוף, רקע פשוט. ידיים צמודות לגוף לא יעבדו.',
    empty: 'עוד אין דמויות. מעלים תמונה שלכם, של חבר (ברשותו) או דמות שציירתם.',
    accept: 'image/*',
  },
};

export function Picker(props: { kind: AssetKind; selected?: string; onPick: (id: string) => void; onClose: () => void }) {
  const t = text[props.kind];
  const [items, setItems] = useState<Asset[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const load = () => listAssets(props.kind).then(setItems);
    load();
    return onChange(load);
  }, [props.kind]);

  async function add(file?: File) {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const meta = props.kind === 'clip' ? await readClip(file) : await readPhoto(file);
      const id = newId();
      try {
        await putAsset({ id, kind: props.kind, blob: file, name: file.name, createdAt: Date.now(), ...meta });
      } catch (e) {
        console.warn('store failed', e);
        throw new MediaError('store_failed');
      }
      props.onPick(id);
    } catch (e) {
      console.warn('add failed', e);
      setError(errText(e instanceof MediaError ? e.message : props.kind === 'clip' ? 'clip_unreadable' : 'photo_unreadable'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <Sheet title={t.title} onClose={props.onClose}>
      <p class="muted">{t.hint}</p>
      <input ref={input} type="file" accept={t.accept} hidden onChange={(e) => add(e.currentTarget.files?.[0])} />
      {error && (
        <p class="alert" role="alert">
          {error}
        </p>
      )}
      <div class="pick-grid">
        <button class="pick-add" disabled={busy} onClick={() => input.current?.click()}>
          <Plus size={28} />
          <span>{busy ? 'בודקים…' : t.add}</span>
        </button>
        {items?.map((a) => (
          <div class={`pick-item ${a.id === props.selected ? 'on' : ''}`} key={a.id}>
            <button class="pick-main" aria-pressed={a.id === props.selected} onClick={() => props.onPick(a.id)}>
              <BlobImg blob={a.thumb} alt={a.name} />
              {a.durationS != null && <span class="tag">{Math.round(a.durationS)} שנ׳</span>}
              {a.id === props.selected && (
                <span class="check">
                  <Check size={16} />
                </span>
              )}
            </button>
            <button class="pick-del" aria-label={`מחיקת ${a.name}`} onClick={() => deleteAsset(a.id)}>
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      {items?.length === 0 && <p class="muted center">{t.empty}</p>}
    </Sheet>
  );
}
