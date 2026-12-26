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

// Zonder verbinding, stap 3 (09/12/2026): de voedingspagina. De dag en de laatste dagen staan op het toestel, een
// maaltijd die zonder verbinding gelogd is, staat meteen in de dag en gaat één keer naar de server zodra het kan. De suite draait zonder service worker; de
// pagina's en scripts komen dus gewoon van de testserver. "Geen verbinding" is hier: elk verzoek naar de databank
// en de verbindingsproef van de app worden afgebroken. Alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const gisteren=today(new Date(Date.now()-24*3600*1000)),eergisteren=today(new Date(Date.now()-2*24*3600*1000));
let server,origin,sam,nieuw;
const maal=(dag,naam,kcal)=>({log_date:dag,request_id:randomUUID(),data:{datum:dag,maaltijd:'lunch',items:[{name:naam,grams:100,kcal,eiwit:10,kh:20,vet:5,vezels:1,source:'mdk'}]}});

async function account(name,{gegevens=true}={}){
 const email=`offline3-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 if(gegevens){
  check(await admin.from('targets').insert({user_id:user.id,valid_from:eergisteren,data:{target_kcal:2200,target_eiwit_g:150}}));
  check(await admin.from('nutrition_logs').insert([maal(today(),'Testbord vandaag',600),maal(eergisteren,'Testbord eergisteren',450)].map(rij=>({user_id:user.id,...rij}))));
 }
 return {user,session};
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
// Geen verbinding: de databank en de proef van de app zijn onbereikbaar. navigator.onLine blijft waar, zoals in
// een kelder met één streepje bereik: de app moet het dus zelf merken.
async function verbindingWeg(page){
 const databank=new URL(settings.url).origin;
 await page.context().route(url=>url.origin===databank||url.search.includes('verbinding=1'),route=>route.abort('internetdisconnected'));
}
const verbindingTerug=page=>page.context().unrouteAll({behavior:'ignoreErrors'});

test.beforeAll(async()=>{
 sam=await account('Sam');nieuw=await account('Nova',{gegevens:false});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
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
 for(const actor of [sam,nieuw])if(actor)for(const tabel of ['nutrition_logs','targets'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

const opServer=async(actor,dag)=>check(await admin.from('nutrition_logs').select('id,data').eq('user_id',actor.user.id).eq('log_date',dag));
async function logRijst(page){
 await page.locator('.maaltijd-plus').first().click();
 const zoek=page.getByLabel('Voedingsmiddel of recept zoeken');
 await zoek.fill('rijst');await expect(page.locator('#zoek-resultaten .zoek-naam').first()).toHaveText('Witte rijst, gekookt');
 await page.locator('#zoek-resultaten .zoek-rij').first().click();
 await page.getByRole('button',{name:'Toevoegen aan dag',exact:true}).click();
}

test('zonder verbinding: de dag, de doelen en een dag die de klant niet opende staan op het toestel',async({page})=>{
 test.setTimeout(90000);
 await login(page,sam);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-gegeten')).toHaveText('600');
 await expect(page.locator('#kcal-doel')).toHaveText(/2[.\s]?200/);
 // De laatste dagen komen na het laden vanzelf op het toestel, ook eergisteren, die de klant niet opent.
 await expect.poll(()=>page.evaluate(([id,dag])=>localStorage.getItem(`mdk2-voeding-${id}-${dag}`),[sam.user.id,eergisteren]),{timeout:15000}).toContain('Testbord eergisteren');
 expect(await page.evaluate(([id,dag])=>localStorage.getItem(`mdk2-voeding-${id}-${dag}`),[sam.user.id,gisteren])).toBe('[]');
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 await verbindingWeg(page);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-gegeten')).toHaveText('600',{timeout:20000});
 await expect(page.locator('#kcal-doel')).toHaveText(/2[.\s]?200/,{timeout:20000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van',{timeout:20000});
 // Geen rode foutmelding: de balk zegt genoeg.
 await expect(page.locator('#melding')).not.toHaveClass(/melding--fout/);
 // Twee dagen terug: de dag komt van het toestel.
 await page.locator('#dag-terug').click();
 await expect(page.locator('#kcal-gegeten')).toHaveText('0',{timeout:15000});
 await page.locator('#dag-terug').click();
 await expect(page.locator('#kcal-gegeten')).toHaveText('450',{timeout:15000});
 await expect(page.locator('#melding')).not.toHaveClass(/melding--fout/);
 await page.screenshot({path:'.local/ui-proof/offline-voeding-eergisteren.png',fullPage:true});
});

test('zonder verbinding loggen: de maaltijd staat in de dag, telt mee, en gaat één keer naar de server',async({page})=>{
 test.setTimeout(90000);
 await login(page,sam);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-gegeten')).toHaveText('600');
 // De zoeklijst één keer openen met verbinding is niet nodig: ze komt van de testserver. Verbinding weg.
 await verbindingWeg(page);
 await logRijst(page);
 await expect(page.locator('#terugzet-pagina')).toContainText('Toegevoegd, wacht op verbinding',{timeout:20000});
 await expect(page.locator('#wachtrij')).toContainText('1 registratie wacht op verbinding.');
 const metRijst=await page.locator('#kcal-gegeten').innerText();
 expect(Number(metRijst.replace(/\D/g,''))).toBeGreaterThan(600);
 await page.locator('.maaltijd-kaart details summary').first().click().catch(()=>{});
 await expect(page.locator('.item-rij--wacht')).toHaveCount(1);
 await expect(page.locator('.item-rij--wacht')).toContainText('Witte rijst, gekookt');
 await page.screenshot({path:'.local/ui-proof/offline-voeding-wacht.png',fullPage:true});
 expect(await opServer(sam,today())).toHaveLength(1);
 // Herladen zonder verbinding: de wachtende maaltijd staat er nog en telt nog mee.
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-gegeten')).toHaveText(metRijst,{timeout:20000});
 await expect(page.locator('#wachtrij')).toContainText('1 registratie wacht op verbinding.');
 // De verbinding komt terug: de maaltijd gaat mee, één keer, en het totaal blijft hetzelfde.
 await verbindingTerug(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect.poll(async()=>(await opServer(sam,today())).length,{timeout:20000}).toBe(2);
 await expect(page.locator('#wachtrij')).toBeHidden({timeout:15000});
 await expect(page.locator('.item-rij--wacht')).toHaveCount(0);
 await expect(page.locator('#kcal-gegeten')).toHaveText(metRijst);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-gegeten')).toHaveText(metRijst);
 expect(await opServer(sam,today())).toHaveLength(2);
});

test('zonder verbinding verwijderen: een wachtende maaltijd gaat weg, een bewaarde blijft staan met uitleg',async({page})=>{
 test.setTimeout(90000);
 // Deze klant heeft nog geen doel: wat hij at, staat dan in het midden van de ring.
 await login(page,nieuw);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-groot')).toHaveText('0');
 await logRijst(page);
 await expect(page.locator('#terugzet-pagina')).toContainText('Toegevoegd');
 await expect.poll(async()=>(await opServer(nieuw,today())).length).toBe(1);
 const eenKeer=await page.locator('#kcal-groot').innerText();
 await verbindingWeg(page);
 await logRijst(page);
 await expect(page.locator('#wachtrij')).toContainText('1 registratie wacht op verbinding.',{timeout:20000});
 await page.locator('.maaltijd-kaart details summary').first().click().catch(()=>{});
 // De bewaarde maaltijd verwijderen lukt niet zonder verbinding: ze blijft staan, met uitleg.
 await page.locator('.item-rij:not(.item-rij--wacht) [data-del]').first().click();
 await expect(page.locator('#terugzet-pagina')).toContainText('Geen verbinding. Verwijderen kan zodra je weer verbinding hebt.',{timeout:20000});
 await expect(page.locator('.item-rij')).toHaveCount(2);
 // De wachtende maaltijd verwijderen: ze gaat uit de wachtrij en uit de dag.
 await page.locator('.item-rij--wacht [data-del]').click();
 await expect(page.locator('.item-rij--wacht')).toHaveCount(0);
 await expect(page.locator('#wachtrij')).toBeHidden();
 await expect(page.locator('#kcal-groot')).toHaveText(eenKeer);
 await verbindingTerug(page);
 await page.goto(`${origin}/app/voeding.html`);
 await expect(page.locator('#kcal-groot')).toHaveText(eenKeer);
 expect(await opServer(nieuw,today())).toHaveLength(1);
});
