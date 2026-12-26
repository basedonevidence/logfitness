// Progressie, Voeding (22/12/2026, werklijst nrs. 16 en 26, bijgestuurd door Max op 23/12): kies een periode, tik op een
// tegel en je ziet die stof als staven, met je doel als stippellijn. Daaronder je macro's als vier lijnen, elk in haar eigen
// kleur. Een staaf boven je caloriedoel is roze, dezelfde kleur als de ring bij Voeding; meer eiwit of vezels is geen
// teveel. Een dag zonder log telt niet mee, en vandaag ook niet: die dag is nog niet om.
import {t} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {doelenVan as voedingDoelenVan} from '../../services/voeding-rekenen.js';
import {doelenVan} from '../../services/doelen-rekenen.js';
import {VOEDING_PERIODES,voedingDagen,voedingGemiddeld,voedingStap,voedingStaven} from './progressie-grafiek-model.js';
import {groteStaven,langeLijnen,onderhoudRegel} from './progressie-grafiek.js';
import {vervangGrafiek} from './progressie-tik.js';
import {cijfer,keuzes,kortDag,leeg,maandTekst,mislukt,periodeNaam,weekTekst} from './progressie-tekst.js';
import {paneelPlek,vulPaneel} from './progressie-paneel.js';

const heel=n=>cijfer(n,0);
// Elke stof heeft overal dezelfde kleur: in de tegel, de staven en de lijnen. Calorieën houden het geel van de app.
const stoffen=()=>[
 {id:'kcal',naam:t('Calorieën'),eenheid:'kcal',kleur:'#f9d441'},
 {id:'eiwit',naam:t('Eiwit'),eenheid:'g',kleur:'#3a8df0'},
 {id:'kh',naam:t('Koolhydraten'),eenheid:'g',kleur:'#ec6c2a'},
 {id:'vet',naam:t('Vet'),eenheid:'g',kleur:'#c56be0'},
 {id:'vezels',naam:t('Vezels'),eenheid:'g',kleur:'#00a888'},
];
let periode=90;
export async function voedingScherm({bron,vandaag}){
 const [recent,rij,lid]=await Promise.all([bron.voeding(),bron.doelRij().catch(()=>null),bron.kompas().catch(()=>false)]);
 const paneel=lid?paneelPlek('voeding'):'',vulKompas=(root,signal)=>{if(lid)vulPaneel(root,'voeding',bron,signal);};
 // Wie de laatste 90 dagen niets logde maar vroeger wel, krijgt de pagina ook. Alles ophalen gebeurt enkel dan, of als de
 // klant "All time" kiest.
 if(!voedingDagen(recent,vandaag)&&!voedingDagen(await bron.heleVoeding(),vandaag))return {html:`${leeg(t('Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet.'),t('Naar je voeding'),'/app/voeding.html')}${paneel}`,klaar:vulKompas};
 const doelen=voedingDoelenVan(rij?.data),onderhoud=doelenVan(rij?.data).onderhoudKcal,STOFFEN=stoffen(),macros=STOFFEN.slice(1);
 let stof=STOFFEN[0],stand=null;
 const metEenheid=(s,waarde)=>`${heel(waarde)} ${s.eenheid}`;

 // Alles wat van de periode afhangt. Zonder log in die periode is er niets te tonen.
 function reken(rijen){
  const dagen=periode||voedingDagen(rijen,vandaag),{gelogd,gemiddeld}=voedingGemiddeld(rijen,vandaag,dagen);
  if(!gelogd)return null;
  const stap=voedingStap(dagen),staven=voedingStaven(rijen,vandaag,dagen),maand=s=>maandTekst(s.start.slice(0,7),vandaag);
  const bij=s=>stap==='week'?weekTekst(s.start,s.nu,vandaag):stap==='maand'?maand(s):s.nu?t('vandaag'):kortDag(s.start,vandaag);
  return {gemiddeld,stap,staven,bij:staven.map(bij),rand:{links:stap==='maand'?maand(staven[0]):dagTekst(staven[0].start,vandaag),rechts:stap==='dag'?t('vandaag'):stap==='week'?t('deze week'):t('deze maand')}};
 }
 // De staven van de gekozen stof. Je onderhoud staat nergens anders op deze pagina en krijgt een woord uitleg; je doel
 // staat in de tegel.
 function staafdeel(){
  const {gemiddeld,stap,staven,bij,rand}=stand,{id,naam,kleur}=stof,doel=doelen[id],extra=id==='kcal'?onderhoud:null;
  const kop=stap==='dag'?t('{naam} per dag',{naam}):stap==='week'?t('{naam} per dag, week per week',{naam}):t('{naam} per dag, maand per maand',{naam});
  const beeld=groteStaven(staven.map((s,i)=>({waarde:s.macros[id],nu:s.nu,over:id==='kcal'&&doel!==null&&s.macros.kcal>doel,lees:s.gelogd?metEenheid(stof,s.macros[id]):s.nogNiet?t('vandaag telt nog niet mee'):t('niets gelogd'),bij:bij[i]})),{
   lijnen:[{waarde:doel,soort:'doel'},{waarde:extra,soort:'onderhoud'}],...rand,kleur:id==='kcal'?'':kleur,
   label:[kop,t('gemiddeld {n}',{n:metEenheid(stof,gemiddeld[id])}),doel?t('doel {doel}',{doel:metEenheid(stof,doel)}):''].filter(Boolean).join(', '),
  });
  return `<h2 class="prog-kopje">${e(kop)}</h2>${beeld}${extra&&beeld?onderhoudRegel(t('onderhoud {kcal} kcal',{kcal:heel(extra)})):''}`;
 }
 const tegel=s=>`<button type="button" class="prog-tegel prog-tegel--stof" aria-pressed="${s===stof}" data-stof="${s.id}" style="--kleur:${s.kleur}"><span class="prog-tegel-naam">${e(s.naam)}</span><strong>${e(metEenheid(s,stand.gemiddeld[s.id]))}</strong>${doelen[s.id]?`<span>${e(t('doel {doel}',{doel:heel(doelen[s.id])}))}</span>`:''}</button>`;
 // De vier macro's samen, op dezelfde dagen, weken of maanden als de staven. Een stuk zonder log onderbreekt de lijn.
 function lijndeel(){
  const {staven,bij,rand}=stand;
  if(staven.filter(s=>s.gelogd).length<2||!staven.some(s=>macros.some(m=>s.macros[m.id]>0)))return '';
  return `<h2 class="prog-kopje">${t('Je macro’s')}</h2>${langeLijnen(macros.map(m=>({id:m.id,naam:m.naam,kleur:m.kleur,waarden:staven.map(s=>s.gelogd?s.macros[m.id]:null)})),{bij,...rand,eenheid:'g',label:t('Je macro’s: eiwit, koolhydraten, vet en vezels in gram per dag'),getal:cijfer,schrijf:n=>`${heel(n)} g`})}`;
 }
 function inhoud(rijen){
  stand=reken(rijen);
  return stand?`<div id="voeding-beeld">${staafdeel()}</div><div class="prog-tegels prog-tegels--voeding">${STOFFEN.map(tegel).join('')}</div><div id="voeding-macros">${lijndeel()}</div>`:`<p class="prog-stil">${t('Geen eten gelogd in deze periode.')}</p>`;
 }
 return {
  html:`${keuzes('periode',t('Periode'),VOEDING_PERIODES.map(dagen=>[dagen,periodeNaam(dagen)]),periode)}<div id="voeding-inhoud">${inhoud(periode?recent:await bron.heleVoeding())}</div>${paneel}`,
  klaar(root,signal){
   vulKompas(root,signal);
   const vak=root.querySelector('#voeding-inhoud'),knoppen=root.querySelectorAll('.prog-keuze[data-periode]');
   // De lijn van de gekozen stof springt eruit, de andere worden zachter. Bij calorieën tellen ze alle vier even veel.
   const licht=()=>vak.querySelectorAll('[data-reeks]').forEach(lijn=>{const eigen=lijn.dataset.reeks===stof.id;lijn.classList.toggle('is-licht',eigen);lijn.classList.toggle('is-dof',!eigen&&stof.id!=='kcal');});
   async function toonPeriode(knop){
    const gekozen=periode=Number(knop.dataset.periode);
    knoppen.forEach(ander=>ander.setAttribute('aria-pressed',String(ander===knop)));
    const wacht=setTimeout(()=>{vak.innerHTML=`<p class="stil">${t('Progressie laden…')}</p>`;},160);
    let html;
    try{const rijen=gekozen?recent:await bron.heleVoeding();if(periode===gekozen)html=inhoud(rijen);}
    catch(error){html=mislukt(error);}
    finally{clearTimeout(wacht);}
    // Intussen koos de klant iets anders, of hij is al weg.
    if(periode!==gekozen||!vak.isConnected)return;
    vak.innerHTML=html;vak.querySelector('#opnieuw')?.addEventListener('click',()=>toonPeriode(knop));
    licht();vloeiWissel(vak,0);
   }
   knoppen.forEach(knop=>knop.addEventListener('click',()=>toonPeriode(knop)));
   vak.addEventListener('click',event=>{
    const knop=event.target.closest('[data-stof]');if(!knop)return;
    // Nog eens op dezelfde tegel: terug naar de calorieën.
    stof=STOFFEN.find(s=>s.id===knop.dataset.stof&&s!==stof)||STOFFEN[0];
    vak.querySelectorAll('[data-stof]').forEach(ander=>ander.setAttribute('aria-pressed',String(ander.dataset.stof===stof.id)));
    vervangGrafiek(vak.querySelector('#voeding-beeld'),staafdeel());licht();
   });
  },
 };
}
