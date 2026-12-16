import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

// Taalkeuze Nederlands/Engels, fase 2 deel B (18/11/2026): het programma, de workoutpagina en het blad na een
// afgeronde workout. In het Nederlands verandert er niets; na de keuze English staan ze in het Engels, terwijl de
// naam van het schema, de workout en de oefeningen en de notitie van de coach blijven zoals ze zijn.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,nl,en;
const opgevraagd=[];
const COACH_NOTITIE='Schouders laag houden.\nTempo rustig, zoals afgesproken.';
const eerder=new Date(Date.now()-3*864e5).toISOString().slice(0,10);

async function account(name){
 const email=`taal2-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 // Een schema waarvan de coach de workout "Voeding" noemde (een woord dat ook in het woordenboek staat), met een
 // krachtoefening met notitie en een cardio-oefening. Eén eerdere, lichtere training: vandaag wordt een record.
 const program={program_id:`taal2-${randomUUID()}`,program_name:'Schema van de coach',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Voeding',workout_focus:'Kracht en techniek',duration_min:45,rpe_range:'7',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:2,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:COACH_NOTITIE},
  {exercise_id:'ex_338',exercise_name:'Lopen',sets:1,reps_target:'20',weight_target_kg:null,notes:''},
 ]}]};
 check(await admin.from('programs').insert({user_id:user.id,data:program}));
 check(await admin.from('workout_logs').insert({user_id:user.id,log_date:eerder,request_id:randomUUID(),data:{datum:eerder,program_id:program.program_id,workout_id:'w1',workout_name:'Voeding',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:8,weight_kg:15,rpe:7}]}}));
 return {db,user,email,session,program,workoutUrl:`/app/workout.html?program=${program.program_id}&workout=w1`};
}
// Alleen de sessie komt bij elke paginalading mee; de taalkeuze niet, want die moet het herladen zelf overleven.
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const noOverflow=async page=>{
 const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(el).position!=='fixed').slice(0,5).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}:${Math.round(el.getBoundingClientRect().right)}`)}));
 expect(info.scrollWidth<=info.width+1,`zijdelingse overloop op ${info.width}px: ${info.wide.join(', ')||info.scrollWidth}`).toBe(true);
};
// Binnen een open blad mag ook niets breder zijn dan het blad zelf.
const pastInBlad=async(page,id)=>expect(await page.locator(`#${id} .modal`).evaluate(blad=>[...blad.querySelectorAll('*')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>blad.getBoundingClientRect().right+1).map(el=>el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+'.'+el.className))).toEqual([]);
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await werk();await page.setViewportSize({width:390,height:785});};
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const datumVandaag=(page,locale)=>page.evaluate(code=>new Date().toLocaleDateString(code,{weekday:'long',day:'numeric',month:'long'}),locale);
const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);

test.beforeAll(async()=>{
 nl=await account('Noor');en=await account('Emma');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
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
 for(const actor of [nl,en])if(actor)for(const tabel of ['workout_logs','programs'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Nederlands, ook in een Engelstalige browser: het programma, een workout loggen, de historiek en het blad staan er zoals voorheen',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,nl);await page.goto(`${origin}/app/programma.html`);
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 await expect(page.locator('#titel')).toHaveText('Mijn programma’s');
 await expect(page).toHaveTitle('Mijn schema — MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('#terug')).toHaveText('← Portal');
 await expect(page.locator('.prog-actief .badge')).toHaveText('1 workouts');
 await expect(page.locator('.prog-actief .naam')).toHaveText('Schema van de coach');
 await page.locator('.prog-actief').click();
 await expect(page.locator('#titel')).toHaveText('Schema van de coach');
 await expect(page.locator('#terug')).toHaveText('← Mijn programma’s');
 await expect(page.locator('#inhoud .stil')).toHaveText('Kies de workout die je vandaag wilt doen.');
 await expect(page.locator('.sectie-label')).toHaveText('Alle workouts · altijd beschikbaar');
 await expect(page.locator('.workout-kaart .naam')).toHaveText('Voeding');
 await expect(page.locator('.workout-kaart .meta')).toHaveText('2 oef.45 min');
 await noOverflow(page);

 await page.locator('.workout-kaart').click();
 await expect(page.locator('#titel')).toHaveText('Voeding');
 await expect(page).toHaveTitle('Workout — MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('#terug')).toHaveText('← Mijn schema');
 await expect(page.locator('#subtitel')).toHaveText(`${hoofdletter(await datumVandaag(page,'nl-BE'))} · Kracht en techniek`);
 await expect(page.locator('.pil .lbl')).toHaveText(['Oefeningen','Sets totaal','Tijd','RPE']);
 await expect(page.locator('.pil .waarde')).toHaveText(['2','3','~45m','7']);
 await expect(page.locator('.sectie-label')).toHaveText('Oefeningen');
 const kaart=page.locator('[data-exercise-index="0"]');
 await expect(kaart).toHaveAttribute('aria-label','Bench Press (Barbell) loggen, 0 van 2 sets voltooid');
 await expect(kaart.locator('.doel')).toHaveText('2 × 8 @ 20 kg doel');
 await expect(kaart.locator('.prescription-summary')).toHaveText('RPE 7 · Coachinstructie beschikbaar');
 await expect(page.locator('#knop-afronden')).toHaveText('Log eerst minstens 1 set');
 expect(await page.locator('.modal-sluit').evaluateAll(n=>n.map(k=>k.getAttribute('aria-label')))).toEqual(Array(5).fill('Sluiten'));

 // Het blad van de oefening.
 await kaart.click();
 await expect(page.locator('#modal-oefening .modal')).toHaveAttribute('aria-label','Oefening loggen');
 const blad=page.locator('#oefening-body');
 await expect(blad.locator('.eyebrow')).toHaveText('Oefening 1 van 2');
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');
 await expect(blad.locator('.media-tekst .sub')).toHaveText('borst · voorste delts · triceps');
 await expect(blad.locator('#knop-oefenbeeld')).toHaveAttribute('aria-label','Uitvoering van Bench Press (Barbell) groter bekijken');
 await expect(blad.locator('#knop-wissel')).toHaveText('⇄ Wissel oefening');
 await expect(blad.locator('.doel-compact')).toHaveAttribute('aria-label','Doel vandaag');
 await expect(blad.locator('.coach-note-compact')).toHaveText(`Coach${COACH_NOTITIE}`);
 await expect(blad.locator('.vorige-compact')).toHaveAttribute('aria-label','Vorige prestatie');
 await expect(blad.locator('.vorige-compact')).toHaveText(`Vorige keer${eerder} · 8 × 15 kg · RPE 7`);
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('aria-label','Historiek van Bench Press (Barbell)');
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('title','Historiek');
 await expect(blad.locator('.set-rij.kop')).toHaveText('RepsKgRPE');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 herhalingen','Set 1 gewicht in kilogram','Set 1 RPE','Set 2 herhalingen','Set 2 gewicht in kilogram','Set 2 RPE']);
 await expect(blad.locator('#knop-set-erbij')).toHaveText('+ Set toevoegen');
 await expect(blad.locator('.oefening-extra summary')).toHaveText('Notitie');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('aria-label','Notitie bij deze oefening');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('placeholder','Bijv. voelde zwaar, tempo aangepast');
 await expect(blad.locator('#knop-bewaar-oefening')).toHaveText('Opslaan en sluiten');
 // De historiek achter het agenda-icoon.
 await blad.locator('#knop-historiek').click();
 await expect(page.locator('#modal-historiek .modal')).toHaveAttribute('aria-label','Historiek van deze oefening');
 await expect(page.locator('#historiek-body .eyebrow')).toHaveText('Historiek');
 await expect(page.locator('#historiek-body .historiek-record')).toHaveText(`Zwaarste set8 × 15 kg op ${eerder}`);
 await page.locator('#modal-historiek .modal-sluit').click();
 // Een oefening wisselen: het venster, en zoeken op spiergroep.
 await blad.locator('#knop-wissel').click();
 await expect(page.locator('#wissel-body .eyebrow')).toHaveText('Wissel oefening');
 await expect(page.locator('#wissel-body .zoek-blad-kop')).toHaveText('Kies alternatief');
 await expect(page.locator('#wissel-body .zoek-blad-bij')).toHaveText('Vervangt Bench Press (Barbell) voor vandaag. Zelfde sets en reps blijven gelden.');
 await expect(page.locator('#wissel-zoek')).toHaveAttribute('placeholder','Zoek op naam, spier of materiaal');
 await page.locator('#wissel-zoek').fill('zzzz');await expect(page.locator('#wissel-lijst .leeg')).toHaveText('Geen oefening gevonden.');
 await page.locator('#modal-wissel .modal-sluit').click();

 // Loggen en afronden: één set te zwaar geeft de Nederlandse melding.
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('2000');
 await page.getByRole('button',{name:'Opslaan en sluiten',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Afronden met 1 sets (niet alles voltooid)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Bench Press (Barbell), set 1: Gewicht: gebruik een getal tussen 0 en 1500.');
 await kaart.click();
 await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('20');
 await page.getByLabel('Set 2 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 2 gewicht in kilogram',{exact:true}).fill('20');
 await page.getByRole('button',{name:'Opslaan en sluiten',exact:true}).click();
 // Cardio: minuten en kilometers.
 await page.locator('[data-exercise-index="1"]').click();
 await expect(blad.locator('.set-rij.kop')).toHaveText('MinKmRPE');
 await expect(blad.locator('.media-tekst .sub')).toHaveText(/^cardio/);
 await page.getByLabel('Set 1 minuten',{exact:true}).fill('20');await page.getByLabel('Set 1 kilometers',{exact:true}).fill('4.2');
 await page.getByRole('button',{name:'Opslaan en sluiten',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Workout afronden (3 sets)');
 await page.locator('#knop-afronden').click();
 const klaar=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(klaar).toBeVisible({timeout:15000});
 await expect(klaar).toHaveAttribute('aria-label','Workout afgerond');
 await expect(klaar.locator('.eyebrow')).toHaveText('Workout afgerond');
 await expect(klaar.locator('#klaar-titel')).toHaveText('Voeding');
 await expect(klaar.locator('.klaar-aantal')).toHaveText('2 oefeningen gedaan');
 await expect(klaar.locator('.klaar-records-kop')).toHaveText('Nieuw record');
 await expect(klaar.locator('[data-soort="gewicht"]')).toHaveText('Gewicht 20 kg × 8 was 15 kg');
 await expect(klaar.locator('[data-soort="volume"]')).toHaveText('Volume 320 kg was 120 kg');
 await expect(klaar.locator('.klaar-spier').first()).toHaveText('Borst');
 await expect(page.locator('#melding')).toHaveText('Workout opgeslagen: 3 sets.');
 await noOverflow(page);
 await klaar.getByRole('button',{name:'Klaar'}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 await expect(page.locator('.home-workout-records')).toHaveText('Nieuw recordBench Press (Barbell) · Zwaarste set · 20 kg × 8',{timeout:15000});
 // Terug op de workout: opgeslagen, met de knop voor een tweede sessie.
 await page.goto(origin+nl.workoutUrl);
 await expect(page.locator('#knop-afronden')).toHaveText('Workout opgeslagen');
 await expect(page.locator('#new-workout-session')).toHaveText('Nog een sessie registreren');
 // Een workout die niet bestaat.
 await page.goto(`${origin}/app/workout.html?program=${nl.program.program_id}&workout=bestaat-niet`);
 await expect(page.locator('#inhoud .kaart.leeg')).toHaveText('Workout niet gevonden in dit programma.');
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBeNull();
 expect(fouten).toEqual([]);
});

test('na de keuze English: het programma, een workout loggen, de historiek, afronden en het blad met een record staan in het Engels; wat de coach schreef niet',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,en);
 // De keuze zelf: de knop English op Meer.
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('.meer-taal').getByRole('button',{name:'English'}).click();
 await expect(page.locator('main h1')).toHaveText('More.');
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBe('en');

 // --- Mijn programma's ---
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('#titel')).toHaveText('My programmes');
 await expect(page).toHaveTitle('My programme · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 await expect(page.locator('#terug')).toHaveText('← Portal');
 await expect(page.locator('.prog-actief .badge')).toHaveText('1 workout');
 // De naam van het schema is van de coach.
 await expect(page.locator('.prog-actief .naam')).toHaveText('Schema van de coach');
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await page.locator('.prog-actief').click();
 await expect(page.locator('#titel')).toHaveText('Schema van de coach');
 await expect(page.locator('#terug')).toHaveText('← My programmes');
 await expect(page.locator('#terug')).toHaveAttribute('href','/app/programma.html');
 await expect(page.locator('#inhoud .stil')).toHaveText('Choose the workout you want to do today.');
 await expect(page.locator('.sectie-label')).toHaveText('All workouts · always available');
 // De workout heet "Voeding" omdat de coach hem zo noemde: dat blijft staan, ook al kent het woordenboek het woord.
 await expect(page.locator('.workout-kaart .naam')).toHaveText('Voeding');
 await expect(page.locator('.workout-kaart .focus')).toHaveText('Kracht en techniek');
 await expect(page.locator('.workout-kaart .meta')).toHaveText('2 ex.45 min');
 expect(await page.locator('main').innerText()).not.toMatch(/Kies de workout|altijd beschikbaar|oef\.|Mijn /);
 await noOverflow(page);
 await beeld(page,'taal2-programma-en');
 await smal(page,()=>noOverflow(page));

 // --- De workout ---
 await page.locator('.workout-kaart').click();
 await expect(page.locator('#titel')).toHaveText('Voeding');
 await expect(page).toHaveTitle('Workout · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('#terug')).toHaveText('← My programme');
 await expect(page.locator('#subtitel')).toHaveText(`${await datumVandaag(page,'en-GB')} · Kracht en techniek`);
 await expect(page.locator('.pil .lbl')).toHaveText(['Exercises','Total sets','Time','RPE']);
 await expect(page.locator('.pil .waarde')).toHaveText(['2','3','~45m','7']);
 await expect(page.locator('.sectie-label')).toHaveText('Exercises');
 const kaart=page.locator('[data-exercise-index="0"]');
 await expect(kaart).toHaveAttribute('aria-label','Log Bench Press (Barbell), 0 of 2 sets completed');
 await expect(kaart.locator('.naam')).toHaveText('Bench Press (Barbell)');
 await expect(kaart.locator('.doel')).toHaveText('2 × 8 @ 20 kg target');
 await expect(kaart.locator('.prescription-summary')).toHaveText('RPE 7 · Coach instruction available');
 await expect(page.locator('[data-exercise-index="1"] .naam')).toHaveText('Lopen');
 await expect(page.locator('#knop-afronden')).toHaveText('Log at least 1 set first');
 expect(await page.locator('.modal-sluit').evaluateAll(n=>n.map(k=>k.getAttribute('aria-label')))).toEqual(Array(5).fill('Close'));
 expect(Math.round((await page.locator('#knop-afronden').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await noOverflow(page);
 await beeld(page,'taal2-workout-en');
 await smal(page,()=>noOverflow(page));

 // --- Het blad van een oefening ---
 await kaart.click();
 await expect(page.locator('#modal-oefening .modal')).toHaveAttribute('aria-label','Log exercise');
 const blad=page.locator('#oefening-body');
 await expect(blad.locator('.eyebrow')).toHaveText('Exercise 1 of 2');
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');
 await expect(blad.locator('.media-tekst .sub')).toHaveText('chest · front delts · triceps');
 await expect(blad.locator('#knop-oefenbeeld')).toHaveAttribute('aria-label','View the technique for Bench Press (Barbell) larger');
 await expect(blad.locator('#knop-oefenbeeld svg.oefenbeeld-svg path')).toHaveCount(2);
 await expect(blad.locator('#knop-wissel')).toHaveText('⇄ Swap exercise');
 await expect(blad.locator('.doel-compact')).toHaveAttribute('aria-label','Target for today');
 await expect(blad.locator('.doel-compact')).toHaveText('2 × 8 @ 20 kgRPE 7');
 // De notitie van de coach blijft letterlijk staan.
 await expect(blad.locator('.coach-note-compact')).toHaveText(`Coach${COACH_NOTITIE}`);
 await expect(blad.locator('.vorige-compact')).toHaveAttribute('aria-label','Previous performance');
 await expect(blad.locator('.vorige-compact')).toHaveText(`Last time${eerder} · 8 × 15 kg · RPE 7`);
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('aria-label','History of Bench Press (Barbell)');
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('title','History');
 await expect(blad.locator('.set-rij.kop')).toHaveText('RepsKgRPE');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 reps','Set 1 weight in kilograms','Set 1 RPE','Set 2 reps','Set 2 weight in kilograms','Set 2 RPE']);
 // De grijze voorbeeldwaarden (vorige keer of het doel) hangen niet van de taal af.
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('placeholder')))).toEqual(['8','15','–','8','20','–']);
 await expect(blad.locator('#knop-set-erbij')).toHaveText('+ Add set');
 await expect(blad.locator('.oefening-extra summary')).toHaveText('Note');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('aria-label','Note for this exercise');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('placeholder','E.g. felt heavy, adjusted the tempo');
 await expect(blad.locator('#knop-bewaar-oefening')).toHaveText('Save and close');
 expect(await blad.innerText()).not.toMatch(/Oefening|Vorige|Notitie|Opslaan|toevoegen|Wissel|borst/);
 // Elke invoer minstens 16 px, elke knop van het blad minstens 44 px hoog.
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>parseFloat(getComputedStyle(v).fontSize)).every(px=>px>=16))).toBe(true);
 for(const knop of ['#knop-wissel','#knop-historiek','#knop-set-erbij','#knop-bewaar-oefening','.oefening-extra summary'])expect(Math.round((await blad.locator(knop).boundingBox()).height),knop).toBeGreaterThanOrEqual(44);
 await noOverflow(page);await pastInBlad(page,'modal-oefening');
 await beeld(page,'taal2-workout-oefening-en');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-oefening');});

 // Een set erbij en weer weg.
 await blad.locator('#knop-set-erbij').click();
 await expect(page.getByLabel('Set 3 reps',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Remove set 3',exact:true}).click();
 await expect(blad.locator('#set-lijst .set-rij')).toHaveCount(2);

 // De tekening groot, met de bronvermelding in het Engels.
 await blad.locator('#knop-oefenbeeld').click();
 await expect(page.locator('#modal-oefenbeeld .modal')).toHaveAttribute('aria-label','Technique for this exercise');
 await expect(page.locator('#oefenbeeld-body .eyebrow')).toHaveText('Technique');
 await expect(page.locator('#oefenbeeld-body .oefenbeeld-bron')).toHaveText('Illustration: Bryl Lim (Workout Guide), after Everkinetic. Adapted for this app. CC BY-SA 4.0');
 await expect(page.locator('#oefenbeeld-body .oefenbeeld-bron a').last()).toHaveAttribute('href','https://creativecommons.org/licenses/by-sa/4.0/deed.en');
 await pastInBlad(page,'modal-oefenbeeld');
 await page.locator('#modal-oefenbeeld').getByRole('button',{name:'Close',exact:true}).click();

 // De historiek achter het agenda-icoon.
 await blad.locator('#knop-historiek').click();
 await expect(page.locator('#modal-historiek .modal')).toHaveAttribute('aria-label','History of this exercise');
 await expect(page.locator('#historiek-body .eyebrow')).toHaveText('History');
 await expect(page.locator('#historiek-body .titel')).toHaveText('Bench Press (Barbell)');
 await expect(page.locator('#historiek-body .historiek-record')).toHaveText(`Heaviest set8 × 15 kg on ${eerder}`);
 await expect(page.locator('#historiek-body .historiek-sessie .datum')).toHaveText(eerder);
 await expect(page.locator('#historiek-body .historiek-sessie .sets')).toHaveText('8 × 15 kg · RPE 7');
 await pastInBlad(page,'modal-historiek');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-historiek');});
 await page.locator('#modal-historiek').getByRole('button',{name:'Close',exact:true}).click();

 // Een oefening wisselen: het venster in het Engels, zoeken op de Engelse én de Nederlandse spiergroep.
 await blad.locator('#knop-wissel').click();
 await expect(page.locator('#modal-wissel .modal')).toHaveAttribute('aria-label','Swap exercise');
 await expect(page.locator('#wissel-body .eyebrow')).toHaveText('Swap exercise');
 await expect(page.locator('#wissel-body .zoek-blad-kop')).toHaveText('Choose an alternative');
 await expect(page.locator('#wissel-body .zoek-blad-bij')).toHaveText('Replaces Bench Press (Barbell) for today. The same sets and reps still apply.');
 await expect(page.locator('#wissel-body .zoek-blad-bij strong')).toHaveText('Bench Press (Barbell)');
 await expect(page.locator('#wissel-zoek')).toHaveAttribute('placeholder','Search by name, muscle or equipment');
 expect(await page.locator('#wissel-zoek').evaluate(v=>parseFloat(getComputedStyle(v).fontSize))).toBeGreaterThanOrEqual(16);
 // Zoeken op de Engelse naam van een spiergroep: de oefening met dat woord in haar naam staat bovenaan (dat mag een
 // rekoefening zijn), en de oefeningen van de groep zelf staan erbij. "kuiten" vindt er evenveel.
 await page.locator('#wissel-zoek').fill('calves');
 await expect(page.locator('#wissel-lijst .wissel-item .naam').first()).toHaveText(/calves/i);
 expect((await page.locator('#wissel-lijst .wissel-item .sub').allInnerTexts()).filter(tekst=>/^calves/.test(tekst)).length).toBeGreaterThan(5);
 const metEngels=await page.locator('#wissel-lijst .wissel-item').count();
 await page.locator('#wissel-zoek').fill('kuiten');
 await expect(page.locator('#wissel-lijst .wissel-item')).toHaveCount(metEngels);
 await expect(page.locator('#wissel-lijst .wissel-item').first()).toHaveAttribute('aria-label',/^Choose /);
 await pastInBlad(page,'modal-wissel');
 await page.locator('#wissel-zoek').fill('zzzz');await expect(page.locator('#wissel-lijst .leeg')).toHaveText('No exercise found.');
 // Wisselen en terugzetten.
 await page.locator('#wissel-zoek').fill('Incline Dumbbell Press');
 await page.locator('#wissel-lijst .wissel-item').first().click();
 await expect(blad.locator('.titel')).toHaveText('Incline Dumbbell Press');
 await expect(blad.locator('.wissel-banner')).toHaveText(/^\s*Swapped\s*Original: Bench Press \(Barbell\)\s*Undo\s*$/);
 await expect(blad.locator('.coach-note-compact .lbl')).toHaveText('Coach · original Bench Press (Barbell)');
 await expect(blad.locator('p.stil')).toHaveText('You swapped the exercise. The target and coach note belong to the original programme.');
 await pastInBlad(page,'modal-oefening');
 await page.getByRole('button',{name:'Save and close',exact:true}).click();
 await expect(kaart.locator('.wissel-tag')).toHaveText('swapped');
 await noOverflow(page);
 await kaart.click();
 await blad.locator('#wissel-terug').click();
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');

 // --- Loggen en afronden ---
 // Eén set te zwaar: de melding komt in het Engels, met de naam van de oefening zoals ze is.
 await page.getByLabel('Set 1 reps',{exact:true}).fill('8');await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('2000');
 await page.getByRole('button',{name:'Save and close',exact:true}).click();
 await expect(kaart).toHaveAttribute('aria-label','Log Bench Press (Barbell), 1 of 2 sets completed');
 await expect(page.locator('#knop-afronden')).toHaveText('Finish with 1 set (not everything completed)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Bench Press (Barbell), set 1: Weight: use a number between 0 and 1500.');
 await noOverflow(page);
 await kaart.click();
 await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('20');
 await page.getByLabel('Set 2 reps',{exact:true}).fill('8');await page.getByLabel('Set 2 weight in kilograms',{exact:true}).fill('20');
 await page.getByRole('button',{name:'Save and close',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Finish with 2 sets (not everything completed)');
 // Cardio: minuten en kilometers; de vorige prestatie is er nog niet.
 await page.locator('[data-exercise-index="1"]').click();
 await expect(blad.locator('.eyebrow')).toHaveText('Exercise 2 of 2');
 await expect(blad.locator('.titel')).toHaveText('Lopen');
 await expect(blad.locator('.set-rij.kop')).toHaveText('MinKmRPE');
 await expect(blad.locator('.media-tekst .sub')).toHaveText(/^cardio/);
 await expect(blad.locator('.vorige-compact')).toHaveText('Last timeNo entry yet');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 minutes','Set 1 kilometres','Set 1 RPE']);
 await blad.locator('#knop-historiek').click();
 await expect(page.locator('#historiek-body .leeg')).toHaveText('You have not logged this exercise yet. After your first time, your progress will appear here.');
 await page.locator('#modal-historiek').getByRole('button',{name:'Close',exact:true}).click();
 await page.getByLabel('Set 1 minutes',{exact:true}).fill('20');await page.getByLabel('Set 1 kilometres',{exact:true}).fill('4.2');
 await page.getByRole('button',{name:'Save and close',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Finish workout (3 sets)');
 await smal(page,()=>noOverflow(page));
 await page.locator('#knop-afronden').click();

 // --- Het blad na de workout, met een record ---
 const klaar=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(klaar).toBeVisible({timeout:15000});
 await expect(klaar).toHaveAttribute('aria-label','Workout finished');
 await expect(klaar.locator('.eyebrow')).toHaveText('Workout finished');
 await expect(klaar.locator('#klaar-titel')).toHaveText('Voeding');
 await expect(klaar.locator('.klaar-aantal')).toHaveText('2 exercises done');
 await expect(klaar.locator('.spierkaart-svg').first()).toHaveAttribute('aria-label','Front of the body');
 await expect(klaar.locator('.spierkaart-svg').last()).toHaveAttribute('aria-label','Back of the body');
 const records=klaar.locator('.klaar-records');
 await expect(records).toHaveAttribute('aria-label','New record');
 await expect(records.locator('.klaar-records-kop')).toHaveText('New record');
 await expect(records.locator('.klaar-record strong')).toHaveText('Bench Press (Barbell)');
 await expect(records.locator('[data-soort="gewicht"]')).toHaveText('Weight 20 kg × 8 was 15 kg');
 await expect(records.locator('[data-soort="volume"]')).toHaveText('Volume 320 kg was 120 kg');
 await expect(records.locator('.klaar-confetti i')).toHaveCount(14);
 await expect(klaar.locator('#klaar-knop')).toHaveText('Done');
 expect(Math.round((await klaar.locator('#klaar-knop').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await expect(page.locator('#modal-klaar .modal-sluit')).toHaveAttribute('aria-label','Close');
 await expect(page.locator('#melding')).toHaveText('Workout saved: 3 sets.');
 // De vaste tekst van het blad is Engels. (De namen van de spieren horen bij het woordenboek van Progressie.)
 expect(await klaar.evaluate(el=>[...el.querySelectorAll('.eyebrow,.klaar-aantal,.klaar-records,#klaar-knop')].map(x=>x.innerText).join(' '))).not.toMatch(/afgerond|gedaan|Nieuw|Gewicht|Klaar/);
 await noOverflow(page);await pastInBlad(page,'modal-klaar');
 await beeld(page,'taal2-workout-klaar-en');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-klaar');});
 await klaar.locator('#klaar-knop').click();

 // --- Het beginscherm: de bevestiging en het record dat de workoutpagina klaarzette ---
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 await expect(page.locator('.home-workout-confirmed')).toHaveText('✓ Workout finished and saved. Well done.',{timeout:15000});
 await expect(page.locator('.home-workout-records')).toHaveText('New recordBench Press (Barbell) · Heaviest set · 20 kg × 8');
 await noOverflow(page);

 // Wat bewaard is, hangt niet van de taal af: de namen zoals ze in het schema en de oefenlijst staan.
 const rijen=check(await en.db.from('workout_logs').select('log_date,data').order('log_date',{ascending:false}));
 expect(rijen.length).toBe(2);
 expect(rijen[0].data.workout_name).toBe('Voeding');
 expect(rijen[0].data.sets.map(s=>[s.exercise_name,s.set_num,s.reps??s.duration_min,s.weight_kg??s.distance_km,s.notes,s.original_exercise_name])).toEqual([['Bench Press (Barbell)',1,8,20,'',''],['Bench Press (Barbell)',2,8,20,'',''],['Lopen',1,20,4.2,'','']]);

 // Terug op de workout: opgeslagen, met de knop voor een tweede sessie.
 await page.goto(origin+en.workoutUrl);
 await expect(page.locator('#knop-afronden')).toHaveText('Workout saved');
 await expect(page.locator('#new-workout-session')).toHaveText('Log another session');
 await expect(page.locator('[data-exercise-index="0"]')).toHaveAttribute('aria-label','Log Bench Press (Barbell), 2 of 2 sets completed');
 await noOverflow(page);
 // Een workout of een schema dat niet bestaat.
 await page.goto(`${origin}/app/workout.html?program=${en.program.program_id}&workout=bestaat-niet`);
 await expect(page.locator('#inhoud .kaart.leeg')).toHaveText('Workout not found in this programme.');
 await page.goto(`${origin}/app/workout.html?program=bestaat-niet&workout=w1`);
 await expect(page.locator('#inhoud .kaart.leeg')).toHaveText('Programme not found.');
 await page.goto(`${origin}/app/programma.html?id=bestaat-niet`);
 await expect(page.locator('#melding')).toHaveText('Programme not found.');
 // Het woordenboek van dit deel is opgehaald, en alleen woordenboeken.
 expect(opgevraagd).toContain('/assets/i18n/en-workout.js');
 expect(fouten).toEqual([]);
});

test('Engels met een gewisselde oefening: de notitie voor de coach blijft Nederlands in de databank',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,en);
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
 await page.goto(origin+en.workoutUrl);
 // Een verse browser kent de afgeronde sessie van de vorige test niet: dit wordt een tweede training van vandaag.
 await expect(page.locator('#knop-afronden')).toHaveText('Log at least 1 set first');
 await page.locator('[data-exercise-index="0"]').click();
 await page.locator('#knop-wissel').click();
 await page.locator('#wissel-zoek').fill('Incline Dumbbell Press');
 await page.locator('#wissel-lijst .wissel-item').first().click();
 await page.getByLabel('Set 1 reps',{exact:true}).fill('10');await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('12.5');
 await page.locator('.oefening-extra summary').click();await page.locator('#oefening-notitie').fill('Felt fine');
 await page.getByRole('button',{name:'Save and close',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Finish with 1 set (not everything completed)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Workout saved: 1 set.',{timeout:15000});
 const klaar=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(klaar.locator('.klaar-aantal')).toHaveText('1 exercise done',{timeout:15000});
 await expect(klaar.locator('.klaar-records')).toHaveCount(0);
 const rijen=check(await en.db.from('workout_logs').select('id,data').order('id',{ascending:false}));
 expect(rijen.length).toBe(3);
 expect(rijen[0].data.sets).toEqual([expect.objectContaining({exercise_name:'Incline Dumbbell Press',reps:10,weight_kg:12.5,notes:'[Gewisseld van: Bench Press (Barbell)] Felt fine',original_exercise_name:'Bench Press (Barbell)'})]);
 expect(fouten).toEqual([]);
});
