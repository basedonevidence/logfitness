import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {schaal,langeDagen,langGewicht,langTraining,VOEDING_PERIODES,voedingGemiddeld,voedingDagen,voedingStap,voedingStaven} from '../assets/features/client/progressie-grafiek-model.js';
import {dagTerug,reeksVan} from '../assets/features/client/progressie-model.js';
import {progressieStand} from '../assets/services/progressie-kaart.js';

// De rekenregels van de grafieken op Progressie (23/12/2026). Dezelfde als in de iPhone-app (ProgressieRekenen.swift); de
// verwachte waarden hieronder zijn met de hand uit die regels afgeleid, niet uit deze code.
const vandaag='2026-12-23',terug=dagen=>dagTerug(vandaag,dagen); // een woensdag
const punt=(datum,waarde)=>({datum,waarde});
const training=(datum,kg=100,reps=10)=>({id:datum,log_date:datum,data:{sets:[{exercise_id:'squat',exercise_name:'Squat',weight_kg:kg,reps}]}});
const eten=(datum,macros)=>({log_date:datum,data:{items:[{naam:'Iets',kcal:0,eiwit:0,kh:0,vet:0,vezels:0,...macros}]}});

// --- de schaal --------------------------------------------------------------------------------------------------------
test('de schaal: ronde getallen, en de kleinste stap die hoogstens vijf vakken geeft',()=>{
 // Een gewicht van 80,2 tot 89,1: stappen van 1 geven tien vakken, stappen van 2 geven er vijf.
 assert.deepEqual(schaal(80.2,89.1),[80,82,84,86,88,90]);
 // Volume, trainingen en macro's beginnen bij nul.
 assert.deepEqual(schaal(4725,14547,{vanNul:true}),[0,5000,10000,15000]);
 assert.deepEqual(schaal(1.4,3,{vanNul:true}),[0,1,2,3]);
 assert.deepEqual(schaal(24,296,{vanNul:true}),[0,100,200,300]);
 // 25 en 250 zijn ronde getallen, 2,5 niet: 77,5 leest niet als hulplijn.
 assert.deepEqual(schaal(0,110,{vanNul:true}),[0,25,50,75,100,125]);
 assert.deepEqual(schaal(0,1100,{vanNul:true}),[0,250,500,750,1000,1250]);
 assert.deepEqual(schaal(76,87),[75,80,85,90]);
 // Kleine waarden: geen rekenfout achter de komma.
 assert.deepEqual(schaal(0,0.9,{vanNul:true}),[0,0.2,0.4,0.6,0.8,1]);
});
test('de schaal van een gewicht dat amper schommelt beslaat minstens 2 kg, met de lijn in het midden',()=>{
 // 81,0 tot 81,4: het midden is 81,2, dus van 80,2 tot 82,2. Stappen van 0,2 geven tien vakken, stappen van 0,5 geven er vijf.
 assert.deepEqual(schaal(81,81.4),[80,80.5,81,81.5,82,82.5]);
 // Elke week hetzelfde gewicht: een kilo eronder en een kilo erboven.
 assert.deepEqual(schaal(81,81),[80,80.5,81,81.5,82]);
 // Vanaf een verschil van 2 kg verandert er niets: de schaal volgt de waarden zelf.
 assert.deepEqual(schaal(80,82),[80,80.5,81,81.5,82]);assert.deepEqual(schaal(80.4,83.2),[80,81,82,83,84]);
 // Wat bij nul begint, houdt zijn eigen schaal.
 assert.deepEqual(schaal(1,1.4,{vanNul:true}),[0,0.5,1,1.5]);
});
test('de schaal past altijd om de waarden heen en heeft nooit meer dan vijf vakken',()=>{
 for(const [laag,hoog] of [[0,0],[80,80],[79.95,80.05],[62.1,140.7],[1,99999],[0.3,0.4],[999,1001]])for(const vanNul of [true,false]){
  const s=schaal(laag,hoog,{vanNul});
  assert.ok(s.length>=2&&s.length<=6,`${laag} tot ${hoog}: ${s}`);assert.ok(s[0]<=(vanNul?0:laag)&&s.at(-1)>=hoog,`${laag} tot ${hoog}: ${s}`);
  if(vanNul)assert.equal(s[0],0);else assert.ok(s.at(-1)-s[0]>=2,`${laag} tot ${hoog}: ${s}`);
 }
});

// --- van begin tot nu -------------------------------------------------------------------------------------------------
test('een lange lijn: vandaag, en telkens een week terug tot aan de eerste dag',()=>{
 assert.deepEqual(langeDagen('2026-12-09',vandaag),['2026-12-09','2026-12-16','2026-12-23']);
 assert.deepEqual(langeDagen('2026-12-08',vandaag),['2026-12-09','2026-12-16','2026-12-23']);
 assert.deepEqual(langeDagen(vandaag,vandaag),[vandaag]);assert.deepEqual(langeDagen('2027-01-10',vandaag),[]);
 // Over het einde van een jaar heen.
 assert.deepEqual(langeDagen('2026-12-20','2027-01-05'),['2026-12-22','2026-12-29','2027-01-05']);
});
test('je gewicht van begin tot nu: per week het gemiddelde van de wegingen van die week',()=>{
 const reeks=[punt('2026-12-01',82),punt('2026-12-04',81),punt('2026-12-07',81.1),punt('2026-12-09',81.1),punt('2026-12-10',80.5),punt('2026-12-22',80)];
 // 1 december telt bij 2 december; 4, 7 en 9 december zijn samen 81,07; 10 december valt al in de week van de 16e.
 assert.deepEqual(langGewicht(reeks,vandaag),[punt('2026-12-02',82),punt('2026-12-09',81.07),punt('2026-12-16',80.5),punt('2026-12-23',80)]);
 // Een week zonder weging blijft een punt zonder waarde.
 assert.deepEqual(langGewicht(reeks.filter(p=>p.datum!=='2026-12-10'),vandaag).map(p=>p.waarde),[82,81.07,null,80]);
 // Minder dan drie punten met een waarde is nog geen lijn.
 assert.deepEqual(langGewicht([punt('2026-12-01',82),punt('2026-12-22',80)],vandaag),[]);
 assert.deepEqual(langGewicht([],vandaag),[]);assert.deepEqual(langGewicht(null,vandaag),[]);
 // De reeks komt van reeksVan: metingen en het dagboek samen.
 const samen=reeksVan('gewicht',{metingen:[{log_date:'2026-12-01',data:{weight:82}},{log_date:'2026-12-16',data:{weight:81}}],dagboek:[{log_date:'2026-12-23',data:{gewicht_kg:80}}]},vandaag);
 assert.deepEqual(langGewicht(samen,vandaag).map(p=>p.waarde),[82,null,81,80]);
});
test('je trainingen van begin tot nu: het gemiddelde per week over de vier weken ervoor',()=>{
 const rijen=['2026-11-18','2026-11-25','2026-12-02','2026-12-09','2026-12-16','2026-12-23'].map(d=>training(d)); // elk 1.000 kg
 const lang=langTraining(rijen,vandaag);
 // Het eerste punt komt twee weken na de eerste training (vijftien dagen, beide mee): 3 trainingen in 15 dagen is 1,4 per week.
 assert.deepEqual(lang.aantal,[punt('2026-12-02',1.4),punt('2026-12-09',1.3),punt('2026-12-16',1),punt('2026-12-23',1)]);
 // 3.000 kg in 15 dagen, 4.000 kg in 22 dagen, en dan telkens 4.000 kg in vier weken.
 assert.deepEqual(lang.volume,[punt('2026-12-02',1400),punt('2026-12-09',1273),punt('2026-12-16',1000),punt('2026-12-23',1000)]);
 // Twee trainingen op één dag tellen allebei; wat in de toekomst staat, telt niet.
 assert.equal(langTraining([...rijen,training(vandaag),training('2026-12-30')],vandaag).aantal.at(-1).waarde,1.3);
 // Vier weken bezig min een dag: pas twee punten, dus nog geen lijn. Een dag later zijn het er drie.
 assert.deepEqual(langTraining([training(terug(26)),training(terug(1))],vandaag),{volume:[],aantal:[]});
 assert.equal(langTraining([training(terug(27)),training(terug(1))],vandaag).aantal.length,3);
 // Wie enkel met zijn lichaamsgewicht traint, heeft geen lijn voor het volume.
 const licht=langTraining(rijen.map(r=>({...r,data:{sets:[{exercise_id:'plank',exercise_name:'Plank',reps:10}]}})),vandaag);
 assert.deepEqual(licht.volume,[]);assert.equal(licht.aantal.length,4);
 assert.deepEqual(langTraining([],vandaag),{volume:[],aantal:[]});assert.deepEqual(langTraining(undefined,vandaag),{volume:[],aantal:[]});
});

// --- voeding ----------------------------------------------------------------------------------------------------------
test('voeding: het gemiddelde van de dagen waarop iets gelogd is, zonder vandaag, zoals de server',()=>{
 assert.deepEqual([...VOEDING_PERIODES],[30,90,0]);
 const rijen=[eten(vandaag,{kcal:400,eiwit:20}),eten(terug(1),{kcal:2000,eiwit:150}),eten(terug(3),{kcal:1500,eiwit:100}),eten(terug(3),{kcal:500,eiwit:40}),eten(terug(60),{kcal:1000,eiwit:90})];
 const dertig=voedingGemiddeld(rijen,vandaag,30);assert.equal(dertig.gelogd,2);assert.equal(dertig.gemiddeld.kcal,2000);assert.equal(dertig.gemiddeld.eiwit,145);
 const negentig=voedingGemiddeld(rijen,vandaag,90);assert.equal(negentig.gelogd,3);assert.equal(negentig.gemiddeld.eiwit,127);
 assert.equal(progressieStand({voeding:rijen},{vandaag}).kaarten.voeding.getal,'127 g eiwit');
 // Vandaag telt enkel als het de enige dag is.
 assert.equal(voedingGemiddeld([eten(vandaag,{kcal:400})],vandaag,90).gemiddeld.kcal,400);
 assert.deepEqual(voedingGemiddeld([],vandaag,90),{gelogd:0,gemiddeld:null});assert.deepEqual(voedingGemiddeld(null,vandaag,90),{gelogd:0,gemiddeld:null});
});
test('voeding: All time loopt van de eerste gelogde dag tot en met vandaag',()=>{
 assert.equal(voedingDagen([eten(terug(99),{kcal:1}),eten(terug(3),{kcal:1})],vandaag),100);assert.equal(voedingDagen([eten(vandaag,{kcal:1})],vandaag),1);
 // Een lege dag of een dag in de toekomst is geen begin.
 assert.equal(voedingDagen([{log_date:terug(200),data:{items:[]}},eten(terug(9),{kcal:1}),eten('2027-01-01',{kcal:1})],vandaag),10);
 assert.equal(voedingDagen([],vandaag),0);assert.equal(voedingDagen(null,vandaag),0);
});
test('voeding: tot 31 dagen een staaf per dag, tot 183 dagen per week, daarboven per maand',()=>{
 assert.deepEqual([1,30,31,32,90,183,184,420].map(voedingStap),['dag','dag','dag','week','week','week','maand','maand']);
});
test('voeding per dag: elke dag een staaf, ook een dag zonder log',()=>{
 const staven=voedingStaven([eten(terug(29),{kcal:1800.4,eiwit:120.6}),eten(terug(1),{kcal:1200}),eten(terug(1),{kcal:800}),eten(vandaag,{kcal:900})],vandaag,30);
 assert.equal(staven.length,30);assert.equal(staven[0].start,terug(29));assert.deepEqual([staven[0].macros.kcal,staven[0].macros.eiwit],[1800,121]);
 assert.deepEqual(staven.slice(-3).map(s=>[s.macros.kcal,s.gelogd,s.nu]),[[0,false,false],[2000,true,false],[900,true,true]]);
 assert.equal(staven.filter(s=>s.gelogd).length,3);assert.equal(voedingStaven([],vandaag,30).every(s=>!s.gelogd),true);
});
test('voeding per week: het gemiddelde van de gelogde dagen, zonder vandaag en zonder lege weken vooraan',()=>{
 // Maandag 21 december begint deze week, 14 december de vorige, 30 november die van drie weken terug.
 const rijen=[eten('2026-12-02',{kcal:1900}),eten('2026-12-15',{kcal:2400}),eten('2026-12-16',{kcal:2200}),eten('2026-12-22',{kcal:2000}),eten(vandaag,{kcal:300})];
 const staven=voedingStaven(rijen,vandaag,90);
 assert.deepEqual(staven.map(s=>[s.start,s.macros.kcal,s.gelogd,s.nu]),[['2026-11-30',1900,true,false],['2026-12-07',0,false,false],['2026-12-14',2300,true,false],['2026-12-21',2000,true,true]]);
 // Eerst wordt elke dag afgerond, dan het gemiddelde: 101 en 102 geven 101,5, dus 102 (en niet 202 gedeeld door 2).
 assert.equal(voedingStaven([eten('2026-12-15',{eiwit:100.5}),eten('2026-12-16',{eiwit:101.5})],vandaag,90)[0].macros.eiwit,102);
 // Is vandaag de enige dag, dan telt hij wel.
 assert.deepEqual(voedingStaven([eten(vandaag,{kcal:300})],vandaag,90).map(s=>[s.start,s.macros.kcal,s.nu]),[['2026-12-21',300,true]]);
 assert.deepEqual(voedingStaven([],vandaag,90),[]);
});
test('voeding: is in deze week of maand enkel vandaag gelogd, dan blijft die staaf leeg en zegt ze waarom',()=>{
 const beeld=(rijen,dag,dagen)=>voedingStaven(rijen,dag,dagen).map(s=>[s.start,s.macros.kcal,s.gelogd,s.nogNiet===true]);
 // Maandag 21 december: vandaag is de eerste dag van de week.
 const maandag='2026-12-21';
 assert.deepEqual(beeld([eten('2026-12-15',{kcal:2400}),eten(maandag,{kcal:300})],maandag,90),[['2026-12-14',2400,true,false],['2026-12-21',0,false,true]]);
 // Deze week nog helemaal niets: dan is er niets gelogd. Een dag later telt maandag gewoon mee.
 assert.deepEqual(beeld([eten('2026-12-15',{kcal:2400})],maandag,90).at(-1),['2026-12-21',0,false,false]);
 assert.deepEqual(beeld([eten('2026-12-15',{kcal:2400}),eten(maandag,{kcal:1900}),eten('2026-12-22',{kcal:300})],'2026-12-22',90).at(-1),['2026-12-21',1900,true,false]);
 // Dinsdag 1 december, per maand.
 assert.deepEqual(beeld([eten('2026-05-10',{kcal:2000}),eten('2026-11-30',{kcal:2200}),eten('2026-12-01',{kcal:300})],'2026-12-01',206).slice(-2),[['2026-11-01',2200,true,false],['2026-12-01',0,false,true]]);
 // Is vandaag de enige gelogde dag van heel de periode, dan telt hij wel. Per dag is vandaag altijd een gewone staaf.
 assert.deepEqual(beeld([eten(maandag,{kcal:300})],maandag,90),[['2026-12-21',300,true,false]]);
 assert.deepEqual(beeld([eten('2026-12-15',{kcal:2400}),eten(maandag,{kcal:300})],maandag,30).at(-1),['2026-12-21',300,true,false]);
});
test('voeding per maand: elke maand haar gemiddelde, met de lege maanden ertussen',()=>{
 const rijen=[eten('2026-03-10',{kcal:1000,vet:50}),eten('2026-03-20',{kcal:2000,vet:70}),eten('2026-06-30',{kcal:2500}),eten('2026-12-01',{kcal:1800}),eten(vandaag,{kcal:100})];
 const dagen=voedingDagen(rijen,vandaag);assert.equal(dagen,289); // 22 dagen in maart, 244 van april tot en met november, 23 in december
 const staven=voedingStaven(rijen,vandaag,dagen);
 assert.equal(staven.length,10);assert.deepEqual([staven[0].start,staven[0].macros.kcal,staven[0].macros.vet],['2026-03-01',1500,60]);
 assert.deepEqual(staven.map(s=>s.gelogd),[true,false,false,true,false,false,false,false,false,true]);
 assert.deepEqual([staven[3].start,staven[3].macros.kcal],['2026-06-01',2500]);assert.deepEqual([staven.at(-1).start,staven.at(-1).macros.kcal,staven.at(-1).nu],['2026-12-01',1800,true]);
});

test('deze regels raken geen scherm, geen databank en geen taal',()=>{
 const bron=readFileSync(new URL('../assets/features/client/progressie-grafiek-model.js',import.meta.url),'utf8');
 assert.doesNotMatch(bron,/document|window|localStorage|fetch\(|taal\.js/);
});
