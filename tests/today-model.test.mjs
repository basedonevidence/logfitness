import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {actiefProgramma,volgendeWorkout,kcalVan,standVanDeDag,dagKaarten,PROGRAMMAS} from '../assets/features/client/today-model.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const VANDAAG='2026-11-13',GISTEREN='2026-11-12';
const schema={program_id:'p-1',program_name:'Upper Lower',status:'actief',workouts:[{workout_id:'w-a',workout_name:'Bovenlichaam'},{workout_id:'w-b',workout_name:'Onderlichaam'},{workout_id:'w-c',workout_name:'Full body'}]};
const training=(workout_id,log_date,program_id='p-1')=>({log_date,data:{program_id,workout_id,sets:[]}});
const eten=(log_date,...kcal)=>({log_date,data:{items:kcal.map(k=>({name:'x',kcal:k}))}});

test('het actieve schema: de status telt, in het Nederlands of het Engels',()=>{
 assert.equal(actiefProgramma([{data:{...schema,status:'vorig'}},{data:schema}]),schema);
 assert.equal(actiefProgramma([{data:{...schema,status:'Active'}}]).program_id,'p-1');
 assert.equal(actiefProgramma([{data:{...schema,status:'pauze'}}]),null);
 assert.equal(actiefProgramma([]),null);assert.equal(actiefProgramma(null),null);
});

test('de volgende workout is die na de laatst gelogde van het schema, in de volgorde van het schema',()=>{
 assert.equal(volgendeWorkout(schema,[]).workout_id,'w-a','zonder training: de eerste');
 assert.equal(volgendeWorkout(schema,[training('w-a',GISTEREN)]).workout_id,'w-b');
 assert.equal(volgendeWorkout(schema,[training('w-b',GISTEREN),training('w-a','2026-11-10')]).workout_id,'w-c','de recentste telt');
 assert.equal(volgendeWorkout(schema,[training('w-c',GISTEREN)]).workout_id,'w-a','na de laatste weer de eerste');
 // Rustdagen of een week niet trainen veranderen niets: het gaat om wat het laatst gedaan is.
 assert.equal(volgendeWorkout(schema,[training('w-a','2026-10-01')]).workout_id,'w-b');
 // Een training van een ander schema, of een workout die niet meer in het schema staat, telt niet mee.
 assert.equal(volgendeWorkout(schema,[training('w-x',GISTEREN,'p-oud'),training('w-b','2026-11-10')]).workout_id,'w-c');
 assert.equal(volgendeWorkout(schema,[training('w-weg',GISTEREN)]).workout_id,'w-a');
 assert.equal(volgendeWorkout(schema,[{log_date:GISTEREN,data:null},null,training('w-a','2026-11-09')]).workout_id,'w-b');
 assert.equal(volgendeWorkout({...schema,workouts:[]},[]),null);assert.equal(volgendeWorkout(null,[]),null);
 assert.equal(volgendeWorkout({...schema,workouts:[{workout_name:'zonder id'},schema.workouts[1]]},[]).workout_id,'w-b');
});

test('kcal van de dag: de som van alle items, bestand tegen lege of rare rijen',()=>{
 assert.equal(kcalVan([eten(VANDAAG,190,225.4),eten(VANDAAG,270)]),685);
 assert.equal(kcalVan([{data:{}},{data:{items:'nee'}},null,{data:{items:[{kcal:'120'},{kcal:null},{}]}}]),120);
 assert.equal(kcalVan([]),0);assert.equal(kcalVan(null),0);
});

test('de stand van de dag: wat vandaag gedaan is, en waar de kaarten naartoe gaan',()=>{
 const leeg=standVanDeDag({daily:[{log_date:GISTEREN}],nutrition:[],workouts:[training('w-a',GISTEREN)],targets:{data:{target_kcal:2100}},programs:[{data:schema}]},VANDAAG);
 assert.deepEqual([leeg.ingecheckt,leeg.getraind,leeg.gegeten,leeg.kcal,leeg.doelKcal],[false,false,false,0,2100]);
 assert.equal(leeg.volgende.workout_name,'Onderlichaam');
 assert.equal(leeg.workout,'/app/workout.html?program=p-1&workout=w-b');assert.equal(leeg.schema,'/app/programma.html?id=p-1');
 const vol=standVanDeDag({daily:[{log_date:VANDAAG,data:{energie:'4'}}],nutrition:[eten(VANDAAG,415,530)],workouts:[training('w-a',VANDAAG)],targets:{data:{target_kcal:'2100'}},programs:[{data:schema}]},VANDAAG);
 assert.deepEqual([vol.ingecheckt,vol.getraind,vol.gegeten,vol.kcal,vol.doelKcal],[true,true,true,945,2100]);
 // Enkel stappen of slaap die een toestel aanlevert, of een lege rij: het dagboek is dan nog niet ingevuld.
 for(const data of [undefined,null,{},{stappen:'9000',_gezondheid:{bron:'apple-gezondheid',velden:{stappen:'9000'}}}])assert.equal(standVanDeDag({daily:[{log_date:VANDAAG,data}]},VANDAAG).ingecheckt,false,JSON.stringify(data));
 assert.equal(standVanDeDag({daily:[{log_date:VANDAAG,data:{stappen:'9000'}}]},VANDAAG).ingecheckt,true,'zelf ingevulde stappen tellen wel');
 // Zonder schema, zonder doelen, of met niets: geen fout en een veilige weg naar de trainingspagina.
 const kaal=standVanDeDag({},VANDAAG);
 assert.deepEqual([kaal.ingecheckt,kaal.getraind,kaal.gegeten,kaal.kcal,kaal.doelKcal,kaal.volgende,kaal.workout,kaal.schema],[false,false,false,0,null,null,null,'/app/programma.html']);
 assert.equal(standVanDeDag(null,VANDAAG).schema,'/app/programma.html');
 for(const doel of [0,-5,'veel',null])assert.equal(standVanDeDag({targets:{data:{target_kcal:doel}}},VANDAAG).doelKcal,null,String(doel));
 // Tekens in een id komen veilig in het adres.
 const raar=standVanDeDag({programs:[{data:{...schema,program_id:'p 1&x',workouts:[{workout_id:'w/1?',workout_name:'A'}]}}]},VANDAAG);
 assert.equal(raar.workout,'/app/workout.html?program=p%201%26x&workout=w%2F1%3F');assert.equal(raar.schema,'/app/programma.html?id=p%201%26x');
});

test('de kaarten: de gewone tekst als er niets gedaan is, anders de stand, met een vinkje waar iets af is',()=>{
 const niets=dagKaarten(standVanDeDag({programs:[{data:schema}],workouts:[]},VANDAAG));
 // Sinds 22/12/2026 (nr. 4 van de werklijst) staan de onderregels in gewone letters, als een korte vraag.
 assert.deepEqual(niets.dagboek,{detail:'Hoe voel je je vandaag?',href:'/app/daglog.html',klaar:false});
 assert.deepEqual(niets.workouts,{detail:'Bovenlichaam',href:'/app/programma.html',klaar:false},'naar de programma’s, niet rechtstreeks naar de workout (vraag van Maxime, 19/11/2026)');
 assert.equal(PROGRAMMAS,'/app/programma.html');
 assert.deepEqual(niets.voeding,{detail:'Wat heb je gegeten?',href:'/app/voeding.html',klaar:false});
 const alles=dagKaarten(standVanDeDag({daily:[{log_date:VANDAAG,data:{energie:'4'}}],nutrition:[eten(VANDAAG,415,530,210)],workouts:[training('w-a',VANDAAG)],targets:{data:{target_kcal:2100}},programs:[{data:schema}]},VANDAAG));
 assert.deepEqual(alles.dagboek,{detail:'Ingevuld',href:'/app/daglog.html',klaar:true});
 assert.deepEqual(alles.workouts,{detail:'Vandaag getraind',href:'/app/programma.html',klaar:true},'ook wie al trainde, komt bij de programma’s uit');
 assert.deepEqual(alles.voeding,{detail:'1.155 van 2.100 kcal',href:'/app/voeding.html',klaar:false},'eten is nooit af: geen vinkje');
 assert.equal(dagKaarten(standVanDeDag({nutrition:[eten(VANDAAG,300)]},VANDAAG)).voeding.detail,'300 kcal vandaag','zonder doel');
 const zonderSchema=dagKaarten(standVanDeDag({},VANDAAG));
 assert.deepEqual(zonderSchema.workouts,{detail:'Jouw programma’s',href:'/app/programma.html',klaar:false});
 // Een begonnen training op dit toestel (nr. 4): de tegel toont haar naam en hoe ver ze staat, en opent ze. Dat wint van
 // de volgende training en van "Vandaag getraind"; een vinkje staat er dan niet.
 const open={naam:'Full Body B',gedaan:1,totaal:18,href:'/app/workout.html?program=p&workout=w-b'};
 const bezig=dagKaarten(standVanDeDag({workouts:[training('w-a',VANDAAG)],programs:[{data:schema}]},VANDAAG,{open}));
 assert.deepEqual(bezig.workouts,{detail:'Full Body B',bezig:'Bezig, 1 van 18 sets',href:'/app/workout.html?program=p&workout=w-b',klaar:false});
 assert.deepEqual(dagKaarten(standVanDeDag({programs:[{data:schema}]},VANDAAG,{open:null})).workouts,niets.workouts,'geen begonnen training: naar de programma’s, zoals voorheen');
 // Kort genoeg voor de kleine regel onder de titel, en geen uitleg.
 for(const kaart of [...Object.values(niets),...Object.values(alles)])assert.ok(kaart.detail.length<=34&&!/\.$/.test(kaart.detail),kaart.detail);
});

test('het beginscherm gebruikt de stand, vraagt de weekreflectie niet meer op en houdt de andere kaarten zoals ze waren',()=>{
 const vandaag=lees('assets/features/client/today.js');
 assert.match(vandaag,/const schemas=o\.programs\.filter\(p=>availableProgram\(p\.data\)\);\n const kaart=dagKaarten\(standVanDeDag\(\{\.\.\.o,programs:schemas\},today\(\),\{open:begonnenTraining\(schemas\)\}\)\);/);
 // De begonnen training komt uit de opslag van dit toestel, voor deze klant; is die opslag dicht, dan is er geen.
 assert.match(vandaag,/try\{return openTraining\(\{concepten:conceptenVan\(localStorage,gebruiker\),programmas,nu:new Date\(\)\}\);\}catch\{return null;\}/);
 assert.doesNotMatch(vandaag,/weekly_summaries|isoWeek|weeklog|const tasks=/,'de weekreflectie is afgeschaft');
 // Sinds 18/11/2026 zijn het tegels: Training (tot 22/12 Workouts), Dagboek en Voeding, met eronder de regel uit de stand (de stand
 // van vandaag als er een is, anders de vaste omschrijving), en een vinkje in de hoek voor wat vandaag al gedaan is.
 // Skool staat er als brede knop boven; het Kookboek is een knop op de voedingspagina. Sinds 19/11/2026 is Jouw
 // MDK’tje de vierde tegel bij elke klant; er is geen opstelling met drie tegels meer.
 assert.match(vandaag,/const tegels=\[\['workouts','Training',kaart\.workouts\],\['dagboek','Dagboek',kaart\.dagboek\],\['voeding','Voeding',kaart\.voeding\],\['mdktje','Jouw MDK’tje',\{href:'\/app\/vraag\.html',detail:t\('Stel je vraag'\),klaar:false\}\]\];/);
 assert.match(vandaag,/<small><span class="home-detail">\$\{e\(detail\)\}<\/span>\$\{bezig\?`<span class="home-bezig">\$\{e\(bezig\)\}<\/span>`:''\}<\/small>/);
 // Leesbaar: gewone letters van minstens 13 px, geen hoofdletters en geen gespatieerde regels meer.
 const stijl=lees('assets/features/client/home-tegels.css');
 assert.match(stijl,/\.home-tegels \.home-card small\{[^}]*font-size:15px;letter-spacing:0;[^}]*text-transform:none\}/);
 for(const [,maat] of stijl.matchAll(/font-size:([0-9.]+)px/g))assert.ok(Number(maat)>=13,`${maat} px op het beginscherm`);
 assert.doesNotMatch(vandaag,/tegels\.push|home-tegel--breed/);
 assert.doesNotMatch(lees('assets/features/client/home-tegels.css'),/home-tegel--breed/,'de brede tegel voor wie geen Kompas had, bestaat niet meer');
 assert.doesNotMatch(vandaag,/kookboek\.html/,'het Kookboek staat niet meer op het beginscherm');
 // Sinds 19/11/2026 staat die knop bovenaan de pagina, voor de dagtotalen, in de stijl van de kaft van het kookboek.
 const voedingspagina=lees('app/voeding.html');
 assert.match(voedingspagina,/<a class="kookboek-knop" id="naar-kookboek" href="\/app\/kookboek\.html"><span class="kookboek-knop-kaft"><span class="kookboek-knop-tag" aria-hidden="true">MDK<\/span><strong class="kookboek-knop-titel">Makkelijk doelgericht koken<\/strong><\/span><span class="kookboek-knop-ga">Kookboek<\/span><\/a>/,'het Kookboek is een knop op de voedingspagina');
 assert.equal(voedingspagina.split('id="naar-kookboek"').length,2,'één knop');
 assert.ok(voedingspagina.indexOf('id="naar-kookboek"')<voedingspagina.indexOf('id="totalen"'),'boven de dagtotalen');
 assert.ok(voedingspagina.indexOf('id="naar-kookboek"')>voedingspagina.indexOf('id="wachtrij"'),'onder de meldingen');
 assert.match(voedingspagina,/verberg: \[[^\]]*document\.getElementById\('naar-kookboek'\)/,'zonder aanmelding staat de knop er niet');
 const kaft=lees('assets/features/client/nutrition.css');
 assert.match(kaft,/\.nutrition-page \.kookboek-knop\{[^}]*min-height:76px[^}]*background:#141414/);assert.match(kaft,/\.kookboek-knop-ga\{[^}]*background:#ffce2e;color:#141414/);
 assert.match(kaft,/\.kookboek-knop-titel\{font-family:'MDK Display'/,'het lettertype van het kookboek, dat de app zelf al heeft');
 assert.match(vandaag,/import \{SKOOL_ADRES\} from '\.\.\/\.\.\/ui\/adressen\.js';/,'het adres zelf staat in tests/meer.test.mjs');
 assert.match(vandaag,/\$\{klaar\?'<span class="home-vink" aria-hidden="true">✓<\/span>':''\}<\/a>`;/);
 assert.doesNotMatch(vandaag,/home-arrow/,'een tegel heeft geen pijl meer');
 assert.match(vandaag,/href="\$\{e\(href\)\}"/,'het adres van de workout gaat veilig de pagina in');
});
