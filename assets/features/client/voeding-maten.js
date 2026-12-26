// Maten bij voeding (22/12/2026, nr. 25): "1 stuk", "2 sneetjes" of "½ eetlepel" in plaats van alleen gram.
//
// De lijst staat in /data/voeding-maten.json: per product uit de voedingslijst een of meer maten met hun gewicht,
// de eerste is de gewone. Laadt ze niet, dan is er geen maat en blijft alles in gram werken. Bewaard wordt altijd
// het gewicht (item.grams): de maat is enkel de manier waarop de klant het leest en kiest.
//
// Zuivere functies: geen scherm en geen netwerk. Alleen wat op het scherm komt, volgt de taal van de klant.
import {taal,getal} from '../../ui/taal.js';

// Zo ver mag een gewicht van een halve maat afliggen om nog als die maat te lezen: de app bewaarde vroeger hele
// grammen, dus hoogstens een halve gram, en bij een kleine maat (een theelepel) hoogstens een tiende ervan.
const speling=maat=>Math.min(0.5,maat.g/10)+1e-6;
const tekst=waarde=>typeof waarde==='string'&&waarde.trim()?waarde.trim():null;

// Wat het bestand gaf, nagekeken: naam van het product -> zijn maten. Een maat die niet klopt valt weg; een
// ontbrekend meervoud of een ontbrekende Engelse naam valt terug op wat er wel is.
export function leesMaten(json){
 const uit=new Map(),producten=json&&typeof json==='object'&&json.producten&&typeof json.producten==='object'?json.producten:{};
 for(const [naam,lijst] of Object.entries(producten)){
  const maten=(Array.isArray(lijst)?lijst:[]).map(maat=>{
   const nl=tekst(maat?.nl),g=Number(maat?.g);
   if(!nl||!Number.isFinite(g)||g<=0||g>5000)return null;
   const en=tekst(maat.en)||nl;
   return {nl,nl_meer:tekst(maat.nl_meer)||nl,en,en_meer:tekst(maat.en_meer)||en,g};
  }).filter(Boolean);
  if(maten.length)uit.set(naam,maten);
 }
 return uit;
}
// De gewone maat van een product, op zijn naam in de voedingslijst (zo wordt hij ook bewaard). Onbekend: null.
export const gewoneMaat=(maten,naam)=>maten?.get?.(String(naam||''))?.[0]||null;
// Een merkproduct draagt zelf zijn portie (Open Food Facts): die telt als maat, "1 portie".
const PORTIE=Object.freeze({nl:'portie',nl_meer:'porties',en:'portion',en_meer:'portions'});
export const portieMaat=gram=>{const g=Number(gram);return Number.isFinite(g)&&g>0?{...PORTIE,g}:null;};

const rond1=n=>Math.round(n*10)/10;
export const gramVoor=(aantal,maat)=>Math.max(0.1,rond1(aantal*maat.g));
export const aantalVoor=(gram,maat)=>gram/maat.g;
// Is dit gewicht een geheel aantal halve maten? Dan geeft dit dat aantal (0,5 1 1,5 …), anders null.
export function halvenVan(gram,maat){
 if(!maat||!(gram>0))return null;
 const aantal=Math.round(aantalVoor(gram,maat)*2)/2;
 return aantal>=0.5&&Math.abs(aantal*maat.g-gram)<=speling(maat)?aantal:null;
}
// Eén tik op + of −: naar de volgende halve maat. Van 1,2 naar 1½ of naar 1; nooit onder een half.
export function volgendeHalve(aantal,richting){
 const helften=aantal*2,volgende=richting>0?Math.floor(helften+1e-6)+1:Math.ceil(helften-1e-6)-1;
 return Math.max(1,volgende)/2;
}
// Eén tik in gram: kleine porties per 1, gewone per 5, grote per 10, altijd naar een rond getal.
export function volgendGewicht(gram,richting,hoogste=2000){
 const stap=richting>0?(gram<20?1:gram<100?5:10):(gram<=20?1:gram<=100?5:10);
 const volgend=richting>0?Math.floor(gram/stap+1e-6)*stap+stap:Math.ceil(gram/stap-1e-6)*stap-stap;
 return Math.min(hoogste,Math.max(1,rond1(volgend)));
}

// "½", "1", "1½": een half als breuk; al de rest met een komma ("1,2").
export function aantalTekst(aantal){
 const heel=Math.floor(aantal+1e-9),rest=aantal-heel;
 if(Math.abs(rest-0.5)<1e-6)return `${heel||''}½`;
 return getal(rond1(aantal));
}
// Het woord bij een aantal. Nederlands: "½ stuk", "1½ stuk", vanaf 2 "stuks". Engels zegt "1½ slices".
export function maatWoord(maat,aantal){
 if(taal()==='en')return aantal<=1?maat.en:maat.en_meer;
 return aantal<2?maat.nl:maat.nl_meer;
}
export const maatTekst=(aantal,maat)=>`${aantalTekst(aantal)} ${maatWoord(maat,aantal)}`;
// "Liever in stuks", "Liever in sneetjes": het woord zonder aantal.
export const maatMeervoud=maat=>taal()==='en'?maat.en_meer:maat.nl_meer;
export const gramTekst=(gram,eenheid='g')=>`${getal(rond1(gram))} ${eenheid==='ml'?'ml':'g'}`;
// Iets zonder gewicht (een recept uit het kookboek) telt in porties: "1 portie", "1½ portie", "2 porties".
export const portiesTekst=aantal=>maatTekst(aantal,PORTIE);

// Een gewicht op één regel: "4 sneetjes" of "200 g". In gram als de klant dat liever heeft, als er geen maat is en
// als het gewicht niet op een halve maat uitkomt.
export function portieTekst(gram,{maat=null,inGram=false,eenheid='g'}={}){
 const g=Number(gram);
 if(!(g>0))return portiesTekst(1);
 const aantal=inGram?null:halvenVan(g,maat);
 return aantal===null?gramTekst(g,eenheid):maatTekst(aantal,maat);
}

// --- Korte namen ---------------------------------------------------------------------------------------------
// De voedingslijst zet de maat soms in de naam: "Volkoren brood (sneetje)", "Kipfilet gerookt (vleeswaren, plak)",
// "Ei gekookt (1)". Staat er "2 sneetjes" onder, dan is dat dubbel. Zo'n toevoeging valt weg; een toevoeging die
// iets over het product zelf zegt ("(gebakken)", "(Medium)") blijft staan.
export function naamZonderMaat(naam,maat=null){
 const voluit=String(naam||''),deel=/\s*\(([^()]*)\)\s*$/.exec(voluit);
 if(!deel)return voluit;
 const binnen=deel[1].trim().toLowerCase(),woorden=binnen.split(/[\s,]+/),eigen=maat?[maat.nl,maat.nl_meer,maat.en,maat.en_meer].map(woord=>woord.toLowerCase()):[];
 const isMaat=/^\d+$/.test(binnen)||binnen==='portie'||binnen==='1 portie'||woorden.some(woord=>eigen.includes(woord));
 return isMaat&&voluit.slice(0,deel.index).trim()?voluit.slice(0,deel.index).trim():voluit;
}
// Voor de ene regel onder een maaltijd: alleen het hoofdwoord, zonder "(gebakken)" en zonder ", gekookt". De namen
// staan daar met een komma ertussen; een komma in een naam zou twee producten lijken.
export function kopVanNaam(naam){
 const voluit=String(naam||'').trim(),kort=voluit.replace(/\s*\([^()]*\)/g,'').split(',')[0].trim();
 return kort||voluit;
}
