# שליח על אמת

משחק משלוחים בתלת־ממד על רחובות, עסקים וכתובות אמיתיים מ־OpenStreetMap, בכל מקום בארץ. הכול בקובץ אחד: `public/index.html`.

## העלאה לאוויר

Cloudflare ← Workers & Pages ← Create ← Import a repository ← `shigur`, Project name: `mishlochim`, Build command ריק, Deploy command: `cd mishlochim && npx wrangler deploy`.
מאז כל שינוי ב-main עולה לבד.

## הגדרות

כל הכתובות החיצוניות וערכי הכוונון נמצאים באובייקט `CONFIG` בראש הסקריפט. אם שרת Overpass איטי, משנים את `OVERPASS_ENDPOINTS`.

## פיתוח מקומי

```
npx wrangler dev
```
