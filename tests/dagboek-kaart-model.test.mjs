// Het Dagboek als één kaart (22/12/2026, nummers 15, 14 en 24): de regels, zonder pagina en zonder netwerk.
import test from 'node:test';
import assert from 'node:assert/strict';
import {isStand} from '../assets/ui/mdktje-standen.js';
import {controleerLog} from '../assets/services/log-regels.js';
import {DAGBOEK_VRAGEN} from '../assets/services/dagboek-vragen.js';
import {duurTekst} from '../assets/services/gezondheid-regels.js';
import {sleepHours} from '../assets/features/coach/client-progress-model.js';
import {gebruikTaal} from '../assets/ui/taal.js';
import * as m from '../assets/features/client/dagboek-kaart-model.js';

const VANDAAG='2026-12-22';
const kaart=(extra={})=>({...m.legeKaart({datum:VANDAAG,vandaag:VANDAAG}),...extra});
const rij=(id,k,opties)=>m.rijVan({...m.vraagVan(id),door:(k.vragen||[]).find(v=>v.id===id)?.door},k,opties);

test('vijf standen in het veld energie, en een cijfer van vroeger wordt naar boven afgerond',()=>{
 assert.deepEqual(m.STANDEN.map(s=>[s.naam,s.waarde]),[['Uitgeput',2],['Moe',4],['Gaat wel',6],['Goed',8],['Topfit',10]]);
 for(const stand of m.STANDEN)assert.ok(isStand(stand.figuur),stand.figuur);
 assert.deepEqual([1,2,3,4,5,6,7,8,9,10].map(n=>m.standVan(n).naam),['Uitgeput','Uitgeput','Moe','Moe','Gaat wel','Gaat wel','Goed','Goed','Topfit','Topfit']);
 assert.equal(m.standVan('7').naam,'Goed');assert.equal(m.standVan('7,5').naam,'Goed');assert.equal(m.standVan(0).naam,'Uitgeput');
 for(const leeg of ['',null,undefined,'goed'])assert.equal(m.standVan(leeg),null);
});

test('getallen: komma en punt zijn hetzelfde, een heel getal mag een punt tussen de duizendtallen hebben',()=>{
 assert.deepEqual(['81,3','81.3',81.3,' 76,5 ','0'].map(m.leesGetal),[81.3,81.3,81.3,76.5,0]);
 assert.deepEqual(['','veel','8,5,1','1.234,5',null,NaN].map(m.leesGetal),[null,null,null,null,null,null]);
 assert.deepEqual(['8500','8.500','8 500','8,500','12.345','0'].map(m.leesGeheel),[8500,8500,8500,8500,12345,0]);
 assert.deepEqual(['8,5','85.00.0','veel',''].map(m.leesGeheel),[null,null,null,null]);
});

test('slaap: een duur wordt gelezen, vrije tekst van vroeger blijft staan zoals ze is',()=>{
 for(const [tekst,minuten] of [['7u10',430],['7 uur 10',430],['7u',420],['7u00',420],['7u05',425],['7,5',450],['7.5u',450],['7h10',430],['7 10',430],['8',480],['24u',1440]])assert.equal(m.leesSlaap(tekst),minuten,tekst);
 for(const tekst of ['7u, 23u-06u','450','123','7u75','25u','24u10','slecht','',null])assert.equal(m.leesSlaap(tekst),null,String(tekst));
 assert.equal(m.slaapTekst(430),'7u10');
 for(const minuten of [0,5,60,425,430,599,1440]){assert.equal(m.slaapTekst(minuten),duurTekst(minuten),'zelfde schrijfwijze als het toestel');assert.equal(m.leesSlaap(m.slaapTekst(minuten)),minuten);}
 // De coach leest dezelfde uren uit wat hier bewaard wordt.
 assert.equal(sleepHours({slaap:m.slaapTekst(450)}),7.5);
 assert.equal(m.toonSlaap('7u10'),'7 u 10');assert.equal(m.toonSlaap('7u05'),'7 u 05');assert.equal(m.toonSlaap('7u00'),'7 u');
 assert.equal(m.toonSlaap('7u, 23u-06u'),'7u, 23u-06u');
});

test('de vragen: de ids en de velden van het contract, elk veld aanvaard door de server',()=>{
 assert.deepEqual(m.EXTRA_VRAGEN.map(v=>v.id),['stemming','stress','inslapen','doorslapen','wakker','slaapScore','water','honger','spierherstel','stoelgang','morningWood','cyclus','rhr','hrv','training']);
 assert.deepEqual(m.vraagVan('stoelgang').velden.map(v=>v.veld),['toiletFreq','bristol']);
 assert.deepEqual(m.vraagVan('training').velden.map(v=>v.veld),['training','trainingDetails']);
 assert.deepEqual(m.VASTE_VRAGEN.map(v=>v.id),['slaap','stappen','gewicht']);assert.equal(m.COACH_VRAAG.id,'notities');
 assert.equal(m.vraagVan('bestaat-niet'),null);
 // Dezelfde lijst als die van de server en de coach: volgorde, kopje, velden, en voor wie een vraag niet is.
 const kern=v=>({id:v.id,groep:v.groep.toLowerCase(),velden:v.velden.map(veld=>veld.veld??veld),nietVoor:v.nietVoor??null});
 assert.deepEqual(m.EXTRA_VRAGEN.map(kern),DAGBOEK_VRAGEN.map(kern));
 for(const vraag of [...m.VASTE_VRAGEN,...m.EXTRA_VRAGEN,m.COACH_VRAAG])for(const veld of vraag.velden){
  if(veld.soort==='getal'||veld.soort==='geheel'){
   for(const grens of [veld.min,veld.max]){const {waarde}=m.waardeUitInvoer(veld,String(grens));assert.equal(waarde,String(grens));controleerLog('daily_logs',{[veld.veld]:waarde});}
   assert.throws(()=>controleerLog('daily_logs',{[veld.veld]:String(veld.max+1)}),undefined,`${veld.veld}: de grens is die van de server`);
   assert.match(veld.fout,/^Typ .*bijvoorbeeld .*\.$/);
  }
  if(veld.soort==='keuze')for(const keuze of veld.keuzes)controleerLog('daily_logs',{[veld.veld]:keuze});
 }
});

test('de vaste antwoorden blijven letter voor letter wat het oude formulier bewaarde',()=>{
 const keuzes=id=>m.vraagVan(id).velden.find(v=>v.soort==='keuze').keuzes;
 assert.deepEqual(keuzes('inslapen'),['Minder dan 15 minuten','15 tot 30 minuten','Meer dan 30 minuten','Uren wakker gelegen']);
 assert.deepEqual(keuzes('doorslapen'),['Niet wakker geworden','1x kort wakker','Meermaals wakker','Lang wakker gelegen']);
 assert.deepEqual(keuzes('wakker'),['Energiek zonder alarm','Energiek met alarm','Suf','Meerdere alarms en koffie nodig']);
 assert.deepEqual(keuzes('training'),['Ja, krachttraining','Ja, cardio','Ja, andere sport','Nee, rustdag','Nee, geen tijd of energie']);
 assert.deepEqual(keuzes('stoelgang'),['Type 1 - harde keuteltjes','Type 2 - knobbelige worst','Type 3 - worst met barsten','Type 4 - gladde slang (ideaal)','Type 5 - zachte stukjes','Type 6 - pluizig','Type 7 - waterig']);
 assert.deepEqual(keuzes('morningWood'),['Ja','Nee','Soms']);
});

test('wat er op de kaart staat: de volgorde van de server, niet wat niet geldt, geen training als er al een gelogd is',()=>{
 const vragen=[{id:'stress',door:'coach'},{id:'morningWood',door:'eigen'},{id:'cyclus',door:'eigen'},{id:'onbekend',door:'eigen'},{id:'training',door:'eigen'}];
 const ids=extra=>m.extraRijen(kaart({vragen,...extra})).map(v=>v.id);
 assert.deepEqual(ids({geslacht:'man'}),['stress','morningWood','training']);
 assert.deepEqual(ids({geslacht:'vrouw'}),['stress','cyclus','training']);
 assert.deepEqual(ids({geslacht:null}),['stress','morningWood','cyclus','training']);
 assert.deepEqual(ids({geslacht:'man',training_gelogd:true}),['stress','morningWood']);
 assert.equal(m.extraRijen(kaart({vragen}))[0].door,'coach');
 assert.deepEqual(m.extraRijen(kaart({vragen:null})),[]);
 const groepen=geslacht=>m.keuzesPerGroep(geslacht).map(g=>[g.groep,g.vragen.map(v=>v.naam)]);
 assert.deepEqual(groepen('man'),[['Hoofd',['Stemming','Stress']],['Slaap',['Inslapen','Doorslapen','Wakker worden','Slaapscore']],['Lichaam',['Water','Honger','Spierherstel','Stoelgang','Ochtenderectie']],['Hartslag',['In rust','Variatie (HRV)']],['Training',['Iets anders dan je schema']]]);
 assert.deepEqual(groepen('vrouw')[2][1],['Water','Honger','Spierherstel','Stoelgang','Cyclus']);
});

test('aan en uit tikken bewaart de volledige lijst, en raakt nooit aan wat de coach vraagt',()=>{
 const vragen=[{id:'stress',door:'coach'},{id:'water',door:'gebruik'}];
 // Nog geen eigen lijst: wat de klant al gebruikte, gaat mee; de vraag van de coach niet.
 assert.deepEqual(m.wisselVraag({eigen:null,vragen,id:'stemming'}),['stemming','water']);
 assert.deepEqual(m.wisselVraag({eigen:null,vragen,id:'water'}),[]);
 // Met een eigen lijst telt die, in vaste volgorde en zonder wat deze app niet kent.
 assert.deepEqual(m.wisselVraag({eigen:['water','later-iets'],vragen,id:'stemming'}),['stemming','water']);
 assert.deepEqual(m.wisselVraag({eigen:['stemming','water'],vragen,id:'water'}),['stemming']);
 assert.deepEqual(m.vragenNaKeuze({eigen:['water','stemming','stress'],vragen}),[{id:'stress',door:'coach'},{id:'stemming',door:'eigen'},{id:'water',door:'eigen'}],'eerst de coach, zoals de server');
 assert.deepEqual(m.vragenNaKeuze({eigen:[],vragen}),[{id:'stress',door:'coach'}]);
});

test('een rij van de kaart: het antwoord rechts, en klein eronder waar het vandaan komt of wie het vraagt',()=>{
 const k=kaart({dag:{slaap:'7u10',stappen:'4210',rhr:'52',hrv:'48.4'},uit_toestel:['slaap','stappen'],bron_toestel:'apple-gezondheid',vorig_gewicht:{datum:'2026-12-15',kg:81.6},vragen:[{id:'stress',door:'coach'},{id:'stoelgang',door:'eigen'},{id:'honger',door:'coach'}]});
 assert.deepEqual(rij('slaap',k),{id:'slaap',naam:'Slaap',onder:'Uit Apple Gezondheid',eigenTekst:false,waarde:'7 u 10',vulIn:''});
 assert.deepEqual(rij('stappen',k),{id:'stappen',naam:'Stappen',onder:'Uit Apple Gezondheid',eigenTekst:false,waarde:'4.210',vulIn:''});
 assert.equal(rij('slaap',{...k,bron_toestel:'health-connect'}).onder,'Uit Health Connect');
 assert.deepEqual(rij('gewicht',k),{id:'gewicht',naam:'Gewicht',onder:'Vorige keer 81,6 kg',eigenTekst:false,waarde:'',vulIn:'Vul in'});
 assert.equal(rij('gewicht',k,{gewichtVerborgen:true}).onder,'','wie zijn gewicht verbergt, ziet het hier ook niet');
 assert.deepEqual([rij('gewicht',{...k,dag:{gewicht:'81.3'}}).waarde,rij('gewicht',{...k,dag:{gewicht:'81.3'}}).onder],['81,3 kg','']);
 assert.deepEqual([rij('stress',k).onder,rij('stress',k).vulIn],['Gevraagd door je coach','Vul in']);
 assert.equal(rij('stress',{...k,dag:{stress:'7'}}).waarde,'7 op 10');
 assert.equal(rij('rhr',k).naam,'Hartslag in rust');assert.equal(rij('rhr',k).waarde,'52 per minuut');assert.equal(rij('hrv',k).waarde,'48,4 ms');
 assert.equal(rij('stoelgang',{...k,dag:{toiletFreq:'2',bristol:'Type 4 - gladde slang (ideaal)'}}).waarde,'2 keer, type 4');
 assert.equal(rij('stoelgang',{...k,dag:{toiletFreq:'1'}}).waarde,'1 keer');
 assert.equal(rij('stoelgang',{...k,dag:{bristol:'Type 4 - gladde slang (ideaal)'}}).waarde,'Type 4');
 // Wat je zelf schrijft, staat onder het woord.
 assert.deepEqual([rij('notities',k).vulIn,rij('honger',k).vulIn,rij('honger',k).onder],['Schrijf','Vul in','Gevraagd door je coach']);
 assert.deepEqual(rij('notities',{...k,dag:{notities:' Slecht geslapen. '}}),{id:'notities',naam:'Iets voor je coach',onder:'Slecht geslapen.',eigenTekst:true,waarde:'',vulIn:''});
 assert.deepEqual([rij('training',{...k,dag:{training:'Ja, cardio',trainingDetails:'5 km gelopen'}}).waarde,rij('training',{...k,dag:{training:'Ja, cardio',trainingDetails:'5 km gelopen'}}).onder],['Ja, cardio','5 km gelopen']);
 assert.equal(rij('training',{...k,dag:{training:'Nee, rustdag',trainingDetails:'5 km gelopen'}}).onder,'','de uitleg hoort bij een Ja');
 // Een antwoord van vroeger dat nergens meer in past, blijft leesbaar.
 assert.equal(rij('stress',{...k,dag:{stress:'veel'}}).waarde,'veel');assert.equal(rij('gewicht',{...k,dag:{gewicht:'rond de 80'}}).waarde,'rond de 80 kg');
});

test('wat er getypt wordt: bewaard zoals vroeger, en een fout zegt wat je moet typen',()=>{
 const veld=id=>m.vraagVan(id).velden[0];
 assert.deepEqual(m.waardeUitInvoer(veld('gewicht'),'81,3'),{waarde:'81.3'});
 assert.deepEqual(m.waardeUitInvoer(veld('gewicht'),''),{waarde:null},'een leeg vak wist het antwoord');
 for(const fout of ['19','401','abc','81,3,1'])assert.deepEqual(m.waardeUitInvoer(veld('gewicht'),fout),{fout:'Typ je gewicht in kg, bijvoorbeeld 81,3.'},fout);
 assert.deepEqual([m.waardeUitInvoer(veld('gewicht'),'20'),m.waardeUitInvoer(veld('gewicht'),'400')],[{waarde:'20'},{waarde:'400'}]);
 assert.deepEqual(m.waardeUitInvoer(veld('stappen'),'8.500'),{waarde:'8500'});assert.ok(m.waardeUitInvoer(veld('stappen'),'8,5').fout);
 const slaap=veld('slaap');
 assert.deepEqual(m.waardeUitInvoer(slaap,{uur:'7',min:'10'}),{waarde:'7u10'});assert.deepEqual(m.waardeUitInvoer(slaap,{uur:'7',min:''}),{waarde:'7u00'});
 assert.deepEqual(m.waardeUitInvoer(slaap,{uur:'7,5',min:''}),{waarde:'7u30'});assert.deepEqual(m.waardeUitInvoer(slaap,{uur:'',min:'45'}),{waarde:'0u45'});
 assert.deepEqual(m.waardeUitInvoer(slaap,{uur:'',min:''}),{waarde:null});
 for(const invoer of [{uur:'25',min:''},{uur:'7',min:'75'},{uur:'24',min:'10'},{uur:'0',min:'0'},{uur:'x',min:'1'}])assert.equal(m.waardeUitInvoer(slaap,invoer).fout,slaap.fout,JSON.stringify(invoer));
 assert.deepEqual(m.waardeUitInvoer(m.COACH_VRAAG.velden[0],'  Slecht geslapen.  '),{waarde:'Slecht geslapen.'});
 assert.equal(m.waardeUitInvoer(m.COACH_VRAAG.velden[0],'a'.repeat(3000)).waarde.length,2000);
});

test('wat nog op dit toestel wacht, ligt over de kaart van de server',()=>{
 const server=kaart({dag:{type:'daglog',slaap:'7u10',stappen:'4210',notities:'Oud'},uit_toestel:['slaap','stappen'],bron_toestel:'apple-gezondheid'});
 const na=m.metWachtendeVelden(server,{[VANDAAG]:{energie:'8',slaap:'6u30',notities:null},'2026-12-20':{energie:'4'},'2026-12-01':{energie:'2'}});
 assert.deepEqual(na.dag,{type:'daglog',slaap:'6u30',stappen:'4210',energie:'8'});
 assert.deepEqual(na.uit_toestel,['stappen'],'wat je zelf aanpast, is niet meer van het toestel');
 assert.deepEqual(na.week.filter(d=>d.ingevuld).map(d=>d.datum),['2026-12-20',VANDAAG]);
 assert.deepEqual(server.dag.notities,'Oud','de kaart van de server verandert niet');
 assert.deepEqual(m.metWachtendeVelden(server,{}),server);
 // Alleen cijfers van het toestel: de dag telt niet als ingevuld.
 assert.equal(m.isIngevuld({type:'daglog',datum:VANDAAG,slaap:'7u10',_gezondheid:{bron:'x'}},['slaap']),false);
 assert.equal(m.isIngevuld({slaap:'7u10'},[]),true);assert.equal(m.isIngevuld({energie:''},[]),false);
 // Wie zijn enige antwoord wist, heeft de dag niet meer ingevuld.
 const leeg=m.metWachtendeVelden(kaart({dag:{energie:'8'},week:[{datum:VANDAAG,ingevuld:true}]}),{[VANDAAG]:{energie:null}});
 assert.equal(leeg.week[0].ingevuld,false);
});

test('zonder verbinding en zonder kopie: een lege kaart met de laatste zeven dagen',()=>{
 const k=m.legeKaart({datum:'2026-12-20',vandaag:VANDAAG});
 assert.deepEqual(k.week.map(d=>d.datum),['2026-12-16','2026-12-17','2026-12-18','2026-12-19','2026-12-20','2026-12-21','2026-12-22']);
 assert.equal(k.datum,'2026-12-20');assert.deepEqual(k.dag,{});assert.deepEqual(m.extraRijen(k),[]);
 assert.deepEqual(m.zevenDagen('2027-01-02')[0],'2026-12-27');
 assert.equal(m.dagVanToestel(new Date(2026,0,5,23,59)),'2026-01-05');
 for(const goed of ['2026-12-22','2024-02-29'])assert.equal(m.isDatum(goed),true);
 for(const fout of ['2026-02-30','22-12-2026','',null,'2026-12-22T10:00'])assert.equal(m.isDatum(fout),false,String(fout));
});

test('datums voluit, met het jaar enkel als het een ander jaar is',()=>{
 assert.equal(m.toonDag(VANDAAG,VANDAAG),'Dinsdag 22 december');assert.equal(m.toonDag('2025-12-31',VANDAAG),'Woensdag 31 december 2025');
 assert.equal(m.toonDatum('2026-12-15',VANDAAG),'15 december');assert.equal(m.toonDatum('2025-12-15',VANDAAG),'15 december 2025');
 assert.deepEqual(m.zevenDagen(VANDAAG).map(m.korteWeekdag),['wo','do','vr','za','zo','ma','di']);
});

test('een concept van het oude formulier: alleen wat op de server nog niet staat',()=>{
 const payload={type:'daglog',datum:VANDAAG,energie:'7',gewicht:'81.3',ontbijt:'2 eieren',notities:'  ',stappen:'',helderheid:'6',onzin:'x',slaap:'7u'};
 assert.deepEqual(m.veldenUitConcept(payload,{slaap:'6u30'}),{gewicht:'81.3',energie:'7',ontbijt:'2 eieren',helderheid:'6'});
 assert.deepEqual(m.veldenUitConcept(null,{}),{});assert.deepEqual(m.veldenUitConcept({energie:{}},{}),{});
});

test('in het Engels: punt en komma wisselen, bewaard blijft Nederlands',async()=>{
 try{
  await gebruikTaal('en');
  const k=kaart({dag:{slaap:'7u10',stappen:'4210',gewicht:'81.3',doorslapen:'1x kort wakker'},uit_toestel:['slaap'],bron_toestel:'apple-gezondheid',vragen:[{id:'doorslapen',door:'eigen'}]});
  assert.equal(rij('slaap',k).waarde,'7 h 10');assert.equal(rij('stappen',k).waarde,'4,210');assert.equal(rij('gewicht',k).waarde,'81.3 kg');
  assert.equal(rij('doorslapen',k).waarde,'Awake briefly once');assert.equal(rij('slaap',k).onder,'From Apple Health');
  assert.equal(m.toonDag(VANDAAG),'Tuesday 22 December');assert.deepEqual(m.zevenDagen(VANDAAG).map(m.korteWeekdag),['wed','thu','fri','sat','sun','mon','tue']);
  assert.deepEqual(m.waardeUitInvoer(m.vraagVan('stappen').velden[0],'8,500'),{waarde:'8500'});
  assert.equal(m.vraagVan('doorslapen').velden[0].keuzes[1],'1x kort wakker');
 }finally{await gebruikTaal('nl');}
});
