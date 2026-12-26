import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dagErbij} from '../assets/services/dagboek-kaart.js';
import {ETEN_HOOGSTENS,etenVaak} from '../assets/services/eten-vaak.js';
import {controleerLog} from '../assets/services/log-regels.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nepDatabank,vraagRoute} from './helpers/nep-databank.mjs';
import {klantSam} from './helpers/klant-sam.mjs';

// Eten toevoegen met één tik (22/12/2026, versie 1.1, werklijst nr. 10): zelfde als gisteren, en wat je hier vaak eet.
const vandaag='2026-12-22',terug=dagen=>dagErbij(vandaag,-dagen),ik='11111111-1111-4111-8111-111111111111';
let id=0;
const iets=(name,grams,kcal,rest={})=>({name,grams,kcal,eiwit:1,kh:2,vet:3,vezels:0,source:'mdk',confidence:'high',edited:false,sourceId:null,...rest});
const rij=(dagen,maaltijd,items,extra={})=>({id:++id,log_date:terug(dagen),data:{datum:terug(dagen),maaltijd,items,photoUrl:null,...extra}});
const lunch={datum:vandaag,maaltijd:'lunch'};
const MATEN={'Volkoren brood (sneetje)':[{nl:'sneetje',nl_meer:'sneetjes',en:'slice',en_meer:'slices',g:30}],'Kipfilet gerookt (vleeswaren, plak)':[{nl:'plakje',nl_meer:'plakjes',en:'slice',en_meer:'slices',g:15}],Banaan:[{nl:'stuk',nl_meer:'stuks',en:'piece',en_meer:'pieces',g:120}]};
const namen=uit=>uit.vaak.map(een=>een.naam);

test('vaak: het product dat je hier op de meeste dagen at eerst, met de portie van de laatste keer',()=>{
 const rijen=[rij(9,'lunch',[iets('Skyr',150,90)]),rij(5,'lunch',[iets('Tomaat',100,18),iets('Brood',60,140)]),rij(3,'lunch',[iets('Brood',90,210)]),rij(2,'lunch',[iets('brood ',120,280),iets('Kaas',30,110)]),rij(1,'ontbijt',[iets('Havermout',60,222)])];
 const uit=etenVaak({rijen},lunch);
 assert.deepEqual(namen(uit),['brood','Kaas','Tomaat','Skyr'],'bij gelijke stand het recentste eerst');
 assert.deepEqual([uit.vaak[0].onder,uit.vaak[0].kcal],['120 g, 280 kcal',280]);
 // Twee keer op één dag telt als één dag.
 const dubbel=[rij(4,'lunch',[iets('A',10,10)]),rij(3,'lunch',[iets('A',10,10),iets('B',10,10),iets('B',20,20),iets('B',30,30)])];
 assert.deepEqual(etenVaak({rijen:dubbel},lunch).vaak.map(een=>[een.naam,een.kcal]).slice(0,2),[['A',10],['B',30]]);
 // Een merkproduct telt op zijn code, ook als de naam ondertussen anders geschreven is.
 const merk=[rij(4,'lunch',[iets('Reep',40,160,{source:'off',sourceId:'55'})]),rij(3,'lunch',[iets('Reep choco',40,170,{source:'off',sourceId:'55'})]),rij(2,'lunch',[iets('Reep',40,99)])];
 assert.deepEqual(etenVaak({rijen:merk},lunch).vaak.map(een=>[een.naam,een.kcal]),[['Reep choco',170],['Reep',99]]);
 assert.equal(etenVaak({rijen:Array.from({length:20},(_,i)=>rij(1,'lunch',[iets(`P${i}`,10,10)]))},lunch).vaak.length,ETEN_HOOGSTENS);
 // De volgorde waarin de databank ze geeft, maakt niet uit.
 assert.deepEqual(namen(etenVaak({rijen:[...rijen].reverse()},lunch)),namen(uit));
});
test('minder dan drie producten bij deze maaltijd: aangevuld met wat je op een ander moment eet',()=>{
 const rijen=[rij(5,'lunch',[iets('Soep',300,150)]),rij(3,'diner',[iets('Zalm',150,310),iets('Soep',250,125)]),rij(2,'diner',[iets('Zalm',170,350)]),rij(1,undefined,[iets('Appel',120,60)])];
 const uit=etenVaak({rijen},lunch);
 assert.deepEqual(uit.vaak.map(een=>[een.naam,een.kcal,een.andere_maaltijd===true]),[['Soep',150,false],['Zalm',350,true],['Appel',60,true]],'wat hier al staat, komt niet nog eens');
 assert.ok(uit.vaak.every(een=>een.data.maaltijd==='lunch'&&een.data.datum===vandaag));
 assert.deepEqual(namen(etenVaak({rijen:[rij(1,'lunch',[iets('A',1,1),iets('B',1,1),iets('C',1,1)]),rij(1,'diner',[iets('D',1,1)])]},lunch)),['A','B','C'],'drie volstaan');
 // Zonder maaltijd bewaard telt als snack, zoals op de voedingspagina.
 assert.deepEqual(namen(etenVaak({rijen:[rij(1,undefined,[iets('Appel',120,60)])]},{datum:vandaag,maaltijd:'snack'})),['Appel']);
 assert.deepEqual(etenVaak({},lunch),{gisteren:null,vaak:[]});
});
test('zelfde als gisteren: elke rij klaar om te bewaren, zonder de foto en zonder wie ze toen logde',()=>{
 const ervoor=[rij(1,'lunch',[iets('Volkoren brood (sneetje)',120,280,{photoPath:'x/y.jpg',_merk:1})],{asset_id:'a1',photoPath:'u/x.jpg',photoUrl:'https://x',logged_by:'coach',bron:'tekst',remember:true,ai:{x:1}}),rij(1,'lunch',[iets('Kipfilet gerookt (vleeswaren, plak)',60,88)]),rij(1,'diner',[iets('Zalm',150,310)]),rij(1,'lunch',[])];
 const {gisteren}=etenVaak({dagErvoor:ervoor},lunch);
 assert.deepEqual([gisteren.datum,gisteren.titel,gisteren.kcal,gisteren.rijen.length],[terug(1),'Volkoren brood, kipfilet gerookt',368,2]);
 assert.deepEqual(gisteren.rijen[0],{datum:vandaag,maaltijd:'lunch',items:[iets('Volkoren brood (sneetje)',120,280)],photoUrl:null,remember:false});
 assert.doesNotMatch(JSON.stringify(gisteren),/photoPath|asset|logged_by|x\.jpg|_merk/);
 assert.equal(etenVaak({dagErvoor:ervoor},{datum:vandaag,maaltijd:'snack'}).gisteren,null);
});
test('de titel: een eigen naam blijft, een naam die de app invulde wordt korter, en een lange lijst eindigt op "en 3 meer"',()=>{
 const titel=(rijen,taal)=>etenVaak({dagErvoor:rijen},{...lunch,taal}).gisteren.titel,drie=[iets('Pasta, gekookt',200,300),iets('Tomatensaus (pot)',100,50),iets('Gehakt',100,200)];
 assert.equal(titel([rij(1,'lunch',drie,{name:'Spaghetti van mama'}),rij(1,'lunch',[iets('Appel',100,50)])]),'Spaghetti van mama, appel');
 assert.equal(titel([rij(1,'lunch',drie,{name:drie.map(een=>een.name).join(', ')})]),'Pasta, tomatensaus, gehakt');
 assert.equal(titel([rij(1,'lunch',drie,{name:'Pasta, gekookt'})]),'Pasta, tomatensaus, gehakt','de naam van het eerste product is geen eigen naam');
 const veel=Array.from({length:9},(_,i)=>iets(`Product nummer ${i+1}`,10,10));
 assert.equal(titel([rij(1,'lunch',veel)]),'Product nummer 1, product nummer 2, product nummer 3 en 6 meer');assert.match(titel([rij(1,'lunch',veel)],'en'),/ and 6 more$/);
});
test('de regel eronder: in de maat van het product, of in gram als de klant dat liever heeft',()=>{
 const regel=(item,opties={})=>{const {naam,onder}=etenVaak({rijen:[rij(1,'lunch',[item])]},{...lunch,maten:MATEN,...opties}).vaak[0];return [naam,onder];};
 const brood=gram=>iets('Volkoren brood (sneetje)',gram,280);
 assert.deepEqual(regel(brood(120)),['Volkoren brood','4 sneetjes, 280 kcal']);assert.deepEqual(regel(brood(45)),['Volkoren brood','1½ sneetje, 280 kcal']);
 assert.deepEqual(regel(brood(15)),['Volkoren brood','½ sneetje, 280 kcal']);assert.deepEqual(regel(brood(30)),['Volkoren brood','1 sneetje, 280 kcal']);
 assert.deepEqual(regel(brood(50)),['Volkoren brood','50 g, 280 kcal'],'geen halve maat: gewoon het gewicht');
 assert.deepEqual(regel(brood(120),{inGram:true}),['Volkoren brood','120 g, 280 kcal']);assert.deepEqual(regel(brood(45),{taal:'en'}),['Volkoren brood','1½ slices, 280 kcal']);
 assert.deepEqual(regel(iets('Kipfilet gerookt (vleeswaren, plak)',60,1088)),['Kipfilet gerookt (vleeswaren, plak)','4 plakjes, 1.088 kcal'],'"plak" is niet het woord van de maat');
 assert.deepEqual(regel(iets('Champignons (gebakken)',62.5,30)),['Champignons (gebakken)','62,5 g, 30 kcal']);
 // Zonder gewicht: de hoeveelheid zoals ze er stond, anders één portie.
 assert.deepEqual(regel(iets('Kip wrap (Large)',null,700,{source:'kookboek',sourceId:'abc:large'})),['Kip wrap (Large)','1 portie, 700 kcal']);
 assert.deepEqual(regel(iets('Soep',null,150,{portie:'1 kom'})),['Soep','1 kom, 150 kcal']);assert.deepEqual(regel(iets('Soep',null,150),{taal:'en'}),['Soep','1 portion, 150 kcal']);
 assert.deepEqual(etenVaak({rijen:[rij(1,'lunch',[brood(60)])]},lunch).vaak[0].onder,'60 g, 280 kcal','zonder matenbestand alles in gram');
});
test('wat aangeboden wordt, laat zich ook bewaren; wat niet kan, valt weg',()=>{
 const vreemd=[rij(3,'lunch',[iets('Te zwaar',99999,100),null,'x',{kcal:5},iets('  ',10,10),iets('Goed',100,100),iets('Zonder kcal',100,null)])];
 const uit=etenVaak({rijen:vreemd,dagErvoor:[{...vreemd[0],log_date:terug(1)}]},lunch);
 assert.deepEqual(namen(uit),['Goed','Zonder kcal']);assert.equal(uit.vaak[1].kcal,0);assert.equal(uit.gisteren,null,'een rij die de server weigert, wordt niet aangeboden');
 for(const {data} of uit.vaak)assert.equal(controleerLog('nutrition_logs',data),data);
});

// --- de server ------------------------------------------------------------------------------------------------------
const maak=db=>createLogHandler({userClientForToken:db.userClientForToken,now:()=>Date.parse(`${vandaag}T12:00:00Z`)});
const lees=(db,vraag=`?datum=${vandaag}&maaltijd=lunch`)=>vraagRoute(maak(db),`/api/v2/log/eten-vaak${vraag}`);
test('server: Sam opent zijn lunch, voegt iets toe met één tik en krijgt het daarna bovenaan',async()=>{
 const db=nepDatabank({ik,tabellen:klantSam({vandaag,userId:ik})}),antwoord=await lees(db);
 assert.equal(antwoord.status,200);const {gisteren,vaak}=antwoord.body.data;
 assert.deepEqual([gisteren.datum,gisteren.titel,gisteren.kcal],[terug(1),'Volkoren brood, kipfilet',368]);
 assert.deepEqual(vaak.slice(0,2).map(een=>[een.naam,een.onder]),[['Volkoren brood','80 g, 196 kcal'],['Kipfilet','150 g, 172 kcal']]);assert.ok(vaak.length<=ETEN_HOOGSTENS);
 // De rij gaat ongewijzigd naar de gewone `save`.
 const bewaard=await vraagRoute(maak(db),'/api/v2/log/save',{body:{table:'nutrition_logs',row:{log_date:vandaag,request_id:'22222222-2222-4222-8222-222222222222',data:vaak[0].data}}});
 assert.equal(bewaard.status,200);assert.deepEqual(bewaard.body.data.data,vaak[0].data);
 // Een andere dag kiezen: de rijen dragen die dag, en gisteren is de dag ervoor.
 const eerder=(await lees(db,`?vandaag=${vandaag}&datum=${terug(3)}&maaltijd=diner`)).body.data;
 assert.equal(eerder.gisteren.datum,terug(4));assert.ok([...eerder.gisteren.rijen,...eerder.vaak.map(een=>een.data)].every(data=>data.datum===terug(3)&&data.maaltijd==='diner'));
});
test('server: in de maat van het product, tenzij de klant bij zijn eigen keuzes gram koos',async()=>{
 // Met het echte bestand, zoals de server het meekrijgt: het gewicht komt daaruit, want een maat kan nog wijzigen.
 const {producten}=JSON.parse(readFileSync(new URL('../data/voeding-maten.json',import.meta.url),'utf8')),brood='Volkorenbrood (sneetje)',gram=4*producten[brood][0].g;
 const onder=async(metadata,vraag='?maaltijd=lunch')=>(await lees(nepDatabank({ik,metadata,tabellen:{nutrition_logs:[rij(1,'lunch',[iets(brood,gram,280)])]}}),vraag)).body.data.vaak[0].onder;
 assert.equal(await onder({}),'4 sneetjes, 280 kcal');assert.equal(await onder({},'?maaltijd=lunch&taal=en'),'4 slices, 280 kcal');
 assert.equal(await onder({porties_in_gram:true}),`${gram} g, 280 kcal`);assert.equal(await onder({porties_in_gram:false}),'4 sneetjes, 280 kcal');
});
test('server: de maten zijn een vaste import, zodat ze meereizen met de functie en een ontbrekend bestand opvalt',()=>{
 // Vercel neemt mee wat een functie importeert. Met een import() en een terugval op gram zou niemand merken dat het
 // bestand weg is; zo laadt de handler niet, en valt elke test van het logboek om.
 const bron=readFileSync(new URL('../lib/server/log-handler.mjs',import.meta.url),'utf8');
 assert.match(bron,/^import \w+ from '\.\.\/\.\.\/data\/voeding-maten\.json' with \{type:'json'\};$/m);assert.doesNotMatch(bron,/import\([^)]*voeding-maten/);
});
test('server: enkel de laatste 60 dagen, en een duidelijke fout',async()=>{
 const oud=nepDatabank({ik,tabellen:{nutrition_logs:[rij(60,'lunch',[iets('Oud',10,10)]),rij(59,'lunch',[iets('Net niet',10,10)])]}});
 assert.deepEqual((await lees(oud)).body.data.vaak.map(een=>een.naam),['Net niet']);
 for(const vraag of ['?datum=2026-12-22','?maaltijd=brunch','?maaltijd=Lunch']){const fout=await lees(oud,vraag);assert.deepEqual([fout.status,fout.body.error.code,fout.body.error.veld],[400,'VALIDATION','maaltijd']);}
 assert.equal((await lees(oud,'?maaltijd=lunch&datum=22-12-2026')).body.error.veld,'datum');
 assert.equal((await lees(nepDatabank({ik,fout:{tabel:'nutrition_logs'}}))).status,502);
 // Een vreemde klant geeft een leeg antwoord, geen fout die verraadt of hij bestaat.
 assert.deepEqual((await lees(oud,'?maaltijd=lunch&user_id=33333333-3333-4333-8333-333333333333')).body.data,{gisteren:null,vaak:[]});
});
