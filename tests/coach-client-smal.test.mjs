// De klantpagina op een gsm (22/12/2026, nr. 8 en 24): welk scherm hoort bij welk adres, en wat staat erop.
import test from 'node:test';
import assert from 'node:assert/strict';
import {TABS,zichtVan,breedVan,tabsHtml,berichtTekst,tabInhoud,dagScherm} from '../assets/features/coach/client-smal.js';
import {dagenVan} from '../assets/features/coach/client-dagen.js';
const vandaag='2026-12-22',naam='Sam';
const kaal=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').replaceAll(' ›','').trim();
const ctx=(bronnen={},extra={})=>({id:'sam-id',naam,mail:'sam@mdk.example.test',volgende:null,vandaag,dagen:dagenVan(bronnen,vandaag),weken:[],aantal:{overview:7,training:14,nutrition:14,checkins:14},fouten:{},programmas:[],doelen:{},reden:'',laatst:'Nog niets gelogd',bericht:'Je schreef nog geen bericht.',onder:{},...extra});

test('vijf tabs, met Overzicht eerst en Meer laatst',()=>{
 assert.deepEqual(TABS.map(([,titel])=>titel),['Overzicht','Training','Voeding','Dagboek','Meer']);
 assert.match(tabsHtml('nutrition'),/data-tab="nutrition"[^>]*>Voeding|aria-selected="true"[^>]*data-tab="nutrition"/);
});
test('een adres opent een tab, een scherm of een dag; een onbekend adres opent het overzicht',()=>{
 const zicht=sleutel=>zichtVan(sleutel,{naam,vandaag});
 assert.deepEqual(zicht(''),{soort:'tab',id:'overview',titel:'Sam',bij:null});
 assert.equal(zicht('iets-anders').id,'overview');assert.equal(zicht('constructor').id,'overview');
 assert.equal(zicht('checkins').id,'checkins');
 assert.deepEqual(zicht('vragen'),{soort:'scherm',id:'vragen',titel:'Vragen voor Sam',bij:'meer'});
 assert.equal(zicht('feedback').titel,'Feedback');assert.equal(zicht('progress').bij,'meer');
 assert.deepEqual(zicht('dag-2026-12-21'),{soort:'dag',id:'dag-2026-12-21',datum:'2026-12-21',titel:'Maandag 21 december',bij:'overview'});
 assert.equal(zicht('dag-2026-12-22').titel,'Vandaag');
 assert.equal(zicht('dag-2026-12-23').soort,'tab','morgen bestaat nog niet');assert.equal(zicht('dag-2026-02-31').soort,'tab');
});
test('op een brede pagina valt elk scherm samen met een bestaand tabblad',()=>{
 assert.deepEqual(['overview','progress','feedback','loggen','vragen','doelen','kompas','meer','dag-2026-12-21',''].map(breedVan),['overview','progress','feedback','training','overview','overview','overview','overview','overview','overview']);
});
test('het laatste bericht is het laatste dat de klant ook kreeg',()=>{
 const bericht=(log_date,status='published')=>({log_date,status});
 assert.equal(berichtTekst([],vandaag),'Je schreef nog geen bericht.');
 assert.equal(berichtTekst([bericht('2026-12-20'),bericht('2026-12-21','draft'),bericht('2026-12-10')],vandaag),'Je laatste bericht: 20 december.');
 assert.equal(berichtTekst([bericht('2026-12-21')],vandaag),'Je laatste bericht: gisteren.');
 assert.equal(berichtTekst([bericht('2026-12-22')],vandaag),'Je laatste bericht: vandaag.');
 assert.equal(berichtTekst([bericht('2025-12-22')],vandaag),'Je laatste bericht: 22 december 2025.');
});
test('Overzicht: de twee knoppen, de reden in woorden, je laatste bericht en één regel per dag',()=>{
 const html=tabInhoud('overview',ctx({daily:[{id:1,log_date:'2026-12-21',data:{energie:8,slaap:6.5}}]},{reden:'Overhead Press blijft vier trainingen gelijk',bericht:'Je laatste bericht: 20 december.'}));
 assert.equal(kaal(html),'Training loggen Feedback Even bekijken Overhead Press blijft vier trainingen gelijk. Je laatste bericht: 20 december. Laatste dagen Maandag 21 december Goed, 6 u 30 slaap');
 assert.match(html,/data-open="loggen"/);assert.match(html,/data-open="feedback"/);assert.match(html,/data-open="dag-2026-12-21"/);
 // Zonder reden staat er wat de klant laatst deed, zonder kop die iets anders belooft.
 assert.equal(kaal(tabInhoud('overview',ctx())),'Training loggen Feedback Nog niets gelogd. Je schreef nog geen bericht.');
});
test('Voeding: één regel per dag met het doel erboven, nooit een tabel',()=>{
 const nutrition=['20','21'].map((dag,id)=>({id,log_date:`2026-12-${dag}`,data:{maaltijd:'lunch',items:[{name:'Skyr',kcal:851.4,eiwit:60}]}}));
 const html=tabInhoud('nutrition',ctx({nutrition},{doelen:{kcal:2300,eiwit:170}}));
 assert.equal(kaal(html),'Training loggen Feedback Doel per dag: 2.300 kcal, 170 g eiwit Maandag 21 december 851 kcal, 60 g eiwit Zondag 20 december 851 kcal, 60 g eiwit');
 assert.doesNotMatch(html,/<table/);
});
test('"Oudere dagen" staat er enkel als er meer dagen zijn dan getoond',()=>{
 const daily=Array.from({length:9},(_,i)=>({id:i,log_date:`2026-12-${String(i+10)}`,data:{energie:8}}));
 assert.match(tabInhoud('overview',ctx({daily})),/data-meer="overview">Oudere dagen/);
 assert.doesNotMatch(tabInhoud('overview',ctx({daily:daily.slice(0,7)})),/Oudere dagen/);
});
test('een leeg tabblad zegt in één zin wat er ontbreekt',()=>{
 assert.match(kaal(tabInhoud('nutrition',ctx())),/Nog geen voeding gelogd\.$/);
 assert.match(kaal(tabInhoud('checkins',ctx())),/Het dagboek is nog leeg\.$/);
 const training=tabInhoud('training',ctx());
 assert.match(kaal(training),/Nog geen programma\. Programma maken .*Nog geen training gelogd\.$/);
 assert.match(tabInhoud('training',ctx({}, {fouten:{programs:'fout'}})),/Het programma kon niet laden/);
});
test('Meer: alles wat vroeger op de pagina stond, met de stand eronder',()=>{
 const html=tabInhoud('meer',ctx({}, {volgende:{id:'tess-id',naam:'Tess'},onder:{doelen:'Cut, 2.300 kcal',vragen:'Stress',beginscherm:'Gewicht',kompas:'Begeleiding'}}));
 assert.equal(kaal(html),'Progressie Doelen en afspraken Cut, 2.300 kcal Vragen voor Sam Stress Beginscherm van de klant Gewicht Voortgangsrapport Kompas Begeleiding Logboek exporteren Uitlegmail sturen sam@mdk.example.test Google-back-up Volgende klant Tess Vernieuwen');
 for(const doel of ['progress','doelen','vragen','beginscherm','rapport','kompas','backup'])assert.match(html,new RegExp(`data-open="${doel}"`));
 assert.match(html,/href="\/coach\/doc\.html\?klant=sam-id"/);
 assert.doesNotMatch(html.match(/<button type="button" class="cg-rij" id="meer-uitlegmail">.*?<\/button>/)[0],/cg-pijl/,'een rij die iets doet, krijgt geen pijl');
});
test('één dag: het deel van de tab waar je vandaan komt staat bovenaan',()=>{
 const bronnen={daily:[{id:1,log_date:'2026-12-21',data:{energie:8,notities:'Knie voelde beter'}}],nutrition:[{id:2,log_date:'2026-12-21',data:{maaltijd:'lunch',items:[{name:'Skyr',grams:200,kcal:126,eiwit:20}]}}],workouts:[{id:3,log_date:'2026-12-21',data:{workout_name:'Full Body A',sets:[{exercise_name:'Bench Press',weight_kg:62.5,reps:8}]}}]};
 const koppen=vanuit=>[...dagScherm(ctx(bronnen),'2026-12-21',vanuit).matchAll(/<h2>([^<]+)</g)].map(m=>m[1]);
 assert.deepEqual(koppen('overview'),['Full Body A','Voeding','Dagboek']);
 assert.deepEqual(koppen('checkins'),['Dagboek','Full Body A','Voeding']);
 assert.match(kaal(dagScherm(ctx(bronnen),'2026-12-21')),/Bench Press 62,5 kg × 8 .*Skyr 200 g, 126 kcal .*Gevoel Goed Iets voor je coach Knie voelde beter/);
 assert.equal(kaal(dagScherm(ctx(bronnen),'2026-12-01')),'Op deze dag staat niets.');
});
test('wat een klant zelf typte, komt nooit als opmaak op de pagina',()=>{
 const kwaad='<img src=x onerror=alert(1)>',bronnen={daily:[{id:1,log_date:'2026-12-21',data:{energie:8,notities:kwaad,water:kwaad}}],workouts:[{id:2,log_date:'2026-12-21',data:{workout_name:kwaad,sets:[{exercise_name:kwaad,reps:8,notes:kwaad}]}}],nutrition:[{id:3,log_date:'2026-12-21',data:{maaltijd:'lunch',items:[{name:kwaad,kcal:10}]}}]};
 const alles=[...TABS.map(([id])=>tabInhoud(id,ctx(bronnen,{naam:kwaad,reden:kwaad,mail:kwaad,volgende:{id:'x"y',naam:kwaad},programmas:[{data:{name:kwaad,workouts:[]}}],weken:[{datum:'2026-12-20',data:{goed:kwaad}}]}))),dagScherm(ctx(bronnen),'2026-12-21')].join('');
 assert.doesNotMatch(alles,/<img/);assert.match(alles,/&lt;img/);
});
