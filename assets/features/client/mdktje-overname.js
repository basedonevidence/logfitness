// Jouw MDK’tje: de kaart van een voorstel uit een schermafbeelding (27/11/2026, zie mdktje-scherm.js).
// De kaart toont wat er op het scherm stond en bij welke dag het hoort. De klant kijkt het na, past aan waar nodig
// en tikt op Bewaren: pas dan gaat er iets naar zijn logboek, langs dezelfde weg als wanneer hij het zelf invult.
// Het rekenwerk en de controles staan in mdktje-scherm.js; hier staat alleen het scherm.
import {saveRecord,listRecords,today} from '../../services/index.js';
import {t,locale} from '../../ui/taal.js';
import {MEAL_LABELS,MEAL_TYPES} from './meal-review-model.js';
import {setTekst} from './records-model.js';
import {SCHERM_VELDEN,overnameRijen,overschrijft,kiestMaaltijd,heeftSchatting,aantalRijen,duurTekst,geldigeOvername,staatAl,setsZonderKg,zetKg} from './mdktje-scherm.js';

function el(tag,klasse,tekst){const n=document.createElement(tag);if(klasse)n.className=klasse;if(tekst!==undefined)n.textContent=tekst;return n;}
// Een knop in de kaart neemt de focus niet over van het invoerveld van de chat (zoals bij een voorstel).
function knop(klasse,tekst){const b=el('button',klasse,tekst);b.type='button';b.onmousedown=event=>event.preventDefault();return b;}
const getal=n=>new Intl.NumberFormat(locale(),{maximumFractionDigits:2}).format(n);
const dagTekst=datum=>new Intl.DateTimeFormat(locale(),{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${datum}T12:00:00Z`));
const TABEL={dag:'daily_logs',meting:'body_metrics'};
// Voeding en trainingen komen erbij in het logboek: daar kijkt de kaart eerst of het er al staat.
const ERBIJ={voeding:'nutrition_logs',training:'workout_logs'};
let oefenlijst=null;
const laadOefenlijst=()=>(oefenlijst??=fetch('/data/exercises.json').then(r=>r.ok?r.json():{exercises:[]}).then(d=>d.exercises||[]).catch(()=>{oefenlijst=null;return [];}));

const productRegel=i=>[i.kcal!==undefined?`${getal(i.kcal)} kcal`:'',i.eiwit!==undefined?t('{n} g eiwit',{n:getal(i.eiwit)}):'',i.kh!==undefined?t('{n} g koolhydraten',{n:getal(i.kh)}):'',i.vet!==undefined?t('{n} g vet',{n:getal(i.vet)}):'',i.vezels!==undefined?t('{n} g vezels',{n:getal(i.vezels)}):''].filter(Boolean).join(' · ');
// Wat niet bij het product op het scherm stond en dus geschat is, staat er met naam bij.
const schatNaam=veld=>({kcal:'kcal',eiwit:t('eiwit'),kh:t('koolhydraten'),vet:t('vet'),vezels:t('vezels')})[veld];
const schatRegel=i=>i.geschat?.length?t('Geschat: {lijst}',{lijst:i.geschat.map(schatNaam).join(', ')}):'';

// `actie` is het stukje van het bericht dat bewaard wordt; `bewaar` schrijft het gesprek weg, `gebaar` laat het
// botje in de kop iets doen, `hertekend` tekent het gesprek opnieuw.
export function overnameKaart(actie,{gebruiker,bewaar=()=>{},gebaar=()=>{},hertekend=()=>{}}){
 const kaart=el('section','vraag-actie vraag-overname');kaart.dataset.soort='overname';kaart.dataset.deel=actie.deel;kaart.dataset.stand=actie.stand;
 const KOP={voeding:t('Voeding uit je schermafbeelding'),dag:t('Gezondheidsgegevens uit je schermafbeelding'),meting:t('Meting uit je schermafbeelding'),training:t('Training uit je schermafbeelding')};
 const WAAR={voeding:['/app/voeding.html',t('Bekijk je dag')],dag:['/app/daglog.html',t('Bekijk je dagboek')],meting:['/app/metingen.html',t('Bekijk je metingen')],training:['/app/progressie.html',t('Bekijk je voortgang')]};
 kaart.append(el('p','vraag-actie-kop',actie.app?`${KOP[actie.deel]} (${actie.app})`:KOP[actie.deel]));

 if(actie.stand==='bewaard'){
  const link=el('a','vraag-actie-link',WAAR[actie.deel][1]);link.href=WAAR[actie.deel][0];
  kaart.append(el('p','vraag-actie-regel',t('Bewaard bij {dag}.',{dag:dagTekst(actie.resultaat.datum)})),link);
  return kaart;
 }

 // De dag: ingevuld als ze op het scherm stond, anders kiest de klant ze.
 const open=actie.stand==='open',dagVak=el('label','vraag-overname-dag'),dag=el('input');
 dag.type='date';dag.max=today();dag.value=actie.datum||'';dag.disabled=!open;dag.setAttribute('aria-label',t('Dag van deze gegevens'));
 dag.onchange=()=>{actie.datum=dag.value&&dag.value<=today()?dag.value:'';zeker=false;bewaar();dagHint();melding.textContent='';};
 const hint=el('small','vraag-overname-hint');
 function dagHint(){hint.textContent=actie.datum?(actie.datumTekst?t('Op het scherm: {tekst}',{tekst:actie.datumTekst}):''):t('Er staat geen dag op het scherm. Kies de dag.');hint.hidden=!hint.textContent;}
 dagVak.append(el('span','',t('Dag')),dag);kaart.append(dagVak,hint);dagHint();

 const lijst=el('ul','vraag-voorstel-regels vraag-overname-regels');
 if(actie.deel==='voeding'){
  actie.items.forEach((item,i)=>{
   const li=el('li'),tekst=el('span','vraag-overname-product');
   tekst.append(el('strong','',item.hoeveelheid?`${item.naam} · ${item.hoeveelheid}`:item.naam),el('small','',[item.maaltijd?t(MEAL_LABELS[item.maaltijd]):'',productRegel(item)].filter(Boolean).join(' · ')));
   if(schatRegel(item))tekst.append(el('small','vraag-overname-geschat',schatRegel(item)));
   li.append(tekst);
   if(open&&actie.items.length>1){
    const weg=knop('vraag-overname-weg','×');weg.setAttribute('aria-label',t('Haal {naam} weg',{naam:item.naam}));
    weg.onclick=()=>{actie.items.splice(i,1);bewaar();hertekend();};li.append(weg);
   }
   lijst.append(li);
  });
 }else if(actie.deel==='training'){
  const kop=[actie.naam||'',actie.duur!==undefined?t('{n} min',{n:getal(actie.duur)}):'',actie.afstand!==undefined?`${getal(actie.afstand)} km`:''].filter(Boolean).join(' · ');
  if(kop){const li=el('li');li.append(el('span','vraag-voorstel-naam',kop));lijst.append(li);}
  for(const oefening of actie.oefeningen){
   const li=el('li'),sets=el('span','vraag-voorstel-waarde'),toonSets=()=>{sets.textContent=oefening.sets.map(s=>Number.isFinite(s.kg)?`${s.reps} × ${getal(s.kg)} kg`:setTekst(s)).join(', ');};
   toonSets();li.append(el('span','vraag-voorstel-naam',oefening.naam),sets);lijst.append(li);
   const zonder=open?setsZonderKg(oefening):[];
   if(!zonder.length)continue;
   // Er stond geen gewicht op het scherm: de kaart vraagt het, en leeg laten mag.
   const vraag=el('li'),naam=el('label','vraag-voorstel-naam',t('Hoeveel kg?')),invoer=el('input','vraag-overname-getal'),nu=oefening.sets[zonder[0]].kg;
   invoer.type='number';invoer.inputMode='decimal';invoer.step='0.01';invoer.min='0';invoer.max='1500';invoer.value=Number.isFinite(nu)?String(nu):'';
   invoer.id=`overname-kg-${Math.random().toString(36).slice(2,8)}`;naam.htmlFor=invoer.id;invoer.setAttribute('aria-label',t('Kg voor {naam}, leeg laten mag',{naam:oefening.naam}));
   invoer.oninput=()=>{const kg=invoer.value===''?null:Number(invoer.value);if(invoer.validity.badInput||(kg!==null&&!(kg>=0&&kg<=1500)))return;zetKg(oefening,kg);zeker=false;bewaar();toonSets();};
   vraag.append(naam,invoer);lijst.append(vraag);
  }
 }else{
  // Gewicht, stappen en de rest: de klant kan het getal nog aanpassen. De slaapduur staat er zoals op het scherm.
  for(const [sleutel,waarde] of Object.entries(actie.waarden)){
   const veld=SCHERM_VELDEN[actie.deel][sleutel],li=el('li'),naam=el('label','vraag-voorstel-naam',veld.eenheid?`${t(veld.label)} (${veld.eenheid})`:t(veld.label));
   li.append(naam);
   if(veld.soort==='slaap'||!open)li.append(el('span','vraag-voorstel-waarde',veld.soort==='slaap'?duurTekst(waarde):getal(waarde)));
   else{
    const invoer=el('input','vraag-overname-getal');invoer.type='number';invoer.inputMode=veld.geheel?'numeric':'decimal';invoer.step=veld.geheel?'1':'0.01';invoer.min=String(veld.min);invoer.max=String(veld.max);invoer.value=String(waarde);invoer.id=`overname-${sleutel}-${Math.random().toString(36).slice(2,8)}`;naam.htmlFor=invoer.id;
    invoer.oninput=()=>{const nieuw=Number(invoer.value);if(invoer.value===''||!Number.isFinite(nieuw)||nieuw<veld.min||nieuw>veld.max||(veld.geheel&&!Number.isInteger(nieuw)))return;actie.waarden[sleutel]=nieuw;zeker=false;bewaar();};
    li.append(invoer);
   }
   lijst.append(li);
  }
 }
 kaart.append(lijst);

 // Producten zonder maaltijd op het scherm: de klant kiest ze.
 if(open&&kiestMaaltijd(actie)){
  const vak=el('label','vraag-overname-dag'),keuze=el('select');keuze.setAttribute('aria-label',t('Maaltijd'));
  const leeg=el('option','',t('Kies een maaltijd'));leeg.value='';keuze.append(leeg);
  for(const soort of MEAL_TYPES){const optie=el('option','',t(MEAL_LABELS[soort]));optie.value=soort;keuze.append(optie);}
  keuze.value=actie.maaltijd||'';keuze.onchange=()=>{if(keuze.value)actie.maaltijd=keuze.value;else delete actie.maaltijd;bewaar();};
  vak.append(el('span','',t('Maaltijd')),keuze);kaart.append(vak);
 }
 if(open&&heeftSchatting(actie))kaart.append(el('p','vraag-voorstel-reden vraag-overname-schatting',t('Wat niet op je schermafbeelding stond, is geschat zoals bij een foto van een maaltijd. Kijk het na.')));
 if(actie.overig?.length)kaart.append(el('p','vraag-voorstel-reden',`${t('Ook op het scherm, zonder plaats in de app:')} ${actie.overig.join('; ')}`));
 if(actie.onleesbaar)kaart.append(el('p','vraag-voorstel-reden vraag-overname-onleesbaar',`${t('Niet leesbaar:')} ${actie.onleesbaar}`));

 const melding=el('p','vraag-voorstel-stand');melding.setAttribute('role','status');
 if(!open){melding.textContent=t('Niet bewaard.');kaart.append(melding);return kaart;}
 const knoppen=el('div','vraag-voorstel-knoppen'),ja=knop('vraag-voorstel-ja',t('Bewaren')),nee=knop('vraag-voorstel-nee',t('Niet nu'));
 // `zeker`: de klant zag dat er voor die dag al een waarde staat en tikte opnieuw.
 let zeker=false;
 const fout=tekst=>{melding.textContent=tekst;melding.classList.add('vraag-voorstel-stand--fout');};
 ja.onclick=async()=>{
  if(ja.disabled)return;melding.textContent='';melding.classList.remove('vraag-voorstel-stand--fout');
  if(!actie.datum){fout(t('Kies eerst de dag waar deze gegevens bij horen.'));dag.focus();return;}
  if(kiestMaaltijd(actie)&&!actie.maaltijd){fout(t('Kies eerst bij welke maaltijd dit hoort.'));return;}
  if(!geldigeOvername(actie)){fout(t('Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw.'));return;}
  ja.disabled=true;nee.disabled=true;ja.textContent=t('Bezig…');
  try{
   // Dezelfde codes bij een nieuwe poging, zodat een verloren antwoord niets dubbel in het logboek zet.
   if(!Array.isArray(actie.ids)||actie.ids.length<aantalRijen(actie)){actie.ids=Array.from({length:aantalRijen(actie)},()=>crypto.randomUUID());bewaar();}
   let bestaand=null;
   if(TABEL[actie.deel]){
    bestaand=(await listRecords(TABEL[actie.deel],{userId:gebruiker,from:actie.datum,to:actie.datum,limit:1}))[0]?.data||null;
    const anders=overschrijft(actie,bestaand);
    if(anders.length&&!zeker){
     zeker=true;ja.disabled=false;nee.disabled=false;ja.textContent=t('Toch bewaren');
     melding.textContent=t('Voor die dag staat er al iets anders: {lijst}. Tik op Toch bewaren om het te vervangen.',{lijst:anders.map(a=>`${t(SCHERM_VELDEN[actie.deel][a.sleutel].label)} ${a.was}`).join(', ')});
     return;
    }
   }
   if(ERBIJ[actie.deel]&&!zeker){
    const al=staatAl(actie,(await listRecords(ERBIJ[actie.deel],{userId:gebruiker,from:actie.datum,to:actie.datum,limit:100})).map(r=>r?.data));
    if(al.length){
     zeker=true;ja.disabled=false;nee.disabled=false;ja.textContent=t('Toch bewaren');
     const waar={dag:dagTekst(actie.datum),lijst:al.join(', ')};
     melding.textContent=actie.deel==='training'?t('Deze training staat al in je logboek van {dag}. Wil je ze er nog eens bij zetten? Tik dan op Toch bewaren.',waar)
      :al.length===actie.items.length?t('Dit staat al in je dagboek van {dag}. Wil je het er nog eens bij zetten? Tik dan op Toch bewaren.',waar)
      :t('Dit staat al in je dagboek van {dag}: {lijst}. Haal weg wat er al staat, of tik op Toch bewaren om alles toe te voegen.',waar);
     return;
    }
   }
   const rijen=overnameRijen(actie,{gebruiker,bestaand,catalogus:actie.deel==='training'&&actie.oefeningen.length?await laadOefenlijst():[]});
   for(const {tabel,rij} of rijen)await saveRecord(tabel,rij);
   Object.assign(actie,{stand:'bewaard',resultaat:{datum:actie.datum,aantal:rijen.length}});
   bewaar();gebaar('toegepast');hertekend();
  }catch(error){ja.disabled=false;nee.disabled=false;ja.textContent=t('Bewaren');fout(t(error?.message)||t('Bewaren is niet gelukt. Probeer opnieuw.'));}
 };
 nee.onclick=()=>{actie.stand='gesloten';bewaar();hertekend();};
 knoppen.append(ja,nee);kaart.append(knoppen,melding);
 return kaart;
}
