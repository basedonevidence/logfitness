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

// Kompas end-to-end with synthetic local accounts; AI routes are mocked at the network edge.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
// De kaart van het Dagboek leest en bewaart via de echte serverfunctie.
const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,coach,otherCoach,client,other;
const seedWorkoutId=randomUUID(),seedWorkoutName='Dag 2 Push';
const proposal={program_name:'Kompas start',description:'Startpunt op basis van je intake.',workouts:[{workout_name:'Dag A',workout_focus:'Boven',duration_min:40,exercises:[{exercise_id:'ex_001',sets:3,reps_target:'8–10',rest_seconds:90,rpe_target:7,notes:'Schouderbladen naar achter.'}]},{workout_name:'Dag B',workout_focus:'Onder',duration_min:40,exercises:[{exercise_id:'ex_002',sets:3,reps_target:'10',rest_seconds:60,rpe_target:7,notes:''}]}]};
async function account(name,role='client'){
 const email=`kompas-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session,email};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
async function noOverflow(page){const info=await page.evaluate(()=>({url:location.pathname,width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));expect(info.scrollWidth<=info.width+1,`overflow on ${info.url} at ${info.width}`).toBe(true);}
async function inputsReadable(page){expect(await page.locator('input:not([type=hidden]):not([type=range]):not([type=radio]):not([type=checkbox]),select,textarea').evaluateAll(xs=>xs.every(x=>parseFloat(getComputedStyle(x).fontSize)>=16))).toBe(true);}
test.beforeAll(async()=>{
 coach=await account('Coach','coach');otherCoach=await account('Andere','coach');client=await account('Maxime');other=await account('Bob');
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',client.user.id));
 check(await admin.from('profiles').update({coach_id:otherCoach.user.id}).eq('id',other.user.id));
 check(await admin.from('daily_logs').insert({user_id:client.user.id,log_date:today(),data:{type:'daglog',gewicht:'80',energie:'4',slaap:'6u',notities:'Slecht geslapen door stress, knie deed pijn bij de squats'}}));
 // Gevulde panelen: twee maaltijden vandaag en twee sessies van dezelfde workout, zodat
 // dagtotaal, badges, per maaltijd, laatste sessies en de vergelijker echte inhoud tonen.
 const dagTerug=back=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-back);return d.toISOString().slice(0,10);};
 check(await admin.from('nutrition_logs').insert([
  {user_id:client.user.id,log_date:today(),request_id:randomUUID(),data:{datum:today(),maaltijd:'ontbijt',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10,kh:50,vet:5}]}},
  {user_id:client.user.id,log_date:today(),request_id:randomUUID(),data:{datum:today(),maaltijd:'diner',items:[{name:'Kip met rijst',grams:400,kcal:700,eiwit:60,kh:70,vet:15}]}},
 ]));
 check(await admin.from('workout_logs').insert([
  {user_id:client.user.id,log_date:dagTerug(3),request_id:randomUUID(),data:{datum:dagTerug(3),program_id:'p_seed',workout_id:seedWorkoutId,workout_name:seedWorkoutName,sets:[{exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:1,reps:8,weight_kg:60,rpe:7},{exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:2,reps:6,weight_kg:70,rpe:8}]}},
  {user_id:client.user.id,log_date:dagTerug(1),request_id:randomUUID(),data:{datum:dagTerug(1),program_id:'p_seed',workout_id:seedWorkoutId,workout_name:seedWorkoutName,sets:[{exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:1,reps:8,weight_kg:70,rpe:7},{exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:2,reps:6,weight_kg:80,rpe:9}]}},
 ]));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  let file=url.pathname;if(file.endsWith('/'))file+='index.html';
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts)await a.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('without access the client sees a gate and no Kompas entry points; an unassigned coach cannot open the client Kompas',async({page})=>{
 await login(page,client);await page.goto(`${origin}/app/`);await expect(page.locator('.home-card',{hasText:'Dagboek'})).toBeVisible();await expect(page.locator('.home-card',{hasText:'Kompas'})).toHaveCount(0);
 await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('.kompas-gate')).toContainText('nog niet actief');await expect(page.locator('#new-program')).toHaveCount(0);
 // Geen flits van een Kompas-paneel op de sectiepagina's van een begeleidingsklant.
 for(const route of ['/app/voeding.html','/app/programma.html','/app/daglog.html']){await page.goto(origin+route,{waitUntil:'networkidle'});await expect(page.locator('.mdk-dp')).toHaveCount(0);await expect(page.locator('[data-advice]')).toHaveCount(0);await expect(page.locator('#kompas-schema-bouwen')).toHaveCount(0);}
 const ctx=await page.context().browser().newContext({viewport:{width:390,height:844}});const cp=await ctx.newPage();try{await login(cp,otherCoach);await cp.goto(`${origin}/coach/kompas.html?id=${client.user.id}`);await expect(cp.locator('#kompas-content')).toContainText('niet aan jou toegewezen');await expect(cp.locator('#kompas-enable')).toHaveCount(0);}finally{await ctx.close();}
});

test('assigned coach enables Kompas; the client builds, saves, reopens, edits and can execute an own schema',async({page,browser})=>{
 test.setTimeout(120000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const coachPage=await context.newPage();
 try{
  await login(coachPage,coach);await coachPage.goto(`${origin}/coach/kompas.html?id=${client.user.id}`);
  await expect(coachPage.locator('#kompas-title')).toHaveText('Kompas van Maxime');await expect(coachPage.locator('#kompas-enabled')).toHaveText('Uit');
  coachPage.once('dialog',dialog=>dialog.accept());await coachPage.locator('#kompas-enable').click();
  await expect(coachPage.locator('#kompas-enabled')).toHaveText('Aan');await expect(coachPage.locator('#kompas-disable')).toBeVisible();await expect(coachPage.locator('.kompas-state')).toContainText('Actief');
  const state=check(await admin.from('kompas_access').select('*').eq('user_id',client.user.id).single());expect(state.mode).toBe('kompas');expect(state.grant_status).toBe('active');expect(state.version).toBe(2);
  await coachPage.goto(`${origin}/coach/`);await expect(coachPage.locator(`.roster-client[data-client-id="${client.user.id}"] .roster-kompas`)).toContainText('toegang actief');
  await coachPage.screenshot({path:'.local/ui-proof/kompas-coach-enabled.png',fullPage:false});
 }finally{await context.close();}
 await login(page,client);await page.goto(`${origin}/app/`);await expect(page.locator('.home-card',{hasText:'Kompas'})).toHaveCount(0);await expect(page.locator('.home-card').filter({has:page.locator('strong',{hasText:/^Training$/})})).toHaveAttribute('href','/app/programma.html');
 // De cijfers van een lid staan sinds 22/12/2026 op Progressie; op Training blijft één rij die ernaartoe gaat (nr. 26).
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('.training-leeg')).toHaveText('Je hebt nog geen schema.');await expect(page.locator('[data-panel]')).toHaveCount(0);
 const rij=page.locator('.training-kompas a.training-rij',{hasText:'Mijn training-data'});await expect(rij).toHaveAttribute('href','/app/progressie.html?deel=training&van=training');
 await expect(page.locator('#kompas-schema-bouwen')).toHaveText('Schema bouwen');await expect(page.locator('#kompas-schema-bouwen')).toHaveAttribute('href','/app/kompas.html');
 await rij.click();await expect(page.locator('[data-panel="training"] [data-panel-title]')).toHaveText('Mijn training-data');
 await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('h1')).toHaveText('Schema bouwen');await expect(page.locator('#new-program')).toBeVisible();await expect(page.locator('#kompas')).toContainText('Nog geen eigen schema');
 await page.locator('#new-program').click();
 // Doel is sinds okt '26 optioneel en staat niet meer in de intake; beperkingen zitten achter een uitklapper.
 await page.locator('[name="days_per_week"]').selectOption('2');await page.locator('[name="experience"]').selectOption('beginner');await page.locator('input[name="equipment"][value="dumbbells"]').check();
 await page.locator('.kompas-beperkingen summary').click();await page.locator('[name="limitations"]').fill('gevoelige knie');
 await inputsReadable(page);await noOverflow(page);await page.screenshot({path:'.local/ui-proof/kompas-intake.png',fullPage:true});
 // Op gsm (22/12/2026): eerst de trainingen, dan van één training de oefeningen, en een oefening in een blad.
 const blad=page.locator('dialog.bouw-blad'),klaar=()=>blad.getByRole('button',{name:'Klaar',exact:true}).click(),bewaar=page.locator('[data-balk="bewaar"]'),stand=page.locator('.bouw-balk .bouw-staat');
 await page.locator('#intake-manual').click();await expect(page.locator('[data-training]')).toHaveCount(2);
 await page.locator('[data-extra="0"]').click();await blad.locator('#bouw-program_name').fill('Mijn eerste schema');await klaar();await expect(page.locator('.bouw-titel')).toHaveText('Mijn eerste schema');
 await page.locator('[data-training="0"]').click();await page.locator('[data-doe="erbij"]').click();await expect(page.locator('#exercise-library')).toBeVisible();await page.locator('#library-search').fill('bench press');await page.locator('[data-library-id="ex_001"]').click();
 await blad.locator('#bouw-sets').fill('4');await blad.locator('#bouw-reps_target').fill('6-8');await inputsReadable(page);await klaar();
 await expect(page.locator('[data-oefening]')).toHaveCount(1);await expect(page.locator('[data-oefening="0"] small')).toHaveText('4 sets van 6 tot 8');
 // De tweede training is nog leeg: bewaren brengt je ernaartoe en zegt wat er ontbreekt.
 await bewaar.click();await expect(stand).toContainText(/oefening/);await expect(page.locator('.bouw-titel')).toHaveText('Dag 2');expect(check(await admin.from('programs').select('id').eq('user_id',client.user.id))).toHaveLength(0);
 await page.locator('[data-doe="erbij"]').click();await page.locator('#library-muscle').selectOption('benen');await page.locator('#library-results [data-library-id]').first().click();await klaar();await expect(page.locator('[data-oefening]')).toHaveCount(1);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/kompas-editor.png',fullPage:true});
 await bewaar.click();
 // Direct actief (blok 2): geen statuskeuze meer in de bouwer; een actief schema toont geen
 // statuspil maar wel Uitvoeren en een Offline halen-knop.
 await expect(page.locator('.kompas-card')).toHaveCount(1);await expect(page.locator('.kompas-card')).toContainText('Mijn eerste schema');await expect(page.locator('.kompas-card .status-pill')).toHaveCount(0);
 await expect(page.locator('.kompas-card a',{hasText:'Uitvoeren'})).toBeVisible();await expect(page.locator('.kompas-card [data-toggle-status]')).toHaveText('Offline halen');
 const saved=check(await admin.from('programs').select('id,data,created_by').eq('user_id',client.user.id));expect(saved).toHaveLength(1);expect(saved[0].data.status).toBe('actief');expect(saved[0].data.source).toBe('kompas');expect(saved[0].data.authored_by).toBe('client');expect(saved[0].created_by).toBe(client.user.id);expect(saved[0].data.workouts[0].exercises[0].sets).toBe(4);expect(saved[0].data.intake.limitations).toBe('gevoelige knie');
 await page.reload();await expect(page.locator('.kompas-card')).toHaveCount(1);
 await page.locator('[data-edit]').click();await page.locator('[data-training="0"]').click();await page.locator('[data-oefening="0"]').click();await blad.locator('#bouw-reps_target').fill('5');await klaar();await bewaar.click();
 // De kaart toont geen versienummer meer; de nieuwe versie staat wel in de database.
 await expect(page.locator('.kompas-card')).toHaveCount(1);await expect.poll(async()=>check(await admin.from('programs').select('id').eq('user_id',client.user.id)).length).toBe(2);
 const execute=page.locator('.kompas-card a',{hasText:'Uitvoeren'});await expect(execute).toHaveAttribute('href',/programma\.html\?id=/);await execute.click();
 // Eén schema: je volgende training staat er meteen, de andere eronder (nr. 18).
 await expect(page.locator('#subtitel')).toHaveText('Mijn eerste schema');await expect(page.locator('.workout-kaart')).toHaveCount(1);await page.locator('.volgende-training a.knop').click();await expect(page.locator('[data-exercise-index="0"]')).toContainText('Bench Press');
 // Het doel staat in de lijst van de training; op het blad van de oefening staan de spieren (23/12/2026).
 await expect(page.locator('[data-exercise-index="0"] .doel')).toHaveText('4 sets van 5');await page.locator('[data-exercise-index="0"]').click();await expect(page.locator('#modal-oefening .oefenblad-spieren')).toHaveText('Borst, triceps, schouders');
 await page.goto(`${origin}/app/programma.html?alle=1`);await expect(page.locator('.prog-actief',{hasText:'Mijn eerste schema'})).toBeVisible();
 expect(errors).toEqual([]);
});

test('AI proposal lands as an unsaved draft the client reviews; saving makes it direct actief',async({page})=>{
 test.setTimeout(90000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 let programCalls=0;
 await page.route('**/api/v2/ai/kompas-program',route=>{programCalls++;const body=route.request().postDataJSON();return route.fulfill({json:{ok:true,data:{...proposal,program_id:randomUUID(),status:'concept',source:'kompas',intake:body.intake,workouts:proposal.workouts.map(w=>({...w,workout_id:randomUUID(),rpe_range:'',exercises:w.exercises.map(x=>({...x,exercise_name:x.exercise_id==='ex_001'?'Bench Press (Barbell)':'Incline Dumbbell Press',weight_target_kg:null}))}))}}});});
 await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('.kompas-card')).toHaveCount(1);
 await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('gemiddeld');await page.locator('input[name="equipment"][value="gym"]').check();
 // De regel onder de titel zegt dat het een voorstel is.
 await page.locator('#intake-ai').click();await expect(page.locator('.bouw-onder')).toHaveText('Voorstel van Kompas');await expect(page.locator('[data-training]')).toHaveCount(2);await expect(page.locator('.bouw-balk .bouw-staat')).toHaveText('Nog niet bewaard');expect(programCalls).toBe(1);
 expect(check(await admin.from('programs').select('id').eq('user_id',client.user.id))).toHaveLength(2);
 // Een voorstel dat je niet bewaart, gaat verloren: eerst de vraag (23/12/2026). Verder bouwen houdt alles zoals het was.
 const vraag=page.locator('dialog.stop-vraag');await expect(page.locator('main')).toHaveAttribute('data-vraagt','');
 await page.locator('[data-doe="terug"]').click();await expect(vraag.locator('h2')).toHaveText('Stoppen zonder te bewaren?');await expect(vraag.locator('p')).toHaveText('Wat je aan dit schema wijzigde, gaat verloren.');
 await vraag.getByRole('button',{name:'Verder bouwen',exact:true}).click();await expect(vraag).toHaveCount(0);await expect(page.locator('[data-training]')).toHaveCount(2);
 await page.locator('[data-doe="terug"]').click();await vraag.getByRole('button',{name:'Niet bewaren',exact:true}).click();
 await expect(page.locator('.kompas-card')).toHaveCount(1);expect(check(await admin.from('programs').select('id').eq('user_id',client.user.id))).toHaveLength(2);
 await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('gemiddeld');await page.locator('input[name="equipment"][value="gym"]').check();await page.locator('#intake-ai').click();
 await expect(page.locator('.bouw-onder')).toHaveText('Voorstel van Kompas');await page.locator('[data-balk="bewaar"]').click();
 // Direct actief: het bewaarde voorstel is meteen uitvoerbaar, zonder statuspil.
 await expect(page.locator('.kompas-card')).toHaveCount(2);
 const aiKaart=page.locator('.kompas-card',{hasText:'Kompas start'});
 await expect(aiKaart.locator('.status-pill')).toHaveCount(0);await expect(aiKaart.locator('a',{hasText:'Uitvoeren'})).toBeVisible();
 const rows=check(await admin.from('programs').select('data').eq('user_id',client.user.id));expect(rows).toHaveLength(3);
 const aiRij=rows.find(r=>r.data.program_name==='Kompas start');expect(aiRij.data.status).toBe('actief');expect(aiRij.data.intake.goal).toBe('');expect(aiRij.data.intake.experience).toBe('gemiddeld');
 await page.setViewportSize({width:320,height:844});await noOverflow(page);await inputsReadable(page);await page.screenshot({path:'.local/ui-proof/kompas-lijst-320.png',fullPage:true});
 expect(errors).toEqual([]);
});

test('AI failures are shown and retried with a fresh request; other clients and unassigned coaches never see the data',async({page})=>{
 // De vrije vraag is weg (whiteboard 31/10): advies loopt per sectie via de datapanelen.
 test.setTimeout(60000);await login(page,client);let attempts=0,ids=new Set();
 await page.route('**/api/v2/ai/kompas-section',route=>{attempts++;ids.add(route.request().postDataJSON().request_id);return attempts===1?route.fulfill({status:503,json:{ok:false,error:{code:'AI_ERROR',message:'OpenAI is tijdelijk niet beschikbaar. Probeer later opnieuw.',retryable:true}}}):route.fulfill({json:{ok:true,data:{opvalt:['Gelukt na herhaling.'],acties:[],aanmoediging:''}}});});
 await page.goto(`${origin}/app/daglog.html`);
 const adviesKnop=page.locator('[data-advice="dagboek"]'),antwoord=page.locator('.kompas-section-answer[data-section="dagboek"]');
 await adviesKnop.click();
 await expect(antwoord).toContainText('tijdelijk niet beschikbaar');await expect(adviesKnop).toBeEnabled();
 await adviesKnop.click();await expect(antwoord).toContainText('Gelukt na herhaling');expect(attempts).toBe(2);
 // A provider failure marks the ledger entry failed on the server, so the retry carries a fresh request identity.
 expect(ids.size).toBe(2);expect([...ids].every(id=>/^[0-9a-f-]{36}$/.test(id))).toBe(true);
 const ctx=await page.context().browser().newContext({viewport:{width:390,height:844}});const bobPage=await ctx.newPage();
 try{
  await login(bobPage,other);await bobPage.goto(`${origin}/app/kompas.html`);await expect(bobPage.locator('.kompas-gate')).toBeVisible();
  expect(check(await other.db.from('programs').select('id').eq('user_id',client.user.id))).toHaveLength(0);
  const denied=await other.db.rpc('kompas_access_state',{p_user_id:client.user.id});expect(denied.error?.message).toBe('FORBIDDEN');
  const foreign=await otherCoach.db.rpc('kompas_set_mode',{p_request_id:randomUUID(),p_user_id:client.user.id,p_action:'disable',p_expected_version:2});expect(foreign.error?.message).toBe('FORBIDDEN');
 }finally{await ctx.close();}
});

test('zonder toestemming toont Kompas wat er naar de AI-dienst gaat; AI aanzetten bewaart de keuze en gaat meteen verder',async({page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});await login(page,client);
 const uit={status:403,json:{ok:false,error:{code:'KOMPAS_AI_TOESTEMMING',message:'AI-advies en het schemavoorstel staan uit. Zet ze aan op de pagina Meer, bij het MDK’tje.',retryable:false}}};
 const keuzes=async()=>check(await admin.from('consents').select('id,data').eq('user_id',client.user.id).eq('data->>bron','app-kompas').order('id'));
 let advies=0,schema=0;
 await page.route('**/api/v2/ai/kompas-section',route=>++advies===1?route.fulfill(uit):route.fulfill({json:{ok:true,data:{opvalt:['Na het aanzetten.'],acties:[],aanmoediging:''}}}));
 await page.route('**/api/v2/ai/kompas-program',route=>++schema===1?route.fulfill(uit):route.fulfill({status:503,json:{ok:false,error:{code:'AI_ERROR',message:'De AI is tijdelijk niet beschikbaar. Probeer later opnieuw.',retryable:true}}}));
 await page.setViewportSize({width:320,height:844});
 await page.goto(`${origin}/app/programma.html`);
 const antwoord=page.locator('.kompas-section-answer[data-section="training"]');
 await page.locator('[data-advice="training"]').click();
 await expect(antwoord.locator('.kompas-ai-scope')).toHaveText('MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)');
 await expect(antwoord).toContainText('zonder je naam');await noOverflow(page);await antwoord.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/kompas-ai-aan-320.png'});
 expect(await keuzes()).toHaveLength(0);
 await antwoord.getByRole('button',{name:'AI aanzetten'}).click();
 await expect(antwoord).toContainText('Na het aanzetten.');expect(advies).toBe(2);
 const bewaard=await keuzes();expect(bewaard).toHaveLength(1);
 expect(bewaard[0].data).toMatchObject({type:'ai-toestemming',ai_vraag:'ja',versie:'2026-11-26-anthropic',context:'MDK Personal Coaching · Kompas'});expect(bewaard[0].data.venster_tekst).toContain('ook je beperkingen');
 // Hetzelfde bij het schemavoorstel: na het aanzetten vertrekt de vraag vanzelf opnieuw, met wat er ingevuld was.
 await page.goto(`${origin}/app/kompas.html`);await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('gemiddeld');await page.locator('input[name="equipment"][value="gym"]').check();
 await page.locator('#intake-ai').click();await expect(page.locator('#intake-ai-aan .kompas-ai-aan')).toBeVisible();await expect(page.locator('#intake-status')).toHaveText('');
 await page.locator('#intake-ai-aan').getByRole('button',{name:'AI aanzetten'}).click();
 await expect(page.locator('#intake-status')).toContainText('tijdelijk niet beschikbaar');expect(schema).toBe(2);await expect(page.locator('#intake-ai-aan .kompas-ai-aan')).toHaveCount(0);expect(await keuzes()).toHaveLength(2);
 expect(errors).toEqual([]);
});

test('coach preview lists the client schemas read-only and can return the client to coaching',async({page,browser})=>{
 test.setTimeout(60000);
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const coachPage=await context.newPage();
 try{
  await login(coachPage,coach);await coachPage.goto(`${origin}/coach/kompas.html?id=${client.user.id}`);
  await expect(coachPage.locator('.kompas-program')).toHaveCount(2);await expect(coachPage.locator('.kompas-program',{hasText:'Mijn eerste schema'})).toContainText('2 trainingen, 2 oefeningen');await expect(coachPage.locator('.kompas-program',{hasText:'Mijn eerste schema'})).toContainText('Beperkingen: gevoelige knie');
  await coachPage.locator('.kompas-program',{hasText:'Mijn eerste schema'}).locator('summary').click();await expect(coachPage.locator('.kompas-program',{hasText:'Mijn eerste schema'}).locator('.builder-read-exercise').first()).toContainText(/Bench Press.*4 sets van 5/);
  expect(await coachPage.locator('#kompas-content input,#kompas-content textarea,#kompas-content form').count()).toBe(0);
  await coachPage.screenshot({path:'.local/ui-proof/kompas-coach-preview.png',fullPage:true});
  coachPage.once('dialog',dialog=>dialog.accept());await coachPage.locator('#kompas-disable').click();await expect(coachPage.locator('#kompas-enabled')).toHaveText('Uit');await expect(coachPage.locator('.kompas-state')).toContainText('Gestopt');
  await coachPage.setViewportSize({width:320,height:844});await noOverflow(coachPage);
 }finally{await context.close();}
 await login(page,client);await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('.kompas-gate')).toBeVisible();
 await page.goto(`${origin}/app/programma.html`);await expect(page.locator('.prog-actief',{hasText:'Mijn eerste schema'})).toBeVisible();
 expect(check(await admin.from('programs').select('id').eq('user_id',client.user.id))).toHaveLength(3);
});

test('coach switches Kompas from the client profile; the client sets own nutrition targets and gets advice per section',async({page,browser})=>{
 // WebKit meldt een door paginawissel afgebroken custom_foods-lezing (zoek-DB-preload,
 // cross-origin naar Supabase) als pageerror "due to access control checks", ook al vangt
 // de app die lezing fail-open af. Die ruis filteren we; echte fouten blijven tellen.
 test.setTimeout(150000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const coachPage=await context.newPage();
 try{
  await login(coachPage,coach);await coachPage.goto(`${origin}/coach/klant.html?id=${client.user.id}`);
  await expect(coachPage.locator('#kompas-enabled')).toContainText('Nee');await expect(coachPage.locator('#kompas-enable')).toHaveText('Zet om naar Kompas');
  coachPage.once('dialog',dialog=>{expect(dialog.message()).toContain('omzetten van begeleiding naar Kompas');dialog.accept();});await coachPage.locator('#kompas-enable').click();
  await expect(coachPage.locator('#kompas-enabled')).toContainText('Ja');await expect(coachPage.locator('#kompas-disable')).toBeVisible();await expect(coachPage.locator('#panel-overview')).toContainText('werkt zelfstandig');
  await expect(coachPage.locator('#panel-overview')).toContainText('Nog geen doelen.');
  const state=check(await admin.from('kompas_access').select('*').eq('user_id',client.user.id).single());expect(state.mode).toBe('kompas');expect(state.enabled===undefined||state.enabled).toBeTruthy();expect(state.version).toBe(4);
  await coachPage.screenshot({path:'.local/ui-proof/kompas-profile-switch.png',fullPage:false});
 }finally{await context.close();}
 const calls=[];
 await page.route('**/api/v2/ai/kompas-section',route=>{const body=route.request().postDataJSON();calls.push(body);const bySection={voeding:{opvalt:['Gemiddeld 1000 kcal van de 2300, zo’n 1300 onder je doel','Eiwit 70 van de 170 g, te laag'],acties:['Voeg een eiwitrijke snack toe'],aanmoediging:'Je logt consequent, hou dat vast.'},dagboek:{opvalt:['Energie 4 op 10 vandaag','Slaap 6u vandaag'],acties:['Ga vanavond een uur vroeger slapen'],aanmoediging:'Goed dat je blijft loggen.'},training:{opvalt:[],acties:[],aanmoediging:''}};return route.fulfill({json:{ok:true,data:bySection[body.section]}});});
 // Nr. 26 (22/12/2026): de cijfers staan op Progressie. Zonder doelen staat er enkel wat gegeten is: het paneel verzint geen doel.
 const voedingPaneel=page.locator('[data-panel="voeding"]');
 await login(page,client);await page.goto(`${origin}/app/progressie.html?deel=voeding`);
 await expect(voedingPaneel.locator('[data-panel-title]')).toHaveText('Mijn voeding-data');await expect(voedingPaneel.locator('.mdk-dp-row').first()).toHaveText('Calorieën1.000 kcal');await expect(voedingPaneel).toContainText('Havermout');
 // Op Voeding blijft één rij ernaartoe, met het AI-advies en Jouw MDK'tje.
 await page.goto(`${origin}/app/voeding.html`);
 const kompasRij=page.locator('#kompas-datapaneel .kompas-rij');
 await expect(kompasRij).toHaveText('Mijn voeding-data›');await expect(kompasRij).toHaveAttribute('href','/app/progressie.html?deel=voeding&van=voeding');await expect(page.locator('[data-panel]')).toHaveCount(0);
 // Whiteboard 31/10: doelen aanpassen zit bovenaan bij de kcal-ring.
 await expect(page.locator('#doelen-boven')).toBeVisible();await expect(page.locator('#ondertitel')).toContainText('Stel ze hieronder zelf in');
 await page.locator('#doelen-boven').click();await expect(page.locator('#modal-doelen')).toHaveClass(/actief/);
 await page.locator('[name="target_kcal"]').fill('2300');await page.locator('[name="target_eiwit_g"]').fill('170');await page.locator('[name="target_kh_g"]').fill('240');await page.locator('[name="target_vet_g"]').fill('70');
 await inputsReadable(page);await page.locator('#kompas-targets-save').click();
 await expect(page.locator('#modal-doelen')).not.toHaveClass(/actief/);await expect(page.locator('#terugzet-pagina')).toContainText('Doelen opgeslagen');await expect(page.locator('#kcal-doel')).toHaveText('2.300');await expect(page.locator('#bt-eiwit')).toHaveText('70 van 170 g');
 const targets=check(await admin.from('targets').select('set_by,valid_from,data').eq('user_id',client.user.id));expect(targets).toHaveLength(1);expect(targets[0].set_by).toBe(client.user.id);expect(targets[0].data.authored_by).toBe('client');expect(targets[0].data.target_kcal).toBe(2300);expect(targets[0].data.target_kh_g).toBe(240);expect(targets[0].data.target_vezels_g).toBeNull();expect(targets[0].valid_from).toBe(today());
 await page.locator('[data-advice="voeding"]').click();
 const answer=page.locator('.kompas-section-answer[data-section="voeding"]');await expect(answer).toContainText('Wat opvalt');await expect(answer).toContainText('Gemiddeld 1000 kcal van de 2300');await expect(answer).toContainText('Wat je kan doen');await expect(answer).toContainText('Je logt consequent');
 expect(calls).toHaveLength(1);expect(calls[0].section).toBe('voeding');expect(calls[0].request_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 await expect(page.locator('[data-advice="voeding"]')).toContainText('AI-advies');await page.locator('[data-advice="voeding"]').click();await expect(answer).toContainText('Gemiddeld 1000 kcal');expect(calls).toHaveLength(2);expect(calls[1].request_id).toBe(calls[0].request_id);
 await page.setViewportSize({width:320,height:844});await noOverflow(page);await page.screenshot({path:'.local/ui-proof/kompas-voeding-doelen-320.png',fullPage:true});await page.setViewportSize({width:390,height:844});
 // Op Progressie staat het dagtotaal naast de zopas ingestelde doelen, zonder rode mintekens, met elke maaltijd eronder.
 await page.goto(`${origin}/app/progressie.html?deel=voeding`);
 await expect(voedingPaneel).toContainText('Dagtotaal en je doel');await expect(voedingPaneel.locator('.mdk-dp-body .mdk-dp-card').first().locator('.mdk-dp-row')).toHaveText(['Calorieën1.000 van 2.300 kcalnog 1.300 kcal','Eiwit70 van 170 gnog 100 g','Koolhydraten120 van 240 gnog 120 g','Vet20 van 70 gnog 50 g','Vezels0 g']);
 await expect(voedingPaneel).toContainText('Per maaltijd');await expect(voedingPaneel).toContainText('Kip met rijst, 400 g');await expect(voedingPaneel).toContainText('Havermout, 80 g');
 // Het Dagboek heeft één rij met het advies, geen paneel met cijfers: die staan op Progressie.
 await page.goto(`${origin}/app/daglog.html`);await expect(page.locator('[data-advice="dagboek"]')).toBeVisible();await expect(page.locator('[data-panel]')).toHaveCount(0);
 await expect(page.locator('[data-vraag="gewicht"] .dk-rij-waarde')).toHaveText('80 kg');await expect(page.locator('[data-vraag="notities"]')).toContainText('knie deed pijn');
 await page.setViewportSize({width:320,height:844});await noOverflow(page);await inputsReadable(page);await page.setViewportSize({width:390,height:844});
 await page.locator('[data-advice="dagboek"]').click();
 await expect(page.locator('.kompas-section-answer[data-section="dagboek"]')).toContainText('Energie 4 op 10 vandaag');expect(calls.at(-1).section).toBe('dagboek');
 await page.reload();await page.locator('[data-advice="dagboek"]').click();await expect(page.locator('.kompas-section-answer[data-section="dagboek"]')).toBeVisible();await expect(page.locator('.kompas-section-answer[data-section="dagboek"]')).toContainText('Energie 4 op 10 vandaag');expect(calls).toHaveLength(3);
 // De bouwer is geen hub meer: geen adviespanelen en geen doelenblok, wel de vrije vraag.
 // De bouwer is geen hub meer: geen adviespanelen, geen doelenblok en sinds 31/10 ook geen vrije vraag.
 await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('h1')).toHaveText('Schema bouwen');await expect(page.locator('[data-advice]')).toHaveCount(0);await expect(page.locator('#kompas')).not.toContainText('Eigen voedingsdoelen');await expect(page.locator('#kompas')).not.toContainText('Vraag het Kompas');await expect(page.locator('#new-program')).toBeVisible();await noOverflow(page);
 const ctx=await page.context().browser().newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const cp=await ctx.newPage();
 try{
  await login(cp,coach);await cp.goto(`${origin}/coach/klant.html?id=${client.user.id}`);
  await expect(cp.locator('#panel-overview')).toContainText('Door klant via Kompas');await expect(cp.locator('#panel-overview')).toContainText('2.300');
  cp.once('dialog',dialog=>dialog.accept());await cp.locator('#kompas-disable').click();await expect(cp.locator('#kompas-enabled')).toContainText('Nee');await expect(cp.locator('#kompas-enable')).toBeVisible();
 }finally{await ctx.close();}
 await page.goto(`${origin}/app/voeding.html`);await expect(page.locator('#totalen')).toBeVisible();await expect(page.locator('[data-panel]')).toHaveCount(0);await expect(page.locator('[data-advice]')).toHaveCount(0);await expect(page.locator('#kcal-doel')).toHaveText('2.300');
 await page.goto(`${origin}/app/dagboek.html`);await expect(page.locator('#journal-content')).not.toHaveAttribute('aria-busy','true');await expect(page.locator('[data-advice]')).toHaveCount(0);
 await page.goto(`${origin}/app/daglog.html`,{waitUntil:'networkidle'});await expect(page.locator('[data-panel]')).toHaveCount(0);
 await page.goto(`${origin}/app/programma.html`,{waitUntil:'networkidle'});await expect(page.locator('.training-kompas')).toHaveCount(0);await expect(page.locator('#kompas-schema-bouwen')).toHaveCount(0);
 expect(errors).toEqual([]);
});

// Nr. 26 (22/12/2026): de cijfers van een lid staan op Progressie. Op Training blijven één rij ernaartoe, de bouwer, het
// AI-advies en Jouw MDK'tje. Een eigen account, zodat deze test niet afhangt van wat hierboven gebeurde.
test('Training van een Kompas-lid: één rij naar zijn cijfers, de bouwer en het AI-advies blijven; op Progressie staat het volume en één oefening over de trainingen heen',async({page})=>{
 test.setTimeout(60000);const errors=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))errors.push(x.message);});
 const lid=await account('Tine'),dagTerug=back=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-back);return d.toISOString().slice(0,10);};
 check(await admin.from('kompas_access').upsert({user_id:lid.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 const sessie=(dag,sets)=>({user_id:lid.user.id,log_date:dagTerug(dag),request_id:randomUUID(),data:{datum:dagTerug(dag),program_id:'p_seed',workout_id:seedWorkoutId,workout_name:seedWorkoutName,sets:sets.map(([reps,weight_kg],i)=>({exercise_id:'ex_001',exercise_name:'Bankdrukken',set_num:i+1,reps,weight_kg,rpe:7}))}});
 check(await admin.from('workout_logs').insert([sessie(3,[[8,60],[6,70]]),sessie(1,[[8,70],[6,80]])]));
 const calls=[];await page.route('**/api/v2/ai/kompas-section',route=>{calls.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,data:{opvalt:[],acties:[],aanmoediging:''}}});});
 await login(page,lid);await page.goto(`${origin}/app/programma.html`);
 const deel=page.locator('.training-kompas');
 await expect(deel.locator('a.training-rij')).toHaveText(['Mijn training-data›']);await expect(page.locator('[data-panel]')).toHaveCount(0);
 await expect(page.locator('#kompas-schema-bouwen')).toHaveText('Schema bouwen');
 await expect(deel.locator('.mdk-dp-vraag')).toHaveAttribute('href','/app/vraag.html');
 await deel.locator('[data-advice="training"]').click();
 await expect(page.locator('.kompas-section-answer[data-section="training"]')).toContainText('Nog te weinig data');expect(calls.map(c=>c.section)).toEqual(['training']);
 expect(await deel.locator('a,button').evaluateAll(xs=>xs.filter(x=>x.getClientRects().length&&Math.round(x.getBoundingClientRect().height)<44).map(x=>x.textContent))).toEqual([]);
 await page.setViewportSize({width:320,height:844});await noOverflow(page);await page.setViewportSize({width:390,height:844});
 await deel.locator('a.training-rij').click();await expect(page).toHaveURL(/progressie\.html\?deel=training&van=training$/);
 const paneel=page.locator('[data-panel="training"]');
 await expect(paneel.locator('[data-panel-title]')).toHaveText('Mijn training-data');
 // Geen lijst met trainingen (31/10): het volume per training vertelt het verhaal (900 en 1.040 kg), en daaronder kies
 // je één oefening over de trainingen heen, met de beste set of het totale volume.
 await expect(paneel.locator('.mdk-dp-kop')).toHaveText(['Totaal volume per training','Per oefening','Eigen schema']);
 // Het advies dat Tine op Training vroeg, staat ook hier bovenaan; de cijfers staan eronder.
 await expect(paneel.locator('.mdk-dp-body')).not.toContainText('laatste keer');await expect(paneel.locator('.prog-stap').first()).toHaveAttribute('aria-valuetext',/^1\.040 kg, /);
 await expect(paneel.locator('[data-compare]')).toHaveValue('Bankdrukken');
 await expect(paneel.locator('[data-metric="top"]')).toHaveAttribute('aria-pressed','true');await expect(paneel.locator('.prog-staven')).toHaveCount(1);
 await expect(paneel).not.toContainText(seedWorkoutId);
 await paneel.locator('[data-metric="volume"]').click();await expect(paneel.locator('.prog-staven')).toHaveCount(2);
 // Per oefening loopt er een stippellijn over de toppen; bij het volume per training niet.
 await expect(paneel.locator('.mdk-dp-block .mdk-dp-sub').first()).toHaveText(/^laatste keer [\d.]+ kg$/);await expect(paneel.locator('.mdk-dp-block .prog-toppen')).toHaveCount(1);await expect(paneel.locator('.prog-toppen')).toHaveCount(1);
 await expect(paneel.locator('#kompas-schema-bouwen')).toHaveText('Schema bouwen');
 await page.setViewportSize({width:320,height:844});await noOverflow(page);await inputsReadable(page);await page.screenshot({path:'.local/ui-proof/kompas-workout-paneel-320.png',fullPage:true});
 expect(errors).toEqual([]);
});
