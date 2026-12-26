import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {today} from '../../assets/services/core.js';

// Taalkeuze Nederlands/Engels, fase 2, deel A (18/11/2026): de pagina Progressie. Nederlands blijft zoals het was; na de
// keuze English staat dit scherm in het Engels, met gevulde gegevens. Het Dagboek, Eerdere dagen en een meting staan sinds
// 22/12/2026 in dagboek.spec.mjs, in beide talen. Wat de klant zelf schreef, de naam die de coach aan een workout gaf, de
// naam van een oefening en de feedback van de coach worden niet vertaald, ook niet als het toevallig een woord uit het
// woordenboek is.
// Sinds 22/12/2026 (werklijst nr. 16) is Progressie een hoofdscherm met een pagina per onderwerp. De zinnen op de kaarten
// en onder een oefening maakt de server, in de taal van de klant; de rest van de tekst komt uit en-progressie.js.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
// De kaart van het Dagboek leest en bewaart via de echte serverfunctie.
const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,client,coach;
const opgevraagd=[];
const VANDAAG=today();
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
// Een datum zoals je ze zegt: "20 december", met het jaar erbij als het niet dit jaar was.
const voluit=(iso,locale)=>new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale,{day:'numeric',month:'long',...(iso.slice(0,4)===VANDAAG.slice(0,4)?{}:{year:'numeric'}),timeZone:'Europe/Brussels'});

async function account(name,role='client'){
 const email=`taal2a-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,...(role!=='client'?{role}:{})}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
// De keuze staat al in de browser, zoals na een eerder bezoek; ze wordt maar één keer gezet, zodat de test ze nog kan wisselen.
const kiesEngels=page=>page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
// De laagste zichtbare knop van een soort. offsetHeight is de hoogte zonder de beweging bij een tik, die een knop heel
// even 4% kleiner maakt.
const laagste=(page,kiezer)=>page.evaluate(k=>Math.min(...[...document.querySelectorAll(k)].filter(el=>el.getClientRects().length).map(el=>el.offsetHeight)),kiezer);
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await noOverflow(page);if(werk)await werk();await page.setViewportSize({width:390,height:785});};

const set=(exercise_id,exercise_name,weight_kg,reps,set_num=1)=>({exercise_id,exercise_name,set_num,reps,weight_kg,rpe:8});
const BENCH='Bench Press (Barbell)';
// Vijf trainingen met een oplopende bench press en push-ups (records en "Gaat vooruit"), en een eigen oefening die
// "Kuiten" heet. De laatste workout noemde de coach "Spieren": beide zijn woorden uit het woordenboek.
const TRAININGEN=[[28,'Upper A',70,10,null],[21,'Upper A',75,11,null],[14,'Upper A',77.5,12,40],[7,'Upper A',80,13,null],[2,'Spieren',82.5,15,45]];
const DIT_JAAR=TRAININGEN.filter(([terug])=>dag(terug).slice(0,4)===VANDAAG.slice(0,4)).length;
// Een pagina van Progressie openen: ze staat er zodra de laadtekst weg is.
const opent=page=>async(deel='')=>{await page.goto(`${origin}/app/progressie.html${deel}`);await expect(page.locator('#content > :not(.stil)').first()).toBeVisible();};

test.beforeAll(async()=>{
 coach=await account('Coach','coach');client=await account('Sam');
 const id=client.user.id;
 check(await admin.from('daily_logs').insert([
  // Vandaag: vaste keuzes uit de check-in, en tekst die Sam zelf schreef ("Suf" is ook een vaste keuze bij Wakker worden).
  {user_id:id,log_date:VANDAAG,data:{type:'daglog',datum:VANDAAG,gewicht:'80.4',slaap:'7u, 23u-06u',stappen:'9000',energie:'7',stemming:'8',training:'Ja, krachttraining',trainingDetails:'Squat 4x8, voelde zwaar',inslapen:'Minder dan 15 minuten',doorslapen:'1x kort wakker',wakker:'Suf',bristol:'Type 4 - gladde slang (ideaal)',morningWood:'Ja',lunch:'Salade met kip',notities:'Suf'}},
  {user_id:id,log_date:dag(1),data:{type:'daglog',datum:dag(1),gewicht:'80.9',energie:'6',training:'Nee, rustdag'}},
  {user_id:id,log_date:dag(3),data:{type:'daglog',datum:dag(3)}},
 ]));
 check(await admin.from('workout_logs').insert(TRAININGEN.map(([terug,naam,kg,pushups,kuiten])=>({user_id:id,log_date:dag(terug),request_id:randomUUID(),data:{datum:dag(terug),program_id:'taal2a',workout_id:'w1',workout_name:naam,sets:[set('ex_001',BENCH,kg,5,1),set('ex_001',BENCH,kg,5,2),set('ex_005','Push-up',0,pushups,3),...(kuiten?[{exercise_name:'Kuiten',set_num:4,reps:12,weight_kg:kuiten}]:[])]}}))));
 check(await admin.from('feedback').insert({user_id:id,log_date:VANDAAG,status:'published',author_id:coach.user.id,data:{text:'Sterker dan vorige week. Hou dit vol.',actions:'Voeding'}}));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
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
 if(client)for(const tabel of ['feedback','workout_logs','daily_logs','weekly_summaries'])await admin.from(tabel).delete().eq('user_id',client.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Nederlands blijft zoals het was: Progressie en het Dagboek, zonder dat het woordenboek wordt opgehaald',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,client);
 for(const [pad,klaar] of [['daglog','#rijen [data-vraag=slaap]:not([disabled])'],['dagboek','.journal-entry'],['metingen','#dag-naam:not(:empty)']]){
  await page.goto(`${origin}/app/${pad}.html`);await expect(page.locator(klaar).first()).toBeVisible();await expect(page.locator('html')).toHaveAttribute('lang','nl');
 }

 const open=opent(page),gisteren=voluit(dag(1),'nl-BE'),laatst=voluit(dag(2),'nl-BE');
 await open();
 await expect(page).toHaveTitle('Progressie | MDK');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 expect(await page.locator('main').getAttribute('lang')).toBeNull();
 await expect(page.locator('.prog-kop h1')).toHaveText('Progressie');await expect(page.locator('.prog-deel')).toHaveAttribute('aria-label','Delen');
 await expect(page.locator('.prog-coach-kop')).toHaveText('Van je coach, vandaag');await expect(page.locator('.prog-coach-regel')).toHaveText('Sterker dan vorige week. Hou dit vol.');
 await expect(page.locator('.prog-zin')).toHaveText('Je bench press ging in vier weken van 70 naar 82,5 kg.');
 // Sam logt geen eten: een kaart zonder gegevens staat er niet.
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Gewicht','Kracht','Training']);
 await expect(page.locator('.prog-kaart strong')).toHaveText(['80,7 kg','Gaat vooruit',/^1(,5)? per week$/]);
 await expect(page.locator('.prog-kaart-zin')).toHaveText([`0,2 kg minder sinds ${gisteren}`,'2 van je 3 oefeningen','5 trainingen in 90 dagen']);
 // Onder de kaarten: twee wegingen zijn nog geen lijn van begin tot nu, vijf trainingen in vier weken wel.
 await expect(page.locator('[data-onder="delen"]')).toBeVisible();
 await expect(page.locator('.prog-onder h2')).toHaveText(['Van begin tot nu','Spieren','Delen']);await expect(page.locator('[data-lijn]')).toHaveText(['Volume','Trainingen']);
 await expect(page.locator('[data-klein]')).toHaveText(['Mijn maand','Records','Spieren']);
 // Gewicht: met een komma, zoals overal in het Nederlands; twee wegingen geven al een verschil en een lijn.
 await open('?deel=gewicht');
 await expect(page).toHaveTitle('Gewicht | MDK');await expect(page.locator('#gewicht-kop')).toHaveText(`80,7 kg 0,2 kg minder sinds ${gisteren}`);
 await expect(page.locator('.prog-stap')).toHaveAttribute('aria-label','Gewicht van gisteren tot vandaag: gemiddeld van 80,9 naar 80,7 kg');
 await expect(page.locator('.prog-voet a')).toHaveText('Alle 2 metingen');
 await open('?deel=gewicht&toon=metingen');
 await expect(page.locator('.prog-tabel th[scope="col"]')).toHaveText(['Datum','Gewicht']);await expect(page.locator('.prog-tabel tbody tr').first().locator('th,td')).toHaveText(['Vandaag','80,4 kg']);
 // Kracht: Kuiten is nog maar twee keer gedaan, dus daar staat nog geen oordeel bij.
 await open('?deel=kracht');
 await expect(page.locator('[data-oefening] b')).toHaveText([BENCH,'Push-up','Kuiten']);await expect(page.locator('[data-oefening] .prog-rij-rechts')).toHaveText(['Gaat vooruit','Gaat vooruit']);
 await expect(page.locator('[data-oefening] .prog-rij-tekst>span')).toHaveText([`82,5 kg × 5, op ${laatst}`,`15 herhalingen, op ${laatst}`,`45 kg × 12, op ${laatst}`]);
 await expect(page.locator('.prog-vak--klein b')).toHaveText(['Records','Welke spieren je traint','Vorige trainingen']);
 await open('?deel=kracht&toon=records');
 await expect(page.locator('.prog-record-zin')).toHaveText(['82,5 kg, 5 keer. Je vorige record was 80 kg.','45 kg, 12 keer. Je vorige record was 40 kg.','15 keer. Je vorige record was 13 keer.']);
 await open('?deel=kracht&toon=spieren');
 await expect(page.locator('.prog-keuze')).toHaveText(['7 dagen','30 dagen','Man','Vrouw']);
 await expect(page.locator('.spier-rij b')).toHaveText(['Borst','Triceps','Schouders','Buik']);await expect(page.locator('.spier-sets')).toHaveText(['3 sets','1,5 sets','1 set','0,5 sets']);
 await open('?deel=kracht&toon=trainingen');
 await expect(page.locator('.prog-vak a.prog-rij')).toHaveCount(5);await expect(page.locator('.prog-vak a.prog-rij .prog-rij-tekst>span').first()).toHaveText(`${laatst}, 4 sets, 1.365 kg`);
 await open('?deel=training');
 await expect(page.locator('.prog-blok h2')).toHaveText(['Trainingen per week','Totaal volume per week']);await expect(page.locator('.prog-feiten dt')).toHaveText(['Totaal volume, laatste 30 dagen','Trainingen dit jaar']);
 await expect(page.locator('.prog-feiten dd')).toHaveText(['4.870 kg',String(DIT_JAAR)]);
 await open('?deel=voeding');await expect(page.locator('.prog-leeg')).toContainText('Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet.');
 await noOverflow(page);
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(fouten).toEqual([]);
});

test('English: Progressie en al haar pagina’s staan in het Engels; de feedback van de coach en de namen van workouts en oefeningen blijven staan',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,client);await kiesEngels(page);
 const open=opent(page),gisteren=voluit(dag(1),'en-GB'),laatst=voluit(dag(2),'en-GB'),kop=page.locator('.prog-kop h1'),terug=page.locator('.prog-kop .terug'),venster=page.locator('#oefening-venster');
 // Elke pagina: niets in het Nederlands behalve wat de coach en de klant zelf schreven, alles past, en elke knop is te raken.
 const nakijken=async naam=>{
  const tekst=await page.evaluate(()=>{const kopie=document.querySelector('main').cloneNode(true);kopie.querySelectorAll('.prog-coach-regel').forEach(el=>el.remove());return kopie.textContent;});
  expect(tekst,naam).not.toMatch(/\b(je|jouw|van|naar|sinds|minder|meer|gaat|blijft|gewicht|kracht|trainingen|voeding|vorige|herhalingen|keer|vandaag|gisteren|dagen|weken|alle|delen|zwaarste|hoe zwaar|datum|meting|metingen|gemiddeld|laatste|borst|schouders)\b/i);
  await expect(page.locator('.tik,.tik-los')).toHaveCount(0);await noOverflow(page);expect(await laagste(page,'main button,main a'),naam).toBeGreaterThanOrEqual(43.9);
  await smal(page);await beeld(page,`taal2-progressie-${naam}-en`,{fullPage:true});
 };
 await open();
 await expect(page).toHaveTitle('Progress | MDK');
 // De pagina zegt zelf dat ze Engels is, zoals de andere vertaalde pagina's.
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main')).toHaveAttribute('lang','en');await expect(venster).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Progress/);
 await expect(kop).toHaveText('Progress');
 // De regel van de coach: de vaste tekst is Engels, wat de coach schreef niet.
 await expect(page.locator('.prog-coach-kop')).toHaveText('From your coach, today');await expect(page.locator('.prog-coach-regel')).toHaveText('Sterker dan vorige week. Hou dit vol.');
 await expect(page.locator('.prog-zin')).toHaveText('Your bench press went from 70 to 82.5 kg in four weeks.');
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Weight','Strength','Training']);
 await expect(page.locator('.prog-kaart strong')).toHaveText(['80.7 kg','Improving',/^1(\.5)? per week$/]);
 await expect(page.locator('.prog-kaart-zin')).toHaveText([`0.2 kg less since ${gisteren}`,'2 of your 3 exercises','5 workouts in 90 days']);
 // Onder de kaarten: de lijn van begin tot nu, de spieren en de kleine deelkaarten. Het vakje bij een punt is ook Engels.
 await expect(page.locator('[data-onder="delen"]')).toBeVisible();
 await expect(page.locator('.prog-onder h2')).toHaveText(['From the start until now','Muscles','Share']);await expect(page.locator('[data-lijn]')).toHaveText(['Volume','Workouts']);
 const lang=page.locator('[data-onder="begin"]');
 await lang.locator('.prog-vlak').tap({position:{x:2,y:90}});await expect(lang.locator('.prog-wolk')).toHaveText(/^[\d,]+ kg per week\d{1,2} [A-Z][a-z]+( \d{4})?$/);await lang.locator('.prog-vlak').tap({position:{x:2,y:90}});
 await expect(page.locator('[data-onder="spieren"] a')).toHaveText('All muscles');await expect(page.locator('[data-klein]')).toHaveText(['My month','Records','Muscles']);
 await expect(page.locator('[data-klein="maand"]')).toHaveAttribute('aria-label','Share My month');
 await nakijken('hoofd');

 // Delen: het venster en de drie kaarten.
 await expect(page.locator('.prog-deel')).toHaveAttribute('aria-label','Share');await page.locator('.prog-deel').click();
 await expect(venster.locator('h2')).toHaveText('Share');await expect(venster.locator('[data-sluit]')).toHaveAttribute('aria-label','Close');
 await expect(venster.locator('[data-deelkaart]')).toHaveText(['My month','Records','Muscles']);
 expect(await venster.locator('canvas').getAttribute('aria-label')).toMatch(/^My month, \d{1,2} [A-Z][a-z]+ to \d{1,2} [A-Z][a-z]+ \d{4}$/);
 await expect(venster.locator('#bewaar-knop')).toHaveText('Save');await expect(venster.locator('#bewaar-knop')).toBeEnabled();
 if(await venster.locator('#deel-knop').count())await expect(venster.locator('#deel-knop')).toHaveText('Share');
 expect((await venster.locator('#bewaar-knop').boundingBox()).height).toBeGreaterThanOrEqual(44);
 await beeld(page,'taal2-progressie-deelkaart-en');
 await venster.locator('[data-deelkaart="spieren"]').click();expect(await venster.locator('canvas').getAttribute('aria-label')).toMatch(/^My muscles, /);
 await venster.locator('[data-sluit]').click();

 // Gewicht.
 await page.locator('[data-kaart="gewicht"]').click();await expect(kop).toHaveText('Weight');await expect(page).toHaveTitle('Weight | MDK');await expect(terug).toHaveText('Progress');
 await expect(page.locator('#gewicht-kop')).toHaveText(`80.7 kg 0.2 kg less since ${gisteren}`);
 await expect(page.locator('#content .prog-keuzes')).toHaveAttribute('aria-label','Period');await expect(page.locator('[data-periode]')).toHaveText(['30 days','90 days','1 year','All time']);
 await expect(page.locator('.prog-stap')).toHaveAttribute('aria-label','Weight from yesterday to today: average from 80.9 to 80.7 kg');
 await expect(page.locator('#gewicht-beeld .prog-uitleg')).toHaveText('The yellow line is your seven-day average. The grey dots are single weigh-ins: those may go up and down.');
 await expect(page.locator('a.prog-knop')).toHaveText('Add measurement');await expect(page.locator('#gewicht-verbergen')).toHaveText('Hide card');
 await nakijken('gewicht');
 await page.locator('.prog-voet a',{hasText:'All 2 measurements'}).click();await expect(kop).toHaveText('All measurements');await expect(terug).toHaveText('Weight');
 await expect(page.locator('.prog-tabel th[scope="col"]')).toHaveText(['Date','Weight']);await expect(page.locator('.prog-tabel tbody tr').first().locator('th,td')).toHaveText(['Today','80.4 kg']);
 await nakijken('metingen');

 // Kracht: de namen van de oefeningen blijven ("Kuiten" is ook een spier).
 await open('?deel=kracht');await expect(kop).toHaveText('Strength');
 await expect(page.locator('[data-oefening] b')).toHaveText([BENCH,'Push-up','Kuiten']);await expect(page.locator('[data-oefening] .prog-rij-rechts')).toHaveText(['Improving','Improving']);
 await expect(page.locator('[data-oefening] .prog-rij-tekst>span')).toHaveText([`82.5 kg × 5, on ${laatst}`,`15 reps, on ${laatst}`,`45 kg × 12, on ${laatst}`]);
 await expect(page.locator('.prog-vak--klein b')).toHaveText(['Records','Which muscles you train','Previous workouts']);await expect(page.locator('.prog-vak--klein .prog-rij-rechts')).toHaveText(['3','7 days','5']);
 await nakijken('kracht');
 await page.locator('[data-oefening]').first().click();
 await expect(venster.locator('h2')).toHaveText(BENCH);
 await expect(venster.locator('.prog-verloop b')).toHaveText('Improving');await expect(venster.locator('.prog-verloop span')).toHaveText('From 77.5 kg × 5 to 82.5 kg × 5.');
 await expect(venster.locator('.prog-uitleg')).toHaveText('Your heaviest set, each time.');
 await expect(venster.locator('.prog-stap')).toHaveAttribute('aria-label',`${BENCH}: from 70 kg × 5 (${voluit(dag(28),'en-GB')}) to 82.5 kg × 5 (${laatst})`);
 await expect(venster.locator('thead th')).toHaveText(['All time','30 days']);
 await expect(venster.locator('tbody th')).toHaveText(['Heaviest set','Estimated max','Most volume']);
 await expect(venster.locator('tbody tr').nth(1).locator('td strong').first()).toHaveText('96.3 kg');
 await expect(venster.locator('tbody tr').first().locator('td small').first()).toHaveText(laatst);
 await beeld(page,'taal2-progressie-oefening-en');
 // Ook het venster van een oefening past op een smal scherm.
 await smal(page,async()=>expect(await venster.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true));
 await venster.locator('[data-sluit]').click();
 await open('?deel=kracht&toon=oefeningen');await expect(kop).toHaveText('All exercises');await expect(page.locator('h2.prog-kopje')).toHaveText(['Improving','Other exercises']);
 await nakijken('oefeningen');
 await open('?deel=kracht&toon=records');
 await expect(page.locator('.prog-rij--record b')).toHaveText([BENCH,'Kuiten','Push-up']);
 await expect(page.locator('.prog-record-zin')).toHaveText(['82.5 kg, 5 times. Your previous record was 80 kg.','45 kg, 12 times. Your previous record was 40 kg.','15 times. Your previous record was 13 times.']);
 await nakijken('records');

 // De spierkaart.
 await open('?deel=kracht&toon=spieren');await expect(kop).toHaveText('Muscles');
 await expect(page.locator('.prog-keuzes').first()).toHaveAttribute('aria-label','Period');await expect(page.locator('.prog-keuzes--midden')).toHaveAttribute('aria-label','Body');
 await expect(page.locator('.prog-keuze')).toHaveText(['7 days','30 days','Man','Woman']);
 expect(await page.locator('#spieren .spierkaart-svg').evaluateAll(n=>n.map(svg=>svg.getAttribute('aria-label')))).toEqual(['Front of the body','Back of the body']);
 expect(await page.locator('#spieren .spierkaart-svg').first().locator('path[data-spier="borst"] title').first().textContent()).toBe('Chest');
 await expect(page.locator('.spier-rij b')).toHaveText(['Chest','Triceps','Shoulders','Abs']);await expect(page.locator('.spier-sets')).toHaveText(['3 sets','1.5 sets','1 set','0.5 sets']);
 await page.locator('[data-periode="30"]').click();
 await expect(page.locator('[data-periode="30"]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('.spier-sets').first()).toHaveText('15 sets');
 await nakijken('spieren');
 await page.locator('.spier-rij').first().click();
 await expect(venster.locator('h2')).toHaveText('Chest');await expect(venster.locator('.prog-uitleg')).toHaveText('15 sets in 30 days');
 // De oefeningen in het venster dragen hun naam uit de oefenlijst.
 await expect(venster.locator('tbody th')).toHaveText([BENCH,'Push-up']);await expect(venster.locator('tbody td')).toHaveText(['10 sets','5 sets']);
 await venster.locator('[data-sluit]').click();

 // Vorige trainingen: de naam die de coach aan de workout gaf ("Spieren") blijft staan, ook als titel van haar pagina.
 await open('?deel=kracht&toon=trainingen');await expect(kop).toHaveText('Previous workouts');
 const trainingen=page.locator('.prog-vak a.prog-rij');
 await expect(trainingen.locator('b')).toHaveText(['Spieren','Upper A','Upper A','Upper A','Upper A']);await expect(trainingen.locator('.prog-rij-tekst>span').first()).toHaveText(`${laatst}, 4 sets, 1,365 kg`);
 await nakijken('trainingen');
 await trainingen.first().click();await expect(kop).toHaveText('Spieren');await expect(terug).toHaveText('Previous workouts');
 await expect(page.locator('.prog-vak--oefening h2')).toHaveText([BENCH,'Push-up','Kuiten']);
 await expect(page.locator('.prog-tabel--sets').first().locator('thead th')).toHaveText(['Set','Reps','Kg','How hard']);await expect(page.locator('.prog-tabel--sets').first().locator('tbody tr').first().locator('th,td')).toHaveText(['1','5','82.5','8']);
 await nakijken('training-sets');

 // Training en Voeding.
 await open('?deel=training');await expect(kop).toHaveText('Training');
 await expect(page.locator('.prog-blok h2')).toHaveText(['Workouts per week','Total volume per week']);await expect(page.locator('.prog-stap').first()).toHaveAttribute('aria-label',/^Workouts per week, the last \d+ weeks: /);
 // Een schermlezer hoort bij elke staaf de waarde en de week, ook in het Engels.
 await expect(page.locator('.prog-stap').first()).toHaveAttribute('aria-valuetext',/^\d workouts?, this week$/);
 await expect(page.locator('.prog-feiten dt')).toHaveText(['Total volume, last 30 days','Workouts this year']);await expect(page.locator('.prog-feiten dd')).toHaveText(['4,870 kg',String(DIT_JAAR)]);
 await nakijken('training');
 await open('?deel=voeding');await expect(kop).toHaveText('Nutrition');
 await expect(page.locator('.prog-leeg')).toContainText('Log your first meal and you will see here what you eat on average.');await expect(page.locator('.prog-leeg .knop')).toHaveText('To your nutrition');
 await nakijken('voeding');
 expect(opgevraagd).toContain('/assets/i18n/en-progressie.js');

 // Terug naar Nederlands: Progressie staat er weer zoals voorheen.
 await page.evaluate(()=>localStorage.setItem('mdk2-taal','nl'));
 await open();
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Gewicht','Kracht','Training']);await expect(page.locator('.prog-zin')).toHaveText('Je bench press ging in vier weken van 70 naar 82,5 kg.');
 await expect(page).toHaveTitle('Progressie | MDK');expect(await page.locator('main').getAttribute('lang')).toBeNull();
 await open('?deel=kracht&toon=records');await expect(page.locator('.prog-record-zin').first()).toHaveText('82,5 kg, 5 keer. Je vorige record was 80 kg.');
 expect(fouten).toEqual([]);
});
