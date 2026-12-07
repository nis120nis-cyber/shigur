import { useEffect, useState } from 'preact/hooks';
import { ArrowLeftRight, Film, Image as ImageIcon, Sparkles, UserRound, Volume2, Zap } from 'lucide-preact';
import { Asset, getAsset, onChange } from '../db';
import { Config, accessCode } from '../api';
import { createJob } from '../jobs';
import { Picker } from '../ui/Picker';
import { BlobImg, useBlobUrl } from '../ui/BlobImg';
import { errText } from '../copy';

export interface Draft {
  motionId?: string;
  characterId?: string;
  background: 'video' | 'photo';
  keepAudio: boolean;
  hd: boolean;
}

function useAsset(id?: string) {
  const [a, setA] = useState<Asset>();
  useEffect(() => {
    if (!id) return setA(undefined);
    const load = () => getAsset(id).then(setA);
    load();
    return onChange(load);
  }, [id]);
  return a;
}

function Toggle(props: { label: string; note?: string; checked: boolean; onChange: (v: boolean) => void; icon: any }) {
  const Icon = props.icon;
  return (
    <label class="row toggle-row">
      <Icon size={18} aria-hidden="true" />
      <span class="grow">
        {props.label}
        {props.note && <small class="muted"> {props.note}</small>}
      </span>
      <input type="checkbox" role="switch" class="switch" checked={props.checked} onChange={(e) => props.onChange(e.currentTarget.checked)} />
    </label>
  );
}

export function Mix(props: { config: Config | null; draft: Draft; setDraft: (d: Draft) => void; refresh: () => void }) {
  const { config, draft, setDraft } = props;
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p });
  const [picker, setPicker] = useState<'clip' | 'photo' | null>(null);
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState(accessCode.get());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const motion = useAsset(draft.motionId);
  const character = useAsset(draft.characterId);
  const motionUrl = useBlobUrl(motion?.blob);

  // A deleted asset clears its slot.
  useEffect(() => {
    if (draft.motionId && motion === undefined) getAsset(draft.motionId).then((a) => !a && set({ motionId: undefined }));
    if (draft.characterId && character === undefined) getAsset(draft.characterId).then((a) => !a && set({ characterId: undefined }));
  }, [motion, character]);

  const live = !!config?.live;
  const left = config ? config.left : null;
  const out = live && left === 0;
  const ready = !!motion && !!character && consent && !busy && !out && (!config?.needsCode || !!code);

  async function generate() {
    if (!motion || !character) return;
    setBusy(true);
    setError(undefined);
    try {
      if (config?.needsCode) accessCode.set(code);
      const id = await createJob(motion.id, character.id, { background: draft.background, keepAudio: draft.keepAudio, hd: draft.hd }, live);
      setTimeout(props.refresh, 4000);
      location.hash = `#/library/${id}`;
    } catch (e) {
      setError(errText((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main class="page dark">
      <header class="bar">
        <h1>מיקס</h1>
        {left != null && (
          <span class="chip" title="סרטונים חינם שנשארו היום">
            {live ? left : '∞'} <Zap size={14} fill="currentColor" aria-hidden="true" />
          </span>
        )}
      </header>

      {config && !live && (
        <p class="banner">
          <strong>מצב הדגמה.</strong> עוד לא חובר מודל יצירה, אז התוצאה תהיה סרטון התנועה עצמו. כל השאר עובד כמו באמת.
        </p>
      )}

      <button class="slot slot-motion" onClick={() => setPicker('clip')} aria-label={motion ? 'החלפת סרטון התנועה' : 'בחירת סרטון תנועה'}>
        <span class="slot-label">
          <Film size={16} aria-hidden="true" /> תנועה
        </span>
        {motion ? (
          <>
            <video src={motionUrl} muted loop autoplay playsInline aria-hidden="true" />
            <span class="slot-swap">
              <ArrowLeftRight size={16} />
            </span>
          </>
        ) : (
          <span class="slot-empty">
            <Film size={36} aria-hidden="true" />
            בוחרים סרטון שמישהו זז בו
          </span>
        )}
      </button>

      <div class="slots-2">
        <button class="slot slot-char" onClick={() => setPicker('photo')} aria-label={character ? 'החלפת הדמות' : 'בחירת דמות'}>
          <span class="slot-label">
            <UserRound size={16} aria-hidden="true" /> דמות
          </span>
          {character ? (
            <>
              <BlobImg blob={character.thumb} alt="" />
              <span class="slot-swap">
                <ArrowLeftRight size={16} />
              </span>
            </>
          ) : (
            <span class="slot-empty">
              <UserRound size={32} aria-hidden="true" />
              תמונה של מי שיזוז
            </span>
          )}
        </button>

        <div class="side">
          <fieldset class="panel">
            <legend class="slot-label">
              <ImageIcon size={16} aria-hidden="true" /> רקע
            </legend>
            <div class="seg">
              <label>
                <input type="radio" name="bg" checked={draft.background === 'video'} onChange={() => set({ background: 'video' })} />
                <span>מהסרטון</span>
              </label>
              <label>
                <input type="radio" name="bg" checked={draft.background === 'photo'} onChange={() => set({ background: 'photo' })} />
                <span>מהתמונה</span>
              </label>
            </div>
            <small class="muted">{draft.background === 'video' ? 'הדמות נכנסת לתוך הסצנה' : 'התמונה עצמה מתעוררת'}</small>
          </fieldset>
          <div class="panel">
            <Toggle icon={Volume2} label="הסאונד של הסרטון" checked={draft.keepAudio} onChange={(v) => set({ keepAudio: v })} />
          </div>
        </div>
      </div>

      <div class="panel">
        <Toggle icon={Sparkles} label="איכות גבוהה" note="(720p, לוקח יותר זמן)" checked={draft.hd} onChange={(v) => set({ hd: v })} />
      </div>

      {config?.needsCode && (
        <label class="panel field">
          <span>קוד גישה</span>
          <input value={code} onInput={(e) => setCode(e.currentTarget.value)} autocomplete="off" />
        </label>
      )}

      <label class="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.currentTarget.checked)} />
        <span>יש לי זכות להשתמש בתמונה ובסרטון, ומי שמופיע בהם הסכים.</span>
      </label>

      {error && (
        <p class="alert" role="alert">
          {error}
        </p>
      )}
      {out && (
        <p class="alert" role="status">
          {errText('quota')}
        </p>
      )}

      <button class="btn-primary sticky-cta" disabled={!ready} onClick={generate}>
        {busy ? 'שולחים…' : 'יצירה'}
        {live && !busy && (
          <span class="cost">
            1 <Zap size={14} fill="currentColor" aria-hidden="true" />
          </span>
        )}
      </button>
      {(!motion || !character) && <p class="muted center small">צריך סרטון תנועה ותמונה של דמות.</p>}

      {picker && (
        <Picker
          kind={picker}
          selected={picker === 'clip' ? draft.motionId : draft.characterId}
          onPick={(id) => {
            set(picker === 'clip' ? { motionId: id } : { characterId: id });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </main>
  );
}
