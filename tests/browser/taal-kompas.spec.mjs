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

// Taalkeuze Nederlands/Engels, fase 3 (19/11/2026): Kompas. De pagina "Schema bouwen" en de panelen met zijn cijfers,
// die sinds 22/12/2026 op Progressie staan (nr. 26). In het Nederlands verandert er niets; een Kompas-lid dat Engels koos, ziet ze in
// het Engels. Wat de AI terugstuurt, de naam van een schema, een workout, een oefening en een voedingsmiddel en wat
// de klant typte blijven zoals ze zijn. De AI-routes zijn nagebootst en antwoorden in het Nederlands. (De keuze
// zelf, de knop op Meer, zit in tests/browser/taal.spec.mjs; hier staat ze al in de browser.)
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
// De kaart van het Dagboek leest en bewaart via de echte serverfunctie.
const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,nl,en,leeg,poort;
const opgevraagd=[];
const dagen=n=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const AI_FOUT='De AI is tijdelijk niet beschikbaar. Probeer later opnieuw.';
// De server stuurt Nederlands; de klant-app toont sinds fase 4 de vertaling uit en-fouten.js.
const AI_FOUT_EN='The AI is temporarily unavailable. Please try again later.';
const ADVIES={opvalt:['Gemiddeld 1500 kcal van de 2300','Eiwit 103 van de 170 g'],acties:['Voeg een eiwitrijke snack toe'],aanmoediging:'Je logt consequent, hou dat vast.'};
const VOORSTEL={program_name:'Kompas start',description:'Startpunt op basis van je intake.',workouts:[{workout_name:'Dag A',workout_focus:'Boven',duration_min:40,exercises:[{exercise_id:'ex_001',sets:3,reps_target:'8–10',rest_seconds:90,rpe_target:7,notes:'Schouderbladen naar achter.'}]}]};

async function account(name){
 const email=`taal3-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 return {db,user,email,session};
}
const kompas=async lid=>check(await admin.from('kompas_access').upsert({user_id:lid.user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
const oefening=(id,naam,extra={})=>({exercise_id:id,exercise_name:naam,spiergroep:'borst',equipment:'barbell + bench',sets:3,reps_target:'8–12',weight_target_kg:null,notes:'',rest_seconds:null,rpe_target:null,...extra});
const schema=(naam,status,extra={})=>({program_id:randomUUID(),program_name:naam,description:'',status,source:'kompas',authored_by:'client',intake:{goal:'kracht',experience:'beginner',days_per_week:2,equipment:['dumbbells','bands'],limitations:'gevoelige knie',notes:''},workouts:[{workout_id:randomUUID(),workout_name:'Dag 1',workout_focus:'Boven',duration_min:null,rpe_range:'',exercises:[oefening('ex_001','Bench Press (Barbell)',{notes:'Schouderbladen naar achter.',rpe_target:7,weight_target_kg:40})]},{workout_id:randomUUID(),workout_name:'Dag 2',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_002','Incline Dumbbell Press'),oefening('ex_005','Push-up')]}],...extra});
// Een Kompas-lid met eigen doelen, drie maaltijden vandaag en één gisteren, drie trainingen van twee workouts, twee
// check-ins, en drie eigen schema's: actief, gepauzeerd en in concept (zonder naam).
async function vul(lid){
 await kompas(lid);
 check(await admin.from('targets').insert({user_id:lid.user.id,valid_from:dagen(-7),data:{target_kcal:2300,target_eiwit_g:170,target_kh_g:240,target_vet_g:70}}));
 const maal=(dag,maaltijd,items)=>({user_id:lid.user.id,log_date:dag,request_id:randomUUID(),data:{datum:dag,maaltijd,items}});
 check(await admin.from('nutrition_logs').insert([
  maal(today(),'ontbijt',[{name:'Havermout',grams:80,kcal:300,eiwit:10.5,kh:50,vet:5,vezels:8}]),
  maal(today(),'diner',[{name:'Kip met rijst',grams:400,kcal:700,eiwit:60,kh:70,vet:15}]),
  maal(today(),'snack',[{name:'Kip wrap (Medium)',kcal:500,eiwit:33,kh:65.5,vet:7.5}]),
  maal(dagen(-1),'lunch',[{name:'Pizza',grams:900,kcal:2600,eiwit:160,kh:280,vet:90,vezels:35}]),
 ]));
 const w1=randomUUID(),w2=randomUUID();
 const sessie=(dag,id,naam,sets)=>({user_id:lid.user.id,log_date:dag,request_id:randomUUID(),data:{datum:dag,program_id:'p_seed',workout_id:id,workout_name:naam,sets}});
 const set=(naam,n,reps,kg)=>({exercise_id:naam,exercise_name:naam,set_num:n,reps,weight_kg:kg,rpe:7});
 check(await admin.from('workout_logs').insert([
  sessie(dagen(-5),w1,'Dag 2 Push',[set('Bankdrukken',1,8,60),set('Bankdrukken',2,6,70)]),
  sessie(dagen(-3),w2,'Benen',[set('Back Squat',1,10,125),set('Back Squat',2,10,120),set('Leg Press',1,12,400),set('Leg Press',2,12,410)]),
  sessie(dagen(-1),w1,'Dag 2 Push',[set('Bankdrukken',1,8,70),set('Bankdrukken',2,6,80),set('Dips',1,12,10)]),
 ]));
 check(await admin.from('daily_logs').insert([
  {user_id:lid.user.id,log_date:today(),data:{type:'daglog',gewicht:'80',slaap:'6u',slaapScore:'78',stappen:'9000',energie:'4',stemming:'6',stress:'5',training:'Ja, krachttraining',notities:'Slecht geslapen door stress'}},
  {user_id:lid.user.id,log_date:dagen(-1),data:{type:'daglog',water:'2'}},
 ]));
 for(const rij of [schema('Mijn eerste schema','actief'),schema('Tweede schema','pauze',{intake:null}),schema('','concept',{intake:{goal:'',experience:'gevorderd',days_per_week:1,equipment:['gym'],limitations:'',notes:''}})]){check(await admin.from('programs').insert({user_id:lid.user.id,data:rij}));await new Promise(r=>setTimeout(r,30));}
}
// Alleen de sessie komt bij elke paginalading mee; de taalkeuze wordt één keer gezet en moet het herladen zelf overleven.
async function login(page,actor,taal='nl'){
 await page.addInitScript(({key,session,taal})=>{localStorage.setItem(key,JSON.stringify(session));if(taal!=='nl'&&!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal',taal);sessionStorage.setItem('taal-gezet','1');}},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,taal});
}
const noOverflow=async page=>{
 const info=await page.evaluate(()=>({pad:location.pathname,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(el).position!=='fixed'&&!el.closest('.mdk-dp-bars')).slice(0,5).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}:${Math.round(el.getBoundingClientRect().right)}`)}));
 expect(info.scrollWidth<=info.width+1,`zijdelingse overloop op ${info.pad} bij ${info.width}px: ${info.wide.join(', ')||info.scrollWidth}`).toBe(true);
};
// Elke knop minstens 44 px hoog, elke invoer minstens 16 px (keuzevakjes en kruisjes van het venster uitgezonderd).
const knoppenEnInvoer=async(page,kiezer)=>{
 const klein=await page.locator(kiezer).evaluateAll(delen=>delen.flatMap(deel=>[...deel.querySelectorAll('button,a.knop,a.mdk-dp-btn')]).filter(el=>el.getClientRects().length&&Math.round(el.getBoundingClientRect().height)<44).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}.${el.className} "${(el.textContent||'').trim()}": ${el.getBoundingClientRect().height}`));
 expect(klein,'knoppen lager dan 44 px').toEqual([]);
 const fijn=await page.locator(kiezer).evaluateAll(delen=>delen.flatMap(deel=>[...deel.querySelectorAll('input:not([type=hidden]):not([type=range]):not([type=radio]):not([type=checkbox]),select,textarea')]).filter(el=>el.getClientRects().length&&parseFloat(getComputedStyle(el).fontSize)<16).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}[${el.name||''}]: ${getComputedStyle(el).fontSize}`));
 expect(fijn,'invoer kleiner dan 16 px').toEqual([]);
};
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await page.waitForTimeout(150);await werk();await page.setViewportSize({width:390,height:785});};
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(500);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
// De bouwer op gsm (nr. 33, 22/12/2026): de balk onderaan en het blad van één oefening.
const bouwer=page=>({balk:page.locator('.bouw-balk'),stand:page.locator('.bouw-balk .bouw-staat'),bewaar:page.locator('[data-balk="bewaar"]'),blad:page.locator('dialog.bouw-blad'),titel:page.locator('.bouw-titel'),terug:page.locator('[data-doe="terug"]'),erbij:page.locator('[data-doe="erbij"]')});
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
// Geen Nederlandse rest in wat de klant ziet of hoort (tekst, aria-label, title, placeholder). `blijft` is de inhoud
// die bewust blijft: namen, wat de klant typte, wat de AI of de server terugstuurde.
const NEDERLANDS=/(?<![\p{L}’'-])(?:schema|schema’s|oefening|oefeningen|opslaan|verwijderen|bewerken|nieuw|nieuwe|mijn|jouw|je|een|het|de|van|voor|nog|geen|niet|kies|laden|dag|dagen|ervaring|materiaal|naam|zoek|alle|spiergroep|advies|voeding|dagboek|gewicht|slaap|slaapscore|stappen|energie|stemming|notities|eiwit|koolhydraten|vet|vezels|ontbijt|diner|maaltijd|sessie|sessies|weergave|topgewicht|totaal|doelen|aanpassen|annuleren|uitvoeren|activeren|toevoegen|versie|voorstel|beperkingen|klachten|bouwen|workoutschema|vandaag|meer|progressie|inhoud|gepauzeerd|concept|actief|volledige|alleen|gemiddeld|gevorderd|borst|benen|armen|rug|schouders|billen|kuiten|nek)(?![\p{L}’'-])/iu;
async function geenNederlands(page,kiezer,blijft=[]){
 const tekst=await page.evaluate(kiezer=>[...document.querySelectorAll(kiezer)].map(deel=>[deel.innerText,...[deel,...deel.querySelectorAll('*')].flatMap(el=>['aria-label','title','placeholder','alt'].map(naam=>el.getAttribute(naam)||''))].filter(Boolean).join('\n')).join('\n'),kiezer);
 expect(tekst.trim().length,`${kiezer} heeft tekst`).toBeGreaterThan(3);
 let rest=tekst;for(const stuk of blijft)rest=rest.replaceAll(stuk,' ');
 const m=rest.match(NEDERLANDS);
 expect(m?`"${m[0]}" in: ${rest.slice(Math.max(0,m.index-70),m.index+70).replace(/\s+/g,' ')}`:null,`Nederlandse rest in ${kiezer}`).toBeNull();
}

test.beforeAll(async()=>{
 nl=await account('Noor');en=await account('Emma');leeg=await account('Lars');poort=await account('Piet');
 await vul(nl);await vul(en);await kompas(leeg);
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
 for(const actor of [nl,en,leeg,poort])if(actor)for(const tabel of ['workout_logs','programs','nutrition_logs','daily_logs','targets','kompas_access'])await admin.from(tabel).delete().eq('user_id',actor.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Nederlands, ook in een Engelstalige browser: de Kompas-pagina en de drie panelen staan er zoals voorheen, en het woordenboek wordt niet opgehaald',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await page.route('**/api/v2/ai/kompas-section',route=>route.fulfill({json:{ok:true,data:ADVIES}}));
 await login(page,nl);await page.goto(`${origin}/app/kompas.html`);
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 await expect(page).toHaveTitle('Schema bouwen · MDK');await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('main .terug')).toHaveText('Training');await expect(page.locator('main .terug')).toHaveAttribute('href','/app/programma.html');await expect(page.locator('main h1')).toHaveText('Schema bouwen');
 await expect(page.locator('.kompas-card')).toHaveCount(3);
 await expect(page.locator('#kompas .section-heading')).toHaveText('Mijn schema’s3 schema’s');
 const kaart=page.locator('.kompas-card',{hasText:'Mijn eerste schema'});
 await expect(kaart.locator('small')).toHaveText('2 trainingen, 3 oefeningen · Sterker worden');
 await expect(kaart.locator('.kompas-actions > *')).toHaveText(['Uitvoeren','Bewerken','Offline halen']);
 await expect(page.locator('.kompas-card .status-pill')).toHaveText(['Concept','Gepauzeerd']);
 await expect(page.locator('.kompas-card strong').first()).toHaveText('Naamloos schema');
 await expect(page.locator('.kompas-new > *')).toHaveText(['Nieuw schema maken','Jouw MDK’tje']);
 await expect(page.locator('#exercise-library')).toHaveAttribute('aria-label','Oefenbibliotheek');
 // De controle op Nederlandse resten waarmee de Engelse tests hieronder werken, slaat op deze pagina wel aan.
 await expect(geenNederlands(page,'main')).rejects.toThrow(/Nederlandse rest in main/);
 // De intake en de bouwer.
 await page.locator('#new-program').click();
 await expect(page.locator('#intake-form label').first()).toContainText('Trainingsdagen per week');
 await expect(page.locator('[name="experience"] option')).toHaveText(['Kies je ervaring','Beginner (minder dan 1 jaar)','Gemiddeld (1 tot 3 jaar)','Gevorderd (3 jaar of meer)']);
 await expect(page.locator('.kompas-equipment label')).toHaveText(['Volledige gym','Barbell en rek','Dumbbells','Kettlebell','Machines','Weerstandsbanden','Alleen lichaamsgewicht']);
 await expect(page.locator('.kompas-form-actions button')).toHaveText(['Laat Kompas een voorstel maken','Zelf bouwen']);
 await page.locator('[name="experience"]').selectOption('beginner');await page.locator('input[name="equipment"][value="dumbbells"]').check();await page.locator('#intake-manual').click();
 const {stand,bewaar,titel,terug,erbij}=bouwer(page);
 await expect(titel).toHaveText('Nieuw schema');await expect(page.locator('[data-training] strong')).toHaveText(['Dag 1','Dag 2','Dag 3']);
 await expect(stand).toHaveText('Nog niet bewaard');await expect(bewaar).toHaveText('Bewaren');
 await page.locator('[data-training="0"]').click();await expect(titel).toHaveText('Dag 1');await erbij.click();
 await expect(page.locator('#exercise-library .builder-dialog-head')).toContainText('Oefening toevoegen');
 await expect(page.locator('#library-muscle option').first()).toHaveText('Alle');await expect(page.locator('#library-muscle option').nth(1)).toHaveText('armen');
 // Sinds de grote oefenlijst (27/11/2026) vindt "chest" ook in het Nederlands de groep borst: minstens zoveel als "borst" zelf.
 const aantalVoor=async vraag=>{await page.locator('#library-search').fill(vraag);const hulp=page.locator('#library-results .builder-help');await expect(hulp).toHaveText(/^\d+ oefeningen$/);return Number((await hulp.innerText()).split(' ')[0]);};
 const borst=await aantalVoor('borst');expect(borst).toBeGreaterThan(100);
 expect(await aantalVoor('chest')).toBeGreaterThanOrEqual(borst);
 // Er staan er hoogstens 40 in beeld, hoeveel er ook passen.
 await expect(page.locator('#library-results .builder-library-item')).toHaveCount(40);
 await page.locator('#library-search').fill('bench press');await expect(page.locator('[data-library-id="ex_001"] small')).toHaveText('borst, barbell + bench');
 await page.locator('#close-library').click();
 await terug.click();await expect(titel).toHaveText('Nieuw schema');
 // Aan dit nieuwe schema is nog niets gewijzigd: het mag weg zonder vraag. Na een wijziging komt ze wel.
 const vraag=page.locator('dialog.stop-vraag');await expect(page.locator('main')).not.toHaveAttribute('data-vraagt',/.*/);
 await terug.click();await expect(page.locator('.kompas-card')).toHaveCount(3);await expect(vraag).toHaveCount(0);
 await kaart.locator('[data-edit]').click();await page.locator('[data-extra="0"]').click();await page.locator('#bouw-program_name').fill('Mijn tweede schema');await page.locator('dialog.bouw-blad').getByRole('button',{name:'Klaar',exact:true}).click();
 await terug.click();await expect(vraag.locator('h2')).toHaveText('Stoppen zonder te bewaren?');await expect(vraag.locator('p')).toHaveText('Wat je aan dit schema wijzigde, gaat verloren.');
 await expect(vraag.getByRole('button')).toHaveText(['Niet bewaren','Verder bouwen']);await vraag.getByRole('button',{name:'Niet bewaren',exact:true}).click();
 await expect(page.locator('.kompas-card')).toHaveCount(3);await expect(kaart.locator('strong')).toHaveText('Mijn eerste schema');
 // De drie panelen. Sinds 22/12/2026 staan ze op Progressie; op Voeding blijft één rij ernaartoe, met het AI-advies en
 // Jouw MDK'tje (nr. 26).
 await page.goto(`${origin}/app/voeding.html`,{waitUntil:'networkidle'});
 const opVoeding=page.locator('#kompas-datapaneel');
 await expect(opVoeding.locator('.kompas-rij')).toHaveText('Mijn voeding-data›');await expect(opVoeding.locator('.mdk-dp-actions > *')).toHaveText(['AI-advies','Jouw MDK’tje']);
 await page.locator('[data-advice="voeding"]').click();
 await expect(opVoeding.locator('.mdk-dp-advies')).toContainText('AI-advies van vandaag op basis van je eigen logs');await expect(opVoeding.locator('.mdk-dp-advies h4')).toHaveText(['Wat opvalt','Wat je kan doen']);
 await expect(page.locator('[data-advice="voeding"]')).toHaveText('↻ AI-advies');
 await page.waitForLoadState('networkidle');
 await page.goto(`${origin}/app/progressie.html?deel=voeding`,{waitUntil:'networkidle'});
 const voeding=page.locator('[data-panel="voeding"]');
 await expect(voeding.locator('[data-panel-title]')).toHaveText('Mijn voeding-data');
 await expect(voeding.locator('.mdk-dp-body .mdk-dp-card').first().locator('.mdk-dp-row .lbl')).toHaveText(['Calorieën','Eiwit','Koolhydraten','Vet','Vezels']);
 await expect(voeding.locator('.mdk-dp-group span:first-child')).toHaveText(['Ontbijt','Diner','Snack']);
 // Het dagboek heeft er geen kaart: een kleine rij onder de kaarten brengt een lid naar zijn cijfers per dag.
 await page.goto(`${origin}/app/progressie.html`,{waitUntil:'networkidle'});
 await page.locator('.prog-klein-rij',{hasText:'Mijn dagboek-data'}).click();
 const dagboek=page.locator('[data-panel="dagboek"]');
 await expect(dagboek.locator('[data-panel-title]')).toHaveText('Mijn dagboek-data');await expect(dagboek.locator('.mdk-dp-actions > *')).toHaveText(['AI-advies','Jouw MDK’tje']);
 await expect(dagboek.locator('.mdk-dp-row')).toHaveText(['Gewicht80 kg','Slaap6 u','Slaapscore78','Stappen9.000','GevoelMoe','Stemming6 op 10','Stress5 op 10','TrainingJa, krachttraining','NotitiesSlecht geslapen door stress']);
 // Gisteren vulde Noor enkel haar water in: dat hoort niet bij deze cijfers.
 await dagboek.locator('[data-day]').selectOption(dagen(-1));
 await expect(dagboek.locator('.mdk-dp-body .mdk-dp-card')).toHaveText('Van deze dag staat hier niets. Wat je invulde, vind je in je dagboek.');
 await page.waitForLoadState('networkidle');
 await page.goto(`${origin}/app/daglog.html`,{waitUntil:'networkidle'});
 // Het Dagboek heeft voor een Kompas-lid één rij met het advies; de cijfers (Mijn dagboek-data) staan op Progressie.
 await expect(page.locator('.mdk-dp')).toHaveCount(0);await expect(page.locator('[data-advice="dagboek"] .dk-rij-naam')).toHaveText('Advies op je dagboekVan de laatste 14 dagen');
 await expect(page.locator('#rijen .dk-rij-naam b').first()).toHaveText('Slaap');
 await page.goto(`${origin}/app/programma.html`,{waitUntil:'networkidle'});
 // Sinds 22/12/2026 staan de cijfers op Progressie; op Training blijft één rij die ernaartoe gaat (nr. 26).
 await expect(page.locator('.training-kompas .training-rij .naam')).toHaveText(['Mijn training-data','Schema bouwen']);
 await page.goto(`${origin}/app/progressie.html?deel=training`,{waitUntil:'networkidle'});
 const training=page.locator('[data-panel="training"]');
 await expect(training.locator('[data-panel-title]')).toHaveText('Mijn training-data');
 await expect(training.locator('.mdk-dp-toggle button')).toHaveText(['Beste set','Totaal volume']);
 await expect.poll(()=>menu(page)).toEqual(['Vandaag','Training','Voeding','Progressie','Meer']);
 // Wie Nederlands gebruikt, haalt geen woordenboek op en bewaart geen keuze.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(await page.evaluate(()=>localStorage.getItem('mdk2-taal'))).toBeNull();
 expect(fouten).toEqual([]);
});

test('Engels: de pagina Schema bouwen, van de lijst over de intake en de oefenbibliotheek tot het bewaren; namen, wat de klant typt en het voorstel van de AI blijven staan',async({page})=>{
 test.setTimeout(150000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const dialogen=[];page.on('dialog',async dialoog=>{dialogen.push(dialoog.message());await dialoog.accept();});
 await login(page,en,'en');await page.goto(`${origin}/app/kompas.html`);
 await expect(page).toHaveTitle('Build a programme · MDK');await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main .terug')).toHaveText('Training');await expect(page.locator('main h1')).toHaveText('Build a programme');
 await expect.poll(()=>menu(page)).toEqual(['Today','Training','Nutrition','Progress','More']);
 // --- De lijst: de vaste tekst is Engels, de naam van een schema niet ---
 await expect(page.locator('.kompas-card')).toHaveCount(3);
 await expect(page.locator('#kompas .section-heading')).toHaveText('My programmes3 programmes');
 const kaart=page.locator('.kompas-card',{hasText:'Mijn eerste schema'});
 await expect(kaart.locator('strong')).toHaveText('Mijn eerste schema');
 await expect(kaart.locator('small')).toHaveText('2 workouts, 3 exercises · Getting stronger');
 await expect(kaart.locator('.kompas-actions > *')).toHaveText(['Start','Edit','Take offline']);
 await expect(page.locator('.kompas-card',{hasText:'Tweede schema'}).locator('.kompas-actions > *')).toHaveText(['Start','Edit','Activate']);
 await expect(page.locator('.kompas-card .status-pill')).toHaveText(['Draft','Paused']);
 await expect(page.locator('.kompas-card strong').first()).toHaveText('Untitled programme');
 await expect(page.locator('.kompas-new > *')).toHaveText(['Create a new programme','Your MDK’tje']);
 await expect(page.locator('.kompas-new a')).toHaveAttribute('href','/app/vraag.html');
 await expect(page.locator('#exercise-library')).toHaveAttribute('aria-label','Exercise library');
 const NAMEN=['Mijn eerste schema','Tweede schema','Kompas'];
 await geenNederlands(page,'body > header, main, body > nav',NAMEN);
 await knoppenEnInvoer(page,'main');
 await beeld(page,'taal-kompas-lijst-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'main');await beeld(page,'taal-kompas-lijst-en-320',{fullPage:true});});
 // Offline halen en weer activeren: de meldingen.
 await kaart.locator('[data-toggle-status]').click();
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Programme taken offline. You can activate it again at any time.');
 await expect(kaart.locator('.status-pill')).toHaveText('Paused');await expect(kaart.locator('[data-toggle-status]')).toHaveText('Activate');
 await kaart.locator('[data-toggle-status]').click();
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Programme is active again.');await expect(kaart.locator('.status-pill')).toHaveCount(0);
 // --- De intake ---
 await page.locator('#new-program').click();
 await expect(page.locator('#kompas h1')).toHaveText('New programme');await expect(page.locator('#back-list')).toHaveText('‹My programmes');
 await expect(page.locator('#intake-form .kompas-two label').first()).toContainText('Training days per week');
 await expect(page.locator('[name="experience"] option')).toHaveText(['Choose your experience','Beginner (less than 1 year)','Intermediate (1 to 3 years)','Advanced (3 years or more)']);
 expect(await page.locator('[name="experience"] option').evaluateAll(xs=>xs.map(x=>x.value))).toEqual(['','beginner','gemiddeld','gevorderd']);
 await expect(page.locator('#intake-form legend')).toHaveText('Equipment');
 await expect(page.locator('.kompas-equipment label')).toHaveText(['Full gym','Barbell and rack','Dumbbells','Kettlebell','Machines','Resistance bands','Bodyweight only']);
 await expect(page.locator('.kompas-beperkingen summary')).toHaveText('Limitations or injuries (optional)');
 await expect(page.locator('[name="limitations"]')).toHaveAttribute('placeholder','For example: sensitive lower back, no jumping');
 await expect(page.locator('.kompas-form-actions button')).toHaveText(['Let Kompas make a proposal','Build it yourself']);
 await page.locator('[name="experience"]').selectOption('beginner');await page.locator('[name="days_per_week"]').selectOption('2');
 await page.locator('#intake-manual').click();
 await expect(page.locator('#intake-status')).toHaveText('Choose at least one type of equipment.');await expect(page.locator('#intake-status')).toHaveAttribute('data-error','true');
 await page.locator('.kompas-beperkingen').evaluate(blok=>{blok.open=true;});await page.locator('[name="limitations"]').fill('gevoelige knie');
 await geenNederlands(page,'main',['gevoelige knie','Kompas']);
 await knoppenEnInvoer(page,'main');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'main');await beeld(page,'taal-kompas-intake-en-320',{fullPage:true});});
 await page.locator('input[name="equipment"][value="dumbbells"]').check();await page.locator('input[name="equipment"][value="lichaamsgewicht"]').check();
 await page.locator('#intake-manual').click();
 // --- De bouwer op gsm: eerst de trainingen ---
 const {balk,stand,bewaar,blad,titel,terug,erbij}=bouwer(page),klaar=()=>blad.getByRole('button',{name:'Done',exact:true}).click();
 await expect(titel).toHaveText('New programme');await expect(terug).toHaveText('‹My programmes');await expect(terug).toHaveAttribute('aria-label','Back to My programmes');
 // Een nieuwe training heet vooraf "Day 1": tekst van de klant, die hij aanpast en zo bewaart.
 await expect(page.locator('[data-training] strong')).toHaveText(['Day 1','Day 2']);await expect(page.locator('[data-training] small')).toHaveText(['No exercises yet','No exercises yet']);
 await expect(erbij).toHaveText('+Add workout');await expect(page.locator('[data-doe="volgorde"]')).toHaveText('Order');await expect(page.locator('[data-extra="0"]')).toHaveText('Change name›');
 await expect(stand).toHaveText('Not saved yet');await expect(bewaar).toHaveText('Save');
 await geenNederlands(page,'main, .bouw-balk');await knoppenEnInvoer(page,'main, .bouw-balk');
 // Bewaren zonder naam opent het vakje dat ontbreekt; daarna de training zonder oefening.
 await bewaar.click();await expect(blad).toBeVisible();await expect(blad.locator('h2')).toHaveText('Change name');await expect(blad.locator('label')).toHaveText('Name');await expect(blad.locator('#bouw-program_name-fout')).toHaveText('Enter a name for this programme.');
 await blad.locator('#bouw-program_name').fill('Eigen bouw');await klaar();await expect(titel).toHaveText('Eigen bouw');
 await bewaar.click();await expect(titel).toHaveText('Day 1');await expect(stand).toHaveText('Add an exercise to “Day 1”.');await expect(stand).toHaveAttribute('data-error','');
 await expect(page.locator('.bouw-leeg')).toHaveText('No exercises in this workout yet.');await expect(erbij).toHaveText('+Add exercise');
 expect(check(await admin.from('programs').select('id').eq('user_id',en.user.id))).toHaveLength(5);
 // --- De oefenbibliotheek ---
 await erbij.click();
 const bibliotheek=page.locator('#exercise-library');await expect(bibliotheek).toBeVisible();
 await expect(bibliotheek.locator('.builder-dialog-head h2')).toHaveText('Add exercise');
 await expect(bibliotheek.locator('#close-library')).toHaveAttribute('aria-label','Close library');
 expect(await bibliotheek.locator('.builder-library-filters label').evaluateAll(xs=>xs.map(x=>x.firstChild.textContent))).toEqual(['Search','Muscle group','Equipment']);
 await expect(bibliotheek.locator('#library-search')).toHaveAttribute('placeholder','Name, muscle or equipment');
 // De spiergroepen staan er in het Engels (op alfabet); hun waarde blijft de Nederlandse sleutel waarmee gefilterd wordt.
 const spieren=await bibliotheek.locator('#library-muscle option').evaluateAll(xs=>xs.map(x=>[x.value,x.textContent]));
 expect(spieren[0]).toEqual(['','All']);
 expect(spieren).toEqual(expect.arrayContaining([['armen','arms'],['rug','back'],['kuiten','calves'],['cardio','cardio'],['borst','chest'],['core','core'],['billen','glutes'],['benen','legs'],['mobiliteit','mobility'],['nek','neck'],['schouders','shoulders']]));
 expect(spieren.slice(1).map(([,naam])=>naam)).toEqual(spieren.slice(1).map(([,naam])=>naam).sort((a,b)=>a.localeCompare(b)));
 await expect(bibliotheek.locator('#library-equipment option').first()).toHaveText('All');
 // Zonder zoekvraag de hele lijst: ruim 5.000 oefeningen sinds 27/11/2026.
 await expect(bibliotheek.locator('#library-results .builder-help')).toHaveText(/^\d{4} exercises$/);
 await geenNederlands(page,'#exercise-library .builder-dialog-head, #exercise-library .builder-library-filters label:nth-child(-n+2), #library-results > p');
 await page.locator('#library-muscle').selectOption('nek');
 await expect(bibliotheek.locator('#library-results .builder-help')).toHaveText(/^\d+ exercises$/);
 // Het materiaal komt uit de oefenlijst en blijft zoals het daar staat.
 await expect(bibliotheek.locator('[data-library-id="ex_572"] small')).toHaveText('neck, bodyweight');await expect(bibliotheek.locator('[data-library-id="ex_636"] small')).toHaveText('neck, overig');
 await page.locator('#library-muscle').selectOption('');
 await page.locator('#library-search').fill('zzzzqq');
 await expect(bibliotheek.locator('#library-results')).toHaveText('0 exercisesNo matching exercises.');
 // Zoeken op de Engelse naam van een spiergroep vindt de oefeningen van die groep (enkele honderden).
 await page.locator('#library-search').fill('chest');
 await expect(bibliotheek.locator('#library-results .builder-help')).toHaveText(/^\d{3} exercises$/);
 await page.locator('#library-search').fill('bench press');
 await expect(bibliotheek.locator('[data-library-id="ex_001"] strong')).toHaveText('Bench Press (Barbell)');await expect(bibliotheek.locator('[data-library-id="ex_001"] small')).toHaveText('chest, barbell + bench');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'#exercise-library');await beeld(page,'taal-kompas-bibliotheek-en-320');});
 await bibliotheek.locator('[data-library-id="ex_001"]').click();
 // Het blad van de oefening: de vakjes, de melding als er iets ontbreekt, en de regel in de lijst.
 await expect(blad.locator('h2')).toHaveText('Bench Press (Barbell)');await expect(blad.locator('label')).toHaveText(['Sets','Reps','Kg','How hard','Note']);
 await expect(blad.getByRole('button')).toHaveText(['Close','Done','Swap exercise','Remove']);
 await blad.locator('#bouw-reps_target').fill('  ');await klaar();await expect(blad.locator('#bouw-reps_target-fout')).toHaveText('Enter the reps, for example 8 to 12.');
 await geenNederlands(page,'dialog.bouw-blad');await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'dialog.bouw-blad');await beeld(page,'taal-kompas-oefening-en-320');});
 await blad.locator('#bouw-reps_target').fill('6-8');await klaar();await expect(blad).toBeHidden();
 await expect(page.locator('[data-oefening] strong')).toHaveText(['Bench Press (Barbell)']);await expect(page.locator('[data-oefening] small')).toHaveText(['3 sets of 6 to 8']);
 await expect(page.locator('[data-extra="0"]')).toHaveText('Name and focus›');await page.locator('[data-extra="0"]').click();await expect(blad.locator('label')).toHaveText(['Name','Focus (optional)']);
 await blad.locator('#bouw-workout_focus').fill('Bovenlichaam, rustig tempo');await klaar();await expect(page.locator('.bouw-onder')).toHaveText('Bovenlichaam, rustig tempo');
 await geenNederlands(page,'main, .bouw-balk',['Eigen bouw','Bovenlichaam, rustig tempo']);
 await knoppenEnInvoer(page,'main');
 await beeld(page,'taal-kompas-bouwer-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'main');await beeld(page,'taal-kompas-bouwer-en-320',{fullPage:true});});
 // De tweede training gaat weg zonder vraag; zes seconden lang staat "Undo" ernaast.
 await terug.click();await page.locator('[data-training="1"]').click();await page.locator('[data-extra]').last().click();await expect(page.locator('[data-training]')).toHaveCount(1);
 await expect(balk.locator('.bouw-weg')).toContainText('Day 2 removed');await expect(balk.locator('[data-balk="terugzetten"]')).toHaveText('Undo');expect(dialogen).toEqual([]);
 await bewaar.click();
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Your programme is saved.');
 await expect(page.locator('.kompas-card')).toHaveCount(4);
 await expect(page.locator('.kompas-card',{hasText:'Eigen bouw'}).locator('small')).toHaveText('1 workout, 1 exercise');
 // Wat bewaard wordt: de keuzes van de intake met hun vaste sleutel, de namen zoals de klant ze zag en typte.
 const bewaard=check(await admin.from('programs').select('data').eq('user_id',en.user.id)).map(rij=>rij.data).find(data=>data.program_name==='Eigen bouw');
 expect(bewaard.status).toBe('actief');expect(bewaard.source).toBe('kompas');
 expect(bewaard.intake).toEqual({goal:'',experience:'beginner',days_per_week:2,equipment:['dumbbells','lichaamsgewicht'],limitations:'gevoelige knie',notes:''});
 expect(bewaard.workouts.map(w=>[w.workout_name,w.workout_focus,w.exercises.map(x=>[x.exercise_id,x.exercise_name,x.reps_target,x.spiergroep])])).toEqual([['Day 1','Bovenlichaam, rustig tempo',[['ex_001','Bench Press (Barbell)','6–8','borst']]]]);
 // --- Bewerken: een nieuwe versie ---
 await page.locator('.kompas-card',{hasText:'Mijn eerste schema'}).locator('[data-edit]').click();
 await expect(titel).toHaveText('Mijn eerste schema');await expect(stand).toHaveText('Everything is saved');await expect(bewaar).toBeDisabled();
 await expect(page.locator('[data-training] strong')).toHaveText(['Dag 1','Dag 2']);
 // De notitie en de naam blijven zoals ze zijn; de regel eronder staat in het Engels.
 await page.locator('[data-training="0"]').click();await expect(page.locator('[data-oefening="0"] small')).toHaveText(/^3 sets of 8 to 12/);
 await page.locator('[data-oefening="0"]').click();await expect(blad.locator('#bouw-notes')).toHaveValue('Schouderbladen naar achter.');await blad.locator('#bouw-sets').fill('4');await klaar();
 // Van een training terug naar het schema vraagt de app niets; van het schema naar de lijst wel.
 const main=page.locator('main'),vraag=page.locator('dialog.stop-vraag');
 await expect(stand).toHaveText('Not saved yet');await expect(main).not.toHaveAttribute('data-vraagt',/.*/);await terug.click();await expect(main).toHaveAttribute('data-vraagt','');await terug.click();
 await expect(vraag.locator('h2')).toHaveText('Stop without saving?');await expect(vraag.locator('p')).toHaveText('What you changed in this programme will be lost.');await expect(vraag.getByRole('button')).toHaveText(['Do not save','Keep building']);
 await geenNederlands(page,'dialog.stop-vraag');await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'dialog.stop-vraag');await beeld(page,'taal-kompas-stoppen-en-320');});
 await vraag.getByRole('button',{name:'Do not save',exact:true}).click();await expect(page.locator('.kompas-card')).toHaveCount(4);await expect(main).not.toHaveAttribute('data-vraagt',/.*/);
 expect(dialogen).toEqual([]);
 // --- Het voorstel van de AI: de vaste tekst rond het voorstel is Engels, het voorstel zelf blijft wat de AI stuurde ---
 let aiStand='traag';
 await page.route('**/api/v2/ai/kompas-program',async route=>{
  if(aiStand==='fout')return route.fulfill({status:503,json:{ok:false,error:{code:'AI_ERROR',message:AI_FOUT,retryable:true}}});
  await new Promise(r=>setTimeout(r,1200));const body=route.request().postDataJSON();
  return route.fulfill({json:{ok:true,data:{...VOORSTEL,program_id:randomUUID(),status:'concept',source:'kompas',intake:body.intake,workouts:VOORSTEL.workouts.map(w=>({...w,workout_id:randomUUID(),rpe_range:'',exercises:w.exercises.map(x=>({...x,exercise_name:'Bench Press (Barbell)',weight_target_kg:null}))}))}}});
 });
 await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('gemiddeld');await page.locator('input[name="equipment"]').evaluateAll(xs=>xs.forEach(x=>{x.checked=x.value==='gym';}));
 await page.locator('#intake-ai').click();
 await expect(page.locator('#intake-status')).toHaveText('Kompas is putting a programme together… this can take up to a minute.');
 await expect(page.locator('.bouw-onder')).toHaveText('Proposal from Kompas');
 await expect(page.locator('#mdk-toasts .toast').last()).toHaveText('Your proposal is ready. Check it and save it.');
 await expect(titel).toHaveText('Kompas start');await expect(page.locator('[data-training] strong')).toHaveText(['Dag A']);await expect(stand).toHaveText('Not saved yet');
 await geenNederlands(page,'main, .bouw-balk',['Kompas start','Dag A','Boven','Kompas']);
 await terug.click();await vraag.getByRole('button',{name:'Do not save',exact:true}).click();await expect(page.locator('#new-program')).toBeVisible();
 // Een melding van de server krijgt sinds fase 4 haar vertaling uit en-fouten.js.
 aiStand='fout';await page.locator('#new-program').click();await page.locator('[name="experience"]').selectOption('gevorderd');await page.locator('#intake-ai').click();
 await expect(page.locator('#intake-status')).toHaveText(AI_FOUT_EN);await expect(page.locator('#intake-status')).toHaveAttribute('data-error','true');
 expect(opgevraagd).toContain('/assets/i18n/en-kompas.js');
 expect(fouten).toEqual([]);
});

test('Engels: Voeding met het AI-advies en de eigen doelen, "My nutrition data" op Progressie en het advies op het Dagboek; het advies zelf, namen en notities blijven staan',async({page})=>{
 test.setTimeout(150000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 let antwoord='traag';const aanvragen=[];
 await page.route('**/api/v2/ai/kompas-section',async route=>{
  aanvragen.push(route.request().postDataJSON());
  if(antwoord==='fout')return route.fulfill({status:503,json:{ok:false,error:{code:'AI_ERROR',message:AI_FOUT,retryable:true}}});
  if(antwoord==='traag')await new Promise(r=>setTimeout(r,1200));
  return route.fulfill({json:{ok:true,data:antwoord==='leeg'?{opvalt:[],acties:[],aanmoediging:''}:ADVIES}});
 });
 await login(page,en,'en');
 // --- Voeding: één rij naar My nutrition data, het AI-advies en Jouw MDK'tje (nr. 26, 22/12/2026) ---
 await page.goto(`${origin}/app/voeding.html`,{waitUntil:'networkidle'});
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 const opVoeding=page.locator('#kompas-datapaneel');
 await expect(opVoeding.locator('.kompas-rij')).toHaveText('My nutrition data›');await expect(opVoeding.locator('.kompas-rij')).toHaveAttribute('href','/app/progressie.html?deel=voeding&van=voeding');
 await expect(opVoeding.locator('.mdk-dp-actions > *')).toHaveText(['AI advice','Your MDK’tje']);
 await expect(page.locator('[data-advice="voeding"]')).toHaveAttribute('title','Your nutrition from the last 7 days compared with your targets.');
 await expect(opVoeding.locator('.mdk-dp-vraag')).toHaveAttribute('href','/app/vraag.html');
 await geenNederlands(page,'#kompas-datapaneel');
 await knoppenEnInvoer(page,'#kompas-datapaneel');
 // Het AI-advies: de knop, de kop en de tussentitels zijn Engels; wat de AI schreef blijft staan.
 await page.locator('[data-advice="voeding"]').click();
 await expect(page.locator('[data-advice="voeding"]')).toHaveText('Thinking');await expect(page.locator('[data-advice="voeding"]')).toBeDisabled();
 const advies=opVoeding.locator('.mdk-dp-advies');
 await expect(advies.locator('.mdk-dp-sub')).toHaveText('AI advice from today based on your own logs');
 await expect(advies.locator('h4')).toHaveText(['What stands out','What you can do']);
 await expect(advies.locator('li')).toHaveText([...ADVIES.opvalt,...ADVIES.acties]);await expect(advies.locator('.aanm')).toHaveText(ADVIES.aanmoediging);
 await expect(advies.locator('.mdk-dp-advies-x')).toHaveAttribute('aria-label','Remove advice');
 await expect(page.locator('[data-advice="voeding"]')).toHaveText('↻ AI advice');
 expect(aanvragen).toHaveLength(1);expect(Object.keys(aanvragen[0]).sort()).toEqual(['request_id','section','taal']);expect(aanvragen[0].taal).toBe('en');
 await geenNederlands(page,'#kompas-datapaneel',[...ADVIES.opvalt,...ADVIES.acties,ADVIES.aanmoediging]);
 await knoppenEnInvoer(page,'#kompas-datapaneel');
 await beeld(page,'taal-kompas-voeding-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'#kompas-datapaneel');await opVoeding.scrollIntoViewIfNeeded();await beeld(page,'taal-kompas-voeding-en-320');});
 // Het advies staat er na herladen nog, met dezelfde Engelse kop.
 await page.reload({waitUntil:'networkidle'});
 await expect(advies.locator('h4')).toHaveText(['What stands out','What you can do']);await expect(page.locator('[data-advice="voeding"]')).toHaveText('↻ AI advice');
 await advies.locator('.mdk-dp-advies-x').click();await expect(advies).toBeHidden();
 // De eigen doelen: de melding bij een ongeldig doel is Engels (het venster zelf is van fase 2).
 await page.locator('#doelen-boven').click();await expect(page.locator('#modal-doelen')).toHaveClass(/actief/);
 // De kop is één titel, zonder regel erboven (nr. 11).
 await expect(page.locator('#modal-doelen .blad-titel')).toHaveText('Edit nutrition targets');await expect(page.locator('#modal-doelen .kicker')).toHaveCount(0);
 for(const veld of ['target_kcal','target_eiwit_g','target_kh_g','target_vet_g','target_vezels_g'])await page.locator(`[name="${veld}"]`).fill('');
 await page.locator('#kompas-targets-save').click();
 await expect(page.locator('#kompas-targets-status')).toHaveText('Enter at least one nutrition target.');await expect(page.locator('#kompas-targets-status')).toHaveAttribute('data-error','true');
 await page.locator('[name="target_kcal"]').fill('2000.5');await page.locator('#kompas-targets-save').click();
 await expect(page.locator('#kompas-targets-status')).toHaveText('Energy (kcal per day): choose a number between 0 and 15000 without decimals.');
 await page.locator('[name="target_kcal"]').fill('2000');await page.locator('[name="target_eiwit_g"]').fill('1501');await page.locator('#kompas-targets-save').click();
 await expect(page.locator('#kompas-targets-status')).toHaveText('Protein (g per day): choose a number between 0 and 1500.');
 await smal(page,async()=>{await noOverflow(page);});
 await page.locator('[name="target_eiwit_g"]').fill('150');await page.locator('#kompas-targets-save').click();
 await expect(page.locator('#modal-doelen')).not.toHaveClass(/actief/);
 await expect(page.locator('#kcal-doel')).toHaveText('2,000');
 expect(check(await admin.from('targets').select('data').eq('user_id',en.user.id).order('valid_from',{ascending:false}).limit(1))[0].data).toMatchObject({target_kcal:2000,target_eiwit_g:150,authored_by:'client'});
 await page.waitForLoadState('networkidle');
 // --- Progressie: My nutrition data, met de zopas bewaarde doelen (calorieën en eiwit, de rest leeg) ---
 await page.goto(`${origin}/app/progressie.html?deel=voeding`,{waitUntil:'networkidle'});
 const voeding=page.locator('[data-panel="voeding"]'),PANEEL='[data-panel="voeding"]',ETEN=['Havermout','Kip met rijst','Kip wrap (Medium)','Pizza'];
 await expect(voeding).toHaveAttribute('aria-label','My nutrition data');await expect(voeding.locator('[data-panel-title]')).toHaveText('My nutrition data');
 await expect(voeding.locator('.mdk-dp-dag span')).toHaveText('Day');await expect(voeding.locator('[data-day]')).toHaveAttribute('aria-label','Choose a day');
 await expect(voeding.locator('[data-day] option')).toHaveText(['Today','Yesterday']);
 const totaal=voeding.locator('.mdk-dp-body .mdk-dp-card').first(),maaltijden=voeding.locator('.mdk-dp-body .mdk-dp-card').nth(1);
 await expect(totaal.locator('.mdk-dp-sub')).toHaveText('Daily total and your goal');
 await expect(totaal.locator('.mdk-dp-row')).toHaveText(['Calories1,500 of 2,000 kcal500 kcal to go','Protein103.5 of 150 g46 g to go','Carbs185.5 g','Fat27.5 g','Fibre8 g']);
 await expect(maaltijden.locator('.mdk-dp-sub')).toHaveText('Per meal');
 await expect(maaltijden.locator('.mdk-dp-group')).toHaveText(['Breakfast300 kcal','Dinner700 kcal','Snack500 kcal']);
 // De naam van een voedingsmiddel blijft zoals de klant ze logde.
 await expect(maaltijden.locator('.mdk-dp-row .lbl')).toHaveText(['Havermout, 80 g','Kip met rijst, 400 g','Kip wrap (Medium)']);
 await expect(voeding.locator('.mdk-dp-regel')).toHaveText('Edit nutrition targets');
 await geenNederlands(page,PANEEL,ETEN);
 await knoppenEnInvoer(page,PANEEL);
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,PANEEL);});
 await voeding.locator('[data-day]').selectOption(dagen(-1));
 await expect(maaltijden.locator('.mdk-dp-group')).toHaveText(['Lunch2,600 kcal']);await expect(totaal.locator('.mdk-dp-row').first()).toHaveText('Calories2,600 of 2,000 kcal600 kcal above your goal');
 await page.waitForLoadState('networkidle');
 // --- Progressie: My journal data. De vaste keuze bij Training staat in het Nederlands in de databank en krijgt hier haar
 // vertaling; de notitie van de klant blijft zoals ze is. ---
 await page.goto(`${origin}/app/progressie.html?deel=dagboek`,{waitUntil:'networkidle'});
 const dagboek=page.locator('[data-panel="dagboek"]'),DAGBOEK='[data-panel="dagboek"]',NOTITIE='Slecht geslapen door stress';
 await expect(dagboek).toHaveAttribute('aria-label','My journal data');await expect(dagboek.locator('[data-panel-title]')).toHaveText('My journal data');
 await expect(dagboek.locator('[data-advice="dagboek"]')).toHaveAttribute('title','Sleep, energy, stress, weight and steps from the last 14 days.');
 await expect(dagboek.locator('[data-day] option')).toHaveText(['Today','Yesterday']);
 await expect(dagboek.locator('.mdk-dp-row')).toHaveText(['Weight80 kg','Sleep6 h','Sleep score78','Steps9,000','FeelingTired','Mood6 out of 10','Stress5 out of 10','TrainingYes, strength training',`Notes${NOTITIE}`]);
 await geenNederlands(page,DAGBOEK,[NOTITIE]);
 await knoppenEnInvoer(page,DAGBOEK);
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,DAGBOEK);await beeld(page,'taal-kompas-progressie-dagboek-en-320',{fullPage:true});});
 await dagboek.locator('[data-day]').selectOption(dagen(-1));
 await expect(dagboek.locator('.mdk-dp-body .mdk-dp-card')).toHaveText('There is nothing here from this day. What you entered is in your journal.');
 await page.waitForLoadState('networkidle');
 // --- Het Dagboek: het advies als één rij onder de kaart ---
 await page.goto(`${origin}/app/daglog.html`,{waitUntil:'networkidle'});
 const rijAdvies=page.locator('[data-advice="dagboek"]'),antwoordVak=page.locator('.kompas-section-answer[data-section="dagboek"]');
 await expect(page.locator('.mdk-dp')).toHaveCount(0);
 await expect(rijAdvies).toHaveAttribute('title','Sleep, energy, stress, weight and steps from the last 14 days.');
 await expect(rijAdvies.locator('.dk-rij-naam')).toHaveText('Advice on your journalFrom the last 14 days');
 // Wat de klant zelf schreef (de notitie) blijft staan zoals het is.
 await geenNederlands(page,'main',['Slecht geslapen door stress']);
 await knoppenEnInvoer(page,'main');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'main');await rijAdvies.scrollIntoViewIfNeeded();await beeld(page,'taal-kompas-dagboek-en-320');});
 antwoord='leeg';await rijAdvies.click();
 await expect(antwoordVak).toContainText('Not enough data for advice yet. Log for a few days and try again.');
 // De vaste keuzes blijven in het Nederlands bewaard, ook als het scherm Engels is.
 expect(check(await admin.from('daily_logs').select('data').eq('user_id',en.user.id).eq('log_date',today()))[0].data.training).toBe('Ja, krachttraining');
 expect(fouten).toEqual([]);
});

test('Engels: Training van een Kompas-lid met de rij naar zijn cijfers en het AI-advies, en "My training data" op Progressie',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 let antwoord='goed';
 await page.route('**/api/v2/ai/kompas-section',route=>antwoord==='fout'?route.fulfill({status:503,json:{ok:false,error:{code:'AI_ERROR',message:AI_FOUT,retryable:true}}}):route.fulfill({json:{ok:true,data:ADVIES}}));
 await login(page,en,'en');
 // --- Training: één programma staat er meteen; daaronder de rij naar de cijfers, de bouwer en het advies (nrs. 18 en 26). ---
 await page.goto(`${origin}/app/programma.html`,{waitUntil:'networkidle'});
 const deel=page.locator('.training-kompas');
 await expect(deel.locator('.training-rij .naam')).toHaveText(['My training data','Build a programme']);
 // Emma heeft een schema in concept.
 await expect(deel.locator('.training-rij .sub')).toHaveText('You have a programme in draft.');
 await expect(deel.locator('.training-rij').first()).toHaveAttribute('href','/app/progressie.html?deel=training&van=training');await expect(deel.locator('#kompas-schema-bouwen')).toHaveAttribute('href','/app/kompas.html');
 await expect(deel.locator('.mdk-dp-actions > *')).toHaveText(['AI advice','Your MDK’tje']);
 await deel.locator('[data-advice="training"]').click();
 await expect(deel.locator('.mdk-dp-advies h4')).toHaveText(['What stands out','What you can do']);await expect(deel.locator('[data-advice="training"]')).toHaveText('↻ AI advice');
 await geenNederlands(page,'.training-kompas',[...ADVIES.opvalt,...ADVIES.acties,ADVIES.aanmoediging]);
 await knoppenEnInvoer(page,'.training-kompas');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'.training-kompas');await beeld(page,'taal-kompas-training-en-320',{fullPage:true});});
 // --- Progressie: My training data ---
 await deel.locator('.training-rij').first().click();
 const training=page.locator('[data-panel="training"]');
 await expect(training).toHaveAttribute('aria-label','My training data');await expect(training.locator('[data-panel-title]')).toHaveText('My training data');
 await expect(page.locator('[data-advice="training"]')).toHaveAttribute('title','Your latest workouts: exercises, sets, weights and volume.');
 await expect(training.locator('.mdk-dp-kop')).toHaveText(['Total volume per workout','Per exercise','Own programme']);
 // De trainingen heten zoals ze gelogd zijn.
 await expect(training.locator('[data-workout]')).toHaveAttribute('aria-label','Choose a workout');await expect(training.locator('[data-workout] option')).toHaveText(['All workouts','Dag 2 Push','Benen']);
 await expect(training.locator('.prog-stap').first()).toHaveAttribute('aria-valuetext',/^1,160 kg, \d/);await expect(training.locator('.mdk-dp-body')).not.toContainText('last time');
 expect(await training.locator('.prog-stap').first().getAttribute('aria-label')).toMatch(/^Total volume per workout from .+ to yesterday$/);
 await expect(training.locator('[data-compare]')).toHaveAttribute('aria-label','Choose an exercise');
 await expect(training.locator('[data-compare] option')).toHaveText(['Bankdrukken','Dips','Back Squat','Leg Press']);
 await expect(training.locator('.mdk-dp-toggle')).toHaveAttribute('aria-label','View');await expect(training.locator('.mdk-dp-toggle button')).toHaveText(['Best set','Total volume']);
 await expect(training.locator('.mdk-dp-block').last().locator('.mdk-dp-note')).toHaveText('You have a programme that is not finished yet. Open it, finish it and activate it yourself.');
 await expect(training.locator('#kompas-schema-bouwen')).toHaveText('Finish your programme');await expect(training.locator('#kompas-schema-bouwen')).toHaveAttribute('href','/app/kompas.html');
 const TRAINING=['Dag 2 Push','Benen','Bankdrukken',...ADVIES.opvalt,...ADVIES.acties,ADVIES.aanmoediging];
 await geenNederlands(page,'[data-panel="training"]',TRAINING);
 await knoppenEnInvoer(page,'[data-panel="training"]');
 await beeld(page,'taal-kompas-workouts-en',{fullPage:true});
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'[data-panel="training"]');await training.locator('#kompas-schema-bouwen').scrollIntoViewIfNeeded();await beeld(page,'taal-kompas-workouts-en-320');});
 await training.locator('[data-workout]').selectOption({label:'Benen'});
 await expect(training.locator('.mdk-dp-note').first()).toHaveText('Only one workout here so far. After the next one you will see how it is going.');
 await training.locator('[data-metric="volume"]').click();
 await expect(training.locator('.mdk-dp-block .mdk-dp-sub').first()).toHaveText(/^last time [\d,]+ kg$/);
 expect(await training.locator('.mdk-dp-block .prog-stap').getAttribute('aria-label')).toMatch(/^Total volume of Bankdrukken, from .+ to yesterday$/);
 await training.locator('[data-compare]').selectOption('Back Squat');
 await expect(training.locator('.mdk-dp-block').first().locator('.mdk-dp-note')).toHaveText('You have only done this exercise once. After the next time you will see your line here.');
 // Een melding van de server krijgt sinds fase 4 haar vertaling uit en-fouten.js.
 antwoord='fout';await page.locator('[data-advice="training"]').click();
 await expect(training.locator('.mdk-dp-advies')).toHaveText(AI_FOUT_EN);await expect(page.locator('[data-advice="training"]')).toHaveText('↻ AI advice');
 expect(fouten).toEqual([]);
});

test('Engels zonder gegevens en zonder Kompas: de lege staten van de panelen en de pagina, en de poort',async({page,browser})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,leeg,'en');
 await page.goto(`${origin}/app/kompas.html`);
 await expect(page.locator('#kompas .section-heading')).toHaveText('My programmes0 programmes');
 await expect(page.locator('#kompas p.stil')).toHaveText('No programme of your own yet.');
 await geenNederlands(page,'main',['Kompas']);
 await page.goto(`${origin}/app/voeding.html`,{waitUntil:'networkidle'});
 await expect(page.locator('#kompas-datapaneel .kompas-rij')).toHaveText('My nutrition data›');
 await geenNederlands(page,'#kompas-datapaneel');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'#kompas-datapaneel');});
 // Op Progressie staat het paneel er ook zonder gegevens, onder de zin die zegt wat er komt.
 await page.goto(`${origin}/app/progressie.html?deel=voeding`,{waitUntil:'networkidle'});
 const voeding=page.locator('[data-panel="voeding"]');
 await expect(voeding.locator('[data-day] option')).toHaveText('no days yet');await expect(voeding.locator('[data-day]')).toBeDisabled();
 await expect(voeding.locator('.mdk-dp-body .mdk-dp-card').first().locator('.mdk-dp-row')).toHaveText(['Calories0 kcal','Protein0 g','Carbs0 g','Fat0 g','Fibre0 g']);
 await expect(voeding.locator('.mdk-dp-body .mdk-dp-card').nth(1)).toHaveText('Nothing logged for this day yet.');
 await geenNederlands(page,'[data-panel="voeding"]');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'[data-panel="voeding"]');});
 await page.goto(`${origin}/app/progressie.html?deel=dagboek`,{waitUntil:'networkidle'});
 const dagboek=page.locator('[data-panel="dagboek"]');
 await expect(dagboek.locator('.mdk-dp-body .mdk-dp-card')).toHaveText('This day is not in your journal yet.');await expect(dagboek.locator('[data-day]')).toBeDisabled();
 await geenNederlands(page,'[data-panel="dagboek"]');
 await page.waitForLoadState('networkidle');
 await page.goto(`${origin}/app/daglog.html`,{waitUntil:'networkidle'});
 await expect(page.locator('[data-advice="dagboek"]')).toBeVisible();
 await geenNederlands(page,'main');
 // Wie geen Kompas heeft, krijgt de poort in het Engels en nergens een paneel.
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const p=await ctx.newPage();
 try{
  await login(p,poort,'en');await p.goto(`${origin}/app/kompas.html`);
  await expect(p.locator('.kompas-gate p')).toHaveText(['Kompas is not active for your account yet.','Your coach can turn it on for you.','To your workouts']);
  await expect(p.locator('.kompas-gate a')).toHaveAttribute('href','/app/programma.html');
  await geenNederlands(p,'main',['Kompas']);
  await p.setViewportSize({width:320,height:720});await noOverflow(p);
  for(const route of ['/app/voeding.html','/app/programma.html','/app/daglog.html','/app/progressie.html?deel=voeding','/app/progressie.html?deel=training','/app/progressie.html?deel=dagboek']){await p.goto(origin+route,{waitUntil:'networkidle'});await expect(p.locator('.mdk-dp')).toHaveCount(0);await expect(p.locator('[data-advice]')).toHaveCount(0);}
 }finally{await ctx.close();}
 expect(fouten).toEqual([]);
});

test('Engels zonder gegevens: Training en "My training data" zeggen wat de volgende stap is',async({page})=>{
 test.setTimeout(60000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,leeg,'en');
 await page.goto(`${origin}/app/programma.html`,{waitUntil:'networkidle'});
 await expect(page.locator('.training-leeg')).toHaveText('You have no programme yet.');await expect(page.locator('#kompas-schema-bouwen')).toHaveText('Build a programme');
 await expect(page.locator('.training-kompas .training-rij .naam')).toHaveText(['My training data']);
 await geenNederlands(page,'main');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'main');});
 await page.locator('.training-kompas .training-rij').click();
 const training=page.locator('[data-panel="training"]');
 await expect(training.locator('.mdk-dp-body > .mdk-dp-card')).toHaveText('No workouts logged yet. Finish one and it will appear here.');
 // Zonder trainingen valt er niets te vergelijken: dan staat daar geen kaart.
 await expect(training.locator('.mdk-dp-kop')).toHaveText(['Own programme']);
 await expect(training.locator('#kompas-schema-bouwen')).toHaveText('Build a programme');
 await geenNederlands(page,'[data-panel="training"]');
 await smal(page,async()=>{await noOverflow(page);await knoppenEnInvoer(page,'[data-panel="training"]');});
 expect(fouten).toEqual([]);
});
