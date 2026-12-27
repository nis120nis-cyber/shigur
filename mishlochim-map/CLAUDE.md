# בדרך ללקוח (mishlochim-map)

משחק משלוחים בדפדפן על מפת לוויין, בנוי ל־Vite ו־JavaScript רגיל (ESM). העסקים, הכתובות, הרחובות והמסלולים אמיתיים ונטענים בזמן ריצה, בכל העולם.

```bash
npm install
cp .env.example .env.local   # ואז ממלאים לפי אחת האפשרויות למטה
npm run dev                  # http://localhost:5173
npm run build                # התוצאה בתיקייה dist
```

אחרי כל שינוי ב־`.env.local` מפעילים מחדש את `npm run dev`. בלי שום הגדרה המשחק נפתח ישר על מפה בהירה, בלי לוויין ובלי מפתח.

## אפשרות 1: Google Maps Hybrid

1. ב־[Google Cloud Console](https://console.cloud.google.com/) יוצרים פרויקט ומחברים חשבון חיוב.
2. ב־APIs & Services ← Library מפעילים את **Maps JavaScript API**. זה מספיק למפה.
3. ב־Credentials יוצרים API key, ומגבילים אותו:
   - Application restrictions ← Websites: `http://localhost:*/*`, וגם כתובת האתר שלכם, למשל `https://example.com/*`.
   - API restrictions: רק ה־API שהפעלתם.
4. ב־`.env.local`:

```ini
VITE_GOOGLE_MAPS_API_KEY=המפתח
VITE_GOOGLE_MAP_ID=
VITE_ENABLE_GOOGLE_PLACES=false
VITE_DEFAULT_DATA_PROVIDER=osm
```

**Map ID (לא חובה).** ב־Google Maps Platform ← Map Management יוצרים Map ID מסוג JavaScript, **Vector**, ומסמנים Tilt ו־Rotation. רק איתו עובדים "ניווט מוטה" וסיבוב המפה. עם Map ID עיצוב הכבישים נעשה בענן (Map Styles) ולא בקוד.

**עסקים וכתובות מ־Google (לא חובה, עולה כסף).** מפעילים גם **Places API (New)** ו־**Geocoding API**, מוסיפים אותם להגבלות המפתח, ומגדירים:

```ini
VITE_ENABLE_GOOGLE_PLACES=true
VITE_DEFAULT_DATA_PROVIDER=hybrid
```

- `osm`: הכול מ־OpenStreetMap. `hybrid`: עסקים מ־Google, כתובות מ־OSM. `google`: גם הכתובות והחיפוש מ־Google.
- אפשר להחליף מקור גם בתוך המשחק, בלחיצה על סמל כלי הרכב. שם רואים גם כמה קריאות נעשו.

**הגנה מחיובים.** המכסות ב־`GOOGLE` שב־`src/config.js` חלות על טעינת דף אחת בלבד, ולא על כלל המשתמשים. לכן מגדירים גם ב־Google Cloud:
- Quotas: תקרה יומית לכל API.
- Billing ← Budgets & alerts: התראה בסכום נמוך. התראה לא עוצרת חיוב, רק מכסה עוצרת.
- מפתח `VITE_*` גלוי לכל מי שפותח את האתר. ההגבלה לכתובת האתר היא ההגנה עליו.

## אפשרות 2: MapLibre, בלי Google

משאירים את מפתח Google ריק. הכבישים והשמות מגיעים מ־OpenFreeMap, בלי מפתח. ללוויין צריך ספק אריחים:

```ini
VITE_SATELLITE_TILE_URL=https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg
VITE_SATELLITE_ATTRIBUTION=
VITE_SATELLITE_MAX_ZOOM=15
```

הדוגמה היא Sentinel-2 cloudless של EOX: חינם לשימוש לא מסחרי, ברזולוציה של 10 מטר לפיקסל. ברמת הרחוב היא מטושטשת. לתמונה חדה צריך ספק מסחרי; ממלאים את הכתובת ואת הקרדיט שהוא דורש. הטיה וסיבוב עובדים כאן תמיד.

## העלאה ל־Cloudflare

המשחק עולה דרך הפרויקט הקיים `mishlochim`: הקובץ `mishlochim/wrangler.jsonc` בונה את התיקייה הזאת ומעלה את `dist`. כל מיזוג ל־main מעלה גרסה חדשה.

את משתני `VITE_*` מגדירים ב־Cloudflare תחת Settings ← Build ← Variables and secrets, כי הם נקראים בזמן הבנייה. אחרי שינוי שלהם צריך בנייה חדשה.

לפרויקט נפרד: `wrangler.jsonc` שבתיקייה הזאת, עם Path ‏`mishlochim-map` ו־Deploy command ‏`npx wrangler deploy`.

## איפה מכווננים

| מה | איפה |
|---|---|
| צבע המסלול, הפקקים והסיכות | `COLORS` ב־`src/config.js` |
| עובי המסלול וקצב החצים | `ROUTE_STYLE` ב־`src/config.js` |
| צבעי כבישים (MapLibre) | `MAP_STYLE` ב־`src/config.js` |
| צבעי כבישים (Google בלי Map ID) | `STYLES` ב־`src/map/mapController.js` |
| מספר הרכבים והמרחק שלהם | `TRAFFIC` ב־`src/config.js` |
| הלוח התחתון: מראה | `#sheet`, `.turn`, `.steps`, `.pills` ב־`src/ui/styles.css` |
| הלוח התחתון: תוכן | `src/ui/bottomSheet.js` |
| מהירות, היגוי וסוללה | `VEHICLES` ב־`src/config.js` |
| הנהג מאחור: דמות תלת־ממדית, מסלול על הכביש, מכוניות ועמוד יעד | `src/map/rider3d.js` (Three.js בתוך שכבה של MapLibre) |
| מצלמה מאחורי הנהג: מרחק, זווית, מיקום על המסך | `CAMERA.chase` ב־`src/config.js`, `chaseCamera` ב־`src/map/mapController.js` |
| דמות השליח, כלי הרכב, הלקוח והדלת | `src/map/courier.js` |
| מחירים ואפקט של שדרוגים, רשימת צבעים | `src/game/upgrades.js` |
| ההליכה לדלת: קצב, זווית צילום, שלבים | `src/game/handoff.js` (התנועה), `placeWalk` ב־`src/map/rider3d.js` (הציור) |
| נהיגה אוטומטית כשהדף ברקע | `payDebt` ב־`src/game/gameLoop.js` |
| התחלה מהירה מאריחי המפה, וערים לכרטיסי טיסה | `src/geo/quickTiles.js`, ‏`complete` ב־`src/main.js` |
| דריפט, קפיצות, עקיפות וקומבו | `src/game/tricks.js` (הניקוד), `physics` ב־`src/game/vehicles.js` (ההחלקה) |
| משלוחים מיוחדים | `src/game/special.js` (מחירים), `src/game/orders.js` (הכללים) |
| דרכון, חותמות ומחירי טיסה | `src/game/journey.js` |
| מוזיקה; צליל מנוע לכל כלי | `src/game/music.js`; ‏`ENGINE` ב־`src/game/audio.js` |
| עצים, הולכי רגל, חתולים, רמפות | `src/game/life.js` (המיקום), `src/map/life3d.js` (הציור) |
| הסמן במבט מלמעלה | `drawRider` ב־`src/map/overlayRenderer.js` |
| זום והטיה | `CAMERA` ב־`src/config.js` |
| אורך משמרת ומרחק מסירה | `CONFIG` ב־`src/config.js` |

## מבנה

- `src/main.js`: עלייה, בחירת מנוע, כניסה למקום, משמרת.
- `src/geo/`: ‏OSM (Overpass), חיפוש, מסלולים (OSRM), Google, מטמון. `dataProvider.js` הוא המתג ביניהם.
- `src/map/`: ‏`mapController.js` עוטף את Google ואת MapLibre באותו ממשק. `overlayRenderer.js` מצייר מסלול, סיכות ורוכב על canvas שמעל המפה.
- `src/game/`: פיזיקה, התנגשויות, הזמנות, מסלול, צליל ולולאה.
- `src/ui/`: ‏HUD, לוח תחתון, סמלים ועיצוב.

## כללים שאסור לשבור

- לא כותבים בקוד עיר, רחוב, עסק או קואורדינטה. מותרת רק מסגרת העולם (`CONFIG.BBOX`).
- לא פונים לאריחים פנימיים של Google, ולא ל־`PlacesService`, ל־`DirectionsService` או ל־REST של Places מהדפדפן. רק `importLibrary`.
- תוכן של Google נשמר רק בזיכרון ומוצג רק על מפה של Google. מצב MapLibre תמיד משתמש ב־OSM.
- ב־`Place.searchNearby` מבקשים שדות Pro בלבד (`GOOGLE.fields`). שדה כמו דירוג או טלפון מייקר כל קריאה.
- לא מסתירים לוגו או קרדיט. המפה נגמרת מעל הלוח התחתון, הציור נחתך 24 פיקסלים מעל תחתיתה, ושורת `#credit` חובה כי הקרדיט המובנה של MapLibre כבוי.
- מפתחות רק ב־`.env.local`. הקובץ ב־`.gitignore`.
- העצים, הולכי הרגל, החתולים והרמפות **מומצאים** ומפוזרים לאורך הרחובות האמיתיים.
- קודי האינטרקום, הקומות וההערות של הלקוחות **מומצאים באקראי**. הם לא מידע על בניינים אמיתיים, ואין לחבר אותם למקור אמיתי.
- השרתים הציבוריים (Overpass, OSRM, Nominatim, Photon) משותפים ומוגבלים. שומרים על המרווחים ב־`CONFIG`. לאתר עם הרבה משתמשים צריך שרתים משלכם או שירות בתשלום.
- לפני פרסום מסחרי בודקים את תנאי השימוש של Google Maps Platform ושל ספק הלוויין.
