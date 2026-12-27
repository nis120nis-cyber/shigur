/* מצב הפעלולים. נפרד מהלוגיקה כדי שהפיזיקה, הציור והממשק יקראו אותו בלי תלות מעגלית */
export const fx = { slide: 0, drift: 0, alt: 0, vy: 0, air: 0, from: null, shake: 0, combo: { n: 0, pts: 0, t: 0 }, best: 0 };
export const resetFx = () => { Object.assign(fx, { slide: 0, drift: 0, alt: 0, vy: 0, air: 0, from: null, shake: 0 }); Object.assign(fx.combo, { n: 0, pts: 0, t: 0 }); };
