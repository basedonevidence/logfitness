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

// Zonder verbinding (08/12/2026): de klant ziet zijn schema en zijn vorige training uit de kopie op het toestel
// (assets/services/kopie.js), met een balk die zegt van wanneer ze is. De suite draait zonder service worker; de
// pagina's en scripts komen dus gewoon van de testserver. "Geen verbinding" is hier: elk verzoek naar de databank
// en de verbindingsproef van de app worden afgebroken. Alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const eerder=today(new Date(Date.now()-3*24*3600*1000));
// Zoals de app een dag schrijft: "19 december", met het jaar erbij als het niet dit jaar was.
const dagMaand=dag=>new Date(`${dag}T12:00:00`).toLocaleDateString('nl-BE',{day:'numeric',month:'long',...(dag.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})});
let server,origin,sam,nieuw;

async function account(name,{schema=true}={}){
 const email=`offline-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const program={program_id:`offline-${randomUUID()}`,program_name:'Schema voor de kelderzaal',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Bovenlichaam',workout_focus:'Kracht',duration_min:45,rpe_range:'7',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:2,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:''},
 ]}]};
 if(schema){
  check(await admin.from('programs').insert({user_id:user.id,data:program}));
  check(await admin.from('workout_logs').insert({user_id:user.id,log_date:eerder,request_id:randomUUID(),data:{datum:eerder,program_id:program.program_id,workout_id:'w1',workout_name:'Bovenlichaam',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:8,weight_kg:17.5,rpe:7}]}}));
 }
 return {user,session,program,workoutUrl:`/app/workout.html?program=${program.program_id}&workout=w1`};
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
// Geen verbinding: de databank en de proef van de app zijn onbereikbaar. navigator.onLine blijft waar, zoals in
// een kelder met één streepje bereik: de app moet het dus zelf merken.
async function verbindingWeg(page){
 const databank=new URL(settings.url).origin;
 await page.context().route(url=>url.origin===databank||url.search.includes('verbinding=1'),route=>route.abort('internetdisconnected'));
}
const verbindingTerug=page=>page.context().unrouteAll({behavior:'ignoreErrors'});

test.beforeAll(async()=>{
 sam=await account('Sam');nieuw=await account('Nova');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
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
 for(const actor of [sam,nieuw])if(actor)for(const tabel of ['workout_logs','programs'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('zonder verbinding: het schema en de workout komen uit de kopie, met een balk die zegt van wanneer',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 // Met verbinding: de klant opent zijn training. Met één programma valt de lijst weg: hij ziet meteen zijn volgende
 // training (22/12/2026). Er staat geen balk.
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('#volgende-naam')).toHaveText('Bovenlichaam');
 await page.goto(`${origin}${sam.workoutUrl}`);
 await expect(page.getByText('Bench Press (Barbell)').first()).toBeVisible();
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 const metVerbinding=await page.locator('#inhoud').innerText();
 // De verbinding valt weg.
 await verbindingWeg(page);
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('#volgende-naam')).toHaveText('Bovenlichaam',{timeout:15000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
 // De lijst met alle programma's komt ook uit de kopie, en een programma opent er.
 await page.goto(`${origin}/app/programma.html?alle=1`);
 await expect(page.getByText('Schema voor de kelderzaal')).toBeVisible({timeout:15000});
 await page.goto(`${origin}/app/programma.html?id=${sam.program.program_id}`);
 await expect(page.locator('#volgende-naam')).toHaveText('Bovenlichaam',{timeout:15000});
 await page.goto(`${origin}${sam.workoutUrl}`);
 await expect(page.getByText('Bench Press (Barbell)').first()).toBeVisible({timeout:15000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
 // De workout toont hetzelfde als met verbinding, de vorige prestatie inbegrepen.
 expect(await page.locator('#inhoud').innerText()).toBe(metVerbinding);
 // De oefening open: de vorige prestatie (17,5 kg, drie dagen geleden) komt uit de kopie van de geschiedenis.
 await page.locator('[data-exercise-index="0"]').click();
 await expect(page.locator('.vorige-wanneer')).toHaveText(`Vorige keer, ${dagMaand(eerder)}`);
 await expect(page.locator('.vorige-sets')).toHaveText('17,5 kg × 8');
 await page.screenshot({path:'.local/ui-proof/offline-workout.png',fullPage:true});
 // Twee sets loggen en afronden, nog altijd zonder verbinding: de training blijft op het toestel wachten.
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('20');
 await page.getByLabel('Set 2 herhalingen',{exact:true}).fill('7');await page.getByLabel('Set 2 gewicht in kilogram',{exact:true}).fill('20');
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Training afronden (2 sets)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding.',{timeout:15000});
 await page.screenshot({path:'.local/ui-proof/offline-workout-afgerond.png',fullPage:true});
 const opServer=async()=>check(await admin.from('workout_logs').select('data').eq('user_id',sam.user.id).eq('log_date',today()));
 expect(await opServer()).toHaveLength(0);
 // De verbinding komt terug: de balk wordt een knop, de pagina herlaadt niet vanzelf.
 await verbindingTerug(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(page.locator('.offline-balk-knop')).toHaveText('Je hebt weer verbinding. Tik om te verversen.');
 await page.locator('.offline-balk-knop').click();
 await expect(page.getByText('Bench Press (Barbell)').first()).toBeVisible();
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 // De klant opent het beginscherm met verbinding: de training gaat mee, één keer, met de twee sets.
 await page.goto(`${origin}/app/`);
 await expect.poll(async()=>(await opServer()).length,{timeout:15000}).toBe(1);
 expect((await opServer())[0].data.sets.map(set=>`${set.reps}x${set.weight_kg}`)).toEqual(['8x20','7x20']);
 await page.goto(`${origin}${sam.workoutUrl}`);
 await expect(page.locator('#melding')).toHaveText('Deze training is bewaard.');
 expect(await opServer()).toHaveLength(1);
});

test('zonder verbinding en zonder kopie: de pagina zegt dat het nog niet op dit toestel staat',async({page})=>{
 test.setTimeout(60000);
 await login(page,nieuw);
 // Eén pagina met verbinding, zodat de aanmelding bevestigd is; het schema opende deze klant nog nooit.
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 await page.waitForFunction(()=>Boolean(localStorage.getItem('mdk2-sessiekopie')));
 await verbindingWeg(page);
 await page.goto(`${origin}/app/programma.html`);
 // De melding staat waar het programma zou staan, met een knop om het opnieuw te proberen (nr. 5).
 await expect(page.locator('#inhoud')).toContainText('Geen verbinding. Dit staat nog niet op dit toestel: open het een keer met verbinding.',{timeout:15000});
 await expect(page.locator('#inhoud').getByRole('button',{name:'Opnieuw proberen',exact:true})).toBeVisible();
});

test('uitloggen wist de kopie en de bewaarde aanmelding',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.getByText('Schema voor de kelderzaal')).toBeVisible();
 const databanken=()=>page.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));
 await expect.poll(databanken).toContain('mdk2-kopie');
 await page.goto(`${origin}/app/meer.html`);
 await page.getByRole('button',{name:/uitloggen/i}).click();
 await page.waitForURL(url=>!url.pathname.startsWith('/app/meer'));
 expect(await databanken()).not.toContain('mdk2-kopie');
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-sessiekopie'))).toBeNull();
});
