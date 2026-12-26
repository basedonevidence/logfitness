// Jouw MDK’tje (de chat, eerder "Vraag je raak"): gedeelde regels voor de app, de serverroute en de tests.
// Geen DOM en geen netwerk, zodat alles hier met een unittest te bewaken is.
import {geldigVoorstel,voorstelRegel} from './mdktje-voorstel.js';
import {geldigeActie,actieRegel} from './mdktje-actie.js';
import {leesFotoInfo,metFotoNotitie} from './mdktje-foto.js';

export const VRAAG_GRENZEN=Object.freeze({
 vraagTekens:1200,      // één bericht van de klant
 antwoordTekens:6000,   // één eerder antwoord dat mee teruggaat als context
 berichten:12,          // zoveel berichten gaan hoogstens mee naar de assistent
 bewaarUren:24,         // daarna begint de app met een leeg gesprek
});

const ROLLEN=['user','assistant'];

// Witruimte opschonen zonder de regeleinden van de klant te verliezen.
export function schoonBericht(tekst){
 return String(tekst??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}

// Controleert één vraag zoals de klant ze intypt. Geeft {ok:true,tekst} of {ok:false,fout}.
export function leesVraag(tekst){
 const schoon=schoonBericht(tekst);
 if(!schoon)return {ok:false,fout:'Typ eerst je vraag.'};
 if(schoon.length>VRAAG_GRENZEN.vraagTekens)return {ok:false,fout:`Je vraag is te lang. Hou het onder ${VRAAG_GRENZEN.vraagTekens} tekens.`};
 return {ok:true,tekst:schoon};
}

// Het eerste bericht (17/11/2026, wens Maxime): opent een klant de chat voor het eerst, dan begint het MDK’tje
// zelf. Een vaste tekst met de voornaam, dus zonder wachttijd op de assistent en zonder kosten. Het bericht staat
// in het gesprek, maar gaat nooit mee naar de assistent: daar begint een gesprek altijd bij een vraag (knipGesprek).
// Sinds 19/11/2026 heeft elke klant een MDK’tje. Alleen een Kompas-lid kan een voorstel krijgen: wie in begeleiding
// is (en de coach die de chat nakijkt), leest de laatste twee zinnen niet (`voorstellen:false`).
// `vertaal` is de vertaalfunctie van de app (t uit taal.js). Dit bestand deelt de server ook en laadt taal.js
// daarom niet zelf: zonder `vertaal` is de tekst Nederlands, exact zoals ze altijd was.
const vulIn=(tekst,waarden)=>String(tekst).replace(/\{([A-Za-z0-9_]+)\}/g,(heel,naam)=>waarden&&Object.hasOwn(waarden,naam)?String(waarden[naam]):heel);
export const WELKOM_MERK='mdk2-mdktje-welkom-';
export const WELKOM_ZINNEN=Object.freeze({
 metNaam:'Hey {naam}, ik ben jouw MDK’tje. Stel me je vraag over voeding of training.',
 zonderNaam:'Hey, ik ben jouw MDK’tje. Stel me je vraag over voeding of training.',
 voorstel:'Wil je je doelen of je schema aanpassen? Dan doe ik een voorstel en beslis jij.',
});
export function welkomBericht(voornaam,{voorstellen=true,vertaal=vulIn}={}){
 const naam=schoonBericht(voornaam).split(/\s+/)[0].slice(0,40);
 const begin=naam?vertaal(WELKOM_ZINNEN.metNaam,{naam}):vertaal(WELKOM_ZINNEN.zonderNaam);
 return voorstellen?`${begin} ${vertaal(WELKOM_ZINNEN.voorstel)}`:begin;
}
// --- Het MDK’tje begint zelf (22/12/2026, nr. 7 en 13 van de werklijst) ------------------------------------------------
// De server stuurt de openingszinnen die nu kloppen, de belangrijkste eerst en altijd met `later` als laatste
// (GET /api/v2/log/opening). De app toont de eerste waarvan de soort vandaag nog niet getoond is, anders `later`. Welke
// soorten er vandaag al stonden, onthoudt dit toestel per gebruiker (OPENING_MERK + gebruiker). De opening staat als
// gewoon bericht in het gesprek; stelt de klant daarna zijn eerste vraag, dan gaat de getoonde tekst mee, zodat het
// MDK’tje een antwoord als "ja" begrijpt.
export const OPENING_MERK='mdk2-mdktje-opening-';
export const OPENING_TEKENS=300;
export const OPENING_LATER='later';
export function leesOpeningen(ruw){
 return (Array.isArray(ruw)?ruw:[]).filter(o=>o&&typeof o.soort==='string'&&o.soort&&typeof o.tekst==='string').map(o=>({soort:o.soort,tekst:schoonBericht(o.tekst)})).filter(o=>o.tekst&&o.tekst.length<=OPENING_TEKENS);
}
export function kiesOpening(openingen,getoond=[]){
 const lijst=leesOpeningen(openingen),al=Array.isArray(getoond)?getoond:[];
 return lijst.find(o=>o.soort!==OPENING_LATER&&!al.includes(o.soort))||lijst.find(o=>o.soort===OPENING_LATER)||null;
}
// Wat er op `dag` (JJJJ-MM-DD) al getoond is; een andere dag telt niet meer.
export function leesGetoond(ruw,dag){
 try{const data=typeof ruw==='string'?JSON.parse(ruw):ruw;return data?.dag===dag&&Array.isArray(data.soorten)?data.soorten.filter(s=>typeof s==='string'):[];}catch{return [];}
}
export const metGetoond=(ruw,dag,soort)=>JSON.stringify({dag,soorten:[...new Set([...leesGetoond(ruw,dag),soort])]});
// De tekst die met de vraag meegaat: alleen bij de eerste vraag van het gesprek, en alleen als het met een opening begon.
export function openingBijVraag(berichten){
 const lijst=Array.isArray(berichten)?berichten:[];
 if(lijst.some(b=>b?.role==='user'))return null;
 const opening=lijst.filter(b=>b?.role==='assistant'&&b.opening===true).at(-1);
 return opening?opening.content.slice(0,OPENING_TEKENS):null;
}

// Het antwoord van de server als de AI-dienst de vraag zelf weigerde. Gedeeld, zodat de app de zin herkent.
export const ANTWOORD_GEFILTERD='Op deze vraag kan ik hier geen antwoord geven. Stel ze gerust aan je coach.';
// De notitie die de app onder een antwoord zet dat op de lengtegrens is afgebroken.
export const INGEKORT_NOTITIE='(Het antwoord is ingekort. Vraag gerust verder.)';

// Wat naar de assistent gaat: de laatste berichten, altijd beginnend bij een vraag van de klant
// en eindigend op de vraag die nu gesteld wordt.
export function knipGesprek(berichten){
 // Bij een antwoord met een voorstel gaat één regel mee over wat er getoond is en of de klant het toepaste:
 // zo weet de assistent in het vervolg van het gesprek hoe het ervoor staat. De kaart zelf gaat niet mee.
 // Hetzelfde voor een actie (voeding klaargezet, training gestart): één regel met of het echt in het logboek staat.
 const metVoorstel=b=>{const regels=b.role==='assistant'?[...(Array.isArray(b.voorstellen)?b.voorstellen.filter(geldigVoorstel).map(voorstelRegel):[]),...(Array.isArray(b.acties)?b.acties.filter(geldigeActie).map(actieRegel):[])].filter(Boolean):[];return regels.length?`${b.content}\n${regels.join('\n')}`.slice(0,VRAAG_GRENZEN.antwoordTekens):b.content;};
 // Stuurde de klant een foto, dan gaat in het vervolg van het gesprek de beschrijving ervan mee (mdktje-foto.js).
 const metFoto=b=>{const info=b.role==='user'?leesFotoInfo(b.foto):null;return info?metFotoNotitie(b.content,info.beschrijving,VRAAG_GRENZEN.vraagTekens):metVoorstel(b);};
 let lijst=(Array.isArray(berichten)?berichten:[]).filter(b=>b&&ROLLEN.includes(b.role)&&typeof b.content==='string'&&b.content.trim()).map(b=>({role:b.role,content:metFoto(b)}));
 lijst=lijst.slice(-VRAAG_GRENZEN.berichten);
 while(lijst.length&&lijst[0].role!=='user')lijst.shift();
 return lijst;
}

// Strenge controle aan de serverkant. Geeft {ok:true,berichten} of {ok:false,fout}.
export function geldigGesprek(berichten){
 if(!Array.isArray(berichten)||!berichten.length)return {ok:false,fout:'Typ eerst je vraag.'};
 if(berichten.length>VRAAG_GRENZEN.berichten)return {ok:false,fout:'Dit gesprek is te lang geworden. Begin een nieuw gesprek.'};
 const uit=[];
 for(const b of berichten){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['role','content'].includes(k)))return {ok:false,fout:'Het verzoek is niet geldig.'};
  if(!ROLLEN.includes(b.role)||typeof b.content!=='string')return {ok:false,fout:'Het verzoek is niet geldig.'};
  const content=schoonBericht(b.content);
  if(!content)return {ok:false,fout:'Het verzoek is niet geldig.'};
  if(content.length>(b.role==='user'?VRAAG_GRENZEN.vraagTekens:VRAAG_GRENZEN.antwoordTekens))return {ok:false,fout:b.role==='user'?`Je vraag is te lang. Hou het onder ${VRAAG_GRENZEN.vraagTekens} tekens.`:'Dit gesprek is te lang geworden. Begin een nieuw gesprek.'};
  uit.push({role:b.role,content});
 }
 if(uit[0].role!=='user'||uit.at(-1).role!=='user')return {ok:false,fout:'Het verzoek is niet geldig.'};
 return {ok:true,berichten:uit};
}

// Het bewaarde gesprek in de browser: alleen geldig voor dezelfde gebruiker en niet ouder dan een dag.
export function leesBewaard(ruw,nu=Date.now()){
 try{
  const data=typeof ruw==='string'?JSON.parse(ruw):ruw;
  if(!data||typeof data!=='object'||!Array.isArray(data.berichten)||typeof data.sinds!=='number')return [];
  if(nu-data.sinds>VRAAG_GRENZEN.bewaarUren*3600*1000||data.sinds>nu+60000)return [];
  // Een bewaard voorstel komt alleen terug als zijn vorm klopt; anders blijft alleen de tekst van het antwoord over.
  return data.berichten.filter(b=>b&&ROLLEN.includes(b.role)&&typeof b.content==='string'&&b.content.trim()).map(b=>{const kaarten=b.role==='assistant'&&Array.isArray(b.voorstellen)?b.voorstellen.filter(geldigVoorstel):[],acties=b.role==='assistant'&&Array.isArray(b.acties)?b.acties.filter(geldigeActie):[],foto=b.role==='user'?(leesFotoInfo(b.foto)||(b.foto===true?true:null)):null;return {role:b.role,content:b.content,...(b.role==='assistant'&&b.opening===true?{opening:true}:{}),...(foto?{foto}:{}),...(kaarten.length?{voorstellen:kaarten}:{}),...(acties.length?{acties}:{})};}).slice(-40);
 }catch{return [];}
}
// Begint dit bezoek met een nieuw gesprek? Ja bij een gewone navigatie naar de pagina (een tik op de tegel of een
// link); nee bij herladen of terugkeren in de geschiedenis: dan blijft het lopende gesprek staan. `soort` is het
// type van de navigatie zoals de browser het opgeeft; kent de browser het niet, dan is het een nieuw gesprek.
export const nieuwBijOpenen=soort=>!['reload','back_forward'].includes(soort);
export function bewaarbaar(berichten,sinds,id=null){return JSON.stringify({sinds,...(id?{id}:{}),berichten:berichten.slice(-40)});}
// Het id van het gesprek in de databank, als het bewaarde gesprek er al een heeft.
export function leesBewaardId(ruw){
 try{const data=typeof ruw==='string'?JSON.parse(ruw):ruw;return typeof data?.id==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.id)?data.id:null;}catch{return null;}
}

// --- Bewaarde gesprekken en het aantal vragen per dag (17/11/2026, wens Maxime) --------------------------------
// De klant vindt zijn eerdere gesprekken terug onder Gesprekken. Ze staan in de databank (alleen voor de klant
// zelf), dus ook op een ander toestel. De titel is zijn eerste vraag.
export const GESPREK_GRENZEN=Object.freeze({titelTekens:60,opslagTekens:190000,toonRestVanaf:5});
export function gesprekTitel(berichten){
 const eerste=(Array.isArray(berichten)?berichten:[]).find(b=>b?.role==='user'&&typeof b.content==='string'&&b.content.trim());
 if(!eerste)return '';
 const regel=schoonBericht(eerste.content).replace(/\s+/g,' ');
 return regel.length>GESPREK_GRENZEN.titelTekens?`${regel.slice(0,GESPREK_GRENZEN.titelTekens-1).trimEnd()}…`:regel;
}
// Wat naar de databank gaat: dezelfde opgeschoonde vorm als het gesprek in de browser. Een gesprek zonder vraag
// van de klant (alleen het welkom) wordt niet bewaard. Is het te groot, dan gaan de kaarten van voorstellen eraf.
export function voorOpslag(berichten){
 // Dat het eerste bericht een opening was, telt alleen in de browser, tot de eerste vraag; de databank krijgt gewoon de tekst.
 const lijst=uitOpslag(berichten).map(({opening:_opening,...b})=>b);
 if(!lijst.some(b=>b.role==='user'))return null;
 if(JSON.stringify(lijst).length<=GESPREK_GRENZEN.opslagTekens)return lijst;
 const kaal=lijst.map(({role,content})=>({role,content}));
 return JSON.stringify(kaal).length<=GESPREK_GRENZEN.opslagTekens?kaal:kaal.slice(-VRAAG_GRENZEN.berichten);
}
// Wat uit de databank komt, gaat door dezelfde controle als het gesprek uit de browser.
export const uitOpslag=berichten=>leesBewaard({sinds:Date.now(),berichten:Array.isArray(berichten)?berichten:[]});
// Wanneer het gesprek laatst gewijzigd is, in de tijd van België: "vandaag 14:05", "gisteren" of "12 november".
// Met `vertaal` en `locale` van de app staan de woorden en de maand in de gekozen taal ("today 14:05", "12 November").
const inBelgie=(datum,opties,locale='nl-BE')=>new Intl.DateTimeFormat(locale,{timeZone:'Europe/Brussels',...opties}).format(datum);
const dagVan=datum=>inBelgie(datum,{year:'numeric',month:'2-digit',day:'2-digit'});
export function gesprekDatum(iso,nu=Date.now(),{vertaal=vulIn,locale='nl-BE'}={}){
 const datum=new Date(iso);if(Number.isNaN(datum.getTime()))return '';
 if(dagVan(datum)===dagVan(new Date(nu)))return vertaal('vandaag {tijd}',{tijd:inBelgie(datum,{hour:'2-digit',minute:'2-digit'},locale)});
 if(dagVan(datum)===dagVan(new Date(nu-24*3600*1000)))return vertaal('gisteren');
 return inBelgie(datum,{day:'numeric',month:'long'},locale);
}
// Hoeveel vragen er vandaag nog kunnen. De klant ziet het pas als hij dicht bij de grens komt.
export function restTekst(rest,{vertaal=vulIn}={}){
 if(!Number.isInteger(rest)||rest>GESPREK_GRENZEN.toonRestVanaf)return '';
 if(rest<=0)return vertaal('Je vragen van vandaag zijn op. Morgen kan je weer verder.');
 return rest===1?vertaal('Nog 1 vraag vandaag.'):vertaal('Nog {n} vragen vandaag.',{n:rest});
}

// Waar het chatscherm staat en hoe hoog het is, zodat titel, gesprek en invoer samen in beeld blijven.
//
// Rust: op zijn plaats onder de merkbalk, tot aan het menu. De hoogte komt uit maten van de pagina zelf (hoogte
// van het vaste venster, plaats van het scherm, hoogte van het menu). Die kloppen ook als iOS het beeld na het
// toetsenbord verschoven laat staan of het zichtbare deel verkeerd opgeeft.
//
// Typen: het scherm ligt als vaste laag exact op het zichtbare deel van het venster (bovenkant en hoogte gelijk),
// over merkbalk en menu heen. Het venster zelf blijft op iOS even hoog als het toetsenbord opent; alleen het
// zichtbare deel krimpt, en iOS schuift dat deel op om het invoerveld te tonen: meestal helemaal tot onderaan
// (zichtbareTop is dan de hoogte van het toetsenbord). Of het toetsenbord open is, hangt daarom af van hoeveel
// het zichtbare deel kleiner is dan het venster; hoe ver het opgeschoven is, gaat daar niet meer vanaf. Is het
// beeld ver opgeschoven terwijl iOS de hoogte nog niet heeft bijgewerkt, dan is dat ook een toetsenbord.
// Het scherm blijft altijd binnen het venster: wat eronder valt, kan het toestel niet tonen.
// Op een toestel met aanraking wordt het toetsenbord al verwacht vanaf het moment dat het invoerveld de focus
// krijgt: het scherm staat dan al goed voor het toetsenbord er is, en schuift er samen mee omhoog. Komt er geen
// toetsenbord (een los toetsenbord), dan gaat het scherm na de wachttijd terug naar rust.
// Een toetsenbord is er alleen als het invoerveld de focus heeft, en niet zolang er ingezoomd is: dan krimpt
// het zichtbare deel ook, zonder toetsenbord.
export const VRAAG_SCHERM=Object.freeze({
 toetsenbordVanaf:120,  // zoveel kleiner dan het venster moet het zichtbare deel zijn (een adresbalk is dat niet)
 wachtMs:1500,          // zo lang wordt na de focus een toetsenbord verwacht
 krapOnder:320,         // lager dan dit (telefoon op zijn kant): de titel wijkt voor het gesprek
 minRust:200,minTypen:120,
});
export function vraagPlaats({vensterHoogte,zichtbareHoogte=vensterHoogte,zichtbareTop=0,schaal=1,mainTop=0,menuHoogte=0,veldActief=false,aanraking=false,sindsFocusMs=Infinity}){
 const typenKan=veldActief&&Math.abs(schaal-1)<=0.01,top=Math.max(0,Math.round(zichtbareTop));
 const open=typenKan&&(vensterHoogte-zichtbareHoogte>VRAAG_SCHERM.toetsenbordVanaf||top>VRAAG_SCHERM.toetsenbordVanaf);
 const verwacht=typenKan&&aanraking&&sindsFocusMs<VRAAG_SCHERM.wachtMs;
 if(open||verwacht){
  const hoogte=Math.max(VRAAG_SCHERM.minTypen,Math.floor(Math.min(zichtbareHoogte,vensterHoogte-top)));
  return {toetsenbord:true,top,hoogte,krap:hoogte<VRAAG_SCHERM.krapOnder};
 }
 return {toetsenbord:false,top:null,hoogte:Math.max(VRAAG_SCHERM.minRust,Math.floor(vensterHoogte-mainTop-menuHoogte)),krap:false};
}

// Vegen buiten het gesprek mag de pagina niet laten meeveren of verschuiven. Binnen het gesprek (of een
// lang invoerveld) mag vegen alleen als daar echt iets te scrollen valt.
export function veegMag({inLijst=false,inVeld=false,scrollHoogte=0,vakHoogte=0}={}){
 return (inLijst||inVeld)&&scrollHoogte>vakHoogte+1;
}
