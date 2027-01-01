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
import {createMediaHandler} from '../../lib/server/media-handler.mjs';
import {normalizeMediaImage} from '../../lib/server/media-normalize.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
import sharp from 'sharp';

// UX round 2026-09-11: synthetic local fixtures only; every account is removed afterwards.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
// De kaart van het Dagboek leest en bewaart via de echte serverfunctie.
const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const date=today(),day=ago=>{const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-ago);return d.toISOString().slice(0,10);};
const sample={name:'Rijst met kip',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}]};
let server,origin,coach,client,bare,program;
async function account(name,role='client'){
 const email=`ux-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
async function noOverflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}
// Sinds de opstelling van 31/10 zitten foto, zoeken en beschrijven achter de plus van een maaltijd (acties-modal).
async function openActies(page){await page.locator('.maaltijd-plus').first().click();}
async function openZoeken(page){await openActies(page);await expect(page.locator('#modal-zoek')).toHaveClass(/actief/);}
const png=color=>sharp({create:{width:64,height:64,channels:3,background:color}}).png().toBuffer();
async function capture(page,color){
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{...sample,note:'Testschatting',confidence:'medium'}}}));
 await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#knop-foto')).toBeEnabled();
 await page.locator('#photo-file').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:await png(color)});
 await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible({timeout:20000});
}

test.beforeAll(async()=>{
 coach=await account('Coach','coach');client=await account('Maxime');bare=await account('Leeg');
 for(const actor of [client,bare])check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',actor.user.id));
 check(await admin.from('targets').insert({user_id:client.user.id,set_by:coach.user.id,valid_from:day(7),data:{target_kcal:2000,target_eiwit_g:150,target_kh_g:200,target_vet_g:60}}));
 check(await admin.from('nutrition_logs').insert({user_id:client.user.id,log_date:date,request_id:randomUUID(),data:{datum:date,maaltijd:'lunch',items:[{name:'Testbord',grams:400,kcal:600,eiwit:120,kh:200,vet:72,vezels:8,source:'mdk'}]}}));
 check(await admin.from('daily_logs').insert(Array.from({length:6},(_,i)=>({user_id:client.user.id,log_date:day(i+1),data:{type:'daglog',datum:day(i+1),gewicht:String(80-i*0.3),energie:'7'}}))));
 const exercise=(name,i)=>({exercise_id:`ex_00${i+1}`,exercise_name:name,sets:4,reps_target:'6-8',weight_target_kg:60,rest_seconds:120,rpe_target:8,notes:`${name} voor kracht in de benen en core`});
 program={program_id:randomUUID(),program_name:'Full body',description:'Testschema',status:'actief',start_date:day(3),end_date:'',weeks_total:6,workouts_per_week:1,workouts:[{workout_id:randomUUID(),workout_name:'Dag 1',workout_focus:'Kracht',duration_min:45,rpe_range:'8',exercises:['Back Squat','Bench Press','Row','Hip Thrust'].map(exercise)}]};
 check(await coach.db.from('programs').insert({user_id:client.user.id,data:program}));
 const handler=createMediaHandler({serverClient:admin,userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),normalizeImage:(b,o)=>normalizeMediaImage(b,{...o,sharp})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/media/'))return handler(req,res);
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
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

test('Dagboek opens from the home screen and not from Meer, and a second save updates the same day instead of duplicating',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 await page.goto(`${origin}/app/`);await expect(page.locator('.home-card',{hasText:'Dagboek'})).toHaveAttribute('href','/app/daglog.html');
 await page.goto(`${origin}/app/meer.html`);await expect(page.locator('.meer-rij-naam')).toHaveText(['Van je coach','Hulp','Over jou','Wat het MDK’tje mag zien','Account en gegevens','Privacy','Uitloggen']);
 for(const weg of ['daglog','dagboek','weeklog','metingen'])await expect(page.locator(`main a[href*="${weg}"]`)).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/ux-meer.png',fullPage:true});
 // Het Dagboek opent vanaf het beginscherm (het staat niet meer in Meer).
 await page.goto(`${origin}/app/`);await page.locator('.home-card',{hasText:'Dagboek'}).click();
 await expect(page).toHaveURL(/\/app\/daglog\.html$/);await expect(page.getByRole('heading',{name:'Dagboek'})).toBeVisible();
 await expect(page.locator('#stand')).toHaveAttribute('role','status');
 // Naast de datum staat de weg naar eerdere dagen; de weekreflectie is weg.
 const eerdere=page.locator('.dk-eerder');
 await expect(eerdere).toHaveText('Eerdere dagen');await expect(eerdere).toHaveAttribute('href','/app/dagboek.html');
 // Poll: vlak na het laden kan de meting de stylesheet nog voor zijn.
 await expect.poll(async()=>(await eerdere.boundingBox())?.height??0).toBeGreaterThanOrEqual(44);
 const gewicht=async kg=>{await page.locator('[data-vraag="gewicht"]').click();await page.locator('#blad-gewicht').fill(kg);await page.locator('#dagboek-blad').getByRole('button',{name:'Klaar'}).click();};
 const vandaag=async()=>check(await client.db.from('daily_logs').select('id,data').eq('log_date',date));
 await page.getByRole('button',{name:'Goed'}).click();await gewicht('80');
 await expect.poll(async()=>(await vandaag())[0]?.data,{timeout:10000}).toMatchObject({energie:'8',gewicht:'80'});
 const first=await vandaag();expect(first).toHaveLength(1);
 // Later op de dag iets veranderen verandert dezelfde dag; er komt er geen tweede bij, en wat er stond blijft.
 await page.reload();await expect(page.locator('[data-vraag="gewicht"] .dk-rij-waarde')).toHaveText('80 kg');await gewicht('81');
 await expect.poll(async()=>(await vandaag())[0]?.data.gewicht,{timeout:10000}).toBe('81');
 const second=await vandaag();expect(second).toHaveLength(1);expect(second[0].id).toBe(first[0].id);expect(second[0].data.energie).toBe('8');
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/ux-checkin.png',fullPage:true});expect(errors).toEqual([]);
});

test('nutrition totals colour by real targets: kcal dial plus macro bars, neutral without a target',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 // Opstelling 31/10: één grote kcal-ring met doel/gegeten, daaronder balken per macro.
 await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#kcal-gegeten')).toHaveText('600');
 await expect(page.locator('#kcal-doel')).toHaveText('2.000');
 await expect(page.locator('#kcal-groot')).toHaveText('1.400');await expect(page.locator('#kcal-label')).toHaveText('kcal over');
 await expect(page.locator('#kcal-dial')).toHaveAttribute('data-tone','accent');
 const omtrek=2*Math.PI*52;
 const offset=parseFloat(await page.locator('#kcal-vul').evaluate(x=>x.style.strokeDashoffset));
 expect(offset).toBeGreaterThan(0);expect(offset).toBeLessThan(omtrek);
 // Vezels hebben geen doel in de seed: de balk blijft neutraal en toont alleen de gram.
 const balken={eiwit:['120 van 150 g','accent','80%'],kh:['200 van 200 g','accent','100%'],vet:['72 van 60 g','over','100%'],vezels:['8 g','neutral','0%']};
 for(const [key,[tekst,tone,breedte]] of Object.entries(balken)){
  await expect(page.locator(`#bt-${key}`)).toHaveText(tekst);
  await expect(page.locator(`#balk-${key}`)).toHaveAttribute('data-tone',tone);
  expect(await page.locator(`#bv-${key}`).evaluate(x=>x.style.width)).toBe(breedte);
 }
 await expect(page.locator('#balk-eiwit')).toHaveAttribute('aria-label','Eiwit: 120 gram van 150 gram');
 await expect(page.locator('#balk-vezels')).toHaveAttribute('aria-label','Vezels: 8 gram, geen doel ingesteld');
 await expect(page.locator('#camera-note')).toHaveCount(0);await expect(page.locator('#ondertitel')).not.toContainText('persoonlijke');
 await page.setViewportSize({width:320,height:844});await noOverflow(page);
 const dial=await page.locator('#kcal-dial').boundingBox();expect(dial.width).toBeGreaterThanOrEqual(80);expect(dial.x+dial.width).toBeLessThanOrEqual(320);
 await page.locator('#totalen').screenshot({path:'.local/ui-proof/ux-rings-320.png'});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.local/ui-proof/ux-voeding.png',fullPage:false});
 await page.context().clearCookies();await login(page,bare);await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#ondertitel')).toContainText('Nog geen voedingsdoelen',{timeout:15000});
 await expect(page.locator('#kcal-dial')).toHaveAttribute('data-tone','neutral');await expect(page.locator('#kcal-doel')).toHaveCount(0);await expect(page.locator('#kcal-groot')).toHaveText('0');await expect(page.locator('#kcal-label')).toHaveText('kcal gegeten');
 for(const key of ['eiwit','kh','vet','vezels']){await expect(page.locator(`#balk-${key}`)).toHaveAttribute('data-tone','neutral');await expect(page.locator(`#bt-${key}`)).toHaveText('0 g');}
 expect(errors).toEqual([]);
});

test('unsaved photo can be deleted from the preview without adding anything to the day',async({page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,bare);
 await capture(page,'#c8aa67');
 await page.getByRole('button',{name:'Foto verwijderen',exact:true}).click();
 await expect(page.locator('#photo-delete-title')).toContainText('Er is nog geen maaltijd opgeslagen');
 await page.getByRole('button',{name:'Behouden',exact:true}).click();await expect(page.locator('#photo-delete-title')).toHaveCount(0);await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await page.getByRole('button',{name:'Foto verwijderen',exact:true}).click();await page.screenshot({path:'.local/ui-proof/ux-photo-delete-confirm.png'});
 await page.getByRole('button',{name:'Ja, foto verwijderen',exact:true}).click();
 await expect(page.locator('#photo-dialog')).not.toBeVisible();await expect(page.locator('#terugzet-pagina')).toContainText('Foto verwijderd');
 await expect(page.locator('#knop-foto')).toBeEnabled();await expect(page.locator('#knop-foto')).toHaveText('Foto');await expect(page.locator('#knop-foto .photo-badge')).toHaveCount(0);
 expect(check(await bare.db.from('nutrition_logs').select('id'))).toHaveLength(0);
 const assets=check(await admin.from('media_assets').select('state,deletion_kind,nutrition_log_id').eq('owner_id',bare.user.id));expect(assets).toHaveLength(1);expect(assets[0].state).toBe('deleted');expect(assets[0].nutrition_log_id).toBeNull();
 await page.reload();await expect(page.locator('#knop-foto .photo-badge')).toHaveCount(0);await expect(page.locator('#kcal-groot')).toHaveText('0');expect(errors).toEqual([]);
});

test('a closed sheet keeps the photo on the camera button as Foto (1); reopening continues without a second recognition',async({page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,bare);
 let recognitions=0;page.on('request',request=>{if(request.url().includes('/api/v2/ai/meal'))recognitions++;});
 await capture(page,'#dd939e');
 const remove=page.getByRole('button',{name:'Foto verwijderen',exact:true}),retake=page.getByRole('button',{name:'Andere foto kiezen',exact:true});
 await expect(remove).toBeVisible();await expect(retake).toBeVisible();
 const removeBox=await remove.boundingBox(),firstIngredient=await page.locator('.photo-ingredient').first().boundingBox();
 expect(removeBox.y+removeBox.height).toBeLessThanOrEqual(firstIngredient.y);expect(removeBox.height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:'.local/ui-proof/ux-photo-actions.png'});
 await page.locator('#photo-dialog [data-close]').click();await expect(page.locator('#photo-dialog')).not.toBeVisible();
 await expect(page.locator('#knop-foto')).toBeEnabled();await expect(page.locator('#knop-foto .photo-badge')).toHaveText('1');await expect(page.locator('#knop-foto')).toContainText('Foto');
 await expect(page.locator('#knop-foto')).toHaveAttribute('aria-label','Foto (1), onafgewerkte foto');await expect(page.locator('#terugzet-pagina')).not.toContainText('Foto (1)');
 // De knop, de badge en de hint staan sinds 31/10 in de acties-modal achter de plus;
 // op de pagina zelf is er geen zichtbare indicator meer en kan de focus niet naar de knop terug.
 await openActies(page);
 await expect(page.locator('.photo-recovery')).toBeHidden();await expect(page.locator('.photo-pending-hint')).toBeVisible();await expect(page.locator('.photo-pending-hint')).toContainText('Foto (1)');
 await page.setViewportSize({width:320,height:844});await page.locator('#knop-foto').click();await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();await noOverflow(page);
 // Het fotoblad komt als stap van rechts binnen: pas meten als het stilstaat.
 await page.locator('#photo-dialog').evaluate(d=>Promise.all(d.getAnimations().map(a=>a.finished)));
 const narrow=await page.locator('.photo-action').evaluateAll(nodes=>nodes.map(node=>{const {height,right}=node.getBoundingClientRect();return {height,right};}));expect(narrow).toHaveLength(2);expect(narrow.every(box=>box.height>=44&&box.height<=60&&box.right<=320)).toBe(true);
 await page.locator('#photo-dialog [data-close]').click();await page.setViewportSize({width:390,height:844});await openActies(page);await expect(page.locator('.photo-pending-hint')).toBeVisible();
 await page.locator('.acties').screenshot({path:'.local/ui-proof/ux-photo-badge.png'});
 await page.reload();await expect(page.locator('#knop-foto .photo-badge')).toHaveText('1');await expect(page.locator('#knop-foto')).toBeEnabled();await openActies(page);await expect(page.locator('.photo-pending-hint')).toBeVisible();
 await page.locator('#knop-foto').click();await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();expect(recognitions).toBe(1);
 await expect(page.locator('#photo-dialog .photo-ingredient')).toHaveCount(2);
 await page.getByRole('button',{name:'Foto verwijderen',exact:true}).click();await page.getByRole('button',{name:'Ja, foto verwijderen',exact:true}).click();
 await expect(page.locator('#photo-dialog')).not.toBeVisible();await expect(page.locator('#knop-foto')).toHaveText('Foto');await expect(page.locator('#knop-foto .photo-badge')).toHaveCount(0);
 expect(check(await bare.db.from('nutrition_logs').select('id'))).toHaveLength(0);expect(recognitions).toBe(1);expect(errors).toEqual([]);
});

test('closing the sheet while recognising keeps the button usable and shows the hint once processing finishes',async({page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,bare);
 let releaseAi;const gate=new Promise(resolve=>releaseAi=resolve);
 await page.route('**/api/v2/ai/meal',async route=>{await gate;await route.fulfill({json:{ok:true,data:{...sample,note:'Testschatting',confidence:'medium'}}});});
 await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#knop-foto')).toBeEnabled();
 await page.locator('#photo-file').setInputFiles({name:'busy.png',mimeType:'image/png',buffer:await png('#87bff1')});
 await expect(page.getByRole('heading',{name:'Herkennen…'})).toBeVisible({timeout:20000});
 await expect(page.locator('#photo-dialog .photo-action--delete')).toHaveCount(0);
 await page.locator('#photo-dialog [data-close]').click();await expect(page.locator('#photo-dialog')).not.toBeVisible();
 await expect(page.locator('#knop-foto')).toBeEnabled();await expect(page.locator('#knop-foto')).toHaveAttribute('aria-busy','true');
 await expect(page.locator('.photo-pending-hint')).toBeHidden();
 await openActies(page);await page.locator('#knop-foto').click();await expect(page.getByRole('heading',{name:'Herkennen…'})).toBeVisible();await page.locator('#photo-dialog [data-close]').click();
 releaseAi();
 await expect(page.locator('#knop-foto .photo-badge')).toHaveText('1');await expect(page.locator('#knop-foto')).toHaveAttribute('aria-busy','false');await openActies(page);await expect(page.locator('.photo-pending-hint')).toBeVisible();
 await page.locator('#knop-foto').click();await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await page.getByRole('button',{name:'Foto verwijderen',exact:true}).click();await page.getByRole('button',{name:'Ja, foto verwijderen',exact:true}).click();await expect(page.locator('#knop-foto')).toHaveText('Foto');
 expect(errors).toEqual([]);
});

test('an unreadable browser draft keeps the camera button disabled with the recovery message',async({page})=>{
 await login(page,bare);
 await page.addInitScript(userId=>localStorage.setItem(`mdk2-photo-${userId}-draft`,JSON.stringify({version:0,userId,form:null})),bare.user.id);
 await page.goto(`${origin}/app/voeding.html`);
 // De herstelmelding staat in de acties-modal, bij de uitgeschakelde fotoknop.
 await openActies(page);
 await expect(page.locator('.photo-recovery')).toBeVisible();await expect(page.locator('.photo-recovery')).toContainText('kan niet worden hersteld');
 await expect(page.locator('#knop-foto')).toBeDisabled();await expect(page.locator('#knop-foto')).toHaveText('Foto');
 // Zoeken kan gewoon door: het blad met het zoekveld staat al open.
 await expect(page.getByLabel('Voedingsmiddel of recept zoeken')).toBeEditable();await page.getByRole('dialog').getByRole('button',{name:'Sluiten',exact:true}).click();
 await expect(page.locator('#knop-foto')).toBeDisabled();
});

test('the foto page shows the same badge and hint after closing the sheet',async({page})=>{
 test.setTimeout(60000);await login(page,bare);
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{...sample,note:'Testschatting',confidence:'medium'}}}));
 await page.goto(`${origin}/app/foto.html`);await expect(page.locator('#take-photo')).toBeEnabled();
 await page.locator('#photo-file').setInputFiles({name:'page.png',mimeType:'image/png',buffer:await png('#dd939e')});
 await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible({timeout:20000});
 await page.locator('#photo-dialog [data-close]').click();
 await expect(page.locator('#take-photo .photo-badge')).toHaveText('1');await expect(page.locator('#take-photo')).toHaveText(/Foto/);await expect(page.locator('.photo-pending-hint')).toBeVisible();await noOverflow(page);
 await page.locator('#take-photo').click();await expect(page.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await page.getByRole('button',{name:'Foto verwijderen',exact:true}).click();await page.getByRole('button',{name:'Ja, foto verwijderen',exact:true}).click();await expect(page.locator('#take-photo')).toHaveText('Foto toevoegen');await expect(page.locator('.photo-pending-hint')).toBeHidden();
});

test('saved meal photo offers an explicit whole-meal deletion that updates the day totals',async({page})=>{
 test.setTimeout(90000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,bare);
 await capture(page,'#87c9ad');await page.getByRole('button',{name:/Toevoegen aan dag/}).click();
 await expect(page.locator('#photo-dialog')).not.toBeVisible();await expect(page.locator('#terugzet-pagina')).toContainText('opgeslagen');await expect(page.locator('#kcal-groot')).toHaveText('385');
 const saved=check(await bare.db.from('nutrition_logs').select('id,data'));expect(saved).toHaveLength(1);
 // De maaltijdkaarten klappen sinds 31/10 dicht: eerst de kaart met items openen.
 await page.locator('.maaltijd-kaart details summary').first().click();
 await page.locator('a',{hasText:'Foto bekijken'}).first().click();await expect(page).toHaveURL(/foto\.html\?log=/);
 await expect(page.locator('#saved-meal-delete-confirm')).toBeHidden();await page.getByRole('button',{name:'Maaltijd en foto verwijderen',exact:true}).click();
 await expect(page.locator('#saved-meal-delete-title')).toContainText('Hele maaltijd verwijderen?');await expect(page.locator('#saved-meal-delete-title')).toContainText('385 kcal, 2 items');
 await expect(page.locator('#saved-meal-delete-confirm')).toContainText('Alleen de foto verwijderen en de voedingswaarden behouden kan niet');
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/ux-saved-photo-delete.png',fullPage:true});
 await page.getByRole('button',{name:'Annuleren',exact:true}).click();await expect(page.locator('#saved-meal-delete-confirm')).toBeHidden();
 await page.getByRole('button',{name:'Maaltijd en foto verwijderen',exact:true}).click();await page.getByRole('button',{name:'Ja, maaltijd en foto verwijderen',exact:true}).click();
 await expect(page).toHaveURL(/voeding\.html\?maaltijd=verwijderd$/,{timeout:30000});await expect(page.locator('#terugzet-pagina')).toContainText('Maaltijd en foto verwijderd');await expect(page.locator('#kcal-groot')).toHaveText('0');
 expect(check(await bare.db.from('nutrition_logs').select('id'))).toHaveLength(0);
 const tombstone=check(await admin.from('media_assets').select('state,deletion_kind,deleted_nutrition_log_id').eq('owner_id',bare.user.id).eq('deletion_kind','meal'));expect(tombstone).toHaveLength(1);expect(tombstone[0].state).toBe('deleted');expect(String(tombstone[0].deleted_nutrition_log_id)).toBe(String(saved[0].id));
 await page.reload();await expect(page.locator('#kcal-groot')).toHaveText('0');expect(errors).toEqual([]);
});

test('exercise sheet keeps the first set in view with the explanation behind one button, and sets can be added',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 await page.goto(`${origin}/app/workout.html?program=${program.program_id}&workout=${program.workouts[0].workout_id}`);
 await page.locator('[data-exercise-index="0"]').click();
 await expect(page.locator('#modal-oefening h2')).toContainText('Bench Press (Barbell)');
 const modal=page.locator('#modal-oefening .modal');
 expect(await modal.evaluate(node=>node.scrollTop)).toBe(0);
 // Vinkjes zijn weg (keuze Max 30/10): een set telt zodra reps en kg ingevuld zijn.
 for(const label of ['Set 1 herhalingen','Set 1 gewicht in kilogram','Set 1 hoe zwaar']){
  const box=await page.getByLabel(label,{exact:true}).boundingBox();expect(box,label).not.toBeNull();expect(box.y+box.height,`${label} inside viewport`).toBeLessThanOrEqual(844);expect(box.y).toBeGreaterThanOrEqual(0);
 }
 // Sinds 23/12/2026 staan onder de naam de spieren; het doel staat in de lijst van de training.
 await expect(page.locator('#modal-oefening .oefenblad-spieren')).toHaveText('Borst, triceps, schouders');await expect(page.locator('#modal-oefening')).not.toContainText(/rust|sets van/i);
 await expect(page.locator('#modal-oefening .oefenblad-tip')).toContainText('kracht in de benen');
 await expect(page.locator('#modal-oefening .oefenblad-nog-niet')).toHaveText('Nog geen vorige keer.');
 // De uitleg (video, spieren, stappen) zit achter één knop bovenaan; wisselen staat klein onderaan (22/12/2026).
 await expect(page.locator('#knop-oefenbeeld')).toBeVisible();await expect(page.locator('#knop-oefenbeeld')).toContainText('Uitleg');
 // Onder dat woord speelt de korte video vanzelf, in een lus en zonder geluid, met haar eerste beeld als poster.
 const video=page.locator('#knop-oefenbeeld video');await expect.poll(()=>video.evaluate(v=>!v.paused&&v.currentTime>0),{timeout:10000}).toBe(true);
 expect(await video.evaluate(v=>[v.muted,v.loop,v.playsInline,new URL(v.currentSrc).pathname,new URL(v.poster).pathname])).toEqual([true,true,true,'/data/exercise-video/mdk-wg-bench-press.mp4','/data/oefening-beeld/mdk-wg-bench-press.jpg']);
 const vak=await page.locator('#knop-oefenbeeld').boundingBox();expect(Math.round(vak.width)).toBe(118);
 await expect(page.locator('#knop-wissel')).toHaveText('Wissel oefening');
 expect(await page.locator('#modal-oefening button').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).every(node=>node.getBoundingClientRect().height>=44))).toBe(true);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/ux-exercise-sheet.png'});
 // Een set erbij, en hem ook weer weg kunnen halen. Aan de vier sets van de coach mag niet geraakt worden.
 await expect(page.getByLabel('Set 5 herhalingen',{exact:true})).toHaveCount(0);
 await page.locator('#knop-set-erbij').click();
 await expect(page.getByLabel('Set 5 herhalingen',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Set 5 weghalen',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Set 4 weghalen',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Set 5 weghalen',exact:true}).click();
 await expect(page.getByLabel('Set 5 herhalingen',{exact:true})).toHaveCount(0);
 // Zonder vorige keer is er ook geen kalenderknop: er valt nog niets te tonen (22/12/2026).
 await expect(page.locator('#knop-historiek')).toHaveCount(0);await expect(page.locator('#knop-zelfde')).toHaveCount(0);
 // De uitleg opent boven op het blad; daarna staat het blad er weer.
 await page.locator('#knop-oefenbeeld').click();
 await expect(page.locator('#modal-oefenbeeld .titel')).toContainText('Bench Press (Barbell)');
 // Een telefoon rechtop krijgt de hoge uitlegvideo, een breed scherm de brede; kantelen wisselt mee (wens Max 26/12/2026).
 const uitleg=page.locator('#modal-oefenbeeld video.oefenvideo--uitleg'),telefoon=page.viewportSize();
 const stand=()=>uitleg.evaluate(v=>{const r=v.getBoundingClientRect();return [new URL(v.src).pathname.split('/').at(-2),v.videoHeight>v.videoWidth,r.height>r.width,r.top>=0&&r.bottom<=innerHeight];});
 await expect.poll(stand,{timeout:10000}).toEqual(['uitleg-hoog',true,true,true]);
 await page.setViewportSize({width:1280,height:800});await expect.poll(stand,{timeout:10000}).toEqual(['uitleg',false,false,true]);expect((await uitleg.boundingBox()).width).toBeGreaterThan(700);
 await page.setViewportSize(telefoon);await expect.poll(stand,{timeout:10000}).toEqual(['uitleg-hoog',true,true,true]);
 await page.locator('#modal-oefenbeeld [data-sluit]').click();
 await expect(page.locator('#modal-oefening .modal')).toHaveAttribute('aria-modal','true');
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('60');
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();await expect(page.locator('[data-exercise-index="0"] .stand')).toHaveText('1 van 4');
 expect(errors).toEqual([]);
});

test('the buttons of an exercise stay at the bottom of the sheet while the sets scroll behind them',async({page})=>{
 // Wens van Max (23/12/2026): de gele knop en de rij eronder blijven beneden, de rest begint bovenaan.
 test.setTimeout(45000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});
 await page.addInitScript(()=>{let toetsen=0,schuift=0;const vv=new EventTarget();Object.defineProperties(vv,{width:{get:()=>innerWidth},height:{get:()=>innerHeight-toetsen},offsetTop:{get:()=>schuift},offsetLeft:{get:()=>0},scale:{get:()=>1}});Object.defineProperty(window,'visualViewport',{configurable:true,value:vv});window.toetsenbord=(hoogte,op=0)=>{toetsen=hoogte;schuift=op;vv.dispatchEvent(new Event('resize'));};});
 await login(page,client);await page.goto(`${origin}/app/workout.html?program=${program.program_id}&workout=${program.workouts[0].workout_id}`);
 await page.locator('[data-exercise-index="0"]').click();await expect(page.locator('#modal-oefening h2')).toContainText('Bench Press (Barbell)');
 const modal=page.locator('#modal-oefening .modal');
 const plaats=()=>page.evaluate(async()=>{await Promise.all(document.querySelector('#modal-oefening').getAnimations({subtree:true}).filter(x=>x.effect.getComputedTiming().iterations!==Infinity).map(x=>x.finished));const vak=keuze=>{const x=document.querySelector(keuze).getBoundingClientRect();return {boven:Math.round(x.top),onder:Math.round(x.bottom)};};return {blad:vak('#modal-oefening .modal'),knoppen:vak('.oefenblad-onderaan'),laatste:vak('#set-lijst .set-rij:last-child'),kop:vak('.oefenblad-kop')};});
 const begin=await plaats();expect(begin.knoppen.onder).toBe(begin.blad.onder);expect(begin.kop.boven-begin.blad.boven).toBeLessThan(60);
 // Een set erbij komt er net boven, ook als er meer sets zijn dan er op het scherm passen.
 for(let keer=0;keer<5;keer++)await page.locator('#knop-set-erbij').click();
 const vol=await plaats();expect(vol.knoppen).toEqual(begin.knoppen);expect(vol.laatste.onder).toBeLessThanOrEqual(vol.knoppen.boven);expect(vol.kop.boven).toBeLessThan(vol.blad.boven);
 // Terug naar boven: de knoppen verroeren niet, de onderste set zit erachter.
 await modal.evaluate(node=>{node.scrollTop=0;});
 const boven=await plaats();expect(boven.knoppen).toEqual(begin.knoppen);expect(boven.laatste.onder).toBeGreaterThan(boven.knoppen.boven);
 // Terwijl je typt, staan ze onder de sets: het vak waarin je typt is helemaal te zien boven het toetsenbord.
 await page.getByLabel('Set 9 herhalingen',{exact:true}).focus();await page.evaluate(()=>window.toetsenbord(330));
 const typt=await plaats(),vak=await page.getByLabel('Set 9 herhalingen',{exact:true}).boundingBox();
 expect(typt.blad.onder).toBeLessThanOrEqual(await page.evaluate(()=>innerHeight)-330);expect(vak.y+vak.height).toBeLessThanOrEqual(typt.blad.onder);expect(vak.y).toBeGreaterThanOrEqual(typt.blad.boven);expect(typt.knoppen.boven).toBeGreaterThanOrEqual(typt.laatste.onder);
 // iOS schuift het zichtbare deel soms helemaal op tot onderaan: ook dan staat er niets vast over de sets.
 await page.evaluate(()=>window.toetsenbord(330,330));expect((await plaats()).blad).toEqual(begin.blad);expect(await page.locator('.oefenblad-onderaan').evaluate(x=>getComputedStyle(x).position)).toBe('relative');
 await page.evaluate(()=>window.toetsenbord(0));expect((await plaats()).knoppen).toEqual(begin.knoppen);
 // Naar de volgende oefening: enkel de inhoud schuift.
 await page.locator('#knop-volgende').click();await expect(page.locator('#modal-oefening h2')).not.toContainText('Bench Press (Barbell)');
 expect((await plaats()).knoppen).toEqual(begin.knoppen);await noOverflow(page);expect(errors).toEqual([]);
});

test('coach cards show a clickable 14-day weight chart that opens the client progress tab',async({browser,page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block'});const desktop=await context.newPage();
 try{
  await login(desktop,coach);await desktop.goto(`${origin}/coach/`);await expect(desktop.locator('.roster-client')).toHaveCount(2,{timeout:20000});
  const withWeight=desktop.locator(`.roster-client[data-client-id="${client.user.id}"] .roster-mini-chart`),without=desktop.locator(`.roster-client[data-client-id="${bare.user.id}"] .roster-mini-chart`);
  await expect(withWeight).toHaveAttribute('data-mini-chart','weight');await expect(withWeight.locator('svg circle')).toHaveCount(7);await expect(withWeight).toContainText('81 kg · +2,5 kg');
  await expect(without).toHaveAttribute('data-mini-chart','empty');await expect(without).toContainText('Geen gewicht in deze 14 dagen');await expect(without.locator('svg')).toHaveCount(0);
  await expect(desktop.locator('#roster-density-note')).toHaveText('Schaalt het hele kaartje.');
  await desktop.locator(`.roster-client[data-client-id="${client.user.id}"]`).screenshot({path:'.local/ui-proof/ux-coach-card.png'});
  await desktop.locator('#roster-view-list').click();await expect(withWeight).toBeHidden();await desktop.locator('#roster-view-grid').click();await expect(withWeight).toBeVisible();
  await withWeight.click();await expect(desktop).toHaveURL(new RegExp(`klant\\.html\\?id=${client.user.id}#progress$`));
  await expect(desktop.locator('#client-progress')).toBeVisible({timeout:20000});await expect(desktop.locator('#client-weight-chart')).toBeVisible();
 }finally{await context.close();}
 await login(page,coach);await page.setViewportSize({width:320,height:844});await page.goto(`${origin}/coach/`);await expect(page.locator('.roster-client')).toHaveCount(2,{timeout:20000});
 // Op een gsm is een klant sinds 22/12/2026 één regel, zonder grafiekje; het verloop staat onder Meer, Progressie.
 await noOverflow(page);await expect(page.locator('.roster-mini-chart')).toHaveCount(0);await page.screenshot({path:'.local/ui-proof/ux-coach-mobile.png',fullPage:true});
 await page.locator(`.roster-client[data-client-id="${client.user.id}"] a`).first().click();
 await page.getByRole('tab',{name:'Meer'}).click();await page.getByRole('link',{name:'Progressie',exact:true}).click();
 await expect(page.locator('#client-weight-chart svg')).toBeVisible();await noOverflow(page);
 expect(errors).toEqual([]);
});

test('a client can add their own meal from the search sheet and it stays in their library',async({page})=>{
 const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 await page.goto(`${origin}/app/voeding.html`);
 await openZoeken(page);
 // De knop staat onder de zoekresultaten, ook als er niets gevonden is. Voor er iets getypt is, gaat het via Mijn
 // maaltijden (23/12/2026).
 const plus=page.getByRole('button',{name:'Zelf een maaltijd invoeren',exact:true});
 await expect(plus).toBeHidden();await page.locator('#zoek-invoer').fill('lasagne van mama');await expect(plus).toBeVisible();
 expect(await plus.evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 await plus.click();
 // Zonder naam gebeurt er niets, en het venster blijft open met uitleg.
 await page.locator('#eigen-bewaar').click();
 await expect(page.locator('#eigen-melding')).toContainText('naam');
 await expect(page.locator('#modal-eigen')).toHaveClass(/actief/);
 // Een onzinnige portie wordt ook tegengehouden.
 await page.locator('#eigen-naam').fill('Lasagne van mama');
 await page.locator('#eigen-gram').fill('0');await page.locator('#eigen-kcal').fill('520');
 await page.locator('#eigen-eiwit').fill('28');await page.locator('#eigen-kh').fill('45');await page.locator('#eigen-vet').fill('24');
 // WebKit laat een fill in een getalveld soms vallen (ook bij een 0); vul opnieuw
 // tot de waarde er echt staat, anders klaagt de app over een leeg veld in plaats van de portie.
 for(const [veld,waarde] of [['gram','0'],['kcal','520'],['eiwit','28'],['kh','45'],['vet','24']]){
  const invoer=page.locator(`#eigen-${veld}`);
  await expect.poll(async()=>{if(await invoer.inputValue()!==waarde)await invoer.fill(waarde);return invoer.inputValue();}).toBe(waarde);
 }
 await page.locator('#eigen-bewaar').click();
 await expect(page.locator('#eigen-melding')).toContainText('groter zijn dan 0');
 // Met een geldige portie belandt hij in de eigen bibliotheek, en alleen daar.
 await page.locator('#eigen-gram').fill('350');
 // De foutmelding hoort te verdwijnen zodra het veld gecorrigeerd is.
 await expect(page.locator('#eigen-melding')).toBeEmpty();
 await page.screenshot({path:'.local/ui-proof/eigen-maaltijd.png'});
 expect(await page.locator('#modal-eigen input').evaluateAll(nodes=>nodes.every(node=>parseFloat(getComputedStyle(node).fontSize)>=16))).toBe(true);
 await page.locator('#eigen-bewaar').click();
 await expect(page.locator('.terugzet')).toContainText('Mijn maaltijden');
 // Tellen kan niet: andere tests in dit bestand bewaren ook maaltijden voor deze klant.
 const mijne=async()=>check(await client.db.from('personal_meals').select('data')).filter(row=>row.data?.name==='Lasagne van mama');
 await expect.poll(async()=>(await mijne()).length).toBe(1);
 const bewaard=(await mijne())[0].data;
 expect(bewaard.items).toHaveLength(1);
 // Vezels bleven leeg; die horen als 0 bewaard te zijn, anders kan de maaltijd later niet gelogd worden.
 expect(bewaard.items[0]).toMatchObject({name:'Lasagne van mama',grams:350,kcal:520,eiwit:28,kh:45,vet:24,vezels:0});
 // De tweede knop bewaart én opent meteen het portievenster, zodat je hem kunt loggen.
 await openZoeken(page);await page.locator('#knop-maaltijden').click();
 await page.getByRole('button',{name:'Zelf een maaltijd invoeren',exact:true}).click();
 // Het blad zet de cursor zelf in het naamveld zodra het open is; wie sneller typt dan dat, belandt daar. En WebKit laat
 // ook hier een fill in een getalveld soms vallen: vul tot de waarde er staat.
 await expect(page.locator('#eigen-naam')).toBeFocused();
 for(const [veld,waarde] of [['naam','Eiwitshake thuis'],['gram','300'],['kcal','180'],['eiwit','30'],['kh','8'],['vet','3']]){
  const invoer=page.locator(`#eigen-${veld}`);
  await expect.poll(async()=>{if(await invoer.inputValue()!==waarde)await invoer.fill(waarde);return invoer.inputValue();}).toBe(waarde);
 }
 await page.locator('#eigen-bewaar-log').click();
 await expect(page.locator('#modal-portie')).toHaveClass(/actief/);
 await expect(page.locator('#portie-inhoud')).toContainText('Eiwitshake thuis');
 // De portie ligt als stap op de eigen maaltijd; het kruisje sluit het hele blad.
 await expect(page.locator('#modal-portie .blad-terug')).toHaveText('Eigen maaltijd');
 await page.locator('#modal-portie [data-sluit]').click();await expect(page.locator('.modal-achter.actief')).toHaveCount(0);
 // Hij staat op de pagina Mijn maaltijden.
 await page.goto(`${origin}/app/maaltijden.html`);
 await expect(page.locator('#meal-library')).toContainText('Lasagne van mama');
 // Onder Porties staat een schuif die het getalveld en de uitkomst meestuurt.
 await page.locator('.meal-library-card',{hasText:'Lasagne van mama'}).getByRole('button',{name:'Toevoegen aan dag: Lasagne van mama',exact:true}).click();
 const portie=page.locator('#reuse-porties'),aantal=page.locator('#reuse-porties-aantal'),kcal=page.locator('#reuse-kcal'),uitkomst=page.locator('#portie-uitkomst');
 const min=portie.locator('[data-stap="-1"]'),meer=portie.locator('[data-stap="1"]');
 await expect(aantal).toHaveText('1 portie');
 for(const knop of [min,meer])expect(await knop.evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 await expect(kcal).toHaveText('520 kcal');
 // Met min en plus, telkens een halve portie (22/12/2026, nr. 27).
 await meer.click();await meer.click();
 await expect(aantal).toHaveText('2 porties');
 await expect(kcal).toHaveText('1.040 kcal');
 await expect(uitkomst).toContainText('56 g eiwit');
 await page.screenshot({path:'.local/ui-proof/porties-keuze.png'});
 await min.click();await min.click();await min.click();
 await expect(aantal).toHaveText('½ portie');
 await expect(kcal).toHaveText('260 kcal');
 await expect(min).toBeDisabled();
 // Wat je kiest, is wat er in de dag belandt.
 await page.locator('#reuse-meal').getByRole('button',{name:'Toevoegen aan dag',exact:true}).click();
 // De bevestiging staat onderaan de pagina, met "Zet terug".
 await expect(page.locator('#terugzet-pagina')).toContainText('Toegevoegd');
 await expect.poll(async()=>{
  const rijen=check(await client.db.from('nutrition_logs').select('data')).filter(r=>r.data?.name==='Lasagne van mama');
  return rijen.length?rijen[0].data.items[0].kcal:null;
 },{timeout:15000}).toBe(260);
 // Een andere klant ziet hem niet.
 await page.context().clearCookies();await login(page,bare);
 await page.goto(`${origin}/app/maaltijden.html`);
 await expect(page.locator('#meal-library')).not.toContainText('Lasagne van mama');
 expect(errors).toEqual([]);
});

// --- voeding beschrijven in woorden ------------------------------------------
async function beschrijfVoeding(page,{antwoord=null,status=200,tel=null}={}){
 await page.route('**/api/v2/ai/meal',route=>{
  if(tel)tel.aanvragen.push(route.request().postDataJSON());
  return status===200
   ? route.fulfill({json:{ok:true,data:antwoord||{...sample,note:'Porties geschat.',confidence:'medium'}}})
   : route.fulfill({status,json:{ok:false,error:{message:'OpenAI is tijdelijk niet beschikbaar. Probeer later opnieuw.',retryable:true}}});
 });
 await login(page,client);await page.goto(`${origin}/app/voeding.html`);
 await openActies(page);
 await expect(page.locator('#knop-beschrijf')).toBeEnabled();
}
test('de knop Beschrijf je voeding opent een paneel dat leesbaar en aantikbaar is op telefoon',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await beschrijfVoeding(page);
 const knop=page.locator('#knop-beschrijf');
 await expect(knop).toHaveText('Beschrijf het');
 const doos=await knop.boundingBox();expect(doos.height,'aantikbaar oppervlak').toBeGreaterThanOrEqual(44);
 // Vier rustige knoppen zonder vlak, in de gewone tekstkleur: geel blijft voor de hoofdknop. De fotoknop staat ernaast.
 const kleuren=await knop.evaluate(el=>{const s=getComputedStyle(el),blad=getComputedStyle(el.closest('.modal'));return {achtergrond:s.backgroundColor,tekst:s.color,gewoon:blad.color};});
 expect(kleuren.achtergrond).toBe('rgba(0, 0, 0, 0)');
 expect(kleuren.tekst).toBe(kleuren.gewoon);
 await expect(page.locator('#knop-foto')).toBeVisible();
 await knop.click();
 await expect(page.getByRole('heading',{name:'Wat heb je gegeten?'})).toBeVisible();
 const veld=page.locator('#meal-text-input');
 await expect(veld).toHaveAttribute('placeholder','2 boterhammen met kaas, een banaan en een koffie met melk.');
 // 16 px voorkomt dat iOS automatisch inzoomt bij het focussen.
 expect(await veld.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 await expect(page.getByRole('button',{name:'Verwerk mijn voeding'})).toBeVisible();
 await noOverflow(page);
});
test('een beschrijving wordt een maaltijd in hetzelfde bevestigingsscherm, met porties die herrekenen',async({page})=>{
 const tel={aanvragen:[]};
 await beschrijfVoeding(page,{tel});
 await page.locator('#knop-beschrijf').click();
 await page.locator('#meal-text-input').fill('150 g rijst met 120 g kip');
 await page.getByRole('button',{name:'Verwerk mijn voeding'}).click();
 await expect(page.getByRole('heading',{name:'Klopt dit?'})).toBeVisible({timeout:20000});
 // De plus van ontbijt (eerste kaart) reist mee als voorselectie van de maaltijd.
 await expect(page.getByRole('radio',{name:'Ontbijt'})).toBeChecked();
 // Dezelfde kaarten als de fotoherkenning: producten, porties, kcal en macro's.
 await expect(page.locator('#meal-text-dialog .photo-ingredient')).toHaveCount(2);
 await expect(page.locator('#meal-text-dialog .photo-ingredient').first()).toContainText('Rijst');
 await expect(page.locator('#meal-text-dialog .photo-ingredient').first()).toContainText('195 kcal');
 await expect(page.locator('#meal-text-total')).toContainText('385 kcal');
 await expect(page.locator('#meal-text-dialog .photo-estimate')).toContainText('schattingen');
 // De tekst ging als invoerdata mee, niet als instructie.
 expect(tel.aanvragen[0].text).toBe('150 g rijst met 120 g kip');
 expect(tel.aanvragen[0].asset_id).toBeUndefined();
 // Portie verdubbelen herrekent de voedingswaarden en het dagtotaal.
 await page.locator('#meal-text-dialog [data-ingredient="0"] input[type=number][data-field=grams]').fill('300');
 await expect(page.locator('#meal-text-dialog [data-ingredient="0"] [data-kcal]')).toContainText('390 kcal');
 await expect(page.locator('#meal-text-total')).toContainText('580 kcal');
 // Cijfer per cijfer typen gaat langs 3 en 30 gram en geeft toch dezelfde waarden, ook de kleine.
 const macros=page.locator('#meal-text-dialog [data-ingredient="0"] [data-macros]'),gram=page.locator('#meal-text-dialog [data-ingredient="0"] input[type=number][data-field=grams]');
 const ineens=await macros.textContent();
 await gram.fill('');await gram.pressSequentially('300');
 await expect(page.locator('#meal-text-dialog [data-ingredient="0"] [data-kcal]')).toContainText('390 kcal');
 expect(await macros.textContent()).toBe(ineens);
 await noOverflow(page);
});
test('toevoegen aan dag slaat een keer op, ook bij dubbelklikken, en werkt de dagtotalen bij',async({page})=>{
 await beschrijfVoeding(page);
 const voor=check(await admin.from('nutrition_logs').select('id').eq('user_id',client.user.id).eq('log_date',date)).length;
 await page.locator('#knop-beschrijf').click();
 await page.locator('#meal-text-input').fill('rijst met kip');
 await page.getByRole('button',{name:'Verwerk mijn voeding'}).click();
 await expect(page.getByRole('heading',{name:'Klopt dit?'})).toBeVisible({timeout:20000});
 // Op het label klikken, niet check(): het radioknopje is een pixel groot en doorzichtig, en
 // WebKit stuurt dan geen change-gebeurtenis. Zonder deze klik bleef de keuze op de standaard
 // staan, en die hangt van het uur af; de test slaagde daardoor alleen 's avonds.
 await page.locator('.photo-meal',{hasText:'Diner'}).click();
 await expect(page.getByRole('radio',{name:'Diner'})).toBeChecked();
 const opslaan=page.locator('#meal-text-save');
 await opslaan.click();await opslaan.click({force:true}).catch(()=>{});
 await expect(page.locator('#meal-text-dialog')).not.toBeVisible({timeout:20000});
 // Zonder sortering bepaalt de database de volgorde, en dan wijst at(-1) in een volle
 // testronde naar een rij van een eerdere test in plaats van naar de zopas bewaarde.
 const rijen=check(await admin.from('nutrition_logs').select('id,data').eq('user_id',client.user.id).eq('log_date',date).order('id',{ascending:true}));
 expect(rijen.length,'geen dubbele registratie').toBe(voor+1);
 const nieuw=rijen.at(-1).data;
 expect(nieuw.maaltijd).toBe('diner');
 expect(nieuw.photoUrl).toBe(null);
 expect(nieuw.bron).toBe('tekst');
 expect(nieuw.items.map(i=>i.name)).toEqual(['Rijst','Kip']);
 // De dag toont de nieuwe maaltijd meteen, zonder herladen.
 await expect(page.locator('#maaltijden')).toContainText('Rijst');
});
test('bij een fout blijft de beschrijving staan en kan de klant opnieuw proberen',async({page})=>{
 await beschrijfVoeding(page,{status:503});
 await page.locator('#knop-beschrijf').click();
 await page.locator('#meal-text-input').fill('twee boterhammen met kaas');
 await page.getByRole('button',{name:'Verwerk mijn voeding'}).click();
 await expect(page.locator('#meal-text-message')).toContainText('tijdelijk niet beschikbaar',{timeout:20000});
 await expect(page.locator('#meal-text-input')).toHaveValue('twee boterhammen met kaas');
 // Opnieuw proberen met een werkende server levert alsnog de maaltijd op.
 await page.unroute('**/api/v2/ai/meal');
 await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{...sample,note:'Porties geschat.',confidence:'medium'}}}));
 await page.getByRole('button',{name:'Verwerk mijn voeding'}).click();
 await expect(page.getByRole('heading',{name:'Klopt dit?'})).toBeVisible({timeout:20000});
});
test('een onduidelijke beschrijving levert een korte vraag op in hetzelfde paneel',async({page})=>{
 await beschrijfVoeding(page,{antwoord:{needsClarification:true,question:'Hoeveel boterhammen waren het, en met wat erop?'}});
 await page.locator('#knop-beschrijf').click();
 await page.locator('#meal-text-input').fill('iets met brood');
 await page.getByRole('button',{name:'Verwerk mijn voeding'}).click();
 await expect(page.locator('.meal-text-question')).toContainText('Hoeveel boterhammen',{timeout:20000});
 // Geen verzonnen maaltijd, en de eigen tekst blijft bewerkbaar staan.
 await expect(page.locator('#meal-text-dialog .photo-ingredient')).toHaveCount(0);
 await expect(page.locator('#meal-text-input')).toHaveValue('iets met brood');
 await expect(page.getByRole('button',{name:'Verwerk mijn voeding'})).toBeVisible();
});
