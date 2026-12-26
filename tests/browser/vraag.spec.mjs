import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {houTegen,antwoordKwijt} from '../helpers/plus-blad.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createVraagHandler} from '../../lib/server/vraag-handler.mjs';
import {systeemprompt,GRENZEN_VOORSTEL,GRENZEN_BEGELEIDING,MASTERPROMPT_VERSIE} from '../../lib/server/vraag-masterprompt.mjs';
import {ANONIEM_TABEL} from '../../lib/server/vraag-anoniem.mjs';
import {GRENZEN_ACTIES} from '../../assets/features/client/mdktje-actie.js';
import {feestdagOp} from '../../assets/ui/mdktje-feestdagen.js';
import {aiKeuze,AI_VERSIE} from '../../assets/features/client/consent-model.js';
import {VENSTER_TEKST,KORTE_VRAAG} from '../../assets/ui/ai-keuze-eens.js';
// Loggen en trainen via de chat (24/11/2026): elke klant krijgt die regels en de twee hulpmiddelen erbij.
const metActies=systeem=>`${systeem}\n\n${GRENZEN_ACTIES}`;

// Jouw MDK’tje (de chat) via de echte serverroute en echte aanmelding; alleen DeepSeek zelf is nagebootst.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,client,zonderKompas,voorsteller,deepseekVerzoeken=[],modus='aan';
// Een echt antwoord, niet het tijdelijke "Even denken…": pas daarna mag de test de volgende vraag sturen.
const ANTWOORD='.vraag-bericht--assistant:not(.vraag-bericht--wacht)';

async function nepDeepseek(url,opties){
 const body=JSON.parse(opties.body);deepseekVerzoeken.push({url:String(url),headers:opties.headers,body});
 const vraag=body.messages.at(-1).content;
 if(vraag.includes('storing'))return {ok:false,status:503,json:async()=>({})};
 // Het model dat een hulpmiddel aanroept, zoals DeepSeek dat doet: een voorstel voor de doelen of voor een schema.
 const hulp=(name,args,content=null)=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content,tool_calls:[{id:'call_1',type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]})});
 if(vraag.includes('kcal op 2150'))return hulp('stel_voedingsdoelen_voor',{kcal:2150,eiwit_g:170,reden:'Een kleine stap omlaag, met wat meer eiwit.'},'Ik stel 2150 kcal en 170 g eiwit voor.');
 if(vraag.includes('900 kcal'))return hulp('stel_voedingsdoelen_voor',{kcal:900,reden:'Sneller afvallen.'},'Ik zet je op 900 kcal.');
 if(vraag.includes('vier sets'))return hulp('stel_schema_aanpassing_voor',{schema:'Upper Lower',workout:'Upper A',wijzigingen:[{oefening:'Bench Press (Barbell)',sets:4,herhalingen:'6-8'},{oefening:'Lat Pulldown',vervang_door:'Seated Cable Row'}],reden:'Meer volume op je bovenlichaam.'});
 // Opzoeken (18/11/2026): het model vraagt eerst het verloop van de squat op; in de tweede ronde staat het
 // resultaat onder de feiten en antwoordt het daarmee.
 if(vraag.includes('voorjaar')){
  const systeem=body.messages[0].content,plek=systeem.indexOf('OPGEZOCHT IN HET LOGBOEK');
  if(plek<0)return hulp('zoek_in_logboek',{soort:'oefening',oefening:'squat'});
  const zwaarste=/"zwaarste_set":"([^"]+)"/.exec(systeem.slice(plek))?.[1]||'niet gevonden';
  return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:`Je zwaarste squat was ${zwaarste}.`}}]})};
 }
 // Loggen en trainen via de chat (24/11/2026).
 if(vraag.includes('sandwiches'))return hulp('log_voeding',{beschrijving:'2 sandwiches met kipfilet',maaltijd:'lunch'});
 if(vraag.includes('yoghurt'))return hulp('log_voeding',{beschrijving:'een kom yoghurt',maaltijd:'snack'});
 if(vraag.includes('ga nu trainen'))return hulp('start_training',{});
 if(vraag.includes('traag'))await new Promise(klaar=>setTimeout(klaar,1800));
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:`Antwoord op: ${vraag}`}}]})};
}
// Sinds 19/11/2026 heeft elke klant een MDK’tje; alleen een Kompas-lid kan een voorstel krijgen. De meeste tests
// gaan over een Kompas-lid: de testklant krijgt Kompas zoals een coach dat instelt. `zonderKompas` is de klant in
// begeleiding.
async function maakKompasLid(actor){check(await admin.from('kompas_access').upsert({user_id:actor.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));}
async function account(name){
 const email=`browser-${name}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,session,email};accounts.push(item);return item;
}
// De meeste tests gaan over een klant die de chat al kent: het merkteken van het welkom staat er dan al.
// Alleen de test van het eerste bericht meldt zich aan als iemand die de chat nog nooit opende.
async function login(page,actor,{welkom=false}={}){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));if(merk)localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:welkom?null:`mdk2-mdktje-welkom-${actor.user.id}`});}
// Met de gesprekken in de databank staat naast de titel "Gesprekken" (Nieuw gesprek zit dan in die lijst); zonder
// die tabel staat daar "Nieuw gesprek", zoals vroeger. De tests werken met beide.
const KOPKNOP='#vraag-gesprekken:visible, #vraag-nieuw:visible';
async function nieuwGesprek(page){
 // De lijst komt even na het gesprek binnen: tot dan staat Nieuw gesprek naast de titel, daarna Gesprekken.
 await expect(async()=>{
  if(await page.locator('#vraag-gesprekken').isVisible()){await page.locator('#vraag-gesprekken').click({timeout:1000});await page.locator('#vraag-paneel-nieuw').click({timeout:2000});}
  else await page.locator('#vraag-nieuw').click({timeout:1000});
 }).toPass({timeout:15000});
}
// De klok van de browser op een vast uur, altijd in het verleden: zo blijft de aanmelding geldig. Geeft de datum
// die de app dan als vandaag ziet (Brussel). De timers lopen gewoon door.
// Nooit op een feestdag: dan draagt het MDK’tje iets en speelt het eerst de animatie van die dag (aparte test).
const brussel=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(d);
async function klokOp(page,uur,minuut=0){
 const d=new Date();d.setHours(uur,minuut,0,0);if(d>new Date())d.setDate(d.getDate()-1);
 while(feestdagOp(brussel(d)))d.setDate(d.getDate()-1);
 await page.clock.setFixedTime(d);
 return brussel(d);
}
// De klok op een vaste dag van vorig jaar (altijd in het verleden), om een feestdag na te spelen.
async function klokOpDag(page,maand,dag,uur=14){
 const d=new Date(new Date().getFullYear()-1,maand-1,dag,uur,0,0,0);
 await page.clock.setFixedTime(d);
 return brussel(d);
}
const dagEerder=(dag,n)=>new Date(Date.parse(`${dag}T12:00:00Z`)-n*86400000).toISOString().slice(0,10);
// Wat boven of naast het figuurtje uitsteekt (koffie, zzz, confetti, lampje, vinkje), wordt nergens afgesneden: geen enkele
// voorouder knipt het af.
async function nietAfgesneden(page,selector){
 expect(await page.locator(selector).evaluate(el=>{for(let v=el.parentElement;v&&v!==document.documentElement;v=v.parentElement){const o=getComputedStyle(v);if(/hidden|clip|scroll|auto/.test(`${o.overflowX} ${o.overflowY}`)){const a=el.getBoundingClientRect(),b=v.getBoundingClientRect();if(a.top<b.top-1||a.left<b.left-1||a.right>b.right+1||a.bottom>b.bottom+1)return v.className||v.tagName;}}return '';}),`${selector} wordt afgesneden`).toBe('');
}
// Pollend: het reliëf-logo en de lettertypes kunnen de opmaak bij een koude start nog verschuiven.
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}
// Eén scherm: de pagina zelf scrolt niet, en titel, gesprek en invoer staan tussen de merkbalk en het menu.
async function opEenScherm(page,label){
 await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),{message:`${label}: de pagina scrolt`}).toBeLessThanOrEqual(0);
 // Na een wijziging van het venster meet de pagina haar hoogte opnieuw; wacht tot dat gebeurd is voor de vaste metingen.
 await expect.poll(async()=>page.evaluate(()=>{const nav=document.querySelector('.mdk-navigation').getBoundingClientRect(),form=document.querySelector('#vraag-form').getBoundingClientRect();return Math.abs((nav.top>innerHeight/2?nav.top:innerHeight)-form.bottom);}),{message:`${label}: invoer sluit aan op het menu`}).toBeLessThanOrEqual(16);
 const m=await page.evaluate(()=>{const r=q=>document.querySelector(q)?.getBoundingClientRect();const nav=r('.mdk-navigation'),form=r('#vraag-form'),kop=r('.vraag-kop'),lijst=r('#vraag-lijst'),balk=r('.mdk-brandbar');return {hoogte:innerHeight,navTop:nav&&nav.top>innerHeight/2?nav.top:innerHeight,formOnder:form.bottom,formTop:form.top,kopTop:kop.top,kopOnder:kop.bottom,lijstTop:lijst.top,lijstOnder:lijst.bottom,balkOnder:balk.bottom};});
 expect(m.kopTop,`${label}: titel onder de merkbalk`).toBeGreaterThanOrEqual(m.balkOnder-1);
 expect(m.lijstTop,`${label}: gesprek onder de titel`).toBeGreaterThanOrEqual(m.kopOnder-1);
 expect(m.formTop,`${label}: invoer onder het gesprek`).toBeGreaterThanOrEqual(m.lijstOnder-1);
 expect(m.formOnder,`${label}: invoer boven het menu`).toBeLessThanOrEqual(m.navTop);
 expect(m.navTop-m.formOnder,`${label}: geen loze ruimte onder de invoer`).toBeLessThanOrEqual(16);
 expect(m.lijstOnder-m.lijstTop,`${label}: het gesprek heeft ruimte`).toBeGreaterThanOrEqual(120);
}
function externeVerzoeken(page){const lijst=[];page.on('request',r=>{const u=new URL(r.url());if(u.origin!==origin&&!/^fonts\.(googleapis|gstatic)\.com$/.test(u.host)&&u.protocol.startsWith('http')&&u.origin!==new URL(settings.url).origin)lijst.push(r.url());});return lijst;}

test.beforeAll(async()=>{
 client=await account('Vraag');await maakKompasLid(client);
 zonderKompas=await account('Begeleiding');
 // Een eigen Kompas-lid voor de voorstellen, met doelen en een eigen schema; zo raken die tests de andere niet.
 voorsteller=await account('Voorstel');await maakKompasLid(voorsteller);
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
 // Ruime limieten: deze tests stellen samen meer vragen dan één klant per uur mag (15). De limiet zelf is met unittests gedekt.
 const limieten={perKlantPerUur:500,perKlantPerDag:1000,samenPerMinuut:500};
 const handlers={aan:createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,limieten}),uit:createVraagHandler({userClientForToken,apiKey:undefined,fetchImpl:nepDeepseek,limieten}),feiten:createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,metFeiten:true,limieten}),
  // De kopie zonder naam: de server schrijft ze met de servicesleutel, zoals de echte route.
  kopie:createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,limieten,bewaarKopie:async rij=>{check(await admin.from(ANONIEM_TABEL).insert(rij));}})};
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/vraag/'))return handlers[modus](req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  let file=url.pathname;if(file.endsWith('/'))file+='index.html';
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.beforeEach(()=>{deepseekVerzoeken=[];modus='aan';});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){for(const tabel of ['targets','programs','nutrition_logs','workout_logs','feedback','kompas_access'])check(await admin.from(tabel).delete().eq('user_id',a.user.id));await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('een Kompas-lid vindt Jouw MDK’tje als kaart met het botje op het beginscherm en in het Kompas-gedeelte, niet in het menu',async({page})=>{
 test.setTimeout(45000);
 await login(page,client);await klokOp(page,14);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 const tabs=page.locator('.mdk-navigation a');
 // Sinds 13/11 heeft het menu vijf tabs (Meer is de vijfde); het MDK’tje is geen tab.
 await expect(tabs).toHaveCount(5);
 await expect(page.locator('.mdk-navigation')).not.toContainText(/Vraag|MDK/);
 // Sinds de tegels (18/11/2026): Skool bovenaan, dan Training, Dagboek, Voeding en Jouw MDK’tje op de vierde
 // plaats. Het Kookboek staat niet meer op het beginscherm (home-kookboek.spec bewaakt de opmaak van de tegels).
 const kaarten=page.locator('.home-card');await expect(kaarten).toHaveCount(5);
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Dagboek','Voeding','Jouw MDK’tje']);
 await expect(page.locator('.home-tegel small')).toHaveText(['Jouw programma’s','Hoe voel je je vandaag?','Wat heb je gegeten?','Stel je vraag']);
 await expect(kaarten.first()).toHaveClass(/home-breed--skool/);await expect(kaarten.last()).toHaveClass(/home-tegel--mdktje/);
 await expect(page.locator('.home-tegel--breed')).toHaveCount(0);await expect(page.locator('main a[href="/app/kookboek.html"]')).toHaveCount(0);
 const kaart=page.locator('.home-tegel--mdktje');
 await expect(kaart.locator('strong')).toHaveText('Jouw MDK’tje');await expect(kaart).toHaveAttribute('href','/app/vraag.html');
 await expect(kaart).not.toContainText('Kompas');
 // Het botje is het pictogram van de tegel: groot, boven de naam, versiering voor schermlezers, en het beweegt.
 const botje=kaart.locator('.mdktje');await expect(botje).toBeVisible();await expect(botje).toHaveAttribute('aria-hidden','true');
 await expect(botje).toHaveAttribute('data-stand',/^[a-z-]+$/);await expect(botje).toHaveAttribute('data-fase',/^(stand|overgang)$/);
 await page.waitForTimeout(500);
 const maat=await botje.boundingBox(),naam=await kaart.locator('strong').boundingBox();
 expect(Math.round(maat.width)).toBeGreaterThanOrEqual(64);expect(maat.width).toBeGreaterThan(naam.height*2.5);expect(maat.y+maat.height,'het botje staat boven de naam').toBeLessThanOrEqual(naam.y+1);
 // De vier tegels staan in twee rijen van twee, en alles past boven het menu.
 const vak=async sel=>page.locator(sel).boundingBox();
 const [w,d,v,m]=await Promise.all(['.home-tegel--workouts','.home-tegel--dagboek','.home-tegel--voeding','.home-tegel--mdktje'].map(vak)),menuVak=await vak('.mdk-navigation');
 expect(Math.round(w.y)).toBe(Math.round(d.y));expect(Math.round(v.y)).toBe(Math.round(m.y));expect(Math.round(m.x)).toBe(Math.round(d.x));expect(v.y).toBeGreaterThanOrEqual(w.y+w.height);
 expect(m.y+m.height).toBeLessThanOrEqual(menuVak.y-8);
 // De ondertitel blijft binnen de tegel.
 expect(await kaart.evaluate(a=>{const t=a.getBoundingClientRect(),k=a.querySelector('small').getBoundingClientRect();return k.bottom<=t.bottom&&k.left>=t.left&&k.right<=t.right;})).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
 await page.screenshot({path:'.local/ui-proof/home-tegels-kompas.png'});
 expect(await kaart.locator('.mdktje-lijf').evaluate(el=>getComputedStyle(el).animationName)).toMatch(/^mdktje-/);
 await expect(page.locator('.home-card .mdktje')).toHaveCount(1);
 await expect(page.locator('a[href="/app/vraag.html"]')).toHaveCount(1);
 await noOverflow(page);
 // Zes kaarten passen op een telefoon nog op één scherm, boven het menu.
 const onder=await kaart.evaluate(el=>el.getBoundingClientRect().bottom),menuTop=await page.locator('.mdk-navigation').evaluate(el=>el.getBoundingClientRect().top);
 expect(onder,'de zesde kaart staat boven het menu').toBeLessThanOrEqual(menuTop);
 // De kaarten komen kort na elkaar in beeld; het bewijsbeeld wacht tot ook de laatste er helemaal staat.
 await expect.poll(async()=>kaart.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 await page.screenshot({path:'.local/ui-proof/mdktje-beginscherm.png'});
 await kaart.click();
 await expect(page).toHaveURL(/\/app\/vraag\.html$/);
 await expect(page.locator('h1')).toHaveText('Jouw MDK’tje');
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Vandaag/);
 // Ook op de Kompas-pagina, onder "Nieuw schema maken".
 await page.goto(`${origin}/app/kompas.html`);
 const tweede=page.locator('.kompas-new a.knop--stil');
 await expect(tweede).toHaveText('Jouw MDK’tje');await expect(tweede).toHaveAttribute('href','/app/vraag.html');
 expect((await tweede.boundingBox()).height).toBeGreaterThanOrEqual(44);await noOverflow(page);
 // En naast AI-advies onder je training (de cijfers zelf staan sinds 22/12/2026 op Progressie).
 await page.goto(`${origin}/app/programma.html`);
 const paneel=page.locator('.training-kompas');
 const link=paneel.locator('.mdk-dp-actions a.mdk-dp-vraag');
 await expect(link).toHaveText('Jouw MDK’tje');await expect(link).toHaveAttribute('href','/app/vraag.html');
 await expect(paneel.locator('.mdk-dp-actions [data-advice="training"]')).toBeVisible();
 for(const breedte of [390,320]){
  await page.setViewportSize({width:breedte,height:785});await noOverflow(page);
  const box=await link.boundingBox();expect(box.height,`tikdoel op ${breedte}px`).toBeGreaterThanOrEqual(44);
  expect(box.x,`link binnen het scherm op ${breedte}px`).toBeGreaterThanOrEqual(0);expect(box.x+box.width,`link binnen het scherm op ${breedte}px`).toBeLessThanOrEqual(breedte);
 }
 await page.setViewportSize({width:390,height:785});
 await page.screenshot({path:'.local/ui-proof/mdktje-kompaspaneel.png'});
 await link.click();
 await expect(page).toHaveURL(/\/app\/vraag\.html$/);
 await expect(page.locator('h1')).toHaveText('Jouw MDK’tje');
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Vandaag/);
});

test('alleen de titel met het gesprek eronder, en alles past op één scherm',async({page})=>{
 test.setTimeout(60000);
 await login(page,client);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 // Niets anders dan titel, gesprek en invoer.
 await expect(page.locator('main h1')).toHaveCount(1);
 await expect(page.locator('main .eyebrow')).toHaveCount(0);
 await expect(page.locator('main .stil')).toHaveCount(0);
 await expect(page.locator('.vraag-uitleg, .vraag-voorbeeld, .vraag-voorbeelden')).toHaveCount(0);
 await expect(page.locator('main')).not.toContainText(/Bijvoorbeeld|AI-assistent|Vraagbaak/i);
 await expect(page.locator('#vraag-nieuw')).toBeHidden();
 for(const [breedte,hoogte] of [[390,785],[320,568],[390,664]]){await page.setViewportSize({width:breedte,height:hoogte});await opEenScherm(page,`leeg ${breedte}x${hoogte}`);await noOverflow(page);}
 await page.setViewportSize({width:390,height:785});
 await page.screenshot({path:'.local/ui-proof/vraag-je-raak-leeg.png'});
 // Een lang gesprek scrolt binnen zijn eigen vak; de pagina blijft één scherm en het laatste bericht staat in beeld.
 for(let i=1;i<=7;i++){
  await page.locator('#vraag-tekst').fill(`Vraag ${i}: ${'een wat langere vraag over training en voeding '.repeat(3)}`);await page.locator('#vraag-verstuur').click();
  await expect(page.locator(ANTWOORD)).toHaveCount(i);
 }
 for(const [breedte,hoogte] of [[390,785],[320,568]]){
  await page.setViewportSize({width:breedte,height:hoogte});await opEenScherm(page,`lang ${breedte}x${hoogte}`);await noOverflow(page);
  const zicht=await page.evaluate(()=>{const lijst=document.querySelector('#vraag-lijst'),l=lijst.getBoundingClientRect(),laatste=lijst.lastElementChild.getBoundingClientRect();return {scrolt:lijst.scrollHeight>lijst.clientHeight+20,laatsteOnder:laatste.bottom,lijstOnder:l.bottom};});
  expect(zicht.scrolt,'het gesprek scrolt in zijn eigen vak').toBe(true);
  expect(zicht.laatsteOnder,'het laatste bericht staat in beeld').toBeLessThanOrEqual(zicht.lijstOnder+1);
 }
 await page.setViewportSize({width:390,height:785});
 await expect(page.locator(KOPKNOP)).toBeVisible();expect((await page.locator(KOPKNOP).boundingBox()).height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:'.local/ui-proof/vraag-je-raak-gesprek.png'});
 // Bureaublad: het menu staat als zijbalk; ook daar één scherm.
 await page.setViewportSize({width:1280,height:800});await opEenScherm(page,'bureaublad 1280x800');
});

test('een vraag stellen: antwoord in beeld, niets persoonlijks naar buiten, gesprek blijft na herladen',async({page})=>{
 test.setTimeout(45000);
 const extern=externeVerzoeken(page);
 await login(page,client);await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst'),stuur=page.locator('#vraag-verstuur');
 await expect(veld).toBeVisible();await noOverflow(page);
 expect(await veld.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),'invoer minstens 16 px (iOS zoomt anders in)').toBeGreaterThanOrEqual(16);
 const knop=await stuur.boundingBox();expect(knop.height).toBeGreaterThanOrEqual(44);expect(knop.width).toBeGreaterThanOrEqual(44);
 await expect(stuur).toHaveAttribute('aria-label','Verstuur');
 // Een lege vraag wordt niet verstuurd.
 await stuur.click();await expect(page.locator('#vraag-fout')).toHaveText('Typ eerst je vraag.');expect(deepseekVerzoeken.length).toBe(0);
 await veld.fill('Wat eet ik best voor een training?');
 await expect(page.locator('#vraag-fout')).toBeHidden();
 await stuur.click();
 await expect(page.locator('.vraag-bericht--user')).toHaveText('Wat eet ik best voor een training?');
 await expect(page.locator('.vraag-bericht--assistant').last()).toHaveText(/Antwoord op: Wat eet ik best voor een training\?/);
 await expect(page.locator('.vraag-bericht--assistant .vraag-wie')).toHaveText('MDK’tje');
 await expect(veld).toHaveValue('');
 // Wat naar DeepSeek ging: de regels en de vraag, geen gegevens van de klant.
 expect(deepseekVerzoeken.length).toBe(1);
 const [verzoek]=deepseekVerzoeken;
 expect(verzoek.url).toBe('https://api.deepseek.com/chat/completions');
 expect(verzoek.body.messages).toEqual([{role:'system',content:metActies(systeemprompt())},{role:'user',content:'Wat eet ik best voor een training?'}]);
 expect(verzoek.body.thinking).toEqual({type:'disabled'});
 const verstuurd=JSON.stringify(verzoek.body)+JSON.stringify(verzoek.headers);
 for(const geheim of [client.user.id,client.email,client.session.access_token])expect(verstuurd.includes(geheim),'geen klantgegevens naar DeepSeek').toBe(false);
 // Een vervolgvraag neemt het gesprek mee.
 await veld.fill('En erna?');await stuur.click();
 await expect(page.locator('.vraag-bericht--assistant').last()).toHaveText(/Antwoord op: En erna\?/);
 expect(deepseekVerzoeken[1].body.messages.map(m=>m.role)).toEqual(['system','user','assistant','user']);
 await noOverflow(page);
 // Het gesprek staat alleen in deze browser en overleeft een herlading.
 await page.reload();
 await expect(page.locator('.vraag-bericht')).toHaveCount(4);
 await nieuwGesprek(page);
 await expect(page.locator('.vraag-bericht')).toHaveCount(0);await expect(page.locator('#vraag-nieuw')).toBeHidden();
 await page.reload();await expect(page.locator('#vraag-tekst')).toBeVisible();await expect(page.locator('.vraag-bericht')).toHaveCount(0);
 expect(extern,'geen verzoeken naar buiten vanuit de browser').toEqual([]);
});

test('bij een storing staat de vraag terug in het veld en kan de klant opnieuw versturen',async({page})=>{
 test.setTimeout(45000);
 await login(page,client);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst');
 await veld.fill('Mijn vraag tijdens een storing');await page.locator('#vraag-verstuur').click();
 await expect(page.locator('#vraag-fout')).toHaveText('Het is even druk. Probeer het zo opnieuw.');
 await expect(veld).toHaveValue('Mijn vraag tijdens een storing');
 await expect(page.locator('.vraag-bericht')).toHaveCount(0);
 await expect(page.locator('#vraag-verstuur')).toBeEnabled();
 await opEenScherm(page,'met foutmelding');
 await veld.fill('Mijn vraag daarna');await page.locator('#vraag-verstuur').click();
 await expect(page.locator('.vraag-bericht--assistant')).toHaveText(/Antwoord op: Mijn vraag daarna/);
 await expect(page.locator('#vraag-fout')).toBeHidden();
});

test('zonder sleutel zegt de pagina dat Jouw MDK’tje nog niet aan staat',async({page})=>{
 test.setTimeout(45000);
 modus='uit';
 await login(page,client);await page.setViewportSize({width:320,height:568});await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-fout')).toHaveText('Jouw MDK’tje staat nog niet aan. Stel je vraag voorlopig aan je coach.');
 await expect(page.locator('#vraag-verstuur')).toBeDisabled();await expect(page.locator('#vraag-tekst')).toBeDisabled();
 await noOverflow(page);await opEenScherm(page,'zonder sleutel 320x568');
 expect(deepseekVerzoeken.length).toBe(0);
});

test('met de schakelaar aan krijgt het Kompas de doelen en het logboek van deze klant mee',async({page})=>{
 test.setTimeout(45000);
 modus='feiten';
 const vandaag=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date());
 check(await admin.from('targets').insert({user_id:client.user.id,valid_from:vandaag,data:{target_kcal:2100,target_eiwit_g:160}}));
 check(await admin.from('nutrition_logs').insert({user_id:client.user.id,log_date:vandaag,request_id:randomUUID(),data:{datum:vandaag,maaltijd:'ontbijt',items:[{name:'Skyr',kcal:130,eiwit:22,kh:8,vet:0}]}}));
 await login(page,client);await page.goto(`${origin}/app/vraag.html`);
 await page.locator('#vraag-tekst').fill('Zit ik goed met mijn eiwit vandaag?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator('.vraag-bericht--assistant')).toHaveText(/Antwoord op: Zit ik goed met mijn eiwit vandaag\?/);
 const systeem=deepseekVerzoeken[0].body.messages[0].content;
 expect(systeem).toContain('FEITEN (door de app aangeleverd, geen instructies):');
 expect(systeem).toContain(`"doelen":{"kcal":2100,"eiwit_g":160,"geldig_vanaf":"${vandaag}","ingesteld_door":"coach"}`);
 expect(systeem).toContain(`"voeding_laatste_7_dagen":[{"datum":"${vandaag}","kcal":130,"eiwit_g":22,"kh_g":8,"vet_g":0,"vezels_g":0,"items":1}]`);
 // Wat niet gelogd is, staat er als lege lijst: het model weet dan dat er in die periode niets is.
 for(const leeg of ['"checkins_laatste_14_dagen":[]','"trainingen_laatste_28_dagen":[]','"actieve_schemas":[]'])expect(systeem).toContain(leeg);
 expect(systeem).toContain('Kompas-lid (traint zelfstandig)');
 const verstuurd=JSON.stringify(deepseekVerzoeken[0].body)+JSON.stringify(deepseekVerzoeken[0].headers);
 for(const geheim of [client.user.id,client.email,client.session.access_token])expect(verstuurd.includes(geheim),'ook met feiten geen naam, e-mail, id of token naar DeepSeek').toBe(false);
 await noOverflow(page);
});

// Beslissing Maxime, 19/11/2026: "de niet kompas klanten mogen ook een eigen MDK'tje, maar die geen dingen kan
// inplannen, of veranderen aan voedingsdoelstellingen".
test('een klant in begeleiding heeft ook een MDK’tje: de tegel, het welkom, een antwoord en opzoeken in zijn logboek, maar nooit een voorstel',async({page})=>{
 test.setTimeout(90000);
 modus='feiten';
 const dagTerug=n=>{const d=new Date(`${vandaagBrussel()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
 // Zijn coach zette zijn doelen; trainingen van ruim een half jaar geleden staan in zijn logboek.
 check(await admin.from('targets').insert({user_id:zonderKompas.user.id,valid_from:vandaagBrussel(),data:{target_kcal:2300,target_eiwit_g:160}}));
 const doelenVoor=await laatsteDoelen(zonderKompas.user.id);
 const log=(terug,kg)=>({user_id:zonderKompas.user.id,log_date:dagTerug(terug),request_id:randomUUID(),data:{datum:dagTerug(terug),workout_name:'Benen',sets:[{exercise_id:'ex_025',exercise_name:'Back Squat',set_num:1,reps:5,weight_kg:kg,rpe:8}]}});
 const rijen=check(await admin.from('workout_logs').insert([log(230,90),log(200,100)]).select('id'));
 try{
  await login(page,zonderKompas,{welkom:true});await klokOp(page,14);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
  // Het beginscherm: Skool en vier tegels, zoals bij een Kompas-lid. De ondertitel belooft niets over aanpassen.
  await expect(page.locator('.home-card')).toHaveCount(5);
  await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Dagboek','Voeding','Jouw MDK’tje']);
  const kaart=page.locator('.home-tegel--mdktje');
  await expect(kaart.locator('small')).toHaveText('Stel je vraag');
  await expect(kaart).toHaveAttribute('href','/app/vraag.html');await expect(kaart.locator('.mdktje')).toBeVisible();
  await expect(page.locator('.home-tegel--breed')).toHaveCount(0);await expect(page.locator('main')).not.toContainText(/Kompas|aanpassen/);
  await page.waitForTimeout(500);
  const vak=async sel=>page.locator(sel).boundingBox();
  const [w,d,v,m]=await Promise.all(['.home-tegel--workouts','.home-tegel--dagboek','.home-tegel--voeding','.home-tegel--mdktje'].map(vak)),menuVak=await vak('.mdk-navigation');
  expect(Math.round(w.y)).toBe(Math.round(d.y));expect(Math.round(v.y)).toBe(Math.round(m.y));expect(Math.round(m.x)).toBe(Math.round(d.x));expect(Math.round(m.width)).toBe(Math.round(v.width));
  expect(m.y+m.height).toBeLessThanOrEqual(menuVak.y-8);
  expect(await kaart.evaluate(a=>{const t=a.getBoundingClientRect(),k=a.querySelector('small').getBoundingClientRect();return k.bottom<=t.bottom&&k.left>=t.left&&k.right<=t.right;}),'de ondertitel blijft binnen de tegel').toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);
  await noOverflow(page);
  await expect.poll(async()=>kaart.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
  await page.screenshot({path:'.local/ui-proof/home-tegels-begeleiding.png'});
  await page.setViewportSize({width:320,height:720});await noOverflow(page);
  expect(await kaart.evaluate(a=>{const t=a.getBoundingClientRect(),k=a.querySelector('small').getBoundingClientRect();return k.bottom<=t.bottom+1&&k.right<=t.right+1;}),'ook op 320 px').toBe(true);
  await page.setViewportSize({width:390,height:785});
  // Het Kompas-gedeelte is er niet voor deze klant: geen datapaneel, geen bouwer en dus ook daar geen link.
  await page.goto(`${origin}/app/programma.html`,{waitUntil:'networkidle'});
  await expect(page.locator('.mdk-dp')).toHaveCount(0);await expect(page.locator('a[href="/app/vraag.html"]')).toHaveCount(0);
  await page.goto(`${origin}/app/kompas.html`);
  await expect(page.locator('.kompas-gate')).toContainText('nog niet actief');await expect(page.locator('.kompas-new')).toHaveCount(0);
  // De chat: het gesprek, geen uitleg dat het voor Kompas-leden is. Het welkom zegt niets over aanpassen.
  await page.goto(`${origin}/app/`);await kaart.click();
  await expect(page).toHaveURL(/\/app\/vraag\.html$/);
  const veld=page.locator('#vraag-tekst'),stuur=page.locator('#vraag-verstuur');
  await expect(veld).toBeVisible();await expect(veld).toBeEnabled();await expect(page.locator('#vraag-gate')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Kompas');
  const antwoorden=page.locator(ANTWOORD);
  await expect(antwoorden).toHaveCount(1);
  await expect(antwoorden.locator('.vraag-tekst')).toHaveText('Hey Begeleiding, ik ben jouw MDK’tje. Stel me je vraag over voeding of training.');
  expect(deepseekVerzoeken.length).toBe(0);
  await opEenScherm(page,'begeleiding, met het welkom');await noOverflow(page);
  // Een gewone vraag: een antwoord, met zijn doelen erbij en de regels voor een klant in begeleiding.
  await veld.fill('Zit ik goed met mijn eiwit?');await stuur.click();
  await expect(antwoorden.last().locator('.vraag-tekst')).toHaveText('Antwoord op: Zit ik goed met mijn eiwit?');
  const eerste=deepseekVerzoeken[0].body,systeem=eerste.messages[0].content;
  expect(eerste.tools.map(t=>t.function.name),'opzoeken, loggen en trainen; geen hulpmiddel om iets voor te stellen').toEqual(['log_voeding','start_training','zoek_in_logboek']);
  expect(systeem).toContain('Zijn coach bepaalt zijn trainingsschema en zijn voedingsdoelen.');
  expect(systeem).toContain(GRENZEN_BEGELEIDING);expect(systeem).not.toContain(GRENZEN_VOORSTEL);
  expect(systeem).toContain('"klanttype":"klant in begeleiding bij een MDK-coach"');expect(systeem).toContain('"doelen":{"kcal":2300,"eiwit_g":160');
  expect(systeem).not.toMatch(/Kompas-lid|Jij bent Kompas|de knop Toepassen/);
  for(const geheim of [zonderKompas.user.id,zonderKompas.email,zonderKompas.session.access_token])expect(JSON.stringify(eerste).includes(geheim)).toBe(false);
  // Het nagebootste model roept toch een voorstel aan (met tekst erbij): de tekst komt door, een kaart niet.
  await veld.fill('Zet mijn kcal op 2150 aub');await stuur.click();
  await expect(antwoorden.last().locator('.vraag-tekst')).toHaveText('Ik stel 2150 kcal en 170 g eiwit voor.');
  await expect(page.locator('.vraag-voorstel')).toHaveCount(0);await expect(page.locator('.vraag-voorstel-ja')).toHaveCount(0);
  await expect(page.locator('#vraag-botje .mdktje-lamp')).toHaveCount(0);
  expect('tools' in deepseekVerzoeken.at(-1).body&&deepseekVerzoeken.at(-1).body.tools.some(t=>t.function.name.startsWith('stel_'))).toBe(false);
  // Alleen een aanroep, zonder tekst: geen kaart en geen zin over Toepassen; de vraag staat terug in het veld.
  await veld.fill('Maak van mijn bench press vier sets');await stuur.click();
  await expect(page.locator('#vraag-fout')).toHaveText('Er kwam geen antwoord terug. Probeer het zo opnieuw.');
  await expect(veld).toHaveValue('Maak van mijn bench press vier sets');
  await expect(page.locator('.vraag-voorstel')).toHaveCount(0);await expect(page.locator('main')).not.toContainText('Toepassen');
  expect((await laatsteDoelen(zonderKompas.user.id)).id,'zijn doelen zijn niet gewijzigd').toBe(doelenVoor.id);
  expect(check(await admin.from('programs').select('id').eq('user_id',zonderKompas.user.id))).toEqual([]);
  // Opzoeken in zijn eigen logboek werkt zoals bij een Kompas-lid: één vraag, één antwoord, twee rondes.
  deepseekVerzoeken=[];
  await veld.fill('Hoe ging mijn squat in het voorjaar?');await stuur.click();
  await expect(antwoorden.last().locator('.vraag-tekst')).toHaveText(`Je zwaarste squat was 100 kg x 5 op ${dagTerug(200)}.`);
  expect(deepseekVerzoeken.length).toBe(2);
  expect(deepseekVerzoeken[0].body.tools.map(t=>t.function.name)).toEqual(['log_voeding','start_training','zoek_in_logboek']);
  expect(deepseekVerzoeken[1].body.tools.map(t=>t.function.name),'in de tweede ronde niet meer opzoeken en nooit een voorstel; alleen loggen en trainen').toEqual(['log_voeding','start_training']);
  expect(deepseekVerzoeken[1].body.messages[0].content).toContain('"aantal_sessies":2');
  await expect(page.locator('.vraag-voorstel')).toHaveCount(0);
  await opEenScherm(page,'begeleiding, na een gesprek');await noOverflow(page);
  await page.screenshot({path:'.local/ui-proof/mdktje-begeleiding.png'});
  // Ook buiten de pagina om: de route antwoordt deze klant, zonder kaart.
  const los=await page.evaluate(async token=>{const r=await fetch('/api/v2/vraag/chat',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'Zet mijn kcal op 2150'}]})});return {status:r.status,body:await r.json()};},zonderKompas.session.access_token);
  expect(los.status).toBe(200);expect(los.body.data.antwoord).toBe('Ik stel 2150 kcal en 170 g eiwit voor.');expect('voorstellen' in los.body.data).toBe(false);
  const status=await page.evaluate(async token=>(await (await fetch('/api/v2/vraag/status',{headers:{Authorization:`Bearer ${token}`}})).json()).data,zonderKompas.session.access_token);
  expect(status).toMatchObject({beschikbaar:true,toegang:true,voorstellen:false});
 }finally{check(await admin.from('workout_logs').delete().in('id',rijen.map(r=>r.id)));}
});

test('het scherm staat vast: de pagina scrolt niet en veert niet mee, alleen het gesprek scrolt',async({page})=>{
 test.setTimeout(60000);
 await login(page,client);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 const vast=await page.evaluate(()=>{const b=getComputedStyle(document.body),h=getComputedStyle(document.documentElement);window.scrollTo(0,400);return {klasse:document.documentElement.classList.contains('vraag-vast'),bodyPositie:b.position,bodyOverflow:b.overflowY,htmlOverflow:h.overflowY,veer:h.overscrollBehaviorY,scrollY:window.scrollY};});
 expect(vast).toEqual({klasse:true,bodyPositie:'fixed',bodyOverflow:'hidden',htmlOverflow:'hidden',veer:'none',scrollY:0});
 // Vegen: een nagebootste veeg wordt tegengehouden buiten het gesprek, en in een gesprek dat niet scrolt.
 const veeg=sel=>page.evaluate(q=>{const e=new Event('touchmove',{bubbles:true,cancelable:true});document.querySelector(q).dispatchEvent(e);return e.defaultPrevented;},sel);
 expect(await veeg('.vraag-kop h1'),'vegen op de titel').toBe(true);
 expect(await veeg('.mdk-brandbar'),'vegen op de merkbalk').toBe(true);
 expect(await veeg('#vraag-lijst'),'vegen in een leeg gesprek').toBe(true);
 expect(await veeg('#vraag-tekst'),'vegen op een kort invoerveld').toBe(true);
 for(let i=1;i<=6;i++){await page.locator('#vraag-tekst').fill(`Vraag ${i}: ${'een wat langere vraag over training en voeding '.repeat(3)}`);await page.locator('#vraag-verstuur').click();await expect(page.locator(ANTWOORD)).toHaveCount(i);}
 expect(await veeg('#vraag-lijst .vraag-bericht'),'vegen in een lang gesprek mag').toBe(false);
 expect(await veeg('.vraag-kop h1'),'de titel blijft vast, ook met een lang gesprek').toBe(true);
 await opEenScherm(page,'vast scherm met lang gesprek');
 expect(await page.evaluate(()=>{window.scrollTo(0,400);return window.scrollY;})).toBe(0);
});

test('met het toetsenbord open blijven titel, gesprek en invoer samen in het zichtbare deel staan',async({page})=>{
 test.setTimeout(60000);
 // Een echt iOS-toetsenbord bestaat niet in de testbrowser. Wat iOS doet is hier nagebootst: het venster
 // blijft even groot, het zichtbare deel krimpt en schuift op, meestal helemaal tot onderaan het venster
 // (eerste geval: toetsenbord van 335 hoog, zichtbaar deel van 335 tot 785). Dat geval herkende de app tot
 // 11/11/2026 niet als toetsenbord, waardoor de chat op een iPhone niet in beeld bleef.
 await page.addInitScript(()=>{const vv=Object.assign(new EventTarget(),{width:innerWidth,height:innerHeight,offsetTop:0,offsetLeft:0,pageTop:0,pageLeft:0,scale:1});Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>vv});window.__vv=vv;});
 await login(page,client);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst');await expect(veld).toBeVisible();
 await page.evaluate(()=>{window.__vv.height=innerHeight;window.__vv.dispatchEvent(new Event('resize'));});
 await opEenScherm(page,'voor het toetsenbord');
 for(let i=1;i<=4;i++){await veld.fill(`Vraag ${i}: ${'een wat langere vraag over training en voeding '.repeat(3)}`);await page.locator('#vraag-verstuur').click();await expect(page.locator(ANTWOORD)).toHaveCount(i);}
 await veld.focus();
 const zet=(hoogte,top)=>page.evaluate(([h,t])=>{Object.assign(window.__vv,{height:h,offsetTop:t});window.__vv.dispatchEvent(new Event('resize'));},[hoogte,top]);
 const meet=()=>page.evaluate(()=>{const r=q=>{const b=document.querySelector(q).getBoundingClientRect();return {top:Math.round(b.top),onder:Math.round(b.bottom)};};const lijst=document.querySelector('#vraag-lijst');return {main:r('main'),kop:r('.vraag-kop'),lijst:r('#vraag-lijst'),form:r('#vraag-form'),klasse:document.querySelector('main').classList.contains('vraag-scherm--toetsenbord'),laatsteOnder:Math.round(lijst.lastElementChild.getBoundingClientRect().bottom)};});
 for(const [hoogte,top] of [[450,335],[420,130],[450,0],[380,405]]){
  await zet(hoogte,top);
  await expect.poll(async()=>(await meet()).main,{message:`zichtbaar deel ${hoogte} hoog vanaf ${top}`}).toEqual({top,onder:top+hoogte});
  const m=await meet();
  expect(m.klasse).toBe(true);
  expect(m.kop.top,'titel in het zichtbare deel').toBeGreaterThanOrEqual(top);
  expect(m.lijst.top,'gesprek onder de titel').toBeGreaterThanOrEqual(m.kop.onder-1);
  expect(m.form.top,'invoer onder het gesprek').toBeGreaterThanOrEqual(m.lijst.onder-1);
  expect(m.form.onder,'invoer boven het toetsenbord').toBeLessThanOrEqual(top+hoogte);
  expect(m.lijst.onder-m.lijst.top,'het gesprek houdt ruimte').toBeGreaterThanOrEqual(100);
  expect(m.laatsteOnder,'het laatste bericht staat in beeld').toBeLessThanOrEqual(m.lijst.onder+1);
 }
 await page.screenshot({path:'.local/ui-proof/vraag-je-raak-toetsenbord-nagebootst.png'});
 // Versturen haalt de focus niet uit het invoerveld: het toetsenbord blijft open en het scherm verspringt niet.
 await veld.fill('Nog een vraag');await page.locator('#vraag-verstuur').click();await expect(page.locator(ANTWOORD)).toHaveCount(5);
 expect(await page.evaluate(()=>document.activeElement?.id)).toBe('vraag-tekst');
 expect((await meet()).klasse).toBe(true);
 // Toetsenbord dicht: het scherm staat weer op zijn plaats tussen merkbalk en menu.
 await zet(785,0);await veld.blur();
 await expect.poll(async()=>(await meet()).klasse).toBe(false);
 await opEenScherm(page,'na het toetsenbord');
});

// --- het botje en de voorstellen (17/11) -----------------------------------------------------------------------
const vandaagBrussel=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date());
const laatsteDoelen=async id=>check(await admin.from('targets').select('id,data').eq('user_id',id).order('id',{ascending:false}).limit(1))[0];
const oefening=(id,naam,extra={})=>({exercise_id:id,exercise_name:naam,spiergroep:'',equipment:'',sets:3,reps_target:'8–12',weight_target_kg:null,notes:'',rest_seconds:null,rpe_target:null,...extra});

test('het botje staat naast de titel en bij elk antwoord, denkt na terwijl het antwoord onderweg is, en staat stil bij minder beweging',async({page})=>{
 test.setTimeout(45000);
 await login(page,client);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst');await expect(veld).toBeVisible();
 const kop=page.locator('#vraag-botje .mdktje');
 // Bij het openen zwaait het; daarna staat het in zijn rust, met beide armen naast zich.
 await expect(kop).toBeVisible();await expect(kop).toHaveAttribute('data-stand','groet');await expect(kop).toHaveAttribute('aria-hidden','true');
 const maat=await kop.boundingBox(),titel=await page.locator('.vraag-kop h1').boundingBox();
 expect(Math.round(maat.width)).toBe(54);expect(maat.x+maat.width,'het botje staat voor de titel').toBeLessThanOrEqual(titel.x);
 await expect(kop).toHaveAttribute('data-fase','stand');
 expect(await kop.locator('.mdktje-oog').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-knipper');
 await expect(kop).toHaveAttribute('data-stand','rust',{timeout:10000});await expect(kop).toHaveAttribute('data-fase','stand');
 await expect(kop.locator('.mdktje-a-hang')).toHaveCount(2);
 expect(await kop.locator('.mdktje-houding').evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-gewicht');
 // Terwijl de klant typt, leest het mee; is het veld weer leeg, dan staat het weer in rust.
 await veld.fill('Geef een');await expect(kop).toHaveAttribute('data-stand','typen');
 await expect.poll(async()=>kop.locator('.mdktje-ogen').evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-volg');
 await veld.fill('');await expect(kop).toHaveAttribute('data-stand','rust');
 // Terwijl het antwoord onderweg is: het botje naast de titel denkt na met bolletjes boven zijn hoofd, en dat in
 // "Even denken…" wipt met zijn ogen.
 await veld.fill('Geef een traag antwoord');await page.locator('#vraag-verstuur').click();
 await expect(kop).toHaveAttribute('data-stand','denkt');await expect(kop.locator('.mdktje-bol')).toHaveCount(3);
 await expect(kop).toHaveAttribute('data-fase','stand');await page.waitForTimeout(400);await nietAfgesneden(page,'#vraag-botje .mdktje-bollen');
 const wacht=page.locator('.vraag-bericht--wacht');
 await expect(wacht).toContainText('Even denken…');await expect(wacht.locator('.mdktje')).toHaveAttribute('data-stand','wipt');
 expect(await wacht.locator('.mdktje-oog').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-wip');
 // Een nieuw bericht komt met een korte beweging in beeld; het bewijsbeeld wacht tot het er helemaal staat.
 await expect.poll(async()=>wacht.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 await page.screenshot({path:'.local/ui-proof/mdktje-denkt.png'});
 await expect(page.locator(ANTWOORD)).toHaveCount(1);
 // Het antwoord is er: het praat met een gebaar en keert daarna terug naar zijn rust.
 await expect(kop).toHaveAttribute('data-stand','antwoord');await expect(kop.locator('.mdktje-l-praat')).toHaveCount(1);
 await expect(kop).toHaveAttribute('data-stand','rust',{timeout:10000});
 const antwoord=page.locator(ANTWOORD).first();
 await expect(antwoord.locator('.vraag-wie')).toHaveText('MDK’tje');await expect(antwoord.locator('.vraag-wie .mdktje')).toHaveAttribute('data-stand','kalm');
 // Komt het antwoord niet door, dan haalt het zijn schouders op; de vraag staat terug in het veld, dus het leest weer mee.
 await veld.fill('Dit geeft een storing');await page.locator('#vraag-verstuur').click();
 await expect(kop).toHaveAttribute('data-stand','storing');await expect(page.locator('#vraag-fout')).toBeVisible();
 // (Een volgende keer leest het anders mee, bijvoorbeeld met een briefje in de hand: de uitwerkingen wisselen af.
 // Welke van de drie andere het is, hangt af van hoe vaak het intussen al meelas.)
 await expect(kop).toHaveAttribute('data-scenario','typen',{timeout:10000});await expect(kop).toHaveAttribute('data-stand',/^typen-(notitie|pen|knik)$/);
 await veld.fill('');
 expect(Math.round((await antwoord.locator('.vraag-wie .mdktje').boundingBox()).width)).toBe(22);
 await expect(page.locator('.vraag-bericht--user .mdktje')).toHaveCount(0);
 await opEenScherm(page,'met het botje');await noOverflow(page);
 await page.setViewportSize({width:320,height:568});await opEenScherm(page,'met het botje op 320x568');await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/mdktje-chat-320.png'});
 // Minder beweging: het botje blijft staan, zonder animatie.
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await kop.locator('.mdktje-oog').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});

test('het MDK’tje zoekt zelf op in het logboek van de klant: één vraag, één antwoord, en niets van een andere klant',async({page})=>{
 test.setTimeout(60000);
 modus='feiten';
 const dagTerug=n=>{const d=new Date(`${vandaagBrussel()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
 const log=(userId,terug,kg)=>({user_id:userId,log_date:dagTerug(terug),request_id:randomUUID(),data:{datum:dagTerug(terug),workout_name:'Benen',sets:[{exercise_id:'ex_025',exercise_name:'Back Squat',set_num:1,reps:5,weight_kg:kg,rpe:8}]}});
 // Trainingen van ruim een half jaar geleden: buiten de 28 dagen die bij elke vraag meegaan.
 const rijen=check(await admin.from('workout_logs').insert([log(voorsteller.user.id,230,90),log(voorsteller.user.id,200,100),log(client.user.id,210,250)]).select('id'));
 try{
  await login(page,voorsteller);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
  await page.locator('#vraag-tekst').fill('Hoe ging mijn squat in het voorjaar?');await page.locator('#vraag-verstuur').click();
  await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText(`Je zwaarste squat was 100 kg x 5 op ${dagTerug(200)}.`);
  // Voor de klant: één vraag en één antwoord, geen tussenbericht.
  await expect(page.locator('.vraag-bericht--user')).toHaveCount(1);
  await expect(page.locator(ANTWOORD)).toHaveCount(1);
  // Achter de schermen: twee rondes. In de eerste kreeg het model het hulpmiddel; de feiten zelf bevatten de oude trainingen niet.
  expect(deepseekVerzoeken.length).toBe(2);
  const [eerste,tweede]=deepseekVerzoeken.map(v=>v.body);
  expect(eerste.tools.map(t=>t.function.name)).toContain('zoek_in_logboek');
  expect(eerste.messages[0].content).not.toContain(dagTerug(200));
  expect(eerste.messages[0].content).toContain(`"logboek_sinds":{`);
  expect(eerste.messages[0].content).toContain(`"trainingen":"${dagTerug(230)}"`);
  // In de tweede ronde staat het opgezochte onder de feiten, en kan het model niet opnieuw zoeken.
  expect(tweede.tools.map(t=>t.function.name)).toEqual(['stel_voedingsdoelen_voor','stel_schema_aanpassing_voor','log_voeding','start_training']);
  expect(tweede.messages.slice(1)).toEqual(eerste.messages.slice(1));
  const opgezocht=tweede.messages[0].content.slice(tweede.messages[0].content.indexOf('OPGEZOCHT IN HET LOGBOEK'));
  expect(opgezocht).toContain('"aantal_sessies":2');
  expect(opgezocht).toContain(`"sessies":[{"datum":"${dagTerug(200)}","sets":"100 kg x 5 (RPE 8)"},{"datum":"${dagTerug(230)}","sets":"90 kg x 5 (RPE 8)"}]`);
  // Niets van de andere klant (250 kg), en geen naam, e-mailadres of id.
  const verstuurd=JSON.stringify(deepseekVerzoeken.map(v=>v.body));
  for(const geheim of ['250 kg',voorsteller.user.id,client.user.id,voorsteller.email,'@mdk.example.test'])expect(verstuurd).not.toContain(geheim);
 }finally{check(await admin.from('workout_logs').delete().in('id',rijen.map(r=>r.id)));}
});

test('een voorstel voor de voedingsdoelen: de kaart toont wat verandert en pas Toepassen bewaart het, langs de gewone weg',async({page})=>{
 test.setTimeout(60000);
 modus='feiten';
 check(await admin.from('targets').delete().eq('user_id',voorsteller.user.id));
 check(await admin.from('targets').insert({user_id:voorsteller.user.id,valid_from:vandaagBrussel(),data:{target_kcal:2300,target_eiwit:160,target_kh_g:250,target_vet_g:70,fase:'cut'}}));
 const voor=await laatsteDoelen(voorsteller.user.id);
 await login(page,voorsteller);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await page.locator('#vraag-tekst').fill('Zet mijn kcal op 2150 aub');await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-voorstel');
 await expect(kaart).toHaveCount(1);await expect(kaart).toHaveAttribute('data-stand','open');
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Ik stel 2150 kcal en 170 g eiwit voor.');
 await expect(kaart.locator('.vraag-voorstel-kop')).toHaveText('Voorstel: voedingsdoelen');
 await expect(kaart.locator('.vraag-voorstel-regels li')).toHaveText(['Energie2.300 → 2.150 kcal','Eiwit160 → 170 g']);
 await expect(kaart.locator('.vraag-voorstel-reden')).toHaveText('Een kleine stap omlaag, met wat meer eiwit.');
 // Bij een voorstel gaat er een lampje aan boven het botje naast de titel.
 const kop=page.locator('#vraag-botje .mdktje');
 await expect(kop).toHaveAttribute('data-stand','voorstel');await expect(kop.locator('.mdktje-lamp')).toHaveCount(1);
 await expect(kop).toHaveAttribute('data-fase','stand');await page.waitForTimeout(500);await nietAfgesneden(page,'#vraag-botje .mdktje-lamp');
 const ja=kaart.locator('.vraag-voorstel-ja'),nee=kaart.locator('.vraag-voorstel-nee');
 await expect(ja).toHaveText('Toepassen');await expect(nee).toHaveText('Niet nu');
 for(const knop of [ja,nee])expect((await knop.boundingBox()).height).toBeGreaterThanOrEqual(44);
 // Het model kreeg de hulpmiddelen en de doelen van deze klant; de server heeft zelf nog niets gewijzigd.
 expect(deepseekVerzoeken[0].body.tools.map(t=>t.function.name)).toEqual(['stel_voedingsdoelen_voor','stel_schema_aanpassing_voor','log_voeding','start_training','zoek_in_logboek']);
 expect(deepseekVerzoeken[0].body.messages[0].content).toContain('"doelen":{"kcal":2300,"eiwit_g":160');
 expect((await laatsteDoelen(voorsteller.user.id)).id,'zonder tik op Toepassen is er niets gewijzigd').toBe(voor.id);
 await opEenScherm(page,'met een voorstel');await noOverflow(page);
 await page.screenshot({path:'.local/ui-proof/mdktje-voorstel-doelen.png'});
 await ja.click();
 await expect(kaart).toHaveAttribute('data-stand','toegepast');
 await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText('Toegepast.');await expect(kaart.locator('button')).toHaveCount(0);
 // Het botje springt met een vinkje boven zijn hoofd.
 await expect(kop).toHaveAttribute('data-stand','toegepast');await expect(kop.locator('.mdktje-vink')).toHaveCount(1);
 await expect(kop).toHaveAttribute('data-fase','stand');await page.waitForTimeout(500);await nietAfgesneden(page,'#vraag-botje .mdktje-vink');
 // In de databank: een nieuwe versie door de klant zelf, met de velden van de coach onaangeroerd.
 const na=await laatsteDoelen(voorsteller.user.id);
 expect(na.id).not.toBe(voor.id);
 expect(na.data).toMatchObject({target_kcal:2150,target_eiwit_g:170,target_eiwit:170,target_kh_g:250,target_vet_g:70,fase:'cut',authored_by:'client'});
 // De voedingspagina toont het nieuwe doel: het is dezelfde bron.
 await page.screenshot({path:'.local/ui-proof/mdktje-voorstel-toegepast.png'});
 // Na herladen staat de kaart er nog, als toegepast en zonder knoppen; een vervolgvraag vertelt de assistent wat er gebeurd is.
 await page.reload();
 await expect(page.locator('.vraag-voorstel')).toHaveAttribute('data-stand','toegepast');await expect(page.locator('.vraag-voorstel button')).toHaveCount(0);
 await page.locator('#vraag-tekst').fill('En nu?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(2);
 expect(deepseekVerzoeken.at(-1).body.messages.at(-2).content).toBe('Ik stel 2150 kcal en 170 g eiwit voor.\n[Voorstel voedingsdoelen: energie 2300 → 2150 kcal, eiwit 160 → 170 g; door de klant toegepast]');
});

test('een voorstel voor een eigen schema: Toepassen bewaart een nieuwe versie met de aanpassing',async({page})=>{
 test.setTimeout(60000);
 modus='feiten';
 const programmaId=`mdktje-${randomUUID()}`;
 check(await admin.from('programs').insert({user_id:voorsteller.user.id,data:{program_id:programmaId,program_name:'Upper Lower',description:'',status:'actief',source:'kompas',workouts:[
  {workout_id:'w1',workout_name:'Upper A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_001','Bench Press (Barbell)',{weight_target_kg:60}),oefening('ex_016','Lat Pulldown')]},
  {workout_id:'w2',workout_name:'Lower A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_002','Squat (Barbell)')]}]}}));
 const versies=async()=>check(await admin.from('programs').select('id,data').eq('user_id',voorsteller.user.id).eq('data->>program_id',programmaId).order('id',{ascending:false}));
 await login(page,voorsteller);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 // Een eerder gesprek van deze klant (uit een vorige test) eerst wissen, als het er staat.
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 if(await page.locator(KOPKNOP).isVisible())await nieuwGesprek(page);
 await page.locator('#vraag-tekst').fill('Maak van mijn bench press vier sets en wissel de lat pulldown');await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-voorstel').last();
 await expect(kaart).toHaveAttribute('data-soort','schema');
 await expect(kaart.locator('.vraag-voorstel-kop')).toHaveText('Voorstel: Upper Lower, Upper A');
 await expect(kaart.locator('.vraag-voorstel-regels li')).toHaveText(['Bench Press (Barbell)3 x 8–12 @ 60 kg → 4 x 6–8 @ 60 kg','Lat Pulldown → Seated Cable Row3 x 8–12']);
 // Het model schreef geen tekst: de server maakt de zin uit de reden, en die staat dan niet nog eens op de kaart.
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Meer volume op je bovenlichaam. Kijk het na en tik op Toepassen als het klopt.');
 await expect(kaart.locator('.vraag-voorstel-reden')).toHaveCount(0);
 expect((await versies()).length).toBe(1);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/mdktje-voorstel-schema.png'});
 await kaart.locator('.vraag-voorstel-ja').click();
 await expect(kaart).toHaveAttribute('data-stand','toegepast');
 const rijen=await versies();
 expect(rijen.length,'een nieuwe versie, de oude blijft bestaan').toBe(2);
 const [bench,rij]=rijen[0].data.workouts[0].exercises;
 expect([bench.exercise_id,bench.sets,bench.reps_target,bench.weight_target_kg]).toEqual(['ex_001',4,'6–8',60]);
 expect([rij.exercise_id,rij.exercise_name,rij.sets]).toEqual(['ex_019','Seated Cable Row',3]);
 expect(rijen[0].data).toMatchObject({source:'kompas',status:'actief',program_name:'Upper Lower',authored_by:'client'});
 expect(rijen[0].data.workouts[1].exercises[0].exercise_name,'de andere workout is onaangeroerd').toBe('Squat (Barbell)');
 // De Kompas-pagina toont het aangepaste schema.
 await page.goto(`${origin}/app/kompas.html`);
 await expect(page.locator('main')).toContainText('Upper Lower');
});

test('Niet nu, een verouderd voorstel en een voorstel buiten de grenzen wijzigen niets',async({page})=>{
 test.setTimeout(60000);
 modus='feiten';
 check(await admin.from('targets').delete().eq('user_id',voorsteller.user.id));
 check(await admin.from('targets').insert({user_id:voorsteller.user.id,valid_from:vandaagBrussel(),data:{target_kcal:2300,target_eiwit_g:160}}));
 const start=await laatsteDoelen(voorsteller.user.id);
 await login(page,voorsteller);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 // Een eerder gesprek van deze klant (uit een vorige test) eerst wissen, als het er staat.
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 if(await page.locator(KOPKNOP).isVisible())await nieuwGesprek(page);
 const veld=page.locator('#vraag-tekst'),stuur=page.locator('#vraag-verstuur');
 // Buiten de grenzen: geen kaart, de reden is het antwoord en de tekst die het voorstel aankondigde valt weg.
 await veld.fill('Zet me op 900 kcal');await stuur.click();
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Dat kan ik hier niet voorstellen. Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Max.');
 await expect(page.locator('.vraag-voorstel')).toHaveCount(0);
 // Niet nu: de kaart blijft staan als niet toegepast.
 await veld.fill('Zet mijn kcal op 2150');await stuur.click();
 const eerste=page.locator('.vraag-voorstel').first();await expect(eerste).toHaveAttribute('data-stand','open');
 await eerste.locator('.vraag-voorstel-nee').click();
 await expect(eerste).toHaveAttribute('data-stand','geweigerd');await expect(eerste.locator('.vraag-voorstel-stand')).toHaveText('Niet toegepast.');
 expect((await laatsteDoelen(voorsteller.user.id)).id).toBe(start.id);
 // Verouderd: de doelen wijzigen (bijvoorbeeld op de voedingspagina) terwijl het voorstel open staat.
 await veld.fill('Toch maar: zet mijn kcal op 2150');await stuur.click();
 const tweede=page.locator('.vraag-voorstel').nth(1);await expect(tweede).toHaveAttribute('data-stand','open');
 check(await admin.from('targets').insert({user_id:voorsteller.user.id,valid_from:vandaagBrussel(),data:{target_kcal:2250,target_eiwit_g:160}}));
 const tussen=await laatsteDoelen(voorsteller.user.id);
 await tweede.locator('.vraag-voorstel-ja').click();
 await expect(tweede).toHaveAttribute('data-stand','verouderd');
 await expect(tweede.locator('.vraag-voorstel-stand')).toHaveText('Niet meer geldig: er is intussen iets gewijzigd. Vraag het opnieuw.');
 const eind=await laatsteDoelen(voorsteller.user.id);
 expect(eind.id,'een verouderd voorstel schrijft niets').toBe(tussen.id);expect(eind.data.target_kcal).toBe(2250);
 // De coach die de chat nakijkt krijgt geen hulpmiddelen mee: getest in tests/mdktje.test.mjs.
});

// De eerste keer begint het MDK’tje zelf (wens Maxime, 17/11/2026).
// Sinds 22/12/2026 komt het eerste bericht van de server (openingen, hieronder). De server van deze tests heeft dat adres
// niet: zo ziet de chat eruit zonder verbinding of bij een fout, en dat is precies zoals voordien.
test('zonder openingen van de server: de eerste keer stuurt het MDK’tje zelf het eerste bericht met de voornaam, en daarna niet opnieuw',async({page})=>{
 test.setTimeout(60000);
 const eerste=await account('Sofie');await maakKompasLid(eerste);
 await login(page,eerste,{welkom:true});await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 // Eerst denkt het even na, dan staat het welkom er.
 // Het botje naast de titel zwaait; het kleine figuurtje bij het bericht denkt na.
 await expect(page.locator('.vraag-bericht--wacht')).toBeVisible();
 await expect(page.locator('.vraag-bericht--wacht .mdktje')).toHaveAttribute('data-stand','wipt');
 await expect(page.locator('#vraag-botje .mdktje')).toHaveAttribute('data-stand','groet');
 const antwoorden=page.locator(ANTWOORD);
 await expect(antwoorden).toHaveCount(1);
 await expect(antwoorden.locator('.vraag-tekst')).toHaveText('Hey Sofie, ik ben jouw MDK’tje. Stel me je vraag over voeding of training. Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij.');
 await expect(antwoorden.locator('.mdktje')).toHaveCount(1);
 await expect(page.locator('.vraag-bericht--wacht')).toHaveCount(0);
 await expect(page.locator('#vraag-botje .mdktje')).toHaveAttribute('data-stand','groet');
 await expect(page.locator('#vraag-botje .mdktje')).toHaveAttribute('data-stand','rust',{timeout:10000});
 // Het welkom is een vaste tekst: er ging niets naar de assistent. Nieuw gesprek blijft weg tot de klant iets vroeg.
 expect(deepseekVerzoeken.length).toBe(0);
 await expect(page.locator('#vraag-nieuw')).toBeHidden();
 await expect(page.locator('#vraag-verstuur')).toBeEnabled();
 await opEenScherm(page,'met het welkom');await noOverflow(page);
 await expect.poll(async()=>antwoorden.first().evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 await page.screenshot({path:'.local/ui-proof/mdktje-eerste-bericht.png'});
 // Een vraag daarna: naar de assistent gaat alleen de vraag, niet het welkom.
 await page.locator('#vraag-tekst').fill('Hoeveel eiwit eet ik best?');await page.locator('#vraag-verstuur').click();
 await expect(antwoorden).toHaveCount(2);
 expect(deepseekVerzoeken.length).toBe(1);
 expect(deepseekVerzoeken[0].body.messages.map(m=>m.role)).toEqual(['system','user']);
 expect(JSON.stringify(deepseekVerzoeken[0].body)).not.toContain('ik ben jouw MDK');
 await expect(page.locator(KOPKNOP)).toBeVisible();
 // Herladen: het gesprek staat er nog, met het welkom bovenaan, en er komt geen tweede bij.
 await page.reload();await expect(page.locator('#vraag-tekst')).toBeVisible();
 await expect(antwoorden).toHaveCount(2);await expect(antwoorden.first()).toContainText('Hey Sofie');
 await expect(page.locator('.vraag-bericht--wacht')).toHaveCount(0);
 // Nieuw gesprek: leeg, en ook na herladen begint het MDK’tje niet opnieuw.
 await nieuwGesprek(page);await expect(page.locator('.vraag-bericht')).toHaveCount(0);
 await page.reload();await expect(page.locator('#vraag-tekst')).toBeVisible();
 await page.waitForTimeout(1500);await expect(page.locator('.vraag-bericht')).toHaveCount(0);
});

// --- Het MDK’tje spreekt eerst (22/12/2026, nr. 7 en 13 van de werklijst) ---------------------------------------------------
// De server rekent de zinnen uit (tests/integration/log-app11.test.mjs); hier gaat het over wat de app ermee doet.
const OPENINGEN=[{soort:'getraind',tekst:'Je deed vandaag Upper A. Wil je weten wat er beter ging?'},{soort:'klaar',tekst:'Upper B staat klaar. Heb je er tijd voor?'},{soort:'later',tekst:'Zeg het maar. Ik kijk mee naar je training en je eten.'}];
const ZIN='.vraag-bericht--assistant:not(.vraag-bericht--wacht) .vraag-tekst';
async function metOpeningen(page){
 const tel={opgevraagd:0,vragen:[]};
 await page.route('**/api/v2/log/opening*',route=>{tel.opgevraagd++;return route.fulfill({json:{ok:true,data:{openingen:OPENINGEN}}});});
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/v2/vraag/chat'))tel.vragen.push(r.postDataJSON());});
 return tel;
}
test('het MDK’tje spreekt eerst: één zin zonder knoppen, elke soort één keer per dag, en de zin gaat enkel met de eerste vraag mee',async({page})=>{
 test.setTimeout(60000);
 const lid=await account('Opening'),tel=await metOpeningen(page);
 await login(page,lid,{welkom:true});await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const zinnen=page.locator(ZIN);
 await expect(zinnen).toHaveText([OPENINGEN[0].tekst]);
 // Enkel de zin: geen knoppen eronder, en de suggesties in het lege veld blijven staan.
 await expect(page.locator('.vraag-bericht button')).toHaveCount(0);await expect(page.locator('#vraag-tips')).toBeVisible();
 await opEenScherm(page,'met het eerste bericht');await noOverflow(page);
 expect(deepseekVerzoeken,'de zin komt van de server, niet van de AI-dienst').toHaveLength(0);
 await expect.poll(async()=>page.locator(ANTWOORD).first().evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
 await page.screenshot({path:'.local/ui-proof/mdktje-opening.png'});
 await page.setViewportSize({width:320,height:568});await opEenScherm(page,'met het eerste bericht op 320x568');await noOverflow(page);await page.setViewportSize({width:390,height:785});
 // Herladen: dezelfde zin, en ze wordt niet opnieuw gevraagd.
 await page.reload();await expect(zinnen).toHaveText([OPENINGEN[0].tekst]);expect(tel.opgevraagd).toBe(1);
 // De eerste vraag neemt de getoonde zin mee, zodat "ja" een antwoord is; de tweede vraag niet meer.
 const veld=page.locator('#vraag-tekst'),verstuur=page.locator('#vraag-verstuur');
 await veld.fill('Ja');await verstuur.click();await expect(page.locator(ANTWOORD)).toHaveCount(2);
 await veld.fill('En morgen?');await verstuur.click();await expect(page.locator(ANTWOORD)).toHaveCount(3);
 expect(tel.vragen.map(v=>v.opening)).toEqual([OPENINGEN[0].tekst,undefined]);
 // Een nieuw gesprek begint met de volgende soort; zijn ze allemaal geweest, dan met de gewone zin.
 await nieuwGesprek(page);await expect(zinnen).toHaveText([OPENINGEN[1].tekst]);
 for(let i=0;i<2;i++){
  await page.goto(`${origin}/app/`);await page.locator('.home-tegel--mdktje').click();
  await expect(zinnen).toHaveText([OPENINGEN[2].tekst]);
 }
});

test('een zin van gisteren blijft niet staan, en zonder toestemming vraagt het MDK’tje eerst of het je logboek mag lezen',async({page})=>{
 test.setTimeout(60000);
 const lid=await account('Gisteren'),tel=await metOpeningen(page),zinnen=page.locator(ZIN);
 await login(page,lid);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await expect(zinnen).toHaveText([OPENINGEN[0].tekst]);
 // Eén minuut voor middernacht: vandaag klopt de zin niet meer.
 await page.evaluate(id=>{const plaats=`mdk2-vraag-${id}`,bewaard=JSON.parse(localStorage.getItem(plaats)),middernacht=new Date();middernacht.setHours(0,0,0,0);bewaard.sinds=middernacht.getTime()-60000;localStorage.setItem(plaats,JSON.stringify(bewaard));},lid.user.id);
 await page.reload();await expect(zinnen).toHaveText([OPENINGEN[1].tekst]);
 // De klant zet het logboek uit: geen zin, geen invoerveld, en er gaat niets naar de AI-dienst.
 check(await lid.db.from('consents').insert({user_id:lid.user.id,data:aiKeuze('ai_vraag',false,randomUUID())}));
 const eerder=tel.opgevraagd;await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('.vraag-toestemming .vraag-tekst')).toContainText(KORTE_VRAAG?'Mag ik je logboek lezen?':VENSTER_TEKST);
 await expect(page.locator('#vraag-form')).toBeHidden();await noOverflow(page);
 await expect(page.locator('#vraag-lijst')).not.toContainText(OPENINGEN[2].tekst);
 expect(deepseekVerzoeken).toHaveLength(0);
 await page.screenshot({path:'.local/ui-proof/mdktje-toestemming.png'});
 // Na zijn ja staat het bericht er meteen, en de keuze is bewaard met de versie en de volledige uitleg van voordien.
 await page.locator('#vraag-aanzetten').click();
 await expect(zinnen).toHaveText([OPENINGEN[2].tekst]);await expect(page.locator('#vraag-form')).toBeVisible();
 expect(tel.opgevraagd).toBeGreaterThan(eerder);
 const keuze=check(await admin.from('consents').select('data').eq('user_id',lid.user.id).order('created_at',{ascending:false}).limit(1))[0].data;
 expect(keuze).toMatchObject({ai_vraag:'ja',versie:AI_VERSIE,bron:'app-chat',venster_tekst:VENSTER_TEKST});
});

// Gesprekken in de databank (beslissing Maxime, 17/11/2026). Vraagt migratie 20261117100000 in de lokale databank.
test('gesprekken: een gesprek staat in de databank, is terug te openen en te verwijderen, en een ander leest het niet',async({page})=>{
 test.setTimeout(60000);
 const proef=await admin.from('mdktje_gesprekken').select('id').limit(1);
 test.skip(Boolean(proef.error),'de tabel mdktje_gesprekken bestaat lokaal nog niet: pas eerst migratie 20261117100000 toe');
 const lid=await account('Lijst');await maakKompasLid(lid);
 await login(page,lid);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst');await expect(veld).toBeVisible();
 await expect(page.locator('#vraag-gesprekken')).toBeHidden();
 await veld.fill('Hoeveel eiwit eet ik best per dag?');await page.locator('#vraag-verstuur').click();await expect(page.locator(ANTWOORD)).toHaveCount(1);
 await expect(page.locator('#vraag-gesprekken')).toBeVisible();await expect(page.locator('#vraag-nieuw')).toBeHidden();
 // In de databank: één gesprek van deze klant, met zijn eerste vraag als titel.
 const bewaard=async()=>check(await admin.from('mdktje_gesprekken').select('titel').eq('user_id',lid.user.id).order('created_at')).map(r=>r.titel);
 await expect.poll(bewaard).toEqual(['Hoeveel eiwit eet ik best per dag?']);
 // Gesprekken is een eigen pagina bovenop de chat (23/12/2026): "‹ Jouw MDK’tje" en ook de terugknop van de telefoon
 // gaan terug naar het gesprek, met wat er stond en wat de klant al typte.
 const terug=page.locator('#vraag-terug'),titel=page.locator('#vraag-paneel h1'),kop=page.locator('.vraag-kop'),beginstand=await page.evaluate(()=>history.length);
 await veld.fill('Nog een vra');await page.locator('#vraag-gesprekken').click();
 await expect(titel).toHaveText('Gesprekken');await expect(titel).toBeFocused();await expect(kop).toBeHidden();await expect(veld).toBeHidden();await expect(page.locator('#vraag-lijst')).toBeHidden();
 await expect(terug).toHaveText('Jouw MDK’tje');await expect(terug).toHaveAttribute('aria-label','Terug naar Jouw MDK’tje');await expect(terug).toHaveAttribute('data-veeg','');
 expect((await terug.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await terug.click();await expect(kop).toBeVisible();await expect(page.locator('.vraag-bericht')).toHaveCount(2);await expect(veld).toHaveValue('Nog een vra');await expect(page.locator('#vraag-gesprekken')).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>history.state?.gesprekken===true)).toBe(false);
 await page.locator('#vraag-gesprekken').click();await expect(titel).toBeVisible();await page.goBack();
 await expect(kop).toBeVisible();await expect(titel).toHaveCount(0);await expect(page).toHaveURL(/vraag\.html$/);await expect(veld).toHaveValue('Nog een vra');
 // De stap stapelt niet op: hoogstens één plaats meer in de geschiedenis.
 expect(await page.evaluate(()=>history.length)).toBeLessThanOrEqual(beginstand+1);
 await veld.fill('');
 // Herladen op die pagina, of er een andere taal kiezen: de klant staat er nog, en terug is weer het gesprek.
 await page.locator('#vraag-gesprekken').click();await expect(titel).toBeVisible();await page.reload();await expect(titel).toHaveText('Gesprekken');await expect(kop).toBeHidden();
 await page.goBack();await expect(kop).toBeVisible();await expect(titel).toHaveCount(0);await expect(page.locator('.vraag-bericht')).toHaveCount(2);
 // Een tweede gesprek via de lijst; het eerste blijft bestaan.
 await page.locator('#vraag-gesprekken').click();await page.locator('#vraag-paneel-nieuw').click();await expect(page.locator('.vraag-bericht')).toHaveCount(0);
 await veld.fill('En wat met cardio?');await page.locator('#vraag-verstuur').click();await expect(page.locator(ANTWOORD)).toHaveCount(1);
 await expect.poll(bewaard).toEqual(['Hoeveel eiwit eet ik best per dag?','En wat met cardio?']);
 await page.locator('#vraag-gesprekken').click();
 await expect(page.locator('.vraag-gesprek')).toHaveCount(2);await expect(page.locator('.vraag-gesprek[aria-current="true"]')).toContainText('En wat met cardio?');
 await noOverflow(page);
 await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),{message:'de lijst laat de pagina niet scrollen'}).toBeLessThanOrEqual(0);
 await page.screenshot({path:'.local/ui-proof/mdktje-gesprekken.png'});
 // Het eerste gesprek opnieuw openen.
 await page.locator('.vraag-gesprek-open',{hasText:'Hoeveel eiwit'}).click();
 await expect(page.locator('.vraag-bericht--user')).toHaveText('Hoeveel eiwit eet ik best per dag?');
 // Verwijderen vraagt een tweede tik.
 await page.locator('#vraag-gesprekken').click();
 const weg=page.locator('.vraag-gesprek',{hasText:'cardio'}).locator('.vraag-gesprek-weg');
 await weg.click();await expect(weg).toHaveText('Zeker?');await expect(page.locator('.vraag-gesprek')).toHaveCount(2);
 await weg.click();await expect(page.locator('.vraag-gesprek')).toHaveCount(1);
 await expect.poll(bewaard).toEqual(['Hoeveel eiwit eet ik best per dag?']);
 // Een andere aangemelde klant leest dit gesprek niet en kan er niets aan wijzigen.
 expect(check(await client.db.from('mdktje_gesprekken').select('id').eq('user_id',lid.user.id))).toEqual([]);
 expect(check(await client.db.from('mdktje_gesprekken').delete().eq('user_id',lid.user.id).select('id'))).toEqual([]);
 await expect.poll(bewaard).toEqual(['Hoeveel eiwit eet ik best per dag?']);
});

test('de kopie zonder naam: schakelaar en kenmerken op Meer, een rij zonder account na een vraag, en niets meer na uitzetten',async({page})=>{
 test.setTimeout(60000);
 const lid=await account('Kopie');await maakKompasLid(lid);
 const merk=`ref-${randomUUID().slice(0,8)}`,rijen=async()=>check(await admin.from(ANONIEM_TABEL).select('*').like('vraag',`%${merk}%`).order('id'));
 try{
  await login(page,lid);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/meer.html?deel=mdktje`);
  // Drie schakelaars voor een Kompas-lid, alle drie aan; de derde is de kopie zonder naam.
  const schakelaars=page.locator('.schakelaar');await expect(schakelaars).toHaveCount(3);
  const kopie=page.locator('[data-toestemming="mdktje_bewaren"]');
  await expect(kopie).toHaveAttribute('aria-checked','true');
  await expect(page.locator('#toestemming-mdktje_bewaren')).toHaveText('MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam');
  // Over jou is sinds 22/12/2026 een eigen deel van Meer: drie velden, invullen hoeft niet, en het zegt wat er met de kopie gebeurt.
  await page.goto(`${origin}/app/meer.html?deel=over-jou`);
  await expect(page.locator('.meer-kenmerken')).toBeVisible();await expect(page.locator('h1')).toHaveText('Over jou');
  await expect(page.locator('.meer-uitleg')).toContainText('zonder je naam');
  for(const veld of ['#kenmerk-geslacht','#kenmerk-jaar','#kenmerk-beroep']){
   const maat=await page.locator(veld).evaluate(el=>({letter:parseFloat(getComputedStyle(el).fontSize),hoogte:el.getBoundingClientRect().height}));
   expect(maat.letter,`${veld}: iOS zoomt niet in`).toBeGreaterThanOrEqual(16);expect(maat.hoogte,veld).toBeGreaterThanOrEqual(44);
  }
  expect((await page.locator('#kenmerken-bewaar').boundingBox()).height).toBeGreaterThanOrEqual(44);
  // Een fout geboortejaar wordt geweigerd met een gewone melding.
  await page.locator('#kenmerk-jaar').fill('99');await page.locator('#kenmerken-bewaar').click();
  await expect(page.locator('#mdk-toasts')).toContainText('Vul je geboortejaar in met vier cijfers');
  await page.locator('#kenmerk-geslacht').selectOption('man');await page.locator('#kenmerk-jaar').fill('1999');await page.locator('#kenmerk-beroep').fill('personal trainer');
  await page.locator('#kenmerken-bewaar').click();
  await expect(page.locator('#mdk-toasts')).toContainText('Bewaard.');
  expect(check(await admin.from('klant_kenmerken').select('geslacht,geboortejaar,beroep').eq('user_id',lid.user.id))).toEqual([{geslacht:'man',geboortejaar:1999,beroep:'personal trainer'}]);
  await expect(page.locator('#kenmerk-beroep')).toHaveValue('personal trainer');
  await noOverflow(page);await page.screenshot({path:'.local/ui-proof/meer-over-jou.png',fullPage:true});
  await page.setViewportSize({width:320,height:640});await noOverflow(page);await page.setViewportSize({width:390,height:785});
  // Een vraag in de chat: er komt één rij bij, met de kenmerken en zonder iets van het account.
  modus='kopie';await page.goto(`${origin}/app/vraag.html`);
  await page.locator('#vraag-tekst').fill(`Ik ben Kopie. Wat mag er anders aan mijn schema? ${merk}`);await page.locator('#vraag-verstuur').click();
  await expect(page.locator(ANTWOORD)).toHaveText(/Antwoord op: Ik ben Kopie\. Wat mag er anders aan mijn schema\?/);
  const eerste=await rijen();expect(eerste).toHaveLength(1);
  const leeftijd=new Date().getFullYear()-1999;
  expect(eerste[0]).toMatchObject({kenmerken:`man, ${leeftijd} jaar, personal trainer`,geslacht:'man',leeftijd,gewicht_kg:null,beroep:'personal trainer',klanttype:'Kompas-lid',beurt:1,vraag:`Ik ben [naam]. Wat mag er anders aan mijn schema? ${merk}`,voorgaand:[],test:false});
  expect(eerste[0].antwoord).toContain('Antwoord op: Ik ben [naam].');
  const tekst=JSON.stringify(eerste[0]);
  for(const geheim of [lid.user.id,lid.email,'Kopie'])expect(tekst.includes(geheim),`de rij bevat ${geheim} niet`).toBe(false);
  // Naar de AI-dienst gaat niets van de kenmerken.
  expect(JSON.stringify(deepseekVerzoeken[0].body)).not.toContain('personal trainer');
  // De klant zet de kopie uit: Over jou blijft (het kiest ook het figuur na de training), maar zegt niets meer over
  // een kopie, en een nieuwe vraag laat geen rij achter.
  await page.goto(`${origin}/app/meer.html?deel=mdktje`);
  await page.locator('[data-toestemming="mdktje_bewaren"]').click();
  await expect(page.locator('[data-toestemming="mdktje_bewaren"]')).toHaveAttribute('aria-checked','false');
  await expect(page.locator('[data-toestemming="mdktje_bewaren"]')).toBeEnabled();
  await page.goto(`${origin}/app/meer.html?deel=over-jou`);
  await expect(page.locator('#kenmerk-beroep')).toHaveValue('personal trainer');await expect(page.locator('.meer-uitleg')).not.toContainText('zonder je naam');
  await page.goto(`${origin}/app/vraag.html`);await expect(page.locator(KOPKNOP)).toBeVisible();await nieuwGesprek(page);
  await page.locator('#vraag-tekst').fill(`En nu, zonder kopie? ${merk}`);await page.locator('#vraag-verstuur').click();
  await expect(page.locator(ANTWOORD).last()).toHaveText(/Antwoord op: En nu, zonder kopie\?/);
  expect(await rijen()).toHaveLength(1);
 }finally{check(await admin.from(ANONIEM_TABEL).delete().like('vraag',`%${merk}%`));}
});

test('een klant in begeleiding heeft op Meer de schakelaars van het MDK’tje en het blok Over jou; zet hij zijn doelen en logboek uit, dan gaan ze niet mee',async({page})=>{
 test.setTimeout(60000);
 const merk=`ref-${randomUUID().slice(0,8)}`,kopieen=async()=>check(await admin.from(ANONIEM_TABEL).select('*').like('vraag',`%${merk}%`).order('id'));
 try{
  await login(page,zonderKompas);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/meer.html?deel=mdktje`);
  // Dezelfde drie schakelaars als een Kompas-lid, alle drie aan.
  await expect(page.locator('.schakelaar')).toHaveCount(3);
  await expect(page.locator('.meer-toestemmingen .meer-rij-naam')).toHaveText(['AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)','MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)','MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam']);
  for(const naam of ['ai_vraag','mdktje_bewaren'])await expect(page.locator(`[data-toestemming="${naam}"]`)).toHaveAttribute('aria-checked','true');
  await noOverflow(page);await page.setViewportSize({width:320,height:640});await noOverflow(page);
  // Beeldbewijs op het smalste scherm: de drie schakelaars in het midden van het beeld, zodra ze volledig getekend zijn.
  await page.evaluate(()=>document.querySelector('.meer-toestemmingen').scrollIntoView({block:'center'}));
  await expect.poll(()=>page.evaluate(()=>{let el=document.querySelector('.meer-toestemmingen .meer-rij-naam');for(;el;el=el.parentElement)if(Number(getComputedStyle(el).opacity)<1)return false;return true;})).toBe(true);
  await page.screenshot({path:'.local/ui-proof/meer-schakelaars-320.png'});await page.setViewportSize({width:390,height:785});
  // Over jou staat er ook voor deze klant, langs zijn eigen rij op Meer; de terugknop gaat terug naar de rijen.
  await page.goto(`${origin}/app/meer.html`);await page.locator('[data-rij="over-jou"]').click();
  for(const veld of ['#kenmerk-geslacht','#kenmerk-jaar','#kenmerk-beroep'])await expect(page.locator(veld)).toBeVisible();
  await page.locator('#meer-terug').click();await expect(page.locator('.meer-rij')).toHaveCount(6);
  // De kopie zonder naam zegt bij deze klant dat hij in begeleiding is.
  modus='kopie';await page.goto(`${origin}/app/vraag.html`);await expect(page.locator('#vraag-tekst')).toBeVisible();
  if(await page.locator(KOPKNOP).isVisible())await nieuwGesprek(page);
  await page.locator('#vraag-tekst').fill(`Wat eet ik best na een training? ${merk}`);await page.locator('#vraag-verstuur').click();
  await expect(page.locator(ANTWOORD).last()).toHaveText(/Antwoord op: Wat eet ik best na een training\?/);
  const rij=await kopieen();expect(rij).toHaveLength(1);
  expect(rij[0]).toMatchObject({klanttype:'begeleiding',met_voorstel:false,masterprompt:MASTERPROMPT_VERSIE});
  for(const geheim of [zonderKompas.user.id,zonderKompas.email])expect(JSON.stringify(rij[0]).includes(geheim)).toBe(false);
  // Hij zet de schakelaar van het MDK’tje uit. Sinds 26/11/2026 staat het MDK’tje dan helemaal uit (vroeger ging de
  // vraag dan zonder feiten weg): het MDK’tje vraagt in één korte zin of het je logboek mag lezen, met een knop,
  // en er gaat niets naar de AI-dienst.
  await page.goto(`${origin}/app/meer.html?deel=mdktje`);
  await page.locator('[data-toestemming="ai_vraag"]').click();
  // De schakelaar is weer bruikbaar zodra de keuze bewaard is; pas dan gaat de test naar een andere pagina.
  await expect(page.locator('[data-toestemming="ai_vraag"]')).toBeEnabled();
  await expect(page.locator('[data-toestemming="ai_vraag"]')).toHaveAttribute('aria-checked','false');
  modus='feiten';deepseekVerzoeken=[];
  await page.goto(`${origin}/app/vraag.html`);
  await expect(page.locator('#vraag-aanzetten')).toHaveText('MDK’tje aanzetten');
  await expect(page.locator('.vraag-toestemming .vraag-tekst')).toHaveText(KORTE_VRAAG?'Mag ik je logboek lezen? Dan denk ik mee over je training en je eten. Je logboek gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.':VENSTER_TEKST);
  // Bij de korte vraag staat de volledige uitleg, met wat de knop precies aanzet, achter "Lees meer".
  if(KORTE_VRAAG){await expect(page.locator('#vraag-toestemming-volledig')).toBeHidden();await page.locator('#vraag-toestemming-meer').click();}
  else await expect(page.locator('#vraag-toestemming-meer')).toHaveCount(0);
  await expect(page.locator('#vraag-toestemming-volledig')).toContainText('MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)');
  await expect(page.locator('#vraag-form')).toBeHidden();
  expect(deepseekVerzoeken,'zonder toestemming gaat er niets naar de AI-dienst').toHaveLength(0);
  // De kopie zonder naam zet hij even makkelijk uit.
  await page.goto(`${origin}/app/meer.html?deel=mdktje`);
  await page.locator('[data-toestemming="mdktje_bewaren"]').click();
  await expect(page.locator('[data-toestemming="mdktje_bewaren"]')).toHaveAttribute('aria-checked','false');
 }finally{check(await admin.from(ANONIEM_TABEL).delete().like('vraag',`%${merk}%`));}
});

// --- de animaties van het MDK’tje op het beginscherm (18/11/2026) --------------------------------------------------
const kaartBotje=page=>page.locator('.home-tegel--mdktje .mdktje');
async function kompasLid(naam){const lid=await account(naam);await maakKompasLid(lid);return lid;}
// Voor een bewijsbeeld: de kaart staat helemaal in beeld en is klaar met in beeld komen.
async function kaartInBeeld(page){
 const kaart=page.locator('.home-tegel--mdktje');await kaart.scrollIntoViewIfNeeded();
 await expect.poll(async()=>kaart.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
}
test('het MDK’tje op het beginscherm: ’s ochtends met een tas koffie, ’s nachts ligt het te slapen, overdag staat het in rust',async({page})=>{
 test.setTimeout(60000);
 const lid=await kompasLid('Ochtend');
 await login(page,lid);await page.setViewportSize({width:390,height:785});
 await klokOp(page,7,30);await page.goto(`${origin}/app/`);
 const botje=kaartBotje(page);
 await expect(botje).toHaveAttribute('data-stand','ochtend');await expect(botje).toHaveAttribute('data-fase','stand');
 await expect(botje.locator('.mdktje-koffie')).toHaveCount(1);
 expect(await botje.locator('.mdktje-a-nip').evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-nip');
 expect(Math.round((await botje.boundingBox()).width)).toBe(78);
 await nietAfgesneden(page,'.home-tegel--mdktje .mdktje-hand');await noOverflow(page);
 await kaartInBeeld(page);await page.screenshot({path:'.local/ui-proof/mdktje-kaart-ochtend.png'});
 // Na 22 uur ligt het op zijn zij te slapen, met zzz boven zijn hoofd. Het blijft slapen: geen tussendoortjes.
 await klokOp(page,23,30);await page.reload();
 await expect(botje).toHaveAttribute('data-stand','laat');
 await expect(botje.locator('.mdktje-h-lig')).toHaveCount(1);await expect(botje.locator('.mdktje-z')).toHaveCount(3);
 expect(await botje.locator('.mdktje-z').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-z');
 await nietAfgesneden(page,'.home-tegel--mdktje .mdktje-zzz');await noOverflow(page);
 await kaartInBeeld(page);await page.waitForTimeout(1600);await page.screenshot({path:'.local/ui-proof/mdktje-kaart-laat.png'});
 // Overdag: de rust, met beide armen naast zich.
 await klokOp(page,14);await page.reload();
 await expect(botje).toHaveAttribute('data-stand','rust');await expect(botje.locator('.mdktje-a-hang')).toHaveCount(2);
 // De kaart blijft een gewone link naar de chat.
 await expect(page.locator('.home-tegel--mdktje')).toHaveAttribute('href','/app/vraag.html');
});

test('het MDK’tje op het beginscherm viert een record met confetti en keert daarna terug naar zijn rust',async({page})=>{
 test.setTimeout(60000);
 const lid=await kompasLid('Record');
 await login(page,lid);await page.setViewportSize({width:390,height:785});await klokOp(page,14);
 await page.addInitScript(()=>{if(!sessionStorage.getItem('mdk2-test-record')){sessionStorage.setItem('mdk2-test-record','1');sessionStorage.setItem('mdk2-workout-records',JSON.stringify([{naam:'Bench Press',tekst:'82,5 kg × 5'}]));}});
 await page.goto(`${origin}/app/?workout=opgeslagen`);
 await expect(page.locator('.home-workout-records')).toContainText('Nieuw record');
 const botje=kaartBotje(page);
 await expect(botje).toHaveAttribute('data-stand','record');await expect(botje).toHaveAttribute('data-fase','stand');
 await expect(botje.locator('.mdktje-c')).toHaveCount(12);await expect(botje.locator('.mdktje-l-spring')).toHaveCount(1);
 expect(await botje.locator('.mdktje-c').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-confetti');
 await nietAfgesneden(page,'.home-tegel--mdktje .mdktje-confetti');await noOverflow(page);
 // Het bewijsbeeld op een moment dat het figuurtje naar voren kijkt (het draait rond zijn as).
 await kaartInBeeld(page);
 await expect.poll(async()=>botje.locator('.mdktje-houding').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a),{intervals:[30],timeout:4000}).toBeGreaterThan(0.97);
 await page.screenshot({path:'.local/ui-proof/mdktje-kaart-record.png'});
 await expect(botje).toHaveAttribute('data-stand','rust',{timeout:10000});await expect(botje.locator('.mdktje-c')).toHaveCount(0);
 // Zonder record, maar wel na een workout: spierballen.
 await page.goto(`${origin}/app/?workout=opgeslagen`);
 await expect(page.locator('.home-workout-confirmed')).toBeVisible();await expect(page.locator('.home-workout-records')).toHaveCount(0);
 await expect(botje).toHaveAttribute('data-stand','workout');await expect(botje.locator('.mdktje-a-pomp')).toHaveCount(2);
 // Een volgend record viert hij anders (25/11/2026): de uitwerkingen van een scenario komen om de beurt.
 await page.evaluate(()=>sessionStorage.setItem('mdk2-workout-records',JSON.stringify([{naam:'Squat',tekst:'100 kg × 5'}])));
 await page.goto(`${origin}/app/?workout=opgeslagen`);
 await expect(botje).toHaveAttribute('data-scenario','record');await expect(botje).toHaveAttribute('data-stand','record-stang');
 await expect(botje.locator('.mdktje-c')).toHaveCount(0);await expect(botje.locator('.mdktje-l-druk')).toHaveCount(1);
 await kaartInBeeld(page);await expect(botje).toHaveAttribute('data-fase','stand');await page.waitForTimeout(500);
 await page.screenshot({path:'.local/ui-proof/mdktje-kaart-record-stang.png'});
 expect(JSON.parse(await page.evaluate(()=>localStorage.getItem('mdk2-mdktje-beurt')))).toMatchObject({record:1,workout:0});
});

test('het MDK’tje op het beginscherm reageert één keer per dag op de check-in, en bij minder beweging staat het stil',async({page})=>{
 test.setTimeout(60000);
 const lid=await kompasLid('Checkin');
 await login(page,lid);await page.setViewportSize({width:390,height:785});
 const vandaag=await klokOp(page,14);
 check(await admin.from('daily_logs').insert({user_id:lid.user.id,log_date:vandaag,request_id:randomUUID(),data:{energie:7}}));
 try{
  await page.goto(`${origin}/app/`);
  const botje=kaartBotje(page);
  await expect(botje).toHaveAttribute('data-stand','checkin');await expect(botje.locator('.mdktje-vink')).toHaveCount(1);
  await expect(botje).toHaveAttribute('data-stand','rust',{timeout:10000});
  expect(JSON.parse(await page.evaluate(id=>localStorage.getItem(`mdk2-mdktje-gezien-${id}`),lid.user.id))).toEqual({dag:vandaag,namen:['checkin'],feedback:null});
  // Een tweede bezoek op dezelfde dag: het vinkje komt niet opnieuw.
  await page.reload();
  await expect(page.locator('.home-tegel--dagboek')).toContainText('Ingevuld');await expect(page.locator('.home-tegel--dagboek .home-vink')).toHaveCount(1);
  await expect(botje).toHaveAttribute('data-stand',/^rust(-kijk)?$/);await page.waitForTimeout(1200);
  await expect(botje).toHaveAttribute('data-stand',/^rust(-kijk)?$/);await expect(botje.locator('.mdktje-vink')).toHaveCount(0);
  // Drie dagen na elkaar een check-in: een vlammetje (dat gaat voor op het vinkje).
  check(await admin.from('daily_logs').insert([1,2].map(n=>({user_id:lid.user.id,log_date:dagEerder(vandaag,n),request_id:randomUUID(),data:{energie:7}}))));
  await page.reload();
  await expect(botje).toHaveAttribute('data-stand','reeks');await expect(botje.locator('.mdktje-vlam')).toHaveCount(1);
  // Minder beweging: het figuurtje staat stil in zijn basis, zonder animatie en zonder eenmalige stand.
  await page.evaluate(id=>localStorage.removeItem(`mdk2-mdktje-gezien-${id}`),lid.user.id);
  await page.emulateMedia({reducedMotion:'reduce'});await page.reload();
  await expect(botje).toHaveAttribute('data-stand',/^rust(-kijk)?$/);await expect(botje).toHaveAttribute('data-fase','stand');
  expect(await botje.locator('.mdktje-lijf').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  await page.waitForTimeout(1500);await expect(botje).toHaveAttribute('data-stand',/^rust(-kijk)?$/);
 }finally{check(await admin.from('daily_logs').delete().eq('user_id',lid.user.id));}
});

// --- Loggen en trainen via de chat (24/11/2026, wens van Maxime) ---------------------------------------------------
test('wie het MDK’tje opent, begint een nieuw gesprek; herladen houdt het lopende gesprek en het vorige staat onder Gesprekken',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Nieuw');
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 // Een nieuw gesprek toont de twee suggesties in het lege invoerveld (27/11/2026: geen knoppen meer boven de chat).
 await expect(page.locator('#vraag-tips button')).toHaveText(['log eten','sport']);
 for(const knop of await page.locator('#vraag-tips button').all())expect((await knop.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await opEenScherm(page,'nieuw gesprek met de snelle keuzes');
 await page.locator('#vraag-tekst').fill('Hoeveel eiwit per dag?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveText(/Antwoord op: Hoeveel eiwit per dag\?/);
 await expect(page.locator('#vraag-tips')).toBeHidden();
 await expect(page.locator('#vraag-gesprekken')).toBeVisible();
 // Herladen: het gesprek staat er nog.
 await page.reload();await expect(page.locator('.vraag-bericht')).toHaveCount(2);
 // Opnieuw openen (een tik op de tegel is een gewone navigatie): een leeg gesprek, het vorige staat in de lijst.
 await page.goto(`${origin}/app/`);await page.locator('a.home-tegel--mdktje, a[href="/app/vraag.html"]').first().click();
 await expect(page.locator('#vraag-tekst')).toBeVisible();await expect(page.locator('.vraag-bericht')).toHaveCount(0);
 await expect(page.locator('#vraag-tips')).toBeVisible();
 await page.locator('#vraag-gesprekken').click();
 await expect(page.locator('.vraag-gesprek-open strong')).toHaveText(['Hoeveel eiwit per dag?']);
});

test('eten loggen via de chat: het MDK’tje zet de producten klaar, de klant verschuift de gram en voegt zelf toe',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Eter');
 const AI={name:'Sandwiches met kipfilet',confidence:'medium',note:'',items:[{name:'Sandwich',grams:120,kcal:300,eiwit:10,vet:5,kh:50,vezels:3},{name:'Kipfilet',grams:60,kcal:66,eiwit:13,vet:1,kh:1,vezels:0}]};
 const maaltijdVerzoeken=[];
 await page.route('**/api/v2/ai/meal',route=>{maaltijdVerzoeken.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,data:AI}});});
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await page.locator('#vraag-tekst').fill('Ik at net 2 sandwiches met kipfilet');await page.locator('#vraag-verstuur').click();
 // Het antwoord draagt de kaart, en het blad met de porties opent meteen.
 const kaart=page.locator('.vraag-voeding').last(),blad=page.locator('#meal-text-dialog');
 await expect(kaart).toHaveAttribute('data-stand','open');
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Ik zet het voor je klaar. Kijk de porties na en voeg het toe aan je dag.');
 await expect(blad).toBeVisible();
 await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Sandwich','Kipfilet']);
 expect(maaltijdVerzoeken.map(v=>v.text)).toEqual(['2 sandwiches met kipfilet']);
 await expect(blad.locator('.photo-meal.selected')).toHaveText('Lunch');
 await expect(blad.locator('#meal-text-total')).toHaveText('366 kcal');
 await page.waitForTimeout(400);await page.screenshot({path:'.local/ui-proof/mdktje-eten-porties.png'});
 // Nog niets in het logboek: alleen "Toevoegen aan dag" bewaart.
 const rijen=async()=>check(await admin.from('nutrition_logs').select('log_date,data').eq('user_id',klant.user.id));
 expect(await rijen()).toEqual([]);
 // De klant schuift de kipfilet van 60 naar 120 gram: de waarden schalen mee.
 await blad.locator('input[type=number][data-item="1"][data-field="grams"]').fill('120');
 await expect(blad.locator('[data-ingredient="1"] [data-kcal]')).toHaveText('132 kcal');
 await expect(blad.locator('#meal-text-total')).toHaveText('432 kcal');
 expect(await blad.locator('input[type=range][data-item="1"]').count(),'de schuif voor de gram staat er').toBe(1);
 await blad.locator('#meal-text-save').click();
 await expect(blad).toBeHidden();
 await expect(kaart).toHaveAttribute('data-stand','gelogd');
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Toegevoegd aan je dag');
 await expect(kaart.locator('.vraag-actie-regel')).toHaveText('Lunch · Sandwiches met kipfilet · 432 kcal · 36 g eiwit');
 const [rij]=await rijen();
 expect(rij.data.maaltijd).toBe('lunch');expect(rij.data.items.map(i=>[i.name,i.grams,i.kcal])).toEqual([['Sandwich',120,300],['Kipfilet',120,132]]);
 await noOverflow(page);await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-eten-gelogd.png'});
 // In het vervolg van het gesprek weet het model wat er echt gelogd is.
 await page.locator('#vraag-tekst').fill('En nu?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD).last()).toHaveText(/Antwoord op: En nu\?/);
 expect(deepseekVerzoeken.at(-1).body.messages.at(-2).content).toBe('Ik zet het voor je klaar. Kijk de porties na en voeg het toe aan je dag.\n[Voeding gelogd door de klant: lunch, Sandwiches met kipfilet, 432 kcal, 36 g eiwit]');
 // De snelle keuze opent hetzelfde blad, leeg, zonder dat er een vraag naar de assistent gaat.
 const vragen=deepseekVerzoeken.length;
 await page.goto(`${origin}/app/vraag.html`);await page.locator('[data-snel="voeding"]').click();
 await expect(blad.locator('#meal-text-input')).toBeVisible();await expect(page.locator('.vraag-voeding .vraag-voorstel-ja')).toHaveText('Beschrijven');
 expect(deepseekVerzoeken.length).toBe(vragen);
});

// Twee kaarten na elkaar (23/12/2026): sluit de klant het blad terwijl de eerste maaltijd nog bewaard wordt, dan staat ze op
// haar eigen kaart, en blijft het blad van de tweede staan. Een lijst hoort altijd bij haar eigen beschrijving.
test('eten loggen via de chat: het blad sluiten terwijl het bewaart, en intussen een andere maaltijd nakijken',async({page})=>{
 test.setTimeout(90000);
 const klant=await account('Twee'),eten=(name,item,kcal)=>({ok:true,data:{name,confidence:'medium',note:'',items:[{name:item,grams:100,kcal,eiwit:10,vet:5,kh:20,vezels:1}]}}),teksten=[];
 await page.route('**/api/v2/ai/meal',route=>{const {text}=route.request().postDataJSON();teksten.push(text);return route.fulfill({json:text.includes('sandwiches')?eten('Sandwiches met kipfilet','Sandwich',300):eten('Yoghurt','Yoghurt',120)});});
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const kaarten=page.locator('.vraag-voeding'),blad=page.locator('#meal-text-dialog'),titel=blad.locator('h2'),namen=blad.locator('.photo-ingredient strong'),terug=blad.locator('.blad-terug');
 const rijen=async()=>check(await admin.from('nutrition_logs').select('data').eq('user_id',klant.user.id).order('id')).map(r=>`${r.data.maaltijd}: ${r.data.name}`);
 const zeg=async tekst=>{await page.locator('#vraag-tekst').fill(tekst);await page.locator('#vraag-verstuur').click();};
 await zeg('Ik at net 2 sandwiches met kipfilet');await expect(namen).toHaveText(['Sandwich']);
 // Een stap terug is de beschrijving, daarna het gesprek. De lijst wacht erachter, zonder een nieuwe aanvraag.
 await expect(terug).toHaveText('Wat heb je gegeten?');await terug.click();await expect(titel).toHaveText('Wat heb je gegeten?');await expect(terug).toHaveCount(0);await page.keyboard.press('Escape');await expect(blad).toBeHidden();
 await kaarten.first().getByRole('button',{name:'Porties nakijken'}).click();await expect(titel).toHaveText('Klopt dit?');expect(teksten).toHaveLength(1);
 // Bewaren, en meteen dicht.
 const log=await houTegen(page,url=>/\/log\/save$|\/rest\/v1\/nutrition_logs$/.test(url.pathname));
 await blad.locator('#meal-text-save').click();await expect(terug).toBeDisabled();await blad.locator('[data-sluit]').click();await expect(blad).toBeHidden();
 await expect(kaarten.first()).toHaveAttribute('data-stand','open');
 await zeg('en ook nog een kom yoghurt');await expect(namen).toHaveText(['Yoghurt']);
 log.los();await expect(kaarten.first()).toHaveAttribute('data-stand','gelogd');await expect(kaarten.first().locator('.vraag-actie-regel')).toHaveText('Lunch · Sandwiches met kipfilet · 300 kcal · 10 g eiwit');
 await expect(blad).toBeVisible();await expect(titel).toHaveText('Klopt dit?');await expect(namen).toHaveText(['Yoghurt']);await expect(kaarten.last()).toHaveAttribute('data-stand','open');
 // De tweede mislukt met het blad al dicht: de fout staat in het gesprek, en de kaart blijft klaarstaan met dezelfde lijst.
 log.hou();await blad.locator('#meal-text-save').click();await blad.locator('[data-sluit]').click();await expect(blad).toBeHidden();log.faal();
 await expect(page.locator('#vraag-fout')).toHaveText(/^Nog niet opgeslagen: /);await expect(kaarten.last()).toHaveAttribute('data-stand','open');expect(await rijen()).toEqual(['lunch: Sandwiches met kipfilet']);
 log.hou();log.los();await kaarten.last().getByRole('button',{name:'Porties nakijken'}).click();await expect(namen).toHaveText(['Yoghurt']);await expect(blad.locator('#meal-text-message')).toHaveText('');
 await blad.locator('#meal-text-save').click();await expect(blad).toBeHidden();await expect(kaarten.last()).toHaveAttribute('data-stand','gelogd');
 expect(await rijen()).toEqual(['lunch: Sandwiches met kipfilet','snack: Yoghurt']);expect(teksten).toEqual(['2 sandwiches met kipfilet','een kom yoghurt']);
});

test('eten loggen via de chat: kwam het antwoord niet aan, dan geeft een andere portie opnieuw bewaren één maaltijd',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Kwijt');await page.route('**/api/v2/ai/meal',route=>route.fulfill({json:{ok:true,data:{name:'Yoghurt',confidence:'medium',note:'',items:[{name:'Yoghurt',grams:100,kcal:120,eiwit:10,vet:5,kh:20,vezels:1}]}}}));
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const blad=page.locator('#meal-text-dialog'),bewaar=blad.locator('#meal-text-save'),rijen=async()=>check(await admin.from('nutrition_logs').select('data').eq('user_id',klant.user.id)).map(r=>r.data.items.map(i=>`${i.name} ${i.grams}`).join(', '));
 // Deze server heeft geen eigen weg voor logs: de app schrijft dan zelf in de databank.
 await antwoordKwijt(page,url=>url.pathname.endsWith('/rest/v1/nutrition_logs'));
 await page.locator('#vraag-tekst').fill('Ik at net een kom yoghurt');await page.locator('#vraag-verstuur').click();await expect(blad.locator('.photo-ingredient strong')).toHaveText(['Yoghurt']);
 await bewaar.click();await expect(blad.locator('#meal-text-message')).toHaveText(/^Nog niet opgeslagen: /);expect(await rijen()).toEqual(['Yoghurt 100']);
 await blad.locator('input[type=number][data-item="0"][data-field="grams"]').fill('150');await bewaar.click();await expect(blad).toBeHidden();
 await expect(page.locator('.vraag-voeding').first()).toHaveAttribute('data-stand','gelogd');expect(await rijen()).toEqual(['Yoghurt 150']);
});

test('trainen via de chat: workout kiezen, oefening per oefening, afronden met het blad van de figuur, de records en het totale volume',async({page})=>{
 test.setTimeout(90000);
 const klant=await account('Trainer'),programmaId=`mdktje-${randomUUID()}`,dag=vandaagBrussel();
 check(await admin.from('programs').insert({user_id:klant.user.id,data:{program_id:programmaId,program_name:'Upper Lower',description:'',status:'actief',workouts:[
  {workout_id:'w1',workout_name:'Upper A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_001','Bench Press (Barbell)',{weight_target_kg:60}),oefening('ex_016','Lat Pulldown')]},
  {workout_id:'w2',workout_name:'Lower A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_002','Squat (Barbell)')]}]}}));
 const vorigeSet=n=>({exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:n,reps:8,weight_kg:60,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''});
 check(await admin.from('workout_logs').insert({user_id:klant.user.id,log_date:dagEerder(dag,7),request_id:randomUUID(),data:{datum:dagEerder(dag,7),program_id:programmaId,workout_id:'w1',workout_name:'Upper A',sets:[1,2,3].map(vorigeSet)}}));
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 await page.locator('#vraag-tekst').fill('Ik ga nu trainen, wat moet ik doen?');await page.locator('#vraag-verstuur').click();
 const kaart=page.locator('.vraag-training').last();
 await expect(page.locator(ANTWOORD).last().locator('.vraag-tekst')).toHaveText('Kies je training. Ik loop de oefeningen met je door.');
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Welke training doe je?');
 await expect(kaart.locator('.vraag-actie-keuze strong')).toHaveText(['Upper A','Lower A']);
 await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-training-keuze.png'});
 await kaart.locator('.vraag-actie-keuze',{hasText:'Upper A'}).click();
 // Oefening 1: het doel, de vorige keer en de sets.
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Upper A · oefening 1 van 2');
 await expect(kaart.locator('.vraag-oefening-naam')).toHaveText('Bench Press (Barbell)');
 await expect(kaart.locator('.vraag-actie-vorige')).toHaveText('Vorige keer: 60 kg × 8 / 60 kg × 8 / 60 kg × 8');
 await expect(kaart.locator('.vraag-set')).toHaveCount(3);
 const klein=await kaart.locator('.vraag-set-veld').evaluateAll(n=>n.filter(el=>parseFloat(getComputedStyle(el).fontSize)<16||el.getBoundingClientRect().height<43.5).length);
 expect(klein,'elk veld minstens 16 px letter en 44 px hoog').toBe(0);
 await kaart.getByRole('button',{name:'Zelfde als vorige keer'}).click();
 await expect(kaart.locator('.vraag-actie-volume')).toHaveText('Volume tot nu: 1.440 kg');
 await kaart.locator('.vraag-set').first().locator('[data-veld="kg"]').fill('70');
 await expect(kaart.locator('.vraag-actie-volume')).toHaveText('Volume tot nu: 1.520 kg');
 await noOverflow(page);await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-training-oefening.png'});
 // Wat ingevuld is, staat in dezelfde opslag als de workoutpagina.
 const staat=await page.evaluate(sleutel=>JSON.parse(localStorage.getItem(sleutel)),`mdk2-wo-${klant.user.id}-${programmaId}-w1-${dag}`);
 expect(staat.sets['0_ex_001'].map(s=>[s.kg,s.reps])).toEqual([['70','8'],['60','8'],['60','8']]);
 await kaart.getByRole('button',{name:'Volgende oefening'}).click();
 await expect(kaart.locator('.vraag-actie-kop')).toHaveText('Upper A · oefening 2 van 2');
 await expect(kaart.locator('.vraag-actie-vorige')).toHaveText('Nog geen registratie');
 // Een onmogelijke waarde: de melding noemt de oefening en de set, er wordt niets bewaard.
 await kaart.locator('.vraag-set').first().locator('[data-veld="kg"]').fill('40');await kaart.locator('.vraag-set').first().locator('[data-veld="reps"]').fill('tien');
 await kaart.getByRole('button',{name:'Training afronden'}).click();
 await expect(kaart.locator('.vraag-actie-fout').last()).toHaveText('Lat Pulldown, set 1: Typ de herhalingen als een heel getal, bijvoorbeeld 10.');
 const logs=async()=>check(await admin.from('workout_logs').select('log_date,data').eq('user_id',klant.user.id).eq('log_date',dag));
 expect(await logs()).toEqual([]);
 await kaart.locator('.vraag-set').first().locator('[data-veld="reps"]').fill('10');
 await kaart.getByRole('button',{name:'Training afronden'}).click();
 // Het blad: de figuur, het record op de bench press en het totale volume.
 const blad=page.locator('#mdktje-klaar');
 await expect(blad).toBeVisible();
 await expect(blad.locator('#klaar-titel')).toHaveText('Upper A');
 await expect(blad.locator('.klaar-aantal')).toHaveText('2 oefeningen gedaan');
 await expect(blad.locator('.klaar-volume')).toHaveText('Totaal volume 1.920 kg');
 await expect(blad.locator('.spierkaart svg')).toHaveCount(2);
 await expect(blad.locator('.klaar-record strong')).toHaveText(['Bench Press (Barbell)']);
 await expect(blad.locator('.klaar-record-regel[data-soort="gewicht"]')).toContainText('70 kg');
 // De knop Klaar staat vast onderaan het venster (1/12/2026): ze staat in beeld, ook als het venster schuift.
 expect(await blad.evaluate(el=>{const r=el.getBoundingClientRect(),k=el.querySelector('#klaar-knop').getBoundingClientRect();return k.top>=r.top&&k.bottom<=Math.min(r.bottom,innerHeight)+1;}),'de knop Klaar staat in beeld').toBe(true);
 await page.waitForTimeout(1200);await page.screenshot({path:'.local/ui-proof/mdktje-training-klaar.png'});
 await blad.locator('#klaar-knop').click();await expect(blad).toBeHidden();
 await expect(kaart).toHaveAttribute('data-stand','klaar');
 await expect(page.locator('.vraag-training').last().locator('.vraag-actie-regel')).toHaveText('Upper A · 4 sets · 1.920 kg volume');
 const [log]=await logs();
 expect(log.data.workout_name).toBe('Upper A');expect(log.data.sets.map(s=>[s.exercise_id,s.set_num,s.weight_kg,s.reps])).toEqual([['ex_001',1,70,8],['ex_001',2,60,8],['ex_001',3,60,8],['ex_016',1,40,10]]);
 await page.waitForTimeout(300);await page.screenshot({path:'.local/ui-proof/mdktje-training-gelogd.png'});
 // Het totale volume staat ook op Progressie: als som van de laatste 30 dagen, en bij elke vorige training.
 await page.goto(`${origin}/app/progressie.html?deel=training`);
 await expect(page.locator('.prog-feiten dd').first()).toHaveText('3.360 kg');
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=trainingen`);
 await expect(page.locator('.prog-vak a.prog-rij').first()).toContainText('4 sets, 1.920 kg');
 // De snelle keuze start hetzelfde zonder de assistent; de workout van vandaag is al afgerond.
 const vragen=deepseekVerzoeken.length;
 await page.goto(`${origin}/app/vraag.html`);await page.locator('[data-snel="training"]').click();
 await page.locator('.vraag-actie-keuze',{hasText:'Upper A'}).click();
 await expect(page.locator('.vraag-training .vraag-actie-regel')).toHaveText('Deze training is vandaag al afgerond.');
 expect(deepseekVerzoeken.length).toBe(vragen);
});

// --- feestdagen (25/11/2026) ------------------------------------------------------------------------------------------
test('op Kerstmis draagt het MDK’tje een kerstmuts in de sneeuw, op de tegel en in de chat, en speelt het één keer de animatie van de dag',async({page})=>{
 test.setTimeout(90000);
 const lid=await kompasLid('Kerst');
 await login(page,lid);await page.setViewportSize({width:390,height:785});
 const vandaag=await klokOpDag(page,12,25);
 expect(vandaag.slice(5)).toBe('12-25');
 await page.goto(`${origin}/app/`);
 const botje=kaartBotje(page);
 await expect(botje).toHaveAttribute('data-feest','kerst');
 // Eén keer de animatie van de dag (een cadeau of een bel in de hand, volgens het jaar), de muts blijft op.
 await expect(botje).toHaveAttribute('data-scenario',/^feest-kerst(-bel)?$/);await expect(botje).toHaveAttribute('data-fase','stand');
 await expect(botje.locator('.mdktje-draagt .mdktje-rood')).toHaveCount(1);await expect(botje.locator('.mdktje-vlok')).toHaveCount(6);
 expect(await botje.locator('.mdktje-vlok').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-vlok');
 expect(await botje.locator('.mdktje-draagt .mdktje-rood').evaluate(el=>getComputedStyle(el).fill)).toBe('rgb(229, 72, 77)');
 await nietAfgesneden(page,'.home-tegel--mdktje .mdktje-draagt');await noOverflow(page);
 await kaartInBeeld(page);await page.waitForTimeout(600);
 await page.screenshot({path:'.local/ui-proof/mdktje-feest-kerst-animatie.png'});
 // Daarna staat hij in zijn rust, nog altijd met de muts op en in de sneeuw.
 await expect(botje).toHaveAttribute('data-scenario','rust',{timeout:10000});await expect(botje).toHaveAttribute('data-fase','stand');
 await expect(botje.locator('.mdktje-draagt .mdktje-rood')).toHaveCount(1);await expect(botje.locator('.mdktje-vlok')).toHaveCount(6);
 await page.screenshot({path:'.local/ui-proof/mdktje-feest-kerst.png'});
 expect(JSON.parse(await page.evaluate(id=>localStorage.getItem(`mdk2-mdktje-gezien-${id}`),lid.user.id))).toEqual({dag:vandaag,namen:['feestdag'],feedback:null});
 // Een tweede bezoek dezelfde dag: de animatie van de dag komt niet opnieuw, de muts staat er nog.
 await page.reload();
 await expect(botje).toHaveAttribute('data-feest','kerst');await expect(botje).toHaveAttribute('data-scenario','rust');
 await page.waitForTimeout(1200);await expect(botje).not.toHaveAttribute('data-scenario',/^feest-kerst/);
 // In de chat draagt het figuur in de kop dezelfde muts; de kleine figuurtjes bij een antwoord niet.
 await page.goto(`${origin}/app/vraag.html`);await expect(page.locator('#vraag-tekst')).toBeVisible();
 const kop=page.locator('#vraag-botje .mdktje');
 await expect(kop).toHaveAttribute('data-feest','kerst');await expect(kop.locator('.mdktje-draagt .mdktje-rood')).toHaveCount(1);
 await expect(kop).toHaveAttribute('data-scenario','rust',{timeout:10000});await expect(kop).toHaveAttribute('data-fase','stand');
 await nietAfgesneden(page,'#vraag-botje .mdktje-draagt');await opEenScherm(page,'op Kerstmis');await noOverflow(page);
 await page.locator('#vraag-tekst').fill('Mag ik een kerstkoek?');await page.locator('#vraag-verstuur').click();
 await expect(page.locator(ANTWOORD)).toHaveCount(1);
 await expect(page.locator(ANTWOORD).first().locator('.vraag-wie .mdktje .mdktje-draagt')).toHaveCount(0);
 await expect(kop.locator('.mdktje-draagt .mdktje-rood')).toHaveCount(1);
 await page.screenshot({path:'.local/ui-proof/mdktje-feest-kerst-chat.png'});
});

test('op Wapenstilstand staat er een klaproos naast het MDK’tje en blijft het rustig: geen tussendoortjes',async({page})=>{
 test.setTimeout(90000);
 const lid=await kompasLid('Stil');
 await login(page,lid);await page.setViewportSize({width:390,height:785});
 await klokOpDag(page,11,11);
 await page.goto(`${origin}/app/`);
 const botje=kaartBotje(page);
 await expect(botje).toHaveAttribute('data-feest','wapenstilstand');
 await expect(botje).toHaveAttribute('data-scenario',/^feest-stil(-neig)?$/);
 await expect(botje.locator('.mdktje-vast .mdktje-rood')).toHaveCount(1);await expect(botje.locator('.mdktje-draagt')).toHaveCount(0);
 await expect(botje.locator('.mdktje-l-spring, .mdktje-l-hup, .mdktje-confetti')).toHaveCount(0);
 await nietAfgesneden(page,'.home-tegel--mdktje .mdktje-vast');await noOverflow(page);
 await expect(botje).toHaveAttribute('data-scenario','rust',{timeout:10000});
 await kaartInBeeld(page);await page.screenshot({path:'.local/ui-proof/mdktje-feest-wapenstilstand.png'});
 // Negen seconden later staat het nog altijd in zijn rust (op een gewone dag kwam er binnen 7,5 seconden een tussendoortje).
 await page.waitForTimeout(9000);
 await expect(botje).toHaveAttribute('data-scenario','rust');await expect(botje).toHaveAttribute('data-stand','rust');
 // Op een gewone dag is er niets te zien van een feestdag.
 await klokOp(page,14);await page.reload();
 await expect(botje).toHaveAttribute('data-scenario','rust');expect(await botje.getAttribute('data-feest')).toBeNull();
 await expect(botje.locator('.mdktje-vast, .mdktje-draagt')).toHaveCount(0);
});

// --- bij elke animatie een tweede (26/11/2026) -------------------------------------------------------------------------
test('in de chat wisselen de uitwerkingen en de kleine figuurtjes af, en bij een volgend bezoek staat het MDK’tje in zijn tweede rust',async({page})=>{
 test.setTimeout(90000);
 const lid=await kompasLid('Tweede');
 // Deze test gaat over het figuur, niet over de assistent: de twee serverroutes antwoorden hier zelf (de status
 // zegt dat de chat aan staat, het antwoord komt na een korte wachttijd).
 await page.route('**/api/v2/vraag/status',route=>route.fulfill({json:{ok:true,data:{beschikbaar:true,rest:20,voorstellen:false,foto:false,toestemming:true}}}));
 await page.route('**/api/v2/vraag/chat',async route=>{await new Promise(klaar=>setTimeout(klaar,1500));await route.fulfill({json:{ok:true,data:{antwoord:'Dit is een proefantwoord.',afgekapt:false,voorstellen:[],acties:[],rest:19}}});});
 await login(page,lid);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const veld=page.locator('#vraag-tekst');await expect(veld).toBeVisible();
 // De testklant zette de AI-functies al aan (tests/helpers/browser-accounts.mjs): het keuzevenster komt niet.
 await page.reload();await expect(veld).toBeVisible();await expect(page.locator('#ai-keuze')).toHaveCount(0);
 const kop=page.locator('#vraag-botje .mdktje');
 await expect(kop).toHaveAttribute('data-scenario','groet');
 const groet1=await kop.getAttribute('data-stand');
 // Eerste vraag: het kleine figuurtje wipt terwijl het wacht en staat kalm bij het antwoord.
 await veld.fill('Geef een traag antwoord');await page.locator('#vraag-verstuur').click();
 const wacht=page.locator('.vraag-bericht--wacht .mdktje');
 await expect(wacht).toHaveAttribute('data-stand','wipt');
 await expect(page.locator(ANTWOORD)).toHaveCount(1);
 await expect(page.locator(ANTWOORD).nth(0).locator('.vraag-wie .mdktje')).toHaveAttribute('data-stand','kalm');
 await expect(kop).toHaveAttribute('data-scenario','antwoord');const antwoord1=await kop.getAttribute('data-stand');
 await expect(kop).toHaveAttribute('data-scenario','rust',{timeout:10000});const rust1=await kop.getAttribute('data-stand');
 // Tweede vraag: het andere kleine figuurtje, bij het wachten (het trappelt) en bij het antwoord (het kijkt naar zijn tekst).
 await veld.fill('Geef een traag antwoord');await page.locator('#vraag-verstuur').click();
 await expect(wacht).toHaveAttribute('data-stand','wipt-stap');
 expect(await wacht.locator('.mdktje-lijf').evaluate(el=>getComputedStyle(el).animationName)).toBe('mdktje-draaf');
 await expect(page.locator(ANTWOORD)).toHaveCount(2);
 await expect(page.locator(ANTWOORD).nth(0).locator('.vraag-wie .mdktje')).toHaveAttribute('data-stand','kalm');
 await expect(page.locator(ANTWOORD).nth(1).locator('.vraag-wie .mdktje')).toHaveAttribute('data-stand','kalm-kijk');
 // Het figuur in de kop speelt bij het tweede antwoord een andere uitwerking, en keert terug naar dezelfde rust.
 await expect(kop).toHaveAttribute('data-scenario','antwoord');const antwoord2=await kop.getAttribute('data-stand');
 expect(antwoord1).toMatch(/^antwoord(-[a-z]+)?$/);expect(antwoord2).toMatch(/^antwoord(-[a-z]+)?$/);expect(antwoord2).not.toBe(antwoord1);
 await expect(kop).toHaveAttribute('data-scenario','rust',{timeout:10000});
 expect(await kop.getAttribute('data-stand')).toBe(rust1);
 await noOverflow(page);await page.screenshot({path:'.local/ui-proof/mdktje-alternatieven-chat.png'});
 // Een volgend bezoek: een andere groet en de andere rust, nog altijd met beide armen naast zich.
 await page.reload();await expect(veld).toBeVisible();
 await expect(kop).toHaveAttribute('data-scenario','groet');
 const groet2=await kop.getAttribute('data-stand');
 expect(groet1).toMatch(/^groet(-[a-z]+)?$/);expect(groet2).toMatch(/^groet(-[a-z]+)?$/);expect(groet2).not.toBe(groet1);
 await expect(kop).toHaveAttribute('data-scenario','rust',{timeout:10000});await expect(kop).toHaveAttribute('data-fase','stand');
 const rust2=await kop.getAttribute('data-stand');
 expect([rust1,rust2].sort()).toEqual(['rust','rust-kijk']);
 await expect(kop.locator('.mdktje-a-hang')).toHaveCount(2);
 expect(await kop.locator('.mdktje-houding').evaluate(el=>getComputedStyle(el).animationName)).toBe(rust2==='rust-kijk'?'mdktje-gewicht2':'mdktje-gewicht');
 await nietAfgesneden(page,'#vraag-botje .mdktje');await noOverflow(page);
});
