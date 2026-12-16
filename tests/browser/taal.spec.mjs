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
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);await page.goto(`${origin}/app/`);
 // De browser van de test is Engelstalig; de app kiest daar niet op.
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Vandaag — MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 // Sinds de tegels (18/11/2026): Skool met zijn eigen logo als brede knop bovenaan, daaronder de tegels met het woord
 // en zijn ondertitel. Sinds 19/11/2026 heeft ook wie geen Kompas heeft vier tegels: Jouw MDK’tje is de vierde.
 // Het kookboek staat op de voedingspagina.
 await expect(page.locator('.home-tegel strong')).toHaveText(['Workouts','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 await expect(page.locator('.home-card small')).toHaveText(['Jouw tribe & coachingomgeving','Jouw trainingsprogramma’s','Jouw dagelijkse check-in','Jouw voeding, doelen & maaltijden','Stel je vraag over voeding of training']);
 await expect(page.locator('.workspace-label')).toHaveText('Jouw traject');
 expect(await taal(page)).toBeNull();
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);

 // Meer: het blok Taal met twee knoppen; Nederlands is aangeduid.
 await page.goto(`${origin}/app/meer.html`);
 const blok=page.locator('.meer-taal');
 await expect(blok.locator('.eyebrow')).toHaveText('Taal');
 await expect(blok.locator('button')).toHaveText(['Nederlands','English']);
 await expect(blok.getByRole('button',{name:'Nederlands'})).toHaveAttribute('aria-pressed','true');
 await expect(blok.getByRole('button',{name:'English'})).toHaveAttribute('aria-pressed','false');
 expect(await blok.locator('button').evaluateAll(n=>n.every(k=>k.getBoundingClientRect().height>=44))).toBe(true);
 await expect(page.locator('main h1')).toHaveText('Meer.');
 await expect(page.locator('a.data-row .row-title')).toHaveText(['Dagelijkse check-in','Metingen','Coachfeedback','Account en gegevens','Privacybeleid']);
 await expect(page.locator('#signout')).toHaveText('Uitloggen');
 await noOverflow(page);
 await beeld(page,'taal-meer-nl',{fullPage:true});
 // De gekozen taal aantikken doet niets.
 await blok.getByRole('button',{name:'Nederlands'}).click();
 expect(await taal(page)).toBeNull();

 // English kiezen: de keuze wordt bewaard en de pagina herlaadt in het Engels.
 await blok.getByRole('button',{name:'English'}).click();
 await expect(page.locator('main h1')).toHaveText('More.');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('More · MDK');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('aria-label','Main navigation');
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/More/);
 await expect(page.locator('main .page-heading .eyebrow')).toHaveText('Your coaching');
 await expect(page.locator('a.data-row .row-title')).toHaveText(['Daily check-in','Measurements','Coach feedback','Account and data','Privacy policy']);
 await expect(page.locator('a.data-row .row-detail')).toHaveText(['Sleep, energy, recovery and your day','Weight and body composition','Personal feedback and actions','Your consent, download or delete your data','Which data, why and for how long']);
 // De adressen achter de regels blijven dezelfde.
 expect(await page.locator('a.data-row').evaluateAll(n=>n.map(a=>a.getAttribute('href')))).toEqual(['/app/daglog.html','/app/metingen.html','/app/feedback.html','/app/account.html','/privacy.html']);
 await expect(page.locator('.meer-toestemmingen .eyebrow')).toHaveText('Permissions');
 await expect(page.locator('.meer-toestemmingen .row-title')).toHaveText(['AI looks at my photos and screenshots (via Anthropic, US)','MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)','MDK keeps my conversations with Your MDK’tje without my name']);
 await expect(page.locator('.meer-taal .eyebrow')).toHaveText('Language');
 // De namen van de talen blijven in hun eigen taal; nu is English aangeduid.
 await expect(page.locator('.meer-taal button')).toHaveText(['Nederlands','English']);
 await expect(page.locator('.meer-taal').getByRole('button',{name:'English'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#signout')).toHaveText('Log out');
 // Het e-mailadres komt uit de databank en blijft wat het is.
 await expect(page.locator('.account-actions .stil')).toHaveText(client.email);
 expect(await page.locator('main').innerText()).not.toMatch(/Uitloggen|Toestemmingen|Metingen|Taal\b/);
 await noOverflow(page);
 await beeld(page,'taal-meer-en',{fullPage:true});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 expect(await page.locator('.meer-taal button').evaluateAll(n=>n.every(k=>k.getBoundingClientRect().height>=44))).toBe(true);
 await page.setViewportSize({width:390,height:785});

 // Het beginscherm in het Engels.
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('Today · MDK');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Today/);
 await expect(page.locator('.home-tegel strong')).toHaveText(['Workouts','Journal','Nutrition','Your MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 // Wie in begeleiding is, leest op de tegel van het MDK’tje niets over aanpassen, ook niet in het Engels.
 await expect(page.locator('.home-card small')).toHaveText(['Your tribe & coaching space','Your training programmes','Your daily check-in','Your nutrition, targets & meals','Ask about nutrition or training']);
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
 await expect(page.locator('main h1')).toHaveText('Your data.');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('lang','en');
 await noOverflow(page);

 // Terug naar Nederlands: alles staat er weer zoals voorheen.
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('main h1')).toHaveText('More.');
 await page.locator('.meer-taal').getByRole('button',{name:'Nederlands'}).click();
 await expect(page.locator('main h1')).toHaveText('Meer.');
 expect(await taal(page)).toBe('nl');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Meer — MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 await expect(page.locator('.mdk-navigation')).toHaveAttribute('aria-label','Hoofdnavigatie');
 expect(await page.locator('.mdk-navigation').getAttribute('lang')).toBeNull();
 await expect(page.locator('a.data-row .row-title')).toHaveText(['Dagelijkse check-in','Metingen','Coachfeedback','Account en gegevens','Privacybeleid']);
 await expect(page.locator('.meer-toestemmingen .row-title')).toHaveText(['AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)','MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)','MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam']);
 await expect(page.locator('.meer-taal .eyebrow')).toHaveText('Taal');
 await expect(page.locator('.meer-taal').getByRole('button',{name:'Nederlands'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#signout')).toHaveText('Uitloggen');
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page).toHaveTitle('Vandaag — MDK');
 expect(await menu(page)).toEqual(NL_MENU);
 // Sinds de tegels (18/11/2026): Skool met zijn eigen logo als brede knop bovenaan, daaronder de tegels met het woord
 // en zijn ondertitel. Sinds 19/11/2026 heeft ook wie geen Kompas heeft vier tegels: Jouw MDK’tje is de vierde.
 // Het kookboek staat op de voedingspagina.
 await expect(page.locator('.home-tegel strong')).toHaveText(['Workouts','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(page.locator('.home-breed--skool')).toHaveAttribute('aria-label','Skool community');
 await expect(page.locator('.home-card small')).toHaveText(['Jouw tribe & coachingomgeving','Jouw trainingsprogramma’s','Jouw dagelijkse check-in','Jouw voeding, doelen & maaltijden','Stel je vraag over voeding of training']);
 await expect(page.locator('#mdk-environment')).toHaveText('LOKAAL · TESTDATA');
 await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('Engels: de kaart van het MDK’tje is vertaald, de naam die de coach aan een workout gaf niet; de schakelaars van een Kompas-lid staan in het Engels',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,lid);
 // De keuze staat al in de browser, zoals na een eerder bezoek.
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Kim');
 await expect(page.locator('.home-tegel strong')).toHaveText(['Workouts','Journal','Nutrition','Your MDK’tje']);await expect(page.locator('main a[href="/app/kookboek.html"]')).toHaveCount(0);
 const kaart=page.locator('.home-tegel--mdktje');
 await expect(kaart.locator('small')).toHaveText('Ask a question or have something changed');
 await expect(kaart).toHaveAttribute('href','/app/vraag.html');
 await expect(kaart.locator('.mdktje')).toHaveCount(1);
 // De workout heet "Voeding" omdat de coach hem zo noemde: dat blijft staan, ook al kent het woordenboek het woord.
 await expect(page.locator('.home-card',{hasText:'Workouts'}).locator('small')).toHaveText('Voeding');
 await expect(page.locator('.home-tegel--voeding strong')).toHaveText('Nutrition');
 await noOverflow(page);
 await beeld(page,'taal-beginscherm-kompas-en');
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('.meer-toestemmingen .row-title')).toHaveText(['AI looks at my photos and screenshots (via Anthropic, US)','MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)','MDK keeps my conversations with Your MDK’tje without my name']);
 await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('het inlogscherm van de klant: standaard Nederlands, EN rechtsboven wisselt en NL wisselt terug; het inlogscherm van de coach blijft Nederlands',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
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
 // Onopvallend: een kleine letter, zoals de link naar de coach-login onderaan.
 expect(await naarEngels.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))).toBeLessThanOrEqual(11);
 await noOverflow(page);

 await naarEngels.click();
 await expect(page.locator('h1')).toHaveText('Welcome');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page).toHaveTitle('Welcome · MDK');
 await expect(page.locator('.inlog-uitleg').first()).toHaveText('Enter your email address to open your personal portal. You will receive a login code by email, so you do not need a password.');
 await expect(page.locator('.inlog-uitleg strong').first()).toHaveText('login code');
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
 await expect(page.locator('#stap-code .inlog-uitleg')).toHaveText(`We sent a code to ${adres}`);
 await expect(page.locator('label[for="code"]')).toHaveText('Code from your email');
 await expect(page.locator('#knop-verifieer')).toHaveText('Log in');
 await expect(page.locator('#knop-terug')).toHaveText('Different email address');
 await expect(page.locator('#melding')).toHaveText('If this address is known, you will receive a code. Enter the code from your most recent email above.');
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
 await expect(page).toHaveTitle('Welkom — MDK');
 await expect(page.locator('#knop-code')).toHaveText('Doorgaan');
 await expect(page.locator('.inlog-voet a')).toHaveText('Inloggen als coach');
 await expect(naarNederlands).toHaveAttribute('aria-pressed','true');
 expect(fouten).toEqual([]);
});
