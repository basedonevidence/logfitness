import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';

let server,origin;
const services=`
export const today=()=> '2026-09-10';
export const requireSession=async()=>({role:'coach',user:{id:'fixture-coach'}});
export const listClients=async()=>[{id:'fixture-client',voornaam:'Testklant',email:'fixture@example.test'}];
export const listAllRecords=async()=>[];
export const listPrograms=async()=>[];
export const getTargets=async()=>{if(window.__targetError)throw Error('Doelen laden mislukt');return window.__fixtureTarget??{id:7,user_id:'fixture-client',valid_from:'2026-09-01',data:{doel:'Sterker worden',target_kcal:2200}};};
export const saveRecord=async(name,row)=>{(window.__writes??=[]).push({name,row});window.__fixtureTarget={id:8,...row};return window.__fixtureTarget;};
export const saveFeedback=async()=>{throw Error('Outside test scope');};
export const getKompasAccess=async()=>({user_id:'fixture-client',mode:'begeleiding',grant_status:'none',grant_source:'manual',current_period_end:null,changed_by:null,changed_at:null,version:1,enabled:false});
export const setKompasMode=async()=>{throw Error('Outside test scope');};
`;
test.beforeAll(async()=>{
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({mode:'local'}));}
  if(url.pathname==='/assets/services/index.js'){res.setHeader('Content-Type','text/javascript');return res.end(services);}
  if(url.pathname==='/assets/supabase.js'){res.setHeader('Content-Type','text/javascript');return res.end(`export const supabase={from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:null,error:null})}}};`);}
  if(!/^\/(coach|assets)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  try{const bytes=await readFile(path.join(process.cwd(),url.pathname));res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.ttf':'font/ttf','.svg':'image/svg+xml'})[path.extname(url.pathname)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{if(server)await new Promise(resolve=>server.close(resolve));});

test('agreement deep link opens blank optional fields once and saves an explicit historical version',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`${origin}/coach/klant.html?id=fixture-client&edit=targets#training`);
 await expect(page.locator('#targets-form')).toBeVisible();
 await expect(page).toHaveURL(/id=fixture-client#overview$/);
 for(const key of ['workouts_per_week','checkins_per_week','nutrition_days_per_week'])await expect(page.locator(`[name=adherence_${key}]`)).toHaveValue('');
 expect(await page.evaluate(()=>window.__writes||[])).toEqual([]);
 await page.getByLabel('Workouts / week',{exact:true}).fill('3');
 await page.getByLabel('Check-ins / week',{exact:true}).fill('0');
 await page.getByLabel('Voedingsdagen / week',{exact:true}).fill('7');
 await page.getByRole('button',{name:'Nieuwe doelversie opslaan'}).click();
 await expect(page.locator('#targets-form')).toHaveCount(0);
 const writes=await page.evaluate(()=>window.__writes);expect(writes).toHaveLength(1);
 expect(writes[0]).toMatchObject({name:'targets',row:{user_id:'fixture-client',valid_from:'2026-09-10',data:{doel:'Sterker worden',adherence:{workouts_per_week:3,checkins_per_week:0,nutrition_days_per_week:7}}}});
 expect(writes[0].row).not.toHaveProperty('id');
 await expect(page.locator('.coach-target-agreements')).toContainText('Niet verwacht');
 await page.locator('#edit-targets').click();await expect(page.getByLabel('Check-ins / week',{exact:true})).toHaveValue('0');
 await page.locator('#cancel-targets').click();await page.reload();await expect(page.locator('#edit-targets')).toBeVisible();await expect(page.locator('#targets-form')).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('agreement editor stays within a narrow smartphone and preserves unknown or zero frequencies',async({page})=>{
 await page.setViewportSize({width:320,height:844});
 await page.goto(`${origin}/coach/klant.html?id=fixture-client&edit=targets`);
 await expect(page.locator('#targets-form')).toBeVisible();
 await page.getByLabel('Workouts / week',{exact:true}).fill('0');
 await page.getByLabel('Check-ins / week',{exact:true}).fill('1');
 expect(await page.locator('.coach-target-agreement-fields input').evaluateAll(inputs=>inputs.every(input=>parseFloat(getComputedStyle(input).fontSize)>=16))).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await page.evaluate(()=>visualViewport.scale)).toBe(1);
 await page.locator('.coach-target-agreement-fields').scrollIntoViewIfNeeded();
 await page.screenshot({path:'.local/ui-proof/coach-target-agreements-mobile.png'});
 await page.getByRole('button',{name:'Nieuwe doelversie opslaan'}).click();
 // Een ontbrekende frequentie toont nu de aanname waarmee de score rekent.
 await expect(page.locator('.coach-target-agreements')).toContainText('Niet afgesproken \u00b7 aanname 5');
 await expect(page.locator('.coach-target-agreements')).toContainText('rekent de adherence-score met de aanname');
 expect(await page.evaluate(()=>window.__writes[0].row.data.adherence)).toEqual({workouts_per_week:0,checkins_per_week:1,nutrition_days_per_week:null});
 await page.locator('#edit-targets').click();
 for(const key of ['workouts_per_week','checkins_per_week','nutrition_days_per_week'])await page.locator(`[name=adherence_${key}]`).fill('');
 await page.getByRole('button',{name:'Nieuwe doelversie opslaan'}).click();
 expect(await page.evaluate(()=>window.__writes[1].row.data.adherence)).toBeUndefined();
});

test('unknown client or unavailable targets cannot be edited through a deep link',async({page})=>{
 await page.goto(`${origin}/coach/klant.html?id=someone-else&edit=targets`);
 await expect(page.locator('#client-content')).toContainText('Deze klant bestaat niet of je hebt geen toegang.');
 await expect(page.locator('#targets-form')).toHaveCount(0);
 await page.addInitScript(()=>{window.__targetError=true;});
 await page.goto(`${origin}/coach/klant.html?id=fixture-client&edit=targets`);
 await expect(page.locator('#client-content')).toContainText('Doelen laden mislukt');
 await expect(page.locator('#targets-form')).toHaveCount(0);
 expect(await page.evaluate(()=>window.__writes||[])).toEqual([]);
});

test('beginscherm van de klant: één hoofddoel met streefwaarde en hoogstens drie kleine doelen, de rest blijft staan',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setViewportSize({width:320,height:844});
 await page.goto(`${origin}/coach/klant.html?id=fixture-client`);
 const form=page.locator('#beginscherm-form');await expect(form).toBeVisible();
 // Nog geen hoofddoel; stappen, voeding en workouts staan standaard aan en een vierde kan er niet bij.
 await expect(form.locator('[name=hoofddoel]:checked')).toHaveCount(0);
 await expect(form.getByLabel('Check-ins deze week')).toBeDisabled();
 await form.getByRole('button',{name:'Beginscherm opslaan'}).click();
 await expect(page.locator('#beginscherm-status')).toHaveText('Kies één hoofddoel.');
 await form.getByLabel('Spiermassa',{exact:true}).check();
 await expect(form.locator('[name=waarde_spier]')).toBeEnabled();await expect(form.locator('[name=waarde_gewicht]')).toBeDisabled();
 await form.locator('[name=waarde_spier]').fill('64.5');
 await form.getByLabel('Voeding vandaag (kcal)').uncheck();await form.getByLabel('Check-ins deze week').check();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 // Geen veld valt buiten zijn kader.
 expect(await form.evaluate(f=>[...f.querySelectorAll('.beginscherm-keuze')].filter(rij=>rij.scrollWidth>rij.clientWidth+1).map(rij=>[rij.innerText,rij.scrollWidth,rij.clientWidth,...[...rij.querySelectorAll('input')].map(i=>i.offsetWidth)]))).toEqual([]);
 await form.screenshot({path:'.local/ui-proof/coach-beginscherm-mobiel.png'});
 // Het gewone formulier staat open: dan niet bewaren, anders overschrijft het ene het andere.
 await page.locator('#edit-targets').click();
 await form.getByRole('button',{name:'Beginscherm opslaan'}).click();
 await expect(page.locator('#beginscherm-status')).toContainText('eerst het formulier bij Doelen en afspraken');
 expect(await page.evaluate(()=>window.__writes||[])).toEqual([]);
 await page.locator('#cancel-targets').click();
 await expect(form.locator('[name=waarde_spier]')).toHaveValue('64.5');
 await form.getByRole('button',{name:'Beginscherm opslaan'}).click();
 await expect.poll(()=>page.evaluate(()=>window.__writes?.length)).toBe(1);
 expect(await page.evaluate(()=>window.__writes[0])).toEqual({name:'targets',row:{user_id:'fixture-client',valid_from:'2026-09-10',data:{doel:'Sterker worden',target_kcal:2200,doel_spiermassa_kg:64.5,beginscherm:{hoofddoel:'spier',klein:['stappen','workouts','checkin']}}}});
 await expect(form.getByLabel('Spiermassa',{exact:true})).toBeChecked();
 // Daarna de doelen aanpassen laat de keuze staan.
 await page.locator('#edit-targets').click();await page.getByLabel('Energie (kcal / dag)').fill('2100');
 await page.getByRole('button',{name:'Nieuwe doelversie opslaan'}).click();
 await expect.poll(()=>page.evaluate(()=>window.__writes.length)).toBe(2);
 expect(await page.evaluate(()=>window.__writes[1].row.data.beginscherm)).toEqual({hoofddoel:'spier',klein:['stappen','workouts','checkin']});
 expect(errors).toEqual([]);
 await page.setViewportSize({width:1280,height:900});await form.evaluate(f=>f.scrollIntoView());await page.screenshot({path:'.local/ui-proof/coach-beginscherm-desktop.png'});
});
