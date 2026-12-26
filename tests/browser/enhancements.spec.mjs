import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {normalizeMeal,encodeMeal} from '../../assets/services/meal-model.js';
import {createMediaHandler} from '../../lib/server/media-handler.mjs';
import {normalizeMediaImage} from '../../lib/server/media-normalize.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
import sharp from 'sharp';
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,client,coach,recipient,program;
const sample={name:'Rijst met kip',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}]};
async function account(name,role='client'){
 const email=`browser-${name}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
// Sinds de opstelling van 31/10 zitten foto, zoeken en beschrijven achter de plus van een maaltijd.
async function openActies(page){await page.locator('.maaltijd-plus').first().click();}
async function openZoeken(page){await openActies(page);await expect(page.locator('#modal-zoek')).toHaveClass(/actief/);}
async function noOverflow(page){
 // Poll eerst: bij een koude start is het reliëf-logo zijn canvas soms nog aan het passen
 // (zelfde belasting-flake als login-startup op 14/10). De eindmeting houdt de diagnose.
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true).catch(()=>{});
 const info=await page.evaluate(()=>({url:location.pathname,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}${typeof el.className==='string'&&el.className?'.'+el.className.trim().split(/\s+/).join('.'):''}:${Math.round(el.getBoundingClientRect().right)}`)}));
 expect(info.scrollWidth<=info.width+1,`Horizontal overflow on ${info.url} at ${info.width}px: ${info.wide.join(', ')||'scrollWidth '+info.scrollWidth}`).toBe(true);
}
test.beforeAll(async()=>{
 coach=await account('Coach','coach');client=await account('Maxime');recipient=await account('Ontvanger');
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',client.user.id));
 program={program_id:randomUUID(),program_name:'Full body',description:'Testschema',status:'actief',start_date:'2026-09-10',end_date:'',weeks_total:6,workouts_per_week:1,workouts:[{workout_id:randomUUID(),workout_name:'Dag 1',workout_focus:'Kracht',duration_min:45,rpe_range:'7',exercises:[{exercise_id:'ex_001',exercise_name:'Squat',sets:1,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:''}]}]};
 check(await coach.db.from('programs').insert({user_id:client.user.id,data:program}));
 const handler=createMediaHandler({serverClient:admin,userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),normalizeImage:(b,o)=>normalizeMediaImage(b,{...o,sharp})});
 server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
 if(url.pathname.startsWith('/api/v2/media/'))return handler(req,res);
 if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
 if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
 let file=url.pathname;if(file.endsWith('/'))file+='index.html';
 try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){const assets=check(await admin.from('media_assets').select('path').eq('owner_id',a.user.id));if(assets.length)check(await admin.storage.from('nutrition-photos').remove(assets.map(x=>x.path)));}
 removeSyntheticMediaRows(users.map(x=>x.id));
 for(const a of accounts)await a.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});
test('mobile workout image opens and confirmed finish returns Home without duplicate log',async({page})=>{
 // Eerste test van een koude run: de startpagina laadt dan trager dan de standaard 5 s.
 test.setTimeout(45000);
 const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 // Een eerdere training met dezelfde oefening, lichter: de training van vandaag is dan een record.
 const eerder=new Date(Date.now()-3*864e5).toISOString().slice(0,10);
 check(await admin.from('workout_logs').insert({user_id:client.user.id,log_date:eerder,request_id:randomUUID(),data:{datum:eerder,program_id:program.program_id,workout_id:program.workouts[0].workout_id,workout_name:'Dag 1',sets:[{exercise_id:'ex_001',exercise_name:'Squat',set_num:1,reps:8,weight_kg:15,rpe:7}]}}));
 await page.goto(`${origin}/app/workout.html?program=${program.program_id}&workout=${program.workouts[0].workout_id}`);
 await page.locator('[data-exercise-index="0"]').click();await expect(page.getByLabel('Set 1 herhalingen',{exact:true})).toBeVisible();await expect(page.locator('#modal-oefening #knop-oefenbeeld')).toContainText('Uitleg');await expect(page.locator('#modal-oefening .demo-kader img')).toHaveCount(0);
 await page.screenshot({path:'.local/ui-proof/workout-image.png',fullPage:false});
 // Vinkjes zijn weg (keuze Max 30/10): een set telt zodra reps en kg ingevuld zijn.
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('20');await page.getByLabel('Set 1 hoe zwaar',{exact:true}).fill('7');
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/workout-sheet.png',fullPage:true});
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();await page.getByRole('button',{name:'Training afronden (1 set)',exact:true}).click();
 // Eerst het blad: de figuur, dan het nieuwe record met confetti, dan pas de sets per spier (18/11/2026).
 const blad=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(blad).toBeVisible({timeout:15000});
 await expect(blad.locator('.klaar-aantal')).toHaveText('1 oefening gedaan');
 const records=blad.locator('.klaar-records');
 await expect(records.locator('.klaar-records-kop')).toHaveText('Nieuw record');
 await expect(records.locator('[data-soort="gewicht"]')).toHaveText('Zwaarste set: 20 kg × 8. Je vorige record was 15 kg.');
 await expect(records.locator('[data-soort="volume"]')).toHaveText('Meeste volume: 160 kg. Je vorige record was 120 kg.');
 await expect(records.locator('.klaar-confetti i')).toHaveCount(14);
 expect(await records.locator('.klaar-confetti i').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-confetti');
 const top=async sel=>(await blad.locator(sel).first().boundingBox()).y;
 expect(await top('.spierkaart')).toBeLessThan(await top('.klaar-records'));
 expect(await top('.klaar-records')).toBeLessThan(await top('.klaar-rijen'));
 await noOverflow(page);
 await page.waitForTimeout(900);await page.screenshot({path:'.local/ui-proof/workout-klaar-record.png'});
 await blad.getByRole('button',{name:'Klaar'}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);await expect(page.locator('.home-workout-confirmed')).toBeVisible({timeout:15000});await expect(page.getByRole('heading',{name:'Welkom Maxime'})).toBeVisible();await noOverflow(page);await page.screenshot({path:'.local/ui-proof/home.png',fullPage:true});await page.reload();expect(check(await client.db.from('workout_logs').select('id')).length).toBe(2);expect(errors).toEqual([]);
});
test('one camera button automatically recognizes photo, preserves portiones and saves once',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 let releaseAi;const aiGate=new Promise(resolve=>releaseAi=resolve);
 await page.route('**/api/v2/ai/meal',async route=>{await aiGate;await route.fulfill({json:{ok:true,data:{...sample,note:'Testschatting. Controleer olie en porties.',confidence:'medium'}}});});
 await page.goto(`${origin}/app/voeding.html`);
 // Via de plus van snack: die keuze hoort als voorselectie in het bevestigingsscherm te staan.
 await page.locator('.maaltijd-plus[data-toevoegen="snack"]').click();
 await expect(page.locator('#knop-foto')).toBeEnabled();
 const chooser=page.waitForEvent('filechooser');await page.locator('#knop-foto').click();
 // Geen capture-attribuut: met capture="environment" opent iOS meteen de camera en komt de
 // bibliotheek er niet aan te pas. Zonder krijgt de klant de keuze en kan hij ook een
 // schermafbeelding meesturen.
 const camera=await chooser;expect(await page.locator('#photo-file').getAttribute('capture')).toBe(null);
 expect(await page.locator('#photo-file').getAttribute('accept')).toBe('image/*');
 await camera.setFiles({name:'synthetic-meal.png',mimeType:'image/png',buffer:await sharp({create:{width:64,height:64,channels:3,background:'#c8aa67'}}).png().toBuffer()});
 await expect(page.getByRole('heading',{name:'Herkennen…'})).toBeVisible();expect(check(await client.db.from('nutrition_logs').select('id')).length).toBe(0);
 await expect(page.locator('#photo-save')).toHaveCount(0);await page.screenshot({path:'.local/ui-proof/photo-processing.png'});releaseAi();
 await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await expect(page.getByRole('radio',{name:'Snack'})).toBeChecked();
 await page.getByLabel('Gram Rijst',{exact:true}).fill('300');await expect(page.locator('#photo-total')).toHaveText('580 kcal');
 await page.locator('.photo-corrections').first().getByText('Voedingswaarden aanpassen').click();await page.locator('[data-item="0"][data-field="kcal"]').fill('210');await expect(page.locator('#photo-total')).toHaveText('400 kcal');
 await page.locator('[name="meal"][value="diner"]').check();await noOverflow(page);
 const sizes=await page.locator('#photo-dialog input:not([type=radio]):not([type=checkbox]):not([type=range])').evaluateAll(xs=>xs.map(x=>parseFloat(getComputedStyle(x).fontSize)));expect(sizes.every(x=>x>=16)).toBe(true);
 await page.locator('.photo-corrections').first().getByText('Voedingswaarden aanpassen').click();await page.screenshot({path:'.local/ui-proof/photo-review.png'});
 await page.getByRole('button',{name:/Toevoegen aan dag/}).click();await expect(page.locator('#photo-dialog')).not.toBeVisible();await expect(page.locator('#terugzet-pagina')).toContainText('Maaltijd en foto zijn opgeslagen');
 const logs=check(await client.db.from('nutrition_logs').select('data'));expect(logs).toHaveLength(1);expect(logs[0].data.items[0].kcal).toBe(210);expect(logs[0].data.items[0].grams).toBe(300);expect(logs[0].data.maaltijd).toBe('diner');expect(logs[0].data.items[0].source).toBe('openai');
 await page.reload();await expect(page.locator('#kcal-groot')).toHaveText('400');expect(check(await client.db.from('nutrition_logs').select('id')).length).toBe(1);await page.screenshot({path:'.local/ui-proof/nutrition-after.png',fullPage:true});
 await page.goto(`${origin}/app/maaltijden.html`);await expect(page.locator('.meal-library-card')).toHaveCount(1);await page.locator('.meal-library-card .meal-kop').click();await page.getByRole('button',{name:'Deel met een QR-code'}).click();await expect(page.locator('#meal-qr')).toBeVisible();await noOverflow(page);expect(errors).toEqual([]);
});
test('recipient imports shared meal, reloads library and logs a chosen portion once',async({page})=>{
 await login(page,recipient);await page.goto(`${origin}/app/maaltijden.html#meal=${encodeMeal(sample)}`);await expect(page.getByRole('button',{name:'Bewaar in mijn maaltijden'})).toBeVisible();await page.getByRole('button',{name:'Bewaar in mijn maaltijden'}).click();await expect(page.locator('.meal-library-card')).toHaveCount(1);await page.reload();await expect(page.locator('.meal-library-card')).toHaveCount(1);
 await page.locator('.meal-library-card').getByRole('button',{name:'Toevoegen aan dag'}).click();for(const _ of [1,2])await page.locator('#reuse-porties [data-stap="1"]').click();await expect(page.locator('#reuse-porties-aantal')).toHaveText('2 porties');await page.locator('#reuse-meal').getByRole('button',{name:'Toevoegen aan dag'}).click();await expect(page.locator('#meal-dialog')).not.toBeVisible();const logs=check(await recipient.db.from('nutrition_logs').select('data'));expect(logs).toHaveLength(1);expect(logs[0].data.items[0].grams).toBe(300);await noOverflow(page);
});
test('coach prompt becomes editable concept before any program is saved',async({page})=>{
 const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,coach);const concept={...program,program_id:randomUUID(),program_name:'AI testconcept',status:'concept'};
 await page.route('**/api/v2/ai/program',route=>route.fulfill({json:{ok:true,data:concept}}));await page.goto(`${origin}/coach/programmas.html`);await page.locator('#client-select').selectOption(client.user.id);
 // Op gsm (22/12/2026) staat de vraag aan de AI onder de lijst, en opent het voorstel meteen in de bouwer.
 await page.locator('.bouw-ai summary').click();await page.locator('#ai-program-prompt').fill('Maak een full body programma voor drie dagen met dumbbells.');const before=check(await coach.db.from('programs').select('id').eq('user_id',client.user.id)).length;await page.getByRole('button',{name:'Maak een voorstel'}).click();
 const blad=page.locator('dialog.bouw-blad'),stand=page.locator('.bouw-balk .bouw-staat');await expect(page.locator('.bouw-titel')).toHaveText('AI testconcept');await expect(stand).toHaveText('Nog niet bewaard');
 await page.locator('[data-extra="0"]').click();await expect(blad.locator('#bouw-program_name')).toHaveValue('AI testconcept');await expect(blad.locator('#bouw-status')).toHaveValue('concept');expect(check(await coach.db.from('programs').select('id').eq('user_id',client.user.id)).length).toBe(before);await blad.locator('#bouw-program_name').fill('Coach gecontroleerd');await noOverflow(page);await blad.getByRole('button',{name:'Klaar',exact:true}).click();await noOverflow(page);await page.screenshot({path:'.local/ui-proof/coach-ai.png',fullPage:true});await page.locator('[data-balk="bewaar"]').click();await expect(stand).toHaveText('Alles is bewaard');await expect(page.getByRole('heading',{name:'Coach gecontroleerd',exact:true})).toBeVisible();expect(check(await coach.db.from('programs').select('id').eq('user_id',client.user.id)).length).toBe(before+1);expect(errors).toEqual([]);
});

test('interrupted attachment resumes after reload without a second meal or recognition',async({page})=>{
 const actor=await account('Herstel');await login(page,actor);let recognitions=0,attachments=0;
 await page.route('**/api/v2/ai/meal',route=>{recognitions++;return route.fulfill({json:{ok:true,data:{...sample,note:'Test',confidence:'medium'}}});});
 await page.route('**/api/v2/media/attach',route=>{attachments++;return attachments===1?route.fulfill({status:503,json:{ok:false,error:{message:'Synthetic connection interruption'}}}):route.continue();});
 await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#knop-foto')).toBeEnabled();
 await page.locator('#photo-file').setInputFiles({name:'recovery.png',mimeType:'image/png',buffer:await sharp({create:{width:64,height:64,channels:3,background:'#ccc'}}).png().toBuffer()});
 await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();await page.getByRole('button',{name:/Toevoegen aan dag/}).click();await expect(page.locator('#photo-message')).toContainText('niet volledig bevestigd');
 expect(check(await actor.db.from('nutrition_logs').select('id'))).toHaveLength(1);
 await page.reload();await expect(page.locator('#knop-foto .photo-badge')).toHaveText('1');await expect(page.locator('#knop-foto')).toHaveAttribute('aria-label',/Foto \(1\)/);await openActies(page);await page.locator('#knop-foto').click();await expect(page.getByRole('heading',{name:'Foto koppelen'})).toBeVisible();await page.getByRole('button',{name:'Opnieuw proberen'}).click();await expect(page.locator('#photo-dialog')).not.toBeVisible();await expect(page.locator('#knop-foto')).toBeEnabled();
 expect(check(await actor.db.from('nutrition_logs').select('id'))).toHaveLength(1);expect(recognitions).toBe(1);expect(attachments).toBe(2);
});

test('old and future-dated programs stay available, draft programs stay out of the client list',async({page})=>{
 const actor=await account('Programmas');check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',actor.user.id));
 const entries=['actief','afgerond','vorig','pauze','concept'].map((status,i)=>({...program,program_id:randomUUID(),program_name:'Altijd '+status,status,start_date:i?'2000-01-01':'2099-01-01',end_date:i?'2000-02-01':'2099-02-01',weeks_total:1}));
 check(await coach.db.from('programs').insert(entries.map(data=>({user_id:actor.user.id,data}))));await login(page,actor);await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('.prog-actief')).toHaveCount(4);await expect(page.getByText('Altijd concept',{exact:true})).toHaveCount(0);await expect(page.locator('#inhoud')).not.toContainText('Week');
 await page.getByRole('link',{name:/Altijd afgerond/}).click();await page.locator('.volgende-training .knop').click();await expect(page.locator('[data-exercise-index="0"]')).toBeVisible();await expect(page.locator('#subtitel')).not.toContainText('Week');
});

test('food search shows plain staples first, dry and cooked side by side, and home meals',async({page})=>{
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 const zoek=page.getByLabel('Voedingsmiddel of recept zoeken'),namen=page.locator('#zoek-resultaten .zoek-naam');
 await zoek.fill('rijst');await expect(namen.nth(0)).toHaveText('Witte rijst, gekookt');await expect(namen.nth(1)).toHaveText('Witte rijst, droog gewogen');
 await zoek.fill('spaghetti');await expect(namen.filter({hasText:/^Spaghetti bolognese/})).not.toHaveCount(0);
 await zoek.fill('ham');await expect(namen.first()).toHaveText('Beenhem (vleeswaren, schel)');
 await zoek.fill('rijst droog');await expect(namen.first()).toHaveText('Witte rijst, droog gewogen');await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/voeding-zoeken-rijst-droog.png'});
 await page.locator('#zoek-resultaten .eten-naam').first().click();await expect(page.locator('#portie-kcal')).toHaveText(/266 kcal/);
});

test('client and coach pages fit narrow screens and inputs retain a 16px minimum',async({page})=>{
 test.setTimeout(60000);await login(page,client);
 for(const width of [320,390,430]){
  await page.setViewportSize({width,height:844});
  for(const route of ['/app/','/app/voeding.html','/app/programma.html','/app/daglog.html','/app/meer.html']){
   await page.goto(origin+route);await expect(page.locator('.mdk-main')).toBeVisible();await noOverflow(page);
   expect(await page.locator('input:not([type=hidden]):not([type=range]):not([type=radio]):not([type=checkbox]),select,textarea').evaluateAll(xs=>xs.every(x=>parseFloat(getComputedStyle(x).fontSize)>=16))).toBe(true);
  }
  await page.goto(origin+'/app/voeding.html');await openZoeken(page);await page.getByLabel('Voedingsmiddel of recept zoeken').fill('banaan');await noOverflow(page);expect(await page.evaluate(()=>visualViewport.scale)).toBe(1);await page.getByRole('dialog').getByRole('button',{name:'Sluiten',exact:true}).click();
 }
 const ctx=await page.context().browser().newContext({viewport:{width:320,height:844},isMobile:true,hasTouch:true});const cp=await ctx.newPage();try{
  await login(cp,coach);await cp.goto(origin+'/coach/programmas.html');await cp.locator('#client-select').selectOption(client.user.id);await cp.getByRole('button',{name:'Nieuw programma',exact:true}).click();await cp.getByLabel('Naam',{exact:true}).fill('Mobiele invoer');await noOverflow(cp);expect(await cp.getByLabel('Naam',{exact:true}).evaluate(x=>parseFloat(getComputedStyle(x).fontSize))).toBeGreaterThanOrEqual(16);await expect(cp.locator('[name=weeks_total]')).toHaveCount(0);
 }finally{await ctx.close();}
});

// 27/11/2026: de maaltijdfoto op de pagina Voeding leest ook een schermafbeelding van een voedingsapp. De server
// stuurt dan de producten van het scherm terug (hier nagebootst); het blad toont ze en de klant kijkt ze na.
test('een schermafbeelding van een voedingsdagboek op de pagina Voeding: alle producten staan in het blad en gaan in één keer naar de dag',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,recipient);
 const producten=Array.from({length:18},(_,i)=>({name:`Product ${i+1}`,grams:50+i,kcal:100+i,eiwit:5,vet:3,kh:12,vezels:1}));
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{name:'Dagboek van vandaag',items:producten,note:'Uit een schermafbeelding. Eiwit, vet en koolhydraten zijn geschat.',confidence:'medium'}}}));
 const voor=check(await recipient.db.from('nutrition_logs').select('id')).length;
 await page.goto(`${origin}/app/voeding.html`);await page.locator('.maaltijd-plus[data-toevoegen="lunch"]').click();
 const chooser=page.waitForEvent('filechooser');await page.locator('#knop-foto').click();
 await (await chooser).setFiles({name:'dagboek-schermafbeelding.png',mimeType:'image/png',buffer:await sharp({create:{width:390,height:844,channels:3,background:'#101010'}}).png().toBuffer()});
 await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await expect(page.locator('#photo-dialog .eyebrow')).toHaveText('Stap 3 / 3 · 18 items gevonden');
 await expect(page.getByLabel('Gram Product 18',{exact:true})).toHaveValue('67');
 await expect(page.locator('#photo-total')).toHaveText('1.953 kcal');
 await expect(page.locator('.photo-estimate')).toHaveText('Geschatte waarden. Controleer de porties.');
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/voeding-foto-schermafbeelding.png'});
 // Een heel dagboek hoort niet in Mijn maaltijden: de klant vinkt dat hier uit.
 await page.locator('#photo-remember').uncheck();
 await page.getByRole('button',{name:/Toevoegen aan dag/}).click();await expect(page.locator('#photo-dialog')).not.toBeVisible();
 const logs=check(await recipient.db.from('nutrition_logs').select('data').order('id'));expect(logs).toHaveLength(voor+1);
 expect(logs.at(-1).data.items).toHaveLength(18);expect(logs.at(-1).data.maaltijd).toBe('lunch');expect(logs.at(-1).data.items[17]).toMatchObject({name:'Product 18',grams:67,kcal:117,eiwit:5,vet:3,kh:12});
 expect(errors).toEqual([]);
});
