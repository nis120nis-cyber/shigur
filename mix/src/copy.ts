// Every user-facing string, in our own words.

export const errorText: Record<string, string> = {
  type: 'הקובץ הזה לא נתמך. סרטון: MP4, MOV או WebM. תמונה: JPG, PNG, WebP או HEIC.',
  size: 'הקובץ גדול מדי (עד 200MB).',
  long: 'הסרטון ארוך מדי. עד 30 שניות.',
  unreadable: 'לא הצלחנו לפתוח את הקובץ.',
  clip_unreadable: 'לא הצלחנו לפתוח את הסרטון. נסו סרטון אחר, או צלמו אותו שוב במצלמה הרגילה.',
  photo_unreadable: 'לא הצלחנו לפתוח את התמונה. נסו תמונה אחרת (צילום מסך שלה גם עובד).',
  store_failed: 'אין מספיק מקום לשמור את הקובץ כאן. נסו סרטון קצר או קטן יותר.',
  clip_unreadable_job: 'לא הצלחנו לנגן את סרטון התנועה בזמן היצירה. נסו שוב, או בחרו סרטון אחר.',
  no_person_photo: 'לא מצאנו אדם בתמונה. צריך תמונה של גוף שלם, מכף רגל ועד ראש, עם רקע לא עמוס.',
  bad_pose_photo: 'לא הצלחנו לזהות את הגוף בתמונה. צריך אדם עומד, מכף רגל ועד ראש, עם הפנים למצלמה.',
  arms_photo: 'בתמונה הזאת הידיים צמודות לגוף, ואז כשהן זזות הן "קורעות" איתן חלק מהבגדים. צריך תמונה שבה הידיים מורחקות מהגוף לצדדים (כמו האות A), ורואים רווח בין היד לגוף.',
  no_person_clip: 'לא מצאנו אדם ברוב הסרטון. צריך סרטון שרואים בו אדם אחד כמעט כל הזמן.',
  no_webgl: 'הדפדפן הזה לא יכול לצייר את הסרטון (חסר WebGL2). נסו Chrome או Safari עדכניים.',
  no_recorder: 'הדפדפן הזה לא יכול להקליט סרטון. נסו Chrome או Safari עדכניים.',
  stalled: 'היצירה נעצרה כי המסך עבר לרקע. משאירים את הדף פתוח ומנסים שוב.',
  missing: 'הסרטון או התמונה נמחקו מהמכשיר.',
};
export const errText = (code?: string) => (code && errorText[code]) || 'משהו השתבש. נסו שוב.';

export const statusText = {
  queued: 'בתור',
  processing: 'יוצרים',
  done: 'מוכן',
  failed: 'נכשל',
} as const;

export const stageText: Record<string, string> = {
  model: 'טוענים את המנוע (רק בפעם הראשונה לוקח זמן)',
  photo: 'מזהים את הדמות בתמונה',
  clip: 'לומדים את התנועות מהסרטון',
  build: 'מכינים את הדמות לתנועה',
  record: 'מקליטים את הסרטון',
};

/** "about 40 seconds left", "about 2 minutes left". */
export function etaText(s: number | null | undefined) {
  if (s == null) return 'מחשבים כמה זמן נשאר…';
  if (s <= 5) return 'עוד רגע…';
  if (s < 60) return `נשארו בערך ${Math.ceil(s / 5) * 5} שניות`;
  const m = Math.round(s / 60);
  return m === 1 ? 'נשארה בערך דקה' : `נשארו בערך ${m} דקות`;
}
