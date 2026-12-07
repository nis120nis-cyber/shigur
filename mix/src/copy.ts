// Every user-facing string, in our own words.

export const errorText: Record<string, string> = {
  type: 'הקובץ הזה לא נתמך. סרטון: MP4, MOV או WebM. תמונה: JPG, PNG או WebP.',
  size: 'הקובץ גדול מדי (עד 50MB).',
  long: 'הסרטון ארוך מדי. עד 30 שניות.',
  unreadable: 'לא הצלחנו לפתוח את הקובץ.',
  no_person_photo: 'לא מצאנו אדם בתמונה. צריך תמונה של גוף שלם, מכף רגל ועד ראש, עם רקע לא עמוס.',
  bad_pose_photo: 'לא הצלחנו לזהות את הגוף בתמונה. צריך אדם עומד, מכף רגל ועד ראש, עם הפנים למצלמה.',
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
