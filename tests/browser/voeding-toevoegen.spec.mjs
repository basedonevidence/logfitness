import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {today} from '../../assets/services/core.js';

// Voeding toevoegen, wijzigen en wissen met één tik (versie 1.1, 22/12/2026, nrs. 2, 10 en 25). Wat hier vastligt:
// - de plus voegt meteen toe en het blad blijft open; "Zet terug" haalt precies weg wat die tik erbij zette, ook als het
//   nog op verbinding wacht of intussen verstuurd is;
// - een tik op wat er staat, wijzigt dezelfde rij; een klein gewicht typen en daarna weer het oude geeft de oude waarden;
// - wissen gaat meteen, en "Zet terug" geeft hetzelfde product terug, op dezelfde dag en bij dezelfde maaltijd;
// - "Liever in gram" hoort bij het account;
// - laadt de dag niet, dan staat er geen 0 kcal maar een zin en een knop;
// - laden de maten of "Vaak bij je lunch" niet, dan werken zoeken en loggen gewoon verder;
// - een ingrediënt voor een maaltijd die de klant nakijkt, gaat naar die lijst en nooit rechtstreeks naar de dag.
// De regels zelf staan in terugzetten.test.mjs, voeding-portie-model.test.mjs en eten-vaak-model.test.mjs. Wat de klant
// vaak eet, komt hier van de echte serverfunctie. Alleen verzonnen accounts op de lokale databank.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const datum=today(),dagen=n=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const BANAAN={name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:27,vezels:3,source:'mdk'};
const KWARK={name:'Kwark magere',grams:150,kcal:90,eiwit:15,vet:0.3,kh:6,vezels:0,source:'mdk'};
const KOFFIE={name:'Koffie zwart',grams:250,kcal:5,eiwit:0.3,vet:0,kh:0,vezels:0,source:'mdk'};
let server,origin;

// Een account per test, zodat wat de ene toevoegt nooit in de lijst van de andere staat.
async function account(naam,rijen=[]){
 const email=`toevoegen-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:naam}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:naam}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 check(await admin.from('targets').insert({user_id:user.id,valid_from:dagen(-7),data:{target_kcal:2150,target_eiwit_g:150}}));
 if(rijen.length)check(await admin.from('nutrition_logs').insert(rijen.map(([dag,maaltijd,...items])=>({user_id:user.id,log_date:dag,request_id:randomUUID(),data:{datum:dag,maaltijd,items,photoUrl:null,remember:false}}))));
 return {user,session};
}
async function open(page,actor){
 await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});
 await page.goto(`${origin}/app/voeding.html`);
}
// Wat er op de server staat: per rij haar nummer, de maaltijd en de producten met hun gewicht.
const opServer=async(actor,dag=datum)=>check(await admin.from('nutrition_logs').select('id,log_date,data').eq('user_id',actor.user.id).eq('log_date',dag).order('id'));
const kort=rijen=>rijen.map(rij=>`${rij.data.maaltijd}: ${rij.data.items.map(item=>`${item.name} ${item.grams}`).join(', ')}`).sort();
const staatEr=(actor,verwacht)=>expect.poll(async()=>kort(await opServer(actor)),{timeout:15000}).toEqual(verwacht);
const balk=page=>page.locator('.terugzet-tekst'),terug=page=>page.locator('.terugzet-knop'),blad=page=>page.locator('#modal-zoek');
const kaart=(page,n)=>page.locator('.maaltijd-kaart').nth(n);
// Opent het blad achter de plus van een maaltijd (0 is het ontbijt), zodra de balk van de vorige tik weg is.
async function plus(page,n){
 await page.mouse.move(1,1);await expect(page.locator('.terugzet')).toHaveCount(0,{timeout:9000});
 const knop=page.locator('.maaltijd-plus').nth(n);await knop.evaluate(el=>el.scrollIntoView({block:'center'}));await knop.click();await expect(blad(page)).toBeVisible();
}
const geenOverloop=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const beeld=async(page,naam)=>{await page.waitForTimeout(500);await page.screenshot({path:`.local/ui-proof/${naam}.png`});};
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await geenOverloop(page);await werk();await page.setViewportSize({width:390,height:785});};
// Geen verbinding: de databank, de eigen adressen en de verbindingsproef van de app zijn onbereikbaar.
async function verbindingWeg(page){
 const databank=new URL(settings.url).origin;
 await page.context().route(url=>url.origin===databank||url.pathname.startsWith('/api/')||url.search.includes('verbinding=1'),route=>route.abort('internetdisconnected'));
}
const verbindingTerug=async page=>{await page.context().unrouteAll({behavior:'ignoreErrors'});await page.evaluate(()=>dispatchEvent(new Event('online')));};

test.beforeAll(async()=>{
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){for(const tabel of ['nutrition_logs','targets'])await admin.from(tabel).delete().eq('user_id',user.id);try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('één tik op de plus: meteen toegevoegd, het blad blijft open, en "Zet terug" haalt precies die rijen weg',async({page})=>{
 test.setTimeout(90000);
 const ana=await account('Ana',[[datum,'ontbijt',KOFFIE],[dagen(-1),'lunch',BANAAN],[dagen(-1),'lunch',KWARK],[dagen(-3),'lunch',BANAAN]]);
 await open(page,ana);
 await expect(page.locator('#kcal-gegeten')).toHaveText('5');
 await plus(page,1);
 await expect(page.locator('#zoek-titel')).toHaveText('Lunch');
 await expect(blad(page).locator('.eten-kop')).toHaveText(['Zelfde als gisteren','Vaak bij je lunch','Vaak gegeten']);
 const gisteren=blad(page).locator('.eten-gisteren');
 await expect(gisteren).toContainText('195 kcal');
 // Alles van gisteren in één tik, en in één tik weer weg. Het ontbijt van vandaag blijft staan.
 await gisteren.locator('.eten-plus').click();
 await expect(balk(page)).toHaveText('Toegevoegd');await expect(terug(page)).toHaveText('Zet terug');
 await expect(blad(page)).toBeVisible();await expect(blad(page).locator('.terugzet-vak')).toHaveAttribute('aria-live','polite');
 await staatEr(ana,['lunch: Banaan 120','lunch: Kwark magere 150','ontbijt: Koffie zwart 250']);
 await beeld(page,'toevoegen-gisteren');await smal(page,()=>beeld(page,'toevoegen-gisteren-320'));
 await terug(page).click();await expect(balk(page)).toHaveText('Teruggezet.');
 await staatEr(ana,['ontbijt: Koffie zwart 250']);
 // Twee keer tikken is twee porties; "Zet terug" haalt alleen de laatste weg.
 const banaan=blad(page).locator('.eten-vaak .zoek-rij',{hasText:'Banaan'}).first();
 await expect(banaan).toContainText('1 stuk, 105 kcal');
 await banaan.locator('.eten-plus').click();await staatEr(ana,['lunch: Banaan 120','ontbijt: Koffie zwart 250']);
 await banaan.locator('.eten-plus').click();await staatEr(ana,['lunch: Banaan 120','lunch: Banaan 120','ontbijt: Koffie zwart 250']);
 await expect(page.locator('.terugzet')).toHaveCount(1);
 await terug(page).click();await staatEr(ana,['lunch: Banaan 120','ontbijt: Koffie zwart 250']);
 // Een zoekresultaat: ook met één tik, met de portie van vorige keer.
 await page.locator('#zoek-invoer').fill('kwark');
 const kwark=page.locator('#zoek-resultaten .zoek-rij',{hasText:/^Kwark magere/}).first();
 await expect(kwark).toContainText('1 potje, ');
 await kwark.locator('.eten-plus').click();await expect(balk(page)).toHaveText('Toegevoegd');
 await staatEr(ana,['lunch: Banaan 120','lunch: Kwark magere 150','ontbijt: Koffie zwart 250']);
 await page.keyboard.press('Escape');await expect(blad(page)).not.toBeVisible();
 await expect(kaart(page,1).locator('.maaltijd-items')).toHaveText('Banaan, kwark magere');
});

test('een tik op wat er staat: dezelfde rij krijgt een andere hoeveelheid, en gram of stuks hoort bij het account',async({page})=>{
 test.setTimeout(90000);
 await page.emulateMedia({reducedMotion:'reduce'});
 const bo=await account('Bo',[[datum,'lunch',BANAAN,KWARK]]);
 const [begin]=await opServer(bo);
 await open(page,bo);
 await expect(page.locator('#kcal-gegeten')).toHaveText('195');
 await kaart(page,1).locator('summary').click();
 const banaan=page.locator('.item-info',{hasText:'Banaan'}),meta=banaan.locator('.item-meta');
 await expect(meta).toHaveText('1 stuk, 105 kcal, 1,3 g eiwit');
 await banaan.click();
 const wijzig=page.locator('#modal-wijzig');await expect(wijzig).toBeVisible();
 await expect(page.locator('#wijzig-kcal')).toHaveText('Bij je lunch, 105 kcal');
 await expect(page.locator('#wijzig-aantal')).toHaveText('1 stuk');await expect(wijzig.locator('.portie-onder')).toContainText('120 g');
 await beeld(page,'wijzigen-stuks');await smal(page,()=>beeld(page,'wijzigen-stuks-320'));
 // Een halve erbij, en bewaren. Kwark staat in dezelfde rij en verandert niet.
 await wijzig.locator('[data-stap="1"]').click();
 await expect(page.locator('#wijzig-aantal')).toHaveText('1½ stuk');await expect(wijzig.locator('.portie-onder')).toContainText('180 g');
 await expect(page.locator('#wijzig-kcal')).toHaveText('Bij je lunch, 158 kcal');
 await page.locator('#wijzig-opslaan').click();await expect(wijzig).not.toBeVisible();
 await expect(balk(page)).toHaveText('Bewaard.');
 expect(await page.locator('.terugzet').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await expect(meta).toHaveText('1½ stuk, 158 kcal, 2 g eiwit');
 const naHalf=await opServer(bo);
 expect(naHalf.map(rij=>rij.id)).toEqual([begin.id]);
 expect(naHalf[0].data.items[0]).toMatchObject({name:'Banaan',grams:180,kcal:158,kh:40.5});expect(naHalf[0].data.items[1]).toEqual(begin.data.items[1]);
 // Liever in gram. Wie op weg naar 120 eerst 1 typt, krijgt de waarden van 120 gram, ook als hij die 1 gram bewaarde:
 // 0,003 g vet blijft 0,003 en wordt geen 0 (dan bleef het 0 bij elk ander gewicht).
 await banaan.click();await wijzig.getByRole('button',{name:'Liever in gram'}).click();
 const getal=page.locator('#wijzig-getal');await expect(getal).toHaveValue('180');
 expect(await getal.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 await beeld(page,'wijzigen-gram');await smal(page,()=>beeld(page,'wijzigen-gram-320'));
 await getal.fill('1');await expect(page.locator('#wijzig-kcal')).toHaveText('Bij je lunch, 1 kcal');
 await page.locator('#wijzig-opslaan').click();await expect(wijzig).not.toBeVisible();
 await expect(meta).toHaveText('1 g, 1 kcal, 0 g eiwit');
 const klein=(await opServer(bo))[0].data.items[0];
 for(const veld of ['kcal','eiwit','vet','kh','vezels'])expect(klein[veld],veld).toBeGreaterThan(0);
 await banaan.click();await expect(getal).toHaveValue('1');
 await getal.fill('120');await expect(page.locator('#wijzig-kcal')).toHaveText('Bij je lunch, 105 kcal');
 await expect(page.locator('#wijzig-meta')).toHaveText('1,3 g eiwit, 27 g koolhydraten, 0,4 g vet, 3 g vezels');
 await page.locator('#wijzig-opslaan').click();await expect(wijzig).not.toBeVisible();
 await expect(meta).toHaveText('120 g, 105 kcal, 1,3 g eiwit');
 const naGram=await opServer(bo);
 expect(naGram.map(rij=>rij.id)).toEqual([begin.id]);expect(naGram[0].data.items[1]).toEqual(KWARK);
 const {vet,...rest}=naGram[0].data.items[0],{vet:vetVoor,...voor}=BANAAN;
 expect(rest).toEqual({...voor,edited:true});expect(Math.abs(vet-vetVoor)).toBeLessThan(0.05);
 // De keuze staat bij het account en geldt nog na herladen.
 await expect.poll(async()=>check(await admin.auth.admin.getUserById(bo.user.id)).user.user_metadata.porties_in_gram).toBe(true);
});

test('wissen: meteen weg, "Zet terug" geeft hetzelfde terug, en na zes seconden is de balk weg',async({page})=>{
 test.setTimeout(90000);
 const cas=await account('Cas',[[datum,'lunch',BANAAN,KWARK],[datum,'snack',BANAAN]]);
 await open(page,cas);
 await expect(page.locator('#kcal-gegeten')).toHaveText('300');
 await kaart(page,1).locator('summary').click();
 await page.getByRole('button',{name:'Verwijder Banaan'}).first().click();
 await expect(balk(page)).toHaveText('Banaan verwijderd');await expect(page.locator('#kcal-gegeten')).toHaveText('195');
 await beeld(page,'wissen-zet-terug');await smal(page,()=>beeld(page,'wissen-zet-terug-320'));
 // Alleen de banaan van de lunch is weg; kwark uit dezelfde rij en de banaan van de snack staan er nog.
 await staatEr(cas,['lunch: Kwark magere 150','snack: Banaan 120']);
 await terug(page).click();await expect(balk(page)).toHaveText('Teruggezet.');await expect(page.locator('#kcal-gegeten')).toHaveText('300');
 await staatEr(cas,['lunch: Banaan 120','lunch: Kwark magere 150','snack: Banaan 120']);
 expect((await opServer(cas)).find(rij=>rij.data.maaltijd==='lunch'&&rij.data.items[0].name==='Banaan').data.items).toEqual([BANAAN]);
 // Laat de klant de balk staan, dan verdwijnt hij na zes seconden en blijft het product weg.
 await page.mouse.move(1,1);
 await kaart(page,3).locator('summary').click();await kaart(page,3).getByRole('button',{name:'Verwijder Banaan'}).click();
 await expect(balk(page)).toHaveText('Banaan verwijderd');await page.mouse.move(1,1);
 await page.waitForTimeout(4500);await expect(balk(page)).toHaveText('Banaan verwijderd');
 await expect(page.locator('.terugzet')).toHaveCount(0,{timeout:5000});
 await staatEr(cas,['lunch: Banaan 120','lunch: Kwark magere 150']);
});

test('zonder verbinding: "Zet terug" haalt weg wat nog wacht, en ook wat intussen verstuurd is',async({page})=>{
 test.setTimeout(120000);
 const dee=await account('Dee',[[dagen(-1),'lunch',BANAAN],[datum,'ontbijt',KOFFIE]]);
 await open(page,dee);
 await expect(page.locator('#kcal-gegeten')).toHaveText('5');
 // De laatste dagen komen vanzelf op het toestel; pas dan valt de verbinding weg.
 await expect.poll(()=>page.evaluate(([id,dag])=>localStorage.getItem(`mdk2-voeding-${id}-${dag}`),[dee.user.id,dagen(-1)]),{timeout:15000}).toContain('Banaan');
 await verbindingWeg(page);
 await plus(page,1);
 const pluskes=blad(page).locator('.eten-gisteren .eten-plus');
 await pluskes.click({timeout:20000});
 await expect(balk(page)).toHaveText('Toegevoegd, wacht op verbinding',{timeout:20000});
 await beeld(page,'toevoegen-zonder-verbinding');
 await terug(page).click();await expect(balk(page)).toHaveText('Teruggezet.',{timeout:20000});
 await expect(page.locator('#wachtrij')).not.toContainText('wacht op verbinding');
 // Nog eens, en nu komt de verbinding terug terwijl de balk er nog staat: de rij is dan al verstuurd.
 await pluskes.click();await expect(balk(page)).toHaveText('Toegevoegd, wacht op verbinding',{timeout:20000});
 await terug(page).hover();
 expect(kort(await opServer(dee))).toEqual(['ontbijt: Koffie zwart 250']);
 await verbindingTerug(page);
 await staatEr(dee,['lunch: Banaan 120','ontbijt: Koffie zwart 250']);
 await terug(page).click();await expect(balk(page)).toHaveText('Teruggezet.',{timeout:15000});
 await staatEr(dee,['ontbijt: Koffie zwart 250']);
 await page.reload();await expect(page.locator('#kcal-gegeten')).toHaveText('5');
});

test('laadt de dag niet: geen 0 kcal, wel een zin en een knop die het opnieuw probeert',async({page})=>{
 test.setTimeout(60000);
 const eva=await account('Eva',[[datum,'lunch',BANAAN]]);
 const stuk=url=>url.pathname.endsWith('/nutrition_logs');
 await page.route(stuk,route=>route.fulfill({status:500,json:{message:'storing'}}));
 await open(page,eva);
 const fout=page.locator('#dag-fout');await expect(fout).toBeVisible({timeout:20000});
 await expect(page.locator('#dag-fout-tekst')).toHaveText('Deze dag kon niet laden. Probeer het zo meteen opnieuw.');
 await expect(page.locator('#dag-fout-knop')).toHaveText('Opnieuw proberen');
 expect(await page.locator('main').innerText()).not.toMatch(/\b0 (?:kcal|van)|2\.150/);
 await beeld(page,'voeding-laadt-niet');await smal(page,()=>beeld(page,'voeding-laadt-niet-320'));
 await page.unroute(stuk);await page.locator('#dag-fout-knop').click();
 await expect(fout).not.toBeVisible();await expect(page.locator('#kcal-gegeten')).toHaveText('105');
});

test('laden de maten en wat je vaak eet niet, dan blijven zoeken en loggen gewoon werken, in gram',async({page})=>{
 test.setTimeout(60000);
 const fay=await account('Fay',[[dagen(-1),'ontbijt',BANAAN]]);
 await page.route('**/data/voeding-maten.json',route=>route.abort());
 await page.route('**/api/v2/log/eten-vaak**',route=>route.fulfill({status:500,json:{}}));
 await open(page,fay);await expect(page.locator('#kcal-gegeten')).toHaveText('0');
 await expect.poll(()=>page.evaluate(([id,dag])=>localStorage.getItem(`mdk2-voeding-${id}-${dag}`),[fay.user.id,dagen(-1)]),{timeout:15000}).toContain('Banaan');
 await plus(page,0);
 // Wat hij gisteren at, komt dan uit de dagen op het toestel.
 await expect(blad(page).locator('.eten-gisteren')).toContainText('105 kcal',{timeout:15000});
 await page.locator('#zoek-invoer').fill('banaan');
 const eerste=page.locator('#zoek-resultaten .zoek-rij').first();await expect(eerste).toContainText('120 g, 105 kcal');
 await eerste.locator('.eten-plus').click();await expect(balk(page)).toHaveText('Toegevoegd');
 await staatEr(fay,['ontbijt: Banaan 120']);
});

test('een ingrediënt kiezen voor een maaltijd die je nakijkt: het gaat naar die lijst, nooit rechtstreeks naar je dag',async({page})=>{
 test.setTimeout(60000);
 const gil=await account('Gil',[[dagen(-1),'lunch',BANAAN]]);
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{name:'Rijst met kip',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}],note:'',confidence:'medium'}}}));
 await open(page,gil);await expect(page.locator('#kcal-gegeten')).toHaveText('0');
 await plus(page,1);await page.locator('#knop-beschrijf').click();
 const lijst=page.locator('#meal-text-dialog'),namen=lijst.locator('.photo-ingredient strong'),erbij=lijst.getByRole('button',{name:'Ingrediënt toevoegen'});
 await lijst.locator('#meal-text-input').fill('een bord rijst met kip');await lijst.locator('#meal-text-submit').click();
 await expect(namen).toHaveText(['Rijst','Kip']);
 // Het zoeken sluiten zonder te kiezen: dezelfde lijst komt terug.
 await erbij.click();await expect(blad(page)).toBeVisible();await expect(page.locator('#zoek-titel')).toHaveText('Ingrediënt toevoegen');
 for(const weg of ['#knop-eigen-maaltijd','#knop-beschrijf','#knop-foto','.eten-gisteren'])await expect(page.locator(weg).first(),weg).not.toBeVisible();
 await beeld(page,'ingredient-kiezen');await smal(page,()=>beeld(page,'ingredient-kiezen-320'));
 await page.keyboard.press('Escape');await expect(lijst).toBeVisible();await expect(namen).toHaveText(['Rijst','Kip']);
 // Eén tik op de plus: terug naar de lijst, met het ingrediënt erbij. In de dag staat nog niets. (Net terug in de lijst
 // doet een tik 350 ms niets, tegen een dubbele tik: TERUG_RUST_MS in meal-review.js.)
 await page.waitForTimeout(400);await erbij.click();await expect(blad(page)).toHaveClass(/actief/);await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-plus').first().click();
 await expect(lijst).toBeVisible();await expect(namen).toHaveText(['Rijst','Kip','Banaan']);
 // Onder de lijst ligt weer het blad met de vier keuzes (23/12/2026).
 await expect(page.locator('#zoek-titel')).toHaveText('Lunch');
 expect(await opServer(gil)).toEqual([]);
 await expect(lijst.locator('#meal-text-save')).toHaveText('Toevoegen aan dag 490 kcal');
 await page.waitForTimeout(400);await lijst.locator('#meal-text-save').click();
 await expect(balk(page)).toHaveText('Toegevoegd');await expect(blad(page)).not.toBeVisible();
 await staatEr(gil,['lunch: Rijst 150, Kip 120, Banaan 120']);await expect(page.locator('#kcal-gegeten')).toHaveText('490');
 // Na het sluiten van al die vensters schuift de pagina weer gewoon.
 expect(await page.evaluate(()=>getComputedStyle(document.body).overflowY)).not.toBe('hidden');
});
