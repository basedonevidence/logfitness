import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OPZOEK_HULPMIDDEL,OPZOEK_NAAM,OPZOEK_SOORTEN,OPZOEK_GRENZEN,leesOpzoekAanroepen,geldigeZoekvraag,zoekOp,krimpOpgezocht,logboekBereik} from '../lib/server/vraag-opzoeken.mjs';

// Jouw MDK’tje zoekt op in het logboek van de klant (18/11/2026). Een nagebootste databank die doet wat de echte
// doet: filteren op gebruiker en datum, sorteren, en in pagina's teruggeven. Ze onthoudt elke vraag, zodat de
// tests kunnen nagaan dat er altijd op de eigen gebruiker gefilterd wordt.
const IK='klant-1',ANDER='klant-2',VANDAAG='2026-11-18';
function databank(tabellen,{fout=null}={}){
 const vragen=[];
 return {vragen,from(tabel){
  const v={tabel,eq:{},gte:null,lte:null,oplopend:false,limiet:null,bereik:null};vragen.push(v);
  const q={
   select:()=>q,eq:(k,w)=>{v.eq[k]=w;return q;},gte:(k,w)=>{v.gte=w;return q;},lte:(k,w)=>{v.lte=w;return q;},
   order:(k,o)=>{if(k==='log_date')v.oplopend=o?.ascending===true;return q;},limit:n=>{v.limiet=n;return q;},range:(a,b)=>{v.bereik=[a,b];return q;},
   then:(ok,nok)=>Promise.resolve().then(()=>{
    if(fout===tabel)return {data:null,error:{message:'stuk'}};
    let rijen=(tabellen[tabel]||[]).filter(r=>r.user_id===v.eq.user_id&&(!v.gte||r.log_date>=v.gte)&&(!v.lte||r.log_date<=v.lte));
    rijen=[...rijen].sort((a,b)=>v.oplopend?a.log_date.localeCompare(b.log_date):b.log_date.localeCompare(a.log_date));
    if(v.bereik)rijen=rijen.slice(v.bereik[0],v.bereik[1]+1);
    if(v.limiet!==null)rijen=rijen.slice(0,v.limiet);
    return {data:rijen.map(({log_date,data})=>({log_date,data})),error:null};
   }).then(ok,nok),
  };
  return q;
 }};
}
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const checkin=(terug,gewicht,extra={},wie=IK)=>({user_id:wie,log_date:dag(terug),data:{gewicht:String(gewicht),stappen:'8000',energie:'7',stress:'3',notities:'ok',...extra}});
const maaltijd=(terug,kcal,wie=IK)=>({user_id:wie,log_date:dag(terug),data:{items:[{kcal,eiwit:kcal/20,kh:kcal/10,vet:kcal/40}]}});
const training=(terug,sets,naam='Bovenlichaam',wie=IK)=>({user_id:wie,log_date:dag(terug),data:{workout_name:naam,sets:sets.map(([oefening,reps,kg,rpe])=>({exercise_id:'x',exercise_name:oefening,reps,weight_kg:kg,rpe}))}});

test('het hulpmiddel: één naam, vijf soorten, en geen veld om een andere gebruiker te kiezen',()=>{
 assert.equal(OPZOEK_HULPMIDDEL.type,'function');assert.equal(OPZOEK_HULPMIDDEL.function.name,OPZOEK_NAAM);assert.equal(OPZOEK_NAAM,'zoek_in_logboek');
 const p=OPZOEK_HULPMIDDEL.function.parameters;
 assert.deepEqual(Object.keys(p.properties),['soort','van','tot','oefening']);
 assert.deepEqual(p.properties.soort.enum,[...OPZOEK_SOORTEN]);assert.deepEqual([...OPZOEK_SOORTEN],['checkins','voeding','trainingen','oefening','metingen']);
 assert.deepEqual(p.required,['soort']);
 assert.doesNotMatch(JSON.stringify(OPZOEK_HULPMIDDEL),/user|gebruiker|klant_id|e-?mail/i,'niets waarmee het model een andere klant kan aanwijzen');
 // In de code: geschreven wordt er nergens, en elke vraag aan de databank filtert op de eigen gebruiker.
 const bron=readFileSync(new URL('../lib/server/vraag-opzoeken.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(bron,/\.(insert|update|upsert|delete|rpc)\(/);
 assert.equal(bron.match(/client\.from\(/g).length,bron.match(/\.eq\('user_id',userId\)/g).length,'elke lezing filtert op de gebruiker');
});

test('zoekvragen lezen: alleen dit hulpmiddel, hoogstens drie, en kapotte invoer blijft kapot',()=>{
 const call=(name,args)=>({function:{name,arguments:typeof args==='string'?args:JSON.stringify(args)}});
 assert.deepEqual(leesOpzoekAanroepen({tool_calls:[call('stel_voedingsdoelen_voor',{kcal:1}),call(OPZOEK_NAAM,{soort:'voeding'}),call(OPZOEK_NAAM,'{geen json')]}),[{soort:'voeding'},null]);
 assert.equal(leesOpzoekAanroepen({tool_calls:Array.from({length:6},()=>call(OPZOEK_NAAM,{soort:'checkins'}))}).length,OPZOEK_GRENZEN.aanroepen);
 assert.deepEqual(leesOpzoekAanroepen({function:{name:OPZOEK_NAAM}}),[]);assert.deepEqual(leesOpzoekAanroepen(null),[]);
 assert.deepEqual(leesOpzoekAanroepen({tool_calls:[{function:{name:OPZOEK_NAAM,arguments:{soort:'metingen'}}}]}),[{soort:'metingen'}]);
});

test('een zoekvraag nakijken: standaardperiode, grenzen, omgekeerde datums en onzin',()=>{
 const ok=(args,vraag)=>assert.deepEqual(geldigeZoekvraag(args,VANDAAG),{ok:true,vraag},JSON.stringify(args));
 ok({soort:'checkins'},{soort:'checkins',van:dag(89),tot:VANDAAG});
 ok({soort:'voeding',van:'2026-06-01',tot:'2026-06-30'},{soort:'voeding',van:'2026-06-01',tot:'2026-06-30'});
 ok({soort:'trainingen',van:'2026-06-30',tot:'2026-06-01'},{soort:'trainingen',van:'2026-06-01',tot:'2026-06-30'});
 // Metingen zonder begindatum: alles, want "mijn laatste meting" is zelden van de voorbije 90 dagen.
 ok({soort:'metingen',tot:'2030-01-01'},{soort:'metingen',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG});
 ok({soort:'metingen'},{soort:'metingen',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG});
 ok({soort:'metingen',van:dag(30)},{soort:'metingen',van:dag(30),tot:VANDAAG});
 ok({soort:'checkins',van:'2030-01-01',tot:'2031-01-01'},{soort:'checkins',van:VANDAAG,tot:VANDAAG});
 // Uitdrukkelijk verder terug gevraagd dan de grens: bijgestuurd, en de zoekvraag onthoudt dat.
 ok({soort:'checkins',van:'2001-01-01'},{soort:'checkins',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG,begrensd:true});
 ok({soort:'checkins',van:'2001-01-01',tot:'2002-01-01'},{soort:'checkins',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:dag(OPZOEK_GRENZEN.maxDagen-1),begrensd:true});
 ok({soort:'metingen',van:'2021-01-01',tot:'2021-01-31'},{soort:'metingen',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:dag(OPZOEK_GRENZEN.maxDagen-1),begrensd:true});
 // Precies op de grens of zonder begindatum is niet begrensd: het model vroeg dan niet verder terug.
 ok({soort:'checkins',van:dag(OPZOEK_GRENZEN.maxDagen-1)},{soort:'checkins',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG});
 ok({soort:'checkins',van:'',tot:null},{soort:'checkins',van:dag(89),tot:VANDAAG});
 // Een oefening: de hele geschiedenis als er geen periode bij staat, en een naam is verplicht.
 ok({soort:'oefening',oefening:'  Back   Squat '},{soort:'oefening',van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG,oefening:'Back Squat'});
 assert.equal(geldigeZoekvraag({soort:'oefening',oefening:'x'.repeat(200)},VANDAAG).vraag.oefening.length,80);
 for(const args of [{soort:'oefening'},{soort:'oefening',oefening:' s '}])assert.deepEqual(geldigeZoekvraag(args,VANDAAG),{ok:false,fout:'Geef de naam van de oefening.'});
 for(const args of [null,[],'checkins',{},{soort:'feedback'},{soort:'profiles'},{soort:'checkins',van:'18/11/2026'},{soort:'checkins',tot:'2026-02-30'},{soort:'checkins',van:20260101}])assert.equal(geldigeZoekvraag(args,VANDAAG).ok,false,JSON.stringify(args));
 assert.equal(geldigeZoekvraag({soort:'checkins'},'gisteren').ok,false);
});

test('check-ins: per dag bij een korte periode, per week bij een langere, per maand bij een heel lange; alleen van de klant zelf',async()=>{
 const daily_logs=[...Array.from({length:200},(_,i)=>checkin(i,80-i*0.05)),checkin(3,120,{notities:'van iemand anders'},ANDER),checkin(40,121,{},ANDER)];
 const db=databank({daily_logs});
 const kort=await zoekOp(db,IK,{soort:'checkins',van:dag(9),tot:VANDAAG},VANDAAG);
 assert.deepEqual(kort.periode,{van:dag(9),tot:VANDAAG,dagen:10});
 assert.equal(kort.per,'dag');assert.equal(kort.dagen_gelogd,10);assert.equal(kort.dagen.length,10);
 assert.deepEqual(kort.dagen[0],{datum:VANDAAG,gewicht_kg:80,stappen:8000,energie:7,stress:3,notities:'ok'});
 const week=await zoekOp(db,IK,{soort:'checkins',van:dag(89)},VANDAAG);
 assert.equal(week.per,'week');assert.equal(week.dagen_gelogd,90);assert.ok(week.weken.length>=13&&week.weken.length<=14);
 assert.deepEqual(Object.keys(week.weken[0]),['week_van','dagen_gelogd','gewicht_kg','stappen','energie','stress']);
 assert.equal(week.weken[0].week_van,'2026-11-16','de maandag van de week van vandaag');assert.equal(week.weken[0].dagen_gelogd,3);
 assert.equal(week.weken[1].dagen_gelogd,7);assert.equal(week.weken[1].stappen,8000);
 assert.ok(week.weken.every(w=>w.gewicht_kg<81),'de 120 kg van de andere klant zit er niet in');
 assert.doesNotMatch(JSON.stringify(week),/notities|iemand anders/,'in een samenvatting staan geen vrije notities');
 // Een heel lange periode: per maand.
 const lang=databank({daily_logs:Array.from({length:500},(_,i)=>checkin(i,80))});
 const maand=await zoekOp(lang,IK,{soort:'checkins',van:dag(499)},VANDAAG);
 assert.equal(maand.per,'maand');assert.equal(maand.dagen_gelogd,500);assert.equal(maand.maanden[0].maand,'2026-11');assert.equal(maand.maanden[0].dagen_gelogd,18);
 // Elke vraag aan de databank ging over de klant zelf en bleef binnen de gevraagde datums.
 for(const v of [...db.vragen,...lang.vragen]){assert.equal(v.eq.user_id,IK);assert.equal(v.tabel,'daily_logs');assert.ok(v.gte&&v.lte&&v.lte<=VANDAAG);}
});

test('voeding: totalen per dag, en per week het gemiddelde van de gelogde dagen',async()=>{
 const nutrition_logs=[maaltijd(0,800),maaltijd(0,1200),maaltijd(1,1800),...Array.from({length:60},(_,i)=>maaltijd(i+2,2000)),maaltijd(1,9000,ANDER)];
 const db=databank({nutrition_logs});
 const kort=await zoekOp(db,IK,{soort:'voeding',van:dag(1)},VANDAAG);
 assert.equal(kort.per,'dag');assert.deepEqual(kort.dagen.map(d=>[d.datum,d.kcal,d.items]),[[VANDAAG,2000,2],[dag(1),1800,1]]);
 const lang=await zoekOp(db,IK,{soort:'voeding'},VANDAAG);
 assert.equal(lang.per,'week');assert.equal(lang.dagen_gelogd,62);
 assert.deepEqual(lang.weken[1],{week_van:'2026-11-09',dagen_gelogd:7,kcal_per_gelogde_dag:2000,eiwit_g:100,kh_g:200,vet_g:50,vezels_g:0});
 assert.ok(lang.weken.every(w=>w.kcal_per_gelogde_dag<=2000));
});

test('trainingen: met alle sets als het er weinig zijn, daarna korte regels, daarna per week',async()=>{
 const reeks=n=>Array.from({length:n},(_,i)=>training(i*2,[['Bench Press',8,60+i,8],['Row',10,50,7]]));
 const weinig=await zoekOp(databank({workout_logs:reeks(5)}),IK,{soort:'trainingen',van:dag(60)},VANDAAG);
 assert.equal(weinig.per,'training met sets');assert.equal(weinig.aantal_trainingen,5);
 assert.deepEqual(weinig.trainingen[0],{datum:VANDAAG,workout:'Bovenlichaam',oefeningen:[{naam:'Bench Press',sets:'60 kg x 8 (RPE 8)'},{naam:'Row',sets:'50 kg x 10 (RPE 7)'}]});
 const meer=await zoekOp(databank({workout_logs:reeks(30)}),IK,{soort:'trainingen',van:dag(80)},VANDAAG);
 assert.equal(meer.per,'training');assert.deepEqual(meer.trainingen[0],{datum:VANDAAG,workout:'Bovenlichaam',sets:2,oefeningen:['Bench Press','Row']});
 const veel=await zoekOp(databank({workout_logs:reeks(100)}),IK,{soort:'trainingen',van:dag(300)},VANDAAG);
 assert.equal(veel.per,'week');assert.equal(veel.aantal_trainingen,100);
 assert.deepEqual(veel.weken[1],{week_van:'2026-11-09',trainingen:3,sets:6,workouts:['Bovenlichaam']},'om de twee dagen: 10, 12 en 14 november');
});

test('één oefening: elke sessie met haar sets, de zwaarste set ooit, ook op een deel van de naam',async()=>{
 const workout_logs=[
  training(200,[['Back Squat',5,80,7],['Back Squat',5,80,8],['Leg Press',10,120,7]]),
  training(100,[['Back Squat',5,90,8],['Front Squat',6,60,7]]),
  training(10,[['Back Squat',3,95,9],['Back Squat',5,95,9],['Row',10,50,7]]),
  training(5,[['Squat (heavy)',1,200,10]],'Benen',ANDER),
 ];
 const db=databank({workout_logs});
 const uit=await zoekOp(db,IK,{soort:'oefening',oefening:'back squat'},VANDAAG);
 assert.deepEqual(uit,{soort:'oefening',periode:{van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG,dagen:OPZOEK_GRENZEN.maxDagen},gezocht:'back squat',gevonden_als:['Back Squat'],aantal_sessies:3,eerste_keer:dag(200),laatste_keer:dag(10),zwaarste_set:`95 kg x 5 op ${dag(10)}`,
  sessies:[{datum:dag(10),sets:'95 kg x 3 (RPE 9), 95 kg x 5 (RPE 9)'},{datum:dag(100),sets:'90 kg x 5 (RPE 8)'},{datum:dag(200),sets:'80 kg x 5 (RPE 7), 80 kg x 5 (RPE 8)'}]});
 // Een deel van de naam vindt beide soorten squat, maar niet die van een andere klant.
 const deel=await zoekOp(db,IK,{soort:'oefening',oefening:'SQUAT'},VANDAAG);
 assert.deepEqual(deel.gevonden_als.sort(),['Back Squat','Front Squat']);assert.doesNotMatch(JSON.stringify(deel),/200 kg|heavy/);
 // Niets gevonden: de namen die wel in het logboek staan, de meest gelogde eerst.
 const niets=await zoekOp(db,IK,{soort:'oefening',oefening:'deadlift'},VANDAAG);
 assert.equal(niets.aantal_sessies,0);assert.equal(niets.oefeningen_in_het_logboek[0],'Back Squat','de meest gelogde eerst');assert.deepEqual([...niets.oefeningen_in_het_logboek].sort(),['Back Squat','Front Squat','Leg Press','Row']);
 // Meer dan veertig sessies: de recentste veertig, en dat staat erbij.
 const veel=await zoekOp(databank({workout_logs:Array.from({length:50},(_,i)=>training(i*3,[['Row',10,40+i,7]]))}),IK,{soort:'oefening',oefening:'row'},VANDAAG);
 assert.equal(veel.aantal_sessies,50);assert.equal(veel.sessies.length,40);assert.equal(veel.getoond,'de 40 recentste sessies');assert.equal(veel.zwaarste_set,`89 kg x 10 op ${dag(147)}`);
});

test('metingen, een lege periode, een fout in de databank en een logboek dat groter is dan één pagina',async()=>{
 const body_metrics=[{user_id:IK,log_date:dag(1),data:{gewicht_kg:78,fat_pct:18.5,muscle_kg:60.2}},{user_id:IK,log_date:dag(30),data:{tanitaGewicht:'79,4',tanitaVet:'19'}},{user_id:IK,log_date:dag(40),data:{notitie:'leeg'}},{user_id:ANDER,log_date:dag(2),data:{gewicht_kg:120}}];
 const db=databank({body_metrics});
 assert.deepEqual(await zoekOp(db,IK,{soort:'metingen'},VANDAAG),{soort:'metingen',periode:{van:dag(OPZOEK_GRENZEN.maxDagen-1),tot:VANDAAG,dagen:OPZOEK_GRENZEN.maxDagen},aantal_metingen:2,metingen:[{datum:dag(1),gewicht_kg:78,vet_pct:18.5,spiermassa_kg:60.2},{datum:dag(30),gewicht_kg:79.4,vet_pct:19}]});
 // Een oude meting van meer dan 90 dagen geleden komt nu ook terug bij "mijn laatste meting".
 const oud=databank({body_metrics:[{user_id:IK,log_date:dag(400),data:{gewicht_kg:82,fat_pct:21}}]});
 assert.deepEqual((await zoekOp(oud,IK,{soort:'metingen'},VANDAAG)).metingen,[{datum:dag(400),gewicht_kg:82,vet_pct:21}]);
 // Verder terug gevraagd dan de grens: het resultaat zegt zelf dat dat niet kan, ook als het lezen mislukt.
 const voorbij=await zoekOp(db,IK,{soort:'checkins',van:'2021-01-01',tot:'2021-01-31'},VANDAAG);
 assert.deepEqual(Object.keys(voorbij).slice(0,3),['soort','periode','grens']);
 assert.equal(voorbij.grens,`Verder terug dan ${dag(OPZOEK_GRENZEN.maxDagen-1)} kan de app niet zoeken. Over de tijd daarvoor is hier niets op te zoeken; zeg dat zo, zonder die datum te noemen als iets van de klant.`);
 assert.equal(voorbij.dagen_gelogd,0);
 assert.ok((await zoekOp(databank({},{fout:'daily_logs'}),IK,{soort:'checkins',van:'2021-01-01'},VANDAAG)).grens);
 assert.equal('grens' in await zoekOp(db,IK,{soort:'checkins'},VANDAAG),false);
 const leeg=await zoekOp(databank({}),IK,{soort:'checkins'},VANDAAG);
 assert.deepEqual(leeg,{soort:'checkins',periode:{van:dag(89),tot:VANDAAG,dagen:90},dagen_gelogd:0,per:'dag',dagen:[]});
 assert.deepEqual(await zoekOp(databank({},{fout:'daily_logs'}),IK,{soort:'checkins'},VANDAAG),{soort:'checkins',periode:{van:dag(89),tot:VANDAAG},fout:'Opzoeken lukte nu niet.'});
 assert.deepEqual(await zoekOp(db,IK,{soort:'geheim'},VANDAAG),{gevraagd:'geheim',fout:'Dit soort gegevens kan ik niet opzoeken.'});
 assert.deepEqual(await zoekOp(db,IK,null,VANDAAG),{gevraagd:'',fout:'De zoekvraag is niet leesbaar.'});
 // 2.300 maaltijden: drie pagina's, alles geteld.
 const groot=databank({nutrition_logs:Array.from({length:2300},(_,i)=>maaltijd(i%400,500))});
 const uit=await zoekOp(groot,IK,{soort:'voeding',van:dag(399)},VANDAAG);
 assert.equal(uit.dagen_gelogd,400);assert.equal('let_op' in uit,false);
 assert.deepEqual(groot.vragen.map(v=>v.bereik),[[0,999],[1000,1999],[2000,2999]]);
 // Meer dan vijf pagina's: het resultaat zegt dat het niet alles las.
 const teGroot=databank({nutrition_logs:Array.from({length:5200},(_,i)=>maaltijd(i%400,500))});
 assert.equal((await zoekOp(teGroot,IK,{soort:'voeding',van:dag(399)},VANDAAG)).let_op,'Niet alles gelezen: de periode is te lang.');
});

test('het resultaat blijft binnen de grens: de langste lijst verliest haar oudste regels, en dat staat erbij',()=>{
 const lang={soort:'checkins',per:'dag',dagen:Array.from({length:300},(_,i)=>({datum:dag(i),notities:'x'.repeat(60)}))},kort={soort:'metingen',metingen:[{datum:dag(1),gewicht_kg:78}]};
 const uit=krimpOpgezocht([lang,kort],4000);
 assert.ok(JSON.stringify(uit).length<=4000);
 assert.ok(uit[0].dagen.length<300&&uit[0].dagen.length>=1);assert.equal(uit[0].dagen[0].datum,VANDAAG,'de recentste regels blijven');
 assert.match(uit[0].ingekort,/oudste regels zijn weggelaten/);
 assert.deepEqual(uit[1],kort);assert.equal(lang.dagen.length,300,'de invoer blijft onaangeroerd');
 assert.deepEqual(krimpOpgezocht([kort]),[kort]);
 assert.deepEqual(krimpOpgezocht([{tekst:'x'.repeat(20000)}],1000),[{fout:'Het resultaat was te groot. Vraag een kortere periode.'}]);
 assert.deepEqual(krimpOpgezocht(null),[]);
});

test('sinds wanneer de klant logt: de oudste datum per soort, alleen van de klant zelf',async()=>{
 const db=databank({daily_logs:[checkin(5,80),checkin(300,82),checkin(900,90,{},ANDER)],workout_logs:[training(40,[['Row',10,40,7]])],nutrition_logs:[],body_metrics:[{user_id:IK,log_date:dag(700),data:{gewicht_kg:85}}]});
 assert.deepEqual(await logboekBereik(db,IK),{checkins:dag(300),trainingen:dag(40),metingen:dag(700)});
 for(const v of db.vragen){assert.equal(v.eq.user_id,IK);assert.equal(v.oplopend,true);assert.equal(v.limiet,1);}
 assert.equal(await logboekBereik(databank({}),IK),null);
 await assert.rejects(logboekBereik(databank({},{fout:'workout_logs'}),IK));
});
