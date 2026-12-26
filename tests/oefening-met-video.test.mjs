// Kiezen kan uit de oefeningen met een eigen video, en voorlopig uit die van Workout Guide (assets/features/oefening-met-video.js, 16/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {teKiezen,geldigeIndex,laadIndex,vergeetIndex,videoNaam} from '../assets/features/oefening-met-video.js';
import {catalog as aiCatalogus} from '../lib/server/ai-model.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),json=pad=>JSON.parse(lees(pad));
const lijst=json('data/exercises.json').exercises,index=json('data/exercise-video/index.json');

test('alleen een oefening met een bestaande video blijft over',()=>{
 const klein={oefeningen:{a:'squat',b:'weg',c:'../x',d:5},videos:{squat:{}}};
 assert.deepEqual(teKiezen([{id:'a'},{id:'b'},{id:'c'},{id:'d'},{id:'toString'},null,{id:7}],klein),[{id:'a'}]);
 assert.deepEqual(teKiezen([{id:'b',source:'workout-guide'},{id:'b',source:'opengym'}],klein),[{id:'b',source:'workout-guide'}]);
 assert.deepEqual(teKiezen([{id:'b',source:'workout-guide'}],null),[],'zonder index is er niets te kiezen');
 assert.equal(videoNaam(klein,'a'),'squat');assert.equal(geldigeIndex(null),false);
 assert.deepEqual(teKiezen([{id:'a'}],null),[]);assert.deepEqual(teKiezen(undefined,klein),[]);
});

test('de index: een mislukte poging wordt niet onthouden, een geslaagde wel',async()=>{
 vergeetIndex();let keren=0;
 assert.equal(await laadIndex(async()=>{keren++;return {ok:false};}),null);
 const goed=async()=>{keren++;return {ok:true,json:async()=>index};};
 assert.equal(await laadIndex(goed),index);assert.equal(await laadIndex(goed),index);assert.equal(keren,2);vergeetIndex();
});

test('wat je kan kiezen is de open oefenlijst, op de oefeningen zonder video na',()=>{
 // In deze repo is data/exercises.json zelf de lijst die publiek gedeeld wordt.
 const kiesbaar=new Set(teKiezen(lijst,index).map(o=>o.id));
 assert.ok(kiesbaar.size>1500);
 for(const o of teKiezen(lijst,index))assert.ok(videoNaam(index,o.id),`${o.name_en} heeft een video`);
 assert.ok(aiCatalogus.every(o=>kiesbaar.has(o.id)),'het schemavoorstel van de AI kiest alleen oefeningen met video');
});

test('elke plek waar iemand een oefening kiest, gebruikt de lijst met video',()=>{
 assert.match(lees('assets/features/client/pagina-workout.js'),/bibliotheek = teKiezen\(alleOefeningen, index\)/);
 assert.match(lees('assets/features/client/kompas.js'),/catalog=teKiezen\(/);
 assert.match(lees('assets/features/coach/programs.js'),/voegCatalogusSamen\(teKiezen\(data\.exercises,index\),eigenOefeningen\)/,'de coach houdt zijn eigen oefeningen');
 assert.match(lees('assets/features/coach/client.js'),/entryCatalog=teKiezen\(/);
 assert.match(lees('lib/server/vraag-handler.mjs'),/catalogus=KIESBAAR/);
 assert.match(lees('ios/MDKLoggen/WorkoutModel.swift'),/filter \{ OefenVideos\.teKiezen\(\$0\) \}/);
 assert.match(lees('ios/MDKLoggen/KompasScherm.swift'),/Oefenlijst\.kiesbaar\(lijst\)/);
});
