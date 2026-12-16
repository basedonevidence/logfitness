// Is een eigen oefening dezelfde als een oefening die de lijst al heeft? Dan komt ze er niet nog eens bij.
//
// Het vergelijkt namen, niet bewegingen: twee oefeningen zijn dezelfde als hun naam, na het wegdenken van
// vulwoorden, meervouden en het woord voor het materiaal, dezelfde woorden overhoudt, en ze met hetzelfde soort
// materiaal gebeuren. "Dumbbell Fly (Flat)" en "Fly (Dumbbell)" zijn zo dezelfde, net als "Pull-up (Smal)" en
// "Close-Grip Pull-Up". Dezelfde oefening onder een heel andere naam vindt dit niet: die staat met de hand in
// scripts/eigen-oefeningen/gedekt.json.
const plat=tekst=>String(tekst||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// Woordgroepen die hetzelfde betekenen, in de volgorde waarin ze vervangen worden.
const ZELFDE_GROEP=Object.freeze([
 [/\bhigh to low\b/g,'hooglaag'],[/\blow to high\b/g,'laaghoog'],
 [/\bpush ?ups?\b/g,'pushup'],[/\bpull ?ups?\b/g,'pullup'],[/\bchin ?ups?\b/g,'chinup'],[/\bsit ?ups?\b/g,'situp'],[/\bstep ?ups?\b/g,'stepup'],[/\bstep ?downs?\b/g,'stepdown'],
 [/\b(one|single|1) arm(ed)?\b/g,'enkelarm'],[/\b(one|single|1) leg(ged)?\b/g,'enkelbeen'],[/\b(two|2) arm(ed)?\b/g,' '],[/\bunilateral\b/g,'enkelarm'],
 [/\b(shoulder|military) press\b/g,'overhead press'],[/\bback squat\b/g,'squat'],[/\bbiceps? curls?\b/g,'curl'],[/\b(press ?down|push ?down)s?\b/g,'pushdown'],
 [/\bskull ?crushers?\b/g,'skullcrusher'],[/\bpull ?downs?\b/g,'pulldown'],[/\bfly(e|es|s)?\b|\bflies\b/g,'fly'],[/\be ?z( curl)?( ?bar)?\b/g,'ez'],
 [/\b(stability|exercise|swiss) ball\b|\bfitnessbal\b/g,'bal'],[/\bmedicine ball\b/g,'medbal'],[/\b(rear|backward) lunges?\b/g,'reverse lunge'],
 [/\bhyper ?extensions?\b/g,'back extension'],[/\bromanian deadlifts?\b|\brdl\b/g,'rdl'],[/\bstiff legged\b/g,'stiff leg'],[/\bkettlebells\b/g,'kettlebell'],
 [/\bresistance bands?\b|\bbands\b/g,'band'],[/\bsmith machine\b/g,'smith'],[/\btrap bar\b/g,'trapbar'],[/\bt bar\b/g,'tbar'],[/\bv bar\b/g,'vbar'],
 [/\b(close|narrow)( grip)?\b|\bsmal\b/g,'close'],[/\bwide( grip)?\b|\bbreed\b/g,'wide'],[/\bneutral( grip)?\b|\bhammer grip\b/g,'neutral'],
 [/\b(reverse grip|underhand|supinated)\b/g,'underhand'],[/\b(overhand|pronated)\b/g,' '],
 [/\bknie\b/g,'knee'],[/\bliggend\b/g,'lying'],[/\bzittend\b/g,'seated'],[/\bstaand\b/g,'standing'],[/\bgraden\b/g,' '],
 [/\bdumbbells\b/g,'dumbbell'],[/\balternate\b/g,'alternating'],[/\btriceps?\b/g,'triceps'],[/\bglutes?\b/g,'glute'],[/\bquads?\b|\bquadriceps\b/g,'quad'],
 [/\bcal(f|ves)\b/g,'calf'],[/\bhamstrings?\b/g,'hamstring'],[/\bdelts?\b|\bdeltoids?\b/g,'delt'],[/\blats?\b/g,'lat'],
]);
const VULWOORD=new Set(['with','the','a','an','on','of','to','and','in','at','for','from','grip','standing','flat','conventional','standard','regular','basic','bodyweight','exercise','position']);
// Woorden die alleen het materiaal noemen: dat zit al in het soort materiaal.
const MATERIAALWOORD=new Set(['barbell','dumbbell','kettlebell','cable','machine','smith','band','ez','trx','landmine','plate','trapbar','bar','ring','rings','bal','medbal']);
const enkelvoud=woord=>woord.length>4&&woord.endsWith('s')&&!woord.endsWith('ss')&&!['triceps','biceps','press'].includes(woord)?(/(ch|sh|x|ss)es$/.test(woord)?woord.slice(0,-2):woord.slice(0,-1)):woord;

export function woordenVan(naam){
 let tekst=` ${plat(naam)} `;
 for(const [groep,woord] of ZELFDE_GROEP)tekst=tekst.replace(groep,woord);
 return [...new Set(tekst.split(/\s+/).filter(Boolean).map(enkelvoud).filter(woord=>!VULWOORD.has(woord)&&!MATERIAALWOORD.has(woord)))].sort();
}
// Het soort materiaal van een oefening: uit haar materiaal en haar namen. Een oefening kan er meer dan één hebben
// ("dumbbell of kettlebell").
const SOORTEN=Object.freeze([
 ['smith',/smith/],['kettlebell',/kettlebell/],['dumbbell',/dumbbell/],['ez',/\bez\b/],['trapbar',/trapbar|trap bar/],['landmine',/landmine/],['barbell',/barbell/],
 ['kabel',/cable/],['band',/\bband/],['trx',/\btrx\b|suspension|\brings?\b/],['bal',/\bbal\b|fitnessbal|(stability|exercise|swiss) ball/],['medbal',/medbal|medicine ball/],
 ['machine',/machine|pec deck|ghd|hyperextension bank/],['schijf',/\bplate\b/],['roller',/foam roll/],['massagebal',/massagebal|massage ball/]]);
export function soortenVan(oefening){
 const tekst=plat(`${oefening.equipment||''} ${oefening.name_en||''} ${oefening.name_nl||''}`).replace(/\be ?z( curl)?( ?bar)?\b/g,'ez');
 let uit=SOORTEN.filter(([,woorden])=>woorden.test(tekst)).map(([soort])=>soort);
 // "cable machine" en "smith machine" zijn geen toestel met een vaste baan en een gewichtenstapel.
 if(!/machine|pec deck|ghd|hyperextension bank/.test(tekst.replace(/(smith|cable) machine/g,' ')))uit=uit.filter(soort=>soort!=='machine');
 return uit.length?uit:['lichaam'];
}
// Het soort materiaal van een eigen oefening: dat van de rij waar ze uit komt, niet wat er toevallig in haar naam staat.
const SOORT_VAN_MATERIAAL=Object.freeze({bodyweight:'lichaam',pullupbar:'lichaam',box:'lichaam',bench:'lichaam',wall:'lichaam',chair:'lichaam',cable:'kabel',plate:'schijf',medball:'medbal',ball:'bal',rings:'ringen'});
export const soortVanMateriaal=materiaal=>SOORT_VAN_MATERIAAL[materiaal]||materiaal;
// De sleutels van een oefening: per soort materiaal en per naam één.
export function sleutelsVan(oefening,soorten=soortenVan(oefening)){
 const uit=new Set();
 // "Banded Row" met een band is gewoon de roeibeweging met de band; "Banded Push-up" is een push-up met een band erbij.
 for(const soort of soorten)for(const naam of new Set([oefening.name_nl,oefening.name_en]))if(naam)uit.add(`${soort}|${woordenVan(naam).filter(woord=>woord!=='banded'||soort!=='band').join(' ')}`);
 return [...uit];
}
// Verdeelt de kandidaten: nieuw = wat erbij mag, gedekt = wat de lijst al heeft (met het nummer van die oefening).
// metDeHand: {sleutel van de kandidaat (bron_id): nummer van de oefening die ze dekt}. houden: sleutels die er
// toch bij komen, ook al heet een bestaande oefening bijna zo. soortVan(kandidaat) = haar soort materiaal.
export function verdeel(kandidaten,bestaand,metDeHand={},{houden=[],soortVan=null}={}){
 const opSleutel=new Map(),opNaam=new Map(),letterlijk=naam=>plat(naam).replace(/ /g,'');
 for(const o of bestaand){
  for(const sleutel of sleutelsVan(o))if(!opSleutel.has(sleutel))opSleutel.set(sleutel,o.id);
  // Precies dezelfde naam is altijd dezelfde oefening, wat het materiaal ook is.
  for(const naam of [o.name_nl,o.name_en])if(naam&&!opNaam.has(letterlijk(naam)))opNaam.set(letterlijk(naam),o.id);
 }
 const ids=new Set(bestaand.map(o=>o.id)),nieuw=[],gedekt=[];
 for(const [sleutel,doel] of Object.entries(metDeHand)){
  if(!ids.has(doel))throw new Error(`gedekt.json: ${sleutel} wijst naar ${doel}, en dat nummer bestaat niet`);
  if(!kandidaten.some(o=>o.bron_id===sleutel))throw new Error(`gedekt.json: ${sleutel} is geen eigen oefening`);
 }
 const blijft=new Set(houden);
 for(const sleutel of blijft){
  if(!kandidaten.some(o=>o.bron_id===sleutel))throw new Error(`gedekt.json: ${sleutel} (houden) is geen eigen oefening`);
  if(sleutel in metDeHand)throw new Error(`gedekt.json: ${sleutel} staat bij gedekt en bij houden`);
 }
 for(const o of kandidaten){
  const doel=metDeHand[o.bron_id]||[o.name_nl,o.name_en].map(naam=>opNaam.get(letterlijk(naam))).find(Boolean)||(blijft.has(o.bron_id)?null:sleutelsVan(o,(soortVan&&soortVan(o))?[soortVan(o)]:undefined).map(sleutel=>opSleutel.get(sleutel)).find(Boolean));
  if(doel)gedekt.push([o,doel]);else nieuw.push(o);
 }
 return {nieuw,gedekt};
}
