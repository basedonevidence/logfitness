import test from 'node:test';
import assert from 'node:assert/strict';
import {LogFout} from '../assets/services/log-regels.js';
import {GEZONDHEID_MERK,voegGezondheidIn} from '../assets/services/gezondheid-regels.js';
import {DAGBOEK_VELDEN,DAGBOEK_VRAAG_IDS,DAGBOEK_VRAGEN,coachVragenVan,dagboekVragenUit,geldigeDagboekVragen,metCoachVragen,vragenVoor} from '../assets/services/dagboek-vragen.js';
import {controleerDagboek,dagErbij,dagIngevuld,dagboekKaart,kaartVoorDag,uitToestelVan,voegDagboekIn} from '../assets/services/dagboek-kaart.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nepDatabank,vraagRoute} from './helpers/nep-databank.mjs';

// Het Dagboek als één kaart (22/12/2026, versie 1.1): welke vragen erop staan, wat van het toestel komt, en losse
// antwoorden die de rest van de dag laten staan. Verzonnen klant.
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333',vreemd='44444444-4444-4444-8444-444444444444';
const vandaag='2026-12-22',NU=Date.parse('2026-12-22T18:00:00Z');
const dag=(datum,data)=>({log_date:datum,data:{type:'daglog',datum,...data}});
const merk=(velden,bron='apple-gezondheid')=>({[GEZONDHEID_MERK]:{bron,op:'2026-12-22T06:00:00Z',velden}});

// --- de vragen ----------------------------------------------------------------------------------------------------
test('vragen: vijftien extra vragen in vaste volgorde, en alle velden van de check-in',()=>{
 assert.deepEqual(DAGBOEK_VRAAG_IDS,['stemming','stress','inslapen','doorslapen','wakker','slaapScore','water','honger','spierherstel','stoelgang','morningWood','cyclus','rhr','hrv','training']);
 assert.deepEqual(DAGBOEK_VRAGEN.find(v=>v.id==='stoelgang').velden,['toiletFreq','bristol']);
 assert.deepEqual(DAGBOEK_VRAGEN.find(v=>v.id==='training').velden,['training','trainingDetails']);
 assert.equal(DAGBOEK_VELDEN.length,27);assert.equal(new Set(DAGBOEK_VELDEN).size,27);
 // Zelfde velden als het formulier van voor versie 1.1.
 assert.deepEqual([...DAGBOEK_VELDEN].sort(),['gewicht','slaap','slaapScore','stappen','training','trainingDetails','energie','stemming','stress','ontbijt','lunch','diner','tussendoor','water','spierherstel','hrv','rhr','inslapen','doorslapen','wakker','helderheid','honger','bristol','toiletFreq','morningWood','cyclus','notities'].sort());
 // Een ochtenderectie vraag je niet aan een vrouw, een cyclus niet aan een man. Onbekend: alles blijft te kiezen.
 assert.equal(vragenVoor('vrouw').some(v=>v.id==='morningWood'),false);assert.equal(vragenVoor('vrouw').some(v=>v.id==='cyclus'),true);
 assert.equal(vragenVoor('man').some(v=>v.id==='cyclus'),false);assert.equal(vragenVoor(null).length,15);
});
test('vragen: een bewaarde lijst wordt opgekuist, geen lijst is geen keuze en een lege lijst wel',()=>{
 assert.deepEqual(dagboekVragenUit(['water','stress','water','iets']),['stress','water']);
 assert.deepEqual(dagboekVragenUit([]),[]);
 for(const geen of [null,undefined,'stress',{0:'stress'}])assert.equal(dagboekVragenUit(geen),null);
 assert.equal(geldigeDagboekVragen(['stress','water']),true);assert.equal(geldigeDagboekVragen([]),true);
 for(const fout of [['iets'],['stress','stress'],'stress',null])assert.equal(geldigeDagboekVragen(fout),false);
});
test('coach: extra vragen in een nieuwe doelenversie, al de rest van de vorige blijft staan',()=>{
 const vorige={target_kcal:2300,adherence:{workouts_per_week:3},beginscherm:{hoofddoel:'gewicht',klein:[]},authored_by:'client'};
 assert.deepEqual(metCoachVragen(vorige,['water','stress']),{target_kcal:2300,adherence:{workouts_per_week:3},beginscherm:{hoofddoel:'gewicht',klein:[]},dagboek_vragen:['stress','water']});
 assert.equal(vorige.authored_by,'client','de vorige versie blijft onaangeroerd');
 assert.deepEqual(metCoachVragen(null,[]),{dagboek_vragen:[]});
 assert.throws(()=>metCoachVragen(vorige,['iets']),fout=>fout.veld==='dagboek_vragen');
 assert.deepEqual(coachVragenVan({dagboek_vragen:['stress']}),['stress']);assert.deepEqual(coachVragenVan(null),[]);
});

// --- wat van het toestel komt ---------------------------------------------------------------------------------------
test('toestel: een veld is van het toestel zolang zijn waarde er nog staat',()=>{
 const data=voegGezondheidIn(null,{stappen:'6850',slaap:'7u10'},{bron:'health-connect',op:'x',datum:vandaag}).data;
 assert.deepEqual(uitToestelVan(data),{velden:['slaap','stappen'],bron:'health-connect'});
 assert.deepEqual(uitToestelVan({...data,slaap:'8u00'}),{velden:['stappen'],bron:'health-connect'});
 // Alles met de hand aangepast of gewist: dan is er ook geen bron meer.
 assert.deepEqual(uitToestelVan({...data,slaap:'8u00',stappen:''}),{velden:[],bron:null});
 assert.deepEqual(uitToestelVan({stappen:'5',...merk({stappen:'5'},'iets-anders')}),{velden:['stappen'],bron:null});
 for(const niets of [null,undefined,'tekst',{stappen:'5',[GEZONDHEID_MERK]:'kapot'}])assert.deepEqual(uitToestelVan(niets),{velden:[],bron:null});
});
test('ingevuld: enkel cijfers van het toestel is geen ingevulde dag',()=>{
 assert.equal(dagIngevuld({stappen:'6850',...merk({stappen:'6850'})}),false);
 assert.equal(dagIngevuld({stappen:'6850',energie:'8',...merk({stappen:'6850'})}),true);
 assert.equal(dagIngevuld({stappen:'9000',...merk({stappen:'6850'})}),true,'zelf aangepast');
 assert.equal(dagIngevuld({type:'daglog',datum:vandaag}),false);assert.equal(dagIngevuld({type:'daglog',notities:' '}),false);assert.equal(dagIngevuld(null),false);
});

// --- de kaart -------------------------------------------------------------------------------------------------------
test('kaart: de antwoorden van de dag, de week en het vorige gewicht',()=>{
 const kaart=dagboekKaart({datum:vandaag,vandaag,dagen:[
  dag('2026-12-22',{energie:8,slaap:'7u10',stappen:'6850',helderheid:'',onbekend:'x',...merk({slaap:'7u10',stappen:'6850'})}),
  dag('2026-12-21',{stappen:'9000',...merk({stappen:'9000'})}),dag('2026-12-20',{notities:'Rustige dag.'}),dag('2026-12-16',{energie:'6'}),dag('2026-12-15',{energie:'6'}),
 ],vorigGewicht:{datum:'2026-12-15',kg:81.6},trainingGelogd:true,geslacht:'anders'});
 assert.deepEqual(kaart,{
  datum:vandaag,vandaag,
  dag:{energie:8,slaap:'7u10',stappen:'6850'},uit_toestel:['slaap','stappen'],bron_toestel:'apple-gezondheid',
  week:[['2026-12-16',true],['2026-12-17',false],['2026-12-18',false],['2026-12-19',false],['2026-12-20',true],['2026-12-21',false],['2026-12-22',true]].map(([datum,ingevuld])=>({datum,ingevuld})),
  vorig_gewicht:{datum:'2026-12-15',kg:81.6},training_gelogd:true,vragen:[],geslacht:null,
 });
 // Een andere dag openen: de bolletjes blijven die van deze week.
 const gisteren=dagboekKaart({datum:'2026-12-20',vandaag,dagen:[dag('2026-12-20',{notities:'Rustige dag.'})]});
 assert.deepEqual(gisteren.dag,{notities:'Rustige dag.'});assert.equal(gisteren.week.at(-1).datum,vandaag);assert.equal(gisteren.training_gelogd,false);
});
test('kaart: zonder eigen keuze komen vragen vanzelf mee na vijf dagen zelf invullen in dertig dagen',()=>{
 const vul=(aantal,van,data)=>Array.from({length:aantal},(_,i)=>dag(dagErbij(vandaag,-van-i),data));
 const kaart=(dagen,extra={})=>dagboekKaart({datum:vandaag,vandaag,dagen,...extra}).vragen;
 assert.deepEqual(kaart(vul(5,1,{stress:'4',water:'2'})),[{id:'stress',door:'gebruik'},{id:'water',door:'gebruik'}]);
 assert.deepEqual(kaart(vul(4,1,{stress:'4'})),[],'vier dagen is te weinig');
 // Dag 30 telt nog mee, dag 31 niet.
 assert.deepEqual(kaart(vul(5,25,{stress:'4'})),[{id:'stress',door:'gebruik'}]);assert.deepEqual(kaart(vul(5,26,{stress:'4'})),[]);
 // Een vraag met twee velden telt één keer per dag; wat het toestel invulde telt niet.
 assert.deepEqual(kaart(vul(4,1,{toiletFreq:'1',bristol:'Type 4 - gladde slang (ideaal)'})),[]);
 assert.deepEqual(kaart([...vul(3,1,{toiletFreq:'1'}),...vul(2,5,{bristol:'Type 4 - gladde slang (ideaal)'})]),[{id:'stoelgang',door:'gebruik'}]);
 assert.deepEqual(kaart(vul(9,1,{rhr:'52',...merk({rhr:'52'})})),[]);assert.deepEqual(kaart(vul(9,1,{rhr:'52'})),[{id:'rhr',door:'gebruik'}]);
 // De eigen lijst wint van het gebruik, ook als ze leeg is.
 assert.deepEqual(kaart(vul(9,1,{stress:'4'}),{eigenVragen:['water']}),[{id:'water',door:'eigen'}]);
 assert.deepEqual(kaart(vul(9,1,{stress:'4'}),{eigenVragen:[]}),[]);
});
test('kaart: wat de coach vraagt staat eerst, en elke vraag één keer',()=>{
 const kaart=extra=>dagboekKaart({datum:vandaag,vandaag,doelData:{dagboek_vragen:['water','stress','morningWood','cyclus']},...extra}).vragen;
 assert.deepEqual(kaart({eigenVragen:['stemming','water','hrv'],geslacht:'man'}),[{id:'stress',door:'coach'},{id:'water',door:'coach'},{id:'morningWood',door:'coach'},{id:'stemming',door:'eigen'},{id:'hrv',door:'eigen'}]);
 // Ook een vraag van de coach geldt alleen voor wie ze bedoeld is.
 assert.deepEqual(kaart({geslacht:'vrouw'}).map(v=>v.id),['stress','water','cyclus']);
 // `training` blijft in de lijst staan als er al getraind is: de app toont ze dan niet, maar de keuze is niet weg.
 assert.deepEqual(dagboekKaart({datum:vandaag,vandaag,eigenVragen:['training'],trainingGelogd:true}).vragen,[{id:'training',door:'eigen'}]);
});
test('zonder verbinding: de kaart van een andere dag, met dezelfde vragen',()=>{
 const kaart={...dagboekKaart({datum:'2026-12-22',vandaag:'2026-12-22',dagen:[dag('2026-12-22',{energie:'8',gewicht:'81.3'}),dag('2026-12-18',{energie:'4'})],eigenVragen:['stress'],vorigGewicht:{datum:'2026-12-15',kg:81.6}})};
 assert.equal(kaartVoorDag(kaart,'2026-12-22','2026-12-22'),kaart,'dezelfde dag is de kaart zelf');
 const morgen=kaartVoorDag(kaart,'2026-12-23','2026-12-23');
 assert.deepEqual([morgen.dag,morgen.vragen,morgen.vorig_gewicht,morgen.afgeleid],[{},[{id:'stress',door:'eigen'}],{datum:'2026-12-22',kg:81.3},true]);
 assert.deepEqual(morgen.week.map(d=>[d.datum.slice(8),d.ingevuld]),[['17',false],['18',true],['19',false],['20',false],['21',false],['22',true],['23',false]]);
 // Een vroegere dag: het gewicht van later telt niet als vorige keer. Dezelfde dag, een dag later: de antwoorden blijven.
 assert.deepEqual(kaartVoorDag(kaart,'2026-12-17','2026-12-22').vorig_gewicht,{datum:'2026-12-15',kg:81.6});assert.equal(kaartVoorDag(kaart,'2026-12-14','2026-12-22').vorig_gewicht,null);
 const later=kaartVoorDag(kaart,'2026-12-22','2026-12-23');assert.deepEqual(later.dag,{energie:'8',gewicht:'81.3'});assert.equal(later.week.at(-1).datum,'2026-12-23');assert.equal('afgeleid' in later,false);
});

// --- losse antwoorden -----------------------------------------------------------------------------------------------
test('nakijken: antwoorden worden tekst zoals het formulier ze bewaarde, leeg wist',()=>{
 assert.deepEqual(controleerDagboek({energie:8,slaap:'7u10',gewicht:'81,3',stappen:'8.500',notities:'Goed geslapen, 7,5 uur.',water:1.5,stress:null,honger:'  ',toiletFreq:'2'}),
  {energie:'8',slaap:'7u10',gewicht:'81.3',stappen:'8500',notities:'Goed geslapen, 7,5 uur.',water:'1.5',stress:null,honger:null,toiletFreq:'2'});
 for(const [invoer,uit] of [['8,500','8500'],['8 500','8500'],['12.345','12345'],[8500,'8500'],['850','850']])assert.equal(controleerDagboek({stappen:invoer}).stappen,uit,String(invoer));
});
test('nakijken: een fout zegt wat je moet typen, in de taal van de app',()=>{
 const weigert=(velden,veld,bericht,taal)=>assert.throws(()=>controleerDagboek(velden,{taal}),fout=>fout instanceof LogFout&&fout.veld===veld&&(!bericht||fout.message===bericht),JSON.stringify(velden));
 weigert({gewicht:'813'},'gewicht','Typ je gewicht in kg, bijvoorbeeld 81,3.');weigert({gewicht:'veel'},'gewicht');
 weigert({gewicht:19},'gewicht','Enter your weight in kg, for example 81.3.','en');
 for(const fout of ['8.5',-3,300000,'veel'])weigert({stappen:fout},'stappen');
 weigert({energie:11},'energie','Kies een cijfer van 1 tot 10.');weigert({slaapScore:101},'slaapScore');weigert({hrv:Number.NaN},'hrv');
 weigert({notities:'x'.repeat(2001)},'notities','Je tekst is te lang. Hou het onder 2.000 tekens.');
 for(const waarde of [true,['8'],{a:1}])weigert({energie:waarde},'energie');
 weigert({slaap_min:430},'slaap_min','Onbekend veld: slaap_min.');weigert({[GEZONDHEID_MERK]:{velden:{}}},GEZONDHEID_MERK);weigert({type:'x'},'type');
 for(const niets of [null,undefined,{},[],'tekst'])weigert(niets,'velden','Er is niets om te bewaren.');
});
test('invoegen: enkel die velden veranderen, het merkteken van het toestel blijft',()=>{
 const bestaand={type:'daglog',datum:vandaag,stappen:'6850',energie:'6',oud:'iets',...merk({stappen:'6850'})};
 const uit=voegDagboekIn(bestaand,{energie:'8',slaap:'7u10'},{datum:vandaag});
 assert.deepEqual(uit,{data:{...bestaand,energie:'8',slaap:'7u10'},gewijzigd:['energie','slaap']});assert.equal(bestaand.energie,'6');
 assert.deepEqual(voegDagboekIn(bestaand,{energie:null,stress:null},{datum:vandaag}).gewijzigd,['energie']);
 assert.equal('energie' in voegDagboekIn(bestaand,{energie:null},{datum:vandaag}).data,false);
 // Hetzelfde nog eens (een getal en tekst zijn gelijk), of iets wissen wat er niet was: niets te schrijven.
 assert.equal(voegDagboekIn({energie:8},{energie:'8',stress:null},{datum:vandaag}).data,null);
 assert.deepEqual(voegDagboekIn(null,{energie:'8'},{datum:vandaag}).data,{type:'daglog',datum:vandaag,energie:'8'});
});

// --- de server ------------------------------------------------------------------------------------------------------
const maak=db=>createLogHandler({userClientForToken:db.userClientForToken,now:()=>NU});
const lees=(db,vraag='')=>vraagRoute(maak(db),`/api/v2/log/dagboek-kaart${vraag}`);
const zet=(db,body,opties)=>vraagRoute(maak(db),'/api/v2/log/dagboek',{body,...opties});

test('server: de kaart komt uit het logboek, de doelenrij van vandaag en het account',async()=>{
 const db=nepDatabank({ik,metadata:{dagboek_vragen:['water','stress']},tabellen:{
  daily_logs:[dag('2026-12-22',{energie:'8',stappen:'6850',...merk({stappen:'6850'})}),dag('2026-11-01',{gewicht:'82,9'}),dag('2026-12-10',{gewicht:'81.9'})],
  body_metrics:[{log_date:'2026-12-15',data:{weight:81.64}},{log_date:'2026-12-22',data:{weight:81.1}},{log_date:'2026-12-18',data:{waist_cm:92}}],
  workout_logs:[{log_date:'2026-12-22',data:{sets:[]}}],klant_kenmerken:[{geslacht:'man'}],
  targets:[{valid_from:'2026-01-01',data:{dagboek_vragen:['hrv']}},{valid_from:'2026-12-01',data:{dagboek_vragen:['stress','cyclus']}},{valid_from:'2027-01-01',data:{dagboek_vragen:['rhr']}}],
 }});
 const antwoord=await lees(db,`?datum=${vandaag}&vandaag=${vandaag}`);
 assert.equal(antwoord.status,200);assert.equal(antwoord.kop['Cache-Control'],'no-store');
 assert.deepEqual(antwoord.body.data,{
  datum:vandaag,vandaag,dag:{energie:'8',stappen:'6850'},uit_toestel:['stappen'],bron_toestel:'apple-gezondheid',
  week:Array.from({length:7},(_,i)=>({datum:dagErbij(vandaag,i-6),ingevuld:i===6})),
  vorig_gewicht:{datum:'2026-12-15',kg:81.6},training_gelogd:true,vragen:[{id:'stress',door:'coach'},{id:'water',door:'eigen'}],geslacht:'man',
 });
 // Een oude dag, buiten de dertig dagen: haar antwoorden, en de weging daarvoor.
 const oud=await lees(db,`?datum=2026-11-01&vandaag=${vandaag}`);
 assert.deepEqual(oud.body.data.dag,{gewicht:'82,9'});assert.equal(oud.body.data.vorig_gewicht,null);assert.equal(oud.body.data.training_gelogd,false);
 // Een weging uit het dagboek telt ook, als ze de laatste is. Zonder datum: vandaag, op de server.
 assert.deepEqual((await lees(db,'?datum=2026-12-12&vandaag=2026-12-22')).body.data.vorig_gewicht,{datum:'2026-12-10',kg:81.9});
 assert.equal((await lees(db)).body.data.datum,vandaag);
});
test('server: een nieuwe klant krijgt een lege kaart, een foute datum een duidelijke fout',async()=>{
 const leegDb=nepDatabank({ik}),antwoord=await lees(leegDb,`?vandaag=${vandaag}`);
 assert.deepEqual([antwoord.status,antwoord.body.data.dag,antwoord.body.data.vragen,antwoord.body.data.vorig_gewicht,antwoord.body.data.geslacht],[200,{},[],null,null]);
 for(const [vraag,veld] of [['?datum=2026-13-01','datum'],['?vandaag=gisteren','vandaag']]){const fout=await lees(leegDb,vraag);assert.deepEqual([fout.status,fout.body.error.code,fout.body.error.veld],[400,'VALIDATION',veld]);}
 assert.equal((await lees(leegDb,'?user_id=x')).status,400);
 assert.equal((await vraagRoute(maak(leegDb),'/api/v2/log/dagboek-kaart',{token:null})).status,401);
 const stuk=await lees(nepDatabank({ik,fout:{tabel:'daily_logs'}}));assert.deepEqual([stuk.status,stuk.body.error.message],[502,'Gegevens ophalen is mislukt. Probeer opnieuw.']);
});
test('server: een coach ziet de kaart van zijn klant, zonder diens eigen keuzes; van een vreemde niets',async()=>{
 const tabellen={daily_logs:[{...dag(vandaag,{energie:'4'}),user_id:klant},{...dag(vandaag,{energie:'9'}),user_id:vreemd}],klant_kenmerken:[{user_id:klant,geslacht:'man'}]};
 const db=nepDatabank({ik,rol:'coach',klanten:[klant],metadata:{dagboek_vragen:['water']},tabellen});
 const kaart=(await lees(db,`?user_id=${klant}&vandaag=${vandaag}`)).body.data;
 assert.deepEqual([kaart.dag,kaart.vragen,kaart.geslacht],[{energie:'4'},[],null]);
 assert.deepEqual((await lees(db,`?user_id=${vreemd}&vandaag=${vandaag}`)).body.data.dag,{});
});

test('server: losse antwoorden bewaren laat de rest van de dag staan',async()=>{
 const db=nepDatabank({ik,tabellen:{daily_logs:[dag(vandaag,{stappen:'6850',notities:'Rustig.',...merk({stappen:'6850'})})]}});
 const eerste=await zet(db,{log_date:vandaag,velden:{energie:8,slaap:'7u10'}});
 assert.equal(eerste.status,200);
 assert.deepEqual(eerste.body.data.data,{type:'daglog',datum:vandaag,stappen:'6850',notities:'Rustig.',...merk({stappen:'6850'}),energie:'8',slaap:'7u10'});
 assert.deepEqual(Object.keys(eerste.body.data).sort(),['data','id','log_date','updated_at','user_id']);
 // Opnieuw sturen verandert niets en schrijft niets.
 const schrijft=()=>db.aanroepen.filter(a=>a.soort!=='select').length,voor=schrijft();
 assert.deepEqual((await zet(db,{log_date:vandaag,velden:{energie:'8',slaap:'7u10'}})).body.data,eerste.body.data);assert.equal(schrijft(),voor);
 // Wissen met null of een lege tekst.
 const gewist=await zet(db,{log_date:vandaag,velden:{energie:null,notities:''}});
 assert.deepEqual(gewist.body.data.data,{type:'daglog',datum:vandaag,stappen:'6850',...merk({stappen:'6850'}),slaap:'7u10'});
 assert.equal(db.inhoud.daily_logs.length,1);
});
test('server: een dag die er nog niet was, komt erbij; enkel wissen maakt geen lege dag',async()=>{
 const db=nepDatabank({ik});
 const leegGelaten=await zet(db,{log_date:'2026-12-21',velden:{energie:null}});
 assert.deepEqual(leegGelaten.body,{ok:true,data:{id:null,user_id:ik,log_date:'2026-12-21',data:{},updated_at:null}});assert.equal(db.inhoud.daily_logs.length,0);
 const nieuw=await zet(db,{log_date:'2026-12-21',velden:{energie:6}});
 assert.deepEqual(nieuw.body.data.data,{type:'daglog',datum:'2026-12-21',energie:'6'});assert.ok(nieuw.body.data.id);
});
test('server: twee toestellen tegelijk: geen van beide antwoorden gaat verloren',async()=>{
 // Vlak voor het schrijven bewaart een ander toestel iets op dezelfde dag, twee keer na elkaar.
 const ander=(veld,waarde,dan)=>(rijen,stempel)=>{const rij=rijen.find(r=>r.log_date===vandaag);rij.data={...rij.data,[veld]:waarde};rij.updated_at=stempel();return dan;};
 const db=nepDatabank({ik,tabellen:{daily_logs:[dag(vandaag,{energie:'6'})]},voorSchrijven:ander('stappen','4000',ander('slaap','7u10'))});
 assert.deepEqual((await zet(db,{log_date:vandaag,velden:{stress:3}})).body.data.data,{type:'daglog',datum:vandaag,energie:'6',stappen:'4000',slaap:'7u10',stress:'3'});
 // De dag bestaat nog niet, en een ander toestel maakt ze net aan.
 const maakt=nepDatabank({ik,voorSchrijven:(rijen,stempel)=>{rijen.push({id:7,user_id:ik,log_date:vandaag,updated_at:stempel(),data:{type:'daglog',datum:vandaag,stappen:'4000'}});}});
 assert.deepEqual((await zet(maakt,{log_date:vandaag,velden:{stress:3}})).body.data.data,{type:'daglog',datum:vandaag,stappen:'4000',stress:'3'});assert.equal(maakt.inhoud.daily_logs.length,1);
 // Blijft het drie keer botsen, dan volgt een fout en is er niets half bewaard.
 const altijd=(rijen,stempel)=>{rijen[0].updated_at=stempel();return altijd;};
 const vast=nepDatabank({ik,tabellen:{daily_logs:[dag(vandaag,{energie:'6'})]},voorSchrijven:altijd}),fout=await zet(vast,{log_date:vandaag,velden:{stress:3}});
 assert.deepEqual([fout.status,fout.body.error],[409,{code:'WRITE_UNCONFIRMED',message:'Je dagboek is niet bewaard. Probeer opnieuw.'}]);assert.equal(vast.inhoud.daily_logs[0].data.stress,undefined);
});
test('server: onzin wordt geweigerd voor er iets geschreven is',async()=>{
 const db=nepDatabank({ik,tabellen:{daily_logs:[dag(vandaag,{energie:'6'})]}});
 const weigert=async(body,veld,status=400)=>{const uit=await zet(db,body);assert.equal(uit.status,status,JSON.stringify(body));if(veld)assert.equal(uit.body.error.veld,veld);return uit.body.error.message;};
 assert.equal(await weigert({log_date:vandaag,velden:{gewicht:813}},'gewicht'),'Typ je gewicht in kg, bijvoorbeeld 81,3.');
 assert.equal(await weigert({log_date:vandaag,velden:{gewicht:813},taal:'en'},'gewicht'),'Enter your weight in kg, for example 81.3.');
 await weigert({log_date:vandaag,velden:{energie:8,[GEZONDHEID_MERK]:{bron:'nep',velden:{}}}},GEZONDHEID_MERK);
 await weigert({log_date:vandaag,velden:{iets:8}},'iets');await weigert({log_date:vandaag},'velden');await weigert({log_date:vandaag,velden:[]},'velden');
 await weigert({log_date:'2026-02-30',velden:{energie:8}},'log_date');await weigert({velden:{energie:8}},'log_date');await weigert({log_date:'2026-12-24',velden:{energie:8}},'log_date');
 assert.equal(db.inhoud.daily_logs[0].data.energie,'6');assert.equal(db.aanroepen.filter(a=>a.soort!=='select').length,0);
 // Morgen mag: een toestel op reis kan al een dag verder zijn.
 assert.equal((await zet(db,{log_date:'2026-12-23',velden:{energie:8}})).status,200);
 // Zelfde aanmelding en methode als de andere acties, en voor een ander schrijven mag enkel een coach.
 assert.equal((await zet(db,{log_date:vandaag,velden:{energie:8}},{token:'fout'})).status,401);
 assert.equal((await vraagRoute(maak(db),'/api/v2/log/dagboek')).status,405);
 await weigert({log_date:vandaag,velden:{energie:8},user_id:klant},undefined,403);
 const coach=nepDatabank({ik,rol:'coach',klanten:[klant]}),voorKlant=await zet(coach,{log_date:vandaag,velden:{energie:8},user_id:klant});
 assert.equal(voorKlant.body.data.user_id,klant);
});
