import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,getal,locale} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-voeding.js';
import basis from '../assets/i18n/en.js';
import {controleerDeel,controleerVertalingen,sleutelsUitScript,lees} from './helpers/taal-sleutels.mjs';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {NUTRIENT_LABELS,MEAL_LABELS,MEAL_TYPES,schattingText,mealTextPayload} from '../assets/features/client/meal-review-model.js';
import {ingredientCards,mealChooser,macroRegel} from '../assets/features/client/meal-review.js';
import {MAALTIJD_AI_UIT,eisMaaltijdAi,vergeetAiToestemming} from '../assets/features/client/ai-toestemming.js';
import {KOMPAS_TARGET_FIELDS} from '../assets/features/client/kompas-targets-model.js';
import {validateMealPhoto,mealPhotoPayload,describeMeal,photoTriggerState,parseSavedPhotoQuery,MEALS} from '../assets/features/client/photo-model.js';
import {maaltijdTotalen,maaltijdItems} from '../assets/features/client/mijn-maaltijden-model.js';
import {komma,decimaal,macroTekst} from '../assets/features/client/macro-tekst.js';
import {receptItem,receptMaaltijd,receptZoekItems,portieLabel} from '../assets/features/client/kookboek-loggen-model.js';
import {vertaalVasteTekst,VASTE_ATTRIBUTEN} from '../assets/features/client/vaste-tekst.js';
import {formatDate} from '../assets/ui/shell.js';

// Taalkeuze Nederlands/Engels, fase 2, deel C (18/11/2026): de voedingspagina, de pagina Mijn maaltijden en de
// fotopagina. De harde eis blijft: met Nederlands verandert er niets. Niet vertaald: de namen van voedingsmiddelen,
// thuismaaltijden en recepten, wat de klant typte en wat de AI terugstuurt; de maaltijd wordt met haar Nederlandse
// sleutel bewaard.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const C='assets/features/client/';
const SCRIPTS=['meals','meal-review','meal-review-model','meal-text-flow','mijn-maaltijden-flow','mijn-maaltijden-model','photo','photo-flow','photo-model','saved-photo','recept-portie','kookboek-loggen-model','eten-blad','macro-tekst','portie-blad','voeding-kompas','maaltijden-kaart','blad-stap'].map(naam=>`${C}${naam}.js`);
const PAGINAS=['app/voeding.html','app/maaltijden.html','app/foto.html'];

// --- De vaste tekst van app/voeding.html ------------------------------------------------------------------------
// Deze pagina draagt geen data-t (tests/taal.test.mjs eist dat, en andere tests lezen haar HTML letterlijk).
// vaste-tekst.js vertaalt daarom elke tekst en elk aria-label, placeholder, title of alt van de vaste HTML die
// letterlijk in het woordenboek staat. Deze test haalt diezelfde teksten uit de bron: van <main> tot het script.
const eenheden=tekst=>tekst.replace(/&larr;/g,'←').replace(/&times;/g,'×').replace(/&lsaquo;/g,'‹').replace(/&rsaquo;/g,'›').replace(/&amp;/g,'&');
function vasteTekst(html){
 const begin=html.indexOf('<main '),eind=html.indexOf('<script type="module">',begin);
 assert.ok(begin>0&&eind>begin,'main en het script van de pagina zijn gevonden');
 const vast=html.slice(begin,eind).replace(/<!--[\s\S]*?-->/g,'');
 assert.doesNotMatch(vast,/<script|<style/,'tussen main en het script staat alleen vaste HTML');
 const uit=new Set();
 for(const m of vast.matchAll(/>([^<]+)</g)){const tekst=eenheden(m[1]).trim();if(tekst)uit.add(tekst);}
 for(const m of vast.matchAll(new RegExp(`\\s(?:${VASTE_ATTRIBUTEN.join('|')})="([^"]*)"`,'g'))){const tekst=eenheden(m[1]).trim();if(tekst)uit.add(tekst);}
 const titel=html.match(/<title>([^<]*)<\/title>/);assert.ok(titel);uit.add(titel[1]);
 return [...uit];
}
// Vaste tekst die in beide talen dezelfde is: tekens en getallen. Sinds 22/12/2026 zonder de streepjes en de puntjes
// van een dag die nog laadt (die ring blijft dan leeg) en zonder de kop Kompas (die staat in voeding-kompas.js). Sinds
// 23/12/2026 ook zonder "0" en "100": in de velden van een eigen maaltijd staat een voorbeeld ("bv. 350").
const BLIJFT=['‹','›','×'];

// Tekst die via een variabele door t() gaat: hier uit haar bron gehaald, zodat een wijziging aan de Nederlandse
// tekst deze test laat falen tot het woordenboek volgt.
function dynamischeSleutels(){
 const uit=[],voeding=lees('app/voeding.html');
 // De vaste HTML van de voedingspagina.
 const vast=vasteTekst(voeding);
 assert.ok(vast.length>=55,`slechts ${vast.length} vaste teksten gevonden`);
 for(const tekst of vast){
  if(BLIJFT.includes(tekst)){assert.ok(!Object.hasOwn(woordenboek,tekst),`${tekst} blijft staan en hoort niet in het woordenboek`);continue;}
  uit.push(tekst);
 }
 for(const tekst of BLIJFT)assert.ok(vast.includes(tekst),`${tekst} staat niet meer in de vaste HTML`);
 // Waar een product vandaan komt, enkel als dat iets zegt over hoe zeker de cijfers zijn (22/12/2026, nr. 5): in de
 // zin onder de naam, niet meer als merkje. Bij de eigen voedingslijst en bij Mijn maaltijden staat er niets.
 const bron=voeding.match(/const BRON = \{([^}]*)\};/);assert.ok(bron);
 assert.deepEqual([...bron[1].matchAll(/([a-z]+): (?:t\()?'([^']+)'\)?/g)].map(m=>[m[1],m[2]]),[['off','Open Food Facts'],['manual','zelf ingevuld'],['openai','fotoschatting'],['claude','fotoschatting'],['scherm','schermafbeelding'],['kookboek','recept']]);
 assert.doesNotMatch(voeding,/MDK-voedingsdatab|bron-badge/);
 // De namen van de vensters (voor schermlezers).
 const vensters=voeding.match(/const modalLabels = \{([^}]*)\};/);assert.ok(vensters);
 const namen=[...vensters[1].matchAll(/:\s*'([^']+)'/g)].map(m=>m[1]);assert.equal(namen.length,8);uit.push(...namen);
 assert.equal(voeding.split("setAttribute('aria-label',t(modalLabels[").length-1,2);
 // De doelen van een Kompas-lid: de velden staan in kompas-targets-model.js (Kompas, fase 3) en worden hier bij
 // het tekenen vertaald. De regel met alle doelen onder het paneel is er niet meer: ze staan in de ring en de balken.
 uit.push(...KOMPAS_TARGET_FIELDS.map(veld=>veld.label));
 assert.match(voeding,/<label>\$\{escapeHtml\(t\(field\.label\)\)\}<input name=/);
 // Het bevestigingsscherm: de namen van de voedingswaarden en van de maaltijden.
 uit.push(...Object.values(NUTRIENT_LABELS),...Object.values(MEAL_LABELS));
 const scherm=lees(`${C}meal-review.js`);
 assert.match(scherm,/<label>\$\{t\(NUTRIENT_LABELS\[k\]\)\}<input/);assert.match(scherm,/>\$\{t\(label\)\}<\/label>/);
 // De voorbeeldtekst van de beschrijving, de melding van de AI-toestemming en de knop van het recept.
 // (meal-text-flow.js laadt de datalaag en is in Node niet te importeren: de voorbeeldtekst komt uit de bron.)
 const tekstFlow=lees(`${C}meal-text-flow.js`),voorbeeld=tekstFlow.match(/export const VOORBEELDTEKST = '([^']+)';/);assert.ok(voorbeeld);
 uit.push(voorbeeld[1],MAALTIJD_AI_UIT);
 assert.match(tekstFlow,/placeholder="\$\{e\(t\(VOORBEELDTEKST\)\)\}"/);
 const toestemming=lees(`${C}ai-toestemming.js`);
 assert.match(toestemming,/throw new Error\(t\(melding\)\);/);assert.match(toestemming,/eisFotoToestemming\(userId,lees,MAALTIJD_AI_UIT,vraag\)/);
 const recept=lees(`${C}recept-portie.js`).match(/knop\.textContent=t\(klaar\?'([^']+)':'([^']+)'\);/);assert.ok(recept);uit.push(recept[1],recept[2]);
 return uit;
}

test('volledigheid: elke tekst van de voedingspagina\'s staat in en-voeding.js, en dat woordenboek bevat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-voeding.js',woordenboek,scripts:SCRIPTS,paginas:PAGINAS,dynamisch:dynamischeSleutels(),minimum:300});
 assert.equal(gebruikt.size,Object.keys(woordenboek).length);
 // De scripts zonder eigen letterlijke sleutel gebruiken t() toch: hun tekst zit hierboven bij de dynamische.
 assert.equal(sleutelsUitScript(lees(`${C}ai-toestemming.js`)).length,0);
 // Alleen de scripts van deze pagina's halen taal.js erbij; wat de server ook gebruikt, blijft er los van.
 for(const naam of ['barcode','barcode-scan','food-search','zoek-blad','zoek-blad-model','nutrition-rings','photo-delete-confirmation'])assert.doesNotMatch(lees(`${C}${naam}.js`),/taal\.js/,naam);
});

test('het woordenboek: gewone tekst, zelfde plaatshouders en opmaak, Brits Engels, zelfde slotteken, en gelijk aan en.js waar een tekst in beide staat',()=>{
 controleerVertalingen('en-voeding.js',woordenboek);
 const bron=lees('assets/i18n/en-voeding.js');
 // Geen sleutel staat er twee keer (een object slikt dat stil in).
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>m[2].replace(/\\(['"\\])/g,'$1'));
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 assert.equal(new Set(sleutels).size,sleutels.length);
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(en,en.trim(),nl);
  assert.doesNotMatch(en,/\b(?:program|programs|recognize|recognizes|recognized|recognizing|color|favorite|favorites|canceled|center|fiber|oatmeal)\b/i,en);
  // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
  assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nl),`slotteken: ${nl}`);
  // Geen verwijt in de tekst (regel van MDK): niets wordt "te veel", "fout" of "mislukt" van de klant genoemd.
  assert.doesNotMatch(en,/\btoo much\b|\byou failed\b|\bwrong\b|\bbad\b/i,en);
  if(Object.hasOwn(basis,nl))assert.equal(en,basis[nl],`"${nl}" staat ook in en.js, met een andere vertaling`);
 }
 // Een laadtekst blijft in het Engels een laadtekst voor de vloeiende overgang (vloei.js): ze eindigt op "loading…".
 const laden=Object.keys(woordenboek).filter(nl=>/laden…$/i.test(nl));
 assert.ok(laden.length>=6,`${laden.length} laadteksten`);
 for(const nl of laden){assert.match(woordenboek[nl],/loading…$/i,nl);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true,woordenboek[nl]);}
 // De voorbeelden van zoekwoorden in de voedingsdatabank zijn sinds fase 4 Engels: de lijst heeft nu Engelse
 // namen en zoekwoorden (tests/voedingslijst-engels.test.mjs).
 assert.equal(woordenboek['Bv. kipfilet'],'E.g. chicken breast');
});

// --- Het bevestigingsscherm --------------------------------------------------------------------------------------
const ITEMS=[{name:'Lunch <b>',grams:150,kcal:210.4,eiwit:12.5,vet:3,kh:30,vezels:2}];
// Exact de uitvoer van voor de taalkeuze (commit 73eea12), voor dezelfde invoer. Alleen de zin met de macro's is sinds
// 22/12/2026 anders (nr. 5): voluit, met een komma en met een spatie voor de g, zoals overal in de app.
const KAART_NL='<article class="photo-ingredient" data-ingredient="0"><div class="photo-ingredient-head"><strong>Lunch &lt;b&gt;</strong><span data-kcal>210 kcal</span><button type="button" data-remove="0" aria-label="Verwijder Lunch &lt;b&gt;">×</button></div><p data-macros>12,5 g eiwit, 30 g koolhydraten, 3 g vet</p><div class="photo-portion"><input type="range" min="1" max="1000" step="1" value="150" data-item="0" data-field="grams" aria-label="Portie Lunch &lt;b&gt;"><input type="number" min="1" max="50000" step="any" inputmode="decimal" required value="150" data-item="0" data-field="grams" aria-label="Gram Lunch &lt;b&gt;"><span>g</span></div><details class="photo-corrections"><summary>Voedingswaarden aanpassen</summary><label>Naam<input data-item="0" data-field="name" value="Lunch &lt;b&gt;" maxlength="200" required></label><div class="photo-form-grid"><label>Kcal<input data-item="0" data-field="kcal" type="number" inputmode="decimal" min="0" max="50000" step="any" value="210.4" required></label><label>Eiwit<input data-item="0" data-field="eiwit" type="number" inputmode="decimal" min="0" max="50000" step="any" value="12.5" required></label><label>Vet<input data-item="0" data-field="vet" type="number" inputmode="decimal" min="0" max="50000" step="any" value="3" required></label><label>Koolhydraten<input data-item="0" data-field="kh" type="number" inputmode="decimal" min="0" max="50000" step="any" value="30" required></label><label>Vezels<input data-item="0" data-field="vezels" type="number" inputmode="decimal" min="0" max="50000" step="any" value="2" required></label></div></details></article>';
const KEUZE_NL='<fieldset class="photo-meals"><legend>Maaltijd</legend><label class="photo-meal "><input type="radio" name="meal" value="ontbijt" >Ontbijt</label><label class="photo-meal selected"><input type="radio" name="meal" value="lunch" checked>Lunch</label><label class="photo-meal "><input type="radio" name="meal" value="diner" >Diner</label><label class="photo-meal "><input type="radio" name="meal" value="snack" >Snacks</label></fieldset>';

test('het bevestigingsscherm: Nederlands exact zoals het was; Engels vertaalt de vaste tekst, niet de naam van het product en niet wat bewaard wordt',async()=>{
 assert.equal(ingredientCards(ITEMS),KAART_NL);
 assert.match(ingredientCards([{...ITEMS[0],kcal:1250.4}]),/<span data-kcal>1\.250 kcal<\/span>/,'een punt bij duizend, zoals op de rest van Voeding');
 assert.equal(mealChooser('lunch'),KEUZE_NL);
 assert.equal(macroRegel({eiwit:12.5,vet:3,kh:30}),'12,5 g eiwit, 30 g koolhydraten, 3 g vet');
 assert.equal(schattingText({items:[]}),'Je hebt alle porties zelf gecontroleerd.');
 assert.equal(schattingText({items:[{edited:false}]}),'Eén portie is een schatting. Controleer ze en pas aan waar nodig.');
 assert.equal(schattingText({items:[{},{},{edited:true}]}),'2 porties zijn schattingen. Controleer ze en pas aan waar nodig.');
 assert.throws(()=>mealTextPayload({datum:'2026-11-18',maaltijd:'brunch',items:[]}),{message:'Kies een maaltijdtype.'});
 assert.throws(()=>mealTextPayload({datum:'18/11/2026',maaltijd:'lunch',items:[]}),{message:'Kies een geldige datum.'});
 assert.throws(()=>mealTextPayload({datum:'2026-11-18',maaltijd:'lunch',items:[]}),{message:'Er is geen ingrediënt om toe te voegen.'});
 await inEngels(()=>{
  const kaart=ingredientCards(ITEMS);
  // De naam van het product is "Lunch": een woord dat ook in het woordenboek staat. Ze blijft staan.
  assert.match(kaart,/<strong>Lunch &lt;b&gt;<\/strong><span data-kcal>210 kcal<\/span><button type="button" data-remove="0" aria-label="Delete Lunch &lt;b&gt;">/);
  assert.match(kaart,/<p data-macros>12\.5 g protein, 30 g carbs, 3 g fat<\/p>/);
  assert.match(ingredientCards([{...ITEMS[0],kcal:1250.4}]),/<span data-kcal>1,250 kcal<\/span>/);
  assert.match(kaart,/aria-label="Portion Lunch &lt;b&gt;">.*aria-label="Grams Lunch &lt;b&gt;">/);
  assert.match(kaart,/<summary>Adjust nutritional values<\/summary><label>Name<input data-item="0" data-field="name" value="Lunch &lt;b&gt;"/);
  assert.deepEqual([...kaart.matchAll(/<label>([A-Za-z]+)<input data-item="0" data-field="([a-z]+)" type="number"/g)].map(m=>[m[1],m[2]]),[['Kcal','kcal'],['Protein','eiwit'],['Fat','vet'],['Carbs','kh'],['Fibre','vezels']],'de velden houden hun Nederlandse sleutel');
  assert.doesNotMatch(kaart,/Verwijder|Portie|Voedingswaarden|Naam|Eiwit|Koolhydraten|Vezels/);
  // Alleen de tekst wisselt: zonder de vertaalde stukken is de kaart dezelfde.
  const kaal=html=>html.replace(/aria-label="[^"]*"/g,'aria-label').replace(/<summary>[^<]*</,'<summary><').replace(/<label>[^<]*</g,'<label><').replace(/<p data-macros>[^<]*</,'<p data-macros><');
  assert.equal(kaal(kaart),kaal(KAART_NL));
  const keuze=mealChooser('lunch');
  assert.equal(keuze,'<fieldset class="photo-meals"><legend>Meal</legend><label class="photo-meal "><input type="radio" name="meal" value="ontbijt" >Breakfast</label><label class="photo-meal selected"><input type="radio" name="meal" value="lunch" checked>Lunch</label><label class="photo-meal "><input type="radio" name="meal" value="diner" >Dinner</label><label class="photo-meal "><input type="radio" name="meal" value="snack" >Snacks</label></fieldset>');
  assert.equal(schattingText({items:[]}),'You have checked all portions yourself.');
  assert.equal(schattingText({items:[{edited:false}]}),'One portion is an estimate. Check it and adjust where needed.');
  assert.equal(schattingText({items:[{},{},{edited:true}]}),'2 portions are estimates. Check them and adjust where needed.');
  assert.throws(()=>mealTextPayload({datum:'2026-11-18',maaltijd:'brunch',items:[]}),{message:'Choose a meal type.'});
  // Wat bewaard wordt, is in het Engels exact hetzelfde: de Nederlandse sleutel van de maaltijd en de naam zoals ze is.
  const bewaard=mealTextPayload({datum:'2026-11-18',maaltijd:'ontbijt',name:'Ontbijt',items:[{name:'Voeding',grams:100,kcal:1,eiwit:1,vet:1,kh:1,vezels:1}]});
  assert.deepEqual(bewaard,{datum:'2026-11-18',maaltijd:'ontbijt',items:[{name:'Voeding',source:'openai',confidence:'medium',edited:false,grams:100,kcal:1,eiwit:1,vet:1,kh:1,vezels:1}],photoUrl:null,remember:true,name:'Ontbijt',bron:'tekst'});
 });
 // De sleutels van de maaltijden zijn in geen enkele taal veranderd.
 assert.deepEqual(MEAL_TYPES,['ontbijt','lunch','diner','snack']);assert.deepEqual(MEALS,['ontbijt','lunch','diner','snack']);
 assert.deepEqual(MEAL_LABELS,{ontbijt:'Ontbijt',lunch:'Lunch',diner:'Diner',snack:'Snacks'});
 assert.equal(ingredientCards(ITEMS),KAART_NL,'terug in het Nederlands');
});

test('de foto: meldingen, de knop met een wachtende foto en de zin bij het verwijderen, in beide talen',async()=>{
 const rij={log_date:'2026-09-11',data:{items:[{name:'Rijst',kcal:195},{name:'Kip',kcal:190.4}]}};
 assert.equal(describeMeal(rij,formatDate),'Maaltijd “Rijst, Kip” (385 kcal, 2 items) van 11 sep 2026 wordt uit je dag verwijderd.');
 assert.equal(describeMeal({log_date:'2026-09-11',data:{items:[{name:'Rijst',kcal:195}]}}),'Maaltijd “Rijst” (195 kcal, 1 item) van 2026-09-11 wordt uit je dag verwijderd.');
 assert.equal(describeMeal({}),'Maaltijd “Maaltijd” (0 kcal, 0 items) van  wordt uit je dag verwijderd.');
 assert.deepEqual(photoTriggerState({asset:{id:'a'},attached:false}),{pending:true,disabled:false,label:'Foto',badge:1,name:'Foto (1), onafgewerkte foto',description:'Je foto staat klaar. Tik op Foto (1) om verder te werken.'});
 assert.deepEqual(photoTriggerState(null),{pending:false,disabled:false,label:'Foto toevoegen',badge:0,name:'',description:''});
 assert.throws(()=>validateMealPhoto(null),{message:'Kies eerst een foto.'});
 assert.throws(()=>validateMealPhoto({name:'a.heic',type:'image/heic',size:10}),{message:'HEIC wordt nog niet ondersteund. Kies JPEG, PNG of WebP, of log je maaltijd zonder foto.'});
 const vorm={maaltijd:'lunch',datum:'2026-11-18',name:'Kom',grams:'',kcal:'100',eiwit:'1',vet:'1',kh:'1',vezels:'1'},asset={id:'a',path:'p'};
 assert.throws(()=>mealPhotoPayload(vorm,asset),{message:'Vul gewicht in met een geldig positief getal. Gebruik 0 alleen als je weet dat het 0 is.'});
 assert.throws(()=>mealPhotoPayload({...vorm,grams:'100',kcal:'x'},asset),{message:'Vul calorieën in met een geldig niet-negatief getal. Gebruik 0 alleen als je weet dat het 0 is.'});
 // Een getal met een komma blijft in beide talen werken.
 assert.equal(mealPhotoPayload({...vorm,grams:'100,5'},asset).items[0].grams,100.5);
 assert.throws(()=>parseSavedPhotoQuery(new URLSearchParams('log=x')),{message:'Deze fotolink is niet geldig. Open de foto opnieuw vanuit je voedingsoverzicht.'});
 await inEngels(()=>{
  // De namen van de producten blijven staan; de datum komt in het Engels uit de schil.
  assert.equal(describeMeal(rij,formatDate),'Meal “Rijst, Kip” (385 kcal, 2 items) of 11 Sept 2026 will be deleted from your day.'.replace('Sept',new Date('2026-09-11T12:00:00Z').toLocaleDateString('en-GB',{month:'short',timeZone:'Europe/Brussels'})));
  assert.equal(describeMeal({log_date:'2026-09-11',data:{items:[{name:'Rijst',kcal:195}]}}),'Meal “Rijst” (195 kcal, 1 item) of 2026-09-11 will be deleted from your day.');
  assert.match(describeMeal({}),/^Meal “Meal” \(0 kcal, 0 items\)/);
  assert.deepEqual(photoTriggerState({asset:{id:'a'},attached:false}),{pending:true,disabled:false,label:'Photo',badge:1,name:'Photo (1), unfinished photo',description:'Your photo is ready. Tap Photo (1) to continue.'});
  assert.equal(photoTriggerState(null).label,'Add photo');
  assert.throws(()=>validateMealPhoto(null),{message:'Choose a photo first.'});
  assert.throws(()=>mealPhotoPayload(vorm,asset),{message:'Enter weight as a valid positive number. Only use 0 if you know it is 0.'});
  assert.throws(()=>mealPhotoPayload({...vorm,grams:'100',vezels:'-1'},asset),{message:'Enter fibre as a valid non-negative number. Only use 0 if you know it is 0.'});
  assert.equal(mealPhotoPayload({...vorm,grams:'100,5'},asset).items[0].grams,100.5,'een komma werkt ook in het Engels');
  // Wat bewaard wordt, is hetzelfde als in het Nederlands.
  assert.deepEqual(mealPhotoPayload({...vorm,grams:'100'},asset),{asset_id:'a',photoPath:'p',items:[{name:'Kom',source:'manual',confidence:'user',edited:true,grams:100,kcal:100,eiwit:1,vet:1,kh:1,vezels:1}],maaltijd:'lunch',datum:'2026-11-18'});
 });
});

test('de toestemming voor AI bij maaltijden: dezelfde zin als de server in het Nederlands, vertaald in het Engels',async()=>{
 const uit=async()=>[{created_at:'2026-11-13T08:00:00Z',data:{ai_maaltijd:'nee'}}];
 vergeetAiToestemming();
 await assert.rejects(()=>eisMaaltijdAi('u1',uit),{message:'AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.'});
 await inEngels(async()=>{
  vergeetAiToestemming();
  await assert.rejects(()=>eisMaaltijdAi('u1',uit),{message:'AI recognition of meals is turned off. Turn it on on the More page.'});
 });
 vergeetAiToestemming();
 assert.equal(MAALTIJD_AI_UIT,'AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.');
});

test('Mijn maaltijden en de recepten: getallen met een komma in het Nederlands en een punt in het Engels; wat bewaard wordt, verandert niet',async()=>{
 const havermout={naam:'Havermout',items:[{name:'Havermout',grams:80,kcal:300,eiwit:28.13,kh:43,vet:4.6,vezels:8}]};
 const recept={id:'r1',titel:'Kip wrap',categorie:'lunch',porties:{medium:{kcal:500,eiwit:33,kh:65.5,vet:7.5}}};
 const kookboek={naam:'Kip wrap (Medium)',items:[{name:'Kip wrap (Medium)',grams:null,kcal:500,eiwit:33,kh:65.5,vet:7.5,vezels:0}]};
 assert.equal(macroTekst(maaltijdTotalen(havermout,1.5)),'42,2 g eiwit, 64,5 g koolhydraten, 6,9 g vet, 12 g vezels');
 assert.equal(komma(1.25),'1,3');assert.equal(decimaal(1.25),'1,3');assert.equal(decimaal(2),'2');
 assert.equal(macroTekst(recept.porties.medium,{vezels:false}),'33 g eiwit, 65,5 g koolhydraten, 7,5 g vet');
 assert.equal(maaltijdItems(kookboek,1.5)[0].name,'Kip wrap (Medium) × 1,5');
 assert.throws(()=>maaltijdItems(havermout,0),{message:'Kies een aantal porties groter dan 0.'});
 assert.throws(()=>receptItem(recept,'large'),{message:'Deze portie bestaat niet voor dit recept.'});
 const nl={item:receptItem(recept,'medium'),maaltijd:receptMaaltijd(recept,'medium'),zoek:receptZoekItems([recept]),items:maaltijdItems(havermout,2)};
 await inEngels(()=>{
  assert.equal(macroTekst(maaltijdTotalen(havermout,1.5)),'42.2 g protein, 64.5 g carbs, 6.9 g fat, 12 g fibre');
  assert.equal(decimaal(1.25),'1.3');
  assert.equal(macroTekst(recept.porties.medium,{vezels:false}),'33 g protein, 65.5 g carbs, 7.5 g fat');
  assert.throws(()=>maaltijdItems(havermout,0),{message:'Choose a number of portions greater than 0.'});
  assert.throws(()=>receptItem(recept,'large'),{message:'This portion does not exist for this recipe.'});
  // De naam die in de databank komt, blijft de Nederlandse schrijfwijze houden; de titel van een recept en de
  // naam van de portie komen uit het kookboek en blijven wat ze zijn.
  assert.equal(komma(1.25),'1,3');
  assert.equal(maaltijdItems(kookboek,1.5)[0].name,'Kip wrap (Medium) × 1,5');
  assert.deepEqual({item:receptItem(recept,'medium'),maaltijd:receptMaaltijd(recept,'medium'),zoek:receptZoekItems([recept]),items:maaltijdItems(havermout,2)},nl);
  assert.equal(portieLabel('medium'),'Medium');
 });
});

// Een klein nagebootst stuk pagina: genoeg voor vertaalVasteTekst, die alleen childNodes, nodeType, nodeValue en
// getAttribute/setAttribute gebruikt.
const tekst=waarde=>({nodeType:3,nodeValue:waarde});
function el(naam,attributen={},kinderen=[]){return {nodeType:1,nodeName:naam,attributen:{...attributen},childNodes:kinderen,getAttribute(n){return Object.hasOwn(this.attributen,n)?this.attributen[n]:null;},setAttribute(n,w){this.attributen[n]=w;}};}
function nepPagina(){
 const knop=el('BUTTON',{id:'knop-foto'},[el('svg',{'aria-hidden':'true'}),tekst(' Foto toevoegen')]);
 const dag=el('BUTTON',{'aria-label':'Naar vandaag'},[tekst('Vandaag')]);
 const invoer=el('INPUT',{placeholder:'Zoek een product',title:'Havermout'});
 const regel=el('P',{},[tekst('Eiwit '),el('B',{},[tekst('…')])]);
 const vrij=el('DIV',{},[tekst('Havermout met banaan')]);
 const script=el('SCRIPT',{},[tekst('Voeding')]);
 const main=el('MAIN',{},[tekst('\n  '),knop,dag,invoer,regel,vrij,script]);
 return {doc:{title:'Voeding | MDK'},main,knop,dag,invoer,regel,vrij,script};
}
test('vertaalVasteTekst: bij Nederlands gebeurt er niets; bij Engels krijgt alleen wat letterlijk in het woordenboek staat zijn vertaling',async()=>{
 const nl=nepPagina(),voor=JSON.stringify(nl);
 assert.equal(vertaalVasteTekst(nl.doc,[nl.main]),false);
 assert.equal(JSON.stringify(nl),voor,'de pagina is niet aangeraakt');
 await inEngels(()=>{
  const en=nepPagina();
  assert.equal(vertaalVasteTekst(en.doc,[en.main,null]),true);
  assert.equal(en.doc.title,'Nutrition | MDK');
  assert.equal(en.knop.childNodes[1].nodeValue,' Add photo','de spatie na het pictogram blijft staan');
  assert.equal(en.dag.childNodes[0].nodeValue,'Today');assert.equal(en.dag.attributen['aria-label'],'Go to today');
  assert.equal(en.invoer.attributen.placeholder,'Search for a product');
  assert.equal(en.invoer.attributen.title,'Havermout','een attribuut zonder vertaling blijft staan');
  assert.equal(en.regel.childNodes[0].nodeValue,'Protein ');assert.equal(en.regel.childNodes[1].childNodes[0].nodeValue,'…');
  assert.equal(en.vrij.childNodes[0].nodeValue,'Havermout met banaan','tekst zonder vertaling blijft staan');
  assert.equal(en.script.childNodes[0].nodeValue,'Voeding','een script wordt overgeslagen');
  assert.equal(en.knop.attributen.id,'knop-foto');
  // Een tweede keer verandert niets meer, en zonder document of delen gaat het ook goed.
  assert.equal(vertaalVasteTekst(en.doc,[en.main]),true);assert.equal(en.dag.childNodes[0].nodeValue,'Today');
  assert.equal(vertaalVasteTekst(null),true);
 });
 assert.deepEqual([...VASTE_ATTRIBUTEN],['aria-label','placeholder','title','alt']);
});

test('de voedingspagina: geen data-t, vertaald voor ze iets tekent, getallen en datums via taal.js, en de maaltijd met haar Nederlandse sleutel bewaard',async()=>{
 const voeding=lees('app/voeding.html');
 assert.doesNotMatch(voeding,/\sdata-t[\s>=-]/,'de vaste tekst wordt door vaste-tekst.js vertaald, niet met data-t');
 assert.match(voeding,/<html lang="nl">/);
 assert.match(voeding,/await mountShell\(\{active:'voeding'\}\);\n(?:    \/\/[^\n]*\n)+    vertaalPagina\(document\);\n    vertaalVasteTekst\(document, \[document\.querySelector\('main'\), \.\.\.document\.querySelectorAll\('\.modal-achter'\)\]\);\n/);
 assert.ok(voeding.indexOf('vertaalVasteTekst(document,')<voeding.indexOf('const sessie = await startSessie('),'voor de pagina zelf iets tekent');
 // De sleutels die bewaard worden, staan er zoals voorheen; alleen de naam op het scherm volgt de taal.
 assert.match(voeding,/const MAALTIJDEN = \['ontbijt', 'lunch', 'diner', 'snack'\];/);
 assert.match(voeding,/const MAALTIJD_LABEL = \{ ontbijt: t\('Ontbijt'\), lunch: t\('Lunch'\), diner: t\('Diner'\), snack: t\('Snacks'\) \};/);
 // Sinds 22/12/2026 hoort het blad bij de maaltijd van de plus: actieMaaltijd draagt de Nederlandse sleutel.
 assert.match(voeding,/const rijVan = \(items, maaltijd, extra = \{\}\) => \(\{ datum: dag, maaltijd, items, photoUrl: null, remember: false, \.\.\.extra \}\);/);
 assert.match(voeding,/data-toevoegen="\$\{m\}"/);assert.match(voeding,/b\.addEventListener\('click', \(\) => openEten\(b\.dataset\.toevoegen\)\)/);
 assert.match(voeding,/actieMaaltijd = pendingMaaltijd = maaltijd \|\| raadMaaltijd\(\);/);
 // Getallen en datums: nergens nog een vaste Nederlandse locale.
 assert.doesNotMatch(voeding.slice(voeding.indexOf('<script type="module">')),/nl-BE/);
 assert.match(voeding,/new Intl\.DateTimeFormat\(locale\(\), \{ day: 'numeric', month: 'long', timeZone:'Europe\/Brussels' \}\)/,'de maand voluit (nr. 5)');
 assert.equal(voeding.split('toonGetal(').length-1,7);
 // Kcal staat sinds 22/12/2026 op elk scherm van voeding met dezelfde functie, ook in het blad na een foto of een
 // beschrijving: "1.250 kcal", in het Engels "1,250 kcal".
 for(const pad of ['photo-flow.js','meal-text-flow.js','meal-review.js','recept-portie.js','meals.js'].map(naam=>`${C}${naam}`).concat('app/voeding.html'))assert.doesNotMatch(lees(pad),/Math\.round\([^`]*\} kcal`/,pad);
 // Invoer met een komma blijft werken, los van de taal.
 assert.match(voeding,/const rauw = \$\(`eigen-\$\{veld\}`\)\.value\.trim\(\)\.replace\(',', '\.'\);/);
 // De naam van een voedingsmiddel, een recept of een eigen maaltijd gaat nooit door t().
 assert.match(voeding,/<span class="item-naam">\$\{escapeHtml\(naam\)\}<\/span>/);assert.match(voeding,/naam = schermNaam\(it\);/);
 assert.match(lees(`${C}eten-blad.js`),/maak\('span','zoek-naam',naam\)/);
 assert.match(lees(`${C}portie-blad.js`),/export const bladTitel=naam=>`<h2 class="blad-titel[^`]*\$\{e\(naam\)\}<\/h2>`;/);
 for(const pad of [...SCRIPTS,'app/voeding.html'])assert.doesNotMatch(lees(pad),/\bt\(\s*(?:e\()?(?:item|it|meal|m|row\.data|recept|gekozen|product)\.(?:name|naam|titel)\b/,pad);
 // De andere scripts: de locale komt uit taal.js. Zoeken in de eigen maaltijden loopt sinds 22/12/2026 ook op de pagina
 // Mijn maaltijden via zoekMaaltijden() (mijn-maaltijden-model.js), dus ook daar staat geen vaste locale meer.
 for(const pad of SCRIPTS)assert.doesNotMatch(lees(pad).replace(/\/\/[^\n]*/g,''),/nl-BE/,pad);
 assert.match(lees(`${C}meals.js`),/const zichtbaar=zoekMaaltijden\(lijst,\$\('meal-search'\)\.value\);/);
 assert.match(lees(`${C}meal-text-flow.js`),/herkenner\.lang = locale\(\);/);
 // De twee kleine pagina's dragen data-t en roepen vertaalPagina op na de schil.
 for(const [pad,script] of [['app/maaltijden.html','meals.js'],['app/foto.html','photo.js']]){
  assert.match(lees(pad),/<title data-t>/,pad);assert.match(lees(pad),/<html lang="nl">/,pad);
  assert.match(lees(`${C}${script}`),/await mountShell\(\{active:'voeding'\}\);\n(?:\/\/[^\n]*\n)+vertaalPagina\(document\);\n/,script);
 }
 // De namen van de talen en de getallen zelf.
 assert.equal(taal(),'nl');assert.equal(locale(),'nl-BE');assert.equal(getal(1850),'1.850');
 await inEngels(()=>{assert.equal(getal(1850),'1,850');assert.equal(t('Toevoegen aan {maaltijd}',{maaltijd:t('Ontbijt').toLowerCase()}),'Add to breakfast');assert.equal(t('kcal te veel'),'kcal over target');});
 assert.equal(t('Toevoegen aan {maaltijd}',{maaltijd:t('Ontbijt').toLowerCase()}),'Toevoegen aan ontbijt');
});
