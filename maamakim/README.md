# השתול

משחק מסיבה בעברית ל-3 עד 15 שחקנים: כולם יודעים מה המילה, חוץ מהשתול. משחקים בחדר עם קוד, כל אחד מהטלפון שלו, או מטלפון אחד.
בלי שלב בנייה: `public/index.html` הוא המשחק, `public/words.js` הוא 900 המילים והרמזים (הדף והשרת משתמשים באותו קובץ), ו-`src/rooms.js` הוא שרת החדרים (Durable Object אחד לכל חדר, נמחק אחרי 3 שעות בלי פעילות).

בדיקה: `npx wrangler dev --port 8790` ואז `python3 tools/rooms_test.py http://localhost:8790/` (צריך Playwright).

כתובת: https://shatul.nis120nis.workers.dev (כל שינוי ב-main עולה לבד).

## המשחק הקודם, מעמקים
נשמר בתיקייה `sea-game`. שרת הקבוצות (`src/index.js`) ומסד הנתונים שלו נשארו במקומם.
כדי להחזיר אותו: מוחקים את `public` ומשנים את שם `sea-game` ל-`public`.
בדיקת השאלות שלו: `node tools/check.mjs`.
