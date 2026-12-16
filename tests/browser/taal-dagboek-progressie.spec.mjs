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

// Taalkeuze Nederlands/Engels, fase 2, deel A (18/11/2026): het dagboek, de dagelijkse check-in, de weeklog en de
// pagina Progressie. Nederlands blijft zoals het was; na de keuze English staan deze schermen in het Engels, met
// gevulde gegevens. Wat de klant zelf schreef, de naam die de coach aan een workout gaf, de naam van een oefening
// en de feedback van de coach worden niet vertaald, ook niet als het toevallig een woord uit het woordenboek is.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,client,coach;
const opgevraagd=[];
const VANDAAG=today();
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const datumIn=(iso,locale,opties={day:'numeric',month:'short',year:'numeric'})=>new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale,{...opties,timeZone:'Europe/Brussels'});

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
// De kleinste letter van een zichtbaar invoerveld, en de laagste zichtbare knop van een soort.
const kleinsteInvoer=page=>page.evaluate(()=>Math.min(...[...document.querySelectorAll('main input:not([type=hidden]),main textarea,main select')].filter(el=>el.getClientRects().length).map(el=>parseFloat(getComputedStyle(el).fontSize))));
const laagste=(page,kiezer)=>page.evaluate(k=>Math.min(...[...document.querySelectorAll(k)].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect().height)),kiezer);
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await noOverflow(page);if(werk)await werk();await page.setViewportSize({width:390,height:785});};

const set=(exercise_id,exercise_name,weight_kg,reps,set_num=1)=>({exercise_id,exercise_name,set_num,reps,weight_kg,rpe:8});
const BENCH='Bench Press (Barbell)';
// Vijf trainingen met een oplopende bench press en push-ups (records en "Sterker"), en een eigen oefening die
// "Kuiten" heet. De laatste workout noemde de coach "Spieren": beide zijn woorden uit het woordenboek.
const TRAININGEN=[[28,'Upper A',70,10,null],[21,'Upper A',75,11,null],[14,'Upper A',77.5,12,40],[7,'Upper A',80,13,null],[2,'Spieren',82.5,15,45]];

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

test('Nederlands blijft zoals het was: dagboek, check-in, weeklog en Progressie, zonder dat het woordenboek wordt opgehaald',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);
 await page.goto(`${origin}/app/dagboek.html`);
 await expect(page.locator('.journal-entry')).toHaveCount(3);
 await expect(page).toHaveTitle('Dagboek — MDK');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('main .page-heading')).toHaveText('Eerdere check-insJouw dagboek.Nieuwste dagen eerst.');
 await expect(page.locator('#journal-filter label')).toHaveText(['Van','Tot en met']);await expect(page.locator('#journal-show')).toHaveText('Toon periode');
 await expect(page.locator('#journal-range')).toHaveText(`${datumIn(dag(29),'nl-BE')} tot en met ${datumIn(VANDAAG,'nl-BE')} · nieuwste dagen eerst · 50 per pagina`);
 await expect(page.locator('#journal-page')).toHaveText('Pagina 1 · 3 dagen');
 const eerste=page.locator('.journal-entry').first();
 await expect(eerste.locator('h2')).toHaveText(datumIn(VANDAAG,'nl-BE'));
 await expect(eerste.locator('.journal-overview dt')).toHaveText(['Slaap','Stappen','Energie','Gewicht']);
 await expect(eerste.locator('.journal-overview dd')).toHaveText(['7u, 23u-06u','9000','7 / 10','80.4 kg']);
 await expect(eerste.locator('summary')).toHaveText(`Volledige check-in van ${datumIn(VANDAAG,'nl-BE')}`);
 await eerste.locator('summary').click();
 await expect(eerste.locator('.journal-details h3')).toHaveText(['Lichaam en training','Hoe je je voelde','Voeding','Slaap en herstel','Extra signalen']);
 await expect(eerste.locator('.journal-details dd').nth(3)).toHaveText('Ja, krachttraining');
 await expect(page.locator('.journal-entry').nth(1).locator('.journal-overview dd')).toHaveText(['Niet ingevuld','Niet ingevuld','6 / 10','80.9 kg']);
 await expect(page.locator('.journal-entry').nth(2).locator('p.stil')).toHaveText('Voor deze dag is alleen de datum opgeslagen.');
 await expect(page.locator('.journal-pagination')).toHaveAttribute('aria-label','Dagboekpagina’s');
 await expect(page.locator('.journal-pagination button')).toHaveText(['Vorige pagina','Volgende pagina']);
 await expect(page.locator('main .action-link')).toHaveText('Nieuwe dagelijkse check-in');
 await noOverflow(page);

 await page.goto(`${origin}/app/daglog.html`);
 await expect(page.locator('#melding-laden')).toHaveText(`Je hebt ${datumIn(VANDAAG,'nl-BE',{weekday:'long',day:'numeric',month:'long'})} al gelogd. Aanpassen en opnieuw versturen werkt de log bij.`);
 await expect(page).toHaveTitle('Dagelijkse check-in — MDK Loggen');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('main h1')).toHaveText('Dagelijkse check-in');
 await expect(page.locator('.sectietitel')).toHaveText(['Hoe was vandaag fysiek','Hoe voelde je je']);
 await expect(page.locator('main summary')).toHaveText(['Training en slaap-score · optioneel','Stemming en stress · optioneel','Voeding uitschrijven · optioneel','Hydratatie en herstel · optioneel','Extra signalen en notities · optioneel']);
 await expect(page.locator('.keuze[data-doel="training"] button')).toHaveText(['Ja, krachttraining','Ja, cardio','Ja, andere sport','Nee, rustdag','Nee, geen tijd of energie']);
 await expect(page.locator('.keuze[data-doel="training"] button.gekozen')).toHaveText('Ja, krachttraining');
 // De namen voor een schermlezer zijn in het Nederlands de veldnamen, zoals altijd.
 await expect(page.locator('.schaal[data-doel="energie"]')).toHaveAttribute('aria-label','energie');
 await expect(page.locator('.schaal[data-doel="energie"] button').nth(6)).toHaveAttribute('aria-label','energie: 7 van 10');
 await expect(page.locator('.keuze[data-doel="morning-wood"]')).toHaveAttribute('aria-label','morning wood');
 await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','76,5');await expect(page.locator('#slaap')).toHaveAttribute('placeholder','7u, 23u-06u');
 await expect(page.locator('#bristol option')).toHaveText(['Selecteer...','Type 1 - harde keuteltjes','Type 2 - knobbelige worst','Type 3 - worst met barsten','Type 4 - gladde slang (ideaal)','Type 5 - zachte stukjes','Type 6 - pluizig','Type 7 - waterig']);
 await expect(page.locator('#knop-foto')).toHaveText('Foto toevoegen');await expect(page.locator('#knop-verstuur')).toHaveText('Versturen');
 await expect(page.locator('.checkin-links')).toHaveAttribute('aria-label','Meer registraties');await expect(page.locator('.checkin-links a')).toHaveText('Eerdere check-ins');
 await noOverflow(page);

 await page.goto(`${origin}/app/weeklog.html`);
 await expect(page.locator('#week-status')).toHaveText(/^Wordt opgeslagen als week \d{4}-W\d{2}\. Nog geen registratie voor deze week\.$/);
 await expect(page).toHaveTitle('Weeklog — MDK Loggen');await expect(page.locator('main h1')).toHaveText('Weeklog');
 await expect(page.locator('main h2')).toHaveText(['Welke week','Reflectie','Voor Max']);
 await expect(page.locator('.schaal[data-naam="libido"]')).toHaveAttribute('aria-label','libido');
 await expect(page.locator('.schaal[data-naam="huidkwaliteit"] button').first()).toHaveAttribute('aria-label','huidkwaliteit: 1 van 10');
 await expect(page.locator('#foto-keuzes button')).toHaveText(['Ja, voor- en achterkant','Ja, alleen voorkant','Nee']);
 await expect(page.locator('#knop-verstuur')).toHaveText('Verstuur week');
 await noOverflow(page);

 await page.goto(`${origin}/app/progressie.html`);
 await expect(page.locator('.progress-summary')).toBeVisible();
 await expect(page).toHaveTitle('Progressie — MDK');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 expect(await page.locator('main').getAttribute('lang')).toBeNull();
 await expect(page.locator('main .page-heading')).toHaveText('Jouw ontwikkelingElke stap telt.');
 await expect(page.locator('.home-coach .eyebrow')).toHaveText(`Van je coach · ${datumIn(VANDAAG,'nl-BE')}`);
 await expect(page.locator('.home-coach .action-link')).toHaveText('Alle feedback');
 await expect(page.locator('.coach-action strong')).toHaveText('Jouw volgende stap');
 await expect(page.locator('.progress-kop')).toHaveText('Laatste 30 dagen');
 await expect(page.locator('.progress-summary span')).toHaveText(['Trainingen','Dagen ingecheckt','Nieuwe records']);
 await expect(page.locator('.progress-summary strong')).toHaveText(['5','3','3']);
 await expect(page.locator('#content h2')).toHaveText(['Gewicht','Je trainingen','Spieren','Records','Je oefeningen','Delen']);
 // Het gewicht staat met een komma, zoals overal in het Nederlands; twee metingen geven al een verschil en een lijn.
 await expect(page.locator('.gewicht-nu strong')).toHaveText('80,4 kg');await expect(page.locator('.gewicht-nu span')).toHaveText(`−0,5 kg sinds ${datumIn(dag(1),'nl-BE',{day:'numeric',month:'short'})}`);
 await expect(page.locator('.gewicht-grafiek')).toHaveCount(1);await expect(page.locator('#gewicht .keuze')).toHaveCount(0);
 await expect(page.locator('#spieren .keuze')).toHaveText(['7 dagen','30 dagen','Man','Vrouw']);
 await expect(page.locator('#spieren .spier-rij .row-title')).toHaveText(['Borst','Triceps','Schouders','Buik']);
 await expect(page.locator('#spieren .spier-sets')).toHaveText(['3 sets','1,5 sets','1 set','0,5 sets']);
 await expect(page.locator('#records .row-detail')).toHaveText([`Zwaarste set · 82,5 kg × 5 · ${datumIn(dag(2),'nl-BE')}`,`Zwaarste set · 45 kg × 12 · ${datumIn(dag(2),'nl-BE')}`,`Meeste herhalingen · 15 herhalingen · ${datumIn(dag(2),'nl-BE')}`]);
 await expect(page.locator('#oefeningen .row-detail')).toHaveText(['82,5 kg × 5 · 5 sessies','45 kg × 12 · 2 sessies','15 herhalingen · 5 sessies']);
 await expect(page.locator('#oefeningen .status-pill')).toHaveText(['Sterker','Sterker']);
 await expect(page.locator('#delen .keuze')).toHaveText(['Mijn maand','Records','Spieren']);
 await expect(page.locator('.progress-table th')).toHaveText(['Datum','Gewicht (kg)']);
 await expect(page.locator('.progress-table tbody tr').first().locator('td')).toHaveText([datumIn(VANDAAG,'nl-BE'),'80,4']);
 await expect(page.locator('#trainingen .week-grafiek--aantal .week-titel')).toHaveText('Trainingen per week');await expect(page.locator('#trainingen figcaption span').last()).toHaveText('Deze week');
 await expect(page.locator('#trainingen .data-row')).toHaveCount(3);await expect(page.locator('#trainingen .lijst-meer')).toHaveText('Alle 5 trainingen tonen');
 await noOverflow(page);
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(fouten).toEqual([]);
});

test('English: het dagboek, de check-in en de weeklog staan in het Engels; wat de klant schreef en wat bewaard wordt blijft Nederlands',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);
 // De klant kiest zelf English op de pagina Meer.
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('.meer-taal').getByRole('button',{name:'English'}).click();
 await expect(page.locator('main h1')).toHaveText('More.');

 // --- Het dagboek ---
 await page.goto(`${origin}/app/dagboek.html`);
 await expect(page.locator('.journal-entry')).toHaveCount(3);
 await expect(page).toHaveTitle('Journal · MDK');await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 await expect(page.locator('main .page-heading')).toHaveText('Earlier check-insYour journal.Newest days first.');
 await expect(page.locator('#journal-filter label')).toHaveText(['From','To']);await expect(page.locator('#journal-show')).toHaveText('Show period');
 const vandaagEn=datumIn(VANDAAG,'en-GB');
 expect(vandaagEn).toMatch(/^\d{1,2} [A-Z][a-z]{2,3} \d{4}$/);
 await expect(page.locator('#journal-range')).toHaveText(`${datumIn(dag(29),'en-GB')} to ${vandaagEn} · newest days first · 50 per page`);
 await expect(page.locator('#journal-page')).toHaveText('Page 1 · 3 days');
 const eerste=page.locator('.journal-entry').first();
 await expect(eerste.locator('h2')).toHaveText(vandaagEn);
 await expect(eerste.locator('.journal-overview dt')).toHaveText(['Sleep','Steps','Energy','Weight']);
 // Wat Sam invulde, blijft zoals het bewaard is.
 await expect(eerste.locator('.journal-overview dd')).toHaveText(['7u, 23u-06u','9000','7 / 10','80.4 kg']);
 await expect(eerste.locator('.journal-note')).toHaveText('Suf');
 await expect(eerste.locator('summary')).toHaveText(`Full check-in of ${vandaagEn}`);
 await eerste.locator('summary').click();
 await expect(eerste.locator('.journal-details h3')).toHaveText(['Body and training','How you felt','Nutrition','Sleep and recovery','Extra signals']);
 await expect(eerste.locator('.journal-details dt')).toHaveText(['Morning weight (kg)','Sleep','Steps','Training','Training details','Energy (1 to 10)','Mood (1 to 10)','Lunch','Falling asleep','Sleeping through','Waking up','Stool Bristol type','Morning wood','Your notes']);
 // De vaste keuzes uit de check-in staan in het Engels; vrije tekst niet, ook niet de notitie "Suf".
 await expect(eerste.locator('.journal-details dd')).toHaveText(['80.4','7u, 23u-06u','9000','Yes, strength training','Squat 4x8, voelde zwaar','7','8','Salade met kip','Less than 15 minutes','Awake briefly once','Groggy','Type 4 - smooth snake (ideal)','Yes','Suf']);
 await expect(page.locator('.journal-entry').nth(1).locator('.journal-overview dd')).toHaveText(['Not filled in','Not filled in','6 / 10','80.9 kg']);
 await expect(page.locator('.journal-entry').nth(2).locator('p.stil')).toHaveText('Only the date was saved for this day.');
 await expect(page.locator('.journal-pagination')).toHaveAttribute('aria-label','Journal pages');
 await expect(page.locator('.journal-pagination button')).toHaveText(['Previous page','Next page']);
 await expect(page.locator('main .action-link')).toHaveText('New daily check-in');
 expect(await page.locator('main').innerText()).not.toMatch(/Jouw|Nieuwste|Toon periode|Pagina|Volledige|Slaap|Stappen|Gewicht|Niet ingevuld|Vorige|Volgende|krachttraining/);
 await noOverflow(page);
 expect(await kleinsteInvoer(page)).toBeGreaterThanOrEqual(16);
 expect(await laagste(page,'#journal-show,.journal-pagination button')).toBeGreaterThanOrEqual(44);
 await beeld(page,'taal2-dagboek-en',{fullPage:true});
 await smal(page,async()=>{expect(await laagste(page,'#journal-show,.journal-pagination button')).toBeGreaterThanOrEqual(44);});
 // Een periode zonder check-ins, en een ongeldige periode.
 await page.locator('#journal-from').fill('2020-01-01');await page.locator('#journal-to').fill('2020-01-31');await page.locator('#journal-show').click();
 await expect(page.locator('.empty-state')).toHaveText('No check-ins in this period.Choose a different period or add a daily check-in.');
 await expect(page.locator('#journal-page')).toHaveText('Page 1 · 0 days');
 await page.locator('#journal-from').fill('2020-02-01');await page.locator('#journal-show').click();
 await expect(page.locator('#journal-content .error-state')).toHaveText('Choose a valid period. The end date must be on or after the start date.');

 // --- De dagelijkse check-in ---
 await page.goto(`${origin}/app/daglog.html`);
 await expect(page.locator('#melding-laden')).toHaveText(/^You have already logged [A-Z][a-z]+,? \d{1,2} [A-Z][a-z]+\. Editing and sending again updates the log\.$/);
 await expect(page).toHaveTitle('Daily check-in · MDK Loggen');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main h1')).toHaveText('Daily check-in');
 await expect(page.locator('.sectietitel')).toHaveText(['How was today physically','How did you feel']);
 await expect(page.locator('main summary')).toHaveText(['Training and sleep score · optional','Mood and stress · optional','Write out your meals · optional','Hydration and recovery · optional','Extra signals and notes · optional']);
 await expect(page.locator('label[for="datum"]')).toHaveText('Day');await expect(page.locator('label[for="gewicht"]')).toHaveText('Morning weight (kg)');
 await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','76.5');await expect(page.locator('#slaap')).toHaveAttribute('placeholder','7h, 23:00-06:00');
 // De knoppen tonen Engels, maar dragen en bewaren de Nederlandse waarde; de bewaarde keuze is aangeduid.
 const training=page.locator('.keuze[data-doel="training"] button');
 await expect(training).toHaveText(['Yes, strength training','Yes, cardio','Yes, another sport','No, rest day','No, no time or energy']);
 expect(await training.evaluateAll(n=>n.map(k=>k.dataset.waarde))).toEqual(['Ja, krachttraining','Ja, cardio','Ja, andere sport','Nee, rustdag','Nee, geen tijd of energie']);
 await expect(page.locator('.keuze[data-doel="training"] button.gekozen')).toHaveText('Yes, strength training');
 await expect(page.locator('#training-details-blok')).toBeVisible();
 await expect(page.locator('label[for="training-details"]')).toHaveText('What did you do?');
 // Wat Sam schreef, staat er zoals hij het schreef.
 await expect(page.locator('#training-details')).toHaveValue('Squat 4x8, voelde zwaar');await expect(page.locator('#notities')).toHaveValue('Suf');
 await expect(page.locator('.keuze[data-doel="wakker"] button.gekozen')).toHaveText('Groggy');
 await expect(page.locator('#bristol option')).toHaveText(['Select...','Type 1 - hard lumps','Type 2 - lumpy sausage','Type 3 - sausage with cracks','Type 4 - smooth snake (ideal)','Type 5 - soft blobs','Type 6 - fluffy pieces','Type 7 - watery']);
 await expect(page.locator('#bristol')).toHaveValue('Type 4 - gladde slang (ideaal)');
 // Voor een schermlezer heet een groep in het Engels zoals het label erboven.
 await expect(page.locator('.schaal[data-doel="energie"]')).toHaveAttribute('aria-label','Energy');
 await expect(page.locator('.schaal[data-doel="energie"] button').nth(6)).toHaveAttribute('aria-label','Energy: 7 out of 10');
 await expect(page.locator('.schaal[data-doel="energie"] button').nth(6)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.keuze[data-doel="training"]')).toHaveAttribute('aria-label','Did you train today?');
 await expect(page.locator('.keuze[data-doel="morning-wood"]')).toHaveAttribute('aria-label','Morning wood (men)');
 await expect(page.locator('.schaal-labels').first()).toHaveText('exhaustedin top form');
 await expect(page.locator('#knop-foto')).toHaveText('Add photo');await expect(page.locator('#knop-foto svg')).toHaveCount(1);
 await expect(page.locator('#knop-verstuur')).toHaveText('Send');
 await expect(page.locator('.checkin-links')).toHaveAttribute('aria-label','More entries');await expect(page.locator('.checkin-links a')).toHaveText('Earlier check-ins');
 expect(await page.locator('#daglog-form').innerText()).not.toMatch(/Hoe |Gewicht|Slaap|Stappen|optioneel|Ontbijt|Versturen|krachttraining|rustdag|Stemming|Extra notities/);
 await noOverflow(page);
 expect(await kleinsteInvoer(page)).toBeGreaterThanOrEqual(16);
 expect(await laagste(page,'#knop-verstuur,.checkin-links .knop,.keuze button,#knop-foto,main summary')).toBeGreaterThanOrEqual(44);
 await beeld(page,'taal2-daglog-en',{fullPage:true});
 await smal(page,async()=>{expect(await laagste(page,'#knop-verstuur,.checkin-links .knop,.keuze button,main summary')).toBeGreaterThanOrEqual(44);});
 // Een andere keuze aantikken en versturen: de melding is Engels, in de databank staat de Nederlandse waarde.
 await training.nth(3).click();
 await expect(page.locator('.keuze[data-doel="training"] button.gekozen')).toHaveText('No, rest day');
 await expect(page.locator('#training-details-blok')).toBeHidden();
 await page.locator('#knop-verstuur').click();
 await expect(page.locator('#melding')).toHaveText(/^Thank you! Your daily log for [A-Z][a-z]+,? \d{1,2} [A-Z][a-z]+ has been saved\. See you tomorrow\.$/);
 await expect(page.locator('#knop-verstuur')).toHaveText('Send');
 const bewaard=check(await admin.from('daily_logs').select('data').eq('user_id',client.user.id).eq('log_date',VANDAAG).single()).data;
 expect(bewaard.training).toBe('Nee, rustdag');expect(bewaard.wakker).toBe('Suf');expect(bewaard.bristol).toBe('Type 4 - gladde slang (ideaal)');expect(bewaard.notities).toBe('Suf');expect(bewaard.energie).toBe('7');
 // Zonder datum: de melding van het formulier.
 await page.locator('#datum').fill('');await page.locator('#knop-verstuur').click();
 await expect(page.locator('#melding')).toHaveText('Choose a date first.');

 // --- De weeklog ---
 await page.goto(`${origin}/app/weeklog.html`);
 await expect(page.locator('#week-status')).toHaveText(/^Will be saved as week \d{4}-W\d{2}\. No entry for this week yet\.$/);
 await expect(page).toHaveTitle('Weekly log · MDK Loggen');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main h1')).toHaveText('Weekly log');
 await expect(page.locator('main h2')).toHaveText(['Which week','Reflection','For Max']);
 await expect(page.locator('main summary')).toHaveText(['Body composition · optional','Wellbeing this week · optional','Photo, cycle and extra notes · optional']);
 await expect(page.locator('label[for="week-van"]')).toHaveText('Week from');await expect(page.locator('label[for="goed"]')).toHaveText('What went well this week?');
 await expect(page.locator('#goed')).toHaveAttribute('placeholder','Trained 3 times as planned, very consistent sleep, no alcohol...');
 await expect(page.locator('#skin-rug')).toHaveAttribute('placeholder','Back');await expect(page.locator('#skin-biceps')).toHaveAttribute('placeholder','Biceps');
 await expect(page.locator('.schaal[data-naam="libido"]')).toHaveAttribute('aria-label','Libido this week');
 await expect(page.locator('.schaal[data-naam="huidkwaliteit"] button').first()).toHaveAttribute('aria-label','Skin quality this week: 1 out of 10');
 await expect(page.locator('#foto-keuzes button')).toHaveText(['Yes, front and back','Yes, front only','No']);
 expect(await page.locator('#foto-keuzes button').evaluateAll(n=>n.map(k=>k.dataset.waarde))).toEqual(['Ja, voor en achteraf','Ja, alleen voorkant','Nee']);
 await expect(page.locator('#knop-verstuur')).toHaveText('Send week');
 expect(await page.locator('#formulier').innerText()).not.toMatch(/Welke|Reflectie|optioneel|deze week|Verstuur/);
 await noOverflow(page);
 expect(await kleinsteInvoer(page)).toBeGreaterThanOrEqual(16);
 expect(await laagste(page,'#knop-verstuur,.keuzes button,main summary')).toBeGreaterThanOrEqual(44);
 // De meldingen van het formulier: een einddatum voor de startdatum.
 await page.locator('#week-tot').fill('2020-01-01');await page.locator('#knop-verstuur').click();
 await expect(page.locator('#melding')).toHaveText('The end date is before the start date. Adjust the dates.');
 await smal(page);
 expect(opgevraagd).toContain('/assets/i18n/en-dagboek.js');

 // Terug naar Nederlands: de schermen staan er weer zoals voorheen.
 await page.goto(`${origin}/app/meer.html`);
 await page.locator('.meer-taal').getByRole('button',{name:'Nederlands'}).click();
 await expect(page.locator('main h1')).toHaveText('Meer.');
 await page.goto(`${origin}/app/dagboek.html`);
 await expect(page.locator('.journal-entry')).toHaveCount(3);
 await expect(page).toHaveTitle('Dagboek — MDK');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('#journal-page')).toHaveText('Pagina 1 · 3 dagen');
 await expect(page.locator('.journal-entry').first().locator('.journal-overview dt')).toHaveText(['Slaap','Stappen','Energie','Gewicht']);
 await page.goto(`${origin}/app/daglog.html`);
 await expect(page.locator('#melding-laden')).toHaveText(/^Je hebt .* al gelogd\. Aanpassen en opnieuw versturen werkt de log bij\.$/);
 await expect(page.locator('.keuze[data-doel="training"] button.gekozen')).toHaveText('Nee, rustdag');
 await expect(page.locator('#knop-verstuur')).toHaveText('Versturen');
 expect(fouten).toEqual([]);
});

test('English: Progressie staat in het Engels met records, spieren en deelkaarten; de feedback van de coach en de namen van workouts en oefeningen blijven staan',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await login(page,client);await kiesEngels(page);
 await page.goto(`${origin}/app/progressie.html`);
 await expect(page.locator('.progress-summary')).toBeVisible();
 await expect(page).toHaveTitle('Progress · MDK');
 // De pagina zegt zelf dat ze Engels is, zoals de andere vertaalde pagina's.
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main')).toHaveAttribute('lang','en');await expect(page.locator('#oefening-venster')).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Progress/);
 await expect(page.locator('main .page-heading')).toHaveText('Your developmentEvery step counts.');
 const vandaagEn=datumIn(VANDAAG,'en-GB'),recordDag=datumIn(dag(2),'en-GB');
 // Het blok van de coach: de vaste tekst is Engels, wat de coach schreef niet ("Sterker" en "Voeding" staan ook in het woordenboek).
 await expect(page.locator('.home-coach')).toHaveAttribute('aria-label','From your coach');
 await expect(page.locator('.home-coach .eyebrow')).toHaveText(`From your coach · ${vandaagEn}`);
 await expect(page.locator('.home-coach .action-link')).toHaveText('All feedback');
 await expect(page.locator('#home-coach-tekst')).toHaveText('Sterker dan vorige week. Hou dit vol.');
 await expect(page.locator('.coach-action strong')).toHaveText('Your next step');
 await expect(page.locator('#home-coach-actie')).toHaveText('Voeding');
 await expect(page.locator('.progress-kop')).toHaveText('Last 30 days');
 await expect(page.locator('.progress-summary span')).toHaveText(['Workouts','Days checked in','New records']);
 await expect(page.locator('.progress-summary strong')).toHaveText(['5','3','3']);
 await expect(page.locator('#content h2')).toHaveText(['Weight','Your workouts','Muscles','Records','Your exercises','Share']);
 await expect(page.locator('.gewicht-nu strong')).toHaveText('80.4 kg');await expect(page.locator('.gewicht-nu span')).toHaveText(`−0.5 kg since ${datumIn(dag(1),'en-GB',{day:'numeric',month:'short'})}`);
 await expect(page.locator('.gewicht-vlak')).toHaveAttribute('aria-label',/^Weight from .+ to .+: from 80\.9 kg to 80\.4 kg$/);
 // De spierkaart.
 await expect(page.locator('#spieren .keuzes').first()).toHaveAttribute('aria-label','Period');await expect(page.locator('#spieren .keuzes--midden')).toHaveAttribute('aria-label','Body');
 await expect(page.locator('#spieren .keuze')).toHaveText(['7 days','30 days','Man','Woman']);
 expect(await page.locator('#spieren .spierkaart-svg').evaluateAll(n=>n.map(s=>s.getAttribute('aria-label')))).toEqual(['Front of the body','Back of the body']);
 expect(await page.locator('#spieren .spierkaart-svg').first().locator('path[data-spier="borst"] title').first().textContent()).toBe('Chest');
 await expect(page.locator('#spieren .spier-rij .row-title')).toHaveText(['Chest','Triceps','Shoulders','Abs']);
 await expect(page.locator('#spieren .spier-sets')).toHaveText(['3 sets','1.5 sets','1 set','0.5 sets']);
 await page.locator('#spieren [data-periode="30"]').click();
 await expect(page.locator('#spieren [data-periode="30"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#spieren .spier-sets').first()).toHaveText('15 sets');
 await page.locator('#spieren .spier-rij').first().click();
 const venster=page.locator('#oefening-venster');
 await expect(venster.locator('h2')).toHaveText('Chest');await expect(venster.locator('.verloop-regel')).toHaveText('15 sets · 30 days');
 // De oefeningen in het venster dragen hun naam uit de oefenlijst.
 await expect(venster.locator('tbody th')).toHaveText([BENCH,'Push-up']);await expect(venster.locator('tbody td')).toHaveText(['10 sets','5 sets']);
 await expect(venster.locator('[data-sluit]')).toHaveAttribute('aria-label','Close');
 await venster.locator('[data-sluit]').click();
 // Records en oefeningen: de soort en de eenheden zijn Engels, de namen van de oefeningen blijven ("Kuiten" is ook een spier).
 await expect(page.locator('#records .row-title')).toHaveText([BENCH,'Kuiten','Push-up']);
 await expect(page.locator('#records .row-detail')).toHaveText([`Heaviest set · 82.5 kg × 5 · ${recordDag}`,`Heaviest set · 45 kg × 12 · ${recordDag}`,`Most reps · 15 reps · ${recordDag}`]);
 await expect(page.locator('#records .status-pill')).toHaveText(['Record','Record','Record']);
 await expect(page.locator('#oefeningen .row-title')).toHaveText([BENCH,'Kuiten','Push-up']);
 await expect(page.locator('#oefeningen .row-detail')).toHaveText(['82.5 kg × 5 · 5 sessions','45 kg × 12 · 2 sessions','15 reps · 5 sessions']);
 await expect(page.locator('#oefeningen .status-pill')).toHaveText(['Stronger','Stronger']);
 await page.locator('#oefeningen .oefening-rij').first().click();
 await expect(venster.locator('h2')).toHaveText(BENCH);
 await expect(venster.locator('.verloop-regel')).toHaveText('Stronger77.5 kg × 5 → 82.5 kg × 5');
 await expect(venster.locator('.verloop-grafiek svg')).toHaveAttribute('aria-label','Trend over the last 5 sessions');
 await expect(venster.locator('thead th')).toHaveText(['All time','30 days']);
 await expect(venster.locator('tbody th')).toHaveText(['Heaviest set','Estimated 1RM','Most volume']);
 await expect(venster.locator('tbody tr').nth(1).locator('td strong').first()).toHaveText('96.25 kg');
 await expect(venster.locator('tbody tr').first().locator('td small').first()).toHaveText(recordDag);
 await beeld(page,'taal2-progressie-oefening-en');
 await venster.locator('[data-sluit]').click();
 // Deelkaarten.
 await expect(page.locator('#delen .keuze')).toHaveText(['My month','Records','Muscles']);
 await page.locator('#delen [data-deelkaart="maand"]').click();
 await expect(venster.locator('h2')).toHaveText('My month');
 expect(await venster.locator('canvas').getAttribute('aria-label')).toMatch(/^My month, \d{1,2} [A-Z][a-z]{2,3} – \d{1,2} [A-Z][a-z]{2,3} \d{4}$/);
 await expect(venster.locator('#bewaar-knop')).toHaveText('Save');await expect(venster.locator('#bewaar-knop')).toBeEnabled();
 if(await venster.locator('#deel-knop').count())await expect(venster.locator('#deel-knop')).toHaveText('Share');
 expect((await venster.locator('#bewaar-knop').boundingBox()).height).toBeGreaterThanOrEqual(44);
 await beeld(page,'taal2-progressie-deelkaart-en');
 await venster.locator('[data-sluit]').click();
 // Gewicht en trainingen: de naam die de coach aan de workout gaf ("Spieren") blijft staan.
 await expect(page.locator('main .action-link')).toHaveText(['All feedback','Add measurement','Go to your programme']);
 await expect(page.locator('.progress-table th')).toHaveText(['Date','Weight (kg)']);
 await expect(page.locator('.progress-table tbody tr').first().locator('td')).toHaveText([vandaagEn,'80.4']);
 const trainingen=page.locator('#trainingen');
 await expect(trainingen.locator('.week-grafiek--aantal .week-titel')).toHaveText('Workouts per week');await expect(trainingen.locator('figcaption span').last()).toHaveText('This week');
 await expect(trainingen.locator('.week-grafiek--aantal .week-staven')).toHaveAttribute('aria-label',/^Workouts per week, the last 8 weeks: /);
 await expect(trainingen.locator('.week-grafiek--volume .week-titel')).toHaveText('Total volume per week');
 // De eerste drie staan er; de knop klapt de rest open.
 await expect(trainingen.locator('.row-title')).toHaveText(['Spieren','Upper A','Upper A']);
 await trainingen.locator('.lijst-meer').click();
 await expect(trainingen.locator('.row-title')).toHaveText(['Spieren','Upper A','Upper A','Upper A','Upper A']);await expect(trainingen.locator('.lijst-meer')).toHaveCount(0);
 await expect(trainingen.locator('.row-detail').first()).toHaveText(recordDag);
 expect(await page.locator('main').innerText()).not.toMatch(/Jouw|Je |Trainingen|Dagen|Gewicht|Delen|Zwaarste|Meeste|herhalingen|sessies|Gelogd|Borst|Schouders|Van je coach|Datum|Meting/);
 await noOverflow(page);
 expect(await laagste(page,'#spieren .keuze,#delen .keuze,.oefening-rij')).toBeGreaterThanOrEqual(44);
 await beeld(page,'taal2-progressie-en',{fullPage:true});
 await smal(page,async()=>{
  expect(await laagste(page,'#spieren .keuze,#delen .keuze,.oefening-rij')).toBeGreaterThanOrEqual(44);
  // Ook het venster van een oefening past op een smal scherm.
  await page.locator('#oefeningen .oefening-rij').first().click();
  await expect(venster.locator('h2')).toHaveText(BENCH);
  expect(await venster.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await noOverflow(page);
  await venster.locator('[data-sluit]').click();
 });
 expect(opgevraagd).toContain('/assets/i18n/en-progressie.js');

 // Terug naar Nederlands: Progressie staat er weer zoals voorheen.
 await page.evaluate(()=>localStorage.setItem('mdk2-taal','nl'));
 await page.goto(`${origin}/app/progressie.html`);
 await expect(page.locator('.progress-summary span')).toHaveText(['Trainingen','Dagen ingecheckt','Nieuwe records']);
 await expect(page).toHaveTitle('Progressie — MDK');expect(await page.locator('main').getAttribute('lang')).toBeNull();
 await expect(page.locator('#content h2')).toHaveText(['Gewicht','Je trainingen','Spieren','Records','Je oefeningen','Delen']);
 await expect(page.locator('#oefeningen .row-detail')).toHaveText(['82,5 kg × 5 · 5 sessies','45 kg × 12 · 2 sessies','15 herhalingen · 5 sessies']);
 expect(fouten).toEqual([]);
});
