// Een maaltijd met toegevoegde ingrediënten in de databank (30/11/2026): alle migraties draaien echt, in Postgres via
// PGlite. De registratie die de app na een foto of een beschrijving bewaart (herkende en zelf toegevoegde
// ingrediënten samen) komt binnen als één rij, en de databank zet de hele maaltijd in Mijn maaltijden
// (remember_logged_meal), ook met een recept zonder gewicht erin. Zie tests/db/proefdb.mjs voor wat van Supabase
// nagebootst wordt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {maakDb,gebruiker,als,alsBlijvend} from './db/proefdb.mjs';
import {MAX_INGREDIENTEN,voegIngredientToe,fotoItems,mealTextPayload} from '../assets/features/client/meal-review-model.js';
import {mealPhotoPayload} from '../assets/features/client/photo-model.js';
import {receptItem} from '../assets/features/client/kookboek-loggen-model.js';
import {mealTotals} from '../assets/services/meal-model.js';
import {validateMealResult,validateMealTextResult} from '../lib/server/ai-model.mjs';

const db=await maakDb();
const klant=await gebruiker(db,{voornaam:'Testklant'}),ander=await gebruiker(db,{voornaam:'Testklant Ander'});
const DAG='2026-11-30';
const olie={name:'Olijfolie',grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0,source:'mdk',confidence:'high',edited:true,sourceId:null};
const pesto={name:'Pesto rosso',grams:30,kcal:96,eiwit:1.2,vet:9,kh:2.1,vezels:0.6,source:'off',confidence:'medium',edited:false,sourceId:'5400141234565'};
const wrap=receptItem({id:'r1',titel:'Kip wrap',categorie:'lunch',porties:{medium:{kcal:500,eiwit:33,kh:65.5,vet:7.5}}},'medium');
// Bewaren zoals de app het doet: de klant zelf, met zijn eigen aanvraagnummer.
const bewaar=(wie,data)=>alsBlijvend(db,wie,'insert into public.nutrition_logs(user_id,log_date,request_id,data) values($1,$2,$3,$4) returning id,data',[wie,data.datum,randomUUID(),data]);
const logs=async wie=>(await db.query('select id,data from public.nutrition_logs where user_id=$1 order by id',[wie])).rows;
const bibliotheek=async wie=>{const uit=await als(db,wie,'select data from public.personal_meals order by created_at,id');assert.equal(uit.fout,undefined,uit.fout);return uit.rijen.map(r=>r.data);};

test('een beschrijving met een toegevoegd product en een recept: één rij, en de hele maaltijd in Mijn maaltijden',async()=>{
 const maaltijd=validateMealTextResult({is_food:true,name:'Boterhammen met kaas',note:'Twee sneden aangenomen.',question:'',confidence:'medium',items:[
  {name:'Volkorenbrood',grams:70,kcal:168,eiwit:7,vet:2,kh:29,vezels:5},{name:'Jonge kaas',grams:40,kcal:146,eiwit:9.6,vet:12,kh:0,vezels:0}]});
 const lijst=voegIngredientToe(voegIngredientToe(maaltijd.items,olie),wrap);
 const data=mealTextPayload({datum:DAG,maaltijd:'lunch',name:maaltijd.name,items:lijst,confidence:maaltijd.confidence});
 const uit=await bewaar(klant,data);
 assert.equal(uit.fout,undefined,uit.fout);assert.equal(uit.rijen.length,1);
 const rijen=await logs(klant);assert.equal(rijen.length,1,'één registratie');
 assert.deepEqual(rijen[0].data.items.map(i=>[i.name,i.source]),[['Volkorenbrood','openai'],['Jonge kaas','openai'],['Olijfolie','mdk'],['Kip wrap (Medium)','kookboek']]);
 assert.equal(rijen[0].data.bron,'tekst');assert.doesNotMatch(JSON.stringify(rijen[0].data),/toegevoegd/);
 // De databank bewaarde dezelfde maaltijd in de bibliotheek: alle ingrediënten, het recept zonder gewicht.
 assert.deepEqual(await bibliotheek(klant),[{name:'Boterhammen met kaas',items:[
  {name:'Volkorenbrood',grams:70,kcal:168,eiwit:7,vet:2,kh:29,vezels:5},{name:'Jonge kaas',grams:40,kcal:146,eiwit:9.6,vet:12,kh:0,vezels:0},
  {name:'Olijfolie',grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0},{name:'Kip wrap (Medium)',grams:null,kcal:500,eiwit:33,vet:7.5,kh:65.5,vezels:0}]}]);
 // Een andere klant ziet er niets van.
 assert.deepEqual(await bibliotheek(ander),[]);
});

test('een foto met toegevoegde ingrediënten: de registratie verwijst naar de foto, en de maaltijd komt in Mijn maaltijden',async()=>{
 // De foto staat klaar zoals na de upload (de serverroute doet dat in het echt).
 const assetId=randomUUID(),pad=`${klant}/${assetId}.png`;
 await db.query("insert into public.media_assets(id,owner_id,request_id,path,content_type,declared_bytes,state,actual_bytes,verified_at) values($1,$2,$3,$4,'image/png',2048,'ready',2048,now())",[assetId,klant,randomUUID(),pad]);
 const herkend=validateMealResult({is_food:true,name:'Kip met rijst',note:'Porties geschat.',confidence:'high',items:[
  {name:'Kipfilet gegrild',grams:150,kcal:248,eiwit:46.5,vet:5.4,kh:0,vezels:0},{name:'Witte rijst gekookt',grams:180,kcal:234,eiwit:4.3,vet:0.5,kh:51.5,vezels:0.7}]});
 const lijst=voegIngredientToe(voegIngredientToe(voegIngredientToe(herkend.items,olie),pesto),wrap);
 // Exact wat photo-flow.js bij het bewaren opbouwt.
 const vorm={datum:DAG,maaltijd:'diner',name:herkend.name,...mealTotals({items:lijst})};
 const data=mealPhotoPayload(vorm,{id:assetId,path:pad},{zonderGewicht:lijst.some(item=>item.grams==null)});
 data.name=vorm.name;data.remember=true;data.items=fotoItems(lijst,herkend.confidence);
 const uit=await bewaar(klant,data);
 assert.equal(uit.fout,undefined,uit.fout);
 const rij=(await logs(klant)).at(-1);
 assert.equal(rij.data.asset_id,assetId);assert.equal(rij.data.photoPath,pad);assert.equal(rij.data.maaltijd,'diner');
 assert.deepEqual(rij.data.items.map(i=>[i.name,i.source,i.confidence]),[['Kipfilet gegrild','openai','high'],['Witte rijst gekookt','openai','high'],['Olijfolie','mdk','high'],['Pesto rosso','off','medium'],['Kip wrap (Medium)','kookboek','high']]);
 assert.equal(rij.data.items[3].sourceId,'5400141234565');
 const bewaard=(await bibliotheek(klant)).at(-1);
 assert.equal(bewaard.name,'Kip met rijst');assert.deepEqual(bewaard.items.map(i=>[i.name,i.grams,i.kcal]),[['Kipfilet gegrild',150,248],['Witte rijst gekookt',180,234],['Olijfolie',15,135],['Pesto rosso',30,96],['Kip wrap (Medium)',null,500]]);
 // Een andere klant kan zijn registratie niet aan deze foto hangen.
 const vreemd=await bewaar(ander,{...data});
 assert.match(String(vreemd.fout),/MEDIA_REFERENCE_INVALID/);
});

test('de grens van 30 ingrediënten: daarboven weigert de databank de hele registratie, daarom stopt de app op 30',async()=>{
 const item=i=>({name:`Product ${i}`,grams:10,kcal:10,eiwit:1,vet:0,kh:1,vezels:0});
 const vol=Array.from({length:MAX_INGREDIENTEN-1},(_,i)=>item(i));
 const dertig=voegIngredientToe(vol,olie);
 assert.equal(dertig.length,30);
 const goed=await bewaar(klant,mealTextPayload({datum:DAG,maaltijd:'snack',name:'Dertig',items:dertig}));
 assert.equal(goed.fout,undefined,goed.fout);
 assert.equal((await bibliotheek(klant)).at(-1).items.length,30);
 // De app laat er geen 31e bij.
 assert.throws(()=>voegIngredientToe(dertig,pesto),/hoogstens 30/);
 // Zou het toch gebeuren (een oudere versie van de app), dan weigert de databank: er komt geen halve registratie.
 const voor=(await logs(klant)).length;
 const teVeel=await bewaar(klant,{datum:DAG,maaltijd:'snack',name:'Te veel',remember:true,photoUrl:null,items:[...dertig.map(({toegevoegd,...rest})=>rest),item(99)]});
 assert.match(String(teVeel.fout),/Invalid meal items/);
 assert.equal((await logs(klant)).length,voor,'niets bewaard');
});
