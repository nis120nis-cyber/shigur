# מעמקים

משחק טריוויה יומי בעברית. 7 שאלות ביום, 30 שניות לשאלה, והתשובה הכי נדירה שווה 100.
אתר סטטי בלי שלב בנייה: `public/index.html` הוא המשחק, `public/questions.js` הוא מאגר השאלות.

## העלאה לאוויר (פעם אחת)
Cloudflare ← Workers & Pages ← Create ← Import a repository ← `shigur`, עם **Root directory**: `maamakim`, Build command ריק, Deploy command: `npx wrangler deploy`.
מאז כל שינוי ב-main עולה לבד.

## הוספת שאלות
מוסיפים ימים בסוף `DAYS` לפי ההסבר שבראש הקובץ, ומריצים `node tools/check.mjs`. לא משנים ימים שכבר עברו.
