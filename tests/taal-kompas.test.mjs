import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {gebruikTaal,t,taal} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-kompas.js';
import {KOMPAS_AI_TEKST} from '../assets/features/client/kompas-ai-aan.js';
import workoutBoek from '../assets/i18n/en-workout.js';
import dagboekBoek from '../assets/i18n/en-dagboek.js';
import {controleerDeel,controleerVertalingen,sleutelsUitScript,lees} from './helpers/taal-sleutels.mjs';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {GOALS,EXPERIENCE,EQUIPMENT,validateIntake,intakeSummary,programSummary,statusLabel} from '../assets/features/client/kompas-model.js';
import {SECTION_META,sectionRequestId} from '../assets/features/client/kompas-advice-model.js';
import {KOMPAS_TARGET_FIELDS,validateKompasTargets} from '../assets/features/client/kompas-targets-model.js';
import {EXTRA_VRAGEN} from '../assets/features/client/dagboek-kaart-model.js';
import {MEAL_LABELS,JOURNAL_FIELDS,journalRows,mealGroups} from '../assets/features/client/data-panel-model.js';
import {validateProgramDraft} from '../assets/features/coach/program-domain.js';
import {schemaSamenvatting,intakeTekst,doelTekst,statusTekst,schemaFout,doelFout} from '../assets/features/client/kompas-tekst.js';

// Taalkeuze Nederlands/Engels, fase 3 (19/11/2026): Kompas. De pagina "Schema bouwen", de panelen op
// Voeding, de check-in en Workouts, en de meldingen van de intake, de schemabouwer en de eigen voedingsdoelen. De
// harde eis blijft: met Nederlands verandert er niets. Wat de AI terugstuurt, de naam van een schema, een training
// en een oefening en wat de klant typte worden niet vertaald. (data-panel.js en kompas.js laden de datalaag en
// zijn in Node niet te importeren: hun tekst wordt hier uit de bron gelezen en in tests/browser/taal-kompas.spec.mjs
// in de browser bekeken.)
// Sinds 22/12/2026 (nr. 33 en 5) staat de bouwer op gsm in twee modules die de coach ook gebruikt: schema-gsm.js en
// schema-model.js. Zij krijgen de t van de klant mee; hun zinnen staan daarom ook in en-kompas.js.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const C='assets/features/client/';
const SCRIPTS=[`${C}kompas.js`,`${C}data-panel.js`,`${C}kompas-tekst.js`,'assets/features/coach/schema-gsm.js','assets/features/coach/schema-model.js'];
const PAGINAS=['app/kompas.html'];
const pagina=lees('app/kompas.html'),bouwer=lees(`${C}kompas.js`),paneel=lees(`${C}data-panel.js`),tekstBron=lees(`${C}kompas-tekst.js`),domein=lees('assets/features/coach/program-domain.js');
const STATUSSEN=['concept','actief','pauze','afgerond','vorig'];

// --- Volledigheid ---------------------------------------------------------------------------------------------
// De controles van de schemabouwer (validateProgramDraft): de namen van de velden en de vaste meldingen, uit de bron.
function schemaControles(){
 const controle=domein.slice(domein.indexOf('function text(value,label,max'));
 assert.ok(controle.startsWith('function text('),'de controles van het schema zijn gevonden');
 const velden=[...new Set([...controle.matchAll(/\b(?:text|number)\([^,()]+,'([^']+)'/g)].map(m=>m[1]))];
 // Het zijn er 16; "Hoe zwaar" is de naam van twee velden: het bereik van een training en het cijfer van een oefening.
 assert.equal(velden.length,15,velden.join(' | '));
 assert.ok(controle.includes("text(workout.workout_name,`Training ${wi+1}: naam`,120,true)"));
 const vast=[...controle.matchAll(/throw new Error\('([^']+)'\)/g)].map(m=>m[1]);
 assert.equal(vast.length,7,vast.join(' | '));
 return {velden,vast};
}
// De vaste keuzes van het veld Training in het Dagboek: bewaard in het Nederlands, in het paneel vertaald getoond.
const trainingKeuzes=()=>EXTRA_VRAGEN.find(vraag=>vraag.id==='training').velden.find(veld=>veld.veld==='training').keuzes;
// Tekst die via een variabele door t() gaat, wordt hier uit haar bron gehaald: verandert de Nederlandse tekst,
// dan faalt deze test tot het woordenboek volgt.
function dynamischeSleutels(){
 const uit=[];
 // De knop om AI aan te zetten (16/12/2026): te klein voor de lijst hierboven, en de uitleg staat in een constante.
 uit.push(...sleutelsUitScript(lees(`${C}kompas-ai-aan.js`)),KOMPAS_AI_TEKST);
 // De lijsten van de intake en het doel van een schema.
 assert.match(bouwer,/\$\{EXPERIENCE\.map\(\(\[key,label\]\)=>`<option value="\$\{key\}" \$\{current\.experience===key\?'selected':''\}>\$\{t\(label\)\}<\/option>`\)/);
 assert.match(bouwer,/\$\{EQUIPMENT\.map\(\(\[key,label\]\)=>`<label><input type="checkbox" name="equipment" value="\$\{key\}" \$\{current\.equipment\.includes\(key\)\?'checked':''\}>\$\{t\(label\)\}<\/label>`\)/);
 assert.ok(tekstBron.includes("return sleutel?t(GOALS.find(([k])=>k===sleutel)?.[1]||''):'';"));
 uit.push(...[...GOALS,...EXPERIENCE,...EQUIPMENT].map(([,label])=>label));
 // De status van een schema, ook een onbekende.
 assert.ok(tekstBron.includes('export const statusTekst=status=>t(statusLabel(status));'));
 uit.push(...STATUSSEN.map(statusLabel),statusLabel(undefined));
 // De meldingen van de intake, van de schemabouwer en van de eigen doelen: in het Nederlands gegooid, bij het tonen vertaald.
 const model=lees(`${C}kompas-model.js`),intake=model.slice(model.indexOf('export function validateIntake'),model.indexOf('export function intakeSummary'));
 const intakeMeldingen=[...intake.matchAll(/throw Error\('([^']+)'\)/g)].map(m=>m[1]);assert.equal(intakeMeldingen.length,5);uit.push(...intakeMeldingen);
 const {velden,vast}=schemaControles();uit.push(...velden,...vast);
 // Op gsm toont schema-gsm.js de melding bij het bewaren: die krijgt dezelfde vertaler mee.
 assert.equal(bouwer.split('schemaFout(error.message)').length-1,5,'elke melding op de Kompas-pagina gaat door schemaFout');assert.ok(bouwer.includes('\n meld:schemaFout,\n'));
 assert.doesNotMatch(bouwer.replaceAll('schemaFout(error.message)',''),/error\.message/);
 const doelen=lees(`${C}kompas-targets-model.js`);
 const doelMelding=doelen.match(/throw Error\('(Vul [^']+)'\)/);assert.ok(doelMelding);uit.push(doelMelding[1],...KOMPAS_TARGET_FIELDS.map(veld=>veld.label));
 // De panelen: de titels, de hints van de knop AI-advies, de maaltijden en de velden van het dagboek.
 const titels=paneel.match(/export const PANEL_TITLES=\{dagboek:'([^']+)',voeding:'([^']+)',training:'([^']+)'\};/);assert.ok(titels);uit.push(...titels.slice(1));
 assert.equal(paneel.split('${e(t(PANEL_TITLES[section]))}').length-1,2);
 assert.ok(paneel.includes('title="${e(t(SECTION_META[section].hint))}"'));uit.push(...Object.values(SECTION_META).map(meta=>meta.hint));
 assert.ok(paneel.includes('<span>${e(t(group.label))}</span>'));uit.push(...Object.values(MEAL_LABELS));
 // Een veld van het dagboek: de naam vertaald, de waarde volgens het soort veld (sinds 22/12/2026 met de komma en "7 op 10").
 assert.ok(paneel.includes("fields.map(field=>row(e(t(field.label)),e(dagWaarde(field))))"));assert.ok(paneel.includes("if(label===KEUZEVELD)return t(value);\n if(label==='Slaap')return toonSlaap(value);"));
 uit.push(...JOURNAL_FIELDS.map(([,label])=>label),journalRows({notities:'x'})[0].label);
 // Het advies kan stranden op een melding van het eigen model; die van de server blijft zoals ze is.
 const aanvraag=lees(`${C}kompas-advice-model.js`).match(/if\(!subtle\)throw Error\('([^']+)'\);/);assert.ok(aanvraag);uit.push(aanvraag[1]);
 assert.equal(paneel.split('empty(t(error.message)||t(').length-1,3);
 return uit;
}

test('volledigheid: elke tekst van de Kompas-pagina, de panelen en de meldingen staat in en-kompas.js, en dat woordenboek bevat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-kompas.js',woordenboek,scripts:SCRIPTS,paginas:PAGINAS,dynamisch:dynamischeSleutels(),minimum:180});
 assert.equal(gebruikt.size,Object.keys(woordenboek).length);
 // Elk bestand draagt zelf sleutels bij (controleerDeel kijkt alleen wie een sleutel het laatst noemde).
 for(const pad of SCRIPTS)assert.ok(sleutelsUitScript(lees(pad)).length>=10,pad);
 // Twee groepen staan in het woordenboek van een ander deel en worden hier alleen gebruikt: de spiergroepen van
 // de oefenbibliotheek (en-workout.js) en de keuzes van het veld Training (en-dagboek.js).
 const groepen=new Set();
 for(const oefening of JSON.parse(lees('data/exercises.json')).exercises){if(oefening.spiergroep)groepen.add(oefening.spiergroep);}
 assert.ok(groepen.size>=11);
 for(const groep of groepen)assert.ok(Object.hasOwn(workoutBoek,groep),`${groep} staat niet in en-workout.js`);
 const keuzes=trainingKeuzes();assert.equal(keuzes.length,5);
 for(const keuze of keuzes)assert.ok(Object.hasOwn(dagboekBoek,keuze),`${keuze} staat niet in en-dagboek.js`);
});

test('het woordenboek: gewone tekst, zelfde plaatshouders en opmaak, Brits Engels, zelfde slotteken, en gelijk aan de andere delen waar een tekst in beide staat',async()=>{
 controleerVertalingen('en-kompas.js',woordenboek);
 const bron=lees('assets/i18n/en-kompas.js');
 // Geen sleutel staat er twee keer (een object slikt dat stil in).
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>m[2].replace(/\\(['"\\])/g,'$1'));
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 assert.equal(new Set(sleutels).size,sleutels.length);
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(en,en.trim(),nl);
  assert.doesNotMatch(en,/\b(?:program|programs|fiber|recognize|color|favorite|canceled|center|customize|practice session)\b/i,en);
  // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
  assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nl),`slotteken: ${nl}`);
  // Een hoofdletter vooraan blijft een hoofdletter, een kleine letter een kleine.
  // (of een plaatshouder: "nog {n}" is in het Engels "{n} to go")
  if(/^[a-zà-ÿ]/.test(nl))assert.match(en,/^(?:[a-z]|\{)/,nl);
  if(/^[A-Z]/.test(nl))assert.match(en,/^[A-Z]/,nl);
  // Kompas blijft Kompas, en de klant-app noemt het interne programma nooit.
  assert.equal((en.match(/Kompas/g)||[]).length,(nl.match(/Kompas/g)||[]).length,nl);
  assert.doesNotMatch(en,/don.?t die/i,en);
 }
 // Wat ook in een ander deel staat, heeft daar dezelfde vertaling; een schema heet overal "programme".
 const delen=readdirSync(new URL('../assets/i18n/',import.meta.url)).filter(naam=>/^en(-[a-z]+)?\.js$/.test(naam)&&naam!=='en-kompas.js');
 const gedeeld=[];
 for(const naam of delen){
  const ander=(await import(new URL(`../assets/i18n/${naam}`,import.meta.url))).default;
  for(const [nl,en] of Object.entries(woordenboek))if(Object.hasOwn(ander,nl)){gedeeld.push(nl);assert.equal(en,ander[nl],`"${nl}" staat ook in ${naam}, met een andere vertaling`);}
 }
 for(const nl of ['Jouw MDK’tje','Voedingsdoelen aanpassen','Sluiten','Dag','Calorieën','Eiwit','Ontbijt','Gewicht','Laden…','Energie (kcal per dag)'])assert.ok(gedeeld.includes(nl),`${nl} staat ook in een ander deel`);
 for(const [nl,en] of Object.entries(woordenboek))if(/schema/i.test(nl))assert.match(en,/programme/i,nl);
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const nl of ['Kompas laden…','Laden…']){assert.match(woordenboek[nl],/loading…$/i);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true);assert.equal(isLaadtekst({textContent:nl}),true);}
 // De ervaring wordt boven de bouwer afgekort tot het woord voor het haakje: dat haakje staat er ook in het Engels.
 for(const [,label] of EXPERIENCE)assert.match(woordenboek[label],/^[A-Z][a-z]+ \(/,label);
});

// --- De lijsten van het model ------------------------------------------------------------------------------------
const INTAKES=[
 {goal:'kracht',experience:'beginner',days_per_week:3,equipment:['dumbbells','bands'],limitations:'knie',notes:''},
 {goal:'',experience:'gevorderd',days_per_week:1,equipment:['gym'],limitations:'',notes:''},
 {goal:'conditie',experience:'gemiddeld',days_per_week:7,equipment:['barbell','kettlebell','machines','lichaamsgewicht'],limitations:'',notes:''},
 {goal:'iets anders',experience:'beginner',days_per_week:2,equipment:['toestel-x']},
 {goal:'spiermassa',experience:'beginner',days_per_week:4},
 null,
];
const SCHEMAS=[{workouts:[{exercises:[{},{}]},{exercises:[{}]}]},{workouts:[{exercises:[{}]}]},{workouts:[]},{},null,{workouts:[{},{exercises:[]}]}];
test('de samenvatting, de intake, het doel en de status: in het Nederlands exact wat het model geeft',()=>{
 assert.equal(taal(),'nl');
 for(const [i,intake] of INTAKES.entries())assert.equal(intakeTekst(intake),intakeSummary(intake),`intake ${i}`);
 assert.equal(intakeTekst(INTAKES[0]),'Sterker worden · 3× per week · Beginner · Dumbbells, Weerstandsbanden');
 for(const [i,schema] of SCHEMAS.entries())assert.equal(schemaSamenvatting(schema),programSummary(schema),`schema ${i}`);
 assert.deepEqual(SCHEMAS.slice(0,3).map(schemaSamenvatting),['2 trainingen, 3 oefeningen','1 training, 1 oefening','0 trainingen, 0 oefeningen']);
 for(const status of [...STATUSSEN,'gek','',undefined,null])assert.equal(statusTekst(status),statusLabel(status),String(status));
 // Het doel op de kaart: zoals de lijst het voor de taalkeuze zelf opzocht.
 const voorheen=p=>{const key=p.intake?.goal;return key?(GOALS.find(([k])=>k===key)?.[1]||''):'';};
 for(const p of [{intake:{goal:'kracht'}},{intake:{goal:''}},{intake:{goal:'weg'}},{intake:null},{}])assert.equal(doelTekst(p),voorheen(p));
 assert.equal(doelTekst({intake:{goal:'vetverlies'}}),'Vet verliezen');
 // De lijsten zelf blijven Nederlands: de server (de opdracht aan de AI) en het coachportaal lezen ze.
 assert.deepEqual(GOALS.map(([,label])=>label),['Sterker worden','Spiermassa opbouwen','Vet verliezen','Conditie en gezondheid','Fit blijven']);
 assert.equal(SECTION_META.voeding.hint,'Je voeding van de laatste 7 dagen tegenover je doelen.');
});

test('de samenvatting, de intake, het doel en de status in het Engels; een onbekende waarde blijft staan',async()=>{
 await inEngels(()=>{
  assert.equal(intakeTekst(INTAKES[0]),'Getting stronger · 3× per week · Beginner · Dumbbells, Resistance bands');
  assert.equal(intakeTekst(INTAKES[1]),'1× per week · Advanced · Full gym');
  assert.equal(intakeTekst(INTAKES[2]),'Fitness and health · 7× per week · Intermediate · Barbell and rack, Kettlebell, Machines, Bodyweight only');
  assert.equal(intakeTekst(INTAKES[3]),'iets anders · 2× per week · Beginner · toestel-x');
  assert.equal(intakeTekst(null),'');
  assert.deepEqual(SCHEMAS.slice(0,3).map(schemaSamenvatting),['2 workouts, 3 exercises','1 workout, 1 exercise','0 workouts, 0 exercises']);
  assert.deepEqual([...STATUSSEN,'gek',undefined].map(statusTekst),['Draft','Active','Paused','Completed','Previous','gek','Unknown']);
  assert.deepEqual(GOALS.map(([sleutel])=>doelTekst({intake:{goal:sleutel}})),['Getting stronger','Building muscle','Losing fat','Fitness and health','Staying fit']);
  assert.equal(doelTekst({intake:{goal:''}}),'');
  // Het model zelf volgt de taal niet: het coachportaal en de server krijgen altijd het Nederlands.
  assert.equal(intakeSummary(INTAKES[0]),'Sterker worden · 3× per week · Beginner · Dumbbells, Weerstandsbanden');
  assert.equal(programSummary(SCHEMAS[0]),'2 trainingen, 3 oefeningen');assert.equal(statusLabel('pauze'),'Gepauzeerd');
  // De maaltijden en de velden van het dagboek krijgen hun vertaling waar het paneel ze tekent.
  assert.deepEqual(mealGroups([{data:{maaltijd:'ontbijt',items:[{name:'Havermout',kcal:300}]}},{data:{maaltijd:'snack',items:[{name:'Lunch',kcal:100}]}}]).map(groep=>[groep.label,t(groep.label),groep.items[0].name]),[['Ontbijt','Breakfast','Havermout'],['Snack','Snack','Lunch']]);
  assert.deepEqual(journalRows({gewicht:'80',slaapScore:'78',training:'Ja, krachttraining',notities:'Slaap was kort'}).map(rij=>[t(rij.label),rij.label==='Training'?t(rij.value):rij.value]),[['Weight','80 kg'],['Sleep score','78'],['Training','Yes, strength training'],['Notes','Slaap was kort']]);
  assert.deepEqual(trainingKeuzes().map(keuze=>t(keuze)),['Yes, strength training','Yes, cardio','Yes, another sport','No, rest day','No, no time or energy']);
  assert.equal(t('ja'),'ja','een oude of eigen waarde blijft wat ze is');
 });
});

// --- De meldingen ------------------------------------------------------------------------------------------------
const fout=werk=>{try{werk();}catch(error){return error.message;}return null;};
const geldigeIntake={goal:'kracht',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'',notes:''};
const FOUTE_INTAKES=[{goal:'x'},{experience:'pro'},{days_per_week:8},{equipment:[]},{limitations:'x'.repeat(601)}].map(wijziging=>()=>validateIntake({...geldigeIntake,...wijziging}));
const oefening=(extra={})=>({exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:3,reps_target:'8–12',weight_target_kg:null,notes:'',rest_seconds:null,rpe_target:null,...extra});
const schema=(wijzig=()=>{})=>{const p={program_id:'p1',program_name:'Mijn schema',description:'',status:'actief',workouts:[{workout_id:'w1',workout_name:'Dag 1',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening()]},{workout_id:'w2',workout_name:'Benen: zwaar',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening()]}]};wijzig(p);return p;};
const FOUTE_SCHEMAS=[
 p=>{p.program_name='  ';},p=>{p.workouts[1].workout_name='';},p=>{p.workouts[1].exercises=[];},p=>{p.workouts[0].exercises[0].sets='';},p=>{p.workouts[0].exercises[0].sets=31;},
 p=>{p.workouts[0].exercises[0].reps_target=' ';},p=>{p.workouts[0].exercises[0].weight_target_kg=1501;},p=>{p.workouts[0].exercises[0].rpe_target=11;},p=>{p.workouts[0].workout_focus='x'.repeat(1001);},
 p=>{p.description='x'.repeat(4001);},p=>{p.workouts[0].exercises[0].notes='x'.repeat(2001);},p=>{p.workouts[0].exercises[0].rest_seconds=1.5;},p=>{p.workouts[0].duration_min=0;},p=>{p.weeks_total=105;},
 p=>{p.workouts_per_week=15;},p=>{p.workouts[0].exercises[0].exercise_name='';},p=>{p.workouts[0].exercises[0].exercise_id='';},p=>{p.program_id='';},p=>{p.workouts[0].rpe_range='x'.repeat(21);},
 p=>{p.status='gek';},p=>{p.start_date='2026-02-30';},p=>{p.start_date='2026-03-01';p.end_date='2026-02-01';},p=>{p.workouts=[];},p=>{p.workouts[1].workout_id='w1';},p=>{p.workouts[0].rpe_range='zwaar';},p=>{p.workouts[0].rpe_range='9-7';},
].map(wijzig=>()=>validateProgramDraft(schema(wijzig)));
const SCHEMA_NL=[
 'Programmanaam: vul dit veld in, maximaal 120 tekens.','Training 2: naam: vul dit veld in, maximaal 120 tekens.','Benen: zwaar: kies 1 tot 50 oefeningen.','Sets: vul een getal in.','Sets: gebruik een geheel getal tussen 1 en 30.',
 'Herhalingen: vul dit veld in, maximaal 40 tekens.','Gewicht: gebruik een getal tussen 0 en 1500.','Hoe zwaar: gebruik een getal tussen 1 en 10.','Focus van de training: maximaal 1000 tekens.',
 'Beschrijving: maximaal 4000 tekens.','Notitie: maximaal 2000 tekens.','Rust in seconden: gebruik een geheel getal tussen 0 en 1800.','Duur in minuten: gebruik een geheel getal tussen 1 en 600.','Aantal weken: gebruik een geheel getal tussen 1 en 104.',
 'Trainingen per week: gebruik een geheel getal tussen 1 en 14.','Naam oefening: vul dit veld in, maximaal 120 tekens.','Oefening-ID: vul dit veld in, maximaal 160 tekens.','Programma-ID: vul dit veld in, maximaal 128 tekens.','Hoe zwaar: maximaal 20 tekens.',
 'Kies een ondersteunde programmastatus voordat je opslaat.','Kies een geldige startdatum.','De einddatum moet op of na de startdatum liggen.','Een programma heeft 1 tot 30 trainingen.','Elke training moet een unieke, stabiele ID hebben.','Typ bij hoe zwaar een cijfer van 1 tot 10, bijvoorbeeld 8, of 7–9.','Hoe zwaar loopt van 1 tot 10, van laag naar hoog.',
];
const SCHEMA_EN=[
 'Programme name: fill in this field, at most 120 characters.','Workout 2: name: fill in this field, at most 120 characters.','Benen: zwaar: choose 1 to 50 exercises.','Sets: enter a number.','Sets: use a whole number between 1 and 30.',
 'Reps: fill in this field, at most 40 characters.','Weight: use a number between 0 and 1500.','How hard: use a number between 1 and 10.','Workout focus: at most 1000 characters.',
 'Description: at most 4000 characters.','Note: at most 2000 characters.','Rest in seconds: use a whole number between 0 and 1800.','Duration in minutes: use a whole number between 1 and 600.','Number of weeks: use a whole number between 1 and 104.',
 'Workouts per week: use a whole number between 1 and 14.','Exercise name: fill in this field, at most 120 characters.','Exercise ID: fill in this field, at most 160 characters.','Programme ID: fill in this field, at most 128 characters.','How hard: at most 20 characters.',
 'Choose a supported programme status before you save.','Choose a valid start date.','The end date must be on or after the start date.','A programme has 1 to 30 workouts.','Every workout must have a unique, stable ID.','For how hard, enter a number from 1 to 10, for example 8, or 7 to 9.','How hard runs from 1 to 10, from low to high.',
];
const FOUTE_DOELEN=[{},{target_kcal:'2000.5'},{target_kcal:'15001'},{target_eiwit_g:'1501'},{target_kh_g:'-1'},{target_vet_g:'x'},{target_vezels_g:'301'}].map(invoer=>()=>validateKompasTargets(invoer,{}));
// Een tekst die in geen enkel woordenboekdeel staat. De echte meldingen van de server en de datalaag staan sinds
// fase 4 in en-fouten.js en krijgen dus wel hun vertaling (zie verderop).
const VREEMD='Een melding die in geen enkel woordenboek staat (proef).',VAN_DE_SERVER='De AI is tijdelijk niet beschikbaar. Probeer later opnieuw.';

test('de meldingen van de intake, de schemabouwer en de eigen doelen: in het Nederlands exact wat de controle gooit',()=>{
 assert.deepEqual(FOUTE_INTAKES.map(fout),['Kies je doel.','Kies je ervaring.','Kies 1 tot 7 trainingsdagen per week.','Kies minstens één soort materiaal.','Houd beperkingen en wensen elk onder 600 tekens.']);
 assert.deepEqual(FOUTE_SCHEMAS.map(fout),SCHEMA_NL);
 assert.equal(fout(()=>validateProgramDraft(schema())),null,'het schema van deze test is zelf geldig');
 // Elke vaste melding en elk veld van de controle komt in deze gevallen voor.
 const {velden,vast}=schemaControles();
 for(const melding of vast)assert.ok(SCHEMA_NL.includes(melding),melding);
 for(const veld of velden)assert.ok(SCHEMA_NL.some(melding=>melding.startsWith(`${veld}: `)),veld);
 assert.deepEqual(FOUTE_DOELEN.map(fout),['Vul minstens één voedingsdoel in.','Energie (kcal per dag): kies een getal tussen 0 en 15000 zonder decimalen.','Energie (kcal per dag): kies een getal tussen 0 en 15000 zonder decimalen.','Eiwit (g per dag): kies een getal tussen 0 en 1500.','Koolhydraten (g per dag): kies een getal tussen 0 en 3000.','Vet (g per dag): kies een getal tussen 0 en 1000.','Vezels (g per dag): kies een getal tussen 0 en 300.']);
 // In het Nederlands geven de vertalers exact terug wat ze kregen, wat het ook is.
 for(const melding of [...FOUTE_INTAKES,...FOUTE_SCHEMAS,...FOUTE_DOELEN].map(fout).concat([VREEMD,'',undefined,null])){assert.equal(schemaFout(melding),melding);assert.equal(doelFout(melding),melding);}
});

test('de meldingen in het Engels: het veld, de grenzen en de zin vertaald; de naam van de training en een onbekende melding blijven staan',async()=>{
 await inEngels(async()=>{
  assert.deepEqual(FOUTE_INTAKES.map(fout).map(schemaFout),['Choose your goal.','Choose your experience.','Choose 1 to 7 training days per week.','Choose at least one type of equipment.','Keep limitations and wishes under 600 characters each.']);
  assert.deepEqual(FOUTE_SCHEMAS.map(fout),SCHEMA_NL,'de controle zelf blijft Nederlands gooien (het coachportaal en de server gebruiken ze ook)');
  assert.deepEqual(FOUTE_SCHEMAS.map(fout).map(schemaFout),SCHEMA_EN);
  // Geen Nederlandse rest in een vertaalde melding; alleen de naam die de klant aan de training gaf, blijft.
  for(const melding of SCHEMA_EN)assert.doesNotMatch(melding.replace('Benen: zwaar',''),/\b(?:vul|gebruik|kies|tekens|getal|tussen|maximaal|naam|oefening(?:en)?|een)\b/i,melding);
  assert.deepEqual(FOUTE_DOELEN.map(fout).map(doelFout),['Enter at least one nutrition target.','Energy (kcal per day): choose a number between 0 and 15000 without decimals.','Energy (kcal per day): choose a number between 0 and 15000 without decimals.','Protein (g per day): choose a number between 0 and 1500.','Carbs (g per day): choose a number between 0 and 3000.','Fat (g per day): choose a number between 0 and 1000.','Fibre (g per day): choose a number between 0 and 300.']);
  // Wat niet van deze controles komt en in geen woordenboek staat, blijft zoals het is; wat geen tekst is ook.
  for(const melding of [VREEMD,'',undefined,null]){assert.equal(schemaFout(melding),melding);assert.equal(doelFout(melding),melding);}
  // Een melding die elders in het woordenboek staat, krijgt wel haar vertaling.
  assert.equal(schemaFout('Log opnieuw in.'),t('Log opnieuw in.'));assert.notEqual(t('Log opnieuw in.'),'Log opnieuw in.');
  // Ook een melding van de server (en-fouten.js, fase 4).
  assert.equal(schemaFout(VAN_DE_SERVER),t(VAN_DE_SERVER));assert.notEqual(t(VAN_DE_SERVER),VAN_DE_SERVER);
  // Het advies: de melding van het eigen model is vertaald zodra het paneel ze toont.
  const melding=await sectionRequestId('u','voeding','2026-11-19',null).then(()=>null,error=>error.message);
  assert.equal(melding,'Deze browser ondersteunt geen beveiligde aanvraagcodes.');assert.equal(t(melding),'This browser does not support secure request codes.');
 });
});

// --- De bestanden zelf -----------------------------------------------------------------------------------------
test('de Kompas-pagina: de Nederlandse opmaak die tests letterlijk lezen staat er nog, en het Engels komt er alleen bij de keuze bij',()=>{
 // De vaste tekst van de pagina draagt data-t, met boven de titel de weg terug naar Training (23/12/2026).
 assert.match(pagina,/<html lang="nl">/);
 for(const stuk of ['<title data-t>Schema bouwen · MDK</title>','<a class="terug" href="/app/programma.html" data-t>Training</a><h1 data-t>Schema bouwen</h1>','<p class="stil" data-t>Kompas laden…</p>','<dialog id="exercise-library" aria-label="Oefenbibliotheek" data-t-attr="aria-label"></dialog>'])assert.ok(pagina.includes(stuk),stuk);
 assert.match(bouwer,/await mountShell\(\{active:'training'\}\);\n(?:\/\/[^\n]*\n)+const engels=taal\(\)!=='nl';\nvertaalPagina\(document\);\n/);
 // De twee knoppen onder de lijst blijven letterlijk in de opmaak (tests/vraag-chat.test.mjs leest ze); bij Engels zet een regel erna de vertaling.
 assert.ok(bouwer.includes('<div class="kompas-new"><button type="button" class="knop" id="new-program">Nieuw schema maken</button><a class="knop knop--stil" href="/app/vraag.html">Jouw MDK’tje</a></div>'));
 assert.ok(bouwer.includes("if(engels){document.getElementById('new-program').textContent=t('Nieuw schema maken');root.querySelector('.kompas-new a').textContent=t('Jouw MDK’tje');}"));
 // De invulvakken op de computer: gewone woorden in beide talen (nr. 5: "Hoe zwaar" in plaats van RPE), en een reeks als "8 tot 12".
 assert.ok(bouwer.includes("${field('sets',t('Sets'),x.sets,{type:'number',min:1,max:30,step:1,required:true})}${field('reps_target',t('Herhalingen'),toonVak('reps_target',x.reps_target,taalkeuze),{maxlength:40,required:true})}${field('weight_target_kg',t('Kg'),x.weight_target_kg,{type:'number',min:0,max:1500,step:'any'})}${field('rpe_target',t('Hoe zwaar'),x.rpe_target,{type:'number',min:1,max:10,step:'any',voorbeeld:t('1 tot 10')})}"));
 // Wat van de klant, de coach of de AI komt, gaat nooit rechtstreeks door t(): de naam van een schema, een training
 // en een oefening, de focus, de notitie bij een oefening en het materiaal uit de oefenlijst.
 for(const bron of [bouwer,paneel,lees('assets/features/coach/schema-gsm.js'),lees('assets/features/coach/schema-model.js')])assert.doesNotMatch(bron,/\bt\(\s*(?:e\()?[A-Za-z.?[\]]*(?:name_nl|name_en|exercise_name|workout_name|workout_focus|program_name|notes|equipment|limitations|aanmoediging)\b/);
 assert.ok(bouwer.includes("<strong>${e(p.program_name||t('Naamloos schema'))}</strong>"));
 assert.ok(bouwer.includes('<strong>${e(x.exercise_name||x.exercise_id)}</strong>'));
 assert.ok(bouwer.includes("<textarea data-field=\"notes\" maxlength=\"2000\">${e(x.notes||'')}</textarea>"),'de notitie, sinds 22/12/2026 ook zelf te wijzigen, blijft zoals ze is');
 assert.ok(bouwer.includes("<small>${[t(item.spiergroep),item.equipment].filter(Boolean).map(e).join(', ')}</small>"),'de spiergroep vertaald, het materiaal niet');
 // In de bibliotheek blijft de waarde van de spiergroep Nederlands (de filter rekent ermee); alleen wat er staat is Engels.
 assert.ok(bouwer.includes("${engels?[...muscles].sort((a,b)=>t(a).localeCompare(t(b))).map(value=>`<option value=\"${e(value)}\">${e(t(value))}</option>`).join(''):muscles.map(value=>`<option>${e(value)}</option>`).join('')}"));
 // De naam die een nieuwe training vooraf krijgt, volgt de taal: het is tekst van de klant, die hij aanpast en bewaart.
 assert.ok(bouwer.includes("dagNaam=n=>t('Dag {n}',{n}),nieuweDag=n=>({...newWorkout(),workout_name:dagNaam(n)});"));
 assert.equal(bouwer.split('nieuweDag(').length-1,2,'bij een nieuw schema en bij een training erbij');assert.ok(bouwer.includes('nieuweTraining:nieuweDag,'));
 assert.deepEqual([1,2].map(n=>t('Dag {n}',{n})),['Dag 1','Dag 2']);
});

test('de panelen: de kop blijft letterlijk in de opmaak, getallen volgen de taal, en de modellen die de server laadt blijven los van taal.js',()=>{
 // tests/vraag-chat.test.mjs leest de kop van het paneel letterlijk; bij Engels zet een regel erna de vertaling.
 assert.match(paneel,/<div class="mdk-dp-actions"><button type="button" class="mdk-dp-btn" data-advice="[^"]*"[^>]*>AI-advies<\/button><a class="mdk-dp-btn mdk-dp-vraag" href="\/app\/vraag\.html">Jouw MDK’tje<\/a><\/div>/);
 assert.ok(paneel.includes("if(taal()!=='nl'){root.querySelector('[data-advice]').textContent=t('AI-advies');root.querySelector('.mdk-dp-vraag').textContent=t('Jouw MDK’tje');}"));
 // Wat de AI adviseert, gaat niet door t(): alleen de koppen rond het advies.
 assert.ok(paneel.includes("`<h4>${t('Wat opvalt')}</h4><ul>${a.opvalt.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`"));
 assert.ok(paneel.includes("`<h4>${t('Wat je kan doen')}</h4><ul>${a.acties.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`"));
 assert.ok(paneel.includes('`<div class="aanm">${e(a.aanmoediging)}</div>`'));
 // De naam van een workout en een oefening blijft staan; een voedingsmiddel uit de vaste lijst krijgt in het Engels zijn Engelse naam.
 assert.ok(paneel.includes("row(`${e(lijstNaam(item.name))}${item.grams?`, ${e(cijfer(item.grams))} g`:''}`,`${cijfer(item.kcal,0)} kcal`)"));
 assert.ok(paneel.includes('option.value=name;option.textContent=name;'));
 assert.ok(paneel.includes('>${e(option.label)}</option>'));
 // Nergens staat nog een vaste locale: getallen en datums komen uit taal.js.
 for(const pad of [...SCRIPTS,`${C}data-panel-model.js`,'app/kompas.html'])assert.doesNotMatch(lees(pad),/nl-BE|en-GB|toLocale(?:Date)?String\(/,pad);
 // Sinds 22/12/2026 volle getallen ("32.489 kg", niet "32,5k"), met de punt en de komma van de taal.
 assert.ok(paneel.includes('const kilo=n=>`${cijfer(n,0)} kg`;'));assert.match(lees(`${C}progressie-tekst.js`),/import \{[^}]*\bgetal\b[^}]*\} from '\.\.\/\.\.\/ui\/taal\.js';/);assert.doesNotMatch(paneel,/\)\}k`/);
 // De server en het coachportaal laden deze modellen ook: ze blijven Nederlands en halen taal.js er niet bij.
 for(const pad of [`${C}kompas-model.js`,`${C}kompas-advice-model.js`,`${C}kompas-targets-model.js`,'assets/features/coach/program-domain.js','assets/features/coach/kompas.js'])assert.doesNotMatch(lees(pad),/taal\.js|\bt\(/,pad);
 // De pagina's waar een paneel staat, zijn alleen aangeraakt waar het niet anders kon: de melding bij een ongeldig doel.
 const voeding=lees('app/voeding.html');
 assert.ok(voeding.includes("import { doelFout } from '/assets/features/client/kompas-tekst.js';"));
 assert.ok(voeding.includes('const tekst = doelFout(err.message);'));assert.ok(voeding.includes("st.textContent = tekst; st.dataset.error = 'true'; knop.disabled = false; doelenVragen();"));
 // Op Voeding staat sinds 22/12/2026 (nr. 26) één rij naar Progressie, met AI-advies en Jouw MDK'tje eronder.
 assert.doesNotMatch(voeding,/mountDataPanel/);
 const rij=lees(`${C}voeding-kompas.js`);
 assert.ok(rij.includes('href="/app/progressie.html?deel=voeding&van=voeding"'));assert.ok(rij.includes("wireAdvice({section:'voeding',userId,"));
 assert.ok(rij.includes('aria-label="Kompas"'),'de naam Kompas blijft staan');
 // Op Training staat sinds 22/12/2026 (nr. 26) één rij naar Progressie in de plaats van het paneel.
 assert.doesNotMatch(lees('app/programma.html'),/mountDataPanel/);
 assert.ok(lees('app/programma.html').includes('href="/app/progressie.html?deel=training&van=training"'));
 // Het Dagboek zelf draagt sinds 22/12/2026 geen paneel meer: enkel één rij met het advies, en alleen als Kompas aanstaat.
 const kaart=lees('assets/features/client/pagina-daglog.js');
 assert.doesNotMatch(kaart+lees('app/daglog.html'),/mountDataPanel/);
 assert.match(kaart,/if\(\(await kompas\)\?\.enabled\)\(await import\('\/assets\/features\/client\/dagboek-advies\.js'\)\)\.toonDagboekAdvies\(\{plaats:\$\('advies'\),userId\}\);/);
});
