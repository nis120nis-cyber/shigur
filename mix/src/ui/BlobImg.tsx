import { useEffect, useState } from 'preact/hooks';

export function useBlobUrl(blob?: Blob | null) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function BlobImg(props: { blob?: Blob; alt: string; class?: string }) {
  const url = useBlobUrl(props.blob);
  return url ? <img src={url} alt={props.alt} class={props.class} /> : <div class={`${props.class || ''} ph`} />;
}
