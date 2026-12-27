import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {bewaarBackup} from '../gsm/scherm/backup.js';
import {aiSleutel,PLEK,zetAiSleutel} from '../gsm/scherm/sleutel.js';
import {maakStartschema,STARTKEUZES,STARTOEFENINGEN} from '../gsm/scherm/startschemas.js';
import {welkToestel} from '../gsm/scherm/welk-toestel.js';
import {ENGELS} from '../gsm/teksten.js';
import {maakToestel} from './helpers/gsm-toestel.mjs';

const lees=pad=>JSON.parse(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8')),{exercises:lijst}=lees('data/exercises.json');

test('elke oefening van het startschema bestaat, met een tekening en een video',()=>{
 const {oefeningen:videos}=lees('data/exercise-video/index.json'),er=pad=>existsSync(new URL(`../data/${pad}`,import.meta.url));
 assert.equal(STARTOEFENINGEN.length,17);
 for(const id of STARTOEFENINGEN){
  const rij=lijst.find(rij=>rij.id===id);assert.ok(rij,id);
  assert.ok(er(`exercise-art/${rij.art}.json`)||er(`oefening-beeld/${videos[id]}.jpg`),`${rij.name_nl}: tekening`);
  assert.ok(videos[id]&&er(`exercise-video/${videos[id]}.mp4`),`${rij.name_nl}: video`);
 }
});

test('het startschema: twee trainingen van vijf oefeningen, zonder gewicht, en de databank neemt het aan',async()=>{
 const {data,wie}=await maakToestel();
 assert.deepEqual(STARTKEUZES,['fitness','thuis']);
 for(const keuze of STARTKEUZES){
  const schema=maakStartschema(keuze,{lijst}),oefeningen=schema.workouts.flatMap(w=>w.exercises);
  assert.equal(schema.workouts.length,2);assert.equal(oefeningen.length,10);
  assert.ok(oefeningen.every(o=>o.sets===3&&o.weight_target_kg===null&&o.exercise_name));
  assert.equal(new Set(schema.workouts.map(w=>w.workout_id)).size,2);
  // Zes tot twaalf herhalingen is de gewone keuze om sterker te worden; wat je vasthoudt, gaat in seconden.
  for(const o of oefeningen)assert.equal(o.reps_target,/plank/i.test(o.exercise_name)?'20–30 seconden':'6–12',o.exercise_name);
  await data.saveKompasProgram(schema);
 }
 assert.deepEqual((await data.listPrograms(wie.id)).map(rij=>rij.data.program_name).sort(),['Beginnen in de fitness','Beginnen thuis']);
 const engels=maakStartschema('thuis',{lijst,taal:'en',t:tekst=>ENGELS[tekst]??tekst});
 assert.equal(engels.program_name,'Starting at home');assert.deepEqual(engels.workouts.map(w=>w.workout_name),['Workout A','Workout B']);
 assert.deepEqual(engels.workouts[0].exercises.slice(1,3).map(o=>[o.exercise_id,o.exercise_name]),[['ex_054','Knee Push-up'],['ex_149','Superman']]);
 assert.throws(()=>maakStartschema('fitness',{lijst:[]}),/bestaat niet meer/);
});

test('wie begint en zijn schema gaan samen de databank in, en enkel de eerste keer',async()=>{
 const {client,databank,post}=await maakToestel({voornaam:null}),namen=async()=>(await client.from('programs').select('data')).data.map(rij=>rij.data.program_name);
 // Valt het beginnen halverwege om, dan staat er nog niemand: anders was die iemand zijn schema voorgoed kwijt.
 assert.equal((await post('/begin',{voornaam:'Testklant',schema:{...maakStartschema('thuis',{lijst}),status:'iets'}})).message,'VALIDATION');
 assert.equal(await databank.gebruiker(),null);
 assert.equal((await post('/begin',{voornaam:'Testklant',schema:maakStartschema('thuis',{lijst})})).voornaam,'Testklant');assert.deepEqual(await namen(),['Beginnen thuis']);
 // Een tabblad dat nog op het beginscherm stond, terwijl iemand onder het icoon al begon.
 assert.equal((await post('/begin',{voornaam:'Een ander',schema:maakStartschema('fitness',{lijst})})).voornaam,'Testklant');assert.deepEqual(await namen(),['Beginnen thuis']);
 // Wie zelf een schema maakt, begint zonder.
 const zelf=await maakToestel({voornaam:null});await zelf.post('/begin',{voornaam:'Testklant',schema:null});assert.deepEqual((await zelf.client.from('programs').select('id')).data,[]);
});

test('het beginscherm weet waar het geopend is',()=>{
 const IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)',ANDROID='Mozilla/5.0 (Linux; Android 16; Pixel 9';
 const waar=(userAgent,meer={},op=false)=>Object.entries(welkToestel({userAgent,...meer},op)).filter(([,ja])=>ja).map(([naam])=>naam).join(' ');
 assert.equal(waar(`${IPHONE} Version/19.0 Mobile/15E148 Safari/604.1`),'iphone');
 assert.equal(waar(`${IPHONE} Mobile/15E148`,{standalone:true}),'alsApp iphone');
 assert.equal(waar(`${IPHONE} CriOS/143.0 Mobile/15E148 Safari/604.1`),'iphone andereBrowser');
 assert.equal(waar(`${IPHONE} Mobile/23B85 Instagram 410.0`),'iphone inAndereApp');
 assert.equal(waar(`${IPHONE} Mobile/23B85 [FBAN/FBIOS;FBAV/500.0]`),'iphone inAndereApp');
 assert.equal(waar(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36`),'android');
 assert.equal(waar(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36`,{},true),'alsApp android');
 for(const naam of ['SamsungBrowser/29.0 Chrome/138.0.0.0 Mobile Safari/537.36','Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0','Chrome/143.0.0.0 Mobile Safari/537.36 OPR/92.0.0.0'])assert.equal(waar(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) ${naam}`),'android andereBrowser',naam);
 assert.equal(waar('Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'),'android andereBrowser');
 assert.equal(waar(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/138.0.0.0 Mobile Safari/537.36`,{},true),'alsApp android','wie daar al installeerde, gaat gewoon verder');
 assert.equal(waar(`${ANDROID} Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36`),'android inAndereApp');
 const mac='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';
 assert.equal(waar(mac,{platform:'MacIntel',maxTouchPoints:5}),'iphone','een iPad');assert.equal(waar(mac,{platform:'MacIntel',maxTouchPoints:0}),'','een Mac');
});

test('de back-up gaat langs het deelmenu, en wordt anders gedownload',async()=>{
 const data={gemaakt:'2026-12-26T10:00:00.000Z',tabellen:{}},gedownload=[];
 const doc={body:{append(){}},createElement:()=>({click(){gedownload.push(this.download);},remove(){}})};
 let gedeeld=null;const nav=uitslag=>({canShare:()=>true,share:async({files})=>{gedeeld=files[0];if(uitslag)throw Object.assign(new Error('x'),{name:uitslag});}});
 assert.equal(await bewaarBackup(data,{nav:nav(),doc}),'gedeeld');
 assert.equal(gedeeld.name,'logfitness-back-up-2026-12-26.json');assert.deepEqual(JSON.parse(await gedeeld.text()),data);
 assert.equal(await bewaarBackup(data,{nav:nav('AbortError'),doc}),'gesloten','wie het menu sluit, krijgt geen bestand');assert.equal(gedownload.length,0);
 for(const n of [{},{canShare:()=>false},nav('NotAllowedError')])assert.equal(await bewaarBackup(data,{nav:n,doc}),'gedownload');
 assert.deepEqual(gedownload,Array(3).fill('logfitness-back-up-2026-12-26.json'));
});

test('de sleutel voor de AI staat enkel in de browser, en is met één tik weer weg',t=>{
 const winkel=new Map(),dataset={};
 globalThis.localStorage={getItem:k=>winkel.get(k)??null,setItem:(k,v)=>winkel.set(k,v),removeItem:k=>winkel.delete(k)};globalThis.document={documentElement:{dataset}};
 t.after(()=>{delete globalThis.localStorage;delete globalThis.document;});
 assert.equal(aiSleutel(),'');zetAiSleutel('test-sleutel');assert.equal(winkel.get(PLEK),'test-sleutel');assert.equal(dataset.ai,'aan');
 zetAiSleutel('');assert.equal(aiSleutel(),'');assert.equal('ai' in dataset,false);
});
