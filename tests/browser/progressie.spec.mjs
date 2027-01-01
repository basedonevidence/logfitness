// Progressie sinds 22/12/2026 (werklijst nrs. 5, 11, 16 en 26): een hoofdscherm met de laatste regel van je coach, één zin
// over jou en vier kaarten, en achter elke kaart een eigen pagina. Sinds 23/12/2026 (gevraagd door Max) staat onder de
// kaarten je lijn van begin tot nu, de figuur met je spieren en je deelkaarten, en is elke grafiek tikbaar. Wat er op de
// kaarten staat, rekent de server uit; deze test gaat dus door de echte serverfunctie en de echte lokale databank.
import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {veeg,laatLos} from '../helpers/vinger.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {today} from '../../assets/services/core.js';
import {trainingWeken} from '../../assets/features/client/progressie-detail-model.js';
import {langTraining} from '../../assets/features/client/progressie-grafiek-model.js';

// Belgische schrijfwijze van datums en getallen, zoals op de gsm van een klant.
test.use({locale:'nl-BE',timezoneId:'Europe/Brussels'});
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,sam,noor,lies,logs,laatsteC,stuk=false;
const dag=n=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
// Een datum zoals je ze zegt: "20 december", met het jaar erbij als het niet dit jaar was.
const voluit=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'long',...(iso.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'}),timeZone:'Europe/Brussels'});
// Kort, zoals in het vakje boven een grafiek: "9 nov", met het jaar erbij als het niet dit jaar was.
const MAAND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
const kort=iso=>`${Number(iso.slice(8))} ${MAAND[Number(iso.slice(5,7))-1]}${iso.slice(0,4)===today().slice(0,4)?'':` ${iso.slice(0,4)}`}`;
const getal=n=>new Intl.NumberFormat('nl-BE',{maximumFractionDigits:1}).format(n);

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
 // en één oudere meting (60 dagen terug), zodat 30 en 90 dagen iets anders tonen; drie weken eten op twee dagen na.
 logs=[];
 for(let week=9;week>=0;week--){
  const stap=9-week,basis=week*7;
  logs.push(training(sam,'Full Body A',basis+6,[set('ex_025','Back Squat',8,60+stap*2.5),set('ex_025','Back Squat',8,60+stap*2.5),set('ex_025','Back Squat',7,60+stap*2.5),set('ex_001','Bench Press (Barbell)',8,60),set('ex_001','Bench Press (Barbell)',8,60),set('ex_019','Seated Cable Row',12,45+stap),set('ex_034','Plank',1,0)]));
  logs.push(training(sam,'Full Body B',basis+4,[set('ex_021','Romanian Deadlift',8,70+stap*2.5),set('ex_021','Romanian Deadlift',8,70+stap*2.5),set('ex_016','Lat Pulldown',10,week>3?60:55),set('ex_016','Lat Pulldown',9,week>3?60:55),set('ex_031','Hip Thrust',10,80+stap*5),set('ex_023','Dumbbell Curl',12,10+Math.floor(stap/3)*2)]));
  logs.push(training(sam,'Full Body C',basis+2,[set('ex_028','Leg Press',10,120+stap*5),set('ex_028','Leg Press',10,120+stap*5),set('ex_071','Seated Barbell Shoulder Press',8,32.5+Math.floor(stap/2)*2.5),set('ex_032','Walking Lunge',12,16),set('ex_090','Push-up',12+stap,0)]));
 }
 laatsteC=check(await admin.from('workout_logs').insert(logs).select('id,log_date')).find(rij=>rij.log_date===dag(2)).id;
 check(await admin.from('nutrition_logs').insert(Array.from({length:21},(_,n)=>n).filter(n=>n!==5&&n!==12).map(n=>({user_id:id,log_date:dag(n),request_id:randomUUID(),data:{datum:dag(n),maaltijd:'lunch',items:[{name:'Dagtotaal',grams:100,kcal:2100+(n%3)*150,eiwit:140+(n%3)*9,kh:210,vet:70,vezels:24}]}}))));
 // Langer dan een half jaar geleden logde Sam ook al: dat staat enkel bij "All time". Lies logde enkel vroeger.
 const vroeger=(actor,n)=>({user_id:actor.user.id,log_date:dag(n),request_id:randomUUID(),data:{datum:dag(n),maaltijd:'lunch',items:[{name:'Dagtotaal',grams:100,kcal:1900,eiwit:120,kh:200,vet:60,vezels:20}]}});
 check(await admin.from('nutrition_logs').insert([...[200,201,230].map(n=>vroeger(sam,n)),...[118,120].map(n=>vroeger(lies,n))]));
 check(await admin.from('daily_logs').insert(Array.from({length:26},(_,i)=>i+1).filter(n=>n%5!==0).map((n,i)=>({user_id:id,log_date:dag(n),data:{type:'daglog',datum:dag(n),gewicht:String((81.2+n*0.07+(i%3-1)*0.2).toFixed(1)),slaap:'7u30',stappen:String(8200+i*210)}}))));
 check(await admin.from('body_metrics').insert([{user_id:id,log_date:dag(60),data:{gewicht_kg:85,fat_pct:23,muscle_kg:61.5}},{user_id:id,log_date:dag(28),data:{gewicht_kg:83.4,fat_pct:21.5,muscle_kg:61.8}},{user_id:id,log_date:dag(14),data:{gewicht_kg:82.3,fat_pct:20.6,muscle_kg:62.1}},{user_id:id,log_date:dag(0),data:{gewicht_kg:81.1,fat_pct:19.8,muscle_kg:62.4}}]));
 // Van de coach: een gedeeld bericht, een ouder, en een nieuwer dat nog een klad is en dus niet getoond mag worden.
 check(await admin.from('feedback').insert([
  {user_id:id,log_date:dag(9),status:'published',author_id:coach.user.id,data:{text:'Een bericht van vorige week.',actions:''}},
  {user_id:id,log_date:dag(2),status:'published',author_id:coach.user.id,data:{text:'Sterke week, Sam. Je squat gaat mooi vooruit en je eiwit zit bijna elke dag op doel. Volgende week doen we er rustig een herhaling bij, en we houden je slaap in het oog.',actions:'Probeer deze week drie keer voor 23u in bed te liggen.'}},
  {user_id:id,log_date:dag(1),status:'draft',author_id:coach.user.id,data:{text:'Nog niet gedeeld.',actions:''}},
 ]));
 // Lies traint, maar houdt geen gewicht bij. Noor heeft nog niets gelogd.
 check(await admin.from('workout_logs').insert([training(lies,'Thuis A',3,[set('ex_090','Push-up',10,0),set('ex_090','Push-up',9,0)]),training(lies,'Thuis A',1,[set('ex_090','Push-up',11,0)])]));
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(stuk&&url.pathname==='/api/v2/log/progressie'){res.writeHead(503,{'Content-Type':'application/json'});return res.end('{"ok":false,"error":{"code":"SERVICE_ERROR","message":"De verbinding met de database is mislukt. Probeer opnieuw."}}');}
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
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
// Een scherm van Progressie openen. De pagina staat er zodra de laadtekst weg is.
const klaar=page=>expect(page.locator('#content > :not(.stil)').first()).toBeVisible();
// WebKit meldt een lezing die een nieuwe pagina afbreekt als fout "due to access control checks". Progressie haalt achter
// het hoofdscherm de rest op, dus dat gebeurt hier bij elke sprong naar een ander adres. Echte fouten blijven tellen.
async function open(page,actor,deel='',maat={width:390,height:844}){
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await page.setViewportSize(maat);
 await login(page,actor);await page.goto(`${origin}/app/progressie.html${deel}`);await klaar(page);
 return fouten;
}
const titel=(page,tekst)=>expect(page.locator('.prog-kop h1')).toHaveText(tekst);
// Letters onder 13 px, knoppen onder 44 px en zijwaartse overloop (werklijst nr. 11). offsetHeight is de hoogte zonder de
// beweging bij een tik: die maakt een knop heel even 4% kleiner.
const nakijken=page=>page.evaluate(()=>{
 const klein=new Set(),laag=new Set(),naam=el=>`${el.getAttribute('class')||el.tagName}`;
 for(const el of document.querySelectorAll('main *, dialog[open] *')){
  if(![...el.childNodes].some(n=>n.nodeType===3&&n.data.trim())||!el.getBoundingClientRect().width)continue;
  if(parseFloat(getComputedStyle(el).fontSize)<13)klein.add(naam(el));
 }
 for(const el of document.querySelectorAll('main button, main a, main .prog-plaat, dialog[open] button, dialog[open] a, dialog[open] .prog-plaat')){if(el.offsetWidth&&el.offsetHeight<44)laag.add(`${naam(el)} ${el.offsetHeight}`);}
 return {breed:document.documentElement.scrollWidth<=innerWidth+1,klein:[...klein],laag:[...laag]};
});
const GOED={breed:true,klein:[],laag:[]};
// Met grotere letters: woorden die middenin afbreken of die (deels) naast het scherm staan.
const gebroken=(page,letters)=>page.evaluate(maat=>{
 document.documentElement.style.fontSize=maat;
 const fout=new Set(),loper=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT);
 while(loper.nextNode()){
  const knoop=loper.currentNode,ouder=knoop.parentElement;
  if(!ouder.checkVisibility()||ouder.closest('option,svg'))continue;
  // De dagen in de strook van de kalender liggen voor een deel naast het scherm: daar veeg je doorheen.
  const strook=Boolean(ouder.closest('.kal-strook'));
  for(const woord of knoop.data.matchAll(/[\p{L}\p{N}.,×’]+/gu)){
   const stuk=document.createRange();stuk.setStart(knoop,woord.index);stuk.setEnd(knoop,woord.index+woord[0].length);
   const vakken=[...stuk.getClientRects()].filter(vak=>vak.width);
   if(new Set(vakken.map(vak=>Math.round(vak.top))).size>1)fout.add(`breekt: ${woord[0]}`);
   if(!strook&&vakken.some(vak=>vak.left<-1||vak.right>innerWidth+1))fout.add(`naast het scherm: ${woord[0]}`);
  }
 }
 return [...fout];
},letters);
// Een tik op een grafiek, op `deel` van links (0) naar rechts (1).
async function tik(grafiek,deel){
 const tekening=grafiek.locator('.prog-staven,.prog-vlak');await tekening.scrollIntoViewIfNeeded();
 const {width,height}=await tekening.boundingBox();await tekening.tap({position:{x:Math.min(width-1,Math.max(1,width*deel)),y:height*.6}});
}

test('het eerste scherm: je coach, één zin over jou en vier kaarten met elk één getal',async({page})=>{
 const fouten=await open(page,sam);
 await expect(page).toHaveTitle('Progressie | MDK');await titel(page,'Progressie');
 await expect(page.locator('.prog-coach')).toHaveAttribute('href','/app/feedback.html');
 await expect(page.locator('.prog-coach-kop')).toHaveText(`Van je coach, ${voluit(dag(2))}`);
 await expect(page.locator('.prog-coach-regel')).toContainText('Sterke week, Sam.');await expect(page.locator('main')).not.toContainText('Nog niet gedeeld.');
 // Een lang bericht blijft bij twee regels; het hele bericht staat achter een tik.
 expect((await page.locator('.prog-coach-regel').boundingBox()).height).toBeLessThanOrEqual(2*16*1.4+1);
 // Geen zin meer onder de coach (schets van Max, 26/12/2026): daar staat de kalender, met vandaag gekozen.
 await expect(page.locator('.prog-zin')).toHaveCount(0);
 await expect(page.locator('#kalender .is-gekozen')).toHaveAttribute('data-dag',today());await expect(page.locator('#kalender .is-gekozen')).toBeInViewport();
 await expect(page.locator('.kal-som dt')).toHaveText(['Training','Voeding','Beweging']);
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Gewicht','Kracht','Training','Voeding']);
 await expect(page.locator('.prog-kaart strong')).toHaveText(['81,3 kg','Gaat vooruit','3 per week']);
 await expect(page.locator('.prog-kaart-zin')).toHaveText([`3,7 kg minder sinds ${voluit(dag(60))}`,'8 van je 12 oefeningen','30 trainingen in 90 dagen']);
 await expect(page.locator('[data-kaart="voeding"] .prog-inname>span>span')).toHaveText(['Kcal','Eiwitten','Koolhydraten','Vet','Vezels']);await expect(page.locator('[data-kaart="voeding"] .prog-inname b').nth(1)).toHaveText('150');
 await expect(page.locator('.prog-kaart .prog-mini')).toHaveCount(4);
 // Het eerste scherm van een gewone iPhone: de hele kalender met zijn knop staat boven het menu, zonder te rollen.
 const menu=await page.locator('.mdk-navigation').boundingBox(),kalender=await page.locator('#kalender').boundingBox();
 expect(kalender.y+kalender.height).toBeLessThanOrEqual(menu.y);
 // Een klant in begeleiding zonder doelen heeft geen kleine rijen: alles zit achter de vier kaarten.
 await expect(page.locator('.prog-klein-rij')).toHaveCount(0);
 expect(await nakijken(page)).toEqual(GOED);
 await page.screenshot({path:'.local/ui-proof/progressie-hoofdscherm.png'});
 expect(fouten).toEqual([]);
});

test('onder de kaarten: je lijn van begin tot nu, je spieren en je deelkaarten',async({page})=>{
 test.setTimeout(60000);
 const fouten=await open(page,sam),blok=naam=>page.locator(`[data-onder="${naam}"]`),begin=blok('begin'),spieren=blok('spieren'),delen=blok('delen'),venster=page.locator('#oefening-venster');
 await expect(delen).toBeVisible();await expect(page.locator('.prog-onder h2')).toHaveText(['Van begin tot nu','Spieren','Delen']);
 // De vier kaarten staan erboven.
 expect((await begin.boundingBox()).y).toBeGreaterThan(await page.locator('.prog-kaart').last().evaluate(el=>el.getBoundingClientRect().bottom));

 // Eén lijn over alles wat er ooit gelogd is. Een tik toont de waarde en de dag; nog eens tikken haalt ze weg.
 await expect(begin.locator('[data-lijn]')).toHaveText(['Volume','Trainingen','Gewicht']);await expect(begin.locator('[data-lijn="volume"]')).toHaveAttribute('aria-pressed','true');
 await expect(begin.locator('.prog-eenheid')).toHaveText('kg per week');await expect(begin.locator('figcaption span')).toHaveText([/\d/,'vandaag']);
 const {volume,aantal}=langTraining(logs,today()),plek=(punten,i)=>i/(punten.length-1),wolk=begin.locator('.prog-wolk');
 for(const [soort,punten,eenheid,tekst] of [['volume',volume,'kg per week',w=>`${getal(w)} kg per week`],['trainingen',aantal,'per week',w=>`${getal(w)} per week`]]){
  await begin.locator(`[data-lijn="${soort}"]`).click();await expect(begin.locator('.prog-eenheid')).toHaveText(eenheid);await expect(wolk).toHaveCount(0);
  await tik(begin,plek(punten,3));await expect(wolk.locator('b')).toHaveText(tekst(punten[3].waarde));await expect(wolk.locator('span')).toHaveText(kort(punten[3].datum));
  await tik(begin,plek(punten,3));await expect(wolk).toHaveCount(0);
 }
 expect(await nakijken(page)).toEqual(GOED);

 // De spieren van de laatste zeven dagen: de figuur, de vier meest getrainde, en de rest achter een link.
 await expect(spieren.locator('[data-periode="7"]')).toHaveAttribute('aria-pressed','true');await expect(spieren.locator('.spierkaart svg')).toHaveCount(2);
 await expect(spieren.locator('.spier-rij')).toHaveCount(4);await expect(spieren.locator('.spier-rij').first()).toHaveText(/^Quadriceps\s*6 sets$/);
 await spieren.locator('.spier-rij').first().click();
 await expect(venster.locator('h2')).toHaveText('Quadriceps');await expect(venster.locator('.prog-uitleg')).toHaveText('6 sets in 7 dagen');
 await venster.locator('[data-sluit]').click();await expect(venster).toBeHidden();
 await spieren.locator('[data-periode="30"]').click();await expect(spieren.locator('.spier-rij').first().locator('.spier-sets')).not.toHaveText('6 sets');
 // Dezelfde periode geldt achter "Alle spieren". Terug staat de klant weer waar hij was, op dezelfde link.
 const alle=spieren.locator('a',{hasText:'Alle spieren'});await alle.scrollIntoViewIfNeeded();
 const hoogte=await page.evaluate(()=>scrollY);expect(hoogte).toBeGreaterThan(400);
 await alle.click();await titel(page,'Spieren');await expect(page.locator('.spier-rij')).toHaveCount(12);await expect(page.locator('[data-periode="30"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.prog-kop .terug')).toHaveText('Progressie');await page.locator('.prog-kop .terug').click();
 await titel(page,'Progressie');await expect(alle).toBeFocused();expect(Math.abs(await page.evaluate(()=>scrollY)-hoogte)).toBeLessThan(3);

 // Drie echte kleine kaarten, hoogstens 140 breed. Een tik opent het blad met die kaart.
 const klein=delen.locator('[data-klein]');
 await expect(klein).toHaveText(['Mijn maand','Records','Spieren']);
 expect(await klein.locator('canvas').evaluateAll(canvassen=>canvassen.map(c=>c.getBoundingClientRect().width<=140&&c.toDataURL().length>8000))).toEqual([true,true,true]);
 expect(new Set(await klein.locator('canvas').evaluateAll(canvassen=>canvassen.map(c=>c.toDataURL()))).size).toBe(3);
 await klein.nth(1).click();
 await expect(venster.locator('h2')).toHaveText('Delen');await expect(venster.locator('[data-deelkaart="records"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#deelkaart')).toHaveAttribute('aria-label',/^Nieuwe records, /);
 await venster.locator('[data-sluit]').click();await expect(klein.nth(1)).toBeFocused();
 await page.screenshot({path:'.local/ui-proof/progressie-onder-de-kaarten.png'});
 expect(fouten).toEqual([]);
});

test('zoeken onder je lijn: een oefening opent haar blad, en na het sluiten staat de pagina er zoals je ze verliet',async({page})=>{
 const fouten=await open(page,sam),zoek=page.locator('[data-onder="begin"] .prog-zoek'),veld=zoek.locator('input'),venster=page.locator('#oefening-venster');
 await veld.tap();const rij=zoek.locator('[data-zoek="oefening"]').first(),naam=await rij.locator('b').innerText();await rij.tap();
 await expect(venster.locator('h2')).toHaveText(naam);await venster.locator('[data-sluit]').tap();await expect(venster).toBeHidden();
 // De voorstellen blijven dicht en het toetsenbord komt niet terug. De aandacht is wel weer bij de zoekbalk.
 await page.waitForTimeout(300);await expect(zoek.locator('.prog-voorstellen')).toBeHidden();
 expect(await page.evaluate(()=>{const nu=document.activeElement;return {veld:nu.tagName==='INPUT',zoekbalk:Boolean(nu.closest('.prog-zoek'))};})).toEqual({veld:false,zoekbalk:true});
 expect(fouten).toEqual([]);
});

test('lukt een van die blokken niet, dan blijft enkel dat deel weg, zonder foutmelding',async({page})=>{
 await page.route(/\/data\/spierkaart\//,route=>route.abort());
 const fouten=await open(page,sam);
 await expect(page.locator('[data-onder="begin"]')).toBeVisible();await expect(page.locator('[data-onder="delen"] [data-klein]')).toHaveText(['Mijn maand','Records']);
 await expect(page.locator('[data-onder="spieren"]')).toBeHidden();
 await expect(page.locator('.prog-kaart')).toHaveCount(4);await expect(page.locator('.error-state,.toast')).toHaveCount(0);
 expect(fouten).toEqual([]);
});

test('een kaart opent haar pagina; de terugknop van de browser en de link bovenaan brengen je terug',async({page})=>{
 const fouten=await open(page,sam),terug=page.locator('.prog-kop .terug');
 await expect(terug).toBeHidden();
 await page.locator('[data-kaart="gewicht"]').click();
 await expect(page).toHaveURL(/\/app\/progressie\.html\?deel=gewicht$/);await titel(page,'Gewicht');await expect(page).toHaveTitle('Gewicht | MDK');
 await expect(terug).toHaveText('Progressie');
 await page.goBack();
 // Terug op dezelfde kaart, voor wie met een schermlezer of een toetsenbord werkt.
 await titel(page,'Progressie');await expect(page.locator('[data-kaart="gewicht"]')).toBeFocused();
 await page.locator('[data-kaart="kracht"]').click();await titel(page,'Kracht');
 await page.locator('.prog-vak--klein .prog-rij',{hasText:'Vorige trainingen'}).click();
 await expect(page).toHaveURL(/\?deel=kracht&toon=trainingen$/);await titel(page,'Vorige trainingen');await expect(terug).toHaveText('Kracht');
 await terug.click();await titel(page,'Kracht');await expect(terug).toHaveText('Progressie');
 await terug.click();await titel(page,'Progressie');await expect(page.locator('.prog-kaart')).toHaveCount(4);
 // Wie van een andere pagina komt (de rij onder Voeding of Training), staat meteen op het juiste deel.
 await page.goto(`${origin}/app/progressie.html?deel=voeding`);await klaar(page);
 await titel(page,'Voeding');await expect(terug).toHaveText('Progressie');
 await terug.click();await titel(page,'Progressie');await expect(page).toHaveURL(/\/app\/progressie\.html$/);
 // Een adres dat niet bestaat, geeft het hoofdscherm.
 await page.goto(`${origin}/app/progressie.html?deel=bestaatniet`);await klaar(page);
 await expect(page.locator('.prog-kaart')).toHaveCount(4);
 expect(fouten).toEqual([]);
});

test('wie van Training of Voeding komt, gaat met de knop terug ook naar daar',async({page})=>{
 test.setTimeout(60000);
 const fouten=await open(page,sam,'?deel=training&van=training'),terug=page.locator('.prog-kop .terug');
 // Rechtstreeks geopend: een gewone link naar dat tabblad.
 await titel(page,'Training');await expect(terug).toHaveText('Training');await expect(terug).toHaveAttribute('href','/app/programma.html');
 await page.goto(`${origin}/app/progressie.html?deel=voeding&van=voeding`);await klaar(page);
 await expect(terug).toHaveText('Voeding');await expect(terug).toHaveAttribute('href','/app/voeding.html');
 // Kwam hij er net vandaan, dan is het één stap terug, en niet nog een pagina erbij.
 await page.goto(`${origin}/app/programma.html`);const stappen=await page.evaluate(()=>history.length);
 await page.evaluate(()=>{location.href='/app/progressie.html?deel=training&van=training';});await titel(page,'Training');await expect(terug).toHaveText('Training');
 await terug.click();await expect(page).toHaveURL(/\/app\/programma\.html$/);expect(await page.evaluate(()=>history.length)).toBe(stappen+1);
 // Zonder `van`, of met iets wat niet bestaat, is het hoofdscherm van Progressie de stap terug.
 for(const deel of ['?deel=training','?deel=voeding','?deel=training&van=elders']){await page.goto(`${origin}/app/progressie.html${deel}`);await klaar(page);await expect(terug,deel).toHaveText('Progressie');}
 expect(fouten).toEqual([]);
});

test('een tik op de regel van je coach opent het hele bericht, met wat hij je vraagt',async({page})=>{
 const fouten=await open(page,sam);
 await page.locator('.prog-coach').click();
 await expect(page).toHaveURL(/\/app\/feedback\.html$/);
 await expect(page.locator('main')).toContainText('we houden je slaap in het oog.');await expect(page.locator('main')).toContainText('Probeer deze week drie keer voor 23u in bed te liggen.');
 await page.goBack();await titel(page,'Progressie');
 expect(fouten).toEqual([]);
});

test('Gewicht: je gemiddelde als lijn, de losse wegingen, alle metingen, en de kaart verbergen en terugzetten',async({page})=>{
 test.setTimeout(60000);
 const fouten=await open(page,sam,'?deel=gewicht'),kop=page.locator('#gewicht-kop');
 await expect(kop.locator('strong')).toHaveText('81,3 kg');await expect(kop.locator('span')).toHaveText(`3,7 kg minder sinds ${voluit(dag(60))}`);
 await expect(page.locator('[data-periode]')).toHaveText(['30 dagen','90 dagen','1 jaar','All time']);
 // De vier keuzes staan op een gewone telefoon naast elkaar, en de zin past naast het getal.
 expect(new Set(await page.locator('[data-periode]').evaluateAll(knoppen=>knoppen.map(knop=>knop.offsetTop))).size).toBe(1);
 await expect(page.locator('[data-periode="90"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.prog-stap')).toHaveAttribute('aria-label',`Gewicht van ${voluit(dag(60))} tot vandaag: gemiddeld van 85 naar 81,3 kg`);
 await expect(page.locator('.prog-grafiek figcaption span')).toHaveText([voluit(dag(60)),'vandaag']);
 await expect(page.locator('#gewicht-beeld .prog-uitleg')).toHaveText('De gele lijn is je gemiddelde van zeven dagen. De grijze punten zijn losse wegingen: die mogen schommelen.');
 // De lijn loopt van links naar rechts, daalt en blijft binnen haar vlak; elke weging heeft een punt.
 const punten=[...(await page.locator('.prog-lijn').getAttribute('d')).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
 expect(punten).toHaveLength(24);expect(punten[0][0]).toBe(0);expect(punten.at(-1)[0]).toBe(100);expect(punten.at(-1)[1]).toBeGreaterThan(punten[0][1]);
 for(const [x,y] of punten){expect(x).toBeGreaterThanOrEqual(0);expect(x).toBeLessThanOrEqual(100);expect(y).toBeGreaterThanOrEqual(0);expect(y).toBeLessThanOrEqual(100);}
 expect((await page.locator('.prog-wegingen').getAttribute('d')).match(/M/g)).toHaveLength(24);
 // Geen doel ingesteld: geen stippellijn.
 await expect(page.locator('.prog-stippel')).toHaveCount(0);
 await expect(page.locator('.prog-tegel')).toHaveText([/Vetpercentage\s*19,8 %\s*3,2 minder/,/Spiermassa\s*62,4 kg\s*0,9 meer/]);
 // 30 dagen: een andere eerste dag, en de tegels rekenen mee.
 await page.locator('[data-periode="30"]').click();
 await expect(page.locator('[data-periode="30"]')).toHaveAttribute('aria-pressed','true');
 await expect(kop.locator('span')).toHaveText('2,1 kg minder in 30 dagen');
 await expect(page.locator('.prog-tegel')).toHaveText([/1,7 minder/,/0,6 meer/]);
 // Verder terug: dezelfde eerste meting, met een korte datum zodat de zin op één regel past.
 for(const periode of ['365','0']){await page.locator(`[data-periode="${periode}"]`).click();await expect(kop.locator('span')).toHaveText(`3,7 kg minder sinds ${kort(dag(60))}`);}
 expect(await kop.evaluate(el=>el.querySelector('span').getBoundingClientRect().height)).toBeLessThan(26);
 // Een tik op de lijn: het gemiddelde van die dag. Links is dat de eerste meting.
 const wolk=page.locator('.prog-wolk');
 await tik(page.locator('.prog-grafiek'),0);await expect(wolk).toHaveText(`85 kg${kort(dag(60))}`);
 await tik(page.locator('.prog-grafiek'),1);await expect(wolk).toHaveText('81,3 kg'+kort(dag(0)));
 await tik(page.locator('.prog-grafiek'),1);await expect(wolk).toHaveCount(0);
 await expect(page.locator('a.prog-knop')).toHaveAttribute('href','/app/metingen.html');
 expect(await nakijken(page)).toEqual(GOED);
 // Alle metingen onder elkaar, nieuwste eerst.
 await page.locator('.prog-voet a',{hasText:'Alle 24 metingen'}).click();await titel(page,'Alle metingen');
 await expect(page.locator('.prog-tabel thead th')).toHaveText(['Datum','Gewicht','Vet','Spieren']);
 await expect(page.locator('.prog-tabel tbody tr')).toHaveCount(24);
 await expect(page.locator('.prog-tabel tbody tr').first().locator('th,td')).toHaveText(['Vandaag','81,1 kg','19,8 %','62,4 kg']);
 await page.goBack();await titel(page,'Gewicht');
 // De kaart verbergen: een keuze bij je account, dus ook na opnieuw openen. Onderaan zet je ze terug.
 await page.locator('#gewicht-verbergen').click();
 await titel(page,'Progressie');await expect(page.locator('.prog-kaart-naam')).toHaveText(['Kracht','Training','Voeding']);
 await page.goto(`${origin}/app/progressie.html`);await klaar(page);
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Kracht','Training','Voeding']);
 await expect(page.locator('#gewicht-terug')).toHaveText(/^Kaart Gewicht terugzetten/);
 // Wie zijn gewicht verbergt, ziet het ook niet in de lijn van begin tot nu.
 await expect(page.locator('[data-lijn]')).toHaveText(['Volume','Trainingen']);
 expect(await nakijken(page)).toEqual(GOED);
 await page.locator('#gewicht-terug').click();
 await expect(page.locator('.prog-kaart-naam')).toHaveText(['Gewicht','Kracht','Training','Voeding']);
 await expect(page.locator('#gewicht-terug')).toHaveCount(0);
 expect(fouten).toEqual([]);
});

test('Kracht: gewone woorden bij elke oefening, records in een zin, en elke vorige training met haar sets',async({page})=>{
 test.setTimeout(60000);
 const fouten=await open(page,sam,'?deel=kracht'),rijen=page.locator('[data-oefening]'),links=page.locator('.prog-vak--klein .prog-rij');
 // Geen vaktaal en geen oordeel, op geen enkel scherm van Kracht (nr. 5 en 16).
 const gewoon=async()=>expect(await page.locator('main').innerText()).not.toMatch(/terugval|plateau|1RM|\bRPE\b|\bPR\b|[–—]/i);
 await expect(rijen.locator('b')).toHaveText(['Leg Press','Push-up','Seated Barbell Shoulder Press','Dumbbell Curl','Hip Thrust']);
 await expect(rijen.first()).toContainText(`165 kg × 10, op ${voluit(dag(2))}`);
 await expect(rijen.locator('.prog-rij-rechts')).toHaveText(Array(5).fill('Gaat vooruit'));
 await expect(links.locator('b')).toHaveText(['Records','Welke spieren je traint','Vorige trainingen']);
 await expect(links.locator('.prog-rij-rechts')).toHaveText(['8','7 dagen','30']);
 await gewoon();
 // Alle oefeningen, in drie groepen.
 await page.locator('.prog-link--breed',{hasText:'Alle 12 oefeningen'}).click();await titel(page,'Alle oefeningen');
 await expect(page.locator('h2.prog-kopje')).toHaveText(['Gaat vooruit','Blijft gelijk','Iets minder']);
 expect(await page.locator('.prog-vak').evaluateAll(vakken=>vakken.map(vak=>vak.querySelectorAll('[data-oefening]').length))).toEqual([8,3,1]);
 await gewoon();
 // Eén oefening: wat er gebeurde in gewone woorden, haar lijn en haar beste sets.
 const minder=rijen.filter({hasText:'Lat Pulldown'}),venster=page.locator('#oefening-venster');
 await minder.click();
 await expect(venster.locator('h2')).toHaveText('Lat Pulldown');
 await expect(venster.locator('.prog-verloop')).toHaveText(/^Iets minder\s*Van 60 kg × 10 naar 55 kg × 10\.$/);
 await expect(venster.locator('.prog-vlak')).toBeVisible();
 // De beste sets en elke keer zitten achter een knop.
 await expect(venster.locator('.prog-tabel--beste')).toHaveCount(0);await venster.locator('.prog-historiek-knop').click();await expect(venster.locator('.prog-keren li').first()).toBeVisible();
 await expect(venster.locator('.prog-tabel--beste tbody th')).toHaveText(['Zwaarste set','Geschat maximum','Meeste volume']);
 // De lijn is tikbaar: de set en de dag. Esc haalt eerst het vakje weg en sluit pas daarna het blad.
 await tik(venster,0);await expect(venster.locator('.prog-wolk')).toHaveText(`60 kg × 10${kort(dag(67))}`);
 await venster.locator('.prog-stap').focus();await page.keyboard.press('Escape');await expect(venster.locator('.prog-wolk')).toHaveCount(0);await expect(venster).toBeVisible();
 expect(await nakijken(page)).toEqual(GOED);
 await venster.locator('[data-sluit]').click();await expect(venster).toBeHidden();await expect(minder).toBeFocused();
 // Records: een gewone zin met je vorige beste (nr. 5).
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=records`);await klaar(page);
 await expect(page.locator('.prog-record-zin')).toHaveCount(8);
 await expect(page.locator('[data-oefening]',{hasText:'Leg Press'}).locator('.prog-record-zin')).toHaveText('165 kg, 10 keer. Je vorige record was 160 kg.');
 await expect(page.locator('[data-oefening]',{hasText:'Push-up'}).locator('.prog-record-zin')).toHaveText('21 keer. Je vorige record was 20 keer.');
 await gewoon();
 // Vorige trainingen: elke training opent met al haar sets.
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=trainingen`);await klaar(page);
 const trainingen=page.locator('.prog-vak a.prog-rij');
 await expect(trainingen).toHaveCount(30);
 await expect(trainingen.first().locator('.prog-rij-tekst')).toHaveText(new RegExp(`^Full Body C\\s*${voluit(dag(2))}, 5 sets, 3\\.832 kg$`));
 await trainingen.first().click();
 await expect(page).toHaveURL(new RegExp(`\\?deel=kracht&training=${laatsteC}$`));await titel(page,'Full Body C');
 await expect(page.locator('.prog-vak--oefening h2')).toHaveText(['Leg Press','Seated Barbell Shoulder Press','Walking Lunge','Push-up']);
 const tabellen=page.locator('.prog-tabel--sets');
 await expect(tabellen.first().locator('thead th')).toHaveText(['Set','Herhalingen','Kg','Hoe zwaar']);
 await expect(tabellen.first().locator('tbody tr').first().locator('th,td')).toHaveText(['1','10','165','8']);
 // Zonder kilo's (lichaamsgewicht) staat die kolom er niet.
 await expect(tabellen.last().locator('thead th')).toHaveText(['Set','Herhalingen','Hoe zwaar']);
 await gewoon();
 // De spieren: de figuur en de rijen, op 7 of 30 dagen; een tik zegt welke oefeningen het waren.
 await page.goto(`${origin}/app/progressie.html?deel=kracht&toon=spieren`);await klaar(page);
 await expect(page.locator('.spierkaart svg')).toHaveCount(2);
 await expect(page.locator('.spier-rij')).toHaveCount(12);
 await expect(page.locator('.spier-rij').first()).toHaveText(/^Quadriceps\s*6 sets$/);
 await page.locator('[data-periode="30"]').click();
 await expect(page.locator('[data-periode="30"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.spier-rij').first().locator('.spier-sets')).not.toHaveText('6 sets');
 await page.locator('.spier-rij',{hasText:'Quadriceps'}).click();
 await expect(venster.locator('h2')).toHaveText('Quadriceps');await expect(venster.locator('.prog-uitleg')).toHaveText(/^[\d,]+ sets in 30 dagen$/);
 await expect(venster.locator('.prog-tabel')).toContainText('Back Squat');
 expect(fouten).toEqual([]);
});

test('Training: per week en het volume, met een vakje bij elke staaf waar je op tikt',async({page})=>{
 test.setTimeout(60000);
 const fouten=await open(page,sam,'?deel=training'),weken=trainingWeken(logs,today());
 // Geen groot getal en geen legende: de grafiek zegt het zelf.
 await expect(page.locator('.prog-groot,.prog-legende')).toHaveCount(0);
 await expect(page.locator('.prog-blok h2')).toHaveText(['Trainingen per week','Totaal volume per week']);
 const aantal=page.locator('.prog-blok').first(),volume=page.locator('.prog-blok').last();
 await expect(aantal.locator('.prog-staaf b')).toHaveText(weken.map(w=>String(w.aantal)));
 await expect(aantal.locator('.prog-stap')).toHaveAttribute('aria-label',`Trainingen per week, de laatste ${weken.length} weken: ${weken.map(w=>w.aantal).join(', ')}`);
 await expect(aantal.locator('.prog-staaf').last()).toHaveClass(/prog-staaf--nu/);await expect(aantal.locator('.prog-staaf--nu')).toHaveCount(1);
 await expect(aantal.locator('figcaption span')).toHaveText([voluit(weken[0].start),'deze week']);
 await expect(volume.locator('.prog-staaf')).toHaveCount(weken.length);
 // Geen afspraak met een coach: geen stippellijn.
 await expect(page.locator('.prog-staaflijn')).toHaveCount(0);
 // Een tik op een staaf: die wordt vol geel en de laatste niet meer. Op de hele kolom, dus ook boven een lage staaf.
 const kleur=(blok,nr)=>blok.locator('.prog-staaf i').nth(nr).evaluate(el=>getComputedStyle(el).backgroundColor),GEEL='rgb(249, 212, 65)',GEDEMPT='rgb(133, 117, 58)',plek=nr=>(nr+.5)/weken.length,LEEG='rgb(51, 51, 51)',nuLeeg=!weken.at(-1).volume;
 const wolk=volume.locator('.prog-wolk'),kg=w=>`${getal(Math.round(w.volume))} kg`;
 expect([await kleur(volume,1),await kleur(volume,weken.length-1)]).toEqual([GEDEMPT,nuLeeg?LEEG:GEEL]);
 await tik(volume,plek(1));await expect(wolk).toHaveText(`${kg(weken[1])}week van ${kort(weken[1].start)}`);
 await expect.poll(async()=>[await kleur(volume,1),await kleur(volume,weken.length-1)]).toEqual([GEEL,nuLeeg?LEEG:GEDEMPT]);
 // De andere grafiek blijft zoals ze was.
 await expect(aantal.locator('.prog-wolk')).toHaveCount(0);
 await tik(volume,plek(2));await expect(wolk).toHaveCount(1);await expect(wolk).toContainText(kg(weken[2]));await expect(volume.locator('.is-gekozen')).toHaveCount(1);
 // Nog eens op dezelfde staaf: niets gekozen, en de laatste is weer geel.
 await tik(volume,plek(2));await expect(wolk).toHaveCount(0);await expect(volume.locator('.is-gekozen')).toHaveCount(0);
 await expect.poll(()=>kleur(volume,weken.length-1)).toBe(nuLeeg?LEEG:GEEL);
 // Aan de randen blijft het vakje binnen de grafiek.
 for(const nr of [0,weken.length-1]){
  await tik(volume,plek(nr));await expect(wolk).toContainText(kg(weken[nr]));
  const vak=await wolk.boundingBox(),grafiek=await volume.locator('.prog-plaat').boundingBox();
  expect(vak.x).toBeGreaterThanOrEqual(grafiek.x-1);expect(vak.x+vak.width).toBeLessThanOrEqual(grafiek.x+grafiek.width+1);expect(vak.y).toBeGreaterThanOrEqual(grafiek.y-1);
 }
 // Met het toetsenbord: de pijltjes stappen van week naar week, Esc haalt het vakje weg.
 const stap=aantal.locator('.prog-stap'),tekst=w=>`${w.aantal===1?'1 training':`${w.aantal} trainingen`}, ${w.huidig?'deze week':`week van ${kort(w.start)}`}`;
 await expect(stap).toHaveAttribute('aria-valuetext',tekst(weken.at(-1)));
 await stap.focus();await page.keyboard.press('ArrowLeft');await expect(stap).toHaveAttribute('aria-valuetext',tekst(weken.at(-2)));await expect(aantal.locator('.prog-wolk b')).toHaveText(tekst(weken.at(-2)).split(',')[0]);
 await page.keyboard.press('Home');await expect(stap).toHaveAttribute('aria-valuetext',tekst(weken[0]));await page.keyboard.press('ArrowLeft');await expect(stap).toHaveAttribute('aria-valuenow','1');
 await page.keyboard.press('Escape');await expect(aantal.locator('.prog-wolk')).toHaveCount(0);await expect(stap).toHaveAttribute('aria-valuetext',tekst(weken.at(-1)));
 // Met de muis: na een klik werken de pijltjes meteen.
 await volume.locator('.prog-staven').click({position:{x:5,y:60}});await page.keyboard.press('ArrowRight');await expect(wolk).toContainText(kg(weken[1]));
 // Elke training telt mee met haar eigen volume in hele kilo's, zoals het ook bij die training staat.
 const inDertig=logs.filter(r=>r.log_date>=dag(29)).reduce((som,r)=>som+Math.round(r.data.sets.reduce((kg,s)=>kg+s.reps*s.weight_kg,0)),0),ditJaar=logs.filter(r=>r.log_date.slice(0,4)===today().slice(0,4)).length;
 await expect(page.locator('.prog-feiten div')).toHaveText([new RegExp(`^Totaal volume, laatste 30 dagen\\s*${getal(inDertig).replace('.','\\.')} kg$`),new RegExp(`^Trainingen dit jaar\\s*${ditJaar}$`)]);
 expect(await nakijken(page)).toEqual(GOED);
 expect(fouten).toEqual([]);
});

test('Voeding: kies een periode en een tegel, met je macro’s als vier lijnen',async({page})=>{
 test.setTimeout(60000);
 const gelezen=[];page.on('request',verzoek=>{if(/\/rest\/v1\/nutrition_logs\?/.test(verzoek.url()))gelezen.push(verzoek.url());});
 const fouten=await open(page,sam,'?deel=voeding'),kop=page.locator('#voeding-beeld h2'),tegels=page.locator('.prog-tegel'),tegel=naam=>page.locator('.prog-tegel',{hasText:naam}),macros=page.locator('#voeding-macros');
 const periode=async waarde=>{await page.locator(`.prog-keuze[data-periode="${waarde}"]`).click();await expect(page.locator(`.prog-keuze[data-periode="${waarde}"]`)).toHaveAttribute('aria-pressed','true');};
 // Bovenaan enkel de keuzes: geen groot getal en geen legende.
 await expect(page.locator('.prog-groot,.prog-legende,.prog-onderhoud')).toHaveCount(0);
 await expect(page.locator('.prog-keuze[data-periode]')).toHaveText(['30 dagen','90 dagen','All time']);
 await expect(kop).toHaveText('Calorieën per dag, week per week');
 await expect(tegels).toHaveText([/^Calorieën\s*2\.258 kcal$/,/^Eiwit\s*150 g$/,/^Koolhydraten\s*210 g$/,/^Vet\s*70 g$/,/^Vezels\s*24 g$/]);
 // De calorieën over de volle breedte, de macro's per twee eronder.
 const vakken=await tegels.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),b:Math.round(r.width)};}));
 expect(vakken[0].b).toBe(358);expect(vakken[1].y).toBeGreaterThan(vakken[0].y);expect(vakken[2].y).toBe(vakken[1].y);expect(vakken[3].y).toBeGreaterThan(vakken[1].y);expect(vakken[4].y).toBe(vakken[3].y);

 // Een tik op een tegel kiest die stof: de staven, de kop, de rand en haar lijn. Nog eens tikken: terug naar de calorieën.
 await expect(macros.locator('h2')).toHaveText('Je macro’s');await expect(macros.locator('.prog-reeks')).toHaveCount(4);await expect(macros.locator('.is-licht,.is-dof')).toHaveCount(0);
 await expect(tegel('Calorieën')).toHaveAttribute('aria-pressed','true');
 await tegel('Eiwit').click();
 await expect(kop).toHaveText('Eiwit per dag, week per week');await expect(tegel('Eiwit')).toHaveAttribute('aria-pressed','true');await expect(tegel('Calorieën')).toHaveAttribute('aria-pressed','false');
 await expect(tegel('Eiwit')).toHaveCSS('border-top-color','rgb(58, 141, 240)');
 expect(await page.locator('#voeding-beeld .prog-staaf--nu i').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(new Date(`${today()}T12:00:00Z`).getUTCDay()===1?'rgb(51, 51, 51)':'rgb(58, 141, 240)');
 await expect(macros.locator('.prog-reeks.is-licht')).toHaveAttribute('data-reeks','eiwit');await expect(macros.locator('.prog-reeks.is-dof')).toHaveCount(3);
 await tegel('Eiwit').click();await expect(kop).toHaveText('Calorieën per dag, week per week');await expect(macros.locator('.is-licht,.is-dof')).toHaveCount(0);

 await periode(30);await expect(kop).toHaveText('Calorieën per dag');
 // Dertig dagen, waarvan negentien met eten. Zonder doel is geen enkele staaf roze.
 await expect(page.locator('#voeding-beeld .prog-staaf')).toHaveCount(30);await expect(page.locator('#voeding-beeld .prog-staaf--leeg')).toHaveCount(11);await expect(page.locator('.prog-staaf--over')).toHaveCount(0);
 // Ook een dag zonder log kan je aantikken: dan staat er dat er niets gelogd is.
 const wolk=page.locator('#voeding-beeld .prog-wolk'),plek=n=>(29-n+.5)/30;
 await tik(page.locator('#voeding-beeld'),plek(1));await expect(wolk).toHaveText(`2.250 kcal${kort(dag(1))}`);
 // Een andere stof houdt de gekozen dag vast.
 await tegel('Vezels').click();await expect(wolk).toHaveText(`24 g${kort(dag(1))}`);await tegel('Vezels').click();
 await tik(page.locator('#voeding-beeld'),plek(12));await expect(wolk).toHaveText(`niets gelogd${kort(dag(12))}`);
 // Een dag zonder log onderbreekt de vier lijnen: twee dagen niet gelogd, dus drie stukken.
 expect((await macros.locator('.prog-reeks').first().getAttribute('d')).match(/M/g)).toHaveLength(3);
 // Een tik op de lijnen toont de dag met alle vier de waarden, aan de kant waar de vinger niet staat.
 const kaartje=macros.locator('.prog-kaartje');
 await tik(macros,(29-2)/29);
 await expect(kaartje.locator('>span').first()).toHaveText(kort(dag(2)));await expect(kaartje.locator('.prog-kaartje-rij')).toHaveText(['Eiwit158 g','Koolhydraten210 g','Vet70 g','Vezels24 g']);
 const kader=await kaartje.boundingBox(),vlak=await macros.locator('.prog-vlak').boundingBox();
 expect(kader.x+kader.width).toBeLessThan(vlak.x+vlak.width*27/29);expect(kader.x).toBeGreaterThanOrEqual(vlak.x-1);
 await tik(macros,(29-19)/29);expect((await kaartje.boundingBox()).x).toBeGreaterThan(vlak.x+vlak.width*10/29);
 await tik(macros,(29-19)/29);await expect(kaartje).toHaveCount(0);
 expect(await nakijken(page)).toEqual(GOED);

 // "All time" wordt pas opgehaald als de klant het kiest, en maar één keer: een staaf per maand, van de eerste tot deze.
 const vooraf=gelezen.length;expect(vooraf).toBeGreaterThan(0);
 await periode(0);await expect(kop).toHaveText('Calorieën per dag, maand per maand');expect(gelezen.length).toBeGreaterThan(vooraf);
 const maanden=(Number(today().slice(0,4))-Number(dag(230).slice(0,4)))*12+Number(today().slice(5,7))-Number(dag(230).slice(5,7))+1;
 await expect(page.locator('#voeding-beeld .prog-staaf')).toHaveCount(maanden);await expect(page.locator('#voeding-beeld figcaption span').last()).toHaveText('deze maand');
 await tik(page.locator('#voeding-beeld'),.5/maanden);await expect(wolk.locator('b')).toHaveText('1.900 kcal');
 const naAlles=gelezen.length;await periode(90);await expect(kop).toHaveText('Calorieën per dag, week per week');await periode(0);await expect(kop).toHaveText('Calorieën per dag, maand per maand');expect(gelezen.length).toBe(naAlles);
 expect(await nakijken(page)).toEqual(GOED);
 expect(fouten).toEqual([]);
});

test('Voeding: is deze week enkel vandaag gelogd, dan zegt de lege staaf dat vandaag nog niet meetelt',async({page})=>{
 // Zoals op elke maandag: van deze week blijft enkel vandaag over, welke dag het ook is.
 const maandag=dag((new Date(`${today()}T12:00:00Z`).getUTCDay()+6)%7);
 await page.route(/\/rest\/v1\/nutrition_logs\?/,async route=>{const antwoord=await route.fetch();await route.fulfill({response:antwoord,json:(await antwoord.json()).filter(rij=>rij.log_date<maandag||rij.log_date===today())});});
 const fouten=await open(page,sam,'?deel=voeding',{width:320,height:640}),beeld=page.locator('#voeding-beeld');
 await expect(beeld.locator('.prog-staaf').last()).toHaveClass(/prog-staaf--leeg/);
 await expect(beeld.locator('.prog-stap')).toHaveAttribute('aria-valuetext','vandaag telt nog niet mee, deze week');
 await tik(beeld,.99);await expect(beeld.locator('.prog-wolk')).toHaveText('vandaag telt nog niet meedeze week');
 // Het vakje blijft binnen de grafiek, op één regel.
 const vakje=await beeld.locator('.prog-wolk').boundingBox(),grafiek=await beeld.locator('.prog-staven').boundingBox();
 expect(vakje.x).toBeGreaterThanOrEqual(grafiek.x-1);expect(vakje.x+vakje.width).toBeLessThanOrEqual(grafiek.x+grafiek.width+1);expect(vakje.height).toBeLessThan(34);
 // De lijnen eronder krijgen geen punt voor een halve dag: de laatste week is niet te kiezen.
 expect(JSON.parse(await page.locator('#voeding-macros .prog-grafiek').getAttribute('data-punten')).reeksen.map(reeks=>reeks.tekst.at(-1))).toEqual([null,null,null,null]);
 expect(await nakijken(page)).toEqual(GOED);expect(fouten).toEqual([]);
});

// Wens van Max (26/12/2026): door de dagen vegen als over een wiel (klein ernaast, groot in het midden), en pas waar je landt
// springt het bolletje op met wat er gelogd is. Playwright
// kan in WebKit niet vegen; hier schuift de test de strook zelf op, terwijl er een nagebootste vinger op ligt.
test('de strook van de kalender: onderweg enkel dagen, en waar je landt springt de dag op met wat er gelogd is',async({page})=>{
 const fouten=await open(page,sam),vak=page.locator('#kalender'),strook=vak.locator('.kal-strook'),gekozen=strook.locator('.is-gekozen');
 const schuif=dagen=>strook.evaluate((el,dagen)=>{el.style.scrollSnapType='none';el.scrollLeft+=dagen*el.querySelector('.kal-plek').getBoundingClientRect().width;},dagen);
 const stand=()=>strook.evaluate(el=>{const midden=el.getBoundingClientRect().left+el.clientWidth/2,vakVan=x=>x.querySelector('b').getBoundingClientRect(),nu=el.querySelector('.is-gekozen'),buur=nu.closest('.kal-plek').previousElementSibling,a=vakVan(nu),b=vakVan(buur);return {midden:Math.abs(a.left+a.width/2-midden)<=1,op:a.top+a.height/2<b.top+b.height/2-6,buur:b.width<a.width*.7};});
 await expect(vak).not.toHaveClass(/is-onderweg/);await expect(strook.locator('i')).toHaveCount(0);await expect(gekozen).toHaveAttribute('data-dag',today());
 await expect.poll(stand).toEqual({midden:true,op:true,buur:true});
 // Tussen twee dagen, met de vinger erop: er staat niets onder de dagen, en er springt niets op.
 const {x,y,width,height}=await strook.boundingBox();await veeg(page,{x:x+width/2,y:y+height*.6,dx:-4,los:false});
 await schuif(-1.6);await expect(vak).toHaveClass(/is-onderweg/);await expect.poll(()=>vak.locator('.kal-som>div').evaluateAll(els=>els.map(el=>getComputedStyle(el).opacity))).toEqual(['0','0','0']);
 await page.waitForTimeout(600);await expect(vak).toHaveClass(/is-onderweg/);expect((await stand()).op).toBe(false);
 // De vinger laat los: ze gaat naar de dichtste dag, en daar land je. De datum, de knop en wat er gelogd is horen bij die dag.
 await laatLos(page);await expect(vak).not.toHaveClass(/is-onderweg/);await expect(gekozen).toHaveAttribute('data-dag',dag(2));await expect.poll(stand).toEqual({midden:true,op:true,buur:true});
 await expect(vak.locator('.kal-meer')).toHaveAttribute('href',`/app/progressie.html?deel=dag&dag=${dag(2)}`);await expect(vak.locator('.kal-kop h2')).toContainText(voluit(dag(2)));
 await expect(vak.locator('.kal-som dt')).toHaveText(['Training','Voeding','Beweging']);
 // Met het toetsenbord gaat een pijltje een dag verder.
 await gekozen.focus();await page.keyboard.press('ArrowRight');await expect(vak).not.toHaveClass(/is-onderweg/);await expect(gekozen).toHaveAttribute('data-dag',dag(1));await expect(strook.locator('[data-dag][tabindex="0"]')).toHaveCount(1);
 // En wie daarmee van stand wisselt, blijft in de kalender.
 for(const stand of ['maand','jaar','week']){await vak.locator(`[data-weergave="${stand}"]`).press('Enter');await expect(vak.locator('button:focus')).toHaveCount(1);}
 expect(fouten).toEqual([]);
});

// Net na nieuwjaar draagt een eerste van de maand van vorig jaar haar jaartal ("1 nov 2025"). Dat vakje mag niet breder zijn dan
// de andere: dan schuift de strook naast vandaag, en opende Progressie in januari op een dag in december. De klok staat op
// 5 januari van vorig jaar: altijd in het verleden.
test('ook net na nieuwjaar opent de strook op vandaag: een dag met een jaartal erbij is even breed als de andere',async({page})=>{
 const jaar=Number(today().slice(0,4))-1,nieuwjaar=`${jaar}-01-05`;await page.clock.setFixedTime(new Date(`${nieuwjaar}T12:00:00Z`));
 for(const width of [390,320]){
  const fouten=await open(page,sam,'',{width,height:844}),strook=page.locator('#kalender .kal-strook'),gekozen=strook.locator('.is-gekozen');
  await expect(strook.locator('small').first()).toHaveText(`1 nov ${jaar-1}`);
  expect(new Set(await strook.locator('.kal-plek').evaluateAll(els=>els.map(el=>Math.round(el.getBoundingClientRect().width)))).size).toBe(1);
  await expect(gekozen).toHaveAttribute('data-dag',nieuwjaar);
  await expect.poll(()=>strook.evaluate(el=>{const vak=el.getBoundingClientRect(),dag=el.querySelector('.is-gekozen b').getBoundingClientRect();return Math.abs(dag.left+dag.width/2-vak.left-vak.width/2);})).toBeLessThan(2);
  await expect(page.locator('#kalender')).not.toHaveClass(/is-onderweg/);expect(fouten).toEqual([]);
 }
});

test('op 320 breed loopt geen enkel scherm over, met letters vanaf 13 px en knoppen vanaf 44 px',async({page})=>{
 test.setTimeout(90000);
 const fouten=await open(page,sam,'',{width:320,height:640});
 for(const deel of ['','?deel=gewicht','?deel=gewicht&toon=metingen','?deel=kracht','?deel=kracht&toon=oefeningen','?deel=kracht&toon=records','?deel=kracht&toon=spieren','?deel=kracht&toon=trainingen',`?deel=kracht&training=${laatsteC}`,'?deel=training','?deel=voeding','?deel=doelen']){
  await page.goto(`${origin}/app/progressie.html${deel}`);await klaar(page);if(!deel)await expect(page.locator('[data-onder="delen"]')).toBeVisible();
  expect(await nakijken(page),deel||'hoofdscherm').toEqual(GOED);
  for(const letters of ['125%','150%','200%'])expect(await gebroken(page,letters),`${deel||'hoofdscherm'} met letters van ${letters}`).toEqual([]);
 }
 // De naam van een tegel staat op één regel, binnen haar tegel.
 await page.goto(`${origin}/app/progressie.html?deel=voeding`);await klaar(page);
 for(const letters of ['100%','150%','200%']){
  await page.evaluate(maat=>{document.documentElement.style.fontSize=maat;},letters);
  const namen=await page.locator('.prog-tegel-naam').evaluateAll(els=>els.map(el=>{const tekst=document.createRange();tekst.selectNodeContents(el);return {regels:tekst.getClientRects().length,binnen:tekst.getBoundingClientRect().right<=el.closest('.prog-tegel').getBoundingClientRect().right};}));
  expect(namen,letters).toEqual(Array(5).fill({regels:1,binnen:true}));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),letters).toBe(true);
 }
 expect(fouten).toEqual([]);
});

test('zonder gewicht komt die kaart niet; een nieuwe klant ziet één kaart die zegt wat er komt',async({browser})=>{
 const bekijk=async actor=>{const context=await browser.newContext({viewport:{width:390,height:844},locale:'nl-BE',timezoneId:'Europe/Brussels',serviceWorkers:'block'}),page=await context.newPage();return {context,page,fouten:await open(page,actor)};};
 const metTraining=await bekijk(lies);
 await expect(metTraining.page.locator('.prog-kaart-naam')).toHaveText(['Kracht','Training']);
 await expect(metTraining.page.locator('.prog-coach')).toHaveCount(0);
 await expect(metTraining.page.locator('.prog-klein-rij')).toHaveText(/^Vul je gewicht in/);await expect(metTraining.page.locator('.prog-klein-rij')).toHaveAttribute('href','/app/metingen.html');
 // Eén training met één set: enkelvoud (nr. 5).
 await metTraining.page.goto(`${origin}/app/progressie.html?deel=kracht&toon=trainingen`);await klaar(metTraining.page);
 await expect(metTraining.page.locator('.prog-vak a.prog-rij .prog-rij-tekst>span')).toHaveText(['Gisteren, 1 set',`${voluit(dag(3))}, 2 sets`]);
 // De pagina's zonder gegevens: één zin en een knop.
 const zonder=async({page},deel,zin,knop)=>{
  await page.goto(`${origin}/app/progressie.html?deel=${deel}`);await klaar(page);
  await expect(page.locator('.prog-leeg p')).toHaveText(zin);await expect(page.locator('.prog-leeg .knop')).toHaveText(knop);
 };
 await zonder(metTraining,'gewicht','Vul je gewicht in, dan zie je hier je lijn.','Meting toevoegen');
 // Lies logde haar eten enkel langer dan 90 dagen geleden: ze krijgt de pagina ook, en vindt alles onder "All time".
 await metTraining.page.goto(`${origin}/app/progressie.html?deel=voeding`);await klaar(metTraining.page);
 await expect(metTraining.page.locator('.prog-stil')).toHaveText('Geen eten gelogd in deze periode.');
 await metTraining.page.locator('.prog-keuze[data-periode="0"]').click();await expect(metTraining.page.locator('.prog-tegel').first()).toHaveText(/^Calorieën\s*1\.900 kcal$/);
 // Twee trainingen zijn nog geen lijn van begin tot nu, maar zoeken kan al; haar spieren en haar deelkaarten staan er ook.
 await metTraining.page.goto(`${origin}/app/progressie.html`);await klaar(metTraining.page);
 await expect(metTraining.page.locator('[data-onder="delen"]')).toBeVisible();await expect(metTraining.page.locator('[data-onder="spieren"]')).toBeVisible();await expect(metTraining.page.locator('[data-onder="begin"] .prog-zoek input')).toBeVisible();await expect(metTraining.page.locator('[data-onder="begin"] :is(.prog-grafiek,[data-lijn])')).toHaveCount(0);
 expect(metTraining.fouten).toEqual([]);await metTraining.context.close();

 const leeg=await bekijk(noor);
 await expect(leeg.page.locator('.prog-nieuw h2')).toHaveText('Hier zie je straks hoe je vooruitgaat');
 await expect(leeg.page.locator('.prog-nieuw .knop')).toHaveText('Naar je training');await expect(leeg.page.locator('.prog-nieuw .knop')).toHaveAttribute('href','/app/programma.html');
 await expect(leeg.page.locator('.prog-nieuw .prog-link')).toHaveAttribute('href','/app/metingen.html');
 await expect(leeg.page.locator('.prog-kaart,.prog-zin,.prog-coach')).toHaveCount(0);await expect(leeg.page.locator('.prog-deel')).toBeHidden();
 expect(await nakijken(leeg.page)).toEqual(GOED);
 await leeg.page.screenshot({path:'.local/ui-proof/progressie-nieuwe-klant.png'});
 await zonder(leeg,'voeding','Log je eerste maaltijd, dan zie je hier wat je gemiddeld eet.','Naar je voeding');
 expect(leeg.fouten).toEqual([]);await leeg.context.close();
});

test('lukt het laden niet, dan staat er wat je kan doen, met een knop om het opnieuw te proberen',async({page})=>{
 stuk=true;
 try{
  await open(page,sam);
  await expect(page.locator('#content .error-state')).toContainText('De verbinding met de database is mislukt. Probeer opnieuw.');
  await expect(page.locator('#opnieuw')).toHaveText('Opnieuw proberen');
  expect(await nakijken(page)).toEqual(GOED);
 }finally{stuk=false;}
 await page.locator('#opnieuw').click();
 await expect(page.locator('.prog-kaart')).toHaveCount(4);await expect(page.locator('.error-state')).toHaveCount(0);
});

test('delen zit achter een klein pictogram bovenaan: kies een kaart en bewaar ze',async({page})=>{
 const fouten=await open(page,sam),knop=page.locator('.prog-deel'),venster=page.locator('#oefening-venster');
 await expect(knop).toHaveAttribute('aria-label','Delen');
 await knop.click();
 await expect(venster.locator('h2')).toHaveText('Delen');
 await expect(venster.locator('[data-deelkaart]')).toHaveText(['Mijn maand','Records','Spieren']);
 await expect(page.locator('#bewaar-knop')).toBeEnabled();
 // De afbeelding is echt getekend, en elke keuze geeft een andere.
 const beeld=()=>page.locator('#deelkaart').evaluate(c=>c.toDataURL().length),maand=await beeld();
 expect(maand).toBeGreaterThan(20000);
 await venster.locator('[data-deelkaart="records"]').click();
 await expect(page.locator('#deelkaart')).toHaveAttribute('aria-label',/^Nieuwe records, /);
 expect(await beeld()).not.toBe(maand);
 expect(await nakijken(page)).toEqual(GOED);
 await venster.locator('[data-sluit]').click();await expect(venster).toBeHidden();await expect(knop).toBeFocused();
 expect(fouten).toEqual([]);
});
