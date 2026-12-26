import {test,expect} from '@playwright/test';
import {KORTE_VRAAG} from '../../assets/ui/ai-keuze-eens.js';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createVraagHandler} from '../../lib/server/vraag-handler.mjs';
import {systeemprompt,GRENZEN_BEGELEIDING} from '../../lib/server/vraag-masterprompt.mjs';
import {GRENZEN_ACTIES} from '../../assets/features/client/mdktje-actie.js';
import {TAALOPDRACHT,TAALREGEL} from '../../lib/server/vraag-taal.mjs';

// Taalkeuze Nederlands/Engels, fase 3 (19/11/2026): Jouw MDK’tje, de chat. Via de echte serverroute en echte
// aanmelding; alleen DeepSeek zelf is nagebootst. In het Nederlands verandert er niets; na de keuze English staat
// de chat in het Engels, terwijl de vraag van de klant, de titel van een gesprek, het antwoord van het model, de
// reden op een voorstel en de namen van schema, workout en oefening blijven zoals ze zijn. De server zelf schrijft
// Nederlands: de vaste zinnen bij een voorstel en de meldingen van de route vertaalt de app.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],accounts=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,nl,en,begeleid,teller,deepseekVerzoeken=[],modus='feiten';
const opgevraagd=[];
const ANTWOORD='.vraag-bericht--assistant:not(.vraag-bericht--wacht)';
const EN_MENU=['Today','Training','Nutrition','Progress','More'],NL_MENU=['Vandaag','Training','Voeding','Progressie','Meer'];

// Het nagebootste model. Zoals het echte volgt het de taal van de vraag; bij een voorstel roept het een hulpmiddel aan.
async function nepDeepseek(url,opties){
 const body=JSON.parse(opties.body);deepseekVerzoeken.push({body});
 // De regel over de taal die de server onder een Engelse vraag zet, is voor het model: het herhaalt hem niet.
 const vraag=body.messages.at(-1).content.replace(`\n\n${TAALREGEL.en}`,'');
 const tekst=content=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]})});
 const hulp=(name,args,content=null)=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content,tool_calls:[{id:'call_1',type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]})});
 if(/outage|storing/.test(vraag))return {ok:false,status:503,json:async()=>({})};
 // Zonder tekst: de server maakt de zin zelf, uit de reden van het model plus zijn vaste slot.
 if(/calories to 2150|kcal op 2150/.test(vraag))return hulp('stel_voedingsdoelen_voor',{kcal:2150,eiwit_g:170,reden:/calories/.test(vraag)?'A small step down, with a bit more protein':'Een kleine stap omlaag, met wat meer eiwit'});
 if(/without a reason/.test(vraag))return hulp('stel_voedingsdoelen_voor',{kcal:2200,reden:' '});
 if(/900/.test(vraag))return hulp('stel_voedingsdoelen_voor',{kcal:900,reden:'Faster.'},'I will put you on 900 kcal.');
 if(/four sets/.test(vraag))return hulp('stel_schema_aanpassing_voor',{schema:'Upper Lower',workout:'Upper A',wijzigingen:[{oefening:'Bench Press (Barbell)',sets:4,herhalingen:'6-8'},{oefening:'Lat Pulldown',vervang_door:'Seated Cable Row'}],reden:'More volume for your upper body.'},'I suggest four sets and a row instead of the pulldown.');
 if(/burpees/.test(vraag))return hulp('stel_schema_aanpassing_voor',{schema:'Upper Lower',workout:'Upper A',wijzigingen:[{oefening:'Burpees',sets:4}],reden:'x'});
 // Een klant in begeleiding: het model verwijst naar de coach, en verzint er (fout) toch een aanroep bij.
 if(/change my targets/.test(vraag))return hulp('stel_voedingsdoelen_voor',{kcal:2150,reden:'x'},'Your coach sets your targets. Feel free to ask your coach.');
 return tekst(/[a-z]+ (ik|mijn|je) /i.test(vraag)?`Antwoord op: ${vraag}`:`Answer to: ${vraag}`);
}
async function account(name,{kompas=true}={}){
 const email=`taal3-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 if(kompas)check(await admin.from('kompas_access').upsert({user_id:user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});const item={db,user,email,session};accounts.push(item);return item;
}
const vandaagBrussel=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date());
const laatsteDoelen=async id=>check(await admin.from('targets').select('id,data').eq('user_id',id).order('id',{ascending:false}).limit(1))[0];
const oefening=(id,naam,extra={})=>({exercise_id:id,exercise_name:naam,spiergroep:'',equipment:'',sets:3,reps_target:'8–12',weight_target_kg:null,notes:'',rest_seconds:null,rpe_target:null,...extra});
async function metDoelenEnSchema(actor){
 check(await admin.from('targets').insert({user_id:actor.user.id,valid_from:vandaagBrussel(),data:{target_kcal:2300,target_eiwit_g:160,target_kh_g:250,target_vet_g:70}}));
 check(await admin.from('programs').insert({user_id:actor.user.id,data:{program_id:`taal3-${randomUUID()}`,program_name:'Upper Lower',description:'',status:'actief',source:'kompas',workouts:[{workout_id:'w1',workout_name:'Upper A',workout_focus:'',duration_min:null,rpe_range:'',exercises:[oefening('ex_001','Bench Press (Barbell)',{weight_target_kg:60}),oefening('ex_016','Lat Pulldown')]}]}}));
}
// De sessie komt bij elke paginalading mee. De taal staat er één keer, zoals na een eerdere keuze op Meer.
async function login(page,actor,{taal=null}={}){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});
 if(taal)await page.addInitScript(code=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal',code);sessionStorage.setItem('taal-gezet','1');}},taal);
}
const noOverflow=async page=>{
 const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(el=>el.getClientRects().length&&el.getBoundingClientRect().right>innerWidth+1&&getComputedStyle(el).position!=='fixed').slice(0,5).map(el=>`${el.tagName.toLowerCase()}${el.id?'#'+el.id:''}:${Math.round(el.getBoundingClientRect().right)}`)}));
 expect(info.scrollWidth<=info.width+1,`zijdelingse overloop op ${info.width}px: ${info.wide.join(', ')||info.scrollWidth}`).toBe(true);
};
// Eén scherm: de pagina zelf scrolt niet en de invoer staat boven het menu.
async function opEenScherm(page,label){
 await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),{message:`${label}: de pagina scrolt`}).toBeLessThanOrEqual(0);
 await expect.poll(async()=>page.evaluate(()=>{const nav=document.querySelector('.mdk-navigation').getBoundingClientRect(),form=document.querySelector('#vraag-form').getBoundingClientRect();return form.bottom-(nav.top>innerHeight/2?nav.top:innerHeight);}),{message:`${label}: invoer boven het menu`}).toBeLessThanOrEqual(0);
}
const smal=async(page,werk)=>{await page.setViewportSize({width:320,height:720});await werk();await page.setViewportSize({width:390,height:785});};
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const vraag=async(page,tekst)=>{await page.locator('#vraag-tekst').fill(tekst);await page.locator('#vraag-verstuur').click();};
const laatste=page=>page.locator(ANTWOORD).last().locator('.vraag-tekst');

test.beforeAll(async()=>{
 nl=await account('Noor');en=await account('Emma');begeleid=await account('Liam',{kompas:false});teller=await account('Tess',{kompas:false});
 for(const actor of [nl,en])await metDoelenEnSchema(actor);
 const userClientForToken=token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
 const ruim={perKlantPerUur:500,perKlantPerDag:1000,samenPerMinuut:500};
 const handlers={
  feiten:createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,metFeiten:true,limieten:ruim}),
  uit:createVraagHandler({userClientForToken,apiKey:undefined,fetchImpl:nepDeepseek,limieten:ruim}),
  // Een lage grens per dag, om de teller van de resterende vragen te zien.
  krap:createVraagHandler({userClientForToken,apiKey:'sk-test-niet-echt',fetchImpl:nepDeepseek,limieten:{...ruim,perKlantPerDag:2}}),
 };
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
  if(url.pathname.startsWith('/api/v2/vraag/'))return handlers[modus](req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.beforeEach(()=>{deepseekVerzoeken=[];modus='feiten';opgevraagd.length=0;});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of accounts){for(const tabel of ['targets','programs','kompas_access'])await admin.from(tabel).delete().eq('user_id',a.user.id);await a.db.auth.signOut({scope:'local'});}
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('Nederlands, ook in een Engelstalige browser: de chat, het welkom, een voorstel en de meldingen staan er zoals voorheen',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const naarRoute=[];page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/v2/vraag/chat'))naarRoute.push(JSON.parse(r.postData()));});
 await login(page,nl);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 expect(await page.evaluate(()=>navigator.language)).toMatch(/^en/);
 const veld=page.locator('#vraag-tekst'),stuur=page.locator('#vraag-verstuur');
 await expect(veld).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('lang','nl');await expect(page).toHaveTitle('Jouw MDK’tje | MDK');
 await expect(page.locator('main h1')).toHaveText('Jouw MDK’tje');expect(await menu(page)).toEqual(NL_MENU);
 await expect(page.locator('#vraag-tips')).toHaveText('Typ je vraag hier,log etenofsport');await expect(veld).toHaveAttribute('placeholder','');await expect(veld).toHaveAttribute('aria-label','Jouw vraag');
 await expect(stuur).toHaveAttribute('aria-label','Verstuur');await expect(page.locator('#vraag-lijst')).toHaveAttribute('aria-label','Gesprek');
 await expect(laatste(page)).toHaveText('Hey Noor, ik ben jouw MDK’tje. Stel me je vraag over voeding of training. Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij.');
 await stuur.click();await expect(page.locator('#vraag-fout')).toHaveText('Typ eerst je vraag.');
 // Een voorstel zonder tekst van het model: de server schrijft de zin, en die staat er letterlijk.
 await vraag(page,'Zet mijn kcal op 2150 aub');
 await expect(laatste(page)).toHaveText('Een kleine stap omlaag, met wat meer eiwit. Kijk het na en tik op Toepassen als het klopt.');
 const kaart=page.locator('.vraag-voorstel');
 await expect(kaart.locator('.vraag-voorstel-kop')).toHaveText('Voorstel: voedingsdoelen');
 await expect(kaart.locator('.vraag-voorstel-regels li')).toHaveText(['Energie2.300 → 2.150 kcal','Eiwit160 → 170 g']);
 await expect(kaart.locator('.vraag-voorstel-ja')).toHaveText('Toepassen');await expect(kaart.locator('.vraag-voorstel-nee')).toHaveText('Niet nu');
 await kaart.locator('.vraag-voorstel-nee').click();await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText('Niet toegepast.');
 await vraag(page,'Zet me op 900 kcal');
 await expect(laatste(page)).toHaveText('Dat kan ik hier niet voorstellen. Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met Max.');
 await vraag(page,'Een vraag tijdens een storing');
 await expect(page.locator('#vraag-fout')).toHaveText('Het is even druk. Probeer het zo opnieuw.');
 await page.locator('#vraag-gesprekken').click();
 await expect(page.locator('#vraag-terug')).toHaveText('Jouw MDK’tje');await expect(page.locator('#vraag-paneel h1')).toHaveText('Gesprekken');await expect(page.locator('#vraag-paneel-nieuw')).toHaveText('Nieuw gesprek');
 await expect(page.locator('.vraag-gesprek-open small')).toHaveText(/^vandaag \d\d:\d\d$/);await expect(page.locator('.vraag-gesprek-weg')).toHaveText('Verwijder');
 await noOverflow(page);
 // De taal van het antwoord (19/11/2026): in het Nederlands stuurt de app geen taal mee en krijgt het model geen
 // opdracht over de taal; zijn regels en de vraag gaan mee zoals voorheen.
 expect(naarRoute.length).toBeGreaterThanOrEqual(3);for(const body of naarRoute)expect(Object.keys(body)).toEqual(['messages']);
 for(const {body} of deepseekVerzoeken){expect(body.messages[0].content).not.toContain('LANGUAGE');expect(body.messages.at(-1).content).not.toContain(TAALREGEL.en);}
 expect(deepseekVerzoeken[0].body.messages.at(-1).content).toBe('Zet mijn kcal op 2150 aub');
 // Een Nederlandstalige klant haalt het woordenboek niet op.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(fouten).toEqual([]);
});

test('Engels, Kompas-lid: de chat, het welkom, de kaart van een voorstel en de zinnen van de server staan in het Engels; wat het model en de klant schreven niet',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const naarRoute=[];page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/v2/vraag/chat'))naarRoute.push(JSON.parse(r.postData()));});
 await login(page,en,{taal:'en'});await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 // De tegel op het beginscherm (fase 1) brengt de klant naar de chat.
 const tegel=page.locator('.home-tegel--mdktje');
 await expect(tegel.locator('strong')).toHaveText('Your MDK’tje');await expect(tegel.locator('small')).toHaveText('Ask your question');
 await tegel.click();await expect(page).toHaveURL(/\/app\/vraag\.html$/);
 const veld=page.locator('#vraag-tekst'),stuur=page.locator('#vraag-verstuur');
 await expect(veld).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('lang','en');await expect(page).toHaveTitle('Your MDK’tje | MDK');
 await expect(page.locator('main h1')).toHaveText('Your MDK’tje');expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toHaveText(/Today/);
 await expect(veld).toHaveAttribute('placeholder','Type your question here');await expect(veld).toHaveAttribute('aria-label','Your question');
 await expect(stuur).toHaveAttribute('aria-label','Send');await expect(page.locator('#vraag-lijst')).toHaveAttribute('aria-label','Conversation');
 expect(opgevraagd).toContain('/assets/i18n/en-vraag.js');
 // Het welkom: de vaste tekst in het Engels, de voornaam zoals ze is. Het figuurtje heet in elke taal MDK’tje.
 await expect(laatste(page)).toHaveText('Hey Emma, I am your MDK’tje. Ask me your question about nutrition or training. Want to change your targets or your programme? Then I make a proposal and you decide.');
 await expect(page.locator(`${ANTWOORD} .vraag-wie`)).toHaveText('MDK’tje');
 expect(await veld.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 const knop=await stuur.boundingBox();expect(knop.height).toBeGreaterThanOrEqual(44);expect(knop.width).toBeGreaterThanOrEqual(44);
 await opEenScherm(page,'leeg');await noOverflow(page);
 await beeld(page,'taal-vraag-welkom-en');
 await stuur.click();await expect(page.locator('#vraag-fout')).toHaveText('Type your question first.');
 // Een gewone vraag: het antwoord is van het model en blijft zoals het is. Een Nederlandse vraag krijgt een
 // Nederlands antwoord, ook in de Engelse app.
 await vraag(page,'What should I eat before training?');
 await expect(page.locator('.vraag-bericht--user').last()).toHaveText('What should I eat before training?');
 await expect(laatste(page)).toHaveText('Answer to: What should I eat before training?');
 await vraag(page,'Wat eet ik best na een training?');
 await expect(laatste(page)).toHaveText('Antwoord op: Wat eet ik best na een training?');
 // Een voorstel zonder tekst van het model: de reden is van het model, het slot van de server staat in het Engels
 // en noemt de knop zoals hij op de kaart heet.
 await vraag(page,'Set my calories to 2150 please');
 await expect(laatste(page)).toHaveText('A small step down, with a bit more protein. Check it and tap Apply if it is right.');
 const kaart=page.locator('.vraag-voorstel').last();
 await expect(kaart).toHaveAttribute('data-stand','open');
 await expect(kaart.locator('.vraag-voorstel-kop')).toHaveText('Proposal: nutrition targets');
 await expect(kaart.locator('.vraag-voorstel-regels li')).toHaveText(['Energy2,300 → 2,150 kcal','Protein160 → 170 g']);
 const ja=kaart.locator('.vraag-voorstel-ja'),nee=kaart.locator('.vraag-voorstel-nee');
 await expect(ja).toHaveText('Apply');await expect(nee).toHaveText('Not now');
 for(const k of [ja,nee])expect((await k.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await opEenScherm(page,'met een voorstel');await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal-vraag-voorstel-en');
 const voor=await laatsteDoelen(en.user.id);
 await ja.click();
 await expect(kaart).toHaveAttribute('data-stand','toegepast');await expect(kaart.locator('.vraag-voorstel-stand')).toHaveText('Applied.');
 // Wat bewaard is, is hetzelfde als in het Nederlands: de doelen onder hun eigen namen.
 const na=await laatsteDoelen(en.user.id);expect(na.id).not.toBe(voor.id);
 expect(na.data).toMatchObject({target_kcal:2150,target_eiwit_g:170,target_kh_g:250,target_vet_g:70,authored_by:'client'});
 // Het model schreef niets en gaf geen reden: de vaste zin van de server, in het Engels.
 await vraag(page,'Another one, without a reason');
 await expect(laatste(page)).toHaveText('This is my proposal. Check it and tap Apply if it is right.');
 await page.locator('.vraag-voorstel').last().locator('.vraag-voorstel-nee').click();
 await expect(page.locator('.vraag-voorstel').last().locator('.vraag-voorstel-stand')).toHaveText('Not applied.');
 // Een voorstel dat niet kan: de reden van de server in het Engels, geen kaart.
 const kaarten=await page.locator('.vraag-voorstel').count();
 await vraag(page,'Put me on 900 kcal');
 await expect(laatste(page)).toHaveText('I cannot propose that here. I do not propose a target below 1200 or above 6000 kcal here. Discuss that with Max.');
 await vraag(page,'Add burpees to my upper day');
 await expect(laatste(page)).toHaveText('I cannot propose that here. "Burpees" is not in Upper A.');
 await expect(page.locator('.vraag-voorstel')).toHaveCount(kaarten);
 // Een voorstel voor een eigen schema: de tekst is van het model, de namen van schema, workout en oefening blijven,
 // en een verouderd voorstel zegt het in het Engels.
 await vraag(page,'Make my bench press four sets');
 await expect(laatste(page)).toHaveText('I suggest four sets and a row instead of the pulldown.');
 const plan=page.locator('.vraag-voorstel').last();
 await expect(plan.locator('.vraag-voorstel-kop')).toHaveText('Proposal: Upper Lower, Upper A');
 await expect(plan.locator('.vraag-voorstel-regels li')).toHaveText(['Bench Press (Barbell)3 x 8–12 @ 60 kg → 4 x 6–8 @ 60 kg','Lat Pulldown → Seated Cable Row3 x 8–12']);
 await expect(plan.locator('.vraag-voorstel-reden')).toHaveText('More volume for your upper body.');
 const programma=check(await admin.from('programs').select('id,data').eq('user_id',en.user.id).order('id',{ascending:false}).limit(1))[0];
 check(await admin.from('programs').insert({user_id:en.user.id,data:{...programma.data,description:'intussen gewijzigd'}}));
 await plan.locator('.vraag-voorstel-ja').click();
 await expect(plan).toHaveAttribute('data-stand','verouderd');
 await expect(plan.locator('.vraag-voorstel-stand')).toHaveText('No longer valid: something has changed in the meantime. Ask again.');
 await beeld(page,'taal-vraag-gesprek-en');
 // Een storing: de melding van de route in het Engels, en de vraag staat terug in het veld.
 await vraag(page,'A question during an outage');
 await expect(page.locator('#vraag-fout')).toHaveText('It is busy right now. Please try again in a moment.');
 await expect(veld).toHaveValue('A question during an outage');
 // Naar het model gaat wat de klant las, met de notitie van de app over het voorstel in het Nederlands: die is
 // voor het model, niet voor de klant.
 await vraag(page,'And now?');
 await expect(laatste(page)).toHaveText('Answer to: And now?');
 const naarModel=deepseekVerzoeken.at(-1).body.messages.map(m=>m.content).join('\n');
 expect(naarModel).toContain('A small step down, with a bit more protein. Check it and tap Apply if it is right.\n[Voorstel voedingsdoelen: energie 2300 → 2150 kcal, eiwit 160 → 170 g; door de klant toegepast]');
 expect(naarModel).toContain('niet meer geldig]');
 // De taal van het antwoord (19/11/2026): de app stuurt haar taal mee, en de server legt het model Engels op met
 // een opdracht achteraan zijn regels en één regel onder de laatste vraag. De klant ziet daar niets van.
 expect(naarRoute.length).toBeGreaterThanOrEqual(3);for(const body of naarRoute){expect(Object.keys(body)).toEqual(['messages','taal']);expect(body.taal).toBe('en');}
 // Eén vraag in deze test is Nederlands: die krijgt geen opdracht, ook in de Engelse app. Al de andere wel.
 let nederlands=0;
 for(const {body} of deepseekVerzoeken){
  const laatsteVraag=body.messages.at(-1).content,nl=laatsteVraag==='Wat eet ik best na een training?';if(nl)nederlands++;
  expect(body.messages[0].content.endsWith(`\n\n${TAALOPDRACHT.en}`)).toBe(!nl);expect(laatsteVraag.endsWith(`\n\n${TAALREGEL.en}`)).toBe(!nl);
 }
 expect(nederlands).toBe(1);
 expect(deepseekVerzoeken.at(-1).body.messages.at(-1).content).toBe(`And now?\n\n${TAALREGEL.en}`);
 expect(naarModel.split(TAALREGEL.en).length).toBe(2);
 await expect(page.locator('main')).not.toContainText('Answer in English');
 // Geen Nederlands woord van de app meer in het gesprek, behalve wat de klant en het model zelf schreven.
 const tekst=await page.locator('main').innerText();
 expect(tekst).not.toMatch(/Toepassen|Toegepast|Niet nu|Niet toegepast|Voorstel|Gesprekken|Kijk het na|Dat kan ik hier|Energie|Eiwit|Even denken/);
 // De lijst van gesprekken: de titel is de eerste vraag van de klant en blijft wat ze is.
 const gesprekken=page.locator('#vraag-gesprekken');
 await expect(gesprekken).toHaveText('Conversations');expect((await gesprekken.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await gesprekken.click();
 await expect(page.locator('#vraag-terug')).toHaveText('Your MDK’tje');await expect(page.locator('#vraag-terug')).toHaveAttribute('aria-label','Back to Your MDK’tje');await expect(page.locator('#vraag-paneel h1')).toHaveText('Conversations');
 await expect(page.locator('#vraag-paneel-nieuw')).toHaveText('New conversation');
 await expect(page.locator('.vraag-gesprek-open strong')).toHaveText('What should I eat before training?');
 await expect(page.locator('.vraag-gesprek-open small')).toHaveText(/^today \d\d:\d\d$/);
 const weg=page.locator('.vraag-gesprek-weg');
 await expect(weg).toHaveText('Delete');await expect(weg).toHaveAttribute('aria-label','Delete the conversation What should I eat before training?');
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal-vraag-gesprekken-en');
 await weg.click();await expect(weg).toHaveText('Sure?');await weg.click();
 await expect(page.locator('.vraag-paneel-leeg')).toHaveText('You have no earlier conversations yet.');
 // Staat de chat uit, dan zegt de pagina dat in het Engels.
 modus='uit';await page.reload();
 await expect(page.locator('#vraag-fout')).toHaveText('Your MDK’tje is not switched on yet. For now, ask your coach your question.');
 await expect(stuur).toBeDisabled();await noOverflow(page);
 expect(fouten).toEqual([]);
});

test('Engels, klant in begeleiding: de tegel, het welkom zonder een woord over aanpassen, een antwoord en nooit een kaart; de schakelaars op Meer',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 await login(page,begeleid,{taal:'en'});await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Liam');
 await expect(page.locator('.home-tegel strong')).toHaveText(['Training','Journal','Nutrition','Your MDK’tje']);
 const tegel=page.locator('.home-tegel--mdktje');
 await expect(tegel.locator('small')).toHaveText('Ask your question');
 expect(await tegel.evaluate(a=>{const t=a.getBoundingClientRect(),k=a.querySelector('small').getBoundingClientRect();return k.bottom<=t.bottom&&k.left>=t.left&&k.right<=t.right;}),'de ondertitel blijft binnen de tegel').toBe(true);
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal-beginscherm-begeleiding-en');
 await tegel.click();await expect(page).toHaveURL(/\/app\/vraag\.html$/);
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 await expect(laatste(page)).toHaveText('Hey Liam, I am your MDK’tje. Ask me your question about nutrition or training.');
 await expect(page.locator('main')).not.toContainText(/Kompas|proposal|change your targets/i);
 await vraag(page,'How much protein should I eat?');
 await expect(laatste(page)).toHaveText('Answer to: How much protein should I eat?');
 // De server gaf het model de regels voor een klant in begeleiding en geen hulpmiddel om iets voor te stellen.
 const eerste=deepseekVerzoeken[0].body;
 expect(eerste.messages[0].content).toContain(GRENZEN_BEGELEIDING);
 expect(eerste.tools.map(t=>t.function.name)).toEqual(['log_voeding','start_training','zoek_in_logboek']);
 // Het model verzint toch een aanroep: de tekst komt door, een kaart niet.
 await vraag(page,'Can you change my targets?');
 await expect(laatste(page)).toHaveText('Your coach sets your targets. Feel free to ask your coach.');
 await expect(page.locator('.vraag-voorstel')).toHaveCount(0);await expect(page.locator('main')).not.toContainText(/Apply|Toepassen/);
 // Alleen een aanroep, zonder tekst: de melding van de route, in het Engels.
 await vraag(page,'Set my calories to 2150 please');
 await expect(page.locator('#vraag-fout')).toHaveText('No answer came back. Please try again in a moment.');
 await expect(page.locator('.vraag-voorstel')).toHaveCount(0);
 await opEenScherm(page,'begeleiding');await noOverflow(page);
 await beeld(page,'taal-vraag-begeleiding-en');
 // Achter Meer (sinds 22/12/2026 elk op een eigen deel): Over jou en de schakelaars van het MDK’tje, in het Engels.
 await page.goto(`${origin}/app/meer.html?deel=over-jou`);
 await expect(page.locator('main h1')).toHaveText('About you');await expect(page.locator('.meer-kenmerken')).toBeVisible();
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await page.goto(`${origin}/app/meer.html?deel=mdktje`);
 await expect(page.locator('.meer-toestemmingen .meer-rij-naam')).toHaveText(['AI looks at my photos and screenshots (via Anthropic, US)','MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)','MDK keeps my conversations with Your MDK’tje without my name']);
 await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal-meer-begeleiding-en',{fullPage:true});
 // Zet hij de schakelaar van het MDK’tje uit, dan staat het MDK’tje uit.
 await page.locator('[data-toestemming="ai_vraag"]').click();
 // De schakelaar is weer bruikbaar zodra de keuze bewaard is; pas dan gaat de test naar een andere pagina.
 await expect(page.locator('[data-toestemming="ai_vraag"]')).toBeEnabled();
 await expect(page.locator('[data-toestemming="ai_vraag"]')).toHaveAttribute('aria-checked','false');
 deepseekVerzoeken=[];
 // Sinds 26/11/2026 staat het MDK’tje dan helemaal uit (vroeger ging de vraag zonder feiten weg): de chat vraagt of hij
 // het logboek mag lezen (kort sinds 22/12/2026, met de volledige uitleg en de tekst van de schakelaar achter "Read
 // more"), met de knop om het weer aan te zetten, in het Engels. Er gaat niets naar de AI-dienst.
 await page.goto(`${origin}/app/vraag.html`);
 await expect(page.locator('#vraag-aanzetten')).toHaveText('Switch on MDK’tje');
 await expect(page.locator('.vraag-toestemming .vraag-tekst')).toContainText(KORTE_VRAAG?'May I read your logbook?':'With AI, the app looks at your photos and screenshots');
 if(KORTE_VRAAG){await expect(page.locator('#vraag-toestemming-volledig')).toBeHidden();await page.locator('#vraag-toestemming-meer').click();}
 await expect(page.locator('#vraag-toestemming-volledig')).toContainText('MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US)');
 await expect(page.locator('#vraag-form')).toBeHidden();
 expect(deepseekVerzoeken,'zonder toestemming gaat er niets naar de AI-dienst').toHaveLength(0);
 expect(fouten).toEqual([]);
});

test('Engels: de teller van de resterende vragen en de melding als ze op zijn',async({page})=>{
 test.setTimeout(60000);
 modus='krap';
 await login(page,teller,{taal:'en'});await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/vraag.html`);
 const over=page.locator('#vraag-rest'),stuur=page.locator('#vraag-verstuur');
 await expect(page.locator('#vraag-tekst')).toBeVisible();
 await expect(over).toHaveText('2 questions left today.');
 await vraag(page,'First question');await expect(laatste(page)).toHaveText('Answer to: First question');
 await expect(over).toHaveText('1 question left today.');
 await vraag(page,'Second question');await expect(laatste(page)).toHaveText('Answer to: Second question');
 await expect(over).toHaveText('You have used your questions for today. You can continue tomorrow.');
 await expect(stuur).toBeDisabled();
 await opEenScherm(page,'vragen op');await noOverflow(page);await smal(page,()=>noOverflow(page));
 await beeld(page,'taal-vraag-teller-en');
 // Wie de grens toch bereikt (een tweede toestel), leest de melding van de route in het Engels.
 const melding=await page.evaluate(async token=>{const r=await fetch('/api/v2/vraag/chat',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'Third question'}]})});return {status:r.status,body:await r.json()};},teller.session.access_token);
 expect(melding.status).toBe(429);expect(melding.body.error.message).toBe('Je hebt vandaag veel vragen gesteld. Morgen kan je weer verder, of stel je vraag aan je coach.');
 // In het Nederlands staat de teller er zoals voorheen.
 await page.evaluate(()=>localStorage.setItem('mdk2-taal','nl'));await page.reload();
 await expect(over).toHaveText('Je vragen van vandaag zijn op. Morgen kan je weer verder.');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
});
