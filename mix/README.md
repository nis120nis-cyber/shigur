# מיקס

תמונה של דמות + סרטון תנועה = סרטון שבו הדמות עושה את התנועה.

- רץ כ-Cloudflare Worker עם האתר עצמו (כמו `game/`).
- היצירה עוברת דרך Replicate (מודל Wan 2.2 Animate, API רשמי). בלי מפתח, האפליקציה עובדת **במצב הדגמה**.
- הסרטונים, התמונות והתוצאות נשמרים במכשיר בלבד.

## חיבור המודל
1. נרשמים ב-replicate.com ויוצרים API token (עולה כסף לכל סרטון).
2. `npx wrangler secret put REPLICATE_API_TOKEN`
3. רשות: `npx wrangler secret put ACCESS_CODE` כדי שרק מי שיודע את הקוד יוכל ליצור.
4. `DAILY_FREE` ב-`wrangler.jsonc` קובע כמה סרטונים ביום מותר לכל מבקר (ברירת מחדל 5).

## פיתוח
```
npm install
npm run build && npx wrangler dev   # http://localhost:8787
npm test                             # בדיקות ה-Worker
MEDIA=<תיקייה עם motion.mp4, long.mp4, person.png> npm run e2e
```
