import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {AI_VERSIE,AI_RONDE,aiToestemmingUit} from '../../assets/features/client/consent-model.js';
import {VENSTER_TEKST} from '../../assets/ui/ai-keuze-eens.js';

// Het keuzevenster voor de AI-functies komt sinds 27/11/2026 ook één keer bij wie een functie uit heeft staan en
// sindsdien nog niet koos (wens van Maxime). Echte aanmelding op de lokale databank; alle accounts zijn verzonnen.
// De keuzes van "vroeger" hieronder zijn regels zonder `ronde`, zoals ze voor deze wijziging bewaard werden.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],actors=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const run=randomUUID().slice(0,8);
let server,origin;

async function account(name,vroeger){
 const email=`aivenster-${name.toLowerCase()}-${run}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,verification_run:run,voornaam:name}})).user;users.push(user);
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
 const db=createClient(settings.url,settings.publicKey,options);
 const session=check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session;
 const rijen=Object.entries(vroeger).map(([sleutel,waarde])=>({user_id:user.id,data:{type:'ai-toestemming',[sleutel]:waarde,versie:AI_VERSIE,bron:'app-keuzevenster',standaard:'uit',client_event_id:randomUUID()}}));
 if(rijen.length)check(await admin.from('consents').insert(rijen));
 const actor={user,session,db};actors.push(actor);return actor;
}
async function login(page,actor){await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session});}
const keuzes=async actor=>check(await admin.from('consents').select('data,created_at').eq('user_id',actor.user.id).order('created_at'));
const stand=async actor=>aiToestemmingUit(await keuzes(actor));
async function noOverflow(page){await expect.poll(async()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:'zijdelingse overloop'}).toBeLessThanOrEqual(1);}

test.beforeAll(async()=>{
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)&&url.pathname!=='/privacy.html'||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const a of actors)await a.db.auth.signOut({scope:'local'});
 for(const user of users.reverse())check(await admin.auth.admin.deleteUser(user.id));
});

test('wie vroeger nee zei, krijgt het venster één keer opnieuw: Laat uit bewaart een nieuwe nee en daarna komt het niet meer',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Nee',{ai_maaltijd:'nee',ai_vraag:'nee'});
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 const venster=page.locator('#ai-keuze');await expect(venster).toBeVisible({timeout:15000});
 await expect(venster.locator('h2')).toHaveText('Jouw MDK’tje en AI');await expect(venster.locator('.ai-keuze-tekst')).toHaveText(VENSTER_TEKST);
 await expect(venster.locator('button')).toHaveText(['Aanzetten','Laat uit']);await expect(venster.locator('a')).toHaveAttribute('href','/privacy.html');
 // Een vrije keuze: twee knoppen van dezelfde hoogte, niets aangevinkt, en Escape sluit het venster niet.
 const maten=await venster.locator('button').evaluateAll(xs=>xs.map(x=>Math.round(x.getBoundingClientRect().height)));
 expect(maten[0]).toBeGreaterThanOrEqual(44);expect(maten[1]).toBe(maten[0]);await expect(venster.locator('input')).toHaveCount(0);
 await noOverflow(page);await page.waitForTimeout(600);// De opname van de hele pagina toont in WebKit de bovenste laag niet; die van het venster zelf wel.
 await venster.screenshot({path:'.local/ui-proof/ai-keuze-venster-opnieuw.png'});expect(await venster.evaluate(n=>n.open&&n.matches(':modal'))).toBe(true);
 await page.keyboard.press('Escape');await expect(venster).toBeVisible();expect(await venster.evaluate(n=>n.open)).toBe(true);
 expect((await keuzes(klant)).length,'nog niets bewaard').toBe(2);
 await venster.getByRole('button',{name:'Laat uit'}).click();await expect(page.locator('#ai-keuze')).toHaveCount(0);
 const na=await keuzes(klant);expect(na.length).toBe(4);
 expect(na.slice(2).map(r=>[r.data.ai_maaltijd??r.data.ai_vraag,r.data.ronde,r.data.bron,r.data.venster_tekst===VENSTER_TEKST])).toEqual([['nee',AI_RONDE,'app-keuzevenster',true],['nee',AI_RONDE,'app-keuzevenster',true]]);
 // Een nieuwe nee is een nee: op geen enkele pagina komt het venster terug.
 for(const pad of ['/app/','/app/voeding.html','/app/meer.html']){await page.goto(`${origin}${pad}`);await page.waitForTimeout(1500);await expect(page.locator('#ai-keuze')).toHaveCount(0);}
 expect((await keuzes(klant)).length).toBe(4);
});

test('de foto staat aan en de chat uit: Aanzetten zet alleen de chat aan en raakt de foto niet aan',async({page})=>{
 test.setTimeout(60000);
 const klant=await account('Half',{ai_maaltijd:'ja',ai_vraag:'nee'});
 await login(page,klant);await page.setViewportSize({width:390,height:785});await page.goto(`${origin}/app/`);
 const venster=page.locator('#ai-keuze');await expect(venster).toBeVisible({timeout:15000});
 await venster.getByRole('button',{name:'Aanzetten'}).click();await expect(page.locator('#ai-keuze')).toHaveCount(0);
 const na=await keuzes(klant);expect(na.length,'één nieuwe regel, alleen voor de chat').toBe(3);
 expect(na[2].data).toMatchObject({ai_vraag:'ja',ronde:AI_RONDE,bron:'app-keuzevenster'});expect('ai_maaltijd' in na[2].data).toBe(false);
 const nu=await stand(klant);expect([nu.ai_maaltijd.aan,nu.ai_vraag.aan]).toEqual([true,true]);
 await page.goto(`${origin}/app/`);await page.waitForTimeout(1500);await expect(page.locator('#ai-keuze')).toHaveCount(0);
});

test('wie alles al aan heeft, ziet niets en hoeft niet opnieuw te kiezen; wie nog nooit koos, krijgt het venster zoals voorheen',async({page,browser})=>{
 test.setTimeout(60000);
 const aan=await account('Aan',{ai_maaltijd:'ja',ai_vraag:'ja'});
 await login(page,aan);await page.setViewportSize({width:390,height:785});
 for(const pad of ['/app/','/app/meer.html']){await page.goto(`${origin}${pad}`);await page.waitForTimeout(2000);await expect(page.locator('#ai-keuze')).toHaveCount(0);}
 expect((await keuzes(aan)).length).toBe(2);const nu=await stand(aan);expect([nu.ai_maaltijd.aan,nu.ai_vraag.aan]).toEqual([true,true]);
 const nieuw=await account('Nieuw',{});const context=await browser.newContext({viewport:{width:390,height:785}}),tweede=await context.newPage();
 try{
  await login(tweede,nieuw);await tweede.goto(`${origin}/app/`);await expect(tweede.locator('#ai-keuze')).toBeVisible({timeout:15000});
  await tweede.locator('#ai-keuze-ja').click();await expect(tweede.locator('#ai-keuze')).toHaveCount(0);
  const s=await stand(nieuw);expect([s.ai_maaltijd.aan,s.ai_vraag.aan]).toEqual([true,true]);
 }finally{await context.close();}
});
