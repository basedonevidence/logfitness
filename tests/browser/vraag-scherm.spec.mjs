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
import {schermTekst} from '../../assets/features/client/mdktje-scherm.js';
import {today} from '../../assets/services/core.js';
import sharp from 'sharp';

// Twee wijzigingen van 27/11/2026, via de echte serverroute en een echte aanmelding op de lokale databank:
//  1. geen knoppen meer boven de chat: de twee acties staan als suggestie in het lege invoerveld;
//  2. een schermafbeelding van een andere app: het MDK’tje neemt de gegevens over en de klant bewaart ze zelf.
// Nagebootst zijn alleen de AI-diensten (wie de foto bekijkt en de assistent). De schermafbeelding is zelf getekend
// en alle gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,beeldVerzoeken=[],chatVerzoeken=[],gezien=null,fotoAan=true;
const ANTWOORD='.vraag-bericht--assistant:not(.vraag-bericht--wacht)';

async function nepDiensten(url,opties){
 const body=JSON.parse(opties.body);
 if(String(url).includes('api.openai.com')){
  beeldVerzoeken.push(body);
  return {ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(gezien)}]}]})};
 }
 chatVerzoeken.push(body);
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Op het scherm staat 58,6 g eiwit voor gisteren.'}}]})};
}
async function account(name){
 const email=`browser-${name}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session};accounts.push(item);return item;
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}
// Een zelf getekende schermafbeelding in de maat van een telefoon: donkere achtergrond met regels tekst.
const schermafbeelding=async regels=>({name:'schermafbeelding.png',mimeType:'image/png',buffer:await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1179" height="2556"><rect width="1179" height="2556" fill="#101418"/>${regels.map((regel,i)=>`<text x="60" y="${220+i*110}" font-family="Helvetica" font-size="52" fill="#f2f2f2">${regel}</text>`).join('')}</svg>`)).png().toBuffer()});
async function kiesFoto(page,regels){
 const kiezer=page.waitForEvent('filechooser');await page.locator('#vraag-foto').click();
 await (await kiezer).setFiles(await schermafbeelding(regels));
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
test.beforeEach(()=>{beeldVerzoeken=[];chatVerzoeken=[];fotoAan=true;gezien=null;});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){const assets=check(await admin.from('media_assets').select('path').eq('owner_id',a.user.id));if(assets.length)check(await admin.storage.from('nutrition-photos').remove(assets.map(x=>x.path)));}
 removeSyntheticMediaRows(users.map(x=>x.id));
 for(const a of accounts){for(const tabel of ['nutrition_logs','daily_logs','body_metrics','workout_logs'])check(await admin.from(tabel).delete().eq('user_id',a.user.id));await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

const VANDAAG=today(),GISTEREN=today(new Date(Date.now()-24*3600*1000));
const leegScherm=(extra={})=>({app:'',datum:'',datum_tekst:'',voeding:[],metingen:[],training:{naam:'',duur_min:'',afstand_km:'',oefeningen:[]},onleesbaar:'',...extra});
const product=(naam,extra={})=>({naam,hoeveelheid:'',maaltijd:'',kcal:'',eiwit:'',kh:'',vet:'',vezels:'',...extra});
const rijen=async(tabel,klant)=>check(await admin.from(tabel).select('log_date,data').eq('user_id',klant.user.id).order('id'));

test('geen knoppen boven de chat: het lege invoerveld toont één zin, "Typ je vraag hier, log eten of sport", en de twee acties starten met één tik',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Tips');
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst'),tips=page.locator('#vraag-tips'),tip=tips.locator('button');
 await expect(tip).toHaveText(['log eten','sport']);await expect(tips.locator('.vraag-tip-tekst')).toHaveText('Typ je vraag hier,');await expect(tips.locator('.vraag-tip-of')).toHaveText('of');
 await expect(tip.nth(0)).toHaveAttribute('aria-label','Eten loggen');await expect(tip.nth(1)).toHaveAttribute('aria-label','Training starten');
 await expect(page.locator('#vraag-snel')).toHaveCount(0);
 // De zin staat op de plaats van de voorbeeldtekst, binnen het invoerveld; de tikbare stukken zijn 44 hoog.
 await expect(veld).toHaveAttribute('placeholder','');await expect(veld).toHaveAttribute('aria-label','Jouw vraag');
 const vak=await veld.boundingBox();
 for(const knop of await tip.all()){
  const b=await knop.boundingBox();
  expect(Math.round(b.height)).toBeGreaterThanOrEqual(44);
  expect(b.x).toBeGreaterThanOrEqual(vak.x);expect(b.x+b.width).toBeLessThanOrEqual(vak.x+vak.width+0.5);
  expect(b.y).toBeGreaterThanOrEqual(vak.y);expect(b.y+b.height).toBeLessThanOrEqual(vak.y+vak.height+0.5);
 }
 const zin=await tips.locator('.vraag-tip-tekst').boundingBox();
 expect(zin.y-vak.y,'de zin begint waar de voorbeeldtekst stond').toBeLessThanOrEqual(2);
 expect(vak.height,'op een gewone telefoon staat de zin op één regel: het veld is zo hoog als een leeg veld').toBeLessThanOrEqual(50);
 const letter=await tips.evaluate(n=>parseFloat(getComputedStyle(n).fontSize));expect(letter).toBeGreaterThanOrEqual(14);expect(letter).toBeLessThanOrEqual(16);
 await noOverflow(page);await page.waitForTimeout(500);await page.screenshot({path:'.local/ui-proof/mdktje-suggesties-in-veld.png'});
 // Een tik op "Typ je vraag hier," zet de cursor in het veld; typen haalt de zin weg en het veld is één regel, wissen brengt hem terug.
 await page.mouse.click(zin.x+zin.width/2,zin.y+zin.height-8);await expect(veld).toBeFocused();
 await veld.fill('Hoeveel');await expect(tips).toBeHidden();expect((await veld.boundingBox()).height).toBeLessThanOrEqual(50);
 await veld.fill('');await expect(tips).toBeVisible();await veld.blur();
 // Eén tik op "log eten": het blad om te beschrijven opent, zonder vraag aan de assistent.
 await tip.nth(0).click();
 const blad=page.locator('#meal-text-dialog');
 await expect(blad.getByRole('heading',{name:'Wat heb je gegeten?'})).toBeVisible();
 await expect(page.locator('.vraag-bericht--user .vraag-tekst')).toHaveText('Ik wil eten loggen');
 await blad.locator('[data-close]').click();await expect(blad).toBeHidden();
 // Na een eerste vraag in het gesprek staat de zin er niet meer; de gewone voorbeeldtekst is terug.
 await expect(tips).toBeHidden();expect((await veld.boundingBox()).height).toBeLessThanOrEqual(50);await expect(veld).toHaveAttribute('placeholder','Typ je vraag hier');
 expect(chatVerzoeken.length).toBe(0);
 // Een nieuw gesprek: "sport" toont de kaart met de workouts (deze klant heeft nog geen schema).
 await page.goto(`${origin}/app/`);await page.goto(`${origin}/app/vraag.html`);
 await expect(tips).toBeVisible();await tip.nth(1).click();
 await expect(page.locator('.vraag-bericht--user .vraag-tekst')).toHaveText('Ik ga nu trainen');
 await expect(page.locator('.vraag-training')).toContainText('Je hebt nog geen actief schema.');
 // Op het smalste scherm loopt de zin door op een tweede regel: het veld groeit mee, zonder zijdelingse overloop.
 await page.setViewportSize({width:320,height:640});await page.goto(`${origin}/app/`);await page.goto(`${origin}/app/vraag.html`);
 await expect(tip).toHaveText(['log eten','sport']);
 const smal=await veld.boundingBox();
 for(const knop of await tip.all()){const b=await knop.boundingBox();expect(Math.round(b.height)).toBeGreaterThanOrEqual(44);expect(b.x+b.width).toBeLessThanOrEqual(smal.x+smal.width+0.5);expect(b.y+b.height).toBeLessThanOrEqual(smal.y+smal.height+0.5);}
 await noOverflow(page);await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-suggesties-320.png'});
 // Op een brede telefoon staat alles op één regel en is het veld zo hoog als een gewoon leeg veld.
 await page.setViewportSize({width:430,height:900});await page.goto(`${origin}/app/`);await page.goto(`${origin}/app/vraag.html`);
 await expect(tips).toBeVisible();await page.waitForTimeout(300);expect((await veld.boundingBox()).height).toBeLessThanOrEqual(50);expect(smal.height,'op 320 breed: twee regels').toBeLessThanOrEqual(82);
 await page.screenshot({path:'.local/ui-proof/mdktje-suggesties-430.png'});
});

test('een schermafbeelding van een voedingsapp zonder vraag: de producten staan op een kaart bij gisteren, en pas Bewaren zet ze in het logboek',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Scherm');
 const scherm=leegScherm({app:'MyFitnessPal',datum:GISTEREN,datum_tekst:'Gisteren',voeding:[
  product('Havermout',{hoeveelheid:'60 g',maaltijd:'ontbijt',kcal:'228',eiwit:'8.1',kh:'38',vet:'4.2',vezels:'6'}),
  product('Halfvolle melk',{hoeveelheid:'250 ml',maaltijd:'ontbijt',kcal:'115',eiwit:'8.5',kh:'12',vet:'3.8'}),
  product('Kip met rijst',{hoeveelheid:'1 portie',maaltijd:'lunch',kcal:'540',eiwit:'42'}),
  product('Proteïnereep',{hoeveelheid:'1 stuk'})]});
 gezien={soort:'scherm',beschrijving:'Het dagboek van een voedingsapp.',scherm};
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,['Dagboek · Gisteren','Ontbijt','Havermout 60 g · 228 kcal','Halfvolle melk 250 ml · 115 kcal','Lunch','Kip met rijst 1 portie · 540 kcal']);
 await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-overname').last();
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Dit las ik op je schermafbeelding. Kijk het na en tik op Bewaren als het klopt.');
 await expect(kaart).toHaveAttribute('data-deel','voeding');await expect(kaart).toHaveAttribute('data-stand','open');
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Voeding uit je schermafbeelding (MyFitnessPal)');
 // De dag van het scherm, niet vandaag.
 await expect(kaart.locator('input[type=date]')).toHaveValue(GISTEREN);await expect(kaart.locator('.vraag-overname-hint')).toHaveText('Op het scherm: Gisteren');
 // De cijfers zoals ze er staan; wat er niet staat, staat er niet (geen koolhydraten of vet bij de kip).
 await expect(kaart.locator('.vraag-overname-product strong')).toHaveText(['Havermout · 60 g','Halfvolle melk · 250 ml','Kip met rijst · 1 portie']);
 await expect(kaart.locator('.vraag-overname-product small')).toHaveText(['Ontbijt · 228 kcal · 8,1 g eiwit · 38 g koolhydraten · 4,2 g vet · 6 g vezels','Ontbijt · 115 kcal · 8,5 g eiwit · 12 g koolhydraten · 3,8 g vet','Lunch · 540 kcal · 42 g eiwit']);
 await expect(kaart.locator('.vraag-overname-onleesbaar')).toHaveText('Niet leesbaar: Proteïnereep (cijfers niet volledig te lezen).');
 expect(chatVerzoeken.length,'de assistent komt er niet aan te pas').toBe(0);
 // Naar wie de foto bekijkt ging een verkleinde JPEG, één keer, met de datum van vandaag erbij.
 expect(beeldVerzoeken.length).toBe(1);
 expect(beeldVerzoeken[0].input[0].content[0].text).toMatch(new RegExp(`^Vandaag is het [a-z]+ ${VANDAAG}\\.$`));
 const beeld=Buffer.from(beeldVerzoeken[0].input[0].content.at(-1).image_url.split(',')[1],'base64'),maat=await sharp(beeld).metadata();
 expect([maat.format,maat.width,maat.height]).toEqual(['jpeg',738,1600]);
 for(const knop of await kaart.locator('button').all())expect(Math.round((await knop.boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await noOverflow(page);await page.waitForTimeout(400);await kaart.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/mdktje-scherm-voeding.png'});
 expect(await rijen('nutrition_logs',klant),'nog niets in het logboek').toEqual([]);
 // De klant haalt een product weg en bewaart.
 await kaart.getByRole('button',{name:'Haal Halfvolle melk weg'}).click();
 await expect(page.locator('.vraag-overname').last().locator('.vraag-overname-product strong')).toHaveText(['Havermout · 60 g','Kip met rijst · 1 portie']);
 await page.locator('.vraag-overname').last().getByRole('button',{name:'Bewaren'}).click();
 const klaar=page.locator('.vraag-overname').last();
 await expect(klaar).toHaveAttribute('data-stand','bewaard');await expect(klaar.locator('.vraag-actie-regel')).toHaveText(/^Bewaard bij \w+ \d+ \w+\.$/);
 const bewaard=await rijen('nutrition_logs',klant);
 expect(bewaard.map(r=>[r.log_date,r.data.maaltijd,r.data.bron,r.data.bron_app])).toEqual([[GISTEREN,'ontbijt','schermafbeelding','MyFitnessPal'],[GISTEREN,'lunch','schermafbeelding','MyFitnessPal']]);
 expect(bewaard[0].data.items).toEqual([{name:'Havermout',grams:60,portie:'60 g',kcal:228,eiwit:8.1,kh:38,vet:4.2,vezels:6,source:'scherm',confidence:'high',edited:false}]);
 expect(bewaard[1].data.items).toEqual([{name:'Kip met rijst',portie:'1 portie',kcal:540,eiwit:42,source:'scherm',confidence:'high',edited:false}]);
 await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-scherm-voeding-bewaard.png'});
 // De voedingspagina toont de producten bij gisteren, met hun bron.
 await page.goto(`${origin}/app/voeding.html?date=${GISTEREN}`);
 // In het vervolg van het gesprek weet de assistent wat er op het scherm stond en dat de klant het bewaarde.
 await page.goBack();await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','bewaard');
 await page.locator('#vraag-tekst').fill('Hoeveel eiwit was dat?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(2);
 expect(chatVerzoeken[0].messages.at(-3).content).toBe(`Foto\n[Foto van de klant, door de app beschreven: ${schermTekst(scherm,VANDAAG)}]`);
 expect(chatVerzoeken[0].messages.at(-2).content).toBe(`Dit las ik op je schermafbeelding. Kijk het na en tik op Bewaren als het klopt.\n[Uit de schermafbeelding door de klant bewaard: voeding (2 producten), bij ${GISTEREN}]`);
});

test('gezondheidsgegevens zonder dag op het scherm: het MDK’tje vraagt de dag, en een bestaande check-in wordt alleen na een tweede tik aangepast',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Gezond');
 check(await admin.from('daily_logs').insert({user_id:klant.user.id,log_date:GISTEREN,data:{type:'daglog',datum:GISTEREN,gewicht:'82.9',energie:'7',notities:'Verzonnen notitie'}}));
 gezien={soort:'scherm',beschrijving:'Een overzicht van een gezondheidsapp.',scherm:leegScherm({app:'Apple Gezondheid',metingen:[
  {soort:'gewicht',naam:'',waarde:'82.4',eenheid:'kg'},{soort:'stappen',naam:'',waarde:'8532',eenheid:''},{soort:'slaap',naam:'',waarde:'7:32',eenheid:''},
  {soort:'anders',naam:'actieve calorieën',waarde:'410',eenheid:'kcal'}]})};
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,['Overzicht','Gewicht 82,4 kg','Stappen 8.532','Slaap 7 u 32 min','Actieve calorieën 410 kcal']);
 await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-overname').last();
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Dit las ik op je schermafbeelding. Van welke dag is ze? Kies de dag en tik op Bewaren als het klopt.');
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Gezondheidsgegevens uit je schermafbeelding (Apple Gezondheid)');
 await expect(kaart.locator('.vraag-overname-hint')).toHaveText('Er staat geen dag op het scherm. Kies de dag.');
 await expect(kaart.getByLabel('Gewicht (kg)')).toHaveValue('82.4');await expect(kaart.getByLabel('Stappen')).toHaveValue('8532');
 await expect(kaart.locator('li').nth(2)).toHaveText('Slaap7u32');
 await expect(kaart.locator('.vraag-voorstel-reden').first()).toHaveText('Ook op het scherm, zonder plaats in de app: actieve calorieën: 410 kcal');
 for(const invoer of await kaart.locator('input,select').all())expect(await invoer.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 // Zonder dag gaat er niets weg.
 await kaart.getByRole('button',{name:'Bewaren'}).click();
 await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText('Kies eerst de dag waar deze gegevens bij horen.');
 await kaart.locator('input[type=date]').fill(GISTEREN);
 await noOverflow(page);await page.waitForTimeout(300);await kaart.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/mdktje-scherm-gezondheid.png'});
 // Voor gisteren staat er al een ander gewicht: de kaart zegt het en wacht op een tweede tik.
 await kaart.getByRole('button',{name:'Bewaren'}).click();
 await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText('Voor die dag staat er al iets anders: Gewicht 82.9. Tik op Toch bewaren om het te vervangen.');
 expect((await rijen('daily_logs',klant))[0].data.gewicht).toBe('82.9');
 await kaart.getByRole('button',{name:'Toch bewaren'}).click();
 await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','bewaard');
 // Alleen de drie velden zijn gezet; de rest van de check-in staat er nog.
 expect(await rijen('daily_logs',klant)).toEqual([{log_date:GISTEREN,data:{type:'daglog',datum:GISTEREN,gewicht:'82.4',energie:'7',notities:'Verzonnen notitie',stappen:'8532',slaap:'7u32'}}]);
 expect(chatVerzoeken.length).toBe(0);
});

test('een dagboek met alleen kcal per product: de macro’s zijn geschat, dat staat op de kaart en gaat zo het logboek in',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Schat');
 const schat=(kcal,eiwit,kh,vet,vezels)=>({schatting:{kcal,eiwit,kh,vet,vezels}});
 const scherm=leegScherm({app:'MyFitnessPal',datum:VANDAAG,datum_tekst:'Vandaag',voeding:[
  product('Havermout',{hoeveelheid:'60 g',maaltijd:'ontbijt',kcal:'228',...schat('230','8','38','4.5','6')}),
  product('Kip met rijst',{hoeveelheid:'1 portie',maaltijd:'lunch',kcal:'540',eiwit:'42',...schat('550','40','55','14','3')})]});
 gezien={soort:'scherm',beschrijving:'Het dagboek van een voedingsapp.',scherm};
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,['Dagboek · Vandaag','Ontbijt','Havermout 60 g · 228 kcal','Lunch','Kip met rijst 1 portie · 540 kcal · 42 g eiwit']);
 await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-overname').last();
 await expect(kaart).toHaveAttribute('data-stand','open');
 await expect(kaart.locator('.vraag-overname-product small:not(.vraag-overname-geschat)')).toHaveText(['Ontbijt · 228 kcal · 8 g eiwit · 38 g koolhydraten · 4,5 g vet · 6 g vezels','Lunch · 540 kcal · 42 g eiwit · 55 g koolhydraten · 14 g vet · 3 g vezels']);
 await expect(kaart.locator('.vraag-overname-geschat')).toHaveText(['Geschat: eiwit, koolhydraten, vet, vezels','Geschat: koolhydraten, vet, vezels']);
 await expect(kaart.locator('.vraag-overname-schatting')).toHaveText('Wat niet op je schermafbeelding stond, is geschat zoals bij een foto van een maaltijd. Kijk het na.');
 await noOverflow(page);await page.waitForTimeout(400);await kaart.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/mdktje-scherm-voeding-geschat.png'});
 await kaart.getByRole('button',{name:'Bewaren'}).click();
 await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','bewaard');
 const bewaard=await rijen('nutrition_logs',klant);
 expect(bewaard[0].data.items).toEqual([{name:'Havermout',grams:60,portie:'60 g',kcal:228,eiwit:8,kh:38,vet:4.5,vezels:6,source:'scherm',confidence:'medium',geschat:['eiwit','kh','vet','vezels'],edited:false}]);
 expect(bewaard[1].data.items).toEqual([{name:'Kip met rijst',portie:'1 portie',kcal:540,eiwit:42,kh:55,vet:14,vezels:3,source:'scherm',confidence:'medium',geschat:['kh','vet','vezels'],edited:false}]);
 // De voedingspagina telt de macro’s van die dag mee.
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('body')).toContainText('Havermout');await expect(page.locator('body')).toContainText('Kip met rijst');
 await expect(page.locator('#totalen')).toContainText(/768\s*kcal gegeten[\s\S]*Eiwit\s*50 g[\s\S]*Koolhydraten\s*93 g[\s\S]*Vet\s*18[.,]5 g[\s\S]*Vezels\s*9 g/);
});

test('dezelfde schermafbeelding twee keer: de kaart zegt dat het al in het dagboek staat en bewaart pas na een tweede tik',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Dubbel');
 const scherm=leegScherm({app:'MyFitnessPal',datum:VANDAAG,datum_tekst:'Vandaag',voeding:[
  product('Havermout',{hoeveelheid:'60 g',maaltijd:'ontbijt',kcal:'228',eiwit:'8.1',kh:'38',vet:'4.2'}),
  product('Kip met rijst',{hoeveelheid:'1 portie',maaltijd:'lunch',kcal:'540',eiwit:'42'})]});
 gezien={soort:'scherm',beschrijving:'Het dagboek van een voedingsapp.',scherm};
 const beeld=['Dagboek · Vandaag','Ontbijt','Havermout 60 g · 228 kcal','Lunch','Kip met rijst 1 portie · 540 kcal'];
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await kiesFoto(page,beeld);await page.locator('#vraag-verstuur').click();
 await page.locator('.vraag-overname').last().getByRole('button',{name:'Bewaren'}).click();
 await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','bewaard');
 expect((await rijen('nutrition_logs',klant)).length).toBe(2);
 // Dezelfde schermafbeelding opnieuw: de kaart komt, maar Bewaren vraagt eerst of het er nog eens bij moet.
 await kiesFoto(page,beeld);await page.locator('#vraag-verstuur').click();
 await expect(page.locator('.vraag-overname')).toHaveCount(2);
 const kaart=page.locator('.vraag-overname').last();
 await expect(kaart).toHaveAttribute('data-stand','open');
 await kaart.getByRole('button',{name:'Bewaren'}).click();
 await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText(/^Dit staat al in je dagboek van \w+ \d+ \w+\. Wil je het er nog eens bij zetten\? Tik dan op Toch bewaren\.$/);
 await expect(kaart).toHaveAttribute('data-stand','open');expect((await rijen('nutrition_logs',klant)).length,'nog niets dubbel').toBe(2);
 await noOverflow(page);await page.waitForTimeout(300);await kaart.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/mdktje-scherm-dubbel.png'});
 // Een product weghalen: de kaart noemt daarna alleen wat er al staat en vraagt het opnieuw.
 await kaart.getByRole('button',{name:'Haal Kip met rijst weg'}).click();
 const kleiner=page.locator('.vraag-overname').last();
 await kleiner.getByRole('button',{name:'Bewaren'}).click();
 await expect(kleiner.locator('.vraag-voorstel-stand')).toHaveText(/^Dit staat al in je dagboek van /);
 expect((await rijen('nutrition_logs',klant)).length).toBe(2);
 // Niet nu: er komt niets bij.
 await kleiner.getByRole('button',{name:'Niet nu'}).click();
 await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','gesloten');
 expect((await rijen('nutrition_logs',klant)).length).toBe(2);
 // Een derde keer, en nu bewust toch bewaren: dan komt het erbij.
 await kiesFoto(page,beeld);await page.locator('#vraag-verstuur').click();
 await expect(page.locator('.vraag-overname')).toHaveCount(3);
 const derde=page.locator('.vraag-overname').last();
 await derde.getByRole('button',{name:'Bewaren'}).click();
 await derde.getByRole('button',{name:'Toch bewaren'}).click();
 await expect(page.locator('.vraag-overname').last()).toHaveAttribute('data-stand','bewaard');
 expect((await rijen('nutrition_logs',klant)).length).toBe(4);
});
