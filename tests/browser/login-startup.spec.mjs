import {test,expect} from '@playwright/test';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();
let server,origin,requests;
const syntheticUser={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'synthetic@example.test',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-10-08T00:00:00Z'};
test.beforeAll(async()=>{
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,origin||'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){
   await new Promise(r=>setTimeout(r,650));
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify({mode:'local',configured:true,supabaseUrl:origin,supabasePublishableKey:'sb_publishable_synthetic_startup_test'}));
  }
  if(url.pathname==='/auth/v1/otp'){
   let data='';for await(const chunk of req)data+=chunk;
   requests.push(JSON.parse(data));res.setHeader('Content-Type','application/json');return res.end('{}');
  }
  // Een synthetische, geslaagde codecontrole: genoeg voor de loginpagina om door te sturen.
  if(url.pathname==='/auth/v1/verify'){
   for await(const chunk of req){void chunk;}
   const nu=Math.floor(Date.now()/1000),b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
   const token=`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:'00000000-0000-4000-8000-000000000001',aal:'aal1',exp:nu+3600,role:'authenticated'})}.synthetisch`;
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify({access_token:token,token_type:'bearer',expires_in:3600,expires_at:nu+3600,refresh_token:'synthetisch',user:syntheticUser}));
  }
  if(url.pathname==='/auth/v1/user'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(syntheticUser));}
  if(url.pathname==='/rest/v1/profiles'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:syntheticUser.id,email:syntheticUser.email,voornaam:'Synthetisch',role:'client',coach_id:null}));}
  if(!/^\/(app|coach|assets)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  try{
   // Exercise independently arriving ES modules around a delayed runtime fetch.
   if(url.pathname==='/assets/supabase.js')await new Promise(r=>setTimeout(r,30));
   const bytes=await readFile(path.join(root,url.pathname));
   const ext=path.extname(url.pathname);res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml'})[ext]||'application/octet-stream');res.end(bytes);
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async()=>{await new Promise(r=>server.close(r));});
// De knop die een mailcode vraagt. Bij de coach is dat sinds 26/11/2026 de tweede weg, naast het wachtwoord.
const CODEKNOP={app:'Doorgaan',coach:'Inloggen met mailcode'};
for(const role of ['app','coach'])test(`${role}: cold mobile startup waits for runtime and requests email code`,async({page})=>{
 requests=[];const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 // No external service or real email is used in this browser test.
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/${role}/login.html`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeDisabled();
 await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeEnabled();
 await expect(page.locator('.mdk-brandbar')).toHaveCount(0);
 await expect(page.locator('.mdk-navigation')).toHaveCount(0);
 await expect(page.locator('#melding')).toHaveText('');
 expect(errors).toEqual([]);
 await page.getByLabel('E-mailadres',{exact:true}).fill('synthetic@example.test');
 await page.getByRole('button',{name:CODEKNOP[role]}).click();
 await expect(page.getByLabel('Code uit je mail',{exact:true})).toBeVisible();
 expect(requests).toHaveLength(1);expect(requests[0].email).toBe('synthetic@example.test');expect(requests[0].create_user).toBe(false);
 await expect(page.locator('#melding')).not.toContainText('initialization');
 // A second navigation must initialize cleanly too. Een herstart na het aanvragen (iOS die de
 // beginscherm-app herlaadt terwijl de klant zijn mail leest) brengt hem terug bij de codestap.
 await page.reload();await expect(page.locator('.mdk-brandbar')).toHaveCount(0);
 await expect(page.getByLabel('Code uit je mail',{exact:true})).toBeVisible();
 await expect(page.locator('#code-email')).toHaveText('synthetic@example.test');
 // De klant leest op de stap zelf wat er gebeurt (22/12/2026), zonder te horen of het adres bekend is; de coach in de melding.
 await expect(page.locator('#melding')).toHaveText(role==='app'?'':'Vul de code uit je nieuwste mail hierboven in.');
 if(role==='app')await expect(page.locator('#code-wie')).toHaveText('Is synthetic@example.test bekend bij MDK, dan krijg je nu een code per mail.');
 expect(requests).toHaveLength(1);
 await page.getByRole('button',{name:'Ander e-mailadres'}).click();
 await page.reload();await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeVisible();await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeEnabled();
 expect(errors).toEqual([]);
});

// Safari met "Blokkeer alle cookies" gooit bij elke opslagtoegang. Dan aanvaardt de server de
// code wel, maar is de sessie weg zodra de volgende pagina laadt. Dat moet de klant te zien krijgen.
const blokkeerOpslag=()=>{for(const naam of ['localStorage','sessionStorage'])Object.defineProperty(window,naam,{configurable:true,get(){throw new DOMException('The operation is insecure.','SecurityError');}});};
for(const role of ['app','coach'])test(`${role}: geblokkeerde opslag wordt uitgelegd en stuurt na de code niet stil terug`,async({page})=>{
 requests=[];const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.addInitScript(blokkeerOpslag);
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/${role}/login.html`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('alert')).toContainText('Blokkeer alle cookies');
 await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeEnabled();
 await page.getByLabel('E-mailadres',{exact:true}).fill('synthetic@example.test');
 await page.getByRole('button',{name:CODEKNOP[role]}).click();
 await page.getByLabel('Code uit je mail',{exact:true}).fill('123456');
 await page.getByRole('button',{name:'Inloggen'}).click();
 await expect(page.getByRole('alert')).toContainText('Blokkeer alle cookies');
 // De code is opgebruikt: terug bij het e-mailveld, en de melding staat in beeld.
 await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeVisible();
 await expect(page.getByRole('alert')).toBeInViewport();
 expect(new URL(page.url()).pathname).toBe(`/${role}/login.html`);
 expect(errors).toEqual([]);
});

test('app: een geslaagde code stuurt door met een merkteken dat een verdwenen sessie verklaart',async({page})=>{
 requests=[];const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html`,{waitUntil:'domcontentloaded'});
 await page.getByLabel('E-mailadres',{exact:true}).fill('synthetic@example.test');
 await page.getByRole('button',{name:'Doorgaan'}).click();
 await page.getByLabel('Code uit je mail',{exact:true}).fill('123456');
 const doorsturen=page.waitForRequest(request=>request.isNavigationRequest()&&new URL(request.url()).pathname==='/app/');
 await page.getByRole('button',{name:'Inloggen'}).click();
 expect(new URL((await doorsturen).url()).search).toBe('?na=login');
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-login-wacht'))).toBeNull();
 expect(errors).toEqual([]);
});

for(const [reden,tekst] of [['link','Deze link uit je mail is al gebruikt of verlopen'],['sessie','Je code klopte, maar je bleef niet ingelogd'],['onbekend',null]])test(`app: reden ${reden} op het inlogscherm`,async({page})=>{
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html?reden=${reden}`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 if(tekst)await expect(page.getByRole('alert')).toContainText(tekst);else await expect(page.locator('#melding')).toHaveText('');
});

for(const role of ['app','coach'])test(`${role}: unavailable runtime stays disabled with a useful error`,async({page})=>{
 await page.route('**/runtime-config.json',route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
 await page.goto(`${origin}/${role}/login.html`);
 await expect(page.getByRole('button',{name:CODEKNOP[role]})).toBeDisabled();
 await expect(page.getByRole('alert')).toContainText('De inloginstellingen konden niet worden geladen');
 await expect(page.getByRole('alert')).not.toContainText('initialization');
});

// Het merk op het inlogscherm is een draaiend reliëf geworden. De platte afbeelding blijft
// in de pagina staan als vangnet: lukt het tekenen niet, dan hoort die weer zichtbaar te zijn.
for(const role of ['app','coach'])test(`${role}: het merk draait als reliëf en houdt zijn naam voor schermlezers`,async({page})=>{
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/${role}/login.html`,{waitUntil:'domcontentloaded'});
 const relief=page.locator('canvas.inlog-merk--relief');
 await expect(relief).toBeVisible();
 await expect(relief).toHaveAttribute('aria-label','MDK Personal Coaching');
 await expect(page.locator('img.inlog-merk')).toBeHidden();
 const doek=await relief.evaluate(canvas=>({breedte:canvas.width,hoogte:canvas.height,vak:canvas.getBoundingClientRect().width}));
 expect(doek.breedte).toBeGreaterThan(70);expect(doek.hoogte).toBeGreaterThan(50);expect(doek.vak).toBeGreaterThan(70);
 // Er moet echt getekend zijn, en het reliëf hoort van kleur te wisselen terwijl het draait.
 const meet=()=>relief.evaluate(canvas=>{
  const beeld=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let gevuld=0,som=0;
  for(let i=0;i<beeld.length;i+=4){if(beeld[i+3]>8){gevuld++;som+=beeld[i]+beeld[i+1]+beeld[i+2];}}
  return {gevuld,gemiddeld:gevuld?som/(gevuld*3):0};
 });
 // Het eerste beeld komt pas na het laden van de vorm: wachten tot er getekend is, dan meten.
 await expect.poll(async()=>(await meet()).gevuld,{message:'het reliëf is getekend'}).toBeGreaterThan(400);
 const eerste=await meet();
 expect(eerste.gemiddeld).toBeGreaterThan(20);
 await page.waitForTimeout(700);
 const tweede=await meet();
 expect(Math.abs(tweede.gevuld-eerste.gevuld)+Math.abs(tweede.gemiddeld-eerste.gemiddeld)).toBeGreaterThan(1);
 expect(errors).toEqual([]);
});

// De andere kant van het merkteken: een klantpagina zonder sessie zegt het inlogscherm waarom.
for(const [adres,reden,tekst] of [['/app/index.html?na=login','sessie','Je code klopte, maar je bleef niet ingelogd'],['/app/index.html#error=access_denied&error_code=otp_expired','link','Deze link uit je mail is al gebruikt of verlopen'],['/app/index.html',null,null]])test(`app: zonder sessie van ${adres} naar het inlogscherm`,async({page})=>{
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}${adres}`,{waitUntil:'domcontentloaded'});
 await page.waitForURL(url=>url.pathname==='/app/login.html');
 expect(new URL(page.url()).search).toBe(reden?`?reden=${reden}`:'');
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 if(tekst)await expect(page.getByRole('alert')).toContainText(tekst);else await expect(page.locator('#melding')).toHaveText('');
});

test('app: reden verdwijnt uit het adres zodra de melding getoond is',async({page})=>{
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html?reden=link`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('alert')).toContainText('Deze link uit je mail is al gebruikt of verlopen');
 expect(new URL(page.url()).search).toBe('');
});

test('app: een opgebruikte link wist een wachtende codestap en toont het e-mailveld',async({page})=>{
 requests=[];
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html`,{waitUntil:'domcontentloaded'});
 await page.getByLabel('E-mailadres',{exact:true}).fill('synthetic@example.test');
 await page.getByRole('button',{name:'Doorgaan'}).click();
 await expect(page.getByLabel('Code uit je mail',{exact:true})).toBeVisible();
 await page.goto(`${origin}/app/login.html?reden=link`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeVisible();
 await expect(page.getByRole('alert')).toContainText('Vraag hierboven een inlogcode aan');
});

// Een tweede aanvraag binnen de minuut geeft enkel bij een bekend adres een weigering. De klant leest dan precies hetzelfde
// als de eerste keer (22/12/2026, nr. 12): een andere melding zou verklappen dat het adres bekend is.
test('app: te snel opnieuw aanvragen na Ander e-mailadres gebruikt de code die al onderweg is, zonder dat te verklappen',async({page})=>{
 requests=[];
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html`,{waitUntil:'domcontentloaded'});
 await page.getByLabel('E-mailadres',{exact:true}).fill('synthetic@example.test');
 await page.getByRole('button',{name:'Doorgaan'}).click();
 await expect(page.getByLabel('Code uit je mail',{exact:true})).toBeVisible();const eerste=await page.locator('#stap-code').innerText();
 await page.getByRole('button',{name:'Ander e-mailadres'}).click();
 await page.route('**/auth/v1/otp',route=>route.fulfill({status:429,contentType:'application/json',body:JSON.stringify({code:'over_email_send_rate_limit',msg:'rate limit'})}));
 await page.getByRole('button',{name:'Doorgaan'}).click();
 await expect(page.getByLabel('Code uit je mail',{exact:true})).toBeVisible();
 await expect(page.locator('#melding')).toHaveText('');expect(await page.locator('#stap-code').innerText()).toBe(eerste);
 await expect(page.locator('#code-tip')).toHaveText('Geen mail na een minuut? Kijk bij ongewenste mail, of laat het je coach weten.');
});

// De knop terug van de code en van het wachtwoord (23/12/2026). Een veeg naar rechts drukt dezelfde knop in: ze draagt data-veeg,
// en ze is uitgeschakeld zolang er iets loopt.
test('app: van de code en van het wachtwoord terug naar je e-mailadres, en het adres staat er nog',async({page})=>{
 requests=[];const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const adres=page.locator('#email'),code=page.locator('#code'),wachtwoord=page.locator('#wachtwoord'),melding=page.locator('#melding'),terug=page.locator('[data-veeg]:visible');
 await page.goto(`${origin}/app/login.html`,{waitUntil:'domcontentloaded'});await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 await expect(terug).toHaveCount(0);
 await adres.fill('synthetic@example.test');await page.getByRole('button',{name:'Inloggen met wachtwoord'}).click();
 await expect(terug).toHaveText('Inloggen met een code');await wachtwoord.fill('half getypt');
 // Terwijl het wachtwoord nagekeken wordt, kan je niet terug. Daarna staat de melding er tot je teruggaat.
 let los;const wacht=new Promise(r=>{los=r;});
 await page.route('**/auth/v1/token**',async route=>{await wacht;await route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'invalid_credentials',msg:'Invalid login credentials'})});});
 await page.locator('#knop-wachtwoord').click();await expect(terug).toBeDisabled();los();
 await expect(melding).toHaveText('E-mailadres of wachtwoord klopt niet.');await expect(terug).toBeEnabled();
 await wachtwoord.fill('half getypt');await terug.click();
 await expect(page.locator('#stap-email')).toBeVisible();await expect(adres).toHaveValue('synthetic@example.test');await expect(adres).toBeFocused();
 await expect(melding).toHaveText('');await expect(page.locator('#inlog-intro')).toBeVisible();await expect(wachtwoord).toHaveValue('');
 // De code. Ook als de app intussen opnieuw startte (dan is het veld leeg), staat het adres er weer.
 await page.getByRole('button',{name:'Doorgaan'}).click();await expect(terug).toHaveText('Ander e-mailadres');await code.fill('123');
 await page.reload();await expect(page.locator('#code-email')).toHaveText('synthetic@example.test');await expect(terug).toBeEnabled();await code.fill('456');
 await terug.click();await expect(adres).toHaveValue('synthetic@example.test');await expect(adres).toBeFocused();await expect(code).toHaveValue('');
 expect(requests).toHaveLength(1);expect(errors).toEqual([]);
});

test('app: de icoontip staat op een iPhone in Safari, niet in de beginscherm-app',async({page})=>{
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}/app/login.html`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 const ios=await page.evaluate(()=>/iPhone/.test(navigator.userAgent));
 if(ios)await expect(page.locator('#icoon-tip')).toHaveText('Staat MDK als icoon op je beginscherm? Open dan het icoon en log daar in.');
 await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{configurable:true,get:()=>true}));
 await page.reload();await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 await expect(page.locator('#icoon-tip')).toBeHidden();
});

// Met geblokkeerde opslag moet ook een gewone klantpagina doorsturen in plaats van te blijven laden.
for(const adres of ['/app/index.html','/coach/index.html'])test(`geblokkeerde opslag op ${adres} stuurt door naar uitleg`,async({page})=>{
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.addInitScript(blokkeerOpslag);
 await page.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await page.goto(`${origin}${adres}`,{waitUntil:'domcontentloaded'});
 await page.waitForURL(url=>url.pathname.endsWith('/login.html'));
 await expect(page.getByRole('alert')).toContainText('Blokkeer alle cookies');
 expect(errors).toEqual([]);
});
