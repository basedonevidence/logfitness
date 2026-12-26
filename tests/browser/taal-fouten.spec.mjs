import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

// Taalkeuze fase 3 (19/11/2026): foutmeldingen van de datalaag en de server in het Engels, en de taal die met een
// AI-verzoek meegaat. Nederlands blijft de standaard en verandert niet; het coachportaal blijft Nederlands, ook als
// de browser nog een Engelse keuze van de klant-app bewaart. De AI is nagebootst: de route antwoordt wat de echte
// server zou antwoorden (de server stuurt zijn foutmeldingen altijd in het Nederlands). Alleen synthetische
// accounts op de lokale databank.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,sam,noor,coach;
const opgevraagd=[];

async function account(name,rol='client'){
 const email=`taal3-fouten-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,role:rol}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:rol,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,email,session};accounts.push(item);return item;
}
async function login(page,actor,taal=null){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});
 if(taal)await page.addInitScript(code=>localStorage.setItem('mdk2-taal',code),taal);
 await page.route('**/api/v2/kookboek/recepten',route=>route.fulfill({json:{ok:true,data:{versie:'test',recepten:[]}}}));
}
// De AI-route, nagebootst. `antwoorden` is een rij: elk verzoek krijgt het volgende antwoord ('weg' = geen verbinding).
function aiRoute(page,antwoorden){
 const verzoeken=[];
 page.route('**/api/v2/ai/*',route=>{
  verzoeken.push({actie:new URL(route.request().url()).pathname.split('/').at(-1),body:route.request().postDataJSON()});
  const antwoord=antwoorden.length>1?antwoorden.shift():antwoorden[0];
  if(antwoord==='weg')return route.abort('internetdisconnected');
  return route.fulfill({status:antwoord.status||200,json:antwoord.status?{ok:false,error:{code:antwoord.code||'AI_ERROR',message:antwoord.message,retryable:false}}:{ok:true,data:antwoord.data}});
 });
 return verzoeken;
}
// Roept een functie van de datalaag op in de pagina zelf en geeft terug wat ze gooit.
const roep=(page,module,functie,args)=>page.evaluate(async({module,functie,args})=>{
 const m=await import(module);
 try{await m[functie](...args);return {gelukt:true};}catch(fout){return {message:fout.message,code:fout.code,status:fout.status,name:fout.name};}
},{module,functie,args});
const beeld=async(page,naam)=>{await page.waitForTimeout(500);await page.screenshot({path:`.local/ui-proof/${naam}.png`});};
const LIMIET={status:429,message:'Je AI-daglimiet is bereikt. Probeer morgen opnieuw of vul zelf in.'};

test.beforeAll(async()=>{
 sam=await account('Sam');noor=await account('Noor');coach=await account('Coach','coach');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){for(const tabel of ['nutrition_logs','daily_logs'])await admin.from(tabel).delete().eq('user_id',a.user.id);await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Engels: een geweigerd AI-verzoek en een weggevallen verbinding geven een Engelse melding, en elk AI-verzoek stuurt de taal mee',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Wat de AI in het Engels terugstuurt, toont de app zoals het is.
 const maaltijd={name:'Rice with chicken',items:[{name:'Cooked rice',grams:150,kcal:195,eiwit:4,vet:1,kh:42,vezels:1},{name:'Chicken breast',grams:120,kcal:190,eiwit:36,vet:4,kh:0,vezels:0}],note:'Portions estimated; oil is uncertain.',confidence:'medium'};
 const verzoeken=aiRoute(page,[LIMIET,'weg',{data:maaltijd}]);
 await login(page,sam,'en');await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await page.locator('.maaltijd-plus').nth(1).click();await page.locator('#knop-beschrijf').click();
 const blad=page.locator('#meal-text-dialog');
 await expect(blad.locator('h2')).toHaveText('What did you eat?');
 await blad.locator('#meal-text-input').fill('a plate of rice with chicken');
 // 1. De server weigert (daglimiet) en stuurt zijn melding in het Nederlands: de klant leest ze in het Engels.
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-message')).toHaveText('You have reached your daily AI limit. Try again tomorrow or enter it yourself.');
 expect(verzoeken).toHaveLength(1);
 expect(verzoeken[0].actie).toBe('meal');
 expect(verzoeken[0].body).toMatchObject({text:'a plate of rice with chicken',consent:true,taal:'en'});
 expect(Object.keys(verzoeken[0].body).sort()).toEqual(['consent','request_id','taal','text']);
 await beeld(page,'taal-fouten-en-limiet');
 // 2. Geen verbinding: de melding van de datalaag zelf, in het Engels.
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-message')).toHaveText('The AI request was not confirmed. Check your connection and try again.');
 expect(verzoeken).toHaveLength(2);expect(verzoeken[1].body.taal).toBe('en');
 // De melding past op een smal scherm.
 await page.setViewportSize({width:320,height:720});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.setViewportSize({width:390,height:785});
 // 3. Het lukt: de Engelse namen en de Engelse toelichting van de AI staan er zoals ze terugkwamen.
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('h2')).toHaveText('Is this right?');
 await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Cooked rice','Chicken breast']);
 await expect(blad.locator('.photo-estimate')).toContainText('Portions estimated; oil is uncertain.');
 expect(verzoeken).toHaveLength(3);expect(verzoeken[2].body.taal).toBe('en');
 await beeld(page,'taal-fouten-en-ai-antwoord');
 await page.keyboard.press('Escape');

 // Elke AI-actie van de klant-app stuurt de taal mee; de programma-assistent van de coach krijgt het veld nooit.
 verzoeken.length=0;
 const id=randomUUID();
 const intake={goal:'kracht',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'',notes:''};
 for(const [actie,payload] of [['meal',{request_id:id,asset_id:id,consent:true}],['kompas-program',{request_id:id,intake}],['kompas-advice',{request_id:id,question:'How was my week?'}],['kompas-section',{request_id:id,section:'voeding'}],['program',{request_id:id,client_id:id,prompt:'Full body programma'}]]){
  await roep(page,'/assets/services/ai.js','askAi',[actie,payload]);
  const laatste=verzoeken.at(-1);
  expect(laatste.actie).toBe(actie);
  if(actie==='program')expect(laatste.body).toEqual(payload);
  else expect(laatste.body).toEqual({...payload,taal:'en'});
 }
 // De meldingen van de server die een klant bij de AI kan krijgen, op hun exacte Nederlandse tekst vertaald; de
 // code en de status van de fout blijven, want de pagina's beslissen daarmee of ze opnieuw mogen proberen.
 await page.unroute('**/api/v2/ai/*');
 const server=aiRoute(page,[{status:409,code:'AI_RESTART',message:'Deze aanvraag is mislukt. Klik opnieuw voor een nieuwe AI-aanvraag.'},{status:403,message:'Kompas is nog niet actief voor jouw account. Vraag je coach om Kompas in te schakelen.'},{status:422,message:'Er is geen herkenbare maaltijd gevonden. Neem een duidelijke foto van je bord.'},{status:422,message:'Een melding die niet in het woordenboek staat.'}]);
 expect(await roep(page,'/assets/services/ai.js','askAi',['kompas-section',{request_id:id,section:'voeding'}])).toEqual({message:'This request did not work. Tap again for a new AI request.',code:'AI_RESTART',status:409,name:'Error'});
 expect(await roep(page,'/assets/services/ai.js','askAi',['kompas-section',{request_id:id,section:'voeding'}])).toMatchObject({message:'Kompas is not active for your account yet. Ask your coach to turn Kompas on.',status:403});
 expect(await roep(page,'/assets/services/ai.js','askAi',['meal',{request_id:id,asset_id:id,consent:true}])).toMatchObject({message:'No recognisable meal was found. Take a clear photo of your plate.',status:422});
 expect(await roep(page,'/assets/services/ai.js','askAi',['meal',{request_id:id,asset_id:id,consent:true}])).toMatchObject({message:'Een melding die niet in het woordenboek staat.',status:422});
 expect(server).toHaveLength(4);

 // De datalaag zelf: de databank geeft een fout (een 400: bij een 5xx of een weggevallen verbinding probeert
 // supabase-js eerst zelf een paar keer opnieuw). Op het scherm van het dagboek en rechtstreeks uit de datalaag.
 await page.route('**/rest/v1/daily_logs*',route=>route.fulfill({status:400,json:{code:'XX000',message:'database unavailable'}}));
 await page.goto(`${origin}/app/dagboek.html`);
 await expect(page.locator('#journal-content .error-state')).toHaveText('Your data could not be loaded. Please try again.');
 await expect(page.locator('#journal-retry')).toHaveText('Try again');
 await beeld(page,'taal-fouten-en-dagboek');
 expect(await roep(page,'/assets/services/index.js','listRecords',['daily_logs',{limit:5000}])).toEqual({message:'Invalid page range.',code:'VALIDATION',name:'AppError'});
 expect(await roep(page,'/assets/services/index.js','deleteRecord',['daily_logs',1])).toMatchObject({message:'Deleting is not allowed.',code:'FORBIDDEN'});
 expect(await roep(page,'/assets/services/media.js','previewMealPhoto',['geen-id'])).toMatchObject({message:'Invalid photo reference.',code:'VALIDATION'});
 expect(await roep(page,'/assets/services/meals.js','savePersonalMeal',[{items:[]}])).toMatchObject({message:'This meal does not contain any valid ingredients.'});
 // Het woordenboek van de foutmeldingen is opgehaald, samen met de andere delen.
 expect(opgevraagd).toContain('/assets/i18n/en-fouten.js');
 expect(fouten).toEqual([]);
});

test('Nederlands: dezelfde meldingen zoals ze altijd waren, geen taal in het AI-verzoek en geen woordenboek opgehaald',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 opgevraagd.length=0;
 const verzoeken=aiRoute(page,[LIMIET,'weg']);
 await login(page,noor);await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('.maaltijd-kaart')).toHaveCount(4);
 await page.locator('.maaltijd-plus').nth(1).click();await page.locator('#knop-beschrijf').click();
 const blad=page.locator('#meal-text-dialog');
 await blad.locator('#meal-text-input').fill('een bord rijst met kip');
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-message')).toHaveText('Je AI-daglimiet is bereikt. Probeer morgen opnieuw of vul zelf in.');
 expect(Object.keys(verzoeken[0].body).sort()).toEqual(['consent','request_id','text']);
 await blad.locator('#meal-text-submit').click();
 await expect(blad.locator('#meal-text-message')).toHaveText('De AI-aanvraag is niet bevestigd. Controleer je verbinding en probeer opnieuw.');
 expect('taal' in verzoeken[1].body).toBe(false);
 await page.keyboard.press('Escape');
 const id=randomUUID();
 await roep(page,'/assets/services/ai.js','askAi',['kompas-section',{request_id:id,section:'voeding'}]);
 expect(verzoeken.at(-1).body).toEqual({request_id:id,section:'voeding'});
 await page.route('**/rest/v1/daily_logs*',route=>route.fulfill({status:400,json:{code:'XX000',message:'database unavailable'}}));
 await page.goto(`${origin}/app/dagboek.html`);
 await expect(page.locator('#journal-content .error-state')).toHaveText('Gegevens ophalen is mislukt. Probeer opnieuw.');
 expect(await roep(page,'/assets/services/index.js','deleteRecord',['daily_logs',1])).toEqual({message:'Verwijderen niet toegestaan.',code:'FORBIDDEN',name:'AppError'});
 expect(await roep(page,'/assets/services/media.js','previewMealPhoto',['geen-id'])).toMatchObject({message:'Ongeldige fotoverwijzing.',code:'VALIDATION'});
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(fouten).toEqual([]);
});

test('het coachportaal blijft Nederlands, ook met een Engelse keuze in dezelfde browser',async({page})=>{
 test.setTimeout(60000);
 opgevraagd.length=0;
 const verzoeken=aiRoute(page,[{status:400,message:'Kies een klant en beschrijf je programma in 10 tot 4000 tekens.'},LIMIET]);
 await login(page,coach,'en');await page.goto(`${origin}/coach/programmas.html`);
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 const id=randomUUID(),opdracht={request_id:id,client_id:id,prompt:'kort'};
 expect(await roep(page,'/assets/services/ai.js','askAi',['program',opdracht])).toMatchObject({message:'Kies een klant en beschrijf je programma in 10 tot 4000 tekens.',status:400});
 expect(verzoeken[0].body).toEqual(opdracht);
 // Ook een actie van de klant krijgt op de coachkant geen taal mee, en een melding blijft Nederlands.
 expect(await roep(page,'/assets/services/ai.js','askAi',['meal',{request_id:id,asset_id:id,consent:true}])).toMatchObject({message:'Je AI-daglimiet is bereikt. Probeer morgen opnieuw of vul zelf in.',status:429});
 expect(verzoeken[1].body).toEqual({request_id:id,asset_id:id,consent:true});
 expect(await roep(page,'/assets/services/index.js','deleteRecord',['daily_logs',1])).toMatchObject({message:'Verwijderen niet toegestaan.',code:'FORBIDDEN'});
 expect(await roep(page,'/assets/services/index.js','listRecords',['daily_logs',{limit:5000}])).toMatchObject({message:'Ongeldig paginabereik.',code:'VALIDATION'});
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
});
