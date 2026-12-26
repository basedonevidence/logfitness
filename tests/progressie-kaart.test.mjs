import test from 'node:test';
import assert from 'node:assert/strict';
import {dagErbij} from '../assets/services/dagboek-kaart.js';
import {datumTekst,getalTekst,isMeervoud,kap,oefenNaam,periodeTekst,taalUit} from '../assets/services/kaart-tekst.js';
import {coachRegel,progressieGewicht,progressieKracht,progressieStand} from '../assets/services/progressie-kaart.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nepDatabank,vraagRoute} from './helpers/nep-databank.mjs';
import {klantSam} from './helpers/klant-sam.mjs';

// Progressie als één zin en vier kaarten (22/12/2026, versie 1.1). Alles over 90 dagen, met verzonnen cijfers.
const vandaag='2026-12-22',terug=dagen=>dagErbij(vandaag,-dagen);
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333',vreemd='44444444-4444-4444-8444-444444444444';
// Trainingen van één oefening: [dagen geleden, kg, herhalingen].
const training=(dagen,sets)=>({log_date:terug(dagen),data:{sets:sets.map(([naam,kg,reps=8])=>({exercise_id:naam.toLowerCase(),exercise_name:naam,weight_kg:kg,reps}))}});
const reeks=(naam,punten)=>punten.map(([dagen,kg,reps])=>training(dagen,[[naam,kg,reps]]));
const weging=(dagen,weight)=>({log_date:terug(dagen),data:{weight}});
const stand=(bronnen,opties)=>progressieStand(bronnen,{vandaag,...opties});
const zin=(bronnen,opties)=>stand(bronnen,opties).zin?.tekst??null;

// --- de tekst -------------------------------------------------------------------------------------------------------
test('tekst: getallen, datums en periodes zoals de klant ze leest',()=>{
 assert.deepEqual([getalTekst(2300),getalTekst(81.25),getalTekst(87.5),getalTekst(-0.04),getalTekst(2300,'en'),getalTekst(1.25,'nl',2)],['2.300','81,3','87,5','0','2,300','1,25']);
 assert.equal(datumTekst('2026-12-17',vandaag),'17 december');assert.equal(datumTekst('2025-12-17',vandaag),'17 december 2025');assert.equal(datumTekst('2026-12-17',vandaag,'en'),'17 December');
 assert.deepEqual([14,21,42,77,81,89].map(dagen=>periodeTekst(dagen)),['twee weken','drie weken','zes weken','elf weken','drie maanden','drie maanden']);
 assert.equal(periodeTekst(42,'en'),'six weeks');assert.equal(taalUit('en'),'en');assert.equal(taalUit('fr'),'nl');assert.equal(taalUit(null),'nl');
 assert.equal(oefenNaam('Back Squat (barbell)'),'back squat');assert.equal(oefenNaam('(Smith) Lunges  (per been)'),'lunges');assert.equal(oefenNaam('(Plank)'),'plank');
 assert.deepEqual(['lunges','dips','bench press','biceps','back squat'].map(isMeervoud),[true,true,false,false,false]);
 assert.equal(kap('Een korte tekst.',40),'Een korte tekst.');assert.equal(kap('Dit is een tekst die te lang is voor de regel',24),'Dit is een tekst die te…');
});

// --- de zin ---------------------------------------------------------------------------------------------------------
test('zin: de oefening die het meest vooruitging, in gewone woorden',()=>{
 const squat=reeks('Back Squat (barbell)',[[88,75],[60,80],[30,85],[3,87.5]]),bench=reeks('Bench Press',[[80,60],[40,62.5],[2,65]]);
 assert.equal(zin({trainingen:[...squat,...bench]}),'Je back squat ging in drie maanden van 75 naar 87,5 kg.');
 assert.equal(zin({trainingen:[...squat,...bench]},{taal:'en'}),'Your back squat went from 75 to 87.5 kg in three months.');
 // De periode is die van de trainingen zelf.
 assert.equal(zin({trainingen:reeks('Lunges',[[44,20],[20,22],[2,24]])}),'Je lunges gingen in zes weken van 20 naar 24 kg.');
 // De beste van de laatste twee trainingen telt: één mindere dag maakt de zin niet kleiner.
 assert.equal(zin({trainingen:reeks('Leg Press',[[24,140],[10,160],[3,150]])}),'Je leg press ging in drie weken van 140 naar 160 kg.');
});
test('zin: te weinig om iets te zeggen over een oefening',()=>{
 const geen=trainingen=>assert.equal(stand({trainingen}).zin?.soort==='kracht',false);
 geen(reeks('Squat',[[30,70],[2,80]]));// twee trainingen
 geen(reeks('Squat',[[13,70],[7,75],[1,80]]));// twaalf dagen ertussen
 geen(reeks('Squat',[[60,80],[30,80],[2,81]]));// 1,25% erbij
 geen(reeks('Squat',[[89,60],[60,70],[40,80]]));// al veertig dagen niet gedaan
 geen(reeks('Squat',[[60,20],[30,20],[2,200]]));// een tikfout
 geen(reeks('Push-up',[[60,0,8],[30,0,10],[2,0,15]]));// zonder gewicht is er geen zwaarste set in kg
 // Trainingen van voor de 90 dagen tellen niet als begin.
 assert.equal(zin({trainingen:reeks('Squat',[[200,40],[60,75],[30,80],[2,85]])}),'Je squat ging in acht weken van 75 naar 85 kg.');
});
test('zin: daarna het gewicht, enkel als het naar het doel van de klant gaat en niet verborgen is',()=>{
 const metingen=[weging(80,82.9),weging(40,82),weging(1,81.3)],doelData={doel_gewicht_kg:78.2};
 assert.equal(zin({metingen,doelData}),'Je gewicht ging in elf weken van 82,9 naar 81,3 kg, dichter bij je doel van 78,2.');
 assert.equal(zin({metingen,doelData},{taal:'en'}),'Your weight went from 82.9 to 81.3 kg in eleven weeks, closer to your goal of 78.2.');
 assert.equal(zin({metingen,doelData:{doel_gewicht_kg:81.5}}),'Je gewicht ging in elf weken van 82,9 naar 81,3 kg, en je doel is gehaald.');
 // Aankomen is ook goed, als dat het doel is. De andere kant op zwijgt de zin, en ze zegt dan ook niet dat alles gelijk bleef.
 assert.equal(zin({metingen:[weging(60,60),weging(2,61.4)],doelData:{doel_gewicht_kg:65}}),'Je gewicht ging in acht weken van 60 naar 61,4 kg, dichter bij je doel van 65.');
 assert.equal(zin({metingen,doelData:{doel_gewicht_kg:90}}),null);
 assert.equal(zin({metingen,doelData},{gewichtVerborgen:true}),'Je houdt je niveau vast.');
 assert.equal(zin({metingen}),'Je houdt je niveau vast.','zonder doel zegt de zin niets over het gewicht');
 assert.equal(zin({metingen:[weging(60,82.9),weging(1,82.6)],doelData}),'Je houdt je niveau vast.','minder dan een halve kilo');
 assert.equal(zin({metingen:[weging(10,82.9),weging(1,80)],doelData}),null,'minder dan twee weken gelogd: te vroeg om iets te zeggen');
 assert.equal(zin({metingen:[weging(14,82.9),weging(1,82.8)],doelData}),'Je houdt je niveau vast.','vanaf twee weken wel');
 // Kracht gaat voor.
 assert.equal(stand({metingen,doelData,trainingen:reeks('Squat',[[60,75],[30,80],[2,85]])}).zin.soort,'kracht');
});
test('zin: dan de trainingen per week, dan je niveau, en nooit iets negatiefs',()=>{
 const perWeek=(aantal,kg=60)=>Array.from({length:8*aantal},(_,i)=>training(8+Math.floor(i/aantal)*7+i%aantal*2,[['Squat',kg]])),afspraak=n=>({adherence:{workouts_per_week:n}});
 assert.equal(zin({trainingen:perWeek(3),doelData:afspraak(3)}),'Je traint 3 keer per week, zoals afgesproken.');
 assert.equal(zin({trainingen:perWeek(3),doelData:afspraak(2)}),'Je traint 3 keer per week, meer dan afgesproken.');
 assert.equal(zin({trainingen:perWeek(1),doelData:afspraak(1)},{taal:'en'}),'You train once a week, as agreed.');
 assert.equal(zin({trainingen:perWeek(2),doelData:afspraak(3)}),'Je houdt je niveau vast.','de afspraak niet gehaald: daar zegt de zin niets over');
 assert.equal(zin({trainingen:perWeek(3)},{taal:'en'}),'You are holding your level.');
 // Alles gaat achteruit: dan zou "je houdt je niveau vast" niet waar zijn.
 assert.equal(zin({trainingen:reeks('Squat',[[60,100],[40,100],[20,80],[2,80]])}),null);
 // Al 90 dagen niets: geen zin.
 assert.equal(zin({trainingen:reeks('Squat',[[200,60],[190,60]])}),null);
});

// --- de kaarten -----------------------------------------------------------------------------------------------------
test('kaart gewicht: het gemiddelde van zeven dagen, het verschil en het doel',()=>{
 const metingen=[weging(120,90),weging(84,83),weging(82,82.8),weging(40,82),weging(5,81.6),weging(3,81),weging(0,81.3)],doelData={doel_gewicht_kg:78.2};
 const {gewicht}=stand({metingen,doelData}).kaarten;
 assert.deepEqual([gewicht.getal,gewicht.zin,gewicht.grafiek.vorm,gewicht.grafiek.doel],['81,3 kg','1,7 kg minder, doel 78,2','lijn',78.2]);
 assert.equal(gewicht.grafiek.punten.length,13);assert.deepEqual([gewicht.grafiek.punten[0],gewicht.grafiek.punten.at(-1)],[83,81.3]);
 // Drie weken niet gewogen is geen sprong in de lijn: de punten staan even ver uit elkaar in de tijd.
 assert.ok(gewicht.grafiek.punten.every((p,i,alle)=>!i||Math.abs(p-alle[i-1])<=0.4),JSON.stringify(gewicht.grafiek.punten));
 assert.equal(stand({metingen}).kaarten.gewicht.zin,'1,7 kg minder in 90 dagen');
 assert.equal(stand({metingen:metingen.slice(3)}).kaarten.gewicht.zin,'0,7 kg minder sinds 12 november');
 assert.equal(stand({metingen:[weging(20,80),weging(1,80)]}).kaarten.gewicht.zin,'gelijk gebleven sinds 2 december');
 // Eén weging, of enkel oude: dan staat er wanneer.
 const een=stand({metingen:[weging(3,80)],trainingen:reeks('Squat',[[2,60]])}).kaarten.gewicht;assert.deepEqual([een.getal,een.zin,een.grafiek.punten],['80 kg','gewogen op 19 december',[80]]);
 const oud=stand({metingen:[weging(400,80),weging(200,79)]}).kaarten.gewicht;assert.deepEqual([oud.getal,oud.zin,oud.grafiek.punten],['79 kg','laatste weging op 5 juni',[]]);
 assert.equal(stand({trainingen:reeks('Squat',[[2,60]])}).kaarten.gewicht,null);
});
test('kaart kracht: hoeveel oefeningen vooruitgaan, met de lijn van de beste',()=>{
 const trainingen=[...reeks('Squat',[[60,75],[40,77.5],[20,80],[2,82.5]]),...reeks('Bench',[[60,60],[40,60],[20,60],[2,60]]),...reeks('Row',[[60,50],[40,50],[20,40],[2,40]]),...reeks('Curl',[[2,10]])];
 const {kracht}=stand({trainingen}).kaarten;
 assert.deepEqual(kracht,{getal:'Gaat vooruit',zin:'1 van je 4 oefeningen',grafiek:{vorm:'lijn',punten:[75,77.5,80,82.5],doel:null}});
 const zonder=naam=>trainingen.filter(rij=>rij.data.sets[0].exercise_name!==naam);
 assert.deepEqual([stand({trainingen:zonder('Squat')}).kaarten.kracht.getal,stand({trainingen:zonder('Squat')}).kaarten.kracht.zin],['Blijft gelijk','1 van je 3 oefeningen']);
 assert.equal(stand({trainingen:reeks('Row',[[60,50],[40,50],[20,40],[2,40]])},{taal:'en'}).kaarten.kracht.getal,'Slightly down');
 assert.equal(stand({trainingen:reeks('Squat',[[9,60],[2,60]])}).kaarten.kracht.zin,'na 4 trainingen zie je het verloop');
 assert.equal(stand({trainingen:reeks('Squat',[[80,60],[75,60],[70,60],[50,60]])}).kaarten.kracht.zin,'laatste training op 2 november');
});
test('kaart training: per week, tegenover de afspraak',()=>{
 const weken=(aantal,duur=10)=>Array.from({length:aantal*duur},(_,i)=>training(1+i%aantal*2+Math.floor(i/aantal)*7,[['Squat',60]])),afspraak=n=>({adherence:{workouts_per_week:n}});
 const {training:kaart}=stand({trainingen:weken(3),doelData:afspraak(3)}).kaarten;
 assert.deepEqual([kaart.getal,kaart.zin,kaart.grafiek.vorm,kaart.grafiek.doel],['3 per week','zoals afgesproken','staaf',3]);assert.ok(kaart.grafiek.punten.length>=10&&kaart.grafiek.punten.length<=13);
 assert.equal(stand({trainingen:weken(2),doelData:afspraak(3)}).kaarten.training.zin,'afgesproken: 3 per week');
 assert.equal(stand({trainingen:weken(3)}).kaarten.training.zin,'30 trainingen in 90 dagen');
 // De afspraak mag ook uit het actieve programma komen.
 assert.equal(stand({trainingen:weken(3),programmas:[{program_id:'a',status:'actief',workouts_per_week:3}]}).kaarten.training.zin,'zoals afgesproken');
 // Net begonnen: nog geen volle week. En wie al lang niet trainde, ziet wanneer het laatst was.
 const begin=stand({trainingen:reeks('Squat',[[0,60]]),doelData:afspraak(3)}).kaarten.training;assert.deepEqual([begin.getal,begin.zin,begin.grafiek.punten],['1 training','deze week',[1]]);
 const lang=stand({trainingen:reeks('Squat',[[200,60],[190,60]])}).kaarten.training;assert.deepEqual([lang.getal,lang.zin,lang.grafiek.punten],['2 trainingen','laatste op 15 juni',[]]);
});
test('kaart voeding: het gemiddelde van de dagen die gelogd zijn, vandaag niet',()=>{
 const eten=(dagen,eiwit,kcal=500)=>({log_date:terug(dagen),data:{maaltijd:'lunch',items:[{name:'Iets',kcal,eiwit}]}}),doelData={target_kcal:2300,target_eiwit_g:165};
 const {voeding}=stand({voeding:[eten(0,20),eten(1,150),eten(2,130),eten(30,140)],doelData}).kaarten;
 assert.deepEqual([voeding.getal,voeding.zin,voeding.grafiek.vorm,voeding.grafiek.doel],['140 g eiwit','gemiddeld per dag, doel 165','staaf',165]);
 assert.deepEqual([voeding.grafiek.punten[0],voeding.grafiek.punten.at(-1)],[140,150]);
 assert.deepEqual([stand({voeding:[eten(0,20)]}).kaarten.voeding.getal,stand({voeding:[eten(0,20)]}).kaarten.voeding.zin],['20 g eiwit','gemiddeld per dag'],'enkel vandaag gelogd');
 assert.equal(stand({voeding:[eten(1,0,1849.6)],doelData}).kaarten.voeding.getal,'1.850 kcal','geen eiwit gelogd');
 assert.equal(stand({voeding:[eten(1,0,0)]}).kaarten.voeding,null);
});
test('nieuw: nog geen training, minder dan twee wegingen en nog niets gegeten',()=>{
 const leeg=stand({metingen:[weging(3,80)]});
 assert.deepEqual(leeg,{vandaag,nieuw:true,coach:null,zin:null,kaarten:{gewicht:null,kracht:null,training:null,voeding:null},gewicht_verborgen:false});
 assert.equal(stand({}).nieuw,true);
 for(const bronnen of [{metingen:[weging(3,80),weging(1,80)]},{trainingen:reeks('Squat',[[2,60]])},{ooitGegeten:true}])assert.equal(stand(bronnen).nieuw,false);
 // De kaart Gewicht komt mee als ze verborgen is: de app laat ze weg, met een knop om ze terug te zetten.
 const verborgen=stand({metingen:[weging(3,80),weging(1,80)]},{gewichtVerborgen:true});assert.equal(verborgen.gewicht_verborgen,true);assert.equal(verborgen.kaarten.gewicht.getal,'80 kg');
});
test('coach: het begin van het bericht, in hele zinnen',()=>{
 assert.equal(coachRegel('Sterke week, Sam. Je squat gaat mooi vooruit.\n\nHou je eiwit op peil in het weekend, daar zakt het nog weg. Leg op vrijdag al iets klaar voor zaterdag.'),'Sterke week, Sam. Je squat gaat mooi vooruit. Hou je eiwit op peil in het weekend, daar zakt het nog weg.');
 assert.equal(coachRegel('**Goed bezig**'),'Goed bezig');for(const leeg of ['',undefined,null,{},7])assert.equal(coachRegel(leeg),'');
 const lang=coachRegel('woord '.repeat(60));assert.ok(lang.length<=140&&lang.endsWith('…'),lang);
});

// --- de detailpagina's ------------------------------------------------------------------------------------------------
test('pagina gewicht: elke weging met haar gemiddelde, en alles ooit geteld',()=>{
 const uit=progressieGewicht({metingen:[weging(400,90),weging(10,82),weging(4,81)],dagboek:[{log_date:terug(5),data:{gewicht:'81,5'}},{log_date:terug(4),data:{gewicht:'99'}}],doelData:{doel_gewicht_kg:78}},{vandaag});
 assert.deepEqual(uit,{getal:'81,5 kg',zin:'0,5 kg minder sinds 12 december',punten:[{datum:terug(10),kg:82,gemiddelde:82},{datum:terug(5),kg:81.5,gemiddelde:81.75},{datum:terug(4),kg:81,gemiddelde:81.5}],doel:78,aantal:4});
 assert.deepEqual(progressieGewicht({},{vandaag}),{getal:null,zin:null,punten:[],doel:null,aantal:0});
});
test('pagina kracht: per groep, met de zwaarste set van de laatste training',()=>{
 const trainingen=[...reeks('Bench',[[60,60],[40,60],[20,60],[9,60]]),...reeks('Squat',[[60,75],[40,77.5],[20,80],[5,87.5,7]]),...reeks('Push-up',[[60,0,12],[40,0,12],[20,0,9],[3,0,10]]),...reeks('Curl',[[400,8],[2,11.25,1]])];
 const uit=progressieKracht({trainingen},{vandaag});
 assert.deepEqual(uit.oefeningen.map(o=>[o.groep,o.id,o.naam,o.tekst]),[['vooruit','squat','Squat','87,5 kg × 7, op 17 december'],['gelijk','bench','Bench','60 kg × 8, op 13 december'],['minder','push-up','Push-up','10 herhalingen, op 19 december']]);
 assert.deepEqual(uit.oefeningen[0].punten,[75,77.5,80,87.5]);assert.deepEqual(uit.oefeningen[2].punten,[12,12,9,10]);
 assert.deepEqual(uit.te_weinig,[{id:'curl',naam:'Curl',tekst:'11,25 kg × 1, op 20 december',punten:[11.25]}]);
 assert.deepEqual([uit.records,uit.trainingen,uit.aantal],[2,14,4]);
 assert.equal(progressieKracht({trainingen},{vandaag,taal:'en'}).oefeningen[2].tekst,'10 reps, on 19 December');
 assert.deepEqual(progressieKracht({},{vandaag}),{oefeningen:[],te_weinig:[],aantal:0,records:0,trainingen:0});
});

// --- de server ------------------------------------------------------------------------------------------------------
const maak=db=>createLogHandler({userClientForToken:db.userClientForToken,now:()=>Date.parse(`${vandaag}T18:00:00Z`)});
const lees=async(db,adres)=>{const antwoord=await vraagRoute(maak(db),`/api/v2/log/${adres}`);assert.equal(antwoord.status,200,JSON.stringify(antwoord.body));return antwoord.body.data;};
test('server: Progressie van Sam, met de cijfers van de schets',async()=>{
 const db=nepDatabank({ik,tabellen:klantSam({vandaag,userId:ik})}),uit=await lees(db,`progressie?vandaag=${vandaag}`);
 assert.equal(uit.zin.tekst,'Je back squat ging in drie maanden van 75 naar 87,5 kg.');assert.equal(uit.nieuw,false);
 assert.deepEqual(Object.entries(uit.kaarten).map(([naam,k])=>[naam,k.getal,k.zin]),[['gewicht','81,3 kg','1,6 kg minder, doel 78,2'],['kracht','Gaat vooruit','5 van je 9 oefeningen'],['training','3 per week','zoals afgesproken'],['voeding','142 g eiwit','gemiddeld per dag, doel 165']]);
 assert.deepEqual([uit.coach.datum,uit.coach.regel.startsWith('Sterke week, Sam.')],['2026-12-20',true]);
 assert.equal((await lees(db,`progressie?vandaag=${vandaag}&taal=en`)).kaarten.gewicht.zin,'1.6 kg less, goal 78.2');
 const gewicht=await lees(db,`progressie-gewicht?vandaag=${vandaag}`);assert.deepEqual([gewicht.getal,gewicht.zin,gewicht.aantal,gewicht.doel,gewicht.punten.length],['81,3 kg','1,6 kg minder in 90 dagen',24,78.2,24]);
 const kracht=await lees(db,`progressie-kracht?vandaag=${vandaag}`);assert.deepEqual([kracht.oefeningen.length,kracht.aantal,kracht.trainingen],[9,9,38]);assert.equal(kracht.oefeningen[0].tekst,'87,5 kg × 7, op 21 december');
 // Een weging leest enkel haar gewicht uit de databank, niet de hele check-in.
 assert.ok(db.aanroepen.filter(a=>a.tabel==='daily_logs').every(a=>!/\bdata\b(?!->)/.test(a.kolommen)));
});
test('server: verborgen gewicht, een nieuwe klant, wie ooit at, en concepten van de coach',async()=>{
 const tabellen={feedback:[{log_date:terug(1),status:'draft',data:{text:'Nog niet klaar.'}},{log_date:terug(120),status:'published',data:{text:'Oud.'}}]};
 const nieuw=await lees(nepDatabank({ik,metadata:{gewicht_verborgen:true},tabellen}),`progressie?vandaag=${vandaag}`);
 assert.deepEqual([nieuw.nieuw,nieuw.gewicht_verborgen,nieuw.coach],[true,true,null]);
 const ooit=await lees(nepDatabank({ik,tabellen:{nutrition_logs:[{log_date:terug(200),data:{items:[]}}]}}),`progressie?vandaag=${vandaag}`);assert.equal(ooit.nieuw,false);assert.equal(ooit.kaarten.voeding,null);
 // De verborgen kaart is een keuze van de klant op zijn scherm: de coach blijft het gewicht zien.
 const coach=nepDatabank({ik,rol:'coach',klanten:[klant],metadata:{gewicht_verborgen:true},tabellen:{body_metrics:[{...weging(3,80),user_id:klant},{...weging(1,79),user_id:klant},{...weging(1,60),user_id:vreemd}]}});
 const vanKlant=await lees(coach,`progressie?vandaag=${vandaag}&user_id=${klant}`);assert.deepEqual([vanKlant.gewicht_verborgen,vanKlant.kaarten.gewicht.getal],[false,'79,5 kg']);
 assert.equal((await lees(coach,`progressie-gewicht?vandaag=${vandaag}&user_id=${vreemd}`)).aantal,0);
});
test('server: een foute datum of een storing geeft een duidelijke fout',async()=>{
 for(const adres of ['progressie','progressie-gewicht','progressie-kracht']){
  const fout=await vraagRoute(maak(nepDatabank({ik})),`/api/v2/log/${adres}?vandaag=2026-02-30`);assert.deepEqual([fout.status,fout.body.error.veld],[400,'vandaag'],adres);
  const stuk=await vraagRoute(maak(nepDatabank({ik,fout:{}})),`/api/v2/log/${adres}`);assert.deepEqual([stuk.status,stuk.body.error.code],[502,'SERVICE_ERROR'],adres);
 }
});
