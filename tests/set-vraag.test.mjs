import test from 'node:test';
import assert from 'node:assert/strict';
import {oefeningenInTraining} from '../assets/features/client/mdktje-actie.js';
import {vraagOntbrekend,kijkVraagNa} from '../assets/features/client/set-vraag.js';
import {metVragen} from './helpers/vraag-venster.mjs';

// De vraag naar een getal dat ontbreekt, bij het afronden (set-vraag.js), terwijl dezelfde training op een ander scherm verandert.
const BENCH='0_ex_001',LAT='1_ex_002',TRAINING={exercises:[{exercise_id:'ex_001',exercise_name:'Bench Press',sets:2},{exercise_id:'ex_002',exercise_name:'Lat Pulldown',sets:2}]};
const set=(reps,kg='')=>({reps,kg}),rust=()=>new Promise(klaar=>setTimeout(klaar,2,'nog open'));
// De vraag staat open. Dan verandert er elders iets op het toestel, en dit scherm neemt dat over: de training is vanaf dan een ander
// object. Kreeg het geen teken, dan neemt het pas over als het zelf iets wil schrijven, en schrijft het toen niets (training-volgen.js).
const vraag=(sets,{elders,teken=true},doe)=>metVragen(async({open})=>{
 let staat={sets,sessionId:'s1'},toestel=structuredClone(staat),anders=false;const bewaard=[];
 const neemOver=()=>{staat=structuredClone(toestel);anders=false;kijkVraagNa();};
 const klaar=vraagOntbrekend({oefeningen:()=>oefeningenInTraining(TRAINING,staat,()=>null),sessie:()=>staat.sessionId,bewaard:()=>Boolean(staat.completedId),bewaar:()=>{if(anders)neemOver();else{toestel=structuredClone(staat);bewaard.push(toestel.sets);}}});
 doe(open,()=>{elders(toestel.sets,toestel);anders=true;if(teken)neemOver();});
 return {uitslag:await Promise.race([klaar,rust()]),sets:toestel.sets,bewaard};
});

for(const teken of [true,false]){
 const hoe=teken?'met teken':'zonder teken',latErbij=sets=>{(sets[LAT]??=[]).push(set('10','50'));};
 test(`komt er elders iets bij terwijl de vraag openstaat, dan komt elk antwoord in die nieuwste stand (${hoe})`,async()=>{
  const na=await vraag({[BENCH]:[set('8'),set('7')]},{elders:latErbij,teken},(open,elders)=>{
   assert.deepEqual([open().titel,open().knop],['Set 1 heeft nog geen gewicht','Bewaren']);
   elders();open().antwoord('80');assert.deepEqual([open().titel,open().knop],['Set 2 heeft nog geen gewicht','Bewaren en afronden']);
   elders();open().antwoord('82,5');   // en ook bij de tweede vraag
  });
  assert.deepEqual([na.uitslag,na.sets],[true,{[BENCH]:[set('8','80'),set('7','82.5')],[LAT]:[set('10','50'),set('10','50')]}]);
  assert.deepEqual(na.bewaard[0][BENCH],[set('8','80'),set('7')],'en elk antwoord gaat meteen naar het toestel');
 });
 test(`sluit de klant die vraag of laat hij de set weg, dan geldt dat ook in de nieuwste stand (${hoe})`,async()=>{
  const dicht=await vraag({[BENCH]:[set('8'),set('7')]},{elders:latErbij,teken},(open,elders)=>{elders();open().typ('80');open().sluit();});
  assert.deepEqual([dicht.uitslag,dicht.sets],[false,{[BENCH]:[set('8','80'),set('7')],[LAT]:[set('10','50')]}],'een getal dat al in het vak stond, gaat mee');
  const weg=await vraag({[BENCH]:[set('8'),set('7')]},{elders:latErbij,teken},(open,elders)=>{elders();open().laatWeg();open().laatWeg();});
  assert.deepEqual([weg.uitslag,weg.sets],[true,{[BENCH]:[set(''),set('')],[LAT]:[set('10','50')]}]);
 });
 test(`komt er elders een set bij die ook niet af is, dan vraagt de app ook daarnaar (${hoe})`,async()=>{
  const na=await vraag({[BENCH]:[set('8')]},{teken,elders:sets=>{sets[LAT]=[set('10')];}},(open,elders)=>{
   assert.equal(open().knop,'Bewaren en afronden');elders();if(teken)assert.equal(open().knop,'Bewaren');
   open().antwoord('80');assert.equal(open().knop,'Bewaren en afronden');open().antwoord('50');
  });
  assert.deepEqual([na.uitslag,na.sets],[true,{[BENCH]:[set('8','80')],[LAT]:[set('10','50')]}]);
 });
}
test('raakt de training elders bewaard terwijl de vraag openstaat, dan zegt de knop dat het om een wijziging gaat',async()=>{
 const na=await vraag({[BENCH]:[set('8')]},{elders:(_,training)=>{training.completedId='rij-1';}},(open,elders)=>{
  assert.equal(open().knop,'Bewaren en afronden');elders();assert.equal(open().knop,'Wijzigingen bewaren');open().antwoord('80');
 });
 assert.deepEqual([na.uitslag,na.sets],[true,{[BENCH]:[set('8','80')]}]);
});
test('een dubbele tik telt één keer: wat er net op die plaats kwam, heeft de klant nog niet gezien',async()=>{
 const na=await vraag({[BENCH]:[set('8'),set('7'),set('6')]},{elders:()=>{}},open=>{
  // Twee keer op afronden: de tweede tik raakt de knop van de vraag, of de rand ernaast.
  open().antwoord('',{meteen:true});assert.equal(open().fout,'');open().naast({meteen:true});assert.ok(open());
  open().laatWeg();open().laatWeg({meteen:true});assert.equal(open().titel,'Set 2 heeft nog geen gewicht');
  open().antwoord('80');open().antwoord('',{meteen:true});assert.deepEqual([open().titel,open().fout],['Set 3 heeft nog geen gewicht','']);
  open().antwoord('');assert.notEqual(open().fout,'','wie er later op tikt, krijgt de uitleg wel');
  open().naast();assert.ok(!open());
 });
 assert.deepEqual([na.uitslag,na.sets],[false,{[BENCH]:[set(''),set('7','80'),set('6')]}]);
 // Wie snel typt, moet niet wachten: hij zag de vraag al.
 const snel=await vraag({[BENCH]:[set('8'),set('7')]},{elders:()=>{}},open=>{open().antwoord('80',{meteen:true});open().antwoord('75',{meteen:true});});
 assert.deepEqual([snel.uitslag,snel.sets],[true,{[BENCH]:[set('8','80'),set('7','75')]}]);
});
test('is alles beantwoord en komt er net daarna elders iets bij, dan blijft het zo dat er niets meer ontbreekt',async()=>{
 const na=await vraag({[BENCH]:[set('8')]},{elders:sets=>{sets[LAT]=[set('10','50')];}},(open,elders)=>{open().antwoord('80');elders();});
 assert.deepEqual([na.uitslag,na.sets],[true,{[BENCH]:[set('8','80')],[LAT]:[set('10','50')]}]);
});
test('staat er op die plaats nog altijd net zo een set, dan blijft de vraag staan, met wat de klant al typte',async()=>{
 const na=await vraag({[BENCH]:[set('8'),set('8')]},{elders:sets=>{sets[BENCH].shift();}},(open,elders)=>{
  assert.equal(open().knop,'Bewaren');open().typ('80');elders();
  assert.deepEqual([open().knop,open().querySelector('input').value],['Bewaren en afronden','80']);open().antwoord('80');
 });
 assert.deepEqual([na.uitslag,na.sets],[true,{[BENCH]:[set('8','80')]}]);
});
// Bij 3 x 8 lijken de sets op elkaar: haalt de klant er elders een weg, dan staat er op die plaats een andere met evenveel herhalingen.
const ANDERS={
 'elders vulde hij die set in':[{[BENCH]:[set('8'),set('8','85')]},sets=>{sets[BENCH][0].kg='70';}],
 'elders vulde hij die set in, en de volgende is ook niet af':[{[BENCH]:[set('8'),set('8')]},sets=>{sets[BENCH][0].kg='70';}],
 'elders vulde hij die set in, en een andere oefening is ook niet af':[{[BENCH]:[set('8')],[LAT]:[set('8')]},sets=>{sets[BENCH][0].kg='70';}],
 'elders verbeterde hij de herhalingen':[{[BENCH]:[set('8'),set('8','85')]},sets=>{sets[BENCH][0].reps='9';}],
 'elders haalde hij die set weg':[{[BENCH]:[set('8'),set('8','85')]},sets=>{sets[BENCH].shift();}],
 'elders haalde hij die set weg en zette hij er een bij':[{[BENCH]:[set('8'),set('8','85')]},sets=>{sets[BENCH].shift();sets[BENCH].push(set('8','87.5'));}],
 'elders begon hij een nieuwe sessie, met net zo een set':[{[BENCH]:[set('8')]},(sets,training)=>{if(training)training.sessionId='s2';}],
 'elders staat die oefening er niet meer':[{[BENCH]:[set('8')],[LAT]:[set('10','50')]},sets=>{delete sets[BENCH];}],
};
for(const [naam,[begin,elders]] of Object.entries(ANDERS))for(const teken of [true,false])test(`is de set van de vraag intussen anders, dan gaat de vraag dicht en blijft alles zoals het elders staat: ${naam} (${teken?'met':'zonder'} teken)`,async()=>{
 const blijft=structuredClone(begin);elders(blijft);
 for(const doe of teken?[()=>{}]:[open=>open().antwoord('82'),open=>open().laatWeg(),open=>open().sluit()]){
  const na=await vraag(structuredClone(begin),{elders,teken},(open,verander)=>{open().typ('82');verander();doe(open);assert.ok(!open());});
  assert.deepEqual([na.uitslag,na.sets,na.bewaard],[false,blijft,[]]);
 }
});
test('tikt de klant opnieuw op afronden voor de browser meldt dat de vorige vraag dicht is, dan volgt de nieuwe vraag de training ook',()=>metVragen(async({open})=>{
 let staat={sets:{[BENCH]:[set('8')]}};const stel=()=>vraagOntbrekend({oefeningen:()=>oefeningenInTraining(TRAINING,staat,()=>null)}),neemOver=kg=>{staat={sets:{[BENCH]:[set('9',kg)]}};kijkVraagNa();};
 const eerste=stel();neemOver('');assert.ok(!open());
 const tweede=stel();assert.ok(open());assert.equal(await eerste,false);   // nu pas meldt de browser het sluiten van de eerste
 neemOver('77');assert.ok(!open());assert.equal(await Promise.race([tweede,rust()]),false);
}));
