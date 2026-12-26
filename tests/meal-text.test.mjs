import test from 'node:test';
import assert from 'node:assert/strict';
import {schaalItem,werkIngredientBij,schattingText,standaardMaaltijd,mealTextPayload,MEAL_TYPES,NUTRIENTS} from '../assets/features/client/meal-review-model.js';
import {validateMealText,validateMealTextResult,mealTextSchema,mealTextInstructions,MEAL_TEXT_MIN,MEAL_TEXT_MAX} from '../lib/server/ai-model.mjs';

const item=()=>({name:'Boterham met kaas',grams:35,kcal:90,eiwit:3,vet:1,kh:16,vezels:2});

// Wie "150" typt, gaat langs 1 en 15 gram: elke toets is een wijziging (16/12/2026).
test('cijfer per cijfer typen geeft dezelfde waarden als in één keer',()=>{
 const kwark=()=>({name:'Magere kwark',grams:200,kcal:122,eiwit:20.8,vet:0.4,kh:8,vezels:0}),getypt=kwark();
 for(const gram of [1,15,150])assert.equal(werkIngredientBij(getypt,'grams',gram),getypt,'hetzelfde ingrediënt wordt bijgewerkt');
 assert.deepEqual(getypt,schaalItem(kwark(),'grams',150));
 assert.equal(getypt.kh,6);assert.equal(getypt.vet,0.3);
 // Met de schuif heen en weer: terug op het begin staat alles zoals het was.
 for(const gram of [3,1,700,200])werkIngredientBij(getypt,'grams',gram);
 assert.deepEqual(getypt,kwark());
 // Een verbeterde waarde is de nieuwe basis; de naam wijzigen verandert daar niets aan.
 werkIngredientBij(getypt,'kh',10);werkIngredientBij(getypt,'name','Kwark');werkIngredientBij(getypt,'grams',1);werkIngredientBij(getypt,'name','Mijn kwark');werkIngredientBij(getypt,'grams',100);
 assert.deepEqual(getypt,{name:'Mijn kwark',grams:100,kcal:61,eiwit:10.4,vet:0.2,kh:5,vezels:0});
 assert.deepEqual(Object.keys(getypt),Object.keys(kwark()),'de basis gaat niet mee in de registratie');
});

test('een grotere portie schaalt alle voedingswaarden evenredig mee',()=>{
 assert.deepEqual(schaalItem(item(),'grams',70),{name:'Boterham met kaas',grams:70,kcal:180,eiwit:6,vet:2,kh:32,vezels:4});
 assert.deepEqual(schaalItem(item(),'grams',17.5),{name:'Boterham met kaas',grams:17.5,kcal:45,eiwit:1.5,vet:0.5,kh:8,vezels:1});
 // Past de klant een voedingswaarde zelf aan, dan blijft dat zijn getal en schaalt er niets.
 assert.equal(schaalItem(item(),'kcal',120).kcal,120);
 assert.equal(schaalItem(item(),'kcal',120).eiwit,3);
 assert.equal(schaalItem(item(),'name','Bruine boterham').name,'Bruine boterham');
 // Onbruikbare grammen laten de waarden staan in plaats van ze op NaN te zetten.
 for(const onbruikbaar of [0,-5,NaN,Infinity]){
  const uit=schaalItem(item(),'grams',onbruikbaar);
  assert.equal(uit.kcal,90,String(onbruikbaar));
 }
 // Een ingrediënt zonder bruikbare grammen kan niet evenredig geschaald worden.
 assert.equal(schaalItem({name:'Koffie',grams:null,kcal:5},'grams',150).kcal,5);
 assert.throws(()=>schaalItem(null,'grams',10),/geen ingrediënt/);
});
test('de schattingstekst telt alleen de porties die de klant nog niet zelf controleerde',()=>{
 assert.match(schattingText({items:[{edited:false},{edited:false}]}),/^2 porties zijn schattingen/);
 assert.match(schattingText({items:[{edited:false},{edited:true}]}),/^Eén portie is een schatting/);
 assert.match(schattingText({items:[{edited:true}]}),/zelf gecontroleerd/);
 assert.match(schattingText({items:[]}),/zelf gecontroleerd/);
});
test('de maaltijdkeuze volgt het uur in Brussel',()=>{
 const om=u=>standaardMaaltijd(new Date(Date.UTC(2026,8,21,u-2,0)));
 assert.equal(om(8),'ontbijt');assert.equal(om(12),'lunch');assert.equal(om(19),'diner');assert.equal(om(22),'snack');
 assert.deepEqual(MEAL_TYPES,['ontbijt','lunch','diner','snack']);
});
test('de opgeslagen rij heeft de vorm van een maaltijd zonder foto en markeert de herkomst',()=>{
 const rij=mealTextPayload({datum:'2026-09-21',maaltijd:'lunch',name:'Broodje kaas',confidence:'medium',items:[item()]});
 assert.equal(rij.photoUrl,null);
 assert.equal(rij.bron,'tekst');
 assert.equal(rij.remember,true);
 assert.equal(rij.items[0].source,'openai');
 assert.equal(rij.items[0].confidence,'medium');
 assert.equal(rij.items[0].edited,false);
 for(const veld of ['grams',...NUTRIENTS])assert.equal(typeof rij.items[0][veld],'number',veld);
 // Een door de klant aangepaste portie telt niet meer als schatting.
 assert.equal(mealTextPayload({datum:'2026-09-21',maaltijd:'lunch',items:[{...item(),edited:true}]}).items[0].edited,true);
 // Zonder naam valt hij terug op het eerste product.
 assert.equal(mealTextPayload({datum:'2026-09-21',maaltijd:'snack',items:[item()]}).name,'Boterham met kaas');
});
test('de opgeslagen rij weigert onbruikbare invoer voordat er iets naar de database gaat',()=>{
 const goed={datum:'2026-09-21',maaltijd:'lunch',items:[item()]};
 for(const [wat,patch,melding] of [
  ['onbekend maaltijdtype',{maaltijd:'brunch'},/maaltijdtype/],
  ['onbestaande datum',{datum:'2026-02-30'},/geldige datum/],
  ['geen datum',{datum:''},/geldige datum/],
  ['geen producten',{items:[]},/geen ingrediënt/],
  ['nul gram',{items:[{...item(),grams:0}]},/porties en voedingswaarden/],
  ['negatieve kcal',{items:[{...item(),kcal:-1}]},/porties en voedingswaarden/],
  ['buiten bereik',{items:[{...item(),kcal:50001}]},/porties en voedingswaarden/],
  ['lege naam',{items:[{...item(),name:'  '}]},/naam van maximaal 200/],
 ])assert.throws(()=>mealTextPayload({...goed,...patch}),melding,wat);
});
test('de serverkant begrenst de beschrijving en onderscheidt een maaltijd van een vraag',()=>{
 assert.equal(validateMealText('  2 boterhammen met kaas  '),'2 boterhammen met kaas');
 assert.throws(()=>validateMealText('ab'),new RegExp(`${MEAL_TEXT_MIN} tot ${MEAL_TEXT_MAX}`));
 assert.throws(()=>validateMealText('a'.repeat(MEAL_TEXT_MAX+1)),/tekens/);
 for(const onbruikbaar of [null,undefined,42,{},[]])assert.throws(()=>validateMealText(onbruikbaar));
 const maaltijd=validateMealTextResult({is_food:true,name:'Lunch',note:'Porties geschat',question:'',confidence:'medium',items:[item()]});
 assert.equal(maaltijd.confidence,'medium');assert.equal(maaltijd.items.length,1);
 assert.deepEqual(validateMealTextResult({is_food:false,question:'Hoeveel?',name:'',note:'',confidence:'low',items:[]}),{needsClarification:true,question:'Hoeveel?'});
 // Zonder vraag valt hij terug op de toelichting; ontbreekt allebei, dan is het een fout.
 assert.equal(validateMealTextResult({is_food:false,question:'',note:'Onduidelijk, wat at je?',name:'',confidence:'low',items:[]}).question,'Onduidelijk, wat at je?');
 assert.throws(()=>validateMealTextResult({is_food:false,question:'',note:'',name:'',confidence:'low',items:[]}),/Noem wat je gegeten hebt/);
 assert.throws(()=>validateMealTextResult({is_food:true,name:'x',note:'n',question:'',confidence:'onbekend',items:[item()]}),/niet worden gecontroleerd/);
 assert.throws(()=>validateMealTextResult({is_food:true,name:'x',note:'n',question:'',confidence:'low',items:[{...item(),grams:null}]}),/portie kon niet worden geschat/);
});
test('het uitvoerformaat draagt de verduidelijkingsvraag en dwingt elk veld af',()=>{
 // strict json_schema eist dat elk veld in required staat, anders weigert het model.
 for(const veld of ['is_food','name','note','question','confidence','items'])assert.ok(mealTextSchema.required.includes(veld),veld);
 assert.equal(mealTextSchema.additionalProperties,false);
 assert.deepEqual(Object.keys(mealTextSchema.properties.items.items.properties),['name','grams','kcal','eiwit','vet','kh','vezels']);
 // De instructies moeten huishoudmaten omrekenen en schattingen benoemen.
 assert.match(mealTextInstructions,/boterham ongeveer 35 g/);
 assert.match(mealTextInstructions,/benoem die aanname in note/);
 assert.match(mealTextInstructions,/is_food op false/);
});
