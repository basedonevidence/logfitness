import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {volgDag} from '../assets/features/client/dagwissel.js';
import * as openTraining from '../assets/features/client/open-training-model.js';
import {leesTrainingStaat,trainingSleutel} from '../assets/features/client/training-staat.js';
const {nietBewaard}=openTraining;

// Een telefoon laat de app gewoon openstaan (27/12/2026). Wie 's ochtends terugkwam op Voeding, het beginscherm of een
// training, stond nog op gisteren en logde daar ook op.
function toestel(begin){
 const doen={},luister={addEventListener:(soort,doe)=>{(doen[soort]??=[]).push(doe);}},doc={...luister,visibilityState:'visible'},gemeld=[];
 let nu=begin;
 volgDag(begin,dag=>gemeld.push(dag),{dag:()=>nu,doc,venster:luister});
 const gebeurt=soort=>doen[soort].forEach(doe=>doe());
 return {gemeld,
  weg(){doc.visibilityState='hidden';gebeurt('visibilitychange');},
  terug(dag){nu=dag;doc.visibilityState='visible';gebeurt('visibilitychange');},
  uitGeheugen(dag){nu=dag;gebeurt('pageshow');}};
}

test('wie terugkomt op een andere dag, krijgt die dag, één keer',()=>{
 const t=toestel('2027-01-14');
 t.weg();t.terug('2027-01-14');
 assert.deepEqual(t.gemeld,[],'dezelfde avond: er verandert niets');
 t.weg();t.terug('2027-01-15');t.weg();t.terug('2027-01-15');
 assert.deepEqual(t.gemeld,['2027-01-15']);
 t.weg();t.terug('2027-01-18');
 assert.deepEqual(t.gemeld,['2027-01-15','2027-01-18']);
});

test('zolang de app op de achtergrond staat, gebeurt er niets',()=>{
 const t=toestel('2027-01-14');
 t.terug('2027-01-14');t.weg();
 const slaapt=toestel('2027-01-14');
 slaapt.weg();slaapt.uitGeheugen('2027-01-15');
 assert.deepEqual(slaapt.gemeld,[]);
 slaapt.terug('2027-01-15');
 assert.deepEqual(slaapt.gemeld,['2027-01-15']);
});

test('ook een pagina die de browser uit het geheugen terugzet, kijkt naar de dag',()=>{
 const t=toestel('2027-01-14');
 t.uitGeheugen('2027-01-15');
 assert.deepEqual(t.gemeld,['2027-01-15']);
});

test('een training blijft die van haar eigen dag zolang er sets staan die nergens bewaard zijn',()=>{
 const set={reps:'8',kg:'80'},leeg={reps:'',kg:''};
 assert.equal(nietBewaard({sets:{'0_ex_001':[set,leeg]},gewijzigd:5}),true);
 assert.equal(nietBewaard({sets:{'0_ex_001':[set]}}),true,'ook van voor de app bijhield wanneer er iets wijzigde');
 assert.equal(nietBewaard({sets:{'0_ex_001':[leeg]},notes:{'0_ex_001':'toestel 4'},gewijzigd:5}),false,'nog niets gedaan');
 assert.equal(nietBewaard({sets:{'0_ex_001':[set]},gewijzigd:5,completedId:'w1'}),false,'al bewaard');
 // Zonder verbinding afgerond: ze wacht in de wachtrij, en gaat daar vanzelf uit mee. Wijzigde er daarna nog iets, dan niet.
 assert.equal(nietBewaard({sets:{'0_ex_001':[set]},gewijzigd:5,afgerond:9}),false);
 assert.equal(nietBewaard({sets:{'0_ex_001':[set]},gewijzigd:12,afgerond:9}),true);
 assert.equal(nietBewaard(null),false);
});

// Wat elke pagina met die nieuwe dag doet.
const lees=naam=>readFileSync(new URL(`../assets/features/client/${naam}`,import.meta.url),'utf8');
// Het echte stuk van de Voedingspagina, met nagebootste bladen: op welke dag staat de klant 's ochtends, en wat ligt er nog
// open? `open`: wat er 's avonds openlag, van onder naar boven. `staat`: de stand van de pagina. `delen`: de elementen waar ze
// naar kijkt.
function ochtendOpVoeding(open,{dag='2027-01-14',staat={},delen={}}={}){
 const stuk=lees('pagina-voeding.js').match(/(?:const nogNietsIn = \{[\s\S]*?\n    \};\n    )?volgDag\(vandaag, \(nu\) => \{[\s\S]*?\n    \}\);/)?.[0]||'';
 const modalStack=open.filter(id=>!id.endsWith('-dialog')),vensters=open.filter(id=>id.endsWith('-dialog')).map(id=>({id}));
 const erop={'eigen-naam':{value:''},'eigen-gram':{value:''},'modal-doelen':{hasAttribute:()=>false},'meal-text-input':{value:''},...delen};
 let nieuweDag,staatOp=dag,kop=false;
 const omgeving={vandaag:'2027-01-14',dag,modalStack,opbouw:null,keuze:null,streepjesBezig:false,eigenVelden:['naam','gram'],
  $:id=>erop[id]??null,document:{querySelectorAll:()=>vensters,querySelector:()=>vensters[0]??null},
  beschrijfBlad:{close:()=>vensters.splice(0,Infinity,...vensters.filter(({id})=>id!=='meal-text-dialog'))},sluitAlles:()=>{modalStack.length=0;},
  gaNaarDag:naar=>{staatOp=naar;kop=true;},zetDagKop:()=>{kop=true;},volgDag:(_,doe)=>{nieuweDag=doe;},...staat};
 new Function(...Object.keys(omgeving),stuk)(...Object.values(omgeving));
 nieuweDag('2027-01-15');return {dag:staatOp,kop,open:[...modalStack,...vensters.map(({id})=>id)]};
}
for(const [wat,...ochtend] of [
 ['geen blad',[]],
 ['het zoekblad',['modal-zoek']],
 ['de lijst van Mijn maaltijden',['modal-zoek','modal-maaltijden']],
 ['het streepjesvenster',['modal-zoek','modal-streepjescode']],
 ['een lege eigen maaltijd',['modal-zoek','modal-eigen']],
 ['Beschrijf het, met een leeg veld',['modal-zoek','meal-text-dialog'],{delen:{'meal-text-input':{value:' '}}}],
 ['de doelen, zonder wijziging',['modal-doelen']],
])test(`Voeding gaat mee naar de nieuwe dag, en wat openlag gaat dicht: ${wat}`,()=>{
 assert.deepEqual(ochtendOpVoeding(...ochtend),{dag:'2027-01-15',kop:true,open:[]});
});
for(const [wat,...ochtend] of [
 ['een portie',['modal-zoek','modal-portie']],
 ['een portie van iets wat er al stond',['modal-wijzig']],
 ['het aantal porties van een eigen maaltijd',['modal-zoek','modal-maaltijden'],{delen:{'maaltijden-kiezer':{}}}],
 ['een maaltijd in opbouw',['modal-zoek'],{staat:{opbouw:{items:[]}}}],
 ['een ingrediënt voor een maaltijd die hij nakijkt',['modal-zoek','modal-streepjescode'],{staat:{keuze:{}}}],
 ['een streepjescode die opgezocht wordt',['modal-zoek','modal-streepjescode'],{staat:{streepjesBezig:true}}],
 ['een eigen maaltijd waar al iets in staat',['modal-zoek','modal-eigen'],{delen:{'eigen-gram':{value:'350'}}}],
 ['een beschrijving',['modal-zoek','meal-text-dialog'],{delen:{'meal-text-input':{value:'twee boterhammen'}}}],
 ['de porties na een beschrijving',['modal-zoek','meal-text-dialog'],{delen:{'meal-text-input':null}}],
 ['een foto',['modal-zoek','photo-dialog']],
 ['een ander doel',['modal-doelen'],{delen:{'modal-doelen':{hasAttribute:naam=>naam==='data-vraagt'}}}],
 ['een andere dag die hij zelf koos',[],{dag:'2027-01-13'}],
])test(`Voeding blijft bij de dag waarop de klant begon: ${wat}`,()=>{
 const [open,{dag='2027-01-14'}={}]=ochtend;assert.deepEqual(ochtendOpVoeding(...ochtend),{dag,kop:true,open});
});
test('niets op Voeding onthoudt de dag van het openen nog apart',()=>{
 const pagina=lees('pagina-voeding.js');
 assert.match(pagina,/let vandaag = today\(\);/);assert.match(pagina,/const morgen = \(\) => dagPlus\(vandaag, 1\);/);assert.doesNotMatch(pagina,/\bMORGEN\b/);
});
test('het beginscherm laadt de nieuwe dag, zonder de bevestiging van de training van gisteren',()=>{
 assert.match(lees('today.js'),/volgDag\(today\(\),\(\)=>\{history\.replaceState\(history\.state,'',location\.pathname\);load\(\);\}\);/);
});
// De apps hebben hier geen test die hun schermen opent. Dit bewaakt enkel dat het beginscherm op de terugkeer van de app let.
test('ook in de iPhone- en de Android-app leest het beginscherm opnieuw als de app terugkomt',()=>{
 const app=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 const iphone=app('ios/MDKLoggen/BeginScherm.swift'),terug=iphone.split('UIApplication.willEnterForegroundNotification')[1]?.slice(0,260)??'';
 assert.match(terug,/nieuweDag\(\)\s+if navigatie\.tab == \.vandaag[\s\S]*await laad\(\)/);
 // Op een andere dag gaat gisteren meteen weg, op de tegels en bij de kleine doelen op de kaart.
 assert.match(iphone,/if dag\.datum != vandaag \{ dag = BeginDag\(datum: vandaag\) \}/);
 assert.match(iphone,/HoofddoelKaart\(stand: stand, vandaag: dag\.datum,/);
 assert.match(iphone,/if !stand\.telt\(doel, op: vandaag\) \{ met\.huidig = nil \}/);
 // Meer leest dan ook opnieuw: een bericht dat de coach intussen stuurde, staat meteen in de eerste rij.
 const meer=app('ios/MDKLoggen/MeerScherm.swift').split('UIApplication.willEnterForegroundNotification')[1]?.slice(0,200)??'';
 assert.match(meer,/if navigatie\.tab == \.meer, navigatie\.paden\[\.meer\]\?\.isEmpty \?\? true \{ Task \{ await laad\(\) \} \}/);
 assert.match(app('android/app/src/main/kotlin/com/mdkpersonalcoaching/loggen/Schil.kt'),/LifecycleResumeEffect\(nav\.tab\) \{ if \(nav\.tab == Tab\.VANDAAG\) model\.laad\(\)/);
});
// Het echte stuk van de trainingspagina, met een nagebootste opslag: op welk adres staat de klant 's ochtends, en wat staat er
// onder welke dag op het toestel? `gisteren`: hoe hij de training achterliet. `pagina`: waar de pagina mee bezig is.
function ochtendInTraining(gisteren,{ligtEr={},vol=false,...pagina}={}){
 const stuk=lees('pagina-workout.js').match(/volgDag\(today\(\), \(\w*\) => \{[\s\S]*?\n\}\);/)?.[0]||'',sleutel=dag=>trainingSleutel('klant','p','w',dag);
 const bewaard=new Map(Object.entries({...(gisteren&&{'2027-01-14':gisteren}),...ligtEr}).map(([dag,staat])=>[sleutel(dag),JSON.stringify(staat)]));
 const localStorage={getItem:k=>bewaard.get(k)??null,removeItem:k=>bewaard.delete(k),setItem(k,v){if(vol)throw new Error('QuotaExceededError');bewaard.set(k,v);}};
 let nieuweDag,adres='',getekend=0;
 const omgeving={...openTraining,trainingSleutel,localStorage,today:()=>'2027-01-14',volgDag:(_,doe)=>{nieuweDag=doe;},
  sessie:{user:{id:'klant'}},programId:'p',workoutId:'w',datum:'2027-01-14',STATE_KEY:sleutel('2027-01-14'),state:leesTrainingStaat(JSON.stringify(gisteren)),
  workout:{},bezig:false,modalStack:[],heeftWijzigingen:()=>false,render:()=>{getekend++;},
  history:{state:null,replaceState:(_,__,naar)=>{adres=naar;}},location:{replace:naar=>{adres=naar;}},...pagina};
 new Function(...Object.keys(omgeving),stuk)(...Object.values(omgeving));
 nieuweDag('2027-01-15');
 return {adres,getekend,toestel:Object.fromEntries([...bewaard].map(([k,v])=>[k.slice(-10),JSON.parse(v)]))};
}
const VANDAAG='/app/workout.html?program=p&workout=w',GISTEREN=`${VANDAAG}&datum=2027-01-14`;
const TRAINING=leesTrainingStaat(JSON.stringify({sessionId:'s1',gewijzigd:5}));
const GEDAAN={...TRAINING,sets:{'0_ex_001':[{reps:'8',kg:'80'}]}};
// Klaargezet zonder een set te doen: een wissel, een notitie en een extra oefening.
const KLAARGEZET={...TRAINING,swaps:{0:{exercise:{id:'ex_009'},original_id:'ex_001'}},notes:{'0_ex_009':'bank 3'},
 extra:[{id:'e1',exercise:{id:'ex_005'}}],sets:{'0_ex_009':[{reps:'',kg:''}],'x-e1_ex_005':[{reps:'',kg:''}]}};
test('een training met sets die nog niet bewaard zijn, blijft staan onder haar eigen datum',()=>{
 for(const [staat,pagina] of [[GEDAAN,{}],[{...GEDAAN,completedId:'w1'},{heeftWijzigingen:()=>true}]])
  assert.deepEqual(ochtendInTraining(staat,pagina),{adres:GISTEREN,getekend:1,toestel:{'2027-01-14':staat}});
});
test('anders begint de training van vandaag, en wat al bewaard is of in de wachtrij staat, blijft bij gisteren',()=>{
 for(const staat of [{...GEDAAN,completedId:'w1'},{...GEDAAN,afgerond:9},{...KLAARGEZET,completedId:'w1'},{...KLAARGEZET,afgerond:9}])
  assert.deepEqual(ochtendInTraining(staat),{adres:VANDAAG,getekend:0,toestel:{'2027-01-14':staat}});
 // Laadde de training niet, dan staat er niets op het scherm. De sets blijven op het toestel, onder hun eigen dag.
 assert.deepEqual(ochtendInTraining(GEDAAN,{workout:null}),{adres:VANDAAG,getekend:0,toestel:{'2027-01-14':GEDAAN}});
});
test('wat de klant de avond ervoor klaarzette zonder een set te doen, gaat mee naar vandaag',()=>{
 assert.deepEqual(ochtendInTraining(KLAARGEZET),{adres:VANDAAG,getekend:0,toestel:{'2027-01-15':KLAARGEZET}});
});
// De pagina stond al open, en de klant ging intussen verder in de chat of in een ander venster: dat schrijft onder dezelfde
// sleutel. Wat er nu op het toestel staat, telt dus, en niet wat deze pagina zich herinnert (`state`). Hier kreeg de pagina geen teken; nam
// ze het wel over (training-volgen.js), dan blijft ze bij gisteren: trainingspagina.test.mjs.
test('sets die intussen in de chat of een ander venster ingevuld zijn, blijven bij gisteren staan',()=>{
 for(const toestel of [GEDAAN,{...GEDAAN,completedId:'w1'},{...GEDAAN,afgerond:9}])for(const state of [TRAINING,KLAARGEZET])
  assert.deepEqual(ochtendInTraining(toestel,{state}),{adres:VANDAAG,getekend:0,toestel:{'2027-01-14':toestel}});
});
test('wat de klant intussen elders klaarzette, gaat mee, en wat hij elders wiste, komt niet terug',()=>{
 assert.deepEqual(ochtendInTraining(KLAARGEZET,{state:TRAINING}),{adres:VANDAAG,getekend:0,toestel:{'2027-01-15':KLAARGEZET}});
 assert.deepEqual(ochtendInTraining(null,{state:KLAARGEZET}),{adres:VANDAAG,getekend:0,toestel:{}});
});
test('staat er vandaag al iets, of is de opslag vol, dan blijft alles op het toestel zoals het is',()=>{
 assert.deepEqual(ochtendInTraining(KLAARGEZET,{ligtEr:{'2027-01-15':GEDAAN}}),{adres:VANDAAG,getekend:0,toestel:{'2027-01-14':KLAARGEZET,'2027-01-15':GEDAAN}});
 assert.deepEqual(ochtendInTraining(KLAARGEZET,{vol:true}),{adres:VANDAAG,getekend:0,toestel:{'2027-01-14':KLAARGEZET}});
});
test('wordt de training net bewaard, of staat het blad met de spieren er, dan gebeurt er niets',()=>{
 for(const pagina of [{bezig:true},{modalStack:['modal-klaar']}])assert.deepEqual(ochtendInTraining(GEDAAN,pagina),{adres:'',getekend:0,toestel:{'2027-01-14':GEDAAN}});
});
