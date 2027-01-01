import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

// Een oefening zoeken in de oefenlijst van ruim 5.000 oefeningen (27/11/2026): het wisselvenster van de klant
// zoekt op naam, spier en materiaal, ook in het Nederlands, met de beste treffer bovenaan. Een oefening uit openGym
// draagt de tekening van haar basisbeweging met een notitie, of het vervangblok. De klant is synthetisch.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,klant;

async function account(name){
 const email=`zoek-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session;
 const program={program_id:`zoek-${randomUUID()}`,program_name:'Schema van de coach',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Bovenlichaam',workout_focus:'',duration_min:45,rpe_range:'7',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:2,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:''}]}]};
 check(await admin.from('programs').insert({user_id:user.id,data:program}));
 return {user,session,workoutUrl:`/app/workout.html?program=${program.program_id}&workout=w1`};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
// Het eenmalige venster over AI ligt over de pagina tot de klant kiest; hier kiest hij "Laat uit".
const sluitAiKeuze=async page=>{const nee=page.locator('#ai-keuze-nee');try{await nee.waitFor({state:'visible',timeout:4000});await nee.click();await expect(page.locator('#ai-keuze')).toBeHidden();}catch{/* het venster kwam niet */}};
const namen=page=>page.locator('#wissel-lijst .wissel-item .naam').allInnerTexts();

test.beforeAll(async()=>{
 klant=await account('Zoe');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.md':'text/markdown'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 if(klant)for(const tabel of ['workout_logs','programs','consents'])await admin.from(tabel).delete().eq('user_id',klant.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('de klant zoekt een alternatief op naam, spier en materiaal, in het Nederlands, en kiest een oefening uit de grote lijst',async({page})=>{
 test.setTimeout(90000);
 await login(page,klant);await page.goto(origin+klant.workoutUrl);await sluitAiKeuze(page);
 await page.locator('[data-exercise-index="0"]').click();
 const blad=page.locator('#oefening-body');await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');
 // Nog nooit gedaan: in de lege vakken staat wat het schema vraagt, en niets ervoor (Maxime, 23/12/2026).
 const doel=page.locator('[data-exercise-index="0"] .doel'),vakken=()=>blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.placeholder));
 await expect(doel).toHaveText('2 sets van 8, met 20 kg');expect(await vakken()).toEqual(['8','20','1 tot 10','8','20','1 tot 10']);
 await blad.locator('#knop-wissel').click();
 const zoek=page.locator('#wissel-zoek');await expect(zoek).toHaveAttribute('placeholder','Zoek op naam, spier of materiaal');
 // Zonder zoekvraag: zestig oefeningen, en eerst die voor dezelfde spiergroep als de oefening die vervangen wordt.
 await expect(page.locator('#wissel-lijst .wissel-item')).toHaveCount(60);
 const groepen=await page.locator('#wissel-lijst .wissel-item .sub').allInnerTexts();
 // De regel noemt de spieren met de belangrijkste eerst, zoals op het oefenblad (23/12/2026): bij Dips is dat "Triceps, borst, schouders".
 expect(groepen.filter(tekst=>!/borst/i.test(tekst)),'zonder zoekvraag eerst de borstoefeningen').toEqual([]);
 expect(await namen(page)).not.toContain('Bench Press (Barbell)');
 // De naam die klopt, staat bovenaan.
 await zoek.fill('lat pulldown');expect((await namen(page))[0]).toBe('Lat Pulldown');
 await zoek.fill('deadlift');expect((await namen(page))[0]).toBe('Deadlift');
 // Meerdere woorden, in het Nederlands: materiaal en spiergroep. Het materiaal staat niet op de rij, wel in de lijst.
 await zoek.fill('kabel rug');
 const kabel=await page.locator('#wissel-lijst .wissel-item').evaluateAll(rijen=>rijen.map(rij=>({naam:rij.querySelector('.naam').textContent.trim(),spieren:rij.querySelector('.sub').textContent.trim()})));
 const materiaal=new Map(JSON.parse(await readFile('data/exercises.json','utf8')).exercises.map(o=>[o.name_nl,o.equipment]));
 expect(kabel.length).toBeGreaterThan(20);expect(kabel.filter(o=>!/cable/i.test(`${o.naam} ${materiaal.get(o.naam)}`)).map(o=>o.naam)).toEqual([]);expect(kabel.filter(o=>!/\brug\b|bovenrug|onderrug|lats|trapezius/i.test(o.spieren)).map(o=>`${o.naam}: ${o.spieren}`)).toEqual([]);
 // Streepjes en spaties maken niet uit, en een Nederlands woord vindt de Engelse naam.
 for(const vraag of ['pushup','push up','opdrukken']){await zoek.fill(vraag);const gevonden=await namen(page);expect(gevonden.length,vraag).toBeGreaterThan(20);expect(gevonden.slice(0,10).every(naam=>/push ?-?ups?/i.test(naam)),`${vraag}: ${gevonden.slice(0,10)}`).toBe(true);}
 await zoek.fill('foam roller rug');expect((await namen(page)).length).toBeGreaterThanOrEqual(5);
 await zoek.fill('zzzz');await expect(page.locator('#wissel-lijst .leeg')).toHaveText('Niets gevonden. Probeer een ander woord, bijvoorbeeld een spier of een toestel.');
 // Zoeken blijft vlot in de lijst van ruim 5.000: tien zoekvragen na elkaar.
 const duur=await page.evaluate(async()=>{const veld=document.getElementById('wissel-zoek'),start=performance.now();for(const vraag of ['p','pr','pre','pres','press','press d','press du','press dum','press dumb','press dumbbell']){veld.value=vraag;veld.dispatchEvent(new Event('input',{bubbles:true}));}return performance.now()-start;});
 expect(duur,`tien zoekvragen duurden ${Math.round(duur)} ms`).toBeLessThan(500);
 await page.screenshot({path:'.local/ui-proof/oefening-zoek-wisselvenster.png'});
 // Een oefening uit de lijst kiezen: ze staat op de kaart. Haar notitie staat bij de uitleg, niet op het blad (22/12/2026).
 await zoek.fill('archer pull up');expect((await namen(page))[0]).toBe('Archer Pull-up');
 await page.locator('#wissel-lijst .wissel-item').first().click();
 // Het blad van de oefening staat meteen op de nieuwe oefening.
 await expect(page.locator('[data-exercise-index="0"]')).toHaveAttribute('aria-label',/^Archer Pull-up loggen/);
 await expect(page.locator('#oefening-body .titel')).toHaveText('Archer Pull-up');
 // Het gewicht hoorde bij de oefening van het schema; de sets en de herhalingen blijven.
 await expect(doel.first()).toHaveText('2 sets van 8');expect(await vakken()).toEqual(['8','','1 tot 10','8','','1 tot 10']);
 await page.locator('#knop-oefenbeeld').click();
 await expect(page.locator('#modal-oefenbeeld video.oefenvideo')).toHaveCount(1);
 await page.screenshot({path:'.local/ui-proof/oefening-zoek-video.png'});
 // Kiezen kan uit de publieke lijst met video en uit Workout Guide (16/12/2026); deze oefening hoort daar niet bij.
 await page.locator('#modal-oefenbeeld .modal-sluit').click();
 await page.locator('#oefening-body #knop-wissel').click();
 await page.locator('#wissel-zoek').fill("Boxing Jab");
 expect(await namen(page)).not.toContain("Boxing Jab");
 await page.locator('#wissel-zoek').fill('burpee');expect((await namen(page))[0]).toBe('Burpee Pull-up');
 // Geen zijdelingse overloop op een smal scherm.
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
