import test from 'node:test';
import assert from 'node:assert/strict';
import {workoutOptions,lineIsEmpty,validateWorkoutEntry,buildWorkoutRow,seedSetRows,syncSetRows,summarizeSetRows,setRowIsEmpty,setCount,parsedSetCount,previousForLine,previousSetHint,historyForLine} from '../assets/features/coach/workout-entry-model.js';
import {readFileSync} from 'node:fs';

const programs=[{id:1,data:{program_id:'p1',program_name:'Kracht 3x',workouts:[
 {workout_id:'w1',workout_name:'Dag 1 Push',exercises:[{exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:4,reps_target:'6–8'},{exercise_id:'ex_002',exercise_name:'Schouderdrukken',sets:3,reps_target:'8–10'}]},
 {workout_id:'w2',workout_name:'Dag 2 Pull',exercises:[]},
]}}];

test('de workoutkiezer toont elke workout van elk programma met zijn oefeningen',()=>{
 const options=workoutOptions(programs);
 assert.equal(options.length,2);
 assert.deepEqual({label:options[0].label,programId:options[0].programId,workoutId:options[0].workoutId},{label:'Kracht 3x · Dag 1 Push',programId:'p1',workoutId:'w1'});
 assert.deepEqual(options[0].exercises[0],{exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:4,reps_target:'6–8'});
 assert.deepEqual(options[1].exercises,[]);
 assert.deepEqual(workoutOptions([]),[]);assert.deepEqual(workoutOptions(null),[]);
});

test('een lege regel telt niet mee, zodat een deels uitgevoerde workout gewoon werkt',()=>{
 assert.equal(lineIsEmpty({exercise_name:'Bankdrukken'}),true);
 // Voorgevulde sets uit het programma maken een regel niet "gedaan".
 assert.equal(lineIsEmpty({exercise_name:'Bankdrukken',sets:'3'}),true);
 assert.equal(lineIsEmpty({exercise_name:'Bankdrukken',sets:'3',reps:'8'}),false);
 assert.equal(lineIsEmpty({exercise_name:'Bankdrukken',kg:'60'}),false);
 const sets=validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:'2',reps:'8',kg:'60'},
  {exercise_id:'ex_002',exercise_name:'Schouderdrukken',sets:'2'},
 ]});
 assert.equal(sets.length,2);
 assert.deepEqual(sets.map(s=>s.set_num),[1,2]);
 assert.deepEqual(sets[0],{exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:1,reps:8,weight_kg:60,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''});
});

test('sets worden uitgeschreven per set, met komma-invoer en optionele RPE',()=>{
 const sets=validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:'3',reps:'8',kg:'62,5',rpe:'8',notes:' laatste set zwaar '},
 ]});
 assert.equal(sets.length,3);
 assert.deepEqual(sets.map(s=>s.weight_kg),[62.5,62.5,62.5]);
 assert.equal(sets[2].rpe,8);assert.equal(sets[2].set_num,3);assert.equal(sets[0].notes,'laatste set zwaar');
});

test('onbruikbare invoer wordt geweigerd met een leesbare melding',()=>{
 const ok={date:'2026-09-12',today:'2026-09-12',lines:[{exercise_name:'Bankdrukken',sets:'3',reps:'8',kg:'60'}]};
 assert.throws(()=>validateWorkoutEntry({...ok,date:''}),/geldige datum/);
 assert.throws(()=>validateWorkoutEntry({...ok,date:'2026-09-13'}),/toekomst/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[]}),/minstens één oefening/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'',sets:'3',reps:'8',kg:'60'}]}),/oefening nodig/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'Squat',sets:'0',reps:'8',kg:'60'}]}),/tussen 1 en 20/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'Squat',sets:'2,5',reps:'8',kg:'60'}]}),/tussen 1 en 20/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'Squat',sets:'3',reps:'0',kg:'60'}]}),/Squat: Typ de herhalingen als een heel getal/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'Squat',sets:'3',reps:'8',kg:''}]}),/Squat: Typ het gewicht in kg/);
 assert.throws(()=>validateWorkoutEntry({...ok,lines:[{exercise_name:'Squat',sets:'3',reps:'8',kg:'60',rpe:'11'}]}),/Squat: Typ hoe zwaar het was, van 1 tot 10/);
});

test('de rij heeft exact de vorm die de klant-app zelf ook schrijft',()=>{
 const row=buildWorkoutRow({
  userId:'11111111-1111-4111-8111-111111111111',date:'2026-09-11',today:'2026-09-12',
  requestId:'22222222-2222-4222-8222-222222222222',
  workout:{programId:'p1',workoutId:'w1',workoutName:'Dag 1 Push'},
  lines:[{exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:'1',reps:'8',kg:'60'}],
 });
 assert.equal(row.user_id,'11111111-1111-4111-8111-111111111111');
 assert.equal(row.log_date,'2026-09-11');
 assert.equal(row.request_id,'22222222-2222-4222-8222-222222222222');
 assert.deepEqual(Object.keys(row.data).sort(),['datum','logged_by','program_id','sets','workout_id','workout_name']);
 assert.equal(row.data.logged_by,'coach');
 assert.equal(row.data.workout_name,'Dag 1 Push');
 assert.deepEqual(Object.keys(row.data.sets[0]).sort(),['exercise_id','exercise_name','notes','original_exercise_id','original_exercise_name','reps','rpe','set_num','weight_kg']);
 // Zonder gekozen workout blijft het een losse training, niet een lege verwijzing naar een programma.
 const los=buildWorkoutRow({userId:'u',date:'2026-09-11',today:'2026-09-12',requestId:'r',workout:null,lines:[{exercise_name:'Roeien',sets:'1',reps:'10',kg:'0'}]});
 assert.deepEqual({p:los.data.program_id,w:los.data.workout_id,n:los.data.workout_name},{p:'',w:'',n:'Losse training'});
});

test('uitvouwen geeft elke set zijn eigen regel, voorgevuld met wat er al stond',()=>{
 assert.equal(setCount({sets:'4'}),4);
 assert.equal(setCount({sets:''}),1);      // niets ingevuld: één regel om mee te beginnen
 assert.equal(setCount({sets:'0'}),1);
 assert.equal(setCount({sets:'99'}),1);    // buiten 1-20 is geen bruikbaar aantal: niet 99 regels openklappen
 assert.equal(setCount({sets:'20'}),20);
 assert.deepEqual(seedSetRows({sets:'3',reps:'8',kg:'60',rpe:''}),[
  {reps:'8',kg:'60',rpe:''},{reps:'8',kg:'60',rpe:''},{reps:'8',kg:'60',rpe:''},
 ]);
 // Meer sets voegt lege regels toe; ingevulde regels blijven altijd staan.
 const line={sets:'3',setRows:[{reps:'8',kg:'60',rpe:''},{reps:'7',kg:'60',rpe:''}]};
 assert.deepEqual(syncSetRows(line),[{reps:'8',kg:'60',rpe:''},{reps:'7',kg:'60',rpe:''},{reps:'',kg:'',rpe:''}]);
 // Minder sets snijdt enkel lege regels weg: ingevulde sets sneuvelen nooit stilzwijgend.
 assert.deepEqual(syncSetRows({...line,sets:'1'}),[{reps:'8',kg:'60',rpe:''},{reps:'7',kg:'60',rpe:''}]);
 assert.deepEqual(syncSetRows({sets:'1',setRows:[{reps:'8',kg:'60',rpe:''},{reps:'',kg:'',rpe:''}]}),[{reps:'8',kg:'60',rpe:''}]);
 // Een leeggemaakt of onleesbaar veld laat de regels ongemoeid in plaats van ze te wissen.
 assert.equal(parsedSetCount({sets:'4'}),4);
 for(const raw of ['','  ','0','2,5','abc','21']) assert.equal(parsedSetCount({sets:raw}),null,`"${raw}" is geen bruikbaar aantal`);
 assert.deepEqual(syncSetRows({sets:'',setRows:line.setRows}),line.setRows);
 assert.deepEqual(syncSetRows({sets:'abc',setRows:line.setRows}),line.setRows);
 // Uitvouwen na "Zelfde voor elke set" vertrekt van de snelle velden, niet van oude setregels.
 assert.deepEqual(seedSetRows({perSet:false,sets:'2',reps:'10',kg:'80',rpe:'',setRows:[{reps:'8',kg:'60',rpe:''}]}),
  [{reps:'10',kg:'80',rpe:''},{reps:'10',kg:'80',rpe:''}]);
 assert.equal(setRowIsEmpty({reps:'',kg:'',rpe:''}),true);
 assert.equal(setRowIsEmpty({reps:'8',kg:'',rpe:''}),false);
});

test('een per set ingevulde oefening bewaart elke set apart',()=>{
 const sets=validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:'4',perSet:true,setRows:[
   {reps:'8',kg:'60',rpe:'7'},{reps:'8',kg:'60',rpe:'8'},{reps:'7',kg:'62,5',rpe:'9'},{reps:'',kg:'',rpe:''},
  ]},
 ]});
 // De vierde set bleef leeg en telt niet mee; de nummering blijft aaneensluitend.
 assert.equal(sets.length,3);
 assert.deepEqual(sets.map(s=>s.set_num),[1,2,3]);
 assert.deepEqual(sets.map(s=>s.reps),[8,8,7]);
 assert.deepEqual(sets.map(s=>s.weight_kg),[60,60,62.5]);
 assert.deepEqual(sets.map(s=>s.rpe),[7,8,9]);
 // Een fout wijst de set aan waar ze staat.
 assert.throws(()=>validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_name:'Squat',sets:'2',perSet:true,setRows:[{reps:'8',kg:'60'},{reps:'x',kg:'60'}]},
 ]}),/Squat, set 2: Typ de herhalingen als een heel getal/);
 // De melding noemt het setnummer uit het formulier, ook als eerdere sets leeg bleven.
 assert.throws(()=>validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_name:'Squat',sets:'3',perSet:true,setRows:[{reps:'',kg:'',rpe:''},{reps:'',kg:'',rpe:'8'},{reps:'8',kg:'60'}]},
 ]}),/Squat, set 2: Typ de herhalingen als een heel getal/);
 // Een uitgevouwen oefening waar niets staat telt als leeg.
 assert.equal(lineIsEmpty({exercise_name:'Squat',sets:'3',perSet:true,setRows:[{reps:'',kg:'',rpe:''}]}),true);
 assert.equal(lineIsEmpty({exercise_name:'Squat',sets:'3',perSet:true,setRows:[{reps:'8',kg:'',rpe:''}]}),false);
 assert.throws(()=>validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_name:'Squat',sets:'3',perSet:true,setRows:[{reps:'',kg:'',rpe:''}]},
 ]}),/minstens één oefening/);
});

test('de samenvatting toont de reeks kort, en per set zodra het gewicht verschilt',()=>{
 assert.equal(summarizeSetRows({setRows:[{reps:'8',kg:'60'},{reps:'8',kg:'60'},{reps:'7',kg:'60'}]}),'8·8·7 × 60 kg');
 assert.equal(summarizeSetRows({setRows:[{reps:'8',kg:'60'},{reps:'6',kg:'70'}]}),'8×60 · 6×70');
 assert.equal(summarizeSetRows({setRows:[{reps:'',kg:'',rpe:''}]}),'');
 assert.equal(summarizeSetRows({}),'');
 // Zonder gewicht geen spookgetal: enkel de herhalingen.
 assert.equal(summarizeSetRows({setRows:[{reps:'6',kg:''}]}),'6');
 assert.equal(summarizeSetRows({setRows:[{reps:'8',kg:'60'},{reps:'8',kg:''}]}),'8×60 · 8×?');
});

test('snelle invoer en invoer per set kunnen in dezelfde workout naast elkaar staan',()=>{
 const row=buildWorkoutRow({
  userId:'u',date:'2026-09-12',today:'2026-09-12',requestId:'r',workout:null,
  lines:[
   {exercise_name:'Bankdrukken',sets:'2',reps:'8',kg:'60'},
   {exercise_name:'Dips',sets:'2',perSet:true,setRows:[{reps:'10',kg:'0'},{reps:'8',kg:'0'}]},
  ],
 });
 assert.deepEqual(row.data.sets.map(s=>`${s.exercise_name} ${s.set_num}:${s.reps}x${s.weight_kg}`),
  ['Bankdrukken 1:8x60','Bankdrukken 2:8x60','Dips 1:10x0','Dips 2:8x0']);
});


// Whiteboard 30/10, punten 20-22: vorige prestatie, voorbeeldwaarden en de wissel.
const historyRows=[
 {id:1,log_date:'2026-10-01',created_at:'2026-10-01T10:00:00Z',data:{sets:[
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:1,reps:8,weight_kg:60,rpe:7},
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:2,reps:7,weight_kg:60,rpe:8},
 ]}},
 {id:2,log_date:'2026-10-15',created_at:'2026-10-15T10:00:00Z',data:{sets:[
  {exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:1,reps:9,weight_kg:62.5,rpe:null},
  {exercise_id:'',exercise_name:'Roeien losse kabel',set_num:1,reps:12,weight_kg:40,rpe:null},
 ]}},
];

test('de vorige prestatie matcht op oefening-id, en op naam voor vrij getypte regels',()=>{
 const byId=previousForLine(historyRows,{exercise_id:'ex_001',exercise_name:'Bankdrukken'});
 assert.equal(byId.date,'2026-10-15');
 assert.deepEqual(byId.sets.map(s=>s.weight_kg),[62.5]);
 // Vrij getypt zonder id: de naam telt, hoofdletters niet.
 const byName=previousForLine(historyRows,{exercise_id:'',exercise_name:'roeien LOSSE kabel'});
 assert.equal(byName.date,'2026-10-15');
 assert.equal(byName.sets[0].weight_kg,40);
 // Een onbekende id valt terug op de naam, zodat oude vrije-tekstlogs blijven tellen.
 const fallback=previousForLine(historyRows,{exercise_id:'ex_999',exercise_name:'Roeien losse kabel'});
 assert.equal(fallback?.sets[0].weight_kg,40);
 assert.equal(previousForLine(historyRows,{exercise_id:'',exercise_name:''}),null);
 assert.equal(previousForLine(historyRows,{exercise_id:'ex_404',exercise_name:'Nieuw ding'}),null);
 assert.equal(previousForLine(null,{exercise_id:'ex_001'}),null);
});

test('de voorbeeldwaarde volgt de set van de vorige sessie en klemt op de laatste',()=>{
 const previous=previousForLine(historyRows,{exercise_id:'ex_001'});
 assert.equal(previous.date,'2026-10-15');
 assert.deepEqual(previousSetHint(previous,0),{reps:'9',kg:'62.5',rpe:''});
 // Meer sets dan vorige keer: de laatste bekende set blijft de hint.
 assert.deepEqual(previousSetHint(previous,5),{reps:'9',kg:'62.5',rpe:''});
 const ouder=previousForLine([historyRows[0]],{exercise_id:'ex_001'});
 assert.deepEqual(previousSetHint(ouder,1),{reps:'7',kg:'60',rpe:'8'});
 assert.equal(previousSetHint(null,0),null);
});

test('een gewisselde oefening bewaart het origineel precies zoals de klant-app dat doet',()=>{
 const sets=validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_id:'ex_007',exercise_name:'Leg press',sets:'2',reps:'10',kg:'120',
   original_exercise_id:'ex_003',original_exercise_name:'Squat',notes:'knie ontzien'},
 ]});
 assert.equal(sets.length,2);
 assert.deepEqual(sets[0],{exercise_id:'ex_007',exercise_name:'Leg press',set_num:1,reps:10,weight_kg:120,rpe:null,
  notes:'[Gewisseld van: Squat] knie ontzien',original_exercise_id:'ex_003',original_exercise_name:'Squat'});
 // Zonder wissel geen marker en lege originele velden.
 const gewoon=validateWorkoutEntry({date:'2026-09-12',today:'2026-09-12',lines:[
  {exercise_name:'Squat',sets:'1',reps:'8',kg:'80'},
 ]});
 assert.deepEqual({notes:gewoon[0].notes,id:gewoon[0].original_exercise_id,name:gewoon[0].original_exercise_name},{notes:'',id:'',name:''});
});

// --- historiek per oefening achter het agenda-icoon (18/11/2026) ---
test('de historiek van een regel: elke sessie met die oefening, de nieuwste eerst, zoals de vorige prestatie',()=>{
 const perId=historyForLine(historyRows,{exercise_id:'ex_001',exercise_name:'Bankdrukken'});
 assert.deepEqual(perId.map(s=>[s.date,s.sets.length]),[['2026-10-15',1],['2026-10-01',2]]);
 assert.deepEqual(perId[0],previousForLine(historyRows,{exercise_id:'ex_001',exercise_name:'Bankdrukken'}),'"Vorige keer" is de eerste regel van de historiek');
 // Vrij getypt: op naam, zonder op hoofdletters te letten.
 const opNaam=historyForLine(historyRows,{exercise_id:'',exercise_name:'roeien LOSSE kabel'});
 assert.deepEqual(opNaam.map(s=>s.date),['2026-10-15']);assert.equal(opNaam[0].sets[0].weight_kg,40);
 // Een onbekend id valt terug op de naam; niets ingevuld of niets gevonden geeft een lege lijst.
 assert.equal(historyForLine(historyRows,{exercise_id:'ex_999',exercise_name:'Roeien losse kabel'}).length,1);
 assert.deepEqual(historyForLine(historyRows,{exercise_id:'',exercise_name:''}),[]);
 assert.deepEqual(historyForLine(historyRows,{exercise_id:'ex_404',exercise_name:'Bestaat niet'}),[]);
 assert.deepEqual(historyForLine(null,{exercise_id:'ex_001'}),[]);
 // Een grens op het aantal sessies.
 const veel=Array.from({length:30},(_,i)=>({id:i,log_date:`2026-09-${String(i+1).padStart(2,'0')}`,data:{sets:[{exercise_id:'ex_001',reps:5,weight_kg:50+i}]}}));
 assert.equal(historyForLine(veel,{exercise_id:'ex_001'}).length,20);
 assert.equal(historyForLine(veel,{exercise_id:'ex_001'},{limit:3}).length,3);
 assert.equal(historyForLine(veel,{exercise_id:'ex_001'})[0].date,'2026-09-30');
});

test('het logpaneel heeft per oefening het agenda-icoon van de klant-app',()=>{
 const coach=readFileSync(new URL('../assets/features/coach/client.js',import.meta.url),'utf8'),klant=readFileSync(new URL('../assets/features/client/pagina-workout.js',import.meta.url),'utf8');
 // Dezelfde tekening als de historiek-knop op de trainingspagina van de klant (daar met wat rondere hoeken).
 const tekening=/<rect x="3" y="5" width="18" height="16" rx="[23]"[^>]*>(?:<\/rect>)?<path d="M3 10h18M8 3v4M16 3v4"/;
 assert.match(coach,tekening);assert.match(klant,tekening);
 assert.match(coach,/data-history-line="\$\{index\}" aria-label="Historiek van deze oefening" title="Historiek"/);
 assert.match(coach,/const sessies=historyForLine\(state\.data\.workouts\|\|\[\],line\),record=heaviestSet\(sessies\);/);
});

