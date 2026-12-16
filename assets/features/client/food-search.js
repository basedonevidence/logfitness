// Zoeken in de voedingsdatabank (/data/voedingsmiddelen.json), zonder DOM, zodat de app en de tests dezelfde code draaien.

// lowercase, accenten weg (combining marks U+0300–U+036F), witruimte samengevoegd
export function normaliseer(s){
 return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();
}

// Een item kan een Engelse naam en Engelse zoekwoorden dragen (it.en, taalkeuze fase 4: de module voedingslijst-taal
// zet ze erbij voor wie Engels koos). Zonder it.en verandert er niets aan wat hier uitkomt: de Nederlandse app en
// de server (off-normalize.mjs) geven die nooit mee. Deze module kent zelf geen taal en laadt niets.
export function bereidVoor(items){
 return items.map(it=>{
  const uit={...it,_naam:normaliseer(it.name),_aliases:(it.aliases||[]).map(normaliseer)};
  if(it.en?.name){uit._naamEn=normaliseer(it.en.name);uit._aliasesEn=(it.en.aliases||[]).map(normaliseer);}
  return uit;
 });
}

const LETTER=/[a-z0-9]/;
const heelWoord=(tekst,eind)=>eind>=tekst.length||!LETTER.test(tekst[eind]);

// Waar begint w als woord in de naam (na een spatie of haakje)? Een heel woord wint van een begin van een samenstelling.
function woordInNaam(naam,w){
 let deel=-1;
 for(let i=naam.indexOf(w,1);i>0;i=naam.indexOf(w,i+1)){
  if(naam[i-1]!==' '&&naam[i-1]!=='(')continue;
  if(heelWoord(naam,i+w.length))return {heel:true};
  deel=i;
 }
 return deel>0?{heel:false}:null;
}

// Volledig woord vooraan > begin van een samenstelling > woord verderop > alias > ergens in de naam.
function score(naam,aliases,w){
 let s=0;
 if(naam.startsWith(w))s=heelWoord(naam,w.length)?3.3:3;
 else{
  const plek=woordInNaam(naam,w);
  if(plek)s=plek.heel?2.5:2;
  else if(naam.includes(w))s=1.5;
 }
 for(const a of aliases){
  if(a.startsWith(w))s=Math.max(s,2.5);
  else if(a.includes(w))s=Math.max(s,1.2);
 }
 return s;
}
const woordScore=(it,w)=>score(it._naam,it._aliases,w);
const woordScoreEn=(it,w)=>score(it._naamEn,it._aliasesEn,w);

// Meervoud als laatste redmiddel: "krielaardappelen" vindt "krielaardappel".
const MEERVOUD=[/'s$/,/s$/,/en$/];
function woordScoreMetMeervoud(it,w){
 const s=woordScore(it,w);
 if(s||w.length<5)return s;
 let beste=0;
 for(const uitgang of MEERVOUD){
  if(!uitgang.test(w))continue;
  const stam=w.replace(uitgang,'');
  if(stam.length>=4)beste=Math.max(beste,woordScore(it,stam)*0.9);
 }
 return beste;
}

// Engels (alleen voor een item met een Engelse naam): hetzelfde woord telt met zijn beste score uit de twee talen,
// zodat "chicken breast" en "kipfilet" allebei werken. Het Engelse meervoud is een eigen laatste redmiddel:
// "tomatoes" vindt "tomato", "berries" vindt "berry" en "cherry" vindt "cherries".
// Per uitgang: wat ervoor in de plaats komt en hoe lang de stam minstens moet zijn (een korte stam vindt te veel).
const MEERVOUD_EN=[[/'s$/,'',3],[/ies$/,'y',4],[/es$/,'',4],[/s$/,'',3],[/y$/,'',4]];
function woordScoreTweetalig(it,w){
 const s=Math.max(woordScoreMetMeervoud(it,w),woordScoreEn(it,w));
 if(s||w.length<4)return s;
 let beste=0;
 for(const [uitgang,vervanging,minstens] of MEERVOUD_EN){
  if(!uitgang.test(w))continue;
  const stam=w.replace(uitgang,vervanging);
  // 0.7: een stam die past blijft onder een heel woord dat echt in een naam staat ("nuts" toont eerst "Mixed nuts").
  if(stam.length>=minstens)beste=Math.max(beste,woordScoreEn(it,stam)*0.7);
 }
 return beste;
}

// Elk woord moet ergens passen. Wie exact een naam of zoekterm typt ("rijst nat", "ham", "kaas"), krijgt dat item bovenaan.
export function zoekVoeding(db,q,limiet=30){
 const volledig=normaliseer(q);
 const woorden=volledig.split(' ').filter(Boolean);
 if(!woorden.length)return [];
 const res=[];
 for(const it of db){
  const engels=it._naamEn!==undefined;
  let score=0,alles=true;
  for(const w of woorden){
   const s=engels?woordScoreTweetalig(it,w):woordScoreMetMeervoud(it,w);
   if(!s){alles=false;break;}
   score+=s;
  }
  if(!alles)continue;
  if(it._naam===volledig||it._aliases.includes(volledig)||(engels&&(it._naamEn===volledig||it._aliasesEn.includes(volledig))))score+=2;
  res.push([score,it]);
 }
 // Bij gelijke score eerst de kortste naam: de naam die de klant ziet (de Engelse als het item er een heeft).
 const lengte=it=>(it.en?.name||it.name).length;
 res.sort((a,b)=>b[0]-a[0]||lengte(a[1])-lengte(b[1]));
 return res.slice(0,limiet).map(x=>x[1]);
}
