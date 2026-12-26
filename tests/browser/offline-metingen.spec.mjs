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

// De pagina Meting (22/12/2026, nummer 21): eerst enkel je gewicht, met wat je vorige keer woog; de rest van je weegschaal en
// je taille zitten achter een tik. Zonder verbinding (stap 4, 10/12/2026) komt alles uit de kopie op het toestel, en een
// meting die je dan bewaart, gaat één keer naar de server zodra het kan. Deze testserver heeft de route /api/v2/log niet:
// zo is ook de terugval op de databank bewezen (log-via-server.spec.mjs heeft ze wel).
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
const OP_TOESTEL='Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.';
const wachtend=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mdk2-pending-')).length);
// Zoals de pagina de datum toont: "12 december", met het jaar erbij als het een ander jaar is.
const voluit=iso=>new Intl.DateTimeFormat('nl-BE',{timeZone:'UTC',day:'numeric',month:'long',...(iso.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})}).format(new Date(`${iso}T12:00:00Z`));
const open=async page=>{await page.goto(`${origin}/app/metingen.html`);await expect(page.locator('#dag-naam')).not.toBeEmpty({timeout:20000});};

test('zonder verbinding: je vorige keer en de weg naar alle metingen komen uit de kopie, net zoals met verbinding',async({page})=>{
 test.setTimeout(60000);
 await login(page,sam);await open(page);
 const vorige=`Vorige keer, ${voluit(dag(3))}: 82,6 kg`;
 await expect(page).toHaveTitle('Meting | MDK');await expect(page.locator('main h1')).toHaveText('Meting');
 await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','bv. 76,5');
 await expect(page.locator('#vorige')).toHaveText(vorige);
 await expect(page.locator('#alle')).toHaveAttribute('href','/app/progressie.html?deel=gewicht&toon=metingen');await expect(page.locator('#alle')).toBeVisible();
 await expect(page.locator('.offline-balk')).toHaveCount(0);
 await verbindingWeg(page);await open(page);
 await expect(page.locator('#vorige')).toHaveText(vorige,{timeout:20000});await expect(page.locator('#alle')).toBeVisible();
 await expect(page.locator('.offline-balk')).toContainText('Geen verbinding. Je ziet de stand van');
});

test('zonder verbinding bewaren: de meting blijft staan, kan verbeterd worden en gaat één keer naar de server',async({page})=>{
 test.setTimeout(90000);
 await login(page,sam);await open(page);await expect(page.locator('#vorige')).toBeVisible();
 await verbindingWeg(page);
 await page.locator('#gewicht').fill('81,9');await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toHaveText(OP_TOESTEL,{timeout:20000});
 expect(await wachtend(page)).toBe(1);expect(await opServer(sam)).toHaveLength(2);
 // Een verbetering van dezelfde dag, en je taille erbij: er wacht er nog altijd één.
 await page.locator('#gewicht').fill('81,5');await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toHaveText(OP_TOESTEL,{timeout:20000});
 await page.locator('#rij-taille').click();await page.locator('#blad-taille-waist_cm').fill('88');await page.locator('#blad-taille').getByRole('button',{name:'Bewaren'}).click();
 await expect(page.locator('#rij-taille')).toContainText('88 cm',{timeout:20000});
 expect(await wachtend(page)).toBe(1);
 await page.screenshot({path:'.local/ui-proof/offline-metingen-wacht.png',fullPage:true});
 // Herladen zonder verbinding: de meting staat er nog.
 await open(page);
 await expect(page.locator('#gewicht')).toHaveValue('81,5',{timeout:20000});await expect(page.locator('#rij-taille')).toContainText('88 cm');
 await expect(page.locator('#melding')).toHaveText(OP_TOESTEL);
 // De verbinding komt terug: de meting gaat mee, één keer, met de verbeterde waarde en de taille erbij.
 await verbindingTerug(page);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect.poll(async()=>(await opServer(sam)).length,{timeout:20000}).toBe(3);
 await expect(page.locator('#melding')).toHaveText('Bewaard.',{timeout:15000});expect(await wachtend(page)).toBe(0);
 const [rij]=await opServer(sam);
 expect(rij.log_date).toBe(today());expect(rij.data).toMatchObject({type:'tanita',weight:81.5,waist_cm:88});
});

test('met verbinding: enkel een taille mag, daarna komt de rest erbij; een foute waarde blijft op het scherm en gaat nergens heen',async({page})=>{
 test.setTimeout(60000);
 await login(page,nieuw);await open(page);
 await expect(page.locator('#vorige')).toBeHidden();await expect(page.locator('#alle')).toBeHidden();
 await page.locator('#knop-opslaan').click();await expect(page.locator('#fout')).toHaveText('Typ je gewicht in kg, bijvoorbeeld 81,3.');
 await page.locator('#gewicht').fill('900');await page.locator('#knop-opslaan').click();await expect(page.locator('#fout')).toHaveText('Typ je gewicht in kg, bijvoorbeeld 81,3.');
 expect(await wachtend(page)).toBe(0);expect(await opServer(nieuw)).toHaveLength(0);
 await page.locator('#gewicht').fill('');
 await page.locator('#rij-taille').click();await page.locator('#blad-taille-waist_cm').fill('8');await page.locator('#blad-taille').getByRole('button',{name:'Bewaren'}).click();
 await expect(page.locator('#blad-taille-waist_cm-fout')).toHaveText('Typ je taille in cm, bijvoorbeeld 88.');
 await page.locator('#blad-taille-waist_cm').fill('74,5');await page.locator('#blad-taille').getByRole('button',{name:'Bewaren'}).click();
 await expect(page.locator('#blad-taille')).toBeHidden();await expect(page.locator('#rij-taille')).toContainText('74,5 cm');
 await expect.poll(async()=>(await opServer(nieuw))[0]?.data,{timeout:10000}).toEqual({type:'tanita',datum:today(),waist_cm:74.5});
 // Wat je typt en niet bewaart, blijft op je toestel staan: ook als je van pagina wisselt.
 await page.locator('#rij-weegschaal').click();await page.locator('#blad-weegschaal-fat_pct').fill('24,5');await page.locator('#blad-weegschaal').getByRole('button',{name:'Sluiten'}).click();
 await expect(page.locator('#rij-weegschaal')).toContainText('Nog niet bewaard');
 await open(page);await page.locator('#rij-weegschaal').click();await expect(page.locator('#blad-weegschaal-fat_pct')).toHaveValue('24,5');
 await page.locator('#blad-weegschaal').getByRole('button',{name:'Bewaren'}).click();await expect(page.locator('#rij-weegschaal')).toContainText('Vet 24,5 %');
 await page.locator('#gewicht').fill('70');await page.locator('#knop-opslaan').click();await expect(page.locator('#melding')).toHaveText('Bewaard.');
 expect(await opServer(nieuw)).toHaveLength(1);
 expect((await opServer(nieuw))[0].data).toEqual({type:'tanita',datum:today(),weight:70,fat_pct:24.5,waist_cm:74.5});
 expect(await wachtend(page)).toBe(0);
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('metingen:concept')).length),'geen concept meer over').toBe(0);
});
