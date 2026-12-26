import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createFoodHandler} from '../../lib/server/food-handler.mjs';
import {ean13Svg} from '../helpers/ean13.mjs';

// Merkproducten via de echte serverroute en echte aanmelding; alleen Open Food Facts zelf is nagebootst.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const fixture=naam=>JSON.parse(readFileSync(new URL(`../fixtures/off/${naam}.json`,import.meta.url),'utf8'));
const BELVITA='7622210713780',belvita=fixture('product-belvita');
let server,origin,client,offVerzoeken=[];

async function nepOff(url){
 offVerzoeken.push(String(url));const u=new URL(url);
 const antwoord=(status,body)=>({ok:status<300,status,json:async()=>body});
 if(u.host==='search.openfoodfacts.org'){
  const q=u.searchParams.get('q')||'';
  if(q.includes('drukte'))return antwoord(503,{});
  return antwoord(200,{hits:q.includes('belvita')?[belvita.product]:[]});
 }
 if(u.pathname===`/api/v3/product/${BELVITA}`)return antwoord(200,belvita);
 return antwoord(404,fixture('product-none'));
}
async function account(name){
 const email=`browser-${name}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
// Sinds 22/12/2026 opent de plus van een maaltijd één blad: zoeken bovenaan, daaronder Beschrijf het, Foto,
// Streepjescode en Mijn maaltijden, en wat de klant vaak eet.
async function openZoeken(page){await page.locator('.maaltijd-plus').first().click();await expect(page.locator('#modal-zoek')).toHaveClass(/actief/);}
async function noOverflow(page){const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.offsetParent!==null&&el.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(el=>`${el.tagName.toLowerCase()}#${el.id}.${el.className}`)}));expect(info.scrollWidth<=info.width+1,`overflow: ${info.wide.join(', ')}`).toBe(true);}
// Alles wat de pagina buiten ons eigen adres haalt, behalve de lettertypes.
function externeVerzoeken(page){const lijst=[];page.on('request',r=>{const u=new URL(r.url());if(u.origin!==origin&&!/^fonts\.(googleapis|gstatic)\.com$/.test(u.host)&&u.protocol.startsWith('http')&&u.origin!==new URL(settings.url).origin)lijst.push(r.url());});return lijst;}

test.beforeAll(async()=>{
 client=await account('Merk');
 const handler=createFoodHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),fetchImpl:nepOff});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/food/'))return handler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  let file=url.pathname;if(file.endsWith('/'))file+='index.html';
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.wasm':'application/wasm','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){check(await admin.from('nutrition_logs').delete().eq('user_id',a.user.id));check(await admin.from('personal_meals').delete().eq('user_id',a.user.id));await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('merkproduct zoeken na een tik, portie juist, en gelogd als Open Food Facts',async({page})=>{
 const extern=externeVerzoeken(page),fouten=[];page.on('pageerror',e=>{if(!/access control checks/.test(e.message))fouten.push(e.message);});
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 const zoek=page.getByLabel('Voedingsmiddel of recept zoeken'),resultaten=page.locator('#zoek-resultaten');
 offVerzoeken=[];
 await zoek.fill('skyr');
 await expect(resultaten.locator('.zoek-rij').first()).toBeVisible();
 await expect(page.locator('#knop-merk')).toHaveText('Zoek "skyr" bij merkproducten');
 await zoek.fill('belvita');
 await expect(resultaten).toContainText('Niets gevonden voor "belvita".');
 expect(offVerzoeken,'tijdens het typen gaat er niets naar Open Food Facts').toEqual([]);
 await page.locator('#knop-merk').click();
 await expect(resultaten.locator('.zoek-kop')).toHaveText('Merkproducten');
 const rij=resultaten.locator('.zoek-rij').filter({hasText:'Belvita Petit Déjeuner Chocolat · LU'});
 await expect(rij.locator('.zoek-meta')).toHaveText('1 portie, 55 kcal');
 await expect(resultaten.locator('.merk-noot')).toContainText('Open Food Facts (ODbL)');
 expect(offVerzoeken.length).toBe(1);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/merkproducten-zoeken.png'});
 await rij.locator('.eten-naam').click();
 await expect(page.locator('#portie-kcal')).toHaveText('Bij je ontbijt, 55 kcal');
 await expect(page.locator('#portie-kiezer')).toContainText('1 portie');await expect(page.locator('#portie-kiezer')).toContainText('12,5 g');
 await expect(page.locator('#portie-inhoud')).toContainText('Uit Open Food Facts');
 await page.getByRole('button',{name:'Toevoegen aan dag'}).click();
 const item=page.locator('.item-rij').filter({hasText:'Belvita'});
 await expect(item).toContainText('Open Food Facts');
 const rijen=check(await admin.from('nutrition_logs').select('data').eq('user_id',client.user.id));
 const opgeslagen=rijen.flatMap(r=>r.data.items).find(x=>x.name.startsWith('Belvita'));
 expect(opgeslagen).toMatchObject({source:'off',sourceId:BELVITA,confidence:'medium'});
 expect(opgeslagen).toMatchObject({grams:12.5,kcal:55,kh:8.3,vet:1.8});
 // Een kleine waarde houdt haar cijfers (0,988 g), zodat een andere hoeveelheid later nog klopt; op het scherm staat 1 g.
 expect(opgeslagen.eiwit).toBeCloseTo(0.99,1);await expect(item).toContainText('1 g eiwit');
 await page.screenshot({path:'.local/ui-proof/merkproducten-dag.png'});
 expect(extern).toEqual([]);expect(fouten).toEqual([]);
});

test('Open Food Facts plat: duidelijke melding, opnieuw proberen, MDK-zoeken werkt door',async({page})=>{
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 const zoek=page.getByLabel('Voedingsmiddel of recept zoeken'),resultaten=page.locator('#zoek-resultaten');
 await zoek.fill('drukte');await zoek.press('Enter');
 await expect(resultaten).toContainText('Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.');
 await expect(page.locator('#knop-merk')).toHaveText('Opnieuw proberen');
 await zoek.fill('rijst');await expect(resultaten.locator('.zoek-rij').first()).toContainText('Witte rijst, gekookt');
});

test('streepjescode intypen: foute code, onbekend product, gevonden product',async({page})=>{
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 await page.locator('#knop-streepjescode').click();
 const invoer=page.getByLabel('Cijfers onder de streepjes'),melding=page.locator('#streepjescode-melding');
 await invoer.fill('7622210713781');await page.getByRole('button',{name:'Product zoeken'}).click();
 await expect(melding).toHaveText('Deze streepjescode klopt niet. Kijk de cijfers na.');
 await invoer.fill('5400000000003');await invoer.press('Enter');
 await expect(melding).toHaveText('Dit product staat niet in Open Food Facts. Vul het etiket zelf in.');
 await page.setViewportSize({width:320,height:640});await noOverflow(page);
 expect(await invoer.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 for(const knop of await page.locator('#modal-streepjescode button:visible').all())expect((await knop.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:'.local/ui-proof/streepjescode-onbekend.png'});
 await page.getByRole('button',{name:'Etiket zelf invullen',exact:true}).click();
 // Zelf invullen is een stap verder (23/12/2026): "‹ Streepjescode" brengt de klant weer bij zijn cijfers.
 const eigen=page.locator('#modal-eigen');await expect(eigen).toHaveClass(/actief/);
 await expect(eigen.locator('.blad-terug')).toHaveText('Streepjescode');await eigen.locator('.blad-terug').click();await expect(eigen).toBeHidden();
 await invoer.fill(' 7622 2107 13780 ');await page.getByRole('button',{name:'Product zoeken'}).click();
 await expect(page.locator('#portie-inhoud')).toContainText('Belvita Petit Déjeuner Chocolat · LU');
 // Ook de portie ligt als stap op de streepjescode.
 await expect(page.locator('#modal-portie .blad-terug')).toHaveText('Streepjescode');
 // Herrekenen gebeurt op de exacte waarden per 100 g (439), niet op de afgeronde portie (55 / 12,5 g = 440).
 await page.getByRole('button',{name:'Liever in gram'}).click();await page.locator('#portie-getal').fill('200');await expect(page.locator('#portie-kcal')).toHaveText('Bij je ontbijt, 878 kcal');
});

test('streepjescode scannen uit een foto, met de lezer van onze eigen server',async({page,browser})=>{
 const tekening=await browser.newPage({viewport:{width:520,height:220}});
 await tekening.setContent(`<body style="margin:0;background:#fff">${ean13Svg(BELVITA)}</body>`);
 const foto=await tekening.screenshot({type:'png'});await tekening.close();
 const extern=externeVerzoeken(page),lezer=[];page.on('request',r=>{if(r.url().includes('/assets/vendor/zxing'))lezer.push(new URL(r.url()).pathname);});
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 await page.locator('#knop-streepjescode').click();
 expect(lezer,'de lezer laadt pas bij een scan').toEqual([]);
 await page.locator('#streepjescode-foto').setInputFiles({name:'streepjescode.png',mimeType:'image/png',buffer:foto});
 await expect(page.locator('#portie-kcal')).toHaveText('Bij je ontbijt, 55 kcal',{timeout:15000});await expect(page.locator('#portie-inhoud')).toContainText('Belvita');
 expect([...new Set(lezer)].sort()).toEqual(['/assets/vendor/zxing-reader.mjs','/assets/vendor/zxing_reader.wasm']);
 expect(extern).toEqual([]);
 await page.screenshot({path:'.local/ui-proof/streepjescode-gescand.png'});
});

test('foto zonder streepjescode: uitleg en de cijfers kunnen nog altijd',async({page,browser})=>{
 const tekening=await browser.newPage({viewport:{width:300,height:200}});await tekening.setContent('<body style="margin:0;background:#c8a86b"></body>');
 const foto=await tekening.screenshot({type:'png'});await tekening.close();
 await login(page,client);await page.goto(origin+'/app/voeding.html');await openZoeken(page);
 await page.locator('#knop-streepjescode').click();
 await page.locator('#streepjescode-foto').setInputFiles({name:'leeg.png',mimeType:'image/png',buffer:foto});
 await expect(page.locator('#streepjescode-melding')).toHaveText('Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over.',{timeout:15000});
 await expect(page.getByRole('button',{name:'Product zoeken'})).toBeEnabled();
});
