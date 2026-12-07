// Every user-facing string, in our own words.

export const errorText: Record<string, string> = {
  type: 'הקובץ הזה לא נתמך. סרטון: MP4, MOV או WebM. תמונה: JPG, PNG או WebP.',
  size: 'הקובץ גדול מדי (עד 50MB).',
  long: 'הסרטון ארוך מדי. עד 30 שניות.',
  unreadable: 'לא הצלחנו לפתוח את הקובץ.',
  quota: 'נגמרו הסרטונים החינמיים להיום. אפשר שוב מחר.',
  code: 'קוד הגישה שגוי.',
  network: 'אין חיבור לשרת. בודקים את האינטרנט ומנסים שוב.',
  provider: 'שירות היצירה לא זמין כרגע. נסו שוב בעוד כמה דקות.',
  model: 'היצירה נכשלה. נסו תמונה של גוף שלם, מוארת היטב, וסרטון עם אדם אחד שרואים אותו כולו.',
  expired: 'הסרטון כבר לא זמין להורדה בשרת.',
  download: 'לא הצלחנו להוריד את הסרטון המוכן.',
  interrupted: 'ההעלאה נקטעה כשהדף נסגר. מנסים שוב.',
  too_big: 'הקובץ גדול מדי (עד 50MB).',
  bad_type: 'הקובץ הזה לא נתמך.',
  missing: 'הסרטון או התמונה נמחקו מהמכשיר.',
};
export const errText = (code?: string) => (code && errorText[code]) || 'משהו השתבש. נסו שוב.';

export const statusText = {
  uploading: 'מעלים',
  queued: 'בתור',
  processing: 'יוצרים',
  done: 'מוכן',
  failed: 'נכשל',
} as const;
