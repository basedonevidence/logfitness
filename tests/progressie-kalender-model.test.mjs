import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {perDagVan,dagUit,gelogdOp,strookDagen,opWiel,strookPlek,maandRooster,maandErbij,aantalDagen,eersteJaar,maandGemiddelde,dagInMaand,zoekIn,programmaLijst,programmaLijn,oefenHistoriek} from '../assets/features/client/progressie-kalender-model.js';
import {plaatsVan,adresVan} from '../assets/features/client/progressie-detail-model.js';
import {voedingKaart} from '../assets/services/progressie-kaart.js';

// De kalender van Progressie (26/12/2026, schets van Max). De Android-app rekent dezelfde voorbeelden na (KalenderRekenenTest.kt); de iPhone-app heeft geen testen in deze map.
const VANDAAG='2026-12-26';
const training=(datum,sets,extra={})=>({log_date:datum,data:{datum,program_id:'p1',workout_name:'Push',sets,...extra}});
const set=(kg,reps,naam='Bench Press')=>({exercise_id:'ex_1',exercise_name:naam,reps,weight_kg:kg});
const eten=(datum,kcal)=>({log_date:datum,data:{datum,maaltijd_type:'lunch',items:[{name:'Rijst',kcal,eiwit_g:10,kh_g:20,vet_g:5}],totals:{kcal,eiwit_g:10,kh_g:20,vet_g:5}}});
const dagboek=(datum,data)=>({log_date:datum,data});

test('per dag: wat er gelogd is, zonder de toekomst en zonder lege maaltijden',()=>{
 const dagen=perDagVan({trainingen:[training('2026-12-25',[set(80,5)]),training('2026-12-27',[set(80,5)])],voeding:[eten('2026-12-25',600),eten('2026-12-25',400),{log_date:'2026-12-24',data:{items:[]}}],dagboek:[dagboek('2026-12-25',{stappen:'8.500'})]},VANDAAG);
 const dag=dagUit(dagen,'2026-12-25');
 assert.deepEqual(gelogdOp(dag),{training:true,voeding:true,beweging:true});assert.equal(dag.kcal,1000);assert.equal(dag.stappen,8500);
 assert.deepEqual(gelogdOp(dagUit(dagen,'2026-12-24')),{training:false,voeding:false,beweging:false});
 assert.equal(dagen.has('2026-12-27'),false);
});
test('een dag met enkel cijfers van het toestel is beweging, geen ingevuld dagboek',()=>{
 const dagen=perDagVan({dagboek:[dagboek('2026-12-25',{stappen:'9000',_gezondheid:{bron:'health-connect',velden:{stappen:'9000'}}}),dagboek('2026-12-24',{stappen:'9000',energie:'8'})]},VANDAAG);
 assert.equal(dagUit(dagen,'2026-12-25').ingevuld,false);assert.equal(dagUit(dagen,'2026-12-25').stappen,9000);assert.equal(dagUit(dagen,'2026-12-24').ingevuld,true);
});
test('de strook begint op een eerste van de maand, nooit verder terug dan 90 dagen, en eindigt vandaag',()=>{
 const strook=strookDagen(VANDAAG);assert.equal(strook[0],'2026-10-01');assert.equal(strook.at(-1),VANDAAG);assert.equal(strook.length,87);
 const eind=strookDagen('2026-08-31');assert.equal(eind.length,90);assert.equal(eind[0],'2026-06-03');
});
test('de strook: welke dag in het midden staat, en of ze daar stilligt',()=>{
 // Zeven dagen van 50 pixels breed; de laatste is vandaag.
 assert.deepEqual(strookPlek(300,50,7),{nr:6,plaats:6,geland:true});assert.deepEqual(strookPlek(275,50,7),{nr:6,plaats:5.5,geland:false});assert.deepEqual(strookPlek(262,50,7),{nr:5,plaats:5.24,geland:false});
 // Een schermpixel afronding is nog altijd geland.
 const bijna=strookPlek(251,50.2857,7);assert.equal(bijna.nr,5);assert.equal(bijna.geland,true);
 // De strook veert over haar rand: het blijft de eerste of de laatste dag, maar geland is ze niet.
 for(const [schuif,nr] of [[-20,0],[330,6]]){const plek=strookPlek(schuif,50,7);assert.equal(plek.nr,nr);assert.equal(plek.geland,false);}
 // Zolang de strook geen breedte heeft, staat er niets stil.
 assert.deepEqual(strookPlek(0,0,7),{nr:0,plaats:0,geland:false});
});
test('een maand begint op maandag, ook in een schrikkeljaar en over de jaargrens',()=>{
 assert.deepEqual(maandRooster('2026-12').slice(0,2),[null,'2026-12-01']);assert.equal(maandRooster('2026-12').length,32);
 assert.equal(maandRooster('2026-11').filter(dag=>dag===null).length,6);assert.equal(aantalDagen('2028-02'),29);assert.equal(aantalDagen('2026-02'),28);
 assert.equal(maandErbij('2026-01',-1),'2025-12');assert.equal(maandErbij('2026-12',1),'2027-01');
});
test('het gemiddelde van een maand telt enkel gelogde dagen, en vandaag niet bij de voeding',()=>{
 const dagen=perDagVan({trainingen:['2026-12-02','2026-12-09','2026-12-16','2026-12-23'].map(d=>training(d,[set(80,5)])),voeding:[eten('2026-12-24',2000),eten('2026-12-25',1800),eten(VANDAAG,300)],dagboek:[dagboek('2026-12-24',{stappen:'8000'}),dagboek('2026-12-25',{stappen:'10000'})]},VANDAAG);
 assert.deepEqual(maandGemiddelde(dagen,'2026-12',VANDAAG),{stappen:9000,trainingen:1.1,kcal:1900});
 assert.deepEqual(maandGemiddelde(dagen,'2026-11',VANDAAG),{stappen:null,trainingen:null,kcal:null});
 assert.equal(dagInMaand(dagen,'2026-12',VANDAAG),VANDAAG);assert.equal(dagInMaand(dagen,'2026-11',VANDAAG),'2026-11-01');
 assert.equal(eersteJaar(perDagVan({trainingen:[training('2024-05-05',[set(1,1)])]},VANDAAG),VANDAAG),2024);
});
test('zoeken: elk woord telt, accenten niet, en wat ermee begint komt eerst',()=>{
 const namen=['Incline Bench Press','Bench Press','Squat','Curl à la barre'].map(naam=>({naam}));
 assert.deepEqual(zoekIn(namen,'bench').map(n=>n.naam),['Bench Press','Incline Bench Press']);
 assert.deepEqual(zoekIn(namen,'press inc').map(n=>n.naam),['Incline Bench Press']);assert.equal(zoekIn(namen,'a la').length,1);assert.equal(zoekIn(namen,'zz').length,0);assert.equal(zoekIn(namen,' ').length,4);
});
test('programma’s: enkel wat nog bestaat en waarmee getraind is, en per week het volume',()=>{
 const rijen=[training('2026-12-07',[set(100,5)]),training('2026-12-09',[set(50,10)]),training('2026-12-15',[set(100,6)]),training('2026-12-16',[set(10,1)],{program_id:'weg'})],programmas=[{data:{program_id:'p1',program_name:'Programma 1'}},{data:{program_id:'p2',program_name:'Nooit gedaan'}}];
 assert.deepEqual(programmaLijst(rijen,programmas,VANDAAG),[{id:'p1',naam:'Programma 1',aantal:3,laatste:'2026-12-15'}]);
 assert.deepEqual(programmaLijn(rijen,'p1',VANDAAG),{soort:'volume',punten:[{datum:'2026-12-07',waarde:1000},{datum:'2026-12-14',waarde:600}]});
 assert.equal(programmaLijn([training('2026-12-07',[set(0,12),set(0,10)])],'p1',VANDAAG).soort,'sets');
});
test('de volledige historiek van een oefening: elke dag, nieuwste eerst, zonder kapotte sets',()=>{
 const rijen=[training('2026-12-07',[set(100,5),set(100,0),set(null,'x')]),training('2026-12-15',[set(102.5,5),set(60,8,'Row')])].map((rij,i)=>i?{...rij,data:{...rij.data,sets:rij.data.sets.map((s,n)=>n?{...s,exercise_id:'ex_2'}:s)}}:rij);
 const sleutel='ex_1',uit=oefenHistoriek(rijen,sleutel);
 assert.deepEqual(uit.map(p=>[p.datum,p.sets,p.volume]),[['2026-12-15',[{kg:102.5,reps:5}],512.5],['2026-12-07',[{kg:100,reps:5}],500]]);
});
test('het adres van een dag, en een kapotte dag valt terug op vandaag',()=>{
 assert.equal(adresVan({deel:'dag',dag:'2026-12-25'}),'/app/progressie.html?deel=dag&dag=2026-12-25');
 assert.deepEqual(plaatsVan('?deel=dag&dag=2026-12-25'),{deel:'dag',dag:'2026-12-25'});assert.deepEqual(plaatsVan('?deel=dag&dag=2026-13-45'),{deel:'dag'});assert.deepEqual(plaatsVan('?deel=dag'),{deel:'dag'});
});
test('de kaart Voeding geeft de gemiddelde inname van vijf stoffen, met null zonder doel',()=>{
 const kaart=voedingKaart([eten('2026-12-24',2000),eten('2026-12-25',1800),eten(VANDAAG,300)],{target_kcal:2100},VANDAAG,'nl');
 assert.deepEqual(kaart.inname.map(r=>r.stof),['kcal','eiwit','kh','vet','vezels']);
 assert.deepEqual(kaart.inname[0],{stof:'kcal',gemiddeld:1900,doel:2100});assert.equal(kaart.inname[1].doel,null);
 assert.ok(kaart.getal&&kaart.zin,'oudere versies van de apps lezen deze twee nog');
});
test('een grafiek wil de vinger zelf: de terugveeg blijft eraf',()=>{
 const lees=pad=>readFileSync(new URL(`../assets/${pad}`,import.meta.url),'utf8');
 assert.match(lees('ui/terugveeg.js'),/\[data-schuif\]/);assert.match(lees('features/client/progressie-grafiek.js'),/class="prog-plaat" data-schuif/);assert.match(lees('features/client/progress.css'),/\.prog-plaat\{[^}]*touch-action:pan-y/);
});
test('op het wiel: groot in het midden, en naar de rand toe kleiner, doffer en dichter bij elkaar',()=>{
 assert.deepEqual(opWiel(0),{schuif:0,diep:1,bol:1,cijfer:1,zicht:1});
 const dag=ver=>{const d=opWiel(ver);return {...d,maat:d.diep*d.bol};},rij=[0,1,2,3,4,5].map(dag),plaats=rij.map((dag,ver)=>ver+dag.schuif),stap=plaats.slice(1).map((x,i)=>x-plaats[i]);
 for(let i=1;i<rij.length;i++){assert.ok(rij[i].maat<rij[i-1].maat,`maat ${i}`);assert.ok(rij[i].zicht<rij[i-1].zicht,`zicht ${i}`);assert.ok(rij[i].cijfer>=1,`cijfer ${i}`);if(i>1)assert.ok(stap[i-1]>0&&stap[i-1]<stap[i-2],`stap ${i}`);}
 // Een dag naast het midden is al veel kleiner, halverwege zit hij ertussenin, en het hele wiel past in een week breed.
 assert.ok(rij[1].maat<.66&&dag(.5).maat>rij[1].maat+.1&&dag(.5).maat<.9);assert.ok(plaats.at(-1)<3.5);assert.ok(stap[0]>.95);
 // Precies deze waarden, ook op de iPhone en op Android.
 const kort=ver=>Object.values(opWiel(ver)).map(x=>Number(x.toFixed(4)));
 assert.deepEqual([.5,1,-2,3].map(kort),[[.0026,.989,.82,1.0366,.9198],[-.0059,.9563,.64,1.0938,.8224],[.0987,.829,.64,1.0938,.713],[-.3577,.6293,.64,1.0938,.5412]]);
 // Links is het spiegelbeeld van rechts, en wat verder dan de rand ligt is weg.
 for(const ver of [.3,1,2.6]){const a=dag(ver),b=dag(-ver);assert.equal(a.schuif,-b.schuif);assert.equal(a.maat,b.maat);}
 for(const ver of [6,40]){const d=dag(ver);assert.ok(d.zicht<1e-9&&d.maat<1e-9&&Number.isFinite(d.cijfer)&&ver+d.schuif<3.5);}
});
