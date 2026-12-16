// De pagina Progressie na de herschikking van 24/11/2026: eerst de cijfers en de twee verlopen (gewicht als lijn,
// trainingen per week), dan het detail (spieren, records, oefeningen); lange lijsten tonen hun eerste rijen en
// klappen open met een knop. Met een gevuld account was de pagina zeven schermen lang; deze test houdt haar kort.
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
import {wekenVan} from '../../assets/features/client/progressie-model.js';

// Belgische schrijfwijze van datums en getallen, zoals op de gsm van een klant.
test.use({locale:'nl-BE',timezoneId:'Europe/Brussels'});
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,sam,noor,lies,logs;
const dag=n=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const kort=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
const lang=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Brussels'});
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const laagste=(page,kiezer)=>page.evaluate(k=>Math.min(...[...document.querySelectorAll(k)].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect().height)),kiezer);

async function account(name,role='client'){
 const email=`progressie-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,...(role!=='client'?{role}:{})}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const set=(id,naam,reps,kg)=>({exercise_id:id,exercise_name:naam,reps,weight_kg:kg,rpe:8});
const training=(actor,naam,n,sets)=>({user_id:actor.user.id,log_date:dag(n),request_id:randomUUID(),data:{datum:dag(n),workout_name:naam,sets}});

test.beforeAll(async()=>{
 const coach=await account('Coach','coach');sam=await account('Sam');noor=await account('Noor');lies=await account('Lies');const id=sam.user.id;
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',id));
 // Sam: tien weken, drie trainingen per week, twaalf oefeningen; gewicht bijna elke dag, drie metingen op de weegschaal
 // en één oudere meting (60 dagen terug), zodat de keuze 30 of 90 dagen er staat.
 logs=[];
 for(let week=9;week>=0;week--){
  const stap=9-week,basis=week*7;
  logs.push(training(sam,'Full Body A',basis+6,[set('ex_025','Back Squat',8,60+stap*2.5),set('ex_025','Back Squat',8,60+stap*2.5),set('ex_025','Back Squat',7,60+stap*2.5),set('ex_001','Bench Press (Barbell)',8,60),set('ex_001','Bench Press (Barbell)',8,60),set('ex_019','Seated Cable Row',12,45+stap),set('ex_034','Plank',1,0)]));
  logs.push(training(sam,'Full Body B',basis+4,[set('ex_021','Romanian Deadlift',8,70+stap*2.5),set('ex_021','Romanian Deadlift',8,70+stap*2.5),set('ex_016','Lat Pulldown',10,week>3?60:55),set('ex_016','Lat Pulldown',9,week>3?60:55),set('ex_031','Hip Thrust',10,80+stap*5),set('ex_023','Dumbbell Curl',12,10+Math.floor(stap/3)*2)]));
  logs.push(training(sam,'Full Body C',basis+2,[set('ex_028','Leg Press',10,120+stap*5),set('ex_028','Leg Press',10,120+stap*5),set('ex_071','Seated Barbell Shoulder Press',8,32.5+Math.floor(stap/2)*2.5),set('ex_032','Walking Lunge',12,16),set('ex_090','Push-up',12+stap,0)]));
 }
 check(await admin.from('workout_logs').insert(logs));
 check(await admin.from('daily_logs').insert(Array.from({length:26},(_,i)=>i+1).filter(n=>n%5!==0).map((n,i)=>({user_id:id,log_date:dag(n),data:{type:'daglog',datum:dag(n),gewicht:String((81.2+n*0.07+(i%3-1)*0.2).toFixed(1)),slaap:'7u30',stappen:String(8200+i*210)}}))));
 check(await admin.from('body_metrics').insert([{user_id:id,log_date:dag(60),data:{gewicht_kg:85,fat_pct:23,muscle_kg:61.5}},{user_id:id,log_date:dag(28),data:{gewicht_kg:83.4,fat_pct:21.5,muscle_kg:61.8}},{user_id:id,log_date:dag(14),data:{gewicht_kg:82.3,fat_pct:20.6,muscle_kg:62.1}},{user_id:id,log_date:dag(0),data:{gewicht_kg:81.1,fat_pct:19.8,muscle_kg:62.4}}]));
 check(await admin.from('feedback').insert({user_id:id,log_date:dag(2),status:'published',author_id:coach.user.id,data:{text:'Sterke week, Sam. Je squat gaat mooi vooruit en je eiwit zit bijna elke dag op doel.',actions:'Probeer deze week drie keer voor 23u in bed te liggen.'}}));
 // Lies traint, maar houdt geen gewicht bij. Noor heeft nog niets gelogd.
 check(await admin.from('workout_logs').insert([training(lies,'Thuis A',3,[set('ex_090','Push-up',10,0),set('ex_090','Push-up',9,0)]),training(lies,'Thuis A',1,[set('ex_090','Push-up',11,0)])]));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});return res.end('{"ok":false,"error":{"message":"niet in deze test"}}');}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.jpg':'image/jpeg'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});
async function open(page,actor){
 await page.setViewportSize({width:390,height:844});
 await login(page,actor);await page.goto(`${origin}/app/progressie.html`);
 await expect(page.locator('.progress-summary')).toBeVisible();await page.waitForLoadState('networkidle');
}

test('een gevuld account: cijfers, gewicht als lijn, trainingen per week, en lijsten die openklappen',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await open(page,sam);
 await expect(page.locator('main .page-heading')).toHaveText('Jouw ontwikkelingElke stap telt.');
 // Volgorde: coach, cijfers, de twee verlopen, dan het detail.
 await expect(page.locator('#content h2')).toHaveText(['Gewicht','Je trainingen','Spieren','Records','Je oefeningen','Delen']);
 expect(await page.evaluate(()=>{const top=k=>document.querySelector(k).getBoundingClientRect().top;return top('.home-coach')<top('.progress-summary')&&top('.progress-summary')<top('#gewicht');})).toBe(true);
 await expect(page.locator('.progress-kop')).toHaveText('Laatste 30 dagen');
 await expect(page.locator('.progress-summary span')).toHaveText(['Trainingen','Dagen ingecheckt','Nieuwe records']);
 const inDertig=logs.filter(r=>r.log_date>=dag(29)).length;
 await expect(page.locator('.progress-summary strong').nth(0)).toHaveText(String(inDertig));
 // Het dagboek wordt 90 dagen ver gelezen (voor het gewicht), maar het cijfer telt alleen de laatste 30 dagen.
 await expect(page.locator('.progress-summary strong').nth(1)).toHaveText('21');
 await expect(page.locator('.progress-summary strong').nth(2)).toHaveText(await page.locator('#records .section-heading .stil').innerText());

 // Gewicht: het laatste gewicht, het verschil over 30 dagen en de lijn.
 const gewicht=page.locator('#gewicht');
 await expect(gewicht.locator('.gewicht-nu strong')).toHaveText('81,1 kg');
 await expect(gewicht.locator('.gewicht-nu span')).toHaveText(`−2,3 kg sinds ${kort(dag(28))}`);
 await expect(gewicht.locator('.keuze')).toHaveText(['30 dagen','90 dagen']);
 await expect(gewicht.locator('.keuze').first()).toHaveAttribute('aria-pressed','true');
 await expect(gewicht.locator('.gewicht-vlak')).toHaveAttribute('aria-label',`Gewicht van ${kort(dag(28))} tot ${kort(dag(0))}: van 83,4 kg naar 81,1 kg`);
 await expect(gewicht.locator('.gewicht-grafiek figcaption span')).toHaveText([kort(dag(28)),kort(dag(0))]);
 await expect(gewicht.locator('.gewicht-as b')).toHaveText(['83,4','81,1']);
 // De lijn loopt van links naar rechts en daalt; elk punt ligt binnen het vlak; het laatste punt staat rechts.
 const pad=await gewicht.locator('.gewicht-lijn').getAttribute('d'),punten=[...pad.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
 expect(punten.length).toBe(23);expect(punten[0][0]).toBe(0);expect(punten.at(-1)[0]).toBe(100);expect(punten.at(-1)[1]).toBeGreaterThan(punten[0][1]);
 for(const [x,y] of punten){expect(x).toBeGreaterThanOrEqual(0);expect(x).toBeLessThanOrEqual(100);expect(y).toBeGreaterThanOrEqual(0);expect(y).toBeLessThanOrEqual(100);}
 await expect(gewicht.locator('.gewicht-punt')).toHaveCount(23);
 const vlak=await gewicht.locator('.gewicht-vlak').boundingBox(),punt=await gewicht.locator('.gewicht-punt--laatste').boundingBox();
 expect(Math.abs(punt.x+punt.width/2-(vlak.x+vlak.width))).toBeLessThan(1.5);expect(punt.y).toBeGreaterThan(vlak.y);expect(punt.y+punt.height).toBeLessThan(vlak.y+vlak.height+1);
 // Vetpercentage en spiermassa, met hun verschil over dezelfde periode.
 await expect(gewicht.locator('.samenstelling strong')).toHaveText(['19,8 %','62,4 kg']);
 await expect(gewicht.locator('.samenstelling span')).toHaveText(['Vetpercentage','Spiermassa']);
 await expect(gewicht.locator('.samenstelling em')).toHaveText([`−1,7 % sinds ${kort(dag(28))}`,`+0,6 kg sinds ${kort(dag(28))}`]);
 // De laatste drie metingen staan er; de knop toont ze allemaal.
 await expect(gewicht.locator('.progress-table th')).toHaveText(['Datum','Gewicht (kg)']);
 await expect(gewicht.locator('.progress-table tbody tr')).toHaveCount(3);
 await expect(gewicht.locator('.progress-table tbody tr').first().locator('td')).toHaveText([lang(dag(0)),'81,1']);
 await expect(gewicht.locator('.lijst-meer')).toHaveText('Alle 23 metingen tonen');
 await gewicht.locator('.lijst-meer').click();
 await expect(gewicht.locator('.progress-table tbody tr')).toHaveCount(23);await expect(gewicht.locator('.lijst-meer')).toHaveCount(0);
 // 90 dagen: de oudere meting telt mee, de lijst klapt weer dicht.
 await gewicht.locator('.keuze',{hasText:'90 dagen'}).click();
 await expect(gewicht.locator('.keuze',{hasText:'90 dagen'})).toHaveAttribute('aria-pressed','true');await expect(gewicht.locator('.keuze',{hasText:'90 dagen'})).toBeFocused();
 await expect(gewicht.locator('.gewicht-nu span')).toHaveText(`−3,9 kg sinds ${kort(dag(60))}`);
 await expect(gewicht.locator('.gewicht-as b')).toHaveText(['85','81,1']);
 await expect(gewicht.locator('.samenstelling em')).toHaveText([`−3,2 % sinds ${kort(dag(60))}`,`+0,9 kg sinds ${kort(dag(60))}`]);
 await expect(gewicht.locator('.progress-table tbody tr')).toHaveCount(3);await expect(gewicht.locator('.lijst-meer')).toHaveText('Alle 24 metingen tonen');
 await gewicht.locator('.keuze',{hasText:'30 dagen'}).click();
 await expect(gewicht.locator('.gewicht-nu span')).toHaveText(`−2,3 kg sinds ${kort(dag(28))}`);

 // Trainingen per week: acht staven met hun aantal, de lopende week laatst.
 const trainingen=page.locator('#trainingen'),stand=wekenVan(logs,today());
 await expect(trainingen.locator('.week-grafiek--aantal .week-titel')).toHaveText('Trainingen per week');
 await expect(trainingen.locator('.week-grafiek--aantal .week b')).toHaveText(stand.weken.map(w=>String(w.aantal)));
 await expect(trainingen.locator('.week-grafiek--aantal .week--nu')).toHaveCount(1);expect(await trainingen.locator('.week-grafiek--aantal .week').last().getAttribute('class')).toContain('week--nu');
 await expect(trainingen.locator('.week-grafiek--aantal .week-staven')).toHaveAttribute('aria-label',`Trainingen per week, de laatste 8 weken: ${stand.weken.map(w=>w.aantal).join(', ')}`);
 await expect(trainingen.locator('.week-grafiek--aantal figcaption span')).toHaveText([kort(stand.weken[0].start),'Deze week']);
 // Daaronder (11/12/2026) het totale volume per week, in dezelfde acht weken.
 await expect(trainingen.locator('.week-grafiek--volume .week-titel')).toHaveText('Totaal volume per week');await expect(trainingen.locator('.week-grafiek--volume .week')).toHaveCount(8);
 // De hoogste staaf vult het vlak onder haar cijfer en steekt er niet bovenuit; een week zonder training is een streepje.
 const staven=await trainingen.locator('.week-grafiek--aantal .week').evaluateAll(weken=>weken.map(w=>({aantal:Number(w.querySelector('b').textContent),hoogte:w.querySelector('i').getBoundingClientRect().height,boven:w.querySelector('b').getBoundingClientRect().top-w.getBoundingClientRect().top})));
 for(const staaf of staven){expect(staaf.boven).toBeGreaterThanOrEqual(-0.5);if(!staaf.aantal)expect(staaf.hoogte).toBeLessThanOrEqual(4);}
 const hoogsteStaaf=Math.max(...staven.map(s=>s.hoogte));expect(hoogsteStaaf).toBeGreaterThan(80);
 for(const staaf of staven.filter(s=>s.aantal===stand.hoogste))expect(Math.abs(staaf.hoogte-hoogsteStaaf)).toBeLessThan(1);
 await expect(trainingen.locator('.data-row')).toHaveCount(3);
 await expect(trainingen.locator('.row-title')).toHaveText(['Full Body C','Full Body B','Full Body A']);
 await expect(trainingen.locator('.training-sets')).toHaveText([/^5 sets · [0-9.]+ kg$/,/^6 sets · [0-9.]+ kg$/,/^7 sets · [0-9.]+ kg$/]);
 await expect(trainingen.locator('.volume-regel')).toHaveText(/^Totaal volume, laatste 30 dagen [0-9.]+ kg$/);
 await expect(trainingen.locator('.lijst-meer')).toHaveText(`Alle ${inDertig} trainingen tonen`);
 await trainingen.locator('.lijst-meer').click();
 await expect(trainingen.locator('.data-row')).toHaveCount(inDertig);

 // Spieren, records en oefeningen: de eerste rijen, de rest achter een knop.
 const spieren=page.locator('#spieren');
 await expect(spieren.locator('.spier-rij')).toHaveCount(4);
 const alleSpieren=Number((await spieren.locator('.lijst-meer').innerText()).match(/^ALLE (\d+) SPIEREN TONEN$/i)[1]);expect(alleSpieren).toBeGreaterThan(4);
 await spieren.locator('.lijst-meer').click();
 await expect(spieren.locator('.spier-rij')).toHaveCount(alleSpieren);await expect(spieren.locator('.spier-rij').nth(4)).toBeFocused();
 // De keuze van de periode houdt de lijst open en de figuur blijft staan.
 await spieren.locator('.keuze',{hasText:'30 dagen'}).click();
 await expect(spieren.locator('.spierkaart svg')).toHaveCount(2);await expect(spieren.locator('.lijst-meer')).toHaveCount(0);
 const records=page.locator('#records');
 await expect(records.locator('.oefening-rij')).toHaveCount(3);
 const alleRecords=Number(await records.locator('.section-heading .stil').innerText());expect(alleRecords).toBeGreaterThan(3);
 await expect(records.locator('.lijst-meer')).toHaveText(`Alle ${alleRecords} records tonen`);
 await records.locator('.lijst-meer').click();
 await expect(records.locator('.oefening-rij')).toHaveCount(alleRecords);
 await expect(page.locator('#oefeningen .oefening-rij')).toHaveCount(5);
 await expect(page.locator('#oefeningen-meer')).toHaveText('Alle 12 oefeningen tonen');
 // Een rij opent nog altijd het venster van de oefening.
 await page.locator('#oefeningen .oefening-rij').first().click();
 await expect(page.locator('#oefening-venster')).toBeVisible();await expect(page.locator('#oefening-venster .verloop-grafiek')).toBeVisible();
 await page.locator('#oefening-venster [data-sluit]').click();
 await noOverflow(page);
 expect(await laagste(page,'#content .keuze,#content .lijst-meer,#content .action-link,.oefening-rij')).toBeGreaterThanOrEqual(43.9);
 expect(fouten).toEqual([]);
});

test('de pagina blijft kort: met een gevuld account hoogstens vijf schermen, en niets loopt over op een smal scherm',async({page})=>{
 const fouten=[];page.on('pageerror',x=>fouten.push(x.message));
 await open(page,sam);await page.waitForTimeout(800);
 // Voor de herschikking: 5.956 px (7,1 schermen van 844 px) met ditzelfde account.
 const hoogte=await page.evaluate(()=>document.documentElement.scrollHeight);
 expect(hoogte,`de pagina is ${hoogte} px hoog`).toBeLessThan(844*5);
 // Het gewicht van vandaag en het begin van de lijn staan op het eerste scherm.
 expect((await page.locator('.gewicht-nu').boundingBox()).y).toBeLessThan(844-120);
 await page.screenshot({path:'.local/ui-proof/progressie-eerste-scherm.png'});
 await page.screenshot({path:'.local/ui-proof/progressie-volledig.png',fullPage:true});
 await page.setViewportSize({width:320,height:568});await page.waitForTimeout(300);
 await noOverflow(page);
 // Op 320 px passen het gewicht en de keuze van de periode nog binnen het scherm, onder elkaar als het moet.
 for(const kiezer of ['.gewicht-kop .keuzes','.gewicht-vlak','.samenstelling','.week-staven','.progress-table']){const vak=await page.locator(kiezer).first().boundingBox();expect(vak.x,kiezer).toBeGreaterThanOrEqual(0);expect(vak.x+vak.width,kiezer).toBeLessThanOrEqual(320.5);}
 await page.screenshot({path:'.local/ui-proof/progressie-320.png'});
 expect(fouten).toEqual([]);
});

test('wie geen gewicht bijhoudt, krijgt die sectie onderaan; wie nog niets logde, ziet een rustige lege pagina',async({browser})=>{
 const bekijk=async actor=>{const context=await browser.newContext({viewport:{width:390,height:844},locale:'nl-BE',timezoneId:'Europe/Brussels',serviceWorkers:'block'}),page=await context.newPage(),fouten=[];page.on('pageerror',x=>fouten.push(x.message));await open(page,actor);return {context,page,fouten};};
 const metTraining=await bekijk(lies);
 await expect(metTraining.page.locator('#content h2')).toHaveText(['Je trainingen','Spieren','Records','Je oefeningen','Gewicht','Delen']);
 await expect(metTraining.page.locator('.progress-summary strong')).toHaveText(['2','0','1']);
 await expect(metTraining.page.locator('#gewicht .empty-state strong')).toHaveText('Nog geen gewicht geregistreerd.');
 await expect(metTraining.page.locator('#gewicht .action-link')).toHaveAttribute('href','/app/metingen.html');
 await expect(metTraining.page.locator('#gewicht .gewicht-kop,#gewicht .gewicht-grafiek,#gewicht .samenstelling,#gewicht .progress-table')).toHaveCount(0);
 // Twee trainingen: geen knop om meer te tonen.
 await expect(metTraining.page.locator('#trainingen .data-row')).toHaveCount(2);await expect(metTraining.page.locator('#trainingen .lijst-meer')).toHaveCount(0);
 await expect(metTraining.page.locator('#trainingen .training-sets')).toHaveText(['1 set','2 sets']);
 await noOverflow(metTraining.page);expect(metTraining.fouten).toEqual([]);await metTraining.context.close();

 const leeg=await bekijk(noor);
 await expect(leeg.page.locator('#content h2')).toHaveText(['Je trainingen','Gewicht']);
 await expect(leeg.page.locator('.progress-summary strong')).toHaveText(['0','0','0']);
 await expect(leeg.page.locator('.home-coach')).toHaveCount(0);
 await expect(leeg.page.locator('#trainingen .empty-state strong')).toHaveText('Je eerste training begint hier.');
 await expect(leeg.page.locator('#trainingen .week-grafiek')).toHaveCount(0);
 await expect(leeg.page.locator('#gewicht .empty-state strong')).toHaveText('Nog geen gewicht geregistreerd.');
 await noOverflow(leeg.page);await leeg.page.screenshot({path:'.local/ui-proof/progressie-leeg.png'});
 expect(leeg.fouten).toEqual([]);await leeg.context.close();
});
