// Inhoud die na het laden op een klantpagina komt, verschijnt zacht in plaats van in beeld te springen.
// Wens van Maxime (13/11/2026): de app moet aanvoelen als een vloeiend geheel. De stijl staat in
// assets/ui/vloei.css; scripts/sync-klant-schil.mjs laadt dit script in de kop van elke klantpagina, voor het
// script van de pagina zelf, zodat ook de eerste vulling meedoet.
//
// Wat vanzelf beweegt:
//  1. De eerste vulling van een houder: de blokken komen na elkaar in beeld. Schrijft een pagina haar lijst daarna
//     opnieuw (na een toevoeging, een vinkje), dan staat die er gewoon: anders flikkert het scherm bij elke tik.
//  2. Een blok dat zichtbaar wordt (het attribuut hidden gaat eraf).
//  3. Een uitklapper die opengaat.
// Voor een bewuste wissel (een andere dag) en voor iets dat net is toegevoegd, roept de pagina vloeiWissel of
// markeerNieuw aan.
// hoogstens: vanaf het negende blok komt alles tegelijk. veel: een langere lijst beweegt als één blok.
// breed: een blok beweegt als het minstens dit deel van de paginabreedte inneemt. venster: zo lang (ms) duurt
// het in beeld komen hoogstens; binnen die tijd zet een herschreven houder dezelfde beweging voort.
// opruim: na zoveel ms gaat een klasse er hoe dan ook af, ook als de animatie nooit liep (een verborgen onderdeel).
export const VLOEI=Object.freeze({hoogstens:8,veel:60,breed:.3,venster:700,opruim:1500});
const NIET='script,style,template,link,meta,.mdk-atmosphere,[data-vloei="uit"]';
// In een venster beweegt het blad zelf al; wat erin komt, schuift niet nog eens apart.
const VENSTER='.modal-achter,.modal-achtergrond,dialog';
// Een deel van een pagina kan zich uitsluiten met data-vloei="uit": het chatscherm staat vast boven het toetsenbord
// en mag niet verschuiven.
const STIL=`${VENSTER},[data-vloei="uit"]`;
// Alleen blokken bewegen: geen losse knoppen, velden of stukjes tekst in een regel.
const BLOK=new Set(['DIV','SECTION','ARTICLE','UL','OL','LI','A','P','TABLE','FORM','DETAILS','FIGURE','H2','H3','H4','HEADER','FOOTER','NAV','ASIDE','FIELDSET','DL','BLOCKQUOTE']);
// Welke klasse bij welke animatie hoort: is de animatie klaar, dan gaat de klasse er weer af.
export const ANIMATIES=Object.freeze({'mdk-vl-in':'vloei','mdk-vl-van-rechts':'vloei-rechts','mdk-vl-van-links':'vloei-links','mdk-vl-ververs':'vloei-ververs','mdk-vl-nieuw':'vloei-nieuw'});

// "Laden…" of "Bezig…" is nog geen inhoud: de houder wacht op wat erna komt. In het Engels (taalkeuze, 18/11/2026)
// eindigt een laadtekst op "loading…".
export function isLaadtekst(el){
 const tekst=String(el?.textContent||'').trim();
 return !el?.children?.length&&tekst.length<60&&/(?:laden|bezig|loading)[\s.…]*$/i.test(tekst);
}
// Loopt van een element omhoog (tot en met `tot`, als die gegeven is) en zegt of de test ergens slaagt.
const omhoog=(el,test,tot)=>{for(let e=el;e&&e.nodeType===1;e=e.parentElement){if(test(e))return true;if(e===tot)break;}return false;};
const VOORBIJ=-1e9;

// Welke nieuwe elementen bewegen, per houder: alleen in houders die voor het eerst gevuld worden.
//  gezien       houder → het moment (ms) van zijn eerste vulling.
//  herschreven  wat later opnieuw in zo'n houder geschreven is: een pagina die haar lijst herschrijft, maakt daarbij
//               vaak nieuwe houders aan, en ook die bewegen dan niet meer.
//  mag(el)      of een element zelf mag bewegen (een blok, breed genoeg, nog zonder eigen animatie).
//  bezig(el)    of een element zelf nog in beeld komt: wat erin gevuld wordt, beweegt met dat blok mee.
//  nu, tot      het moment van deze beurt, en het element waar het zoeken omhoog stopt (<main>).
// Geeft groepen terug: {elementen, al}. al = hoeveel ms van de beweging er al voorbij is.
export function eersteVulling(wijzigingen,gezien,herschreven=new WeakSet(),{mag=()=>true,bezig=e=>!!e.classList?.contains('vloei'),nu=0,tot}={}){
 const lijst=[],erbij=new Set();
 for(const w of wijzigingen){
  if(w.type!=='childList')continue;
  const nieuw=[...w.addedNodes].filter(n=>n.nodeType===1&&!n.matches?.(NIET));
  if(!nieuw.length)continue;
  for(const el of nieuw)erbij.add(el);
  lijst.push([w.target,nieuw]);
 }
 const perHouder=new Map();
 for(const [houder,nieuw] of lijst){
  if(perHouder.has(houder)){perHouder.get(houder).nieuw.push(...nieuw);continue;}
  if(houder.closest?.(STIL))continue;
  if(nieuw.every(isLaadtekst))continue;
  const inHerschreven=omhoog(houder,e=>herschreven.has(e),tot),sinds=gezien.get(houder);
  if(sinds!==undefined||inHerschreven){
   // Herschreven terwijl de eerste vulling nog in beeld komt (een pagina tekent vaak eerst wat ze zelf nog weet
   // en even later wat de server zegt): de nieuwe blokken zetten dezelfde beweging voort, zonder opnieuw te beginnen.
   const al=nu-sinds;
   if(!inHerschreven&&al>=0&&al<VLOEI.venster){perHouder.set(houder,{nieuw:[...nieuw],al});continue;}
   if(sinds===undefined)gezien.set(houder,VOORBIJ);
   for(const el of nieuw)herschreven.add(el);
   continue;
  }
  // Zit de houder in iets dat net is toegevoegd of zelf nog in beeld komt, dan beweegt alleen dat buitenste blok.
  if(omhoog(houder,e=>erbij.has(e)||bezig(e),tot)){gezien.set(houder,VOORBIJ);continue;}
  gezien.set(houder,nu);
  perHouder.set(houder,{nieuw:[...nieuw],al:0});
 }
 const uit=[];
 for(const [houder,{nieuw,al}] of perHouder){
  const staan=nieuw.filter(el=>el.isConnected!==false);
  // Een heel lange lijst beweegt als één blok.
  const elementen=(staan.length>VLOEI.veel?[houder]:staan).filter(el=>!isLaadtekst(el)&&mag(el));
  if(elementen.length)uit.push({elementen,al});
 }
 return uit;
}

// Blokken die zichtbaar worden doordat het attribuut hidden eraf gaat. Wat in dezelfde beurt is toegevoegd,
// telt niet mee: dat is een vulling, geen onthulling.
export function onthuld(wijzigingen,{mag=()=>true,bezig=e=>!!e.classList?.contains('vloei'),tot}={}){
 const erbij=new Set(),uit=new Set();
 for(const w of wijzigingen)if(w.type==='childList')for(const n of w.addedNodes)if(n.nodeType===1)erbij.add(n);
 for(const w of wijzigingen){
  if(w.type!=='attributes'||w.attributeName!=='hidden'||w.oldValue===null)continue;
  const el=w.target;
  if(el.hidden||el.hasAttribute?.('hidden')||el.closest?.('[data-vloei="uit"]')||omhoog(el,e=>erbij.has(e)||bezig(e),tot))continue;
  if(!isLaadtekst(el)&&mag(el))uit.add(el);
 }
 return [...uit];
}

// Klaar met bewegen: de klasse gaat eraf, zodat een blok dat later verborgen en weer getoond wordt niet opnieuw
// binnenkomt. Meestal gebeurt dat bij het einde van de animatie; het vangnet hieronder dekt de rest.
function ruimOp(el,klasse){
 el.classList.remove(klasse);
 if(klasse==='vloei'){el.style.removeProperty('--vloei-n');el.style.removeProperty('--vloei-al');}
}
// Eén afspraak per element: begint er een nieuwe beweging, dan schuift ze op, zodat ze die niet afbreekt.
const wachtend=new WeakMap();
function vangnet(el){
 globalThis.clearTimeout(wachtend.get(el));
 const timer=globalThis.setTimeout(()=>{for(const klasse of Object.values(ANIMATIES))ruimOp(el,klasse);},VLOEI.opruim);
 timer?.unref?.();
 wachtend.set(el,timer);
}
function toon({elementen,al}){
 elementen.forEach((el,i)=>{
  if(el.classList.contains('vloei'))return;
  el.style.setProperty('--vloei-n',String(Math.min(i,VLOEI.hoogstens)));
  if(al>0)el.style.setProperty('--vloei-al',`${Math.round(al)}ms`);
  el.classList.add('vloei');
  vangnet(el);
 });
}

const wilMinder=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// De animatie van een klasse opnieuw laten lopen: weg, de browser laten meten, en er weer op.
function herstart(el,klasse,weg=[klasse]){
 if(!el?.classList||wilMinder()||(el.closest&&!el.closest('.mdk-shell--client')))return;
 el.classList.remove(...weg);
 void el.offsetWidth;
 el.classList.add(klasse);
 vangnet(el);
}

export function startVloei(doc=document,{Waarnemer=globalThis.MutationObserver,minder=wilMinder(),stijl=el=>globalThis.getComputedStyle(el),klok=()=>globalThis.performance.now()}={}){
 // Alleen in de klant-app: de coach-kant kent deze beweging niet.
 const main=doc.querySelector('.mdk-shell--client main');
 if(!main||!Waarnemer||minder)return null;
 // Een blok met een venster erin beweegt niet: een verschuiving zou het schermvullende venster meenemen.
 const mag=el=>BLOK.has(el.tagName)&&el.offsetHeight>0&&el.offsetWidth>=(main.clientWidth||0)*VLOEI.breed&&!el.querySelector?.(VENSTER)&&stijl(el).animationName==='none';
 // Een blok komt nog in beeld zolang het de klasse draagt of er een eigen animatie op loopt (een kaart van het
 // beginscherm, de pagina zelf op een toestel zonder paginaovergang).
 const bezig=el=>!!el.classList?.contains('vloei')||!!el.getAnimations?.().some(a=>'animationName' in a&&a.playState==='running');
 const gezien=new WeakMap(),herschreven=new WeakSet();
 const waarnemer=new Waarnemer(wijzigingen=>{
  for(const groep of eersteVulling(wijzigingen,gezien,herschreven,{mag,bezig,nu:klok(),tot:main}))toon(groep);
  for(const el of onthuld(wijzigingen,{mag,bezig,tot:main}))herstart(el,'vloei-ververs');
 });
 waarnemer.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden'],attributeOldValue:true});
 doc.addEventListener('animationend',e=>{
  const klasse=ANIMATIES[e.animationName],el=e.target;
  if(!klasse||e.pseudoElement||!el?.classList?.contains(klasse))return;
  ruimOp(el,klasse);
 });
 // Een uitklapper die opengaat: de inhoud krijgt de klasse net voor ze getekend wordt. De tik is hier al langs
 // de pagina zelf gegaan; heeft die het openklappen tegengehouden (de plus in een maaltijdkaart), dan gebeurt er niets.
 doc.addEventListener('click',e=>{
  const uitklapper=e.target?.closest?.('summary')?.parentElement;
  if(e.defaultPrevented||!uitklapper||uitklapper.tagName!=='DETAILS'||uitklapper.open||!main.contains(uitklapper)||uitklapper.closest('[data-vloei="uit"]'))return;
  for(const kind of uitklapper.children)if(kind.tagName!=='SUMMARY')herstart(kind,'vloei-ververs');
 });
 return waarnemer;
}

// Een wissel binnen de pagina. richting: 1 = de klant gaat verder (de inhoud komt van rechts), -1 = terug,
// 0 = dezelfde plaats, alleen andere inhoud.
export function vloeiWissel(el,richting=0){
 herstart(el,richting>0?'vloei-rechts':richting<0?'vloei-links':'vloei-ververs',['vloei-rechts','vloei-links','vloei-ververs','vloei']);
}
// Wachten op wat er komt: de oude inhoud blijft gedimd staan en is even niet aan te tikken. Zo hoeft een pagina
// geen lege tussenstand te tonen.
export function vloeiWacht(el,aan=true){
 if(!el?.setAttribute)return;
 el.setAttribute('data-vloei-wacht',aan?'aan':'uit');
 el.inert=!!aan;
}
// Iets dat de klant net toevoegde.
export function markeerNieuw(el){herstart(el,'vloei-nieuw');}

if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>startVloei(),{once:true});
 else startVloei();
}
