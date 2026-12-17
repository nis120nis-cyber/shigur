# מעמקים

משחק טריוויה יומי בעברית. 7 שאלות ביום, 30 שניות לשאלה, והתשובה הכי נדירה שווה 100.
בלי שלב בנייה: `public/index.html` הוא המשחק, `public/questions.js` הוא מאגר השאלות, ו-`src/index.js` הוא שרת הקבוצות (Cloudflare D1, נוצר לבד בהעלאה הראשונה).

## העלאה לאוויר (פעם אחת)
Cloudflare ← Workers & Pages ← Create ← Import a repository ← `shigur`, Project name: `maamakim`, Build command ריק, Deploy command: `cd maamakim && npx wrangler deploy`.
מאז כל שינוי ב-main עולה לבד.

## הוספת שאלות
מוסיפים ימים בסוף `DAYS` לפי ההסבר שבראש הקובץ, ומריצים `node tools/check.mjs`. לא משנים ימים שכבר עברו.
