// Elke oefening een tekening. Opdracht van Maxime (12/11/2026): "maak dat elke oefening een tekening heeft".
// De 553 oefeningen uit free-exercise-db hadden er geen. scripts/oefeningen-fed-tekeningen.json zegt nu per oefening
// welke tekening ze draagt: een van Workout Guide die dezelfde beweging toont (met een notitie waar de uitvoering
// afwijkt), of een eigen figuur dat scripts/maak-oefenfiguren.mjs tekent. Hier staat dat elke oefening gedekt is,
// dat het lichaam van een figuur klopt, en dat de bestanden in de repo zijn wat de beschrijvingen maken.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tweeBotten,capsule,cirkel,afstand,grenzen} from '../scripts/oefenfiguur/meetkunde.mjs';
import {los,lijf,MAAT,DIEPTE} from '../scripts/oefenfiguur/lijf.mjs';
import {inkt,pasOpVlak,STIJL,VLAK} from '../scripts/oefenfiguur/teken.mjs';
import {FIGUREN,slugVan,taferelen,inktVan,maakFiguur,isEigenFiguur} from '../scripts/maak-oefenfiguren.mjs';
import {tekeningVan,figuurSlug,werkOefenlijstBij,nieuweOefening,BRON} from '../scripts/sync-oefeningen-fed.mjs';
import {inUitbreiding} from '../scripts/sync-oefenbeelden.mjs';
import {geldigeTekening,isEigenFiguur as appHerkent,bronvermeldingHtml} from '../assets/features/client/oefenbeeld.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8')),json=pad=>JSON.parse(lees(pad));
const sharp=createRequire(import.meta.url)('sharp');
// De oefeningen uit openGym (zonder tekening) hebben hun eigen test: tests/oefeningen-opengym.test.mjs.
// De uitbreiding van de open oefenlijst achteraan (vanaf ex_10001) heeft haar tekeningen uit scripts/maak-open-oefenlijst.mjs:
// fed telt alleen de 553 van de volledige lijst.
const oefeningen=json('data/exercises.json').exercises.filter(o=>o.source!=='opengym'),fed=oefeningen.filter(o=>o.source===BRON&&!inUitbreiding(o));
const tekeningen=json('scripts/oefeningen-fed-tekeningen.json');
const bestaat=slug=>existsSync(new URL(`../data/exercise-art/${slug}.json`,import.meta.url));

test('twee botten naar een doel: het gewricht ligt op de juiste afstand, aan de gevraagde kant',()=>{
 const {gewricht,eind}=tweeBotten([0,100],[0,40],43,41.5,1);
 assert.ok(Math.abs(afstand([0,100],gewricht)-43)<1e-6);assert.ok(Math.abs(afstand(gewricht,eind)-41.5)<1e-6);
 assert.deepEqual(eind.map(v=>Math.round(v*1e6)/1e6),[0,40]);
 // +1 legt het gewricht links van de lijn naar het doel (bij een been dat naar beneden wijst: naar voren).
 assert.ok(gewricht[0]>0);assert.ok(tweeBotten([0,100],[0,40],43,41.5,-1).gewricht[0]<0);
 // Te ver: het ledemaat strekt zich naar het doel en haalt het niet.
 const ver=tweeBotten([0,100],[0,0],43,41.5,1);
 assert.ok(Math.abs(ver.eind[1]-(100-84.49))<0.01&&Math.abs(ver.eind[0])<1e-6);assert.ok(Math.abs(ver.gewricht[0])<1.5);
 // Te dichtbij: de twee botten vouwen zover ze kunnen.
 assert.ok(afstand([0,100],tweeBotten([0,100],[0,99.9],43,41.5,1).eind)>=1.5-0.02);
});

test('de vormen zijn gesloten veelhoeken rond de gevraagde maten',()=>{
 const rond=cirkel([10,20],5),g=grenzen([rond]);
 assert.ok(Math.abs(g.minX-5)<0.05&&Math.abs(g.maxX-15)<0.05&&Math.abs(g.minY-15)<0.05&&Math.abs(g.maxY-25)<0.05);
 const lid=capsule([0,0],[30,0],6,3),k=grenzen([lid]);
 assert.ok(Math.abs(k.minX+6)<0.05&&Math.abs(k.maxX-33)<0.05&&Math.abs(k.maxY-6)<0.05&&Math.abs(k.minY+6)<0.05);
 // Twee cirkels op dezelfde plaats, of de ene in de andere: gewoon de grootste cirkel.
 assert.equal(capsule([0,0],[0,0],6,3).length,cirkel([0,0],6).length);assert.equal(capsule([0,0],[1,0],6,3).length,cirkel([0,0],6).length);
});

test('het lichaam van opzij: rechtop is het 1,73 m, met de voeten op de grond en de handen op dijhoogte',()=>{
 const g=los('zij',{});
 assert.deepEqual(g.H,[0,MAAT.enkel+MAAT.scheen+MAAT.dij]);
 assert.ok(Math.abs(g.AV[1]-MAAT.enkel)<0.05&&Math.abs(g.AA[1]-MAAT.enkel)<0.05,'de enkels staan op enkelhoogte');
 assert.ok(g.C[1]+10.9>168&&g.C[1]+10.9<178,`kruin op ${g.C[1]+10.9}`);
 assert.ok(g.GV[1]>74&&g.GV[1]<90,`hand op ${g.GV[1]}`);
 // Voorover vanuit de heup: de schouder komt voor de heup, het hoofd blijft eraan vast.
 const buk=los('zij',{romp:30});assert.ok(buk.S[0]>40&&buk.S[1]<g.S[1]-20);
 // Op de rug liggen: het hoofd ligt links, de romp plat.
 const lig=los('zij',{heup:[0,12.5],romp:180});assert.ok(lig.S[0]<-45&&Math.abs(lig.S[1]-12.5)<0.5&&lig.C[0]<lig.S[0]);
 // Een doel voor de hand: de greep komt er precies, zolang het binnen bereik ligt.
 const reik=los('zij',{arm:{p:[30,120]}});assert.ok(afstand(reik.GV,[30,120])<0.01);
 // Een doel mag een punt op de romp zijn, en een anker zet het hele figuur aan dat punt vast.
 const hang=los('zij',{arm:{r:[90,90]},anker:['GV',[0,230]]});assert.ok(afstand(hang.GV,[0,230])<0.01&&hang.H[1]<hang.S[1]&&hang.S[1]<230);
 // De onderdelen: verste arm en been achteraan, dan de romp, dan het been en de arm aan de kant van de kijker.
 const delen=lijf(g);
 assert.deepEqual(delen.map(d=>d.diepte),[DIEPTE.armA,DIEPTE.beenA,DIEPTE.romp,DIEPTE.beenV,DIEPTE.armV]);
 assert.ok(delen.every(d=>d.soort==='vlak'&&d.vormen.length>0&&d.vormen.flat(2).every(Number.isFinite)));
 // Waar been en arm aan de romp vastzitten, krijgen ze geen eigen lijn.
 assert.ok(delen[3].zonderRand&&delen[4].zonderRand&&!delen[2].zonderRand);
});

test('het lichaam van voren: links en rechts zijn elkaars spiegelbeeld',()=>{
 const g=los('voor',{arm:{r:[10,40]},been:{p:[30,MAAT.enkel]}});
 for(const [r,l] of [['SR','SL'],['ER','EL'],['GR','GL'],['HR','HL'],['KR','KL'],['AR','AL']]){
  assert.ok(Math.abs(g[r][0]+g[l][0])<1e-6&&Math.abs(g[r][1]-g[l][1])<1e-6,`${r} en ${l}`);
 }
 assert.ok(g.GR[0]>g.SR[0]&&g.AR[0]>20);
 // Een doel voor één kant blijft een plaats op het beeld.
 const een=los('voor',{armL:{p:[-40,120]}});assert.ok(afstand(een.GL,[-40,120])<0.01);
});

test('de inkt: de eerste pose in een vette lijn, de tweede in een dunne dubbele lijn, op dezelfde plaats',()=>{
 const t=[lijf(los('zij',{})),lijf(los('zij',{arm:{r:[88,90]}}))],T=pasOpVlak(t);
 // Het geheel past op het tekenvlak, met wat lucht.
 const g=grenzen(t.flatMap(tafereel=>tafereel.flatMap(d=>d.vormen)));
 for(const [x,y] of [[g.minX,g.minY],[g.maxX,g.maxY]]){const X=T.ox+T.s*x,Y=T.oy-T.s*y;assert.ok(X>=10&&X<=VLAK-10&&Y>=10&&Y<=VLAK-10,`${X},${Y}`);}
 const vet=inkt(t[0],STIJL.vet,T),dubbel=inkt(t[1],STIJL.dubbel,T);
 assert.match(vet,/stroke="#fff" stroke-width="6"/);assert.doesNotMatch(vet,/stroke-width="9\.6"/);
 assert.match(dubbel,/stroke="#fff" stroke-width="9\.6"/);assert.match(dubbel,/stroke="#000" stroke-width="6\.3"/);assert.match(dubbel,/stroke="#fff" stroke-width="3\.3"/);
 // Alleen wit en zwart: wit is lijn, zwart is geen lijn.
 for(const beeld of [vet,dubbel])assert.deepEqual([...new Set(beeld.match(/#[0-9a-f]{3,6}/g))].sort(),['#000','#fff']);
});

test('elke oefening van free-exercise-db staat precies één keer bij de tekeningen',()=>{
 const zelfde=Object.keys(tekeningen.tekening),variant=Object.keys(tekeningen.variant),figuur=tekeningen.figuur;
 assert.deepEqual([zelfde.length,variant.length,figuur.length],[29,271,253]);
 const alle=[...zelfde,...variant,...figuur];
 assert.equal(new Set(alle).size,alle.length,'geen oefening staat dubbel');
 assert.deepEqual([...alle].sort(),fed.map(o=>o.bron_id).sort(),'elke oefening is gedekt, en er staat niets te veel');
 assert.match(tekeningen.toelichting,/precies één keer/);
 // Een tekening van Workout Guide bestaat en is geen eigen figuur; een notitie is één of twee korte zinnen.
 for(const slug of Object.values(tekeningen.tekening)){assert.ok(bestaat(slug),slug);assert.equal(isEigenFiguur(slug),false,slug);}
 for(const [id,[slug,notitie]] of Object.entries(tekeningen.variant)){
  assert.ok(bestaat(slug),`${id}: ${slug}`);assert.equal(isEigenFiguur(slug),false,slug);
  assert.ok(notitie.length>=25&&notitie.length<=130,`${id}: ${notitie.length} tekens`);
  assert.match(notitie,/^[A-ZÉ][^\n]*\.$/,id);assert.doesNotMatch(notitie,/ {2}|\s[.;,]|—/,id);
  assert.match(notitie,/afgebeeld|getoond/,`${id}: de notitie zegt wat de tekening toont`);
 }
 // De eigen figuren: voor elk id in de lijst bestaat een beschrijving, en omgekeerd; in de volgorde van de oefenlijst.
 assert.deepEqual([...figuur].sort(),Object.keys(FIGUREN).sort());
 const plaats=new Map(fed.map((o,i)=>[o.bron_id,i]));
 assert.deepEqual(figuur,[...figuur].sort((a,b)=>plaats.get(a)-plaats.get(b)));
 // En de oefenlijst zegt hetzelfde.
 for(const o of fed){
  assert.deepEqual({art:o.art,...(o.image_note?{image_note:o.image_note}:{})},tekeningVan(o.bron_id,tekeningen),o.bron_id);
  assert.ok(bestaat(o.art),`${o.bron_id}: ${o.art}`);
 }
 assert.equal(fed.filter(o=>o.image_note).length,271);assert.equal(fed.filter(o=>isEigenFiguur(o.art)).length,253);
 // Geen enkele oefening van de drie oudere bronnen is nog zonder tekening.
 assert.deepEqual(oefeningen.filter(o=>!o.art).map(o=>o.id),[]);
});

test('de tekening van een oefening: zelfde, variant met notitie, of eigen figuur',()=>{
 const t={tekening:{A:'squat'},variant:{B:['deadlift','Basisbeweging getoond; sta op een verhoging.']},figuur:['Clean_and_Jerk']};
 assert.deepEqual(tekeningVan('A',t),{art:'squat'});
 assert.deepEqual(tekeningVan('B',t),{art:'deadlift',image_note:'Basisbeweging getoond; sta op een verhoging.'});
 assert.deepEqual(tekeningVan('Clean_and_Jerk',t),{art:'mdk-clean-and-jerk'});
 assert.deepEqual(tekeningVan('Onbekend',t),{});assert.deepEqual(tekeningVan('A',undefined),{});
 assert.throws(()=>tekeningVan('A',{...t,figuur:['A']}),/A staat meer dan één keer bij de tekeningen/);
 // De naam van een figuur: mdk- en het id in kleine letters met streepjes. De app aanvaardt alleen zulke namen.
 assert.equal(figuurSlug('3_4_Sit-Up'),'mdk-3-4-sit-up');assert.equal(figuurSlug('Front_Cone_Hops_or_hurdle_hops'),'mdk-front-cone-hops-or-hurdle-hops');assert.equal(slugVan,figuurSlug);
 for(const id of Object.keys(FIGUREN)){assert.match(slugVan(id),/^mdk-[a-z0-9]+(?:-[a-z0-9]+)*$/,id);assert.equal(appHerkent(slugVan(id)),true);}
 assert.equal(new Set(Object.keys(FIGUREN).map(slugVan)).size,Object.keys(FIGUREN).length,'geen twee figuren met dezelfde naam');
 // In de oefenlijst: art na het materiaal, de notitie na de spieren.
 const item={id:'B',name:'Deficit Deadlift',equipment:'barbell',primaryMuscles:['lower back'],secondaryMuscles:[],category:'strength'};
 assert.deepEqual(Object.keys(nieuweOefening(item,'ex_900',t)),['id','name_nl','name_en','spiergroep','secundair','equipment','art','spieren','hulpspieren','image_note','source','bron_id']);
 // Wie een tekeningenbestand meegeeft, moet elke oefening dekken en mag er geen te veel noemen.
 const bron=[item,{...item,id:'A',name:'Squat Variant'},{...item,id:'Clean_and_Jerk',name:'Clean and Jerk'}];
 assert.deepEqual(werkOefenlijstBij([],bron,{},t).map(o=>o.art),['deadlift','squat','mdk-clean-and-jerk']);
 assert.throws(()=>werkOefenlijstBij([],[...bron,{...item,id:'C',name:'Nog Een'}],{},t),/geen tekening voor C/);
 assert.throws(()=>werkOefenlijstBij([],[item,bron[2]],{},t),/tekening voor een oefening die niet toegevoegd wordt: A/);
});

test('elk figuur heeft twee verschillende poses met eindige maten, en het aanzicht en de groep staan erbij',()=>{
 const groepen=new Map();
 for(const [id,figuur] of Object.entries(FIGUREN)){
  assert.ok(['zij','voor'].includes(figuur.aanzicht),id);assert.equal(figuur.poses.length,2,id);
  groepen.set(figuur.groep,(groepen.get(figuur.groep)||0)+1);
  const t=taferelen(figuur);
  for(const tafereel of t){
   assert.ok(tafereel.length>=5,id);
   for(const deel of tafereel){
    assert.ok(['vlak','draad','wis'].includes(deel.soort)&&Number.isFinite(deel.diepte),`${id}: ${deel.soort}`);
    for(const punten of [...(deel.vormen||[]),...(deel.lijnen||[]),...(deel.binnen||[])])for(const [x,y] of punten)assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<420&&y>-40&&y<420,`${id}: ${x},${y}`);
   }
  }
  const [een,twee]=inktVan(figuur);assert.notEqual(een.replace(/id="r\d+[km]"|url\(#r\d+[km]\)/g,''),twee.replace(/id="r\d+[km]"|url\(#r\d+[km]\)/g,''),`${id}: de twee poses verschillen`);
 }
 assert.deepEqual(Object.fromEntries(groepen),{gewichtheffen:32,kettlebell:48,strongman:31,sprongen:56,kracht:86});
});

test('de bestanden in de repo zijn wat de beschrijvingen maken',async()=>{
 // Drie figuren opnieuw maken (van opzij met een halter, van voren met een kettlebell, met een slee) en als beeld
 // vergelijken: een andere versie van de beeldbibliotheek mag een haar verschillen.
 for(const id of ['Clean','Kettlebell_Windmill','Sled_Push']){
  const slug=slugVan(id),bewaard=json(`data/exercise-art/${slug}.json`),nieuw=await maakFiguur(FIGUREN[id]);
  assert.ok(geldigeTekening(nieuw),slug);assert.deepEqual(nieuw.vb,bewaard.vb,slug);
  for(const i of [0,1]){
   const tel=async d=>{const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024"><rect width="512" height="512" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`;return (await sharp(Buffer.from(svg)).flatten({background:'#000'}).greyscale().raw().toBuffer());};
   const a=await tel(bewaard.f[i]),b=await tel(nieuw.f[i]);let anders=0,inktPunten=0;
   for(let k=0;k<a.length;k++){if(a[k]>=128)inktPunten++;if((a[k]>=128)!==(b[k]>=128))anders++;}
   assert.ok(inktPunten>8000&&anders/inktPunten<0.01,`${slug}, pose ${i+1}: ${anders} van ${inktPunten} beeldpunten anders`);
  }
 }
});

test('de app toont een eigen figuur zonder de vermelding van Workout Guide',()=>{
 assert.equal(bronvermeldingHtml('mdk-sled-push'),'');assert.match(bronvermeldingHtml('squat'),/Bryl Lim/);
 const pagina=lees('app/workout.html');
 // Sinds 2/12/2026 toont het grote venster de animatie (eigen werk); de vermelding komt er alleen bij als de
 // tekening van Workout Guide er staat omdat de animatie niet laadde.
 assert.match(pagina,/else if \(getoond === 'tekening' && bronvermeldingHtml\(ex\.art\)\) plek\.insertAdjacentHTML\('beforeend', `<p class="oefenbeeld-bron">\$\{bronvermeldingHtml\(ex\.art\)\}<\/p>`\);/);
 // De notitie bij een variant staat in het grote venster, onder het beeld waar ze bij hoort (22/12/2026: niet meer op
 // het blad van de oefening, dat op één scherm past).
 assert.match(pagina,/\$\{ex\.image_note \? `<p class="oefenbeeld-notitie">\$\{escapeHtml\(ex\.image_note\)\}<\/p>` : ''\}/);
 // De herkomst: ATTRIBUTION.md noemt de eigen figuren apart, en het maakscript zegt dat ze eigen werk zijn.
 assert.match(lees('data/exercise-art/ATTRIBUTION.md'),/## Eigen figuren[\s\S]*mdk-[\s\S]*geen bewerking van een tekening van Workout Guide/);
 assert.match(lees('scripts/maak-oefenfiguren.mjs'),/geen bewerking van een bestaande tekening/);
});
