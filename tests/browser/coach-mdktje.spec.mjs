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
import {createCoachMdktjeHandler,COACH_GEEN_TOESTEMMING} from '../../lib/server/coach-mdktje.mjs';
import {aiKeuze} from '../../assets/features/client/consent-model.js';

// Het MDK’tje van de coach op het dashboard, via de echte serverroute, echte aanmelding en de lokale databank.
// Alleen de AI-dienst zelf is nagebootst. Alle accounts zijn synthetisch en gaan na afloop weg.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],actors=[];
const check=result=>{if(result.error)throw Error(result.error.message);return result.data;};
const run=randomUUID().slice(0,8),date=today();
const day=ago=>{const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-ago);return d.toISOString().slice(0,10);};
let server,origin,coach,andereCoach,ava,bo,vreemd,deepseek=[];

async function account(name,role='client'){
 const email=`coachmdktje-${name.toLowerCase()}-${run}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,verification_run:run,voornaam:name}})).user;
 users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
 const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const actor={user,session,db,email,name};actors.push(actor);return actor;
}
async function klantVan(eigenaar,name,{logs=true}={}){
 const actor=await account(name);
 check(await admin.from('profiles').update({coach_id:eigenaar.user.id}).eq('id',actor.user.id));
 if(!logs)return actor;
 check(await admin.from('targets').insert({user_id:actor.user.id,set_by:eigenaar.user.id,valid_from:day(7),data:{target_kcal:2200,target_eiwit_g:150}}));
 check(await admin.from('daily_logs').insert([{user_id:actor.user.id,log_date:day(1),data:{type:'daglog',gewicht:'78,4',slaap:'7.5',notities:'Goed geslapen.'}},{user_id:actor.user.id,log_date:day(6),data:{type:'daglog',gewicht:'79'}}]));
 check(await admin.from('nutrition_logs').insert([1,2,3].map(i=>({user_id:actor.user.id,log_date:day(i),request_id:randomUUID(),data:{maaltijd:'lunch',items:[{name:'Testportie',kcal:1800+i*100,eiwit:110+i*10,kh:200,vet:60}]}}))));
 check(await admin.from('workout_logs').insert({user_id:actor.user.id,log_date:day(2),request_id:randomUUID(),data:{datum:day(2),workout_name:'Full body',sets:[{exercise_name:'Squat',reps:8,weight_kg:62.5,rpe:7}]}}));
 return actor;
}
async function nepDeepseek(url,opties){
 const body=JSON.parse(opties.body);deepseek.push({url:String(url),headers:opties.headers,body});
 const vraag=body.messages.at(-1).content;
 if(vraag.includes('storing'))return {ok:false,status:503,json:async()=>({})};
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:`Antwoord op: ${vraag}`}}]})};
}
async function login(page,actor=coach){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}
const api=(actor,pad,body)=>fetch(`${origin}${pad}`,{method:body?'POST':'GET',headers:{...(actor?{Authorization:`Bearer ${actor.session.access_token}`}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
const gesprekken=async()=>check(await admin.from('coach_mdktje_gesprekken').select('coach_id,klant_id,titel,berichten').eq('coach_id',coach.user.id).order('updated_at'));

test.beforeAll(async()=>{
 coach=await account('Coach','coach');andereCoach=await account('Anderecoach','coach');
 ava=await klantVan(coach,'Ava');bo=await klantVan(coach,'Bo');vreemd=await klantVan(andereCoach,'Vreemd',{logs:false});
 // Bo zette bij Meer uit dat het MDK’tje zijn doelen en logboek gebruikt.
 check(await bo.db.from('consents').insert({user_id:bo.user.id,data:aiKeuze('ai_vraag',false,randomUUID())}));
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
 const handler=createCoachMdktjeHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,limieten:{samenPerMinuut:500}});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(/^\/api\/v2\/vraag\/coach/.test(url.pathname))return handler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.beforeEach(()=>{deepseek=[];});
test.afterAll(async()=>{
 if(server)await new Promise(resolve=>server.close(resolve));
 for(const actor of actors)await actor.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('de knop bovenaan opent het MDK’tje: klant kiezen, overzicht van wat gelogd is, een vraag, en het gesprek blijft bewaard',async({browser})=>{
 test.setTimeout(60000);
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block'}),page=await context.newPage();
 const fouten=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))fouten.push(error.message);});
 try{
  await login(page);await page.goto(`${origin}/coach/`);
  await expect(page.locator('.roster-client')).toHaveCount(2,{timeout:20000});
  // De knop staat bovenaan, naast Klant toevoegen en Vernieuwen, met het figuurtje erin.
  const knop=page.locator('#coach-mdktje-open');
  await expect(knop).toBeVisible();await expect(knop).toContainText('MDK’tje');await expect(knop.locator('.mdktje svg')).toBeVisible();
  // Het figuurtje op de knop leeft (27/11/2026): een speler met een basis die bij het uur hoort.
  await expect(knop.locator('.mdktje')).toHaveAttribute('data-scenario',/^(rust|ochtend|laat|avond|feest-.+)$/);await expect(knop.locator('.mdktje')).toHaveAttribute('data-fase',/^(stand|overgang)$/);
  const plek=await page.evaluate(()=>{const r=q=>document.querySelector(q).getBoundingClientRect();return {knop:r('#coach-mdktje-open'),kop:r('.roster-heading'),nieuw:r('#new-client')};});
  await page.screenshot({path:'.local/ui-proof/coach-mdktje-knop.png',clip:{x:0,y:0,width:1440,height:330}});
  expect(plek.knop.top).toBeGreaterThanOrEqual(plek.kop.top-1);expect(plek.knop.bottom).toBeLessThanOrEqual(plek.kop.bottom+1);
  await knop.click();
  const paneel=page.locator('#coach-mdktje');await expect(paneel).toBeVisible();
  // In de kop zwaait hij bij het openen, zoals in de chat van de klant.
  const kop=paneel.locator('.cm-kop .mdktje');
  await expect(kop).toHaveCount(1);await expect(kop).toHaveAttribute('data-scenario','groet');await expect(kop).toHaveAttribute('data-stand',/^groet/);
  await expect(kop).toHaveAttribute('data-fase','stand');await paneel.locator('.cm-kop').screenshot({path:'.local/ui-proof/coach-mdktje-kop-groet.png'});
  // Sinds 26/11/2026 begint het paneel als een chat: het MDK’tje vraagt over welke klant het gaat, zonder lijst.
  // (Het veld krijgt de cursor zodra de klanten geladen zijn: pas dan typt de test.)
  const start=paneel.locator('#cm-start-tekst');await expect(start).toBeFocused({timeout:20000});
  await expect(paneel.locator('.cm-bericht--mdktje')).toContainText('Over welke klant wil je iets weten?');
  await expect(paneel.locator('[data-klant]')).toHaveCount(0);
  // Terwijl de coach typt, staan de klanten die passen als knoppen boven het veld: alleen de eigen klanten, op
  // naam; zoeken werkt op naam en e-mailadres.
  await start.fill('coachmdktje-');await expect(paneel.locator('[data-klant]')).toHaveCount(2);
  // Terwijl de coach typt, leest hij mee.
  await expect(kop).toHaveAttribute('data-scenario','typen');await expect(kop).toHaveAttribute('data-fase','stand');await paneel.locator('.cm-kop').screenshot({path:'.local/ui-proof/coach-mdktje-kop-typen.png'});
  await expect(paneel.locator('[data-klant]').first()).toContainText('Ava');
  await expect(paneel).not.toContainText('Vreemd');
  await start.fill('vreemd');await expect(paneel.locator('[data-klant]')).toHaveCount(0);
  await start.fill('bo');await expect(paneel.locator('[data-klant]')).toHaveCount(1);
  await start.fill(ava.email.slice(0,18));await expect(paneel.locator('[data-klant]')).toHaveCount(1);
  await paneel.locator('[data-klant]').click();
  // Het overzicht: wat Ava logde, nog voor er iets gevraagd is, en zonder de AI-dienst.
  await expect(paneel.locator('#cm-onder')).toHaveText('Ava');
  const overzicht=paneel.locator('.cm-overzicht');
  // Zodra het overzicht er staat, praat hij.
  await expect(kop).toHaveAttribute('data-scenario','antwoord');await expect(kop).toHaveCount(1);
  await expect(overzicht).toContainText('3 van 7 dagen gelogd, gemiddeld 2.000 kcal en 130 g eiwit op die dagen. Doel: 2.200 kcal en 150 g eiwit.');
  await expect(overzicht).toContainText('2 dagen ingevuld');await expect(overzicht).toContainText('Gewicht 78,4 kg');
  await expect(overzicht).toContainText('1 training');await expect(overzicht).toContainText('Full body');
  expect(deepseek).toHaveLength(0);
  await expect(paneel.locator('.cm-startvraag')).toHaveCount(3);
  await page.screenshot({path:'.local/ui-proof/coach-mdktje-overzicht.png'});
  // Een vraag met de naam van de klant erin.
  await paneel.locator('#cm-tekst').fill('Hoe at Ava deze week?');await paneel.locator('#cm-verstuur').click();
  await expect(paneel.locator('.cm-bericht--mdktje:not(.cm-bericht--wacht)')).toHaveText(/Antwoord op: Hoe at de klant deze week\?/);
  await expect(kop).toHaveAttribute('data-scenario','antwoord');await expect(kop).toHaveAttribute('data-stand',/^antwoord/);await expect(kop).toHaveAttribute('data-fase','stand');await paneel.locator('.cm-kop').screenshot({path:'.local/ui-proof/coach-mdktje-kop-antwoord.png'});
  await expect(paneel.locator('.cm-bericht--mdktje .mdktje')).toHaveAttribute('data-stand',/^kalm(-kijk)?$/);
  expect(deepseek).toHaveLength(1);
  const systeem=deepseek[0].body.messages[0].content;
  expect(systeem).toContain('Je praat met de coach, niet met de klant');
  expect(systeem).toContain('"doelen":{"kcal":2200,"eiwit_g":150');expect(systeem).toContain('Squat');expect(systeem).toContain('Goed geslapen.');
  const verstuurd=JSON.stringify(deepseek[0].body)+JSON.stringify(deepseek[0].headers);
  for(const geheim of [ava.user.id,ava.email,'Ava',coach.user.id,coach.email,coach.session.access_token])expect(verstuurd.includes(geheim),`naar de AI-dienst gaat ${geheim} niet`).toBe(false);
  // Het gesprek staat bij Ava in de databank, en in de lijst.
  await expect.poll(async()=>(await gesprekken()).map(g=>[g.klant_id,g.titel,g.berichten.length])).toEqual([[ava.user.id,'Hoe at Ava deze week?',2]]);
  await expect(paneel.locator('.cm-eerder summary')).toHaveText('Eerdere gesprekken (1)');
  // Een vervolgvraag met Enter hoort bij hetzelfde gesprek.
  await paneel.locator('#cm-tekst').fill('En de trainingen?');await paneel.locator('#cm-tekst').press('Enter');
  await expect(paneel.locator('.cm-bericht--mdktje:not(.cm-bericht--wacht)')).toHaveCount(2);
  expect(deepseek[1].body.messages.slice(1).map(m=>m.role)).toEqual(['user','assistant','user']);
  await expect.poll(async()=>(await gesprekken()).map(g=>g.berichten.length)).toEqual([4]);
  await page.screenshot({path:'.local/ui-proof/coach-mdktje-gesprek.png'});
  // Bij een storing komt de vraag terug in het veld.
  await paneel.locator('#cm-tekst').fill('Geef een storing');await paneel.locator('#cm-verstuur').click();
  await expect(paneel.locator('.cm-melding')).toContainText('Het is even druk');await expect(paneel.locator('#cm-tekst')).toHaveValue('Geef een storing');
  // Hij haalt zijn schouders op, en leest daarna weer mee: de vraag staat terug in het veld.
  await expect(kop).toHaveAttribute('data-scenario','storing');await expect(kop).toHaveAttribute('data-fase','stand');await paneel.locator('.cm-kop').screenshot({path:'.local/ui-proof/coach-mdktje-kop-storing.png'});await expect(kop).toHaveAttribute('data-scenario','typen',{timeout:10000});
  await expect(paneel.locator('.cm-bericht--coach')).toHaveCount(2);
  // Nieuw gesprek, en het eerdere terug openen.
  await paneel.locator('#cm-tekst').fill('');await paneel.locator('#cm-nieuw').click();
  await expect(paneel.locator('.cm-bericht')).toHaveCount(0);await expect(paneel.locator('.cm-startvraag')).toHaveCount(3);
  await paneel.locator('.cm-startvraag').first().click();
  await expect(paneel.locator('.cm-bericht--mdktje:not(.cm-bericht--wacht)')).toHaveCount(1);
  await expect.poll(async()=>(await gesprekken()).length).toBe(2);
  await expect(paneel.locator('.cm-eerder summary')).toHaveText('Eerdere gesprekken (2)');
  await paneel.locator('.cm-eerder summary').click();
  await paneel.locator('.cm-gesprek',{hasText:'Hoe at Ava deze week?'}).click();
  await expect(paneel.locator('.cm-bericht')).toHaveCount(4);
  // Verwijderen vraagt een tweede tik.
  await paneel.locator('.cm-eerder summary').click();
  const wis=paneel.locator('.cm-eerder li',{hasText:'Hoe at Ava deze week?'}).locator('.cm-wis');
  await wis.click();await expect(wis).toHaveText('Zeker?');expect((await gesprekken()).length).toBe(2);
  await wis.click();
  await expect.poll(async()=>(await gesprekken()).map(g=>g.titel)).toEqual(['Wat is er nieuw sinds vorige week?']);
  await expect(paneel.locator('.cm-bericht')).toHaveCount(0);
  // Het MDK’tje wijzigde niets aan de gegevens van de klant.
  expect(check(await admin.from('targets').select('id').eq('user_id',ava.user.id))).toHaveLength(1);
  expect(check(await admin.from('workout_logs').select('id').eq('user_id',ava.user.id))).toHaveLength(1);
  // Sluiten en opnieuw openen: de gekozen klant staat er nog.
  await paneel.locator('#cm-sluit').click();await expect(paneel).toBeHidden();
  await knop.click();await expect(paneel.locator('#cm-onder')).toHaveText('Ava');
  expect(fouten).toEqual([]);
 }finally{await context.close();}
});

test('een klant die het uitzette: het overzicht staat er, een vraag kan niet, en er gaat niets naar de AI-dienst',async({browser})=>{
 test.setTimeout(45000);
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block'}),page=await context.newPage();
 try{
  await login(page);await page.goto(`${origin}/coach/`);
  await page.locator('#coach-mdktje-open').click();
  const paneel=page.locator('#coach-mdktje');
  await expect(paneel.locator('#cm-start-tekst')).toBeFocused({timeout:20000});await paneel.locator('#cm-start-tekst').fill('Bo');
  await paneel.locator('[data-klant]',{hasText:'Bo'}).click();
  await expect(paneel.locator('.cm-overzicht')).toContainText('3 van 7 dagen gelogd');
  await expect(paneel.locator('.cm-melding')).toHaveText(COACH_GEEN_TOESTEMMING);
  await expect(paneel.locator('#cm-tekst')).toBeDisabled();await expect(paneel.locator('#cm-verstuur')).toBeDisabled();
  await expect(paneel.locator('.cm-startvraag')).toHaveCount(0);
  // Ook rechtstreeks langs de route gaat er niets weg.
  const direct=await api(coach,'/api/v2/vraag/coach',{klant:bo.user.id,messages:[{role:'user',content:'Hoe gaat het?'}]});
  expect(direct.status).toBe(403);expect((await direct.json()).error.code).toBe('COACH_GEEN_TOESTEMMING');
  expect(deepseek).toHaveLength(0);
  // Andere klant kiezen brengt de chat van het begin terug.
  await paneel.locator('#cm-andere').click();await expect(paneel.locator('#cm-start-tekst')).toBeVisible();
  await expect(paneel.locator('.cm-bericht--mdktje')).toContainText('Over welke klant wil je iets weten?');await expect(paneel.locator('#cm-onder')).not.toHaveText('Bo');
 }finally{await context.close();}
});

test('de route laat alleen de coach van die klant toe, en de bewaarde gesprekken zijn dicht voor de klant en voor een andere coach',async()=>{
 const vraag={klant:ava.user.id,messages:[{role:'user',content:'Hoe gaat het?'}]};
 expect((await api(null,'/api/v2/vraag/coach',vraag)).status).toBe(401);
 expect((await api(null,`/api/v2/vraag/coach-overzicht?klant=${ava.user.id}`)).status).toBe(401);
 expect((await api(ava,'/api/v2/vraag/coach',vraag)).status,'een klant kan de route niet gebruiken, ook niet voor zichzelf').toBe(403);
 expect((await api(ava,`/api/v2/vraag/coach-overzicht?klant=${ava.user.id}`)).status).toBe(403);
 expect((await api(andereCoach,'/api/v2/vraag/coach',vraag)).status,'een andere coach leest deze klant niet').toBe(404);
 expect((await api(andereCoach,`/api/v2/vraag/coach-overzicht?klant=${ava.user.id}`)).status).toBe(404);
 expect((await api(coach,'/api/v2/vraag/coach',{...vraag,klant:vreemd.user.id})).status).toBe(404);
 expect(deepseek).toHaveLength(0);
 const goed=await api(coach,'/api/v2/vraag/coach',vraag);expect(goed.status).toBe(200);expect(deepseek).toHaveLength(1);
 // De tabel met de gesprekken van de coach.
 const rij=check(await coach.db.from('coach_mdktje_gesprekken').insert({klant_id:ava.user.id,titel:'Proef',berichten:[{role:'user',content:'Proef'}]}).select().single());
 expect(rij.coach_id).toBe(coach.user.id);
 for(const ander of [ava,andereCoach,bo]){
  expect(check(await ander.db.from('coach_mdktje_gesprekken').select('id'))).toEqual([]);
  expect(check(await ander.db.from('coach_mdktje_gesprekken').update({titel:'Gekaapt'}).eq('id',rij.id).select('id'))).toEqual([]);
  expect(check(await ander.db.from('coach_mdktje_gesprekken').delete().eq('id',rij.id).select('id'))).toEqual([]);
 }
 expect((await coach.db.from('coach_mdktje_gesprekken').insert({klant_id:vreemd.user.id,titel:'Niet mijn klant',berichten:[{role:'user',content:'x'}]})).error,'geen gesprek over de klant van een ander').toBeTruthy();
 expect((await andereCoach.db.from('coach_mdktje_gesprekken').insert({coach_id:coach.user.id,klant_id:vreemd.user.id,titel:'Op naam van een ander',berichten:[{role:'user',content:'x'}]})).error).toBeTruthy();
 expect((await ava.db.from('coach_mdktje_gesprekken').insert({klant_id:ava.user.id,titel:'Klant schrijft',berichten:[{role:'user',content:'x'}]})).error).toBeTruthy();
 check(await coach.db.from('coach_mdktje_gesprekken').delete().eq('id',rij.id));
});

test('op een telefoon vult het paneel het scherm, zonder zijdelingse overloop en zonder dat iOS inzoomt',async({page})=>{
 test.setTimeout(45000);
 await login(page);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/coach/`);
 await expect(page.locator('.roster-client')).toHaveCount(2,{timeout:20000});
 const knop=page.locator('#coach-mdktje-open');
 expect((await knop.boundingBox()).height).toBeGreaterThanOrEqual(40);
 await noOverflow(page);
 await knop.click();
 const paneel=page.locator('#coach-mdktje');
 await expect(paneel.locator('#cm-start-tekst')).toBeFocused({timeout:20000});
 expect(await page.locator('#cm-start-tekst').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 await paneel.locator('#cm-start-tekst').fill('Ava');
 await paneel.locator('[data-klant]',{hasText:'Ava'}).click();
 await expect(paneel.locator('.cm-overzicht')).toContainText('3 van 7 dagen gelogd');
 const maat=await page.evaluate(()=>{const r=q=>document.querySelector(q).getBoundingClientRect();const p=r('#coach-mdktje'),t=document.querySelector('#cm-tekst');return {links:p.left,breed:p.width,hoog:p.height,venster:[innerWidth,innerHeight],letter:parseFloat(getComputedStyle(t).fontSize),form:r('#cm-form').bottom,knoppen:[...document.querySelectorAll('#coach-mdktje button')].filter(b=>b.offsetParent).map(b=>Math.round(b.getBoundingClientRect().height))};});
 expect(maat.links).toBeLessThanOrEqual(1);expect(maat.breed).toBeGreaterThanOrEqual(maat.venster[0]-1);expect(maat.hoog).toBeGreaterThanOrEqual(maat.venster[1]-1);
 expect(maat.letter).toBeGreaterThanOrEqual(16);expect(maat.form).toBeLessThanOrEqual(maat.venster[1]);
 for(const hoogte of maat.knoppen)expect(hoogte).toBeGreaterThanOrEqual(44);
 await paneel.locator('#cm-tekst').fill('Wat valt op?');await paneel.locator('#cm-verstuur').click();
 await expect(paneel.locator('.cm-bericht--mdktje:not(.cm-bericht--wacht)')).toHaveText(/Antwoord op: Wat valt op\?/);
 await noOverflow(page);
 // De titel en de naam van de klant staan er volledig, naast de knoppen in de kop.
 const kop=await page.evaluate(()=>{const h=document.querySelector('#coach-mdktje-titel'),r=q=>document.querySelector(q).getBoundingClientRect();return {past:h.scrollWidth<=h.clientWidth+1,titelRechts:h.getBoundingClientRect().right,sluitLinks:r('#cm-sluit').left,knoppenTop:r('#cm-kop-knoppen').top,titelOnder:h.getBoundingClientRect().bottom};});
 expect(kop.past).toBe(true);expect(kop.titelRechts).toBeLessThanOrEqual(kop.sluitLinks);expect(kop.knoppenTop).toBeGreaterThanOrEqual(kop.titelOnder);
 await page.screenshot({path:'.local/ui-proof/coach-mdktje-telefoon.png'});
 await page.setViewportSize({width:320,height:640});await noOverflow(page);
 check(await admin.from('coach_mdktje_gesprekken').delete().eq('coach_id',coach.user.id));
});

test('een klant coachen in de chat: de zin kiest de klant, de coach vult de sets in, stelt intussen een vraag en rondt af in het logboek van de klant',async({browser})=>{
 test.setTimeout(90000);
 // Een eigen klant met een schema van twee workouts en een vorige training.
 const anton=await klantVan(coach,'Anton'),programmaId=randomUUID();
 const oefening=(id,naam,extra={})=>({exercise_id:id,exercise_name:naam,sets:2,reps_target:'8',rest_sec:90,notes:'',...extra});
 check(await admin.from('programs').insert({user_id:anton.user.id,data:{program_id:programmaId,program_name:'Programma 2',description:'',status:'actief',workouts:[
  {workout_id:'w1',workout_name:'Upper A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_001','Bench Press (Barbell)',{weight_target_kg:60}),oefening('ex_016','Lat Pulldown')]},
  {workout_id:'w2',workout_name:'Lower A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_002','Squat (Barbell)')]}]}}));
 const vorigeSet=n=>({exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:n,reps:8,weight_kg:60,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''});
 check(await admin.from('workout_logs').insert({user_id:anton.user.id,log_date:day(5),request_id:randomUUID(),data:{datum:day(5),program_id:programmaId,workout_id:'w1',workout_name:'Upper A',sets:[vorigeSet(1),vorigeSet(2)]}}));
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block'}),page=await context.newPage();
 const fouten=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))fouten.push(error.message);});
 try{
  await login(page);await page.goto(`${origin}/coach/`);
  await page.locator('#coach-mdktje-open').click();
  const paneel=page.locator('#coach-mdktje'),start=paneel.locator('#cm-start-tekst');await expect(start).toBeFocused({timeout:20000});
  // De zin in de chat vindt de ene klant; Enter opent hem en meteen de keuze van de workout.
  await start.fill('ik wil nu anton coachen');
  await start.press('Enter');
  const kaart=paneel.locator('#cm-training .vraag-training');
  await expect(kaart).toContainText('Welke training doet Anton?',{timeout:20000});
  await expect(kaart.locator('[data-workout]')).toHaveCount(2);
  await expect(paneel.locator('#cm-coachen')).toHaveCount(0,{message:'tijdens een training staat de startknop er niet'});
  await kaart.locator('[data-workout="w1"]').click();
  // Oefening 1: doel, vorige keer, en de sets om in te vullen.
  await expect(kaart).toContainText('Upper A · oefening 1 van 2');await expect(kaart).toContainText('Bench Press');
  await expect(kaart).toContainText('Doel: 2 sets van 8, met 60 kg');await expect(kaart).toContainText('Vorige keer: 60 kg × 8 / 60 kg × 8');
  await expect(kaart.locator('a')).toHaveCount(0,{message:'geen link naar de app van de klant'});
  await kaart.locator('.vraag-set').nth(0).locator('[data-veld="kg"]').fill('62,5');
  await kaart.locator('.vraag-set').nth(0).locator('[data-veld="reps"]').fill('8');
  await expect(kaart.locator('.vraag-actie-volume')).toContainText('500 kg');
  // Intussen een vraag over de klant: het antwoord komt, de kaart en wat ingevuld is blijven staan.
  await paneel.locator('#cm-tekst').fill('Hoe at hij deze week?');await paneel.locator('#cm-tekst').press('Enter');
  await expect(paneel.locator('.cm-bericht--mdktje').last()).toContainText('Antwoord op: Hoe at hij deze week?',{timeout:20000});
  expect(deepseek).toHaveLength(1);
  await expect(kaart.locator('.vraag-set').nth(0).locator('[data-veld="kg"]')).toHaveValue('62,5');
  await expect(kaart).toContainText('oefening 1 van 2');
  await page.screenshot({path:'.local/ui-proof/coach-mdktje-coachen.png'});
  // "Training starten" terwijl er al een loopt, opent geen tweede kaart en gaat niet als opdracht verloren.
  await kaart.locator('.vraag-set').nth(1).locator('[data-veld="kg"]').fill('62.5');
  await kaart.locator('.vraag-set').nth(1).locator('[data-veld="reps"]').fill('7');
  await kaart.locator('[data-verder="volgende"]').click();
  await expect(kaart).toContainText('oefening 2 van 2');await expect(kaart).toContainText('Lat Pulldown');await expect(kaart).toContainText('Nog geen registratie');
  await kaart.locator('.vraag-set').nth(0).locator('[data-veld="kg"]').fill('50');
  await kaart.locator('.vraag-set').nth(0).locator('[data-veld="reps"]').fill('10');
  expect(check(await admin.from('workout_logs').select('id').eq('user_id',anton.user.id))).toHaveLength(2,'voor het afronden is er niets bewaard (seed: 2 trainingen)');
  await kaart.locator('[data-verder="afronden"]').click();
  // Afgerond: het blad met de figuur, de regel in het gesprek, en de training in het logboek van de klant.
  const blad=page.locator('#mdktje-klaar');await expect(blad).toBeVisible({timeout:20000});
  // Het figuurtje in de kop viert de training mee met een workout.
  await expect(paneel.locator('.cm-kop .mdktje')).toHaveAttribute('data-scenario','workout');await expect(paneel.locator('.cm-kop .mdktje')).toHaveAttribute('data-fase','stand');await paneel.locator('.cm-kop .mdktje').screenshot({path:'.local/ui-proof/coach-mdktje-kop-workout.png'});
  await expect(blad).toContainText('Upper A · Anton');await expect(blad.locator('.klaar-volume')).toContainText('1.438 kg');
  await page.screenshot({path:'.local/ui-proof/coach-mdktje-coachen-klaar.png'});
  await blad.locator('[data-sluit]').first().click();
  await expect(paneel.locator('#cm-training')).toHaveCount(0);
  await expect(paneel.locator('.cm-bericht--mdktje').last()).toContainText('Training gelogd voor Anton: Upper A · 3 sets · 1.438 kg volume.');
  await expect(paneel.locator('#cm-coachen')).toBeVisible();
  const rijen=check(await admin.from('workout_logs').select('log_date,data').eq('user_id',anton.user.id).eq('log_date',date));
  expect(rijen).toHaveLength(1);
  expect(rijen[0].data).toMatchObject({program_id:programmaId,workout_id:'w1',workout_name:'Upper A',logged_by:'coach'});
  expect(rijen[0].data.sets.map(s=>[s.exercise_id,s.set_num,s.weight_kg,s.reps])).toEqual([['ex_001',1,62.5,8],['ex_001',2,62.5,7],['ex_016',1,50,10]]);
  // De coach schreef niets in zijn eigen logboek.
  expect(check(await admin.from('workout_logs').select('id').eq('user_id',coach.user.id))).toEqual([]);
  // Getypt in de chat start het ook, zonder de AI-dienst; "Niet nu" haalt de kaart weer weg.
  await paneel.locator('#cm-tekst').fill('training starten');await paneel.locator('#cm-tekst').press('Enter');
  await expect(kaart).toContainText('Welke training doet Anton?');expect(deepseek).toHaveLength(1);
  await kaart.locator('.vraag-actie-nee').click();
  await expect(paneel.locator('#cm-training')).toHaveCount(0);
  await noOverflow(page);expect(fouten).toEqual([]);
 }finally{await context.close();check(await admin.from('programs').delete().eq('user_id',anton.user.id));check(await admin.from('workout_logs').delete().eq('user_id',anton.user.id));}
});
