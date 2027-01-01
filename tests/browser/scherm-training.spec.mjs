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
import {createCoachMdktjeHandler} from '../../lib/server/coach-mdktje.mjs';
import {overnameRijen} from '../../assets/features/client/mdktje-scherm.js';

// Een training die de klant uit een schermafbeelding bewaarde, staat los van elk schema (program_id en workout_id
// leeg, een oefening zonder id als haar naam niet exact in de oefenlijst staat). Deze test kijkt na of de pagina's
// van de klant en van de coach daar goed mee omgaan (27/11/2026). De rijen komen uit dezelfde functie als de kaart
// in de chat (overnameRijen); alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],actors=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const run=randomUUID().slice(0,8),VANDAAG=today(),GISTEREN=today(new Date(Date.now()-24*3600*1000));
let server,origin,coach,klant,naarModel=[];

async function account(name,role='client'){
 const email=`schermtraining-${name.toLowerCase()}-${run}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,verification_run:run,voornaam:name}})).user;users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
 const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const actor={user,session,db,name};actors.push(actor);return actor;
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}
const volg=page=>{const fouten=[];page.on('pageerror',e=>{if(!/access control checks/.test(e.message))fouten.push(e.message);});page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|access control checks/.test(m.text()))fouten.push(m.text());});return fouten;};

test.beforeAll(async()=>{
 coach=await account('Coach','coach');klant=await account('Sam');
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',klant.user.id));
 const catalogus=JSON.parse(await readFile('data/exercises.json','utf8')).exercises;
 const basis={soort:'overname',stand:'open',app:'Strong'};
 // Krachttraining van gisteren: één oefening die exact in de oefenlijst staat en één die er niet in staat.
 const kracht={...basis,deel:'training',datum:GISTEREN,naam:'Push dag',oefeningen:[{naam:'Bench Press',sets:[{reps:8,kg:60},{reps:8,kg:62.5},{reps:6,kg:65}]},{naam:'Kabelding van de sportschool',sets:[{reps:12,kg:20},{reps:12}]}],ids:[randomUUID()]};
 // Een loop van vandaag: alleen duur en afstand.
 const loop={...basis,app:'Strava',deel:'training',datum:VANDAAG,naam:'Hardlopen',duur:42,afstand:7.5,oefeningen:[],ids:[randomUUID()]};
 for(const actie of [kracht,loop])for(const {tabel,rij} of overnameRijen(actie,{gebruiker:klant.user.id,catalogus}))check(await klant.db.from(tabel).insert(rij));
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),logHandler=createLogHandler({userClientForToken});
 const coachVraag=createCoachMdktjeHandler({userClientForToken,apiKey:'sk-test-niet-echt',limieten:{samenPerMinuut:500},fetchImpl:async(url,opties)=>{naarModel.push(JSON.parse(opties.body));return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Sam trainde gisteren en liep vandaag.'}}]})};}});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(/^\/api\/v2\/vraag\/coach/.test(url.pathname))return coachVraag(req,res);
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of actors){check(await admin.from('workout_logs').delete().eq('user_id',a.user.id));await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('de klant: een training uit een schermafbeelding telt mee op het beginscherm en in de progressie, zonder fout op de trainingspagina’s',async({page})=>{
 test.setTimeout(90000);const fouten=volg(page);
 await login(page,klant);await page.setViewportSize({width:390,height:785});
 // Het beginscherm weet dat er vandaag getraind is (de loop van vandaag).
 await page.goto(`${origin}/app/`);await expect(page.locator('main')).toContainText(/vandaag getraind/i,{timeout:15000});
 // De trainingspagina en de programmapagina: er is geen schema, en dat blijft de boodschap.
 for(const pad of ['/app/workout.html','/app/programma.html']){await page.goto(`${origin}${pad}`);await expect(page.locator('main')).toContainText('Je coach zet je programma hier klaar.',{timeout:15000});}
 // De progressie: twee trainingen, het volume van de krachttraining (60×8 + 62,5×8 + 65×6 + 20×12 = 1.610 kg; de set
 // zonder gewicht telt voor 0), en beide oefeningen in de lijst, ook die zonder plaats in de oefenlijst.
 const hoofd=page.locator('main'),zonderFout=async()=>{for(const fout of ['NaN','undefined','null'])await expect(hoofd).not.toContainText(fout);await noOverflow(page);};
 await page.goto(`${origin}/app/progressie.html?deel=training`);
 await expect(hoofd).toContainText(/Totaal volume, laatste 30 dagen\s*1\.610 kg/,{timeout:15000});
 await zonderFout();await page.screenshot({path:'.local/ui-proof/scherm-training-klant-progressie.png',fullPage:true});
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=oefeningen`);
 await expect(page.locator('[data-oefening]',{hasText:'Bench Press'})).toContainText('65 kg × 6',{timeout:15000});await expect(page.locator('[data-oefening]',{hasText:'Kabelding van de sportschool'})).toContainText('20 kg × 12');
 await zonderFout();
 // Elke training is te openen: de krachttraining met haar sets, de loop met haar duur en afstand.
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=trainingen`);const trainingen=page.locator('.prog-vak a.prog-rij');
 await expect(trainingen).toHaveCount(2,{timeout:15000});await expect(trainingen.first()).toContainText(/Hardlopen\s*Vandaag/);await expect(trainingen.last()).toContainText(/Push dag\s*Gisteren, 5 sets, 1\.610 kg/);
 await zonderFout();
 await trainingen.last().click();await expect(page.locator('.prog-vak--oefening h2')).toHaveText(['Bench Press','Kabelding van de sportschool']);await zonderFout();
 await page.goBack();await trainingen.first().click();await expect(page.locator('.prog-kop h1')).toHaveText('Hardlopen');await expect(hoofd).toContainText(/42 min[\s\S]*7,5 km/);await zonderFout();
 expect(fouten).toEqual([]);
});

test('de coach: dashboard, klantdetail, rapport en het MDK’tje van de coach tonen de training uit een schermafbeelding',async({browser})=>{
 test.setTimeout(90000);
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block'}),page=await context.newPage();const fouten=volg(page);
 try{
  await login(page,coach);
  // Het dashboard telt de twee sessies mee.
  await page.goto(`${origin}/coach/`);await expect(page.locator('.roster-client')).toHaveCount(1,{timeout:20000});
  await expect(page.locator('.roster-client')).toContainText(/Training\s*2 trainingen/);
  // Het klantdetail: het overzicht noemt de laatste training, het tabblad Training toont beide met hun sets.
  await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}`);const hoofd=page.locator('main');
  // De ene training is van vandaag, de andere van gisteren: op een maandag valt die van gisteren in de vorige week.
  const dezeWeek=new Date(`${VANDAAG}T12:00:00Z`).getUTCDay()===1?1:2;
  await expect(hoofd).toContainText(new RegExp(`Training\\s*${dezeWeek} deze week\\s*Hardlopen`,'i'),{timeout:20000});
  await page.locator('[data-tab="training"]').click();
  await expect(hoofd).toContainText('Nog geen programma.');
  await expect(hoofd).toContainText(/Hardlopen[\s\S]*42 min\s*7,5 km/);
  await expect(hoofd).toContainText(/Push dag[\s\S]*Bench Press\s*8\s*60 kg[\s\S]*Bench Press\s*6\s*65 kg[\s\S]*Kabelding van de sportschool\s*12\s*20 kg/);
  for(const fout of ['NaN','undefined','null'])await expect(hoofd).not.toContainText(fout);
  await page.screenshot({path:'.local/ui-proof/scherm-training-coach-training.png',fullPage:true});
  await page.locator('[data-tab="progress"]').click();await expect(hoofd.getByRole('heading',{name:'Metingen',exact:true})).toBeVisible();
  // Het rapport kan de oefening uit de schermafbeelding als meting kiezen.
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);await expect(page.locator('body')).toContainText('Bench Press',{timeout:20000});await expect(page.locator('body')).toContainText('Afgewerkte trainingen');
  // Het MDK’tje van de coach krijgt beide trainingen in de feiten, met duur en afstand, en zonder verzonnen gewicht.
  const antwoord=await fetch(`${origin}/api/v2/vraag/coach`,{method:'POST',headers:{Authorization:`Bearer ${coach.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({klant:klant.user.id,messages:[{role:'user',content:'Wat trainde Sam deze week?'}]})});
  expect(antwoord.status).toBe(200);
  const feiten=naarModel.at(-1).messages.map(m=>m.content).join('\n');
  expect(feiten).toContain(`{"datum":"${VANDAAG}","workout":"Hardlopen","oefeningen":[{"naam":"Hardlopen","sets":"42 min, 7.5 km"}]}`);
  expect(feiten).toContain(`{"datum":"${GISTEREN}","workout":"Push dag","oefeningen":[{"naam":"Bench Press","sets":"60 kg x 8, 62.5 kg x 8, 65 kg x 6"},{"naam":"Kabelding van de sportschool","sets":"20 kg x 12, 12 reps"}]}`);
  expect(fouten).toEqual([]);
 }finally{await context.close();}
});
