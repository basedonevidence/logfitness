import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {VLOEI,ANIMATIES,isLaadtekst,eersteVulling,onthuld,startVloei,vloeiWissel,vloeiWacht,markeerNieuw} from '../assets/ui/vloei.js';
import {SOORTEN} from '../assets/ui/overgang.js';
import {kopBlok,VLOEI_STIJL,VLOEI_SCRIPT} from '../scripts/sync-klant-schil.mjs';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));

// --- een klein nagebootst document ----------------------------------------------------------------------------
// Genoeg voor wat vloei.js vraagt: klassen, ouders en kinderen, een paar kiezers, maten en stijl-eigenschappen.
function el(tag,{klassen=[],tekst='',breed=358,hoog=80,hidden=false,vloeiUit=false,staat=true,animaties=[]}={},kinderen=[]){
 const lijst=new Set(klassen),eigenschappen=new Map(),kenmerken=new Map(hidden?[['hidden','']]:[]);
 const e={nodeType:1,tagName:tag.toUpperCase(),parentElement:null,children:[],isConnected:staat,hidden,inert:false,gemeten:0,open:false,
  classList:{add:(...k)=>k.forEach(x=>lijst.add(x)),remove:(...k)=>k.forEach(x=>lijst.delete(x)),contains:k=>lijst.has(k)},
  style:{setProperty:(n,w)=>eigenschappen.set(n,w),removeProperty:n=>eigenschappen.delete(n),getPropertyValue:n=>eigenschappen.get(n)??''},
  get klassen(){return [...lijst].sort().join(' ');},
  get textContent(){return tekst+e.children.map(k=>k.textContent).join('');},
  get offsetWidth(){e.gemeten++;return breed;},get offsetHeight(){return hoog;},clientWidth:breed,
  hasAttribute:n=>kenmerken.has(n),setAttribute:(n,w)=>kenmerken.set(n,String(w)),getAttribute:n=>kenmerken.get(n)??null,
  getAnimations:()=>animaties,
  matches(kiezer){return kiezer.split(',').some(deel=>{deel=deel.trim();
   if(deel==='[data-vloei="uit"]')return vloeiUit;
   if(deel.startsWith('.'))return lijst.has(deel.slice(1));
   return deel.toUpperCase()===e.tagName;});},
  closest(kiezer){for(let x=e;x;x=x.parentElement)if(x.matches(kiezer))return x;return null;},
  querySelector(kiezer){for(const k of e.children){if(k.matches(kiezer))return k;const dieper=k.querySelector(kiezer);if(dieper)return dieper;}return null;},
  contains(ander){for(let x=ander;x;x=x.parentElement)if(x===e)return true;return false;},
  erbij(...nieuw){for(const k of nieuw){k.parentElement=e;e.children.push(k);}return e;}};
 e.erbij(...kinderen);
 return e;
}
const tekstknoop={nodeType:3,textContent:' '};
const vulling=(doel,...nieuw)=>({type:'childList',target:doel,addedNodes:nieuw,removedNodes:[]});
const kenmerk=(doel,oud)=>({type:'attributes',attributeName:'hidden',target:doel,oldValue:oud});
// Een klantpagina: body.mdk-shell--client > main > #content.
function pagina(){
 const houder=el('div'),main=el('main',{breed:390},[houder]),body=el('body',{klassen:['mdk-shell--client']},[main]);
 return {houder,main,body};
}
const namen=groepen=>groepen.map(g=>g.elementen);

test('laadtekst: "Laden…" en "Bezig…" zijn nog geen inhoud',()=>{
 for(const tekst of ['Laden…','Je dag laden…','Workout laden...','  Programma\'s laden…  ','Bezig…','Database laden'])assert.equal(isLaadtekst(el('p',{tekst})),true,tekst);
 for(const tekst of ['Nog geen metingen.','Geladen: 3 maaltijden','Bezig met opslaan van je dag','Kon je metingen niet laden. Herlaad de pagina om het opnieuw te proberen.',''])assert.equal(isLaadtekst(el('p',{tekst})),false,tekst);
 assert.equal(isLaadtekst(el('div',{},[el('p',{tekst:'Laden…'})])),false,'een blok met iets erin is inhoud');
 assert.equal(isLaadtekst(null),false);
});

test('eerste vulling: de blokken van een houder die voor het eerst gevuld wordt, bewegen samen',()=>{
 const {houder,main}=pagina(),gezien=new WeakMap();
 const kaarten=[el('section'),el('section'),el('section')];houder.erbij(...kaarten);
 const uit=eersteVulling([vulling(houder,...kaarten)],gezien,new WeakSet(),{nu:120,tot:main});
 assert.deepEqual(uit,[{elementen:kaarten,al:0}]);
 assert.equal(gezien.get(houder),120);
 // Tekstknopen, scripts, de achtergrond en wat zichzelf uitsluit tellen niet mee.
 const h2=el('div');main.erbij(h2);
 const echt=el('div'),nee=[tekstknoop,el('script'),el('style'),el('div',{klassen:['mdk-atmosphere']}),el('div',{vloeiUit:true})];
 h2.erbij(echt);
 assert.deepEqual(namen(eersteVulling([vulling(h2,...nee,echt)],new WeakMap())),[[echt]]);
 assert.deepEqual(eersteVulling([vulling(el('div'),tekstknoop,el('script'))],new WeakMap()),[]);
 assert.deepEqual(eersteVulling([{type:'attributes',target:houder,addedNodes:[]},{type:'characterData',target:houder}],new WeakMap()),[]);
});

test('eerste vulling: meerdere toevoegingen aan dezelfde houder in één beurt zijn één groep, in volgorde',()=>{
 const {houder}=pagina();
 const [a,b,c]=[el('section'),el('section'),el('section')];houder.erbij(a,b,c);
 assert.deepEqual(eersteVulling([vulling(houder,a),vulling(houder,b),vulling(houder,c)],new WeakMap()),[{elementen:[a,b,c],al:0}]);
 // Wat in dezelfde beurt alweer verdween (een pagina die twee keer tekent), doet niet mee.
 const weg=el('section',{staat:false}),blijft=el('section');
 const h=el('div',{},[blijft]);
 assert.deepEqual(namen(eersteVulling([vulling(h,weg),vulling(h,blijft)],new WeakMap())),[[blijft]]);
});

test('een laadtekst telt niet als vulling: de houder beweegt pas bij de echte inhoud',()=>{
 const {houder}=pagina(),gezien=new WeakMap(),herschreven=new WeakSet();
 const laden=el('p',{klassen:['stil'],tekst:'Je dag laden…'});houder.erbij(laden);
 assert.deepEqual(eersteVulling([vulling(houder,laden)],gezien,herschreven,{nu:50}),[]);
 assert.equal(gezien.has(houder),false);
 const kaarten=[el('a'),el('a')];houder.erbij(...kaarten);
 assert.deepEqual(eersteVulling([vulling(houder,...kaarten)],gezien,herschreven,{nu:400}),[{elementen:kaarten,al:0}]);
 // Een laadtekst tussen echte blokken beweegt zelf niet mee.
 const h=el('div'),blok=el('div'),wacht=el('p',{tekst:'Laden…'});h.erbij(blok,wacht);
 assert.deepEqual(namen(eersteVulling([vulling(h,blok,wacht)],new WeakMap())),[[blok]]);
});

test('herschreven houder: binnen het venster loopt de beweging door, daarna staat de inhoud er gewoon',()=>{
 const {houder}=pagina(),gezien=new WeakMap(),herschreven=new WeakSet();
 const leeg=[el('section'),el('section')];houder.erbij(...leeg);
 eersteVulling([vulling(houder,...leeg)],gezien,herschreven,{nu:100});
 // De pagina tekent 8 ms later opnieuw, nu met de gegevens van de server.
 const vol=[el('section'),el('section')];houder.erbij(...vol);
 assert.deepEqual(eersteVulling([vulling(houder,...vol)],gezien,herschreven,{nu:108}),[{elementen:vol,al:8}]);
 assert.equal(gezien.get(houder),100,'het begin blijft dat van de eerste vulling');
 assert.equal(herschreven.has(vol[0]),false);
 // Nog eens, vlak voor het einde van het venster.
 const later=[el('section')];houder.erbij(...later);
 assert.deepEqual(eersteVulling([vulling(houder,...later)],gezien,herschreven,{nu:100+VLOEI.venster-1}),[{elementen:later,al:VLOEI.venster-1}]);
 // Na het venster (de klant voegde iets toe): geen beweging meer.
 const na=[el('section'),el('section')];houder.erbij(...na);
 assert.deepEqual(eersteVulling([vulling(houder,...na)],gezien,herschreven,{nu:100+VLOEI.venster}),[]);
 assert.ok(herschreven.has(na[0])&&herschreven.has(na[1]));
 // En een houder die bij dat herschrijven nieuw is aangemaakt, beweegt bij zijn vulling ook niet.
 const rijen=[el('div'),el('div')];na[0].erbij(...rijen);
 assert.deepEqual(eersteVulling([vulling(na[0],...rijen)],gezien,herschreven,{nu:5000}),[]);
 const dieper=el('div');rijen[0].erbij(dieper);
 assert.deepEqual(eersteVulling([vulling(rijen[0],dieper)],gezien,herschreven,{nu:5001}),[],'ook niet dieper, en ook niet binnen een nieuw venster');
});

test('in een venster beweegt niets apart: het blad komt zelf al in beeld',()=>{
 for(const laag of [el('div',{klassen:['modal-achter']}),el('div',{klassen:['modal-achtergrond','actief']}),el('dialog')]){
  const lijst=el('div'),blad=el('div',{klassen:['modal']},[lijst]);laag.erbij(blad);
  const rijen=[el('div'),el('div')];lijst.erbij(...rijen);
  const gezien=new WeakMap();
  assert.deepEqual(eersteVulling([vulling(lijst,...rijen)],gezien),[],laag.tagName);
  assert.equal(gezien.has(lijst),false);
 }
});

test('een deel dat zich uitsluit met data-vloei="uit" (het chatscherm) beweegt niet, ook niet bij onthullen',()=>{
 const {main}=pagina();
 const inhoud=el('div',{vloeiUit:true});main.erbij(inhoud);
 const lijst=el('div'),balk=el('form');inhoud.erbij(lijst,balk);
 const gezien=new WeakMap();
 assert.deepEqual(eersteVulling([vulling(inhoud,lijst,balk)],gezien,new WeakSet(),{tot:main}),[]);
 assert.equal(gezien.has(inhoud),false);
 const bericht=el('div');lijst.erbij(bericht);
 assert.deepEqual(eersteVulling([vulling(lijst,bericht)],gezien,new WeakSet(),{tot:main}),[],'ook dieper niet');
 assert.deepEqual(onthuld([kenmerk(balk,'')],{tot:main}),[]);
 assert.match(lees('app/vraag.html'),/<div id="content" class="vraag-inhoud" data-vloei="uit">/);
});

test('genest: alleen het buitenste nieuwe blok beweegt, en een blok dat nog in beeld komt neemt zijn inhoud mee',()=>{
 const {houder,main}=pagina(),gezien=new WeakMap();
 // Een paneel wordt toegevoegd en in dezelfde beurt gevuld.
 const lijf=el('div'),paneel=el('section',{},[lijf]);houder.erbij(paneel);
 const kaarten=[el('div'),el('div')];lijf.erbij(...kaarten);
 assert.deepEqual(eersteVulling([vulling(houder,paneel),vulling(lijf,...kaarten)],gezien,new WeakSet(),{nu:10,tot:main}),[{elementen:[paneel],al:0}]);
 // Ook als de beurt ze in de andere volgorde meldt.
 const h2=el('div'),lijf2=el('div'),paneel2=el('section',{},[lijf2]);h2.erbij(paneel2);main.erbij(h2);
 const k2=[el('div')];lijf2.erbij(...k2);
 assert.deepEqual(namen(eersteVulling([vulling(lijf2,...k2),vulling(h2,paneel2)],new WeakMap(),new WeakSet(),{tot:main})),[[paneel2]]);
 // Een paneel dat zelf nog in beeld komt (de klasse, of een eigen animatie): zijn vulling beweegt niet apart,
 // en ook later niet meer.
 const g3=new WeakMap(),lijf3=el('div'),paneel3=el('section',{klassen:['vloei']},[lijf3]);main.erbij(paneel3);
 const k3=[el('div')];lijf3.erbij(...k3);
 assert.deepEqual(eersteVulling([vulling(lijf3,...k3)],g3,new WeakSet(),{nu:200,tot:main}),[]);
 const k3b=[el('div')];lijf3.erbij(...k3b);
 assert.deepEqual(eersteVulling([vulling(lijf3,...k3b)],g3,new WeakSet(),{nu:210,tot:main}),[],'geen doorlopende beweging: er was er geen');
 const lijf4=el('div'),paneel4=el('section',{},[lijf4]);main.erbij(paneel4);
 const k4=[el('div')];lijf4.erbij(...k4);
 assert.deepEqual(eersteVulling([vulling(lijf4,...k4)],new WeakMap(),new WeakSet(),{bezig:e=>e===paneel4,tot:main}),[]);
 // Het zoeken omhoog stopt bij <main>: wat daarboven beweegt, telt niet.
 const lijf5=el('div');main.erbij(lijf5);const k5=[el('div')];lijf5.erbij(...k5);
 assert.deepEqual(namen(eersteVulling([vulling(lijf5,...k5)],new WeakMap(),new WeakSet(),{bezig:e=>e.tagName==='BODY',tot:main})),[k5]);
});

test('alleen wat mag bewegen, beweegt; een heel lange lijst beweegt als één blok',()=>{
 const {houder}=pagina();
 const knoppen=[el('button',{breed:30}),el('button',{breed:30})],blok=el('div');houder.erbij(...knoppen,blok);
 const mag=e=>e.tagName!=='BUTTON';
 assert.deepEqual(namen(eersteVulling([vulling(houder,...knoppen,blok)],new WeakMap(),new WeakSet(),{mag})),[[blok]]);
 const h2=el('div'),alleen=[el('button'),el('button')];h2.erbij(...alleen);
 const gezien=new WeakMap();
 assert.deepEqual(eersteVulling([vulling(h2,...alleen)],gezien,new WeakSet(),{mag,nu:5}),[]);
 assert.equal(gezien.get(h2),5,'de houder is wel gevuld');
 const lang=el('ul'),rijen=Array.from({length:VLOEI.veel+1},()=>el('li'));lang.erbij(...rijen);
 assert.deepEqual(namen(eersteVulling([vulling(lang,...rijen)],new WeakMap())),[[lang]]);
 const net=el('ul'),precies=Array.from({length:VLOEI.veel},()=>el('li'));net.erbij(...precies);
 assert.equal(eersteVulling([vulling(net,...precies)],new WeakMap())[0].elementen.length,VLOEI.veel);
});

test('onthuld: een blok waar hidden af gaat, komt zacht in beeld; een vulling of een verborgen blok niet',()=>{
 const {houder,main}=pagina();
 const blok=el('div');houder.erbij(blok);
 assert.deepEqual(onthuld([kenmerk(blok,'')],{tot:main}),[blok]);
 assert.deepEqual(onthuld([kenmerk(blok,''),kenmerk(blok,'')],{tot:main}),[blok],'één keer');
 // Het attribuut kwam erbij in plaats van eraf.
 assert.deepEqual(onthuld([kenmerk(el('div',{hidden:true}),null)]),[]);
 assert.deepEqual(onthuld([kenmerk(el('div',{hidden:true}),'')]),[],'nog altijd verborgen');
 assert.deepEqual(onthuld([kenmerk(blok,null)]),[],'het attribuut stond er niet');
 // In dezelfde beurt toegevoegd: dat is een vulling.
 const nieuw=el('div');houder.erbij(nieuw);
 assert.deepEqual(onthuld([vulling(houder,nieuw),kenmerk(nieuw,'')],{tot:main}),[]);
 const kind=el('div');nieuw.erbij(kind);
 assert.deepEqual(onthuld([vulling(houder,nieuw),kenmerk(kind,'')],{tot:main}),[]);
 // In een blok dat zelf nog in beeld komt, een laadtekst, of iets dat niet mag bewegen.
 const binnen=el('div'),paneel=el('section',{klassen:['vloei']},[binnen]);main.erbij(paneel);
 assert.deepEqual(onthuld([kenmerk(binnen,'')],{tot:main}),[]);
 assert.deepEqual(onthuld([kenmerk(el('p',{tekst:'Laden…'}),'')]),[]);
 assert.deepEqual(onthuld([kenmerk(blok,'')],{mag:()=>false}),[]);
 assert.deepEqual(onthuld([kenmerk(el('div',{vloeiUit:true}),'')]),[]);
 const stilDeel=el('div',{vloeiUit:true},[el('div')]);
 assert.deepEqual(onthuld([kenmerk(stilDeel.children[0],'')]),[],'ook binnen zo\'n deel');
 assert.deepEqual(onthuld([{type:'attributes',attributeName:'class',target:blok,oldValue:''}]),[]);
});

// --- startVloei met een nagebootste waarnemer -------------------------------------------------------------------
function omgeving({minder=false,metMain=true,klok=()=>0,stijl=()=>({animationName:'none'})}={}){
 const p=pagina(),luisteraars={};let waarnemer=null;
 const doc={querySelector:kiezer=>kiezer==='.mdk-shell--client main'&&metMain?p.main:null,addEventListener:(naam,fn,opties)=>{luisteraars[naam]={fn,opties};}};
 class Waarnemer{constructor(fn){this.fn=fn;waarnemer=this;}observe(doel,opties){this.doel=doel;this.opties=opties;}}
 const uit=startVloei(doc,{Waarnemer,minder,stijl,klok});
 return {...p,doc,luisteraars,uit,get waarnemer(){return waarnemer;},meld:w=>waarnemer.fn(w)};
}

test('startVloei: alleen in de klant-app, en niet als het toestel om minder beweging vraagt',()=>{
 assert.equal(omgeving({metMain:false}).uit,null);
 assert.equal(omgeving({minder:true}).uit,null);
 assert.equal(startVloei({querySelector:()=>el('main'),addEventListener(){}},{Waarnemer:null}),null);
 const o=omgeving();
 assert.equal(o.uit,o.waarnemer);
 assert.equal(o.waarnemer.doel,o.main);
 assert.deepEqual(o.waarnemer.opties,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
 assert.deepEqual(Object.keys(o.luisteraars).sort(),['animationend','click']);
 assert.equal(o.luisteraars.click.opties,undefined,'de tik wordt gelezen nadat de pagina hem zag');
});

test('startVloei: de eerste vulling krijgt de klasse en de volgorde; het negende blok en verder komen tegelijk',()=>{
 let nu=100;const o=omgeving({klok:()=>nu});
 const kaarten=Array.from({length:11},()=>el('section'));o.houder.erbij(...kaarten);
 o.meld([vulling(o.houder,...kaarten)]);
 assert.deepEqual(kaarten.map(k=>k.klassen),Array(11).fill('vloei'));
 assert.deepEqual(kaarten.map(k=>k.style.getPropertyValue('--vloei-n')),['0','1','2','3','4','5','6','7','8','8','8']);
 assert.equal(kaarten[0].style.getPropertyValue('--vloei-al'),'');
 // Opnieuw getekend terwijl de beweging nog loopt: de nieuwe blokken zetten ze voort.
 nu=131.6;const vol=[el('section'),el('section')];o.houder.erbij(...vol);
 o.meld([vulling(o.houder,...vol)]);
 assert.deepEqual(vol.map(k=>[k.klassen,k.style.getPropertyValue('--vloei-n'),k.style.getPropertyValue('--vloei-al')]),[['vloei','0','32ms'],['vloei','1','32ms']]);
 // Veel later: niets meer.
 nu=5000;const later=[el('section')];o.houder.erbij(...later);
 o.meld([vulling(o.houder,...later)]);
 assert.equal(later[0].klassen,'');
});

test('startVloei: alleen blokken die breed genoeg zijn, getekend zijn en nog geen eigen animatie hebben',()=>{
 const eigen=el('a',{klassen:['home-card']});
 const o=omgeving({stijl:e=>({animationName:e===eigen?'mdk-kl-in':'none'})});
 const breed=el('div'),tegel=el('div',{breed:Math.ceil(390*VLOEI.breed)}),smal=el('div',{breed:Math.ceil(390*VLOEI.breed)-1}),onzichtbaar=el('div',{hoog:0}),knop=el('button'),veld=el('input'),tekst=el('span'),kop=el('h2');
 const metVenster=el('div',{},[el('div',{},[el('div',{klassen:['modal-achter']})])]);
 const alles=[breed,tegel,smal,onzichtbaar,knop,veld,tekst,kop,eigen,metVenster];o.houder.erbij(...alles);
 o.meld([vulling(o.houder,...alles)]);
 assert.deepEqual(alles.map(k=>k.klassen),['vloei','vloei','','','','','','vloei','home-card',''],'ook een blok met een venster erin blijft staan');
 assert.deepEqual([breed,tegel,kop].map(k=>k.style.getPropertyValue('--vloei-n')),['0','1','2'],'de volgorde telt alleen wat beweegt');
 // Een paneel met een lopende eigen animatie neemt zijn inhoud mee; is die klaar, dan beweegt een latere vulling wel.
 const lopend=[{animationName:'mdk-kl-in',playState:'running'}];
 const lijf=el('div'),paneel=el('section',{animaties:lopend},[lijf]);o.main.erbij(paneel);
 const k=[el('div')];lijf.erbij(...k);o.meld([vulling(lijf,...k)]);
 assert.equal(k[0].klassen,'');
 const lijf2=el('div'),paneel2=el('section',{animaties:[{animationName:'mdk-kl-in',playState:'finished'},{transitionProperty:'opacity',playState:'running'}]},[lijf2]);o.main.erbij(paneel2);
 const k2=[el('div')];lijf2.erbij(...k2);o.meld([vulling(lijf2,...k2)]);
 assert.equal(k2[0].klassen,'vloei','een afgelopen animatie of een lopende overgang houdt niets tegen');
});

test('startVloei: een onthuld blok ververst zacht, en na afloop gaat elke klasse er weer af',()=>{
 const o=omgeving();
 const blok=el('div');o.houder.erbij(blok);
 o.meld([kenmerk(blok,'')]);
 assert.equal(blok.klassen,'vloei-ververs');
 assert.equal(blok.gemeten>0,true,'de browser heeft gemeten, zodat de animatie opnieuw start');
 const einde=(doel,naam,extra={})=>o.luisteraars.animationend.fn({target:doel,animationName:naam,pseudoElement:'',...extra});
 einde(blok,'mdk-vl-ververs');assert.equal(blok.klassen,'');
 const kaart=el('section');o.houder.erbij(kaart);o.meld([vulling(el('div',{},[]).erbij(kaart)&&kaart.parentElement,kaart)]);
 kaart.style.setProperty('--vloei-al','20ms');
 assert.equal(kaart.klassen,'vloei');
 // Een andere animatie op hetzelfde blok, of een animatie van een pseudo-element, verandert niets.
 einde(kaart,'mdk-kl-in');einde(kaart,'mdk-vl-ververs');einde(kaart,'mdk-vl-in',{pseudoElement:'::before'});
 assert.equal(kaart.klassen,'vloei');
 einde(kaart,'mdk-vl-in');
 assert.equal(kaart.klassen,'');
 assert.equal(kaart.style.getPropertyValue('--vloei-n'),'');assert.equal(kaart.style.getPropertyValue('--vloei-al'),'');
 for(const [naam,klasse] of Object.entries(ANIMATIES)){const x=el('div',{klassen:[klasse,'kaart']});einde(x,naam);assert.equal(x.klassen,'kaart',naam);}
 assert.doesNotThrow(()=>einde(null,'mdk-vl-in'));
});

test('startVloei: een uitklapper die opengaat, krijgt zijn inhoud zacht in beeld',()=>{
 const o=omgeving();
 const kop=el('summary'),plus=el('button'),inhoud=el('div'),meer=el('p'),uitklapper=el('details',{},[kop,inhoud,meer]);kop.erbij(plus);o.houder.erbij(uitklapper);
 const tik=(doel,extra={})=>o.luisteraars.click.fn({target:doel,defaultPrevented:false,...extra});
 tik(kop);
 assert.deepEqual([kop.klassen,inhoud.klassen,meer.klassen],['','vloei-ververs','vloei-ververs']);
 // De plus in een maaltijdkaart houdt het openklappen tegen: dan gebeurt er niets.
 inhoud.classList.remove('vloei-ververs');meer.classList.remove('vloei-ververs');
 tik(plus,{defaultPrevented:true});
 assert.deepEqual([inhoud.klassen,meer.klassen],['','']);
 tik(plus);
 assert.equal(inhoud.klassen,'vloei-ververs','een tik op iets in de kop klapt ook open');
 // Dichtklappen, een tik naast de kop, en een uitklapper buiten de pagina doen niets.
 inhoud.classList.remove('vloei-ververs');meer.classList.remove('vloei-ververs');
 uitklapper.open=true;tik(kop);assert.equal(inhoud.klassen,'');
 uitklapper.open=false;tik(inhoud);assert.equal(inhoud.klassen,'');
 const los=el('div'),losKop=el('summary'),losUit=el('details',{},[losKop,los]);el('body',{klassen:['mdk-shell--client']},[losUit]);
 tik(losKop);assert.equal(los.klassen,'');
 assert.doesNotThrow(()=>tik(null));
});

test('vangnet: een klasse gaat er na een tijd hoe dan ook af, ook als de animatie nooit liep',async()=>{
 const echt=globalThis.setTimeout,echtStop=globalThis.clearTimeout,timers=new Map();let nummer=0;
 globalThis.setTimeout=(fn,ms)=>{const id=++nummer;timers.set(id,{fn,ms});return id;};
 globalThis.clearTimeout=id=>{timers.delete(id);};
 try{
  const {houder}=pagina();
  // Een verborgen onderdeel van een uitklapper: de animatie loopt nooit, dus het einde komt niet.
  markeerNieuw(houder);
  assert.equal(houder.klassen,'vloei-nieuw');
  assert.deepEqual([...timers.values()].map(t=>t.ms),[VLOEI.opruim]);
  // Opnieuw gestart voor de tijd om is: de afspraak schuift op, zodat ze de nieuwe beweging niet afbreekt.
  vloeiWissel(houder,1);
  assert.equal(houder.klassen,'vloei-nieuw vloei-rechts');
  assert.equal(timers.size,1);
  [...timers.values()][0].fn();
  assert.equal(houder.klassen,'','daarna is alles eraf');
  // Ook de eerste vulling.
  const o=omgeving();const kaart=el('section');o.houder.erbij(kaart);
  timers.clear();o.meld([vulling(o.houder,kaart)]);
  assert.equal(kaart.klassen,'vloei');assert.equal(timers.size,1);
  [...timers.values()][0].fn();
  assert.equal(kaart.klassen,'');assert.equal(kaart.style.getPropertyValue('--vloei-n'),'');
 }finally{globalThis.setTimeout=echt;globalThis.clearTimeout=echtStop;}
 assert.ok(VLOEI.opruim>VLOEI.venster,'het vangnet komt na de langste beweging');
});

test('vloeiWissel, markeerNieuw en vloeiWacht: de juiste klasse, opnieuw gestart, alleen in de klant-app',()=>{
 const {houder}=pagina();
 vloeiWissel(houder,1);assert.equal(houder.klassen,'vloei-rechts');
 const voor=houder.gemeten;
 vloeiWissel(houder,-1);assert.equal(houder.klassen,'vloei-links','de vorige richting gaat eraf');
 assert.equal(houder.gemeten,voor+1);
 vloeiWissel(houder);assert.equal(houder.klassen,'vloei-ververs');
 houder.classList.add('vloei');vloeiWissel(houder,7);assert.equal(houder.klassen,'vloei-rechts','ook de klasse van de eerste vulling');
 const kaart=el('div',{klassen:['oefening-kaart','klaar']});houder.erbij(kaart);
 markeerNieuw(kaart);assert.equal(kaart.klassen,'klaar oefening-kaart vloei-nieuw');
 assert.doesNotThrow(()=>{vloeiWissel(null,1);markeerNieuw(undefined);vloeiWacht(null);});
 // Een element dat nog niet op de pagina staat, krijgt niets: de pagina roept de beweging aan na het toevoegen.
 const los=el('section');markeerNieuw(los);assert.equal(los.klassen,'');
 // Buiten de klant-app gebeurt er niets.
 const coach=el('div');el('body',{},[el('main',{},[coach])]);
 vloeiWissel(coach,1);markeerNieuw(coach);assert.equal(coach.klassen,'');
 // Wachten: gedimd en niet aan te tikken; daarna weer gewoon.
 vloeiWacht(houder,true);assert.equal(houder.getAttribute('data-vloei-wacht'),'aan');assert.equal(houder.inert,true);
 vloeiWacht(houder,false);assert.equal(houder.getAttribute('data-vloei-wacht'),'uit');assert.equal(houder.inert,false);
 vloeiWacht(houder);assert.equal(houder.inert,true);
 // Minder beweging: geen klassen, wel de wachtstand.
 const echt=globalThis.matchMedia;
 try{
  globalThis.matchMedia=vraag=>({matches:/reduce/.test(vraag)});
  const stil=el('div');houder.erbij(stil);
  vloeiWissel(stil,1);markeerNieuw(stil);assert.equal(stil.klassen,'');
  vloeiWacht(stil,true);assert.equal(stil.getAttribute('data-vloei-wacht'),'aan');
 }finally{if(echt)globalThis.matchMedia=echt;else delete globalThis.matchMedia;}
});

// --- het stijlblad ----------------------------------------------------------------------------------------------
const css=lees('assets/ui/vloei.css').replace(/\/\*[\s\S]*?\*\//g,'');
test('vloei.css: elke regel staat onder de klant-app, en elke animatie die gebruikt wordt bestaat',()=>{
 const sleutelbeelden=new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m=>m[1]));
 for(const naam of sleutelbeelden)assert.match(naam,/^mdk-vl-/,naam);
 const zonder=css.replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,'');
 assert.doesNotMatch(zonder,/@/,'geen andere at-regels (de overgang zelf staat in de kop van de pagina)');
 const regels=[...zonder.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m=>[m[1].trim(),m[2]]);
 assert.ok(regels.length>=15,`${regels.length} regels gelezen`);
 for(const [kiezer,inhoud] of regels){
  for(const deel of kiezer.split(/,(?![^()]*\))/))assert.match(deel.trim(),/^\.mdk-shell--client[ .:\[]|^:root:has\(\.mdk-shell--client\):active-view-transition-type\(/,kiezer);
  for(const [,naam] of inhoud.matchAll(/animation:\s*([\w-]+)/g))assert.ok(sleutelbeelden.has(naam),`${naam} bestaat niet`);
 }
 for(const [naam,klasse] of Object.entries(ANIMATIES)){
  assert.ok(sleutelbeelden.has(naam),naam);
  assert.match(css,new RegExp(`\\.mdk-shell--client \\.${klasse}\\{animation:${naam} `),klasse);
 }
 // Elke soort overgang heeft een regel voor de oude en voor de nieuwe pagina.
 for(const soort of SOORTEN)for(const kant of ['old','new'])assert.match(css,new RegExp(`:root:has\\(\\.mdk-shell--client\\):active-view-transition-type\\(${soort}\\)::view-transition-${kant}\\(root\\)\\{animation:mdk-vl-`),`${soort} ${kant}`);
 // De volgorde van de eerste vulling en wat er al voorbij is.
 assert.match(css,/\.mdk-shell--client \.vloei\{animation:mdk-vl-in \.34s [^;]+ both;animation-delay:calc\(var\(--vloei-n,0\)\*40ms - var\(--vloei-al,0ms\)\)\}/);
 assert.ok(.34*1000+VLOEI.hoogstens*40<=VLOEI.venster,'het venster dekt de hele beweging');
 // Een venster dat sluit, vangt geen tikken meer en blijft getekend tot de beweging voorbij is.
 assert.match(css,/\.mdk-shell--client :is\(\.modal-achter,\.modal-achtergrond\)\{transition:opacity \.2s ease,display \.2s allow-discrete\}/);
 assert.match(css,/\.mdk-shell--client :is\(\.modal-achter,\.modal-achtergrond\):not\(\.actief\)\{opacity:0;pointer-events:none\}/);
 assert.match(css,/\.mdk-shell--client \[data-vloei-wacht="aan"\]\{opacity:\.4;pointer-events:none\}/);
});

test('minder beweging: de algemene regel zet alles uit, en de overgang tussen pagina\'s start dan niet',()=>{
 assert.match(lees('assets/stijl.css'),/@media\(prefers-reduced-motion:reduce\)\{\*\{scroll-behavior:auto!important;transition:none!important;animation:none!important\}\}/);
 assert.doesNotMatch(css,/!important/,'niets dat die regel overstemt');
 // De pagina zelf vervaagt nooit: zonder overgang van de browser zou dat bij elke lading knipperen.
 assert.doesNotMatch(css,/\.mdk-main\{animation|geen-vt/);
 assert.ok(kopBlok().includes('<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>'));
});

test('de kop van elke klantpagina laadt het stijlblad en het script; de coach-kant en de gedeelde stijl kennen ze niet',()=>{
 const kop=kopBlok();
 assert.equal(VLOEI_STIJL,'/assets/ui/vloei.css');assert.equal(VLOEI_SCRIPT,'/assets/ui/vloei.js');
 assert.ok(kop.includes(`<link rel="stylesheet" href="${VLOEI_STIJL}">`));
 assert.ok(kop.endsWith(`<script type="module" src="${VLOEI_SCRIPT}"></script><!--/klant-schil:kop-->`),'als laatste in de kop, dus voor het script van de pagina');
 assert.ok(kop.indexOf(VLOEI_STIJL)>kop.indexOf('@view-transition'));
 assert.equal(/mdk-vl-|\.vloei|vloei\.(?:css|js)|data-vloei/.test(lees('assets/stijl.css')),false,'het gedeelde stijlblad kent de beweging niet');
 for(const naam of readdirSync(new URL('../coach/',import.meta.url)).filter(n=>n.endsWith('.html')))assert.doesNotMatch(lees(`coach/${naam}`),/vloei/,naam);
 for(const naam of readdirSync(new URL('../assets/features/coach/',import.meta.url)).filter(n=>/\.(js|css)$/.test(n)))assert.doesNotMatch(lees(`assets/features/coach/${naam}`),/vloei/,naam);
});

test('de pagina\'s gebruiken de beweging waar de klant iets kiest of toevoegt',()=>{
 const voeding=lees('app/voeding.html');
 assert.match(voeding,/import \{ vloeiWissel, vloeiWacht, markeerNieuw \} from '\/assets\/ui\/vloei\.js';/);
 // De dagwissel: wachten zonder lege tussenstand, met een grens, en alleen het antwoord op de laatste keuze telt.
 assert.match(voeding,/const kant = doel > dag \? 1 : -1, beurt = \+\+dagBeurt;/);
 assert.match(voeding,/if \(cache\) toon\(\);\n      else \{\n        vloeiWacht\(lijst, true\); vloeiWacht\(top, true\);\n        klok = setTimeout\(\(\) => \{ if \(beurt === dagBeurt && !getoond\) toon\(\); \}, DAG_WACHT_MS\);/);
 assert.match(voeding,/clearTimeout\(klok\);\n      if \(beurt !== dagBeurt\) return;/);
 assert.match(voeding,/vloeiWacht\(lijst, false\); vloeiWacht\(top, false\);\n        render\(\);\n        vloeiWissel\(lijst, kant\);/);
 assert.match(voeding,/const voor = dag;\n      const rijen = \(await listAllRecords\('nutrition_logs', \{userId:sessie\.user\.id,from:voor,to:voor\}\)\)\.reverse\(\);\n      if \(voor !== dag\) return false;/);
 // Wat net is toegevoegd, licht op.
 assert.match(voeding,/netToegevoegd = data\.maaltijd;/);
 assert.match(voeding,/if \(m === oplichten\) nieuweKaart = sectie;/);
 assert.match(voeding,/root\.appendChild\(sectie\);\n      \}\n[^\n]*\n      if \(nieuweKaart\) markeerNieuw\(nieuweKaart\);/,'pas als de kaart op de pagina staat');
 // Terug naar vandaag is een echte knop die naast de titel past.
 // Sinds 22/12/2026 staat er voluit "Naar vandaag", onder de datum; de stijl staat in nutrition.css.
 assert.match(voeding,/<button type="button" id="dag-vandaag" class="dag-vandaag-knop" hidden>Naar vandaag<\/button>/);
 assert.doesNotMatch(lees('assets/features/client/nutrition.css').match(/\.dag-vandaag-knop\{[^}]*\}/)[0],/underline/);
 const workout=lees('app/workout.html');
 assert.match(workout,/import \{ markeerNieuw \} from '\/assets\/ui\/vloei\.js';/);
 // Wie van oefening naar oefening gaat, blijft in het blad; wie het sluit, ziet in het overzicht waar hij aan bezig was.
 assert.match(workout,/sluitModal\(id\);\n  render\(\);\n  if \(id === 'modal-oefening' && rijen\[openIdx\] && isBegonnen\(rijen\[openIdx\]\)\) markeerNieuw\(document\.querySelector\(`\.oefening-kaart\[data-exercise-index="\$\{openIdx\}"\]`\)\);/);
 assert.match(lees('assets/features/client/journal.js'),/const kant=Math\.sign\(nextPage-page\);\n const token=\+\+request;page=nextPage;/);
 assert.match(lees('assets/features/client/journal.js'),/if\(kant\)vloeiWissel\(\$\('journal-content'\),kant\);/);
 // Progressie (22/12/2026): een deel dieper schuift van rechts, terug van links; een andere periode ververst ter plaatse.
 const progressie=lees('assets/features/client/progress.js');
 assert.match(progressie,/ root\.innerHTML=scherm\.html;scherm\.klaar\?\.\(root,sein\.signal\);\n if\(richting\)vloeiWissel\(root,richting\);/);
 assert.match(progressie,/richting=stap<diepte\?-1:1;/);
 assert.match(lees('assets/features/client/progressie-spieren.js'),/wissel=\(\)=>\{vak\.innerHTML=figuur\.html\(tekening\);vloeiWissel\(vak,0\);\};/);
 assert.match(lees('assets/features/client/kompas.js'),/if\(getekend&&getekend!==scherm\)vloeiWissel\(root,SCHERMEN\.indexOf\(scherm\)>SCHERMEN\.indexOf\(getekend\)\?1:-1\);/);
});
