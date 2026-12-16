import test from 'node:test';
import assert from 'node:assert/strict';
import {reeksVan,periodeVan,lijnVan,padenVan,maandagVan,wekenVan,dagTerug,dagenTussen,VELDEN} from '../assets/features/client/progressie-model.js';

// De pagina Progressie (24/11/2026): gewicht en lichaamssamenstelling als reeks, het verschil over een periode,
// de plaats van de punten in de grafiek en het aantal trainingen per week.
const vandaag='2026-11-24';
const rij=(log_date,data)=>({log_date,data});

test('een reeks heeft één waarde per dag, oudste eerst; een meting wint van het dagboek van dezelfde dag',()=>{
 const reeks=reeksVan('gewicht',{
  dagboek:[rij('2026-11-20',{gewicht:'82,4'}),rij('2026-11-22',{gewicht:'81.9'}),rij('2026-11-24',{gewicht:'81,5'})],
  metingen:[rij('2026-11-22',{weight:81.2}),rij('2026-11-10',{gewicht_kg:83})],
 },vandaag);
 assert.deepEqual(reeks,[{datum:'2026-11-10',waarde:83,bron:'meting'},{datum:'2026-11-20',waarde:82.4,bron:'dagboek'},{datum:'2026-11-22',waarde:81.2,bron:'meting'},{datum:'2026-11-24',waarde:81.5,bron:'dagboek'}]);
});

test('een reeks leest elke naam waaronder een waarde bewaard kan zijn, en slaat lege, ongeldige en toekomstige waarden over',()=>{
 for(const sleutel of VELDEN.gewicht.sleutels)assert.equal(reeksVan('gewicht',{dagboek:[rij('2026-11-01',{[sleutel]:'80,5'})]},vandaag)[0].waarde,80.5,sleutel);
 for(const sleutel of VELDEN.vet.sleutels)assert.equal(reeksVan('vet',{metingen:[rij('2026-11-01',{[sleutel]:19.8})]},vandaag)[0].waarde,19.8,sleutel);
 for(const sleutel of VELDEN.spier.sleutels)assert.equal(reeksVan('spier',{metingen:[rij('2026-11-01',{[sleutel]:'62,4'})]},vandaag)[0].waarde,62.4,sleutel);
 const fout=[rij('2026-11-01',{gewicht:''}),rij('2026-11-02',{gewicht:null}),rij('2026-11-03',{gewicht:'zwaar'}),rij('2026-11-04',{gewicht:0}),rij('2026-11-05',{gewicht:-80}),rij('2026-11-06',{gewicht:900}),rij('2026-11-07',{gewicht:true}),rij('2026-11-25',{gewicht:80}),rij('24/11/2026',{gewicht:80}),rij('2026-11-08',{}),null];
 assert.deepEqual(reeksVan('gewicht',{dagboek:fout,metingen:'geen lijst'},vandaag),[]);
 assert.deepEqual(reeksVan('lengte',{dagboek:[rij('2026-11-01',{lengte:180})]},vandaag),[]);
 assert.deepEqual(reeksVan('gewicht'),[]);
 // Een lege eerste naam verbergt een geldige tweede niet; twee rijen van dezelfde bron op één dag: de eerste telt.
 assert.equal(reeksVan('gewicht',{dagboek:[rij('2026-11-01',{weight:'',gewicht:'79'})]},vandaag)[0].waarde,79);
 assert.equal(reeksVan('gewicht',{dagboek:[rij('2026-11-01',{gewicht:79}),rij('2026-11-01',{gewicht:78})]},vandaag)[0].waarde,79);
});

test('een periode telt vandaag mee en geeft het verschil tussen haar eerste en laatste waarde',()=>{
 const reeks=[{datum:'2026-10-25',waarde:84},{datum:'2026-10-26',waarde:83.4},{datum:'2026-11-10',waarde:82.05},{datum:'2026-11-24',waarde:81.1}];
 const dertig=periodeVan(reeks,vandaag,30);
 assert.equal(dertig.vanaf,'2026-10-26');assert.equal(dertig.punten.length,3);assert.equal(dertig.eerste.datum,'2026-10-26');assert.equal(dertig.laatste.datum,'2026-11-24');
 assert.equal(dertig.verschil,-2.3);assert.equal(dertig.laagste,81.1);assert.equal(dertig.hoogste,83.4);
 assert.equal(periodeVan(reeks,vandaag,90).verschil,-2.9);
 // Eén punt is geen verloop; geen punten is ook geen fout.
 const een=periodeVan(reeks,vandaag,7);assert.equal(een.punten.length,1);assert.equal(een.verschil,null);
 const leeg=periodeVan([],vandaag,30);assert.deepEqual([leeg.eerste,leeg.laatste,leeg.verschil,leeg.laagste,leeg.hoogste],[null,null,null,null,null]);
 assert.equal(periodeVan([{datum:'2026-11-01',waarde:80},{datum:'2026-11-20',waarde:80}],vandaag,30).verschil,0);
 assert.equal(periodeVan(null,vandaag,30).punten.length,0);
});

test('de lijn zet het eerste punt links en het laatste rechts, een hogere waarde hoger, en blijft binnen het vlak',()=>{
 const lijn=lijnVan([{datum:'2026-11-04',waarde:83},{datum:'2026-11-14',waarde:82},{datum:'2026-11-24',waarde:80}]);
 assert.deepEqual(lijn.punten.map(p=>p.x),[0,50,100]);
 assert.ok(lijn.punten[0].y<lijn.punten[1].y&&lijn.punten[1].y<lijn.punten[2].y,'een lager gewicht staat lager in het vlak');
 for(const punt of lijn.punten)assert.ok(punt.y>=0&&punt.y<=100,`y ${punt.y}`);
 assert.equal(lijn.hoog,83);assert.equal(lijn.laag,80);assert.equal(lijn.yHoog,lijn.punten[0].y);assert.equal(lijn.yLaag,lijn.punten[2].y);
 // De punten liggen even ver van de boven- en de onderkant.
 assert.ok(Math.abs(lijn.yHoog-(100-lijn.yLaag))<0.02);
 assert.equal(lijnVan([{datum:'2026-11-24',waarde:80}]),null);assert.equal(lijnVan([]),null);assert.equal(lijnVan(null),null);
});

test('een kleine schommeling wordt geen bergketen: de schaal is nooit smaller dan twee eenheden',()=>{
 const lijn=lijnVan([{datum:'2026-11-22',waarde:80},{datum:'2026-11-23',waarde:80.2},{datum:'2026-11-24',waarde:80.1}]);
 const hoogte=Math.max(...lijn.punten.map(p=>p.y))-Math.min(...lijn.punten.map(p=>p.y));
 assert.ok(hoogte<=10.01,`200 gram beslaat ${hoogte} van de 100`);
 // Een vlakke reeks staat in het midden; twee punten op dezelfde dag delen niet door nul.
 assert.deepEqual(lijnVan([{datum:'2026-11-01',waarde:80},{datum:'2026-11-24',waarde:80}]).punten.map(p=>p.y),[50,50]);
 assert.deepEqual(lijnVan([{datum:'2026-11-24',waarde:80},{datum:'2026-11-24',waarde:81}]).punten.map(p=>p.x),[0,0]);
 // Een eigen ondergrens voor waarden die weinig bewegen (vetpercentage).
 assert.ok(lijnVan([{datum:'2026-11-01',waarde:20},{datum:'2026-11-24',waarde:19.8}],{minBereik:1}).punten[1].y>lijnVan([{datum:'2026-11-01',waarde:20},{datum:'2026-11-24',waarde:19.8}]).punten[1].y);
});

test('de paden: een lijn door alle punten en een gesloten veld eronder',()=>{
 const paden=padenVan(lijnVan([{datum:'2026-11-04',waarde:83},{datum:'2026-11-24',waarde:80}]));
 assert.match(paden.lijn,/^M0,\d+(\.\d+)? L100,\d+(\.\d+)?$/);
 assert.ok(paden.veld.startsWith(paden.lijn)&&paden.veld.endsWith(' L100,100 L0,100 Z'));
});

test('de week begint op maandag',()=>{
 assert.equal(maandagVan('2026-11-24'),'2026-11-23');assert.equal(maandagVan('2026-11-23'),'2026-11-23');assert.equal(maandagVan('2026-11-29'),'2026-11-23');assert.equal(maandagVan('2026-11-22'),'2026-11-16');
 // Over de jaargrens en over het weekend van de winteruur-wissel.
 assert.equal(maandagVan('2027-01-01'),'2026-12-28');assert.equal(maandagVan('2026-10-25'),'2026-10-19');
 assert.equal(dagTerug('2026-03-01',1),'2026-02-28');assert.equal(dagenTussen('2026-10-24','2026-10-26'),2);
});

test('trainingen per week: acht weken, de lopende week laatst, elke gelogde workout telt één keer',()=>{
 const log=(log_date,data={})=>({log_date,data});
 const stand=wekenVan([log('2026-11-24'),log('2026-11-23'),log('2026-11-22'),log('2026-11-16'),log('2026-11-16'),log('2026-10-05'),log('2026-10-04'),log('2026-11-25'),log('geen datum'),{data:{datum:'2026-11-17'}},null],vandaag);
 assert.equal(stand.weken.length,8);
 assert.deepEqual(stand.weken.map(w=>w.start),['2026-10-05','2026-10-12','2026-10-19','2026-10-26','2026-11-02','2026-11-09','2026-11-16','2026-11-23']);
 assert.deepEqual(stand.weken.map(w=>w.aantal),[1,0,0,0,0,0,4,2]);
 assert.deepEqual(stand.weken.map(w=>w.huidig),[false,false,false,false,false,false,false,true]);
 assert.equal(stand.hoogste,4);assert.equal(stand.totaal,7);
 const leeg=wekenVan([],vandaag);assert.equal(leeg.totaal,0);assert.equal(leeg.hoogste,0);assert.equal(leeg.weken.length,8);
 assert.equal(wekenVan('geen lijst',vandaag,{weken:4}).weken.length,4);
});
