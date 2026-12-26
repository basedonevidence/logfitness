// Laat de rekenregels van de web-app verzonnen gegevens uitrekenen. De test ProgressieVergelijking legt daar de uitkomst
// van de Android-app naast. Opnieuw maken na een wijziging in de web-app: node android/vergelijking/progressie.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {reeksVan,periodeVan,lijnVan,volumeWekenVan,voedingDagenVan} from '../../assets/features/client/progressie-model.js';
import {sessiesPerOefening,oefenOverzicht,nieuweRecords,workoutVolume} from '../../assets/services/training-rekenen.js';
import {spierSets,niveau} from '../../assets/features/client/spieren-model.js';
import {recordTekst,recordZin,nl} from '../../assets/features/client/records-model.js';
import {metGemiddelde,gewichtVan,gewichtVlak,recordsMetVorige,oefeningLijn,trainingWeken,trainingenPerMaand,trainingInhoud} from '../../assets/features/client/progressie-detail-model.js';
import {voedingGemiddeld,voedingStaven,voedingDagen,langGewicht,langTraining,schaal} from '../../assets/features/client/progressie-grafiek-model.js';
import {waardeVlak} from '../../assets/features/client/progressie-grafiek.js';
import {dayOptions,nutritionTotals,mealGroups,doelVerschil,sessionShape,volumeTrend,workoutOptions,exerciseOptions,exerciseTrend,besteReeks} from '../../assets/features/client/data-panel-model.js';
import {kaartGegevens} from '../../assets/features/client/deelkaart-model.js';
const lijst=JSON.parse(readFileSync(new URL('../../data/exercises.json',import.meta.url),'utf8')).exercises;
let zaad=20261216;const r=()=>(zaad=(zaad*1103515245+12345)%2147483648)/2147483648;
const een=a=>a[Math.floor(r()*a.length)],heel=(a,b)=>a+Math.floor(r()*(b-a+1));
const terug=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')-n*864e5).toISOString().slice(0,10);
const gevallen=[];
for(let g=0;g<30;g++){
 const vandaag=een(['2026-12-16','2026-12-13','2027-01-03','2028-02-29','2026-03-30']);
 const oefeningen=Array.from({length:heel(1,7)},()=>een(lijst));
 const set=o=>{
  const s={exercise_id:r()<.05?'weg_1':o.id,exercise_name:r()<.1?undefined:o.name_nl};
  if(r()<.08)return {...s,duration_min:heel(5,40),distance_km:een([undefined,5,2.75])};
  if(r()<.2)s.notes=een(['[Gewisseld van: Bench Press] trok wat links','[Gewisseld van: onbekend]','[Extra oefening] ging vlot','[Extra oefening]','  gewoon een notitie  ','gewoon een notitie']);
  if(r()<.05)s.original_exercise_name=een(['Leg Press',o.name_nl]);
  if(r()<.4)s.rpe=een([7,8.5,'9']);
  if(r()<.06){delete s.exercise_id;s.exercise_name=een(['  Écarté ','écarté','Eigen oefening']);}
  const kg=een([0,20,42.5,60,60,62.5,80,102.5,'57,5',null]),reps=een([0,1,3,5,5,8,8,10,12,15,'6',null,7.5]);
  return r()<.1?{...s,kg,reps_done:reps}:{...s,weight_kg:kg,reps};
 };
 const trainingen=Array.from({length:heel(0,45)},(_,i)=>({id:i,log_date:r()<.03?undefined:terug(vandaag,heel(-1,r()<.7?40:200)),data:{datum:terug(vandaag,3),workout_id:een([undefined,'w-1','w-2']),workout_name:een(['Full Body A','Full Body B']),sets:r()<.04?null:Array.from({length:heel(0,8)},()=>set(een(oefeningen)))}})).sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date)));
 const dagboek=Array.from({length:heel(0,40)},()=>({log_date:terug(vandaag,heel(-1,95)),data:{gewicht:een(['80,4','79.9',81,'','x',0,600,true]),tanitaVet:een(['',18.2,'17,5'])}}));
 const metingen=Array.from({length:heel(0,12)},()=>({log_date:terug(vandaag,heel(0,95)),data:{weight:een([78.5,80,null,'82,25']),fat_pct:een([null,19,95]),muscle_kg:een([null,38.4]),waist_cm:een([undefined,88,'84,5',400])}}));
 const voeding=Array.from({length:heel(0,90)},()=>({log_date:terug(vandaag,heel(0,r()<.6?35:95)),data:{maaltijd:een(['ontbijt','lunch','diner','snack','','brunch']),items:Array.from({length:heel(0,4)},()=>({name:een(['Skyr','Rijst, gekookt','']),grams:een([null,60,'125,5']),kcal:een([100,250.5,333.33,0,'120']),eiwit:een([10,22.25,5.05,null]),kh:een([0,12.5,30]),vet:een([1.25,8]),vezels:een([null,2.4])}))}})).sort((a,b)=>b.log_date.localeCompare(a.log_date));
 const doel=een([null,75,79.5,90]),uit=[];
 const p=periodeVan(reeksVan('gewicht',{metingen,dagboek},vandaag),vandaag,een([30,90]));
 for(const veld of ['gewicht','vet','spier','taille'])uit.push(veld+' '+reeksVan(veld,{metingen,dagboek},vandaag).map(x=>x.datum+'='+x.waarde).join(' '));
 const dagen=Math.round((Date.parse(vandaag)-Date.parse(p.vanaf))/864e5)+1,l=lijnVan(p.punten,{doel});
 uit.push(`verschil ${dagen} ${p.verschil}`,'lijn '+(l?`${l.yLaag} ${l.yHoog} ${l.doel?.y??null} ${l.punten.map(x=>x.x+','+x.y).join(' ')}`:null));
 uit.push('weken '+volumeWekenVan(trainingen,vandaag).weken.map(w=>`${w.start}:${w.aantal}:${w.volume}`).join(' '));
 for(const n of [14,30]){const v=voedingDagenVan(voeding,vandaag,{dagen:n});uit.push(`voeding ${v.gelogd} ${v.gemiddeldKcal} ${v.gemiddeldEiwit} ${v.dagen.map(d=>d.kcal+'/'+d.eiwit).join(' ')}`);}
 const w=(soort,x)=>x?`${soort}:${recordTekst(soort,x)}@${x.datum}`:'';
 for(const o of oefenOverzicht(trainingen,vandaag))uit.push(`oef ${o.sleutel}|${o.naam}|${o.gewogen}|${o.aantal}|${['gewicht','e1rm','volume','reps'].flatMap(s=>[w(s,o.ooit[s]),w(s,o.recent[s])]).join('|')}|${o.verloop?`${o.verloop.status} ${o.verloop.eerder.kg}x${o.verloop.eerder.reps} ${o.verloop.recent.kg}x${o.verloop.recent.reps}`:null}|${o.reeks.map(x=>x.score===null?'null':x.score.toFixed(4)).join(' ')}`);
 for(const x of nieuweRecords(sessiesPerOefening(trainingen),vandaag))uit.push(`record ${x.naam}|${x.soort}|${recordTekst(x.soort,x)}|${x.datum}`);
 for(const n of [7,30])uit.push('spieren '+spierSets(trainingen,lijst,{vanaf:terug(vandaag,n-1),tot:vandaag}).spieren.map(s=>`${s.label}=${s.sets}#${niveau(s.sets,n)}(${s.oefeningen.map(o=>o.naam+':'+o.sets).join(';')})`).join(' '));
 for(const soort of ['maand','records','spieren']){const k=kaartGegevens(soort,{rijen:trainingen,catalogus:lijst,vandaag});uit.push('kaart '+(k?`${k.titel}|${k.periode}|${(k.cijfers||[]).map(c=>c.join(' ')).join(';')}|${soort==='maand'?k.top.map(x=>x.naam+' '+x.sets).join(';')+' '+k.records:''}|${(soort==='records'?k.records:[]).map(x=>[x.naam,x.waarde,x.label,x.datum].join('~')).join(';')}|${soort==='spieren'?k.top.slice(0,3).map(x=>x.naam+' '+nl(x.sets)).join(';'):''}`:null));}
 uit.push('volume '+trainingen.map(workoutVolume).join(' '));
 // De detailpagina's van Progressie (progressie-detail-model.js).
 const vlak=v=>v?`${v.lijn.map(x=>x.x+','+x.y).join(' ')}|${v.punten.map(x=>x.x+','+x.y).join(' ')}|${v.doel?.y??null}`:null;
 const wegingen=metGemiddelde(reeksVan('gewicht',{metingen,dagboek},vandaag));uit.push('gemiddelde '+wegingen.map(x=>`${x.datum}=${x.kg}~${x.gemiddelde}`).join(' '));
 for(const n of [30,90,365]){const x=gewichtVan(wegingen,vandaag,n);uit.push(`gewicht ${n} ${x.heel} ${x.verschil} ${vlak(gewichtVlak(x.punten,{doel}))}`);}
 for(const o of oefenOverzicht(trainingen,vandaag)){const l=oefeningLijn(o);uit.push(`lijn ${o.naam} ${l.map(x=>x.waarde).join(' ')} ${vlak(waardeVlak(l.map(x=>x.waarde),{doel:o.gewogen?doel:null}))}`);}
 for(const x of recordsMetVorige(trainingen,vandaag))uit.push(`nieuw ${x.naam}|${x.soort}|${x.datum}|${recordZin(x)}`);
 uit.push('trainingsweken '+trainingWeken(trainingen,vandaag).map(w=>`${w.start}:${w.aantal}:${w.volume}`).join(' '));
 for(const m of trainingenPerMaand(trainingen))uit.push(`maand ${m.maand} ${m.trainingen.map(x=>`${x.id},${x.datum},${x.naam},${x.sets},${x.volume}`).join(' ')}`);
 for(const t of trainingen)uit.push('inhoud '+trainingInhoud(t).map(o=>`${o.naam}|${o.cardio}|${o.van}|${o.extra}|${o.notities.join('~')}|${o.sets.map(x=>[x.nummer,x.reps,x.kg,x.zwaar,x.minuten,x.km].join(',')).join(' ')}`).join(';'));
 // De voeding over 30 dagen, 90 dagen en alles, en de lange lijnen met hun schaal (progressie-grafiek-model.js).
 const schaalVan=(naam,waarden,vanNul)=>{const w=waarden.filter(x=>x!==null);uit.push(`schaal ${naam} ${w.length?schaal(vanNul?0:Math.min(...w),Math.max(...w),{vanNul}).join(' '):null}`);};
 const alles=voedingDagen(voeding,vandaag);uit.push(`eetdagen ${alles}`);
 for(const n of [...new Set([30,90,alles])].filter(Boolean)){
  const v=voedingGemiddeld(voeding,vandaag,n),staven=voedingStaven(voeding,vandaag,n);
  uit.push(`eten ${n} ${v.gemiddeld?Object.values(v.gemiddeld).join(' '):null} ${staven.map(x=>`${x.start}:${Object.values(x.macros).join('/')}:${x.gelogd}:${x.nu}:${!!x.nogNiet}`).join(' ')}`);
  schaalVan('macros '+n,staven.flatMap(x=>[x.macros.eiwit,x.macros.kh,x.macros.vet,x.macros.vezels]),true);
 }
 const lang={gewicht:langGewicht(reeksVan('gewicht',{metingen,dagboek},vandaag),vandaag),...langTraining(trainingen,vandaag)};
 for(const [naam,l] of Object.entries(lang)){uit.push(`lang ${naam} ${l.map(x=>x.datum+'='+x.waarde).join(' ')}`);schaalVan(naam,l.map(x=>x.waarde),naam!=='gewicht');}
 // De datablokken van een Kompas-lid (data-panel-model.js).
 for(const dag of dayOptions(voeding).slice(0,3)){
  const rijen=voeding.filter(x=>x.log_date===dag),som=nutritionTotals(rijen),v=doelVerschil(som.kcal,900);
  uit.push(`dag ${dag} ${Object.values(som).join(' ')} ${v.rest} ${v.boven} ${mealGroups(rijen.slice().reverse()).map(m=>`${m.label}:${m.items.map(x=>`${x.name},${x.grams},${x.kcal}`).join('+')}`).join(' ')}`);
 }
 const sessies=trainingen.map(sessionShape),punten=l=>l.map(x=>`${x.date}=${x.volume??x.waarde}`).join(' ');
 uit.push(`sessies ${workoutOptions(sessies).map(x=>`${x.key}:${x.label}`).join(',')} ${punten(volumeTrend(sessies))}`);
 for(const naam of exerciseOptions(sessies)){const keren=exerciseTrend(sessies,naam).slice(-12),b=besteReeks(keren);uit.push(`beste ${naam} ${b.soort} ${punten(b.punten)} | ${punten(keren)}`);}
 gevallen.push({vandaag,dagen,doel,trainingen,dagboek,metingen,voeding,uit});
}
// Alleen de oefeningen die voorkomen, zodat het bestand klein blijft.
const gebruikt=new Set(gevallen.flatMap(g=>g.trainingen.flatMap(t=>(t.data.sets||[]).map(s=>s.exercise_id))));
writeFileSync(new URL('../app/src/test/resources/progressie.json',import.meta.url),JSON.stringify({exercises:lijst.filter(o=>gebruikt.has(o.id)).map(({id,name_nl,spiergroep,spieren,hulpspieren})=>({id,name_nl,spiergroep,spieren,hulpspieren})),gevallen}));
console.log(gevallen.length,'gevallen,',gevallen.reduce((n,g)=>n+g.uit.length,0),'uitkomsten');
