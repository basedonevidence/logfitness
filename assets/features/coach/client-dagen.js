// De dagen van één klant, voor de klantpagina van de coach (22/12/2026, nr. 8): alles wat op een dag gelogd is bij
// elkaar, en één regel per dag. Geen DOM: client-smal.js en client.js tekenen ermee.
import {getal,somVan,perMaaltijd,maaltijdVan,itemsVan,MAALTIJDEN} from '../../services/voeding-rekenen.js';
import {oefenSleutel,workoutVolume} from '../../services/training-rekenen.js';
import {uniqueRecords} from './adherence.js';
import {sleepHours} from './client-progress-model.js';
import {gevoelWoord,slaapTekst,getalTekst,overigeVelden} from './dagboek-woorden.js';

const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const meervoud=(aantal,een,meer)=>`${getalTekst(aantal,0)} ${aantal===1?een:meer}`;
const gevuld=waarde=>waarde!==undefined&&waarde!==null&&String(waarde).trim()!=='';
export const MAALTIJD_NAAM=Object.freeze({ontbijt:'Ontbijt',lunch:'Lunch',diner:'Diner',snack:'Tussendoor'});
const GETYPT=[['ontbijt','Ontbijt'],['lunch','Lunch'],['diner','Diner'],['tussendoor','Tussendoor']];

// De items van een rij voeding. Een oude rij zonder lijst draagt de cijfers zelf: dan is de rij het item.
export function etenVan(rij){
 const items=itemsVan(rij);if(items.length)return items;
 const data=rij?.data||{};
 return ['kcal','eiwit','kh','vet'].some(veld=>getal(data[veld])!==null)?[data]:[];
}
const totaalVan=rijen=>{const som=somVan(rijen.flatMap(etenVan));return {kcal:Math.round(som.kcal),eiwit:Math.round(som.eiwit),kh:Math.round(som.kh),vet:Math.round(som.vet),vezels:Math.round(som.vezels)};};

// Alle dagen waarop iets staat, nieuwste eerst: {datum, dagboek, voeding, trainingen, metingen, totaal, getypt}.
export function dagenVan({daily=[],nutrition=[],workouts=[],metrics=[]}={},vandaag){
 const dagen=new Map();
 const bij=(rij,vak)=>{
  const datum=rij?.log_date;if(!DATUM.test(datum||'')||datum>vandaag)return;
  if(!dagen.has(datum))dagen.set(datum,{datum,dagboek:null,voeding:[],trainingen:[],metingen:[],totaal:null,getypt:[]});
  vak(dagen.get(datum),rij);
 };
 const oudsteEerst=rijen=>uniqueRecords(rijen).sort((a,b)=>String(a.updated_at||a.created_at||'').localeCompare(String(b.updated_at||b.created_at||''))||Number(a.id)-Number(b.id));
 // Twee dagboekrijen op één dag komen enkel in oude gegevens voor: de nieuwste wint, veld per veld.
 for(const rij of oudsteEerst(daily))bij(rij,(dag,r)=>{dag.dagboek={...(dag.dagboek||{}),...Object.fromEntries(Object.entries(r.data||{}).filter(([,waarde])=>gevuld(waarde)))};});
 for(const rij of oudsteEerst(nutrition))bij(rij,(dag,r)=>dag.voeding.push(r));
 for(const rij of oudsteEerst(workouts))bij(rij,(dag,r)=>dag.trainingen.push(r));
 for(const rij of oudsteEerst(metrics))bij(rij,(dag,r)=>dag.metingen.push(r));
 for(const dag of dagen.values()){
  if(dag.voeding.length)dag.totaal=totaalVan(dag.voeding);
  dag.getypt=GETYPT.filter(([veld])=>gevuld(dag.dagboek?.[veld])).map(([,naam])=>naam);
 }
 return [...dagen.values()].sort((a,b)=>b.datum.localeCompare(a.datum));
}

export const trainingNaam=rij=>String(rij?.data?.workout_name||rij?.data?.name||rij?.data?.workout_id||'Training');
const gewichtVan=dag=>{for(const bron of [...dag.metingen.map(r=>r.data||{}).reverse(),dag.dagboek||{}])for(const veld of ['weight','gewicht_kg','gewicht','weight_kg','tanitaGewicht']){const kg=getal(bron[veld]);if(kg>0)return kg;}return null;};

// Wat er op die dag telde, het belangrijkste eerst: "Goed, Full Body A, 1.720 kcal".
export function dagFeiten(dag){
 const feiten=[],d=dag.dagboek||{},gevoel=gevoelWoord(d.energie),uren=sleepHours(d),stappen=getal(d.stappen),kg=gewichtVan(dag);
 if(gevoel)feiten.push(gevoel);
 for(const rij of dag.trainingen)feiten.push(trainingNaam(rij));
 // Enkel in het dagboek gemeld: "Ja, cardio" wordt "Cardio".
 const gemeld=/^ja,\s*(.+)$/i.exec(String(d.training||'').trim())?.[1];
 if(!dag.trainingen.length&&gemeld)feiten.push(gemeld.charAt(0).toUpperCase()+gemeld.slice(1));
 if(dag.totaal)feiten.push(`${getalTekst(dag.totaal.kcal,0)} kcal`);else if(dag.getypt.length)feiten.push('eten getypt in het dagboek');
 if(uren!==null)feiten.push(`${slaapTekst(d)} slaap`);
 if(stappen>0)feiten.push(`${getalTekst(stappen,0)} stappen`);
 if(kg!==null)feiten.push(`${getalTekst(kg)} kg`);
 return feiten;
}
const HOOGSTENS=3;
const zin=feiten=>feiten.slice(0,HOOGSTENS).join(', ').replace(/^./,letter=>letter.toUpperCase());
export const dagRegel=dag=>zin(dagFeiten(dag))||(dag.metingen.length?'Nieuwe meting':'Dagboek ingevuld');
// Op het tabblad Dagboek: enkel wat de klant daar invulde.
export const dagboekRegel=dag=>zin(dagFeiten({...dag,voeding:[],trainingen:[],metingen:[],totaal:null,getypt:[]}))||'Ingevuld';
export const voedingRegel=dag=>dag.totaal?`${getalTekst(dag.totaal.kcal,0)} kcal, ${getalTekst(dag.totaal.eiwit,0)} g eiwit`:`Getypt in het dagboek: ${dag.getypt.join(', ').toLowerCase()}`;
export function totaalRegel(totaal){return `${getalTekst(totaal.kcal,0)} kcal, ${getalTekst(totaal.eiwit,0)} g eiwit, ${getalTekst(totaal.kh,0)} g koolhydraten, ${getalTekst(totaal.vet,0)} g vet`;}

// --- een training, oefening per oefening --------------------------------------
export const isCardio=set=>getal(set?.duration_min)>0;
const herhalingen=set=>getal(set?.reps??set?.reps_done);
const kilos=set=>getal(set?.weight_kg??set?.kg)||0;
// De app schrijft RPE. Een ingevoerde log kent soms enkel RIR: een ander cijfer (2 over is ongeveer RPE 8), dus met zijn eigen naam.
const rpeTekst=set=>gevuld(set?.rpe)?` (RPE ${getalTekst(getal(set.rpe)??set.rpe)})`:gevuld(set?.rir)?` (RIR ${getalTekst(getal(set.rir)??set.rir)})`:'';
// "87,5 kg × 8", zoals overal in de app. Zonder gewicht telt enkel het aantal herhalingen.
export function setTekst(set){
 if(isCardio(set))return `${getalTekst(getal(set.duration_min))} min${getal(set.distance_km)>0?`, ${getalTekst(getal(set.distance_km),2)} km`:''}${rpeTekst(set)}`;
 const reps=herhalingen(set),kg=kilos(set);
 if(kg>0)return `${getalTekst(kg,2)} kg × ${reps??'?'}${rpeTekst(set)}`;
 return reps===null?'Geen herhalingen ingevuld':`${meervoud(reps,'herhaling','herhalingen')}${rpeTekst(set)}`;
}
// Sets na elkaar met hetzelfde gewicht staan op één regel, met de RPE één keer als ze gelijk bleef:
// "87,5 kg × 8, 8, 7 (RPE 8)", "15, 15, 12 herhalingen".
export function setRegels(sets){
 const groepen=[];
 for(const set of sets){
  const samen=!isCardio(set)&&herhalingen(set)!==null,kg=samen?kilos(set):null,laatste=groepen.at(-1);
  if(samen&&laatste?.kg===kg)laatste.sets.push(set);else groepen.push({kg,sets:[set]});
 }
 return groepen.map(({kg,sets:groep})=>{
  if(groep.length===1)return setTekst(groep[0]);
  const gelijk=new Set(groep.map(rpeTekst)).size===1,reps=groep.map(set=>`${herhalingen(set)}${gelijk?'':rpeTekst(set)}`).join(', '),staart=gelijk?rpeTekst(groep[0]):'';
  return kg>0?`${getalTekst(kg,2)} kg × ${reps}${staart}`:`Herhalingen: ${reps}${staart}`;
 });
}
export function oefeningenVan(rij){
 const groepen=new Map();
 for(const set of Array.isArray(rij?.data?.sets)?rij.data.sets:[]){
  const sleutel=oefenSleutel(set)||'?';
  if(!groepen.has(sleutel))groepen.set(sleutel,{naam:String(set.exercise_name||set.exercise_id||'Oefening'),sets:[],notities:[]});
  const groep=groepen.get(sleutel),notitie=String(set.notes||'').trim();
  groep.sets.push(set);if(notitie&&!groep.notities.includes(notitie))groep.notities.push(notitie);
 }
 return [...groepen.values()].map(({naam,sets,notities})=>({naam,regels:setRegels(sets),notities}));
}
export function trainingRegel(rij,{volume=false}={}){
 const sets=Array.isArray(rij?.data?.sets)?rij.data.sets.length:0,oefeningen=new Set((rij?.data?.sets||[]).map(oefenSleutel).filter(Boolean)).size,kg=volume?workoutVolume(rij):0;
 return sets?[meervoud(oefeningen,'oefening','oefeningen'),meervoud(sets,'set','sets'),...(kg?[`${getalTekst(kg,0)} kg in totaal`]:[])].join(', '):'Geen sets';
}

// --- de maaltijden van een dag ------------------------------------------------
export function maaltijdenVan(dag){
 const naamVan=item=>String(item.name||item.naam||'Zonder naam');
 return MAALTIJDEN.map(maaltijd=>{
  const rijen=dag.voeding.filter(rij=>maaltijdVan(rij)===maaltijd);
  const items=rijen.flatMap(etenVan).map(item=>({naam:naamVan(item),gram:getal(item.grams??item.gram),kcal:getal(item.kcal),eiwit:getal(item.eiwit??item.protein),kh:getal(item.kh??item.carbs),vet:getal(item.vet??item.fat)}));
  return {maaltijd,naam:MAALTIJD_NAAM[maaltijd],rijen,items,totaal:totaalVan(rijen)};
 }).filter(groep=>groep.rijen.length);
}

// --- een meting ----------------------------------------------------------------
const METING=[
 [['weight','gewicht_kg','gewicht','weight_kg','tanitaGewicht'],'Gewicht','kg'],[['waist_cm'],'Buikomtrek','cm'],[['fat_pct','fat_percentage','vet_pct','tanitaVet'],'Vetpercentage','%'],[['muscle','muscle_kg','spiermassa_kg','tanitaSpier'],'Spiermassa','kg'],[['fat_free_mass_kg','lean_mass_kg','lean_mass','fat_free_mass','ffm'],'Vetvrije massa','kg'],
 [['water_pct','tanitaWater'],'Lichaamswater','%'],[['visceral','tanitaVisceraal'],'Visceraal vet',''],[['bone_mass'],'Botmassa','kg'],[['bmr'],'Verbruik in rust','kcal'],[['metabolic_age'],'Metabolische leeftijd','jaar'],
 [['rug_mm'],'Huidplooi rug','mm'],[['buik_mm'],'Huidplooi buik','mm'],[['biceps_mm'],'Huidplooi biceps','mm'],[['triceps_mm'],'Huidplooi triceps','mm'],[['som_mm'],'Som van de huidplooien','mm'],
];
const METING_BEKEND=new Set([...METING.flatMap(([sleutels])=>sleutels),'datum','date']);
export function metingVelden(data={}){
 const bekend=METING.flatMap(([sleutels,naam,eenheid])=>{const waarde=sleutels.map(sleutel=>getal(data[sleutel])).find(n=>n!==null&&n!==undefined);return waarde===undefined?[]:[{naam,waarde:`${getalTekst(waarde)}${eenheid?` ${eenheid}`:''}`}];});
 return [...bekend,...overigeVelden(data,METING_BEKEND)];
}
