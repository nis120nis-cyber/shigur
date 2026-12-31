// בודק את מאגר השאלות: node tools/check.mjs
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../sea-game/questions.js',import.meta.url),'utf8');
const DAYS=new Function(src+';return DAYS')(),err=[],seen=new Map;
DAYS.forEach((d,i)=>{if(d.length!==7)err.push(`יום ${i+1}: ${d.length} שאלות`);
 for(const q of d){const w=`יום ${i+1}, "${q.t}"`;if(seen.has(q.t))err.push(`${w}: כבר הופיעה ביום ${seen.get(q.t)}`);seen.set(q.t,i+1);
  const g=q.a.split('|').map(x=>x.split(',').map(e=>e.split('/')[0].trim())),all=g.flat();
  if(g.length<6||g.length>7)err.push(`${w}: ${g.length} קבוצות, צריך 6 או 7`);
  if(all.some(x=>!x))err.push(`${w}: תשובה ריקה`);
  const dup=all.filter((x,k)=>all.indexOf(x)!==k);if(dup.length)err.push(`${w}: כפול ${dup}`);
  if(!all.includes(q.top))err.push(`${w}: תשובת ה-100 לא ברשימה`);if(!q.fact)err.push(`${w}: חסרה עובדה`)}});
console.log(err.length?err.join('\n'):`תקין: ${DAYS.length} ימים, ${seen.size} שאלות, בלי חזרות`);process.exit(err.length?1:0);
