// Het advies op het dagboek voor een Kompas-lid (22/12/2026): één rij onder de kaart. Tikken vraagt het advies; staat er
// al een, dan klapt de rij het open en dicht. Het advies blijft op het toestel staan onder dezelfde naam als in de
// panelen (data-panel.js), en dezelfde dag, dezelfde taal en dezelfde vraag kosten geen tweede beurt van de AI.
//
// De pagina haalt deze module pas op als Kompas aanstaat: wie begeleiding heeft, laadt en ziet er niets van.
import {saveRecord,today} from '../../services/index.js';
import {askAi} from '../../services/ai.js';
import {t,taal} from '../../ui/taal.js';
import {SECTION_META,adviceIsEmpty,normalizeSectionAdvice,sectionRequestId} from './kompas-advice-model.js';
import {KOMPAS_AI_UIT,toonKompasAiAan} from './kompas-ai-aan.js';
import {toonDatum} from './dagboek-kaart-model.js';

const DEEL='dagboek';
const maak=(tag,klasse='',tekst='')=>{const el=document.createElement(tag);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};

export function toonDagboekAdvies({plaats,userId}){
 const sleutel=`mdk2-kompas-section-${userId}-${DEEL}${taal()==='nl'?'':`-${taal()}`}`;
 const lees=()=>{try{const oud=JSON.parse(localStorage.getItem(sleutel)||'null');return oud&&typeof oud==='object'?oud:{};}catch{return {};}};
 const schrijf=waarde=>{try{localStorage.setItem(sleutel,JSON.stringify(waarde));}catch{/* dan staat het er enkel tot je de pagina verlaat */}};
 const vroeger=lees();
 let advies=vroeger.entry?.date&&vroeger.entry?.advice?vroeger.entry:null,opnieuw=vroeger.retry||null,open=false,bezig=false;

 const kaart=maak('section','dk-kaart dk-rijen'),rij=maak('button','dk-rij'),naam=maak('span','dk-rij-naam'),onder=maak('small'),waarde=maak('span','dk-rij-waarde is-leeg'),pijl=maak('span','dk-pijl'),vak=maak('div','kompas-section-answer');
 rij.type='button';rij.dataset.advice=DEEL;vak.dataset.section=DEEL;vak.id='dagboek-advies';vak.hidden=true;pijl.setAttribute('aria-hidden','true');
 naam.append(maak('b','',t('Advies op je dagboek')),onder);rij.append(naam,' ',waarde,' ',pijl);kaart.append(rij,vak);
 rij.title=t(SECTION_META[DEEL].hint);

 function teken(){
  onder.textContent=advies?t('Van {datum}',{datum:toonDatum(advies.date,today())}):t('Van de laatste 14 dagen');
  waarde.textContent=bezig?t('Even denken'):advies?'':t('Vraag');
  rij.disabled=bezig;rij.setAttribute('aria-busy',String(bezig));
  if(vak.childElementCount){rij.setAttribute('aria-expanded',String(open));rij.setAttribute('aria-controls',vak.id);}else rij.removeAttribute('aria-expanded');
  pijl.classList.toggle('is-open',open);vak.hidden=!open;
 }
 function lijst(kop,punten){
  const ul=maak('ul');ul.append(...punten.map(punt=>maak('li','',punt)));
  return [maak('h3','',kop),ul];
 }
 function vul(){
  const a=normalizeSectionAdvice(advies.advice),delen=[];
  if(adviceIsEmpty(a))delen.push(maak('p','',t('Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.')));
  if(a.opvalt.length)delen.push(...lijst(t('Wat opvalt'),a.opvalt));
  if(a.acties.length)delen.push(...lijst(t('Wat je kan doen'),a.acties));
  if(a.aanmoediging)delen.push(maak('p','',a.aanmoediging));
  // Een advies van vandaag nog eens vragen geeft hetzelfde: de knop komt er pas vanaf een andere dag.
  if(advies.date!==today()){const nieuw=maak('button','dk-link',t('Vraag nieuw advies'));nieuw.type='button';nieuw.onclick=vraag;delen.push(nieuw);}
  vak.replaceChildren(...delen);
 }
 async function vraag(){
  if(bezig)return;
  bezig=true;teken();
  const datum=today();
  try{
   const request_id=opnieuw?.date===datum?opnieuw.request_id:await sectionRequestId(userId,DEEL,datum,undefined,taal());
   advies={date:datum,advice:normalizeSectionAdvice(await askAi('kompas-section',{request_id,section:DEEL}))};
   schrijf({entry:advies,retry:opnieuw});vul();
  }catch(fout){
   // Mislukte de vraag bij de AI, dan krijgt de volgende poging een nieuw nummer; dat blijft die dag hetzelfde.
   if(fout.code==='AI_RESTART'||fout.status>=500){opnieuw={date:datum,request_id:crypto.randomUUID()};schrijf({entry:advies,retry:opnieuw});}
   if(fout.code===KOMPAS_AI_UIT)toonKompasAiAan(vak,{userId,bewaar:saveRecord,verder:vraag});
   else{const melding=maak('p','dk-advies-fout',t(fout.message)||t('Advies lukt even niet, probeer straks opnieuw.'));melding.setAttribute('role','alert');vak.replaceChildren(melding);}
  }
  bezig=false;open=true;teken();
  vak.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'nearest'});
 }
 rij.onclick=()=>{if(advies&&vak.childElementCount&&!vak.querySelector('.dk-advies-fout,.kompas-ai-aan')){open=!open;teken();}else vraag();};
 if(advies)vul();
 teken();
 plaats.replaceChildren(kaart);plaats.hidden=false;
}
