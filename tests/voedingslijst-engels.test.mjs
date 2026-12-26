import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {MD_PATH,JSON_PATH,EN_JSON_PATH,parseVoedingsmiddelen,parseEngels,serialiseer,serialiseerEngels} from '../scripts/sync-voedingsmiddelen.mjs';
import {normaliseer,bereidVoor,zoekVoeding} from '../assets/features/client/food-search.js';
import {ENGELSE_LIJST,leesEngelseLijst,gebruikEngelseLijst,laadEngelseLijst,metEngels,toonNaam,lijstNaam,gelogdeNaam,maaltijdNaam,engelseNamen} from '../assets/features/client/voedingslijst-taal.js';
import {leesMaaltijden,zoekMaaltijden,maaltijdItems} from '../assets/features/client/mijn-maaltijden-model.js';
import {basisVanItem,basisVanProduct,itemMet,nieuwItem} from '../assets/features/client/voeding-portie-model.js';
import {gebruikTaal,taal} from '../assets/ui/taal.js';
import {PUBLIC_ASSETS,canCacheRequest} from '../assets/ui/pwa-policy.js';
import {metScript} from './helpers/pagina-met-script.mjs';

// De voedingslijst in het Engels (taalkeuze fase 4, 19/11/2026). Elke rij van data/voedingsmiddelen.md draagt een
// Engelse naam en Engelse zoekwoorden; die gaan naar data/voedingsmiddelen-en.json, dat alleen een Engelstalige
// klant ophaalt. Met Nederlands verandert er niets; bewaard wordt altijd de Nederlandse naam.
const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const md=readFileSync(MD_PATH,'utf8');
const items=JSON.parse(readFileSync(JSON_PATH,'utf8')).items;
const enJson=readFileSync(EN_JSON_PATH,'utf8'),enData=JSON.parse(enJson);
const engels=parseEngels(md);
const inEngels=async werk=>{await gebruikTaal('en');gebruikEngelseLijst(enData);try{return await werk();}finally{gebruikEngelseLijst(null);await gebruikTaal('nl');}};

test('één bron: het Engelse bestand is exact wat de bron oplevert, en het Nederlandse bestand is niet veranderd',()=>{
 assert.equal(enJson,serialiseerEngels(engels),'draai node scripts/sync-voedingsmiddelen.mjs');
 assert.equal(readFileSync(JSON_PATH,'utf8'),serialiseer(parseVoedingsmiddelen(md)));
 // Het Nederlandse bestand draagt geen Engels: een Nederlandstalige klant haalt geen byte extra op.
 for(const it of items)assert.deepEqual(Object.keys(it),['name','aliases','category','subcategory','portie','macros','micros'],it.name);
 assert.deepEqual(Object.keys(enData),['version','count','items']);
 assert.equal(enData.count,items.length);
});

test('volledigheid: elk voedingsmiddel en elke thuismaaltijd heeft een Engelse naam, in dezelfde volgorde als de lijst',()=>{
 assert.ok(items.length>=1409,`${items.length} items`);
 assert.deepEqual(engels.map(r=>r.nl),items.map(it=>it.name),'elke rij van de bron staat in beide bestanden, in dezelfde volgorde');
 assert.deepEqual(Object.keys(enData.items),items.map(it=>it.name));
 const gezien=new Map();
 for(const r of engels){
  assert.ok(r.name&&r.name===r.name.trim()&&r.name.length>=3,`geen Engelse naam: ${r.nl}`);
  assert.ok(r.name.length<=110,`te lang: ${r.name}`);
  assert.match(r.name,/^[A-Z0-9É]/,`begint niet met een hoofdletter of cijfer: ${r.name}`);
  // Geen opmaak, geen gedachtestreepje, geen emoji; een naam die de tabel van de bron niet breekt.
  assert.doesNotMatch(r.name,/[|<>–—\u{1F300}-\u{1FAFF}]|\s{2}/u,r.name);
  const sleutel=r.name.toLowerCase();
  assert.ok(!gezien.has(sleutel),`dezelfde Engelse naam voor "${r.nl}" en "${gezien.get(sleutel)}": ${r.name}`);gezien.set(sleutel,r.nl);
 }
 const thuis=items.filter(it=>it.category==='MAALTIJDEN THUIS (GEMIDDELD BORD)');
 assert.ok(thuis.length>=36);
 for(const m of thuis)assert.match(enData.items[m.name][0],/plate|bowl|container|wraps|slices of brown bread|no fries/,m.name);
});

// Dezelfde regels als voor de Nederlandse zoekwoorden, plus: geen woord dat er al staat (dat maakt het bestand
// alleen groter).
test('de Engelse zoekwoorden: kleine letters, niet dubbel, niet enkel een bereidingswoord, en niet wat de Nederlandse kolom al heeft',()=>{
 const los=new Set(['cooked','boiled','dry','dried','raw','uncooked','fried','baked','drained','prepared','fresh','tinned','canned','frozen']);
 let totaal=0;
 items.forEach((it,i)=>{
  const r=engels[i],nl=new Set(it.aliases.map(normaliseer)),eigen=new Set([normaliseer(r.name)]);
  for(const a of r.aliases){
   totaal++;
   assert.equal(a,a.toLowerCase().trim(),`${r.nl}: ${a}`);assert.ok(a.length>=2&&a.length<=60,`${r.nl}: ${a}`);
   assert.doesNotMatch(a,/[|<>]/,a);
   assert.ok(!los.has(a),`${r.nl}: losse zoekterm "${a}"`);
   const sleutel=normaliseer(a);
   assert.ok(!eigen.has(sleutel),`${r.nl}: "${a}" staat er twee keer of is de naam zelf`);eigen.add(sleutel);
   assert.ok(!nl.has(sleutel),`${r.nl}: "${a}" staat al bij de Nederlandse zoekwoorden`);
  }
 });
 assert.ok(totaal>=1500,`${totaal} Engelse zoekwoorden`);
});

test('consistentie: hetzelfde Nederlandse woord krijgt overal dezelfde Engelse vorm',()=>{
 const en=nl=>enData.items[nl][0];
 const regels=[[/, droog gewogen$/,/, dry \(uncooked\)$/],[/, gekookt$/,/, cooked$/],[/\(sneetje\)/,/\bslice[,)]/],[/\(plak\)|, plak\)/,/slice\)/],[/\b1 stuk\b/,/\b1 piece\b/],[/\d stuks\)/,/\d pieces\)/],
  [/gerookt/i,/smoked/i],[/\(blik\)|uit blik/,/tinned/i],[/diepvries/i,/frozen/i],[/kant-en-klaar/i,/ready/i],[/\(thuis, /,/\(home-made, /],[/gegrild/i,/grilled/i],[/\brauw\b/,/\braw\b/i],
  [/volkoren/i,/wholemeal|wholewheat|wholegrain/i],[/\(resto/,/\brestaurant\b/],[/1 portie\)|\(portie\)/,/portion\)/],[/1 bord\)/,/1 plate\)/],[/1 kom\)/,/1 bowl\)/],[/uitgelekt/,/drained/],[/\(gerecht/,/\bdish\b/],
  [/\(glas\)/,/\(glass\)/],[/\(borrel\)/,/shot\)/],[/\(33cl\)/,/\(33 cl\)/],[/\(handvol\)/,/handful\)/],[/gekookt/i,/cooked|boiled/i],[/gebakken/i,/fried|baked|roast/i],[/\(vers\)/,/fresh\)/],[/gemalen\)/,/\(ground\)/],[/\(gedroogd\)/,/\(dried\)/],
  [/yoghurt/i,/yoghurt/i],[/kwark/i,/quark/i],[/\bfriet(?:jes|en)?\b/,/\bfries\b/i],[/vegetarisch/i,/vegetarian|plant-based/i],[/^vegan /i,/^vegan /i],[/proteine/i,/protein/i]];
 for(const it of items)for(const [nl,verwacht] of regels)if(nl.test(it.name))assert.match(en(it.name),verwacht,`${it.name} → ${en(it.name)}`);
 // Droog en nat (gekookt gewogen): elk droog item heeft in het Engels dezelfde stam als zijn gekookte tegenhanger.
 const droog=items.filter(it=>it.name.endsWith(', droog gewogen'));
 assert.ok(droog.length>=20);
 for(const d of droog)assert.equal(en(d.name).replace(/, dry \(uncooked\)$/,''),en(d.name.replace(', droog gewogen',', gekookt')).replace(/, cooked$/,''),d.name);
 // Mager, halfvol en vol.
 assert.equal(en('Melk halfvol'),'Semi-skimmed milk');assert.equal(en('Melk volle'),'Whole milk');assert.equal(en('Magere melk'),'Skimmed milk');
 assert.equal(en('Kwark magere'),'Low-fat quark (plattekaas)');assert.equal(en('Volle kwark'),'Full-fat quark');
 assert.equal(en('Yoghurt natuur magere'),'Low-fat natural yoghurt');assert.equal(en('Yoghurt natuur volle'),'Full-fat natural yoghurt');
});

test('Brits Engels in de namen, met de Amerikaanse varianten als zoekwoord; streekproducten houden hun naam met een omschrijving',async()=>{
 for(const r of engels)assert.doesNotMatch(r.name,/\b(?:yogurt|zucchini|eggplant|cilantro|arugula|scallions?|fiber|oatmeal|flavor|color|chili|donut|cookies|candy|canned|whole wheat|ground (?:beef|turkey|pork|chicken|lamb))\b/i,r.name);
 const en=nl=>enData.items[nl][0];
 for(const [nl,naam] of [['Stoofvlees (gerecht)','Stoofvlees (Flemish beef stew, dish)'],['Americain (vleeswaren, schel)','Filet americain (Belgian raw beef spread)'],['Speculoos (1)','Speculoos biscuit (1)'],['Choco (nutella)','Chocolate spread (choco, Nutella)'],['Witloof','Chicory (Belgian endive)'],['Frikandel (gefrituurd)','Frikandel (deep-fried minced-meat sausage)'],['Luikse wafel','Liège waffle'],['Boterhammen met choco (2 sneden bruin)','Bread with chocolate spread (2 slices of brown bread)']])assert.equal(en(nl),naam);
 await inEngels(()=>{
  const db=bereidVoor(metEngels(items)),eerste=q=>zoekVoeding(db,q,1)[0]?.name;
  for(const [zoek,nl] of [['zucchini','Courgette'],['eggplant','Aubergine'],['cilantro','Korianderblad (vers)'],['arugula','Rucola'],['scallion','Lente-ui'],['shrimp','Garnalen gepeld'],['french fries','Frietjes (frituur)'],['ground beef','Gehakt rund (gebraden)'],['canned tuna','Tonijn in water'],['skim milk','Magere melk'],['yogurt','Yoghurt natuur magere'],['bell pepper','Paprika rood'],['donut','Donut'],['plattekaas','Kwark magere'],['choco','Choco (nutella)']])assert.equal(eerste(zoek),nl,zoek);
  // "chips" is in het Brits wat een Amerikaan fries noemt, en omgekeerd: de klant krijgt beide te zien.
  const chips=zoekVoeding(db,'chips',8).map(it=>toonNaam(it));
  assert.ok(chips.some(naam=>/crisps/i.test(naam))&&chips.some(naam=>/^Fries/.test(naam)),chips.join(' | '));
 });
});

test('Nederlands: de Engelse lijst wordt niet opgehaald, metEngels doet niets en de zoekfunctie krijgt exact wat ze kreeg',async()=>{
 assert.equal(taal(),'nl');
 let opgehaald=0;
 assert.equal(await laadEngelseLijst(async()=>{opgehaald++;return {ok:true,json:async()=>enData};}),null);
 assert.equal(opgehaald,0,'in het Nederlands vertrekt er geen aanvraag');
 assert.equal(metEngels(items),items,'dezelfde lijst, niet eens een kopie');
 // Ook als de lijst er toch zou zijn (een test zette ze), blijft het scherm in het Nederlands Nederlands.
 gebruikEngelseLijst(enData);
 try{
  assert.equal(metEngels(items),items);
  assert.equal(lijstNaam('Kipfilet gegrild'),'Kipfilet gegrild');assert.equal(gelogdeNaam({name:'Banaan',source:'mdk'}),'Banaan');
  assert.equal(maaltijdNaam('Banaan, Kipfilet gegrild'),'Banaan, Kipfilet gegrild');assert.deepEqual(engelseNamen(['Banaan']),[]);
  assert.equal(toonNaam({name:'Banaan',en:{name:'Banana'}}),'Banaan');
 }finally{gebruikEngelseLijst(null);}
 // Wat food-search.js voorbereidt, draagt zonder Engels geen enkel extra veld.
 const db=bereidVoor(items);
 for(const it of db)assert.deepEqual(Object.keys(it),['name','aliases','category','subcategory','portie','macros','micros','_naam','_aliases'],it.name);
 // Een steekproef van de Nederlandse rangschikking (de volledige staat in tests/food-search.test.mjs, ongewijzigd).
 const namen=(q,n=3)=>zoekVoeding(db,q,n).map(it=>it.name);
 assert.deepEqual(namen('rijst',2),['Witte rijst, gekookt','Witte rijst, droog gewogen']);
 assert.deepEqual(namen('kipfilet',1),['Kipfilet gegrild']);
 assert.deepEqual(namen('ham',1),['Beenhem (vleeswaren, schel)']);
 // Een Engels woord dat niet in de Nederlandse kolommen staat, vindt in het Nederlands niets: de Engelse kolommen doen niet mee.
 assert.deepEqual(namen('chicken breast'),[]);assert.deepEqual(namen('uncooked'),[]);
 assert.doesNotMatch(lees('assets/features/client/food-search.js'),/import /,'food-search.js laadt niets en kent geen taal');
});

test('Engels zoeken: op de Engelse naam en zoekwoorden, en nog altijd op de Nederlandse',async()=>{
 await inEngels(()=>{
  const db=bereidVoor(metEngels(items));
  const nl=(q,n=1)=>zoekVoeding(db,q,n).map(it=>it.name),toon=(q,n=1)=>zoekVoeding(db,q,n).map(it=>toonNaam(it));
  // De drie voorbeelden van de opdracht.
  assert.deepEqual(toon('chicken breast'),['Chicken breast, grilled']);assert.deepEqual(nl('chicken breast'),['Kipfilet gegrild']);
  assert.deepEqual(toon('oats'),['Rolled oats, dry']);assert.deepEqual(nl('oats'),['Havervlokken droog']);
  assert.deepEqual(toon('rice cooked'),['White rice, cooked']);assert.deepEqual(nl('rice cooked'),['Witte rijst, gekookt']);
  // Droog en nat, zoals in het Nederlands.
  assert.deepEqual(toon('rice',2),['White rice, cooked','White rice, dry (uncooked)']);
  for(const [zoek,naam] of [['cooked rice','White rice, cooked'],['rice dry','White rice, dry (uncooked)'],['dry rice','White rice, dry (uncooked)'],['uncooked rice','White rice, dry (uncooked)'],['pasta dry','Pasta, dry (uncooked)'],['spaghetti dry','Pasta, dry (uncooked)'],['couscous dry','Couscous, dry (uncooked)'],['quinoa cooked','Quinoa, cooked'],['basmati','Basmati rice, cooked']])assert.deepEqual(toon(zoek),[naam],zoek);
  assert.ok(zoekVoeding(db,'rice dry').every(it=>/dry|droog/.test(`${it._naamEn} ${it._aliasesEn.join(' ')} ${it._naam} ${it._aliases.join(' ')}`)));
  // Een gewoon basisproduct wint van een samenstelling.
  for(const [zoek,naam] of [['cheese','Gouda, mild (young)'],['ham','Cooked ham (deli meat, slice)'],['milk','Semi-skimmed milk'],['bread','White bread (slice)'],['egg','Boiled egg (1)'],['potato','Potato, boiled'],['banana','Banana'],['butter','Butter'],['tuna','Tuna in water'],['salmon','Salmon, grilled'],['beer','Lager beer (33 cl)'],['coffee','Black coffee'],['quark','Low-fat quark (plattekaas)'],['peanut butter','Peanut butter']])assert.deepEqual(toon(zoek),[naam],zoek);
  // Meervoud en enkelvoud.
  for(const [zoek,naam] of [['tomatoes','Tomato'],['potatoes','Potato, boiled'],['eggs','Boiled egg (1)'],['cherry','Cherries'],['strawberry','Strawberries'],['blueberry','Blueberries'],['mushroom','Mushrooms'],['meatballs','Meatballs (in tomato sauce)']])assert.deepEqual(toon(zoek),[naam],zoek);
  // De thuismaaltijden.
  assert.deepEqual(nl('spaghetti bolognese'),['Spaghetti bolognese (thuis, 1 bord)']);assert.deepEqual(toon('spaghetti bolognese'),['Spaghetti bolognese (home-made, 1 plate)']);
  assert.deepEqual(toon('meal prep'),['Chicken, rice and broccoli (meal prep, 1 container)']);
  assert.deepEqual(toon('cheese sandwich'),['Bread with cheese (2 slices of brown bread)']);
  // Nederlands blijft werken in een Engelse app: dezelfde items als in het Nederlands, met hun Engelse naam.
  for(const [zoek,naam,engelseNaam] of [['kipfilet','Kipfilet gegrild','Chicken breast, grilled'],['rijst nat','Witte rijst, gekookt','White rice, cooked'],['rijst droog','Witte rijst, droog gewogen','White rice, dry (uncooked)'],['droge rijst','Witte rijst, droog gewogen','White rice, dry (uncooked)'],['kaas','Gouda jong','Gouda, mild (young)'],['stoemp','Wortelstoemp met worst (thuis, 1 bord)','Carrot stoemp (mash) with sausage (home-made, 1 plate)'],['krielaardappelen','Krielaardappel gekookt','Baby potato, boiled'],['boterhammen met kaas','Boterhammen met kaas (2 sneden bruin)','Bread with cheese (2 slices of brown bread)'],['kwatta','Chocopasta puur','Dark chocolate spread (choco)'],['havermout','Havermout gekookt (met water)','Porridge, cooked (with water)']]){
   assert.deepEqual(nl(zoek),[naam],zoek);assert.deepEqual(toon(zoek),[engelseNaam],zoek);
  }
  // De twee talen door elkaar, lege en onbekende zoekopdrachten.
  assert.deepEqual(nl('kip breast'),['Kipfilet gegrild']);
  assert.deepEqual(zoekVoeding(db,'   '),[]);assert.deepEqual(zoekVoeding(db,'xqzv'),[]);assert.ok(zoekVoeding(db,'a').length<=30);
  // Een item zonder Engelse naam (een eigen item van de coach, een recept) zoekt zoals altijd.
  const gemengd=bereidVoor([...metEngels(items),{name:'Coachreep',aliases:['reep van de coach'],portie:{display:'40g',grams:40,unit:'g'},macros:{kcal:150,eiwit:10,vet:5,kh:15,vezels:2}},{name:'Kip wrap',aliases:[],source:'kookboek',portie:{display:'Medium'},macros:{kcal:500,eiwit:33,vet:7.5,kh:65.5,vezels:0}}]);
  assert.equal(zoekVoeding(gemengd,'coachreep',1)[0].name,'Coachreep');assert.equal(toonNaam(zoekVoeding(gemengd,'coachreep',1)[0]),'Coachreep');
  assert.equal(zoekVoeding(gemengd,'kip wrap',1)[0].name,'Kip wrap');assert.equal(toonNaam(zoekVoeding(gemengd,'kip wrap',1)[0]),'Kip wrap');
 });
});

test('weergave: Engels op het scherm, Nederlands in wat bewaard wordt; wat niet uit de lijst komt, blijft wat het is',async()=>{
 await inEngels(()=>{
  const kip=metEngels(items).find(it=>it.name==='Kipfilet gegrild');
  assert.equal(kip.name,'Kipfilet gegrild','de naam die bewaard wordt, blijft Nederlands');
  assert.equal(kip.en.name,'Chicken breast, grilled');assert.equal(toonNaam(kip),'Chicken breast, grilled');
  assert.ok(kip.aliases.includes('kipfilet'),'de Nederlandse zoekwoorden blijven staan');
  assert.equal(lijstNaam('Witte rijst, gekookt'),'White rice, cooked');assert.equal(lijstNaam('Mama’s lasagne'),'Mama’s lasagne');assert.equal(lijstNaam(undefined),undefined);
  // Een dag: een item uit de lijst (mdk) of uit Mijn maaltijden (saved) op zijn exacte naam; al de rest blijft.
  assert.equal(gelogdeNaam({name:'Kipfilet gegrild',source:'mdk'}),'Chicken breast, grilled');
  assert.equal(gelogdeNaam({name:'Banaan',source:'saved'}),'Banana');assert.equal(gelogdeNaam({name:'Banaan'}),'Banana');
  assert.equal(gelogdeNaam({name:'Havermout met banaan',source:'mdk'}),'Havermout met banaan','wat de klant zelf typte');
  assert.equal(gelogdeNaam({name:'kipfilet gegrild',source:'mdk'}),'kipfilet gegrild','alleen de exacte naam van de lijst');
  for(const source of ['off','openai','claude','kookboek','manual','OFF'])assert.equal(gelogdeNaam({name:'Banaan',source}),'Banaan',`${source}: een merkproduct, een AI-schatting, een recept en een eigen invoer blijven wat ze zijn`);
  // Een maaltijd zonder eigen naam heet naar haar items; een naam van de klant blijft staan.
  assert.equal(maaltijdNaam('Kipfilet gegrild, Witte rijst, gekookt, Broccoli'),'Chicken breast, grilled, White rice, cooked, Broccoli');
  assert.equal(maaltijdNaam('Banaan'),'Banana');
  assert.equal(maaltijdNaam('Kipfilet gegrild, mijn saus'),'Kipfilet gegrild, mijn saus','één deel dat niet uit de lijst komt: de naam blijft heel');
  assert.equal(maaltijdNaam('Havermout met banaan'),'Havermout met banaan');assert.equal(maaltijdNaam(''),'');
  assert.deepEqual(engelseNamen(['Banaan','Havermout','Kwark magere']),['Banana','Low-fat quark (plattekaas)']);
  // Mijn maaltijden: zoeken op de Engelse naam van een ingrediënt, en wat naar de dag gaat blijft Nederlands.
  const rijen=[{id:1,data:{name:'Ontbijt van Kim',items:[{name:'Havervlokken droog',grams:50,kcal:190,eiwit:7,vet:3.5,kh:30,vezels:5},{name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:24,vezels:3}]}}];
  const metEngelseZoek=leesMaaltijden(rijen,engelseNamen);
  assert.deepEqual(zoekMaaltijden(metEngelseZoek,'rolled oats').map(m=>m.naam),['Ontbijt van Kim']);
  assert.deepEqual(zoekMaaltijden(metEngelseZoek,'banana').map(m=>m.naam),['Ontbijt van Kim']);
  assert.deepEqual(zoekMaaltijden(metEngelseZoek,'havervlokken').map(m=>m.naam),['Ontbijt van Kim'],'Nederlands blijft werken');
  assert.deepEqual(zoekMaaltijden(leesMaaltijden(rijen),'banana'),[],'zonder de extra zoektekst is alles zoals het was');
  assert.deepEqual(maaltijdItems(metEngelseZoek[0],2).map(it=>it.name),['Havervlokken droog','Banaan']);
 });
 assert.equal(leesMaaltijden([{id:1,data:{name:'A',items:[{name:'Banaan',grams:1,kcal:1,eiwit:1,vet:1,kh:1,vezels:1}]}}])[0].zoek,'a banaan');
});

test('de Engelse lijst laden: één aanvraag, nagekeken, en bij een storing blijven de namen Nederlands',async()=>{
 await gebruikTaal('en');gebruikEngelseLijst(null);
 try{
  const gevraagd=[];
  const lukt=async pad=>{gevraagd.push(pad);return {ok:true,json:async()=>enData};};
  const stuk=async pad=>{gevraagd.push(pad);return {ok:false,status:503,json:async()=>({})};};
  assert.equal(await laadEngelseLijst(stuk),null);
  assert.equal(lijstNaam('Banaan'),'Banaan','zonder lijst blijft de naam Nederlands');assert.equal(metEngels(items),items);
  assert.equal(await laadEngelseLijst(async()=>{throw new Error('geen verbinding');}),null);
  assert.equal(await laadEngelseLijst(async()=>({ok:true,json:async()=>({items:{}})})),null,'een leeg bestand telt niet');
  const [a,b]=await Promise.all([laadEngelseLijst(lukt),laadEngelseLijst(lukt)]);
  assert.equal(a,b);assert.equal(a.size,items.length);
  await laadEngelseLijst(lukt);
  assert.deepEqual(gevraagd,[ENGELSE_LIJST,ENGELSE_LIJST],'na een mislukte poging één nieuwe aanvraag, daarna geen meer');
  assert.equal(lijstNaam('Banaan'),'Banana');
  // Een rij die niet klopt, valt weg; de rest blijft bruikbaar.
  const gelezen=leesEngelseLijst({items:{Banaan:['Banana','bananas',7,''],Appel:[''],Peer:'Pear',Kiwi:['Kiwi']}});
  assert.deepEqual([...gelezen],[['Banaan',{name:'Banana',aliases:['bananas']}],['Kiwi',{name:'Kiwi',aliases:[]}]]);
  assert.equal(leesEngelseLijst(null).size,0);assert.equal(leesEngelseLijst({items:[]}).size,0);
 }finally{gebruikEngelseLijst(null);await gebruikTaal('nl');}
});

test('snelheid en cache: het Engelse bestand is klein, alleen de taalmodule van de lijst kent het, en de service worker haalt het niet vooraf op',()=>{
 assert.equal(ENGELSE_LIJST,'/data/voedingsmiddelen-en.json');
 const grootte=statSync(EN_JSON_PATH).size;
 assert.ok(grootte<130_000,`${grootte} bytes: het Engelse bestand hoort klein te blijven`);
 assert.ok(grootte<statSync(JSON_PATH).size/5,'veel kleiner dan de lijst zelf');
 // Niet in de lijst die de service worker bij installatie ophaalt; wel te bewaren zodra een Engelstalige klant het ophaalde.
 assert.ok(!PUBLIC_ASSETS.includes(ENGELSE_LIJST));
 const origin='https://staging.mdk.test';
 assert.equal(canCacheRequest({url:new URL(ENGELSE_LIJST,origin).href,method:'GET',headers:new Headers()},origin),true);
 assert.doesNotMatch(lees('sw.js'),/voedingsmiddelen/);
 // Geen pagina en geen ander script noemt het bestand: het loopt altijd via laadEngelseLijst(), dat in het Nederlands niets doet.
 for(const pad of ['app/voeding.html','app/maaltijden.html','assets/features/client/meals.js','assets/features/client/mijn-maaltijden-flow.js','assets/features/client/food-search.js','assets/ui/taal.js','assets/ui/shell.js'])assert.doesNotMatch(lees(pad),/voedingsmiddelen-en/,pad);
 const module=lees('assets/features/client/voedingslijst-taal.js');
 assert.match(module,/export function laadEngelseLijst\(haal=globalThis\.fetch\)\{\n if\(!engels\(\)\)return Promise\.resolve\(null\);/);
 assert.equal(module.split('ENGELSE_LIJST').length-1,2,'één plaats waar het bestand opgehaald wordt');
});

test('de pagina\'s: de Engelse naam komt alleen op het scherm, en wat bewaard wordt draagt de Nederlandse naam',()=>{
 const voeding=lees('app/voeding.html'),script=voeding.slice(voeding.indexOf('<script type="module">'));
 // Bewaard: de naam van het item uit de lijst zelf. Sinds 22/12/2026 maakt voeding-portie-model.js wat er bewaard wordt;
 // de pagina geeft het product mee zoals het in de lijst staat, met zijn Engelse naam ernaast.
 const banaan={name:'Banaan',en:{name:'Banana',aliases:['bananas']},source:'mdk',portie:{grams:120,unit:'g'},macros:{kcal:107,eiwit:1.3,vet:0.4,kh:24,vezels:3}};
 for(const bewaard of [nieuwItem(basisVanProduct(banaan),120),nieuwItem(basisVanProduct(banaan),60),itemMet(basisVanItem(nieuwItem(basisVanProduct(banaan),120)),150)]){
  assert.equal(bewaard.name,'Banaan');assert.doesNotMatch(JSON.stringify(bewaard),/Banana|"en"/);
 }
 assert.match(script,/const basis = product\.gelogd \? basisVanItem\(product\.gelogd\) : basisVanProduct\(product\);/);
 assert.match(script,/const itemBij = \(hoeveel\) => product\.gelogd \? itemMet\(basis, hoeveel\) : nieuwItem\(basis, hoeveel\);/,'het portieblad');
 assert.match(script,/const item = nieuwItem\(\{ \.\.\.basisVanProduct\(product\), start: gram \}, gram\);/,'de plus bij een zoekresultaat');
 assert.match(script,/\|\| dit\.items\.map\(\(it\) => it\.name\)\.join\(', '\)\.slice\(0, 200\);/,'een maaltijd in opbouw zonder naam');
 assert.doesNotMatch(script,/name:\s*(?:toonNaam|gelogdeNaam|lijstNaam|maaltijdNaam)\(/,'geen Engelse naam in een object dat bewaard wordt');
 assert.doesNotMatch(script,/\.en\.name/,'de pagina toont de Engelse naam via toonNaam()');
 // De lijst komt erbij voor de zoekfunctie, en de dag tekent opnieuw zodra ze er is. Alleen bij Engels.
 assert.match(script,/const lijstInEngels = taal\(\) !== 'nl';\n    laadEngelseLijst\(\);/);
 assert.match(script,/j\.items = metEngels\(j\.items\);\n            db = bereidVoor\(/);
 assert.match(script,/if \(lijstInEngels\) laadEngelseLijst\(\)\.then\(\(lijst\) => \{ if \(lijst\) render\(\); \}\);/);
 // Zoekresultaat, portieblad, daglijst en het mandje van een maaltijd in opbouw. De maat ("1 stuk") hangt aan de
 // Nederlandse naam; een pictogram staat er sinds 22/12/2026 niet meer bij (nr. 5).
 assert.match(script,/return etenRij\(\{ naam: naamZonderMaat\(toonNaam\(product\), maat\), onder:/);
 assert.match(script,/const naam = product\.gelogd \? schermNaam\(product\.gelogd\) : naamZonderMaat\(toonNaam\(product\), maat\);/);
 assert.match(script,/const schermNaam = \(item\) => naamZonderMaat\(portiesUitNaam\(gelogdeNaam\(item\) \|\| '\?'\)\.naam, maatVan\(item\)\);/);
 assert.match(script,/const maatVan = \(item\) => gewoneMaat\(maten, item\.name\);/);
 assert.match(script,/opsomming\(mItems\.map\(\(it\) => \(\{ naam: gelogdeNaam\(it\) \|\| '\?', bron: it\.source \}\)\)\)/);
 assert.match(script,/<div class="opbouw-item"><span>\$\{escapeHtml\(schermNaam\(it\)\)\}<\/span>/);
 assert.doesNotMatch(script,/icoonVoor|item-icoon/);
 // Mijn maaltijden (het venster op de voedingspagina en de eigen pagina): tonen via de hulpfuncties, bewaren met de naam zoals ze is.
 const flow=lees('assets/features/client/mijn-maaltijden-flow.js'),meals=lees('assets/features/client/meals.js');
 assert.match(flow,/const alsRegistratie=\(gekozen,porties\)=>\(\{naam:gekozen\.naam,items:maaltijdItems\(gekozen,porties\)\}\);/);
 assert.match(flow,/opPlus:\(\)=>meteen\(alsRegistratie\(m,1\)\)/);assert.match(flow,/await voegToe\(alsRegistratie\(dit,kiezer\.hoeveel\)\);/);
 assert.match(flow,/lijst=leesMaaltijden\(rijen,engelseNamen\);/);
 assert.match(meals,/return \{name:it\.name,grams,kcal:/,'een samengestelde maaltijd bewaart de Nederlandse naam van elk ingrediënt');
 assert.match(meals,/data:\{datum:fields\.get\('date'\),maaltijd:fields\.get\('meal'\),name:meal\.name,items,remember:false\}/);
 assert.match(meals,/voedingsDb=bereidVoor\(metEngels\(items\)\);/);
 for(const bron of [flow,meals])assert.doesNotMatch(bron,/name:\s*(?:toonNaam|lijstNaam|maaltijdNaam)\(/);
});
