const fields=['grams','kcal','eiwit','vet','kh','vezels'];
export function normalizeMeal(raw){
 if(!raw||!Array.isArray(raw.items)||raw.items.length<1||raw.items.length>30)throw Error('Deze maaltijd bevat geen geldige ingrediënten.');
 const items=raw.items.map(item=>{const name=String(item?.name||'').trim();if(!name||name.length>200)throw Error('Geef elk ingrediënt een naam van maximaal 200 tekens.');const clean={name};for(const field of fields){const n=item[field];if(n!=null&&(typeof n!=='number'||!Number.isFinite(n)||n<0||n>50000))throw Error('Controleer de portie en voedingswaarden.');clean[field]=n??null;}return clean;});
 const name=String(raw.name||items[0].name).trim();if(!name||name.length>200)throw Error('Geef de maaltijd een naam van maximaal 200 tekens.');return {name,items};
}
export function mealTotals(meal){return Object.fromEntries(fields.map(k=>[k,meal.items.some(x=>x[k]==null)?null:Math.round(meal.items.reduce((n,x)=>n+x[k],0)*10)/10]));}
export function encodeMeal(meal){const bytes=new TextEncoder().encode(JSON.stringify((()=>{const m=normalizeMeal(meal);return [1,m.name,m.items.map(x=>[x.name,...fields.map(k=>x[k])])];})()));const text=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');if(text.length>2200)throw Error('Deze maaltijd is te groot voor één QR-code. Deel een maaltijd met minder ingrediënten.');return text;}
export function decodeMeal(text){if(!/^[\w-]{1,2200}$/.test(text))throw Error('Deze maaltijdcode is niet geldig.');try{const bytes=Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(Array.isArray(value)&&value[0]===1&&Array.isArray(value[2]))return normalizeMeal({name:value[1],items:value[2].map(row=>({name:row[0],...Object.fromEntries(fields.map((key,i)=>[key,row[i+1]]))}))});return normalizeMeal(value);}catch{throw Error('Deze maaltijdcode kon niet worden gelezen.');}}
// Wat een gekozen aantal porties oplevert, gerekend met de waarden zoals ze nu in het formulier
// staan. `velden` is elk object met een get(naam), dus een FormData of een Map. Een leeg of
// onleesbaar veld telt als 0 in plaats van de hele som op NaN te zetten; null bij een onbruikbaar
// aantal porties, zodat de oproeper zelf kan beslissen wat hij dan toont.
export function portionTotals(meal,velden,porties){
 if(!Number.isFinite(porties)||porties<=0)return null;
 const som=sleutel=>(meal?.items||[]).reduce((totaal,_,i)=>{
  const rauw=velden.get(`item-${i}-${sleutel}`);
  const waarde=Number(rauw);
  return totaal+(rauw!==null&&rauw!==undefined&&rauw!==''&&Number.isFinite(waarde)?waarde:0);
 },0);
 const rond=n=>Math.round(n*porties*10)/10;
 return {kcal:Math.round(som('kcal')*porties),eiwit:rond(som('eiwit')),kh:rond(som('kh')),vet:rond(som('vet'))};
}
