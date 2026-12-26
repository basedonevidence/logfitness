import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAX_INGREDIENTEN,kanIngredientErbij,toegevoegdIngredient,voegIngredientToe,fotoItems,schaalItem,schattingText,mealTextPayload} from '../assets/features/client/meal-review-model.js';
import {ingredientCards,ingredientKnop,kiesNaastBlad,toonLijstTerug,TERUG_RUST_MS} from '../assets/features/client/meal-review.js';
import {mealPhotoPayload} from '../assets/features/client/photo-model.js';
import {receptItem} from '../assets/features/client/kookboek-loggen-model.js';
import {gebruikEngelseLijst,gelogdeNaam} from '../assets/features/client/voedingslijst-taal.js';
import {normalizeMeal,mealTotals} from '../assets/services/meal-model.js';
import {validateMealResult} from '../lib/server/ai-model.mjs';
import {gebruikTaal} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-voeding.js';
import {metScript} from './helpers/pagina-met-script.mjs';

// Een ingrediënt toevoegen aan de lijst die de klant nakijkt na een foto of een beschrijving (30/11/2026, vraag van
// Maxime: "naast de mogelijkheid om een ingrediënt te verwijderen, had ik graag de mogelijkheid gehad om nog
// ingrediënten toe te voegen, zodat hij het binnen die lijst kan opslaan"). De klant kiest het ingrediënt in het
// gewone zoekvenster van de voedingspagina; herkende en toegevoegde ingrediënten worden samen één registratie.
const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{gebruikEngelseLijst(null);await gebruikTaal('nl');}};
// Wat de herkenning teruggeeft (door de echte controle van de server), en wat het portievenster van Zoeken aflevert.
const herkend=()=>validateMealResult({is_food:true,name:'Kip met rijst',note:'Porties geschat.',confidence:'medium',items:[
 {name:'Kipfilet gegrild',grams:150,kcal:248,eiwit:46.5,vet:5.4,kh:0,vezels:0},
 {name:'Witte rijst gekookt',grams:180,kcal:234,eiwit:4.3,vet:0.5,kh:51.5,vezels:0.7}]});
const olie=()=>({name:'Olijfolie',grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0,source:'mdk',confidence:'high',edited:true,sourceId:null});
const merk=()=>({name:'Pesto rosso',grams:30,kcal:96,eiwit:1.2,vet:9,kh:2.1,vezels:0.6,source:'off',confidence:'medium',edited:false,sourceId:'5400141234565'});
const recept=()=>receptItem({id:'r1',titel:'Kip wrap',categorie:'lunch',porties:{medium:{kcal:500,eiwit:33,kh:65.5,vet:7.5}}},'medium');

test('een keuze uit Zoeken komt nagekeken in de lijst: met haar herkomst, een merkteken en zonder vreemde velden',()=>{
 assert.deepEqual(toegevoegdIngredient(olie()),{name:'Olijfolie',source:'mdk',confidence:'high',edited:true,grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0,toegevoegd:true});
 // Een merkproduct houdt zijn streepjescode; de naam wordt bijgeknipt; een onbekend veld gaat niet mee.
 assert.deepEqual(toegevoegdIngredient({...merk(),name:'  Pesto rosso ',per100:{kcal:320},extra:'x'}),{name:'Pesto rosso',source:'off',confidence:'medium',edited:false,grams:30,kcal:96,eiwit:1.2,vet:9,kh:2.1,vezels:0.6,sourceId:'5400141234565',toegevoegd:true});
 // Een recept uit het kookboek heeft geen gewicht (één portie): grams ontbreekt, de rest blijft.
 const wrap=toegevoegdIngredient(recept());
 assert.deepEqual(wrap,{name:'Kip wrap (Medium)',source:'kookboek',confidence:'high',edited:false,kcal:500,eiwit:33,vet:7.5,kh:65.5,vezels:0,sourceId:'r1:medium',toegevoegd:true});
 assert.equal('grams' in wrap,false);
 // Wat de klant zelf koos, is nooit een schatting van de AI: een onbekende of verkeerde herkomst wordt "zelf ingevuld".
 for(const bron of ['openai','claude','scherm',undefined,null,42])assert.equal(toegevoegdIngredient({...olie(),source:bron}).source,'manual',String(bron));
 for(const bron of ['mdk','off','kookboek','saved','manual'])assert.equal(toegevoegdIngredient({...olie(),source:bron}).source,bron);
 assert.equal(toegevoegdIngredient({...olie(),confidence:'zeker'}).confidence,'user');assert.equal(toegevoegdIngredient({...olie(),edited:'ja'}).edited,false);
 assert.equal('sourceId' in toegevoegdIngredient({...olie(),sourceId:''}),false);assert.equal('sourceId' in toegevoegdIngredient({...olie(),sourceId:123}),false);
});

test('een onbruikbare keuze komt niet in de lijst',()=>{
 for(const [wat,patch,melding] of [
  ['geen naam',{name:'  '},/naam van maximaal 200/],
  ['te lange naam',{name:'x'.repeat(201)},/naam van maximaal 200/],
  ['nul gram',{grams:0},/porties en voedingswaarden/],
  ['negatief gewicht',{grams:-5},/porties en voedingswaarden/],
  ['gewicht als tekst',{grams:'15'},/porties en voedingswaarden/],
  ['kcal ontbreekt',{kcal:undefined},/porties en voedingswaarden/],
  ['kcal geen getal',{kcal:NaN},/porties en voedingswaarden/],
  ['negatief vet',{vet:-1},/porties en voedingswaarden/],
  ['buiten bereik',{eiwit:50001},/porties en voedingswaarden/],
  ['vezels ontbreken',{vezels:null},/porties en voedingswaarden/],
 ])assert.throws(()=>toegevoegdIngredient({...olie(),...patch}),melding,wat);
 for(const niets of [null,undefined,'Olijfolie',42])assert.throws(()=>toegevoegdIngredient(niets),/naam van maximaal 200/);
});

test('toevoegen zet het ingrediënt achteraan, laat de lijst zelf met rust en stopt bij de grens van de databank',()=>{
 const lijst=herkend().items,voor=JSON.stringify(lijst);
 const met=voegIngredientToe(lijst,olie());
 assert.equal(JSON.stringify(lijst),voor,'de lijst die binnenkwam is niet veranderd');assert.notEqual(met,lijst);
 assert.deepEqual(met.map(i=>[i.name,i.toegevoegd===true]),[['Kipfilet gegrild',false],['Witte rijst gekookt',false],['Olijfolie',true]]);
 assert.equal(met[0],lijst[0],'de herkende ingrediënten zijn dezelfde objecten');
 // De totalen tellen meteen mee.
 assert.equal(mealTotals({items:met}).kcal,617);assert.equal(mealTotals({items:met}).vet,20.9);assert.equal(mealTotals({items:met}).grams,345);
 // Met een recept erbij heeft de maaltijd geen totaalgewicht meer; de voedingswaarden tellen gewoon op.
 const metRecept=voegIngredientToe(met,recept());
 assert.equal(mealTotals({items:metRecept}).grams,null);assert.equal(mealTotals({items:metRecept}).kcal,1117);
 // De grens: 30 ingrediënten, zoals normalizeMeal in de app en private.normalize_meal in de databank.
 assert.equal(MAX_INGREDIENTEN,30);
 const vol=Array.from({length:MAX_INGREDIENTEN},(_,i)=>({name:`Item ${i}`,grams:10,kcal:1,eiwit:0,vet:0,kh:0,vezels:0}));
 assert.equal(kanIngredientErbij(vol.slice(1)),true);assert.equal(kanIngredientErbij(vol),false);assert.equal(kanIngredientErbij(null),false);assert.equal(kanIngredientErbij([]),true);
 assert.equal(voegIngredientToe(vol.slice(1),olie()).length,MAX_INGREDIENTEN);
 assert.throws(()=>voegIngredientToe(vol,olie()),{message:'Een maaltijd telt hoogstens 30 ingrediënten.'});
 assert.throws(()=>voegIngredientToe(undefined,olie()),/hoogstens 30/);
 normalizeMeal({name:'Vol',items:vol});assert.throws(()=>normalizeMeal({name:'Te vol',items:[...vol,vol[0]]}),/geen geldige ingrediënten/);
 assert.match(readFileSync(new URL('../supabase/migrations/20260910144536_personal_meals_and_ai_requests.sql',import.meta.url),'utf8'),/jsonb_array_length\(p_data->'items'\) not between 1 and 30 then raise exception/);
 // Een onbruikbare keuze laat de lijst zoals ze was.
 assert.throws(()=>voegIngredientToe(lijst,{...olie(),grams:0}),/porties en voedingswaarden/);assert.equal(lijst.length,2);
});

test('na een foto: herkende ingrediënten blijven een schatting van de AI, toegevoegde houden hun herkomst, en het merkteken wordt niet bewaard',()=>{
 const maaltijd=herkend();
 const lijst=voegIngredientToe(voegIngredientToe(voegIngredientToe(maaltijd.items,olie()),merk()),recept());
 const bewaard=fotoItems(lijst,maaltijd.confidence);
 assert.deepEqual(bewaard,[
  {name:'Kipfilet gegrild',grams:150,kcal:248,eiwit:46.5,vet:5.4,kh:0,vezels:0,source:'openai',confidence:'medium',edited:true},
  {name:'Witte rijst gekookt',grams:180,kcal:234,eiwit:4.3,vet:0.5,kh:51.5,vezels:0.7,source:'openai',confidence:'medium',edited:true},
  {name:'Olijfolie',source:'mdk',confidence:'high',edited:true,grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0},
  {name:'Pesto rosso',source:'off',confidence:'medium',edited:false,grams:30,kcal:96,eiwit:1.2,vet:9,kh:2.1,vezels:0.6,sourceId:'5400141234565'},
  {name:'Kip wrap (Medium)',source:'kookboek',confidence:'high',edited:false,kcal:500,eiwit:33,vet:7.5,kh:65.5,vezels:0,sourceId:'r1:medium'}]);
 assert.doesNotMatch(JSON.stringify(bewaard),/toegevoegd/);
 // Een toegevoegd product wordt bewaard zoals hetzelfde product dat los via Zoeken gelogd wordt (zonder lege sourceId).
 const {sourceId,...los}=olie();assert.deepEqual(bewaard[2],los);assert.deepEqual(bewaard[4],recept());
 // Zonder toegevoegde ingrediënten is wat bewaard wordt exact wat het altijd was.
 assert.deepEqual(fotoItems(maaltijd.items,'high'),maaltijd.items.map(item=>({...item,source:'openai',confidence:'high',edited:true})));
 // De databank neemt de hele maaltijd aan voor Mijn maaltijden, ook met een recept zonder gewicht.
 assert.equal(normalizeMeal({name:maaltijd.name,items:bewaard}).items.length,5);assert.equal(normalizeMeal({name:maaltijd.name,items:bewaard}).items[4].grams,null);
 // Wie de naam van een toegevoegd ingrediënt in de lijst leegmaakt, kan zo niet bewaren.
 assert.throws(()=>fotoItems([{...lijst[2],name:' '}],'medium'),/naam van maximaal 200/);
 assert.throws(()=>fotoItems([{...lijst[2],kcal:NaN}],'medium'),/porties en voedingswaarden/);
});

test('de portie van een toegevoegd ingrediënt schaalt in de lijst zoals de andere, met behoud van herkomst en merkteken',()=>{
 const item=toegevoegdIngredient(olie()),groter=schaalItem(item,'grams',30);
 assert.deepEqual(groter,{...item,grams:30,kcal:270,vet:30});
 assert.equal(groter.toegevoegd,true);assert.equal(groter.source,'mdk');
 assert.equal(schaalItem(item,'kcal',140).vet,15,'een waarde zelf aanpassen schaalt de rest niet');
 // Een recept zonder gewicht schaalt niet.
 assert.equal(schaalItem(toegevoegdIngredient(recept()),'grams',200).kcal,500);
});

test('de controle bij het bewaren van een foto: een recept zonder gewicht houdt de maaltijd niet tegen',()=>{
 const asset={id:'a',path:'p'},vorm={maaltijd:'lunch',datum:'2026-11-30',name:'Kip met rijst'};
 const lijst=voegIngredientToe(herkend().items,recept()),totalen=mealTotals({items:lijst});
 assert.equal(totalen.grams,null);
 // Zoals het was: zonder totaalgewicht weigert de controle.
 assert.throws(()=>mealPhotoPayload({...vorm,...totalen},asset),{message:'Vul gewicht in met een geldig positief getal. Gebruik 0 alleen als je weet dat het 0 is.'});
 // Met een ingrediënt zonder gewicht in de lijst geldt die eis niet; al de rest wordt nog nagekeken.
 assert.deepEqual(mealPhotoPayload({...vorm,...totalen},asset,{zonderGewicht:true}),{asset_id:'a',photoPath:'p',items:[{name:'Kip met rijst',source:'manual',confidence:'user',edited:true,kcal:982,eiwit:83.8,vet:13.4,kh:117,vezels:0.7}],maaltijd:'lunch',datum:'2026-11-30'});
 assert.throws(()=>mealPhotoPayload({...vorm,...totalen,kcal:null},asset,{zonderGewicht:true}),/Vul calorieën in/);
 assert.throws(()=>mealPhotoPayload({...vorm,...totalen,maaltijd:'brunch'},asset,{zonderGewicht:true}),{message:'Kies een maaltijdtype.'});
 // Een gewicht dat er wel staat, wordt ook dan nagekeken; en zonder de optie verandert er niets.
 assert.throws(()=>mealPhotoPayload({...vorm,...totalen,grams:0},asset,{zonderGewicht:true}),/Vul gewicht in/);
 assert.equal(mealPhotoPayload({...vorm,...mealTotals(herkend())},asset).items[0].grams,330);
 assert.equal(mealPhotoPayload({...vorm,...mealTotals(herkend())},asset,{zonderGewicht:true}).items[0].grams,330);
});

test('na een beschrijving: dezelfde regel bij het bewaren, en een toegevoegd ingrediënt telt niet als schatting',()=>{
 const maaltijd=herkend(),lijst=voegIngredientToe(voegIngredientToe(maaltijd.items,olie()),recept());
 const rij=mealTextPayload({datum:'2026-11-30',maaltijd:'diner',name:maaltijd.name,items:lijst,confidence:maaltijd.confidence});
 assert.deepEqual(rij,{datum:'2026-11-30',maaltijd:'diner',items:[
  {name:'Kipfilet gegrild',source:'openai',confidence:'medium',edited:false,grams:150,kcal:248,eiwit:46.5,vet:5.4,kh:0,vezels:0},
  {name:'Witte rijst gekookt',source:'openai',confidence:'medium',edited:false,grams:180,kcal:234,eiwit:4.3,vet:0.5,kh:51.5,vezels:0.7},
  {name:'Olijfolie',source:'mdk',confidence:'high',edited:true,grams:15,kcal:135,eiwit:0,vet:15,kh:0,vezels:0},
  {name:'Kip wrap (Medium)',source:'kookboek',confidence:'high',edited:false,kcal:500,eiwit:33,vet:7.5,kh:65.5,vezels:0,sourceId:'r1:medium'}],photoUrl:null,remember:true,name:'Kip met rijst',bron:'tekst'});
 assert.doesNotMatch(JSON.stringify(rij),/toegevoegd/);
 // Een herkend ingrediënt zonder gewicht blijft geweigerd (dat kan alleen een recept zijn dat de klant zelf koos).
 assert.throws(()=>mealTextPayload({datum:'2026-11-30',maaltijd:'diner',items:[{...maaltijd.items[0],grams:null}]}),/porties en voedingswaarden/);
 assert.throws(()=>mealTextPayload({datum:'2026-11-30',maaltijd:'diner',items:[{...lijst[2],grams:0}]}),/porties en voedingswaarden/);
 // De zin onder de lijst telt alleen wat de AI schatte en de klant nog niet aanpaste.
 assert.equal(schattingText({items:lijst}),'2 porties zijn schattingen. Controleer ze en pas aan waar nodig.');
 assert.equal(schattingText({items:[{...lijst[0],edited:true},lijst[1],lijst[2],lijst[3]]}),'Eén portie is een schatting. Controleer ze en pas aan waar nodig.');
 assert.equal(schattingText({items:[lijst[2],lijst[3]]}),'Je hebt alle porties zelf gecontroleerd.');
 assert.equal(schattingText({items:[{...olie(),edited:false,toegevoegd:true}]}),'Je hebt alle porties zelf gecontroleerd.','ook met de standaardportie');
});

test('het scherm: een toegevoegd ingrediënt is een kaart zoals de andere, een recept heeft geen portieschuif, en de knop is een echte knop',async()=>{
 const lijst=voegIngredientToe(voegIngredientToe(herkend().items,olie()),recept());
 const kaarten=ingredientCards(lijst).split('</article>').filter(Boolean);
 assert.equal(kaarten.length,4);
 // De kaart van het toegevoegde product is letterlijk dezelfde als die van een herkend product met die waarden.
 const {name,grams,kcal,eiwit,vet,kh,vezels}=olie();
 assert.equal(ingredientCards([lijst[2]]),ingredientCards([{name,grams,kcal,eiwit,vet,kh,vezels}]));
 assert.doesNotMatch(ingredientCards(lijst),/toegevoegd|mdk|kookboek|sourceId|undefined|NaN/);
 for(const [i,kaart] of kaarten.entries())assert.match(kaart,new RegExp(`^<article class="photo-ingredient" data-ingredient="${i}"><div class="photo-ingredient-head"><strong>[^<]+</strong><span data-kcal>\\d+ kcal</span><button type="button" data-remove="${i}" aria-label="Verwijder [^"]+">×</button></div>`));
 // Het recept: naam, kcal, weghalen en de voedingswaarden, maar geen schuif en geen gramveld.
 assert.match(kaarten[3],/<strong>Kip wrap \(Medium\)<\/strong><span data-kcal>500 kcal<\/span>/);
 assert.doesNotMatch(kaarten[3],/photo-portion|type="range"|data-field="grams"/);
 assert.match(kaarten[3],/<p data-macros>33 g eiwit, 65,5 g koolhydraten, 7,5 g vet<\/p><details class="photo-corrections">/,'sinds 22/12/2026 voluit en met een komma (nr. 5)');
 assert.equal((kaarten[3].match(/data-field="/g)||[]).length,6,'naam en vijf voedingswaarden');
 for(const kaart of kaarten.slice(0,3))assert.equal((kaart.match(/data-field="grams"/g)||[]).length,2);
 assert.match(kaarten[2],/max="1000" step="1" value="15" data-item="2" data-field="grams" aria-label="Portie Olijfolie">/);
 // De knop: een echte knop met alleen haar naam, geen link, geen uitleg, en niet de klasse van de fotoknoppen
 // (de browsertests van de repo tellen die twee).
 const knop=ingredientKnop();
 assert.match(knop,/^<button type="button" class="photo-add" data-ingredient-erbij><svg aria-hidden="true"[^>]*><path d="M12 5v14M5 12h14"\/><\/svg> Ingrediënt toevoegen<\/button>$/);
 assert.doesNotMatch(knop,/action-link|photo-action|<a |href=/);
 await inEngels(()=>{
  assert.match(ingredientKnop(),/<\/svg> Add ingredient<\/button>$/);
  assert.equal(woordenboek['Ingrediënt toevoegen'],'Add ingredient');
  assert.throws(()=>voegIngredientToe(Array.from({length:30},()=>olie()),olie()),{message:'A meal has at most 30 ingredients.'});
  // Zonder de voedingslijst en zonder naamfunctie blijft elke naam wat ze is.
  assert.match(ingredientCards(lijst),/<strong>Olijfolie<\/strong>/);
 });
});

test('Engels: een toegevoegd ingrediënt uit de voedingslijst staat met zijn Engelse naam op de kaart; bewaard blijft de Nederlandse',async()=>{
 const lijst=voegIngredientToe(voegIngredientToe([{name:'Olijfolie',grams:10,kcal:90,eiwit:0,vet:10,kh:0,vezels:0}],olie()),{...merk(),name:'Olijfolie'});
 // Nederlands: de naamfunctie van de voedingspagina verandert niets.
 assert.equal(ingredientCards(lijst,gelogdeNaam),ingredientCards(lijst));
 await inEngels(()=>{
  gebruikEngelseLijst({items:{Olijfolie:['Olive oil','oil']}});
  const kaarten=ingredientCards(lijst,gelogdeNaam).split('</article>').filter(Boolean);
  // 0: door de AI herkend (blijft wat de AI schreef); 1: toegevoegd uit de lijst (Engels); 2: toegevoegd merkproduct (blijft).
  assert.match(kaarten[0],/<strong>Olijfolie<\/strong>.*aria-label="Delete Olijfolie"/);
  assert.match(kaarten[1],/<strong>Olive oil<\/strong>.*aria-label="Delete Olive oil".*aria-label="Portion Olive oil".*aria-label="Grams Olive oil"/);
  assert.match(kaarten[1],/<label>Name<input data-item="1" data-field="name" value="Olijfolie"/,'het naamveld toont wat bewaard wordt');
  assert.match(kaarten[2],/<strong>Olijfolie<\/strong>/);
  assert.deepEqual(fotoItems(lijst,'medium').map(i=>i.name),['Olijfolie','Olijfolie','Olijfolie']);
 });
});

test('het blad maakt plaats voor het zoekvenster: eerst dicht, dan kiezen, en zonder keuze komt er null terug',async()=>{
 const stappen=[],blad={open:true,close(){stappen.push('dicht');this.open=false;}};
 assert.deepEqual(await kiesNaastBlad(blad,async()=>{stappen.push(`kiezen (blad open: ${blad.open})`);return olie();}),olie());
 // In dezelfde tel: het blad is al dicht op het ogenblik dat het zoekvenster opent.
 assert.deepEqual(stappen,['dicht','kiezen (blad open: false)']);
 // Stond het blad al dicht, dan sluit het niet nog eens.
 stappen.length=0;assert.equal(await kiesNaastBlad(blad,async()=>null),null);assert.deepEqual(stappen,[]);
 // Geen keuze, een mislukte keuze of een zoekvenster dat niet opent: null, nooit een fout.
 for(const kies of [async()=>undefined,async()=>false,async()=>{throw Error('weg');},()=>{throw Error('opent niet');}])assert.equal(await kiesNaastBlad({open:false,close(){}},kies),null);
});

// Een nagebootst blad: genoeg voor toonLijstTerug (plaats, één kaart, en wie er naar tikken luistert).
function nepBlad({kaart=null,top=80,hoogte=700}={}){
 return {scrollTop:0,gevraagd:[],luisteraars:[],querySelector(kiezer){this.gevraagd.push(kiezer);return kaart;},getBoundingClientRect:()=>({top,height:hoogte}),
  addEventListener(soort,fn,vangst){this.luisteraars.push([soort,fn,vangst]);},removeEventListener(soort,fn,vangst){this.luisteraars=this.luisteraars.filter(l=>!(l[0]===soort&&l[1]===fn&&l[2]===vangst));}};
}
test('terug in het blad: dezelfde plaats, en het nieuwe ingrediënt komt midden in beeld',()=>{
 // Een blad van 700 px hoog dat op 80 px van de bovenkant begint; de nieuwe kaart (230 px hoog) staat na het
 // herstellen van de plaats op 620 px van de bovenkant van het scherm, dus deels onder de rand.
 const kaart={classList:{add(){},remove(){}},closest:()=>null,getBoundingClientRect:()=>({top:620,height:230}),scrollIntoView(){throw Error('de pagina erachter mag niet mee verschuiven');}};
 const blad=nepBlad({kaart});
 toonLijstTerug(blad,412,2);
 assert.deepEqual(blad.gevraagd,['[data-ingredient="2"]']);
 // Midden van de kaart (735) naar het midden van het blad (430): 305 px verder dan de herstelde plaats.
 assert.equal(blad.scrollTop,412+305);
 // Zonder nieuw ingrediënt (de klant sloot het zoeken): alleen de plaats.
 const zonder=nepBlad();zonder.querySelector=()=>{throw Error('niet gezocht');};
 toonLijstTerug(zonder,90);assert.equal(zonder.scrollTop,90);
 const leeg=nepBlad();toonLijstTerug(leeg,10,5);assert.equal(leeg.scrollTop,10);
 assert.doesNotMatch(lees('assets/features/client/meal-review.js').replace(/\/\/[^\n]*/g,''),/scrollIntoView/);
});

test('net terug in het blad doet een tik heel even niets: een dubbele tik op de knop van het venster ervoor bewaart de maaltijd niet',async()=>{
 assert.ok(TERUG_RUST_MS>=250&&TERUG_RUST_MS<=500,'lang genoeg voor een dubbele tik, kort genoeg om niet te hinderen');
 const blad=nepBlad();
 toonLijstTerug(blad,0);
 // Eén luisteraar op het blad zelf, in de vangfase: hij komt voor de knoppen en voor het sluiten naast het blad.
 assert.equal(blad.luisteraars.length,1);
 const [soort,slik,vangst]=blad.luisteraars[0];assert.equal(soort,'click');assert.equal(vangst,true);
 const tik=()=>{const t={tegengehouden:false,gestopt:false,preventDefault(){this.tegengehouden=true;},stopImmediatePropagation(){this.gestopt=true;},stopPropagation(){throw Error('te weinig: de eigen luisteraar van het blad zou nog lopen');}};slik(t);return t;};
 assert.deepEqual([tik().tegengehouden,tik().gestopt],[true,true],'de tweede tik raakt niets');
 await new Promise(klaar=>setTimeout(klaar,TERUG_RUST_MS+60));
 // Daarna werkt alles weer, en de luisteraar is opgeruimd.
 assert.deepEqual([tik().tegengehouden,tik().gestopt],[false,false]);
 assert.equal(blad.luisteraars.length,0);
});

test('de twee bladen: de knop staat er alleen met een zoekvenster, onder de lijst, en bewaren gaat door dezelfde regel',()=>{
 const foto=lees('assets/features/client/photo-flow.js'),tekst=lees('assets/features/client/meal-text-flow.js');
 // De knop: alleen als de pagina een zoekvenster meegeeft en de lijst niet vol is, meteen na de kaarten.
 assert.match(foto,/export function createPhotoFlow\(\{session,trigger,datum=null,maaltijd=null,onSaved,onFout=\(\)=>\{\},onDeleted=\(\)=>\{\},onPaused=\(\)=>\{\},kiesIngredient=null,ingredientNaam,vorig=null\}\) \{/);
 assert.match(foto,/<form id="photo-form">\$\{ingredients\(\)\}\$\{kanIngredientErbij\(state\.ai\.items\)\?ingredientKnop\(\):''\}<p class="photo-estimate">/);
 assert.match(tekst,/onClosed = \(\) => \{\}, kiesIngredient = null, ingredientNaam, vorig = null\}\) \{/);
 assert.match(tekst,/<form id="meal-text-review"\$\{bewaart \? ' inert' : ''\}>\$\{ingredientCards\(maaltijd\.items, ingredientNaam\)\}\$\{kiesIngredient && kanIngredientErbij\(maaltijd\.items\) \? ingredientKnop\(\) : ''\}\n/);
 for(const bron of [foto,tekst])assert.match(bron,/dialog\.querySelector\('\[data-ingredient-erbij\]'\)\?\.addEventListener\('click', ?ingredientErbij\);/);
 // Tijdens het kiezen is het blad niet echt gesloten: geen melding, geen "foto staat klaar", geen onClosed.
 assert.match(foto,/dialog\.addEventListener\('close',\(\)=>\{\/\*[^*]*\*\/if\(plaats\)\{plaats=false;return;\}geefVrij\(\);confirmingDelete=false;syncTrigger\(\);notifyPaused\(\);if\(!trigger\.closest\('\.modal-achter:not\(\.actief\)'\)\)trigger\.focus\(\{preventScroll:true\}\);\}\);/);
 assert.match(tekst,/dialog\.addEventListener\('close', \(\) => \{ if \(plaats\) \{ plaats = false; return; \} geefVrij\(\); stopLuisteren\(\); if \(!trigger\?\.closest\('\.modal-achter:not\(\.actief\)'\)\) trigger\?\.focus\(\{preventScroll: true\}\); onClosed\(\); \}\);/);
 // De pagina krijgt haar scrollstand terug voor het zoekvenster opent (anders blijft ze na afloop vastzitten).
 // Het zoekvenster hoort hoe dit blad heet: dat staat op zijn knop terug ("‹ Klopt dit?", 23/12/2026).
 assert.match(foto,/if\(dialog\.open\)\{plaats=true;geefVrij\(\);\}\n\s*const gekozen=await kiesNaastBlad\(dialog,\(\)=>kiesIngredient\(t\('Bevestig porties'\)\)\);/);
 assert.match(tekst,/if \(dialog\.open\) \{ plaats = true; geefVrij\(\); \}\n\s*const gekozen = await kiesNaastBlad\(dialog, \(\) => kiesIngredient\(t\('Klopt dit\?'\)\)\);/);
 assert.match(foto,/function geefVrij\(\)\{if\(!vergrendeld\)return;vergrendeld=false;document\.body\.style\.overflow=previousOverflow;\}/);
 assert.match(tekst,/function geefVrij\(\) \{ if \(!vergrendeld\) return; vergrendeld = false; document\.body\.style\.overflow = vorigeOverflow; \}/);
 // Niets wordt bewaard bij het toevoegen zelf; bewaren doet alleen de knop van het blad, door dezelfde regel.
 assert.match(foto,/state\.ai\.items=voegIngredientToe\(state\.ai\.items,gekozen\);nieuw=state\.ai\.items\.length-1;error='';sums\(\);persist\(\);/);
 // De registratie wordt eerst helemaal opgebouwd en pas dan vastgelegd: weigert de controle een ingrediënt, dan
 // blijft er geen halve registratie achter die bij een nieuwe poging zou vertrekken.
 assert.match(foto,/if\(!state\.payload\)\{const payload=mealPhotoPayload\(state\.form,state\.asset,\{zonderGewicht:state\.ai\.items\.some\(item=>item\.grams==null\)\}\);payload\.name=state\.form\.name;payload\.remember=state\.remember!==false;payload\.items=fotoItems\(state\.ai\.items,state\.ai\.confidence\);state\.payload=payload;persist\(\);\}/);
 assert.equal(foto.split('state.payload=').length-1,2,'vastgelegd op één plaats, en daarna vervangen door wat de databank bewaarde');
 assert.match(tekst,/maaltijd\.items = voegIngredientToe\(maaltijd\.items, gekozen\); nieuw = maaltijd\.items\.length - 1; fout = '';/);
 assert.match(tekst,/payload = mealTextPayload\(\{\.\.\.vorm, name: dit\.name, items: dit\.items, confidence: dit\.confidence\}\);\n\s*uit = await dit\.bewaar\(payload\);/);
 const fotoErbij=foto.slice(foto.indexOf('async function ingredientErbij(){'),foto.indexOf(' async function loadPreview(){'));
 const erbij=tekst.slice(tekst.indexOf('async function ingredientErbij() {'),tekst.indexOf('function werkItemBij('));
 for(const [bron,deel] of [[foto,fotoErbij],[tekst,erbij]]){
  assert.equal(bron.split('outbox.submit(').length-1,1,'één plaats waar een registratie vertrekt');
  assert.ok(deel.length>300&&deel.length<1600,`het toevoegen is gevonden (${deel.length} tekens)`);
  assert.doesNotMatch(deel,/outbox\.|attachMealPhoto|askAi|saveRecord/,'het toevoegen zelf bewaart en verstuurt niets');
 }
 // De tekststroom opent na het kiezen niet via open(): de maaltijd die de klant koos, blijft staan.
 const zonderUitleg=erbij.replace(/\/\/[^\n]*/g,'');
 assert.doesNotMatch(zonderUitleg,/\bopen\(\)/);assert.match(zonderUitleg,/toon\(\{meteen: true\}\);/);assert.doesNotMatch(zonderUitleg,/vorm\.maaltijd|vorm\.datum/);
 // Een toegevoegd ingrediënt dat in de lijst wordt aangepast, is door de klant bewerkt.
 assert.match(foto,/if\(item\.toegevoegd\)item\.edited=true;/);
});

test('de voedingspagina: het gewone zoekvenster geeft het ingrediënt terug aan het blad; de andere pagina\'s hebben de knop niet',()=>{
 const pagina=lees('app/voeding.html');
 assert.match(pagina,/createPhotoFlow\(\{session:sessie,trigger:\$\('knop-foto'\),datum:\(\)=>dag,maaltijd:\(\)=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,vorig,onSaved:\(\)=>naBewaren\(t\('Maaltijd en foto zijn opgeslagen\.'\)\),onFout:tekst=>kort\(tekst,FOUT_MS\),/);
 // Een beschreven maaltijd wordt sinds 23/12/2026 bewaard zoals elk ander product, met "Zet terug" op de pagina.
 assert.match(pagina,/createMealTextFlow\(\{session:sessie,trigger:\$\('knop-beschrijf'\),datum:\(\)=>dag,maaltijd:\(\)=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,vorig,maakBewaarder,\n\s*onSaved:\(data,uit\)=>meldToegevoegd\(uit\),onFout:tekst=>kort\(tekst,FOUT_MS\)\}\);/);
 // Het is het bestaande zoekvenster, geen nieuw: dezelfde opener als bij een maaltijd in opbouw, en de lijst met recepten.
 const kies=pagina.slice(pagina.indexOf("function kiesIngredient(van = '') {"),pagina.indexOf('// --- zoekflow'));
 // Het blad met de vier keuzes ligt er gewoonlijk nog onder: dat wordt zolang het zoekvenster, en wat er in het
 // zoekveld stond, komt daarna terug (23/12/2026). Ligt het er niet, dan neemt het de plaats in van het blad.
 assert.match(kies,/const lag = modalStack\.includes\('modal-zoek'\);\n\s*keuze = \{ klaar, van, diepte: lag \? modalStack\.indexOf\('modal-zoek'\) \+ 1 : modalStack\.length, term: \$\('zoek-invoer'\)\.value \};\n\s*heropenZoek\(\);/);
 assert.match(kies,/if \(lag\) schuifInhoud\(1\);\n\s*else \$\('modal-zoek'\)\.classList\.add\('na-blad'\);\n\s*if \(db && !receptenGeladen\) dbBelofte = null;\n\s*laadDb\(\)\.catch\(\(\) => \{\}\);/);
 assert.match(kies,/if \(keuze\) return Promise\.resolve\(null\);/,'geen twee keuzes tegelijk');
 assert.match(kies,/keuze = null;\n\s*if \(modalStack\.length > lopend\.diepte\) sluitModal\(modalStack\[lopend\.diepte\]\);\n/);
 assert.match(kies,/if \(modalStack\.includes\('modal-zoek'\)\) \{\n\s*leegZoek\(\); \$\('zoek-invoer'\)\.value = lopend\.term;[\s\S]*?\}\n\s*lopend\.klaar\(item\);/);
 assert.match(pagina,/modal\.classList\.remove\('omlaag','na-blad'\);/,'bij een volgende opening is na-blad weg');
 assert.doesNotMatch(pagina,/id="modal-ingredient"|ingredient-zoek/,'geen tweede zoekvenster');
 assert.equal(pagina.split("const modalLabels = {").length-1,1);
 // Het portieblad en het receptblad: naar de lijst, niet naar de dag en niet in een maaltijd in opbouw. Waar de keuze
 // naartoe gaat, ligt vast op het ogenblik dat het blad opent (naarBestemming, 22/12/2026; ervoor voorLijst): een
 // tweede tik op de knop kan dan nooit nog iets apart naar de dag sturen.
 assert.match(pagina,/function naarBestemming\(\) \{\n\s*if \(keuze\) return async \(item\) => rondKeuzeAf\(item\);\n\s*if \(opbouw\) return async \(item\) => \{/);
 assert.equal(pagina.split('naarBestemming()').length-1,3,'de functie zelf, het portieblad en het receptblad');
 assert.match(pagina,/function openPortie\(product\) \{\n\s*const losOp = !keuze && !opbouw, voegToe = naarBestemming\(\),/);assert.match(pagina,/try \{ await voegToe\(itemBij\(kiezer\.hoeveel\)\); \}/);
 assert.match(pagina,/inOpbouw: !losOp,\n\s*opToevoegen: naarBestemming\(\),/);
 assert.match(pagina,/: `<button class="knop" type="button" id="portie-opslaan">\$\{t\('Toevoegen aan maaltijd'\)\}<\/button>`\}/);
 // De plus bij een zoekresultaat volgt dezelfde weg: eerst de lijst die openstaat, dan de maaltijd in opbouw, dan de dag.
 assert.match(pagina,/function voegMeteen\(item\) \{\n\s*if \(keuze\) \{ rondKeuzeAf\(item\); return true; \}\n\s*if \(opbouw\) return inMandje\(item\);\n\s*return voegToeMetTerug\(/);
 // Bij welke maaltijd het hoort, koos de klant met de plus of kiest hij in het blad: het portieblad vraagt het niet.
 assert.doesNotMatch(pagina,/portie-pills|recept-maaltijden/);
 // Afronden zonder lopende keuze doet niets (de tweede tik).
 assert.match(pagina,/function rondKeuzeAf\(item\) \{\n\s*const lopend = keuze;\n\s*if \(!lopend\) return;\n\s*keuze = null;/);
 // Een maaltijd in opbouw wacht onzichtbaar, en de knop voor een eigen maaltijd is weg zoals bij het samenstellen.
 assert.match(pagina,/\$\('knop-eigen-maaltijd'\)\.hidden = Boolean\(opbouw\) \|\| Boolean\(keuze\);\n\s*if \(!opbouw \|\| keuze\) \{ el\.hidden = true; el\.innerHTML = ''; return; \}/);
 // Sluiten zonder te kiezen: het blad krijgt null. Het portieblad ligt als stap op het zoekvenster, dus zolang dat er
 // nog is, is de keuze niet voorbij.
 assert.match(pagina,/if\(keuze\)queueMicrotask\(\(\)=>\{if\(keuze&&!modalStack\.includes\('modal-zoek'\)\)rondKeuzeAf\(null\);\}\);/);
 // Eén stap terug en het kruisje: wie een ingrediënt zocht, komt terug bij zijn lijst.
 assert.match(pagina,/if \(id === 'modal-zoek' && keuze\) rondKeuzeAf\(null\);/);
 assert.match(pagina,/const kruis = \(\) => \{ if \(keuze\) rondKeuzeAf\(null\); else if \(!eerstVragen\(kruis\)\) sluitAlles\(\); \};/);
 const recept=lees('assets/features/client/recept-portie.js');
 assert.match(recept,/maaltijd='',inOpbouw=false,opToevoegen,opBewaren=null\}\)\{/);assert.match(recept,/const toevoegLabel=inOpbouw\?t\('Toevoegen aan maaltijd'\):t\('Toevoegen aan dag'\);/);
 // De chat, het dagboek en de losse fotopagina hebben geen zoekvenster en geven er dus geen mee (zie de test hieronder).
 for(const pad of ['assets/features/client/vraag.js','assets/features/client/pagina-daglog.js','assets/features/client/photo.js'])assert.doesNotMatch(lees(pad),/kiesIngredient|ingredientNaam/,pad);
});

test('de stijl: een knop van minstens 44 px zonder onderstreping, en het zoekvenster sluit naadloos aan op het blad',()=>{
 const stijl=lees('assets/features/client/photo.css');
 const knop=stijl.match(/\.photo-add\{([^}]*)\}/);assert.ok(knop);
 assert.match(knop[1],/display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:46px;/);
 assert.match(knop[1],/border:1px solid var\(--line\);border-radius:12px;background:#171717;color:var\(--text\);/);
 assert.doesNotMatch(knop[1],/underline|text-decoration/);
 // Zelfde maten als de knoppen onder de foto.
 const fotoKnop=stijl.match(/\.photo-action\{([^}]*)\}/)[1];
 for(const deel of ['min-height:46px','border:1px solid var(--line)','border-radius:12px','background:#171717','color:var(--text)','font-size:14px'])assert.ok(fotoKnop.includes(deel)&&knop[1].includes(deel),deel);
 assert.match(lees('app/voeding.html'),/<link rel="stylesheet" href="\/assets\/features\/client\/photo\.css">/);
 // Het zoekvenster neemt de plaats in van het blad: achtergrond meteen, venster meteen dekkend (alleen verschuiven).
 const vloei=lees('assets/ui/vloei.css').replace(/\/\*[\s\S]*?\*\//g,'');
 assert.match(vloei,/@keyframes mdk-vl-blad-op\{from\{translate:0 22px\}\}/);
 assert.match(vloei,/\.mdk-shell--client \.modal-achter\.actief\.na-blad\{animation-name:none\}/);
 assert.match(vloei,/\.mdk-shell--client \.modal-achter\.actief\.na-blad>\.modal\{animation-name:mdk-vl-blad-op\}/);
 // De gewone regels voor een venster zijn niet aangeraakt.
 assert.match(lees('assets/stijl.css'),/\.mdk-shell--client :is\(\.modal-achter,\.modal-achtergrond\)\.actief\{animation:mdk-kl-doof \.18s ease-out\}\n\.mdk-shell--client :is\(\.modal-achter,\.modal-achtergrond\)\.actief>\.modal\{animation:mdk-kl-blad \.26s cubic-bezier\(\.2,\.8,\.2,1\)\}/);
});

test('de knop staat na elke foto: zonder zoekvenster gaat de klant met dezelfde lijst naar de voedingspagina (4/12/2026)',()=>{
 const foto=lees('assets/features/client/photo-flow.js'),pagina=lees('assets/features/client/pagina-voeding.js');
 assert.ok(foto.includes("export const INGREDIENT_ADRES='/app/voeding.html?foto=ingredient';"));
 // Het concept (met de herkende lijst) staat in localStorage; de voedingspagina leest het bij het laden.
 assert.ok(foto.includes("if(!kiesIngredient){persist();location.assign(INGREDIENT_ADRES);return;}"));
 // Daar opent de lijst met het zoekvenster erbij; zonder lijst gebeurt er niets.
 assert.ok(foto.includes("if(broken||busy||!kiesIngredient||!state.ai||state.payload||state.mealId||!kanIngredientErbij(state.ai.items))return false;\n  error='';render();open();loadPreview();ingredientErbij();return true;"));
 assert.ok(pagina.includes("const fotoBlad=createPhotoFlow({session:sessie,trigger:$('knop-foto'),"));
 // Het adres wordt opgeruimd voor het venster opent: vernieuwen herhaalt het niet.
 assert.ok(pagina.includes("if(pageQuery.get('foto')==='ingredient'){history.replaceState(null,'',location.pathname);fotoBlad.hervatIngredient();}"));
});
