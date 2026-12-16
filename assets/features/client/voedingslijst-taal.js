// De voedingslijst in het Engels (taalkeuze fase 4, 19/11/2026).
//
// De vaste lijst (/data/voedingsmiddelen.json) blijft Nederlands en blijft byte voor byte wat ze was. Wie Engels
// koos, haalt daarnaast /data/voedingsmiddelen-en.json op: per Nederlandse naam de Engelse naam en de Engelse
// zoekwoorden. Beide bestanden komen uit dezelfde bron (data/voedingsmiddelen.md, scripts/sync-voedingsmiddelen.mjs).
// Een Nederlandstalige klant haalt het Engelse bestand nooit op: laadEngelseLijst() doet dan niets.
//
// De regel van fase 2 blijft: bewaren in het Nederlands, tonen in de taal van de klant. Niets hier verandert een
// naam die naar de databank gaat. De functies geven alleen de naam voor op het scherm, en de Nederlandse naam
// zelf als er geen Engelse is (nog niet geladen, geen item van de lijst, of de taal is Nederlands).
import {taal} from '../../ui/taal.js';

export const ENGELSE_LIJST='/data/voedingsmiddelen-en.json';
// Bronnen waarvan de naam nooit uit de vaste lijst komt en dus blijft wat ze is: een merkproduct uit Open Food
// Facts, een AI-schatting, een recept uit het kookboek en wat de klant bij een foto zelf invulde. Een item uit de
// lijst (mdk) en een item uit Mijn maaltijden (saved) worden op hun exacte naam herkend.
const EIGEN_BRON=new Set(['off','openai','claude','kookboek','manual']);

let lijst=null,belofte=null;
const engels=()=>taal()!=='nl';

// Wat de server stuurde, nagekeken: {items:{"Nederlandse naam":["English name","zoekwoord",...]}}.
export function leesEngelseLijst(data){
 const uit=new Map(),items=data&&typeof data==='object'?data.items:null;
 if(!items||typeof items!=='object'||Array.isArray(items))return uit;
 for(const [nl,rij] of Object.entries(items)){
  if(!Array.isArray(rij)||typeof rij[0]!=='string'||!rij[0].trim())continue;
  uit.set(nl,{name:rij[0].trim(),aliases:rij.slice(1).filter(a=>typeof a==='string'&&a.trim())});
 }
 return uit;
}
// Zet de lijst rechtstreeks (voor de tests), of wist ze met null.
export function gebruikEngelseLijst(data){
 lijst=data?leesEngelseLijst(data):null;belofte=null;
 return lijst;
}
// Haalt de Engelse lijst één keer op. In het Nederlands gebeurt er niets. Lukt het ophalen niet, dan blijven de
// namen Nederlands en mag een volgende oproep het opnieuw proberen.
export function laadEngelseLijst(haal=globalThis.fetch){
 if(!engels())return Promise.resolve(null);
 if(lijst)return Promise.resolve(lijst);
 belofte||=Promise.resolve().then(()=>haal(ENGELSE_LIJST))
  .then(antwoord=>{if(!antwoord?.ok)throw new Error('niet bereikbaar');return antwoord.json();})
  .then(data=>{const gelezen=leesEngelseLijst(data);if(!gelezen.size)throw new Error('leeg');lijst=gelezen;return lijst;})
  .catch(()=>{belofte=null;return null;});
 return belofte;
}
const vertaling=nl=>engels()&&lijst&&typeof nl==='string'?lijst.get(nl)||null:null;

// De items van de vaste lijst met hun Engelse naam en zoekwoorden erbij (it.en), voor food-search.js. De
// Nederlandse naam en zoekwoorden blijven staan: wie "kipfilet" typt in een Engelse app, vindt ze nog.
export function metEngels(items){
 if(!engels()||!lijst||!Array.isArray(items))return items;
 return items.map(it=>{const en=vertaling(it?.name);return en?{...it,en}:it;});
}
// De naam van een zoekresultaat op het scherm.
export const toonNaam=item=>(engels()&&item?.en?.name)||item?.name||'';
// De naam op het scherm voor een Nederlandse naam uit de lijst; een andere naam blijft wat ze is.
export const lijstNaam=nl=>vertaling(nl)?.name||nl;
// Een item zoals het in een dag bewaard is ({name,source,...}).
export function gelogdeNaam(item){
 const naam=item?.name;
 return EIGEN_BRON.has(String(item?.source||'').toLowerCase())?naam:lijstNaam(naam);
}
// De naam van een bewaarde maaltijd. Gaf de klant geen naam, dan zette de app de namen van de items achter elkaar
// ("Kipfilet gegrild, Witte rijst, gekookt"): bestaat de hele naam zo uit items van de lijst, dan komt elk deel in
// het Engels. Een naam die de klant zelf typte, past daar niet op en blijft staan.
export function maaltijdNaam(naam){
 if(!engels()||!lijst||typeof naam!=='string')return naam;
 const heel=vertaling(naam);
 if(heel)return heel.name;
 const stukken=naam.split(', ');
 if(stukken.length<2)return naam;
 const uit=[];
 for(let i=0;i<stukken.length;){
  let tot=0;
  // Een naam uit de lijst kan zelf een komma dragen: eerst het langste stuk proberen.
  for(let j=stukken.length;j>i;j--){const en=vertaling(stukken.slice(i,j).join(', '));if(en){uit.push(en.name);tot=j;break;}}
  if(!tot)return naam;
  i=tot;
 }
 return uit.join(', ');
}
// De Engelse namen bij een rij Nederlandse namen, voor het zoeken in Mijn maaltijden. Leeg in het Nederlands.
export function engelseNamen(namen){
 if(!engels()||!lijst)return [];
 return (namen||[]).map(naam=>vertaling(naam)?.name).filter(Boolean);
}
