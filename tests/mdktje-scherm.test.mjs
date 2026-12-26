import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {SCHERM_SCHEMA,SCHERM_OPDRACHT,SCHERM_GRENZEN,leesGetal,leesDuur,duurTekst,gramUit,schermDatum,schermVoorstellen,schermTekst,geldigeOvername,overnameRegel,overnameRijen,overschrijft,maaltijdGroepen,kiestMaaltijd,heeftSchatting,zoekOefening,staatAl,setsZonderKg,zetKg} from '../assets/features/client/mdktje-scherm.js';
import {controleerLog} from '../assets/services/log-regels.js';
import {FOTO_OPDRACHT,FOTO_SCHEMA,FOTO_GRENZEN,GRENZEN_FOTO,leesFotoInfo,fotoNotitie} from '../assets/features/client/mdktje-foto.js';
import {ACTIE_ZIN,geldigeActie,actieRegel} from '../assets/features/client/mdktje-actie.js';
import {knipGesprek,leesBewaard,bewaarbaar,geldigGesprek} from '../assets/features/client/vraag-model.js';
import {createVraagHandler,zonderNagemaakteNotitie,NOTITIE_WEG} from '../lib/server/vraag-handler.mjs';
import {bekijkFoto,dagRegel,FOTO_UITVOER} from '../lib/server/vraag-foto.mjs';
import {naarClaudeResponses} from '../lib/server/claude-vertaling.mjs';

// Een schermafbeelding van een andere app (27/11/2026): het MDK’tje neemt over wat er staat en doet een voorstel.
// Alle gegevens hieronder zijn verzonnen.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const VANDAAG='2026-11-27',GISTEREN='2026-11-26';
const leegScherm=(extra={})=>({app:'',datum:'',datum_tekst:'',voeding:[],metingen:[],training:{naam:'',duur_min:'',afstand_km:'',oefeningen:[]},onleesbaar:'',...extra});
const product=(naam,extra={})=>({naam,hoeveelheid:'',maaltijd:'',kcal:'',eiwit:'',kh:'',vet:'',vezels:'',...extra});
const meting=(soort,waarde,eenheid='',naam='')=>({soort,naam,waarde,eenheid});
const VOEDINGSAPP=leegScherm({app:'MyFitnessPal',datum:GISTEREN,datum_tekst:'Gisteren',voeding:[
 product('Havermout',{hoeveelheid:'60 g',maaltijd:'ontbijt',kcal:'228',eiwit:'8.1',kh:'38',vet:'4.2',vezels:'6'}),
 product('Halfvolle melk',{hoeveelheid:'250 ml',maaltijd:'ontbijt',kcal:'115',eiwit:'8.5',kh:'12',vet:'3.8'}),
 product('Kip met rijst',{hoeveelheid:'1 portie',maaltijd:'lunch',kcal:'540',eiwit:'42'}),
 product('Proteïnereep',{hoeveelheid:'1 stuk'}),
]});

test('getallen worden letterlijk gelezen: geen eenheid, geen scheidingsteken, en wat geen getal is blijft leeg',()=>{
 assert.equal(leesGetal('82.4'),82.4);assert.equal(leesGetal('82,4'),82.4);assert.equal(leesGetal('8532'),8532);assert.equal(leesGetal(' 0 '),0);
 for(const fout of ['','ongeveer 80','82.4 kg','8.532','8.532.000','1 234','70-80','-5','8,532',null,undefined,'1e3'])assert.equal(leesGetal(fout),null,String(fout));
 assert.equal(leesGetal('250',{max:200}),null);assert.equal(leesGetal('8.5',{geheel:true}),null);
 assert.equal(leesDuur('7:32'),452);assert.equal(duurTekst(452),'7u32');assert.equal(duurTekst(425),'7u05');
 for(const fout of ['7.5','7u32','25:00','0:00','7:75',''])assert.equal(leesDuur(fout),null,fout);
 assert.equal(gramUit('150 g'),150);assert.equal(gramUit('1 portie (30,5 gram)'),30.5);assert.equal(gramUit('250 ml'),250);
 for(const zonder of ['2 stuks','1 portie','','een glas'])assert.equal(gramUit(zonder),null,zonder);
});

test('de dag: alleen een echte datum die niet in de toekomst ligt; al de rest is onbekend en wordt gevraagd',()=>{
 assert.equal(schermDatum(GISTEREN,VANDAAG),GISTEREN);assert.equal(schermDatum(VANDAAG,VANDAAG),VANDAAG);
 for(const fout of ['','gisteren','2026-11-28','2026-02-30','26/11/2026','2025-01-01',null])assert.equal(schermDatum(fout,VANDAAG),'',String(fout));
 assert.equal(dagRegel(VANDAAG),'Vandaag is het vrijdag 2026-11-27.');assert.equal(dagRegel('morgen'),'');
});

test('een schermafbeelding van een voedingsapp: de producten met hun cijfers zoals ze er staan, bij de dag van het scherm',()=>{
 const {acties,onleesbaar}=schermVoorstellen(VOEDINGSAPP,VANDAAG);
 assert.equal(acties.length,1);
 const kaart=acties[0];
 assert.equal(kaart.soort,'overname');assert.equal(kaart.deel,'voeding');assert.equal(kaart.app,'MyFitnessPal');assert.equal(kaart.datum,GISTEREN);assert.equal(kaart.datumTekst,'Gisteren');assert.equal(kaart.stand,'open');
 assert.deepEqual(kaart.items,[
  {naam:'Havermout',hoeveelheid:'60 g',gram:60,maaltijd:'ontbijt',kcal:228,eiwit:8.1,kh:38,vet:4.2,vezels:6},
  {naam:'Halfvolle melk',hoeveelheid:'250 ml',gram:250,maaltijd:'ontbijt',kcal:115,eiwit:8.5,kh:12,vet:3.8},
  // Wat niet op het scherm staat, wordt niet ingevuld en niet geschat: geen gram, geen koolhydraten, geen vet.
  {naam:'Kip met rijst',hoeveelheid:'1 portie',maaltijd:'lunch',kcal:540,eiwit:42},
 ]);
 // Een product zonder één leesbaar cijfer komt niet op de kaart; de klant leest dat het niet gelukt is.
 assert.equal(onleesbaar,'Proteïnereep (cijfers niet volledig te lezen).');assert.equal(kaart.onleesbaar,onleesbaar);
 assert.equal(geldigeOvername(kaart),true);assert.equal(geldigeActie(kaart),true);
 // Geen schermafbeelding, of een leeg scherm: geen voorstel.
 for(const niets of [null,[],'x',{},leegScherm()])assert.deepEqual(schermVoorstellen(niets,VANDAAG).acties,[]);
 // Een dag in de toekomst of zonder dag: de kaart komt er, zonder dag.
 assert.equal(schermVoorstellen({...VOEDINGSAPP,datum:'2026-12-01'},VANDAAG).acties[0].datum,'');
 assert.equal(schermVoorstellen({...VOEDINGSAPP,datum:''},VANDAAG).acties[0].datum,'');
});

test('gezondheidsgegevens: gewicht, stappen en slaap gaan naar de check-in; met een vetpercentage erbij is het een meting',()=>{
 const gezondheid=leegScherm({app:'Apple Gezondheid',datum:VANDAAG,datum_tekst:'Vandaag',metingen:[
  meting('stappen','8532'),meting('slaap','7:32'),meting('slaapscore','84'),meting('rusthartslag','52','bpm'),meting('hrv','61','ms'),meting('gewicht','82.4','kg'),
  meting('anders','410','kcal','actieve calorieën'),meting('stappen','12000'),
 ]});
 const uit=schermVoorstellen(gezondheid,VANDAAG);
 assert.equal(uit.acties.length,1);
 assert.deepEqual(uit.acties[0].waarden,{gewicht:82.4,stappen:8532,slaap:452,slaapScore:84,rhr:52,hrv:61});
 // Waar de app geen plaats voor heeft, en een tweede waarde van dezelfde soort, staat bij "ook op het scherm".
 assert.deepEqual(uit.acties[0].overig,['actieve calorieën: 410 kcal','stappen: 12000']);
 assert.equal(geldigeOvername(uit.acties[0]),true);

 const weegschaal=schermVoorstellen(leegScherm({app:'Withings',datum:GISTEREN,metingen:[meting('gewicht','82.4','kg'),meting('vetpercentage','18.2','%'),meting('spiermassa','64.1','kg'),meting('stappen','4000')]}),VANDAAG);
 assert.deepEqual(weegschaal.acties.map(a=>a.deel),['dag','meting']);
 assert.deepEqual(weegschaal.acties[0].waarden,{stappen:4000},'het gewicht hoort bij de meting');
 assert.deepEqual(weegschaal.acties[1].waarden,{weight:82.4,fat_pct:18.2,muscle:64.1});
 // Een gewicht in pond wordt niet omgerekend, en een onmogelijke waarde wordt geen voorstel.
 const pond=schermVoorstellen(leegScherm({metingen:[meting('gewicht','181.6','lbs'),meting('slaap','ongeveer 7 uur'),meting('stappen','8.532')]}),VANDAAG);
 assert.deepEqual(pond.acties,[]);assert.deepEqual(pond.overig,['gewicht: 181.6 lbs','slaap: ongeveer 7 uur','stappen: 8.532']);
 const teZwaar=schermVoorstellen(leegScherm({metingen:[meting('gewicht','824','kg')]}),VANDAAG);
 assert.deepEqual(teZwaar.acties,[]);assert.deepEqual(teZwaar.overig,['gewicht: 824 kg']);
 // Dezelfde grenzen als het logboek: 20 tot 400 kg, los of samen met een meting.
 for(const [kg,mag] of [[19.9,false],[20,true],[400,true],[400.1,false]])for(const extra of [[],[meting('vetpercentage','18.2','%')]]){
  const {acties}=schermVoorstellen(leegScherm({metingen:[meting('gewicht',String(kg),'kg'),...extra]}),VANDAAG),waarden=Object.assign({},...acties.map(a=>a.waarden));
  assert.equal((waarden.gewicht??waarden.weight)===kg,mag,`${kg} kg`);
  for(const [tabel,data] of [['daily_logs',{gewicht:String(kg)}],['body_metrics',{weight:kg}]])assert[mag?'doesNotThrow':'throws'](()=>controleerLog(tabel,data),`${tabel} ${kg} kg`);
 }
});

test('een training: oefeningen met hun sets, of een duur met een afstand; een set zonder herhalingen valt weg en wordt gemeld',()=>{
 const kracht=schermVoorstellen(leegScherm({app:'Hevy',datum:GISTEREN,training:{naam:'Push dag',duur_min:'62',afstand_km:'',oefeningen:[
  {naam:'Bench Press (Barbell)',sets:[{herhalingen:'8',kg:'80'},{herhalingen:'7',kg:'80'},{herhalingen:'',kg:'80'}]},
  {naam:'Push-up',sets:[{herhalingen:'15',kg:''}]},
  {naam:'Onleesbare oefening',sets:[{herhalingen:'veel',kg:'10'}]}]}}),VANDAAG);
 assert.equal(kracht.acties.length,1);
 const kaart=kracht.acties[0];
 assert.equal(kaart.deel,'training');assert.equal(kaart.naam,'Push dag');assert.equal(kaart.duur,62);assert.equal('afstand' in kaart,false);
 assert.deepEqual(kaart.oefeningen,[{naam:'Bench Press (Barbell)',sets:[{reps:8,kg:80},{reps:7,kg:80}]},{naam:'Push-up',sets:[{reps:15,kg:null}]}],'geen kg op het scherm is niet hetzelfde als 0 kg');
 assert.equal(kaart.onleesbaar,'Bench Press (Barbell), Onleesbare oefening (cijfers niet volledig te lezen).');
 assert.equal(geldigeOvername(kaart),true);
 const loop=schermVoorstellen(leegScherm({app:'Strava',datum:VANDAAG,training:{naam:'Ochtendloop',duur_min:'31.5',afstand_km:'5.2',oefeningen:[]}}),VANDAAG).acties[0];
 assert.deepEqual({naam:loop.naam,duur:loop.duur,afstand:loop.afstand,oefeningen:loop.oefeningen},{naam:'Ochtendloop',duur:31.5,afstand:5.2,oefeningen:[]});
 // Alleen een afstand is geen training die de app kan bewaren.
 const alleenKm=schermVoorstellen(leegScherm({training:{naam:'Wandeling',duur_min:'',afstand_km:'3.1',oefeningen:[]}}),VANDAAG);
 assert.deepEqual(alleenKm.acties,[]);assert.deepEqual(alleenKm.overig,['Wandeling: 3.1 km']);
});

test('wat naar het logboek gaat: de vorm van de app, bij de gekozen dag, zonder ingevulde gaten',()=>{
 const gebruiker='11111111-2222-4333-8444-555555555555',ids=['a','b','c','d'];
 const voeding={...schermVoorstellen(VOEDINGSAPP,VANDAAG).acties[0],ids};
 assert.equal(kiestMaaltijd(voeding),false);
 const rijen=overnameRijen(voeding,{gebruiker});
 assert.deepEqual(rijen.map(r=>[r.tabel,r.rij.log_date,r.rij.data.maaltijd,r.rij.request_id,r.rij.data.items.length]),[['nutrition_logs',GISTEREN,'ontbijt','a',2],['nutrition_logs',GISTEREN,'lunch','b',1]]);
 assert.deepEqual(rijen[0].rij.data.items[0],{name:'Havermout',grams:60,portie:'60 g',kcal:228,eiwit:8.1,kh:38,vet:4.2,vezels:6,source:'scherm',confidence:'high',edited:false});
 assert.deepEqual(rijen[1].rij.data.items[0],{name:'Kip met rijst',portie:'1 portie',kcal:540,eiwit:42,source:'scherm',confidence:'high',edited:false});
 assert.equal(rijen[0].rij.data.bron,'schermafbeelding');assert.equal(rijen[0].rij.data.bron_app,'MyFitnessPal');assert.equal(rijen[0].rij.data.remember,false);assert.equal(rijen[0].rij.data.name,'Havermout en 1 meer');
 // Zonder dag of zonder maaltijd gaat er niets weg.
 assert.throws(()=>overnameRijen({...voeding,datum:''},{gebruiker}),/Kies eerst de dag/);
 const zonderMaaltijd={...voeding,items:voeding.items.map(({maaltijd,...rest})=>rest)};
 assert.equal(kiestMaaltijd(zonderMaaltijd),true);assert.equal(maaltijdGroepen(zonderMaaltijd),null);
 assert.throws(()=>overnameRijen(zonderMaaltijd,{gebruiker}),/Kies eerst bij welke maaltijd/);
 assert.deepEqual(overnameRijen({...zonderMaaltijd,maaltijd:'snack'},{gebruiker}).map(r=>[r.rij.data.maaltijd,r.rij.request_id,r.rij.data.items.length]),[['snack','d',3]]);

 // De check-in: alleen de velden van het voorstel worden gezet, als tekst zoals het formulier; de rest blijft staan.
 const dag={soort:'overname',deel:'dag',datum:GISTEREN,waarden:{gewicht:82.4,stappen:8532,slaap:452},stand:'open'};
 const bestaand={type:'daglog',datum:GISTEREN,gewicht:'82.9',stappen:'8532',energie:'7',notities:'Goed geslapen'};
 assert.deepEqual(overnameRijen(dag,{gebruiker,bestaand}),[{tabel:'daily_logs',rij:{user_id:gebruiker,log_date:GISTEREN,data:{type:'daglog',datum:GISTEREN,gewicht:'82.4',stappen:'8532',energie:'7',notities:'Goed geslapen',slaap:'7u32'}}}]);
 assert.deepEqual(overschrijft(dag,bestaand),[{sleutel:'gewicht',was:'82.9'}],'alleen wat er anders staat');
 assert.deepEqual(overschrijft(dag,null),[]);assert.deepEqual(overschrijft(dag,{gewicht:'',stappen:null}),[]);
 const meting={soort:'overname',deel:'meting',datum:GISTEREN,waarden:{weight:82.4,fat_pct:18.2},stand:'open'};
 assert.deepEqual(overnameRijen(meting,{gebruiker,bestaand:{type:'tanita',datum:GISTEREN,water_pct:55}})[0],{tabel:'body_metrics',rij:{user_id:gebruiker,log_date:GISTEREN,data:{type:'tanita',datum:GISTEREN,water_pct:55,weight:82.4,fat_pct:18.2}}});

 // Een training: een oefening krijgt haar id alleen bij een exacte naam uit de oefenlijst.
 const catalogus=[{id:'ex_001',name_nl:'Bench Press (Barbell)',name_en:'Barbell Bench Press'}];
 assert.equal(zoekOefening('barbell bench press',catalogus).id,'ex_001');assert.equal(zoekOefening('Bench',catalogus),null);
 const training={soort:'overname',deel:'training',app:'Hevy',datum:GISTEREN,naam:'Push dag',duur:62,oefeningen:[{naam:'Bench Press (Barbell)',sets:[{reps:8,kg:80}]},{naam:'Push-up',sets:[{reps:15}]}],stand:'open',ids:['x']};
 const [log]=overnameRijen(training,{gebruiker,catalogus});
 assert.equal(log.tabel,'workout_logs');assert.equal(log.rij.request_id,'x');assert.equal(log.rij.log_date,GISTEREN);
 assert.deepEqual({...log.rij.data,sets:log.rij.data.sets.map(s=>[s.exercise_id,s.exercise_name,s.set_num,s.reps,s.weight_kg])},{datum:GISTEREN,program_id:'',workout_id:'',workout_name:'Push dag',bron:'schermafbeelding',bron_app:'Hevy',duration_min:62,sets:[['ex_001','Bench Press (Barbell)',1,8,80],['','Push-up',1,15,null]]},'de app vult nooit zelf 0 kg in');
 const [loop]=overnameRijen({soort:'overname',deel:'training',datum:VANDAAG,naam:'Ochtendloop',duur:31.5,afstand:5.2,oefeningen:[],stand:'open',ids:['y']},{gebruiker});
 assert.deepEqual(loop.rij.data.sets.map(s=>[s.exercise_name,s.duration_min,s.distance_km]),[['Ochtendloop',31.5,5.2]]);
});

// Nr. 1 van de werklijst (22/12/2026): een set zonder gewicht wordt niet stil 0 kg. Vroeger las de app "geen kg op het
// scherm" als lichaamsgewicht en bewaarde ze 0; nu blijft het "ontbreekt", zodat een scherm ernaar kan vragen.
test('een set zonder kg op het scherm blijft herkenbaar, en de klant kan het gewicht invullen of leeg laten',()=>{
 const scherm=leegScherm({app:'Hevy',datum:GISTEREN,training:{naam:'Push dag',duur_min:'',afstand_km:'',oefeningen:[
  {naam:'Bench Press',sets:[{herhalingen:'8',kg:'80'},{herhalingen:'8',kg:''},{herhalingen:'6',kg:''}]},{naam:'Push-up',sets:[{herhalingen:'15',kg:''},{herhalingen:'12',kg:'0'}]},{naam:'Squat',sets:[{herhalingen:'5',kg:'100'}]}]}});
 const kaart=schermVoorstellen(scherm,VANDAAG).acties[0],[bench,push,squat]=kaart.oefeningen;
 assert.deepEqual(kaart.oefeningen.map(setsZonderKg),[[1,2],[0],[]]);
 assert.match(schermTekst(scherm,VANDAAG),/Bench Press 8x80 kg, 8x zonder kg op het scherm, 6x zonder kg op het scherm; Push-up 15x zonder kg op het scherm, 12x0 kg/,'de assistent hoort dat het er niet staat');
 // Leeg gelaten: "niet gekend" gaat naar het logboek, en de regels van het logboek aanvaarden dat.
 const gewichten=()=>overnameRijen({...kaart,ids:['x']},{gebruiker:'11111111-2222-4333-8444-555555555555'})[0].rij.data;
 assert.deepEqual(gewichten().sets.map(s=>s.weight_kg),[80,null,null,null,0,100]);assert.doesNotThrow(()=>controleerLog('workout_logs',gewichten()));
 // Ingevuld: enkel de sets waar het ontbrak veranderen. Nog eens typen past dezelfde sets aan.
 zetKg(bench,8);zetKg(bench,82.5);zetKg(push,0);
 assert.deepEqual(bench.sets,[{reps:8,kg:80},{reps:8,kg:82.5},{reps:6,kg:82.5}]);assert.deepEqual(setsZonderKg(bench),[1,2]);
 assert.deepEqual(gewichten().sets.map(s=>s.weight_kg),[80,82.5,82.5,0,0,100]);assert.equal(geldigeOvername(kaart),true);
 // Weer leeggemaakt is weer niet gekend.
 zetKg(bench,null);assert.deepEqual(gewichten().sets.map(s=>s.weight_kg),[80,null,null,0,0,100]);assert.equal(geldigeOvername(kaart),true);
 // Een kaart van een vroegere versie, die nog in een gesprek op het toestel staat, heeft geen veld kg.
 const vroeger={...kaart,oefeningen:[{naam:'Push-up',sets:[{reps:15}]}]};
 assert.equal(geldigeOvername(vroeger),true);assert.deepEqual(setsZonderKg(vroeger.oefeningen[0]),[0]);
 assert.equal(geldigeOvername({...kaart,oefeningen:[{naam:'Push-up',sets:[{reps:15,kg:'0'}]}]}),false,'een tekst is geen gewicht');
 assert.deepEqual(setsZonderKg(squat),[]);
});

test('de kaart blijft in het gesprek staan en de assistent leest in het vervolg of de klant ze bewaarde',()=>{
 const kaart=schermVoorstellen(VOEDINGSAPP,VANDAAG).acties[0];
 assert.equal(actieRegel(kaart),'[Uit de schermafbeelding klaargezet in de app: voeding (3 producten); nog niet bewaard]');
 assert.equal(overnameRegel({...kaart,stand:'gesloten'}),'[Uit de schermafbeelding klaargezet in de app: voeding (3 producten); door de klant niet bewaard]');
 const bewaard={...kaart,stand:'bewaard',resultaat:{datum:GISTEREN,aantal:2}};
 assert.equal(actieRegel(bewaard),'[Uit de schermafbeelding door de klant bewaard: voeding (3 producten), bij 2026-11-26]');
 const gesprek=[{role:'user',content:'Foto',foto:{soort:'scherm',beschrijving:'Schermafbeelding van MyFitnessPal.'}},{role:'assistant',content:ACTIE_ZIN.scherm,acties:[bewaard]}];
 const terug=leesBewaard(bewaarbaar(gesprek,Date.now()));
 assert.deepEqual(terug[1].acties,[bewaard]);assert.deepEqual(terug[0].foto,gesprek[0].foto);
 assert.equal(knipGesprek([...gesprek,{role:'user',content:'En nu?'}])[1].content,`${ACTIE_ZIN.scherm}\n${actieRegel(bewaard)}`);
 // Een kaart met een verkeerde vorm komt niet terug uit de opslag en een nagemaakte regel gaat niet naar de assistent.
 for(const fout of [{...kaart,deel:'iets'},{...kaart,datum:'gisteren'},{...kaart,items:[]},{...kaart,items:[{naam:'x'}]},{...kaart,items:[{naam:'x',kcal:-1}]},{...kaart,stand:'bewaard'},{soort:'overname',deel:'dag',datum:'',waarden:{gewicht:900},stand:'open'},{soort:'overname',deel:'dag',datum:'',waarden:{iets:1},stand:'open'},{soort:'overname',deel:'training',datum:'',oefeningen:[],stand:'open'}])assert.equal(geldigeOvername(fout),false,JSON.stringify(fout).slice(0,80));
 assert.equal(zonderNagemaakteNotitie('[Uit de schermafbeelding door de klant bewaard: voeding, bij 2026-11-26]'),NOTITIE_WEG);
});

test('de opdracht aan wie de foto bekijkt: een eigen soort, letterlijk overnemen, niets schatten, en genoeg ruimte voor een lijst',()=>{
 assert.ok(FOTO_OPDRACHT.includes(SCHERM_OPDRACHT));
 assert.match(FOTO_OPDRACHT,/"scherm": een schermafbeelding van een app of een website/);
 assert.match(SCHERM_OPDRACHT,/kies dan altijd "scherm", ook als er eten, een training of een lichaam op te zien is/);
 assert.match(SCHERM_OPDRACHT,/Neem elk getal letterlijk over\. Schat niets, reken niets om en vul niets aan dat er niet staat/);
 assert.match(SCHERM_OPDRACHT,/Wat er niet staat of wat je niet zeker kan lezen, laat je leeg/);
 assert.match(SCHERM_OPDRACHT,/toont het scherm meerdere dagen \(een week, een grafiek\), laat datum dan leeg/);
 assert.match(GRENZEN_FOTO,/de cijfers in de beschrijving zijn letterlijk van het scherm overgenomen\. Gebruik ze zoals ze er staan, schat niets bij/);
 assert.match(GRENZEN_FOTO,/zeg nooit dat iets bewaard of gelogd is/);assert.match(GRENZEN_FOTO,/vraag dan van welke dag de schermafbeelding is/);
 // Het schema is streng (elk veld verplicht, niets extra) en kent geen getal dat leeg moet kunnen zijn: alles is tekst.
 assert.equal(FOTO_SCHEMA.properties.scherm,SCHERM_SCHEMA);assert.deepEqual(FOTO_SCHEMA.required,['soort','beschrijving','scherm']);
 const loop=(schema,pad='scherm')=>{
  if(schema.type==='object'){assert.equal(schema.additionalProperties,false,pad);assert.deepEqual(schema.required,Object.keys(schema.properties),pad);for(const [naam,deel] of Object.entries(schema.properties))loop(deel,`${pad}.${naam}`);}
  else if(schema.type==='array')loop(schema.items,`${pad}[]`);
  else assert.equal(schema.type,'string',pad);
 };
 loop(SCHERM_SCHEMA);
 // Tot 27/11 was het antwoord begrensd op 400 tokens en 500 tekens: te weinig voor een lijst producten.
 assert.ok(FOTO_UITVOER>=2000);assert.ok(FOTO_GRENZEN.schermTekens>=1000);
 assert.equal(leesFotoInfo({soort:'scherm',beschrijving:'x'.repeat(2000)}).beschrijving.length,FOTO_GRENZEN.schermTekens);
 assert.equal(leesFotoInfo({soort:'voeding',beschrijving:'x'.repeat(2000)}).beschrijving.length,FOTO_GRENZEN.beschrijvingTekens);
});

// --- de serverroute ------------------------------------------------------------------------------------------------
const USER={id:'11111111-2222-4333-8444-555555555555'},FOTO=`data:image/jpeg;base64,${'A'.repeat(400)}`;
const clients=({role='client'}={})=>async()=>({
 auth:{getUser:async()=>({data:{user:USER},error:null})},
 rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:false},error:null},
 from:tabel=>tabel==='consents'?{select:()=>({eq:async()=>({data:ALLE_AI_JA,error:null})})}:{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:USER.id,role,voornaam:'Test'},error:null})})})},
});
async function stuur(handler,body){
 const req=Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]),{method:'POST',url:'/api/v2/vraag/chat',headers:{'content-type':'application/json',authorization:'Bearer goed'}});
 const res={status:0,body:null,writeHead(status){this.status=status;},setHeader(){},end(tekst){this.body=JSON.parse(tekst);}};
 await handler(req,res);return res;
}
function diensten(gezien,antwoord={content:'Je zat gisteren aan 883 kcal en 58,6 g eiwit met wat er op het scherm staat.'}){
 const beeld=[],chat=[];
 const f=async(url,opties)=>{
  const body=JSON.parse(opties.body);
  if(String(url).includes('api.openai.com')){beeld.push(body);return {ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(gezien)}]}]})};}
  chat.push(body);
  return {ok:true,status:200,json:async()=>({choices:[{finish_reason:antwoord.tool_calls?'tool_calls':'stop',message:{role:'assistant',content:null,...antwoord}}]})};
 };
 return Object.assign(f,{beeld,chat});
}
const NU=Date.parse('2026-11-27T10:00:00Z');
const maak=(net,klant={})=>createVraagHandler({userClientForToken:clients(klant),apiKey:'sk-chat',beeldSleutel:'sk-beeld',fetchImpl:net,now:()=>NU});
const GEZIEN={soort:'scherm',beschrijving:'Het dagboek van een voedingsapp met vier producten.',scherm:VOEDINGSAPP};

test('een schermafbeelding zonder vraag: de kaarten zijn het antwoord, zonder de assistent, en de server bewaart niets',async()=>{
 const net=diensten(GEZIEN);
 const res=await stuur(maak(net),{messages:[{role:'user',content:'Foto'}],foto:FOTO});
 assert.equal(res.status,200);
 assert.equal(net.chat.length,0,'geen vraag aan de assistent');assert.equal(net.beeld.length,1);
 assert.equal(res.body.data.antwoord,ACTIE_ZIN.scherm);
 assert.deepEqual(res.body.data.acties,schermVoorstellen(VOEDINGSAPP,VANDAAG).acties);
 // Terug naar de app gaat de tekst met de gegevens, niet wat het model ruw teruggaf.
 assert.deepEqual(Object.keys(res.body.data.foto),['soort','beschrijving']);assert.equal(res.body.data.foto.soort,'scherm');
 assert.equal(res.body.data.foto.beschrijving,schermTekst(VOEDINGSAPP,VANDAAG));
 assert.match(res.body.data.foto.beschrijving,/^Schermafbeelding van MyFitnessPal\. Dag van de gegevens: 2026-11-26 \(op het scherm: Gisteren\)\. Voeding: Havermout \(60 g\): 228 kcal, eiwit 8,1 g, koolhydraten 38 g, vet 4,2 g, vezels 6 g; /);
 assert.match(res.body.data.foto.beschrijving,/Kip met rijst \(1 portie\): 540 kcal, eiwit 42 g\. Niet leesbaar: Proteïnereep \(cijfers niet volledig te lezen\)\.$/);
 // Naar wie de foto bekijkt: de datum van vandaag, het strenge schema en ruimte voor een lijst.
 const b=net.beeld[0];
 assert.equal(b.input[0].content[0].text,'Vandaag is het vrijdag 2026-11-27.');assert.equal(b.instructions,FOTO_OPDRACHT);
 assert.equal(b.max_output_tokens,FOTO_UITVOER);assert.deepEqual(b.text.format.schema,JSON.parse(JSON.stringify(FOTO_SCHEMA)));
 assert.deepEqual(naarClaudeResponses(b).output_config.format.schema,b.text.format.schema,'het schema gaat ongewijzigd naar Claude');
});

test('zonder dag op het scherm vraagt het MDK’tje de dag; een coach die de chat nakijkt krijgt geen kaart',async()=>{
 const zonderDag={...GEZIEN,scherm:{...VOEDINGSAPP,datum:'',datum_tekst:''}};
 const res=await stuur(maak(diensten(zonderDag)),{messages:[{role:'user',content:'Foto'}],foto:FOTO});
 assert.equal(res.body.data.antwoord,ACTIE_ZIN.schermDag);assert.equal(res.body.data.acties[0].datum,'');
 assert.match(res.body.data.foto.beschrijving,/Op het scherm staat geen duidelijke dag\./);
 const net=diensten(GEZIEN);
 const coach=await stuur(maak(net,{role:'coach'}),{messages:[{role:'user',content:'Foto'}],foto:FOTO});
 assert.equal(coach.status,200);assert.equal('acties' in coach.body.data,false);assert.equal(net.chat.length,1,'de coach krijgt een gewoon antwoord op basis van de gegevens');
 // Een schermafbeelding waar niets op staat dat de app kan bewaren: geen kaart, de assistent antwoordt met wat er wel staat.
 const leeg=diensten({soort:'scherm',beschrijving:'Een grafiek van de hartslag over een week.',scherm:leegScherm({app:'Garmin',metingen:[meting('anders','48','ml/kg/min','VO2max')]})});
 const zonder=await stuur(maak(leeg),{messages:[{role:'user',content:'Foto'}],foto:FOTO});
 assert.equal('acties' in zonder.body.data,false);assert.equal(leeg.chat.length,1);
 assert.match(leeg.chat[0].messages.at(-1).content,/Schermafbeelding van Garmin\. Op het scherm staat geen duidelijke dag\. Ook op het scherm: VO2max: 48 ml\/kg\/min\./);
});

test('een schermafbeelding met een vraag: de assistent krijgt de cijfers in woorden en de regels erbij, en de kaart komt mee',async()=>{
 const net=diensten(GEZIEN,{content:null,tool_calls:[{id:'1',type:'function',function:{name:'log_voeding',arguments:JSON.stringify({beschrijving:'havermout met melk'})}}]});
 const res=await stuur(maak(net),{messages:[{role:'user',content:'Hoeveel eiwit at ik gisteren?'}],foto:FOTO});
 assert.equal(res.status,200);assert.equal(net.chat.length,1);
 const naarModel=net.chat[0].messages;
 assert.equal(naarModel.at(-1).content,`Hoeveel eiwit at ik gisteren?\n${fotoNotitie(schermTekst(VOEDINGSAPP,VANDAAG))}`);
 assert.ok(naarModel[0].content.includes(GRENZEN_FOTO));
 assert.equal(JSON.stringify(net.chat[0]).includes('base64'),false,'de foto gaat niet naar de assistent');
 // De assistent wilde de voeding ook nog klaarzetten: dat hoeft niet, ze staat al op de kaart van de schermafbeelding.
 assert.deepEqual(res.body.data.acties,schermVoorstellen(VOEDINGSAPP,VANDAAG).acties);
 assert.equal(res.body.data.antwoord,ACTIE_ZIN.scherm);
 // De vraag met de regel over de schermafbeelding blijft een geldig verzoek in het vervolg van het gesprek.
 const vervolg=knipGesprek([{role:'user',content:'Hoeveel eiwit at ik gisteren?',foto:res.body.data.foto},{role:'assistant',content:'x',acties:res.body.data.acties},{role:'user',content:'En vezels?'}]);
 assert.equal(geldigGesprek(vervolg).ok,true);assert.match(vervolg[0].content,/Schermafbeelding van MyFitnessPal/);
});

test('wie de foto bekijkt geeft de gegevens van het scherm alleen terug bij een schermafbeelding',async()=>{
 const nep=gezien=>async()=>({ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(gezien)}]}]})});
 const scherm=await bekijkFoto({foto:FOTO,vandaag:VANDAAG,apiKey:'x',fetchImpl:nep(GEZIEN)});
 assert.deepEqual(scherm.scherm,VOEDINGSAPP);assert.equal(scherm.soort,'scherm');
 const bord=await bekijkFoto({foto:FOTO,vandaag:VANDAAG,apiKey:'x',fetchImpl:nep({soort:'voeding',beschrijving:'Een bord pasta.',scherm:VOEDINGSAPP})});
 assert.deepEqual(bord,{soort:'voeding',beschrijving:'Een bord pasta.'});
});

test('de chatpagina: geen knoppen meer boven de chat; de twee acties staan als suggestie in het lege invoerveld',()=>{
 const pagina=lees('assets/features/client/vraag.js'),stijl=lees('assets/features/client/vraag.css');
 assert.doesNotMatch(pagina,/vraag-snel/);assert.doesNotMatch(stijl,/vraag-snel/);
 assert.match(pagina,/const vak=el\('div','vraag-veld'\),tips=el\('div','vraag-tips'\)/);
 assert.match(pagina,/vak\.append\(veld,tips\);\n form\.append\(fotoKnop,vak,stuur\)/,'de suggesties zitten in het invoerveld zelf');
 // Eén zin op de plaats van de voorbeeldtekst: "Typ je vraag hier, log eten of sport"; alleen "log eten" en "sport" zijn een tik.
 assert.match(pagina,/keuzes\.append\(tipKnop\('voeding',t\('log eten'\),t\('Eten loggen'\)\),el\('span','vraag-tip-of',t\('of'\)\),tipKnop\('training',t\('sport'\),t\('Training starten'\)\)\);\n tips\.append\(el\('span','vraag-tip-tekst',t\('Typ je vraag hier,'\)\),keuzes\);/);
 // Ze verdwijnen zodra de klant typt, een foto klaarzet of in dit gesprek al iets vroeg, en nemen de focus niet over.
 // De zin staat op de plaats van de voorbeeldtekst; die komt terug zodra de suggesties weg zijn.
 assert.match(pagina,/const voorbeeld=weg\?t\('Typ je vraag hier'\):'';/);assert.match(stijl,/\.vraag-tips\{[^}]*pointer-events:none/);
 assert.match(pagina,/const weg=!isKlant\|\|!beschikbaar\|\|bezig\|\|paneelOpen\|\|Boolean\(bijlage\)\|\|veld\.value!==''\|\|berichten\.some\(b=>b\.role==='user'\);/);
 assert.match(pagina,/knop\.onmousedown=houFocus;knop\.onclick=\(\)=>snelStart\(soort\);return knop;/);
 assert.match(stijl,/\.vraag-tip\{pointer-events:auto;min-height:44px;/);
 assert.match(pagina,/actie\.soort==='overname'\?overnameKaart\(/);
 assert.equal(SCHERM_GRENZEN.producten,30);
});

test('een dagboek dat per product alleen kcal toont: wat er staat blijft letterlijk, de rest wordt geschat en zo gemerkt',()=>{
 const schat=(kcal,eiwit,kh,vet,vezels)=>({schatting:{kcal,eiwit,kh,vet,vezels}});
 const dagboek=leegScherm({app:'MyFitnessPal',datum:VANDAAG,datum_tekst:'Vandaag',voeding:[
  // Alleen kcal op het scherm: de macro's komen uit de schatting; de kcal van het scherm gaat voor op de geschatte.
  product('Havermout',{hoeveelheid:'60 g',maaltijd:'ontbijt',kcal:'228',...schat('230','8','38','4.5','6')}),
  // Alles op het scherm: de schatting wordt niet gebruikt.
  product('Halfvolle melk',{hoeveelheid:'250 ml',maaltijd:'ontbijt',kcal:'115',eiwit:'8.5',kh:'12',vet:'3.8',vezels:'0',...schat('120','9','13','4','0')}),
  // Niets leesbaar op het scherm: alles geschat.
  product('Proteïnereep',{hoeveelheid:'1 stuk',maaltijd:'snack',...schat('210','20','18','7','')}),
  // Een schatting die geen getal is, telt niet: dit product blijft onleesbaar.
  product('Soep',{maaltijd:'lunch',...schat('ongeveer 100','weinig','','','')}),
 ]});
 const {acties,onleesbaar}=schermVoorstellen(dagboek,VANDAAG),kaart=acties[0];
 assert.deepEqual(kaart.items,[
  {naam:'Havermout',hoeveelheid:'60 g',gram:60,maaltijd:'ontbijt',kcal:228,eiwit:8,kh:38,vet:4.5,vezels:6,geschat:['eiwit','kh','vet','vezels']},
  {naam:'Halfvolle melk',hoeveelheid:'250 ml',gram:250,maaltijd:'ontbijt',kcal:115,eiwit:8.5,kh:12,vet:3.8,vezels:0},
  {naam:'Proteïnereep',hoeveelheid:'1 stuk',maaltijd:'snack',kcal:210,eiwit:20,kh:18,vet:7,geschat:['kcal','eiwit','kh','vet']},
 ]);
 assert.equal(onleesbaar,'Soep (cijfers niet volledig te lezen).');
 assert.equal(heeftSchatting(kaart),true);assert.equal(heeftSchatting(schermVoorstellen(VOEDINGSAPP,VANDAAG).acties[0]),false);
 assert.equal(geldigeOvername(kaart),true);assert.equal(geldigeActie(kaart),true);
 // Een geknoeide lijst van schattingen wordt niet aanvaard.
 for(const fout of [[],['suiker'],['kh','kh'],['vezels'],'kh'])assert.equal(geldigeOvername({...kaart,items:[{...kaart.items[2],geschat:fout}]}),false,JSON.stringify(fout));
 // In het logboek: een geschat product is 'medium' en draagt de lijst van wat geschat is; een gelezen product blijft 'high'.
 const items=overnameRijen({...kaart,ids:['a','b','c','d']},{gebruiker:'11111111-2222-4333-8444-555555555555'}).flatMap(r=>r.rij.data.items);
 assert.deepEqual(items[0],{name:'Havermout',grams:60,portie:'60 g',kcal:228,eiwit:8,kh:38,vet:4.5,vezels:6,source:'scherm',confidence:'medium',geschat:['eiwit','kh','vet','vezels'],edited:false});
 assert.equal(items[1].confidence,'high');assert.equal('geschat' in items[1],false);
 // De assistent leest wat geschat is.
 const tekst=schermTekst(dagboek,VANDAAG);
 assert.match(tekst,/Havermout \(60 g\): 228 kcal, eiwit 8 g, koolhydraten 38 g, vet 4,5 g, vezels 6 g \(geschat, stond niet op het scherm: eiwit, koolhydraten, vet, vezels\)/);
 assert.doesNotMatch(tekst,/Halfvolle melk[^;]*geschat/);
 // Het schema vraagt de schatting bij elk product, en de opdracht houdt gelezen en geschat uit elkaar.
 const p=SCHERM_SCHEMA.properties.voeding.items;
 assert.ok(p.required.includes('schatting'));assert.deepEqual(p.properties.schatting.required,['kcal','eiwit','kh','vet','vezels']);
 assert.match(SCHERM_OPDRACHT,/zet daar nooit een schatting in/);
});

test('dubbel bewaren: wat al in het logboek van die dag staat, wordt herkend en met naam gemeld',()=>{
 const gebruiker='11111111-2222-4333-8444-555555555555',kaart={...schermVoorstellen(VOEDINGSAPP,VANDAAG).acties[0],ids:['a','b','c','d']};
 // Een leeg dagboek, of andere producten: niets dubbel.
 assert.deepEqual(staatAl(kaart,[]),[]);assert.deepEqual(staatAl(kaart,null),[]);
 assert.deepEqual(staatAl(kaart,[{items:[{name:'Havermout',kcal:300},{name:'Banaan',kcal:228}]}]),[],'zelfde naam met andere kcal is iets anders');
 // Wat de kaart zelf bewaarde, herkent ze daarna volledig; hoofdletters en accenten tellen niet.
 const bewaard=overnameRijen(kaart,{gebruiker}).map(r=>r.rij.data);
 assert.deepEqual(staatAl(kaart,bewaard),['Havermout','Halfvolle melk','Kip met rijst']);
 assert.deepEqual(staatAl(kaart,[null,{items:[{name:'HAVERMOUT',kcal:228}]},{items:'x'}]),['Havermout']);
 // Zonder kcal telt de naam met de hoeveelheid.
 const zonder={...kaart,items:[{naam:'Thee',hoeveelheid:'1 kop',eiwit:0}]};
 assert.deepEqual(staatAl(zonder,[{items:[{name:'Thee',portie:'1 kop',eiwit:0}]}]),['Thee']);assert.deepEqual(staatAl(zonder,[{items:[{name:'Thee',portie:'2 koppen'}]}]),[]);
 // Een training: dezelfde naam met dezelfde duur, of met evenveel sets.
 const loop={soort:'overname',deel:'training',datum:VANDAAG,stand:'open',naam:'Hardlopen',duur:42,afstand:7.5,oefeningen:[]};
 assert.deepEqual(staatAl(loop,overnameRijen({...loop,ids:['a']},{gebruiker}).map(r=>r.rij.data)),['Hardlopen']);
 assert.deepEqual(staatAl(loop,[{workout_name:'Hardlopen',duration_min:30,sets:[{}]}]),[]);
 const kracht={soort:'overname',deel:'training',datum:VANDAAG,stand:'open',naam:'Push',oefeningen:[{naam:'Bench press',sets:[{reps:8,kg:60},{reps:8,kg:60}]}]};
 assert.deepEqual(staatAl(kracht,[{workout_name:'push',sets:[{},{}]}]),['Push']);assert.deepEqual(staatAl(kracht,[{workout_name:'Push',sets:[{}]}]),[]);
 // Een check-in of een meting vervangt een waarde; daar geldt de andere controle (overschrijft).
 assert.deepEqual(staatAl({deel:'dag',waarden:{stappen:1}},[{stappen:'1'}]),[]);
 const kaartCode=lees('assets/features/client/mdktje-overname.js');
 assert.match(kaartCode,/if\(ERBIJ\[actie\.deel\]&&!zeker\)\{\n    const al=staatAl\(/);
});
