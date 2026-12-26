import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {geefAiToestemming} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';

// De juiste lichaamsfiguur (man of vrouw) na een workout en op Progressie (19/11/2026). Vraag van Maxime: "als een
// klant man of vrouw is en ze completen hun workout dat de juiste figuur te zien is voor man of vrouw". De regel:
// de eigen keuze bij het account, anders het geslacht van "Over jou", anders een oude keuze op het toestel, anders
// man (assets/features/client/lichaam-model.js).
// Sinds 22/12/2026 (werklijst nr. 16) staat de spierkaart van Progressie op haar eigen pagina, achter Kracht.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const SESSIE_SLEUTEL=`mdk-v2-${new URL(settings.url).host}-auth`,LICHAAM_SLEUTEL='mdk2-spierkaart-lichaam',WACHT_SLEUTEL='mdk2-spierkaart-lichaam-wacht';
const OMTREK=Object.fromEntries(['man','vrouw'].map(model=>[model,JSON.parse(readFileSync(`data/spierkaart/${model}.json`,'utf8')).kanten.voor.omtrek]));
const eerder=new Date(Date.now()-3*864e5).toISOString().slice(0,10);
// De keuze Man of Vrouw staat er onder de figuur; de knoppen horen bij de pagina en niet bij de figuur zelf.
const SPIEREN='/app/progressie.html?deel=kracht&toon=spieren';
let server,origin;

async function sessieVan(email){
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 return check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session;
}
// Een klant met een schema van één krachtoefening en (tenzij `eerdere` uit staat) één eerdere, lichtere training:
// de training van vandaag is dan een record (met confetti), en Progressie heeft een spierkaart. Met `geslacht`
// vulde hij "Over jou" in.
async function account(naam,{geslacht=null,eerdere=true}={}){
 const email=`figuur-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:naam}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:naam}).eq('id',user.id));await geefAiToestemming(admin,user.id);
 const program={program_id:`figuur-${randomUUID()}`,program_name:'Schema',description:'',status:'actief',source:'coach',workouts:[{workout_id:'w1',workout_name:'Bovenlichaam',workout_focus:'',duration_min:30,rpe_range:'7',exercises:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:1,reps_target:'8',weight_target_kg:20,notes:''}]}]};
 check(await admin.from('programs').insert({user_id:user.id,data:program}));
 if(eerdere)check(await admin.from('workout_logs').insert({user_id:user.id,log_date:eerder,request_id:randomUUID(),data:{datum:eerder,program_id:program.program_id,workout_id:'w1',workout_name:'Bovenlichaam',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:8,weight_kg:15,rpe:7}]}}));
 if(geslacht)check(await admin.from('klant_kenmerken').insert({user_id:user.id,geslacht}));
 return {user,email,workoutUrl:`/app/workout.html?program=${program.program_id}&workout=w1`};
}
// Aanmelden op een schoon toestel: de sessie komt één keer in de opslag en leeft daarna haar eigen leven (de app
// werkt ze zelf bij na een keuze). `extra`: wat er verder al op dit toestel stond.
async function meldAan(page,actor,extra={}){
 const sessie=await sessieVan(actor.email);
 await page.goto(`${origin}/assets/stijl.css`);
 await page.evaluate(({sleutel,sessie,extra})=>{localStorage.clear();sessionStorage.clear();localStorage.setItem(sleutel,JSON.stringify(sessie));for(const [k,v] of Object.entries(extra))localStorage.setItem(k,v);},{sleutel:SESSIE_SLEUTEL,sessie,extra});
}
const opslag=(page,sleutel)=>page.evaluate(k=>localStorage.getItem(k),sleutel);
const bijAccount=async actor=>check(await admin.auth.admin.getUserById(actor.user.id)).user.user_metadata?.lichaam??null;
const overJou=async actor=>check(await admin.from('klant_kenmerken').select('geslacht').eq('user_id',actor.user.id).maybeSingle())?.geslacht??null;
// Welk lichaam een figuur toont: de omtrek van de voorkant is die van de tekening van de man of van de vrouw.
const figuur=async bereik=>{const d=await bereik.locator('.spierkaart-svg .spier-omtrek').first().getAttribute('d');return d===OMTREK.vrouw?'vrouw':d===OMTREK.man?'man':'onbekend';};
const ingedrukt=bereik=>bereik.locator('[data-lichaam]').evaluateAll(knoppen=>Object.fromEntries(knoppen.map(k=>[k.dataset.lichaam,k.getAttribute('aria-pressed')])));
async function rondAf(page,actor){
 await page.goto(origin+actor.workoutUrl);
 await page.locator('[data-exercise-index="0"]').click();
 await page.getByLabel('Set 1 herhalingen',{exact:true}).fill('8');await page.getByLabel('Set 1 gewicht in kilogram',{exact:true}).fill('20');
 await page.getByRole('button',{name:'Terug naar het overzicht',exact:true}).click();
 await expect(page.locator('#knop-afronden')).toHaveText('Training afronden (1 set)');
 await page.locator('#knop-afronden').click();
 const blad=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(blad).toBeVisible({timeout:15000});
 await opgekomen(blad);
 return blad;
}
const noOverflow=async page=>{
 const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
 expect(info.scrollWidth<=info.width+1,`zijdelingse overloop op ${info.width}px: ${info.scrollWidth}`).toBe(true);
};
// Het blad schuift van onderen in beeld: meten kan pas als het stilstaat.
const opgekomen=blad=>expect.poll(()=>blad.evaluate(el=>Math.round(el.getBoundingClientRect().bottom-innerHeight)),{timeout:5000}).toBeLessThanOrEqual(0);
// Het blad past op één scherm: het valt binnen het venster, niets steekt eruit en er valt niets te schuiven.
const pastOpScherm=async(page,blad)=>{
 const maat=await blad.evaluate(el=>{const r=el.getBoundingClientRect();return {boven:r.top,onder:r.bottom,hoogte:innerHeight,inhoud:el.scrollHeight,zicht:el.clientHeight,breder:[...el.querySelectorAll('*')].filter(k=>k.getClientRects().length&&k.getBoundingClientRect().right>r.right+1).length,knop:el.querySelector('#klaar-knop').getBoundingClientRect().bottom};});
 expect(maat.boven,`bovenkant ${JSON.stringify(maat)}`).toBeGreaterThanOrEqual(0);expect(maat.onder).toBeLessThanOrEqual(maat.hoogte+1);
 expect(maat.inhoud,`schuiven nodig ${JSON.stringify(maat)}`).toBeLessThanOrEqual(maat.zicht+1);
 expect(maat.knop).toBeLessThanOrEqual(maat.hoogte);expect(maat.breder).toBe(0);
 await noOverflow(page);
 return maat;
};
// Met een record erbij was het blad al hoger dan een iPhone 13 (het schuift dan binnen het blad). De keuze mag het
// niet hoger maken dan het zonder de keuze was: de figuur is precies zoveel lager. Het blad blijft binnen het scherm.
// Sinds 1/12/2026 staat de knop Klaar vast onderaan het blad: ze staat in beeld, ook als het blad schuift.
const nietHogerDanVoorheen=async(page,blad)=>{
 const maat=await blad.evaluate(el=>{
  const r=el.getBoundingClientRect(),nu=el.scrollHeight,knop=el.querySelector('#klaar-knop').getBoundingClientRect(),stijl=document.createElement('style');
  stijl.textContent='.modal.klaar-blad .klaar-lichaam{display:none!important}.modal.klaar-blad .spierkaart-svg{max-height:36vh!important}';
  document.head.appendChild(stijl);const voorheen=el.scrollHeight;stijl.remove();
  return {nu,voorheen,boven:r.top,onder:r.bottom,hoogte:innerHeight,knopBoven:knop.top,knopOnder:knop.bottom,breder:[...el.querySelectorAll('*')].filter(k=>k.getClientRects().length&&k.getBoundingClientRect().right>r.right+1).length};
 });
 expect(maat.nu,JSON.stringify(maat)).toBeLessThanOrEqual(maat.voorheen+1);
 expect(maat.boven).toBeGreaterThanOrEqual(0);expect(maat.onder).toBeLessThanOrEqual(maat.hoogte+1);expect(maat.breder).toBe(0);
 expect(maat.knopBoven,`de knop Klaar staat in beeld ${JSON.stringify(maat)}`).toBeGreaterThanOrEqual(maat.boven);
 expect(maat.knopOnder,`de knop Klaar staat in beeld ${JSON.stringify(maat)}`).toBeLessThanOrEqual(Math.min(maat.onder,maat.hoogte)+1);
 await noOverflow(page);
};
const keuzeHoogtes=bereik=>bereik.locator('[data-lichaam]').evaluateAll(knoppen=>knoppen.map(k=>Math.round(k.getBoundingClientRect().height)));
const beeld=async(page,naam)=>{await page.waitForTimeout(900);await page.screenshot({path:`.local/ui-proof/${naam}.png`});};

test.beforeAll(async()=>{
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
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
 for(const user of users)for(const tabel of ['workout_logs','programs','klant_kenmerken'])await admin.from(tabel).delete().eq('user_id',user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('een klant die bij Over jou "vrouw" invulde, ziet na een workout de vrouwenfiguur zonder ooit iets gekozen te hebben',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const lotte=await account('Lotte',{geslacht:'vrouw'});
 await meldAan(page,lotte);
 // De figuur van de vrouw wordt al bij het laden van de workoutpagina opgehaald, niet pas bij het afronden.
 const vooraf=page.waitForResponse(antwoord=>antwoord.url().endsWith('/data/spierkaart/vrouw.json'));
 const blad=await Promise.all([rondAf(page,lotte),vooraf]).then(([b])=>b);
 expect(await figuur(blad)).toBe('vrouw');
 expect(await ingedrukt(blad)).toEqual({man:'false',vrouw:'true'});
 await expect(blad.locator('.klaar-lichaam')).toHaveAttribute('aria-label','Lichaam');
 await expect(blad.locator('[data-lichaam]')).toHaveText(['Man','Vrouw']);
 // De rest van het blad staat er zoals voorheen: het record met confetti, de spieren, de knop.
 await expect(blad.locator('#klaar-titel')).toHaveText('Bovenlichaam');
 await expect(blad.locator('.klaar-records-kop')).toHaveText('Nieuw record');
 expect(await blad.locator('.klaar-confetti i').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-confetti');
 await expect(blad.locator('.klaar-spier').first()).toHaveText('Borst');
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 1 set.');
 await nietHogerDanVoorheen(page,blad);
 await beeld(page,'figuur-blad-vrouw-over-jou');
 // Er is niets gekozen en niets bewaard: het lichaam komt alleen uit "Over jou".
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBeNull();expect(await opslag(page,WACHT_SLEUTEL)).toBeNull();
 expect(await bijAccount(lotte)).toBeNull();expect(await overJou(lotte)).toBe('vrouw');
 await blad.getByRole('button',{name:'Klaar',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 // Progressie toont hetzelfde lichaam.
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('vrouw');expect(await ingedrukt(page.locator('#content'))).toEqual({man:'false',vrouw:'true'});
 expect(fouten).toEqual([]);
});

test('een klant zonder gegevens ziet de man, wisselt op het blad naar Vrouw, en die keuze geldt op Progressie en na opnieuw aanmelden',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Sam vulde niets in, koos nooit iets en logt zijn eerste workout (geen record: het blad zoals het op één scherm past).
 const sam=await account('Sam',{eerdere:false});
 await meldAan(page,sam);
 const blad=await rondAf(page,sam);
 const telefoon=page.viewportSize();
 expect(await figuur(blad)).toBe('man');expect(await ingedrukt(blad)).toEqual({man:'true',vrouw:'false'});
 // Eén scherm op een iPhone 13 en op 320 px, knoppen minstens 44 px hoog.
 await pastOpScherm(page,blad);
 for(const hoogte of await keuzeHoogtes(blad))expect(hoogte).toBeGreaterThanOrEqual(44);
 expect(Math.round((await blad.locator('#klaar-knop').boundingBox()).height)).toBeGreaterThanOrEqual(44);
 const top=async kiezer=>(await blad.locator(kiezer).first().boundingBox()).y;
 expect(await top('.spierkaart')).toBeLessThan(await top('.klaar-lichaam'));expect(await top('.klaar-lichaam')).toBeLessThan(await top('.klaar-rijen'));
 await beeld(page,'figuur-blad-man');
 await page.setViewportSize({width:320,height:720});await pastOpScherm(page,blad);for(const hoogte of await keuzeHoogtes(blad))expect(hoogte).toBeGreaterThanOrEqual(44);
 await beeld(page,'figuur-blad-man-320');
 await page.setViewportSize(telefoon);
 // Bij de eerste opkomst lichten de spieren op.
 await expect(page.locator('#klaar-body')).not.toHaveClass(/klaar-venster--stil/);
 expect(await blad.locator('.spier--3').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-licht');

 // Wisselen naar Vrouw: de figuur ververst, het blad blijft staan, en niets speelt opnieuw.
 await blad.getByRole('button',{name:'Vrouw',exact:true}).click();
 await expect.poll(()=>figuur(blad)).toBe('vrouw');
 expect(await ingedrukt(blad)).toEqual({man:'false',vrouw:'true'});
 await expect(blad.getByRole('button',{name:'Vrouw',exact:true})).toBeFocused();
 await expect(page.locator('#klaar-body')).toHaveClass(/klaar-venster--stil/);
 expect(await blad.locator('.spier--3').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await expect(page.locator('#modal-klaar')).toHaveClass(/actief/);await expect(page).toHaveURL(/\/app\/workout\.html/);
 // De inhoud is dezelfde: de naam, de spieren en de melding; er komt geen melding bij.
 await expect(blad.locator('#klaar-titel')).toHaveText('Bovenlichaam');
 await expect(blad.locator('.klaar-aantal')).toHaveText('1 oefening gedaan');
 await expect(blad.locator('.klaar-spier').first()).toHaveText('Borst');
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 1 set.');
 await pastOpScherm(page,blad);
 await beeld(page,'figuur-blad-vrouw');
 await page.setViewportSize({width:320,height:720});await pastOpScherm(page,blad);await beeld(page,'figuur-blad-vrouw-320');
 await page.setViewportSize(telefoon);
 // Bewaard op dit toestel en bij het account; "Over jou" blijft onaangeroerd.
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBe('vrouw');
 await expect.poll(()=>bijAccount(sam)).toBe('vrouw');
 await expect.poll(()=>opslag(page,WACHT_SLEUTEL)).toBeNull();
 expect(await overJou(sam)).toBeNull();
 // Terug naar Man en weer naar Vrouw werkt ook; de laatste keuze geldt.
 await blad.getByRole('button',{name:'Man',exact:true}).click();await expect.poll(()=>figuur(blad)).toBe('man');
 await blad.getByRole('button',{name:'Vrouw',exact:true}).click();await expect.poll(()=>figuur(blad)).toBe('vrouw');
 await expect.poll(()=>bijAccount(sam)).toBe('vrouw');await expect.poll(()=>opslag(page,WACHT_SLEUTEL)).toBeNull();
 // Sluiten gaat nog altijd naar het beginscherm.
 await blad.getByRole('button',{name:'Klaar',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);

 // Progressie toont nu ook de vrouw, op de spierkaart en op de deelkaart.
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('vrouw');expect(await ingedrukt(page.locator('#content'))).toEqual({man:'false',vrouw:'true'});
 await beeld(page,'figuur-progressie-vrouw');
 await page.goto(`${origin}/app/progressie.html`);
 await page.locator('.prog-deel').click();
 await page.locator('[data-deelkaart="spieren"]').click();
 await expect(page.locator('#bewaar-knop')).toBeEnabled({timeout:15000});
 await beeld(page,'figuur-deelkaart-vrouw');
 await page.locator('#oefening-venster [data-sluit]').click();

 // Uitloggen wist de opslag van dit toestel; na opnieuw aanmelden komt de keuze van het account.
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('#signout').click();
 await page.waitForURL(`${origin}/`);
 await expect.poll(()=>opslag(page,SESSIE_SLEUTEL)).toBeNull();
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBeNull();
 await meldAan(page,sam);
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBeNull();
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('vrouw');expect(await ingedrukt(page.locator('#content'))).toEqual({man:'false',vrouw:'true'});
 // En op de workoutpagina wordt meteen de vrouwenfiguur klaargezet voor het volgende blad.
 const vooraf=page.waitForResponse(antwoord=>antwoord.url().endsWith('/data/spierkaart/vrouw.json'));
 await page.goto(origin+sam.workoutUrl);await vooraf;
 expect(await overJou(sam)).toBeNull();
 expect(fouten).toEqual([]);
});

test('een keuze op Progressie geldt op het volgende blad, ook tegen "Over jou" in en zonder de kopie op het toestel',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Robin vulde "man" in bij Over jou, maar kiest op Progressie zelf de vrouwenfiguur: de eigen keuze wint.
 const robin=await account('Robin',{geslacht:'man'});
 await meldAan(page,robin);
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('man');
 await page.locator('#content').getByRole('button',{name:'Vrouw',exact:true}).click();
 await expect.poll(()=>figuur(page.locator('#spieren'))).toBe('vrouw');
 expect(await ingedrukt(page.locator('#content'))).toEqual({man:'false',vrouw:'true'});
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBe('vrouw');
 await expect.poll(()=>bijAccount(robin)).toBe('vrouw');
 await expect.poll(()=>opslag(page,WACHT_SLEUTEL)).toBeNull();
 expect(await overJou(robin)).toBe('man');
 // Zonder de kopie op het toestel (een ander toestel, of de opslag gewist): de keuze komt van het account.
 await page.evaluate(sleutel=>localStorage.removeItem(sleutel),LICHAAM_SLEUTEL);
 const blad=await rondAf(page,robin);
 expect(await figuur(blad)).toBe('vrouw');expect(await ingedrukt(blad)).toEqual({man:'false',vrouw:'true'});
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBe('vrouw');
 expect(await overJou(robin)).toBe('man');
 // Dit blad heeft een record: bij de opkomst speelt de confetti, na een wissel van het lichaam niet opnieuw.
 await expect(blad.locator('[data-soort="gewicht"]')).toHaveText('Zwaarste set: 20 kg × 8. Je vorige record was 15 kg.');
 expect(await blad.locator('.klaar-confetti i').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-confetti');
 expect(await blad.locator('.klaar-records').evaluate(el=>getComputedStyle(el).animationName)).toBe('klaar-record-in');
 await blad.getByRole('button',{name:'Man',exact:true}).click();
 await expect.poll(()=>figuur(blad)).toBe('man');
 await expect(page.locator('#klaar-body')).toHaveClass(/klaar-venster--stil/);
 await expect(blad.locator('[data-soort="gewicht"]')).toHaveText('Zwaarste set: 20 kg × 8. Je vorige record was 15 kg.');
 expect(await blad.locator('.klaar-confetti i').evaluateAll(stukjes=>[...new Set(stukjes.map(el=>getComputedStyle(el).animationName))])).toEqual(['none']);
 expect(await blad.locator('.klaar-records').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 expect(await blad.locator('.spier--3').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await nietHogerDanVoorheen(page,blad);
 await expect.poll(()=>bijAccount(robin)).toBe('man');
 expect(await overJou(robin)).toBe('man');
 expect(fouten).toEqual([]);
});

test('wie vroeger al op dit toestel koos, verliest niets; laden "Over jou" of bewaren mislukt, dan staat het blad er toch en geldt de keuze hier',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Kim koos voor 19/11 al "Vrouw" op Progressie (alleen in de opslag van het toestel) en vulde niets in.
 const kim=await account('Kim');
 await meldAan(page,kim,{[LICHAAM_SLEUTEL]:'vrouw'});
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('vrouw');
 expect(await bijAccount(kim)).toBeNull();

 // Nora vulde "vrouw" in, maar "Over jou" laadt niet en het account is niet te bereiken.
 const nora=await account('Nora',{geslacht:'vrouw'});
 await meldAan(page,nora);
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBeNull();
 let kenmerkenGevraagd=0,bewaarPogingen=0;
 await page.route('**/rest/v1/klant_kenmerken*',route=>{kenmerkenGevraagd++;return route.abort();});
 await page.route('**/auth/v1/user',route=>{if(route.request().method()==='PUT'){bewaarPogingen++;return route.abort();}return route.continue();});
 const blad=await rondAf(page,nora);
 // Het blad staat er, met de volgende stap van de regel (man), en zonder melding over het lichaam.
 expect(kenmerkenGevraagd).toBeGreaterThan(0);
 expect(await figuur(blad)).toBe('man');
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 1 set.');
 // Ze zet het zelf recht; bewaren bij het account lukt niet, de keuze geldt op dit toestel.
 await blad.getByRole('button',{name:'Vrouw',exact:true}).click();
 await expect.poll(()=>figuur(blad)).toBe('vrouw');
 await expect.poll(()=>bewaarPogingen).toBeGreaterThan(0);
 expect(await opslag(page,LICHAAM_SLEUTEL)).toBe('vrouw');
 await expect.poll(()=>opslag(page,WACHT_SLEUTEL)).toBe('1');
 await expect(page.locator('#melding')).toHaveText('Training opgeslagen: 1 set.');
 expect(await page.locator('.toast,.mdk-toast').count()).toBe(0);
 expect(await bijAccount(nora)).toBeNull();
 await blad.getByRole('button',{name:'Klaar',exact:true}).click();
 await expect(page).toHaveURL(/\/app\/\?workout=opgeslagen$/);
 // Met verbinding gaat de keuze bij de volgende pagina alsnog naar het account.
 await page.unroute('**/auth/v1/user');await page.unroute('**/rest/v1/klant_kenmerken*');
 await page.goto(origin+SPIEREN);
 await expect(page.locator('#spieren .spierkaart-svg')).toHaveCount(2,{timeout:15000});
 expect(await figuur(page.locator('#spieren'))).toBe('vrouw');
 await expect.poll(()=>bijAccount(nora)).toBe('vrouw');
 await expect.poll(()=>opslag(page,WACHT_SLEUTEL)).toBeNull();
 expect(await overJou(nora)).toBe('vrouw');
 expect(fouten).toEqual([]);
});

test('na de keuze English staat de keuze van het lichaam op het blad in het Engels',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const emma=await account('Emma',{geslacht:'vrouw'});
 await meldAan(page,emma,{'mdk2-taal':'en'});
 await page.goto(origin+emma.workoutUrl);
 await page.locator('[data-exercise-index="0"]').click();
 await page.getByLabel('Set 1 reps',{exact:true}).fill('8');await page.getByLabel('Set 1 weight in kilograms',{exact:true}).fill('20');
 await page.getByRole('button',{name:'Back to the overview',exact:true}).click();
 await page.locator('#knop-afronden').click();
 const blad=page.locator('#modal-klaar.actief .klaar-blad');
 await expect(blad).toBeVisible({timeout:15000});
 await opgekomen(blad);
 expect(await figuur(blad)).toBe('vrouw');
 await expect(blad.locator('.klaar-lichaam')).toHaveAttribute('aria-label','Body');
 await expect(blad.locator('[data-lichaam]')).toHaveText(['Man','Woman']);
 await blad.getByRole('button',{name:'Man',exact:true}).click();
 await expect.poll(()=>figuur(blad)).toBe('man');
 await expect(blad.locator('[data-lichaam]')).toHaveText(['Man','Woman']);
 await expect(blad.locator('#klaar-knop')).toHaveText('Done');
 await nietHogerDanVoorheen(page,blad);
 await beeld(page,'figuur-blad-man-en');
 await expect.poll(()=>bijAccount(emma)).toBe('man');
 expect(await overJou(emma)).toBe('vrouw');
 expect(fouten).toEqual([]);
});
