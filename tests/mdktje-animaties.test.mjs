import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mdktjeHtml,maakVolgorde,HOUDINGEN,volgendeBeurt,BEURT_SLEUTEL,kleinStand as kleinUitTekening} from '../assets/ui/mdktje.js';
import {STANDEN,VARIANTEN,TUSSENDOOR,TUSSEN_WACHT,OVERGANG_MS,isStand,isBasis,variantenVan,KLEIN,kleinStand} from '../assets/ui/mdktje-standen.js';
import {FEESTDAGEN,feestdagOp,feestkalender,feestStand,pasen,zondag,lokaleDag} from '../assets/ui/mdktje-feestdagen.js';
import {kiesScenario,dagdeel,reeksDagen,dagenSindsLog,eiwitGehaald,nieuweFeedback,leesGezien,dagenTussen,GEZIEN_SLEUTEL} from '../assets/features/client/mdktje-scenario.js';

// De animaties van het MDK’tje (18/11/2026): de standen, de keuze op het beginscherm en de volgorde van het figuur.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const css=lees('assets/ui/mdktje.css');
const klassen=html=>new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap(m=>m[1].split(' ')));

// Een klok die de test zelf vooruit zet: zo is de volgorde van een figuur na te lopen zonder te wachten.
function klok(){
 let nu=0;const rij=[];
 const wacht=ms=>new Promise(klaar=>rij.push({t:nu+ms,klaar}));
 const adem=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 async function vooruit(ms){
  const tot=nu+ms;await adem();
  for(;;){const volgende=rij.filter(x=>x.t<=tot).sort((a,b)=>a.t-b.t)[0];if(!volgende)break;rij.splice(rij.indexOf(volgende),1);nu=volgende.t;volgende.klaar();await adem();}
  nu=tot;
 }
 return {wacht,vooruit,open:()=>rij.length};
}
function figuur(opties={}){
 const k=klok(),beeld=[];
 const v=maakVolgorde({toon:(html,naam,fase,scenario)=>beeld.push({naam,fase,html,scenario}),wacht:k.wacht,willekeurig:()=>0,...opties});
 return {v,k,beeld,spoor:()=>beeld.map(b=>`${b.naam}:${b.fase}`)};
}

test('de standen: elke stand is te tekenen, een basis blijft en een animatie heeft een duur',()=>{
 const namen=Object.keys(STANDEN);
 assert.ok(namen.length>=30);assert.ok(isStand('rust')&&isBasis('rust')&&!isBasis('record')&&!isStand('toString')&&!isStand(null));
 for(const naam of namen){
  const stand=STANDEN[naam],html=mdktjeHtml({stand:naam});
  assert.match(html,new RegExp(`data-stand="${naam}"`),naam);assert.match(html,/<path d="M33 5\.5C/,`${naam}: het lijf staat erin`);
  assert.doesNotMatch(html,/undefined|NaN|null/,`${naam}: geen kapotte waarde in de tekening`);
  if(stand.blijvend)assert.equal(stand.duur,undefined,`${naam} is een basis`);
  else assert.ok(Number.isInteger(stand.duur)&&stand.duur>=1500&&stand.duur<=6000,`${naam} speelt tussen anderhalve en zes seconden`);
  for(const arm of [stand.a.armL,stand.a.armR])assert.ok(!arm?.houding||['groet','geen'].includes(arm.houding)||Object.hasOwn(HOUDINGEN,arm.houding),`${naam}: bekende armhouding`);
 }
 assert.deepEqual(namen.filter(isBasis).sort(),['denkt','denkt-tik','denkt-wip','denkt-wolk','kalm','kalm-kijk','laat','laat-deken','laat-knikkebol','laat-kussen','laat-maan','laat-muts','ochtend','ochtend-ontbijt','ochtend-wakker','ochtend-zon','rust','rust-kijk','typen','typen-knik','typen-notitie','typen-pen','wipt','wipt-stap']);
 assert.equal(TUSSENDOOR.length,24);assert.ok(TUSSENDOOR.every(naam=>naam.startsWith('tussen-')&&STANDEN[naam].duur>0));
 assert.deepEqual(TUSSEN_WACHT,{min:4000,extra:3500});assert.equal(OVERGANG_MS,460);
 // De gekozen uitwerkingen: 's ochtends koffie, 's nachts ligt hij te slapen met zzz, een record is feest met confetti.
 assert.match(mdktjeHtml({stand:'ochtend'}),/mdktje-koffie/);assert.match(mdktjeHtml({stand:'ochtend'}),/mdktje-a-nip/);
 assert.match(mdktjeHtml({stand:'laat'}),/mdktje-h-lig/);assert.match(mdktjeHtml({stand:'laat'}),/mdktje-zzz/);
 assert.match(mdktjeHtml({stand:'record'}),/mdktje-confetti/);assert.match(mdktjeHtml({stand:'record'}),/mdktje-l-spring/);
 assert.match(mdktjeHtml({stand:'denkt'}),/mdktje-bollen/);assert.match(mdktjeHtml({stand:'voorstel'}),/mdktje-lamp/);assert.match(mdktjeHtml({stand:'toegepast'}),/mdktje-vink/);
 // De rust: beide armen hangen naast hem (wens Maxime, 17/11) en elke laag heeft een eigen tempo.
 const rust=mdktjeHtml({stand:'rust'});
 assert.match(rust,/mdktje-h-idle/);assert.match(rust,/mdktje-o-leef/);assert.match(rust,/mdktje-ab-i1/);assert.match(rust,/mdktje-ab-i2/);assert.match(rust,/mdktje-b-tik/);
 assert.equal(rust.match(/mdktje-a-hang/g).length,2);
});

test('elke klasse die een stand of een overgang uitschrijft, heeft een regel in de opmaak',()=>{
 const gebruikt=new Set();
 for(const naam of Object.keys(STANDEN))for(const k of klassen(mdktjeHtml({stand:naam})))gebruikt.add(k);
 // De overgangen: van elke basis naar elke stand en terug.
 // Elke uitwerking apart: `kies` geeft hier altijd de gevraagde stand zelf terug als die in de lijst staat.
 const dezeStand=wil=>(naam,lijst)=>lijst.includes(wil)?wil:lijst[0];
 for(const basis of ['rust','ochtend','laat','denkt','typen'])for(const naam of Object.keys(STANDEN)){
  if(naam===basis)continue;
  const scenario=Object.keys(VARIANTEN).find(k=>VARIANTEN[k].includes(naam))||naam;
  const f=figuur({basis,stil:false,kies:dezeStand(naam)});f.v.speel(scenario);
  assert.equal(f.beeld.at(-1).naam,naam);
  for(const b of f.beeld)for(const k of klassen(b.html))gebruikt.add(k);
  f.v.stop();
 }
 // En wat hij op een feestdag draagt of bij zich heeft, in rust en tijdens een overgang.
 for(const feest of Object.values(FEESTDAGEN)){
  for(const k of klassen(mdktjeHtml({stand:'rust',draagt:feest})))gebruikt.add(k);
  for(const stand of feest.standen){
   const f=figuur({draagt:feest});f.v.speel(stand);
   for(const b of f.beeld)for(const k of klassen(b.html))gebruikt.add(k);
   f.v.stop();
  }
 }
 assert.ok(gebruikt.size>60);
 // Klassen die alleen een haakje zijn voor een andere regel, of die bewust niets doen (een arm die stilhangt).
 const zonderRegel=new Set(['mdktje-a-stil','mdktje-ogen','mdktje-been','mdktje-zzz','mdktje-confetti','mdktje-bollen','mdktje-sterren','mdktje-wifi','mdktje-o-toe','mdktje-o-blij','mdktje-hand','mdktje-armL','mdktje-harten','mdktje-sneeuw','mdktje-o-ster','mdktje-ballen','mdktje-noten','mdktje-nacht','mdktje-podium','mdktje-vlammen','mdktje-slingers','mdktje-strooisel']);
 const ontbreekt=[...gebruikt].filter(k=>!zonderRegel.has(k)&&!new RegExp(`\\.${k}(?![a-zA-Z0-9_-])`).test(css));
 assert.deepEqual(ontbreekt,[]);
 // En omgekeerd: elke animatie waar de opmaak naar verwijst, bestaat als keyframes.
 const verwezen=new Set([...css.matchAll(/animation:(mdktje-[a-z0-9-]+)/g)].map(m=>m[1])),bestaat=new Set([...css.matchAll(/@keyframes (mdktje-[a-z0-9-]+)/g)].map(m=>m[1]));
 assert.deepEqual([...verwezen].filter(n=>!bestaat.has(n)),[]);
 assert.doesNotMatch(css,/\$\{|\bmk-/,'geen resten van het prototype');
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)\{\.mdktje \*\{animation:none!important\}\.mdktje-z\{opacity:1\}\.mdktje-a-groet-op\{opacity:0\}\}/);
 // Sinds de tegels (18/11/2026) is het aapje het pictogram van zijn tegel: de maat staat bij de tegels in home-tegels.css.
 assert.doesNotMatch(css,/home-card--mdktje/);
 assert.match(readFileSync(new URL('../assets/features/client/home-tegels.css',import.meta.url),'utf8'),/\.home-tegel--mdktje \.mdktje\{--mdktje:clamp\(64px,21vw,104px\)!important\}/);
});

test('de volgorde: overgang, animatie, overgang terug naar de basis',async()=>{
 const f=figuur({tussendoor:false});
 assert.deepEqual(f.spoor(),['rust:stand']);
 const klaar=f.v.speel('record');
 assert.deepEqual(f.spoor(),['rust:stand','record:overgang']);
 assert.match(f.beeld[1].html,/mdktje-l-t/);assert.match(f.beeld[1].html,/mdktje-o-knijp/);assert.match(f.beeld[1].html,/mdktje-t-uit/);assert.match(f.beeld[1].html,/mdktje-t-in/);
 await f.k.vooruit(OVERGANG_MS-1);assert.equal(f.beeld.length,2);
 await f.k.vooruit(1);assert.deepEqual(f.spoor().slice(2),['record:stand']);assert.equal(f.v.stand,'record');
 await f.k.vooruit(STANDEN.record.duur);assert.deepEqual(f.spoor().slice(3),['rust:overgang']);
 assert.match(f.beeld[3].html,/mdktje-los mdktje-weg/,'de confetti krimpt weg');
 await f.k.vooruit(OVERGANG_MS);assert.deepEqual(f.spoor().slice(4),['rust:stand']);
 assert.equal(await klaar,true);assert.equal(f.k.open(),0,'zonder tussendoortjes loopt er daarna niets meer');
 // Een onbekende naam speelt niets.
 assert.equal(await f.v.speel('bestaat-niet'),false);assert.equal(f.beeld.length,5);
});

test('de basis: een andere basis breekt af wat er speelt, dezelfde basis niet; een animatie kan de basis meenemen',async()=>{
 const f=figuur({tussendoor:false});
 const groet=f.v.speel('groet');await f.k.vooruit(OVERGANG_MS);
 f.v.zetBasis('rust');await f.k.vooruit(1000);
 assert.equal(f.v.stand,'groet','dezelfde basis nog eens zetten laat de groet uitspelen');
 f.v.zetBasis('denkt');
 assert.deepEqual(f.spoor().at(-1),'denkt:overgang');
 await f.k.vooruit(OVERGANG_MS);assert.equal(f.v.stand,'denkt');assert.equal(f.v.basis,'denkt');
 await f.k.vooruit(STANDEN.groet.duur);assert.equal(await groet,false,'de groet is afgebroken');assert.equal(f.v.stand,'denkt');
 assert.match(f.beeld.at(-1).html,/mdktje-bollen/);
 // Het antwoord komt: van nadenken rechtstreeks naar het gebaar, en daarna naar de rust (niet eerst naar de rust).
 const voor=f.beeld.length,antwoord=f.v.speel('antwoord',{basis:'rust'});
 assert.equal(f.v.basis,'rust');
 f.v.zetBasis('rust');
 await f.k.vooruit(OVERGANG_MS+STANDEN.antwoord.duur+OVERGANG_MS);
 assert.deepEqual(f.spoor().slice(voor),['antwoord:overgang','antwoord:stand','rust:overgang','rust:stand']);assert.equal(await antwoord,true);
 // Een onbekende basis of een stand die geen basis is, wordt de rust.
 f.v.zetBasis('record');assert.equal(f.v.basis,'rust');
 // Na stop gebeurt er niets meer.
 f.v.stop();const n=f.beeld.length;assert.equal(await f.v.speel('record'),false);f.v.zetBasis('denkt');await f.k.vooruit(5000);assert.equal(f.beeld.length,n);
});

test('in rust: om de vier tot zeven en een halve seconde een tussendoortje, nooit twee keer hetzelfde na elkaar, en niet als de pagina niet in beeld is',async()=>{
 const getallen=[0,0,.5,.99,.99,.99,0,.2,0,.4];let i=0,zichtbaar=true,leeft=true;
 const f=figuur({willekeurig:()=>getallen[i++%getallen.length],zichtbaar:()=>zichtbaar,leeft:()=>leeft});
 await f.k.vooruit(3999);assert.deepEqual(f.spoor(),['rust:stand']);
 await f.k.vooruit(1);assert.deepEqual(f.spoor().at(-1),`${TUSSENDOOR[0]}:overgang`);
 await f.k.vooruit(OVERGANG_MS+STANDEN[TUSSENDOOR[0]].duur+OVERGANG_MS);
 assert.deepEqual(f.spoor(),['rust:stand',`${TUSSENDOOR[0]}:overgang`,`${TUSSENDOOR[0]}:stand`,'rust:overgang','rust:stand']);
 // De volgende wacht is 4000 + 0,5 × 3500 ms; het lot valt op de laatste.
 await f.k.vooruit(5749);assert.equal(f.beeld.length,5);
 await f.k.vooruit(1);assert.deepEqual(f.spoor().at(-1),`${TUSSENDOOR.at(-1)}:overgang`);
 await f.k.vooruit(OVERGANG_MS+STANDEN[TUSSENDOOR.at(-1)].duur+OVERGANG_MS);
 // Hetzelfde lot nog eens: dan neemt hij het volgende in de rij (na de laatste komt de eerste).
 await f.k.vooruit(4000+.99*3500+1);
 assert.equal(f.spoor().at(-1),`${TUSSENDOOR[0]}:overgang`);
 await f.k.vooruit(OVERGANG_MS+STANDEN[TUSSENDOOR[0]].duur+OVERGANG_MS);assert.equal(f.spoor().at(-1),'rust:stand');
 // Niet in beeld: hij blijft in rust staan en probeert het later opnieuw.
 zichtbaar=false;const n=f.beeld.length;await f.k.vooruit(40000);assert.equal(f.beeld.length,n);assert.ok(f.k.open()>0);
 // Uit de pagina: de lus stopt.
 leeft=false;await f.k.vooruit(40000);assert.equal(f.beeld.length,n);assert.equal(f.k.open(),0);
 // Een basis die niet de rust is, heeft geen tussendoortjes.
 const slaap=figuur({basis:'laat'});await slaap.k.vooruit(60000);assert.deepEqual(slaap.spoor(),['laat:stand']);assert.equal(slaap.k.open(),0);
});

test('minder beweging: alleen het stilstaande beeld van de basis, geen overgang en geen lus',async()=>{
 const f=figuur({stil:true});
 assert.deepEqual(f.spoor(),['rust:stand']);assert.equal(f.k.open(),0);
 assert.equal(await f.v.speel('record'),false);
 f.v.zetBasis('denkt');assert.deepEqual(f.spoor(),['rust:stand','denkt:stand']);
 assert.equal(await f.v.speel('antwoord',{basis:'rust'}),false);
 assert.deepEqual(f.spoor(),['rust:stand','denkt:stand','rust:stand']);
 await f.k.vooruit(60000);assert.equal(f.beeld.length,3);
});

// --- de keuze op het beginscherm ----------------------------------------------
const VANDAAG='2026-11-18',dag=n=>new Date(Date.parse(`${VANDAAG}T12:00:00Z`)-n*86400000).toISOString().slice(0,10);
const log=(n,data={})=>({log_date:dag(n),data});

test('het moment van de dag: koffie tussen 5 en 10 uur, slapen tussen 22 en 5 uur, anders de rust',()=>{
 assert.deepEqual([4,5,9,10,17,18,21,22,23,0].map(dagdeel),['laat','ochtend','ochtend','overdag','overdag','avond','avond','laat','laat','laat']);
 const basis=uur=>kiesScenario({uur,vandaag:VANDAAG,overzicht:{}}).basis;
 assert.deepEqual([4,5,9,10,14,19,22,2].map(basis),['laat','ochtend','ochtend','rust','rust','rust','laat','laat']);
 for(const uur of [0,6,12,20,23])assert.ok(isBasis(basis(uur)));
 // Zonder gegevens gebeurt er overdag niets bijzonders; 's avonds geeuwt hij één keer.
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{}}).eenmalig,null);
 assert.equal(kiesScenario({uur:19,vandaag:VANDAAG,overzicht:{}}).eenmalig,'avond');
 assert.equal(kiesScenario({uur:19,vandaag:VANDAAG,overzicht:{},gezien:JSON.stringify({dag:VANDAAG,namen:['avond']})}).eenmalig,null);
 assert.equal(kiesScenario().basis,'rust');assert.equal(kiesScenario().eenmalig,null);
});

test('wat er net gebeurde: een record en een workout gaan voor en spelen altijd',()=>{
 const o={daily:[log(0),log(1),log(2)],nutrition:[log(0)],workouts:[log(0)]},gezien=JSON.stringify({dag:VANDAAG,namen:['record','workout','reeks','checkin','voeding']});
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:o,naWorkout:true,records:2}).eenmalig,'record');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:o,naWorkout:true,records:0}).eenmalig,'workout');
 const na=kiesScenario({uur:7,vandaag:VANDAAG,overzicht:o,naWorkout:true,records:1,gezien});
 assert.equal(na.eenmalig,'record');assert.equal(na.basis,'ochtend');assert.deepEqual(na.gezien.namen,['record','workout','reeks','checkin','voeding'],'een record telt niet als gezien');
});

test('de volgorde van de andere: feedback, terug, reeks, eiwitdoel, check-in, maaltijd, rustdag, avond; elk één keer per dag',()=>{
 const o={
  daily:[log(0),log(1),log(2),log(4)],
  nutrition:[log(0,{items:[{eiwit:90,kcal:900},{eiwit:'75',kcal:800}]})],
  workouts:[log(1),log(3)],
  targets:{data:{target_eiwit_g:160,target_kcal:2200}},
  feedback:[{id:'f-2',status:'draft',log_date:dag(0)},{id:'f-1',status:'published',log_date:dag(2)}],
 };
 let gezien=null;const gespeeld=[];
 for(let i=0;i<10;i++){const k=kiesScenario({uur:19,vandaag:VANDAAG,overzicht:o,gezien});if(!k.eenmalig)break;gespeeld.push(k.eenmalig);gezien=JSON.stringify(k.gezien);}
 assert.deepEqual(gespeeld,['feedback','reeks','doel','checkin','voeding','rustdag','avond']);
 assert.deepEqual(JSON.parse(gezien),{dag:VANDAAG,namen:['reeks','doel','checkin','voeding','rustdag','avond'],feedback:'f-1'});
 for(const naam of gespeeld)assert.ok(isStand(naam)&&STANDEN[naam].duur>0,naam);
 // De volgende dag begint hij opnieuw, maar dezelfde feedback toont hij geen tweede keer.
 const morgen=kiesScenario({uur:14,vandaag:dag(-1),overzicht:o,gezien});
 assert.equal(morgen.eenmalig,null,'de dag erna is er niets nieuws: geen check-in, geen maaltijd, en de feedback is al getoond');
 assert.deepEqual(morgen.gezien,{dag:dag(-1),namen:[],feedback:'f-1'});
});

test('de onderdelen van de keuze',()=>{
 // Reeks: dagen na elkaar tot en met vandaag.
 assert.equal(reeksDagen([log(0),log(1),log(2),log(4)],VANDAAG),3);assert.equal(reeksDagen([log(1),log(2),log(3)],VANDAAG),0,'zonder check-in vandaag geen reeks');
 assert.equal(reeksDagen([log(0),log(0),log(1)],VANDAAG),2);assert.equal(reeksDagen(null,VANDAAG),0);assert.equal(reeksDagen([log(0)],'geen datum'),0);
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{daily:[log(0),log(1)]}}).eenmalig,'checkin','twee dagen is nog geen reeks');
 // Terug: zeven dagen of meer zonder log; wie nog nooit logde, krijgt het niet.
 assert.equal(dagenSindsLog({daily:[log(9)],workouts:[log(8)]},VANDAAG),8);assert.equal(dagenSindsLog({},VANDAAG),null);assert.equal(dagenSindsLog({nutrition:[log(0)],daily:[log(20)]},VANDAAG),0);
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{daily:[log(7)]}}).eenmalig,'terug');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{daily:[log(6)]}}).eenmalig,null);
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{}}).eenmalig,null);
 assert.equal(dagenTussen('2026-03-28','2026-03-30'),2,'ook over het wisselen van het uur heen');assert.ok(Number.isNaN(dagenTussen('x',VANDAAG)));
 // Eiwitdoel: alleen eiwit telt, niet de kcal.
 const eten=eiwit=>({nutrition:[log(0,{items:[{eiwit,kcal:5000}]}),log(1,{items:[{eiwit:500}]})],targets:{data:{target_eiwit_g:150,target_kcal:2000}}});
 assert.equal(eiwitGehaald(eten(150),VANDAAG),true);assert.equal(eiwitGehaald(eten(149),VANDAAG),false);
 assert.equal(eiwitGehaald({nutrition:[log(0,{items:[{eiwit:300}]})],targets:{data:{target_kcal:2000}}},VANDAAG),false,'zonder eiwitdoel niets te vieren');
 assert.equal(eiwitGehaald({nutrition:[log(0,{items:[{eiwit:300}]})],targets:{data:{target_eiwit:120}}},VANDAAG),true,'de oude naam van het veld telt ook');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:eten(10)}).eenmalig,'voeding','veel kcal boven het doel is geen feest');
 // Feedback: alleen gedeelde feedback van hoogstens een week oud, en elke feedback één keer.
 const fb=(n,status='published',id='f-9')=>({feedback:[{id,status,log_date:dag(n)}]});
 assert.equal(nieuweFeedback(fb(7),VANDAAG),'f-9');assert.equal(nieuweFeedback(fb(8),VANDAAG),null);assert.equal(nieuweFeedback(fb(0,'draft'),VANDAAG),null);assert.equal(nieuweFeedback({},VANDAAG),null);
 assert.equal(nieuweFeedback({feedback:[{status:'published',log_date:dag(1)}]},VANDAAG),dag(1),'zonder id telt de datum');
 const eerste=kiesScenario({uur:14,vandaag:VANDAAG,overzicht:fb(1)});
 assert.equal(eerste.eenmalig,'feedback');assert.equal(eerste.gezien.feedback,'f-9');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:fb(1),gezien:JSON.stringify(eerste.gezien)}).eenmalig,null);
 assert.equal(kiesScenario({uur:14,vandaag:dag(-1),overzicht:fb(1),gezien:JSON.stringify(eerste.gezien)}).eenmalig,null,'ook de dag erna niet opnieuw');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:fb(1,'published','f-10'),gezien:JSON.stringify(eerste.gezien)}).eenmalig,'feedback','nieuwe feedback wel');
 // Rustdag: gisteren getraind en vandaag niet.
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{workouts:[log(1)]}}).eenmalig,'rustdag');
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{workouts:[log(0),log(1)]}}).eenmalig,null);
 assert.equal(kiesScenario({uur:14,vandaag:VANDAAG,overzicht:{workouts:[log(2)]}}).eenmalig,null);
});

test('wat hij vandaag al deed: een andere dag, kapotte of vreemde opslag telt als leeg',()=>{
 const leeg={dag:VANDAAG,namen:[],feedback:null};
 for(const slecht of [null,undefined,'','{',JSON.stringify('x'),JSON.stringify([1]),'null',42])assert.deepEqual(leesGezien(slecht,VANDAAG),Array.isArray(JSON.parse(typeof slecht==='string'&&slecht.startsWith('[')?slecht:'0'))?leeg:leeg);
 assert.deepEqual(leesGezien(JSON.stringify({dag:dag(1),namen:['reeks'],feedback:'f-1'}),VANDAAG),{dag:VANDAAG,namen:[],feedback:'f-1'},'de feedback blijft over de dagen heen');
 assert.deepEqual(leesGezien(JSON.stringify({dag:VANDAAG,namen:['reeks',5,null,'doel'],feedback:7}),VANDAAG),{dag:VANDAAG,namen:['reeks','doel'],feedback:null});
 assert.equal(leesGezien(JSON.stringify({dag:VANDAAG,namen:Array.from({length:50},(_,i)=>`n${i}`),feedback:'x'.repeat(500)}),VANDAAG).namen.length,20);
 assert.equal(leesGezien(JSON.stringify({dag:VANDAAG,feedback:'x'.repeat(500)}),VANDAAG).feedback.length,80);
 assert.equal(GEZIEN_SLEUTEL,'mdk2-mdktje-gezien-','begint met mdk2-: uitloggen wist het mee');
 assert.match(lees('assets/services/core.js'),/key\.startsWith\('mdk2-'\)\) storage\.removeItem\(key\)/);
 // Het beginscherm: de vorige speler stopt bij opnieuw laden, en de keuze wordt bewaard zodra ze speelt.
 const vandaag=lees('assets/features/client/today.js');
 assert.match(vandaag,/async function load\(\)\{\n botje\?\.stop\(\);botje=null;/);
 assert.match(vandaag,/const keuze=kiesScenario\(\{uur:new Date\(\)\.getHours\(\),vandaag:today\(\),overzicht:o,naWorkout,records:records\.length,gezien:bewaard\}\);/);
 assert.match(vandaag,/if\(keuze\.eenmalig\)\{botje\.speel\(keuze\.eenmalig\);try\{localStorage\.setItem\(sleutel,JSON\.stringify\(keuze\.gezien\)\);\}catch/);
});

test('de chat: zwaaien bij het openen, een gebaar bij het antwoord, een lampje bij een voorstel, een vinkje na Toepassen, schouders ophalen bij een fout',()=>{
 const chat=lees('assets/features/client/vraag.js');
 assert.match(chat,/teken\(\);kopBotje\.speel\('groet'\);/);
 assert.match(chat,/let gebaar='storing',nieuweVoeding=null;\n try\{/);
 assert.match(chat,/gebaar=kaarten\.length\|\|doen\.length\?'voorstel':'antwoord';/);
 assert.match(chat,/bezig=false;kopBotje\.speel\(gebaar,\{basis:botjeBasis\(\)\}\);teken\(\);/);
 assert.match(chat,/const stand=await pasToe\(voorstel\);klaar\(stand\);if\(stand==='toegepast'\)kopBotje\.speel\('toegepast'\);/);
 assert.match(chat,/veld\.oninput=\(\)=>\{tekenTips\(\);pasVeld\(\);toonFout\(''\);kopBotje\.zetBasis\(botjeBasis\(\)\);\};/);
 assert.match(chat,/bezig=true;welkomBezig=true;teken\(\);/,'tijdens het welkom zwaait het figuur in de kop');
 for(const naam of ['groet','storing','voorstel','antwoord','toegepast'])assert.ok(STANDEN[naam].duur>0,naam);
 for(const naam of ['denkt','typen','rust'])assert.ok(isBasis(naam),naam);
 // Niet gekoppeld: een vraagteken bij een doorverwijzing en een mijlpaal (de app weet die niet betrouwbaar).
 assert.ok(!isStand('grens')&&!isStand('mijlpaal'));
});

// --- extra uitwerkingen per scenario (25/11/2026) ------------------------------------------------------------------
test('elk scenario heeft meer dan één uitwerking, en hij wisselt ze om de beurt af',async()=>{
 // De negentien scenario's die sinds 18/11 gekoppeld zijn.
 const scenarios=['ochtend','avond','laat','checkin','workout','record','voeding','doel','reeks','terug','feedback','rustdag','groet','typen','denkt','antwoord','voorstel','toegepast','storing'];
 // Sinds 26/11/2026 heeft ook de rust een tweede uitwerking.
 assert.deepEqual(Object.keys(VARIANTEN).sort(),[...scenarios,'rust'].sort());
 for(const naam of scenarios){
  const lijst=VARIANTEN[naam];
  assert.ok(lijst.length>=2,`${naam} heeft minstens twee uitwerkingen`);assert.equal(lijst[0],naam,'de eerste is die van 18/11');
  assert.equal(new Set(lijst).size,lijst.length);
  for(const stand of lijst)assert.ok(isStand(stand),`${stand} bestaat`);
  const basis=lijst.map(stand=>STANDEN[stand].blijvend===true);
  assert.ok(basis.every(Boolean)||!basis.some(Boolean),`${naam}: alle uitwerkingen blijvend, of geen enkele`);
  assert.deepEqual(variantenVan(naam),lijst);
 }
 assert.deepEqual(variantenVan('rust'),['rust','rust-kijk']);assert.deepEqual(variantenVan('record-stang'),['record-stang']);assert.deepEqual(variantenVan('bestaat-niet'),[]);
 assert.ok(isBasis('laat')&&isBasis('ochtend')&&isBasis('denkt')&&isBasis('typen')&&!isBasis('record')&&!isBasis('avond'));
 // De rust kreeg vier tussendoortjes bij.
 for(const naam of ['tussen-curl','tussen-slok','tussen-buig','tussen-dans'])assert.ok(TUSSENDOOR.includes(naam));
 // Om de beurt: record, stang, dansje, en dan opnieuw. toon krijgt het scenario én de uitwerking.
 const f=figuur({tussendoor:false}),gespeeld=[];
 for(let i=0;i<4;i++){
  const klaar=f.v.speel('record');gespeeld.push(f.beeld.at(-1).naam);assert.equal(f.beeld.at(-1).scenario,'record');
  await f.k.vooruit(OVERGANG_MS+STANDEN[gespeeld.at(-1)].duur+OVERGANG_MS);assert.equal(await klaar,true);
  assert.deepEqual([f.beeld.at(-1).naam,f.beeld.at(-1).scenario],['rust','rust']);
 }
 assert.deepEqual(gespeeld,['record','record-stang','record-dans','record-beker']);
 // Een basis wisselt ook af, elke keer dat hij er opnieuw in komt.
 const g=figuur({tussendoor:false}),denken=[];
 for(let i=0;i<3;i++){g.v.zetBasis('denkt');await g.k.vooruit(OVERGANG_MS);denken.push(g.v.stand);assert.equal(g.v.basis,'denkt');g.v.zetBasis('rust');await g.k.vooruit(OVERGANG_MS);}
 assert.deepEqual(denken,['denkt','denkt-wip','denkt-wolk']);
 // Dezelfde basis nog eens zetten kiest geen nieuwe uitwerking.
 g.v.zetBasis('typen');await g.k.vooruit(OVERGANG_MS);g.v.zetBasis('typen');g.v.zetBasis('typen');await g.k.vooruit(2000);assert.equal(g.v.stand,'typen');
 // Een eigen keuze (zoals de pagina doet) wordt gevolgd; een keuze buiten de lijst valt terug op de eerste.
 const h=figuur({tussendoor:false,kies:(naam,lijst)=>naam==='record'?lijst[2]:'bestaat-niet'});
 h.v.speel('record');assert.equal(h.beeld.at(-1).naam,'record-dans');h.v.speel('workout');assert.equal(h.beeld.at(-1).naam,'workout');
 // Een stand zonder uitwerkingen (een tussendoortje, een feestdag) speelt gewoon zichzelf.
 h.v.speel('feest-kerst');assert.deepEqual([h.beeld.at(-1).naam,h.beeld.at(-1).scenario],['feest-kerst','feest-kerst']);
});

test('de beurt wordt in de browser onthouden; kapotte opslag begint opnieuw bij de eerste',()=>{
 assert.equal(BEURT_SLEUTEL,'mdk2-mdktje-beurt','begint met mdk2-: uitloggen wist het mee');
 assert.deepEqual(volgendeBeurt(null,'record',3),{index:0,bewaar:'{"record":0}'});
 assert.deepEqual(volgendeBeurt('{"record":0}','record',3),{index:1,bewaar:'{"record":1}'});
 assert.deepEqual(volgendeBeurt('{"record":2,"laat":1}','record',3),{index:0,bewaar:'{"record":0,"laat":1}'});
 assert.equal(volgendeBeurt('{"record":7}','record',3).index,2,'een te groot getal loopt gewoon rond');
 for(const slecht of ['{','null','[1,2]','"x"','{"record":"1"}','{"record":-1}','{"record":1.5}',42,undefined])assert.equal(volgendeBeurt(slecht,'record',3).index,0,String(slecht));
 const pagina=lees('assets/ui/mdktje.js');
 assert.match(pagina,/bewaard=localStorage\.getItem\(BEURT_SLEUTEL\);\}catch/);assert.match(pagina,/localStorage\.setItem\(BEURT_SLEUTEL,bewaar\);\}catch/);
 assert.match(pagina,/element\.dataset\.stand=stand;element\.dataset\.fase=fase;element\.dataset\.scenario=scenario;/);
});

// --- feestdagen (25/11/2026) ---------------------------------------------------------------------------------------
test('de feestkalender: vaste en beweeglijke dagen, en bij twee feestdagen op één dag telt de eerste',()=>{
 assert.deepEqual([2008,2024,2025,2026,2027,2035,2038].map(pasen),['2008-03-23','2024-03-31','2025-04-20','2026-04-05','2027-03-28','2035-03-25','2038-04-25']);
 assert.deepEqual([zondag(2026,5,2),zondag(2026,6,2),zondag(2027,5,2),zondag(2035,5,2),zondag(2026,11,1)],['2026-05-10','2026-06-14','2027-05-09','2035-05-13','2026-11-01']);
 const dagen2026=Object.fromEntries(feestkalender(2026).map(([dag,sleutel])=>[dag,sleutel]));
 assert.deepEqual(dagen2026,{
  '2026-01-01':'nieuwjaar','2026-01-06':'driekoningen','2026-02-14':'valentijn','2026-02-15':'carnaval','2026-02-16':'carnaval','2026-02-17':'carnaval',
  '2026-04-05':'pasen','2026-04-06':'pasen','2026-05-01':'mei','2026-05-10':'moederdag','2026-05-14':'hemelvaart','2026-05-24':'pinksteren','2026-05-25':'pinksteren',
  '2026-06-14':'vaderdag','2026-07-21':'nationaal','2026-08-15':'zomer','2026-10-31':'halloween','2026-11-01':'allerheiligen','2026-11-02':'allerheiligen',
  '2026-11-11':'wapenstilstand','2026-12-05':'sinterklaas','2026-12-06':'sinterklaas','2026-12-24':'kerst','2026-12-25':'kerst','2026-12-26':'kerst','2026-12-31':'nieuwjaar',
 });
 // Een heel jaar: 26 feestdagen in 2026, de andere dagen niets.
 let n=0;for(let d=Date.UTC(2026,0,1,12);d<Date.UTC(2027,0,1);d+=86400000){const dag=new Date(d).toISOString().slice(0,10),f=feestdagOp(dag);if(f){n++;assert.equal(f.sleutel,dagen2026[dag]);}else assert.equal(dagen2026[dag],undefined);}
 assert.equal(n,26);
 assert.equal(feestdagOp('2026-11-25'),null);assert.equal(feestdagOp('2026-07-11'),null,'11 juli is bewust niet opgenomen');
 for(const slecht of [null,undefined,'','25/12/2026','2026-12-25T10:00',20261225])assert.equal(feestdagOp(slecht),null);
 // Samenvallen: in 2035 valt Pinksteren op Moederdag, in 2008 Hemelvaart op 1 mei. De eerste in de lijst telt.
 assert.equal(feestdagOp('2035-05-13').sleutel,'moederdag');assert.equal(feestdagOp('2008-05-01').sleutel,'mei');
 // De wettelijke feestdagen van België staan er allemaal in (paasmaandag en pinkstermaandag bij Pasen en Pinksteren).
 for(const dag of ['2027-01-01','2027-03-29','2027-05-01','2027-05-06','2027-05-17','2027-07-21','2027-08-15','2027-11-01','2027-11-11','2027-12-25'])assert.ok(feestdagOp(dag),dag);
 assert.equal(lokaleDag(new Date(2026,11,5,23,59)),'2026-12-05');assert.equal(lokaleDag(new Date(2027,0,1,0,1)),'2027-01-01');
 // feestdagOp geeft een kopie: wie de lijst wijzigt, raakt de bron niet.
 const kerst=feestdagOp('2026-12-25');kerst.op.push('x');assert.deepEqual(FEESTDAGEN.kerst.op,['kerstmuts']);
});

test('elke feestdag: iets wat hij de hele dag draagt of bij zich heeft, en één animatie; herdenken blijft rustig',()=>{
 assert.equal(Object.keys(FEESTDAGEN).length,17);
 for(const [sleutel,f] of Object.entries(FEESTDAGEN)){
  assert.ok(isStand(f.stand)&&f.stand.startsWith('feest-')&&STANDEN[f.stand].duur>=3000,`${sleutel}: een animatie`);
  assert.ok(f.op.length+f.los.length>=1,`${sleutel}: iets voor de hele dag`);
  const rust=mdktjeHtml({stand:'rust',draagt:f}),kaal=mdktjeHtml({stand:'rust'});
  assert.notEqual(rust,kaal,`${sleutel}: het is te zien in rust`);assert.doesNotMatch(rust,/undefined|NaN|null/);
  assert.equal(rust.includes('mdktje-draagt'),f.op.length>0);assert.equal(rust.includes('mdktje-vast'),f.los.length>0);
  assert.doesNotMatch(mdktjeHtml({stand:f.stand,draagt:f}),/undefined|NaN|null/);
 }
 // Zonder feestdag is er geen kleur: het aapje blijft geel en de dingen gebroken wit.
 for(const naam of Object.keys(STANDEN).filter(n=>!n.startsWith('feest-')))assert.doesNotMatch(mdktjeHtml({stand:naam}),/mdktje-(rood|groen|oranje|paars|geel|s-rood|s-groen|s-goud|s-oranje)\b/,naam);
 // Dagen van herdenken: een kaarsje of een klaproos, geen sprong, geen confetti, en geen tussendoortjes.
 for(const sleutel of ['allerheiligen','wapenstilstand']){
  const f=FEESTDAGEN[sleutel];assert.equal(f.rustig,true);assert.equal(f.stand,'feest-stil');
  assert.doesNotMatch(mdktjeHtml({stand:f.stand,draagt:f}),/mdktje-l-(spring|hup|wieg)|mdktje-confetti|mdktje-vuurwerk|mdktje-o-blij/);
 }
 assert.deepEqual(Object.entries(FEESTDAGEN).filter(([,f])=>f.rustig).map(([k])=>k),['allerheiligen','wapenstilstand']);
 assert.match(lees('assets/ui/mdktje.js'),/tussendoor:tussendoor&&dag\?\.rustig!==true,draagt:dag\?\{op:dag\.op\|\|\[\],los:dag\.los\|\|\[\]\}:null,/);
 // Kerst: de muts en de sneeuw. Verschijnt er iets boven zijn hoofd (het vinkje), dan gaat de muts even af; de sneeuw blijft.
 const kerst=FEESTDAGEN.kerst;
 assert.match(mdktjeHtml({stand:'rust',draagt:kerst}),/<g class="mdktje-op mdktje-draagt"><path class="mdktje-rood"/);
 assert.equal(mdktjeHtml({stand:'rust',draagt:kerst}).match(/mdktje-vlok/g).length,6);
 const vinkje=mdktjeHtml({stand:'checkin',draagt:kerst});
 assert.doesNotMatch(vinkje,/mdktje-draagt/);assert.match(vinkje,/mdktje-vast/);assert.match(vinkje,/mdktje-vink/);
 // Wie al iets op zijn hoofd heeft (de slaapmuts), krijgt er geen tweede bij.
 assert.doesNotMatch(mdktjeHtml({stand:'laat-muts',draagt:kerst}),/mdktje-draagt/);
 assert.match(mdktjeHtml({stand:'laat',draagt:kerst}),/mdktje-draagt/,'liggend houdt hij de muts op');
 // De zonnebril staat voor de ogen: die worden dan niet getekend, en ze blijft ook op bij een vinkje.
 const bril=mdktjeHtml({stand:'checkin',draagt:FEESTDAGEN.zomer});
 assert.match(bril,/mdktje-draagt/);assert.doesNotMatch(bril,/mdktje-ogen/);assert.match(mdktjeHtml({stand:'checkin'}),/mdktje-ogen/);
 // In een overgang blijft staan wat bij beide standen past, zonder te verschijnen of te verdwijnen.
 const f=figuur({tussendoor:false,draagt:kerst});f.v.speel('antwoord');
 assert.match(f.beeld[1].html,/mdktje-draagt/);assert.match(f.beeld[1].html,/mdktje-vast/);assert.doesNotMatch(f.beeld[1].html,/mdktje-draagt mdktje-(kom|weg)/);
 const g=figuur({tussendoor:false,draagt:kerst});g.v.speel('checkin');assert.doesNotMatch(g.beeld[1].html,/mdktje-draagt/,'naar het vinkje: de muts is al af');
 // Onbekende namen in wat hij draagt, worden overgeslagen.
 assert.equal(mdktjeHtml({stand:'rust',draagt:{op:['bestaat-niet','toString'],los:['constructor']}}),mdktjeHtml({stand:'rust'}));
 // De kleur zit alleen in de klassen van de feestdagen.
 assert.match(css,/\.mdktje-rood\{fill:#e5484d\}/);assert.match(css,/\.mdktje-vel\{fill:var\(--accent,#f9d441\)\}/);
});

test('op een feestdag speelt het beginscherm één keer de animatie van die dag, na een record of een workout en voor al de rest',()=>{
 const o={daily:[{log_date:'2026-12-25'}],nutrition:[{log_date:'2026-12-25'}]};
 const eerste=kiesScenario({uur:14,vandaag:'2026-12-25',overzicht:o});
 assert.equal(eerste.eenmalig,'feest-kerst');assert.deepEqual(eerste.gezien,{dag:'2026-12-25',namen:['feestdag'],feedback:null});
 const tweede=kiesScenario({uur:14,vandaag:'2026-12-25',overzicht:o,gezien:JSON.stringify(eerste.gezien)});
 assert.equal(tweede.eenmalig,'checkin','daarna de gewone volgorde');
 assert.equal(kiesScenario({uur:14,vandaag:'2026-12-25',overzicht:o,naWorkout:true,records:1}).eenmalig,'record');
 assert.equal(kiesScenario({uur:14,vandaag:'2026-12-26',overzicht:{},gezien:JSON.stringify(eerste.gezien)}).eenmalig,'feest-kerst-bel','de dag erna (tweede kerstdag) opnieuw, met de andere animatie van Kerstmis');
 assert.equal(kiesScenario({uur:14,vandaag:'2026-11-11',overzicht:{}}).eenmalig,'feest-stil');assert.equal(kiesScenario({uur:14,vandaag:'2027-11-11',overzicht:{}}).eenmalig,'feest-stil-neig');
 assert.equal(kiesScenario({uur:7,vandaag:'2026-12-06',overzicht:{}}).basis,'ochtend','de basis volgt nog altijd het uur');
 assert.equal(kiesScenario({uur:14,vandaag:'2026-11-25',overzicht:{}}).eenmalig,null);
 for(const [,sleutel] of feestkalender(2026))assert.ok(isStand(FEESTDAGEN[sleutel].stand));
});

// --- bij elke animatie een tweede (26/11/2026) -----------------------------------------------------------------------
test('bij elke stand van 25/11 staat een tweede: 74 erbij, verdeeld over de rust, de tussendoortjes, de scenario’s en de feestdagen',()=>{
 const namen=Object.keys(STANDEN);
 assert.equal(namen.length,148);
 const feest=namen.filter(n=>n.startsWith('feest-')),tussen=namen.filter(n=>n.startsWith('tussen-')),inScenario=new Set(Object.entries(VARIANTEN).filter(([k])=>k!=='rust').flatMap(([,v])=>v));
 assert.equal(feest.length,32);assert.equal(tussen.length,24);assert.equal(inScenario.size,86);
 assert.deepEqual(namen.filter(n=>!n.startsWith('feest-')&&!n.startsWith('tussen-')&&!inScenario.has(n)).sort(),['kalm','kalm-kijk','rust','rust-kijk','wipt','wipt-stap']);
 // Elk scenario kreeg er evenveel bij als het had, en de nieuwe staan achteraan: wie de app al gebruikt, ziet eerst de bekende.
 const voor={ochtend:2,avond:2,laat:3,checkin:2,workout:3,record:3,voeding:2,doel:2,reeks:2,terug:2,feedback:2,rustdag:2,groet:2,typen:2,denkt:2,antwoord:3,voorstel:3,toegepast:2,storing:2};
 for(const [naam,n] of Object.entries(voor)){assert.equal(VARIANTEN[naam].length,2*n,naam);assert.equal(new Set(VARIANTEN[naam]).size,2*n,naam);}
 assert.deepEqual(VARIANTEN.record.slice(0,3),['record','record-stang','record-dans']);assert.deepEqual(VARIANTEN.typen.slice(0,2),['typen','typen-notitie']);
 // Geen twee standen zijn dezelfde combinatie van lagen.
 const lagen=namen.map(n=>JSON.stringify(STANDEN[n].a)),dubbel=namen.filter((n,i)=>lagen.indexOf(lagen[i])!==i).map(n=>`${n} = ${namen[lagen.indexOf(JSON.stringify(STANDEN[n].a))]}`);
 // Drie paren waren op 25/11 al gelijk (een tussendoortje dat ook bij een scenario hoort); er komt er geen bij.
 assert.deepEqual(dubbel.sort(),['rustdag-rek = tussen-rek','toegepast-buig = tussen-buig','workout-curl = tussen-curl']);
 // De nieuwe dingen zijn te zien in de tekening.
 const ziet=(stand,klasse)=>assert.match(mdktjeHtml({stand}),new RegExp(klasse),`${stand}: ${klasse}`);
 ziet('tussen-touw','mdktje-touw');ziet('tussen-jongleer','mdktje-bal-x');ziet('tussen-salto','mdktje-h-salto');ziet('tussen-muziek','mdktje-op mdktje-kom');ziet('tussen-vlinder','mdktje-vlinder');
 ziet('ochtend-zon','mdktje-zon');ziet('avond-maan','mdktje-maan');ziet('laat-deken','mdktje-h-lig');ziet('record-beker','mdktje-oogster');ziet('record-podium','mdktje-h-podium');
 ziet('doel-ring','mdktje-vul');ziet('doel-roos','mdktje-pijltje');ziet('reeks-vlammen','mdktje-aan');ziet('denkt-wolk','mdktje-wolkje');ziet('antwoord-ballon','mdktje-regel');
 ziet('voorstel-uitroep','mdktje-uitroep');ziet('toegepast-klap','mdktje-a-klap');ziet('storing-sleutel','mdktje-tandwiel');ziet('checkin-klembord','mdktje-teken');
 for(const naam of ['wang','schuin','klap','boven','lus'])assert.ok(Object.hasOwn(HOUDINGEN,naam),naam);
 // De tweede rust: beide armen hangen nog altijd naast hem (wens Maxime, 17/11), met andere tempo's.
 const rust2=mdktjeHtml({stand:'rust-kijk'});
 assert.equal(rust2.match(/mdktje-a-hang/g).length,2);assert.match(rust2,/mdktje-h-idle2/);assert.match(rust2,/mdktje-o-leef2/);assert.match(rust2,/mdktje-ab-i3/);assert.match(rust2,/mdktje-ab-i4/);assert.match(rust2,/mdktje-b-tik2/);
 // Zonder feestdag blijft er geen kleur: ook de nieuwe dingen zijn gebroken wit of lichtgeel.
 for(const naam of namen.filter(n=>!n.startsWith('feest-')))assert.doesNotMatch(mdktjeHtml({stand:naam}),/mdktje-(rood|groen|oranje|paars|geel|donker|s-rood|s-groen|s-goud|s-oranje)\b/,naam);
});

test('de rust: een figuur kiest één van de twee en houdt die vast; de tussendoortjes lopen in allebei',async()=>{
 // Standaard de eerste, ook na een animatie of een andere basis.
 const f=figuur({tussendoor:false});
 f.v.zetBasis('denkt');await f.k.vooruit(OVERGANG_MS);f.v.zetBasis('rust');await f.k.vooruit(OVERGANG_MS);
 f.v.zetBasis('typen');await f.k.vooruit(OVERGANG_MS);f.v.zetBasis('rust');await f.k.vooruit(OVERGANG_MS);
 assert.deepEqual(f.spoor().filter(x=>x.startsWith('rust')),['rust:stand','rust:overgang','rust:stand','rust:overgang','rust:stand']);
 // De pagina kiest (om de beurt per bezoek): dan is het de tweede, en die blijft het.
 let gevraagd=0;const kies=(naam,lijst)=>{if(naam==='rust'){gevraagd++;return lijst[1];}return lijst[0];};
 const g=figuur({kies});
 assert.deepEqual(g.spoor(),['rust-kijk:stand']);assert.equal(g.beeld[0].scenario,'rust');assert.equal(g.v.basis,'rust');
 await g.k.vooruit(4000);assert.equal(g.spoor().at(-1),`${TUSSENDOOR[0]}:overgang`,'ook in de tweede rust komt er een tussendoortje');
 await g.k.vooruit(OVERGANG_MS+STANDEN[TUSSENDOOR[0]].duur+OVERGANG_MS);assert.deepEqual([g.beeld.at(-1).naam,g.beeld.at(-1).scenario],['rust-kijk','rust']);
 const klaar=g.v.speel('groet');await g.k.vooruit(OVERGANG_MS+STANDEN.groet.duur+OVERGANG_MS);assert.equal(await klaar,true);assert.equal(g.v.stand,'rust-kijk');
 g.v.zetBasis('denkt');await g.k.vooruit(OVERGANG_MS);g.v.zetBasis('rust');await g.k.vooruit(OVERGANG_MS);assert.equal(g.v.stand,'rust-kijk');
 assert.equal(gevraagd,1,'één keer gekozen');g.v.stop();
 // Een figuur dat niet in rust begint, kiest pas als het in rust gaat.
 let later=0;const h=figuur({basis:'laat',kies:(naam,lijst)=>{if(naam==='rust')later++;return lijst[0];}});
 assert.equal(later,0);h.v.zetBasis('rust');assert.equal(later,1);h.v.stop();
 // Minder beweging: het stilstaande beeld van de gekozen rust.
 const stil=figuur({stil:true,kies:(naam,lijst)=>lijst[1]});assert.deepEqual(stil.spoor(),['rust-kijk:stand']);
 assert.match(lees('assets/ui/mdktje.js'),/const basisStandVan=naam=>naam==='rust'\?\(rustStand\?\?=standVan\('rust'\)\):standVan\(naam\);/);
});

test('de kleine figuurtjes bij een antwoord wisselen af, te beginnen bij de bekende',()=>{
 assert.deepEqual(KLEIN,{kalm:['kalm','kalm-kijk'],wipt:['wipt','wipt-stap']});assert.equal(kleinUitTekening,kleinStand);
 assert.deepEqual([0,1,2,3].map(n=>kleinStand('kalm',n)),['kalm','kalm-kijk','kalm','kalm-kijk']);
 assert.deepEqual([0,1,2].map(n=>kleinStand('wipt',n)),['wipt','wipt-stap','wipt']);
 for(const raar of [undefined,null,'x',NaN,-1,1.9])assert.ok(isStand(kleinStand('kalm',raar)),String(raar));
 assert.equal(kleinStand('bestaat-niet',1),'kalm-kijk');
 for(const stand of [...KLEIN.kalm,...KLEIN.wipt])assert.ok(isBasis(stand),stand);
 const chat=lees('assets/features/client/vraag.js');
 assert.match(chat,/import \{mdktjeSpeler,mdktjeHtml,kleinStand\} from '\.\.\/\.\.\/ui\/mdktje\.js';/);
 assert.match(chat,/mdktjeHtml\(\{grootte:22,stand:kleinStand\(wacht\?'wipt':'kalm',nr\)\}\)/);
 assert.match(chat,/const nrVan=tot=>berichten\.slice\(0,tot\)\.filter\(x=>x\.role==='assistant'\)\.length;/);
});

test('elke feestdag heeft twee animaties; de datum kiest, zodat het van jaar tot jaar of van dag tot dag wisselt',()=>{
 for(const [sleutel,f] of Object.entries(FEESTDAGEN)){
  assert.equal(f.standen.length,2,sleutel);assert.equal(f.standen[0],f.stand,sleutel);assert.notEqual(f.standen[1],f.stand,sleutel);
  for(const stand of f.standen){
   assert.ok(isStand(stand)&&stand.startsWith('feest-')&&STANDEN[stand].duur>=3000,stand);
   assert.doesNotMatch(mdktjeHtml({stand,draagt:f}),/undefined|NaN|null/,stand);
  }
 }
 assert.equal(new Set(Object.values(FEESTDAGEN).flatMap(f=>f.standen)).size,32,'32 feeststanden: zestien en bij elk een tweede (de twee dagen van herdenken delen er twee)');
 // Kerstmis duurt drie dagen: de bel, het cadeau, de bel. Het jaar erna omgekeerd.
 assert.deepEqual(['2026-12-24','2026-12-25','2026-12-26'].map(d=>feestdagOp(d).stand),['feest-kerst-bel','feest-kerst','feest-kerst-bel']);
 assert.deepEqual(['2027-12-24','2027-12-25','2027-12-26'].map(d=>feestdagOp(d).stand),['feest-kerst','feest-kerst-bel','feest-kerst']);
 assert.deepEqual(['2026-12-05','2026-12-06'].map(d=>feestdagOp(d).stand),['feest-sinterklaas','feest-sinterklaas-strooi']);
 // Een feest van één dag op een vaste datum wisselt elk jaar.
 assert.deepEqual([2026,2027,2028,2029].map(j=>feestdagOp(`${j}-02-14`).stand),['feest-valentijn-armen','feest-valentijn','feest-valentijn-armen','feest-valentijn']);
 assert.deepEqual(feestdagOp('2026-12-25').standen,['feest-kerst','feest-kerst-bel']);
 assert.equal(feestStand({stand:'feest-kerst'},'2026-12-24'),'feest-kerst','zonder lijst de ene animatie');
 // Herdenken blijft rustig, ook in de tweede animatie: geen sprong, geen lach, geen dingen in de lucht.
 for(const sleutel of ['allerheiligen','wapenstilstand']){
  const f=FEESTDAGEN[sleutel];assert.deepEqual(f.standen,['feest-stil','feest-stil-neig']);
  for(const stand of f.standen)assert.doesNotMatch(mdktjeHtml({stand,draagt:f}),/mdktje-l-(spring|hup|wieg|schommel|draaf)|mdktje-confetti|mdktje-vuurwerk|mdktje-o-blij|mdktje-noten/,stand);
 }
 // Armen boven het hoofd (het hart op Valentijn, klappen op Sinterklaas): de hoed van de dag gaat dan even af.
 assert.doesNotMatch(mdktjeHtml({stand:'toegepast-klap',draagt:FEESTDAGEN.sinterklaas}),/mdktje-draagt/);
 assert.doesNotMatch(mdktjeHtml({stand:'toegepast-ok',draagt:FEESTDAGEN.kerst}),/mdktje-draagt/);
 assert.match(mdktjeHtml({stand:'antwoord-open',draagt:FEESTDAGEN.kerst}),/mdktje-draagt/);
 assert.doesNotMatch(mdktjeHtml({stand:'workout-jack',draagt:FEESTDAGEN.kerst}),/mdktje-draagt/,'met de zweetband om geen muts erbovenop');
});

