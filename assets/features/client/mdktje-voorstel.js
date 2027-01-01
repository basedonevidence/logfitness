// Jouw MDK'tje: voorstellen voor een aanpassing aan de voedingsdoelen of aan een eigen Kompas-schema.
// Gedeeld door de serverroute, de chat in de app en de tests. Geen DOM en geen netwerk.
//
// De werkwijze (beslissing Maxime, 17/11/2026): het MDK'tje wijzigt zelf niets. Het doet een voorstel, de app
// toont dat als een kaart in het gesprek en de klant tikt op Toepassen. De wijziging gaat dan langs dezelfde weg
// als wanneer de klant ze zelf in de app zou doen (zijn eigen sessie, dezelfde regels in de databank).
// Hier staat wat een voorstel mag zijn. Wat het model vraagt, wordt nagekeken tegen de echte gegevens van de
// klant; wat niet klopt of buiten de grenzen valt, wordt geen kaart.
import {KOMPAS_TARGET_FIELDS,currentTargetValue} from './kompas-targets-model.js';
import {validateProgramDraft} from '../coach/program-domain.js';

export const VOORSTEL_GRENZEN=Object.freeze({
 kcalMin:1200,kcalMax:6000,   // buiten dit bereik doet het MDK'tje geen voorstel: dat is een gesprek met de coach
 kcalStap:750,                // hoogstens zoveel kcal verschil met het huidige doel in één voorstel
 macroAfwijking:0.15,         // een volledig voorstel (kcal + drie macro's) moet binnen 15% met zichzelf kloppen
 setsMax:10,gewichtMax:500,wijzigingen:6,redenTekens:200,aanroepen:2,
});

// De vaste zinnen die de server zelf in een antwoord schrijft als het model een voorstel doet. Ze staan hier, in het
// deel dat de server en de app delen, zodat de app ze letterlijk herkent: wie Engels koos, leest ze in het Engels
// (vraag-taal.js). Ze verwijzen naar de knop Toepassen van de app, dus de taal van de app is de juiste.
export const VOORSTEL_SLOT='Kijk het na en tik op Toepassen als het klopt.';
export const VOORSTEL_ZONDER_TEKST=`Dit is mijn voorstel. ${VOORSTEL_SLOT}`;
export const VOORSTEL_AFGEWEZEN='Dat kan ik hier niet voorstellen.';
// Vier zinnen noemen de coach van de klant. De server geeft zijn voornaam mee, of "je coach" als er geen naam is.
export const afgewezenZonderReden=(coach='Max')=>`Vraag het opnieuw of bespreek het met ${coach}.`;
export const VOORSTEL_NIET_GELEZEN='Je doelen en schema’s kon ik net niet lezen. Probeer het zo opnieuw.';

// De hulpmiddelen die het model krijgt (function calling). Namen en velden in gewoon Nederlands, zodat het model
// ze invult met wat het in de FEITEN leest.
export const HULPMIDDELEN=Object.freeze([
 {type:'function',function:{name:'stel_voedingsdoelen_voor',
  description:'Stel nieuwe dagelijkse voedingsdoelen voor aan de klant. De app toont het voorstel; de klant past het zelf toe. Geef alleen de doelen die veranderen.',
  parameters:{type:'object',properties:{
   kcal:{type:'number',description:'Energie per dag in kcal'},
   eiwit_g:{type:'number',description:'Eiwit per dag in gram'},
   koolhydraten_g:{type:'number',description:'Koolhydraten per dag in gram'},
   vet_g:{type:'number',description:'Vet per dag in gram'},
   vezels_g:{type:'number',description:'Vezels per dag in gram'},
   reden:{type:'string',description:'Eén korte zin: waarom dit voorstel'}},required:['reden']}}},
 {type:'function',function:{name:'stel_schema_aanpassing_voor',
  description:'Stel een aanpassing voor aan een eigen Kompas-schema van de klant: sets, herhalingen of gewicht van een oefening wijzigen, of een oefening vervangen. De app toont het voorstel; de klant past het zelf toe. Alleen voor een schema met bron "eigen Kompas-schema".',
  parameters:{type:'object',properties:{
   schema:{type:'string',description:'Naam van het schema, zoals in de FEITEN'},
   workout:{type:'string',description:'Naam van de workout in dat schema'},
   wijzigingen:{type:'array',items:{type:'object',properties:{
    oefening:{type:'string',description:'Naam van de oefening zoals ze nu in de workout staat'},
    sets:{type:'integer'},
    herhalingen:{type:'string',description:'Bijvoorbeeld 6-8 of 12'},
    gewicht_kg:{type:'number'},
    vervang_door:{type:'string',description:'Naam van de oefening die in de plaats komt'}},required:['oefening']}},
   reden:{type:'string',description:'Eén korte zin: waarom dit voorstel'}},required:['schema','workout','wijzigingen','reden']}}},
]);

const DOEL_VELD=Object.freeze({kcal:'target_kcal',eiwit_g:'target_eiwit_g',koolhydraten_g:'target_kh_g',vet_g:'target_vet_g',vezels_g:'target_vezels_g'});
const DOEL_NAAM=Object.freeze({target_kcal:'Energie',target_eiwit_g:'Eiwit',target_kh_g:'Koolhydraten',target_vet_g:'Vet',target_vezels_g:'Vezels'});
const veld=key=>KOMPAS_TARGET_FIELDS.find(f=>f.key===key);
const getal=waarde=>{if(waarde===null||waarde===undefined||waarde==='')return null;const n=Number(String(waarde).replace(',','.'));return Number.isFinite(n)?n:NaN;};
const reden=tekst=>String(tekst??'').replace(/\s+/g,' ').trim().slice(0,VOORSTEL_GRENZEN.redenTekens);
const fout=tekst=>({ok:false,fout:tekst});
// Namen vergelijken zonder hoofdletters, accenten en leestekens.
export function norm(tekst){return String(tekst??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}

// De huidige vijf doelen als getallen (of null), ook als ze onder een oude naam bewaard zijn.
export function huidigeDoelen(data){
 return Object.fromEntries(KOMPAS_TARGET_FIELDS.map(f=>{const n=getal(currentTargetValue(data||{},f));return [f.key,Number.isFinite(n)?n:null];}));
}

// Een voorstel voor de voedingsdoelen, nagekeken tegen de huidige doelen van de klant.
export function voorstelDoelen(args,huidigData,{coach='Max'}={}){
 if(!args||typeof args!=='object'||Array.isArray(args))return fout('Het voorstel is niet leesbaar.');
 const basis=huidigeDoelen(huidigData),waarden={},regels=[];
 for(const [naam,key] of Object.entries(DOEL_VELD)){
  if(!Object.hasOwn(args,naam)||args[naam]===null||args[naam]==='')continue;
  const f=veld(key);let n=getal(args[naam]);
  if(!Number.isFinite(n)||n<0||n>f.max)return fout(`${DOEL_NAAM[key]}: dat getal kan niet.`);
  n=f.step===1?Math.round(n):Math.round(n*10)/10;
  if(n===basis[key])continue;
  waarden[key]=n;regels.push({veld:key,label:DOEL_NAAM[key],eenheid:f.unit,van:basis[key],naar:n});
 }
 if(!regels.length)return fout('Dit voorstel verandert niets aan je doelen.');
 const G=VOORSTEL_GRENZEN,na={...basis,...waarden};
 if(Object.hasOwn(waarden,'target_kcal')){
  const kcal=waarden.target_kcal;
  if(kcal<G.kcalMin||kcal>G.kcalMax)return fout(`Een doel onder ${G.kcalMin} of boven ${G.kcalMax} kcal stel ik hier niet voor. Bespreek dat met ${coach}.`);
  if(basis.target_kcal!==null&&Math.abs(kcal-basis.target_kcal)>G.kcalStap)return fout(`Meer dan ${G.kcalStap} kcal verschil in één keer stel ik hier niet voor. Bespreek dat met ${coach}.`);
 }
 // Alleen een volledig voorstel wordt op samenhang nagekeken; een losse aanpassing van één doel niet, want
 // bestaande doelen kloppen niet altijd op de calorie.
 const macros=['target_eiwit_g','target_kh_g','target_vet_g'];
 if(macros.every(k=>Object.hasOwn(waarden,k))&&na.target_kcal){
  const energie=4*na.target_eiwit_g+4*na.target_kh_g+9*na.target_vet_g;
  if(Math.abs(energie-na.target_kcal)/na.target_kcal>G.macroAfwijking)return fout('De macro’s in dit voorstel kloppen niet met de energie. Vraag het opnieuw.');
 }
 return {ok:true,voorstel:{soort:'doelen',regels,waarden,basis,reden:reden(args.reden)}};
}

// Wat de klant bewaart als hij op Toepassen tikt: de vijf doelen, met de nieuwe waarden op hun plaats.
export function doelenInvoer(voorstel,huidigData){
 const nu=huidigeDoelen(huidigData);
 return Object.fromEntries(KOMPAS_TARGET_FIELDS.map(f=>[f.key,Object.hasOwn(voorstel.waarden,f.key)?voorstel.waarden[f.key]:(nu[f.key]??'')]));
}
// Zijn de doelen nog dezelfde als toen het voorstel gemaakt werd? Zo niet, dan is het voorstel verouderd.
export function doelenOngewijzigd(voorstel,huidigData){
 const nu=huidigeDoelen(huidigData);
 return KOMPAS_TARGET_FIELDS.every(f=>(voorstel.basis?.[f.key]??null)===nu[f.key]);
}

// "3 x 8–12 @ 60 kg": één geplande oefening in woorden.
export function oefeningTekst(o){
 const kg=getal(o?.weight_target_kg);
 return `${o?.sets??'?'} x ${String(o?.reps_target??'?').trim()||'?'}${Number.isFinite(kg)&&kg>0?` @ ${kg} kg`:''}`;
}
// De recentste versie per schema, uit rijen die van nieuw naar oud staan.
export function laatsteSchemas(rijen){
 const gezien=new Set(),uit=[];
 for(const rij of Array.isArray(rijen)?rijen:[]){const id=rij?.data?.program_id;if(!id||gezien.has(id))continue;gezien.add(id);uit.push(rij);}
 return uit;
}
function zoek(lijst,naam,lees){
 const doel=norm(naam);if(!doel)return {treffers:[]};
 const exact=lijst.filter(x=>norm(lees(x))===doel);if(exact.length)return {treffers:exact};
 const woorden=doel.split(' ');
 return {treffers:lijst.filter(x=>{const n=` ${norm(lees(x))} `;return woorden.every(w=>n.includes(` ${w} `)||n.includes(` ${w}`));})};
}
// Een oefening uit de oefenlijst op naam. Eén duidelijke treffer, of een fout met wat er gevonden is.
export function zoekOefening(catalogus,naam){
 const bruikbaar=(Array.isArray(catalogus)?catalogus:[]).filter(x=>x&&x.id&&!x.needs_media);
 const doel=norm(naam);if(!doel)return fout('Welke oefening bedoel je?');
 const exact=bruikbaar.filter(x=>norm(x.name_nl)===doel||norm(x.name_en)===doel);
 if(exact.length)return {ok:true,oefening:exact[0]};
 const woorden=doel.split(' '),past=x=>[x.name_nl,x.name_en].some(n=>{const t=` ${norm(n)} `;return woorden.every(w=>t.includes(` ${w}`));});
 const treffers=bruikbaar.filter(past);
 if(treffers.length===1)return {ok:true,oefening:treffers[0]};
 if(!treffers.length)return fout(`"${String(naam).slice(0,60)}" staat niet in de oefenlijst.`);
 return fout(`"${String(naam).slice(0,60)}" past bij meerdere oefeningen, bijvoorbeeld ${treffers.slice(0,3).map(x=>x.name_nl).join(', ')}. Zeg welke je bedoelt.`);
}

// Een voorstel voor een eigen Kompas-schema, nagekeken tegen de schema's van de klant en de oefenlijst.
// rijen: de programmarijen van de klant, nieuwste eerst. catalogus: de oefenlijst.
export function voorstelSchema(args,rijen,catalogus,{coach='Max'}={}){
 if(!args||typeof args!=='object'||Array.isArray(args)||!Array.isArray(args.wijzigingen))return fout('Het voorstel is niet leesbaar.');
 const G=VOORSTEL_GRENZEN;
 if(!args.wijzigingen.length||args.wijzigingen.length>G.wijzigingen)return fout(`Een voorstel bevat 1 tot ${G.wijzigingen} aanpassingen.`);
 const actief=laatsteSchemas(rijen).filter(r=>['actief','pauze'].includes(String(r.data?.status||'')));
 const schemas=zoek(actief,args.schema,r=>r.data.program_name).treffers;
 if(!schemas.length)return fout('Dat schema vind ik niet bij je actieve schema’s.');
 if(schemas.length>1)return fout('Die naam past bij meer dan één schema. Zeg welk schema je bedoelt.');
 const rij=schemas[0];
 if(String(rij.data?.source||'')!=='kompas')return fout(`Dat schema komt van je coach. Een aanpassing daaraan bespreek je met ${coach}.`);
 const programma=structuredClone(rij.data),workouts=Array.isArray(programma.workouts)?programma.workouts:[];
 const gevonden=norm(args.workout)?zoek(workouts,args.workout,w=>w.workout_name).treffers:(workouts.length===1?workouts:[]);
 if(!gevonden.length)return fout('Die training vind ik niet in dat schema.');
 if(gevonden.length>1)return fout('Die naam past bij meer dan één training. Zeg welke je bedoelt.');
 const workout=gevonden[0],oefeningen=Array.isArray(workout.exercises)?workout.exercises:[],regels=[];
 for(const w of args.wijzigingen){
  if(!w||typeof w!=='object')return fout('Het voorstel is niet leesbaar.');
  const treffers=zoek(oefeningen,w.oefening,o=>o.exercise_name).treffers;
  if(!treffers.length)return fout(`"${String(w.oefening??'').slice(0,60)}" staat niet in ${workout.workout_name}.`);
  const o=treffers[0],van=oefeningTekst(o),oudeNaam=o.exercise_name;
  if(w.vervang_door!==undefined&&w.vervang_door!==null&&String(w.vervang_door).trim()){
   const nieuw=zoekOefening(catalogus,w.vervang_door);if(!nieuw.ok)return nieuw;
   if(nieuw.oefening.cardio)return fout('Een krachtoefening door cardio vervangen doe je best zelf in de schemabouwer.');
   if(nieuw.oefening.id!==o.exercise_id)Object.assign(o,{exercise_id:nieuw.oefening.id,exercise_name:nieuw.oefening.name_nl||nieuw.oefening.name_en,spiergroep:nieuw.oefening.spiergroep||'',equipment:nieuw.oefening.equipment||''});
  }
  if(w.sets!==undefined&&w.sets!==null){const n=getal(w.sets);if(!Number.isInteger(n)||n<1||n>G.setsMax)return fout(`Sets: kies een geheel getal van 1 tot ${G.setsMax}.`);o.sets=n;}
  if(w.herhalingen!==undefined&&w.herhalingen!==null){const t=String(w.herhalingen).replace(/\s+/g,' ').trim();if(!t||t.length>40||!/^[0-9a-zA-Z .,:×x–-]+$/.test(t))return fout('Herhalingen: schrijf bijvoorbeeld 6-8 of 12.');o.reps_target=t.replace(/(\d)\s*-\s*(\d)/g,'$1–$2');}
  if(w.gewicht_kg!==undefined&&w.gewicht_kg!==null){const n=getal(w.gewicht_kg);if(!Number.isFinite(n)||n<0||n>G.gewichtMax)return fout(`Gewicht: kies een getal van 0 tot ${G.gewichtMax} kg.`);o.weight_target_kg=n===0?null:Math.round(n*100)/100;}
  const naar=oefeningTekst(o),vervangen=o.exercise_name!==oudeNaam;
  if(!vervangen&&naar===van)continue;
  regels.push({oefening:oudeNaam,...(vervangen?{vervangen_door:o.exercise_name}:{}),van,naar});
 }
 if(!regels.length)return fout('Dit voorstel verandert niets aan je schema.');
 delete programma.proposal;delete programma.request_id;
 let geldig;try{geldig=validateProgramDraft(programma);}catch(error){return fout(error.message);}
 geldig.source='kompas';
 return {ok:true,voorstel:{soort:'schema',schema:String(rij.data.program_name||'').slice(0,120),workout:String(workout.workout_name||'').slice(0,120),regels,programma:geldig,programma_id:rij.data.program_id,basis_id:rij.id,reden:reden(args.reden)}};
}

// De aanroepen van een hulpmiddel in het antwoord van het model: naam en ingevulde velden.
export function leesAanroepen(bericht){
 const uit=[];
 for(const aanroep of Array.isArray(bericht?.tool_calls)?bericht.tool_calls:[]){
  if(uit.length>=VOORSTEL_GRENZEN.aanroepen)break;
  const naam=aanroep?.function?.name;if(!HULPMIDDELEN.some(h=>h.function.name===naam))continue;
  let args;try{args=typeof aanroep.function.arguments==='string'?JSON.parse(aanroep.function.arguments):aanroep.function.arguments;}catch{args=null;}
  uit.push({naam,args});
 }
 return uit;
}

// Eén regel over een voorstel, voor het vervolg van het gesprek: zo weet het model wat er getoond is en
// of de klant het toepaste.
export function voorstelRegel(v){
 const stand={toegepast:'door de klant toegepast',geweigerd:'door de klant niet toegepast',verouderd:'niet meer geldig'}[v?.stand]||'getoond, nog niet toegepast';
 if(v?.soort==='doelen')return `[Voorstel voedingsdoelen: ${v.regels.map(r=>`${r.label.toLowerCase()} ${r.van??'geen'} → ${r.naar} ${r.eenheid}`).join(', ')}; ${stand}]`;
 if(v?.soort==='schema')return `[Voorstel schema ${v.schema}, ${v.workout}: ${v.regels.map(r=>r.vervangen_door?`${r.oefening} vervangen door ${r.vervangen_door} (${r.naar})`:`${r.oefening} ${r.van} → ${r.naar}`).join('; ')}; ${stand}]`;
 return '';
}

// Een voorstel dat uit de opslag van de browser komt: alleen aanvaarden als de vorm klopt.
export function geldigVoorstel(v){
 if(!v||typeof v!=='object'||!Array.isArray(v.regels)||!v.regels.length||typeof v.reden!=='string')return false;
 if(!['open','toegepast','geweigerd','verouderd',undefined].includes(v.stand))return false;
 if(v.soort==='doelen')return Boolean(v.waarden&&typeof v.waarden==='object'&&v.basis&&typeof v.basis==='object'&&v.regels.every(r=>r&&typeof r.label==='string'&&typeof r.naar==='number'));
 // Het schema zelf hoort er alleen bij zolang het voorstel nog open staat; daarna volstaat wat er getoond is.
 if(v.soort==='schema')return Boolean(((v.stand??'open')!=='open'||(v.programma&&typeof v.programma==='object'))&&typeof v.programma_id==='string'&&v.basis_id!==undefined&&typeof v.schema==='string'&&typeof v.workout==='string'&&v.regels.every(r=>r&&typeof r.oefening==='string'&&typeof r.naar==='string'));
 return false;
}
