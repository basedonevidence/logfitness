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
import {createLogHandler} from '../../lib/server/log-handler.mjs';

// Het Dagboek als één kaart (22/12/2026, nummers 14, 15 en 24), Eerdere dagen en de korte pagina Weekreflectie, met de
// echte serverfunctie en de lokale databank. Eén tik en je dag is bewaard; er is geen knop Versturen, en zonder verbinding
// werkt alles hetzelfde. De accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const VANDAAG=today(),dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const datumIn=(iso,locale,opties)=>new Intl.DateTimeFormat(locale,{timeZone:'UTC',...opties}).format(new Date(`${iso}T12:00:00Z`));
const voluit=(iso,locale='nl-BE')=>{const tekst=datumIn(iso,locale,{weekday:'long',day:'numeric',month:'long',...(iso.slice(0,4)===VANDAAG.slice(0,4)?{}:{year:'numeric'})});return tekst.charAt(0).toUpperCase()+tekst.slice(1);};
let server,origin;

async function account(name,logs=[],meta={}){
 const email=`dagboek-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name,...meta}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email})),db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 if(logs.length)check(await admin.from('daily_logs').insert(logs.map(([terug,data])=>({user_id:user.id,log_date:dag(terug),data:{type:'daglog',datum:dag(terug),...data}}))));
 return {user,session};
}
const login=(page,actor,extra={})=>page.addInitScript(({key,session,merk,extra})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');for(const [naam,waarde] of Object.entries(extra))localStorage.setItem(naam,waarde);},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`,extra});
const bewaard=async(actor,terug=0)=>check(await admin.from('daily_logs').select('data').eq('user_id',actor.user.id).eq('log_date',dag(terug)).maybeSingle())?.data;
const open=async page=>{await page.goto(`${origin}/app/daglog.html`);await expect(page.locator('#rijen [data-vraag=slaap]')).toBeEnabled({timeout:20000});};
const wachtend=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mdk2-pending-')).length);
const past=async page=>{
 const maat=await page.evaluate(()=>{const uit={breed:document.documentElement.scrollWidth,binnen:innerWidth,klein:[],laag:[]};for(const el of document.querySelectorAll('main *,dialog[open] *')){if(!el.getClientRects().length)continue;if([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(el).fontSize)<13)uit.klein.push(el.textContent.trim().slice(0,40));if(el.matches('a,button')&&el.getBoundingClientRect().height<43.5)uit.laag.push(el.textContent.trim().slice(0,40));}return uit;});
 expect(maat.breed).toBeLessThanOrEqual(maat.binnen);expect(maat.klein,'geen letters onder 13 px').toEqual([]);expect(maat.laag,'geen knop onder 44 px').toEqual([]);
};
// Geen verbinding: de databank en de proef van de app zijn onbereikbaar, terwijl navigator.onLine waar blijft.
const verbindingWeg=page=>{const databank=new URL(settings.url).origin;return page.context().route(url=>url.origin===databank||url.search.includes('verbinding=1')||url.pathname.startsWith('/api/'),route=>route.abort('internetdisconnected'));};
const verbindingTerug=page=>page.context().unrouteAll({behavior:'ignoreErrors'});

test.beforeAll(async()=>{
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{if(server)await new Promise(r=>server.close(r));for(const user of users.reverse())try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}});

test('één tik en je dag is bewaard; de kaart past op één scherm, en wat er al stond blijft staan',async({page})=>{
 test.setTimeout(60000);
 // Vandaag schreef Nora deze ochtend nog in de oude app wat ze at: dat veld kent de kaart niet meer, maar het blijft.
 const nora=await account('Nora',[[0,{lunch:'Soep',slaap:'7u10'}],[1,{energie:'7',gewicht:'81.6'}],[3,{energie:'4'}]]),fouten=[];
 page.on('pageerror',fout=>{if(!/access control checks/.test(fout.message))fouten.push(fout.message);});
 await page.setViewportSize({width:390,height:844});await login(page,nora);await open(page);
 await expect(page).toHaveTitle('Dagboek | MDK');await expect(page.locator('main h1')).toHaveText('Dagboek');
 await expect(page.locator('#dag-naam')).toHaveText(voluit(VANDAAG));
 await expect(page.locator('#gevoel-vraag')).toHaveText('Hoe voel je je vandaag?');
 await expect(page.locator('#standen button')).toHaveText(['Uitgeput','Moe','Gaat wel','Goed','Topfit']);
 await expect(page.locator('#rijen .dk-rij-naam b')).toHaveText(['Slaap','Stappen','Gewicht','Iets voor je coach']);
 await expect(page.locator('#rijen [data-vraag=slaap] .dk-rij-waarde')).toHaveText('7 u 10');
 await expect(page.locator('#rijen [data-vraag=gewicht]')).toContainText('Vorige keer 81,6 kg');
 expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeLessThanOrEqual(844);
 await past(page);
 await page.getByRole('button',{name:'Goed'}).click();
 await expect(page.locator('#stand')).toHaveText('Bewaard. De rest mag, maar moet niet.');
 await expect(page.getByRole('button',{name:'Goed'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#week button').last()).toHaveAttribute('aria-label',`${voluit(VANDAAG)}, ingevuld`);
 await expect.poll(()=>bewaard(nora),{timeout:10000}).toMatchObject({energie:'8',lunch:'Soep',slaap:'7u10'});
 expect(await wachtend(page)).toBe(0);
 // Geen knop Versturen, geen weg naar de weekreflectie, geen eten of helderheid.
 expect(await page.locator('main').innerText()).not.toMatch(/Versturen|[Ww]eek|Ontbijt|Helder|optioneel/);
 // Een andere dag: tik op een bolletje. Een cijfer van vroeger valt op de stand erboven (7 wordt Goed).
 await page.locator('#week button').nth(5).click();
 await expect(page.locator('#gevoel-vraag')).toHaveText('Hoe voelde je je die dag?');
 await expect(page.getByRole('button',{name:'Goed'})).toHaveAttribute('aria-pressed','true');
 expect((await bewaard(nora,1)).energie,'kijken verandert niets').toBe('7');
 await page.locator('#klaar').click();await expect(page).toHaveURL(/\/app\/$/);
 // Pas na de overgang naar het beginscherm: een venster dat ondertussen van maat verandert, breekt die af met een melding.
 await expect(page.locator('main h1')).toBeVisible();await page.waitForTimeout(600);
 await page.setViewportSize({width:320,height:640});await open(page);await past(page);
 expect(fouten).toEqual([]);
});

test('een blad bewaart vanzelf, zegt wat je moet typen, en "Iets toevoegen" onthoudt je keuze',async({page})=>{
 test.setTimeout(60000);
 const wim=await account('Wim');await login(page,wim);await open(page);
 const blad=page.locator('#dagboek-blad');
 await page.locator('[data-vraag=slaap]').click();
 await expect(blad.locator('h2')).toHaveText('Hoe lang heb je geslapen?');
 await expect(blad.locator('a[href="/app/vraag.html"]'),'de schermafbeelding van een slaapapp blijft bereikbaar').toBeVisible();
 await page.locator('#blad-slaap-uur').fill('7');await page.locator('#blad-slaap-min').fill('10');await blad.getByRole('button',{name:'Klaar'}).click();
 await expect(page.locator('[data-vraag=slaap] .dk-rij-waarde')).toHaveText('7 u 10');
 await page.locator('[data-vraag=gewicht]').click();
 await page.locator('#blad-gewicht').fill('8');await blad.getByRole('button',{name:'Klaar'}).click();
 await expect(blad.locator('[role=alert]')).toHaveText('Typ je gewicht in kg, bijvoorbeeld 81,3.');
 // Zonder op Klaar te tikken: na een korte stilte is het bewaard.
 await page.locator('#blad-gewicht').fill('81,3');
 await expect.poll(()=>bewaard(wim),{timeout:10000}).toMatchObject({slaap:'7u10',gewicht:'81.3'});
 await blad.getByRole('button',{name:'Klaar'}).click();await expect(blad).toBeHidden();
 await expect(page.locator('[data-vraag=gewicht] .dk-rij-waarde')).toHaveText('81,3 kg');
 await page.locator('#toevoegen').click();
 await expect(blad.locator('h3')).toHaveText(['Hoofd','Slaap','Lichaam','Hartslag','Training']);
 await blad.getByRole('button',{name:'Stress'}).click();await blad.getByRole('button',{name:'Klaar'}).click();
 await page.locator('[data-vraag=stress]').click();await blad.getByRole('button',{name:'Stress: 7 van 10'}).click();
 await expect(page.locator('[data-vraag=stress] .dk-rij-waarde')).toHaveText('7 op 10');
 await expect.poll(async()=>(await bewaard(wim)).stress,{timeout:10000}).toBe('7');
 await expect.poll(async()=>check(await admin.auth.admin.getUserById(wim.user.id)).user.user_metadata.dagboek_vragen,{timeout:10000}).toEqual(['stress']);
 await open(page);await expect(page.locator('[data-vraag=stress] .dk-rij-waarde')).toHaveText('7 op 10');
});

test('zonder verbinding: alles van een dag wacht op één plaats, blijft staan en gaat één keer weg',async({page})=>{
 test.setTimeout(90000);
 const iris=await account('Iris',[[1,{energie:'6'}]]);await login(page,iris);await open(page);
 await verbindingWeg(page);
 await page.getByRole('button',{name:'Moe'}).click();
 await expect(page.locator('#stand')).toHaveText('Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.',{timeout:20000});
 await page.locator('[data-vraag=stappen]').click();await page.locator('#blad-stappen').fill('8.500');await page.locator('#dagboek-blad').getByRole('button',{name:'Klaar'}).click();
 await expect(page.locator('[data-vraag=stappen] .dk-rij-waarde')).toHaveText('8.500');
 expect(await wachtend(page)).toBe(1);expect(await bewaard(iris)).toBeUndefined();
 // Opnieuw geopend, nog altijd zonder verbinding: je antwoorden staan er.
 await open(page);
 await expect(page.getByRole('button',{name:'Moe'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-vraag=stappen] .dk-rij-waarde')).toHaveText('8.500');
 await verbindingTerug(page);await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect.poll(()=>bewaard(iris),{timeout:20000}).toMatchObject({energie:'4',stappen:'8500'});
 await expect.poll(()=>wachtend(page)).toBe(0);
 await expect(page.locator('#stand')).toHaveText('Bewaard. De rest mag, maar moet niet.');
 // De datalaag geeft kort na de verbinding nog de oude kopie van het toestel: je antwoorden verdwijnen daar niet door.
 await page.waitForTimeout(2500);
 await expect(page.getByRole('button',{name:'Moe'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-vraag=stappen] .dk-rij-waarde')).toHaveText('8.500');
 await expect(page.locator('#stand')).toHaveText('Bewaard. De rest mag, maar moet niet.');
});

test('Eerdere dagen: de lijst met een periode, oude velden blijven leesbaar; de weekreflectie wijst naar het Dagboek',async({page})=>{
 test.setTimeout(60000);
 const joost=await account('Joost',[[0,{energie:'8',slaap:'7u10',gewicht:'81.3',notities:'Knie voelt beter.'}],[2,{energie:'5',helderheid:'6',lunch:'Salade met kip',training:'Ja, krachttraining',stappen:'9000'}],[40,{energie:'9'}]]);
 await login(page,joost);await page.goto(`${origin}/app/dagboek.html`);
 await expect(page).toHaveTitle('Eerdere dagen | MDK');
 const dagen=page.locator('.journal-entry');await expect(dagen).toHaveCount(2);
 await expect(dagen.first().locator('h2')).toHaveText(voluit(VANDAAG));
 await expect(dagen.first().locator('dd')).toHaveText(['Goed','7 u 10','81,3 kg']);await expect(dagen.first()).toContainText('Knie voelt beter.');
 await dagen.nth(1).locator('summary').click();
 await expect(dagen.nth(1).locator('.journal-details')).toContainText('Salade met kip');await expect(dagen.nth(1).locator('.journal-details')).toContainText('Helder denken');
 await expect(dagen.nth(1).locator('.journal-details')).toContainText('Ja, krachttraining');await expect(dagen.nth(1)).toContainText('9.000');
 await past(page);
 await page.locator('#journal-from').fill(dag(45));await page.locator('#journal-show').click();await expect(dagen).toHaveCount(3);
 await page.locator('#journal-from').fill(dag(400));await page.locator('#journal-to').fill(dag(390));await page.locator('#journal-show').click();
 await expect(page.locator('#journal-content')).toContainText('In deze periode vulde je niets in.');
 await page.locator('#journal-to').fill(dag(410));await page.locator('#journal-show').click();
 await expect(page.locator('#journal-content')).toContainText('Kies twee datums, met de vroegste eerst.');
 await page.goto(`${origin}/app/weeklog.html`);
 await expect(page.locator('main form')).toHaveCount(0);await expect(page.locator('main')).toContainText('De weekreflectie is weg');
 await past(page);
 await page.locator('main .dk-knop').click();await expect(page).toHaveURL(/\/app\/daglog\.html$/);
});

test('English: de kaart, de bladen, Eerdere dagen en een meting staan in het Engels; wat bewaard wordt blijft Nederlands',async({page})=>{
 test.setTimeout(60000);
 const amy=await account('Amy',[[1,{energie:'6',training:'Nee, rustdag',notities:'Moe maar oké'}]],{dagboek_vragen:['wakker']});
 await page.setViewportSize({width:390,height:844});await login(page,amy,{'mdk2-taal':'en'});await open(page);
 await expect(page).toHaveTitle('Journal | MDK');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('#dag-naam')).toHaveText(voluit(VANDAAG,'en-GB'));
 await expect(page.locator('#gevoel-vraag')).toHaveText('How do you feel today?');
 await expect(page.locator('#standen button')).toHaveText(['Worn out','Tired','Okay','Good','Great']);
 await page.getByRole('button',{name:'Great'}).click();await expect(page.locator('#stand')).toHaveText('Saved. The rest is optional.');
 await page.locator('[data-vraag=wakker]').click();await page.locator('#dagboek-blad').getByRole('button',{name:'Groggy'}).click();
 await expect(page.locator('[data-vraag=wakker] .dk-rij-waarde')).toHaveText('Groggy');
 await expect.poll(()=>bewaard(amy),{timeout:10000}).toMatchObject({energie:'10',wakker:'Suf'});
 expect(await page.locator('main').innerText()).not.toMatch(/Hoe |Slaap|Stappen|Gewicht|Iets |Klaar|Bewaard/);await past(page);
 await page.goto(`${origin}/app/dagboek.html`);await expect(page.locator('.journal-entry')).toHaveCount(2);
 await expect(page.locator('.journal-entry').nth(1)).toContainText('Moe maar oké');
 await page.locator('.journal-entry').nth(1).locator('summary').click();await expect(page.locator('.journal-entry').nth(1)).toContainText('No, rest day');
 await page.goto(`${origin}/app/metingen.html`);await expect(page).toHaveTitle('Measurement | MDK');
 await expect(page.locator('main h1')).toHaveText('Measurement');await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','e.g. 76.5');
 await page.locator('#gewicht').fill('8');await page.locator('#knop-opslaan').click();await expect(page.locator('#fout')).toHaveText('Enter your weight in kg, for example 81.3.');
 expect(await page.locator('main').innerText()).not.toMatch(/Meting|Gewicht|Taille|weegschaal|Bewaren/);await past(page);
});
