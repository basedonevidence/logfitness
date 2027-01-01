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

// Sets na het afronden (12/12/2026). Een klant rondde zijn workout af na de eerste set, opende ze opnieuw en logde
// verder. Die sets bleven op het toestel: de knop stond op "Workout opgeslagen" en verstuurde niets meer. Nu wordt
// de knop "Wijzigingen bewaren" en komt alles in dezelfde training, zonder tweede rij. Opbouw van de testaccounts
// en de testserver overgenomen uit offline-training.spec.mjs.
// Zonder verbinding (08/12/2026): de klant ziet zijn schema en zijn vorige training uit de kopie op het toestel
// (assets/services/kopie.js), met een balk die zegt van wanneer ze is. De suite draait zonder service worker; de
// pagina's en scripts komen dus gewoon van de testserver. "Geen verbinding" is hier: elk verzoek naar de databank
// en de verbindingsproef van de app worden afgebroken. Alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const eerder=today(new Date(Date.now()-3*24*3600*1000));
let server,origin,sam,nieuw;

async function account(name,{schema=true}={}){
 const email=`na-afronden-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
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
 sam=await account('Pim');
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
 for(const actor of [sam])if(actor)for(const tabel of ['workout_logs','programs'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('sets na het afronden komen in dezelfde training',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 const opServer=async()=>check(await admin.from('workout_logs').select('id,data').eq('user_id',sam.user.id).eq('log_date',today()));
 await page.goto(`${origin}${sam.workoutUrl}`);
 await page.locator('[data-exercise-index="0"]').click();
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('3');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('90');
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();
 // Afronden na één set, zoals de klant deed.
 await expect(page.locator('#knop-afronden')).toHaveText('Training afronden (1 set)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 1 set.',{timeout:15000});
 expect(await opServer()).toHaveLength(1);
 // Opnieuw openen: de training staat als bewaard, met een knop voor nog een sessie.
 const bewaard=async(tekst='Deze training is bewaard.')=>{await expect(page.locator('#melding')).toHaveText(tekst,{timeout:15000});await expect(page.locator('#new-workout-session')).toHaveText('Nog een sessie registreren');await expect(page.locator('#knop-afronden')).toBeHidden();await expect(page.locator('#knop-verder')).toBeHidden();};
 await page.goto(`${origin}${sam.workoutUrl}`);await bewaard();
 // Verder loggen: set 2 erbij.
 await page.locator('[data-exercise-index="0"]').click();
 await page.getByLabel('Set 2 herhalingen',{exact:true}).fill('3');await page.getByLabel('Set 2 gewicht in kilogram',{exact:true}).fill('92.5');
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Wijzigingen bewaren (2 sets)');
 await expect(page.locator('#knop-afronden')).toBeEnabled();
 await page.screenshot({path:'.local/ui-proof/workout-wijzigingen-bewaren.png',fullPage:true});
 await page.locator('#knop-afronden').click();
 await bewaard('Training bijgewerkt: 2 sets.');
 const rijen=await opServer();
 expect(rijen).toHaveLength(1);
 expect(rijen[0].data.sets.map(set=>`${set.reps}x${set.weight_kg}`)).toEqual(['3x90','3x92.5']);
 // Na herladen blijft het bewaard: niets meer te bewaren.
 await page.reload();await bewaard();
});

test('een staat van voor de herstelling: de sets die op het toestel bleven, gaan alsnog mee',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 const datum=today();
 check(await admin.from('workout_logs').delete().eq('user_id',sam.user.id).eq('log_date',datum));
 // Zoals bij de klant: in de databank één set, op het toestel drie, en de staat kent nog geen vingerafdruk.
 const rij=check(await admin.from('workout_logs').insert({user_id:sam.user.id,log_date:datum,request_id:randomUUID(),data:{datum,program_id:sam.program.program_id,workout_id:'w1',workout_name:'Bovenlichaam',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:3,weight_kg:90,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''}]}}).select('id').single());
 const staat={sets:{'0_ex_001':[{reps:'3',kg:'90',rpe:'',done:true},{reps:'3',kg:'90',rpe:'',done:true},{reps:'2',kg:'90',rpe:'',done:true}]},swaps:{},notes:{},extra:[],sessionId:randomUUID(),completedId:rij.id};
 await page.addInitScript(({key,staat})=>{if(!sessionStorage.getItem('gezet')){localStorage.setItem(key,JSON.stringify(staat));sessionStorage.setItem('gezet','1');}},{key:`mdk2-wo-${sam.user.id}-${sam.program.program_id}-w1-${datum}`,staat});
 await page.goto(`${origin}${sam.workoutUrl}`);
 await expect(page.locator('#knop-afronden')).toHaveText('Wijzigingen bewaren (3 sets)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Training bijgewerkt: 3 sets.',{timeout:15000});
 const rijen=check(await admin.from('workout_logs').select('id,data').eq('user_id',sam.user.id).eq('log_date',datum));
 expect(rijen).toHaveLength(1);
 expect(rijen[0].data.sets.map(set=>`${set.reps}x${set.weight_kg}`)).toEqual(['3x90','3x90','2x90']);
});

// Een blad wegvegen of sluiten mag niets kosten (23/12/2026): de set blijft zoals ze was, en een getal dat al in het vak
// stond, gaat mee. Er is dan niets afgerond.
test('de vraag bij een onvolledige set sluiten rondt niets af en houdt wat er al getypt was',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);check(await admin.from('workout_logs').delete().eq('user_id',sam.user.id).eq('log_date',today()));
 const opServer=async()=>check(await admin.from('workout_logs').select('data').eq('user_id',sam.user.id).eq('log_date',today()));
 const vraag=page.locator('dialog.set-vraag'),kaart=page.locator('[data-exercise-index="0"]'),kg=page.getByLabel('Set 1 gewicht in kilogram',{exact:true}),afronden=page.locator('#knop-afronden');
 const terug=()=>page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();
 await page.goto(`${origin}${sam.workoutUrl}`);await kaart.click();await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('3');await terug();
 // Leeg of met iets wat geen gewicht is: de set staat er nog zoals ze was.
 for(const tekst of ['','veel']){
  await afronden.click();await expect(vraag.locator('h2')).toHaveText('Set 1 heeft nog geen gewicht');await vraag.locator('input').fill(tekst);
  await page.waitForTimeout(400);await vraag.locator('[data-sluit]').evaluate(knop=>knop.click());await expect(vraag).toHaveCount(0);
  await kaart.click();await expect(kg).toHaveValue('');await expect(page.getByLabel('Set 1 herhalingen',{exact:true})).toHaveValue('3');await terug();
 }
 await afronden.click();await vraag.locator('input').fill('62,5');await page.keyboard.press('Escape');await expect(vraag).toHaveCount(0);
 await kaart.click();await expect(kg).toHaveValue('62,5');await terug();expect(await opServer()).toHaveLength(0);
 // De set is nu volledig: afronden vraagt niets meer.
 await afronden.click();await expect.poll(async()=>(await opServer()).flatMap(rij=>rij.data.sets.map(set=>`${set.reps}x${set.weight_kg}`)),{timeout:15000}).toEqual(['3x62.5']);await expect(vraag).toHaveCount(0);
});
