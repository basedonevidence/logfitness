import test from 'node:test';
import assert from 'node:assert/strict';
import {gevoelWoord,slaapTekst,dagboekVelden,weekVelden} from '../assets/features/coach/dagboek-woorden.js';
import {renderAandachtRij,renderRosterRij,renderRosterCard} from '../assets/features/coach/roster-view.js';
import {summarizeRosterClient} from '../assets/features/coach/roster-summary.js';

const vandaag='2026-12-22';
const klant={id:'klant-a',voornaam:'Nina <b>',email:'nina@mdk.example.test',created_at:'2026-06-01T10:00:00Z'};

test('een oud cijfer van 1 tot 10 krijgt een van de vijf standen, ertussen gaat het naar boven',()=>{
 assert.deepEqual([1,2,3,4,5,6,7,8,9,10].map(gevoelWoord),['Uitgeput','Uitgeput','Moe','Moe','Gaat wel','Gaat wel','Goed','Goed','Topfit','Topfit']);
 assert.equal(gevoelWoord('7'),'Goed');
 for(const niets of [0,11,'',null,undefined,'goed'])assert.equal(gevoelWoord(niets),null);
});

test('slaap staat er als uren en minuten, en wat geen duur is blijft staan',()=>{
 assert.equal(slaapTekst({slaap:'7u30'}),'7 u 30');
 assert.equal(slaapTekst({slaap:'7u10'}),'7 u 10');
 assert.equal(slaapTekst({slaap:'8'}),'8 u');
 assert.equal(slaapTekst({slaap:'7,5'}),'7 u 30');
 assert.equal(slaapTekst({slaap:'slecht'}),'slecht');
 assert.equal(slaapTekst({}),null);
});

test('elk veld van het dagboek heeft een gewone naam, een eenheid en een vaste plaats',()=>{
 const velden=dagboekVelden({type:'daglog',datum:vandaag,notities:'Slecht geslapen',water:'2.5',stress:'4',stappen:'8123',gewicht:'81.3',energie:'7',slaap:'7u30',_gezondheid:{velden:{stappen:'8123'}}});
 assert.deepEqual(velden.map(v=>[v.naam,v.waarde]),[['Gevoel','Goed'],['Slaap','7 u 30'],['Stappen','8.123'],['Gewicht','81,3 kg'],['Stress','4 op 10'],['Water','2,5 liter'],['Iets voor je coach','Slecht geslapen']]);
 assert.equal(velden.at(-1).lang,true);
});

test('een onbekend of oud veld verdwijnt niet, technische velden wel',()=>{
 const velden=dagboekVelden({type:'daglog',datum:vandaag,oudVeld:'x',_migration:'v1',email:'a@b.c',leeg:'',lijst:[1],akkoord:true});
 assert.deepEqual(velden.map(v=>[v.naam,v.waarde]),[['Oud veld','x'],['Akkoord','Ja']]);
});

test('een oude weekreflectie blijft leesbaar voor de coach',()=>{
 const velden=weekVelden({weekVan:'2026-12-14',weekTot:'2026-12-20',goed:'Drie keer getraind',vraag:'Mag ik lopen?',tanitaVet:'15.2',libido:'7'});
 assert.deepEqual(velden.map(v=>[v.naam,v.waarde]),[['Wat ging goed','Drie keer getraind'],['Vraag voor de coach','Mag ik lopen?'],['Vetpercentage','15,2 %'],['Libido','7 op 10']]);
});

test('op een gsm is een klant één regel met een halter, en zegt "Vraagt aandacht" waarom',()=>{
 const entry=summarizeRosterClient(klant,{workouts:[{log_date:'2026-12-13',data:{}}]},{},vandaag);
 const rij=renderRosterRij(entry),reden=renderAandachtRij(entry);
 assert.match(rij,/9 dagen niets gelogd/);assert.match(reden,/class="cg-reden">9 dagen niets gelogd/);
 assert.match(rij,/href="\/coach\/klant\.html\?id=klant-a&amp;log=workout#training" aria-label="Training loggen voor Nina &lt;b&gt;"/);
 for(const html of [rij,reden])assert.equal(html.includes('<b>'),false);
});

test('"adherence" en gedachtestreepjes staan nergens meer in wat de coach leest',()=>{
 const zichtbaar=html=>html.replace(/<[^>]*?(?:aria-label="([^"]*)")?[^>]*>/g,' $1 ');
 const entry=summarizeRosterClient(klant,{daily:[{log_date:vandaag,data:{energie:8,slaap:'7u30'}}]},{metrics:'Even niet bereikbaar'},vandaag);
 const tekst=zichtbaar(renderRosterCard(entry));
 assert.doesNotMatch(tekst,/adherence|[—–]|workout|check-in/i);
 assert.match(tekst,/Goed/);
});
