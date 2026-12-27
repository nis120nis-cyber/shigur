/* משלוחים מיוחדים: מה מיוחד בהם, כמה משלמים, ומה מאבדים */
export const SPECIAL = {
  cake: { name: 'עוגת חתונה', icon: 'cake', pay: 1.5, tip: 'בלי מכות, קפיצות ודריפטים ארוכים' },
  ice: { name: 'גלידה', icon: 'ice', pay: 1.35, tip: 'נמסה פי שניים מהר' },
  vip: { name: 'לקוח VIP', icon: 'star', pay: 1.7, tip: 'משלם הרבה, אבל הזמן קצר' },
  rival: { name: 'מרוץ נגד שליח יריב', icon: 'flag', pay: 1.4, tip: 'תגיע ללקוח לפניו' },
};
export function pickSpecial(stops, force) {
  const kinds = ['cake', 'vip', ...(stops.length === 2 ? ['rival'] : []), ...(['ice_cream', 'cafe', 'confectionery', 'pastry'].includes(stops[0].kind) ? ['ice', 'ice'] : [])];
  return force || Math.random() < 0.36 ? kinds[Math.floor(Math.random() * kinds.length)] : '';
}
/* סוגי מטבח מ־OpenStreetMap, לתצוגה */
const CUISINE = { pizza: 'פיצה', sushi: 'סושי', ramen: 'ראמן', burger: 'המבורגר', italian: 'אוכל איטלקי', chinese: 'אוכל סיני', japanese: 'אוכל יפני', indian: 'אוכל הודי', thai: 'אוכל תאילנדי', mexican: 'אוכל מקסיקני', french: 'אוכל צרפתי', falafel: 'פלאפל', shawarma: 'שווארמה', hummus: 'חומוס', kebab: 'קבב', sandwich: 'כריכים', coffee_shop: 'קפה', ice_cream: 'גלידה', noodle: 'נודלס', korean: 'אוכל קוריאני', vietnamese: 'אוכל וייטנאמי', greek: 'אוכל יווני', turkish: 'אוכל טורקי', lebanese: 'אוכל לבנוני', spanish: 'אוכל ספרדי', tapas: 'טאפאס', seafood: 'פירות ים', steak_house: 'סטייקים', chicken: 'עוף', fish_and_chips: 'פיש אנד צ׳יפס', crepe: 'קרפים', donut: 'סופגניות', breakfast: 'ארוחת בוקר', american: 'אוכל אמריקאי', regional: 'אוכל מקומי', local: 'אוכל מקומי', bakery: 'מאפים', mediterranean: 'אוכל ים תיכוני', israeli: 'אוכל ישראלי', udon: 'אודון', yakitori: 'יקיטורי', curry: 'קארי', tacos: 'טאקו', brazilian: 'אוכל ברזילאי', ethiopian: 'אוכל אתיופי', georgian: 'אוכל גאורגי', portuguese: 'אוכל פורטוגלי', german: 'אוכל גרמני' };
export const dishOf = c => { for (const k of String(c || '').split(';')) { const v = CUISINE[k.trim()]; if (v) return v; } return ''; };
