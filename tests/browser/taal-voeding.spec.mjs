import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {today} from '../../assets/services/core.js';
import {createFoodHandler} from '../../lib/server/food-handler.mjs';
import {createMediaHandler} from '../../lib/server/media-handler.mjs';
import {normalizeMediaImage} from '../../lib/server/media-normalize.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
import sharp from 'sharp';

// Taalkeuze Nederlands/Engels, fase 2, deel C (18/11/2026): de voedingspagina, de pagina Mijn maaltijden en de
// fotopagina. Nederlands blijft de standaard en verandert niet. Na de keuze English staan deze pagina's in het
// Engels; de naam van een voedingsmiddel, wat de klant typte en wat de AI terugstuurt blijven wat ze zijn, en een
// maaltijd wordt met haar Nederlandse sleutel bewaard. Alleen synthetische accounts op de lokale databank.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const datum=today(),dagen=n=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const belvita=JSON.parse(readFileSync(new URL('../fixtures/off/product-belvita.json',import.meta.url),'utf8'));
// Wat de AI over een maaltijd terugstuurt, is Nederlands (de opdracht aan de AI vraagt dat nog) en wordt niet vertaald.
const AI={name:'Rijst met kip',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}],note:'Testschatting. Controleer olie en porties.',confidence:'medium'};
const RECEPTEN={versie:'test',recepten:[{id:'kip-wrap',titel:'Kip wrap',categorie:'lunch',porties:{small:{kcal:350,eiwit:25,kh:30,vet:10},medium:{kcal:500,eiwit:33,kh:65.5,vet:7.5}}}]};
// De klant gaf zijn eigen maaltijd deze naam; ze blijft zo staan, komma inbegrepen.
const EIGEN="Oma's soep, 1,5 kom";
let server,origin,sam,kim;
const opgevraagd=[];

async function account(name){
 const email=`taal2-voeding-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,email,session};accounts.push(item);return item;
}
// De sessie komt bij elke paginalading mee. De taal staat er één keer, zoals na een eerder bezoek (tenzij de test
// zelf op Meer kiest).
async function login(page,actor,taal=null){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});
 if(taal)await page.addInitScript(code=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal',code);sessionStorage.setItem('taal-gezet','1');}},taal);
 await page.route('**/api/v2/kookboek/recepten',route=>route.fulfill({json:{ok:true,data:RECEPTEN}}));
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:AI}}));
}
async function noOverflow(page){const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.offsetParent!==null&&el.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(el=>`${el.tagName.toLowerCase()}#${el.id}.${el.className}`)}));expect(info.scrollWidth<=info.width+1,`overloop: ${info.wide.join(', ')}`).toBe(true);}
// Elke zichtbare knop is minstens 44 px hoog en elk invoerveld heeft een letter van minstens 16 px, ook met Engelse tekst.
// (Een halve pixel speling: de browser rekent de hoogte van een knop soms uit op 43,99.)
async function maten(page,knoppen,velden){
 const laag=await page.locator(knoppen).evaluateAll(n=>n.filter(el=>el.getClientRects().length&&el.getBoundingClientRect().height<43.5).map(el=>`${el.id||el.className}: ${Math.round(el.getBoundingClientRect().height)} px (${el.textContent.trim().slice(0,30)})`));
 expect(laag,'knoppen lager dan 44 px').toEqual([]);
 if(velden){const klein=await page.locator(velden).evaluateAll(n=>n.filter(el=>el.getClientRects().length&&parseFloat(getComputedStyle(el).fontSize)<16).map(el=>`${el.id||el.name}: ${getComputedStyle(el).fontSize}`));expect(klein,'invoer met een letter kleiner dan 16 px').toEqual([]);}
}
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await werk();await page.setViewportSize({width:390,height:785});};
const rijen=async actor=>check(await admin.from('nutrition_logs').select('log_date,data').eq('user_id',actor.user.id));
const png=kleur=>sharp({create:{width:64,height:64,channels:3,background:kleur}}).png().toBuffer();

test.beforeAll(async()=>{
 sam=await account('Sam');kim=await account('Kim');
 // Sam: doelen, en vandaag een voedingsmiddel uit de databank, een maaltijd die hij zelf "Voeding" noemde (een
 // woord dat ook in het woordenboek staat) en een recept uit het kookboek zonder gewicht.
 check(await admin.from('targets').insert({user_id:sam.user.id,valid_from:dagen(-7),data:{target_kcal:2150,target_eiwit_g:150,target_kh_g:220,target_vet_g:70,target_vezels_g:30}}));
 const rij=(dag,maaltijd,items)=>({user_id:sam.user.id,log_date:dag,request_id:randomUUID(),data:{datum:dag,maaltijd,items,photoUrl:null,remember:false}});
 check(await admin.from('nutrition_logs').insert([
  rij(datum,'ontbijt',[{name:'Havermout',grams:80,kcal:300,eiwit:10.5,kh:50,vet:6,vezels:8,source:'mdk'}]),
  rij(datum,'ontbijt',[{name:'Voeding',grams:100,kcal:120,eiwit:5,kh:10,vet:4,vezels:1,source:'manual'}]),
  rij(datum,'lunch',[{name:'Kip wrap (Medium)',kcal:500,eiwit:33,kh:65.5,vet:7.5,vezels:0,source:'kookboek'}]),
  // Gisteren ging hij over zijn doel.
  rij(dagen(-1),'diner',[{name:'Pizza',grams:900,kcal:2600,eiwit:160,kh:280,vet:90,vezels:35,source:'mdk'}]),
 ]));
 check(await sam.db.rpc('save_personal_meal',{p_data:{name:EIGEN,items:[{name:'Soep',grams:300,kcal:150.5,eiwit:8.25,vet:4,kh:20,vezels:3}]}}));
 // Kim is Kompas-lid en stelt haar doelen zelf in.
 check(await admin.from('kompas_access').upsert({user_id:kim.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 check(await admin.from('targets').insert({user_id:kim.user.id,valid_from:dagen(-7),data:{target_kcal:1900,target_eiwit_g:120}}));
 check(await kim.db.rpc('save_personal_meal',{p_data:{name:'Havermout met banaan',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10.5,vet:6,kh:50,vezels:8},{name:'Banaan',grams:120,kcal:107,eiwit:1.3,vet:0.4,kh:24,vezels:3.1}]}}));
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
 // Open Food Facts zelf is nagebootst; de eigen serverroutes zijn de echte.
 const food=createFoodHandler({userClientForToken,fetchImpl:async url=>{const u=new URL(url),antwoord=(status,body)=>({ok:status<300,status,json:async()=>body});return u.host==='search.openfoodfacts.org'?antwoord(200,{hits:(u.searchParams.get('q')||'').includes('belvita')?[belvita.product]:[]}):antwoord(404,{});}});
 const media=createMediaHandler({serverClient:admin,userClientForToken,normalizeImage:(b,o)=>normalizeMediaImage(b,{...o,sharp})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
  if(url.pathname.startsWith('/api/v2/food/'))return food(req,res);
  if(url.pathname.startsWith('/api/v2/media/'))return media(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){const assets=check(await admin.from('media_assets').select('path').eq('owner_id',a.user.id));if(assets.length)check(await admin.storage.from('nutrition-photos').remove(assets.map(x=>x.path)));}
 if(users.length)removeSyntheticMediaRows(users.map(x=>x.id));
 for(const a of accounts){for(const tabel of ['nutrition_logs','personal_meals','targets','kompas_access'])await admin.from(tabel).delete().eq('user_id',a.user.id);await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('de voedingspagina: Nederlands ongewijzigd; na English staan de dag, de doelen, de maaltijden, het zoeken en de portie in het Engels, en een voedingsmiddel wordt met zijn Nederlandse naam en sleutel bewaard',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,sam);await page.goto(`${origin}/app/voeding.html`);
 // --- Nederlands: zoals het altijd was ---
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await expect(page.locator('#kcal-doel')).toHaveText('2.150');
 await expect(page).toHaveTitle('Voeding — MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('main h1')).toHaveText('Voeding');
 await expect(page.locator('#dag-titel')).toHaveText('Vandaag');
 await expect(page.locator('.kcal-regel')).toHaveText(['Doel 2.150','Gegeten 920']);
 await expect(page.locator('#kcal-groot')).toHaveText('1.230');await expect(page.locator('#kcal-label')).toHaveText('kcal over');
 await expect(page.locator('.balk-kop span')).toHaveText(['Eiwit','Koolhydraten','Vet','Vezels']);
 await expect(page.locator('.maaltijd-naam')).toHaveText(['Ontbijt','Lunch','Diner','Snacks']);
 await expect(page.locator('.maaltijd-sub')).toHaveText(['420 kcal · 2 items','500 kcal · 1 item','Nog te loggen','Nog te loggen']);
 await expect(page.locator('.maaltijd-plus').first()).toHaveAttribute('aria-label','Toevoegen aan ontbijt');
 await expect(page.locator('.nutrition-library')).toHaveText(['Mijn maaltijden']);
 await expect(page.locator('#naar-kookboek .kookboek-knop-ga')).toHaveText('Kookboek');await expect(page.locator('#naar-kookboek .kookboek-knop-titel')).toHaveText('Makkelijk doelgericht koken');
 await expect(page.locator('#dag-terug')).toHaveAttribute('aria-label','Vorige dag');
 await page.locator('.maaltijd-kaart details').first().evaluate(el=>{el.open=true;});
 await expect(page.locator('.maaltijd-kaart').first().locator('.bron-badge')).toHaveText(['MDK-voedingsdatabase','Zelf ingevuld']);
 await page.locator('.maaltijd-plus').nth(2).click();
 await expect(page.locator('#acties-titel')).toHaveText('Toevoegen aan diner');
 await expect(page.locator('#modal-acties .knop')).toHaveText(['Foto toevoegen','Zoeken','Beschrijf je voeding','Mijn maaltijden']);
 await page.locator('#knop-zoek').click();
 await expect(page.locator('label[for="zoek-invoer"]')).toHaveText('Voedingsmiddel of recept zoeken');
 await expect(page.locator('#zoek-invoer')).toHaveAttribute('placeholder','Bv. kipfilet, banaan, kip wrap…');
 await expect(page.locator('#knop-eigen-maaltijd')).toHaveText('+ Eigen maaltijd toevoegen');
 expect(await menu(page)).toEqual(['Vandaag','Training','Voeding','Progressie','Meer']);
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBeNull();

 // --- English kiezen op Meer ---
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('.meer-taal').getByRole('button',{name:'English'}).click();
 await expect(page.locator('main h1')).toHaveText('More.');
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await expect(page.locator('#kcal-doel')).toHaveText('2,150');
 await expect(page).toHaveTitle('Nutrition · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(opgevraagd).toContain('/assets/i18n/en-voeding.js');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 await expect(page.locator('main h1')).toHaveText('Nutrition');
 await expect(page.locator('#dag-titel')).toHaveText('Today');
 await expect(page.locator('#dag-terug')).toHaveAttribute('aria-label','Previous day');await expect(page.locator('#dag-verder')).toHaveAttribute('aria-label','Next day');
 // De doelen en de ring: Engelse woorden en Engelse getallen (1,230 in plaats van 1.230).
 await expect(page.locator('#totalen')).toHaveAttribute('aria-label','Daily totals');
 await expect(page.locator('.kcal-regel')).toHaveText(['Target 2,150','Eaten 920']);
 await expect(page.locator('#kcal-groot')).toHaveText('1,230');await expect(page.locator('#kcal-label')).toHaveText('kcal left');
 await expect(page.locator('#kcal-dial')).toHaveAttribute('aria-label','Kcal: 920 of 2150 eaten, 1230 left');
 await expect(page.locator('.balk-kop span')).toHaveText(['Protein','Carbs','Fat','Fibre']);
 await expect(page.locator('#bt-eiwit')).toHaveText('48.5 / 150 g');
 // Geen naam in de balk breekt af over twee regels.
 expect(await page.locator('.balk-kop span').evaluateAll(n=>n.map(s=>s.getClientRects().length))).toEqual([1,1,1,1]);
 await expect(page.locator('#balk-eiwit')).toHaveAttribute('aria-label','Protein: 48.5 grams of 150 grams');
 // De maaltijden: de namen van de momenten zijn vertaald, de sleutels achter de plus niet.
 await expect(page.locator('.maaltijd-naam')).toHaveText(['Breakfast','Lunch','Dinner','Snacks']);
 await expect(page.locator('.maaltijd-sub')).toHaveText(['420 kcal · 2 items','500 kcal · 1 item','Still to log','Still to log']);
 expect(await page.locator('.maaltijd-plus').evaluateAll(n=>n.map(k=>[k.dataset.toevoegen,k.getAttribute('aria-label')]))).toEqual([['ontbijt','Add to breakfast'],['lunch','Add to lunch'],['diner','Add to dinner'],['snack','Add to snacks']]);
 await expect(page.locator('.nutrition-library')).toHaveText(['My meals']);
 // De knop naar het kookboek bovenaan: het woord op de gele knop is vertaald, de naam van het kookboek niet.
 await expect(page.locator('#naar-kookboek .kookboek-knop-ga')).toHaveText('Cookbook');await expect(page.locator('#naar-kookboek .kookboek-knop-titel')).toHaveText('Makkelijk doelgericht koken');
 // De namen van de voedingsmiddelen blijven wat ze zijn, ook "Voeding", een woord uit het woordenboek.
 await expect(page.locator('.maaltijd-items')).toHaveText(['Havermout · Voeding','Kip wrap (Medium)']);
 for(const d of await page.locator('.maaltijd-kaart details').all())await d.evaluate(el=>{el.open=true;});
 await expect(page.locator('.item-naam')).toHaveText(['Havermout','Voeding','Kip wrap (Medium)']);
 await expect(page.locator('.bron-badge')).toHaveText(['MDK food database','Entered manually','MDK cookbook']);
 await expect(page.locator('.item-meta').nth(2)).toContainText('1 portion');await expect(page.locator('.item-meta').first()).toContainText('10.5g P');
 await expect(page.locator('.item-del').nth(1)).toHaveAttribute('aria-label','Delete Voeding');
 expect(await page.locator('main').innerText()).not.toMatch(/Vandaag|Ontbijt|Diner|Doel|Gegeten|Eiwit|Koolhydraten|Vezels|Nog te loggen|Mijn maaltijden|portie|Zelf ingevuld|Laden/);
 await noOverflow(page);
 await maten(page,'main .maaltijd-plus, main .dag-nav button, main .nutrition-library, main .kookboek-knop');
 await beeld(page,'taal2-voeding-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await maten(page,'main .maaltijd-plus, main .dag-nav button');await beeld(page,'taal2-voeding-320-en',{fullPage:true});});
 // Een andere dag: gisteren, eergisteren (een datum in het Engels) en terug.
 await page.locator('#dag-terug').click();await expect(page.locator('#dag-titel')).toHaveText('Yesterday');
 await expect(page.locator('#kcal-label')).toHaveText('kcal over target');await expect(page.locator('#kcal-groot')).toHaveText('450');
 await expect(page.locator('#dag-vandaag')).toHaveText('Today');await expect(page.locator('#dag-vandaag')).toHaveAttribute('aria-label','Go to today');
 await smal(page,async()=>{await noOverflow(page);await beeld(page,'taal2-voeding-gisteren-320-en');});
 await page.locator('#dag-terug').click();
 await expect(page.locator('#dag-titel')).toHaveText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)$/);
 await expect(page.locator('#kcal-label')).toHaveText('kcal left');
 await page.locator('#dag-vandaag').click();await expect(page.locator('#dag-titel')).toHaveText('Today');

 // --- Toevoegen: het keuzevenster en het zoeken ---
 await page.locator('.maaltijd-plus').nth(2).click();
 await expect(page.locator('#acties-titel')).toHaveText('Add to dinner');
 await expect(page.locator('#modal-acties .modal')).toHaveAttribute('aria-label','Add to meal');
 await expect(page.locator('#modal-acties .knop')).toHaveText(['Add photo','Search','Describe your food','My meals']);
 await expect(page.locator('#modal-acties .modal-sluit')).toHaveAttribute('aria-label','Close');
 await maten(page,'#modal-acties .knop');await smal(page,()=>noOverflow(page));
 await page.locator('#knop-zoek').click();
 await expect(page.locator('#modal-zoek .kicker')).toHaveText('Search food');
 await expect(page.locator('label[for="zoek-invoer"]')).toHaveText('Search for a food or recipe');
 // De voorbeelden zijn Engels sinds de voedingslijst Engelse namen heeft (fase 4, tests/browser/taal-voedingslijst.spec.mjs).
 await expect(page.locator('#zoek-invoer')).toHaveAttribute('placeholder','E.g. chicken breast, banana, oats…');
 await expect(page.locator('#knop-eigen-maaltijd')).toHaveText('+ Add your own meal');
 await expect(page.locator('#knop-streepjescode')).toHaveText('Scan or type a barcode');
 const zoek=page.locator('#zoek-invoer'),resultaten=page.locator('#zoek-resultaten');
 await zoek.fill('kipfilet');
 await expect(resultaten.locator('.zoek-rij').first()).toBeVisible();
 // Fase 4: wie "kipfilet" typt in een Engelse app, vindt het item nog en ziet zijn Engelse naam uit de voedingslijst.
 const naam=await resultaten.locator('.zoek-naam').first().innerText();
 expect(naam).toBe('Chicken breast, grilled');
 await expect(resultaten.locator('.zoek-meta').first()).toHaveText(/ · \d+ kcal · [\d.]+g P$/);
 await expect(resultaten.locator('.zoek-rij').first()).toHaveAttribute('aria-label',new RegExp(`^${naam.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}, \\d+ kcal, choose a portion$`));
 await expect(page.locator('#knop-merk')).toHaveText('Search "kipfilet" in branded products');
 await maten(page,'#modal-zoek .knop-eigen, #modal-zoek .knop-merk','#zoek-invoer');
 await noOverflow(page);
 await beeld(page,'taal2-voeding-zoeken-en');
 await smal(page,async()=>{await noOverflow(page);await maten(page,'#modal-zoek .knop-eigen, #modal-zoek .knop-merk','#zoek-invoer');});
 // Een recept uit het kookboek: de titel blijft, het merkje is vertaald.
 await zoek.fill('kip wrap');
 const recept=resultaten.locator('.zoek-rij',{has:page.locator('.bron-badge',{hasText:'cookbook'})}).first();
 await expect(recept.locator('.zoek-naam')).toHaveText('Kip wrap');
 await expect(recept).toHaveAttribute('aria-label','Kip wrap, 500 kcal, recipe from the MDK cookbook, choose a portion');
 // Merkproducten: de vaste tekst in het Engels, de naam van het product zoals Open Food Facts hem geeft.
 await zoek.fill('belvita');
 await expect(resultaten).toContainText('No results in the MDK food database.');
 await page.locator('#knop-merk').click();
 await expect(resultaten.locator('.zoek-kop')).toHaveText('Branded products');
 await expect(resultaten.locator('.zoek-naam').first()).toHaveText('Belvita Petit Déjeuner Chocolat · LU');
 await expect(resultaten.locator('.merk-noot')).toHaveText('From Open Food Facts (ODbL), entered by users. Check the values against the label.');
 // --- De portie kiezen en toevoegen ---
 await zoek.fill('kipfilet');await expect(resultaten.locator('.zoek-naam').first()).toHaveText(naam);
 await resultaten.locator('.zoek-rij').first().click();
 const portie=page.locator('#portie-inhoud');
 await expect(portie.locator('h2')).toHaveText(naam);
 await expect(portie.locator('.modal-label')).toHaveText('Meal');
 await expect(portie.locator('#portie-pills .pill')).toHaveText(['Breakfast','Lunch','Dinner','Snacks']);
 expect(await portie.locator('#portie-pills .pill').evaluateAll(n=>n.map(k=>k.dataset.maaltijd))).toEqual(['ontbijt','lunch','diner','snack']);
 await expect(portie.locator('#portie-pills .pill.actief')).toHaveText('Dinner');
 await expect(portie.locator('#portie-meta')).toHaveText(/^[\d.]+g protein · [\d.]+g carbs · [\d.]+g fat · [\d.]+g fibre$/);
 await expect(portie.locator('#portie-slider')).toHaveAttribute('aria-label','Portion size in grams');
 await expect(portie.locator('.knop')).toHaveText(['Add to day','Make a meal']);
 await maten(page,'#portie-inhoud .knop','#portie-getal');await beeld(page,'taal2-voeding-portie-en');await smal(page,()=>noOverflow(page));
 await portie.locator('#portie-getal').fill('230');
 await portie.locator('#portie-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Saved.');
 await expect(page.locator('.maaltijd-sub').nth(2)).toHaveText(/^\d+ kcal · 1 item$/);
 await expect(page.locator('.maaltijd-kaart').nth(2).locator('.maaltijd-items')).toHaveText(naam);
 // In de databank: de Nederlandse sleutel van de maaltijd en de Nederlandse naam uit de voedingsdatabank, niets vertaald.
 const bewaard=(await rijen(sam)).filter(r=>r.log_date===datum&&r.data.maaltijd==='diner');
 expect(bewaard).toHaveLength(1);
 expect(bewaard[0].data).toMatchObject({datum,maaltijd:'diner',photoUrl:null,remember:false});
 expect(bewaard[0].data.items).toHaveLength(1);
 expect(bewaard[0].data.items[0]).toMatchObject({name:'Kipfilet gegrild',grams:230,source:'mdk',confidence:'high',edited:true});
 expect((await rijen(sam)).map(r=>r.data.maaltijd).sort()).toEqual(['diner','diner','lunch','ontbijt','ontbijt']);

 // --- Een eigen maaltijd: de vaste tekst in het Engels, wat de klant typt blijft staan ---
 await page.locator('.maaltijd-plus').nth(3).click();await page.locator('#knop-zoek').click();await page.locator('#knop-eigen-maaltijd').click();
 const eigen=page.locator('#modal-eigen');
 await expect(eigen.locator('.kicker')).toHaveText('Your own meal');
 await expect(eigen.locator('label')).toHaveText(['Name','Portion (g)','Kcal','Protein (g)','Carbs (g)','Fat (g)','Fibre (g)']);
 await expect(eigen.locator('#eigen-naam')).toHaveAttribute('placeholder',"E.g. mum's lasagne");
 await expect(eigen.locator('.knop')).toHaveText(['Save and log','Only save to My meals']);
 await eigen.locator('#eigen-bewaar-log').click();
 await expect(eigen.locator('#eigen-melding')).toHaveText('Give your meal a name.');
 await eigen.locator('#eigen-naam').fill('Soep van de klant, 2 kommen');
 await eigen.locator('#eigen-bewaar-log').click();
 await expect(eigen.locator('#eigen-melding')).toHaveText('Enter portion, kcal, protein, carbohydrates and fat as a number of 0 or more.');
 for(const [veld,waarde] of [['gram','250'],['kcal','180'],['eiwit','9.5'],['kh','22'],['vet','5']])await eigen.locator(`#eigen-${veld}`).fill(waarde);
 await maten(page,'#modal-eigen .knop','#modal-eigen input');
 await smal(page,async()=>{await noOverflow(page);await maten(page,'#modal-eigen .knop','#modal-eigen input');});
 await eigen.locator('#eigen-bewaar').click();
 await expect(page.locator('#melding')).toHaveText('Soep van de klant, 2 kommen is now in My meals.');
 const bibliotheek=check(await admin.from('personal_meals').select('data').eq('user_id',sam.user.id)).map(r=>r.data.name).sort();
 expect(bibliotheek).toEqual([EIGEN,'Soep van de klant, 2 kommen']);

 // --- De streepjescode ---
 await page.locator('.maaltijd-plus').nth(3).click();await page.locator('#knop-zoek').click();await page.locator('#knop-streepjescode').click();
 const streep=page.locator('#modal-streepjescode');
 await expect(streep.locator('.kicker')).toHaveText('Barcode');
 await expect(streep.locator('label')).toHaveText('Digits below the bars');
 await expect(streep.locator('#streepjescode-scan')).toHaveText('Photo of the barcode');await expect(streep.locator('#streepjescode-zoek')).toHaveText('Find product');
 await streep.locator('#streepjescode-invoer').fill('7622210713781');await streep.locator('#streepjescode-zoek').click();
 await expect(streep.locator('#streepjescode-melding')).toHaveText('This barcode is not right. Check the digits.');
 await streep.locator('#streepjescode-invoer').fill('5400000000003');await streep.locator('#streepjescode-zoek').click();
 await expect(streep.locator('#streepjescode-melding')).toHaveText('This product is not in Open Food Facts. Enter the label yourself.');
 await expect(streep.locator('#streepjescode-eigen')).toHaveText('+ Enter the label yourself');
 await maten(page,'#modal-streepjescode .knop, #modal-streepjescode .knop-eigen','#streepjescode-invoer');await smal(page,()=>noOverflow(page));
 expect(fouten).toEqual([]);
});

test('Engels: de pagina Mijn maaltijden en de fotopagina, tot en met een bewaarde maaltijd met foto; de naam van de klant en de producten van de AI blijven staan',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,sam,'en');
 // --- Mijn maaltijden ---
 await page.goto(`${origin}/app/maaltijden.html`);
 const kaart=page.locator('.meal-library-card',{hasText:EIGEN});
 await expect(kaart).toBeVisible();
 await expect(page).toHaveTitle('My meals · MDK');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main header .action-link')).toHaveText('← Nutrition');
 await expect(page.locator('main header .eyebrow')).toHaveText('Your own library');
 await expect(page.locator('main h1')).toHaveText('My meals');
 await expect(page.locator('main header .stil')).toHaveText('Save your favourites. Add them again or share them with a QR code.');
 await expect(page.locator('#meal-compose')).toHaveText('+ Build a meal');
 await expect(page.locator('label[for="meal-search"]')).toHaveText('Search your meals');
 await expect(page.locator('#meal-search')).toHaveAttribute('placeholder','For example porridge');
 await expect(page.locator('main > a.knop')).toHaveText('Log a new meal');
 // De naam die de klant gaf, staat er letterlijk; de regel met de waarden is Engels.
 await expect(kaart.locator('h2')).toHaveText(EIGEN);
 await expect(kaart.locator('.stil')).toHaveText('150.5 kcal · 8.3 g protein · 20 g carbs · 4 g fat');
 await expect(kaart.locator('summary')).toHaveText('Ingredients (1)');
 await expect(kaart.locator('.meal-buttons button')).toHaveText(['Add to day','Share QR code','Remove from library']);
 expect(await page.locator('main').innerText()).not.toMatch(/Mijn maaltijden|Bewaar|Zoek |Toevoegen|Bestanddelen|eiwit|verwijderen|laden/);
 await noOverflow(page);
 await maten(page,'main .knop, .meal-buttons button','#meal-search');
 await beeld(page,'taal2-maaltijden-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await maten(page,'main .knop, .meal-buttons button','#meal-search');});
 // Toevoegen aan een dag: de keuze toont Engelse namen en bewaart de Nederlandse sleutel.
 await kaart.locator('[data-use]').click();
 const venster=page.locator('#meal-dialog');
 await expect(venster.locator('h2')).toHaveText(EIGEN);
 await expect(venster.locator('.meal-close')).toHaveAttribute('aria-label','Close');
 expect(await venster.locator('select[name="meal"] option').evaluateAll(n=>n.map(o=>[o.value,o.textContent]))).toEqual([['ontbijt','Breakfast'],['lunch','Lunch'],['diner','Dinner'],['snack','Snack']]);
 await expect(venster.locator('.reuse-values summary')).toHaveText('Adjust ingredients and nutritional values');
 await expect(venster.locator('label[for="portions-getal"]')).toHaveText('Number of portions');
 await expect(venster.locator('#portie-uitkomst')).toHaveText('151 kcal · 8.3 g protein · 20 g carbs · 4 g fat');
 await venster.locator('#portions-getal').fill('0');await expect(venster.locator('#portie-uitkomst')).toHaveText('Enter a number of portions greater than 0.');
 await venster.locator('#portions-getal').fill('2');
 await venster.locator('select[name="meal"]').selectOption({label:'Snack'});
 await maten(page,'#meal-dialog .knop','#meal-dialog input:not([type="range"]), #meal-dialog select');await smal(page,()=>noOverflow(page));
 await venster.locator('button[type="submit"]').click();
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Meal added. It also stays in your library.');
 const gelogd=(await rijen(sam)).filter(r=>r.data.name===EIGEN);
 expect(gelogd).toHaveLength(1);
 expect(gelogd[0].data).toMatchObject({maaltijd:'snack',name:EIGEN,remember:false});
 expect(gelogd[0].data.items[0]).toMatchObject({name:'Soep',grams:600,kcal:301,source:'saved'});
 // Delen en verwijderen: de vensters in het Engels.
 await kaart.locator('[data-share]').click();
 await expect(venster.locator('h2')).toHaveText('Share your meal');await expect(venster.locator('#copy-meal')).toHaveText('Copy share link');
 await expect(venster.locator('#meal-qr')).toHaveAttribute('aria-label','QR code to share this meal');
 await venster.locator('.meal-close').click();
 await kaart.locator('[data-remove]').click();
 await expect(venster.locator('h2')).toHaveText('Delete meal?');
 await expect(venster.locator('p').first()).toHaveText(`‘${EIGEN}’ is removed from your library. Earlier entries in your journal remain.`);
 await expect(venster.locator('#confirm-remove')).toHaveText('Remove from my library');
 await venster.locator('.meal-close').click();
 // Een maaltijd samenstellen: zoeken in de voedingsdatabank, die in het Engels haar Engelse namen toont (fase 4).
 await page.locator('#meal-compose').click();
 await expect(venster.locator('h2')).toHaveText('Build a meal');
 await expect(venster.locator('#compose-name')).toHaveAttribute('placeholder','E.g. porridge with quark');
 await expect(venster.locator('#compose-search')).toHaveAttribute('placeholder','E.g. chicken breast');
 await venster.locator('#compose-search').fill('kipfilet');
 await expect(venster.locator('.compose-result span').first()).toHaveText('Chicken breast, grilled');
 await venster.locator('.compose-result').first().click();
 await expect(venster.locator('.compose-item-macros')).toHaveText(/^[\d.]+g protein · [\d.]+g carbs · [\d.]+g fat · [\d.]+g fibre$/);
 await expect(venster.locator('#compose-total')).toHaveText(/^Total: \d+ kcal · [\d.]+ g protein$/);
 await venster.locator('#compose-save').click();await expect(venster.locator('#compose-status')).toHaveText('Give your meal a name first.');
 await smal(page,()=>noOverflow(page));
 await venster.locator('.meal-close').click();

 // --- De fotopagina ---
 await page.goto(`${origin}/app/foto.html`);
 await expect(page.locator('#take-photo')).toHaveText('Add photo');
 await expect(page).toHaveTitle('Meal photo · MDK');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main .eyebrow')).toHaveText('Nutrition');
 await expect(page.locator('main h1')).toHaveText('Your meal in a photo.');
 await expect(page.locator('main header .stil')).toHaveText('Take a photo or choose one from your library, and check your portions.');
 await expect(page.locator('.photo-estimate')).toHaveText('A new photo or a screenshot from your library. The app recognises it; you confirm the portions.');
 await expect(page.locator('.photo-footer')).toHaveText('← To your nutrition');
 expect(await page.locator('main').innerText()).not.toMatch(/Voeding|Foto|maaltijd|bibliotheek/);
 await noOverflow(page);await maten(page,'#take-photo');
 await beeld(page,'taal2-foto-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await maten(page,'#take-photo');});
 // Een bestand dat niet kan: de melding in het Engels.
 await page.locator('#photo-file').setInputFiles({name:'foto.heic',mimeType:'image/heic',buffer:Buffer.from('x')});
 const blad=page.locator('#photo-dialog');
 await expect(blad.locator('#photo-message')).toHaveText('HEIC is not supported yet. Choose JPEG, PNG or WebP, or log your meal without a photo.');
 await expect(blad.locator('#photo-retry')).toHaveText('Try again');
 await blad.locator('[data-close]').click();
 // Een echte foto: herkennen, porties bevestigen en bewaren.
 await page.locator('#photo-file').setInputFiles({name:'bord.png',mimeType:'image/png',buffer:await png('#335577')});
 await expect(blad.getByRole('heading',{name:'Confirm portions'})).toBeVisible({timeout:30000});
 await expect(blad.locator('.eyebrow')).toHaveText('Step 3 / 3 · 2 items found');
 // Wat de AI herkende, blijft Nederlands.
 await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Rijst','Kip']);
 await expect(blad.locator('[data-macros]').first()).toHaveText('4g P · 1g F · 42g C');
 await expect(blad.locator('.photo-corrections summary').first()).toHaveText('Adjust nutritional values');
 await expect(blad.locator('.photo-estimate')).toHaveText('Estimated values. Check the portions.');
 await expect(blad.locator('.photo-meals legend')).toHaveText('Meal');
 expect(await blad.locator('.photo-meal').evaluateAll(n=>n.map(l=>[l.querySelector('input').value,l.textContent.trim()]))).toEqual([['ontbijt','Breakfast'],['lunch','Lunch'],['diner','Dinner'],['snack','Snacks']]);
 await expect(blad.locator('.remember-meal')).toHaveText('Save to My meals');
 await expect(blad.locator('#photo-save')).toHaveText('Add to day 385 kcal');
 await expect(blad.locator('.photo-action')).toHaveText(['Change photo','Delete photo']);
 await expect(blad.locator('.photo-preview')).toHaveAttribute('alt','Your meal photo');
 await noOverflow(page);
 await maten(page,'#photo-dialog .knop','#photo-dialog input[type="number"]');
 await beeld(page,'taal2-foto-bevestigen-en');await smal(page,()=>noOverflow(page));
 await blad.locator('.photo-meal',{hasText:'Lunch'}).click();
 await blad.locator('#photo-save').click();
 await page.waitForURL(/\/app\/voeding\.html\?foto=opgeslagen$/,{timeout:30000});
 await expect(page.locator('#melding')).toHaveText('Meal and photo have been saved.');
 const metFoto=(await rijen(sam)).filter(r=>r.data.asset_id);
 expect(metFoto).toHaveLength(1);
 expect(metFoto[0].data).toMatchObject({maaltijd:'lunch',name:'Rijst met kip'});
 expect(metFoto[0].data.items.map(i=>i.name)).toEqual(['Rijst','Kip']);
 // De bewaarde foto bekijken: de pagina in het Engels, de datum ook.
 for(const d of await page.locator('.maaltijd-kaart details').all())await d.evaluate(el=>{el.open=true;});
 const link=page.locator('.item-meta a[href*="foto.html"]').first();
 await expect(link).toHaveText('View photo');await expect(link).toHaveAttribute('aria-label','View photo of Rijst');
 await expect(page.locator('.item-del[data-photo-delete-log]').first()).toHaveAttribute('aria-label','Delete Rijst and photo');
 await expect(page.locator('.bron-badge',{hasText:'Photo estimate'}).first()).toBeVisible();
 await link.click();
 await expect(page.locator('#saved-photo-refresh')).toBeEnabled({timeout:20000});
 await expect(page.locator('main h1')).toHaveText('Your saved meal photo.');
 await expect(page.locator('main header .stil')).toHaveText('View the photo and the details of this meal.');
 await expect(page.locator('.photo-section h2')).toHaveText('Rijst');
 const engelseDatum=new Date(`${datum}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Brussels'});
 await expect(page.locator('.photo-section > p').first()).toHaveText(new RegExp(`^\\d{1,2} [A-Z][a-z]{2,3} \\d{4} · Lunch$`));
 await expect(page.locator('.saved-photo-fields dt')).toHaveText(['Weight (g)','Calories (kcal)','Protein (g)','Fat (g)','Carbs (g)','Fibre (g)']);
 await expect(page.locator('#saved-photo-refresh')).toHaveText('View private preview again');
 await expect(page.locator('#saved-photo-message')).toHaveText('Temporary private preview. The image is not stored in your browser draft.');
 await expect(page.locator('#saved-photo-preview')).toHaveAttribute('alt','Private photo of Rijst');
 await expect(page.locator('#saved-meal-delete')).toHaveText('Delete meal and photo');
 await page.locator('#saved-meal-delete').click();
 await expect(page.locator('#saved-meal-delete-title')).toHaveText(new RegExp(`^Delete the whole meal\\? Meal “Rijst, Kip” \\(385 kcal, 2 items\\) of \\d{1,2} [A-Z][a-z]{2,3} \\d{4} will be deleted from your day\\. The photo is deleted with it and your daily totals are updated\\.$`));
 expect(engelseDatum).toMatch(/^\d{1,2} [A-Z][a-z]{2,3} \d{4}$/);
 await expect(page.locator('#saved-meal-delete-yes')).toHaveText('Yes, delete meal and photo');await expect(page.locator('#saved-meal-delete-no')).toHaveText('Cancel');
 await expect(page.locator('.photo-footer')).toHaveText('Back to nutrition');
 await noOverflow(page);await maten(page,'main .knop');await smal(page,()=>noOverflow(page));
 await page.locator('#saved-meal-delete-yes').click();
 await page.waitForURL(/\/app\/voeding\.html\?maaltijd=verwijderd$/,{timeout:20000});
 await expect(page.locator('#melding')).toHaveText('Meal and photo deleted. Your totals have been updated.');
 expect((await rijen(sam)).filter(r=>r.data.asset_id)).toHaveLength(0);
 expect(fouten).toEqual([]);
});

test('Engels voor een Kompas-lid: de eigen doelen, Mijn maaltijden kiezen en voeding beschrijven; wat de klant typt en wat de AI antwoordt blijft staan',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,kim,'en');
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#doelen-boven')).toBeVisible();
 await expect(page.locator('#doelen-boven')).toHaveText('Edit targets');
 await expect(page.locator('.kcal-regel').first()).toHaveText('Target 1,900');
 await expect(page.locator('#kcal-label')).toHaveText('kcal left');
 // De doelen: de velden komen uit het Kompas-model en krijgen hier hun Engelse naam.
 await page.locator('#doelen-boven').click();
 const doelen=page.locator('#modal-doelen');
 await expect(doelen.locator('h2')).toHaveText('Edit nutrition targets');
 await expect(doelen.locator('.modal')).toHaveAttribute('aria-label','Edit nutrition targets');
 await expect(doelen.locator('#kompas-targets-fields label')).toHaveText(['Energy (kcal per day)','Protein (g per day)','Carbs (g per day)','Fat (g per day)','Fibre (g per day)']);
 expect(await doelen.locator('#kompas-targets-fields input').evaluateAll(n=>n.map(i=>[i.name,i.placeholder]))).toEqual([['target_kcal','No target'],['target_eiwit_g','No target'],['target_kh_g','No target'],['target_vet_g','No target'],['target_vezels_g','No target']]);
 await expect(doelen.locator('.kompas-targets-note')).toHaveText('Leaving a field empty means no target for that part. Your coach sees every new version; phase, focus and agreements stay with your coach.');
 await expect(doelen.locator('#kompas-targets-save')).toHaveText('Save targets');
 await maten(page,'#modal-doelen .knop','#modal-doelen input');await smal(page,()=>noOverflow(page));
 await doelen.locator('input[name="target_kcal"]').fill('2000');
 await doelen.locator('#kompas-targets-save').click();
 await expect(page.locator('#melding')).toHaveText('Targets saved. Your coach sees the new version too.');
 await expect(page.locator('.kcal-regel').first()).toHaveText('Target 2,000');
 // De doelen zelf zijn bewaard onder dezelfde sleutels als altijd.
 const versies=check(await admin.from('targets').select('data').eq('user_id',kim.user.id)).map(r=>r.data);
 expect(versies).toHaveLength(2);
 expect(versies.find(d=>d.target_kcal===2000)).toMatchObject({target_kcal:2000,target_eiwit_g:120});

 // Mijn maaltijden kiezen: de naam van de maaltijd blijft, de porties krijgen een punt in plaats van een komma.
 await page.locator('.maaltijd-plus').first().click();
 await expect(page.locator('#acties-titel')).toHaveText('Add to breakfast');
 await page.locator('#knop-maaltijden').click();
 const lijst=page.locator('#modal-maaltijden');
 await expect(lijst.locator('.kicker')).toHaveText('My meals');
 const rij=lijst.locator('[data-maaltijd-id]').first();
 await expect(rij.locator('.zoek-naam')).toHaveText('Havermout met banaan');
 await expect(rij.locator('.zoek-meta')).toHaveText('407 kcal · 11.8g P');
 await expect(rij).toHaveAttribute('aria-label','Havermout met banaan, 407 kcal, choose portions');
 await expect(lijst.locator('#maaltijden-eigen')).toHaveText('+ Add your own meal');
 await rij.click();
 await expect(lijst.locator('h2')).toHaveText('Havermout met banaan');
 // "Banaan" is exact de naam van een item uit de voedingslijst en staat er daarom in het Engels (fase 4);
 // "Havermout" is dat niet en blijft staan. Bewaard wordt de Nederlandse naam (zie hieronder).
 await expect(lijst.locator('#maaltijden-delen')).toHaveText('Havermout · Banana');
 await expect(lijst.locator('.modal-label')).toHaveText(['Number of portions','Meal']);
 await expect(lijst.locator('#maaltijden-momenten .pill')).toHaveText(['Breakfast','Lunch','Dinner','Snacks']);
 await expect(lijst.locator('#maaltijden-opslaan')).toHaveText('Add to day');await expect(lijst.locator('#maaltijden-terug')).toHaveText('Choose another meal');
 await lijst.locator('#maaltijden-porties').fill('1.5');
 await expect(lijst.locator('#maaltijden-meta')).toHaveText('17.7g protein · 111g carbs · 9.6g fat');
 await maten(page,'#modal-maaltijden .knop, #modal-maaltijden .pill','#maaltijden-porties');await smal(page,()=>noOverflow(page));
 await lijst.locator('#maaltijden-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Saved.');
 const uitBibliotheek=(await rijen(kim)).filter(r=>r.data.name==='Havermout met banaan');
 expect(uitBibliotheek).toHaveLength(1);
 expect(uitBibliotheek[0].data).toMatchObject({maaltijd:'ontbijt',remember:false});
 expect(uitBibliotheek[0].data.items.map(i=>[i.name,i.grams])).toEqual([['Havermout',120],['Banaan',180]]);

 // Voeding beschrijven: het blad in het Engels, de getypte tekst en het antwoord van de AI ongewijzigd.
 await page.locator('.maaltijd-plus').nth(1).click();await page.locator('#knop-beschrijf').click();
 const blad=page.locator('#meal-text-dialog');
 await expect(blad.locator('.eyebrow')).toHaveText('Describe your food');
 await expect(blad.locator('h2')).toHaveText('What did you eat?');
 await expect(blad.locator('.meal-text-label')).toHaveText('Describe what you ate or drank. Amounts can be approximate.');
 await expect(blad.locator('#meal-text-input')).toHaveAttribute('placeholder','2 slices of bread with cheese, a banana and a coffee with milk.');
 await expect(blad.locator('#meal-text-submit')).toHaveText('Process my food');
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-message')).toHaveText('First describe briefly what you ate.');
 const getypt='een bord rijst met kip, 1,5 opscheplepel';
 await blad.locator('#meal-text-input').fill(getypt);
 expect(await blad.locator('#meal-text-input').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 await maten(page,'#meal-text-dialog .knop');await smal(page,()=>noOverflow(page));
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('h2')).toHaveText('Is this right?');
 await expect(blad.locator('.eyebrow')).toHaveText('2 products recognised');
 await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Rijst','Kip']);
 // De vaste zin is Engels; de opmerking van de AI erachter is Nederlands gebleven.
 await expect(blad.locator('.photo-estimate')).toHaveText('2 portions are estimates. Check them and adjust where needed. Testschatting. Controleer olie en porties.');
 await expect(blad.locator('#meal-text-save')).toHaveText('Add to day 385 kcal');
 await expect(blad.locator('#meal-text-back')).toHaveText('Edit description');
 await blad.locator('#meal-text-back').click();
 await expect(blad.locator('#meal-text-input')).toHaveValue(getypt);
 await blad.locator('[data-close]').click();
 // Het paneel van Kompas onder de pagina hoort bij fase 3 en is hier nog Nederlands.
 await noOverflow(page);
 expect(fouten).toEqual([]);
});
