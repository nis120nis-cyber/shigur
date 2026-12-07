import { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { X } from 'lucide-preact';

export function Sheet(props: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    // Close it properly before it leaves the page, so nothing stays inert behind it.
    return () => d?.open && d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      class="sheet"
      aria-label={props.title}
      onClose={props.onClose}
      onClick={(e) => e.target === ref.current && props.onClose()}
    >
      <div class="sheet-body">
        <header class="sheet-head">
          <h2>{props.title}</h2>
          <button class="icon-btn" aria-label="סגירה" onClick={props.onClose}>
            <X size={22} />
          </button>
        </header>
        {props.children}
      </div>
    </dialog>
  );
}
