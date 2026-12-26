import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AppError} from '../assets/services/core.js';
import {dagErbij} from '../assets/services/dagboek-kaart.js';
import {dagVanToestel,maakKaarten} from '../assets/services/kaarten.js';
import {geheugenKopie,maakLeeslaag} from '../assets/services/kopie.js';
import {createLogApi} from '../assets/services/log-api.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nepDatabank,vraagRoute} from './helpers/nep-databank.mjs';
import {klantSam} from './helpers/klant-sam.mjs';

// De browserfuncties van versie 1.1 (22/12/2026): van de pagina tot de databank, met en zonder verbinding. Alleen het
// netwerk en de databank zijn nagebootst; de rest is de echte code van de browser en van de server.
const vandaag='2026-12-22',terug=dagen=>dagErbij(vandaag,-dagen),ik='11111111-1111-4111-8111-111111111111';
function opstelling({tabellen=klantSam({vandaag,userId:ik}),metadata={},rol='client'}={}){
 const staat={online:true,offlineSessie:false,nu:new Date(`${vandaag}T13:20:00`),taal:'nl',verzoeken:[],gemeld:0};
 const db=nepDatabank({ik,rol,metadata,tabellen}),handler=createLogHandler({userClientForToken:db.userClientForToken,now:()=>staat.nu.getTime()});
 const logApi=createLogApi({haalToken:async()=>'goed',fetchImpl:async(adres,opties)=>{
  if(!staat.online)throw new TypeError('Failed to fetch');
  staat.verzoeken.push(`${opties.method} ${adres}`);
  const uit=await vraagRoute(handler,adres,{body:opties.body?JSON.parse(opties.body):null,methode:opties.method});
  return {ok:uit.status===200,status:uit.status,json:async()=>uit.body};
 }});
 const opslag=geheugenKopie(),metKopie=maakLeeslaag({opslag,getSession:async()=>({role:rol,user:{id:ik},offline:staat.offlineSessie}),zonderVerbinding:async()=>!staat.online,meld:()=>{staat.gemeld++;}});
 return {staat,db,opslag,...maakKaarten({logApi,metKopie,nu:()=>staat.nu,taal:()=>staat.taal})};
}
const weg=staat=>{staat.online=false;};

test('elke functie vraagt het juiste adres, met de dag en de taal van het toestel',async()=>{
 const k=opstelling();
 assert.equal((await k.getDagboekKaart()).datum,vandaag);await k.getDagboekKaart(terug(2));
 assert.match((await k.getProgressie()).zin.tekst,/^Je .*\.$/);assert.ok((await k.getProgressieGewicht()).punten.length);assert.ok((await k.getProgressieKracht()).oefeningen.length);
 assert.equal((await k.getOpeningen()).openingen.at(-1).soort,'later');await k.getOpeningen(21);
 assert.equal((await k.getEtenVaak(vandaag,'lunch')).gisteren.kcal,368);
 assert.equal((await k.bewaarDagboek(vandaag,{energie:8})).data.energie,'8');
 k.staat.taal='en';assert.match((await k.getProgressie()).zin.tekst,/^Your .*\.$/);
 const vast=`vandaag=${vandaag}&taal=nl`;
 assert.deepEqual(k.staat.verzoeken,[`GET /api/v2/log/dagboek-kaart?datum=${vandaag}&${vast}`,`GET /api/v2/log/dagboek-kaart?datum=${terug(2)}&${vast}`,`GET /api/v2/log/progressie?${vast}`,`GET /api/v2/log/progressie-gewicht?${vast}`,`GET /api/v2/log/progressie-kracht?${vast}`,
  `GET /api/v2/log/opening?uur=13&${vast}`,`GET /api/v2/log/opening?uur=21&${vast}`,`GET /api/v2/log/eten-vaak?datum=${vandaag}&maaltijd=lunch&${vast}`,'POST /api/v2/log/dagboek',`GET /api/v2/log/progressie?vandaag=${vandaag}&taal=en`]);
 assert.equal(dagVanToestel(new Date(2026,0,5,0,30)),'2026-01-05');
});
test('Dagboek zonder verbinding: de dag die er staat, en voor een andere dag een kaart met dezelfde vragen',async()=>{
 const k=opstelling(),nu=await k.getDagboekKaart(vandaag),eergisteren=await k.getDagboekKaart(terug(2));weg(k.staat);
 assert.deepEqual(await k.getDagboekKaart(vandaag),nu,'ook als je daarna een andere dag opende');assert.deepEqual(await k.getDagboekKaart(terug(2)),eergisteren);
 const nooitGeopend=await k.getDagboekKaart(terug(4));
 assert.deepEqual([nooitGeopend.datum,nooitGeopend.afgeleid,nooitGeopend.dag],[terug(4),true,{}]);assert.deepEqual(nooitGeopend.vragen,nu.vragen);
 // De dag erna, nog altijd zonder verbinding: een nieuwe kaart, en de bolletjes schuiven een dag op.
 k.staat.nu=new Date(`${dagErbij(vandaag,1)}T08:00:00`);k.staat.offlineSessie=true;
 const morgen=await k.getDagboekKaart();assert.deepEqual([morgen.datum,morgen.vandaag,morgen.afgeleid,morgen.week.at(-1).datum],[dagErbij(vandaag,1),dagErbij(vandaag,1),true,dagErbij(vandaag,1)]);
 // Een week later staat op dezelfde plaats een andere dag: die telt niet als die van vandaag.
 k.staat.nu=new Date(`${dagErbij(vandaag,7)}T08:00:00`);assert.equal((await k.getDagboekKaart()).afgeleid,true);
 assert.ok(k.staat.gemeld>=5,'de balk bovenaan zegt van wanneer het is');
});
test('Progressie en vaak gegeten zonder verbinding, en de opening nooit uit een kopie',async()=>{
 const k=opstelling(),stand=await k.getProgressie(),lunch=await k.getEtenVaak(vandaag,'lunch');await k.getOpeningen();weg(k.staat);
 assert.deepEqual(await k.getProgressie(),stand);assert.deepEqual(await k.getEtenVaak(vandaag,'lunch'),lunch);
 const eerder=await k.getEtenVaak(terug(1),'lunch');
 assert.equal(eerder.gisteren,null,'wat hij de dag daarvoor at, staat niet op het toestel');assert.ok(eerder.vaak.length&&eerder.vaak.every(een=>een.data.datum===terug(1)));
 await assert.rejects(k.getEtenVaak(vandaag,'diner'),{code:'SERVICE_ERROR'});await assert.rejects(k.getOpeningen(),{code:'SERVICE_ERROR'});
 // Een zin in een andere taal dan de gekozen toont de app niet.
 k.staat.taal='en';await assert.rejects(k.getProgressie(),{code:'SERVICE_ERROR'});
 k.staat.offlineSessie=true;await assert.rejects(k.getProgressieKracht(),{code:'OFFLINE'});
});
test('een antwoord bewaren gooit zonder verbinding, en een weigering zegt welk veld en wat je moet typen',async()=>{
 const k=opstelling();
 await assert.rejects(k.bewaarDagboek(vandaag,{gewicht:'abc'}),fout=>fout instanceof AppError&&fout.code==='VALIDATION'&&fout.field==='gewicht'&&fout.message==='Typ je gewicht in kg, bijvoorbeeld 81,3.');
 k.staat.taal='en';await assert.rejects(k.bewaarDagboek(vandaag,{gewicht:'abc'}),{message:'Enter your weight in kg, for example 81.3.'});
 weg(k.staat);await assert.rejects(k.bewaarDagboek(vandaag,{energie:8}),{code:'SERVICE_ERROR'});
});
test('een coach krijgt geen kopie op het toestel',async()=>{
 const k=opstelling({rol:'coach'});await k.getDagboekKaart();weg(k.staat);
 await assert.rejects(k.getDagboekKaart(),{code:'SERVICE_ERROR'});
});

test('de deur: elke functie staat in index.js, vertaalt haar fouten en laadt de kaarten pas op vraag',()=>{
 const index=readFileSync(new URL('../assets/services/index.js',import.meta.url),'utf8');
 const namen=Object.keys(maakKaarten({logApi:{},metKopie:fn=>fn}));
 assert.deepEqual(namen,['getDagboekKaart','bewaarDagboek','getProgressie','getProgressieGewicht','getProgressieKracht','getOpeningen','getEtenVaak']);
 for(const naam of namen)assert.ok(index.includes(`export const ${naam} = metVertaling((...args) => uitKaarten('${naam}', args));`),naam);
 assert.match(index,/kaarten \?\?= import\('\.\/kaarten\.js'\)/);assert.doesNotMatch(index,/^import .*kaarten/m,'geen vaste import: dan zou elke pagina ze laden');
 assert.match(index,/createOutbox\(\{[^}]*saveDagboek: bewaarDagboek \}\)/,'de wachtrij verstuurt het Dagboek langs dezelfde weg');
});
