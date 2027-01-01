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

// All actors and records are isolated synthetic fixtures in the guarded local DB.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],actors=[];
const check=result=>{if(result.error)throw Error(result.error.message);return result.data;};
const run=randomUUID().slice(0,8),date=today();
const day=ago=>{const d=new Date(`${date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-ago);return d.toISOString().slice(0,10);};
let server,origin,coach,clients;

async function account(name,role='client'){
 const email=`dashboard-${name.toLowerCase()}-${run}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,verification_run:run,voornaam:name}})).user;
 users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
 const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const actor={user,session,db};actors.push(actor);return actor;
}
// `sinds`: zoveel dagen klant. `stil`: zoveel dagen langer geleden dat er iets gelogd werd.
async function fixture(name,{targets=true,daily=7,nutrition=7,workouts=7,metrics=true,sinds=30,stil=0}={}){
 const actor=await account(name);
 check(await admin.from('profiles').update({coach_id:coach.user.id,created_at:`${day(sinds)}T12:00:00Z`}).eq('id',actor.user.id));
 if(targets)check(await admin.from('targets').insert({user_id:actor.user.id,set_by:coach.user.id,valid_from:day(7),data:{target_kcal:2200,target_eiwit_g:150,adherence:{workouts_per_week:7,checkins_per_week:7,nutrition_days_per_week:7}}}));
 const records={
  daily_logs:Array.from({length:daily},(_,i)=>({user_id:actor.user.id,log_date:day(i+1+stil),data:{type:'daglog',datum:day(i+1+stil),gewicht:String(78+i*.2),slaap:'7.5',stappen:'8500',energie:'8',stemming:'8',stress:'3'}})),
  nutrition_logs:Array.from({length:nutrition},(_,i)=>({user_id:actor.user.id,log_date:day(i+1),request_id:randomUUID(),data:{name:'Synthetische testmaaltijd',maaltijd:'lunch',items:[{name:'Testportie',grams:200,kcal:650,eiwit:40,kh:75,vet:21}]}})),
  workout_logs:Array.from({length:workouts},(_,i)=>({user_id:actor.user.id,log_date:day(i+1),request_id:randomUUID(),data:{datum:day(i+1),program_id:'qa-full-body',workout_id:'qa-workout',workout_name:'Full body',sets:[{exercise_id:'qa-squat',exercise_name:'Squat',reps:8,weight_kg:40+i,rpe:7}]}})),
  body_metrics:!metrics?[]:[{user_id:actor.user.id,log_date:day(90),data:{gewicht_kg:84,fat_pct:22,muscle_kg:59}},{user_id:actor.user.id,log_date:day(7),data:{gewicht_kg:79.4,fat_pct:19,muscle_kg:60}},{user_id:actor.user.id,log_date:day(1),data:{gewicht_kg:78,fat_pct:18.5,muscle_kg:60.2}}],
 };
 for(const [table,rows] of Object.entries(records))if(rows.length)check(await admin.from(table).insert(rows));
 return actor;
}
async function login(page){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:coach.session});
}
const card=(page,name)=>page.locator(`.roster-client[data-client-id="${clients[name].user.id}"]`);
async function columns(page){return page.locator('.roster-client').evaluateAll(nodes=>new Set(nodes.map(node=>Math.round(node.getBoundingClientRect().x))).size);}
async function noOverflow(page){
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
}
async function visit(page,{failNutrition=false,failNutritionClient=null}={}){
 let fail=failNutrition;
 const startupErrors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))startupErrors.push(error.message);});
 const weiger=route=>route.fulfill({status:503,json:{message:'Synthetic nutrition service unavailable',code:'QA_SOURCE_UNAVAILABLE'}});
 // Het dashboard leest alle klanten in een bulkquery, dus een weigerende bron raakt daar
 // iedereen tegelijk. De klantpagina leest nog wel per klant: daar kan een enkele klant
 // onbereikbaar zijn terwijl een andere gewoon leeg is.
 await page.route('**/rest/v1/nutrition_logs*',route=>{
  if(fail)return weiger(route);
  const id=failNutritionClient&&clients[failNutritionClient]?.user?.id;
  return id&&new URL(route.request().url()).searchParams.get('user_id')===`eq.${id}`?weiger(route):route.continue();
 });
 await login(page);await page.goto(`${origin}/coach/`);
 try{await expect(page.locator('.roster-client')).toHaveCount(Object.keys(clients).length,{timeout:20000});}catch(error){
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-startup-failure.png',fullPage:true});
  throw new Error(`${error.message}\nDashboard: ${await page.locator('body').innerText()}\nJavaScript: ${startupErrors.join('; ')}`);
 }
 return {recover:()=>{fail=false;},breek:()=>{fail=true;}};
}
// Een klant die alleen binnen één test bestaat: na afloop weg, zodat het rooster
// voor de volgende test weer even groot is als de vaste set.
async function disposableClient(name,options){
 const actor=await fixture(name,options);
 return {actor,async remove(){
  const index=users.findIndex(user=>user.id===actor.user.id);
  if(index>=0)users.splice(index,1);
  try{await admin.auth.admin.deleteUser(actor.user.id);}catch{/* al opgeruimd */}
 }};
}
async function desktop(browser,extra={}){
 const context=await browser.newContext({viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,serviceWorkers:'block',...extra});
 return {context,page:await context.newPage()};
}

test.beforeAll(async()=>{
 coach=await account('Coach','coach');
 clients={Ava:await fixture('Ava'),Finn:await fixture('Finn',{workouts:0}),Marie:await fixture('Marie',{daily:0,nutrition:0,workouts:0}),Noor:await fixture('Noor',{targets:false}),Leo:await fixture('Leo'),Omar:await fixture('Omar'),Lotte:await fixture('Lotte'),Emma:await fixture('Emma')};
 // Old canonical records prove that historical charts load beyond a recent page.
 check(await admin.from('daily_logs').insert({user_id:clients.Ava.user.id,log_date:day(120),data:{type:'daglog',gewicht:'86',slaap:'6',stappen:'6000',energie:'5',stemming:'6',stress:'6'}}));
 check(await admin.from('nutrition_logs').insert({user_id:clients.Ava.user.id,log_date:day(120),request_id:randomUUID(),data:{name:'Historische testmaaltijd',maaltijd:'lunch',items:[{name:'Historische testportie',grams:300,kcal:1200,eiwit:70,kh:130,vet:40}]}}));
 check(await admin.from('workout_logs').insert({user_id:clients.Ava.user.id,log_date:day(120),request_id:randomUUID(),data:{datum:day(120),program_id:'qa-full-body',workout_id:'qa-workout',workout_name:'Full body',sets:[{exercise_id:'qa-squat',exercise_name:'Squat',reps:5,weight_kg:60,rpe:7},{exercise_id:'qa-row',exercise_name:'Row',reps:10,weight_kg:20,rpe:7}]}}));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(resolve=>server.close(resolve));
 for(const actor of actors)await actor.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('compact desktop cards combine all three score sources, explain unknown data and grow with a gold hover',async({browser})=>{
 test.setTimeout(45000);const {context,page}=await desktop(browser);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 try{
  const control=await visit(page);
  await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','grid');
  await expect(page.locator('#roster-view-grid')).toHaveAttribute('aria-pressed','true');
  // Zeven gelogde dagen tegenover dertien afgeronde dagen aan 7 per week: 67%.
  await expect(card(page,'Ava')).toHaveAttribute('data-adherence','attention');await expect(card(page,'Ava').locator('.adherence-score')).toContainText('67');
  await expect(card(page,'Finn')).toHaveAttribute('data-adherence','low');await expect(card(page,'Finn').locator('.adherence-score')).toContainText('45');
  await expect(card(page,'Marie')).toHaveAttribute('data-adherence','low');await expect(card(page,'Marie').locator('.adherence-score')).toHaveText(/^0\s*%?$/);
  // Noor heeft geen afspraak: de aanname (5 check-ins, 5 voedingsdagen, 2 workouts)
  // levert een echte score in plaats van een streep.
  await expect(card(page,'Noor')).toHaveAttribute('data-adherence','good');await expect(card(page,'Noor').locator('.adherence-score')).toContainText('96');
  await expect(card(page,'Leo')).toHaveAttribute('data-adherence','attention');await expect(card(page,'Leo').locator('.adherence-score')).toContainText('67');
  const boxes=await page.locator('.roster-client').evaluateAll(nodes=>nodes.map(node=>{const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};}));
  expect(boxes.some((box,i)=>boxes.some((other,j)=>i!==j&&Math.abs(other.y-box.y)<2&&other.x!==box.x))).toBe(true);
  expect(boxes.every(box=>box.width<700)).toBe(true);
  // Compact card plus the 14-day mini chart requested on 2026-09-11 (about 85 px).
  expect(boxes.every(box=>box.height<420),`Card heights: ${boxes.map(box=>box.height).join(', ')}`).toBe(true);
  await expect(card(page,'Ava').locator('.roster-weight svg')).not.toBeVisible();
  for(const source of ['daily','nutrition','workouts']){
   const meter=card(page,'Ava').locator(`.roster-source-meter[data-source="${source}"]`);
   await expect(meter).toHaveAttribute('role','progressbar');await expect(meter).toHaveAttribute('aria-valuenow','7');await expect(meter).toHaveAttribute('aria-valuemax','14');
   expect(await meter.getAttribute('aria-valuetext')).toBeTruthy();
   await expect(card(page,'Noor').locator(`.roster-source-meter[data-source="${source}"]`)).toHaveAttribute('aria-valuenow','7');
  }
  await expect(card(page,'Finn').locator('.roster-source-meter[data-source="workouts"]')).toHaveAttribute('aria-valuenow','0');
  const meterColors=await card(page,'Ava').locator('.roster-source-meter>span').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor));expect(new Set(meterColors).size).toBe(3);
  const before=await card(page,'Ava').boundingBox();await card(page,'Ava').hover();
  await expect.poll(async()=>{const b=await card(page,'Ava').boundingBox();return b.width/before.width;}).toBeGreaterThan(1.05);
  expect(await card(page,'Ava').evaluate(node=>getComputedStyle(node).boxShadow)).not.toBe('none');
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-grid.png',fullPage:true});
  await card(page,'Finn').locator('.adherence-details summary').click();
  await expect(card(page,'Finn').locator('.adherence-details')).toContainText(/training/i);
  await expect(card(page,'Finn').locator('.adherence-details')).toContainText(/dagboek/i);
  await expect(card(page,'Finn').locator('.adherence-details')).toContainText(/voeding/i);
  await expect(card(page,'Finn').locator('.adherence-details')).toContainText('Wie 80% van de afspraken haalt, krijgt 100%.');
  // Dezelfde woorden als in de app (nr. 5): nergens nog adherence, check-in of workout in beeld.
  await expect(page.locator('main')).not.toContainText(/adherence|check-in|workout|daglog/i);
  await card(page,'Noor').locator('.adherence-details summary').click();
  await expect(card(page,'Noor').locator('.adherence-assumption')).toContainText('2 trainingen');
  await expect(card(page,'Noor').locator('.adherence-assumption')).toContainText('5 dagen dagboek');
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-score-explanation.png',fullPage:true});
  // Bron weg: geen enkele klant krijgt nog een verzonnen percentage.
  control.breek();await page.locator('#refresh-roster').click();
  await expect(card(page,'Leo')).toHaveAttribute('data-adherence','unknown',{timeout:20000});
  for(const name of ['Ava','Finn','Marie','Noor','Leo']){
   await expect(card(page,name)).toHaveAttribute('data-adherence','unknown');
   await expect(card(page,name).locator('.adherence-score')).toHaveText('');
   await expect(card(page,name).locator('.roster-source-meter[data-source="nutrition"]')).not.toHaveAttribute('role','progressbar');
  }
  await expect(page.locator('.roster-data-warning')).toBeVisible();
  await card(page,'Leo').locator('.adherence-details summary').click();await expect(card(page,'Leo').locator('.adherence-details')).toContainText(/voeding|gegevens/i);
  // Bron terug: dezelfde percentages als voor de storing.
  control.recover();await page.locator('#refresh-roster').click();
  await expect(card(page,'Leo')).toHaveAttribute('data-adherence','attention',{timeout:20000});await expect(card(page,'Leo').locator('.adherence-score')).toContainText('67');
  await expect(card(page,'Ava').locator('.adherence-score')).toContainText('67');
  await expect(card(page,'Noor')).toHaveAttribute('data-adherence','good');
  await noOverflow(page);expect(errors).toEqual([]);
 }finally{await context.close();}
});

test('the dashboard fills a wide desktop instead of a narrow column',async({browser})=>{
 test.setTimeout(45000);
 const {context,page}=await desktop(browser,{viewport:{width:2560,height:1200}});
 try{
  await visit(page,{failNutrition:false});
  const grid=page.locator('#roster-grid');
  // Het rooster mag niet in een smalle kolom blijven staan: bijna de volle breedte naast de zijbalk.
  const box=await grid.evaluate(node=>({grid:node.getBoundingClientRect().width,viewport:innerWidth}));
  expect(box.grid,'rooster gebruikt de breedte van het scherm').toBeGreaterThan(box.viewport-360);
  await noOverflow(page);
  await page.locator('#roster-density').fill('9');await page.locator('#roster-density').dispatchEvent('input');
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-breed.png'});
  await page.locator('#roster-density').fill('4');await page.locator('#roster-density').dispatchEvent('input');
  // Meer breedte betekent ook echt meer kolommen op dezelfde stand.
  // De schuif verwerkt hoogstens een verandering per beeldframe, dus de kolomwaarde
  // volgt een frame later; wachten tot ze klopt in plaats van meteen lezen.
  await expect.poll(()=>page.locator('#roster-density-value').textContent()).toBe('100%');
  const wide=await page.locator('#roster-grid').evaluate(node=>Number(getComputedStyle(node).getPropertyValue('--roster-columns')));
  await page.setViewportSize({width:1280,height:1200});
  await expect.poll(async()=>page.locator('#roster-grid').evaluate(node=>Number(getComputedStyle(node).getPropertyValue('--roster-columns')))).toBeLessThan(wide);
  await noOverflow(page);
 }finally{await context.close();}
});

test('card zoom scales width, height and contents together and preserves every client',async({browser})=>{
 const {context,page}=await desktop(browser);
 try{
  await visit(page,{failNutrition:false});const slider=page.locator('#roster-density');
  await expect(slider).toHaveAttribute('type','range');await expect(slider).toHaveAttribute('min','0');await expect(slider).toHaveAttribute('max','13');
  // Helemaal naar "Groter" is geen kaart meer maar de volle lijst.
  await slider.focus();await slider.press('Home');await expect(slider).toHaveValue('0');
  await expect(page.locator('#roster-density-value')).toHaveText('Lijst');
  await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','list');
  await expect.poll(()=>columns(page)).toBe(1);
  await expect(page.locator('#roster-view-list')).toHaveAttribute('aria-pressed','true');
  // Eén stap kleiner brengt de kaarten terug.
  await slider.press('ArrowRight');await expect(slider).toHaveValue('1');
  await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','grid');
  await expect(page.locator('#roster-density-value')).toHaveText('135%');
  await slider.press('ArrowRight');await expect(slider).toHaveValue('2');await expect.poll(()=>columns(page)).toBe(2);
  const measure=()=>card(page,'Ava').evaluate(node=>{const box=node.getBoundingClientRect(),name=node.querySelector('.client-identity strong').getBoundingClientRect(),meter=node.querySelector('.roster-source-meter').getBoundingClientRect(),action=node.querySelector('.roster-client-actions a').getBoundingClientRect();return {width:box.width,height:box.height,name:name.height,meter:meter.height,action:action.height};});
  const large=await measure();await expect(page.locator('#roster-density-value')).toHaveText('120%');
  await slider.press('End');await expect(slider).toHaveValue('13');
  // Helemaal naar "Kleiner": er passen minstens tien kaarten naast elkaar op een desktopscherm.
  // Het rooster telt er acht, dus meten we de berekende kolombreedte in plaats van de kaarten zelf.
  await expect(page.locator('#roster-density-value')).toHaveText('30%');
  const fits=await page.locator('#roster-grid').evaluate(node=>Number(getComputedStyle(node).getPropertyValue('--roster-columns')));
  expect(fits,'ruimte voor tien kaarten op een rij').toBeGreaterThanOrEqual(10);
  expect(await columns(page),'de acht klanten staan op één rij').toBe(8);
  const small=await measure();for(const key of Object.keys(large))expect(small[key]/large[key],`${key} scales proportionally`).toBeCloseTo(0.3/1.2,1);
  await expect(page.locator('#roster-density-value')).toHaveText('30%');
  await expect(page.locator('.roster-client')).toHaveCount(8);
  // Op de kleinste stand blijft elke kaart zichtbaar en bruikbaar breed (320 x 0,3 = 96 px).
  expect(await page.locator('.roster-client').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).display!=='none'&&node.getBoundingClientRect().width>=90))).toBe(true);
  await noOverflow(page);await page.screenshot({path:'.local/ui-proof/coach-dashboard-density-six.png',fullPage:true});
  await slider.press('ArrowLeft');await expect(slider).toHaveValue('12');
  await page.reload();await expect(page.locator('.roster-client')).toHaveCount(8,{timeout:20000});await expect(page.locator('#roster-density')).toHaveValue('12');
  await page.locator('#roster-view-list').click();await expect.poll(()=>columns(page)).toBe(1);await expect(page.locator('.roster-client')).toHaveCount(8);
  await page.locator('#roster-view-grid').click();await expect(page.locator('#roster-density')).toHaveValue('12');expect(await columns(page)).toBeGreaterThan(2);await noOverflow(page);
  // Vanuit de lijststand terugklikken naar kaarten zet de schuif één stap kleiner in plaats van vast te lopen.
  await slider.focus();await slider.press('Home');await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','list');
  await page.locator('#roster-view-grid').click();
  await expect(page.locator('#roster-density')).toHaveValue('1');await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','grid');
  // De keuze overleeft een herlaadbeurt, ook de lijststand.
  await slider.focus();await slider.press('Home');await page.reload();
  await expect(page.locator('.roster-client')).toHaveCount(8,{timeout:20000});
  await expect(page.locator('#roster-density')).toHaveValue('0');await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','list');
 }finally{await context.close();}
});

test('long-list toggle persists across reload while search and complete-score filters stay accurate',async({browser})=>{
 test.setTimeout(45000);
 const {context,page}=await desktop(browser);
 try{
  await visit(page,{failNutrition:false});await page.locator('#roster-view-list').click();
  await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','list');
  await expect(page.locator('#roster-view-list')).toHaveAttribute('aria-pressed','true');
  const boxes=await page.locator('.roster-client').evaluateAll(nodes=>nodes.map(node=>{const {x,y,width}=node.getBoundingClientRect();return {x,y,width};}));
  expect(new Set(boxes.map(box=>Math.round(box.x))).size).toBe(1);expect(new Set(boxes.map(box=>Math.round(box.y))).size).toBe(Object.keys(clients).length);
  await expect(card(page,'Ava').locator('.roster-body-composition')).toBeVisible();
  await expect(card(page,'Ava').locator('.roster-body-composition svg')).toHaveCount(2);
  await expect(card(page,'Ava').locator('.roster-body-composition svg').first().locator('circle')).toHaveCount(3);
  await expect(card(page,'Ava').locator('.roster-body-composition')).toContainText('18,5 %');
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-list.png',fullPage:true});
  await card(page,'Ava').screenshot({path:'.local/ui-proof/coach-dashboard-list-client.png'});
  await page.reload();await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','list',{timeout:20000});
  await page.locator('#zoek').fill('fINn');await expect(page.locator('.roster-client')).toHaveCount(1);await expect(card(page,'Finn')).toBeVisible();
  // Ava, Leo, Omar, Lotte en Emma loggen zeven van dertien dagen tegen een afspraak van
  // zeven per week: aandacht. Noor heeft geen afspraak en haalt met de mildere aanname wel.
  await page.locator('#zoek').fill('');await page.locator('#filter').selectOption('attention');await expect(page.locator('.roster-client')).toHaveCount(5);await expect(card(page,'Ava')).toBeVisible();await expect(card(page,'Leo')).toBeVisible();
  await page.locator('#filter').selectOption('good');await expect(page.locator('.roster-client')).toHaveCount(1);await expect(card(page,'Noor')).toBeVisible();
  await page.locator('#filter').selectOption('low');await expect(page.locator('.roster-client')).toHaveCount(2);await expect(card(page,'Marie')).toBeVisible();await expect(card(page,'Finn')).toBeVisible();
  // Alleen een onbereikbare bron laat de score nog weg.
  // Zonder bronstoring heeft elke klant een percentage; 'nog geen score' is leeg.
  await page.locator('#filter').selectOption('unknown');await expect(page.locator('.roster-client')).toHaveCount(0);
  await page.locator('#filter').selectOption('all');await page.locator('#roster-view-grid').click();await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','grid');await noOverflow(page);
 }finally{await context.close();}
});

// Sinds 22/12/2026 (nr. 20 van de werklijst) is de lijst op een gsm één regel per klant. De tegels, de schuif en de
// keuze tussen kaarten en lijst horen bij een computer.
test('op een gsm staat bovenaan wie aandacht vraagt, met de reden in woorden, en daaronder elke klant op één regel',async({page})=>{
 test.setTimeout(60000);const tijdelijk=[];
 try{
  // Pim logde negen dagen niets. Zita is dertig dagen klant en logde nog nooit. Juul is er pas sinds vandaag bij.
  const leeg={targets:false,daily:0,nutrition:0,workouts:0,metrics:false};
  for(const [naam,keuze] of [['Pim',{...leeg,daily:1,stil:8}],['Zita',leeg],['Juul',{...leeg,sinds:0}]])tijdelijk.push(await disposableClient(naam,keuze));
  const aantal=Object.keys(clients).length+tijdelijk.length,[pim,,juul]=tijdelijk.map(t=>t.actor.user.id);
  await page.setViewportSize({width:390,height:844});await login(page);await page.goto(`${origin}/coach/`);
  await expect(page.locator('.roster-client')).toHaveCount(aantal,{timeout:20000});
  const aandacht=page.locator('#roster-aandacht');await expect(aandacht.getByRole('heading',{name:'Vraagt aandacht'})).toBeVisible();
  await expect(aandacht.locator('[data-klant]')).toHaveText([/Pim\s*9 dagen niets gelogd/,/Zita\s*Nog niets gelogd/]);
  await expect(page.getByRole('heading',{name:'Alle klanten'})).toBeVisible();await expect(card(page,'Ava')).toContainText(/Ava\s*Trainde gisteren/);
  await expect(page.locator(`.roster-client[data-client-id="${juul}"]`)).toContainText(/Juul\s*Nieuw sinds deze week/);
  for(const width of [320,390,430,820]){
   await page.setViewportSize({width,height:844});await noOverflow(page);
   await expect(page.locator('#roster-density,#roster-view-grid,#filter,#roster-stats,.roster-method').filter({visible:true})).toHaveCount(0);
   await expect(page.locator('.roster-client')).toHaveCount(aantal);expect(await columns(page)).toBe(1);
   // Eén regel: hoogstens de hoogte van twee regels tekst, en alles wat je kunt aantikken is minstens 44 px.
   const rijen=await page.locator('.roster-client').evaluateAll(nodes=>nodes.map(node=>({rij:node.getBoundingClientRect().height,link:node.querySelector('a').getBoundingClientRect().height,halter:node.querySelector('.roster-log-workout').getBoundingClientRect().height,breed:node.querySelector('.roster-log-workout').getBoundingClientRect().width})));
   expect(rijen.every(maat=>maat.rij<=90&&maat.link>=44&&maat.halter>=44&&maat.breed>=44),JSON.stringify(rijen)).toBe(true);
   expect(await page.locator('#zoek').evaluate(node=>parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
  }
  // Zoeken laat enkel de lijst staan.
  await page.setViewportSize({width:390,height:844});
  await page.locator('#zoek').fill('aV');await expect(page.locator('.roster-client')).toHaveCount(1);await expect(card(page,'Ava')).toBeVisible();await expect(aandacht).toBeHidden();
  expect(await page.evaluate(()=>visualViewport.scale)).toBe(1);
  await page.locator('#zoek').fill('');await expect(page.locator('.roster-client')).toHaveCount(aantal);await expect(aandacht).toBeVisible();
  await page.screenshot({path:'.local/ui-proof/coach-dashboard-mobile.png'});
  await expect(page.locator('main')).not.toContainText(/adherence|check-in|workout|daglog/i);
  // Breder worden toont de kaarten, met dezelfde "Vraagt aandacht" erboven.
  await page.setViewportSize({width:1280,height:900});await expect(page.locator('#roster-grid')).toHaveAttribute('data-view','grid');
  await expect(page.locator('#roster-density')).toBeVisible();await expect(aandacht.locator('[data-klant]')).toHaveCount(2);await expect(page.locator('article.roster-client')).toHaveCount(aantal);
  // De reden brengt je naar de klant, en daar staat ze ook.
  await page.setViewportSize({width:390,height:844});await aandacht.locator(`[data-klant="${pim}"]`).click();
  await expect(page.locator('#client-name')).toHaveText('Pim');await expect(page.locator('.cg-bekijken')).toHaveText(/Even bekijken\s*9 dagen niets gelogd\.\s*Je schreef nog geen bericht\./);
 }finally{for(const klant of tijdelijk)await klant.remove();}
});

test('de lijst op een gsm haalt minder op dan de kaarten op een computer, en nooit per klant',async({browser})=>{
 test.setTimeout(45000);
 const tel=async viewport=>{
  const {context,page}=await desktop(browser,{viewport}),adressen=[];
  page.on('request',verzoek=>{if(verzoek.url().includes('/rest/v1/'))adressen.push(decodeURIComponent(verzoek.url()));});
  try{await visit(page,{failNutrition:false});await expect(page.locator('#roster-updated')).toContainText('Bijgewerkt');return adressen;}finally{await context.close();}
 };
 const gsm=await tel({width:390,height:844}),computer=await tel({width:1440,height:1000});
 expect(gsm.length,gsm.join('\n')).toBeLessThanOrEqual(5);expect(computer.length,computer.join('\n')).toBeLessThanOrEqual(12);
 for(const adres of [...gsm,...computer])expect(adres).not.toMatch(/user_id=eq\./);
});

test('de klantpagina op een gsm: tabs meteen onder de naam, één regel per dag, en "terug" brengt je waar je was',async({page})=>{
 test.setTimeout(45000);const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.setViewportSize({width:390,height:844});await login(page);
 await page.goto(`${origin}/coach/`);await card(page,'Ava').locator('a').first().click();
 await expect(page.locator('#client-name')).toHaveText('Ava');await expect(page.getByRole('tab')).toHaveText(['Overzicht','Training','Voeding','Dagboek','Meer']);
 await expect(page.getByRole('tab',{name:'Overzicht'})).toHaveAttribute('aria-selected','true');
 // Zonder scrollen: terug, naam, tabs, de twee knoppen en de eerste dag.
 for(const plek of [page.getByRole('link',{name:'Klanten'}).first(),page.getByRole('link',{name:'Training loggen'}),page.getByRole('link',{name:'Feedback'}),page.getByRole('heading',{name:'Laatste dagen'}),page.locator('[data-open^="dag-"]').first()])await expect(plek).toBeInViewport();
 await expect(page.locator('[data-open^="dag-"]').first()).toContainText('Goed, Full body, 650 kcal');
 await expect(page.locator('[data-open^="dag-"]')).toHaveCount(7);await page.getByRole('button',{name:'Oudere dagen'}).click();await expect(page.locator('[data-open^="dag-"]')).toHaveCount(9);
 // Voeding: één regel per dag; een tik opent die dag, met de maaltijden bovenaan en zonder tabel.
 await page.getByRole('tab',{name:'Voeding'}).click();
 const dagen=page.locator('#panel-nutrition [data-open^="dag-"]');await expect(dagen).toHaveCount(8);await expect(dagen.first()).toContainText('650 kcal, 40 g eiwit');
 await expect(page.locator('table')).toHaveCount(0);
 const vierde=dagen.nth(3);await vierde.click();
 await expect(page.locator('#client-name')).toBeFocused();await expect(page.locator('.cg-kaart h2').first()).toHaveText('Voeding');
 await expect(page.locator('.cg-kaart').first()).toContainText(/Lunch\s*650 kcal\s*Testportie\s*200 g, 650 kcal/);await expect(page.locator('#klant-terug')).toContainText('Ava');
 await expect(page.locator('table')).toHaveCount(0);
 // Terug, met de knop in de pagina of die van de browser: dezelfde tab, en de focus op de rij waar je vandaan kwam.
 await page.locator('#klant-terug').click();await expect(vierde).toBeFocused();
 await vierde.click();await expect(page.locator('#klant-terug')).toContainText('Ava');await page.goBack();await expect(vierde).toBeFocused();
 // Onder Meer staat al de rest, en elk onderdeel opent.
 await page.getByRole('tab',{name:'Meer'}).click();
 for(const [naam,element] of [['Progressie','#client-progress'],['Doelen en afspraken','#edit-targets'],['Vragen voor Ava','#vragen-lijst'],['Beginscherm van de klant','#beginscherm-form'],['Voortgangsrapport','#rapport-geschiedenis'],['Kompas','#kompas-enable']]){
  await page.getByRole('link',{name:new RegExp(`^${naam}`)}).click();await expect(page.locator(element)).toBeVisible();await noOverflow(page);
  await page.locator('#klant-terug').click();await expect(page.getByRole('tab',{name:'Meer'})).toHaveAttribute('aria-selected','true');
 }
 await expect(page.getByRole('link',{name:'Logboek exporteren'})).toHaveAttribute('href',`/coach/doc.html?klant=${clients.Ava.user.id}`);
 // Op het smalste toestel passen de vijf tabs naast elkaar, en is alles wat je aantikt groot genoeg.
 await page.setViewportSize({width:320,height:640});
 expect(await page.locator('.cg-tabs').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
 for(const tab of ['Overzicht','Training','Voeding','Dagboek','Meer']){
  await page.getByRole('tab',{name:tab}).click();await noOverflow(page);
  expect(await page.locator('main a,main button,main summary').filter({visible:true}).evaluateAll(nodes=>nodes.filter(node=>node.getBoundingClientRect().height<43.5).map(node=>node.outerHTML.slice(0,120)))).toEqual([]);
  expect(await page.locator('main').evaluate(main=>[...main.querySelectorAll('*')].filter(node=>[...node.childNodes].some(kind=>kind.nodeType===3&&kind.textContent.trim())&&node.getClientRects().length&&parseFloat(getComputedStyle(node).fontSize)<13).map(node=>node.outerHTML.slice(0,120)))).toEqual([]);
  await expect(page.locator('main')).not.toContainText(/adherence|check-in|workout|daglog| — /i);
 }
 // "Klanten" bovenaan de tabs gaat altijd naar de lijst.
 await page.locator('#klant-terug').click();await expect(page.locator('.roster-client')).toHaveCount(8,{timeout:20000});
 expect(errors).toEqual([]);
});

test('een training loggen op een gsm: vanaf het haltertje in de lijst tot de regel op het tabblad Training',async({page})=>{
 test.setTimeout(60000);let disposable=null;
 try{
  disposable=await disposableClient('Mila',{daily:0,nutrition:0,workouts:0});
  await page.setViewportSize({width:390,height:844});await login(page);await page.goto(`${origin}/coach/`);
  await page.locator(`.roster-client[data-client-id="${disposable.actor.user.id}"] .roster-log-workout`).click();
  await expect(page.locator('#client-name')).toHaveText('Training loggen');await expect(page.locator('#workout-entry-form')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('log')).toBe(null);await noOverflow(page);
  // Wat ingevuld is, blijft staan als je even gaat kijken op een ander scherm.
  await page.locator('[data-line="0"] [data-field="exercise_name"]').fill('Bench Press');
  await page.locator('#klant-terug').click();await expect(page.locator('#client-name')).toHaveText('Mila');await page.getByRole('link',{name:'Training loggen'}).click();
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('Bench Press');
  for(const [veld,waarde] of [['sets','2'],['reps','8'],['kg','62.5']])await page.locator(`[data-line="0"] [data-field="${veld}"]`).fill(waarde);
  await page.locator('#workout-entry-save').click();await expect(page.locator('#mdk-toasts .toast')).toContainText('Training opgeslagen');
  const blad=page.locator('dialog.klaar-venster');await blad.waitFor({state:'visible',timeout:5000}).then(()=>blad.getByRole('button',{name:'Klaar'}).click()).catch(()=>{});
  await expect(page.getByRole('tab',{name:'Training'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#panel-training [data-open^="dag-"]')).toHaveText(/Vandaag\s*Losse training, 1 oefening, 2 sets/);
  await page.locator('#panel-training [data-open^="dag-"]').click();await expect(page.locator('.cg-oefeningen')).toHaveText(/Bench Press\s*62,5 kg × 8, 8/);
 }finally{await disposable?.remove();}
});

test('reduced motion disables hover enlargement and animated transitions',async({browser})=>{
 const {context,page}=await desktop(browser,{reducedMotion:'reduce'});
 try{
  await visit(page,{failNutrition:false});const node=card(page,'Ava');const before=await node.boundingBox();await node.hover();
  const after=await node.boundingBox();expect(Math.abs(after.width-before.width)).toBeLessThan(1);
  const duration=await node.evaluate(element=>getComputedStyle(element).transitionDuration.split(',').map(value=>parseFloat(value)));
  expect(duration.every(value=>value<=.01)).toBe(true);await noOverflow(page);
 }finally{await context.close();}
});

test('coach can agree on all three frequencies and the saved agreement replaces the assumption',async({browser})=>{
 test.setTimeout(45000);const {context,page}=await desktop(browser);const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 try{
  await visit(page,{failNutrition:false});await expect(card(page,'Noor')).toHaveAttribute('data-adherence','good');
  await card(page,'Noor').locator('.adherence-details summary').click();await expect(card(page,'Noor').locator('.adherence-assumption')).toBeVisible();
  await page.goto(`${origin}/coach/klant.html?id=${clients.Noor.user.id}&edit=targets`);
  await expect(page.locator('#targets-form')).toBeVisible();
  await page.locator('[name="valid_from"]').fill(day(7));
  // Vier per week: zeven gelogde dagen is meer dan 80% van de afspraak en telt dus als 100%.
  for(const name of ['workouts_per_week','checkins_per_week','nutrition_days_per_week'])await page.locator(`[name="adherence_${name}"]`).fill('4');
  await page.getByRole('button',{name:'Doelen opslaan',exact:true}).click();
  await expect(page.locator('#targets-form')).toHaveCount(0);
  const saved=check(await coach.db.from('targets').select('id,data,valid_from').eq('user_id',clients.Noor.user.id));
  expect(saved).toHaveLength(1);expect(saved[0].data.adherence).toEqual({workouts_per_week:4,checkins_per_week:4,nutrition_days_per_week:4});expect(saved[0].valid_from).toBe(day(7));
  await page.goto(`${origin}/coach/`);await expect(card(page,'Noor')).toHaveAttribute('data-adherence','good',{timeout:20000});await expect(card(page,'Noor').locator('.adherence-score')).toContainText('100');
  await card(page,'Noor').locator('.adherence-details summary').click();await expect(card(page,'Noor').locator('.adherence-assumption')).toHaveCount(0);
  expect(errors).toEqual([]);
 }finally{
  // Restore the no-expectations fixture even if the UI assertion failed.
  check(await admin.from('targets').delete().eq('user_id',clients.Noor.user.id));
  await context.close();
 }
});

test('clicked client shows stable latest values above full historical metric and strength charts',async({browser})=>{
 test.setTimeout(45000);const {context,page}=await desktop(browser);const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 try{
  await visit(page,{failNutrition:false});await card(page,'Ava').locator('.client-identity').click();
  await expect(page.locator('#client-current-stats')).toBeVisible();
  await expect(page.locator('#client-current-stats [data-stat="weight"] strong')).toContainText('78');
  await expect(page.locator('#client-current-stats [data-stat="weight"] time')).toHaveAttribute('datetime',day(1));
  await expect(page.locator('#client-current-stats [data-stat="kcal"] strong')).toContainText('650');
  const latest=await page.locator('#client-current-stats').innerText();
  expect(await page.locator('#client-current-stats').evaluate(element=>element.compareDocumentPosition(document.querySelector('#client-weight-chart'))&Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  expect(await page.locator('#client-progress').evaluate(element=>element.compareDocumentPosition(document.querySelector('#client-records'))&Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  await page.locator('#history-metric').selectOption('weight');await page.locator('#history-range [data-range="14"]').click();
  await expect(page.locator('#client-history-result tbody tr')).toHaveCount(7);
  await page.locator('#history-range [data-range="all"]').click();await expect(page.locator('#client-history-result tbody tr')).toHaveCount(9);
  await expect(page.locator('#client-history-result')).toContainText('86 kg');
  const scrubber=page.locator('#client-history-result .client-chart-scrubber');await scrubber.focus();await scrubber.press('Home');await expect(page.locator('#history-chart-value')).toContainText('86 kg');
  await scrubber.press('End');await expect(page.locator('#history-chart-value')).toContainText('78 kg');
  await expect(page.locator('#client-current-stats')).toHaveText(latest,{useInnerText:true});
  await page.locator('#history-metric').selectOption('kcal');await expect(page.locator('#client-history-result tbody tr')).toHaveCount(8);await expect(page.locator('#client-history-result')).toContainText('1.200 kcal');
  await page.locator('#history-metric').selectOption('sessionVolume');await expect(page.locator('#client-history-result')).toContainText('500 kg');
  await page.locator('#history-metric').selectOption('strength');await page.locator('#history-exercise').selectOption({label:'Squat'});
  await expect(page.locator('#client-history-result tbody tr')).toHaveCount(16);await expect(page.locator('#client-history-result')).toContainText('70 kg');await expect(page.locator('#client-history-result')).toContainText('50,7 kg');
  await expect(page.locator('#client-history-result .client-chart-legend')).toContainText('Zwaarste set');await expect(page.locator('#client-history-result .client-chart-legend')).toContainText('Geschatte 1RM');
  await page.locator('#history-exercise').selectOption({label:'Row'});await expect(page.locator('#client-history-result tbody tr')).toHaveCount(2);
  await page.locator('#history-metric').selectOption('exerciseVolume');await expect(page.locator('#client-history-result')).toContainText('200 kg');
  await page.locator('#period').selectOption('all');await expect(page.locator('#client-current-stats')).toHaveText(latest,{useInnerText:true});
  await page.locator('#history-metric').selectOption('strength');await page.locator('#history-exercise').selectOption({label:'Squat'});
  await noOverflow(page);await page.screenshot({path:'.local/ui-proof/client-progress-desktop.png',fullPage:true});
  await page.locator('#client-body-chart').screenshot({path:'.local/ui-proof/client-body-history.png'});
  await page.locator('#client-history-chart').screenshot({path:'.local/ui-proof/client-history-exercise.png'});
  // Op een gsm is Progressie een eigen scherm achter Meer, met dezelfde grafieken en dezelfde keuze.
  await page.setViewportSize({width:390,height:844});await expect(page.locator('#client-progress')).toHaveCount(0);
  await page.getByRole('tab',{name:'Meer'}).click();await page.getByRole('link',{name:'Progressie',exact:true}).click();
  await expect(page.locator('#history-metric')).toHaveValue('strength');
  await expect(page.locator('#client-history-chart svg')).toHaveAttribute('viewBox','0 0 340 240');await noOverflow(page);
  // Na een andere schermbreedte tekent client-progress.js de grafieken 80 ms later opnieuw: eerst laten uitkomen, dan meten en fotograferen.
  await page.waitForTimeout(600);
  expect(await page.locator('#history-metric,#history-exercise').evaluateAll(nodes=>nodes.every(node=>parseFloat(getComputedStyle(node).fontSize)>=16&&node.getBoundingClientRect().height>=44))).toBe(true);
  await page.locator('#client-current-stats').screenshot({path:'.local/ui-proof/client-current-mobile.png'});await page.locator('#client-history-chart').screenshot({path:'.local/ui-proof/client-history-mobile.png'});
  expect(errors).toEqual([]);
 }finally{await context.close();}
});

test('client historical chart distinguishes an empty source from an unavailable source',async({browser})=>{
 test.setTimeout(45000);const {context,page}=await desktop(browser);
 try{
  await visit(page,{failNutritionClient:'Leo'});await card(page,'Marie').locator('.client-identity').click();await expect(page.locator('#client-progress')).toBeVisible();
  await page.locator('#history-metric').selectOption('kcal');await expect(page.locator('#client-history-result')).toContainText('Niets in deze periode.');await expect(page.locator('#client-history-result svg')).toHaveCount(0);
  await page.goto(`${origin}/coach/klant.html?id=${clients.Leo.user.id}`);await expect(page.locator('#client-progress')).toBeVisible({timeout:20000});
  await page.locator('#history-metric').selectOption('kcal');await expect(page.locator('#client-history-result')).toContainText('Kon niet laden.');await expect(page.locator('#client-history-result svg')).toHaveCount(0);
  await expect(page.locator('#client-current-stats [data-stat="kcal"]')).toHaveAttribute('data-status','unknown');await expect(page.locator('#client-current-stats [data-stat="kcal"] strong')).toHaveText('Niet geladen');
  await page.locator('#client-history-chart').screenshot({path:'.local/ui-proof/client-history-source-error.png'});
  await page.locator('#history-metric').selectOption('weight');await expect(page.locator('#client-history-result svg')).toBeVisible();
  await page.locator('#client-history-chart').screenshot({path:'.local/ui-proof/client-history-partial-source.png'});
 }finally{await context.close();}
});

test('coach logs a workout on behalf of a client; the programme prefills and the row lands as the client app writes it',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const page=await context.newPage();
 let disposable=null;
 try{
  // Eigen klant voor deze test, met één toegewezen programma zodat de kiezer iets te kiezen heeft.
  disposable=await disposableClient('Wout',{daily:0,nutrition:0,workouts:0});const klant=disposable.actor;
  check(await admin.from('programs').insert({user_id:klant.user.id,data:{program_id:'p-qa',program_name:'Kracht 3x',status:'actief',workouts:[
   {workout_id:'w-qa',workout_name:'Dag 1 Push',exercises:[{exercise_id:'ex_001',exercise_name:'Bankdrukken',sets:3,reps_target:'6–8'},{exercise_id:'ex_002',exercise_name:'Schouderdrukken',sets:2,reps_target:'8–10'}]},
  ]}}));
  await login(page);await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}#training`);
  const form=page.locator('#workout-entry-form');await expect(form).toBeVisible();
  // Zonder invoer weigert het formulier, met een leesbare melding en zonder rij in de database.
  await page.locator('#workout-entry-save').click();
  await expect(page.locator('#workout-entry-status')).toContainText('minstens één oefening');
  expect(check(await admin.from('workout_logs').select('id').eq('user_id',klant.user.id))).toHaveLength(0);
  // De gekozen workout vult de oefeningen en de voorgeschreven sets in.
  await page.locator('#workout-entry-option').selectOption({label:'Kracht 3x · Dag 1 Push'});
  await expect(page.locator('[data-line]')).toHaveCount(2);
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('Bankdrukken');
  await expect(page.locator('[data-line="0"] [data-field="sets"]')).toHaveValue('3');
  await expect(page.locator('[data-line="1"] [data-field="exercise_name"]')).toHaveValue('Schouderdrukken');
  // Alleen de eerste oefening is echt gedaan; de tweede regel blijft leeg en telt niet mee.
  await page.locator('[data-line="0"] [data-field="reps"]').fill('8');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('62.5');
  await page.locator('[data-line="0"] [data-field="rpe"]').fill('8');
  await page.locator('#workout-entry-save').click();
  await expect(page.locator('#mdk-toasts .toast')).toContainText('Training opgeslagen');
  // Na het opslaan: het overzicht van de klant-app, met de figuur en de sets per spier. Een eerste keer is geen record.
  const blad=page.locator('dialog.klaar-venster');
  await expect(blad).toBeVisible();
  await expect(blad.locator('#klaar-titel')).toHaveText('Dag 1 Push · Wout');
  await expect(blad.locator('.klaar-aantal')).toHaveText('1 oefening gedaan');
  await expect(blad.locator('.spierkaart-svg')).toHaveCount(2);
  await expect(blad.locator('.klaar-rij').first()).toContainText('Borst');
  await expect(blad.locator('.klaar-records')).toHaveCount(0);
  await blad.getByRole('button',{name:'Klaar'}).click();
  await expect(blad).toBeHidden();
  const rows=check(await admin.from('workout_logs').select('log_date,request_id,data').eq('user_id',klant.user.id));
  expect(rows).toHaveLength(1);
  expect(rows[0].log_date).toBe(today());
  expect(rows[0].request_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(rows[0].data.workout_name).toBe('Dag 1 Push');
  expect(rows[0].data.program_id).toBe('p-qa');
  expect(rows[0].data.logged_by).toBe('coach');
  expect(rows[0].data.sets).toHaveLength(3);
  expect(rows[0].data.sets.map(s=>s.set_num)).toEqual([1,2,3]);
  expect(rows[0].data.sets[0]).toMatchObject({exercise_id:'ex_001',exercise_name:'Bankdrukken',reps:8,weight_kg:62.5,rpe:8});
  // De training staat meteen in de lijst van de klant en het formulier is weer leeg.
  await expect(page.locator('#panel-training')).toContainText('Dag 1 Push');
  // De ingevulde RPE moet ook zichtbaar zijn in de lijst, niet als streepje onder RIR.
  await expect(page.locator('#panel-training .coach-table').last()).toContainText('62,5 kg');
  await expect(page.locator('#panel-training .coach-table').last().locator('tbody tr').first()).toContainText('8');
  await expect(page.locator('[data-line]')).toHaveCount(1);
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('');
  await page.setViewportSize({width:390,height:844});await noOverflow(page);
  // Een andere vensterbreedte hertekent het paneel kort daarna: eerst dat afwachten, dan pas het beeld nemen.
  await page.waitForTimeout(250);
  await page.locator('#panel-training').screenshot({path:'.local/ui-proof/coach-workout-loggen.png'});
  // Een losse training blijft los, ook al heeft deze klant programma's: de lege keuze is geen index.
  await page.setViewportSize({width:1280,height:900});
  await page.locator('[data-line="0"] [data-field="exercise_name"]').fill('Roeien');
  await page.locator('[data-line="0"] [data-field="sets"]').fill('1');
  await page.locator('[data-line="0"] [data-field="reps"]').fill('10');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('0');
  await page.locator('#workout-entry-save').click();
  // Het formulier leegt zich pas na een geslaagde opslag; dat is het signaal om in de database te kijken.
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('');
  await expect(page.locator('#mdk-toasts .toast')).toHaveCount(2);
  const los=check(await admin.from('workout_logs').select('data').eq('user_id',klant.user.id)).map(r=>r.data).find(d=>d.workout_name==='Losse training');
  expect(los,'een losse training mag niet onder het eerste programma belanden').toBeTruthy();
  expect(los.program_id).toBe('');expect(los.workout_id).toBe('');
  expect(los.sets).toHaveLength(1);expect(los.sets[0].exercise_name).toBe('Roeien');
  // Een andere workout kiezen met ingevulde regels vraagt eerst bevestiging.
  await page.locator('[data-line="0"] [data-field="reps"]').fill('5');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#workout-entry-option').selectOption({label:'Kracht 3x · Dag 1 Push'});
  await expect(page.locator('#workout-entry-option')).toHaveValue('');
  await expect(page.locator('[data-line="0"] [data-field="reps"]')).toHaveValue('5');
 }finally{await context.close();await disposable?.remove();}
});

test('het logpaneel toont per oefening de historiek achter het agenda-icoon, en na het opslaan de nieuwe records met confetti',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const page=await context.newPage();
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 let disposable=null;
 try{
  disposable=await disposableClient('Jef',{daily:0,nutrition:0,workouts:0});const klant=disposable.actor;
  const sessie=(dagen,sets)=>({user_id:klant.user.id,log_date:day(dagen),request_id:randomUUID(),data:{datum:day(dagen),program_id:'',workout_id:'',workout_name:'Bovenlichaam',sets:sets.map(([id,naam,reps,kg,rpe],i)=>({exercise_id:id,exercise_name:naam,set_num:i+1,reps,weight_kg:kg,rpe}))}});
  check(await admin.from('workout_logs').insert([
   sessie(14,[['ex_001','Bench Press (Barbell)',8,60,7],['ex_001','Bench Press (Barbell)',8,60,8]]),
   sessie(7,[['ex_001','Bench Press (Barbell)',8,62.5,8],['ex_001','Bench Press (Barbell)',6,62.5,9],['ex_025','Back Squat',5,100,8]]),
  ]));
  await login(page);await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}#training`);
  await expect(page.locator('#workout-entry-form')).toBeVisible();
  // Zonder oefening valt er niets op te zoeken: het icoon staat uit.
  const icoon=page.locator('[data-history-line="0"]');
  await expect(icoon).toBeDisabled();
  // De oefening komt uit de bibliotheek (de wisselknop), zodat ze dezelfde is als in de eerdere trainingen.
  const kies=async()=>{await page.locator('[data-swap-line="0"]').click();await page.locator('#entry-swap-search').fill('Bench Press (Barbell)');await page.locator('[data-pick="ex_001"]').click();};
  await kies();
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('Bench Press (Barbell)');
  await expect(icoon).toBeEnabled();
  await expect(icoon).toHaveAttribute('aria-label','Historiek van deze oefening');
  expect((await icoon.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await icoon.click();
  // De historiek: de zwaarste set ooit en elke sessie met al haar sets, de nieuwste eerst.
  const historiek=page.locator('dialog.entry-history-dialog');
  await expect(historiek).toBeVisible();
  await expect(historiek.locator('h2')).toHaveText('Bench Press (Barbell)');
  await expect(historiek.locator('.eyebrow')).toHaveText('Historiek · Jef');
  await expect(historiek.locator('.entry-history-record')).toContainText('62,5 kg × 8');
  await expect(historiek.locator('.entry-history-session')).toHaveCount(2);
  await expect(historiek.locator('.entry-history-session').first()).toContainText('62,5 kg × 8 (RPE 8), 6 (RPE 9)');
  await expect(historiek.locator('.entry-history-session').last()).toContainText('60 kg × 8 (RPE 7), 8 (RPE 8)');
  await page.screenshot({path:'.local/ui-proof/coach-historiek-oefening.png'});
  await historiek.getByRole('button',{name:'Sluiten'}).click();
  await expect(historiek).toBeHidden();await expect(icoon).toBeFocused();
  // Een oefening die de klant nog nooit deed.
  await page.locator('#workout-entry-add').click();
  await page.locator('[data-line="1"] [data-field="exercise_name"]').fill('Kabel fly');
  await page.locator('[data-history-line="1"]').click();
  await expect(historiek).toContainText('Jef heeft deze oefening nog niet gelogd.');
  await page.keyboard.press('Escape');await expect(historiek).toBeHidden();
  await page.locator('[data-remove-line="1"]').click();
  // Zwaarder en met meer volume dan ooit: na het opslaan staat het record onder de figuur, voor de sets.
  await page.locator('[data-line="0"] [data-field="sets"]').fill('3');
  await page.locator('[data-line="0"] [data-field="reps"]').fill('8');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('65');
  await page.locator('#workout-entry-save').click();
  const blad=page.locator('dialog.klaar-venster');
  await expect(blad).toBeVisible();
  await expect(blad.locator('.klaar-aantal')).toHaveText('1 oefening gedaan');
  const records=blad.locator('.klaar-records');
  await expect(records.locator('.klaar-records-kop')).toHaveText('Nieuw record');
  await expect(records.locator('.klaar-record strong')).toHaveText('Bench Press (Barbell)');
  await expect(records.locator('[data-soort="gewicht"]')).toHaveText('Zwaarste set: 65 kg × 8. Het vorige record was 62,5 kg.');
  await expect(records.locator('[data-soort="volume"]')).toHaveText('Meeste volume: 1.560 kg. Het vorige record was 960 kg.');
  await expect(records.locator('.klaar-confetti i')).toHaveCount(14);
  expect(await records.locator('.klaar-confetti i').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-confetti');
  // Volgorde op het blad: figuur, records, sets per spier.
  const y=async sel=>(await blad.locator(sel).first().boundingBox()).y;
  expect(await y('.spierkaart')).toBeLessThan(await y('.klaar-records'));
  expect(await y('.klaar-records')).toBeLessThan(await y('.klaar-rijen'));
  // Halfweg de confetti, als beeldbewijs.
  await page.waitForTimeout(900);
  await page.screenshot({path:'.local/ui-proof/coach-workout-klaar-record.png'});
  // Het lichaam is te kiezen en blijft bewaard per klant; het blad wordt dan zonder confetti hertekend.
  await blad.getByRole('button',{name:'Vrouw'}).click();
  await expect(blad.getByRole('button',{name:'Vrouw'})).toHaveAttribute('aria-pressed','true');
  await expect(blad).toHaveClass(/klaar-venster--stil/);
  expect(await page.evaluate(id=>localStorage.getItem(`mdk2-coach-spierkaart-${id}`),klant.user.id)).toBe('vrouw');
  await blad.getByRole('button',{name:'Klaar'}).click();
  await expect(blad).toBeHidden();await expect(page.locator('#workout-entry-add')).toBeFocused();
  expect(check(await admin.from('workout_logs').select('id').eq('user_id',klant.user.id))).toHaveLength(3);
  // Een training zonder iets nieuws of zonder gekende spieren opent geen blad.
  await page.locator('[data-line="0"] [data-field="exercise_name"]').fill('Wandelen met gewicht');
  await page.locator('[data-line="0"] [data-field="sets"]').fill('1');
  await page.locator('[data-line="0"] [data-field="reps"]').fill('10');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('5');
  await page.locator('#workout-entry-save').click();
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('');
  await page.waitForTimeout(600);await expect(blad).toBeHidden();
  // Met minder beweging: geen confetti.
  await page.emulateMedia({reducedMotion:'reduce'});
  await kies();
  await page.locator('[data-line="0"] [data-field="sets"]').fill('1');
  await page.locator('[data-line="0"] [data-field="reps"]').fill('8');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('70');
  await page.locator('#workout-entry-save').click();
  await expect(blad).toBeVisible();
  await expect(blad.locator('.klaar-confetti')).toBeHidden();
  await expect(blad.locator('[data-soort="gewicht"]')).toContainText('70 kg × 8');
  await blad.getByRole('button',{name:'Klaar'}).click();
  expect(fouten).toEqual([]);
 }finally{await context.close();if(disposable)await disposable.remove();}
});

test('the dashboard card carries a dumbbell shortcut that opens the workout form for that client',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const page=await context.newPage();
 try{
  await login(page);await page.goto(`${origin}/coach/`);
  const button=card(page,'Ava').locator('.roster-log-workout');
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('href',`/coach/klant.html?id=${clients.Ava.user.id}&log=workout#training`);
  await expect(button).toHaveAttribute('aria-label',/Training loggen voor Ava/);
  // Klein maar aantikbaar, ook met een vinger.
  expect(await button.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  // Hij staat in de ingeklapte kaart, niet enkel in de uitgeklapte.
  expect(await button.evaluate(el=>getComputedStyle(el).display)).not.toBe('none');
  await button.click();
  await expect(page.locator('#workout-entry-form')).toBeVisible();
  await expect(page.locator('#tab-training')).toHaveAttribute('aria-selected','true');
  // De deeplink ruimt zichzelf op, zodat een herlaadbeurt niet opnieuw springt.
  expect(new URL(page.url()).searchParams.get('log')).toBe(null);
  await page.setViewportSize({width:390,height:844});await noOverflow(page);
  await page.goto(`${origin}/coach/`);
  await card(page,'Ava').scrollIntoViewIfNeeded();
  await card(page,'Ava').screenshot({path:'.local/ui-proof/coach-kaart-halterknop.png'});
 }finally{await context.close();}
});

test('an exercise unfolds into one row per set, and each set is stored with its own numbers',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const page=await context.newPage();
 let disposable=null;
 try{
  disposable=await disposableClient('Jules',{daily:0,nutrition:0,workouts:0});const klant=disposable.actor;
  check(await admin.from('programs').insert({user_id:klant.user.id,data:{program_id:'p-sets',program_name:'Full body',status:'actief',workouts:[
   {workout_id:'w-sets',workout_name:'Dag A',exercises:[{exercise_id:'ex_sq',exercise_name:'Squat',sets:3,reps_target:'5'}]},
  ]}}));
  await login(page);await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}&log=workout#training`);
  await page.locator('#workout-entry-option').selectOption({label:'Full body · Dag A'});
  await expect(page.locator('[data-line="0"] [data-field="sets"]')).toHaveValue('3');
  // Nog nooit gedaan: in de vakken staat dan geen verzonnen cijfer.
  expect(await page.locator('[data-line="0"] input[type="number"]').evaluateAll(n=>n.map(i=>i.placeholder))).toEqual(['','','','']);
  // Dichtgeklapt: één snelle regel. Het pijltje vouwt de sets open.
  await expect(page.locator('[data-setrows="0"]')).toHaveCount(0);
  await page.locator('[data-toggle-line="0"]').click();
  await expect(page.locator('[data-toggle-line="0"]')).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(3);
  // De snelle velden maken plaats voor een samenvatting.
  await expect(page.locator('[data-line="0"] [data-field="reps"]')).toHaveCount(0);
  // Per set een eigen invoer: de derde set was zwaarder en ging minder diep.
  for(const [row,reps,kg,rpe] of [[0,'5','100','7'],[1,'5','100','8'],[2,'3','110','9']]){
   await page.locator(`[data-set-line="0"][data-set-row="${row}"] [data-set-field="reps"]`).fill(reps);
   await page.locator(`[data-set-line="0"][data-set-row="${row}"] [data-set-field="kg"]`).fill(kg);
   await page.locator(`[data-set-line="0"][data-set-row="${row}"] [data-set-field="rpe"]`).fill(rpe);
  }
  // Het aantal sets stuurt de regels meteen, zonder dat de focus wegspringt.
  await page.locator('[data-line="0"] [data-field="sets"]').fill('4');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(4);
  await expect(page.locator('[data-line="0"] [data-field="sets"]')).toBeFocused();
  // Een leeggemaakt veld wist geen ingevulde sets.
  await page.locator('[data-line="0"] [data-field="sets"]').fill('');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(4);
  await page.locator('[data-line="0"] [data-field="sets"]').fill('1');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(3);
  await page.locator('[data-line="0"] [data-field="sets"]').fill('4');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(4);
  await page.locator('#workout-entry-save').click();
  await expect(page.locator('[data-line="0"] [data-field="exercise_name"]')).toHaveValue('');
  const sets=check(await admin.from('workout_logs').select('data').eq('user_id',klant.user.id))[0].data.sets;
  // De vierde, lege set telt niet mee.
  expect(sets).toHaveLength(3);
  expect(sets.map(s=>[s.set_num,s.reps,s.weight_kg,s.rpe])).toEqual([[1,5,100,7],[2,5,100,8],[3,3,110,9]]);
  expect(sets.every(s=>s.exercise_name==='Squat'&&s.exercise_id==='ex_sq')).toBe(true);
  // Terugschakelen naar één waarde voor alle sets werkt ook.
  await page.locator('#workout-entry-option').selectOption({label:'Full body · Dag A'});
  await page.locator('[data-toggle-line="0"]').click();
  // Nu staat in de lege vakken het cijfer van de vorige keer, per set, en niets ervoor (Maxime, 23/12/2026).
  await expect.poll(()=>page.locator('[data-set-line="0"] input').evaluateAll(n=>n.map(i=>i.placeholder))).toEqual(['5','100','7','5','100','8','3','110','9']);
  await page.locator('[data-set-line="0"][data-set-row="0"] [data-set-field="reps"]').fill('6');
  await page.locator('[data-uniform-line="0"]').click();
  await expect(page.locator('[data-line="0"] [data-field="reps"]')).toHaveValue('6');
  await expect(page.locator('[data-set-line="0"]')).toHaveCount(0);
  // Wat je daarna in de snelle velden zet, is wat je terugkrijgt bij opnieuw uitvouwen.
  await page.locator('[data-line="0"] [data-field="reps"]').fill('10');
  await page.locator('[data-line="0"] [data-field="kg"]').fill('80');
  await page.locator('[data-toggle-line="0"]').click();
  await expect(page.locator('[data-set-line="0"][data-set-row="0"] [data-set-field="reps"]')).toHaveValue('10');
  await expect(page.locator('[data-set-line="0"][data-set-row="0"] [data-set-field="kg"]')).toHaveValue('80');
  await page.locator('[data-uniform-line="0"]').click();
  // Op een gsm is het formulier een eigen scherm; wat al ingevuld was, staat er nog.
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('link',{name:'Training loggen'}).click();
  await page.locator('[data-toggle-line="0"]').click();
  await noOverflow(page);
  // Geen iOS-autozoom op de setvelden en een aantikbaar pijltje.
  expect(await page.locator('#workout-entry-form input').evaluateAll(nodes=>nodes.every(node=>parseFloat(getComputedStyle(node).fontSize)>=16))).toBe(true);
  expect(await page.locator('[data-toggle-line="0"]').evaluate(node=>node.getBoundingClientRect().height>=44)).toBe(true);
  await page.screenshot({path:'.local/ui-proof/coach-workout-per-set.png',fullPage:true});
 }finally{await context.close();await disposable?.remove();}
});

test('the coach adds a client from the dashboard and gets the link to send',async({browser})=>{
 test.setTimeout(45000);
 const {context,page}=await desktop(browser);
 try{
  const calls=[];
  await page.route('**/api/v2/coach/client',route=>{
   const body=route.request().postDataJSON();calls.push({body,auth:Boolean(route.request().headers().authorization)});
   if(String(body.email).includes('bestaat')) return route.fulfill({status:409,json:{ok:false,error:{code:'CLIENT_EXISTS',message:'Dit e-mailadres hoort al bij een account in Loggen 2.',retryable:false}}});
   return route.fulfill({json:{ok:true,data:{status:'aangemaakt',client:{id:'11111111-1111-4111-8111-111111111111',email:String(body.email).trim().toLowerCase(),voornaam:String(body.voornaam).trim()}}}});
  });
  await visit(page,{failNutrition:false});
  await page.locator('#new-client').click();
  const dialog=page.locator('#new-client-dialog');
  await expect(dialog).toBeVisible();
  // Sinds 26/11/2026 kan de uitlegmail meteen mee: het vinkje staat aan (vroeger stond hier dat de klant geen mail krijgt).
  const vinkje=page.locator('#new-client-form [name="uitlegmail"]');
  await expect(dialog).toContainText('Uitlegmail sturen');await expect(vinkje).toBeChecked();
  // Een ongeldig adres wordt door de server geweigerd en de melding blijft staan.
  await page.locator('#new-client-form [name="voornaam"]').fill('Bestaande');
  await page.locator('#new-client-form [name="email"]').fill('bestaat@voorbeeld.be');
  await page.locator('#new-client-save').click();
  await expect(page.locator('#new-client-status')).toContainText('hoort al bij een account');
  await expect(page.locator('#new-client-done')).toBeHidden();
  // De echte toevoeging toont de link die de coach moet doorsturen.
  await page.locator('#new-client-form [name="voornaam"]').fill('  Nieuwe  ');
  await page.locator('#new-client-form [name="email"]').fill(' NIEUW@voorbeeld.be ');
  await page.locator('#new-client-save').click();
  await expect(page.locator('#new-client-done')).toBeVisible();
  await expect(page.locator('#new-client-done-text')).toContainText('Nieuwe is toegevoegd');
  await expect(page.locator('#new-client-link')).toHaveText(`${origin}/`);
  expect(calls.at(-1).auth,'de aanvraag gaat mee met de sessie van de coach').toBe(true);
  // Een e-mailveld knipt spaties zelf weg; de server verzorgt de rest van het opschonen.
  expect(calls.at(-1).body).toEqual({voornaam:'  Nieuwe  ',email:'NIEUW@voorbeeld.be',uitlegmail:true});
  // "Nog een klant" maakt het formulier weer leeg.
  await page.locator('#new-client-again').click();
  await expect(page.locator('#new-client-done')).toBeHidden();
  await expect(page.locator('#new-client-form [name="email"]')).toHaveValue('');
  await page.locator('#new-client-close').click();
  await expect(dialog).toBeHidden();
  await noOverflow(page);
 }finally{await context.close();}
});

test('het dashboard laadt een keer per tabblad: terugkeren haalt niets opnieuw op',async({browser})=>{
 test.setTimeout(45000);const {context,page}=await desktop(browser);
 try{
  // Alleen de bulklezing van het overzicht tellen; de klantpagina leest per klant.
  let overzichten=0;
  page.on('request',r=>{if(r.url().includes('/rest/v1/daily_logs')&&decodeURIComponent(r.url()).includes('user_id=in.'))overzichten++;});
  await visit(page,{failNutrition:false});
  expect(overzichten,'de eerste weergave haalt de gegevens wel op').toBeGreaterThan(0);
  const na_eerste=overzichten;
  await card(page,'Ava').locator('.client-identity').click();
  await expect(page.locator('#client-progress')).toBeVisible({timeout:20000});
  await page.goBack();
  await expect(page.locator('.roster-client')).toHaveCount(Object.keys(clients).length,{timeout:20000});
  expect(overzichten,'terugkeren gebruikt het bewaarde overzicht').toBe(na_eerste);
  // Ook via de navigatie, die nu naar hetzelfde enige dashboard wijst.
  await page.locator('.mdk-navigation a[href="/coach/programmas.html"]').click();
  await page.locator('.mdk-navigation a[href="/coach/"]').click();
  await expect(page.locator('.roster-client')).toHaveCount(Object.keys(clients).length,{timeout:20000});
  expect(overzichten,'navigeren gebruikt het bewaarde overzicht').toBe(na_eerste);
  await expect(page.locator('#roster-updated')).toContainText('Bijgewerkt');
  // Vernieuwen haalt wel echt opnieuw op.
  await page.locator('#refresh-roster').click();
  await expect.poll(()=>overzichten,{timeout:20000}).toBeGreaterThan(na_eerste);
 }finally{await context.close();}
});

test('de oude klantenpagina leidt naar het enige dashboard en de navigatie toont er een',async({browser})=>{
 const {context,page}=await desktop(browser);
 try{
  await visit(page,{failNutrition:false});
  const dashboards=await page.locator('.mdk-navigation a[href="/coach/"], .mdk-navigation a[href="/coach/klanten.html"]').count();
  expect(dashboards,'een dashboard in de navigatie, niet twee').toBe(1);
  await expect(page.locator('.mdk-navigation a[href="/coach/"]')).toHaveAttribute('aria-current','page');
 }finally{await context.close();}
});

test('feedback laat het dashboard staan; een score-wijziging haalt alleen die ene klant opnieuw op',async({browser})=>{
 test.setTimeout(90000);const {context,page}=await desktop(browser,{viewport:{width:1440,height:700}});
 let disposable=null;const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 try{
  disposable=await disposableClient('Britt',{daily:0,nutrition:0,workouts:0});const klant=disposable.actor;
  // Alleen de bulklezing van het overzicht tellen, plus welke klanten erin zaten.
  let bulk=0;const gelezen=[];
  page.on('request',verzoek=>{
   const url=decodeURIComponent(verzoek.url());
   if(url.includes('/rest/v1/daily_logs')&&url.includes('user_id=in.')){bulk++;gelezen.push((url.match(/user_id=in\.\(([^)]*)\)/)||[,''])[1]);}
  });
  const aantal=Object.keys(clients).length+1;
  await login(page);await page.goto(`${origin}/coach/`);
  await expect(page.locator('.roster-client')).toHaveCount(aantal,{timeout:20000});
  const naStart=bulk;expect(naStart).toBeGreaterThan(0);

  // 1. Feedback en een interne notitie. Het dashboard leest die twee tabellen niet, dus
  // terugkeren mag geen enkele nieuwe ophaling kosten. Dit is wat een coach de hele dag doet.
  await page.goto(`${origin}/coach/klant.html?id=${clients.Ava.user.id}#feedback`);
  await page.locator('#feedback-form textarea[name="text"]').fill('Synthetische testfeedback.');
  await page.getByRole('button',{name:'Concept opslaan',exact:true}).click();
  await expect(page.locator('#feedback-status')).toContainText('Concept opgeslagen');
  await page.locator('#note-form textarea[name="text"]').fill('Synthetische interne notitie.');
  await page.getByRole('button',{name:'Notitie opslaan',exact:true}).click();
  await expect(page.locator('#note-status')).toContainText('opgeslagen');
  await page.locator('.coach-context a[href="/coach/"]').click();
  await expect(page.locator('.roster-client')).toHaveCount(aantal,{timeout:20000});
  expect(bulk,'feedback en interne notities maken het overzicht niet ongeldig').toBe(naStart);

  // 2. Doelen opslaan telt wél mee in de score. Dan hoort alleen die klant opnieuw gerekend
  // te worden, terwijl de lijst gewoon in beeld blijft staan.
  await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}&edit=targets`);
  await expect(page.locator('#targets-form')).toBeVisible();
  await page.locator('[name="valid_from"]').fill(day(7));
  await page.locator('[name="adherence_workouts_per_week"]').fill('4');
  await page.getByRole('button',{name:'Doelen opslaan',exact:true}).click();
  await expect(page.locator('#targets-form')).toHaveCount(0);
  // De gedeeltelijke lezing vertragen, zodat zichtbaar is wat de coach ondertussen ziet.
  await page.route('**/rest/v1/daily_logs*',async route=>{
   if(decodeURIComponent(route.request().url()).includes('user_id=in.'))await new Promise(klaar=>setTimeout(klaar,1200));
   // Navigeert de pagina weg tijdens de vertraging, dan is het verzoek al afgehandeld.
   try{await route.continue();}catch{/* verzoek bestaat niet meer */}
  });
  await page.locator('.coach-context a[href="/coach/"]').click();
  await expect(page.locator('.roster-client').first()).toBeVisible({timeout:20000});
  expect(await page.locator('.roster-loading').count(),'de lijst wordt niet leeggeveegd').toBe(0);
  expect(await page.locator('.roster-client').count(),'alle kaarten blijven staan tijdens het bijwerken').toBe(aantal);
  await expect.poll(()=>bulk,{timeout:20000}).toBe(naStart+1);
  expect(gelezen.at(-1),'alleen de gewijzigde klant wordt opnieuw gelezen').toBe(klant.user.id);
  await expect(page.locator('#roster-updated')).toContainText('Bijgewerkt');
  await page.unroute('**/rest/v1/daily_logs*');

  // 3. Zijn plek in de lijst blijft bewaard: terugkeren zet hem niet weer bovenaan.
  await page.locator('[data-view-button][data-view="list"]').click();
  // De weergavewissel houdt zelf de bovenste kaart op zijn plek en corrigeert de scrollpositie
  // nog een paar frames lang. Pas daarna heeft zelf scrollen zin.
  const frames=()=>page.evaluate(()=>new Promise(klaar=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(klaar)))));
  await frames();
  // Wachten tot het scrollevenement echt verwerkt is. Een coach scrolt met zijn vinger of muis
  // en dan is dat vanzelf zo; scrollTo gevolgd door een directe navigatie niet.
  await page.evaluate(()=>new Promise(klaar=>{const val=setTimeout(klaar,1000);addEventListener('scroll',()=>{clearTimeout(val);klaar();},{once:true});window.scrollTo(0,500);}));
  await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY))).toBeGreaterThan(300);
  await page.goto(`${origin}/coach/klant.html?id=${clients.Ava.user.id}`);
  await expect(page.locator('#client-progress')).toBeVisible({timeout:20000});
  await page.locator('.coach-context a[href="/coach/"]').click();
  await expect(page.locator('.roster-client').first()).toBeVisible({timeout:20000});
  await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY)),{timeout:10000}).toBeGreaterThan(300);
  expect(bulk,'terugkeren zonder wijziging haalt nog steeds niets op').toBe(naStart+1);
  expect(errors).toEqual([]);
 }finally{
  if(disposable)await disposable.remove();
  await context.close();
 }
});
