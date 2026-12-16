// De doelen van de klant (11/12/2026, vraag van Maxime): op Progressie de doelen met hun stand, de doellijnen in de
// grafieken en de gelogde voeding. Op het beginscherm van de web-app blijft de knop naar Skool (beslissing van
// Maxime, 11/12); de kaart met de doelen in haar plaats is voor de app uit de App Store. De
// coach zet de doelen voor een klant in begeleiding; een Kompas-lid zet ze zelf. De stand komt van de server
// (/api/v2/log/doelen) en gaat dus door de echte serverfunctie en de echte lokale databank.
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

test.use({locale:'nl-BE',timezoneId:'Europe/Brussels'});
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,sam,kim,noor;
const dag=n=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const kort=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

async function account(name,role='client'){
 const email=`doelen-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,...(role!=='client'?{role}:{})}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const set=(id,naam,reps,kg)=>({exercise_id:id,exercise_name:naam,reps,weight_kg:kg,rpe:8});
const training=(actor,n,sets)=>({user_id:actor.user.id,log_date:dag(n),request_id:randomUUID(),data:{datum:dag(n),workout_name:'Full Body',sets}});
const maaltijd=(actor,n,kcal,eiwit)=>({user_id:actor.user.id,log_date:dag(n),request_id:randomUUID(),data:{datum:dag(n),maaltijd:'lunch',items:[{name:'Dagtotaal',grams:100,kcal,eiwit,kh:200,vet:60,vezels:20}]}});

test.beforeAll(async()=>{
 const coach=await account('Coach','coach');sam=await account('Sam');kim=await account('Kim');noor=await account('Noor');
 check(await admin.from('profiles').update({coach_id:coach.user.id}).in('id',[sam.user.id,noor.user.id]));
 // Sam is in begeleiding: de coach zette zijn doelen. Hij logde gewicht, trainingen, stappen en voeding.
 check(await admin.from('targets').insert({user_id:sam.user.id,valid_from:dag(40),data:{target_kcal:2200,target_eiwit_g:160,target_stappen:10000,onderhoud_kcal:2600,doel_gewicht_kg:78,doel_vet_pct:15,doel_oefening:'Back Squat',doel_oefening_kg:120,doel_workouts_jaar:150,adherence:{workouts_per_week:3}}}));
 check(await admin.from('body_metrics').insert([{user_id:sam.user.id,log_date:dag(28),data:{gewicht_kg:83.4,fat_pct:21.5}},{user_id:sam.user.id,log_date:dag(14),data:{gewicht_kg:82.3,fat_pct:20.6}},{user_id:sam.user.id,log_date:dag(1),data:{gewicht_kg:81.1,fat_pct:19.8}}]));
 check(await admin.from('daily_logs').insert([{user_id:sam.user.id,log_date:dag(2),data:{type:'daglog',datum:dag(2),stappen:'8200'}}]));
 const logs=[];
 for(let week=5;week>=0;week--)for(const [n,kg] of [[week*7+5,90+(5-week)*2.5],[week*7+3,92.5+(5-week)*2.5],[week*7+1,95+(5-week)*2.5]])logs.push(training(sam,n,[set('ex_025','Back Squat',5,kg),set('ex_025','Back Squat',5,kg),set('ex_001','Bench Press (Barbell)',8,60)]));
 check(await admin.from('workout_logs').insert(logs));
 check(await admin.from('nutrition_logs').insert(Array.from({length:14},(_,i)=>i).filter(n=>n!==4&&n!==9).map(n=>maaltijd(sam,n,2050+(n%5)*90,150+(n%4)*6))));
 // Kim is Kompas-lid en heeft nog geen doelen: ze zet ze zelf. Ze logde één meting en één training.
 check(await admin.from('kompas_access').upsert({user_id:kim.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 check(await admin.from('body_metrics').insert({user_id:kim.user.id,log_date:dag(3),data:{gewicht_kg:70}}));
 check(await admin.from('workout_logs').insert(training(kim,2,[set('ex_021','Romanian Deadlift',8,60)])));
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});return res.end('{"ok":false,"error":{"message":"niet in deze test"}}');}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.jpg':'image/jpeg'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});
async function open(page,actor,pad){
 await page.setViewportSize({width:390,height:844});
 await login(page,actor);await page.goto(`${origin}${pad}`);
}

test('het beginscherm van de web-app houdt de knop naar Skool; de doelen staan op Progressie',async({page})=>{
 await open(page,sam,'/app/');
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('href','https://www.skool.com/meer-dan-krachttraining-6412/about');
 await expect(page.locator('#home-doelen')).toHaveCount(0);await expect(page.locator('.home-tegel')).toHaveCount(4);
 await page.goto(`${origin}/app/progressie.html#doelen`);
 await expect(page.locator('#doelen .doel-rij')).toHaveCount(5);
});

test('Progressie: elk doel met zijn stand, de doellijn bij het gewicht, volume per week en de voeding met doel en onderhoud',async({page})=>{
 await open(page,sam,'/app/progressie.html');
 const doelen=page.locator('#doelen');
 await expect(doelen.locator('.doel-hoofd strong')).toHaveText(['Gewicht','Vetpercentage','Back Squat',`Workouts ${today().slice(0,4)}`,'Stappen']);
 await expect(doelen.locator('.doel-cijfers b')).toHaveText(['81,1 kg','19,8 %','107,5 kg','18','8.200']);
 await expect(doelen.locator('.doel-cijfers span')).toHaveText(['Doel 78 kg','Doel 15 %','Doel 120 kg','Doel 150','Doel 10.000']);
 await expect(doelen.locator('.doel-rest')).toHaveText(['Nog 3,1 kg','Nog 4,8 %','Nog 12,5 kg','Nog 132','Nog 1.800']);
 // Waar meer beter is, staat er een balk; een klant in begeleiding kan zijn doelen niet zelf aanpassen.
 await expect(doelen.locator('.doel-balk')).toHaveCount(3);
 await expect(doelen.locator('#doelen-aanpassen')).toHaveCount(0);await expect(doelen.locator('.doelen-noot')).toHaveText('Je coach stelt je doelen in.');
 // Het doelgewicht als stippellijn in de gewichtsgrafiek, onder de laatste meting.
 const doelLijn=page.locator('#gewicht .gewicht-doel');
 await expect(doelLijn).toHaveText('Doel 78 kg');
 const lijnY=(await doelLijn.boundingBox()).y,puntY=(await page.locator('#gewicht .gewicht-punt--laatste').boundingBox()).y;
 expect(lijnY).toBeGreaterThan(puntY);
 // Trainingen per week met de afspraak als lijn, en het volume per week in een eigen grafiek.
 await expect(page.locator('#trainingen .week-grafiek--aantal .staaf-lijn')).toHaveCount(1);await expect(page.locator('#trainingen .week-afspraak')).toHaveText('Afspraak 3 per week');
 await expect(page.locator('#trainingen .week-grafiek--volume .week')).toHaveCount(8);
 await expect(page.locator('#trainingen .week-grafiek--volume .week--nu b')).not.toHaveText('0');
 // De voeding: veertien dagen, twee zonder log, met het doel en het onderhoud als lijn en in de legende.
 const voeding=page.locator('#voeding');
 await expect(voeding.locator('.dag')).toHaveCount(14);await expect(voeding.locator('.dag--leeg')).toHaveCount(2);
 await expect(voeding.locator('.staaf-lijn')).toHaveCount(2);
 await expect(voeding.locator('.grafiek-legende li')).toHaveText(['Gelogde kcal per dag','Doel 2.200 kcal','Onderhoud 2.600 kcal']);
 const doelY=(await voeding.locator('.staaf-lijn--doel').boundingBox()).y,onderhoudY=(await voeding.locator('.staaf-lijn--onderhoud').boundingBox()).y;
 expect(onderhoudY).toBeLessThan(doelY);
 await expect(voeding.locator('.volume-regel')).toContainText('Gemiddeld per gelogde dag');await expect(voeding.locator('.volume-regel')).toContainText('(Doel 160 g)');
 await voeding.locator('[data-voedingperiode="30"]').click();await expect(voeding.locator('.dag')).toHaveCount(30);
 await voeding.locator('[data-voedingperiode="14"]').click();
 await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/doelen-progressie.png',fullPage:true});
});

test('een Kompas-lid zet zijn doelen zelf; een fout wordt gemeld en er wordt pas bewaard als alles klopt',async({page})=>{
 await open(page,kim,'/app/progressie.html');
 const doelen=page.locator('#doelen');
 await expect(doelen).toContainText('Nog geen doelen ingesteld.');
 await doelen.locator('#doelen-aanpassen').click();
 const form=page.locator('#doelen-form');
 // Elk veld is groot genoeg voor iOS (16 px) en de knop is hoog genoeg om te tikken.
 expect(await form.locator('input').evaluateAll(velden=>Math.min(...velden.map(veld=>parseFloat(getComputedStyle(veld).fontSize))))).toBeGreaterThanOrEqual(16);
 expect((await form.locator('button[type=submit]').boundingBox()).height).toBeGreaterThanOrEqual(44);
 // Een doelgewicht op een oefening zonder oefening: de melding zegt wat er ontbreekt en er wordt niets bewaard.
 await form.locator('[name=doel_gewicht_kg]').fill('65,5');await form.locator('[name=doel_oefening_kg]').fill('100');
 await form.locator('button[type=submit]').click();
 await expect(page.locator('#doelen-status')).toHaveText('Kies de oefening waarvoor dit doel geldt.');
 expect(check(await admin.from('targets').select('id').eq('user_id',kim.user.id))).toHaveLength(0);
 await page.screenshot({path:'.local/ui-proof/doelen-formulier.png'});
 await form.locator('[name=doel_oefening]').fill('Romanian Deadlift');await form.locator('[name=doel_workouts_jaar]').fill('100');await form.locator('[name=onderhoud_kcal]').fill('2100');
 await form.locator('button[type=submit]').click();
 await expect(doelen.locator('.doel-hoofd strong')).toHaveText(['Gewicht','Romanian Deadlift',`Workouts ${today().slice(0,4)}`]);
 await expect(doelen.locator('.doel-cijfers b')).toHaveText(['70 kg','60 kg','1']);
 await expect(doelen.locator('.doel-rest').first()).toHaveText('Nog 4,5 kg');
 const rij=check(await admin.from('targets').select('*').eq('user_id',kim.user.id).single());
 expect(rij.data).toMatchObject({doel_gewicht_kg:65.5,doel_oefening:'Romanian Deadlift',doel_oefening_kg:100,doel_workouts_jaar:100,onderhoud_kcal:2100,authored_by:'client'});
});

test('zonder doelen en zonder Kompas: Progressie blijft zoals ze was, zonder lege sectie',async({page})=>{
 await open(page,noor,'/app/progressie.html#doelen');
 await expect(page.locator('.progress-summary')).toBeVisible();
 await expect(page.locator('#doelen')).toHaveCount(0);await expect(page.locator('#doelen-aanpassen')).toHaveCount(0);await expect(page.locator('#voeding')).toHaveCount(0);
});
