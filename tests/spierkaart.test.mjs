import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SPIEREN,HULP_GEWICHT,NIVEAU_GRENZEN,spierProfiel,spierSets,niveau,geldigeKaart,kaartSvg,setsTekst,dagTerug} from '../assets/features/client/spieren-model.js';
import {leesSwiftPaden,maakKant,VLAK_SPIER,OMTREK,DEELGROEPEN,MODELLEN,BRONVERMELDING} from '../scripts/sync-spierkaart.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const log=(datum,sets)=>({log_date:datum,data:{datum,sets:sets.map(([exercise_id,reps,weight_kg=20],i)=>({exercise_id,exercise_name:`naam van ${exercise_id}`,set_num:i+1,reps,weight_kg}))}});
const LIJST=[
 {id:'ex_001',name_nl:'Bench Press',spiergroep:'borst',spieren:['borst'],hulpspieren:['triceps','schouders']},
 {id:'ex_017',name_nl:'Barbell Row',spiergroep:'rug',spieren:['lats','bovenrug'],hulpspieren:['biceps','schouders']},
 {id:'ex_300',name_nl:'Hamstring Stretch',spiergroep:'mobiliteit',spieren:[],hulpspieren:[]},
 {id:'eigen-1',name_nl:'Eigen beenoefening',spiergroep:'benen'},
 {id:'eigen-2',name_nl:'Eigen iets',spiergroep:'onbekend'},
];

test('zestien spieren, en per oefening welke ze traint',()=>{
 assert.deepEqual(Object.keys(SPIEREN),['borst','schouders','biceps','triceps','onderarmen','buik','schuine-buik','lats','bovenrug','trapezius','onderrug','billen','quadriceps','hamstrings','adductoren','kuiten']);
 assert.equal(HULP_GEWICHT,0.5);
 assert.deepEqual(spierProfiel(LIST(0)),[['borst',1],['triceps',0.5],['schouders',0.5]]);
 assert.deepEqual(spierProfiel(LIST(1)),[['lats',1],['bovenrug',1],['biceps',0.5],['schouders',0.5]]);
 assert.deepEqual(spierProfiel(LIST(2)),[],'rekken kleurt niets, maar de oefening is wel bekend');
 // Onbekende spieren vallen weg, en een hoofdspier telt niet nog eens als hulpspier.
 assert.deepEqual(spierProfiel({spieren:['borst','brein'],hulpspieren:['borst','triceps','brein']}),[['borst',1],['triceps',0.5]]);
 // Een eigen oefening van de coach kent alleen een spiergroep.
 assert.deepEqual(spierProfiel(LIST(3)),[['quadriceps',0.5],['hamstrings',0.5]]);
 assert.deepEqual(spierProfiel({spiergroep:'Rug'}),[['lats',0.5],['bovenrug',0.5]]);
 assert.equal(spierProfiel(LIST(4)),null);assert.equal(spierProfiel(null),null);assert.equal(spierProfiel({}),null);
});
function LIST(i){return LIJST[i];}

test('sets per spier: een hele set voor een hoofdspier, een halve voor een hulpspier, alleen binnen de periode',()=>{
 const rijen=[
  log('2026-11-10',[['ex_001',8],['ex_001',8],['ex_001',7],['ex_017',10],['ex_017',10]]),
  log('2026-11-05',[['ex_001',8],['eigen-1',12],['ex_300',30],['eigen-2',5],['bestaat-niet',5],['ex_017',0],['ex_017','x']]),
  log('2026-11-04',[['ex_001',8]]),                 // net buiten zeven dagen
  log('2026-11-12',[['ex_001',8]]),                 // na vandaag
  {log_date:'geen datum',data:{sets:[{exercise_id:'ex_001',reps:5}]}},null,
 ];
 const week=spierSets(rijen,LIJST,{vanaf:dagTerug('2026-11-11',6),tot:'2026-11-11'});
 assert.equal(dagTerug('2026-11-11',6),'2026-11-05');
 // 4 sets bench, 2 sets row, 1 eigen beenoefening, 1 stretch, 2 onbekend (eigen-2 zonder bekende groep en een id dat niet bestaat).
 assert.equal(week.sets,10);assert.equal(week.onbekend,2);
 const per=Object.fromEntries(week.spieren.map(s=>[s.spier,s.sets]));
 assert.deepEqual(per,{borst:4,schouders:3,triceps:2,lats:2,bovenrug:2,biceps:1,quadriceps:0.5,hamstrings:0.5,onderarmen:0,buik:0,'schuine-buik':0,trapezius:0,onderrug:0,billen:0,adductoren:0,kuiten:0});
 // De meest getrainde eerst; bij gelijke stand op naam.
 assert.deepEqual(week.spieren.slice(0,8).map(s=>s.label),['Borst','Schouders','Bovenrug','Lats','Triceps','Biceps','Hamstrings','Quadriceps']);
 assert.equal(week.spieren.length,16);
 // Welke oefeningen eraan bijdroegen, de grootste eerst, met de naam uit de oefenlijst.
 assert.deepEqual(week.spieren.find(s=>s.spier==='schouders').oefeningen,[{naam:'Bench Press',sets:2},{naam:'Barbell Row',sets:1}]);
 assert.deepEqual(week.spieren.find(s=>s.spier==='quadriceps').oefeningen,[{naam:'Eigen beenoefening',sets:0.5}]);
 assert.deepEqual(week.spieren.find(s=>s.spier==='kuiten').oefeningen,[]);
 // Dertig dagen: de training van 4 november telt mee, die van morgen niet.
 const maand=spierSets(rijen,LIJST,{vanaf:dagTerug('2026-11-11',29),tot:'2026-11-11'});
 assert.equal(maand.spieren.find(s=>s.spier==='borst').sets,5);
 assert.deepEqual(spierSets(null,null,{vanaf:'2026-11-05',tot:'2026-11-11'}).spieren.map(s=>s.sets),Array(16).fill(0));
});

test('hoe sterk een spier kleurt: niet, licht, gemiddeld of veel, gerekend per week',()=>{
 assert.deepEqual(NIVEAU_GRENZEN,[4,10]);
 assert.deepEqual([0,0.5,3.5,4,9.5,10,25].map(sets=>niveau(sets)),[0,1,1,2,2,3,3]);
 // Dertig dagen worden eerst naar een week teruggerekend: 12 sets in 30 dagen is 2,8 per week.
 assert.deepEqual([0,12,17,18,42,43].map(sets=>niveau(sets,30)),[0,1,1,2,2,3]);
 assert.equal(niveau(-1),0);assert.equal(niveau(undefined),0);
 assert.equal(setsTekst(12),'12 sets');assert.equal(setsTekst(1),'1 set');assert.equal(setsTekst(7.5),'7,5 sets');assert.equal(setsTekst(0.5),'0,5 sets');
});

test('de kaart als tekening: de omtrek, één pad per spier met haar niveau, en alleen geldige gegevens',()=>{
 const kant={vb:[0,95,727,1280],omtrek:'M1 2l3 4z',spieren:{borst:'M5 6l1 1z',buik:'M7 8l1 1z'}};
 assert.equal(kaartSvg(kant,{borst:3},'Voorkant van het lichaam'),'<svg class="spierkaart-svg" viewBox="0 95 727 1280" role="img" aria-label="Voorkant van het lichaam"><path class="spier-omtrek" d="M1 2l3 4z"/><path class="spier spier--3" data-spier="borst" d="M5 6l1 1z"><title>Borst</title></path><path class="spier spier--0" data-spier="buik" d="M7 8l1 1z"><title>Buik</title></path></svg>');
 const kaart={kanten:{voor:kant,achter:kant}};
 assert.equal(geldigeKaart(kaart),true);
 for(const fout of [null,{},{kanten:{voor:kant}},{kanten:{voor:kant,achter:{...kant,vb:[0,0,10]}}},{kanten:{voor:kant,achter:{...kant,omtrek:'M1 1"><script>'}}},{kanten:{voor:kant,achter:{...kant,spieren:{brein:'M1 1z'}}}},{kanten:{voor:kant,achter:{...kant,spieren:{borst:'<svg>'}}}},{kanten:{voor:kant,achter:{...kant,spieren:null}}}])assert.equal(geldigeKaart(fout),false,JSON.stringify(fout)?.slice(0,80));
});

test('van MuscleMap naar de spierkaart: vlakken per spier, deelgroepen weg, de omtrek apart',()=>{
 const swift=`enum MaleFrontPaths {
    static let paths: [BodyPartPathData] = [
        // Chest
        BodyPartPathData(
            slug: .chest,
            left: [
                "M10.04 10c1.26 0 2 1 3 2z"
            ],
            right: [
                "M20 10l5 5z",
                "M30 10l5 5z"
            ]
        ),
        BodyPartPathData(slug: .upperChest, left: ["M1 1l1 1z"], right: ["M2 2l1 1z"]),
        BodyPartPathData(slug: .serratus, left: ["M40 40l1 1z"], right: []),
        BodyPartPathData(slug: .obliques, left: ["M50 50l1 1z"], right: ["M60 60l1 1z"]),
        BodyPartPathData(slug: .head, common: ["M70 70l2 2z"]),
        BodyPartPathData(slug: .hands, left: ["M80 80l2 2z"], right: ["M90 90l2 2z"])
    ]
}`;
 const vlakken=leesSwiftPaden(swift);
 assert.deepEqual(vlakken,[{slug:'chest',paden:['M10.04 10c1.26 0 2 1 3 2z','M20 10l5 5z','M30 10l5 5z']},{slug:'upperChest',paden:['M1 1l1 1z','M2 2l1 1z']},{slug:'serratus',paden:['M40 40l1 1z']},{slug:'obliques',paden:['M50 50l1 1z','M60 60l1 1z']},{slug:'head',paden:['M70 70l2 2z']},{slug:'hands',paden:['M80 80l2 2z','M90 90l2 2z']}]);
 assert.deepEqual(maakKant(vlakken,[0,95,727,1280]),{vb:[0,95,727,1280],omtrek:'M70 70l2 2zM80 80l2 2zM90 90l2 2z',spieren:{borst:'M10 10c1.3 0 2 1 3 2zM20 10l5 5zM30 10l5 5z','schuine-buik':'M40 40l1 1zM50 50l1 1zM60 60l1 1z'}});
 assert.throws(()=>maakKant([{slug:'vleugels',paden:['M1 1z']}],[0,0,1,1]),/onbekend vlak: vleugels/);
 assert.throws(()=>leesSwiftPaden('BodyPartPathData(left: ["M1 1z"])'),/vlak zonder naam/);
 assert.deepEqual(leesSwiftPaden('geen vlakken'),[]);
 // Elk vlak van MuscleMap is ingedeeld: een spier, de omtrek of een deelgroep, en nooit twee tegelijk.
 const alle=[...Object.keys(VLAK_SPIER),...OMTREK,...DEELGROEPEN];
 assert.equal(new Set(alle).size,alle.length);
 for(const spier of Object.values(VLAK_SPIER))assert.ok(spier in SPIEREN,spier);
 assert.deepEqual(Object.keys(MODELLEN),['man','vrouw']);
});

test('de twee lichamen in de app: geldig, met elke spier, en met de licentie erbij',()=>{
 for(const model of ['man','vrouw']){
  const tekst=lees(`data/spierkaart/${model}.json`),kaart=JSON.parse(tekst);
  assert.ok(geldigeKaart(kaart),model);assert.equal(kaart.bron,BRONVERMELDING);
  assert.ok(tekst.length<60000,`${model}: ${tekst.length} tekens`);
  assert.deepEqual(kaart.kanten.voor.vb,MODELLEN[model].voor[1]);assert.deepEqual(kaart.kanten.achter.vb,MODELLEN[model].achter[1]);
  assert.deepEqual(Object.keys(kaart.kanten.voor.spieren).sort(),['adductoren','biceps','borst','buik','kuiten','onderarmen','quadriceps','schouders','schuine-buik','trapezius','triceps'],`${model} voor`);
  assert.deepEqual(Object.keys(kaart.kanten.achter.spieren).sort(),['adductoren','billen','bovenrug','hamstrings','kuiten','lats','onderarmen','onderrug','schouders','trapezius','triceps'],`${model} achter`);
  // Elke spier van de app staat op minstens één kant.
  const getekend=new Set([...Object.keys(kaart.kanten.voor.spieren),...Object.keys(kaart.kanten.achter.spieren)]);
  assert.deepEqual([...getekend].sort(),Object.keys(SPIEREN).sort(),model);
  for(const kant of ['voor','achter']){assert.ok(kaart.kanten[kant].omtrek.length>2000,`${model} ${kant}: omtrek`);assert.doesNotMatch(JSON.stringify(kaart.kanten[kant]),/\d\.\d{2}/,`${model} ${kant}: hoogstens één decimaal`);}
 }
 assert.match(BRONVERMELDING,/MuscleMap, Copyright \(c\) 2026 Melih Colpan, MIT License, https:\/\/github\.com\/melihcolpan\/MuscleMap/);
 const licentie=lees('data/spierkaart/LICENSE.md');
 for(const stuk of ['MIT License','Copyright (c) 2026 Melih Colpan','Permission is hereby granted, free of charge','The above copyright notice and this permission notice shall be included','Wat er veranderd is'])assert.ok(licentie.includes(stuk),stuk);
});

// Sinds 22/12/2026 (werklijst nr. 16) staat de spierkaart achter een tik bij Kracht, en sinds 23/12/2026 ook op het hoofdscherm:
// allebei uit progressie-spieren.js. De bestanden haalt progressie-bron.js.
test('Progressie toont de spierkaart met een keuze van periode en lichaam',()=>{
 const code=lees('assets/features/client/progressie-spieren.js'),bron=lees('assets/features/client/progressie-bron.js');
 assert.match(code,/import \{spierSets,niveau,kaartSvg,setsTekst\} from '\.\/spieren-model\.js';/);
 assert.match(bron,/const kaart=await haalData\(`\/data\/spierkaart\/\$\{model\}\.json`\);\n   if\(!geldigeKaart\(kaart\)\)throw/,'een kapotte tekening komt nooit op de pagina');
 assert.match(code,/keuzes\('periode',t\('Periode'\),\[7,30\]\.map\(dagen=>\[dagen,periodeNaam\(dagen\)\]\),periode\)/);
 // Wie deze week nog niet trainde, ziet meteen 30 dagen: een grijze figuur zegt niets.
 assert.match(code,/gekozenPeriode\|\|\(trainingen\.some\(r=>String\(r\.log_date\)>=dagTerug\(vandaag,6\)\)\?7:30\)/);
 assert.match(code,/keuzes\('lichaam',t\('Lichaam'\),\[\['man',t\('Man'\)\],\['vrouw',t\('Vrouw'\)\]\],lichaam\)/);
 // Welk lichaam: de gedeelde regel (lichaam-model.js, 19/11/2026), niet een eigen sleutel op deze pagina.
 assert.match(bron,/import \{leesLichaam\} from '\.\/lichaam\.js';/);assert.match(code,/import \{bewaarLichaam\} from '\.\/lichaam\.js';/);
 assert.doesNotMatch(code+bron,/localStorage|LICHAAM_SLEUTEL/);
 // De figuur heeft sinds 16/11 een eigen stijlblad, dat ook de workoutpagina laadt.
 const stijl=lees('assets/features/client/spierkaart.css');
 assert.match(stijl,/\.spier--1\{fill-opacity:\.3\}\n\.spier--2\{fill-opacity:\.62\}\n\.spier--3\{fill-opacity:1\}/);
 assert.doesNotMatch(lees('assets/features/client/progress.css'),/\.spier--|\.spierkaart\{/,'de figuur staat maar op één plaats');
 assert.match(lees('app/progressie.html'),/<link rel="stylesheet" href="\/assets\/features\/client\/progress\.css"><link rel="stylesheet" href="\/assets\/features\/client\/spierkaart\.css">/);
});
