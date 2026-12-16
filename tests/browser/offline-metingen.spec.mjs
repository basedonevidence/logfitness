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

// Zonder verbinding, stap 4 (10/12/2026): metingen. De lijst komt uit de kopie op het toestel, een meting die zonder
// verbinding bewaard is, staat meteen in de lijst en gaat één keer naar de server zodra het kan.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const dag=n=>today(new Date(Date.now()-n*24*3600*1000));
let server,origin,sam,nieuw;

async function account(name,{gegevens=true}={}){
 const email=`offline4-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 if(gegevens)check(await admin.from('body_metrics').insert([{user_id:user.id,log_date:dag(14),data:{type:'tanita',datum:dag(14),weight:84.2}},{user_id:user.id,log_date:dag(3),data:{type:'tanita',datum:dag(3),weight:82.6,fat_pct:21.5}}]));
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
 for(const actor of [sam,nieuw])if(actor)for(const tabel of ['body_metrics'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

const opServer=async actor=>check(await admin.from('body_metrics').select('log_date,data').eq('user_id',actor.user.id).order('log_date',{ascending:false}));
const WACHT='Geen verbinding. Je meting staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.';

test('zonder verbinding: de lijst van de metingen komt uit de kopie en toont hetzelfde als met verbinding',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(2);
 await expect(page.locator('#lijst')).toContainText('82,6 kg');
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 const metVerbinding=await page.locator('#lijst').innerText();
 await verbindingWeg(page);
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(2,{timeout:20000});
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
 expect(await page.locator('#lijst').innerText()).toBe(metVerbinding);
});

test('zonder verbinding bewaren: de meting staat in de lijst, kan verbeterd worden en gaat één keer naar de server',async({page})=>{
 test.setTimeout(90000);
 await login(page,sam);
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(2);
 await verbindingWeg(page);
 await page.locator('#gewicht').fill('81,9');
 await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toHaveText(WACHT,{timeout:20000});
 await expect(page.locator('#wachtrij')).toContainText('1 registratie wacht op verbinding.');
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(3);
 await expect(page.locator('#lijst .meting-rij--wacht')).toContainText('81,9 kg');
 // Het verschil met de vorige meting klopt: 81,9 tegen 82,6.
 await expect(page.locator('#lijst .meting-rij--wacht .delta')).toHaveText('-0,7 kg');
 expect(await opServer(sam)).toHaveLength(2);
 // Een verbetering van dezelfde dag vervangt de wachtende meting: er wacht er nog altijd één.
 await page.locator('#gewicht').fill('81,5');
 await page.locator('#knop-opslaan').click();
 await expect(page.locator('#lijst .meting-rij--wacht')).toContainText('81,5 kg',{timeout:20000});
 await expect(page.locator('#wachtrij')).toContainText('1 registratie wacht op verbinding.');
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(3);
 await page.screenshot({path:'.local/ui-proof/offline-metingen-wacht.png',fullPage:true});
 // Herladen zonder verbinding: de meting staat er nog, en het formulier toont ze voor vandaag.
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#lijst .meting-rij--wacht')).toContainText('81,5 kg',{timeout:20000});
 await expect(page.locator('#gewicht')).toHaveValue('81,5');
 // De verbinding komt terug: de meting gaat mee, één keer, met de verbeterde waarde.
 await verbindingTerug(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect.poll(async()=>(await opServer(sam)).length,{timeout:20000}).toBe(3);
 await expect(page.locator('#wachtrij')).toBeHidden({timeout:15000});
 await expect(page.locator('#lijst .meting-rij--wacht')).toHaveCount(0);
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(3);
 const rijen=await opServer(sam);
 expect(rijen[0].log_date).toBe(today());expect(rijen[0].data.weight).toBe(81.5);
});

test('met verbinding verandert er niets: een meting wordt bewaard en er blijft niets wachten',async({page})=>{
 test.setTimeout(60000);
 await login(page,nieuw);
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#lijst')).toContainText('Nog geen metingen');
 await page.locator('#gewicht').fill('70');
 await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toContainText('opgeslagen');
 await expect(page.locator('#lijst .meting-rij')).toHaveCount(1);
 await expect(page.locator('#wachtrij')).toBeHidden();
 expect(await opServer(nieuw)).toHaveLength(1);
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mdk2-pending-')).length)).toBe(0);
 // Een ongeldige waarde komt de wachtrij niet in.
 await page.locator('#gewicht').fill('900');
 await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toContainText('buiten bereik');
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mdk2-pending-')).length)).toBe(0);
});
