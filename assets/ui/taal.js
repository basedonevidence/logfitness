// Taalkeuze van de klant-app (fase 1, 18/11/2026): Nederlands of Engels.
//
// Nederlands is en blijft de standaard. Engels komt er alleen na een uitdrukkelijke keuze van de klant (rechtsboven
// in de balk, op de pagina Meer of op het inlogscherm); de taal van het toestel telt bewust niet mee, want veel
// Vlamingen hebben een Engelstalige telefoon. De Nederlandse tekst is zelf de sleutel: t('Uitloggen') geeft in het Nederlands exact
// 'Uitloggen' terug, zodat de Nederlandse app letter voor letter blijft wat ze was.
//
// Bij het laden raakt deze module de DOM niet aan (alleen de opslag, in try/catch), zodat ze ook in Node te testen
// is. De coach-kant wordt nooit vertaald: op een /coach/-adres is de taal altijd Nederlands.
export const TALEN=Object.freeze(['nl','en']);
export const STANDAARD_TAAL='nl';
// Begint met mdk2-: uitloggen wist de keuze mee, net als al de rest die de app in de browser bewaart.
export const TAAL_SLEUTEL='mdk2-taal';
// Het merkteken van een eigen keuze die nog niet bij het account bewaard is (zie zetTaal). Ook mdk2-: uitloggen wist het.
export const WACHT_SLEUTEL='mdk2-taal-wacht';
// Zo heet elke taal in haar eigen taal (voor de knoppen van de taalkeuze; dit wordt nooit vertaald).
export const TAALNAMEN=Object.freeze({nl:'Nederlands',en:'English'});
const LOCALES=Object.freeze({nl:'nl-BE',en:'en-GB'});

const opslag=()=>{try{return globalThis.localStorage||null;}catch{return null;}};
const opCoachKant=()=>{try{return typeof location!=='undefined'&&String(location.pathname||'').startsWith('/coach/');}catch{return false;}};
// De bewaarde keuze, of Nederlands als er geen (geldige) keuze is of de opslag niet werkt.
export function bewaardeTaal(){
 if(opCoachKant())return STANDAARD_TAAL;
 try{const keuze=opslag()?.getItem(TAAL_SLEUTEL);return TALEN.includes(keuze)?keuze:STANDAARD_TAAL;}catch{return STANDAARD_TAAL;}
}

// De taal staat vast per paginalading: een pagina staat nooit half in de ene en half in de andere taal.
let actief=bewaardeTaal(),boek=null;
// Het Engelse woordenboek bestaat uit delen (fase 2, 18/11/2026): en.js voor het inlogscherm, de schil, het
// beginscherm en Meer, en één bestand per groep pagina's. Ze worden samen opgehaald en samengelegd. Lukt één deel
// niet, dan blijven de teksten van dat deel Nederlands en werkt de rest gewoon. en-gedeeld.js is voor kleine
// bestanden die meerdere pagina's delen.
const WOORDENBOEKEN={en:[()=>import('../i18n/en.js'),()=>import('../i18n/en-dagboek.js'),()=>import('../i18n/en-workout.js'),()=>import('../i18n/en-voeding.js'),()=>import('../i18n/en-progressie.js'),()=>import('../i18n/en-gedeeld.js'),()=>import('../i18n/en-kompas.js'),()=>import('../i18n/en-vraag.js'),()=>import('../i18n/en-account.js'),()=>import('../i18n/en-fouten.js')]};
async function laadBoek(code){
 if(code===STANDAARD_TAAL||!WOORDENBOEKEN[code])return null;
 const delen=await Promise.all(WOORDENBOEKEN[code].map(laad=>laad().then(deel=>deel.default||null).catch(()=>null)));
 const gelukt=delen.filter(Boolean);
 return gelukt.length?Object.assign({},...gelukt):null;/* niets gelukt: dan blijft de tekst Nederlands */
}
// Het woordenboek wordt alleen opgehaald voor wie Engels koos: een Nederlandstalige klant laadt het nooit. Het
// ophalen begint meteen; wie tekst gaat tonen, wacht eerst op taalKlaar() (de schil doet dat voor elke klantpagina).
// Bewust geen `await` op het hoogste niveau: oudere Safari's voeren een module die zo wacht en door meerdere
// modules geladen wordt in de verkeerde volgorde uit.
let klaar=actief===STANDAARD_TAAL?Promise.resolve():laadBoek(actief).then(geladen=>{boek=geladen;});
export const taalKlaar=()=>klaar;

export const taal=()=>actief;
// Bewaart de keuze. De pagina's lezen ze bij het laden: wie wisselt, herlaadt daarna de pagina.
// Sinds 19/11/2026 hoort de taal ook bij het account (assets/ui/taal-account.js). Een keuze die de klant zelf
// maakt, krijgt daarom een merkteken: ze moet nog bij het account bewaard worden, en tot dat gelukt is wint ze van
// wat het account zegt. Zo werkt de keuze ook zonder verbinding en op het inlogscherm, waar nog niemand aangemeld is.
export function zetTaal(code){
 if(!TALEN.includes(code))return false;
 try{
  const plek=opslag();if(!plek)return false;plek.setItem(TAAL_SLEUTEL,code);
  try{plek.setItem(WACHT_SLEUTEL,code);}catch{/* zonder merkteken werkt de keuze gewoon in deze browser */}
  return true;
 }catch{return false;}
}
// De taal van het account overnemen in deze browser: geen eigen keuze, dus zonder merkteken.
export function neemTaalOver(code){
 if(!TALEN.includes(code))return false;
 try{const plek=opslag();if(!plek)return false;plek.setItem(TAAL_SLEUTEL,code);wisWachtendeTaal();return true;}catch{return false;}
}
const leesCode=sleutel=>{try{const waarde=opslag()?.getItem(sleutel);return TALEN.includes(waarde)?waarde:null;}catch{return null;}};
// Wat er letterlijk in de browser staat: 'nl', 'en' of null zonder keuze (bewaardeTaal geeft dan Nederlands).
export const opgeslagenTaal=()=>leesCode(TAAL_SLEUTEL);
// De eigen keuze die nog niet bij het account bewaard is, of null.
export const wachtendeTaal=()=>leesCode(WACHT_SLEUTEL);
export function wisWachtendeTaal(){try{opslag()?.removeItem?.(WACHT_SLEUTEL);}catch{/* opslag geblokkeerd */}}
// Wisselt de taal van deze module zonder herladen en zonder iets te bewaren. Voor de tests.
export async function gebruikTaal(code){
 if(!TALEN.includes(code))return false;
 const nieuw=await laadBoek(code);actief=code;boek=nieuw;klaar=Promise.resolve();return true;
}

const heeft=(object,sleutel)=>Object.prototype.hasOwnProperty.call(object,sleutel);
const vulIn=(tekst,waarden)=>waarden&&typeof tekst==='string'?tekst.replace(/\{([A-Za-z0-9_]+)\}/g,(heel,naam)=>heeft(waarden,naam)?String(waarden[naam]):heel):tekst;
// Staat deze Nederlandse tekst in het woordenboek van de gekozen taal?
export const heeftVertaling=nl=>actief!==STANDAARD_TAAL&&!!boek&&typeof nl==='string'&&heeft(boek,nl);
// De tekst in de gekozen taal. In het Nederlands exact de invoer; in het Engels de vertaling, en als die ontbreekt
// het Nederlands. Plaatshouders als {naam} worden in beide talen ingevuld uit `waarden`.
export function t(nl,waarden){
 return vulIn(heeftVertaling(nl)?boek[nl]:nl,waarden);
}
// Enkelvoud of meervoud naargelang n; {n} is het aantal.
export const meervoud=(n,een,meer,waarden)=>t(n===1?een:meer,{n,...waarden});

// De locale die bij de taal hoort, en getallen en datums in die locale.
export const locale=()=>LOCALES[actief]||LOCALES[STANDAARD_TAAL];
export const getal=(waarde,opties)=>Number(waarde).toLocaleString(locale(),opties);
export const datum=(waarde,opties)=>(waarde instanceof Date?waarde:new Date(waarde)).toLocaleDateString(locale(),opties);

// Vaste HTML vertalen. Alleen bij Engels; bij Nederlands gebeurt er niets en blijft de pagina zoals ze geschreven is.
//   data-t                    de tekst van het element is de sleutel
//   data-t-html               de inhoud van het element (met opmaak, zoals <strong>) is de sleutel
//   data-t-attr="a,b"         de genoemde attributen worden vertaald (bv. placeholder,aria-label)
export function vertaalPagina(root){
 if(actief===STANDAARD_TAAL)return false;
 const basis=root||(typeof document!=='undefined'?document:null);
 if(!basis?.querySelectorAll)return false;
 for(const el of basis.querySelectorAll('[data-t]')){const nl=String(el.textContent||'').trim();if(heeftVertaling(nl))el.textContent=t(nl);}
 for(const el of basis.querySelectorAll('[data-t-html]')){const nl=String(el.innerHTML||'').trim();if(heeftVertaling(nl))el.innerHTML=t(nl);}
 for(const el of basis.querySelectorAll('[data-t-attr]')){
  for(const naam of String(el.getAttribute('data-t-attr')||'').split(',').map(deel=>deel.trim()).filter(Boolean)){
   const nl=el.getAttribute(naam);if(heeftVertaling(nl))el.setAttribute(naam,t(nl));
  }
 }
 const html=(basis.ownerDocument||basis).documentElement;if(html)html.lang=actief;
 return true;
}
// Een pagina die de browser uit zijn geheugen terughaalt (terug-knop) kan nog in de vorige taal staan.
if(typeof addEventListener==='function')addEventListener('pageshow',gebeurtenis=>{if(gebeurtenis.persisted&&bewaardeTaal()!==actief)location.reload();});
