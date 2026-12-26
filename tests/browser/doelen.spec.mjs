// De doelen van de klant (11/12/2026, vraag van Maxime): elk doel als stippellijn bij zijn eigen grafiek, en een pagina
// "Jouw doelen" met waar je nu staat. Sinds 22/12/2026 (werklijst nr. 16) heeft elk onderwerp van Progressie zijn eigen
// pagina, in plaats van alles onder elkaar; de tests volgen die plaatsen. Op het beginscherm van de web-app blijft de knop naar Skool (beslissing van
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
let server,origin,sam,kim,noor,ditJaar;
const dag=n=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const voluit=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'long',...(iso.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'}),timeZone:'Europe/Brussels'});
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
 // Het doel telt de trainingen van dit kalenderjaar; vlak na nieuwjaar zijn dat er minder dan achttien.
 ditJaar=logs.filter(rij=>rij.log_date.slice(0,4)===today().slice(0,4)).length;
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
const titel=(page,tekst)=>expect(page.locator('.prog-kop h1')).toHaveText(tekst);

test('het beginscherm van de web-app houdt de knop naar Skool; de doelen staan op Progressie',async({page})=>{
 await open(page,sam,'/app/');
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('href','https://www.skool.com/meer-dan-krachttraining-6412/about');
 await expect(page.locator('#home-doelen')).toHaveCount(0);await expect(page.locator('.home-tegel')).toHaveCount(4);
 // Het oude adres van de doelen blijft werken.
 await page.goto(`${origin}/app/progressie.html#doelen`);
 await titel(page,'Jouw doelen');await expect(page.locator('.prog-vak--doelen .doel-rij')).toHaveCount(5);
});

test('Progressie: elk doel met zijn stand, en als stippellijn bij het gewicht, de trainingen en de voeding',async({page})=>{
 test.setTimeout(60000);
 await open(page,sam,'/app/progressie.html');
 // De kaarten noemen het doel, en één rij eronder opent alle doelen.
 await expect(page.locator('[data-kaart="gewicht"] .prog-kaart-zin')).toHaveText(/, doel 78$/);
 await expect(page.locator('[data-kaart="training"] .prog-kaart-zin')).toHaveText('zoals afgesproken');
 await expect(page.locator('[data-kaart="voeding"] .prog-kaart-zin')).toHaveText('gemiddeld per dag, doel 160');
 await expect(page.locator('.prog-kaart .mini-doel')).toHaveCount(3);
 await page.locator('.prog-klein-rij',{hasText:'Jouw doelen'}).click();await titel(page,'Jouw doelen');
 const doelen=page.locator('.prog-vak--doelen');
 await expect(doelen.locator('.doel-hoofd strong')).toHaveText(['Gewicht','Vetpercentage','Back Squat',`Trainingen ${today().slice(0,4)}`,'Stappen']);
 await expect(doelen.locator('.doel-wanneer')).toHaveText(['gisteren','gisteren','gisteren','dit jaar',voluit(dag(2))]);
 await expect(doelen.locator('.doel-cijfers b')).toHaveText(['81,1 kg','19,8 %','107,5 kg',String(ditJaar),'8.200']);
 await expect(doelen.locator('.doel-cijfers span')).toHaveText(['doel 78 kg, nog 3,1 kg','doel 15 %, nog 4,8 %','doel 120 kg, nog 12,5 kg',`doel 150, nog ${150-ditJaar}`,'doel 10.000, nog 1.800']);
 // Waar meer beter is, staat er een balk; een klant in begeleiding kan zijn doelen niet zelf aanpassen.
 await expect(doelen.locator('.doel-balk')).toHaveCount(3);
 await expect(page.locator('#doelen-aanpassen')).toHaveCount(0);await expect(page.locator('#content .prog-uitleg')).toHaveText('Je coach stelt je doelen in.');
 await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/doelen-progressie.png',fullPage:true});
 // Het doelgewicht als stippellijn in de gewichtsgrafiek, onder de laatste meting.
 await page.goto(`${origin}/app/progressie.html?deel=gewicht`);
 await expect(page.locator('.prog-doeltekst')).toHaveText('doel 78');
 const hoogteVan=async kiezer=>Number((await page.locator(kiezer).getAttribute('d')).match(/^M\S+ (-?[\d.]+)/)[1]),laatste=Number((await page.locator('.prog-lijn').getAttribute('d')).match(/ (-?[\d.]+)$/)[1]);
 expect(await hoogteVan('.prog-stippel')).toBeGreaterThan(laatste);
 await expect(page.locator('.prog-tegel')).toHaveText(/^Vetpercentage\s*19,8 %\s*1,7 minder, doel 15$/);
 // Trainingen per week met de afspraak als lijn, en het volume per week in een eigen grafiek.
 await page.goto(`${origin}/app/progressie.html?deel=training`);
 await expect(page.locator('.prog-blok').first().locator('.prog-staaflijn--doel')).toHaveCount(1);
 // Geen legende: de stippellijn zegt het zelf. Een schermlezer hoort de afspraak wel.
 await expect(page.locator('.prog-legende')).toHaveCount(0);await expect(page.locator('.prog-stap').first()).toHaveAttribute('aria-label',/\. afspraak: 3 per week$/);
 await expect(page.locator('.prog-blok h2')).toHaveText(['Trainingen per week','Totaal volume per week']);
 await expect(page.locator('.prog-feiten div').last()).toHaveText(new RegExp(`^Trainingen dit jaar\\s*${ditJaar} van 150$`));
 // De voeding: dertig dagen, waarvan twaalf met een log, met het doel en het onderhoud als lijn. Enkel het onderhoud krijgt
 // een woord uitleg: het doel staat in de tegel, en een schermlezer hoort het bij de grafiek.
 // Een dag boven het doel is roze, zoals de ring bij Voeding (D3).
 await page.goto(`${origin}/app/progressie.html?deel=voeding`);
 await expect(page.locator('.prog-tegel')).toHaveText([/doel 2\.200$/,/doel 160$/,/^Koolhydraten/,/^Vet/,/^Vezels/]);
 await page.locator('.prog-keuze[data-periode="30"]').click();
 const staven=page.locator('#voeding-beeld .prog-staaf'),boven=Array.from({length:14},(_,n)=>n).filter(n=>n!==4&&n!==9&&2050+(n%5)*90>2200).length;
 await expect(staven).toHaveCount(30);await expect(page.locator('#voeding-beeld .prog-staaf--leeg')).toHaveCount(18);
 await expect(page.locator('#voeding-beeld .prog-staaf--over')).toHaveCount(boven);
 await expect(page.locator('.prog-legende')).toHaveCount(0);await expect(page.locator('.prog-onderhoud')).toHaveText('onderhoud 2.600 kcal');
 await expect(page.locator('#voeding-beeld .prog-stap')).toHaveAttribute('aria-label',/^Calorieën per dag, gemiddeld [\d.]+ kcal, doel 2\.200 kcal$/);
 const doelY=(await page.locator('.prog-staaflijn--doel').boundingBox()).y,onderhoudY=(await page.locator('.prog-staaflijn--onderhoud').boundingBox()).y;
 expect(onderhoudY).toBeLessThan(doelY);
 // Bij eiwit is meer geen teveel: haar eigen doel als lijn, geen roze en geen onderhoud.
 await page.locator('.prog-tegel[data-stof="eiwit"]').click();
 await expect(page.locator('#voeding-beeld .prog-staaflijn')).toHaveCount(1);await expect(page.locator('.prog-staaf--over,.prog-onderhoud')).toHaveCount(0);
 await noOverflow(page);
});

test('een Kompas-lid zet zijn doelen zelf; een fout wordt gemeld en er wordt pas bewaard als alles klopt',async({page})=>{
 await open(page,kim,'/app/progressie.html');
 // De kleine rijen onder de kaarten: de doelen en het dagboek zitten zo ook achter één tik.
 await expect(page.locator('.prog-klein-rij')).toHaveText([/^Jouw doelen/,/^Mijn dagboek-data/]);
 await page.locator('.prog-klein-rij').first().click();await titel(page,'Jouw doelen');
 await expect(page.locator('.prog-stil')).toHaveText('Je hebt nog geen doel. Zet er een en volg hier hoe ver je staat.');
 await expect(page.locator('#doelen-aanpassen')).toHaveText('Stel je doelen in');
 await page.locator('#doelen-aanpassen').click();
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
 const doelen=page.locator('.prog-vak--doelen');
 await expect(doelen.locator('.doel-hoofd strong')).toHaveText(['Gewicht','Romanian Deadlift',`Trainingen ${today().slice(0,4)}`]);
 await expect(doelen.locator('.doel-cijfers b')).toHaveText(['70 kg','60 kg',dag(2).slice(0,4)===today().slice(0,4)?'1':'0']);
 await expect(doelen.locator('.doel-cijfers span').first()).toHaveText('doel 65,5 kg, nog 4,5 kg');
 await expect(page.locator('#doelen-aanpassen')).toHaveText('Pas je doelen aan');
 const rij=check(await admin.from('targets').select('*').eq('user_id',kim.user.id).single());
 expect(rij.data).toMatchObject({doel_gewicht_kg:65.5,doel_oefening:'Romanian Deadlift',doel_oefening_kg:100,doel_workouts_jaar:100,onderhoud_kcal:2100,authored_by:'client'});
});

test('Jouw doelen sluiten: is er iets gewijzigd, dan vraagt de app eerst of je wil stoppen',async({page})=>{
 await open(page,kim,'/app/progressie.html?deel=doelen');
 const knop=page.locator('#doelen-aanpassen'),venster=page.locator('#oefening-venster'),kruis=venster.getByRole('button',{name:'Sluiten'}),vraag=page.getByRole('alertdialog'),vet=venster.locator('[name=doel_vet_pct]');
 const manieren={kruisje:()=>kruis.click(),escape:()=>page.keyboard.press('Escape'),naast:()=>page.mouse.click(195,8)};
 const verder=()=>vraag.getByRole('button',{name:'Verder invullen'}).click(),rijen=async()=>check(await admin.from('targets').select('id').eq('user_id',kim.user.id)).length,vooraf=await rijen();
 await knop.click();
 await expect(kruis).toHaveAttribute('data-sluit','');const vlak=await kruis.boundingBox();expect(Math.min(vlak.width,vlak.height)).toBeGreaterThanOrEqual(44);
 // Niets gewijzigd: het venster gaat gewoon dicht.
 for(const [naam,sluit] of Object.entries(manieren)){
  if(!await venster.isVisible())await knop.click();
  await vet.focus();await sluit();await expect(venster,naam).toBeHidden();await expect(vraag,naam).toHaveCount(0);
 }
 // Iets ingevuld: het venster zegt dat het eerst vraagt (de veeg naar rechts leest dat), en verder invullen houdt alles.
 await knop.click();await expect(venster).not.toHaveAttribute('data-vraagt');await vet.fill('18');await expect(venster).toHaveAttribute('data-vraagt','');
 for(const [naam,sluit] of Object.entries(manieren)){
  await vet.focus();await sluit();
  await expect(vraag,naam).toHaveAccessibleName('Stoppen zonder te bewaren?');await expect(vraag,naam).toHaveAccessibleDescription('Wat je hier invulde, gaat verloren.');
  await expect(vraag.getByRole('button')).toHaveText(['Niet bewaren','Verder invullen']);await expect(vraag.getByRole('button',{name:'Verder invullen'})).toBeFocused();
  await verder();await expect(vraag,naam).toHaveCount(0);await expect(venster,naam).toBeVisible();await expect(vet).toHaveValue('18');
 }
 // Escape op de vraag is ook verder invullen. Wie blijft duwen, verliest niets.
 await vet.focus();
 for(let i=0;i<3;i++){await page.keyboard.press('Escape');await expect(vraag).toBeVisible();await page.keyboard.press('Escape');await expect(vraag).toHaveCount(0);await expect(venster).toBeVisible();}
 // Een tik op de rand van het venster, net naast een veld, sluit niets.
 const kader=await venster.boundingBox();await page.mouse.click(kader.x+6,kader.y+kader.height/2);await expect(vraag).toHaveCount(0);await expect(venster).toBeVisible();
 // Staat er weer wat er stond, dan valt er niets te verliezen.
 const eerst=await page.evaluate(()=>document.querySelector('[name=doel_vet_pct]').defaultValue);
 await vet.fill(eerst);await expect(venster).not.toHaveAttribute('data-vraagt');await vet.fill('18');

 // Terwijl het bewaart, doet het kruisje niets, en Escape en een tik ernaast ook niet. Lukt het bewaren niet, dan kan je weer sluiten.
 let laatLos;const wacht=new Promise(r=>{laatLos=r;});
 await page.route(/\/rest\/v1\/targets/,async route=>{if(route.request().method()!=='POST')return route.fallback();await wacht;await route.abort();});
 await venster.locator('button[type=submit]').click();await expect(kruis).toBeDisabled();
 await page.keyboard.press('Escape');await manieren.naast();await expect(venster).toBeVisible();await expect(vraag).toHaveCount(0);
 laatLos();await expect(page.locator('#doelen-status')).toHaveAttribute('data-error','true');await expect(kruis).toBeEnabled();await expect(venster).toHaveAttribute('data-vraagt','');

 // Niet bewaren: het venster is weg, er is niets bewaard en een volgende keer begint het schoon.
 await kruis.click();await noOverflow(page);await page.screenshot({path:'.local/ui-proof/doelen-stoppen.png'});
 await vraag.getByRole('button',{name:'Niet bewaren'}).click();await expect(vraag).toHaveCount(0);await expect(venster).toBeHidden();await expect(venster).not.toHaveAttribute('data-vraagt');await expect(knop).toBeFocused();expect(await rijen()).toBe(vooraf);
 await knop.click();await expect(vet).toHaveValue(eerst);await expect(venster).not.toHaveAttribute('data-vraagt');
});

test('zonder doelen en zonder Kompas: geen rij en geen formulier, enkel wie de doelen instelt',async({page})=>{
 await open(page,noor,'/app/progressie.html');
 await expect(page.locator('.prog-nieuw')).toBeVisible();await expect(page.locator('.prog-klein-rij')).toHaveCount(0);
 await page.goto(`${origin}/app/progressie.html?deel=doelen`);
 await expect(page.locator('.prog-leeg p')).toHaveText('Je coach stelt je doelen in.');await expect(page.locator('.prog-leeg .knop')).toHaveText('Naar je progressie');
 await expect(page.locator('.doel-rij,#doelen-aanpassen')).toHaveCount(0);
});
