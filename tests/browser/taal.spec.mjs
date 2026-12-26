import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

// Taalkeuze Nederlands/Engels, fase 1 (18/11/2026): het inlogscherm van de klant, de schil, het beginscherm en de
// pagina Meer. Nederlands is de standaard, ook in een Engelstalige browser (zoals deze testbrowser); Engels komt er
// alleen na een keuze op Meer of op het inlogscherm. Wat de coach schrijft, wordt niet vertaald.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,client,lid;
const opgevraagd=[];

async function account(name){
 const email=`taal-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
// Alleen de sessie komt bij elke paginalading mee; de taalkeuze niet, want die moet het herladen zelf overleven.
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const taal=page=>page.evaluate(()=>localStorage.getItem('mdk2-taal'));
// Sinds 22/12/2026 staat de taalkeuze enkel nog bovenaan, op elke pagina op dezelfde plaats; het blok Taal op Meer is weg.
const taalknop=(page,taal)=>page.locator(`.mdk-brandbar .taalknop button[data-taal="${taal}"]`);
const rijnamen=page=>page.locator('.meer-kaart .meer-rij-naam');
// De kaarten en regels komen zacht in beeld: het bewijsbeeld wacht tot ze er helemaal staan.
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const NL_MENU=['Vandaag','Training','Voeding','Progressie','Meer'],EN_MENU=['Today','Training','Nutrition','Progress','More'];

test.beforeAll(async()=>{
 client=await account('Sam');lid=await account('Kim');
 // Kim is Kompas-lid (de kaart van het MDK’tje) en heeft een schema waarvan de coach de workout "Voeding" noemde:
 // een woord dat ook in het woordenboek staat.
 check(await admin.from('kompas_access').upsert({user_id:lid.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 check(await admin.from('programs').insert({user_id:lid.user.id,data:{program_id:`taal-${randomUUID()}`,program_name:'Schema van de coach',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Voeding',workout_focus:'',duration_min:null,rpe_range:'',exercises:[]}]}}));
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
 for(const tabel of ['programs','kompas_access'])if(lid)await admin.from(tabel).delete().eq('user_id',lid.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('standaard Nederlands, ook in een Engelstalige browser; English op Meer zet beginscherm, menu en Meer in het Engels; Nederlands herstelt alles',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,client);await page.goto(`${origin}/app/`);
 // De browser van de test is Engelstalig; de app kiest daar niet op.
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Vandaag | MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 // Sinds de tegels (18/11/2026): Skool met zijn eigen logo als brede knop bovenaan, daaronder de tegels met het woord
 // en zijn ondertitel. Sinds 19/11/2026 heeft ook wie geen Kompas heeft vier tegels: Jouw MDK’tje is de vierde.
 // Het kookboek staat op de voedingspagina.
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 await expect(page.locator('.home-card small')).toHaveText(['Jouw tribe & coachingomgeving','Jouw programma’s','Hoe voel je je vandaag?','Wat heb je gegeten?','Stel je vraag']);
 await expect(page.locator('.workspace-label')).toHaveText('Jouw traject');
 expect(await taal(page)).toBeNull();
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);

 // Meer: één rij per onderwerp, met Uitloggen eronder. De taalkeuze staat bovenaan; Nederlands is aangeduid.
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('.mdk-brandbar .taalknop button')).toHaveText(['NL','EN']);
 await expect(taalknop(page,'nl')).toHaveAttribute('aria-pressed','true');
 await expect(taalknop(page,'en')).toHaveAttribute('aria-pressed','false');
 expect(await page.locator('.mdk-brandbar .taalknop button').evaluateAll(n=>n.every(k=>k.getBoundingClientRect().height>=44))).toBe(true);
 await expect(page.locator('main h1')).toHaveText('Meer');
 await expect(rijnamen(page)).toHaveText(['Van je coach','Hulp','Over jou','Wat het MDK’tje mag zien','Account en gegevens','Privacy']);
 await expect(page.locator('#signout .meer-rij-naam')).toHaveText('Uitloggen');
 await noOverflow(page);
 await beeld(page,'taal-meer-nl',{fullPage:true});
 // De gekozen taal aantikken doet niets.
 await taalknop(page,'nl').click();
 expect(await taal(page)).toBeNull();

 // English kiezen: de keuze wordt bewaard en de pagina herlaadt in het Engels.
 await taalknop(page,'en').click();
 await expect(page.locator('main h1')).toHaveText('More');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('More | MDK');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('aria-label','Main navigation');
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/More/);
 await expect(rijnamen(page)).toHaveText(['From your coach','Help','About you','What MDK’tje can see','Account and data','Privacy']);
 await expect(page.locator('.meer-kaart .meer-rij-regel')).toHaveText(['No message yet','How it works, or something does not work','Nothing filled in yet','Your logbook and your photos','Password, download, delete','What we keep and for how long']);
 // De adressen achter de rijen blijven dezelfde; enkel het privacybeleid bestaat in twee talen.
 expect(await page.locator('.meer-kaart a').evaluateAll(n=>n.map(a=>a.getAttribute('href')))).toEqual(['/app/feedback.html','/app/meer.html?deel=hulp','/app/meer.html?deel=over-jou','/app/meer.html?deel=mdktje','/app/account.html','/privacy-en.html']);
 // Nu is EN aangeduid.
 await expect(taalknop(page,'en')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#signout .meer-rij-naam')).toHaveText('Log out');
 // Het e-mailadres komt uit de databank en blijft wat het is.
 await expect(page.locator('#signout .meer-rij-regel')).toHaveText(`You are logged in as ${client.email}`);
 expect(await page.locator('main').innerText()).not.toMatch(/Uitloggen|Hulp|Over jou|gegevens/);
 await noOverflow(page);
 await beeld(page,'taal-meer-en',{fullPage:true});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 expect(await page.locator('.mdk-brandbar .taalknop button').evaluateAll(n=>n.every(k=>k.getBoundingClientRect().height>=44))).toBe(true);
 await page.setViewportSize({width:390,height:785});
 // De delen van Meer: de schakelaars en de vragen onder Hulp, elk met de terugknop naar de rijen.
 await page.goto(`${origin}/app/meer.html?deel=mdktje`);
 await expect(page.locator('main h1')).toHaveText('What MDK’tje can see');
 await expect(page.locator('.meer-toestemmingen .meer-rij-naam')).toHaveText(['AI looks at my photos and screenshots (via Anthropic, US)','MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)','MDK keeps my conversations with Your MDK’tje without my name']);
 await page.goto(`${origin}/app/meer.html?deel=hulp`);
 await expect(page.locator('main h1')).toHaveText('Help');
 const vragen=JSON.parse(await readFile('data/hulp.json','utf8')).vragen;
 // Achter elke vraag staat hetzelfde pijltje als bij de regels erboven.
 await expect(page.locator('.meer-vraag summary')).toHaveText(vragen.map(v=>`${v.en.v}›`));
 await page.locator('.meer-vraag summary').first().click();await expect(page.locator('.meer-antwoord').first()).toHaveText(vragen[0].en.a);
 await expect(page.locator('#hulp-mail')).toHaveText('Email us');await noOverflow(page);
 await expect(page.locator('#meer-terug')).toHaveText('More');await page.locator('#meer-terug').click();
 await expect(rijnamen(page).first()).toHaveText('From your coach');

 // Het beginscherm in het Engels.
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('Today | MDK');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Today/);
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Journal','Nutrition','Your MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 await expect(page.locator('.home-card small')).toHaveText(['Your tribe & coaching space','Your programmes','How do you feel today?','What did you eat?','Ask your question']);
 await expect(page.locator('.home-cards')).toHaveAttribute('aria-label','Your coaching');
 await expect(page.locator('.workspace-label')).toHaveText('Your coaching');
 await expect(page.locator('.skip-link')).toHaveText('Skip to content');
 await expect(page.locator('.mdk-wordmark')).toHaveAttribute('aria-label','MDK today');
 await expect(page.locator('#mdk-environment')).toHaveText('LOCAL · TEST DATA');
 // De kaarten gaan nog altijd naar dezelfde pagina's.
 expect(await page.locator('.home-card').evaluateAll(n=>n.map(a=>a.getAttribute('href')))).toEqual(['https://www.skool.com/meer-dan-krachttraining-6412/about','/app/programma.html','/app/daglog.html','/app/voeding.html','/app/vraag.html']);
 expect(await page.locator('main').innerText()).not.toMatch(/Welkom|Dagboek|Kookboek|Jouw /);
 await noOverflow(page);
 // Zelfde maat als het Nederlandse beginscherm: alles op één scherm, de tegels even hoog.
 await page.waitForTimeout(500);
 const hoogtes=await page.locator('.home-tegel').evaluateAll(n=>n.map(x=>Math.round(x.getBoundingClientRect().height)));
 expect(Math.max(...hoogtes)-Math.min(...hoogtes),`kaarthoogtes ${hoogtes.join(', ')}`).toBeLessThanOrEqual(2);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'het beginscherm scrolt niet').toBe(true);
 await beeld(page,'taal-beginscherm-en');
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 await page.setViewportSize({width:390,height:785});
 // Sinds fase 2 bestaat het Engelse woordenboek uit delen: en.js en één bestand per groep pagina's.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/')).every(pad=>/^\/assets\/i18n\/en(-[a-z]+)?\.js$/.test(pad))).toBe(true);
 expect(opgevraagd).toContain('/assets/i18n/en.js');

 // Een pagina achter Meer: sinds fase 3 (19/11/2026) is ook Account vertaald (tests/browser/taal-account.spec.mjs).
 await page.goto(`${origin}/app/account.html`);
 await expect(page.locator('main h1')).toHaveText('Account and data');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('lang','en');
 await noOverflow(page);

 // Terug naar Nederlands: alles staat er weer zoals voorheen.
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('main h1')).toHaveText('More');
 await taalknop(page,'nl').click();
 await expect(page.locator('main h1')).toHaveText('Meer');
 expect(await taal(page)).toBe('nl');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Meer | MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('aria-label','Hoofdnavigatie');
 expect(await page.locator('.mdk-navigation').getAttribute('lang')).toBeNull();
 await expect(rijnamen(page)).toHaveText(['Van je coach','Hulp','Over jou','Wat het MDK’tje mag zien','Account en gegevens','Privacy']);
 await expect(page.locator('.meer-kaart .meer-rij-regel')).toHaveText(['Nog geen bericht','Hoe werkt het, of iets werkt niet','Nog niets ingevuld','Je logboek en je foto’s','Wachtwoord, downloaden, verwijderen','Wat we bewaren en hoe lang']);
 await expect(taalknop(page,'nl')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#signout .meer-rij-naam')).toHaveText('Uitloggen');
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Vandaag | MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 // Sinds de tegels (18/11/2026): Skool met zijn eigen logo als brede knop bovenaan, daaronder de tegels met het woord
 // en zijn ondertitel. Sinds 19/11/2026 heeft ook wie geen Kompas heeft vier tegels: Jouw MDK’tje is de vierde.
 // Het kookboek staat op de voedingspagina.
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 await expect(page.locator('.home-card small')).toHaveText(['Jouw tribe & coachingomgeving','Jouw programma’s','Hoe voel je je vandaag?','Wat heb je gegeten?','Stel je vraag']);
 await expect(page.locator('#mdk-environment')).toHaveText('LOKAAL · TESTDATA');
 await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('Engels: de kaart van het MDK’tje is vertaald, de naam die de coach aan een workout gaf niet; de schakelaars van een Kompas-lid staan in het Engels',async({page})=>{
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,lid);
 // De keuze staat al in de browser, zoals na een eerder bezoek.
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Kim');
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Journal','Nutrition','Your MDK’tje']);await expect(page.locator('main a[href="/app/kookboek.html"]')).toHaveCount(0);
 const kaart=page.locator('.home-tegel--mdktje');
 await expect(kaart.locator('small')).toHaveText('Ask your question');
 await expect(kaart).toHaveAttribute('href','/app/vraag.html');
 await expect(kaart.locator('.mdktje')).toHaveCount(1);
 // De workout heet "Voeding" omdat de coach hem zo noemde: dat blijft staan, ook al kent het woordenboek het woord.
 await expect(page.locator('.home-tegel--workouts small')).toHaveText('Voeding');
 await expect(page.locator('.home-tegel--voeding strong')).toHaveText('Nutrition');
 await noOverflow(page);
 await beeld(page,'taal-beginscherm-kompas-en');
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 await page.goto(`${origin}/app/meer.html?deel=mdktje`);
 await expect(page.locator('.meer-toestemmingen .meer-rij-naam')).toHaveText(['AI looks at my photos and screenshots (via Anthropic, US)','MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)','MDK keeps my conversations with Your MDK’tje without my name']);
 await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('het inlogscherm van de klant: standaard Nederlands, EN rechtsboven wisselt en NL wisselt terug; het inlogscherm van de coach blijft Nederlands',async({page})=>{
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Geen echte mail: de aanvraag van een code wordt hier beantwoord zoals de inlogdienst dat doet.
 await page.route('**/auth/v1/otp',route=>route.fulfill({status:200,contentType:'application/json',body:'{}'}));
 await page.goto(`${origin}/app/login.html`);
 // Sinds 19/11/2026 staat de taalkeuze rechtsboven: twee knoppen, NL en EN, de gekozen taal aangeduid.
 const naarEngels=page.locator('.taalknop--inlog button[data-taal="en"]'),naarNederlands=page.locator('.taalknop--inlog button[data-taal="nl"]');
 await expect(page.locator('#knop-code')).toBeEnabled();
 await expect(page.locator('h1')).toHaveText('Welkom');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('label[for="email"]')).toHaveText('E-mailadres');
 await expect(page.locator('#email')).toHaveAttribute('placeholder','jouw@email.be');
 await expect(page.locator('#knop-code')).toHaveText('Doorgaan');
 await expect(page.locator('.taalknop--inlog button')).toHaveText(['NL','EN']);
 await expect(naarNederlands).toHaveAttribute('aria-pressed','true');await expect(naarEngels).toHaveAttribute('aria-pressed','false');
 expect((await naarEngels.boundingBox()).height).toBeGreaterThanOrEqual(44);
 // Onopvallend, maar leesbaar: geen letter onder 13 px (nr. 11 van de werklijst, 22/12/2026).
 expect(await naarEngels.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))).toBe(13);
 await noOverflow(page);

 await naarEngels.click();
 await expect(page.locator('h1')).toHaveText('Welcome');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('Log in | MDK');
 await expect(page.locator('.inlog-uitleg').first()).toHaveText('Enter your email address. You will receive a code by email, so you do not need a password.');
 await expect(page.locator('.inlog-uitleg strong').first()).toHaveText('code');
 // Wie nog geen klant is, leest waar de app bij hoort.
 await expect(page.locator('#stap-email .inlog-klein')).toHaveText('Not a client yet? The app comes with coaching by MDK Personal Coaching and with the Kompas. Read more');
 await expect(page.locator('label[for="email"]')).toHaveText('Email address');
 await expect(page.locator('#email')).toHaveAttribute('placeholder','you@email.com');
 await expect(page.locator('#knop-code')).toHaveText('Continue');
 await expect(page.locator('#knop-code')).toBeEnabled();
 await expect(page.locator('.inlog-voet a')).toHaveText('Log in as coach');
 await expect(naarEngels).toHaveAttribute('aria-pressed','true');await expect(naarNederlands).toHaveAttribute('aria-pressed','false');
 await expect(naarNederlands).toHaveAttribute('lang','nl');
 // Een melding van het inlogscherm komt ook in het Engels.
 await page.locator('#email').fill('geen-adres');await page.locator('#knop-code').click();
 await expect(page.locator('#melding')).toHaveText('Enter a valid email address.');
 // De codestap: de vaste tekst is vertaald, het adres zelf blijft staan.
 const adres=`taal-onbekend-${randomUUID()}@mdk.example.test`;
 await page.locator('#email').fill(adres);await page.locator('#knop-code').click();
 await expect(page.locator('#stap-code')).toBeVisible();
 await expect(page.locator('#code-email')).toHaveText(adres);
 await expect(page.locator('#code-wie')).toHaveText(`If ${adres} is known to MDK, you will now receive a code by email.`);
 await expect(page.locator('label[for="code"]')).toHaveText('Code from your email');
 await expect(page.locator('#knop-verifieer')).toHaveText('Log in');
 await expect(page.locator('#knop-terug')).toHaveText('Different email address');
 await expect(page.locator('#code-tip')).toHaveText('No email after a minute? Check your junk mail, or let your coach know.');
 await expect(page.locator('#melding')).toHaveText('');
 await noOverflow(page);
 await beeld(page,'taal-inlogscherm-en',{fullPage:true});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);

 // Het inlogscherm van de coach wordt niet vertaald, ook niet nu deze browser Engels koos.
 await page.goto(`${origin}/coach/login.html`);
 await expect(page.locator('#knop-code')).toBeEnabled();
 await expect(page.locator('h1')).toHaveText('Coach');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('label[for="email"]')).toHaveText('E-mailadres');
 await expect(page.locator('#knop-code')).toHaveText('Inloggen met mailcode');
 await expect(page.locator('.taalknop')).toHaveCount(0);
 expect(await taal(page)).toBe('en');

 // Terug naar Nederlands op het inlogscherm van de klant.
 await page.goto(`${origin}/app/login.html`);
 await expect(page.locator('h1')).toHaveText('Welcome');
 await page.locator('#knop-terug').click();
 await expect(naarEngels).toHaveAttribute('aria-pressed','true');
 await naarNederlands.click();
 await expect(page.locator('h1')).toHaveText('Welkom');
 expect(await taal(page)).toBe('nl');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Inloggen | MDK');
 await expect(page.locator('#knop-code')).toHaveText('Doorgaan');
 await expect(page.locator('.inlog-voet a')).toHaveText('Inloggen als coach');
 await expect(naarNederlands).toHaveAttribute('aria-pressed','true');
 expect(fouten).toEqual([]);
});
