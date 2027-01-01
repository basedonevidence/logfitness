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

// Zonder verbinding, stap 2 (09/12/2026): ook het beginscherm en Progressie komen uit de kopie op het toestel
// (assets/services/kopie.js), met de balk die zegt van wanneer ze is. De suite draait zonder service worker; de
// pagina's en scripts komen dus gewoon van de testserver. "Geen verbinding" is hier: elk verzoek naar de databank,
// naar de server van de app (/api/, sinds 22/12/2026 rekent die Progressie uit) en de verbindingsproef van de app
// worden afgebroken. Alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const eerder=today(new Date(Date.now()-3*24*3600*1000));
let server,origin,sam,nieuw;

async function account(name,{schema=true}={}){
 const email=`offline2-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const program={program_id:`offline-${randomUUID()}`,program_name:'Schema voor de kelderzaal',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Bovenlichaam',workout_focus:'Kracht',duration_min:45,rpe_range:'7',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:2,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:''},
 ]}]};
 if(schema){
  check(await admin.from('programs').insert({user_id:user.id,data:program}));
  check(await admin.from('body_metrics').insert([{user_id:user.id,log_date:today(new Date(Date.now()-20*24*3600*1000)),data:{gewicht_kg:84.2}},{user_id:user.id,log_date:eerder,data:{gewicht_kg:82.6}}]));
  check(await admin.from('daily_logs').insert({user_id:user.id,log_date:today(),request_id:randomUUID(),data:{type:'daglog',energie:'7'}}));
  check(await admin.from('workout_logs').insert({user_id:user.id,log_date:eerder,request_id:randomUUID(),data:{datum:eerder,program_id:program.program_id,workout_id:'w1',workout_name:'Bovenlichaam',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:8,weight_kg:17.5,rpe:7}]}}));
 }
 return {user,session,program,workoutUrl:`/app/workout.html?program=${program.program_id}&workout=w1`};
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
// Geen verbinding: de databank en de proef van de app zijn onbereikbaar. navigator.onLine blijft waar, zoals in
// een kelder met één streepje bereik: de app moet het dus zelf merken.
async function verbindingWeg(page){
 const databank=new URL(settings.url).origin;
 await page.context().route(url=>url.origin===databank||url.pathname.startsWith('/api/')||url.search.includes('verbinding=1'),route=>route.abort('internetdisconnected'));
}
const verbindingTerug=page=>page.context().unrouteAll({behavior:'ignoreErrors'});

test.beforeAll(async()=>{
 sam=await account('Sam');nieuw=await account('Nova');
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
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
 for(const actor of [sam,nieuw])if(actor)for(const tabel of ['workout_logs','programs','body_metrics','daily_logs'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('zonder verbinding: het beginscherm toont de stand van de dag uit de kopie',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 await page.goto(`${origin}/app/`);
 await expect(page.locator('.home-tegel--workouts')).toContainText('Bovenlichaam');
 await expect(page.locator('.home-tegel--dagboek.home-card--klaar')).toBeVisible();
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 const metVerbinding=await page.locator('.home-tegels').innerText();
 await verbindingWeg(page);
 await page.goto(`${origin}/app/`);
 await expect(page.locator('.home-tegel--workouts')).toContainText('Bovenlichaam',{timeout:15000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
 expect(await page.locator('.home-tegels').innerText()).toBe(metVerbinding);
 await page.screenshot({path:'.local/ui-proof/offline-beginscherm.png',fullPage:true});
});

test('zonder verbinding: Progressie toont de kaarten uit de kopie, en ook de pagina’s erachter',async({page})=>{
 test.setTimeout(90000);
 await login(page,sam);
 await page.goto(`${origin}/app/progressie.html`);
 const gewicht=page.locator('[data-kaart="gewicht"] strong');
 await expect(gewicht).toHaveText('82,6 kg');await expect(page.locator('.prog-kaart-naam')).toHaveText(['Gewicht','Kracht','Training']);
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 // Onder de kaarten komen de spieren en de deelkaarten erbij, elk apart. Eén training is nog geen lijn van begin tot nu, maar
 // zoeken kan al.
 await expect(page.locator('.prog-onder h2')).toHaveText(['Van begin tot nu','Spieren','Delen']);await expect(page.locator('[data-onder="begin"] .prog-grafiek')).toHaveCount(0);
 const metVerbinding=await page.locator('#content').innerText();
 // Eén bezoek met verbinding volstaat voor alles achter de kaarten: dat haalt de pagina daarna stil op.
 await page.waitForLoadState('networkidle');
 await verbindingWeg(page);
 await page.goto(`${origin}/app/progressie.html`);
 await expect(gewicht).toHaveText('82,6 kg',{timeout:20000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
 await expect(page.locator('.prog-onder h2')).toHaveText(['Van begin tot nu','Spieren','Delen']);
 expect(await page.locator('#content').innerText()).toBe(metVerbinding);
 await page.screenshot({path:'.local/ui-proof/offline-progressie.png',fullPage:true});
 await page.locator('[data-kaart="gewicht"]').click();
 await expect(page.locator('#gewicht-kop strong')).toHaveText('82,6 kg',{timeout:20000});await expect(page.locator('.prog-voet a')).toHaveText('Alle 2 metingen');
 await page.goBack();await expect(gewicht).toBeVisible();
 await page.locator('[data-kaart="kracht"]').click();
 await expect(page.locator('[data-oefening]')).toContainText('Bench Press (Barbell)',{timeout:20000});
 await page.locator('.prog-vak--klein .prog-rij',{hasText:'Vorige trainingen'}).click();
 await page.locator('.prog-vak a.prog-rij',{hasText:'Bovenlichaam'}).click();
 await expect(page.locator('.prog-tabel--sets tbody tr').first().locator('th,td')).toHaveText(['1','8','17,5','7'],{timeout:20000});
 await page.goto(`${origin}/app/progressie.html`);await expect(gewicht).toBeVisible({timeout:20000});await expect(page.locator('.offline-balk')).toBeVisible();
 // De verbinding komt terug: verversen haalt alles weer van de server en de balk verdwijnt.
 await verbindingTerug(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.locator('.offline-balk-knop').click();
 await expect(gewicht).toHaveText('82,6 kg');
 await expect(page.locator('.offline-balk')).toHaveCount(0);
});

test('zonder verbinding en zonder kopie: het beginscherm en Progressie zeggen dat het nog niet op dit toestel staat',async({page})=>{
 test.setTimeout(60000);
 await login(page,nieuw);
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 await page.waitForFunction(()=>Boolean(localStorage.getItem('mdk2-sessiekopie')));
 await verbindingWeg(page);
 const melding='Geen verbinding. Dit staat nog niet op dit toestel: open het een keer met verbinding.';
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#content')).toContainText(melding,{timeout:15000});
 await page.goto(`${origin}/app/progressie.html`);
 await expect(page.locator('#content')).toContainText(melding,{timeout:15000});
});
