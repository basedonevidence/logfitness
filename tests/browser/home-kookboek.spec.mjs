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
import {createKookboekHandler} from '../../lib/server/kookboek-handler.mjs';

// Startpagina 2026-10-14: compacte kop, feedback boven de kaarten, Kookboek-kaart met doorlogin.
// Het kookboek en zijn Supabase-project worden nagebootst door dezelfde testserver, zodat de hele
// keten (sessie → token → kookboek-cookie-endpoint) over echte HTTP loopt zonder iets echts te raken.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const lees=async req=>{const d=[];for await(const c of req)d.push(c);return Buffer.concat(d).toString('utf8');};
let server,origin,coach,client,kort,metKookboek,zonderKookboek,ingesteld=true;
const gotrueOproepen=[],ontvangen=[],aangemaakt=new Map();
const lange='Sterke week, Sam. Je hebt vier van de vier trainingen gedaan en je gewicht beweegt rustig de goede kant op.\nWat me vooral opvalt: je avonden. Drie keer op rij geen late snack, en dat zie je meteen in je energie de dag erna.\nVolgende week leggen we de lat een tikje hoger op de squat. Niet meer gewicht, wel strakker: zes herhalingen met twee seconden omlaag.\nEn drink overdag wat meer water; je liet twee keer noteren dat je hoofdpijn had rond vier uur.';

async function account(name,role='client'){
 const email=`home-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,...(role!=='client'?{role}:{})}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

test.beforeAll(async()=>{
 coach=await account('Coach','coach');client=await account('Sam');kort=await account('Lies');
 for(const actor of [client,kort])check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',actor.user.id));
 check(await admin.from('feedback').insert({user_id:kort.user.id,log_date:today(),status:'published',author_id:coach.user.id,data:{text:'Goed bezig.',actions:''}}));
 check(await admin.from('feedback').insert([
  {user_id:client.user.id,log_date:today(),status:'published',author_id:coach.user.id,data:{text:lange,actions:'Squat: zes herhalingen, twee seconden omlaag. Daarnaast elke avond om 22 uur het scherm weg en een glas water op het nachtkastje. En noteer zaterdag je gewicht na het ontbijt, niet ervoor, zodat we appels met appels vergelijken.'}},
  {user_id:client.user.id,log_date:'2026-09-01',status:'draft',author_id:coach.user.id,data:{text:'Nog niet gedeeld.',actions:''}},
 ]));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/kookboek/'))return (ingesteld?metKookboek:zonderKookboek)(req,res);
  // Het nagebootste Supabase-project van het kookboek (admin-API).
  if(url.pathname==='/nep-supabase/auth/v1/admin/generate_link'&&req.method==='POST'){
   const body=JSON.parse(await lees(req));gotrueOproepen.push({pad:'generate_link',body,apikey:req.headers.apikey});
   // Zoals de echte GoTrue: een onbekend adres krijgt geen 404 maar een vers account met een inschrijftoken.
   if(!aangemaakt.has(body.email)){aangemaakt.set(body.email,`signup-${aangemaakt.size+1}`);res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({id:'kb-signup',email:body.email,hashed_token:'hash-signup',verification_type:'signup'}));}
   res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({hashed_token:`hash-${aangemaakt.get(body.email)}`,verification_type:'magiclink'}));
  }
  if(url.pathname==='/nep-supabase/auth/v1/admin/users'&&req.method==='POST'){
   const body=JSON.parse(await lees(req));gotrueOproepen.push({pad:'users',body});
   if(aangemaakt.has(body.email)){res.writeHead(422,{'Content-Type':'application/json'});return res.end(JSON.stringify({code:422,error_code:'email_exists',msg:'A user with this email address has already been registered'}));}
   aangemaakt.set(body.email,String(aangemaakt.size+1));
   res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({id:`kb-${aangemaakt.size}`,email:body.email}));
  }
  // Het nagebootste kookboek: wisselt de token in en stuurt door naar zijn startpagina.
  if(url.pathname==='/nep-kookboek/api/auth'){ontvangen.push({op:url.searchParams.get('op'),token:url.searchParams.get('token_hash'),next:url.searchParams.get('next')});res.writeHead(303,{Location:'/nep-kookboek/'});return res.end();}
  if(url.pathname==='/nep-kookboek/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><html lang="nl"><head><title>Kookboek</title></head><body><h1>Kookboek open</h1></body></html>');}
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 const deps={serverClient:admin,userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})};
 metKookboek=createKookboekHandler({...deps,kookboek:{url:`${origin}/nep-kookboek`,supabaseUrl:`${origin}/nep-supabase`,serviceKey:'nep-sleutel'}});
 zonderKookboek=createKookboekHandler({...deps,kookboek:null});
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('de startpagina toont het welkom, een brede knop met het logo van Skool en tegels met een groot pictogram, het woord en de ondertitel eronder',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 // Geen ondertitel, geen slogan en geen streepje boven de knoppen; het blok "Van je coach" staat op Progressie.
 await expect(page.locator('.home-heading .stil')).toHaveCount(0);
 await expect(page.locator('.home-heading .eyebrow')).toHaveCount(0);
 expect(await page.locator('body').innerText()).not.toContain('Jij bepaalt het tempo');
 await expect(page.locator('.home-coach')).toHaveCount(0);
 expect(await page.locator('main').innerText()).not.toContain('Sterke week, Sam.');
 // De opstelling van 18/11/2026: bovenaan Skool over de hele breedte, met het logo van Skool en de ondertitel.
 const skool=page.locator('.home-breed--skool');
 await expect(skool).toHaveAttribute('href','https://www.skool.com/meer-dan-krachttraining-6412/about');
 await expect(skool).toHaveAttribute('target','_blank');await expect(skool).toHaveAttribute('aria-label','Skool community');
 await expect(skool.locator('svg.home-skool-logo path')).toHaveCount(5);
 expect(await skool.locator('svg.home-skool-logo path').evaluateAll(n=>n.map(x=>x.getAttribute('fill')))).toEqual(['#263397','#D3513E','#E0B467','#6BB7EE','#C45946']);
 await expect(skool.locator('small')).toHaveText('Jouw tribe & coachingomgeving');
 // Daaronder de tegels: het pictogram, het woord en de ondertitel. Sinds 19/11/2026 heeft elke klant er vier, ook
 // wie geen Kompas-lid is: Jouw MDK’tje is de vierde. Voor deze klant in begeleiding belooft de ondertitel niets
 // over aanpassen. Het Kookboek staat niet meer op het beginscherm (het is een knop bij Voeding).
 const tegels=page.locator('.home-tegel');
 await expect(tegels).toHaveCount(4);
 await expect(tegels.locator('strong')).toHaveText(['Workouts','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(tegels.locator('small')).toHaveText(['Jouw trainingsprogramma’s','Jouw dagelijkse check-in','Jouw voeding, doelen & maaltijden','Stel je vraag over voeding of training']);
 expect(await tegels.evaluateAll(n=>n.map(a=>a.getAttribute('href')))).toEqual(['/app/programma.html','/app/daglog.html','/app/voeding.html','/app/vraag.html']);
 await expect(page.locator('.home-card')).toHaveCount(5);await expect(page.locator('.home-tegel--breed')).toHaveCount(0);
 await expect(page.locator('main a[href="/app/kookboek.html"]')).toHaveCount(0);
 await expect(page.locator('.home-arrow')).toHaveCount(0);await expect(page.locator('.home-vink')).toHaveCount(0);await expect(page.locator('.home-tegel--mdktje .mdktje')).toHaveCount(1);
 await expect(page.locator('main')).not.toContainText('Kompas');
 await page.screenshot({path:'.local/ui-proof/home-kookboek-telefoon.png'});
 // Als beginscherm-app op een iPhone 13/14/15 (390 x 844) moet alles in één scherm passen. De statusbalk (59 px)
 // is hier niet na te bootsen; daarom is het venster 59 px lager (785).
 await page.setViewportSize({width:390,height:785});
 // De tegels komen met een korte beweging in beeld: eerst die afwachten, dan pas meten.
 await page.waitForTimeout(500);
 const menu=await page.locator('.mdk-navigation').boundingBox();
 const vakken=await tegels.evaluateAll(n=>n.map(x=>{const r=x.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),b:Math.round(r.width),h:Math.round(r.height)};}));
 const beschrijving=JSON.stringify(vakken);
 // Workouts en Dagboek naast elkaar, even groot en ongeveer vierkant; Voeding en Jouw MDK’tje eronder, in dezelfde
 // twee kolommen en even groot.
 expect(vakken[0].y,beschrijving).toBe(vakken[1].y);expect(vakken[1].x,beschrijving).toBeGreaterThan(vakken[0].x+vakken[0].b);
 expect(Math.abs(vakken[0].b-vakken[1].b),beschrijving).toBeLessThanOrEqual(1);expect(Math.abs(vakken[0].h-vakken[1].h),beschrijving).toBeLessThanOrEqual(1);
 expect(vakken[0].h,beschrijving).toBeGreaterThanOrEqual(132);expect(vakken[0].h,beschrijving).toBeLessThanOrEqual(vakken[0].b+12);
 expect(vakken[2].y,beschrijving).toBeGreaterThanOrEqual(vakken[0].y+vakken[0].h);expect(vakken[2].x,beschrijving).toBe(vakken[0].x);expect(vakken[3].y,beschrijving).toBe(vakken[2].y);expect(vakken[3].x,beschrijving).toBe(vakken[1].x);
 for(const vak of vakken.slice(2)){expect(Math.abs(vak.b-vakken[0].b),beschrijving).toBeLessThanOrEqual(1);expect(Math.abs(vak.h-vakken[0].h),beschrijving).toBeLessThanOrEqual(1);}
 // Skool staat erboven, over de volle breedte, met het logo leesbaar groot.
 const sk=await skool.boundingBox(),logo=await skool.locator('svg.home-skool-logo').boundingBox();
 expect(sk.y+sk.height).toBeLessThanOrEqual(vakken[0].y);expect(Math.round(sk.width)).toBeGreaterThanOrEqual(vakken[0].b*2);expect(sk.height).toBeGreaterThanOrEqual(44);
 expect(logo.height).toBeGreaterThanOrEqual(22);expect(Math.abs(logo.width/logo.height-2783/905),'het logo is niet vervormd').toBeLessThan(0.03);
 // Het pictogram is het grootste deel van de tegel; het woord staat eronder en de ondertitel daaronder, binnen de tegel.
 const delen=await tegels.first().evaluate(a=>{const r=x=>a.querySelector(x).getBoundingClientRect(),t=a.getBoundingClientRect(),i=r('.home-icoon'),w=r('strong'),k=r('small');return {icoon:Math.round(i.height),woord:Math.round(w.height),icoonOnder:i.bottom,woordBoven:w.top,woordOnder:w.bottom,kleinBoven:k.top,binnen:k.bottom<=t.bottom&&k.left>=t.left&&k.right<=t.right&&i.top>=t.top};});
 expect(delen.icoon,JSON.stringify(delen)).toBeGreaterThanOrEqual(64);expect(delen.icoon).toBeGreaterThan(delen.woord*2.5);
 expect(delen.woordBoven).toBeGreaterThanOrEqual(delen.icoonOnder);expect(delen.kleinBoven).toBeGreaterThanOrEqual(delen.woordOnder-2);expect(delen.binnen).toBe(true);
 expect(await tegels.locator('.home-icoon-svg').count()).toBe(3);
 // Alles boven het menu van de app, en de pagina scrolt niet.
 const laatste=vakken.at(-1);
 expect(laatste.y+laatste.h,`${beschrijving}; menu begint op ${Math.round(menu.y)}`).toBeLessThanOrEqual(menu.y-12);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1),'het beginscherm scrolt niet').toBe(true);
 await expect(page.locator('.home-footer')).toBeHidden();
 await page.screenshot({path:'.local/ui-proof/home-kookboek-iphone-lang.png'});
 await expect(page.locator('.home-secondary')).toHaveCount(0);
 await noOverflow(page);
 // Een kleiner zichtbaar vlak (Safari) en een smal toestel: geen zijdelingse overloop, de ondertitels blijven binnen hun tegel.
 await page.setViewportSize({width:390,height:664});await noOverflow(page);
 await page.setViewportSize({width:320,height:720});await noOverflow(page);await page.waitForTimeout(300);
 expect(await tegels.evaluateAll(n=>n.every(a=>{const t=a.getBoundingClientRect(),k=a.querySelector('small').getBoundingClientRect();return k.bottom<=t.bottom+1&&k.right<=t.right+1;}))).toBe(true);
 await page.screenshot({path:'.local/ui-proof/home-tegels-320.png'});
 expect(fouten).toEqual([]);
});

// Sneller laden (19/11/2026): de configuratie één keer en vroeg, alle vaste scripts van de pagina vooraf aangekondigd,
// en het profiel tegelijk met de bevestiging van de aanmelding in plaats van erna.
test('sneller laden: één verzoek voor de configuratie, de scripts in één keer aangekondigd, en het profiel wacht niet op de bevestiging',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 const gevraagd=[],klaar=new Map();
 page.on('request',r=>gevraagd.push({url:r.url(),op:Date.now()}));page.on('requestfinished',r=>{if(!klaar.has(r.url()))klaar.set(r.url(),Date.now());});
 // De bevestiging van de aanmelding duurt hier kunstmatig lang, zodat te zien is wat er intussen al vertrekt.
 await page.route('**/auth/v1/user',async route=>{await new Promise(r=>setTimeout(r,400));await route.continue();});
 await login(page,client);await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');await expect(page.locator('.home-tegel--workouts')).toBeVisible();
 await page.waitForLoadState('networkidle');
 const pad=u=>{const x=new URL(u);return x.pathname+x.search;};
 // De configuratie: één verzoek voor de hele pagina (voordien twee na elkaar).
 expect(gevraagd.filter(v=>new URL(v.url).pathname==='/runtime-config.json')).toHaveLength(1);
 expect(await page.evaluate(async()=>typeof (await window.__mdkConfig)?.supabaseUrl)).toBe('string');
 expect(await page.locator('link[rel="preconnect"]').evaluateAll(n=>n.map(l=>[l.href.replace(/\/$/,''),l.crossOrigin]))).toEqual([[settings.url.replace(/\/$/,''),'anonymous']]);
 // De scripts: alles wat aangekondigd is, wordt ook echt opgehaald, en bijna alles wat opgehaald wordt, was aangekondigd.
 const aangekondigd=await page.locator('link[rel="modulepreload"]').evaluateAll(n=>n.map(l=>l.getAttribute('href')));
 expect(aangekondigd.length).toBeGreaterThan(20);
 const scripts=[...new Set(gevraagd.filter(v=>v.url.startsWith(origin)&&/\.m?js(\?|$)/.test(v.url)).map(v=>pad(v.url)))];
 for(const script of aangekondigd)expect(scripts,script).toContain(script);
 const opVraag=scripts.filter(script=>!aangekondigd.includes(script)&&script!=='/sw.js');
 // Alleen wat de schil op vraag laadt, komt later: het draaiende merk, de taalknop en wat daarbij hoort, en sinds
 // 26/11/2026 het keuzevenster voor de AI-functies met de twee bestanden waarmee het de keuze van de klant leest.
 // Sinds 08/12/2026 ook de balk zonder verbinding (offline-balk.js).
 expect(opVraag.length,opVraag.join(' ')).toBeLessThanOrEqual(10);
 for(const script of opVraag)expect(script).toMatch(/^\/assets\/(ui\/|features\/client\/(consent-model|ai-toestemming)\.js$)/);
 // De databank: het profiel is al gevraagd terwijl de bevestiging nog loopt, en de gegevens komen daarna.
 const bevestiging=gevraagd.find(v=>v.url.includes('/auth/v1/user')),profiel=gevraagd.find(v=>v.url.includes('/rest/v1/profiles'));
 expect(bevestiging).toBeTruthy();expect(profiel).toBeTruthy();
 expect(klaar.get(bevestiging.url)-profiel.op).toBeGreaterThan(200);
 expect(gevraagd.filter(v=>v.url.includes('/auth/v1/user'))).toHaveLength(1);expect(gevraagd.filter(v=>v.url.includes('/rest/v1/profiles'))).toHaveLength(1);
 const eersteGegevens=gevraagd.find(v=>/\/rest\/v1\/(daily_logs|workout_logs|nutrition_logs|programs|targets)/.test(v.url));
 expect(eersteGegevens.op).toBeGreaterThanOrEqual(klaar.get(bevestiging.url));
 expect(fouten).toEqual([]);
});

test('onder het woord staat de stand van vandaag, en een vinkje zegt wat al gedaan is',async({page})=>{
 const lid=await account('Tess');
 check(await admin.from('targets').insert({user_id:lid.user.id,set_by:coach.user.id,valid_from:today(),data:{target_kcal:2150}}));
 check(await admin.from('programs').insert({user_id:lid.user.id,data:{program_id:randomUUID(),program_name:'Schema van de coach',description:'',status:'actief',start_date:'2026-09-10',end_date:'',weeks_total:6,workouts_per_week:2,workouts:[{workout_id:'w1',workout_name:'Full Body A',workout_focus:'',duration_min:45,rpe_range:'7',exercises:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:3,reps_target:'8',weight_target_kg:60,rest_seconds:90,rpe_target:7,notes:''}]}]}}));
 check(await admin.from('daily_logs').insert({user_id:lid.user.id,log_date:today(),data:{type:'daglog',datum:today(),gewicht:'80',energie:'7'}}));
 check(await admin.from('nutrition_logs').insert({user_id:lid.user.id,log_date:today(),request_id:randomUUID(),data:{name:'Lunch',maaltijd:'lunch',items:[{name:'Testportie',grams:300,kcal:920,eiwit:60,kh:90,vet:30}]}}));
 await login(page,lid);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Tess');
 // Workouts: de volgende workout van het schema (zo noemde de coach hem), nog niet gedaan.
 const workouts=page.locator('.home-tegel--workouts');
 await expect(workouts.locator('small')).toHaveText('Full Body A');await expect(workouts.locator('.home-vink')).toHaveCount(0);
 // De tegel gaat naar de programma's, niet rechtstreeks naar de workout (vraag van Maxime, 19/11/2026).
 await expect(workouts).toHaveAttribute('href','/app/programma.html');
 // Dagboek: vandaag ingevuld, met een vinkje in de hoek.
 const dagboek=page.locator('.home-tegel--dagboek');
 await expect(dagboek.locator('small')).toHaveText('Vandaag ingevuld');await expect(dagboek.locator('.home-vink')).toHaveText('✓');await expect(dagboek).toHaveClass(/home-card--klaar/);
 // Voeding: wat er vandaag al gegeten is tegenover het doel.
 await expect(page.locator('.home-tegel--voeding small')).toHaveText('920 van 2.150 kcal');
 // Ook wie geen Kompas-lid is, heeft vier tegels (19/11/2026); het Kookboek staat bij Voeding.
 await expect(page.locator('.home-tegel')).toHaveCount(4);await expect(page.locator('.home-tegel--breed')).toHaveCount(0);
 await expect(page.locator('.home-tegel--mdktje small')).toHaveText('Stel je vraag over voeding of training');
 await page.waitForTimeout(500);
 // De regel staat onder het woord, past op één regel binnen de tegel, en het pictogram blijft het grootste deel.
 const maten=await dagboek.evaluate(a=>{const r=x=>a.querySelector(x).getBoundingClientRect(),t=a.getBoundingClientRect(),i=r('.home-icoon'),w=r('strong'),k=r('small'),v=r('.home-vink');return {icoon:i.height,woordBoven:w.top,icoonOnder:i.bottom,kleinBoven:k.top,woordOnder:w.bottom,kleinBinnen:k.left>=t.left&&k.right<=t.right&&k.bottom<=t.bottom,vinkBinnen:v.right<=t.right&&v.top>=t.top,woord:w.height};});
 expect(maten.woordBoven,JSON.stringify(maten)).toBeGreaterThanOrEqual(maten.icoonOnder);expect(maten.kleinBoven).toBeGreaterThanOrEqual(maten.woordOnder-6);
 expect(maten.kleinBinnen).toBe(true);expect(maten.vinkBinnen).toBe(true);expect(maten.icoon).toBeGreaterThan(maten.woord*2.5);
 await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/home-tegels-stand.png'});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
});

test('Progressie toont bovenaan de laatste feedback van de coach, afgekapt met Lees verder',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);await page.goto(`${origin}/app/progressie.html`);
 const kaart=page.locator('.home-coach');
 await expect(kaart).toContainText('Van je coach');
 await expect(kaart).toContainText('Sterke week, Sam.');
 await expect(kaart).toContainText('Jouw volgende stap');
 await expect(kaart).not.toContainText('Nog niet gedeeld.');
 // Het blok staat boven de cijfers van de pagina, binnen het eerste scherm.
 const box=await kaart.boundingBox(),cijfers=await page.locator('.progress-summary').boundingBox();
 expect(box.y+box.height).toBeLessThanOrEqual(cijfers.y);
 expect(box.y+box.height).toBeLessThan(page.viewportSize().height);
 // Lange tekst is afgekapt en vouwt open op vraag.
 const tekst=kaart.locator('.home-coach-tekst'),meer=kaart.getByRole('button',{name:'Lees verder'});
 await expect(meer).toBeVisible();
 // Afgerond: WebKit meet deze hoogte soms als 43,99998.
 expect(Math.round((await kaart.locator('.home-coach-kop .action-link').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 await expect(kaart.locator('.home-coach-kop .action-link')).toHaveAttribute('href','/app/feedback.html');
 const actie=kaart.locator('.coach-action');
 expect(await actie.evaluate(n=>n.scrollHeight>n.clientHeight+2)).toBe(true);
 await page.screenshot({path:'.local/ui-proof/progressie-van-je-coach.png'});
 const dicht=(await tekst.boundingBox()).height;
 await meer.click();
 await expect(kaart.getByRole('button',{name:'Minder'})).toHaveAttribute('aria-expanded','true');
 expect((await tekst.boundingBox()).height).toBeGreaterThan(dicht*1.8);
 await expect(kaart).toContainText('hoofdpijn had rond vier uur');
 expect(await actie.evaluate(n=>n.scrollHeight<=n.clientHeight+2)).toBe(true);
 await expect(kaart).toContainText('appels met appels');
 await noOverflow(page);
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('korte feedback staat volledig op Progressie; zonder feedback is er geen blok',async({browser})=>{
 const open=async actor=>{const context=await browser.newContext({viewport:{width:390,height:785},serviceWorkers:'block'}),page=await context.newPage();await login(page,actor);await page.goto(`${origin}/app/progressie.html`);await expect(page.locator('.progress-summary')).toBeVisible();return {context,page};};
 const lies=await open(kort);
 await expect(lies.page.locator('.home-coach')).toContainText('Goed bezig.');
 await expect(lies.page.locator('.home-coach').getByRole('button',{name:'Lees verder'})).toBeHidden();
 await lies.context.close();
 const zonder=await open(await account('Noa'));
 await expect(zonder.page.locator('.home-coach')).toHaveCount(0);
 await zonder.context.close();
});

test('de Kookboek-knop bij Voeding logt de klant automatisch in het kookboek in, met een eenmalige token',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);await page.goto(`${origin}/app/`);
 // Sinds 18/11/2026 is het Kookboek een knop op de voedingspagina; sinds 19/11 staat hij bovenaan, boven de
 // dagtotalen, in de stijl van de kaft van het kookboek: het merkje MDK, de titel en een gele knop.
 await page.setViewportSize({width:390,height:785});
 await page.goto(`${origin}/app/voeding.html`);
 const kookboekKnop=page.locator('#naar-kookboek');await expect(kookboekKnop).toHaveAttribute('href','/app/kookboek.html');
 await expect(kookboekKnop.locator('.kookboek-knop-tag')).toHaveText('MDK');await expect(kookboekKnop.locator('.kookboek-knop-titel')).toHaveText('Makkelijk doelgericht koken');
 await expect(kookboekKnop.locator('.kookboek-knop-ga')).toHaveText('Kookboek');
 const knopVak=await kookboekKnop.boundingBox(),totalenVak=await page.locator('#totalen').boundingBox();
 expect(knopVak.height).toBeGreaterThanOrEqual(44);expect(knopVak.y+knopVak.height).toBeLessThanOrEqual(totalenVak.y);
 expect(knopVak.y).toBeLessThan(330);
 expect(await kookboekKnop.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el.querySelector('.kookboek-knop-ga')).backgroundColor,getComputedStyle(el.querySelector('.kookboek-knop-titel')).fontFamily.includes('MDK Display')])).toEqual(['rgb(20, 20, 20)','rgb(255, 206, 46)',true]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 await page.setViewportSize({width:320,height:700});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 await page.setViewportSize({width:390,height:785});
 // Eerst de voedingspagina laten uitladen: wie wegklikt terwijl ze nog laadt, breekt haar verzoeken af.
 await kookboekKnop.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/voeding-kookboek-knop.png'});
 await page.waitForLoadState('networkidle');
 await kookboekKnop.scrollIntoViewIfNeeded();await page.screenshot({path:'.local/ui-proof/voeding-kookboek-knop.png'});
 await kookboekKnop.click();
 await expect(page).toHaveURL(/\/nep-kookboek\/$/,{timeout:20000});
 await expect(page.locator('h1')).toHaveText('Kookboek open');
 // Het adres kwam uit de sessie; het account is eerst zonder mail aangemaakt, met voornaam, en pas dan kwam de token.
 expect(gotrueOproepen.map(x=>x.pad)).toEqual(['users','generate_link']);
 expect(gotrueOproepen[0].body).toEqual({email:client.email.toLowerCase(),email_confirm:true,user_metadata:{voornaam:'Sam',bron:'loggen2'}});
 expect(gotrueOproepen[1].body).toEqual({type:'magiclink',email:client.email.toLowerCase()});
 expect(gotrueOproepen[1].apikey).toBe('nep-sleutel');
 expect(ontvangen).toEqual([{op:'handoff',token:'hash-1',next:'/'}]);
 // Terug vanuit het kookboek komt op de pagina waar de knop staat (Voeding), niet opnieuw op de brug.
 await page.goBack();
 await expect(page).toHaveURL(/\/app\/voeding\.html$/);
 await expect(page.locator('#naar-kookboek')).toBeVisible();
 // Een tweede keer: het account bestaat al (422), dus alleen een nieuwe token. Ook hier eerst de voedingspagina laten
 // uitladen; opnieuw laden of wegklikken terwijl ze nog bezig is, breekt haar verzoeken af.
 await page.waitForLoadState('networkidle');
 await page.locator('#naar-kookboek').click();
 await expect(page).toHaveURL(/\/nep-kookboek\/$/,{timeout:20000});
 expect(gotrueOproepen.slice(2).map(x=>x.pad)).toEqual(['users','generate_link']);
 expect(ontvangen.length).toBe(2);
 expect(fouten).toEqual([]);
});

test('zonder doorlogin-instellingen blijft de gewone weg open: het inlogscherm van het kookboek',async({page})=>{
 ingesteld=false;
 try{
  const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
  await login(page,client);await page.goto(`${origin}/app/kookboek.html`);
  await expect(page.locator('.kookboek-brug h1')).toHaveText('Het kookboek staat klaar, de doorlogin nog niet.');
  await expect(page.locator('#kookboek-stand')).toHaveText('');
  await expect(page.locator('.kookboek-uitleg')).toContainText('Probeer het straks opnieuw');
  await expect(page.locator('#kookboek-open')).toHaveAttribute('href','https://kookboek.meerdankrachttraining.com/login.html');
  await expect(page.getByRole('link',{name:'Terug naar vandaag'})).toHaveAttribute('href','/app/');
  expect(await page.locator('.kookboek-acties a').evaluateAll(n=>n.every(a=>a.getBoundingClientRect().height>=44))).toBe(true);
  await page.setViewportSize({width:320,height:720});await noOverflow(page);
  await page.screenshot({path:'.local/ui-proof/kookboek-brug-terugval.png',fullPage:true});
  expect(fouten).toEqual([]);
 }finally{ingesteld=true;}
});
