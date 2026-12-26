import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {klantSam} from '../helpers/klant-sam.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {today} from '../../assets/services/core.js';
import {createLogHandler} from '../../lib/server/log-handler.mjs';

// De browserfuncties van versie 1.1 (22/12/2026, docs/api-app11.md) in een echte browser, met de echte serverfunctie
// en de lokale databank, met en zonder verbinding. Geen scherm: de pagina's hebben hun eigen test. Sam is verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const vandaag=today(),dag=terug=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
let server,origin,sam;

test.beforeAll(async()=>{
 const email=`kaarten-sam-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:'Sam'}})).user;sam={user};
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email})),db=createClient(settings.url,settings.publicKey,options);
 sam.session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 for(const [tabel,rijen] of Object.entries(klantSam({vandaag,userId:user.id})))check(await admin.from(tabel).insert(tabel==='feedback'?rijen.map(rij=>({...rij,author_id:user.id})):rijen));
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  try{const bytes=await readFile(path.join(process.cwd(),url.pathname));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'})[path.extname(url.pathname)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async()=>{if(server)await new Promise(r=>server.close(r));if(sam)check(await admin.auth.admin.deleteUser(sam.user.id));});

test('de zeven functies en de eigen keuzes, met en zonder verbinding',async({page})=>{
 await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:sam.session});
 // Roept een functie van de datalaag aan zoals een pagina dat doet; een fout komt terug als {fout}.
 const roep=(naam,...args)=>page.evaluate(async({naam,args})=>{const laag=await import('/assets/services/index.js');try{return await laag[naam](...args);}catch(fout){return {fout:fout.code};}},{naam,args});
 await page.goto(`${origin}/app/offline.html`);

 const kaart=await roep('getDagboekKaart');
 expect([kaart.datum,kaart.dag,kaart.uit_toestel]).toEqual([vandaag,{slaap:'7u10',stappen:'6850'},['slaap','stappen']]);
 expect(kaart.vragen).toEqual([{id:'stress',door:'coach'},{id:'water',door:'gebruik'}]);
 expect((await roep('bewaarDagboek',vandaag,{energie:8})).data.energie).toBe('8');
 expect((await roep('bewaarDagboek',vandaag,{gewicht:'abc'})).fout).toBe('VALIDATION');
 for(const [naam,waarde] of [['dagboek_vragen',['honger']],['porties_in_gram',true],['gewicht_verborgen',false]])await roep('bewaarVoorkeur',naam,waarde);
 expect(await roep('leesVoorkeuren')).toMatchObject({dagboek_vragen:['honger'],porties_in_gram:true,gewicht_verborgen:false});
 const met={kaart:await roep('getDagboekKaart',vandaag),progressie:await roep('getProgressie'),gewicht:await roep('getProgressieGewicht'),kracht:await roep('getProgressieKracht'),eten:await roep('getEtenVaak',vandaag,'lunch')};
 expect([met.kaart.dag.energie,met.kaart.vragen]).toEqual(['8',[{id:'stress',door:'coach'},{id:'honger',door:'eigen'}]]);
 expect(met.progressie.zin.tekst).toMatch(/^Je back squat ging in .+ van 75 naar 87,5 kg\.$/);
 expect([met.gewicht.aantal,met.kracht.oefeningen.length>5,met.eten.gisteren.datum,met.eten.vaak.length>2]).toEqual([24,true,dag(1),true]);
 expect((await roep('getOpeningen',13)).openingen[0]).toEqual({soort:'gegeten',tekst:'Hey Sam, je hebt vandaag nog 1.449 kcal. Zal ik iets voorstellen voor vanavond?'});

 // Zonder verbinding: wat al eens open stond, blijft leesbaar. Een andere dag krijgt een lege kaart met dezelfde vragen.
 const databank=new URL(settings.url).origin;
 await page.context().route(url=>url.origin===databank||url.search.includes('verbinding=1')||url.pathname.startsWith('/api/'),route=>route.abort('internetdisconnected'));
 await page.reload();
 expect(await roep('getDagboekKaart',vandaag)).toEqual(met.kaart);
 expect(await roep('getProgressie')).toEqual(met.progressie);
 expect(await roep('getProgressieGewicht')).toEqual(met.gewicht);
 expect(await roep('getProgressieKracht')).toEqual(met.kracht);
 expect(await roep('getEtenVaak',vandaag,'lunch')).toEqual(met.eten);
 const andere=await roep('getDagboekKaart',dag(9));
 expect([andere.datum,andere.dag,andere.afgeleid,andere.vragen]).toEqual([dag(9),{},true,met.kaart.vragen]);
 // Schrijven en de zin van het MDK’tje gaan niet zonder: de wachtrij van de pagina vangt het eerste op.
 for(const args of [['bewaarDagboek',vandaag,{energie:4}],['getOpeningen',13]])expect((await roep(...args)).fout,args[0]).toBeTruthy();
});
