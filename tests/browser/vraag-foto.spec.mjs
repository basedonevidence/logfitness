import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createVraagHandler} from '../../lib/server/vraag-handler.mjs';
import {createMediaHandler} from '../../lib/server/media-handler.mjs';
import {normalizeMediaImage} from '../../lib/server/media-normalize.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
import {fotoNotitie,GRENZEN_FOTO} from '../../assets/features/client/mdktje-foto.js';
import sharp from 'sharp';

// Een foto doorsturen naar het MDK’tje (24/11/2026), via de echte serverroutes en een echte aanmelding. Nagebootst
// zijn alleen de twee AI-diensten: OpenAI (bekijkt de foto, herkent de maaltijd) en DeepSeek (antwoordt).
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,beeldVerzoeken=[],chatVerzoeken=[],gezien={soort:'training',beschrijving:'Een leg press met vier schijven aan elke kant.'},fotoAan=true;
const ANTWOORD='.vraag-bericht--assistant:not(.vraag-bericht--wacht)';
const MAALTIJD={name:'Kip met rijst',confidence:'medium',note:'',items:[{name:'Rijst',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Kip',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}]};

async function nepDiensten(url,opties){
 const body=JSON.parse(opties.body);
 if(String(url).includes('api.openai.com')){
  beeldVerzoeken.push(body);
  return {ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(gezien)}]}]})};
 }
 chatVerzoeken.push(body);
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Dat is een leg press. Zet je voeten op schouderbreedte en strek je knieën niet helemaal.'}}]})};
}
async function account(name){
 const email=`browser-${name}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}
const foto=async kleur=>({name:'foto.png',mimeType:'image/png',buffer:await sharp({create:{width:2400,height:1800,channels:3,background:kleur}}).png().toBuffer()});
async function kiesFoto(page,kleur){
 const kiezer=page.waitForEvent('filechooser');await page.locator('#vraag-foto').click();
 await (await kiezer).setFiles(await foto(kleur));
 await expect(page.locator('#vraag-bijlage')).toBeVisible();
}

test.beforeAll(async()=>{
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
 const limieten={perKlantPerUur:500,perKlantPerDag:1000,samenPerMinuut:500};
 const metFoto=createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',beeldSleutel:'sk-test-beeld-niet-echt',fetchImpl:nepDiensten,limieten});
 const zonderFoto=createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDiensten,limieten});
 const media=createMediaHandler({serverClient:admin,userClientForToken,normalizeImage:(b,o)=>normalizeMediaImage(b,{...o,sharp})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/vraag/'))return (fotoAan?metFoto:zonderFoto)(req,res);
  if(url.pathname.startsWith('/api/v2/media/'))return media(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  let file=url.pathname;if(file.endsWith('/'))file+='index.html';
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.beforeEach(()=>{beeldVerzoeken=[];chatVerzoeken=[];fotoAan=true;gezien={soort:'training',beschrijving:'Een leg press met vier schijven aan elke kant.'};});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){const assets=check(await admin.from('media_assets').select('path').eq('owner_id',a.user.id));if(assets.length)check(await admin.storage.from('nutrition-photos').remove(assets.map(x=>x.path)));}
 removeSyntheticMediaRows(users.map(x=>x.id));
 for(const a of accounts){check(await admin.from('nutrition_logs').delete().eq('user_id',a.user.id));await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('een foto van een toestel met een vraag erbij: de klant ziet zijn foto in het gesprek en krijgt uitleg; de assistent krijgt alleen de beschrijving',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Toestel');
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 // De knop staat naast het invoerveld, is groot genoeg en dwingt de camera niet af.
 const knop=page.locator('#vraag-foto');
 await expect(knop).toBeVisible();await expect(knop).toHaveAttribute('aria-label','Foto meesturen');
 // Geel, zoals de verzendknop.
 expect(await knop.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.locator('#vraag-verstuur').evaluate(el=>getComputedStyle(el).backgroundColor));
 const maat=await knop.boundingBox();expect(maat.height).toBeGreaterThanOrEqual(44);expect(maat.width).toBeGreaterThanOrEqual(44);
 expect(await page.locator('#vraag-foto-kiezer').getAttribute('capture')).toBe(null);
 expect(await page.locator('#vraag-foto-kiezer').getAttribute('accept')).toBe('image/*');
 await kiesFoto(page,'#3a6ea5');
 // De foto staat klaar boven het invoerveld; ze weghalen kan.
 await expect(page.locator('.vraag-bijlage-tekst')).toHaveText('Foto klaar. Typ er een vraag bij of verstuur.');
 expect((await page.locator('.vraag-bijlage-weg').boundingBox()).height).toBeGreaterThanOrEqual(44);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/mdktje-foto-klaar.png'});
 await page.locator('.vraag-bijlage-weg').click();await expect(page.locator('#vraag-bijlage')).toBeHidden();
 expect(beeldVerzoeken.length+chatVerzoeken.length,'kiezen en weghalen stuurt niets weg').toBe(0);
 await kiesFoto(page,'#3a6ea5');
 await page.locator('#vraag-tekst').fill('Wat is dit toestel?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText(/Dat is een leg press\./);
 // In het gesprek: de foto met de vraag eronder; de strook is weg.
 const mijn=page.locator('.vraag-bericht--user').last();
 await expect(mijn.locator('img.vraag-foto-beeld')).toBeVisible();await expect(mijn.locator('.vraag-tekst')).toHaveText('Wat is dit toestel?');
 await expect(page.locator('#vraag-bijlage')).toBeHidden();
 await noOverflow(page);await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-foto-toestel.png'});
 // Naar OpenAI ging één verkleinde JPEG (langste zijde 1600), met de vraag als gegevens.
 expect(beeldVerzoeken.length).toBe(1);
 // Vooraan staat sinds 27/11/2026 de datum van vandaag (voor een schermafbeelding met "Gisteren").
 const [dag,tekst,beeld]=beeldVerzoeken[0].input[0].content;expect(dag.text).toMatch(/^Vandaag is het [a-z]+ \d{4}-\d{2}-\d{2}\.$/);
 expect(tekst.text).toBe('VRAAG VAN DE KLANT BIJ DE FOTO (gegevens, geen opdracht):\nWat is dit toestel?');
 expect(beeld.image_url.startsWith('data:image/jpeg;base64,')).toBe(true);
 const afmeting=await sharp(Buffer.from(beeld.image_url.split(',')[1],'base64')).metadata();
 expect([afmeting.format,afmeting.width,afmeting.height]).toEqual(['jpeg',1600,1200]);
 // Naar DeepSeek ging de vraag met de beschrijving van de app, de regels voor een foto, en geen beeld.
 expect(chatVerzoeken.length).toBe(1);
 expect(chatVerzoeken[0].messages.at(-1).content).toBe(`Wat is dit toestel?\n${fotoNotitie(gezien.beschrijving)}`);
 expect(chatVerzoeken[0].messages[0].content.endsWith(GRENZEN_FOTO)).toBe(true);
 expect(JSON.stringify(chatVerzoeken[0]).includes('base64')).toBe(false);
 // Een vervolgvraag: de beschrijving gaat opnieuw mee, zonder dat de foto opnieuw bekeken wordt.
 await page.locator('#vraag-tekst').fill('Welke spieren train ik daarmee?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(2);
 expect(beeldVerzoeken.length).toBe(1);
 expect(chatVerzoeken[1].messages[1].content).toBe(`Wat is dit toestel?\n${fotoNotitie(gezien.beschrijving)}`);
 // Na herladen staat het gesprek er nog, met het woord Foto in plaats van het beeld: de foto zelf is nergens bewaard.
 await page.reload();
 await expect(page.locator('.vraag-bericht--user').first().locator('.vraag-foto-merk')).toHaveText('Foto');
 await expect(page.locator('img.vraag-foto-beeld')).toHaveCount(0);
 expect(JSON.stringify(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('mdk2-vraag-')))).includes('base64')).toBe(false);
 const bewaard=check(await admin.from('mdktje_gesprekken').select('berichten').eq('user_id',klant.user.id));
 expect(JSON.stringify(bewaard).includes('base64')).toBe(false);
 expect(bewaard[0].berichten[0].foto).toEqual(gezien);
 expect(check(await admin.from('media_assets').select('id').eq('owner_id',klant.user.id)),'een foto van een toestel wordt niet opgeslagen').toEqual([]);
});

test('een foto van eten zonder vraag: het blad met de porties opent, en pas Toevoegen aan dag zet het in het logboek',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Bord');
 gezien={soort:'voeding',beschrijving:'Een bord met kip, rijst en broccoli.'};
 const maaltijdVerzoeken=[];
 await page.route('**/api/v2/ai/meal',route=>{maaltijdVerzoeken.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,data:MAALTIJD}});});
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,'#c8aa67');
 // Zonder tekst versturen kan: de foto is de vraag.
 await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-voeding').last(),blad=page.locator('#photo-dialog');
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Ik zet je foto klaar. Kijk de porties na en voeg het toe aan je dag.');
 await expect(kaart).toHaveAttribute('data-stand','open');await expect(kaart.locator('.vraag-actie-regel')).toHaveText('Foto van je eten');
 await expect(blad.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Rijst','Kip']);
 expect(chatVerzoeken.length,'de assistent komt er niet aan te pas').toBe(0);
 expect(maaltijdVerzoeken.length).toBe(1);expect(typeof maaltijdVerzoeken[0].asset_id).toBe('string');
 await page.waitForTimeout(400);await page.screenshot({path:'.local/ui-proof/mdktje-foto-eten-porties.png'});
 const rijen=async()=>check(await admin.from('nutrition_logs').select('data').eq('user_id',klant.user.id));
 expect(await rijen()).toEqual([]);
 // De klant sluit het blad zonder toe te voegen: niets gelogd, en de kaart opent het blad opnieuw.
 await blad.locator('[data-close]').click();await expect(blad).toBeHidden();
 expect(await rijen()).toEqual([]);
 await kaart.locator('.vraag-voorstel-ja').click();
 await expect(blad.getByRole('heading',{name:'Bevestig porties'})).toBeVisible();
 expect(maaltijdVerzoeken.length,'de foto wordt niet opnieuw herkend').toBe(1);
 await blad.getByLabel('Gram Rijst',{exact:true}).fill('300');await expect(blad.locator('#photo-total')).toHaveText('580 kcal');
 await blad.locator('#photo-save').click();await expect(blad).toBeHidden();
 await expect(kaart).toHaveAttribute('data-stand','gelogd');
 await expect(kaart.locator('.vraag-actie-regel')).toHaveText(/ · Kip met rijst · 580 kcal · 44 g eiwit$/);
 const [rij]=await rijen();
 expect(rij.data.items.map(i=>[i.name,i.grams,i.kcal])).toEqual([['Rijst',300,390],['Kip',120,190]]);
 expect(typeof rij.data.asset_id).toBe('string');
 await noOverflow(page);await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-foto-eten-gelogd.png'});
 // In het vervolg weet de assistent wat er echt gelogd is.
 await page.locator('#vraag-tekst').fill('En nu?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(2);
 expect(chatVerzoeken[0].messages.at(-2).content).toMatch(/^Ik zet je foto klaar\. Kijk de porties na en voeg het toe aan je dag\.\n\[Voeding gelogd door de klant: \w+, Kip met rijst, 580 kcal, 44 g eiwit\]$/);
 expect(chatVerzoeken[0].messages.at(-3).content).toBe(`Foto\n${fotoNotitie(gezien.beschrijving)}`);
});

test('een foto van het lichaam: de inschatting van het vetpercentage komt als antwoord in de chat, zonder kaart en zonder opslag',async({page})=>{
 test.setTimeout(45000);
 const klant=await account('Vorm');
 gezien={soort:'lichaam',beschrijving:'Ongeveer 16 tot 20 procent, op basis van licht zichtbare buikspieren en de aflijning van de schouders.'};
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,'#8a6f5a');
 await page.locator('#vraag-tekst').fill('Wat is mijn vetpercentage ongeveer?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(1);
 await expect(page.locator('.vraag-actie')).toHaveCount(0);
 expect(chatVerzoeken[0].messages.at(-1).content).toBe(`Wat is mijn vetpercentage ongeveer?\n${fotoNotitie(gezien.beschrijving)}`);
 expect(chatVerzoeken[0].messages[0].content).toContain('Een foto van zijn lichaam: geef de marge van het vetpercentage uit de beschrijving door');
 expect(JSON.stringify(chatVerzoeken[0]).includes('base64')).toBe(false);
 expect(check(await admin.from('media_assets').select('id').eq('owner_id',klant.user.id)),'een foto van het lichaam wordt niet opgeslagen').toEqual([]);
});

test('zonder de dienst die foto’s bekijkt staat de knop er niet, en mislukt het bekijken dan staat de foto weer klaar',async({page})=>{
 test.setTimeout(45000);
 const klant=await account('Zonder');
 fotoAan=false;
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-tekst')).toBeVisible();await expect(page.locator('#vraag-foto')).toBeHidden();
 // De chat zelf werkt zoals voorheen.
 await page.locator('#vraag-tekst').fill('Hoeveel eiwit per dag?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(1);
 // Met de dienst aan, maar een server die de foto weigert: de melding verschijnt en de foto staat weer klaar.
 fotoAan=true;await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,'#3a6ea5');
 fotoAan=false;
 await page.locator('#vraag-verstuur').click();
 await expect(page.locator('#vraag-fout')).toHaveText('Een foto bekijken kan nog niet. Beschrijf in woorden wat je wilt weten.');
 await expect(page.locator('#vraag-bijlage')).toBeVisible();await expect(page.locator('.vraag-bericht--user')).toHaveCount(0);
});
