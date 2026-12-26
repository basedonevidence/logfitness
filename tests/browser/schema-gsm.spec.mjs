// De schemabouwer op gsm (nr. 33, 22/12/2026), bij de coach en in Kompas, en de klantenlijst van het beheer (nr. 28).
// De kern: je wijzigt één ding, en al de rest van het schema staat na het bewaren letterlijk zoals het was, ook wat
// nergens in beeld komt (rusttijd, velden van een ander programma). Enkel verzonnen accounts op de lokale databank.
import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {antwoordKwijt} from '../helpers/plus-blad.mjs';

const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,coach;
async function account(naam,rol='client'){
 const email=`schema-gsm-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:naam}})).user;users.push(user);
 if(rol!=='client')check(await admin.from('profiles').update({role:rol}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email})),db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const geenOverloop=async page=>expect(await page.evaluate(()=>[document.documentElement.scrollWidth<=innerWidth+1,innerWidth])).toEqual([true,expect.any(Number)]);

// Een schema met alles wat er vandaag in kan zitten, en velden die de bouwer niet kent.
const oefening=(exercise_id,exercise_name,extra={})=>({exercise_id,exercise_name,spiergroep:'benen',equipment:'barbell',sets:3,reps_target:'6–8',rest_seconds:180,rpe_target:8,weight_target_kg:85,notes:'Zak tot je dijen vlak staan.',tempo:'3-1-1',...extra});
const schema=(extra={})=>({program_id:randomUUID(),program_name:'Full body, 3 dagen',description:'Rustig opbouwen.',status:'actief',start_date:'2026-12-01',end_date:null,weeks_total:6,workouts_per_week:3,herkomst:{bron:'proef',regels:[1,2]},workouts:[
 {workout_id:randomUUID(),workout_name:'Full Body A',workout_focus:'Squat en drukken',duration_min:60,rpe_range:'7–9',volgnummer:1,exercises:[oefening('ex_025','Back Squat'),oefening('ex_001','Bench Press (Barbell)',{weight_target_kg:62.5,rest_seconds:null,groep:'a'}),oefening('ex_034','Plank',{reps_target:'45 sec',weight_target_kg:null,rpe_target:null,notes:''})]},
 {workout_id:randomUUID(),workout_name:'Full Body B',workout_focus:'',duration_min:null,exercises:[oefening('ex_021','Romanian Deadlift',{sets:4,reps_target:'10',weight_target_kg:70})]},
],...extra});
const rijen=async wie=>check(await admin.from('programs').select('id,data').eq('user_id',wie.user.id).order('id')).map(rij=>rij.data);
/** De laatste versie is de vorige met precies die ene wijziging: niets erbij, niets weg, niets anders. */
async function enkelDit(wie,aantal,wijzig){
 await expect.poll(async()=>(await rijen(wie)).length).toBe(aantal);
 const alle=await rijen(wie),verwacht=structuredClone(alle.at(-2));await wijzig(verwacht);
 expect(alle.at(-1)).toStrictEqual(verwacht);
}
async function klantMet(naam,data,{kompas=false}={}){
 const wie=await account(naam);check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',wie.user.id));
 if(kompas)check(await admin.from('kompas_access').upsert({user_id:wie.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 check(await admin.from('programs').insert({user_id:wie.user.id,created_by:kompas?wie.user.id:coach.user.id,data}));return wie;
}
const balk=page=>page.locator('.bouw-balk'),blad=page=>page.locator('dialog.bouw-blad'),klaar=page=>blad(page).getByRole('button',{name:'Klaar',exact:true}).click();

test.beforeAll(async()=>{
 coach=await account('Lotte','coach');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|beheer|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  let file=url.pathname;if(file.endsWith('/'))file+='index.html';
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async()=>{if(server)await new Promise(r=>server.close(r));for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));});

test('coach op gsm: eerst de trainingen, dan korte rijen, en één wijziging laat al de rest letterlijk staan',async({page})=>{
 test.setTimeout(60000);const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const klant=await klantMet('Sofie',schema());await login(page,coach);
 await page.goto(`${origin}/coach/programmas.html?id=${klant.user.id}`);await page.locator('[data-program="0"]').click();
 // Het schema: één rij per training, zonder vakjes.
 await expect(page.locator('[data-training]')).toHaveText([/Full Body A.*Squat en drukken, 3 oefeningen/,/Full Body B.*1 oefening/]);
 await expect(page.locator('#program-content').locator('input,textarea,select')).toHaveCount(0);
 await expect(balk(page).locator('.bouw-staat')).toHaveText('Alles is bewaard');await expect(balk(page).locator('[data-balk="bewaar"]')).toBeDisabled();
 // De training: per oefening een beeldje, de naam en de opdracht in gewone woorden.
 await page.locator('[data-training="0"]').click();
 await expect(page.locator('[data-oefening] strong')).toHaveText(['Back Squat','Bench Press (Barbell)','Plank']);
 await expect(page.locator('[data-oefening] small')).toHaveText(['3 sets van 6 tot 8, 85 kg','3 sets van 6 tot 8, 62,5 kg','3 sets van 45 seconden']);
 await expect(page.locator('[data-oefening] .bouw-beeld')).toHaveCount(3);
 expect(await page.locator('[data-oefening]').evaluateAll(xs=>Math.min(...xs.map(x=>x.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
 // Eén oefening in een blad: sets, herhalingen, kg, hoe zwaar en een notitie. Rust staat nergens.
 await page.locator('[data-oefening="0"]').click();
 await expect(blad(page).locator('label')).toHaveText(['Sets','Herhalingen','Kg','Hoe zwaar','Notitie']);await expect(blad(page)).not.toContainText(/rust/i);
 await expect(blad(page).locator('#bouw-reps_target')).toHaveValue('6 tot 8');
 expect(await blad(page).locator('input,textarea').evaluateAll(xs=>Math.min(...xs.map(x=>parseFloat(getComputedStyle(x).fontSize))))).toBeGreaterThanOrEqual(16);
 await blad(page).locator('#bouw-weight_target_kg').fill('87,5');await klaar(page);
 await expect(page.locator('[data-oefening="0"] small')).toHaveText('3 sets van 6 tot 8, 87,5 kg');
 // Bewaren staat in beeld, boven het menu, en zegt dat er iets open staat.
 await expect(balk(page).locator('.bouw-staat')).toHaveText('Nog niet bewaard');
 expect(await page.evaluate(()=>document.querySelector('.bouw-balk').getBoundingClientRect().bottom<=document.querySelector('.mdk-navigation').getBoundingClientRect().top+1)).toBe(true);
 await balk(page).locator('[data-balk="bewaar"]').click();await expect(balk(page).locator('.bouw-staat')).toHaveText('Alles is bewaard');
 await enkelDit(klant,2,data=>{data.workouts[0].exercises[0].weight_target_kg=87.5;});
 // Je blijft in dezelfde training, en een tweede wijziging bouwt verder op de nieuwe versie.
 await expect(page.locator('.bouw-titel')).toHaveText('Full Body A');
 await page.locator('[data-oefening="1"]').click();await blad(page).locator('#bouw-notes').fill('Schouders laag.');await klaar(page);await balk(page).locator('[data-balk="bewaar"]').click();
 await enkelDit(klant,3,data=>{data.workouts[0].exercises[1].notes='Schouders laag.';});
 await page.setViewportSize({width:320,height:640});await geenOverloop(page);await page.locator('[data-oefening="0"]').click();await geenOverloop(page);
 expect(fouten).toEqual([]);
});

test('coach op gsm: volgorde met twee knoppen, verwisselen, verwijderen met "Zet terug", en weggaan met een vraag',async({page})=>{
 test.setTimeout(60000);const klant=await klantMet('Tom',schema());await login(page,coach);
 await page.goto(`${origin}/coach/programmas.html?id=${klant.user.id}`);await page.locator('[data-program="0"]').click();await page.locator('[data-training="0"]').click();
 // Volgorde.
 await page.locator('[data-doe="volgorde"]').click();const omlaag=page.getByRole('button',{name:'Back Squat omlaag',exact:true});
 const maat=await omlaag.boundingBox();expect(Math.min(maat.width,maat.height)).toBeGreaterThanOrEqual(44);
 await expect(page.getByRole('button',{name:'Back Squat omhoog',exact:true})).toBeDisabled();await omlaag.click();
 await expect(page.locator('.bouw-lijst strong').nth(1)).toHaveText('Back Squat');await page.locator('[data-doe="volgorde"]').click();
 await balk(page).locator('[data-balk="bewaar"]').click();
 await enkelDit(klant,2,data=>{const lijst=data.workouts[0].exercises;[lijst[0],lijst[1]]=[lijst[1],lijst[0]];});
 // Verwijderen gaat meteen, en zes seconden lang zet één tik ze terug op haar plaats.
 await page.locator('[data-oefening="1"]').click();await blad(page).getByRole('button',{name:'Verwijderen',exact:true}).click();
 await expect(page.locator('[data-oefening]')).toHaveCount(2);await expect(balk(page).locator('.bouw-weg')).toContainText('Back Squat verwijderd');
 await balk(page).getByRole('button',{name:'Zet terug',exact:true}).click();await expect(page.locator('[data-oefening="1"] strong')).toHaveText('Back Squat');await expect(balk(page).locator('.bouw-weg')).toBeHidden();
 // Verwisselen houdt het voorschrift en de velden van die plaats, en verandert enkel de oefening zelf.
 await page.locator('[data-oefening="0"]').click();await blad(page).getByRole('button',{name:'Andere oefening',exact:true}).click();
 await page.locator('#library-search').fill('leg press');await page.locator('[data-library-id="ex_028"]').click();
 await expect(blad(page).locator('h2')).toHaveText(/Leg Press/);await expect(blad(page).locator('#bouw-weight_target_kg')).toHaveValue('62,5');await klaar(page);
 // Weggaan met een open wijziging: nee houdt je hier, met alles nog in beeld.
 let vraag='';page.once('dialog',d=>{vraag=d.message();return d.dismiss();});await page.locator('.mdk-navigation a').first().click();
 await expect.poll(()=>vraag).toContain('nog niet bewaard');await expect(page.locator('[data-oefening="0"] strong')).toHaveText(/Leg Press/);
 // De terugveeg sluit eerst een blad, gaat dan een scherm omhoog, en verlaat de pagina niet.
 await page.locator('[data-oefening="0"]').click();await expect(blad(page)).toBeVisible();await page.goBack();await expect(blad(page)).toBeHidden();await expect(page.locator('.bouw-titel')).toHaveText('Full Body A');
 await page.goBack();await expect(page.locator('.bouw-titel')).toHaveText('Full body, 3 dagen');expect(new URL(page.url()).pathname).toBe('/coach/programmas.html');
 await balk(page).locator('[data-balk="bewaar"]').click();await expect(balk(page).locator('.bouw-staat')).toHaveText('Alles is bewaard');
 const na=(await rijen(klant)).at(-1),voor=(await rijen(klant)).at(-2),nieuw=na.workouts[0].exercises[0],oud=voor.workouts[0].exercises[0];
 expect(nieuw.exercise_id).toBe('ex_028');for(const veld of ['sets','reps_target','rest_seconds','rpe_target','weight_target_kg','tempo','groep'])expect(nieuw[veld],veld).toEqual(oud[veld]);
 expect({...na,workouts:null}).toStrictEqual({...voor,workouts:null});expect(na.workouts[1]).toStrictEqual(voor.workouts[1]);expect(na.workouts[0].exercises.slice(1)).toStrictEqual(voor.workouts[0].exercises.slice(1));
 // Alles bewaard: weggaan vraagt niets meer.
 page.once('dialog',()=>{throw Error('er hoeft niets gevraagd te worden');});await page.locator('.mdk-navigation a').first().click();await expect(page).toHaveURL(/\/coach\/$/);
});

test('coach op gsm: wat ontbreekt, wijst zichzelf aan, en er gaat niets naar de databank',async({page})=>{
 const klant=await klantMet('Bram',schema());await login(page,coach);
 await page.goto(`${origin}/coach/programmas.html?id=${klant.user.id}`);await page.locator('#new-program').click();
 await blad(page).locator('#bouw-program_name').fill('Nieuw plan');await klaar(page);await expect(page.locator('.bouw-titel')).toHaveText('Nieuw plan');
 await balk(page).locator('[data-balk="bewaar"]').click();
 await expect(balk(page).locator('.bouw-staat')).toHaveAttribute('data-error','');await expect(balk(page).locator('.bouw-staat')).toContainText(/oefening|training/i);
 expect(await rijen(klant)).toHaveLength(1);
});

test('coach op een computer: de bouwer blijft staan, en één wijziging laat al de rest letterlijk staan',async({browser})=>{
 test.setTimeout(60000);const klant=await klantMet('Nele',schema()),context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}),page=await context.newPage();
 try{
  await login(page,coach);await page.goto(`${origin}/coach/programmas.html?id=${klant.user.id}`);await page.locator('[data-program="0"]').click();await page.locator('#edit-version').click();
  await expect(page.locator('#program-form [data-workout]')).toHaveCount(2);await expect(page.locator('#program-form')).not.toContainText(/rust\b/i);
  const vak=page.locator('[data-workout="0"] [data-exercise="0"] [data-field="weight_target_kg"]');await expect(vak).toHaveValue('85');await vak.fill('87.5');
  await expect(page.locator('#draft-state')).toHaveText('Nog niet bewaard');await page.locator('#program-form button[type="submit"]').click();await expect(page.locator('#edit-version')).toBeVisible();
  await enkelDit(klant,2,data=>{data.workouts[0].exercises[0].weight_target_kg=87.5;});
 }finally{await context.close();}
});

test('Kompas op gsm en op een computer: dezelfde bouwer, en één wijziging laat al de rest letterlijk staan',async({page,browser})=>{
 test.setTimeout(90000);const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const intake={goal:'',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'gevoelige knie',notes:''};
 const lid=await klantMet('Aline',schema({program_name:'Mijn schema',source:'kompas',authored_by:'client',intake}),{kompas:true});
 await login(page,lid);await page.goto(`${origin}/app/kompas.html`);await expect(page.locator('h1')).toHaveText('Schema bouwen');
 await page.locator('[data-edit]').click();await page.locator('[data-training="0"]').click();
 await expect(page.locator('[data-oefening="0"] small')).toHaveText('3 sets van 6 tot 8, 85 kg');await page.locator('[data-oefening="0"]').click();
 await expect(blad(page).locator('label')).toHaveText(['Sets','Herhalingen','Kg','Hoe zwaar','Notitie']);await blad(page).locator('#bouw-sets').fill('4');await klaar(page);
 await expect(page.locator('[data-oefening="0"] small')).toHaveText('4 sets van 6 tot 8, 85 kg');await balk(page).locator('[data-balk="bewaar"]').click();
 await expect(page.locator('.kompas-card')).toHaveCount(1);await expect(balk(page)).toBeHidden();
 // Elke bewaring in Kompas draagt haar eigen nummer (zo komt een dubbel verzoek er maar één keer in); dat was al zo.
 const nummer=async data=>{data.request_id=(await rijen(lid)).at(-1).request_id;expect(data.request_id).toMatch(/^[0-9a-f-]{36}$/);};
 await enkelDit(lid,2,async data=>{data.workouts[0].exercises[0].sets=4;await nummer(data);});await geenOverloop(page);expect(fouten).toEqual([]);
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}),breed=await context.newPage();
 try{
  await login(breed,lid);await breed.goto(`${origin}/app/kompas.html`);await breed.locator('[data-edit]').click();
  await breed.locator('[data-workout="1"] [data-exercise="0"] [data-field="reps_target"]').fill('12');await breed.locator('#save-program').click();await expect(breed.locator('.kompas-card')).toHaveCount(1);
  await enkelDit(lid,3,async data=>{data.workouts[1].exercises[0].reps_target='12';await nummer(data);});
 }finally{await context.close();}
});

// Terug uit de bouwer (23/12/2026, wens van Maxime): de vraag "Stoppen zonder te bewaren?" komt enkel als er iets gewijzigd is,
// en met elke weg: de knop (een veeg naar rechts drukt dezelfde in), de terugknop van het toestel, een tab en de taalknop.
test('Kompas: weggaan uit de bouwer vraagt enkel iets als er iets gewijzigd is, langs elke weg',async({page,browser})=>{
 test.setTimeout(120000);const fouten=[],luister=p=>{p.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});p.on('dialog',d=>{fouten.push(`venster van de browser: ${d.message()}`);return d.accept();});};luister(page);
 const intake={goal:'',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'',notes:''};
 const lid=await klantMet('Bo',schema({program_name:'Mijn schema',source:'kompas',authored_by:'client',intake}),{kompas:true});
 await login(page,lid);await page.goto(`${origin}/app/kompas.html`);
 const main=page.locator('main'),vraag=page.locator('dialog.stop-vraag'),terug=page.locator('main [data-veeg]'),kaarten=page.locator('.kompas-card'),titel=page.locator('.bouw-titel');
 const vraagtNiets=()=>expect(main).not.toHaveAttribute('data-vraagt',/.*/),vraagt=()=>expect(main).toHaveAttribute('data-vraagt',''),opKompas=()=>expect(new URL(page.url()).pathname).toBe('/app/kompas.html');
 const verder=()=>vraag.getByRole('button',{name:'Verder bouwen',exact:true}).click(),stop=()=>vraag.getByRole('button',{name:'Niet bewaren',exact:true}).click();
 // De lijst gaat terug naar Training. De vragen en de bouwer liggen een stap dieper: "‹ Mijn schema’s".
 await expect(kaarten).toHaveCount(1);await expect(page.locator('main .terug')).toHaveAttribute('href','/app/programma.html');await expect(terug).toHaveCount(0);
 await page.locator('#new-program').click();await expect(terug).toHaveText('‹Mijn schema’s');await terug.click();await expect(kaarten).toHaveCount(1);
 // Niets gewijzigd: geen vraag, ook niet met de terugknop van het toestel.
 await page.locator('[data-edit]').click();await expect(terug).toHaveText('‹Mijn schema’s');await vraagtNiets();await terug.click();await expect(kaarten).toHaveCount(1);
 await page.locator('[data-edit]').click();await expect(titel).toHaveText('Mijn schema');await page.goBack();await expect(kaarten).toHaveCount(1);opKompas();
 // Een wijziging in een oefening. "Sluiten" (schermlezer, veeg) sluit het blad ook met een leeg vakje; "Klaar" niet.
 await page.locator('[data-edit]').click();await page.locator('[data-training="0"]').click();await expect(terug).toHaveText('‹Mijn schema');
 await page.locator('[data-oefening="0"]').click();await blad(page).locator('#bouw-sets').fill('');await klaar(page);await expect(blad(page)).toBeVisible();
 await blad(page).locator('[data-sluit]').evaluate(knop=>knop.click());await expect(blad(page)).toBeHidden();await expect(page.locator('[data-oefening="0"] small')).toHaveAttribute('data-mist','');
 await page.locator('[data-oefening="0"]').click();await blad(page).locator('#bouw-sets').fill('5');await klaar(page);
 // Van de training terug naar het schema valt er niets te vragen. Daar wel: Escape, "Verder bouwen" en de terugknop houden je hier.
 await vraagtNiets();await terug.click();await expect(titel).toHaveText('Mijn schema');await vraagt();
 await terug.click();await expect(vraag.locator('h2')).toHaveText('Stoppen zonder te bewaren?');await expect(vraag.getByRole('button',{name:'Verder bouwen',exact:true})).toBeFocused();await page.keyboard.press('Escape');await expect(vraag).toHaveCount(0);
 await page.goBack();await expect(vraag).toBeVisible();await page.goBack();await expect(vraag).toHaveCount(0);await expect(titel).toHaveText('Mijn schema');opKompas();
 for(const uitgang of [page.locator('.mdk-navigation a').nth(4),page.locator('.taalknop [data-taal="en"]')]){await uitgang.click();await expect(vraag).toBeVisible();await verder();await expect(vraag).toHaveCount(0);await expect(titel).toHaveText('Mijn schema');opKompas();}
 // Terwijl het bewaart, kan je niet terug. Lukt het niet, dan staat alles er nog.
 let los;const wacht=new Promise(r=>{los=r;});let mis=true;
 await page.route('**/rest/v1/programs**',async route=>{if(route.request().method()!=='POST'||!mis)return route.fallback();mis=false;await wacht;return route.fulfill({status:500,json:{message:'storing'}});});
 await balk(page).locator('[data-balk="bewaar"]').click();await expect(balk(page).locator('.bouw-staat')).toHaveText('Bewaren…');await expect(terug).toBeDisabled();
 los();await expect(balk(page).locator('.bouw-staat')).toHaveAttribute('data-error','');await expect(terug).toBeEnabled();await vraagt();expect(await rijen(lid)).toHaveLength(1);
 // "Niet bewaren": terug naar de lijst, en een tweede keer gaat de tik op de tab alsnog door.
 await terug.click();await stop();await expect(kaarten).toHaveCount(1);await vraagtNiets();
 await page.locator('[data-edit]').click();await page.locator('[data-extra="0"]').click();await blad(page).locator('#bouw-program_name').fill('Anders');await klaar(page);await vraagt();
 await page.locator('.mdk-navigation a').nth(4).click();await stop();await expect(page).toHaveURL(/\/app\/meer\.html$/);
 // Op een computer: dezelfde knop en dezelfde vraag, en geen "Annuleren" meer.
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'}),breed=await context.newPage();luister(breed);
 try{
  await login(breed,lid);await breed.goto(`${origin}/app/kompas.html`);await breed.locator('[data-edit]').click();await expect(breed.locator('.page-heading')).toBeHidden();await expect(breed.locator('main h1:visible')).toHaveText('Mijn schema');await expect(breed.getByRole('button',{name:'Annuleren'})).toHaveCount(0);
  await breed.locator('main [data-veeg]').click();await expect(breed.locator('.kompas-card')).toHaveCount(1);await breed.locator('[data-edit]').click();
  await breed.locator('input[name="program_name"]').fill('Anders');await expect(breed.locator('main')).toHaveAttribute('data-vraagt','');await breed.locator('main [data-veeg]').click();
  await breed.locator('dialog.stop-vraag').getByRole('button',{name:'Verder bouwen',exact:true}).click();await expect(breed.locator('input[name="program_name"]')).toHaveValue('Anders');
  await breed.locator('main [data-veeg]').click();await breed.locator('dialog.stop-vraag').getByRole('button',{name:'Niet bewaren',exact:true}).click();await expect(breed.locator('.kompas-card strong')).toHaveText('Mijn schema');await expect(breed.locator('main')).not.toHaveAttribute('data-vraagt',/.*/);
 }finally{await context.close();}
 expect(await rijen(lid)).toHaveLength(1);expect(fouten).toEqual([]);
});

// Het beheer vraagt een server met de code uit een app; hier geeft de pagina zelf de antwoorden (de server heeft zijn
// eigen tests in tests/beheer-klanten.test.mjs).
async function beheer(page,{zaken=1,aantal=104}={}){
 const ids=['a','b','c'].map(()=>randomUUID()),zaak=[randomUUID(),randomUUID()];let gevraagd=null;
 const coaches=['Lotte','Fleur','Bert'].map((voornaam,i)=>({id:ids[i],email:`${voornaam.toLowerCase()}@mdk.example.test`,voornaam,role:'coach',zaakId:zaak[i===2&&zaken>1?1:0]}));
 const klanten=Array.from({length:aantal},(_,i)=>({id:randomUUID(),email:`klant${i}@mdk.example.test`,voornaam:i===7?'Klant 3':`Klant ${i}`,zaakId:zaak[zaken>1&&i%5===4?1:0],coachId:zaken>1&&i%5===4?ids[2]:i===2?null:ids[i%2],extraCoachIds:i===0?[ids[1]]:[]}));
 await page.route('**/api/v2/beheer/*',route=>{const actie=route.request().url().split('/').pop(),body=route.request().postDataJSON();if(actie==='klanten-toewijzen')gevraagd=body;
  const data={overzicht:{jij:{platform:true,zaakId:zaak[0]},zaken:[{id:zaak[0],naam:'Meer Dan Krachttraining',slug:'mdk'},{id:zaak[1],naam:'Fitters Gym',slug:'fitters-gym'}].slice(0,zaken),coaches},klanten:{klanten},'klanten-toewijzen':{gewijzigd:body?.userIds?.length||0}}[actie];return route.fulfill({json:{ok:true,data}});});
 await login(page,coach);await page.goto(`${origin}/beheer/`);await expect(page.locator('.klant-rij')).toHaveCount(aantal);
 return {klanten,ids,gevraagd:()=>gevraagd};
}
test('beheer: per klant naam en coach, en "Toewijzen" pas als er iemand aangevinkt is, met het aantal',async({page})=>{
 const {klanten,ids,gevraagd}=await beheer(page),rij=n=>page.locator('.klant-rij').nth(n);
 await expect(rij(0)).toHaveText('Klant 0Coach Lotte, ook Fleur');await expect(rij(1)).toHaveText('Klant 1Coach Fleur');await expect(rij(2)).toHaveText('Klant 2Geen coach');
 await expect(rij(3)).toHaveText('Klant 3 klant3@mdk.example.testCoach Fleur');await expect(page.locator('#klanten-lijst')).not.toContainText('Meer Dan Krachttraining');await expect(page.locator('#klanten-zaak-label')).toBeHidden();
 // Honderd klanten: een rij is laag genoeg om te overlopen, en hoog genoeg om aan te tikken.
 const hoog=await page.locator('.klant-rij').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().height));expect(Math.min(...hoog)).toBeGreaterThanOrEqual(44);expect(Math.max(...hoog)).toBeLessThanOrEqual(70);
 const knop=page.locator('#klanten-toewijzen');await expect(knop).toBeHidden();
 await rij(1).click();await expect(knop).toHaveText('1 klant toewijzen');await rij(2).click();await rij(5).click();await expect(knop).toHaveText('3 klanten toewijzen');await expect(knop).toBeInViewport({ratio:1});
 // Zoeken laat de keuze staan: wie niet meer in beeld is, telt nog mee.
 await page.locator('#klanten-zoek').fill('klant 10');await expect(page.locator('.klant-rij')).toHaveCount(5);await expect(knop).toHaveText('3 klanten toewijzen');
 await knop.click();await expect(page.locator('#toewijs-wie')).toHaveText('Klant 1, Klant 2 en Klant 5');await expect(page.locator('#toewijs-bewaar')).toBeDisabled();
 await page.locator('#toewijs-hoofdcoach').selectOption({label:'Lotte'});await expect(page.locator('#toewijs-bewaar')).toBeInViewport({ratio:1});await page.locator('#toewijs-bewaar').click();
 await expect(page.locator('#toewijs-venster')).toBeHidden();await expect(page.locator('.toast')).toHaveText('3 klanten toegewezen.');await expect(knop).toBeHidden();
 expect(gevraagd()).toEqual({userIds:[1,2,5].map(n=>klanten[n].id),hoofdcoach:ids[0]});
 await page.locator('#klanten-zoek').fill('niemand');await expect(page.locator('#klanten-lijst')).toContainText('Geen klant gevonden');
 await page.setViewportSize({width:320,height:640});await page.locator('#klanten-zoek').fill('');await geenOverloop(page);
});
test('beheer: de zaak staat er pas bij als er meer dan één is',async({page})=>{
 await beheer(page,{zaken:2,aantal:10});await expect(page.locator('.klant-rij').first()).toHaveText('Klant 0Coach Lotte, ook Fleur, Meer Dan Krachttraining');await expect(page.locator('.klant-rij').nth(4)).toHaveText('Klant 4Coach Bert, Fitters Gym');await expect(page.locator('#klanten-zaak-label')).toBeVisible();
});

// Bij een nummer dat de databank al kent, blijft de eerste versie staan. Een schema dat intussen gewijzigd is, heeft dus een
// nieuw nummer nodig: anders zegt de app "bewaard" en is de laatste wijziging weg (23/12/2026).
test('Kompas: kwam het antwoord niet aan en wijzigt het lid nog iets, dan staat ook die wijziging in zijn schema',async({page})=>{
 test.setTimeout(60000);const intake={goal:'',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'',notes:''};
 const lid=await klantMet('Cis',schema({program_name:'Mijn schema',source:'kompas',authored_by:'client',intake}),{kompas:true}),eerste=async()=>(await rijen(lid)).map(x=>[x.workouts[0].exercises[0].sets,x.workouts[0].exercises[0].reps_target]);
 await login(page,lid);await page.goto(`${origin}/app/kompas.html`);await page.locator('[data-edit]').click();await page.locator('[data-training="0"]').click();
 const kwijt=await antwoordKwijt(page,'**/rest/v1/programs**',2),bewaar=balk(page).locator('[data-balk="bewaar"]'),mis=balk(page).locator('.bouw-staat[data-error]');
 const vul=async(vak,waarde)=>{await page.locator('[data-oefening="0"]').click();await blad(page).locator(vak).fill(waarde);await klaar(page);};
 await vul('#bouw-sets','4');await bewaar.click();await expect(mis).toBeVisible();expect(await eerste()).toEqual([[3,'6–8'],[4,'6–8']]);
 // Nog eens bewaren zonder iets te wijzigen: geen tweede versie erbij, ook al ging het antwoord weer verloren.
 await bewaar.click();await expect.poll(()=>kwijt.n).toBe(2);await expect(mis).toBeVisible();expect(await eerste()).toHaveLength(2);
 await vul('#bouw-reps_target','12');await bewaar.click();await expect(page.locator('.kompas-card')).toHaveCount(1);expect(await eerste()).toEqual([[3,'6–8'],[4,'6–8'],[4,'12']]);
 await page.locator('[data-edit]').click();await page.locator('[data-training="0"]').click();await expect(page.locator('[data-oefening="0"] small')).toHaveText('4 sets van 12, 85 kg');
});
