// Save a file: through the claude.ai downloads capability when the app runs
// as an artifact, else a normal browser download.

type Downloads = { save(r: { filename: string; data: Blob }): Promise<unknown> };
const host = (globalThis as any).claude as { use?: (n: string) => Promise<unknown> } | undefined;
const downloads: Promise<Downloads | null> = host?.use ? (host.use('downloads') as Promise<Downloads | null>).catch(() => null) : Promise.resolve(null);

export async function saveFile(name: string, data: Blob): Promise<'saved' | 'declined' | 'failed'> {
  const d = await downloads;
  if (d) {
    try {
      await d.save({ filename: name, data });
      return 'saved';
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'saved';
}
