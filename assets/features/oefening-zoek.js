// Een oefening zoeken in de oefenlijst (ruim 5.000 oefeningen), voor klant en coach. Zuivere functies: geen
// databank, geen scherm.
//  - Elk woord van de zoekvraag moet ergens passen: in de naam, de spiergroep, de spieren of het materiaal.
//    "kabel rug" vindt dus een rugoefening aan de kabel, "dumbbell press borst" een borstdruk met dumbbells.
//  - Nederlandse woorden vinden de Engelse namen (halter, kabel, opdrukken, bankdrukken, borst ...), en streepjes of spaties
//    maken niet uit: "pushup", "push-up" en "push up" zijn dezelfde vraag. Een woord past vanaf het begin van
//    een woord: "rug" vindt geen "shrug". Een spierwoord ("rug", "borst") past in de naam alleen als heel woord:
//    "rug" maakt van "Zwemmen (Rugslag)" geen rugoefening.
//  - De beste treffer staat bovenaan: eerst de naam die precies klopt, dan de basisoefening van de eigen lijst met
//    de minste woorden erbij ("Back Squat" voor "Squat (Smith Machine)"), dan wat alle woorden in de
//    naam heeft, dan wat alleen op spier of materiaal past (de hoofdspier voor een hulpspier). Bij gelijke stand gaat
//    een oefening met tekening voor.
const plat=tekst=>String(tekst||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9°]+/g,' ').trim();
// Wat een woord van de klant ook mag betekenen. Links het woord (zonder meervoud), rechts wat in de lijst staat.
const ANDERS=Object.freeze({
 halter:['dumbbell','barbell'],halters:['dumbbell','barbell'],dumbbell:['dumbbells'],dumbell:['dumbbell'],stang:['barbell','bar'],kabel:['cable'],kabels:['cable'],
 elastiek:['band'],weerstandsband:['band'],toestel:['machine'],apparaat:['machine'],bal:['ball','fitnessbal'],gewichtsschijf:['plate'],schijf:['plate'],
 lichaamsgewicht:['bodyweight'],bank:['bench'],touw:['rope'],ringen:['ring'],kettlebel:['kettlebell'],
 chest:['borst'],back:['rug'],legs:['benen'],glutes:['billen'],bil:['billen'],shoulders:['schouders'],schouder:['schouders'],arms:['armen'],arm:['armen'],
 abs:['core','buik'],buikspieren:['core','buik'],buik:['core','buik'],calves:['kuiten'],kuit:['kuiten'],neck:['nek'],been:['benen'],
 rekken:['mobiliteit','stretch'],stretchen:['mobiliteit','stretch'],stretching:['mobiliteit','stretch'],losmaken:['mobiliteit','roll'],mobility:['mobiliteit'],
 opdrukken:['push up','pushup'],optrekken:['pull up','pullup'],pushup:['push up'],pushups:['push up'],pullup:['pull up'],pullups:['pull up'],chinup:['chin up'],situp:['sit up'],situps:['sit up'],stepup:['step up'],
 rug:['bovenrug','onderrug','lats'],kniebuiging:['squat'],uitvalspas:['lunge'],roeien:['row'],planken:['plank'],lopen:['run','lopen'],
 bovenbenen:['quadriceps','hamstrings'],dijen:['quadriceps','hamstrings'],onderrug:['onderrug'],bovenrug:['bovenrug'],bicep:['biceps'],tricep:['triceps'],
 quads:['quadriceps'],hams:['hamstrings'],lat:['lats'],onderarm:['onderarmen'],
 // Nederlandse woorden voor de oefening zelf: de namen in de lijst zijn Engels.
 bankdrukken:['bench press'],bankdruk:['bench press'],schouderdrukken:['shoulder press','overhead press'],drukken:['press'],beenpers:['leg press'],beendrukken:['leg press'],
 kniebuigen:['squat'],kniebuigingen:['squat'],squatten:['squat'],uitvalspassen:['lunge'],deadliften:['deadlift'],dippen:['dip'],curlen:['curl'],
 beenstrekken:['leg extension'],beenbuigen:['leg curl'],beenheffen:['leg raise'],kuitheffen:['calf raise'],heffen:['raise'],schouderophalen:['shrug'],
 brug:['bridge'],bruggetje:['bridge'],heupbrug:['glute bridge','hip bridge'],bilbrug:['glute bridge','hip bridge'],hangen:['hang'],trekken:['pull'],duwen:['push'],
 springen:['jump'],sprong:['jump'],touwtjespringen:['jump rope','rope jump'],touwspringen:['jump rope','rope jump'],fietsen:['bike','bicycle','cycling'],wandelen:['walk'],sprinten:['sprint'],
 zittend:['seated'],staand:['standing'],liggend:['lying'],schuin:['incline'],omgekeerd:['reverse'],breed:['wide'],smal:['close','narrow'],zijwaarts:['lateral','side'],
 eenbenig:['single leg','one leg'],eenarmig:['single arm','one arm'],
 bilspieren:['billen'],borstspieren:['borst'],rugspieren:['bovenrug','onderrug','lats'],beenspieren:['benen'],armspieren:['armen'],schouderspieren:['schouders'],kuitspieren:['kuiten'],nekspieren:['nek'],
 medicijnbal:['medicine ball'],schuimrol:['foam roller'],foamroller:['foam roller'],gewichten:['dumbbell','barbell','weighted']});
// Een meervoud vindt ook het enkelvoud: "lunges" vindt "Lunge", "crunches" vindt "Crunch". Niet voor woorden die
// zonder s iets anders worden ("lats" is geen "lateral", "hams" geen "hammer").
const GEEN_ENKELVOUD=new Set(['lats','hams','abs','delts','plus','bus']);
const enkelvoud=woord=>{
 if(woord.length<4||!woord.endsWith('s')||woord.endsWith('ss')||GEEN_ENKELVOUD.has(woord))return '';
 return /(ch|sh|x|ss)es$/.test(woord)?woord.slice(0,-2):woord.slice(0,-1);
};
// "push ups", "pull-ups" en "sit ups" zijn dezelfde vraag als "push up", "pull up" en "sit up".
const zonderUps=vraag=>vraag.replace(/\b(push|pull|chin|sit|step|press|muscle|get) ups\b/g,'$1 up');
// Woorden voor een spier of spiergroep. Komt zo'n woord uit de lijst hierboven (de klant typte "rug", de lijst kent
// "lats"), dan telt het alleen bij de spieren van de oefening en niet in haar naam: anders staat bij "rug" een
// oefening met toevallig "lats" in de naam boven alle andere rugoefeningen.
const SPIERWOORD=new Set(['borst','rug','bovenrug','onderrug','lats','benen','billen','schouders','armen','core','buik','kuiten','nek','quadriceps','hamstrings','biceps','triceps','onderarmen','mobiliteit']);
// De tekst waarin gezocht wordt, één keer per oefening uitgerekend.
const teksten=new WeakMap();
function tekstVan(oefening,vertaal){
 let uit=teksten.get(oefening);
 if(!uit){
  const naam=plat(`${oefening.name_nl||''} ${oefening.name_en&&oefening.name_en!==oefening.name_nl?oefening.name_en:''}`);
  // hoofd = waar de oefening voor dient (spiergroep en hoofdspieren); erbij = materiaal en hulpspieren.
  const groep=oefening.spiergroep||'',hoofd=plat([groep,vertaal?vertaal(groep):'',...(oefening.spieren||[])].join(' ')),erbij=plat([oefening.equipment,...(oefening.secundair||[])].join(' '));
  uit={naam,naamDicht:plat(String(oefening.name_nl||'').replace(/-/g,'')),eerste:plat(oefening.name_nl),hoofd,erbij};teksten.set(oefening,uit);
 }
 return uit;
}
const begintWoord=(tekst,woord)=>tekst.startsWith(woord)||tekst.includes(` ${woord}`);
// Hoe goed een oefening op de zoekvraag past: 0 = niet, hoger = beter.
export function zoekScore(oefening,query,vertaal){
 const vraag=zonderUps(plat(query));if(!vraag)return 1;
 const {naam,naamDicht,eerste,hoofd,erbij}=tekstVan(oefening,vertaal);
 // "push up" vindt ook "Pushups": de hele vraag aaneengeschreven mag aan het begin van een woord staan.
 const woordenlijst=vraag.split(' '),aaneen=woordenlijst.length>1?vraag.replace(/ /g,''):'';
 const alsEenWoord=aaneen&&(begintWoord(naam,aaneen)||begintWoord(naamDicht,aaneen));
 let score=0,inNaam=true,heleWoorden=0;
 for(const woord of woordenlijst){
  const enkel=enkelvoud(woord),kandidaten=[woord,...(ANDERS[woord]||[]),...(enkel?[enkel,...(ANDERS[enkel]||[])]:[])];
  // In de naam telt het woord zoals getypt, of een vertaling die geen spierwoord is (halter → dumbbell).
  const voorNaam=kandidaten.filter((k,i)=>i===0||k===enkel||!SPIERWOORD.has(k));
  const heelWoord=k=>[k,`${k}s`,`${k}es`].some(vorm=>` ${naam} `.includes(` ${vorm} `));
  if(voorNaam.some(k=>SPIERWOORD.has(k)?heelWoord(k):begintWoord(naam,k)||begintWoord(naamDicht,k))){
   score+=4;
   // Het hele woord weegt zwaarder dan het begin van een woord: "row" hoort bij "Barbell Row", niet bij "Rowing".
   if(voorNaam.some(heelWoord))heleWoorden+=1;
  }
  // Een oefening die voor die spier dient, gaat voor een oefening waar ze alleen meehelpt.
  else if(kandidaten.some(k=>begintWoord(hoofd,k))){score+=2;inNaam=false;}
  else if(kandidaten.some(k=>begintWoord(erbij,k))){score+=1;inNaam=false;}
  else if(alsEenWoord)score+=3;
  else return 0;
 }
 // De naam die klopt of ermee begint weegt het zwaarst, ook als de klant het meervoud typte.
 const vormen=[vraag,woordenlijst.map(w=>enkelvoud(w)||w).join(' ')];
 if(vormen.some(v=>eerste===v))score+=20;else if(vormen.some(v=>eerste.startsWith(v)))score+=4.2;else if(vormen.some(v=>begintWoord(naam,v)||begintWoord(naamDicht,v)))score+=4;
 const eigen=oefening.custom||!oefening.source;
 if(inNaam){
  // Wie een oefening bij naam zoekt, wil eerst de basisoefening: de eigen lijst, dan Workout Guide, dan de grote
  // aangevulde lijst, en binnen elk de naam met de minste woorden erbij ("Back Squat" voor "Squat (Smith Machine)").
  const gevraagd=new Set(vormen.join(' ').split(' ')),erbijWoorden=eerste.split(' ').filter(w=>w&&!gevraagd.has(w)&&!gevraagd.has(enkelvoud(w))).length;
  score+=heleWoorden+(eigen?3:oefening.source==='workout-guide'?1.5:0)-0.5*Math.min(erbijWoorden,6);
 }else if(eigen)score+=0.3;
 // Bij gelijke stand gaat een oefening met tekening voor.
 return score+(oefening.art?0.5:0);
}
// De oefeningen die passen, de beste eerst. Zonder zoekvraag blijft de volgorde van de lijst.
export function zoekOefeningen(lijst,query,{vertaal=null}={}){
 if(!plat(query))return [...lijst];
 const gevonden=[];
 for(const oefening of lijst){const score=zoekScore(oefening,query,vertaal);if(score>0)gevonden.push([score,oefening]);}
 return gevonden.sort((a,b)=>b[0]-a[0]||String(a[1].name_nl||'').length-String(b[1].name_nl||'').length||String(a[1].name_nl||'').localeCompare(String(b[1].name_nl||''))).map(([,oefening])=>oefening);
}
