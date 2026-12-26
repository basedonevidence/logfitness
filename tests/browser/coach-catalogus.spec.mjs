import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

// Eigen catalogus: de coach vult voedingsmiddelen en oefeningen aan via de nieuwe
// tabbladen, en klant én schemabouwer zien die meteen. Alle actoren zijn synthetisch.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],actors=[];
const check=result=>{if(result.error)throw Error(result.error.message);return result.data;};
const run=randomUUID().slice(0,8);
let server,origin,coach,klant;

async function account(name,role='client'){
 const email=`catalogus-${name.toLowerCase()}-${run}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,verification_run:run,voornaam:name}})).user;
 users.push(user);
 if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
 const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 const actor={user,session,db};actors.push(actor);return actor;
}
async function login(page,actor){
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});
}
const geenOverloop=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

test.beforeAll(async()=>{
 coach=await account('Coach','coach');
 klant=await account('Klant');
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',klant.user.id));
 // Eén vast item per catalogus, rechtstreeks gezet: de klant- en bouwertests hangen zo
 // niet af van het slagen van de formuliertest. created_by expliciet, want de servicerol
 // heeft geen auth.uid().
 check(await admin.from('custom_foods').insert({created_by:coach.user.id,data:{name:`Proteïnereep E2E ${run}`,aliases:['testreep'],category:'TEST',subcategory:null,portie:{display:'45g',grams:45,unit:'g'},macros:{kcal:180,eiwit:20,vet:5,kh:12,vezels:0},micros:[]}}));
 check(await admin.from('custom_exercises').insert({created_by:coach.user.id,data:{id:null,name_nl:`Belt Squat E2E ${run}`,name_en:null,spiergroep:'quadriceps',secundair:['glutes'],equipment:'machine',wger_id:null,demo_url:null,image_url:null}}));
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(resolve=>server.close(resolve));
 for(const naam of ['custom_foods','custom_exercises'])if(coach)await admin.from(naam).delete().eq('created_by',coach.user.id);
 for(const actor of actors)await actor.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('de coach beheert eigen voedingsmiddelen: toevoegen, dubbelcheck, bewerken en verwijderen',async({page})=>{
 test.setTimeout(45000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await login(page,coach);
 await page.goto(`${origin}/coach/voedingsmiddelen.html`);
 await expect(page.locator('.catalogus-stand')).toContainText('Eigen toevoegingen: 1');
 // De twee nieuwe tabbladen staan in de coachnavigatie.
 await expect(page.locator('.mdk-navigation a[aria-current="page"]')).toContainText('Voeding');
 await expect(page.locator('.mdk-navigation a',{hasText:'Oefeningen'})).toBeVisible();
 await geenOverloop(page);
 // De naamhint waarschuwt voor wat al in de vaste lijst staat.
 await page.locator('input[name="naam"]').fill('Wit brood (sneetje)');
 await expect(page.locator('#naam-hint')).toContainText('staat al in de lijst');
 // Toevoegen met een komma als decimaalteken.
 await page.locator('input[name="naam"]').fill(`Kwarkbommetje E2E ${run}`);
 await page.locator('input[name="portieGram"]').fill('50');
 await page.locator('input[name="kcal"]').fill('120');
 await page.locator('input[name="eiwit"]').fill('10,5');
 await page.locator('input[name="vet"]').fill('3');
 await page.locator('input[name="kh"]').fill('12');
 await page.getByRole('button',{name:'Toevoegen',exact:true}).click();
 const kaart=page.locator('.catalogus-item',{hasText:`Kwarkbommetje E2E ${run}`});
 await expect(kaart).toContainText('120 kcal');
 await expect(page.locator('.catalogus-stand')).toContainText('Eigen toevoegingen: 2');
 // Bewerken past de kaart aan.
 await kaart.getByRole('button',{name:'Bewerken'}).click();
 await page.locator('input[name="kcal"]').fill('130');
 await page.getByRole('button',{name:'Wijzigingen bewaren'}).click();
 await expect(page.locator('.catalogus-item',{hasText:`Kwarkbommetje E2E ${run}`})).toContainText('130 kcal');
 // Verwijderen vraagt eerst een bevestiging.
 const kaart2=page.locator('.catalogus-item',{hasText:`Kwarkbommetje E2E ${run}`});
 await kaart2.getByRole('button',{name:'Verwijderen'}).click();
 await expect(kaart2).toContainText('Zeker verwijderen?');
 await kaart2.getByRole('button',{name:'Ja, verwijder'}).click();
 await expect(page.locator('.catalogus-item',{hasText:`Kwarkbommetje E2E ${run}`})).toHaveCount(0);
 await expect(page.locator('.catalogus-stand')).toContainText('Eigen toevoegingen: 1');
 await page.screenshot({path:'.local/ui-proof/coach-catalogus-voeding.png',fullPage:true});
 expect(errors).toEqual([]);
});

test('een eigen oefening staat meteen in de bibliotheek van de programmabouwer',async({page})=>{
 test.setTimeout(45000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await login(page,coach);
 await page.goto(`${origin}/coach/oefeningen.html`);
 await expect(page.locator('.catalogus-stand')).toContainText('Eigen toevoegingen: 1');
 await page.locator('input[name="naam"]').fill(`Pendulum Lunge E2E ${run}`);
 await page.locator('input[name="spiergroep"]').fill('quadriceps');
 await page.locator('input[name="materiaal"]').fill('machine');
 await page.getByRole('button',{name:'Toevoegen',exact:true}).click();
 await expect(page.locator('.catalogus-item',{hasText:`Pendulum Lunge E2E ${run}`})).toContainText('quadriceps · machine');
 // En dan de echte winst: de bouwer kent de oefening zonder herpublicatie.
 await page.goto(`${origin}/coach/programmas.html?id=${klant.user.id}`);
 // Op gsm (22/12/2026): eerst de naam, dan de training, dan de oefening.
 const blad=page.locator('dialog.bouw-blad'),klaar=()=>blad.getByRole('button',{name:'Klaar',exact:true}).click();
 await page.locator('#new-program').click();await blad.locator('#bouw-program_name').fill('Proef met een eigen oefening');await klaar();
 await page.locator('[data-training="0"]').click();await page.locator('[data-doe="erbij"]').click();
 await page.locator('#library-search').fill('Pendulum Lunge E2E');
 const resultaat=page.locator('.builder-library-item',{hasText:`Pendulum Lunge E2E ${run}`});
 await expect(resultaat).toContainText('quadriceps');
 await resultaat.click();
 // Haar blad gaat meteen open; daarna staat ze in de lijst van de training.
 await expect(blad.locator('h2')).toHaveText(`Pendulum Lunge E2E ${run}`);await klaar();
 await expect(page.locator('[data-oefening="0"]')).toContainText(`Pendulum Lunge E2E ${run}`);
 await page.screenshot({path:'.local/ui-proof/coach-catalogus-bouwer.png',fullPage:true});
 expect(errors).toEqual([]);
});

test('de klant vindt een eigen voedingsmiddel van de coach bij het zoeken',async({page})=>{
 test.setTimeout(45000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await login(page,klant);
 await page.goto(`${origin}/app/voeding.html`);
 // Zoeken staat bovenaan het blad achter de plus van een maaltijd.
 await page.locator('[data-toevoegen]').first().click();
 await page.locator('#zoek-invoer').fill('testreep');
 const rij=page.locator('.zoek-rij',{hasText:`Proteïnereep E2E ${run}`});
 await expect(rij).toBeVisible();
 await expect(rij).toContainText('180');
 await page.screenshot({path:'.local/ui-proof/klant-catalogus-zoek.png',fullPage:true});
 expect(errors).toEqual([]);
});
