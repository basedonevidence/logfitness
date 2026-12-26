import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {TABS,DIEP,ZONDER,SOORTEN,SLEUTEL,plek,overgangSoort,kopScript} from '../assets/ui/overgang.js';
import {kopBlok,klantPaginas,ZONDER_SCHIL} from '../scripts/sync-klant-schil.mjs';
import {navigatieHtml} from '../assets/ui/shell.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const bestand=pad=>new URL(`../${pad==='/app/'?'app/index.html':pad.slice(1)}`,import.meta.url);

test('de tabs zijn die van het menu, in dezelfde volgorde, en elke genoemde pagina bestaat',()=>{
 assert.deepEqual([...TABS],[...navigatieHtml(false,'vandaag').matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]));
 for(const pad of [...TABS,...Object.keys(DIEP),...ZONDER])assert.ok(existsSync(bestand(pad)),pad);
 assert.deepEqual(ZONDER.map(p=>p.replace('/app/','')).sort(),[...ZONDER_SCHIL].sort(),'pagina\'s zonder schil hebben geen richting');
 for(const pad of Object.keys(DIEP)){assert.equal(DIEP[pad],2,pad);assert.ok(!TABS.includes(pad),pad);}
 assert.deepEqual([...SOORTEN],['vooruit','terug','rechts','links']);
});

test('plek: het pad zonder vraag of anker; een schema op de trainingspagina is een pagina achter de tab',()=>{
 assert.equal(plek('/app/'),'/app/');
 assert.equal(plek('/app/index.html'),'/app/');
 assert.equal(plek('/app'),'/app/');
 assert.equal(plek('/app/?workout=opgeslagen'),'/app/');
 assert.equal(plek('/app/voeding.html?dag=2026-11-12#doelen'),'/app/voeding.html');
 assert.equal(plek('/app/programma.html'),'/app/programma.html');
 assert.equal(plek('/app/programma.html?id=p-1'),'/app/programma.html?id');
 assert.equal(plek('/app/programma.html?x=1&id=p-1#top'),'/app/programma.html?id');
 assert.equal(plek('/app/programma.html?pid=p-1'),'/app/programma.html','alleen de vraag id telt');
 assert.equal(plek('/app/workout.html?program=p&workout=w&id=3'),'/app/workout.html');
 // Een deel van Meer of Progressie (22/12/2026) is ook een pagina achter de tab.
 assert.equal(plek('/app/meer.html?deel=hulp'),'/app/meer.html?deel');assert.equal(plek('/app/meer.html?x=1&deel=mdktje#a'),'/app/meer.html?deel');
 assert.equal(plek('/app/progressie.html?deel=kracht'),'/app/progressie.html?deel');assert.equal(plek('/app/meer.html?onderdeel=hulp'),'/app/meer.html');
 assert.equal(plek(''),'');assert.equal(plek(null),'');assert.equal(plek(undefined),'');
});

test('tussen twee tabs schuift de inhoud opzij, in de volgorde van het menu',()=>{
 for(const [a,van] of TABS.entries())for(const [b,naar] of TABS.entries()){
  assert.equal(overgangSoort(van,naar),a===b?'':b>a?'rechts':'links',`${van} → ${naar}`);
  // Terug in de geschiedenis verandert daar niets aan: de tabs liggen vast naast elkaar.
  assert.equal(overgangSoort(van,naar,true),a===b?'':b>a?'rechts':'links',`${van} → ${naar} (terug)`);
 }
 assert.equal(overgangSoort('/app/index.html','/app/progressie.html'),'rechts');
 assert.equal(overgangSoort('/app/voeding.html?dag=2026-11-12','/app/'),'links');
});

test('een pagina achter een tab komt van rechts; terug naar een tab schuift ze naar rechts weg',()=>{
 for(const pad of ['/app/daglog.html','/app/kompas.html','/app/vraag.html','/app/kookboek.html','/app/maaltijden.html','/app/workout.html','/app/metingen.html','/app/programma.html?id=p-1']){
  for(const tab of TABS){
   assert.equal(overgangSoort(tab,pad),'vooruit',`${tab} → ${pad}`);
   assert.equal(overgangSoort(pad,tab),'terug',`${pad} → ${tab}`);
   assert.equal(overgangSoort(pad,tab,true),'terug');
  }
 }
 assert.equal(overgangSoort('/app/workout.html?program=p&workout=w','/app/?workout=opgeslagen'),'terug','na het afronden van een workout');
});

test('het schema: Training → schema → workout is twee keer vooruit, en dezelfde weg terug',()=>{
 assert.equal(overgangSoort('/app/programma.html','/app/programma.html?id=p-1'),'vooruit');
 assert.equal(overgangSoort('/app/programma.html?id=p-1','/app/workout.html?program=p-1&workout=w-1'),'vooruit');
 assert.equal(overgangSoort('/app/workout.html?program=p-1&workout=w-1','/app/programma.html?id=p-1',true),'terug');
 assert.equal(overgangSoort('/app/workout.html?program=p-1&workout=w-1','/app/programma.html?id=p-1'),'terug','ook via een link');
 assert.equal(overgangSoort('/app/programma.html?id=p-1','/app/programma.html'),'terug');
 assert.equal(overgangSoort('/app/programma.html?id=p-1','/app/programma.html?id=p-2'),'','van schema naar schema is dezelfde plek');
});

test('Meer → Hulp is een stap vooruit, en terug naar Meer een stap terug, ook met de terugknop van de telefoon',()=>{
 for(const deel of ['hulp','over-jou','mdktje']){
  assert.equal(overgangSoort('/app/meer.html',`/app/meer.html?deel=${deel}`),'vooruit',deel);
  assert.equal(overgangSoort(`/app/meer.html?deel=${deel}`,'/app/meer.html'),'terug',deel);
  assert.equal(overgangSoort(`/app/meer.html?deel=${deel}`,'/app/meer.html',true),'terug',deel);
 }
 assert.equal(overgangSoort('/app/vraag.html','/app/meer.html?deel=mdktje'),'vooruit');
});

test('tussen twee pagina\'s achter een tab beslist de diepte, en bij gelijke diepte de geschiedenis',()=>{
 // Meer is sinds 13/11 de vijfde tab: de pagina's erachter (account, metingen, feedback) liggen dieper.
 assert.equal(overgangSoort('/app/progressie.html','/app/meer.html'),'rechts');
 assert.equal(overgangSoort('/app/meer.html','/app/'),'links');
 for(const pad of ['/app/account.html','/app/metingen.html','/app/feedback.html']){
  assert.equal(overgangSoort('/app/meer.html',pad),'vooruit',pad);
  assert.equal(overgangSoort(pad,'/app/meer.html'),'terug',pad);
  assert.equal(overgangSoort(pad,'/app/meer.html',true),'terug',pad);
 }
 assert.equal(overgangSoort('/app/daglog.html','/app/weeklog.html'),'vooruit');
 assert.equal(overgangSoort('/app/kompas.html','/app/vraag.html'),'vooruit');
 assert.equal(overgangSoort('/app/vraag.html','/app/kompas.html',true),'terug');
 assert.equal(overgangSoort('/app/metingen.html','/app/account.html'),'vooruit');
 assert.equal(overgangSoort('/app/metingen.html','/app/account.html',true),'terug');
});

test('geen richting: dezelfde plek, het inlogscherm, de offlinepagina, buiten de klant-app, of niets bekend',()=>{
 assert.equal(overgangSoort('/app/voeding.html','/app/voeding.html?dag=2026-11-12'),'');
 assert.equal(overgangSoort('/app/login.html','/app/'),'');
 assert.equal(overgangSoort('/app/','/app/login.html'),'');
 assert.equal(overgangSoort('/app/offline.html','/app/voeding.html'),'');
 assert.equal(overgangSoort('/coach/','/app/'),'');
 assert.equal(overgangSoort('/app/','/coach/klanten.html'),'');
 assert.equal(overgangSoort('','/app/'),'');
 assert.equal(overgangSoort(null,'/app/voeding.html'),'');
 assert.equal(overgangSoort('/app/',undefined),'');
});

// --- het script in de kop, in een nagebootst venster ----------------------------------------------------------
function venster({vorige=null,pad='/app/voeding.html',vraag='',soort='navigate',kanOnthullen=true,opslagKapot=false}={}){
 const luisteraars={},klassen=new Set(),kenmerken={},opslag=new Map(vorige===null?[]:[[SLEUTEL,vorige]]);
 const html={classList:{add:k=>klassen.add(k),remove:k=>klassen.delete(k),contains:k=>klassen.has(k)},setAttribute:(n,w)=>{kenmerken[n]=w;},removeAttribute:n=>{delete kenmerken[n];}};
 const sessionStorage=opslagKapot?{getItem(){throw new Error('geblokkeerd');},setItem(){throw new Error('geblokkeerd');}}:{getItem:k=>opslag.has(k)?opslag.get(k):null,setItem:(k,w)=>opslag.set(k,String(w))};
 const window={};if(kanOnthullen)window.onpagereveal=null;
 const context={window,document:{documentElement:html},location:{pathname:pad,search:vraag},sessionStorage,performance:{getEntriesByType:()=>[{type:soort}]},addEventListener:(naam,fn)=>{luisteraars[naam]=fn;}};
 vm.runInNewContext(kopScript(),context);
 return {klassen,kenmerken,opslag,stuur:(naam,gebeurtenis={})=>luisteraars[naam]?.(gebeurtenis),luisteraars,context};
}

test('het kopscript zet de richting op <html> en geeft ze door aan de overgang van de browser',()=>{
 const v=venster({vorige:'/app/',pad:'/app/voeding.html'});
 assert.equal(v.kenmerken['data-overgang'],'rechts');
 const types=new Set();
 v.stuur('pagereveal',{viewTransition:{types}});
 assert.deepEqual([...types],['rechts']);
 // De vraag telt mee: een schema is een stap verder dan de lijst.
 const schema=venster({vorige:'/app/programma.html',pad:'/app/programma.html',vraag:'?id=p-1'});
 assert.equal(schema.kenmerken['data-overgang'],'vooruit');
 const terug=venster({vorige:'/app/workout.html?program=p-1&workout=w',pad:'/app/programma.html',vraag:'?id=p-1',soort:'back_forward'});
 assert.equal(terug.kenmerken['data-overgang'],'terug');
});

test('het kopscript: zonder overgang van de browser gebeurt er niets, en de pagina krijgt geen eigen beweging',()=>{
 // Een browser die de overgang tussen twee pagina's niet kent: de richting staat er, meer niet.
 const oud=venster({vorige:'/app/',pad:'/app/daglog.html',kanOnthullen:false});
 assert.equal(oud.kenmerken['data-overgang'],'vooruit');
 assert.equal(oud.klassen.size,0);
 // Een browser die het kan, maar nu geen overgang heeft (eerste keer openen, herladen, minder beweging).
 const eerste=venster({pad:'/app/'});
 assert.equal('data-overgang' in eerste.kenmerken,false);
 assert.doesNotThrow(()=>eerste.stuur('pagereveal',{viewTransition:null}));
 const met=venster({vorige:'/app/',pad:'/app/voeding.html'});
 assert.doesNotThrow(()=>met.stuur('pagereveal',{viewTransition:null}));
 assert.equal(met.klassen.size,0);
 // Een overgang zonder richting: de gewone overgang, zonder soort.
 const zelfde=venster({vorige:'/app/voeding.html',pad:'/app/voeding.html',vraag:'?dag=2026-11-12'});
 const types=new Set();zelfde.stuur('pagereveal',{viewTransition:{types}});
 assert.equal(types.size,0);
 // Een browser met overgangen maar zonder soorten: geen fout.
 const zonderSoorten=venster({vorige:'/app/',pad:'/app/progressie.html'});
 assert.doesNotThrow(()=>zonderSoorten.stuur('pagereveal',{viewTransition:{}}));
 assert.doesNotThrow(()=>zonderSoorten.stuur('pagereveal',{viewTransition:{types:{add(){throw new Error('kapot');}}}}));
 assert.doesNotMatch(kopScript(),/classList|geen-vt/,'het script zet geen klassen');
});

test('het kopscript zegt voor de eerste tekening dat een adres een deel van de pagina opent (22/12/2026)',()=>{
 assert.equal(venster({pad:'/app/meer.html',vraag:'?deel=hulp'}).kenmerken['data-deel'],'');
 for(const [pad,vraag] of [['/app/meer.html',''],['/app/meer.html','?onderdeel=hulp'],['/app/voeding.html','?dag=2026-11-12']])assert.equal('data-deel' in venster({pad,vraag}).kenmerken,false,pad+vraag);
});

test('het kopscript onthoudt bij het verlaten waar de klant was, met de vraag erbij',()=>{
 const v=venster({pad:'/app/programma.html',vraag:'?id=p-1'});
 v.stuur('pagehide');
 assert.equal(v.opslag.get(SLEUTEL),'/app/programma.html?id=p-1');
 // Terug in de geschiedenis tussen twee pagina's van gelijke diepte.
 assert.equal(venster({vorige:'/app/vraag.html',pad:'/app/kompas.html',soort:'back_forward'}).kenmerken['data-overgang'],'terug');
 assert.equal(venster({vorige:'/app/vraag.html',pad:'/app/kompas.html'}).kenmerken['data-overgang'],'vooruit');
});

test('het kopscript: een pagina die uit het geheugen van de browser terugkomt, rekent de richting opnieuw uit',()=>{
 const v=venster({vorige:'/app/',pad:'/app/kompas.html'});
 assert.equal(v.kenmerken['data-overgang'],'vooruit');
 // De klant ging door naar de chat en keert terug: de pagina wordt hersteld, het script loopt niet opnieuw.
 v.opslag.set(SLEUTEL,'/app/vraag.html');
 v.stuur('pageshow',{persisted:true});
 const types=new Set();v.stuur('pagereveal',{viewTransition:{types}});
 assert.deepEqual([...types],['terug']);
 assert.equal(v.kenmerken['data-overgang'],'terug');
 // Een gewone pageshow verandert niets.
 const gewoon=venster({vorige:'/app/',pad:'/app/voeding.html'});
 gewoon.opslag.set(SLEUTEL,'/app/progressie.html');
 gewoon.stuur('pageshow',{persisted:false});
 const t2=new Set();gewoon.stuur('pagereveal',{viewTransition:{types:t2}});
 assert.deepEqual([...t2],['rechts']);
});

test('het kopscript werkt ook als de browser de opslag blokkeert',()=>{
 let v;assert.doesNotThrow(()=>{v=venster({pad:'/app/voeding.html',opslagKapot:true});});
 assert.equal('data-overgang' in v.kenmerken,false);
 assert.doesNotThrow(()=>v.stuur('pagehide'));
 assert.doesNotThrow(()=>v.stuur('pagereveal',{viewTransition:{types:new Set()}}));
});

test('het kopscript staat in elke klantpagina, en nergens anders',()=>{
 const script=kopScript();
 assert.doesNotMatch(script,/<\/script|<!--/i,'veilig om zo in de pagina te zetten');
 assert.doesNotMatch(script,/https?:\/\//);
 assert.ok(script.length<2600,`het kopscript blijft klein (${script.length} tekens)`);
 assert.ok(kopBlok().includes(`<script>${script}</script>`));
 for(const naam of klantPaginas())assert.ok(lees(`app/${naam}`).includes(`<script>${script}</script>`),`${naam}: draai node scripts/sync-klant-schil.mjs`);
 for(const naam of ZONDER_SCHIL)assert.doesNotMatch(lees(`app/${naam}`),/mdk-vorige|data-overgang/,naam);
 for(const naam of readdirSync(new URL('../coach/',import.meta.url)).filter(n=>n.endsWith('.html')))assert.doesNotMatch(lees(`coach/${naam}`),/mdk-vorige|data-overgang|vloei/,`coach/${naam}`);
});
