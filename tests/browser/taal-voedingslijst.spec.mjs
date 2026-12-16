import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {today} from '../../assets/services/core.js';

// Taalkeuze fase 4 (19/11/2026): de voedingslijst in het Engels. Een Engelstalige klant zoekt op Engelse en op
// Nederlandse woorden en ziet de Engelse namen in de zoekresultaten, het portievenster, de daglijst, het mandje van
// een maaltijd in opbouw en Mijn maaltijden. In de databank staat altijd de Nederlandse naam. Een Nederlandstalige
// klant haalt de Engelse lijst nooit op en ziet wat hij altijd zag. Alleen synthetische accounts op de lokale databank.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const datum=today();
const RECEPTEN={versie:'test',recepten:[{id:'kip-wrap',titel:'Kip wrap',categorie:'lunch',porties:{medium:{kcal:500,eiwit:33,kh:65.5,vet:7.5}}}]};
const ENGELSE_LIJST='/data/voedingsmiddelen-en.json';
let server,origin,sam,nel;

async function account(name){
 const email=`taal4-lijst-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,email,session};accounts.push(item);return item;
}
// De sessie komt bij elke paginalading mee; de taal staat er één keer, zoals na een eerdere keuze op Meer.
async function login(page,actor,taal=null){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});
 if(taal)await page.addInitScript(code=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal',code);sessionStorage.setItem('taal-gezet','1');}},taal);
 await page.route('**/api/v2/kookboek/recepten',route=>route.fulfill({json:{ok:true,data:RECEPTEN}}));
}
// Wat deze pagina bij de eigen server opvroeg (alleen het pad).
function volg(page){const paden=[];page.on('request',verzoek=>{const url=new URL(verzoek.url());if(url.origin===origin)paden.push(url.pathname);});return paden;}
async function noOverflow(page){const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.offsetParent!==null&&el.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(el=>`${el.tagName.toLowerCase()}#${el.id}.${el.className}`)}));expect(info.scrollWidth<=info.width+1,`overloop: ${info.wide.join(', ')}`).toBe(true);}
async function maten(page,knoppen,velden){
 const laag=await page.locator(knoppen).evaluateAll(n=>n.filter(el=>el.getClientRects().length&&el.getBoundingClientRect().height<43.5).map(el=>`${el.id||el.className}: ${Math.round(el.getBoundingClientRect().height)} px (${el.textContent.trim().slice(0,30)})`));
 expect(laag,'knoppen lager dan 44 px').toEqual([]);
 if(velden){const klein=await page.locator(velden).evaluateAll(n=>n.filter(el=>el.getClientRects().length&&parseFloat(getComputedStyle(el).fontSize)<16).map(el=>`${el.id||el.name}: ${getComputedStyle(el).fontSize}`));expect(klein,'invoer met een letter kleiner dan 16 px').toEqual([]);}
}
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(500);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await werk();await page.setViewportSize({width:390,height:785});};
const rijen=async actor=>check(await admin.from('nutrition_logs').select('log_date,data').eq('user_id',actor.user.id));
const bibliotheek=async actor=>check(await admin.from('personal_meals').select('data').eq('user_id',actor.user.id)).map(r=>r.data);
const item=(name,source,extra={})=>({name,grams:100,kcal:100,eiwit:5,kh:10,vet:3,vezels:1,...(source?{source}:{}),...extra});

test.beforeAll(async()=>{
 sam=await account('Sam');nel=await account('Nel');
 for(const actor of [sam,nel]){
  const rij=(maaltijd,items)=>({user_id:actor.user.id,log_date:datum,request_id:randomUUID(),data:{datum,maaltijd,items,photoUrl:null,remember:false}});
  check(await admin.from('nutrition_logs').insert([
   // Ontbijt: twee items uit de voedingslijst, één uit Zoeken (mdk) en één uit Mijn maaltijden (saved).
   rij('ontbijt',[item('Banaan','mdk')]),
   rij('ontbijt',[item('Havervlokken droog','saved')]),
   // Lunch: dezelfde namen als in de lijst, maar van elders. Die blijven wat ze zijn: wat de klant bij een foto
   // typte, een AI-schatting, een merkproduct en een recept uit het kookboek.
   rij('lunch',[item('Banaan','manual')]),
   rij('lunch',[item('Witte rijst, gekookt','openai')]),
   rij('lunch',[item('Kwark magere','off')]),
   rij('lunch',[{name:'Kip wrap (Medium)',kcal:500,eiwit:33,kh:65.5,vet:7.5,vezels:0,source:'kookboek'}]),
   // Snack: een naam van de klant zelf, en een thuismaaltijd uit de lijst met een lange Engelse naam.
   rij('snack',[item('Havermout van thuis','mdk')]),
   rij('snack',[item('Witloof met ham in kaassaus en puree (thuis, 1 bord)','mdk',{grams:700,kcal:680})]),
  ]));
  // Mijn maaltijden: één met ingrediënten uit de lijst en een eigen ingrediënt, en vijf andere (vanaf zes staat er een zoekveld).
  check(await actor.db.rpc('save_personal_meal',{p_data:{name:'Ontbijt van thuis',items:[{name:'Havervlokken droog',grams:50,kcal:190,eiwit:7,vet:3.5,kh:30,vezels:5},{name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:24,vezels:3},{name:'Mijn eigen granola',grams:30,kcal:140,eiwit:3,vet:6,kh:18,vezels:2}]}}));
  for(let i=1;i<=5;i++)check(await actor.db.rpc('save_personal_meal',{p_data:{name:`Soep ${i}`,items:[{name:'Soep',grams:300,kcal:150,eiwit:8,vet:4,kh:20,vezels:3}]}}));
 }
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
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
 for(const a of accounts){for(const tabel of ['nutrition_logs','personal_meals'])await admin.from(tabel).delete().eq('user_id',a.user.id);await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Engels: "chicken breast" zoeken, de Engelse naam zien, loggen, Engels in de daglijst en de Nederlandse naam in de databank; "kipfilet" vindt hetzelfde item',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 const paden=volg(page);
 await login(page,sam,'en');await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 // --- De daglijst: items uit de voedingslijst in het Engels, al de rest zoals het bewaard is ---
 // (Zodra de Engelse lijst er is, tekent de dag opnieuw: eerst wachten tot de pagina tot rust is, dan openklappen.)
 await expect(page.locator('.maaltijd-kaart').first().locator('.item-naam').filter({hasText:'Banana'})).toHaveCount(1);
 await page.waitForLoadState('networkidle');
 for(const d of await page.locator('.maaltijd-kaart details').all())await d.evaluate(el=>{el.open=true;});
 const namen=async n=>(await page.locator('.maaltijd-kaart').nth(n).locator('.item-naam').allTextContents()).sort();
 expect(await namen(0)).toEqual(['Banana','Rolled oats, dry']);
 expect(await namen(1),'een eigen invoer, een AI-schatting, een merkproduct en een recept blijven wat ze zijn').toEqual(['Banaan','Kip wrap (Medium)','Kwark magere','Witte rijst, gekookt']);
 expect(await namen(3)).toEqual(['Chicory with ham in cheese sauce and mashed potato (home-made, 1 plate)','Havermout van thuis']);
 expect((await page.locator('.maaltijd-kaart').first().locator('.maaltijd-items').textContent()).split(' · ').sort()).toEqual(['Banana','Rolled oats, dry']);
 expect((await page.locator('.maaltijd-kaart').nth(1).locator('.maaltijd-items').textContent()).split(' · ').sort()).toEqual(['Banaan','Kip wrap (Medium)','Kwark magere','Witte rijst, gekookt']);
 await expect(page.locator('.maaltijd-kaart').first().locator('.item-rij',{hasText:'Banana'}).locator('.item-del')).toHaveAttribute('aria-label','Delete Banana');
 await expect(page.locator('.maaltijd-kaart').nth(1).locator('.item-rij',{hasText:'Banaan'}).locator('.item-del')).toHaveAttribute('aria-label','Delete Banaan');
 // Het pictogram volgt de Nederlandse naam: de banaan houdt zijn fruit.
 await expect(page.locator('.maaltijd-kaart').first().locator('.item-rij',{hasText:'Banana'}).locator('.item-icoon')).toHaveText('🍌');
 await noOverflow(page);
 await beeld(page,'taal4-voedingslijst-dag-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await beeld(page,'taal4-voedingslijst-dag-320-en',{fullPage:true});});

 // --- Zoeken: Engelse woorden, Amerikaanse varianten en Nederlandse woorden ---
 await page.locator('.maaltijd-plus').nth(2).click();
 await expect(page.locator('#acties-titel')).toHaveText('Add to dinner');
 await page.locator('#knop-zoek').click();
 const zoek=page.locator('#zoek-invoer'),resultaten=page.locator('#zoek-resultaten'),eerste=resultaten.locator('.zoek-rij').first();
 await expect(zoek).toHaveAttribute('placeholder','E.g. chicken breast, banana, oats…');
 await zoek.fill('chicken breast');
 await expect(eerste.locator('.zoek-naam')).toHaveText('Chicken breast, grilled');
 await expect(eerste).toHaveAttribute('aria-label','Chicken breast, grilled, 165 kcal, choose a portion');
 await expect(eerste.locator('.zoek-meta')).toHaveText('100g · 165 kcal · 31g P');
 await expect(eerste.locator('.bron-badge')).toHaveText('mdk');await expect(eerste.locator('.item-icoon')).toHaveText('🍗');
 expect(await resultaten.locator('.zoek-naam').allInnerTexts()).not.toContain('Kipfilet gegrild');
 await beeld(page,'taal4-voedingslijst-zoeken-en');
 for(const [tekst,naam] of [['oats','Rolled oats, dry'],['rice cooked','White rice, cooked'],['rice dry','White rice, dry (uncooked)'],['zucchini','Courgette'],['eggplant','Aubergine'],['skim milk','Skimmed milk'],['kipfilet','Chicken breast, grilled'],['rijst nat','White rice, cooked'],['plattekaas','Low-fat quark (plattekaas)'],['spaghetti bolognese','Spaghetti bolognese (home-made, 1 plate)']]){
  await zoek.fill(tekst);await expect(eerste.locator('.zoek-naam'),tekst).toHaveText(naam);
 }
 await zoek.fill('rice');
 await expect(resultaten.locator('.zoek-naam').nth(1)).toHaveText('White rice, dry (uncooked)');
 expect((await resultaten.locator('.zoek-naam').allInnerTexts()).slice(0,2)).toEqual(['White rice, cooked','White rice, dry (uncooked)']);
 // Een recept uit het kookboek blijft wat het is.
 await zoek.fill('kip wrap');
 const recept=resultaten.locator('.zoek-rij',{has:page.locator('.bron-badge',{hasText:'cookbook'})}).first();
 await expect(recept.locator('.zoek-naam')).toHaveText('Kip wrap');
 // Lange Engelse namen passen ook op een smal scherm.
 await zoek.fill('stoofvlees');
 await expect(eerste.locator('.zoek-naam')).toHaveText('Stoofvlees (Flemish beef stew, dish)');
 await smal(page,async()=>{await noOverflow(page);await maten(page,'#modal-zoek .knop-eigen, #modal-zoek .knop-merk','#zoek-invoer');await beeld(page,'taal4-voedingslijst-zoeken-320-en');});
 // De Engelse lijst is één keer opgehaald.
 expect(paden.filter(pad=>pad===ENGELSE_LIJST)).toHaveLength(1);

 // --- De portie en het loggen ---
 await zoek.fill('chicken breast');await expect(eerste.locator('.zoek-naam')).toHaveText('Chicken breast, grilled');
 await eerste.click();
 const portie=page.locator('#portie-inhoud');
 await expect(portie.locator('h2')).toHaveText('Chicken breast, grilled');
 await expect(portie.locator('.kicker')).toHaveText('100g = 165 kcal');
 await expect(portie.locator('#portie-pills .pill.actief')).toHaveText('Dinner');
 await maten(page,'#portie-inhoud .knop','#portie-getal');await beeld(page,'taal4-voedingslijst-portie-en');
 await portie.locator('#portie-getal').fill('150');
 await portie.locator('#portie-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Saved.');
 const diner=page.locator('.maaltijd-kaart').nth(2);
 await expect(diner.locator('.maaltijd-items')).toHaveText('Chicken breast, grilled');
 await diner.locator('details').evaluate(el=>{el.open=true;});
 await expect(diner.locator('.item-naam')).toHaveText('Chicken breast, grilled');
 await expect(diner.locator('.bron-badge')).toHaveText('MDK food database');
 await expect(diner.locator('.item-del')).toHaveAttribute('aria-label','Delete Chicken breast, grilled');
 // In de databank: de Nederlandse naam, niets Engels.
 const bewaard=(await rijen(sam)).filter(r=>r.data.maaltijd==='diner');
 expect(bewaard).toHaveLength(1);
 expect(bewaard[0].data.items).toHaveLength(1);
 expect(bewaard[0].data.items[0]).toMatchObject({name:'Kipfilet gegrild',grams:150,kcal:248,source:'mdk',confidence:'high',edited:true});
 expect(JSON.stringify(await rijen(sam))).not.toMatch(/Chicken|Banana|Rolled oats/);
 // Na een nieuwe paginalading (de dag komt eerst uit de cache van de pagina) staat de Engelse naam er weer.
 await page.waitForLoadState('networkidle');
 await page.reload();
 await expect(page.locator('.maaltijd-kaart').nth(2).locator('.maaltijd-items')).toHaveText('Chicken breast, grilled');

 // --- Een maaltijd maken: het mandje toont Engelse namen, bewaard worden de Nederlandse ---
 await page.locator('.maaltijd-plus').nth(2).click();await page.locator('#knop-zoek').click();
 await zoek.fill('rice cooked');await expect(eerste.locator('.zoek-naam')).toHaveText('White rice, cooked');await eerste.click();
 await expect(portie.locator('h2')).toHaveText('White rice, cooked');
 await portie.locator('#portie-maaltijd').click();
 const mandje=page.locator('#opbouw-banner');
 await expect(mandje.locator('.opbouw-item span:first-child')).toHaveText(['White rice, cooked']);
 await zoek.fill('broccoli');await expect(eerste.locator('.zoek-naam')).toHaveText('Broccoli');await eerste.click();
 await expect(portie.locator('#portie-opslaan')).toHaveText('Add to meal');
 await portie.locator('#portie-opslaan').click();
 await expect(mandje.locator('.opbouw-item span:first-child')).toHaveText(['White rice, cooked','Broccoli']);
 await expect(mandje.locator('.opbouw-kop')).toHaveText(/^Meal in progress · 2 items · \d+ kcal$/);
 await smal(page,()=>noOverflow(page));
 await page.locator('#opbouw-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Meal saved.');
 await expect(page.locator('.maaltijd-kaart').nth(2).locator('.maaltijd-sub')).toHaveText(/^\d+ kcal · 3 items$/);
 expect((await page.locator('.maaltijd-kaart').nth(2).locator('.maaltijd-items').textContent()).split(' · ').sort()).toEqual(['Broccoli','Chicken breast, grilled','White rice, cooked']);
 // De klant gaf geen naam: de maaltijd heet naar haar items, in de databank in het Nederlands.
 const samengesteld=(await rijen(sam)).filter(r=>r.data.name==='Witte rijst, gekookt, Broccoli');
 expect(samengesteld).toHaveLength(1);
 expect(samengesteld[0].data).toMatchObject({maaltijd:'diner',remember:true});
 expect(samengesteld[0].data.items.map(i=>[i.name,i.source])).toEqual([['Witte rijst, gekookt','mdk'],['Broccoli','mdk']]);

 // --- Mijn maaltijden kiezen: Engelse namen, zoeken op een Engels ingrediënt, bewaren in het Nederlands ---
 await page.locator('.maaltijd-plus').nth(3).click();await page.locator('#knop-maaltijden').click();
 const lijst=page.locator('#modal-maaltijden');
 await expect(lijst.locator('[data-maaltijd-id]').first()).toBeVisible();
 // De maaltijd zonder eigen naam toont haar items in het Engels; een naam van de klant blijft staan.
 await expect(lijst.locator('.zoek-naam').first()).toHaveText('White rice, cooked, Broccoli');
 expect(await lijst.locator('.zoek-naam').allInnerTexts()).toContain('Ontbijt van thuis');
 const zoekMaaltijd=lijst.locator('#maaltijden-invoer');
 await zoekMaaltijd.fill('rolled oats');
 await expect(lijst.locator('.zoek-naam')).toHaveText(['Ontbijt van thuis']);
 await zoekMaaltijd.fill('banaan');
 await expect(lijst.locator('.zoek-naam')).toHaveText(['Ontbijt van thuis']);
 await zoekMaaltijd.fill('banana');
 await expect(lijst.locator('.zoek-naam')).toHaveText(['Ontbijt van thuis']);
 await lijst.locator('[data-maaltijd-id]').first().click();
 await expect(lijst.locator('h2')).toHaveText('Ontbijt van thuis');
 await expect(lijst.locator('#maaltijden-delen')).toHaveText('Rolled oats, dry · Banana · Mijn eigen granola');
 await smal(page,()=>noOverflow(page));
 await lijst.locator('#maaltijden-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Saved.');
 const snack=page.locator('.maaltijd-kaart').nth(3);
 await snack.locator('details').evaluate(el=>{el.open=true;});
 expect((await snack.locator('.item-naam').allTextContents()).sort()).toEqual(['Banana','Chicory with ham in cheese sauce and mashed potato (home-made, 1 plate)','Havermout van thuis','Mijn eigen granola','Rolled oats, dry']);
 const uitBibliotheek=(await rijen(sam)).filter(r=>r.data.name==='Ontbijt van thuis');
 expect(uitBibliotheek).toHaveLength(1);
 expect(uitBibliotheek[0].data.items.map(i=>[i.name,i.source])).toEqual([['Havervlokken droog','saved'],['Banaan','saved'],['Mijn eigen granola','saved']]);

 // --- De pagina Mijn maaltijden: de bibliotheek en het samenstellen ---
 await page.waitForLoadState('networkidle');
 await page.goto(`${origin}/app/maaltijden.html`);
 const kaart=page.locator('.meal-library-card',{hasText:'Ontbijt van thuis'});
 await expect(kaart.locator('h2')).toHaveText('Ontbijt van thuis');
 await expect(kaart.locator('.meal-components p')).toHaveText('Rolled oats, dry (50g) · Banana (120g) · Mijn eigen granola (30g)');
 await expect(page.locator('.meal-library-card h2').first()).toHaveText('White rice, cooked, Broccoli');
 await page.locator('#meal-search').fill('banana');
 await expect(page.locator('.meal-library-card h2')).toHaveText(['Ontbijt van thuis']);
 await page.locator('#meal-search').fill('banaan');
 await expect(page.locator('.meal-library-card h2')).toHaveText(['Ontbijt van thuis']);
 await page.locator('#meal-search').fill('');
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal4-voedingslijst-maaltijden-en',{fullPage:true});
 await kaart.locator('[data-use]').click();
 const venster=page.locator('#meal-dialog');
 await kaart.page().locator('#meal-dialog .reuse-values').evaluate(el=>{el.open=true;});
 await expect(venster.locator('.reuse-values legend')).toHaveText(['Rolled oats, dry','Banana','Mijn eigen granola']);
 await venster.locator('.meal-close').click();
 await page.locator('#meal-compose').click();
 await expect(venster.locator('#compose-search')).toHaveAttribute('placeholder','E.g. chicken breast');
 await venster.locator('#compose-search').fill('chicken breast');
 await expect(venster.locator('.compose-result span').first()).toHaveText('Chicken breast, grilled');
 await venster.locator('.compose-result').first().click();
 await expect(venster.locator('.compose-item-naam')).toHaveText(['Chicken breast, grilled']);
 await expect(venster.locator('.compose-item [data-weg]')).toHaveAttribute('aria-label','Delete Chicken breast, grilled');
 await venster.locator('#compose-search').fill('rijst droog');
 await expect(venster.locator('.compose-result span').first()).toHaveText('White rice, dry (uncooked)');
 await venster.locator('.compose-result').first().click();
 await expect(venster.locator('.compose-item-naam')).toHaveText(['Chicken breast, grilled','White rice, dry (uncooked)']);
 await smal(page,()=>noOverflow(page));
 await venster.locator('#compose-name').fill('Chicken and rice lunch');
 await venster.locator('#compose-save').click();
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Meal saved to your library.');
 const nieuw=(await bibliotheek(sam)).find(m=>m.name==='Chicken and rice lunch');
 expect(nieuw.items.map(i=>i.name)).toEqual(['Kipfilet gegrild','Witte rijst, droog gewogen']);
 await expect(page.locator('.meal-library-card',{hasText:'Chicken and rice lunch'}).locator('.meal-components p')).toHaveText('Chicken breast, grilled (100g) · White rice, dry (uncooked) (75g)');
 // Nergens in de databank staat een Engelse naam uit de lijst.
 expect(JSON.stringify(await rijen(sam))).not.toMatch(/Chicken|White rice|Rolled oats|Banana/);
 expect(JSON.stringify((await bibliotheek(sam)).map(m=>m.items))).not.toMatch(/Chicken|White rice|Rolled oats|Banana/);
 expect(fouten).toEqual([]);
});

test('Nederlands: de klant ziet en vindt wat hij altijd zag en vond, en haalt de Engelse lijst en het woordenboek nooit op',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 const paden=volg(page);
 await login(page,nel);await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await page.waitForLoadState('networkidle');
 for(const d of await page.locator('.maaltijd-kaart details').all())await d.evaluate(el=>{el.open=true;});
 expect((await page.locator('.item-naam').allTextContents()).sort()).toEqual(['Banaan','Banaan','Havermout van thuis','Havervlokken droog','Kip wrap (Medium)','Kwark magere','Witloof met ham in kaassaus en puree (thuis, 1 bord)','Witte rijst, gekookt']);
 await page.locator('.maaltijd-plus').nth(2).click();await page.locator('#knop-zoek').click();
 const zoek=page.locator('#zoek-invoer'),resultaten=page.locator('#zoek-resultaten'),eerste=resultaten.locator('.zoek-rij').first();
 await expect(zoek).toHaveAttribute('placeholder','Bv. kipfilet, banaan, kip wrap…');
 await zoek.fill('kipfilet');
 await expect(eerste.locator('.zoek-naam')).toHaveText('Kipfilet gegrild');
 await expect(eerste).toHaveAttribute('aria-label','Kipfilet gegrild, 165 kcal, portie kiezen');
 await zoek.fill('rijst');
 await expect(resultaten.locator('.zoek-naam').nth(1)).toHaveText('Witte rijst, droog gewogen');
 expect((await resultaten.locator('.zoek-naam').allInnerTexts()).slice(0,2)).toEqual(['Witte rijst, gekookt','Witte rijst, droog gewogen']);
 // De Engelse kolommen doen in het Nederlands niet mee.
 await zoek.fill('chicken breast');
 await expect(resultaten).toContainText('Geen resultaten in de MDK-voedingsdatabank.');
 await zoek.fill('kipfilet');await expect(eerste.locator('.zoek-naam')).toHaveText('Kipfilet gegrild');await eerste.click();
 await expect(page.locator('#portie-inhoud h2')).toHaveText('Kipfilet gegrild');
 await page.locator('#portie-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Opgeslagen.');
 await expect(page.locator('.maaltijd-kaart').nth(2).locator('.maaltijd-items')).toHaveText('Kipfilet gegrild');
 expect((await rijen(nel)).filter(r=>r.data.maaltijd==='diner')[0].data.items[0]).toMatchObject({name:'Kipfilet gegrild',grams:100,source:'mdk',edited:false});
 // Mijn maaltijden op de voedingspagina en de eigen pagina.
 await page.locator('.maaltijd-plus').nth(3).click();await page.locator('#knop-maaltijden').click();
 const lijst=page.locator('#modal-maaltijden');
 await lijst.locator('#maaltijden-invoer').fill('banana');
 await expect(lijst.locator('#maaltijden-resultaten')).toHaveText('Geen maaltijd gevonden.');
 await lijst.locator('#maaltijden-invoer').fill('banaan');
 await expect(lijst.locator('.zoek-naam')).toHaveText(['Ontbijt van thuis']);
 await lijst.locator('[data-maaltijd-id]').first().click();
 await expect(lijst.locator('#maaltijden-delen')).toHaveText('Havervlokken droog · Banaan · Mijn eigen granola');
 await page.keyboard.press('Escape');
 await page.waitForLoadState('networkidle');
 await page.goto(`${origin}/app/maaltijden.html`);
 await expect(page.locator('.meal-library-card',{hasText:'Ontbijt van thuis'}).locator('.meal-components p')).toHaveText('Havervlokken droog (50g) · Banaan (120g) · Mijn eigen granola (30g)');
 await page.locator('#meal-compose').click();
 await page.locator('#compose-search').fill('kipfilet');
 await expect(page.locator('.compose-result span').first()).toHaveText('Kipfilet gegrild');
 await page.waitForLoadState('networkidle');
 // Geen Engelse lijst en geen woordenboek: een Nederlandstalige klant haalt geen Engelse gegevens op.
 expect(paden).toContain('/data/voedingsmiddelen.json');
 expect(paden.filter(pad=>pad===ENGELSE_LIJST||pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(fouten).toEqual([]);
});
