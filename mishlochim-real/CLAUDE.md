# שליח על אמת: גרסת העיר המצולמת

משחק משלוחים בדפדפן. Vite, ‏ES Modules רגילים, ‏CesiumJS, ‏Google Photorealistic 3D Tiles ונתוני OpenStreetMap חיים.
הממשק כולו בעברית, מימין לשמאל.

## הפעלה

```
npm install
cp .env.example .env.local     # ממלאים אחד משני המפתחות
npm run dev                    # http://localhost:5173
npm run build                  # הפלט ב-dist/
```

## מפתחות

- `VITE_GOOGLE_MAPS_API_KEY`: פרויקט ב-Google Cloud עם חיוב פעיל ו-Map Tiles API.
- `VITE_CESIUM_ION_TOKEN`: אסימון Cesium ion עם גישה לנכס Google Photorealistic 3D Tiles ‏(2275207).
- בלי מפתח, או כשהחיבור נכשל, נפתח מסך הגדרה. מפתח שמוקלד שם נשמר ב-sessionStorage, או ב-localStorage אם סימנו "לזכור".
- `.env.local` לא נכנס ל-Git. אין לכתוב מפתח בקובץ מקור.
- Vite מטמיע כל `VITE_*` בקוד שהדפדפן מוריד. לפני פרסום מגבילים את המפתח לפי כתובת האתר ולפי API, או משאירים את המשתנים ריקים וכל שחקן מזין מפתח משלו.

## מבנה

| תיקייה | תפקיד |
| --- | --- |
| `src/main.js` | סדר העלייה: מפתח, חיבור אריחים, בחירת מקום, משמרת |
| `src/config.js` | כתובות שירותים, רמות איכות, רכבים, מצלמות |
| `src/cesium/viewerSetup.js` | יצירת ה-Viewer (‏`globe: false`), טעינת האריחים, איכות |
| `src/cesium/heightSampler.js` | גובה הקרקע מתוך האריחים |
| `src/cesium/collisionSystem.js` | התנגשות מול קווי המתאר של בניינים ב-OSM |
| `src/geo/` | Overpass, ‏OSRM, ‏Photon/Nominatim, מטמון, מתאם Places |
| `src/world/` | מודלים, תנועה, שלטים, רהיטי רחוב, מסלול, תאורה ומזג אוויר |
| `src/game/` | מצב, הזמנות, לולאת משחק, צלילים |
| `src/ui/` | HUD, בחירת מקום, מסך מפתח, עיצוב |

## כללים שאסור לשבור

- אין ערים, רחובות, עסקים או קואורדינטות קבועות מראש. המסגרת של ישראל ב-`config.js` היא היוצא מן הכלל היחיד.
- אין בניינים מומצאים במקום אריחים שלא נטענו. כשאין אריחים מציגים הודעה.
- הקרדיטים של Google, ‏Cesium ו-OpenStreetMap (‏`#creditBox`) גלויים תמיד. אין להסתיר, לכסות או לחתוך אותם.
- לא שומרים תוכן של Google במטמון קבוע, וגם לא גבהים שנדגמו מהאריחים. ב-localStorage נשמרים רק נתוני OSM, הגדרות ותוצאות.

## גובה הקרקע

`scene.sampleHeight` מחזיר את הדבר הגבוה ביותר בנקודה, גם צמרת או גג. לכן דוגמים כל כביש כל 12 מטר,
ומסננים קפיצות שאינן אפשריות בשיפוע של כביש. הדגימה מוגבלת בזמן לכל פריים, ונעשית כשהמודלים והשלטים מוסתרים.

## מכסה ועלות

- Google סופרת לחיוב את בקשת ה-root. המשחק שולח אחת בכל חיבור, כלומר בכל טעינת דף. מעבר בין מקומות באותו דף אינו שולח בקשה נוספת.
- בזמן פיתוח כל רענון מלא של הדף הוא בקשת root. כדאי לקבוע מכסה יומית והתראת תקציב ב-Google Cloud Console.
- נפח ההורדה נקבע ב-`QUALITY` שב-`config.js`: ‏`sse` גבוה יותר פירושו פחות פירוט ופחות הורדה, ו-`cache` הוא הזיכרון ב-MB. בטלפון ברירת המחדל היא "נמוך".
- המחירים והמכסות משתנים. בודקים ב-https://developers.google.com/maps/documentation/tile/usage-and-billing וב-https://cesium.com/platform/cesium-ion/pricing/

## רישוי: חיפוש כתובות

Cesium מציינת שמותר להשתמש ב-Google Photorealistic 3D Tiles רק עם ה-geocoder של Google, ומבקשת להצהיר על כך עם
`onlyUsingWithGoogleGeocoder`. המשחק מחפש דרך Photon ו-Nominatim, ולכן הדגל לא מועבר ו-Cesium רושמת אזהרה בקונסולה.
לא להשתיק את האזהרה כל עוד זה המצב. לפני פרסום לציבור בודקים את תנאי השימוש, או עוברים ל-Google כמתואר בהמשך.

## מעבר ל-Google Places

`src/geo/googlePlacesAdapter.js` כבוי ואינו מכיל נתונים. קוראים ל-`registerPlacesProvider({ search, reverse })`
ב-`main.js` לפני `boot()`. מבנה הנתונים מתועד בראש הקובץ. זה מחליף את החיפוש ואת שמות הכתובות.
רשימת העסקים והבניינים עדיין מגיעה מ-OSM דרך `osmService.js`.

## שירותי OSM הציבוריים

Overpass, ‏OSRM, ‏Photon ו-Nominatim הם שירותים משותפים בלי התחייבות לזמינות. התורים והמרווחים ב-`config.js`
(‏`OVERPASS_GAP`, ‏`OSRM_GAP`, ‏`NOMINATIM_GAP`) שומרים על כללי השימוש שלהם. אין לקצר אותם. לתנועה רבה צריך שרת משלך.

## בדיקה

בשרת הפיתוח בלבד קיים `window.__sal` עם מצב המשחק. הוא לא נכלל ב-build.
