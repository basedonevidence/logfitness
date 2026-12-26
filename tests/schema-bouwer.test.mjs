import test from 'node:test';
import assert from 'node:assert/strict';
import {openSchema,openTraining,verwissel,schemaKlaar,voorschrift,toonHerhalingen,toonGetal,toonVak,leesGetal,leesHerhalingen,leesVak,vakFout,oefeningFout,trainingFout,schemaFoutPlaats,OEFENING_VAKKEN} from '../assets/features/coach/schema-model.js';
import {duplicateProgram,duplicateWorkout,moveItem,prescribeExercise,newWorkout,validateProgramDraft,datumVoluit} from '../assets/features/coach/program-domain.js';

// De schemabouwer (nr. 33, 22/12/2026). De harde eis: een schema laden, één ding wijzigen en bewaren, en al de rest is
// letterlijk gelijk, ook de rusttijd en andere velden die nergens in beeld staan.
const ids=()=>{let n=0;return()=>`nieuw-${++n}`;};
// Een schema zoals er echt bestaan: uit de vroegere app, met velden die de bouwer niet kent, lege waarden in alle
// vormen (null, '' en gewoon afwezig), een gewicht als tekst en een spatie te veel.
const bewaard=()=>({
 program_id:'sch-2024',program_name:'Full body, 3 dagen',status:'actief',start_date:'2026-09-09',end_date:null,description:'Rustig opbouwen ',legacy_status:'voorstel',
 kleur:{rand:'geel',lagen:[1,2,3]},weeks_total:'',
 workouts:[
  {workout_id:'w-a',workout_name:'Full Body A',workout_focus:'Squat en drukken',duration_min:60,rpe_range:'7–9',plaats:{zaal:2},exercises:[
   {exercise_id:'ex_003',exercise_name:'Back Squat (Barbell)',spiergroep:'benen',equipment:'barbell',sets:3,reps_target:'6–8',weight_target_kg:85,rest_seconds:150,rpe_target:8,notes:'Rustig zakken',exercise_order:1,set_targets:[{reps:8,kg:80,rpe:null},{reps:6,kg:85,rpe:8}]},
   {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:3,reps_target:'8-12',weight_target_kg:'62.5',rest_seconds:null,rpe_target:null,notes:'',exercise_order:2},
   {exercise_id:'custom:band',exercise_name:'Band wandelen ',sets:2,reps_target:'30 sec',exercise_order:3,eigen:'blijft'},
  ]},
  {workout_id:'w-b',workout_name:'Full Body B',exercises:[
   {exercise_id:'ex_010',exercise_name:'Leg Curl',sets:3,reps_target:'10',weight_target_kg:null,rest_seconds:90},
  ]},
  {workout_id:'w-c',workout_name:'Full Body C',workout_focus:'',duration_min:null,rpe_range:'',exercises:[
   {exercise_id:'ex_020',exercise_name:'Lateral Raise',sets:4,reps_target:'12–15',weight_target_kg:0,rest_seconds:'',rpe_target:7.5,notes:null},
  ]},
 ],
});
// Elk verschil tussen twee waarden, met zijn plaats. Ook een veld dat erbij kwam of wegviel is een verschil.
function verschillen(a,b,pad=''){
 if(a===b)return [];
 const object=w=>w!==null&&typeof w==='object';
 if(!object(a)||!object(b)||Array.isArray(a)!==Array.isArray(b))return [pad];
 return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>!(k in a)||!(k in b)?[`${pad}/${k}`]:verschillen(a[k],b[k],`${pad}/${k}`));
}
const bewaar=wijzig=>{const geladen=bewaard(),klad=openSchema(geladen);wijzig?.(klad);const uit=schemaKlaar(klad);assert.deepEqual(geladen,bewaard(),'wat geladen is, blijft onaangeroerd');return uit;};

test('laden en bewaren zonder iets te wijzigen: letterlijk hetzelfde schema',()=>{
 assert.deepEqual(verschillen(bewaard(),bewaar()),[]);
 assert.equal(JSON.stringify(bewaar()),JSON.stringify(bewaard()),'zelfs de volgorde van de velden');
});

test('één ding wijzigen: enkel dat verandert, en de rusttijd en alle andere velden gaan letterlijk mee',()=>{
 const ex='/workouts/0/exercises/0';
 // Zoals het vakje op gsm het geeft (een getal), en zoals een vakje op de computer het geeft (tekst).
 const gevallen=[
  [`${ex}/sets`,k=>{k.workouts[0].exercises[0].sets=4;},4],[`${ex}/sets`,k=>{k.workouts[0].exercises[0].sets='4';},4],
  [`${ex}/reps_target`,k=>{k.workouts[0].exercises[0].reps_target='5';},'5'],
  [`${ex}/weight_target_kg`,k=>{k.workouts[0].exercises[0].weight_target_kg=87.5;},87.5],[`${ex}/weight_target_kg`,k=>{k.workouts[0].exercises[0].weight_target_kg='87.5';},87.5],
  [`${ex}/weight_target_kg`,k=>{k.workouts[0].exercises[0].weight_target_kg=null;},null],
  [`${ex}/rpe_target`,k=>{k.workouts[0].exercises[0].rpe_target=9;},9],
  [`${ex}/notes`,k=>{k.workouts[0].exercises[0].notes='Hou je borst hoog';},'Hou je borst hoog'],
  ['/workouts/0/exercises/2/exercise_name',k=>{k.workouts[0].exercises[2].exercise_name='Zijwaarts wandelen';},'Zijwaarts wandelen'],
  ['/workouts/0/exercises/1/weight_target_kg',k=>{k.workouts[0].exercises[1].weight_target_kg=65;},65],
  ['/workouts/0/workout_name',k=>{k.workouts[0].workout_name='Dag A';},'Dag A'],['/workouts/0/workout_focus',k=>{k.workouts[0].workout_focus='Benen';},'Benen'],
  ['/workouts/0/duration_min',k=>{k.workouts[0].duration_min=45;},45],['/workouts/0/rpe_range',k=>{k.workouts[0].rpe_range='6–8';},'6–8'],
  ['/program_name',k=>{k.program_name='Sterk in drie dagen';},'Sterk in drie dagen'],['/status',k=>{k.status='pauze';},'pauze'],['/description',k=>{k.description='Nieuw';},'Nieuw'],
 ];
 for(const [pad,wijzig,waarde] of gevallen){
  const uit=bewaar(wijzig);
  assert.deepEqual(verschillen(bewaard(),uit),[pad],pad);
  assert.deepEqual(pad.split('/').slice(1).reduce((o,k)=>o[k],uit),waarde,pad);
 }
 // Een veld dat er nog niet stond, komt er pas bij als je het invult.
 assert.deepEqual(verschillen(bewaard(),bewaar(k=>{k.workouts[1].exercises[0].rpe_target=8;})),['/workouts/1/exercises/0/rpe_target']);
 assert.deepEqual(verschillen(bewaard(),bewaar(k=>{k.workouts[1].workout_focus='';k.workouts[1].duration_min='';k.workouts[1].exercises[0].notes='';})),[]);
 // Iets typen en het weer terugzetten is niets wijzigen, ook niet met een komma (gsm) of als tekst (computer).
 assert.deepEqual(verschillen(bewaard(),bewaar(k=>{Object.assign(k.workouts[0].exercises[0],{sets:'3',weight_target_kg:leesGetal('85,0'),rpe_target:'8.0'});k.workouts[0].exercises[1].weight_target_kg=62.5;k.workouts[0].duration_min='60';})),[]);
});

test('volgorde, verwijderen, toevoegen, verwisselen en kopiëren: elke andere oefening blijft letterlijk dezelfde',()=>{
 const [a,b,c]=bewaard().workouts[0].exercises;
 const lijst=wijzig=>bewaar(wijzig).workouts[0].exercises;
 assert.deepEqual(lijst(k=>{k.workouts[0].exercises=moveItem(k.workouts[0].exercises,2,0);}),[c,a,b]);
 assert.deepEqual(lijst(k=>{k.workouts[0].exercises.splice(1,1);}),[a,c]);
 assert.deepEqual(bewaar(k=>{k.workouts=moveItem(k.workouts,2,0);}).workouts.map(w=>w.workout_id),['w-c','w-a','w-b']);
 assert.deepEqual(bewaar(k=>{k.workouts=moveItem(k.workouts,2,0);}).workouts.toSorted((x,y)=>x.workout_id.localeCompare(y.workout_id)),bewaard().workouts);
 // Erbij: de nieuwe staat achteraan, de rest is onaangeroerd.
 const erbij=lijst(k=>{k.workouts[0].exercises.push(prescribeExercise({id:'ex_099',name_nl:'Plank',spiergroep:'buik',equipment:''}));});
 assert.deepEqual(erbij.slice(0,3),[a,b,c]);assert.equal(erbij[3].exercise_id,'ex_099');
 // Verwisseld: alleen wat bij de oefening zelf hoort verandert; sets, kg, rust, notitie en onbekende velden blijven.
 const anders=lijst(k=>{const oud=k.workouts[0].exercises[0];k.workouts[0].exercises[0]=verwissel(prescribeExercise({id:'ex_050',name_nl:'Front Squat',spiergroep:'benen',equipment:'barbell'},oud),oud);});
 assert.deepEqual(anders,[{...a,exercise_id:'ex_050',exercise_name:'Front Squat'},b,c]);
 // Een kopie van een training of van een heel schema draagt alles mee, met een eigen id en naam.
 const metKopie=bewaar(k=>{k.workouts.splice(1,0,openTraining(duplicateWorkout(k.workouts[0],ids())));}).workouts;
 assert.deepEqual(metKopie[1],{...bewaard().workouts[0],workout_id:'nieuw-1',workout_name:'Full Body A (kopie)'});
 assert.deepEqual([metKopie[0],...metKopie.slice(2)],bewaard().workouts);
 const kopie=duplicateProgram(bewaard(),ids()),verwacht=structuredClone(kopie);
 assert.deepEqual(schemaKlaar(openSchema(kopie)),verwacht);assert.equal(kopie.program_name,'Full body, 3 dagen (kopie)');
});

test('wat de datalaag enkel als getal aanneemt, gaat als getal mee; een nieuw schema krijgt de gewone controle',()=>{
 const geladen=bewaard();Object.assign(geladen.workouts[0].exercises[0],{sets:'3',rest_seconds:'150',rpe_target:'8'});geladen.workouts[0].duration_min='60';
 const oefening=schemaKlaar(openSchema(geladen)).workouts[0];
 assert.deepEqual([oefening.duration_min,oefening.exercises[0].sets,oefening.exercises[0].rest_seconds,oefening.exercises[0].rpe_target],[60,3,150,8]);
 const nieuw={program_id:'p',program_name:' Nieuw ',status:'concept',workouts:[{...newWorkout(ids()),exercises:[prescribeExercise({id:'x',name_nl:'Plank'})]}]};
 assert.deepEqual(schemaKlaar(nieuw),validateProgramDraft(nieuw));
 // Een fout houdt het bewaren tegen, zoals vroeger.
 for(const wijzig of [k=>{k.workouts[0].exercises[0].sets='';},k=>{k.workouts[0].exercises[0].weight_target_kg='veel';},k=>{k.program_name=' ';},k=>{k.workouts[1].exercises=[];}])assert.throws(()=>bewaar(wijzig));
});

test('de zin onder een oefening',()=>{
 const zin=(sets,reps_target,weight_target_kg)=>voorschrift({sets,reps_target,weight_target_kg});
 assert.equal(zin(3,'6–8',85),'3 sets van 6 tot 8, 85 kg');
 assert.equal(zin(3,'6-8',62.5),'3 sets van 6 tot 8, 62,5 kg');
 assert.equal(zin(3,'6 tot 8','62.5'),'3 sets van 6 tot 8, 62,5 kg');
 assert.equal(zin(3,'10'),'3 sets van 10');
 assert.equal(zin(1,'10',null),'1 set van 10');
 assert.equal(zin(2,'30 sec',''),'2 sets van 30 seconden');
 assert.equal(zin(3,'30–45 s'),'3 sets van 30 tot 45 seconden');
 assert.equal(zin(1,'20 min'),'1 set, 20 min');
 assert.equal(zin(3,'AMRAP',20),'3 sets, AMRAP, 20 kg');
 assert.equal(zin(3,'10',0),'3 sets van 10, 0 kg');
 // Zolang er iets ontbreekt, staat er geen zin: de rij zegt dan wat er ontbreekt.
 for(const [sets,reps] of [[null,'10'],['','10'],[3,''],[3,null],['drie','10'],[0,'10']])assert.equal(zin(sets,reps),'');
 // Engels: Kompas geeft zijn eigen woorden en de punt mee.
 const en={t:(tekst,w)=>({'{van} tot {tot}':'{van} to {tot}','{sets} van {herhalingen}':'{sets} of {herhalingen}'}[tekst]||tekst).replace(/\{(\w+)\}/g,(_,n)=>w[n]),meervoud:(n,een,meer)=>(n===1?een:meer).replace('{n}',n),komma:'.'};
 assert.equal(voorschrift({sets:3,reps_target:'6–8',weight_target_kg:62.5},en),'3 sets of 6 to 8, 62.5 kg');
});

test('wat je in een vakje typt: komma of punt, "8 tot 12" of 8-12, en leeg is leeg',()=>{
 assert.deepEqual(['62,5','62.5','85',' 85 kg','',null,'veel','6-8'].map(leesGetal),[62.5,62.5,85,85,null,null,'veel','6-8']);
 assert.deepEqual([62.5,'62.5',85,0,null,undefined,''].map(w=>toonGetal(w)),['62,5','62,5','85','0','','','']);assert.equal(toonGetal(62.5,'.'),'62.5');
 assert.deepEqual(['8 tot 12','8-12','8 – 12','8à12','8 to 12','10','AMRAP','8-10 per been',' '].map(leesHerhalingen),['8–12','8–12','8–12','8–12','8–12','10','AMRAP','8-10 per been','']);
 assert.deepEqual(['8–12','8-12','10','30 sec',null].map(w=>toonHerhalingen(w)),['8 tot 12','8 tot 12','10','30 sec','']);
 // Per veld: wat er in het vakje staat, en wat het vakje weer in het schema zet. Heen en terug is hetzelfde.
 for(const [veld,bewaard,inVak] of [['reps_target','8–12','8 tot 12'],['rpe_range','7–9','7 tot 9'],['rpe_range','7,5','7,5'],['weight_target_kg',62.5,'62,5'],['rpe_target',7.5,'7,5'],['duration_min',45,'45'],['sets',3,'3'],['notes','Rug recht – 2-3 tellen','Rug recht – 2-3 tellen'],['workout_name','Dag 1-2','Dag 1-2']]){
  assert.equal(toonVak(veld,bewaard),inVak,veld);assert.equal(leesVak(veld,inVak),bewaard,veld);
 }
 for(const veld of ['weight_target_kg','rpe_target','duration_min','reps_target','rpe_range','notes'])for(const niets of [null,undefined,''])assert.equal(toonVak(veld,niets),'',veld);
 assert.deepEqual([leesVak('weight_target_kg',''),leesVak('rpe_range',''),leesVak('rpe_range','7,5 tot 9'),leesVak('duration_min','een uur')],[null,'','7,5–9','een uur']);
});

test('de datum bij een programma: voluit, met het jaar erbij als het niet dit jaar is, op de kalender van België',()=>{
 assert.equal(datumVoluit('2026-12-22T10:00:00Z','2026-12-31'),'22 december');
 assert.equal(datumVoluit('2025-03-01T10:00:00Z','2026-12-31'),'1 maart 2025');
 assert.equal(datumVoluit('2026-12-22T10:00:00Z'),'22 december 2026');
 assert.equal(datumVoluit('2026-12-21T23:30:00Z','2026-12-31'),'22 december','een uur na middernacht bij ons');
 for(const leeg of [null,undefined,'','geen datum'])assert.equal(datumVoluit(leeg,'2026-12-31'),'');
});

test('wat er nog ontbreekt: per vakje een zin die zegt wat je moet typen, en de eerste plaats waar iets mist',()=>{
 for(const [veld,goed,fout,zin] of [
  ['sets',[1,3,30,'3'],[null,'',0,31,2.5,'drie'],'Typ het aantal sets, bijvoorbeeld 3.'],
  ['reps_target',['10','8–12','AMRAP'],['',' ',null,'x'.repeat(41)],'Typ de herhalingen, bijvoorbeeld 8 tot 12.'],
  ['weight_target_kg',[null,'',0,62.5,1500,'62.5'],[-1,1501,'veel'],'Typ het gewicht in kg, bijvoorbeeld 62,5.'],
  ['rpe_target',[null,'',1,7.5,10],[0,11,'zwaar'],'Typ een cijfer van 1 tot 10, bijvoorbeeld 8.'],
  ['exercise_name',['Plank'],['',' ','x'.repeat(121)],'Typ een naam voor deze oefening.'],
  ['duration_min',[null,'',1,45,600,'60'],[0,601,12.5,'een uur'],'Typ het aantal minuten, bijvoorbeeld 45.'],
  ['rpe_range',[null,'','8','7–9','7-9','7,5–9'],['11','9–7','0','zwaar','7 tot 9'],'Typ een cijfer van 1 tot 10, bijvoorbeeld 8, of 7 tot 9.'],
 ]){for(const w of goed)assert.equal(vakFout(veld,w),'',`${veld}: ${w}`);for(const w of fout)assert.equal(vakFout(veld,w),zin,`${veld}: ${w}`);}
 assert.equal(schemaFoutPlaats(bewaard()),null);
 const plaats=wijzig=>{const p=bewaard();wijzig(p);const f=schemaFoutPlaats(p);return f&&[f.veld,f.wi,f.xi];};
 assert.deepEqual(plaats(p=>{p.program_name='';}),['program_name',undefined,undefined]);
 assert.deepEqual(plaats(p=>{p.workouts=[];}),['workouts',undefined,undefined]);
 assert.deepEqual(plaats(p=>{p.workouts[1].workout_name=' ';}),['workout_name',1,undefined]);
 assert.deepEqual(plaats(p=>{p.workouts[2].exercises=[];}),['exercises',2,undefined]);
 assert.deepEqual(plaats(p=>{p.workouts[0].exercises[2].sets='';p.workouts[1].exercises[0].reps_target='';}),['sets',0,2]);
 assert.equal(trainingFout({workout_name:'Dag 1',exercises:[]}).melding,'Voeg een oefening toe aan “Dag 1”.');
 for(const [veld,goed,fout] of [['duration_min',45,0],['rpe_range','7–9','9–7']]){const training=bewaard().workouts[0];assert.equal(trainingFout({...training,[veld]:goed}),null);assert.equal(trainingFout({...training,[veld]:fout}).veld,veld);}
 // Wat hier goed is, neemt de controle bij het bewaren ook aan, en omgekeerd (voor de vakjes die je ziet).
 for(const [veld,waarden] of Object.entries({sets:[null,'',0,1,30,31,2.5,'drie'],reps_target:['','8',' ','x'.repeat(41)],weight_target_kg:[null,0,1500,1501,-1,'veel'],rpe_target:[null,1,10,0,11,'zwaar'],exercise_name:['','Plank',' ','x'.repeat(121)]})){
  for(const w of waarden){const p=bewaard();p.workouts[0].exercises[0][veld]=w;let ok=true;try{validateProgramDraft(p);}catch{ok=false;}assert.equal(oefeningFout(p.workouts[0].exercises[0])===null,ok,`${veld}: ${w}`);}
 }
 assert.deepEqual(OEFENING_VAKKEN,['exercise_name','sets','reps_target','weight_target_kg','rpe_target']);
});
