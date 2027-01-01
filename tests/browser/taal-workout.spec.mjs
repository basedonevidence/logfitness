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

// Taalkeuze Nederlands/Engels, fase 2 deel B (18/11/2026): Training, de training zelf en het blad na het afronden. Na
// de keuze English staan ze in het Engels, terwijl de naam van het schema, de training en de oefeningen en de tip van de
// coach blijven zoals ze zijn. Op 22/12/2026 herschreven met de schermen van versie 1.1 (nrs. 1, 5, 9, 18 en 23).
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,nl,en;
const opgevraagd=[];
const COACH_NOTITIE='Schouders laag houden.\nTempo rustig, zoals afgesproken.';
const eerder=new Date(Date.now()-3*864e5).toISOString().slice(0,10);
// Zoals de app een dag schrijft: "19 december", of "19 December" in het Engels, met het jaar erbij als het niet dit jaar was.
const dagMaand=code=>new Date(`${eerder}T12:00:00`).toLocaleDateString(code,{day:'numeric',month:'long',...(eerder.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})});

async function account(name){
 const email=`taal2-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 // Een schema waarvan de coach de workout "Voeding" noemde (een woord dat ook in het woordenboek staat), met een
 // krachtoefening met notitie en een cardio-oefening. Eén eerdere, lichtere training: vandaag wordt een record.
 const program={program_id:`taal2-${randomUUID()}`,program_name:'Schema van de coach',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Voeding',workout_focus:'Kracht en techniek',duration_min:45,rpe_range:'7',exercises:[
  {exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:2,reps_target:'8',weight_target_kg:20,rest_seconds:60,rpe_target:7,notes:COACH_NOTITIE},
  {exercise_id:'ex_10826',exercise_name:'Lopen (Duurloop)',sets:1,reps_target:'20',weight_target_kg:null,notes:''},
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

const SLUIT_NL='Terug naar het overzicht',SLUIT_EN='Back to the overview';
const naarOverzicht=(page,naam)=>page.getByRole('button',{name:naam,exact:true}).click();

test('Nederlands, ook in een Engelstalige browser: de volgende training, een training loggen, de historiek en het blad',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,nl);await page.goto(`${origin}/app/programma.html`);
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 // Eén programma: de lijst valt weg, de volgende training staat er meteen (22/12/2026).
 await expect(page.locator('#titel')).toHaveText('Training');
 await expect(page).toHaveTitle('Training · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 // Een tabblad heeft geen terugknop (22/12/2026).
 await expect(page.locator('#terug')).toBeHidden();
 await expect(page.locator('#subtitel')).toHaveText('Schema van de coach');
 await expect(page.locator('.volgende-training .k')).toHaveText('Je volgende training');
 await expect(page.locator('#volgende-naam')).toHaveText('Voeding');
 await expect(page.locator('.volgende-training .d')).toHaveText('2 oefeningen, ongeveer 45 minuten');
 await noOverflow(page);
 // De lijst met alle programma's staat erachter, en een programma opent er.
 await page.locator('.alle-programmas').click();
 await expect(page.locator('#titel')).toHaveText('Alle programma’s');
 await expect(page.locator('.prog-actief .naam')).toHaveText('Schema van de coach');
 await expect(page.locator('.prog-actief .sub')).toHaveText('1 training');
 await page.locator('.prog-actief').click();
 await expect(page.locator('#volgende-naam')).toHaveText('Voeding');

 await page.getByRole('link',{name:'Start Voeding',exact:true}).click();
 await expect(page.locator('#titel')).toHaveText('Voeding');
 await expect(page).toHaveTitle('Training · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('#terug')).toHaveText('Training');
 await expect(page.locator('#subtitel')).toHaveText('Kracht en techniek, ongeveer 45 minuten');
 const kaart=page.locator('[data-exercise-index="0"]');
 await expect(kaart).toHaveAttribute('aria-label','Bench Press (Barbell) loggen, 2 sets van 8, met 20 kg, 0 van 2 sets gedaan');
 await expect(kaart.locator('.doel')).toHaveText('2 sets van 8, met 20 kg');
 await expect(page.locator('#knop-verder')).toHaveText('Begin met Bench Press (Barbell)');
 // Nog geen set: er is niets af te ronden, dus ook geen grijze knop.
 await expect(page.locator('#knop-afronden')).toBeHidden();
 expect(await page.locator('.modal-sluit').evaluateAll(n=>n.map(k=>k.getAttribute('aria-label')))).toEqual(Array(4).fill('Sluiten'));

 // Het blad van de oefening.
 await page.locator('#knop-verder').click();
 await expect(page.locator('#modal-oefening .modal')).toHaveAttribute('aria-label','Oefening loggen');
 const blad=page.locator('#oefening-body');
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');
 // Onder de naam staan de spieren; het doel staat enkel nog in de lijst van de training (23/12/2026).
 await expect(blad.locator('.oefenblad-onder')).toHaveText(['Borst, triceps, schouders']);
 expect(await blad.innerText()).not.toMatch(/2 sets van 8|7 van 10/);
 await expect(blad.locator('#knop-oefenbeeld')).toHaveText('Uitleg');
 await expect(blad.locator('#knop-oefenbeeld')).toHaveAttribute('aria-label','Uitleg bij Bench Press (Barbell)');
 await expect(blad.locator('.oefenblad-tip')).toHaveText(`Tip van je coach: ${COACH_NOTITIE}`);
 await expect(blad.locator('.vorige-wanneer')).toHaveText(`Vorige keer, ${dagMaand('nl-BE')}`);
 await expect(blad.locator('.vorige-sets')).toHaveText('15 kg × 8');
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('aria-label','Alle vorige keren van Bench Press (Barbell)');
 await expect(blad.locator('#knop-zelfde')).toHaveText('Zelfde invullen');
 await expect(blad.locator('.set-rij.kop')).toHaveText('SetHerhalingenKgHoe zwaar');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 herhalingen','Set 1 gewicht in kilogram','Set 1 hoe zwaar','Set 2 herhalingen','Set 2 gewicht in kilogram','Set 2 hoe zwaar']);
 await expect(blad.locator('#knop-volgende')).toHaveText('Volgende: Lopen (Duurloop)');
 await expect(blad.locator('.oefenblad-voet button')).toHaveText(['+ Set','Notitie','Wissel oefening','Overzicht']);
 // De notitie staat er pas na een tik, en heeft een naam voor wie de telefoon laat voorlezen.
 await expect(blad.locator('#oefening-notitie')).toBeHidden();
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('aria-label','Notitie bij deze oefening');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('placeholder','Bijvoorbeeld: voelde zwaar');
 // Rust staat nergens, ook niet als ze in het schema staat.
 expect(await blad.innerText()).not.toMatch(/\brust(tijd)?\b|60 sec|RPE/i);
 // De historiek achter het agenda-icoon.
 await blad.locator('#knop-historiek').click();
 await expect(page.locator('#modal-historiek .modal')).toHaveAttribute('aria-label','Historiek van deze oefening');
 await expect(page.locator('#historiek-body .sub')).toHaveText('Vorige keren');
 await expect(page.locator('#historiek-body .historiek-record')).toHaveText(`Je zwaarste set, ${dagMaand('nl-BE')}15 kg × 8`);
 await page.locator('#modal-historiek .modal-sluit').click();
 // Een andere oefening: wat erop lijkt staat bovenaan, daaronder zoeken in de volledige lijst.
 await blad.locator('#knop-wissel').click();
 await expect(page.locator('#wissel-body .zoek-blad-kop')).toHaveText('Wissel oefening');
 await expect(page.locator('#wissel-body p.zoek-blad-bij')).toHaveText('In plaats van Bench Press (Barbell), enkel vandaag.');
 await expect(page.locator('.lijkt-hierop h3')).toHaveText('Lijkt hierop');
 await expect(page.locator('#wissel-zoek')).toHaveAttribute('placeholder','Zoek op naam, spier of materiaal');
 await expect(page.locator('#wissel-zoek')).toHaveAttribute('aria-label','Zoek een oefening op naam, spier of materiaal');
 await page.locator('#wissel-zoek').fill('zzzz');await expect(page.locator('#wissel-lijst .leeg')).toHaveText('Niets gevonden. Probeer een ander woord, bijvoorbeeld een spier of een toestel.');
 await page.locator('#modal-wissel .modal-sluit').click();

 // Loggen en afronden: een set met een onmogelijk gewicht zegt meteen wat er in het vak hoort.
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('2000');
 await page.getByLabel('Set 1 hoe zwaar',{exact:true}).focus();
 await expect(page.locator('#set-fout-0')).toHaveText('Typ het gewicht in kg, bijvoorbeeld 42,5.');
 await naarOverzicht(page,SLUIT_NL);
 await expect(page.locator('#knop-afronden')).toHaveText('Training afronden (1 set)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Bench Press (Barbell), set 1: Typ het gewicht in kg, bijvoorbeeld 42,5.');
 await expect(page.locator('#knop-verder')).toHaveText('Verder met Bench Press (Barbell)');
 await kaart.click();
 await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('20');
 // Set 2: herhalingen zonder gewicht. Het vak krijgt een gele rand, het grijze cijfer van vorige keer blijft staan, en de
 // app vult zelf niets in.
 const reps2=page.getByLabel('Set 2 herhalingen',{exact:true});await reps2.fill('8');
 const kg2=page.getByLabel('Set 2 gewicht in kilogram',{exact:true});
 await expect(kg2).toHaveClass(/ontbreekt/);await expect(kg2).toHaveAttribute('placeholder','15');await expect(kg2).toHaveValue('');
 // De dikke gele rand staat enkel op het vak waar je in typt, en het voorbeeld ernaast is even groot maar duidelijk zachter dan
 // het getypte cijfer (een klant vergiste zich telkens, 24/12/2026). Pas uit de set krijgt wat ontbreekt een dunne gele rand.
 const rand=vak=>expect.poll(()=>vak.evaluate(el=>{const s=getComputedStyle(el);return `${s.borderLeftWidth} ${s.borderLeftColor} ${s.outlineStyle}`;}));
 const letter=(vak,deel)=>vak.evaluate((el,deel)=>{const s=getComputedStyle(el,deel);return `${s.color} ${s.fontSize}`;},deel);
 await expect(reps2).toBeFocused();await rand(reps2).toBe('2px rgb(249, 212, 65) none');await rand(kg2).toBe('1px rgb(56, 56, 56) none');
 expect(await letter(reps2)).toBe('rgb(255, 255, 255) 19px');expect(await letter(kg2,'::placeholder')).toBe('rgb(117, 117, 117) 19px');
 await kg2.focus();await rand(kg2).toBe('2px rgb(249, 212, 65) none');await rand(reps2).toBe('1px rgb(56, 56, 56) none');
 await page.getByLabel('Set 1 hoe zwaar',{exact:true}).focus();await rand(kg2).toBe('1px rgb(249, 212, 65) none');
 // Naar de cardio-oefening: minuten en kilometers, en geen kilo's.
 await blad.locator('#knop-volgende').click();
 await expect(blad.locator('.titel')).toHaveText('Lopen (Duurloop)');
 await expect(blad.locator('.set-rij.kop')).toHaveText('SetMinutenKmHoe zwaar');
 await expect(blad.locator('.oefenblad-nog-niet')).toHaveText('Nog geen vorige keer.');
 await page.getByLabel('Set 1 minuten',{exact:true}).fill('20');await page.getByLabel('Set 1 kilometers',{exact:true}).fill('4,2');
 // De laatste oefening rondt af. De set zonder gewicht verdwijnt niet stil: de app vraagt ernaar.
 await expect(blad.locator('#knop-volgende')).toHaveText('Training afronden');
 await blad.locator('#knop-volgende').click();
 const vraag=page.locator('dialog.set-vraag[open]');
 await expect(vraag.locator('h2')).toHaveText('Set 2 heeft nog geen gewicht');
 await expect(vraag.locator('.set-vraag-regel')).toHaveText('Bench Press (Barbell), 8 herhalingen.');
 await expect(vraag.locator('button')).toHaveText(['Sluiten','Bewaren en afronden','Set weglaten']);
 await vraag.locator('input').fill('20');await vraag.getByRole('button',{name:'Bewaren en afronden',exact:true}).click();
 const klaar=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(klaar).toBeVisible({timeout:15000});
 await expect(klaar).toHaveAttribute('aria-label','Training afgerond');
 await expect(klaar.locator('.eyebrow')).toHaveText('Training afgerond');
 await expect(klaar.locator('#klaar-titel')).toHaveText('Voeding');
 await expect(klaar.locator('.klaar-aantal')).toHaveText('2 oefeningen gedaan');
 await expect(klaar.locator('.klaar-records-kop')).toHaveText('Nieuw record');
 await expect(klaar.locator('[data-soort="gewicht"]')).toHaveText('Zwaarste set: 20 kg × 8. Je vorige record was 15 kg.');
 await expect(klaar.locator('[data-soort="volume"]')).toHaveText('Meeste volume: 320 kg. Je vorige record was 120 kg.');
 await expect(klaar.locator('.klaar-spier').first()).toHaveText('Borst');
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 3 sets.');
 await noOverflow(page);
 await klaar.getByRole('button',{name:'Klaar'}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 await expect(page.locator('.home-workout-records')).toHaveText('Nieuw recordBench Press (Barbell) · Zwaarste set: 20 kg × 8. Je vorige record was 15 kg.',{timeout:15000});
 // Terug op de training: bewaard, met de knop voor een tweede sessie.
 await page.goto(origin+nl.workoutUrl);
 await expect(page.locator('#melding')).toHaveText('Deze training is bewaard.');
 await expect(page.locator('#knop-afronden')).toBeHidden();
 await expect(page.locator('#new-workout-session')).toHaveText('Nog een sessie registreren');
 // Een training die niet bestaat: één zin en een knop naar de trainingen die er wel zijn.
 await page.goto(`${origin}/app/workout.html?program=${nl.program.program_id}&workout=bestaat-niet`);
 await expect(page.locator('#inhoud .training-leeg')).toHaveText('Training niet gevonden in dit programma.');
 await expect(page.locator('#inhoud .knop')).toHaveText('Naar je trainingen');
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBeNull();
 expect(fouten).toEqual([]);
});

test('na de keuze English: het programma, een training loggen, de historiek, afronden en het blad met een record staan in het Engels; wat de coach schreef niet',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,en);
 // De keuze zelf: de knop English op Meer.
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('.mdk-brandbar .taalknop button[data-taal="en"]').click();
 await expect(page.locator('main h1')).toHaveText('More');
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBe('en');

 // --- Training: de volgende training, en de lijst erachter ---
 await page.goto(`${origin}/app/programma.html`);
 await expect(page.locator('.volgende-training .k')).toHaveText('Your next workout');
 await expect(page.locator('#titel')).toHaveText('Training');
 await expect(page).toHaveTitle('Training · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 // Een tabblad heeft geen terugknop (22/12/2026).
 await expect(page.locator('#terug')).toBeHidden();
 // De naam van het schema en van de training zijn van de coach. De training heet "Voeding" omdat de coach haar zo
 // noemde: dat blijft staan, ook al kent het woordenboek het woord.
 await expect(page.locator('#subtitel')).toHaveText('Schema van de coach');
 await expect(page.locator('#volgende-naam')).toHaveText('Voeding');
 await expect(page.locator('.volgende-training .d')).toHaveText('2 exercises, about 45 minutes');
 await expect(page.locator('.volgende-training .knop')).toHaveText('Start');
 await expect(page.locator('.alle-programmas')).toHaveText('All programmes');
 expect(await page.locator('main').innerText()).not.toMatch(/volgende|oefening|ongeveer|minuten|programma’s/);
 await noOverflow(page);
 await beeld(page,'taal2-programma-en');
 await smal(page,()=>noOverflow(page));
 await page.locator('.alle-programmas').click();
 await expect(page.locator('#titel')).toHaveText('All programmes');
 await expect(page.locator('.prog-actief .naam')).toHaveText('Schema van de coach');
 await expect(page.locator('.prog-actief .sub')).toHaveText('1 workout');
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await page.locator('.prog-actief').click();

 // --- De training ---
 await page.getByRole('link',{name:'Start Voeding',exact:true}).click();
 await expect(page.locator('#titel')).toHaveText('Voeding');
 await expect(page).toHaveTitle('Training · MDK Loggen');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('#terug')).toHaveText('Training');
 await expect(page.locator('#subtitel')).toHaveText('Kracht en techniek, about 45 minutes');
 const kaart=page.locator('[data-exercise-index="0"]');
 await expect(kaart).toHaveAttribute('aria-label','Log Bench Press (Barbell), 2 sets of 8, at 20 kg, 0 of 2 sets done');
 await expect(kaart.locator('.naam')).toHaveText('Bench Press (Barbell)');
 await expect(kaart.locator('.doel')).toHaveText('2 sets of 8, at 20 kg');
 await expect(page.locator('[data-exercise-index="1"] .naam')).toHaveText('Lopen (Duurloop)');
 await expect(page.locator('#knop-verder')).toHaveText('Start with Bench Press (Barbell)');
 await expect(page.locator('#knop-afronden')).toBeHidden();
 expect(await page.locator('.modal-sluit').evaluateAll(n=>n.map(k=>k.getAttribute('aria-label')))).toEqual(Array(4).fill('Close'));
 expect(Math.round((await page.locator('#knop-verder').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await noOverflow(page);
 await beeld(page,'taal2-workout-en');
 await smal(page,()=>noOverflow(page));

 // --- Het blad van een oefening ---
 await kaart.click();
 await expect(page.locator('#modal-oefening .modal')).toHaveAttribute('aria-label','Log exercise');
 const blad=page.locator('#oefening-body');
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');
 await expect(blad.locator('.oefenblad-onder')).toHaveText(['Chest, triceps, shoulders']);
 expect(await blad.innerText()).not.toMatch(/2 sets of 8|7 out of 10/);
 await expect(blad.locator('#knop-oefenbeeld')).toHaveText('How to');
 await expect(blad.locator('#knop-oefenbeeld')).toHaveAttribute('aria-label','How to do Bench Press (Barbell)');
 // De tip van de coach blijft letterlijk staan.
 await expect(blad.locator('.oefenblad-tip')).toHaveText(`Tip from your coach: ${COACH_NOTITIE}`);
 await expect(blad.locator('.vorige-wanneer')).toHaveText(`Last time, ${dagMaand('en-GB')}`);
 await expect(blad.locator('.vorige-sets')).toHaveText('15 kg × 8');
 await expect(blad.locator('#knop-historiek')).toHaveAttribute('aria-label','All earlier sessions of Bench Press (Barbell)');
 await expect(blad.locator('#knop-zelfde')).toHaveText('Fill in the same');
 await expect(blad.locator('.set-rij.kop')).toHaveText('SetRepsKgHow hard');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 reps','Set 1 weight in kilograms','Set 1 how hard','Set 2 reps','Set 2 weight in kilograms','Set 2 how hard']);
 // De grijze voorbeelden: de set van vorige keer, en waar die er toen niet was, de laatste van toen.
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('placeholder')))).toEqual(['8','15','1 to 10','8','15','1 to 10']);
 await expect(blad.locator('#knop-volgende')).toHaveText('Next: Lopen (Duurloop)');
 await expect(blad.locator('.oefenblad-voet button')).toHaveText(['+ Set','Note','Swap exercise','Overview']);
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('aria-label','Note for this exercise');
 await expect(blad.locator('#oefening-notitie')).toHaveAttribute('placeholder','For example: felt heavy');
 expect(await blad.innerText()).not.toMatch(/Oefening|Vorige|Notitie|Volgende|Hoe zwaar|Zelfde|sets van/);
 // Elke invoer minstens 16 px, elke knop van het blad minstens 44 px hoog.
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>parseFloat(getComputedStyle(v).fontSize)).every(px=>px>=16))).toBe(true);
 for(const knop of ['#knop-oefenbeeld','#knop-historiek','#knop-zelfde','#knop-volgende','#knop-set-erbij','#knop-notitie','#knop-wissel','.oefenblad-voet [data-sluit]'])expect(Math.round((await blad.locator(knop).boundingBox()).height),knop).toBeGreaterThanOrEqual(44);
 await noOverflow(page);await pastInBlad(page,'modal-oefening');
 await beeld(page,'taal2-workout-oefening-en');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-oefening');});

 // Een set erbij en weer weg.
 await blad.locator('#knop-set-erbij').click();
 await expect(page.getByLabel('Set 3 reps',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Remove set 3',exact:true}).click();
 await expect(blad.locator('#set-lijst .set-rij')).toHaveCount(2);

 // De uitleg: de video met de Engelse tekst eronder.
 await blad.locator('#knop-oefenbeeld').click();
 await expect(page.locator('#modal-oefenbeeld .modal')).toHaveAttribute('aria-label','How to do this exercise');
 await expect(page.locator('#oefenbeeld-body .titel')).toHaveText('Bench Press (Barbell)');
 await expect(page.locator('#modal-oefenbeeld video.oefenvideo')).toHaveCount(1);
 await expect(page.locator('#oefenbeeld-body')).toContainText('How to do it');
 expect(await page.locator('#oefenbeeld-body').innerText()).not.toMatch(/Zo doe je het|Let op|Spieren|Materiaal/);
 await pastInBlad(page,'modal-oefenbeeld');
 await page.locator('#modal-oefenbeeld').getByRole('button',{name:'Close',exact:true}).click();

 // De historiek achter het agenda-icoon.
 await blad.locator('#knop-historiek').click();
 await expect(page.locator('#modal-historiek .modal')).toHaveAttribute('aria-label','History of this exercise');
 await expect(page.locator('#historiek-body .titel')).toHaveText('Bench Press (Barbell)');
 await expect(page.locator('#historiek-body .sub')).toHaveText('Earlier sessions');
 await expect(page.locator('#historiek-body .historiek-record')).toHaveText(`Your heaviest set, ${dagMaand('en-GB')}15 kg × 8`);
 await expect(page.locator('#historiek-body .historiek-sessie .datum')).toHaveText(dagMaand('en-GB'));
 await expect(page.locator('#historiek-body .historiek-sessie .sets')).toHaveText('15 kg × 8');
 await expect(page.locator('#historiek-body .historiek-sessie .zwaarte')).toHaveText('How hard: 7');
 await pastInBlad(page,'modal-historiek');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-historiek');});
 await page.locator('#modal-historiek').getByRole('button',{name:'Close',exact:true}).click();

 // Een andere oefening: het venster in het Engels, zoeken op de Engelse én de Nederlandse spiergroep.
 await blad.locator('#knop-wissel').click();
 await expect(page.locator('#modal-wissel .modal')).toHaveAttribute('aria-label','Swap exercise');
 await expect(page.locator('#wissel-body .zoek-blad-kop')).toHaveText('Swap exercise');
 await expect(page.locator('#wissel-body p.zoek-blad-bij')).toHaveText('Instead of Bench Press (Barbell), today only.');
 await expect(page.locator('.lijkt-hierop h3')).toHaveText('Similar exercises');
 const lijkt=await page.locator('.lijkt-hierop .wissel-item').count();expect(lijkt).toBeGreaterThanOrEqual(3);expect(lijkt).toBeLessThanOrEqual(5);
 await expect(page.locator('#wissel-zoek')).toHaveAttribute('placeholder','Search by name, muscle or equipment');
 expect(await page.locator('#wissel-zoek').evaluate(v=>parseFloat(getComputedStyle(v).fontSize))).toBeGreaterThanOrEqual(16);
 // Zoeken op de Engelse naam van een spiergroep: de oefening met dat woord in haar naam staat bovenaan (dat mag een
 // rekoefening zijn), en de oefeningen van de groep zelf staan erbij. "kuiten" vindt er evenveel.
 await page.locator('#wissel-zoek').fill('calves');
 await expect(page.locator('#wissel-lijst .wissel-item .naam').first()).toHaveText(/calf|calves/i);
 expect((await page.locator('#wissel-lijst .wissel-item .sub').allInnerTexts()).filter(tekst=>/^calves/i.test(tekst)).length).toBeGreaterThan(5);
 const metEngels=await page.locator('#wissel-lijst .wissel-item').count();
 await page.locator('#wissel-zoek').fill('kuiten');
 await expect(page.locator('#wissel-lijst .wissel-item')).toHaveCount(metEngels);
 await expect(page.locator('#wissel-lijst .wissel-item').first()).toHaveAttribute('aria-label',/^Choose /);
 await pastInBlad(page,'modal-wissel');
 await page.locator('#wissel-zoek').fill('zzzz');await expect(page.locator('#wissel-lijst .leeg')).toHaveText('Nothing found. Try another word, for example a muscle or a machine.');
 // Wisselen en terugzetten.
 await page.locator('#wissel-zoek').fill('Incline Dumbbell Press');
 await page.locator('#wissel-lijst .wissel-item').first().click();
 await expect(blad.locator('.titel')).toHaveText('Incline Dumbbell Press');
 await expect(blad.locator('.oefenblad-wissel p')).toHaveText('Instead of Bench Press (Barbell), today only. The tip belongs to that exercise.');
 await expect(blad.locator('#wissel-terug')).toHaveText('Undo');
 await expect(blad.locator('.oefenblad-nog-niet')).toHaveText('No earlier session yet.');
 await pastInBlad(page,'modal-oefening');
 await naarOverzicht(page,SLUIT_EN);
 await expect(kaart.locator('.doel').last()).toHaveText('Instead of Bench Press (Barbell)');
 await noOverflow(page);
 await kaart.click();
 await blad.locator('#wissel-terug').click();
 await expect(blad.locator('.titel')).toHaveText('Bench Press (Barbell)');

 // --- Loggen en afronden ---
 // Eén set te zwaar: de melding komt in het Engels, met de naam van de oefening zoals ze is.
 await page.getByLabel('Set 1 reps',{exact:true}).fill('8');await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('2000');
 await naarOverzicht(page,SLUIT_EN);
 await expect(kaart).toHaveAttribute('aria-label','Log Bench Press (Barbell), 2 sets of 8, at 20 kg, 1 of 2 sets done');
 await expect(kaart.locator('.stand')).toHaveText('1 of 2');
 await expect(page.locator('#knop-verder')).toHaveText('Continue with Bench Press (Barbell)');
 await expect(page.locator('#knop-afronden')).toHaveText('Finish workout (1 set)');
 await page.locator('#knop-afronden').click();
 await expect(page.locator('#melding')).toHaveText('Bench Press (Barbell), set 1: Type the weight in kg, for example 42.5.');
 await noOverflow(page);
 await kaart.click();
 await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('20');
 await page.getByLabel('Set 2 reps',{exact:true}).fill('8');await page.getByLabel('Set 2 weight in kilograms',{exact:true}).fill('20');
 // Cardio: minuten en kilometers; de vorige keer is er nog niet.
 await blad.locator('#knop-volgende').click();
 await expect(blad.locator('.titel')).toHaveText('Lopen (Duurloop)');
 await expect(blad.locator('.set-rij.kop')).toHaveText('SetMinutesKmHow hard');
 await expect(blad.locator('.oefenblad-nog-niet')).toHaveText('No earlier session yet.');
 await expect(blad.locator('#knop-volgende')).toHaveText('Finish workout');
 expect(await blad.locator('#set-lijst input').evaluateAll(n=>n.map(v=>v.getAttribute('aria-label')))).toEqual(['Set 1 minutes','Set 1 kilometres','Set 1 how hard']);
 // Alleen kilometers: dan krijgt het vak van de minuten een gele rand (het cijfer uit het schema blijft er grijs staan), en
 // bij het afronden vraagt de app ernaar.
 await page.getByLabel('Set 1 kilometres',{exact:true}).fill('4.2');
 await expect(page.getByLabel('Set 1 minutes',{exact:true})).toHaveClass(/ontbreekt/);await expect(page.getByLabel('Set 1 minutes',{exact:true})).toHaveAttribute('placeholder','20');
 await naarOverzicht(page,SLUIT_EN);
 await expect(page.locator('#knop-afronden')).toHaveText('Finish workout (3 sets)');
 await smal(page,()=>noOverflow(page));
 await page.locator('#knop-afronden').click();
 const vraag=page.locator('dialog.set-vraag[open]');
 await expect(vraag.locator('h2')).toHaveText('Set 1 has no minutes yet');
 await expect(vraag.locator('.set-vraag-regel')).toHaveText('Lopen (Duurloop), 4.2 km.');
 await expect(vraag.locator('button')).toHaveText(['Close','Save and finish','Leave out this set']);
 await vraag.locator('input').fill('20');await vraag.getByRole('button',{name:'Save and finish',exact:true}).click();

 // --- Het blad na de training, met een record ---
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
 await expect(records.locator('[data-soort="gewicht"]')).toHaveText('Heaviest set: 20 kg × 8. Your previous record was 15 kg.');
 await expect(records.locator('[data-soort="volume"]')).toHaveText('Most volume: 320 kg. Your previous record was 120 kg.');
 await expect(records.locator('.klaar-confetti i')).toHaveCount(14);
 await expect(klaar.locator('#klaar-knop')).toHaveText('Done');
 expect(Math.round((await klaar.locator('#klaar-knop').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await expect(page.locator('#modal-klaar .modal-sluit')).toHaveAttribute('aria-label','Close');
 await expect(page.locator('#melding')).toHaveText('Workout saved: 3 sets.');
 // De vaste tekst van het blad is Engels. (De namen van de spieren horen bij het woordenboek van Progressie.)
 expect(await klaar.evaluate(el=>[...el.querySelectorAll('.eyebrow,.klaar-aantal,.klaar-records,#klaar-knop')].map(x=>x.innerText).join(' '))).not.toMatch(/afgerond|gedaan|Nieuw|Zwaarste|vorige|Klaar/);
 await noOverflow(page);await pastInBlad(page,'modal-klaar');
 await beeld(page,'taal2-workout-klaar-en');
 await smal(page,async()=>{await noOverflow(page);await pastInBlad(page,'modal-klaar');});
 await klaar.locator('#klaar-knop').click();

 // --- Het beginscherm: de bevestiging en het record dat de trainingspagina klaarzette ---
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 await expect(page.locator('.home-workout-confirmed')).toBeVisible({timeout:15000});
 await expect(page.locator('.home-workout-records')).toHaveText('New recordBench Press (Barbell) · Heaviest set: 20 kg × 8. Your previous record was 15 kg.');
 await noOverflow(page);

 // Wat bewaard is, hangt niet van de taal af: de namen zoals ze in het schema en de oefenlijst staan.
 const rijen=check(await en.db.from('workout_logs').select('log_date,data').order('log_date',{ascending:false}));
 expect(rijen.length).toBe(2);
 expect(rijen[0].data.workout_name).toBe('Voeding');
 expect(rijen[0].data.sets.map(s=>[s.exercise_name,s.set_num,s.reps??s.duration_min,s.weight_kg??s.distance_km,s.notes,s.original_exercise_name])).toEqual([['Bench Press (Barbell)',1,8,20,'',''],['Bench Press (Barbell)',2,8,20,'',''],['Lopen (Duurloop)',1,20,4.2,'','']]);

 // Terug op de training: bewaard, met de knop voor een tweede sessie.
 await page.goto(origin+en.workoutUrl);
 await expect(page.locator('#melding')).toHaveText('This workout is saved.');
 await expect(page.locator('#new-workout-session')).toHaveText('Log another session');
 await expect(page.locator('[data-exercise-index="0"]')).toHaveAttribute('aria-label','Log Bench Press (Barbell), 2 sets of 8, at 20 kg, 2 of 2 sets done');
 await noOverflow(page);
 // Een training of een schema dat niet bestaat.
 await page.goto(`${origin}/app/workout.html?program=${en.program.program_id}&workout=bestaat-niet`);
 await expect(page.locator('#inhoud .training-leeg')).toHaveText('Workout not found in this programme.');
 await page.goto(`${origin}/app/workout.html?program=bestaat-niet&workout=w1`);
 await expect(page.locator('#inhoud .training-leeg')).toHaveText('Programme not found.');
 await page.goto(`${origin}/app/programma.html?id=bestaat-niet`);
 await expect(page.locator('#inhoud .training-leeg')).toHaveText('This programme is no longer available.');
 await expect(page.locator('#inhoud .knop')).toHaveText('All programmes');
 // Het woordenboek van dit deel is opgehaald, en alleen woordenboeken.
 expect(opgevraagd).toContain('/assets/i18n/en-workout.js');
 expect(fouten).toEqual([]);
});

test('Engels met een gewisselde oefening: de notitie voor de coach blijft Nederlands in de databank',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,en);
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
 await page.goto(origin+en.workoutUrl);
 // Een verse browser kent de afgeronde sessie van de vorige test niet: dit wordt een tweede training van vandaag.
 await expect(page.locator('#knop-verder')).toHaveText('Start with Bench Press (Barbell)');
 await expect(page.locator('#knop-afronden')).toBeHidden();
 await page.locator('[data-exercise-index="0"]').click();
 await page.locator('#knop-wissel').click();
 await page.locator('#wissel-zoek').fill('Incline Dumbbell Press');
 await page.locator('#wissel-lijst .wissel-item').first().click();
 await page.getByLabel('Set 1 reps',{exact:true}).fill('10');await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('12.5');
 await page.locator('#knop-notitie').click();await page.locator('#oefening-notitie').fill('Felt fine');
 await naarOverzicht(page,SLUIT_EN);
 await expect(page.locator('#knop-afronden')).toHaveText('Finish workout (1 set)');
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
