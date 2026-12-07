// End to end in Chromium against `npm run build && npx vite preview --port 4173`.
// Test media is not in the repo (MEDIA=folder with):
//   dance.mp4   a short clip of one person dancing, full body
//   person.png  a full-body photo of a person facing the camera
//   noone.mp4   a clip with no person in it
//   long.mp4    any clip longer than 30 s
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const M = process.env.MEDIA || '.wrangler/media';
const OUT = process.env.OUT || M;
const base = process.argv[2] || 'http://localhost:4173';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const pick = async (slot, file) => {
  await p.getByRole('button', { name: slot }).click();
  await p.locator('dialog input[type=file]').setInputFiles(`${M}/${file}`);
};
const generate = async () => {
  await p.getByRole('button', { name: 'יצירה' }).click();
  await p.waitForURL(/#v-/);
};
const finished = () => p.waitForFunction(() => /הסרטון מוכן|היצירה נכשלה/.test(document.querySelector('h1')?.textContent || ''), null, { timeout: 240000, polling: 500 });

await p.goto(base);
ok(await p.getByRole('button', { name: 'יצירה' }).isDisabled(), 'generate disabled when empty');
await pick('בחירת סרטון תנועה', 'long.mp4');
await p.getByRole('alert').waitFor();
ok((await p.getByRole('alert').textContent()).includes('30'), 'clip over 30 s refused');
await p.locator('dialog input[type=file]').setInputFiles(`${M}/dance.mp4`);
await p.locator('dialog').waitFor({ state: 'detached' });
await pick('בחירת דמות', 'person.png');
await p.locator('dialog').waitFor({ state: 'detached' });
ok(await p.getByRole('button', { name: 'יצירה' }).isDisabled(), 'needs consent');
await p.getByText('יש לי זכות').click();
await p.screenshot({ path: `${OUT}/S09.png` });
await generate();
await p.getByRole('progressbar').waitFor();
await p.waitForTimeout(1500);
await p.screenshot({ path: `${OUT}/S15-progress.png` });
await finished();
ok((await p.locator('h1').textContent()) === 'הסרטון מוכן', 'video made on the device');
const info = await p.evaluate(() => new Promise((ok) => {
  const v = document.querySelector('.stage video');
  const done = () => ok({ d: v.duration, w: v.videoWidth, h: v.videoHeight });
  v.readyState >= 1 ? done() : (v.onloadedmetadata = done);
}));
ok(info.w > 0 && info.h > 0, `output plays (${info.w}x${info.h})`);
await p.waitForTimeout(1200);
await p.screenshot({ path: `${OUT}/S15.png` });
ok(await p.getByRole('button', { name: 'שמירה' }).isVisible(), 'save shown');
const dl = p.waitForEvent('download'); await p.getByRole('button', { name: 'שמירה' }).click(); ok(/\.(mp4|webm)$/.test((await dl).suggestedFilename()), 'save downloads the video');
await p.reload();
await p.locator('h1', { hasText: 'הסרטון מוכן' }).waitFor();
ok(true, 'result survives reload');
await p.getByRole('link', { name: 'הסרטונים שלי' }).click();
await p.locator('a.lib-card').first().waitFor();
ok((await p.locator('a.lib-card').count()) === 1, 'library has 1');
await p.screenshot({ path: `${OUT}/S15-library.png` });
await p.locator('a.lib-card').first().click();
await p.getByRole('button', { name: 'עוד אחד כזה' }).click();
await p.getByRole('button', { name: 'החלפת הדמות' }).waitFor();
ok(true, 'another one like this keeps the inputs');
// A clip with nobody in it fails with a clear message.
await p.getByRole('button', { name: 'החלפת סרטון התנועה' }).click();
await p.locator('dialog input[type=file]').setInputFiles(`${M}/noone.mp4`);
await p.locator('dialog').waitFor({ state: 'detached' });
await p.getByText('יש לי זכות').click();
await generate();
await finished();
ok((await p.getByRole('alert').textContent()).includes('לא מצאנו אדם'), 'no person in clip: clear error');
ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'no sideways scroll at 390');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await b.close();
